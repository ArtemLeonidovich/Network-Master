import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  Eye,
  EyeOff,
  Globe,
  RefreshCw,
  Search,
  Shield,
  ShieldCheck,
} from 'lucide-react';
import { Lang } from '../i18n';
import { TargetOS } from '../types';

export type VpnProtocol = 'os' | 'wireguard' | 'openvpn';

export interface VpnLocationOption {
  id: string;
  code: string;
  countryUk: string;
  countryEn: string;
  cityUk: string;
  cityEn: string;
  defaultProfile: string;
  endpointHint: string;
}

export const VPN_LOCATIONS: VpnLocationOption[] = [
  { id: 'ua-kyiv', code: 'UA', countryUk: 'Україна', countryEn: 'Ukraine', cityUk: 'Київ', cityEn: 'Kyiv', defaultProfile: 'VPN-Ukraine-Kyiv', endpointHint: 'ua-kyiv.vpn.example:51820' },
  { id: 'pl-waw', code: 'PL', countryUk: 'Польща', countryEn: 'Poland', cityUk: 'Варшава', cityEn: 'Warsaw', defaultProfile: 'VPN-Poland-Warsaw', endpointHint: 'pl-waw.vpn.example:51820' },
  { id: 'de-fra', code: 'DE', countryUk: 'Німеччина', countryEn: 'Germany', cityUk: 'Франкфурт', cityEn: 'Frankfurt', defaultProfile: 'VPN-Germany-Frankfurt', endpointHint: 'de-fra.vpn.example:51820' },
  { id: 'nl-ams', code: 'NL', countryUk: 'Нідерланди', countryEn: 'Netherlands', cityUk: 'Амстердам', cityEn: 'Amsterdam', defaultProfile: 'VPN-Netherlands-Amsterdam', endpointHint: 'nl-ams.vpn.example:51820' },
  { id: 'ch-zrh', code: 'CH', countryUk: 'Швейцарія', countryEn: 'Switzerland', cityUk: 'Цюрих', cityEn: 'Zurich', defaultProfile: 'VPN-Switzerland-Zurich', endpointHint: 'ch-zrh.vpn.example:51820' },
  { id: 'se-sto', code: 'SE', countryUk: 'Швеція', countryEn: 'Sweden', cityUk: 'Стокгольм', cityEn: 'Stockholm', defaultProfile: 'VPN-Sweden-Stockholm', endpointHint: 'se-sto.vpn.example:51820' },
  { id: 'gb-lon', code: 'GB', countryUk: 'Велика Британія', countryEn: 'United Kingdom', cityUk: 'Лондон', cityEn: 'London', defaultProfile: 'VPN-UK-London', endpointHint: 'gb-lon.vpn.example:51820' },
  { id: 'fr-par', code: 'FR', countryUk: 'Франція', countryEn: 'France', cityUk: 'Париж', cityEn: 'Paris', defaultProfile: 'VPN-France-Paris', endpointHint: 'fr-par.vpn.example:51820' },
  { id: 'cz-prg', code: 'CZ', countryUk: 'Чехія', countryEn: 'Czechia', cityUk: 'Прага', cityEn: 'Prague', defaultProfile: 'VPN-Czechia-Prague', endpointHint: 'cz-prg.vpn.example:51820' },
  { id: 'us-nyc', code: 'US', countryUk: 'США', countryEn: 'United States', cityUk: 'Нью-Йорк', cityEn: 'New York', defaultProfile: 'VPN-US-NewYork', endpointHint: 'us-nyc.vpn.example:51820' },
  { id: 'ca-yyz', code: 'CA', countryUk: 'Канада', countryEn: 'Canada', cityUk: 'Торонто', cityEn: 'Toronto', defaultProfile: 'VPN-Canada-Toronto', endpointHint: 'ca-yyz.vpn.example:51820' },
  { id: 'jp-tyo', code: 'JP', countryUk: 'Японія', countryEn: 'Japan', cityUk: 'Токіо', cityEn: 'Tokyo', defaultProfile: 'VPN-Japan-Tokyo', endpointHint: 'jp-tyo.vpn.example:51820' },
];

