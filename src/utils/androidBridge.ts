import { LanDevice, LanDeviceType } from './networkTools';

export interface AndroidPlatformInfo {
  isAndroid: boolean;
  versionName: string;
  versionCode: number;
  sdkInt: number;
  androidRelease: string;
  manufacturer: string;
  model: string;
}

export interface AndroidWifiInfo {
  ok: boolean;
  transport: 'WIFI' | 'ETHERNET' | 'CELLULAR' | 'VPN' | 'OTHER' | 'NONE';
  ssid: string;
  bssid: string;
  ipAddress: string;
  subnetMask: string;
  prefixLength: number;
  subnetPrefix: string;
  gateway: string;
  dnsServers: string[];
  linkSpeedMbps: number;
  frequencyMhz: number;
  rssiDbm: number;
  vpnActive: boolean;
  error?: string;
}

export interface AndroidPublicIpInfo {
  ok: boolean;
  ip?: string;
  country?: string;
  countryCode?: string;
  city?: string;
  isp?: string;
  error?: string;
}

export type AndroidVpnMode = 'auto' | 'tor' | 'proxy' | 'dns';
export type AndroidEncryptionProfile = 'maximum' | 'turbo_dpi' | 'standard';

export interface AndroidVpnEncryptionConfig {
  profile: AndroidEncryptionProfile;
  strictTls13: boolean;
  antiDpi: boolean;
  torPadding: boolean;
  killSwitch: boolean;
  blockIpv6Leaks: boolean;
  isolateLan: boolean;
}

export interface AndroidVpnStatus {
  active: boolean;
  connecting?: boolean;
  fullTunnel?: boolean;
  vpnMode?: AndroidVpnMode;
  engine?: string;
  statusStage?: string;
  torBootstrapPercent?: number;
  serverLabel?: string;
  serverHost?: string;
  serverPort?: number;
  serverCountry?: string;
  presetId: string;
  dnsPrimary: string;
  dnsSecondary: string;
  useDoh: boolean;
  encProfile?: AndroidEncryptionProfile;
  strictTls13?: boolean;
  antiDpi?: boolean;
  torPadding?: boolean;
  killSwitch?: boolean;
  blockIpv6Leaks?: boolean;
  isolateLan?: boolean;
  cipherSuite?: string;
  dpiFragments?: number;
  startedAt: number;
  txPackets: number;
  rxPackets: number;
  txBytes?: number;
  rxBytes?: number;
  dohQueries: number;
  udpQueries: number;
  telegramConns?: number;
  activeConns?: number;
  failovers?: number;
  lastLatencyMs: number;
  lastDomain: string;
  lastError: string;
}

export interface AndroidVerifiedServer {
  id: string;
  protocol: 'socks5' | 'http' | 'mtproto';
  host: string;
  port: number;
  country: string;
  countryCode: string;
  latencyMs: number;
  telegramOk: boolean;
  secret?: string;
  source?: string;
  tgLink?: string;
}

export interface AndroidBenchmarkResult {
  ok: boolean;
  testedCount?: number;
  directTelegramOk?: boolean;
  directTelegramMs?: number;
  tunnelServers: AndroidVerifiedServer[];
  mtprotoServers: AndroidVerifiedServer[];
  bestServer?: AndroidVerifiedServer | null;
  bestMtproto?: AndroidVerifiedServer | null;
  error?: string;
}

export interface AndroidVpnVerifyResult {
  ok: boolean;
  tunnelActive?: boolean;
  fullTunnel?: boolean;
  engine?: string;
  directTelegramOk?: boolean;
  directTelegramMs?: number;
  vpnTelegramOk?: boolean;
  vpnTelegramMs?: number;
  directIp?: string;
  exitIp?: string;
  exitCountry?: string;
  ipMasked?: boolean;
  resolvedIp?: string;
  dohReachable?: boolean;
  latencyMs?: number;
  txPackets?: number;
  rxPackets?: number;
  txBytes?: number;
  rxBytes?: number;
  telegramConns?: number;
  lastError?: string;
  dnsError?: string;
}

