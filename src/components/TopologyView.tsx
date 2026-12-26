import { useMemo, useState } from 'react';
import { Check, Copy, Terminal } from 'lucide-react';
import { Lang, UI_TEXT } from '../i18n';
import { NetworkConfig, NetworkPrinter, TargetOS } from '../types';
import {
  COMMON_CIDR_OPTIONS,
  calculateSubnet,
  checkPrinterSubnetWarning,
  cidrToMask,
} from '../utils/network';
import { getQuickCommands } from '../utils/scriptGenerators';
import { PROTOCOL_DEFAULTS } from '../utils/presets';

interface TopologyViewProps {
  lang: Lang;
  network: NetworkConfig;
  printers: NetworkPrinter[];
  targetOS: TargetOS;
}

export function TopologyView({ lang, network, printers, targetOS }: TopologyViewProps) {
  const t = UI_TEXT[lang];
  const [calcIp, setCalcIp] = useState(network.ipMode === 'static' ? network.ipAddress : '192.168.1.100');
  const [calcMask, setCalcMask] = useState(network.ipMode === 'static' ? network.subnetMask : '255.255.255.0');
  const [copiedCmd, setCopiedCmd] = useState<string | null>(null);

  const subnet = useMemo(() => calculateSubnet(calcIp, calcMask), [calcIp, calcMask]);
  const activePrinters = printers.filter((p) => p.enabled);
  const quickCommands = useMemo(
    () => getQuickCommands(targetOS, network, activePrinters[0] || printers[0]),
    [targetOS, network, activePrinters, printers]
  );

  const copyCommand = async (cmd: string) => {
    try {
      await navigator.clipboard.writeText(cmd);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = cmd;
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
    }
    setCopiedCmd(cmd);
    setTimeout(() => setCopiedCmd(null), 1500);
  };

  const nodes = useMemo(() => {
    return [
      {
        id: 'pc',
        kind: 'pc' as const,
        label: network.adapterName || t.adapter,
        sub: network.ipMode === 'dhcp' ? t.dhcpAutomatic : network.ipAddress || '—',
        extra: network.workgroup ? `${t.groupPrefix}: ${network.workgroup}` : t.workstation,
        mismatch: false,
      },
      ...activePrinters.slice(0, 6).map((p) => ({
        id: p.id,
        kind: 'printer' as const,
        label: p.name.length > 18 ? p.name.slice(0, 17) + '…' : p.name,
        sub: p.host,
        extra: `${PROTOCOL_DEFAULTS[p.protocol].shortLabel}${p.isDefault ? (lang === 'uk' ? ' · осн.' : ' · def.') : ''}`,
        mismatch: Boolean(checkPrinterSubnetWarning(p, network)),
      })),
    ];
  }, [network, activePrinters, t, lang]);

  const svgWidth = 880;
  const colCount = Math.max(nodes.length, 1);
  const spacing = svgWidth / (colCount + 1);
  const nodeWidth = Math.min(184, Math.max(124, spacing - 16));

  return (
    <div className="space-y-8">
      <section className="rounded-xl bg-white dark:bg-[#2A475E]/65 border border-[#C5D2DF] dark:border-[#3A5A75]/70 overflow-hidden">
        <div className="px-6 py-5 border-b border-[#C5D2DF] dark:border-[#3A5A75]/70 flex flex-col sm:flex-row sm:items-baseline justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-[#171A21] dark:text-white">{t.topologyTitle}</h2>
            <p className="mt-0.5 text-xs text-[#5B6E7F] dark:text-[#8F98A0]">
              {t.topologyHint} ({activePrinters.length})
            </p>
          </div>
          {network.ipMode === 'static' && (
            <span className="text-xs font-mono tabular-nums text-[#5B6E7F] dark:text-[#8F98A0]">
              {t.maskLabel}: {network.subnetMask}
            </span>
          )}
        </div>

        <div className="p-6 overflow-x-auto">
          <svg viewBox={`0 0 ${svgWidth} 300`} className="w-full min-w-[680px] h-auto" role="img" aria-label={t.topologyTitle}>
            <line x1={svgWidth / 2} y1={76} x2={svgWidth / 2} y2={122} className="stroke-slate-300 dark:stroke-[#3A5A75]" strokeWidth="2" />
            <rect x={svgWidth / 2 - 115} y={16} width={230} height={60} rx={10} className="fill-slate-50 dark:fill-[#171A21] stroke-slate-300 dark:stroke-[#3A5A75]" strokeWidth="1.5" />
            <text x={svgWidth / 2} y={39} textAnchor="middle" className="fill-slate-900 dark:fill-slate-100 text-[12px] font-semibold">
              {t.routerGateway}
            </text>
            <text x={svgWidth / 2} y={59} textAnchor="middle" className="fill-slate-500 dark:fill-slate-400 text-[11px]" style={{ fontFamily: 'JetBrains Mono, monospace' }}>
              {network.ipMode === 'dhcp' ? t.dhcpServer : network.gateway || t.noGateway}
            </text>

            {(network.dnsPrimary || network.dnsSecondary) && (
              <>
                <line x1={svgWidth / 2 + 115} y1={46} x2={svgWidth / 2 + 185} y2={46} className="stroke-slate-300 dark:stroke-[#3A5A75]" strokeWidth="1.5" strokeDasharray="4 4" />
                <rect x={svgWidth / 2 + 185} y={22} width={180} height={48} rx={8} className="fill-white dark:fill-[#171A21]/60 stroke-slate-200 dark:stroke-slate-800" strokeWidth="1" />
                <text x={svgWidth / 2 + 275} y={42} textAnchor="middle" className="fill-slate-600 dark:fill-slate-300 text-[10px] font-medium">
                  {t.dnsLabel}
                </text>
                <text x={svgWidth / 2 + 275} y={58} textAnchor="middle" className="fill-slate-500 dark:fill-slate-400 text-[10.5px]" style={{ fontFamily: 'JetBrains Mono, monospace' }}>
                  {[network.dnsPrimary, network.dnsSecondary].filter(Boolean).join(' · ')}
                </text>
              </>
            )}

            <rect x={110} y={122} width={svgWidth - 220} height={34} rx={8} className="fill-slate-100 dark:fill-[#2A475E] stroke-slate-300 dark:stroke-[#3A5A75]" strokeWidth="1.5" />
            <text x={svgWidth / 2} y={143} textAnchor="middle" className="fill-slate-700 dark:fill-slate-300 text-[11px] font-medium" style={{ fontFamily: 'JetBrains Mono, monospace' }}>
              {t.lanSwitch} · {network.ipMode === 'static' ? `${subnet?.networkAddress || network.ipAddress}` : t.autoDhcpSubnet}
            </text>

            {nodes.map((node, i) => {
              const cx = spacing * (i + 1);
              return (
                <g key={node.id}>
                  <line
                    x1={cx}
                    y1={156}
                    x2={cx}
                    y2={198}
                    className={node.mismatch ? 'stroke-amber-500' : node.kind === 'pc' ? 'stroke-blue-600 dark:stroke-[#66C0F4]' : 'stroke-slate-300 dark:stroke-[#3A5A75]'}
                    strokeWidth="2"
                  />
                  <rect
                    x={cx - nodeWidth / 2}
                    y={198}
                    width={nodeWidth}
                    height={80}
                    rx={10}
                    className={
                      node.mismatch
                        ? 'fill-amber-50 dark:fill-amber-950/30 stroke-amber-500'
                        : node.kind === 'pc'
                          ? 'fill-blue-50/70 dark:fill-[#1A9FFF]/15 stroke-blue-600 dark:stroke-[#66C0F4]'
                          : 'fill-slate-50 dark:fill-[#171A21] stroke-slate-300 dark:stroke-[#3A5A75]'
                    }
                    strokeWidth="1.5"
                  />
                  <text x={cx} y={222} textAnchor="middle" className="fill-slate-900 dark:fill-slate-100 text-[11.5px] font-semibold">
                    {node.label}
                  </text>
                  <text x={cx} y={242} textAnchor="middle" className={node.kind === 'pc' ? 'fill-blue-700 dark:fill-[#66C0F4] text-[10.5px]' : 'fill-slate-600 dark:fill-slate-300 text-[10.5px]'} style={{ fontFamily: 'JetBrains Mono, monospace' }}>
                    {node.sub}
                  </text>
                  <text x={cx} y={261} textAnchor="middle" className={node.mismatch ? 'fill-amber-700 dark:fill-amber-400 text-[10px] font-medium' : 'fill-slate-500 dark:fill-slate-400 text-[10px]'}>
                    {node.mismatch ? t.outOfSubnet : node.extra}
                  </text>
                </g>
              );
            })}
          </svg>

          {activePrinters.length > 6 && (
            <p className="mt-3 text-xs text-[#5B6E7F] dark:text-[#8F98A0] text-center">
              {t.firstShownPrinters(activePrinters.length)}
            </p>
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
                setCalcIp(network.ipAddress || '192.168.10.50');
                setCalcMask(network.subnetMask || '255.255.255.0');
              }}
              className="text-xs font-medium text-[#1A75B8] dark:text-[#66C0F4] hover:underline whitespace-nowrap shrink-0"
            >
              {t.fromProfile}
            </button>
          </div>

          <div className="p-6 space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-[#354656] dark:text-[#C7D5E0] mb-1.5">{t.ipAddress}</label>
                <input
                  type="text"
                  value={calcIp}
                  onChange={(e) => setCalcIp(e.target.value)}
                  className="w-full px-3.5 py-2 text-sm font-mono tabular-nums rounded-lg bg-[#F4F7FA] dark:bg-[#101822] border border-[#B4C4D4] dark:border-[#3A5A75] text-[#171A21] dark:text-white focus:outline-none focus:border-[#66C0F4]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#354656] dark:text-[#C7D5E0] mb-1.5">{t.subnetMask}</label>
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
                  [t.calcRows.usable, subnet.usableHosts.toLocaleString(lang === 'uk' ? 'uk-UA' : 'en-US')],
                  [t.calcRows.classType, `${t.calcRows.classWord} ${subnet.ipClass} · ${subnet.isPrivate ? t.calcRows.privateNet : t.calcRows.publicNet}`],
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
              const isCopied = copiedCmd === item.cmd;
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
                    onClick={() => copyCommand(item.cmd)}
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
    </div>
  );
}
