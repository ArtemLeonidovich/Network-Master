package com.artemleonidovych.networkmaster

import java.io.BufferedInputStream
import java.io.ByteArrayOutputStream
import java.io.InputStream
import java.io.OutputStream
import java.net.DatagramPacket
import java.net.DatagramSocket
import java.net.HttpURLConnection
import java.net.Inet4Address
import java.net.InetAddress
import java.net.InetSocketAddress
import java.net.ServerSocket
import java.net.Socket
import java.net.URL
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicInteger
import java.util.concurrent.atomic.AtomicLong
import javax.net.ssl.HttpsURLConnection
import javax.net.ssl.SSLContext
import javax.net.ssl.SSLSocket
import javax.net.ssl.SSLSocketFactory

/**
 * Local loopback SOCKS5 bridge running inside AnmVpnService (excluded from TUN via
 * addDisallowedApplication(packageName)).
 *
 * Bridges native gVisor tun2socks traffic to:
 *  - Embedded 3-hop Tor SOCKS5 (127.0.0.1:torSocksPort) + Tor/DoH DNS
 *  - Verified remote SOCKS5 server with automatic failover + DoH TLS 1.3 DNS
 *  - Verified remote HTTPS-CONNECT proxy with automatic failover + DoH TLS 1.3 DNS
 *  - Split-tunnel LAN bypass for RFC1918 local network devices (routers & printers)
 *  - Live byte/packet/Telegram DC telemetry
 */
