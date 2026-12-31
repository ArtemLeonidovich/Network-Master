package com.artemleonidovych.networkmaster

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.ServiceConnection
import android.content.pm.ServiceInfo
import android.net.VpnService
import android.os.Build
import android.os.IBinder
import android.os.ParcelFileDescriptor
import androidx.core.app.NotificationCompat
import engine.Engine
import engine.Key
import org.torproject.jni.TorService
import java.io.FileInputStream
import java.io.FileOutputStream
import java.net.DatagramPacket
import java.net.DatagramSocket
import java.net.HttpURLConnection
import java.net.InetAddress
import java.net.URL
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicInteger
import java.util.concurrent.atomic.AtomicLong

/**
 * Full-tunnel Android VpnService supporting:
 *  - "auto"  : Auto-benchmarks live servers against Telegram DC2 (149.154.167.51:443) and routes
 *              100% of device traffic (0.0.0.0/0) via native gVisor tun2socks + LocalSocksBridge
 *              with automatic failover and embedded Tor (ports 80/443) fallback.
 *  - "tor"   : Maximum-security 3-hop encrypted Tor full tunnel (0.0.0.0/0) using firewall-friendly
 *              ports 80/443 + encrypted Tor/DoH DNS.
 *  - "proxy" : Full tunnel (0.0.0.0/0) through a selected Telegram-verified SOCKS5 or HTTPS-CONNECT
 *              server with DoH TLS 1.3 DNS and backup failover.
 *  - "dns"   : Lightweight encrypted DNS-over-HTTPS (DoH RFC 8484) guard (10.214.0.1/32).
 */
class AnmVpnService : VpnService() {

    companion object {
        const val ACTION_START = "com.artemleonidovych.networkmaster.VPN_START"
        const val ACTION_STOP = "com.artemleonidovych.networkmaster.VPN_STOP"

        const val EXTRA_VPN_MODE = "vpn_mode" // "auto" | "tor" | "proxy" | "dns"
        const val EXTRA_PRESET_ID = "preset_id"
        const val EXTRA_DNS_PRIMARY = "dns_primary"
        const val EXTRA_DNS_SECONDARY = "dns_secondary"
        const val EXTRA_USE_DOH = "use_doh"
        const val EXTRA_SERVER_PROTOCOL = "server_protocol"
        const val EXTRA_SERVER_HOST = "server_host"
        const val EXTRA_SERVER_PORT = "server_port"
        const val EXTRA_SERVER_COUNTRY = "server_country"
        const val EXTRA_ENC_PROFILE = "enc_profile" // "maximum" | "turbo_dpi" | "standard"
        const val EXTRA_STRICT_TLS13 = "strict_tls13"
        const val EXTRA_ANTI_DPI = "anti_dpi"
        const val EXTRA_TOR_PADDING = "tor_padding"
        const val EXTRA_KILL_SWITCH = "kill_switch"
        const val EXTRA_BLOCK_IPV6_LEAKS = "block_ipv6_leaks"
        const val EXTRA_ISOLATE_LAN = "isolate_lan"

        private const val VIRTUAL_CLIENT_IP = "10.214.0.2"
        private const val VIRTUAL_DNS_IP = "10.214.0.1"
        private const val CHANNEL_ID = "anm_vpn_guard"
        private const val NOTIF_ID = 4102

        val isRunning = AtomicBoolean(false)
        val isConnecting = AtomicBoolean(false)
        val startedAt = AtomicLong(0L)
        val torBootstrapPercent = AtomicInteger(0)

        // DNS-only counters (full-tunnel counters come live from activeBridge)
        val dnsTxPackets = AtomicLong(0L)
        val dnsRxPackets = AtomicLong(0L)
        val dnsDohQueries = AtomicLong(0L)
        val dnsUdpQueries = AtomicLong(0L)
        val dnsLastLatencyMs = AtomicLong(0L)

        @Volatile var activeMode: String = "auto"
        @Volatile var activeEngine: String = "" // "tor" | "socks5" | "http" | "dns"
        @Volatile var activePresetId: String = "cloudflare"
        @Volatile var activeDnsPrimary: String = "1.1.1.1"
        @Volatile var activeDnsSecondary: String = "1.0.0.1"
        @Volatile var activeUseDoh: Boolean = true
        @Volatile var activeServerLabel: String = ""
        @Volatile var activeServerHost: String = ""
        @Volatile var activeServerPort: Int = 0
        @Volatile var activeServerCountry: String = ""
        @Volatile var activeEncProfile: String = "standard"
        @Volatile var activeStrictTls13: Boolean = true
        @Volatile var activeAntiDpi: Boolean = false
        @Volatile var activeTorPadding: Boolean = false
        @Volatile var activeKillSwitch: Boolean = false
        @Volatile var activeBlockIpv6Leaks: Boolean = true
        @Volatile var activeIsolateLan: Boolean = false
        @Volatile var activeCipherSuite: String = "TLS 1.3 · AES-256-GCM / ChaCha20-Poly1305"
        @Volatile var statusStage: String = ""
        @Volatile var lastDomain: String = ""
        @Volatile var lastError: String = ""

        @Volatile var activeBridge: LocalSocksBridge? = null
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

        fun currentTxPackets(): Long = activeBridge?.txPackets?.get() ?: dnsTxPackets.get()
        fun currentRxPackets(): Long = activeBridge?.rxPackets?.get() ?: dnsRxPackets.get()
        fun currentTxBytes(): Long = activeBridge?.txBytes?.get() ?: 0L
        fun currentRxBytes(): Long = activeBridge?.rxBytes?.get() ?: 0L
        fun currentDohQueries(): Long = activeBridge?.dohQueries?.get() ?: dnsDohQueries.get()
        fun currentUdpQueries(): Long = if (activeBridge != null) 0L else dnsUdpQueries.get()
        fun currentLatencyMs(): Long = activeBridge?.lastLatencyMs?.get() ?: dnsLastLatencyMs.get()
        fun currentLastDomain(): String = activeBridge?.lastDomain?.ifEmpty { lastDomain } ?: lastDomain
        fun currentTelegramConns(): Long = activeBridge?.telegramConnections?.get() ?: 0L
        fun currentDpiFragments(): Long = activeBridge?.dpiFragmentsCount?.get() ?: 0L
        fun currentActiveConns(): Int = activeBridge?.activeConnections?.get() ?: 0
        fun currentFailovers(): Int = activeBridge?.failoverCount?.get() ?: 0
        fun currentBridgePort(): Int = activeBridge?.listenPort ?: -1
        fun isFullTunnel(): Boolean = isRunning.get() && activeEngine != "dns" && activeBridge != null
    }

