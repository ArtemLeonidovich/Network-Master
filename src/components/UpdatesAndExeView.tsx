import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  Download,
  Info,
  RefreshCw,
  Smartphone,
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
import { TargetOS } from '../types';
import { GuideView } from './GuideView';
import { ToggleSwitch } from './ToggleSwitch';

interface UpdatesAndExeViewProps {
  lang: Lang;
  targetOS: TargetOS;
  initialTab?: 'overview' | 'guide';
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
  | { status: 'up-to-date'; version: string; exeAsset?: ReleaseAsset; apkAsset?: ReleaseAsset; checkedAt: string }
  | { status: 'available'; version: string; notes: string; exeAsset?: ReleaseAsset; apkAsset?: ReleaseAsset; checkedAt: string }
  | { status: 'no-releases'; checkedAt: string }
  | { status: 'error'; code?: number; checkedAt: string };

const AUTO_CHECK_KEY = 'network_master_autocheck_v1';

export function UpdatesAndExeView({
  lang,
  targetOS,
  initialTab = 'overview',
}: UpdatesAndExeViewProps) {
  const t = UI_TEXT[lang];
  const isUk = lang === 'uk';
  const [activeTab, setActiveTab] = useState<'overview' | 'guide'>(initialTab);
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

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  const checkForUpdates = useCallback(async (): Promise<{ asset?: ReleaseAsset; apkAsset?: ReleaseAsset; version?: string }> => {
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
      const apkAssets = (data.assets || []).filter((a) =>
        a.name.toLowerCase().endsWith('.apk')
      );
      const apkAsset =
        (latestTag ? apkAssets.find((a) => a.name.includes(latestTag)) : undefined) || apkAssets[0];

      if (latestTag && compareSemver(latestTag, APP_VERSION) > 0) {
        setUpdateState({
          status: 'available',
          version: latestTag,
          notes: data.body || '',
          exeAsset,
          apkAsset,
          checkedAt: now,
        });
      } else if (latestTag || statusCode === 200) {
        setUpdateState({
          status: 'up-to-date',
          version: latestTag || APP_VERSION,
          exeAsset,
          apkAsset,
          checkedAt: now,
        });
      } else {
        setUpdateState({ status: 'no-releases', checkedAt: now });
      }
      return { asset: exeAsset, apkAsset, version: latestTag || undefined };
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
    const isApk = fallbackName.toLowerCase().endsWith('.apk');
    const finalName = /^\d+\.\d+\.\d+$/.test(relVer)
      ? isApk
        ? `${APP_NAME.replace(/\s+/g, '')}-v${relVer}-android.apk`
        : resolveExeDownloadName(relVer)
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

  const handleDownloadApk = async (version = APP_VERSION, existingApk?: ReleaseAsset) => {
    setExeNotice(null);
    setDownloadingExe(true);
    try {
      const checked = existingApk ? { apkAsset: existingApk, version } : await checkForUpdates();
      const apkAsset = checked.apkAsset;
      const effectiveVer = (checked.version || version).replace(/^v/i, '').trim() || APP_VERSION;
      const apkName = `${APP_NAME.replace(/\s+/g, '')}-v${effectiveVer}-android.apk`;
      if (apkAsset) {
        const proxyUrl = `/api/download-apk?version=${encodeURIComponent(effectiveVer)}`;
        try {
          await streamToBlobDownload(proxyUrl, apkName, apkAsset.size);
        } catch {
          const link = document.createElement('a');
          link.href = apkAsset.browser_download_url;
          link.download = apkName;
          document.body.appendChild(link);
          link.click();
          document.body.removeChild(link);
        }
        setExeNotice({
          kind: 'success',
          text: isUk
            ? `Android APK завантажено: ${apkName} (${formatBytes(apkAsset.size)}). Відкрийте файл на смартфоні для встановлення.`
            : `Android APK downloaded: ${apkName} (${formatBytes(apkAsset.size)}). Open the file on your phone to install.`,
        });
      } else {
        setExeNotice({
          kind: 'info',
          text: isUk
            ? `APK-файл (${apkName}) ще не зібраний у GitHub Releases. Синхронізуйте репозиторій у гілку android-mobile (або main), і GitHub Actions автоматично скомпілює та опублікує підписаний APK.`
            : `APK (${apkName}) is not yet published in GitHub Releases. Push to the android-mobile (or main) branch and GitHub Actions will automatically compile and publish the signed APK.`,
        });
      }
    } finally {
      setDownloadingExe(false);
      setTimeout(() => setDownloadProgress(null), 900);
    }
  };

  const features = isUk
    ? [
        'Автоматичне визначення та налаштування локальної мережі (IPv4, маска, шлюз, DNS, DHCP, hosts).',
        'Пошук і підключення мережевих принтерів (TCP 9100, IPP, LPR, SMB) із драйверами Windows Update.',
        'Сканування LAN-пристроїв (PC, Printer, Phone), інтерактивні карти, сортування, масштабування та Ping.',
        'Перегляд доступних мережевих SMB-папок і файлів та налаштування Wi-Fi/LAN роутера.',
        'Генерація скриптів автоматизації для Windows, Linux і macOS із режимом відкату до DHCP.',
        'Збереження, перейменування, експорт і імпорт профілів конфігурації.',
      ]
    : [
        'Automatic detection and setup of local networks (IPv4, mask, gateway, DNS, DHCP, hosts).',
        'Discovery and setup of network printers (TCP 9100, IPP, LPR, SMB) with Windows Update drivers.',
        'LAN scanning (PC, Printer, Phone), interactive zoomable/pannable maps, sorting, and live Ping.',
        'Browsing accessible SMB shared folders and configuring router Wi-Fi/LAN settings.',
        'Automation script generation for Windows, Linux, and macOS with DHCP rollback.',
        'Saving, renaming, exporting, and importing configuration profiles.',
      ];

  return (
    <div className="space-y-6">
      {/* Tabs inside About */}
      <div
        role="tablist"
        aria-label={t.nav.updates}
        className="inline-flex p-1 rounded-lg bg-[#DCE5EE] dark:bg-[#101822] border border-[#C5D2DF] dark:border-[#3A5A75]/70"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'overview'}
          onClick={() => setActiveTab('overview')}
          title={
            isUk
              ? 'Короткий огляд програми, оновлення та історія змін'
              : 'Program overview, updates, and changelog'
          }
          className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
            activeTab === 'overview'
              ? 'bg-white dark:bg-[#2A475E] text-[#171A21] dark:text-white shadow-sm'
              : 'text-[#4F6070] dark:text-[#B8C7D4] hover:text-[#171A21] dark:hover:text-white'
          }`}
        >
          <Info className="w-3.5 h-3.5" />
          {isUk ? 'Огляд та оновлення' : 'Overview & Updates'}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'guide'}
          onClick={() => setActiveTab('guide')}
          title={
            isUk
              ? 'Покрокова інструкція із запуску та відповіді на запитання'
              : 'Step-by-step execution guide and FAQ'
          }
          className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
            activeTab === 'guide'
              ? 'bg-white dark:bg-[#2A475E] text-[#171A21] dark:text-white shadow-sm'
              : 'text-[#4F6070] dark:text-[#B8C7D4] hover:text-[#171A21] dark:hover:text-white'
          }`}
        >
          <BookOpen className="w-3.5 h-3.5" />
          {t.nav.guide}
        </button>
      </div>

      {activeTab === 'guide' ? (
        <GuideView lang={lang} targetOS={targetOS} />
      ) : (
        <div className="space-y-8">
          {/* Short functional overview */}
          <section className="rounded-xl bg-white dark:bg-[#2A475E]/65 border border-[#C5D2DF] dark:border-[#3A5A75]/70 overflow-hidden">
            <div className="px-6 py-5 border-b border-[#C5D2DF] dark:border-[#3A5A75]/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="min-w-0">
                <h2 className="text-base font-semibold text-[#171A21] dark:text-white">
                  {t.aboutTitle(APP_NAME, APP_VERSION)}
                </h2>
                <p className="mt-1 text-xs text-[#4F6070] dark:text-[#B8C7D4]">
                  {APP_AUTHOR} · {t.aboutSub}
                </p>
              </div>
              <span className="text-xs font-mono tabular-nums text-[#1A75B8] dark:text-[#66C0F4] shrink-0">
                v{APP_VERSION}
              </span>
            </div>

            <div className="p-6 space-y-3">
              <p className="text-xs leading-relaxed text-[#354656] dark:text-[#DCE6F0]">
                {isUk
                  ? 'Advanced Network Master — утиліта для швидкого налаштування локальної мережі, діагностики пристроїв і підключення мережевих принтерів.'
                  : 'Advanced Network Master is a utility for fast local network setup, device diagnostics, and network printer installation.'}
              </p>
              <ul className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-2 text-xs text-[#4F6070] dark:text-[#C7D5E0] list-disc list-inside">
                {features.map((item) => (
                  <li key={item} className="leading-relaxed">
                    {item}
                  </li>
                ))}
              </ul>
            </div>
          </section>

          {/* Background Updater */}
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
                title={
                  isUk
                    ? 'Перевірити наявність новішої версії програми'
                    : 'Check whether a newer version is available'
                }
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

                <ToggleSwitch
                  size="sm"
                  checked={autoCheck}
                  onChange={setAutoCheck}
                  title={
                    isUk
                      ? 'Автоматично перевіряти оновлення при відкритті розділу «Про програму»'
                      : 'Automatically check for updates when opening About'
                  }
                  label={<span className="text-xs whitespace-nowrap">{t.autoCheckLabel}</span>}
                />
              </div>

              {updateState.status === 'idle' && (
                <p className="text-xs text-[#4F6070] dark:text-[#8F98A0]">{t.idleUpdates}</p>
              )}

              {updateState.status === 'up-to-date' && (
                <div className="space-y-3 p-4 rounded-lg bg-[#E8F4E2] dark:bg-[#171A21]/60 border border-[#B5D2A7] dark:border-[#5C7E10]">
                  <div className="flex items-start gap-3">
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
                        title={
                          isUk
                            ? 'Завантажити останній опублікований EXE-файл'
                            : 'Download the latest published EXE file'
                        }
                        onClick={() => void handleUpdateProgram(updateState.version, updateState.exeAsset)}
                        className="steam-btn-green inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
                      >
                        <Download className="w-3.5 h-3.5" />
                        {downloadingExe ? t.updatingProgram : t.downloadExeSmall}
                      </button>
                    )}
                  </div>
                  {downloadingExe && downloadProgress && (
                    <div className="space-y-1">
                      <div className="h-2 w-full rounded-full bg-white/70 dark:bg-[#101822] overflow-hidden border border-[#B5D2A7]/70 dark:border-[#3A5A75]">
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
                      title={
                        isUk
                          ? `Завантажити оновлення до версії v${updateState.version}`
                          : `Download update to v${updateState.version}`
                      }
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

              {/* Android Mobile App (APK) block */}
              <div className="pt-4 border-t border-[#C5D2DF]/70 dark:border-[#3A5A75]/50 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="min-w-0 space-y-1">
                  <div className="flex items-center gap-2 text-xs font-semibold text-[#171A21] dark:text-white">
                    <Smartphone className="w-4 h-4 text-[#1A9FFF] shrink-0" />
                    <span>
                      {isUk
                        ? `Мобільний застосунок Android (APK · гілка android-mobile)`
                        : `Android Mobile App (APK · android-mobile branch)`}
                    </span>
                  </div>
                  <p className="text-xs text-[#4F6070] dark:text-[#B8C7D4] leading-relaxed">
                    {isUk
                      ? 'Нативний Android APK (Android 8.0+, API 26–35) із реальним сканером LAN, живими параметрами Wi-Fi, вбудованим VpnService DNS Guard, тестом принтерів TCP/9100 та адаптованою нижньою навігацією.'
                      : 'Native Android APK (Android 8.0+, API 26–35) featuring real LAN scanner, live Wi-Fi telemetry, built-in VpnService DNS Guard, TCP/9100 printer tester, and thumb-zone bottom navigation.'}
                  </p>
                </div>

                <button
                  type="button"
                  disabled={downloadingExe}
                  onClick={() =>
                    void handleDownloadApk(
                      updateState.status === 'available' || updateState.status === 'up-to-date'
                        ? updateState.version
                        : APP_VERSION,
                      updateState.status === 'available' || updateState.status === 'up-to-date'
                        ? updateState.apkAsset
                        : undefined
                    )
                  }
                  className="steam-btn-green inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{isUk ? 'Завантажити Android APK' : 'Download Android APK'}</span>
                </button>
              </div>
            </div>
          </section>

          {/* Version History */}
          <section className="rounded-xl bg-white dark:bg-[#2A475E]/65 border border-[#C5D2DF] dark:border-[#3A5A75]/70 divide-y divide-[#C5D2DF] dark:divide-[#3A5A75]/60">
            <div className="px-6 py-5">
              <h2 className="text-base font-semibold text-[#171A21] dark:text-white">
                {isUk ? 'Історія змін' : 'Version History'}
              </h2>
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
      )}
    </div>
  );
}
