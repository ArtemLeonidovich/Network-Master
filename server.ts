import crypto from 'crypto';
import express from 'express';
import fs from 'fs';
import net from 'net';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import { APP_NAME, APP_VERSION, UPDATE_CHECK_ENDPOINT } from './src/constants';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const ALLOWED_DOWNLOAD_PREFIX =
  'https://github.com/ArtemLeonidovich/Network-Master/releases/download/';
const ALLOWED_RELEASE_REDIRECT_HOSTS = new Set([
  'github.com',
  'objects.githubusercontent.com',
  'release-assets.githubusercontent.com',
  'github-releases.githubusercontent.com',
]);
const SAFE_SEMVER_RE = /^\d+\.\d+\.\d+$/;
const MAX_EXE_DOWNLOAD_BYTES = 32 * 1024 * 1024;
const MAX_APK_DOWNLOAD_BYTES = 80 * 1024 * 1024;
const MAX_CONCURRENT_SPEEDTESTS = 8;
const MAX_RATE_KEYS = 2000;

interface GitHubAsset {
  name?: string;
  browser_download_url?: string;
  size?: number;
}

interface GitHubRelease {
  tag_name?: string;
  assets?: GitHubAsset[];
}

function isValidPeBuffer(buf: Buffer): boolean {
  if (buf.length < 4096 || buf[0] !== 0x4d || buf[1] !== 0x5a) return false;
  const peOffset = buf.readUInt32LE(0x3c);
  if (peOffset < 0x40 || peOffset + 4 > buf.length) return false;
  return (
    buf[peOffset] === 0x50 &&
    buf[peOffset + 1] === 0x45 &&
    buf[peOffset + 2] === 0x00 &&
    buf[peOffset + 3] === 0x00
  );
}

function isValidZipApkBuffer(buf: Buffer): boolean {
  return buf.length >= 4096 && buf[0] === 0x50 && buf[1] === 0x4b && buf[2] === 0x03 && buf[3] === 0x04;
}

function buildSafeExeFilename(version: string): string {
  const cleanApp = APP_NAME.replace(/\s+/g, '');
  const safeVer = SAFE_SEMVER_RE.test(version) ? version : APP_VERSION;
  return `${cleanApp} v${safeVer}.exe`;
}

function buildSafeApkFilename(version: string): string {
  const cleanApp = APP_NAME.replace(/\s+/g, '');
  const safeVer = SAFE_SEMVER_RE.test(version) ? version : APP_VERSION;
  return `${cleanApp}-v${safeVer}-android.apk`;
}

interface CachedUpdateMeta {
  fetchedAt: number;
  status: number;
  payload: Record<string, unknown>;
}

let cachedUpdateMeta: CachedUpdateMeta | null = null;
const UPDATE_CACHE_TTL_MS = 60_000;

