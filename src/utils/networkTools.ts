import { APP_AUTHOR, APP_NAME, APP_VERSION } from '../constants';
import { TargetOS } from '../types';

export type LanDeviceType = 'router' | 'printer' | 'pc' | 'phone' | 'web' | 'ssh' | 'other';

export interface LanDevice {
  ip: string;
  mac: string;
  hostname: string;
  ports: number[];
  type: LanDeviceType;
  latencyMs: number;
}

export interface NetworkShare {
  host: string;
  name: string;
  comment: string;
}

export interface ShareFileEntry {
  uncPath: string;
  parentPath: string;
  name: string;
  isDir: boolean;
  sizeBytes: number;
  modified: string;
}

export type RouterVendor = 'auto' | 'openwrt' | 'mikrotik' | 'tplink' | 'asus' | 'keenetic';

export interface RouterConfig {
  gatewayIp: string;
  protocol: 'http' | 'https';
  port: number;
  vendor: RouterVendor;
  wifi24Ssid: string;
  wifi5Ssid: string;
  wifiSecurity: 'WPA2-PSK' | 'WPA3-SAE' | 'WPA2+WPA3';
  wifiPassword: string;
  wifiChannel: string;
  hideSsid: boolean;
  lanIp: string;
  lanMask: string;
  dhcpEnabled: boolean;
  dhcpStart: string;
  dhcpEnd: string;
  dhcpLeaseHours: number;
  dnsPrimary: string;
  dnsSecondary: string;
  upnpEnabled: boolean;
  remoteAdminEnabled: boolean;
  rebootAfterApply: boolean;
}

const PHONE_NAME_RE =
  /\b(iphone|ipad|android|galaxy|samsung|xiaomi|redmi|poco|huawei|honor|pixel|oneplus|oppo|vivo|realme|nokia|motorola|moto|smartphone|phone|mobile|sm-[a-z]\d)/i;

export function isPhoneDeviceHint(hostname: string, ports: number[] = []): boolean {
  if (ports.includes(62078) || ports.includes(5555)) return true;
  if (!hostname) return false;
  return PHONE_NAME_RE.test(hostname);
}

export function classifyDeviceByPorts(
  ports: number[],
  ip: string,
  gateway: string,
  hostname = ''
): LanDeviceType {
  if (gateway && ip === gateway) return 'router';
  if (ports.includes(9100) || ports.includes(631) || ports.includes(515)) return 'printer';
  if (isPhoneDeviceHint(hostname, ports)) return 'phone';
  if (ports.includes(445) || ports.includes(3389)) return 'pc';
  if (ports.includes(22) && !ports.includes(80) && !ports.includes(443)) return 'ssh';
  if (ports.includes(80) || ports.includes(443)) return 'web';
  return 'other';
}

export function isValidSafeIpv4(ip: string): boolean {
  const parts = ip.trim().split('.');
  if (parts.length !== 4) return false;
  return parts.every((p) => /^\d{1,3}$/.test(p) && Number(p) >= 0 && Number(p) <= 255);
}

export function sanitizeHostToken(host: string): string {
  return host.trim().replace(/[^a-zA-Z0-9._-]/g, '');
}

export function sanitizeShareToken(share: string): string {
  return share.trim().replace(/[^a-zA-Z0-9._\s-]/g, '');
}