export interface AndroidVpnGateServer {
  host: string;
  ip: string;
  port?: number;
  proto?: string;
  country: string;
  countryCode: string;
  pingMs: number;
  speedMbps: number;
  sessions: number;
  score: number;
}

export interface AndroidSpeedProgress {
  phase: 'ping' | 'download' | 'upload';
  pingMs: number;
  jitterMs: number;
  downloadMbps?: number;
  mbps: number;
}

export interface AndroidSpeedResult {
  ok: boolean;
  pingMs?: number;
  jitterMs?: number;
  downloadMbps?: number;
  uploadMbps?: number;
  error?: string;
}

export interface AndroidPingResult {
  ok: boolean;
  host?: string;
  sent?: number;
  received?: number;
  minMs?: number;
  avgMs?: number;
  maxMs?: number;
  raw?: string;
  error?: string;
}

export interface AndroidLanScanResult {
  ok: boolean;
  subnet?: string;
  count?: number;
  devices: LanDevice[];
  error?: string;
}

export interface AndroidPrinterTestResult {
  ok: boolean;
  ip?: string;
  port?: number;
  latencyMs?: number;
  testPageSent?: boolean;
  error?: string;
}

export interface AndroidUpdateCheckResult {
  ok: boolean;
  latestVersion?: string;
  currentVersion?: string;
  apkName?: string;
  apkUrl?: string;
  apkSize?: number;
  error?: string;
}

export interface AndroidSelfUpdateState {
  stage: 'idle' | 'permission' | 'downloading' | 'verifying' | 'installing' | 'installed' | 'error';
  percent: number;
  message: string;
  downloadedBytes?: number;
  totalBytes?: number;
  targetVersion?: string;
  signatureMismatch?: boolean;
}

export type AndroidSettingsTarget = 'wifi' | 'hotspot' | 'vpn' | 'private_dns' | 'print' | 'network';

interface NativeAndroidBridge {
  getPlatformInfo(): string;
  getWifiNetworkInfo(): string;
  fetchPublicIpAsync(callbackId: string): void;
  scanLanAsync(subnetPrefix: string, callbackId: string): void;
  pingHostAsync(host: string, count: number, callbackId: string): void;
  runSpeedTestAsync(callbackId: string): void;
  testRawPrinterAsync(ip: string, port: number, sendTestPage: boolean, callbackId: string): void;
  toggleVpnGuard(enable: boolean, presetId: string, dnsPrimary: string, dnsSecondary: string, useDoh: boolean): void;
  startVpnTunnel(
    vpnMode: string,
    presetId: string,
    dnsPrimary: string,
    dnsSecondary: string,
    useDoh: boolean,
    serverProtocol: string,
    serverHost: string,
    serverPort: number,
    serverCountry: string
  ): void;
  startVpnTunnelEncrypted(
    vpnMode: string,
    presetId: string,
    dnsPrimary: string,
    dnsSecondary: string,
    useDoh: boolean,
    serverProtocol: string,
    serverHost: string,
    serverPort: number,
    serverCountry: string,
    encryptionJson: string
  ): void;
  stopVpnTunnel(): void;
  getVpnStatus(): string;
  benchmarkServersAsync(callbackId: string): void;
  openTelegramProxy(host: string, port: number, secret: string): boolean;
  verifyVpnAsync(callbackId: string): void;
  fetchVpnGateServersAsync(callbackId: string): void;
  openOvpnProfileAsync(ip: string, callbackId: string): void;
  checkAndroidUpdateAsync(callbackId: string): void;
  startSelfUpdate(apkUrl: string, targetVersion: string): string;
  getSelfUpdateStatus(): string;
  openCachedUpdateApk(): boolean;
  openExternalUrl(url: string): boolean;
  openSystemSettings(target: string): boolean;
  setSystemBarTheme(isDark: boolean): void;
  saveFileToDownloads(filename: string, contentBase64: string, mimeType: string): string;
  requestNetworkPermissions(): void;
  closeApp(restoreDefaults: boolean): void;
}

