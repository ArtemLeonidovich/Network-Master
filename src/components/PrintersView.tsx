import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  Download,
  Pencil,
  Plus,
  Printer,
  Radar,
  Search,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import { Lang, UI_TEXT } from '../i18n';
import { NetworkConfig, NetworkPrinter, PrinterProtocol, TargetOS } from '../types';
import { checkPrinterSubnetWarning, isValidHostname, isValidIPv4 } from '../utils/network';
import { DRIVER_PRESETS, PROTOCOL_DEFAULTS } from '../utils/presets';
import { generatePrinterDiscoveryScript } from '../utils/scriptGenerators_bridge';

interface PrintersViewProps {
  lang: Lang;
  printers: NetworkPrinter[];
  network: NetworkConfig;
  targetOS: TargetOS;
  onChange: (next: NetworkPrinter[]) => void;
  onDownload: (content: string, filename: string) => void;
}

const EMPTY_FORM: Omit<NetworkPrinter, 'id'> = {
  name: '',
  location: '',
  host: '',
  protocol: 'raw',
  port: 9100,
  queueName: '',
  driver: 'Microsoft IPP Class Driver',
  isDefault: false,
  testPage: false,
  checkReachability: true,
  autoDriverWindowsUpdate: true,
  enabled: true,
};

interface ParsedDiscovery {
  ip: string;
  port: number;
  protocol: PrinterProtocol;
  name: string;
  selected: boolean;
}

function parseDiscoveredText(raw: string): ParsedDiscovery[] {
  const results: ParsedDiscovery[] = [];
  const seen = new Set<string>();

  for (const rawLine of raw.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;

    // Structured format from discover_and_install_printers.ps1: IP;PORT;PROTOCOL;NAME
    if (line.includes(';')) {
      const [ipRaw, portRaw, protoRaw, nameRaw] = line.split(';').map((s) => s.trim());
      if (isValidIPv4(ipRaw) && !seen.has(ipRaw)) {
        seen.add(ipRaw);
        const port = Number(portRaw) || 9100;
        const proto: PrinterProtocol =
          protoRaw === 'ipp' || protoRaw === 'lpr' || protoRaw === 'raw' || protoRaw === 'smb'
            ? protoRaw
            : port === 631
              ? 'ipp'
              : port === 515
                ? 'lpr'
                : 'raw';
        results.push({
          ip: ipRaw,
          port,
          protocol: proto,
          name: nameRaw || `Printer_${ipRaw.replace(/\./g, '_')}`,
          selected: true,
        });
        continue;
      }
    }

    // Fallback: extract any IPv4 address from pasted text
    const ipMatch = line.match(/\b(\d{1,3}(?:\.\d{1,3}){3})\b/);
    if (ipMatch && isValidIPv4(ipMatch[1]) && !seen.has(ipMatch[1])) {
      const ip = ipMatch[1];
      seen.add(ip);
      const portMatch = line.match(/:(\d{2,5})\b/);
      const port = portMatch ? Number(portMatch[1]) : 9100;
      const proto: PrinterProtocol = port === 631 ? 'ipp' : port === 515 ? 'lpr' : 'raw';
      results.push({
        ip,
        port,
        protocol: proto,
        name: `Printer_${ip.replace(/\./g, '_')}`,
        selected: true,
      });
    }
  }
  return results;
}

