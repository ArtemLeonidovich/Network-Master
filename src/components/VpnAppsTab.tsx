import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AppWindow,
  Check,
  Copy,
  Download,
  FolderOpen,
  Info,
  Play,
  Plus,
  Save,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { Lang } from '../i18n';
import { TargetOS } from '../types';
import { ToggleSwitch } from './ToggleSwitch';
import { VpnProtocol } from './VpnView';

interface SplitAppEntry {
  id: string;
  name: string;
  exePath: string;
  args: string;
  proxyMode: 'http' | 'socks5';
  isolatedProfile: boolean;
  enabled: boolean;
}

interface VpnAppsTabProps {
  lang: Lang;
  targetOS: TargetOS;
  vpnProtocol: VpnProtocol;
  onDownload: (content: string, filename: string) => void;
}

const STORAGE_KEY = 'anm_vpn_split_apps_v1';
const SETTINGS_KEY = 'anm_vpn_split_settings_v1';

interface AppTemplate {
  name: string;
  exePath: string;
  linuxBin: string;
  macApp: string;
  args: string;
  proxyMode: 'http' | 'socks5';
  isolatedProfile: boolean;
  category: 'browser' | 'messenger' | 'dev' | 'media' | 'tool';
}

const APP_TEMPLATES: AppTemplate[] = [
  {
    name: 'Google Chrome',
    exePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    linuxBin: 'google-chrome',
    macApp: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    args: '',
    proxyMode: 'socks5',
    isolatedProfile: true,
    category: 'browser',
  },
  {
    name: 'Microsoft Edge',
    exePath: 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    linuxBin: 'microsoft-edge',
    macApp: '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
    args: '',
    proxyMode: 'socks5',
    isolatedProfile: true,
    category: 'browser',
  },
  {
    name: 'Mozilla Firefox',
    exePath: 'C:\\Program Files\\Mozilla Firefox\\firefox.exe',
    linuxBin: 'firefox',
    macApp: '/Applications/Firefox.app/Contents/MacOS/firefox',
    args: '',
    proxyMode: 'socks5',
    isolatedProfile: true,
    category: 'browser',
  },
  {
    name: 'Brave',
    exePath: 'C:\\Program Files\\BraveSoftware\\Brave-Browser\\Application\\brave.exe',
    linuxBin: 'brave-browser',
    macApp: '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser',
    args: '',
    proxyMode: 'socks5',
    isolatedProfile: true,
    category: 'browser',
  },
  {
    name: 'Opera',
    exePath: '%LOCALAPPDATA%\\Programs\\Opera\\opera.exe',
    linuxBin: 'opera',
    macApp: '/Applications/Opera.app/Contents/MacOS/Opera',
    args: '',
    proxyMode: 'socks5',
    isolatedProfile: true,
    category: 'browser',
  },
  {
    name: 'Vivaldi',
    exePath: '%LOCALAPPDATA%\\Vivaldi\\Application\\vivaldi.exe',
    linuxBin: 'vivaldi',
    macApp: '/Applications/Vivaldi.app/Contents/MacOS/Vivaldi',
    args: '',
    proxyMode: 'socks5',
    isolatedProfile: true,
    category: 'browser',
  },
  {
    name: 'Telegram Desktop',
    exePath: '%APPDATA%\\Telegram Desktop\\Telegram.exe',
    linuxBin: 'telegram-desktop',
    macApp: '/Applications/Telegram.app/Contents/MacOS/Telegram',
    args: '',
    proxyMode: 'socks5',
    isolatedProfile: false,
    category: 'messenger',
  },
  {
    name: 'Discord',
    exePath: '%LOCALAPPDATA%\\Discord\\Update.exe',
    linuxBin: 'discord',
    macApp: '/Applications/Discord.app/Contents/MacOS/Discord',
    args: '--processStart Discord.exe',
    proxyMode: 'socks5',
    isolatedProfile: false,
    category: 'messenger',
  },
  {
    name: 'Slack',
    exePath: '%LOCALAPPDATA%\\slack\\slack.exe',
    linuxBin: 'slack',
    macApp: '/Applications/Slack.app/Contents/MacOS/Slack',
    args: '',
    proxyMode: 'socks5',
    isolatedProfile: false,
    category: 'messenger',
  },
  {
    name: 'VS Code',
    exePath: '%LOCALAPPDATA%\\Programs\\Microsoft VS Code\\Code.exe',
    linuxBin: 'code',
    macApp: '/Applications/Visual Studio Code.app/Contents/MacOS/Electron',
    args: '',
    proxyMode: 'http',
    isolatedProfile: false,
    category: 'dev',
  },
  {
    name: 'Spotify',
    exePath: '%APPDATA%\\Spotify\\Spotify.exe',
    linuxBin: 'spotify',
    macApp: '/Applications/Spotify.app/Contents/MacOS/Spotify',
    args: '',
    proxyMode: 'socks5',
    isolatedProfile: false,
    category: 'media',
  },
  {
    name: 'qBittorrent',
    exePath: 'C:\\Program Files\\qBittorrent\\qbittorrent.exe',
    linuxBin: 'qbittorrent',
    macApp: '/Applications/qbittorrent.app/Contents/MacOS/qbittorrent',
    args: '',
    proxyMode: 'socks5',
    isolatedProfile: false,
    category: 'tool',
  },
  {
    name: 'curl (IP check)',
    exePath: 'curl.exe',
    linuxBin: 'curl',
    macApp: 'curl',
    args: 'https://api.ipify.org',
    proxyMode: 'socks5',
    isolatedProfile: false,
    category: 'tool',
  },
];