declare global {
  interface Window {
    AndroidNetworkBridge?: NativeAndroidBridge;
    __anmNativeCallback?: (callbackId: string, jsonPayload: string) => void;
    __anmHandleAndroidBack?: () => boolean;
  }
}

const pendingCallbacks = new Map<string, (payload: unknown) => void>();
let cbSeq = 0;

function ensureCallbackDispatcher() {
  if (typeof window === 'undefined') return;
  if (!window.__anmNativeCallback) {
    window.__anmNativeCallback = (callbackId: string, jsonPayload: string) => {
      const fn = pendingCallbacks.get(callbackId);
      if (!fn) return;
      try {
        fn(JSON.parse(jsonPayload));
      } catch {
        fn({ ok: false, error: 'Malformed native response' });
      }
    };
  }
}

export function isAndroidApp(): boolean {
  return typeof window !== 'undefined' && typeof window.AndroidNetworkBridge !== 'undefined';
}

export function isAndroidBuildMode(): boolean {
  if (isAndroidApp()) return true;
  if (import.meta.env.VITE_ANDROID_BUILD === 'true') return true;
  if (typeof window !== 'undefined') {
    const params = new URLSearchParams(window.location.search);
    if (params.get('android') === '1' || params.get('mode') === 'android') return true;
  }
  return false;
}

export function isAndroidUserAgent(): boolean {
  if (isAndroidApp()) return true;
  if (typeof navigator === 'undefined') return false;
  return /Android/i.test(navigator.userAgent);
}

export function getAndroidPlatformInfo(): AndroidPlatformInfo | null {
  if (!isAndroidApp()) return null;
  try {
    return JSON.parse(window.AndroidNetworkBridge!.getPlatformInfo()) as AndroidPlatformInfo;
  } catch {
    return null;
  }
}

export function getAndroidWifiInfo(): AndroidWifiInfo | null {
  if (!isAndroidApp()) return null;
  try {
    return JSON.parse(window.AndroidNetworkBridge!.getWifiNetworkInfo()) as AndroidWifiInfo;
  } catch {
    return null;
  }
}

export function getAndroidVpnStatus(): AndroidVpnStatus | null {
  if (!isAndroidApp()) return null;
  try {
    return JSON.parse(window.AndroidNetworkBridge!.getVpnStatus()) as AndroidVpnStatus;
  } catch {
    return null;
  }
}

export function toggleAndroidVpnGuard(
  enable: boolean,
  presetId = 'cloudflare',
  dnsPrimary = '1.1.1.1',
  dnsSecondary = '1.0.0.1',
  useDoh = true
): boolean {
  if (!isAndroidApp()) return false;
  try {
    window.AndroidNetworkBridge!.toggleVpnGuard(enable, presetId, dnsPrimary, dnsSecondary, useDoh);
    return true;
  } catch {
    return false;
  }
}

export function startAndroidVpnTunnel(opts: {
  vpnMode: AndroidVpnMode;
  presetId?: string;
  dnsPrimary?: string;
  dnsSecondary?: string;
  useDoh?: boolean;
  serverProtocol?: string;
  serverHost?: string;
  serverPort?: number;
  serverCountry?: string;
  encryption?: AndroidVpnEncryptionConfig;
}): boolean {
  if (!isAndroidApp()) return false;
  try {
    const bridge = window.AndroidNetworkBridge!;
    if (opts.encryption && typeof bridge.startVpnTunnelEncrypted === 'function') {
      bridge.startVpnTunnelEncrypted(
        opts.vpnMode,
        opts.presetId || 'cloudflare',
        opts.dnsPrimary || '1.1.1.1',
        opts.dnsSecondary || '1.0.0.1',
        opts.useDoh ?? true,
        opts.serverProtocol || '',
        opts.serverHost || '',
        opts.serverPort || 0,
        opts.serverCountry || '',
        JSON.stringify(opts.encryption)
      );
    } else {
      bridge.startVpnTunnel(
        opts.vpnMode,
        opts.presetId || 'cloudflare',
        opts.dnsPrimary || '1.1.1.1',
        opts.dnsSecondary || '1.0.0.1',
        opts.useDoh ?? true,
        opts.serverProtocol || '',
        opts.serverHost || '',
        opts.serverPort || 0,
        opts.serverCountry || ''
      );
    }
    return true;
  } catch {
    return false;
  }
}