async function createServer() {
  const app = express();
  app.disable('x-powered-by');
  const port = Number(process.env.PORT) || 3000;

  interface IspCacheEntry {
    fetchedAt: number;
    isp: string;
    org: string;
    country: string;
    city: string;
  }

  interface VpnGateServer {
    host: string;
    ip: string;
    country: string;
    countryCode: string;
    pingMs: number;
    speedMbps: number;
    sessions: number;
    score: number;
    operator: string;
    ovpnBase64: string;
    ovpnProto: 'tcp' | 'udp';
    ovpnPort: number;
    verified: boolean;
    verifiedPort: number;
    verifiedLatencyMs: number;
    supportsSstp: boolean;
  }

  // Safe global response headers (intentionally omit X-Frame-Options for iframe preview compatibility)
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    if (req.path.startsWith('/api/')) {
      res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    }
    next();
  });

  // Memory-bounded sliding-window per-IP rate limiter for /api/* routes (DoS & flood protection)
  interface RateBucket {
    windowStart: number;
    count: number;
  }
  const rateBuckets = new Map<string, RateBucket>();
  function createRateLimiter(bucketName: string, windowMs: number, maxRequests: number) {
    return (req: express.Request, res: express.Response, next: express.NextFunction) => {
      const now = Date.now();
      const clientKey = `${bucketName}:${extractClientIp(req) || 'local'}`;
      if (rateBuckets.size >= MAX_RATE_KEYS) {
        for (const [k, v] of rateBuckets) {
          if (now - v.windowStart > 120_000) rateBuckets.delete(k);
        }
        if (rateBuckets.size >= MAX_RATE_KEYS) rateBuckets.clear();
      }
      const existing = rateBuckets.get(clientKey);
      if (!existing || now - existing.windowStart >= windowMs) {
        rateBuckets.set(clientKey, { windowStart: now, count: 1 });
        next();
        return;
      }
      if (existing.count >= maxRequests) {
        res.setHeader('Retry-After', String(Math.ceil((windowMs - (now - existing.windowStart)) / 1000)));
        res.status(429).json({ error: 'Too many requests. Please wait a moment and try again.' });
        return;
      }
      existing.count += 1;
      next();
    };
  }

  app.use('/api/vpn/', createRateLimiter('vpn', 60_000, 30));
  app.use('/api/speedtest/', createRateLimiter('speed', 60_000, 90));
  app.use('/api/download-exe', createRateLimiter('dl', 60_000, 12));
  app.use('/api/download-apk', createRateLimiter('dl-apk', 60_000, 12));
  app.use('/api/my-ip', createRateLimiter('ip', 60_000, 45));
  app.use('/api/check-update', createRateLimiter('upd', 60_000, 30));

  const ispCache = new Map<string, IspCacheEntry>();
  const ISP_CACHE_TTL_MS = 10 * 60_000;
  interface VpnGateCache {
    fetchedAt: number;
    totalAvailable: number;
    testedCount: number;
    servers: VpnGateServer[];
  }
  let vpnGateCache: VpnGateCache | null = null;
  let vpnGateInFlight: Promise<VpnGateCache> | null = null;
  let updateMetaInFlight: Promise<CachedUpdateMeta> | null = null;
  let activeSpeedtests = 0;
  const VPNGATE_CACHE_TTL_MS = 5 * 60_000;
  const VPNGATE_REFRESH_COOLDOWN_MS = 15_000;
  const SAFE_IPV4_RE = /^(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)$/;
  const DANGEROUS_OVPN_DIRECTIVE_RE =
    /^\s*(?:script-security|up|down|ipchange|route-up|route-pre-down|client-connect|client-disconnect|learn-address|tls-verify|tls-crypt-v2-verify|auth-user-pass-verify|plugin|management|management-client|setenv|setenv-safe|http-proxy-option|crl-verify|config|cd|chroot|writepid|log|log-append|status|askpass)\b/i;

  function sanitizeOvpnConfig(raw: string): string {
    const cleaned = raw
      .replace(/\0/g, '')
      .split(/\r?\n/)
      .filter((line) => !DANGEROUS_OVPN_DIRECTIVE_RE.test(line));
    return cleaned.join('\n');
  }

  function extractOvpnEndpoint(ovpnBase64: string): { proto: 'tcp' | 'udp'; port: number } {
    if (!ovpnBase64) return { proto: 'tcp', port: 443 };
    try {
      const text = Buffer.from(ovpnBase64, 'base64').toString('utf8');
      let proto: 'tcp' | 'udp' = 'tcp';
      let port = 443;
      const lines = text.split(/\r?\n/);
      for (const rawLine of lines) {
        const line = rawLine.trim();
        if (!line || line.startsWith('#') || line.startsWith(';')) continue;
        const pm = /^proto\s+(tcp|udp)/i.exec(line);
        if (pm) {
          proto = pm[1].toLowerCase() === 'udp' ? 'udp' : 'tcp';
          continue;
        }
        const rm = /^remote\s+\S+\s+(\d{1,5})\b/i.exec(line);
        if (rm) {
          const parsed = parseInt(rm[1], 10);
          if (Number.isFinite(parsed) && parsed >= 1 && parsed <= 65535) {
            port = parsed;
          }
        }
      }
      return { proto, port };
    } catch {
      return { proto: 'tcp', port: 443 };
    }
  }

  function probeTcpEndpoint(
    ip: string,
    port: number,
    timeoutMs = 1500
  ): Promise<{ ok: boolean; latencyMs: number }> {
    return new Promise((resolve) => {
      if (!SAFE_IPV4_RE.test(ip) || isPrivateIp(ip) || port < 1 || port > 65535) {
        resolve({ ok: false, latencyMs: 0 });
        return;
      }
      const started = Date.now();
      let settled = false;
      const socket = net.createConnection({ host: ip, port });
      const finish = (ok: boolean) => {
        if (settled) return;
        settled = true;
        const latencyMs = ok ? Math.max(1, Date.now() - started) : 0;
        try {
          socket.destroy();
        } catch {
          // ignore
        }
        resolve({ ok, latencyMs });
      };
      socket.setTimeout(timeoutMs);
      socket.once('connect', () => finish(true));
      socket.once('timeout', () => finish(false));
      socket.once('error', () => finish(false));
    });
  }

  async function verifyVpnGateServer(srv: VpnGateServer): Promise<VpnGateServer | null> {
    const portsToTry: number[] = [];
    if (srv.ovpnProto === 'tcp' && srv.ovpnPort > 0) {
      portsToTry.push(srv.ovpnPort);
    }
    if (!portsToTry.includes(443)) {
      portsToTry.push(443);
    }
    if (srv.ovpnProto === 'udp' && !portsToTry.includes(995)) {
      portsToTry.push(995);
    }

    let verifiedPort = 0;
    let verifiedLatencyMs = 0;
    let supportsSstp = false;

    for (const p of portsToTry) {
      const res = await probeTcpEndpoint(srv.ip, p, 1450);
      if (res.ok) {
        verifiedPort = p;
        verifiedLatencyMs = res.latencyMs;
        if (p === 443) supportsSstp = true;
        break;
      }
    }

    if (verifiedPort === 0) return null;

    if (!supportsSstp) {
      const sstpProbe = await probeTcpEndpoint(srv.ip, 443, 900);
      if (sstpProbe.ok) {
        supportsSstp = true;
      }
    }

    return {
      ...srv,
      verified: true,
      verifiedPort,
      verifiedLatencyMs,
      pingMs: verifiedLatencyMs,
      supportsSstp,
    };
  }

  function extractClientIp(req: express.Request): string {
    const fwd = req.headers['x-forwarded-for'];
    const raw =
      typeof fwd === 'string'
        ? fwd.split(',')[0].trim()
        : Array.isArray(fwd) && fwd.length > 0
          ? String(fwd[0]).split(',')[0].trim()
          : req.socket.remoteAddress || '';
    const cleaned = raw.replace(/^::ffff:/i, '').trim();
    if (net.isIPv4(cleaned) || net.isIPv6(cleaned)) {
      return cleaned;
    }
    return '';
  }

  function isPrivateIp(ip: string): boolean {
    if (!ip) return true;
    const normalized = ip.trim().toLowerCase().replace(/^::ffff:/i, '');
    if (net.isIPv4(normalized)) {
      const octets = normalized.split('.').map((n) => parseInt(n, 10));
      if (octets.length !== 4 || octets.some((n) => !Number.isFinite(n) || n < 0 || n > 255)) return true;
      const [a, b] = octets;
      if (a === 0 || a === 10 || a === 127) return true;
      if (a === 100 && b >= 64 && b <= 127) return true;
      if (a === 169 && b === 254) return true;
      if (a === 172 && b >= 16 && b <= 31) return true;
      if (a === 192 && b === 168) return true;
      if (a === 198 && (b === 18 || b === 19)) return true;
      if (a >= 224) return true;
      return false;
    }
    if (net.isIPv6(normalized)) {
      if (normalized === '::' || normalized === '::1') return true;
      if (/^(?:fc|fd|fe[89ab]|ff)/i.test(normalized)) return true;
      if (/^0{0,4}:0{0,4}:0{0,4}:0{0,4}:0{0,4}:0{0,4}:0{0,4}:0{0,3}[01]$/.test(normalized)) return true;
      return false;
    }
    return true;
  }

  async function lookupIsp(ip: string): Promise<IspCacheEntry> {
    const empty: IspCacheEntry = { fetchedAt: Date.now(), isp: '', org: '', country: '', city: '' };
    if (!ip || isPrivateIp(ip)) return empty;
    if (!net.isIPv4(ip) && !net.isIPv6(ip)) return empty;

    const cached = ispCache.get(ip);
    if (cached && Date.now() - cached.fetchedAt < ISP_CACHE_TTL_MS) return cached;

    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 4000);
      const r = await fetch(`https://ipwho.is/${encodeURIComponent(ip)}`, {
        signal: ctrl.signal,
        headers: { 'User-Agent': `${APP_NAME}/${APP_VERSION}` },
      });
      clearTimeout(timer);
      if (!r.ok) return empty;
      const data = (await r.json()) as {
        success?: boolean;
        country?: string;
        city?: string;
        connection?: { isp?: string; org?: string };
      };
      if (!data.success) return empty;
      const entry: IspCacheEntry = {
        fetchedAt: Date.now(),
        isp: String(data.connection?.isp || data.connection?.org || '').slice(0, 96),
        org: String(data.connection?.org || '').slice(0, 96),
        country: String(data.country || '').slice(0, 64),
        city: String(data.city || '').slice(0, 64),
      };
      if (ispCache.size > 200) ispCache.clear();
      ispCache.set(ip, entry);
      return entry;
    } catch {
      return empty;
    }
  }

  async function loadVpnGateServers(force = false) {
    const now = Date.now();
    if (vpnGateCache) {
      const age = now - vpnGateCache.fetchedAt;
      if (!force && age < VPNGATE_CACHE_TTL_MS) return vpnGateCache;
      if (force && age < VPNGATE_REFRESH_COOLDOWN_MS) return vpnGateCache;
    }
    if (vpnGateInFlight) return vpnGateInFlight;
    vpnGateInFlight = (async () => {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 16000);
      let resp: Response;
      try {
        resp = await fetch('https://www.vpngate.net/api/iphone/', {
          signal: ctrl.signal,
          headers: { 'User-Agent': `${APP_NAME}/${APP_VERSION}` },
        });
      } finally {
        clearTimeout(timer);
      }
      if (!resp.ok) {
        throw new Error(`VPNGate HTTP ${resp.status}`);
      }
    const text = await resp.text();
    const lines = text.split(/\r?\n/);
    const all: VpnGateServer[] = [];
    const seenIp = new Set<string>();
    for (const line of lines) {
      if (!line || line.startsWith('*') || line.startsWith('#')) continue;
      const parts = line.split(',');
      if (parts.length < 15) continue;
      const ip = (parts[1] || '').trim();
      if (!SAFE_IPV4_RE.test(ip) || isPrivateIp(ip) || seenIp.has(ip)) continue;
      const cc = (parts[6] || '').trim().toUpperCase().replace(/[^A-Z]/g, '').slice(0, 2);
      if (!cc) continue;
      const ovpnBase64 = (parts[14] || '').trim();
      if (!ovpnBase64) continue;
      seenIp.add(ip);
      const score = parseInt(parts[2] || '0', 10) || 0;
      const pingRaw = parseInt(parts[3] || '0', 10);
      const speedBps = parseInt(parts[4] || '0', 10) || 0;
      const sessions = parseInt(parts[7] || '0', 10) || 0;
      const ep = extractOvpnEndpoint(ovpnBase64);
      all.push({
        host: String(parts[0] || '').trim().slice(0, 64),
        ip,
        country: String(parts[5] || cc).trim().slice(0, 48),
        countryCode: cc,
        pingMs: Number.isFinite(pingRaw) && pingRaw > 0 ? pingRaw : 0,
        speedMbps: Number((speedBps / 1_000_000).toFixed(1)),
        sessions,
        score,
        operator: String(parts[12] || '').trim().slice(0, 64),
        ovpnBase64,
        ovpnProto: ep.proto,
        ovpnPort: ep.port,
        verified: false,
        verifiedPort: 0,
        verifiedLatencyMs: 0,
        supportsSstp: false,
      });
    }

    // Prioritize high-score TCP servers across diverse countries for live TCP probing
    all.sort((a, b) => {
      const tcpDiff = (b.ovpnProto === 'tcp' ? 1 : 0) - (a.ovpnProto === 'tcp' ? 1 : 0);
      if (tcpDiff !== 0) return tcpDiff;
      return b.score - a.score;
    });

    const candidates: VpnGateServer[] = [];
    const seenCountry = new Map<string, number>();
    for (const srv of all) {
      const cnt = seenCountry.get(srv.countryCode) || 0;
      if (cnt < 8) {
        candidates.push(srv);
        seenCountry.set(srv.countryCode, cnt + 1);
      }
      if (candidates.length >= 48) break;
    }
    if (candidates.length < 36) {
      const picked = new Set(candidates.map((s) => s.ip));
      for (const srv of all) {
        if (picked.has(srv.ip)) continue;
        candidates.push(srv);
        if (candidates.length >= 48) break;
      }
    }

    // Live TCP reachability verification in parallel batches (concurrency 16)
    const verified: VpnGateServer[] = [];
    const batchSize = 16;
    let testedCount = 0;
    for (let i = 0; i < candidates.length && verified.length < 28; i += batchSize) {
      const batch = candidates.slice(i, i + batchSize);
      testedCount += batch.length;
      const results = await Promise.all(batch.map((c) => verifyVpnGateServer(c)));
      for (const item of results) {
        if (item) verified.push(item);
      }
    }

    // Sort verified live servers by measured latency (fastest & SSTP-ready first)
    verified.sort((a, b) => {
      if (a.verifiedLatencyMs !== b.verifiedLatencyMs) {
        return a.verifiedLatencyMs - b.verifiedLatencyMs;
      }
      return b.score - a.score;
    });

      vpnGateCache = {
        fetchedAt: Date.now(),
        totalAvailable: all.length,
        testedCount,
        servers: verified.slice(0, 28),
      };
      return vpnGateCache;
    })();
    try {
      return await vpnGateInFlight;
    } finally {
      vpnGateInFlight = null;
    }
  }

  // Same-origin observed client exit IP + real ISP lookup endpoint
  app.get('/api/my-ip', async (req, res) => {
    const cleaned = extractClientIp(req);
    const isPrivate = isPrivateIp(cleaned);
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    const info = await lookupIsp(cleaned);
    res.status(200).json({
      ip: cleaned || 'unknown',
      isLocal: isPrivate,
      isp: info.isp,
      org: info.org,
      country: info.country,
      city: info.city,
    });
  });

  // Real free public VPN servers from VPNGate — ONLY 100% live TCP-verified reachable servers
  app.get('/api/vpn/servers', async (req, res) => {
    const force = req.query.refresh === '1';
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    try {
      const data = await loadVpnGateServers(force);
      res.status(200).json({
        source: 'VPNGate (University of Tsukuba · Live TCP Verified)',
        fetchedAt: data.fetchedAt,
        totalAvailable: data.totalAvailable,
        testedCount: data.testedCount,
        verifiedCount: data.servers.length,
        servers: data.servers.map((s) => ({
          host: s.host,
          ip: s.ip,
          country: s.country,
          countryCode: s.countryCode,
          pingMs: s.verifiedLatencyMs || s.pingMs,
          speedMbps: s.speedMbps,
          sessions: s.sessions,
          score: s.score,
          operator: s.operator,
          hasOvpn: Boolean(s.ovpnBase64),
          ovpnProto: s.ovpnProto,
          ovpnPort: s.ovpnPort,
          verified: s.verified,
          verifiedPort: s.verifiedPort,
          verifiedLatencyMs: s.verifiedLatencyMs,
          supportsSstp: s.supportsSstp,
        })),
      });
    } catch {
      res.status(502).json({
        error: 'Unable to fetch and verify public VPN servers right now.',
        servers: [],
      });
    }
  });

  // Live re-probe for a single server already in our verified VPNGate cache (zero SSRF)
  app.get('/api/vpn/servers/:ip/probe', async (req, res) => {
    const ip = String(req.params.ip || '').trim();
    if (!SAFE_IPV4_RE.test(ip) || isPrivateIp(ip)) {
      res.status(400).json({ ok: false, error: 'Invalid IP' });
      return;
    }
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    try {
      const data = await loadVpnGateServers(false);
      const srv = data.servers.find((s) => s.ip === ip);
      if (!srv) {
        res.status(404).json({ ok: false, error: 'Server not in verified list' });
        return;
      }
      const probe = await probeTcpEndpoint(srv.ip, srv.verifiedPort || srv.ovpnPort || 443, 1800);
      res.status(200).json({
        ok: probe.ok,
        ip: srv.ip,
        port: srv.verifiedPort || srv.ovpnPort || 443,
        latencyMs: probe.latencyMs,
        supportsSstp: srv.supportsSstp,
      });
    } catch {
      res.status(502).json({ ok: false, error: 'Probe failed' });
    }
  });

  // Download decoded .ovpn configuration strictly from our in-memory VPNGate cache (sanitized against script-exec directives)
  app.get('/api/vpn/servers/:ip/ovpn', async (req, res) => {
    const ip = String(req.params.ip || '').trim();
    if (!SAFE_IPV4_RE.test(ip) || isPrivateIp(ip)) {
      res.status(400).send('Invalid server IP');
      return;
    }
    try {
      const data = await loadVpnGateServers(false);
      const srv = data.servers.find((s) => s.ip === ip);
      if (!srv || !srv.ovpnBase64) {
        res.status(404).send('Server config not found');
        return;
      }
      const decoded = sanitizeOvpnConfig(Buffer.from(srv.ovpnBase64, 'base64').toString('utf8'));
      const safeFile = `vpngate_${srv.countryCode}_${ip.replace(/\./g, '_')}.ovpn`;
      res.setHeader('Content-Type', 'application/x-openvpn-profile; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${safeFile}"`);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'no-store');
      res.status(200).send(decoded);
    } catch {
      res.status(502).send('Unable to retrieve OpenVPN profile');
    }
  });

  // Real caller connection & anonymity audit (inspects actual incoming request only — zero outbound SSRF)
  app.get('/api/vpn/audit', (req, res) => {
    const ip = extractClientIp(req) || 'unknown';
    const isLocal = isPrivateIp(ip);
    const isIpv6 = ip.includes(':');
    const proxyHeaderCandidates = [
      'via',
      'forwarded',
      'x-forwarded-for',
      'x-real-ip',
      'cf-connecting-ip',
      'true-client-ip',
      'client-ip',
      'proxy-connection',
    ];
    const proxyHeaders = proxyHeaderCandidates.filter((h) => Boolean(req.headers[h]));
    const protoHeader = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
    const isHttps = req.secure || protoHeader === 'https';
    const dnt = req.headers['dnt'] === '1';
    const secGpc = req.headers['sec-gpc'] === '1';
    const acceptLanguage = String(req.headers['accept-language'] || '').slice(0, 64);

    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.status(200).json({
      ip,
      isLocal,
      isIpv6,
      isHttps,
      proxyHeaders,
      dnt,
      secGpc,
      acceptLanguage,
      timestamp: Date.now(),
    });
  });

  // Real-time host network interface packet & byte telemetry for the Wi-Fi Hotspot Packet Monitor (read-only /proc/net/dev)
  const hotspotTrafficLimiter = createRateLimiter('hotspot-traffic', 60_000, 120);
  app.get('/api/hotspot-traffic', hotspotTrafficLimiter, (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    try {
      const interfaces: Array<{
        name: string;
        rxBytes: number;
        rxPackets: number;
        rxDrops: number;
        txBytes: number;
        txPackets: number;
        txDrops: number;
        ipv4: string;
      }> = [];

      const osNics = os.networkInterfaces();
      const ipv4Map = new Map<string, string>();
      for (const [ifName, addrs] of Object.entries(osNics)) {
        if (!addrs) continue;
        const v4 = addrs.find((a) => a.family === 'IPv4' && !a.internal);
        if (v4) ipv4Map.set(ifName, v4.address);
      }

      if (fs.existsSync('/proc/net/dev')) {
        const raw = fs.readFileSync('/proc/net/dev', 'utf8');
        const lines = raw.split('\n').slice(2);
        for (const line of lines) {
          const idx = line.indexOf(':');
          if (idx < 0) continue;
          const name = line.slice(0, idx).trim();
          if (!name || name === 'lo') continue;
          const cols = line
            .slice(idx + 1)
            .trim()
            .split(/\s+/)
            .map((v) => Number(v) || 0);
          if (cols.length >= 12) {
            interfaces.push({
              name,
              rxBytes: cols[0],
              rxPackets: cols[1],
              rxDrops: (cols[2] || 0) + (cols[3] || 0),
              txBytes: cols[8],
              txPackets: cols[9],
              txDrops: (cols[10] || 0) + (cols[11] || 0),
              ipv4: ipv4Map.get(name) || '',
            });
          }
        }
      }

      // Pick primary active wireless/hotspot or primary non-loopback NIC
      const primary =
        interfaces.find((x) => /^(wl|ap|wlan|uap)/i.test(x.name)) ||
        interfaces.find((x) => x.txPackets > 0 || x.rxPackets > 0) ||
        interfaces[0] ||
        null;

      const totalRxPackets = interfaces.reduce((s, x) => s + x.rxPackets, 0);
      const totalTxPackets = interfaces.reduce((s, x) => s + x.txPackets, 0);
      const totalRxBytes = interfaces.reduce((s, x) => s + x.rxBytes, 0);
      const totalTxBytes = interfaces.reduce((s, x) => s + x.txBytes, 0);
      const totalDrops = interfaces.reduce((s, x) => s + x.rxDrops + x.txDrops, 0);

      res.status(200).json({
        ok: true,
        timestamp: Date.now(),
        adapter: primary ? primary.name : 'net0',
        ipv4: primary ? primary.ipv4 : '',
        rxPackets: primary ? primary.rxPackets : totalRxPackets,
        txPackets: primary ? primary.txPackets : totalTxPackets,
        rxBytes: primary ? primary.rxBytes : totalRxBytes,
        txBytes: primary ? primary.txBytes : totalTxBytes,
        drops: primary ? primary.rxDrops + primary.txDrops : totalDrops,
        interfacesCount: interfaces.length,
      });
    } catch {
      res.status(500).json({ ok: false, error: 'Unable to read interface packet statistics' });
    }
  });

  // Pre-allocated incompressible payload chunk for accurate HTTP download speed testing
  const SPEEDTEST_CHUNK = crypto.randomBytes(64 * 1024);
  const SPEEDTEST_MIN_BYTES = 16 * 1024;
  const SPEEDTEST_MAX_BYTES = 16 * 1024 * 1024;

  app.get('/api/speedtest/ping', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.status(200).json({ ts: Date.now() });
  });

  app.get('/api/speedtest/download', (req, res) => {
    if (activeSpeedtests >= MAX_CONCURRENT_SPEEDTESTS) {
      res.status(429).json({ error: 'Too many concurrent speed tests. Please retry shortly.' });
      return;
    }
    activeSpeedtests++;
    let released = false;
    const release = () => {
      if (!released) {
        released = true;
        activeSpeedtests = Math.max(0, activeSpeedtests - 1);
      }
    };

    const raw = typeof req.query.bytes === 'string' ? parseInt(req.query.bytes, 10) : 4 * 1024 * 1024;
    const targetBytes = Number.isFinite(raw)
      ? Math.max(SPEEDTEST_MIN_BYTES, Math.min(SPEEDTEST_MAX_BYTES, raw))
      : 4 * 1024 * 1024;
    res.setHeader('Content-Type', 'application/octet-stream');
    res.setHeader('Content-Length', String(targetBytes));
    res.setHeader('Cache-Control', 'no-store, no-transform');
    res.setHeader('X-Content-Type-Options', 'nosniff');

    let remaining = targetBytes;
    let closed = false;
    req.on('close', () => {
      closed = true;
      release();
    });
    res.on('finish', release);

    const pump = () => {
      while (remaining > 0 && !closed) {
        const size = Math.min(remaining, SPEEDTEST_CHUNK.length);
        const slice =
          size === SPEEDTEST_CHUNK.length ? SPEEDTEST_CHUNK : SPEEDTEST_CHUNK.subarray(0, size);
        remaining -= size;
        if (!res.write(slice)) {
          res.once('drain', pump);
          return;
        }
      }
      if (!closed) res.end();
    };
    pump();
  });

  app.post('/api/speedtest/upload', (req, res) => {
    if (activeSpeedtests >= MAX_CONCURRENT_SPEEDTESTS) {
      res.status(429).json({ error: 'Too many concurrent speed tests. Please retry shortly.' });
      return;
    }
    activeSpeedtests++;
    let released = false;
    const release = () => {
      if (!released) {
        released = true;
        activeSpeedtests = Math.max(0, activeSpeedtests - 1);
      }
    };

    const startedAt = Date.now();
    let received = 0;
    let exceeded = false;

    req.on('data', (chunk: Buffer) => {
      received += chunk.length;
      if (received > SPEEDTEST_MAX_BYTES && !exceeded) {
        exceeded = true;
        req.destroy();
        release();
        if (!res.headersSent) {
          res.setHeader('Cache-Control', 'no-store');
          res.status(413).json({ error: 'Payload exceeds speed test limit.' });
        }
      }
    });

    req.on('end', () => {
      release();
      if (exceeded || res.headersSent) return;
      const elapsedMs = Math.max(1, Date.now() - startedAt);
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.status(200).json({ bytes: received, serverMs: elapsedMs });
    });

    req.on('close', release);
    req.on('error', () => {
      release();
      if (!res.headersSent) {
        res.status(400).json({ error: 'Upload stream interrupted.' });
      }
    });
  });

  async function fetchWithTimeout(url: string, init: RequestInit, timeoutMs: number): Promise<Response> {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      return await fetch(url, { ...init, signal: ctrl.signal });
    } finally {
      clearTimeout(timer);
    }
  }

  async function fetchAllowlistedReleaseFile(initialUrl: string): Promise<Response> {
    let currentUrl = initialUrl;
    for (let hop = 0; hop < 4; hop++) {
      const parsed = new URL(currentUrl);
      if (parsed.protocol !== 'https:' || !ALLOWED_RELEASE_REDIRECT_HOSTS.has(parsed.hostname.toLowerCase())) {
        throw new Error('Disallowed release download host');
      }
      const r = await fetchWithTimeout(
        currentUrl,
        {
          headers: { 'User-Agent': `NetworkMaster/${APP_VERSION}` },
          redirect: 'manual',
        },
        30_000
      );
      if (r.status >= 300 && r.status < 400) {
        const loc = r.headers.get('location');
        if (!loc) throw new Error('Empty redirect location');
        currentUrl = new URL(loc, currentUrl).toString();
        continue;
      }
      return r;
    }
    throw new Error('Too many release redirects');
  }

  // Same-origin cached update check proxy with single-flight deduplication and strict timeout
  app.get('/api/check-update', async (_req, res) => {
    try {
      const now = Date.now();
      if (cachedUpdateMeta && now - cachedUpdateMeta.fetchedAt < UPDATE_CACHE_TTL_MS) {
        res.setHeader('Cache-Control', 'no-store');
        res.status(cachedUpdateMeta.status).json(cachedUpdateMeta.payload);
        return;
      }

      if (!updateMetaInFlight) {
        updateMetaInFlight = (async (): Promise<CachedUpdateMeta> => {
          const metaRes = await fetchWithTimeout(
            UPDATE_CHECK_ENDPOINT,
            {
              headers: {
                Accept: 'application/vnd.github+json',
                'User-Agent': `NetworkMaster/${APP_VERSION}`,
              },
            },
            10_000
          );

          if (metaRes.status === 404) {
            return { fetchedAt: Date.now(), status: 200, payload: { status: 'no-releases', assets: [] } };
          }
          if (!metaRes.ok) {
            return {
              fetchedAt: Date.now(),
              status: 502,
              payload: {
                status: 'error',
                code: metaRes.status,
                error: 'Update service returned HTTP ' + metaRes.status,
              },
            };
          }

          const release = (await metaRes.json()) as GitHubRelease & {
            name?: string;
            body?: string;
            published_at?: string;
          };
          const payload = {
            status: 'ok',
            tag_name: release.tag_name || '',
            name: release.name || '',
            body: release.body || '',
            published_at: release.published_at || '',
            assets: (release.assets || []).map((a) => ({
              name: a.name || '',
              size: a.size || 0,
              browser_download_url: a.browser_download_url || '',
            })),
          };
          return { fetchedAt: Date.now(), status: 200, payload };
        })();
      }

      let meta: CachedUpdateMeta;
      try {
        meta = await updateMetaInFlight;
      } finally {
        updateMetaInFlight = null;
      }
      if (meta.status === 200) cachedUpdateMeta = meta;
      res.setHeader('Cache-Control', 'no-store');
      res.status(meta.status).json(meta.payload);
    } catch {
      res.setHeader('Cache-Control', 'no-store');
      res.status(502).json({ status: 'error', error: 'Update check proxy error.' });
    }
  });

  // Same-origin download proxy with strict HTTPS host allowlist, timeout, size cap & PE integrity check
  app.get('/api/download-exe', async (req, res) => {
    try {
      const requestedRaw =
        typeof req.query.version === 'string' ? req.query.version.trim().replace(/^v/i, '') : '';
      const targetVersion = SAFE_SEMVER_RE.test(requestedRaw) ? requestedRaw : APP_VERSION;
      const downloadName = buildSafeExeFilename(targetVersion);

      if (req.method === 'HEAD') {
        const encoded = encodeURIComponent(downloadName);
        res.setHeader('Content-Type', 'application/octet-stream');
        res.setHeader(
          'Content-Disposition',
          `attachment; filename="${downloadName}"; filename*=UTF-8''${encoded}`
        );
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('Accept-Ranges', 'none');
        res.status(200).end();
        return;
      }

      const metaRes = await fetchWithTimeout(
        UPDATE_CHECK_ENDPOINT,
        {
          headers: {
            Accept: 'application/vnd.github+json',
            'User-Agent': `NetworkMaster/${APP_VERSION}`,
          },
        },
        10_000
      );

      if (!metaRes.ok) {
        res.status(metaRes.status === 404 ? 404 : 502).json({
          error: 'No published EXE release found.',
        });
        return;
      }

      const release = (await metaRes.json()) as GitHubRelease;
      const actualReleaseVersion = (release.tag_name || '').trim().replace(/^v/i, '');
      const effectiveDownloadName = SAFE_SEMVER_RE.test(actualReleaseVersion)
        ? buildSafeExeFilename(actualReleaseVersion)
        : downloadName;
      const exeAsset = (release.assets || []).find(
        (a) => typeof a.name === 'string' && a.name.toLowerCase().endsWith('.exe')
      );

      if (
        !exeAsset ||
        typeof exeAsset.browser_download_url !== 'string' ||
        !exeAsset.browser_download_url.startsWith(ALLOWED_DOWNLOAD_PREFIX)
      ) {
        res.status(404).json({ error: 'EXE asset is not available in the latest release.' });
        return;
      }

      if (typeof exeAsset.size === 'number' && exeAsset.size > MAX_EXE_DOWNLOAD_BYTES) {
        res.status(502).json({ error: 'Release asset exceeds maximum allowed size.' });
        return;
      }

      const fileRes = await fetchAllowlistedReleaseFile(exeAsset.browser_download_url);
      if (!fileRes.ok || !fileRes.body) {
        res.status(502).json({ error: 'Failed to retrieve release executable.' });
        return;
      }

      const reader = fileRes.body.getReader();
      const chunks: Uint8Array[] = [];
      let totalBytes = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          totalBytes += value.byteLength;
          if (totalBytes > MAX_EXE_DOWNLOAD_BYTES) {
            try {
              await reader.cancel();
            } catch {
              // ignore
            }
            res.status(502).json({ error: 'Release asset exceeds maximum allowed size.' });
            return;
          }
          chunks.push(value);
        }
      }

      const buf = Buffer.concat(chunks, totalBytes);
      if (
        !isValidPeBuffer(buf) ||
        (typeof exeAsset.size === 'number' && exeAsset.size > 0 && buf.length !== exeAsset.size)
      ) {
        res.status(502).json({ error: 'Release asset failed integrity verification.' });
        return;
      }

      const encodedName = encodeURIComponent(effectiveDownloadName);
      res.setHeader('Content-Type', 'application/octet-stream');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="${effectiveDownloadName}"; filename*=UTF-8''${encodedName}`
      );
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Accept-Ranges', 'none');
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('Content-Length', String(buf.length));
      res.setHeader('X-Content-SHA256', crypto.createHash('sha256').update(buf).digest('hex'));
      if (actualReleaseVersion) {
        res.setHeader('X-Release-Version', actualReleaseVersion);
      }
      res.status(200).send(buf);
    } catch {
      if (!res.headersSent) {
        res.status(502).json({ error: 'Download proxy error.' });
      }
    }
  });

  // Same-origin Android APK download proxy with strict HTTPS host allowlist, size cap & ZIP/APK signature verification
  app.get('/api/download-apk', async (req, res) => {
    try {
      const requestedRaw =
        typeof req.query.version === 'string' ? req.query.version.trim().replace(/^v/i, '') : '';
      const targetVersion = SAFE_SEMVER_RE.test(requestedRaw) ? requestedRaw : APP_VERSION;
      const downloadName = buildSafeApkFilename(targetVersion);

      const metaRes = await fetchWithTimeout(
        UPDATE_CHECK_ENDPOINT,
        {
          headers: {
            Accept: 'application/vnd.github+json',
            'User-Agent': `NetworkMaster/${APP_VERSION}`,
          },
        },
        10_000
      );

      if (!metaRes.ok) {
        res.status(metaRes.status === 404 ? 404 : 502).json({
          error: 'No published Android APK release found.',
        });
        return;
      }

      const release = (await metaRes.json()) as GitHubRelease;
      const actualReleaseVersion = (release.tag_name || '').trim().replace(/^v/i, '');
      const effectiveDownloadName = SAFE_SEMVER_RE.test(actualReleaseVersion)
        ? buildSafeApkFilename(actualReleaseVersion)
        : downloadName;
      const apkAsset = (release.assets || []).find(
        (a) => typeof a.name === 'string' && a.name.toLowerCase().endsWith('.apk')
      );

      if (
        !apkAsset ||
        typeof apkAsset.browser_download_url !== 'string' ||
        !apkAsset.browser_download_url.startsWith(ALLOWED_DOWNLOAD_PREFIX)
      ) {
        res.status(404).json({ error: 'Android APK asset is not available in the latest release yet.' });
        return;
      }

      if (typeof apkAsset.size === 'number' && apkAsset.size > MAX_APK_DOWNLOAD_BYTES) {
        res.status(502).json({ error: 'APK release asset exceeds maximum allowed size.' });
        return;
      }

      const fileRes = await fetchAllowlistedReleaseFile(apkAsset.browser_download_url);
      if (!fileRes.ok || !fileRes.body) {
        res.status(502).json({ error: 'Failed to retrieve release APK.' });
        return;
      }

      const reader = fileRes.body.getReader();
      const chunks: Uint8Array[] = [];
      let totalBytes = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          totalBytes += value.byteLength;
          if (totalBytes > MAX_APK_DOWNLOAD_BYTES) {
            try {
              await reader.cancel();
            } catch {
              // ignore
            }
            res.status(502).json({ error: 'APK release asset exceeds maximum allowed size.' });
            return;
          }
          chunks.push(value);
        }
      }

      const buf = Buffer.concat(chunks, totalBytes);
      if (
        !isValidZipApkBuffer(buf) ||
        (typeof apkAsset.size === 'number' && apkAsset.size > 0 && buf.length !== apkAsset.size)
      ) {
        res.status(502).json({ error: 'APK asset failed integrity verification.' });
        return;
      }

      const encodedName = encodeURIComponent(effectiveDownloadName);
      res.setHeader('Content-Type', 'application/vnd.android.package-archive');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="${effectiveDownloadName}"; filename*=UTF-8''${encodedName}`
      );
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Accept-Ranges', 'none');
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('Content-Length', String(buf.length));
      res.setHeader('X-Content-SHA256', crypto.createHash('sha256').update(buf).digest('hex'));
      if (actualReleaseVersion) {
        res.setHeader('X-Release-Version', actualReleaseVersion);
      }
      res.status(200).send(buf);
    } catch {
      if (!res.headersSent) {
        res.status(502).json({ error: 'APK download proxy error.' });
      }
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${port}`);
  });
}

void createServer();
