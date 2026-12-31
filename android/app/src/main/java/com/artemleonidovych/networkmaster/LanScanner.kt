package com.artemleonidovych.networkmaster

import org.json.JSONArray
import org.json.JSONObject
import java.io.BufferedReader
import java.io.FileReader
import java.net.InetAddress
import java.net.InetSocketAddress
import java.net.Socket
import java.util.concurrent.Callable
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicInteger

object LanScanner {

    private val PROBE_PORTS = intArrayOf(80, 443, 445, 9100, 631, 515, 22, 3389, 8080, 5555, 62078)
    private val PHONE_NAME_REGEX = Regex(
        """\b(iphone|ipad|android|galaxy|samsung|xiaomi|redmi|poco|huawei|honor|pixel|oneplus|oppo|vivo|realme|nokia|motorola|moto|smartphone|phone|mobile|sm-[a-z]\d)""",
        RegexOption.IGNORE_CASE
    )
    private val SAFE_PREFIX_REGEX = Regex("""^(25[0-5]|2[0-4]\d|1?\d?\d)\.(25[0-5]|2[0-4]\d|1?\d?\d)\.(25[0-5]|2[0-4]\d|1?\d?\d)$""")

    private fun readArpTable(): Map<String, String> {
        val result = mutableMapOf<String, String>()
        try {
            BufferedReader(FileReader("/proc/net/arp")).use { br ->
                br.readLine() // header
                var line = br.readLine()
                while (line != null) {
                    val cols = line.trim().split(Regex("\\s+"))
                    if (cols.size >= 4) {
                        val ip = cols[0]
                        val mac = cols[3].uppercase()
                        if (mac != "00:00:00:00:00:00" && mac.contains(":")) {
                            result[ip] = mac
                        }
                    }
                    line = br.readLine()
                }
            }
        } catch (_: Exception) {
            // /proc/net/arp is restricted on Android 10+; TCP/ICMP probing still finds hosts
        }
        return result
    }

    private fun classifyDevice(ports: List<Int>, ip: String, gateway: String, hostname: String): String {
        if (gateway.isNotBlank() && ip == gateway) return "router"
        if (ports.contains(9100) || ports.contains(631) || ports.contains(515)) return "printer"
        if (ports.contains(62078) || ports.contains(5555) || PHONE_NAME_REGEX.containsMatchIn(hostname)) return "phone"
        if (ports.contains(445) || ports.contains(3389)) return "pc"
        if (ports.contains(22) && !ports.contains(80) && !ports.contains(443)) return "ssh"
        if (ports.contains(80) || ports.contains(443) || ports.contains(8080)) return "web"
        return "other"
    }

    private fun probeHost(ip: String, gateway: String, arpMap: Map<String, String>, localIp: String): JSONObject? {
        val started = System.currentTimeMillis()
        var reachable = false
        var latencyMs = 0L

        if (ip == localIp) {
            reachable = true
            latencyMs = 1L
        } else {
            try {
                val addr = InetAddress.getByName(ip)
                if (addr.isReachable(280)) {
                    reachable = true
                    latencyMs = (System.currentTimeMillis() - started).coerceAtLeast(1L)
                }
            } catch (_: Exception) {
            }
        }

        val openPorts = mutableListOf<Int>()
        // Fast check common discovery ports even if ICMP is blocked
        val quickPorts = if (reachable) PROBE_PORTS else intArrayOf(80, 443, 445, 9100, 631, 22, 8080, 62078)
        for (port in quickPorts) {
            val pStart = System.currentTimeMillis()
            try {
                Socket().use { s ->
                    s.connect(InetSocketAddress(ip, port), 160)
                    openPorts.add(port)
                    if (!reachable) {
                        reachable = true
                        latencyMs = (System.currentTimeMillis() - pStart).coerceAtLeast(1L)
                    }
                }
            } catch (_: Exception) {
            }
        }

        // If host was discovered via port scan, probe remaining ports as well
        if (reachable && quickPorts.size < PROBE_PORTS.size) {
            for (port in PROBE_PORTS) {
                if (quickPorts.contains(port)) continue
                try {
                    Socket().use { s ->
                        s.connect(InetSocketAddress(ip, port), 140)
                        openPorts.add(port)
                    }
                } catch (_: Exception) {
                }
            }
        }

        val mac = arpMap[ip] ?: "—"
        if (!reachable && mac == "—") return null

        val hostname = try {
            val resolved = InetAddress.getByName(ip).canonicalHostName
            if (!resolved.isNullOrBlank() && resolved != ip) resolved else ip
        } catch (_: Exception) {
            ip
        }

        val type = if (ip == localIp) "phone" else classifyDevice(openPorts, ip, gateway, hostname)
        val portsJson = JSONArray()
        openPorts.sorted().forEach { portsJson.put(it) }

        return JSONObject().apply {
            put("ip", ip)
            put("mac", mac)
            put("hostname", hostname)
            put("ports", portsJson)
            put("type", type)
            put("latencyMs", latencyMs.toInt())
        }
    }

    fun scanSubnet(
        subnetPrefix: String,
        gateway: String,
        localIp: String,
        onProgress: ((Int, Int) -> Unit)? = null
    ): JSONObject {
        val cleanPrefix = subnetPrefix.trim()
        if (!SAFE_PREFIX_REGEX.matches(cleanPrefix)) {
            return JSONObject().apply {
                put("ok", false)
                put("error", "Invalid subnet prefix")
                put("devices", JSONArray())
            }
        }

        val arpMap = readArpTable()
        val pool = Executors.newFixedThreadPool(32)
        val completed = AtomicInteger(0)
        val tasks = (1..254).map { host ->
            val ip = "$cleanPrefix.$host"
            Callable {
                val res = probeHost(ip, gateway, arpMap, localIp)
                val done = completed.incrementAndGet()
                if (done % 16 == 0 || done == 254) {
                    onProgress?.invoke(done, 254)
                }
                res
            }
        }

        val found = mutableListOf<JSONObject>()
        try {
            val futures = pool.invokeAll(tasks, 25, TimeUnit.SECONDS)
            for (f in futures) {
                try {
                    if (!f.isCancelled) {
                        val item = f.get(100, TimeUnit.MILLISECONDS)
                        if (item != null) found.add(item)
                    }
                } catch (_: Exception) {
                }
            }
        } finally {
            pool.shutdownNow()
        }

        found.sortBy { obj ->
            val ip = obj.optString("ip", "0.0.0.0")
            ip.split(".").lastOrNull()?.toIntOrNull() ?: 255
        }

        val arr = JSONArray()
        found.forEach { arr.put(it) }

        return JSONObject().apply {
            put("ok", true)
            put("subnet", "$cleanPrefix.0/24")
            put("count", found.size)
            put("devices", arr)
        }
    }
}
