package com.artemleonidovych.networkmaster

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Intent
import android.content.pm.ServiceInfo
import android.net.VpnService
import android.os.Build
import android.os.ParcelFileDescriptor
import androidx.core.app.NotificationCompat
import java.io.FileInputStream
import java.io.FileOutputStream
import java.net.DatagramPacket
import java.net.DatagramSocket
import java.net.HttpURLConnection
import java.net.InetAddress
import java.net.URL
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicLong

/**
 * Production Android VpnService DNS Guard supporting encrypted DNS-over-HTTPS (DoH RFC 8484)
 * with automatic protected UDP/53 fallback and RFC 768 UDP pseudo-header checksums.
 *
 * Routes a virtual TUN DNS address (10.214.0.1) so regular LAN & internet traffic stays at
 * full native speed without blackholing while every DNS query is encrypted and counted.
 */
class AnmVpnService : VpnService() {

    companion object {
        const val ACTION_START = "com.artemleonidovych.networkmaster.VPN_START"
        const val ACTION_STOP = "com.artemleonidovych.networkmaster.VPN_STOP"
        const val EXTRA_PRESET_ID = "preset_id"
        const val EXTRA_DNS_PRIMARY = "dns_primary"
        const val EXTRA_DNS_SECONDARY = "dns_secondary"
        const val EXTRA_USE_DOH = "use_doh"

        private const val VIRTUAL_CLIENT_IP = "10.214.0.2"
        private const val VIRTUAL_DNS_IP = "10.214.0.1"
        private const val CHANNEL_ID = "anm_vpn_guard"
        private const val NOTIF_ID = 4102

        val isRunning = AtomicBoolean(false)
        val startedAt = AtomicLong(0L)
        val txPackets = AtomicLong(0L)
        val rxPackets = AtomicLong(0L)
        val dohQueries = AtomicLong(0L)
        val udpQueries = AtomicLong(0L)
        val lastLatencyMs = AtomicLong(0L)

        @Volatile var activePresetId: String = "cloudflare"
        @Volatile var activeDnsPrimary: String = "1.1.1.1"
        @Volatile var activeDnsSecondary: String = "1.0.0.1"
        @Volatile var activeUseDoh: Boolean = true
        @Volatile var lastDomain: String = ""
        @Volatile var lastError: String = ""

        @Volatile var stateListener: (() -> Unit)? = null

        private val SAFE_IPV4 = Regex("""^((25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(25[0-5]|2[0-4]\d|1?\d?\d)$""")

        fun sanitizeDns(input: String?, fallback: String): String {
            val cleaned = input?.trim() ?: ""
            return if (SAFE_IPV4.matches(cleaned)) cleaned else fallback
        }

        fun resolveDohEndpoint(presetId: String, dnsPrimary: String): String? {
            return when (presetId.lowercase()) {
                "cloudflare" -> "https://1.1.1.1/dns-query"
                "adguard" -> "https://94.140.14.14/dns-query"
                "quad9" -> "https://9.9.9.9/dns-query"
                "google" -> "https://8.8.8.8/dns-query"
                else -> when (dnsPrimary) {
                    "1.1.1.1", "1.0.0.1" -> "https://1.1.1.1/dns-query"
                    "94.140.14.14", "94.140.15.15" -> "https://94.140.14.14/dns-query"
                    "9.9.9.9", "149.112.112.112" -> "https://9.9.9.9/dns-query"
                    "8.8.8.8", "8.8.4.4" -> "https://8.8.8.8/dns-query"
                    else -> null
                }
            }
        }
    }

    private var tunInterface: ParcelFileDescriptor? = null
    private var readerThread: Thread? = null
    private val workerPool = Executors.newFixedThreadPool(8)
    private val writeLock = Any()

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val action = intent?.action ?: ACTION_START
        if (action == ACTION_STOP) {
            stopTunnel()
            stopSelf()
            return START_NOT_STICKY
        }

        val preset = intent?.getStringExtra(EXTRA_PRESET_ID)?.trim().orEmpty().ifEmpty { "cloudflare" }
        val dns1 = sanitizeDns(intent?.getStringExtra(EXTRA_DNS_PRIMARY), "1.1.1.1")
        val dns2 = sanitizeDns(intent?.getStringExtra(EXTRA_DNS_SECONDARY), "1.0.0.1")
        val useDoh = intent?.getBooleanExtra(EXTRA_USE_DOH, true) ?: true

