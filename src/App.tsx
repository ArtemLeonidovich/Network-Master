/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Menu,
  Moon,
  Power,
  Smartphone,
  Sun,
} from 'lucide-react';
import { APP_AUTHOR, APP_NAME, APP_VERSION } from './constants';
import { Lang, UI_TEXT } from './i18n';
import {
  ConfigProfile,
  NavSection,
  NetworkConfig,
  NetworkPrinter,
  ScriptFormat,
  TargetOS,
} from './types';
import { detectLocalNetworkPrefix, validateNetworkConfig } from './utils/network';
import {
  DEFAULT_ADAPTER_BY_OS,
  INITIAL_NETWORK,
  INITIAL_PRINTERS,
  INITIAL_PROFILES,
} from './utils/presets';
import { generateScript } from './utils/scriptGenerators';
import { Sidebar } from './components/Sidebar';
import { NetworkView } from './components/NetworkView';
import { PrintersView } from './components/PrintersView';
import { DevicesAndSharesView } from './components/DevicesAndSharesView';
import { RouterView } from './components/RouterView';
import { VpnProtocol, VpnView } from './components/VpnView';
import { HotspotView } from './components/HotspotView';
import { SpeedTestView } from './components/SpeedTestView';
import { ScriptView } from './components/ScriptView';
import { TopologyView } from './components/TopologyView';
import { UpdatesAndExeView } from './components/UpdatesAndExeView';
import { SettingsView, buildWindowsFullNetworkResetPs1 } from './components/SettingsView';
import { ExitCountdownModal } from './components/ExitCountdownModal';
import { FlagGB, FlagUA } from './components/LanguageFlags';
import { MobileBottomNav } from './components/MobileBottomNav';
import { AndroidAppShell } from './components/android/AndroidAppShell';
import { LanDevice, NetworkShare, ShareFileEntry } from './utils/networkTools';
import { DEFAULT_HOTSPOT_CONFIG, HotspotConfig } from './utils/hotspotScriptBuilder';
import {
  closeAndroidApp,
  isAndroidApp,
  isAndroidBuildMode,
  saveAndroidFile,
} from './utils/androidBridge';

const STORAGE_KEYS = {
  network: 'network_master_network_v2',
  printers: 'network_master_printers_v2',
  profiles: 'network_master_profiles_v2',
  os: 'network_master_os_v1',
  theme: 'network_master_theme_v1',
  lang: 'network_master_lang_v1',
  session: 'network_master_session_v1',
  deviceNames: 'network_master_device_names_v1',
  favorites: 'network_master_favorites_v1',
  hotspot: 'network_master_hotspot_v1',
};

interface SavedSessionPrefs {
  section?: NavSection;
  networkTab?: 'settings' | 'topology';
  devicesSubTab?: 'devices' | 'shares';
  scriptFormat?: ScriptFormat;
  netMapZoom?: number;
  topoZoom?: number;
  netMapSort?: string;
  topoSort?: string;
  hideLocalIdentity?: boolean;
  vpnRouteEnabled?: boolean;
  vpnProfileName?: string;
  vpnLocationId?: string;
  vpnProtocol?: VpnProtocol;
}