function sanitizePath(p: string): string {
  return p.trim().replace(/["`$\r\n\0;|&<>]/g, '');
}

function sanitizeArgs(a: string): string {
  return a.trim().replace(/["`$\r\n\0;|&<>]/g, '');
}

function sanitizeComment(c: string): string {
  return c.replace(/[\r\n\0]/g, ' ').trim();
}

function isChromiumExe(p: string): boolean {
  const f = p.toLowerCase();
  return (
    f.includes('chrome.exe') ||
    f.includes('msedge.exe') ||
    f.includes('brave.exe') ||
    f.includes('opera.exe') ||
    f.includes('vivaldi.exe') ||
    f.includes('chromium') ||
    f.endsWith('/google-chrome') ||
    f.endsWith('/microsoft-edge') ||
    f.endsWith('/brave-browser')
  );
}

function isElectronExe(p: string): boolean {
  const f = p.toLowerCase();
  return f.includes('discord') || f.includes('code.exe') || f.includes('slack') || f.includes('spotify');
}

function isFirefoxExe(p: string): boolean {
  return p.toLowerCase().includes('firefox');
}

function getBaseExeName(p: string): string {
  const cleaned = p.trim().replace(/\\/g, '/');
  const idx = cleaned.lastIndexOf('/');
  return (idx >= 0 ? cleaned.slice(idx + 1) : cleaned) || 'app.exe';
}

function makeSafeId(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || 'app';
}

function makeEntryId(): string {
  return `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
}

function getTemplatePath(tpl: AppTemplate, targetOS: TargetOS): string {
  if (targetOS === 'linux') return tpl.linuxBin;
  if (targetOS === 'macos') return tpl.macApp;
  return tpl.exePath;
}

function loadSavedApps(): SplitAppEntry[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (x): x is Partial<SplitAppEntry> & { id: string; name: string; exePath: string } =>
          x && typeof x.id === 'string' && typeof x.name === 'string' && typeof x.exePath === 'string'
      )
      .map((x) => ({
        id: x.id,
        name: x.name,
        exePath: x.exePath,
        args: typeof x.args === 'string' ? x.args : '',
        proxyMode: x.proxyMode === 'http' ? 'http' : 'socks5',
        isolatedProfile: Boolean(x.isolatedProfile),
        enabled: x.enabled !== false,
      }));
  } catch {
    return [];
  }
}

function loadSavedPorts(isTor: boolean): { httpPort: number; socksPort: number } {
  const fallback = { httpPort: isTor ? 9080 : 10808, socksPort: isTor ? 9050 : 10808 };
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    const httpPort = Number(parsed?.httpPort);
    const socksPort = Number(parsed?.socksPort);
    return {
      httpPort: httpPort >= 1 && httpPort <= 65535 ? httpPort : fallback.httpPort,
      socksPort: socksPort >= 1 && socksPort <= 65535 ? socksPort : fallback.socksPort,
    };
  } catch {
    return fallback;
  }
}

function buildAppLaunchBlock(
  app: SplitAppEntry,
  targetOS: TargetOS,
  httpPort: number,
  socksPort: number
): string {
  const pPort = app.proxyMode === 'socks5' ? socksPort : httpPort;
  const scheme = app.proxyMode === 'socks5' ? 'socks5' : 'http';
  const proxyUrl = `${scheme}://127.0.0.1:${pPort}`;
  const httpUrl = `http://127.0.0.1:${httpPort}`;
  const safeExe = sanitizePath(app.exePath);
  const safeArgs = sanitizeArgs(app.args);
  const safeName = sanitizeComment(app.name);
  const slug = makeSafeId(app.name);

  const extraArgs: string[] = [];
  if (isChromiumExe(safeExe)) {
    extraArgs.push(`--proxy-server="${proxyUrl}"`);
    extraArgs.push(`--host-resolver-rules="MAP * ~NOTFOUND , EXCLUDE 127.0.0.1"`);
    if (app.isolatedProfile) {
      extraArgs.push(
        targetOS === 'windows'
          ? `--user-data-dir="$env:LOCALAPPDATA\\AdvancedNetworkMaster\\profiles\\${slug}"`
          : `--user-data-dir="$HOME/.anm-vpn-profiles/${slug}"`
      );
    }
  } else if (isElectronExe(safeExe)) {
    extraArgs.push(`--proxy-server="${proxyUrl}"`);
  }
  if (safeArgs) extraArgs.push(safeArgs);

  if (targetOS === 'windows') {
    const ffSetup = isFirefoxExe(safeExe)
      ? `$ffDir = "$env:LOCALAPPDATA\\AdvancedNetworkMaster\\ff_${slug}"\n` +
        `New-Item -ItemType Directory -Force -Path $ffDir | Out-Null\n` +
        `@'\n` +
        `user_pref("network.proxy.type", 1);\n` +
        (app.proxyMode === 'socks5'
          ? `user_pref("network.proxy.socks", "127.0.0.1");\nuser_pref("network.proxy.socks_port", ${socksPort});\nuser_pref("network.proxy.socks_version", 5);\nuser_pref("network.proxy.socks_remote_dns", true);\n`
          : `user_pref("network.proxy.http", "127.0.0.1");\nuser_pref("network.proxy.http_port", ${httpPort});\nuser_pref("network.proxy.ssl", "127.0.0.1");\nuser_pref("network.proxy.ssl_port", ${httpPort});\n`) +
        `user_pref("media.peerconnection.enabled", false);\n` +
        `'@ | Set-Content -Path "$ffDir\\prefs.js" -Encoding UTF8\n`
      : '';
    const winArgs = isFirefoxExe(safeExe)
      ? [`-no-remote`, `-profile "$ffDir"`, ...(safeArgs ? [safeArgs] : [])]
      : extraArgs;
    const argsLine =
      winArgs.length > 0
        ? ` -ArgumentList @(${winArgs.map((a) => `'${a.replace(/'/g, "''")}'`).join(', ')})`
        : '';
    return (
      `# ${safeName}\n` +
      `$env:HTTP_PROXY = '${httpUrl}'\n` +
      `$env:HTTPS_PROXY = '${httpUrl}'\n` +
      `$env:ALL_PROXY = '${proxyUrl}'\n` +
      `$env:NO_PROXY = 'localhost,127.0.0.1,::1'\n` +
      ffSetup +
      `$exe = [Environment]::ExpandEnvironmentVariables('${safeExe.replace(/'/g, "''")}')\n` +
      `if ((Test-Path $exe) -or (Get-Command $exe -ErrorAction SilentlyContinue)) {\n` +
      `  Start-Process -FilePath $exe${argsLine}\n` +
      `} else {\n` +
      `  Write-Warning "Not found: $exe"\n` +
      `}`
    );
  }

  const shArgs = isFirefoxExe(safeExe) ? `-no-remote ${safeArgs}` : extraArgs.join(' ');
  return (
    `# ${safeName}\n` +
    `HTTP_PROXY="${httpUrl}" HTTPS_PROXY="${httpUrl}" ALL_PROXY="${proxyUrl}" NO_PROXY="localhost,127.0.0.1,::1" \\\n` +
    `  '${safeExe.replace(/'/g, `'\\''`)}' ${shArgs} >/dev/null 2>&1 &`.replace(/\s+>/, ' >')
  );
}

export function VpnAppsTab({ lang, targetOS, vpnProtocol, onDownload }: VpnAppsTabProps) {
  const isUk = lang === 'uk';
  const isTor = vpnProtocol === 'tor';
  const [apps, setApps] = useState<SplitAppEntry[]>(() => loadSavedApps());
  const [selectedId, setSelectedId] = useState<string>('');
  const [httpPort, setHttpPort] = useState<number>(() => loadSavedPorts(isTor).httpPort);
  const [socksPort, setSocksPort] = useState<number>(() => loadSavedPorts(isTor).socksPort);
  const [scriptFmt, setScriptFmt] = useState<'bundle' | 'single' | 'singbox'>('bundle');
  const [copied, setCopied] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string>('');
  const [statusTone, setStatusTone] = useState<'success' | 'info' | 'warn'>('info');
  const prevProtoIsTor = useRef(isTor);

  // Modal state
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [modalTab, setModalTab] = useState<'installed' | 'manual'>('installed');
  const [searchQuery, setSearchQuery] = useState('');
  const [checkedTemplates, setCheckedTemplates] = useState<string[]>([]);
  const [customName, setCustomName] = useState('');
  const [customPath, setCustomPath] = useState('');
  const [customArgs, setCustomArgs] = useState('');
  const [customMode, setCustomMode] = useState<'http' | 'socks5'>('socks5');
  const [customIso, setCustomIso] = useState(true);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (prevProtoIsTor.current !== isTor) {
      prevProtoIsTor.current = isTor;
      setHttpPort(isTor ? 9080 : 10808);
      setSocksPort(isTor ? 9050 : 10808);
    }
  }, [isTor]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(apps));
    } catch {
      // ignore storage quota errors
    }
  }, [apps]);

  useEffect(() => {
    if (!isAddOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsAddOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isAddOpen]);

  const showNotice = (msg: string, tone: 'success' | 'info' | 'warn' = 'info') => {
    setStatusMessage(msg);
    setStatusTone(tone);
  };

  const activeApp = useMemo(
    () => apps.find((a) => a.id === selectedId) || apps[0] || null,
    [apps, selectedId]
  );

  const enabledApps = useMemo(() => apps.filter((a) => a.enabled), [apps]);

  const filteredTemplates = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return APP_TEMPLATES;
    return APP_TEMPLATES.filter((t) => {
      const p = getTemplatePath(t, targetOS).toLowerCase();
      return t.name.toLowerCase().includes(q) || p.includes(q);
    });
  }, [searchQuery, targetOS]);

  const existingExeSet = useMemo(
    () => new Set(apps.map((a) => a.exePath.trim().toLowerCase())),
    [apps]
  );

  const openAddModal = () => {
    setSearchQuery('');
    setCheckedTemplates([]);
    setModalTab('installed');
    setIsAddOpen(true);
  };

  const toggleTemplateCheck = (name: string) => {
    setCheckedTemplates((prev) =>
      prev.includes(name) ? prev.filter((item) => item !== name) : [...prev, name]
    );
  };

  const addSelectedTemplates = () => {
    const toAdd: SplitAppEntry[] = [];
    for (const name of checkedTemplates) {
      const tpl = APP_TEMPLATES.find((t) => t.name === name);
      if (!tpl) continue;
      const exePath = getTemplatePath(tpl, targetOS);
      if (existingExeSet.has(exePath.toLowerCase())) continue;
      toAdd.push({
        id: makeEntryId(),
        name: tpl.name,
        exePath,
        args: tpl.args,
        proxyMode: tpl.proxyMode,
        isolatedProfile: tpl.isolatedProfile,
        enabled: true,
      });
    }
    if (toAdd.length > 0) {
      setApps((prev) => [...prev, ...toAdd]);
      setSelectedId(toAdd[0].id);
      showNotice(
        isUk ? `Додано програм: ${toAdd.length}` : `Added apps: ${toAdd.length}`,
        'success'
      );
    }
    setIsAddOpen(false);
  };

  const addCustomApp = () => {
    const name = customName.trim();
    const exePath = sanitizePath(customPath);
    if (!name || !exePath) return;
    const entry: SplitAppEntry = {
      id: makeEntryId(),
      name: name.slice(0, 48),
      exePath,
      args: sanitizeArgs(customArgs),
      proxyMode: customMode,
      isolatedProfile: customIso,
      enabled: true,
    };
    setApps((prev) => [...prev, entry]);
    setSelectedId(entry.id);
    setCustomName('');
    setCustomPath('');
    setCustomArgs('');
    setIsAddOpen(false);
    showNotice(
      isUk ? `Програму «${entry.name}» додано` : `Added "${entry.name}"`,
      'success'
    );
  };

  const toggleAppEnabled = (id: string) => {
    setApps((prev) =>
      prev.map((a) => (a.id === id ? { ...a, enabled: !a.enabled } : a))
    );
  };

  const toggleAllEnabled = () => {
    const allChecked = apps.length > 0 && apps.every((a) => a.enabled);
    setApps((prev) => prev.map((a) => ({ ...a, enabled: !allChecked })));
  };

  const removeApp = (id: string) => {
    setApps((prev) => prev.filter((a) => a.id !== id));
    if (selectedId === id) setSelectedId('');
  };

  const saveAllSettings = () => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(apps));
      localStorage.setItem(
        SETTINGS_KEY,
        JSON.stringify({ httpPort, socksPort, updatedAt: new Date().toISOString() })
      );
      showNotice(
        isUk
          ? `Налаштування збережено (програм: ${apps.length}, HTTP :${httpPort}, SOCKS5 :${socksPort}).`
          : `Settings saved (${apps.length} apps, HTTP :${httpPort}, SOCKS5 :${socksPort}).`,
        'success'
      );
    } catch {
      showNotice(
        isUk ? 'Не вдалося зберегти налаштування в браузері.' : 'Could not save settings in browser storage.',
        'warn'
      );
    }
  };

  const bundleScript = useMemo(() => {
    const targets = enabledApps;
    const ext = targetOS === 'windows' ? 'ps1' : 'sh';
    if (targets.length === 0) {
      return {
        filename: `vpn_apps_bundle.${ext}`,
        content: isUk
          ? '# Позначте принаймні одну програму у списку, щоб сформувати скрипт запуску через VPN.'
          : '# Check at least one app in the list to build a combined VPN launch script.',
      };
    }

    const header =
      targetOS === 'windows'
        ? `# Advanced Network Master — Per-app VPN bundle (${targets.length})\n` +
          `# System proxy and all other Windows apps stay UNCHANGED.\n` +
          `$ErrorActionPreference = 'Continue'\n`
        : `#!/usr/bin/env bash\n` +
          `# Advanced Network Master — Per-app VPN bundle (${targets.length})\n` +
          `# Rest of system traffic stays UNCHANGED.\n`;

    const blocks = targets.map((app) => buildAppLaunchBlock(app, targetOS, httpPort, socksPort));
    return {
      filename: `vpn_apps_bundle.${ext}`,
      content: `${header}\n${blocks.join('\n\n')}\n`,
    };
  }, [enabledApps, httpPort, isUk, socksPort, targetOS]);

  const generated = useMemo(() => {
    if (scriptFmt === 'singbox') {
      const sourceList = enabledApps.length > 0 ? enabledApps : apps;
      const names = Array.from(
        new Set(
          (sourceList.length > 0 ? sourceList : [{ exePath: 'chrome.exe' }]).map((a) =>
            getBaseExeName(a.exePath)
          )
        )
      );
      const cfg = {
        route: {
          final: 'direct',
          rules: [
            { action: 'sniff' },
            { ip_is_private: true, outbound: 'direct' },
            { process_name: names, outbound: 'proxy' },
          ],
        },
      };
      return {
        filename: 'singbox_split_apps.json',
        content: JSON.stringify(cfg, null, 2),
      };
    }

    if (scriptFmt === 'bundle') {
      return bundleScript;
    }

    if (!activeApp) {
      return {
        filename: targetOS === 'windows' ? 'launch_via_vpn.ps1' : 'launch_via_vpn.sh',
        content: isUk
          ? '# Додайте програму кнопкою «Додати програму», щоб згенерувати скрипт запуску через VPN.'
          : '# Click "Add app" to generate an isolated per-app VPN launch script.',
      };
    }

    const slug = makeSafeId(activeApp.name);
    const ext = targetOS === 'windows' ? 'ps1' : 'sh';
    const header =
      targetOS === 'windows'
        ? `# Per-app VPN launcher for ${activeApp.name}\n# Global Windows system proxy and all other apps stay UNCHANGED.\n`
        : `#!/usr/bin/env bash\n# Per-app VPN launcher for ${activeApp.name}\n# Rest of system traffic stays UNCHANGED.\n`;
    return {
      filename: `vpn_${slug}.${ext}`,
      content: `${header}${buildAppLaunchBlock(activeApp, targetOS, httpPort, socksPort)}\n`,
    };
  }, [activeApp, apps, bundleScript, enabledApps, httpPort, isUk, scriptFmt, socksPort, targetOS]);

  const launchSelectedAppsViaVpn = () => {
    if (apps.length === 0) {
      showNotice(
        isUk
          ? 'Список порожній. Натисніть «Додати програму», щоб обрати програми для запуску через VPN.'
          : 'No apps in list. Click "Add app" to choose programs to launch via VPN.',
        'warn'
      );
      return;
    }
    if (enabledApps.length === 0) {
      showNotice(
        isUk
          ? 'Увімкніть перемикачем хоча б одну програму у списку перед запуском.'
          : 'Toggle on at least one app in the list before launching.',
        'warn'
      );
      return;
    }
    setScriptFmt('bundle');
    onDownload(bundleScript.content, bundleScript.filename);
    showNotice(
      isUk
        ? `Сформовано і завантажено скрипт запуску для ${enabledApps.length} прогр. (${bundleScript.filename}). Браузер не може напряму запускати .exe — запустіть завантажений файл або використовуйте запуск в один клік у Windows-версії AdvancedNetworkMaster.exe.`
        : `Downloaded launch script for ${enabledApps.length} app(s) (${bundleScript.filename}). Browsers cannot run local .exe files directly — run the downloaded script or use one-click launch inside AdvancedNetworkMaster.exe on Windows.`,
      'info'
    );
  };

  const copyScript = async () => {
    try {
      await navigator.clipboard.writeText(generated.content);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleLocalFilePick = (file: File | null) => {
    if (!file) return;
    if (!customName.trim()) {
      const base = file.name.replace(/\.[^.]+$/, '');
      setCustomName(base);
    }
    if (!customPath.trim()) {
      setCustomPath(file.name);
    }
  };

  const allChecked = apps.length > 0 && apps.every((a) => a.enabled);

  return (
    <div className="space-y-5">
      {/* Header card: description, tunnel ports, and single Add App button */}
      <section className="rounded-xl bg-white dark:bg-[#2A475E]/65 border border-[#C5D2DF] dark:border-[#3A5A75]/70 p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-[#171A21] dark:text-white flex items-center gap-2">
              <AppWindow className="w-4 h-4 text-[#1A75B8] dark:text-[#66C0F4] shrink-0" />
              {isUk
                ? 'Ізольований запуск програм через VPN (Split Tunneling)'
                : 'Per-app VPN launcher (Split Tunneling)'}
            </h2>
            <p className="mt-1 text-xs text-[#4F6070] dark:text-[#9CB0C2] leading-relaxed">
              {isUk
                ? 'Лише обрані програми спрямовуються через локальний шифрований тунель (Tor або sing-box). Системний проксі та весь інший трафік комп’ютера залишаються без змін.'
                : 'Only selected apps are routed through the local encrypted tunnel (Tor or sing-box). Your system proxy and all other traffic remain completely unchanged.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <div className="flex items-center gap-1.5 text-[11px] font-mono">
              <label className="text-[#4F6070] dark:text-[#9CB0C2]">HTTP</label>
              <input
                type="number"
                min={1}
                max={65535}
                value={httpPort}
                onChange={(e) =>
                  setHttpPort(Math.max(1, Math.min(65535, Number(e.target.value) || 9080)))
                }
                className="w-18 px-2 py-1.5 rounded-md bg-[#F4F7FA] dark:bg-[#101822] border border-[#B4C4D4] dark:border-[#3A5A75] text-[#171A21] dark:text-white"
              />
              <label className="text-[#4F6070] dark:text-[#9CB0C2] ml-1">SOCKS5</label>
              <input
                type="number"
                min={1}
                max={65535}
                value={socksPort}
                onChange={(e) =>
                  setSocksPort(Math.max(1, Math.min(65535, Number(e.target.value) || 9050)))
                }
                className="w-18 px-2 py-1.5 rounded-md bg-[#F4F7FA] dark:bg-[#101822] border border-[#B4C4D4] dark:border-[#3A5A75] text-[#171A21] dark:text-white"
              />
            </div>
            <button
              type="button"
              onClick={openAddModal}
              className="steam-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-md cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              {isUk ? 'Додати програму' : 'Add app'}
            </button>
          </div>
        </div>
      </section>

      {/* Saved apps list + Launch & Save buttons */}
      <section className="rounded-xl bg-white dark:bg-[#2A475E]/65 border border-[#C5D2DF] dark:border-[#3A5A75]/70 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-[#5B6E7F] dark:text-[#8F98A0]">
            {isUk
              ? `Список програм (${enabledApps.length} / ${apps.length})`
              : `Configured apps (${enabledApps.length} / ${apps.length})`}
          </h3>
          {apps.length > 0 && (
            <button
              type="button"
              onClick={toggleAllEnabled}
              className="text-[11px] font-medium text-[#1A75B8] dark:text-[#66C0F4] hover:underline cursor-pointer"
            >
              {allChecked
                ? isUk
                  ? 'Зняти усі'
                  : 'Uncheck all'
                : isUk
                  ? 'Позначити усі'
                  : 'Check all'}
            </button>
          )}
        </div>

        {apps.length === 0 ? (
          <div className="py-8 text-center space-y-3">
            <p className="text-xs text-[#5B6E7F] dark:text-[#8F98A0]">
              {isUk
                ? 'Список порожній. Оберіть встановлену програму або додайте власну вручну.'
                : 'No apps added yet. Choose an installed program or add one manually.'}
            </p>
            <button
              type="button"
              onClick={openAddModal}
              className="steam-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-md cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              {isUk ? 'Додати програму' : 'Add app'}
            </button>
          </div>
        ) : (
          <div className="divide-y divide-[#D7E2EC] dark:divide-[#3A5A75]/55">
            {apps.map((app) => {
              const isSelected = activeApp?.id === app.id;
              return (
                <div
                  key={app.id}
                  onClick={() => setSelectedId(app.id)}
                  className={`flex flex-wrap items-center justify-between gap-2.5 py-2.5 px-2.5 rounded-md cursor-pointer transition-colors ${
                    isSelected
                      ? 'bg-[#DCE8F2]/80 dark:bg-[#1B2838]'
                      : 'hover:bg-[#F4F7FA] dark:hover:bg-[#1B2838]/50'
                  }`}
                >
                  <div className="flex items-center shrink-0" onClick={(e) => e.stopPropagation()}>
                    <ToggleSwitch
                      size="sm"
                      checked={app.enabled}
                      onChange={() => toggleAppEnabled(app.id)}
                      ariaLabel={isUk ? `Увімкнути ${app.name}` : `Enable ${app.name}`}
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-semibold text-[#171A21] dark:text-white flex flex-wrap items-center gap-2">
                      <span>{app.name}</span>
                      <span className="font-mono text-[10px] uppercase text-[#1A75B8] dark:text-[#66C0F4]">
                        {app.proxyMode}
                      </span>
                      {app.isolatedProfile && (
                        <span className="text-[10px] text-[#5B6E7F] dark:text-[#8F98A0]">
                          {isUk ? 'окремий профіль' : 'isolated profile'}
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] font-mono text-[#5B6E7F] dark:text-[#8F98A0] truncate">
                      {app.exePath}
                      {app.args ? ` ${app.args}` : ''}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      removeApp(app.id);
                    }}
                    title={isUk ? 'Видалити' : 'Remove'}
                    className="p-1.5 rounded-md text-[#5B6E7F] hover:text-red-500 hover:bg-red-500/10 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
            })}
          </div>
        )}

        {/* Primary actions */}
        <div className="flex flex-wrap items-center gap-2.5 pt-3 border-t border-[#D7E2EC] dark:border-[#3A5A75]/60">
          <button
            type="button"
            onClick={launchSelectedAppsViaVpn}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-md bg-emerald-600 hover:bg-emerald-500 text-white transition-colors cursor-pointer"
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            {isUk
              ? `Запустити програми через VPN${enabledApps.length > 0 ? ` (${enabledApps.length})` : ''}`
              : `Launch apps via VPN${enabledApps.length > 0 ? ` (${enabledApps.length})` : ''}`}
          </button>
          <button
            type="button"
            onClick={saveAllSettings}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-md border border-[#C5D2DF] dark:border-[#3A5A75] bg-[#F4F7FA] dark:bg-[#101822] text-[#171A21] dark:text-[#E3ECF3] hover:border-[#1A9FFF] transition-colors cursor-pointer"
          >
            <Save className="w-3.5 h-3.5 text-[#1A75B8] dark:text-[#66C0F4]" />
            {isUk ? 'Зберегти налаштування' : 'Save settings'}
          </button>
        </div>

        {statusMessage && (
          <div
            className={`text-xs rounded-lg px-3 py-2 border ${
              statusTone === 'success'
                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                : statusTone === 'warn'
                  ? 'bg-amber-500/10 border-amber-500/30 text-amber-700 dark:text-amber-300'
                  : 'bg-[#DCE8F2]/60 dark:bg-[#101822] border-[#C5D2DF] dark:border-[#3A5A75] text-[#4F6070] dark:text-[#C7D5E0]'
            }`}
          >
            {statusMessage}
          </div>
        )}
      </section>

      {/* Generated launcher / sing-box rule */}
      <section className="rounded-xl bg-white dark:bg-[#2A475E]/65 border border-[#C5D2DF] dark:border-[#3A5A75]/70 p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setScriptFmt('bundle')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md border cursor-pointer ${
                scriptFmt === 'bundle'
                  ? 'border-[#1A9FFF] bg-[#DCE8F2] dark:bg-[#1B2838] text-[#1A75B8] dark:text-[#66C0F4]'
                  : 'border-[#C5D2DF] dark:border-[#3A5A75] text-[#4F6070] dark:text-[#9CB0C2]'
              }`}
            >
              {isUk ? 'Скрипт для усіх обраних' : 'Bundle script'}
            </button>
            <button
              type="button"
              onClick={() => setScriptFmt('single')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md border cursor-pointer ${
                scriptFmt === 'single'
                  ? 'border-[#1A9FFF] bg-[#DCE8F2] dark:bg-[#1B2838] text-[#1A75B8] dark:text-[#66C0F4]'
                  : 'border-[#C5D2DF] dark:border-[#3A5A75] text-[#4F6070] dark:text-[#9CB0C2]'
              }`}
            >
              {isUk ? 'Обрана програма' : 'Selected app'}
            </button>
            <button
              type="button"
              onClick={() => setScriptFmt('singbox')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md border cursor-pointer ${
                scriptFmt === 'singbox'
                  ? 'border-[#1A9FFF] bg-[#DCE8F2] dark:bg-[#1B2838] text-[#1A75B8] dark:text-[#66C0F4]'
                  : 'border-[#C5D2DF] dark:border-[#3A5A75] text-[#4F6070] dark:text-[#9CB0C2]'
              }`}
            >
              sing-box process_name
            </button>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void copyScript()}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md border border-[#C5D2DF] dark:border-[#3A5A75] text-[#1A75B8] dark:text-[#66C0F4] hover:bg-[#DCE8F2] dark:hover:bg-[#2A475E] cursor-pointer"
            >
              {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? (isUk ? 'Готово' : 'Done') : isUk ? 'Копія' : 'Copy'}
            </button>
            <button
              type="button"
              onClick={() => onDownload(generated.content, generated.filename)}
              className="steam-btn-primary inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded-md cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              {isUk ? 'Завантажити' : 'Download'}
            </button>
          </div>
        </div>
        <pre className="p-3.5 rounded-lg bg-[#F4F7FA] dark:bg-[#101822] border border-[#D7E2EC] dark:border-[#3A5A75]/60 text-[11px] font-mono text-[#171A21] dark:text-[#C7D5E0] overflow-x-auto max-h-64 whitespace-pre">
          {generated.content}
        </pre>
        <div className="flex items-start gap-2 text-[11px] text-[#5B6E7F] dark:text-[#8F98A0] leading-relaxed">
          <Info className="w-3.5 h-3.5 mt-0.5 shrink-0 text-[#1A75B8] dark:text-[#66C0F4]" />
          <span>
            {isUk
              ? 'Браузер не може сканувати реєстр Windows або напряму запускати локальні файли .exe. У Windows-застосунку AdvancedNetworkMaster.exe кнопка «Додати програму» сканує реально встановлені програми системи, а «Запустити програми через VPN» стартує їх в один клік без зміни системного проксі Windows. Для програм, що ігнорують змінні проксі (деякі UDP-ігри), використовуйте правило sing-box process_name вище.'
              : 'Browsers cannot scan the Windows Registry or launch local .exe files directly. Inside AdvancedNetworkMaster.exe on Windows, "Add app" scans your actually installed programs and "Launch apps via VPN" starts them in one click without changing the Windows system proxy. For apps that ignore proxy settings (some UDP games), use the sing-box process_name rule above.'}
          </span>
        </div>
      </section>

      {/* Add App Modal */}
      {isAddOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setIsAddOpen(false)}
        >
          <div
            className="w-full max-w-2xl rounded-xl bg-white dark:bg-[#1B2838] border border-[#C5D2DF] dark:border-[#3A5A75] shadow-2xl overflow-hidden flex flex-col max-h-[85vh]"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal header */}
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-[#D7E2EC] dark:border-[#3A5A75]/70">
              <h3 className="text-sm font-semibold text-[#171A21] dark:text-white">
                {isUk ? 'Додати програму для запуску через VPN' : 'Add app to launch via VPN'}
              </h3>
              <button
                type="button"
                onClick={() => setIsAddOpen(false)}
                className="p-1 rounded-md text-[#5B6E7F] hover:text-[#171A21] dark:text-[#9CB0C2] dark:hover:text-white cursor-pointer"
                aria-label={isUk ? 'Закрити' : 'Close'}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Modal tabs */}
            <div className="flex items-center gap-2 px-5 pt-3.5 pb-2.5 border-b border-[#D7E2EC] dark:border-[#3A5A75]/60">
              <button
                type="button"
                onClick={() => setModalTab('installed')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md border cursor-pointer ${
                  modalTab === 'installed'
                    ? 'border-[#1A9FFF] bg-[#DCE8F2] dark:bg-[#2A475E] text-[#1A75B8] dark:text-[#66C0F4]'
                    : 'border-[#C5D2DF] dark:border-[#3A5A75] text-[#4F6070] dark:text-[#9CB0C2]'
                }`}
              >
                {isUk ? 'Встановлені програми' : 'Installed apps'}
              </button>
              <button
                type="button"
                onClick={() => setModalTab('manual')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md border cursor-pointer ${
                  modalTab === 'manual'
                    ? 'border-[#1A9FFF] bg-[#DCE8F2] dark:bg-[#2A475E] text-[#1A75B8] dark:text-[#66C0F4]'
                    : 'border-[#C5D2DF] dark:border-[#3A5A75] text-[#4F6070] dark:text-[#9CB0C2]'
                }`}
              >
                {isUk ? 'Додати вручну' : 'Add manually'}
              </button>
            </div>

            {/* Modal body */}
            {modalTab === 'installed' ? (
              <div className="flex flex-col flex-1 min-h-0 p-5 gap-3">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-[#5B6E7F] dark:text-[#8F98A0] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={isUk ? 'Пошук за назвою або шляхом...' : 'Search by name or path...'}
                    className="w-full pl-8 pr-3 py-2 text-xs rounded-md bg-[#F4F7FA] dark:bg-[#101822] border border-[#B4C4D4] dark:border-[#3A5A75] text-[#171A21] dark:text-white"
                  />
                </div>
                <p className="text-[11px] text-[#5B6E7F] dark:text-[#8F98A0]">
                  {isUk
                    ? 'У веб-версії показані типові шаблони програм (браузер не має доступу до реєстру Windows). У Windows-версії AdvancedNetworkMaster.exe це вікно автоматично сканує реально встановлені програми системи.'
                    : 'The web preview displays common app templates (browsers cannot access the Windows Registry). In AdvancedNetworkMaster.exe on Windows, this dialog scans your actually installed apps.'}
                </p>
                <div className="flex-1 overflow-y-auto border border-[#D7E2EC] dark:border-[#3A5A75]/70 rounded-lg divide-y divide-[#D7E2EC] dark:divide-[#3A5A75]/55 bg-[#F4F7FA]/60 dark:bg-[#101822]/60">
                  {filteredTemplates.map((tpl) => {
                    const tplPath = getTemplatePath(tpl, targetOS);
                    const alreadyAdded = existingExeSet.has(tplPath.toLowerCase());
                    const isChecked = checkedTemplates.includes(tpl.name);
                    return (
                      <div
                        key={tpl.name}
                        onClick={() => {
                          if (!alreadyAdded) toggleTemplateCheck(tpl.name);
                        }}
                        className={`flex items-center gap-3 px-3.5 py-2.5 text-xs ${
                          alreadyAdded
                            ? 'opacity-55 cursor-not-allowed'
                            : 'hover:bg-[#DCE8F2]/60 dark:hover:bg-[#2A475E]/60 cursor-pointer'
                        }`}
                      >
                        <ToggleSwitch
                          size="sm"
                          disabled={alreadyAdded}
                          checked={alreadyAdded || isChecked}
                          onChange={() => toggleTemplateCheck(tpl.name)}
                          ariaLabel={tpl.name}
                        />
                        <div className="min-w-0 flex-1">
                          <div className="font-semibold text-[#171A21] dark:text-white flex items-center gap-2">
                            <span>{tpl.name}</span>
                            {alreadyAdded && (
                              <span className="text-[10px] font-normal text-emerald-600 dark:text-emerald-400">
                                {isUk ? 'вже у списку' : 'already added'}
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] font-mono text-[#5B6E7F] dark:text-[#8F98A0] truncate">
                            {tplPath}
                          </div>
                        </div>
                        <span className="font-mono text-[10px] uppercase text-[#1A75B8] dark:text-[#66C0F4] shrink-0">
                          {tpl.proxyMode}
                        </span>
                      </div>
                    );
                  })}
                  {filteredTemplates.length === 0 && (
                    <div className="p-6 text-center text-xs text-[#5B6E7F] dark:text-[#8F98A0]">
                      {isUk
                        ? 'Нічого не знайдено. Перейдіть на вкладку «Додати вручну».'
                        : 'No matches. Switch to the "Add manually" tab.'}
                    </div>
                  )}
                </div>
                <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#D7E2EC] dark:border-[#3A5A75]/60">
                  <button
                    type="button"
                    onClick={() => setIsAddOpen(false)}
                    className="px-3.5 py-2 text-xs font-medium rounded-md border border-[#C5D2DF] dark:border-[#3A5A75] text-[#4F6070] dark:text-[#C7D5E0] cursor-pointer"
                  >
                    {isUk ? 'Скасувати' : 'Cancel'}
                  </button>
                  <button
                    type="button"
                    onClick={addSelectedTemplates}
                    disabled={checkedTemplates.length === 0}
                    className="steam-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-md disabled:opacity-50 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    {isUk
                      ? `Додати обрані (${checkedTemplates.length})`
                      : `Add selected (${checkedTemplates.length})`}
                  </button>
                </div>
              </div>
            ) : (
              <div className="p-5 space-y-3.5">
                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-[#5B6E7F] dark:text-[#8F98A0]">
                    {isUk ? 'Назва програми' : 'App name'}
                  </label>
                  <input
                    type="text"
                    value={customName}
                    onChange={(e) => setCustomName(e.target.value)}
                    placeholder={isUk ? 'Наприклад, Мій браузер' : 'e.g. My Browser'}
                    className="w-full px-3 py-2 text-xs rounded-md bg-[#F4F7FA] dark:bg-[#101822] border border-[#B4C4D4] dark:border-[#3A5A75] text-[#171A21] dark:text-white"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-[#5B6E7F] dark:text-[#8F98A0]">
                    {isUk ? 'Шлях до виконуваного файлу' : 'Path to executable'}
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={customPath}
                      onChange={(e) => setCustomPath(e.target.value)}
                      placeholder={
                        targetOS === 'windows'
                          ? 'C:\\Program Files\\...\\app.exe'
                          : isUk
                            ? 'Шлях до файлу'
                            : 'Path to binary'
                      }
                      className="flex-1 px-3 py-2 text-xs font-mono rounded-md bg-[#F4F7FA] dark:bg-[#101822] border border-[#B4C4D4] dark:border-[#3A5A75] text-[#171A21] dark:text-white"
                    />
                    <input
                      ref={fileInputRef}
                      type="file"
                      className="hidden"
                      accept=".exe,.app,.sh,*"
                      onChange={(e) => handleLocalFilePick(e.target.files?.[0] || null)}
                    />
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md border border-[#C5D2DF] dark:border-[#3A5A75] bg-[#F4F7FA] dark:bg-[#101822] text-[#171A21] dark:text-[#E3ECF3] hover:border-[#1A9FFF] shrink-0 cursor-pointer"
                    >
                      <FolderOpen className="w-3.5 h-3.5 text-[#1A75B8] dark:text-[#66C0F4]" />
                      {isUk ? 'Файл...' : 'Browse...'}
                    </button>
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="sm:col-span-2 space-y-1">
                    <label className="text-[11px] font-medium text-[#5B6E7F] dark:text-[#8F98A0]">
                      {isUk ? 'Аргументи (необов’язково)' : 'Optional arguments'}
                    </label>
                    <input
                      type="text"
                      value={customArgs}
                      onChange={(e) => setCustomArgs(e.target.value)}
                      placeholder="--incognito"
                      className="w-full px-3 py-2 text-xs font-mono rounded-md bg-[#F4F7FA] dark:bg-[#101822] border border-[#B4C4D4] dark:border-[#3A5A75] text-[#171A21] dark:text-white"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-medium text-[#5B6E7F] dark:text-[#8F98A0]">
                      {isUk ? 'Протокол проксі' : 'Proxy mode'}
                    </label>
                    <select
                      value={customMode}
                      onChange={(e) => setCustomMode(e.target.value === 'http' ? 'http' : 'socks5')}
                      className="w-full px-3 py-2 text-xs rounded-md bg-[#F4F7FA] dark:bg-[#101822] border border-[#B4C4D4] dark:border-[#3A5A75] text-[#171A21] dark:text-white"
                    >
                      <option value="socks5">SOCKS5</option>
                      <option value="http">HTTP</option>
                    </select>
                  </div>
                </div>
                <div className="pt-1">
                  <ToggleSwitch
                    size="sm"
                    checked={customIso}
                    onChange={setCustomIso}
                    label={
                      <span className="text-xs">
                        {isUk
                          ? 'Ізольований профіль для браузера (не впливає на вже відкриті вікна)'
                          : 'Isolated browser profile (keeps existing windows untouched)'}
                      </span>
                    }
                  />
                </div>
                <div className="flex items-center justify-end gap-2 pt-3 border-t border-[#D7E2EC] dark:border-[#3A5A75]/60">
                  <button
                    type="button"
                    onClick={() => setIsAddOpen(false)}
                    className="px-3.5 py-2 text-xs font-medium rounded-md border border-[#C5D2DF] dark:border-[#3A5A75] text-[#4F6070] dark:text-[#C7D5E0] cursor-pointer"
                  >
                    {isUk ? 'Скасувати' : 'Cancel'}
                  </button>
                  <button
                    type="button"
                    onClick={addCustomApp}
                    disabled={!customName.trim() || !customPath.trim()}
                    className="steam-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-md disabled:opacity-50 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    {isUk ? 'Додати програму' : 'Add app'}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
