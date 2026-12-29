import { useEffect, useState } from 'react';
import { Power, RotateCcw, ShieldAlert, X } from 'lucide-react';
import { Lang } from '../i18n';
import { APP_NAME } from '../constants';

interface ExitCountdownModalProps {
  open: boolean;
  lang: Lang;
  countdownSeconds?: number;
  onRestoreAndExit: () => void;
  onExitOnly: () => void;
  onCancel: () => void;
}

export function ExitCountdownModal({
  open,
  lang,
  countdownSeconds = 10,
  onRestoreAndExit,
  onExitOnly,
  onCancel,
}: ExitCountdownModalProps) {
  const isUk = lang === 'uk';
  const [remaining, setRemaining] = useState(countdownSeconds);

  useEffect(() => {
    if (!open) return;
    setRemaining(countdownSeconds);
    const id = window.setInterval(() => {
      setRemaining((prev) => {
        if (prev <= 1) {
          window.clearInterval(id);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [open, countdownSeconds]);

  useEffect(() => {
    if (open && remaining === 0) {
      onExitOnly();
    }
  }, [open, remaining, onExitOnly]);

  if (!open) return null;

  const progressPct = Math.max(0, Math.min(100, Math.round((remaining / countdownSeconds) * 100)));

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="exit-countdown-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0D141C]/75 backdrop-blur-sm"
    >
      <div className="w-full max-w-lg rounded-xl bg-white dark:bg-[#1B2838] border border-[#C5D2DF] dark:border-[#3A5A75] shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-[#D7E2EC] dark:border-[#2A475E] bg-[#F4F7FA] dark:bg-[#171A21]">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-amber-500/15 border border-amber-500/35 flex items-center justify-center shrink-0">
              <Power className="w-4 h-4 text-amber-600 dark:text-amber-400" />
            </div>
            <div className="min-w-0">
              <h2
                id="exit-countdown-title"
                className="text-sm font-bold text-[#171A21] dark:text-white truncate"
              >
                {isUk ? `Завершення роботи ${APP_NAME}` : `Closing ${APP_NAME}`}
              </h2>
              <p className="text-[11px] text-[#5B6E7F] dark:text-[#8F98A0]">
                {isUk
                  ? `Автоматичне завершення через ${remaining} с`
                  : `Auto-closing in ${remaining} s`}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label={isUk ? 'Скасувати' : 'Cancel'}
            className="p-1.5 rounded-md text-[#5B6E7F] dark:text-[#8F98A0] hover:bg-[#DCE5EE] dark:hover:bg-[#2A475E] hover:text-[#171A21] dark:hover:text-white transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4">
          <div className="rounded-lg bg-amber-50/80 dark:bg-amber-950/30 border border-amber-300/70 dark:border-amber-600/40 p-3.5 flex items-start gap-3">
            <ShieldAlert className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
            <div className="space-y-1 text-xs text-[#171A21] dark:text-[#E3ECF3]">
              <p className="font-semibold">
                {isUk
                  ? 'Повернути всі мережеві налаштування системи за замовчуванням?'
                  : 'Restore all system network settings to defaults before exiting?'}
              </p>
              <p className="text-[11px] leading-relaxed text-[#4F6070] dark:text-[#B8C7D4]">
                {isUk
                  ? 'Очистить WinINET та WinHTTP проксі (виправляє WhatsApp Desktop і Microsoft Store), вимкне VPN / точку Wi-Fi, видалить правила Kill Switch та відновить DHCP / DNS / Winsock.'
                  : 'Clears WinINET & WinHTTP proxies (fixes WhatsApp Desktop & Microsoft Store), stops VPN / Wi-Fi Hotspot, removes Kill Switch rules, and resets DHCP / DNS / Winsock.'}
              </p>
            </div>
          </div>

          {/* Countdown bar */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs font-mono tabular-nums">
              <span className="text-[#4F6070] dark:text-[#B8C7D4]">
                {isUk ? 'Зворотний відлік до закриття' : 'Countdown before closing'}
              </span>
              <span className="font-bold text-[#1A75B8] dark:text-[#66C0F4]">{remaining}s</span>
            </div>
            <div className="h-2 w-full rounded-full bg-[#DCE5EE] dark:bg-[#101822] overflow-hidden">
              <div
                className="h-full bg-[#1A9FFF] transition-all duration-1000 ease-linear"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>

          {/* Actions */}
          <div className="flex flex-col gap-2 pt-1">
            <button
              type="button"
              onClick={onRestoreAndExit}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold rounded-lg bg-amber-600 hover:bg-amber-700 text-white transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              {isUk
                ? 'Повернути мережу за замовчуванням (.ps1) і завершити'
                : 'Restore network defaults (.ps1) & Exit'}
            </button>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={onExitOnly}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-[#C5D2DF] dark:border-[#3A5A75] bg-[#F4F7FA] dark:bg-[#101822] text-[#171A21] dark:text-[#C7D5E0] hover:border-[#1A9FFF] transition-colors cursor-pointer"
              >
                {isUk ? `Закрити зараз (${remaining} с)` : `Exit now (${remaining}s)`}
              </button>
              <button
                type="button"
                onClick={onCancel}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-[#C5D2DF] dark:border-[#3A5A75] text-[#4F6070] dark:text-[#8F98A0] hover:text-[#171A21] dark:hover:text-white hover:bg-[#DCE5EE]/50 dark:hover:bg-[#2A475E]/50 transition-colors cursor-pointer"
              >
                {isUk ? 'Скасувати' : 'Cancel'}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
