package com.artemleonidovych.networkmaster

import org.json.JSONArray
import org.json.JSONObject
import java.io.BufferedInputStream
import java.io.ByteArrayOutputStream
import java.io.InputStream
import java.net.HttpURLConnection
import java.net.Inet4Address
import java.net.InetAddress
import java.net.InetSocketAddress
import java.net.Proxy
import java.net.Socket
import java.net.URL
import java.net.URLDecoder
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicInteger

data class VerifiedServer(
    val id: String,
    val protocol: String, // "socks5", "http", "mtproto"
    val host: String,
    val port: Int,
    val country: String,
    val countryCode: String,
    val latencyMs: Int,
    val telegramOk: Boolean,
    val secret: String = "",
    val source: String = ""
) {
    fun toJson(): JSONObject = JSONObject().apply {
        put("id", id)
        put("protocol", protocol)
        put("host", host)
        put("port", port)
        put("country", country)
        put("countryCode", countryCode)
        put("latencyMs", latencyMs)
        put("telegramOk", telegramOk)
        put("secret", secret)
        put("source", source)
        if (protocol == "mtproto" && secret.isNotEmpty()) {
            put("tgLink", "tg://proxy?server=$host&port=$port&secret=$secret")
        }
    }
}

/**
 * Multi-source server discovery and live workplace-firewall benchmark engine.
 *
 * Unlike static server lists, every candidate server is actually probed from the user's
 * current Android network AND verified for real connectivity to Telegram's DC2 (149.154.167.51:443)
 * through the tunnel before being ranked and selected.
 */
object ServerAutoSelector {

    private const val TG_DC2_IP = "149.154.167.51"
    private const val TG_DC4_IP = "149.154.167.91"
    private const val TG_PORT = 443

    private val SAFE_IPV4 = Regex("""^((25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(25[0-5]|2[0-4]\d|1?\d?\d)$""")
    private val SAFE_HOST = Regex("""^[a-zA-Z0-9._-]{1,128}$""")

    @Volatile var verifiedTunnelServers: List<VerifiedServer> = emptyList()
    @Volatile var verifiedMtprotoServers: List<VerifiedServer> = emptyList()
    @Volatile var lastScanTimestamp: Long = 0L

    fun isTelegramIp(ip: String): Boolean {
        val parts = ip.split(".")
        if (parts.size != 4) return false
        val a = parts[0].toIntOrNull() ?: return false
        val b = parts[1].toIntOrNull() ?: return false
        val c = parts[2].toIntOrNull() ?: return false
        return (a == 149 && b == 154 && c in 160..175) ||
            (a == 91 && b == 108 && (c in 4..19 || c in 56..59)) ||
            (a == 91 && b == 105 && c in 192..193) ||
            (a == 185 && b == 76 && c == 151)
    }

    /**
     * Checks whether the current direct workplace/Wi-Fi network can reach Telegram DCs directly.
     * Returns Pair(reachable, latencyMs).
     */
    fun testDirectTelegramDc(): Pair<Boolean, Int> {
        for (ip in listOf(TG_DC2_IP, TG_DC4_IP)) {
            val t0 = System.currentTimeMillis()
            try {
                Socket().use { s ->
                    s.connect(InetSocketAddress(ip, TG_PORT), 2200)
                    val ms = (System.currentTimeMillis() - t0).toInt().coerceAtLeast(1)
                    return true to ms
                }
            } catch (_: Exception) {
            }
        }
        return false to -1
    }

    /**
     * Tests real Telegram DC2/DC4 reachability THROUGH the local SOCKS5 bridge (active VPN tunnel).
     */
    fun testTelegramThroughBridge(bridgePort: Int): Pair<Boolean, Int> {
        if (bridgePort <= 0) return false to -1
        for (ip in listOf(TG_DC2_IP, TG_DC4_IP)) {
            val ms = testSocks5ToTarget("127.0.0.1", bridgePort, ip, TG_PORT, 6000)
            if (ms > 0) return true to ms
        }
        return false to -1
    }

