export interface VlessRealityParams {
  server: string;
  port: number;
  uuid: string;
  sni: string;
  publicKey: string;
  shortId: string;
  fingerprint: 'chrome' | 'firefox' | 'safari' | 'edge' | 'randomized';
  flow: string;
  tag: string;
}

export interface Hysteria2Params {
  server: string;
  port: number;
  password: string;
  sni: string;
  obfs: '' | 'salamander';
  obfsPassword: string;
  upMbps: number;
  downMbps: number;
  insecure: boolean;
  tag: string;
}

export interface TuicParams {
  server: string;
  port: number;
  uuid: string;
  password: string;
  sni: string;
  congestionControl: 'bbr' | 'cubic' | 'new_reno';
  udpRelayMode: 'native' | 'quic';
  alpn: string;
  insecure: boolean;
  tag: string;
}

export const DEFAULT_VLESS: VlessRealityParams = {
  server: '',
  port: 443,
  uuid: '',
  sni: 'www.microsoft.com',
  publicKey: '',
  shortId: '',
  fingerprint: 'chrome',
  flow: 'xtls-rprx-vision',
  tag: 'vless-reality',
};

export const DEFAULT_HYSTERIA2: Hysteria2Params = {
  server: '',
  port: 443,
  password: '',
  sni: '',
  obfs: 'salamander',
  obfsPassword: '',
  upMbps: 50,
  downMbps: 100,
  insecure: false,
  tag: 'hysteria2',
};

export const DEFAULT_TUIC: TuicParams = {
  server: '',
  port: 443,
  uuid: '',
  password: '',
  sni: '',
  congestionControl: 'bbr',
  udpRelayMode: 'native',
  alpn: 'h3',
  insecure: false,
  tag: 'tuic-v5',
};

const SAFE_HOST_RE = /^[a-zA-Z0-9._:\-[\]]{1,253}$/;
const SAFE_HEX_RE = /^[a-fA-F0-9]{0,16}$/;
const ALLOWED_FPS = new Set(['chrome', 'firefox', 'safari', 'edge', 'randomized']);

function clampPort(p: number, fallback = 443): number {
  return Number.isInteger(p) && p >= 1 && p <= 65535 ? p : fallback;
}

function cleanHost(h: string): string {
  const s = h.trim().replace(/^\[|\]$/g, '');
  return SAFE_HOST_RE.test(s) ? s : '';
}

function yamlStr(s: string): string {
  return JSON.stringify(s.replace(/[\r\n]/g, ''));
}

