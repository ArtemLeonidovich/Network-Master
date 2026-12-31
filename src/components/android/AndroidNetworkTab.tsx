import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Copy,
  ExternalLink,
  Globe,
  Lock,
  Radio,
  RefreshCw,
  Router,
  Signal,
  Wifi,
} from 'lucide-react';
import { Lang } from '../../i18n';
import {
  AndroidPingResult,
  AndroidPublicIpInfo,
  AndroidWifiInfo,
  fetchAndroidPublicIp,
  getAndroidWifiInfo,
  isAndroidApp,
  openAndroidExternalUrl,
  openAndroidSystemSettings,
  requestAndroidPermissions,
  runAndroidPing,
} from '../../utils/androidBridge';
import { calculateSubnet } from '../../utils/network';

interface AndroidNetworkTabProps {
  lang: Lang;
  wifi: AndroidWifiInfo | null;
  onRefreshWifi: () => void;
  onNotify: (msg: string, kind?: 'success' | 'error') => void;
}

function signalQuality(rssi: number): { percent: number; labelUk: string; labelEn: string } {
  if (!rssi || rssi === 0) return { percent: 0, labelUk: 'Немає даних', labelEn: 'No signal' };
  const pct = Math.max(5, Math.min(100, Math.round(((rssi + 100) / 55) * 100)));
  if (rssi >= -55) return { percent: pct, labelUk: 'Відмінний', labelEn: 'Excellent' };
  if (rssi >= -67) return { percent: pct, labelUk: 'Добрий', labelEn: 'Good' };
  if (rssi >= -78) return { percent: pct, labelUk: 'Середній', labelEn: 'Fair' };
  return { percent: pct, labelUk: 'Слабкий', labelEn: 'Weak' };
}