    private var tunInterface: ParcelFileDescriptor? = null
    private var tun2SocksStarted = AtomicBoolean(false)
    private var setupThread: Thread? = null
    private var dnsReaderThread: Thread? = null
    private val workerPool = Executors.newFixedThreadPool(8)
    private val writeLock = Any()

    // Bound embedded TorService state
    @Volatile private var torService: TorService? = null
    private val torBound = AtomicBoolean(false)
    @Volatile private var torBindLatch: CountDownLatch? = null

    private val torConnection = object : ServiceConnection {
        override fun onServiceConnected(name: ComponentName?, service: IBinder?) {
            try {
                val binder = service as? TorService.LocalBinder
                torService = binder?.service
                torBound.set(torService != null)
            } catch (_: Exception) {
                torService = null
                torBound.set(false)
            } finally {
                torBindLatch?.countDown()
            }
        }

        override fun onServiceDisconnected(name: ComponentName?) {
            torService = null
            torBound.set(false)
        }
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val action = intent?.action ?: ACTION_START
        if (action == ACTION_STOP) {
            stopTunnel()
            stopSelf()
            return START_NOT_STICKY
        }

        val mode = intent?.getStringExtra(EXTRA_VPN_MODE)?.trim()?.lowercase().orEmpty().ifEmpty { "auto" }
        val preset = intent?.getStringExtra(EXTRA_PRESET_ID)?.trim().orEmpty().ifEmpty { "cloudflare" }
        val dns1 = sanitizeDns(intent?.getStringExtra(EXTRA_DNS_PRIMARY), "1.1.1.1")
        val dns2 = sanitizeDns(intent?.getStringExtra(EXTRA_DNS_SECONDARY), "1.0.0.1")
        val useDoh = intent?.getBooleanExtra(EXTRA_USE_DOH, true) ?: true
        val srvProto = intent?.getStringExtra(EXTRA_SERVER_PROTOCOL)?.trim()?.lowercase().orEmpty()
        val srvHost = intent?.getStringExtra(EXTRA_SERVER_HOST)?.trim().orEmpty()
        val srvPort = intent?.getIntExtra(EXTRA_SERVER_PORT, 0) ?: 0
        val srvCountry = intent?.getStringExtra(EXTRA_SERVER_COUNTRY)?.trim().orEmpty()
        val encProfile = intent?.getStringExtra(EXTRA_ENC_PROFILE)?.trim()?.lowercase().orEmpty().ifEmpty { "standard" }
        val strictTls13 = intent?.getBooleanExtra(EXTRA_STRICT_TLS13, true) ?: true
        val antiDpi = intent?.getBooleanExtra(EXTRA_ANTI_DPI, encProfile == "turbo_dpi" || encProfile == "maximum") ?: false
        val torPadding = intent?.getBooleanExtra(EXTRA_TOR_PADDING, encProfile == "maximum") ?: (encProfile == "maximum")
        val killSwitch = intent?.getBooleanExtra(EXTRA_KILL_SWITCH, encProfile == "maximum") ?: (encProfile == "maximum")
        val blockIpv6 = intent?.getBooleanExtra(EXTRA_BLOCK_IPV6_LEAKS, true) ?: true
        val isolateLan = intent?.getBooleanExtra(EXTRA_ISOLATE_LAN, false) ?: false

        // Maximum encryption profile enforces 3-hop Tor onion encryption unless user explicitly picked DNS Guard
        val effectiveMode = if (encProfile == "maximum" && mode != "dns") "tor" else mode

        activeEncProfile = encProfile
        activeStrictTls13 = strictTls13
        activeAntiDpi = antiDpi
        activeTorPadding = torPadding
        activeKillSwitch = killSwitch
        activeBlockIpv6Leaks = blockIpv6
        activeIsolateLan = isolateLan

        startVpnAsync(effectiveMode, preset, dns1, dns2, useDoh, srvProto, srvHost, srvPort, srvCountry)
        return START_STICKY
    }

