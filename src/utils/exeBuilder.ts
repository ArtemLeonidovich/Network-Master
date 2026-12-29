import { APP_AUTHOR, APP_NAME, APP_VERSION } from '../constants';
import { NetworkConfig, NetworkPrinter } from '../types';
import { buildDesktopCSharpSource } from './desktopCsTemplate';

/**
 * Generates a self-contained C# WinForms desktop source file matching the web preview
 * (sidebar, all 6 sections, Dark/Light themes, UA/EN flag switcher, OS tabs, GDI+ topology
 * diagram, live subnet calculator, saved profiles, LAN auto-detection, printer discovery,
 * automatic printer permissions, Windows Update driver installation, and background updates).
 */
export function generatePortableExeCSharpSource(
  network: NetworkConfig,
  printers: NetworkPrinter[]
): string {
  return buildDesktopCSharpSource(network, printers);
}

/**
 * Generates a PowerShell script for discovering network printers on the local subnet
 * (TCP 9100/631/515 + WSD) and installing them with drivers fetched from Windows Update.
 */
export function generatePrinterDiscoveryScript(
  subnetPrefix: string,
  ports: number[],
  includeWsd: boolean,
  useWindowsUpdate: boolean,
  autoInstall: boolean
): string {
  const safePrefix = subnetPrefix.replace(/[^0-9.]/g, '').replace(/\.$/, '');
  const portList = ports.length > 0 ? ports.join(', ') : '9100, 631, 515';

  return `#Requires -RunAsAdministrator
<#
  ${APP_NAME} v${APP_VERSION} — Пошук мережевих принтерів та встановлення драйверів із Windows Update
  ${APP_AUTHOR}
  Запуск: powershell -File .\\discover_and_install_printers.ps1
#>

$ErrorActionPreference = "Continue"
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

$SubnetPrefix = "${safePrefix}"
$Ports = @(${portList})
$IncludeWsd = $${includeWsd ? 'true' : 'false'}
$UseWindowsUpdate = $${useWindowsUpdate ? 'true' : 'false'}
$AutoInstall = $${autoInstall ? 'true' : 'false'}

# 1. Автовиявлення активної локальної мережі
$DefaultRoute = Get-NetRoute -DestinationPrefix "0.0.0.0/0" -AddressFamily IPv4 -ErrorAction SilentlyContinue | Sort-Object RouteMetric, InterfaceMetric | Select-Object -First 1
if ($DefaultRoute) {
  $ActiveAdapter = Get-NetAdapter -InterfaceIndex $DefaultRoute.InterfaceIndex -ErrorAction SilentlyContinue
  $ActiveIp = Get-NetIPAddress -InterfaceIndex $DefaultRoute.InterfaceIndex -AddressFamily IPv4 -ErrorAction SilentlyContinue | Where-Object { $_.IPAddress -notlike "169.254.*" } | Select-Object -First 1
  if ($ActiveIp) {
    $Octets = $ActiveIp.IPAddress.Split('.')
    $SubnetPrefix = "$($Octets[0]).$($Octets[1]).$($Octets[2])"
    Write-Host "[+] Автовиявлено мережу: $($ActiveAdapter.Name) ($($ActiveIp.IPAddress)/$($ActiveIp.PrefixLength)) -> сканування $SubnetPrefix.0/24" -ForegroundColor Green
  }
}
if (-not $SubnetPrefix) {
  Write-Host "[-] Не вдалося автоматично визначити підключену IPv4-мережу." -ForegroundColor Red
  Read-Host "Натисніть Enter для виходу"
  exit 1
}

# 2. Автоматичне налаштування всіх дозволів для підключення мережевого принтера
Write-Host "[*] Налаштування дозволів, служб і брандмауера для мережевих принтерів..." -ForegroundColor Cyan
Get-NetConnectionProfile -ErrorAction SilentlyContinue | Set-NetConnectionProfile -NetworkCategory Private -ErrorAction SilentlyContinue
foreach ($svc in @("Spooler", "FDResPub", "fdPHost", "SSDPSRV", "upnphost", "LanmanWorkstation", "LanmanServer")) {
  Set-Service -Name $svc -StartupType Automatic -ErrorAction SilentlyContinue
  Start-Service -Name $svc -ErrorAction SilentlyContinue
}
Enable-NetFirewallRule -DisplayGroup "File and Printer Sharing" -ErrorAction SilentlyContinue
Enable-NetFirewallRule -DisplayGroup "Network Discovery" -ErrorAction SilentlyContinue
Enable-NetFirewallRule -DisplayGroup "Спільний доступ до файлів і принтерів" -ErrorAction SilentlyContinue
Enable-NetFirewallRule -DisplayGroup "Мережеве виявлення" -ErrorAction SilentlyContinue
if (-not (Get-NetFirewallRule -DisplayName "NetworkMaster Printer TCP" -ErrorAction SilentlyContinue)) {
  New-NetFirewallRule -DisplayName "NetworkMaster Printer TCP" -Direction Outbound -Action Allow -Protocol TCP -RemotePort 9100,631,515,445 -Profile Any -ErrorAction SilentlyContinue | Out-Null
}
if (-not (Get-NetFirewallRule -DisplayName "NetworkMaster Printer Discovery UDP" -ErrorAction SilentlyContinue)) {
  New-NetFirewallRule -DisplayName "NetworkMaster Printer Discovery UDP" -Direction Outbound -Action Allow -Protocol UDP -RemotePort 3702,5353 -Profile Any -ErrorAction SilentlyContinue | Out-Null
}
$PnPPath = "HKLM:\\SOFTWARE\\Policies\\Microsoft\\Windows NT\\Printers\\PointAndPrint"
if (-not (Test-Path $PnPPath)) { New-Item -Path $PnPPath -Force | Out-Null }
Set-ItemProperty -Path $PnPPath -Name "RestrictDriverInstallationToAdministrators" -Value 0 -Type DWord -ErrorAction SilentlyContinue
Set-ItemProperty -Path $PnPPath -Name "NoWarningNoElevationOnInstall" -Value 1 -Type DWord -ErrorAction SilentlyContinue
Set-ItemProperty -Path $PnPPath -Name "UpdatePromptSettings" -Value 2 -Type DWord -ErrorAction SilentlyContinue
Set-ItemProperty -Path "HKLM:\\SYSTEM\\CurrentControlSet\\Control\\Print" -Name "RpcAuthnLevelPrivacyEnabled" -Value 0 -Type DWord -ErrorAction SilentlyContinue
Set-ItemProperty -Path "HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\DriverSearching" -Name "SearchOrderConfig" -Value 1 -Type DWord -ErrorAction SilentlyContinue
Write-Host "[+] Дозволи налаштовано." -ForegroundColor Green

function Install-DriverFromWindowsUpdate {
  param([string]$PrinterName)
  Write-Host "  [*] Пошук драйвера у Windows Update для '$PrinterName'..." -ForegroundColor Cyan
  try {
    Set-ItemProperty -Path "HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\DriverSearching" -Name "SearchOrderConfig" -Value 1 -ErrorAction SilentlyContinue
    $Session = New-Object -ComObject Microsoft.Update.Session
    $Searcher = $Session.CreateUpdateSearcher()
    $Result = $Searcher.Search("IsInstalled=0 and Type='Driver'")
    $Keyword = ($PrinterName -split '[-_\\s]+')[0]
    $Match = $Result.Updates | Where-Object {
      $_.Title -match "Printer|PCL|LaserJet|HP|Canon|Epson|Brother|Kyocera|Xerox|Ricoh" -and
      ($Keyword.Length -lt 2 -or $_.Title -match [regex]::Escape($Keyword))
    } | Select-Object -First 1

    if ($Match) {
      Write-Host "  [+] Знайдено драйвер у Windows Update: $($Match.Title)" -ForegroundColor Green
      $Coll = New-Object -ComObject Microsoft.Update.UpdateColl
      [void]$Coll.Add($Match)
      $Downloader = $Session.CreateUpdateDownloader()
      $Downloader.Updates = $Coll
      $Downloader.Download() | Out-Null
      $Installer = $Session.CreateUpdateInstaller()
      $Installer.Updates = $Coll
      $InstResult = $Installer.Install()
      Write-Host "  [+] Статус встановлення драйвера (ResultCode): $($InstResult.ResultCode)" -ForegroundColor Green
      return $true
    } else {
      Write-Host "  [!] Точний драйвер у Windows Update не знайдено — буде використано Microsoft IPP Class Driver." -ForegroundColor Yellow
      return $false
    }
  } catch {
    Write-Host "  [!] Помилка звернення до Windows Update: $($_.Exception.Message)" -ForegroundColor Yellow
    return $false
  }
}

Write-Host "[*] Сканування підмережі $SubnetPrefix.1-254 (порти: $($Ports -join ', '))..." -ForegroundColor Cyan
$Found = [System.Collections.Generic.List[object]]::new()

$Jobs = 1..254 | ForEach-Object {
  $ip = "$SubnetPrefix.$_"
  Start-Job -ScriptBlock {
    param($targetIp, $scanPorts)
    foreach ($p in $scanPorts) {
      $tcp = New-Object System.Net.Sockets.TcpClient
      try {
        $ar = $tcp.BeginConnect($targetIp, $p, $null, $null)
        if ($ar.AsyncWaitHandle.WaitOne(180) -and $tcp.Connected) {
          $tcp.EndConnect($ar)
          $dnsName = $targetIp
          try { $dnsName = ([System.Net.Dns]::GetHostEntry($targetIp)).HostName.Split('.')[0] } catch {}
          $proto = if ($p -eq 631) { 'ipp' } elseif ($p -eq 515) { 'lpr' } else { 'raw' }
          [PSCustomObject]@{ IP = $targetIp; Port = $p; Protocol = $proto; Name = $dnsName }
          break
        }
      } catch {} finally {
        $tcp.Close()
      }
    }
  } -ArgumentList $ip, $Ports
}

$Jobs | Wait-Job | ForEach-Object {
  $res = Receive-Job $_
  if ($res) { $Found.Add($res) }
  Remove-Job $_
}

if ($IncludeWsd) {
  Write-Host "[*] Перевірка пристроїв WSD / мережевого виявлення Windows..." -ForegroundColor Cyan
  Get-PnpDevice -Class Printer -ErrorAction SilentlyContinue | Where-Object { $_.InstanceId -match 'SWD\\\\PRINTENUM|WSD' } | ForEach-Object {
    Write-Host "  [WSD] $($_.FriendlyName) ($($_.Status))" -ForegroundColor Gray
  }
}

if ($Found.Count -eq 0) {
  Write-Host "[-] Мережевих принтерів у підмережі $SubnetPrefix.0/24 не знайдено." -ForegroundColor Yellow
  Read-Host "Натисніть Enter для виходу"
  exit 0
}

Write-Host ""
Write-Host "[+] Знайдено принтерів: $($Found.Count)" -ForegroundColor Green
$ClipboardLines = $Found | ForEach-Object { "$($_.IP);$($_.Port);$($_.Protocol);$($_.Name)" }
$ClipboardLines | ForEach-Object { Write-Host "  $_" -ForegroundColor White }

try {
  ($ClipboardLines -join "\`r\`n") | Set-Clipboard
  Write-Host "[+] Список автоматично скопійовано у буфер обміну (можна вставити в ${APP_NAME})." -ForegroundColor Cyan
} catch {}

if ($AutoInstall) {
  Write-Host ""
  foreach ($pr in $Found) {
    $pName = if ($pr.Name -ne $pr.IP) { $pr.Name } else { "Printer_$($pr.IP -replace '\\.','_')" }
    $portName = "IP_$($pr.IP)_$($pr.Port)"
    Write-Host "[*] Встановлення $pName ($($pr.IP):$($pr.Port))..." -ForegroundColor Cyan

    if ($UseWindowsUpdate) {
      Install-DriverFromWindowsUpdate -PrinterName $pName | Out-Null
    }

    if (-not (Get-PrinterPort -Name $portName -ErrorAction SilentlyContinue)) {
      Add-PrinterPort -Name $portName -PrinterHostAddress $pr.IP -PortNumber $pr.Port -ErrorAction SilentlyContinue
    }

    $Driver = "Microsoft IPP Class Driver"
    Add-PrinterDriver -Name $Driver -ErrorAction SilentlyContinue
    if (-not (Get-Printer -Name $pName -ErrorAction SilentlyContinue)) {
      Add-Printer -Name $pName -PortName $portName -DriverName $Driver -ErrorAction SilentlyContinue
      Write-Host "[+] Підключено: $pName" -ForegroundColor Green
    } else {
      Write-Host "[!] Принтер '$pName' вже існує в системі." -ForegroundColor Yellow
    }
  }
}

Write-Host ""
Read-Host "Натисніть Enter для завершення"
`;
}

