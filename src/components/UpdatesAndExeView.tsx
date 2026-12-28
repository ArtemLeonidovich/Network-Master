import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Package,
  RefreshCw,
} from 'lucide-react';
import {
  APP_AUTHOR,
  APP_NAME,
  APP_VERSION,
  CHANGELOG,
  EXE_DOWNLOAD_FILENAME,
  UPDATE_CHECK_ENDPOINT,
  compareSemver,
} from '../constants';
import { Lang, UI_TEXT } from '../i18n';

interface UpdatesAndExeViewProps {
  lang: Lang;
}

interface ReleaseAsset {
  name: string;
  size: number;
  browser_download_url: string;
}

interface RemoteRelease {
  tag_name: string;
  name: string;
  body: string;
  published_at: string;
  assets: ReleaseAsset[];
}

type UpdateState =
  | { status: 'idle' }
  | { status: 'checking' }
  | { status: 'up-to-date'; version: string; exeAsset?: ReleaseAsset; checkedAt: string }
  | { status: 'available'; version: string; notes: string; exeAsset?: ReleaseAsset; checkedAt: string }
  | { status: 'no-releases'; checkedAt: string }
  | { status: 'error'; code?: number; checkedAt: string };

const AUTO_CHECK_KEY = 'network_master_autocheck_v1';

