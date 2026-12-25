package com.lumenmap.studio

import android.Manifest
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.hardware.display.DisplayManager
import android.media.MediaRouter
import android.net.nsd.NsdManager
import android.net.nsd.NsdServiceInfo
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import android.util.DisplayMetrics
import android.view.Display
import android.view.WindowManager
import android.webkit.JavascriptInterface
import android.webkit.PermissionRequest
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat
import com.getcapacitor.BridgeActivity
import com.getcapacitor.BridgeWebChromeClient
import org.json.JSONArray
import org.json.JSONObject

/**
 * Drop-in Capacitor MainActivity with:
 * 1) Real DisplayManager dual-screen HDMI output (ProjectorPresentation)
 * 2) 30 Hz live Audio Frame + State forwarding to external HDMI display
 * 3) Runtime Microphone / Camera / Media permissions + WebView WebChromeClient grant
 * 4) Real NsdManager (mDNS) + MediaRouter nearby wireless display scanning
 * 5) System Wireless Display / Cast settings launcher
 */
class MainActivity : BridgeActivity() {

    private lateinit var displayManager: DisplayManager
    private lateinit var nsdManager: NsdManager
    private lateinit var mediaRouter: MediaRouter
    private var presentation: ProjectorPresentation? = null
    private var currentDisplayInfoJson: String = JSONObject().put("connected", false).toString()
    private var lastStateJson: String? = null
    private val mainHandler = Handler(Looper.getMainLooper())
    private var pendingWebPermissionRequest: PermissionRequest? = null

    private val discoveredDevices = linkedMapOf<String, JSONObject>()
    private val activeNsdListeners = mutableListOf<NsdManager.DiscoveryListener>()
    private var stopScanRunnable: Runnable? = null

    private val displayListener = object : DisplayManager.DisplayListener {
        override fun onDisplayAdded(displayId: Int) = syncExternalDisplay()
        override fun onDisplayRemoved(displayId: Int) = syncExternalDisplay()
        override fun onDisplayChanged(displayId: Int) = syncExternalDisplay()
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)

        displayManager = getSystemService(Context.DISPLAY_SERVICE) as DisplayManager
        nsdManager = getSystemService(Context.NSD_SERVICE) as NsdManager
        mediaRouter = getSystemService(Context.MEDIA_ROUTER_SERVICE) as MediaRouter

        bridge?.let { capBridge ->
            val webView = capBridge.webView
            webView.settings.mediaPlaybackRequiresUserGesture = false
            webView.settings.databaseEnabled = true
            webView.settings.allowFileAccess = true
            webView.settings.allowContentAccess = true
            webView.addJavascriptInterface(AndroidProjectorBridge(), "LumenMapAndroidBridge")
            webView.webChromeClient = object : BridgeWebChromeClient(capBridge) {
                override fun onPermissionRequest(request: PermissionRequest) {
                    mainHandler.post {
                        handleWebPermissionRequest(request)
                    }
                }
            }
        }