export function PrintersView({
  lang,
  printers,
  network,
  targetOS,
  onChange,
  onDownload,
}: PrintersViewProps) {
  const t = UI_TEXT[lang];
  const [search, setSearch] = useState('');
  const [protocolFilter, setProtocolFilter] = useState<'all' | PrinterProtocol>('all');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [showDiscovery, setShowDiscovery] = useState(false);
  const [form, setForm] = useState<Omit<NetworkPrinter, 'id'>>(EMPTY_FORM);
  const [formError, setFormError] = useState<string | null>(null);

  // Discovery state (no hardcoded fallback subnet; auto-detects connected network)
  const defaultPrefix = isValidIPv4(network.ipAddress)
    ? network.ipAddress.split('.').slice(0, 3).join('.')
    : '';
  const [scanPrefix, setScanPrefix] = useState(defaultPrefix);
  useEffect(() => {
    if (!scanPrefix && defaultPrefix) {
      setScanPrefix(defaultPrefix);
    }
  }, [defaultPrefix, scanPrefix]);
  const [scanPorts, setScanPorts] = useState<number[]>([9100, 631, 515]);
  const [includeWsd, setIncludeWsd] = useState(true);
  const [wuDrivers, setWuDrivers] = useState(true);
  const [autoInstall, setAutoInstall] = useState(true);
  const [pasteInput, setPasteInput] = useState('');
  const [copiedCmd, setCopiedCmd] = useState(false);

  const parsedFound = useMemo(() => parseDiscoveredText(pasteInput), [pasteInput]);

  const filtered = useMemo(() => {
    return printers.filter((p) => {
      const matchesProto = protocolFilter === 'all' || p.protocol === protocolFilter;
      const q = search.trim().toLowerCase();
      const matchesSearch =
        !q ||
        p.name.toLowerCase().includes(q) ||
        p.host.toLowerCase().includes(q) ||
        p.location.toLowerCase().includes(q) ||
        p.driver.toLowerCase().includes(q);
      return matchesProto && matchesSearch;
    });
  }, [printers, search, protocolFilter]);

  const activeCount = printers.filter((p) => p.enabled).length;

  const openNew = () => {
    setEditingId(null);
    const defaultDriver = DRIVER_PRESETS[targetOS][0];
    setForm({
      ...EMPTY_FORM,
      host: isValidIPv4(network.ipAddress)
        ? network.ipAddress.split('.').slice(0, 3).join('.') + '.'
        : '',
      driver: defaultDriver,
      isDefault: printers.length === 0,
      autoDriverWindowsUpdate: true,
    });
    setFormError(null);
    setShowForm(true);
  };

  const openEdit = (printer: NetworkPrinter) => {
    setEditingId(printer.id);
    const { id: _id, ...rest } = printer;
    setForm({ autoDriverWindowsUpdate: true, ...rest });
    setFormError(null);
    setShowForm(true);
  };

  const handleProtocolChange = (protocol: PrinterProtocol) => {
    const def = PROTOCOL_DEFAULTS[protocol];
    setForm((prev) => ({
      ...prev,
      protocol,
      port: def.port,
      queueName: prev.queueName || def.defaultQueue,
    }));
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) {
      setFormError(lang === 'en' ? 'Please enter a printer name.' : 'Вкажіть назву принтера.');
      return;
    }
    const cleanHost = form.host.trim().replace(/^\\+/, '');
    if (
      !isValidIPv4(cleanHost) &&
      !isValidHostname(cleanHost) &&
      !(form.protocol === 'smb' && form.host.trim().startsWith('\\\\'))
    ) {
      setFormError(
        lang === 'en'
          ? 'Enter a valid IP address or printer hostname.'
          : 'Вкажіть коректну IP-адресу або ім’я хоста принтера.'
      );
      return;
    }
    if (form.port < 1 || form.port > 65535) {
      setFormError(
        lang === 'en'
          ? 'Port number must be between 1 and 65535.'
          : 'Номер порту має бути у діапазоні 1–65535.'
      );
      return;
    }

    let next: NetworkPrinter[];
    if (editingId) {
      next = printers.map((p) => {
        if (p.id === editingId) {
          return { ...form, id: editingId };
        }
        return form.isDefault ? { ...p, isDefault: false } : p;
      });
    } else {
      const created: NetworkPrinter = {
        ...form,
        id: `p-${Date.now()}`,
      };
      next = form.isDefault
        ? [...printers.map((p) => ({ ...p, isDefault: false })), created]
        : [...printers, created];
    }

    onChange(next);
    setShowForm(false);
    setEditingId(null);
    setFormError(null);
  };

  const toggleScanPort = (port: number) => {
    setScanPorts((prev) =>
      prev.includes(port) ? prev.filter((p) => p !== port) : [...prev, port].sort((a, b) => a - b)
    );
  };

  const handleDownloadDiscovery = () => {
    const script = generatePrinterDiscoveryScript(
      scanPrefix,
      scanPorts,
      includeWsd,
      wuDrivers,
      autoInstall
    );
    onDownload(script, 'discover_and_install_printers.ps1');
  };

  const handleCopyScanCommand = async () => {
    const safePrefix = scanPrefix.replace(/[^0-9.]/g, '').replace(/\.$/, '') || '192.168.1';
    const portsList = (scanPorts.length > 0 ? scanPorts : [9100, 631, 515]).join(',');
    const cmd = `1..254 | ForEach-Object { $ip="${safePrefix}.$_"; foreach($p in @(${portsList})) { $t=New-Object Net.Sockets.TcpClient; try { if($t.BeginConnect($ip,$p,$null,$null).AsyncWaitHandle.WaitOne(150) -and $t.Connected) { "$ip;$p;$(if($p -eq 631){'ipp'}elseif($p -eq 515){'lpr'}else{'raw'});$ip"; break } } catch {} finally { $t.Close() } } } | Tee-Object -Variable r; $r | Set-Clipboard`;
    try {
      await navigator.clipboard.writeText(cmd);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = cmd;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    setCopiedCmd(true);
    setTimeout(() => setCopiedCmd(false), 1800);
  };

  const handleImportDiscovered = () => {
    if (parsedFound.length === 0) return;
    const existingHosts = new Set(printers.map((p) => p.host.trim()));
    const additions: NetworkPrinter[] = parsedFound
      .filter((item) => !existingHosts.has(item.ip))
      .map((item, idx) => ({
        id: `p-disc-${Date.now()}-${idx}`,
        name: item.name,
        location: 'Виявлено в мережі',
        host: item.ip,
        protocol: item.protocol,
        port: item.port,
        queueName: PROTOCOL_DEFAULTS[item.protocol].defaultQueue,
        driver: 'Microsoft IPP Class Driver',
        isDefault: printers.length === 0 && idx === 0,
        testPage: false,
        checkReachability: true,
        autoDriverWindowsUpdate: wuDrivers,
        enabled: true,
      }));
    if (additions.length > 0) {
      onChange([...printers, ...additions]);
    }
    setPasteInput('');
    setShowDiscovery(false);
  };

  const toggleEnabled = (id: string) => {
    onChange(printers.map((p) => (p.id === id ? { ...p, enabled: !p.enabled } : p)));
  };

  const setDefaultPrinter = (id: string) => {
    onChange(
      printers.map((p) => ({
        ...p,
        isDefault: p.id === id,
        enabled: p.id === id ? true : p.enabled,
      }))
    );
  };

  const removePrinter = (id: string) => {
    onChange(printers.filter((p) => p.id !== id));
  };

  const driverOptions = DRIVER_PRESETS[targetOS];

  return (
    <div className="space-y-6">
      {/* Toolbar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-col sm:flex-row sm:items-center gap-3 flex-1">
          <div className="relative flex-1 max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t.searchPrinters}
              aria-label={t.searchPrinters}
              className="w-full pl-9 pr-3 py-2 text-sm rounded-lg bg-white dark:bg-[#2A475E]/65 border border-[#C5D2DF] dark:border-[#3A5A75]/70 text-[#171A21] dark:text-white focus:outline-none focus:border-[#66C0F4] focus:ring-2 focus:ring-blue-600/20"
            />
          </div>

          <div
            role="group"
            aria-label="Protocol filter"
            className="inline-flex p-1 rounded-lg bg-[#D7E2EC] dark:bg-[#101822] overflow-x-auto"
          >
            {(['all', 'raw', 'ipp', 'lpr', 'smb'] as const).map((proto) => (
              <button
                key={proto}
                type="button"
                onClick={() => setProtocolFilter(proto)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  protocolFilter === proto
                    ? 'bg-white dark:bg-[#2A475E] text-[#171A21] dark:text-white shadow-sm'
                    : 'text-[#4F6070] dark:text-[#B8C7D4] hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {proto === 'all' ? t.all : proto.toUpperCase()}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <span className="text-xs text-[#5B6E7F] dark:text-[#8F98A0] tabular-nums whitespace-nowrap">
            {t.inScript}: <strong className="text-[#171A21] dark:text-white">{activeCount}</strong> {t.of} {printers.length}
          </span>
          <button
            type="button"
            onClick={() => setShowDiscovery((v) => !v)}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg border border-[#C5D2DF] dark:border-[#3A5A75] text-[#171A21] dark:text-[#66C0F4] hover:bg-[#F4F7FA] dark:hover:bg-[#2A475E] transition-colors whitespace-nowrap shrink-0"
          >
            <Radar className="w-4 h-4" />
            {t.discoverBtn}
          </button>
          <button
            type="button"
            onClick={openNew}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg steam-btn-primary cursor-pointer transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            {t.addPrinter}
          </button>
        </div>
      </div>

      {/* Network Printer Discovery + Windows Update Driver Auto-Install Panel */}
      {showDiscovery && (
        <section className="rounded-xl bg-white dark:bg-[#2A475E]/65 border border-[#1A9FFF]/60 dark:border-[#66C0F4]/60 overflow-hidden">
          <div className="px-6 py-4 border-b border-[#C5D2DF] dark:border-[#3A5A75]/60 flex items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold text-[#171A21] dark:text-white flex items-center gap-2">
                <Radar className="w-4 h-4 text-[#1A75B8] dark:text-[#66C0F4]" />
                {t.discoveryTitle}
              </h2>
              <p className="mt-0.5 text-xs text-[#5B6E7F] dark:text-[#B8C7D4]">
                {t.discoveryHint}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowDiscovery(false)}
              aria-label={t.closeMenu}
              className="p-1.5 text-slate-400 hover:text-[#171A21] dark:hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="p-6 space-y-5">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <div>
                <label className="block text-xs font-medium text-[#354656] dark:text-[#C7D5E0] mb-1.5">
                  {t.scanSubnet}
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={scanPrefix}
                    onChange={(e) => setScanPrefix(e.target.value)}
                    placeholder="192.168.10"
                    className="flex-1 px-3.5 py-2 text-sm font-mono tabular-nums rounded-lg bg-[#F4F7FA] dark:bg-[#101822] border border-[#B4C4D4] dark:border-[#3A5A75] text-[#171A21] dark:text-white focus:outline-none focus:border-[#66C0F4]"
                  />
                  <span className="text-xs font-mono text-[#5B6E7F] dark:text-[#8F98A0] shrink-0">
                    .1 – .254
                  </span>
                </div>
              </div>

              <div>
                <span className="block text-xs font-medium text-[#354656] dark:text-[#C7D5E0] mb-1.5">
                  {t.scanPorts}
                </span>
                <div className="flex flex-wrap gap-3 pt-1.5">
                  {[
                    { port: 9100, label: '9100 (Raw)' },
                    { port: 631, label: '631 (IPP)' },
                    { port: 515, label: '515 (LPR)' },
                  ].map((item) => (
                    <label
                      key={item.port}
                      className="inline-flex items-center gap-1.5 text-xs font-mono text-[#354656] dark:text-[#C7D5E0] cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={scanPorts.includes(item.port)}
                        onChange={() => toggleScanPort(item.port)}
                        className="w-4 h-4 rounded border-[#B4C4D4] text-[#1A9FFF]"
                      />
                      {item.label}
                    </label>
                  ))}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap gap-x-6 gap-y-2.5">
              <label className="inline-flex items-center gap-2 text-xs font-medium text-[#354656] dark:text-[#C7D5E0] cursor-pointer">
                <input
                  type="checkbox"
                  checked={wuDrivers}
                  onChange={(e) => setWuDrivers(e.target.checked)}
                  className="w-4 h-4 rounded border-[#B4C4D4] text-[#1A9FFF]"
                />
                {t.wuDriversCheck}
              </label>
              <label className="inline-flex items-center gap-2 text-xs font-medium text-[#354656] dark:text-[#C7D5E0] cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeWsd}
                  onChange={(e) => setIncludeWsd(e.target.checked)}
                  className="w-4 h-4 rounded border-[#B4C4D4] text-[#1A9FFF]"
                />
                {t.wsdCheck}
              </label>
              <label className="inline-flex items-center gap-2 text-xs font-medium text-[#354656] dark:text-[#C7D5E0] cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoInstall}
                  onChange={(e) => setAutoInstall(e.target.checked)}
                  className="w-4 h-4 rounded border-[#B4C4D4] text-[#1A9FFF]"
                />
                {t.autoInstallCheck}
              </label>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={handleDownloadDiscovery}
                className="steam-btn-green inline-flex items-center gap-2 px-4 py-2 text-xs font-bold rounded-lg cursor-pointer transition-all whitespace-nowrap shrink-0"
              >
                <Download className="w-3.5 h-3.5" />
                {t.downloadDiscoveryBtn}
              </button>
              <button
                type="button"
                onClick={handleCopyScanCommand}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-[#B4C4D4] dark:border-[#3A5A75] text-[#354656] dark:text-[#C7D5E0] hover:bg-[#F4F7FA] dark:hover:bg-[#171A21]/60 transition-colors whitespace-nowrap shrink-0"
              >
                {copiedCmd ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-500" />
                    {t.cmdCopied}
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    {t.copyScanCmd}
                  </>
                )}
              </button>
            </div>

            <div className="pt-4 border-t border-[#C5D2DF] dark:border-[#3A5A75]/50 space-y-3">
              <label className="block text-xs font-semibold text-[#171A21] dark:text-white">
                {t.importDiscoveredLabel}
              </label>
              <textarea
                rows={3}
                value={pasteInput}
                onChange={(e) => setPasteInput(e.target.value)}
                placeholder={'192.168.10.201;9100;raw;HP_LaserJet_M404\n192.168.10.205;631;ipp;Canon_Office'}
                className="w-full px-3.5 py-2.5 text-xs font-mono rounded-lg bg-[#F4F7FA] dark:bg-[#101822] border border-[#B4C4D4] dark:border-[#3A5A75] text-[#171A21] dark:text-white focus:outline-none focus:border-[#66C0F4]"
              />
              {parsedFound.length > 0 && (
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="text-xs text-[#354656] dark:text-[#C7D5E0]">
                    {t.detectedDevices}: <strong className="font-mono">{parsedFound.length}</strong>{' '}
                    ({parsedFound.map((p) => `${p.name} · ${p.ip}`).join(', ')})
                  </div>
                  <button
                    type="button"
                    onClick={handleImportDiscovered}
                    className="steam-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    {t.addToList}
                  </button>
                </div>
              )}
            </div>
          </div>
        </section>
      )}

      {/* Inline add/edit form */}
      {showForm && (
        <form
          onSubmit={handleSave}
          className="rounded-xl bg-white dark:bg-[#2A475E]/65 border border-[#1A9FFF]/70 dark:border-[#66C0F4]/60 p-6 space-y-5"
        >
          <div className="flex items-center justify-between gap-4 pb-4 border-b border-[#C5D2DF] dark:border-[#3A5A75]/70">
            <h2 className="text-base font-semibold text-[#171A21] dark:text-white">
              {editingId ? t.editPrinter : t.newPrinter}
            </h2>
            <button
              type="button"
              onClick={() => setShowForm(false)}
              aria-label={t.closeMenu}
              className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {formError && (
            <div className="flex items-center gap-2 px-3.5 py-2.5 text-xs font-medium rounded-lg bg-red-50 dark:bg-red-950/40 text-red-800 dark:text-red-300 border border-red-200 dark:border-red-900/60">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              {formError}
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div>
              <label className="block text-xs font-medium text-[#354656] dark:text-[#C7D5E0] mb-1.5">
                {t.printerName}
              </label>
              <input
                type="text"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="HP LaserJet M404"
                className="w-full px-3.5 py-2.5 text-sm rounded-lg bg-[#F4F7FA] dark:bg-[#101822] border border-[#B4C4D4] dark:border-[#3A5A75] text-[#171A21] dark:text-white focus:outline-none focus:border-[#66C0F4]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#354656] dark:text-[#C7D5E0] mb-1.5">
                {t.locationOptional}
              </label>
              <input
                type="text"
                value={form.location}
                onChange={(e) => setForm({ ...form, location: e.target.value })}
                placeholder={lang === 'uk' ? 'Кабінет 204, 2 поверх' : 'Room 204, 2nd floor'}
                className="w-full px-3.5 py-2.5 text-sm rounded-lg bg-[#F4F7FA] dark:bg-[#101822] border border-[#B4C4D4] dark:border-[#3A5A75] text-[#171A21] dark:text-white focus:outline-none focus:border-[#66C0F4]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-[1.4fr_1fr_110px] gap-5">
            <div>
              <label className="block text-xs font-medium text-[#354656] dark:text-[#C7D5E0] mb-1.5">
                {form.protocol === 'smb' ? t.smbPath : t.ipOrHost}
              </label>
              <input
                type="text"
                value={form.host}
                onChange={(e) => setForm({ ...form, host: e.target.value })}
                placeholder={form.protocol === 'smb' ? '\\\\print-srv\\HP_Office' : '192.168.10.201'}
                className="w-full px-3.5 py-2.5 text-sm font-mono tabular-nums rounded-lg bg-[#F4F7FA] dark:bg-[#101822] border border-[#B4C4D4] dark:border-[#3A5A75] text-[#171A21] dark:text-white focus:outline-none focus:border-[#66C0F4]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#354656] dark:text-[#C7D5E0] mb-1.5">
                {t.protocol}
              </label>
              <select
                value={form.protocol}
                onChange={(e) => handleProtocolChange(e.target.value as PrinterProtocol)}
                className="w-full px-3.5 py-2.5 text-sm rounded-lg bg-[#F4F7FA] dark:bg-[#101822] border border-[#B4C4D4] dark:border-[#3A5A75] text-[#171A21] dark:text-white focus:outline-none focus:border-[#66C0F4]"
              >
                {(Object.keys(PROTOCOL_DEFAULTS) as PrinterProtocol[]).map((key) => (
                  <option key={key} value={key}>
                    {PROTOCOL_DEFAULTS[key].label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#354656] dark:text-[#C7D5E0] mb-1.5">
                {t.port}
              </label>
              <input
                type="number"
                min={1}
                max={65535}
                value={form.port}
                onChange={(e) => setForm({ ...form, port: Number(e.target.value) || 0 })}
                className="w-full px-3 py-2.5 text-sm font-mono tabular-nums rounded-lg bg-[#F4F7FA] dark:bg-[#101822] border border-[#B4C4D4] dark:border-[#3A5A75] text-[#171A21] dark:text-white focus:outline-none focus:border-[#66C0F4]"
              />
            </div>
          </div>

          <p className="text-xs text-[#5B6E7F] dark:text-[#8F98A0]">
            {PROTOCOL_DEFAULTS[form.protocol].description}
          </p>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {form.protocol !== 'smb' && (
              <div>
                <label className="block text-xs font-medium text-[#354656] dark:text-[#C7D5E0] mb-1.5">
                  {t.driverLabel}
                </label>
                <input
                  type="text"
                  value={form.driver}
                  onChange={(e) => setForm({ ...form, driver: e.target.value })}
                  list="driver-options"
                  placeholder={driverOptions[0]}
                  className="w-full px-3.5 py-2.5 text-sm font-mono rounded-lg bg-[#F4F7FA] dark:bg-[#101822] border border-[#B4C4D4] dark:border-[#3A5A75] text-[#171A21] dark:text-white focus:outline-none focus:border-[#66C0F4]"
                />
                <datalist id="driver-options">
                  {driverOptions.map((d) => (
                    <option key={d} value={d} />
                  ))}
                </datalist>
              </div>
            )}

            {form.protocol !== 'raw' && (
              <div>
                <label className="block text-xs font-medium text-[#354656] dark:text-[#C7D5E0] mb-1.5">
                  {form.protocol === 'smb' ? t.shareLabel : t.queueLabel}
                </label>
                <input
                  type="text"
                  value={form.queueName}
                  onChange={(e) => setForm({ ...form, queueName: e.target.value })}
                  placeholder={PROTOCOL_DEFAULTS[form.protocol].defaultQueue || 'lp'}
                  className="w-full px-3.5 py-2.5 text-sm font-mono rounded-lg bg-[#F4F7FA] dark:bg-[#101822] border border-[#B4C4D4] dark:border-[#3A5A75] text-[#171A21] dark:text-white focus:outline-none focus:border-[#66C0F4]"
                />
              </div>
            )}
          </div>

          <div className="flex flex-wrap gap-x-6 gap-y-3 pt-2">
            <label className="inline-flex items-center gap-2 text-xs font-medium text-[#354656] dark:text-[#C7D5E0] cursor-pointer">
              <input
                type="checkbox"
                checked={form.autoDriverWindowsUpdate !== false}
                onChange={(e) =>
                  setForm({ ...form, autoDriverWindowsUpdate: e.target.checked })
                }
                className="w-4 h-4 rounded border-[#B4C4D4] text-[#1A9FFF] focus:ring-[#1A9FFF]"
              />
              {t.wuDriversCheck}
            </label>
            <label className="inline-flex items-center gap-2 text-xs font-medium text-[#354656] dark:text-[#C7D5E0] cursor-pointer">
              <input
                type="checkbox"
                checked={form.isDefault}
                onChange={(e) => setForm({ ...form, isDefault: e.target.checked })}
                className="w-4 h-4 rounded border-[#B4C4D4] text-[#1A9FFF] focus:ring-[#1A9FFF]"
              />
              {t.setDefault}
            </label>
            <label className="inline-flex items-center gap-2 text-xs font-medium text-[#354656] dark:text-[#C7D5E0] cursor-pointer">
              <input
                type="checkbox"
                checked={form.checkReachability}
                onChange={(e) => setForm({ ...form, checkReachability: e.target.checked })}
                className="w-4 h-4 rounded border-[#B4C4D4] text-[#1A9FFF] focus:ring-[#1A9FFF]"
              />
              {t.checkPort}
            </label>
            <label className="inline-flex items-center gap-2 text-xs font-medium text-[#354656] dark:text-[#C7D5E0] cursor-pointer">
              <input
                type="checkbox"
                checked={form.testPage}
                onChange={(e) => setForm({ ...form, testPage: e.target.checked })}
                className="w-4 h-4 rounded border-[#B4C4D4] text-[#1A9FFF] focus:ring-[#1A9FFF]"
              />
              {t.testPage}
            </label>
          </div>

          <div className="flex items-center justify-end gap-3 pt-4 border-t border-[#C5D2DF] dark:border-[#3A5A75]/70">
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="px-4 py-2 text-xs font-medium rounded-lg border border-[#B4C4D4] dark:border-[#3A5A75] text-[#354656] dark:text-[#C7D5E0] hover:bg-[#F4F7FA] dark:hover:bg-slate-800 transition-colors"
            >
              {t.cancel}
            </button>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg steam-btn-primary cursor-pointer transition-colors"
            >
              <Check className="w-3.5 h-3.5" />
              {editingId ? t.saveChanges : t.addToList}
            </button>
          </div>
        </form>
      )}

      {/* Printers Table */}
      <section className="rounded-xl bg-white dark:bg-[#2A475E]/65 border border-[#C5D2DF] dark:border-[#3A5A75]/70 overflow-hidden">
        {filtered.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <Printer className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto mb-3" />
            <h3 className="text-sm font-semibold text-[#171A21] dark:text-white">
              {printers.length === 0 ? t.emptyPrinters : t.notFoundPrinters}
            </h3>
            <p className="mt-1 text-xs text-[#5B6E7F] dark:text-[#8F98A0]">
              {printers.length === 0 ? t.emptyPrintersHint : t.notFoundPrintersHint}
            </p>
            {printers.length === 0 && (
              <div className="mt-4 flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={() => setShowDiscovery(true)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg border border-[#B4C4D4] dark:border-[#3A5A75] text-[#171A21] dark:text-[#66C0F4]"
                >
                  <Radar className="w-3.5 h-3.5" />
                  {t.discoverBtn}
                </button>
                <button
                  type="button"
                  onClick={openNew}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg steam-btn-primary cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  {t.addFirstPrinter}
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className="overflow-auto resize-y min-h-[180px] max-h-[80vh]">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#C5D2DF] dark:border-[#3A5A75]/70 bg-[#F4F7FA] dark:bg-[#171A21]/65 text-xs font-medium text-[#5B6E7F] dark:text-[#8F98A0]">
                  <th className="py-3 pl-5 pr-3 w-10">{t.colEnabled}</th>
                  <th className="py-3 px-3">{t.colPrinter}</th>
                  <th className="py-3 px-3">{t.colAddress}</th>
                  <th className="py-3 px-3">{t.colProtoDriver}</th>
                  <th className="py-3 pl-3 pr-5 text-right">{t.colActions}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#D8E2EC] dark:divide-[#3A5A75]/50">
                {filtered.map((printer) => {
                  const warning = checkPrinterSubnetWarning(printer, network);
                  return (
                    <tr
                      key={printer.id}
                      className={`transition-colors hover:bg-[#F4F7FA] dark:hover:bg-[#171A21]/40 ${
                        printer.enabled ? '' : 'opacity-60'
                      }`}
                    >
                      <td className="py-3.5 pl-5 pr-3 align-top">
                        <input
                          type="checkbox"
                          checked={printer.enabled}
                          onChange={() => toggleEnabled(printer.id)}
                          aria-label={
                            lang === 'en'
                              ? `Include printer ${printer.name} in script`
                              : `Включити принтер ${printer.name} у скрипт`
                          }
                          className="mt-0.5 w-4 h-4 rounded border-[#B4C4D4] dark:border-slate-600 text-[#1A9FFF] focus:ring-[#1A9FFF]"
                        />
                      </td>
                      <td className="py-3.5 px-3 align-top">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-semibold text-[#171A21] dark:text-white">
                            {printer.name}
                          </span>
                          {printer.isDefault && (
                            <span className="text-xs font-medium text-[#1A75B8] dark:text-[#66C0F4] whitespace-nowrap">
                              · {t.defaultTag}
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 text-xs text-[#5B6E7F] dark:text-[#8F98A0]">
                          {[
                            printer.location || t.noLocation,
                            printer.autoDriverWindowsUpdate !== false ? 'Windows Update' : null,
                            printer.testPage ? (lang === 'en' ? 'test page' : 'тестова сторінка') : null,
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </div>
                        {warning && (
                          <div className="mt-1.5 inline-flex items-center gap-1.5 text-xs text-amber-700 dark:text-amber-400">
                            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                            <span>{warning}</span>
                          </div>
                        )}
                      </td>
                      <td className="py-3.5 px-3 align-top">
                        <div className="text-sm font-mono tabular-nums text-[#171A21] dark:text-white">
                          {printer.host}
                        </div>
                        <div className="mt-0.5 text-xs font-mono tabular-nums text-[#5B6E7F] dark:text-[#8F98A0]">
                          {t.portWord} {printer.port}
                          {printer.queueName ? ` · /${printer.queueName}` : ''}
                        </div>
                      </td>
                      <td className="py-3.5 px-3 align-top">
                        <div className="text-xs font-medium text-[#171A21] dark:text-white">
                          {PROTOCOL_DEFAULTS[printer.protocol].shortLabel}
                        </div>
                        <div className="mt-0.5 text-xs text-[#5B6E7F] dark:text-[#8F98A0] max-w-[260px] truncate">
                          {printer.driver}
                        </div>
                      </td>
                      <td className="py-3.5 pl-3 pr-5 align-top">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => setDefaultPrinter(printer.id)}
                            title={
                              printer.isDefault
                                ? lang === 'en'
                                  ? 'Default printer'
                                  : 'Принтер за замовчуванням'
                                : lang === 'en'
                                  ? 'Set as default printer'
                                  : 'Зробити принтером за замовчуванням'
                            }
                            aria-label={
                              lang === 'en'
                                ? `Set ${printer.name} as default`
                                : `Зробити ${printer.name} за замовчуванням`
                            }
                            className={`p-2 rounded-lg transition-colors ${
                              printer.isDefault
                                ? 'text-[#1A75B8] dark:text-[#66C0F4]'
                                : 'text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'
                            }`}
                          >
                            <Star
                              className="w-4 h-4"
                              fill={printer.isDefault ? 'currentColor' : 'none'}
                            />
                          </button>
                          <button
                            type="button"
                            onClick={() => openEdit(printer)}
                            title={lang === 'en' ? 'Edit' : 'Редагувати'}
                            aria-label={
                              lang === 'en' ? `Edit ${printer.name}` : `Редагувати ${printer.name}`
                            }
                            className="p-2 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 transition-colors"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => removePrinter(printer.id)}
                            title={lang === 'en' ? 'Delete' : 'Видалити'}
                            aria-label={
                              lang === 'en' ? `Delete ${printer.name}` : `Видалити ${printer.name}`
                            }
                            className="p-2 rounded-lg text-slate-400 hover:text-red-600 dark:hover:text-red-400 transition-colors"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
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
  );
}
