import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Check,
  Copy,
  Eye,
  EyeOff,
  Loader2,
  Maximize2,
  Minimize2,
  Monitor,
  Pencil,
  Printer,
  Radar,
  RefreshCw,
  RotateCcw,
  Shield,
  ShieldCheck,
  Smartphone,
  Square,
  Star,
  Terminal,
  Wifi,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { Lang, UI_TEXT } from '../i18n';
import { NetworkConfig, NetworkPrinter, TargetOS } from '../types';
import {
  COMMON_CIDR_OPTIONS,
  calculateSubnet,
  checkPrinterSubnetWarning,
  cidrToMask,
  isValidIPv4,
} from '../utils/network';
import { getQuickCommands } from '../utils/scriptGenerators';
import { PROTOCOL_DEFAULTS } from '../utils/presets';
import {
  LanDevice,
  PingProbeResult,
  estimateDistanceFromLatency,
  isPhoneDeviceHint,
  probeDeviceHttp,
} from '../utils/networkTools';

interface TopologyViewProps {
  lang: Lang;
  network: NetworkConfig;
  printers: NetworkPrinter[];
  targetOS: TargetOS;
  lanDevices?: LanDevice[];
  deviceNames?: Record<string, string>;
  favoriteDevices?: string[];
  onRenameDevice?: (key: string, nextName: string) => void;
  onToggleFavorite?: (key: string) => void;
  mapZoom?: number;
  onMapZoomChange?: (z: number) => void;
  mapSort?: string;
  onMapSortChange?: (s: string) => void;
  hideLocalIdentity?: boolean;
  onHideLocalIdentityChange?: (v: boolean) => void;
  vpnRouteEnabled?: boolean;
  onVpnRouteEnabledChange?: (v: boolean) => void;
  vpnProfileName?: string;
  onVpnProfileNameChange?: (name: string) => void;
}

type TopoSortMode =
  | 'default'
  | 'favorites'
  | 'distance_asc'
  | 'distance_desc'
  | 'type_pc'
  | 'type_printer'
  | 'type_phone';

interface TopologyNode {
  id: string;
  kind: 'router' | 'pc' | 'printer' | 'phone' | 'device';
  label: string;
  defaultLabel: string;
  ip: string;
  sub: string;
  extra: string;
  mismatch: boolean;
  isFavorite: boolean;
  initialLatencyMs?: number;
}

function buildPingCommand(ip: string, os: TargetOS): string {
  const clean = ip.trim().replace(/[^a-zA-Z0-9._-]/g, '');
  return os === 'windows' ? `ping -n 4 ${clean}` : `ping -c 4 ${clean}`;
}

function getTopoTypeOrder(kind: TopologyNode['kind'], mode: TopoSortMode): number {
  if (mode === 'type_printer') {
    if (kind === 'printer') return 0;
    if (kind === 'pc') return 1;
    if (kind === 'phone') return 2;
    return 3;
  }
  if (mode === 'type_phone') {
    if (kind === 'phone') return 0;
    if (kind === 'pc') return 1;
    if (kind === 'printer') return 2;
    return 3;
  }
  if (kind === 'pc') return 0;
  if (kind === 'printer') return 1;
  if (kind === 'phone') return 2;
  return 3;
}

function isEditableEl(el: EventTarget | null): boolean {
  if (!(el instanceof HTMLElement)) return false;
  const tag = el.tagName.toLowerCase();
  return tag === 'input' || tag === 'textarea' || tag === 'select' || el.isContentEditable;
}

