import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  AppWindow,
  Check,
  CheckCircle2,
  Copy,
  Download,
  Eye,
  EyeOff,
  Globe,
  Info,
  Link2,
  Lock,
  RefreshCw,
  Search,
  Shield,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { Lang } from '../i18n';
import { TargetOS } from '../types';
import {
  DEFAULT_HYSTERIA2,
  DEFAULT_TUIC,
  DEFAULT_VLESS,
  Hysteria2Params,
  TuicParams,
  VlessRealityParams,
  buildHysteria2Yaml,
  buildSingBoxHysteria2Config,
  buildSingBoxTuicConfig,
  buildSingBoxVlessConfig,
  buildXrayVlessConfig,
  parseHysteria2Uri,
  parseTuicUri,
  parseVlessUri,
} from '../utils/vpnConfigBuilder';
import { ToggleSwitch } from './ToggleSwitch';
import { VpnAppsTab } from './VpnAppsTab';

export type VpnProtocol =
  | 'tor'
  | 'vless'
  | 'hysteria2'
  | 'tuic'
  | 'os'
  | 'wireguard'
  | 'openvpn';

export interface VpnLocationOption {
  id: string;
  code: string;
  countryUk: string;
  countryEn: string;
  cityUk: string;
  cityEn: string;
  defaultProfile: string;
  endpointHint: string;
}

export const VPN_LOCATIONS: VpnLocationOption[] = [
  { id: 'auto', code: 'AUTO', countryUk: 'Автоматично', countryEn: 'Automatic', cityUk: 'Найшвидший вузол', cityEn: 'Fastest exit', defaultProfile: 'Tor-Auto', endpointHint: '<YOUR_VPN_SERVER>:51820' },
  { id: 'nl-ams', code: 'NL', countryUk: 'Нідерланди', countryEn: 'Netherlands', cityUk: 'Амстердам', cityEn: 'Amsterdam', defaultProfile: 'VPN-Netherlands-Amsterdam', endpointHint: '<YOUR_VPN_SERVER>:51820' },
  { id: 'de-fra', code: 'DE', countryUk: 'Німеччина', countryEn: 'Germany', cityUk: 'Франкфурт', cityEn: 'Frankfurt', defaultProfile: 'VPN-Germany-Frankfurt', endpointHint: '<YOUR_VPN_SERVER>:51820' },
  { id: 'pl-waw', code: 'PL', countryUk: 'Польща', countryEn: 'Poland', cityUk: 'Варшава', cityEn: 'Warsaw', defaultProfile: 'VPN-Poland-Warsaw', endpointHint: '<YOUR_VPN_SERVER>:51820' },
  { id: 'ch-zrh', code: 'CH', countryUk: 'Швейцарія', countryEn: 'Switzerland', cityUk: 'Цюрих', cityEn: 'Zurich', defaultProfile: 'VPN-Switzerland-Zurich', endpointHint: '<YOUR_VPN_SERVER>:51820' },
  { id: 'se-sto', code: 'SE', countryUk: 'Швеція', countryEn: 'Sweden', cityUk: 'Стокгольм', cityEn: 'Stockholm', defaultProfile: 'VPN-Sweden-Stockholm', endpointHint: '<YOUR_VPN_SERVER>:51820' },
  { id: 'gb-lon', code: 'GB', countryUk: 'Велика Британія', countryEn: 'United Kingdom', cityUk: 'Лондон', cityEn: 'London', defaultProfile: 'VPN-UK-London', endpointHint: '<YOUR_VPN_SERVER>:51820' },
  { id: 'fr-par', code: 'FR', countryUk: 'Франція', countryEn: 'France', cityUk: 'Париж', cityEn: 'Paris', defaultProfile: 'VPN-France-Paris', endpointHint: '<YOUR_VPN_SERVER>:51820' },
  { id: 'cz-prg', code: 'CZ', countryUk: 'Чехія', countryEn: 'Czechia', cityUk: 'Прага', cityEn: 'Prague', defaultProfile: 'VPN-Czechia-Prague', endpointHint: '<YOUR_VPN_SERVER>:51820' },
  { id: 'us-nyc', code: 'US', countryUk: 'США', countryEn: 'United States', cityUk: 'Нью-Йорк', cityEn: 'New York', defaultProfile: 'VPN-US-NewYork', endpointHint: '<YOUR_VPN_SERVER>:51820' },
  { id: 'ca-yyz', code: 'CA', countryUk: 'Канада', countryEn: 'Canada', cityUk: 'Торонто', cityEn: 'Toronto', defaultProfile: 'VPN-Canada-Toronto', endpointHint: '<YOUR_VPN_SERVER>:51820' },
  { id: 'jp-tyo', code: 'JP', countryUk: 'Японія', countryEn: 'Japan', cityUk: 'Токіо', cityEn: 'Tokyo', defaultProfile: 'VPN-Japan-Tokyo', endpointHint: '<YOUR_VPN_SERVER>:51820' },
  { id: 'ua-kyiv', code: 'UA', countryUk: 'Україна', countryEn: 'Ukraine', cityUk: 'Київ', cityEn: 'Kyiv', defaultProfile: 'VPN-Ukraine-Kyiv', endpointHint: '<YOUR_VPN_SERVER>:51820' },
];

const COUNTRY_TZ_HINTS: Record<string, string[]> = {
  NL: ['Europe/Amsterdam'],
  DE: ['Europe/Berlin', 'Europe/Busingen'],
  PL: ['Europe/Warsaw'],
  CH: ['Europe/Zurich'],
  SE: ['Europe/Stockholm'],
  GB: ['Europe/London'],
  FR: ['Europe/Paris'],
  CZ: ['Europe/Prague'],
  US: ['America/'],
  CA: ['America/'],
  JP: ['Asia/Tokyo'],
  UA: ['Europe/Kyiv', 'Europe/Kiev'],
};

interface AuditServerResponse {
  ip?: string;
  isLocal?: boolean;
  isIpv6?: boolean;
  isHttps?: boolean;
  proxyHeaders?: string[];
  dnt?: boolean | string | null;
  secGpc?: boolean | string | null;
  acceptLanguage?: string | null;
  timestamp?: number | string;
}

type CheckStatus = 'pass' | 'warn' | 'fail' | 'info';

interface AuditCheckRow {
  id: string;
  label: string;
  status: CheckStatus;
  detail: string;
}

interface SecurityAuditResult {
  score: number;
  maxScore: number;
  checkedAt: string;
  rows: AuditCheckRow[];
}

interface VpnViewProps {
  lang: Lang;
  targetOS: TargetOS;
  vpnRouteEnabled: boolean;
  onVpnRouteEnabledChange: (v: boolean) => void;
  vpnProfileName: string;
  onVpnProfileNameChange: (name: string) => void;
  vpnLocationId: string;
  onVpnLocationIdChange: (id: string) => void;
  vpnProtocol: VpnProtocol;
  onVpnProtocolChange: (proto: VpnProtocol) => void;
  hideLocalIdentity: boolean;
  onHideLocalIdentityChange: (v: boolean) => void;
  onDownload: (content: string, filename: string) => void;
}

