package org.ananthan.workspace

import android.Manifest
import android.annotation.SuppressLint
import android.app.DownloadManager
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.net.Uri
import android.os.Bundle
import android.os.Environment
import android.provider.MediaStore
import android.view.View
import android.webkit.CookieManager
import android.webkit.DownloadListener
import android.webkit.JavascriptInterface
import android.webkit.PermissionRequest
import android.webkit.URLUtil
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.LinearLayout
import android.widget.ProgressBar
import android.widget.Toast
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.browser.customtabs.CustomTabColorSchemeParams
import androidx.browser.customtabs.CustomTabsIntent
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import androidx.core.splashscreen.SplashScreen.Companion.installSplashScreen
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import com.google.android.material.bottomnavigation.BottomNavigationView
import com.google.android.material.button.MaterialButton
import java.io.File
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

class MainActivity : AppCompatActivity() {

    companion object {
        private const val BASE_URL = "https://www.ananthan.org"
        private const val TASKS_URL = "$BASE_URL/tasks"
        private const val NOTES_URL = "$BASE_URL/notes"
        private const val BRIDGE_URL = "$BASE_URL/api/mobile-auth/bridge"
        private const val EXCHANGE_URL = "$BASE_URL/api/mobile-auth/exchange"
        private const val PREFS = "workspace_prefs"
        private const val KEY_LAST_TAB = "last_tab"
    }

    private lateinit var rootContainer: LinearLayout
    private lateinit var tasksWebView: WebView
    private lateinit var notesWebView: WebView
    private lateinit var topProgress: ProgressBar
    private lateinit var offlineOverlay: LinearLayout
    private lateinit var retryButton: MaterialButton
    private lateinit var bottomNav: BottomNavigationView

    private var activeTab: String = "tasks"
    private var tasksLoaded = false
    private var notesLoaded = false
    private var reloadOtherTabAfterAuth = false
    private var lastBackPressedAt = 0L

    // File chooser & camera upload state
    private var filePathCallback: ValueCallback<Array<Uri>>? = null
    private var cameraPhotoUri: Uri? = null

    // WebRTC / Camera / Mic permission state
    private var pendingWebPermission: PermissionRequest? = null

    private val fileChooserLauncher =
        registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
            val callback = filePathCallback
            filePathCallback = null
            if (callback == null) return@registerForActivityResult

            if (result.resultCode != RESULT_OK) {
                callback.onReceiveValue(null)
                return@registerForActivityResult
            }