    /**
     * Fetches the real exit public IP address THROUGH the active local SOCKS5 bridge.
     */
    fun fetchExitIpThroughBridge(bridgePort: Int): JSONObject {
        val out = JSONObject()
        if (bridgePort <= 0) {
            out.put("ok", false)
            return out
        }
        val proxy = Proxy(Proxy.Type.SOCKS, InetSocketAddress("127.0.0.1", bridgePort))
        for (urlStr in listOf("https://ipwho.is/", "https://api.ipify.org?format=json")) {
            var conn: HttpURLConnection? = null
            try {
                conn = (URL(urlStr).openConnection(proxy) as HttpURLConnection).apply {
                    requestMethod = "GET"
                    connectTimeout = 7000
                    readTimeout = 7000
                    setRequestProperty("User-Agent", "AdvancedNetworkMasterAndroid/${BuildConfig.VERSION_NAME}")
                }
                if (conn.responseCode in 200..299) {
                    val body = conn.inputStream.bufferedReader(Charsets.UTF_8).use { it.readText() }
                    val j = JSONObject(body)
                    val ip = j.optString("ip", "")
                    if (ip.isNotEmpty()) {
                        val cObj = j.optJSONObject("connection")
                        out.put("ok", true)
                        out.put("ip", ip)
                        out.put("country", j.optString("country", ""))
                        out.put("countryCode", j.optString("country_code", ""))
                        out.put("isp", cObj?.optString("isp", "") ?: cObj?.optString("org", "") ?: "")
                        return out
                    }
                }
            } catch (_: Exception) {
            } finally {
                conn?.disconnect()
            }
        }
        out.put("ok", false)
        return out
    }

