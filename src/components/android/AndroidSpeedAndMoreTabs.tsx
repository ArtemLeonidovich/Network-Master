import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Download,
  ExternalLink,
  Gauge,
  Globe,
  Moon,
  Power,
  Radio,
  RefreshCw,
  Router,
  ShieldAlert,
  Smartphone,
  Sparkles,
  Sun,
  Trash2,
  Wifi,
} from 'lucide-react';
import { APP_AUTHOR, APP_NAME, APP_VERSION } from '../../constants';
import { Lang } from '../../i18n';
import {
  AndroidPlatformInfo,
  AndroidPublicIpInfo,
  AndroidSelfUpdateState,
  AndroidSpeedProgress,
  AndroidUpdateCheckResult,
  AndroidWifiInfo,
  checkAndroidApkUpdate,
  fetchAndroidPublicIp,
  getAndroidSelfUpdateStatus,
  isAndroidApp,
  openAndroidCachedUpdateApk,
  openAndroidExternalUrl,
  openAndroidSystemSettings,
  requestAndroidPermissions,
  runAndroidSpeedTest,
  startAndroidSelfUpdate,
} from '../../utils/androidBridge';

function compareSemver(a?: string, b?: string): number {
  const pa = String(a || '')
    .replace(/^v/i, '')
    .split('.')
    .map((n) => parseInt(n, 10) || 0);
  const pb = String(b || '')
    .replace(/^v/i, '')
    .split('.')
    .map((n) => parseInt(n, 10) || 0);
  const len = Math.max(pa.length, pb.length, 3);
  for (let i = 0; i < len; i++) {
    const da = pa[i] || 0;
    const db = pb[i] || 0;
    if (da > db) return 1;
    if (da < db) return -1;
  }
  return 0;
}

interface SpeedRecord {
  ts: number;
  pingMs: number;
  jitterMs: number;
  downloadMbps: number;
  uploadMbps: number;
}

const SPEED_HISTORY_KEY = 'anm_android_speed_history_v1';

