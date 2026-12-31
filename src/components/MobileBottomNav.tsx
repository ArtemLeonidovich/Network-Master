import {
  FileCode2,
  Gauge,
  Grid2x2,
  Info,
  Network,
  Printer,
  Radar,
  Radio,
  Router,
  Settings,
  Shield,
  SlidersHorizontal,
  Wifi,
  X,
} from 'lucide-react';
import { Lang, UI_TEXT } from '../i18n';
import { NavSection } from '../types';
import { isAndroidApp, openAndroidSystemSettings } from '../utils/androidBridge';

interface MobileBottomNavProps {
  lang: Lang;
  activeSection: NavSection;
  moreOpen: boolean;
  onMoreOpenChange: (open: boolean) => void;
  onSelectSection: (section: NavSection) => void;
  printerCount: number;
}

export function MobileBottomNav({
  lang,
  activeSection,
  moreOpen,
  onMoreOpenChange,
  onSelectSection,
  printerCount,
}: MobileBottomNavProps) {
  const t = UI_TEXT[lang];
  const isUk = lang === 'uk';
  const androidNative = isAndroidApp();

  const primaryTabs: Array<{ id: NavSection; label: string; icon: typeof Network }> = [
    { id: 'network', label: isUk ? 'Мережа' : 'Network', icon: Network },
    { id: 'devices', label: isUk ? 'Пристрої' : 'Devices', icon: Radar },
    { id: 'vpn', label: 'VPN', icon: Shield },
    { id: 'hotspot', label: 'Wi-Fi', icon: Radio },
  ];

  const secondaryItems: Array<{
    id: NavSection;
    label: string;
    subtitle: string;
    icon: typeof Printer;
    meta?: string;
  }> = [
    {
      id: 'printers',
      label: t.nav.printers,
      subtitle: isUk ? 'RAW 9100 / IPP / тест друку' : 'RAW 9100 / IPP / test print',
      icon: Printer,
      meta: String(printerCount),
    },
    {
      id: 'router',
      label: t.nav.router,
      subtitle: isUk ? 'Адмін-панель, Wi-Fi та DHCP' : 'Admin panel, Wi-Fi & DHCP',
      icon: Router,
    },
    {
      id: 'speedtest',
      label: t.nav.speedtest,
      subtitle: isUk ? 'Ping, завантаження, віддача' : 'Ping, download & upload',
      icon: Gauge,
    },
    {
      id: 'script',
      label: t.nav.script,
      subtitle: isUk ? 'Скрипти та відкат DHCP' : 'Scripts & DHCP rollback',
      icon: FileCode2,
    },
    {
      id: 'settings',
      label: t.nav.settings,
      subtitle: isUk ? 'Система та скидання мережі' : 'System & network reset',
      icon: Settings,
    },
    {
      id: 'updates',
      label: t.nav.updates,
      subtitle: isUk ? 'Оновлення, APK та інструкція' : 'Updates, APK & guide',
      icon: Info,
    },
  ];

  const isSecondaryActive = secondaryItems.some(
    (item) => item.id === activeSection || (item.id === 'updates' && activeSection === 'guide')
  );

  return (
    <>
      {/* Android Material-style slide-up Bottom Sheet for secondary tools */}
      {moreOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex flex-col justify-end">
          <div
            className="fixed inset-0 bg-[#0D131A]/70 backdrop-blur-xs"
            onClick={() => onMoreOpenChange(false)}
            aria-hidden="true"
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-label={isUk ? 'Інструменти мережі' : 'Network tools'}
            className="relative z-10 w-full max-h-[82vh] overflow-y-auto rounded-t-3xl bg-[#F4F7FA] dark:bg-[#171A21] border-t border-[#C5D2DF] dark:border-[#3A5A75] px-4 pt-2 pb-6 shadow-2xl"
          >
            <div className="w-10 h-1.5 rounded-full bg-[#B5C4D4] dark:bg-[#3A5A75] mx-auto mb-3" />

            <div className="flex items-center justify-between pb-3 mb-3 border-b border-[#C5D2DF] dark:border-[#2A3F54]">
              <h2 className="text-sm font-bold text-[#171A21] dark:text-white">
                {isUk ? 'Усі інструменти' : 'All Tools'}
              </h2>
              <button
                type="button"
                onClick={() => onMoreOpenChange(false)}
                aria-label={t.closeMenu}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[#4F6070] dark:text-[#8F98A0] active:bg-[#DCE8F2] dark:active:bg-[#2A475E]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              {secondaryItems.map((item) => {
                const Icon = item.icon;
                const active =
                  activeSection === item.id || (item.id === 'updates' && activeSection === 'guide');
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      onSelectSection(item.id);
                      onMoreOpenChange(false);
                    }}
                    className={`min-h-[60px] flex items-center gap-3 p-3 rounded-2xl text-left transition-colors border cursor-pointer ${
                      active
                        ? 'bg-[#DCE8F2] dark:bg-[#2A475E] border-[#1A9FFF] text-[#0F4E80] dark:text-[#66C0F4]'
                        : 'bg-white dark:bg-[#1B2838] border-[#C5D2DF] dark:border-[#2A3F54] text-[#171A21] dark:text-[#C7D5E0] active:bg-[#E6EEF5] dark:active:bg-[#24384C]'
                    }`}
                  >
                    <Icon className="w-5 h-5 shrink-0" />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-xs font-semibold truncate">{item.label}</span>
                        {item.meta && (
                          <span className="text-[11px] font-mono tabular-nums opacity-75">
                            {item.meta}
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-[#4F6070] dark:text-[#8F98A0] truncate">
                        {item.subtitle}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>

            {androidNative && (
              <div className="mt-4 pt-3 border-t border-[#C5D2DF] dark:border-[#2A3F54]">
                <div className="text-[11px] font-semibold text-[#4F6070] dark:text-[#8F98A0] mb-2">
                  {isUk ? 'Системні параметри Android' : 'Android System Settings'}
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      openAndroidSystemSettings('wifi');
                      onMoreOpenChange(false);
                    }}
                    className="min-h-[44px] flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-xl bg-white dark:bg-[#1B2838] border border-[#C5D2DF] dark:border-[#2A3F54] text-xs font-medium text-[#171A21] dark:text-[#C7D5E0] whitespace-nowrap"
                  >
                    <Wifi className="w-3.5 h-3.5 text-[#1A9FFF]" />
                    <span>Wi-Fi</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      openAndroidSystemSettings('hotspot');
                      onMoreOpenChange(false);
                    }}
                    className="min-h-[44px] flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-xl bg-white dark:bg-[#1B2838] border border-[#C5D2DF] dark:border-[#2A3F54] text-xs font-medium text-[#171A21] dark:text-[#C7D5E0] whitespace-nowrap"
                  >
                    <Radio className="w-3.5 h-3.5 text-[#1A9FFF]" />
                    <span>{isUk ? 'Хот-спот' : 'Hotspot'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      openAndroidSystemSettings('vpn');
                      onMoreOpenChange(false);
                    }}
                    className="min-h-[44px] flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-xl bg-white dark:bg-[#1B2838] border border-[#C5D2DF] dark:border-[#2A3F54] text-xs font-medium text-[#171A21] dark:text-[#C7D5E0] whitespace-nowrap"
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5 text-[#1A9FFF]" />
                    <span>VPN</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Fixed Android thumb-zone bottom navigation bar */}
      <nav
        aria-label={isUk ? 'Мобільна навігація' : 'Mobile navigation'}
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-[#F4F7FA]/95 dark:bg-[#171A21]/95 backdrop-blur-md border-t border-[#C5D2DF] dark:border-[#2A3F54] pb-[env(safe-area-inset-bottom)]"
      >
        <div className="grid grid-cols-5 items-center h-16 px-1">
          {primaryTabs.map(({ id, label, icon: Icon }) => {
            const active = activeSection === id && !moreOpen;
            return (
              <button
                key={id}
                type="button"
                onClick={() => {
                  onMoreOpenChange(false);
                  onSelectSection(id);
                }}
                className={`min-h-[48px] flex flex-col items-center justify-center gap-1 rounded-xl transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'text-[#0F4E80] dark:text-[#66C0F4]'
                    : 'text-[#4F6070] dark:text-[#8F98A0] active:text-[#171A21] dark:active:text-white'
                }`}
              >
                <Icon className={`w-5 h-5 ${active ? 'stroke-[2.3]' : 'stroke-[1.9]'}`} />
                <span className="text-[10px] font-semibold tracking-tight leading-none">
                  {label}
                </span>
              </button>
            );
          })}

          <button
            type="button"
            onClick={() => onMoreOpenChange(!moreOpen)}
            aria-expanded={moreOpen}
            className={`min-h-[48px] flex flex-col items-center justify-center gap-1 rounded-xl transition-colors whitespace-nowrap cursor-pointer ${
              moreOpen || isSecondaryActive
                ? 'text-[#0F4E80] dark:text-[#66C0F4]'
                : 'text-[#4F6070] dark:text-[#8F98A0] active:text-[#171A21] dark:active:text-white'
            }`}
          >
            <Grid2x2 className={`w-5 h-5 ${moreOpen || isSecondaryActive ? 'stroke-[2.3]' : 'stroke-[1.9]'}`} />
            <span className="text-[10px] font-semibold tracking-tight leading-none">
              {isUk ? 'Ще' : 'More'}
            </span>
          </button>
        </div>
      </nav>
    </>
  );
}
