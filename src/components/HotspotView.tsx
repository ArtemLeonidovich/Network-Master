import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  ChevronDown,
  Copy,
  Download,
  Eye,
  EyeOff,
  Info,
  KeyRound,
  Lock,
  Monitor,
  Network,
  Radio,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Wifi,
} from 'lucide-react';
import { Lang } from '../i18n';
import { NetworkConfig, TargetOS } from '../types';
import {
  HOTSPOT_GATEWAY_PRESETS,
  HotspotBand,
  HotspotConfig,
  HotspotVpnSource,
  buildHotspotScripts,
  deriveDhcpRangeFromGateway,
  generateStrongHotspotPassword,
  resolveAutoHotspotGateway,
  validateHotspotConfig,
} from '../utils/hotspotScriptBuilder';
import { ToggleSwitch } from './ToggleSwitch';
import { VpnProtocol } from './VpnView';

interface HotspotViewProps {
  lang: Lang;
  targetOS: TargetOS;
  network: NetworkConfig;
  vpnProtocol: VpnProtocol;
  vpnProfileName: string;
  vpnRouteEnabled: boolean;
  config: HotspotConfig;
  onChange: (next: HotspotConfig) => void;
  onDownload: (content: string, filename: string) => void;
}

export function HotspotView({
  lang,
  targetOS,
  network,
  vpnProtocol,
  vpnProfileName,
  vpnRouteEnabled,
  config,
  onChange,
  onDownload,
}: HotspotViewProps) {
  const isUk = lang === 'uk';
  const [showPass, setShowPass] = useState(false);
  const [scriptTab, setScriptTab] = useState<'start' | 'stop'>('start');
  const [copiedKey, setCopiedKey] = useState<'start' | 'stop' | 'summary' | null>(null);
  const [manualGwOpen, setManualGwOpen] = useState(false);

  const patch = (partial: Partial<HotspotConfig>) => onChange({ ...config, ...partial });

  const isAutoGateway = config.gatewayMode !== 'manual';

  const autoGateway = useMemo(
    () => resolveAutoHotspotGateway(network.ipAddress, network.subnetMask),
    [network.ipAddress, network.subnetMask]
  );

  const effectiveConfig = useMemo<HotspotConfig>(
    () =>
      isAutoGateway
        ? {
            ...config,
            dedicatedGatewayOnly: true,
            gatewayIp: autoGateway.gatewayIp,
            subnetMask: autoGateway.subnetMask,
            dhcpStart: autoGateway.dhcpStart,
            dhcpEnd: autoGateway.dhcpEnd,
            dnsPrimary: autoGateway.dnsPrimary,
            dnsSecondary: autoGateway.dnsSecondary,
            keepMainGatewayUntouched: true,
          }
        : config,
    [autoGateway, config, isAutoGateway]
  );

  const validation = useMemo(
    () => validateHotspotConfig(effectiveConfig, network.ipAddress, network.subnetMask, isUk),
    [effectiveConfig, isUk, network.ipAddress, network.subnetMask]
  );

  const scripts = useMemo(
    () => buildHotspotScripts(effectiveConfig, targetOS),
    [effectiveConfig, targetOS]
  );

  const activeScriptText = scriptTab === 'start' ? scripts.start : scripts.stop;
  const activeScriptFilename = scriptTab === 'start' ? scripts.startFilename : scripts.stopFilename;

  const isProxyVpn = effectiveConfig.routeViaVpn && (effectiveConfig.vpnSource === 'tor' || effectiveConfig.vpnSource === 'singbox');

  const copyText = async (text: string, key: 'start' | 'stop' | 'summary') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const applyPreset = (presetId: string) => {
    const p = HOTSPOT_GATEWAY_PRESETS.find((x) => x.id === presetId);
    if (!p) return;
    patch({
      gatewayMode: 'manual',
      dedicatedGatewayOnly: true,
      gatewayIp: p.gatewayIp,
      subnetMask: p.subnetMask,
      dhcpStart: p.dhcpStart,
      dhcpEnd: p.dhcpEnd,
    });
  };

  const syncWithActiveVpn = () => {
    if (vpnProtocol === 'tor') {
      patch({
        routeViaVpn: true,
        vpnSource: 'tor',
        proxyPort: 9080,
        socksPort: 9050,
      });
    } else if (vpnProtocol === 'vless' || vpnProtocol === 'hysteria2' || vpnProtocol === 'tuic') {
      patch({
        routeViaVpn: true,
        vpnSource: 'singbox',
        proxyPort: 10808,
        socksPort: 10808,
      });
    } else {
      patch({
        routeViaVpn: true,
        vpnSource: vpnProfileName.trim() ? 'custom-adapter' : 'auto-vpn',
        vpnAdapterName: vpnProfileName.trim() || config.vpnAdapterName,
      });
    }
  };

  const toggleHotspotMaxSecurity = (enable: boolean) => {
    if (!enable) {
      patch({ maxSecurity: false });
      return;
    }
    const useSingBox = vpnProtocol === 'vless' || vpnProtocol === 'hysteria2' || vpnProtocol === 'tuic';
    patch({
      maxSecurity: true,
      routeViaVpn: true,
      vpnSource: useSingBox ? 'singbox' : 'tor',
      proxyPort: useSingBox ? 10808 : 9080,
      socksPort: useSingBox ? 10808 : 9050,
      dedicatedGatewayOnly: true,
      keepMainGatewayUntouched: true,
      isolateHotspotProxy: true,
      autoRollbackOnExit: true,
      dnsPrimary: '1.1.1.1',
      dnsSecondary: '9.9.9.9',
      passphrase: config.passphrase.length >= 12 ? config.passphrase : generateStrongHotspotPassword(16),
    });
  };

  const clientSummaryText = [
    `SSID: ${effectiveConfig.ssid}`,
    `Password (WPA2/WPA3): ${effectiveConfig.passphrase}`,
    `Hotspot Gateway: ${effectiveConfig.gatewayIp}/${validation.cidr} (${validation.networkCidr})`,
    `Hotspot DNS: ${effectiveConfig.dnsPrimary}${effectiveConfig.dnsSecondary ? `, ${effectiveConfig.dnsSecondary}` : ''}`,
    ...(isProxyVpn
      ? [
          `VPN HTTP Proxy: ${effectiveConfig.gatewayIp}:${effectiveConfig.proxyPort}`,
          ...(effectiveConfig.vpnSource === 'tor' ? [`VPN SOCKS5 Proxy: ${effectiveConfig.gatewayIp}:${effectiveConfig.socksPort}`] : []),
        ]
      : [`VPN Routing: ${config.routeViaVpn ? 'Transparent VPN NAT / ICS' : 'Direct Internet'}`]),
  ].join('\n');

  return (
    <div className="space-y-6">
      {/* Summary Header Card */}
      <section className="rounded-xl bg-white dark:bg-[#2A475E]/65 border border-[#C5D2DF] dark:border-[#3A5A75]/70 p-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5 min-w-0">
            <div className="w-10 h-10 rounded-lg bg-[#DCE8F2] dark:bg-[#1B2838] border border-[#C5D2DF] dark:border-[#3A5A75] flex items-center justify-center shrink-0">
              <Radio className="w-5 h-5 text-[#1A75B8] dark:text-[#66C0F4]" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-[#171A21] dark:text-white">
                {isUk
                  ? 'Точка Wi-Fi доступу з VPN та окремим шлюзом'
                  : 'Wi-Fi Hotspot over VPN with Dedicated Gateway'}
              </h2>
              <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[#4F6070] dark:text-[#B8C7D4]">
                <span className="font-mono tabular-nums text-[#171A21] dark:text-white font-semibold">
                  {config.ssid || '—'}
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">
                  {isUk ? 'Шлюз Wi-Fi:' : 'Hotspot GW:'} {effectiveConfig.gatewayIp}/{validation.cidr}
                  {isAutoGateway ? (isUk ? ' (авто)' : ' (auto)') : ''}
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  {config.routeViaVpn
                    ? isUk
                      ? `Через VPN (${
                          config.vpnSource === 'tor'
                            ? 'Tor'
                            : config.vpnSource === 'singbox'
                              ? 'sing-box'
                              : config.vpnSource === 'custom-adapter'
                                ? config.vpnAdapterName || 'Windows VPN'
                                : 'Windows VPN авто'
                        })`
                      : `Via VPN (${
                          config.vpnSource === 'tor'
                            ? 'Tor'
                            : config.vpnSource === 'singbox'
                              ? 'sing-box'
                              : config.vpnSource === 'custom-adapter'
                                ? config.vpnAdapterName || 'Windows VPN'
                                : 'Windows VPN auto'
                        })`
                    : isUk
                      ? 'Пряма роздача (без VPN)'
                      : 'Direct sharing (no VPN)'}
                </span>
                {vpnRouteEnabled && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="text-emerald-700 dark:text-emerald-400 font-medium">
                      {isUk ? 'VPN активний у профілі' : 'VPN active in profile'}
                    </span>
                  </>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => toggleHotspotMaxSecurity(!config.maxSecurity)}
              className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                config.maxSecurity
                  ? 'bg-indigo-600 border-indigo-500 text-white hover:bg-indigo-700'
                  : 'bg-indigo-600/10 dark:bg-indigo-500/20 border-indigo-500/40 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-600 hover:text-white'
              }`}
            >
              <ShieldAlert className="w-3.5 h-3.5" />
              {config.maxSecurity
                ? isUk
                  ? 'Захист і шифрування: УВІМК'
                  : 'Protection & Encryption: ON'
                : isUk
                  ? 'Захист і шифрування'
                  : 'Protection & Encryption'}
            </button>
            <button
              type="button"
              onClick={syncWithActiveVpn}
              className="px-3 py-2 text-xs font-semibold rounded-md border border-[#C5D2DF] dark:border-[#3A5A75] bg-[#F4F7FA] dark:bg-[#1B2838] text-[#171A21] dark:text-[#C7D5E0] hover:border-[#1A9FFF] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {isUk
                ? `Підхопити VPN (${vpnProtocol.toUpperCase()})`
                : `Sync VPN (${vpnProtocol.toUpperCase()})`}
            </button>
            <button
              type="button"
              onClick={() => void copyText(clientSummaryText, 'summary')}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-md border border-[#C5D2DF] dark:border-[#3A5A75] text-[#1A75B8] dark:text-[#66C0F4] hover:bg-[#DCE8F2] dark:hover:bg-[#1B2838] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {copiedKey === 'summary' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              {copiedKey === 'summary'
                ? isUk
                  ? 'Скопійовано'
                  : 'Copied'
                : isUk
                  ? 'Дані підключення'
                  : 'Client details'}
            </button>
            <button
              type="button"
              disabled={!validation.valid}
              onClick={() => onDownload(scripts.start, scripts.startFilename)}
              className="steam-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-md disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              {isUk ? 'Завантажити скрипт запуску' : 'Download start script'}
            </button>
          </div>
        </div>

        {/* 3-Stage Isolated Architecture Pipeline */}
        <div className="mt-4 pt-4 border-t border-[#D7E2EC] dark:border-[#3A5A75]/60 grid grid-cols-1 md:grid-cols-[1fr_auto_1fr_auto_1fr] items-stretch gap-2.5">
          {/* Stage 1: PC Main Network Untouched */}
          <div className="rounded-lg bg-[#F4F7FA] dark:bg-[#101822]/90 border border-emerald-300/70 dark:border-emerald-700/50 p-3">
            <div className="flex items-center gap-1.5 text-[11px] font-bold text-emerald-700 dark:text-emerald-400">
              <Monitor className="w-3.5 h-3.5 shrink-0" />
              {isUk ? '1. Мережа ПК — БЕЗ ЗМІН' : '1. PC Network — UNTOUCHED'}
            </div>
            <p className="mt-1 text-[11px] text-[#4F6070] dark:text-[#B8C7D4] leading-snug">
              {isUk
                ? `Основний інтернет (${network.adapterName || 'LAN'}) та системний Proxy не змінюються. WhatsApp, браузер і всі програми ПК працюють напряму.`
                : `Primary internet (${network.adapterName || 'LAN'}) and system proxy stay untouched. WhatsApp and desktop apps run directly.`}
            </p>
          </div>

          <div className="hidden md:flex items-center justify-center text-[#5B6E7F] dark:text-[#66C0F4]">
            <ArrowRight className="w-4 h-4" />
          </div>

          {/* Stage 2: Isolated Encrypted Proxy / VPN Channel */}
          <div
            className={`rounded-lg p-3 border ${
              config.routeViaVpn
                ? config.maxSecurity
                  ? 'bg-indigo-50/70 dark:bg-indigo-950/35 border-indigo-300 dark:border-indigo-600/60'
                  : 'bg-[#EEF5FC] dark:bg-[#162738] border-[#8EC5F0] dark:border-[#2F6A9A]'
                : 'bg-[#F4F7FA] dark:bg-[#101822]/70 border-[#C5D2DF] dark:border-[#3A5A75]'
            }`}
          >
            <div className="flex items-center gap-1.5 text-[11px] font-bold text-indigo-800 dark:text-indigo-300">
              <Lock className="w-3.5 h-3.5 shrink-0" />
              {config.routeViaVpn
                ? isUk
                  ? `2. Ізольований канал (${
                      config.vpnSource === 'tor'
                        ? 'Tor Proxy'
                        : config.vpnSource === 'singbox'
                          ? 'sing-box Proxy/VPN'
                          : 'VPN Split-Tunnel'
                    })`
                  : `2. Isolated Channel (${
                      config.vpnSource === 'tor'
                        ? 'Tor Proxy'
                        : config.vpnSource === 'singbox'
                          ? 'sing-box Proxy/VPN'
                          : 'VPN Split-Tunnel'
                    })`
                : isUk
                  ? '2. Прямий міст (без VPN)'
                  : '2. Direct Bridge (no VPN)'}
            </div>
            <p className="mt-1 text-[11px] text-[#4F6070] dark:text-[#B8C7D4] leading-snug">
              {config.routeViaVpn
                ? config.maxSecurity
                  ? isUk
                    ? 'Шифрування каналу + DNS-захист 1.1.1.1/9.9.9.9 + ізоляція від LAN ПК діють ЛИШЕ для точки Wi-Fi.'
                    : 'Channel encryption + DNS guard 1.1.1.1/9.9.9.9 + PC LAN isolation apply ONLY to Wi-Fi Hotspot.'
                  : isUk
                    ? 'Трафік точки Wi-Fi йде через ізольований тунель без впливу на основне підключення ПК.'
                    : 'Hotspot traffic routes via the isolated tunnel without altering the PC main connection.'
                : isUk
                  ? 'Увімкніть тунель або «Захист і шифрування», щоб шифрувати трафік Wi-Fi клієнтів.'
                  : 'Enable tunnel or Protection & Encryption to encrypt Wi-Fi client traffic.'}
            </p>
          </div>

          <div className="hidden md:flex items-center justify-center text-[#5B6E7F] dark:text-[#66C0F4]">
            <ArrowRight className="w-4 h-4" />
          </div>

          {/* Stage 3: Wi-Fi Hotspot Output */}
          <div className="rounded-lg bg-[#F4F7FA] dark:bg-[#101822]/90 border border-[#B4C4D4] dark:border-[#3A5A75] p-3">
            <div className="flex items-center gap-1.5 text-[11px] font-bold text-[#1A75B8] dark:text-[#66C0F4]">
              <Wifi className="w-3.5 h-3.5 shrink-0" />
              {isUk ? '3. Роздача Wi-Fi Hotspot' : '3. Wi-Fi Hotspot Output'}
            </div>
            <p className="mt-1 text-[11px] font-mono text-[#171A21] dark:text-[#C7D5E0] leading-snug">
              {effectiveConfig.ssid} · {effectiveConfig.gatewayIp}/{validation.cidr}
              {isProxyVpn ? ` · :${effectiveConfig.proxyPort}` : ''}
            </p>
          </div>
        </div>
      </section>

      {/* Validation feedback */}
      {validation.errors.length > 0 && (
        <div className="rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/70 p-4 space-y-1.5">
          {validation.errors.map((err, idx) => (
            <div key={idx} className="flex items-start gap-2 text-xs text-red-700 dark:text-red-300">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{err}</span>
            </div>
          ))}
        </div>
      )}

      {validation.warnings.length > 0 && (
        <div className="rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-700/60 p-4 space-y-1.5">
          {validation.warnings.map((warn, idx) => (
            <div key={idx} className="flex items-start gap-2 text-xs text-amber-800 dark:text-amber-300">
              <Info className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{warn}</span>
            </div>
          ))}
        </div>
      )}

      {/* Main 2-column settings grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Wi-Fi Access Point parameters */}
        <section className="lg:col-span-6 rounded-xl bg-white dark:bg-[#2A475E]/65 border border-[#C5D2DF] dark:border-[#3A5A75]/70 p-5 space-y-4">
          <div className="flex items-center gap-2">
            <Wifi className="w-4 h-4 text-[#1A75B8] dark:text-[#66C0F4]" />
            <h3 className="text-sm font-semibold text-[#171A21] dark:text-white">
              {isUk ? 'Параметри Wi-Fi точки доступу' : 'Wi-Fi Access Point Parameters'}
            </h3>
          </div>

          <div className="space-y-3.5">
            <div className="space-y-1">
              <label className="text-xs font-medium text-[#4F6070] dark:text-[#B8C7D4]">
                {isUk ? 'Назва Wi-Fi мережі (SSID)' : 'Wi-Fi Network Name (SSID)'}
              </label>
              <input
                type="text"
                maxLength={32}
                value={config.ssid}
                onChange={(e) => patch({ ssid: e.target.value })}
                placeholder="ANM-VPN-Hotspot"
                className="w-full px-3 py-2 text-xs font-mono rounded-md bg-[#F4F7FA] dark:bg-[#101822] border border-[#B4C4D4] dark:border-[#3A5A75] text-[#171A21] dark:text-white focus:outline-none focus:border-[#1A9FFF]"
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium text-[#4F6070] dark:text-[#B8C7D4]">
                {isUk ? 'Пароль WPA2 / WPA3 (8–63 символи)' : 'WPA2 / WPA3 Passphrase (8–63 chars)'}
              </label>
              <div className="flex items-center gap-2">
                <div className="relative flex-1">
                  <input
                    type={showPass ? 'text' : 'password'}
                    maxLength={63}
                    value={config.passphrase}
                    onChange={(e) => patch({ passphrase: e.target.value })}
                    className="w-full pl-3 pr-9 py-2 text-xs font-mono rounded-md bg-[#F4F7FA] dark:bg-[#101822] border border-[#B4C4D4] dark:border-[#3A5A75] text-[#171A21] dark:text-white focus:outline-none focus:border-[#1A9FFF]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPass((v) => !v)}
                    aria-label={showPass ? (isUk ? 'Сховати пароль' : 'Hide password') : isUk ? 'Показати пароль' : 'Show password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#5B6E7F] dark:text-[#8F98A0] hover:text-[#171A21] dark:hover:text-white cursor-pointer"
                  >
                    {showPass ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    patch({ passphrase: generateStrongHotspotPassword(16) });
                    setShowPass(true);
                  }}
                  title={isUk ? 'Згенерувати надійний пароль' : 'Generate strong passphrase'}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md border border-[#C5D2DF] dark:border-[#3A5A75] bg-[#F4F7FA] dark:bg-[#1B2838] text-[#171A21] dark:text-[#C7D5E0] hover:border-[#1A9FFF] whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <KeyRound className="w-3.5 h-3.5 text-[#1A75B8] dark:text-[#66C0F4]" />
                  {isUk ? 'Згенерувати' : 'Generate'}
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-medium text-[#4F6070] dark:text-[#B8C7D4]">
                  {isUk ? 'Діапазон частот' : 'Frequency Band'}
                </label>
                <div className="flex items-center gap-1 p-1 rounded-lg bg-[#DCE5EE] dark:bg-[#101822] border border-[#C5D2DF] dark:border-[#3A5A75]/70">
                  {(
                    [
                      { id: 'auto', label: isUk ? 'Авто' : 'Auto' },
                      { id: '2.4ghz', label: '2.4 ГГц' },
                      { id: '5ghz', label: '5 ГГц' },
                    ] as Array<{ id: HotspotBand; label: string }>
                  ).map((b) => (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() => patch({ band: b.id })}
                      className={`flex-1 px-2 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                        config.band === b.id
                          ? 'bg-white dark:bg-[#2A475E] text-[#171A21] dark:text-white shadow-sm'
                          : 'text-[#4F6070] dark:text-[#B8C7D4] hover:text-[#171A21] dark:hover:text-white'
                      }`}
                    >
                      {b.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-medium text-[#4F6070] dark:text-[#B8C7D4]">
                  {isUk ? 'Макс. клієнтів (1–8)' : 'Max clients (1–8)'}
                </label>
                <input
                  type="number"
                  min={1}
                  max={8}
                  value={config.maxClients}
                  onChange={(e) =>
                    patch({ maxClients: Math.max(1, Math.min(8, Number(e.target.value) || 8)) })
                  }
                  className="w-full px-3 py-2 text-xs font-mono tabular-nums rounded-md bg-[#F4F7FA] dark:bg-[#101822] border border-[#B4C4D4] dark:border-[#3A5A75] text-[#171A21] dark:text-white focus:outline-none focus:border-[#1A9FFF]"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium text-[#4F6070] dark:text-[#B8C7D4]">
                {isUk ? 'Wi-Fi адаптер роздачі' : 'Wi-Fi Hotspot Adapter'}
              </label>
              <input
                type="text"
                value={config.wifiAdapter}
                onChange={(e) => patch({ wifiAdapter: e.target.value })}
                placeholder={targetOS === 'linux' ? 'wlan0' : 'Wi-Fi'}
                className="w-full px-3 py-2 text-xs font-mono rounded-md bg-[#F4F7FA] dark:bg-[#101822] border border-[#B4C4D4] dark:border-[#3A5A75] text-[#171A21] dark:text-white focus:outline-none focus:border-[#1A9FFF]"
              />
            </div>

            {/* VPN Routing Switch & Source */}
            <div className="pt-3 border-t border-[#D7E2EC] dark:border-[#3A5A75]/60 space-y-3">
              {/* Hotspot-ONLY Channel Protection & Encryption Toggle */}
              <div className="rounded-lg bg-indigo-50/70 dark:bg-indigo-950/35 border border-indigo-200 dark:border-indigo-700/50 p-3 flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-indigo-900 dark:text-indigo-200 flex items-center gap-1.5">
                    <ShieldAlert className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
                    {isUk
                      ? 'Захист і шифрування каналу Wi-Fi (мережа ПК незмінна)'
                      : 'Wi-Fi Channel Protection & Encryption (PC network untouched)'}
                  </div>
                  <p className="mt-0.5 text-[11px] text-indigo-800/85 dark:text-indigo-300/85">
                    {isUk
                      ? 'Вмикає ізольований шифрований канал (Tor / sing-box), DNS-захист 1.1.1.1 / 9.9.9.9, ізоляцію Wi-Fi клієнтів від LAN ПК та 16-символьний WPA2/WPA3 пароль ЛИШЕ для точки доступу — системний Proxy і програми на ПК (WhatsApp тощо) не чіпаються.'
                      : 'Enables an isolated encrypted channel (Tor / sing-box), DNS leak guard (1.1.1.1 / 9.9.9.9), client-to-LAN isolation, and a 16-char WPA2/WPA3 key ONLY for the Hotspot — PC system proxy and desktop apps stay untouched.'}
                  </p>
                </div>
                <ToggleSwitch
                  checked={!!config.maxSecurity}
                  onChange={(v) => toggleHotspotMaxSecurity(v)}
                  ariaLabel={isUk ? 'Захист і шифрування каналу Wi-Fi' : 'Wi-Fi Channel Protection & Encryption'}
                />
              </div>

              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-[#171A21] dark:text-white flex items-center gap-1.5">
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    {isUk ? 'Роздавати Wi-Fi через ізольований Proxy / VPN канал' : 'Route Wi-Fi through isolated Proxy / VPN channel'}
                  </div>
                  <p className="mt-0.5 text-[11px] text-[#5B6E7F] dark:text-[#8F98A0]">
                    {isUk
                      ? 'Основний інтернет ПК лишається без змін, а трафік точки Wi-Fi проходить через обраний шифрований канал.'
                      : 'Your PC internet stays untouched while Wi-Fi Hotspot clients route through the selected encrypted channel.'}
                  </p>
                </div>
                <ToggleSwitch
                  checked={config.routeViaVpn}
                  onChange={(v) => patch({ routeViaVpn: v })}
                  ariaLabel={isUk ? 'Роздавати Wi-Fi через ізольований Proxy / VPN канал' : 'Route Wi-Fi through isolated Proxy / VPN channel'}
                />
              </div>

              {config.routeViaVpn && (
                <div className="space-y-3">
                  <div className="space-y-1">
                    <label className="text-xs font-medium text-[#4F6070] dark:text-[#B8C7D4]">
                      {isUk ? 'Ізольований канал Proxy / VPN для Wi-Fi' : 'Isolated Proxy / VPN channel for Wi-Fi'}
                    </label>
                    <select
                      value={config.vpnSource}
                      onChange={(e) => {
                        const nextSrc = e.target.value as HotspotVpnSource;
                        patch({
                          vpnSource: nextSrc,
                          proxyPort: nextSrc === 'singbox' ? 10808 : 9080,
                          socksPort: nextSrc === 'singbox' ? 10808 : 9050,
                        });
                      }}
                      className="w-full px-3 py-2 text-xs rounded-md bg-[#F4F7FA] dark:bg-[#101822] border border-[#B4C4D4] dark:border-[#3A5A75] text-[#171A21] dark:text-white focus:outline-none focus:border-[#1A9FFF]"
                    >
                      <option value="tor">
                        {isUk
                          ? 'Ізольований шифрований Tor Proxy (рекомендовано — мережа ПК без змін)'
                          : 'Isolated Encrypted Tor Proxy (recommended — PC network untouched)'}
                      </option>
                      <option value="singbox">
                        {isUk
                          ? 'Ізольований sing-box — VLESS + Reality / Hysteria 2 / TUIC v5 (мережа ПК без змін)'
                          : 'Isolated sing-box — VLESS + Reality / Hysteria 2 / TUIC v5 (PC network untouched)'}
                      </option>
                      <option value="auto-vpn">
                        {isUk
                          ? 'Windows VPN-адаптер (Split-Tunneling — основний шлюз ПК без змін)'
                          : 'Windows VPN adapter (Split-Tunneling — PC main gateway untouched)'}
                      </option>
                      <option value="custom-adapter">
                        {isUk
                          ? 'Конкретний VPN-адаптер за назвою (WireGuard / OpenVPN)'
                          : 'Specific VPN adapter by name (WireGuard / OpenVPN)'}
                      </option>
                    </select>
                  </div>

                  {config.vpnSource === 'custom-adapter' && (
                    <div className="space-y-1">
                      <label className="text-xs font-medium text-[#4F6070] dark:text-[#B8C7D4]">
                        {isUk ? 'Назва VPN-адаптера' : 'VPN adapter name'}
                      </label>
                      <input
                        type="text"
                        value={config.vpnAdapterName}
                        onChange={(e) => patch({ vpnAdapterName: e.target.value })}
                        placeholder={targetOS === 'linux' ? 'tun0' : 'VPN-Netherlands-Amsterdam'}
                        className="w-full px-3 py-2 text-xs font-mono rounded-md bg-[#F4F7FA] dark:bg-[#101822] border border-[#B4C4D4] dark:border-[#3A5A75] text-[#171A21] dark:text-white focus:outline-none focus:border-[#1A9FFF]"
                      />
                    </div>
                  )}

                  {(config.vpnSource === 'tor' || config.vpnSource === 'singbox') && (
                    <div className="grid grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <label className="text-xs font-medium text-[#4F6070] dark:text-[#B8C7D4]">
                          {isUk ? 'HTTP-порт проксі' : 'HTTP proxy port'}
                        </label>
                        <input
                          type="number"
                          min={1025}
                          max={65535}
                          value={config.proxyPort}
                          onChange={(e) =>
                            patch({ proxyPort: Math.max(1025, Math.min(65535, Number(e.target.value) || 9080)) })
                          }
                          className="w-full px-3 py-2 text-xs font-mono tabular-nums rounded-md bg-[#F4F7FA] dark:bg-[#101822] border border-[#B4C4D4] dark:border-[#3A5A75] text-[#171A21] dark:text-white"
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="text-xs font-medium text-[#4F6070] dark:text-[#B8C7D4]">
                          {isUk ? 'SOCKS5-порт' : 'SOCKS5 port'}
                        </label>
                        <input
                          type="number"
                          min={1025}
                          max={65535}
                          value={config.socksPort}
                          onChange={(e) =>
                            patch({ socksPort: Math.max(1025, Math.min(65535, Number(e.target.value) || 9050)) })
                          }
                          className="w-full px-3 py-2 text-xs font-mono tabular-nums rounded-md bg-[#F4F7FA] dark:bg-[#101822] border border-[#B4C4D4] dark:border-[#3A5A75] text-[#171A21] dark:text-white"
                        />
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </section>

        {/* Right: Dedicated Gateway ONLY for Wi-Fi Hotspot (Auto by default + Collapsible Manual Dropdown) */}
        <section className="lg:col-span-6 rounded-xl bg-white dark:bg-[#2A475E]/65 border border-[#C5D2DF] dark:border-[#3A5A75]/70 p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Network className="w-4 h-4 text-[#1A75B8] dark:text-[#66C0F4]" />
              <h3 className="text-sm font-semibold text-[#171A21] dark:text-white">
                {isUk ? 'Шлюз виключно для роздачі Wi-Fi' : 'Dedicated Gateway for Wi-Fi Hotspot Only'}
              </h3>
            </div>
            <span className="text-[11px] font-mono text-[#1A75B8] dark:text-[#66C0F4]">
              {isAutoGateway ? (isUk ? 'Авто' : 'Auto') : isUk ? 'Вручну' : 'Manual'}
            </span>
          </div>

          {/* Primary Automatic Gateway Toggle */}
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="text-xs font-semibold text-[#171A21] dark:text-white">
                {isUk
                  ? 'Автоматичне налаштування шлюзу для роздачі Wi-Fi'
                  : 'Automatic gateway setup for Wi-Fi Hotspot'}
              </div>
              <p className="mt-0.5 text-[11px] text-[#5B6E7F] dark:text-[#8F98A0]">
                {isUk
                  ? `Програма автоматично підбирає вільний ізольований шлюз тільки для Wi-Fi без конфлікту з вашою мережею (${network.ipAddress || 'DHCP'}). Основний шлюз ПК не змінюється.`
                  : `Automatically picks a conflict-free isolated gateway exclusively for Wi-Fi (${network.ipAddress || 'DHCP'}). Your PC's primary gateway stays untouched.`}
              </p>
            </div>
            <ToggleSwitch
              checked={isAutoGateway}
              onChange={(autoOn) => {
                if (autoOn) {
                  patch({
                    gatewayMode: 'auto',
                    dedicatedGatewayOnly: true,
                    gatewayIp: autoGateway.gatewayIp,
                    subnetMask: autoGateway.subnetMask,
                    dhcpStart: autoGateway.dhcpStart,
                    dhcpEnd: autoGateway.dhcpEnd,
                    dnsPrimary: autoGateway.dnsPrimary,
                    dnsSecondary: autoGateway.dnsSecondary,
                    keepMainGatewayUntouched: true,
                  });
                  setManualGwOpen(false);
                } else {
                  patch({ gatewayMode: 'manual' });
                  setManualGwOpen(true);
                }
              }}
              ariaLabel={isUk ? 'Автоматичне налаштування шлюзу Wi-Fi' : 'Automatic Wi-Fi gateway setup'}
            />
          </div>

          {/* Compact active gateway summary */}
          <div className="rounded-lg bg-[#F4F7FA] dark:bg-[#101822]/85 border border-[#D7E2EC] dark:border-[#3A5A75]/70 px-3.5 py-3 space-y-1.5 text-xs font-mono tabular-nums">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[#5B6E7F] dark:text-[#8F98A0]">
                {isUk ? 'Шлюз Wi-Fi:' : 'Wi-Fi Gateway:'}
              </span>
              <strong className="text-[#171A21] dark:text-white">
                {effectiveConfig.gatewayIp} / {validation.cidr} ({validation.networkCidr})
              </strong>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[#5B6E7F] dark:text-[#8F98A0]">
                {isUk ? 'DHCP клієнтів:' : 'Client DHCP Pool:'}
              </span>
              <strong className="text-[#171A21] dark:text-white">
                {effectiveConfig.dhcpStart} – {effectiveConfig.dhcpEnd}
              </strong>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[#5B6E7F] dark:text-[#8F98A0]">
                {isUk ? 'DNS точки Wi-Fi:' : 'Hotspot DNS:'}
              </span>
              <strong className="text-[#171A21] dark:text-white">
                {effectiveConfig.dnsPrimary}
                {effectiveConfig.dnsSecondary ? `, ${effectiveConfig.dnsSecondary}` : ''}
              </strong>
            </div>
          </div>

          {/* Always-accessible Exit Rollback Switch */}
          <div className="flex items-center justify-between gap-3">
            <span className="text-xs text-[#171A21] dark:text-[#E3ECF3]">
              {isUk
                ? 'Вимикати точку Wi-Fi та відновлювати шлюз при закритті програми'
                : 'Stop Hotspot & restore gateway settings on app exit'}
            </span>
            <ToggleSwitch
              size="sm"
              checked={config.autoRollbackOnExit}
              onChange={(v) => patch({ autoRollbackOnExit: v })}
              ariaLabel={isUk ? 'Автоматичний відкат при закритті' : 'Auto rollback on exit'}
            />
          </div>

          {/* Collapsible Dropdown for Manual Gateway Settings */}
          <div className="border border-[#C5D2DF] dark:border-[#3A5A75]/80 rounded-lg overflow-hidden">
            <button
              type="button"
              onClick={() => setManualGwOpen((prev) => !prev)}
              aria-expanded={manualGwOpen}
              className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 bg-[#F4F7FA] dark:bg-[#1B2838]/75 hover:bg-[#E7EFF6] dark:hover:bg-[#1B2838] text-xs font-semibold text-[#171A21] dark:text-[#E3ECF3] transition-colors cursor-pointer"
            >
              <span className="inline-flex items-center gap-2">
                <SlidersHorizontal className="w-3.5 h-3.5 text-[#1A75B8] dark:text-[#66C0F4]" />
                {isUk
                  ? 'Ручне налаштування шлюзу (IP, маска, DHCP, DNS)'
                  : 'Manual gateway settings (IP, mask, DHCP, DNS)'}
              </span>
              <ChevronDown
                className={`w-4 h-4 text-[#5B6E7F] dark:text-[#8F98A0] transition-transform ${
                  manualGwOpen ? 'rotate-180' : ''
                }`}
              />
            </button>

            {manualGwOpen && (
              <div className="p-4 space-y-4 border-t border-[#D7E2EC] dark:border-[#3A5A75]/60 bg-white/70 dark:bg-[#101822]/45">
                {/* Quick isolated gateway presets */}
                <div className="space-y-1.5">
                  <span className="text-[11px] font-medium text-[#5B6E7F] dark:text-[#8F98A0]">
                    {isUk ? 'Швидкі підмережі шлюзу Wi-Fi:' : 'Quick Hotspot gateway presets:'}
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {HOTSPOT_GATEWAY_PRESETS.map((p) => {
                      const active =
                        !isAutoGateway &&
                        config.gatewayIp === p.gatewayIp &&
                        config.subnetMask === p.subnetMask;
                      return (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => applyPreset(p.id)}
                          className={`px-2.5 py-1.5 text-[11px] font-mono rounded-md border transition-colors whitespace-nowrap cursor-pointer ${
                            active
                              ? 'border-[#1A9FFF] bg-[#DCE8F2] dark:bg-[#1B2838] text-[#0F4E80] dark:text-[#66C0F4] font-semibold'
                              : 'border-[#C5D2DF] dark:border-[#3A5A75] text-[#4F6070] dark:text-[#B8C7D4] hover:border-[#1A9FFF]'
                          }`}
                        >
                          {p.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="text-xs font-medium text-[#4F6070] dark:text-[#B8C7D4]">
                      {isUk ? 'IP шлюзу точки Wi-Fi' : 'Hotspot Gateway IP'}
                    </label>
                    <input
                      type="text"
                      value={effectiveConfig.gatewayIp}
                      onChange={(e) => {
                        const gw = e.target.value;
                        const range = deriveDhcpRangeFromGateway(gw.trim());
                        patch({
                          gatewayMode: 'manual',
                          dedicatedGatewayOnly: true,
                          gatewayIp: gw,
                          ...(range ? { dhcpStart: range.start, dhcpEnd: range.end } : {}),
                        });
                      }}
                      placeholder="192.168.137.1"
                      className="w-full px-3 py-2 text-xs font-mono tabular-nums rounded-md bg-[#F4F7FA] dark:bg-[#101822] border border-[#B4C4D4] dark:border-[#3A5A75] text-[#171A21] dark:text-white focus:outline-none focus:border-[#1A9FFF]"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="text-xs font-medium text-[#4F6070] dark:text-[#B8C7D4]">
                      {isUk ? 'Маска підмережі Wi-Fi' : 'Hotspot Subnet Mask'}
                    </label>
                    <input
                      type="text"
                      value={effectiveConfig.subnetMask}
                      onChange={(e) => patch({ gatewayMode: 'manual', subnetMask: e.target.value })}
                      placeholder="255.255.255.0"
                      className="w-full px-3 py-2 text-xs font-mono tabular-nums rounded-md bg-[#F4F7FA] dark:bg-[#101822] border border-[#B4C4D4] dark:border-[#3A5A75] text-[#171A21] dark:text-white focus:outline-none focus:border-[#1A9FFF]"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="text-xs font-medium text-[#4F6070] dark:text-[#B8C7D4]">
                      {isUk ? 'DHCP клієнтів (початок)' : 'Client DHCP Start'}
                    </label>
                    <input
                      type="text"
                      value={effectiveConfig.dhcpStart}
                      onChange={(e) => patch({ gatewayMode: 'manual', dhcpStart: e.target.value })}
                      className="w-full px-3 py-2 text-xs font-mono tabular-nums rounded-md bg-[#F4F7FA] dark:bg-[#101822] border border-[#B4C4D4] dark:border-[#3A5A75] text-[#171A21] dark:text-white focus:outline-none focus:border-[#1A9FFF]"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="text-xs font-medium text-[#4F6070] dark:text-[#B8C7D4]">
                      {isUk ? 'DHCP клієнтів (кінець)' : 'Client DHCP End'}
                    </label>
                    <input
                      type="text"
                      value={effectiveConfig.dhcpEnd}
                      onChange={(e) => patch({ gatewayMode: 'manual', dhcpEnd: e.target.value })}
                      className="w-full px-3 py-2 text-xs font-mono tabular-nums rounded-md bg-[#F4F7FA] dark:bg-[#101822] border border-[#B4C4D4] dark:border-[#3A5A75] text-[#171A21] dark:text-white focus:outline-none focus:border-[#1A9FFF]"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="text-xs font-medium text-[#4F6070] dark:text-[#B8C7D4]">
                      {isUk ? 'DNS точки Wi-Fi (основний)' : 'Hotspot Primary DNS'}
                    </label>
                    <input
                      type="text"
                      value={effectiveConfig.dnsPrimary}
                      onChange={(e) => patch({ gatewayMode: 'manual', dnsPrimary: e.target.value })}
                      placeholder="1.1.1.1"
                      className="w-full px-3 py-2 text-xs font-mono tabular-nums rounded-md bg-[#F4F7FA] dark:bg-[#101822] border border-[#B4C4D4] dark:border-[#3A5A75] text-[#171A21] dark:text-white focus:outline-none focus:border-[#1A9FFF]"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="text-xs font-medium text-[#4F6070] dark:text-[#B8C7D4]">
                      {isUk ? 'DNS точки Wi-Fi (резервний)' : 'Hotspot Secondary DNS'}
                    </label>
                    <input
                      type="text"
                      value={effectiveConfig.dnsSecondary}
                      onChange={(e) => patch({ gatewayMode: 'manual', dnsSecondary: e.target.value })}
                      placeholder="9.9.9.9"
                      className="w-full px-3 py-2 text-xs font-mono tabular-nums rounded-md bg-[#F4F7FA] dark:bg-[#101822] border border-[#B4C4D4] dark:border-[#3A5A75] text-[#171A21] dark:text-white focus:outline-none focus:border-[#1A9FFF]"
                    />
                  </div>
                </div>

                <div className="pt-3 border-t border-[#D7E2EC] dark:border-[#3A5A75]/60 space-y-2.5">
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-xs text-[#171A21] dark:text-[#E3ECF3]">
                      {isUk
                        ? 'Окремий ізольований шлюз тільки для Wi-Fi (ScopeAddress)'
                        : 'Dedicated isolated gateway for Wi-Fi only (ScopeAddress)'}
                    </span>
                    <ToggleSwitch
                      size="sm"
                      checked={effectiveConfig.dedicatedGatewayOnly}
                      onChange={(v) => patch({ gatewayMode: 'manual', dedicatedGatewayOnly: v })}
                      ariaLabel={isUk ? 'Окремий шлюз тільки для Wi-Fi' : 'Dedicated gateway for Wi-Fi only'}
                    />
                  </div>

                  <div className="flex items-center justify-between gap-3">
                    <span className="text-xs text-[#171A21] dark:text-[#E3ECF3]">
                      {isUk
                        ? 'Не змінювати основний шлюз і LAN-адаптер ПК'
                        : 'Keep primary PC gateway & LAN adapter untouched'}
                    </span>
                    <ToggleSwitch
                      size="sm"
                      checked={effectiveConfig.keepMainGatewayUntouched}
                      onChange={(v) => patch({ gatewayMode: 'manual', keepMainGatewayUntouched: v })}
                      ariaLabel={isUk ? 'Не змінювати основний шлюз ПК' : 'Keep main PC gateway untouched'}
                    />
                  </div>

                  <div className="flex items-center justify-between gap-3">
                    <span className="text-xs text-[#171A21] dark:text-[#E3ECF3]">
                      {isUk
                        ? 'Обмежити доступ до VPN-проксі тільки підмережею Wi-Fi (Firewall)'
                        : 'Restrict VPN proxy access to Hotspot subnet only (Firewall)'}
                    </span>
                    <ToggleSwitch
                      size="sm"
                      checked={effectiveConfig.isolateHotspotProxy}
                      onChange={(v) => patch({ gatewayMode: 'manual', isolateHotspotProxy: v })}
                      ariaLabel={isUk ? 'Обмежити доступ підмережею Wi-Fi' : 'Restrict proxy to Hotspot subnet'}
                    />
                  </div>
                </div>
              </div>
            )}
          </div>
        </section>
      </div>

      {/* Generated Scripts Section */}
      <section className="rounded-xl bg-white dark:bg-[#2A475E]/65 border border-[#C5D2DF] dark:border-[#3A5A75]/70 p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setScriptTab('start')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md border whitespace-nowrap cursor-pointer ${
                scriptTab === 'start'
                  ? 'border-[#1A9FFF] bg-[#DCE8F2] dark:bg-[#1B2838] text-[#1A75B8] dark:text-[#66C0F4]'
                  : 'border-[#C5D2DF] dark:border-[#3A5A75] text-[#4F6070] dark:text-[#9CB0C2]'
              }`}
            >
              {isUk
                ? `Запуск точки Wi-Fi (${scripts.startFilename})`
                : `Start Hotspot (${scripts.startFilename})`}
            </button>
            <button
              type="button"
              onClick={() => setScriptTab('stop')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md border whitespace-nowrap cursor-pointer ${
                scriptTab === 'stop'
                  ? 'border-[#1A9FFF] bg-[#DCE8F2] dark:bg-[#1B2838] text-[#1A75B8] dark:text-[#66C0F4]'
                  : 'border-[#C5D2DF] dark:border-[#3A5A75] text-[#4F6070] dark:text-[#9CB0C2]'
              }`}
            >
              {isUk
                ? `Зупинка та відкат (${scripts.stopFilename})`
                : `Stop & Rollback (${scripts.stopFilename})`}
            </button>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void copyText(activeScriptText, scriptTab)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md border border-[#C5D2DF] dark:border-[#3A5A75] text-[#1A75B8] dark:text-[#66C0F4] hover:bg-[#DCE8F2] dark:hover:bg-[#2A475E] whitespace-nowrap cursor-pointer"
            >
              {copiedKey === scriptTab ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              {copiedKey === scriptTab ? (isUk ? 'Готово' : 'Done') : isUk ? 'Копія' : 'Copy'}
            </button>
            <button
              type="button"
              onClick={() => onDownload(activeScriptText, activeScriptFilename)}
              className="steam-btn-primary inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded-md whitespace-nowrap cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              {isUk ? 'Завантажити' : 'Download'}
            </button>
          </div>
        </div>

        <pre className="p-3.5 rounded-lg bg-[#101822] text-[#C7D5E0] text-xs font-mono overflow-x-auto max-h-72 whitespace-pre leading-relaxed">
          {activeScriptText}
        </pre>

        <div className="flex items-start gap-2 text-[11px] text-[#5B6E7F] dark:text-[#8F98A0] leading-relaxed">
          <Info className="w-3.5 h-3.5 mt-0.5 shrink-0 text-[#1A75B8] dark:text-[#66C0F4]" />
          <span>
            {isUk
              ? 'У Windows-версії AdvancedNetworkMaster.exe точка Wi-Fi запускається та зупиняється в один клік напряму через Windows Mobile Hotspot (WinRT), із живим показом підключених клієнтів, окремим шлюзом тільки для Wi-Fi та автоматичним відкатом при закритті програми.'
              : 'Inside AdvancedNetworkMaster.exe on Windows, the Wi-Fi Hotspot starts and stops in one click natively via Windows Mobile Hotspot (WinRT), showing connected clients, isolating the dedicated Hotspot gateway, and rolling back automatically on exit.'}
          </span>
        </div>
      </section>
    </div>
  );
}