            val data = result.data
            val uris = mutableListOf<Uri>()
            val clipData = data?.clipData
            if (clipData != null && clipData.itemCount > 0) {
                for (i in 0 until clipData.itemCount) {
                    clipData.getItemAt(i).uri?.let { uris.add(it) }
                }
            } else if (data?.data != null) {
                uris.add(data.data!!)
            } else if (cameraPhotoUri != null) {
                uris.add(cameraPhotoUri!!)
            }
            callback.onReceiveValue(if (uris.isEmpty()) null else uris.toTypedArray())
        }

    private val runtimePermissionLauncher =
        registerForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) { grants ->
            val request = pendingWebPermission
            pendingWebPermission = null
            if (request == null) return@registerForActivityResult

            val grantedResources = mutableListOf<String>()
            for (res in request.resources) {
                when (res) {
                    PermissionRequest.RESOURCE_VIDEO_CAPTURE -> {
                        if (grants[Manifest.permission.CAMERA] == true) grantedResources.add(res)
                    }
                    PermissionRequest.RESOURCE_AUDIO_CAPTURE -> {
                        if (grants[Manifest.permission.RECORD_AUDIO] == true) grantedResources.add(res)
                    }
                    else -> grantedResources.add(res)
                }
            }
            if (grantedResources.isNotEmpty()) {
                request.grant(grantedResources.toTypedArray())
            } else {
                request.deny()
            }
        }

    inner class AndroidAuthBridge {
        @JavascriptInterface
        fun signInWithGoogle() {
            runOnUiThread {
                launchGoogleSignIn(if (activeTab == "notes") "/notes" else "/tasks")
            }
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        installSplashScreen()
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_main)

        rootContainer = findViewById(R.id.rootContainer)
        tasksWebView = findViewById(R.id.tasksWebView)
        notesWebView = findViewById(R.id.notesWebView)
        topProgress = findViewById(R.id.topProgress)
        offlineOverlay = findViewById(R.id.offlineOverlay)
        retryButton = findViewById(R.id.retryButton)
        bottomNav = findViewById(R.id.bottomNav)

        setupInsets()
        setupCookies()
        configureWebView(tasksWebView, "tasks")
        configureWebView(notesWebView, "notes")
        setupNavigation()
        setupBackHandler()

        retryButton.setOnClickListener {
            offlineOverlay.visibility = View.GONE
            activeWebView().reload()
        }

        // Handle deep link if launched from Chrome Custom Tabs Google Sign-In
        if (!handleAuthDeepLink(intent)) {
            val savedTab = getSharedPreferences(PREFS, MODE_PRIVATE).getString(KEY_LAST_TAB, "tasks") ?: "tasks"
            switchToTab(savedTab, syncBottomNav = true)
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        handleAuthDeepLink(intent)
    }

    override fun onPause() {
        super.onPause()
        CookieManager.getInstance().flush()
    }

    private fun setupInsets() {
        ViewCompat.setOnApplyWindowInsetsListener(rootContainer) { view, insets ->
            val sysBars = insets.getInsets(WindowInsetsCompat.Type.systemBars())
            val ime = insets.getInsets(WindowInsetsCompat.Type.ime())
            val imeVisible = insets.isVisible(WindowInsetsCompat.Type.ime())

            // Hide bottom navigation while keyboard is up so full screen is available for typing notes/tasks
            bottomNav.visibility = if (imeVisible) View.GONE else View.VISIBLE
            view.setPadding(sysBars.left, sysBars.top, sysBars.right, if (imeVisible) ime.bottom else sysBars.bottom)
            insets
        }
    }

    private fun setupCookies() {
        val cm = CookieManager.getInstance()
        cm.setAcceptCookie(true)
        cm.setAcceptThirdPartyCookies(tasksWebView, true)
        cm.setAcceptThirdPartyCookies(notesWebView, true)
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun configureWebView(webView: WebView, tabKey: String) {
        webView.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            databaseEnabled = true
            allowFileAccess = true
            allowContentAccess = true
            mediaPlaybackRequiresUserGesture = false
            mixedContentMode = WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE
            cacheMode = WebSettings.LOAD_DEFAULT
            setSupportMultipleWindows(false)
            useWideViewPort = true
            loadWithOverviewMode = true
            builtInZoomControls = false
            displayZoomControls = false
            // Append app marker so /login knows it is inside the Android shell
            userAgentString = "$userAgentString AnanthanWorkspaceApp/1.0"
        }

        webView.addJavascriptInterface(AndroidAuthBridge(), "AndroidAuth")

        webView.setDownloadListener(DownloadListener { url, userAgent, contentDisposition, mimeType, _ ->
            try {
                if (url.startsWith("blob:") || url.startsWith("data:")) {
                    Toast.makeText(this, "Export ready", Toast.LENGTH_SHORT).show()
                    return@DownloadListener
                }
                val request = DownloadManager.Request(Uri.parse(url)).apply {
                    setMimeType(mimeType)
                    val cookies = CookieManager.getInstance().getCookie(url)
                    if (!cookies.isNullOrEmpty()) addRequestHeader("cookie", cookies)
                    addRequestHeader("User-Agent", userAgent)
                    val fileName = URLUtil.guessFileName(url, contentDisposition, mimeType)
                    setTitle(fileName)
                    setDescription("Downloading file…")
                    setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED)
                    setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, fileName)
                }
                val dm = getSystemService(DOWNLOAD_SERVICE) as DownloadManager
                dm.enqueue(request)
                Toast.makeText(this, "Downloading to Downloads folder…", Toast.LENGTH_SHORT).show()
            } catch (_: Exception) {
                openInCustomTab(url)
            }
        })

        webView.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView?, request: WebResourceRequest?): Boolean {
                val uri = request?.url ?: return false
                val url = uri.toString()
                val scheme = uri.scheme?.lowercase(Locale.US) ?: ""
                val host = uri.host?.lowercase(Locale.US) ?: ""

                // Deep link return
                if (scheme == "ananthanworkspace") {
                    handleAuthDeepLink(Intent(Intent.ACTION_VIEW, uri))
                    return true
                }

                // Mail / Phone / Native intents
                if (scheme == "mailto" || scheme == "tel" || scheme == "sms") {
                    try {
                        startActivity(Intent(Intent.ACTION_VIEW, uri))
                    } catch (_: Exception) {
                        // no handler
                    }
                    return true
                }

                // Intercept Google OAuth and hand off cleanly to official Chrome Custom Tabs
                if (host.contains("accounts.google.com") ||
                    (isOwnHost(host) && uri.path?.startsWith("/api/auth/signin/google") == true)
                ) {
                    launchGoogleSignIn(if (activeTab == "notes") "/notes" else "/tasks")
                    return true
                }

                // Keep bottom tabs synced when navigating between /notes and /tasks internally
                if (isOwnHost(host)) {
                    val path = uri.path ?: ""
                    if (tabKey == "tasks" && (path == "/notes" || path.startsWith("/notes/"))) {
                        switchToTab("notes", syncBottomNav = true, explicitUrl = url)
                        return true
                    }
                    if (tabKey == "notes" && (path == "/tasks" || path == "/task")) {
                        switchToTab("tasks", syncBottomNav = true, explicitUrl = url)
                        return true
                    }
                    return false
                }

                // Any external website opens in Chrome Custom Tab so the user stays in control
                if (scheme == "http" || scheme == "https") {
                    openInCustomTab(url)
                    return true
                }

                return false
            }

            override fun onPageStarted(view: WebView?, url: String?, favicon: Bitmap?) {
                if (tabKey == activeTab) {
                    offlineOverlay.visibility = View.GONE
                    topProgress.visibility = View.VISIBLE
                    topProgress.progress = 15
                }
            }

            override fun onPageFinished(view: WebView?, url: String?) {
                CookieManager.getInstance().flush()
                if (tabKey == activeTab) {
                    topProgress.visibility = View.GONE
                }
                // After successful mobile auth exchange, reload the secondary tab if it was already loaded
                if (reloadOtherTabAfterAuth && url != null && (url.contains("/tasks") || url.contains("/notes"))) {
                    reloadOtherTabAfterAuth = false
                    if (tabKey == "tasks" && notesLoaded) notesWebView.loadUrl(NOTES_URL)
                    if (tabKey == "notes" && tasksLoaded) tasksWebView.loadUrl(TASKS_URL)
                }
            }

            override fun onReceivedError(
                view: WebView?,
                request: WebResourceRequest?,
                error: WebResourceError?
            ) {
                if (request?.isForMainFrame == true && tabKey == activeTab) {
                    topProgress.visibility = View.GONE
                    offlineOverlay.visibility = View.VISIBLE
                }
            }
        }

        webView.webChromeClient = object : WebChromeClient() {
            override fun onProgressChanged(view: WebView?, newProgress: Int) {
                if (tabKey != activeTab) return
                topProgress.progress = newProgress
                topProgress.visibility = if (newProgress in 1..99) View.VISIBLE else View.GONE
            }

            override fun onShowFileChooser(
                webView: WebView?,
                callback: ValueCallback<Array<Uri>>?,
                params: FileChooserParams?
            ): Boolean {
                filePathCallback?.onReceiveValue(null)
                filePathCallback = callback

                val acceptTypes = params?.acceptTypes?.filter { it.isNotBlank() } ?: emptyList()
                val wantsImage = acceptTypes.isEmpty() || acceptTypes.any { it.contains("image") || it == "*/*" }

                val contentIntent = Intent(Intent.ACTION_GET_CONTENT).apply {
                    addCategory(Intent.CATEGORY_OPENABLE)
                    type = if (acceptTypes.size == 1 && acceptTypes[0].contains("/")) acceptTypes[0] else "*/*"
                    if (params?.mode == FileChooserParams.MODE_OPEN_MULTIPLE) {
                        putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true)
                    }
                }

                val extraIntents = mutableListOf<Intent>()
                cameraPhotoUri = null
                if (wantsImage && ContextCompat.checkSelfPermission(this@MainActivity, Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) {
                    createTempCameraUri()?.let { uri ->
                        cameraPhotoUri = uri
                        val captureIntent = Intent(MediaStore.ACTION_IMAGE_CAPTURE).apply {
                            putExtra(MediaStore.EXTRA_OUTPUT, uri)
                            addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION)
                        }
                        extraIntents.add(captureIntent)
                    }
                }

                val chooser = Intent(Intent.ACTION_CHOOSER).apply {
                    putExtra(Intent.EXTRA_INTENT, contentIntent)
                    putExtra(Intent.EXTRA_TITLE, "Attach file or photo")
                    if (extraIntents.isNotEmpty()) {
                        putExtra(Intent.EXTRA_INITIAL_INTENTS, extraIntents.toTypedArray())
                    }
                }

                return try {
                    fileChooserLauncher.launch(chooser)
                    true
                } catch (_: Exception) {
                    filePathCallback = null
                    false
                }
            }

            override fun onPermissionRequest(request: PermissionRequest?) {
                if (request == null) return
                val needed = mutableListOf<String>()
                for (res in request.resources) {
                    if (res == PermissionRequest.RESOURCE_VIDEO_CAPTURE &&
                        ContextCompat.checkSelfPermission(this@MainActivity, Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED
                    ) {
                        needed.add(Manifest.permission.CAMERA)
                    }
                    if (res == PermissionRequest.RESOURCE_AUDIO_CAPTURE &&
                        ContextCompat.checkSelfPermission(this@MainActivity, Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED
                    ) {
                        needed.add(Manifest.permission.RECORD_AUDIO)
                    }
                }
                if (needed.isEmpty()) {
                    request.grant(request.resources)
                } else {
                    pendingWebPermission = request
                    runtimePermissionLauncher.launch(needed.toTypedArray())
                }
            }
        }
    }

    private fun setupNavigation() {
        bottomNav.setOnItemSelectedListener { item ->
            when (item.itemId) {
                R.id.nav_tasks -> {
                    switchToTab("tasks", syncBottomNav = false)
                    true
                }
                R.id.nav_notes -> {
                    switchToTab("notes", syncBottomNav = false)
                    true
                }
                R.id.nav_refresh -> {
                    offlineOverlay.visibility = View.GONE
                    activeWebView().reload()
                    Toast.makeText(this, "Refreshing…", Toast.LENGTH_SHORT).show()
                    false // Keep Tasks or Notes highlighted
                }
                else -> false
            }
        }

        // Re-tapping the currently active tab brings you cleanly back to its root if navigated away
        bottomNav.setOnItemReselectedListener { item ->
            if (item.itemId == R.id.nav_tasks && tasksWebView.url?.contains("/tasks") != true) {
                tasksWebView.loadUrl(TASKS_URL)
            } else if (item.itemId == R.id.nav_notes && notesWebView.url?.contains("/notes") != true) {
                notesWebView.loadUrl(NOTES_URL)
            }
        }
    }

    private fun setupBackHandler() {
        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                val web = activeWebView()
                if (web.canGoBack()) {
                    web.goBack()
                    return
                }
                val now = System.currentTimeMillis()
                if (now - lastBackPressedAt < 2000L) {
                    finish()
                } else {
                    lastBackPressedAt = now
                    Toast.makeText(this@MainActivity, "Press back again to exit", Toast.LENGTH_SHORT).show()
                }
            }
        })
    }

    private fun switchToTab(tab: String, syncBottomNav: Boolean, explicitUrl: String? = null) {
        activeTab = tab
        offlineOverlay.visibility = View.GONE
        getSharedPreferences(PREFS, MODE_PRIVATE).edit().putString(KEY_LAST_TAB, tab).apply()

        if (tab == "notes") {
            tasksWebView.visibility = View.GONE
            notesWebView.visibility = View.VISIBLE
            if (!notesLoaded) {
                notesLoaded = true
                notesWebView.loadUrl(explicitUrl ?: NOTES_URL)
            } else if (explicitUrl != null && notesWebView.url != explicitUrl) {
                notesWebView.loadUrl(explicitUrl)
            }
            if (syncBottomNav && bottomNav.selectedItemId != R.id.nav_notes) {
                bottomNav.selectedItemId = R.id.nav_notes
            }
        } else {
            notesWebView.visibility = View.GONE
            tasksWebView.visibility = View.VISIBLE
            if (!tasksLoaded) {
                tasksLoaded = true
                tasksWebView.loadUrl(explicitUrl ?: TASKS_URL)
            } else if (explicitUrl != null && tasksWebView.url != explicitUrl) {
                tasksWebView.loadUrl(explicitUrl)
            }
            if (syncBottomNav && bottomNav.selectedItemId != R.id.nav_tasks) {
                bottomNav.selectedItemId = R.id.nav_tasks
            }
        }
    }

    private fun activeWebView(): WebView = if (activeTab == "notes") notesWebView else tasksWebView

    private fun isOwnHost(host: String): Boolean =
        host == "ananthan.org" || host == "www.ananthan.org"

    private fun launchGoogleSignIn(targetPath: String) {
        val url = "$BRIDGE_URL?to=${Uri.encode(targetPath)}"
        openInCustomTab(url)
    }

    private fun handleAuthDeepLink(intent: Intent?): Boolean {
        val data = intent?.data ?: return false
        if (data.scheme != "ananthanworkspace" || data.host != "auth") return false

        val code = data.getQueryParameter("code") ?: return false
        val to = data.getQueryParameter("to") ?: "/tasks"
        val targetTab = if (to.startsWith("/notes")) "notes" else "tasks"

        reloadOtherTabAfterAuth = true
        val exchangeUrl = "$EXCHANGE_URL?code=${Uri.encode(code)}&to=${Uri.encode(to)}"
        switchToTab(targetTab, syncBottomNav = true, explicitUrl = exchangeUrl)
        return true
    }

    private fun openInCustomTab(url: String) {
        try {
            val colors = CustomTabColorSchemeParams.Builder()
                .setToolbarColor(ContextCompat.getColor(this, R.color.nav_bg))
                .build()
            val customTabs = CustomTabsIntent.Builder()
                .setDefaultColorSchemeParams(colors)
                .setShowTitle(true)
                .build()
            customTabs.launchUrl(this, Uri.parse(url))
        } catch (_: Exception) {
            try {
                startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)))
            } catch (_: Exception) {
                Toast.makeText(this, "Could not open browser", Toast.LENGTH_SHORT).show()
            }
        }
    }

    private fun createTempCameraUri(): Uri? {
        return try {
            val dir = File(cacheDir, "camera").apply { mkdirs() }
            val stamp = SimpleDateFormat("yyyyMMdd_HHmmss", Locale.US).format(Date())
            val file = File(dir, "IMG_$stamp.jpg")
            FileProvider.getUriForFile(this, "$packageName.fileprovider", file)
        } catch (_: Exception) {
            null
        }
    }
}
