import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  Check,
  ChevronDown,
  Copy,
  Cpu,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  Info,
  KeyRound,
  Lock,
  Monitor,
  Network,
  Pause,
  Play,
  Power,
  Radio,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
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
  buildWifiDriverRollbackScript,
  buildWifiDriverUpdateScript,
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

interface PacketSample {
  ts: string;
  txPps: number;
  rxPps: number;
  txKbps: number;
  rxKbps: number;
  drops: number;
  adapter: string;
}

function formatByteSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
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
  const [copiedKey, setCopiedKey] = useState<'start' | 'stop' | 'summary' | 'sniffer' | null>(null);
  const [manualGwOpen, setManualGwOpen] = useState(false);

  // Hotspot active state & live packet monitor state
  const [hotspotActive, setHotspotActive] = useState(false);
  const [monitorPaused, setMonitorPaused] = useState(false);
  const [pktAdapter, setPktAdapter] = useState<string>('');
  const [sessionTxPkts, setSessionTxPkts] = useState(0);
  const [sessionRxPkts, setSessionRxPkts] = useState(0);
  const [sessionTxBytes, setSessionTxBytes] = useState(0);
  const [sessionRxBytes, setSessionRxBytes] = useState(0);
  const [sessionDrops, setSessionDrops] = useState(0);
  const [curTxPps, setCurTxPps] = useState(0);
  const [curRxPps, setCurRxPps] = useState(0);
  const [curTxKbps, setCurTxKbps] = useState(0);
  const [curRxKbps, setCurRxKbps] = useState(0);
  const [samples, setSamples] = useState<PacketSample[]>([]);
  const prevSnapRef = useRef<{
    ts: number;
    txPkts: number;
    rxPkts: number;
    txBytes: number;
    rxBytes: number;
    drops: number;
  } | null>(null);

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

  const copyText = async (text: string, key: 'start' | 'stop' | 'summary' | 'sniffer') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  // Real-time kernel packet polling while Hotspot Monitor is active
  useEffect(() => {
    if (!hotspotActive || monitorPaused) return;
    let cancelled = false;

    const poll = async () => {
      try {
        const resp = await fetch('/api/hotspot-traffic', { cache: 'no-store' });
        if (!resp.ok || cancelled) return;
        const data = (await resp.json()) as {
          ok: boolean;
          timestamp: number;
          adapter: string;
          rxPackets: number;
          txPackets: number;
          rxBytes: number;
          txBytes: number;
          drops: number;
        };
        if (!data.ok || cancelled) return;

        setPktAdapter(data.adapter || '');
        const prev = prevSnapRef.current;
        if (prev && data.timestamp > prev.ts) {
          const dtSec = Math.max(0.25, (data.timestamp - prev.ts) / 1000);
          const dTxPkts = Math.max(0, data.txPackets - prev.txPkts);
          const dRxPkts = Math.max(0, data.rxPackets - prev.rxPkts);
          const dTxBytes = Math.max(0, data.txBytes - prev.txBytes);
          const dRxBytes = Math.max(0, data.rxBytes - prev.rxBytes);
          const dDrops = Math.max(0, data.drops - prev.drops);

          const txPps = Math.round(dTxPkts / dtSec);
          const rxPps = Math.round(dRxPkts / dtSec);
          const txKbps = Number((dTxBytes / 1024 / dtSec).toFixed(1));
          const rxKbps = Number((dRxBytes / 1024 / dtSec).toFixed(1));

          setCurTxPps(txPps);
          setCurRxPps(rxPps);
          setCurTxKbps(txKbps);
          setCurRxKbps(rxKbps);
          setSessionTxPkts((v) => v + dTxPkts);
          setSessionRxPkts((v) => v + dRxPkts);
          setSessionTxBytes((v) => v + dTxBytes);
          setSessionRxBytes((v) => v + dRxBytes);
          setSessionDrops((v) => v + dDrops);

          const now = new Date();
          const tsStr = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}`;
          setSamples((list) => [
            ...list.slice(-29),
            { ts: tsStr, txPps, rxPps, txKbps, rxKbps, drops: dDrops, adapter: data.adapter },
          ]);
        }

        prevSnapRef.current = {
          ts: data.timestamp,
          txPkts: data.txPackets,
          rxPkts: data.rxPackets,
          txBytes: data.txBytes,
          rxBytes: data.rxBytes,
          drops: data.drops,
        };
      } catch {
        // ignore transient fetch errors
      }
    };

    void poll();
    const timer = window.setInterval(() => {
      void poll();
    }, 1000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [hotspotActive, monitorPaused]);

  const toggleHotspotSession = () => {
    if (!hotspotActive) {
      if (!validation.valid) return;
      prevSnapRef.current = null;
      setMonitorPaused(false);
      setHotspotActive(true);
    } else {
      setHotspotActive(false);
      setCurTxPps(0);
      setCurRxPps(0);
      setCurTxKbps(0);
      setCurRxKbps(0);
      prevSnapRef.current = null;
    }
  };

  const clearPacketMonitor = () => {
    setSessionTxPkts(0);
    setSessionRxPkts(0);
    setSessionTxBytes(0);
    setSessionRxBytes(0);
    setSessionDrops(0);
    setCurTxPps(0);
    setCurRxPps(0);
    setCurTxKbps(0);
    setCurRxKbps(0);
    setSamples([]);
    prevSnapRef.current = null;
  };

  const winPacketMonitorCmd =
    `$a = Get-NetAdapter | Where-Object { $_.InterfaceDescription -like '*Wi-Fi Direct Virtual Adapter*' -and $_.Status -eq 'Up' } | Select-Object -First 1; while ($a) { $s = Get-NetAdapterStatistics -Name $a.Name; Write-Host ("[{0}] TX: {1} pkt ({2:N1} MB) | RX: {3} pkt ({4:N1} MB)" -f (Get-Date -Format 'HH:mm:ss'), $s.SentUnicastPackets, ($s.SentBytes/1MB), $s.ReceivedUnicastPackets, ($s.ReceivedBytes/1MB)); Start-Sleep 1 }`;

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
      {/* Top Primary Power Control Bar + Summary Header Card */}
      <section className="rounded-xl bg-white dark:bg-[#2A475E]/65 border border-[#C5D2DF] dark:border-[#3A5A75]/70 p-5 space-y-4">
        {/* TOP ROW: Primary Enable / Disable Wi-Fi Hotspot button moved to the very top */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[#D7E2EC] dark:border-[#3A5A75]/60">
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              disabled={!hotspotActive && !validation.valid}
              onClick={toggleHotspotSession}
              className={`inline-flex items-center gap-2 px-5 py-2.5 text-sm font-bold rounded-lg border shadow-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 ${
                hotspotActive
                  ? 'bg-red-600 border-red-500 text-white hover:bg-red-700'
                  : 'bg-emerald-600 border-emerald-500 text-white hover:bg-emerald-700'
              }`}
            >
              <Power className="w-4 h-4" />
              {hotspotActive
                ? isUk
                  ? 'Вимкнути точку Wi-Fi'
                  : 'Stop Wi-Fi Hotspot'
                : isUk
                  ? 'Увімкнути точку Wi-Fi'
                  : 'Start Wi-Fi Hotspot'}
            </button>

            <button
              type="button"
              onClick={() => toggleHotspotMaxSecurity(!config.maxSecurity)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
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
              className="px-3 py-2.5 text-xs font-semibold rounded-lg border border-[#C5D2DF] dark:border-[#3A5A75] bg-[#F4F7FA] dark:bg-[#1B2838] text-[#171A21] dark:text-[#C7D5E0] hover:border-[#1A9FFF] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {isUk
                ? `Підхопити VPN (${vpnProtocol.toUpperCase()})`
                : `Sync VPN (${vpnProtocol.toUpperCase()})`}
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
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
              className="steam-btn-primary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-md disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              {isUk ? 'Скрипт запуску' : 'Start script'}
            </button>
          </div>
        </div>

        {/* Status summary row */}
        <div className="flex items-start gap-3.5 min-w-0">
          <div className="w-10 h-10 rounded-lg bg-[#DCE8F2] dark:bg-[#1B2838] border border-[#C5D2DF] dark:border-[#3A5A75] flex items-center justify-center shrink-0">
            <Radio
              className={`w-5 h-5 ${
                hotspotActive ? 'text-emerald-600 dark:text-emerald-400' : 'text-[#1A75B8] dark:text-[#66C0F4]'
              }`}
            />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-semibold text-[#171A21] dark:text-white">
                {isUk
                  ? 'Точка Wi-Fi доступу з ізольованим VPN та окремим шлюзом'
                  : 'Isolated VPN Wi-Fi Hotspot with Dedicated Gateway'}
              </h2>
              <span
                className={`text-[11px] font-mono font-semibold ${
                  hotspotActive ? 'text-emerald-600 dark:text-emerald-400' : 'text-[#5B6E7F] dark:text-[#8F98A0]'
                }`}
              >
                {hotspotActive
                  ? isUk
                    ? '● АКТИВНА'
                    : '● ACTIVE'
                  : isUk
                    ? '○ ВИМКНЕНО'
                    : '○ STOPPED'}
              </span>
            </div>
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
                    ? `Ізольований канал: ${
                        config.vpnSource === 'tor'
                          ? 'Tor Proxy'
                          : config.vpnSource === 'singbox'
                            ? 'sing-box'
                            : config.vpnSource === 'custom-adapter'
                              ? config.vpnAdapterName || 'Windows VPN'
                              : 'Windows VPN Split-Tunnel'
                      }`
                    : `Isolated channel: ${
                        config.vpnSource === 'tor'
                          ? 'Tor Proxy'
                          : config.vpnSource === 'singbox'
                            ? 'sing-box'
                            : config.vpnSource === 'custom-adapter'
                              ? config.vpnAdapterName || 'Windows VPN'
                              : 'Windows VPN Split-Tunnel'
                      }`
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

        {/* 3-Stage Isolated Architecture Pipeline */}
        <div className="pt-3 border-t border-[#D7E2EC] dark:border-[#3A5A75]/60 grid grid-cols-1 md:grid-cols-[1fr_auto_1fr_auto_1fr] items-stretch gap-2.5">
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

      {/* Compact Live Hotspot Packet & Data Monitor Window */}
      <section className="rounded-xl bg-white dark:bg-[#2A475E]/65 border border-[#C5D2DF] dark:border-[#3A5A75]/70 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Activity
              className={`w-4 h-4 shrink-0 ${
                hotspotActive && !monitorPaused
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-[#1A75B8] dark:text-[#66C0F4]'
              }`}
            />
            <h3 className="text-xs font-semibold text-[#171A21] dark:text-white truncate">
              {isUk ? 'Відстеження пакетів даних точки доступу Wi-Fi' : 'Wi-Fi Hotspot Live Packet Monitor'}
            </h3>
            {pktAdapter && (
              <span className="text-[11px] font-mono text-[#5B6E7F] dark:text-[#8F98A0]">
                ({pktAdapter})
              </span>
            )}
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => void copyText(winPacketMonitorCmd, 'sniffer')}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded-md border border-[#C5D2DF] dark:border-[#3A5A75] text-[#1A75B8] dark:text-[#66C0F4] hover:bg-[#DCE8F2] dark:hover:bg-[#1B2838] transition-colors cursor-pointer"
            >
              {copiedKey === 'sniffer' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
              {copiedKey === 'sniffer'
                ? isUk
                  ? 'Скопійовано'
                  : 'Copied'
                : isUk
                  ? 'PowerShell монітор'
                  : 'PowerShell monitor'}
            </button>
            <button
              type="button"
              disabled={!hotspotActive}
              onClick={() => setMonitorPaused((p) => !p)}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded-md border border-[#C5D2DF] dark:border-[#3A5A75] bg-[#F4F7FA] dark:bg-[#1B2838] text-[#171A21] dark:text-[#C7D5E0] hover:border-[#1A9FFF] disabled:opacity-40 cursor-pointer"
            >
              {monitorPaused ? <Play className="w-3 h-3" /> : <Pause className="w-3 h-3" />}
              {monitorPaused ? (isUk ? 'Продовжити' : 'Resume') : isUk ? 'Пауза' : 'Pause'}
            </button>
            <button
              type="button"
              onClick={clearPacketMonitor}
              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded-md border border-[#C5D2DF] dark:border-[#3A5A75] bg-[#F4F7FA] dark:bg-[#1B2838] text-[#5B6E7F] dark:text-[#8F98A0] hover:text-red-500 cursor-pointer"
              title={isUk ? 'Очистити журнал пакетів' : 'Clear packet log'}
            >
              <Trash2 className="w-3 h-3" />
            </button>
          </div>
        </div>

        {/* 4 Compact Live Packet Counters */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 font-mono tabular-nums">
          <div className="rounded-lg bg-[#F4F7FA] dark:bg-[#101822]/90 border border-[#D7E2EC] dark:border-[#3A5A75]/70 px-3 py-2">
            <div className="flex items-center gap-1 text-[10px] text-[#5B6E7F] dark:text-[#8F98A0]">
              <ArrowUpRight className="w-3 h-3 text-emerald-500" />
              {isUk ? 'РОЗДАНО (TX)' : 'SENT (TX)'}
            </div>
            <div className="mt-0.5 text-sm font-bold text-emerald-700 dark:text-emerald-400">
              {curTxPps} pkt/s · {curTxKbps} KB/s
            </div>
            <div className="text-[10px] text-[#5B6E7F] dark:text-[#8F98A0]">
              {sessionTxPkts.toLocaleString()} pkt · {formatByteSize(sessionTxBytes)}
            </div>
          </div>

          <div className="rounded-lg bg-[#F4F7FA] dark:bg-[#101822]/90 border border-[#D7E2EC] dark:border-[#3A5A75]/70 px-3 py-2">
            <div className="flex items-center gap-1 text-[10px] text-[#5B6E7F] dark:text-[#8F98A0]">
              <ArrowDownLeft className="w-3 h-3 text-sky-500" />
              {isUk ? 'ОТРИМАНО (RX)' : 'RECEIVED (RX)'}
            </div>
            <div className="mt-0.5 text-sm font-bold text-[#1A75B8] dark:text-[#66C0F4]">
              {curRxPps} pkt/s · {curRxKbps} KB/s
            </div>
            <div className="text-[10px] text-[#5B6E7F] dark:text-[#8F98A0]">
              {sessionRxPkts.toLocaleString()} pkt · {formatByteSize(sessionRxBytes)}
            </div>
          </div>

          <div className="rounded-lg bg-[#F4F7FA] dark:bg-[#101822]/90 border border-[#D7E2EC] dark:border-[#3A5A75]/70 px-3 py-2">
            <div className="text-[10px] text-[#5B6E7F] dark:text-[#8F98A0]">
              {isUk ? 'ВСЬОГО ЗА СЕСІЮ' : 'SESSION TOTAL'}
            </div>
            <div className="mt-0.5 text-sm font-bold text-[#171A21] dark:text-white">
              {formatByteSize(sessionTxBytes + sessionRxBytes)}
            </div>
            <div className="text-[10px] text-[#5B6E7F] dark:text-[#8F98A0]">
              {(sessionTxPkts + sessionRxPkts).toLocaleString()} {isUk ? 'пакетів' : 'packets'}
            </div>
          </div>

          <div className="rounded-lg bg-[#F4F7FA] dark:bg-[#101822]/90 border border-[#D7E2EC] dark:border-[#3A5A75]/70 px-3 py-2">
            <div className="text-[10px] text-[#5B6E7F] dark:text-[#8F98A0]">
              {isUk ? 'ВТРАТИ / ШЛЮЗ' : 'DROPS / GATEWAY'}
            </div>
            <div
              className={`mt-0.5 text-sm font-bold ${
                sessionDrops > 0 ? 'text-amber-600 dark:text-amber-400' : 'text-[#171A21] dark:text-white'
              }`}
            >
              {sessionDrops} {isUk ? 'втрачено' : 'dropped'}
            </div>
            <div className="text-[10px] text-[#5B6E7F] dark:text-[#8F98A0] truncate">
              {effectiveConfig.gatewayIp}
              {isProxyVpn ? `:${effectiveConfig.proxyPort}` : ''}
            </div>
          </div>
        </div>

        {/* Mini Sparkline + Compact 5-Line Real Packet Log */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-stretch">
          {/* Mini TX/RX Activity Sparkline */}
          <div className="lg:col-span-4 rounded-lg bg-[#101822] border border-[#2A475E] p-2.5 flex flex-col justify-between">
            <div className="flex items-center justify-between text-[10px] font-mono text-[#8F98A0] mb-1">
              <span>{isUk ? 'Графік пакетів (30с)' : 'Packet rate (30s)'}</span>
              <span>
                <span className="text-emerald-400">TX</span> / <span className="text-sky-400">RX</span>
              </span>
            </div>
            <div className="h-16 flex items-end gap-[2px]">
              {(() => {
                const maxPps = Math.max(10, ...samples.map((s) => Math.max(s.txPps, s.rxPps)));
                const padded: Array<PacketSample | null> = [
                  ...Array(Math.max(0, 30 - samples.length)).fill(null),
                  ...samples.slice(-30),
                ];
                return padded.map((s, idx) => {
                  const txH = s ? Math.max(4, Math.round((s.txPps / maxPps) * 100)) : 3;
                  const rxH = s ? Math.max(4, Math.round((s.rxPps / maxPps) * 100)) : 3;
                  return (
                    <div key={idx} className="flex-1 h-full flex items-end gap-[1px]">
                      <div
                        className="flex-1 rounded-t-[1px] bg-emerald-500/80"
                        style={{ height: `${txH}%` }}
                      />
                      <div
                        className="flex-1 rounded-t-[1px] bg-sky-400/75"
                        style={{ height: `${rxH}%` }}
                      />
                    </div>
                  );
                });
              })()}
            </div>
          </div>

          {/* Compact Timestamped Packet Stream */}
          <div className="lg:col-span-8 rounded-lg bg-[#0D141C] border border-[#2A475E] p-2.5 h-[100px] overflow-y-auto font-mono text-[11px] leading-relaxed text-[#B8C7D4]">
            {samples.length === 0 ? (
              <div className="h-full flex items-center justify-center text-[#6A7D8E] text-center px-2">
                {hotspotActive
                  ? isUk
                    ? 'Зчитування лічильників пакетів інтерфейсу...'
                    : 'Reading live interface packet counters...'
                  : isUk
                    ? 'Натисніть «Увімкнути точку Wi-Fi» вгорі, щоб запустити відстеження пакетів даних у реальному часі.'
                    : 'Click "Start Wi-Fi Hotspot" above to start real-time packet tracking.'}
              </div>
            ) : (
              [...samples]
                .reverse()
                .slice(0, 20)
                .map((s, idx) => (
                  <div key={`${s.ts}-${idx}`} className="flex flex-wrap items-center gap-x-2 text-[10.5px]">
                    <span className="text-[#66C0F4]">[{s.ts}]</span>
                    <span className="text-emerald-400">
                      TX +{s.txPps} pkt ({s.txKbps} KB/s)
                    </span>
                    <span className="text-sky-400">
                      RX +{s.rxPps} pkt ({s.rxKbps} KB/s)
                    </span>
                    <span className="text-[#8F98A0]">
                      GW {effectiveConfig.gatewayIp} · Drop {s.drops}
                    </span>
                  </div>
                ))
            )}
          </div>
        </div>
      </section>

      {/* Wi-Fi Adapter Driver Manager & SoftAP Compatibility Card */}
      {targetOS === 'windows' && (
        <section className="rounded-xl bg-white dark:bg-[#2A475E]/65 border border-[#C5D2DF] dark:border-[#3A5A75]/70 p-4 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="flex items-start gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-lg bg-[#DCE8F2] dark:bg-[#1B2838] border border-[#C5D2DF] dark:border-[#3A5A75] flex items-center justify-center shrink-0 mt-0.5">
                <Cpu className="w-4 h-4 text-[#1A75B8] dark:text-[#66C0F4]" />
              </div>
              <div className="min-w-0">
                <h3 className="text-xs font-semibold text-[#171A21] dark:text-white">
                  {isUk
                    ? 'Драйвер мережевого Wi-Fi адаптера та SoftAP (3-режимний запуск)'
                    : 'Wi-Fi Adapter Driver Manager & 3-Engine SoftAP'}
                </h3>
                <p className="mt-0.5 text-[11px] text-[#4F6070] dark:text-[#B8C7D4] leading-snug">
                  {isUk
                    ? 'Створює повний бекап поточного драйвера, оновлює через Windows Update / .CAB/.INF, застосовує SoftAP NDIS-тюнінг (для Intel 7260 тощо) та дозволяє в 1 клік відкотитись до оригінального драйвера.'
                    : 'Backs up your original driver, checks Windows Update / .CAB/.INF packages, applies SoftAP NDIS tuning (e.g. Intel 7260), and rolls back to the original driver in 1 click.'}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() =>
                  onDownload(
                    buildWifiDriverUpdateScript(effectiveConfig.wifiAdapter),
                    'update_optimize_wifi_driver.ps1'
                  )
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md bg-cyan-700 hover:bg-cyan-800 text-white border border-cyan-500 transition-colors whitespace-nowrap cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                {isUk ? 'Оновити / оптимізувати драйвер' : 'Update & Optimize Driver'}
              </button>
              <button
                type="button"
                onClick={() =>
                  onDownload(
                    buildWifiDriverRollbackScript(effectiveConfig.wifiAdapter),
                    'rollback_wifi_driver.ps1'
                  )
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md bg-amber-700 hover:bg-amber-800 text-white border border-amber-500 transition-colors whitespace-nowrap cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                {isUk ? 'Відкотити до оригінального' : 'Rollback to Original'}
              </button>
              <a
                href="https://www.catalog.update.microsoft.com/Search.aspx?q=Intel+-+net+-+18.33.17.1"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium rounded-md border border-[#C5D2DF] dark:border-[#3A5A75] bg-[#F4F7FA] dark:bg-[#1B2838] text-[#1A75B8] dark:text-[#66C0F4] hover:border-[#1A9FFF] whitespace-nowrap"
              >
                <ExternalLink className="w-3 h-3" />
                {isUk ? 'Intel 7260 (18.33.17.1 WHQL)' : 'Intel 7260 (18.33.17.1 WHQL)'}
              </a>
            </div>
          </div>
          <div className="rounded-lg bg-[#F4F7FA] dark:bg-[#101822]/85 border border-[#D7E2EC] dark:border-[#3A5A75]/60 px-3 py-2 text-[11px] text-[#4F6070] dark:text-[#9CB0C2] leading-relaxed">
            {isUk
              ? 'У Windows 11 перевірка підписів ядра (DSE/HVCI) блокує самопідписані .sys-драйвери, тому у Windows-додатку реалізовано 3-рівневий запуск SoftAP (1. Mobile Hotspot → 2. Wi-Fi Direct Legacy SoftAP в обхід icssvc → 3. Legacy Hosted Network) + безпечний NDIS-тюнінг і встановлення офіційних WHQL-пакетів (.CAB/.INF) із повним відкатом.'
              : 'Windows 11 Kernel-Mode Code Signing (DSE/HVCI) blocks unsigned custom .sys drivers, so the Windows desktop app combines a 3-engine SoftAP cascade (1. Mobile Hotspot → 2. Wi-Fi Direct Legacy SoftAP bypassing icssvc → 3. Legacy Hosted Network) with safe NDIS tuning, signed WHQL .CAB/.INF installs, and 1-click rollback.'}
          </div>
        </section>
      )}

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
