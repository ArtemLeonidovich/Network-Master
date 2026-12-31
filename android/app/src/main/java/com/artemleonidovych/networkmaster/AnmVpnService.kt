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
import java.net.InetAddress
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicLong

/**
 * Lightweight, non-blackholing Android VpnService DNS Guard.
 * Routes only the selected DNS server IPs through the TUN interface, forwarding UDP/53
 * queries via a protected DatagramSocket to the upstream DNS resolver while keeping
 * regular LAN & internet traffic at full native speed.
 */
class AnmVpnService : VpnService() {

    companion object {
        const val ACTION_START = "com.artemleonidovych.networkmaster.VPN_START"
        const val ACTION_STOP = "com.artemleonidovych.networkmaster.VPN_STOP"
        const val EXTRA_DNS_PRIMARY = "dns_primary"
        const val EXTRA_DNS_SECONDARY = "dns_secondary"

        private const val CHANNEL_ID = "anm_vpn_guard"
        private const val NOTIF_ID = 4102

        val isRunning = AtomicBoolean(false)
        val startedAt = AtomicLong(0L)
        val txPackets = AtomicLong(0L)
        val rxPackets = AtomicLong(0L)
        @Volatile
        var activeDnsPrimary: String = "1.1.1.1"
        @Volatile
        var activeDnsSecondary: String = "9.9.9.9"

        private val SAFE_IPV4 = Regex("""^((25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(25[0-5]|2[0-4]\d|1?\d?\d)$""")

        fun sanitizeDns(input: String?, fallback: String): String {
            val cleaned = input?.trim() ?: ""
            return if (SAFE_IPV4.matches(cleaned)) cleaned else fallback
        }
    }

    private var tunInterface: ParcelFileDescriptor? = null
    private var readerThread: Thread? = null
    private val workerPool = Executors.newFixedThreadPool(6)
    private val writeLock = Any()

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val action = intent?.action ?: ACTION_START
        if (action == ACTION_STOP) {
            stopTunnel()
            stopSelf()
            return START_NOT_STICKY
        }

