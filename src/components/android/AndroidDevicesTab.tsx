import { useMemo, useState } from 'react';
import {
  Activity,
  Copy,
  ExternalLink,
  Globe,
  Monitor,
  Plus,
  Printer,
  Radar,
  Router,
  Search,
  Server,
  Smartphone,
  Trash2,
  X,
} from 'lucide-react';
import { Lang } from '../../i18n';
import { NetworkPrinter } from '../../types';
import {
  AndroidWifiInfo,
  isAndroidApp,
  openAndroidExternalUrl,
  openAndroidSystemSettings,
  runAndroidLanScan,
  runAndroidPing,
  testAndroidPrinter,
} from '../../utils/androidBridge';
import { LanDevice, LanDeviceType } from '../../utils/networkTools';

interface AndroidDevicesTabProps {
  lang: Lang;
  wifi: AndroidWifiInfo | null;
  devices: LanDevice[];
  printers: NetworkPrinter[];
  onDevicesChange: (devices: LanDevice[]) => void;
  onPrintersChange: (printers: NetworkPrinter[]) => void;
  onNotify: (msg: string, kind?: 'success' | 'error') => void;
}

export function AndroidDevicesTab({
  lang,
  wifi,
  devices,
  printers,
  onDevicesChange,
  onPrintersChange,
  onNotify,
}: AndroidDevicesTabProps) {
  const isUk = lang === 'uk';
  const native = isAndroidApp();
  const [subTab, setSubTab] = useState<'lan' | 'printers'>('lan');
  const [scanning, setScanning] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [filter, setFilter] = useState<'all' | LanDeviceType>('all');
  const [query, setQuery] = useState('');
  const [selectedDevice, setSelectedDevice] = useState<LanDevice | null>(null);
  const [busyAction, setBusyAction] = useState(false);

  const [newPrtName, setNewPrtName] = useState('');
  const [newPrtIp, setNewPrtIp] = useState('');
  const [newPrtPort, setNewPrtPort] = useState('9100');

  const handleScan = async () => {
    if (scanning) return;
    if (!native) {
      onNotify(
        isUk
          ? 'Реальне сканування LAN працює у встановленому Android APK.'
          : 'Native LAN scanning runs inside the installed Android APK.',
        'error'
      );
      return;
    }
    setScanning(true);
    setProgress({ done: 0, total: 254 });
    try {
      const res = await runAndroidLanScan(wifi?.subnetPrefix || '', (done, total) => {
        setProgress({ done, total });
      });
      if (res.ok) {
        onDevicesChange(res.devices);
        onNotify(
          isUk
            ? `Знайдено ${res.devices.length} пристроїв (${res.subnet || ''})`
            : `Found ${res.devices.length} devices (${res.subnet || ''})`
        );
      } else {
        onNotify(res.error || (isUk ? 'Підключіть Wi-Fi для сканування' : 'Connect to Wi-Fi first'), 'error');
      }
    } finally {
      setScanning(false);
      setProgress(null);
    }
  };

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return devices.filter((d) => {
      if (filter !== 'all' && d.type !== filter) return false;
      if (!q) return true;
      return (
        d.ip.toLowerCase().includes(q) ||
        d.hostname.toLowerCase().includes(q) ||
        d.mac.toLowerCase().includes(q)
      );
    });
  }, [devices, filter, query]);

  const iconForType = (type: LanDeviceType) => {
    switch (type) {
      case 'router':
        return Router;
      case 'printer':
        return Printer;
      case 'pc':
        return Monitor;
      case 'phone':
        return Smartphone;
      case 'web':
        return Globe;
      default:
        return Server;
    }
  };

  const handleTestPrinter = async (ip: string, port: number, sendTestPage: boolean) => {
    if (!native) {
      onNotify(
        isUk ? 'TCP-тест принтера працює в Android APK' : 'TCP printer testing works inside Android APK',
        'error'
      );
      return;
    }
    setBusyAction(true);
    try {
      const res = await testAndroidPrinter(ip, port, sendTestPage);
      if (res.ok) {
        onNotify(
          res.testPageSent
            ? isUk
              ? `Тестову сторінку відправлено на ${ip}:${port} (${res.latencyMs} мс)`
              : `Test page sent to ${ip}:${port} (${res.latencyMs} ms)`
            : isUk
              ? `Принтер ${ip}:${port} відповідає (${res.latencyMs} мс)`
              : `Printer ${ip}:${port} is reachable (${res.latencyMs} ms)`
        );
      } else {
        onNotify(res.error || (isUk ? 'Принтер не відповідає' : 'Printer unreachable'), 'error');
      }
    } finally {
      setBusyAction(false);
    }
  };

  const handleAddPrinter = (e: React.FormEvent) => {
    e.preventDefault();
    const ip = newPrtIp.trim();
    const name = newPrtName.trim() || `Printer ${ip}`;
    const port = Math.min(65535, Math.max(1, parseInt(newPrtPort, 10) || 9100));
    if (!/^\d{1,3}(\.\d{1,3}){3}$/.test(ip)) {
      onNotify(isUk ? 'Введіть коректну IPv4 адресу принтера' : 'Enter a valid IPv4 printer address', 'error');
      return;
    }
    const next: NetworkPrinter = {
      id: `prt-${Date.now()}`,
      name,
      location: 'LAN',
      host: ip,
      protocol: port === 631 ? 'ipp' : 'raw',
      port,
      queueName: '',
      driver: 'Android IPP / RAW',
      isDefault: printers.length === 0,
      testPage: true,
      checkReachability: true,
      enabled: true,
    };
    onPrintersChange([next, ...printers]);
    setNewPrtName('');
    setNewPrtIp('');
    onNotify(isUk ? `Принтер «${name}» додано` : `Printer "${name}" added`);
  };

  return (
    <div className="space-y-4">
      {/* Segmented switcher */}
      <div className="grid grid-cols-2 gap-1 p-1 rounded-2xl bg-slate-200/80 dark:bg-[#111A24] border border-slate-200 dark:border-[#243548]">
        <button
          type="button"
          onClick={() => setSubTab('lan')}
          className={`min-h-[44px] rounded-xl text-xs font-bold transition-colors cursor-pointer ${
            subTab === 'lan'
              ? 'bg-white dark:bg-[#22354A] text-slate-900 dark:text-white shadow-xs'
              : 'text-slate-600 dark:text-slate-400'
          }`}
        >
          {isUk ? `Сканер LAN (${devices.length})` : `LAN Scanner (${devices.length})`}
        </button>
        <button
          type="button"
          onClick={() => setSubTab('printers')}
          className={`min-h-[44px] rounded-xl text-xs font-bold transition-colors cursor-pointer ${
            subTab === 'printers'
              ? 'bg-white dark:bg-[#22354A] text-slate-900 dark:text-white shadow-xs'
              : 'text-slate-600 dark:text-slate-400'
          }`}
        >
          {isUk ? `Принтери (${printers.length})` : `Printers (${printers.length})`}
        </button>
      </div>

      {subTab === 'lan' ? (
        <div className="space-y-3">
          {/* Primary Scan CTA */}
          <button
            type="button"
            disabled={scanning}
            onClick={() => void handleScan()}
            className="w-full min-h-[52px] rounded-2xl steam-btn-primary flex items-center justify-center gap-2.5 text-sm font-bold shadow-md active:scale-[0.98] transition-transform cursor-pointer disabled:opacity-70"
          >
            <Radar className={`w-5 h-5 ${scanning ? 'animate-spin' : ''}`} />
            <span>
              {scanning && progress
                ? `${isUk ? 'Сканування підмережі' : 'Scanning subnet'} ${Math.round((progress.done / progress.total) * 100)}%`
                : isUk
                  ? `Сканувати локальну мережу${wifi?.subnetPrefix ? ` (${wifi.subnetPrefix}.0/24)` : ''}`
                  : `Scan Local Network${wifi?.subnetPrefix ? ` (${wifi.subnetPrefix}.0/24)` : ''}`}
            </span>
          </button>

          {scanning && progress && (
            <div className="h-2 rounded-full bg-slate-200 dark:bg-[#111A24] overflow-hidden">
              <div
                className="h-full bg-[#1A9FFF] transition-all duration-200"
                style={{ width: `${Math.round((progress.done / progress.total) * 100)}%` }}
              />
            </div>
          )}

          {/* Search & Filter */}
          <div className="space-y-2">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={isUk ? 'Пошук за IP, назвою або MAC...' : 'Search by IP, hostname, or MAC...'}
                className="w-full min-h-[44px] pl-10 pr-4 rounded-xl bg-white dark:bg-[#17212E] border border-slate-200 dark:border-[#26384D] text-xs text-slate-900 dark:text-white focus:outline-none focus:border-[#1A9FFF]"
              />
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
              {(
                [
                  { id: 'all', label: isUk ? 'Усі' : 'All' },
                  { id: 'router', label: isUk ? 'Роутер' : 'Router' },
                  { id: 'printer', label: isUk ? 'Принтери' : 'Printers' },
                  { id: 'pc', label: isUk ? 'ПК' : 'PC' },
                  { id: 'phone', label: isUk ? 'Телефони' : 'Phones' },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setFilter(item.id)}
                  className={`min-h-[36px] px-3.5 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                    filter === item.id
                      ? 'bg-[#1A9FFF] text-white'
                      : 'bg-white dark:bg-[#17212E] border border-slate-200 dark:border-[#26384D] text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          {/* Device List */}
          {filtered.length === 0 ? (
            <div className="rounded-2xl bg-white dark:bg-[#17212E] border border-slate-200 dark:border-[#26384D] p-6 text-center space-y-2">
              <Radar className="w-8 h-8 mx-auto text-slate-400" />
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                {devices.length === 0
                  ? isUk
                    ? 'Натисніть «Сканувати локальну мережу», щоб знайти роутер, принтери, комп’ютери та телефони у вашій Wi-Fi мережі.'
                    : 'Tap "Scan Local Network" to discover routers, printers, PCs, and phones on your Wi-Fi.'
                  : isUk
                    ? 'За обраним фільтром пристроїв не знайдено.'
                    : 'No devices match this filter.'}
              </p>
            </div>
          ) : (
            <div className="rounded-2xl bg-white dark:bg-[#17212E] border border-slate-200 dark:border-[#26384D] divide-y divide-slate-100 dark:divide-[#243548] overflow-hidden">
              {filtered.map((dev) => {
                const Icon = iconForType(dev.type);
                return (
                  <button
                    key={dev.ip}
                    type="button"
                    onClick={() => setSelectedDevice(dev)}
                    className="w-full min-h-[64px] px-4 py-3 flex items-center gap-3 text-left active:bg-slate-50 dark:active:bg-[#1E2D3E] transition-colors cursor-pointer"
                  >
                    <div className="w-10 h-10 rounded-full bg-slate-100 dark:bg-[#1E2D3E] text-[#1A9FFF] flex items-center justify-center shrink-0">
                      <Icon className="w-5 h-5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                        {dev.hostname !== dev.ip ? dev.hostname : dev.ip}
                      </div>
                      <div className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 truncate">
                        {dev.ip}
                        {dev.ports.length > 0 ? ` · ${dev.ports.slice(0, 4).join(', ')}` : ''}
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-xs font-mono tabular-nums font-semibold text-slate-700 dark:text-slate-200">
                        {dev.latencyMs > 0 ? `${dev.latencyMs} ms` : '—'}
                      </div>
                      <div className="text-[11px] text-slate-400 capitalize">{dev.type}</div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {/* Add Printer Form */}
          <form
            onSubmit={handleAddPrinter}
            className="rounded-2xl bg-white dark:bg-[#17212E] border border-slate-200 dark:border-[#26384D] p-4 space-y-3"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                {isUk ? 'Додати IP-принтер' : 'Add Network Printer'}
              </h3>
              <button
                type="button"
                onClick={() => openAndroidSystemSettings('print')}
                className="text-xs font-semibold text-[#0284C7] dark:text-[#38BDF8] cursor-pointer"
              >
                {isUk ? 'Друк Android →' : 'Android Print →'}
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <input
                type="text"
                value={newPrtName}
                onChange={(e) => setNewPrtName(e.target.value)}
                placeholder={isUk ? 'Назва (напр. HP Office)' : 'Name (e.g. HP Office)'}
                className="min-h-[44px] px-3 rounded-xl bg-slate-50 dark:bg-[#111A24] border border-slate-200 dark:border-[#26384D] text-xs text-slate-900 dark:text-white"
              />
              <div className="flex gap-2">
                <input
                  type="text"
                  value={newPrtIp}
                  onChange={(e) => setNewPrtIp(e.target.value)}
                  placeholder="192.168.1.50"
                  className="flex-1 min-h-[44px] px-3 rounded-xl bg-slate-50 dark:bg-[#111A24] border border-slate-200 dark:border-[#26384D] text-xs font-mono text-slate-900 dark:text-white"
                />
                <input
                  type="text"
                  value={newPrtPort}
                  onChange={(e) => setNewPrtPort(e.target.value)}
                  placeholder="9100"
                  className="w-20 min-h-[44px] px-3 rounded-xl bg-slate-50 dark:bg-[#111A24] border border-slate-200 dark:border-[#26384D] text-xs font-mono text-slate-900 dark:text-white"
                />
              </div>
              <button
                type="submit"
                className="min-h-[44px] rounded-xl steam-btn-primary text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>{isUk ? 'Додати принтер' : 'Add Printer'}</span>
              </button>
            </div>
          </form>

          {/* Saved Printers List */}
          <div className="space-y-2.5">
            {printers.map((p) => (
              <div
                key={p.id}
                className="rounded-2xl bg-white dark:bg-[#17212E] border border-slate-200 dark:border-[#26384D] p-4 space-y-3"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-slate-900 dark:text-white truncate">
                      {p.name}
                    </div>
                    <div className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                      {p.host}:{p.port} · {p.protocol.toUpperCase()}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onPrintersChange(printers.filter((x) => x.id !== p.id))}
                    aria-label={isUk ? 'Видалити' : 'Delete'}
                    className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-400 hover:text-red-500 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={busyAction}
                    onClick={() => void handleTestPrinter(p.host, p.port, false)}
                    className="min-h-[44px] rounded-xl bg-slate-100 dark:bg-[#1E2D3E] text-xs font-semibold text-slate-800 dark:text-slate-100 cursor-pointer"
                  >
                    {isUk ? 'Перевірити порт' : 'Test Port'}
                  </button>
                  <button
                    type="button"
                    disabled={busyAction}
                    onClick={() => void handleTestPrinter(p.host, p.port, true)}
                    className="min-h-[44px] rounded-xl steam-btn-green text-xs font-semibold cursor-pointer"
                  >
                    {isUk ? 'Тестовий друк' : 'Print Test Page'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Device Details Bottom Sheet */}
      {selectedDevice && (
        <div className="fixed inset-0 z-50 flex flex-col justify-end">
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-xs"
            onClick={() => setSelectedDevice(null)}
            aria-hidden="true"
          />
          <div className="relative z-10 rounded-t-3xl bg-white dark:bg-[#17212E] border-t border-slate-200 dark:border-[#2A3F54] p-5 pb-8 space-y-4">
            <div className="w-10 h-1.5 rounded-full bg-slate-300 dark:bg-slate-600 mx-auto" />
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  {selectedDevice.hostname}
                </h3>
                <p className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  {selectedDevice.ip} · MAC: {selectedDevice.mac}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedDevice(null)}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-400"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {selectedDevice.ports.length > 0 && (
              <div className="text-xs text-slate-600 dark:text-slate-300 font-mono">
                {isUk ? 'Відкриті порти:' : 'Open ports:'} {selectedDevice.ports.join(', ')}
              </div>
            )}

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard?.writeText(selectedDevice.ip);
                  onNotify(`${isUk ? 'Скопійовано' : 'Copied'} ${selectedDevice.ip}`);
                }}
                className="min-h-[48px] rounded-xl bg-slate-100 dark:bg-[#1E2D3E] text-xs font-semibold text-slate-900 dark:text-white inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <Copy className="w-4 h-4" />
                <span>{isUk ? 'Копіювати IP' : 'Copy IP'}</span>
              </button>

              <button
                type="button"
                onClick={async () => {
                  if (!native) return;
                  const res = await runAndroidPing(selectedDevice.ip, 3);
                  onNotify(
                    res.ok
                      ? `Ping ${selectedDevice.ip}: avg ${res.avgMs?.toFixed(1)} ms`
                      : res.error || 'Ping failed',
                    res.ok ? 'success' : 'error'
                  );
                }}
                className="min-h-[48px] rounded-xl bg-slate-100 dark:bg-[#1E2D3E] text-xs font-semibold text-slate-900 dark:text-white inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <Activity className="w-4 h-4 text-[#1A9FFF]" />
                <span>Ping</span>
              </button>

              {(selectedDevice.ports.includes(80) ||
                selectedDevice.ports.includes(443) ||
                selectedDevice.ports.includes(8080) ||
                selectedDevice.type === 'router') && (
                <button
                  type="button"
                  onClick={() => {
                    const proto = selectedDevice.ports.includes(443) && !selectedDevice.ports.includes(80) ? 'https' : 'http';
                    openAndroidExternalUrl(`${proto}://${selectedDevice.ip}/`);
                  }}
                  className="col-span-2 min-h-[48px] rounded-xl steam-btn-primary text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <ExternalLink className="w-4 h-4" />
                  <span>{isUk ? 'Відкрити веб-інтерфейс' : 'Open Web Interface'}</span>
                </button>
              )}

              {(selectedDevice.type === 'printer' || selectedDevice.ports.includes(9100)) && (
                <button
                  type="button"
                  onClick={() => {
                    const exists = printers.some((x) => x.host === selectedDevice.ip);
                    if (!exists) {
                      onPrintersChange([
                        {
                          id: `prt-${Date.now()}`,
                          name: selectedDevice.hostname !== selectedDevice.ip ? selectedDevice.hostname : `Printer ${selectedDevice.ip}`,
                          location: 'LAN',
                          host: selectedDevice.ip,
                          protocol: 'raw',
                          port: 9100,
                          queueName: '',
                          driver: 'Android RAW',
                          isDefault: false,
                          testPage: true,
                          checkReachability: true,
                          enabled: true,
                        },
                        ...printers,
                      ]);
                    }
                    void handleTestPrinter(selectedDevice.ip, 9100, false);
                    setSelectedDevice(null);
                  }}
                  className="col-span-2 min-h-[48px] rounded-xl steam-btn-green text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Printer className="w-4 h-4" />
                  <span>{isUk ? 'Додати та перевірити принтер' : 'Add & Test Printer'}</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