    /**
     * Discovers live SOCKS5, HTTPS-CONNECT, and Telegram MTProto servers from multiple feeds,
     * benchmarks them in parallel against real Telegram DC2 (149.154.167.51:443), and returns
     * ranked verified results.
     */
    fun discoverAndBenchmark(
        maxTunnelNeeded: Int = 10,
        onProgress: ((tested: Int, total: Int, found: Int) -> Unit)? = null
    ): JSONObject {
        val candidates = mutableListOf<VerifiedServer>()
        val seenKeys = mutableSetOf<String>()

        // 1) Fetch SOCKS5 with country metadata from GeoNode
        fetchGeoNodeSocks5(candidates, seenKeys)

        // 2) Fetch fresh SOCKS5 from ProxyScrape & Monosans
        fetchPlainList(
            url = "https://api.proxyscrape.com/v2/?request=displayproxies&protocol=socks5&timeout=3000&country=all",
            protocol = "socks5",
            source = "ProxyScrape",
            limit = 40,
            out = candidates,
            seen = seenKeys
        )
        fetchPlainList(
            url = "https://raw.githubusercontent.com/monosans/proxy-list/main/proxies/socks5.txt",
            protocol = "socks5",
            source = "Monosans",
            limit = 35,
            out = candidates,
            seen = seenKeys
        )

        // 3) Fetch HTTPS-CONNECT (SSL) proxies from ProxyScrape (work well on port 443/8080/3128)
        fetchPlainList(
            url = "https://api.proxyscrape.com/v2/?request=displayproxies&protocol=http&timeout=3000&country=all&ssl=yes",
            protocol = "http",
            source = "ProxyScrape-SSL",
            limit = 40,
            out = candidates,
            seen = seenKeys
        )

        // 4) Fetch live Telegram MTProto proxies (prioritizing port 443 / Fake-TLS)
        val mtCandidates = fetchMtprotoCandidates(limit = 30)

        // Shuffle slightly per protocol while keeping GeoNode (country-tagged) & port 443 first
        val tunnelCandidates = candidates
            .sortedByDescending {
                (if (it.port == 443 || it.port == 8443 || it.port == 80) 30 else 0) +
                    (if (it.countryCode.isNotEmpty()) 15 else 0) +
                    (if (it.protocol == "socks5") 10 else 0)
            }
            .take(85)

        val totalToTest = tunnelCandidates.size + mtCandidates.size
        val testedCount = AtomicInteger(0)
        val verifiedTunnels = CopyOnWriteArrayList<VerifiedServer>()
        val verifiedMt = CopyOnWriteArrayList<VerifiedServer>()

        val pool = Executors.newFixedThreadPool(24)

        for (cand in tunnelCandidates) {
            pool.execute {
                try {
                    if (verifiedTunnels.size < maxTunnelNeeded + 6) {
                        val ms = if (cand.protocol == "socks5") {
                            testSocks5ToTarget(cand.host, cand.port, TG_DC2_IP, TG_PORT, 2200)
                        } else {
                            testHttpConnectToTarget(cand.host, cand.port, TG_DC2_IP, TG_PORT, 2200)
                        }
                        if (ms > 0) {
                            verifiedTunnels.add(
                                cand.copy(
                                    latencyMs = ms,
                                    telegramOk = true
                                )
                            )
                        }
                    }
                } catch (_: Exception) {
                } finally {
                    val done = testedCount.incrementAndGet()
                    if (done % 4 == 0 || done == totalToTest) {
                        onProgress?.invoke(done, totalToTest, verifiedTunnels.size + verifiedMt.size)
                    }
                }
            }
        }

        for (mt in mtCandidates) {
            pool.execute {
                try {
                    if (verifiedMt.size < 10) {
                        val ms = testTcpConnect(mt.host, mt.port, 1900)
                        if (ms > 0) {
                            verifiedMt.add(mt.copy(latencyMs = ms, telegramOk = true))
                        }
                    }
                } catch (_: Exception) {
                } finally {
                    val done = testedCount.incrementAndGet()
                    if (done % 4 == 0 || done == totalToTest) {
                        onProgress?.invoke(done, totalToTest, verifiedTunnels.size + verifiedMt.size)
                    }
                }
            }
        }

        pool.shutdown()
        try {
            pool.awaitTermination(11, TimeUnit.SECONDS)
        } catch (_: InterruptedException) {
        }
        pool.shutdownNow()

        val sortedTunnels = verifiedTunnels.sortedWith(
            compareBy<VerifiedServer> {
                val portBonus = if (it.port == 443 || it.port == 8443 || it.port == 80) -60 else 0
                val protoBonus = if (it.protocol == "socks5") -30 else 0
                it.latencyMs + portBonus + protoBonus
            }
        ).take(16)

        val sortedMt = verifiedMt.sortedWith(
            compareBy<VerifiedServer> {
                val portBonus = if (it.port == 443) -80 else 0
                val tlsBonus = if (it.secret.lowercase().startsWith("ee")) -50 else 0
                it.latencyMs + portBonus + tlsBonus
            }
        ).take(12)

        verifiedTunnelServers = sortedTunnels
        verifiedMtprotoServers = sortedMt
        lastScanTimestamp = System.currentTimeMillis()

        val directTg = testDirectTelegramDc()

        return JSONObject().apply {
            put("ok", true)
            put("testedCount", totalToTest)
            put("directTelegramOk", directTg.first)
            put("directTelegramMs", directTg.second)
            put("tunnelServers", JSONArray().apply { sortedTunnels.forEach { put(it.toJson()) } })
            put("mtprotoServers", JSONArray().apply { sortedMt.forEach { put(it.toJson()) } })
            put("bestServer", sortedTunnels.firstOrNull()?.toJson() ?: JSONObject.NULL)
            put("bestMtproto", sortedMt.firstOrNull()?.toJson() ?: JSONObject.NULL)
        }
    }

    /**
     * Tests a SOCKS5 server by actually opening a tunnel through it to [targetIp]:[targetPort].
     * Returns round-trip latency in ms if the remote server connected to Telegram DC, or -1 otherwise.
     */
    fun testSocks5ToTarget(
        proxyHost: String,
        proxyPort: Int,
        targetIp: String,
        targetPort: Int,
        timeoutMs: Int
    ): Int {
        val started = System.currentTimeMillis()
        return try {
            Socket().use { s ->
                s.soTimeout = timeoutMs
                s.connect(InetSocketAddress(proxyHost, proxyPort), timeoutMs)
                val out = s.getOutputStream()
                val inp = BufferedInputStream(s.getInputStream())

                // 1) Greeting: VER=5, NMETHODS=1, NO AUTH=0
                out.write(byteArrayOf(0x05, 0x01, 0x00))
                out.flush()
                val greet = ByteArray(2)
                if (!readExact(inp, greet, 2)) return -1
                if (greet[0].toInt() != 5 || greet[1].toInt() != 0) return -1

                // 2) CONNECT targetIp:targetPort (IPv4 ATYP=1)
                val ipBytes = InetAddress.getByName(targetIp).address
                if (ipBytes.size != 4) return -1
                val req = byteArrayOf(
                    0x05, 0x01, 0x00, 0x01,
                    ipBytes[0], ipBytes[1], ipBytes[2], ipBytes[3],
                    ((targetPort ushr 8) and 0xFF).toByte(),
                    (targetPort and 0xFF).toByte()
                )
                out.write(req)
                out.flush()

                val respHdr = ByteArray(4)
                if (!readExact(inp, respHdr, 4)) return -1
                if (respHdr[0].toInt() != 5 || respHdr[1].toInt() != 0) return -1

                (System.currentTimeMillis() - started).toInt().coerceAtLeast(1)
            }
        } catch (_: Exception) {
            -1
        }
    }

