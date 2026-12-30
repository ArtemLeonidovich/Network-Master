import { TargetOS } from '../types';
import { calculateSubnet, ipToInt, isValidIPv4 } from './network';

export type HotspotBand = 'auto' | '2.4ghz' | '5ghz';
export type HotspotVpnSource = 'auto-vpn' | 'tor' | 'singbox' | 'custom-adapter';
export type HotspotGatewayMode = 'auto' | 'manual';

export interface HotspotConfig {
  ssid: string;
  passphrase: string;
  band: HotspotBand;
  maxClients: number;
  wifiAdapter: string;
  routeViaVpn: boolean;
  vpnSource: HotspotVpnSource;
  vpnAdapterName: string;
  maxSecurity: boolean;
  dedicatedGatewayOnly: boolean;
  gatewayMode: HotspotGatewayMode;
  gatewayIp: string;
  subnetMask: string;
  dhcpStart: string;
  dhcpEnd: string;
  dnsPrimary: string;
  dnsSecondary: string;
  keepMainGatewayUntouched: boolean;
  isolateHotspotProxy: boolean;
  proxyPort: number;
  socksPort: number;
  autoRollbackOnExit: boolean;
}

export const DEFAULT_HOTSPOT_CONFIG: HotspotConfig = {
  ssid: 'ANM-VPN-Hotspot',
  passphrase: 'AnmVpn2026!Secure',
  band: '2.4ghz',
  maxClients: 8,
  wifiAdapter: 'Wi-Fi',
  routeViaVpn: true,
  vpnSource: 'tor',
  vpnAdapterName: 'VPN-Netherlands-Amsterdam',
  maxSecurity: true,
  dedicatedGatewayOnly: true,
  gatewayMode: 'auto',
  gatewayIp: '192.168.137.1',
  subnetMask: '255.255.255.0',
  dhcpStart: '192.168.137.10',
  dhcpEnd: '192.168.137.100',
  dnsPrimary: '1.1.1.1',
  dnsSecondary: '9.9.9.9',
  keepMainGatewayUntouched: true,
  isolateHotspotProxy: true,
  proxyPort: 9080,
  socksPort: 9050,
  autoRollbackOnExit: true,
};

export interface HotspotGatewayPreset {
  id: string;
  label: string;
  gatewayIp: string;
  subnetMask: string;
  dhcpStart: string;
  dhcpEnd: string;
}

export const HOTSPOT_GATEWAY_PRESETS: HotspotGatewayPreset[] = [
  {
    id: 'win-default',
    label: '192.168.137.1 /24 (Windows ICS)',
    gatewayIp: '192.168.137.1',
    subnetMask: '255.255.255.0',
    dhcpStart: '192.168.137.10',
    dhcpEnd: '192.168.137.100',
  },
  {
    id: 'ten-isolated',
    label: '10.137.0.1 /24 (Dedicated)',
    gatewayIp: '10.137.0.1',
    subnetMask: '255.255.255.0',
    dhcpStart: '10.137.0.10',
    dhcpEnd: '10.137.0.100',
  },
  {
    id: 'corp-isolated',
    label: '172.24.0.1 /24 (Isolated)',
    gatewayIp: '172.24.0.1',
    subnetMask: '255.255.255.0',
    dhcpStart: '172.24.0.10',
    dhcpEnd: '172.24.0.100',
  },
];

export interface HotspotValidation {
  valid: boolean;
  errors: string[];
  warnings: string[];
  cidr: number;
  networkCidr: string;
  conflictsWithMainLan: boolean;
}