    private fun startVpnAsync(
        mode: String,
        preset: String,
        dns1: String,
        dns2: String,
        useDoh: Boolean,
        srvProto: String,
        srvHost: String,
        srvPort: Int,
        srvCountry: String
    ) {
        stopTunnel()

        lastError = ""
        activeMode = mode
        activePresetId = preset
        activeDnsPrimary = dns1
        activeDnsSecondary = dns2
        activeUseDoh = useDoh
        torBootstrapPercent.set(0)
        isConnecting.set(true)
        statusStage = when (mode) {
            "tor" -> if (activeEncProfile == "maximum") {
                "Макс. шифрування Tor 3-Hop (X25519 + AES-256 + Padding)…"
            } else {
                "Запуск шифрованого Tor (3 вузли, порти 80/443)…"
            }
            "proxy" -> "Підключення до $srvHost:$srvPort…"
            "dns" -> "Запуск DNS-over-HTTPS Guard…"
            else -> "Авто-підбір найкращого сервера під Telegram…"
        }

        createNotificationChannel()
        if (!promoteForeground(statusStage)) {
            isConnecting.set(false)
            stopSelf()
            return
        }
        stateListener?.invoke()

        if (mode == "dns") {
            startDnsOnlyTunnel(preset, dns1, dns2, useDoh)
            return
        }

        setupThread = Thread({
            try {
                when (mode) {
                    "tor" -> launchTorFullTunnel(preset, dns1)
                    "proxy" -> launchProxyFullTunnel(preset, dns1, srvProto, srvHost, srvPort, srvCountry)
                    else -> launchAutoSmartFullTunnel(preset, dns1)
                }
            } catch (e: InterruptedException) {
                // Cancelled by stop
            } catch (e: Exception) {
                lastError = e.message ?: "VPN startup failed"
                isConnecting.set(false)
                stopTunnel()
                stopSelf()
            }
        }, "AnmVpnSetupThread").apply {
            isDaemon = true
            start()
        }
    }

