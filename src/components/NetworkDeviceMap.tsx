import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Copy,
  ExternalLink,
  FolderOpen,
  Maximize2,
  Minimize2,
  Monitor,
  Pencil,
  Printer,
  Radar,
  RotateCcw,
  Smartphone,
  Star,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { Lang } from '../i18n';
import { NetworkConfig, NetworkPrinter } from '../types';
import {
  LanDevice,
  getSafeRouterAdminUrl,
  isPhoneDeviceHint,
  isValidSafeIpv4,
  sanitizeHostToken,
} from '../utils/networkTools';

type SortMode =
  | 'default'
  | 'favorites'
  | 'distance_asc'
  | 'distance_desc'
  | 'type_pc'
  | 'type_printer'
  | 'type_phone';

type NodeKind = 'router' | 'dns' | 'workstation' | 'pc' | 'printer' | 'phone' | 'device';

interface MapNode {
  id: string;
  name: string;
  defaultName: string;
  ip: string;
  displayAddress: string;
  subtitle: string;
  kind: NodeKind;
  hasSmb: boolean;
  isConfiguredPrinter: boolean;
  isDetectedPrinter: boolean;
  isFavorite: boolean;
  webUrl: string | null;
  printerPort: number;
  printerProto: 'raw' | 'ipp' | 'lpr';
  latencyMs: number;
}

interface NetworkDeviceMapProps {
  lang: Lang;
  network: NetworkConfig;
  printers: NetworkPrinter[];
  devices: LanDevice[];
  onOpenDevices: () => void;
  onBrowseShares: (ip: string) => void;
  onAddPrinter: (printer: NetworkPrinter) => void;
  onCopyIp: (ip: string) => void;
  deviceNames?: Record<string, string>;
  favoriteDevices?: string[];
  onRenameDevice?: (key: string, nextName: string) => void;
  onToggleFavorite?: (key: string) => void;
  zoom?: number;
  onZoomChange?: (z: number) => void;
  sortMode?: string;
  onSortModeChange?: (s: string) => void;
  hideLocalIdentity?: boolean;
  vpnRouteEnabled?: boolean;
}

const MAX_PER_ROW = 4;

function getTypeOrder(kind: NodeKind, mode: SortMode): number {
  if (mode === 'type_printer') {
    if (kind === 'printer') return 0;
    if (kind === 'workstation' || kind === 'pc') return 1;
    if (kind === 'phone') return 2;
    return 3;
  }
  if (mode === 'type_phone') {
    if (kind === 'phone') return 0;
    if (kind === 'workstation' || kind === 'pc') return 1;
    if (kind === 'printer') return 2;
    return 3;
  }
  // default type_pc
  if (kind === 'workstation' || kind === 'pc') return 0;
  if (kind === 'printer') return 1;
  if (kind === 'phone') return 2;
  return 3;
}

function isEditableTarget(el: EventTarget | null): boolean {
  if (!(el instanceof HTMLElement)) return false;
  const tag = el.tagName.toLowerCase();
  return tag === 'input' || tag === 'textarea' || tag === 'select' || el.isContentEditable;
}

