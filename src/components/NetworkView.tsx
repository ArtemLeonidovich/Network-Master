import { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Plus, Radar, Trash2 } from 'lucide-react';
import { Lang, UI_TEXT } from '../i18n';
import { HostEntry, NetworkConfig, NetworkPrinter, TargetOS, ValidationIssue } from '../types';
import {
  COMMON_CIDR_OPTIONS,
  DNS_PRESETS,
  calculateSubnet,
  detectLocalNetworkPrefix,
  isValidIPv4,
} from '../utils/network';
import { LanDevice } from '../utils/networkTools';
import { NetworkDeviceMap } from './NetworkDeviceMap';

interface NetworkViewProps {
  lang: Lang;
  config: NetworkConfig;
  printers: NetworkPrinter[];
  lanDevices: LanDevice[];
  targetOS: TargetOS;
  issues: ValidationIssue[];
  onChange: (next: NetworkConfig) => void;
  onOpenDevices: () => void;
  onBrowseShares: (ip: string) => void;
  onCopyIp: (ip: string) => void;
  onAddPrinter: (printer: NetworkPrinter) => void;
  deviceNames?: Record<string, string>;
  favoriteDevices?: string[];
  onRenameDevice?: (key: string, nextName: string) => void;
  onToggleFavorite?: (key: string) => void;
  mapZoom?: number;
  onMapZoomChange?: (z: number) => void;
  mapSort?: string;
  onMapSortChange?: (s: string) => void;
  hideLocalIdentity?: boolean;
  vpnRouteEnabled?: boolean;
}

const DNS_LABELS_EN: Record<string, string> = {
  cloudflare: 'Cloudflare',
  google: 'Google',
  quad9: 'Quad9 (security)',
  clear: 'Clear',
};

