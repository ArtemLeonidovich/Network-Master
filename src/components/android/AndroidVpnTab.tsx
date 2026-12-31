import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  ExternalLink,
  Globe,
  Lock,
  Power,
  RefreshCw,
  Search,
  Settings,
  Shield,
  ShieldCheck,
  ShieldOff,
} from 'lucide-react';
import { Lang } from '../../i18n';
import {
  AndroidPublicIpInfo,
  AndroidVpnGateServer,
  AndroidVpnStatus,
  AndroidVpnVerifyResult,
  fetchAndroidPublicIp,
  fetchAndroidVpnGateServers,
  getAndroidVpnStatus,
  isAndroidApp,
  openAndroidOvpnProfile,
  openAndroidSystemSettings,
  toggleAndroidVpnGuard,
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
    descUk: 'Максимальна швидкість + DoH TLS 1.3',
    descEn: 'Fastest global resolver + DoH TLS 1.3',
  },
  {
    id: 'adguard',
    name: 'AdGuard DNS',
    primary: '94.140.14.14',
    secondary: '94.140.15.15',
    descUk: 'Блокування реклами і трекерів у всіх додатках',
    descEn: 'Blocks ads & trackers across all apps',
  },
  {
    id: 'quad9',
    name: 'Quad9 Security',
    primary: '9.9.9.9',
    secondary: '149.112.112.112',
    descUk: 'Захист від фішингу та шкідливих доменів',
    descEn: 'Malware & phishing domain protection',
  },
  {
    id: 'google',
    name: 'Google DNS',
    primary: '8.8.8.8',
    secondary: '8.8.4.4',
    descUk: 'Стабільний універсальний DNS із DoH',
    descEn: 'Reliable global resolver with DoH',
  },
  {
    id: 'custom',
    name: 'Custom DNS',
    primary: '1.1.1.1',
    secondary: '8.8.8.8',
    descUk: 'Власні IPv4-адреси DNS-серверів',
    descEn: 'Custom IPv4 DNS server addresses',
  },
];

const IPV4_RE = /^((25[0-5]|2[0-4]\d|[01]?\d\d?)\.){3}(25[0-5]|2[0-4]\d|[01]?\d\d?)$/;

function formatDuration(startedAt: number, now: number): string {
  if (!startedAt || startedAt <= 0) return '00:00';
  const sec = Math.max(0, Math.floor((now - startedAt) / 1000));
  const hrs = Math.floor(sec / 3600);
  const mins = Math.floor((sec % 3600) / 60);
  const rem = sec % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return hrs > 0 ? `${pad(hrs)}:${pad(mins)}:${pad(rem)}` : `${pad(mins)}:${pad(rem)}`;
}

