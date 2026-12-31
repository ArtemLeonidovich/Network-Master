import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Gauge,
  Monitor,
  Moon,
  Power,
  Radar,
  Settings2,
  Shield,
  ShieldCheck,
  Sun,
  Wifi,
  X,
} from 'lucide-react';
import { APP_NAME, APP_VERSION } from '../../constants';
import { Lang } from '../../i18n';
import { NetworkPrinter } from '../../types';
import {
  AndroidPlatformInfo,
  AndroidVpnStatus,
  AndroidWifiInfo,
  closeAndroidApp,
  getAndroidPlatformInfo,
  getAndroidVpnStatus,
  getAndroidWifiInfo,
  isAndroidApp,
  setAndroidSystemBarTheme,
} from '../../utils/androidBridge';
import { LanDevice } from '../../utils/networkTools';
import { AndroidNetworkTab } from './AndroidNetworkTab';
import { AndroidDevicesTab } from './AndroidDevicesTab';
import { AndroidVpnTab } from './AndroidVpnTab';
import { AndroidMoreTab, AndroidSpeedTab } from './AndroidSpeedAndMoreTabs';

export type AndroidTab = 'network' | 'devices' | 'vpn' | 'speed' | 'more';

interface AndroidAppShellProps {
  lang: Lang;
  darkMode: boolean;
  printers: NetworkPrinter[];
  lanDevices: LanDevice[];
  onChangeLang: (lang: Lang) => void;
  onToggleDarkMode: () => void;
  onPrintersChange: (printers: NetworkPrinter[]) => void;
  onDevicesChange: (devices: LanDevice[]) => void;
  onExitPreview?: () => void;
}

