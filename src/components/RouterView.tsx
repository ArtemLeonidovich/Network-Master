import { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  Lock,
  ShieldCheck,
  Unlock,
} from 'lucide-react';
import { Lang } from '../i18n';
import { NetworkConfig } from '../types';
import {
  RouterConfig,
  RouterVendor,
  generateRouterConfigScript,
  getSafeRouterAdminUrl,
  sanitizeHostToken,
} from '../utils/networkTools';

interface RouterViewProps {
  lang: Lang;
  network: NetworkConfig;
  onDownload: (content: string, filename: string) => void;
}

export function RouterView({ lang, network, onDownload }: RouterViewProps) {
  const isEn = lang === 'en';

  // Credentials stay strictly in React memory — NEVER stored in localStorage or exported to JSON.
  const [login, setLogin] = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [unlocked, setUnlocked] = useState(false);
  const [authError, setAuthError] = useState('');
  const [showWifiPass, setShowWifiPass] = useState(false);
  const [includeSecretInDownload, setIncludeSecretInDownload] = useState(false);
  const [copied, setCopied] = useState(false);

  const [config, setConfig] = useState<RouterConfig>(() => {
    const gwParts = (network.gateway || '').split('.');
    const hasGwPrefix = gwParts.length === 4;
    const gwPrefix = hasGwPrefix ? gwParts.slice(0, 3).join('.') : '';
    return {
      gatewayIp: network.gateway || '',
      protocol: 'http',
      port: 80,
      vendor: 'auto',
      wifi24Ssid: network.options.wifiSsid || '',
      wifi5Ssid: '',
      wifiSecurity: 'WPA2+WPA3',
      wifiPassword: '',
      wifiChannel: 'auto',
      hideSsid: false,
      lanIp: network.gateway || '',
      lanMask: network.subnetMask || '',
      dhcpEnabled: true,
      dhcpStart: gwPrefix ? `${gwPrefix}.100` : '',
      dhcpEnd: gwPrefix ? `${gwPrefix}.220` : '',
      dhcpLeaseHours: 12,
      dnsPrimary: network.dnsPrimary || '',
      dnsSecondary: network.dnsSecondary || '',
      upnpEnabled: false,
      remoteAdminEnabled: false,
      rebootAfterApply: false,
    };
  });

  const update = <K extends keyof RouterConfig>(key: K, value: RouterConfig[K]) => {
    setConfig((prev) => ({ ...prev, [key]: value }));
  };

  const handleUnlock = (e: React.FormEvent) => {
    e.preventDefault();
    if (!login.trim() || !password) {
      setAuthError(
        isEn
          ? 'Enter both the router login and password to unlock configuration options.'
          : 'Щоб відкрити налаштування роутера, введіть і логін, і пароль.'
      );
      return;
    }
    setAuthError('');
    setUnlocked(true);
  };

  const handleLock = () => {
    setUnlocked(false);
    setPassword('');
    setShowPass(false);
    setShowWifiPass(false);
    setIncludeSecretInDownload(false);
    setConfig((prev) => ({ ...prev, wifiPassword: '' }));
  };

  const safeAdminUrl = useMemo(
    () => getSafeRouterAdminUrl(config.protocol, config.gatewayIp, config.port),
    [config.protocol, config.gatewayIp, config.port]
  );

  const previewScript = useMemo(
    () => generateRouterConfigScript(config, login, password, false),
    [config, login, password]
  );

  const handleCopy = () => {
    const out = generateRouterConfigScript(config, login, password, includeSecretInDownload);
    void navigator.clipboard.writeText(out.content);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  const handleDownload = () => {
    const out = generateRouterConfigScript(config, login, password, includeSecretInDownload);
    onDownload(out.content, out.filename);
  };

  return (
    <div className="space-y-6">
      {/* Credential Gate Card */}
      <section className="rounded-xl bg-white dark:bg-[#2A475E]/65 border border-[#C5D2DF] dark:border-[#3A5A75]/70 overflow-hidden">
        <div className="px-6 py-4 border-b border-[#C5D2DF] dark:border-[#3A5A75]/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            {unlocked ? (
              <Unlock className="w-4 h-4 text-[#4C6B22] dark:text-[#A4D007]" />
            ) : (
              <Lock className="w-4 h-4 text-[#1A75B8] dark:text-[#66C0F4]" />
            )}
            <div>
              <h2 className="text-sm font-semibold text-[#171A21] dark:text-white">
                {unlocked
                  ? isEn
                    ? 'Router access unlocked for this session'
                    : 'Налаштування роутера розблоковано на поточну сесію'
                  : isEn
                  ? 'Router authentication required'
                  : 'Авторизація для доступу до налаштувань роутера'}
              </h2>
              <p className="text-xs text-[#4F6070] dark:text-[#B8C7D4]">
                {isEn
                  ? 'Login and password are held in memory only and are never saved to browser storage or exported files.'
                  : 'Логін і пароль зберігаються лише в оперативній пам’яті та ніколи не записуються у сховище чи профілі.'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {safeAdminUrl && (
              <a
                href={safeAdminUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-[#C5D2DF] dark:border-[#3A5A75] text-[#1A75B8] dark:text-[#66C0F4] hover:bg-[#DCE8F2] dark:hover:bg-[#171A21]"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                {isEn ? 'Web Admin' : 'Веб-панель'}
              </a>
            )}
            {unlocked && (
              <button
                type="button"
                onClick={handleLock}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-red-300 dark:border-red-800 text-red-700 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
              >
                <Lock className="w-3.5 h-3.5" />
                {isEn ? 'Lock & clear' : 'Заблокувати і очистити'}
              </button>
            )}
          </div>
        </div>

        <form onSubmit={handleUnlock} className="p-6 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#4F6070] dark:text-[#B8C7D4] mb-1">
                {isEn ? 'Router IP / Host' : 'IP-адреса роутера'}
              </label>
              <input
                type="text"
                value={config.gatewayIp}
                onChange={(e) => update('gatewayIp', sanitizeHostToken(e.target.value))}
                placeholder="192.168.1.1"
                className="w-full px-3 py-2 text-xs font-mono rounded-lg bg-[#F4F7FA] dark:bg-[#101822] border border-[#C5D2DF] dark:border-[#3A5A75] text-[#171A21] dark:text-white focus:outline-none focus:border-[#1A9FFF]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#4F6070] dark:text-[#B8C7D4] mb-1">
                {isEn ? 'Router firmware / API' : 'Модель / прошивка'}
              </label>
              <select
                value={config.vendor}
                onChange={(e) => update('vendor', e.target.value as RouterVendor)}
                className="w-full px-3 py-2 text-xs rounded-lg bg-[#F4F7FA] dark:bg-[#101822] border border-[#C5D2DF] dark:border-[#3A5A75] text-[#171A21] dark:text-white focus:outline-none focus:border-[#1A9FFF]"
              >
                <option value="auto">{isEn ? 'Auto-detect' : 'Автовизначення'}</option>
                <option value="openwrt">OpenWrt / LuCI</option>
                <option value="mikrotik">MikroTik RouterOS</option>
                <option value="tplink">TP-Link</option>
                <option value="asus">ASUSWRT</option>
                <option value="keenetic">Keenetic</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#4F6070] dark:text-[#B8C7D4] mb-1">
                {isEn ? 'Router login' : 'Логін від роутера'}
              </label>
              <input
                type="text"
                autoComplete="off"
                value={login}
                onChange={(e) => {
                  setLogin(e.target.value);
                  if (unlocked && !e.target.value.trim()) setUnlocked(false);
                }}
                placeholder="admin"
                className="w-full px-3 py-2 text-xs rounded-lg bg-[#F4F7FA] dark:bg-[#101822] border border-[#C5D2DF] dark:border-[#3A5A75] text-[#171A21] dark:text-white focus:outline-none focus:border-[#1A9FFF]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#4F6070] dark:text-[#B8C7D4] mb-1">
                {isEn ? 'Router password' : 'Пароль від роутера'}
              </label>
              <div className="relative">
                <input
                  type={showPass ? 'text' : 'password'}
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (unlocked && !e.target.value) setUnlocked(false);
                  }}
                  placeholder="••••••••"
                  className="w-full pl-3 pr-9 py-2 text-xs rounded-lg bg-[#F4F7FA] dark:bg-[#101822] border border-[#C5D2DF] dark:border-[#3A5A75] text-[#171A21] dark:text-white focus:outline-none focus:border-[#1A9FFF]"
                />
                <button
                  type="button"
                  onClick={() => setShowPass((v) => !v)}
                  aria-label={showPass ? 'Hide password' : 'Show password'}
                  className="p-1 text-[#6B7C8D] hover:text-[#171A21] dark:hover:text-white absolute right-2 top-1/2 -translate-y-1/2 cursor-pointer"
                >
                  {showPass ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                </button>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 text-xs text-[#4F6070] dark:text-[#B8C7D4]">
              <label className="inline-flex items-center gap-1.5">
                <span>{isEn ? 'Protocol:' : 'Протокол:'}</span>
                <select
                  value={config.protocol}
                  onChange={(e) => {
                    const p = e.target.value as 'http' | 'https';
                    setConfig((prev) => ({ ...prev, protocol: p, port: p === 'https' ? 443 : 80 }));
                  }}
                  className="px-2 py-1 text-xs rounded bg-[#F4F7FA] dark:bg-[#101822] border border-[#C5D2DF] dark:border-[#3A5A75] text-[#171A21] dark:text-white"
                >
                  <option value="http">HTTP</option>
                  <option value="https">HTTPS</option>
                </select>
              </label>
              <label className="inline-flex items-center gap-1.5">
                <span>{isEn ? 'Port:' : 'Порт:'}</span>
                <input
                  type="number"
                  min={1}
                  max={65535}
                  value={config.port}
                  onChange={(e) => update('port', parseInt(e.target.value, 10) || 80)}
                  className="w-20 px-2 py-1 text-xs font-mono rounded bg-[#F4F7FA] dark:bg-[#101822] border border-[#C5D2DF] dark:border-[#3A5A75] text-[#171A21] dark:text-white"
                />
              </label>
            </div>

            {!unlocked && (
              <button
                type="submit"
                className="steam-btn-primary inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg cursor-pointer"
              >
                <Unlock className="w-3.5 h-3.5" />
                {isEn ? 'Unlock router settings' : 'Розблокувати налаштування'}
              </button>
            )}
          </div>

          {authError && (
            <p className="text-xs text-red-600 dark:text-red-400 font-medium">{authError}</p>
          )}
        </form>
      </section>

      {/* Locked overlay hint + disabled controls until authenticated */}
      <div className={unlocked ? 'space-y-6' : 'space-y-6 opacity-50 pointer-events-none select-none'} aria-disabled={!unlocked}>
        {!unlocked && (
          <div className="flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#F4F7FA] dark:bg-[#171A21]/70 border border-[#C5D2DF] dark:border-[#3A5A75] text-xs text-[#4F6070] dark:text-[#8F98A0]">
            <ShieldCheck className="w-4 h-4 text-[#1A75B8] dark:text-[#66C0F4] shrink-0" />
            <span>
              {isEn
                ? 'Options below are locked until you enter your router login and password above.'
                : 'Параметри нижче заблоковані до введення логіну та паролю від роутера вище.'}
            </span>
          </div>
        )}

        {/* Wi-Fi Settings */}
        <section className="rounded-xl bg-white dark:bg-[#2A475E]/65 border border-[#C5D2DF] dark:border-[#3A5A75]/70 p-6 space-y-4">
          <h3 className="text-sm font-semibold text-[#171A21] dark:text-white">
            {isEn ? 'Wi-Fi Settings (2.4 / 5 GHz)' : 'Параметри Wi-Fi (2.4 / 5 ГГц)'}
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs text-[#4F6070] dark:text-[#B8C7D4] mb-1">SSID 2.4 GHz</label>
              <input
                type="text"
                disabled={!unlocked}
                value={config.wifi24Ssid}
                onChange={(e) => update('wifi24Ssid', e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-lg bg-[#F4F7FA] dark:bg-[#101822] border border-[#C5D2DF] dark:border-[#3A5A75] text-[#171A21] dark:text-white"
              />
            </div>
            <div>
              <label className="block text-xs text-[#4F6070] dark:text-[#B8C7D4] mb-1">SSID 5 GHz</label>
              <input
                type="text"
                disabled={!unlocked}
                value={config.wifi5Ssid}
                onChange={(e) => update('wifi5Ssid', e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-lg bg-[#F4F7FA] dark:bg-[#101822] border border-[#C5D2DF] dark:border-[#3A5A75] text-[#171A21] dark:text-white"
              />
            </div>
            <div>
              <label className="block text-xs text-[#4F6070] dark:text-[#B8C7D4] mb-1">
                {isEn ? 'Security mode' : 'Шифрування'}
              </label>
              <select
                disabled={!unlocked}
                value={config.wifiSecurity}
                onChange={(e) => update('wifiSecurity', e.target.value as RouterConfig['wifiSecurity'])}
                className="w-full px-3 py-2 text-xs rounded-lg bg-[#F4F7FA] dark:bg-[#101822] border border-[#C5D2DF] dark:border-[#3A5A75] text-[#171A21] dark:text-white"
              >
                <option value="WPA2+WPA3">WPA2 / WPA3 (Mixed)</option>
                <option value="WPA3-SAE">WPA3-SAE</option>
                <option value="WPA2-PSK">WPA2-PSK</option>
              </select>
            </div>
            <div>
              <label className="block text-xs text-[#4F6070] dark:text-[#B8C7D4] mb-1">
                {isEn ? 'New Wi-Fi password' : 'Новий пароль Wi-Fi'}
              </label>
              <div className="relative">
                <input
                  type={showWifiPass ? 'text' : 'password'}
                  disabled={!unlocked}
                  value={config.wifiPassword}
                  onChange={(e) => update('wifiPassword', e.target.value)}
                  placeholder="••••••••"
                  className="w-full pl-3 pr-9 py-2 text-xs rounded-lg bg-[#F4F7FA] dark:bg-[#101822] border border-[#C5D2DF] dark:border-[#3A5A75] text-[#171A21] dark:text-white"
                />
                <button
                  type="button"
                  disabled={!unlocked}
                  onClick={() => setShowWifiPass((v) => !v)}
                  className="p-1 text-[#6B7C8D] absolute right-2 top-1/2 -translate-y-1/2 cursor-pointer"
                >
                  {showWifiPass ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                </button>
              </div>
            </div>
            <div>
              <label className="block text-xs text-[#4F6070] dark:text-[#B8C7D4] mb-1">
                {isEn ? 'Channel (2.4 GHz)' : 'Канал (2.4 ГГц)'}
              </label>
              <select
                disabled={!unlocked}
                value={config.wifiChannel}
                onChange={(e) => update('wifiChannel', e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-lg bg-[#F4F7FA] dark:bg-[#101822] border border-[#C5D2DF] dark:border-[#3A5A75] text-[#171A21] dark:text-white"
              >
                <option value="auto">Auto</option>
                <option value="1">1</option>
                <option value="6">6</option>
                <option value="11">11</option>
              </select>
            </div>
            <label className="flex items-center gap-2 text-xs text-[#4F6070] dark:text-[#C7D5E0] pt-5 cursor-pointer">
              <input
                type="checkbox"
                disabled={!unlocked}
                checked={config.hideSsid}
                onChange={(e) => update('hideSsid', e.target.checked)}
                className="w-4 h-4 rounded"
              />
              {isEn ? 'Hide SSID broadcast' : 'Приховати назву мережі (SSID)'}
            </label>
          </div>
        </section>

        {/* LAN, DHCP & Security */}
        <section className="rounded-xl bg-white dark:bg-[#2A475E]/65 border border-[#C5D2DF] dark:border-[#3A5A75]/70 p-6 space-y-4">
          <h3 className="text-sm font-semibold text-[#171A21] dark:text-white">
            {isEn ? 'LAN, DHCP & Security' : 'LAN, DHCP та безпека'}
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <label className="block text-xs text-[#4F6070] dark:text-[#B8C7D4] mb-1">LAN IP</label>
              <input
                type="text"
                disabled={!unlocked}
                value={config.lanIp}
                onChange={(e) => update('lanIp', e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono rounded-lg bg-[#F4F7FA] dark:bg-[#101822] border border-[#C5D2DF] dark:border-[#3A5A75] text-[#171A21] dark:text-white"
              />
            </div>
            <div>
              <label className="block text-xs text-[#4F6070] dark:text-[#B8C7D4] mb-1">
                {isEn ? 'Subnet mask' : 'Маска'}
              </label>
              <input
                type="text"
                disabled={!unlocked}
                value={config.lanMask}
                onChange={(e) => update('lanMask', e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono rounded-lg bg-[#F4F7FA] dark:bg-[#101822] border border-[#C5D2DF] dark:border-[#3A5A75] text-[#171A21] dark:text-white"
              />
            </div>
            <div>
              <label className="block text-xs text-[#4F6070] dark:text-[#B8C7D4] mb-1">DHCP Start</label>
              <input
                type="text"
                disabled={!unlocked || !config.dhcpEnabled}
                value={config.dhcpStart}
                onChange={(e) => update('dhcpStart', e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono rounded-lg bg-[#F4F7FA] dark:bg-[#101822] border border-[#C5D2DF] dark:border-[#3A5A75] text-[#171A21] dark:text-white disabled:opacity-50"
              />
            </div>
            <div>
              <label className="block text-xs text-[#4F6070] dark:text-[#B8C7D4] mb-1">DHCP End</label>
              <input
                type="text"
                disabled={!unlocked || !config.dhcpEnabled}
                value={config.dhcpEnd}
                onChange={(e) => update('dhcpEnd', e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono rounded-lg bg-[#F4F7FA] dark:bg-[#101822] border border-[#C5D2DF] dark:border-[#3A5A75] text-[#171A21] dark:text-white disabled:opacity-50"
              />
            </div>
            <div>
              <label className="block text-xs text-[#4F6070] dark:text-[#B8C7D4] mb-1">DNS 1</label>
              <input
                type="text"
                disabled={!unlocked}
                value={config.dnsPrimary}
                onChange={(e) => update('dnsPrimary', e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono rounded-lg bg-[#F4F7FA] dark:bg-[#101822] border border-[#C5D2DF] dark:border-[#3A5A75] text-[#171A21] dark:text-white"
              />
            </div>
            <div>
              <label className="block text-xs text-[#4F6070] dark:text-[#B8C7D4] mb-1">DNS 2</label>
              <input
                type="text"
                disabled={!unlocked}
                value={config.dnsSecondary}
                onChange={(e) => update('dnsSecondary', e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono rounded-lg bg-[#F4F7FA] dark:bg-[#101822] border border-[#C5D2DF] dark:border-[#3A5A75] text-[#171A21] dark:text-white"
              />
            </div>
            <div>
              <label className="block text-xs text-[#4F6070] dark:text-[#B8C7D4] mb-1">
                {isEn ? 'Lease time (h)' : 'Оренда DHCP (год)'}
              </label>
              <input
                type="number"
                min={1}
                max={720}
                disabled={!unlocked}
                value={config.dhcpLeaseHours}
                onChange={(e) => update('dhcpLeaseHours', parseInt(e.target.value, 10) || 12)}
                className="w-full px-3 py-2 text-xs font-mono rounded-lg bg-[#F4F7FA] dark:bg-[#101822] border border-[#C5D2DF] dark:border-[#3A5A75] text-[#171A21] dark:text-white"
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-6 pt-2 text-xs text-[#4F6070] dark:text-[#C7D5E0]">
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input type="checkbox" disabled={!unlocked} checked={config.dhcpEnabled} onChange={(e) => update('dhcpEnabled', e.target.checked)} className="w-4 h-4 rounded" />
              {isEn ? 'Enable DHCP server' : 'Увімкнути DHCP-сервер'}
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input type="checkbox" disabled={!unlocked} checked={config.upnpEnabled} onChange={(e) => update('upnpEnabled', e.target.checked)} className="w-4 h-4 rounded" />
              {isEn ? 'Enable UPnP' : 'Увімкнути UPnP'}
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input type="checkbox" disabled={!unlocked} checked={config.remoteAdminEnabled} onChange={(e) => update('remoteAdminEnabled', e.target.checked)} className="w-4 h-4 rounded" />
              {isEn ? 'Allow remote web admin' : 'Дозволити віддалене керування'}
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input type="checkbox" disabled={!unlocked} checked={config.rebootAfterApply} onChange={(e) => update('rebootAfterApply', e.target.checked)} className="w-4 h-4 rounded" />
              {isEn ? 'Reboot router after apply' : 'Перезавантажити роутер після змін'}
            </label>
          </div>
        </section>

        {/* Generated Router Config Script */}
        <section className="rounded-xl bg-white dark:bg-[#2A475E]/65 border border-[#C5D2DF] dark:border-[#3A5A75]/70 overflow-hidden">
          <div className="px-6 py-4 border-b border-[#C5D2DF] dark:border-[#3A5A75]/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-4">
              <h3 className="text-sm font-semibold text-[#171A21] dark:text-white">
                {previewScript.filename}
              </h3>
              <label className="inline-flex items-center gap-2 text-xs text-[#4F6070] dark:text-[#B8C7D4] cursor-pointer">
                <input
                  type="checkbox"
                  disabled={!unlocked}
                  checked={includeSecretInDownload}
                  onChange={(e) => setIncludeSecretInDownload(e.target.checked)}
                  className="w-3.5 h-3.5 rounded"
                />
                {isEn ? 'Include passwords when copying/downloading' : 'Включити паролі при копіюванні/завантаженні'}
              </label>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={!unlocked}
                onClick={handleCopy}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-[#C5D2DF] dark:border-[#3A5A75] text-[#171A21] dark:text-[#C7D5E0] cursor-pointer"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-[#A4D007]" /> : <Copy className="w-3.5 h-3.5" />}
                {isEn ? 'Copy' : 'Копіювати'}
              </button>
              <button
                type="button"
                disabled={!unlocked}
                onClick={handleDownload}
                className="steam-btn-green inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-bold rounded-lg cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                {isEn ? 'Download' : 'Завантажити'}
              </button>
            </div>
          </div>
          <pre className="p-5 text-xs font-mono leading-relaxed bg-[#101822] text-[#D1E0EE] overflow-auto resize-y min-h-[160px] h-72 max-h-[82vh]">
            {previewScript.content}
          </pre>
        </section>
      </div>
    </div>
  );
}