        val dns1 = sanitizeDns(intent?.getStringExtra(EXTRA_DNS_PRIMARY), "1.1.1.1")
        val dns2 = sanitizeDns(intent?.getStringExtra(EXTRA_DNS_SECONDARY), "9.9.9.9")
        startTunnel(dns1, dns2)
        return START_STICKY
    }

    private fun startTunnel(dns1: String, dns2: String) {
        stopTunnel()
        activeDnsPrimary = dns1
        activeDnsSecondary = dns2

        createNotificationChannel()
        val notif = buildNotification(dns1, dns2)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            startForeground(NOTIF_ID, notif, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE)
        } else {
            startForeground(NOTIF_ID, notif)
        }

        try {
            val builder = Builder()
                .setSession("Advanced Network Master DNS Guard")
                .setMtu(1500)
                .addAddress("10.214.0.2", 32)
                .addDnsServer(dns1)
                .addRoute(dns1, 32)

            if (dns2 != dns1) {
                builder.addDnsServer(dns2)
                builder.addRoute(dns2, 32)
            }

            try {
                builder.addDisallowedApplication(packageName)
            } catch (_: Exception) {
                // ignore if package disallow unavailable
            }

            val pfd = builder.establish() ?: run {
                stopSelf()
                return
            }

            tunInterface = pfd
            txPackets.set(0L)
            rxPackets.set(0L)
            startedAt.set(System.currentTimeMillis())
            isRunning.set(true)

            readerThread = Thread({ runDnsForwardLoop(pfd, dns1) }, "AnmVpnTunLoop").apply {
                isDaemon = true
                start()
            }
        } catch (_: Exception) {
            stopTunnel()
            stopSelf()
        }
    }

    private fun runDnsForwardLoop(pfd: ParcelFileDescriptor, fallbackUpstream: String) {
        val input = FileInputStream(pfd.fileDescriptor)
        val output = FileOutputStream(pfd.fileDescriptor)
        val buffer = ByteArray(32767)

        while (isRunning.get() && !Thread.currentThread().isInterrupted) {
            val len = try {
                input.read(buffer)
            } catch (_: Exception) {
                break
            }
            if (len <= 0) {
                try {
                    Thread.sleep(10)
                } catch (_: InterruptedException) {
                    break
                }
                continue
            }

            // Validate IPv4 (version == 4) and UDP (protocol == 17)
            if (len < 28) continue
            val version = (buffer[0].toInt() ushr 4) and 0x0F
            if (version != 4) continue
            val ihl = (buffer[0].toInt() and 0x0F) * 4
            if (ihl < 20 || len < ihl + 8) continue
            val proto = buffer[9].toInt() and 0xFF
            if (proto != 17) continue // UDP only

            val dstPort = ((buffer[ihl + 2].toInt() and 0xFF) shl 8) or (buffer[ihl + 3].toInt() and 0xFF)
            if (dstPort != 53) continue

            val packetCopy = buffer.copyOf(len)
            txPackets.incrementAndGet()

            workerPool.execute {
                forwardDnsPacket(packetCopy, ihl, output, fallbackUpstream)
            }
        }
    }

    private fun forwardDnsPacket(
        reqPacket: ByteArray,
        ihl: Int,
        tunOutput: FileOutputStream,
        fallbackUpstream: String
    ) {
        try {
            val srcIp = reqPacket.copyOfRange(12, 16)
            val dstIp = reqPacket.copyOfRange(16, 20)
            val srcPort = ((reqPacket[ihl].toInt() and 0xFF) shl 8) or (reqPacket[ihl + 1].toInt() and 0xFF)
            val dstPort = ((reqPacket[ihl + 2].toInt() and 0xFF) shl 8) or (reqPacket[ihl + 3].toInt() and 0xFF)
            val udpOffset = ihl + 8
            val payloadLen = reqPacket.size - udpOffset
            if (payloadLen <= 0) return
            val dnsPayload = reqPacket.copyOfRange(udpOffset, reqPacket.size)

            val upstreamAddr = try {
                InetAddress.getByAddress(dstIp)
            } catch (_: Exception) {
                InetAddress.getByName(fallbackUpstream)
            }

            DatagramSocket().use { socket ->
                if (!protect(socket)) return
                socket.soTimeout = 3500
                socket.send(DatagramPacket(dnsPayload, dnsPayload.size, upstreamAddr, dstPort))

                val respBuf = ByteArray(4096)
                val respPkt = DatagramPacket(respBuf, respBuf.size)
                socket.receive(respPkt)
                val respPayload = respBuf.copyOf(respPkt.length)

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
                    }
                }
            }
        } catch (_: Exception) {
            // Transient DNS timeout or tunnel closed
        }
    }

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
        out[0] = 0x45.toByte() // Version 4, IHL 5
        out[1] = 0x00
        out[2] = ((totalLen ushr 8) and 0xFF).toByte()
        out[3] = (totalLen and 0xFF).toByte()
        out[4] = 0x00
        out[5] = 0x00
        out[6] = 0x40.toByte() // Don't Fragment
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
        out[26] = 0x00 // UDP checksum optional in IPv4 (0 = unused)
        out[27] = 0x00

        System.arraycopy(payload, 0, out, 28, payload.size)
        return out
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

    private fun buildNotification(dns1: String, dns2: String): Notification {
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

        return NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_vpn_shield)
            .setContentTitle(getString(R.string.vpn_notif_title))
            .setContentText("${getString(R.string.vpn_notif_active)} · DNS $dns1 / $dns2")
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
    }

    override fun onRevoke() {
        stopTunnel()
        super.onRevoke()
    }

    override fun onDestroy() {
        stopTunnel()
        workerPool.shutdownNow()
        super.onDestroy()
    }
}