/**
 * Generates a CI workflow file (build-exe.yml) that compiles NetworkMaster.cs
 * into a genuine Windows PE executable (NetworkMaster.exe) using Windows runners.
 */
export function generateBuildExeWorkflowYaml(): string {
  return `name: Build Portable EXE

on:
  push:
    tags:
      - 'v*'
  workflow_dispatch:

permissions:
  contents: write

jobs:
  build-windows-exe:
    runs-on: windows-latest
    steps:
      - name: Checkout source
        uses: actions/checkout@v4

      - name: Compile NetworkMaster.exe
        shell: cmd
        run: |
          "%WINDIR%\\Microsoft.NET\\Framework64\\v4.0.30319\\csc.exe" /nologo /target:winexe /optimize+ /out:NetworkMaster.exe NetworkMaster.cs /r:System.dll /r:System.Drawing.dll /r:System.Windows.Forms.dll

      - name: Upload artifact
        uses: actions/upload-artifact@v4
        with:
          name: NetworkMaster-Portable-Windows
          path: NetworkMaster.exe

      - name: Attach EXE to Release
        if: startsWith(github.ref, 'refs/tags/v')
        uses: softprops/action-gh-release@v2
        with:
          files: NetworkMaster.exe
`;
}

/**
 * Generates a single-file, zero-install Windows PowerShell portable GUI launcher
 * (NetworkMaster_Portable.ps1) that compiles & runs our exact C# WinForms Dark GUI
 * in memory using Windows .NET, AND supports -BuildExe to save a standalone NetworkMaster.exe.
 */