function escapeShSingle(val: string): string {
  return val.replace(/'/g, `'\\''`);
}

function escapePsSingle(val: string): string {
  return val.replace(/'/g, "''");
}

function escapeRouterOsString(val: string): string {
  return val.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\$/g, '\\$');
}

export function getSafeRouterAdminUrl(protocol: 'http' | 'https', host: string, port: number): string | null {
  const safeHost = sanitizeHostToken(host);
  if (!safeHost) return null;
  const safePort = Number.isFinite(port) && port >= 1 && port <= 65535 ? Math.floor(port) : protocol === 'https' ? 443 : 80;
  const defaultPort = (protocol === 'http' && safePort === 80) || (protocol === 'https' && safePort === 443);
  return `${protocol}://${safeHost}${defaultPort ? '' : `:${safePort}`}/`;
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function parseLanScanOutput(raw: string, gateway: string): {
  devices: LanDevice[];
  shares: NetworkShare[];
  files: ShareFileEntry[];
} {
  const devices: LanDevice[] = [];
  const shares: NetworkShare[] = [];
  const files: ShareFileEntry[] = [];
  const seenIp = new Set<string>();
  const seenShare = new Set<string>();

  for (const rawLine of raw.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;

    if (line.startsWith('DEVICE;')) {
      const cols = line.split(';');
      const ip = (cols[1] || '').trim();
      if (!isValidSafeIpv4(ip) || seenIp.has(ip)) continue;
      seenIp.add(ip);
      const mac = (cols[2] || '').trim() || '—';
      const hostname = (cols[3] || '').trim() || ip;
      const ports = (cols[4] || '')
        .split(',')
        .map((n) => parseInt(n.trim(), 10))
        .filter((n) => Number.isFinite(n) && n > 0 && n <= 65535);
      const rawType = (cols[5] || '').trim().toLowerCase() as LanDeviceType;
      const validTypes: LanDeviceType[] = ['router', 'printer', 'pc', 'phone', 'web', 'ssh', 'other'];
      const inferred = classifyDeviceByPorts(ports, ip, gateway, hostname);
      const type =
        validTypes.includes(rawType) && !(rawType === 'other' && inferred === 'phone')
          ? rawType
          : inferred;
      const latencyMs = parseInt(cols[6] || '0', 10) || 0;
      devices.push({ ip, mac, hostname, ports, type, latencyMs });
      continue;
    }

    if (line.startsWith('SHARE;')) {
      const cols = line.split(';');
      const host = sanitizeHostToken(cols[1] || '');
      const name = (cols[2] || '').trim();
      const comment = (cols[3] || '').trim();
      const key = `${host}\\${name}`.toLowerCase();
      if (host && name && !seenShare.has(key)) {
        seenShare.add(key);
        shares.push({ host, name, comment });
      }
      continue;
    }

    if (line.startsWith('FILE;')) {
      const cols = line.split(';');
      const uncPath = (cols[1] || '').trim();
      const name = (cols[2] || '').trim();
      const isDir = cols[3] === '1' || cols[3]?.toLowerCase() === 'dir' || cols[3]?.toLowerCase() === 'true';
      const sizeBytes = parseInt(cols[4] || '0', 10) || 0;
      const modified = (cols[5] || '').trim() || '—';
      if (uncPath && name) {
        const lastSlash = uncPath.lastIndexOf('\\');
        const parentPath = lastSlash > 1 ? uncPath.slice(0, lastSlash) : uncPath;
        files.push({ uncPath, parentPath, name, isDir, sizeBytes, modified });
      }
      continue;
    }

    // Fallback: parse raw `arp -a` lines like "192.168.1.1  aa-bb-cc-dd-ee-ff  dynamic"
    const arpMatch = line.match(/(\d{1,3}(?:\.\d{1,3}){3})\s+([0-9a-fA-F]{2}[:-](?:[0-9a-fA-F]{2}[:-]){4}[0-9a-fA-F]{2})/);
    if (arpMatch && isValidSafeIpv4(arpMatch[1]) && !seenIp.has(arpMatch[1])) {
      const ip = arpMatch[1];
      seenIp.add(ip);
      devices.push({
        ip,
        mac: arpMatch[2].replace(/-/g, ':').toUpperCase(),
        hostname: ip,
        ports: [],
        type: ip === gateway ? 'router' : 'other',
        latencyMs: 0,
      });
    }
  }

  devices.sort((a, b) => {
    const qa = a.ip.split('.').map(Number);
    const qb = b.ip.split('.').map(Number);
    for (let i = 0; i < 4; i++) {
      if (qa[i] !== qb[i]) return qa[i] - qb[i];
    }
    return 0;
  });

  return { devices, shares, files };
}

export function generateLanScanScript(subnetPrefix: string, targetOS: TargetOS): {
  filename: string;
  content: string;
} {
  const safePrefix = subnetPrefix.replace(/[^0-9.]/g, '').replace(/\.$/, '');

  if (targetOS === 'windows') {
    const content = `<#
  ${APP_NAME} v${APP_VERSION} — Повне сканування локальної мережі та доступних папок (SMB)
  ${APP_AUTHOR}
#>
$ErrorActionPreference = 'Continue'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

$Prefix = '${safePrefix}'
$Gw = ''
$Route = Get-NetRoute -DestinationPrefix '0.0.0.0/0' -AddressFamily IPv4 -ErrorAction SilentlyContinue | Sort-Object RouteMetric,InterfaceMetric | Select-Object -First 1
if ($Route) {
  $Gw = $Route.NextHop
  $IpObj = Get-NetIPAddress -InterfaceIndex $Route.InterfaceIndex -AddressFamily IPv4 -ErrorAction SilentlyContinue | Where-Object { $_.IPAddress -notlike '169.254.*' } | Select-Object -First 1
  if ($IpObj) {
    $o = $IpObj.IPAddress.Split('.')
    $Prefix = "$($o[0]).$($o[1]).$($o[2])"
  }
}
if (-not $Prefix) {
  Write-Host "[-] Не вдалося автоматично визначити підключену IPv4-мережу." -ForegroundColor Red
  Read-Host "Натисніть Enter для завершення"
  exit 1
}

Write-Host "[*] Сканування $Prefix.1-254 (пристрої + порти + мережеві папки)..." -ForegroundColor Cyan
$Lines = [System.Collections.Generic.List[string]]::new()
$Jobs = 1..254 | ForEach-Object {
  $ip = "$Prefix.$_"
  Start-Job -ScriptBlock {
    param($tIp, $gwIp)
    $ping = New-Object System.Net.NetworkInformation.Ping
    $alive = $false
    $lat = 0
    try {
      $rep = $ping.Send($tIp, 260)
      if ($rep.Status -eq 'Success') { $alive = $true; $lat = [int]$rep.RoundtripTime }
    } catch {}
    $ports = @()
    foreach ($p in @(22, 80, 443, 445, 515, 631, 3389, 5555, 9100, 62078)) {
      $tcp = New-Object System.Net.Sockets.TcpClient
      try {
        $ar = $tcp.BeginConnect($tIp, $p, $null, $null)
        if ($ar.AsyncWaitHandle.WaitOne(120) -and $tcp.Connected) {
          $tcp.EndConnect($ar); $ports += $p; $alive = $true
        }
      } catch {} finally { $tcp.Close() }
    }
    if (-not $alive) { return $null }
    $hn = $tIp
    try { $hn = ([System.Net.Dns]::GetHostEntry($tIp)).HostName } catch {}
    $type = 'other'
    if ($tIp -eq $gwIp) { $type = 'router' }
    elseif (($ports -contains 9100) -or ($ports -contains 631) -or ($ports -contains 515)) { $type = 'printer' }
    elseif (($ports -contains 62078) -or ($ports -contains 5555) -or ($hn -match '(?i)(iphone|ipad|android|galaxy|samsung|xiaomi|redmi|poco|huawei|honor|pixel|oneplus|oppo|vivo|realme|nokia|motorola|moto|phone|mobile|sm-[a-z]\d)')) { $type = 'phone' }
    elseif (($ports -contains 445) -or ($ports -contains 3389)) { $type = 'pc' }
    elseif (($ports -contains 80) -or ($ports -contains 443)) { $type = 'web' }
    elseif ($ports -contains 22) { $type = 'ssh' }
    [PSCustomObject]@{ IP = $tIp; Host = $hn; Ports = ($ports -join ','); Type = $type; Latency = $lat }
  } -ArgumentList $ip, $Gw
}

$Found = @()
$Jobs | Wait-Job | ForEach-Object {
  $r = Receive-Job $_
  if ($r) { $Found += $r }
  Remove-Job $_
}

$ArpMap = @{}
foreach ($line in (arp -a)) {
  if ($line -match '(\\d{1,3}(?:\\.\\d{1,3}){3})\\s+([0-9a-fA-F]{2}(?:-[0-9a-fA-F]{2}){5})') {
    $ArpMap[$Matches[1]] = ($Matches[2] -replace '-', ':').ToUpper()
  }
}

foreach ($d in $Found) {
  $mac = if ($ArpMap.ContainsKey($d.IP)) { $ArpMap[$d.IP] } else { '-' }
  $rec = "DEVICE;$($d.IP);$mac;$($d.Host);$($d.Ports);$($d.Type);$($d.Latency)"
  $Lines.Add($rec)
  Write-Host $rec -ForegroundColor Green

  if ($d.Ports -match '(^|,)445(,|$)') {
    $nv = net view "\\\\$($d.IP)" 2>$null
    foreach ($sl in $nv) {
      if ($sl -match '^(.+?)\\s+Disk\\s*(.*)$') {
        $shName = $Matches[1].Trim()
        $shComm = $Matches[2].Trim()
        $sRec = "SHARE;$($d.IP);$shName;$shComm"
        $Lines.Add($sRec)
        Write-Host "  $sRec" -ForegroundColor Yellow
      }
    }
  }
}

try { ($Lines -join "\`r\`n") | Set-Clipboard; Write-Host "[+] Результат скопійовано в буфер обміну." -ForegroundColor Cyan } catch {}
Read-Host "Натисніть Enter для завершення"
`;
    return { filename: 'scan_lan_and_shares.ps1', content };
  }

  const content = `#!/usr/bin/env bash
# ${APP_NAME} v${APP_VERSION} — LAN devices & SMB shares scanner (${targetOS})
# ${APP_AUTHOR}
set -u
PREFIX="${safePrefix}"
if [ -z "$PREFIX" ]; then
  if command -v ip >/dev/null 2>&1; then
    LOCAL_IP=$(ip -4 route get 1.1.1.1 2>/dev/null | awk '{for(i=1;i<=NF;i++) if($i=="src") print $(i+1)}' | head -n1)
  elif command -v route >/dev/null 2>&1 && command -v ipconfig >/dev/null 2>&1; then
    IFACE=$(route -n get default 2>/dev/null | awk '/interface:/ {print $2}' | head -n1)
    LOCAL_IP=$([ -n "$IFACE" ] && ipconfig getifaddr "$IFACE" 2>/dev/null || true)
  fi
  if [ -n "\${LOCAL_IP:-}" ]; then
    PREFIX=$(echo "$LOCAL_IP" | awk -F. '{print $1"."$2"."$3}')
  fi
fi
if [ -z "$PREFIX" ]; then
  echo "[-] Failed to detect the active connected IPv4 network." >&2
  exit 1
fi
for i in $(seq 1 254); do
  (ping -c 1 -W 1 "$PREFIX.$i" >/dev/null 2>&1 &)
done
wait
arp -a | awk '{gsub(/[()]/,"",$2); if ($2 ~ /^[0-9]+\\./) print "DEVICE;"$2";"$4";"$1";;other;0"}'
if command -v smbclient >/dev/null 2>&1; then
  for ip in $(arp -a | awk '{gsub(/[()]/,"",$2); if ($2 ~ /^[0-9]+\\./) print $2}'); do
    smbclient -L "//$ip" -N 2>/dev/null | awk -v h="$ip" '/Disk/ {print "SHARE;"h";"$1";"$3}'
  done
fi
`;
  return { filename: 'scan_lan_and_shares.sh', content };
}

export function generateShareBrowseScript(host: string, shareName: string, targetOS: TargetOS): {
  filename: string;
  content: string;
} {
  const safeHost = sanitizeHostToken(host);
  const safeShare = sanitizeShareToken(shareName);

  if (targetOS === 'windows') {
    const targetUnc = safeShare ? `\\\\${safeHost}\\${safeShare}` : `\\\\${safeHost}`;
    const content = `<#
  ${APP_NAME} v${APP_VERSION} — Огляд мережевих папок і файлів (${targetUnc})
  ${APP_AUTHOR}
#>
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$Lines = [System.Collections.Generic.List[string]]::new()
$HostIp = '${escapePsSingle(safeHost)}'
$Share = '${escapePsSingle(safeShare)}'

if (-not $Share) {
  $nv = net view "\\\\$HostIp" 2>$null
  foreach ($sl in $nv) {
    if ($sl -match '^(.+?)\\s+Disk\\s*(.*)$') {
      $sn = $Matches[1].Trim()
      $sc = $Matches[2].Trim()
      $rec = "SHARE;$HostIp;$sn;$sc"
      $Lines.Add($rec); Write-Host $rec -ForegroundColor Yellow
      Get-ChildItem -Path "\\\\$HostIp\\$sn" -Depth 1 -ErrorAction SilentlyContinue | Select-Object -First 80 | ForEach-Object {
        $isDir = if ($_.PSIsContainer) { '1' } else { '0' }
        $sz = if ($_.PSIsContainer) { '0' } else { [string]$_.Length }
        $fRec = "FILE;$($_.FullName);$($_.Name);$isDir;$sz;$($_.LastWriteTime.ToString('yyyy-MM-dd HH:mm'))"
        $Lines.Add($fRec); Write-Host "  $fRec"
      }
    }
  }
} else {
  $Unc = "\\\\$HostIp\\$Share"
  $Lines.Add("SHARE;$HostIp;$Share;")
  Get-ChildItem -Path $Unc -Depth 2 -ErrorAction SilentlyContinue | Select-Object -First 150 | ForEach-Object {
    $isDir = if ($_.PSIsContainer) { '1' } else { '0' }
    $sz = if ($_.PSIsContainer) { '0' } else { [string]$_.Length }
    $fRec = "FILE;$($_.FullName);$($_.Name);$isDir;$sz;$($_.LastWriteTime.ToString('yyyy-MM-dd HH:mm'))"
    $Lines.Add($fRec); Write-Host $fRec
  }
}

try { ($Lines -join "\`r\`n") | Set-Clipboard; Write-Host "[+] Список скопійовано у буфер обміну." -ForegroundColor Cyan } catch {}
Read-Host "Натисніть Enter для завершення"
`;
    return { filename: 'browse_network_shares.ps1', content };
  }

  const content = `#!/usr/bin/env bash
# ${APP_NAME} v${APP_VERSION} — SMB Share Browser (${safeHost})
set -u
if command -v smbclient >/dev/null 2>&1; then
  ${
    safeShare
      ? `smbclient '//${escapeShSingle(safeHost)}/${escapeShSingle(safeShare)}' -N -c 'ls'`
      : `smbclient -L '//${escapeShSingle(safeHost)}' -N`
  }
else
  echo "Install smbclient: sudo apt install smbclient (or brew install samba)"
fi
`;
  return { filename: 'browse_network_shares.sh', content };
}

export function generateRouterConfigScript(
  cfg: RouterConfig,
  login: string,
  password: string,
  includePassword: boolean
): { filename: string; content: string } {
  const gw = sanitizeHostToken(cfg.gatewayIp);
  const safeLogin = login.trim().replace(/[^a-zA-Z0-9._-]/g, '') || 'admin';
  const maskedPass = includePassword ? password : '********';
  const wifiPassOut = includePassword ? cfg.wifiPassword : '********';

  if (cfg.vendor === 'mikrotik') {
    const content = `# ${APP_NAME} v${APP_VERSION} — MikroTik RouterOS Config
# Target: ${cfg.protocol}://${gw}:${cfg.port} (SSH user: ${safeLogin})
# Run via: ssh ${safeLogin}@${gw}
# Password (kept out of saved files): ${maskedPass}

/ip address set [find interface=bridge] address=${cfg.lanIp}/24
/ip pool set [find name=default-dhcp] ranges=${cfg.dhcpStart}-${cfg.dhcpEnd}
/ip dhcp-server set [find name=defconf] disabled=${cfg.dhcpEnabled ? 'no' : 'yes'} lease-time=${cfg.dhcpLeaseHours}h
/ip dns set servers=${cfg.dnsPrimary}${cfg.dnsSecondary ? `,${cfg.dnsSecondary}` : ''} allow-remote-requests=yes
/interface wireless security-profiles set [find default=yes] authentication-types=${cfg.wifiSecurity === 'WPA3-SAE' ? 'wpa3-psk' : 'wpa2-psk'} wpa2-pre-shared-key="${escapeRouterOsString(wifiPassOut)}"
/interface wireless set [find default-name=wlan1] ssid="${escapeRouterOsString(cfg.wifi24Ssid)}" hide-ssid=${cfg.hideSsid ? 'yes' : 'no'}
/ip upnp set enabled=${cfg.upnpEnabled ? 'yes' : 'no'}
/ip service set www disabled=${cfg.remoteAdminEnabled ? 'no' : 'yes'}
${cfg.rebootAfterApply ? '/system reboot' : '# Reboot skipped'}
`;
    return { filename: 'router_mikrotik_config.rsc', content };
  }

  const content = `#!/usr/bin/env bash
# ${APP_NAME} v${APP_VERSION} — Router Configuration (${cfg.vendor.toUpperCase()})
# Target: ${cfg.protocol}://${gw}:${cfg.port} (user: ${safeLogin})
# Auth password: ${maskedPass}
# Execute on OpenWrt/Linux router via SSH: ssh ${escapeShSingle(safeLogin)}@${escapeShSingle(gw)}

set -euo pipefail

# LAN & DHCP
uci set network.lan.ipaddr='${escapeShSingle(cfg.lanIp)}'
uci set network.lan.netmask='${escapeShSingle(cfg.lanMask)}'
uci set dhcp.lan.ignore='${cfg.dhcpEnabled ? '0' : '1'}'
uci set dhcp.lan.leasetime='${Math.max(1, cfg.dhcpLeaseHours)}h'
uci set network.lan.dns='${escapeShSingle([cfg.dnsPrimary, cfg.dnsSecondary].filter(Boolean).join(' '))}'

# Wi-Fi 2.4 GHz
uci set wireless.default_radio0.ssid='${escapeShSingle(cfg.wifi24Ssid)}'
uci set wireless.default_radio0.encryption='${cfg.wifiSecurity === 'WPA3-SAE' ? 'sae' : cfg.wifiSecurity === 'WPA2+WPA3' ? 'sae-mixed' : 'psk2'}'
uci set wireless.default_radio0.key='${escapeShSingle(wifiPassOut)}'
uci set wireless.default_radio0.hidden='${cfg.hideSsid ? '1' : '0'}'
${cfg.wifiChannel !== 'auto' ? `uci set wireless.radio0.channel='${escapeShSingle(cfg.wifiChannel)}'` : '# Auto channel'}

# Wi-Fi 5 GHz
${cfg.wifi5Ssid ? `uci set wireless.default_radio1.ssid='${escapeShSingle(cfg.wifi5Ssid)}'\nuci set wireless.default_radio1.key='${escapeShSingle(wifiPassOut)}'` : '# 5 GHz unchanged'}

# Security
uci set upnpd.config.enabled='${cfg.upnpEnabled ? '1' : '0'}'
uci commit network
uci commit dhcp
uci commit wireless
/etc/init.d/network reload
/etc/init.d/dnsmasq restart
wifi reload
${cfg.rebootAfterApply ? 'reboot' : '# Reboot skipped'}
`;
  return { filename: `router_${cfg.vendor}_config.sh`, content };
}

export interface DistanceEstimate {
  label: string;
  tier: 'base' | 'near' | 'mid' | 'far' | 'unknown';
}

export function estimateDistanceFromLatency(
  latencyMs: number | null | undefined,
  isRouter: boolean,
  lang: 'uk' | 'en'
): DistanceEstimate {
  if (isRouter) {
    return {
      label: lang === 'uk' ? '0 м (роутер)' : '0 m (router)',
      tier: 'base',
    };
  }
  if (latencyMs === null || latencyMs === undefined || latencyMs < 0) {
    return { label: '—', tier: 'unknown' };
  }
  if (latencyMs <= 1) {
    return { label: lang === 'uk' ? '≈ 1–5 м' : '≈ 1–5 m', tier: 'near' };
  }
  if (latencyMs <= 3) {
    return { label: lang === 'uk' ? '≈ 5–12 м' : '≈ 5–12 m', tier: 'near' };
  }
  if (latencyMs <= 8) {
    return { label: lang === 'uk' ? '≈ 12–22 м' : '≈ 12–22 m', tier: 'mid' };
  }
  if (latencyMs <= 15) {
    return { label: lang === 'uk' ? '≈ 22–35 м' : '≈ 22–35 m', tier: 'mid' };
  }
  if (latencyMs <= 30) {
    return { label: lang === 'uk' ? '≈ 35–55 м' : '≈ 35–55 m', tier: 'far' };
  }
  return { label: lang === 'uk' ? '≈ 55+ м' : '≈ 55+ m', tier: 'far' };
}

export interface PingProbeResult {
  ip: string;
  reachable: boolean;
  latencyMs: number | null;
  checkedAt: number;
}

export async function probeDeviceHttp(ip: string, timeoutMs = 1800): Promise<PingProbeResult> {
  const cleanIp = ip.trim().replace(/[^a-zA-Z0-9._-]/g, '');
  if (!cleanIp) {
    return { ip: cleanIp, reachable: false, latencyMs: null, checkedAt: Date.now() };
  }
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  const start = performance.now();
  try {
    await fetch(`http://${cleanIp}/?nm=${Date.now()}`, {
      mode: 'no-cors',
      cache: 'no-store',
      signal: ctrl.signal,
    });
    const rtt = Math.max(1, Math.round(performance.now() - start));
    return { ip: cleanIp, reachable: true, latencyMs: rtt, checkedAt: Date.now() };
  } catch (err) {
    const elapsed = Math.round(performance.now() - start);
    const aborted = err instanceof DOMException && err.name === 'AbortError';
    if (!aborted && elapsed > 0 && elapsed < timeoutMs - 50) {
      return { ip: cleanIp, reachable: true, latencyMs: elapsed, checkedAt: Date.now() };
    }
    return { ip: cleanIp, reachable: false, latencyMs: null, checkedAt: Date.now() };
  } finally {
    clearTimeout(timer);
  }
}

