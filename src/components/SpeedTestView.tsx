import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  Copy,
  Eye,
  EyeOff,
  Gauge,
  Play,
  RefreshCw,
  Square,
  Trash2,
} from 'lucide-react';
import { Lang } from '../i18n';

interface SpeedHistoryEntry {
  id: string;
  timestamp: string;
  ip: string;
  isp?: string;
  pingMs: number;
  jitterMs: number;
  downloadMbps: number;
  uploadMbps: number;
}

type TestPhase = 'idle' | 'ping' | 'download' | 'upload' | 'done' | 'error';

interface SpeedTestViewProps {
  lang: Lang;
  hideLocalIdentity: boolean;
  onHideLocalIdentityChange: (v: boolean) => void;
}

const HISTORY_KEY = 'network_master_speedtest_history_v1';
const SCALE_TICKS = [0, 5, 10, 25, 50, 100, 250, 500, 1000];

function mapMbpsToRatio(mbps: number): number {
  const v = Math.max(0, Math.min(1000, mbps));
  for (let i = 0; i < SCALE_TICKS.length - 1; i++) {
    const a = SCALE_TICKS[i];
    const b = SCALE_TICKS[i + 1];
    if (v <= b) {
      const local = (v - a) / (b - a);
      return (i + local) / (SCALE_TICKS.length - 1);
    }
  }
  return 1;
}

function maskIp(ip: string): string {
  if (!ip || ip === '—') return '•••.•••.•••.•••';
  return ip.includes(':') ? '••••:••••:••••' : '•••.•••.•••.•••';
}

function loadHistory(): SpeedHistoryEntry[] {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed.slice(0, 15) as SpeedHistoryEntry[]) : [];
  } catch {
    return [];
  }
}