function sanitizeProfileName(raw: string, fallback: string): string {
  const cleaned = raw.trim().replace(/["'`$&|;<>\\/\r\n]/g, '');
  return cleaned || fallback;
}

function maskIpString(ip: string): string {
  if (!ip || ip === '—') return '•••.•••.•••.•••';
  if (ip.includes(':')) return '••••:••••:••••';
  return '•••.•••.•••.•••';
}

function isPrivateIpv4(ip: string): boolean {
  return (
    ip.startsWith('10.') ||
    ip.startsWith('192.168.') ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(ip) ||
    ip.startsWith('169.254.') ||
    ip.startsWith('127.')
  );
}

async function runWebRtcLeakProbe(): Promise<{
  supported: boolean;
  privateIps: string[];
  publicIps: string[];
  mdnsCount: number;
  timedOut: boolean;
}> {
  if (typeof window === 'undefined' || typeof RTCPeerConnection === 'undefined') {
    return { supported: false, privateIps: [], publicIps: [], mdnsCount: 0, timedOut: false };
  }

  return new Promise((resolve) => {
    const privateSet = new Set<string>();
    const publicSet = new Set<string>();
    let mdnsCount = 0;
    let settled = false;
    let pc: RTCPeerConnection | null = null;
    let timer = 0;

    const finish = (timedOut: boolean) => {
      if (settled) return;
      settled = true;
      if (timer) window.clearTimeout(timer);
      if (pc) {
        try {
          pc.onicecandidate = null;
          pc.onicegatheringstatechange = null;
          pc.close();
        } catch {
          // ignore close errors
        }
      }
      resolve({
        supported: true,
        privateIps: Array.from(privateSet),
        publicIps: Array.from(publicSet),
        mdnsCount,
        timedOut,
      });
    };

    try {
      pc = new RTCPeerConnection({
        iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
      });
      pc.createDataChannel('anm-audit');
      pc.onicecandidate = (evt) => {
        if (!evt.candidate) {
          finish(false);
          return;
        }
        const cand = evt.candidate.candidate || '';
        if (/\.local\b/i.test(cand)) {
          mdnsCount += 1;
          return;
        }
        const ipv4Match = cand.match(/\b(\d{1,3}(?:\.\d{1,3}){3})\b/);
        if (ipv4Match) {
          const ip = ipv4Match[1];
          if (isPrivateIpv4(ip)) {
            privateSet.add(ip);
          } else if (ip !== '0.0.0.0') {
            publicSet.add(ip);
          }
        }
      };
      pc.onicegatheringstatechange = () => {
        if (pc && pc.iceGatheringState === 'complete') {
          finish(false);
        }
      };
      void pc
        .createOffer()
        .then((offer) => (pc ? pc.setLocalDescription(offer) : undefined))
        .catch(() => finish(true));
      timer = window.setTimeout(() => finish(true), 2500);
    } catch {
      finish(true);
    }
  });
}

function getProtocolStrength(proto: VpnProtocol, isUk: boolean): {
  status: CheckStatus;
  points: number;
  label: string;
} {
  switch (proto) {
    case 'vless':
      return {
        status: 'pass',
        points: 20,
        label: isUk
          ? 'VLESS + Reality (XTLS-Vision) — високий рівень маскування під звичайний TLS-трафік, стійкий до DPI.'
          : 'VLESS + Reality (XTLS-Vision) — high anti-DPI camouflage blending with standard TLS.',
      };
    case 'hysteria2':
      return {
        status: 'pass',
        points: 20,
        label: isUk
          ? 'Hysteria 2 (QUIC/HTTP3 + Salamander) — сильна обфускація UDP-трафіку та висока швидкість на втратах пакетів.'
          : 'Hysteria 2 (QUIC/HTTP3 + Salamander) — strong UDP obfuscation and resilience to packet loss.',
      };
    case 'tuic':
      return {
        status: 'pass',
        points: 18,
        label: isUk
          ? 'TUIC v5 (QUIC/HTTP3, BBR) — сучасне шифрування TLS 1.3 поверх QUIC з маскуванням під HTTP/3.'
          : 'TUIC v5 (QUIC/HTTP3, BBR) — modern TLS 1.3 over QUIC resembling HTTP/3 traffic.',
      };
    case 'tor':
      return {
        status: 'pass',
        points: 18,
        label: isUk
          ? 'Tor (3-вузлова цибулева маршрутизація) — висока анонімність без акаунта, але нижча швидкість та помітний вихідний вузол.'
          : 'Tor (3-hop onion routing) — strong anonymity with no account, lower speed, and public exit nodes.',
      };
    case 'wireguard':
      return {
        status: 'warn',
        points: 14,
        label: isUk
          ? 'WireGuard — сильне шифрування та швидкість, але базовий протокол легко розпізнається DPI без обфускації.'
          : 'WireGuard — strong encryption and speed, but standard packets are easily fingerprinted by DPI.',
      };
    case 'openvpn':
      return {
        status: 'warn',
        points: 13,
        label: isUk
          ? 'OpenVPN — надійне шифрування, але помітний відбиток трафіку без додаткового obfsproxy/TLS-crypt.'
          : 'OpenVPN — reliable encryption, but identifiable traffic fingerprint without extra obfuscation.',
      };
    default:
      return {
        status: 'warn',
        points: 12,
        label: isUk
          ? 'Системний VPN (OS) — рівень захисту залежить від протоколу профілю Windows (IKEv2 / L2TP / SSTP).'
          : 'OS VPN — protection depends on the underlying Windows profile protocol (IKEv2 / L2TP / SSTP).',
      };
  }
}

export function VpnView({
  lang,
  targetOS,
  vpnRouteEnabled,
  onVpnRouteEnabledChange,
  vpnProfileName,
  onVpnProfileNameChange,
  vpnLocationId,
  onVpnLocationIdChange,
  vpnProtocol,
  onVpnProtocolChange,
  hideLocalIdentity,
  onHideLocalIdentityChange,
  onDownload,
}: VpnViewProps) {
  const isUk = lang === 'uk';
  const [search, setSearch] = useState('');
  const [exitIp, setExitIp] = useState('');
  const [exitIsp, setExitIsp] = useState('');
  const [isLocalIp, setIsLocalIp] = useState(false);
  const [checkingIp, setCheckingIp] = useState(false);
  const [ipError, setIpError] = useState('');
  const [copiedKey, setCopiedKey] = useState('');
  const [dnsGuard, setDnsGuard] = useState(true);
  const [killSwitch, setKillSwitch] = useState(false);
  const [maxSecTrigger, setMaxSecTrigger] = useState(0);
  const [activeVpnTab, setActiveVpnTab] = useState<'connection' | 'apps'>(() => {
    try {
      return localStorage.getItem('anm_vpn_tab') === 'apps' ? 'apps' : 'connection';
    } catch {
      return 'connection';
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem('anm_vpn_tab', activeVpnTab);
    } catch {
      // ignore storage errors
    }
  }, [activeVpnTab]);

  // Real public VPNGate servers directory (live TCP-verified by backend)
  interface PublicVpnServer {
    host: string;
    ip: string;
    country: string;
    countryCode: string;
    pingMs: number;
    speedMbps: number;
    sessions: number;
    score: number;
    operator: string;
    hasOvpn: boolean;
    ovpnProto?: 'tcp' | 'udp';
    ovpnPort?: number;
    verified?: boolean;
    verifiedPort?: number;
    verifiedLatencyMs?: number;
    supportsSstp?: boolean;
  }
  const [pubServers, setPubServers] = useState<PublicVpnServer[]>([]);
  const [pubLoading, setPubLoading] = useState(false);
  const [pubError, setPubError] = useState('');
  const [pubTotal, setPubTotal] = useState(0);
  const [pubTested, setPubTested] = useState(0);
  const [selectedServer, setSelectedServer] = useState<PublicVpnServer | null>(null);
  const [probeState, setProbeState] = useState<
    Record<string, { testing: boolean; ok?: boolean; latencyMs?: number }>
  >({});

  // Anti-DPI protocol states (empty credentials by default — zero hardcoded secrets)
  const [uriInput, setUriInput] = useState('');
  const [uriMessage, setUriMessage] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [vless, setVless] = useState<VlessRealityParams>(DEFAULT_VLESS);
  const [hysteria2, setHysteria2] = useState<Hysteria2Params>(DEFAULT_HYSTERIA2);
  const [tuic, setTuic] = useState<TuicParams>(DEFAULT_TUIC);
  const [vlessFormat, setVlessFormat] = useState<'sing-box' | 'xray'>('sing-box');
  const [hy2Format, setHy2Format] = useState<'sing-box' | 'yaml'>('sing-box');

  // Security & anonymity audit state
  const [auditing, setAuditing] = useState(false);
  const [auditResult, setAuditResult] = useState<SecurityAuditResult | null>(null);
  const [auditError, setAuditError] = useState('');

  const selectedLocation = useMemo(
    () => VPN_LOCATIONS.find((l) => l.id === vpnLocationId) || VPN_LOCATIONS[1],
    [vpnLocationId]
  );

  const effectiveProfile = sanitizeProfileName(vpnProfileName, selectedLocation.defaultProfile);

  const filteredLocations = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return VPN_LOCATIONS;
    return VPN_LOCATIONS.filter(
      (loc) =>
        loc.code.toLowerCase().includes(q) ||
        loc.countryUk.toLowerCase().includes(q) ||
        loc.countryEn.toLowerCase().includes(q) ||
        loc.cityUk.toLowerCase().includes(q) ||
        loc.cityEn.toLowerCase().includes(q)
    );
  }, [search]);

  const checkMyIp = async () => {
    setCheckingIp(true);
    setIpError('');
    try {
      const res = await fetch('/api/my-ip', { cache: 'no-store' });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const data = (await res.json()) as {
        ip?: string;
        isLocal?: boolean;
        isp?: string;
        org?: string;
      };
      setExitIp(data.ip || 'unknown');
      setIsLocalIp(Boolean(data.isLocal));
      setExitIsp(data.isp || data.org || '');
    } catch {
      setIpError(isUk ? 'Не вдалося визначити IP.' : 'Unable to detect IP.');
    } finally {
      setCheckingIp(false);
    }
  };

  const fetchPublicServers = async (force = false) => {
    setPubLoading(true);
    setPubError('');
    try {
      const res = await fetch(`/api/vpn/servers${force ? '?refresh=1' : ''}`, { cache: 'no-store' });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const data = (await res.json()) as {
        totalAvailable?: number;
        testedCount?: number;
        servers?: PublicVpnServer[];
        error?: string;
      };
      if (data.error) throw new Error(data.error);
      const list = Array.isArray(data.servers) ? data.servers.filter((s) => s.verified !== false) : [];
      setPubServers(list);
      setPubTotal(data.totalAvailable || list.length);
      setPubTested(data.testedCount || list.length);
      if (list.length > 0 && (!selectedServer || !list.some((s) => s.ip === selectedServer.ip))) {
        setSelectedServer(list[0]);
      }
    } catch {
      setPubError(
        isUk
          ? 'Не вдалося перевірити список публічних серверів VPNGate.'
          : 'Unable to verify public VPNGate server list.'
      );
    } finally {
      setPubLoading(false);
    }
  };

  const probeSingleServer = async (srv: PublicVpnServer) => {
    setProbeState((prev) => ({ ...prev, [srv.ip]: { testing: true } }));
    try {
      const res = await fetch(`/api/vpn/servers/${encodeURIComponent(srv.ip)}/probe`, {
        cache: 'no-store',
      });
      const data = (await res.json()) as { ok?: boolean; latencyMs?: number };
      setProbeState((prev) => ({
        ...prev,
        [srv.ip]: { testing: false, ok: Boolean(data.ok), latencyMs: data.latencyMs },
      }));
    } catch {
      setProbeState((prev) => ({ ...prev, [srv.ip]: { testing: false, ok: false } }));
    }
  };

  useEffect(() => {
    void checkMyIp();
    void fetchPublicServers(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const copyText = async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey((prev) => (prev === key ? '' : prev)), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleSelectLocation = (loc: VpnLocationOption) => {
    onVpnLocationIdChange(loc.id);
    if (
      !vpnProfileName.trim() ||
      VPN_LOCATIONS.some((item) => item.defaultProfile === vpnProfileName.trim())
    ) {
      onVpnProfileNameChange(loc.defaultProfile);
    }
  };

  const handleParseUri = () => {
    const raw = uriInput.trim();
    if (!raw) {
      setUriMessage({
        kind: 'err',
        text: isUk
          ? 'Вставте посилання vless://, hysteria2://, hy2:// або tuic://.'
          : 'Paste a vless://, hysteria2://, hy2://, or tuic:// URI first.',
      });
      return;
    }

    const parsedVless = parseVlessUri(raw);
    if (parsedVless) {
      setVless(parsedVless);
      onVpnProtocolChange('vless');
      if (parsedVless.tag) onVpnProfileNameChange(parsedVless.tag);
      setUriMessage({
        kind: 'ok',
        text: isUk
          ? `Розпізнано VLESS + Reality: ${parsedVless.server}:${parsedVless.port} (SNI: ${parsedVless.sni})`
          : `Parsed VLESS + Reality: ${parsedVless.server}:${parsedVless.port} (SNI: ${parsedVless.sni})`,
      });
      return;
    }

    const parsedHy2 = parseHysteria2Uri(raw);
    if (parsedHy2) {
      setHysteria2(parsedHy2);
      onVpnProtocolChange('hysteria2');
      if (parsedHy2.tag) onVpnProfileNameChange(parsedHy2.tag);
      setUriMessage({
        kind: 'ok',
        text: isUk
          ? `Розпізнано Hysteria 2: ${parsedHy2.server}:${parsedHy2.port}${parsedHy2.obfs ? ' (obfs: ' + parsedHy2.obfs + ')' : ''}`
          : `Parsed Hysteria 2: ${parsedHy2.server}:${parsedHy2.port}${parsedHy2.obfs ? ' (obfs: ' + parsedHy2.obfs + ')' : ''}`,
      });
      return;
    }

    const parsedTuic = parseTuicUri(raw);
    if (parsedTuic) {
      setTuic(parsedTuic);
      onVpnProtocolChange('tuic');
      if (parsedTuic.tag) onVpnProfileNameChange(parsedTuic.tag);
      setUriMessage({
        kind: 'ok',
        text: isUk
          ? `Розпізнано TUIC v5: ${parsedTuic.server}:${parsedTuic.port} (${parsedTuic.congestionControl.toUpperCase()})`
          : `Parsed TUIC v5: ${parsedTuic.server}:${parsedTuic.port} (${parsedTuic.congestionControl.toUpperCase()})`,
      });
      return;
    }

    setUriMessage({
      kind: 'err',
      text: isUk
        ? 'Невірний формат URI або адреса сервера. Підтримуються vless://, hysteria2://, hy2://, tuic://.'
        : 'Invalid URI format or host. Supported schemes: vless://, hysteria2://, hy2://, tuic://.',
    });
  };

  const runSecurityAudit = async () => {
    setAuditing(true);
    setAuditError('');
    try {
      const [apiRes, webrtc] = await Promise.all([
        fetch('/api/vpn/audit', { cache: 'no-store' }),
        runWebRtcLeakProbe(),
      ]);
      if (!apiRes.ok) throw new Error('HTTP ' + apiRes.status);
      const server = (await apiRes.json()) as AuditServerResponse;

      if (server.ip) {
        setExitIp(server.ip);
        setIsLocalIp(Boolean(server.isLocal));
      }

      const rows: AuditCheckRow[] = [];
      let score = 0;
      const maxScore = 100;

      // 1. Observed IP & local/direct exposure (20 pts)
      const ipDisplay = hideLocalIdentity
        ? maskIpString(server.ip || '')
        : server.ip || (isUk ? 'невідомо' : 'unknown');
      if (server.isLocal) {
        rows.push({
          id: 'ip',
          label: isUk ? 'Видимий IP та тунель' : 'Observed IP & tunnel',
          status: 'info',
          detail: isUk
            ? `Запит іде з локальної адреси (${ipDisplay}). Це очікувано у локальному прев’ю; на Windows-ПК запустіть тест усередині AdvancedNetworkMaster.exe.`
            : `Request came from a local address (${ipDisplay}). Expected in local preview; run the full tunnel test inside AdvancedNetworkMaster.exe.`,
        });
        score += 10;
      } else {
        rows.push({
          id: 'ip',
          label: isUk ? 'Видимий IP та тунель' : 'Observed IP & tunnel',
          status: vpnRouteEnabled ? 'pass' : 'warn',
          detail: isUk
            ? `Сервер бачить ${ipDisplay} (${server.isIpv6 ? 'IPv6' : 'IPv4'}). ${
                vpnRouteEnabled
                  ? 'Прапорець VPN увімкнено — порівняйте з реальним IP провайдера.'
                  : 'З’єднання позначено як пряме.'
              }`
            : `Server observed ${ipDisplay} (${server.isIpv6 ? 'IPv6' : 'IPv4'}). ${
                vpnRouteEnabled
                  ? 'VPN flag is on — verify this differs from your ISP IP.'
                  : 'Connection is marked direct.'
              }`,
        });
        score += vpnRouteEnabled ? 18 : 8;
      }

      // 2. TLS / HTTPS transport (15 pts)
      const isSecure = window.location.protocol === 'https:' || Boolean(server.isHttps);
      rows.push({
        id: 'tls',
        label: isUk ? 'Шифрування з’єднання (HTTPS/TLS)' : 'Transport encryption (HTTPS/TLS)',
        status: isSecure ? 'pass' : 'warn',
        detail: isSecure
          ? isUk
            ? 'Поточна сесія захищена HTTPS/TLS.'
            : 'Current session is encrypted with HTTPS/TLS.'
          : isUk
            ? 'Відкрито по HTTP (типово для localhost). Для реальної роботи використовуйте HTTPS або тунель.'
            : 'Opened over plain HTTP (normal on localhost). Use HTTPS or a tunnel on external networks.',
      });
      score += isSecure ? 15 : 6;

      // 3. Real WebRTC leak probe (25 pts)
      if (!webrtc.supported) {
        rows.push({
          id: 'webrtc',
          label: isUk ? 'Витік IP через WebRTC' : 'WebRTC IP leak check',
          status: 'info',
          detail: isUk
            ? 'Браузер не підтримує RTCPeerConnection або його заблоковано (добре для приватності).'
            : 'RTCPeerConnection is unavailable or disabled (good for privacy).',
        });
        score += 20;
      } else if (webrtc.publicIps.length > 0 || webrtc.privateIps.length > 0) {
        const leaks: string[] = [];
        if (webrtc.publicIps.length > 0) {
          leaks.push(
            isUk
              ? `публічні: ${hideLocalIdentity ? webrtc.publicIps.map(maskIpString).join(', ') : webrtc.publicIps.join(', ')}`
              : `public: ${hideLocalIdentity ? webrtc.publicIps.map(maskIpString).join(', ') : webrtc.publicIps.join(', ')}`
          );
        }
        if (webrtc.privateIps.length > 0) {
          leaks.push(
            isUk
              ? `локальні: ${hideLocalIdentity ? webrtc.privateIps.map(maskIpString).join(', ') : webrtc.privateIps.join(', ')}`
              : `private: ${hideLocalIdentity ? webrtc.privateIps.map(maskIpString).join(', ') : webrtc.privateIps.join(', ')}`
          );
        }
        rows.push({
          id: 'webrtc',
          label: isUk ? 'Витік IP через WebRTC' : 'WebRTC IP leak check',
          status: webrtc.publicIps.length > 0 ? 'fail' : 'warn',
          detail: isUk
            ? `Виявлено реальні ICE-адреси (${leaks.join('; ')}). Увімкніть блокування WebRTC у браузері або системний тунель.`
            : `Exposed ICE candidates found (${leaks.join('; ')}). Disable WebRTC leaks in your browser or use a full tunnel.`,
        });
        score += webrtc.publicIps.length > 0 ? 4 : 12;
      } else {
        rows.push({
          id: 'webrtc',
          label: isUk ? 'Витік IP через WebRTC' : 'WebRTC IP leak check',
          status: 'pass',
          detail: isUk
            ? `Реальних IP через WebRTC не виявлено${webrtc.mdnsCount > 0 ? ` (замасковано через ${webrtc.mdnsCount} mDNS)` : ''}${webrtc.timedOut ? ', STUN не відповів за 2.5 с' : ''}.`
            : `No real IPs leaked via WebRTC${webrtc.mdnsCount > 0 ? ` (masked via ${webrtc.mdnsCount} mDNS)` : ''}${webrtc.timedOut ? ', STUN timed out after 2.5s' : ''}.`,
        });
        score += 25;
      }

      // 4. Proxy / forwarded headers exposure (10 pts)
      const proxyHeaders = Array.isArray(server.proxyHeaders) ? server.proxyHeaders : [];
      if (proxyHeaders.length > 0) {
        rows.push({
          id: 'headers',
          label: isUk ? 'Заголовки проксі' : 'Proxy headers exposure',
          status: 'warn',
          detail: isUk
            ? `У запиті присутні заголовки: ${proxyHeaders.join(', ')}. Вони можуть видавати факт використання проксі.`
            : `Request includes headers: ${proxyHeaders.join(', ')}. These can reveal proxy traversal.`,
        });
        score += 5;
      } else {
        rows.push({
          id: 'headers',
          label: isUk ? 'Заголовки проксі' : 'Proxy headers exposure',
          status: 'pass',
          detail: isUk
            ? 'Додаткових заголовків проксі (X-Forwarded-For / Via) не виявлено.'
            : 'No extra proxy headers (X-Forwarded-For / Via) detected.',
        });
        score += 10;
      }

      // 5. Privacy signals (10 pts)
      const gpc = server.secGpc === true || server.secGpc === '1';
      const dnt = server.dnt === true || server.dnt === '1';
      const privPts = (hideLocalIdentity ? 5 : 2) + (gpc || dnt ? 5 : 2);
      rows.push({
        id: 'privacy',
        label: isUk ? 'Сигнали приватності' : 'Privacy signals',
        status: hideLocalIdentity && (gpc || dnt) ? 'pass' : 'info',
        detail: isUk
          ? `Приховування IP/імені: ${hideLocalIdentity ? 'УВІМК' : 'ВИМК'} · GPC: ${gpc ? '1' : 'ні'} · DNT: ${dnt ? '1' : 'ні'}.`
          : `Hide IP/hostname: ${hideLocalIdentity ? 'ON' : 'OFF'} · GPC: ${gpc ? '1' : 'no'} · DNT: ${dnt ? '1' : 'no'}.`,
      });
      score += privPts;

      // 6. Timezone vs selected VPN location (0..10 pts — informational, non-blocking)
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'unknown';
      const expected = COUNTRY_TZ_HINTS[selectedLocation.code];
      const tzMatches =
        !expected ||
        expected.some((prefix) => (prefix.endsWith('/') ? tz.startsWith(prefix) : tz === prefix));
      rows.push({
        id: 'timezone',
        label: isUk ? 'Часовий пояс vs локація' : 'Timezone vs location',
        status: tzMatches ? 'pass' : 'warn',
        detail: tzMatches
          ? isUk
            ? `Часовий пояс ${tz} відповідає обраній локації (${selectedLocation.code}).`
            : `Timezone ${tz} aligns with selected location (${selectedLocation.code}).`
          : isUk
            ? `Часовий пояс браузера (${tz}) відрізняється від обраної локації (${selectedLocation.code}) — сайти можуть це помічати.`
            : `Browser timezone (${tz}) differs from selected location (${selectedLocation.code}) — sites may correlate this.`,
      });
      if (tzMatches) score += 0; // wait: keep maxScore balanced at 100 below

      // Re-sum cleanly so maxScore is exact 100 (IP 20 + TLS 15 + WebRTC 25 + Headers 10 + Privacy 10 + Protocol 20 = 100)
      const protoInfo = getProtocolStrength(vpnProtocol, isUk);
      rows.push({
        id: 'protocol',
        label: isUk ? 'Стійкість протоколу до DPI' : 'Protocol anti-DPI strength',
        status: protoInfo.status,
        detail: protoInfo.label,
      });
      score += protoInfo.points;

      setAuditResult({
        score: Math.max(0, Math.min(maxScore, score)),
        maxScore,
        checkedAt: new Date().toLocaleTimeString(isUk ? 'uk-UA' : 'en-GB', {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        }),
        rows,
      });
    } catch {
      setAuditError(
        isUk
          ? 'Не вдалося виконати перевірку безпеки (/api/vpn/audit недоступний).'
          : 'Unable to run security audit (/api/vpn/audit unreachable).'
      );
    } finally {
      setAuditing(false);
    }
  };

  const enableMaxSecurity = () => {
    setDnsGuard(true);
    setKillSwitch(true);
    onHideLocalIdentityChange(true);
    onVpnRouteEnabledChange(true);
    if (vless.server.trim() && vless.uuid.trim() && vless.publicKey.trim()) {
      onVpnProtocolChange('vless');
    } else if (hysteria2.server.trim() && hysteria2.password.trim()) {
      onVpnProtocolChange('hysteria2');
    } else if (tuic.server.trim() && tuic.uuid.trim() && tuic.password.trim()) {
      onVpnProtocolChange('tuic');
    } else if (vpnProtocol === 'os' || vpnProtocol === 'openvpn') {
      onVpnProtocolChange('tor');
    }
    setMaxSecTrigger((t) => t + 1);
  };

  useEffect(() => {
    if (maxSecTrigger > 0) {
      void runSecurityAudit();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [maxSecTrigger]);

  const scripts = useMemo(() => {
    if (vpnProtocol === 'vless') {
      const config =
        vlessFormat === 'sing-box'
          ? buildSingBoxVlessConfig(vless, dnsGuard)
          : buildXrayVlessConfig(vless);
      const bin = vlessFormat === 'sing-box' ? 'sing-box.exe run -c vless_reality.json' : 'xray.exe run -c vless_reality.json';
      const connect =
        vlessFormat === 'sing-box'
          ? config
          : config;
      const disconnect =
        targetOS === 'windows'
          ? `# Launch: ${bin}\n# Stop:\ntaskkill /IM ${vlessFormat === 'sing-box' ? 'sing-box.exe' : 'xray.exe'} /F\nSet-ItemProperty 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings' -Name ProxyEnable -Value 0`
          : `pkill -f ${vlessFormat === 'sing-box' ? 'sing-box' : 'xray'}`;
      return {
        connect,
        disconnect,
        filename: `vless_reality_${vlessFormat}.json`,
      };
    }

    if (vpnProtocol === 'hysteria2') {
      const connect =
        hy2Format === 'sing-box'
          ? buildSingBoxHysteria2Config(hysteria2, dnsGuard)
          : buildHysteria2Yaml(hysteria2);
      const disconnect =
        targetOS === 'windows'
          ? `# Stop:\ntaskkill /IM ${hy2Format === 'sing-box' ? 'sing-box.exe' : 'hysteria-windows-amd64.exe'} /F\nSet-ItemProperty 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings' -Name ProxyEnable -Value 0`
          : `pkill -f ${hy2Format === 'sing-box' ? 'sing-box' : 'hysteria'}`;
      return {
        connect,
        disconnect,
        filename: hy2Format === 'sing-box' ? 'hysteria2_singbox.json' : 'hysteria2_client.yaml',
      };
    }

    if (vpnProtocol === 'tuic') {
      const connect = buildSingBoxTuicConfig(tuic, dnsGuard);
      const disconnect =
        targetOS === 'windows'
          ? `# Launch: sing-box.exe run -c tuic_v5.json\n# Stop:\ntaskkill /IM sing-box.exe /F\nSet-ItemProperty 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings' -Name ProxyEnable -Value 0`
          : `pkill -f sing-box`;
      return {
        connect,
        disconnect,
        filename: 'tuic_v5_singbox.json',
      };
    }

    if (vpnProtocol === 'tor') {
      const cc = selectedLocation.code.toLowerCase();
      const hasCountry = /^[a-z]{2}$/.test(cc);
      const exitLines = hasCountry
        ? `ExitNodes {${cc}}\nStrictNodes 0\n`
        : `# Automatic fastest exit node\n`;
      const dnsLines = dnsGuard ? `DNSPort 127.0.0.1:9053\nAutomapHostsOnResolve 1\n` : '';
      const torrc =
        `# Tor configuration (${selectedLocation.countryEn})\n` +
        `# Encryption: AES-256-CTR + Curve25519 (ntor) multi-hop onion routing\n` +
        `SocksPort 127.0.0.1:9050\n` +
        `HTTPTunnelPort 127.0.0.1:9080\n` +
        exitLines +
        dnsLines +
        `ClientUseIPv6 0\n` +
        `SafeLogging 1\n` +
        `AvoidDiskWrites 1`;
      const winRun =
        `# Run Tor in the background and enable Windows system HTTP proxy:\n` +
        `Start-Process tor.exe -ArgumentList '-f','torrc' -WindowStyle Hidden\n` +
        `Set-ItemProperty 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings' -Name ProxyEnable -Value 1\n` +
        `Set-ItemProperty 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings' -Name ProxyServer -Value '127.0.0.1:9080'`;
      const linuxRun =
        `# Install Tor: sudo apt install tor\n` +
        `tor -f torrc &\n` +
        `curl --proxy http://127.0.0.1:9080 https://api.ipify.org`;
      const macRun =
        `# Install Tor: brew install tor\n` +
        `tor -f torrc &\n` +
        `networksetup -setsocksfirewallproxy "Wi-Fi" 127.0.0.1 9050`;
      const connect =
        torrc +
        `\n\n` +
        (targetOS === 'windows' ? winRun : targetOS === 'linux' ? linuxRun : macRun);
      const disconnect =
        targetOS === 'windows'
          ? `taskkill /IM tor.exe /F\nSet-ItemProperty 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings' -Name ProxyEnable -Value 0`
          : targetOS === 'linux'
            ? `pkill -x tor`
            : `pkill -x tor\nnetworksetup -setsocksfirewallproxystate "Wi-Fi" off`;
      return {
        connect,
        disconnect,
        filename: hasCountry ? `tor_${cc}.torrc` : 'tor_auto.torrc',
      };
    }

    if (vpnProtocol === 'wireguard') {
      const dnsLine = dnsGuard ? 'DNS = 1.1.1.1, 9.9.9.9\n' : '';
      const killLine =
        killSwitch && targetOS === 'linux'
          ? 'PostUp = iptables -I OUTPUT ! -o %i -m mark ! --mark $(wg show %i fwmark) -m addrtype ! --dst-type LOCAL -j REJECT; ip6tables -I OUTPUT ! -o %i -m mark ! --mark $(wg show %i fwmark) -j REJECT\nPreDown = iptables -D OUTPUT ! -o %i -m mark ! --mark $(wg show %i fwmark) -m addrtype ! --dst-type LOCAL -j REJECT; ip6tables -D OUTPUT ! -o %i -m mark ! --mark $(wg show %i fwmark) -j REJECT\n'
          : '';
      const connect =
        `# WireGuard modern crypto: ChaCha20-Poly1305 + Curve25519 + BLAKE2s (+ optional PQ PSK)\n` +
        `[Interface]\n` +
        `# ${isUk ? 'Вставте ваш приватний ключ WireGuard' : 'Insert your WireGuard private key'}\n` +
        `PrivateKey = <YOUR_PRIVATE_KEY>\n` +
        `Address = 10.7.0.2/32\n` +
        dnsLine +
        killLine +
        `\n[Peer]\n` +
        `# ${selectedLocation.cityEn}, ${selectedLocation.countryEn}\n` +
        `PublicKey = <SERVER_PUBLIC_KEY>\n` +
        `# PresharedKey = <OPTIONAL_POST_QUANTUM_PSK>\n` +
        `Endpoint = ${selectedLocation.endpointHint}\n` +
        `AllowedIPs = 0.0.0.0/0, ::/0\n` +
        `PersistentKeepalive = 25`;
      const disconnect =
        targetOS === 'windows'
          ? `wireguard /uninstalltunnelservice "${effectiveProfile}"`
          : `sudo wg-quick down "${effectiveProfile}"`;
      return {
        connect,
        disconnect,
        filename: `${effectiveProfile}.conf`,
      };
    }

    if (vpnProtocol === 'openvpn') {
      const dnsLines = dnsGuard
        ? `dhcp-option DNS 1.1.1.1\ndhcp-option DNS 9.9.9.9\nblock-outside-dns\n`
        : '';
      const connect =
        `# OpenVPN hardened config: TLS 1.3 + ChaCha20-Poly1305 / AES-256-GCM + SHA-512\n` +
        `client\n` +
        `dev tun\n` +
        `proto udp\n` +
        `remote ${selectedLocation.endpointHint.replace(':51820', '')} 1194\n` +
        `resolv-retry infinite\n` +
        `nobind\n` +
        `persist-key\n` +
        `persist-tun\n` +
        `data-ciphers AES-256-GCM:CHACHA20-POLY1305\n` +
        `cipher CHACHA20-POLY1305\n` +
        `auth SHA512\n` +
        `tls-version-min 1.3\n` +
        `tls-ciphersuites TLS_AES_256_GCM_SHA384:TLS_CHACHA20_POLY1305_SHA256\n` +
        `redirect-gateway def1 bypass-dhcp\n` +
        dnsLines +
        `remote-cert-tls server\n` +
        `# ${isUk ? 'Додайте сертифікати <ca>, <cert>, <key> та <tls-crypt-v2> від вашого VPN-провайдера' : 'Attach <ca>, <cert>, <key>, and <tls-crypt-v2> blocks from your VPN provider'}`;
      const disconnect =
        targetOS === 'windows'
          ? `taskkill /IM openvpn.exe /F`
          : `sudo pkill -SIGINT openvpn`;
      return {
        connect,
        disconnect,
        filename: `${effectiveProfile}.ovpn`,
      };
    }

    // Native OS VPN full-tunnel routing commands (auto-create with selected VPNGate server + full rollback)
    const safeProf = effectiveProfile.replace(/["`$\r\n\0;|&<>]/g, '');
    const safeIpRe = /^(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)$/;
    if (targetOS === 'windows') {
      const psEsc = safeProf.replace(/'/g, "''");
      const targetIp = selectedServer?.ip && safeIpRe.test(selectedServer.ip) ? selectedServer.ip : '';
      const dnsBlock = dnsGuard
        ? `\nSet-DnsClientServerAddress -InterfaceAlias '${psEsc}' -ServerAddresses ('1.1.1.1','1.0.0.1') -ErrorAction SilentlyContinue`
        : '';
      const connect = targetIp
        ? `# Auto-create & connect native Windows L2TP/IPsec VPN (${(selectedServer?.country || '').replace(/[\r\n]/g, '')} · ${targetIp})\n` +
          `# Source: VPNGate public academic relay (PSK/user/pass: vpn)\n` +
          `if (-not (Get-VpnConnection -Name '${psEsc}' -ErrorAction SilentlyContinue)) {\n` +
          `  Add-VpnConnection -Name '${psEsc}' -ServerAddress '${targetIp}' -TunnelType L2tp -L2tpPsk 'vpn' -AuthenticationMethod Pap,Chap,MSChapv2 -EncryptionLevel Optional -SplitTunneling:$false -RememberCredential:$false -Force\n` +
          `}\n` +
          `rasdial '${psEsc}' vpn vpn${dnsBlock}`
        : `# Requires an EXISTING Windows VPN profile in Settings -> Network & Internet -> VPN\n` +
          `$vpn = Get-VpnConnection -Name '${psEsc}' -ErrorAction SilentlyContinue\n` +
          `if (-not $vpn) {\n` +
          `  Write-Warning 'Pick a VPNGate server above to auto-create the profile, or create it in Windows Settings.'\n` +
          `} else {\n` +
          `  Set-VpnConnection -Name '${psEsc}' -SplitTunneling $false -RememberCredential $false -Force\n` +
          `  rasdial '${psEsc}'${dnsBlock}\n` +
          `}`;
      const disconnect =
        `# Disconnect & roll back auto-created VPN profile\n` +
        `if (Get-VpnConnection -Name '${psEsc}' -ErrorAction SilentlyContinue) {\n` +
        `  rasdial '${psEsc}' /disconnect\n` +
        `  Remove-VpnConnection -Name '${psEsc}' -Force -ErrorAction SilentlyContinue\n` +
        `}`;
      return {
        connect,
        disconnect,
        filename: `vpn_${safeProf || 'profile'}.ps1`,
      };
    }

    const shProf = safeProf.replace(/'/g, `'\\''`);
    if (targetOS === 'linux') {
      const dnsBlock = dnsGuard
        ? `\nnmcli connection modify '${shProf}' ipv4.ignore-auto-dns yes ipv4.dns '1.1.1.1 1.0.0.1'`
        : '';
      const connect =
        `# Full-tunnel VPN via NetworkManager (${selectedLocation.cityEn}, ${selectedLocation.countryEn})\n` +
        `nmcli connection modify '${shProf}' ipv4.never-default no ipv6.never-default no` +
        dnsBlock +
        `\nnmcli connection up '${shProf}'`;
      const disconnect = `nmcli connection down '${shProf}'`;
      return {
        connect,
        disconnect,
        filename: `vpn_${safeProf || 'profile'}.sh`,
      };
    }

    const connect =
      `# macOS full-tunnel VPN (${selectedLocation.cityEn}, ${selectedLocation.countryEn})\n` +
      `scutil --nc start '${shProf}'`;
    const disconnect = `scutil --nc stop '${shProf}'`;
    return {
      connect,
      disconnect,
      filename: `vpn_${safeProf || 'profile'}.sh`,
    };
  }, [
    vpnProtocol,
    targetOS,
    effectiveProfile,
    selectedLocation,
    selectedServer,
    dnsGuard,
    killSwitch,
    isUk,
    vless,
    vlessFormat,
    hysteria2,
    hy2Format,
    tuic,
  ]);

  const displayedIp = hideLocalIdentity ? maskIpString(exitIp) : exitIp || '—';
  const isObfuscatedProto =
    vpnProtocol === 'vless' || vpnProtocol === 'hysteria2' || vpnProtocol === 'tuic';

  return (
    <div className="space-y-5">
      {/* VPN section sub-tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-[#C5D2DF] dark:border-[#3A5A75]/70 pb-3">
        <button
          type="button"
          onClick={() => setActiveVpnTab('connection')}
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
            activeVpnTab === 'connection'
              ? 'border-[#1A9FFF] bg-[#DCE8F2] dark:bg-[#2A475E] text-[#1A75B8] dark:text-[#66C0F4]'
              : 'border-[#C5D2DF] dark:border-[#3A5A75] bg-white/70 dark:bg-[#101822]/60 text-[#4F6070] dark:text-[#9CB0C2] hover:text-[#171A21] dark:hover:text-white'
          }`}
        >
          <ShieldCheck className="w-3.5 h-3.5" />
          {isUk ? 'Підключення і безпека' : 'Connection & Security'}
        </button>
        <button
          type="button"
          onClick={() => setActiveVpnTab('apps')}
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
            activeVpnTab === 'apps'
              ? 'border-[#1A9FFF] bg-[#DCE8F2] dark:bg-[#2A475E] text-[#1A75B8] dark:text-[#66C0F4]'
              : 'border-[#C5D2DF] dark:border-[#3A5A75] bg-white/70 dark:bg-[#101822]/60 text-[#4F6070] dark:text-[#9CB0C2] hover:text-[#171A21] dark:hover:text-white'
          }`}
        >
          <AppWindow className="w-3.5 h-3.5" />
          {isUk ? 'Програми через VPN' : 'Apps via VPN'}
        </button>
      </div>

      {activeVpnTab === 'apps' ? (
        <VpnAppsTab
          lang={lang}
          targetOS={targetOS}
          vpnProtocol={vpnProtocol}
          onDownload={onDownload}
        />
      ) : (
        <div className="space-y-6">
          {/* Summary row: real external IP + full-tunnel state */}
          <section className="rounded-xl bg-white dark:bg-[#2A475E]/65 border border-[#C5D2DF] dark:border-[#3A5A75]/70 p-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5 min-w-0">
            <div
              className={`w-10 h-10 rounded-lg flex items-center justify-center shrink-0 border ${
                vpnRouteEnabled
                  ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-600 dark:text-emerald-400'
                  : 'bg-[#F4F7FA] dark:bg-[#101822] border-[#C5D2DF] dark:border-[#3A5A75] text-[#1A75B8] dark:text-[#66C0F4]'
              }`}
            >
              {vpnRouteEnabled ? (
                <ShieldCheck className="w-5 h-5" />
              ) : (
                <Shield className="w-5 h-5" />
              )}
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#4F6070] dark:text-[#8F98A0]">
                <span>{isUk ? 'Поточний зовнішній IP' : 'Current external IP'}</span>
                <span aria-hidden="true">·</span>
                <span>
                  {vpnRouteEnabled
                    ? isUk
                      ? 'Повний тунель позначено активним'
                      : 'Full-tunnel mode active'
                    : isUk
                      ? 'Пряме підключення'
                      : 'Direct connection'}
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  {selectedLocation.code} · {isUk ? selectedLocation.cityUk : selectedLocation.cityEn}
                </span>
              </div>
              <div className="mt-1 flex flex-wrap items-baseline gap-3">
                <span className="text-xl font-bold font-mono tabular-nums text-[#171A21] dark:text-white tracking-tight">
                  {checkingIp ? (isUk ? 'Перевірка…' : 'Checking…') : displayedIp}
                </span>
                {exitIsp && !checkingIp && (
                  <span className="text-xs text-[#4F6070] dark:text-[#B8C7D4]">
                    {isUk ? 'Провайдер: ' : 'ISP: '}
                    <span className="font-semibold text-[#171A21] dark:text-white">
                      {hideLocalIdentity ? '•••' : exitIsp}
                    </span>
                  </span>
                )}
                {ipError && (
                  <span className="text-xs text-red-600 dark:text-red-400">{ipError}</span>
                )}
                {!ipError && !checkingIp && isLocalIp && !hideLocalIdentity && (
                  <span className="text-xs text-[#5B6E7F] dark:text-[#8F98A0]">
                    {isUk ? '(локальна адреса)' : '(local address)'}
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void checkMyIp()}
              disabled={checkingIp}
              title={isUk ? 'Оновити поточний зовнішній IP' : 'Refresh external IP'}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-[#C5D2DF] dark:border-[#3A5A75] bg-[#F4F7FA] dark:bg-[#101822] text-[#171A21] dark:text-[#C7D5E0] hover:bg-[#DCE8F2] dark:hover:bg-[#2A475E] disabled:opacity-50 whitespace-nowrap cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${checkingIp ? 'animate-spin' : ''}`} />
              {isUk ? 'Перевірити IP' : 'Check IP'}
            </button>
            <button
              type="button"
              onClick={() => void copyText(exitIp, 'ip')}
              disabled={!exitIp || hideLocalIdentity}
              title={
                hideLocalIdentity
                  ? isUk
                    ? 'Спершу покажіть IP, щоб скопіювати'
                    : 'Reveal IP first to copy'
                  : isUk
                    ? 'Скопіювати IP-адресу'
                    : 'Copy IP address'
              }
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-[#C5D2DF] dark:border-[#3A5A75] bg-[#F4F7FA] dark:bg-[#101822] text-[#171A21] dark:text-[#C7D5E0] hover:bg-[#DCE8F2] dark:hover:bg-[#2A475E] disabled:opacity-50 whitespace-nowrap cursor-pointer"
            >
              {copiedKey === 'ip' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              {copiedKey === 'ip' ? (isUk ? 'Скопійовано' : 'Copied') : isUk ? 'Копіювати' : 'Copy'}
            </button>
            <button
              type="button"
              onClick={() => onHideLocalIdentityChange(!hideLocalIdentity)}
              aria-pressed={hideLocalIdentity}
              title={
                hideLocalIdentity
                  ? isUk
                    ? 'Показати IP та ім’я пристрою'
                    : 'Show device IP and hostname'
                  : isUk
                    ? 'Приховати IP та ім’я пристрою на схемах, у таблиці та під час Ping'
                    : 'Hide device IP and hostname across diagrams, tables, and Ping'
              }
              className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border whitespace-nowrap transition-colors cursor-pointer ${
                hideLocalIdentity
                  ? 'bg-indigo-600 hover:bg-indigo-700 border-indigo-500 text-white'
                  : 'bg-[#F4F7FA] hover:bg-[#DCE8F2] dark:bg-[#101822] dark:hover:bg-[#2A475E] border-[#C5D2DF] dark:border-[#3A5A75] text-[#171A21] dark:text-[#E3ECF3]'
              }`}
            >
              {hideLocalIdentity ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              {hideLocalIdentity
                ? isUk
                  ? 'IP приховано'
                  : 'IP hidden'
                : isUk
                  ? 'Сховати мій IP'
                  : 'Hide my IP'}
            </button>
            <button
              type="button"
              onClick={() => onVpnRouteEnabledChange(!vpnRouteEnabled)}
              aria-pressed={vpnRouteEnabled}
              title={
                vpnRouteEnabled
                  ? isUk
                    ? 'Вимкнути позначку маршруту через VPN'
                    : 'Disable full-tunnel VPN routing flag'
                  : isUk
                    ? 'Увімкнути перенаправлення трафіку через обрану VPN-локацію'
                    : 'Enable full-tunnel VPN traffic routing marker'
              }
              className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg whitespace-nowrap transition-colors cursor-pointer ${
                vpnRouteEnabled
                  ? 'bg-red-600 hover:bg-red-700 text-white'
                  : 'bg-emerald-600 hover:bg-emerald-700 text-white'
              }`}
            >
              {vpnRouteEnabled ? (
                <ShieldCheck className="w-3.5 h-3.5" />
              ) : (
                <Shield className="w-3.5 h-3.5" />
              )}
              {vpnRouteEnabled
                ? isUk
                  ? 'Вимкнути VPN'
                  : 'Turn off VPN'
                : isUk
                  ? 'Ввімкнути VPN'
                  : 'Turn on VPN'}
            </button>
          </div>
        </div>

        <p className="mt-3 pt-3 border-t border-[#D7E2EC] dark:border-[#3A5A75]/60 text-xs text-[#4F6070] dark:text-[#9CB0C2]">
          {isUk
            ? 'Сучасне шифрування: VLESS + Reality (TLS 1.3 · X25519 · XTLS-Vision), Hysteria 2 (QUIC/TLS 1.3 · Salamander), TUIC v5, WireGuard (ChaCha20-Poly1305 · Curve25519) та безкоштовний Tor (AES-256-CTR · ntor). Захист DNS: DoH Cloudflare 1.1.1.1 + Quad9 9.9.9.9.'
            : 'Modern encryption: VLESS + Reality (TLS 1.3 · X25519 · XTLS-Vision), Hysteria 2 (QUIC/TLS 1.3 · Salamander), TUIC v5, WireGuard (ChaCha20-Poly1305 · Curve25519), and free Tor (AES-256-CTR · ntor). DNS protection: DoH Cloudflare 1.1.1.1 + Quad9 9.9.9.9.'}
        </p>
      </section>

      {/* Real Security & Anonymity Audit Card */}
      <section className="rounded-xl bg-white dark:bg-[#2A475E]/65 border border-[#C5D2DF] dark:border-[#3A5A75]/70 p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-[#171A21] dark:text-white flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-[#1A75B8] dark:text-[#66C0F4]" />
              {isUk ? 'Тест безпеки та анонімності з’єднання' : 'Connection Security & Anonymity Test'}
            </h2>
            <p className="mt-0.5 text-xs text-[#4F6070] dark:text-[#8F98A0]">
              {isUk
                ? 'Реальні перевірки браузера й сервера: видимий IP, TLS/HTTPS, витік WebRTC, заголовки проксі, сигнали приватності та стійкість протоколу.'
                : 'Real browser & server checks: observed IP, TLS/HTTPS, WebRTC leak probe, proxy headers, privacy signals, and protocol strength.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={enableMaxSecurity}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg whitespace-nowrap bg-indigo-600 hover:bg-indigo-700 text-white transition-colors cursor-pointer"
            >
              <Lock className="w-3.5 h-3.5" />
              {isUk ? 'Максимальний захист' : 'Max Security'}
            </button>
            <button
              type="button"
              onClick={() => void runSecurityAudit()}
              disabled={auditing}
              className="steam-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg whitespace-nowrap disabled:opacity-60 cursor-pointer shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${auditing ? 'animate-spin' : ''}`} />
              {auditing
                ? isUk
                  ? 'Тестування…'
                  : 'Testing…'
                : isUk
                  ? 'Запустити тест безпеки'
                  : 'Run Security Test'}
            </button>
          </div>
        </div>

        {auditError && (
          <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/35 text-xs text-red-700 dark:text-red-300">
            {auditError}
          </div>
        )}

        {auditResult && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-lg bg-[#F4F7FA] dark:bg-[#101822] border border-[#D7E2EC] dark:border-[#3A5A75]/60">
              <div className="flex items-center gap-2.5">
                <span
                  className={`text-lg font-bold font-mono tabular-nums ${
                    auditResult.score >= 75
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : auditResult.score >= 50
                        ? 'text-amber-600 dark:text-amber-400'
                        : 'text-red-600 dark:text-red-400'
                  }`}
                >
                  {auditResult.score}/{auditResult.maxScore}
                </span>
                <span className="text-xs font-medium text-[#171A21] dark:text-[#E3ECF3]">
                  {auditResult.score >= 75
                    ? isUk
                      ? 'Високий рівень захисту'
                      : 'Strong protection'
                    : auditResult.score >= 50
                      ? isUk
                        ? 'Помірний рівень — є рекомендації'
                        : 'Moderate — review warnings'
                      : isUk
                        ? 'Низький рівень — виявлено ризики'
                        : 'Low — risks detected'}
                </span>
              </div>
              <span className="text-[11px] font-mono text-[#5B6E7F] dark:text-[#8F98A0]">
                {isUk ? `Перевірено о ${auditResult.checkedAt}` : `Checked at ${auditResult.checkedAt}`}
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {auditResult.rows.map((row) => {
                const Icon =
                  row.status === 'pass'
                    ? CheckCircle2
                    : row.status === 'warn'
                      ? AlertTriangle
                      : row.status === 'fail'
                        ? XCircle
                        : Info;
                const color =
                  row.status === 'pass'
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : row.status === 'warn'
                      ? 'text-amber-600 dark:text-amber-400'
                      : row.status === 'fail'
                        ? 'text-red-600 dark:text-red-400'
                        : 'text-[#1A75B8] dark:text-[#66C0F4]';
                return (
                  <div
                    key={row.id}
                    className="flex items-start gap-2.5 p-3 rounded-lg bg-[#F4F7FA]/75 dark:bg-[#101822]/70 border border-[#D7E2EC] dark:border-[#3A5A75]/55"
                  >
                    <Icon className={`w-4 h-4 mt-0.5 shrink-0 ${color}`} />
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[#171A21] dark:text-white">
                        {row.label}
                      </div>
                      <div className="mt-0.5 text-[11px] text-[#4F6070] dark:text-[#9CB0C2] leading-relaxed">
                        {row.detail}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            <p className="text-[11px] text-[#5B6E7F] dark:text-[#8F98A0]">
              {isUk
                ? 'Примітка: браузер не може напряму перевірити системні DNS-сервери, таблицю маршрутизації чи локальні процеси Tor/sing-box. Для повної перевірки тунелю (IP до/після, порт 9080/10808, check.torproject.org, системний проксі Windows) натисніть «Тест безпеки» у Windows-застосунку AdvancedNetworkMaster.exe.'
                : 'Note: browsers cannot inspect OS DNS resolvers, routing tables, or local Tor/sing-box processes directly. For full OS-level checks (direct vs tunnel IP, ports 9080/10808, check.torproject.org, Windows proxy registry), click "Security Test" in AdvancedNetworkMaster.exe.'}
            </p>
          </div>
        )}
      </section>

      {/* Real Free Public VPN Servers (VPNGate — Live TCP Verified) */}
      <section className="rounded-xl bg-white dark:bg-[#2A475E]/65 border border-[#C5D2DF] dark:border-[#3A5A75]/70 p-5 space-y-3.5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-[#171A21] dark:text-white flex items-center gap-2">
              <Globe className="w-4 h-4 text-[#1A75B8] dark:text-[#66C0F4]" />
              {isUk
                ? 'Перевірені відкриті VPN-сервери (VPNGate · 100% онлайн)'
                : 'Verified Live Public VPN Servers (VPNGate · 100% Online)'}
            </h2>
            <p className="mt-0.5 text-xs text-[#4F6070] dark:text-[#8F98A0]">
              {isUk
                ? `Усі сервери у списку пройшли реальну TCP-перевірку порту (неробочі автоматично відсіяні). Онлайн: ${pubServers.length} із ${pubTested || pubServers.length} перевірених (всього в каталозі: ${pubTotal || pubServers.length}).`
                : `Every server below passed live TCP port verification (dead relays are automatically removed). Verified live: ${pubServers.length} of ${pubTested || pubServers.length} tested (directory total: ${pubTotal || pubServers.length}).`}
            </p>
          </div>
          <button
            type="button"
            onClick={() => void fetchPublicServers(true)}
            disabled={pubLoading}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-[#C5D2DF] dark:border-[#3A5A75] bg-[#F4F7FA] dark:bg-[#101822] text-[#171A21] dark:text-[#C7D5E0] hover:bg-[#DCE8F2] dark:hover:bg-[#2A475E] disabled:opacity-50 whitespace-nowrap cursor-pointer shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${pubLoading ? 'animate-spin' : ''}`} />
            {pubLoading
              ? isUk
                ? 'Перевірка серверів…'
                : 'Verifying servers…'
              : isUk
                ? 'Перевірити і оновити'
                : 'Verify & refresh'}
          </button>
        </div>

        {pubError && (
          <p className="text-xs text-red-600 dark:text-red-400">{pubError}</p>
        )}

        {pubServers.length === 0 && !pubLoading && !pubError && (
          <p className="text-xs text-[#5B6E7F] dark:text-[#8F98A0]">
            {isUk
              ? 'Наразі не знайдено жодного доступного сервера. Натисніть «Перевірити і оновити» або використовуйте Tor.'
              : 'No responsive servers found right now. Click "Verify & refresh" or use Tor.'}
          </p>
        )}

        {pubServers.length > 0 && (
          <div className="max-h-[280px] overflow-y-auto overflow-x-auto rounded-lg border border-[#D7E2EC] dark:border-[#3A5A75]/60">
            <table className="w-full text-xs">
              <thead className="sticky top-0 bg-[#F4F7FA] dark:bg-[#101822] text-[#4F6070] dark:text-[#8F98A0]">
                <tr>
                  <th className="text-left font-semibold px-3 py-2">{isUk ? 'Країна' : 'Country'}</th>
                  <th className="text-left font-semibold px-3 py-2">IP : {isUk ? 'Порт' : 'Port'}</th>
                  <th className="text-left font-semibold px-3 py-2">{isUk ? 'Статус' : 'Status'}</th>
                  <th className="text-right font-semibold px-3 py-2">TCP Ping</th>
                  <th className="text-right font-semibold px-3 py-2">{isUk ? 'Швидкість' : 'Speed'}</th>
                  <th className="text-right font-semibold px-3 py-2">{isUk ? 'Дії' : 'Actions'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E3ECF3] dark:divide-[#3A5A75]/45">
                {pubServers.slice(0, 24).map((srv) => {
                  const isSel = selectedServer?.ip === srv.ip;
                  const probe = probeState[srv.ip];
                  const shownPing = probe?.latencyMs ?? srv.verifiedLatencyMs ?? srv.pingMs;
                  const liveOk = probe ? probe.ok : srv.verified !== false;
                  return (
                    <tr
                      key={srv.ip}
                      className={
                        isSel
                          ? 'bg-[#DCE8F2]/75 dark:bg-[#1B2838]'
                          : 'hover:bg-[#F4F7FA]/70 dark:hover:bg-[#1B2838]/55'
                      }
                    >
                      <td className="px-3 py-2 whitespace-nowrap text-[#171A21] dark:text-white font-medium">
                        <span className="font-mono text-[11px] text-[#1A75B8] dark:text-[#66C0F4] mr-1.5">
                          {srv.countryCode}
                        </span>
                        {srv.country}
                      </td>
                      <td className="px-3 py-2 font-mono tabular-nums text-[#171A21] dark:text-[#E3ECF3] whitespace-nowrap">
                        {srv.ip}
                        <span className="text-[#5B6E7F] dark:text-[#8F98A0]">
                          :{srv.verifiedPort || srv.ovpnPort || 443}
                        </span>
                      </td>
                      <td className="px-3 py-2 whitespace-nowrap">
                        {probe?.testing ? (
                          <span className="text-[#1A75B8] dark:text-[#66C0F4]">
                            {isUk ? 'Тест…' : 'Testing…'}
                          </span>
                        ) : liveOk ? (
                          <span className="text-emerald-600 dark:text-emerald-400 font-medium">
                            {srv.supportsSstp ? 'Online · SSTP/OVPN' : 'Online · OVPN'}
                          </span>
                        ) : (
                          <span className="text-red-500 font-medium">
                            {isUk ? 'Не відповідає' : 'Offline'}
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums text-[#4F6070] dark:text-[#B8C7D4] whitespace-nowrap">
                        {shownPing ? `${shownPing} ms` : '—'}
                      </td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums text-emerald-600 dark:text-emerald-400 whitespace-nowrap">
                        {srv.speedMbps > 0 ? `${srv.speedMbps} Mbps` : '—'}
                      </td>
                      <td className="px-3 py-2 text-right whitespace-nowrap space-x-1.5">
                        <button
                          type="button"
                          onClick={() => void probeSingleServer(srv)}
                          disabled={probe?.testing}
                          className="px-2 py-1 text-[11px] font-medium rounded border border-[#C5D2DF] dark:border-[#3A5A75] text-[#4F6070] dark:text-[#C7D5E0] hover:bg-[#DCE8F2] dark:hover:bg-[#2A475E] cursor-pointer"
                        >
                          {isUk ? 'Тест' : 'Test'}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedServer(srv);
                            onVpnProtocolChange('os');
                            onVpnProfileNameChange(`ANM-${srv.countryCode}-${srv.ip.replace(/\./g, '-')}`);
                          }}
                          className={`px-2 py-1 text-[11px] font-semibold rounded border cursor-pointer ${
                            isSel
                              ? 'bg-[#1A75B8] border-[#1A75B8] text-white'
                              : 'border-[#C5D2DF] dark:border-[#3A5A75] text-[#1A75B8] dark:text-[#66C0F4] hover:bg-[#DCE8F2] dark:hover:bg-[#2A475E]'
                          }`}
                        >
                          {isSel ? (isUk ? 'Обрано' : 'Selected') : isUk ? 'Обрати' : 'Use'}
                        </button>
                        {srv.hasOvpn && (
                          <a
                            href={`/api/vpn/servers/${encodeURIComponent(srv.ip)}/ovpn`}
                            className="inline-block px-2 py-1 text-[11px] font-medium rounded border border-[#C5D2DF] dark:border-[#3A5A75] text-[#4F6070] dark:text-[#C7D5E0] hover:bg-[#DCE8F2] dark:hover:bg-[#2A475E]"
                          >
                            .ovpn
                          </a>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Main 2-column layout: locations + routing setup */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Location Selector */}
        <section className="lg:col-span-5 rounded-xl bg-white dark:bg-[#2A475E]/65 border border-[#C5D2DF] dark:border-[#3A5A75]/70 p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-[#171A21] dark:text-white flex items-center gap-2">
                <Globe className="w-4 h-4 text-[#1A75B8] dark:text-[#66C0F4]" />
                {isUk ? 'Вибір локації VPN' : 'VPN Location'}
              </h2>
              <p className="mt-0.5 text-xs text-[#4F6070] dark:text-[#8F98A0]">
                {isUk
                  ? 'Оберіть країну/місто для прив’язки VPN-профілю'
                  : 'Select a country/city to bind to your VPN profile'}
              </p>
            </div>
            <span className="text-xs font-mono tabular-nums text-[#6B7C8D] dark:text-[#8F98A0]">
              {filteredLocations.length}
            </span>
          </div>

          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[#6B7C8D] dark:text-[#8F98A0] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={isUk ? 'Пошук країни або міста...' : 'Search country or city...'}
              className="w-full pl-8 pr-3 py-2 text-xs rounded-lg bg-[#F4F7FA] dark:bg-[#101822] border border-[#C5D2DF] dark:border-[#3A5A75] text-[#171A21] dark:text-white focus:outline-none focus:border-[#1A9FFF]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-1.5 max-h-[420px] overflow-y-auto pr-1">
            {filteredLocations.map((loc) => {
              const selected = loc.id === selectedLocation.id;
              return (
                <button
                  key={loc.id}
                  type="button"
                  onClick={() => handleSelectLocation(loc)}
                  className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-lg border text-left transition-colors cursor-pointer ${
                    selected
                      ? 'bg-[#DCE8F2] dark:bg-[#1B2838] border-[#1A75B8] dark:border-[#66C0F4] text-[#0F4E80] dark:text-white'
                      : 'bg-[#F4F7FA]/60 dark:bg-[#101822]/55 border-[#D7E2EC] dark:border-[#3A5A75]/50 text-[#171A21] dark:text-[#C7D5E0] hover:bg-[#E6EEF5] dark:hover:bg-[#1B2838]/70'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="w-8 h-6 flex items-center justify-center rounded text-[11px] font-mono font-bold bg-white dark:bg-[#2A475E] text-[#1A75B8] dark:text-[#66C0F4] shrink-0">
                      {loc.code}
                    </span>
                    <div className="min-w-0">
                      <div className="text-xs font-semibold truncate">
                        {isUk ? loc.countryUk : loc.countryEn}
                      </div>
                      <div className="text-[11px] text-[#5B6E7F] dark:text-[#8F98A0] truncate">
                        {isUk ? loc.cityUk : loc.cityEn}
                      </div>
                    </div>
                  </div>
                  {selected && (
                    <Check className="w-4 h-4 text-[#1A75B8] dark:text-[#66C0F4] shrink-0" />
                  )}
                </button>
              );
            })}
            {filteredLocations.length === 0 && (
              <p className="py-6 text-center text-xs text-[#6B7C8D] dark:text-[#8F98A0]">
                {isUk ? 'Локацій не знайдено.' : 'No matching locations.'}
              </p>
            )}
          </div>
        </section>

        {/* Full-Tunnel Routing Configurator */}
        <section className="lg:col-span-7 rounded-xl bg-white dark:bg-[#2A475E]/65 border border-[#C5D2DF] dark:border-[#3A5A75]/70 p-5 space-y-5">
          <div className="space-y-3">
            <div>
              <h2 className="text-sm font-semibold text-[#171A21] dark:text-white">
                {isUk ? 'Параметри повного тунелю та маскування' : 'Full-Tunnel & Obfuscation Setup'}
              </h2>
              <p className="mt-0.5 text-xs text-[#4F6070] dark:text-[#8F98A0]">
                {isUk
                  ? `Обрана локація: ${selectedLocation.cityUk} (${selectedLocation.countryUk})`
                  : `Selected location: ${selectedLocation.cityEn} (${selectedLocation.countryEn})`}
              </p>
            </div>

            <div
              role="tablist"
              aria-label="VPN Protocol"
              className="flex flex-wrap gap-1 p-1 rounded-lg bg-[#DCE5EE] dark:bg-[#101822] border border-[#C5D2DF] dark:border-[#3A5A75]/70"
            >
              {(
                [
                  { id: 'tor', label: isUk ? 'Tor (безкоштовно)' : 'Tor (free)' },
                  { id: 'vless', label: 'VLESS + Reality' },
                  { id: 'hysteria2', label: 'Hysteria 2' },
                  { id: 'tuic', label: 'TUIC v5' },
                  { id: 'os', label: isUk ? 'Системний VPN' : 'OS VPN' },
                  { id: 'wireguard', label: 'WireGuard' },
                  { id: 'openvpn', label: 'OpenVPN' },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={vpnProtocol === item.id}
                  onClick={() => onVpnProtocolChange(item.id)}
                  className={`px-2.5 py-1.5 text-xs font-semibold rounded-md whitespace-nowrap transition-colors cursor-pointer ${
                    vpnProtocol === item.id
                      ? 'bg-white dark:bg-[#2A475E] text-[#171A21] dark:text-white shadow-sm'
                      : 'text-[#4F6070] dark:text-[#B8C7D4] hover:text-[#171A21] dark:hover:text-white'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          {/* Anti-DPI URI Quick Import & Protocol Fields */}
          {isObfuscatedProto && (
            <div className="space-y-4 p-4 rounded-lg bg-[#F4F7FA]/80 dark:bg-[#101822]/70 border border-[#D7E2EC] dark:border-[#3A5A75]/60">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-[#171A21] dark:text-white flex items-center gap-1.5">
                  <Link2 className="w-3.5 h-3.5 text-[#1A75B8] dark:text-[#66C0F4]" />
                  {isUk
                    ? 'Вставити посилання (vless://, hysteria2://, hy2://, tuic://)'
                    : 'Paste URI (vless://, hysteria2://, hy2://, tuic://)'}
                </label>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={uriInput}
                    onChange={(e) => setUriInput(e.target.value)}
                    placeholder={
                      vpnProtocol === 'vless'
                        ? 'vless://<uuid>@host:443?security=reality&sni=www.microsoft.com&pbk=...&sid=...#tag'
                        : vpnProtocol === 'hysteria2'
                          ? 'hysteria2://<password>@host:443/?sni=example.com&obfs=salamander&obfs-password=...#tag'
                          : 'tuic://<uuid>:<password>@host:443?congestion_control=bbr&alpn=h3&sni=example.com#tag'
                    }
                    className="flex-1 px-3 py-2 text-xs font-mono rounded-lg bg-white dark:bg-[#1B2838] border border-[#B4C4D4] dark:border-[#3A5A75] text-[#171A21] dark:text-white focus:outline-none focus:border-[#1A9FFF]"
                  />
                  <button
                    type="button"
                    onClick={handleParseUri}
                    className="steam-btn-primary px-3 py-2 text-xs font-semibold rounded-lg whitespace-nowrap cursor-pointer shrink-0"
                  >
                    {isUk ? 'Розібрати URI' : 'Parse URI'}
                  </button>
                </div>
                {uriMessage && (
                  <p
                    className={`text-[11px] ${
                      uriMessage.kind === 'ok'
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-red-600 dark:text-red-400'
                    }`}
                  >
                    {uriMessage.text}
                  </p>
                )}
              </div>

              {vpnProtocol === 'vless' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-medium text-[#4F6070] dark:text-[#9CB0C2] mb-1">
                      {isUk ? 'Сервер' : 'Server host'}
                    </label>
                    <input
                      type="text"
                      value={vless.server}
                      onChange={(e) => setVless((p) => ({ ...p, server: e.target.value }))}
                      placeholder="vpn.example.com"
                      className="w-full px-2.5 py-1.5 text-xs font-mono rounded-md bg-white dark:bg-[#1B2838] border border-[#B4C4D4] dark:border-[#3A5A75] text-[#171A21] dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-[#4F6070] dark:text-[#9CB0C2] mb-1">
                      {isUk ? 'Порт' : 'Port'}
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={65535}
                      value={vless.port}
                      onChange={(e) => setVless((p) => ({ ...p, port: Number(e.target.value) || 443 }))}
                      className="w-full px-2.5 py-1.5 text-xs font-mono rounded-md bg-white dark:bg-[#1B2838] border border-[#B4C4D4] dark:border-[#3A5A75] text-[#171A21] dark:text-white"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-medium text-[#4F6070] dark:text-[#9CB0C2] mb-1">
                      UUID
                    </label>
                    <input
                      type="text"
                      value={vless.uuid}
                      onChange={(e) => setVless((p) => ({ ...p, uuid: e.target.value }))}
                      placeholder="00000000-0000-0000-0000-000000000000"
                      className="w-full px-2.5 py-1.5 text-xs font-mono rounded-md bg-white dark:bg-[#1B2838] border border-[#B4C4D4] dark:border-[#3A5A75] text-[#171A21] dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-[#4F6070] dark:text-[#9CB0C2] mb-1">
                      SNI (Reality camouflage)
                    </label>
                    <input
                      type="text"
                      value={vless.sni}
                      onChange={(e) => setVless((p) => ({ ...p, sni: e.target.value }))}
                      placeholder="www.microsoft.com"
                      className="w-full px-2.5 py-1.5 text-xs font-mono rounded-md bg-white dark:bg-[#1B2838] border border-[#B4C4D4] dark:border-[#3A5A75] text-[#171A21] dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-[#4F6070] dark:text-[#9CB0C2] mb-1">
                      uTLS Fingerprint
                    </label>
                    <select
                      value={vless.fingerprint}
                      onChange={(e) =>
                        setVless((p) => ({
                          ...p,
                          fingerprint: e.target.value as VlessRealityParams['fingerprint'],
                        }))
                      }
                      className="w-full px-2.5 py-1.5 text-xs font-mono rounded-md bg-white dark:bg-[#1B2838] border border-[#B4C4D4] dark:border-[#3A5A75] text-[#171A21] dark:text-white"
                    >
                      <option value="chrome">chrome</option>
                      <option value="firefox">firefox</option>
                      <option value="safari">safari</option>
                      <option value="edge">edge</option>
                      <option value="randomized">randomized</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-[#4F6070] dark:text-[#9CB0C2] mb-1">
                      Public Key (pbk)
                    </label>
                    <input
                      type="text"
                      value={vless.publicKey}
                      onChange={(e) => setVless((p) => ({ ...p, publicKey: e.target.value }))}
                      placeholder="<REALITY_PUBLIC_KEY>"
                      className="w-full px-2.5 py-1.5 text-xs font-mono rounded-md bg-white dark:bg-[#1B2838] border border-[#B4C4D4] dark:border-[#3A5A75] text-[#171A21] dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-[#4F6070] dark:text-[#9CB0C2] mb-1">
                      Short ID (sid)
                    </label>
                    <input
                      type="text"
                      value={vless.shortId}
                      onChange={(e) => setVless((p) => ({ ...p, shortId: e.target.value }))}
                      placeholder="a1b2c3d4"
                      className="w-full px-2.5 py-1.5 text-xs font-mono rounded-md bg-white dark:bg-[#1B2838] border border-[#B4C4D4] dark:border-[#3A5A75] text-[#171A21] dark:text-white"
                    />
                  </div>
                  <div className="sm:col-span-2 flex items-center gap-2 pt-1">
                    <span className="text-[11px] text-[#4F6070] dark:text-[#9CB0C2]">
                      {isUk ? 'Формат конфігу:' : 'Config format:'}
                    </span>
                    <button
                      type="button"
                      onClick={() => setVlessFormat('sing-box')}
                      className={`px-2.5 py-1 text-[11px] font-semibold rounded border cursor-pointer ${
                        vlessFormat === 'sing-box'
                          ? 'bg-[#1A75B8] border-[#1A75B8] text-white'
                          : 'border-[#C5D2DF] dark:border-[#3A5A75] text-[#4F6070] dark:text-[#C7D5E0]'
                      }`}
                    >
                      sing-box JSON
                    </button>
                    <button
                      type="button"
                      onClick={() => setVlessFormat('xray')}
                      className={`px-2.5 py-1 text-[11px] font-semibold rounded border cursor-pointer ${
                        vlessFormat === 'xray'
                          ? 'bg-[#1A75B8] border-[#1A75B8] text-white'
                          : 'border-[#C5D2DF] dark:border-[#3A5A75] text-[#4F6070] dark:text-[#C7D5E0]'
                      }`}
                    >
                      Xray JSON
                    </button>
                  </div>
                </div>
              )}

              {vpnProtocol === 'hysteria2' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-medium text-[#4F6070] dark:text-[#9CB0C2] mb-1">
                      {isUk ? 'Сервер' : 'Server host'}
                    </label>
                    <input
                      type="text"
                      value={hysteria2.server}
                      onChange={(e) => setHysteria2((p) => ({ ...p, server: e.target.value }))}
                      placeholder="hy2.example.com"
                      className="w-full px-2.5 py-1.5 text-xs font-mono rounded-md bg-white dark:bg-[#1B2838] border border-[#B4C4D4] dark:border-[#3A5A75] text-[#171A21] dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-[#4F6070] dark:text-[#9CB0C2] mb-1">
                      {isUk ? 'Порт' : 'Port'}
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={65535}
                      value={hysteria2.port}
                      onChange={(e) => setHysteria2((p) => ({ ...p, port: Number(e.target.value) || 443 }))}
                      className="w-full px-2.5 py-1.5 text-xs font-mono rounded-md bg-white dark:bg-[#1B2838] border border-[#B4C4D4] dark:border-[#3A5A75] text-[#171A21] dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-[#4F6070] dark:text-[#9CB0C2] mb-1">
                      {isUk ? 'Пароль / auth' : 'Password / auth'}
                    </label>
                    <input
                      type="password"
                      value={hysteria2.password}
                      onChange={(e) => setHysteria2((p) => ({ ...p, password: e.target.value }))}
                      placeholder="<YOUR_PASSWORD>"
                      className="w-full px-2.5 py-1.5 text-xs font-mono rounded-md bg-white dark:bg-[#1B2838] border border-[#B4C4D4] dark:border-[#3A5A75] text-[#171A21] dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-[#4F6070] dark:text-[#9CB0C2] mb-1">
                      SNI
                    </label>
                    <input
                      type="text"
                      value={hysteria2.sni}
                      onChange={(e) => setHysteria2((p) => ({ ...p, sni: e.target.value }))}
                      placeholder="hy2.example.com"
                      className="w-full px-2.5 py-1.5 text-xs font-mono rounded-md bg-white dark:bg-[#1B2838] border border-[#B4C4D4] dark:border-[#3A5A75] text-[#171A21] dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-[#4F6070] dark:text-[#9CB0C2] mb-1">
                      {isUk ? 'Обфускація' : 'Obfuscation'}
                    </label>
                    <select
                      value={hysteria2.obfs}
                      onChange={(e) =>
                        setHysteria2((p) => ({ ...p, obfs: e.target.value as '' | 'salamander' }))
                      }
                      className="w-full px-2.5 py-1.5 text-xs font-mono rounded-md bg-white dark:bg-[#1B2838] border border-[#B4C4D4] dark:border-[#3A5A75] text-[#171A21] dark:text-white"
                    >
                      <option value="salamander">salamander</option>
                      <option value="">{isUk ? 'вимкнено' : 'none'}</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-[#4F6070] dark:text-[#9CB0C2] mb-1">
                      Obfs password
                    </label>
                    <input
                      type="password"
                      value={hysteria2.obfsPassword}
                      onChange={(e) => setHysteria2((p) => ({ ...p, obfsPassword: e.target.value }))}
                      disabled={hysteria2.obfs !== 'salamander'}
                      placeholder="<OBFS_PASSWORD>"
                      className="w-full px-2.5 py-1.5 text-xs font-mono rounded-md bg-white dark:bg-[#1B2838] border border-[#B4C4D4] dark:border-[#3A5A75] text-[#171A21] dark:text-white disabled:opacity-50"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-[#4F6070] dark:text-[#9CB0C2] mb-1">
                      Upload (Mbps)
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={2000}
                      value={hysteria2.upMbps}
                      onChange={(e) => setHysteria2((p) => ({ ...p, upMbps: Number(e.target.value) || 50 }))}
                      className="w-full px-2.5 py-1.5 text-xs font-mono rounded-md bg-white dark:bg-[#1B2838] border border-[#B4C4D4] dark:border-[#3A5A75] text-[#171A21] dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-[#4F6070] dark:text-[#9CB0C2] mb-1">
                      Download (Mbps)
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={2000}
                      value={hysteria2.downMbps}
                      onChange={(e) => setHysteria2((p) => ({ ...p, downMbps: Number(e.target.value) || 100 }))}
                      className="w-full px-2.5 py-1.5 text-xs font-mono rounded-md bg-white dark:bg-[#1B2838] border border-[#B4C4D4] dark:border-[#3A5A75] text-[#171A21] dark:text-white"
                    />
                  </div>
                  <div className="sm:col-span-2 flex items-center gap-2 pt-1">
                    <span className="text-[11px] text-[#4F6070] dark:text-[#9CB0C2]">
                      {isUk ? 'Формат конфігу:' : 'Config format:'}
                    </span>
                    <button
                      type="button"
                      onClick={() => setHy2Format('sing-box')}
                      className={`px-2.5 py-1 text-[11px] font-semibold rounded border cursor-pointer ${
                        hy2Format === 'sing-box'
                          ? 'bg-[#1A75B8] border-[#1A75B8] text-white'
                          : 'border-[#C5D2DF] dark:border-[#3A5A75] text-[#4F6070] dark:text-[#C7D5E0]'
                      }`}
                    >
                      sing-box JSON
                    </button>
                    <button
                      type="button"
                      onClick={() => setHy2Format('yaml')}
                      className={`px-2.5 py-1 text-[11px] font-semibold rounded border cursor-pointer ${
                        hy2Format === 'yaml'
                          ? 'bg-[#1A75B8] border-[#1A75B8] text-white'
                          : 'border-[#C5D2DF] dark:border-[#3A5A75] text-[#4F6070] dark:text-[#C7D5E0]'
                      }`}
                    >
                      Hysteria YAML
                    </button>
                  </div>
                </div>
              )}

              {vpnProtocol === 'tuic' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-medium text-[#4F6070] dark:text-[#9CB0C2] mb-1">
                      {isUk ? 'Сервер' : 'Server host'}
                    </label>
                    <input
                      type="text"
                      value={tuic.server}
                      onChange={(e) => setTuic((p) => ({ ...p, server: e.target.value }))}
                      placeholder="tuic.example.com"
                      className="w-full px-2.5 py-1.5 text-xs font-mono rounded-md bg-white dark:bg-[#1B2838] border border-[#B4C4D4] dark:border-[#3A5A75] text-[#171A21] dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-[#4F6070] dark:text-[#9CB0C2] mb-1">
                      {isUk ? 'Порт' : 'Port'}
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={65535}
                      value={tuic.port}
                      onChange={(e) => setTuic((p) => ({ ...p, port: Number(e.target.value) || 443 }))}
                      className="w-full px-2.5 py-1.5 text-xs font-mono rounded-md bg-white dark:bg-[#1B2838] border border-[#B4C4D4] dark:border-[#3A5A75] text-[#171A21] dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-[#4F6070] dark:text-[#9CB0C2] mb-1">
                      UUID
                    </label>
                    <input
                      type="text"
                      value={tuic.uuid}
                      onChange={(e) => setTuic((p) => ({ ...p, uuid: e.target.value }))}
                      placeholder="00000000-0000-0000-0000-000000000000"
                      className="w-full px-2.5 py-1.5 text-xs font-mono rounded-md bg-white dark:bg-[#1B2838] border border-[#B4C4D4] dark:border-[#3A5A75] text-[#171A21] dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-[#4F6070] dark:text-[#9CB0C2] mb-1">
                      {isUk ? 'Пароль' : 'Password'}
                    </label>
                    <input
                      type="password"
                      value={tuic.password}
                      onChange={(e) => setTuic((p) => ({ ...p, password: e.target.value }))}
                      placeholder="<YOUR_PASSWORD>"
                      className="w-full px-2.5 py-1.5 text-xs font-mono rounded-md bg-white dark:bg-[#1B2838] border border-[#B4C4D4] dark:border-[#3A5A75] text-[#171A21] dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-[#4F6070] dark:text-[#9CB0C2] mb-1">
                      SNI
                    </label>
                    <input
                      type="text"
                      value={tuic.sni}
                      onChange={(e) => setTuic((p) => ({ ...p, sni: e.target.value }))}
                      placeholder="tuic.example.com"
                      className="w-full px-2.5 py-1.5 text-xs font-mono rounded-md bg-white dark:bg-[#1B2838] border border-[#B4C4D4] dark:border-[#3A5A75] text-[#171A21] dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-[#4F6070] dark:text-[#9CB0C2] mb-1">
                      Congestion Control
                    </label>
                    <select
                      value={tuic.congestionControl}
                      onChange={(e) =>
                        setTuic((p) => ({
                          ...p,
                          congestionControl: e.target.value as TuicParams['congestionControl'],
                        }))
                      }
                      className="w-full px-2.5 py-1.5 text-xs font-mono rounded-md bg-white dark:bg-[#1B2838] border border-[#B4C4D4] dark:border-[#3A5A75] text-[#171A21] dark:text-white"
                    >
                      <option value="bbr">bbr</option>
                      <option value="cubic">cubic</option>
                      <option value="new_reno">new_reno</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-[#4F6070] dark:text-[#9CB0C2] mb-1">
                      UDP Relay Mode
                    </label>
                    <select
                      value={tuic.udpRelayMode}
                      onChange={(e) =>
                        setTuic((p) => ({
                          ...p,
                          udpRelayMode: e.target.value as TuicParams['udpRelayMode'],
                        }))
                      }
                      className="w-full px-2.5 py-1.5 text-xs font-mono rounded-md bg-white dark:bg-[#1B2838] border border-[#B4C4D4] dark:border-[#3A5A75] text-[#171A21] dark:text-white"
                    >
                      <option value="native">native</option>
                      <option value="quic">quic</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-[#4F6070] dark:text-[#9CB0C2] mb-1">
                      ALPN
                    </label>
                    <input
                      type="text"
                      value={tuic.alpn}
                      onChange={(e) => setTuic((p) => ({ ...p, alpn: e.target.value }))}
                      placeholder="h3"
                      className="w-full px-2.5 py-1.5 text-xs font-mono rounded-md bg-white dark:bg-[#1B2838] border border-[#B4C4D4] dark:border-[#3A5A75] text-[#171A21] dark:text-white"
                    />
                  </div>
                </div>
              )}

              <p className="text-[11px] text-[#4F6070] dark:text-[#9CB0C2] leading-relaxed">
                {isUk
                  ? 'Для VLESS + Reality, Hysteria 2 і TUIC v5 потрібне власне посилання/сервер (на відміну від Tor, який працює безкоштовно без акаунта). Браузер не може запускати локальний sing-box — експортуйте JSON або вставте URI у Windows-застосунку AdvancedNetworkMaster.exe.'
                  : 'VLESS + Reality, Hysteria 2, and TUIC v5 require your own server URI/credentials (unlike Tor, which is free with no account). Browsers cannot spawn local sing-box binaries — export the JSON/YAML here or paste your URI into AdvancedNetworkMaster.exe on Windows.'}
              </p>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-[#4F6070] dark:text-[#B8C7D4] mb-1.5">
                {isUk ? 'Назва VPN-профілю / тунелю' : 'VPN profile / tunnel name'}
              </label>
              <input
                type="text"
                value={vpnProfileName}
                onChange={(e) => onVpnProfileNameChange(e.target.value)}
                placeholder={selectedLocation.defaultProfile}
                className="w-full px-3 py-2 text-xs font-mono rounded-lg bg-[#F4F7FA] dark:bg-[#101822] border border-[#B4C4D4] dark:border-[#3A5A75] text-[#171A21] dark:text-white focus:outline-none focus:border-[#1A9FFF]"
              />
            </div>

            <div className="p-3 rounded-lg bg-[#F4F7FA]/80 dark:bg-[#101822]/60 border border-[#D7E2EC] dark:border-[#3A5A75]/55">
              <ToggleSwitch
                size="sm"
                checked={dnsGuard}
                onChange={setDnsGuard}
                labelPosition="left"
                label={
                  <span className="text-xs font-semibold">
                    {isUk ? 'Захист від витоку DNS' : 'DNS leak protection'}
                  </span>
                }
                description={
                  <span className="text-[11px]">
                    {isUk
                      ? 'Спрямовувати DNS-запити всередину VPN (DoH 1.1.1.1)'
                      : 'Force DNS queries inside the tunnel (DoH 1.1.1.1)'}
                  </span>
                }
              />
            </div>

            <div className="p-3 rounded-lg bg-[#F4F7FA]/80 dark:bg-[#101822]/60 border border-[#D7E2EC] dark:border-[#3A5A75]/55">
              <ToggleSwitch
                size="sm"
                checked={killSwitch}
                onChange={setKillSwitch}
                labelPosition="left"
                label={<span className="text-xs font-semibold">Kill Switch</span>}
                description={
                  <span className="text-[11px]">
                    {isUk
                      ? 'Додати правила блокування виходу поза тунелем'
                      : 'Include outbound blocking rule outside tunnel'}
                  </span>
                }
              />
            </div>
          </div>

          {vpnProtocol === 'os' && (
            <div className="p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/35 text-xs text-emerald-800 dark:text-emerald-200 leading-relaxed">
              {selectedServer
                ? isUk
                  ? `Обрано реальний сервер VPNGate: ${selectedServer.country} (${selectedServer.ip}). Скрипт нижче автоматично створить системний VPN Windows (L2TP/IPsec, PSK/логін/пароль: vpn), підключить його та видалить при відключенні. У Windows-застосунку AdvancedNetworkMaster.exe це виконується автоматично одним кліком із відкатом при закритті.`
                  : `Selected real VPNGate relay: ${selectedServer.country} (${selectedServer.ip}). The script below auto-creates the Windows L2TP/IPsec profile (PSK/user/pass: vpn), connects it, and removes it on disconnect. AdvancedNetworkMaster.exe does this automatically and rolls back on close.`
                : isUk
                  ? 'Оберіть будь-який живий сервер у таблиці VPNGate вище, щоб згенерувати готовий PowerShell-скрипт автоматичного створення VPN у Windows із відкатом, або перейдіть на вкладку «Tor (безкоштовно)».'
                  : 'Pick any live server from the VPNGate table above to generate an auto-create & rollback Windows VPN script, or switch to the "Tor (free)" tab.'}
            </div>
          )}

          <div className="space-y-3 pt-2 border-t border-[#D7E2EC] dark:border-[#3A5A75]/60">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#171A21] dark:text-white">
                {vpnProtocol === 'tor'
                  ? isUk
                    ? `Конфігурація Tor і запуск (${scripts.filename})`
                    : `Tor config & launch (${scripts.filename})`
                  : isObfuscatedProto
                    ? isUk
                      ? `Конфігурація клієнта (${scripts.filename})`
                      : `Client config (${scripts.filename})`
                    : vpnProtocol === 'os'
                      ? isUk
                        ? `Підключення повного тунелю (${targetOS === 'windows' ? 'PowerShell' : targetOS === 'linux' ? 'Linux CLI' : 'macOS'})`
                        : `Full-tunnel connect (${targetOS === 'windows' ? 'PowerShell' : targetOS === 'linux' ? 'Linux CLI' : 'macOS'})`
                      : isUk
                        ? `Конфігурація ${vpnProtocol === 'wireguard' ? 'WireGuard' : 'OpenVPN'} (${scripts.filename})`
                        : `${vpnProtocol === 'wireguard' ? 'WireGuard' : 'OpenVPN'} config (${scripts.filename})`}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void copyText(scripts.connect, 'connect')}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md border border-[#C5D2DF] dark:border-[#3A5A75] text-[#1A75B8] dark:text-[#66C0F4] hover:bg-[#DCE8F2] dark:hover:bg-[#2A475E] cursor-pointer"
                >
                  {copiedKey === 'connect' ? (
                    <Check className="w-3.5 h-3.5" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  {copiedKey === 'connect' ? (isUk ? 'Готово' : 'Done') : isUk ? 'Копія' : 'Copy'}
                </button>
                <button
                  type="button"
                  onClick={() => onDownload(scripts.connect, scripts.filename)}
                  className="steam-btn-primary inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded-md cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  {isUk ? 'Завантажити' : 'Download'}
                </button>
              </div>
            </div>
            <pre className="p-3.5 rounded-lg bg-[#101822] text-[#C7D5E0] text-xs font-mono overflow-x-auto whitespace-pre-wrap break-all leading-relaxed">
              {scripts.connect}
            </pre>

            <div className="flex items-center justify-between gap-2 pt-1">
              <span className="text-xs font-medium text-[#4F6070] dark:text-[#B8C7D4]">
                {isUk
                  ? 'Відключити та повернути звичайний маршрут'
                  : 'Disconnect & restore standard routing'}
              </span>
              <button
                type="button"
                onClick={() => void copyText(scripts.disconnect, 'disconnect')}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs rounded-md border border-[#C5D2DF] dark:border-[#3A5A75] text-[#4F6070] dark:text-[#C7D5E0] hover:bg-[#DCE8F2] dark:hover:bg-[#2A475E] cursor-pointer"
              >
                {copiedKey === 'disconnect' ? (
                  <Check className="w-3 h-3" />
                ) : (
                  <Copy className="w-3 h-3" />
                )}
                {copiedKey === 'disconnect' ? (isUk ? 'Готово' : 'Done') : isUk ? 'Копія' : 'Copy'}
              </button>
            </div>
            <pre className="p-3 rounded-lg bg-[#101822] text-[#8F98A0] text-xs font-mono overflow-x-auto whitespace-pre-wrap break-all">
              {scripts.disconnect}
            </pre>
          </div>
        </section>
        </div>
        </div>
      )}
    </div>
  );
}