export function NetworkDeviceMap({
  lang,
  network,
  printers,
  devices,
  onOpenDevices,
  onBrowseShares,
  onAddPrinter,
  onCopyIp,
  deviceNames = {},
  favoriteDevices = [],
  onRenameDevice,
  onToggleFavorite,
  zoom: controlledZoom,
  onZoomChange,
  sortMode: controlledSort,
  onSortModeChange,
  hideLocalIdentity = false,
  vpnRouteEnabled = false,
}: NetworkDeviceMapProps) {
  const isEn = lang === 'en';
  const menuRef = useRef<HTMLDivElement>(null);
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
    if (onZoomChange) onZoomChange(next);
    else setLocalZoom(next);
  };
  const [spaceHeld, setSpaceHeld] = useState(false);
  const [isPanning, setIsPanning] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [localSortMode, setLocalSortMode] = useState<SortMode>('default');
  const sortMode = (controlledSort as SortMode) || localSortMode;
  const setSortMode = (next: SortMode) => {
    if (onSortModeChange) onSortModeChange(next);
    else setLocalSortMode(next);
  };
  const [isExpanded, setIsExpanded] = useState(false);
  const [renameTarget, setRenameTarget] = useState<{
    key: string;
    defaultName: string;
    value: string;
  } | null>(null);
  const clampZoom = (v: number) => Math.round(Math.min(2, Math.max(0.5, v)) * 20) / 20;
  const favSet = useMemo(() => new Set(favoriteDevices), [favoriteDevices]);

  const [menuState, setMenuState] = useState<{
    x: number;
    y: number;
    node: MapNode;
  } | null>(null);

  // Non-passive Ctrl/Meta + Wheel zoom handler
  useEffect(() => {
    const el = canvasRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        if (onZoomChange) {
          onZoomChange(clampZoom((controlledZoom ?? localZoom) + (e.deltaY < 0 ? 0.1 : -0.1)));
        } else {
          setLocalZoom((z) => clampZoom(z + (e.deltaY < 0 ? 0.1 : -0.1)));
        }
      }
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [controlledZoom, localZoom, onZoomChange]);

  // Photoshop-style Space + Drag panning
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space' && !isEditableTarget(e.target)) {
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
    if (!isExpanded) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsExpanded(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isExpanded]);

  useEffect(() => {
    if (!menuState) return;
    const close = () => setMenuState(null);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuState(null);
    };
    const onMouseDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuState(null);
      }
    };
    window.addEventListener('mousedown', onMouseDown);
    window.addEventListener('keydown', onKey);
    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', close);
    return () => {
      window.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('resize', close);
    };
  }, [menuState]);

  const { routerNode, dnsNode, endpointRows, totalEndpoints, legendGroups } = useMemo(() => {
    const gwIp = (network.gateway || '').trim();
    const routerDisplayIp =
      network.ipMode === 'dhcp' ? gwIp || 'DHCP' : gwIp || (isEn ? 'No gateway' : 'Без шлюзу');
    const routerSafeIp = isValidSafeIpv4(gwIp) ? gwIp : sanitizeHostToken(gwIp);
    const routerDefName = isEn ? 'Router / Gateway' : 'Роутер / Шлюз';
    const rNode: MapNode = {
      id: 'router',
      defaultName: routerDefName,
      name: deviceNames['router'] || routerDefName,
      ip: routerSafeIp || routerDisplayIp,
      displayAddress: routerDisplayIp,
      subtitle: '',
      kind: 'router',
      hasSmb: false,
      isConfiguredPrinter: false,
      isDetectedPrinter: false,
      isFavorite: favSet.has('router'),
      webUrl: routerSafeIp ? getSafeRouterAdminUrl('http', routerSafeIp, 80) : null,
      printerPort: 9100,
      printerProto: 'raw',
      latencyMs: 0,
    };

    const dnsIp = (network.dnsPrimary || '').trim();
    const dNode: MapNode | null = dnsIp
      ? {
          id: 'dns',
          defaultName: 'DNS',
          name: deviceNames['dns'] || 'DNS',
          ip: dnsIp,
          displayAddress: dnsIp,
          subtitle: '',
          kind: 'dns',
          hasSmb: false,
          isConfiguredPrinter: false,
          isDetectedPrinter: false,
          isFavorite: favSet.has('dns'),
          webUrl: null,
          printerPort: 9100,
          printerProto: 'raw',
          latencyMs: -1,
        }
      : null;

    const wsIp = network.ipMode === 'dhcp' ? 'DHCP' : (network.ipAddress || '').trim() || '—';
    const wsSub = [network.adapterName, network.workgroup].filter(Boolean).join(' · ');
    const wsDefName = isEn ? 'Workstation' : 'Робоча станція';
    const wsNode: MapNode = {
      id: 'workstation',
      defaultName: wsDefName,
      name: hideLocalIdentity
        ? isEn
          ? 'Hidden device'
          : 'Прихований пристрій'
        : deviceNames['workstation'] || wsDefName,
      ip: hideLocalIdentity
        ? ''
        : network.ipMode === 'static'
          ? (network.ipAddress || '').trim()
          : '',
      displayAddress: hideLocalIdentity ? '•••.•••.•••.•••' : wsIp,
      subtitle: hideLocalIdentity
        ? isEn
          ? 'IP & name hidden'
          : 'IP та ім’я приховано'
        : wsSub || (isEn ? 'This computer' : 'Цей ПК'),
      kind: 'workstation',
      hasSmb: !hideLocalIdentity,
      isConfiguredPrinter: false,
      isDetectedPrinter: false,
      isFavorite: favSet.has('workstation'),
      webUrl: null,
      printerPort: 9100,
      printerProto: 'raw',
      latencyMs: -1,
    };

    const seenIps = new Set<string>();
    if (routerSafeIp) seenIps.add(routerSafeIp.toLowerCase());
    if (network.ipMode === 'static' && network.ipAddress.trim()) {
      seenIps.add(network.ipAddress.trim().toLowerCase());
    }

    const others: MapNode[] = [];

    for (const pr of printers) {
      if (!pr.enabled) continue;
      const host = pr.host.trim();
      const key = host.toLowerCase();
      if (!host || seenIps.has(key)) continue;
      seenIps.add(key);
      const safeHost = sanitizeHostToken(host);
      const prKey = `printer-${(safeHost || pr.id).toLowerCase()}`;
      const prDefName = pr.name || host;
      others.push({
        id: prKey,
        defaultName: prDefName,
        name: deviceNames[prKey] || prDefName,
        ip: safeHost || host,
        displayAddress: `${host}:${pr.port}`,
        subtitle: pr.protocol.toUpperCase(),
        kind: 'printer',
        hasSmb: false,
        isConfiguredPrinter: true,
        isDetectedPrinter: true,
        isFavorite: favSet.has(prKey),
        webUrl: safeHost ? getSafeRouterAdminUrl('http', safeHost, 80) : null,
        printerPort: pr.port,
        printerProto: pr.protocol === 'ipp' ? 'ipp' : pr.protocol === 'lpr' ? 'lpr' : 'raw',
        latencyMs: -1,
      });
    }

    for (const d of devices) {
      const key = d.ip.trim().toLowerCase();
      if (!key || seenIps.has(key)) continue;
      seenIps.add(key);
      const isPrinter =
        d.type === 'printer' ||
        d.ports.includes(9100) ||
        d.ports.includes(631) ||
        d.ports.includes(515);
      const isPhone = !isPrinter && (d.type === 'phone' || isPhoneDeviceHint(d.hostname, d.ports));
      const isPc = !isPrinter && !isPhone && (d.type === 'pc' || d.ports.includes(445) || d.ports.includes(3389));
      const port = d.ports.includes(631) ? 631 : d.ports.includes(515) ? 515 : 9100;
      const proto = port === 631 ? 'ipp' : port === 515 ? 'lpr' : 'raw';
      const displayAddr =
        isPrinter && d.ports.some((p) => p === 9100 || p === 631 || p === 515)
          ? `${d.ip}:${port}`
          : d.ip;
      const subLabel = isPrinter
        ? `Printer · ${proto.toUpperCase()}`
        : isPhone
          ? 'Phone'
          : isPc
            ? d.ports.includes(445)
              ? isEn
                ? 'PC · SMB'
                : 'ПК · Папки SMB'
              : isEn
                ? 'PC / Server'
                : 'ПК / Сервер'
            : d.type === 'ssh'
              ? 'SSH / Linux'
              : d.type === 'web'
                ? 'Web'
                : d.mac && d.mac !== '—'
                  ? d.mac
                  : isEn
                    ? 'LAN Device'
                    : 'Пристрій LAN';
      const webUrl = d.ports.includes(443)
        ? getSafeRouterAdminUrl('https', d.ip, 443)
        : d.ports.includes(80)
          ? getSafeRouterAdminUrl('http', d.ip, 80)
          : null;

      const lanKey = `lan-${d.ip.trim().toLowerCase()}`;
      const lanDefName = d.hostname && d.hostname !== d.ip ? d.hostname : d.ip;
      others.push({
        id: lanKey,
        defaultName: lanDefName,
        name: deviceNames[lanKey] || lanDefName,
        ip: d.ip,
        displayAddress: displayAddr,
        subtitle: subLabel,
        kind: isPrinter ? 'printer' : isPhone ? 'phone' : isPc ? 'pc' : 'device',
        hasSmb: d.ports.includes(445),
        isConfiguredPrinter: false,
        isDetectedPrinter: isPrinter,
        isFavorite: favSet.has(lanKey),
        webUrl,
        printerPort: port,
        printerProto: proto,
        latencyMs: d.latencyMs > 0 ? d.latencyMs : -1,
      });
    }

    let allNodes = [wsNode, ...others];
    if (sortMode === 'favorites') {
      allNodes = [...allNodes].sort((a, b) => Number(b.isFavorite) - Number(a.isFavorite));
    } else if (sortMode === 'distance_asc') {
      allNodes = [...allNodes].sort((a, b) => {
        const la = a.latencyMs >= 0 ? a.latencyMs : Number.MAX_SAFE_INTEGER;
        const lb = b.latencyMs >= 0 ? b.latencyMs : Number.MAX_SAFE_INTEGER;
        return la - lb;
      });
    } else if (sortMode === 'distance_desc') {
      allNodes = [...allNodes].sort((a, b) => {
        const la = a.latencyMs >= 0 ? a.latencyMs : -1;
        const lb = b.latencyMs >= 0 ? b.latencyMs : -1;
        return lb - la;
      });
    } else if (sortMode.startsWith('type_')) {
      allNodes = [...allNodes].sort((a, b) => getTypeOrder(a.kind, sortMode) - getTypeOrder(b.kind, sortMode));
    }

    const pcList = allNodes.filter((n) => n.kind === 'workstation' || n.kind === 'pc');
    const printerList = allNodes.filter((n) => n.kind === 'printer');
    const phoneList = allNodes.filter((n) => n.kind === 'phone');

    const rows: MapNode[][] = [];
    for (let i = 0; i < allNodes.length; i += MAX_PER_ROW) {
      rows.push(allNodes.slice(i, i + MAX_PER_ROW));
    }
    return {
      routerNode: rNode,
      dnsNode: dNode,
      endpointRows: rows,
      totalEndpoints: allNodes.length,
      legendGroups: { pcList, printerList, phoneList },
    };
  }, [network, printers, devices, isEn, sortMode, deviceNames, favSet, hideLocalIdentity]);

  const openContextMenu = (e: React.MouseEvent, node: MapNode) => {
    e.preventDefault();
    e.stopPropagation();
    setSelectedId(node.id);
    const menuWidth = 248;
    const menuHeight = 230;
    const maxX = Math.max(8, window.innerWidth - menuWidth - 8);
    const maxY = Math.max(8, window.innerHeight - menuHeight - 8);
    setMenuState({
      x: Math.min(Math.max(8, e.clientX), maxX),
      y: Math.min(Math.max(8, e.clientY), maxY),
      node,
    });
  };

  const handleNodeClick = (node: MapNode) => {
    if (spaceHeld) return;
    setSelectedId(node.id);
  };

  const handleCanvasMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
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
  };

  const handleCanvasMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!dragRef.current.active) return;
    const el = canvasRef.current;
    if (!el) return;
    el.scrollLeft = dragRef.current.scrollLeft - (e.clientX - dragRef.current.startX);
    el.scrollTop = dragRef.current.scrollTop - (e.clientY - dragRef.current.startY);
  };

  const handleCanvasMouseUp = () => {
    if (dragRef.current.active) {
      dragRef.current.active = false;
      setIsPanning(false);
    }
  };

  const canBrowseShares = (node: MapNode) =>
    (node.kind === 'workstation' || node.kind === 'pc' || node.hasSmb) &&
    Boolean(node.ip) &&
    node.ip !== 'DHCP' &&
    node.ip !== '—';

  // Only actual printers (detected via printer ports/type) that are not already added
  const canAddAsPrinter = (node: MapNode) =>
    node.isDetectedPrinter &&
    !node.isConfiguredPrinter &&
    Boolean(node.ip) &&
    !printers.some((p) => p.host.trim().toLowerCase() === node.ip.toLowerCase());

  const getNodeDotColor = (kind: NodeKind) => {
    if (kind === 'workstation' || kind === 'pc') return 'bg-[#4C6B22] dark:bg-[#A4D007]';
    if (kind === 'phone') return 'bg-violet-600 dark:bg-violet-400';
    return 'bg-[#1A75B8] dark:bg-[#4EA8DE]';
  };

  const getNodeCardBorder = (node: MapNode) => {
    if (selectedId === node.id) {
      return 'border-[#F59E0B] dark:border-[#FBBF24] ring-2 ring-[#F59E0B]/60 dark:ring-[#FBBF24]/70';
    }
    if (node.kind === 'workstation' || node.kind === 'pc') {
      return 'border-[#4C6B22] dark:border-[#A4D007] hover:border-[#3A5418] dark:hover:border-[#C1EF1E]';
    }
    if (node.kind === 'phone') {
      return 'border-violet-500/80 dark:border-violet-400/80 hover:border-violet-600 dark:hover:border-violet-300';
    }
    return 'border-[#C5D2DF] dark:border-[#3A5A75] hover:border-[#1A75B8] dark:hover:border-[#66C0F4]';
  };

  return (
    <section
      aria-label={isEn ? 'Connected Network Devices' : 'Підключені пристрої мережі'}
      className={
        isExpanded
          ? 'fixed inset-3 sm:inset-5 z-40 rounded-xl bg-white dark:bg-[#1B2838] border border-[#C5D2DF] dark:border-[#3A5A75] overflow-hidden shadow-2xl flex flex-col'
          : 'rounded-xl bg-white dark:bg-[#2A475E]/65 border border-[#C5D2DF] dark:border-[#3A5A75]/70 overflow-hidden shadow-sm'
      }
    >
      {/* Header strip */}
      <div className="px-5 py-3.5 border-b border-[#C5D2DF] dark:border-[#3A5A75]/70 bg-[#F4F7FA] dark:bg-[#1B2838] flex flex-col lg:flex-row lg:items-center justify-between gap-3 shrink-0">
        <div className="min-w-0">
          <div className="flex items-center gap-2.5 flex-wrap">
            <h2 className="text-sm font-semibold text-[#171A21] dark:text-white">
              {isEn ? 'Connected Network Devices' : 'Підключені пристрої мережі'}
            </h2>
            <span className="text-[11px] font-mono tabular-nums text-[#1A75B8] dark:text-[#66C0F4]">
              {totalEndpoints + (dnsNode ? 2 : 1)}
            </span>
            {hideLocalIdentity && (
              <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border border-indigo-400/40">
                {isEn ? 'IP Hidden' : 'IP приховано'}
              </span>
            )}
            {vpnRouteEnabled && (
              <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-400/40">
                VPN
              </span>
            )}
          </div>
          <p className="mt-0.5 text-[11px] text-[#4F6070] dark:text-[#8FA3B5]">
            {isEn
              ? 'Click to highlight · Double-click or pencil to rename · ★ favorite · Right-click for menu.'
              : 'Клік — виділити · Подвійний клік / олівець — перейменувати · ★ вибрані · Правий клік — меню.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <select
            value={sortMode}
            onChange={(e) => setSortMode(e.target.value as SortMode)}
            title={
              isEn
                ? 'Sort devices on the diagram by distance or type'
                : 'Сортувати пристрої на схемі за відстанню або типом'
            }
            aria-label={isEn ? 'Sort devices' : 'Сортування пристроїв'}
            className="px-2 py-1.5 text-[11px] font-medium rounded-lg bg-white dark:bg-[#101822] border border-[#C5D2DF] dark:border-[#3A5A75] text-[#171A21] dark:text-[#E3ECF3] focus:outline-none focus:border-[#66C0F4] cursor-pointer"
          >
            <option value="default">{isEn ? 'Sort: Default' : 'Сортування: За замовч.'}</option>
            <option value="favorites">{isEn ? '★ Favorites first' : '★ Вибрані спочатку'}</option>
            <option value="distance_asc">{isEn ? 'Distance: Nearest' : 'Відстань: ближче → далі'}</option>
            <option value="distance_desc">{isEn ? 'Distance: Farthest' : 'Відстань: далі → ближче'}</option>
            <option value="type_pc">{isEn ? 'Type: PC → Printer → Phone' : 'Тип: PC → Printer → Phone'}</option>
            <option value="type_printer">{isEn ? 'Type: Printer → PC → Phone' : 'Тип: Printer → PC → Phone'}</option>
            <option value="type_phone">{isEn ? 'Type: Phone → PC → Printer' : 'Тип: Phone → PC → Printer'}</option>
          </select>

          <button
            type="button"
            onClick={onOpenDevices}
            title={
              isEn
                ? 'Open the Devices & Shares scanner for your active LAN'
                : 'Відкрити сканер пристроїв та спільних папок локальної мережі'
            }
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-white hover:bg-[#DCE8F2] dark:bg-[#1F3448] dark:hover:bg-[#2A475E] border border-[#C5D2DF] dark:border-[#3A5A75] text-[#1A75B8] dark:text-[#66C0F4] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Radar className="w-3.5 h-3.5" />
            {isEn ? 'Scan all devices' : 'Сканувати пристрої'}
          </button>

          <button
            type="button"
            onClick={() => setIsExpanded((v) => !v)}
            title={
              isExpanded
                ? isEn
                  ? 'Collapse diagram window (Esc)'
                  : 'Згорнути вікно схеми (Esc)'
                : isEn
                  ? 'Expand diagram window'
                  : 'Збільшити вікно схеми'
            }
            aria-label={isExpanded ? (isEn ? 'Collapse diagram' : 'Згорнути схему') : (isEn ? 'Expand diagram' : 'Збільшити схему')}
            className="inline-flex items-center justify-center p-1.5 rounded-lg bg-white hover:bg-[#DCE8F2] dark:bg-[#1F3448] dark:hover:bg-[#2A475E] border border-[#C5D2DF] dark:border-[#3A5A75] text-[#1A75B8] dark:text-[#66C0F4] transition-colors shrink-0 cursor-pointer"
          >
            {isExpanded ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {/* Top Legend strip: PC, Printer, Phone with device names */}
      <div className="px-5 py-2.5 border-b border-[#C5D2DF]/80 dark:border-[#223447] bg-[#F0F4F8] dark:bg-[#111B27] flex flex-wrap items-center gap-x-5 gap-y-2 text-[11px]">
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
                {n.name}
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
                {n.name}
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
                {n.name}
              </button>
            ))
          ) : (
            <span className="text-[#8FA3B5]">—</span>
          )}
        </div>
      </div>

      {/* Topology Diagram Canvas */}
      <div
        ref={canvasRef}
        onMouseDown={handleCanvasMouseDown}
        onMouseMove={handleCanvasMouseMove}
        onMouseUp={handleCanvasMouseUp}
        onMouseLeave={handleCanvasMouseUp}
        className={`px-4 py-7 sm:px-8 overflow-auto bg-[#F4F7FA] dark:bg-[#101822] select-none ${
          isExpanded ? 'flex-1 min-h-0' : 'resize-y min-h-[280px] max-h-[82vh]'
        } ${isPanning ? 'cursor-grabbing' : spaceHeld ? 'cursor-grab' : ''}`}
      >
        <div
          className="min-w-[540px] max-w-[920px] mx-auto flex flex-col items-center transition-transform duration-100"
          style={{
            transform: `scale(${zoom})`,
            transformOrigin: 'top center',
          }}
        >
          {/* Top row: Router / Gateway + optional horizontal link to DNS */}
          <div className="relative flex items-center justify-center w-full">
            <div
              role="button"
              tabIndex={0}
              onClick={() => handleNodeClick(routerNode)}
              onDoubleClick={() =>
                setRenameTarget({
                  key: routerNode.id,
                  defaultName: routerNode.defaultName,
                  value: routerNode.name,
                })
              }
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') handleNodeClick(routerNode);
              }}
              onContextMenu={(e) => openContextMenu(e, routerNode)}
              title={
                isEn
                  ? 'Click to select · Double-click to rename · Right-click for actions'
                  : 'Клік — вибрати · Подвійний клік — перейменувати · Правий клік — меню'
              }
              className={`group relative z-10 w-[240px] text-left rounded-xl px-4 py-3.5 bg-white dark:bg-[#2A475E] border-[1.5px] transition-all cursor-pointer ${
                selectedId === routerNode.id
                  ? 'border-[#F59E0B] dark:border-[#FBBF24] ring-2 ring-[#F59E0B]/60 dark:ring-[#FBBF24]/70'
                  : 'border-[#1A75B8] dark:border-[#66C0F4] hover:border-[#0F4E80] dark:hover:border-[#8ED3FA]'
              }`}
            >
              <div className="flex items-center justify-between gap-1.5">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="w-2 h-2 rounded-full bg-[#1A75B8] dark:bg-[#4EA8DE] shrink-0" />
                  <span className="text-[13px] font-bold text-[#171A21] dark:text-white truncate">
                    {routerNode.name}
                  </span>
                </div>
                <div className="flex items-center gap-0.5 shrink-0">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setRenameTarget({
                        key: routerNode.id,
                        defaultName: routerNode.defaultName,
                        value: routerNode.name,
                      });
                    }}
                    title={isEn ? 'Rename device' : 'Перейменувати пристрій'}
                    aria-label={isEn ? 'Rename device' : 'Перейменувати пристрій'}
                    className="p-0.5 rounded opacity-60 group-hover:opacity-100 hover:bg-[#DCE8F2] dark:hover:bg-[#171A21]/60 text-[#4F6070] dark:text-[#C7D5E0] cursor-pointer"
                  >
                    <Pencil className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleFavorite?.(routerNode.id);
                    }}
                    title={
                      routerNode.isFavorite
                        ? isEn
                          ? 'Remove from favorites'
                          : 'Прибрати з вибраних'
                        : isEn
                          ? 'Add to favorites'
                          : 'Додати у вибрані'
                    }
                    aria-label={routerNode.isFavorite ? 'Unfavorite' : 'Favorite'}
                    className={`p-0.5 rounded hover:bg-[#DCE8F2] dark:hover:bg-[#171A21]/60 cursor-pointer ${
                      routerNode.isFavorite
                        ? 'text-amber-500 dark:text-amber-400'
                        : 'text-[#8FA3B5] opacity-70 group-hover:opacity-100 hover:text-amber-500'
                    }`}
                  >
                    <Star className={`w-3.5 h-3.5 ${routerNode.isFavorite ? 'fill-current' : ''}`} />
                  </button>
                </div>
              </div>
              <div className="mt-1.5 pl-0.5 text-[12px] font-mono tabular-nums text-[#3D4E5E] dark:text-[#C7D5E0] truncate">
                {routerNode.displayAddress}
              </div>
            </div>

            {dnsNode && (
              <div className="hidden sm:flex items-center absolute left-[calc(50%+120px)]">
                <div className="w-12 h-[2px] bg-[#94A3B8] dark:bg-[#4A6A86]" aria-hidden="true" />
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => handleNodeClick(dnsNode)}
                  onDoubleClick={() =>
                    setRenameTarget({
                      key: dnsNode.id,
                      defaultName: dnsNode.defaultName,
                      value: dnsNode.name,
                    })
                  }
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') handleNodeClick(dnsNode);
                  }}
                  onContextMenu={(e) => openContextMenu(e, dnsNode)}
                  className={`group w-[170px] text-left rounded-xl px-3.5 py-2.5 bg-white dark:bg-[#2A475E] border-[1.5px] transition-all cursor-pointer ${
                    selectedId === dnsNode.id
                      ? 'border-[#F59E0B] dark:border-[#FBBF24] ring-2 ring-[#F59E0B]/60 dark:ring-[#FBBF24]/70'
                      : 'border-[#C5D2DF] dark:border-[#3A5A75] hover:border-[#1A75B8] dark:hover:border-[#66C0F4]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="w-2 h-2 rounded-full bg-[#1A75B8] dark:bg-[#4EA8DE] shrink-0" />
                      <span className="text-[12px] font-bold text-[#171A21] dark:text-white truncate">
                        {dnsNode.name}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleFavorite?.(dnsNode.id);
                      }}
                      title={
                        dnsNode.isFavorite
                          ? isEn
                            ? 'Remove from favorites'
                            : 'Прибрати з вибраних'
                          : isEn
                            ? 'Add to favorites'
                            : 'Додати у вибрані'
                      }
                      aria-label={dnsNode.isFavorite ? 'Unfavorite' : 'Favorite'}
                      className={`p-0.5 rounded shrink-0 hover:bg-[#DCE8F2] dark:hover:bg-[#171A21]/60 cursor-pointer ${
                        dnsNode.isFavorite
                          ? 'text-amber-500 dark:text-amber-400'
                          : 'text-[#8FA3B5] opacity-70 group-hover:opacity-100 hover:text-amber-500'
                      }`}
                    >
                      <Star className={`w-3 h-3 ${dnsNode.isFavorite ? 'fill-current' : ''}`} />
                    </button>
                  </div>
                  <div className="mt-1 text-[11px] font-mono tabular-nums text-[#4F6070] dark:text-[#B8C7D4] truncate">
                    {dnsNode.displayAddress}
                  </div>
                </div>
              </div>
            )}
          </div>

          <div className="w-[2px] h-7 bg-[#94A3B8] dark:bg-[#4A6A86]" aria-hidden="true" />

          <div className="px-7 py-2 rounded-lg bg-[#E4ECF3] dark:bg-[#101822] border border-[#1A75B8] dark:border-[#4EA8DE] text-[12px] font-bold text-[#1A75B8] dark:text-[#66C0F4] tracking-wide">
            {isEn ? 'LAN Switch' : 'Комутатор LAN'}
          </div>

          {endpointRows.map((row, rowIdx) => (
            <div key={`row-${rowIdx}`} className="w-full flex flex-col items-center">
              <div className="w-[2px] h-5 bg-[#94A3B8] dark:bg-[#4A6A86]" aria-hidden="true" />

              <div
                className="grid w-full max-w-[820px] justify-center gap-x-4"
                style={{
                  gridTemplateColumns: `repeat(${row.length}, minmax(156px, 190px))`,
                }}
              >
                {row.map((node, colIdx) => {
                  const isFirst = colIdx === 0;
                  const isLast = colIdx === row.length - 1;
                  return (
                    <div key={node.id} className="flex flex-col items-center min-w-0">
                      <div className="relative w-full h-5" aria-hidden="true">
                        {row.length > 1 && (
                          <div
                            className="absolute top-0 h-[2px] bg-[#94A3B8] dark:bg-[#4A6A86]"
                            style={{
                              left: isFirst ? '50%' : '-8px',
                              right: isLast ? '50%' : '-8px',
                            }}
                          />
                        )}
                        <div className="absolute top-0 bottom-0 left-1/2 -translate-x-1/2 w-[2px] bg-[#94A3B8] dark:bg-[#4A6A86]" />
                      </div>

                      <div
                        role="button"
                        tabIndex={0}
                        onClick={() => handleNodeClick(node)}
                        onDoubleClick={() =>
                          setRenameTarget({
                            key: node.id,
                            defaultName: node.defaultName,
                            value: node.name,
                          })
                        }
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') handleNodeClick(node);
                        }}
                        onContextMenu={(e) => openContextMenu(e, node)}
                        title={
                          isEn
                            ? `${node.name} (${node.displayAddress}) — Click to select, double-click to rename, right-click for actions`
                            : `${node.name} (${node.displayAddress}) — Клік: вибрати, подвійний клік: перейменувати, правий клік: меню`
                        }
                        className={`group w-full min-h-[82px] text-left rounded-xl px-3.5 py-3 bg-white dark:bg-[#2A475E] border-[1.5px] transition-all cursor-pointer ${getNodeCardBorder(node)}`}
                      >
                        <div className="flex items-center justify-between gap-1 min-w-0">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className={`w-2 h-2 rounded-full shrink-0 ${getNodeDotColor(node.kind)}`} />
                            <span className="text-[12.5px] font-bold text-[#171A21] dark:text-white truncate">
                              {node.name}
                            </span>
                          </div>
                          <div className="flex items-center gap-0.5 shrink-0">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setRenameTarget({
                                  key: node.id,
                                  defaultName: node.defaultName,
                                  value: node.name,
                                });
                              }}
                              title={isEn ? 'Rename device' : 'Перейменувати пристрій'}
                              aria-label={isEn ? 'Rename device' : 'Перейменувати пристрій'}
                              className="p-0.5 rounded opacity-55 group-hover:opacity-100 hover:bg-[#DCE8F2] dark:hover:bg-[#171A21]/60 text-[#4F6070] dark:text-[#C7D5E0] cursor-pointer"
                            >
                              <Pencil className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onToggleFavorite?.(node.id);
                              }}
                              title={
                                node.isFavorite
                                  ? isEn
                                    ? 'Remove from favorites'
                                    : 'Прибрати з вибраних'
                                  : isEn
                                    ? 'Add to favorites'
                                    : 'Додати у вибрані'
                              }
                              aria-label={node.isFavorite ? 'Unfavorite' : 'Favorite'}
                              className={`p-0.5 rounded hover:bg-[#DCE8F2] dark:hover:bg-[#171A21]/60 cursor-pointer ${
                                node.isFavorite
                                  ? 'text-amber-500 dark:text-amber-400'
                                  : 'text-[#8FA3B5] opacity-70 group-hover:opacity-100 hover:text-amber-500'
                              }`}
                            >
                              <Star className={`w-3.5 h-3.5 ${node.isFavorite ? 'fill-current' : ''}`} />
                            </button>
                          </div>
                        </div>
                        <div className="mt-1.5 text-[11.5px] font-mono tabular-nums text-[#3D4E5E] dark:text-[#DCE6F0] truncate">
                          {node.displayAddress}
                        </div>
                        <div className="mt-0.5 text-[11px] font-mono text-[#5B6E7F] dark:text-[#B8C7D4] truncate">
                          {node.subtitle || '—'}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}

          {devices.length === 0 && (
            <p className="mt-5 text-[11px] text-[#5B6E7F] dark:text-[#8FA3B5] text-center">
              {isEn
                ? 'Showing configured router, workstation, and printers. Click "Scan all devices" to discover PCs, printers, and phones on the LAN.'
                : 'Показано налаштований роутер, робочу станцію та принтери. Натисніть «Сканувати пристрої», щоб знайти ПК, принтери та телефони в мережі.'}
            </p>
          )}
        </div>
      </div>

      {/* Excel-style bottom zoom status bar — unified with UI surface */}
      <div className="px-5 py-2 border-t border-[#C5D2DF] dark:border-[#3A5A75]/70 bg-[#F4F7FA] dark:bg-[#1B2838] flex items-center justify-between gap-3 text-[11px] text-[#4F6070] dark:text-[#8FA3B5] shrink-0">
        <span className="truncate">
          {spaceHeld
            ? isEn
              ? 'Pan mode active — drag to move diagram'
              : 'Режим пересування — тягніть мишею для прокрутки схеми'
            : isEn
              ? 'Tip: Ctrl+Scroll zoom · Space+Drag pan · Drag bottom edge to resize'
              : 'Підказка: Ctrl+колесо — масштаб · Space+миша — пересування · нижній край — висота'}
        </span>

        <div
          role="group"
          aria-label={isEn ? 'Diagram zoom slider' : 'Бігунок масштабу схеми'}
          className="inline-flex items-center gap-2 shrink-0"
        >
          <button
            type="button"
            onClick={() => setZoom((z) => clampZoom(z - 0.1))}
            disabled={zoom <= 0.5}
            title={isEn ? 'Zoom out (-10%)' : 'Зменшити масштаб (-10%)'}
            aria-label={isEn ? 'Zoom out' : 'Зменшити'}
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
            title={isEn ? 'Slide to adjust diagram zoom' : 'Перетягніть бігунок для зміни масштабу схеми'}
            aria-label={isEn ? 'Zoom percentage' : 'Масштаб у відсотках'}
            className="w-28 sm:w-36 h-1.5 bg-transparent accent-[#1A75B8] dark:accent-[#66C0F4] cursor-pointer"
          />
          <button
            type="button"
            onClick={() => setZoom((z) => clampZoom(z + 0.1))}
            disabled={zoom >= 2}
            title={isEn ? 'Zoom in' : 'Збільшити'}
            aria-label={isEn ? 'Zoom in' : 'Збільшити'}
            className="p-1 rounded hover:bg-[#DCE8F2] dark:hover:bg-[#2A475E] disabled:opacity-40 cursor-pointer"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setZoom(1)}
            title={isEn ? 'Reset zoom to 100%' : 'Скинути масштаб до 100%'}
            className="px-1.5 py-0.5 rounded font-mono tabular-nums text-[#171A21] dark:text-white hover:bg-[#DCE8F2] dark:hover:bg-[#2A475E] min-w-[44px] text-center cursor-pointer"
          >
            {Math.round(zoom * 100)}%
          </button>
          {zoom !== 1 && (
            <button
              type="button"
              onClick={() => setZoom(1)}
              title={isEn ? 'Reset 1:1' : 'Скинути 1:1'}
              aria-label={isEn ? 'Reset 1:1' : 'Скинути 1:1'}
              className="p-1 rounded text-[#1A75B8] dark:text-[#66C0F4] hover:bg-[#DCE8F2] dark:hover:bg-[#2A475E] cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>

      {/* Right-click type-aware context menu */}
      {menuState && (
        <div
          ref={menuRef}
          role="menu"
          style={{ left: menuState.x, top: menuState.y }}
          className="fixed z-50 w-[248px] rounded-xl bg-white dark:bg-[#171A21] border border-[#C5D2DF] dark:border-[#3A5A75] shadow-2xl overflow-hidden text-xs text-[#171A21] dark:text-[#E3ECF3]"
        >
          <div className="px-3.5 py-2.5 bg-[#E8EEF4] dark:bg-[#101822] border-b border-[#C5D2DF] dark:border-[#2A3F54]">
            <div className="font-semibold text-[#171A21] dark:text-white truncate">{menuState.node.name}</div>
            <div className="mt-0.5 font-mono tabular-nums text-[#1A75B8] dark:text-[#66C0F4] select-all truncate">
              {menuState.node.ip || menuState.node.displayAddress}
            </div>
          </div>

          <div className="py-1">
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                const n = menuState.node;
                onToggleFavorite?.(n.id);
                setMenuState(null);
              }}
              className="w-full px-3.5 py-2 text-left flex items-center gap-2.5 hover:bg-[#E8EEF4] dark:hover:bg-[#2A475E] transition-colors cursor-pointer"
            >
              <Star
                className={`w-3.5 h-3.5 shrink-0 ${
                  menuState.node.isFavorite
                    ? 'text-amber-500 fill-amber-500'
                    : 'text-[#8FA3B5]'
                }`}
              />
              <span>
                {menuState.node.isFavorite
                  ? isEn
                    ? 'Remove from favorites'
                    : 'Прибрати з вибраних'
                  : isEn
                    ? 'Add to favorites'
                    : 'Додати у вибрані'}
              </span>
            </button>

            <button
              type="button"
              role="menuitem"
              onClick={() => {
                const n = menuState.node;
                setRenameTarget({
                  key: n.id,
                  defaultName: n.defaultName,
                  value: n.name,
                });
                setMenuState(null);
              }}
              className="w-full px-3.5 py-2 text-left flex items-center gap-2.5 hover:bg-[#E8EEF4] dark:hover:bg-[#2A475E] transition-colors cursor-pointer"
            >
              <Pencil className="w-3.5 h-3.5 text-[#1A75B8] dark:text-[#66C0F4] shrink-0" />
              <span>{isEn ? 'Rename device…' : 'Перейменувати пристрій…'}</span>
            </button>

            {menuState.node.ip && menuState.node.ip !== '—' && (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  onCopyIp(menuState.node.ip);
                  setMenuState(null);
                }}
                className="w-full px-3.5 py-2 text-left flex items-center gap-2.5 hover:bg-[#E8EEF4] dark:hover:bg-[#2A475E] transition-colors cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5 text-[#1A75B8] dark:text-[#66C0F4] shrink-0" />
                <span>{isEn ? 'Copy IP address' : 'Копіювати IP'}</span>
              </button>
            )}

            {canBrowseShares(menuState.node) && (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  onBrowseShares(menuState.node.ip);
                  setMenuState(null);
                }}
                className="w-full px-3.5 py-2 text-left flex items-center gap-2.5 hover:bg-[#E8EEF4] dark:hover:bg-[#2A475E] transition-colors cursor-pointer"
              >
                <FolderOpen className="w-3.5 h-3.5 text-[#4C6B22] dark:text-[#A4D007] shrink-0" />
                <span>{isEn ? 'Network folders & files' : 'Мережеві папки та файли'}</span>
              </button>
            )}

            {menuState.node.webUrl && (
              <a
                role="menuitem"
                href={menuState.node.webUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => setMenuState(null)}
                className="w-full px-3.5 py-2 text-left flex items-center gap-2.5 hover:bg-[#E8EEF4] dark:hover:bg-[#2A475E] transition-colors"
              >
                <ExternalLink className="w-3.5 h-3.5 text-[#1A75B8] dark:text-[#66C0F4] shrink-0" />
                <span>{isEn ? 'Open in browser (Web)' : 'Відкрити у браузері (Web)'}</span>
              </a>
            )}

            {canAddAsPrinter(menuState.node) && (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  const n = menuState.node;
                  onAddPrinter({
                    id: `p-${Date.now()}`,
                    name: n.name !== n.ip ? n.name : `Printer_${n.ip.replace(/\./g, '_')}`,
                    location: '',
                    host: n.ip,
                    protocol: n.printerProto,
                    port: n.printerPort,
                    queueName: n.printerProto === 'ipp' ? 'ipp/print' : n.printerProto === 'lpr' ? 'lp' : '',
                    driver: 'Microsoft IPP Class Driver',
                    isDefault: false,
                    testPage: false,
                    checkReachability: true,
                    autoDriverWindowsUpdate: true,
                    enabled: true,
                  });
                  setMenuState(null);
                }}
                className="w-full px-3.5 py-2 text-left flex items-center gap-2.5 hover:bg-[#E8EEF4] dark:hover:bg-[#2A475E] transition-colors cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5 text-[#4C6B22] dark:text-[#A4D007] shrink-0" />
                <span>{isEn ? 'Add as printer' : 'Додати як принтер'}</span>
              </button>
            )}
          </div>
        </div>
      )}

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
                {isEn ? 'Rename device' : 'Перейменувати пристрій'}
              </h3>
              <p className="mt-0.5 text-[11px] text-[#5B6E7F] dark:text-[#8F98A0]">
                {isEn ? `Default: ${renameTarget.defaultName}` : `За замовчуванням: ${renameTarget.defaultName}`}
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
                {isEn ? 'Reset name' : 'Скинути назву'}
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setRenameTarget(null)}
                  className="px-3 py-1.5 text-xs font-medium rounded-lg border border-[#C5D2DF] dark:border-[#3A5A75] text-[#4F6070] dark:text-[#C7D5E0] hover:bg-[#F4F7FA] dark:hover:bg-[#2A475E] cursor-pointer"
                >
                  {isEn ? 'Cancel' : 'Скасувати'}
                </button>
                <button
                  type="submit"
                  className="steam-btn-primary px-3.5 py-1.5 text-xs font-semibold rounded-lg cursor-pointer"
                >
                  {isEn ? 'Save' : 'Зберегти'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </section>
  );
}