export function parseVlessUri(raw: string): VlessRealityParams | null {
  const t = raw.trim();
  if (!/^vless:\/\//i.test(t)) return null;
  try {
    const u = new URL(t);
    const server = cleanHost(u.hostname);
    if (!server) return null;
    const fpRaw = (u.searchParams.get('fp') || 'chrome').toLowerCase();
    const fp = (ALLOWED_FPS.has(fpRaw) ? fpRaw : 'chrome') as VlessRealityParams['fingerprint'];
    const sidRaw = (u.searchParams.get('sid') || '').trim();
    return {
      server,
      port: clampPort(parseInt(u.port || '443', 10)),
      uuid: decodeURIComponent(u.username || '').trim(),
      sni: (u.searchParams.get('sni') || 'www.microsoft.com').trim(),
      publicKey: (u.searchParams.get('pbk') || '').trim(),
      shortId: SAFE_HEX_RE.test(sidRaw) ? sidRaw : '',
      fingerprint: fp,
      flow: (u.searchParams.get('flow') || 'xtls-rprx-vision').trim(),
      tag: decodeURIComponent(u.hash.replace(/^#/, '') || 'vless-reality').trim().slice(0, 48),
    };
  } catch {
    return null;
  }
}

export function parseHysteria2Uri(raw: string): Hysteria2Params | null {
  const t = raw.trim();
  if (!/^(hysteria2|hy2):\/\//i.test(t)) return null;
  try {
    const normalized = t.replace(/^hy2:\/\//i, 'https://').replace(/^hysteria2:\/\//i, 'https://');
    const u = new URL(normalized);
    const server = cleanHost(u.hostname);
    if (!server) return null;
    const obfsRaw = (u.searchParams.get('obfs') || '').toLowerCase();
    const obfs: '' | 'salamander' = obfsRaw === 'salamander' ? 'salamander' : '';
    const insecure = u.searchParams.get('insecure') === '1';
    return {
      server,
      port: clampPort(parseInt(u.port || '443', 10)),
      password: decodeURIComponent(u.username || (u.password ? `${u.username}:${u.password}` : '')).trim(),
      sni: (u.searchParams.get('sni') || server).trim(),
      obfs,
      obfsPassword: (u.searchParams.get('obfs-password') || '').trim(),
      upMbps: 50,
      downMbps: 100,
      insecure,
      tag: decodeURIComponent(u.hash.replace(/^#/, '') || 'hysteria2').trim().slice(0, 48),
    };
  } catch {
    return null;
  }
}

export function parseTuicUri(raw: string): TuicParams | null {
  const t = raw.trim();
  if (!/^tuic:\/\//i.test(t)) return null;
  try {
    const u = new URL(t.replace(/^tuic:\/\//i, 'https://'));
    const server = cleanHost(u.hostname);
    if (!server) return null;
    const ccRaw = (u.searchParams.get('congestion_control') || 'bbr').toLowerCase();
    const congestionControl: TuicParams['congestionControl'] =
      ccRaw === 'cubic' || ccRaw === 'new_reno' ? ccRaw : 'bbr';
    const udpRaw = (u.searchParams.get('udp_relay_mode') || 'native').toLowerCase();
    const udpRelayMode: TuicParams['udpRelayMode'] = udpRaw === 'quic' ? 'quic' : 'native';
    return {
      server,
      port: clampPort(parseInt(u.port || '443', 10)),
      uuid: decodeURIComponent(u.username || '').trim(),
      password: decodeURIComponent(u.password || '').trim(),
      sni: (u.searchParams.get('sni') || server).trim(),
      congestionControl,
      udpRelayMode,
      alpn: (u.searchParams.get('alpn') || 'h3').trim(),
      insecure: u.searchParams.get('allow_insecure') === '1' || u.searchParams.get('insecure') === '1',
      tag: decodeURIComponent(u.hash.replace(/^#/, '') || 'tuic-v5').trim().slice(0, 48),
    };
  } catch {
    return null;
  }
}

export function buildSingBoxVlessConfig(p: VlessRealityParams, dnsGuard: boolean): string {
  const server = p.server.trim() || '<YOUR_SERVER_HOST>';
  const uuid = p.uuid.trim() || '<YOUR_UUID>';
  const pbk = p.publicKey.trim() || '<REALITY_PUBLIC_KEY>';
  const cfg = {
    log: { level: 'warn' },
    dns: dnsGuard
      ? {
          servers: [
            { type: 'https', tag: 'remote-cf', server: '1.1.1.1', server_port: 443, detour: 'proxy' },
            { type: 'https', tag: 'remote-q9', server: '9.9.9.9', server_port: 443, detour: 'proxy' },
          ],
          strategy: 'prefer_ipv4',
          final: 'remote-cf',
        }
      : undefined,
    inbounds: [
      {
        type: 'mixed',
        tag: 'mixed-in',
        listen: '127.0.0.1',
        listen_port: 10808,
      },
    ],
    outbounds: [
      {
        type: 'vless',
        tag: 'proxy',
        server,
        server_port: clampPort(p.port),
        uuid,
        flow: p.flow || 'xtls-rprx-vision',
        tls: {
          enabled: true,
          server_name: p.sni.trim() || 'www.microsoft.com',
          utls: { enabled: true, fingerprint: p.fingerprint },
          reality: {
            enabled: true,
            public_key: pbk,
            short_id: p.shortId.trim(),
          },
        },
      },
      { type: 'direct', tag: 'direct' },
    ],
    route: {
      final: 'proxy',
      rules: [
        { action: 'sniff' },
        { ip_is_private: true, outbound: 'direct' },
      ],
    },
  };
  return JSON.stringify(cfg, null, 2);
}

export function buildXrayVlessConfig(p: VlessRealityParams): string {
  const server = p.server.trim() || '<YOUR_SERVER_HOST>';
  const uuid = p.uuid.trim() || '<YOUR_UUID>';
  const pbk = p.publicKey.trim() || '<REALITY_PUBLIC_KEY>';
  const cfg = {
    log: { loglevel: 'warning' },
    inbounds: [
      { listen: '127.0.0.1', port: 10808, protocol: 'socks', settings: { udp: true } },
      { listen: '127.0.0.1', port: 10809, protocol: 'http' },
    ],
    outbounds: [
      {
        tag: 'proxy',
        protocol: 'vless',
        settings: {
          vnext: [
            {
              address: server,
              port: clampPort(p.port),
              users: [{ id: uuid, encryption: 'none', flow: p.flow || 'xtls-rprx-vision' }],
            },
          ],
        },
        streamSettings: {
          network: 'tcp',
          security: 'reality',
          realitySettings: {
            show: false,
            fingerprint: p.fingerprint,
            serverName: p.sni.trim() || 'www.microsoft.com',
            publicKey: pbk,
            shortId: p.shortId.trim(),
          },
        },
      },
      { tag: 'direct', protocol: 'freedom' },
    ],
  };
  return JSON.stringify(cfg, null, 2);
}

export function buildSingBoxHysteria2Config(p: Hysteria2Params, dnsGuard: boolean): string {
  const server = p.server.trim() || '<YOUR_SERVER_HOST>';
  const password = p.password.trim() || '<YOUR_PASSWORD>';
  const outbound: Record<string, unknown> = {
    type: 'hysteria2',
    tag: 'proxy',
    server,
    server_port: clampPort(p.port),
    up_mbps: Math.max(1, Math.min(2000, p.upMbps || 50)),
    down_mbps: Math.max(1, Math.min(2000, p.downMbps || 100)),
    password,
    tls: {
      enabled: true,
      server_name: p.sni.trim() || server,
      min_version: '1.3',
      insecure: p.insecure,
      alpn: ['h3'],
    },
  };
  if (p.obfs === 'salamander' && p.obfsPassword.trim()) {
    outbound.obfs = { type: 'salamander', password: p.obfsPassword.trim() };
  }
  const cfg = {
    log: { level: 'warn' },
    dns: dnsGuard
      ? {
          servers: [
            { type: 'https', tag: 'remote-cf', server: '1.1.1.1', server_port: 443, detour: 'proxy' },
            { type: 'https', tag: 'remote-q9', server: '9.9.9.9', server_port: 443, detour: 'proxy' },
          ],
          strategy: 'prefer_ipv4',
          final: 'remote-cf',
        }
      : undefined,
    inbounds: [{ type: 'mixed', tag: 'mixed-in', listen: '127.0.0.1', listen_port: 10808 }],
    outbounds: [outbound, { type: 'direct', tag: 'direct' }],
    route: {
      final: 'proxy',
      rules: [
        { action: 'sniff' },
        { ip_is_private: true, outbound: 'direct' },
      ],
    },
  };
  return JSON.stringify(cfg, null, 2);
}

export function buildHysteria2Yaml(p: Hysteria2Params): string {
  const server = p.server.trim() || '<YOUR_SERVER_HOST>';
  const lines = [
    `server: ${server}:${clampPort(p.port)}`,
    `auth: ${yamlStr(p.password.trim() || '<YOUR_PASSWORD>')}`,
    'tls:',
    `  sni: ${yamlStr(p.sni.trim() || server)}`,
    `  insecure: ${p.insecure ? 'true' : 'false'}`,
  ];
  if (p.obfs === 'salamander' && p.obfsPassword.trim()) {
    lines.push('obfs:', '  type: salamander', '  salamander:', `    password: ${yamlStr(p.obfsPassword.trim())}`);
  }
  lines.push(
    'bandwidth:',
    `  up: ${Math.max(1, Math.min(2000, p.upMbps || 50))} mbps`,
    `  down: ${Math.max(1, Math.min(2000, p.downMbps || 100))} mbps`,
    'socks5:',
    '  listen: 127.0.0.1:10808',
    'http:',
    '  listen: 127.0.0.1:10809'
  );
  return lines.join('\n');
}

export function buildSingBoxTuicConfig(p: TuicParams, dnsGuard: boolean): string {
  const server = p.server.trim() || '<YOUR_SERVER_HOST>';
  const uuid = p.uuid.trim() || '<YOUR_UUID>';
  const password = p.password.trim() || '<YOUR_PASSWORD>';
  const cfg = {
    log: { level: 'warn' },
    dns: dnsGuard
      ? {
          servers: [
            { type: 'https', tag: 'remote-cf', server: '1.1.1.1', server_port: 443, detour: 'proxy' },
            { type: 'https', tag: 'remote-q9', server: '9.9.9.9', server_port: 443, detour: 'proxy' },
          ],
          strategy: 'prefer_ipv4',
          final: 'remote-cf',
        }
      : undefined,
    inbounds: [{ type: 'mixed', tag: 'mixed-in', listen: '127.0.0.1', listen_port: 10808 }],
    outbounds: [
      {
        type: 'tuic',
        tag: 'proxy',
        server,
        server_port: clampPort(p.port),
        uuid,
        password,
        congestion_control: p.congestionControl,
        udp_relay_mode: p.udpRelayMode,
        zero_rtt_handshake: false,
        heartbeat: '10s',
        tls: {
          enabled: true,
          server_name: p.sni.trim() || server,
          min_version: '1.3',
          insecure: p.insecure,
          alpn: [p.alpn.trim() || 'h3'],
        },
      },
      { type: 'direct', tag: 'direct' },
    ],
    route: {
      final: 'proxy',
      rules: [
        { action: 'sniff' },
        { ip_is_private: true, outbound: 'direct' },
      ],
    },
  };
  return JSON.stringify(cfg, null, 2);
}
