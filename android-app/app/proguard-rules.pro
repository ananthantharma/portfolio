# Keep JS interface methods used by the login page
-keepclassmembers class org.ananthan.workspace.MainActivity$AndroidAuthBridge {
    @android.webkit.JavascriptInterface <methods>;
}