function loadSpeedHistory(): SpeedRecord[] {
  try {
    const raw = localStorage.getItem(SPEED_HISTORY_KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr.slice(0, 6) : [];
  } catch {
    return [];
  }
}

interface AndroidSpeedTabProps {
  lang: Lang;
  onNotify: (msg: string, kind?: 'success' | 'error') => void;
}

export function AndroidSpeedTab({ lang, onNotify }: AndroidSpeedTabProps) {
  const isUk = lang === 'uk';
  const native = isAndroidApp();

  const [running, setRunning] = useState(false);
  const [phase, setPhase] = useState<'idle' | 'ping' | 'download' | 'upload' | 'done'>('idle');
  const [gaugeMbps, setGaugeMbps] = useState(0);
  const [pingMs, setPingMs] = useState(0);
  const [jitterMs, setJitterMs] = useState(0);
  const [downloadMbps, setDownloadMbps] = useState(0);
  const [uploadMbps, setUploadMbps] = useState(0);
  const [publicIp, setPublicIp] = useState<AndroidPublicIpInfo | null>(null);
  const [history, setHistory] = useState<SpeedRecord[]>(() => loadSpeedHistory());

  useEffect(() => {
    void fetchAndroidPublicIp().then(setPublicIp);
  }, []);

  const saveRecord = (rec: SpeedRecord) => {
    setHistory((prev) => {
      const next = [rec, ...prev].slice(0, 6);
      try {
        localStorage.setItem(SPEED_HISTORY_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  const runWebFallbackSpeedTest = async () => {
    setPhase('ping');
    const samples: number[] = [];
    for (let i = 0; i < 4; i++) {
      const t0 = performance.now();
      await fetch(`/api/speedtest/ping?t=${Date.now()}_${i}`, { cache: 'no-store' });
      samples.push(Math.max(1, Math.round(performance.now() - t0)));
    }
    const avgPing = Math.round(samples.reduce((a, b) => a + b, 0) / samples.length);
    const diffs = samples.slice(1).map((v, idx) => Math.abs(v - samples[idx]));
    const jit = diffs.length ? Math.round(diffs.reduce((a, b) => a + b, 0) / diffs.length) : 0;
    setPingMs(avgPing);
    setJitterMs(jit);

    setPhase('download');
    const d0 = performance.now();
    const dlRes = await fetch(`/api/speedtest/download?bytes=5000000&t=${Date.now()}`, {
      cache: 'no-store',
    });
    const buf = await dlRes.arrayBuffer();
    const dlSec = Math.max(0.05, (performance.now() - d0) / 1000);
    const dlMbps = Number(((buf.byteLength * 8) / (dlSec * 1_000_000)).toFixed(1));
    setDownloadMbps(dlMbps);
    setGaugeMbps(dlMbps);

    setPhase('upload');
    const payload = new Uint8Array(1_500_000);
    const u0 = performance.now();
    await fetch('/api/speedtest/upload', { method: 'POST', body: payload });
    const ulSec = Math.max(0.05, (performance.now() - u0) / 1000);
    const ulMbps = Number(((payload.byteLength * 8) / (ulSec * 1_000_000)).toFixed(1));
    setUploadMbps(ulMbps);
    setGaugeMbps(ulMbps);

    setPhase('done');
    saveRecord({
      ts: Date.now(),
      pingMs: avgPing,
      jitterMs: jit,
      downloadMbps: dlMbps,
      uploadMbps: ulMbps,
    });
  };

  const handleStartTest = async () => {
    if (running) return;
    setRunning(true);
    setPhase('ping');
    setGaugeMbps(0);
    setPingMs(0);
    setJitterMs(0);
    setDownloadMbps(0);
    setUploadMbps(0);

    if (!native) {
      try {
        await runWebFallbackSpeedTest();
      } catch {
        onNotify(isUk ? 'Помилка тесту швидкості' : 'Speed test failed', 'error');
        setPhase('idle');
      } finally {
        setRunning(false);
      }
      return;
    }

    const res = await runAndroidSpeedTest((prog: AndroidSpeedProgress) => {
      setPhase(prog.phase);
      if (prog.pingMs > 0) setPingMs(prog.pingMs);
      if (prog.jitterMs >= 0) setJitterMs(prog.jitterMs);
      if (prog.downloadMbps && prog.downloadMbps > 0) setDownloadMbps(prog.downloadMbps);
      if (prog.phase === 'download') {
        setDownloadMbps(prog.mbps);
        setGaugeMbps(prog.mbps);
      } else if (prog.phase === 'upload') {
        setUploadMbps(prog.mbps);
        setGaugeMbps(prog.mbps);
      }
    });

    setRunning(false);
    if (res.ok) {
      const dl = Number(res.downloadMbps || 0);
      const ul = Number(res.uploadMbps || 0);
      const p = Number(res.pingMs || 0);
      const j = Number(res.jitterMs || 0);
      setPingMs(p);
      setJitterMs(j);
      setDownloadMbps(dl);
      setUploadMbps(ul);
      setGaugeMbps(dl);
      setPhase('done');
      saveRecord({ ts: Date.now(), pingMs: p, jitterMs: j, downloadMbps: dl, uploadMbps: ul });
    } else {
      setPhase('idle');
      onNotify(
        res.error || (isUk ? 'Не вдалося виміряти швидкість' : 'Failed to run speed test'),
        'error'
      );
    }
  };

  // Semi-circle SVG radial progress (0..300 Mbps logarithmic curve)
  const norm = Math.min(1, Math.log10(1 + Math.max(0, gaugeMbps)) / Math.log10(301));
  const arcLen = 283; // ~PI * 90
  const dashOffset = arcLen * (1 - norm);

  const phaseLabel =
    phase === 'ping'
      ? isUk
        ? 'Вимірювання Ping…'
        : 'Measuring Ping…'
      : phase === 'download'
        ? isUk
          ? 'Завантаження…'
          : 'Testing Download…'
        : phase === 'upload'
          ? isUk
            ? 'Відвантаження…'
            : 'Testing Upload…'
          : phase === 'done'
            ? isUk
              ? 'Готово'
              : 'Completed'
            : isUk
              ? 'Готовий до тесту'
              : 'Ready';

  return (
    <div className="space-y-4">
      <section className="rounded-2xl bg-white dark:bg-[#1B2838] border border-[#C5D2DF] dark:border-[#2A3F54] p-4 shadow-sm">
        <div className="flex items-center justify-between gap-2 mb-2">
          <span className="text-xs font-semibold uppercase tracking-wider text-[#4F6070] dark:text-[#8F98A0]">
            {isUk ? 'Тест швидкості інтернету' : 'Internet Speed Test'}
          </span>
          <span className="text-xs font-mono text-[#1A75B8] dark:text-[#66C0F4]">{phaseLabel}</span>
        </div>

        {/* Radial Gauge */}
        <div className="relative flex flex-col items-center justify-center py-2">
          <svg viewBox="0 0 220 130" className="w-full max-w-[260px] overflow-visible">
            <path
              d="M 20 110 A 90 90 0 0 1 200 110"
              fill="none"
              stroke="currentColor"
              strokeWidth="14"
              strokeLinecap="round"
              className="text-[#DCE5EE] dark:text-[#101822]"
            />
            <path
              d="M 20 110 A 90 90 0 0 1 200 110"
              fill="none"
              stroke="currentColor"
              strokeWidth="14"
              strokeLinecap="round"
              strokeDasharray={arcLen}
              strokeDashoffset={dashOffset}
              className="text-[#1A75B8] dark:text-[#66C0F4] transition-all duration-300"
            />
          </svg>
          <div className="-mt-12 text-center">
            <div className="text-4xl font-mono font-bold tabular-nums text-[#171A21] dark:text-white leading-none">
              {gaugeMbps > 0 ? gaugeMbps.toFixed(1) : '0.0'}
            </div>
            <div className="mt-1 text-xs font-semibold uppercase tracking-wider text-[#6B7C8D] dark:text-[#8F98A0]">
              Mbps
            </div>
          </div>
        </div>

        {/* Metrics Grid */}
        <div className="mt-4 grid grid-cols-3 gap-2">
          <div className="rounded-xl bg-[#F4F7FA] dark:bg-[#101822] p-3 border border-[#D7E2EC] dark:border-[#2A3F54] text-center">
            <div className="text-[10px] uppercase tracking-wider text-[#6B7C8D] dark:text-[#8F98A0]">
              Ping / Jitter
            </div>
            <div className="mt-1 text-sm font-mono font-bold tabular-nums text-[#171A21] dark:text-white">
              {pingMs > 0 ? `${pingMs} / ${jitterMs}` : '—'}
            </div>
            <div className="text-[10px] text-[#6B7C8D] dark:text-[#8F98A0]">ms</div>
          </div>

          <div className="rounded-xl bg-[#F4F7FA] dark:bg-[#101822] p-3 border border-[#D7E2EC] dark:border-[#2A3F54] text-center">
            <div className="text-[10px] uppercase tracking-wider text-[#6B7C8D] dark:text-[#8F98A0] flex items-center justify-center gap-1">
              <ArrowDown className="w-3 h-3 text-[#1A75B8] dark:text-[#66C0F4]" />
              <span>{isUk ? 'Прийом' : 'Down'}</span>
            </div>
            <div className="mt-1 text-sm font-mono font-bold tabular-nums text-[#1A75B8] dark:text-[#66C0F4]">
              {downloadMbps > 0 ? downloadMbps.toFixed(1) : '—'}
            </div>
            <div className="text-[10px] text-[#6B7C8D] dark:text-[#8F98A0]">Mbps</div>
          </div>

          <div className="rounded-xl bg-[#F4F7FA] dark:bg-[#101822] p-3 border border-[#D7E2EC] dark:border-[#2A3F54] text-center">
            <div className="text-[10px] uppercase tracking-wider text-[#6B7C8D] dark:text-[#8F98A0] flex items-center justify-center gap-1">
              <ArrowUp className="w-3 h-3 text-emerald-600 dark:text-[#A4D007]" />
              <span>{isUk ? 'Віддача' : 'Up'}</span>
            </div>
            <div className="mt-1 text-sm font-mono font-bold tabular-nums text-emerald-700 dark:text-[#A4D007]">
              {uploadMbps > 0 ? uploadMbps.toFixed(1) : '—'}
            </div>
            <div className="text-[10px] text-[#6B7C8D] dark:text-[#8F98A0]">Mbps</div>
          </div>
        </div>

        <button
          type="button"
          onClick={() => void handleStartTest()}
          disabled={running}
          className="mt-4 w-full min-h-[52px] rounded-2xl bg-[#1A75B8] hover:bg-[#15639D] dark:bg-[#66C0F4] dark:hover:bg-[#53B1E8] text-white dark:text-[#0F1722] font-bold text-base flex items-center justify-center gap-2 transition-all active:scale-[0.98] disabled:opacity-60"
        >
          {running ? (
            <RefreshCw className="w-5 h-5 animate-spin" />
          ) : (
            <Gauge className="w-5 h-5" />
          )}
          <span>
            {running
              ? phaseLabel
              : isUk
                ? 'Запустити тест швидкості'
                : 'Start Speed Test'}
          </span>
        </button>

        {publicIp?.ok && publicIp.ip && (
          <div className="mt-3 flex items-center justify-between text-xs text-[#4F6070] dark:text-[#8F98A0] px-1">
            <span className="flex items-center gap-1.5 truncate">
              <Globe className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{publicIp.isp || publicIp.country || 'Internet'}</span>
            </span>
            <span className="font-mono tabular-nums shrink-0">{publicIp.ip}</span>
          </div>
        )}
      </section>

      {/* Recent Speed History */}
      {history.length > 0 && (
        <section className="rounded-2xl bg-white dark:bg-[#1B2838] border border-[#C5D2DF] dark:border-[#2A3F54] p-4 shadow-sm">
          <div className="flex items-center justify-between mb-2.5">
            <h3 className="text-sm font-bold text-[#171A21] dark:text-white">
              {isUk ? 'Останні вимірювання' : 'Recent Results'}
            </h3>
            <button
              type="button"
              onClick={() => {
                setHistory([]);
                try {
                  localStorage.removeItem(SPEED_HISTORY_KEY);
                } catch {
                  // ignore
                }
              }}
              className="min-h-[36px] px-2 text-xs text-[#6B7C8D] hover:text-red-500 flex items-center gap-1"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>{isUk ? 'Очистити' : 'Clear'}</span>
            </button>
          </div>
          <div className="space-y-2">
            {history.map((item) => (
              <div
                key={item.ts}
                className="rounded-xl bg-[#F4F7FA] dark:bg-[#101822] border border-[#D7E2EC] dark:border-[#2A3F54] px-3 py-2.5 flex items-center justify-between text-xs font-mono tabular-nums"
              >
                <span className="text-[#6B7C8D] dark:text-[#8F98A0]">
                  {new Date(item.ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                </span>
                <span className="text-[#171A21] dark:text-white">{item.pingMs} ms</span>
                <span className="text-[#1A75B8] dark:text-[#66C0F4]">↓ {item.downloadMbps.toFixed(1)}</span>
                <span className="text-emerald-700 dark:text-[#A4D007]">↑ {item.uploadMbps.toFixed(1)}</span>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

interface AndroidMoreTabProps {
  lang: Lang;
  darkMode: boolean;
  wifi: AndroidWifiInfo | null;
  platform: AndroidPlatformInfo | null;
  onChangeLang: (lang: Lang) => void;
  onToggleDarkMode: () => void;
  onRequestExit: () => void;
  onNotify: (msg: string, kind?: 'success' | 'error') => void;
}

export function AndroidMoreTab({
  lang,
  darkMode,
  wifi,
  platform,
  onChangeLang,
  onToggleDarkMode,
  onRequestExit,
  onNotify,
}: AndroidMoreTabProps) {
  const isUk = lang === 'uk';
  const native = isAndroidApp();

  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [updateInfo, setUpdateInfo] = useState<AndroidUpdateCheckResult | null>(null);
  const [selfUpdate, setSelfUpdate] = useState<AndroidSelfUpdateState | null>(() =>
    getAndroidSelfUpdateStatus()
  );

  useEffect(() => {
    if (!native) return;
    const onUpdateEvent = (e: Event) => {
      const detail = (e as CustomEvent<AndroidSelfUpdateState>).detail;
      if (detail && typeof detail === 'object') {
        setSelfUpdate(detail);
        if (detail.stage === 'error' && detail.message) {
          onNotify(detail.message, 'error');
        } else if (detail.stage === 'installed') {
          onNotify(
            isUk
              ? 'Оновлення встановлено! Додаток перезапускається…'
              : 'Update installed! Relaunching app…'
          );
        }
      }
    };
    window.addEventListener('anm-android-update-state', onUpdateEvent);
    return () => window.removeEventListener('anm-android-update-state', onUpdateEvent);
  }, [native, isUk, onNotify]);

  const handleCheckUpdate = useCallback(async () => {
    setCheckingUpdate(true);
    const res = await checkAndroidApkUpdate();
    setCheckingUpdate(false);
    setUpdateInfo(res);
    if (!res.ok) {
      onNotify(
        res.error || (isUk ? 'Не вдалося перевірити оновлення APK' : 'Failed to check APK updates'),
        'error'
      );
    }
  }, [isUk, onNotify]);

  const currentVer = platform?.versionName || APP_VERSION;
  const hasNewerVersion =
    Boolean(updateInfo?.ok && updateInfo.latestVersion) &&
    compareSemver(updateInfo!.latestVersion, currentVer) > 0;

  const isUpdatingNow =
    selfUpdate?.stage === 'downloading' ||
    selfUpdate?.stage === 'verifying' ||
    selfUpdate?.stage === 'installing';

  const handleStartSelfUpdate = () => {
    if (!updateInfo?.apkUrl || !updateInfo.latestVersion) return;
    if (!native) {
      openAndroidExternalUrl(updateInfo.apkUrl);
      return;
    }
    const res = startAndroidSelfUpdate(updateInfo.apkUrl, updateInfo.latestVersion);
    if (!res.ok) {
      onNotify(
        res.error || (isUk ? 'Не вдалося запустити самооновлення' : 'Unable to start self-update'),
        'error'
      );
    } else if (res.needsPermission) {
      onNotify(
        isUk
          ? 'Дозвольте встановлення оновлень для цього додатку — завантаження почнеться автоматично'
          : 'Allow app installs for this app — download will start automatically'
      );
    }
  };

  const gatewayUrl = wifi?.gateway ? `http://${wifi.gateway}` : 'http://192.168.1.1';

  return (
    <div className="space-y-4">
      {/* Android Hotspot & System Tools */}
      <section className="rounded-2xl bg-white dark:bg-[#1B2838] border border-[#C5D2DF] dark:border-[#2A3F54] p-4 shadow-sm space-y-3">
        <div>
          <h3 className="text-sm font-bold text-[#171A21] dark:text-white">
            {isUk ? 'Точка доступу та системні інструменти' : 'Hotspot & System Tools'}
          </h3>
          <p className="text-xs text-[#4F6070] dark:text-[#8F98A0]">
            {isUk
              ? 'Швидкий перехід до системних параметрів Android'
              : 'Direct access to native Android network controls'}
          </p>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => openAndroidSystemSettings('hotspot')}
            className="min-h-[54px] rounded-xl bg-[#F4F7FA] dark:bg-[#101822] hover:bg-[#DCE5EE] dark:hover:bg-[#223447] border border-[#D7E2EC] dark:border-[#2A3F54] px-3 py-2.5 text-left flex items-center gap-2.5"
          >
            <Radio className="w-5 h-5 text-[#1A75B8] dark:text-[#66C0F4] shrink-0" />
            <div className="min-w-0">
              <div className="text-xs font-semibold text-[#171A21] dark:text-white truncate">
                {isUk ? 'Точка Wi-Fi' : 'Wi-Fi Hotspot'}
              </div>
              <div className="text-[10px] text-[#6B7C8D] dark:text-[#8F98A0] truncate">
                {isUk ? 'Роздача інтернету' : 'Tethering'}
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => openAndroidSystemSettings('wifi')}
            className="min-h-[54px] rounded-xl bg-[#F4F7FA] dark:bg-[#101822] hover:bg-[#DCE5EE] dark:hover:bg-[#223447] border border-[#D7E2EC] dark:border-[#2A3F54] px-3 py-2.5 text-left flex items-center gap-2.5"
          >
            <Wifi className="w-5 h-5 text-[#1A75B8] dark:text-[#66C0F4] shrink-0" />
            <div className="min-w-0">
              <div className="text-xs font-semibold text-[#171A21] dark:text-white truncate">
                Wi-Fi
              </div>
              <div className="text-[10px] text-[#6B7C8D] dark:text-[#8F98A0] truncate">
                {isUk ? 'Мережі Android' : 'Android Wi-Fi'}
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => openAndroidExternalUrl(gatewayUrl)}
            className="min-h-[54px] rounded-xl bg-[#F4F7FA] dark:bg-[#101822] hover:bg-[#DCE5EE] dark:hover:bg-[#223447] border border-[#D7E2EC] dark:border-[#2A3F54] px-3 py-2.5 text-left flex items-center gap-2.5"
          >
            <Router className="w-5 h-5 text-[#1A75B8] dark:text-[#66C0F4] shrink-0" />
            <div className="min-w-0">
              <div className="text-xs font-semibold text-[#171A21] dark:text-white truncate">
                {isUk ? 'Роутер' : 'Router Admin'}
              </div>
              <div className="text-[10px] font-mono text-[#6B7C8D] dark:text-[#8F98A0] truncate">
                {wifi?.gateway || '192.168.1.1'}
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              requestAndroidPermissions();
              onNotify(
                isUk
                  ? 'Запит дозволів Android (Wi-Fi / Сповіщення) надіслано'
                  : 'Android permissions requested (Wi-Fi / Notifications)'
              );
            }}
            className="min-h-[54px] rounded-xl bg-[#F4F7FA] dark:bg-[#101822] hover:bg-[#DCE5EE] dark:hover:bg-[#223447] border border-[#D7E2EC] dark:border-[#2A3F54] px-3 py-2.5 text-left flex items-center gap-2.5"
          >
            <ShieldAlert className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0" />
            <div className="min-w-0">
              <div className="text-xs font-semibold text-[#171A21] dark:text-white truncate">
                {isUk ? 'Дозволи' : 'Permissions'}
              </div>
              <div className="text-[10px] text-[#6B7C8D] dark:text-[#8F98A0] truncate">
                {isUk ? 'SSID та VPN' : 'SSID & VPN'}
              </div>
            </div>
          </button>
        </div>
      </section>

      {/* Appearance & Language */}
      <section className="rounded-2xl bg-white dark:bg-[#1B2838] border border-[#C5D2DF] dark:border-[#2A3F54] p-4 shadow-sm space-y-3">
        <h3 className="text-sm font-bold text-[#171A21] dark:text-white">
          {isUk ? 'Інтерфейс і мова' : 'Appearance & Language'}
        </h3>

        <div className="flex items-center justify-between gap-3">
          <span className="text-xs text-[#4F6070] dark:text-[#B8C7D4]">
            {isUk ? 'Тема оформлення' : 'Theme'}
          </span>
          <button
            type="button"
            onClick={onToggleDarkMode}
            className="min-h-[42px] px-3.5 rounded-xl bg-[#F4F7FA] dark:bg-[#101822] border border-[#C5D2DF] dark:border-[#2A3F54] text-xs font-semibold text-[#171A21] dark:text-white flex items-center gap-2"
          >
            {darkMode ? (
              <>
                <Sun className="w-4 h-4 text-[#66C0F4]" />
                <span>{isUk ? 'Темна' : 'Dark'}</span>
              </>
            ) : (
              <>
                <Moon className="w-4 h-4 text-[#1A75B8]" />
                <span>{isUk ? 'Світла' : 'Light'}</span>
              </>
            )}
          </button>
        </div>

        <div className="flex items-center justify-between gap-3">
          <span className="text-xs text-[#4F6070] dark:text-[#B8C7D4]">
            {isUk ? 'Мова додатку' : 'Language'}
          </span>
          <div className="inline-flex p-1 rounded-xl bg-[#DCE5EE] dark:bg-[#101822] border border-[#C5D2DF] dark:border-[#2A3F54]">
            <button
              type="button"
              onClick={() => onChangeLang('uk')}
              className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold ${
                lang === 'uk'
                  ? 'bg-white dark:bg-[#2A475E] text-[#171A21] dark:text-white shadow-sm'
                  : 'text-[#4F6070] dark:text-[#8F98A0]'
              }`}
            >
              Українська
            </button>
            <button
              type="button"
              onClick={() => onChangeLang('en')}
              className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold ${
                lang === 'en'
                  ? 'bg-white dark:bg-[#2A475E] text-[#171A21] dark:text-white shadow-sm'
                  : 'text-[#4F6070] dark:text-[#8F98A0]'
              }`}
            >
              English
            </button>
          </div>
        </div>
      </section>

      {/* Native Android APK Updates & Device Info */}
      <section className="rounded-2xl bg-white dark:bg-[#1B2838] border border-[#C5D2DF] dark:border-[#2A3F54] p-4 shadow-sm space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Smartphone className="w-4 h-4 text-[#1A75B8] dark:text-[#66C0F4] shrink-0" />
            <div className="min-w-0">
              <div className="text-sm font-bold text-[#171A21] dark:text-white truncate">
                {APP_NAME}
              </div>
              <div className="text-[11px] text-[#4F6070] dark:text-[#8F98A0]">
                Android v{platform?.versionName || APP_VERSION} · {APP_AUTHOR}
              </div>
            </div>
          </div>
        </div>

        {platform && (
          <div className="rounded-xl bg-[#F4F7FA] dark:bg-[#101822] px-3 py-2 border border-[#D7E2EC] dark:border-[#2A3F54] text-[11px] font-mono text-[#4F6070] dark:text-[#B8C7D4]">
            {platform.manufacturer} {platform.model} · Android {platform.androidRelease} (API{' '}
            {platform.sdkInt})
          </div>
        )}

        <button
          type="button"
          onClick={() => void handleCheckUpdate()}
          disabled={checkingUpdate}
          className="w-full min-h-[46px] rounded-xl bg-[#F4F7FA] dark:bg-[#101822] hover:bg-[#DCE5EE] dark:hover:bg-[#223447] border border-[#C5D2DF] dark:border-[#2A3F54] text-xs font-semibold text-[#171A21] dark:text-white flex items-center justify-center gap-2 disabled:opacity-60"
        >
          <RefreshCw className={`w-4 h-4 ${checkingUpdate ? 'animate-spin' : ''}`} />
          <span>
            {checkingUpdate
              ? isUk
                ? 'Перевірка оновлень APK…'
                : 'Checking APK updates…'
              : isUk
                ? 'Перевірити оновлення Android APK'
                : 'Check Android APK Updates'}
          </span>
        </button>

        {updateInfo?.ok && (
          <div className="rounded-xl bg-[#F4F7FA] dark:bg-[#101822] p-3 border border-[#D7E2EC] dark:border-[#2A3F54] space-y-2.5">
            <div className="flex items-center gap-2 text-xs">
              {hasNewerVersion ? (
                <Sparkles className="w-4 h-4 text-[#1A75B8] dark:text-[#66C0F4] shrink-0" />
              ) : (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-[#A4D007] shrink-0" />
              )}
              <span className="text-[#171A21] dark:text-white font-semibold">
                {hasNewerVersion
                  ? isUk
                    ? `Доступна нова версія v${updateInfo.latestVersion}`
                    : `New version v${updateInfo.latestVersion} available`
                  : isUk
                    ? `У вас найновіша версія (v${currentVer})`
                    : `You are up to date (v${currentVer})`}
              </span>
            </div>

            {updateInfo.apkUrl && (
              <>
                <button
                  type="button"
                  disabled={isUpdatingNow}
                  onClick={handleStartSelfUpdate}
                  className="w-full min-h-[48px] rounded-xl bg-[#1A75B8] hover:bg-[#15639D] dark:bg-[#66C0F4] dark:hover:bg-[#53B1E8] text-white dark:text-[#0F1722] text-xs font-bold flex items-center justify-center gap-2 disabled:opacity-60 transition-colors"
                >
                  {isUpdatingNow ? (
                    <RefreshCw className="w-4 h-4 animate-spin" />
                  ) : (
                    <Download className="w-4 h-4" />
                  )}
                  <span>
                    {isUpdatingNow
                      ? isUk
                        ? `Оновлення… ${selfUpdate?.percent || 0}%`
                        : `Updating… ${selfUpdate?.percent || 0}%`
                      : hasNewerVersion
                        ? isUk
                          ? `Оновити додаток до v${updateInfo.latestVersion}`
                          : `Update App to v${updateInfo.latestVersion}`
                        : isUk
                          ? `Перевстановити v${updateInfo.latestVersion}`
                          : `Reinstall v${updateInfo.latestVersion}`}
                    {!isUpdatingNow && updateInfo.apkSize
                      ? ` (${(updateInfo.apkSize / (1024 * 1024)).toFixed(1)} MB)`
                      : ''}
                  </span>
                </button>

                <p className="text-[11px] text-[#4F6070] dark:text-[#8F98A0] leading-snug">
                  {isUk
                    ? 'Додаток сам завантажить і встановить нову версію поверх поточної зі збереженням усіх налаштувань та автоматично перезапуститься.'
                    : 'The app downloads and installs the update in-place while keeping all settings, then relaunches automatically.'}
                </p>

                {/* Live Self-Update Progress / Status */}
                {selfUpdate && selfUpdate.stage !== 'idle' && (
                  <div
                    className={`rounded-xl p-2.5 border text-xs space-y-2 ${
                      selfUpdate.stage === 'error'
                        ? 'bg-red-50 dark:bg-red-950/40 border-red-200 dark:border-red-800/60 text-red-700 dark:text-red-300'
                        : 'bg-white dark:bg-[#1B2838] border-[#C5D2DF] dark:border-[#2A3F54] text-[#171A21] dark:text-white'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="flex items-start gap-1.5 leading-snug">
                        {selfUpdate.stage === 'error' && (
                          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                        )}
                        <span>{selfUpdate.message}</span>
                      </span>
                      {selfUpdate.stage === 'downloading' && (
                        <span className="font-mono font-bold tabular-nums shrink-0 text-[#1A75B8] dark:text-[#66C0F4]">
                          {selfUpdate.percent}%
                        </span>
                      )}
                    </div>

                    {(selfUpdate.stage === 'downloading' ||
                      selfUpdate.stage === 'verifying' ||
                      selfUpdate.stage === 'installing') && (
                      <div className="space-y-1">
                        <div className="h-1.5 w-full rounded-full bg-[#DCE5EE] dark:bg-[#101822] overflow-hidden">
                          <div
                            className="h-full rounded-full bg-[#1A75B8] dark:bg-[#66C0F4] transition-all duration-200"
                            style={{ width: `${Math.max(8, selfUpdate.percent || 0)}%` }}
                          />
                        </div>
                        {selfUpdate.totalBytes && selfUpdate.totalBytes > 0 ? (
                          <div className="text-[10px] font-mono tabular-nums text-[#6B7C8D] dark:text-[#8F98A0] text-right">
                            {((selfUpdate.downloadedBytes || 0) / (1024 * 1024)).toFixed(1)} /{' '}
                            {(selfUpdate.totalBytes / (1024 * 1024)).toFixed(1)} MB
                          </div>
                        ) : null}
                      </div>
                    )}

                    {selfUpdate.signatureMismatch && (
                      <button
                        type="button"
                        onClick={() => openAndroidCachedUpdateApk()}
                        className="w-full min-h-[40px] rounded-lg bg-[#1A75B8] dark:bg-[#66C0F4] text-white dark:text-[#0F1722] text-xs font-bold"
                      >
                        {isUk ? 'Відкрити завантажений APK вручну' : 'Open Cached APK Manually'}
                      </button>
                    )}
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => openAndroidExternalUrl(updateInfo.apkUrl!)}
                  className="w-full min-h-[38px] rounded-lg text-[11px] font-semibold text-[#4F6070] dark:text-[#8F98A0] hover:text-[#1A75B8] dark:hover:text-[#66C0F4] flex items-center justify-center gap-1.5"
                >
                  <span>
                    {isUk ? 'Або завантажити APK через браузер' : 'Or download APK via browser'}
                  </span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </button>
              </>
            )}
          </div>
        )}

        {native && (
          <button
            type="button"
            onClick={onRequestExit}
            className="w-full min-h-[46px] rounded-xl border border-red-300 dark:border-red-900/60 bg-red-50/70 dark:bg-red-950/30 text-red-700 dark:text-red-300 text-xs font-bold flex items-center justify-center gap-2"
          >
            <Power className="w-4 h-4" />
            <span>{isUk ? 'Вийти з додатку' : 'Exit App'}</span>
          </button>
        )}
      </section>
    </div>
  );
}
