import { useEffect, useMemo, useRef, useState } from 'react';
import { Copy, ExternalLink, FolderOpen, Printer, Radar, RotateCcw, ZoomIn, ZoomOut } from 'lucide-react';
import { Lang } from '../i18n';
import { NetworkConfig, NetworkPrinter } from '../types';
import {
  LanDevice,
  getSafeRouterAdminUrl,
  isValidSafeIpv4,
  sanitizeHostToken,
} from '../utils/networkTools';

interface MapNode {
  id: string;
  name: string;
  ip: string;
  displayAddress: string;
  subtitle: string;
  kind: 'router' | 'dns' | 'workstation' | 'printer' | 'device';
  webUrl: string | null;
  printerPort: number;
  printerProto: 'raw' | 'ipp' | 'lpr';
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
}

const MAX_PER_ROW = 4;

export function NetworkDeviceMap({
  lang,
  network,
  printers,
  devices,
  onOpenDevices,
  onBrowseShares,
  onAddPrinter,
  onCopyIp,
}: NetworkDeviceMapProps) {
  const isEn = lang === 'en';
  const menuRef = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(1);
  const clampZoom = (v: number) => Math.round(Math.min(2, Math.max(0.5, v)) * 10) / 10;
  const [menuState, setMenuState] = useState<{
    x: number;
    y: number;
    node: MapNode;
  } | null>(null);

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

  const { routerNode, dnsNode, endpointRows, totalEndpoints } = useMemo(() => {
    const gwIp = (network.gateway || '').trim();
    const routerDisplayIp = network.ipMode === 'dhcp' ? (gwIp || 'DHCP') : gwIp || (isEn ? 'No gateway' : 'Без шлюзу');
    const routerSafeIp = isValidSafeIpv4(gwIp) ? gwIp : sanitizeHostToken(gwIp);
    const rNode: MapNode = {
      id: 'router',
      name: isEn ? 'Router / Gateway' : 'Роутер / Шлюз',
      ip: routerSafeIp || routerDisplayIp,
      displayAddress: routerDisplayIp,
      subtitle: '',
      kind: 'router',
      webUrl: routerSafeIp ? getSafeRouterAdminUrl('http', routerSafeIp, 80) : null,
      printerPort: 9100,
      printerProto: 'raw',
    };

    const dnsIp = (network.dnsPrimary || '').trim();
    const dNode: MapNode | null = dnsIp
      ? {
          id: 'dns',
          name: 'DNS',
          ip: dnsIp,
          displayAddress: dnsIp,
          subtitle: '',
          kind: 'dns',
          webUrl: null,
          printerPort: 9100,
          printerProto: 'raw',
        }
      : null;

    const wsIp = network.ipMode === 'dhcp' ? 'DHCP' : (network.ipAddress || '').trim() || '—';
    const wsSub = [network.adapterName, network.workgroup].filter(Boolean).join(' · ');
    const wsNode: MapNode = {
      id: 'workstation',
      name: isEn ? 'Workstation' : 'Робоча станція',
      ip: network.ipMode === 'static' ? (network.ipAddress || '').trim() : '',
      displayAddress: wsIp,
      subtitle: wsSub || (isEn ? 'This computer' : 'Цей ПК'),
      kind: 'workstation',
      webUrl: null,
      printerPort: 9100,
      printerProto: 'raw',
    };

    const seenIps = new Set<string>();
    if (routerSafeIp) seenIps.add(routerSafeIp.toLowerCase());
    if (network.ipMode === 'static' && network.ipAddress.trim()) {
      seenIps.add(network.ipAddress.trim().toLowerCase());
    }

    const others: MapNode[] = [];

    // Enabled printers first (matches reference visual layout)
    for (const pr of printers) {
      if (!pr.enabled) continue;
      const host = pr.host.trim();
      const key = host.toLowerCase();
      if (!host || seenIps.has(key)) continue;
      seenIps.add(key);
      const safeHost = sanitizeHostToken(host);
      others.push({
        id: `printer-${pr.id}`,
        name: pr.name || host,
        ip: safeHost || host,
        displayAddress: `${host}:${pr.port}`,
        subtitle: pr.protocol.toUpperCase(),
        kind: 'printer',
        webUrl: safeHost ? getSafeRouterAdminUrl('http', safeHost, 80) : null,
        printerPort: pr.port,
        printerProto: pr.protocol === 'ipp' ? 'ipp' : pr.protocol === 'lpr' ? 'lpr' : 'raw',
      });
    }

    // All discovered connected LAN devices
    for (const d of devices) {
      const key = d.ip.trim().toLowerCase();
      if (!key || seenIps.has(key)) continue;
      seenIps.add(key);
      const isPrinter = d.type === 'printer' || d.ports.includes(9100) || d.ports.includes(631) || d.ports.includes(515);
      const port = d.ports.includes(631) ? 631 : d.ports.includes(515) ? 515 : 9100;
      const proto = port === 631 ? 'ipp' : port === 515 ? 'lpr' : 'raw';
      const displayAddr = isPrinter && d.ports.some((p) => p === 9100 || p === 631 || p === 515) ? `${d.ip}:${port}` : d.ip;
      const subLabel = isPrinter
        ? proto.toUpperCase()
        : d.type === 'pc'
          ? (d.ports.includes(445) ? (isEn ? 'PC · SMB' : 'ПК · Папки SMB') : (isEn ? 'PC / Server' : 'ПК / Сервер'))
          : d.type === 'ssh'
            ? 'SSH / Linux'
            : d.type === 'web'
              ? 'Web'
              : d.mac && d.mac !== '—'
                ? d.mac
                : (isEn ? 'LAN Device' : 'Пристрій LAN');
      const webUrl = d.ports.includes(443)
        ? getSafeRouterAdminUrl('https', d.ip, 443)
        : d.ports.includes(80)
          ? getSafeRouterAdminUrl('http', d.ip, 80)
          : null;

      others.push({
        id: `lan-${d.ip}`,
        name: d.hostname && d.hostname !== d.ip ? d.hostname : d.ip,
        ip: d.ip,
        displayAddress: displayAddr,
        subtitle: subLabel,
        kind: isPrinter ? 'printer' : 'device',
        webUrl,
        printerPort: port,
        printerProto: proto,
      });
    }

    const allNodes = [wsNode, ...others];
    const rows: MapNode[][] = [];
    for (let i = 0; i < allNodes.length; i += MAX_PER_ROW) {
      rows.push(allNodes.slice(i, i + MAX_PER_ROW));
    }
    return {
      routerNode: rNode,
      dnsNode: dNode,
      endpointRows: rows,
      totalEndpoints: allNodes.length,
    };
  }, [network, printers, devices, isEn]);

  const openContextMenu = (e: React.MouseEvent, node: MapNode) => {
    e.preventDefault();
    e.stopPropagation();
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

  const canBrowseShares = (node: MapNode) =>
    node.kind !== 'dns' && Boolean(node.ip) && node.ip !== 'DHCP';

  const canAddAsPrinter = (node: MapNode) =>
    node.kind === 'device' &&
    Boolean(node.ip) &&
    !printers.some((p) => p.host.trim().toLowerCase() === node.ip.toLowerCase());

  return (
    <section
      aria-label={isEn ? 'Connected Network Devices' : 'Підключені пристрої мережі'}
      className="rounded-xl bg-[#F4F7FA] dark:bg-[#101822] border border-[#C5D2DF] dark:border-[#2A3F54] overflow-hidden shadow-sm"
    >
      {/* Header strip */}
      <div className="px-5 py-3.5 border-b border-[#C5D2DF] dark:border-[#223447] bg-[#E8EEF4] dark:bg-[#141E2B] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2.5 flex-wrap">
            <h2 className="text-sm font-semibold text-[#171A21] dark:text-white">
              {isEn ? 'Connected Network Devices' : 'Підключені пристрої мережі'}
            </h2>
            <span className="text-[11px] font-mono tabular-nums text-[#1A75B8] dark:text-[#66C0F4]">
              {totalEndpoints + (dnsNode ? 2 : 1)}
            </span>
          </div>
          <p className="mt-0.5 text-[11px] text-[#4F6070] dark:text-[#8FA3B5]">
            {isEn
              ? 'Right-click any device to view & copy its IP, browse shared folders, or open its interface.'
              : 'Натисніть правою кнопкою на будь-який пристрій, щоб скопіювати IP, відкрити мережеві папки або веб-панель.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div
            role="group"
            aria-label={isEn ? 'Diagram zoom' : 'Масштаб схеми'}
            className="inline-flex items-center rounded-lg bg-white dark:bg-[#101822] border border-[#C5D2DF] dark:border-[#3A5A75] overflow-hidden"
          >
            <button
              type="button"
              onClick={() => setZoom((z) => clampZoom(z - 0.1))}
              disabled={zoom <= 0.5}
              title={isEn ? 'Zoom out' : 'Зменшити'}
              aria-label={isEn ? 'Zoom out' : 'Зменшити'}
              className="p-1.5 text-[#4F6070] dark:text-[#C7D5E0] hover:bg-[#DCE8F2] dark:hover:bg-[#2A475E] disabled:opacity-40 transition-colors cursor-pointer"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <span className="px-2 text-[11px] font-mono tabular-nums text-[#171A21] dark:text-white min-w-[44px] text-center select-none">
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              onClick={() => setZoom((z) => clampZoom(z + 0.1))}
              disabled={zoom >= 2}
              title={isEn ? 'Zoom in' : 'Збільшити'}
              aria-label={isEn ? 'Zoom in' : 'Збільшити'}
              className="p-1.5 text-[#4F6070] dark:text-[#C7D5E0] hover:bg-[#DCE8F2] dark:hover:bg-[#2A475E] disabled:opacity-40 transition-colors cursor-pointer"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
            {zoom !== 1 && (
              <button
                type="button"
                onClick={() => setZoom(1)}
                title={isEn ? 'Reset zoom' : 'Скинути масштаб'}
                aria-label={isEn ? 'Reset zoom' : 'Скинути масштаб'}
                className="p-1.5 border-l border-[#C5D2DF] dark:border-[#3A5A75] text-[#1A75B8] dark:text-[#66C0F4] hover:bg-[#DCE8F2] dark:hover:bg-[#2A475E] transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={onOpenDevices}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-white hover:bg-[#DCE8F2] dark:bg-[#1F3448] dark:hover:bg-[#2A475E] border border-[#C5D2DF] dark:border-[#3A5A75] text-[#1A75B8] dark:text-[#66C0F4] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Radar className="w-3.5 h-3.5" />
            {isEn ? 'Scan all devices' : 'Сканувати пристрої'}
          </button>
        </div>
      </div>

      {/* Topology Diagram Canvas (matches screenshot style in Dark mode) */}
      <div
        className="px-4 py-7 sm:px-8 overflow-auto bg-[#F4F7FA] dark:bg-[#101822]"
        onWheel={(e) => {
          if (e.ctrlKey || e.metaKey) {
            e.preventDefault();
            setZoom((z) => clampZoom(z + (e.deltaY < 0 ? 0.1 : -0.1)));
          }
        }}
      >
        <div
          className="min-w-[540px] max-w-[920px] mx-auto flex flex-col items-center transition-transform duration-150"
          style={{
            transform: `scale(${zoom})`,
            transformOrigin: 'top center',
          }}
        >
          {/* Top row: Router / Gateway + optional horizontal link to DNS */}
          <div className="relative flex items-center justify-center w-full">
            <button
              type="button"
              onContextMenu={(e) => openContextMenu(e, routerNode)}
              onClick={(e) => openContextMenu(e, routerNode)}
              title={isEn ? 'Right-click for device actions' : 'Правий клік для дій із пристроєм'}
              className="relative z-10 w-[240px] text-left rounded-xl px-4 py-3.5 bg-white dark:bg-[#2A475E] border-[1.5px] border-[#1A75B8] dark:border-[#66C0F4] hover:border-[#0F4E80] dark:hover:border-[#8ED3FA] transition-colors cursor-context-menu focus-visible:outline-2 focus-visible:outline-[#66C0F4] focus-visible:outline-offset-2"
            >
              <div className="flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-[#1A75B8] dark:bg-[#4EA8DE] shrink-0" />
                <span className="text-[13px] font-bold text-[#171A21] dark:text-white truncate">
                  {routerNode.name}
                </span>
              </div>
              <div className="mt-1.5 pl-0.5 text-[12px] font-mono tabular-nums text-[#3D4E5E] dark:text-[#C7D5E0] truncate">
                {routerNode.displayAddress}
              </div>
            </button>

            {dnsNode && (
              <div className="hidden sm:flex items-center absolute left-[calc(50%+120px)]">
                <div className="w-12 h-[2px] bg-[#94A3B8] dark:bg-[#4A6A86]" aria-hidden="true" />
                <button
                  type="button"
                  onContextMenu={(e) => openContextMenu(e, dnsNode)}
                  onClick={(e) => openContextMenu(e, dnsNode)}
                  className="w-[170px] text-left rounded-xl px-3.5 py-2.5 bg-white dark:bg-[#2A475E] border border-[#C5D2DF] dark:border-[#3A5A75] hover:border-[#1A75B8] dark:hover:border-[#66C0F4] transition-colors cursor-context-menu focus-visible:outline-2 focus-visible:outline-[#66C0F4] focus-visible:outline-offset-2"
                >
                  <div className="flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full bg-[#1A75B8] dark:bg-[#4EA8DE] shrink-0" />
                    <span className="text-[12px] font-bold text-[#171A21] dark:text-white truncate">
                      {dnsNode.name}
                    </span>
                  </div>
                  <div className="mt-1 text-[11px] font-mono tabular-nums text-[#4F6070] dark:text-[#B8C7D4] truncate">
                    {dnsNode.displayAddress}
                  </div>
                </button>
              </div>
            )}
          </div>

          {/* Vertical connector from Router to Switch pill */}
          <div className="w-[2px] h-7 bg-[#94A3B8] dark:bg-[#4A6A86]" aria-hidden="true" />

          {/* Switch pill */}
          <div className="px-7 py-2 rounded-lg bg-[#E4ECF3] dark:bg-[#101822] border border-[#1A75B8] dark:border-[#4EA8DE] text-[12px] font-bold text-[#1A75B8] dark:text-[#66C0F4] tracking-wide">
            {isEn ? 'LAN Switch' : 'Комутатор LAN'}
          </div>

          {/* Endpoint rows with bus lines */}
          {endpointRows.map((row, rowIdx) => (
            <div key={`row-${rowIdx}`} className="w-full flex flex-col items-center">
              {/* Vertical drop from switch / previous bus */}
              <div className="w-[2px] h-5 bg-[#94A3B8] dark:bg-[#4A6A86]" aria-hidden="true" />

              {/* Row grid with per-card top bus segments */}
              <div
                className="grid w-full max-w-[820px] justify-center gap-x-4"
                style={{
                  gridTemplateColumns: `repeat(${row.length}, minmax(156px, 190px))`,
                }}
              >
                {row.map((node, colIdx) => {
                  const isWs = node.kind === 'workstation';
                  const isFirst = colIdx === 0;
                  const isLast = colIdx === row.length - 1;
                  return (
                    <div key={node.id} className="flex flex-col items-center min-w-0">
                      {/* Horizontal bus segment connecting siblings */}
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

                      {/* Device Card */}
                      <button
                        type="button"
                        onContextMenu={(e) => openContextMenu(e, node)}
                        onClick={(e) => openContextMenu(e, node)}
                        title={
                          isEn
                            ? `${node.name} (${node.displayAddress}) — right-click for actions`
                            : `${node.name} (${node.displayAddress}) — правий клік для меню`
                        }
                        className={`w-full min-h-[82px] text-left rounded-xl px-3.5 py-3 bg-white dark:bg-[#2A475E] border-[1.5px] transition-colors cursor-context-menu focus-visible:outline-2 focus-visible:outline-offset-2 ${
                          isWs
                            ? 'border-[#4C6B22] dark:border-[#A4D007] hover:border-[#3A5418] dark:hover:border-[#C1EF1E] focus-visible:outline-[#A4D007]'
                            : 'border-[#C5D2DF] dark:border-[#3A5A75] hover:border-[#1A75B8] dark:hover:border-[#66C0F4] focus-visible:outline-[#66C0F4]'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className={`w-2 h-2 rounded-full shrink-0 ${
                              isWs ? 'bg-[#4C6B22] dark:bg-[#A4D007]' : 'bg-[#1A75B8] dark:bg-[#4EA8DE]'
                            }`}
                          />
                          <span className="text-[12.5px] font-bold text-[#171A21] dark:text-white truncate">
                            {node.name}
                          </span>
                        </div>
                        <div className="mt-1.5 text-[11.5px] font-mono tabular-nums text-[#3D4E5E] dark:text-[#DCE6F0] truncate">
                          {node.displayAddress}
                        </div>
                        <div className="mt-0.5 text-[11px] font-mono text-[#5B6E7F] dark:text-[#B8C7D4] truncate">
                          {node.subtitle || '—'}
                        </div>
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}

          {devices.length === 0 && (
            <p className="mt-5 text-[11px] text-[#5B6E7F] dark:text-[#8FA3B5] text-center">
              {isEn
                ? 'Showing configured router, workstation, and printers. Click "Scan all devices" to discover every device on the LAN.'
                : 'Показано налаштований роутер, робочу станцію та принтери. Натисніть «Сканувати пристрої», щоб додати всі пристрої локальної мережі.'}
            </p>
          )}
        </div>
      </div>

      {/* Right-click context menu */}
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
            {menuState.node.ip && (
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
    </section>
  );
}