export function AndroidVpnTab({
  lang,
  vpn,
  onRefreshVpn,
  onNotify,
}: AndroidVpnTabProps) {
  const isUk = lang === 'uk';
  const native = isAndroidApp();

  const [presetId, setPresetId] = useState<string>(() => vpn?.presetId || 'cloudflare');
  const [customPrimary, setCustomPrimary] = useState<string>('1.1.1.1');
  const [customSecondary, setCustomSecondary] = useState<string>('1.0.0.1');
  const [useDoh, setUseDoh] = useState<boolean>(() => (vpn ? vpn.useDoh : true));
  const [switching, setSwitching] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const [verifying, setVerifying] = useState(false);
  const [verifyResult, setVerifyResult] = useState<AndroidVpnVerifyResult | null>(null);

  const [publicIp, setPublicIp] = useState<AndroidPublicIpInfo | null>(null);
  const [servers, setServers] = useState<AndroidVpnGateServer[]>([]);
  const [loadingServers, setLoadingServers] = useState(false);
  const [serverError, setServerError] = useState('');
  const [serverQuery, setServerQuery] = useState('');
  const [openingIp, setOpeningIp] = useState<string | null>(null);

  const isActive = Boolean(vpn?.active);

  // Sync preset selection if VPN is already running from Android notification/previous launch
  useEffect(() => {
    if (vpn?.active && vpn.presetId) {
      setPresetId(vpn.presetId);
      setUseDoh(vpn.useDoh);
      if (vpn.presetId === 'custom' && vpn.dnsPrimary) {
        setCustomPrimary(vpn.dnsPrimary);
        if (vpn.dnsSecondary) setCustomSecondary(vpn.dnsSecondary);
      }
    }
  }, [vpn?.active, vpn?.presetId, vpn?.useDoh, vpn?.dnsPrimary, vpn?.dnsSecondary]);

  // Live 1-second timer & status refresh while VPN is active
  useEffect(() => {
    if (!isActive) return;
    const id = window.setInterval(() => {
      setNowMs(Date.now());
      onRefreshVpn();
    }, 1500);
    return () => window.clearInterval(id);
  }, [isActive, onRefreshVpn]);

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

  const effectivePrimary = presetId === 'custom' ? customPrimary.trim() : activePreset.primary;
  const effectiveSecondary = presetId === 'custom' ? customSecondary.trim() : activePreset.secondary;

  const startOrUpdateVpn = (targetPreset: string, p1: string, p2: string, doh: boolean) => {
    if (!native) {
      onNotify(
        isUk
          ? 'Вбудований Android VpnService працює у встановленому APK на телефоні.'
          : 'Native Android VpnService runs inside the installed Android APK.',
        'error'
      );
      return;
    }
    if (!IPV4_RE.test(p1)) {
      onNotify(
        isUk ? 'Введіть коректний IPv4 для основного DNS.' : 'Enter a valid IPv4 primary DNS.',
        'error'
      );
      return;
    }
    const safeSecondary = IPV4_RE.test(p2) ? p2 : '1.0.0.1';
    setSwitching(true);
    setVerifyResult(null);
    toggleAndroidVpnGuard(true, targetPreset, p1, safeSecondary, doh);
    // Poll native status over next 3s (gives user time to accept Android VPN dialog on first run)
    [400, 1000, 2000, 3200].forEach((delay, idx) => {
      window.setTimeout(() => {
        onRefreshVpn();
        const fresh = getAndroidVpnStatus();
        if (fresh?.active) {
          setSwitching(false);
        } else if (idx === 3) {
          setSwitching(false);
        }
      }, delay);
    });
  };

  const handleToggleVpn = () => {
    if (isActive) {
      setSwitching(true);
      setVerifyResult(null);
      toggleAndroidVpnGuard(false, presetId, effectivePrimary, effectiveSecondary, useDoh);
      window.setTimeout(() => {
        onRefreshVpn();
        setSwitching(false);
      }, 450);
      return;
    }
    startOrUpdateVpn(presetId, effectivePrimary, effectiveSecondary, useDoh);
  };

  const handleSelectPreset = (p: DnsPreset) => {
    setPresetId(p.id);
    if (isActive && p.id !== 'custom') {
      startOrUpdateVpn(p.id, p.primary, p.secondary, useDoh);
    }
  };

  const handleToggleDoh = () => {
    const next = !useDoh;
    setUseDoh(next);
    if (isActive) {
      startOrUpdateVpn(presetId, effectivePrimary, effectiveSecondary, next);
    }
  };

  const handleVerifyVpn = async () => {
    setVerifying(true);
    const res = await verifyAndroidVpn();
    setVerifyResult(res);
    setVerifying(false);
    onRefreshVpn();
    if (res.ok) {
      onNotify(
        isUk
          ? `VPN працює справно (${res.latencyMs ?? 0} мс)`
          : `VPN verified successfully (${res.latencyMs ?? 0} ms)`
      );
    } else {
      onNotify(
        res.lastError ||
          res.dnsError ||
          (isUk ? 'Тунель VPN не активний або DNS не відповів' : 'VPN tunnel inactive or DNS failed'),
        'error'
      );
    }
  };

  const handleLoadServers = async () => {
    setLoadingServers(true);
    setServerError('');
    const res = await fetchAndroidVpnGateServers();
    setLoadingServers(false);
    if (res.ok && res.servers.length > 0) {
      setServers(res.servers);
      onNotify(
        isUk
          ? `Завантажено ${res.servers.length} OpenVPN-серверів`
          : `Loaded ${res.servers.length} OpenVPN servers`
      );
    } else {
      setServerError(
        res.error ||
          (isUk ? 'Не вдалося завантажити список VPNGate.' : 'Unable to load VPNGate server list.')
      );
    }
  };

  const handleOpenOvpn = async (srv: AndroidVpnGateServer) => {
    if (!native) {
      onNotify(
        isUk
          ? 'Імпорт .ovpn в OpenVPN Connect доступний у встановленому Android APK.'
          : '.ovpn launch into OpenVPN Connect requires the installed Android APK.',
        'error'
      );
      return;
    }
    setOpeningIp(srv.ip);
    const res = await openAndroidOvpnProfile(srv.ip);
    setOpeningIp(null);
    if (res.ok) {
      onNotify(
        isUk
          ? `Профіль ${srv.country} (${res.filename || srv.ip}) відкрито та збережено в Downloads`
          : `Profile ${srv.country} (${res.filename || srv.ip}) opened & saved to Downloads`
      );
    } else {
      onNotify(
        res.error || (isUk ? 'Не вдалося відкрити .ovpn профіль' : 'Failed to open .ovpn profile'),
        'error'
      );
    }
  };

  const filteredServers = useMemo(() => {
    const q = serverQuery.trim().toLowerCase();
    if (!q) return servers.slice(0, 20);
    return servers
      .filter(
        (s) =>
          s.country.toLowerCase().includes(q) ||
          s.countryCode.toLowerCase().includes(q) ||
          s.ip.includes(q)
      )
      .slice(0, 20);
  }, [servers, serverQuery]);

  return (
    <div className="space-y-4">
      {/* Hero VPN Guard Card */}
      <section className="rounded-2xl bg-white dark:bg-[#1B2838] border border-[#C5D2DF] dark:border-[#2A3F54] p-4 shadow-sm">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#4F6070] dark:text-[#8F98A0]">
              {isUk ? 'Вбудований Android VPN' : 'Built-in Android VPN'}
            </p>
            <h2 className="mt-0.5 text-lg font-bold text-[#171A21] dark:text-white">
              {isActive
                ? isUk
                  ? 'Захист DNS Guard активний'
                  : 'DNS Guard Connected'
                : isUk
                  ? 'VPN DNS Guard вимкнено'
                  : 'VPN DNS Guard Off'}
            </h2>
            <p className="mt-0.5 text-xs text-[#4F6070] dark:text-[#B8C7D4]">
              {isActive
                ? `${vpn?.dnsPrimary || effectivePrimary} · ${
                    vpn?.useDoh ? 'DNS-over-HTTPS (TLS 1.3)' : 'UDP/53'
                  }`
                : isUk
                  ? 'Шифрований DoH-тунель без втрати швидкості інтернету'
                  : 'Encrypted DoH DNS tunnel without slowing down traffic'}
            </p>
          </div>
          <div
            className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 ${
              isActive
                ? 'bg-[#A4D007]/15 text-[#4E7A00] dark:text-[#A4D007]'
                : 'bg-[#DCE5EE] dark:bg-[#101822] text-[#4F6070] dark:text-[#8F98A0]'
            }`}
          >
            {isActive ? <ShieldCheck className="w-6 h-6" /> : <ShieldOff className="w-6 h-6" />}
          </div>
        </div>

        {/* Big Primary Connect / Disconnect Button */}
        <button
          type="button"
          onClick={handleToggleVpn}
          disabled={switching}
          className={`mt-4 w-full min-h-[54px] rounded-2xl font-bold text-base flex items-center justify-center gap-2.5 transition-all active:scale-[0.98] disabled:opacity-60 ${
            isActive
              ? 'bg-red-600 hover:bg-red-700 text-white shadow-md shadow-red-600/20'
              : 'bg-[#1A75B8] hover:bg-[#15639D] dark:bg-[#66C0F4] dark:hover:bg-[#53B1E8] text-white dark:text-[#0F1722] shadow-md shadow-[#1A75B8]/25'
          }`}
        >
          <Power className="w-5 h-5" />
          <span>
            {switching
              ? isUk
                ? 'Перемикання VPN…'
                : 'Switching VPN…'
              : isActive
                ? isUk
                  ? 'Вимкнути VPN'
                  : 'Disconnect VPN'
                : isUk
                  ? 'Увімкнути VPN DNS Guard'
                  : 'Connect VPN DNS Guard'}
          </span>
        </button>

        {/* Live Telemetry Strip */}
        <div className="mt-3.5 grid grid-cols-3 gap-2">
          <div className="rounded-xl bg-[#F4F7FA] dark:bg-[#101822] px-3 py-2.5 border border-[#D7E2EC] dark:border-[#2A3F54]">
            <div className="text-[10px] uppercase tracking-wider text-[#6B7C8D] dark:text-[#8F98A0]">
              {isUk ? 'Час сесії' : 'Session'}
            </div>
            <div className="mt-0.5 text-sm font-mono font-bold tabular-nums text-[#171A21] dark:text-white">
              {isActive ? formatDuration(vpn?.startedAt || 0, nowMs) : '00:00'}
            </div>
          </div>

          <div className="rounded-xl bg-[#F4F7FA] dark:bg-[#101822] px-3 py-2.5 border border-[#D7E2EC] dark:border-[#2A3F54]">
            <div className="text-[10px] uppercase tracking-wider text-[#6B7C8D] dark:text-[#8F98A0]">
              {isUk ? 'Пакети Tx/Rx' : 'Packets Tx/Rx'}
            </div>
            <div className="mt-0.5 text-sm font-mono font-bold tabular-nums text-[#171A21] dark:text-white">
              {vpn?.txPackets ?? 0} / {vpn?.rxPackets ?? 0}
            </div>
          </div>

          <div className="rounded-xl bg-[#F4F7FA] dark:bg-[#101822] px-3 py-2.5 border border-[#D7E2EC] dark:border-[#2A3F54]">
            <div className="text-[10px] uppercase tracking-wider text-[#6B7C8D] dark:text-[#8F98A0]">
              {isUk ? 'Затримка DNS' : 'DNS Latency'}
            </div>
            <div className="mt-0.5 text-sm font-mono font-bold tabular-nums text-[#1A75B8] dark:text-[#66C0F4]">
              {vpn && vpn.lastLatencyMs > 0 ? `${vpn.lastLatencyMs} ms` : '—'}
            </div>
          </div>
        </div>

        {/* Last resolved domain + DoH vs UDP stats */}
        {isActive && vpn && (
          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#4F6070] dark:text-[#B8C7D4] px-1">
            <span className="font-mono truncate max-w-[65%]">
              {vpn.lastDomain
                ? `${isUk ? 'Останній запит' : 'Last query'}: ${vpn.lastDomain}`
                : isUk
                  ? 'Очікування DNS-запитів…'
                  : 'Waiting for DNS queries…'}
            </span>
            <span className="font-mono tabular-nums text-[#1A75B8] dark:text-[#66C0F4]">
              DoH: {vpn.dohQueries} · UDP: {vpn.udpQueries}
            </span>
          </div>
        )}

        {/* Native VPN Error Banner */}
        {vpn?.lastError && (
          <div className="mt-3 rounded-xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800/70 p-3 flex items-start gap-2 text-xs text-red-700 dark:text-red-300">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span className="break-words">{vpn.lastError}</span>
          </div>
        )}

        {/* Live Verification Button + Result */}
        <div className="mt-3 pt-3 border-t border-[#D7E2EC] dark:border-[#2A3F54] flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => void handleVerifyVpn()}
            disabled={verifying}
            className="min-h-[44px] flex-1 rounded-xl bg-[#F4F7FA] dark:bg-[#101822] hover:bg-[#DCE5EE] dark:hover:bg-[#223447] border border-[#C5D2DF] dark:border-[#2A3F54] text-xs font-semibold text-[#171A21] dark:text-white flex items-center justify-center gap-2 transition-colors disabled:opacity-60"
          >
            <RefreshCw className={`w-4 h-4 ${verifying ? 'animate-spin' : ''}`} />
            <span>
              {verifying
                ? isUk
                  ? 'Перевірка тунелю…'
                  : 'Checking tunnel…'
                : isUk
                  ? 'Перевірити роботу VPN'
                  : 'Verify VPN Tunnel'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => openAndroidSystemSettings('vpn')}
            className="min-h-[44px] px-3.5 rounded-xl bg-[#F4F7FA] dark:bg-[#101822] hover:bg-[#DCE5EE] dark:hover:bg-[#223447] border border-[#C5D2DF] dark:border-[#2A3F54] text-xs font-semibold text-[#171A21] dark:text-white flex items-center gap-1.5"
          >
            <Settings className="w-4 h-4" />
            <span>{isUk ? 'Системні' : 'System'}</span>
          </button>
        </div>

        {verifyResult && (
          <div
            className={`mt-2.5 rounded-xl p-3 border text-xs flex items-start gap-2.5 ${
              verifyResult.ok
                ? 'bg-emerald-50 dark:bg-emerald-950/35 border-emerald-200 dark:border-emerald-800/60 text-emerald-800 dark:text-emerald-200'
                : 'bg-amber-50 dark:bg-amber-950/35 border-amber-200 dark:border-amber-800/60 text-amber-800 dark:text-amber-200'
            }`}
          >
            {verifyResult.ok ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600 dark:text-emerald-400" />
            ) : (
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
            )}
            <div className="space-y-0.5 font-mono text-[11px]">
              <div>
                TUN: {verifyResult.tunnelActive ? 'OK (10.214.0.2)' : 'OFF'} · DoH:{' '}
                {verifyResult.dohReachable ? 'OK' : 'UDP fallback'}
              </div>
              {verifyResult.resolvedIp && (
                <div>
                  DNS test: {verifyResult.resolvedIp} ({verifyResult.latencyMs ?? 0} ms)
                </div>
              )}
              {(verifyResult.dnsError || verifyResult.lastError) && (
                <div className="font-sans text-red-700 dark:text-red-300">
                  {verifyResult.dnsError || verifyResult.lastError}
                </div>
              )}
            </div>
          </div>
        )}
      </section>

      {/* DNS Provider Presets + DoH Switch */}
      <section className="rounded-2xl bg-white dark:bg-[#1B2838] border border-[#C5D2DF] dark:border-[#2A3F54] p-4 shadow-sm space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-[#171A21] dark:text-white">
              {isUk ? 'Захищений DNS-сервер' : 'Protected DNS Provider'}
            </h3>
            <p className="text-xs text-[#4F6070] dark:text-[#8F98A0]">
              {isUk
                ? 'Виберіть профіль шифрування або блокування реклами'
                : 'Choose encryption or ad-blocking profile'}
            </p>
          </div>
          <button
            type="button"
            onClick={handleToggleDoh}
            role="switch"
            aria-checked={useDoh}
            className={`min-h-[38px] px-3 rounded-xl text-xs font-semibold border flex items-center gap-1.5 transition-colors ${
              useDoh
                ? 'bg-[#1A75B8]/12 dark:bg-[#66C0F4]/15 border-[#1A75B8]/40 dark:border-[#66C0F4]/40 text-[#1A75B8] dark:text-[#66C0F4]'
                : 'bg-[#F4F7FA] dark:bg-[#101822] border-[#C5D2DF] dark:border-[#2A3F54] text-[#4F6070] dark:text-[#8F98A0]'
            }`}
          >
            <Lock className="w-3.5 h-3.5" />
            <span>DoH {useDoh ? 'ON' : 'OFF'}</span>
          </button>
        </div>

        <div className="space-y-2">
          {DNS_PRESETS.map((p) => {
            const selected = presetId === p.id;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => handleSelectPreset(p)}
                className={`w-full text-left rounded-xl p-3 border transition-colors min-h-[56px] flex items-center justify-between gap-3 ${
                  selected
                    ? 'bg-[#1A75B8]/10 dark:bg-[#2A475E]/70 border-[#1A75B8] dark:border-[#66C0F4]'
                    : 'bg-[#F4F7FA] dark:bg-[#101822] border-[#D7E2EC] dark:border-[#2A3F54] hover:border-[#8FA5BA]'
                }`}
              >
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-[#171A21] dark:text-white">
                    {p.name}
                  </div>
                  <div className="text-xs text-[#4F6070] dark:text-[#B8C7D4] truncate">
                    {isUk ? p.descUk : p.descEn}
                  </div>
                </div>
                <span className="text-xs font-mono tabular-nums text-[#1A75B8] dark:text-[#66C0F4] shrink-0">
                  {p.id === 'custom' ? 'IPv4' : p.primary}
                </span>
              </button>
            );
          })}
        </div>

        {presetId === 'custom' && (
          <div className="pt-2 space-y-2">
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] font-medium text-[#4F6070] dark:text-[#8F98A0] mb-1">
                  DNS 1
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  value={customPrimary}
                  onChange={(e) => setCustomPrimary(e.target.value)}
                  placeholder="1.1.1.1"
                  className="w-full min-h-[44px] px-3 rounded-xl bg-[#F4F7FA] dark:bg-[#101822] border border-[#C5D2DF] dark:border-[#2A3F54] text-sm font-mono text-[#171A21] dark:text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[#4F6070] dark:text-[#8F98A0] mb-1">
                  DNS 2
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  value={customSecondary}
                  onChange={(e) => setCustomSecondary(e.target.value)}
                  placeholder="1.0.0.1"
                  className="w-full min-h-[44px] px-3 rounded-xl bg-[#F4F7FA] dark:bg-[#101822] border border-[#C5D2DF] dark:border-[#2A3F54] text-sm font-mono text-[#171A21] dark:text-white"
                />
              </div>
            </div>
            {isActive && (
              <button
                type="button"
                onClick={() =>
                  startOrUpdateVpn('custom', customPrimary.trim(), customSecondary.trim(), useDoh)
                }
                className="w-full min-h-[44px] rounded-xl bg-[#1A75B8] dark:bg-[#66C0F4] text-white dark:text-[#0F1722] text-xs font-bold"
              >
                {isUk ? 'Застосувати власний DNS' : 'Apply Custom DNS'}
              </button>
            )}
          </div>
        )}
      </section>

      {/* Full IP-Change VPN (VPNGate -> OpenVPN Connect) */}
      <section className="rounded-2xl bg-white dark:bg-[#1B2838] border border-[#C5D2DF] dark:border-[#2A3F54] p-4 shadow-sm space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="flex items-center gap-1.5">
              <Globe className="w-4 h-4 text-[#1A75B8] dark:text-[#66C0F4]" />
              <h3 className="text-sm font-bold text-[#171A21] dark:text-white">
                {isUk ? 'Повна зміна IP (OpenVPN)' : 'Full IP Change (OpenVPN)'}
              </h3>
            </div>
            <p className="mt-0.5 text-xs text-[#4F6070] dark:text-[#8F98A0]">
              {publicIp?.ok && publicIp.ip
                ? `${isUk ? 'Ваш IP' : 'Your IP'}: ${publicIp.ip}${
                    publicIp.country ? ` · ${publicIp.country}` : ''
                  }`
                : isUk
                  ? 'Безкоштовні публічні сервери VPNGate для OpenVPN Connect'
                  : 'Free public VPNGate servers for OpenVPN Connect'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => void handleLoadServers()}
            disabled={loadingServers}
            className="min-h-[40px] px-3 rounded-xl bg-[#1A75B8] dark:bg-[#66C0F4] text-white dark:text-[#0F1722] text-xs font-bold flex items-center gap-1.5 shrink-0 disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingServers ? 'animate-spin' : ''}`} />
            <span>{servers.length > 0 ? (isUk ? 'Оновити' : 'Refresh') : isUk ? 'Сервери' : 'Load'}</span>
          </button>
        </div>

        {serverError && (
          <div className="rounded-xl bg-amber-50 dark:bg-amber-950/35 border border-amber-200 dark:border-amber-800/60 p-3 text-xs text-amber-800 dark:text-amber-200">
            {serverError}
          </div>
        )}

        {servers.length > 0 && (
          <>
            <div className="relative">
              <Search className="w-4 h-4 text-[#6B7C8D] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={serverQuery}
                onChange={(e) => setServerQuery(e.target.value)}
                placeholder={isUk ? 'Пошук країни або IP…' : 'Search country or IP…'}
                className="w-full min-h-[44px] pl-9 pr-3 rounded-xl bg-[#F4F7FA] dark:bg-[#101822] border border-[#C5D2DF] dark:border-[#2A3F54] text-sm text-[#171A21] dark:text-white"
              />
            </div>

            <div className="space-y-2 max-h-[340px] overflow-y-auto pr-0.5">
              {filteredServers.map((srv) => (
                <div
                  key={srv.ip}
                  className="rounded-xl bg-[#F4F7FA] dark:bg-[#101822] border border-[#D7E2EC] dark:border-[#2A3F54] p-3 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-[#171A21] dark:text-white truncate">
                      {srv.countryCode ? `[${srv.countryCode}] ` : ''}
                      {srv.country}
                    </div>
                    <div className="text-[11px] font-mono tabular-nums text-[#4F6070] dark:text-[#8F98A0]">
                      {srv.ip} · {srv.speedMbps} Mbps · {srv.pingMs} ms
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={openingIp === srv.ip}
                    onClick={() => void handleOpenOvpn(srv)}
                    className="min-h-[40px] px-3 rounded-xl bg-white dark:bg-[#1B2838] border border-[#C5D2DF] dark:border-[#3A5A75] text-xs font-semibold text-[#1A75B8] dark:text-[#66C0F4] flex items-center gap-1.5 shrink-0 disabled:opacity-60"
                  >
                    {openingIp === srv.ip ? (
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Download className="w-3.5 h-3.5" />
                    )}
                    <span>.ovpn</span>
                  </button>
                </div>
              ))}
            </div>
          </>
        )}

        <div className="rounded-xl bg-[#F4F7FA] dark:bg-[#101822] p-3 border border-[#D7E2EC] dark:border-[#2A3F54] flex items-center justify-between gap-2 text-xs text-[#4F6070] dark:text-[#B8C7D4]">
          <div className="flex items-center gap-2 min-w-0">
            <Shield className="w-4 h-4 text-[#1A75B8] dark:text-[#66C0F4] shrink-0" />
            <span>
              {isUk
                ? 'Android Private DNS (DoT) також доступний у налаштуваннях системи.'
                : 'Android Private DNS (DoT) is also available in system settings.'}
            </span>
          </div>
          <button
            type="button"
            onClick={() => openAndroidSystemSettings('private_dns')}
            className="min-h-[36px] px-2.5 rounded-lg text-[#1A75B8] dark:text-[#66C0F4] font-semibold flex items-center gap-1 shrink-0"
          >
            <ExternalLink className="w-3.5 h-3.5" />
          </button>
        </div>
      </section>
    </div>
  );
}
