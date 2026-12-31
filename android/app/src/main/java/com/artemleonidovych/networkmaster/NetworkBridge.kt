package com.artemleonidovych.networkmaster

import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.net.Uri
import android.net.wifi.WifiManager
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import android.provider.Settings
import android.util.Base64
import android.webkit.JavascriptInterface
import android.widget.Toast
import androidx.core.content.FileProvider
import org.json.JSONArray
import org.json.JSONObject
import java.io.BufferedReader
import java.io.File
import java.io.FileOutputStream
import java.io.InputStreamReader
import java.net.HttpURLConnection
import java.net.Inet4Address
import java.net.InetAddress
import java.net.InetSocketAddress
import java.net.Socket
import java.net.URL
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors

class NetworkBridge(private val activity: MainActivity) {

    private val bgExecutor = Executors.newCachedThreadPool()
    private val ovpnCache = ConcurrentHashMap<String, Pair<String, String>>() // ip -> (countryCode, sanitizedOvpn)

    companion object {
        private val SAFE_HOST_REGEX = Regex("""^[a-zA-Z0-9._-]{1,128}$""")
        private val SAFE_IPV4_REGEX = Regex("""^((25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(25[0-5]|2[0-4]\d|1?\d?\d)$""")
        private val SAFE_CALLBACK_REGEX = Regex("""^[a-zA-Z0-9_]{1,64}$""")
        private val DANGEROUS_OVPN_LINE = Regex(
            """^\s*(script-security|up|down|ipchange|route-up|route-pre-down|client-connect|client-disconnect|learn-address|tls-verify|plugin|management|setenv|config|cd|chroot|log|askpass)\b""",
            RegexOption.IGNORE_CASE
        )
    }

    @JavascriptInterface
    fun getPlatformInfo(): String {
        return JSONObject().apply {
            put("isAndroid", true)
            put("versionName", BuildConfig.VERSION_NAME)
            put("versionCode", BuildConfig.VERSION_CODE)
            put("sdkInt", Build.VERSION.SDK_INT)
            put("androidRelease", Build.VERSION.RELEASE ?: "")
            put("manufacturer", Build.MANUFACTURER ?: "")
            put("model", Build.MODEL ?: "")
        }.toString()
    }