        requestStagePermissionsIfNeeded()
    }

    private fun requiredRuntimePermissions(): List<String> {
        val perms = mutableListOf(
            Manifest.permission.RECORD_AUDIO,
            Manifest.permission.CAMERA
        )
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            perms.add(Manifest.permission.READ_MEDIA_IMAGES)
            perms.add(Manifest.permission.READ_MEDIA_VIDEO)
            perms.add(Manifest.permission.NEARBY_WIFI_DEVICES)
        } else {
            perms.add(Manifest.permission.READ_EXTERNAL_STORAGE)
        }
        return perms
    }

    private fun requestStagePermissionsIfNeeded() {
        val missing = requiredRuntimePermissions().filter {
            ContextCompat.checkSelfPermission(this, it) != PackageManager.PERMISSION_GRANTED
        }
        if (missing.isNotEmpty()) {
            ActivityCompat.requestPermissions(this, missing.toTypedArray(), REQUEST_STAGE_PERMS)
        }
    }

    private fun handleWebPermissionRequest(request: PermissionRequest) {
        val neededAndroidPerms = mutableListOf<String>()
        for (res in request.resources) {
            if (res == PermissionRequest.RESOURCE_AUDIO_CAPTURE &&
                ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED
            ) {
                neededAndroidPerms.add(Manifest.permission.RECORD_AUDIO)
            }
            if (res == PermissionRequest.RESOURCE_VIDEO_CAPTURE &&
                ContextCompat.checkSelfPermission(this, Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED
            ) {
                neededAndroidPerms.add(Manifest.permission.CAMERA)
            }
        }
        if (neededAndroidPerms.isEmpty()) {
            request.grant(request.resources)
        } else {
            pendingWebPermissionRequest = request
            ActivityCompat.requestPermissions(this, neededAndroidPerms.toTypedArray(), REQUEST_WEBVIEW_MEDIA_PERMS)
        }
    }

    override fun onRequestPermissionsResult(
        requestCode: Int,
        permissions: Array<out String>,
        grantResults: IntArray
    ) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (requestCode == REQUEST_WEBVIEW_MEDIA_PERMS) {
            val req = pendingWebPermissionRequest
            pendingWebPermissionRequest = null
            if (req != null) {
                val allowed = mutableListOf<String>()
                for (res in req.resources) {
                    if (res == PermissionRequest.RESOURCE_AUDIO_CAPTURE &&
                        ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED
                    ) {
                        allowed.add(res)
                    } else if (res == PermissionRequest.RESOURCE_VIDEO_CAPTURE &&
                        ContextCompat.checkSelfPermission(this, Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED
                    ) {
                        allowed.add(res)
                    }
                }
                if (allowed.isNotEmpty()) {
                    req.grant(allowed.toTypedArray())
                } else {
                    req.deny()
                }
            }
        }
    }

    override fun onResume() {
        super.onResume()
        displayManager.registerDisplayListener(displayListener, mainHandler)
        syncExternalDisplay()
    }

    override fun onPause() {
        stopWirelessScanInternal()
        displayManager.unregisterDisplayListener(displayListener)
        super.onPause()
    }

    override fun onDestroy() {
        stopWirelessScanInternal()
        dismissPresentation()
        super.onDestroy()
    }

    private fun getProjectorUrl(): String {
        val baseUrl = bridge?.webView?.url?.substringBefore("?")?.substringBefore("#")
            ?: "https://localhost/"
        return "${baseUrl}?projector=1&native=1"
    }

    private fun syncExternalDisplay() {
        val displays = displayManager.getDisplays(DisplayManager.DISPLAY_CATEGORY_PRESENTATION)
        val external = displays.firstOrNull { it.displayId != Display.DEFAULT_DISPLAY }

        if (external != null) {
            val existing = presentation
            if (existing == null || existing.display.displayId != external.displayId) {
                dismissPresentation()
                try {
                    val next = ProjectorPresentation(this, external, getProjectorUrl(), bridge?.localServer)
                    next.show()
                    lastStateJson?.let { next.pushState(it) }
                    presentation = next
                } catch (_: Exception) {
                    notifyController(JSONObject().put("connected", false))
                    return
                }
            }

            val metrics = DisplayMetrics()
            @Suppress("DEPRECATION")
            external.getRealMetrics(metrics)

            val info = JSONObject()
                .put("connected", true)
                .put("displayId", external.displayId)
                .put("name", external.name ?: "HDMI Projector")
                .put("width", metrics.widthPixels)
                .put("height", metrics.heightPixels)
            notifyController(info)
        } else {
            dismissPresentation()
            notifyController(JSONObject().put("connected", false))
        }
    }

    private fun dismissPresentation() {
        try {
            presentation?.dismiss()
        } catch (_: Exception) {
            // Display may already be detached
        }
        presentation = null
    }

    private fun notifyController(info: JSONObject) {
        currentDisplayInfoJson = info.toString()
        val js = """
            window.__LUMENMAP_NATIVE_DISPLAY__ = $currentDisplayInfoJson;
            window.dispatchEvent(new CustomEvent('lumenmap:externalDisplayChanged', { detail: $currentDisplayInfoJson }));
        """.trimIndent()
        bridge?.webView?.post {
            bridge?.webView?.evaluateJavascript(js, null)
        }
    }

    private fun emitScanResults() {
        val arr = JSONArray()
        discoveredDevices.values.forEach { arr.put(it) }
        val js = "window.dispatchEvent(new CustomEvent('lumenmap:nativeScanResults', { detail: ${arr} }));"
        bridge?.webView?.post {
            bridge?.webView?.evaluateJavascript(js, null)
        }
    }

    private fun startWirelessScanInternal() {
        stopWirelessScanInternal()
        discoveredDevices.clear()

        // 1) Collect live MediaRouter wireless video routes already visible to Android OS
        try {
            val routeCount = mediaRouter.routeCount
            for (i in 0 until routeCount) {
                val route = mediaRouter.getRouteAt(i)
                val isLiveVideo = (route.supportedTypes and MediaRouter.ROUTE_TYPE_LIVE_VIDEO) != 0
                val isDefault = route == mediaRouter.defaultRoute
                if (isLiveVideo && !isDefault) {
                    val routeName = route.name?.toString()?.take(64) ?: "Wireless Display"
                    val id = "mr_${routeName.hashCode()}"
                    discoveredDevices[id] = JSONObject()
                        .put("id", id)
                        .put("name", routeName)
                        .put("protocolLabel", "Android MediaRouter")
                        .put("source", "native_android")
                }
            }
            emitScanResults()
        } catch (_: Exception) {
            // Continue with NSD scan
        }

        // 2) Run real mDNS discovery via NsdManager for Cast, AirPlay, and Display services
        val serviceTypes = listOf("_googlecast._tcp.", "_airplay._tcp.", "_display._tcp.")
        for (serviceType in serviceTypes) {
            val listener = object : NsdManager.DiscoveryListener {
                override fun onDiscoveryStarted(regType: String) {}
                override fun onStartDiscoveryFailed(serviceType: String, errorCode: Int) {}
                override fun onStopDiscoveryFailed(serviceType: String, errorCode: Int) {}
                override fun onDiscoveryStopped(serviceType: String) {}
                override fun onServiceLost(service: NsdServiceInfo) {}

                override fun onServiceFound(service: NsdServiceInfo) {
                    try {
                        @Suppress("DEPRECATION")
                        nsdManager.resolveService(service, object : NsdManager.ResolveListener {
                            override fun onResolveFailed(serviceInfo: NsdServiceInfo, errorCode: Int) {}
                            override fun onServiceResolved(serviceInfo: NsdServiceInfo) {
                                @Suppress("DEPRECATION")
                                val host = serviceInfo.host?.hostAddress ?: return
                                val port = serviceInfo.port
                                val name = serviceInfo.serviceName?.take(64) ?: "Network Display"
                                val id = "nsd_${host}_${port}"
                                val protocol = when {
                                    serviceInfo.serviceType.contains("googlecast") -> "Android mDNS · Cast"
                                    serviceInfo.serviceType.contains("airplay") -> "Android mDNS · AirPlay"
                                    else -> "Android mDNS · Display"
                                }
                                discoveredDevices[id] = JSONObject()
                                    .put("id", id)
                                    .put("name", name)
                                    .put("address", host)
                                    .put("port", port)
                                    .put("protocolLabel", protocol)
                                    .put("reachableHint", "$host:$port")
                                    .put("source", "native_android")
                                mainHandler.post { emitScanResults() }
                            }
                        })
                    } catch (_: Exception) {
                        // Ignore concurrent resolve throttling
                    }
                }
            }
            try {
                nsdManager.discoverServices(serviceType, NsdManager.PROTOCOL_DNS_SD, listener)
                activeNsdListeners.add(listener)
            } catch (_: Exception) {
                // Ignore if service discovery unavailable
            }
        }

        val autoStop = Runnable { stopWirelessScanInternal() }
        stopScanRunnable = autoStop
        mainHandler.postDelayed(autoStop, 6000L)
    }

    private fun stopWirelessScanInternal() {
        stopScanRunnable?.let { mainHandler.removeCallbacks(it) }
        stopScanRunnable = null
        val listeners = activeNsdListeners.toList()
        activeNsdListeners.clear()
        for (l in listeners) {
            try {
                nsdManager.stopServiceDiscovery(l)
            } catch (_: Exception) {
                // Already stopped
            }
        }
    }

    inner class AndroidProjectorBridge {
        @JavascriptInterface
        fun sendProjectorState(stateJson: String) {
            mainHandler.post {
                lastStateJson = stateJson
                presentation?.pushState(stateJson)
            }
        }

        @JavascriptInterface
        fun sendAudioFrame(audioJson: String) {
            mainHandler.post {
                presentation?.pushAudioFrame(audioJson)
            }
        }

        @JavascriptInterface
        fun getExternalDisplayInfo(): String = currentDisplayInfoJson

        @JavascriptInterface
        fun dismissProjector() {
            mainHandler.post {
                dismissPresentation()
                notifyController(JSONObject().put("connected", false))
            }
        }

        @JavascriptInterface
        fun startWirelessScan() {
            mainHandler.post {
                startWirelessScanInternal()
            }
        }

        @JavascriptInterface
        fun stopWirelessScan() {
            mainHandler.post {
                stopWirelessScanInternal()
            }
        }

        @JavascriptInterface
        fun openWirelessDisplaySettings() {
            mainHandler.post {
                try {
                    startActivity(Intent(Settings.ACTION_CAST_SETTINGS))
                } catch (_: Exception) {
                    try {
                        startActivity(Intent(Settings.ACTION_DISPLAY_SETTINGS))
                    } catch (_: Exception) {
                        // No settings activity available
                    }
                }
            }
        }

        @JavascriptInterface
        fun setKeepScreenOn(enabled: Boolean) {
            mainHandler.post {
                if (enabled) {
                    window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
                } else {
                    window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
                }
            }
        }
    }

    companion object {
        private const val REQUEST_STAGE_PERMS = 1001
        private const val REQUEST_WEBVIEW_MEDIA_PERMS = 1002
    }
}
