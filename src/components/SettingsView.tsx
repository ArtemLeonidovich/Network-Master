import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  ChevronDown,
  Copy,
  Download,
  FolderPlus,
  Info,
  MonitorCog,
  RotateCcw,
  ShieldAlert,
  Terminal,
} from 'lucide-react';
import { APP_NAME, EXE_DOWNLOAD_FILENAME } from '../constants';
import { Lang } from '../i18n';
import { ToggleSwitch } from './ToggleSwitch';

export interface AppIntegrationSettings {
  runAtStartup: boolean;
  desktopShortcut: boolean;
  contextMenuExe: boolean;
  contextMenuLnk: boolean;
  contextMenuOpenVpnTab: boolean;
  exePath: string;
}

const STORAGE_KEY = 'anm_app_settings_v1';

const DEFAULT_SETTINGS: AppIntegrationSettings = {
  runAtStartup: false,
  desktopShortcut: false,
  contextMenuExe: false,
  contextMenuLnk: false,
  contextMenuOpenVpnTab: true,
  exePath: `%LOCALAPPDATA%\\AdvancedNetworkMaster\\${EXE_DOWNLOAD_FILENAME}`,
};

function sanitizePsLiteral(input: string): string {
  return input.replace(/[\r\n\0]/g, '').replace(/'/g, "''");
}

function buildIntegrationPs1(settings: AppIntegrationSettings, isUk: boolean): string {
  const safeExe = sanitizePsLiteral(
    settings.exePath.trim() || `%LOCALAPPDATA%\\AdvancedNetworkMaster\\${EXE_DOWNLOAD_FILENAME}`
  );
  const menuTitle = isUk
    ? 'Додати програму для запуску через VPN'
    : 'Add app to launch via VPN';
  const lines: string[] = [
    `# ${APP_NAME} — ${isUk ? 'Налаштування інтеграції з Windows' : 'Windows Integration Settings'}`,
    `$ErrorActionPreference = 'Stop'`,
    `$exePath = [Environment]::ExpandEnvironmentVariables('${safeExe}')`,
    `$menuLabel = '${sanitizePsLiteral(menuTitle)}'`,
    `$runKey = 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run'`,
    `$lnkPath = Join-Path ([Environment]::GetFolderPath('Desktop')) '${APP_NAME}.lnk'`,
    `$exeMenuKey1 = 'HKCU:\\Software\\Classes\\exefile\\shell\\AdvancedNetworkMaster_AddVpnApp'`,
    `$exeMenuKey2 = 'HKCU:\\Software\\Classes\\SystemFileAssociations\\.exe\\shell\\AdvancedNetworkMaster_AddVpnApp'`,
    `$lnkMenuKey = 'HKCU:\\Software\\Classes\\lnkfile\\shell\\AdvancedNetworkMaster_AddVpnApp'`,
    '',
    `# 1. ${isUk ? 'Автозапуск при старті Windows' : 'Launch at Windows startup'}`,
  ];

  if (settings.runAtStartup) {
    lines.push(
      `New-Item -Path $runKey -Force | Out-Null`,
      `Set-ItemProperty -Path $runKey -Name 'AdvancedNetworkMaster' -Value ('"' + $exePath + '" --minimized')`
    );
  } else {
    lines.push(
      `Remove-ItemProperty -Path $runKey -Name 'AdvancedNetworkMaster' -ErrorAction SilentlyContinue`
    );
  }

  lines.push('', `# 2. ${isUk ? 'Ярлик на робочому столі' : 'Desktop shortcut'}`);
  if (settings.desktopShortcut) {
    lines.push(
      `$ws = New-Object -ComObject WScript.Shell`,
      `$sc = $ws.CreateShortcut($lnkPath)`,
      `$sc.TargetPath = $exePath`,
      `$sc.WorkingDirectory = Split-Path -Path $exePath -Parent`,
      `$sc.IconLocation = "$exePath,0"`,
      `$sc.Description = '${APP_NAME}'`,
      `$sc.Save()`
    );
  } else {
    lines.push(`if (Test-Path $lnkPath) { Remove-Item -Path $lnkPath -Force }`);
  }

  lines.push(
    '',
    `# 3. ${isUk ? 'Контекстне меню файлових менеджерів (.exe)' : 'File manager context menu (.exe)'}`
  );
  if (settings.contextMenuExe) {
    lines.push(
      `foreach ($k in @($exeMenuKey1, $exeMenuKey2)) {`,
      `  New-Item -Path "$k\\command" -Force | Out-Null`,
      `  Set-ItemProperty -Path $k -Name '(Default)' -Value $menuLabel`,
      `  Set-ItemProperty -Path $k -Name 'Icon' -Value "$exePath,0"`,
      `  Set-ItemProperty -Path "$k\\command" -Name '(Default)' -Value ('"' + $exePath + '" --add-vpn-app "%1"')`,
      `}`
    );
  } else {
    lines.push(
      `foreach ($k in @($exeMenuKey1, $exeMenuKey2)) {`,
      `  if (Test-Path $k) { Remove-Item -Path $k -Recurse -Force }`,
      `}`
    );
  }

  lines.push(
    '',
    `# 4. ${isUk ? 'Контекстне меню для ярликів (.lnk)' : 'Context menu for shortcuts (.lnk)'}`
  );
  if (settings.contextMenuLnk) {
    lines.push(
      `New-Item -Path "$lnkMenuKey\\command" -Force | Out-Null`,
      `Set-ItemProperty -Path $lnkMenuKey -Name '(Default)' -Value $menuLabel`,
      `Set-ItemProperty -Path $lnkMenuKey -Name 'Icon' -Value "$exePath,0"`,
      `Set-ItemProperty -Path "$lnkMenuKey\\command" -Name '(Default)' -Value ('"' + $exePath + '" --add-vpn-app "%1"')`
    );
  } else {
    lines.push(`if (Test-Path $lnkMenuKey) { Remove-Item -Path $lnkMenuKey -Recurse -Force }`);
  }

  lines.push(
    '',
    `Write-Host '${isUk ? 'Налаштування успішно застосовано!' : 'Settings applied successfully!'}' -ForegroundColor Green`
  );
  return lines.join('\n');
}

export function buildWindowsFullNetworkResetPs1(isUk: boolean): string {
  const lines: string[] = [
    `# ${APP_NAME} — ${isUk ? 'Повне відновлення мережевих, VPN та Proxy налаштувань Windows за замовчуванням' : 'Full Windows Network, VPN & Proxy Reset to Defaults'}`,
    `# ${isUk ? 'Вирішує проблему, коли WhatsApp Desktop, Microsoft Store або інші програми не бачать мережу попри наявність інтернету.' : 'Fixes WhatsApp Desktop, Microsoft Store, and UWP/desktop apps not detecting the network despite active internet.'}`,
    `$ErrorActionPreference = 'SilentlyContinue'`,
    ``,
    `# 1. ${isUk ? 'Зупинка локальних тунелів Tor / sing-box та відключення VPN' : 'Stop local Tor / sing-box tunnels & disconnect VPN'}`,
    `Get-Process -Name 'tor','sing-box' -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue`,
    `rasdial /disconnect | Out-Null`,
    `Get-VpnConnection -ErrorAction SilentlyContinue | Where-Object { $_.Name -like 'VPN-*' -or $_.Name -like 'ANM-*' } | ForEach-Object {`,
    `  Remove-VpnConnection -Name $_.Name -Force -PassThru:$false -ErrorAction SilentlyContinue`,
    `}`,
    ``,
    `# 2. ${isUk ? 'Вимкнення системного проксі WinINET (реєстр + миттєве оновлення для програм)' : 'Reset WinINET system proxy (registry + live refresh)'}`,
    `$inetKey = 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings'`,
    `Set-ItemProperty -Path $inetKey -Name 'ProxyEnable' -Value 0 -Type DWord -Force`,
    `Remove-ItemProperty -Path $inetKey -Name 'ProxyServer' -ErrorAction SilentlyContinue`,
    `Remove-ItemProperty -Path $inetKey -Name 'ProxyOverride' -ErrorAction SilentlyContinue`,
    `Remove-ItemProperty -Path $inetKey -Name 'AutoConfigURL' -ErrorAction SilentlyContinue`,
    `Set-ItemProperty -Path $inetKey -Name 'AutoDetect' -Value 1 -Type DWord -Force`,
    `Add-Type -Namespace WinInetReset -Name Native -MemberDefinition '[DllImport("wininet.dll", SetLastError=true)] public static extern bool InternetSetOption(IntPtr hInternet, int dwOption, IntPtr lpBuffer, int dwBufferLength);'`,
    `[WinInetReset.Native]::InternetSetOption([IntPtr]::Zero, 39, [IntPtr]::Zero, 0) | Out-Null`,
    `[WinInetReset.Native]::InternetSetOption([IntPtr]::Zero, 37, [IntPtr]::Zero, 0) | Out-Null`,
    ``,
    `# 3. ${isUk ? 'Скидання проксі WinHTTP (критично для WhatsApp Desktop, Store, Windows Update)' : 'Reset WinHTTP proxy (critical for WhatsApp Desktop, Store & UWP apps)'}`,
    `netsh winhttp reset proxy | Out-Null`,
    `netsh winhttp reset tracing | Out-Null`,
    ``,
    `# 4. ${isUk ? 'Видалення правил брандмауера Kill Switch / проксі та відновлення вихідного трафіку' : 'Remove Kill Switch / proxy Firewall rules & restore default outbound policy'}`,
    `Get-NetFirewallRule -ErrorAction SilentlyContinue | Where-Object { $_.DisplayName -like 'ANM-*' -or $_.DisplayName -like 'NetworkMaster*' } | Remove-NetFirewallRule -ErrorAction SilentlyContinue`,
    `netsh advfirewall set allprofiles firewallpolicy blockinbound,allowoutbound | Out-Null`,
    ``,
    `# 5. ${isUk ? 'Зупинка точки Wi-Fi, очищення NAT, portproxy, ICS та ScopeAddress' : 'Stop Wi-Fi Hotspot, clear NAT, portproxy, ICS & custom ScopeAddress'}`,
    `Remove-NetNat -Name 'ANM-Hotspot-VPN-NAT' -Confirm:$false -ErrorAction SilentlyContinue`,
    `netsh interface portproxy reset | Out-Null`,
    `try {`,
    `  $ns = New-Object -ComObject HNetCfg.HNetShare`,
    `  foreach ($c in $ns.EnumEveryConnection) {`,
    `    $cfg = $ns.INetSharingConfigurationForINetConnection.Invoke($c)`,
    `    if ($cfg.SharingEnabled) { $cfg.DisableSharing() }`,
    `  }`,
    `} catch {}`,
    `$icsKey = 'HKLM:\\SYSTEM\\CurrentControlSet\\Services\\icssvc\\Settings'`,
    `if (Test-Path $icsKey) {`,
    `  Remove-ItemProperty -Path $icsKey -Name 'ScopeAddress' -ErrorAction SilentlyContinue`,
    `  Remove-ItemProperty -Path $icsKey -Name 'ScopeAddressBackup' -ErrorAction SilentlyContinue`,
    `  Remove-ItemProperty -Path $icsKey -Name 'StandaloneDhcpAddress' -ErrorAction SilentlyContinue`,
    `}`,
    `Restart-Service -Name icssvc -Force -ErrorAction SilentlyContinue`,
    ``,
    `# 6. ${isUk ? 'Повернення активних адаптерів до автоматичного DHCP / DNS та скидання Winsock / TCP-IP' : 'Restore active adapters to automatic DHCP / DNS and reset Winsock / TCP-IP'}`,
    `Get-NetAdapter -Physical -ErrorAction SilentlyContinue | Where-Object { $_.Status -eq 'Up' } | ForEach-Object {`,
    `  Set-NetIPInterface -InterfaceIndex $_.ifIndex -Dhcp Enabled -ErrorAction SilentlyContinue`,
    `  Set-DnsClientServerAddress -InterfaceIndex $_.ifIndex -ResetServerAddresses -ErrorAction SilentlyContinue`,
    `}`,
    `ipconfig /flushdns | Out-Null`,
    `ipconfig /registerdns | Out-Null`,
    `arp -d * 2>$null | Out-Null`,
    `netsh winsock reset | Out-Null`,
    `netsh int ip reset | Out-Null`,
    `netsh int ipv6 reset | Out-Null`,
    `Restart-Service -Name Dnscache -Force -ErrorAction SilentlyContinue`,
    `Restart-Service -Name NlaSvc -Force -ErrorAction SilentlyContinue`,
    ``,
    `Write-Host '${isUk ? 'Усі мережеві, VPN та Proxy налаштування Windows відновлено за замовчуванням! Перезапустіть WhatsApp (або ПК для завершення скидання Winsock).' : 'All Windows Network, VPN & Proxy settings restored to defaults! Restart WhatsApp (or reboot PC to finish Winsock reset).'}' -ForegroundColor Green`,
  ];
  return lines.join('\n');
}

interface SettingsViewProps {
  lang: Lang;
  onDownload: (content: string, filename: string) => void;
}

export function SettingsView({ lang, onDownload }: SettingsViewProps) {
  const isUk = lang === 'uk';
  const [settings, setSettings] = useState<AppIntegrationSettings>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return DEFAULT_SETTINGS;
      const parsed = JSON.parse(raw) as Partial<AppIntegrationSettings>;
      return { ...DEFAULT_SETTINGS, ...parsed };
    } catch {
      return DEFAULT_SETTINGS;
    }
  });
  const [copied, setCopied] = useState(false);
  const [resetCopied, setResetCopied] = useState(false);
  const [showResetScript, setShowResetScript] = useState(false);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
    } catch {
      // ignore storage quota errors
    }
  }, [settings]);

  const update = <K extends keyof AppIntegrationSettings>(
    key: K,
    value: AppIntegrationSettings[K]
  ) => {
    setSettings((prev) => ({ ...prev, [key]: value }));
  };

  const scriptContent = useMemo(
    () => buildIntegrationPs1(settings, isUk),
    [settings, isUk]
  );

  const resetScriptContent = useMemo(
    () => buildWindowsFullNetworkResetPs1(isUk),
    [isUk]
  );

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(scriptContent);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleCopyReset = async () => {
    try {
      await navigator.clipboard.writeText(resetScriptContent);
      setResetCopied(true);
      window.setTimeout(() => setResetCopied(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const activeCount = [
    settings.runAtStartup,
    settings.desktopShortcut,
    settings.contextMenuExe,
    settings.contextMenuLnk,
  ].filter(Boolean).length;

  return (
    <div className="space-y-6">
      {/* System Startup & Desktop Integration */}
      <section className="rounded-xl bg-white dark:bg-[#2A475E]/65 border border-[#C5D2DF] dark:border-[#3A5A75]/70 overflow-hidden">
        <div className="px-6 py-4 border-b border-[#D7E2EC] dark:border-[#3A5A75]/60 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <MonitorCog className="w-4 h-4 text-[#1A75B8] dark:text-[#66C0F4] shrink-0" />
            <div>
              <h2 className="text-sm font-semibold text-[#171A21] dark:text-white">
                {isUk ? 'Запуск системи та робочий стіл' : 'System Startup & Desktop'}
              </h2>
              <p className="text-xs text-[#5B6E7F] dark:text-[#8F98A0]">
                {isUk
                  ? 'Керуйте автозапуском програми та створенням ярлика на робочому столі Windows'
                  : 'Control Windows startup registration and Desktop shortcut creation'}
              </p>
            </div>
          </div>
          <span className="text-xs font-mono tabular-nums text-[#5B6E7F] dark:text-[#8F98A0] shrink-0">
            {activeCount}/4
          </span>
        </div>

        <div className="divide-y divide-[#D8E2EC] dark:divide-[#3A5A75]/50">
          <div className="px-6 py-4 hover:bg-[#F4F7FA]/70 dark:hover:bg-[#171A21]/35 transition-colors">
            <ToggleSwitch
              checked={settings.runAtStartup}
              onChange={(v) => update('runAtStartup', v)}
              labelPosition="left"
              label={
                isUk
                  ? 'Запускати програму при старті Windows'
                  : 'Launch automatically at Windows startup'
              }
              description={
                isUk
                  ? 'Додає або видаляє запис автозапуску у реєстрі поточного користувача (HKCU\\...\\Run) без прав адміністратора.'
                  : 'Adds or removes the current-user startup entry (HKCU\\...\\Run) without requiring administrator privileges.'
              }
            />
          </div>

          <div className="px-6 py-4 hover:bg-[#F4F7FA]/70 dark:hover:bg-[#171A21]/35 transition-colors">
            <ToggleSwitch
              checked={settings.desktopShortcut}
              onChange={(v) => update('desktopShortcut', v)}
              labelPosition="left"
              label={
                isUk
                  ? 'Створити ярлик на робочому столі'
                  : 'Create Desktop shortcut'
              }
              description={
                isUk
                  ? 'Створює або видаляє ярлик «Advanced Network Master.lnk» на робочому столі користувача.'
                  : 'Creates or removes the "Advanced Network Master.lnk" shortcut on the user Desktop.'
              }
            />
          </div>
        </div>
      </section>

      {/* File Manager Context Menu */}
      <section className="rounded-xl bg-white dark:bg-[#2A475E]/65 border border-[#C5D2DF] dark:border-[#3A5A75]/70 overflow-hidden">
        <div className="px-6 py-4 border-b border-[#D7E2EC] dark:border-[#3A5A75]/60 flex items-center gap-2.5">
          <FolderPlus className="w-4 h-4 text-[#1A75B8] dark:text-[#66C0F4] shrink-0" />
          <div>
            <h2 className="text-sm font-semibold text-[#171A21] dark:text-white">
              {isUk
                ? 'Контекстне меню файлових менеджерів (ПКМ)'
                : 'File Manager Context Menu (Right-Click)'}
            </h2>
            <p className="text-xs text-[#5B6E7F] dark:text-[#8F98A0]">
              {isUk
                ? 'Додає пункт «Додати програму для запуску через VPN» у Провідник Windows, Total Commander та інші файлові менеджери'
                : 'Adds "Add app to launch via VPN" to Windows Explorer, Total Commander, and other file managers'}
            </p>
          </div>
        </div>

        <div className="divide-y divide-[#D8E2EC] dark:divide-[#3A5A75]/50">
          <div className="px-6 py-4 hover:bg-[#F4F7FA]/70 dark:hover:bg-[#171A21]/35 transition-colors">
            <ToggleSwitch
              checked={settings.contextMenuExe}
              onChange={(v) => update('contextMenuExe', v)}
              labelPosition="left"
              label={
                isUk
                  ? 'Контекстне меню для файлів .exe: «Додати програму для запуску через VPN»'
                  : 'Context menu for .exe files: "Add app to launch via VPN"'
              }
              description={
                isUk
                  ? 'При натисканні ПКМ на будь-якому .exe файлі з’являється пункт, який додає цю програму до списку Split Tunneling (HKCU\\Software\\Classes\\exefile\\shell).'
                  : 'Right-clicking any .exe file shows an action that registers the program in the Split Tunneling list (HKCU\\Software\\Classes\\exefile\\shell).'
              }
            />
          </div>

          <div className="px-6 py-4 hover:bg-[#F4F7FA]/70 dark:hover:bg-[#171A21]/35 transition-colors">
            <ToggleSwitch
              checked={settings.contextMenuLnk}
              onChange={(v) => update('contextMenuLnk', v)}
              labelPosition="left"
              label={
                isUk
                  ? 'Контекстне меню для ярликів .lnk: «Додати програму для запуску через VPN»'
                  : 'Context menu for .lnk shortcuts: "Add app to launch via VPN"'
              }
              description={
                isUk
                  ? 'Дозволяє натиснути ПКМ на ярлику програми на робочому столі або в меню «Пуск» — програма автоматично визначить цільовий .exe.'
                  : 'Allows right-clicking Desktop or Start Menu shortcuts — the app automatically resolves the underlying .exe target.'
              }
            />
          </div>

          <div className="px-6 py-4 hover:bg-[#F4F7FA]/70 dark:hover:bg-[#171A21]/35 transition-colors">
            <ToggleSwitch
              checked={settings.contextMenuOpenVpnTab}
              onChange={(v) => update('contextMenuOpenVpnTab', v)}
              labelPosition="left"
              label={
                isUk
                  ? 'Відкривати вкладку «Програми через VPN» після додавання з меню'
                  : 'Open "Apps via VPN" tab after adding from context menu'
              }
              description={
                isUk
                  ? 'Після додавання .exe через контекстне меню одразу показувати список програм для запуску через VPN.'
                  : 'Automatically focus the Apps via VPN section right after adding an executable from the context menu.'
              }
            />
          </div>
        </div>
      </section>

      {/* Emergency Windows Network, VPN & Proxy Full Reset */}
      <section className="rounded-xl bg-white dark:bg-[#2A475E]/65 border border-amber-400/60 dark:border-amber-500/40 overflow-hidden">
        <div className="px-6 py-4 border-b border-[#D7E2EC] dark:border-[#3A5A75]/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0">
            <ShieldAlert className="w-4 h-4 mt-0.5 text-amber-600 dark:text-amber-400 shrink-0" />
            <div>
              <h2 className="text-sm font-semibold text-[#171A21] dark:text-white">
                {isUk
                  ? 'Відновлення мережі, VPN та Proxy Windows за замовчуванням'
                  : 'Restore Windows Network, VPN & Proxy Settings to Defaults'}
              </h2>
              <p className="text-xs text-[#5B6E7F] dark:text-[#8F98A0] mt-0.5 leading-relaxed">
                {isUk
                  ? 'Вирішує проблему, коли WhatsApp Desktop, Microsoft Store або інші програми не бачать мережу попри працюючий інтернет: скидає проксі WinINET і WinHTTP, видаляє правила Kill Switch/NAT/portproxy, повертає DHCP/DNS та скидає стек Winsock/TCP-IP.'
                  : 'Fixes WhatsApp Desktop, Microsoft Store, and other apps failing to see the network despite active internet: clears WinINET & WinHTTP proxies, removes Kill Switch/NAT/portproxy rules, restores automatic DHCP/DNS, and resets Winsock/TCP-IP.'}
              </p>
            </div>
          </div>
        </div>

        <div className="px-6 py-4 space-y-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() =>
                onDownload(resetScriptContent, 'reset_windows_network_vpn_proxy.ps1')
              }
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-md bg-amber-600 hover:bg-amber-700 text-white transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              {isUk
                ? 'Відновити мережу, VPN та Proxy за замовчуванням (.ps1)'
                : 'Restore Network, VPN & Proxy to Defaults (.ps1)'}
            </button>

            <button
              type="button"
              onClick={() => void handleCopyReset()}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md border border-[#C5D2DF] dark:border-[#3A5A75] text-[#1A75B8] dark:text-[#66C0F4] hover:bg-[#DCE8F2] dark:hover:bg-[#1B2838] cursor-pointer"
            >
              {resetCopied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              {resetCopied ? (isUk ? 'Скопійовано' : 'Copied') : isUk ? 'Копіювати команди' : 'Copy commands'}
            </button>

            <button
              type="button"
              onClick={() => setShowResetScript((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md border border-[#C5D2DF] dark:border-[#3A5A75] text-[#4F6070] dark:text-[#C7D5E0] hover:bg-[#DCE8F2] dark:hover:bg-[#1B2838] cursor-pointer"
            >
              <span>{isUk ? 'Що саме буде скинуто' : 'View reset commands'}</span>
              <ChevronDown
                className={`w-3.5 h-3.5 transition-transform ${showResetScript ? 'rotate-180' : ''}`}
              />
            </button>
          </div>

          {showResetScript && (
            <pre className="p-4 rounded-lg bg-[#101822] text-[#C7D5E0] border border-[#3A5A75]/60 text-[11px] font-mono overflow-x-auto max-h-64 whitespace-pre">
              {resetScriptContent}
            </pre>
          )}

          <p className="text-[11px] text-[#5B6E7F] dark:text-[#8F98A0]">
            {isUk
              ? 'У Windows-програмі AdvancedNetworkMaster.exe кнопка в розділі «Налаштування» виконує це повне відновлення автоматично в один клік (із запитом прав Адміністратора).'
              : 'Inside AdvancedNetworkMaster.exe on Windows, the Settings button executes this full recovery automatically in one click (with Administrator elevation).'}
          </p>
        </div>
      </section>

      {/* Windows PowerShell Script Generator & Desktop Note */}
      <section className="rounded-xl bg-white dark:bg-[#2A475E]/65 border border-[#C5D2DF] dark:border-[#3A5A75]/70 p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Terminal className="w-4 h-4 text-[#1A75B8] dark:text-[#66C0F4] shrink-0" />
            <h3 className="text-sm font-semibold text-[#171A21] dark:text-white">
              {isUk
                ? 'Скрипт застосування налаштувань у Windows (.ps1)'
                : 'Windows Settings Script (.ps1)'}
            </h3>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setSettings(DEFAULT_SETTINGS)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-[#C5D2DF] dark:border-[#3A5A75] text-[#4F6070] dark:text-[#C7D5E0] hover:bg-[#DCE8F2] dark:hover:bg-[#1B2838] cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              {isUk ? 'Скинути' : 'Reset'}
            </button>
            <button
              type="button"
              onClick={() => void handleCopy()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-[#C5D2DF] dark:border-[#3A5A75] text-[#1A75B8] dark:text-[#66C0F4] hover:bg-[#DCE8F2] dark:hover:bg-[#1B2838] cursor-pointer"
            >
              {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? (isUk ? 'Скопійовано' : 'Copied') : isUk ? 'Копіювати' : 'Copy'}
            </button>
            <button
              type="button"
              onClick={() => onDownload(scriptContent, 'apply_anm_settings.ps1')}
              className="steam-btn-primary inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-md cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              {isUk ? 'Завантажити .ps1' : 'Download .ps1'}
            </button>
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-[#4F6070] dark:text-[#B8C7D4] mb-1.5">
            {isUk ? 'Шлях до AdvancedNetworkMaster.exe на вашому ПК' : 'Path to AdvancedNetworkMaster.exe on your PC'}
          </label>
          <input
            type="text"
            value={settings.exePath}
            onChange={(e) => update('exePath', e.target.value)}
            className="w-full px-3 py-2 text-xs font-mono rounded-lg bg-[#F4F7FA] dark:bg-[#101822] border border-[#B4C4D4] dark:border-[#3A5A75] text-[#171A21] dark:text-white focus:outline-none focus:border-[#1A9FFF]"
          />
        </div>

        <pre className="p-4 rounded-lg bg-[#F4F7FA] dark:bg-[#101822] border border-[#D7E2EC] dark:border-[#3A5A75]/60 text-[11px] font-mono text-[#171A21] dark:text-[#C7D5E0] overflow-x-auto max-h-64 whitespace-pre">
          {scriptContent}
        </pre>

        <div className="flex items-start gap-2 text-xs text-[#5B6E7F] dark:text-[#8F98A0] leading-relaxed">
          <Info className="w-4 h-4 mt-0.5 shrink-0 text-[#1A75B8] dark:text-[#66C0F4]" />
          <span>
            {isUk
              ? 'У нативній Windows-програмі AdvancedNetworkMaster.exe усі ці перемикачі миттєво застосовуються до реєстру Windows та робочого столу безпосередньо при перемиканні — скрипт потрібен лише при роботі з браузера.'
              : 'Inside the native Windows AdvancedNetworkMaster.exe app, every toggle applies or removes the registry keys and Desktop shortcut immediately on click — this script is only needed from the web browser.'}
          </span>
        </div>
      </section>
    </div>
  );
}
