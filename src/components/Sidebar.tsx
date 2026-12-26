import { useRef, useState } from 'react';
import {
  BookOpen,
  Download,
  FileCode2,
  FolderOpen,
  Network,
  Package,
  Plus,
  Printer,
  Radar,
  Router,
  Share2,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { APP_AUTHOR, APP_NAME, APP_VERSION } from '../constants';
import { Lang, UI_TEXT } from '../i18n';
import { ConfigProfile, NavSection } from '../types';

interface SidebarProps {
  lang: Lang;
  activeSection: NavSection;
  onSelectSection: (section: NavSection) => void;
  printerCount: number;
  activePrinterCount: number;
  profiles: ConfigProfile[];
  onSaveProfile: (name: string) => void;
  onLoadProfile: (profile: ConfigProfile) => void;
  onDeleteProfile: (id: string) => void;
  onExportJson: () => void;
  onImportJson: (file: File) => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

const NAV_ICONS: Array<{ id: NavSection; icon: typeof Network }> = [
  { id: 'network', icon: Network },
  { id: 'printers', icon: Printer },
  { id: 'devices', icon: Radar },
  { id: 'router', icon: Router },
  { id: 'script', icon: FileCode2 },
  { id: 'topology', icon: Share2 },
  { id: 'guide', icon: BookOpen },
  { id: 'updates', icon: Package },
];

export function Sidebar({
  lang,
  activeSection,
  onSelectSection,
  printerCount,
  activePrinterCount,
  profiles,
  onSaveProfile,
  onLoadProfile,
  onDeleteProfile,
  onExportJson,
  onImportJson,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const t = UI_TEXT[lang];
  const [saving, setSaving] = useState(false);
  const [profileName, setProfileName] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = profileName.trim();
    if (!trimmed) return;
    onSaveProfile(trimmed);
    setProfileName('');
    setSaving(false);
  };

  const content = (
    <div className="flex flex-col h-full bg-[#F4F7FA] dark:bg-[#171A21] border-r border-[#C5D2DF] dark:border-[#2A3F54]">
      <div className="h-16 px-5 flex items-center justify-between border-b border-[#C5D2DF] dark:border-[#2A3F54] shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <img
            src="/assets/aistudio/Logo_54aff2ad.png"
            alt="Network Master logo"
            className="w-7 h-7 rounded-md shrink-0 object-contain"
          />
          <span className="text-[15px] font-bold tracking-tight text-[#171A21] dark:text-white whitespace-nowrap shrink-0">
            {APP_NAME}
          </span>
        </div>
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label={t.closeMenu}
          className="lg:hidden p-1.5 text-[#4F6070] dark:text-[#8F98A0] hover:text-[#171A21] dark:hover:text-white"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <nav aria-label="Main navigation" className="p-3 space-y-1">
        {NAV_ICONS.map(({ id, icon: Icon }) => {
          const active = activeSection === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => {
                onSelectSection(id);
                onCloseMobile();
              }}
              className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap ${
                active
                  ? 'bg-[#DCE8F2] dark:bg-[#2A475E] text-[#0F4E80] dark:text-[#66C0F4]'
                  : 'text-[#4F6070] dark:text-[#B8C7D4] hover:bg-[#E6EEF5] dark:hover:bg-[#1B2838] hover:text-[#171A21] dark:hover:text-white'
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0 truncate">
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{t.nav[id]}</span>
              </span>
              {id === 'printers' && (
                <span className="text-xs font-mono tabular-nums text-[#6B7C8D] dark:text-[#8F98A0] shrink-0">
                  {activePrinterCount}/{printerCount}
                </span>
              )}
              {id === 'updates' && (
                <span className="text-[11px] font-mono tabular-nums text-[#6B7C8D] dark:text-[#8F98A0] shrink-0">
                  v{APP_VERSION}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="mt-4 pt-4 px-3 border-t border-[#C5D2DF] dark:border-[#2A3F54] flex-1 overflow-y-auto">
        <div className="px-2 mb-2 flex items-center justify-between">
          <span className="text-xs font-semibold text-[#4F6070] dark:text-[#8F98A0]">
            {t.savedProfiles}
          </span>
          <button
            type="button"
            onClick={() => setSaving((v) => !v)}
            aria-label={t.saveProfile}
            className="p-1 text-[#4F6070] dark:text-[#8F98A0] hover:text-[#1A75B8] dark:hover:text-[#66C0F4] transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
        </div>

        {saving && (
          <form onSubmit={handleSave} className="mb-3 px-1 space-y-2">
            <input
              type="text"
              value={profileName}
              onChange={(e) => setProfileName(e.target.value)}
              placeholder={t.profilePlaceholder}
              autoFocus
              className="w-full px-2.5 py-1.5 text-xs rounded-md bg-white dark:bg-[#101822] border border-[#C5D2DF] dark:border-[#3A5A75] text-[#171A21] dark:text-white focus:outline-none focus:border-[#1A9FFF]"
            />
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setSaving(false)}
                className="text-xs text-[#4F6070] dark:text-[#8F98A0] hover:text-[#171A21] dark:hover:text-white"
              >
                {t.cancel}
              </button>
              <button
                type="submit"
                className="steam-btn-primary px-2.5 py-1 text-xs font-semibold rounded-md"
              >
                {t.save}
              </button>
            </div>
          </form>
        )}

        {profiles.length === 0 ? (
          <p className="px-2 text-xs text-[#6B7C8D] dark:text-[#8F98A0]">{t.noProfiles}</p>
        ) : (
          <ul className="space-y-1">
            {profiles.map((prof) => (
              <li
                key={prof.id}
                className="group flex items-center justify-between gap-2 px-2 py-2 rounded-lg hover:bg-[#E6EEF5] dark:hover:bg-[#1B2838] transition-colors"
              >
                <button
                  type="button"
                  onClick={() => {
                    onLoadProfile(prof);
                    onCloseMobile();
                  }}
                  className="flex items-center gap-2 min-w-0 flex-1 text-left"
                >
                  <FolderOpen className="w-3.5 h-3.5 text-[#6B7C8D] dark:text-[#8F98A0] shrink-0" />
                  <span className="min-w-0">
                    <span className="block text-xs font-medium text-[#171A21] dark:text-[#C7D5E0] truncate">
                      {prof.name}
                    </span>
                    <span className="block text-[11px] font-mono tabular-nums text-[#6B7C8D] dark:text-[#8F98A0] truncate">
                      {prof.network.ipMode === 'dhcp' ? 'DHCP' : prof.network.ipAddress} · {prof.printers.length} {lang === 'uk' ? 'пр.' : 'pr.'}
                    </span>
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteProfile(prof.id)}
                  aria-label={prof.name}
                  className="p-1 text-[#6B7C8D] dark:text-[#5F6F7E] hover:text-red-600 dark:hover:text-red-400 opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="p-3 border-t border-[#C5D2DF] dark:border-[#2A3F54] space-y-1.5 shrink-0">
        <button
          type="button"
          onClick={onExportJson}
          className="w-full flex items-center gap-2 px-3 py-2 text-xs font-medium rounded-lg text-[#4F6070] dark:text-[#B8C7D4] hover:bg-[#E6EEF5] dark:hover:bg-[#1B2838] hover:text-[#171A21] dark:hover:text-white transition-colors whitespace-nowrap"
        >
          <Download className="w-3.5 h-3.5 shrink-0" />
          {t.exportJson}
        </button>
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="w-full flex items-center gap-2 px-3 py-2 text-xs font-medium rounded-lg text-[#4F6070] dark:text-[#B8C7D4] hover:bg-[#E6EEF5] dark:hover:bg-[#1B2838] hover:text-[#171A21] dark:hover:text-white transition-colors whitespace-nowrap"
        >
          <Upload className="w-3.5 h-3.5 shrink-0" />
          {t.importJson}
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept="application/json,.json"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) onImportJson(file);
            e.target.value = '';
          }}
        />
        <div className="pt-2 px-3 text-[11px] leading-snug text-[#6B7C8D] dark:text-[#8F98A0]">
          <div className="font-mono tabular-nums">v{APP_VERSION}</div>
          <div>{APP_AUTHOR}</div>
        </div>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block w-64 shrink-0 h-screen sticky top-0">{content}</aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-[#171A21]/70 backdrop-blur-[2px]"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative w-72 max-w-[85vw] h-full z-10">{content}</aside>
        </div>
      )}
    </>
  );
}
