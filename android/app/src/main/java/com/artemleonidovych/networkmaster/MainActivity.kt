package com.artemleonidovych.networkmaster

import android.Manifest
import android.annotation.SuppressLint
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.net.Uri
import android.net.VpnService
import android.os.Build
import android.os.Bundle
import android.view.View
import android.view.ViewGroup
import android.view.WindowManager
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.webkit.WebViewAssetLoader
import org.json.JSONObject

class MainActivity : AppCompatActivity() {

    private lateinit var rootContainer: FrameLayout
    private lateinit var webView: WebView
    private lateinit var bridge: NetworkBridge
    private var pendingVpnMode: String = "auto"
    private var pendingPresetId: String = "cloudflare"
    private var pendingDnsPrimary: String = "1.1.1.1"
    private var pendingDnsSecondary: String = "1.0.0.1"
    private var pendingUseDoh: Boolean = true
    private var pendingServerProtocol: String = ""
    private var pendingServerHost: String = ""
    private var pendingServerPort: Int = 0
    private var pendingServerCountry: String = ""

    private val vpnPermissionLauncher = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult()
    ) { result ->
        if (result.resultCode == RESULT_OK) {
            launchVpnService(
                pendingVpnMode,
                pendingPresetId,
                pendingDnsPrimary,
                pendingDnsSecondary,
                pendingUseDoh,
                pendingServerProtocol,
                pendingServerHost,
                pendingServerPort,
                pendingServerCountry
            )
        } else {
            AnmVpnService.lastError = "Користувач відхилив системний дозвіл VPN."
            notifyVpnStateChanged()
        }
    }

    private val permissionLauncher = registerForActivityResult(
        ActivityResultContracts.RequestMultiplePermissions()
    ) {
        webView.post {
            webView.evaluateJavascript("window.dispatchEvent(new CustomEvent('anm-android-permissions-updated'));", null)
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        // Uniform edge-to-edge across Android 8-15+; rootContainer applies real native insets
        // around the WebView (Android WebView ignores View.setPadding() directly).
        WindowCompat.setDecorFitsSystemWindows(window, false)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            window.attributes = window.attributes.apply {
                layoutInDisplayCutoutMode = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                    WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_ALWAYS
                } else {
                    WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES
                }
            }
        }

        bridge = NetworkBridge(this)
        AnmVpnService.stateListener = { notifyVpnStateChanged() }

        val assetLoader = WebViewAssetLoader.Builder()
            .addPathHandler("/", object : WebViewAssetLoader.PathHandler {
                private val inner = WebViewAssetLoader.AssetsPathHandler(this@MainActivity)
                override fun handle(path: String): WebResourceResponse? {
                    val normalized = path.trimStart('/').ifEmpty { "index.html" }
                    return inner.handle("www/$normalized") ?: inner.handle(normalized)
                }
            })
            .build()

        rootContainer = FrameLayout(this).apply {
            layoutParams = ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
            setBackgroundColor(Color.parseColor("#171A21"))
        }

        webView = WebView(this).apply {
            setBackgroundColor(Color.parseColor("#0F1722"))
            settings.apply {
                javaScriptEnabled = true
                domStorageEnabled = true
                databaseEnabled = true
                allowFileAccess = false
                allowContentAccess = false
                mixedContentMode = WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE
                mediaPlaybackRequiresUserGesture = false
                useWideViewPort = true
                loadWithOverviewMode = true
                builtInZoomControls = false
                displayZoomControls = false
                userAgentString = "$userAgentString AdvancedNetworkMasterAndroid/${BuildConfig.VERSION_NAME}"
            }

            addJavascriptInterface(bridge, "AndroidNetworkBridge")
            webChromeClient = WebChromeClient()
            webViewClient = object : WebViewClient() {
                override fun shouldInterceptRequest(
                    view: WebView,
                    request: WebResourceRequest
                ): WebResourceResponse? {
                    return assetLoader.shouldInterceptRequest(request.url)
                }

                override fun shouldOverrideUrlLoading(
                    view: WebView,
                    request: WebResourceRequest
                ): Boolean {
                    val uri = request.url ?: return false
                    if (uri.host == "appassets.androidplatform.net") {
                        return false
                    }
                    return try {
                        startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(uri.toString())))
                        true
                    } catch (_: Exception) {
                        false
                    }
                }
            }
        }

        rootContainer.addView(
            webView,
            FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
        )

        ViewCompat.setOnApplyWindowInsetsListener(rootContainer) { v, insets ->
            val bars = insets.getInsets(
                WindowInsetsCompat.Type.systemBars()
                    or WindowInsetsCompat.Type.displayCutout()
                    or WindowInsetsCompat.Type.ime()
            )
            v.setPadding(bars.left, bars.top, bars.right, bars.bottom)
            WindowInsetsCompat.CONSUMED
        }

        rootContainer.addOnAttachStateChangeListener(object : View.OnAttachStateChangeListener {
            override fun onViewAttachedToWindow(v: View) {
                ViewCompat.requestApplyInsets(v)
            }

            override fun onViewDetachedFromWindow(v: View) = Unit
        })

        setContentView(rootContainer)
        applySystemBarTheme(true)
        ViewCompat.requestApplyInsets(rootContainer)

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                webView.evaluateJavascript(
                    "(typeof window.__anmHandleAndroidBack === 'function' ? window.__anmHandleAndroidBack() : false)"
                ) { result ->
                    if (result != "true") {
                        if (webView.canGoBack()) {
                            webView.goBack()
                        } else {
                            finish()
                        }
                    }
                }
            }
        })

        requestRuntimePermissions()
        webView.loadUrl("https://appassets.androidplatform.net/index.html")
    }

    override fun onResume() {
        super.onResume()
        if (::rootContainer.isInitialized) {
            ViewCompat.requestApplyInsets(rootContainer)
        }
    }

    @Suppress("DEPRECATION")
    fun applySystemBarTheme(isDark: Boolean) {
        val barColor = if (isDark) Color.parseColor("#171A21") else Color.parseColor("#FFFFFF")
        val bgColor = if (isDark) Color.parseColor("#0F1722") else Color.parseColor("#EDF2F7")
        if (::rootContainer.isInitialized) {
            rootContainer.setBackgroundColor(barColor)
        }
        if (::webView.isInitialized) {
            webView.setBackgroundColor(bgColor)
        }
        window.decorView.setBackgroundColor(barColor)
        window.statusBarColor = Color.TRANSPARENT
        window.navigationBarColor = Color.TRANSPARENT
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            window.isStatusBarContrastEnforced = false
            window.isNavigationBarContrastEnforced = false
        }
        val controller = WindowCompat.getInsetsController(window, window.decorView)
        controller.isAppearanceLightStatusBars = !isDark
        controller.isAppearanceLightNavigationBars = !isDark
    }

    fun requestRuntimePermissions() {
        val needed = buildList {
            if (ContextCompat.checkSelfPermission(this@MainActivity, Manifest.permission.ACCESS_FINE_LOCATION)
                != PackageManager.PERMISSION_GRANTED
            ) {
                add(Manifest.permission.ACCESS_FINE_LOCATION)
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                if (ContextCompat.checkSelfPermission(this@MainActivity, Manifest.permission.NEARBY_WIFI_DEVICES)
                    != PackageManager.PERMISSION_GRANTED
                ) {
                    add(Manifest.permission.NEARBY_WIFI_DEVICES)
                }
                if (ContextCompat.checkSelfPermission(this@MainActivity, Manifest.permission.POST_NOTIFICATIONS)
                    != PackageManager.PERMISSION_GRANTED
                ) {
                    add(Manifest.permission.POST_NOTIFICATIONS)
                }
            }
        }
        if (needed.isNotEmpty()) {
            permissionLauncher.launch(needed.toTypedArray())
        }
    }

    fun requestStartVpn(
        vpnMode: String,
        presetId: String,
        dnsPrimary: String,
        dnsSecondary: String,
        useDoh: Boolean,
        serverProtocol: String = "",
        serverHost: String = "",
        serverPort: Int = 0,
        serverCountry: String = ""
    ) {
        pendingVpnMode = vpnMode
        pendingPresetId = presetId
        pendingDnsPrimary = dnsPrimary
        pendingDnsSecondary = dnsSecondary
        pendingUseDoh = useDoh
        pendingServerProtocol = serverProtocol
        pendingServerHost = serverHost
        pendingServerPort = serverPort
        pendingServerCountry = serverCountry
        AnmVpnService.lastError = ""
        val prepareIntent = VpnService.prepare(this)
        if (prepareIntent != null) {
            vpnPermissionLauncher.launch(prepareIntent)
        } else {
            launchVpnService(
                vpnMode, presetId, dnsPrimary, dnsSecondary, useDoh,
                serverProtocol, serverHost, serverPort, serverCountry
            )
        }
    }

    private fun launchVpnService(
        vpnMode: String,
        presetId: String,
        dnsPrimary: String,
        dnsSecondary: String,
        useDoh: Boolean,
        serverProtocol: String,
        serverHost: String,
        serverPort: Int,
        serverCountry: String
    ) {
        val intent = Intent(this, AnmVpnService::class.java).apply {
            action = AnmVpnService.ACTION_START
            putExtra(AnmVpnService.EXTRA_VPN_MODE, vpnMode)
            putExtra(AnmVpnService.EXTRA_PRESET_ID, presetId)
            putExtra(AnmVpnService.EXTRA_DNS_PRIMARY, dnsPrimary)
            putExtra(AnmVpnService.EXTRA_DNS_SECONDARY, dnsSecondary)
            putExtra(AnmVpnService.EXTRA_USE_DOH, useDoh)
            putExtra(AnmVpnService.EXTRA_SERVER_PROTOCOL, serverProtocol)
            putExtra(AnmVpnService.EXTRA_SERVER_HOST, serverHost)
            putExtra(AnmVpnService.EXTRA_SERVER_PORT, serverPort)
            putExtra(AnmVpnService.EXTRA_SERVER_COUNTRY, serverCountry)
        }
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                startForegroundService(intent)
            } else {
                startService(intent)
            }
        } catch (e: Exception) {
            AnmVpnService.lastError = "Unable to start VPN service: ${e.message ?: "restricted"}"
        }
        webView.postDelayed({ notifyVpnStateChanged() }, 400)
    }

    fun stopVpnService() {
        if (!AnmVpnService.isRunning.get() && !AnmVpnService.isConnecting.get()) {
            notifyVpnStateChanged()
            return
        }
        val intent = Intent(this, AnmVpnService::class.java).apply {
            action = AnmVpnService.ACTION_STOP
        }
        try {
            startService(intent)
        } catch (_: Exception) {
            stopService(Intent(this, AnmVpnService::class.java))
        }
        webView.postDelayed({ notifyVpnStateChanged() }, 250)
    }

    private fun notifyVpnStateChanged() {
        if (!::webView.isInitialized) return
        val statusJson = bridge.getVpnStatus()
        val quoted = JSONObject.quote(statusJson)
        runOnUiThread {
            try {
                webView.evaluateJavascript(
                    "window.dispatchEvent(new CustomEvent('anm-android-vpn-state', { detail: JSON.parse($quoted) }));",
                    null
                )
            } catch (_: Exception) {
            }
        }
    }

    fun dispatchNativeCallback(callbackId: String, jsonPayload: String) {
        if (!::webView.isInitialized) return
        val safeId = JSONObject.quote(callbackId)
        val safePayload = JSONObject.quote(jsonPayload)
        runOnUiThread {
            try {
                webView.evaluateJavascript(
                    "if (typeof window.__anmNativeCallback === 'function') { window.__anmNativeCallback($safeId, $safePayload); }",
                    null
                )
            } catch (_: Exception) {
            }
        }
    }

    override fun onDestroy() {
        AnmVpnService.stateListener = null
        webView.removeJavascriptInterface("AndroidNetworkBridge")
        webView.destroy()
        super.onDestroy()
    }
}