export function generatePortableGuiLauncherPs1(
  network: NetworkConfig,
  printers: NetworkPrinter[]
): string {
  const csSource = generatePortableExeCSharpSource(network, printers);
  return `<#
  ${APP_NAME} v${APP_VERSION} — Portable Windows GUI (no installation required)
  ${APP_AUTHOR}

  Run GUI directly:
    Right-click -> "Run with PowerShell"
    OR: powershell -ExecutionPolicy Bypass -File .\\NetworkMaster_Portable.ps1

  Save standalone NetworkMaster.exe next to this file:
    powershell -ExecutionPolicy Bypass -File .\\NetworkMaster_Portable.ps1 -BuildExe
#>

param([switch]$BuildExe)

$ErrorActionPreference = "Stop"
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

$CSharpCode = @'
${csSource}
'@

if ($BuildExe) {
  $ScriptDir = if ($PSScriptRoot) { $PSScriptRoot } else { (Get-Location).Path }
  $OutExe = Join-Path $ScriptDir "NetworkMaster.exe"
  $TempCs = Join-Path $env:TEMP "NetworkMaster_build.cs"
  [IO.File]::WriteAllText($TempCs, $CSharpCode, [System.Text.Encoding]::UTF8)

  $Csc = "$env:WINDIR\\Microsoft.NET\\Framework64\\v4.0.30319\\csc.exe"
  if (-not (Test-Path $Csc)) {
    $Csc = "$env:WINDIR\\Microsoft.NET\\Framework\\v4.0.30319\\csc.exe"
  }
  if (-not (Test-Path $Csc)) {
    Write-Host "[-] .NET Framework 4.x compiler (csc.exe) not found." -ForegroundColor Red
    exit 1
  }

  & $Csc /nologo /target:winexe /optimize+ /out:"$OutExe" "$TempCs" /r:System.dll /r:System.Drawing.dll /r:System.Windows.Forms.dll
  Remove-Item $TempCs -Force -ErrorAction SilentlyContinue
  if (Test-Path $OutExe) {
    Write-Host "[+] Created portable executable: $OutExe" -ForegroundColor Green
  }
  exit 0
}

Add-Type -TypeDefinition $CSharpCode -ReferencedAssemblies @("System.dll", "System.Drawing.dll", "System.Windows.Forms.dll")
[System.Windows.Forms.Application]::EnableVisualStyles()
[System.Windows.Forms.Application]::SetCompatibleTextRenderingDefault($false)
$Form = New-Object NetworkMasterPortable.MainForm
$BtnExe = New-Object System.Windows.Forms.Button
$BtnExe.Text = "Save .EXE"
$BtnExe.BackColor = [System.Drawing.Color]::FromArgb(42, 71, 94)
$BtnExe.ForeColor = [System.Drawing.Color]::FromArgb(102, 192, 244)
$BtnExe.FlatStyle = [System.Windows.Forms.FlatStyle]::Flat
$BtnExe.Size = New-Object System.Drawing.Size(110, 34)
$BtnExe.Location = New-Object System.Drawing.Point(460, 15)
$BtnExe.Anchor = [System.Windows.Forms.AnchorStyles]::Top -bor [System.Windows.Forms.AnchorStyles]::Right
$BtnExe.Add_Click({
  $Dir = if ($PSScriptRoot) { $PSScriptRoot } else { [Environment]::GetFolderPath("Desktop") }
  $Out = Join-Path $Dir "NetworkMaster.exe"
  $Tmp = Join-Path $env:TEMP "nm_export.cs"
  [IO.File]::WriteAllText($Tmp, $CSharpCode, [System.Text.Encoding]::UTF8)
  $CscPath = "$env:WINDIR\\Microsoft.NET\\Framework64\\v4.0.30319\\csc.exe"
  if (-not (Test-Path $CscPath)) { $CscPath = "$env:WINDIR\\Microsoft.NET\\Framework\\v4.0.30319\\csc.exe" }
  & $CscPath /nologo /target:winexe /optimize+ /out:"$Out" "$Tmp" /r:System.dll /r:System.Drawing.dll /r:System.Windows.Forms.dll
  Remove-Item $Tmp -Force -ErrorAction SilentlyContinue
  if (Test-Path $Out) {
    [System.Windows.Forms.MessageBox]::Show("Saved portable EXE: $Out", "Advanced Network Master", "OK", "Information") | Out-Null
  }
})
$Form.Controls[0].Controls.Add($BtnExe)
[System.Windows.Forms.Application]::Run($Form)
`;
}

