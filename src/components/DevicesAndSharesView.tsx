import { Dispatch, SetStateAction, useEffect, useMemo, useState } from 'react';
import {
  ArrowUp,
  Check,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Folder,
  FolderOpen,
  Globe,
  HardDrive,
  Monitor,
  Printer,
  Radar,
  Router,
  Search,
  Server,
  Smartphone,
  Trash2,
} from 'lucide-react';
import { EXE_DOWNLOAD_FILENAME } from '../constants';
import { Lang } from '../i18n';
import { NetworkConfig, NetworkPrinter, TargetOS } from '../types';
import { detectLocalNetworkPrefix } from '../utils/network';
import {
  LanDevice,
  LanDeviceType,
  NetworkShare,
  ShareFileEntry,
  formatBytes,
  generateLanScanScript,
  generateShareBrowseScript,
  getSafeRouterAdminUrl,
  parseLanScanOutput,
  sanitizeHostToken,
} from '../utils/networkTools';

interface DevicesAndSharesViewProps {
  lang: Lang;
  network: NetworkConfig;
  targetOS: TargetOS;
  devices: LanDevice[];
  shares: NetworkShare[];
  files: ShareFileEntry[];
  subTab: 'devices' | 'shares';
  selectedHost: string;
  onDevicesChange: Dispatch<SetStateAction<LanDevice[]>>;
  onSharesChange: Dispatch<SetStateAction<NetworkShare[]>>;
  onFilesChange: Dispatch<SetStateAction<ShareFileEntry[]>>;
  onSubTabChange: (tab: 'devices' | 'shares') => void;
  onSelectedHostChange: (host: string) => void;
  onDownload: (content: string, filename: string) => void;
  onAddPrinter: (printer: NetworkPrinter) => void;
}

const DETECTED_PREFIX = (ip: string) => {
  const parts = ip.trim().split('.');
  return parts.length === 4 ? `${parts[0]}.${parts[1]}.${parts[2]}` : '';
};