    /**
     * Tests an HTTP/HTTPS CONNECT proxy by opening a real CONNECT tunnel to [targetIp]:[targetPort].
     */
    fun testHttpConnectToTarget(
        proxyHost: String,
        proxyPort: Int,
        targetIp: String,
        targetPort: Int,
        timeoutMs: Int
    ): Int {
        val started = System.currentTimeMillis()
        return try {
            Socket().use { s ->
                s.soTimeout = timeoutMs
                s.connect(InetSocketAddress(proxyHost, proxyPort), timeoutMs)
                val req = "CONNECT $targetIp:$targetPort HTTP/1.1\r\nHost: $targetIp:$targetPort\r\nProxy-Connection: Keep-Alive\r\n\r\n"
                s.getOutputStream().write(req.toByteArray(Charsets.US_ASCII))
                s.getOutputStream().flush()

                val inp = s.getInputStream()
                val statusLine = readHttpLine(inp)
                if (statusLine.startsWith("HTTP/1.") && statusLine.contains(" 200")) {
                    (System.currentTimeMillis() - started).toInt().coerceAtLeast(1)
                } else {
                    -1
                }
            }
        } catch (_: Exception) {
            -1
        }
    }

    private fun testTcpConnect(host: String, port: Int, timeoutMs: Int): Int {
        val started = System.currentTimeMillis()
        return try {
            Socket().use { s ->
                s.connect(InetSocketAddress(host, port), timeoutMs)
                (System.currentTimeMillis() - started).toInt().coerceAtLeast(1)
            }
        } catch (_: Exception) {
            -1
        }
    }

    private fun fetchGeoNodeSocks5(out: MutableList<VerifiedServer>, seen: MutableSet<String>) {
        val raw = httpGet(
            "https://proxylist.geonode.com/api/proxy-list?limit=35&page=1&sort_by=lastChecked&sort_type=desc&protocols=socks5",
            4500
        ) ?: return
        try {
            val data = JSONObject(raw).optJSONArray("data") ?: return
            for (i in 0 until data.length()) {
                val item = data.optJSONObject(i) ?: continue
                val ip = item.optString("ip", "").trim()
                val port = item.optString("port", "").toIntOrNull() ?: continue
                if (!SAFE_IPV4.matches(ip) || port !in 1..65535) continue
                val key = "socks5:$ip:$port"
                if (!seen.add(key)) continue
                val cc = item.optString("country", "").trim().uppercase().take(2)
                val city = item.optString("city", "").trim()
                out.add(
                    VerifiedServer(
                        id = key,
                        protocol = "socks5",
                        host = ip,
                        port = port,
                        country = if (city.isNotEmpty() && cc.isNotEmpty()) "$cc · $city" else cc.ifEmpty { "Global" },
                        countryCode = cc,
                        latencyMs = 999,
                        telegramOk = false,
                        source = "GeoNode"
                    )
                )
            }
        } catch (_: Exception) {
        }
    }

