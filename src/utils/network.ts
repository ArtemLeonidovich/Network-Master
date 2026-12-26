import { NetworkConfig, NetworkPrinter, SubnetInfo, ValidationIssue } from '../types';

export function isValidIPv4(ip: string): boolean {
  const trimmed = ip.trim();
  const parts = trimmed.split('.');
  if (parts.length !== 4) return false;
  return parts.every((part) => {
    if (!/^\d{1,3}$/.test(part)) return false;
    const num = Number(part);
    return num >= 0 && num <= 255 && String(num) === part;
  });
}

export function isValidHostname(host: string): boolean {
  const trimmed = host.trim();
  if (!trimmed || trimmed.length > 253) return false;
  return /^[a-zA-Z0-9]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(\.[a-zA-Z0-9]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*$/.test(
    trimmed
  );
}

export function ipToInt(ip: string): number {
  const parts = ip.trim().split('.').map(Number);
  return (((parts[0] << 24) >>> 0) + ((parts[1] << 16) >>> 0) + ((parts[2] << 8) >>> 0) + parts[3]) >>> 0;
}

export function intToIp(num: number): string {
  return [
    (num >>> 24) & 255,
    (num >>> 16) & 255,
    (num >>> 8) & 255,
    num & 255,
  ].join('.');
}

export function isValidSubnetMask(mask: string): boolean {
  if (!isValidIPv4(mask)) return false;
  const int = ipToInt(mask);
  if (int === 0) return false;
  const inverted = (~int) >>> 0;
  return ((inverted + 1) & inverted) === 0;
}

export function maskToCidr(mask: string): number {
  if (!isValidSubnetMask(mask)) return -1;
  let int = ipToInt(mask);
  let count = 0;
  while (int & 0x80000000) {
    count++;
    int = (int << 1) >>> 0;
  }
  return count;
}

export function cidrToMask(cidr: number): string {
  const clamped = Math.max(0, Math.min(32, Math.floor(cidr)));
  if (clamped === 0) return '0.0.0.0';
  const maskInt = (0xffffffff << (32 - clamped)) >>> 0;
  return intToIp(maskInt);
}

export function calculateSubnet(ip: string, mask: string): SubnetInfo | null {
  if (!isValidIPv4(ip) || !isValidSubnetMask(mask)) return null;

  const ipInt = ipToInt(ip);
  const maskInt = ipToInt(mask);
  const cidr = maskToCidr(mask);
  const wildcardInt = (~maskInt) >>> 0;
  const networkInt = (ipInt & maskInt) >>> 0;
  const broadcastInt = (networkInt | wildcardInt) >>> 0;
  const totalAddresses = Math.pow(2, 32 - cidr);

  let usableHosts = totalAddresses - 2;
  let firstUsable = networkInt + 1;
  let lastUsable = broadcastInt - 1;

  if (cidr === 31) {
    usableHosts = 2;
    firstUsable = networkInt;
    lastUsable = broadcastInt;
  } else if (cidr === 32) {
    usableHosts = 1;
    firstUsable = networkInt;
    lastUsable = networkInt;
  } else if (usableHosts < 0) {
    usableHosts = 0;
  }

  const firstOctet = (ipInt >>> 24) & 255;
  const secondOctet = (ipInt >>> 16) & 255;

  let ipClass = 'A';
  if (firstOctet >= 128 && firstOctet <= 191) ipClass = 'B';
  else if (firstOctet >= 192 && firstOctet <= 223) ipClass = 'C';
  else if (firstOctet >= 224 && firstOctet <= 239) ipClass = 'D (Multicast)';
  else if (firstOctet >= 240) ipClass = 'E (Експериментальна)';

  const isPrivate =
    firstOctet === 10 ||
    (firstOctet === 172 && secondOctet >= 16 && secondOctet <= 31) ||
    (firstOctet === 192 && secondOctet === 168);

  return {
    valid: true,
    cidr,
    networkAddress: intToIp(networkInt),
    broadcastAddress: intToIp(broadcastInt),
    firstUsable: intToIp(firstUsable >>> 0),
    lastUsable: intToIp(lastUsable >>> 0),
    wildcardMask: intToIp(wildcardInt),
    totalAddresses,
    usableHosts,
    ipClass,
    isPrivate,
  };
}

export function isIpInSameSubnet(ipA: string, ipB: string, mask: string): boolean {
  if (!isValidIPv4(ipA) || !isValidIPv4(ipB) || !isValidSubnetMask(mask)) return false;
  const maskInt = ipToInt(mask);
  return ((ipToInt(ipA) & maskInt) >>> 0) === ((ipToInt(ipB) & maskInt) >>> 0);
}

export function validateNetworkConfig(config: NetworkConfig): ValidationIssue[] {
  const issues: ValidationIssue[] = [];

  if (!config.adapterName.trim()) {
    issues.push({
      field: 'adapterName',
      severity: 'error',
      message: 'Вкажіть назву мережевого адаптера.',
    });
  }

  if (config.ipMode === 'static') {
    if (!isValidIPv4(config.ipAddress)) {
      issues.push({
        field: 'ipAddress',
        severity: 'error',
        message: 'Некоректна IPv4-адреса. Приклад: 192.168.1.50',
      });
    }

    if (!isValidSubnetMask(config.subnetMask)) {
      issues.push({
        field: 'subnetMask',
        severity: 'error',
        message: 'Некоректна маска підмережі. Приклад: 255.255.255.0',
      });
    }

    if (config.gateway.trim() && !isValidIPv4(config.gateway)) {
      issues.push({
        field: 'gateway',
        severity: 'error',
        message: 'Некоректна адреса шлюзу. Приклад: 192.168.1.1',
      });
    } else if (
      config.gateway.trim() &&
      isValidIPv4(config.ipAddress) &&
      isValidSubnetMask(config.subnetMask)
    ) {
      if (!isIpInSameSubnet(config.ipAddress, config.gateway, config.subnetMask)) {
        issues.push({
          field: 'gateway',
          severity: 'warning',
          message: 'Основний шлюз знаходиться поза вибраною підмережею.',
        });
      }
      if (config.ipAddress.trim() === config.gateway.trim()) {
        issues.push({
          field: 'ipAddress',
          severity: 'error',
          message: 'IP-адреса комп’ютера збігається з адресою шлюзу.',
        });
      }
    }
  }

  if (config.dnsPrimary.trim() && !isValidIPv4(config.dnsPrimary)) {
    issues.push({
      field: 'dnsPrimary',
      severity: 'error',
      message: 'Некоректний основний DNS-сервер.',
    });
  }

  if (config.dnsSecondary.trim() && !isValidIPv4(config.dnsSecondary)) {
    issues.push({
      field: 'dnsSecondary',
      severity: 'error',
      message: 'Некоректний резервний DNS-сервер.',
    });
  }

  if (config.options.enableWifi && !config.options.wifiSsid.trim()) {
    issues.push({
      field: 'wifiSsid',
      severity: 'error',
      message: 'Вкажіть назву Wi-Fi мережі (SSID).',
    });
  }

  config.hosts.forEach((h) => {
    if (!isValidIPv4(h.ip) || !h.hostname.trim()) {
      issues.push({
        field: `host-${h.id}`,
        severity: 'warning',
        message: `Неповний або некоректний запис hosts: ${h.hostname || h.ip || 'порожній рядок'}`,
      });
    }
  });

  return issues;
}

export function checkPrinterSubnetWarning(
  printer: NetworkPrinter,
  network: NetworkConfig
): string | null {
  if (network.ipMode !== 'static') return null;
  if (!isValidIPv4(printer.host)) return null;
  if (!isValidIPv4(network.ipAddress) || !isValidSubnetMask(network.subnetMask)) return null;

  if (!isIpInSameSubnet(printer.host, network.ipAddress, network.subnetMask)) {
    return `IP ${printer.host} поза підмережею ${network.ipAddress}/${maskToCidr(network.subnetMask)} (потрібна маршрутизація)`;
  }
  return null;
}

export const COMMON_CIDR_OPTIONS = [
  { cidr: 24, mask: '255.255.255.0', label: '/24 (254 хости)' },
  { cidr: 25, mask: '255.255.255.128', label: '/25 (126 хостів)' },
  { cidr: 26, mask: '255.255.255.192', label: '/26 (62 хости)' },
  { cidr: 23, mask: '255.255.254.0', label: '/23 (510 хостів)' },
  { cidr: 22, mask: '255.255.252.0', label: '/22 (1022 хости)' },
  { cidr: 16, mask: '255.255.0.0', label: '/16 (65 534 хости)' },
  { cidr: 8, mask: '255.0.0.0', label: '/8 (16.7 млн)' },
];

export const DNS_PRESETS = [
  { id: 'cloudflare', label: 'Cloudflare', primary: '1.1.1.1', secondary: '1.0.0.1' },
  { id: 'google', label: 'Google', primary: '8.8.8.8', secondary: '8.8.4.4' },
  { id: 'quad9', label: 'Quad9 (безпека)', primary: '9.9.9.9', secondary: '149.112.112.112' },
  { id: 'clear', label: 'Очистити', primary: '', secondary: '' },
];