export function AndroidNetworkTab({
  lang,
  wifi,
  onRefreshWifi,
  onNotify,
}: AndroidNetworkTabProps) {
  const isUk = lang === 'uk';
  const native = isAndroidApp();
  const [pubIp, setPubIp] = useState<AndroidPublicIpInfo | null>(null);
  const [loadingIp, setLoadingIp] = useState(false);

  const [pingTarget, setPingTarget] = useState(() => wifi?.gateway || '1.1.1.1');
  const [pingBusy, setPingBusy] = useState(false);
  const [pingRes, setPingRes] = useState<AndroidPingResult | null>(null);

  const [calcIp, setCalcIp] = useState(() => wifi?.ipAddress || '192.168.1.100');
  const [calcMask, setCalcMask] = useState(() => wifi?.subnetMask || '255.255.255.0');

  useEffect(() => {
    if (wifi?.gateway && pingTarget === '1.1.1.1') {
      setPingTarget(wifi.gateway);
    }
    if (wifi?.ipAddress) {
      setCalcIp(wifi.ipAddress);
    }
    if (wifi?.subnetMask) {
      setCalcMask(wifi.subnetMask);
    }
  }, [wifi?.gateway, wifi?.ipAddress, wifi?.subnetMask, pingTarget]);

  const loadPublicIp = useCallback(async () => {
    setLoadingIp(true);
    try {
      const info = await fetchAndroidPublicIp();
      setPubIp(info);
    } finally {
      setLoadingIp(false);
    }
  }, []);

  useEffect(() => {
    void loadPublicIp();
  }, [loadPublicIp]);

  const subnet = useMemo(() => calculateSubnet(calcIp, calcMask), [calcIp, calcMask]);
  const sig = signalQuality(wifi?.rssiDbm || 0);
  const freqBand =
    wifi?.frequencyMhz && wifi.frequencyMhz >= 5900
      ? '6 GHz'
      : wifi?.frequencyMhz && wifi.frequencyMhz >= 4900
        ? '5 GHz'
        : wifi?.frequencyMhz && wifi.frequencyMhz >= 2400
          ? '2.4 GHz'
          : '';

  const copyValue = (val: string, label: string) => {
    if (!val || val === '—') return;
    void navigator.clipboard?.writeText(val);
    onNotify(isUk ? `Скопійовано ${label}: ${val}` : `Copied ${label}: ${val}`);
  };

  const handlePing = async (targetOverride?: string) => {
    const host = (targetOverride || pingTarget).trim();
    if (!host) return;
    setPingTarget(host);
    setPingBusy(true);
    try {
      if (native) {
        const res = await runAndroidPing(host, 4);
        setPingRes(res);
      } else {
        const t0 = performance.now();
        await fetch('/api/speedtest/ping', { cache: 'no-store' });
        const ms = Math.max(1, Math.round(performance.now() - t0));
        setPingRes({
          ok: true,
          host,
          sent: 4,
          received: 4,
          minMs: ms,
          avgMs: ms,
          maxMs: ms + 2,
          raw: `Web preview ping to ${host}: ${ms} ms`,
        });
      }
    } finally {
      setPingBusy(false);
    }
  };

  const openRouterAdmin = () => {
    const gw = wifi?.gateway || '192.168.1.1';
    openAndroidExternalUrl(`http://${gw}/`);
  };

  return (
    <div className="space-y-4">
      {/* Live Wi-Fi / Mobile Connection Card */}
      <section className="rounded-2xl bg-white dark:bg-[#17212E] border border-slate-200 dark:border-[#26384D] p-4 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-2xl bg-[#0EA5E9]/15 text-[#0284C7] dark:text-[#38BDF8] flex items-center justify-center shrink-0">
              <Wifi className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="text-xs text-slate-500 dark:text-slate-400">
                {wifi?.transport === 'WIFI'
                  ? isUk
                    ? 'Активний Wi-Fi'
                    : 'Active Wi-Fi'
                  : wifi?.transport === 'CELLULAR'
                    ? isUk
                      ? 'Мобільна мережа'
                      : 'Mobile Data'
                    : isUk
                      ? 'Підключення Android'
                      : 'Android Network'}
                {freqBand ? ` · ${freqBand}` : ''}
              </div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white truncate">
                {wifi?.ssid || (native ? (isUk ? 'Надайте дозвіл Локації для SSID' : 'Grant Location for SSID') : 'Wi-Fi Preview')}
              </h2>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              if (native) requestAndroidPermissions();
              onRefreshWifi();
              void loadPublicIp();
              const latest = getAndroidWifiInfo();
              if (latest?.ok) {
                onNotify(isUk ? 'Дані мережі оновлено' : 'Network telemetry refreshed');
              }
            }}
            aria-label={isUk ? 'Оновити мережу' : 'Refresh network'}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-slate-100 dark:bg-[#1E2D3E] text-slate-700 dark:text-slate-200 active:scale-95 transition-transform cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${loadingIp ? 'animate-spin' : ''}`} />
          </button>
        </div>

        {/* Signal bar */}
        {wifi?.rssiDbm ? (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span className="inline-flex items-center gap-1.5">
                <Signal className="w-3.5 h-3.5 text-[#38BDF8]" />
                {isUk ? sig.labelUk : sig.labelEn}
              </span>
              <span className="font-mono tabular-nums text-slate-700 dark:text-slate-200">
                {wifi.rssiDbm} dBm · {wifi.linkSpeedMbps > 0 ? `${wifi.linkSpeedMbps} Mbps` : '—'}
              </span>
            </div>
            <div className="h-2 rounded-full bg-slate-200 dark:bg-[#101822] overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-r from-[#06BFFF] to-[#2D73FF] transition-all duration-300"
                style={{ width: `${sig.percent}%` }}
              />
            </div>
          </div>
        ) : null}

        {/* IPv4 / Gateway / DNS metrics */}
        <div className="grid grid-cols-2 gap-2.5">
          {[
            { label: isUk ? 'Локальна IPv4' : 'Local IPv4', value: wifi?.ipAddress || '—' },
            { label: isUk ? 'Шлюз (Роутер)' : 'Gateway', value: wifi?.gateway || '—' },
            { label: isUk ? 'Маска підмережі' : 'Subnet Mask', value: wifi?.subnetMask || '—' },
            {
              label: 'DNS',
              value: wifi?.dnsServers?.length ? wifi.dnsServers.slice(0, 2).join(', ') : '—',
            },
          ].map((item) => (
            <button
              key={item.label}
              type="button"
              onClick={() => copyValue(item.value, item.label)}
              className="min-h-[56px] p-3 rounded-xl bg-slate-50 dark:bg-[#111A24] border border-slate-200/80 dark:border-[#223245] text-left active:bg-slate-100 dark:active:bg-[#1B2A3A] transition-colors cursor-pointer"
            >
              <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                <span>{item.label}</span>
                <Copy className="w-3 h-3 opacity-60" />
              </div>
              <div className="mt-1 text-xs font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100 truncate">
                {item.value}
              </div>
            </button>
          ))}
        </div>

        {/* Public IP Strip */}
        <div className="flex items-center justify-between gap-3 pt-3 border-t border-slate-200 dark:border-[#243548] text-xs">
          <div className="flex items-center gap-2 min-w-0">
            <Globe className="w-4 h-4 text-[#1A9FFF] shrink-0" />
            <div className="min-w-0">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                {isUk ? 'Зовнішня IP · Провайдер' : 'Public IP · ISP'}
              </div>
              <div className="font-mono tabular-nums font-semibold text-slate-900 dark:text-white truncate">
                {pubIp?.ip || (loadingIp ? '...' : '—')}
                {pubIp?.country ? ` · ${pubIp.country}` : ''}
                {pubIp?.isp ? ` · ${pubIp.isp}` : ''}
              </div>
            </div>
          </div>
          {pubIp?.ip && (
            <button
              type="button"
              onClick={() => copyValue(pubIp.ip || '', 'IP')}
              className="min-h-[40px] px-3 rounded-xl text-xs font-semibold text-[#0284C7] dark:text-[#38BDF8] active:bg-slate-100 dark:active:bg-[#1E2D3E] shrink-0 cursor-pointer"
            >
              {isUk ? 'Копія' : 'Copy'}
            </button>
          )}
        </div>
      </section>

      {/* Quick Android System Controls (2x2 Thumb Grid) */}
      <section className="grid grid-cols-2 gap-2.5">
        <button
          type="button"
          onClick={() => {
            if (!openAndroidSystemSettings('wifi')) {
              onNotify(isUk ? 'Відкриває налаштування Wi-Fi на Android' : 'Opens Android Wi-Fi settings');
            }
          }}
          className="min-h-[56px] flex items-center gap-3 p-3.5 rounded-2xl bg-white dark:bg-[#17212E] border border-slate-200 dark:border-[#26384D] text-left active:scale-[0.98] transition-transform cursor-pointer"
        >
          <Wifi className="w-5 h-5 text-[#1A9FFF] shrink-0" />
          <div className="min-w-0">
            <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">
              {isUk ? 'Мережі Wi-Fi' : 'Wi-Fi Settings'}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
              {isUk ? 'Системні параметри' : 'System Wi-Fi'}
            </div>
          </div>
        </button>

        <button
          type="button"
          onClick={() => {
            if (!openAndroidSystemSettings('hotspot')) {
              onNotify(isUk ? 'Відкриває Точку доступу на Android' : 'Opens Android Hotspot settings');
            }
          }}
          className="min-h-[56px] flex items-center gap-3 p-3.5 rounded-2xl bg-white dark:bg-[#17212E] border border-slate-200 dark:border-[#26384D] text-left active:scale-[0.98] transition-transform cursor-pointer"
        >
          <Radio className="w-5 h-5 text-[#1A9FFF] shrink-0" />
          <div className="min-w-0">
            <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">
              {isUk ? 'Точка доступу' : 'Hotspot'}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
              {isUk ? 'Роздача Wi-Fi' : 'Wi-Fi Tethering'}
            </div>
          </div>
        </button>

        <button
          type="button"
          onClick={openRouterAdmin}
          className="min-h-[56px] flex items-center gap-3 p-3.5 rounded-2xl bg-white dark:bg-[#17212E] border border-slate-200 dark:border-[#26384D] text-left active:scale-[0.98] transition-transform cursor-pointer"
        >
          <Router className="w-5 h-5 text-[#1A9FFF] shrink-0" />
          <div className="min-w-0 flex-1">
            <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">
              {isUk ? 'Адмін роутера' : 'Router Admin'}
            </div>
            <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 truncate">
              {wifi?.gateway || '192.168.1.1'}
            </div>
          </div>
          <ExternalLink className="w-3.5 h-3.5 text-slate-400 shrink-0" />
        </button>

        <button
          type="button"
          onClick={() => {
            if (!openAndroidSystemSettings('private_dns')) {
              onNotify(isUk ? 'Відкриває параметри Приватного DNS' : 'Opens Android Private DNS');
            }
          }}
          className="min-h-[56px] flex items-center gap-3 p-3.5 rounded-2xl bg-white dark:bg-[#17212E] border border-slate-200 dark:border-[#26384D] text-left active:scale-[0.98] transition-transform cursor-pointer"
        >
          <Lock className="w-5 h-5 text-[#1A9FFF] shrink-0" />
          <div className="min-w-0">
            <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">
              {isUk ? 'Приватний DNS' : 'Private DNS'}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
              {isUk ? 'Параметри Android' : 'Android Settings'}
            </div>
          </div>
        </button>
      </section>

      {/* Native Android Ping Tool */}
      <section className="rounded-2xl bg-white dark:bg-[#17212E] border border-slate-200 dark:border-[#26384D] p-4 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Activity className="w-4 h-4 text-[#1A9FFF]" />
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              {isUk ? 'Ping діагностика' : 'Ping Diagnostics'}
            </h3>
          </div>
          <div className="flex items-center gap-1.5">
            {[wifi?.gateway || '192.168.1.1', '1.1.1.1', '8.8.8.8'].map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => void handlePing(preset)}
                className="px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-[#1E2D3E] text-[11px] font-mono tabular-nums text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                {preset}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <input
            type="text"
            value={pingTarget}
            onChange={(e) => setPingTarget(e.target.value)}
            placeholder="1.1.1.1 або google.com"
            className="flex-1 min-h-[44px] px-3.5 rounded-xl bg-slate-50 dark:bg-[#111A24] border border-slate-200 dark:border-[#26384D] text-sm font-mono text-slate-900 dark:text-white focus:outline-none focus:border-[#1A9FFF]"
          />
          <button
            type="button"
            disabled={pingBusy}
            onClick={() => void handlePing()}
            className="min-h-[44px] px-5 rounded-xl steam-btn-primary text-xs font-bold whitespace-nowrap cursor-pointer disabled:opacity-60"
          >
            {pingBusy ? '...' : 'Ping'}
          </button>
        </div>

        {pingRes && (
          <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#111A24] border border-slate-200 dark:border-[#243548] space-y-1.5 text-xs">
            {pingRes.ok ? (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono tabular-nums text-slate-900 dark:text-slate-100">
                <span className="font-semibold text-emerald-600 dark:text-emerald-400">OK</span>
                <span>min {pingRes.minMs?.toFixed(1)} ms</span>
                <span>avg {pingRes.avgMs?.toFixed(1)} ms</span>
                <span>max {pingRes.maxMs?.toFixed(1)} ms</span>
                <span>
                  {pingRes.received}/{pingRes.sent} pkt
                </span>
              </div>
            ) : (
              <div className="text-red-600 dark:text-red-400 font-medium">
                {pingRes.error || (isUk ? 'Вузол не відповідає' : 'Host unreachable')}
              </div>
            )}
          </div>
        )}
      </section>

      {/* Mobile Subnet Calculator */}
      <section className="rounded-2xl bg-white dark:bg-[#17212E] border border-slate-200 dark:border-[#26384D] p-4 space-y-3">
        <h3 className="text-sm font-bold text-slate-900 dark:text-white">
          {isUk ? 'Калькулятор підмережі IPv4' : 'IPv4 Subnet Calculator'}
        </h3>
        <div className="grid grid-cols-2 gap-2.5">
          <div>
            <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">IP</label>
            <input
              type="text"
              value={calcIp}
              onChange={(e) => setCalcIp(e.target.value)}
              className="w-full min-h-[44px] px-3 rounded-xl bg-slate-50 dark:bg-[#111A24] border border-slate-200 dark:border-[#26384D] text-xs font-mono text-slate-900 dark:text-white"
            />
          </div>
          <div>
            <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">
              {isUk ? 'Маска' : 'Mask'}
            </label>
            <input
              type="text"
              value={calcMask}
              onChange={(e) => setCalcMask(e.target.value)}
              className="w-full min-h-[44px] px-3 rounded-xl bg-slate-50 dark:bg-[#111A24] border border-slate-200 dark:border-[#26384D] text-xs font-mono text-slate-900 dark:text-white"
            />
          </div>
        </div>

        {subnet && subnet.valid && (
          <div className="grid grid-cols-2 gap-2 text-xs font-mono tabular-nums pt-1">
            <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-[#111A24] text-slate-700 dark:text-slate-200">
              <div className="text-[10px] font-sans text-slate-500 dark:text-slate-400">CIDR</div>
              {subnet.networkAddress}/{subnet.cidr}
            </div>
            <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-[#111A24] text-slate-700 dark:text-slate-200">
              <div className="text-[10px] font-sans text-slate-500 dark:text-slate-400">
                {isUk ? 'Хостів' : 'Hosts'}
              </div>
              {subnet.usableHosts}
            </div>
            <div className="col-span-2 p-2.5 rounded-xl bg-slate-50 dark:bg-[#111A24] text-slate-700 dark:text-slate-200">
              <div className="text-[10px] font-sans text-slate-500 dark:text-slate-400">
                {isUk ? 'Діапазон IP' : 'Usable Range'}
              </div>
              {subnet.firstUsable} — {subnet.lastUsable}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