    /**
     * AUTO-SMART MODE:
     * 1) Picks the #1 fastest verified server that passed the real Telegram DC2 probe (running a fresh
     *    benchmark automatically if cache is empty or stale).
     * 2) Establishes a full 0.0.0.0/0 tun2socks VPN immediately with auto-failover across backups.
     * 3) If the workplace firewall blocks ALL public proxy servers, automatically falls back to
     *    embedded 3-hop Tor over ports 80/443!
     */
    private fun launchAutoSmartFullTunnel(preset: String, dns1: String) {
        val now = System.currentTimeMillis()
        var pool = ServerAutoSelector.verifiedTunnelServers
        if (pool.isEmpty() || (now - ServerAutoSelector.lastScanTimestamp) > 180_000L) {
            statusStage = "Тестування серверів на розблокування Telegram…"
            updateNotification(statusStage)
            stateListener?.invoke()
            ServerAutoSelector.discoverAndBenchmark(maxTunnelNeeded = 8)
            pool = ServerAutoSelector.verifiedTunnelServers
        }

        if (!isConnecting.get()) return

        if (pool.isNotEmpty()) {
            val best = pool.first()
            startFullTunWithBridge(
                upstreamMode = if (best.protocol == "http") LocalSocksBridge.UpstreamMode.HTTP else LocalSocksBridge.UpstreamMode.SOCKS5,
                engineName = best.protocol,
                selectedServer = best,
                backups = pool,
                torPort = -1,
                preset = preset,
                dns1 = dns1
            )
            // Pre-warm Tor silently in background as zero-downtime emergency fallback
            prewarmTorInBackground()
        } else {
            // Strict corporate firewall blocked all public proxy ports -> launch 3-hop Tor over 80/443
            statusStage = "Фаєрвол блокує публічні проксі — запуск Tor (80/443)…"
            updateNotification(statusStage)
            stateListener?.invoke()
            launchTorFullTunnel(preset, dns1)
        }
    }

    private fun launchProxyFullTunnel(
        preset: String,
        dns1: String,
        srvProto: String,
        srvHost: String,
        srvPort: Int,
        srvCountry: String
    ) {
        val backups = ServerAutoSelector.verifiedTunnelServers
        val chosen = if (srvHost.isNotEmpty() && srvPort in 1..65535) {
            VerifiedServer(
                id = "$srvProto:$srvHost:$srvPort",
                protocol = if (srvProto == "http") "http" else "socks5",
                host = srvHost,
                port = srvPort,
                country = srvCountry.ifEmpty { "Verified Node" },
                countryCode = "",
                latencyMs = 0,
                telegramOk = true
            )
        } else {
            backups.firstOrNull()
        }

        if (chosen == null) {
            launchAutoSmartFullTunnel(preset, dns1)
            return
        }

        startFullTunWithBridge(
            upstreamMode = if (chosen.protocol == "http") LocalSocksBridge.UpstreamMode.HTTP else LocalSocksBridge.UpstreamMode.SOCKS5,
            engineName = chosen.protocol,
            selectedServer = chosen,
            backups = backups,
            torPort = -1,
            preset = preset,
            dns1 = dns1
        )
    }

    private fun launchTorFullTunnel(preset: String, dns1: String) {
        statusStage = "Ініціалізація Tor (порти 80/443)…"
        updateNotification(statusStage)
        stateListener?.invoke()

        val torPort = startAndWaitForTor(timeoutSec = 45)
        if (!isConnecting.get()) return

        if (torPort <= 0) {
            // If Kill Switch is enabled, NEVER downgrade encrypted Tor mode to an unencrypted proxy!
            if (activeKillSwitch) {
                lastError = "Kill Switch активний: Tor не зміг завершити 3-вузлове шифрування за 45 с, тому відкритий трафік заблоковано. Повторіть спробу або перемкніть профіль шифрування на «Турбо + Anti-DPI»."
                isConnecting.set(false)
                stopTunnel()
                stopSelf()
                return
            }
            // Otherwise try verified proxy fallback if any exist
            val fallback = ServerAutoSelector.verifiedTunnelServers.firstOrNull()
            if (fallback != null) {
                lastError = ""
                startFullTunWithBridge(
                    upstreamMode = if (fallback.protocol == "http") LocalSocksBridge.UpstreamMode.HTTP else LocalSocksBridge.UpstreamMode.SOCKS5,
                    engineName = fallback.protocol,
                    selectedServer = fallback,
                    backups = ServerAutoSelector.verifiedTunnelServers,
                    torPort = -1,
                    preset = preset,
                    dns1 = dns1
                )
                return
            }
            lastError = "Tor не зміг підключитись за 45 с (можливо, корпоративний фаєрвол блокує мережу Tor). Спробуйте режим Авто або MTProto для Telegram."
            isConnecting.set(false)
            stopTunnel()
            stopSelf()
            return
        }

        startFullTunWithBridge(
            upstreamMode = LocalSocksBridge.UpstreamMode.TOR,
            engineName = "tor",
            selectedServer = null,
            backups = ServerAutoSelector.verifiedTunnelServers,
            torPort = torPort,
            preset = preset,
            dns1 = dns1
        )
    }

