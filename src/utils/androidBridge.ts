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

export interface AndroidVpnStatus {
  active: boolean;
  dnsPrimary: string;
  dnsSecondary: string;
  startedAt: number;
  txPackets: number;
  rxPackets: number;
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

export type AndroidSettingsTarget = 'wifi' | 'hotspot' | 'vpn' | 'private_dns' | 'print' | 'network';

interface NativeAndroidBridge {
  getPlatformInfo(): string;
  getWifiNetworkInfo(): string;
  scanLanAsync(subnetPrefix: string, callbackId: string): void;
  pingHostAsync(host: string, count: number, callbackId: string): void;
  testRawPrinterAsync(ip: string, port: number, sendTestPage: boolean, callbackId: string): void;
  toggleVpnGuard(enable: boolean, dnsPrimary: string, dnsSecondary: string): void;
  getVpnStatus(): string;
  openSystemSettings(target: string): boolean;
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

export function toggleAndroidVpnGuard(enable: boolean, dnsPrimary = '1.1.1.1', dnsSecondary = '9.9.9.9'): boolean {
  if (!isAndroidApp()) return false;
  try {
    window.AndroidNetworkBridge!.toggleVpnGuard(enable, dnsPrimary, dnsSecondary);
    return true;
  } catch {
    return false;
  }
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

export function runAndroidLanScan(
  subnetPrefix = '',
  onProgress?: (done: number, total: number) => void
): Promise<AndroidLanScanResult> {
  if (!isAndroidApp()) {
    return Promise.resolve({ ok: false, devices: [], error: 'Android native bridge unavailable' });
  }
  ensureCallbackDispatcher();
  const id = `lan_${++cbSeq}_${Date.now()}`;
  const progId = `${id}_progress`;

  return new Promise((resolve) => {
    const timeout = window.setTimeout(() => {
      pendingCallbacks.delete(id);
      pendingCallbacks.delete(progId);
      resolve({ ok: false, devices: [], error: 'LAN scan timed out' });
    }, 30000);

    if (onProgress) {
      pendingCallbacks.set(progId, (p) => {
        const obj = p as { done?: number; total?: number };
        if (typeof obj.done === 'number' && typeof obj.total === 'number') {
          onProgress(obj.done, obj.total);
        }
      });
    }

    pendingCallbacks.set(id, (raw) => {
      window.clearTimeout(timeout);
      pendingCallbacks.delete(id);
      pendingCallbacks.delete(progId);
      const data = raw as {
        ok?: boolean;
        subnet?: string;
        count?: number;
        error?: string;
        devices?: Array<{
          ip?: string;
          mac?: string;
          hostname?: string;
          ports?: number[];
          type?: string;
          latencyMs?: number;
        }>;
      };
      const validTypes: LanDeviceType[] = ['router', 'printer', 'pc', 'phone', 'web', 'ssh', 'other'];
      const devices: LanDevice[] = (data.devices || [])
        .filter((d) => typeof d.ip === 'string' && d.ip.length > 0)
        .map((d) => ({
          ip: String(d.ip),
          mac: String(d.mac || '—'),
          hostname: String(d.hostname || d.ip),
          ports: Array.isArray(d.ports) ? d.ports.map(Number).filter(Number.isFinite) : [],
          type: validTypes.includes(d.type as LanDeviceType) ? (d.type as LanDeviceType) : 'other',
          latencyMs: Number(d.latencyMs) || 0,
        }));
      resolve({
        ok: Boolean(data.ok),
        subnet: data.subnet,
        count: data.count ?? devices.length,
        devices,
        error: data.error,
      });
    });

    try {
      window.AndroidNetworkBridge!.scanLanAsync(subnetPrefix, id);
    } catch {
      window.clearTimeout(timeout);
      pendingCallbacks.delete(id);
      pendingCallbacks.delete(progId);
      resolve({ ok: false, devices: [], error: 'Failed to start native LAN scan' });
    }
  });
}

export function runAndroidPing(host: string, count = 3): Promise<AndroidPingResult> {
  if (!isAndroidApp()) {
    return Promise.resolve({ ok: false, error: 'Android native bridge unavailable' });
  }
  ensureCallbackDispatcher();
  const id = `ping_${++cbSeq}_${Date.now()}`;

  return new Promise((resolve) => {
    const timeout = window.setTimeout(() => {
      pendingCallbacks.delete(id);
      resolve({ ok: false, error: 'Ping timed out' });
    }, 12000);

    pendingCallbacks.set(id, (raw) => {
      window.clearTimeout(timeout);
      pendingCallbacks.delete(id);
      resolve(raw as AndroidPingResult);
    });

    try {
      window.AndroidNetworkBridge!.pingHostAsync(host, count, id);
    } catch {
      window.clearTimeout(timeout);
      pendingCallbacks.delete(id);
      resolve({ ok: false, error: 'Failed to invoke native ping' });
    }
  });
}

export function testAndroidPrinter(
  ip: string,
  port = 9100,
  sendTestPage = false
): Promise<AndroidPrinterTestResult> {
  if (!isAndroidApp()) {
    return Promise.resolve({ ok: false, error: 'Android native bridge unavailable' });
  }
  ensureCallbackDispatcher();
  const id = `prt_${++cbSeq}_${Date.now()}`;

  return new Promise((resolve) => {
    const timeout = window.setTimeout(() => {
      pendingCallbacks.delete(id);
      resolve({ ok: false, error: 'Printer test timed out' });
    }, 8000);

    pendingCallbacks.set(id, (raw) => {
      window.clearTimeout(timeout);
      pendingCallbacks.delete(id);
      resolve(raw as AndroidPrinterTestResult);
    });

    try {
      window.AndroidNetworkBridge!.testRawPrinterAsync(ip, port, sendTestPage, id);
    } catch {
      window.clearTimeout(timeout);
      pendingCallbacks.delete(id);
      resolve({ ok: false, error: 'Failed to test printer' });
    }
  });
}