export function DevicesAndSharesView({
  lang,
  network,
  targetOS,
  devices,
  shares,
  files,
  subTab,
  selectedHost,
  onDevicesChange: setDevices,
  onSharesChange: setShares,
  onFilesChange: setFiles,
  onSubTabChange: setSubTab,
  onSelectedHostChange: setSelectedHost,
  onDownload,
  onAddPrinter,
}: DevicesAndSharesViewProps) {
  const isEn = lang === 'en';
  const [subnetPrefix, setSubnetPrefix] = useState(() => DETECTED_PREFIX(network.ipAddress || network.gateway));
  const [detecting, setDetecting] = useState(false);
  const [detectNotice, setDetectNotice] = useState('');
  const [scanInput, setScanInput] = useState('');
  const [deviceFilter, setDeviceFilter] = useState<'all' | LanDeviceType>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedShare, setSelectedShare] = useState<NetworkShare | null>(null);
  const [currentPath, setCurrentPath] = useState('');
  const [shareScriptHost, setShareScriptHost] = useState(
    () => selectedHost || network.hosts[0]?.ip || network.gateway || ''
  );
  const [shareScriptName, setShareScriptName] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  useEffect(() => {
    const livePrefix = DETECTED_PREFIX(network.ipAddress || network.gateway);
    if (!subnetPrefix && livePrefix) {
      setSubnetPrefix(livePrefix);
    }
  }, [network.ipAddress, network.gateway, subnetPrefix]);

  useEffect(() => {
    if (selectedHost) {
      setShareScriptHost(sanitizeHostToken(selectedHost));
      setSelectedShare(null);
      setCurrentPath('');
    }
  }, [selectedHost]);

  const handleAutoDetectSubnet = async () => {
    setDetecting(true);
    setDetectNotice('');
    try {
      const detected = await detectLocalNetworkPrefix();
      if (detected) {
        setSubnetPrefix(detected.prefix);
        setDetectNotice(
          isEn
            ? `Detected connected network: ${detected.prefix}.0/24`
            : `Визначено підключену мережу: ${detected.prefix}.0/24`
        );
      } else {
        setSubnetPrefix('');
        setDetectNotice(
          isEn
            ? 'The browser hides your local IP. Download and run the scan script (or desktop app) — it automatically detects and scans your active connected network.'
            : 'Браузер приховує локальну IP-адресу. Запустіть скрипт сканування (або десктопну програму) — він автоматично визначить і просканує вашу підключену мережу.'
        );
      }
    } finally {
      setDetecting(false);
    }
  };

  const copyText = (text: string, id: string) => {
    void navigator.clipboard.writeText(text);
    setCopiedId(id);
    window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
  };

  const handleParseScan = (raw: string) => {
    setScanInput(raw);
    const parsed = parseLanScanOutput(raw, network.gateway);
    if (parsed.devices.length > 0) setDevices(parsed.devices);
    if (parsed.shares.length > 0) {
      setShares((prev) => {
        const map = new Map<string, NetworkShare>();
        for (const s of [...prev, ...parsed.shares]) {
          map.set(`${s.host}\\${s.name}`.toLowerCase(), s);
        }
        return Array.from(map.values());
      });
    }
    if (parsed.files.length > 0) {
      setFiles((prev) => {
        const map = new Map<string, ShareFileEntry>();
        for (const f of [...prev, ...parsed.files]) {
          map.set(f.uncPath.toLowerCase(), f);
        }
        return Array.from(map.values());
      });
    }
  };

  const filteredDevices = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return devices.filter((d) => {
      if (deviceFilter !== 'all' && d.type !== deviceFilter) return false;
      if (!q) return true;
      return (
        d.ip.toLowerCase().includes(q) ||
        d.mac.toLowerCase().includes(q) ||
        d.hostname.toLowerCase().includes(q) ||
        d.ports.join(',').includes(q)
      );
    });
  }, [devices, deviceFilter, searchQuery]);

  const visibleShares = useMemo(() => {
    if (!selectedHost) return shares;
    return shares.filter((s) => s.host.toLowerCase() === selectedHost.toLowerCase());
  }, [shares, selectedHost]);

  const currentFiles = useMemo(() => {
    if (!currentPath) return [];
    const norm = currentPath.toLowerCase().replace(/\\+$/, '');
    return files
      .filter((f) => f.parentPath.toLowerCase().replace(/\\+$/, '') === norm)
      .sort((a, b) => (a.isDir === b.isDir ? a.name.localeCompare(b.name) : a.isDir ? -1 : 1));
  }, [files, currentPath]);

  const openShare = (share: NetworkShare) => {
    setSelectedShare(share);
    setCurrentPath(`\\\\${share.host}\\${share.name}`);
  };

  const goUpFolder = () => {
    if (!selectedShare) return;
    const root = `\\\\${selectedShare.host}\\${selectedShare.name}`;
    if (currentPath.toLowerCase() === root.toLowerCase()) return;
    const idx = currentPath.lastIndexOf('\\');
    if (idx > 1) {
      const next = currentPath.slice(0, idx);
      setCurrentPath(next.length >= root.length ? next : root);
    }
  };

  const typeLabel = (type: LanDeviceType) => {
    const map: Record<LanDeviceType, { uk: string; en: string }> = {
      router: { uk: 'Роутер', en: 'Router' },
      printer: { uk: 'Принтер', en: 'Printer' },
      pc: { uk: 'ПК / Сервер', en: 'PC / Server' },
      phone: { uk: 'Телефон', en: 'Phone' },
      web: { uk: 'Web-пристрій', en: 'Web Device' },
      ssh: { uk: 'SSH / Linux', en: 'SSH / Linux' },
      other: { uk: 'Інший пристрій', en: 'Other' },
    };
    return isEn ? map[type].en : map[type].uk;
  };

  const TypeIcon = ({ type }: { type: LanDeviceType }) => {
    if (type === 'router') return <Router className="w-4 h-4 text-[#1A75B8] dark:text-[#66C0F4]" />;
    if (type === 'printer') return <Printer className="w-4 h-4 text-[#4C6B22] dark:text-[#A4D007]" />;
    if (type === 'pc') return <Monitor className="w-4 h-4 text-[#1A75B8] dark:text-[#66C0F4]" />;
    if (type === 'phone') return <Smartphone className="w-4 h-4 text-violet-600 dark:text-violet-400" />;
    if (type === 'web') return <Globe className="w-4 h-4 text-[#4F6070] dark:text-[#C7D5E0]" />;
    if (type === 'ssh') return <Server className="w-4 h-4 text-[#4F6070] dark:text-[#C7D5E0]" />;
    return <HardDrive className="w-4 h-4 text-[#6B7C8D] dark:text-[#8F98A0]" />;
  };

  const scanScript = useMemo(() => generateLanScanScript(subnetPrefix, targetOS), [subnetPrefix, targetOS]);
  const browseScript = useMemo(
    () => generateShareBrowseScript(shareScriptHost, shareScriptName, targetOS),
    [shareScriptHost, shareScriptName, targetOS]
  );

  return (
    <div className="space-y-6">
      {/* Sub-navigation tabs */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div
          role="tablist"
          className="inline-flex p-1 rounded-lg bg-[#D7E2EC] dark:bg-[#101822] border border-[#C5D2DF] dark:border-[#2A3F54] w-fit"
        >
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'devices'}
            onClick={() => setSubTab('devices')}
            className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              subTab === 'devices'
                ? 'bg-white dark:bg-[#2A475E] text-[#171A21] dark:text-[#66C0F4] shadow-sm'
                : 'text-[#4F6070] dark:text-[#8F98A0] hover:text-[#171A21] dark:hover:text-white'
            }`}
          >
            <Radar className="w-3.5 h-3.5" />
            {isEn ? 'LAN Devices' : 'Пристрої в мережі'} ({devices.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'shares'}
            onClick={() => setSubTab('shares')}
            className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              subTab === 'shares'
                ? 'bg-white dark:bg-[#2A475E] text-[#171A21] dark:text-[#66C0F4] shadow-sm'
                : 'text-[#4F6070] dark:text-[#8F98A0] hover:text-[#171A21] dark:hover:text-white'
            }`}
          >
            <FolderOpen className="w-3.5 h-3.5" />
            {isEn ? 'Network Shares & Files' : 'Мережеві папки та файли'} ({shares.length})
          </button>
        </div>

        <p className="text-[11px] text-[#4F6070] dark:text-[#8F98A0]">
          {isEn
            ? `Direct live LAN scan & SMB browsing run natively inside ${EXE_DOWNLOAD_FILENAME}.`
            : `Пряме сканування LAN і нативний огляд SMB-папок працюють одразу в ${EXE_DOWNLOAD_FILENAME}.`}
        </p>
      </div>

      {subTab === 'devices' && (
        <div className="space-y-6">
          {/* Scanner Card */}
          <section className="rounded-xl bg-white dark:bg-[#2A475E]/65 border border-[#C5D2DF] dark:border-[#3A5A75]/70 overflow-hidden">
            <div className="px-6 py-4 border-b border-[#C5D2DF] dark:border-[#3A5A75]/60 flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-[#171A21] dark:text-white">
                  {isEn ? 'Discover All Connected Devices' : 'Виявлення всіх підключених пристроїв'}
                </h2>
                <p className="mt-0.5 text-xs text-[#4F6070] dark:text-[#B8C7D4]">
                  {isEn
                    ? 'Ping sweep + ARP/MAC + reverse DNS + open ports (22, 80, 443, 445, 515, 631, 3389, 9100) + SMB share enumeration.'
                    : 'Опитування підмережі + ARP/MAC + DNS-імена + перевірка портів (22, 80, 443, 445, 515, 631, 3389, 9100) + пошук SMB-папок.'}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => copyText(scanScript.content, 'scan-script')}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-[#C5D2DF] dark:border-[#3A5A75] text-[#171A21] dark:text-[#C7D5E0] hover:bg-[#F4F7FA] dark:hover:bg-[#171A21] transition-colors cursor-pointer"
                >
                  {copiedId === 'scan-script' ? <Check className="w-3.5 h-3.5 text-[#A4D007]" /> : <Copy className="w-3.5 h-3.5" />}
                  {isEn ? 'Copy script' : 'Копіювати скрипт'}
                </button>
                <button
                  type="button"
                  onClick={() => onDownload(scanScript.content, scanScript.filename)}
                  className="steam-btn-primary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  {scanScript.filename}
                </button>
              </div>
            </div>

            <div className="p-6 space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="space-y-2">
                  <label className="block text-xs font-medium text-[#4F6070] dark:text-[#B8C7D4]">
                    {isEn ? 'Connected subnet (auto-detected)' : 'Підмережа (автовизначення)'}
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={subnetPrefix}
                      onChange={(e) => setSubnetPrefix(e.target.value)}
                      placeholder={isEn ? 'Auto (active LAN)' : 'Авто (поточна мережа)'}
                      className="w-full px-3 py-2 text-xs font-mono rounded-lg bg-[#F4F7FA] dark:bg-[#101822] border border-[#C5D2DF] dark:border-[#3A5A75] text-[#171A21] dark:text-white focus:outline-none focus:border-[#1A9FFF]"
                    />
                    <button
                      type="button"
                      onClick={() => void handleAutoDetectSubnet()}
                      disabled={detecting}
                      title={isEn ? 'Detect connected network' : 'Визначити поточну мережу'}
                      className="inline-flex items-center gap-1 px-2.5 py-2 text-xs font-semibold rounded-lg border border-[#1A9FFF]/60 text-[#1A75B8] dark:text-[#66C0F4] hover:bg-[#E1F1FC] dark:hover:bg-[#171A21] whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
                    >
                      <Radar className={`w-3.5 h-3.5 ${detecting ? 'animate-pulse' : ''}`} />
                      {isEn ? 'Detect' : 'Авто'}
                    </button>
                  </div>
                  {detecting && (
                    <div className="h-1.5 w-full rounded-full bg-[#DCE5EE] dark:bg-[#101822] overflow-hidden">
                      <div className="h-full w-2/3 rounded-full bg-[#1A9FFF] dark:bg-[#66C0F4] animate-pulse" />
                    </div>
                  )}
                  {detectNotice && (
                    <p className="text-[11px] text-[#4F6070] dark:text-[#8FA3B5] leading-snug">
                      {detectNotice}
                    </p>
                  )}
                </div>
                <div className="md:col-span-2">
                  <label className="block text-xs font-medium text-[#4F6070] dark:text-[#B8C7D4] mb-1">
                    {isEn
                      ? 'Paste scan output (DEVICE;... / SHARE;... / FILE;... or arp -a)'
                      : 'Вставте результат сканування (DEVICE;... / SHARE;... / FILE;... або arp -a)'}
                  </label>
                  <textarea
                    rows={3}
                    value={scanInput}
                    onChange={(e) => handleParseScan(e.target.value)}
                    placeholder={isEn ? 'Paste scan output here...' : 'Вставте сюди результат сканування...'}
                    className="w-full px-3 py-2 text-xs font-mono rounded-lg bg-[#F4F7FA] dark:bg-[#101822] border border-[#C5D2DF] dark:border-[#3A5A75] text-[#171A21] dark:text-white focus:outline-none focus:border-[#1A9FFF]"
                  />
                </div>
              </div>
            </div>
          </section>

          {/* Devices list */}
          <section className="rounded-xl bg-white dark:bg-[#2A475E]/65 border border-[#C5D2DF] dark:border-[#3A5A75]/70 overflow-hidden">
            <div className="px-5 py-4 border-b border-[#C5D2DF] dark:border-[#3A5A75]/60 flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div className="relative flex-1 max-w-sm">
                <Search className="w-3.5 h-3.5 text-[#6B7C8D] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={isEn ? 'Search IP, MAC, hostname, port...' : 'Пошук IP, MAC, імені або порту...'}
                  className="w-full pl-9 pr-3 py-2 text-xs rounded-lg bg-[#F4F7FA] dark:bg-[#101822] border border-[#C5D2DF] dark:border-[#3A5A75] text-[#171A21] dark:text-white focus:outline-none focus:border-[#1A9FFF]"
                />
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {(['all', 'router', 'pc', 'printer', 'phone', 'web', 'other'] as const).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setDeviceFilter(f)}
                    className={`px-2.5 py-1 text-[11px] font-semibold rounded-md border transition-colors cursor-pointer ${
                      deviceFilter === f
                        ? 'bg-[#DCE8F2] dark:bg-[#2A475E] border-[#1A75B8] dark:border-[#66C0F4] text-[#0F4E80] dark:text-[#66C0F4]'
                        : 'border-[#C5D2DF] dark:border-[#3A5A75] text-[#4F6070] dark:text-[#B8C7D4] hover:bg-[#F4F7FA] dark:hover:bg-[#171A21]'
                    }`}
                  >
                    {f === 'all' ? (isEn ? 'All' : 'Усі') : typeLabel(f)}
                  </button>
                ))}
                {devices.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setDevices([]);
                      setScanInput('');
                    }}
                    title={isEn ? 'Clear list' : 'Очистити список'}
                    className="p-1.5 text-[#6B7C8D] hover:text-red-500 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            {filteredDevices.length === 0 ? (
              <div className="p-10 text-center text-xs text-[#4F6070] dark:text-[#8F98A0]">
                {isEn
                  ? `No devices loaded yet. Run ${scanScript.filename} and paste the clipboard output above, or open ${EXE_DOWNLOAD_FILENAME} for one-click live LAN scanning.`
                  : `Список пристроїв порожній. Запустіть ${scanScript.filename} і вставте результат із буфера обміну вище або відкрийте ${EXE_DOWNLOAD_FILENAME} для живого сканування в один клік.`}
              </div>
            ) : (
              <div className="overflow-auto resize-y min-h-[160px] max-h-[80vh]">
                <table className="w-full text-xs">
                  <thead className="bg-[#F4F7FA] dark:bg-[#171A21]/80 text-[#4F6070] dark:text-[#8F98A0] border-b border-[#C5D2DF] dark:border-[#3A5A75]/60">
                    <tr>
                      <th className="px-4 py-2.5 text-left font-semibold">{isEn ? 'Device' : 'Пристрій'}</th>
                      <th className="px-4 py-2.5 text-left font-semibold">IP</th>
                      <th className="px-4 py-2.5 text-left font-semibold">MAC</th>
                      <th className="px-4 py-2.5 text-left font-semibold">{isEn ? 'Open Ports' : 'Порти'}</th>
                      <th className="px-4 py-2.5 text-left font-semibold">{isEn ? 'Ping' : 'Затримка'}</th>
                      <th className="px-4 py-2.5 text-right font-semibold">{isEn ? 'Actions' : 'Дії'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#C5D2DF]/60 dark:divide-[#3A5A75]/40">
                    {filteredDevices.map((d) => {
                      const webUrl = d.ports.includes(443)
                        ? getSafeRouterAdminUrl('https', d.ip, 443)
                        : d.ports.includes(80)
                        ? getSafeRouterAdminUrl('http', d.ip, 80)
                        : null;
                      return (
                        <tr key={d.ip} className="hover:bg-[#F4F7FA]/70 dark:hover:bg-[#171A21]/40">
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-2.5">
                              <TypeIcon type={d.type} />
                              <div>
                                <div className="font-semibold text-[#171A21] dark:text-white">{d.hostname}</div>
                                <div className="text-[11px] text-[#6B7C8D] dark:text-[#8F98A0]">{typeLabel(d.type)}</div>
                              </div>
                            </div>
                          </td>
                          <td className="px-4 py-3 font-mono tabular-nums text-[#171A21] dark:text-[#C7D5E0]">{d.ip}</td>
                          <td className="px-4 py-3 font-mono tabular-nums text-[#4F6070] dark:text-[#8F98A0]">{d.mac}</td>
                          <td className="px-4 py-3 font-mono text-[#1A75B8] dark:text-[#66C0F4]">
                            {d.ports.length > 0 ? d.ports.join(', ') : '—'}
                          </td>
                          <td className="px-4 py-3 font-mono tabular-nums text-[#4F6070] dark:text-[#8F98A0]">
                            {d.latencyMs > 0 ? `${d.latencyMs} ms` : '—'}
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex items-center justify-end gap-1.5">
                              {d.ports.includes(445) && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSelectedHost(d.ip);
                                    setShareScriptHost(d.ip);
                                    setSubTab('shares');
                                  }}
                                  className="px-2 py-1 text-[11px] font-medium rounded border border-[#C5D2DF] dark:border-[#3A5A75] text-[#171A21] dark:text-[#C7D5E0] hover:bg-[#DCE8F2] dark:hover:bg-[#2A475E] cursor-pointer"
                                >
                                  {isEn ? 'Shares' : 'Папки'}
                                </button>
                              )}
                              {d.type === 'printer' && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    onAddPrinter({
                                      id: `p-${Date.now()}`,
                                      name: d.hostname !== d.ip ? d.hostname : `Printer_${d.ip.replace(/\./g, '_')}`,
                                      location: '',
                                      host: d.ip,
                                      protocol: d.ports.includes(631) ? 'ipp' : d.ports.includes(515) ? 'lpr' : 'raw',
                                      port: d.ports.includes(631) ? 631 : d.ports.includes(515) ? 515 : 9100,
                                      queueName: d.ports.includes(631) ? 'ipp/print' : d.ports.includes(515) ? 'lp' : '',
                                      driver: 'Microsoft IPP Class Driver',
                                      isDefault: false,
                                      testPage: false,
                                      checkReachability: true,
                                      autoDriverWindowsUpdate: true,
                                      enabled: true,
                                    })
                                  }
                                  className="px-2 py-1 text-[11px] font-medium rounded border border-[#5C7E10] text-[#4C6B22] dark:text-[#A4D007] hover:bg-[#E8F4E2] dark:hover:bg-[#5C7E10]/20 cursor-pointer"
                                >
                                  {isEn ? '+ Printer' : '+ Принтер'}
                                </button>
                              )}
                              {webUrl && (
                                <a
                                  href={webUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded border border-[#C5D2DF] dark:border-[#3A5A75] text-[#1A75B8] dark:text-[#66C0F4] hover:bg-[#DCE8F2] dark:hover:bg-[#2A475E]"
                                >
                                  <ExternalLink className="w-3 h-3" />
                                  Web
                                </a>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}

      {subTab === 'shares' && (
        <div className="space-y-6">
          {/* Share enumeration controls */}
          <section className="rounded-xl bg-white dark:bg-[#2A475E]/65 border border-[#C5D2DF] dark:border-[#3A5A75]/70 p-6 space-y-4">
            <div className="flex flex-col md:flex-row md:items-end gap-3">
              <div className="flex-1">
                <label className="block text-xs font-medium text-[#4F6070] dark:text-[#B8C7D4] mb-1">
                  {isEn ? 'Host IP or computer name' : 'IP або ім’я комп’ютера / NAS'}
                </label>
                <input
                  type="text"
                  value={shareScriptHost}
                  onChange={(e) => setShareScriptHost(sanitizeHostToken(e.target.value))}
                  placeholder={isEn ? 'IP or computer name' : 'IP або ім’я комп’ютера'}
                  className="w-full px-3 py-2 text-xs font-mono rounded-lg bg-[#F4F7FA] dark:bg-[#101822] border border-[#C5D2DF] dark:border-[#3A5A75] text-[#171A21] dark:text-white focus:outline-none focus:border-[#1A9FFF]"
                />
              </div>
              <div className="flex-1">
                <label className="block text-xs font-medium text-[#4F6070] dark:text-[#B8C7D4] mb-1">
                  {isEn ? 'Folder name (optional)' : 'Назва спільної папки (необов’язково)'}
                </label>
                <input
                  type="text"
                  value={shareScriptName}
                  onChange={(e) => setShareScriptName(e.target.value)}
                  placeholder="Docs"
                  className="w-full px-3 py-2 text-xs font-mono rounded-lg bg-[#F4F7FA] dark:bg-[#101822] border border-[#C5D2DF] dark:border-[#3A5A75] text-[#171A21] dark:text-white focus:outline-none focus:border-[#1A9FFF]"
                />
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => copyText(browseScript.content, 'browse-script')}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-[#C5D2DF] dark:border-[#3A5A75] text-[#171A21] dark:text-[#C7D5E0] hover:bg-[#F4F7FA] dark:hover:bg-[#171A21] cursor-pointer"
                >
                  {copiedId === 'browse-script' ? <Check className="w-3.5 h-3.5 text-[#A4D007]" /> : <Copy className="w-3.5 h-3.5" />}
                  {isEn ? 'Copy script' : 'Копіювати'}
                </button>
                <button
                  type="button"
                  onClick={() => onDownload(browseScript.content, browseScript.filename)}
                  className="steam-btn-primary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  {browseScript.filename}
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#4F6070] dark:text-[#B8C7D4] mb-1">
                {isEn
                  ? 'Paste share/file listing (SHARE;host;name;comment / FILE;unc;name;isDir;size;date)'
                  : 'Вставте список папок і файлів (SHARE;host;name;comment / FILE;unc;name;isDir;size;date)'}
              </label>
              <textarea
                rows={2}
                onChange={(e) => handleParseScan(e.target.value)}
                placeholder={isEn ? 'Paste share/file output here...' : 'Вставте список папок і файлів...'}
                className="w-full px-3 py-2 text-xs font-mono rounded-lg bg-[#F4F7FA] dark:bg-[#101822] border border-[#C5D2DF] dark:border-[#3A5A75] text-[#171A21] dark:text-white focus:outline-none focus:border-[#1A9FFF]"
              />
            </div>
          </section>

          {/* Two-pane network share & file browser */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <section className="rounded-xl bg-white dark:bg-[#2A475E]/65 border border-[#C5D2DF] dark:border-[#3A5A75]/70 overflow-hidden">
              <div className="px-4 py-3 border-b border-[#C5D2DF] dark:border-[#3A5A75]/60 flex items-center justify-between gap-2">
                <h3 className="text-xs font-semibold text-[#171A21] dark:text-white">
                  {isEn ? 'Accessible Shared Folders' : 'Доступні мережеві папки'}
                </h3>
                {selectedHost && (
                  <button
                    type="button"
                    onClick={() => setSelectedHost('')}
                    className="text-[11px] text-[#1A75B8] dark:text-[#66C0F4] cursor-pointer"
                  >
                    {isEn ? 'Show all' : 'Усі'}
                  </button>
                )}
              </div>
              {visibleShares.length === 0 ? (
                <div className="p-6 text-xs text-[#4F6070] dark:text-[#8F98A0]">
                  {isEn
                    ? 'No shared folders loaded yet. Run the scan script or open the desktop app to enumerate SMB shares automatically.'
                    : 'Список папок поки порожній. Запустіть скрипт сканування або відкрийте десктопну програму для автоматичного пошуку спільних папок.'}
                </div>
              ) : (
                <ul className="divide-y divide-[#C5D2DF]/60 dark:divide-[#3A5A75]/40">
                  {visibleShares.map((s) => {
                    const unc = `\\\\${s.host}\\${s.name}`;
                    const active = selectedShare?.host === s.host && selectedShare?.name === s.name;
                    return (
                      <li key={unc} className={`flex items-center justify-between gap-2 px-4 py-3 ${active ? 'bg-[#DCE8F2] dark:bg-[#2A475E]' : 'hover:bg-[#F4F7FA] dark:hover:bg-[#171A21]/40'}`}>
                        <button
                          type="button"
                          onClick={() => openShare(s)}
                          className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer"
                        >
                          <Folder className="w-4 h-4 text-[#1A75B8] dark:text-[#66C0F4] shrink-0" />
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-[#171A21] dark:text-white truncate">{s.name}</div>
                            <div className="text-[11px] font-mono text-[#6B7C8D] dark:text-[#8F98A0] truncate">
                              {unc}
                            </div>
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => copyText(unc, unc)}
                          title={isEn ? 'Copy path' : 'Копіювати шлях'}
                          className="p-1.5 text-[#6B7C8D] hover:text-[#171A21] dark:hover:text-white cursor-pointer"
                        >
                          {copiedId === unc ? <Check className="w-3.5 h-3.5 text-[#A4D007]" /> : <Copy className="w-3.5 h-3.5" />}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>

            <section className="lg:col-span-2 rounded-xl bg-white dark:bg-[#2A475E]/65 border border-[#C5D2DF] dark:border-[#3A5A75]/70 overflow-hidden">
              <div className="px-4 py-3 border-b border-[#C5D2DF] dark:border-[#3A5A75]/60 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <button
                    type="button"
                    onClick={goUpFolder}
                    disabled={!selectedShare || currentPath.toLowerCase() === `\\\\${selectedShare.host}\\${selectedShare.name}`.toLowerCase()}
                    className="p-1.5 rounded border border-[#C5D2DF] dark:border-[#3A5A75] text-[#4F6070] dark:text-[#C7D5E0] disabled:opacity-40 cursor-pointer"
                    title={isEn ? 'Up one folder' : 'На рівень вище'}
                  >
                    <ArrowUp className="w-3.5 h-3.5" />
                  </button>
                  <span className="text-xs font-mono text-[#171A21] dark:text-[#C7D5E0] truncate">
                    {currentPath || (isEn ? 'Select a shared folder on the left' : 'Оберіть мережеву папку ліворуч')}
                  </span>
                </div>
                {currentPath && (
                  <button
                    type="button"
                    onClick={() => copyText(currentPath, 'current-path')}
                    className="inline-flex items-center gap-1 px-2 py-1 text-[11px] rounded border border-[#C5D2DF] dark:border-[#3A5A75] text-[#4F6070] dark:text-[#C7D5E0] shrink-0 cursor-pointer"
                  >
                    {copiedId === 'current-path' ? <Check className="w-3 h-3 text-[#A4D007]" /> : <Copy className="w-3 h-3" />}
                    UNC
                  </button>
                )}
              </div>

              {!selectedShare ? (
                <div className="p-10 text-center text-xs text-[#4F6070] dark:text-[#8F98A0]">
                  {isEn
                    ? 'Select a shared folder to browse its subdirectories and files.'
                    : 'Виберіть мережеву папку, щоб переглянути підпапки та файли.'}
                </div>
              ) : currentFiles.length === 0 ? (
                <div className="p-10 text-center text-xs text-[#4F6070] dark:text-[#8F98A0]">
                  {isEn
                    ? `No file listing imported for ${currentPath}. Run ${browseScript.filename} and paste output above, or open ${EXE_DOWNLOAD_FILENAME} to browse live files directly.`
                    : `Для ${currentPath} ще не завантажено список файлів. Запустіть ${browseScript.filename} і вставте результат вище або відкрийте ${EXE_DOWNLOAD_FILENAME} для живого перегляду.`}
                </div>
              ) : (
                <div className="overflow-auto resize-y min-h-[160px] max-h-[80vh]">
                  <table className="w-full text-xs">
                    <thead className="bg-[#F4F7FA] dark:bg-[#171A21]/80 text-[#4F6070] dark:text-[#8F98A0] border-b border-[#C5D2DF] dark:border-[#3A5A75]/60">
                      <tr>
                        <th className="px-4 py-2 text-left font-semibold">{isEn ? 'Name' : 'Назва'}</th>
                        <th className="px-4 py-2 text-left font-semibold">{isEn ? 'Size' : 'Розмір'}</th>
                        <th className="px-4 py-2 text-left font-semibold">{isEn ? 'Modified' : 'Змінено'}</th>
                        <th className="px-4 py-2 text-right font-semibold">{isEn ? 'Path' : 'Шлях'}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#C5D2DF]/60 dark:divide-[#3A5A75]/40">
                      {currentFiles.map((f) => (
                        <tr
                          key={f.uncPath}
                          onDoubleClick={() => f.isDir && setCurrentPath(f.uncPath)}
                          className="hover:bg-[#F4F7FA]/70 dark:hover:bg-[#171A21]/40 cursor-pointer"
                        >
                          <td className="px-4 py-2.5">
                            <div className="flex items-center gap-2">
                              {f.isDir ? (
                                <Folder className="w-4 h-4 text-[#1A75B8] dark:text-[#66C0F4] shrink-0" />
                              ) : (
                                <FileText className="w-4 h-4 text-[#6B7C8D] dark:text-[#8F98A0] shrink-0" />
                              )}
                              <span className="font-medium text-[#171A21] dark:text-white">{f.name}</span>
                            </div>
                          </td>
                          <td className="px-4 py-2.5 font-mono tabular-nums text-[#4F6070] dark:text-[#8F98A0]">
                            {f.isDir ? (isEn ? 'Folder' : 'Папка') : formatBytes(f.sizeBytes)}
                          </td>
                          <td className="px-4 py-2.5 font-mono tabular-nums text-[#4F6070] dark:text-[#8F98A0]">
                            {f.modified}
                          </td>
                          <td className="px-4 py-2.5 text-right">
                            <button
                              type="button"
                              onClick={() => copyText(f.uncPath, f.uncPath)}
                              className="p-1 text-[#6B7C8D] hover:text-[#171A21] dark:hover:text-white cursor-pointer"
                            >
                              {copiedId === f.uncPath ? <Check className="w-3.5 h-3.5 text-[#A4D007]" /> : <Copy className="w-3.5 h-3.5" />}
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </div>
        </div>
      )}
    </div>
  );
}