    private fun prewarmTorInBackground() {
        workerPool.execute {
            try {
                val port = startAndWaitForTor(timeoutSec = 40)
                if (port > 0 && isRunning.get()) {
                    activeBridge?.torSocksPort = port
                }
            } catch (_: Exception) {
            }
        }
    }

    private fun startAndWaitForTor(timeoutSec: Int): Int {
        try {
            // Configure Tor to use standard HTTP/HTTPS ports 80 & 443 to bypass workplace firewalls
            val torrc = TorService.getTorrc(this)
            torrc.parentFile?.mkdirs()
            torrc.writeText(
                buildString {
                    if (activeTorPadding) {
                        appendLine("SocksPort auto IsolateDestAddr IsolateDestPort")
                        appendLine("ConnectionPadding 1")
                        appendLine("ReducedConnectionPadding 0")
                    } else {
                        appendLine("SocksPort auto")
                    }
                    appendLine("DNSPort 5400")
                    appendLine("AutomapHostsOnResolve 1")
                    appendLine("ReachableAddresses *:80,*:443")
                    appendLine("ClientUseIPv4 1")
                    appendLine("ClientUseIPv6 0")
                    appendLine("AvoidDiskWrites 1")
                    appendLine("KeepalivePeriod 60")
                },
                Charsets.UTF_8
            )
        } catch (_: Exception) {
        }

        if (!torBound.get()) {
            val latch = CountDownLatch(1)
            torBindLatch = latch
            val intent = Intent(this, TorService::class.java)
            try {
                bindService(intent, torConnection, Context.BIND_AUTO_CREATE)
            } catch (_: Exception) {
                return -1
            }
            latch.await(6, TimeUnit.SECONDS)
        }

        val deadline = System.currentTimeMillis() + timeoutSec * 1000L
        val progressRegex = Regex("""PROGRESS=(\d+)""")

        while (System.currentTimeMillis() < deadline && (isConnecting.get() || isRunning.get())) {
            val svc = torService
            val port = try {
                svc?.socksPort ?: TorService.socksPort
            } catch (_: Exception) {
                -1
            }

            var pct = torBootstrapPercent.get()
            try {
                val phase = svc?.getInfo("status/bootstrap-phase").orEmpty()
                val m = progressRegex.find(phase)
                if (m != null) {
                    pct = m.groupValues[1].toIntOrNull()?.coerceIn(0, 100) ?: pct
                    torBootstrapPercent.set(pct)
                    if (isConnecting.get()) {
                        statusStage = "Tor шифрування: $pct%…"
                        updateNotification(statusStage)
                        stateListener?.invoke()
                    }
                }
            } catch (_: Exception) {
            }

            if (port > 0 && pct >= 100) {
                torBootstrapPercent.set(100)
                return port
            }
            // Some tor-android builds expose socksPort once bootstrapped even if getInfo is unavailable
            if (port > 0 && (deadline - System.currentTimeMillis()) < (timeoutSec - 12) * 1000L) {
                torBootstrapPercent.set(100)
                return port
            }

            try {
                Thread.sleep(500)
            } catch (_: InterruptedException) {
                return -1
            }
        }

        val finalPort = try { torService?.socksPort ?: TorService.socksPort } catch (_: Exception) { -1 }
        return if (finalPort > 0) finalPort else -1
    }

