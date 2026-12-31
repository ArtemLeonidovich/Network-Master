import { useCallback, useEffect, useState } from 'react';
import {
  Printer,
  Radar,
  Radio,
  RefreshCw,
  Shield,
  ShieldCheck,
  Smartphone,
  Wifi,
} from 'lucide-react';
import { Lang } from '../i18n';
import { NavSection, NetworkConfig } from '../types';
import {
  AndroidVpnStatus,
  AndroidWifiInfo,
  getAndroidPlatformInfo,
  getAndroidVpnStatus,
  getAndroidWifiInfo,
  isAndroidApp,
  openAndroidSystemSettings,
  requestAndroidPermissions,
  runAndroidLanScan,
  testAndroidPrinter,
  toggleAndroidVpnGuard,
} from '../utils/androidBridge';
import { LanDevice } from '../utils/networkTools';

interface AndroidLivePanelProps {
  lang: Lang;
  section: NavSection;
  network: NetworkConfig;
  onSyncNetwork: (wifi: AndroidWifiInfo) => void;
  onDevicesScanned: (devices: LanDevice[], subnet?: string) => void;
  onNotify: (text: string, kind?: 'success' | 'error') => void;
}

export function AndroidLivePanel({
  lang,
  section,
  network,
  onSyncNetwork,
  onDevicesScanned,
  onNotify,
}: AndroidLivePanelProps) {
  const isUk = lang === 'uk';
  const [wifi, setWifi] = useState<AndroidWifiInfo | null>(() => getAndroidWifiInfo());
  const [vpn, setVpn] = useState<AndroidVpnStatus | null>(() => getAndroidVpnStatus());
  const [scanning, setScanning] = useState(false);
  const [scanProgress, setScanProgress] = useState<{ done: number; total: number } | null>(null);
  const [testingPrinter, setTestingPrinter] = useState(false);
  const platform = getAndroidPlatformInfo();

  const refreshLive = useCallback(
    (applyToNetwork = false) => {
      const info = getAndroidWifiInfo();
      setWifi(info);
      setVpn(getAndroidVpnStatus());
      if (applyToNetwork && info?.ok && info.ipAddress) {
        onSyncNetwork(info);
      }
    },
    [onSyncNetwork]
  );

  useEffect(() => {
    if (!isAndroidApp()) return;
    refreshLive(true);

    const onPerms = () => refreshLive(true);
    const onVpnEvent = (e: Event) => {
      const detail = (e as CustomEvent<AndroidVpnStatus>).detail;
      if (detail) setVpn(detail);
      else setVpn(getAndroidVpnStatus());
    };
    window.addEventListener('anm-android-permissions-updated', onPerms);
    window.addEventListener('anm-android-vpn-state', onVpnEvent);

    const timer = window.setInterval(() => {
      setVpn(getAndroidVpnStatus());
    }, 2500);

    return () => {
      window.removeEventListener('anm-android-permissions-updated', onPerms);
      window.removeEventListener('anm-android-vpn-state', onVpnEvent);
      window.clearInterval(timer);
    };
  }, [refreshLive]);

  if (!isAndroidApp()) return null;

  const handleNativeLanScan = async () => {
    if (scanning) return;
    setScanning(true);
    setScanProgress({ done: 0, total: 254 });
    try {
      const prefix = wifi?.subnetPrefix || '';
      const res = await runAndroidLanScan(prefix, (done, total) => {
        setScanProgress({ done, total });
      });
      if (res.ok) {
        onDevicesScanned(res.devices, res.subnet);
        onNotify(
          isUk
            ? `Знайдено ${res.devices.length} пристроїв у мережі ${res.subnet || ''}`
            : `Found ${res.devices.length} devices on ${res.subnet || 'LAN'}`
        );
      } else {
        onNotify(res.error || (isUk ? 'Підключіть Wi-Fi для сканування LAN' : 'Connect to Wi-Fi to scan LAN'), 'error');
      }
    } finally {
      setScanning(false);
      setScanProgress(null);
    }
  };

  const handleToggleVpn = () => {
    const next = !vpn?.active;
    const d1 = network.dnsPrimary || '1.1.1.1';
    const d2 = network.dnsSecondary || '9.9.9.9';
    toggleAndroidVpnGuard(next, d1, d2);
    onNotify(
      next
        ? isUk
          ? `Запуск Android VPN DNS Guard (${d1} / ${d2})...`
          : `Starting Android VPN DNS Guard (${d1} / ${d2})...`
        : isUk
          ? 'Android VPN DNS Guard вимкнено'
          : 'Android VPN DNS Guard stopped'
    );
  };

  const handleQuickPrinterTest = async () => {
    const ip = network.gateway || '192.168.1.100';
    setTestingPrinter(true);
    try {
      const res = await testAndroidPrinter(ip, 9100, false);
      if (res.ok) {
        onNotify(
          isUk
            ? `Принтер ${res.ip}:${res.port} доступний (${res.latencyMs} мс)`
            : `Printer ${res.ip}:${res.port} reachable (${res.latencyMs} ms)`
        );
      } else {
        openAndroidSystemSettings('print');
      }
    } finally {
      setTestingPrinter(false);
    }
  };

  return (
    <section
      aria-label={isUk ? 'Нативна панель Android' : 'Android Native Controls'}
      className="rounded-2xl bg-white dark:bg-[#171A21] border border-[#C5D2DF] dark:border-[#3A5A75]/80 p-4 space-y-3"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Smartphone className="w-4 h-4 text-[#1A9FFF] shrink-0" />
          <span className="text-xs font-bold text-[#171A21] dark:text-white truncate">
            {platform ? `${platform.manufacturer} ${platform.model}`.trim() : 'Android'}
          </span>
          <span className="text-[11px] font-mono text-[#4F6070] dark:text-[#8F98A0] shrink-0">
            · Android {platform?.androidRelease || ''}
          </span>
        </div>

        <button
          type="button"
          onClick={() => {
            requestAndroidPermissions();
            refreshLive(true);
            onNotify(isUk ? 'Параметри Wi-Fi Android оновлено' : 'Android Wi-Fi info refreshed');
          }}
          className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-xl border border-[#C5D2DF] dark:border-[#3A5A75] text-[#171A21] dark:text-[#C7D5E0] active:bg-[#DCE8F2] dark:active:bg-[#2A475E] whitespace-nowrap shrink-0"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>{isUk ? 'Оновити' : 'Refresh'}</span>
        </button>
      </div>

      {/* Live Wi-Fi & IPv4 telemetry */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
        <div className="p-2.5 rounded-xl bg-[#F4F7FA] dark:bg-[#1B2838] border border-[#D7E2EC] dark:border-[#2A3F54]">
          <div className="text-[11px] text-[#4F6070] dark:text-[#8F98A0]">
            {isUk ? 'Мережа' : 'Network'}
          </div>
          <div className="mt-0.5 font-semibold text-[#171A21] dark:text-white truncate">
            {wifi?.ssid || wifi?.transport || '—'}
          </div>
        </div>
        <div className="p-2.5 rounded-xl bg-[#F4F7FA] dark:bg-[#1B2838] border border-[#D7E2EC] dark:border-[#2A3F54]">
          <div className="text-[11px] text-[#4F6070] dark:text-[#8F98A0]">IPv4</div>
          <div className="mt-0.5 font-mono tabular-nums font-semibold text-[#171A21] dark:text-[#66C0F4] truncate">
            {wifi?.ipAddress || '—'}
          </div>
        </div>
        <div className="p-2.5 rounded-xl bg-[#F4F7FA] dark:bg-[#1B2838] border border-[#D7E2EC] dark:border-[#2A3F54]">
          <div className="text-[11px] text-[#4F6070] dark:text-[#8F98A0]">
            {isUk ? 'Шлюз' : 'Gateway'}
          </div>
          <div className="mt-0.5 font-mono tabular-nums font-semibold text-[#171A21] dark:text-white truncate">
            {wifi?.gateway || '—'}
          </div>
        </div>
        <div className="p-2.5 rounded-xl bg-[#F4F7FA] dark:bg-[#1B2838] border border-[#D7E2EC] dark:border-[#2A3F54]">
          <div className="text-[11px] text-[#4F6070] dark:text-[#8F98A0]">
            {isUk ? 'Сигнал / Лінк' : 'Signal / Link'}
          </div>
          <div className="mt-0.5 font-mono tabular-nums font-semibold text-[#171A21] dark:text-white truncate">
            {wifi?.linkSpeedMbps ? `${wifi.linkSpeedMbps} Mbps` : '—'}
            {wifi?.rssiDbm ? ` · ${wifi.rssiDbm} dBm` : ''}
          </div>
        </div>
      </div>

      {/* Native Android quick actions */}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={scanning}
          onClick={() => void handleNativeLanScan()}
          className="min-h-[44px] flex-1 inline-flex items-center justify-center gap-2 px-3.5 py-2 rounded-xl steam-btn-primary text-xs font-semibold whitespace-nowrap disabled:opacity-60"
        >
          <Radar className={`w-4 h-4 ${scanning ? 'animate-spin' : ''}`} />
          <span>
            {scanning && scanProgress
              ? `${isUk ? 'Скан' : 'Scan'} ${Math.round((scanProgress.done / scanProgress.total) * 100)}%`
              : isUk
                ? 'Сканувати LAN'
                : 'Scan LAN'}
          </span>
        </button>

        <button
          type="button"
          onClick={handleToggleVpn}
          className={`min-h-[44px] flex-1 inline-flex items-center justify-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap transition-colors ${
            vpn?.active
              ? 'steam-btn-green'
              : 'bg-[#E8EEF3] dark:bg-[#2A475E] text-[#171A21] dark:text-white border border-[#C5D2DF] dark:border-[#3A5A75]'
          }`}
        >
          {vpn?.active ? <ShieldCheck className="w-4 h-4" /> : <Shield className="w-4 h-4" />}
          <span>
            {vpn?.active
              ? isUk
                ? `DNS VPN увімк. (${vpn.rxPackets} pkt)`
                : `DNS VPN On (${vpn.rxPackets} pkt)`
              : isUk
                ? 'Увімкнути DNS VPN'
                : 'Start DNS VPN'}
          </span>
        </button>

        {section === 'hotspot' ? (
          <button
            type="button"
            onClick={() => openAndroidSystemSettings('hotspot')}
            className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#F4F7FA] dark:bg-[#1B2838] border border-[#C5D2DF] dark:border-[#3A5A75] text-xs font-semibold text-[#171A21] dark:text-[#66C0F4] whitespace-nowrap"
          >
            <Radio className="w-4 h-4" />
            <span>{isUk ? 'Точка доступу Android' : 'Android Hotspot'}</span>
          </button>
        ) : section === 'printers' ? (
          <button
            type="button"
            disabled={testingPrinter}
            onClick={() => void handleQuickPrinterTest()}
            className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#F4F7FA] dark:bg-[#1B2838] border border-[#C5D2DF] dark:border-[#3A5A75] text-xs font-semibold text-[#171A21] dark:text-[#66C0F4] whitespace-nowrap"
          >
            <Printer className="w-4 h-4" />
            <span>{isUk ? 'Служба друку Android' : 'Android Print'}</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={() => openAndroidSystemSettings('wifi')}
            className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#F4F7FA] dark:bg-[#1B2838] border border-[#C5D2DF] dark:border-[#3A5A75] text-xs font-semibold text-[#171A21] dark:text-[#66C0F4] whitespace-nowrap"
          >
            <Wifi className="w-4 h-4" />
            <span>{isUk ? 'Wi-Fi Android' : 'Android Wi-Fi'}</span>
          </button>
        )}
      </div>
    </section>
  );
}