export function startAndroidSelfUpdate(
  apkUrl: string,
  targetVersion: string
): { ok: boolean; needsPermission?: boolean; error?: string } {
  if (!isAndroidApp()) {
    return { ok: false, error: 'In-app self-update runs inside the installed Android APK' };
  }
  try {
    const raw = window.AndroidNetworkBridge!.startSelfUpdate(apkUrl, targetVersion);
    return JSON.parse(raw) as { ok: boolean; needsPermission?: boolean; error?: string };
  } catch {
    return { ok: false, error: 'Self-update bridge unavailable' };
  }
}

export function getAndroidSelfUpdateStatus(): AndroidSelfUpdateState | null {
  if (!isAndroidApp()) return null;
  try {
    return JSON.parse(window.AndroidNetworkBridge!.getSelfUpdateStatus()) as AndroidSelfUpdateState;
  } catch {
    return null;
  }
}

export function openAndroidCachedUpdateApk(): boolean {
  if (!isAndroidApp()) return false;
  try {
    return Boolean(window.AndroidNetworkBridge!.openCachedUpdateApk());
  } catch {
    return false;
  }
}

export function stopAndroidVpnTunnel(): boolean {
  if (!isAndroidApp()) return false;
  try {
    window.AndroidNetworkBridge!.stopVpnTunnel();
    return true;
  } catch {
    return false;
  }
}

export function openAndroidTelegramProxy(host: string, port: number, secret: string): boolean {
  if (isAndroidApp()) {
    try {
      return Boolean(window.AndroidNetworkBridge!.openTelegramProxy(host, port, secret));
    } catch {
      return false;
    }
  }
  return openAndroidExternalUrl(`https://t.me/proxy?server=${encodeURIComponent(host)}&port=${port}&secret=${encodeURIComponent(secret)}`);
}

export function setAndroidSystemBarTheme(isDark: boolean): void {
  if (!isAndroidApp()) return;
  try {
    window.AndroidNetworkBridge!.setSystemBarTheme(isDark);
  } catch {
    // ignore
  }
}

export function openAndroidExternalUrl(url: string): boolean {
  if (isAndroidApp()) {
    try {
      return Boolean(window.AndroidNetworkBridge!.openExternalUrl(url));
    } catch {
      return false;
    }
  }
  if (typeof window !== 'undefined') {
    const a = document.createElement('a');
    a.href = url;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.click();
    return true;
  }
  return false;
}

export function openAndroidSystemSettings(target: AndroidSettingsTarget): boolean {
  if (!isAndroidApp()) return false;
  try {
    return Boolean(window.AndroidNetworkBridge!.openSystemSettings(target));
  } catch {
    return false;
  }
}

export function requestAndroidPermissions(): void {
  if (!isAndroidApp()) return;
  try {
    window.AndroidNetworkBridge!.requestNetworkPermissions();
  } catch {
    // ignore
  }
}

export function closeAndroidApp(restoreDefaults: boolean): boolean {
  if (!isAndroidApp()) return false;
  try {
    window.AndroidNetworkBridge!.closeApp(restoreDefaults);
    return true;
  } catch {
    return false;
  }
}

export function saveAndroidFile(content: string, filename: string, mimeType = 'text/plain;charset=utf-8'): boolean {
  if (!isAndroidApp()) return false;
  try {
    const bytes = new TextEncoder().encode(content);
    let binary = '';
    for (let i = 0; i < bytes.length; i++) {
      binary += String.fromCharCode(bytes[i]);
    }
    const base64 = btoa(binary);
    const res = JSON.parse(
      window.AndroidNetworkBridge!.saveFileToDownloads(filename, base64, mimeType)
    ) as { ok?: boolean };
    return Boolean(res.ok);
  } catch {
    return false;
  }
}