const VALID_SECTIONS: NavSection[] = [
  'network',
  'printers',
  'devices',
  'router',
  'vpn',
  'hotspot',
  'speedtest',
  'script',
  'topology',
  'guide',
  'settings',
  'updates',
];

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw =
      localStorage.getItem(key) ??
      localStorage.getItem(key.replace('network_master', 'merezhmaster'));
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export default function App() {
  const initialSession = useMemo(
    () => readJson<SavedSessionPrefs>(STORAGE_KEYS.session, {}),
    []
  );

  const [section, setSection] = useState<NavSection>(() =>
    initialSession.section && VALID_SECTIONS.includes(initialSession.section)
      ? initialSession.section
      : 'network'
  );
  const [networkTab, setNetworkTab] = useState<'settings' | 'topology'>(() =>
    initialSession.networkTab === 'topology' ? 'topology' : 'settings'
  );
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [mobileMoreOpen, setMobileMoreOpen] = useState(false);
  const [androidMode, setAndroidMode] = useState<boolean>(() => isAndroidBuildMode());

  const [lang, setLang] = useState<Lang>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.lang);
      return saved === 'en' ? 'en' : 'uk';
    } catch {
      return 'uk';
    }
  });

  const [targetOS, setTargetOS] = useState<TargetOS>(() =>
    readJson<TargetOS>(STORAGE_KEYS.os, 'windows')
  );
  const [scriptFormat, setScriptFormat] = useState<ScriptFormat>(() =>
    initialSession.scriptFormat === 'bat' || initialSession.scriptFormat === 'sh' || initialSession.scriptFormat === 'ps1'
      ? initialSession.scriptFormat
      : 'ps1'
  );
  const [network, setNetwork] = useState<NetworkConfig>(() =>
    readJson<NetworkConfig>(STORAGE_KEYS.network, INITIAL_NETWORK)
  );
  const [printers, setPrinters] = useState<NetworkPrinter[]>(() =>
    readJson<NetworkPrinter[]>(STORAGE_KEYS.printers, INITIAL_PRINTERS)
  );
  const [profiles, setProfiles] = useState<ConfigProfile[]>(() =>
    readJson<ConfigProfile[]>(STORAGE_KEYS.profiles, INITIAL_PROFILES)
  );
  const [deviceNames, setDeviceNames] = useState<Record<string, string>>(() =>
    readJson<Record<string, string>>(STORAGE_KEYS.deviceNames, {})
  );
  const [favoriteDevices, setFavoriteDevices] = useState<string[]>(() => {
    const saved = readJson<string[]>(STORAGE_KEYS.favorites, []);
    return Array.isArray(saved) ? saved : [];
  });
  const [netMapZoom, setNetMapZoom] = useState<number>(() =>
    typeof initialSession.netMapZoom === 'number'
      ? Math.min(2, Math.max(0.5, initialSession.netMapZoom))
      : 1
  );
  const [topoZoom, setTopoZoom] = useState<number>(() =>
    typeof initialSession.topoZoom === 'number'
      ? Math.min(2, Math.max(0.5, initialSession.topoZoom))
      : 1
  );
  const [netMapSort, setNetMapSort] = useState<string>(() =>
    typeof initialSession.netMapSort === 'string' ? initialSession.netMapSort : 'default'
  );
  const [topoSort, setTopoSort] = useState<string>(() =>
    typeof initialSession.topoSort === 'string' ? initialSession.topoSort : 'default'
  );
  const [hideLocalIdentity, setHideLocalIdentity] = useState<boolean>(() =>
    Boolean(initialSession.hideLocalIdentity)
  );
  const [vpnRouteEnabled, setVpnRouteEnabled] = useState<boolean>(() =>
    Boolean(initialSession.vpnRouteEnabled)
  );
  const [vpnProfileName, setVpnProfileName] = useState<string>(() =>
    typeof initialSession.vpnProfileName === 'string' ? initialSession.vpnProfileName : ''
  );
  const [vpnLocationId, setVpnLocationId] = useState<string>(() =>
    typeof initialSession.vpnLocationId === 'string' ? initialSession.vpnLocationId : 'nl-ams'
  );
  const [vpnProtocol, setVpnProtocol] = useState<VpnProtocol>(() =>
    initialSession.vpnProtocol === 'os' ||
    initialSession.vpnProtocol === 'tor' ||
    initialSession.vpnProtocol === 'vless' ||
    initialSession.vpnProtocol === 'hysteria2' ||
    initialSession.vpnProtocol === 'tuic'
      ? initialSession.vpnProtocol
      : 'tor'
  );
  const [hotspotConfig, setHotspotConfig] = useState<HotspotConfig>(() => ({
    ...DEFAULT_HOTSPOT_CONFIG,
    ...readJson<Partial<HotspotConfig>>(STORAGE_KEYS.hotspot, {}),
  }));

  // Dark theme by default unless user explicitly switched to light
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem(STORAGE_KEYS.theme) !== 'light';
    } catch {
      return true;
    }
  });

  const [toast, setToast] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);
  const [exitModalOpen, setExitModalOpen] = useState(false);

  // Shared LAN discovery & SMB browsing state between Network tab map and Devices & Shares tab
  const [lanDevices, setLanDevices] = useState<LanDevice[]>([]);
  const [lanShares, setLanShares] = useState<NetworkShare[]>([]);
  const [lanFiles, setLanFiles] = useState<ShareFileEntry[]>([]);
  const [devicesSubTab, setDevicesSubTab] = useState<'devices' | 'shares'>(() =>
    initialSession.devicesSubTab === 'shares' ? 'shares' : 'devices'
  );
  const [selectedShareHost, setSelectedShareHost] = useState('');

  const t = UI_TEXT[lang];

  const showToast = (text: string, kind: 'success' | 'error' = 'success') => {
    setToast({ text, kind });
  };

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 2800);
    return () => window.clearTimeout(timer);
  }, [toast]);

  // Register Android hardware Back button handler when running in desktop layout
  useEffect(() => {
    if (androidMode) return;
    window.__anmHandleAndroidBack = () => {
      if (exitModalOpen) {
        setExitModalOpen(false);
        return true;
      }
      if (mobileMoreOpen) {
        setMobileMoreOpen(false);
        return true;
      }
      if (mobileMenuOpen) {
        setMobileMenuOpen(false);
        return true;
      }
      if (section !== 'network') {
        setSection('network');
        return true;
      }
      setExitModalOpen(true);
      return true;
    };
    return () => {
      delete window.__anmHandleAndroidBack;
    };
  }, [androidMode, exitModalOpen, mobileMoreOpen, mobileMenuOpen, section]);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
    try {
      localStorage.setItem(STORAGE_KEYS.theme, darkMode ? 'dark' : 'light');
    } catch {
      // ignore
    }
  }, [darkMode]);

  useEffect(() => {
    document.documentElement.lang = lang;
    document.title =
      lang === 'uk'
        ? `${APP_NAME} v${APP_VERSION} — налаштування мережі та принтерів`
        : `${APP_NAME} v${APP_VERSION} — network & printer setup`;
    try {
      localStorage.setItem(STORAGE_KEYS.lang, lang);
    } catch {
      // ignore
    }
  }, [lang]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.network, JSON.stringify(network));
    } catch {
      // ignore
    }
  }, [network]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.printers, JSON.stringify(printers));
    } catch {
      // ignore
    }
  }, [printers]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.profiles, JSON.stringify(profiles));
    } catch {
      // ignore
    }
  }, [profiles]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.os, JSON.stringify(targetOS));
    } catch {
      // ignore
    }
  }, [targetOS]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.deviceNames, JSON.stringify(deviceNames));
    } catch {
      // ignore
    }
  }, [deviceNames]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.hotspot, JSON.stringify(hotspotConfig));
    } catch {
      // ignore
    }
  }, [hotspotConfig]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.favorites, JSON.stringify(favoriteDevices));
    } catch {
      // ignore
    }
  }, [favoriteDevices]);

  useEffect(() => {
    const persistSession = () => {
      try {
        const sessionPayload: SavedSessionPrefs = {
          section,
          networkTab,
          devicesSubTab,
          scriptFormat,
          netMapZoom,
          topoZoom,
          netMapSort,
          topoSort,
          hideLocalIdentity,
          vpnRouteEnabled,
          vpnProfileName,
          vpnLocationId,
          vpnProtocol,
        };
        localStorage.setItem(STORAGE_KEYS.session, JSON.stringify(sessionPayload));
        localStorage.setItem(STORAGE_KEYS.network, JSON.stringify(network));
        localStorage.setItem(STORAGE_KEYS.printers, JSON.stringify(printers));
        localStorage.setItem(STORAGE_KEYS.profiles, JSON.stringify(profiles));
        localStorage.setItem(STORAGE_KEYS.os, JSON.stringify(targetOS));
        localStorage.setItem(STORAGE_KEYS.theme, darkMode ? 'dark' : 'light');
        localStorage.setItem(STORAGE_KEYS.lang, lang);
        localStorage.setItem(STORAGE_KEYS.deviceNames, JSON.stringify(deviceNames));
        localStorage.setItem(STORAGE_KEYS.favorites, JSON.stringify(favoriteDevices));
      } catch {
        // ignore
      }
    };
    persistSession();
    window.addEventListener('beforeunload', persistSession);
    window.addEventListener('pagehide', persistSession);
    return () => {
      window.removeEventListener('beforeunload', persistSession);
      window.removeEventListener('pagehide', persistSession);
    };
  }, [
    section,
    networkTab,
    devicesSubTab,
    scriptFormat,
    netMapZoom,
    topoZoom,
    netMapSort,
    topoSort,
    hideLocalIdentity,
    vpnRouteEnabled,
    vpnProfileName,
    vpnLocationId,
    vpnProtocol,
    network,
    printers,
    profiles,
    targetOS,
    darkMode,
    lang,
    deviceNames,
    favoriteDevices,
  ]);

  const handleRenameDevice = (deviceKey: string, nextName: string) => {
    const trimmed = nextName.trim();
    setDeviceNames((prev) => {
      const next = { ...prev };
      if (!trimmed) {
        delete next[deviceKey];
      } else {
        next[deviceKey] = trimmed;
      }
      return next;
    });
    showToast(
      trimmed
        ? lang === 'en'
          ? `Renamed device to "${trimmed}"`
          : `Пристрій перейменовано на «${trimmed}»`
        : lang === 'en'
          ? 'Device name reset to default'
          : 'Назву пристрою скинуто'
    );
  };

  const handleToggleFavorite = (deviceKey: string) => {
    setFavoriteDevices((prev) => {
      const exists = prev.includes(deviceKey);
      const next = exists ? prev.filter((k) => k !== deviceKey) : [...prev, deviceKey];
      showToast(
        exists
          ? lang === 'en'
            ? 'Removed from favorites'
            : 'Прибрано з вибраних'
          : lang === 'en'
            ? 'Added to favorites ★'
            : 'Додано у вибрані ★'
      );
      return next;
    });
  };

  const issues = useMemo(() => validateNetworkConfig(network), [network]);
  const errorCount = issues.filter((i) => i.severity === 'error').length;
  const activePrinterCount = printers.filter((p) => p.enabled).length;

  const handleOsChange = (nextOs: TargetOS) => {
    setTargetOS(nextOs);
    setScriptFormat(nextOs === 'windows' ? 'ps1' : 'sh');
    const isDefaultAdapter = Object.values(DEFAULT_ADAPTER_BY_OS).includes(network.adapterName);
    if (isDefaultAdapter) {
      setNetwork((prev) => ({ ...prev, adapterName: DEFAULT_ADAPTER_BY_OS[nextOs] }));
    }
  };

  const downloadFile = (content: string, filename: string, mime = 'text/plain;charset=utf-8') => {
    const normalized =
      filename.endsWith('.bat') || filename.endsWith('.ps1')
        ? content.replace(/\r?\n/g, '\r\n')
        : content;
    const payload = filename.endsWith('.ps1') ? '\uFEFF' + normalized : normalized;
    if (isAndroidApp()) {
      const ok = saveAndroidFile(payload, filename, mime);
      showToast(
        ok
          ? t.downloadedToast(filename)
          : lang === 'uk'
            ? `Не вдалося зберегти ${filename}`
            : `Failed to save ${filename}`,
        ok ? 'success' : 'error'
      );
      return;
    }
    const blob = new Blob([payload], { type: mime });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    showToast(t.downloadedToast(filename));
  };



  const handleQuickDownload = () => {
    const generated = generateScript(targetOS, scriptFormat, network, printers, 'apply');
    downloadFile(generated.content, generated.filename);
  };

  const handleSaveProfile = (name: string) => {
    const nextProfile: ConfigProfile = {
      id: `prof-${Date.now()}`,
      name,
      updatedAt: new Date().toISOString(),
      targetOS,
      network,
      printers,
    };
    setProfiles((prev) => [nextProfile, ...prev]);
    showToast(t.profileSavedToast(name));
  };

  const handleLoadProfile = (profile: ConfigProfile) => {
    setTargetOS(profile.targetOS);
    setScriptFormat(profile.targetOS === 'windows' ? 'ps1' : 'sh');
    setNetwork(profile.network);
    setPrinters(profile.printers);
    showToast(t.profileLoadedToast(profile.name));
  };

  const handleRenameProfile = (id: string, newName: string) => {
    setProfiles((prev) =>
      prev.map((p) =>
        p.id === id ? { ...p, name: newName, updatedAt: new Date().toISOString() } : p
      )
    );
    showToast(t.profileRenamedToast(newName));
  };

  const handleDeleteProfile = (id: string) => {
    setProfiles((prev) => prev.filter((p) => p.id !== id));
    showToast(t.profileDeletedToast);
  };

  const handleExportJson = () => {
    const data = JSON.stringify(
      {
        app: APP_NAME,
        version: APP_VERSION,
        author: APP_AUTHOR,
        exportedAt: new Date().toISOString(),
        targetOS,
        network,
        printers,
      },
      null,
      2
    );
    downloadFile(data, 'network_master_config.json', 'application/json;charset=utf-8');
  };

  const handleImportJson = async (file: File) => {
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as {
        targetOS?: TargetOS;
        network?: NetworkConfig;
        printers?: NetworkPrinter[];
      };
      if (!parsed.network || !Array.isArray(parsed.printers)) {
        throw new Error('Invalid format');
      }
      if (parsed.targetOS && ['windows', 'linux', 'macos'].includes(parsed.targetOS)) {
        setTargetOS(parsed.targetOS);
        setScriptFormat(parsed.targetOS === 'windows' ? 'ps1' : 'sh');
      }
      setNetwork(parsed.network);
      setPrinters(parsed.printers);
      showToast(t.importOkToast);
    } catch {
      showToast(t.importErrToast, 'error');
    }
  };

  const currentMeta = t.sections[section];

  if (androidMode) {
    return (
      <AndroidAppShell
        lang={lang}
        darkMode={darkMode}
        printers={printers}
        lanDevices={lanDevices}
        onChangeLang={setLang}
        onToggleDarkMode={() => setDarkMode((v) => !v)}
        onPrintersChange={setPrinters}
        onDevicesChange={setLanDevices}
        onExitPreview={() => setAndroidMode(false)}
      />
    );
  }

  return (
    <div className="min-h-screen flex steam-canvas text-[#171A21] dark:text-[#C7D5E0]">
      <Sidebar
        lang={lang}
        activeSection={section}
        onSelectSection={setSection}
        printerCount={printers.length}
        activePrinterCount={activePrinterCount}
        profiles={profiles}
        onSaveProfile={handleSaveProfile}
        onRenameProfile={handleRenameProfile}
        onLoadProfile={handleLoadProfile}
        onDeleteProfile={handleDeleteProfile}
        onExportJson={handleExportJson}
        onImportJson={handleImportJson}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="flex-1 min-w-0 flex flex-col pb-16 lg:pb-0">
        {/* Top bar */}
        <header className="h-14 lg:h-16 sticky top-0 z-30 bg-[#F4F7FA]/95 dark:bg-[#171A21]/95 backdrop-blur-sm border-b border-[#C5D2DF] dark:border-[#2A3F54] px-3 sm:px-8 flex items-center justify-between gap-2 sm:gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label={t.openMenu}
              className="lg:hidden p-2 -ml-2 text-[#4F6070] dark:text-[#B8C7D4] hover:text-[#171A21] dark:hover:text-white"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="hidden sm:inline text-[#6B7C8D] dark:text-[#8F98A0] whitespace-nowrap shrink-0">
                {APP_NAME}
              </span>
              <span className="hidden sm:inline text-[#C5D2DF] dark:text-[#3A5A75]" aria-hidden="true">
                /
              </span>
              <span className="font-semibold text-[#171A21] dark:text-white truncate">
                {currentMeta.title}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {/* Language switcher with inline SVG flags */}
            <div
              role="group"
              aria-label="Language switcher"
              className="inline-flex p-0.5 rounded-lg bg-[#D7E2EC] dark:bg-[#101822] border border-[#C5D2DF] dark:border-[#3A5A75] shrink-0"
            >
              <button
                type="button"
                onClick={() => setLang('uk')}
                title="Українська"
                aria-label="Українська"
                aria-pressed={lang === 'uk'}
                className={`inline-flex items-center gap-1.5 px-2 py-1.5 text-[11px] font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  lang === 'uk'
                    ? 'bg-white dark:bg-[#2A475E] text-[#171A21] dark:text-white shadow-sm'
                    : 'text-[#4F6070] dark:text-[#8F98A0] hover:text-[#171A21] dark:hover:text-white'
                }`}
              >
                <FlagUA />
                <span className="hidden sm:inline">UA</span>
              </button>
              <button
                type="button"
                onClick={() => setLang('en')}
                title="English"
                aria-label="English"
                aria-pressed={lang === 'en'}
                className={`inline-flex items-center gap-1.5 px-2 py-1.5 text-[11px] font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  lang === 'en'
                    ? 'bg-white dark:bg-[#2A475E] text-[#171A21] dark:text-white shadow-sm'
                    : 'text-[#4F6070] dark:text-[#8F98A0] hover:text-[#171A21] dark:hover:text-white'
                }`}
              >
                <FlagGB />
                <span className="hidden sm:inline">EN</span>
              </button>
            </div>

            {/* Theme toggle */}
            <button
              type="button"
              onClick={() => setDarkMode((v) => !v)}
              title={
                lang === 'uk'
                  ? darkMode
                    ? 'Увімкнути світлу тему оформлення'
                    : 'Увімкнути темну тему (Dark)'
                  : darkMode
                    ? 'Switch to light theme'
                    : 'Switch to Dark theme'
              }
              aria-label={darkMode ? t.lightTheme : t.darkTheme}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-[#C5D2DF] dark:border-[#3A5A75] text-[#4F6070] dark:text-[#C7D5E0] hover:bg-white dark:hover:bg-[#2A475E] transition-colors shrink-0 whitespace-nowrap cursor-pointer"
            >
              {darkMode ? (
                <Sun className="w-3.5 h-3.5 text-[#66C0F4]" />
              ) : (
                <Moon className="w-3.5 h-3.5 text-[#1A75B8]" />
              )}
              <span className="hidden md:inline">{darkMode ? t.darkTheme : t.lightTheme}</span>
            </button>

            <button
              type="button"
              onClick={() => setAndroidMode(true)}
              title={
                lang === 'uk'
                  ? 'Відкрити інтерфейс Android-додатку'
                  : 'Preview Android Mobile App UI'
              }
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-[#C5D2DF] dark:border-[#3A5A75] text-[#1A75B8] dark:text-[#66C0F4] hover:bg-white dark:hover:bg-[#2A475E] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Smartphone className="w-3.5 h-3.5" />
              <span className="hidden md:inline">Android</span>
            </button>

            <button
              type="button"
              onClick={handleQuickDownload}
              title={
                lang === 'uk'
                  ? 'Швидко завантажити готовий скрипт налаштування для обраної ОС'
                  : 'Download the generated setup script for the selected OS'
              }
              className="steam-btn-primary inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg transition-all whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{t.downloadScript}</span>
              <span className="sm:hidden">{t.scriptShort}</span>
            </button>

            <button
              type="button"
              onClick={() => setExitModalOpen(true)}
              title={
                lang === 'uk'
                  ? 'Завершити роботу (зворотний відлік із можливістю повернути мережу за замовчуванням)'
                  : 'Exit app (countdown with option to restore system network defaults)'
              }
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-amber-500/50 text-amber-700 dark:text-amber-400 hover:bg-amber-500/15 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Power className="w-3.5 h-3.5" />
              <span className="hidden xl:inline">{lang === 'uk' ? 'Вихід' : 'Exit'}</span>
            </button>
          </div>
        </header>

        {/* Main workspace viewport */}
        <main className="flex-1 w-full max-w-[1200px] mx-auto px-3 sm:px-8 py-5 sm:py-8 space-y-5 sm:space-y-6">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-6 border-b border-[#C5D2DF] dark:border-[#2A3F54]">
            <div className="min-w-0">
              <h1 className="text-2xl font-bold tracking-tight text-[#171A21] dark:text-white">
                {currentMeta.title}
              </h1>
              <p className="mt-1 text-sm text-[#4F6070] dark:text-[#B8C7D4]">
                {currentMeta.subtitle}
              </p>
              <div className="mt-2.5 flex flex-wrap items-center gap-2 text-xs text-[#4F6070] dark:text-[#8F98A0]">
                <span className="font-mono tabular-nums text-[#1A75B8] dark:text-[#66C0F4]">
                  v{APP_VERSION}
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">
                  {network.ipMode === 'dhcp' ? 'DHCP' : network.ipAddress || t.ipNotSet}
                </span>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">
                  {t.printersInScript}: {activePrinterCount}
                </span>
                {errorCount > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="inline-flex items-center gap-1 text-red-700 dark:text-red-400 font-medium">
                      <AlertTriangle className="w-3.5 h-3.5" />
                      {t.errorsLabel}: {errorCount}
                    </span>
                  </>
                )}
              </div>
            </div>

            <div className="flex items-center gap-3 shrink-0">
              <span className="text-xs text-[#4F6070] dark:text-[#8F98A0] hidden sm:inline">
                {t.systemLabel}
              </span>
              <div
                role="group"
                aria-label="Target OS"
                className="inline-flex p-1 rounded-lg bg-[#D7E2EC] dark:bg-[#101822] border border-[#C5D2DF] dark:border-[#2A3F54]"
              >
                {(
                  [
                    { id: 'windows', label: 'Windows' },
                    { id: 'linux', label: 'Linux' },
                    { id: 'macos', label: 'macOS' },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    title={
                      lang === 'uk'
                        ? `Генерувати команди та скрипт для ${item.label}`
                        : `Generate commands and scripts for ${item.label}`
                    }
                    onClick={() => handleOsChange(item.id)}
                    className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      targetOS === item.id
                        ? 'bg-white dark:bg-[#2A475E] text-[#171A21] dark:text-[#66C0F4] shadow-sm'
                        : 'text-[#4F6070] dark:text-[#8F98A0] hover:text-[#171A21] dark:hover:text-white'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {section === 'network' && (
            <div className="space-y-6">
              <div
                role="tablist"
                aria-label={t.nav.network}
                className="inline-flex p-1 rounded-lg bg-[#DCE5EE] dark:bg-[#101822] border border-[#C5D2DF] dark:border-[#3A5A75]/70"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={networkTab === 'settings'}
                  title={
                    lang === 'uk'
                      ? 'Карта пристроїв, параметри IPv4, DNS, автодії та hosts'
                      : 'Device map, IPv4, DNS, auto actions, and hosts'
                  }
                  onClick={() => setNetworkTab('settings')}
                  className={`px-4 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    networkTab === 'settings'
                      ? 'bg-white dark:bg-[#2A475E] text-[#171A21] dark:text-white shadow-sm'
                      : 'text-[#4F6070] dark:text-[#B8C7D4] hover:text-[#171A21] dark:hover:text-white'
                  }`}
                >
                  {lang === 'uk' ? 'Параметри мережі' : 'Network Settings'}
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={networkTab === 'topology'}
                  title={
                    lang === 'uk'
                      ? 'Візуальна схема, приблизна відстань від роутера, Ping і калькулятор підмережі'
                      : 'Visual diagram, approximate distance from router, Ping, and subnet calculator'
                  }
                  onClick={() => setNetworkTab('topology')}
                  className={`px-4 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    networkTab === 'topology'
                      ? 'bg-white dark:bg-[#2A475E] text-[#171A21] dark:text-white shadow-sm'
                      : 'text-[#4F6070] dark:text-[#B8C7D4] hover:text-[#171A21] dark:hover:text-white'
                  }`}
                >
                  {t.nav.topology}
                </button>
              </div>

              {networkTab === 'settings' ? (
                <NetworkView
                  lang={lang}
                  config={network}
                  printers={printers}
                  lanDevices={lanDevices}
                  targetOS={targetOS}
                  issues={issues}
                  onChange={setNetwork}
                  onOpenDevices={() => {
                    void (async () => {
                      const detected = await detectLocalNetworkPrefix();
                      if (detected) {
                        setNetwork((prev) => ({
                          ...prev,
                          ipMode: 'static',
                          ipAddress: detected.ip,
                          subnetMask: detected.subnetMask,
                          gateway: detected.gatewayGuess,
                          options: { ...prev.options, autoDetectNetwork: true },
                        }));
                        showToast(
                          lang === 'en'
                            ? `Detected connected network: ${detected.prefix}.0/24`
                            : `Визначено підключену мережу: ${detected.prefix}.0/24`
                        );
                      }
                    })();
                    setDevicesSubTab('devices');
                    setSection('devices');
                  }}
                  onBrowseShares={(ip) => {
                    setSelectedShareHost(ip);
                    setDevicesSubTab('shares');
                    setSection('devices');
                  }}
                  onCopyIp={(ip) => {
                    void navigator.clipboard.writeText(ip);
                    showToast(lang === 'en' ? `Copied IP: ${ip}` : `IP скопійовано: ${ip}`);
                  }}
                  onAddPrinter={(p) => {
                    setPrinters((prev) => {
                      if (prev.some((x) => x.host === p.host && x.port === p.port)) return prev;
                      return [...prev, p];
                    });
                    showToast(
                      lang === 'en'
                        ? `Added printer "${p.name}"`
                        : `Принтер «${p.name}» додано до списку`
                    );
                  }}
                  deviceNames={deviceNames}
                  favoriteDevices={favoriteDevices}
                  onRenameDevice={handleRenameDevice}
                  onToggleFavorite={handleToggleFavorite}
                  mapZoom={netMapZoom}
                  onMapZoomChange={setNetMapZoom}
                  mapSort={netMapSort}
                  onMapSortChange={setNetMapSort}
                  hideLocalIdentity={hideLocalIdentity}
                  vpnRouteEnabled={vpnRouteEnabled}
                />
              ) : (
                <TopologyView
                  lang={lang}
                  network={network}
                  printers={printers}
                  targetOS={targetOS}
                  lanDevices={lanDevices}
                  deviceNames={deviceNames}
                  favoriteDevices={favoriteDevices}
                  onRenameDevice={handleRenameDevice}
                  onToggleFavorite={handleToggleFavorite}
                  mapZoom={topoZoom}
                  onMapZoomChange={setTopoZoom}
                  mapSort={topoSort}
                  onMapSortChange={setTopoSort}
                  hideLocalIdentity={hideLocalIdentity}
                  onHideLocalIdentityChange={setHideLocalIdentity}
                  vpnRouteEnabled={vpnRouteEnabled}
                  onVpnRouteEnabledChange={setVpnRouteEnabled}
                  vpnProfileName={vpnProfileName}
                  onVpnProfileNameChange={setVpnProfileName}
                />
              )}
            </div>
          )}

          {section === 'printers' && (
            <PrintersView
              lang={lang}
              printers={printers}
              network={network}
              targetOS={targetOS}
              onChange={setPrinters}
              onDownload={downloadFile}
            />
          )}

          {section === 'devices' && (
            <DevicesAndSharesView
              lang={lang}
              network={network}
              targetOS={targetOS}
              devices={lanDevices}
              shares={lanShares}
              files={lanFiles}
              subTab={devicesSubTab}
              selectedHost={selectedShareHost}
              onDevicesChange={setLanDevices}
              onSharesChange={setLanShares}
              onFilesChange={setLanFiles}
              onSubTabChange={setDevicesSubTab}
              onSelectedHostChange={setSelectedShareHost}
              onDownload={downloadFile}
              onAddPrinter={(p) => {
                setPrinters((prev) => {
                  if (prev.some((x) => x.host === p.host && x.port === p.port)) return prev;
                  return [...prev, p];
                });
                showToast(
                  lang === 'en'
                    ? `Added printer "${p.name}"`
                    : `Принтер «${p.name}» додано до списку`
                );
              }}
            />
          )}

          {section === 'router' && (
            <RouterView lang={lang} network={network} onDownload={downloadFile} />
          )}

          {section === 'vpn' && (
            <VpnView
              lang={lang}
              targetOS={targetOS}
              vpnRouteEnabled={vpnRouteEnabled}
              onVpnRouteEnabledChange={setVpnRouteEnabled}
              vpnProfileName={vpnProfileName}
              onVpnProfileNameChange={setVpnProfileName}
              vpnLocationId={vpnLocationId}
              onVpnLocationIdChange={setVpnLocationId}
              vpnProtocol={vpnProtocol}
              onVpnProtocolChange={setVpnProtocol}
              hideLocalIdentity={hideLocalIdentity}
              onHideLocalIdentityChange={setHideLocalIdentity}
              onDownload={downloadFile}
            />
          )}

          {section === 'hotspot' && (
            <HotspotView
              lang={lang}
              targetOS={targetOS}
              network={network}
              vpnProtocol={vpnProtocol}
              vpnProfileName={vpnProfileName}
              vpnRouteEnabled={vpnRouteEnabled}
              config={hotspotConfig}
              onChange={setHotspotConfig}
              onDownload={downloadFile}
            />
          )}

          {section === 'speedtest' && (
            <SpeedTestView
              lang={lang}
              hideLocalIdentity={hideLocalIdentity}
              onHideLocalIdentityChange={setHideLocalIdentity}
            />
          )}

          {section === 'script' && (
            <ScriptView
              lang={lang}
              targetOS={targetOS}
              format={scriptFormat}
              network={network}
              printers={printers}
              issues={issues}
              onFormatChange={setScriptFormat}
              onDownload={downloadFile}
            />
          )}

          {section === 'topology' && (
            <TopologyView
              lang={lang}
              network={network}
              printers={printers}
              targetOS={targetOS}
              lanDevices={lanDevices}
              deviceNames={deviceNames}
              favoriteDevices={favoriteDevices}
              onRenameDevice={handleRenameDevice}
              onToggleFavorite={handleToggleFavorite}
              mapZoom={topoZoom}
              onMapZoomChange={setTopoZoom}
              mapSort={topoSort}
              onMapSortChange={setTopoSort}
              hideLocalIdentity={hideLocalIdentity}
              onHideLocalIdentityChange={setHideLocalIdentity}
              vpnRouteEnabled={vpnRouteEnabled}
              onVpnRouteEnabledChange={setVpnRouteEnabled}
              vpnProfileName={vpnProfileName}
              onVpnProfileNameChange={setVpnProfileName}
            />
          )}

          {section === 'guide' && (
            <UpdatesAndExeView lang={lang} targetOS={targetOS} initialTab="guide" />
          )}

          {section === 'settings' && (
            <SettingsView lang={lang} onDownload={downloadFile} />
          )}

          {section === 'updates' && <UpdatesAndExeView lang={lang} targetOS={targetOS} />}
        </main>

        <footer className="mt-auto px-4 sm:px-8 py-5 border-t border-[#C5D2DF] dark:border-[#2A3F54] bg-[#F4F7FA]/70 dark:bg-[#171A21]/70 text-xs text-[#4F6070] dark:text-[#8F98A0] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="font-semibold text-[#171A21] dark:text-[#C7D5E0]">
              {APP_NAME} v{APP_VERSION}
            </span>
            <span aria-hidden="true">·</span>
            <span>{APP_AUTHOR}</span>
          </div>
          <button
            type="button"
            title={
              lang === 'uk'
                ? 'Скинути параметри мережі та список принтерів до початкових значень'
                : 'Reset network parameters and printer list to initial state'
            }
            onClick={() => {
              setNetwork(INITIAL_NETWORK);
              setPrinters(INITIAL_PRINTERS);
              showToast(t.resetToast);
            }}
            className="text-left sm:text-right hover:text-[#171A21] dark:hover:text-[#66C0F4] transition-colors whitespace-nowrap cursor-pointer"
          >
            {t.resetSample}
          </button>
        </footer>
      </div>

      <MobileBottomNav
        lang={lang}
        activeSection={section}
        moreOpen={mobileMoreOpen}
        onMoreOpenChange={setMobileMoreOpen}
        onSelectSection={setSection}
        printerCount={printers.length}
      />

      <ExitCountdownModal
        open={exitModalOpen}
        lang={lang}
        countdownSeconds={10}
        onRestoreAndExit={() => {
          setVpnRouteEnabled(false);
          setHotspotConfig((prev) => ({ ...prev, maxSecurity: false }));
          setExitModalOpen(false);
          if (isAndroidApp()) {
            closeAndroidApp(true);
            return;
          }
          downloadFile(
            buildWindowsFullNetworkResetPs1(lang === 'uk'),
            'reset_windows_network_vpn_proxy_defaults.ps1'
          );
          showToast(
            lang === 'uk'
              ? 'Скрипт відновлення мережі завантажено. Запустіть його від імені адміністратора.'
              : 'Network defaults reset script downloaded. Run it as Administrator.'
          );
        }}
        onExitOnly={() => {
          setExitModalOpen(false);
          if (isAndroidApp()) {
            closeAndroidApp(false);
            return;
          }
          showToast(
            lang === 'uk'
              ? 'Сесію завершено без повного скидання мережевих налаштувань.'
              : 'Session closed without full network reset.'
          );
        }}
        onCancel={() => setExitModalOpen(false)}
      />

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed bottom-20 lg:bottom-5 right-4 lg:right-5 z-50 flex items-center gap-2 px-4 py-2.5 rounded-lg text-xs font-medium shadow-lg border ${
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
          <span>{toast.text}</span>
        </div>
      )}
    </div>
  );
}
