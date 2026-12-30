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
      '# STAGE 1: AUTO-PROVISION ALL WINDOWS 11 (incl. 25H2 Build 26200) HOTSPOT PREREQUISITES',
      '# PC main LAN / Gateway / DNS / WinINET / WinHTTP Proxy remain 100% UNTOUCHED.',
      '$script:wfdEnabledNow = $false',
      '$script:physWifi = $null',
      "$script:wlanApiInfo = 'NotRun'",
      "$script:wfdPnpInfo = 'Unknown'",
      "$script:airplaneMode = '0'",
      '$script:activeMgr = $null',
      "$script:chosenProfName = 'None'",
      "$script:lastAddErr = ''",
      '$script:tetherProfiles = @()',
      'function Clear-StaleIcsBindings {',
      '  try {',
      '    $hnet = New-Object -ComObject HNetCfg.HNetShare',
      '    foreach ($conn in $hnet.EnumEveryConnection) {',
      '      try {',
      '        $sc = $hnet.INetSharingConfigurationForINetConnection($conn)',
      '        if ($sc -and $sc.SharingEnabled) { $sc.DisableSharing() }',
      '      } catch {}',
      '    }',
      '    try { [System.Runtime.InteropServices.Marshal]::ReleaseComObject($hnet) | Out-Null } catch {}',
      '  } catch {}',
      '}',
      'function Invoke-HotspotAutoProvision($runScan) {',
      '  try {',
      '    # 1. Clean non-standard SharedAccess\\Enabled value if present; configure icssvc idle timeout & unblock policies',
      "    $legacySaKey = 'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\SharedAccess'",
      '    if (Test-Path $legacySaKey) {',
      "      if ($null -ne (Get-ItemProperty -Path $legacySaKey -Name 'Enabled' -ErrorAction SilentlyContinue).Enabled) {",
      "        Remove-ItemProperty -Path $legacySaKey -Name 'Enabled' -ErrorAction SilentlyContinue",
      '      }',
      '    }',
      "    $icsSetKey = 'HKLM:\\SYSTEM\\CurrentControlSet\\Services\\icssvc\\Settings'",
      '    if (-not (Test-Path $icsSetKey)) { New-Item -Path $icsSetKey -Force -ErrorAction SilentlyContinue | Out-Null }',
      "    Set-ItemProperty -Path $icsSetKey -Name 'PeerlessTimeoutEnabled' -Value 0 -Type DWord -ErrorAction SilentlyContinue",
      "    Set-ItemProperty -Path $icsSetKey -Name 'PeerlessTimeout' -Value 120 -Type DWord -ErrorAction SilentlyContinue",
      "    $ncPol = 'HKLM:\\SOFTWARE\\Policies\\Microsoft\\Windows\\NetworkConnections'",
      '    if (Test-Path $ncPol) {',
      "      $blk = (Get-ItemProperty -Path $ncPol -Name 'NC_ShowSharedAccessUI' -ErrorAction SilentlyContinue).NC_ShowSharedAccessUI",
      "      if ($null -ne $blk -and [int]$blk -eq 0) { Remove-ItemProperty -Path $ncPol -Name 'NC_ShowSharedAccessUI' -ErrorAction SilentlyContinue }",
      '    }',
      "    $ncsiPol = 'HKLM:\\SOFTWARE\\Policies\\Microsoft\\Windows\\NetworkConnectivityStatusIndicator'",
      '    if (Test-Path $ncsiPol) {',
      "      $blk2 = (Get-ItemProperty -Path $ncsiPol -Name 'FBlockDefaultNetworkSharing' -ErrorAction SilentlyContinue).FBlockDefaultNetworkSharing",
      "      if ($null -ne $blk2 -and [int]$blk2 -ne 0) { Set-ItemProperty -Path $ncsiPol -Name 'FBlockDefaultNetworkSharing' -Value 0 -Type DWord -ErrorAction SilentlyContinue }",
      '    }',
      "    $apKey = 'HKLM:\\SYSTEM\\CurrentControlSet\\Control\\RadioManagement\\SystemRadioState'",
      '    if (Test-Path $apKey) {',
      "      $apVal = (Get-ItemProperty -Path $apKey -ErrorAction SilentlyContinue).'(default)'",
      '      if ($null -ne $apVal) { $script:airplaneMode = $apVal.ToString() }',
      '    }',
      '    # 2. Ensure required services are enabled & running (Intel 7260 requires SharedAccess ready on Attempt 1)',
      "    foreach ($svcName in @('WlanSvc', 'RmSvc', 'WdiServiceHost', 'BFE', 'MpsSvc', 'iphlpsvc', 'SharedAccess', 'icssvc')) {",
      '      $svc = Get-Service -Name $svcName -ErrorAction SilentlyContinue',
      '      if ($svc) {',
      "        if ($svc.StartType.ToString() -eq 'Disabled') { Set-Service -Name $svcName -StartupType Manual -ErrorAction SilentlyContinue }",
      '      }',
      '    }',
      "    Set-Service -Name 'WlanSvc' -StartupType Automatic -ErrorAction SilentlyContinue",
      "    foreach ($coreSvc in @('WlanSvc', 'RmSvc', 'WdiServiceHost', 'BFE', 'MpsSvc', 'iphlpsvc', 'SharedAccess')) {",
      "      if ((Get-Service -Name $coreSvc -ErrorAction SilentlyContinue).Status -ne 'Running') { Start-Service -Name $coreSvc -ErrorAction SilentlyContinue }",
      '    }',
      '    # 3. Only re-enable PRESENT disabled Wi-Fi Direct / Wi-Fi PnP devices (non-present Unknown devices are normal standby)',
      "    $wfdDevs = Get-PnpDevice -Class Net -ErrorAction SilentlyContinue | Where-Object { $_.FriendlyName -match 'Wi-Fi Direct|Hosted Network|Wi-Fi|Wireless|WLAN|802\\.11' }",
      '    $wfdStates = @()',
      '    foreach ($dev in $wfdDevs) {',
      '      $isPres = [bool]$dev.Present',
      "      if ($isPres -and ($dev.ConfigManagerErrorCode -eq 22 -or $dev.Status -eq 'Error')) {",
      '        Enable-PnpDevice -InstanceId $dev.InstanceId -Confirm:$false -ErrorAction SilentlyContinue',
      '        $script:wfdEnabledNow = $true',
      '      }',
      "      if ($dev.FriendlyName -match 'Wi-Fi Direct') { $wfdStates += ($dev.Status + ':' + $(if ($isPres) { 'P' } else { 'NP' })) }",
      '    }',
      "    $script:wfdPnpInfo = if ($wfdStates.Count -gt 0) { ($wfdStates -join ',') } else { 'NoWfdDev' }",
      "    $hidAdaps = Get-NetAdapter -IncludeHidden -ErrorAction SilentlyContinue | Where-Object { ($_.InterfaceDescription -match 'Wi-Fi Direct|Hosted Network|Wi-Fi|Wireless|WLAN|802\\.11' -or $_.Name -match 'Wi-Fi|WLAN') -and $_.Status -eq 'Disabled' }",
      '    foreach ($ha in $hidAdaps) {',
      '      Enable-NetAdapter -Name $ha.Name -Confirm:$false -ErrorAction SilentlyContinue',
      '      $script:wfdEnabledNow = $true',
      '    }',
      '    # 4. Wake physical Wi-Fi NIC out of D3 sleep & enable WlanSvc autoconfig',
      `    $script:physWifi = Get-NetAdapter -Name '${psWifi}' -ErrorAction SilentlyContinue`,
      "    if (-not $script:physWifi) { $script:physWifi = Get-NetAdapter -Physical -ErrorAction SilentlyContinue | Where-Object { $_.InterfaceDescription -match 'Wi-Fi|Wireless|802\\.11|WLAN' -or $_.Name -match 'Wi-Fi|WLAN' } | Select-Object -First 1 }",
      '    if ($script:physWifi) {',
      "      if ($script:physWifi.Status -eq 'Disabled') { Enable-NetAdapter -Name $script:physWifi.Name -Confirm:$false -ErrorAction SilentlyContinue; $script:wfdEnabledNow = $true; Start-Sleep -Seconds 2 }",
      '      Set-NetAdapterPowerManagement -Name $script:physWifi.Name -AllowComputerToTurnOffDevice Disabled -ErrorAction SilentlyContinue',
      "      $q34 = [char]34; try { cmd /c ('netsh wlan set autoconfig enabled=yes interface=' + $q34 + $script:physWifi.Name + $q34) 2>nul | Out-Null } catch {}",
      '    }',
      '    if ($runScan) { try { cmd /c "netsh wlan show networks" 2>nul | Out-Null; Start-Sleep -Milliseconds 1200 } catch {} }',
      '    if ($script:wfdEnabledNow) { Start-Sleep -Seconds 2 }',
      '  } catch {}',
      '}',
      'function Wake-WlanApiRadio($doScan) {',
      '  try {',
      "    if (-not ('AnmWlanRadioHelper' -as [type])) {",
      "      $wlanSrc = @'",
      'using System;',
      'using System.Runtime.InteropServices;',
      'public static class AnmWlanRadioHelper {',
      '  [StructLayout(LayoutKind.Sequential)]',
      '  struct WLAN_PHY_RADIO_STATE { public uint dwPhyIndex; public uint dot11SoftwareRadioState; public uint dot11HardwareRadioState; }',
      '  [DllImport("wlanapi.dll")] static extern uint WlanOpenHandle(uint v, IntPtr r, out uint nv, out IntPtr h);',
      '  [DllImport("wlanapi.dll")] static extern uint WlanCloseHandle(IntPtr h, IntPtr r);',
      '  [DllImport("wlanapi.dll")] static extern uint WlanEnumInterfaces(IntPtr h, IntPtr r, out IntPtr p);',
      '  [DllImport("wlanapi.dll")] static extern void WlanFreeMemory(IntPtr p);',
      '  [DllImport("wlanapi.dll")] static extern uint WlanQueryInterface(IntPtr h, ref Guid g, int op, IntPtr r, out uint sz, out IntPtr d, IntPtr vt);',
      '  [DllImport("wlanapi.dll")] static extern uint WlanSetInterface(IntPtr h, ref Guid g, int op, uint sz, ref WLAN_PHY_RADIO_STATE d, IntPtr r);',
      '  [DllImport("wlanapi.dll")] static extern uint WlanScan(IntPtr h, ref Guid g, IntPtr s, IntPtr ie, IntPtr r);',
      '  public static string WakeAll(bool triggerScan) {',
      '    IntPtr h = IntPtr.Zero; IntPtr lp = IntPtr.Zero;',
      '    try {',
      '      uint nv; uint rc = WlanOpenHandle(2, IntPtr.Zero, out nv, out h);',
      '      if (rc != 0) return "OpenErr:" + rc;',
      '      rc = WlanEnumInterfaces(h, IntPtr.Zero, out lp);',
      '      if (rc != 0 || lp == IntPtr.Zero) return "EnumErr:" + rc;',
      '      int cnt = Marshal.ReadInt32(lp, 0); if (cnt <= 0) return "Ifs:0";',
      '      int setOk = 0; int hwOff = 0; int swOff = 0; int scanOk = 0;',
      '      for (int i = 0; i < cnt; i++) {',
      '        IntPtr ip = new IntPtr(lp.ToInt64() + 8 + (long)i * 532);',
      '        byte[] gb = new byte[16]; Marshal.Copy(ip, gb, 0, 16); Guid g = new Guid(gb);',
      '        int phys = 4; IntPtr qp = IntPtr.Zero; uint qsz = 0; int ifSwOff = 0;',
      '        if (WlanQueryInterface(h, ref g, 4, IntPtr.Zero, out qsz, out qp, IntPtr.Zero) == 0 && qp != IntPtr.Zero) {',
      '          try {',
      '            int n = Marshal.ReadInt32(qp, 0); if (n > 0 && n <= 16) phys = n;',
      '            if (qsz >= (uint)(4 + phys * 12)) {',
      '              for (int p = 0; p < phys; p++) {',
      '                if (Marshal.ReadInt32(qp, 4 + p * 12 + 4) == 2) { swOff++; ifSwOff++; }',
      '                if (Marshal.ReadInt32(qp, 4 + p * 12 + 8) == 2) hwOff++;',
      '              }',
      '            }',
      '          } finally { WlanFreeMemory(qp); }',
      '        }',
      '        if (ifSwOff > 0 || triggerScan) {',
      '          for (uint p = 0; p < (uint)phys; p++) {',
      '            WLAN_PHY_RADIO_STATE st = new WLAN_PHY_RADIO_STATE(); st.dwPhyIndex = p; st.dot11SoftwareRadioState = 1; st.dot11HardwareRadioState = 0;',
      '            if (WlanSetInterface(h, ref g, 4, 12, ref st, IntPtr.Zero) == 0) setOk++;',
      '          }',
      '          if (triggerScan && WlanScan(h, ref g, IntPtr.Zero, IntPtr.Zero, IntPtr.Zero) == 0) scanOk++;',
      '        }',
      '      }',
      '      return "Ifs:" + cnt + ",SetOn:" + setOk + ",HwOff:" + hwOff + ",SwOff:" + swOff + ",Scan:" + scanOk;',
      '    } catch (Exception ex) { return "Ex:" + ex.GetType().Name; }',
      '    finally { if (lp != IntPtr.Zero) WlanFreeMemory(lp); if (h != IntPtr.Zero) WlanCloseHandle(h, IntPtr.Zero); }',
      '  }',
      '}',
      "'@",
      '      Add-Type -TypeDefinition $wlanSrc -ErrorAction SilentlyContinue | Out-Null',
      '    }',
      "    if ('AnmWlanRadioHelper' -as [type]) { $script:wlanApiInfo = [AnmWlanRadioHelper]::WakeAll([bool]$doScan) }",
      '    if ($doScan) { Start-Sleep -Milliseconds 1500 }',
      "  } catch { $script:wlanApiInfo = 'WlanApiErr' }",
      '}',
      'Invoke-HotspotAutoProvision $false',
      'Wake-WlanApiRadio $false',
      '',
    ];

    const targetScopeLit = cfg.dedicatedGatewayOnly ? gw : '192.168.137.1';
    lines.push(
      '# Sync SharedAccess\\Parameters ScopeAddress (auto-restores 192.168.137.1 if stale custom IP remained from earlier runs)',
      "$icsKey = 'HKLM:\\SYSTEM\\CurrentControlSet\\Services\\SharedAccess\\Parameters'",
      '$needIcsRestart = $script:wfdEnabledNow',
      `$targetScope = '${targetScopeLit}'`,
      'if (Test-Path $icsKey) {',
      '  $curScope = (Get-ItemProperty -Path $icsKey -Name ScopeAddress -ErrorAction SilentlyContinue).ScopeAddress',
      "  if ($targetScope -ne '192.168.137.1') {",
      '    if ($curScope -and -not (Get-ItemProperty -Path $icsKey -Name AnmOrigScopeAddress -ErrorAction SilentlyContinue).AnmOrigScopeAddress) {',
      '      Set-ItemProperty -Path $icsKey -Name AnmOrigScopeAddress -Value $curScope -Type String -ErrorAction SilentlyContinue',
      '    }',
      '    if ($curScope -ne $targetScope) {',
      '      Set-ItemProperty -Path $icsKey -Name ScopeAddress -Value $targetScope -Type String -ErrorAction SilentlyContinue',
      '      Set-ItemProperty -Path $icsKey -Name ScopeAddressBackup -Value $targetScope -Type String -ErrorAction SilentlyContinue',
      '      $needIcsRestart = $true',
      '    }',
      "  } elseif ($curScope -and $curScope -ne '192.168.137.1') {",
      "    Set-ItemProperty -Path $icsKey -Name ScopeAddress -Value '192.168.137.1' -Type String -ErrorAction SilentlyContinue",
      "    Set-ItemProperty -Path $icsKey -Name ScopeAddressBackup -Value '192.168.137.1' -Type String -ErrorAction SilentlyContinue",
      "    $curDhcp = (Get-ItemProperty -Path $icsKey -Name StandaloneDhcpAddress -ErrorAction SilentlyContinue).StandaloneDhcpAddress",
      "    if ($curDhcp -and $curDhcp -ne '192.168.137.1') { Set-ItemProperty -Path $icsKey -Name StandaloneDhcpAddress -Value '192.168.137.1' -Type String -ErrorAction SilentlyContinue }",
      '    $needIcsRestart = $true',
      '  }',
      '}',
      "if ($needIcsRestart) { Stop-Service -Name 'SharedAccess' -Force -ErrorAction SilentlyContinue; Restart-Service -Name 'icssvc' -Force -ErrorAction SilentlyContinue; Start-Sleep -Milliseconds 1800 }",
      "elseif ((Get-Service -Name 'icssvc' -ErrorAction SilentlyContinue).Status -ne 'Running') { Start-Service -Name 'icssvc' -ErrorAction SilentlyContinue; Start-Sleep -Milliseconds 900 }",
      ''
    );

    lines.push(
      '# STAGE 3 (SoftAP Setup): Auto-wake Wi-Fi Radio + Self-Healing WinRT Mobile Hotspot Start',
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
      '[Windows.Networking.Connectivity.NetworkInformation, Windows.Networking.Connectivity, ContentType=WindowsRuntime] | Out-Null',
      '[Windows.Networking.NetworkOperators.NetworkOperatorTetheringManager, Windows.Networking.NetworkOperators, ContentType=WindowsRuntime] | Out-Null',
      '[Windows.Networking.NetworkOperators.NetworkOperatorTetheringOperationResult, Windows.Networking.NetworkOperators, ContentType=WindowsRuntime] | Out-Null',
      '[Windows.Networking.NetworkOperators.TetheringWiFiBand, Windows.Networking.NetworkOperators, ContentType=WindowsRuntime] | Out-Null',
      "$script:lastCap = 'None'",
      'function Get-TetheringManagerAndProfile($profIndex) {',
      '  $candidates = @()',
      '  $inetProf = [Windows.Networking.Connectivity.NetworkInformation]::GetInternetConnectionProfile()',
      '  if ($inetProf) { $candidates += $inetProf }',
      "  $allProfs = [Windows.Networking.Connectivity.NetworkInformation]::GetConnectionProfiles()",
      "  foreach ($p in $allProfs) { if ($p -and $p.GetNetworkConnectivityLevel().ToString() -eq 'InternetAccess') { $candidates += $p } }",
      "  foreach ($p in $allProfs) { if ($p -and $p.GetNetworkConnectivityLevel().ToString() -ne 'None') { $candidates += $p } }",
      '  $enabledList = @(); $seenIds = @(); $lc = \'None\'',
      '  foreach ($cand in $candidates) {',
      '    try {',
      '      $aid = if ($cand.NetworkAdapter) { $cand.NetworkAdapter.NetworkAdapterId.ToString() } else { $cand.ProfileName }',
      '      if ($seenIds -contains $aid) { continue }',
      '      $c = [Windows.Networking.NetworkOperators.NetworkOperatorTetheringManager]::GetTetheringCapabilityFromConnectionProfile($cand).ToString()',
      "      if ($lc -eq 'None' -or $c -eq 'Enabled') { $lc = $c }",
      "      if ($c -eq 'Enabled') { $seenIds += $aid; $enabledList += $cand }",
      '    } catch {}',
      '  }',
      '  $script:tetherProfiles = $enabledList',
      '  $script:lastCap = $lc',
      '  if ($enabledList.Count -eq 0) { return $null }',
      '  $pickIdx = if ($profIndex -lt $enabledList.Count) { $profIndex } else { 0 }',
      '  $prof = $enabledList[$pickIdx]',
      '  $script:chosenProfName = $prof.ProfileName',
      '  return [Windows.Networking.NetworkOperators.NetworkOperatorTetheringManager]::CreateFromConnectionProfile($prof)',
      '}',
      'function Apply-HotspotApConfig($mObj, $forceAutoBand) {',
      '  $ap = $mObj.GetCurrentAccessPointConfiguration()',
      `  $ap.Ssid = '${psSsid}'`,
      `  $ap.Passphrase = '${psPass}'`,
      '  try {',
      '    if ($forceAutoBand) {',
      '      $ap.Band = [Windows.Networking.NetworkOperators.TetheringWiFiBand]::Auto',
      '    } else {',
      `      $desiredBand = [Windows.Networking.NetworkOperators.TetheringWiFiBand]::${bandEnum}`,
      '      if ($ap.IsBandSupported($desiredBand)) { $ap.Band = $desiredBand }',
      '      elseif ($ap.IsBandSupported([Windows.Networking.NetworkOperators.TetheringWiFiBand]::Auto)) { $ap.Band = [Windows.Networking.NetworkOperators.TetheringWiFiBand]::Auto }',
      '      else { $ap.Band = [Windows.Networking.NetworkOperators.TetheringWiFiBand]::TwoPointFourGigahertz }',
      '    }',
      '    Await-WinRt ($mObj.ConfigureAccessPointAsync($ap)) $null',
      '  } catch {',
      '    try {',
      '      $ap.Band = [Windows.Networking.NetworkOperators.TetheringWiFiBand]::Auto',
      '      Await-WinRt ($mObj.ConfigureAccessPointAsync($ap)) $null',
      '    } catch {}',
      '  }',
      '}',
      'function Get-LiveTetheringState($curMgr) {',
      "  try { if ($curMgr -and $curMgr.TetheringOperationalState.ToString() -eq 'On') { $script:activeMgr = $curMgr; return 'On' } } catch {}",
      "  $lastS = 'Off'",
      '  try {',
      '    $profs = @()',
      '    $p0 = [Windows.Networking.Connectivity.NetworkInformation]::GetInternetConnectionProfile()',
      '    if ($p0) { $profs += $p0 }',
      '    $profs += [Windows.Networking.Connectivity.NetworkInformation]::GetConnectionProfiles()',
      '    foreach ($pr in $profs) {',
      '      if (-not $pr) { continue }',
      '      try {',
      '        $m2 = [Windows.Networking.NetworkOperators.NetworkOperatorTetheringManager]::CreateFromConnectionProfile($pr)',
      '        $s2 = $m2.TetheringOperationalState.ToString()',
      "        if ($s2 -eq 'On') { $script:activeMgr = $m2; return 'On' }",
      "        if ($s2 -eq 'InTransition') { $lastS = 'InTransition' }",
      '      } catch {}',
      '    }',
      '  } catch {}',
      '  return $lastS',
      '}',
      'function Wait-TetheringStable($mObj) {',
      "  $onHits = 0; $lastSeen = 'Off'",
      '  for ($chk = 0; $chk -lt 9; $chk++) {',
      '    Start-Sleep -Milliseconds 500',
      '    $lastSeen = Get-LiveTetheringState $mObj',
      "    if ($lastSeen -eq 'On') { $onHits++; if ($onHits -ge 3) { return 'On' } }",
      "    elseif ($lastSeen -eq 'Off' -and $chk -ge 3) { return 'Off' }",
      '    else { $onHits = 0 }',
      '  }',
      '  return $lastSeen',
      '}',
      'Enable-WiFiRadio',
      '$mgr = Get-TetheringManagerAndProfile 0',
      'if (-not $mgr) { throw "No active network profile found. Connect PC to Ethernet or Wi-Fi first." }',
      "if ((Get-LiveTetheringState $mgr) -eq 'On') {",
      '  Await-WinRt ($script:activeMgr.StopTetheringAsync()) ([Windows.Networking.NetworkOperators.NetworkOperatorTetheringOperationResult]) | Out-Null',
      '  Start-Sleep -Milliseconds 1200',
      '}',
      '# Attempt 1: Use configured band (2.4 GHz default — best compatibility with Intel 7260) + SharedAccess Running',
      'Apply-HotspotApConfig $mgr $false',
      "$stStr = 'Unknown'",
      '$appliedNativeOnly = $false',
      'for ($attempt = 1; $attempt -le 3; $attempt++) {',
      '  $startRes = Await-WinRt ($mgr.StartTetheringAsync()) ([Windows.Networking.NetworkOperators.NetworkOperatorTetheringOperationResult])',
      '  $stStr = $startRes.Status.ToString()',
      '  try { if ($startRes.AdditionalErrorMessage) { $script:lastAddErr = $startRes.AdditionalErrorMessage.ToString() } } catch {}',
      "  if ($stStr -eq 'Success' -or (Get-LiveTetheringState $mgr) -eq 'On') {",
      '    $stableSt = Wait-TetheringStable $mgr',
      "    if ($stableSt -eq 'On') { $stStr = 'Success'; $mgr = $script:activeMgr; break }",
      "    $stStr = 'StoppedAfterStart'",
      '    if ($attempt -eq 1) {',
      '      Clear-StaleIcsBindings',
      "      Stop-Service -Name 'icssvc' -Force -ErrorAction SilentlyContinue; Stop-Service -Name 'SharedAccess' -Force -ErrorAction SilentlyContinue",
      "      Remove-ItemProperty -Path 'HKLM:\\SYSTEM\\CurrentControlSet\\Services\\WlanSvc\\Parameters' -Name 'HostedNetworkSettings' -ErrorAction SilentlyContinue",
      "      Start-Sleep -Milliseconds 1200; Start-Service -Name 'icssvc' -ErrorAction SilentlyContinue; Start-Sleep -Milliseconds 2200",
      '      $freshMgr = Get-TetheringManagerAndProfile 0; if ($freshMgr) { $mgr = $freshMgr }',
      '      Apply-HotspotApConfig $mgr $true',
      '    } elseif ($attempt -eq 2) {',
      "      Stop-Service -Name 'icssvc' -Force -ErrorAction SilentlyContinue; Start-Service -Name 'SharedAccess' -ErrorAction SilentlyContinue; Start-Sleep -Milliseconds 800; Start-Service -Name 'icssvc' -ErrorAction SilentlyContinue; Start-Sleep -Milliseconds 2000",
      '      $altIdx = if ($script:tetherProfiles.Count -gt 1) { 1 } else { 0 }',
      '      $freshMgr = Get-TetheringManagerAndProfile $altIdx; if ($freshMgr) { $mgr = $freshMgr }',
      '      $appliedNativeOnly = $true',
      '    }',
      '    continue',
      '  }',
      "  if ($stStr -eq 'WiFiDeviceOff' -or $stStr -eq 'Unknown') {",
      '    if ($attempt -eq 1) {',
      '      Invoke-HotspotAutoProvision $true; Enable-WiFiRadio; Wake-WlanApiRadio $true',
      "      Stop-Service -Name 'SharedAccess' -Force -ErrorAction SilentlyContinue; Restart-Service -Name 'icssvc' -Force -ErrorAction SilentlyContinue; Start-Sleep -Milliseconds 2500",
      '      $freshMgr = Get-TetheringManagerAndProfile 0; if ($freshMgr) { $mgr = $freshMgr }',
      '      Apply-HotspotApConfig $mgr $true',
      '    } elseif ($attempt -eq 2) {',
      '      if ($script:physWifi) {',
      "        $wifiHasDefRoute = Get-NetRoute -DestinationPrefix '0.0.0.0/0' -ErrorAction SilentlyContinue | Where-Object { $_.InterfaceIndex -eq $script:physWifi.ifIndex }",
      '        if (-not $wifiHasDefRoute) { try { Restart-NetAdapter -Name $script:physWifi.Name -Confirm:$false -ErrorAction SilentlyContinue; Start-Sleep -Seconds 3 } catch {} }',
      '      }',
      '      Invoke-HotspotAutoProvision $true; Enable-WiFiRadio; Wake-WlanApiRadio $true',
      "      Stop-Service -Name 'SharedAccess' -Force -ErrorAction SilentlyContinue; Restart-Service -Name 'icssvc' -Force -ErrorAction SilentlyContinue; Start-Sleep -Milliseconds 2500",
      '      $freshMgr = Get-TetheringManagerAndProfile 0; if ($freshMgr) { $mgr = $freshMgr }',
      '      Apply-HotspotApConfig $mgr $true',
      '    }',
      "  } elseif ($stStr -eq 'OperationInProgress') { Start-Sleep -Seconds 2; if ((Wait-TetheringStable $mgr) -eq 'On') { $stStr = 'Success'; $mgr = $script:activeMgr; break } }",
      "  elseif ($stStr -eq 'BandNotSupported') { Apply-HotspotApConfig $mgr $true; Start-Sleep -Milliseconds 1200 }",
      '  else { break }',
      '}',
      "if ($stStr -ne 'Success' -and (Get-LiveTetheringState $mgr) -ne 'On') { throw ('Failed to start Wi-Fi Hotspot: ' + $stStr + ' (Prof=' + $script:chosenProfName + ', Capability=' + $script:lastCap + ', WlanApi=' + $script:wlanApiInfo + ', Wfd=' + $script:wfdPnpInfo + ', Airplane=' + $script:airplaneMode + ', AddErr=' + $script:lastAddErr + ').') }",
      'if ($appliedNativeOnly -and $mgr) { try { Apply-HotspotApConfig $mgr $true } catch {} }',
      '',
      '# Wait for Wi-Fi Direct Virtual Adapter to come UP and read live Hotspot gateway IP (NEVER call Set-DnsClientServerAddress on ICS virtual adapter!)',
      '$actualGw = \'\'',
      '$hsAdapter = $null',
      'for ($try = 0; $try -lt 10; $try++) {',
      '  Start-Sleep -Milliseconds 700',
      "  $hsAdapter = Get-NetAdapter -IncludeHidden -ErrorAction SilentlyContinue | Where-Object { ($_.InterfaceDescription -like '*Wi-Fi Direct Virtual Adapter*' -or $_.Name -like 'Local Area Connection*') -and $_.Status -eq 'Up' } | Select-Object -First 1",
      '  if ($hsAdapter) {',
      "    $ipObj = Get-NetIPAddress -InterfaceIndex $hsAdapter.ifIndex -AddressFamily IPv4 -ErrorAction SilentlyContinue | Where-Object { $_.IPAddress -notlike '169.254.*' } | Select-Object -First 1",
      '    if ($ipObj) { $actualGw = $ipObj.IPAddress; break }',
      '  }',
      '}',
      `if (-not $actualGw) { $actualGw = '${gw}' }`,
      "$actualSubnet = (($actualGw -split '\\.')[0..2] -join '.') + '.0/24'",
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
      '$finalSt = Get-LiveTetheringState $mgr',
      "if ($finalSt -ne 'On') {",
      "  Get-NetFirewallRule -DisplayName 'ANM-Hotspot-MaxSec*' -ErrorAction SilentlyContinue | Remove-NetFirewallRule -ErrorAction SilentlyContinue",
      '  Start-Sleep -Milliseconds 900',
      '  $freshEnd = Get-TetheringManagerAndProfile 0',
      '  if ($freshEnd) { $mgr = $freshEnd; try { Await-WinRt ($mgr.StartTetheringAsync()) ([Windows.Networking.NetworkOperators.NetworkOperatorTetheringOperationResult]) | Out-Null; $finalSt = Wait-TetheringStable $mgr } catch {} }',
      '}',
      "if ($finalSt -ne 'On') { throw 'Hotspot stopped unexpectedly after configuration.' }",
      'if ($script:activeMgr) { $mgr = $script:activeMgr }',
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
      'try { cmd /c "netsh wlan stop hostednetwork" 2>nul | Out-Null } catch {}',
      'try { $hnet = New-Object -ComObject HNetCfg.HNetShare; foreach ($c in $hnet.EnumEveryConnection) { $sc = $hnet.INetSharingConfigurationForINetConnection($c); if ($sc -and $sc.SharingEnabled) { try { $sc.DisableSharing() } catch {} } }; [System.Runtime.InteropServices.Marshal]::ReleaseComObject($hnet) | Out-Null } catch {}',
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

export function buildWifiDriverUpdateScript(wifiAdapter = 'Wi-Fi'): string {
  const psWifi = sanitizePsSingle(sanitizeAdapterName(wifiAdapter) || 'Wi-Fi');
  return [
    '#Requires -RunAsAdministrator',
    '# Advanced Network Master — Wi-Fi Driver Backup, Official WHQL Update & SoftAP NDIS Optimization',
    '# Note: Windows 11 Kernel-Mode Code Signing (DSE/HVCI) blocks unsigned custom .sys kernel drivers.',
    '# This script safely backs up your original driver, checks Windows Update for signed WHQL updates,',
    '# and tunes SoftAP NDIS power/sleep properties (fully reversible via rollback_wifi_driver.ps1).',
    "$ProgressPreference = 'SilentlyContinue'",
    "$ErrorActionPreference = 'Continue'",
    '',
    `$wifi = Get-NetAdapter -Name '${psWifi}' -ErrorAction SilentlyContinue`,
    "if (-not $wifi) { $wifi = Get-NetAdapter -Physical -ErrorAction SilentlyContinue | Where-Object { $_.InterfaceDescription -match 'Wi-Fi|Wireless|802\\.11|WLAN' -or $_.Name -match 'Wi-Fi|WLAN' } | Select-Object -First 1 }",
    'if (-not $wifi) { throw "No physical Wi-Fi adapter detected." }',
    '',
    '# 1. Save immutable original driver & settings backup to %ProgramData%\\AdvancedNetworkMaster\\DriverBackup',
    "$bkDir = Join-Path $env:ProgramData 'AdvancedNetworkMaster\\DriverBackup'",
    'if (-not (Test-Path $bkDir)) { New-Item -Path $bkDir -ItemType Directory -Force | Out-Null }',
    "$metaFile = Join-Path $bkDir 'orig_meta.txt'",
    'if (-not (Test-Path $metaFile)) {',
    '  $pnpOrig = Get-CimInstance Win32_PnPSignedDriver | Where-Object { $_.DeviceID -eq $wifi.PnPDeviceID } | Select-Object -First 1',
    "  $origInf = if ($pnpOrig -and $pnpOrig.InfName) { $pnpOrig.InfName } else { '' }",
    "  $origVer = if ($pnpOrig -and $pnpOrig.DriverVersion) { $pnpOrig.DriverVersion } else { $wifi.DriverVersionString }",
    "  @('AdapterName=' + $wifi.Name, 'InterfaceDesc=' + $wifi.InterfaceDescription, 'InstanceId=' + $wifi.PnPDeviceID, 'InfName=' + $origInf, 'DriverVersion=' + $origVer) | Set-Content -Path $metaFile -Encoding UTF8",
    "  Get-NetAdapterAdvancedProperty -Name $wifi.Name -ErrorAction SilentlyContinue | Select-Object DisplayName, RegistryKeyword, RegistryValue | Export-Csv -Path (Join-Path $bkDir 'orig_advprops.csv') -NoTypeInformation -Encoding UTF8",
    "  $pm = Get-NetAdapterPowerManagement -Name $wifi.Name -ErrorAction SilentlyContinue; if ($pm) { Set-Content -Path (Join-Path $bkDir 'orig_power.txt') -Value $pm.AllowComputerToTurnOffDevice.ToString() -Encoding UTF8 }",
    "  $drvExportDir = Join-Path $bkDir 'orig_driver'",
    '  if (-not (Test-Path $drvExportDir)) { New-Item -Path $drvExportDir -ItemType Directory -Force | Out-Null }',
    "  if ($origInf -like 'oem*.inf') { & pnputil.exe /export-driver $origInf $drvExportDir }",
    '  Write-Host ("Original Wi-Fi driver backed up to: " + $bkDir)',
    '}',
    '',
    '# 2. Search Windows Update for signed WHQL Wi-Fi driver updates',
    'try {',
    '  $sess = New-Object -ComObject Microsoft.Update.Session',
    '  $sr = $sess.CreateUpdateSearcher().Search("IsInstalled=0 and Type=\'Driver\' and IsHidden=0")',
    '  $col = New-Object -ComObject Microsoft.Update.UpdateColl',
    '  foreach ($u in $sr.Updates) {',
    "    if (($u.Title + ' ' + $u.DriverModel) -match 'Wi-Fi|Wireless|WLAN|802\\.11|7260|Intel.*Net|Realtek.*88|Qualcomm.*Wireless|MediaTek.*Wi-Fi') {",
    '      if ($u.EulaAccepted -eq $false) { $u.AcceptEula() }',
    '      $col.Add($u) | Out-Null',
    '    }',
    '  }',
    '  if ($col.Count -gt 0) {',
    '    $dl = $sess.CreateUpdateDownloader(); $dl.Updates = $col; $dl.Download() | Out-Null',
    '    $inst = $sess.CreateUpdateInstaller(); $inst.Updates = $col; $ir = $inst.Install()',
    '    Write-Host ("Installed " + $col.Count + " Windows Update driver(s). RebootRequired=" + $ir.RebootRequired)',
    '  } else {',
    '    Write-Host "No newer driver pushed by Windows Update. For Intel 7260, official WHQL v18.33.17.1 is on Microsoft Update Catalog."',
    '  }',
    '} catch { Write-Warning ("Windows Update check skipped: " + $_.Exception.Message) }',
    '',
    '# 3. Safe SoftAP NDIS Driver Tuning (prevents D3 sleep / MIMO SMPS / U-APSD WiFiDeviceOff drops)',
    'Set-NetAdapterPowerManagement -Name $wifi.Name -AllowComputerToTurnOffDevice Disabled -ErrorAction SilentlyContinue',
    'foreach ($prop in (Get-NetAdapterAdvancedProperty -Name $wifi.Name -ErrorAction SilentlyContinue)) {',
    "  $dn = ($prop.DisplayName + ' ' + $prop.RegistryKeyword)",
    "  if ($dn -match 'MIMO Power Save|MIMOPowerSaveMode') { $v = $prop.ValidDisplayValues | Where-Object { $_ -match 'No SMPS|Disabled' } | Select-Object -First 1; if ($v) { Set-NetAdapterAdvancedProperty -Name $wifi.Name -DisplayName $prop.DisplayName -DisplayValue $v -NoRestart -ErrorAction SilentlyContinue } }",
    "  elseif ($dn -match 'U-APSD|uAPSDSupport|Packet Coalescing|PacketCoalescing') { $v = $prop.ValidDisplayValues | Where-Object { $_ -match 'Disabled|Off' } | Select-Object -First 1; if ($v) { Set-NetAdapterAdvancedProperty -Name $wifi.Name -DisplayName $prop.DisplayName -DisplayValue $v -NoRestart -ErrorAction SilentlyContinue } }",
    "  elseif ($dn -match 'Throughput Booster|ThroughputBooster') { $v = $prop.ValidDisplayValues | Where-Object { $_ -match 'Enabled|On' } | Select-Object -First 1; if ($v) { Set-NetAdapterAdvancedProperty -Name $wifi.Name -DisplayName $prop.DisplayName -DisplayValue $v -NoRestart -ErrorAction SilentlyContinue } }",
    '}',
    'netsh wlan set hostednetwork mode=allow 2>$null | Out-Null',
    'pnputil.exe /scan-devices | Out-Null',
    'Restart-NetAdapter -Name $wifi.Name -Confirm:$false -ErrorAction SilentlyContinue',
    'Write-Host ("Wi-Fi driver optimization complete for: " + $wifi.InterfaceDescription)',
  ].join('\n');
}

export function buildWifiDriverRollbackScript(wifiAdapter = 'Wi-Fi'): string {
  const psWifi = sanitizePsSingle(sanitizeAdapterName(wifiAdapter) || 'Wi-Fi');
  return [
    '#Requires -RunAsAdministrator',
    '# Advanced Network Master — Rollback Wi-Fi Adapter to Original Driver & Restore NDIS Settings',
    "$ProgressPreference = 'SilentlyContinue'",
    "$ErrorActionPreference = 'Continue'",
    `$wifi = Get-NetAdapter -Name '${psWifi}' -ErrorAction SilentlyContinue`,
    "if (-not $wifi) { $wifi = Get-NetAdapter -Physical -ErrorAction SilentlyContinue | Where-Object { $_.InterfaceDescription -match 'Wi-Fi|Wireless|802\\.11|WLAN' -or $_.Name -match 'Wi-Fi|WLAN' } | Select-Object -First 1 }",
    'if (-not $wifi) { throw "No physical Wi-Fi adapter detected." }',
    "$bkDir = Join-Path $env:ProgramData 'AdvancedNetworkMaster\\DriverBackup'",
    '',
    '# 1. Restore original NDIS advanced properties & power management',
    "$advCsv = Join-Path $bkDir 'orig_advprops.csv'",
    'if (Test-Path $advCsv) {',
    '  foreach ($r in (Import-Csv -Path $advCsv)) {',
    "    if ($r.RegistryKeyword -and $r.RegistryValue) { Set-NetAdapterAdvancedProperty -Name $wifi.Name -RegistryKeyword $r.RegistryKeyword -RegistryValue $r.RegistryValue -NoRestart -ErrorAction SilentlyContinue }",
    '  }',
    '}',
    "$pmFile = Join-Path $bkDir 'orig_power.txt'",
    'if (Test-Path $pmFile) {',
    '  $pmVal = (Get-Content -Path $pmFile -Raw).Trim()',
    "  if ($pmVal -eq 'Enabled' -or $pmVal -eq 'Disabled') { Set-NetAdapterPowerManagement -Name $wifi.Name -AllowComputerToTurnOffDevice $pmVal -ErrorAction SilentlyContinue }",
    '}',
    '',
    '# 2. Native Windows DiRollbackDriver (newdev.dll) on the exact Wi-Fi PnP InstanceId',
    "$rbSrc = @'",
    'using System;',
    'using System.Runtime.InteropServices;',
    'public static class AnmDriverRollbackHelper {',
    '  [StructLayout(LayoutKind.Sequential)]',
    '  struct SP_DEVINFO_DATA { public uint cbSize; public Guid ClassGuid; public uint DevInst; public IntPtr Reserved; }',
    '  [DllImport("setupapi.dll", SetLastError = true, CharSet = CharSet.Unicode)]',
    '  static extern IntPtr SetupDiCreateDeviceInfoList(IntPtr classGuid, IntPtr hwndParent);',
    '  [DllImport("setupapi.dll", SetLastError = true, CharSet = CharSet.Unicode)]',
    '  static extern bool SetupDiOpenDeviceInfo(IntPtr deviceInfoSet, string deviceInstanceId, IntPtr hwndParent, uint openFlags, ref SP_DEVINFO_DATA deviceInfoData);',
    '  [DllImport("setupapi.dll", SetLastError = true)]',
    '  static extern bool SetupDiDestroyDeviceInfoList(IntPtr deviceInfoSet);',
    '  [DllImport("newdev.dll", SetLastError = true, CharSet = CharSet.Unicode)]',
    '  static extern bool DiRollbackDriver(IntPtr deviceInfoSet, ref SP_DEVINFO_DATA deviceInfoData, IntPtr hwndParent, uint flags, out bool needReboot);',
    '  public static string Rollback(string instanceId) {',
    '    IntPtr set = SetupDiCreateDeviceInfoList(IntPtr.Zero, IntPtr.Zero);',
    '    if (set == IntPtr.Zero || set.ToInt64() == -1) return "CreateListErr:" + Marshal.GetLastWin32Error();',
    '    try {',
    '      SP_DEVINFO_DATA data = new SP_DEVINFO_DATA();',
    '      data.cbSize = (uint)Marshal.SizeOf(typeof(SP_DEVINFO_DATA));',
    '      if (!SetupDiOpenDeviceInfo(set, instanceId, IntPtr.Zero, 0, ref data)) return "OpenDevErr:" + Marshal.GetLastWin32Error();',
    '      bool needReboot = false;',
    '      if (DiRollbackDriver(set, ref data, IntPtr.Zero, 1, out needReboot)) return "OK:Reboot=" + needReboot;',
    '      return "Err:0x" + Marshal.GetLastWin32Error().ToString("X8");',
    '    } finally { SetupDiDestroyDeviceInfoList(set); }',
    '  }',
    '}',
    "'@",
    "if (-not ('AnmDriverRollbackHelper' -as [type])) { Add-Type -TypeDefinition $rbSrc }",
    '$rbRes = [AnmDriverRollbackHelper]::Rollback($wifi.PnPDeviceID)',
    'Write-Host ("DiRollbackDriver result: " + $rbRes)',
    '',
    '# 3. Fallback: reinstall exported original OEM driver from backup if needed',
    "if ($rbRes -notlike 'OK:*') {",
    "  $bkInf = Get-ChildItem -Path (Join-Path $bkDir 'orig_driver') -Filter '*.inf' -Recurse -ErrorAction SilentlyContinue | Select-Object -First 1",
    '  if ($bkInf) { & pnputil.exe /add-driver $bkInf.FullName /install }',
    '}',
    'pnputil.exe /scan-devices | Out-Null',
    'Restart-NetAdapter -Name $wifi.Name -Confirm:$false -ErrorAction SilentlyContinue',
    'Write-Host "Wi-Fi adapter rollback complete."',
  ].join('\n');
}

