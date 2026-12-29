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
  band: 'auto',
  maxClients: 8,
  wifiAdapter: 'Wi-Fi',
  routeViaVpn: true,
  vpnSource: 'auto-vpn',
  vpnAdapterName: 'VPN-Netherlands-Amsterdam',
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
  const arr = new Uint32Array(length);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(arr);
  } else {
    for (let i = 0; i < length; i++) arr[i] = Math.floor(Math.random() * 100000);
  }
  let out = '';
  for (let i = 0; i < length; i++) {
    out += chars[arr[i] % chars.length];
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
        ? `Для ${cfg.vpnSource === 'tor' ? 'Tor' : 'sing-box'} точка доступу піднімає ізольований проксі-шлюз (${cfg.gatewayIp}:${cfg.proxyPort}) доступний лише клієнтам Wi-Fi. Для повної прозорої маршрутизації всіх додатків без налаштування проксі на телефоні оберіть активний Windows VPN-адаптер.`
        : `For ${cfg.vpnSource === 'tor' ? 'Tor' : 'sing-box'}, the hotspot exposes an isolated proxy gateway (${cfg.gatewayIp}:${cfg.proxyPort}) reachable only by Wi-Fi clients. For transparent routing of all apps without client proxy settings, use an active Windows VPN adapter.`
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
    const psVpn = sanitizePsSingle(vpnAdapter);
    const bandEnum =
      cfg.band === '2.4ghz'
        ? 'TwoPointFourGigahertz'
        : cfg.band === '5ghz'
          ? 'FiveGigahertz'
          : 'Auto';

    const lines: string[] = [
      '#Requires -RunAsAdministrator',
      '# Advanced Network Master — Wi-Fi Hotspot over VPN with Dedicated Hotspot Gateway',
      `# SSID: ${ssid} | Dedicated Gateway ONLY for Wi-Fi Hotspot: ${gw}/${cidr} (${netCidr})`,
      '# Main PC Ethernet/Wi-Fi adapter IP & default gateway remain UNCHANGED.',
      "$ErrorActionPreference = 'Continue'",
      '',
    ];

    if (cfg.dedicatedGatewayOnly) {
      lines.push(
        '# 1. Configure dedicated Hotspot gateway & subnet ONLY for Wi-Fi sharing (ICS ScopeAddress)',
        "$icsKey = 'HKLM:\\SYSTEM\\CurrentControlSet\\Services\\SharedAccess\\Parameters'",
        'if (Test-Path $icsKey) {',
        "  $curScope = (Get-ItemProperty -Path $icsKey -Name ScopeAddress -ErrorAction SilentlyContinue).ScopeAddress",
        "  if ($curScope -and -not (Get-ItemProperty -Path $icsKey -Name AnmOrigScopeAddress -ErrorAction SilentlyContinue).AnmOrigScopeAddress) {",
        "    Set-ItemProperty -Path $icsKey -Name AnmOrigScopeAddress -Value $curScope -Type String -ErrorAction SilentlyContinue",
        '  }',
        `  Set-ItemProperty -Path $icsKey -Name ScopeAddress -Value '${gw}' -Type String`,
        `  Set-ItemProperty -Path $icsKey -Name ScopeAddressBackup -Value '${gw}' -Type String`,
        '}',
        "Set-Service -Name 'icssvc' -StartupType Manual -ErrorAction SilentlyContinue",
        "Restart-Service -Name 'icssvc' -Force -ErrorAction SilentlyContinue",
        ''
      );
    }

    lines.push(
      '# 2. Configure SSID, WPA2 Passphrase, Band & Start Windows Mobile Hotspot (WinRT)',
      'Add-Type -AssemblyName System.Runtime.WindowsRuntime',
      '$asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq \'AsTask\' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq \'IAsyncOperation`1\' })[0]',
      '$asTaskAction = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq \'AsTask\' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq \'IAsyncAction\' })[0]',
      'function Await-WinRt($op, $resultType) {',
      '  if ($null -eq $resultType) { $t = $asTaskAction.Invoke($null, @($op)); $t.Wait(); return }',
      '  $t = $asTaskGeneric.MakeGenericMethod($resultType).Invoke($null, @($op)); $t.Wait(); return $t.Result',
      '}',
      '[Windows.Networking.Connectivity.NetworkInformation, Windows.Networking.Connectivity, ContentType=WindowsRuntime] | Out-Null',
      '[Windows.Networking.NetworkOperators.NetworkOperatorTetheringManager, Windows.Networking.NetworkOperators, ContentType=WindowsRuntime] | Out-Null',
      '[Windows.Networking.NetworkOperators.TetheringWiFiBand, Windows.Networking.NetworkOperators, ContentType=WindowsRuntime] | Out-Null',
      '$profile = [Windows.Networking.Connectivity.NetworkInformation]::GetInternetConnectionProfile()',
      'if (-not $profile) { throw "No active internet connection profile found for Mobile Hotspot." }',
      '$mgr = [Windows.Networking.NetworkOperators.NetworkOperatorTetheringManager]::CreateFromConnectionProfile($profile)',
      '$ap = $mgr.GetCurrentAccessPointConfiguration()',
      `$ap.Ssid = '${psSsid}'`,
      `$ap.Passphrase = '${psPass}'`,
      `try { $ap.Band = [Windows.Networking.NetworkOperators.TetheringWiFiBand]::${bandEnum} } catch {}`,
      'Await-WinRt ($mgr.ConfigureAccessPointAsync($ap)) $null',
      '$startRes = Await-WinRt ($mgr.StartTetheringAsync()) ([Windows.Networking.NetworkOperators.NetworkOperatorTetheringOperationResult])',
      'Write-Host ("Hotspot status: " + $startRes.Status)',
      'Start-Sleep -Seconds 2',
      '',
      '# 3. Locate ONLY the Wi-Fi Direct Virtual Adapter (main LAN adapter is NOT modified)',
      "$hsAdapter = Get-NetAdapter | Where-Object { $_.InterfaceDescription -like '*Wi-Fi Direct Virtual Adapter*' -and $_.Status -eq 'Up' } | Select-Object -First 1",
      'if ($hsAdapter) {',
      `  Write-Host ("Hotspot virtual adapter: " + $hsAdapter.Name + " (" + $hsAdapter.InterfaceDescription + ")")`,
      `  $hasGw = Get-NetIPAddress -InterfaceIndex $hsAdapter.ifIndex -AddressFamily IPv4 -ErrorAction SilentlyContinue | Where-Object { $_.IPAddress -eq '${gw}' }`,
      '  if (-not $hasGw) {',
      '    Get-NetIPAddress -InterfaceIndex $hsAdapter.ifIndex -AddressFamily IPv4 -ErrorAction SilentlyContinue | Remove-NetIPAddress -Confirm:$false -ErrorAction SilentlyContinue',
      `    New-NetIPAddress -InterfaceIndex $hsAdapter.ifIndex -IPAddress '${gw}' -PrefixLength ${cidr} -ErrorAction SilentlyContinue | Out-Null`,
      '  }',
      `  Set-DnsClientServerAddress -InterfaceIndex $hsAdapter.ifIndex -ServerAddresses @('${dns1}','${dns2}') -ErrorAction SilentlyContinue`,
      '}',
      ''
    );

    if (cfg.routeViaVpn) {
      if (cfg.vpnSource === 'auto-vpn' || cfg.vpnSource === 'custom-adapter') {
        const vpnMatchExpr =
          cfg.vpnSource === 'custom-adapter' && psVpn
            ? `Get-NetAdapter | Where-Object { $_.Name -eq '${psVpn}' -and $_.Status -eq 'Up' } | Select-Object -First 1`
            : `Get-NetAdapter | Where-Object { $_.Status -eq 'Up' -and ($_.Name -match 'VPN|ANM-|WireGuard|Tun|TAP' -or $_.InterfaceDescription -match 'WAN Miniport|SSTP|L2TP|WireGuard|Wintun|TAP-Windows|OpenVPN') } | Select-Object -First 1`;

        lines.push(
          '# 4. Route Wi-Fi Hotspot traffic through the active VPN adapter (ICS + Scoped NAT)',
          `$vpnAdapter = ${vpnMatchExpr}`,
          'if ($vpnAdapter -and $hsAdapter) {',
          '  Write-Host ("Sharing VPN adapter [" + $vpnAdapter.Name + "] -> Hotspot [" + $hsAdapter.Name + "]")',
          '  $netShare = New-Object -ComObject HNetCfg.HNetShare',
          '  $conns = $netShare.EnumEveryConnection',
          '  foreach ($c in $conns) {',
          '    $p = $netShare.NetConnectionProps($c)',
          '    $cfgIcs = $netShare.INetSharingConfigurationForINetConnection($c)',
          '    if ($p.Name -eq $vpnAdapter.Name) { $cfgIcs.EnableSharing(0) }',
          '    elseif ($p.Name -eq $hsAdapter.Name) { $cfgIcs.EnableSharing(1) }',
          '  }',
          "  Remove-NetNat -Name 'ANM-Hotspot-VPN-NAT' -Confirm:$false -ErrorAction SilentlyContinue",
          `  New-NetNat -Name 'ANM-Hotspot-VPN-NAT' -InternalIPInterfaceAddressPrefix '${netCidr}' -ErrorAction SilentlyContinue | Out-Null`,
          '} else {',
          '  Write-Warning "Active Windows VPN adapter not found. Connect Windows VPN first, or switch VPN source to Tor / sing-box."',
          '}',
          ''
        );
      } else {
        const protoLabel = cfg.vpnSource === 'tor' ? 'Tor' : 'sing-box (VLESS / Hysteria 2 / TUIC)';
        lines.push(
          `# 4. Expose local ${protoLabel} encrypted tunnel ONLY on the dedicated Hotspot gateway (${gw})`,
          `netsh interface portproxy delete v4tov4 listenaddress=${gw} listenport=${httpPort} | Out-Null`,
          `netsh interface portproxy add v4tov4 listenaddress=${gw} listenport=${httpPort} connectaddress=127.0.0.1 connectport=${httpPort}`,
          ...(cfg.vpnSource === 'tor'
            ? [
                `netsh interface portproxy delete v4tov4 listenaddress=${gw} listenport=${socksPort} | Out-Null`,
                `netsh interface portproxy add v4tov4 listenaddress=${gw} listenport=${socksPort} connectaddress=127.0.0.1 connectport=${socksPort}`,
              ]
            : []),
          "Remove-NetFirewallRule -DisplayName 'ANM-Hotspot-VPN-Proxy' -ErrorAction SilentlyContinue",
          `New-NetFirewallRule -DisplayName 'ANM-Hotspot-VPN-Proxy' -Direction Inbound -Action Allow -Protocol TCP -LocalAddress '${gw}' -LocalPort ${cfg.vpnSource === 'tor' ? `${httpPort},${socksPort}` : `${httpPort}`} -RemoteAddress '${netCidr}' | Out-Null`,
          `Write-Host "Wi-Fi clients can now set HTTP proxy ${gw}:${httpPort}${cfg.vpnSource === 'tor' ? ` (or SOCKS5 ${gw}:${socksPort})` : ''} — blocked from main LAN."`,
          ''
        );
      }
    }

    lines.push(
      `Write-Host "Wi-Fi Hotspot '${psSsid}' ready on dedicated gateway ${gw}/${cidr}!"`
    );

    const stopLines: string[] = [
      '#Requires -RunAsAdministrator',
      '# Stop Wi-Fi Hotspot & Roll Back Dedicated Gateway / VPN Sharing Rules',
      "$ErrorActionPreference = 'Continue'",
      'Add-Type -AssemblyName System.Runtime.WindowsRuntime',
      '$asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq \'AsTask\' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq \'IAsyncOperation`1\' })[0]',
      '[Windows.Networking.Connectivity.NetworkInformation, Windows.Networking.Connectivity, ContentType=WindowsRuntime] | Out-Null',
      '[Windows.Networking.NetworkOperators.NetworkOperatorTetheringManager, Windows.Networking.NetworkOperators, ContentType=WindowsRuntime] | Out-Null',
      '$profile = [Windows.Networking.Connectivity.NetworkInformation]::GetInternetConnectionProfile()',
      'if ($profile) {',
      '  $mgr = [Windows.Networking.NetworkOperators.NetworkOperatorTetheringManager]::CreateFromConnectionProfile($profile)',
      '  $op = $mgr.StopTetheringAsync()',
      '  $t = $asTaskGeneric.MakeGenericMethod([Windows.Networking.NetworkOperators.NetworkOperatorTetheringOperationResult]).Invoke($null, @($op))',
      '  $t.Wait()',
      '}',
      `netsh interface portproxy delete v4tov4 listenaddress=${gw} listenport=${httpPort} | Out-Null`,
      `netsh interface portproxy delete v4tov4 listenaddress=${gw} listenport=${socksPort} | Out-Null`,
      "Remove-NetFirewallRule -DisplayName 'ANM-Hotspot-VPN-Proxy' -ErrorAction SilentlyContinue",
      "Remove-NetNat -Name 'ANM-Hotspot-VPN-NAT' -Confirm:$false -ErrorAction SilentlyContinue",
      'try {',
      '  $netShare = New-Object -ComObject HNetCfg.HNetShare',
      '  foreach ($c in $netShare.EnumEveryConnection) {',
      '    $cfgIcs = $netShare.INetSharingConfigurationForINetConnection($c)',
      '    if ($cfgIcs.SharingEnabled) { $cfgIcs.DisableSharing() }',
      '  }',
      '} catch {}',
      "$icsKey = 'HKLM:\\SYSTEM\\CurrentControlSet\\Services\\SharedAccess\\Parameters'",
      'if (Test-Path $icsKey) {',
      "  $orig = (Get-ItemProperty -Path $icsKey -Name AnmOrigScopeAddress -ErrorAction SilentlyContinue).AnmOrigScopeAddress",
      "  if (-not $orig) { $orig = '192.168.137.1' }",
      '  Set-ItemProperty -Path $icsKey -Name ScopeAddress -Value $orig -Type String -ErrorAction SilentlyContinue',
      '  Set-ItemProperty -Path $icsKey -Name ScopeAddressBackup -Value $orig -Type String -ErrorAction SilentlyContinue',
      '}',
      'Write-Host "Hotspot stopped and network sharing rules restored."',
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
          ]
        : []),
      `echo "Wi-Fi Hotspot '${shSsid}' active on dedicated gateway ${gw}/${cidr}"`,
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
