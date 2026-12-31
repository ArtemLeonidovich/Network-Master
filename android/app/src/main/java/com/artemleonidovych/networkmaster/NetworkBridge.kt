package com.artemleonidovych.networkmaster

import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.net.wifi.WifiManager
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import android.provider.Settings
import android.util.Base64
import android.webkit.JavascriptInterface
import android.widget.Toast
import org.json.JSONArray
import org.json.JSONObject
import java.io.BufferedReader
import java.io.File
import java.io.FileOutputStream
import java.io.InputStreamReader
import java.net.Inet4Address
import java.net.InetSocketAddress
import java.net.Socket
import java.util.concurrent.Executors

class NetworkBridge(private val activity: MainActivity) {

    private val bgExecutor = Executors.newCachedThreadPool()

    companion object {
        private val SAFE_HOST_REGEX = Regex("""^[a-zA-Z0-9._-]{1,128}$""")
        private val SAFE_IPV4_REGEX = Regex("""^((25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(25[0-5]|2[0-4]\d|1?\d?\d)$""")
        private val SAFE_CALLBACK_REGEX = Regex("""^[a-zA-Z0-9_]{1,64}$""")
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
                // Location permission not yet granted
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
                    // Fallback TCP 80/443 reachability check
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
    fun toggleVpnGuard(enable: Boolean, dnsPrimary: String, dnsSecondary: String) {
        val d1 = AnmVpnService.sanitizeDns(dnsPrimary, "1.1.1.1")
        val d2 = AnmVpnService.sanitizeDns(dnsSecondary, "9.9.9.9")
        activity.runOnUiThread {
            if (enable) {
                activity.requestStartVpn(d1, d2)
            } else {
                activity.stopVpnService()
            }
        }
    }

    @JavascriptInterface
    fun getVpnStatus(): String {
        return JSONObject().apply {
            put("active", AnmVpnService.isRunning.get())
            put("dnsPrimary", AnmVpnService.activeDnsPrimary)
            put("dnsSecondary", AnmVpnService.activeDnsSecondary)
            put("startedAt", AnmVpnService.startedAt.get())
            put("txPackets", AnmVpnService.txPackets.get())
            put("rxPackets", AnmVpnService.rxPackets.get())
        }.toString()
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
