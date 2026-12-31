import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Globe,
  KeyRound,
  Lock,
  Power,
  Radar,
  RefreshCw,
  Search,
  Send,
  Settings,
  Shield,
  ShieldCheck,
  ShieldOff,
  Sparkles,
  X,
  Zap,
} from 'lucide-react';
import { Lang } from '../../i18n';
import {
  AndroidEncryptionProfile,
  AndroidPublicIpInfo,
  AndroidVerifiedServer,
  AndroidVpnEncryptionConfig,
  AndroidVpnGateServer,
  AndroidVpnMode,
  AndroidVpnStatus,
  AndroidVpnVerifyResult,
  benchmarkAndroidServers,
  fetchAndroidPublicIp,
  fetchAndroidVpnGateServers,
  isAndroidApp,
  openAndroidOvpnProfile,
  openAndroidSystemSettings,
  openAndroidTelegramProxy,
  startAndroidVpnTunnel,
  stopAndroidVpnTunnel,
  verifyAndroidVpn,
} from '../../utils/androidBridge';

interface AndroidVpnTabProps {
  lang: Lang;
  vpn: AndroidVpnStatus | null;
  onRefreshVpn: () => void;
  onNotify: (msg: string, kind?: 'success' | 'error') => void;
}

interface DnsPreset {
  id: string;
  name: string;
  primary: string;
  secondary: string;
  descUk: string;
  descEn: string;
}

const DNS_PRESETS: DnsPreset[] = [
  {
    id: 'cloudflare',
    name: 'Cloudflare',
    primary: '1.1.1.1',
    secondary: '1.0.0.1',
    descUk: 'Швидкий DoH TLS 1.3',
    descEn: 'Fast DoH TLS 1.3',
  },
  {
    id: 'adguard',
    name: 'AdGuard',
    primary: '94.140.14.14',
    secondary: '94.140.15.15',
    descUk: 'Блокування реклами + DoH',
    descEn: 'Ad-Block + DoH',
  },
  {
    id: 'quad9',
    name: 'Quad9',
    primary: '9.9.9.9',
    secondary: '149.112.112.112',
    descUk: 'Захист від фішингу',
    descEn: 'Malware & Phishing Block',
  },
  {
    id: 'google',
    name: 'Google',
    primary: '8.8.8.8',
    secondary: '8.8.4.4',
    descUk: 'Універсальний DNS + DoH',
    descEn: 'Global DNS + DoH',
  },
];

function formatDuration(startedAt: number, now: number): string {
  if (!startedAt || startedAt <= 0) return '00:00';
  const sec = Math.max(0, Math.floor((now - startedAt) / 1000));
  const hrs = Math.floor(sec / 3600);
  const mins = Math.floor((sec % 3600) / 60);
  const rem = sec % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return hrs > 0 ? `${pad(hrs)}:${pad(mins)}:${pad(rem)}` : `${pad(mins)}:${pad(rem)}`;
}

function formatBytes(bytes?: number): string {
  const b = Math.max(0, Number(bytes || 0));
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
  return `${(b / (1024 * 1024)).toFixed(2)} MB`;
}

const VPN_ENCRYPTION_STORAGE_KEY = 'anm_android_vpn_encryption_v1';

const ENCRYPTION_PRESETS: Record<AndroidEncryptionProfile, AndroidVpnEncryptionConfig> = {
  maximum: {
    profile: 'maximum',
    strictTls13: true,
    antiDpi: true,
    torPadding: true,
    killSwitch: true,
    blockIpv6Leaks: true,
    isolateLan: false,
  },
  turbo_dpi: {
    profile: 'turbo_dpi',
    strictTls13: true,
    antiDpi: true,
    torPadding: false,
    killSwitch: false,
    blockIpv6Leaks: true,
    isolateLan: false,
  },
  standard: {
    profile: 'standard',
    strictTls13: true,
    antiDpi: false,
    torPadding: false,
    killSwitch: false,
    blockIpv6Leaks: true,
    isolateLan: false,
  },
};

function loadStoredEncryption(): AndroidVpnEncryptionConfig {
  try {
    const raw = localStorage.getItem(VPN_ENCRYPTION_STORAGE_KEY);
    if (!raw) return ENCRYPTION_PRESETS.turbo_dpi;
    const parsed = JSON.parse(raw) as Partial<AndroidVpnEncryptionConfig>;
    const profile: AndroidEncryptionProfile =
      parsed.profile === 'maximum' || parsed.profile === 'turbo_dpi' || parsed.profile === 'standard'
        ? parsed.profile
        : 'turbo_dpi';
    return {
      profile,
      strictTls13: parsed.strictTls13 ?? true,
      antiDpi: parsed.antiDpi ?? (profile !== 'standard'),
      torPadding: parsed.torPadding ?? (profile === 'maximum'),
      killSwitch: parsed.killSwitch ?? (profile === 'maximum'),
      blockIpv6Leaks: parsed.blockIpv6Leaks ?? true,
      isolateLan: parsed.isolateLan ?? false,
    };
  } catch {
    return ENCRYPTION_PRESETS.turbo_dpi;
  }
}

function saveStoredEncryption(cfg: AndroidVpnEncryptionConfig) {
  try {
    localStorage.setItem(VPN_ENCRYPTION_STORAGE_KEY, JSON.stringify(cfg));
  } catch {
    // ignore storage errors
  }
}