export function SpeedTestView({
  lang,
  hideLocalIdentity,
  onHideLocalIdentityChange,
}: SpeedTestViewProps) {
  const isUk = lang === 'uk';
  const [phase, setPhase] = useState<TestPhase>('idle');
  const [progress, setProgress] = useState(0);
  const [liveMbps, setLiveMbps] = useState(0);
  const [pingMs, setPingMs] = useState<number | null>(null);
  const [jitterMs, setJitterMs] = useState<number | null>(null);
  const [downloadMbps, setDownloadMbps] = useState<number | null>(null);
  const [uploadMbps, setUploadMbps] = useState<number | null>(null);
  const [dlSeries, setDlSeries] = useState<number[]>([]);
  const [ulSeries, setUlSeries] = useState<number[]>([]);
  const [errorMsg, setErrorMsg] = useState('');

  const [myIp, setMyIp] = useState('');
  const [myIsp, setMyIsp] = useState('');
  const [isLocalIp, setIsLocalIp] = useState(false);
  const [myLocation, setMyLocation] = useState('');
  const [checkingIp, setCheckingIp] = useState(false);
  const [copiedIp, setCopiedIp] = useState(false);
  const [history, setHistory] = useState<SpeedHistoryEntry[]>(() => loadHistory());

  const abortRef = useRef<AbortController | null>(null);
  const running = phase === 'ping' || phase === 'download' || phase === 'upload';

  const fetchMyIp = async () => {
    setCheckingIp(true);
    try {
      const res = await fetch('/api/my-ip', { cache: 'no-store' });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const data = (await res.json()) as {
        ip?: string;
        isLocal?: boolean;
        isp?: string;
        org?: string;
        country?: string;
        city?: string;
      };
      setMyIp(data.ip || 'unknown');
      setIsLocalIp(Boolean(data.isLocal));
      setMyIsp(data.isp || data.org || '');
      const locParts = [data.city, data.country].filter(Boolean);
      setMyLocation(locParts.join(', '));
    } catch {
      setMyIp('—');
      setMyIsp('');
      setMyLocation('');
    } finally {
      setCheckingIp(false);
    }
  };

  useEffect(() => {
    void fetchMyIp();
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(HISTORY_KEY, JSON.stringify(history.slice(0, 15)));
    } catch {
      // ignore
    }
  }, [history]);

  const stopTest = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setPhase('idle');
    setProgress(0);
    setLiveMbps(0);
  };

  const runSpeedTest = async () => {
    if (running) {
      stopTest();
      return;
    }

    const ctrl = new AbortController();
    abortRef.current = ctrl;

    setErrorMsg('');
    setPingMs(null);
    setJitterMs(null);
    setDownloadMbps(null);
    setUploadMbps(null);
    setDlSeries([]);
    setUlSeries([]);
    setLiveMbps(0);
    setProgress(4);

    try {
      // Refresh IP silently if missing
      let resolvedIp = myIp;
      let resolvedIsp = myIsp;
      if (!resolvedIp || resolvedIp === '—') {
        try {
          const r = await fetch('/api/my-ip', { cache: 'no-store', signal: ctrl.signal });
          if (r.ok) {
            const d = (await r.json()) as {
              ip?: string;
              isLocal?: boolean;
              isp?: string;
              org?: string;
              country?: string;
              city?: string;
            };
            resolvedIp = d.ip || 'unknown';
            resolvedIsp = d.isp || d.org || '';
            setMyIp(resolvedIp);
            setIsLocalIp(Boolean(d.isLocal));
            setMyIsp(resolvedIsp);
            setMyLocation([d.city, d.country].filter(Boolean).join(', '));
          }
        } catch {
          // ignore
        }
      }

      // 1. Ping & Jitter (8 real HTTP RTT samples)
      setPhase('ping');
      const rtts: number[] = [];
      for (let i = 0; i < 8; i++) {
        if (ctrl.signal.aborted) return;
        const t0 = performance.now();
        const res = await fetch(`/api/speedtest/ping?t=${Date.now()}_${i}`, {
          cache: 'no-store',
          signal: ctrl.signal,
        });
        if (!res.ok) throw new Error('Ping endpoint error');
        await res.arrayBuffer();
        const dt = performance.now() - t0;
        rtts.push(dt);
        setPingMs(Number(Math.min(...rtts).toFixed(1)));
        if (rtts.length > 1) {
          let diffSum = 0;
          for (let j = 1; j < rtts.length; j++) {
            diffSum += Math.abs(rtts[j] - rtts[j - 1]);
          }
          setJitterMs(Number((diffSum / (rtts.length - 1)).toFixed(1)));
        }
        setProgress(4 + Math.round(((i + 1) / 8) * 16));
      }
      const finalPing = Number(Math.min(...rtts).toFixed(1));
      let jSum = 0;
      for (let j = 1; j < rtts.length; j++) jSum += Math.abs(rtts[j] - rtts[j - 1]);
      const finalJitter = rtts.length > 1 ? Number((jSum / (rtts.length - 1)).toFixed(1)) : 0;
      setPingMs(finalPing);
      setJitterMs(finalJitter);

      // 2. Download test (progressive payloads with streaming read)
      setPhase('download');
      const dlSamples: number[] = [];
      const dlSizes = [1024 * 1024, 3 * 1024 * 1024, 6 * 1024 * 1024];
      let dlTotalBytes = 0;
      const dlStartAll = performance.now();

      for (let idx = 0; idx < dlSizes.length; idx++) {
        if (ctrl.signal.aborted) return;
        const size = dlSizes[idx];
        const res = await fetch(`/api/speedtest/download?bytes=${size}&r=${Date.now()}`, {
          cache: 'no-store',
          signal: ctrl.signal,
        });
        if (!res.ok) throw new Error('Download endpoint error');

        if (res.body && typeof res.body.getReader === 'function') {
          const reader = res.body.getReader();
          const tChunkStart = performance.now();
          let chunkBytes = 0;
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            if (value) {
              chunkBytes += value.byteLength;
              dlTotalBytes += value.byteLength;
              const elapsedSec = Math.max(0.02, (performance.now() - tChunkStart) / 1000);
              const instMbps = (chunkBytes * 8) / elapsedSec / 1_000_000;
              if (chunkBytes >= 65536) {
                setLiveMbps(instMbps);
                if (dlSamples.length < 40) {
                  dlSamples.push(Number(instMbps.toFixed(1)));
                  setDlSeries([...dlSamples]);
                } else {
                  dlSamples.shift();
                  dlSamples.push(Number(instMbps.toFixed(1)));
                  setDlSeries([...dlSamples]);
                }
              }
            }
          }
        } else {
          const buf = await res.arrayBuffer();
          dlTotalBytes += buf.byteLength;
        }
        const elapsedTotalSec = Math.max(0.02, (performance.now() - dlStartAll) / 1000);
        const avgSoFar = (dlTotalBytes * 8) / elapsedTotalSec / 1_000_000;
        setDownloadMbps(Number(avgSoFar.toFixed(1)));
        setLiveMbps(avgSoFar);
        setProgress(20 + Math.round(((idx + 1) / dlSizes.length) * 40));
      }

      const dlElapsedSec = Math.max(0.02, (performance.now() - dlStartAll) / 1000);
      const finalDl = Number(((dlTotalBytes * 8) / dlElapsedSec / 1_000_000).toFixed(1));
      setDownloadMbps(finalDl);

      // 3. Upload test (progressive binary POST uploads)
      setPhase('upload');
      setLiveMbps(0);
      const ulSamples: number[] = [];
      const ulSizes = [512 * 1024, 1536 * 1024, 3 * 1024 * 1024];
      let ulTotalBytes = 0;
      const ulStartAll = performance.now();

      for (let idx = 0; idx < ulSizes.length; idx++) {
        if (ctrl.signal.aborted) return;
        const payload = new Uint8Array(ulSizes[idx]);
        // Fill deterministically so compression proxies don't distort upload measurement
        for (let p = 0; p < payload.length; p += 16) {
          payload[p] = (p * 31 + idx * 17) & 0xff;
        }
        const t0 = performance.now();
        const res = await fetch('/api/speedtest/upload', {
          method: 'POST',
          headers: { 'Content-Type': 'application/octet-stream' },
          body: payload,
          signal: ctrl.signal,
        });
        if (!res.ok) throw new Error('Upload endpoint error');
        await res.json();
        const dtSec = Math.max(0.02, (performance.now() - t0) / 1000);
        const passMbps = (payload.byteLength * 8) / dtSec / 1_000_000;
        ulTotalBytes += payload.byteLength;
        ulSamples.push(Number(passMbps.toFixed(1)));
        setUlSeries([...ulSamples]);
        setLiveMbps(passMbps);
        const avgUl = (ulTotalBytes * 8) / Math.max(0.02, (performance.now() - ulStartAll) / 1000) / 1_000_000;
        setUploadMbps(Number(avgUl.toFixed(1)));
        setProgress(60 + Math.round(((idx + 1) / ulSizes.length) * 40));
      }

      const ulElapsedSec = Math.max(0.02, (performance.now() - ulStartAll) / 1000);
      const finalUl = Number(((ulTotalBytes * 8) / ulElapsedSec / 1_000_000).toFixed(1));
      setUploadMbps(finalUl);
      setLiveMbps(finalDl);
      setProgress(100);
      setPhase('done');

      const entry: SpeedHistoryEntry = {
        id: `spd-${Date.now()}`,
        timestamp: new Date().toLocaleTimeString(isUk ? 'uk-UA' : 'en-GB', {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        }),
        ip: resolvedIp || '—',
        isp: resolvedIsp || undefined,
        pingMs: finalPing,
        jitterMs: finalJitter,
        downloadMbps: finalDl,
        uploadMbps: finalUl,
      };
      setHistory((prev) => [entry, ...prev].slice(0, 15));
    } catch (err) {
      if ((err as { name?: string })?.name === 'AbortError') return;
      setPhase('error');
      setErrorMsg(
        isUk
          ? 'Не вдалося завершити тест швидкості. Перевірте з’єднання з сервером.'
          : 'Speed test failed. Please check the connection to the server.'
      );
    } finally {
      abortRef.current = null;
    }
  };

  // SVG gauge geometry
  const gaugeRatio = useMemo(() => mapMbpsToRatio(liveMbps), [liveMbps]);
  const needleDeg = -120 + gaugeRatio * 240; // -120deg (left) to +120deg (right)
  const cx = 160;
  const cy = 152;
  const r = 116;

  const arcPoint = (deg: number, radius = r) => {
    const rad = ((deg - 90) * Math.PI) / 180;
    return {
      x: cx + radius * Math.cos(rad),
      y: cy + radius * Math.sin(rad),
    };
  };

  const describeArc = (startDeg: number, endDeg: number, radius = r) => {
    const s = arcPoint(startDeg, radius);
    const e = arcPoint(endDeg, radius);
    const largeArc = endDeg - startDeg > 180 ? 1 : 0;
    return `M ${s.x.toFixed(1)} ${s.y.toFixed(1)} A ${radius} ${radius} 0 ${largeArc} 1 ${e.x.toFixed(1)} ${e.y.toFixed(1)}`;
  };

  const activeEndDeg = Math.max(-119.5, -120 + gaugeRatio * 240);
  const phaseColor =
    phase === 'upload'
      ? '#A4D007'
      : phase === 'ping'
        ? '#F59E0B'
        : '#66C0F4';

  const phaseLabel =
    phase === 'ping'
      ? isUk
        ? 'Вимірювання Ping…'
        : 'Measuring Ping…'
      : phase === 'download'
        ? isUk
          ? 'Тест завантаження (Download)…'
          : 'Testing Download…'
        : phase === 'upload'
          ? isUk
            ? 'Тест відвантаження (Upload)…'
            : 'Testing Upload…'
          : phase === 'done'
            ? isUk
              ? 'Тест завершено'
              : 'Test complete'
            : phase === 'error'
              ? isUk
                ? 'Помилка тесту'
                : 'Test error'
              : isUk
                ? 'Готово до запуску'
                : 'Ready to start';

  // Live throughput chart geometry
  const chartMax = useMemo(() => {
    const all = [...dlSeries, ...ulSeries];
    const peak = all.length ? Math.max(...all) : 10;
    return Math.max(10, Math.ceil(peak * 1.15));
  }, [dlSeries, ulSeries]);

  const toPolyline = (vals: number[], w = 520, h = 110) => {
    if (!vals.length) return '';
    if (vals.length === 1) {
      const y = h - (vals[0] / chartMax) * (h - 14) - 6;
      return `0,${y.toFixed(1)} ${w},${y.toFixed(1)}`;
    }
    return vals
      .map((v, i) => {
        const x = (i / (vals.length - 1)) * w;
        const y = h - (Math.min(chartMax, v) / chartMax) * (h - 14) - 6;
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');
  };

  const displayedIp = hideLocalIdentity ? maskIp(myIp) : myIp || '—';

  return (
    <div className="space-y-6">
      {/* Top IP Strip */}
      <section className="rounded-xl bg-white dark:bg-[#2A475E]/65 border border-[#C5D2DF] dark:border-[#3A5A75]/70 px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-xs text-[#4F6070] dark:text-[#8F98A0]">
            <span>{isUk ? 'Ваша поточна IP-адреса' : 'Your current IP address'}</span>
            <span aria-hidden="true">·</span>
            <span>{isUk ? 'Вимірювання через поточний сервер' : 'Measured against active server'}</span>
          </div>
          <div className="mt-0.5 flex flex-wrap items-baseline gap-x-4 gap-y-1">
            <span className="text-xl font-bold font-mono tabular-nums text-[#171A21] dark:text-white">
              {checkingIp ? (isUk ? 'Визначення…' : 'Detecting…') : displayedIp}
            </span>
            <span className="text-xs text-[#4F6070] dark:text-[#B8C7D4]">
              <span className="text-[#6B7C8D] dark:text-[#8F98A0]">
                {isUk ? 'Провайдер: ' : 'ISP: '}
              </span>
              <span className="font-semibold text-[#171A21] dark:text-[#E3ECF3]">
                {hideLocalIdentity
                  ? '•••'
                  : checkingIp
                    ? '…'
                    : myIsp
                      ? `${myIsp}${myLocation ? ` (${myLocation})` : ''}`
                      : isLocalIp
                        ? isUk
                          ? 'Локальна мережа'
                          : 'Local network'
                        : isUk
                          ? 'Не визначено'
                          : 'Unavailable'}
              </span>
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void fetchMyIp()}
            disabled={checkingIp}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-[#C5D2DF] dark:border-[#3A5A75] bg-[#F4F7FA] dark:bg-[#101822] text-[#171A21] dark:text-[#C7D5E0] hover:bg-[#DCE8F2] dark:hover:bg-[#2A475E] disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${checkingIp ? 'animate-spin' : ''}`} />
            {isUk ? 'Оновити IP' : 'Refresh IP'}
          </button>
          <button
            type="button"
            onClick={() => {
              if (!myIp || hideLocalIdentity) return;
              void navigator.clipboard.writeText(myIp);
              setCopiedIp(true);
              window.setTimeout(() => setCopiedIp(false), 1600);
            }}
            disabled={!myIp || hideLocalIdentity}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-[#C5D2DF] dark:border-[#3A5A75] bg-[#F4F7FA] dark:bg-[#101822] text-[#171A21] dark:text-[#C7D5E0] hover:bg-[#DCE8F2] dark:hover:bg-[#2A475E] disabled:opacity-50 cursor-pointer"
          >
            {copiedIp ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            {copiedIp ? (isUk ? 'Скопійовано' : 'Copied') : isUk ? 'Копіювати' : 'Copy'}
          </button>
          <button
            type="button"
            onClick={() => onHideLocalIdentityChange(!hideLocalIdentity)}
            aria-pressed={hideLocalIdentity}
            className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border cursor-pointer ${
              hideLocalIdentity
                ? 'bg-indigo-600 hover:bg-indigo-700 border-indigo-500 text-white'
                : 'bg-[#F4F7FA] hover:bg-[#DCE8F2] dark:bg-[#101822] dark:hover:bg-[#2A475E] border-[#C5D2DF] dark:border-[#3A5A75] text-[#171A21] dark:text-[#E3ECF3]'
            }`}
          >
            {hideLocalIdentity ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            {hideLocalIdentity ? (isUk ? 'IP приховано' : 'IP hidden') : isUk ? 'Сховати IP' : 'Hide IP'}
          </button>
        </div>
      </section>

      {/* Main Gauge + KPI + Chart */}
      <section className="rounded-xl bg-white dark:bg-[#2A475E]/65 border border-[#C5D2DF] dark:border-[#3A5A75]/70 p-6">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          {/* Speedometer Gauge */}
          <div className="lg:col-span-5 flex flex-col items-center">
            <div className="relative w-full max-w-[320px]">
              <svg
                viewBox="0 0 320 232"
                className="w-full h-auto"
                role="img"
                aria-label={isUk ? 'Спідометр швидкості інтернету' : 'Internet speed gauge'}
              >
                {/* Background track */}
                <path
                  d={describeArc(-120, 120)}
                  fill="none"
                  strokeWidth="16"
                  strokeLinecap="round"
                  className="stroke-[#DCE5EE] dark:stroke-[#101822]"
                />
                {/* Active progress arc */}
                {liveMbps > 0 && (
                  <path
                    d={describeArc(-120, activeEndDeg)}
                    fill="none"
                    stroke={phaseColor}
                    strokeWidth="16"
                    strokeLinecap="round"
                    style={{ transition: 'stroke 180ms ease' }}
                  />
                )}
                {/* Scale ticks */}
                {SCALE_TICKS.map((tick, idx) => {
                  const deg = -120 + (idx / (SCALE_TICKS.length - 1)) * 240;
                  const inner = arcPoint(deg, r - 18);
                  const outer = arcPoint(deg, r - 11);
                  const lbl = arcPoint(deg, r - 31);
                  return (
                    <g key={tick}>
                      <line
                        x1={inner.x}
                        y1={inner.y}
                        x2={outer.x}
                        y2={outer.y}
                        strokeWidth="1.5"
                        className="stroke-[#6B7C8D] dark:stroke-[#8F98A0]"
                      />
                      <text
                        x={lbl.x}
                        y={lbl.y + 3}
                        textAnchor="middle"
                        className="fill-[#5B6E7F] dark:fill-[#8F98A0] text-[9.5px] font-mono tabular-nums"
                      >
                        {tick}
                      </text>
                    </g>
                  );
                })}
                {/* Rotating needle */}
                <g
                  transform={`rotate(${needleDeg.toFixed(1)} ${cx} ${cy})`}
                  style={{ transition: 'transform 160ms cubic-bezier(0.16, 1, 0.3, 1)' }}
                >
                  <line
                    x1={cx}
                    y1={cy}
                    x2={cx}
                    y2={cy - r + 24}
                    stroke={phaseColor}
                    strokeWidth="3"
                    strokeLinecap="round"
                  />
                </g>
                <circle
                  cx={cx}
                  cy={cy}
                  r="8"
                  className="fill-[#171A21] dark:fill-white stroke-[#DCE5EE] dark:stroke-[#2A475E]"
                  strokeWidth="2.5"
                />
                {/* Digital readout */}
                <text
                  x={cx}
                  y={cy + 42}
                  textAnchor="middle"
                  className="fill-[#171A21] dark:fill-white text-[34px] font-bold font-mono tabular-nums"
                >
                  {liveMbps.toFixed(liveMbps >= 100 ? 0 : 1)}
                </text>
                <text
                  x={cx}
                  y={cy + 62}
                  textAnchor="middle"
                  className="fill-[#5B6E7F] dark:fill-[#8F98A0] text-[12px] font-medium"
                >
                  {isUk ? 'Мбіт/с' : 'Mbps'}
                </text>
              </svg>
            </div>

            <div className="mt-1 flex flex-col items-center gap-3 w-full max-w-[260px]">
              <div className="text-xs font-medium text-[#4F6070] dark:text-[#B8C7D4] text-center">
                {phaseLabel}
              </div>

              {running && (
                <div className="w-full h-1.5 rounded-full bg-[#DCE5EE] dark:bg-[#101822] overflow-hidden">
                  <div
                    className="h-full bg-[#1A9FFF] dark:bg-[#66C0F4] transition-all duration-150"
                    style={{ width: `${Math.min(100, Math.max(4, progress))}%` }}
                  />
                </div>
              )}

              <button
                type="button"
                onClick={() => void runSpeedTest()}
                className={`w-full inline-flex items-center justify-center gap-2 px-6 py-3 text-sm font-semibold rounded-lg transition-all cursor-pointer ${
                  running
                    ? 'bg-red-600 hover:bg-red-700 text-white'
                    : 'steam-btn-primary'
                }`}
              >
                {running ? (
                  <>
                    <Square className="w-4 h-4" />
                    {isUk ? 'Зупинити тест' : 'Stop test'}
                  </>
                ) : (
                  <>
                    <Play className="w-4 h-4" />
                    {phase === 'done'
                      ? isUk
                        ? 'Повторити тест'
                        : 'Run again'
                      : isUk
                        ? 'Почати тест'
                        : 'Start test'}
                  </>
                )}
              </button>

              {errorMsg && (
                <p className="text-xs text-red-600 dark:text-red-400 text-center">{errorMsg}</p>
              )}
            </div>
          </div>

          {/* Right side: 4 KPI metrics + live SVG chart */}
          <div className="lg:col-span-7 space-y-6">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pb-5 border-b border-[#D7E2EC] dark:border-[#3A5A75]/60">
              <div>
                <div className="text-xs text-[#5B6E7F] dark:text-[#8F98A0]">Ping</div>
                <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-[#171A21] dark:text-white">
                  {pingMs !== null ? pingMs.toFixed(1) : '—'}
                </div>
                <div className="text-[11px] text-[#6B7C8D] dark:text-[#8F98A0]">ms</div>
              </div>
              <div>
                <div className="text-xs text-[#5B6E7F] dark:text-[#8F98A0]">Jitter</div>
                <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-[#171A21] dark:text-white">
                  {jitterMs !== null ? jitterMs.toFixed(1) : '—'}
                </div>
                <div className="text-[11px] text-[#6B7C8D] dark:text-[#8F98A0]">ms</div>
              </div>
              <div>
                <div className="flex items-center gap-1 text-xs text-[#1A75B8] dark:text-[#66C0F4] font-medium">
                  <ArrowDown className="w-3.5 h-3.5" />
                  Download
                </div>
                <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-[#171A21] dark:text-white">
                  {downloadMbps !== null ? downloadMbps.toFixed(1) : '—'}
                </div>
                <div className="text-[11px] text-[#6B7C8D] dark:text-[#8F98A0]">
                  {isUk ? 'Мбіт/с' : 'Mbps'}
                </div>
              </div>
              <div>
                <div className="flex items-center gap-1 text-xs text-[#4C6B22] dark:text-[#A4D007] font-medium">
                  <ArrowUp className="w-3.5 h-3.5" />
                  Upload
                </div>
                <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-[#171A21] dark:text-white">
                  {uploadMbps !== null ? uploadMbps.toFixed(1) : '—'}
                </div>
                <div className="text-[11px] text-[#6B7C8D] dark:text-[#8F98A0]">
                  {isUk ? 'Мбіт/с' : 'Mbps'}
                </div>
              </div>
            </div>

            {/* Live Throughput Chart */}
            <div>
              <div className="flex items-center justify-between gap-2 mb-2 text-xs">
                <span className="font-semibold text-[#171A21] dark:text-white flex items-center gap-1.5">
                  <Gauge className="w-3.5 h-3.5 text-[#1A75B8] dark:text-[#66C0F4]" />
                  {isUk ? 'Графік швидкості в реальному часі' : 'Live throughput graph'}
                </span>
                <span className="font-mono tabular-nums text-[11px] text-[#6B7C8D] dark:text-[#8F98A0]">
                  {isUk ? `макс. ${chartMax} Мбіт/с` : `max ${chartMax} Mbps`}
                </span>
              </div>
              <div className="rounded-lg bg-[#F4F7FA] dark:bg-[#101822] border border-[#D7E2EC] dark:border-[#3A5A75]/60 p-3">
                <svg viewBox="0 0 520 116" className="w-full h-[120px]">
                  {[0.25, 0.5, 0.75, 1].map((frac) => {
                    const y = 110 - frac * 96 - 4;
                    return (
                      <line
                        key={frac}
                        x1="0"
                        y1={y}
                        x2="520"
                        y2={y}
                        strokeWidth="1"
                        className="stroke-[#D7E2EC] dark:stroke-[#233344]"
                      />
                    );
                  })}
                  {dlSeries.length > 0 && (
                    <polyline
                      fill="none"
                      strokeWidth="2.5"
                      strokeLinejoin="round"
                      strokeLinecap="round"
                      className="stroke-[#1A75B8] dark:stroke-[#66C0F4]"
                      points={toPolyline(dlSeries)}
                    />
                  )}
                  {ulSeries.length > 0 && (
                    <polyline
                      fill="none"
                      strokeWidth="2.5"
                      strokeLinejoin="round"
                      strokeLinecap="round"
                      className="stroke-[#4C6B22] dark:stroke-[#A4D007]"
                      points={toPolyline(ulSeries)}
                    />
                  )}
                  {!dlSeries.length && !ulSeries.length && (
                    <text
                      x="260"
                      y="62"
                      textAnchor="middle"
                      className="fill-[#6B7C8D] dark:fill-[#8F98A0] text-[12px]"
                    >
                      {isUk
                        ? 'Натисніть «Почати тест», щоб побачити графік швидкості'
                        : 'Click "Start test" to plot live throughput'}
                    </text>
                  )}
                </svg>
                <div className="mt-2 flex items-center gap-4 text-[11px] text-[#4F6070] dark:text-[#8F98A0]">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-3 h-0.5 bg-[#1A75B8] dark:bg-[#66C0F4] inline-block" />
                    Download
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-3 h-0.5 bg-[#4C6B22] dark:bg-[#A4D007] inline-block" />
                    Upload
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* History Table */}
      <section className="rounded-xl bg-white dark:bg-[#2A475E]/65 border border-[#C5D2DF] dark:border-[#3A5A75]/70 overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#D7E2EC] dark:border-[#3A5A75]/60 flex items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-[#171A21] dark:text-white">
              {isUk ? 'Історія вимірювань' : 'Recent Measurements'}
            </h2>
            <p className="text-xs text-[#5B6E7F] dark:text-[#8F98A0]">
              {isUk ? 'Збережено локально у браузері' : 'Stored locally in your browser'}
            </p>
          </div>
          {history.length > 0 && (
            <button
              type="button"
              onClick={() => setHistory([])}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md border border-[#C5D2DF] dark:border-[#3A5A75] text-[#4F6070] dark:text-[#C7D5E0] hover:text-red-600 dark:hover:text-red-400 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              {isUk ? 'Очистити' : 'Clear'}
            </button>
          )}
        </div>

        {history.length === 0 ? (
          <div className="px-5 py-8 text-center text-xs text-[#6B7C8D] dark:text-[#8F98A0]">
            {isUk
              ? 'Ще немає збережених тестів швидкості.'
              : 'No speed tests recorded yet.'}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-[#F4F7FA] dark:bg-[#101822]/70 text-[#4F6070] dark:text-[#8F98A0]">
                <tr>
                  <th className="text-left font-semibold px-5 py-2.5">
                    {isUk ? 'Час' : 'Time'}
                  </th>
                  <th className="text-left font-semibold px-4 py-2.5">IP</th>
                  <th className="text-right font-semibold px-4 py-2.5">Ping (ms)</th>
                  <th className="text-right font-semibold px-4 py-2.5">Jitter (ms)</th>
                  <th className="text-right font-semibold px-4 py-2.5">Download</th>
                  <th className="text-right font-semibold px-5 py-2.5">Upload</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E3ECF3] dark:divide-[#3A5A75]/45">
                {history.map((row) => (
                  <tr
                    key={row.id}
                    className="hover:bg-[#F4F7FA]/70 dark:hover:bg-[#1B2838]/55 transition-colors"
                  >
                    <td className="px-5 py-2.5 font-mono tabular-nums text-[#4F6070] dark:text-[#B8C7D4]">
                      {row.timestamp}
                    </td>
                    <td className="px-4 py-2.5 font-mono tabular-nums text-[#171A21] dark:text-white">
                      <div>{hideLocalIdentity ? maskIp(row.ip) : row.ip}</div>
                      {row.isp && (
                        <div className="text-[10px] font-sans text-[#6B7C8D] dark:text-[#8F98A0] truncate max-w-[180px]">
                          {hideLocalIdentity ? '•••' : row.isp}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums text-[#171A21] dark:text-white">
                      {row.pingMs.toFixed(1)}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums text-[#4F6070] dark:text-[#B8C7D4]">
                      {row.jitterMs.toFixed(1)}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums font-semibold text-[#1A75B8] dark:text-[#66C0F4]">
                      {row.downloadMbps.toFixed(1)} {isUk ? 'Мбіт/с' : 'Mbps'}
                    </td>
                    <td className="px-5 py-2.5 text-right font-mono tabular-nums font-semibold text-[#4C6B22] dark:text-[#A4D007]">
                      {row.uploadMbps.toFixed(1)} {isUk ? 'Мбіт/с' : 'Mbps'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