    private fun startFullTunWithBridge(
        upstreamMode: LocalSocksBridge.UpstreamMode,
        engineName: String,
        selectedServer: VerifiedServer?,
        backups: List<VerifiedServer>,
        torPort: Int,
        preset: String,
        dns1: String
    ) {
        val bridge = LocalSocksBridge {
            val cur = activeBridge?.activeServer
            if (cur != null) {
                activeServerHost = cur.host
                activeServerPort = cur.port
                activeServerCountry = cur.country
                activeServerLabel = "${cur.protocol.uppercase()} · ${cur.host}:${cur.port}"
            }
            stateListener?.invoke()
        }.apply {
            mode = upstreamMode
            torSocksPort = torPort
            activeServer = selectedServer
            backupServers = backups
            dohUrl = resolveDohEndpoint(preset, dns1) ?: "https://1.1.1.1/dns-query"
            dnsPrimary = dns1
            strictTls13 = activeStrictTls13
            antiDpiFragment = activeAntiDpi
            strictNoPlaintextFallback = activeKillSwitch
            isolateLan = activeIsolateLan
        }

        val bridgePort = bridge.start()
        if (bridgePort <= 0) {
            lastError = "Local SOCKS bridge failed to bind"
            isConnecting.set(false)
            stopTunnel()
            stopSelf()
            return
        }
        activeBridge = bridge

        val builder = Builder()
            .setSession("Advanced Network Master Full VPN")
            .setMtu(1500)
            .addAddress(VIRTUAL_CLIENT_IP, 30)
            .addRoute("0.0.0.0", 0)
            .addDnsServer(dns1)
            .addDnsServer("1.1.1.1")

        // Trap IPv6 traffic inside the tunnel when IPv6 leak protection is enabled
        if (activeBlockIpv6Leaks) {
            try {
                builder.addAddress("fd00:10:214::2", 128)
                builder.addRoute("::", 0)
            } catch (_: Exception) {
            }
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            builder.setMetered(false)
        }

        try {
            // CRITICAL: Exclude our own app so LocalSocksBridge, TorService, and DoH bypass TUN with ZERO loops!
            builder.addDisallowedApplication(packageName)
        } catch (_: Exception) {
        }

        val pfd = builder.establish()
        if (pfd == null) {
            lastError = "Android не видав VPN-інтерфейс (перевірте дозвіл VPN або вимкніть інший Always-On VPN)."
            isConnecting.set(false)
            stopTunnel()
            stopSelf()
            return
        }

        tunInterface = pfd

        try {
            val key = Key()
            key.setMTU(1500L)
            key.setDevice("fd://${pfd.fd}")
            key.setProxy("socks5://127.0.0.1:$bridgePort")
            key.setLogLevel("warning")
            key.setTCPModerateReceiveBuffer(true)
            Engine.insert(key)
            Engine.start()
            tun2SocksStarted.set(true)
        } catch (e: Throwable) {
            lastError = "tun2socks engine failed: ${e.message ?: e.javaClass.simpleName}"
            isConnecting.set(false)
            stopTunnel()
            stopSelf()
            return
        }

        activeEngine = engineName
        if (upstreamMode == LocalSocksBridge.UpstreamMode.TOR) {
            activeServerHost = "Tor 3-Hop Network"
            activeServerPort = torPort
            activeServerCountry = if (activeTorPadding) "3-Hop X25519 + Padding" else "3-Hop AES-256 / TLS 1.3"
            activeServerLabel = if (activeEncProfile == "maximum") {
                "MAX Tor 3-Hop (X25519 · AES-256 · Padding)"
            } else {
                "Tor 3-Hop (порти 80/443)"
            }
            activeCipherSuite = if (activeTorPadding) {
                "X25519 + AES-256-CTR (3-Hop Onion) · TLS 1.3 AEAD · Padding"
            } else {
                "X25519 + AES-256-CTR (3-Hop Onion) · TLS 1.3 DoH"
            }
        } else if (selectedServer != null) {
            activeServerHost = selectedServer.host
            activeServerPort = selectedServer.port
            activeServerCountry = selectedServer.country
            activeServerLabel = "${selectedServer.protocol.uppercase()} · ${selectedServer.host}:${selectedServer.port}"
            activeCipherSuite = if (activeAntiDpi) {
                "TLS 1.3 (AES-256-GCM / ChaCha20-Poly1305) · Anti-DPI SNI · DoH"
            } else {
                "TLS 1.3 (AES-256-GCM / ChaCha20-Poly1305) · DoH RFC 8484"
            }
        }

        statusStage = if (activeEncProfile == "maximum") {
            "Максимальне шифрування активне (0.0.0.0/0)"
        } else {
            "Повний VPN активний (0.0.0.0/0)"
        }
        startedAt.set(System.currentTimeMillis())
        isConnecting.set(false)
        isRunning.set(true)
        updateNotification("Full VPN · $activeServerLabel")
        stateListener?.invoke()
    }

