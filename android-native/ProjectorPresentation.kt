package com.lumenmap.studio

import android.annotation.SuppressLint
import android.app.Presentation
import android.content.Context
import android.graphics.Color
import android.os.Bundle
import android.view.Display
import android.view.View
import android.view.ViewGroup
import android.view.WindowManager
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import com.getcapacitor.WebViewLocalServer
import org.json.JSONObject

/**
 * Hosts a dedicated, hardware-accelerated WebView directly on an external HDMI /
 * USB-C DisplayPort Alt Mode projector screen.
 *
 * The controller UI remains on the phone screen while this Presentation renders
 * only the pure #000000 warped projection feed (?projector=1&native=1) with synced
 * video playback and 30 Hz audio-reactive frames.
 */
class ProjectorPresentation(
    outerContext: Context,
    display: Display,
    private val projectorUrl: String,
    private val localServer: WebViewLocalServer? = null
) : Presentation(outerContext, display) {

    private var webView: WebView? = null
    private var pageReady = false
    private var pendingStateJson: String? = null

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        window?.let { win ->
            win.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
            win.decorView.setBackgroundColor(Color.BLACK)
            WindowCompat.setDecorFitsSystemWindows(win, false)
            val insetsController = WindowInsetsControllerCompat(win, win.decorView)
            insetsController.systemBarsBehavior =
                WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
            insetsController.hide(WindowInsetsCompat.Type.systemBars())
        }

        val view = WebView(context).apply {
            layoutParams = ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
            setBackgroundColor(Color.BLACK)
            setLayerType(View.LAYER_TYPE_HARDWARE, null)
            settings.javaScriptEnabled = true
            settings.domStorageEnabled = true
            settings.databaseEnabled = true
            settings.allowFileAccess = true
            settings.allowContentAccess = true
            settings.mediaPlaybackRequiresUserGesture = false
            settings.mixedContentMode = WebSettings.MIXED_CONTENT_ALWAYS_ALLOW
            settings.cacheMode = WebSettings.LOAD_DEFAULT
            webChromeClient = WebChromeClient()
            webViewClient = object : WebViewClient() {
                override fun shouldInterceptRequest(
                    view: WebView?,
                    request: WebResourceRequest?
                ): WebResourceResponse? {
                    val req = request ?: return null
                    return localServer?.shouldInterceptRequest(req)
                        ?: super.shouldInterceptRequest(view, req)
                }

                override fun onPageFinished(view: WebView?, url: String?) {
                    super.onPageFinished(view, url)
                    if (url == null || url == "about:blank") return
                    pageReady = true
                    pendingStateJson?.let { json ->
                        pendingStateJson = null
                        pushState(json)
                    }
                }
            }
        }

        setContentView(view)
        webView = view
        view.loadUrl(projectorUrl)
    }

    /**
     * Forwards a live studio state packet JSON string into the projector WebView.
     */
    fun pushState(stateJson: String) {
        val view = webView ?: return
        if (!pageReady) {
            pendingStateJson = stateJson
            return
        }
        val quoted = JSONObject.quote(stateJson)
        val js = """
            window.__LUMENMAP_LAST_NATIVE_STATE__ = $quoted;
            window.dispatchEvent(new CustomEvent('lumenmap:nativeState', { detail: $quoted }));
        """.trimIndent()
        view.post {
            view.evaluateJavascript(js, null)
        }
    }

    /**
     * Forwards high-frequency (~30 Hz) live audio FFT levels for lockstep beat visuals.
     */
    fun pushAudioFrame(audioJson: String) {
        val view = webView ?: return
        if (!pageReady) return
        val quoted = JSONObject.quote(audioJson)
        val js = "window.dispatchEvent(new CustomEvent('lumenmap:nativeAudioFrame', { detail: $quoted }));"
        view.post {
            view.evaluateJavascript(js, null)
        }
    }

    override fun onStop() {
        pageReady = false
        super.onStop()
    }

    override fun dismiss() {
        webView?.let { v ->
            v.stopLoading()
            v.loadUrl("about:blank")
            v.destroy()
        }
        webView = null
        pageReady = false
        super.dismiss()
    }
}