    @JavascriptInterface
    fun getWifiNetworkInfo(): String {
        val out = JSONObject()
        try {
            val cm = activity.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
            val activeNet = cm.activeNetwork
            val caps = activeNet?.let { cm.getNetworkCapabilities(it) }
            val linkProps = activeNet?.let { cm.getLinkProperties(it) }

            val transport = when {
                caps == null -> "NONE"
                caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) -> "WIFI"
                caps.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET) -> "ETHERNET"
                caps.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR) -> "CELLULAR"
                caps.hasTransport(NetworkCapabilities.TRANSPORT_VPN) -> "VPN"
                else -> "OTHER"
            }

            var ipv4 = ""
            var prefixLength = 24
            var gateway = ""
            val dnsList = JSONArray()

            linkProps?.linkAddresses?.forEach { la ->
                val addr = la.address
                if (addr is Inet4Address && !addr.isLoopbackAddress && ipv4.isEmpty()) {
                    ipv4 = addr.hostAddress ?: ""
                    prefixLength = la.prefixLength
                }
            }

            linkProps?.routes?.forEach { route ->
                val gw = route.gateway
                if (route.isDefaultRoute && gw is Inet4Address && gateway.isEmpty()) {
                    gateway = gw.hostAddress ?: ""
                }
            }

            linkProps?.dnsServers?.forEach { dns ->
                if (dns is Inet4Address) {
                    dns.hostAddress?.let { dnsList.put(it) }
                }
            }

            var ssid = ""
            var bssid = ""
            var linkSpeedMbps = 0
            var frequencyMhz = 0
            var rssiDbm = 0

            try {
                val wm = activity.applicationContext.getSystemService(Context.WIFI_SERVICE) as WifiManager
                @Suppress("DEPRECATION")
                val info = wm.connectionInfo
                if (info != null) {
                    val rawSsid = info.ssid ?: ""
                    ssid = rawSsid.trim('"').let { if (it == "<unknown ssid>") "" else it }
                    bssid = info.bssid ?: ""
                    linkSpeedMbps = info.linkSpeed
                    frequencyMhz = info.frequency
                    rssiDbm = info.rssi
                }
            } catch (_: Exception) {
            }

            val subnetMask = prefixToMask(prefixLength)
            val prefix = ipv4.split(".").take(3).takeIf { it.size == 3 }?.joinToString(".") ?: ""

            out.put("ok", true)
            out.put("transport", transport)
            out.put("ssid", ssid)
            out.put("bssid", bssid)
            out.put("ipAddress", ipv4)
            out.put("subnetMask", subnetMask)
            out.put("prefixLength", prefixLength)
            out.put("subnetPrefix", prefix)
            out.put("gateway", gateway)
            out.put("dnsServers", dnsList)
            out.put("linkSpeedMbps", linkSpeedMbps)
            out.put("frequencyMhz", frequencyMhz)
            out.put("rssiDbm", rssiDbm)
            out.put("vpnActive", AnmVpnService.isRunning.get() || (caps?.hasTransport(NetworkCapabilities.TRANSPORT_VPN) == true))
        } catch (e: Exception) {
            out.put("ok", false)
            out.put("error", e.message ?: "Unable to read network info")
        }
        return out.toString()
    }

    @JavascriptInterface
    fun fetchPublicIpAsync(callbackId: String) {
        if (!SAFE_CALLBACK_REGEX.matches(callbackId)) return
        bgExecutor.execute {
            val out = JSONObject()
            try {
                val body = httpGetString("https://ipwho.is/", 5000)
                if (body != null) {
                    val json = JSONObject(body)
                    if (json.optBoolean("success", false)) {
                        val conn = json.optJSONObject("connection")
                        out.put("ok", true)
                        out.put("ip", json.optString("ip", ""))
                        out.put("country", json.optString("country", ""))
                        out.put("countryCode", json.optString("country_code", ""))
                        out.put("city", json.optString("city", ""))
                        out.put("isp", conn?.optString("isp", "") ?: conn?.optString("org", "") ?: "")
                        activity.dispatchNativeCallback(callbackId, out.toString())
                        return@execute
                    }
                }
                val ipify = httpGetString("https://api.ipify.org?format=json", 4000)
                if (ipify != null) {
                    val j = JSONObject(ipify)
                    out.put("ok", true)
                    out.put("ip", j.optString("ip", ""))
                    out.put("country", "")
                    out.put("countryCode", "")
                    out.put("city", "")
                    out.put("isp", "")
                } else {
                    out.put("ok", false)
                    out.put("error", "Offline or unable to reach IP lookup service")
                }
            } catch (e: Exception) {
                out.put("ok", false)
                out.put("error", e.message ?: "IP lookup error")
            }
            activity.dispatchNativeCallback(callbackId, out.toString())
        }
    }

    @JavascriptInterface
    fun scanLanAsync(subnetPrefix: String, callbackId: String) {
        if (!SAFE_CALLBACK_REGEX.matches(callbackId)) return
        bgExecutor.execute {
            val netInfo = JSONObject(getWifiNetworkInfo())
            val effectivePrefix = subnetPrefix.trim().ifEmpty { netInfo.optString("subnetPrefix", "") }
            val gateway = netInfo.optString("gateway", "")
            val localIp = netInfo.optString("ipAddress", "")

            if (effectivePrefix.isEmpty()) {
                val err = JSONObject().apply {
                    put("ok", false)
                    put("error", "No active Wi-Fi IPv4 subnet detected")
                    put("devices", JSONArray())
                }
                activity.dispatchNativeCallback(callbackId, err.toString())
                return@execute
            }

            val res = LanScanner.scanSubnet(effectivePrefix, gateway, localIp) { done, total ->
                val prog = JSONObject().apply {
                    put("type", "progress")
                    put("done", done)
                    put("total", total)
                }
                activity.dispatchNativeCallback("${callbackId}_progress", prog.toString())
            }
            activity.dispatchNativeCallback(callbackId, res.toString())
        }
    }

    @JavascriptInterface
    fun pingHostAsync(host: String, count: Int, callbackId: String) {
        if (!SAFE_CALLBACK_REGEX.matches(callbackId)) return
        val cleanHost = host.trim()
        if (!SAFE_HOST_REGEX.matches(cleanHost)) {
            val err = JSONObject().apply {
                put("ok", false)
                put("error", "Invalid host")
            }
            activity.dispatchNativeCallback(callbackId, err.toString())
            return
        }
        val safeCount = count.coerceIn(1, 6)

        bgExecutor.execute {
            val out = JSONObject()
            try {
                val pb = ProcessBuilder("/system/bin/ping", "-c", safeCount.toString(), "-W", "2", cleanHost)
                pb.redirectErrorStream(true)
                val proc = pb.start()
                val outputText = BufferedReader(InputStreamReader(proc.inputStream)).use { it.readText() }
                val exitCode = proc.waitFor()

                val times = Regex("""time=([0-9.]+)\s*ms""")
                    .findAll(outputText)
                    .mapNotNull { it.groupValues[1].toDoubleOrNull() }
                    .toList()

                if (times.isNotEmpty()) {
                    out.put("ok", true)
                    out.put("host", cleanHost)
                    out.put("sent", safeCount)
                    out.put("received", times.size)
                    out.put("minMs", times.min())
                    out.put("avgMs", times.average())
                    out.put("maxMs", times.max())
                    out.put("raw", outputText.take(600))
                } else {
                    val tcpMs = probeTcpLatency(cleanHost, intArrayOf(443, 80, 9100))
                    if (tcpMs > 0) {
                        out.put("ok", true)
                        out.put("host", cleanHost)
                        out.put("sent", 1)
                        out.put("received", 1)
                        out.put("minMs", tcpMs.toDouble())
                        out.put("avgMs", tcpMs.toDouble())
                        out.put("maxMs", tcpMs.toDouble())
                        out.put("raw", "TCP probe succeeded in ${tcpMs} ms (ICMP blocked)")
                    } else {
                        out.put("ok", false)
                        out.put("host", cleanHost)
                        out.put("error", "Host unreachable (exit $exitCode)")
                        out.put("raw", outputText.take(400))
                    }
                }
            } catch (e: Exception) {
                out.put("ok", false)
                out.put("error", e.message ?: "Ping error")
            }
            activity.dispatchNativeCallback(callbackId, out.toString())
        }
    }

    @JavascriptInterface
    fun runSpeedTestAsync(callbackId: String) {
        if (!SAFE_CALLBACK_REGEX.matches(callbackId)) return
        bgExecutor.execute {
            val out = JSONObject()
            try {
                // 1) Ping phase (4 probes to Cloudflare edge)
                val pings = mutableListOf<Long>()
                for (i in 0 until 4) {
                    val t0 = System.nanoTime()
                    val conn = (URL("https://speed.cloudflare.com/__down?bytes=0").openConnection() as HttpURLConnection).apply {
                        connectTimeout = 4000
                        readTimeout = 4000
                        useCaches = false
                    }
                    try {
                        conn.responseCode
                        val ms = ((System.nanoTime() - t0) / 1_000_000L).coerceAtLeast(1L)
                        pings.add(ms)
                    } finally {
                        conn.disconnect()
                    }
                }
                val pingMs = if (pings.isNotEmpty()) pings.min() else 0L
                val jitterMs = if (pings.size >= 2) (pings.max() - pings.min()) else 0L
                activity.dispatchNativeCallback(
                    "${callbackId}_progress",
                    JSONObject().apply {
                        put("phase", "download")
                        put("pingMs", pingMs)
                        put("jitterMs", jitterMs)
                        put("mbps", 0.0)
                    }.toString()
                )

                // 2) Download phase (5 MB stream from Cloudflare edge)
                val dlStart = System.nanoTime()
                var dlBytes = 0L
                var dlMbps = 0.0
                val dlConn = (URL("https://speed.cloudflare.com/__down?bytes=5000000").openConnection() as HttpURLConnection).apply {
                    connectTimeout = 8000
                    readTimeout = 15000
                    useCaches = false
                }
                try {
                    val buf = ByteArray(32768)
                    var lastEmit = dlStart
                    dlConn.inputStream.use { input ->
                        while (true) {
                            val n = input.read(buf)
                            if (n <= 0) break
                            dlBytes += n
                            val now = System.nanoTime()
                            if (now - lastEmit > 160_000_000L) {
                                lastEmit = now
                                val sec = ((now - dlStart) / 1_000_000_000.0).coerceAtLeast(0.05)
                                dlMbps = (dlBytes * 8.0) / (sec * 1_000_000.0)
                                activity.dispatchNativeCallback(
                                    "${callbackId}_progress",
                                    JSONObject().apply {
                                        put("phase", "download")
                                        put("pingMs", pingMs)
                                        put("jitterMs", jitterMs)
                                        put("mbps", Math.round(dlMbps * 10.0) / 10.0)
                                    }.toString()
                                )
                            }
                        }
                    }
                    val totalDlSec = ((System.nanoTime() - dlStart) / 1_000_000_000.0).coerceAtLeast(0.05)
                    dlMbps = (dlBytes * 8.0) / (totalDlSec * 1_000_000.0)
                } finally {
                    dlConn.disconnect()
                }

                // 3) Upload phase (1.5 MB POST to Cloudflare edge)
                val ulBytes = 1_500_000
                val payload = ByteArray(32768) { (it and 0xFF).toByte() }
                val ulStart = System.nanoTime()
                var ulMbps = 0.0
                val ulConn = (URL("https://speed.cloudflare.com/__up").openConnection() as HttpURLConnection).apply {
                    requestMethod = "POST"
                    doOutput = true
                    connectTimeout = 8000
                    readTimeout = 15000
                    setFixedLengthStreamingMode(ulBytes)
                    setRequestProperty("Content-Type", "application/octet-stream")
                }
                try {
                    var sent = 0
                    var lastEmit = ulStart
                    ulConn.outputStream.use { os ->
                        while (sent < ulBytes) {
                            val chunk = minOf(payload.size, ulBytes - sent)
                            os.write(payload, 0, chunk)
                            sent += chunk
                            val now = System.nanoTime()
                            if (now - lastEmit > 160_000_000L) {
                                lastEmit = now
                                val sec = ((now - ulStart) / 1_000_000_000.0).coerceAtLeast(0.05)
                                ulMbps = (sent * 8.0) / (sec * 1_000_000.0)
                                activity.dispatchNativeCallback(
                                    "${callbackId}_progress",
                                    JSONObject().apply {
                                        put("phase", "upload")
                                        put("pingMs", pingMs)
                                        put("jitterMs", jitterMs)
                                        put("downloadMbps", Math.round(dlMbps * 10.0) / 10.0)
                                        put("mbps", Math.round(ulMbps * 10.0) / 10.0)
                                    }.toString()
                                )
                            }
                        }
                        os.flush()
                    }
                    ulConn.responseCode
                    val totalUlSec = ((System.nanoTime() - ulStart) / 1_000_000_000.0).coerceAtLeast(0.05)
                    ulMbps = (ulBytes * 8.0) / (totalUlSec * 1_000_000.0)
                } finally {
                    ulConn.disconnect()
                }

                out.put("ok", true)
                out.put("pingMs", pingMs)
                out.put("jitterMs", jitterMs)
                out.put("downloadMbps", Math.round(dlMbps * 10.0) / 10.0)
                out.put("uploadMbps", Math.round(ulMbps * 10.0) / 10.0)
            } catch (e: Exception) {
                out.put("ok", false)
                out.put("error", e.message ?: "Speed test failed")
            }
            activity.dispatchNativeCallback(callbackId, out.toString())
        }
    }

    @JavascriptInterface
    fun testRawPrinterAsync(ip: String, port: Int, sendTestPage: Boolean, callbackId: String) {
        if (!SAFE_CALLBACK_REGEX.matches(callbackId)) return
        val cleanIp = ip.trim()
        val safePort = port.coerceIn(1, 65535)
        if (!SAFE_IPV4_REGEX.matches(cleanIp)) {
            val err = JSONObject().apply {
                put("ok", false)
                put("error", "Invalid IPv4 printer address")
            }
            activity.dispatchNativeCallback(callbackId, err.toString())
            return
        }

        bgExecutor.execute {
            val out = JSONObject()
            val started = System.currentTimeMillis()
            try {
                Socket().use { socket ->
                    socket.connect(InetSocketAddress(cleanIp, safePort), 2500)
                    val latency = (System.currentTimeMillis() - started).coerceAtLeast(1L)
                    if (sendTestPage && safePort == 9100) {
                        val page = buildString {
                            append("========================================\r\n")
                            append("  Advanced Network Master Android Test  \r\n")
                            append("========================================\r\n")
                            append("Printer IP : $cleanIp:$safePort\r\n")
                            append("Version    : v${BuildConfig.VERSION_NAME}\r\n")
                            append("Status     : RAW TCP/9100 OK (${latency} ms)\r\n")
                            append("========================================\r\n\u000C")
                        }
                        socket.getOutputStream().write(page.toByteArray(Charsets.UTF_8))
                        socket.getOutputStream().flush()
                    }
                    out.put("ok", true)
                    out.put("ip", cleanIp)
                    out.put("port", safePort)
                    out.put("latencyMs", latency)
                    out.put("testPageSent", sendTestPage && safePort == 9100)
                }
            } catch (e: Exception) {
                out.put("ok", false)
                out.put("ip", cleanIp)
                out.put("port", safePort)
                out.put("error", e.message ?: "Printer unreachable")
            }
            activity.dispatchNativeCallback(callbackId, out.toString())
        }
    }

    @JavascriptInterface
    fun toggleVpnGuard(enable: Boolean, presetId: String, dnsPrimary: String, dnsSecondary: String, useDoh: Boolean) {
        if (enable) {
            startVpnTunnel("auto", presetId, dnsPrimary, dnsSecondary, useDoh, "", "", 0, "")
        } else {
            stopVpnTunnel()
        }
    }

    @JavascriptInterface
    fun startVpnTunnel(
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
        startVpnTunnelEncrypted(
            vpnMode, presetId, dnsPrimary, dnsSecondary, useDoh,
            serverProtocol, serverHost, serverPort, serverCountry, "{}"
        )
    }

    @JavascriptInterface
    fun startVpnTunnelEncrypted(
        vpnMode: String,
        presetId: String,
        dnsPrimary: String,
        dnsSecondary: String,
        useDoh: Boolean,
        serverProtocol: String,
        serverHost: String,
        serverPort: Int,
        serverCountry: String,
        encryptionJson: String
    ) {
        val d1 = AnmVpnService.sanitizeDns(dnsPrimary, "1.1.1.1")
        val d2 = AnmVpnService.sanitizeDns(dnsSecondary, "1.0.0.1")
        val safeMode = when (vpnMode.trim().lowercase()) {
            "auto", "tor", "proxy", "dns" -> vpnMode.trim().lowercase()
            else -> "auto"
        }
        val safePreset = presetId.trim().ifEmpty { "cloudflare" }
        val safeProto = serverProtocol.trim().lowercase()
        val safeHost = serverHost.trim().take(128)
        val safePort = serverPort.coerceIn(0, 65535)
        val safeCountry = serverCountry.trim().take(64)

        val enc = try { JSONObject(encryptionJson.ifBlank { "{}" }) } catch (_: Exception) { JSONObject() }
        val encProfile = when (enc.optString("profile", "standard").trim().lowercase()) {
            "maximum", "turbo_dpi", "standard" -> enc.optString("profile", "standard").trim().lowercase()
            else -> "standard"
        }
        val strictTls13 = enc.optBoolean("strictTls13", true)
        val antiDpi = enc.optBoolean("antiDpi", encProfile == "turbo_dpi" || encProfile == "maximum")
        val torPadding = enc.optBoolean("torPadding", encProfile == "maximum")
        val killSwitch = enc.optBoolean("killSwitch", encProfile == "maximum")
        val blockIpv6 = enc.optBoolean("blockIpv6Leaks", true)
        val isolateLan = enc.optBoolean("isolateLan", false)

        activity.runOnUiThread {
            activity.requestStartVpn(
                safeMode, safePreset, d1, d2, useDoh,
                safeProto, safeHost, safePort, safeCountry,
                encProfile, strictTls13, antiDpi, torPadding, killSwitch, blockIpv6, isolateLan
            )
        }
    }

    @JavascriptInterface
    fun stopVpnTunnel() {
        activity.runOnUiThread {
            activity.stopVpnService()
        }
    }

    @JavascriptInterface
    fun getVpnStatus(): String {
        return JSONObject().apply {
            put("active", AnmVpnService.isRunning.get())
            put("connecting", AnmVpnService.isConnecting.get())
            put("fullTunnel", AnmVpnService.isFullTunnel())
            put("vpnMode", AnmVpnService.activeMode)
            put("engine", AnmVpnService.activeEngine)
            put("statusStage", AnmVpnService.statusStage)
            put("torBootstrapPercent", AnmVpnService.torBootstrapPercent.get())
            put("serverLabel", AnmVpnService.activeServerLabel)
            put("serverHost", AnmVpnService.activeServerHost)
            put("serverPort", AnmVpnService.activeServerPort)
            put("serverCountry", AnmVpnService.activeServerCountry)
            put("presetId", AnmVpnService.activePresetId)
            put("dnsPrimary", AnmVpnService.activeDnsPrimary)
            put("dnsSecondary", AnmVpnService.activeDnsSecondary)
            put("useDoh", AnmVpnService.activeUseDoh)
            put("encProfile", AnmVpnService.activeEncProfile)
            put("strictTls13", AnmVpnService.activeStrictTls13)
            put("antiDpi", AnmVpnService.activeAntiDpi)
            put("torPadding", AnmVpnService.activeTorPadding)
            put("killSwitch", AnmVpnService.activeKillSwitch)
            put("blockIpv6Leaks", AnmVpnService.activeBlockIpv6Leaks)
            put("isolateLan", AnmVpnService.activeIsolateLan)
            put("cipherSuite", AnmVpnService.activeCipherSuite)
            put("dpiFragments", AnmVpnService.currentDpiFragments())
            put("startedAt", AnmVpnService.startedAt.get())
            put("txPackets", AnmVpnService.currentTxPackets())
            put("rxPackets", AnmVpnService.currentRxPackets())
            put("txBytes", AnmVpnService.currentTxBytes())
            put("rxBytes", AnmVpnService.currentRxBytes())
            put("dohQueries", AnmVpnService.currentDohQueries())
            put("udpQueries", AnmVpnService.currentUdpQueries())
            put("telegramConns", AnmVpnService.currentTelegramConns())
            put("activeConns", AnmVpnService.currentActiveConns())
            put("failovers", AnmVpnService.currentFailovers())
            put("lastLatencyMs", AnmVpnService.currentLatencyMs())
            put("lastDomain", AnmVpnService.currentLastDomain())
            put("lastError", AnmVpnService.lastError)
        }.toString()
    }

    @JavascriptInterface
    fun benchmarkServersAsync(callbackId: String) {
        if (!SAFE_CALLBACK_REGEX.matches(callbackId)) return
        bgExecutor.execute {
            try {
                val result = ServerAutoSelector.discoverAndBenchmark(maxTunnelNeeded = 12) { tested, total, found ->
                    val prog = JSONObject().apply {
                        put("tested", tested)
                        put("total", total)
                        put("found", found)
                    }
                    activity.dispatchNativeCallback("${callbackId}_progress", prog.toString())
                }
                activity.dispatchNativeCallback(callbackId, result.toString())
            } catch (e: Exception) {
                val err = JSONObject().apply {
                    put("ok", false)
                    put("error", e.message ?: "Server benchmark failed")
                    put("tunnelServers", JSONArray())
                    put("mtprotoServers", JSONArray())
                }
                activity.dispatchNativeCallback(callbackId, err.toString())
            }
        }
    }

    @JavascriptInterface
    fun openTelegramProxy(host: String, port: Int, secret: String): Boolean {
        val cleanHost = host.trim()
        val cleanSecret = secret.trim()
        if (!SAFE_HOST_REGEX.matches(cleanHost) || port !in 1..65535 || cleanSecret.length < 16) return false
        val tgUri = Uri.parse("tg://proxy?server=$cleanHost&port=$port&secret=$cleanSecret")
        val webUri = Uri.parse("https://t.me/proxy?server=$cleanHost&port=$port&secret=$cleanSecret")
        return try {
            activity.runOnUiThread {
                try {
                    activity.startActivity(Intent(Intent.ACTION_VIEW, tgUri))
                } catch (_: Exception) {
                    try {
                        activity.startActivity(Intent(Intent.ACTION_VIEW, webUri))
                    } catch (_: Exception) {
                        Toast.makeText(activity, "Telegram не встановлено на пристрої", Toast.LENGTH_SHORT).show()
                    }
                }
            }
            true
        } catch (_: Exception) {
            false
        }
    }

    @JavascriptInterface
    fun verifyVpnAsync(callbackId: String) {
        if (!SAFE_CALLBACK_REGEX.matches(callbackId)) return
        bgExecutor.execute {
            val out = JSONObject()
            val running = AnmVpnService.isRunning.get()
            val fullTunnel = AnmVpnService.isFullTunnel()
            val bridgePort = AnmVpnService.currentBridgePort()
            val t0 = System.currentTimeMillis()

            // 1) Check direct workplace Telegram DC reachability
            val directTg = ServerAutoSelector.testDirectTelegramDc()

            // 2) Check Telegram DC reachability THROUGH the active full-tunnel bridge
            val vpnTg = if (fullTunnel && bridgePort > 0) {
                ServerAutoSelector.testTelegramThroughBridge(bridgePort)
            } else {
                false to -1
            }

            // 3) Check direct IP vs exit VPN IP (confirms IP masking)
            var directIp = ""
            try {
                val raw = httpGetString("https://api.ipify.org?format=json", 3500)
                if (raw != null) directIp = JSONObject(raw).optString("ip", "")
            } catch (_: Exception) {
            }

            val exitInfo = if (fullTunnel && bridgePort > 0) {
                ServerAutoSelector.fetchExitIpThroughBridge(bridgePort)
            } else {
                JSONObject().apply { put("ok", false) }
            }
            val exitIp = exitInfo.optString("ip", "")
            val exitCountry = exitInfo.optString("country", "")
            val ipMasked = exitIp.isNotEmpty() && (directIp.isEmpty() || exitIp != directIp)

            // 4) Check DNS & DoH TLS 1.3 reachability
            var resolvedIp = ""
            var dohOk = false
            try {
                val addr = InetAddress.getByName("cloudflare.com")
                resolvedIp = addr.hostAddress ?: ""
                val dohUrl = AnmVpnService.resolveDohEndpoint(AnmVpnService.activePresetId, AnmVpnService.activeDnsPrimary)
                    ?: "https://1.1.1.1/dns-query"
                val conn = (URL(dohUrl).openConnection() as HttpURLConnection).apply {
                    requestMethod = "HEAD"
                    connectTimeout = 2500
                    readTimeout = 2500
                }
                try {
                    dohOk = conn.responseCode in 200..499
                } finally {
                    conn.disconnect()
                }
            } catch (e: Exception) {
                out.put("dnsError", e.message ?: "DNS check failed")
            }

            val elapsed = (System.currentTimeMillis() - t0).coerceAtLeast(1L)
            val protectionOk = running && ((fullTunnel && vpnTg.first) || (!fullTunnel && resolvedIp.isNotEmpty()))

            out.put("ok", protectionOk)
            out.put("tunnelActive", running)
            out.put("fullTunnel", fullTunnel)
            out.put("engine", AnmVpnService.activeEngine)
            out.put("directTelegramOk", directTg.first)
            out.put("directTelegramMs", directTg.second)
            out.put("vpnTelegramOk", vpnTg.first)
            out.put("vpnTelegramMs", vpnTg.second)
            out.put("directIp", directIp)
            out.put("exitIp", exitIp)
            out.put("exitCountry", exitCountry)
            out.put("ipMasked", ipMasked)
            out.put("resolvedIp", resolvedIp)
            out.put("dohReachable", dohOk)
            out.put("latencyMs", if (vpnTg.second > 0) vpnTg.second.toLong() else elapsed)
            out.put("txPackets", AnmVpnService.currentTxPackets())
            out.put("rxPackets", AnmVpnService.currentRxPackets())
            out.put("txBytes", AnmVpnService.currentTxBytes())
            out.put("rxBytes", AnmVpnService.currentRxBytes())
            out.put("telegramConns", AnmVpnService.currentTelegramConns())
            out.put("lastError", AnmVpnService.lastError)
            activity.dispatchNativeCallback(callbackId, out.toString())
        }
    }

    @JavascriptInterface
    fun fetchVpnGateServersAsync(callbackId: String) {
        if (!SAFE_CALLBACK_REGEX.matches(callbackId)) return
        bgExecutor.execute {
            val out = JSONObject()
            try {
                val csv = httpGetString("https://www.vpngate.net/api/iphone/", 12000)
                    ?: throw IllegalStateException("VPNGate feed unreachable")
                val lines = csv.lines()
                val candidates = mutableListOf<JSONObject>()
                val seenIp = mutableSetOf<String>()

                for (line in lines) {
                    if (line.isBlank() || line.startsWith("*") || line.startsWith("#")) continue
                    val p = line.split(",")
                    if (p.size < 15) continue
                    val ip = p[1].trim()
                    if (!SAFE_IPV4_REGEX.matches(ip) || !seenIp.add(ip)) continue
                    val cc = p[6].trim().uppercase().take(2)
                    val ovpnB64 = p[14].trim()
                    if (cc.isEmpty() || ovpnB64.isEmpty()) continue
                    val score = p[2].toLongOrNull() ?: 0L
                    val ping = p[3].toIntOrNull() ?: 999
                    val speedMbps = ((p[4].toDoubleOrNull() ?: 0.0) / 1_000_000.0)

                    val decoded = try {
                        String(Base64.decode(ovpnB64, Base64.DEFAULT), Charsets.UTF_8)
                    } catch (_: Exception) {
                        continue
                    }
                    val sanitized = decoded.lines().filterNot { DANGEROUS_OVPN_LINE.containsMatchIn(it) }.joinToString("\n")
                    val remoteMatch = Regex("""(?m)^\s*remote\s+([0-9.]+)\s+(\d+)""").find(sanitized)
                    val remotePort = remoteMatch?.groupValues?.get(2)?.toIntOrNull() ?: 443
                    val isTcp = sanitized.contains("proto tcp", ignoreCase = true)
                    ovpnCache[ip] = cc to sanitized

                    candidates.add(JSONObject().apply {
                        put("host", p[0].trim().take(48))
                        put("ip", ip)
                        put("port", remotePort)
                        put("proto", if (isTcp) "TCP" else "UDP")
                        put("country", p[5].trim().take(40))
                        put("countryCode", cc)
                        put("pingMs", ping)
                        put("speedMbps", Math.round(speedMbps * 10.0) / 10.0)
                        put("sessions", p[7].toIntOrNull() ?: 0)
                        put("score", score)
                    })
                    if (candidates.size >= 36) break
                }

                // Prioritize TCP 443 (passes strict workplace firewalls!) then highest score
                candidates.sortWith(
                    compareByDescending<JSONObject> { it.optString("proto") == "TCP" && it.optInt("port") == 443 }
                        .thenByDescending { it.optString("proto") == "TCP" }
                        .thenByDescending { it.optLong("score", 0L) }
                )

                val arr = JSONArray()
                candidates.take(20).forEach { arr.put(it) }
                out.put("ok", true)
                out.put("servers", arr)
            } catch (e: Exception) {
                out.put("ok", false)
                out.put("error", e.message ?: "Unable to fetch VPNGate servers")
                out.put("servers", JSONArray())
            }
            activity.dispatchNativeCallback(callbackId, out.toString())
        }
    }

    @JavascriptInterface
    fun openOvpnProfileAsync(ip: String, callbackId: String) {
        if (!SAFE_CALLBACK_REGEX.matches(callbackId)) return
        bgExecutor.execute {
            val out = JSONObject()
            val entry = ovpnCache[ip.trim()]
            if (entry == null) {
                out.put("ok", false)
                out.put("error", "OpenVPN profile not cached; refresh server list first.")
                activity.dispatchNativeCallback(callbackId, out.toString())
                return@execute
            }
            try {
                val (cc, ovpnContent) = entry
                val fileName = "vpngate_${cc}_${ip.replace('.', '_')}.ovpn"
                val ovpnDir = File(activity.cacheDir, "ovpn").apply { mkdirs() }
                val cacheFile = File(ovpnDir, fileName)
                cacheFile.writeText(ovpnContent, Charsets.UTF_8)

                // Also save a copy into Downloads so the user can import manually if needed
                saveFileToDownloads(
                    fileName,
                    Base64.encodeToString(ovpnContent.toByteArray(Charsets.UTF_8), Base64.NO_WRAP),
                    "application/x-openvpn-profile"
                )

                val contentUri = FileProvider.getUriForFile(
                    activity,
                    "${activity.packageName}.fileprovider",
                    cacheFile
                )

                var opened = false
                activity.runOnUiThread {
                    try {
                        val intent = Intent(Intent.ACTION_VIEW).apply {
                            setDataAndType(contentUri, "application/x-openvpn-profile")
                            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                        }
                        activity.startActivity(Intent.createChooser(intent, "Open OpenVPN Profile"))
                        opened = true
                    } catch (_: Exception) {
                        Toast.makeText(
                            activity,
                            "Saved $fileName to Downloads. Install OpenVPN Connect to import.",
                            Toast.LENGTH_LONG
                        ).show()
                    }
                }
                out.put("ok", true)
                out.put("filename", fileName)
                out.put("openedChooser", opened)
            } catch (e: Exception) {
                out.put("ok", false)
                out.put("error", e.message ?: "Failed to export .ovpn")
            }
            activity.dispatchNativeCallback(callbackId, out.toString())
        }
    }

    @JavascriptInterface
    fun checkAndroidUpdateAsync(callbackId: String) {
        if (!SAFE_CALLBACK_REGEX.matches(callbackId)) return
        bgExecutor.execute {
            val out = JSONObject()
            try {
                val raw = httpGetString(
                    "https://api.github.com/repos/ArtemLeonidovich/Network-Master/releases/latest",
                    8000
                ) ?: throw IllegalStateException("GitHub API unreachable")
                val rel = JSONObject(raw)
                val tag = rel.optString("tag_name", "").trim().removePrefix("v")
                val assets = rel.optJSONArray("assets") ?: JSONArray()
                var apkUrl = ""
                var apkName = ""
                var apkSize = 0L
                for (i in 0 until assets.length()) {
                    val a = assets.getJSONObject(i)
                    val name = a.optString("name", "")
                    if (name.lowercase().endsWith(".apk")) {
                        apkName = name
                        apkUrl = a.optString("browser_download_url", "")
                        apkSize = a.optLong("size", 0L)
                        break
                    }
                }
                out.put("ok", true)
                out.put("latestVersion", tag)
                out.put("currentVersion", BuildConfig.VERSION_NAME)
                out.put("apkName", apkName)
                out.put("apkUrl", apkUrl)
                out.put("apkSize", apkSize)
            } catch (e: Exception) {
                out.put("ok", false)
                out.put("error", e.message ?: "Update check failed")
            }
            activity.dispatchNativeCallback(callbackId, out.toString())
        }
    }

    @JavascriptInterface
    fun startSelfUpdate(apkUrl: String, targetVersion: String): String {
        val cleanUrl = apkUrl.trim()
        val cleanVer = targetVersion.trim().take(24)
        if (!AppSelfUpdater.isAllowedUrl(cleanUrl)) {
            return JSONObject().apply {
                put("ok", false)
                put("error", "Allowed only from official GitHub Releases")
            }.toString()
        }
        val needsPerm = !AppSelfUpdater.canInstallPackages(activity)
        activity.runOnUiThread {
            activity.requestSelfUpdate(cleanUrl, cleanVer)
        }
        return JSONObject().apply {
            put("ok", true)
            put("needsPermission", needsPerm)
        }.toString()
    }

    @JavascriptInterface
    fun getSelfUpdateStatus(): String {
        return AppSelfUpdater.lastStatusJson
    }

    @JavascriptInterface
    fun openCachedUpdateApk(): Boolean {
        return AppSelfUpdater.openCachedApkIfPresent(activity)
    }

    @JavascriptInterface
    fun openExternalUrl(url: String): Boolean {
        val trimmed = url.trim()
        if (!trimmed.startsWith("http://") && !trimmed.startsWith("https://")) return false
        return try {
            activity.runOnUiThread {
                activity.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(trimmed)))
            }
            true
        } catch (_: Exception) {
            false
        }
    }

    @JavascriptInterface
    fun openSystemSettings(target: String): Boolean {
        return try {
            activity.runOnUiThread {
                val intent = when (target.lowercase()) {
                    "wifi" -> Intent(Settings.ACTION_WIFI_SETTINGS)
                    "vpn" -> Intent(Settings.ACTION_VPN_SETTINGS)
                    "print" -> Intent(Settings.ACTION_PRINT_SETTINGS)
                    "hotspot" -> Intent().apply {
                        setClassName("com.android.settings", "com.android.settings.TetherSettings")
                    }
                    "private_dns", "network" -> Intent(Settings.ACTION_WIRELESS_SETTINGS)
                    else -> Intent(Settings.ACTION_SETTINGS)
                }
                try {
                    activity.startActivity(intent)
                } catch (_: Exception) {
                    activity.startActivity(Intent(Settings.ACTION_WIRELESS_SETTINGS))
                }
            }
            true
        } catch (_: Exception) {
            false
        }
    }

    @JavascriptInterface
    fun setSystemBarTheme(isDark: Boolean) {
        activity.runOnUiThread {
            activity.applySystemBarTheme(isDark)
        }
    }

    @JavascriptInterface
    fun saveFileToDownloads(filename: String, contentBase64: String, mimeType: String): String {
        val safeName = filename.replace(Regex("""[^a-zA-Z0-9._\-\s()]"""), "_").take(120).ifBlank { "export.txt" }
        val safeMime = mimeType.ifBlank { "application/octet-stream" }
        return try {
            val bytes = Base64.decode(contentBase64, Base64.DEFAULT)
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                val values = ContentValues().apply {
                    put(MediaStore.Downloads.DISPLAY_NAME, safeName)
                    put(MediaStore.Downloads.MIME_TYPE, safeMime)
                    put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS)
                }
                val resolver = activity.contentResolver
                val uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values)
                    ?: throw IllegalStateException("MediaStore insert failed")
                resolver.openOutputStream(uri)?.use { it.write(bytes) }
            } else {
                @Suppress("DEPRECATION")
                val dir = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS)
                dir.mkdirs()
                FileOutputStream(File(dir, safeName)).use { it.write(bytes) }
            }
            activity.runOnUiThread {
                Toast.makeText(activity, "Saved to Downloads: $safeName", Toast.LENGTH_SHORT).show()
            }
            JSONObject().apply {
                put("ok", true)
                put("filename", safeName)
            }.toString()
        } catch (e: Exception) {
            JSONObject().apply {
                put("ok", false)
                put("error", e.message ?: "Save failed")
            }.toString()
        }
    }

    @JavascriptInterface
    fun requestNetworkPermissions() {
        activity.runOnUiThread {
            activity.requestRuntimePermissions()
        }
    }

    @JavascriptInterface
    fun closeApp(restoreDefaults: Boolean) {
        activity.runOnUiThread {
            if (restoreDefaults) {
                activity.stopVpnService()
            }
            activity.finishAffinity()
        }
    }

    private fun httpGetString(urlStr: String, timeoutMs: Int): String? {
        var conn: HttpURLConnection? = null
        return try {
            conn = (URL(urlStr).openConnection() as HttpURLConnection).apply {
                requestMethod = "GET"
                connectTimeout = timeoutMs
                readTimeout = timeoutMs
                setRequestProperty("User-Agent", "AdvancedNetworkMasterAndroid/${BuildConfig.VERSION_NAME}")
                setRequestProperty("Accept", "application/json, text/plain, */*")
            }
            if (conn.responseCode in 200..299) {
                conn.inputStream.bufferedReader(Charsets.UTF_8).use { it.readText() }
            } else {
                null
            }
        } catch (_: Exception) {
            null
        } finally {
            conn?.disconnect()
        }
    }

    private fun probeTcpLatency(host: String, ports: IntArray): Long {
        for (p in ports) {
            val t0 = System.currentTimeMillis()
            try {
                Socket().use { s ->
                    s.connect(InetSocketAddress(host, p), 1500)
                    return (System.currentTimeMillis() - t0).coerceAtLeast(1L)
                }
            } catch (_: Exception) {
            }
        }
        return -1L
    }

    private fun prefixToMask(prefix: Int): String {
        val p = prefix.coerceIn(0, 32)
        val mask = if (p == 0) 0L else (0xFFFFFFFFL shl (32 - p)) and 0xFFFFFFFFL
        return "${(mask shr 24) and 255}.${(mask shr 16) and 255}.${(mask shr 8) and 255}.${mask and 255}"
    }
}