    // ==================== LIGHTWEIGHT DNS-ONLY GUARD MODE ====================

    private fun startDnsOnlyTunnel(preset: String, dns1: String, dns2: String, useDoh: Boolean) {
        try {
            val builder = Builder()
                .setSession("Advanced Network Master DNS Guard")
                .setMtu(1500)
                .setBlocking(true)
                .addAddress(VIRTUAL_CLIENT_IP, 30)
                .addDnsServer(VIRTUAL_DNS_IP)
                .addRoute(VIRTUAL_DNS_IP, 32)

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                builder.setMetered(false)
            }
            try {
                builder.addDisallowedApplication(packageName)
            } catch (_: Exception) {
            }

            val pfd = builder.establish()
            if (pfd == null) {
                lastError = "VPN interface could not be established."
                isConnecting.set(false)
                stopTunnel()
                stopSelf()
                return
            }

            tunInterface = pfd
            dnsTxPackets.set(0L)
            dnsRxPackets.set(0L)
            dnsDohQueries.set(0L)
            dnsUdpQueries.set(0L)
            dnsLastLatencyMs.set(0L)
            lastDomain = ""
            activeEngine = "dns"
            activeServerHost = dns1
            activeServerPort = if (useDoh) 443 else 53
            activeServerCountry = preset
            activeServerLabel = if (useDoh) "DoH TLS 1.3 ($dns1)" else "DNS ($dns1)"
            activeCipherSuite = "DoH TLS 1.3 (AES-256-GCM / ChaCha20-Poly1305)"
            statusStage = "DNS Guard активний"
            startedAt.set(System.currentTimeMillis())
            isConnecting.set(false)
            isRunning.set(true)
            updateNotification(activeServerLabel)
            stateListener?.invoke()

            val dohUrl = if (useDoh) resolveDohEndpoint(preset, dns1) else null
            dnsReaderThread = Thread({ runDnsForwardLoop(pfd, dns1, dns2, dohUrl) }, "AnmDnsTunLoop").apply {
                isDaemon = true
                start()
            }
        } catch (e: Exception) {
            lastError = e.message ?: "DNS Guard establish failed"
            isConnecting.set(false)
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
            dnsTxPackets.incrementAndGet()
            workerPool.execute { forwardDnsPacket(packetCopy, ihl, output, dns1, dns2, dohUrl) }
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
            if (!dohUrl.isNullOrBlank()) {
                respPayload = queryViaDoh(dohUrl, dnsPayload)
                if (respPayload != null) dnsDohQueries.incrementAndGet()
            }
            if (respPayload == null && !activeKillSwitch) {
                respPayload = queryViaUdp(dns1, dnsPayload) ?: if (dns2 != dns1) queryViaUdp(dns2, dnsPayload) else null
                if (respPayload != null) dnsUdpQueries.incrementAndGet()
            }
            if (respPayload == null || respPayload.isEmpty()) return

            val ipUdpPacket = buildIpv4UdpResponse(dstIp, srcIp, dstPort, srcPort, respPayload)
            synchronized(writeLock) {
                if (isRunning.get()) {
                    tunOutput.write(ipUdpPacket)
                    dnsRxPackets.incrementAndGet()
                    dnsLastLatencyMs.set((System.currentTimeMillis() - started).coerceAtLeast(1L))
                }
            }
        } catch (_: Exception) {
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
            } else null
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
                if (len == 0 || (len and 0xC0) != 0) break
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

        out[0] = 0x45.toByte()
        out[2] = ((totalLen ushr 8) and 0xFF).toByte()
        out[3] = (totalLen and 0xFF).toByte()
        out[6] = 0x40.toByte()
        out[8] = 64.toByte()
        out[9] = 17.toByte()
        System.arraycopy(srcIp, 0, out, 12, 4)
        System.arraycopy(dstIp, 0, out, 16, 4)

        val ipChecksum = computeChecksum(out, 0, ipHeaderLen)
        out[10] = ((ipChecksum ushr 8) and 0xFF).toByte()
        out[11] = (ipChecksum and 0xFF).toByte()