function invokeNativeAsync<T>(
  prefix: string,
  timeoutMs: number,
  invoke: (callbackId: string) => void,
  fallbackError: T,
  onProgress?: (payload: unknown) => void
): Promise<T> {
  if (!isAndroidApp()) {
    return Promise.resolve(fallbackError);
  }
  ensureCallbackDispatcher();
  const id = `${prefix}_${++cbSeq}_${Date.now()}`;
  const progId = `${id}_progress`;

  return new Promise((resolve) => {
    const timer = window.setTimeout(() => {
      pendingCallbacks.delete(id);
      pendingCallbacks.delete(progId);
      resolve(fallbackError);
    }, timeoutMs);

    if (onProgress) {
      pendingCallbacks.set(progId, onProgress);
    }

    pendingCallbacks.set(id, (raw) => {
      window.clearTimeout(timer);
      pendingCallbacks.delete(id);
      pendingCallbacks.delete(progId);
      resolve(raw as T);
    });

    try {
      invoke(id);
    } catch {
      window.clearTimeout(timer);
      pendingCallbacks.delete(id);
      pendingCallbacks.delete(progId);
      resolve(fallbackError);
    }
  });
}

export function fetchAndroidPublicIp(): Promise<AndroidPublicIpInfo> {
  if (!isAndroidApp()) {
    return fetch('/api/my-ip', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : { ok: false }))
      .then((d: { ip?: string; country?: string; city?: string; isp?: string }) => ({
        ok: Boolean(d.ip),
        ip: d.ip,
        country: d.country,
        city: d.city,
        isp: d.isp,
      }))
      .catch(() => ({ ok: false, error: 'Offline' }));
  }
  return invokeNativeAsync<AndroidPublicIpInfo>(
    'pubip',
    9000,
    (id) => window.AndroidNetworkBridge!.fetchPublicIpAsync(id),
    { ok: false, error: 'IP lookup timed out' }
  );
}

export function runAndroidLanScan(
  subnetPrefix = '',
  onProgress?: (done: number, total: number) => void
): Promise<AndroidLanScanResult> {
  return invokeNativeAsync<AndroidLanScanResult>(
    'lan',
    30000,
    (id) => window.AndroidNetworkBridge!.scanLanAsync(subnetPrefix, id),
    { ok: false, devices: [], error: 'LAN scan unavailable outside Android APK' },
    (p) => {
      const obj = p as { done?: number; total?: number };
      if (onProgress && typeof obj.done === 'number' && typeof obj.total === 'number') {
        onProgress(obj.done, obj.total);
      }
    }
  ).then((data) => {
    const validTypes: LanDeviceType[] = ['router', 'printer', 'pc', 'phone', 'web', 'ssh', 'other'];
    const rawList = Array.isArray(data.devices) ? data.devices : [];
    const devices: LanDevice[] = rawList
      .filter((d) => typeof d?.ip === 'string' && d.ip.length > 0)
      .map((d) => ({
        ip: String(d.ip),
        mac: String(d.mac || '—'),
        hostname: String(d.hostname || d.ip),
        ports: Array.isArray(d.ports) ? d.ports.map(Number).filter(Number.isFinite) : [],
        type: validTypes.includes(d.type as LanDeviceType) ? (d.type as LanDeviceType) : 'other',
        latencyMs: Number(d.latencyMs) || 0,
      }));
    return {
      ok: Boolean(data.ok),
      subnet: data.subnet,
      count: data.count ?? devices.length,
      devices,
      error: data.error,
    };
  });
}

export function runAndroidPing(host: string, count = 3): Promise<AndroidPingResult> {
  return invokeNativeAsync<AndroidPingResult>(
    'ping',
    12000,
    (id) => window.AndroidNetworkBridge!.pingHostAsync(host, count, id),
    { ok: false, error: 'Native ping requires the installed Android APK' }
  );
}

export function runAndroidSpeedTest(
  onProgress?: (prog: AndroidSpeedProgress) => void
): Promise<AndroidSpeedResult> {
  return invokeNativeAsync<AndroidSpeedResult>(
    'spd',
    35000,
    (id) => window.AndroidNetworkBridge!.runSpeedTestAsync(id),
    { ok: false, error: 'Speed test timed out' },
    (p) => {
      if (onProgress) onProgress(p as AndroidSpeedProgress);
    }
  );
}

