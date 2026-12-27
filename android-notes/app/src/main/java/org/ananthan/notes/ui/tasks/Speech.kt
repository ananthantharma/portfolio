package org.ananthan.notes.ui.tasks

import android.Manifest
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Bundle
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.platform.LocalContext
import androidx.core.content.ContextCompat

/** Live speech-to-text with Android's recogniser. Words appear in [partial] as you speak. */
class SpeechController internal constructor(private val context: Context, private val onDone: (String) -> Unit) {
    var listening by mutableStateOf(false); private set
    var partial by mutableStateOf(""); private set
    var level by mutableFloatStateOf(0f); private set
    var error by mutableStateOf<String?>(null); private set
    private var recognizer: SpeechRecognizer? = null
    internal var askPermission: () -> Unit = {}

    val available: Boolean get() = SpeechRecognizer.isRecognitionAvailable(context)

    fun start() {
        error = null; partial = ""
        if (ContextCompat.checkSelfPermission(context, Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            askPermission(); return
        }
        if (!available) { error = "Speech recognition isn't available on this phone."; return }
        val r = recognizer ?: SpeechRecognizer.createSpeechRecognizer(context).also { recognizer = it }
        r.setRecognitionListener(listener)
        r.startListening(Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
            putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
            putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
            putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS, 2500L)
            putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_POSSIBLY_COMPLETE_SILENCE_LENGTH_MILLIS, 2500L)
        })
        listening = true
    }

    /** Stop listening; what was heard so far is used. */
    fun stop() { recognizer?.stopListening() }

    /** Stop without using what was heard. [partial] still has it, until the next start. */
    fun cancel() { recognizer?.cancel(); listening = false }

    internal fun permissionResult(granted: Boolean) {
        if (granted) start() else error = "Allow the microphone to speak tasks."
    }

    internal fun release() { recognizer?.destroy(); recognizer = null }

    private fun finish(text: String) {
        listening = false; level = 0f
        if (text.isBlank()) return
        partial = text.trim()
        onDone(partial)
    }

    private val listener = object : RecognitionListener {
        override fun onReadyForSpeech(params: Bundle?) {}
        override fun onBeginningOfSpeech() {}
        override fun onRmsChanged(rmsdB: Float) { level = ((rmsdB + 2f) / 12f).coerceIn(0f, 1f) }
        override fun onBufferReceived(buffer: ByteArray?) {}
        override fun onEndOfSpeech() {}
        override fun onError(code: Int) {
            if (partial.isNotBlank()) finish(partial) else {
                listening = false
                error = when (code) {
                    SpeechRecognizer.ERROR_NO_MATCH, SpeechRecognizer.ERROR_SPEECH_TIMEOUT -> "Didn't catch that. Tap the mic and try again."
                    SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS -> "Allow the microphone to speak tasks."
                    SpeechRecognizer.ERROR_NETWORK, SpeechRecognizer.ERROR_NETWORK_TIMEOUT -> "Speech needs a connection on this phone. Type the task instead."
                    else -> "Couldn't listen just now. Try again."
                }
            }
        }
        override fun onResults(results: Bundle?) {
            val text = results?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull().orEmpty()
            finish(text.ifBlank { partial })
        }
        override fun onPartialResults(partialResults: Bundle?) {
            partialResults?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull()?.let { if (it.isNotBlank()) partial = it }
        }
        override fun onEvent(eventType: Int, params: Bundle?) {}
    }
}

@Composable
fun rememberSpeech(onDone: (String) -> Unit): SpeechController {
    val context = LocalContext.current
    val latest by rememberUpdatedState(onDone)
    val controller = remember { SpeechController(context) { latest(it) } }
    val permission = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { controller.permissionResult(it) }
    controller.askPermission = { permission.launch(Manifest.permission.RECORD_AUDIO) }
    DisposableEffect(Unit) { onDispose { controller.release() } }
    return controller
}