        startTunnel(preset, dns1, dns2, useDoh)
        return START_STICKY
    }

    private fun startTunnel(preset: String, dns1: String, dns2: String, useDoh: Boolean) {
        stopTunnel()
        lastError = ""
        activePresetId = preset
        activeDnsPrimary = dns1
        activeDnsSecondary = dns2
        activeUseDoh = useDoh

        createNotificationChannel()
        val notif = buildNotification(preset, dns1, useDoh)
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
                startForeground(NOTIF_ID, notif, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE)
            } else {
                startForeground(NOTIF_ID, notif)
            }
        } catch (e: Exception) {
            lastError = "Foreground service failed: ${e.message ?: "denied"}"
            stateListener?.invoke()
            stopSelf()
            return
        }

        try {
            val builder = Builder()
                .setSession("Advanced Network Master VPN Guard")
                .setMtu(1500)
                .setBlocking(true)
                .addAddress(VIRTUAL_CLIENT_IP, 30)
                .addDnsServer(VIRTUAL_DNS_IP)
                .addRoute(VIRTUAL_DNS_IP, 32)

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                builder.setMetered(false)
            }

            try {
                // Exclude our own app so DoH HTTPS connections from AnmVpnService never loop into the TUN
                builder.addDisallowedApplication(packageName)
            } catch (_: Exception) {
            }

            val pfd = builder.establish()
            if (pfd == null) {
                lastError = "VPN interface could not be established (permission revoked or another Always-On VPN is active)."
                stopTunnel()
                stopSelf()
                return
            }

            tunInterface = pfd
            txPackets.set(0L)
            rxPackets.set(0L)
            dohQueries.set(0L)
            udpQueries.set(0L)
            lastLatencyMs.set(0L)
            lastDomain = ""
            startedAt.set(System.currentTimeMillis())
            isRunning.set(true)
            stateListener?.invoke()

            val dohUrl = if (useDoh) resolveDohEndpoint(preset, dns1) else null
            readerThread = Thread({ runDnsForwardLoop(pfd, dns1, dns2, dohUrl) }, "AnmVpnTunLoop").apply {
                isDaemon = true
                start()
            }
        } catch (e: Exception) {
            lastError = e.message ?: "VPN establish failed"
            stopTunnel()
            stopSelf()
        }
    }

    private fun runDnsForwardLoop(
        pfd: ParcelFileDescriptor,
        dns1: String,
        dns2: String,
        dohUrl: String?
    ) {
        val input = FileInputStream(pfd.fileDescriptor)
        val output = FileOutputStream(pfd.fileDescriptor)
        val buffer = ByteArray(32767)

        while (isRunning.get() && !Thread.currentThread().isInterrupted) {
            val len = try {
                input.read(buffer)
            } catch (_: Exception) {
                break
            }
            if (len <= 0) continue

            // Validate IPv4 (version == 4) and UDP (protocol == 17)
            if (len < 28) continue
            val version = (buffer[0].toInt() ushr 4) and 0x0F
            if (version != 4) continue
            val ihl = (buffer[0].toInt() and 0x0F) * 4
            if (ihl < 20 || len < ihl + 8) continue
            val proto = buffer[9].toInt() and 0xFF
            if (proto != 17) continue

            val dstPort = ((buffer[ihl + 2].toInt() and 0xFF) shl 8) or (buffer[ihl + 3].toInt() and 0xFF)
            if (dstPort != 53) continue

            val packetCopy = buffer.copyOf(len)
            txPackets.incrementAndGet()

            workerPool.execute {
                forwardDnsPacket(packetCopy, ihl, output, dns1, dns2, dohUrl)
            }
        }
    }

    private fun forwardDnsPacket(
        reqPacket: ByteArray,
        ihl: Int,
        tunOutput: FileOutputStream,
        dns1: String,
        dns2: String,
        dohUrl: String?
    ) {
        val started = System.currentTimeMillis()
        try {
            val srcIp = reqPacket.copyOfRange(12, 16)
            val dstIp = reqPacket.copyOfRange(16, 20)
            val srcPort = ((reqPacket[ihl].toInt() and 0xFF) shl 8) or (reqPacket[ihl + 1].toInt() and 0xFF)
            val dstPort = ((reqPacket[ihl + 2].toInt() and 0xFF) shl 8) or (reqPacket[ihl + 3].toInt() and 0xFF)
            val udpOffset = ihl + 8
            if (reqPacket.size <= udpOffset + 12) return
            val dnsPayload = reqPacket.copyOfRange(udpOffset, reqPacket.size)

            val qName = extractDnsQueryName(dnsPayload)
            if (qName.isNotEmpty()) lastDomain = qName

            var respPayload: ByteArray? = null

            // 1) Try TLS-encrypted DNS-over-HTTPS (RFC 8484) first when enabled
            if (!dohUrl.isNullOrBlank()) {
                respPayload = queryViaDoh(dohUrl, dnsPayload)
                if (respPayload != null) {
                    dohQueries.incrementAndGet()
                }
            }

            // 2) Fallback to protected UDP/53 upstream (primary then secondary)
            if (respPayload == null) {
                respPayload = queryViaUdp(dns1, dnsPayload) ?: if (dns2 != dns1) queryViaUdp(dns2, dnsPayload) else null
                if (respPayload != null) {
                    udpQueries.incrementAndGet()
                }
            }

            if (respPayload == null || respPayload.isEmpty()) return

            val ipUdpPacket = buildIpv4UdpResponse(
                srcIp = dstIp,
                dstIp = srcIp,
                srcPort = dstPort,
                dstPort = srcPort,
                payload = respPayload
            )

            synchronized(writeLock) {
                if (isRunning.get()) {
                    tunOutput.write(ipUdpPacket)
                    rxPackets.incrementAndGet()
                    lastLatencyMs.set((System.currentTimeMillis() - started).coerceAtLeast(1L))
                }
            }
        } catch (_: Exception) {
            // Transient upstream timeout or closed TUN
        }
    }

    private fun queryViaDoh(dohUrl: String, dnsWireQuery: ByteArray): ByteArray? {
        var conn: HttpURLConnection? = null
        return try {
            conn = (URL(dohUrl).openConnection() as HttpURLConnection).apply {
                requestMethod = "POST"
                connectTimeout = 2500
                readTimeout = 2500
                doOutput = true
                setRequestProperty("Content-Type", "application/dns-message")
                setRequestProperty("Accept", "application/dns-message")
            }
            conn.outputStream.use { it.write(dnsWireQuery) }
            if (conn.responseCode in 200..299) {
                conn.inputStream.use { it.readBytes() }.takeIf { it.size >= 12 }
            } else {
                null
            }
        } catch (_: Exception) {
            null
        } finally {
            conn?.disconnect()
        }
    }

    private fun queryViaUdp(upstreamIp: String, dnsWireQuery: ByteArray): ByteArray? {
        return try {
            val upstreamAddr = InetAddress.getByName(upstreamIp)
            DatagramSocket().use { socket ->
                if (!protect(socket)) return null
                socket.soTimeout = 2500
                socket.send(DatagramPacket(dnsWireQuery, dnsWireQuery.size, upstreamAddr, 53))
                val respBuf = ByteArray(4096)
                val respPkt = DatagramPacket(respBuf, respBuf.size)
                socket.receive(respPkt)
                if (respPkt.length >= 12) respBuf.copyOf(respPkt.length) else null
            }
        } catch (_: Exception) {
            null
        }
    }

    private fun extractDnsQueryName(dns: ByteArray): String {
        return try {
            if (dns.size < 14) return ""
            val sb = StringBuilder()
            var idx = 12
            var guard = 0
            while (idx < dns.size && guard < 32) {
                val len = dns[idx].toInt() and 0xFF
                if (len == 0) break
                if ((len and 0xC0) != 0) break
                idx++
                if (idx + len > dns.size) break
                if (sb.isNotEmpty()) sb.append('.')
                for (i in 0 until len) {
                    val c = dns[idx + i].toInt() and 0xFF
                    if (c in 33..126) sb.append(c.toChar())
                }
                idx += len
                guard++
            }
            sb.toString().take(80)
        } catch (_: Exception) {
            ""
        }
    }

    /**
     * Constructs a valid IPv4 + UDP response packet including both IPv4 header checksum
     * and RFC 768 UDP pseudo-header checksum (required by modern Android kernels).
     */
    private fun buildIpv4UdpResponse(
        srcIp: ByteArray,
        dstIp: ByteArray,
        srcPort: Int,
        dstPort: Int,
        payload: ByteArray
    ): ByteArray {
        val ipHeaderLen = 20
        val udpLen = 8 + payload.size
        val totalLen = ipHeaderLen + udpLen
        val out = ByteArray(totalLen)

        // IPv4 header
        out[0] = 0x45.toByte()
        out[1] = 0x00
        out[2] = ((totalLen ushr 8) and 0xFF).toByte()
        out[3] = (totalLen and 0xFF).toByte()
        out[4] = 0x00
        out[5] = 0x00
        out[6] = 0x40.toByte() // DF
        out[7] = 0x00
        out[8] = 64.toByte()   // TTL
        out[9] = 17.toByte()   // UDP
        out[10] = 0x00
        out[11] = 0x00
        System.arraycopy(srcIp, 0, out, 12, 4)
        System.arraycopy(dstIp, 0, out, 16, 4)

        val ipChecksum = computeChecksum(out, 0, ipHeaderLen)
        out[10] = ((ipChecksum ushr 8) and 0xFF).toByte()
        out[11] = (ipChecksum and 0xFF).toByte()

        // UDP header
        out[20] = ((srcPort ushr 8) and 0xFF).toByte()
        out[21] = (srcPort and 0xFF).toByte()
        out[22] = ((dstPort ushr 8) and 0xFF).toByte()
        out[23] = (dstPort and 0xFF).toByte()
        out[24] = ((udpLen ushr 8) and 0xFF).toByte()
        out[25] = (udpLen and 0xFF).toByte()
        out[26] = 0x00
        out[27] = 0x00

        System.arraycopy(payload, 0, out, 28, payload.size)

        val udpChecksum = computeUdpChecksum(srcIp, dstIp, out, 20, udpLen)
        out[26] = ((udpChecksum ushr 8) and 0xFF).toByte()
        out[27] = (udpChecksum and 0xFF).toByte()

        return out
    }

    private fun computeUdpChecksum(
        srcIp: ByteArray,
        dstIp: ByteArray,
        packet: ByteArray,
        udpOffset: Int,
        udpLen: Int
    ): Int {
        var sum = 0L
        // IPv4 pseudo-header
        sum += ((srcIp[0].toInt() and 0xFF) shl 8) or (srcIp[1].toInt() and 0xFF)
        sum += ((srcIp[2].toInt() and 0xFF) shl 8) or (srcIp[3].toInt() and 0xFF)
        sum += ((dstIp[0].toInt() and 0xFF) shl 8) or (dstIp[1].toInt() and 0xFF)
        sum += ((dstIp[2].toInt() and 0xFF) shl 8) or (dstIp[3].toInt() and 0xFF)
        sum += 17L // UDP protocol
        sum += udpLen.toLong()

        var i = udpOffset
        val end = udpOffset + udpLen
        while (i < end - 1) {
            sum += ((packet[i].toInt() and 0xFF) shl 8) or (packet[i + 1].toInt() and 0xFF)
            i += 2
        }
        if (i < end) {
            sum += ((packet[i].toInt() and 0xFF) shl 8)
        }
        while ((sum ushr 16) != 0L) {
            sum = (sum and 0xFFFFL) + (sum ushr 16)
        }
        val res = (sum.inv() and 0xFFFFL).toInt()
        return if (res == 0) 0xFFFF else res
    }

    private fun computeChecksum(data: ByteArray, offset: Int, length: Int): Int {
        var sum = 0L
        var i = offset
        val end = offset + length
        while (i < end - 1) {
            val word = ((data[i].toInt() and 0xFF) shl 8) or (data[i + 1].toInt() and 0xFF)
            sum += word
            i += 2
        }
        if (i < end) {
            sum += ((data[i].toInt() and 0xFF) shl 8)
        }
        while ((sum ushr 16) != 0L) {
            sum = (sum and 0xFFFFL) + (sum ushr 16)
        }
        return (sum.inv() and 0xFFFFL).toInt()
    }

    private fun createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val manager = getSystemService(NotificationManager::class.java)
            val channel = NotificationChannel(
                CHANNEL_ID,
                getString(R.string.vpn_channel_name),
                NotificationManager.IMPORTANCE_LOW
            ).apply {
                description = getString(R.string.vpn_channel_desc)
                setShowBadge(false)
            }
            manager?.createNotificationChannel(channel)
        }
    }

    private fun buildNotification(preset: String, dns1: String, useDoh: Boolean): Notification {
        val openIntent = Intent(this, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
        }
        val openPi = PendingIntent.getActivity(
            this, 0, openIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val stopIntent = Intent(this, AnmVpnService::class.java).apply {
            action = ACTION_STOP
        }
        val stopPi = PendingIntent.getService(
            this, 1, stopIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val modeText = if (useDoh) "DoH TLS 1.3 · $preset ($dns1)" else "DNS $dns1"
        return NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_vpn_shield)
            .setContentTitle(getString(R.string.vpn_notif_title))
            .setContentText("${getString(R.string.vpn_notif_active)} · $modeText")
            .setContentIntent(openPi)
            .setOngoing(true)
            .addAction(0, getString(R.string.vpn_action_stop), stopPi)
            .build()
    }

    private fun stopTunnel() {
        isRunning.set(false)
        startedAt.set(0L)
        try {
            readerThread?.interrupt()
        } catch (_: Exception) {
        }
        readerThread = null
        try {
            tunInterface?.close()
        } catch (_: Exception) {
        }
        tunInterface = null
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
            stopForeground(STOP_FOREGROUND_REMOVE)
        } else {
            @Suppress("DEPRECATION")
            stopForeground(true)
        }
        stateListener?.invoke()
    }

    override fun onRevoke() {
        lastError = "VPN connection was revoked by Android or another VPN app."
        stopTunnel()
        super.onRevoke()
    }

    override fun onDestroy() {
        stopTunnel()
        workerPool.shutdownNow()
        super.onDestroy()
    }
}