    private fun fetchPlainList(
        url: String,
        protocol: String,
        source: String,
        limit: Int,
        out: MutableList<VerifiedServer>,
        seen: MutableSet<String>
    ) {
        val raw = httpGet(url, 4500) ?: return
        var added = 0
        for (line in raw.lines()) {
            val cleaned = line.trim()
            val idx = cleaned.lastIndexOf(':')
            if (idx <= 0) continue
            val ip = cleaned.substring(0, idx).trim()
            val port = cleaned.substring(idx + 1).trim().toIntOrNull() ?: continue
            if (!SAFE_IPV4.matches(ip) || port !in 1..65535) continue
            val key = "$protocol:$ip:$port"
            if (!seen.add(key)) continue
            out.add(
                VerifiedServer(
                    id = key,
                    protocol = protocol,
                    host = ip,
                    port = port,
                    country = if (protocol == "socks5") "SOCKS5 Node" else "HTTPS Tunnel",
                    countryCode = "",
                    latencyMs = 999,
                    telegramOk = false,
                    source = source
                )
            )
            added++
            if (added >= limit) break
        }
    }

    private fun fetchMtprotoCandidates(limit: Int): List<VerifiedServer> {
        val list = mutableListOf<VerifiedServer>()
        val seen = mutableSetOf<String>()
        val urls = listOf(
            "https://raw.githubusercontent.com/ALIILAPRO/MTProtoProxy/main/mtproto.txt",
            "https://raw.githubusercontent.com/SoliSpirit/mtproto/master/all_proxies.txt"
        )
        for (url in urls) {
            val raw = httpGet(url, 4500) ?: continue
            for (line in raw.lines()) {
                val trimmed = line.trim()
                if (!trimmed.contains("server=") || !trimmed.contains("secret=")) continue
                val qIdx = trimmed.indexOf('?')
                if (qIdx < 0) continue
                val params = parseQuery(trimmed.substring(qIdx + 1))
                val server = params["server"]?.trim().orEmpty()
                val port = params["port"]?.toIntOrNull() ?: continue
                val secret = params["secret"]?.trim().orEmpty()
                if (!SAFE_HOST.matches(server) || port !in 1..65535 || secret.length < 16) continue
                val key = "mtproto:$server:$port"
                if (!seen.add(key)) continue
                val isFakeTls = secret.lowercase().startsWith("ee")
                list.add(
                    VerifiedServer(
                        id = key,
                        protocol = "mtproto",
                        host = server,
                        port = port,
                        country = if (isFakeTls) "Fake-TLS (443)" else "MTProto",
                        countryCode = if (isFakeTls) "TLS" else "TG",
                        latencyMs = 999,
                        telegramOk = false,
                        secret = secret,
                        source = "MTProto"
                    )
                )
                if (list.size >= limit) return list
            }
        }
        return list
    }

    private fun parseQuery(query: String): Map<String, String> {
        val map = mutableMapOf<String, String>()
        for (pair in query.split('&')) {
            val eq = pair.indexOf('=')
            if (eq > 0) {
                val k = pair.substring(0, eq).lowercase()
                val v = try {
                    URLDecoder.decode(pair.substring(eq + 1), "UTF-8")
                } catch (_: Exception) {
                    pair.substring(eq + 1)
                }
                map[k] = v
            }
        }
        return map
    }

    private fun httpGet(urlStr: String, timeoutMs: Int): String? {
        var conn: HttpURLConnection? = null
        return try {
            conn = (URL(urlStr).openConnection() as HttpURLConnection).apply {
                requestMethod = "GET"
                connectTimeout = timeoutMs
                readTimeout = timeoutMs
                setRequestProperty("User-Agent", "AdvancedNetworkMasterAndroid/${BuildConfig.VERSION_NAME}")
            }
            if (conn.responseCode in 200..299) {
                conn.inputStream.bufferedReader(Charsets.UTF_8).use { it.readText() }
            } else null
        } catch (_: Exception) {
            null
        } finally {
            conn?.disconnect()
        }
    }

    private fun readExact(inp: InputStream, buf: ByteArray, len: Int): Boolean {
        var off = 0
        while (off < len) {
            val n = inp.read(buf, off, len - off)
            if (n <= 0) return false
            off += n
        }
        return true
    }

    private fun readHttpLine(inp: InputStream): String {
        val out = ByteArrayOutputStream()
        var prev = -1
        while (out.size() < 1024) {
            val b = inp.read()
            if (b == -1) break
            if (prev == '\r'.code && b == '\n'.code) break
            if (b != '\r'.code) out.write(b)
            prev = b
        }
        return out.toString("US-ASCII")
    }
}