export function UpdatesAndExeView({ lang }: UpdatesAndExeViewProps) {
  const t = UI_TEXT[lang];
  const [updateState, setUpdateState] = useState<UpdateState>({ status: 'idle' });
  const [downloadingExe, setDownloadingExe] = useState(false);
  const [downloadProgress, setDownloadProgress] = useState<{
    percent: number | null;
    loadedBytes: number;
    totalBytes: number;
  } | null>(null);
  const [exeNotice, setExeNotice] = useState<{ kind: 'success' | 'info'; text: string } | null>(null);
  const [autoCheck, setAutoCheck] = useState<boolean>(() => {
    try {
      return localStorage.getItem(AUTO_CHECK_KEY) === 'true';
    } catch {
      return false;
    }
  });

  const checkForUpdates = useCallback(async (): Promise<{ asset?: ReleaseAsset; version?: string }> => {
    setUpdateState({ status: 'checking' });
    const now = new Date().toLocaleTimeString(lang === 'uk' ? 'uk-UA' : 'en-US');
    try {
      let data: (RemoteRelease & { status?: string; code?: number }) | null = null;
      let statusCode = 0;

      // Prefer same-origin cached proxy to avoid browser CORS / rate limits
      try {
        const proxyRes = await fetch('/api/check-update', { cache: 'no-store' });
        statusCode = proxyRes.status;
        if (proxyRes.ok) {
          const json = (await proxyRes.json()) as RemoteRelease & { status?: string; code?: number };
          if (json.status === 'no-releases') {
            setUpdateState({ status: 'no-releases', checkedAt: now });
            return {};
          }
          if (json.tag_name || (json.assets && json.assets.length > 0)) {
            data = json;
          }
        }
      } catch {
        // Fallback to direct API below
      }

      if (!data) {
        const response = await fetch(UPDATE_CHECK_ENDPOINT, {
          headers: { Accept: 'application/vnd.github+json' },
        });
        statusCode = response.status;
        if (response.status === 404) {
          setUpdateState({ status: 'no-releases', checkedAt: now });
          return {};
        }
        if (!response.ok) {
          setUpdateState({ status: 'error', code: response.status, checkedAt: now });
          return {};
        }
        data = (await response.json()) as RemoteRelease;
      }

      const latestTag = (data.tag_name || '').trim().replace(/^v/i, '');
      const exeAssets = (data.assets || []).filter((a) =>
        a.name.toLowerCase().endsWith('.exe')
      );
      const exeAsset =
        (latestTag ? exeAssets.find((a) => a.name.includes(latestTag)) : undefined) || exeAssets[0];

      if (latestTag && compareSemver(latestTag, APP_VERSION) > 0) {
        setUpdateState({
          status: 'available',
          version: latestTag,
          notes: data.body || '',
          exeAsset,
          checkedAt: now,
        });
      } else if (latestTag || statusCode === 200) {
        setUpdateState({
          status: 'up-to-date',
          version: latestTag || APP_VERSION,
          exeAsset,
          checkedAt: now,
        });
      } else {
        setUpdateState({ status: 'no-releases', checkedAt: now });
      }
      return { asset: exeAsset, version: latestTag || undefined };
    } catch {
      setUpdateState({ status: 'error', checkedAt: now });
      return {};
    }
  }, [lang]);

  useEffect(() => {
    try {
      localStorage.setItem(AUTO_CHECK_KEY, String(autoCheck));
    } catch {
      // ignore
    }
  }, [autoCheck]);

  useEffect(() => {
    if (autoCheck) {
      void checkForUpdates();
    }
  }, [autoCheck, checkForUpdates]);

  const resolveExeDownloadName = (versionOverride?: string): string => {
    const cleanVer = (versionOverride || APP_VERSION).replace(/^v/i, '').trim();
    if (/^\d+\.\d+\.\d+$/.test(cleanVer)) {
      return `${APP_NAME.replace(/\s+/g, '')} v${cleanVer}.exe`;
    }
    return EXE_DOWNLOAD_FILENAME;
  };

  const formatBytes = (bytes: number): string => {
    if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  };

  const streamToBlobDownload = async (url: string, fallbackName: string, expectedSize?: number) => {
    const res = await fetch(url);
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const contentLen = parseInt(res.headers.get('Content-Length') || '', 10);
    const total = Number.isFinite(contentLen) && contentLen > 0 ? contentLen : expectedSize || 0;
    const relVer = (res.headers.get('X-Release-Version') || '').trim().replace(/^v/i, '');
    const finalName = /^\d+\.\d+\.\d+$/.test(relVer)
      ? resolveExeDownloadName(relVer)
      : fallbackName;

    setDownloadProgress({ percent: total > 0 ? 0 : null, loadedBytes: 0, totalBytes: total });

    let blob: Blob;
    if (res.body && typeof res.body.getReader === 'function') {
      const reader = res.body.getReader();
      const chunks: Uint8Array[] = [];
      let loaded = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          chunks.push(value);
          loaded += value.byteLength;
          setDownloadProgress({
            percent: total > 0 ? Math.min(100, Math.round((loaded / total) * 100)) : null,
            loadedBytes: loaded,
            totalBytes: total,
          });
        }
      }
      blob = new Blob(chunks as BlobPart[], { type: 'application/octet-stream' });
    } else {
      blob = await res.blob();
      setDownloadProgress({ percent: 100, loadedBytes: blob.size, totalBytes: blob.size });
    }

    const objUrl = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = objUrl;
    link.download = finalName;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(objUrl);
    return finalName;
  };

  const triggerAssetDownload = async (asset: ReleaseAsset, versionOverride?: string) => {
    const cleanVer = (versionOverride || APP_VERSION).replace(/^v/i, '').trim();
    const downloadName = resolveExeDownloadName(cleanVer);
    const proxyUrl = `/api/download-exe?version=${encodeURIComponent(cleanVer)}`;
    try {
      try {
        return await streamToBlobDownload(proxyUrl, downloadName, asset.size);
      } catch {
        // fall through to direct fetch
      }
      try {
        return await streamToBlobDownload(asset.browser_download_url, downloadName, asset.size);
      } catch {
        const link = document.createElement('a');
        link.href = asset.browser_download_url;
        link.download = downloadName;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        return downloadName;
      }
    } finally {
      setTimeout(() => setDownloadProgress(null), 900);
    }
  };

  const handleDownloadExe = async () => {
    setExeNotice(null);
    setDownloadingExe(true);
    try {
      let asset: ReleaseAsset | undefined;
      let releaseVer: string | undefined;
      if (updateState.status === 'available' || updateState.status === 'up-to-date') {
        asset = updateState.exeAsset;
        releaseVer = updateState.version;
      }
      if (!asset) {
        const latest = await checkForUpdates();
        asset = latest.asset;
        releaseVer = latest.version;
      }
      if (asset) {
        const effectiveVer = releaseVer || APP_VERSION;
        const finalName = await triggerAssetDownload(asset, effectiveVer);
        const isStale = releaseVer ? compareSemver(releaseVer, APP_VERSION) < 0 : false;
        setExeNotice({
          kind: isStale ? 'info' : 'success',
          text: isStale
            ? t.exeStalePublishedNotice(EXE_DOWNLOAD_FILENAME, finalName, (asset.size / 1024).toFixed(0))
            : t.exeReadyFromRelease(finalName, (asset.size / 1024).toFixed(0)),
        });
      } else {
        setExeNotice({
          kind: 'info',
          text: t.exeNotPublishedYet(EXE_DOWNLOAD_FILENAME),
        });
      }
    } finally {
      setDownloadingExe(false);
    }
  };

  const handleUpdateProgram = async (version: string, existingAsset?: ReleaseAsset) => {
    setExeNotice(null);
    setDownloadingExe(true);
    try {
      const checked = existingAsset ? { asset: existingAsset, version } : await checkForUpdates();
      const asset = checked.asset;
      const effectiveVer = checked.version || version;
      const targetExeName = resolveExeDownloadName(effectiveVer);
      if (asset) {
        const finalName = await triggerAssetDownload(asset, effectiveVer);
        setExeNotice({
          kind: 'success',
          text: t.exeReadyFromRelease(finalName, (asset.size / 1024).toFixed(0)),
        });
      } else {
        setExeNotice({
          kind: 'info',
          text: t.exeNotPublishedYet(targetExeName),
        });
      }
    } finally {
      setDownloadingExe(false);
    }
  };

  return (
    <div className="space-y-8">
      {/* Portable Windows App Download (EXE only) */}
      <section className="rounded-xl bg-white dark:bg-[#2A475E]/65 border border-[#C5D2DF] dark:border-[#3A5A75]/70 overflow-hidden">
        <div className="px-6 py-5 border-b border-[#C5D2DF] dark:border-[#3A5A75]/60 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-[#171A21] dark:text-white flex items-center gap-2">
              <Package className="w-4 h-4 text-[#1A75B8] dark:text-[#66C0F4] shrink-0" />
              {t.portableTitle}
            </h2>
            <p className="mt-1 text-xs text-[#4F6070] dark:text-[#B8C7D4]">
              {t.portableHint(EXE_DOWNLOAD_FILENAME)}
            </p>
          </div>
          <span className="text-xs font-mono tabular-nums text-[#4F6070] dark:text-[#8F98A0] shrink-0">
            v{APP_VERSION}
          </span>
        </div>

        <div className="p-6 space-y-4">
          <div className="space-y-2 max-w-md">
            <button
              type="button"
              onClick={handleDownloadExe}
              disabled={downloadingExe}
              className="steam-btn-green inline-flex items-center gap-2 px-5 py-2.5 text-xs font-bold rounded-lg transition-all disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer shadow-sm"
            >
              <Download className="w-4 h-4" />
              {downloadingExe ? t.searchingExe : t.downloadExeBtn(EXE_DOWNLOAD_FILENAME)}
            </button>

            {downloadingExe && downloadProgress && (
              <div className="space-y-1">
                <div className="h-2 w-full rounded-full bg-[#DCE5EE] dark:bg-[#101822] overflow-hidden border border-[#C5D2DF]/60 dark:border-[#3A5A75]/60">
                  <div
                    className={`h-full bg-[#5C7E10] dark:bg-[#A4D007] transition-all duration-150 ${
                      downloadProgress.percent === null ? 'animate-pulse w-2/3' : ''
                    }`}
                    style={
                      downloadProgress.percent !== null
                        ? { width: `${downloadProgress.percent}%` }
                        : undefined
                    }
                  />
                </div>
                <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-[#4F6070] dark:text-[#B8C7D4]">
                  <span>
                    {downloadProgress.percent !== null ? `${downloadProgress.percent}%` : '…'}
                  </span>
                  <span>
                    {formatBytes(downloadProgress.loadedBytes)}
                    {downloadProgress.totalBytes > 0
                      ? ` / ${formatBytes(downloadProgress.totalBytes)}`
                      : ''}
                  </span>
                </div>
              </div>
            )}
          </div>

          {exeNotice && (
            <div
              className={`flex items-start gap-2.5 p-3.5 rounded-lg text-xs leading-relaxed border ${
                exeNotice.kind === 'success'
                  ? 'bg-[#E8F4E2] dark:bg-[#171A21]/70 border-[#B5D2A7] dark:border-[#5C7E10] text-[#171A21] dark:text-[#C7D5E0]'
                  : 'bg-[#F4F7FA] dark:bg-[#171A21]/70 border-[#C5D2DF] dark:border-[#3A5A75] text-[#4F6070] dark:text-[#C7D5E0]'
              }`}
            >
              {exeNotice.kind === 'success' ? (
                <CheckCircle2 className="w-4 h-4 text-[#4C6B22] dark:text-[#A4D007] shrink-0 mt-0.5" />
              ) : (
                <AlertTriangle className="w-4 h-4 text-[#1A75B8] dark:text-[#66C0F4] shrink-0 mt-0.5" />
              )}
              <span>{exeNotice.text}</span>
            </div>
          )}
        </div>
      </section>

      {/* Silent Background Updater */}
      <section className="rounded-xl bg-white dark:bg-[#2A475E]/65 border border-[#C5D2DF] dark:border-[#3A5A75]/70 overflow-hidden">
        <div className="px-6 py-5 border-b border-[#C5D2DF] dark:border-[#3A5A75]/60 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-[#171A21] dark:text-white">
              {t.updatesTitle}
            </h2>
            <p className="mt-0.5 text-xs text-[#4F6070] dark:text-[#B8C7D4]">
              {t.updatesHint}
            </p>
          </div>

          <button
            type="button"
            onClick={() => void checkForUpdates()}
            disabled={updateState.status === 'checking'}
            className="steam-btn-primary inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg transition-all disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${updateState.status === 'checking' ? 'animate-spin' : ''}`}
            />
            {updateState.status === 'checking' ? t.checking : t.checkUpdates}
          </button>
        </div>

        <div className="p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[#C5D2DF]/70 dark:border-[#3A5A75]/50">
            <div className="text-xs text-[#4F6070] dark:text-[#B8C7D4] flex flex-wrap items-center gap-x-4 gap-y-1">
              <span>
                {t.currentVersion}:{' '}
                <strong className="font-mono tabular-nums text-[#171A21] dark:text-white">
                  v{APP_VERSION}
                </strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>{t.versionRule}</span>
            </div>

            <label className="inline-flex items-center gap-2 text-xs text-[#4F6070] dark:text-[#C7D5E0] cursor-pointer whitespace-nowrap">
              <input
                type="checkbox"
                checked={autoCheck}
                onChange={(e) => setAutoCheck(e.target.checked)}
                className="w-4 h-4 rounded border-[#C5D2DF] dark:border-[#3A5A75] text-[#1A9FFF] focus:ring-[#1A9FFF]"
              />
              {t.autoCheckLabel}
            </label>
          </div>

          {updateState.status === 'idle' && (
            <p className="text-xs text-[#4F6070] dark:text-[#8F98A0]">{t.idleUpdates}</p>
          )}

          {updateState.status === 'up-to-date' && (
            <div className="flex items-start gap-3 p-4 rounded-lg bg-[#E8F4E2] dark:bg-[#171A21]/60 border border-[#B5D2A7] dark:border-[#5C7E10]">
              <CheckCircle2 className="w-4 h-4 text-[#4C6B22] dark:text-[#A4D007] shrink-0 mt-0.5" />
              <div className="text-xs text-[#171A21] dark:text-[#C7D5E0] flex-1">
                <div className="font-semibold">{t.upToDateTitle(APP_VERSION)}</div>
                <div className="mt-0.5 text-[#4F6070] dark:text-[#8F98A0]">
                  {t.latestAvailable(updateState.version, updateState.checkedAt)}
                </div>
              </div>
              {updateState.exeAsset && (
                <button
                  type="button"
                  disabled={downloadingExe}
                  onClick={() => void handleUpdateProgram(updateState.version, updateState.exeAsset)}
                  className="steam-btn-green inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
                >
                  <Download className="w-3.5 h-3.5" />
                  {t.downloadExeSmall}
                </button>
              )}
            </div>
          )}

          {updateState.status === 'available' && (
            <div className="p-4 rounded-lg bg-[#E1F1FC] dark:bg-[#171A21]/75 border border-[#8AC4EA] dark:border-[#66C0F4]/60 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="text-sm font-semibold text-[#171A21] dark:text-white">
                  {t.newVersionTitle(updateState.version)}
                </div>
                <button
                  type="button"
                  disabled={downloadingExe}
                  onClick={() =>
                    void handleUpdateProgram(updateState.version, updateState.exeAsset)
                  }
                  className="steam-btn-green inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold rounded-md whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60 shadow-sm"
                >
                  <Download className="w-3.5 h-3.5" />
                  {downloadingExe ? t.updatingProgram : t.updateNow(updateState.version)}
                </button>
              </div>
              {downloadingExe && downloadProgress && (
                <div className="space-y-1">
                  <div className="h-2 w-full rounded-full bg-white/70 dark:bg-[#101822] overflow-hidden border border-[#8AC4EA]/70 dark:border-[#3A5A75]">
                    <div
                      className={`h-full bg-[#5C7E10] dark:bg-[#A4D007] transition-all duration-150 ${
                        downloadProgress.percent === null ? 'animate-pulse w-2/3' : ''
                      }`}
                      style={
                        downloadProgress.percent !== null
                          ? { width: `${downloadProgress.percent}%` }
                          : undefined
                      }
                    />
                  </div>
                  <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-[#4F6070] dark:text-[#C7D5E0]">
                    <span>
                      {downloadProgress.percent !== null ? `${downloadProgress.percent}%` : '…'}
                    </span>
                    <span>
                      {formatBytes(downloadProgress.loadedBytes)}
                      {downloadProgress.totalBytes > 0
                        ? ` / ${formatBytes(downloadProgress.totalBytes)}`
                        : ''}
                    </span>
                  </div>
                </div>
              )}
              {updateState.notes && (
                <p className="text-xs whitespace-pre-wrap text-[#4F6070] dark:text-[#C7D5E0] leading-relaxed">
                  {updateState.notes}
                </p>
              )}
            </div>
          )}

          {updateState.status === 'no-releases' && (
            <div className="flex items-start gap-3 p-4 rounded-lg bg-[#F4F7FA] dark:bg-[#171A21]/60 border border-[#C5D2DF] dark:border-[#3A5A75]/70">
              <CheckCircle2 className="w-4 h-4 text-[#1A75B8] dark:text-[#66C0F4] shrink-0 mt-0.5" />
              <div className="text-xs text-[#4F6070] dark:text-[#C7D5E0] leading-relaxed">
                <strong className="text-[#171A21] dark:text-white">
                  {t.noReleasesTitle}
                </strong>{' '}
                {t.noReleasesBody}
                <div className="mt-1 text-[#8F98A0]">{t.checkedAt(updateState.checkedAt)}</div>
              </div>
            </div>
          )}

          {updateState.status === 'error' && (
            <div className="flex items-start gap-3 p-4 rounded-lg bg-red-50 dark:bg-red-950/35 border border-red-200 dark:border-red-900/60">
              <AlertTriangle className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
              <div className="text-xs text-red-800 dark:text-red-200">
                <div>{updateState.code ? t.updateErrMsg(updateState.code) : t.updateNetErr}</div>
                <div className="mt-1 opacity-75">{t.checkedAt(updateState.checkedAt)}</div>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* About & Version History */}
      <section className="rounded-xl bg-white dark:bg-[#2A475E]/65 border border-[#C5D2DF] dark:border-[#3A5A75]/70 divide-y divide-[#C5D2DF] dark:divide-[#3A5A75]/60">
        <div className="px-6 py-5">
          <h2 className="text-base font-semibold text-[#171A21] dark:text-white">
            {t.aboutTitle(APP_NAME, APP_VERSION)}
          </h2>
          <p className="mt-1 text-xs text-[#4F6070] dark:text-[#B8C7D4]">
            {APP_AUTHOR} · {t.aboutSub}
          </p>
        </div>

        <div className="px-6 py-5 space-y-5">
          {CHANGELOG.map((entry) => (
            <div key={entry.version}>
              <div className="flex items-center gap-2 text-xs">
                <strong className="font-mono tabular-nums text-sm text-[#171A21] dark:text-[#66C0F4]">
                  v{entry.version}
                </strong>
                <span aria-hidden="true" className="text-[#8F98A0]">·</span>
                <span className="text-[#4F6070] dark:text-[#8F98A0] tabular-nums">{entry.date}</span>
              </div>
              <ul className="mt-2 space-y-1.5 text-xs text-[#4F6070] dark:text-[#C7D5E0] list-disc list-inside">
                {entry.changes[lang].map((c) => (
                  <li key={c}>{c}</li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
