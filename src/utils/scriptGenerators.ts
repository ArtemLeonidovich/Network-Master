import { APP_AUTHOR, APP_NAME, APP_VERSION } from '../constants';
import { NetworkConfig, NetworkPrinter, ScriptFormat, TargetOS } from '../types';
import { isValidIPv4, isValidSubnetMask, maskToCidr } from './network';

function stripCtrl(str: string | undefined | null): string {
  return String(str ?? '').replace(/[\r\n\0]/g, ' ').trim();
}

function psEscape(str: string): string {
  return stripCtrl(str).replace(/'/g, "''");
}

function psInlineSafe(str: string): string {
  return stripCtrl(str).replace(/["`$\r\n\0;|&<>']/g, '');
}

function shEscape(str: string): string {
  return stripCtrl(str).replace(/'/g, `'\\''`);
}

function batEscape(str: string): string {
  return stripCtrl(str)
    .replace(/["!]/g, '')
    .replace(/[%^&|<>]/g, (ch) => (ch === '%' ? '%%' : `^${ch}`));
}

function xmlEscape(str: string): string {
  return stripCtrl(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function sanitizeId(name: string): string {
  const cleaned = name
    .trim()
    .replace(/\s+/g, '_')
    .replace(/[^a-zA-Z0-9_\-]/g, '');
  return cleaned || `printer_${Math.floor(Math.random() * 900 + 100)}`;
}

function buildCupsUri(printer: NetworkPrinter): string {
  const host = printer.host.trim();
  const queue = printer.queueName.trim().replace(/^\/+/, '');
  switch (printer.protocol) {
    case 'raw':
      return `socket://${host}:${printer.port || 9100}`;
    case 'ipp':
      return `ipp://${host}:${printer.port || 631}/${queue || 'ipp/print'}`;
    case 'lpr':
      return `lpd://${host}/${queue || 'lp'}`;
    case 'smb': {
      const normalized = host.replace(/^\\+/, '').replace(/\\/g, '/');
      return queue ? `smb://${normalized}/${queue}` : `smb://${normalized}`;
    }
  }
}

export function generateWindowsPowerShell(
  network: NetworkConfig,
  printers: NetworkPrinter[],
  mode: 'apply' | 'rollback'
): string {
  const activePrinters = printers.filter((p) => p.enabled);
  const adapter = psEscape(network.adapterName.trim() || 'Ethernet');
  const lines: string[] = [];

  lines.push('#Requires -RunAsAdministrator');
  lines.push('<#');
  lines.push(
    mode === 'apply'
      ? `  ${APP_NAME} v${APP_VERSION} — Автоматичне налаштування локальної мережі та принтерів (Windows PowerShell)`
      : `  ${APP_NAME} v${APP_VERSION} — Відкат налаштувань мережі (DHCP) та видалення принтерів (Windows PowerShell)`
  );
  lines.push(`  ${APP_AUTHOR}`);
  lines.push(`  Згенеровано: ${new Date().toLocaleString('uk-UA')}`);
  lines.push('  Запуск: правою кнопкою -> "Виконати за допомогою PowerShell" (від імені Адміністратора)');
  lines.push('#>');
  lines.push('');
  lines.push('$ErrorActionPreference = "Continue"');
  lines.push('[Console]::OutputEncoding = [System.Text.Encoding]::UTF8');
  lines.push('');
  lines.push(`$AdapterName = '${adapter}'`);
  lines.push('');
  lines.push('function Write-Step($msg) { Write-Host "[*] $msg" -ForegroundColor Cyan }');
  lines.push('function Write-Ok($msg)   { Write-Host "[+] $msg" -ForegroundColor Green }');
  lines.push('function Write-Warn($msg) { Write-Host "[!] $msg" -ForegroundColor Yellow }');
  lines.push('function Write-Err($msg)  { Write-Host "[-] $msg" -ForegroundColor Red }');
  lines.push('');

  const autoDetect = network.options.autoDetectNetwork !== false;
  const fullPrinterPerms = network.options.configurePrinterPermissions !== false;

  lines.push('Write-Step "Перевірка та автовиявлення доступної локальної мережі..."');
  lines.push('$Adapter = $null');
  if (autoDetect) {
    lines.push('$DefaultRoute = Get-NetRoute -DestinationPrefix "0.0.0.0/0" -AddressFamily IPv4 -ErrorAction SilentlyContinue | Sort-Object RouteMetric, InterfaceMetric | Select-Object -First 1');
    lines.push('if ($DefaultRoute) {');
    lines.push('  $Adapter = Get-NetAdapter -InterfaceIndex $DefaultRoute.InterfaceIndex -ErrorAction SilentlyContinue');
    lines.push('}');
    lines.push('if (-not $Adapter) {');
    lines.push('  $Adapter = Get-NetAdapter -Physical -ErrorAction SilentlyContinue | Where-Object { $_.Status -eq "Up" } | Sort-Object LinkSpeed -Descending | Select-Object -First 1');
    lines.push('}');
    lines.push('if (-not $Adapter) {');
    lines.push('  $Adapter = Get-NetAdapter -Name $AdapterName -ErrorAction SilentlyContinue');
    lines.push('}');
  } else {
    lines.push('$Adapter = Get-NetAdapter -Name $AdapterName -ErrorAction SilentlyContinue');
  }
  lines.push('if (-not $Adapter) {');
  lines.push('  Write-Err "Активний мережевий адаптер не знайдено. Доступні адаптери:"');
  lines.push('  Get-NetAdapter | Format-Table Name, InterfaceDescription, Status -AutoSize');
  lines.push('  Read-Host "Натисніть Enter для виходу"');
  lines.push('  exit 1');
  lines.push('}');
  lines.push('$AdapterName = $Adapter.Name');
  lines.push('$DetectedIp = (Get-NetIPAddress -InterfaceIndex $Adapter.ifIndex -AddressFamily IPv4 -ErrorAction SilentlyContinue | Where-Object { $_.IPAddress -notlike "169.254.*" } | Select-Object -First 1)');
  lines.push('$DetectedGw = (Get-NetRoute -InterfaceIndex $Adapter.ifIndex -DestinationPrefix "0.0.0.0/0" -ErrorAction SilentlyContinue | Select-Object -First 1).NextHop');
  lines.push('$DetectedDns = (Get-DnsClientServerAddress -InterfaceIndex $Adapter.ifIndex -AddressFamily IPv4 -ErrorAction SilentlyContinue).ServerAddresses -join ", "');
  lines.push('Write-Ok "Виявлено активний адаптер: $AdapterName ($($Adapter.InterfaceDescription))"');
  lines.push('if ($DetectedIp) { Write-Ok "Поточна мережа: $($DetectedIp.IPAddress)/$($DetectedIp.PrefixLength) | Шлюз: $DetectedGw | DNS: $DetectedDns" }');
  lines.push('');

  if (mode === 'rollback') {
    lines.push('Write-Step "Повернення адаптера $AdapterName до автоматичного отримання IP (DHCP)..."');
    lines.push('Remove-NetIPAddress -InterfaceIndex $Adapter.ifIndex -AddressFamily IPv4 -Confirm:$false -ErrorAction SilentlyContinue');
    lines.push('Remove-NetRoute -InterfaceIndex $Adapter.ifIndex -AddressFamily IPv4 -Confirm:$false -ErrorAction SilentlyContinue');
    lines.push('Set-NetIPInterface -InterfaceIndex $Adapter.ifIndex -Dhcp Enabled');
    lines.push('Set-DnsClientServerAddress -InterfaceIndex $Adapter.ifIndex -ResetServerAddresses');
    lines.push('ipconfig /renew | Out-Null');
    lines.push('ipconfig /flushdns | Out-Null');
    lines.push('Write-Ok "Адаптер переведено в режим DHCP."');
    lines.push('');

    if (activePrinters.length > 0) {
      lines.push('Write-Step "Видалення підключених принтерів..."');
      activePrinters.forEach((printer) => {
        const pName = psEscape(printer.name);
        lines.push(`if (Get-Printer -Name '${pName}' -ErrorAction SilentlyContinue) {`);
        lines.push(`  Remove-Printer -Name '${pName}' -ErrorAction SilentlyContinue`);
        lines.push(`  Write-Ok 'Видалено принтер: ${pName}'`);
        lines.push('}');
      });
      lines.push('');
    }

    lines.push('Write-Ok "Відкат завершено."');
    lines.push('Read-Host "Натисніть Enter для закриття вікна"');
    return lines.join('\n');
  }

  // Backup
  if (network.options.backupBeforeApply) {
    lines.push('# 1. Резервна копія поточної конфігурації мережі');
    lines.push('$BackupDir = Join-Path $env:USERPROFILE "Desktop\\NetworkBackup"');
    lines.push('New-Item -ItemType Directory -Path $BackupDir -Force | Out-Null');
    lines.push('$Stamp = Get-Date -Format "yyyyMMdd_HHmmss"');
    lines.push('netsh interface ip dump > (Join-Path $BackupDir "netsh_$Stamp.txt")');
    lines.push('Get-Printer | Select-Object Name, PortName, DriverName | Export-Csv -Path (Join-Path $BackupDir "printers_$Stamp.csv") -NoTypeInformation -Encoding UTF8');
    lines.push('Write-Ok "Резервну копію збережено у $BackupDir"');
    lines.push('');
  }

  // Network configuration
  lines.push('# 2. Налаштування IPv4 та DNS');
  if (network.ipMode === 'dhcp') {
    lines.push('Write-Step "Увімкнення DHCP для $AdapterName..."');
    lines.push('Remove-NetIPAddress -InterfaceIndex $Adapter.ifIndex -AddressFamily IPv4 -Confirm:$false -ErrorAction SilentlyContinue');
    lines.push('Remove-NetRoute -InterfaceIndex $Adapter.ifIndex -AddressFamily IPv4 -Confirm:$false -ErrorAction SilentlyContinue');
    lines.push('Set-NetIPInterface -InterfaceIndex $Adapter.ifIndex -Dhcp Enabled');
  } else {
    const prefix = isValidSubnetMask(network.subnetMask) ? maskToCidr(network.subnetMask) : 24;
    const ip = isValidIPv4(network.ipAddress) ? network.ipAddress.trim() : psEscape(network.ipAddress.trim());
    const gw = isValidIPv4(network.gateway) ? network.gateway.trim() : '';
    lines.push(`Write-Step 'Призначення статичної IP-адреси ${ip}/${prefix}...'`);
    lines.push('Set-NetIPInterface -InterfaceIndex $Adapter.ifIndex -Dhcp Disabled -ErrorAction SilentlyContinue');
    lines.push('Remove-NetIPAddress -InterfaceIndex $Adapter.ifIndex -AddressFamily IPv4 -Confirm:$false -ErrorAction SilentlyContinue');
    if (gw) {
      lines.push('Remove-NetRoute -InterfaceIndex $Adapter.ifIndex -AddressFamily IPv4 -Confirm:$false -ErrorAction SilentlyContinue');
      lines.push(
        `New-NetIPAddress -InterfaceIndex $Adapter.ifIndex -IPAddress '${ip}' -PrefixLength ${prefix} -DefaultGateway '${gw}' -ErrorAction Stop | Out-Null`
      );
    } else {
      lines.push(
        `New-NetIPAddress -InterfaceIndex $Adapter.ifIndex -IPAddress '${ip}' -PrefixLength ${prefix} -ErrorAction Stop | Out-Null`
      );
    }
    lines.push(`Write-Ok 'IP-адресу ${ip}/${prefix} встановлено.'`);
  }

  const dnsServers = [network.dnsPrimary.trim(), network.dnsSecondary.trim()].filter(isValidIPv4);
  if (dnsServers.length > 0) {
    const dnsList = dnsServers.map((d) => `'${d}'`).join(', ');
    lines.push(`Set-DnsClientServerAddress -InterfaceIndex $Adapter.ifIndex -ServerAddresses @(${dnsList})`);
    lines.push(`Write-Ok "DNS-сервери налаштовано: ${dnsServers.join(', ')}"`);
  } else if (network.ipMode === 'dhcp') {
    lines.push('Set-DnsClientServerAddress -InterfaceIndex $Adapter.ifIndex -ResetServerAddresses');
    lines.push('Write-Ok "DNS переведено в автоматичний режим."');
  }
  lines.push('');

  // Private profile, services, firewall & full printer permissions
  if (network.options.setPrivateProfile || fullPrinterPerms) {
    lines.push('# 3. Приватний профіль мережі (для спільного доступу і принтерів)');
    lines.push('Set-NetConnectionProfile -InterfaceIndex $Adapter.ifIndex -NetworkCategory Private -ErrorAction SilentlyContinue');
    lines.push('Write-Ok "Профіль мережі змінено на Приватний (Private)."');
    lines.push('');
  }

  if (network.options.enableDiscoveryFirewall || fullPrinterPerms) {
    lines.push('# 4. Правила брандмауера та порти для виявлення і підключення принтерів');
    lines.push('Enable-NetFirewallRule -DisplayGroup "File and Printer Sharing" -ErrorAction SilentlyContinue');
    lines.push('Enable-NetFirewallRule -DisplayGroup "Network Discovery" -ErrorAction SilentlyContinue');
    lines.push('Enable-NetFirewallRule -DisplayGroup "Спільний доступ до файлів і принтерів" -ErrorAction SilentlyContinue');
    lines.push('Enable-NetFirewallRule -DisplayGroup "Мережеве виявлення" -ErrorAction SilentlyContinue');
    lines.push('if (-not (Get-NetFirewallRule -DisplayName "NetworkMaster Printer TCP" -ErrorAction SilentlyContinue)) {');
    lines.push('  New-NetFirewallRule -DisplayName "NetworkMaster Printer TCP" -Direction Outbound -Action Allow -Protocol TCP -RemotePort 9100,631,515,445 -Profile Any -ErrorAction SilentlyContinue | Out-Null');
    lines.push('}');
    lines.push('if (-not (Get-NetFirewallRule -DisplayName "NetworkMaster Printer Discovery UDP" -ErrorAction SilentlyContinue)) {');
    lines.push('  New-NetFirewallRule -DisplayName "NetworkMaster Printer Discovery UDP" -Direction Outbound -Action Allow -Protocol UDP -RemotePort 3702,5353 -Profile Any -ErrorAction SilentlyContinue | Out-Null');
    lines.push('  New-NetFirewallRule -DisplayName "NetworkMaster Printer Discovery UDP In" -Direction Inbound -Action Allow -Protocol UDP -LocalPort 3702,5353 -Profile Private,Domain -ErrorAction SilentlyContinue | Out-Null');
    lines.push('}');
    lines.push('Write-Ok "Правила брандмауера та порти друку (9100, 631, 515, 445, 3702, 5353) дозволено."');
    lines.push('');
  }

  if (fullPrinterPerms) {
    lines.push('# 4b. Повне автоматичне налаштування дозволів та служб для мережевих принтерів');
    lines.push('Write-Step "Налаштування служб виявлення, друку та політик Point and Print..."');
    lines.push('$PrinterServices = @("Spooler", "FDResPub", "fdPHost", "SSDPSRV", "upnphost", "LanmanWorkstation", "LanmanServer")');
    lines.push('foreach ($svc in $PrinterServices) {');
    lines.push('  Set-Service -Name $svc -StartupType Automatic -ErrorAction SilentlyContinue');
    lines.push('  Start-Service -Name $svc -ErrorAction SilentlyContinue');
    lines.push('}');
    lines.push('$PnPPath = "HKLM:\\SOFTWARE\\Policies\\Microsoft\\Windows NT\\Printers\\PointAndPrint"');
    lines.push('if (-not (Test-Path $PnPPath)) { New-Item -Path $PnPPath -Force | Out-Null }');
    lines.push('Set-ItemProperty -Path $PnPPath -Name "RestrictDriverInstallationToAdministrators" -Value 0 -Type DWord -ErrorAction SilentlyContinue');
    lines.push('Set-ItemProperty -Path $PnPPath -Name "NoWarningNoElevationOnInstall" -Value 1 -Type DWord -ErrorAction SilentlyContinue');
    lines.push('Set-ItemProperty -Path $PnPPath -Name "UpdatePromptSettings" -Value 2 -Type DWord -ErrorAction SilentlyContinue');
    lines.push('Set-ItemProperty -Path "HKLM:\\SYSTEM\\CurrentControlSet\\Control\\Print" -Name "RpcAuthnLevelPrivacyEnabled" -Value 0 -Type DWord -ErrorAction SilentlyContinue');
    lines.push('Set-ItemProperty -Path "HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\DriverSearching" -Name "SearchOrderConfig" -Value 1 -Type DWord -ErrorAction SilentlyContinue');
    lines.push('Write-Ok "Усі системні дозволи для встановлення мережевих принтерів і драйверів налаштовано."');
    lines.push('');
  }

  if (network.options.flushDns) {
    lines.push('Write-Step "Очищення кешу DNS..."');
    lines.push('ipconfig /flushdns | Out-Null');
    lines.push('Write-Ok "Кеш DNS очищено."');
    lines.push('');
  }

  if (network.options.resetWinsock) {
    lines.push('Write-Step "Скидання стеку Winsock (потрібне перезавантаження після завершення)..."');
    lines.push('netsh winsock reset | Out-Null');
    lines.push('Write-Warn "Виконано скидання Winsock. Перезавантажте ПК після завершення."');
    lines.push('');
  }

  if (network.options.enableWifi && network.options.wifiSsid.trim()) {
    const ssidPs = psEscape(network.options.wifiSsid.trim());
    const ssidXml = xmlEscape(network.options.wifiSsid.trim());
    const auth = network.options.wifiSecurity === 'WPA3' ? 'WPA3SAE' : network.options.wifiSecurity === 'OPEN' ? 'open' : 'WPA2PSK';
    const encryption = network.options.wifiSecurity === 'OPEN' ? 'none' : 'AES';
    const keyXml = network.options.wifiPassword
      ? xmlEscape(network.options.wifiPassword)
      : 'ВВЕДІТЬ_ПАРОЛЬ_WIFI';
    lines.push('# Wi-Fi підключення');
    lines.push(`Write-Step 'Створення профілю Wi-Fi для мережі ${ssidPs}...'`);
    lines.push(`$WifiXml = @'`);
    lines.push(`<?xml version="1.0"?>`);
    lines.push(`<WLANProfile xmlns="http://www.microsoft.com/networking/WLAN/profile/v1">`);
    lines.push(`  <name>${ssidXml}</name>`);
    lines.push(`  <SSIDConfig><SSID><name>${ssidXml}</name></SSID></SSIDConfig>`);
    lines.push(`  <connectionType>ESS</connectionType>`);
    lines.push(`  <connectionMode>auto</connectionMode>`);
    lines.push(`  <MSM><security><authEncryption><authentication>${auth}</authentication><encryption>${encryption}</encryption><useOneX>false</useOneX></authEncryption>`);
    if (network.options.wifiSecurity !== 'OPEN') {
      lines.push(`  <sharedKey><keyType>passPhrase</keyType><protected>false</protected><keyMaterial>${keyXml}</keyMaterial></sharedKey>`);
    }
    lines.push(`  </security></MSM></WLANProfile>`);
    lines.push(`'@`);
    lines.push('$WifiPath = Join-Path $env:TEMP "wifi_profile.xml"');
    lines.push('$WifiXml | Set-Content -Path $WifiPath -Encoding UTF8');
    lines.push('netsh wlan add profile filename="$WifiPath" user=all | Out-Null');
    lines.push(`$WifiName = '${ssidPs}'`);
    lines.push('netsh wlan connect name="$WifiName" | Out-Null');
    lines.push('Remove-Item -Path $WifiPath -Force -ErrorAction SilentlyContinue');
    lines.push(`Write-Ok 'Профіль Wi-Fi ${ssidPs} додано.'`);
    lines.push('');
  }

  // Hosts entries
  const validHosts = network.hosts.filter((h) => isValidIPv4(h.ip) && h.hostname.trim());
  if (validHosts.length > 0) {
    lines.push('# Додавання записів до файлу hosts');
    lines.push('$HostsPath = "$env:SystemRoot\\System32\\drivers\\etc\\hosts"');
    lines.push('$HostsContent = Get-Content -Path $HostsPath -Raw -ErrorAction SilentlyContinue');
    validHosts.forEach((h) => {
      const safeHost = stripCtrl(h.hostname).replace(/[^a-zA-Z0-9._-]/g, '');
      if (!safeHost) return;
      const entry = `${h.ip.trim()} ${safeHost}`;
      const comment = h.comment.trim() ? ` # ${psEscape(h.comment.trim())}` : '';
      lines.push(`if ($HostsContent -notmatch [regex]::Escape('${psEscape(safeHost)}')) {`);
      lines.push(`  Add-Content -Path $HostsPath -Value ("\`r\`n" + '${psEscape(entry)}${comment}') -Encoding ASCII`);
      lines.push(`  Write-Ok 'Додано до hosts: ${psEscape(entry)}'`);
      lines.push('}');
    });
    lines.push('');
  }

  // Printers
  if (activePrinters.length > 0) {
    if (network.options.restartSpooler) {
      lines.push('# 5. Перезапуск служби диспетчера друку (Print Spooler)');
      lines.push('Write-Step "Перезапуск служби Spooler..."');
      lines.push('Restart-Service -Name Spooler -Force -ErrorAction SilentlyContinue');
      lines.push('Start-Sleep -Seconds 2');
      lines.push('');
    }

    lines.push('# 6. Підключення мережевих принтерів');
    activePrinters.forEach((printer, idx) => {
      const pName = psEscape(printer.name);
      const pHost = psEscape(printer.host.trim());
      const pDriver = psEscape(printer.driver.trim() || 'Microsoft IPP Class Driver');
      const pLocation = psEscape(printer.location.trim());
      const pPort = printer.port || 9100;
      const portName = `IP_${pHost}_${pPort}`;

      lines.push(`# Принтер ${idx + 1}: ${stripCtrl(printer.name)}`);
      lines.push(`Write-Step 'Налаштування принтера: ${pName} (${pHost}:${pPort})...'`);

      if (printer.protocol === 'smb') {
        const sharePath = pHost.startsWith('\\\\')
          ? pHost
          : `\\\\${pHost}\\${psEscape(printer.queueName.trim() || 'Printer')}`;
        lines.push(`try {`);
        lines.push(`  Add-Printer -ConnectionName '${sharePath}' -ErrorAction Stop`);
        lines.push(`  Write-Ok 'Підключено спільний принтер: ${sharePath}'`);
        if (printer.isDefault) {
          lines.push(`  (New-Object -ComObject WScript.Network).SetDefaultPrinter('${sharePath}')`);
          lines.push(`  Write-Ok 'Встановлено за замовчуванням: ${sharePath}'`);
        }
        lines.push(`} catch {`);
        lines.push(`  Write-Err ('Не вдалося підключити ${sharePath}: ' + $_.Exception.Message)`);
        lines.push(`}`);
      } else {
        if (printer.checkReachability) {
          lines.push(`$Reachable = Test-NetConnection -ComputerName '${pHost}' -Port ${pPort} -InformationLevel Quiet -WarningAction SilentlyContinue`);
          lines.push(`if (-not $Reachable) { Write-Warn 'Порт ${pPort} на ${pHost} зараз недоступний, але принтер все одно буде додано.' }`);
        }

        lines.push(`if (-not (Get-PrinterPort -Name '${portName}' -ErrorAction SilentlyContinue)) {`);
        if (printer.protocol === 'lpr') {
          const queue = psEscape(printer.queueName.trim() || 'lp');
          lines.push(
            `  Add-PrinterPort -Name '${portName}' -PrinterHostAddress '${pHost}' -LprQueueName '${queue}' -LprByteCounting`
          );
        } else {
          lines.push(
            `  Add-PrinterPort -Name '${portName}' -PrinterHostAddress '${pHost}' -PortNumber ${pPort}`
          );
        }
        lines.push(`  Write-Ok 'Створено порт ${portName}'`);
        lines.push('}');

        lines.push(`$DriverExists = Get-PrinterDriver -Name '${pDriver}' -ErrorAction SilentlyContinue`);
        lines.push(`if (-not $DriverExists) {`);
        if (printer.autoDriverWindowsUpdate !== false) {
          const driverToken = (printer.driver.split(' ')[0] || 'Printer').replace(/[^a-zA-Z0-9_-]/g, '') || 'Printer';
          lines.push(`  Write-Step 'Пошук драйвера ${pDriver} у Windows Update...'`);
          lines.push(`  try {`);
          lines.push(`    Set-ItemProperty -Path "HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\DriverSearching" -Name "SearchOrderConfig" -Value 1 -ErrorAction SilentlyContinue`);
          lines.push(`    $WuSession = New-Object -ComObject Microsoft.Update.Session`);
          lines.push(`    $WuSearch = $WuSession.CreateUpdateSearcher().Search("IsInstalled=0 and Type='Driver'")`);
          lines.push(`    $WuMatch = $WuSearch.Updates | Where-Object { $_.Title -match '${driverToken}|Printer|PCL' } | Select-Object -First 1`);
          lines.push(`    if ($WuMatch) {`);
          lines.push(`      Write-Ok ("Завантаження драйвера з Windows Update: " + $WuMatch.Title)`);
          lines.push(`      $WuColl = New-Object -ComObject Microsoft.Update.UpdateColl; [void]$WuColl.Add($WuMatch)`);
          lines.push(`      $WuDl = $WuSession.CreateUpdateDownloader(); $WuDl.Updates = $WuColl; $WuDl.Download() | Out-Null`);
          lines.push(`      $WuIns = $WuSession.CreateUpdateInstaller(); $WuIns.Updates = $WuColl; $WuIns.Install() | Out-Null`);
          lines.push(`    }`);
          lines.push(`  } catch { Write-Warn ("Не вдалося отримати драйвер із Windows Update: " + $_.Exception.Message) }`);
        }
        lines.push(`  Add-PrinterDriver -Name '${pDriver}' -ErrorAction SilentlyContinue`);
        lines.push('}');
        lines.push(`$SelectedDriver = if (Get-PrinterDriver -Name '${pDriver}' -ErrorAction SilentlyContinue) { '${pDriver}' } else { 'Microsoft IPP Class Driver' }`);

        lines.push(`if (Get-Printer -Name '${pName}' -ErrorAction SilentlyContinue) {`);
        lines.push(`  Set-Printer -Name '${pName}' -PortName '${portName}' -DriverName $SelectedDriver${pLocation ? ` -Location '${pLocation}'` : ''}`);
        lines.push(`  Write-Ok 'Оновлено принтер: ${pName}'`);
        lines.push('} else {');
        lines.push(`  try {`);
        lines.push(`    Add-Printer -Name '${pName}' -PortName '${portName}' -DriverName $SelectedDriver${pLocation ? ` -Location '${pLocation}'` : ''} -ErrorAction Stop`);
        lines.push(`    Write-Ok 'Підключено принтер: ${pName}'`);
        lines.push(`  } catch {`);
        lines.push(`    Write-Err ('Помилка додавання ${pName}: ' + $_.Exception.Message)`);
        lines.push(`    Write-Warn 'Встановіть драйвер ${pDriver} вручну та повторіть запуск.'`);
        lines.push('  }');
        lines.push('}');

        if (printer.isDefault) {
          lines.push(`(New-Object -ComObject WScript.Network).SetDefaultPrinter('${pName}')`);
          lines.push(`Write-Ok 'Принтер за замовчуванням: ${pName}'`);
        }

        if (printer.testPage) {
          lines.push(`try {`);
          lines.push(`  Get-CimInstance -ClassName Win32_Printer | Where-Object { $_.Name -eq '${pName}' } | Invoke-CimMethod -MethodName PrintTestPage | Out-Null`);
          lines.push(`  Write-Ok 'Відправлено тестову сторінку на ${pName}'`);
          lines.push(`} catch { Write-Warn 'Не вдалося надрукувати тестову сторінку на ${pName}' }`);
        }
      }
      lines.push('');
    });
  }

  // Verification
  if (network.options.verifyConnectivity) {
    lines.push('# 7. Перевірка з’єднання');
    if (network.ipMode === 'static' && isValidIPv4(network.gateway)) {
      lines.push(`Write-Step "Перевірка шлюзу ${network.gateway.trim()}..."`);
      lines.push(`if (Test-Connection -ComputerName '${network.gateway.trim()}' -Count 2 -Quiet) { Write-Ok "Шлюз доступний." } else { Write-Warn "Шлюз не відповідає на ping." }`);
    }
    if (isValidIPv4(network.dnsPrimary)) {
      lines.push(`Write-Step "Перевірка DNS ${network.dnsPrimary.trim()}..."`);
      lines.push(`if (Test-Connection -ComputerName '${network.dnsPrimary.trim()}' -Count 2 -Quiet) { Write-Ok "DNS-сервер доступний." } else { Write-Warn "DNS-сервер не відповідає." }`);
    }
    lines.push('');
  }

  lines.push('Write-Host ""');
  lines.push('Write-Ok "Усі операції налаштування завершено."');
  lines.push('Read-Host "Натисніть Enter для закриття вікна"');

  return lines.join('\n');
}

export function generateWindowsBatch(
  network: NetworkConfig,
  printers: NetworkPrinter[],
  mode: 'apply' | 'rollback'
): string {
  const activePrinters = printers.filter((p) => p.enabled);
  const adapter = batEscape(network.adapterName.trim() || 'Ethernet');
  const lines: string[] = [];

  lines.push('@echo off');
  lines.push('chcp 65001 >nul');
  lines.push(
    mode === 'apply'
      ? `title ${APP_NAME} v${APP_VERSION} — Автоналаштування мережі та принтерів`
      : `title ${APP_NAME} v${APP_VERSION} — Відкат мережі (DHCP)`
  );
  lines.push(`:: ${APP_AUTHOR}`);
  lines.push('');
  lines.push(':: Автоматичний запит прав Адміністратора (UAC)');
  lines.push('net session >nul 2>&1');
  lines.push('if %errorlevel% neq 0 (');
  lines.push('  echo [*] Запит прав Адміністратора...');
  lines.push('  powershell -Command "Start-Process \'%~f0\' -Verb RunAs"');
  lines.push('  exit /b');
  lines.push(')');
  lines.push('');
  lines.push(`set "ADAPTER=${adapter}"`);
  lines.push('');

  if (mode === 'rollback') {
    lines.push('echo [*] Повернення мережі у режим DHCP...');
    lines.push('netsh interface ipv4 set address name="%ADAPTER%" source=dhcp');
    lines.push('netsh interface ipv4 set dnsservers name="%ADAPTER%" source=dhcp');
    lines.push('ipconfig /renew >nul');
    lines.push('ipconfig /flushdns >nul');
    if (activePrinters.length > 0) {
      lines.push('echo [*] Видалення принтерів...');
      activePrinters.forEach((p) => {
        lines.push(`rundll32 printui.dll,PrintUIEntry /dl /n "${batEscape(p.name)}" /q`);
      });
    }
    lines.push('echo [+] Відкат завершено.');
    lines.push('pause');
    return lines.join('\n');
  }

  if (network.ipMode === 'dhcp') {
    lines.push('echo [*] Увімкнення автоматичного IP (DHCP)...');
    lines.push('netsh interface ipv4 set address name="%ADAPTER%" source=dhcp');
  } else {
    lines.push(`echo [*] Встановлення статичної IP ${network.ipAddress}/${network.subnetMask}...`);
    const gwPart = isValidIPv4(network.gateway) ? ` ${network.gateway.trim()}` : '';
    lines.push(
      `netsh interface ipv4 set address name="%ADAPTER%" static ${network.ipAddress.trim()} ${network.subnetMask.trim()}${gwPart}`
    );
  }

  if (isValidIPv4(network.dnsPrimary)) {
    lines.push(`echo [*] Налаштування DNS...`);
    lines.push(`netsh interface ipv4 set dnsservers name="%ADAPTER%" static ${network.dnsPrimary.trim()} primary`);
    if (isValidIPv4(network.dnsSecondary)) {
      lines.push(`netsh interface ipv4 add dnsservers name="%ADAPTER%" ${network.dnsSecondary.trim()} index=2`);
    }
  } else if (network.ipMode === 'dhcp') {
    lines.push('netsh interface ipv4 set dnsservers name="%ADAPTER%" source=dhcp');
  }

  if (network.options.autoDetectNetwork !== false) {
    lines.push(':: Автовиявлення активного мережевого адаптера');
    lines.push('for /f "delims=" %%A in (\'powershell -NoProfile -Command "$r = Get-NetRoute -DestinationPrefix 0.0.0.0/0 -AddressFamily IPv4 -ErrorAction SilentlyContinue | Sort-Object RouteMetric,InterfaceMetric | Select-Object -First 1; if ($r) { (Get-NetAdapter -InterfaceIndex $r.InterfaceIndex).Name }"\') do set "ADAPTER=%%A"');
    lines.push('echo [*] Виявлено активний адаптер: %ADAPTER%');
  }

  if (network.options.enableDiscoveryFirewall || network.options.configurePrinterPermissions !== false) {
    lines.push('echo [*] Налаштування всіх дозволів для мережевих принтерів...');
    lines.push('powershell -NoProfile -Command "Get-NetConnectionProfile | Set-NetConnectionProfile -NetworkCategory Private -ErrorAction SilentlyContinue" >nul 2>&1');
    lines.push('netsh advfirewall firewall set rule group="File and Printer Sharing" new enable=Yes >nul 2>&1');
    lines.push('netsh advfirewall firewall set rule group="Network Discovery" new enable=Yes >nul 2>&1');
    lines.push('netsh advfirewall firewall add rule name="NetworkMaster Printer TCP" dir=out action=allow protocol=TCP remoteport=9100,631,515,445 >nul 2>&1');
    lines.push('netsh advfirewall firewall add rule name="NetworkMaster Printer UDP" dir=out action=allow protocol=UDP remoteport=3702,5353 >nul 2>&1');
    lines.push('for %%S in (Spooler FDResPub fdPHost SSDPSRV upnphost LanmanWorkstation LanmanServer) do (sc config %%S start= auto >nul 2>&1 & net start %%S >nul 2>&1)');
    lines.push('reg add "HKLM\\SOFTWARE\\Policies\\Microsoft\\Windows NT\\Printers\\PointAndPrint" /v RestrictDriverInstallationToAdministrators /t REG_DWORD /d 0 /f >nul 2>&1');
    lines.push('reg add "HKLM\\SOFTWARE\\Policies\\Microsoft\\Windows NT\\Printers\\PointAndPrint" /v NoWarningNoElevationOnInstall /t REG_DWORD /d 1 /f >nul 2>&1');
    lines.push('reg add "HKLM\\SYSTEM\\CurrentControlSet\\Control\\Print" /v RpcAuthnLevelPrivacyEnabled /t REG_DWORD /d 0 /f >nul 2>&1');
    lines.push('reg add "HKLM\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\DriverSearching" /v SearchOrderConfig /t REG_DWORD /d 1 /f >nul 2>&1');
  }

  if (network.options.flushDns) {
    lines.push('echo [*] Очищення кешу DNS...');
    lines.push('ipconfig /flushdns >nul');
  }

  if (activePrinters.length > 0) {
    lines.push('echo [*] Підключення принтерів через PowerShell...');
    activePrinters.forEach((p) => {
      const pName = psInlineSafe(p.name);
      const pHost = psInlineSafe(p.host.trim());
      const pDriver = psInlineSafe(p.driver.trim() || 'Microsoft IPP Class Driver');
      const pPort = Number.isFinite(p.port) && p.port >= 1 && p.port <= 65535 ? p.port : 9100;
      const portName = `IP_${pHost}_${pPort}`;
      if (p.protocol === 'smb') {
        const sharePath = pHost.startsWith('\\\\')
          ? batEscape(pHost)
          : batEscape(`\\\\${pHost}\\${psInlineSafe(p.queueName.trim() || 'Printer')}`);
        lines.push(`rundll32 printui.dll,PrintUIEntry /in /n "${sharePath}"`);
      } else {
        lines.push(
          `powershell -NoProfile -ExecutionPolicy Bypass -Command "if (-not (Get-PrinterPort -Name '${pName ? portName : 'IP_Printer'}' -ErrorAction SilentlyContinue)) { Add-PrinterPort -Name '${portName}' -PrinterHostAddress '${pHost}' -PortNumber ${pPort} }; Add-PrinterDriver -Name '${pDriver}' -ErrorAction SilentlyContinue; Add-Printer -Name '${pName}' -PortName '${portName}' -DriverName '${pDriver}' -ErrorAction SilentlyContinue"`
        );
      }
      if (p.isDefault) {
        lines.push(`rundll32 printui.dll,PrintUIEntry /y /n "${batEscape(p.name)}"`);
      }
    });
  }

  if (network.options.verifyConnectivity && isValidIPv4(network.gateway)) {
    lines.push(`echo [*] Перевірка зв'язку зі шлюзом ${network.gateway.trim()}...`);
    lines.push(`ping -n 2 ${network.gateway.trim()}`);
  }

  lines.push('echo.');
  lines.push('echo [+] Налаштування успішно завершено.');
  lines.push('pause');

  return lines.join('\n');
}

export function generateLinuxBash(
  network: NetworkConfig,
  printers: NetworkPrinter[],
  mode: 'apply' | 'rollback'
): string {
  const activePrinters = printers.filter((p) => p.enabled);
  const iface = shEscape(network.adapterName.trim() || 'eth0');
  const lines: string[] = [];

  lines.push('#!/usr/bin/env bash');
  lines.push('#');
  lines.push(
    mode === 'apply'
      ? `# ${APP_NAME} v${APP_VERSION} — Автоналаштування локальної мережі та принтерів (Linux / nmcli + CUPS)`
      : `# ${APP_NAME} v${APP_VERSION} — Відкат мережі (DHCP) та видалення принтерів (Linux)`
  );
  lines.push(`# ${APP_AUTHOR}`);
  lines.push(`# Згенеровано: ${new Date().toLocaleString('uk-UA')}`);
  lines.push('# Запуск: chmod +x setup_network.sh && sudo ./setup_network.sh');
  lines.push('#');
  lines.push('set -euo pipefail');
  lines.push('');
  lines.push('if [[ "$EUID" -ne 0 ]]; then');
  lines.push('  echo "[-] Запустіть скрипт від імені root: sudo $0"');
  lines.push('  exit 1');
  lines.push('fi');
  lines.push('');
  lines.push(`IFACE='${iface}'`);
  if (network.options.autoDetectNetwork !== false) {
    lines.push('AUTO_IFACE="$(ip route show default 2>/dev/null | awk \'/default/ {print $5; exit}\' || true)"');
    lines.push('if [[ -n "$AUTO_IFACE" ]]; then IFACE="$AUTO_IFACE"; fi');
  }
  lines.push(`CON_NAME="$(nmcli -t -f NAME,DEVICE con show --active | awk -F: -v d="$IFACE" '$2==d {print $1; exit}')"`);
  lines.push('if [[ -z "$CON_NAME" ]]; then');
  lines.push('  CON_NAME="$IFACE"');
  lines.push('fi');
  lines.push('echo "[*] Використовується підключення NetworkManager: $CON_NAME ($IFACE)"');
  lines.push('');

  if (mode === 'rollback') {
    lines.push('echo "[*] Повернення $CON_NAME у режим DHCP..."');
    lines.push('nmcli con mod "$CON_NAME" ipv4.method auto ipv4.addresses "" ipv4.gateway "" ipv4.dns "" ipv4.ignore-auto-dns no');
    lines.push('nmcli con up "$CON_NAME"');
    if (activePrinters.length > 0) {
      lines.push('echo "[*] Видалення принтерів з CUPS..."');
      activePrinters.forEach((p) => {
        lines.push(`lpadmin -x '${shEscape(sanitizeId(p.name))}' 2>/dev/null || true`);
      });
    }
    lines.push('echo "[+] Відкат завершено."');
    return lines.join('\n');
  }

  if (network.ipMode === 'dhcp') {
    lines.push('echo "[*] Увімкнення DHCP..."');
    lines.push('nmcli con mod "$CON_NAME" ipv4.method auto ipv4.addresses "" ipv4.gateway ""');
    const dnsServers = [network.dnsPrimary.trim(), network.dnsSecondary.trim()].filter(isValidIPv4);
    if (dnsServers.length > 0) {
      lines.push(`nmcli con mod "$CON_NAME" ipv4.dns '${dnsServers.join(' ')}' ipv4.ignore-auto-dns yes`);
    } else {
      lines.push('nmcli con mod "$CON_NAME" ipv4.dns "" ipv4.ignore-auto-dns no');
    }
  } else {
    const cidr = isValidSubnetMask(network.subnetMask) ? maskToCidr(network.subnetMask) : 24;
    const ipCidr = `${network.ipAddress.trim()}/${cidr}`;
    const gw = isValidIPv4(network.gateway) ? network.gateway.trim() : '';
    const dnsServers = [network.dnsPrimary.trim(), network.dnsSecondary.trim()].filter(isValidIPv4);
    lines.push(`echo "[*] Налаштування статичної IP ${ipCidr}..."`);
    lines.push(
      `nmcli con mod "$CON_NAME" ipv4.method manual ipv4.addresses '${ipCidr}'${gw ? ` ipv4.gateway '${gw}'` : ''}${dnsServers.length > 0 ? ` ipv4.dns '${dnsServers.join(' ')}' ipv4.ignore-auto-dns yes` : ''}`
    );
  }
  lines.push('nmcli con up "$CON_NAME"');
  lines.push('echo "[+] Мережевий профіль застосовано."');
  lines.push('');

  if (network.options.flushDns) {
    lines.push('echo "[*] Очищення кешу DNS..."');
    lines.push('command -v resolvectl >/dev/null 2>&1 && resolvectl flush-caches || true');
    lines.push('');
  }

  const validHosts = network.hosts.filter((h) => isValidIPv4(h.ip) && h.hostname.trim());
  if (validHosts.length > 0) {
    lines.push('echo "[*] Оновлення /etc/hosts..."');
    validHosts.forEach((h) => {
      const line = `${h.ip.trim()} ${h.hostname.trim()}`;
      lines.push(`grep -qF '${shEscape(h.hostname.trim())}' /etc/hosts || echo '${shEscape(line)}' >> /etc/hosts`);
    });
    lines.push('');
  }

  if (activePrinters.length > 0) {
    lines.push('# Підключення мережевих принтерів через CUPS');
    lines.push('if ! command -v lpadmin >/dev/null 2>&1; then');
    lines.push('  echo "[-] Утиліта lpadmin не знайдена. Встановіть пакет cups (sudo apt install cups)."');
    lines.push('  exit 1');
    lines.push('fi');
    lines.push('systemctl enable --now cups 2>/dev/null || true');
    lines.push('systemctl enable --now avahi-daemon 2>/dev/null || true');
    if (network.options.configurePrinterPermissions !== false) {
      lines.push('if command -v ufw >/dev/null 2>&1 && ufw status | grep -q "Status: active"; then');
      lines.push('  ufw allow 631/tcp >/dev/null 2>&1 || true');
      lines.push('  ufw allow 9100/tcp >/dev/null 2>&1 || true');
      lines.push('  ufw allow 5353/udp >/dev/null 2>&1 || true');
      lines.push('fi');
      lines.push('if [[ -n "${SUDO_USER:-}" ]]; then usermod -aG lpadmin "$SUDO_USER" 2>/dev/null || true; fi');
    }
    lines.push('');

    activePrinters.forEach((printer) => {
      const queueId = shEscape(sanitizeId(printer.name));
      const uri = shEscape(buildCupsUri(printer));
      const driver = printer.driver.trim() || 'everywhere';
      const desc = shEscape(printer.name);
      const loc = shEscape(printer.location.trim());

      lines.push(`echo '[*] Додавання принтера: ${desc} (${uri})...'`);
      if (printer.checkReachability && isValidIPv4(printer.host)) {
        lines.push(
          `command -v nc >/dev/null 2>&1 && (nc -z -w 2 '${printer.host.trim()}' ${printer.port || 9100} || echo '[!] Порт ${printer.port || 9100} на ${printer.host.trim()} недоступний') || true`
        );
      }

      const modelFlag =
        driver === 'everywhere' || driver === 'raw' ? `-m '${driver}'` : `-m '${shEscape(driver)}'`;
      lines.push(
        `lpadmin -p '${queueId}' -E -v '${uri}' ${modelFlag} -D '${desc}'${loc ? ` -L '${loc}'` : ''}`
      );
      if (printer.isDefault) {
        lines.push(`lpoptions -d '${queueId}'`);
      }
      if (printer.testPage) {
        lines.push(`echo 'Тестова сторінка — ${APP_NAME} v${APP_VERSION}' | lp -d '${queueId}' || true`);
      }
      lines.push(`echo '[+] Принтер ${desc} готовий.'`);
      lines.push('');
    });
  }

  if (network.options.verifyConnectivity && isValidIPv4(network.gateway)) {
    lines.push(`echo "[*] Перевірка зв'язку зі шлюзом ${network.gateway.trim()}..."`);
    lines.push(`ping -c 2 -W 2 '${network.gateway.trim()}' || echo "[!] Шлюз не відповідає."`);
  }

  lines.push('echo "[+] Усі операції завершено."');
  return lines.join('\n');
}

export function generateMacOsBash(
  network: NetworkConfig,
  printers: NetworkPrinter[],
  mode: 'apply' | 'rollback'
): string {
  const activePrinters = printers.filter((p) => p.enabled);
  const service = shEscape(network.adapterName.trim() || 'Ethernet');
  const lines: string[] = [];

  lines.push('#!/usr/bin/env bash');
  lines.push('#');
  lines.push(
    mode === 'apply'
      ? `# ${APP_NAME} v${APP_VERSION} — Автоналаштування локальної мережі та принтерів (macOS)`
      : `# ${APP_NAME} v${APP_VERSION} — Відкат мережі (DHCP) та видалення принтерів (macOS)`
  );
  lines.push(`# ${APP_AUTHOR}`);
  lines.push(`# Згенеровано: ${new Date().toLocaleString('uk-UA')}`);
  lines.push('# Запуск: chmod +x setup_macos.sh && sudo ./setup_macos.sh');
  lines.push('#');
  lines.push('set -euo pipefail');
  lines.push('');
  lines.push('if [[ "$EUID" -ne 0 ]]; then');
  lines.push('  echo "[-] Запустіть скрипт через sudo: sudo $0"');
  lines.push('  exit 1');
  lines.push('fi');
  lines.push('');
  lines.push(`SERVICE='${service}'`);
  lines.push('');

  if (mode === 'rollback') {
    lines.push('echo "[*] Повернення сервісу $SERVICE у режим DHCP..."');
    lines.push('networksetup -setdhcp "$SERVICE"');
    lines.push('networksetup -setdnsservers "$SERVICE" Empty');
    lines.push('dscacheutil -flushcache && killall -HUP mDNSResponder || true');
    activePrinters.forEach((p) => {
      lines.push(`lpadmin -x '${shEscape(sanitizeId(p.name))}' 2>/dev/null || true`);
    });
    lines.push('echo "[+] Відкат завершено."');
    return lines.join('\n');
  }

  if (network.ipMode === 'dhcp') {
    lines.push('echo "[*] Увімкнення DHCP для $SERVICE..."');
    lines.push('networksetup -setdhcp "$SERVICE"');
  } else {
    const gw = isValidIPv4(network.gateway) ? network.gateway.trim() : '';
    lines.push(`echo "[*] Встановлення статичної IP ${network.ipAddress.trim()}..."`);
    lines.push(
      `networksetup -setmanual "$SERVICE" '${network.ipAddress.trim()}' '${network.subnetMask.trim()}'${gw ? ` '${gw}'` : ''}`
    );
  }

  const dnsServers = [network.dnsPrimary.trim(), network.dnsSecondary.trim()].filter(isValidIPv4);
  if (dnsServers.length > 0) {
    lines.push(`networksetup -setdnsservers "$SERVICE" ${dnsServers.map((d) => `'${d}'`).join(' ')}`);
  } else if (network.ipMode === 'dhcp') {
    lines.push('networksetup -setdnsservers "$SERVICE" Empty');
  }

  if (network.options.flushDns) {
    lines.push('dscacheutil -flushcache && killall -HUP mDNSResponder || true');
  }
  lines.push('');

  if (activePrinters.length > 0) {
    lines.push('# Підключення принтерів через CUPS (lpadmin)');
    activePrinters.forEach((printer) => {
      const queueId = shEscape(sanitizeId(printer.name));
      const uri = shEscape(buildCupsUri(printer));
      const desc = shEscape(printer.name);
      const loc = shEscape(printer.location.trim());
      const modelFlag =
        printer.driver === 'everywhere' || printer.driver === 'raw'
          ? `-m '${printer.driver}'`
          : `-P '${shEscape(printer.driver)}'`;
      lines.push(`echo '[*] Підключення принтера: ${desc}...'`);
      lines.push(
        `lpadmin -p '${queueId}' -E -v '${uri}' ${modelFlag} -D '${desc}'${loc ? ` -L '${loc}'` : ''}`
      );
      if (printer.isDefault) {
        lines.push(`lpoptions -d '${queueId}'`);
      }
      if (printer.testPage) {
        lines.push(`echo 'Тестова сторінка — ${APP_NAME} v${APP_VERSION}' | lp -d '${queueId}' || true`);
      }
    });
    lines.push('');
  }

  if (network.options.verifyConnectivity && isValidIPv4(network.gateway)) {
    lines.push(`ping -c 2 '${network.gateway.trim()}' || echo "[!] Шлюз не відповідає."`);
  }

  lines.push('echo "[+] Усі операції завершено."');
  return lines.join('\n');
}

export function generateScript(
  os: TargetOS,
  format: ScriptFormat,
  network: NetworkConfig,
  printers: NetworkPrinter[],
  mode: 'apply' | 'rollback'
): { content: string; filename: string; languageLabel: string } {
  const suffix = mode === 'rollback' ? '_rollback' : '';
  if (os === 'windows') {
    if (format === 'bat') {
      return {
        content: generateWindowsBatch(network, printers, mode),
        filename: `setup_network${suffix}.bat`,
        languageLabel: 'Windows Batch (.bat)',
      };
    }
    return {
      content: generateWindowsPowerShell(network, printers, mode),
      filename: `setup_network${suffix}.ps1`,
      languageLabel: 'PowerShell (.ps1)',
    };
  }
  if (os === 'linux') {
    return {
      content: generateLinuxBash(network, printers, mode),
      filename: `setup_network_linux${suffix}.sh`,
      languageLabel: 'Linux Bash (.sh)',
    };
  }
  return {
    content: generateMacOsBash(network, printers, mode),
    filename: `setup_network_macos${suffix}.sh`,
    languageLabel: 'macOS Bash (.sh)',
  };
}

export function getQuickCommands(os: TargetOS, network: NetworkConfig, firstPrinter?: NetworkPrinter) {
  const pHost = firstPrinter?.host || '192.168.10.201';
  const pPort = firstPrinter?.port || 9100;
  const gw = network.gateway || '192.168.10.1';

  if (os === 'windows') {
    return [
      { title: 'Показати всі мережеві параметри', cmd: 'ipconfig /all' },
      { title: 'Очистити кеш DNS', cmd: 'ipconfig /flushdns' },
      { title: 'Перевірити доступність порту принтера', cmd: `Test-NetConnection -ComputerName ${pHost} -Port ${pPort}` },
      { title: 'Список встановлених принтерів', cmd: 'Get-Printer | Format-Table Name, PortName, DriverName' },
      { title: 'Перевірити зв’язок зі шлюзом', cmd: `ping -n 4 ${gw}` },
      { title: 'Перезапустити службу друку', cmd: 'Restart-Service -Name Spooler -Force' },
    ];
  }
  if (os === 'linux') {
    return [
      { title: 'Показати IP-адреси та інтерфейси', cmd: 'ip addr show' },
      { title: 'Список підключень NetworkManager', cmd: 'nmcli connection show' },
      { title: 'Перевірити порт принтера', cmd: `nc -zv ${pHost} ${pPort}` },
      { title: 'Стан черги друку CUPS', cmd: 'lpstat -t' },
      { title: 'Перевірити зв’язок зі шлюзом', cmd: `ping -c 4 ${gw}` },
      { title: 'Перезапустити службу CUPS', cmd: 'sudo systemctl restart cups' },
    ];
  }
  return [
    { title: 'Список мережевих інтерфейсів', cmd: 'networksetup -listallnetworkservices' },
    { title: 'Показати поточну IP-адресу', cmd: `networksetup -getinfo "${network.adapterName || 'Ethernet'}"` },
    { title: 'Очистити кеш DNS', cmd: 'sudo dscacheutil -flushcache && sudo killall -HUP mDNSResponder' },
    { title: 'Перевірити порт принтера', cmd: `nc -zv ${pHost} ${pPort}` },
    { title: 'Список принтерів CUPS', cmd: 'lpstat -p -d' },
    { title: 'Перевірити зв’язок зі шлюзом', cmd: `ping -c 4 ${gw}` },
  ];
}