export function sanitizeSsid(raw: string): string {
  return raw.replace(/[\r\n\0`$"';|&<>]/g, '').trim().slice(0, 32);
}

export function sanitizePassphrase(raw: string): string {
  return raw.replace(/[\r\n\0]/g, '').slice(0, 63);
}

export function sanitizePsSingle(raw: string): string {
  return raw.replace(/[\r\n\0]/g, '').replace(/'/g, "''");
}

export function sanitizeShellSingle(raw: string): string {
  return raw.replace(/[\r\n\0]/g, '').replace(/'/g, `'\\''`);
}

export function sanitizeAdapterName(raw: string): string {
  return raw.replace(/[\r\n\0`$"';|&<>]/g, '').trim().slice(0, 64);
}

export function isPrivateRFC1918(ip: string): boolean {
  if (!isValidIPv4(ip)) return false;
  const parts = ip.split('.').map(Number);
  return (
    parts[0] === 10 ||
    (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) ||
    (parts[0] === 192 && parts[1] === 168)
  );
}

export function deriveDhcpRangeFromGateway(gatewayIp: string): { start: string; end: string } | null {
  if (!isValidIPv4(gatewayIp)) return null;
  const p = gatewayIp.split('.').map(Number);
  return {
    start: `${p[0]}.${p[1]}.${p[2]}.10`,
    end: `${p[0]}.${p[1]}.${p[2]}.100`,
  };
}

export function resolveAutoHotspotGateway(
  mainLanIp: string,
  mainLanMask: string
): {
  gatewayIp: string;
  subnetMask: string;
  dhcpStart: string;
  dhcpEnd: string;
  dnsPrimary: string;
  dnsSecondary: string;
} {
  const candidates = [
    ...HOTSPOT_GATEWAY_PRESETS,
    {
      id: 'fallback-10',
      label: '10.237.137.1 /24',
      gatewayIp: '10.237.137.1',
      subnetMask: '255.255.255.0',
      dhcpStart: '10.237.137.10',
      dhcpEnd: '10.237.137.100',
    },
  ];
  const mainSub =
    isValidIPv4(mainLanIp) && isValidIPv4(mainLanMask)
      ? calculateSubnet(mainLanIp, mainLanMask)
      : null;

  for (const cand of candidates) {
    const sub = calculateSubnet(cand.gatewayIp, cand.subnetMask);
    if (!sub || !sub.valid) continue;
    if (mainSub && mainSub.valid) {
      const hsNet = ipToInt(sub.networkAddress);
      const hsBcast = ipToInt(sub.broadcastAddress);
      const lanNet = ipToInt(mainSub.networkAddress);
      const lanBcast = ipToInt(mainSub.broadcastAddress);
      if (hsNet <= lanBcast && lanNet <= hsBcast) {
        continue;
      }
    }
    return {
      gatewayIp: cand.gatewayIp,
      subnetMask: cand.subnetMask,
      dhcpStart: cand.dhcpStart,
      dhcpEnd: cand.dhcpEnd,
      dnsPrimary: '1.1.1.1',
      dnsSecondary: '9.9.9.9',
    };
  }

  return {
    gatewayIp: '192.168.137.1',
    subnetMask: '255.255.255.0',
    dhcpStart: '192.168.137.10',
    dhcpEnd: '192.168.137.100',
    dnsPrimary: '1.1.1.1',
    dnsSecondary: '9.9.9.9',
  };
}

export function generateStrongHotspotPassword(length = 16): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%&*';
  const maxValid = 256 - (256 % chars.length);
  const cryptoApi = typeof globalThis !== 'undefined' ? globalThis.crypto : undefined;
  let out = '';
  if (cryptoApi && typeof cryptoApi.getRandomValues === 'function') {
    const buf = new Uint8Array(Math.max(32, length * 2));
    while (out.length < length) {
      cryptoApi.getRandomValues(buf);
      for (let i = 0; i < buf.length && out.length < length; i++) {
        if (buf[i] < maxValid) {
          out += chars[buf[i] % chars.length];
        }
      }
    }
    return out;
  }
  for (let i = 0; i < length; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

export function validateHotspotConfig(
  cfg: HotspotConfig,
  mainLanIp: string,
  mainLanMask: string,
  isUk: boolean
): HotspotValidation {
  const errors: string[] = [];
  const warnings: string[] = [];

  const cleanSsid = sanitizeSsid(cfg.ssid);
  if (cleanSsid.length < 1 || cleanSsid.length > 32) {
    errors.push(
      isUk
        ? 'Назва мережі (SSID) повинна містити від 1 до 32 символів.'
        : 'SSID must be between 1 and 32 characters.'
    );
  }
  if (cfg.passphrase.length < 8 || cfg.passphrase.length > 63) {
    errors.push(
      isUk
        ? 'Пароль WPA2/WPA3 має містити від 8 до 63 символів.'
        : 'WPA2/WPA3 passphrase must be between 8 and 63 characters.'
    );
  }

  const sub = calculateSubnet(cfg.gatewayIp, cfg.subnetMask);
  let conflictsWithMainLan = false;

  if (!isValidIPv4(cfg.gatewayIp) || !sub || !sub.valid) {
    errors.push(
      isUk
        ? 'Вкажіть коректну IPv4-адресу шлюзу та маску підмережі для точки доступу.'
        : 'Enter a valid IPv4 gateway address and subnet mask for the hotspot.'
    );
  } else {
    if (!isPrivateRFC1918(cfg.gatewayIp)) {
      warnings.push(
        isUk
          ? 'Рекомендується використовувати приватну адресу RFC 1918 (192.168.x.x, 10.x.x.x або 172.16-31.x.x) для шлюзу точки доступу.'
          : 'Use an RFC 1918 private IP (192.168.x.x, 10.x.x.x, or 172.16-31.x.x) for the hotspot gateway.'
      );
    }

    if (isValidIPv4(mainLanIp) && isValidIPv4(mainLanMask)) {
      const mainSub = calculateSubnet(mainLanIp, mainLanMask);
      if (mainSub && mainSub.valid) {
        const hsNet = ipToInt(sub.networkAddress);
        const hsBcast = ipToInt(sub.broadcastAddress);
        const lanNet = ipToInt(mainSub.networkAddress);
        const lanBcast = ipToInt(mainSub.broadcastAddress);
        if (hsNet <= lanBcast && lanNet <= hsBcast) {
          conflictsWithMainLan = true;
          errors.push(
            isUk
              ? `Підмережа точки доступу (${sub.networkAddress}/${sub.cidr}) перетинається з основною мережею ПК (${mainSub.networkAddress}/${mainSub.cidr}). Оберіть інший ізольований шлюз (наприклад, 10.137.0.1 або 172.24.0.1).`
              : `Hotspot subnet (${sub.networkAddress}/${sub.cidr}) overlaps your main PC LAN (${mainSub.networkAddress}/${mainSub.cidr}). Pick a separate isolated gateway (e.g. 10.137.0.1 or 172.24.0.1).`
          );
        }
      }
    }
  }

  if (cfg.dnsPrimary.trim() && !isValidIPv4(cfg.dnsPrimary.trim())) {
    errors.push(isUk ? 'Некоректний основний DNS для точки доступу.' : 'Invalid primary hotspot DNS.');
  }
  if (cfg.dnsSecondary.trim() && !isValidIPv4(cfg.dnsSecondary.trim())) {
    errors.push(isUk ? 'Некоректний резервний DNS для точки доступу.' : 'Invalid secondary hotspot DNS.');
  }

  if (cfg.routeViaVpn && (cfg.vpnSource === 'tor' || cfg.vpnSource === 'singbox')) {
    warnings.push(
      isUk
        ? `Ізольований канал ${cfg.vpnSource === 'tor' ? 'Tor (Onion + TLS)' : 'sing-box (VLESS+Reality / Hy2 / TUIC)'}: мережа ПК лишається БЕЗ ЗМІН (WhatsApp та всі програми ПК працюють напряму), а точка Wi-Fi відкриває шифрований проксі-шлюз ${cfg.gatewayIp}:${cfg.proxyPort} виключно для підключених Wi-Fi клієнтів.`
        : `Isolated ${cfg.vpnSource === 'tor' ? 'Tor (Onion + TLS)' : 'sing-box (VLESS+Reality / Hy2 / TUIC)'} channel: your PC's main network stays UNTOUCHED (WhatsApp & desktop apps work directly), while the Wi-Fi Hotspot exposes encrypted proxy gateway ${cfg.gatewayIp}:${cfg.proxyPort} exclusively to Hotspot clients.`
    );
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
    cidr: sub && sub.valid ? sub.cidr : 24,
    networkCidr: sub && sub.valid ? `${sub.networkAddress}/${sub.cidr}` : '192.168.137.0/24',
    conflictsWithMainLan,
  };
}

export function buildHotspotScripts(
  cfg: HotspotConfig,
  targetOS: TargetOS
): { start: string; stop: string; startFilename: string; stopFilename: string } {
  const ssid = sanitizeSsid(cfg.ssid) || 'ANM-VPN-Hotspot';
  const pass = sanitizePassphrase(cfg.passphrase);
  const gw = isValidIPv4(cfg.gatewayIp) ? cfg.gatewayIp.trim() : '192.168.137.1';
  const sub = calculateSubnet(gw, cfg.subnetMask);
  const cidr = sub && sub.valid ? sub.cidr : 24;
  const netCidr = sub && sub.valid ? `${sub.networkAddress}/${cidr}` : '192.168.137.0/24';
  const dns1 = isValidIPv4(cfg.dnsPrimary.trim()) ? cfg.dnsPrimary.trim() : '1.1.1.1';
  const dns2 = isValidIPv4(cfg.dnsSecondary.trim()) ? cfg.dnsSecondary.trim() : '9.9.9.9';
  const vpnAdapter = sanitizeAdapterName(cfg.vpnAdapterName);
  const wifiAdapter = sanitizeAdapterName(cfg.wifiAdapter) || 'Wi-Fi';
  const httpPort = Math.max(1025, Math.min(65535, Math.round(cfg.proxyPort || 9080)));
  const socksPort = Math.max(1025, Math.min(65535, Math.round(cfg.socksPort || 9050)));

  if (targetOS === 'windows') {
    const psSsid = sanitizePsSingle(ssid);
    const psPass = sanitizePsSingle(pass);
    const psWifi = sanitizePsSingle(wifiAdapter);
    const bandEnum =
      cfg.band === '5ghz'
        ? 'FiveGigahertz'
        : cfg.band === 'auto'
          ? 'Auto'
          : 'TwoPointFourGigahertz';

    const lines: string[] = [
      '#Requires -RunAsAdministrator',
      '# Advanced Network Master — 3-Stage Isolated Wi-Fi Hotspot Pipeline',
      '# [Stage 1: PC Main Network UNTOUCHED] -> [Stage 2: Isolated Encrypted Proxy/VPN Channel] -> [Stage 3: Wi-Fi Hotspot]',
      `# SSID: ${ssid} | Band: ${cfg.band.toUpperCase()} | Channel Protection & Encryption: ${cfg.maxSecurity ? 'ON' : 'OFF'}`,
      `# Dedicated Wi-Fi Gateway ONLY: ${gw}/${cidr} (${netCidr}) — PC LAN, Gateway, DNS, WinINET & WinHTTP Proxy stay 100% UNCHANGED.`,
      "$ProgressPreference = 'SilentlyContinue'",
      "$ErrorActionPreference = 'Continue'",
      '',
      '# STAGE 1: Keep PC main internet untouched — ensure WlanSvc, RmSvc, SharedAccess, icssvc & Wi-Fi radio are ready',
      'try {',
      "  foreach ($svcName in @('WlanSvc', 'RmSvc', 'SharedAccess', 'icssvc')) {",
      '    $svc = Get-Service -Name $svcName -ErrorAction SilentlyContinue',
      '    if ($svc) {',
      "      if ($svc.StartType.ToString() -eq 'Disabled') { Set-Service -Name $svcName -StartupType Manual -ErrorAction SilentlyContinue }",
      "      if (($svcName -eq 'WlanSvc' -or $svcName -eq 'RmSvc') -and $svc.Status -ne 'Running') { Start-Service -Name $svcName -ErrorAction SilentlyContinue }",
      '    }',
      '  }',
      `  $physWifi = Get-NetAdapter -Name '${psWifi}' -ErrorAction SilentlyContinue`,
      "  if (-not $physWifi) { $physWifi = Get-NetAdapter -Physical -ErrorAction SilentlyContinue | Where-Object { $_.InterfaceDescription -match 'Wi-Fi|Wireless|802\\.11|WLAN' -or $_.Name -match 'Wi-Fi|WLAN' } | Select-Object -First 1 }",
      "  if ($physWifi -and $physWifi.Status -eq 'Disabled') { Enable-NetAdapter -Name $physWifi.Name -Confirm:$false -ErrorAction SilentlyContinue; Start-Sleep -Seconds 2 }",
      '} catch {}',
      '',
    ];

    if (cfg.dedicatedGatewayOnly) {
      lines.push(
        '# Configure isolated Hotspot subnet in SharedAccess\\Parameters ONLY when non-default IP is requested (avoids breaking icssvc)',
        "$icsKey = 'HKLM:\\SYSTEM\\CurrentControlSet\\Services\\SharedAccess\\Parameters'",
        '$needIcsRestart = $false',
        'if (Test-Path $icsKey) {',
        "  $curScope = (Get-ItemProperty -Path $icsKey -Name ScopeAddress -ErrorAction SilentlyContinue).ScopeAddress",
        "  if ($curScope -and -not (Get-ItemProperty -Path $icsKey -Name AnmOrigScopeAddress -ErrorAction SilentlyContinue).AnmOrigScopeAddress) {",
        "    Set-ItemProperty -Path $icsKey -Name AnmOrigScopeAddress -Value $curScope -Type String -ErrorAction SilentlyContinue",
        '  }',
        `  if ('${gw}' -ne '192.168.137.1' -and $curScope -ne '${gw}') {`,
        `    Set-ItemProperty -Path $icsKey -Name ScopeAddress -Value '${gw}' -Type String -ErrorAction SilentlyContinue`,
        `    Set-ItemProperty -Path $icsKey -Name ScopeAddressBackup -Value '${gw}' -Type String -ErrorAction SilentlyContinue`,
        '    $needIcsRestart = $true',
        '  }',
        '}',
        "if ($needIcsRestart) { Restart-Service -Name 'icssvc' -Force -ErrorAction SilentlyContinue; Start-Sleep -Seconds 2 }",
        "elseif ((Get-Service -Name 'icssvc' -ErrorAction SilentlyContinue).Status -ne 'Running') { Start-Service -Name 'icssvc' -ErrorAction SilentlyContinue; Start-Sleep -Seconds 1 }",
        ''
      );
    }

    lines.push(
      '# STAGE 3 (SoftAP Setup): Auto-wake Wi-Fi Radio (fixes WiFiDeviceOff), discover tetherable profile & Start Mobile Hotspot',
      'Add-Type -AssemblyName System.Runtime.WindowsRuntime',
      '$asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq \'AsTask\' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq \'IAsyncOperation`1\' })[0]',
      '$asTaskAction = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq \'AsTask\' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq \'IAsyncAction\' })[0]',
      'function Await-WinRt($op, $resultType) {',
      '  if ($null -eq $resultType) { $t = $asTaskAction.Invoke($null, @($op)); $t.Wait(); return }',
      '  $t = $asTaskGeneric.MakeGenericMethod($resultType).Invoke($null, @($op)); $t.Wait(); return $t.Result',
      '}',
      'function Enable-WiFiRadio {',
      '  try {',
      '    [Windows.Devices.Radios.Radio, Windows.System.Devices, ContentType=WindowsRuntime] | Out-Null',
      '    [Windows.Devices.Radios.RadioAccessStatus, Windows.System.Devices, ContentType=WindowsRuntime] | Out-Null',
      '    [Windows.Devices.Radios.RadioState, Windows.System.Devices, ContentType=WindowsRuntime] | Out-Null',
      '    Await-WinRt ([Windows.Devices.Radios.Radio]::RequestAccessAsync()) ([Windows.Devices.Radios.RadioAccessStatus]) | Out-Null',
      '    $radios = Await-WinRt ([Windows.Devices.Radios.Radio]::GetRadiosAsync()) ([System.Collections.Generic.IReadOnlyList[Windows.Devices.Radios.Radio]])',
      '    $turnedOn = $false',
      '    foreach ($rad in $radios) {',
      "      if ($rad -and $rad.Kind.ToString() -eq 'WiFi' -and $rad.State.ToString() -ne 'On') {",
      '        Await-WinRt ($rad.SetStateAsync([Windows.Devices.Radios.RadioState]::On)) ([Windows.Devices.Radios.RadioAccessStatus]) | Out-Null',
      '        $turnedOn = $true',
      '      }',
      '    }',
      '    if ($turnedOn) {',
      '      for ($w = 0; $w -lt 12; $w++) {',
      '        Start-Sleep -Milliseconds 500',
      '        $r2 = Await-WinRt ([Windows.Devices.Radios.Radio]::GetRadiosAsync()) ([System.Collections.Generic.IReadOnlyList[Windows.Devices.Radios.Radio]])',
      "        if (($r2 | Where-Object { $_.Kind.ToString() -eq 'WiFi' -and $_.State.ToString() -eq 'On' }).Count -gt 0) { Start-Sleep -Milliseconds 1500; break }",
      '      }',
      '    }',
      '  } catch {}',
      '}',
      'Enable-WiFiRadio',
      '[Windows.Networking.Connectivity.NetworkInformation, Windows.Networking.Connectivity, ContentType=WindowsRuntime] | Out-Null',
      '[Windows.Networking.NetworkOperators.NetworkOperatorTetheringManager, Windows.Networking.NetworkOperators, ContentType=WindowsRuntime] | Out-Null',
      '[Windows.Networking.NetworkOperators.NetworkOperatorTetheringOperationResult, Windows.Networking.NetworkOperators, ContentType=WindowsRuntime] | Out-Null',
      '[Windows.Networking.NetworkOperators.TetheringWiFiBand, Windows.Networking.NetworkOperators, ContentType=WindowsRuntime] | Out-Null',
      '$candidates = @()',
      '$inetProf = [Windows.Networking.Connectivity.NetworkInformation]::GetInternetConnectionProfile()',
      'if ($inetProf) { $candidates += $inetProf }',
      '$allProfs = [Windows.Networking.Connectivity.NetworkInformation]::GetConnectionProfiles() | Where-Object { $_.GetNetworkConnectivityLevel().ToString() -ne \'None\' }',
      'foreach ($p in $allProfs) { $candidates += $p }',
      '$profile = $null',
      '$lastCap = \'None\'',
      'foreach ($cand in $candidates) {',
      '  try {',
      '    $c = [Windows.Networking.NetworkOperators.NetworkOperatorTetheringManager]::GetTetheringCapabilityFromConnectionProfile($cand).ToString()',
      '    $lastCap = $c',
      "    if ($c -eq 'Enabled') { $profile = $cand; break }",
      '  } catch {}',
      '}',
      'if (-not $profile -and $candidates.Count -gt 0) { $profile = $candidates[0] }',
      'if (-not $profile) { throw "No active network profile found. Connect PC to Ethernet or Wi-Fi first." }',
      '$mgr = [Windows.Networking.NetworkOperators.NetworkOperatorTetheringManager]::CreateFromConnectionProfile($profile)',
      "if ($mgr.TetheringOperationalState.ToString() -eq 'On') {",
      '  Await-WinRt ($mgr.StopTetheringAsync()) ([Windows.Networking.NetworkOperators.NetworkOperatorTetheringOperationResult]) | Out-Null',
      '  Start-Sleep -Seconds 1',
      '}',
      '$ap = $mgr.GetCurrentAccessPointConfiguration()',
      `$ap.Ssid = '${psSsid}'`,
      `$ap.Passphrase = '${psPass}'`,
      'try {',
      `  $desiredBand = [Windows.Networking.NetworkOperators.TetheringWiFiBand]::${bandEnum}`,
      '  if ($ap.IsBandSupported($desiredBand)) { $ap.Band = $desiredBand }',
      '  elseif ($ap.IsBandSupported([Windows.Networking.NetworkOperators.TetheringWiFiBand]::TwoPointFourGigahertz)) { $ap.Band = [Windows.Networking.NetworkOperators.TetheringWiFiBand]::TwoPointFourGigahertz }',
      '  else { $ap.Band = [Windows.Networking.NetworkOperators.TetheringWiFiBand]::Auto }',
      '  Await-WinRt ($mgr.ConfigureAccessPointAsync($ap)) $null',
      '} catch {',
      '  $ap.Band = [Windows.Networking.NetworkOperators.TetheringWiFiBand]::Auto',
      '  Await-WinRt ($mgr.ConfigureAccessPointAsync($ap)) $null',
      '}',
      "$stStr = 'Unknown'",
      'for ($attempt = 1; $attempt -le 3; $attempt++) {',
      '  $startRes = Await-WinRt ($mgr.StartTetheringAsync()) ([Windows.Networking.NetworkOperators.NetworkOperatorTetheringOperationResult])',
      '  $stStr = $startRes.Status.ToString()',
      "  if ($stStr -eq 'Success' -or $mgr.TetheringOperationalState.ToString() -eq 'On') { break }",
      "  if ($stStr -eq 'WiFiDeviceOff') { Enable-WiFiRadio; Start-Sleep -Seconds 2 }",
      "  elseif ($stStr -eq 'OperationInProgress') { Start-Sleep -Seconds 2; if ($mgr.TetheringOperationalState.ToString() -eq 'On') { $stStr = 'Success'; break } }",
      "  elseif ($stStr -eq 'BandNotSupported' -or $stStr -eq 'Unknown') { try { $ap.Band = [Windows.Networking.NetworkOperators.TetheringWiFiBand]::Auto; Await-WinRt ($mgr.ConfigureAccessPointAsync($ap)) $null } catch {}; Start-Sleep -Milliseconds 1200 }",
      '  else { break }',
      '}',
      "if ($stStr -ne 'Success' -and $mgr.TetheringOperationalState.ToString() -ne 'On') { throw ('Failed to start Wi-Fi Hotspot: ' + $stStr + ' (Capability: ' + $lastCap + '). Turn ON Wi-Fi in Windows Settings (check hardware Wi-Fi switch / Airplane Mode).') }",
      '',
      '# Wait for Wi-Fi Direct Virtual Adapter to come UP and read live Hotspot gateway IP',
      '$actualGw = \'\'',
      '$hsAdapter = $null',
      'for ($try = 0; $try -lt 10; $try++) {',
      '  Start-Sleep -Milliseconds 800',
      "  $hsAdapter = Get-NetAdapter -ErrorAction SilentlyContinue | Where-Object { ($_.InterfaceDescription -like '*Wi-Fi Direct Virtual Adapter*' -or $_.Name -like 'Local Area Connection*') -and $_.Status -eq 'Up' } | Select-Object -First 1",
      '  if ($hsAdapter) {',
      "    $ipObj = Get-NetIPAddress -InterfaceIndex $hsAdapter.ifIndex -AddressFamily IPv4 -ErrorAction SilentlyContinue | Where-Object { $_.IPAddress -notlike '169.254.*' } | Select-Object -First 1",
      '    if ($ipObj) { $actualGw = $ipObj.IPAddress; break }',
      '  }',
      '}',
      `if (-not $actualGw) { $actualGw = '${gw}' }`,
      "$actualSubnet = (($actualGw -split '\\.')[0..2] -join '.') + '.0/24'",
      'if ($hsAdapter) {',
      `  Set-DnsClientServerAddress -InterfaceIndex $hsAdapter.ifIndex -ServerAddresses @('${dns1}','${dns2}') -ErrorAction SilentlyContinue`,
      '}',
      ''
    );

    if (cfg.routeViaVpn) {
      if (cfg.vpnSource === 'auto-vpn' || cfg.vpnSource === 'custom-adapter') {
        const psVpn = sanitizePsSingle(vpnAdapter);
        const vpnMatchExpr =
          cfg.vpnSource === 'custom-adapter' && psVpn
            ? `Get-NetAdapter -Name '${psVpn}' -ErrorAction SilentlyContinue | Where-Object { $_.Status -eq 'Up' } | Select-Object -First 1`
            : `Get-NetAdapter -ErrorAction SilentlyContinue | Where-Object { $_.Status -eq 'Up' -and ($_.Name -match 'VPN|ANM-|WireGuard|Tun|TAP' -or $_.InterfaceDescription -match 'WAN Miniport|SSTP|L2TP|WireGuard|Wintun|TAP-Windows|OpenVPN') } | Select-Object -First 1`;

        lines.push(
          '# STAGE 2 (Isolated VPN Adapter): Keep PC main route via Split-Tunneling and forward ONLY Hotspot traffic to VPN',
          ...(cfg.keepMainGatewayUntouched
            ? [
                'try {',
                ...(psVpn
                  ? [`  Set-VpnConnection -Name '${psVpn}' -SplitTunneling $true -ErrorAction SilentlyContinue`]
                  : ["  Get-VpnConnection -ErrorAction SilentlyContinue | Where-Object { $_.ConnectionStatus -eq 'Connected' } | ForEach-Object { Set-VpnConnection -Name $_.Name -SplitTunneling $true -ErrorAction SilentlyContinue }"]),
                '} catch {}',
              ]
            : []),
          `$vpnAdapter = ${vpnMatchExpr}`,
          'if ($vpnAdapter -and $hsAdapter) {',
          '  Set-NetIPInterface -InterfaceIndex $hsAdapter.ifIndex -Forwarding Enabled -ErrorAction SilentlyContinue',
          '  Set-NetIPInterface -InterfaceIndex $vpnAdapter.ifIndex -Forwarding Enabled -ErrorAction SilentlyContinue',
          '  Write-Host ("Isolated VPN channel active for Hotspot: " + $vpnAdapter.Name + " (PC main network untouched)")',
          '} else {',
          '  Write-Warning "Active VPN adapter not found. Connect a VPN adapter or switch Hotspot channel to Tor / sing-box."',
          '}',
          ''
        );
      } else {
        const protoLabel = cfg.vpnSource === 'tor' ? 'Tor (Onion + TLS)' : 'sing-box (VLESS+Reality / Hysteria 2 / TUIC)';
        lines.push(
          `# STAGE 2 (Isolated Encrypted Proxy/VPN Channel): Verify local ${protoLabel} on 127.0.0.1:${httpPort} (PC system proxy stays OFF)`,
          '$tunnelReady = $false',
          'try {',
          '  $tc = New-Object System.Net.Sockets.TcpClient',
          `  $iar = $tc.BeginConnect('127.0.0.1', ${httpPort}, $null, $null)`,
          '  if ($iar.AsyncWaitHandle.WaitOne(800, $false) -and $tc.Connected) { $tunnelReady = $true }',
          '  $tc.Close()',
          '} catch {}',
          'if (-not $tunnelReady) {',
          `  Write-Warning "Local encrypted tunnel on 127.0.0.1:${httpPort} is not listening yet. Start it in split/isolated mode (without changing Windows system proxy)."`,
          '}',
          `try { cmd /c "netsh interface portproxy delete v4tov4 listenaddress=$actualGw listenport=${httpPort}" 2>nul | Out-Null } catch {}`,
          `try { cmd /c "netsh interface portproxy add v4tov4 listenaddress=$actualGw listenport=${httpPort} connectaddress=127.0.0.1 connectport=${httpPort}" 2>nul | Out-Null } catch {}`,
          ...(cfg.vpnSource === 'tor'
            ? [
                `try { cmd /c "netsh interface portproxy delete v4tov4 listenaddress=$actualGw listenport=${socksPort}" 2>nul | Out-Null } catch {}`,
                `try { cmd /c "netsh interface portproxy add v4tov4 listenaddress=$actualGw listenport=${socksPort} connectaddress=127.0.0.1 connectport=${socksPort}" 2>nul | Out-Null } catch {}`,
              ]
            : []),
          "Remove-NetFirewallRule -DisplayName 'ANM-Hotspot-VPN-Proxy' -ErrorAction SilentlyContinue",
          'try {',
          `  New-NetFirewallRule -DisplayName 'ANM-Hotspot-VPN-Proxy' -Direction Inbound -Action Allow -Protocol TCP -LocalAddress $actualGw -LocalPort ${cfg.vpnSource === 'tor' ? `@(${httpPort},${socksPort})` : `${httpPort}`} -RemoteAddress $actualSubnet -ErrorAction SilentlyContinue | Out-Null`,
          '} catch {}',
          `Write-Host ("Isolated encrypted Wi-Fi proxy ready: HTTP " + $actualGw + ":${httpPort}${cfg.vpnSource === 'tor' ? ` | SOCKS5 " + $actualGw + ":${socksPort}` : ''} (PC main network untouched)")`,
          ''
        );
      }
    }

    if (cfg.maxSecurity) {
      lines.push(
        '# STAGE 2b (Hotspot-ONLY Protection & Encryption): Block ONLY other PC LAN subnets — NEVER block $actualGw or DHCP/DNS!',
        "Get-NetFirewallRule -DisplayName 'ANM-Hotspot-MaxSec*' -ErrorAction SilentlyContinue | Remove-NetFirewallRule -ErrorAction SilentlyContinue",
        'try {',
        '  $pcLanSubnets = @()',
        '  $otherIps = Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue | Where-Object {',
        "    $_.IPAddress -ne $actualGw -and $_.IPAddress -notlike '127.*' -and $_.IPAddress -notlike '169.254.*' -and ($null -eq $hsAdapter -or $_.InterfaceIndex -ne $hsAdapter.ifIndex)",
        '  }',
        '  foreach ($o in $otherIps) {',
        "    $subNet = (($o.IPAddress -split '\\.')[0..2] -join '.') + '.0/24'",
        '    if ($subNet -ne $actualSubnet -and ($pcLanSubnets -notcontains $subNet)) { $pcLanSubnets += $subNet }',
        '  }',
        '  if ($hsAdapter) {',
        "    New-NetFirewallRule -DisplayName 'ANM-Hotspot-MaxSec-DHCP-Allow' -Direction Inbound -Action Allow -InterfaceAlias $hsAdapter.Name -Protocol UDP -LocalPort @(67,68) -ErrorAction SilentlyContinue | Out-Null",
        `    New-NetFirewallRule -DisplayName 'ANM-Hotspot-MaxSec-DNS-Allow' -Direction Outbound -Action Allow -InterfaceAlias $hsAdapter.Name -Protocol UDP -RemotePort 53 -RemoteAddress @('${dns1}','${dns2}',$actualGw) -ErrorAction SilentlyContinue | Out-Null`,
        '    if ($pcLanSubnets.Count -gt 0) {',
        "      New-NetFirewallRule -DisplayName 'ANM-Hotspot-MaxSec-LAN-Isolate' -Direction Inbound -Action Block -InterfaceAlias $hsAdapter.Name -RemoteAddress $actualSubnet -LocalAddress $pcLanSubnets -ErrorAction SilentlyContinue | Out-Null",
        "      New-NetFirewallRule -DisplayName 'ANM-Hotspot-MaxSec-PC-DNS-Block' -Direction Outbound -Action Block -InterfaceAlias $hsAdapter.Name -Protocol UDP -RemotePort 53 -RemoteAddress $pcLanSubnets -ErrorAction SilentlyContinue | Out-Null",
        '    }',
        '  } elseif ($pcLanSubnets.Count -gt 0) {',
        "    New-NetFirewallRule -DisplayName 'ANM-Hotspot-MaxSec-LAN-Isolate' -Direction Inbound -Action Block -RemoteAddress $actualSubnet -LocalAddress $pcLanSubnets -ErrorAction SilentlyContinue | Out-Null",
        '  }',
        '} catch {}',
        ''
      );
    }

    lines.push(
      "if ($mgr.TetheringOperationalState.ToString() -ne 'On') { throw 'Hotspot stopped unexpectedly after configuration.' }",
      '$liveSsid = $mgr.GetCurrentAccessPointConfiguration().Ssid',
      'Write-Host ("Wi-Fi Hotspot active and visible! SSID: " + $liveSsid + " | Gateway: " + $actualGw + " | PC main network: UNTOUCHED")'
    );

    const stopLines: string[] = [
      '#Requires -RunAsAdministrator',
      '# Stop Wi-Fi Hotspot & Clean Rollback (Gateway, Proxy, Max Security Firewall Rules)',
      "$ErrorActionPreference = 'Continue'",
      'Add-Type -AssemblyName System.Runtime.WindowsRuntime',
      '$asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq \'AsTask\' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq \'IAsyncOperation`1\' })[0]',
      '[Windows.Networking.Connectivity.NetworkInformation, Windows.Networking.Connectivity, ContentType=WindowsRuntime] | Out-Null',
      '[Windows.Networking.NetworkOperators.NetworkOperatorTetheringManager, Windows.Networking.NetworkOperators, ContentType=WindowsRuntime] | Out-Null',
      '$profile = [Windows.Networking.Connectivity.NetworkInformation]::GetInternetConnectionProfile()',
      'if (-not $profile) { $profile = [Windows.Networking.Connectivity.NetworkInformation]::GetConnectionProfiles() | Select-Object -First 1 }',
      'if ($profile) {',
      '  $mgr = [Windows.Networking.NetworkOperators.NetworkOperatorTetheringManager]::CreateFromConnectionProfile($profile)',
      "  if ($mgr.TetheringOperationalState.ToString() -eq 'On') {",
      '    $op = $mgr.StopTetheringAsync()',
      '    $t = $asTaskGeneric.MakeGenericMethod([Windows.Networking.NetworkOperators.NetworkOperatorTetheringOperationResult]).Invoke($null, @($op))',
      '    $t.Wait()',
      '  }',
      '}',
      `netsh interface portproxy delete v4tov4 listenaddress=${gw} listenport=${httpPort} 2>$null | Out-Null`,
      `netsh interface portproxy delete v4tov4 listenaddress=${gw} listenport=${socksPort} 2>$null | Out-Null`,
      `netsh interface portproxy delete v4tov4 listenaddress=192.168.137.1 listenport=${httpPort} 2>$null | Out-Null`,
      `netsh interface portproxy delete v4tov4 listenaddress=192.168.137.1 listenport=${socksPort} 2>$null | Out-Null`,
      "Get-NetFirewallRule -DisplayName 'ANM-Hotspot-*' -ErrorAction SilentlyContinue | Remove-NetFirewallRule -ErrorAction SilentlyContinue",
      "Remove-NetNat -Name 'ANM-Hotspot-VPN-NAT' -Confirm:$false -ErrorAction SilentlyContinue",
      "$icsKey = 'HKLM:\\SYSTEM\\CurrentControlSet\\Services\\SharedAccess\\Parameters'",
      'if (Test-Path $icsKey) {',
      "  $orig = (Get-ItemProperty -Path $icsKey -Name AnmOrigScopeAddress -ErrorAction SilentlyContinue).AnmOrigScopeAddress",
      "  if (-not $orig) { $orig = '192.168.137.1' }",
      '  Set-ItemProperty -Path $icsKey -Name ScopeAddress -Value $orig -Type String -ErrorAction SilentlyContinue',
      '  Set-ItemProperty -Path $icsKey -Name ScopeAddressBackup -Value $orig -Type String -ErrorAction SilentlyContinue',
      '}',
      'Write-Host "Hotspot stopped and all firewall/gateway rules restored."',
    ];

    return {
      start: lines.join('\n'),
      stop: stopLines.join('\n'),
      startFilename: 'start_vpn_hotspot.ps1',
      stopFilename: 'stop_vpn_hotspot.ps1',
    };
  }

  if (targetOS === 'linux') {
    const shSsid = sanitizeShellSingle(ssid);
    const shPass = sanitizeShellSingle(pass);
    const shWifi = sanitizeShellSingle(wifiAdapter === 'Wi-Fi' ? 'wlan0' : wifiAdapter);
    const shVpn = sanitizeShellSingle(vpnAdapter || 'tun0');
    const bandFlag = cfg.band === '5ghz' ? ' band a' : cfg.band === '2.4ghz' ? ' band bg' : '';

    const start = [
      '#!/usr/bin/env bash',
      '# Advanced Network Master — Linux Wi-Fi Hotspot over VPN (Dedicated Gateway ONLY for Hotspot)',
      'set -euo pipefail',
      `WIFI_IF='${shWifi}'`,
      `VPN_IF='${shVpn}'`,
      `HS_GW='${gw}/${cidr}'`,
      `HS_NET='${netCidr}'`,
      '',
      '# 1. Create dedicated Wi-Fi Hotspot profile with isolated subnet',
      `sudo nmcli connection delete 'ANM-VPN-Hotspot' 2>/dev/null || true`,
      `sudo nmcli device wifi hotspot ifname "$WIFI_IF" con-name 'ANM-VPN-Hotspot' ssid '${shSsid}' password '${shPass}'${bandFlag}`,
      `sudo nmcli connection modify 'ANM-VPN-Hotspot' ipv4.method shared ipv4.addresses "$HS_GW" ipv4.dns '${dns1} ${dns2}'`,
      `sudo nmcli connection up 'ANM-VPN-Hotspot'`,
      '',
      ...(cfg.routeViaVpn
        ? [
            '# 2. Route ONLY Hotspot subnet through VPN interface (main PC default gateway stays untouched)',
            'sudo sysctl -w net.ipv4.ip_forward=1 >/dev/null',
            'sudo ip route replace default dev "$VPN_IF" table 210',
            'sudo ip rule del from "$HS_NET" lookup 210 2>/dev/null || true',
            'sudo ip rule add from "$HS_NET" lookup 210 priority 100',
            'sudo iptables -t nat -C POSTROUTING -s "$HS_NET" -o "$VPN_IF" -j MASQUERADE 2>/dev/null || sudo iptables -t nat -A POSTROUTING -s "$HS_NET" -o "$VPN_IF" -j MASQUERADE',
            'sudo iptables -C FORWARD -i "$WIFI_IF" -o "$VPN_IF" -s "$HS_NET" -j ACCEPT 2>/dev/null || sudo iptables -A FORWARD -i "$WIFI_IF" -o "$VPN_IF" -s "$HS_NET" -j ACCEPT',
            'sudo iptables -C FORWARD -i "$VPN_IF" -o "$WIFI_IF" -d "$HS_NET" -m state --state RELATED,ESTABLISHED -j ACCEPT 2>/dev/null || sudo iptables -A FORWARD -i "$VPN_IF" -o "$WIFI_IF" -d "$HS_NET" -m state --state RELATED,ESTABLISHED -j ACCEPT',
            ...(cfg.maxSecurity
              ? [
                  '# 3. Hotspot-only LAN isolation & DNS leak guard (PC main network untouched)',
                  'sudo iptables -C FORWARD -i "$WIFI_IF" -s "$HS_NET" -d 192.168.0.0/16 -j DROP 2>/dev/null || sudo iptables -I FORWARD 1 -i "$WIFI_IF" -s "$HS_NET" -d 192.168.0.0/16 -j DROP',
                  'sudo iptables -C FORWARD -i "$WIFI_IF" -s "$HS_NET" -d 10.0.0.0/8 -j DROP 2>/dev/null || sudo iptables -I FORWARD 1 -i "$WIFI_IF" -s "$HS_NET" -d 10.0.0.0/8 -j DROP',
                  'sudo iptables -C FORWARD -i "$WIFI_IF" -s "$HS_NET" ! -o "$VPN_IF" -j DROP 2>/dev/null || sudo iptables -A FORWARD -i "$WIFI_IF" -s "$HS_NET" ! -o "$VPN_IF" -j DROP',
                ]
              : []),
          ]
        : []),
      `echo "Wi-Fi Hotspot '${shSsid}' active on dedicated gateway ${gw}/${cidr} (PC main network untouched)"`,
    ].join('\n');

    const stop = [
      '#!/usr/bin/env bash',
      'set -euo pipefail',
      `HS_NET='${netCidr}'`,
      `VPN_IF='${shVpn}'`,
      `WIFI_IF='${shWifi}'`,
      `sudo nmcli connection down 'ANM-VPN-Hotspot' 2>/dev/null || true`,
      `sudo nmcli connection delete 'ANM-VPN-Hotspot' 2>/dev/null || true`,
      'sudo ip rule del from "$HS_NET" lookup 210 2>/dev/null || true',
      'sudo ip route flush table 210 2>/dev/null || true',
      'sudo iptables -t nat -D POSTROUTING -s "$HS_NET" -o "$VPN_IF" -j MASQUERADE 2>/dev/null || true',
      'sudo iptables -D FORWARD -i "$WIFI_IF" -o "$VPN_IF" -s "$HS_NET" -j ACCEPT 2>/dev/null || true',
      'echo "Hotspot stopped and dedicated routing table 210 cleaned."',
    ].join('\n');

    return {
      start,
      stop,
      startFilename: 'start_vpn_hotspot.sh',
      stopFilename: 'stop_vpn_hotspot.sh',
    };
  }

  // macOS
  const shVpn = sanitizeShellSingle(vpnAdapter || 'utun3');
  const start = [
    '#!/usr/bin/env bash',
    '# Advanced Network Master — macOS Wi-Fi Hotspot over VPN (Dedicated Hotspot Subnet NAT)',
    '# 1. Enable System Settings -> General -> Sharing -> Internet Sharing (Share from VPN to Wi-Fi)',
    `# 2. Apply dedicated NAT rule scoped ONLY to Hotspot subnet ${netCidr} -> ${shVpn}:`,
    'sudo sysctl -w net.inet.ip.forwarding=1',
    `printf 'nat on ${shVpn} from ${netCidr} to any -> (${shVpn})\\n' | sudo pfctl -a com.anm.hotspot -f -`,
    'sudo pfctl -e 2>/dev/null || true',
    `echo "Scoped Hotspot NAT active for ${netCidr} via ${shVpn}"`,
  ].join('\n');

  const stop = [
    '#!/usr/bin/env bash',
    'sudo pfctl -a com.anm.hotspot -F all 2>/dev/null || true',
    'echo "Hotspot NAT anchor cleared."',
  ].join('\n');

  return {
    start,
    stop,
    startFilename: 'start_vpn_hotspot_macos.sh',
    stopFilename: 'stop_vpn_hotspot_macos.sh',
  };
}