export function NetworkView({
  lang,
  config,
  printers,
  lanDevices,
  targetOS,
  issues,
  onChange,
  onOpenDevices,
  onBrowseShares,
  onCopyIp,
  onAddPrinter,
  deviceNames = {},
  favoriteDevices = [],
  onRenameDevice,
  onToggleFavorite,
  mapZoom,
  onMapZoomChange,
  mapSort,
  onMapSortChange,
  hideLocalIdentity = false,
  vpnRouteEnabled = false,
}: NetworkViewProps) {
  const t = UI_TEXT[lang];
  const [detecting, setDetecting] = useState(false);
  const [detectStatus, setDetectStatus] = useState<{ kind: 'success' | 'info'; text: string } | null>(null);
  const subnet = useMemo(
    () => (config.ipMode === 'static' ? calculateSubnet(config.ipAddress, config.subnetMask) : null),
    [config.ipMode, config.ipAddress, config.subnetMask]
  );

  const handleAutoDetect = async () => {
    setDetecting(true);
    setDetectStatus(null);
    try {
      const detected = await detectLocalNetworkPrefix();
      if (detected) {
        onChange({
          ...config,
          ipMode: 'static',
          ipAddress: detected.ip,
          subnetMask: detected.subnetMask,
          gateway: detected.gatewayGuess,
          options: {
            ...config.options,
            autoDetectNetwork: true,
            configurePrinterPermissions: true,
          },
        });
        setDetectStatus({
          kind: 'success',
          text: t.autoDetectFound(detected.ip, detected.gatewayGuess),
        });
      } else {
        onChange({
          ...config,
          options: {
            ...config.options,
            autoDetectNetwork: true,
            configurePrinterPermissions: true,
          },
        });
        setDetectStatus({
          kind: 'info',
          text: t.autoDetectBrowserNote,
        });
      }
    } finally {
      setDetecting(false);
    }
  };

  const issueFor = (field: string) => issues.find((i) => i.field === field);

  const update = <K extends keyof NetworkConfig>(key: K, value: NetworkConfig[K]) => {
    onChange({ ...config, [key]: value });
  };

  const updateOption = <K extends keyof NetworkConfig['options']>(
    key: K,
    value: NetworkConfig['options'][K]
  ) => {
    onChange({ ...config, options: { ...config.options, [key]: value } });
  };

  const addHost = () => {
    const entry: HostEntry = {
      id: `h-${Date.now()}`,
      ip: config.ipMode === 'static' && subnet ? subnet.firstUsable : '',
      hostname: '',
      comment: '',
    };
    update('hosts', [...config.hosts, entry]);
  };

  const updateHost = (id: string, patch: Partial<HostEntry>) => {
    update(
      'hosts',
      config.hosts.map((h) => (h.id === id ? { ...h, ...patch } : h))
    );
  };

  const removeHost = (id: string) => {
    update(
      'hosts',
      config.hosts.filter((h) => h.id !== id)
    );
  };

  const adapterSuggestions =
    targetOS === 'windows'
      ? ['Ethernet', 'Wi-Fi', 'Ethernet 2', lang === 'uk' ? 'Локальна мережа' : 'Local Area Connection']
      : targetOS === 'linux'
        ? ['eth0', 'enp3s0', 'ens33', 'wlan0']
        : ['Ethernet', 'Wi-Fi', 'USB 10/100/1000 LAN'];

  const optionsList = [
    {
      key: 'autoDetectNetwork' as const,
      title: lang === 'uk' ? 'Автовиявлення доступної локальної мережі при запуску' : 'Auto-detect active local network on launch',
      desc: lang === 'uk' ? 'Автоматично знаходить активний адаптер, поточну IP-адресу, підмережу, шлюз і DNS.' : 'Automatically detects the active adapter, current IPv4, subnet, gateway, and DNS.',
      os: ['windows', 'linux', 'macos'],
    },
    {
      key: 'configurePrinterPermissions' as const,
      title: lang === 'uk' ? 'Автоматично налаштувати всі дозволи для підключення принтера' : 'Auto-configure all permissions for network printers',
      desc: lang === 'uk' ? 'Приватний профіль, служби Spooler/FDResPub/SSDP/Lanman, порти 9100/631/515/445/3702/5353, Point and Print та RpcAuthnLevelPrivacyEnabled.' : 'Private profile, Spooler/FDResPub/SSDP/Lanman services, ports 9100/631/515/445/3702/5353, Point and Print, and RpcAuthnLevelPrivacyEnabled.',
      os: ['windows', 'linux'],
    },
    {
      key: 'backupBeforeApply' as const,
      title: lang === 'uk' ? 'Створити резервну копію поточних налаштувань' : 'Backup current network settings before applying',
      desc: lang === 'uk' ? 'Збереже поточний стан інтерфейсів та список принтерів на робочий стіл.' : 'Exports current interface state and printer list to the Desktop.',
      os: ['windows'],
    },
    {
      key: 'setPrivateProfile' as const,
      title: lang === 'uk' ? 'Перевести профіль мережі у «Приватний»' : 'Switch network profile to Private',
      desc: lang === 'uk' ? 'Дозволяє знаходити інші комп’ютери та принтери в офісі чи вдома.' : 'Allows discovering other PCs and printers on your office or home LAN.',
      os: ['windows'],
    },
    {
      key: 'enableDiscoveryFirewall' as const,
      title: lang === 'uk' ? 'Відкрити правила брандмауера для виявлення та друку' : 'Enable firewall rules for discovery & printing',
      desc: lang === 'uk' ? 'Активує групи правил «File and Printer Sharing» та «Network Discovery».' : 'Enables "File and Printer Sharing" and "Network Discovery" firewall groups.',
      os: ['windows'],
    },
    {
      key: 'restartSpooler' as const,
      title: lang === 'uk' ? 'Перезапустити службу диспетчера друку (Spooler)' : 'Restart Print Spooler service',
      desc: lang === 'uk' ? 'Усуває завислі черги перед підключенням нових принтерів.' : 'Clears stalled print queues before adding new printers.',
      os: ['windows'],
    },
    {
      key: 'flushDns' as const,
      title: lang === 'uk' ? 'Очистити кеш DNS після застосування' : 'Flush DNS cache after applying',
      desc: lang === 'uk' ? 'Видаляє застарілі записи про IP-адреси серверів і принтерів.' : 'Removes stale IP mappings for servers and printers.',
      os: ['windows', 'linux', 'macos'],
    },
    {
      key: 'verifyConnectivity' as const,
      title: lang === 'uk' ? 'Перевірити доступність шлюзу та DNS (ping)' : 'Verify gateway and DNS connectivity (ping)',
      desc: lang === 'uk' ? 'Покаже результат перевірки зв’язку одразу після завершення.' : 'Runs quick ping checks right after configuration finishes.',
      os: ['windows', 'linux', 'macos'],
    },
    {
      key: 'resetWinsock' as const,
      title: lang === 'uk' ? 'Скинути стек Winsock (потрібне перезавантаження)' : 'Reset Winsock stack (reboot required)',
      desc: lang === 'uk' ? 'Рекомендовано лише при системних збоях мережевих підключень.' : 'Recommended only when troubleshooting broken network stacks.',
      os: ['windows'],
    },
  ];

  return (
    <div className="space-y-8">
      <NetworkDeviceMap
        lang={lang}
        network={config}
        printers={printers}
        devices={lanDevices}
        onOpenDevices={onOpenDevices}
        onBrowseShares={onBrowseShares}
        onCopyIp={onCopyIp}
        onAddPrinter={onAddPrinter}
        deviceNames={deviceNames}
        favoriteDevices={favoriteDevices}
        onRenameDevice={onRenameDevice}
        onToggleFavorite={onToggleFavorite}
        zoom={mapZoom}
        onZoomChange={onMapZoomChange}
        sortMode={mapSort}
        onSortModeChange={onMapSortChange}
        hideLocalIdentity={hideLocalIdentity}
        vpnRouteEnabled={vpnRouteEnabled}
      />

      <section className="rounded-xl bg-white dark:bg-[#2A475E]/65 border border-[#C5D2DF] dark:border-[#3A5A75]/70">
        <div className="px-6 py-5 border-b border-[#C5D2DF] dark:border-[#3A5A75]/70 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-[#171A21] dark:text-white">
              {t.ipv4Params}
            </h2>
            <p className="mt-0.5 text-xs text-[#5B6E7F] dark:text-[#8F98A0]">{t.ipv4Hint}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <div className="flex flex-col gap-1 shrink-0">
              <button
                type="button"
                onClick={() => void handleAutoDetect()}
                disabled={detecting}
                title={
                  lang === 'uk'
                    ? 'Автоматично визначити активну підключену мережу та увімкнути дозволи для принтерів'
                    : 'Automatically detect the active connected network and enable printer permissions'
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-[#1A9FFF]/60 text-[#1A75B8] dark:text-[#66C0F4] hover:bg-[#E1F1FC] dark:hover:bg-[#171A21]/60 transition-colors disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Radar className={`w-3.5 h-3.5 ${detecting ? 'animate-pulse' : ''}`} />
                {detecting ? t.autoDetecting : t.autoDetectBtn}
              </button>
              {detecting && (
                <div className="h-1.5 w-full rounded-full bg-[#DCE5EE] dark:bg-[#101822] overflow-hidden">
                  <div className="h-full w-2/3 rounded-full bg-[#1A9FFF] dark:bg-[#66C0F4] animate-pulse" />
                </div>
              )}
            </div>

            <div
              role="group"
              aria-label="IP mode"
              className="inline-flex p-1 rounded-lg bg-[#DCE5EE] dark:bg-[#101822] shrink-0"
            >
              <button
                type="button"
                onClick={() => update('ipMode', 'static')}
                title={lang === 'uk' ? 'Задати фіксовану IPv4-адресу вручну' : 'Set a static IPv4 address manually'}
                className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  config.ipMode === 'static'
                    ? 'bg-white dark:bg-[#2A475E] text-[#171A21] dark:text-white shadow-sm'
                    : 'text-[#4F6070] dark:text-[#B8C7D4] hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {t.staticIp}
              </button>
              <button
                type="button"
                onClick={() => update('ipMode', 'dhcp')}
                title={lang === 'uk' ? 'Отримувати IP-адресу автоматично від роутера' : 'Obtain IP address automatically via DHCP'}
                className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  config.ipMode === 'dhcp'
                    ? 'bg-white dark:bg-[#2A475E] text-[#171A21] dark:text-white shadow-sm'
                    : 'text-[#4F6070] dark:text-[#B8C7D4] hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {t.dhcpAuto}
              </button>
            </div>
          </div>
        </div>

        <div className="p-6 space-y-6">
          {detectStatus && (
            <div
              className={`flex items-start gap-2.5 p-3.5 rounded-lg text-xs leading-relaxed border ${
                detectStatus.kind === 'success'
                  ? 'bg-[#E8F4E2] dark:bg-[#171A21]/70 border-[#B5D2A7] dark:border-[#5C7E10] text-[#171A21] dark:text-[#C7D5E0]'
                  : 'bg-[#F4F7FA] dark:bg-[#171A21]/70 border-[#C5D2DF] dark:border-[#3A5A75] text-[#4F6070] dark:text-[#C7D5E0]'
              }`}
            >
              {detectStatus.kind === 'success' ? (
                <CheckCircle2 className="w-4 h-4 text-[#4C6B22] dark:text-[#A4D007] shrink-0 mt-0.5" />
              ) : (
                <Radar className="w-4 h-4 text-[#1A75B8] dark:text-[#66C0F4] shrink-0 mt-0.5" />
              )}
              <span>{detectStatus.text}</span>
            </div>
          )}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div>
              <label htmlFor="adapter-name" className="block text-xs font-medium text-[#354656] dark:text-[#C7D5E0] mb-1.5">
                {t.adapterName}
              </label>
              <input
                id="adapter-name"
                type="text"
                value={config.adapterName}
                onChange={(e) => update('adapterName', e.target.value)}
                list="adapter-suggestions"
                placeholder={targetOS === 'linux' ? 'eth0' : 'Ethernet'}
                className={`w-full px-3.5 py-2.5 text-sm font-mono rounded-lg bg-[#F4F7FA] dark:bg-[#101822] border transition-colors text-[#171A21] dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600/30 ${
                  issueFor('adapterName')?.severity === 'error'
                    ? 'border-red-500'
                    : 'border-[#B4C4D4] dark:border-[#3A5A75] focus:border-[#66C0F4]'
                }`}
              />
              <datalist id="adapter-suggestions">
                {adapterSuggestions.map((name) => (
                  <option key={name} value={name} />
                ))}
              </datalist>
              {issueFor('adapterName') ? (
                <p className="mt-1.5 text-xs text-red-700 dark:text-red-400 flex items-center gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  {issueFor('adapterName')?.message}
                </p>
              ) : (
                <p className="mt-1.5 text-xs text-[#5B6E7F] dark:text-[#8F98A0]">
                  {t.typicalValues}: {adapterSuggestions.slice(0, 3).join(' · ')}
                </p>
              )}
            </div>

            <div>
              <label htmlFor="workgroup" className="block text-xs font-medium text-[#354656] dark:text-[#C7D5E0] mb-1.5">
                {t.workgroup}
              </label>
              <input
                id="workgroup"
                type="text"
                value={config.workgroup}
                onChange={(e) => update('workgroup', e.target.value)}
                placeholder="WORKGROUP"
                className="w-full px-3.5 py-2.5 text-sm font-mono rounded-lg bg-[#F4F7FA] dark:bg-[#101822] border border-[#B4C4D4] dark:border-[#3A5A75] text-[#171A21] dark:text-white focus:outline-none focus:border-[#66C0F4] focus:ring-2 focus:ring-blue-600/30"
              />
              <p className="mt-1.5 text-xs text-[#5B6E7F] dark:text-[#8F98A0]">{t.workgroupHint}</p>
            </div>
          </div>

          {config.ipMode === 'static' && (
            <>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                <div>
                  <label htmlFor="ip-address" className="block text-xs font-medium text-[#354656] dark:text-[#C7D5E0] mb-1.5">
                    {t.ipAddress}
                  </label>
                  <input
                    id="ip-address"
                    type="text"
                    value={config.ipAddress}
                    onChange={(e) => update('ipAddress', e.target.value)}
                    placeholder="0.0.0.0"
                    className={`w-full px-3.5 py-2.5 text-sm font-mono tabular-nums rounded-lg bg-[#F4F7FA] dark:bg-[#101822] border text-[#171A21] dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600/30 ${
                      issueFor('ipAddress')?.severity === 'error'
                        ? 'border-red-500'
                        : 'border-[#B4C4D4] dark:border-[#3A5A75] focus:border-[#66C0F4]'
                    }`}
                  />
                  {issueFor('ipAddress') && (
                    <p className="mt-1.5 text-xs text-red-700 dark:text-red-400 flex items-center gap-1.5">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                      {issueFor('ipAddress')?.message}
                    </p>
                  )}
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label htmlFor="subnet-mask" className="text-xs font-medium text-[#354656] dark:text-[#C7D5E0]">
                      {t.subnetMask}
                    </label>
                    <select
                      aria-label="CIDR"
                      value={COMMON_CIDR_OPTIONS.some((o) => o.mask === config.subnetMask) ? config.subnetMask : ''}
                      onChange={(e) => {
                        if (e.target.value) update('subnetMask', e.target.value);
                      }}
                      className="text-xs font-mono text-[#1A75B8] dark:text-[#66C0F4] bg-transparent focus:outline-none cursor-pointer"
                    >
                      <option value="">CIDR...</option>
                      {COMMON_CIDR_OPTIONS.map((o) => (
                        <option key={o.cidr} value={o.mask} className="text-slate-900 bg-white dark:text-white dark:bg-[#2A475E]">
                          /{o.cidr}
                        </option>
                      ))}
                    </select>
                  </div>
                  <input
                    id="subnet-mask"
                    type="text"
                    value={config.subnetMask}
                    onChange={(e) => update('subnetMask', e.target.value)}
                    placeholder="255.255.255.0"
                    className={`w-full px-3.5 py-2.5 text-sm font-mono tabular-nums rounded-lg bg-[#F4F7FA] dark:bg-[#101822] border text-[#171A21] dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600/30 ${
                      issueFor('subnetMask')?.severity === 'error'
                        ? 'border-red-500'
                        : 'border-[#B4C4D4] dark:border-[#3A5A75] focus:border-[#66C0F4]'
                    }`}
                  />
                  {issueFor('subnetMask') && (
                    <p className="mt-1.5 text-xs text-red-700 dark:text-red-400 flex items-center gap-1.5">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                      {issueFor('subnetMask')?.message}
                    </p>
                  )}
                </div>

                <div>
                  <label htmlFor="gateway" className="block text-xs font-medium text-[#354656] dark:text-[#C7D5E0] mb-1.5">
                    {t.gateway}
                  </label>
                  <input
                    id="gateway"
                    type="text"
                    value={config.gateway}
                    onChange={(e) => update('gateway', e.target.value)}
                    placeholder="0.0.0.0"
                    className={`w-full px-3.5 py-2.5 text-sm font-mono tabular-nums rounded-lg bg-[#F4F7FA] dark:bg-[#101822] border text-[#171A21] dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600/30 ${
                      issueFor('gateway')?.severity === 'error'
                        ? 'border-red-500'
                        : issueFor('gateway')?.severity === 'warning'
                          ? 'border-amber-500'
                          : 'border-[#B4C4D4] dark:border-[#3A5A75] focus:border-[#66C0F4]'
                    }`}
                  />
                  {issueFor('gateway') && (
                    <p className={`mt-1.5 text-xs flex items-center gap-1.5 ${issueFor('gateway')?.severity === 'error' ? 'text-red-700 dark:text-red-400' : 'text-amber-700 dark:text-amber-400'}`}>
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                      {issueFor('gateway')?.message}
                    </p>
                  )}
                </div>
              </div>

              {subnet && (
                <div className="pt-4 border-t border-slate-100 dark:border-[#3A5A75]/50 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-[#4F6070] dark:text-[#B8C7D4]">
                  <span className="inline-flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400 font-medium">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    {t.subnet} /{subnet.cidr}
                  </span>
                  <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">·</span>
                  <span>
                    {t.networkAddr}: <strong className="font-mono tabular-nums text-[#171A21] dark:text-white">{subnet.networkAddress}</strong>
                  </span>
                  <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">·</span>
                  <span>
                    {t.range}: <strong className="font-mono tabular-nums text-[#171A21] dark:text-white">{subnet.firstUsable} — {subnet.lastUsable}</strong>
                  </span>
                  <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">·</span>
                  <span>
                    {t.hosts}: <strong className="font-mono tabular-nums text-[#171A21] dark:text-white">{subnet.usableHosts.toLocaleString(lang === 'uk' ? 'uk-UA' : 'en-US')}</strong>
                  </span>
                </div>
              )}
            </>
          )}

          <div className="pt-5 border-t border-[#C5D2DF] dark:border-[#3A5A75]/70 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#171A21] dark:text-white">
                {t.dnsServers} {config.ipMode === 'dhcp' && t.dnsDhcpNote}
              </span>
              <div className="flex flex-wrap items-center gap-2">
                {DNS_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    title={
                      preset.primary
                        ? `${preset.primary}${preset.secondary ? ` / ${preset.secondary}` : ''}`
                        : lang === 'uk'
                          ? 'Очистити поля DNS'
                          : 'Clear DNS fields'
                    }
                    onClick={() => onChange({ ...config, dnsPrimary: preset.primary, dnsSecondary: preset.secondary })}
                    className="px-2.5 py-1 text-xs font-medium rounded-md border border-[#C5D2DF] dark:border-[#3A5A75] text-[#4F6070] dark:text-[#C7D5E0] hover:border-[#1A9FFF] hover:text-blue-700 dark:hover:text-blue-400 transition-colors whitespace-nowrap shrink-0"
                  >
                    {lang === 'en' ? DNS_LABELS_EN[preset.id] || preset.label : preset.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <div>
                <label htmlFor="dns-primary" className="block text-xs font-medium text-[#354656] dark:text-[#C7D5E0] mb-1.5">
                  {t.primaryDns}
                </label>
                <input
                  id="dns-primary"
                  type="text"
                  value={config.dnsPrimary}
                  onChange={(e) => update('dnsPrimary', e.target.value)}
                  placeholder="1.1.1.1"
                  className={`w-full px-3.5 py-2.5 text-sm font-mono tabular-nums rounded-lg bg-[#F4F7FA] dark:bg-[#101822] border text-[#171A21] dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600/30 ${
                    issueFor('dnsPrimary') ? 'border-red-500' : 'border-[#B4C4D4] dark:border-[#3A5A75] focus:border-[#66C0F4]'
                  }`}
                />
              </div>

              <div>
                <label htmlFor="dns-secondary" className="block text-xs font-medium text-[#354656] dark:text-[#C7D5E0] mb-1.5">
                  {t.secondaryDns}
                </label>
                <input
                  id="dns-secondary"
                  type="text"
                  value={config.dnsSecondary}
                  onChange={(e) => update('dnsSecondary', e.target.value)}
                  placeholder="8.8.8.8"
                  className={`w-full px-3.5 py-2.5 text-sm font-mono tabular-nums rounded-lg bg-[#F4F7FA] dark:bg-[#101822] border text-[#171A21] dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600/30 ${
                    issueFor('dnsSecondary') ? 'border-red-500' : 'border-[#B4C4D4] dark:border-[#3A5A75] focus:border-[#66C0F4]'
                  }`}
                />
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="rounded-xl bg-white dark:bg-[#2A475E]/65 border border-[#C5D2DF] dark:border-[#3A5A75]/70">
        <div className="px-6 py-5 border-b border-[#C5D2DF] dark:border-[#3A5A75]/70">
          <h2 className="text-base font-semibold text-[#171A21] dark:text-white">{t.autoActions}</h2>
          <p className="mt-0.5 text-xs text-[#5B6E7F] dark:text-[#8F98A0]">{t.autoActionsHint}</p>
        </div>
        <div className="divide-y divide-[#D8E2EC] dark:divide-[#3A5A75]/50">
          {optionsList
            .filter((item) => item.os.includes(targetOS))
            .map((item) => (
              <label key={item.key} className="flex items-start gap-4 px-6 py-4 cursor-pointer hover:bg-[#F4F7FA] dark:hover:bg-[#171A21]/40 transition-colors">
                <input
                  type="checkbox"
                  checked={
                    item.key === 'autoDetectNetwork' || item.key === 'configurePrinterPermissions'
                      ? config.options[item.key] !== false
                      : Boolean(config.options[item.key])
                  }
                  onChange={(e) => updateOption(item.key, e.target.checked)}
                  className="mt-0.5 w-4 h-4 rounded border-[#B4C4D4] dark:border-slate-600 text-[#1A9FFF] focus:ring-[#1A9FFF]"
                />
                <span className="min-w-0">
                  <span className="block text-sm font-medium text-[#171A21] dark:text-white">{item.title}</span>
                  <span className="block text-xs text-[#5B6E7F] dark:text-[#8F98A0] mt-0.5">{item.desc}</span>
                </span>
              </label>
            ))}
        </div>

        {targetOS === 'windows' && (
          <div className="px-6 py-5 border-t border-[#C5D2DF] dark:border-[#3A5A75]/70 space-y-4">
            <label className="flex items-start gap-4 cursor-pointer">
              <input
                type="checkbox"
                checked={config.options.enableWifi}
                onChange={(e) => updateOption('enableWifi', e.target.checked)}
                className="mt-0.5 w-4 h-4 rounded border-[#B4C4D4] dark:border-slate-600 text-[#1A9FFF] focus:ring-[#1A9FFF]"
              />
              <span>
                <span className="block text-sm font-medium text-[#171A21] dark:text-white">{t.addWifi}</span>
                <span className="block text-xs text-[#5B6E7F] dark:text-[#8F98A0] mt-0.5">{t.wifiWarn}</span>
              </span>
            </label>

            {config.options.enableWifi && (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pl-8">
                <div>
                  <label className="block text-xs font-medium text-[#354656] dark:text-[#C7D5E0] mb-1.5">{t.wifiSsid}</label>
                  <input
                    type="text"
                    value={config.options.wifiSsid}
                    onChange={(e) => updateOption('wifiSsid', e.target.value)}
                    placeholder="Office-WiFi"
                    className="w-full px-3 py-2 text-sm rounded-lg bg-[#F4F7FA] dark:bg-[#101822] border border-[#B4C4D4] dark:border-[#3A5A75] text-[#171A21] dark:text-white focus:outline-none focus:border-[#66C0F4]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#354656] dark:text-[#C7D5E0] mb-1.5">{t.encryption}</label>
                  <select
                    value={config.options.wifiSecurity}
                    onChange={(e) => updateOption('wifiSecurity', e.target.value as 'WPA2' | 'WPA3' | 'OPEN')}
                    className="w-full px-3 py-2 text-sm rounded-lg bg-[#F4F7FA] dark:bg-[#101822] border border-[#B4C4D4] dark:border-[#3A5A75] text-[#171A21] dark:text-white focus:outline-none focus:border-[#66C0F4]"
                  >
                    <option value="WPA2">WPA2-Personal (AES)</option>
                    <option value="WPA3">WPA3-Personal (SAE)</option>
                    <option value="OPEN">{t.openNet}</option>
                  </select>
                </div>
                {config.options.wifiSecurity !== 'OPEN' && (
                  <div>
                    <label className="block text-xs font-medium text-[#354656] dark:text-[#C7D5E0] mb-1.5">{t.wifiPass}</label>
                    <input
                      type="text"
                      value={config.options.wifiPassword}
                      onChange={(e) => updateOption('wifiPassword', e.target.value)}
                      placeholder={t.wifiPassPlaceholder}
                      className="w-full px-3 py-2 text-sm font-mono rounded-lg bg-[#F4F7FA] dark:bg-[#101822] border border-[#B4C4D4] dark:border-[#3A5A75] text-[#171A21] dark:text-white focus:outline-none focus:border-[#66C0F4]"
                    />
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </section>

      <section className="rounded-xl bg-white dark:bg-[#2A475E]/65 border border-[#C5D2DF] dark:border-[#3A5A75]/70">
        <div className="px-6 py-5 border-b border-[#C5D2DF] dark:border-[#3A5A75]/70 flex items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-[#171A21] dark:text-white">{t.hostsTitle}</h2>
            <p className="mt-0.5 text-xs text-[#5B6E7F] dark:text-[#8F98A0]">{t.hostsHint}</p>
          </div>
          <button
            type="button"
            onClick={addHost}
            title={lang === 'uk' ? 'Додати новий запис у локальний файл hosts' : 'Add a new entry to the local hosts file'}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-[#B4C4D4] dark:border-[#3A5A75] text-[#354656] dark:text-[#C7D5E0] hover:bg-[#F4F7FA] dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            {t.addEntry}
          </button>
        </div>

        {config.hosts.length === 0 ? (
          <div className="px-6 py-8 text-center text-xs text-[#5B6E7F] dark:text-[#8F98A0]">{t.noHosts}</div>
        ) : (
          <div className="divide-y divide-[#D8E2EC] dark:divide-[#3A5A75]/50">
            {config.hosts.map((entry) => {
              const badIp = entry.ip.trim() && !isValidIPv4(entry.ip);
              return (
                <div key={entry.id} className="px-6 py-3.5 grid grid-cols-1 md:grid-cols-[180px_1fr_1fr_auto] gap-3 items-center">
                  <input
                    type="text"
                    value={entry.ip}
                    onChange={(e) => updateHost(entry.id, { ip: e.target.value })}
                    placeholder="IPv4"
                    className={`px-3 py-2 text-sm font-mono tabular-nums rounded-lg bg-[#F4F7FA] dark:bg-[#101822] border text-[#171A21] dark:text-white focus:outline-none ${
                      badIp ? 'border-red-500' : 'border-[#C5D2DF] dark:border-[#3A5A75] focus:border-[#66C0F4]'
                    }`}
                  />
                  <input
                    type="text"
                    value={entry.hostname}
                    onChange={(e) => updateHost(entry.id, { hostname: e.target.value })}
                    placeholder="fileserver.local"
                    className="px-3 py-2 text-sm font-mono rounded-lg bg-[#F4F7FA] dark:bg-[#101822] border border-[#C5D2DF] dark:border-[#3A5A75] text-[#171A21] dark:text-white focus:outline-none focus:border-[#66C0F4]"
                  />
                  <input
                    type="text"
                    value={entry.comment}
                    onChange={(e) => updateHost(entry.id, { comment: e.target.value })}
                    placeholder={t.commentPlaceholder}
                    className="px-3 py-2 text-sm rounded-lg bg-[#F4F7FA] dark:bg-[#101822] border border-[#C5D2DF] dark:border-[#3A5A75] text-[#171A21] dark:text-white focus:outline-none focus:border-[#66C0F4]"
                  />
                  <button
                    type="button"
                    onClick={() => removeHost(entry.id)}
                    title={lang === 'uk' ? 'Видалити запис hosts' : 'Delete hosts entry'}
                    aria-label="Delete"
                    className="p-2 text-slate-400 hover:text-red-600 dark:hover:text-red-400 transition-colors justify-self-end"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
