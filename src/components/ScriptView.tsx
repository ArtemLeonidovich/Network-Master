import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  Download,
  RotateCcw,
  ShieldCheck,
} from 'lucide-react';
import { Lang, UI_TEXT } from '../i18n';
import { NetworkConfig, NetworkPrinter, ScriptFormat, TargetOS, ValidationIssue } from '../types';
import { generateScript } from '../utils/scriptGenerators';

interface ScriptViewProps {
  lang: Lang;
  targetOS: TargetOS;
  format: ScriptFormat;
  network: NetworkConfig;
  printers: NetworkPrinter[];
  issues: ValidationIssue[];
  onFormatChange: (format: ScriptFormat) => void;
  onDownload: (content: string, filename: string) => void;
}

export function ScriptView({
  lang,
  targetOS,
  format,
  network,
  printers,
  issues,
  onFormatChange,
  onDownload,
}: ScriptViewProps) {
  const t = UI_TEXT[lang];
  const [mode, setMode] = useState<'apply' | 'rollback'>('apply');
  const [copied, setCopied] = useState(false);

  const generated = useMemo(
    () => generateScript(targetOS, format, network, printers, mode),
    [targetOS, format, network, printers, mode]
  );

  const lines = useMemo(() => generated.content.split('\n'), [generated.content]);
  const errorCount = issues.filter((i) => i.severity === 'error').length;
  const activePrinters = printers.filter((p) => p.enabled);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(generated.content);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = generated.content;
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="space-y-6">
      {errorCount > 0 && mode === 'apply' && (
        <div className="flex items-start gap-3 p-4 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/60 text-amber-900 dark:text-amber-200">
          <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
          <div className="text-xs leading-relaxed">
            <strong className="font-semibold">
              {t.errorsDetected} ({errorCount}):
            </strong>{' '}
            {issues
              .filter((i) => i.severity === 'error')
              .map((i) => i.message)
              .join(' ')}
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="p-4 rounded-xl bg-white dark:bg-[#2A475E]/65 border border-[#C5D2DF] dark:border-[#3A5A75]/70">
          <div className="text-xs text-[#5B6E7F] dark:text-[#8F98A0]">{t.networkMode}</div>
          <div className="mt-1 text-sm font-semibold font-mono tabular-nums text-[#171A21] dark:text-white truncate">
            {mode === 'rollback'
              ? t.rollbackToDhcp
              : network.ipMode === 'dhcp'
                ? t.dhcpAutomatic
                : network.ipAddress}
          </div>
          <div className="mt-0.5 text-xs text-[#5B6E7F] dark:text-[#8F98A0] truncate">
            {t.adapter}: {network.adapterName || '—'}
          </div>
        </div>

        <div className="p-4 rounded-xl bg-white dark:bg-[#2A475E]/65 border border-[#C5D2DF] dark:border-[#3A5A75]/70">
          <div className="text-xs text-[#5B6E7F] dark:text-[#8F98A0]">{t.printersInScript}</div>
          <div className="mt-1 text-sm font-semibold font-mono tabular-nums text-[#171A21] dark:text-white">
            {activePrinters.length}
          </div>
          <div className="mt-0.5 text-xs text-[#5B6E7F] dark:text-[#8F98A0] truncate">
            {activePrinters.length > 0
              ? activePrinters.map((p) => p.name).join(', ')
              : t.noActivePrinters}
          </div>
        </div>

        <div className="p-4 rounded-xl bg-white dark:bg-[#2A475E]/65 border border-[#C5D2DF] dark:border-[#3A5A75]/70">
          <div className="text-xs text-[#5B6E7F] dark:text-[#8F98A0]">{t.outputFile}</div>
          <div className="mt-1 text-sm font-semibold font-mono text-[#171A21] dark:text-white truncate">
            {generated.filename}
          </div>
          <div className="mt-0.5 text-xs text-[#5B6E7F] dark:text-[#8F98A0] tabular-nums">
            {generated.languageLabel} · {lines.length} {t.lines}
          </div>
        </div>
      </div>

      <section className="rounded-xl bg-white dark:bg-[#2A475E]/65 border border-[#C5D2DF] dark:border-[#3A5A75]/70 overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#C5D2DF] dark:border-[#3A5A75]/70 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <div role="group" aria-label="Script mode" className="inline-flex p-1 rounded-lg bg-[#DCE5EE] dark:bg-[#101822]">
              <button
                type="button"
                onClick={() => setMode('apply')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  mode === 'apply'
                    ? 'bg-white dark:bg-[#2A475E] text-[#171A21] dark:text-white shadow-sm'
                    : 'text-[#4F6070] dark:text-[#B8C7D4] hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                {t.applyMode}
              </button>
              <button
                type="button"
                onClick={() => setMode('rollback')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  mode === 'rollback'
                    ? 'bg-white dark:bg-[#2A475E] text-[#171A21] dark:text-white shadow-sm'
                    : 'text-[#4F6070] dark:text-[#B8C7D4] hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                <RotateCcw className="w-3.5 h-3.5" />
                {t.rollbackMode}
              </button>
            </div>

            {targetOS === 'windows' && (
              <div role="group" aria-label="Windows format" className="inline-flex p-1 rounded-lg bg-[#DCE5EE] dark:bg-[#101822]">
                <button
                  type="button"
                  onClick={() => onFormatChange('ps1')}
                  className={`px-3 py-1.5 text-xs font-mono font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    format === 'ps1'
                      ? 'bg-white dark:bg-[#2A475E] text-[#171A21] dark:text-white shadow-sm'
                      : 'text-[#4F6070] dark:text-[#B8C7D4] hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  .ps1 (PowerShell)
                </button>
                <button
                  type="button"
                  onClick={() => onFormatChange('bat')}
                  className={`px-3 py-1.5 text-xs font-mono font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    format === 'bat'
                      ? 'bg-white dark:bg-[#2A475E] text-[#171A21] dark:text-white shadow-sm'
                      : 'text-[#4F6070] dark:text-[#B8C7D4] hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  .bat
                </button>
              </div>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-[#B4C4D4] dark:border-[#3A5A75] text-[#354656] dark:text-[#C7D5E0] hover:bg-[#F4F7FA] dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                  {t.copied}
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  {t.copy}
                </>
              )}
            </button>
            <button
              type="button"
              onClick={() => onDownload(generated.content, generated.filename)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg steam-btn-primary cursor-pointer transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              {t.download} {generated.filename}
            </button>
          </div>
        </div>

        <div className="bg-[#101822] text-slate-100 overflow-auto resize-y min-h-[220px] h-[520px] max-h-[85vh] code-scroll">
          <pre className="py-4 text-[12.5px] leading-6 font-mono">
            <code>
              {lines.map((line, idx) => {
                const trimmed = line.trim();
                const isComment =
                  trimmed.startsWith('#') ||
                  trimmed.startsWith('::') ||
                  trimmed.startsWith('<#') ||
                  trimmed.startsWith('#>');
                return (
                  <div key={idx} className="flex hover:bg-white/[0.04] px-4">
                    <span className="select-none w-10 pr-4 text-right text-slate-500 tabular-nums shrink-0">
                      {idx + 1}
                    </span>
                    <span className={`whitespace-pre ${isComment ? 'text-[#8F98A0] italic' : 'text-slate-100'}`}>
                      {line || ' '}
                    </span>
                  </div>
                );
              })}
            </code>
          </pre>
        </div>
      </section>
    </div>
  );
}