export function TopologyView({
  lang,
  network,
  printers,
  targetOS,
  lanDevices = [],
  deviceNames = {},
  favoriteDevices = [],
  onRenameDevice,
  onToggleFavorite,
  mapZoom: controlledZoom,
  onMapZoomChange,
  mapSort: controlledSort,
  onMapSortChange,
  hideLocalIdentity: controlledHideId,
  onHideLocalIdentityChange,
  vpnRouteEnabled: controlledVpnEnabled,
  onVpnRouteEnabledChange,
  vpnProfileName: controlledVpnName,
  onVpnProfileNameChange,
}: TopologyViewProps) {
  const t = UI_TEXT[lang];
  const isUk = lang === 'uk';
  const [calcIp, setCalcIp] = useState(network.ipAddress || '');
  const [calcMask, setCalcMask] = useState(network.subnetMask || '');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [manualPingIp, setManualPingIp] = useState('');
  const [pingResults, setPingResults] = useState<Record<string, PingProbeResult>>({});
  const [pingingIps, setPingingIps] = useState<Record<string, boolean>>({});
  const [pingingAll, setPingingAll] = useState(false);
  const [pingProgress, setPingProgress] = useState<{ done: number; total: number } | null>(null);
  const canvasRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{
    active: boolean;
    startX: number;
    startY: number;
    scrollLeft: number;
    scrollTop: number;
  }>({ active: false, startX: 0, startY: 0, scrollLeft: 0, scrollTop: 0 });
  const [localZoom, setLocalZoom] = useState(1);
  const zoom = controlledZoom ?? localZoom;
  const setZoom = (valOrFn: number | ((prev: number) => number)) => {
    const next = typeof valOrFn === 'function' ? valOrFn(zoom) : valOrFn;
    if (onMapZoomChange) onMapZoomChange(next);
    else setLocalZoom(next);
  };
  const [spaceHeld, setSpaceHeld] = useState(false);
  const [isPanning, setIsPanning] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [localSortMode, setLocalSortMode] = useState<TopoSortMode>('default');
  const sortMode = (controlledSort as TopoSortMode) || localSortMode;
  const setSortMode = (next: TopoSortMode) => {
    if (onMapSortChange) onMapSortChange(next);
    else setLocalSortMode(next);
  };
  const [isExpanded, setIsExpanded] = useState(false);
  const [renameTarget, setRenameTarget] = useState<{
    key: string;
    defaultName: string;
    value: string;
  } | null>(null);
  const favSet = useMemo(() => new Set(favoriteDevices), [favoriteDevices]);
  const clampZoom = (v: number) => Math.round(Math.min(2, Math.max(0.5, v)) * 20) / 20;
  const [customTargets, setCustomTargets] = useState<string[]>([]);
  const [liveAllActive, setLiveAllActive] = useState(false);
  const [liveIps, setLiveIps] = useState<Record<string, boolean>>({});
  const [pingHistory, setPingHistory] = useState<Record<string, number[]>>({});
  const [pingStats, setPingStats] = useState<Record<string, { sent: number; ok: number }>>({});
  const [localHideId, setLocalHideId] = useState(false);
  const hideLocalIdentity = controlledHideId ?? localHideId;
  const setHideLocalIdentity = (next: boolean) => {
    if (onHideLocalIdentityChange) onHideLocalIdentityChange(next);
    else setLocalHideId(next);
  };
  const [localVpnEnabled, setLocalVpnEnabled] = useState(false);
  const vpnRouteEnabled = controlledVpnEnabled ?? localVpnEnabled;
  const setVpnRouteEnabled = (next: boolean) => {
    if (onVpnRouteEnabledChange) onVpnRouteEnabledChange(next);
    else setLocalVpnEnabled(next);
  };
  const [localVpnName, setLocalVpnName] = useState('');
  const vpnProfileName = controlledVpnName ?? localVpnName;
  const setVpnProfileName = (next: string) => {
    if (onVpnProfileNameChange) onVpnProfileNameChange(next);
    else setLocalVpnName(next);
  };
  const [vpnModalOpen, setVpnModalOpen] = useState(false);
  const [exitIp, setExitIp] = useState<string>('');
  const [checkingExitIp, setCheckingExitIp] = useState(false);
  const liveAllRef = useRef(false);
  const liveIpsRef = useRef<Record<string, boolean>>({});
  const inFlightRef = useRef<Set<string>>(new Set());
  const allNodesRef = useRef<TopologyNode[]>([]);
  const hideIdRef = useRef(false);

  useEffect(() => {
    const el = canvasRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        if (onMapZoomChange) {
          onMapZoomChange(clampZoom((controlledZoom ?? localZoom) + (e.deltaY < 0 ? 0.1 : -0.1)));
        } else {
          setLocalZoom((z) => clampZoom(z + (e.deltaY < 0 ? 0.1 : -0.1)));
        }
      }
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [controlledZoom, localZoom, onMapZoomChange]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space' && !isEditableEl(e.target)) {
        if (!spaceHeld) setSpaceHeld(true);
        if (canvasRef.current && canvasRef.current.matches(':hover')) {
          e.preventDefault();
        }
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        setSpaceHeld(false);
        setIsPanning(false);
        dragRef.current.active = false;
      }
    };
    const onBlur = () => {
      setSpaceHeld(false);
      setIsPanning(false);
      dragRef.current.active = false;
    };
    window.addEventListener('keydown', onKeyDown, { passive: false });
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [spaceHeld]);

  useEffect(() => {
    if (!isExpanded && !vpnModalOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsExpanded(false);
        setVpnModalOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isExpanded, vpnModalOpen]);

  const checkPublicExitIp = async () => {
    setCheckingExitIp(true);
    try {
      const res = await fetch('/api/my-ip', { cache: 'no-store' });
      if (res.ok) {
        const data = (await res.json()) as { ip?: string };
        setExitIp(data.ip || 'unknown');
      } else {
        setExitIp('—');
      }
    } catch {
      setExitIp('—');
    } finally {
      setCheckingExitIp(false);
    }
  };

  useEffect(() => {
    if (vpnModalOpen && !exitIp && !checkingExitIp) {
      void checkPublicExitIp();
    }
  }, [vpnModalOpen]);

  // Seed RTT from already-scanned LAN devices (without overriding live ping results)
  useEffect(() => {
    if (!lanDevices.length) return;
    setPingResults((prev) => {
      let changed = false;
      const next = { ...prev };
      for (const dev of lanDevices) {
        if (dev.ip && dev.latencyMs > 0 && !next[dev.ip]) {
          next[dev.ip] = {
            ip: dev.ip,
            reachable: true,
            latencyMs: dev.latencyMs,
            checkedAt: Date.now(),
          };
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [lanDevices]);

  const subnet = useMemo(() => calculateSubnet(calcIp, calcMask), [calcIp, calcMask]);
  const activePrinters = printers.filter((p) => p.enabled);
  const quickCommands = useMemo(
    () => getQuickCommands(targetOS, network, activePrinters[0] || printers[0]),
    [targetOS, network, activePrinters, printers]
  );

  const copyText = async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
    }
    setCopiedKey(key);
    setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1500);
  };

  const allNodes = useMemo<TopologyNode[]>(() => {
    const list: TopologyNode[] = [];
    const seen = new Set<string>();

    const gw = network.gateway.trim();
    if (gw) {
      seen.add(gw);
      list.push({
        id: 'router',
        kind: 'router',
        defaultLabel: t.routerGateway,
        label: deviceNames['router'] || t.routerGateway,
        ip: gw,
        sub: gw,
        extra: isUk ? 'Базова точка' : 'Reference',
        mismatch: false,
        isFavorite: favSet.has('router'),
      });
    }

    const myIp = network.ipAddress.trim();
    if (!seen.has(myIp || '__ws__')) {
      if (myIp) seen.add(myIp);
      const wsDef = network.adapterName || (isUk ? 'Робоча станція' : 'Workstation');
      list.push({
        id: 'workstation',
        kind: 'pc',
        defaultLabel: wsDef,
        label: hideLocalIdentity
          ? isUk
            ? 'Прихований пристрій'
            : 'Hidden device'
          : deviceNames['workstation'] || wsDef,
        ip: hideLocalIdentity ? '' : myIp,
        sub: hideLocalIdentity
          ? '•••.•••.•••.•••'
          : network.ipMode === 'dhcp'
            ? myIp || t.dhcpAutomatic
            : myIp || '—',
        extra: hideLocalIdentity
          ? isUk
            ? 'IP та ім’я приховано'
            : 'IP & name hidden'
          : network.workgroup
            ? `${t.groupPrefix}: ${network.workgroup}`
            : t.workstation,
        mismatch: false,
        isFavorite: favSet.has('workstation'),
      });
    }

    for (const p of activePrinters) {
      const host = p.host.trim();
      if (!host || seen.has(host)) continue;
      seen.add(host);
      const prKey = `printer-${host.toLowerCase()}`;
      const prDef = p.name || host;
      list.push({
        id: prKey,
        kind: 'printer',
        defaultLabel: prDef,
        label: deviceNames[prKey] || prDef,
        ip: host,
        sub: `${host}:${p.port}`,
        extra: `${PROTOCOL_DEFAULTS[p.protocol].shortLabel}${p.isDefault ? (isUk ? ' · осн.' : ' · def.') : ''}`,
        mismatch: Boolean(checkPrinterSubnetWarning(p, network)),
        isFavorite: favSet.has(prKey),
      });
    }

    for (const d of lanDevices) {
      const ip = d.ip.trim();
      if (!ip || seen.has(ip)) continue;
      seen.add(ip);
      const isPrinter = d.type === 'printer' || d.ports.includes(9100) || d.ports.includes(631) || d.ports.includes(515);
      const isPhone = !isPrinter && (d.type === 'phone' || isPhoneDeviceHint(d.hostname, d.ports));
      const isPc = !isPrinter && !isPhone && (d.type === 'pc' || d.ports.includes(445) || d.ports.includes(3389));
      const lanKey = `lan-${ip.toLowerCase()}`;
      const lanDef = d.hostname && d.hostname !== ip ? d.hostname : ip;
      list.push({
        id: lanKey,
        kind: isPrinter ? 'printer' : isPhone ? 'phone' : isPc ? 'pc' : 'device',
        defaultLabel: lanDef,
        label: deviceNames[lanKey] || lanDef,
        ip,
        sub: ip,
        extra: isPrinter
          ? isUk
            ? 'Принтер'
            : 'Printer'
          : isPhone
            ? isUk
              ? 'Телефон (Phone)'
              : 'Phone'
            : isPc
              ? isUk
                ? 'ПК / SMB'
                : 'PC / SMB'
              : d.type === 'web'
                ? 'Web'
                : d.type === 'ssh'
                  ? 'SSH'
                  : isUk
                    ? 'Пристрій LAN'
                    : 'LAN device',
        mismatch:
          network.ipMode === 'static' &&
          isValidIPv4(ip) &&
          isValidIPv4(network.ipAddress) &&
          Boolean(
            checkPrinterSubnetWarning(
              {
                id: ip,
                name: d.hostname || ip,
                location: '',
                host: ip,
                protocol: 'raw',
                port: 9100,
                queueName: '',
                driver: '',
                isDefault: false,
                testPage: false,
                checkReachability: false,
                enabled: true,
              },
              network
            )
          ),
        isFavorite: favSet.has(lanKey),
        initialLatencyMs: d.latencyMs > 0 ? d.latencyMs : undefined,
      });
    }

    for (const ip of customTargets) {
      if (!ip || seen.has(ip)) continue;
      seen.add(ip);
      const cKey = `custom-${ip.toLowerCase()}`;
      list.push({
        id: cKey,
        kind: 'device',
        defaultLabel: ip,
        label: deviceNames[cKey] || ip,
        ip,
        sub: ip,
        extra: isUk ? 'Перевірка Ping' : 'Ping target',
        mismatch: false,
        isFavorite: favSet.has(cKey),
      });
    }

    return list;
  }, [network, activePrinters, lanDevices, customTargets, t, isUk, deviceNames, favSet, hideLocalIdentity]);

  const getNodeLatencyMs = (node: TopologyNode): number => {
    if (node.kind === 'router') return 0;
    if (!node.ip) return -1;
    const live = pingResults[node.ip];
    if (live) return live.reachable && live.latencyMs !== null ? live.latencyMs : -1;
    if (node.initialLatencyMs && node.initialLatencyMs > 0) return node.initialLatencyMs;
    return -1;
  };

  const sortNodes = (nodes: TopologyNode[], keepRouterFirst: boolean) => {
    if (sortMode === 'default') return nodes;
    const router = keepRouterFirst && sortMode !== 'favorites' ? nodes.filter((n) => n.kind === 'router') : [];
    const rest = keepRouterFirst && sortMode !== 'favorites' ? nodes.filter((n) => n.kind !== 'router') : [...nodes];
    rest.sort((a, b) => {
      if (sortMode === 'favorites') {
        return Number(b.isFavorite) - Number(a.isFavorite);
      }
      if (sortMode === 'distance_asc') {
        const la = getNodeLatencyMs(a);
        const lb = getNodeLatencyMs(b);
        const va = la >= 0 ? la : Number.MAX_SAFE_INTEGER;
        const vb = lb >= 0 ? lb : Number.MAX_SAFE_INTEGER;
        return va - vb;
      }
      if (sortMode === 'distance_desc') {
        const la = getNodeLatencyMs(a);
        const lb = getNodeLatencyMs(b);
        return lb - la;
      }
      return getTopoTypeOrder(a.kind, sortMode) - getTopoTypeOrder(b.kind, sortMode);
    });
    return [...router, ...rest];
  };

  const sortedAllNodes = useMemo(
    () => sortNodes(allNodes, true),
    [allNodes, sortMode, pingResults]
  );

  const endpointNodes = useMemo(
    () => sortedAllNodes.filter((n) => n.kind !== 'router'),
    [sortedAllNodes]
  );

  const legendGroups = useMemo(
    () => ({
      pcList: allNodes.filter((n) => n.kind === 'pc'),
      printerList: allNodes.filter((n) => n.kind === 'printer'),
      phoneList: allNodes.filter((n) => n.kind === 'phone'),
    }),
    [allNodes]
  );

  useEffect(() => {
    allNodesRef.current = allNodes;
  }, [allNodes]);

  useEffect(() => {
    liveAllRef.current = liveAllActive;
  }, [liveAllActive]);

  useEffect(() => {
    liveIpsRef.current = liveIps;
  }, [liveIps]);

  useEffect(() => {
    hideIdRef.current = hideLocalIdentity;
  }, [hideLocalIdentity]);

  const recordPingSample = (ip: string, res: PingProbeResult) => {
    setPingResults((prev) => ({ ...prev, [ip]: res }));
    setPingHistory((prev) => {
      const sample = res.reachable && res.latencyMs !== null ? res.latencyMs : -1;
      const list = [...(prev[ip] || []), sample].slice(-10);
      return { ...prev, [ip]: list };
    });
    setPingStats((prev) => {
      const cur = prev[ip] || { sent: 0, ok: 0 };
      return {
        ...prev,
        [ip]: { sent: cur.sent + 1, ok: cur.ok + (res.reachable ? 1 : 0) },
      };
    });
  };

  const pingDevice = async (ip: string, silent = false) => {
    const clean = ip.trim();
    if (!clean || inFlightRef.current.has(clean)) return;
    inFlightRef.current.add(clean);
    if (!silent) {
      setPingingIps((prev) => ({ ...prev, [clean]: true }));
    }
    try {
      const res = await probeDeviceHttp(clean, 1400);
      recordPingSample(clean, res);
    } finally {
      inFlightRef.current.delete(clean);
      if (!silent) {
        setPingingIps((prev) => {
          const next = { ...prev };
          delete next[clean];
          return next;
        });
      }
    }
  };

  const pingAllDevices = async (silent = false) => {
    const targets = allNodesRef.current
      .filter((n) => !(hideIdRef.current && n.id === 'workstation'))
      .map((n) => n.ip)
      .filter((ip, idx, arr) => Boolean(ip) && arr.indexOf(ip) === idx);
    if (!targets.length || (!silent && pingingAll)) return;
    if (!silent) {
      setPingingAll(true);
      setPingProgress({ done: 0, total: targets.length });
      const busyMap: Record<string, boolean> = {};
      for (const ip of targets) busyMap[ip] = true;
      setPingingIps((prev) => ({ ...prev, ...busyMap }));
    }

    let doneCount = 0;
    await Promise.all(
      targets.map(async (ip) => {
        if (inFlightRef.current.has(ip)) return;
        inFlightRef.current.add(ip);
        try {
          const res = await probeDeviceHttp(ip, 1400);
          recordPingSample(ip, res);
        } finally {
          inFlightRef.current.delete(ip);
          doneCount += 1;
          if (!silent) {
            setPingProgress({ done: doneCount, total: targets.length });
            setPingingIps((prev) => {
              const next = { ...prev };
              delete next[ip];
              return next;
            });
          }
        }
      })
    );
    if (!silent) {
      setPingingAll(false);
      setTimeout(() => setPingProgress(null), 900);
    }
  };

  const ensureCustomTarget = (clean: string) => {
    if (!clean) return;
    setCustomTargets((prev) => {
      if (prev.includes(clean) || allNodesRef.current.some((n) => n.ip === clean)) return prev;
      return [...prev, clean];
    });
  };

  const toggleLiveIp = (ip: string) => {
    const clean = ip.trim();
    if (!clean) return;
    ensureCustomTarget(clean);
    setLiveIps((prev) => {
      const next = { ...prev };
      if (next[clean]) {
        delete next[clean];
      } else {
        next[clean] = true;
        void pingDevice(clean, true);
      }
      return next;
    });
  };

  const toggleLiveAll = () => {
    setLiveAllActive((prev) => {
      const next = !prev;
      if (next) {
        void pingAllDevices(true);
      }
      return next;
    });
  };

  const hasAnyLiveIp = Object.keys(liveIps).length > 0;

  useEffect(() => {
    if (!liveAllActive && !hasAnyLiveIp) return;
    const timer = window.setInterval(() => {
      const targets = new Set<string>();
      if (liveAllRef.current) {
        for (const n of allNodesRef.current) {
          if (n.ip) targets.add(n.ip.trim());
        }
      }
      for (const ip of Object.keys(liveIpsRef.current)) {
        if (liveIpsRef.current[ip]) targets.add(ip.trim());
      }
      targets.forEach((ip) => {
        if (ip) void pingDevice(ip, true);
      });
    }, 1500);
    return () => window.clearInterval(timer);
  }, [liveAllActive, hasAnyLiveIp]);

  const handleManualPing = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = manualPingIp.trim();
    if (!clean) return;
    ensureCustomTarget(clean);
    await pingDevice(clean);
  };

  const getLatencyForNode = (node: TopologyNode): PingProbeResult | null => {
    if (!node.ip) return null;
    if (pingResults[node.ip]) return pingResults[node.ip];
    if (node.initialLatencyMs && node.initialLatencyMs > 0) {
      return {
        ip: node.ip,
        reachable: true,
        latencyMs: node.initialLatencyMs,
        checkedAt: 0,
      };
    }
    return null;
  };

  const shownSvgEndpoints = endpointNodes.slice(0, 6);
  const svgWidth = 880;
  const colCount = Math.max(shownSvgEndpoints.length, 1);
  const spacing = svgWidth / (colCount + 1);
  const nodeWidth = Math.min(186, Math.max(126, spacing - 14));
  const pingableCount = allNodes.filter((n) => Boolean(n.ip)).length;
  const gwResult = network.gateway ? pingResults[network.gateway.trim()] : undefined;

  return (
    <div className="space-y-6">
      <section
        className={
          isExpanded
            ? 'fixed inset-3 sm:inset-5 z-40 rounded-xl bg-white dark:bg-[#1B2838] border border-[#C5D2DF] dark:border-[#3A5A75] overflow-hidden shadow-2xl flex flex-col'
            : 'rounded-xl bg-white dark:bg-[#2A475E]/65 border border-[#C5D2DF] dark:border-[#3A5A75]/70 overflow-hidden'
        }
      >
        <div className="px-6 py-5 border-b border-[#C5D2DF] dark:border-[#3A5A75]/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shrink-0">
          <div>
            <h2 className="text-base font-semibold text-[#171A21] dark:text-white">{t.topologyTitle}</h2>
            <p className="mt-0.5 text-xs text-[#5B6E7F] dark:text-[#8F98A0]">
              {isUk
                ? `Натисніть на пристрій для перевірки Ping · приблизна відстань (≈) оцінюється за затримкою RTT (${shownSvgEndpoints.length})`
                : `Click any device to ping · approximate distance (≈) estimated from RTT latency (${shownSvgEndpoints.length})`}
            </p>
          </div>
          <div className="flex flex-col items-end gap-1.5 shrink-0">
            <div className="flex items-center gap-2.5 flex-wrap">
              {network.ipMode === 'static' && network.subnetMask && (
                <span className="text-xs font-mono tabular-nums text-[#5B6E7F] dark:text-[#8F98A0]">
                  {t.maskLabel}: {network.subnetMask}
                </span>
              )}
              <select
                value={sortMode}
                onChange={(e) => setSortMode(e.target.value as TopoSortMode)}
                title={
                  isUk
                    ? 'Сортувати пристрої за відстанню від роутера або типом'
                    : 'Sort devices by distance from the router or by type'
                }
                aria-label={isUk ? 'Сортування пристроїв' : 'Sort devices'}
                className="px-2 py-1.5 text-[11px] font-medium rounded-md bg-[#F4F7FA] dark:bg-[#101822] border border-[#C5D2DF] dark:border-[#3A5A75] text-[#171A21] dark:text-[#E3ECF3] focus:outline-none focus:border-[#66C0F4] cursor-pointer"
              >
                <option value="default">{isUk ? 'Сортування: За замовч.' : 'Sort: Default'}</option>
                <option value="favorites">{isUk ? '★ Вибрані спочатку' : '★ Favorites first'}</option>
                <option value="distance_asc">{isUk ? 'Відстань: ближче → далі' : 'Distance: Nearest'}</option>
                <option value="distance_desc">{isUk ? 'Відстань: далі → ближче' : 'Distance: Farthest'}</option>
                <option value="type_pc">{isUk ? 'Тип: PC → Printer → Phone' : 'Type: PC → Printer → Phone'}</option>
                <option value="type_printer">{isUk ? 'Тип: Printer → PC → Phone' : 'Type: Printer → PC → Phone'}</option>
                <option value="type_phone">{isUk ? 'Тип: Phone → PC → Printer' : 'Type: Phone → PC → Printer'}</option>
              </select>
              <button
                type="button"
                onClick={() => void pingAllDevices(false)}
                disabled={pingingAll || pingableCount === 0}
                title={
                  isUk
                    ? 'Одноразово перевірити доступність і затримку всіх пристроїв'
                    : 'Run a one-shot ping for all devices on the diagram'
                }
                className="steam-btn-primary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md disabled:opacity-50 whitespace-nowrap cursor-pointer"
              >
                {pingingAll ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Activity className="w-3.5 h-3.5" />
                )}
                {isUk ? 'Пінг усіх' : 'Ping all'}
              </button>
              <button
                type="button"
                onClick={toggleLiveAll}
                disabled={!liveAllActive && pingableCount === 0}
                title={
                  liveAllActive
                    ? isUk
                      ? 'Зупинити постійний динамічний Ping усіх пристроїв'
                      : 'Stop continuous dynamic Ping for all devices'
                    : isUk
                      ? 'Запустити постійний динамічний Ping усіх пристроїв у реальному часі'
                      : 'Start continuous dynamic real-time Ping for all devices'
                }
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md border whitespace-nowrap transition-colors disabled:opacity-50 cursor-pointer ${
                  liveAllActive
                    ? 'bg-rose-600 hover:bg-rose-700 border-rose-500 text-white'
                    : 'bg-emerald-600/15 hover:bg-emerald-600/25 border-emerald-500/50 text-emerald-700 dark:text-emerald-300'
                }`}
              >
                {liveAllActive ? (
                  <>
                    <Square className="w-3 h-3 fill-current" />
                    {isUk ? 'Стоп (усі)' : 'Stop (all)'}
                  </>
                ) : (
                  <>
                    <span className="w-2 h-2 rounded-full bg-emerald-500" />
                    {isUk ? 'Динам. пінг усіх' : 'Live ping all'}
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => setHideLocalIdentity(!hideLocalIdentity)}
                aria-pressed={hideLocalIdentity}
                title={
                  hideLocalIdentity
                    ? isUk
                      ? 'Вимкнути приховування власного IP та імені пристрою'
                      : 'Show local device IP and hostname again'
                    : isUk
                      ? 'Приховати IP та ім’я цього пристрою на схемах, у таблиці та виключити власний IP із масового Ping'
                      : 'Hide local device IP and hostname across diagrams/tables and exclude self-IP from bulk Ping'
                }
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded-md border whitespace-nowrap transition-colors cursor-pointer ${
                  hideLocalIdentity
                    ? 'bg-indigo-600 hover:bg-indigo-700 border-indigo-500 text-white'
                    : 'bg-[#F4F7FA] hover:bg-[#DCE8F2] dark:bg-[#101822] dark:hover:bg-[#2A475E] border-[#C5D2DF] dark:border-[#3A5A75] text-[#171A21] dark:text-[#E3ECF3]'
                }`}
              >
                {hideLocalIdentity ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                {hideLocalIdentity
                  ? isUk
                    ? 'IP приховано'
                    : 'IP hidden'
                  : isUk
                    ? 'Сховати мій IP'
                    : 'Hide my IP'}
              </button>
              <button
                type="button"
                onClick={() => setVpnModalOpen(true)}
                title={
                  isUk
                    ? 'Перенаправити трафік через VPN: статус, перевірка зовнішнього IP та готові команди повного тунелю'
                    : 'Route traffic via VPN: status, external exit IP check, and full-tunnel routing commands'
                }
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded-md border whitespace-nowrap transition-colors cursor-pointer ${
                  vpnRouteEnabled
                    ? 'bg-emerald-600 hover:bg-emerald-700 border-emerald-500 text-white'
                    : 'bg-[#F4F7FA] hover:bg-[#DCE8F2] dark:bg-[#101822] dark:hover:bg-[#2A475E] border-[#C5D2DF] dark:border-[#3A5A75] text-[#1A75B8] dark:text-[#66C0F4]'
                }`}
              >
                {vpnRouteEnabled ? (
                  <ShieldCheck className="w-3.5 h-3.5" />
                ) : (
                  <Shield className="w-3.5 h-3.5" />
                )}
                {vpnRouteEnabled
                  ? isUk
                    ? 'VPN: ON'
                    : 'VPN: ON'
                  : isUk
                    ? 'Через VPN'
                    : 'Via VPN'}
              </button>
              <button
                type="button"
                onClick={() => setIsExpanded((v) => !v)}
                title={
                  isExpanded
                    ? isUk
                      ? 'Згорнути вікно схеми (Esc)'
                      : 'Collapse diagram window (Esc)'
                    : isUk
                      ? 'Збільшити вікно схеми'
                      : 'Expand diagram window'
                }
                aria-label={isExpanded ? (isUk ? 'Згорнути схему' : 'Collapse diagram') : (isUk ? 'Збільшити схему' : 'Expand diagram')}
                className="inline-flex items-center justify-center p-1.5 rounded-md bg-[#F4F7FA] hover:bg-[#DCE8F2] dark:bg-[#101822] dark:hover:bg-[#2A475E] border border-[#C5D2DF] dark:border-[#3A5A75] text-[#1A75B8] dark:text-[#66C0F4] transition-colors shrink-0 cursor-pointer"
              >
                {isExpanded ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
              </button>
            </div>
            {pingProgress && (
              <div className="w-full max-w-[210px] space-y-0.5">
                <div className="h-1.5 w-full rounded-full bg-[#DCE5EE] dark:bg-[#101822] overflow-hidden">
                  <div
                    className="h-full bg-[#1A9FFF] dark:bg-[#66C0F4] transition-all duration-150"
                    style={{
                      width: `${Math.round((pingProgress.done / Math.max(1, pingProgress.total)) * 100)}%`,
                    }}
                  />
                </div>
                <div className="text-[10px] font-mono tabular-nums text-right text-[#5B6E7F] dark:text-[#8F98A0]">
                  {pingProgress.done}/{pingProgress.total} ({Math.round((pingProgress.done / Math.max(1, pingProgress.total)) * 100)}%)
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Top Legend strip: PC, Printer, Phone with device names */}
        <div className="px-6 py-2.5 border-b border-[#C5D2DF]/80 dark:border-[#3A5A75]/60 bg-[#F0F4F8] dark:bg-[#111B27] flex flex-wrap items-center gap-x-5 gap-y-2 text-[11px]">
          <div className="flex items-center gap-1.5 flex-wrap min-w-0">
            <span className="inline-flex items-center gap-1 font-semibold text-[#4C6B22] dark:text-[#A4D007] shrink-0">
              <Monitor className="w-3.5 h-3.5" />
              PC ({legendGroups.pcList.length}):
            </span>
            {legendGroups.pcList.length > 0 ? (
              legendGroups.pcList.map((n) => (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => setSelectedId(n.id)}
                  className={`px-1.5 py-0.5 rounded font-mono transition-colors cursor-pointer ${
                    selectedId === n.id
                      ? 'bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-300 ring-1 ring-amber-400'
                      : 'text-[#3D4E5E] dark:text-[#C7D5E0] hover:bg-[#DCE8F2] dark:hover:bg-[#2A475E]'
                  }`}
                >
                  {n.isFavorite ? '★ ' : ''}
                  {n.label}
                </button>
              ))
            ) : (
              <span className="text-[#8FA3B5]">—</span>
            )}
          </div>

          <div className="flex items-center gap-1.5 flex-wrap min-w-0">
            <span className="inline-flex items-center gap-1 font-semibold text-[#1A75B8] dark:text-[#66C0F4] shrink-0">
              <Printer className="w-3.5 h-3.5" />
              Printer ({legendGroups.printerList.length}):
            </span>
            {legendGroups.printerList.length > 0 ? (
              legendGroups.printerList.map((n) => (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => setSelectedId(n.id)}
                  className={`px-1.5 py-0.5 rounded font-mono transition-colors cursor-pointer ${
                    selectedId === n.id
                      ? 'bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-300 ring-1 ring-amber-400'
                      : 'text-[#3D4E5E] dark:text-[#C7D5E0] hover:bg-[#DCE8F2] dark:hover:bg-[#2A475E]'
                  }`}
                >
                  {n.isFavorite ? '★ ' : ''}
                  {n.label}
                </button>
              ))
            ) : (
              <span className="text-[#8FA3B5]">—</span>
            )}
          </div>

          <div className="flex items-center gap-1.5 flex-wrap min-w-0">
            <span className="inline-flex items-center gap-1 font-semibold text-violet-700 dark:text-violet-400 shrink-0">
              <Smartphone className="w-3.5 h-3.5" />
              Phone ({legendGroups.phoneList.length}):
            </span>
            {legendGroups.phoneList.length > 0 ? (
              legendGroups.phoneList.map((n) => (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => setSelectedId(n.id)}
                  className={`px-1.5 py-0.5 rounded font-mono transition-colors cursor-pointer ${
                    selectedId === n.id
                      ? 'bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-300 ring-1 ring-amber-400'
                      : 'text-[#3D4E5E] dark:text-[#C7D5E0] hover:bg-[#DCE8F2] dark:hover:bg-[#2A475E]'
                  }`}
                >
                  {n.isFavorite ? '★ ' : ''}
                  {n.label}
                </button>
              ))
            ) : (
              <span className="text-[#8FA3B5]">—</span>
            )}
          </div>
        </div>

        <div
          ref={canvasRef}
          onMouseDown={(e) => {
            if (!spaceHeld || e.button !== 0) return;
            const el = canvasRef.current;
            if (!el) return;
            e.preventDefault();
            dragRef.current = {
              active: true,
              startX: e.clientX,
              startY: e.clientY,
              scrollLeft: el.scrollLeft,
              scrollTop: el.scrollTop,
            };
            setIsPanning(true);
          }}
          onMouseMove={(e) => {
            if (!dragRef.current.active || !canvasRef.current) return;
            canvasRef.current.scrollLeft =
              dragRef.current.scrollLeft - (e.clientX - dragRef.current.startX);
            canvasRef.current.scrollTop =
              dragRef.current.scrollTop - (e.clientY - dragRef.current.startY);
          }}
          onMouseUp={() => {
            dragRef.current.active = false;
            setIsPanning(false);
          }}
          onMouseLeave={() => {
            dragRef.current.active = false;
            setIsPanning(false);
          }}
          className={`p-6 overflow-auto select-none ${
            isExpanded ? 'flex-1 min-h-0' : 'resize-y min-h-[260px] max-h-[82vh]'
          } ${isPanning ? 'cursor-grabbing' : spaceHeld ? 'cursor-grab' : ''}`}
        >
          <svg
            viewBox={`0 0 ${svgWidth} 330`}
            className="h-auto mx-auto transition-all duration-100"
            style={{
              width: `${Math.round(zoom * 100)}%`,
              minWidth: `${Math.round(680 * zoom)}px`,
            }}
            role="img"
            aria-label={t.topologyTitle}
          >
            <line
              x1={svgWidth / 2}
              y1={82}
              x2={svgWidth / 2}
              y2={122}
              className="stroke-slate-300 dark:stroke-[#3A5A75]"
              strokeWidth="2"
            />

            {/* Router / Gateway box */}
            <g
              className={network.gateway ? 'cursor-pointer' : ''}
              onClick={() => {
                if (spaceHeld) return;
                setSelectedId('router');
                if (network.gateway) void pingDevice(network.gateway);
              }}
              onDoubleClick={(e) => {
                e.stopPropagation();
                setRenameTarget({
                  key: 'router',
                  defaultName: t.routerGateway,
                  value: deviceNames['router'] || t.routerGateway,
                });
              }}
            >
              <rect
                x={svgWidth / 2 - 122}
                y={14}
                width={244}
                height={68}
                rx={10}
                className={
                  gwResult?.reachable
                    ? 'fill-emerald-50/80 dark:fill-[#171A21] stroke-emerald-500'
                    : gwResult && !gwResult.reachable
                      ? 'fill-amber-50/80 dark:fill-[#171A21] stroke-amber-500'
                      : 'fill-slate-50 dark:fill-[#171A21] stroke-slate-300 dark:stroke-[#66C0F4]/60'
                }
                strokeWidth="1.5"
              />
              {selectedId === 'router' && (
                <rect
                  x={svgWidth / 2 - 125}
                  y={11}
                  width={250}
                  height={74}
                  rx={12}
                  fill="none"
                  className="stroke-amber-500 dark:stroke-amber-400"
                  strokeWidth="2.5"
                />
              )}
              <text
                x={svgWidth / 2 - 8}
                y={36}
                textAnchor="middle"
                className="fill-slate-900 dark:fill-slate-100 text-[12px] font-semibold"
              >
                {(deviceNames['router'] || t.routerGateway).slice(0, 22)}
              </text>
              <text
                x={svgWidth / 2 + 104}
                y={36}
                textAnchor="middle"
                className={`text-[14px] cursor-pointer select-none ${
                  favSet.has('router')
                    ? 'fill-amber-500 dark:fill-amber-400'
                    : 'fill-slate-400 hover:fill-amber-500'
                }`}
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleFavorite?.('router');
                }}
              >
                <title>
                  {favSet.has('router')
                    ? isUk
                      ? 'Прибрати з вибраних'
                      : 'Remove from favorites'
                    : isUk
                      ? 'Додати у вибрані'
                      : 'Add to favorites'}
                </title>
                {favSet.has('router') ? '★' : '☆'}
              </text>
              <text
                x={svgWidth / 2}
                y={54}
                textAnchor="middle"
                className="fill-slate-500 dark:fill-slate-300 text-[11px]"
                style={{ fontFamily: 'JetBrains Mono, monospace' }}
              >
                {network.gateway || (network.ipMode === 'dhcp' ? t.dhcpServer : t.noGateway)}
              </text>
              <text
                x={svgWidth / 2}
                y={71}
                textAnchor="middle"
                className={
                  gwResult?.reachable
                    ? 'fill-emerald-700 dark:fill-emerald-400 text-[10px] font-medium'
                    : 'fill-slate-500 dark:fill-[#66C0F4] text-[10px]'
                }
              >
                {network.gateway && pingingIps[network.gateway]
                  ? 'Ping…'
                  : gwResult?.reachable && gwResult.latencyMs !== null
                    ? `${isUk ? '0 м (база)' : '0 m (base)'} · ${gwResult.latencyMs} ms`
                    : gwResult && !gwResult.reachable
                      ? `${isUk ? '0 м (база) · таймаут' : '0 m (base) · timeout'}`
                      : isUk
                        ? '0 м (базова точка)'
                        : '0 m (reference)'}
              </text>
              {vpnRouteEnabled && (
                <g>
                  <rect
                    x={svgWidth / 2 - 208}
                    y={31}
                    width={74}
                    height={26}
                    rx={6}
                    className="fill-emerald-600/20 stroke-emerald-500"
                    strokeWidth="1.2"
                  />
                  <text
                    x={svgWidth / 2 - 171}
                    y={48}
                    textAnchor="middle"
                    className="fill-emerald-700 dark:fill-emerald-300 text-[10px] font-bold"
                  >
                    VPN ON
                  </text>
                  <line
                    x1={svgWidth / 2 - 134}
                    y1={44}
                    x2={svgWidth / 2 - 122}
                    y2={44}
                    className="stroke-emerald-500"
                    strokeWidth="1.5"
                    strokeDasharray="3 3"
                  />
                </g>
              )}
            </g>

            {(network.dnsPrimary || network.dnsSecondary) && (
              <>
                <line
                  x1={svgWidth / 2 + 122}
                  y1={48}
                  x2={svgWidth / 2 + 185}
                  y2={48}
                  className="stroke-slate-300 dark:stroke-[#3A5A75]"
                  strokeWidth="1.5"
                  strokeDasharray="4 4"
                />
                <rect
                  x={svgWidth / 2 + 185}
                  y={24}
                  width={185}
                  height={48}
                  rx={8}
                  className="fill-white dark:fill-[#171A21]/60 stroke-slate-200 dark:stroke-slate-700"
                  strokeWidth="1"
                />
                <text
                  x={svgWidth / 2 + 277}
                  y={44}
                  textAnchor="middle"
                  className="fill-slate-600 dark:fill-slate-300 text-[10px] font-medium"
                >
                  {t.dnsLabel}
                </text>
                <text
                  x={svgWidth / 2 + 277}
                  y={60}
                  textAnchor="middle"
                  className="fill-slate-500 dark:fill-slate-400 text-[10.5px]"
                  style={{ fontFamily: 'JetBrains Mono, monospace' }}
                >
                  {[network.dnsPrimary, network.dnsSecondary].filter(Boolean).join(' · ')}
                </text>
              </>
            )}

            <rect
              x={110}
              y={122}
              width={svgWidth - 220}
              height={34}
              rx={8}
              className="fill-slate-100 dark:fill-[#2A475E] stroke-slate-300 dark:stroke-[#3A5A75]"
              strokeWidth="1.5"
            />
            <text
              x={svgWidth / 2}
              y={143}
              textAnchor="middle"
              className="fill-slate-700 dark:fill-slate-200 text-[11px] font-medium"
              style={{ fontFamily: 'JetBrains Mono, monospace' }}
            >
              {t.lanSwitch} ·{' '}
              {subnet
                ? `${subnet.networkAddress}/${subnet.cidr}`
                : network.ipAddress || t.autoDhcpSubnet}
            </text>

            {shownSvgEndpoints.map((node, i) => {
              const cx = spacing * (i + 1);
              const res = getLatencyForNode(node);
              const isBusy = Boolean(node.ip && pingingIps[node.ip]);
              const dist = estimateDistanceFromLatency(
                res?.reachable ? res.latencyMs : null,
                false,
                lang
              );
              const distBadge = isBusy
                ? 'Ping…'
                : res?.reachable && res.latencyMs !== null
                  ? `${dist.label} · ${res.latencyMs} ms`
                  : res && !res.reachable
                    ? isUk
                      ? 'Таймаут'
                      : 'Timeout'
                    : isUk
                      ? '≈ — м'
                      : '≈ — m';
              const strokeCls = node.mismatch
                ? 'stroke-amber-500'
                : res?.reachable
                  ? 'stroke-emerald-500'
                  : res && !res.reachable
                    ? 'stroke-rose-500'
                    : node.kind === 'pc'
                      ? 'stroke-blue-600 dark:stroke-[#66C0F4]'
                      : 'stroke-slate-300 dark:stroke-[#3A5A75]';
              const boxCls = node.mismatch
                ? 'fill-amber-50 dark:fill-amber-950/30 stroke-amber-500'
                : res?.reachable
                  ? 'fill-emerald-50/70 dark:fill-[#171A21] stroke-emerald-500'
                  : res && !res.reachable
                    ? 'fill-rose-50/70 dark:fill-[#171A21] stroke-rose-500'
                    : node.kind === 'pc'
                      ? 'fill-blue-50/70 dark:fill-[#1A9FFF]/15 stroke-blue-600 dark:stroke-[#66C0F4]'
                      : 'fill-slate-50 dark:fill-[#171A21] stroke-slate-300 dark:stroke-[#3A5A75]';

              return (
                <g
                  key={node.id}
                  className="cursor-pointer"
                  onClick={() => {
                    if (spaceHeld) return;
                    setSelectedId(node.id);
                    if (node.ip) void pingDevice(node.ip);
                  }}
                  onDoubleClick={(e) => {
                    e.stopPropagation();
                    setRenameTarget({
                      key: node.id,
                      defaultName: node.defaultLabel,
                      value: node.label,
                    });
                  }}
                >
                  <title>
                    {node.label} ({node.ip || node.sub}) —{' '}
                    {res?.reachable && res.latencyMs !== null
                      ? `${dist.label}, ${res.latencyMs} ms`
                      : res && !res.reachable
                        ? isUk
                          ? 'Немає відповіді'
                          : 'No response'
                        : isUk
                          ? 'Натисніть для Ping'
                          : 'Click to ping'}
                  </title>
                  <line x1={cx} y1={156} x2={cx} y2={208} className={strokeCls} strokeWidth="2" />

                  {/* Distance badge on the line from router/switch */}
                  <rect
                    x={cx - Math.min(62, nodeWidth / 2 - 4)}
                    y={170}
                    width={Math.min(124, nodeWidth - 8)}
                    height={21}
                    rx={6}
                    className="fill-white dark:fill-[#101822] stroke-slate-300 dark:stroke-[#3A5A75]"
                    strokeWidth="1"
                  />
                  <text
                    x={cx}
                    y={184}
                    textAnchor="middle"
                    className={
                      res?.reachable
                        ? 'fill-emerald-700 dark:fill-emerald-400 text-[9.5px] font-semibold'
                        : res && !res.reachable
                          ? 'fill-rose-600 dark:fill-rose-400 text-[9.5px] font-medium'
                          : 'fill-slate-500 dark:fill-slate-400 text-[9.5px]'
                    }
                    style={{ fontFamily: 'JetBrains Mono, monospace' }}
                  >
                    {distBadge}
                  </text>

                  <rect
                    x={cx - nodeWidth / 2}
                    y={208}
                    width={nodeWidth}
                    height={92}
                    rx={10}
                    className={boxCls}
                    strokeWidth="1.5"
                  />
                  {selectedId === node.id && (
                    <rect
                      x={cx - nodeWidth / 2 - 3}
                      y={205}
                      width={nodeWidth + 6}
                      height={98}
                      rx={12}
                      fill="none"
                      className="stroke-amber-500 dark:stroke-amber-400"
                      strokeWidth="2.5"
                    />
                  )}
                  <text
                    x={cx - 8}
                    y={233}
                    textAnchor="middle"
                    className="fill-slate-900 dark:fill-slate-100 text-[11.5px] font-semibold"
                  >
                    {node.label.length > 16 ? node.label.slice(0, 15) + '…' : node.label}
                  </text>
                  <text
                    x={cx + nodeWidth / 2 - 15}
                    y={232}
                    textAnchor="middle"
                    className={`text-[14px] cursor-pointer select-none ${
                      node.isFavorite
                        ? 'fill-amber-500 dark:fill-amber-400'
                        : 'fill-slate-400 hover:fill-amber-500'
                    }`}
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleFavorite?.(node.id);
                    }}
                  >
                    <title>
                      {node.isFavorite
                        ? isUk
                          ? 'Прибрати з вибраних'
                          : 'Remove from favorites'
                        : isUk
                          ? 'Додати у вибрані'
                          : 'Add to favorites'}
                    </title>
                    {node.isFavorite ? '★' : '☆'}
                  </text>
                  <text
                    x={cx}
                    y={252}
                    textAnchor="middle"
                    className={
                      node.kind === 'pc'
                        ? 'fill-blue-700 dark:fill-[#66C0F4] text-[10.5px]'
                        : 'fill-slate-600 dark:fill-slate-300 text-[10.5px]'
                    }
                    style={{ fontFamily: 'JetBrains Mono, monospace' }}
                  >
                    {node.sub}
                  </text>
                  <text
                    x={cx}
                    y={271}
                    textAnchor="middle"
                    className={
                      node.mismatch
                        ? 'fill-amber-700 dark:fill-amber-400 text-[10px] font-medium'
                        : 'fill-slate-500 dark:fill-slate-400 text-[10px]'
                    }
                  >
                    {node.mismatch ? t.outOfSubnet : node.extra}
                  </text>
                  <text
                    x={cx}
                    y={289}
                    textAnchor="middle"
                    className="fill-sky-700 dark:fill-[#66C0F4] text-[9.5px] font-medium"
                  >
                    {node.ip
                      ? isBusy
                        ? isUk
                          ? 'Перевірка…'
                          : 'Pinging…'
                        : isUk
                          ? 'Клік — Ping'
                          : 'Click to ping'
                      : isUk
                        ? 'IP не вказано'
                        : 'No IP set'}
                  </text>
                </g>
              );
            })}
          </svg>

          {endpointNodes.length > 6 && (
            <p className="mt-2 text-xs text-[#5B6E7F] dark:text-[#8F98A0] text-center">
              {isUk
                ? `На схемі показано перші 6 із ${endpointNodes.length} пристроїв — повний список із Ping і відстанню наведено нижче.`
                : `Showing first 6 of ${endpointNodes.length} devices on the diagram — see the full Ping & distance table below.`}
            </p>
          )}
        </div>

        {/* Excel-style bottom zoom status bar — unified with UI surface */}
        <div className="px-6 py-2 border-t border-[#C5D2DF] dark:border-[#3A5A75]/70 bg-[#F4F7FA] dark:bg-[#1B2838] flex items-center justify-between gap-3 text-[11px] text-[#4F6070] dark:text-[#8FA3B5] shrink-0">
          <span className="truncate">
            {spaceHeld
              ? isUk
                ? 'Режим пересування — тягніть мишею для прокрутки схеми'
                : 'Pan mode active — drag to move diagram'
              : isUk
                ? 'Підказка: Ctrl+колесо — масштаб · Space+миша — пересування · нижній край — висота'
                : 'Tip: Ctrl+Scroll zoom · Space+Drag pan · Drag bottom edge to resize'}
          </span>

          <div
            role="group"
            aria-label={isUk ? 'Бігунок масштабу схеми' : 'Diagram zoom slider'}
            className="inline-flex items-center gap-2 shrink-0"
          >
            <button
              type="button"
              onClick={() => setZoom((z) => clampZoom(z - 0.1))}
              disabled={zoom <= 0.5}
              title={isUk ? 'Зменшити масштаб (-10%)' : 'Zoom out (-10%)'}
              aria-label={isUk ? 'Зменшити' : 'Zoom out'}
              className="p-1 rounded hover:bg-[#DCE8F2] dark:hover:bg-[#2A475E] disabled:opacity-40 cursor-pointer"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <input
              type="range"
              min={50}
              max={200}
              step={5}
              value={Math.round(zoom * 100)}
              onChange={(e) => setZoom(clampZoom(Number(e.target.value) / 100))}
              title={isUk ? 'Перетягніть бігунок для зміни масштабу схеми' : 'Slide to adjust diagram zoom'}
              aria-label={isUk ? 'Масштаб у відсотках' : 'Zoom percentage'}
              className="w-28 sm:w-36 h-1.5 bg-transparent accent-[#1A75B8] dark:accent-[#66C0F4] cursor-pointer"
            />
            <button
              type="button"
              onClick={() => setZoom((z) => clampZoom(z + 0.1))}
              disabled={zoom >= 2}
              title={isUk ? 'Збільшити' : 'Zoom in'}
              aria-label={isUk ? 'Збільшити' : 'Zoom in'}
              className="p-1 rounded hover:bg-[#DCE8F2] dark:hover:bg-[#2A475E] disabled:opacity-40 cursor-pointer"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setZoom(1)}
              title={isUk ? 'Скинути масштаб до 100%' : 'Reset zoom to 100%'}
              className="px-1.5 py-0.5 rounded font-mono tabular-nums text-[#171A21] dark:text-white hover:bg-[#DCE8F2] dark:hover:bg-[#2A475E] min-w-[44px] text-center cursor-pointer"
            >
              {Math.round(zoom * 100)}%
            </button>
            {zoom !== 1 && (
              <button
                type="button"
                onClick={() => setZoom(1)}
                title={isUk ? 'Скинути 1:1' : 'Reset 1:1'}
                aria-label={isUk ? 'Скинути 1:1' : 'Reset 1:1'}
                className="p-1 rounded text-[#1A75B8] dark:text-[#66C0F4] hover:bg-[#DCE8F2] dark:hover:bg-[#2A475E] cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Distance from router & Ping table */}
      <section className="rounded-xl bg-white dark:bg-[#2A475E]/65 border border-[#C5D2DF] dark:border-[#3A5A75]/70 overflow-hidden">
        <div className="px-6 py-4 border-b border-[#C5D2DF] dark:border-[#3A5A75]/70 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <Wifi className="w-4 h-4 text-[#1A75B8] dark:text-[#66C0F4] shrink-0 mt-0.5" />
            <div>
              <h2 className="text-base font-semibold text-[#171A21] dark:text-white">
                {isUk ? 'Відстань від роутера та Ping пристроїв' : 'Distance from router & Device Ping'}
              </h2>
              <p className="mt-0.5 text-xs text-[#5B6E7F] dark:text-[#8F98A0]">
                {isUk
                  ? 'Відстань приблизна (≈), оцінюється за часом відгуку (RTT). У браузері використовується HTTP-таймінг; точний ICMP Ping та оцінка Wi-Fi сигналу працюють у десктопному NetworkMaster.exe.'
                  : 'Distance is approximate (≈), estimated from round-trip latency (RTT). The browser uses HTTP timing; exact ICMP Ping and Wi-Fi signal estimates run natively in NetworkMaster.exe.'}
              </p>
            </div>
          </div>

          <form onSubmit={handleManualPing} className="flex flex-wrap items-center gap-2 shrink-0">
            <input
              type="text"
              value={manualPingIp}
              onChange={(e) => setManualPingIp(e.target.value)}
              placeholder={isUk ? 'IP для Ping' : 'IP to ping'}
              aria-label={isUk ? 'IP-адреса для Ping' : 'IP address to ping'}
              className="w-40 px-3 py-1.5 text-xs font-mono rounded-md bg-[#F4F7FA] dark:bg-[#101822] border border-[#B4C4D4] dark:border-[#3A5A75] text-[#171A21] dark:text-white focus:outline-none focus:border-[#66C0F4]"
            />
            <button
              type="submit"
              disabled={!manualPingIp.trim() || Boolean(pingingIps[manualPingIp.trim()])}
              title={isUk ? 'Одноразовий Ping для вказаної IP-адреси' : 'One-shot Ping for the entered IP address'}
              className="steam-btn-primary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md disabled:opacity-50 whitespace-nowrap cursor-pointer"
            >
              <Radar className="w-3.5 h-3.5" />
              Ping
            </button>
            <button
              type="button"
              disabled={!manualPingIp.trim()}
              onClick={() => toggleLiveIp(manualPingIp)}
              title={
                liveIps[manualPingIp.trim()]
                  ? isUk
                    ? 'Зупинити постійний динамічний Ping для вказаного IP'
                    : 'Stop continuous dynamic Ping for the entered IP'
                  : isUk
                    ? 'Постійний динамічний Ping для вказаного IP у реальному часі'
                    : 'Start continuous dynamic real-time Ping for the entered IP'
              }
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md border whitespace-nowrap transition-colors disabled:opacity-50 cursor-pointer ${
                liveIps[manualPingIp.trim()]
                  ? 'bg-rose-600 hover:bg-rose-700 border-rose-500 text-white'
                  : 'bg-emerald-600/15 hover:bg-emerald-600/25 border-emerald-500/50 text-emerald-700 dark:text-emerald-300'
              }`}
            >
              {liveIps[manualPingIp.trim()] ? (
                <>
                  <Square className="w-3 h-3 fill-current" />
                  {isUk ? 'Стоп IP' : 'Stop IP'}
                </>
              ) : (
                <>
                  <span className="w-2 h-2 rounded-full bg-emerald-500" />
                  {isUk ? 'Динам. IP' : 'Live IP'}
                </>
              )}
            </button>
          </form>
        </div>

        <div className="overflow-auto resize-y min-h-[140px] max-h-[80vh]">
          {allNodes.length === 0 ? (
            <div className="px-6 py-8 text-center text-xs text-[#5B6E7F] dark:text-[#8F98A0]">
              {isUk
                ? 'Немає підключених або доданих пристроїв. Виконайте автовиявлення мережі, додайте принтер або введіть IP-адресу для Ping вище.'
                : 'No connected or added devices yet. Auto-detect your network, add a printer, or enter an IP above to ping.'}
            </div>
          ) : (
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#D8E2EC] dark:border-[#3A5A75]/60 text-[#5B6E7F] dark:text-[#8F98A0] bg-[#F4F7FA]/70 dark:bg-[#101822]/40">
                  <th className="px-6 py-2.5 font-medium">{isUk ? 'Пристрій' : 'Device'}</th>
                  <th className="px-4 py-2.5 font-medium">IP</th>
                  <th className="px-4 py-2.5 font-medium">{isUk ? 'Затримка (RTT)' : 'Latency (RTT)'}</th>
                  <th className="px-4 py-2.5 font-medium">
                    {isUk ? '≈ Відстань від роутера' : '≈ Distance from router'}
                  </th>
                  <th className="px-4 py-2.5 font-medium">{isUk ? 'Статус' : 'Status'}</th>
                  <th className="px-6 py-2.5 font-medium text-right">{isUk ? 'Дії' : 'Actions'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#D8E2EC] dark:divide-[#3A5A75]/40">
                {sortedAllNodes.map((node) => {
                  const res = getLatencyForNode(node);
                  const isBusy = Boolean(node.ip && pingingIps[node.ip]);
                  const isLive = Boolean(node.ip && (liveAllActive || liveIps[node.ip]));
                  const isLiveIndividual = Boolean(node.ip && liveIps[node.ip]);
                  const hist = node.ip ? pingHistory[node.ip] || [] : [];
                  const stats = node.ip ? pingStats[node.ip] : undefined;
                  const maxHist = Math.max(20, ...hist.filter((v) => v > 0));
                  const dist = estimateDistanceFromLatency(
                    res?.reachable ? res.latencyMs : null,
                    node.kind === 'router',
                    lang
                  );
                  const pingCmd = node.ip ? buildPingCommand(node.ip, targetOS) : '';
                  const copyKey = `ping-${node.id}`;
                  return (
                    <tr
                      key={node.id}
                      className={`hover:bg-[#F4F7FA]/60 dark:hover:bg-[#171A21]/40 transition-colors ${
                        isLive ? 'bg-emerald-500/[0.04] dark:bg-emerald-400/[0.04]' : ''
                      }`}
                    >
                      <td className="px-6 py-3 font-medium text-[#171A21] dark:text-white">
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => onToggleFavorite?.(node.id)}
                            title={
                              node.isFavorite
                                ? isUk
                                  ? 'Прибрати з вибраних'
                                  : 'Remove from favorites'
                                : isUk
                                  ? 'Додати у вибрані'
                                  : 'Add to favorites'
                            }
                            aria-label={node.isFavorite ? 'Unfavorite' : 'Favorite'}
                            className={`p-0.5 rounded hover:bg-[#DCE8F2] dark:hover:bg-[#2A475E] cursor-pointer ${
                              node.isFavorite
                                ? 'text-amber-500 dark:text-amber-400'
                                : 'text-[#8FA3B5] hover:text-amber-500'
                            }`}
                          >
                            <Star className={`w-3.5 h-3.5 ${node.isFavorite ? 'fill-current' : ''}`} />
                          </button>
                          <span className="truncate">{node.label}</span>
                          <button
                            type="button"
                            onClick={() =>
                              setRenameTarget({
                                key: node.id,
                                defaultName: node.defaultLabel,
                                value: node.label,
                              })
                            }
                            title={isUk ? 'Перейменувати пристрій' : 'Rename device'}
                            aria-label={isUk ? 'Перейменувати пристрій' : 'Rename device'}
                            className="p-0.5 rounded text-[#8FA3B5] hover:text-[#1A75B8] dark:hover:text-[#66C0F4] hover:bg-[#DCE8F2] dark:hover:bg-[#2A475E] cursor-pointer"
                          >
                            <Pencil className="w-3 h-3" />
                          </button>
                        </div>
                        <div className="pl-5 text-[11px] font-normal text-[#5B6E7F] dark:text-[#8F98A0]">
                          {node.extra}
                        </div>
                      </td>
                      <td className="px-4 py-3 font-mono tabular-nums text-[#354656] dark:text-[#C7D5E0]">
                        {hideLocalIdentity && node.id === 'workstation' ? '•••.•••.•••.•••' : node.ip || '—'}
                      </td>
                      <td className="px-4 py-3 font-mono tabular-nums text-[#171A21] dark:text-white">
                        <div className="flex items-center gap-2">
                          <span>
                            {isBusy
                              ? '…'
                              : res?.reachable && res.latencyMs !== null
                                ? `${res.latencyMs} ms`
                                : '—'}
                          </span>
                          {hist.length > 0 && (
                            <span
                              className="inline-flex items-end gap-[2px] h-4"
                              title={
                                isUk
                                  ? `Останні ${hist.length} замірів`
                                  : `Last ${hist.length} samples`
                              }
                            >
                              {hist.map((v, i) => {
                                const hPct = v < 0 ? 100 : Math.max(20, Math.round((v / maxHist) * 100));
                                const col =
                                  v < 0
                                    ? 'bg-rose-500'
                                    : v < 40
                                      ? 'bg-emerald-500'
                                      : v < 120
                                        ? 'bg-amber-500'
                                        : 'bg-rose-500';
                                return (
                                  <span
                                    key={i}
                                    className={`w-[3px] rounded-t-sm ${col}`}
                                    style={{ height: `${hPct}%` }}
                                  />
                                );
                              })}
                            </span>
                          )}
                        </div>
                        {stats && (
                          <div className="text-[10px] text-[#5B6E7F] dark:text-[#8F98A0] mt-0.5">
                            {stats.ok}/{stats.sent} ok
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 font-mono tabular-nums">
                        <span
                          className={
                            dist.tier === 'base'
                              ? 'text-[#1A75B8] dark:text-[#66C0F4] font-semibold'
                              : dist.tier === 'near'
                                ? 'text-emerald-700 dark:text-emerald-400 font-semibold'
                                : dist.tier === 'mid'
                                  ? 'text-amber-700 dark:text-amber-400 font-semibold'
                                  : dist.tier === 'far'
                                    ? 'text-rose-700 dark:text-rose-400 font-semibold'
                                    : 'text-[#5B6E7F] dark:text-[#8F98A0]'
                          }
                        >
                          {dist.label}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        {isBusy ? (
                          <span className="inline-flex items-center gap-1 text-[#1A75B8] dark:text-[#66C0F4]">
                            <Loader2 className="w-3 h-3 animate-spin" />
                            {isUk ? 'Перевірка…' : 'Pinging…'}
                          </span>
                        ) : isLive && res?.reachable ? (
                          <span className="inline-flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400 font-medium">
                            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                            {isUk ? 'Live · Відповідає' : 'Live · Reachable'}
                          </span>
                        ) : isLive && res && !res.reachable ? (
                          <span className="inline-flex items-center gap-1.5 text-rose-700 dark:text-rose-400 font-medium">
                            <span className="w-2 h-2 rounded-full bg-rose-500 animate-pulse" />
                            {isUk ? 'Live · Таймаут' : 'Live · Timeout'}
                          </span>
                        ) : isLive ? (
                          <span className="inline-flex items-center gap-1.5 text-[#1A75B8] dark:text-[#66C0F4] font-medium">
                            <span className="w-2 h-2 rounded-full bg-[#1A9FFF] animate-pulse" />
                            {isUk ? 'Live · Опитування…' : 'Live · Polling…'}
                          </span>
                        ) : res?.reachable ? (
                          <span className="text-emerald-700 dark:text-emerald-400 font-medium">
                            {isUk ? 'Відповідає' : 'Reachable'}
                          </span>
                        ) : res && !res.reachable ? (
                          <span className="text-rose-700 dark:text-rose-400 font-medium">
                            {isUk ? 'Таймаут' : 'Timeout'}
                          </span>
                        ) : (
                          <span className="text-[#5B6E7F] dark:text-[#8F98A0]">
                            {isUk ? 'Не перевірено' : 'Not tested'}
                          </span>
                        )}
                      </td>
                      <td className="px-6 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={!node.ip || isBusy}
                            onClick={() => node.ip && void pingDevice(node.ip)}
                            title={isUk ? 'Одноразовий Ping цього пристрою' : 'One-shot Ping for this device'}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md border border-[#C5D2DF] dark:border-[#3A5A75] text-[#171A21] dark:text-[#C7D5E0] hover:border-[#1A9FFF] hover:text-[#1A75B8] dark:hover:text-[#66C0F4] disabled:opacity-40 transition-colors cursor-pointer"
                          >
                            <Activity className="w-3 h-3" />
                            Ping
                          </button>
                          <button
                            type="button"
                            disabled={!node.ip}
                            onClick={() => node.ip && toggleLiveIp(node.ip)}
                            title={
                              isLiveIndividual
                                ? isUk
                                  ? 'Зупинити постійний Ping цього IP'
                                  : 'Stop continuous Ping for this IP'
                                : isUk
                                  ? 'Запустити постійний динамічний Ping цього IP'
                                  : 'Start continuous dynamic Ping for this IP'
                            }
                            className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md border transition-colors disabled:opacity-40 cursor-pointer ${
                              isLiveIndividual
                                ? 'bg-rose-600 hover:bg-rose-700 border-rose-500 text-white'
                                : 'border-emerald-500/50 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-600/15'
                            }`}
                          >
                            {isLiveIndividual ? (
                              <>
                                <Square className="w-2.5 h-2.5 fill-current" />
                                {isUk ? 'Стоп' : 'Stop'}
                              </>
                            ) : (
                              <>
                                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                                Live
                              </>
                            )}
                          </button>
                          {pingCmd && (
                            <button
                              type="button"
                              onClick={() => void copyText(pingCmd, copyKey)}
                              title={pingCmd}
                              aria-label={pingCmd}
                              className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium rounded-md border border-[#C5D2DF] dark:border-[#3A5A75] text-[#4F6070] dark:text-[#C7D5E0] hover:bg-[#F4F7FA] dark:hover:bg-slate-800 transition-colors cursor-pointer"
                            >
                              {copiedKey === copyKey ? (
                                <Check className="w-3 h-3 text-emerald-600" />
                              ) : (
                                <Copy className="w-3 h-3" />
                              )}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </section>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 items-start">
        <section className="rounded-xl bg-white dark:bg-[#2A475E]/65 border border-[#C5D2DF] dark:border-[#3A5A75]/70">
          <div className="px-6 py-5 border-b border-[#C5D2DF] dark:border-[#3A5A75]/70 flex items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold text-[#171A21] dark:text-white">{t.calcTitle}</h2>
              <p className="mt-0.5 text-xs text-[#5B6E7F] dark:text-[#8F98A0]">{t.calcHint}</p>
            </div>
            <button
              type="button"
              onClick={() => {
                setCalcIp(network.ipAddress || '');
                setCalcMask(network.subnetMask || '');
              }}
              className="text-xs font-medium text-[#1A75B8] dark:text-[#66C0F4] hover:underline whitespace-nowrap shrink-0"
            >
              {t.fromProfile}
            </button>
          </div>

          <div className="p-6 space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-[#354656] dark:text-[#C7D5E0] mb-1.5">
                  {t.ipAddress}
                </label>
                <input
                  type="text"
                  value={calcIp}
                  onChange={(e) => setCalcIp(e.target.value)}
                  className="w-full px-3.5 py-2 text-sm font-mono tabular-nums rounded-lg bg-[#F4F7FA] dark:bg-[#101822] border border-[#B4C4D4] dark:border-[#3A5A75] text-[#171A21] dark:text-white focus:outline-none focus:border-[#66C0F4]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#354656] dark:text-[#C7D5E0] mb-1.5">
                  {t.subnetMask}
                </label>
                <input
                  type="text"
                  value={calcMask}
                  onChange={(e) => setCalcMask(e.target.value)}
                  className="w-full px-3.5 py-2 text-sm font-mono tabular-nums rounded-lg bg-[#F4F7FA] dark:bg-[#101822] border border-[#B4C4D4] dark:border-[#3A5A75] text-[#171A21] dark:text-white focus:outline-none focus:border-[#66C0F4]"
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {COMMON_CIDR_OPTIONS.slice(0, 6).map((o) => (
                <button
                  key={o.cidr}
                  type="button"
                  onClick={() => setCalcMask(cidrToMask(o.cidr))}
                  className={`px-2.5 py-1 text-xs font-mono rounded-md border transition-colors ${
                    calcMask === o.mask
                      ? 'steam-btn-primary border-transparent'
                      : 'border-[#C5D2DF] dark:border-[#3A5A75] text-[#4F6070] dark:text-[#C7D5E0] hover:border-[#1A9FFF]'
                  }`}
                >
                  /{o.cidr}
                </button>
              ))}
            </div>

            {subnet ? (
              <dl className="divide-y divide-[#D8E2EC] dark:divide-[#3A5A75]/50 border-t border-[#C5D2DF] dark:border-[#3A5A75]/70 text-sm">
                {[
                  [t.calcRows.network, `${subnet.networkAddress}/${subnet.cidr}`],
                  [t.calcRows.broadcast, subnet.broadcastAddress],
                  [t.calcRows.first, subnet.firstUsable],
                  [t.calcRows.last, subnet.lastUsable],
                  [t.calcRows.wildcard, subnet.wildcardMask],
                  [
                    t.calcRows.usable,
                    subnet.usableHosts.toLocaleString(lang === 'uk' ? 'uk-UA' : 'en-US'),
                  ],
                  [
                    t.calcRows.classType,
                    `${t.calcRows.classWord} ${subnet.ipClass} · ${subnet.isPrivate ? t.calcRows.privateNet : t.calcRows.publicNet}`,
                  ],
                ].map(([label, value]) => (
                  <div key={label} className="py-2.5 flex items-center justify-between gap-4">
                    <dt className="text-xs text-[#5B6E7F] dark:text-[#8F98A0]">{label}</dt>
                    <dd className="text-xs font-mono tabular-nums font-medium text-[#171A21] dark:text-white text-right">
                      {value}
                    </dd>
                  </div>
                ))}
              </dl>
            ) : (
              <div className="pt-4 border-t border-[#C5D2DF] dark:border-[#3A5A75]/70 text-xs text-red-700 dark:text-red-400">
                {t.calcError}
              </div>
            )}
          </div>
        </section>

        <section className="rounded-xl bg-white dark:bg-[#2A475E]/65 border border-[#C5D2DF] dark:border-[#3A5A75]/70">
          <div className="px-6 py-5 border-b border-[#C5D2DF] dark:border-[#3A5A75]/70">
            <h2 className="text-base font-semibold text-[#171A21] dark:text-white">{t.quickCmdTitle}</h2>
            <p className="mt-0.5 text-xs text-[#5B6E7F] dark:text-[#8F98A0]">
              {t.quickCmdHint} {targetOS === 'windows' ? 'Windows' : targetOS === 'linux' ? 'Linux' : 'macOS'}
            </p>
          </div>

          <div className="divide-y divide-[#D8E2EC] dark:divide-[#3A5A75]/50">
            {quickCommands.map((item) => {
              const isCopied = copiedKey === `cmd-${item.cmd}`;
              return (
                <div key={item.cmd} className="px-6 py-3.5 flex items-center justify-between gap-4">
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-medium text-[#354656] dark:text-[#C7D5E0] flex items-center gap-1.5">
                      <Terminal className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span className="truncate">{item.title}</span>
                    </div>
                    <code className="mt-1 block text-xs font-mono text-[#171A21] dark:text-white truncate">
                      {item.cmd}
                    </code>
                  </div>
                  <button
                    type="button"
                    onClick={() => void copyText(item.cmd, `cmd-${item.cmd}`)}
                    aria-label={item.title}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md border border-[#C5D2DF] dark:border-[#3A5A75] text-[#4F6070] dark:text-[#C7D5E0] hover:bg-[#F4F7FA] dark:hover:bg-slate-800 transition-colors shrink-0 whitespace-nowrap"
                  >
                    {isCopied ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                        {t.done}
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        {t.copyShort}
                      </>
                    )}
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      </div>

      {/* Rename device modal dialog */}
      {renameTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onMouseDown={() => setRenameTarget(null)}
        >
          <form
            onMouseDown={(e) => e.stopPropagation()}
            onSubmit={(e) => {
              e.preventDefault();
              onRenameDevice?.(renameTarget.key, renameTarget.value);
              setRenameTarget(null);
            }}
            className="w-full max-w-sm rounded-xl bg-white dark:bg-[#1B2838] border border-[#C5D2DF] dark:border-[#3A5A75] shadow-2xl p-5 space-y-4"
          >
            <div>
              <h3 className="text-sm font-semibold text-[#171A21] dark:text-white">
                {isUk ? 'Перейменувати пристрій' : 'Rename device'}
              </h3>
              <p className="mt-0.5 text-[11px] text-[#5B6E7F] dark:text-[#8F98A0]">
                {isUk
                  ? `За замовчуванням: ${renameTarget.defaultName}`
                  : `Default: ${renameTarget.defaultName}`}
              </p>
            </div>
            <input
              type="text"
              autoFocus
              value={renameTarget.value}
              onChange={(e) => setRenameTarget({ ...renameTarget, value: e.target.value })}
              placeholder={renameTarget.defaultName}
              className="w-full px-3 py-2 text-xs rounded-lg bg-[#F4F7FA] dark:bg-[#101822] border border-[#B4C4D4] dark:border-[#3A5A75] text-[#171A21] dark:text-white focus:outline-none focus:border-[#66C0F4]"
            />
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => {
                  onRenameDevice?.(renameTarget.key, '');
                  setRenameTarget(null);
                }}
                className="px-2.5 py-1.5 text-xs rounded-lg text-[#5B6E7F] dark:text-[#8F98A0] hover:bg-[#F4F7FA] dark:hover:bg-[#2A475E] cursor-pointer"
              >
                {isUk ? 'Скинути назву' : 'Reset name'}
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setRenameTarget(null)}
                  className="px-3 py-1.5 text-xs font-medium rounded-lg border border-[#C5D2DF] dark:border-[#3A5A75] text-[#4F6070] dark:text-[#C7D5E0] hover:bg-[#F4F7FA] dark:hover:bg-[#2A475E] cursor-pointer"
                >
                  {isUk ? 'Скасувати' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  className="steam-btn-primary px-3.5 py-1.5 text-xs font-semibold rounded-lg cursor-pointer"
                >
                  {isUk ? 'Зберегти' : 'Save'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
      {/* VPN Traffic Redirection modal */}
      {vpnModalOpen && (() => {
        const safeVpnName = vpnProfileName.trim().replace(/["'`$&|;<>]/g, '') || 'MyVPN';
        const psEscVpn = safeVpnName.replace(/'/g, "''");
        const winEnableCmd =
          `$v = Get-VpnConnection -Name '${psEscVpn}' -ErrorAction SilentlyContinue\n` +
          `if ($v) {\n  Set-VpnConnection -Name '${psEscVpn}' -SplitTunneling $false -RememberCredential $false -Force\n  rasdial "${safeVpnName}"\n} else {\n  Write-Warning "Profile '${psEscVpn}' not found. Use Tor mode in the VPN tab or create it in Windows Settings."\n}`;
        const winDisableCmd =
          `$v = Get-VpnConnection -Name '${psEscVpn}' -ErrorAction SilentlyContinue\n` +
          `if ($v) {\n  rasdial "${safeVpnName}" /disconnect\n  Set-VpnConnection -Name '${psEscVpn}' -SplitTunneling $true -Force\n}`;
        const linuxCmd =
          `nmcli connection modify "${safeVpnName}" ipv4.never-default no\n` +
          `nmcli connection up "${safeVpnName}"`;
        const macCmd = `scutil --nc start "${safeVpnName}"`;
        const activeCmd = targetOS === 'windows' ? winEnableCmd : targetOS === 'linux' ? linuxCmd : macCmd;
        return (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4"
            onMouseDown={() => setVpnModalOpen(false)}
          >
            <div
              onMouseDown={(e) => e.stopPropagation()}
              className="w-full max-w-lg rounded-xl bg-white dark:bg-[#1B2838] border border-[#C5D2DF] dark:border-[#3A5A75] shadow-2xl p-5 space-y-4"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  {vpnRouteEnabled ? (
                    <ShieldCheck className="w-5 h-5 text-emerald-500 shrink-0 mt-0.5" />
                  ) : (
                    <Shield className="w-5 h-5 text-[#1A75B8] dark:text-[#66C0F4] shrink-0 mt-0.5" />
                  )}
                  <div>
                    <h3 className="text-sm font-semibold text-[#171A21] dark:text-white">
                      {isUk ? 'Перенаправлення трафіку через VPN / Tor' : 'Route traffic via VPN / Tor'}
                    </h3>
                    <p className="mt-0.5 text-[11px] text-[#5B6E7F] dark:text-[#8F98A0]">
                      {isUk
                        ? 'Без власного VPN-сервера використовуйте режим Tor у вкладці «VPN». У Windows-додатку AdvancedNetworkMaster.exe Tor підключається в один клік через системний проксі 127.0.0.1:9080.'
                        : 'Without your own VPN server, use Tor mode in the VPN tab. AdvancedNetworkMaster.exe launches Tor in one click via the local system proxy (127.0.0.1:9080).'}
                    </p>
                  </div>
                </div>
              </div>

              <div className="p-3 rounded-lg bg-[#F4F7FA] dark:bg-[#101822] border border-[#C5D2DF] dark:border-[#3A5A75]/70 flex items-center justify-between gap-3 text-xs">
                <div>
                  <div className="text-[10px] uppercase tracking-wider text-[#5B6E7F] dark:text-[#8F98A0]">
                    {isUk ? 'Поточний зовнішній IP' : 'Current external IP'}
                  </div>
                  <div className="font-mono font-semibold text-[#171A21] dark:text-white mt-0.5">
                    {checkingExitIp ? (isUk ? 'Перевірка…' : 'Checking…') : exitIp || '—'}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void checkPublicExitIp()}
                  disabled={checkingExitIp}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-[#C5D2DF] dark:border-[#3A5A75] text-[#171A21] dark:text-[#C7D5E0] hover:bg-[#DCE8F2] dark:hover:bg-[#2A475E] disabled:opacity-50 cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${checkingExitIp ? 'animate-spin' : ''}`} />
                  {isUk ? 'Перевірити IP' : 'Check IP'}
                </button>
              </div>

              <div className="flex items-center justify-between gap-3">
                <label className="flex items-center gap-2 text-xs font-medium text-[#171A21] dark:text-white cursor-pointer">
                  <input
                    type="checkbox"
                    checked={vpnRouteEnabled}
                    onChange={(e) => setVpnRouteEnabled(e.target.checked)}
                    className="w-4 h-4 rounded accent-emerald-600"
                  />
                  {isUk ? 'Позначити VPN-режим активним на схемі' : 'Mark VPN routing active on diagram'}
                </label>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-[#4F6070] dark:text-[#B8C7D4] mb-1">
                  {isUk ? 'Назва VPN-профілю в ОС' : 'OS VPN profile name'}
                </label>
                <input
                  type="text"
                  value={vpnProfileName}
                  onChange={(e) => setVpnProfileName(e.target.value)}
                  placeholder="MyVPN"
                  className="w-full px-3 py-2 text-xs font-mono rounded-lg bg-[#F4F7FA] dark:bg-[#101822] border border-[#B4C4D4] dark:border-[#3A5A75] text-[#171A21] dark:text-white focus:outline-none focus:border-[#66C0F4]"
                />
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-medium text-[#4F6070] dark:text-[#B8C7D4]">
                    {isUk
                      ? `Команда повного тунелю (${targetOS === 'windows' ? 'PowerShell Admin' : targetOS === 'linux' ? 'Linux CLI' : 'macOS'})`
                      : `Full-tunnel command (${targetOS === 'windows' ? 'PowerShell Admin' : targetOS === 'linux' ? 'Linux CLI' : 'macOS'})`}
                  </span>
                  <button
                    type="button"
                    onClick={() => void copyText(activeCmd, 'vpn-enable')}
                    className="inline-flex items-center gap-1 px-2 py-1 text-[11px] rounded border border-[#C5D2DF] dark:border-[#3A5A75] text-[#1A75B8] dark:text-[#66C0F4] hover:bg-[#DCE8F2] dark:hover:bg-[#2A475E] cursor-pointer"
                  >
                    {copiedKey === 'vpn-enable' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                    {copiedKey === 'vpn-enable' ? t.done : t.copyShort}
                  </button>
                </div>
                <pre className="p-2.5 rounded-lg bg-[#101822] text-[#C7D5E0] text-[11px] font-mono overflow-x-auto whitespace-pre-wrap break-all">
                  {activeCmd}
                </pre>

                {targetOS === 'windows' && (
                  <div className="space-y-1.5 pt-1">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-medium text-[#4F6070] dark:text-[#B8C7D4]">
                        {isUk ? 'Відключити та повернути звичайний маршрут' : 'Disconnect & restore default route'}
                      </span>
                      <button
                        type="button"
                        onClick={() => void copyText(winDisableCmd, 'vpn-disable')}
                        className="inline-flex items-center gap-1 px-2 py-1 text-[11px] rounded border border-[#C5D2DF] dark:border-[#3A5A75] text-[#4F6070] dark:text-[#C7D5E0] hover:bg-[#DCE8F2] dark:hover:bg-[#2A475E] cursor-pointer"
                      >
                        {copiedKey === 'vpn-disable' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                        {copiedKey === 'vpn-disable' ? t.done : t.copyShort}
                      </button>
                    </div>
                    <pre className="p-2.5 rounded-lg bg-[#101822] text-[#8F98A0] text-[11px] font-mono overflow-x-auto whitespace-pre-wrap break-all">
                      {winDisableCmd}
                    </pre>
                  </div>
                )}
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setVpnModalOpen(false)}
                  className="steam-btn-primary px-4 py-1.5 text-xs font-semibold rounded-lg cursor-pointer"
                >
                  {isUk ? 'Закрити' : 'Close'}
                </button>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
