package com.lumenmap.studio

import android.Manifest
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.hardware.display.DisplayManager
import android.media.MediaRouter
import android.media.projection.MediaProjectionManager
import android.net.nsd.NsdManager
import android.net.nsd.NsdServiceInfo
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import android.util.Base64
import android.util.DisplayMetrics
import android.view.Display
import android.view.WindowManager
import android.webkit.JavascriptInterface
import android.webkit.PermissionRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat
import com.getcapacitor.BridgeActivity
import com.getcapacitor.BridgeWebChromeClient
import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.net.HttpURLConnection
import java.net.Inet4Address
import java.net.Inet6Address
import java.net.InetAddress
import java.net.URL
import java.util.concurrent.Executors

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
    private val discoveredServiceKeys = linkedMapOf<String, String>()
    private val activeNsdListeners = mutableListOf<NsdManager.DiscoveryListener>()
    private val nsdResolveQueue = ArrayDeque<NsdServiceInfo>()
    private var isResolvingNsd = false
    private var activeDiscoveryFailures = 0
    private var manuallyDismissed = false
    private var stopScanRunnable: Runnable? = null
    private val fetchExecutor = Executors.newFixedThreadPool(3)

    private val systemAudioLauncher = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult()
    ) { result ->
        if (result.resultCode == RESULT_OK && result.data != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            val svcIntent = Intent(this, AudioLoopbackService::class.java).apply {
                action = AudioLoopbackService.ACTION_START
                putExtra(AudioLoopbackService.EXTRA_RESULT_CODE, result.resultCode)
                putExtra(AudioLoopbackService.EXTRA_RESULT_DATA, result.data)
            }
            ContextCompat.startForegroundService(this, svcIntent)
        } else {
            notifyLoopbackState(false, "System audio capture permission was cancelled.")
        }
    }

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

        AudioLoopbackService.onAudioFrame = { json ->
            val safe = json.replace("\u2028", "\\u2028").replace("\u2029", "\\u2029")
            mainHandler.post {
                presentation?.pushAudioFrame(safe)
                bridge?.webView?.evaluateJavascript(
                    "window.dispatchEvent(new CustomEvent('lumenmap:nativeLoopbackAudioFrame', { detail: $safe }));",
                    null
                )
            }
        }
        AudioLoopbackService.onStateChanged = { active, err ->
            notifyLoopbackState(active, err)
        }

        requestStagePermissionsIfNeeded()
    }

    private fun notifyLoopbackState(active: Boolean, error: String?) {
        val obj = JSONObject().put("active", active)
        if (error != null) obj.put("error", error)
        val safe = obj.toString().replace("\u2028", "\\u2028").replace("\u2029", "\\u2029")
        mainHandler.post {
            bridge?.webView?.evaluateJavascript(
                "window.dispatchEvent(new CustomEvent('lumenmap:nativeLoopbackState', { detail: $safe }));",
                null
            )
        }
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
        AudioLoopbackService.onAudioFrame = null
        AudioLoopbackService.onStateChanged = null
        try {
            stopService(Intent(this, AudioLoopbackService::class.java))
        } catch (_: Exception) {
            // ignore
        }
        fetchExecutor.shutdownNow()
        super.onDestroy()
    }

    private fun getProjectorUrl(): String {
        val baseUrl = bridge?.webView?.url?.substringBefore("?")?.substringBefore("#")
            ?: "https://localhost/"
        return "${baseUrl}?projector=1&native=1"
    }

    private fun buildAllDisplaysArray(): JSONArray {
        val arr = JSONArray()
        val all = displayManager.displays
        for (disp in all) {
            val metrics = DisplayMetrics()
            @Suppress("DEPRECATION")
            disp.getRealMetrics(metrics)
            val isPrimary = disp.displayId == Display.DEFAULT_DISPLAY
            val obj = JSONObject()
                .put("id", "android_disp_${disp.displayId}")
                .put("displayId", disp.displayId)
                .put("label", disp.name ?: if (isPrimary) "Phone Display" else "External Display")
                .put("left", 0)
                .put("top", 0)
                .put("width", metrics.widthPixels)
                .put("height", metrics.heightPixels)
                .put("isPrimary", isPrimary)
                .put("refreshRate", disp.refreshRate.toInt())
                .put("scaleFactor", metrics.density.toDouble())
                .put("isNative", true)
            arr.put(obj)
        }
        return arr
    }

    private fun openPresentationOnDisplay(display: Display): Boolean {
        if (display.displayId == Display.DEFAULT_DISPLAY) return false
        manuallyDismissed = false
        val existing = presentation
        if (existing == null || existing.display.displayId != display.displayId) {
            dismissPresentation()
            try {
                val next = ProjectorPresentation(this, display, getProjectorUrl(), bridge?.localServer)
                next.show()
                lastStateJson?.let { next.pushState(it) }
                presentation = next
            } catch (_: Exception) {
                notifyController(JSONObject().put("connected", false))
                return false
            }
        }
        val metrics = DisplayMetrics()
        @Suppress("DEPRECATION")
        display.getRealMetrics(metrics)
        val info = JSONObject()
            .put("connected", true)
            .put("displayId", display.displayId)
            .put("name", display.name ?: "HDMI Projector")
            .put("width", metrics.widthPixels)
            .put("height", metrics.heightPixels)
        notifyController(info)
        return true
    }

    private fun syncExternalDisplay() {
        val displays = displayManager.getDisplays(DisplayManager.DISPLAY_CATEGORY_PRESENTATION)
        val external = displays.firstOrNull { it.displayId != Display.DEFAULT_DISPLAY }

        if (external == null) {
            manuallyDismissed = false
            dismissPresentation()
            notifyController(JSONObject().put("connected", false))
            return
        }

        if (manuallyDismissed) {
            notifyController(JSONObject().put("connected", false))
            return
        }

        openPresentationOnDisplay(external)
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
        info.put("displays", buildAllDisplaysArray())
        currentDisplayInfoJson = info.toString()
        val js = """
            window.__LUMENMAP_NATIVE_DISPLAY__ = $currentDisplayInfoJson;
            window.dispatchEvent(new CustomEvent('lumenmap:externalDisplayChanged', { detail: $currentDisplayInfoJson }));
        """.trimIndent()
        bridge?.webView?.post {
            bridge?.webView?.evaluateJavascript(js, null)
        }
    }

    private fun emitScanState(status: String, message: String, localNetworkReachable: Boolean) {
        val obj = JSONObject()
            .put("status", status)
            .put("message", message)
            .put("localNetworkReachable", localNetworkReachable)
        val safe = JSONObject.quote(obj.toString())
        val js = "window.dispatchEvent(new CustomEvent('lumenmap:nativeScanState', { detail: JSON.parse($safe) }));"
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

    private fun drainNsdResolveQueue() {
        if (isResolvingNsd) return
        val next = nsdResolveQueue.removeFirstOrNull() ?: return
        isResolvingNsd = true
        try {
            @Suppress("DEPRECATION")
            nsdManager.resolveService(next, object : NsdManager.ResolveListener {
                override fun onResolveFailed(serviceInfo: NsdServiceInfo, errorCode: Int) {
                    mainHandler.post {
                        isResolvingNsd = false
                        drainNsdResolveQueue()
                    }
                }

                override fun onServiceResolved(serviceInfo: NsdServiceInfo) {
                    mainHandler.post {
                        @Suppress("DEPRECATION")
                        val host = serviceInfo.host?.hostAddress
                        val port = serviceInfo.port
                        if (host != null && port > 0) {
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
                            val svcKey = "${serviceInfo.serviceType}|${serviceInfo.serviceName}"
                            discoveredServiceKeys[svcKey] = id
                            emitScanResults()
                        }
                        isResolvingNsd = false
                        drainNsdResolveQueue()
                    }
                }
            })
        } catch (_: Exception) {
            isResolvingNsd = false
            drainNsdResolveQueue()
        }
    }

    private fun startWirelessScanInternal() {
        stopWirelessScanInternal(emitStopped = false)
        discoveredDevices.clear()
        discoveredServiceKeys.clear()
        nsdResolveQueue.clear()
        isResolvingNsd = false
        activeDiscoveryFailures = 0

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            ContextCompat.checkSelfPermission(this, Manifest.permission.NEARBY_WIFI_DEVICES) != PackageManager.PERMISSION_GRANTED
        ) {
            ActivityCompat.requestPermissions(
                this,
                arrayOf(Manifest.permission.NEARBY_WIFI_DEVICES),
                REQUEST_STAGE_PERMS
            )
            emitScanState(
                "error",
                "Allow Nearby Wi-Fi Devices permission in Android Settings, then tap Scan Projectors again.",
                false
            )
            return
        }

        emitScanState(
            "scanning",
            "Scanning Android wireless displays and local mDNS services…",
            true
        )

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
                override fun onStartDiscoveryFailed(serviceType: String, errorCode: Int) {
                    mainHandler.post {
                        activeDiscoveryFailures += 1
                        if (activeDiscoveryFailures >= serviceTypes.size && discoveredDevices.isEmpty()) {
                            stopWirelessScanInternal(emitStopped = false)
                            emitScanState(
                                "error",
                                "Android mDNS discovery could not start (error $errorCode). Ensure Wi-Fi is enabled.",
                                false
                            )
                        }
                    }
                }
                override fun onStopDiscoveryFailed(serviceType: String, errorCode: Int) {}
                override fun onDiscoveryStopped(serviceType: String) {}
                override fun onServiceLost(service: NsdServiceInfo) {
                    mainHandler.post {
                        val svcKey = "${service.serviceType}|${service.serviceName}"
                        val id = discoveredServiceKeys.remove(svcKey)
                        if (id != null && discoveredDevices.remove(id) != null) {
                            emitScanResults()
                        }
                    }
                }

                override fun onServiceFound(service: NsdServiceInfo) {
                    mainHandler.post {
                        if (nsdResolveQueue.size < 24) {
                            nsdResolveQueue.addLast(service)
                            drainNsdResolveQueue()
                        }
                    }
                }
            }
            try {
                nsdManager.discoverServices(serviceType, NsdManager.PROTOCOL_DNS_SD, listener)
                activeNsdListeners.add(listener)
            } catch (_: Exception) {
                activeDiscoveryFailures += 1
            }
        }

        val autoStop = Runnable { stopWirelessScanInternal(emitStopped = true) }
        stopScanRunnable = autoStop
        mainHandler.postDelayed(autoStop, 6000L)
    }

    private fun stopWirelessScanInternal(emitStopped: Boolean = false) {
        stopScanRunnable?.let { mainHandler.removeCallbacks(it) }
        stopScanRunnable = null
        nsdResolveQueue.clear()
        isResolvingNsd = false
        val listeners = activeNsdListeners.toList()
        activeNsdListeners.clear()
        for (l in listeners) {
            try {
                nsdManager.stopServiceDiscovery(l)
            } catch (_: Exception) {
                // Already stopped
            }
        }
        if (emitStopped) {
            val count = discoveredDevices.size
            val msg = if (count > 0) {
                "Found $count nearby wireless display${if (count == 1) "" else "s"}."
            } else {
                "No projectors found. Ensure your phone and projector share the same Wi-Fi network, or tap Cast Settings."
            }
            emitScanState("done", msg, true)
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
        fun getAllDisplays(): String = buildAllDisplaysArray().toString()

        @JavascriptInterface
        fun openProjectorOnDisplay(displayId: Int): Boolean {
            val target = displayManager.getDisplay(displayId) ?: return false
            mainHandler.post { openPresentationOnDisplay(target) }
            return target.displayId != Display.DEFAULT_DISPLAY
        }

        @JavascriptInterface
        fun dismissProjector() {
            mainHandler.post {
                manuallyDismissed = true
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
                stopWirelessScanInternal(emitStopped = false)
            }
        }

        @JavascriptInterface
        fun getHasSystemAudioLoopback(): Boolean = Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q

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

        @JavascriptInterface
        fun fetchRemoteUrl(requestId: String, urlStr: String, maxBytes: Int) {
            val safeId = requestId.take(64)
            val limit = maxBytes.coerceIn(1024, 25 * 1024 * 1024)
            fetchExecutor.execute {
                val result = performSafeHttpFetch(urlStr, limit)
                result.put("requestId", safeId)
                val safeJson = result.toString()
                    .replace("\u2028", "\\u2028")
                    .replace("\u2029", "\\u2029")
                val js = "window.dispatchEvent(new CustomEvent('lumenmap:nativeFetchResult', { detail: $safeJson }));"
                bridge?.webView?.post {
                    bridge?.webView?.evaluateJavascript(js, null)
                }
            }
        }

        @JavascriptInterface
        fun startSystemAudioLoopback() {
            mainHandler.post {
                if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) {
                    notifyLoopbackState(false, "Internal system audio requires Android 10 or newer.")
                    return@post
                }
                if (ContextCompat.checkSelfPermission(
                        this@MainActivity,
                        Manifest.permission.RECORD_AUDIO
                    ) != PackageManager.PERMISSION_GRANTED
                ) {
                    ActivityCompat.requestPermissions(
                        this@MainActivity,
                        arrayOf(Manifest.permission.RECORD_AUDIO),
                        REQUEST_STAGE_PERMS
                    )
                    notifyLoopbackState(false, "Grant audio permission, then tap System Audio again.")
                    return@post
                }
                try {
                    val mpm = getSystemService(Context.MEDIA_PROJECTION_SERVICE) as MediaProjectionManager
                    systemAudioLauncher.launch(mpm.createScreenCaptureIntent())
                } catch (_: Exception) {
                    notifyLoopbackState(false, "Could not launch system audio capture prompt.")
                }
            }
        }

        @JavascriptInterface
        fun stopSystemAudioLoopback() {
            mainHandler.post {
                try {
                    val stopIntent = Intent(this@MainActivity, AudioLoopbackService::class.java).apply {
                        action = AudioLoopbackService.ACTION_STOP
                    }
                    startService(stopIntent)
                } catch (_: Exception) {
                    notifyLoopbackState(false, null)
                }
            }
        }
    }

    private fun isDisallowedAddress(addr: InetAddress): Boolean {
        if (addr.isAnyLocalAddress || addr.isLoopbackAddress || addr.isLinkLocalAddress ||
            addr.isSiteLocalAddress || addr.isMulticastAddress
        ) {
            return true
        }
        val raw = addr.address
        if (addr is Inet4Address && raw.size == 4) {
            val a = raw[0].toInt() and 0xFF
            val b = raw[1].toInt() and 0xFF
            if (a == 0 || a == 10 || a == 127) return true
            if (a == 100 && b in 64..127) return true // CGNAT
            if (a == 169 && b == 254) return true // Link-local / metadata
            if (a == 172 && b in 16..31) return true
            if (a == 192 && b == 168) return true
            if (a >= 224) return true
            return false
        }
        if (addr is Inet6Address && raw.size == 16) {
            // Check IPv4-mapped IPv6 (::ffff:a.b.c.d)
            var isV4Mapped = true
            for (i in 0..9) if (raw[i].toInt() != 0) isV4Mapped = false
            if (isV4Mapped && (raw[10].toInt() and 0xFF) == 0xFF && (raw[11].toInt() and 0xFF) == 0xFF) {
                val mapped = InetAddress.getByAddress(raw.copyOfRange(12, 16))
                return isDisallowedAddress(mapped)
            }
            val first = raw[0].toInt() and 0xFF
            if ((first and 0xFE) == 0xFC) return true // fc00::/7 unique local
            return false
        }
        return false
    }

    private fun ensurePublicHttpUrl(rawUrl: String): URL {
        val url = URL(rawUrl)
        val proto = url.protocol.lowercase()
        if (proto != "http" && proto != "https") {
            throw SecurityException("Only http and https URLs are allowed")
        }
        val host = url.host ?: throw SecurityException("Missing host")
        val lower = host.lowercase()
        if (lower == "localhost" || lower.endsWith(".localhost") || lower.endsWith(".local")) {
            throw SecurityException("Local network addresses are blocked")
        }
        val addrs = InetAddress.getAllByName(host)
        if (addrs.isEmpty()) throw SecurityException("Could not resolve host")
        for (a in addrs) {
            if (isDisallowedAddress(a)) {
                throw SecurityException("Private or local network addresses are blocked")
            }
        }
        return url
    }

    private fun performSafeHttpFetch(startUrl: String, maxBytes: Int): JSONObject {
        var currentUrlStr = startUrl.trim()
        var conn: HttpURLConnection? = null
        try {
            var hops = 0
            while (true) {
                val url = ensurePublicHttpUrl(currentUrlStr)
                conn = (url.openConnection() as HttpURLConnection).apply {
                    instanceFollowRedirects = false
                    connectTimeout = 10000
                    readTimeout = 15000
                    requestMethod = "GET"
                    setRequestProperty("User-Agent", "LumenMapStudio-Android/1.1")
                    setRequestProperty("Accept", "*/*")
                }
                val code = conn.responseCode
                if (code in listOf(301, 302, 303, 307, 308)) {
                    val loc = conn.getHeaderField("Location")
                        ?: return JSONObject().put("ok", false).put("status", code).put("error", "Redirect missing Location")
                    conn.disconnect()
                    conn = null
                    if (++hops > 4) {
                        return JSONObject().put("ok", false).put("status", 502).put("error", "Too many redirects")
                    }
                    currentUrlStr = URL(url, loc).toString()
                    continue
                }
                if (code !in 200..299) {
                    return JSONObject().put("ok", false).put("status", code).put("error", "HTTP $code")
                }
                val contentType = conn.contentType ?: "application/octet-stream"
                val contentLength = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
                    conn.contentLengthLong
                } else {
                    conn.contentLength.toLong()
                }
                if (contentLength > maxBytes) {
                    return JSONObject().put("ok", false).put("status", 413).put("error", "File is too large")
                }
                val out = ByteArrayOutputStream()
                val buf = ByteArray(16 * 1024)
                var total = 0
                conn.inputStream.use { stream ->
                    while (true) {
                        val n = stream.read(buf)
                        if (n <= 0) break
                        total += n
                        if (total > maxBytes) {
                            return JSONObject().put("ok", false).put("status", 413).put("error", "File is too large")
                        }
                        out.write(buf, 0, n)
                    }
                }
                val encoded = Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP)
                return JSONObject()
                    .put("ok", true)
                    .put("status", code)
                    .put("contentType", contentType)
                    .put("base64", encoded)
            }
        } catch (ex: Exception) {
            return JSONObject()
                .put("ok", false)
                .put("status", 0)
                .put("error", ex.message ?: "Native fetch failed")
        } finally {
            try {
                conn?.disconnect()
            } catch (_: Exception) {
                // ignore
            }
        }
    }

    companion object {
        private const val REQUEST_STAGE_PERMS = 1001
        private const val REQUEST_WEBVIEW_MEDIA_PERMS = 1002
    }
}