interface VpnViewProps {
  lang: Lang;
  targetOS: TargetOS;
  vpnRouteEnabled: boolean;
  onVpnRouteEnabledChange: (v: boolean) => void;
  vpnProfileName: string;
  onVpnProfileNameChange: (name: string) => void;
  vpnLocationId: string;
  onVpnLocationIdChange: (id: string) => void;
  vpnProtocol: VpnProtocol;
  onVpnProtocolChange: (proto: VpnProtocol) => void;
  hideLocalIdentity: boolean;
  onHideLocalIdentityChange: (v: boolean) => void;
  onDownload: (content: string, filename: string) => void;
}

function sanitizeProfileName(raw: string, fallback: string): string {
  const cleaned = raw.trim().replace(/["'`$&|;<>\\/\r\n]/g, '');
  return cleaned || fallback;
}

function maskIpString(ip: string): string {
  if (!ip || ip === '—') return '•••.•••.•••.•••';
  if (ip.includes(':')) return '••••:••••:••••';
  return '•••.•••.•••.•••';
}

export function VpnView({
  lang,
  targetOS,
  vpnRouteEnabled,
  onVpnRouteEnabledChange,
  vpnProfileName,
  onVpnProfileNameChange,
  vpnLocationId,
  onVpnLocationIdChange,
  vpnProtocol,
  onVpnProtocolChange,
  hideLocalIdentity,
  onHideLocalIdentityChange,
  onDownload,
}: VpnViewProps) {
  const isUk = lang === 'uk';
  const [search, setSearch] = useState('');
  const [exitIp, setExitIp] = useState('');
  const [isLocalIp, setIsLocalIp] = useState(false);
  const [checkingIp, setCheckingIp] = useState(false);
  const [ipError, setIpError] = useState('');
  const [copiedKey, setCopiedKey] = useState('');
  const [dnsGuard, setDnsGuard] = useState(true);
  const [killSwitch, setKillSwitch] = useState(false);

  const selectedLocation = useMemo(
    () => VPN_LOCATIONS.find((l) => l.id === vpnLocationId) || VPN_LOCATIONS[1],
    [vpnLocationId]
  );

  const effectiveProfile = sanitizeProfileName(vpnProfileName, selectedLocation.defaultProfile);

  const filteredLocations = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return VPN_LOCATIONS;
    return VPN_LOCATIONS.filter(
      (loc) =>
        loc.code.toLowerCase().includes(q) ||
        loc.countryUk.toLowerCase().includes(q) ||
        loc.countryEn.toLowerCase().includes(q) ||
        loc.cityUk.toLowerCase().includes(q) ||
        loc.cityEn.toLowerCase().includes(q)
    );
  }, [search]);

  const checkMyIp = async () => {
    setCheckingIp(true);
    setIpError('');
    try {
      const res = await fetch('/api/my-ip', { cache: 'no-store' });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const data = (await res.json()) as { ip?: string; isLocal?: boolean };
      setExitIp(data.ip || 'unknown');
      setIsLocalIp(Boolean(data.isLocal));
    } catch {
      setIpError(isUk ? 'Не вдалося визначити IP.' : 'Unable to detect IP.');
    } finally {
      setCheckingIp(false);
    }
  };

  useEffect(() => {
    void checkMyIp();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const copyText = async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey((prev) => (prev === key ? '' : prev)), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleSelectLocation = (loc: VpnLocationOption) => {
    onVpnLocationIdChange(loc.id);
    if (
      !vpnProfileName.trim() ||
      VPN_LOCATIONS.some((item) => item.defaultProfile === vpnProfileName.trim())
    ) {
      onVpnProfileNameChange(loc.defaultProfile);
    }
  };

  const scripts = useMemo(() => {
    if (vpnProtocol === 'wireguard') {
      const dnsLine = dnsGuard ? 'DNS = 1.1.1.1, 1.0.0.1\n' : '';
      const killLine =
        killSwitch && targetOS === 'linux'
          ? 'PostUp = iptables -I OUTPUT ! -o %i -m mark ! --mark $(wg show %i fwmark) -m addrtype ! --dst-type LOCAL -j REJECT\nPreDown = iptables -D OUTPUT ! -o %i -m mark ! --mark $(wg show %i fwmark) -m addrtype ! --dst-type LOCAL -j REJECT\n'
          : '';
      const connect =
        `[Interface]\n` +
        `# ${isUk ? 'Вставте ваш приватний ключ WireGuard' : 'Insert your WireGuard private key'}\n` +
        `PrivateKey = <YOUR_PRIVATE_KEY>\n` +
        `Address = 10.7.0.2/32\n` +
        dnsLine +
        killLine +
        `\n[Peer]\n` +
        `# ${selectedLocation.cityEn}, ${selectedLocation.countryEn}\n` +
        `PublicKey = <SERVER_PUBLIC_KEY>\n` +
        `Endpoint = ${selectedLocation.endpointHint}\n` +
        `AllowedIPs = 0.0.0.0/0, ::/0\n` +
        `PersistentKeepalive = 25`;
      const disconnect =
        targetOS === 'windows'
          ? `wireguard /uninstalltunnelservice "${effectiveProfile}"`
          : `sudo wg-quick down "${effectiveProfile}"`;
      return {
        connect,
        disconnect,
        filename: `${effectiveProfile}.conf`,
      };
    }

    if (vpnProtocol === 'openvpn') {
      const dnsLines = dnsGuard
        ? `dhcp-option DNS 1.1.1.1\nblock-outside-dns\n`
        : '';
      const connect =
        `client\n` +
        `dev tun\n` +
        `proto udp\n` +
        `remote ${selectedLocation.endpointHint.replace(':51820', '')} 1194\n` +
        `resolv-retry infinite\n` +
        `nobind\n` +
        `persist-key\n` +
        `persist-tun\n` +
        `redirect-gateway def1 bypass-dhcp\n` +
        dnsLines +
        `remote-cert-tls server\n` +
        `# ${isUk ? 'Додайте сертифікати <ca>, <cert>, <key> від вашого VPN-провайдера' : 'Attach <ca>, <cert>, <key> blocks from your VPN provider'}`;
      const disconnect =
        targetOS === 'windows'
          ? `taskkill /IM openvpn.exe /F`
          : `sudo pkill -SIGINT openvpn`;
      return {
        connect,
        disconnect,
        filename: `${effectiveProfile}.ovpn`,
      };
    }

    // Native OS VPN full-tunnel routing commands
    if (targetOS === 'windows') {
      const ksBlock = killSwitch
        ? `\n# Optional firewall notice: restrict outbound traffic outside the VPN interface\n` +
          `# Get-NetConnectionProfile | Where-Object InterfaceAlias -ne "${effectiveProfile}"`
        : '';
      const dnsBlock = dnsGuard
        ? `\nSet-DnsClientServerAddress -InterfaceAlias "${effectiveProfile}" -ServerAddresses ("1.1.1.1","1.0.0.1") -ErrorAction SilentlyContinue`
        : '';
      const connect =
        `# Full-tunnel VPN activation (${selectedLocation.cityEn}, ${selectedLocation.countryEn})\n` +
        `Set-VpnConnection -Name "${effectiveProfile}" -SplitTunneling $false -RememberCredential $false -Force\n` +
        `rasdial "${effectiveProfile}"` +
        dnsBlock +
        ksBlock;
      const disconnect =
        `rasdial "${effectiveProfile}" /disconnect\n` +
        `Set-VpnConnection -Name "${effectiveProfile}" -SplitTunneling $true -Force`;
      return {
        connect,
        disconnect,
        filename: `vpn_${effectiveProfile}.ps1`,
      };
    }

    if (targetOS === 'linux') {
      const dnsBlock = dnsGuard
        ? `\nnmcli connection modify "${effectiveProfile}" ipv4.ignore-auto-dns yes ipv4.dns "1.1.1.1 1.0.0.1"`
        : '';
      const connect =
        `# Full-tunnel VPN via NetworkManager (${selectedLocation.cityEn}, ${selectedLocation.countryEn})\n` +
        `nmcli connection modify "${effectiveProfile}" ipv4.never-default no ipv6.never-default no` +
        dnsBlock +
        `\nnmcli connection up "${effectiveProfile}"`;
      const disconnect = `nmcli connection down "${effectiveProfile}"`;
      return {
        connect,
        disconnect,
        filename: `vpn_${effectiveProfile}.sh`,
      };
    }

    const connect =
      `# macOS full-tunnel VPN (${selectedLocation.cityEn}, ${selectedLocation.countryEn})\n` +
      `scutil --nc start "${effectiveProfile}"`;
    const disconnect = `scutil --nc stop "${effectiveProfile}"`;
    return {
      connect,
      disconnect,
      filename: `vpn_${effectiveProfile}.sh`,
    };
  }, [vpnProtocol, targetOS, effectiveProfile, selectedLocation, dnsGuard, killSwitch, isUk]);

  const displayedIp = hideLocalIdentity ? maskIpString(exitIp) : exitIp || '—';

  return (
    <div className="space-y-6">
      {/* Summary row: real external IP + full-tunnel state */}
      <section className="rounded-xl bg-white dark:bg-[#2A475E]/65 border border-[#C5D2DF] dark:border-[#3A5A75]/70 p-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5 min-w-0">
            <div
              className={`w-10 h-10 rounded-lg flex items-center justify-center shrink-0 border ${
                vpnRouteEnabled
                  ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-600 dark:text-emerald-400'
                  : 'bg-[#F4F7FA] dark:bg-[#101822] border-[#C5D2DF] dark:border-[#3A5A75] text-[#1A75B8] dark:text-[#66C0F4]'
              }`}
            >
              {vpnRouteEnabled ? (
                <ShieldCheck className="w-5 h-5" />
              ) : (
                <Shield className="w-5 h-5" />
              )}
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#4F6070] dark:text-[#8F98A0]">
                <span>{isUk ? 'Поточний зовнішній IP' : 'Current external IP'}</span>
                <span aria-hidden="true">·</span>
                <span>
                  {vpnRouteEnabled
                    ? isUk
                      ? 'Повний тунель позначено активним'
                      : 'Full-tunnel mode active'
                    : isUk
                      ? 'Пряме підключення'
                      : 'Direct connection'}
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  {selectedLocation.code} · {isUk ? selectedLocation.cityUk : selectedLocation.cityEn}
                </span>
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-3">
                <span className="text-xl font-bold font-mono tabular-nums text-[#171A21] dark:text-white tracking-tight">
                  {checkingIp ? (isUk ? 'Перевірка…' : 'Checking…') : displayedIp}
                </span>
                {ipError && (
                  <span className="text-xs text-red-600 dark:text-red-400">{ipError}</span>
                )}
                {!ipError && !checkingIp && isLocalIp && !hideLocalIdentity && (
                  <span className="text-xs text-[#5B6E7F] dark:text-[#8F98A0]">
                    {isUk ? '(локальна адреса)' : '(local address)'}
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void checkMyIp()}
              disabled={checkingIp}
              title={isUk ? 'Оновити поточний зовнішній IP' : 'Refresh external IP'}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-[#C5D2DF] dark:border-[#3A5A75] bg-[#F4F7FA] dark:bg-[#101822] text-[#171A21] dark:text-[#C7D5E0] hover:bg-[#DCE8F2] dark:hover:bg-[#2A475E] disabled:opacity-50 whitespace-nowrap cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${checkingIp ? 'animate-spin' : ''}`} />
              {isUk ? 'Перевірити IP' : 'Check IP'}
            </button>
            <button
              type="button"
              onClick={() => void copyText(exitIp, 'ip')}
              disabled={!exitIp || hideLocalIdentity}
              title={
                hideLocalIdentity
                  ? isUk
                    ? 'Спершу покажіть IP, щоб скопіювати'
                    : 'Reveal IP first to copy'
                  : isUk
                    ? 'Скопіювати IP-адресу'
                    : 'Copy IP address'
              }
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-[#C5D2DF] dark:border-[#3A5A75] bg-[#F4F7FA] dark:bg-[#101822] text-[#171A21] dark:text-[#C7D5E0] hover:bg-[#DCE8F2] dark:hover:bg-[#2A475E] disabled:opacity-50 whitespace-nowrap cursor-pointer"
            >
              {copiedKey === 'ip' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              {copiedKey === 'ip' ? (isUk ? 'Скопійовано' : 'Copied') : isUk ? 'Копіювати' : 'Copy'}
            </button>
            <button
              type="button"
              onClick={() => onHideLocalIdentityChange(!hideLocalIdentity)}
              aria-pressed={hideLocalIdentity}
              title={
                hideLocalIdentity
                  ? isUk
                    ? 'Показати IP та ім’я пристрою'
                    : 'Show device IP and hostname'
                  : isUk
                    ? 'Приховати IP та ім’я пристрою на схемах, у таблиці та під час Ping'
                    : 'Hide device IP and hostname across diagrams, tables, and Ping'
              }
              className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border whitespace-nowrap transition-colors cursor-pointer ${
                hideLocalIdentity
                  ? 'bg-indigo-600 hover:bg-indigo-700 border-indigo-500 text-white'
                  : 'bg-[#F4F7FA] hover:bg-[#DCE8F2] dark:bg-[#101822] dark:hover:bg-[#2A475E] border-[#C5D2DF] dark:border-[#3A5A75] text-[#171A21] dark:text-[#E3ECF3]'
              }`}
            >
              {hideLocalIdentity ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              {hideLocalIdentity
                ? isUk
                  ? 'IP приховано'
                  : 'IP hidden'
                : isUk
                  ? 'Сховати мій IP'
                  : 'Hide my IP'}
            </button>
            <button
              type="button"
              onClick={() => onVpnRouteEnabledChange(!vpnRouteEnabled)}
              aria-pressed={vpnRouteEnabled}
              title={
                vpnRouteEnabled
                  ? isUk
                    ? 'Вимкнути позначку маршруту через VPN'
                    : 'Disable full-tunnel VPN routing flag'
                  : isUk
                    ? 'Увімкнути перенаправлення трафіку через обрану VPN-локацію'
                    : 'Enable full-tunnel VPN traffic routing marker'
              }
              className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg whitespace-nowrap transition-colors cursor-pointer ${
                vpnRouteEnabled
                  ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                  : 'steam-btn-primary'
              }`}
            >
              {vpnRouteEnabled ? (
                <ShieldCheck className="w-3.5 h-3.5" />
              ) : (
                <Shield className="w-3.5 h-3.5" />
              )}
              {vpnRouteEnabled
                ? isUk
                  ? 'Весь трафік через VPN: ON'
                  : 'All traffic via VPN: ON'
                : isUk
                  ? 'Увімкнути VPN-маршрут'
                  : 'Enable VPN routing'}
            </button>
          </div>
        </div>

        <p className="mt-3 pt-3 border-t border-[#D7E2EC] dark:border-[#3A5A75]/60 text-xs text-[#4F6070] dark:text-[#9CB0C2]">
          {isUk
            ? 'З міркувань безпеки браузер не може напряму перемикати системні тунелі ОС — тут ви обираєте локацію та отримуєте готові команди й конфігурації повного тунелю. У Windows-застосунку NetworkMaster.exe підключення до системних VPN-профілів виконується напряму через rasdial та PowerShell.'
            : 'For security, browsers cannot switch OS-level VPN tunnels directly — select a location here to generate full-tunnel commands and config files. The Windows desktop NetworkMaster.exe connects native Windows VPN profiles directly via rasdial and PowerShell.'}
        </p>
      </section>

      {/* Main 2-column layout: locations + routing setup */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Location Selector */}
        <section className="lg:col-span-5 rounded-xl bg-white dark:bg-[#2A475E]/65 border border-[#C5D2DF] dark:border-[#3A5A75]/70 p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-[#171A21] dark:text-white flex items-center gap-2">
                <Globe className="w-4 h-4 text-[#1A75B8] dark:text-[#66C0F4]" />
                {isUk ? 'Вибір локації VPN' : 'VPN Location'}
              </h2>
              <p className="mt-0.5 text-xs text-[#4F6070] dark:text-[#8F98A0]">
                {isUk
                  ? 'Оберіть країну/місто для прив’язки VPN-профілю'
                  : 'Select a country/city to bind to your VPN profile'}
              </p>
            </div>
            <span className="text-xs font-mono tabular-nums text-[#6B7C8D] dark:text-[#8F98A0]">
              {filteredLocations.length}
            </span>
          </div>

          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[#6B7C8D] dark:text-[#8F98A0] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={isUk ? 'Пошук країни або міста...' : 'Search country or city...'}
              className="w-full pl-8 pr-3 py-2 text-xs rounded-lg bg-[#F4F7FA] dark:bg-[#101822] border border-[#C5D2DF] dark:border-[#3A5A75] text-[#171A21] dark:text-white focus:outline-none focus:border-[#1A9FFF]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-1.5 max-h-[420px] overflow-y-auto pr-1">
            {filteredLocations.map((loc) => {
              const selected = loc.id === selectedLocation.id;
              return (
                <button
                  key={loc.id}
                  type="button"
                  onClick={() => handleSelectLocation(loc)}
                  className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-lg border text-left transition-colors cursor-pointer ${
                    selected
                      ? 'bg-[#DCE8F2] dark:bg-[#1B2838] border-[#1A75B8] dark:border-[#66C0F4] text-[#0F4E80] dark:text-white'
                      : 'bg-[#F4F7FA]/60 dark:bg-[#101822]/55 border-[#D7E2EC] dark:border-[#3A5A75]/50 text-[#171A21] dark:text-[#C7D5E0] hover:bg-[#E6EEF5] dark:hover:bg-[#1B2838]/70'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="w-8 h-6 flex items-center justify-center rounded text-[11px] font-mono font-bold bg-white dark:bg-[#2A475E] text-[#1A75B8] dark:text-[#66C0F4] shrink-0">
                      {loc.code}
                    </span>
                    <div className="min-w-0">
                      <div className="text-xs font-semibold truncate">
                        {isUk ? loc.countryUk : loc.countryEn}
                      </div>
                      <div className="text-[11px] text-[#5B6E7F] dark:text-[#8F98A0] truncate">
                        {isUk ? loc.cityUk : loc.cityEn}
                      </div>
                    </div>
                  </div>
                  {selected && (
                    <Check className="w-4 h-4 text-[#1A75B8] dark:text-[#66C0F4] shrink-0" />
                  )}
                </button>
              );
            })}
            {filteredLocations.length === 0 && (
              <p className="py-6 text-center text-xs text-[#6B7C8D] dark:text-[#8F98A0]">
                {isUk ? 'Локацій не знайдено.' : 'No matching locations.'}
              </p>
            )}
          </div>
        </section>

        {/* Full-Tunnel Routing Configurator */}
        <section className="lg:col-span-7 rounded-xl bg-white dark:bg-[#2A475E]/65 border border-[#C5D2DF] dark:border-[#3A5A75]/70 p-5 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-[#171A21] dark:text-white">
                {isUk ? 'Параметри повного тунелю' : 'Full-Tunnel Configuration'}
              </h2>
              <p className="mt-0.5 text-xs text-[#4F6070] dark:text-[#8F98A0]">
                {isUk
                  ? `Увесь інтернет-трафік спрямовується через ${selectedLocation.cityUk} (${selectedLocation.countryUk})`
                  : `All internet traffic routed via ${selectedLocation.cityEn} (${selectedLocation.countryEn})`}
              </p>
            </div>

            <div
              role="tablist"
              aria-label="VPN Protocol"
              className="inline-flex p-1 rounded-lg bg-[#DCE5EE] dark:bg-[#101822] border border-[#C5D2DF] dark:border-[#3A5A75]/70 shrink-0"
            >
              {(
                [
                  { id: 'os', label: isUk ? 'Системний VPN' : 'OS VPN' },
                  { id: 'wireguard', label: 'WireGuard' },
                  { id: 'openvpn', label: 'OpenVPN' },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={vpnProtocol === item.id}
                  onClick={() => onVpnProtocolChange(item.id)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md whitespace-nowrap transition-colors cursor-pointer ${
                    vpnProtocol === item.id
                      ? 'bg-white dark:bg-[#2A475E] text-[#171A21] dark:text-white shadow-sm'
                      : 'text-[#4F6070] dark:text-[#B8C7D4] hover:text-[#171A21] dark:hover:text-white'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-[#4F6070] dark:text-[#B8C7D4] mb-1.5">
                {isUk ? 'Назва VPN-профілю / тунелю' : 'VPN profile / tunnel name'}
              </label>
              <input
                type="text"
                value={vpnProfileName}
                onChange={(e) => onVpnProfileNameChange(e.target.value)}
                placeholder={selectedLocation.defaultProfile}
                className="w-full px-3 py-2 text-xs font-mono rounded-lg bg-[#F4F7FA] dark:bg-[#101822] border border-[#B4C4D4] dark:border-[#3A5A75] text-[#171A21] dark:text-white focus:outline-none focus:border-[#1A9FFF]"
              />
            </div>

            <label className="flex items-start gap-2.5 text-xs text-[#171A21] dark:text-[#E3ECF3] cursor-pointer">
              <input
                type="checkbox"
                checked={dnsGuard}
                onChange={(e) => setDnsGuard(e.target.checked)}
                className="mt-0.5 w-4 h-4 rounded accent-[#1A9FFF]"
              />
              <span>
                <span className="font-semibold block">
                  {isUk ? 'Захист від витоку DNS' : 'DNS leak protection'}
                </span>
                <span className="text-[11px] text-[#5B6E7F] dark:text-[#8F98A0]">
                  {isUk
                    ? 'Спрямовувати DNS-запити всередину VPN (1.1.1.1 / 1.0.0.1)'
                    : 'Force DNS queries inside the tunnel (1.1.1.1 / 1.0.0.1)'}
                </span>
              </span>
            </label>

            <label className="flex items-start gap-2.5 text-xs text-[#171A21] dark:text-[#E3ECF3] cursor-pointer">
              <input
                type="checkbox"
                checked={killSwitch}
                onChange={(e) => setKillSwitch(e.target.checked)}
                className="mt-0.5 w-4 h-4 rounded accent-[#1A9FFF]"
              />
              <span>
                <span className="font-semibold block">Kill Switch</span>
                <span className="text-[11px] text-[#5B6E7F] dark:text-[#8F98A0]">
                  {isUk
                    ? 'Додати правила блокування виходу поза тунелем'
                    : 'Include outbound blocking rule outside tunnel'}
                </span>
              </span>
            </label>
          </div>

          <div className="space-y-3 pt-2 border-t border-[#D7E2EC] dark:border-[#3A5A75]/60">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#171A21] dark:text-white">
                {vpnProtocol === 'os'
                  ? isUk
                    ? `Підключення повного тунелю (${targetOS === 'windows' ? 'PowerShell Admin' : targetOS === 'linux' ? 'Linux CLI' : 'macOS'})`
                    : `Full-tunnel connect (${targetOS === 'windows' ? 'PowerShell Admin' : targetOS === 'linux' ? 'Linux CLI' : 'macOS'})`
                  : isUk
                    ? `Конфігурація ${vpnProtocol === 'wireguard' ? 'WireGuard' : 'OpenVPN'} (${scripts.filename})`
                    : `${vpnProtocol === 'wireguard' ? 'WireGuard' : 'OpenVPN'} config (${scripts.filename})`}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void copyText(scripts.connect, 'connect')}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md border border-[#C5D2DF] dark:border-[#3A5A75] text-[#1A75B8] dark:text-[#66C0F4] hover:bg-[#DCE8F2] dark:hover:bg-[#2A475E] cursor-pointer"
                >
                  {copiedKey === 'connect' ? (
                    <Check className="w-3.5 h-3.5" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  {copiedKey === 'connect' ? (isUk ? 'Готово' : 'Done') : isUk ? 'Копія' : 'Copy'}
                </button>
                <button
                  type="button"
                  onClick={() => onDownload(scripts.connect, scripts.filename)}
                  className="steam-btn-primary inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded-md cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  {isUk ? 'Завантажити' : 'Download'}
                </button>
              </div>
            </div>
            <pre className="p-3.5 rounded-lg bg-[#101822] text-[#C7D5E0] text-xs font-mono overflow-x-auto whitespace-pre-wrap break-all leading-relaxed">
              {scripts.connect}
            </pre>

            <div className="flex items-center justify-between gap-2 pt-1">
              <span className="text-xs font-medium text-[#4F6070] dark:text-[#B8C7D4]">
                {isUk
                  ? 'Відключити та повернути звичайний маршрут'
                  : 'Disconnect & restore standard routing'}
              </span>
              <button
                type="button"
                onClick={() => void copyText(scripts.disconnect, 'disconnect')}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs rounded-md border border-[#C5D2DF] dark:border-[#3A5A75] text-[#4F6070] dark:text-[#C7D5E0] hover:bg-[#DCE8F2] dark:hover:bg-[#2A475E] cursor-pointer"
              >
                {copiedKey === 'disconnect' ? (
                  <Check className="w-3 h-3" />
                ) : (
                  <Copy className="w-3 h-3" />
                )}
                {copiedKey === 'disconnect' ? (isUk ? 'Готово' : 'Done') : isUk ? 'Копія' : 'Copy'}
              </button>
            </div>
            <pre className="p-3 rounded-lg bg-[#101822] text-[#8F98A0] text-xs font-mono overflow-x-auto whitespace-pre-wrap break-all">
              {scripts.disconnect}
            </pre>
          </div>
        </section>
      </div>
    </div>
  );
}