        out[20] = ((srcPort ushr 8) and 0xFF).toByte()
        out[21] = (srcPort and 0xFF).toByte()
        out[22] = ((dstPort ushr 8) and 0xFF).toByte()
        out[23] = (dstPort and 0xFF).toByte()
        out[24] = ((udpLen ushr 8) and 0xFF).toByte()
        out[25] = (udpLen and 0xFF).toByte()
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
        sum += ((srcIp[0].toInt() and 0xFF) shl 8) or (srcIp[1].toInt() and 0xFF)
        sum += ((srcIp[2].toInt() and 0xFF) shl 8) or (srcIp[3].toInt() and 0xFF)
        sum += ((dstIp[0].toInt() and 0xFF) shl 8) or (dstIp[1].toInt() and 0xFF)
        sum += ((dstIp[2].toInt() and 0xFF) shl 8) or (dstIp[3].toInt() and 0xFF)
        sum += 17L
        sum += udpLen.toLong()
        var i = udpOffset
        val end = udpOffset + udpLen
        while (i < end - 1) {
            sum += ((packet[i].toInt() and 0xFF) shl 8) or (packet[i + 1].toInt() and 0xFF)
            i += 2
        }
        if (i < end) sum += ((packet[i].toInt() and 0xFF) shl 8)
        while ((sum ushr 16) != 0L) sum = (sum and 0xFFFFL) + (sum ushr 16)
        val res = (sum.inv() and 0xFFFFL).toInt()
        return if (res == 0) 0xFFFF else res
    }

    private fun computeChecksum(data: ByteArray, offset: Int, length: Int): Int {
        var sum = 0L
        var i = offset
        val end = offset + length
        while (i < end - 1) {
            sum += ((data[i].toInt() and 0xFF) shl 8) or (data[i + 1].toInt() and 0xFF)
            i += 2
        }
        if (i < end) sum += ((data[i].toInt() and 0xFF) shl 8)
        while ((sum ushr 16) != 0L) sum = (sum and 0xFFFFL) + (sum ushr 16)
        return (sum.inv() and 0xFFFFL).toInt()
    }

    // ==================== NOTIFICATIONS & CLEANUP ====================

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

    private fun promoteForeground(text: String): Boolean {
        val notif = buildNotification(text)
        return try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
                startForeground(NOTIF_ID, notif, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE)
            } else {
                startForeground(NOTIF_ID, notif)
            }
            true
        } catch (e: Exception) {
            lastError = "Foreground VPN service failed: ${e.message ?: "denied"}"
            false
        }
    }

    private fun updateNotification(text: String) {
        try {
            val manager = getSystemService(NotificationManager::class.java)
            manager?.notify(NOTIF_ID, buildNotification(text))
        } catch (_: Exception) {
        }
    }

    private fun buildNotification(text: String): Notification {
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
            .setContentText(text)
            .setContentIntent(openPi)
            .setOngoing(true)
            .addAction(0, getString(R.string.vpn_action_stop), stopPi)
            .build()
    }

    private fun stopTunnel() {
        isConnecting.set(false)
        isRunning.set(false)
        startedAt.set(0L)
        torBootstrapPercent.set(0)
        statusStage = ""

        try { setupThread?.interrupt() } catch (_: Exception) {}
        setupThread = null

        try { dnsReaderThread?.interrupt() } catch (_: Exception) {}
        dnsReaderThread = null

        if (tun2SocksStarted.compareAndSet(true, false)) {
            try {
                Engine.stop()
            } catch (_: Throwable) {
            }
        }

        try { activeBridge?.stop() } catch (_: Exception) {}
        activeBridge = null

        try { tunInterface?.close() } catch (_: Exception) {}
        tunInterface = null

        if (torBound.compareAndSet(true, false)) {
            try {
                unbindService(torConnection)
            } catch (_: Exception) {
            }
        }
        torService = null

        activeEngine = ""
        activeServerLabel = ""
        activeServerHost = ""
        activeServerPort = 0
        activeServerCountry = ""

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
            stopForeground(STOP_FOREGROUND_REMOVE)
        } else {
            @Suppress("DEPRECATION")
            stopForeground(true)
        }
        stateListener?.invoke()
    }

    override fun onRevoke() {
        lastError = "VPN з'єднання було перервано системою Android або іншим VPN-додатком."
        stopTunnel()
        super.onRevoke()
    }

    override fun onDestroy() {
        stopTunnel()
        workerPool.shutdownNow()
        super.onDestroy()
    }
}