export function AndroidAppShell({
  lang,
  darkMode,
  printers,
  lanDevices,
  onChangeLang,
  onToggleDarkMode,
  onPrintersChange,
  onDevicesChange,
  onExitPreview,
}: AndroidAppShellProps) {
  const isUk = lang === 'uk';
  const native = isAndroidApp();
  const isForcedAndroidBuild = import.meta.env.VITE_ANDROID_BUILD === 'true';

  const [tab, setTab] = useState<AndroidTab>('network');
  const [wifi, setWifi] = useState<AndroidWifiInfo | null>(() => getAndroidWifiInfo());
  const [vpn, setVpn] = useState<AndroidVpnStatus | null>(() => getAndroidVpnStatus());
  const [platform] = useState<AndroidPlatformInfo | null>(() => getAndroidPlatformInfo());
  const [exitSheetOpen, setExitSheetOpen] = useState(false);
  const [toast, setToast] = useState<{ text: string; kind: 'success' | 'error' } | null>(null);

  const showToast = useCallback((text: string, kind: 'success' | 'error' = 'success') => {
    setToast({ text, kind });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 2800);
    return () => window.clearTimeout(t);
  }, [toast]);

  const refreshWifi = useCallback(() => {
    const next = getAndroidWifiInfo();
    if (next) setWifi(next);
  }, []);

  const refreshVpn = useCallback(() => {
    const next = getAndroidVpnStatus();
    if (next) setVpn(next);
  }, []);

  // Sync Android system status/navigation bar colors with app theme
  useEffect(() => {
    setAndroidSystemBarTheme(darkMode);
  }, [darkMode]);

  // Periodic background refresh + instant native VPN event subscription
  useEffect(() => {
    if (!native) return;
    refreshWifi();
    refreshVpn();
    const onVpnEvent = (e: Event) => {
      const detail = (e as CustomEvent<AndroidVpnStatus>).detail;
      if (detail && typeof detail === 'object') {
        setVpn(detail);
      } else {
        refreshVpn();
      }
    };
    window.addEventListener('anm-android-vpn-state', onVpnEvent);
    const id = window.setInterval(() => {
      refreshWifi();
      refreshVpn();
    }, 3500);
    return () => {
      window.removeEventListener('anm-android-vpn-state', onVpnEvent);
      window.clearInterval(id);
    };
  }, [native, refreshWifi, refreshVpn]);

  // Android hardware Back button integration
  useEffect(() => {
    window.__anmHandleAndroidBack = () => {
      if (exitSheetOpen) {
        setExitSheetOpen(false);
        return true;
      }
      if (tab !== 'network') {
        setTab('network');
        return true;
      }
      setExitSheetOpen(true);
      return true;
    };
    return () => {
      delete window.__anmHandleAndroidBack;
    };
  }, [exitSheetOpen, tab]);

  const navItems: Array<{ id: AndroidTab; labelUk: string; labelEn: string; icon: typeof Wifi }> = [
    { id: 'network', labelUk: 'Мережа', labelEn: 'Network', icon: Wifi },
    { id: 'devices', labelUk: 'Пристрої', labelEn: 'Devices', icon: Radar },
    { id: 'vpn', labelUk: 'VPN', labelEn: 'VPN', icon: Shield },
    { id: 'speed', labelUk: 'Швидкість', labelEn: 'Speed', icon: Gauge },
    { id: 'more', labelUk: 'Ще', labelEn: 'More', icon: Settings2 },
  ];

  return (
    <div className="min-h-[100dvh] flex flex-col bg-[#EDF2F7] dark:bg-[#0F1722] text-[#171A21] dark:text-[#E2EBF2] select-none">
      {/* Compact 52px Mobile Top Bar */}
      <header
        className={`sticky top-0 z-30 bg-white/95 dark:bg-[#171A21]/95 backdrop-blur-md border-b border-[#C5D2DF] dark:border-[#2A3F54] ${
          native ? '' : 'pt-[env(safe-area-inset-top)]'
        }`}
      >
        <div className="min-h-[54px] px-2.5 py-1.5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <img
              src="/assets/aistudio/logo_anm.png"
              alt={APP_NAME}
              className="w-8 h-8 rounded-full object-cover shrink-0 ring-1 ring-[#1A75B8]/30 dark:ring-[#66C0F4]/30"
            />
            <div className="min-w-0 flex-1 leading-tight">
              <div className="text-[13px] sm:text-sm font-bold tracking-[-0.015em] leading-[1.15] text-[#171A21] dark:text-white whitespace-normal break-words">
                {APP_NAME}
              </div>
              <div className="text-[10px] font-mono leading-tight text-[#6B7C8D] dark:text-[#8F98A0] mt-0.5">
                Android v{platform?.versionName || APP_VERSION}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {vpn?.active && (
              <button
                type="button"
                onClick={() => setTab('vpn')}
                className="min-h-[32px] px-2 rounded-lg bg-[#A4D007]/15 text-[#4E7A00] dark:text-[#A4D007] text-[10px] font-bold flex items-center gap-1"
              >
                <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                <span>VPN</span>
              </button>
            )}

            {!native && !isForcedAndroidBuild && onExitPreview && (
              <button
                type="button"
                onClick={onExitPreview}
                title={isUk ? 'Повернутись до десктопної версії' : 'Back to Desktop UI'}
                className="min-h-[32px] px-2 rounded-lg border border-[#C5D2DF] dark:border-[#3A5A75] text-[11px] font-semibold text-[#4F6070] dark:text-[#C7D5E0] flex items-center gap-1"
              >
                <Monitor className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Desktop</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => onChangeLang(lang === 'uk' ? 'en' : 'uk')}
              aria-label="Toggle language"
              className="min-h-[32px] min-w-[34px] px-1.5 rounded-lg bg-[#F4F7FA] dark:bg-[#101822] border border-[#C5D2DF] dark:border-[#2A3F54] text-[11px] font-bold text-[#171A21] dark:text-white"
            >
              {lang === 'uk' ? 'UA' : 'EN'}
            </button>

            <button
              type="button"
              onClick={onToggleDarkMode}
              aria-label="Toggle theme"
              className="min-h-[32px] min-w-[32px] rounded-lg bg-[#F4F7FA] dark:bg-[#101822] border border-[#C5D2DF] dark:border-[#2A3F54] flex items-center justify-center text-[#1A75B8] dark:text-[#66C0F4]"
            >
              {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </div>
      </header>

      {/* Scrollable Mobile Content */}
      <main className="flex-1 w-full max-w-[600px] mx-auto px-3 pt-3 pb-24">
        {tab === 'network' && (
          <AndroidNetworkTab
            lang={lang}
            wifi={wifi}
            onRefreshWifi={refreshWifi}
            onNotify={showToast}
          />
        )}

        {tab === 'devices' && (
          <AndroidDevicesTab
            lang={lang}
            wifi={wifi}
            devices={lanDevices}
            printers={printers}
            onDevicesChange={onDevicesChange}
            onPrintersChange={onPrintersChange}
            onNotify={showToast}
          />
        )}

        {tab === 'vpn' && (
          <AndroidVpnTab
            lang={lang}
            vpn={vpn}
            onRefreshVpn={refreshVpn}
            onNotify={showToast}
          />
        )}

        {tab === 'speed' && <AndroidSpeedTab lang={lang} onNotify={showToast} />}

        {tab === 'more' && (
          <AndroidMoreTab
            lang={lang}
            darkMode={darkMode}
            wifi={wifi}
            platform={platform}
            onChangeLang={onChangeLang}
            onToggleDarkMode={onToggleDarkMode}
            onRequestExit={() => setExitSheetOpen(true)}
            onNotify={showToast}
          />
        )}
      </main>

      {/* Thumb-Zone 5-Tab Bottom Navigation Bar */}
      <nav
        aria-label="Android navigation"
        className={`fixed bottom-0 inset-x-0 z-40 bg-white/95 dark:bg-[#171A21]/95 backdrop-blur-md border-t border-[#C5D2DF] dark:border-[#2A3F54] ${
          native ? '' : 'pb-[env(safe-area-inset-bottom)]'
        }`}
      >
        <div className="max-w-[600px] mx-auto grid grid-cols-5 h-16 px-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            const showVpnDot = item.id === 'vpn' && vpn?.active;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`relative flex flex-col items-center justify-center gap-0.5 min-h-[48px] rounded-xl transition-colors ${
                  active
                    ? 'text-[#1A75B8] dark:text-[#66C0F4] font-bold'
                    : 'text-[#6B7C8D] dark:text-[#8F98A0] font-medium'
                }`}
              >
                <div
                  className={`relative px-3 py-1 rounded-full transition-colors ${
                    active ? 'bg-[#1A75B8]/12 dark:bg-[#66C0F4]/15' : ''
                  }`}
                >
                  <Icon className="w-5 h-5" />
                  {showVpnDot && (
                    <span
                      aria-hidden="true"
                      className="absolute top-0.5 right-1.5 w-2 h-2 rounded-full bg-[#A4D007]"
                    />
                  )}
                </div>
                <span className="text-[10px] leading-tight truncate max-w-full px-0.5">
                  {isUk ? item.labelUk : item.labelEn}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Native-Style Mobile Exit Bottom Sheet */}
      {exitSheetOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end justify-center"
          onClick={() => setExitSheetOpen(false)}
        >
          <div
            className="w-full max-w-[600px] rounded-t-3xl bg-white dark:bg-[#1B2838] border-t border-[#C5D2DF] dark:border-[#2A3F54] p-5 pb-7 space-y-3 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Power className="w-5 h-5 text-red-600 dark:text-red-400" />
                <h3 className="text-base font-bold text-[#171A21] dark:text-white">
                  {isUk ? 'Вихід із додатку' : 'Exit Application'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setExitSheetOpen(false)}
                className="min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center text-[#6B7C8D]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <p className="text-xs text-[#4F6070] dark:text-[#B8C7D4]">
              {vpn?.active
                ? isUk
                  ? 'VPN-тунель зараз активний. Ви можете зупинити його перед виходом або залишити працювати у фоні.'
                  : 'VPN tunnel is currently active. Stop it before exiting or leave it running in the background.'
                : isUk
                  ? 'Завершити роботу Advanced Network Master?'
                  : 'Close Advanced Network Master?'}
            </p>

            <div className="space-y-2 pt-1">
              {vpn?.active && (
                <button
                  type="button"
                  onClick={() => {
                    setExitSheetOpen(false);
                    closeAndroidApp(true);
                  }}
                  className="w-full min-h-[48px] rounded-xl bg-red-600 text-white text-sm font-bold"
                >
                  {isUk ? 'Вимкнути VPN та вийти' : 'Stop VPN & Exit'}
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  setExitSheetOpen(false);
                  if (native) {
                    closeAndroidApp(false);
                  } else if (onExitPreview) {
                    onExitPreview();
                  }
                }}
                className="w-full min-h-[48px] rounded-xl bg-[#1A75B8] dark:bg-[#66C0F4] text-white dark:text-[#0F1722] text-sm font-bold"
              >
                {vpn?.active
                  ? isUk
                    ? 'Вийти (залишити VPN активним)'
                    : 'Exit (Keep VPN Running)'
                  : isUk
                    ? 'Вийти'
                    : 'Exit'}
              </button>

              <button
                type="button"
                onClick={() => setExitSheetOpen(false)}
                className="w-full min-h-[44px] rounded-xl bg-[#F4F7FA] dark:bg-[#101822] text-[#4F6070] dark:text-[#B8C7D4] text-sm font-semibold"
              >
                {isUk ? 'Скасувати' : 'Cancel'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Mobile Toast */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed bottom-20 left-3 right-3 max-w-[560px] mx-auto z-50 flex items-center gap-2 px-4 py-3 rounded-xl text-xs font-medium shadow-lg border ${
            toast.kind === 'error'
              ? 'bg-red-50 dark:bg-red-950 text-red-800 dark:text-red-200 border-red-200 dark:border-red-800'
              : 'bg-[#171A21] dark:bg-[#2A475E] text-white border-[#3A5A75]'
          }`}
        >
          {toast.kind === 'error' ? (
            <AlertTriangle className="w-4 h-4 shrink-0" />
          ) : (
            <CheckCircle2 className="w-4 h-4 shrink-0 text-[#A4D007]" />
          )}
          <span className="truncate">{toast.text}</span>
        </div>
      )}
    </div>
  );
}