export function AndroidVpnTab({
  lang,
  vpn,
  onRefreshVpn,
  onNotify,
}: AndroidVpnTabProps) {
  const isUk = lang === 'uk';
  const native = isAndroidApp();

  const [selectedMode, setSelectedMode] = useState<AndroidVpnMode>(
    () => (vpn?.vpnMode as AndroidVpnMode) || 'auto'
  );
  const [presetId, setPresetId] = useState<string>(() => vpn?.presetId || 'cloudflare');
  const [encryption, setEncryption] = useState<AndroidVpnEncryptionConfig>(() =>
    loadStoredEncryption()
  );
  const [encSheetOpen, setEncSheetOpen] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  // Server benchmark & auto-selection state
  const [scanning, setScanning] = useState(false);
  const [scanProg, setScanProg] = useState<{ tested: number; total: number; found: number }>({
    tested: 0,
    total: 0,
    found: 0,
  });
  const [tunnelServers, setTunnelServers] = useState<AndroidVerifiedServer[]>([]);
  const [mtprotoServers, setMtprotoServers] = useState<AndroidVerifiedServer[]>([]);
  const [directTgBlocked, setDirectTgBlocked] = useState<boolean | null>(null);

  // Real Traffic & Telegram Audit state
  const [verifying, setVerifying] = useState(false);
  const [verifyResult, setVerifyResult] = useState<AndroidVpnVerifyResult | null>(null);

  // Public IP & VPNGate fallback
  const [publicIp, setPublicIp] = useState<AndroidPublicIpInfo | null>(null);
  const [ovpnServers, setOvpnServers] = useState<AndroidVpnGateServer[]>([]);
  const [loadingOvpn, setLoadingOvpn] = useState(false);
  const [ovpnQuery, setOvpnQuery] = useState('');
  const [openingIp, setOpeningIp] = useState<string | null>(null);

  const isActive = Boolean(vpn?.active);
  const isConnecting = Boolean(vpn?.connecting);

  useEffect(() => {
    if ((isActive || isConnecting) && vpn?.vpnMode) {
      setSelectedMode(vpn.vpnMode);
    }
  }, [isActive, isConnecting, vpn?.vpnMode]);

  useEffect(() => {
    if (!isActive && !isConnecting) return;
    const id = window.setInterval(() => {
      setNowMs(Date.now());
      onRefreshVpn();
    }, 1000);
    return () => window.clearInterval(id);
  }, [isActive, isConnecting, onRefreshVpn]);

  const loadIp = useCallback(async () => {
    const info = await fetchAndroidPublicIp();
    setPublicIp(info);
  }, []);

  useEffect(() => {
    void loadIp();
  }, [loadIp]);

  const activePreset = useMemo(
    () => DNS_PRESETS.find((p) => p.id === presetId) ?? DNS_PRESETS[0],
    [presetId]
  );

  const handleConnect = (
    overrideMode?: AndroidVpnMode,
    server?: AndroidVerifiedServer,
    overrideEncryption?: AndroidVpnEncryptionConfig
  ) => {
    if (!native) {
      onNotify(
        isUk
          ? 'Повноцінний Android VPN (tun2socks + Tor + Шифрування) працює у встановленому APK.'
          : 'Full Android VPN (tun2socks + Tor + Encryption) runs inside the installed APK.',
        'error'
      );
      return;
    }

    const activeEnc = overrideEncryption || encryption;
    const requestedMode: AndroidVpnMode = server ? 'proxy' : overrideMode || selectedMode;
    const modeToRun: AndroidVpnMode =
      activeEnc.profile === 'maximum' && requestedMode !== 'dns' ? 'tor' : requestedMode;

    setSelectedMode(modeToRun);
    setVerifyResult(null);

    startAndroidVpnTunnel({
      vpnMode: modeToRun,
      presetId: activePreset.id,
      dnsPrimary: activePreset.primary,
      dnsSecondary: activePreset.secondary,
      useDoh: true,
      serverProtocol: server?.protocol || '',
      serverHost: server?.host || '',
      serverPort: server?.port || 0,
      serverCountry: server?.country || '',
      encryption: activeEnc,
    });

    [350, 900, 1800, 3000].forEach((delay) => {
      window.setTimeout(() => onRefreshVpn(), delay);
    });
  };

  const updateEncryption = (next: AndroidVpnEncryptionConfig) => {
    setEncryption(next);
    saveStoredEncryption(next);
  };

  const handleApplyEncryption = (nextCfg: AndroidVpnEncryptionConfig, forceConnect: boolean) => {
    updateEncryption(nextCfg);
    setEncSheetOpen(false);
    const nextMode: AndroidVpnMode =
      nextCfg.profile === 'maximum' ? 'tor' : selectedMode === 'dns' ? 'dns' : 'auto';
    setSelectedMode(nextMode);

    if (native && (forceConnect || isActive)) {
      handleConnect(nextMode, undefined, nextCfg);
      onNotify(
        nextCfg.profile === 'maximum'
          ? isUk
            ? 'Активовано максимальне шифрування (Tor 3-Hop + X25519 + AES-256 + Padding + Kill Switch)'
            : 'Maximum Encryption activated (Tor 3-Hop + X25519 + AES-256 + Padding + Kill Switch)'
          : isUk
            ? 'Нові параметри шифрування застосовано до VPN-тунелю'
            : 'New encryption settings applied to VPN tunnel'
      );
    } else {
      onNotify(
        isUk
          ? 'Профіль шифрування збережено — застосується при запуску VPN'
          : 'Encryption profile saved — will apply on VPN connect'
      );
    }
  };

  const handleDisconnect = () => {
    stopAndroidVpnTunnel();
    setVerifyResult(null);
    window.setTimeout(() => {
      onRefreshVpn();
      void loadIp();
    }, 450);
  };

  const handleBenchmarkServers = async () => {
    if (scanning) return;
    if (!native) {
      onNotify(
        isUk
          ? 'Авто-підбір і тест серверів проти Telegram DC2 працює у встановленому APK.'
          : 'Live Telegram DC2 server benchmark runs inside the installed Android APK.',
        'error'
      );
      return;
    }
    setScanning(true);
    setScanProg({ tested: 0, total: 100, found: 0 });
    const res = await benchmarkAndroidServers((tested, total, found) => {
      setScanProg({ tested, total, found });
    });
    setScanning(false);

    if (res.ok) {
      setTunnelServers(res.tunnelServers || []);
      setMtprotoServers(res.mtprotoServers || []);
      if (typeof res.directTelegramOk === 'boolean') {
        setDirectTgBlocked(!res.directTelegramOk);
      }
      const totalFound = (res.tunnelServers?.length || 0) + (res.mtprotoServers?.length || 0);
      if (totalFound > 0) {
        onNotify(
          isUk
            ? `Знайдено ${res.tunnelServers?.length || 0} VPN-серверів та ${res.mtprotoServers?.length || 0} MTProto для Telegram`
            : `Found ${res.tunnelServers?.length || 0} VPN servers & ${res.mtprotoServers?.length || 0} Telegram MTProto proxies`
        );
      } else {
        onNotify(
          isUk
            ? 'Публічні проксі заблоковані фаєрволом — увімкніть режим Tor 3-Hop (порти 80/443).'
            : 'Public proxies blocked by firewall — use Tor 3-Hop mode (ports 80/443).',
          'error'
        );
      }
    } else {
      onNotify(
        res.error || (isUk ? 'Помилка пошуку серверів' : 'Server benchmark failed'),
        'error'
      );
    }
  };

  const handleVerifyProtection = async () => {
    setVerifying(true);
    const res = await verifyAndroidVpn();
    setVerifyResult(res);
    setVerifying(false);
    onRefreshVpn();

    if (typeof res.directTelegramOk === 'boolean') {
      setDirectTgBlocked(!res.directTelegramOk);
    }

    if (res.fullTunnel && res.vpnTelegramOk) {
      onNotify(
        isUk
          ? `Захист активний · Telegram розблоковано (${res.vpnTelegramMs} мс)`
          : `Traffic protected · Telegram unblocked (${res.vpnTelegramMs} ms)`
      );
    } else if (res.tunnelActive && !res.fullTunnel) {
      onNotify(
        isUk
          ? 'Увімкнено лише DNS Guard — перемкніть на «Авто + Telegram» або «Tor 3-Hop» для розблокування Telegram.'
          : 'Only DNS Guard is active — switch to Auto + Telegram or Tor 3-Hop to unblock Telegram.',
        'error'
      );
    } else {
      onNotify(
        res.lastError ||
          (isUk
            ? 'Тунель не підключений або сервер не досягає Telegram — натисніть «Авто-підбір» або Tor 3-Hop.'
            : 'Tunnel inactive or server cannot reach Telegram — use Auto-Select or Tor 3-Hop.'),
        'error'
      );
    }
  };

  const handleLoadOvpn = async () => {
    setLoadingOvpn(true);
    const res = await fetchAndroidVpnGateServers();
    setLoadingOvpn(false);
    if (res.ok && res.servers.length > 0) {
      setOvpnServers(res.servers);
      onNotify(
        isUk
          ? `Завантажено ${res.servers.length} OpenVPN-серверів (TCP/443 у пріоритеті)`
          : `Loaded ${res.servers.length} OpenVPN servers (TCP/443 prioritized)`
      );
    } else {
      onNotify(
        res.error || (isUk ? 'Не вдалося завантажити VPNGate' : 'Unable to load VPNGate'),
        'error'
      );
    }
  };

  const handleOpenOvpn = async (srv: AndroidVpnGateServer) => {
    setOpeningIp(srv.ip);
    const res = await openAndroidOvpnProfile(srv.ip);
    setOpeningIp(null);
    if (res.ok) {
      onNotify(
        isUk
          ? `Профіль ${srv.country} відкрито та збережено в Downloads`
          : `Profile ${srv.country} opened & saved to Downloads`
      );
    } else {
      onNotify(res.error || 'Error', 'error');
    }
  };

  const filteredOvpn = useMemo(() => {
    const q = ovpnQuery.trim().toLowerCase();
    if (!q) return ovpnServers.slice(0, 10);
    return ovpnServers
      .filter(
        (s) =>
          s.country.toLowerCase().includes(q) ||
          s.countryCode.toLowerCase().includes(q) ||
          s.ip.includes(q)
      )
      .slice(0, 10);
  }, [ovpnServers, ovpnQuery]);

  const modeCards: Array<{
    id: AndroidVpnMode;
    titleUk: string;
    titleEn: string;
    subUk: string;
    subEn: string;
  }> = [
    {
      id: 'auto',
      titleUk: 'Авто + Telegram',
      titleEn: 'Auto + Telegram',
      subUk: 'Повний VPN 0.0.0.0/0',
      subEn: 'Full VPN 0.0.0.0/0',
    },
    {
      id: 'tor',
      titleUk: 'Tor 3-Hop',
      titleEn: 'Tor 3-Hop',
      subUk: 'Макс. шифр. 80/443',
      subEn: 'Max Enc. 80/443',
    },
    {
      id: 'dns',
      titleUk: 'DNS Guard',
      titleEn: 'DNS Guard',
      subUk: 'Лише DoH + AdBlock',
      subEn: 'DoH + AdBlock only',
    },
  ];

  const engineDisplay =
    vpn?.engine === 'tor'
      ? 'Tor 3-Hop AES/TLS (0.0.0.0/0)'
      : vpn?.engine === 'socks5'
        ? 'SOCKS5 Full VPN + DoH (0.0.0.0/0)'
        : vpn?.engine === 'http'
          ? 'HTTPS-CONNECT Full VPN + DoH (0.0.0.0/0)'
          : vpn?.engine === 'dns'
            ? 'DNS-over-HTTPS Guard (DNS only)'
            : isUk
              ? 'Очікування підключення'
              : 'Disconnected';

  return (
    <div className="space-y-4">
      {/* Workplace Telegram Block Notice */}
      {directTgBlocked && !isActive && (
        <div className="rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-700/60 p-3.5 flex items-start gap-2.5 text-xs text-amber-900 dark:text-amber-200">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
          <div>
            <div className="font-bold">
              {isUk
                ? 'Виявлено блокування Telegram у поточній мережі'
                : 'Telegram block detected on current Wi-Fi'}
            </div>
            <div className="mt-0.5 opacity-90">
              {isUk
                ? 'Увімкніть повний VPN («Авто + Telegram» або «Tor 3-Hop»), щоб маршрутизувати весь трафік 0.0.0.0/0 в обхід фаєрволу.'
                : 'Enable Full VPN (Auto + Telegram or Tor 3-Hop) to route 100% of traffic (0.0.0.0/0) past the firewall.'}
            </div>
          </div>
        </div>
      )}

      {/* Hero Full-Tunnel VPN Card */}
      <section className="rounded-2xl bg-white dark:bg-[#1B2838] border border-[#C5D2DF] dark:border-[#2A3F54] p-4 shadow-sm">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#4F6070] dark:text-[#8F98A0]">
              {isActive
                ? vpn?.fullTunnel
                  ? isUk
                    ? 'Повний VPN-тунель · Усі додатки'
                    : 'Full-Device VPN · All Apps'
                  : isUk
                    ? 'Захист DNS Guard'
                    : 'DNS Guard Mode'
                : isUk
                  ? 'Android Full-Tunnel VPN'
                  : 'Android Full-Tunnel VPN'}
            </p>
            <h2 className="mt-0.5 text-lg font-bold text-[#171A21] dark:text-white leading-snug">
              {isConnecting
                ? isUk
                  ? 'Підключення тунелю…'
                  : 'Connecting Tunnel…'
                : isActive
                  ? vpn?.fullTunnel
                    ? isUk
                      ? 'Трафік і Telegram захищено'
                      : 'Traffic & Telegram Protected'
                    : isUk
                      ? 'DNS Guard активний'
                      : 'DNS Guard Active'
                  : isUk
                    ? 'VPN вимкнено'
                    : 'VPN Disconnected'}
            </h2>
            <p className="mt-0.5 text-xs text-[#4F6070] dark:text-[#B8C7D4] truncate">
              {isConnecting
                ? vpn?.statusStage || (isUk ? 'Пошук робочого маршруту…' : 'Finding best route…')
                : isActive
                  ? `${vpn?.serverLabel || engineDisplay}`
                  : isUk
                    ? 'Повний тунель 0.0.0.0/0 (tun2socks + Tor + DoH) для обходу блокувань'
                    : 'Full 0.0.0.0/0 tunnel (tun2socks + Tor + DoH) to bypass blocks'}
            </p>
          </div>
          <div
            className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 ${
              isActive
                ? 'bg-[#A4D007]/15 text-[#4E7A00] dark:text-[#A4D007]'
                : isConnecting
                  ? 'bg-[#1A75B8]/15 text-[#1A75B8] dark:text-[#66C0F4]'
                  : 'bg-[#DCE5EE] dark:bg-[#101822] text-[#4F6070] dark:text-[#8F98A0]'
            }`}
          >
            {isActive ? (
              <ShieldCheck className="w-6 h-6" />
            ) : isConnecting ? (
              <RefreshCw className="w-6 h-6 animate-spin" />
            ) : (
              <ShieldOff className="w-6 h-6" />
            )}
          </div>
        </div>

        {/* 3-Mode Selector */}
        <div className="mt-3.5 grid grid-cols-3 gap-2">
          {modeCards.map((m) => {
            const active = selectedMode === m.id || (selectedMode === 'proxy' && m.id === 'auto');
            return (
              <button
                key={m.id}
                type="button"
                disabled={isConnecting}
                onClick={() => {
                  setSelectedMode(m.id);
                  if (isActive) {
                    handleConnect(m.id);
                  }
                }}
                className={`rounded-xl px-2 py-2.5 border text-left transition-colors min-h-[56px] ${
                  active
                    ? 'bg-[#1A75B8]/12 dark:bg-[#2A475E] border-[#1A75B8] dark:border-[#66C0F4]'
                    : 'bg-[#F4F7FA] dark:bg-[#101822] border-[#D7E2EC] dark:border-[#2A3F54]'
                }`}
              >
                <div className="text-xs font-bold text-[#171A21] dark:text-white leading-tight">
                  {isUk ? m.titleUk : m.titleEn}
                </div>
                <div className="mt-0.5 text-[10px] text-[#4F6070] dark:text-[#8F98A0] leading-tight">
                  {isUk ? m.subUk : m.subEn}
                </div>
              </button>
            );
          })}
        </div>

        {/* Live Tor / Auto-Connect Progress Bar */}
        {isConnecting && (
          <div className="mt-3 rounded-xl bg-[#F4F7FA] dark:bg-[#101822] p-3 border border-[#D7E2EC] dark:border-[#2A3F54] space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[#171A21] dark:text-white font-medium truncate">
                {vpn?.statusStage || (isUk ? 'Налаштування захищеного каналу…' : 'Setting up encrypted tunnel…')}
              </span>
              {(vpn?.torBootstrapPercent || 0) > 0 && (
                <span className="font-mono font-bold text-[#1A75B8] dark:text-[#66C0F4]">
                  {vpn?.torBootstrapPercent}%
                </span>
              )}
            </div>
            <div className="h-1.5 w-full rounded-full bg-[#DCE5EE] dark:bg-[#1B2838] overflow-hidden">
              <div
                className="h-full rounded-full bg-[#1A75B8] dark:bg-[#66C0F4] transition-all duration-300"
                style={{ width: `${Math.max(18, vpn?.torBootstrapPercent || 35)}%` }}
              />
            </div>
          </div>
        )}

        {/* Primary Action Button */}
        <button
          type="button"
          onClick={() => (isActive || isConnecting ? handleDisconnect() : handleConnect())}
          className={`mt-3.5 w-full min-h-[54px] rounded-2xl font-bold text-sm sm:text-base flex items-center justify-center gap-2.5 transition-all active:scale-[0.98] ${
            isActive || isConnecting
              ? 'bg-red-600 hover:bg-red-700 text-white shadow-md shadow-red-600/20'
              : 'bg-[#1A75B8] hover:bg-[#15639D] dark:bg-[#66C0F4] dark:hover:bg-[#53B1E8] text-white dark:text-[#0F1722] shadow-md shadow-[#1A75B8]/25'
          }`}
        >
          <Power className="w-5 h-5" />
          <span>
            {isConnecting
              ? isUk
                ? 'Скасувати підключення'
                : 'Cancel Connection'
              : isActive
                ? isUk
                  ? 'Вимкнути VPN'
                  : 'Disconnect VPN'
                : selectedMode === 'tor'
                  ? isUk
                    ? 'Увімкнути Tor 3-Hop VPN (80/443)'
                    : 'Connect Tor 3-Hop VPN (80/443)'
                  : selectedMode === 'dns'
                    ? isUk
                      ? 'Увімкнути DNS-over-HTTPS Guard'
                      : 'Enable DNS-over-HTTPS Guard'
                    : isUk
                      ? 'Увімкнути повний VPN (Розблокувати Telegram)'
                      : 'Connect Full VPN (Unblock Telegram)'}
          </span>
        </button>

        {/* Live Telemetry Grid */}
        <div className="mt-3.5 grid grid-cols-3 gap-2">
          <div className="rounded-xl bg-[#F4F7FA] dark:bg-[#101822] px-2.5 py-2 border border-[#D7E2EC] dark:border-[#2A3F54]">
            <div className="text-[10px] uppercase tracking-wider text-[#6B7C8D] dark:text-[#8F98A0]">
              {isUk ? 'Сесія' : 'Session'}
            </div>
            <div className="mt-0.5 text-xs sm:text-sm font-mono font-bold tabular-nums text-[#171A21] dark:text-white">
              {isActive ? formatDuration(vpn?.startedAt || 0, nowMs) : '00:00'}
            </div>
          </div>

          <div className="rounded-xl bg-[#F4F7FA] dark:bg-[#101822] px-2.5 py-2 border border-[#D7E2EC] dark:border-[#2A3F54]">
            <div className="text-[10px] uppercase tracking-wider text-[#6B7C8D] dark:text-[#8F98A0]">
              {isUk ? 'Трафік ↓/↑' : 'Traffic ↓/↑'}
            </div>
            <div className="mt-0.5 text-xs font-mono font-bold tabular-nums text-[#171A21] dark:text-white truncate">
              {vpn?.fullTunnel
                ? `${formatBytes(vpn?.rxBytes)} / ${formatBytes(vpn?.txBytes)}`
                : `${vpn?.rxPackets ?? 0} / ${vpn?.txPackets ?? 0} pkt`}
            </div>
          </div>

          <div className="rounded-xl bg-[#F4F7FA] dark:bg-[#101822] px-2.5 py-2 border border-[#D7E2EC] dark:border-[#2A3F54]">
            <div className="text-[10px] uppercase tracking-wider text-[#6B7C8D] dark:text-[#8F98A0]">
              Telegram DC
            </div>
            <div className="mt-0.5 text-xs sm:text-sm font-mono font-bold tabular-nums text-[#1A75B8] dark:text-[#66C0F4]">
              {vpn?.fullTunnel ? `${vpn?.telegramConns ?? 0} conn` : '—'}
            </div>
          </div>
        </div>

        {/* Active Tunnel & Cipher Metadata */}
        {isActive && vpn && (
          <div className="mt-2.5 space-y-1 text-[11px] text-[#4F6070] dark:text-[#B8C7D4] px-1">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-mono truncate max-w-[65%]">
                {vpn.lastDomain
                  ? `DNS: ${vpn.lastDomain}`
                  : `${engineDisplay}${vpn.serverCountry ? ` · ${vpn.serverCountry}` : ''}`}
              </span>
              <span className="font-mono tabular-nums text-[#1A75B8] dark:text-[#66C0F4]">
                DoH: {vpn.dohQueries}
                {(vpn.dpiFragments || 0) > 0 ? ` · DPI: ${vpn.dpiFragments}` : ''}
                {(vpn.failovers || 0) > 0 ? ` · Failover: ${vpn.failovers}` : ''}
              </span>
            </div>
            {vpn.cipherSuite && (
              <div className="flex items-center gap-1.5 text-[10px] font-mono text-emerald-700 dark:text-[#A4D007] truncate">
                <Lock className="w-3 h-3 shrink-0" />
                <span className="truncate">{vpn.cipherSuite}</span>
              </div>
            )}
          </div>
        )}

        {/* Error Banner */}
        {vpn?.lastError && (
          <div className="mt-3 rounded-xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800/70 p-3 flex items-start gap-2 text-xs text-red-700 dark:text-red-300">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span className="break-words">{vpn.lastError}</span>
          </div>
        )}

        {/* Encryption, Traffic Audit & System VPN Action Row */}
        <div className="mt-3 pt-3 border-t border-[#D7E2EC] dark:border-[#2A3F54] space-y-2">
          <button
            type="button"
            onClick={() => setEncSheetOpen(true)}
            className={`w-full min-h-[46px] px-3.5 rounded-xl border text-xs font-bold flex items-center justify-between gap-2 transition-colors ${
              encryption.profile === 'maximum'
                ? 'bg-emerald-500/12 dark:bg-[#A4D007]/15 border-emerald-500/50 dark:border-[#A4D007]/50 text-emerald-800 dark:text-[#A4D007]'
                : 'bg-[#1A75B8]/10 dark:bg-[#2A475E]/70 border-[#1A75B8]/40 dark:border-[#66C0F4]/40 text-[#1A75B8] dark:text-[#66C0F4]'
            }`}
          >
            <span className="flex items-center gap-2 min-w-0">
              <KeyRound className="w-4 h-4 shrink-0" />
              <span className="truncate">{isUk ? 'Шифрування' : 'Encryption'}</span>
            </span>
            <span className="text-[10px] font-mono uppercase tracking-wide px-2 py-0.5 rounded-md bg-white/70 dark:bg-[#101822]/80 shrink-0">
              {encryption.profile === 'maximum'
                ? 'MAX · X25519 + AES-256'
                : encryption.profile === 'turbo_dpi'
                  ? 'TLS 1.3 · Anti-DPI'
                  : 'TLS 1.3 · DoH'}
            </span>
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void handleVerifyProtection()}
              disabled={verifying}
              className="min-h-[44px] flex-1 rounded-xl bg-[#F4F7FA] dark:bg-[#101822] hover:bg-[#DCE5EE] dark:hover:bg-[#223447] border border-[#C5D2DF] dark:border-[#2A3F54] text-xs font-semibold text-[#171A21] dark:text-white flex items-center justify-center gap-2 transition-colors disabled:opacity-60"
            >
              <Shield className={`w-4 h-4 text-[#1A75B8] dark:text-[#66C0F4] ${verifying ? 'animate-spin' : ''}`} />
              <span>
                {verifying
                  ? isUk
                    ? 'Аудит трафіку та Telegram…'
                    : 'Auditing Traffic & Telegram…'
                  : isUk
                    ? 'Перевірити захист і Telegram'
                    : 'Audit Protection & Telegram'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => openAndroidSystemSettings('vpn')}
              aria-label="System VPN Settings"
              className="min-h-[44px] px-3.5 rounded-xl bg-[#F4F7FA] dark:bg-[#101822] border border-[#C5D2DF] dark:border-[#2A3F54] text-xs font-semibold text-[#171A21] dark:text-white flex items-center gap-1.5"
            >
              <Settings className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Detailed 4-Point Traffic Protection & Telegram Audit Report */}
        {verifyResult && (
          <div className="mt-3 rounded-xl bg-[#F4F7FA] dark:bg-[#101822] border border-[#C5D2DF] dark:border-[#2A3F54] p-3 space-y-2 text-xs">
            <div className="font-bold text-[#171A21] dark:text-white flex items-center justify-between">
              <span>{isUk ? 'Результат аудиту трафіку' : 'Traffic Protection Audit'}</span>
              <span
                className={`font-mono text-[11px] ${
                  verifyResult.ok
                    ? 'text-emerald-700 dark:text-[#A4D007]'
                    : 'text-amber-700 dark:text-amber-400'
                }`}
              >
                {verifyResult.ok ? 'PASS' : 'CHECK'}
              </span>
            </div>

            <div className="space-y-1.5 font-mono text-[11px]">
              <div className="flex items-center justify-between gap-2">
                <span className="font-sans text-[#4F6070] dark:text-[#8F98A0]">
                  {isUk ? 'Telegram напряму (Wi-Fi):' : 'Telegram direct (Wi-Fi):'}
                </span>
                <span
                  className={
                    verifyResult.directTelegramOk
                      ? 'text-emerald-700 dark:text-[#A4D007]'
                      : 'text-red-600 dark:text-red-400 font-bold'
                  }
                >
                  {verifyResult.directTelegramOk
                    ? `OK (${verifyResult.directTelegramMs} ms)`
                    : isUk
                      ? 'ЗАБЛОКОВАНО'
                      : 'BLOCKED'}
                </span>
              </div>

              <div className="flex items-center justify-between gap-2">
                <span className="font-sans text-[#4F6070] dark:text-[#8F98A0]">
                  {isUk ? 'Telegram через VPN:' : 'Telegram via VPN:'}
                </span>
                <span
                  className={
                    verifyResult.vpnTelegramOk
                      ? 'text-emerald-700 dark:text-[#A4D007] font-bold'
                      : 'text-amber-700 dark:text-amber-400'
                  }
                >
                  {verifyResult.vpnTelegramOk
                    ? `${isUk ? 'РОЗБЛОКОВАНО' : 'UNBLOCKED'} (${verifyResult.vpnTelegramMs} ms)`
                    : verifyResult.fullTunnel
                      ? isUk
                        ? 'Немає відповіді'
                        : 'Unreachable'
                      : isUk
                        ? 'Увімкніть Full VPN'
                        : 'Enable Full VPN'}
                </span>
              </div>

              <div className="flex items-center justify-between gap-2">
                <span className="font-sans text-[#4F6070] dark:text-[#8F98A0]">
                  {isUk ? 'Зміна / маскування IP:' : 'IP Masking:'}
                </span>
                <span
                  className={
                    verifyResult.ipMasked
                      ? 'text-emerald-700 dark:text-[#A4D007]'
                      : 'text-[#4F6070] dark:text-[#B8C7D4]'
                  }
                >
                  {verifyResult.exitIp
                    ? `${verifyResult.exitIp}${verifyResult.exitCountry ? ` (${verifyResult.exitCountry})` : ''}`
                    : verifyResult.directIp || '—'}
                </span>
              </div>

              <div className="flex items-center justify-between gap-2">
                <span className="font-sans text-[#4F6070] dark:text-[#8F98A0]">
                  {isUk ? 'Шифрований DNS (DoH):' : 'Encrypted DNS (DoH):'}
                </span>
                <span
                  className={
                    verifyResult.dohReachable
                      ? 'text-emerald-700 dark:text-[#A4D007]'
                      : 'text-amber-700 dark:text-amber-400'
                  }
                >
                  {verifyResult.dohReachable ? 'TLS 1.3 OK' : 'Fallback'}
                </span>
              </div>
            </div>
          </div>
        )}
      </section>

      {/* Auto-Smart Server Discovery & Telegram Benchmark Card */}
      <section className="rounded-2xl bg-white dark:bg-[#1B2838] border border-[#C5D2DF] dark:border-[#2A3F54] p-4 shadow-sm space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="flex items-center gap-1.5">
              <Sparkles className="w-4 h-4 text-[#1A75B8] dark:text-[#66C0F4]" />
              <h3 className="text-sm font-bold text-[#171A21] dark:text-white">
                {isUk ? 'Авто-підбір найкращих серверів' : 'Auto-Select Best Servers'}
              </h3>
            </div>
            <p className="mt-0.5 text-xs text-[#4F6070] dark:text-[#8F98A0]">
              {isUk
                ? 'Тестує сервери напряму з вашої мережі на реальне підключення до Telegram DC2'
                : 'Live-benchmarks servers from your Wi-Fi against real Telegram DC2 (149.154.167.51:443)'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => void handleBenchmarkServers()}
            disabled={scanning}
            className="min-h-[42px] px-3.5 rounded-xl bg-[#1A75B8] dark:bg-[#66C0F4] text-white dark:text-[#0F1722] text-xs font-bold flex items-center gap-1.5 shrink-0 disabled:opacity-60"
          >
            {scanning ? (
              <RefreshCw className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Radar className="w-3.5 h-3.5" />
            )}
            <span>{scanning ? (isUk ? 'Тест…' : 'Testing…') : isUk ? 'Підібрати' : 'Scan'}</span>
          </button>
        </div>

        {scanning && (
          <div className="rounded-xl bg-[#F4F7FA] dark:bg-[#101822] p-3 border border-[#D7E2EC] dark:border-[#2A3F54] space-y-1.5">
            <div className="flex items-center justify-between text-xs font-mono">
              <span>
                {isUk ? 'Перевірено' : 'Tested'}: {scanProg.tested}/{scanProg.total || '?'}
              </span>
              <span className="text-emerald-700 dark:text-[#A4D007] font-bold">
                {isUk ? 'Робочих' : 'Verified'}: {scanProg.found}
              </span>
            </div>
            <div className="h-1.5 w-full rounded-full bg-[#DCE5EE] dark:bg-[#1B2838] overflow-hidden">
              <div
                className="h-full rounded-full bg-[#1A75B8] dark:bg-[#66C0F4] transition-all duration-200"
                style={{
                  width: `${
                    scanProg.total > 0
                      ? Math.min(100, Math.round((scanProg.tested / scanProg.total) * 100))
                      : 15
                  }%`,
                }}
              />
            </div>
          </div>
        )}

        {/* Verified Full-VPN Tunnel Servers */}
        {tunnelServers.length > 0 && (
          <div className="space-y-2">
            <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-[#4F6070] dark:text-[#8F98A0]">
              <span>
                {isUk
                  ? `Перевірені VPN-сервери (${tunnelServers.length})`
                  : `Verified Full-VPN Nodes (${tunnelServers.length})`}
              </span>
              <span className="text-emerald-700 dark:text-[#A4D007]">Telegram DC2 OK</span>
            </div>

            <div className="space-y-2 max-h-[260px] overflow-y-auto pr-0.5">
              {tunnelServers.map((srv, idx) => {
                const isCurrent =
                  isActive && vpn?.serverHost === srv.host && vpn?.serverPort === srv.port;
                return (
                  <div
                    key={srv.id}
                    className={`rounded-xl p-3 border flex items-center justify-between gap-2 ${
                      isCurrent
                        ? 'bg-[#1A75B8]/10 dark:bg-[#2A475E]/80 border-[#1A75B8] dark:border-[#66C0F4]'
                        : 'bg-[#F4F7FA] dark:bg-[#101822] border-[#D7E2EC] dark:border-[#2A3F54]'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-xs sm:text-sm font-bold text-[#171A21] dark:text-white flex items-center gap-1.5 truncate">
                        {idx === 0 && <Zap className="w-3.5 h-3.5 text-[#A4D007] shrink-0" />}
                        <span className="truncate">{srv.country}</span>
                        <span className="text-[10px] font-mono uppercase text-[#1A75B8] dark:text-[#66C0F4] shrink-0">
                          {srv.protocol}
                        </span>
                      </div>
                      <div className="text-[11px] font-mono tabular-nums text-[#4F6070] dark:text-[#8F98A0]">
                        {srv.host}:{srv.port} · {srv.latencyMs} ms
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleConnect('proxy', srv)}
                      className={`min-h-[40px] px-3 rounded-xl text-xs font-bold shrink-0 ${
                        isCurrent
                          ? 'bg-[#A4D007]/20 text-[#4E7A00] dark:text-[#A4D007]'
                          : 'bg-[#1A75B8] dark:bg-[#66C0F4] text-white dark:text-[#0F1722]'
                      }`}
                    >
                      {isCurrent
                        ? isUk
                          ? 'Активний'
                          : 'Active'
                        : isUk
                          ? 'Підключити'
                          : 'Connect'}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Instant 1-Tap Telegram MTProto Fake-TLS Section */}
        {mtprotoServers.length > 0 && (
          <div className="pt-2 border-t border-[#D7E2EC] dark:border-[#2A3F54] space-y-2">
            <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-[#4F6070] dark:text-[#8F98A0]">
              <span className="flex items-center gap-1">
                <Send className="w-3.5 h-3.5 text-[#1A75B8] dark:text-[#66C0F4]" />
                <span>
                  {isUk
                    ? `Миттєвий MTProto для Telegram (${mtprotoServers.length})`
                    : `Instant Telegram MTProto (${mtprotoServers.length})`}
                </span>
              </span>
            </div>
            <div className="space-y-2 max-h-[200px] overflow-y-auto pr-0.5">
              {mtprotoServers.slice(0, 6).map((mt) => (
                <div
                  key={mt.id}
                  className="rounded-xl bg-[#F4F7FA] dark:bg-[#101822] border border-[#D7E2EC] dark:border-[#2A3F54] p-2.5 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-[#171A21] dark:text-white truncate">
                      {mt.host}:{mt.port}
                    </div>
                    <div className="text-[11px] font-mono tabular-nums text-[#4F6070] dark:text-[#8F98A0]">
                      {mt.country} · {mt.latencyMs} ms
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      if (mt.secret) {
                        openAndroidTelegramProxy(mt.host, mt.port, mt.secret);
                      }
                    }}
                    className="min-h-[38px] px-3 rounded-xl bg-white dark:bg-[#1B2838] border border-[#1A75B8]/50 dark:border-[#66C0F4]/50 text-[#1A75B8] dark:text-[#66C0F4] text-xs font-bold flex items-center gap-1.5 shrink-0"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>Telegram</span>
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* Encrypted DoH DNS Profile Selector */}
      <section className="rounded-2xl bg-white dark:bg-[#1B2838] border border-[#C5D2DF] dark:border-[#2A3F54] p-4 shadow-sm space-y-2.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5">
            <Lock className="w-4 h-4 text-[#1A75B8] dark:text-[#66C0F4]" />
            <h3 className="text-sm font-bold text-[#171A21] dark:text-white">
              {isUk ? 'Шифрований DNS (DoH TLS 1.3)' : 'Encrypted DNS (DoH TLS 1.3)'}
            </h3>
          </div>
          <span className="text-[11px] font-mono text-[#1A75B8] dark:text-[#66C0F4]">
            {activePreset.primary}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2">
          {DNS_PRESETS.map((p) => {
            const selected = presetId === p.id;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => {
                  setPresetId(p.id);
                  if (isActive && selectedMode === 'dns') {
                    startAndroidVpnTunnel({
                      vpnMode: 'dns',
                      presetId: p.id,
                      dnsPrimary: p.primary,
                      dnsSecondary: p.secondary,
                      useDoh: true,
                      encryption,
                    });
                  }
                }}
                className={`rounded-xl p-2.5 border text-left min-h-[54px] transition-colors ${
                  selected
                    ? 'bg-[#1A75B8]/10 dark:bg-[#2A475E]/70 border-[#1A75B8] dark:border-[#66C0F4]'
                    : 'bg-[#F4F7FA] dark:bg-[#101822] border-[#D7E2EC] dark:border-[#2A3F54]'
                }`}
              >
                <div className="text-xs font-bold text-[#171A21] dark:text-white">{p.name}</div>
                <div className="text-[10px] text-[#4F6070] dark:text-[#8F98A0] truncate">
                  {isUk ? p.descUk : p.descEn}
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* OpenVPN TCP/443 Backup (VPNGate) */}
      <section className="rounded-2xl bg-white dark:bg-[#1B2838] border border-[#C5D2DF] dark:border-[#2A3F54] p-4 shadow-sm space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="flex items-center gap-1.5">
              <Globe className="w-4 h-4 text-[#1A75B8] dark:text-[#66C0F4]" />
              <h3 className="text-sm font-bold text-[#171A21] dark:text-white">
                {isUk ? 'Резервні OpenVPN (TCP 443)' : 'Backup OpenVPN (TCP 443)'}
              </h3>
            </div>
            <p className="mt-0.5 text-xs text-[#4F6070] dark:text-[#8F98A0]">
              {publicIp?.ok && publicIp.ip
                ? `${isUk ? 'Ваш IP' : 'Your IP'}: ${publicIp.ip}${
                    publicIp.country ? ` · ${publicIp.country}` : ''
                  }`
                : isUk
                  ? 'Профілі .ovpn із пріоритетом TCP 443 для OpenVPN Connect'
                  : 'TCP 443 .ovpn profiles for OpenVPN Connect'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => void handleLoadOvpn()}
            disabled={loadingOvpn}
            className="min-h-[40px] px-3 rounded-xl bg-[#F4F7FA] dark:bg-[#101822] border border-[#C5D2DF] dark:border-[#3A5A75] text-xs font-bold text-[#1A75B8] dark:text-[#66C0F4] flex items-center gap-1.5 shrink-0 disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingOvpn ? 'animate-spin' : ''}`} />
            <span>{ovpnServers.length > 0 ? (isUk ? 'Оновити' : 'Refresh') : 'VPNGate'}</span>
          </button>
        </div>

        {ovpnServers.length > 0 && (
          <>
            <div className="relative">
              <Search className="w-4 h-4 text-[#6B7C8D] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={ovpnQuery}
                onChange={(e) => setOvpnQuery(e.target.value)}
                placeholder={isUk ? 'Пошук країни або IP…' : 'Search country or IP…'}
                className="w-full min-h-[42px] pl-9 pr-3 rounded-xl bg-[#F4F7FA] dark:bg-[#101822] border border-[#C5D2DF] dark:border-[#2A3F54] text-xs text-[#171A21] dark:text-white"
              />
            </div>
            <div className="space-y-2 max-h-[240px] overflow-y-auto pr-0.5">
              {filteredOvpn.map((srv) => (
                <div
                  key={srv.ip}
                  className="rounded-xl bg-[#F4F7FA] dark:bg-[#101822] border border-[#D7E2EC] dark:border-[#2A3F54] p-2.5 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-[#171A21] dark:text-white truncate">
                      {srv.countryCode ? `[${srv.countryCode}] ` : ''}
                      {srv.country}
                      {srv.proto && (
                        <span className="ml-1.5 text-[10px] font-mono text-[#1A75B8] dark:text-[#66C0F4]">
                          {srv.proto}/{srv.port || 443}
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] font-mono tabular-nums text-[#4F6070] dark:text-[#8F98A0]">
                      {srv.ip} · {srv.speedMbps} Mbps · {srv.pingMs} ms
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={openingIp === srv.ip}
                    onClick={() => void handleOpenOvpn(srv)}
                    className="min-h-[38px] px-2.5 rounded-xl bg-white dark:bg-[#1B2838] border border-[#C5D2DF] dark:border-[#3A5A75] text-xs font-semibold text-[#1A75B8] dark:text-[#66C0F4] flex items-center gap-1 shrink-0"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>.ovpn</span>
                  </button>
                </div>
              ))}
            </div>
          </>
        )}
      </section>

      {/* Modern Traffic Encryption Bottom Sheet */}
      {encSheetOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-end justify-center"
          onClick={() => setEncSheetOpen(false)}
        >
          <div
            className="w-full max-w-[600px] max-h-[88dvh] overflow-y-auto rounded-t-3xl bg-white dark:bg-[#1B2838] border-t border-[#C5D2DF] dark:border-[#2A3F54] p-4 pb-6 space-y-3.5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-[#1A75B8]/12 dark:bg-[#66C0F4]/15 text-[#1A75B8] dark:text-[#66C0F4] flex items-center justify-center shrink-0">
                  <KeyRound className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm sm:text-base font-bold text-[#171A21] dark:text-white truncate">
                    {isUk ? 'Шифрування трафіку і з’єднань' : 'Traffic & Connection Encryption'}
                  </h3>
                  <p className="text-[11px] text-[#4F6070] dark:text-[#8F98A0] truncate">
                    X25519 · AES-256-GCM · ChaCha20-Poly1305 · TLS 1.3
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setEncSheetOpen(false)}
                aria-label="Close"
                className="min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center text-[#6B7C8D] hover:text-[#171A21] dark:hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* 1-Tap Maximum Encryption CTA */}
            <button
              type="button"
              onClick={() => handleApplyEncryption(ENCRYPTION_PRESETS.maximum, true)}
              className="w-full min-h-[52px] px-4 rounded-2xl bg-gradient-to-r from-[#1A75B8] to-[#0E9F6E] text-white font-bold text-xs sm:text-sm flex items-center justify-center gap-2 shadow-md active:scale-[0.98] transition-transform"
            >
              <Lock className="w-4 h-4 shrink-0" />
              <span>
                {isUk
                  ? 'Максимально зашифрувати трафік зараз'
                  : 'Enable Maximum Encryption Now'}
              </span>
            </button>

            {/* 3 Modern Cryptographic Models */}
            <div className="space-y-2">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[#4F6070] dark:text-[#8F98A0]">
                {isUk ? 'Модель шифрування' : 'Encryption Model'}
              </div>
              {(
                [
                  {
                    id: 'maximum' as AndroidEncryptionProfile,
                    titleUk: 'Максимум (Tor 3-Hop Onion + X25519 + AES-256)',
                    titleEn: 'Maximum (Tor 3-Hop Onion + X25519 + AES-256)',
                    descUk:
                      '3-рівневе цибулеве шифрування (Curve25519 + AES-256-CTR + Ed25519), TLS 1.3 AEAD, трафік-падінг, ізоляція ланцюжків та суворий Kill Switch.',
                    descEn:
                      '3-hop onion encryption (Curve25519 + AES-256-CTR + Ed25519), strict TLS 1.3 AEAD, traffic padding, circuit isolation & Kill Switch.',
                  },
                  {
                    id: 'turbo_dpi' as AndroidEncryptionProfile,
                    titleUk: 'Турбо + Anti-DPI (TLS 1.3 + ChaCha20-Poly1305)',
                    titleEn: 'Turbo + Anti-DPI (TLS 1.3 + ChaCha20-Poly1305)',
                    descUk:
                      'Швидкий повний тунель 0.0.0.0/0, фрагментація TLS ClientHello SNI проти DPI-фаєрволів, суворий DoH TLS 1.3 та блокування витоків IPv6.',
                    descEn:
                      'Fast 0.0.0.0/0 full tunnel, TLS ClientHello SNI fragmentation against DPI firewalls, strict DoH TLS 1.3 & IPv6 leak block.',
                  },
                  {
                    id: 'standard' as AndroidEncryptionProfile,
                    titleUk: 'Стандартне (TLS 1.3 DoH + Full Tunnel)',
                    titleEn: 'Standard (TLS 1.3 DoH + Full Tunnel)',
                    descUk:
                      'Баланс максимальної швидкості та шифрованого DNS-over-HTTPS (AES-256-GCM / ChaCha20-Poly1305).',
                    descEn:
                      'Balanced throughput with encrypted DNS-over-HTTPS (AES-256-GCM / ChaCha20-Poly1305).',
                  },
                ] as const
              ).map((item) => {
                const selected = encryption.profile === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => updateEncryption(ENCRYPTION_PRESETS[item.id])}
                    className={`w-full rounded-xl p-3 border text-left transition-colors ${
                      selected
                        ? 'bg-[#1A75B8]/12 dark:bg-[#2A475E] border-[#1A75B8] dark:border-[#66C0F4]'
                        : 'bg-[#F4F7FA] dark:bg-[#101822] border-[#D7E2EC] dark:border-[#2A3F54]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-[#171A21] dark:text-white">
                        {isUk ? item.titleUk : item.titleEn}
                      </span>
                      {selected && (
                        <CheckCircle2 className="w-4 h-4 text-[#1A75B8] dark:text-[#A4D007] shrink-0" />
                      )}
                    </div>
                    <p className="mt-1 text-[11px] text-[#4F6070] dark:text-[#B8C7D4] leading-snug">
                      {isUk ? item.descUk : item.descEn}
                    </p>
                  </button>
                );
              })}
            </div>

            {/* Granular Cryptographic Hardening Switches */}
            <div className="space-y-2">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[#4F6070] dark:text-[#8F98A0]">
                {isUk ? 'Параметри криптозахисту' : 'Cryptographic Hardening'}
              </div>
              {(
                [
                  {
                    key: 'strictTls13' as const,
                    labelUk: 'Суворий TLS 1.3 AEAD',
                    labelEn: 'Strict TLS 1.3 AEAD',
                    subUk: 'Лише AES-256-GCM та ChaCha20-Poly1305 (без застарілих шифрів)',
                    subEn: 'AES-256-GCM & ChaCha20-Poly1305 only (blocks legacy ciphers)',
                  },
                  {
                    key: 'antiDpi' as const,
                    labelUk: 'Anti-DPI фрагментація TLS ClientHello',
                    labelEn: 'Anti-DPI TLS ClientHello Fragmentation',
                    subUk: 'Розбиває SNI-заголовок для обходу корпоративного DPI',
                    subEn: 'Splits initial TLS SNI record to evade corporate DPI inspection',
                  },
                  {
                    key: 'torPadding' as const,
                    labelUk: 'Tor Traffic Padding + Ізоляція ланцюжків',
                    labelEn: 'Tor Traffic Padding + Stream Isolation',
                    subUk: 'Маскує обсяг пакетів і розділяє маршрути для кожного хоста',
                    subEn: 'Pads packet timing & isolates 3-hop circuits per destination',
                  },
                  {
                    key: 'killSwitch' as const,
                    labelUk: 'Kill Switch (блокувати відкритий трафік)',
                    labelEn: 'Kill Switch (No Plaintext Fallback)',
                    subUk: 'Забороняє відкат на відкритий UDP/53 DNS та нешифровані проксі',
                    subEn: 'Never falls back to plain UDP/53 DNS or unencrypted proxy nodes',
                  },
                  {
                    key: 'blockIpv6Leaks' as const,
                    labelUk: 'Блокування витоків IPv6 (::/0)',
                    labelEn: 'IPv6 Leak Protection (::/0)',
                    subUk: 'Перехоплює IPv6 у VPN-інтерфейсі, щоб уникнути витоку IP',
                    subEn: 'Traps IPv6 routes inside TUN to prevent dual-stack IP leaks',
                  },
                  {
                    key: 'isolateLan' as const,
                    labelUk: 'Zero-Trust ізоляція Wi-Fi (LAN)',
                    labelEn: 'Zero-Trust Wi-Fi (LAN Isolation)',
                    subUk: 'Блокує прямі локальні запити у публічних Wi-Fi мережах',
                    subEn: 'Blocks direct RFC1918 LAN bypass on untrusted public Wi-Fi',
                  },
                ] as const
              ).map((opt) => {
                const enabled = encryption[opt.key];
                return (
                  <div
                    key={opt.key}
                    className="rounded-xl bg-[#F4F7FA] dark:bg-[#101822] border border-[#D7E2EC] dark:border-[#2A3F54] px-3 py-2.5 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[#171A21] dark:text-white">
                        {isUk ? opt.labelUk : opt.labelEn}
                      </div>
                      <div className="text-[10px] text-[#4F6070] dark:text-[#8F98A0] leading-tight">
                        {isUk ? opt.subUk : opt.subEn}
                      </div>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={enabled}
                      onClick={() => updateEncryption({ ...encryption, [opt.key]: !enabled })}
                      className={`relative w-11 h-6 rounded-full transition-colors shrink-0 ${
                        enabled
                          ? 'bg-[#1A75B8] dark:bg-[#66C0F4]'
                          : 'bg-[#C5D2DF] dark:bg-[#2A3F54]'
                      }`}
                    >
                      <span
                        className={`block w-5 h-5 rounded-full bg-white shadow-sm transform transition-transform ${
                          enabled ? 'translate-x-[22px]' : 'translate-x-[2px]'
                        }`}
                      />
                    </button>
                  </div>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => handleApplyEncryption(encryption, !isActive)}
              className="w-full min-h-[48px] rounded-xl bg-[#1A75B8] dark:bg-[#66C0F4] text-white dark:text-[#0F1722] text-sm font-bold flex items-center justify-center gap-2"
            >
              <ShieldCheck className="w-4 h-4" />
              <span>
                {isActive
                  ? isUk
                    ? 'Застосувати та перепідключити VPN'
                    : 'Apply & Reconnect VPN'
                  : isUk
                    ? 'Застосувати і зашифрувати трафік'
                    : 'Apply & Encrypt Traffic'}
              </span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
