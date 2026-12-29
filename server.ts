import crypto from 'crypto';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { APP_NAME, APP_VERSION, UPDATE_CHECK_ENDPOINT } from './src/constants';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const ALLOWED_DOWNLOAD_PREFIX =
  'https://github.com/ArtemLeonidovich/Network-Master/releases/download/';
const SAFE_SEMVER_RE = /^\d+\.\d+\.\d+$/;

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

function buildSafeExeFilename(version: string): string {
  const cleanApp = APP_NAME.replace(/\s+/g, '');
  const safeVer = SAFE_SEMVER_RE.test(version) ? version : APP_VERSION;
  return `${cleanApp} v${safeVer}.exe`;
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
  }

  // Safe global response headers (intentionally omit X-Frame-Options for iframe preview compatibility)
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    next();
  });

  const ispCache = new Map<string, IspCacheEntry>();
  const ISP_CACHE_TTL_MS = 10 * 60_000;
  let vpnGateCache: { fetchedAt: number; totalAvailable: number; servers: VpnGateServer[] } | null =
    null;
  const VPNGATE_CACHE_TTL_MS = 5 * 60_000;
  const VPNGATE_REFRESH_COOLDOWN_MS = 15_000;
  const SAFE_IPV4_RE = /^(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)$/;
  const SAFE_IPV6_RE = /^[0-9a-fA-F:]{2,45}$/;
  const DANGEROUS_OVPN_DIRECTIVE_RE =
    /^\s*(?:script-security|up|down|ipchange|route-up|route-pre-down|client-connect|client-disconnect|learn-address|tls-verify|auth-user-pass-verify|plugin|management|setenv|setenv-safe|http-proxy-option|crl-verify)\b/i;

  function sanitizeOvpnConfig(raw: string): string {
    const cleaned = raw
      .replace(/\0/g, '')
      .split(/\r?\n/)
      .filter((line) => !DANGEROUS_OVPN_DIRECTIVE_RE.test(line));
    return cleaned.join('\n');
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
    if (SAFE_IPV4_RE.test(cleaned) || SAFE_IPV6_RE.test(cleaned)) {
      return cleaned;
    }
    return '';
  }

  function isPrivateIp(ip: string): boolean {
    if (!ip) return true;
    return /^(0\.|127\.|10\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[0-1])\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.|::1?$|fc|fd|fe80)/i.test(
      ip
    );
  }

  async function lookupIsp(ip: string): Promise<IspCacheEntry> {
    const empty: IspCacheEntry = { fetchedAt: Date.now(), isp: '', org: '', country: '', city: '' };
    if (!ip || isPrivateIp(ip)) return empty;
    if (!SAFE_IPV4_RE.test(ip) && !SAFE_IPV6_RE.test(ip)) return empty;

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
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 16000);
    const resp = await fetch('https://www.vpngate.net/api/iphone/', {
      signal: ctrl.signal,
      headers: { 'User-Agent': `${APP_NAME}/${APP_VERSION}` },
    });
    clearTimeout(timer);
    if (!resp.ok) {
      throw new Error(`VPNGate HTTP ${resp.status}`);
    }
    const text = await resp.text();
    const lines = text.split(/\r?\n/);
    const all: VpnGateServer[] = [];
    for (const line of lines) {
      if (!line || line.startsWith('*') || line.startsWith('#')) continue;
      const parts = line.split(',');
      if (parts.length < 15) continue;
      const ip = (parts[1] || '').trim();
      if (!SAFE_IPV4_RE.test(ip) || isPrivateIp(ip)) continue;
      const cc = (parts[6] || '').trim().toUpperCase().replace(/[^A-Z]/g, '').slice(0, 2);
      if (!cc) continue;
      const score = parseInt(parts[2] || '0', 10) || 0;
      const pingRaw = parseInt(parts[3] || '0', 10);
      const speedBps = parseInt(parts[4] || '0', 10) || 0;
      const sessions = parseInt(parts[7] || '0', 10) || 0;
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
        ovpnBase64: (parts[14] || '').trim(),
      });
    }

    // Sort by score descending and pick diverse countries first, capped at 40 entries
    all.sort((a, b) => b.score - a.score);
    const selected: VpnGateServer[] = [];
    const seenCountry = new Map<string, number>();
    for (const srv of all) {
      const cnt = seenCountry.get(srv.countryCode) || 0;
      if (cnt < 6) {
        selected.push(srv);
        seenCountry.set(srv.countryCode, cnt + 1);
      }
      if (selected.length >= 40) break;
    }
    if (selected.length < 25) {
      const used = new Set(selected.map((s) => s.ip));
      for (const srv of all) {
        if (used.has(srv.ip)) continue;
        selected.push(srv);
        if (selected.length >= 40) break;
      }
    }

    vpnGateCache = {
      fetchedAt: Date.now(),
      totalAvailable: all.length,
      servers: selected,
    };
    return vpnGateCache;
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

  // Real free public VPN servers from VPNGate (University of Tsukuba academic project)
  app.get('/api/vpn/servers', async (req, res) => {
    const force = req.query.refresh === '1';
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    try {
      const data = await loadVpnGateServers(force);
      res.status(200).json({
        source: 'VPNGate (University of Tsukuba)',
        fetchedAt: data.fetchedAt,
        totalAvailable: data.totalAvailable,
        servers: data.servers.map((s) => ({
          host: s.host,
          ip: s.ip,
          country: s.country,
          countryCode: s.countryCode,
          pingMs: s.pingMs,
          speedMbps: s.speedMbps,
          sessions: s.sessions,
          score: s.score,
          operator: s.operator,
          hasOvpn: Boolean(s.ovpnBase64),
        })),
      });
    } catch {
      res.status(502).json({
        error: 'Unable to fetch public VPN servers list right now.',
        servers: [],
      });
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
    });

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
    const startedAt = Date.now();
    let received = 0;
    let exceeded = false;

    req.on('data', (chunk: Buffer) => {
      received += chunk.length;
      if (received > SPEEDTEST_MAX_BYTES && !exceeded) {
        exceeded = true;
        req.destroy();
        if (!res.headersSent) {
          res.setHeader('Cache-Control', 'no-store');
          res.status(413).json({ error: 'Payload exceeds speed test limit.' });
        }
      }
    });

    req.on('end', () => {
      if (exceeded || res.headersSent) return;
      const elapsedMs = Math.max(1, Date.now() - startedAt);
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.status(200).json({ bytes: received, serverMs: elapsedMs });
    });

    req.on('error', () => {
      if (!res.headersSent) {
        res.status(400).json({ error: 'Upload stream interrupted.' });
      }
    });
  });

  // Same-origin cached update check proxy to avoid browser CORS/rate-limit issues
  app.get('/api/check-update', async (_req, res) => {
    try {
      const now = Date.now();
      if (cachedUpdateMeta && now - cachedUpdateMeta.fetchedAt < UPDATE_CACHE_TTL_MS) {
        res.setHeader('Cache-Control', 'no-store');
        res.status(cachedUpdateMeta.status).json(cachedUpdateMeta.payload);
        return;
      }

      const metaRes = await fetch(UPDATE_CHECK_ENDPOINT, {
        headers: {
          Accept: 'application/vnd.github+json',
          'User-Agent': `NetworkMaster/${APP_VERSION}`,
        },
      });

      if (metaRes.status === 404) {
        const payload = { status: 'no-releases', assets: [] };
        cachedUpdateMeta = { fetchedAt: now, status: 200, payload };
        res.setHeader('Cache-Control', 'no-store');
        res.status(200).json(payload);
        return;
      }

      if (!metaRes.ok) {
        res.setHeader('Cache-Control', 'no-store');
        res.status(502).json({
          status: 'error',
          code: metaRes.status,
          error: 'Update service returned HTTP ' + metaRes.status,
        });
        return;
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
      cachedUpdateMeta = { fetchedAt: now, status: 200, payload };
      res.setHeader('Cache-Control', 'no-store');
      res.status(200).json(payload);
    } catch {
      res.setHeader('Cache-Control', 'no-store');
      res.status(502).json({ status: 'error', error: 'Update check proxy error.' });
    }
  });

  // Same-origin download proxy so browsers strictly honor Content-Disposition
  // with the exact current version filename (e.g., "NetworkMaster v1.0.18.exe")
  // instead of falling back to GitHub's dot-sanitized asset name.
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

      const metaRes = await fetch(UPDATE_CHECK_ENDPOINT, {
        headers: {
          Accept: 'application/vnd.github+json',
          'User-Agent': `NetworkMaster/${APP_VERSION}`,
        },
      });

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

      const fileRes = await fetch(exeAsset.browser_download_url, {
        headers: {
          'User-Agent': `NetworkMaster/${APP_VERSION}`,
        },
        redirect: 'follow',
      });

      if (!fileRes.ok || !fileRes.body) {
        res.status(502).json({ error: 'Failed to retrieve release executable.' });
        return;
      }

      const arrBuf = await fileRes.arrayBuffer();
      const buf = Buffer.from(arrBuf);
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