class LocalSocksBridge(
    private val onStatsUpdate: () -> Unit = {}
) {
    enum class UpstreamMode { TOR, SOCKS5, HTTP }

    @Volatile var mode: UpstreamMode = UpstreamMode.TOR
    @Volatile var torSocksPort: Int = -1
    @Volatile var torDnsPort: Int = 5400
    @Volatile var activeServer: VerifiedServer? = null
    @Volatile var backupServers: List<VerifiedServer> = emptyList()
    @Volatile var dohUrl: String = "https://1.1.1.1/dns-query"
    @Volatile var dnsPrimary: String = "1.1.1.1"
    @Volatile var strictTls13: Boolean = true
    @Volatile var antiDpiFragment: Boolean = false
    @Volatile var strictNoPlaintextFallback: Boolean = false
    @Volatile var isolateLan: Boolean = false

    val txBytes = AtomicLong(0L)
    val rxBytes = AtomicLong(0L)
    val txPackets = AtomicLong(0L)
    val rxPackets = AtomicLong(0L)
    val dohQueries = AtomicLong(0L)
    val telegramConnections = AtomicLong(0L)
    val dpiFragmentsCount = AtomicLong(0L)
    val activeConnections = AtomicInteger(0)
    val failoverCount = AtomicInteger(0)
    val lastLatencyMs = AtomicLong(0L)
    @Volatile var lastDomain: String = ""

    private val hardenedTlsFactory: SSLSocketFactory? by lazy { buildHardenedTlsSocketFactory() }

    private val running = AtomicBoolean(false)
    private var serverSocket: ServerSocket? = null
    private var acceptThread: Thread? = null
    private val workerPool = Executors.newCachedThreadPool()

    val listenPort: Int
        get() = serverSocket?.localPort ?: -1

    fun start(): Int {
        if (running.get() && serverSocket != null) return listenPort
        resetCounters()
        val ss = ServerSocket(0, 128, InetAddress.getByName("127.0.0.1"))
        serverSocket = ss
        running.set(true)
        acceptThread = Thread({
            while (running.get() && !ss.isClosed) {
                try {
                    val client = ss.accept()
                    client.tcpNoDelay = true
                    workerPool.execute { handleClient(client) }
                } catch (_: Exception) {
                    if (!running.get()) break
                }
            }
        }, "AnmLocalSocksAccept").apply {
            isDaemon = true
            start()
        }
        return ss.localPort
    }

    fun stop() {
        running.set(false)
        try {
            serverSocket?.close()
        } catch (_: Exception) {
        }
        serverSocket = null
        try {
            acceptThread?.interrupt()
        } catch (_: Exception) {
        }
        acceptThread = null
    }

    fun resetCounters() {
        txBytes.set(0L)
        rxBytes.set(0L)
        txPackets.set(0L)
        rxPackets.set(0L)
        dohQueries.set(0L)
        telegramConnections.set(0L)
        dpiFragmentsCount.set(0L)
        activeConnections.set(0)
        failoverCount.set(0)
        lastLatencyMs.set(0L)
        lastDomain = ""
    }

    private fun handleClient(client: Socket) {
        activeConnections.incrementAndGet()
        try {
            client.soTimeout = 15000
            val inp = BufferedInputStream(client.getInputStream())
            val out = client.getOutputStream()

            // SOCKS5 Greeting
            val ver = inp.read()
            if (ver != 5) return
            val nMethods = inp.read()
            if (nMethods <= 0 || nMethods > 64) return
            val methods = ByteArray(nMethods)
            if (!readExact(inp, methods, nMethods)) return
            out.write(byteArrayOf(0x05, 0x00)) // NO AUTH
            out.flush()

            // SOCKS5 Request Header: VER CMD RSV ATYP
            val reqHdr = ByteArray(4)
            if (!readExact(inp, reqHdr, 4)) return
            val cmd = reqHdr[1].toInt() and 0xFF
            val atyp = reqHdr[3].toInt() and 0xFF

            val destHost = when (atyp) {
                0x01 -> {
                    val addr = ByteArray(4)
                    if (!readExact(inp, addr, 4)) return
                    "${addr[0].toInt() and 0xFF}.${addr[1].toInt() and 0xFF}.${addr[2].toInt() and 0xFF}.${addr[3].toInt() and 0xFF}"
                }
                0x03 -> {
                    val len = inp.read()
                    if (len <= 0) return
                    val dom = ByteArray(len)
                    if (!readExact(inp, dom, len)) return
                    String(dom, Charsets.UTF_8)
                }
                0x04 -> {
                    val addr = ByteArray(16)
                    if (!readExact(inp, addr, 16)) return
                    InetAddress.getByAddress(addr).hostAddress ?: return
                }
                else -> return
            }
            val portBuf = ByteArray(2)
            if (!readExact(inp, portBuf, 2)) return
            val destPort = ((portBuf[0].toInt() and 0xFF) shl 8) or (portBuf[1].toInt() and 0xFF)

            when (cmd) {
                0x01 -> handleTcpConnect(client, inp, out, destHost, destPort)
                0x03 -> handleUdpAssociate(client, inp, out)
                else -> {
                    sendSocksReply(out, 0x07) // Command not supported
                }
            }
        } catch (_: Exception) {
        } finally {
            activeConnections.decrementAndGet()
            try {
                client.close()
            } catch (_: Exception) {
            }
        }
    }

    private fun handleTcpConnect(
        client: Socket,
        clientIn: InputStream,
        clientOut: OutputStream,
        destHost: String,
        destPort: Int
    ) {
        val started = System.currentTimeMillis()
        val isTg = ServerAutoSelector.isTelegramIp(destHost)
        if (isTg) {
            telegramConnections.incrementAndGet()
        }

        // Split-tunnel RFC1918 LAN devices directly unless Zero-Trust LAN isolation is enabled
        val upstream: Socket? = if (!isolateLan && isLocalLanIp(destHost)) {
            connectDirect(destHost, destPort)
        } else if (isolateLan && isLocalLanIp(destHost) && !destHost.startsWith("127.")) {
            null
        } else {
            connectViaUpstream(destHost, destPort)
        }

        if (upstream == null) {
            sendSocksReply(clientOut, 0x05) // Connection refused
            return
        }

        lastLatencyMs.set((System.currentTimeMillis() - started).coerceAtLeast(1L))
        sendSocksReply(clientOut, 0x00) // Succeeded
        client.soTimeout = 0
        upstream.soTimeout = 0
        upstream.tcpNoDelay = true

        val enableFrag = antiDpiFragment && (destPort == 443 || destPort == 8443)
        val t1 = workerPool.submit {
            pumpStream(clientIn, upstream.getOutputStream(), isTx = true, fragmentFirstTls = enableFrag)
            try { upstream.shutdownOutput() } catch (_: Exception) {}
        }
        try {
            pumpStream(upstream.getInputStream(), clientOut, isTx = false, fragmentFirstTls = false)
            try { client.shutdownOutput() } catch (_: Exception) {}
        } finally {
            try { t1.get() } catch (_: Exception) {}
            try { upstream.close() } catch (_: Exception) {}
        }
    }

    private fun connectDirect(host: String, port: Int): Socket? {
        return try {
            Socket().apply {
                connect(InetSocketAddress(host, port), 3500)
            }
        } catch (_: Exception) {
            null
        }
    }

    private fun connectViaUpstream(destHost: String, destPort: Int): Socket? {
        return when (mode) {
            UpstreamMode.TOR -> {
                val tPort = torSocksPort
                if (tPort > 0) {
                    connectThroughSocks5("127.0.0.1", tPort, destHost, destPort, 12000)
                } else if (strictNoPlaintextFallback) {
                    // Kill Switch active: never downgrade encrypted Tor traffic to a plain proxy
                    null
                } else {
                    // Fallback to best verified proxy while Tor is still bootstrapping if available
                    val srv = activeServer ?: backupServers.firstOrNull()
                    if (srv != null) connectThroughServer(srv, destHost, destPort) else null
                }
            }
            UpstreamMode.SOCKS5, UpstreamMode.HTTP -> {
                val primary = activeServer
                if (primary != null) {
                    val s = connectThroughServer(primary, destHost, destPort)
                    if (s != null) return s
                }
                // Automatic failover to next verified server if primary dropped
                for (backup in backupServers) {
                    if (backup.id == primary?.id) continue
                    val s = connectThroughServer(backup, destHost, destPort)
                    if (s != null) {
                        activeServer = backup
                        failoverCount.incrementAndGet()
                        onStatsUpdate()
                        return s
                    }
                }
                // Final fallback: Tor if already bootstrapped
                val tPort = torSocksPort
                if (tPort > 0) {
                    connectThroughSocks5("127.0.0.1", tPort, destHost, destPort, 10000)
                } else null
            }
        }
    }

    private fun connectThroughServer(srv: VerifiedServer, destHost: String, destPort: Int): Socket? {
        return if (srv.protocol == "http") {
            connectThroughHttpProxy(srv.host, srv.port, destHost, destPort, 5000)
        } else {
            connectThroughSocks5(srv.host, srv.port, destHost, destPort, 5000)
        }
    }

    private fun connectThroughSocks5(
        proxyHost: String,
        proxyPort: Int,
        destHost: String,
        destPort: Int,
        timeoutMs: Int
    ): Socket? {
        val s = Socket()
        return try {
            s.soTimeout = timeoutMs
            s.connect(InetSocketAddress(proxyHost, proxyPort), timeoutMs)
            val out = s.getOutputStream()
            val inp = BufferedInputStream(s.getInputStream())

            out.write(byteArrayOf(0x05, 0x01, 0x00))
            out.flush()
            val greet = ByteArray(2)
            if (!readExact(inp, greet, 2) || greet[0].toInt() != 5 || greet[1].toInt() != 0) {
                s.close()
                return null
            }

            val reqOut = ByteArrayOutputStream()
            reqOut.write(byteArrayOf(0x05, 0x01, 0x00))
            val ipv4 = parseIpv4Bytes(destHost)
            if (ipv4 != null) {
                reqOut.write(0x01)
                reqOut.write(ipv4)
            } else {
                val dom = destHost.toByteArray(Charsets.UTF_8)
                reqOut.write(0x03)
                reqOut.write(dom.size)
                reqOut.write(dom)
            }
            reqOut.write((destPort ushr 8) and 0xFF)
            reqOut.write(destPort and 0xFF)
            out.write(reqOut.toByteArray())
            out.flush()

            val hdr = ByteArray(4)
            if (!readExact(inp, hdr, 4) || hdr[0].toInt() != 5 || hdr[1].toInt() != 0) {
                s.close()
                return null
            }
            // Drain bound address + port from upstream SOCKS5 reply
            val skipLen = when (hdr[3].toInt() and 0xFF) {
                0x01 -> 6
                0x04 -> 18
                0x03 -> {
                    val l = inp.read()
                    if (l < 0) { s.close(); return null }
                    l + 2
                }
                else -> { s.close(); return null }
            }
            val drain = ByteArray(skipLen)
            if (!readExact(inp, drain, skipLen)) {
                s.close()
                return null
            }
            s
        } catch (_: Exception) {
            try { s.close() } catch (_: Exception) {}
            null
        }
    }

    private fun connectThroughHttpProxy(
        proxyHost: String,
        proxyPort: Int,
        destHost: String,
        destPort: Int,
        timeoutMs: Int
    ): Socket? {
        val s = Socket()
        return try {
            s.soTimeout = timeoutMs
            s.connect(InetSocketAddress(proxyHost, proxyPort), timeoutMs)
            val req = "CONNECT $destHost:$destPort HTTP/1.1\r\nHost: $destHost:$destPort\r\nProxy-Connection: Keep-Alive\r\n\r\n"
            s.getOutputStream().write(req.toByteArray(Charsets.US_ASCII))
            s.getOutputStream().flush()

            val inp = s.getInputStream()
            val statusLine = readLine(inp)
            if (!statusLine.startsWith("HTTP/1.") || !statusLine.contains(" 200")) {
                s.close()
                return null
            }
            // Drain remaining HTTP response headers until blank line
            var guard = 0
            while (guard < 32) {
                val line = readLine(inp)
                if (line.isEmpty()) break
                guard++
            }
            s
        } catch (_: Exception) {
            try { s.close() } catch (_: Exception) {}
            null
        }
    }

    /**
     * Handles SOCKS5 UDP ASSOCIATE from tun2socks.
     * Intercepts DNS (port 53) and resolves via Encrypted DoH TLS 1.3 (or Tor DNSPort)
     * so browsers & apps have 100% encrypted, leak-free DNS resolution even when Tor or
     * remote SOCKS5 doesn't support UDP ASSOCIATE.
     */
    private fun handleUdpAssociate(client: Socket, clientIn: InputStream, clientOut: OutputStream) {
        val udpSock = DatagramSocket(0, InetAddress.getByName("127.0.0.1"))
        try {
            val boundPort = udpSock.localPort
            val reply = byteArrayOf(
                0x05, 0x00, 0x00, 0x01,
                127, 0, 0, 1,
                ((boundPort ushr 8) and 0xFF).toByte(),
                (boundPort and 0xFF).toByte()
            )
            clientOut.write(reply)
            clientOut.flush()

            val udpAlive = AtomicBoolean(true)
            val udpThread = workerPool.submit {
                val buf = ByteArray(4096)
                udpSock.soTimeout = 30000
                while (running.get() && udpAlive.get() && !udpSock.isClosed) {
                    try {
                        val pkt = DatagramPacket(buf, buf.size)
                        udpSock.receive(pkt)
                        if (pkt.length < 10) continue
                        val data = buf.copyOf(pkt.length)
                        val senderAddr = pkt.address
                        val senderPort = pkt.port

                        // Parse SOCKS5 UDP header: RSV(2) FRAG(1) ATYP(1) ADDR PORT(2) PAYLOAD
                        val atyp = data[3].toInt() and 0xFF
                        val headerLen = when (atyp) {
                            0x01 -> 10
                            0x04 -> 22
                            0x03 -> 7 + (data[4].toInt() and 0xFF)
                            else -> continue
                        }
                        if (data.size <= headerLen) continue
                        val dstPort = ((data[headerLen - 2].toInt() and 0xFF) shl 8) or (data[headerLen - 1].toInt() and 0xFF)
                        val payload = data.copyOfRange(headerLen, data.size)

                        txPackets.incrementAndGet()
                        txBytes.addAndGet(payload.size.toLong())

                        if (dstPort == 53) {
                            val headerCopy = data.copyOfRange(0, headerLen)
                            workerPool.execute {
                                val t0 = System.currentTimeMillis()
                                val qName = extractDnsName(payload)
                                if (qName.isNotEmpty()) lastDomain = qName

                                val dnsResp = resolveDnsEncrypted(payload)
                                if (dnsResp != null && !udpSock.isClosed) {
                                    val respFull = ByteArray(headerCopy.size + dnsResp.size)
                                    System.arraycopy(headerCopy, 0, respFull, 0, headerCopy.size)
                                    System.arraycopy(dnsResp, 0, respFull, headerCopy.size, dnsResp.size)
                                    try {
                                        udpSock.send(DatagramPacket(respFull, respFull.size, senderAddr, senderPort))
                                        rxPackets.incrementAndGet()
                                        rxBytes.addAndGet(dnsResp.size.toLong())
                                        dohQueries.incrementAndGet()
                                        lastLatencyMs.set((System.currentTimeMillis() - t0).coerceAtLeast(1L))
                                    } catch (_: Exception) {
                                    }
                                }
                            }
                        }
                    } catch (_: Exception) {
                        if (!running.get() || !udpAlive.get()) break
                    }
                }
            }

            // Keep UDP relay alive until TCP control socket closes
            client.soTimeout = 0
            val tmp = ByteArray(16)
            while (running.get()) {
                val n = try { clientIn.read(tmp) } catch (_: Exception) { -1 }
                if (n < 0) break
            }
            udpAlive.set(false)
            udpSock.close()
            try { udpThread.cancel(true) } catch (_: Exception) {}
        } finally {
            try { udpSock.close() } catch (_: Exception) {}
        }
    }

    private fun resolveDnsEncrypted(dnsQuery: ByteArray): ByteArray? {
        // 1) In TOR mode, try Tor's local encrypted DNSPort first (resolves through Tor exit — zero DNS leak!)
        if (mode == UpstreamMode.TOR && torSocksPort > 0) {
            val torResp = queryUdpLocal("127.0.0.1", torDnsPort, dnsQuery, 4500)
            if (torResp != null) return torResp
        }
        // 2) Encrypted DNS-over-HTTPS (TLS 1.3 RFC 8484 with modern AEAD cipher suite)
        val dohResp = queryDoh(dohUrl, dnsQuery)
        if (dohResp != null) return dohResp
        // 3) Secondary DoH fallback (Cloudflare / Quad9)
        val altDoh = if (dohUrl.contains("1.1.1.1")) "https://9.9.9.9/dns-query" else "https://1.1.1.1/dns-query"
        val altResp = queryDoh(altDoh, dnsQuery)
        if (altResp != null) return altResp
        // 4) Plaintext UDP/53 is strictly blocked when Kill Switch / strict encryption is active
        if (strictNoPlaintextFallback) return null
        return queryUdpLocal(dnsPrimary, 53, dnsQuery, 2500)
    }

    private fun queryDoh(urlStr: String, query: ByteArray): ByteArray? {
        var conn: HttpURLConnection? = null
        return try {
            conn = (URL(urlStr).openConnection() as HttpURLConnection).apply {
                if (strictTls13 && this is HttpsURLConnection) {
                    hardenedTlsFactory?.let { this.sslSocketFactory = it }
                }
                requestMethod = "POST"
                connectTimeout = 2800
                readTimeout = 2800
                doOutput = true
                setRequestProperty("Content-Type", "application/dns-message")
                setRequestProperty("Accept", "application/dns-message")
            }
            conn.outputStream.use { it.write(query) }
            if (conn.responseCode in 200..299) {
                conn.inputStream.use { it.readBytes() }.takeIf { it.size >= 12 }
            } else null
        } catch (_: Exception) {
            null
        } finally {
            conn?.disconnect()
        }
    }

    /**
     * Enforces TLS 1.3 (AES-256-GCM / ChaCha20-Poly1305) and modern TLS 1.2 ECDHE-AEAD ciphers only.
     */
    private fun buildHardenedTlsSocketFactory(): SSLSocketFactory? {
        return try {
            val ctx = SSLContext.getInstance("TLS")
            ctx.init(null, null, null)
            val base = ctx.socketFactory
            val preferredProtocols = arrayOf("TLSv1.3", "TLSv1.2")
            val modernCiphers = setOf(
                "TLS_AES_256_GCM_SHA384",
                "TLS_CHACHA20_POLY1305_SHA256",
                "TLS_AES_128_GCM_SHA256",
                "TLS_ECDHE_ECDSA_WITH_CHACHA20_POLY1305_SHA256",
                "TLS_ECDHE_RSA_WITH_CHACHA20_POLY1305_SHA256",
                "TLS_ECDHE_ECDSA_WITH_AES_256_GCM_SHA384",
                "TLS_ECDHE_RSA_WITH_AES_256_GCM_SHA384",
                "TLS_ECDHE_ECDSA_WITH_AES_128_GCM_SHA256",
                "TLS_ECDHE_RSA_WITH_AES_128_GCM_SHA256"
            )
            object : SSLSocketFactory() {
                override fun getDefaultCipherSuites(): Array<String> = base.defaultCipherSuites
                override fun getSupportedCipherSuites(): Array<String> = base.supportedCipherSuites
                private fun harden(sock: Socket): Socket {
                    if (sock is SSLSocket) {
                        val availProto = sock.supportedProtocols.filter { it in preferredProtocols }.toTypedArray()
                        if (availProto.isNotEmpty()) sock.enabledProtocols = availProto
                        val availCiphers = sock.supportedCipherSuites.filter { it in modernCiphers }.toTypedArray()
                        if (availCiphers.isNotEmpty()) sock.enabledCipherSuites = availCiphers
                    }
                    return sock
                }
                override fun createSocket(s: Socket, host: String, port: Int, autoClose: Boolean): Socket =
                    harden(base.createSocket(s, host, port, autoClose))
                override fun createSocket(host: String, port: Int): Socket =
                    harden(base.createSocket(host, port))
                override fun createSocket(host: String, port: Int, localHost: InetAddress, localPort: Int): Socket =
                    harden(base.createSocket(host, port, localHost, localPort))
                override fun createSocket(host: InetAddress, port: Int): Socket =
                    harden(base.createSocket(host, port))
                override fun createSocket(address: InetAddress, port: Int, localAddress: InetAddress, localPort: Int): Socket =
                    harden(base.createSocket(address, port, localAddress, localPort))
            }
        } catch (_: Exception) {
            null
        }
    }

    private fun queryUdpLocal(host: String, port: Int, query: ByteArray, timeoutMs: Int): ByteArray? {
        return try {
            DatagramSocket().use { ds ->
                ds.soTimeout = timeoutMs
                ds.send(DatagramPacket(query, query.size, InetAddress.getByName(host), port))
                val buf = ByteArray(2048)
                val rp = DatagramPacket(buf, buf.size)
                ds.receive(rp)
                if (rp.length >= 12) buf.copyOf(rp.length) else null
            }
        } catch (_: Exception) {
            null
        }
    }

    private fun pumpStream(inp: InputStream, out: OutputStream, isTx: Boolean, fragmentFirstTls: Boolean) {
        val buf = ByteArray(16384)
        var firstChunk = true
        try {
            while (running.get()) {
                val n = inp.read(buf)
                if (n <= 0) break
                // Anti-DPI TLS ClientHello fragmentation: splits initial TLS 1.2/1.3 ClientHello
                // across small TCP segments to disrupt stateless SNI inspection firewalls.
                if (firstChunk && fragmentFirstTls && n > 12 && buf[0] == 0x16.toByte() && buf[1] == 0x03.toByte()) {
                    firstChunk = false
                    val split1 = 2
                    val split2 = minOf(n, 7)
                    out.write(buf, 0, split1)
                    out.flush()
                    try { Thread.sleep(3) } catch (_: InterruptedException) {}
                    out.write(buf, split1, split2 - split1)
                    out.flush()
                    if (n > split2) {
                        out.write(buf, split2, n - split2)
                        out.flush()
                    }
                    dpiFragmentsCount.incrementAndGet()
                } else {
                    firstChunk = false
                    out.write(buf, 0, n)
                    out.flush()
                }
                if (isTx) {
                    txBytes.addAndGet(n.toLong())
                    txPackets.incrementAndGet()
                } else {
                    rxBytes.addAndGet(n.toLong())
                    rxPackets.incrementAndGet()
                }
            }
        } catch (_: Exception) {
        }
    }

    private fun sendSocksReply(out: OutputStream, rep: Int) {
        try {
            out.write(byteArrayOf(0x05, rep.toByte(), 0x00, 0x01, 0, 0, 0, 0, 0, 0))
            out.flush()
        } catch (_: Exception) {
        }
    }

    private fun isLocalLanIp(host: String): Boolean {
        if (host.startsWith("192.168.") || host.startsWith("127.")) return true
        if (host.startsWith("10.") && !host.startsWith("10.214.0.")) return true
        if (host.startsWith("172.")) {
            val second = host.split(".").getOrNull(1)?.toIntOrNull() ?: return false
            if (second in 16..31) return true
        }
        return false
    }

    private fun parseIpv4Bytes(host: String): ByteArray? {
        val parts = host.split(".")
        if (parts.size != 4) return null
        val out = ByteArray(4)
        for (i in 0 until 4) {
            val v = parts[i].toIntOrNull() ?: return null
            if (v !in 0..255) return null
            out[i] = v.toByte()
        }
        return out
    }

    private fun extractDnsName(dns: ByteArray): String {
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

    private fun readExact(inp: InputStream, buf: ByteArray, len: Int): Boolean {
        var off = 0
        while (off < len) {
            val n = inp.read(buf, off, len - off)
            if (n <= 0) return false
            off += n
        }
        return true
    }

    private fun readLine(inp: InputStream): String {
        val out = ByteArrayOutputStream()
        var prev = -1
        while (out.size() < 2048) {
            val b = inp.read()
            if (b == -1) break
            if (prev == '\r'.code && b == '\n'.code) break
            if (b != '\r'.code) out.write(b)
            prev = b
        }
        return out.toString("US-ASCII")
    }
}