export function testAndroidPrinter(
  ip: string,
  port = 9100,
  sendTestPage = false
): Promise<AndroidPrinterTestResult> {
  return invokeNativeAsync<AndroidPrinterTestResult>(
    'prt',
    8000,
    (id) => window.AndroidNetworkBridge!.testRawPrinterAsync(ip, port, sendTestPage, id),
    { ok: false, error: 'Printer TCP test requires the installed Android APK' }
  );
}

export function verifyAndroidVpn(): Promise<AndroidVpnVerifyResult> {
  return invokeNativeAsync<AndroidVpnVerifyResult>(
    'vpnchk',
    18000,
    (id) => window.AndroidNetworkBridge!.verifyVpnAsync(id),
    { ok: false, tunnelActive: false, lastError: 'Native VPN audit requires installed Android APK' }
  );
}

export function benchmarkAndroidServers(
  onProgress?: (tested: number, total: number, found: number) => void
): Promise<AndroidBenchmarkResult> {
  return invokeNativeAsync<AndroidBenchmarkResult>(
    'srvbench',
    22000,
    (id) => window.AndroidNetworkBridge!.benchmarkServersAsync(id),
    {
      ok: false,
      tunnelServers: [],
      mtprotoServers: [],
      error: 'Live server benchmark runs directly inside the installed Android APK',
    },
    (p) => {
      const obj = p as { tested?: number; total?: number; found?: number };
      if (onProgress && typeof obj.tested === 'number' && typeof obj.total === 'number') {
        onProgress(obj.tested, obj.total, obj.found || 0);
      }
    }
  );
}

export function fetchAndroidVpnGateServers(): Promise<{
  ok: boolean;
  servers: AndroidVpnGateServer[];
  error?: string;
}> {
  if (!isAndroidApp()) {
    return fetch('/api/vpn/servers', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : { servers: [] }))
      .then((d: { servers?: AndroidVpnGateServer[] }) => ({
        ok: Array.isArray(d.servers) && d.servers.length > 0,
        servers: d.servers || [],
      }))
      .catch(() => ({ ok: false, servers: [], error: 'Unable to load VPN servers' }));
  }
  return invokeNativeAsync<{ ok: boolean; servers: AndroidVpnGateServer[]; error?: string }>(
    'vpngate',
    16000,
    (id) => window.AndroidNetworkBridge!.fetchVpnGateServersAsync(id),
    { ok: false, servers: [], error: 'VPNGate request timed out' }
  );
}

export function openAndroidOvpnProfile(ip: string): Promise<{ ok: boolean; filename?: string; error?: string }> {
  return invokeNativeAsync<{ ok: boolean; filename?: string; error?: string }>(
    'ovpn',
    10000,
    (id) => window.AndroidNetworkBridge!.openOvpnProfileAsync(ip, id),
    { ok: false, error: 'OpenVPN export requires Android APK' }
  );
}

export function checkAndroidApkUpdate(): Promise<AndroidUpdateCheckResult> {
  if (!isAndroidApp()) {
    return fetch('/api/check-update', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : {}))
      .then((d: { tag_name?: string; assets?: Array<{ name: string; size: number; browser_download_url: string }> }) => {
        const apk = (d.assets || []).find((a) => a.name.toLowerCase().endsWith('.apk'));
        return {
          ok: Boolean(d.tag_name),
          latestVersion: (d.tag_name || '').replace(/^v/i, ''),
          apkName: apk?.name || '',
          apkUrl: apk?.browser_download_url || '',
          apkSize: apk?.size || 0,
        };
      })
      .catch(() => ({ ok: false, error: 'Update check unavailable' }));
  }
  return invokeNativeAsync<AndroidUpdateCheckResult>(
    'apkupd',
    12000,
    (id) => window.AndroidNetworkBridge!.checkAndroidUpdateAsync(id),
    { ok: false, error: 'Update check timed out' }
  );
}
