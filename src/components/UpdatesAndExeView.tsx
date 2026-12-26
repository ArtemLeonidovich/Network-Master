import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileCode2,
  Package,
  RefreshCw,
} from 'lucide-react';
import {
  APP_AUTHOR,
  APP_NAME,
  APP_VERSION,
  CHANGELOG,
  UPDATE_CHECK_ENDPOINT,
  compareSemver,
} from '../constants';
import { Lang, UI_TEXT } from '../i18n';
import { NetworkConfig, NetworkPrinter } from '../types';
import {
  generateBuildExeWorkflowYaml,
  generatePortableExeCSharpSource,
  generatePortableGuiLauncherPs1,
} from '../utils/exeBuilder';

interface UpdatesAndExeViewProps {
  lang: Lang;
  network: NetworkConfig;
  printers: NetworkPrinter[];
  onDownload: (content: string, filename: string, mime?: string) => void;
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

export function UpdatesAndExeView({
  lang,
  network,
  printers,
  onDownload,
}: UpdatesAndExeViewProps) {
  const t = UI_TEXT[lang];
  const [updateState, setUpdateState] = useState<UpdateState>({ status: 'idle' });
  const [downloadingExe, setDownloadingExe] = useState(false);
  const [exeNotice, setExeNotice] = useState<string | null>(null);
  const [autoCheck, setAutoCheck] = useState<boolean>(() => {
    try {
      return localStorage.getItem(AUTO_CHECK_KEY) === 'true';
    } catch {
      return false;
    }
  });

  const activePrinters = printers.filter((p) => p.enabled);

  const checkForUpdates = useCallback(async (): Promise<ReleaseAsset | undefined> => {
    setUpdateState({ status: 'checking' });
    const now = new Date().toLocaleTimeString(lang === 'uk' ? 'uk-UA' : 'en-US');
    try {
      const response = await fetch(UPDATE_CHECK_ENDPOINT, {
        headers: {
          Accept: 'application/vnd.github+json',
        },
      });

      if (response.status === 404) {
        setUpdateState({ status: 'no-releases', checkedAt: now });
        return undefined;
      }

      if (!response.ok) {
        setUpdateState({
          status: 'error',
          code: response.status,
          checkedAt: now,
        });
        return undefined;
      }

      const data = (await response.json()) as RemoteRelease;
      const latestTag = (data.tag_name || '').replace(/^v/i, '');
      const exeAsset = (data.assets || []).find((a) =>
        a.name.toLowerCase().endsWith('.exe')
      );

      if (compareSemver(latestTag, APP_VERSION) > 0) {
        setUpdateState({
          status: 'available',
          version: latestTag,
          notes: data.body || '',
          exeAsset,
          checkedAt: now,
        });
      } else {
        setUpdateState({
          status: 'up-to-date',
          version: latestTag || APP_VERSION,
          exeAsset,
          checkedAt: now,
        });
      }
      return exeAsset;
    } catch {
      setUpdateState({
        status: 'error',
        checkedAt: now,
      });
      return undefined;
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

  const triggerAssetDownload = (asset: ReleaseAsset) => {
    const link = document.createElement('a');
    link.href = asset.browser_download_url;
    link.download = asset.name;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleDownloadPortablePs1 = () => {
    const content = generatePortableGuiLauncherPs1(network, printers);
    onDownload(content, 'NetworkMaster_Portable.ps1', 'text/plain;charset=utf-8');
  };

  const handleDownloadExe = async () => {
    setExeNotice(null);
    setDownloadingExe(true);
    try {
      let asset: ReleaseAsset | undefined;
      if (updateState.status === 'available' || updateState.status === 'up-to-date') {
        asset = updateState.exeAsset;
      }
      if (!asset) {
        asset = await checkForUpdates();
      }
      if (asset) {
        triggerAssetDownload(asset);
        setExeNotice(t.exeReadyFromRelease(asset.name, (asset.size / 1024).toFixed(0)));
      } else {
        // Automatically download the self-contained native Windows GUI launcher
        // with a built-in "Save .EXE" button instead of showing a dead-end error.
        handleDownloadPortablePs1();
        setExeNotice(t.exeFallbackSuccess);
      }
    } finally {
      setDownloadingExe(false);
    }
  };

  const handleDownloadCSharpSource = () => {
    const content = generatePortableExeCSharpSource(network, printers);
    onDownload(content, 'NetworkMaster.cs', 'text/plain;charset=utf-8');
  };

  const handleDownloadWorkflow = () => {
    const content = generateBuildExeWorkflowYaml();
    onDownload(content, 'build-exe.yml', 'text/yaml;charset=utf-8');
  };

  return (
    <div className="space-y-8">
      {/* Portable Windows App Download */}
      <section className="rounded-xl bg-white dark:bg-[#2A475E]/65 border border-[#C5D2DF] dark:border-[#3A5A75]/70 overflow-hidden">
        <div className="px-6 py-5 border-b border-[#C5D2DF] dark:border-[#3A5A75]/60 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-[#171A21] dark:text-white flex items-center gap-2">
              <Package className="w-4 h-4 text-[#1A75B8] dark:text-[#66C0F4] shrink-0" />
              {t.portableTitle}
            </h2>
            <p className="mt-1 text-xs text-[#4F6070] dark:text-[#B8C7D4]">
              {t.portableHint}
            </p>
          </div>
          <span className="text-xs font-mono tabular-nums text-[#4F6070] dark:text-[#8F98A0] shrink-0">
            v{APP_VERSION} · {activePrinters.length} {lang === 'uk' ? 'принт.' : 'print.'}
          </span>
        </div>

        <div className="p-6 space-y-5">
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={handleDownloadExe}
              disabled={downloadingExe}
              className="steam-btn-green inline-flex items-center gap-2 px-5 py-2.5 text-xs font-bold rounded-lg transition-all disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer shadow-sm"
            >
              <Download className="w-4 h-4" />
              {downloadingExe ? t.searchingExe : t.downloadExeBtn}
            </button>

            <button
              type="button"
              onClick={handleDownloadPortablePs1}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-medium rounded-lg border border-[#C5D2DF] dark:border-[#3A5A75] text-[#171A21] dark:text-[#C7D5E0] hover:bg-[#F4F7FA] dark:hover:bg-[#171A21]/60 transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="w-4 h-4" />
              {t.downloadPortablePs1}
            </button>

            <button
              type="button"
              onClick={handleDownloadCSharpSource}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-medium rounded-lg border border-[#C5D2DF] dark:border-[#3A5A75] text-[#171A21] dark:text-[#C7D5E0] hover:bg-[#F4F7FA] dark:hover:bg-[#171A21]/60 transition-colors whitespace-nowrap shrink-0"
            >
              <FileCode2 className="w-4 h-4" />
              {t.sourceCs}
            </button>

            <button
              type="button"
              onClick={handleDownloadWorkflow}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-medium rounded-lg border border-[#C5D2DF] dark:border-[#3A5A75] text-[#171A21] dark:text-[#C7D5E0] hover:bg-[#F4F7FA] dark:hover:bg-[#171A21]/60 transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="w-4 h-4" />
              {t.ciWorkflow}
            </button>
          </div>

          {exeNotice && (
            <div className="flex items-start gap-2.5 p-3.5 rounded-lg bg-[#E8F4E2] dark:bg-[#171A21]/70 border border-[#B5D2A7] dark:border-[#5C7E10] text-xs text-[#171A21] dark:text-[#C7D5E0] leading-relaxed">
              <CheckCircle2 className="w-4 h-4 text-[#4C6B22] dark:text-[#A4D007] shrink-0 mt-0.5" />
              <span>{exeNotice}</span>
            </div>
          )}

          <div className="pt-4 border-t border-[#C5D2DF]/70 dark:border-[#3A5A75]/50 grid grid-cols-1 md:grid-cols-3 gap-4 text-xs text-[#4F6070] dark:text-[#B8C7D4]">
            <div>
              <strong className="block text-[#171A21] dark:text-white mb-0.5">
                {t.portableCard1Title}
              </strong>
              {t.portableCard1Desc}
            </div>
            <div>
              <strong className="block text-[#171A21] dark:text-white mb-0.5">
                {t.portableCard2Title}
              </strong>
              {t.portableCard2Desc}
            </div>
            <div>
              <strong className="block text-[#171A21] dark:text-white mb-0.5">
                {t.portableCard3Title}
              </strong>
              {t.portableCard3Desc}
            </div>
          </div>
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
                  onClick={() => triggerAssetDownload(updateState.exeAsset!)}
                  className="steam-btn-green inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md whitespace-nowrap shrink-0 cursor-pointer"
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
                {updateState.exeAsset && (
                  <button
                    type="button"
                    onClick={() => triggerAssetDownload(updateState.exeAsset!)}
                    className="steam-btn-green inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-md whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    {t.updateNow(updateState.exeAsset.name)}
                  </button>
                )}
              </div>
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
