import { ConfigProfile, NetworkConfig, NetworkPrinter, PrinterProtocol, TargetOS } from '../types';

export const PROTOCOL_DEFAULTS: Record<
  PrinterProtocol,
  { label: string; shortLabel: string; port: number; description: string; defaultQueue: string }
> = {
  raw: {
    label: 'Raw TCP/IP (JetDirect)',
    shortLabel: 'TCP/9100',
    port: 9100,
    description: 'Найшвидший стандартний режим для більшості офісних лазерних принтерів.',
    defaultQueue: '',
  },
  ipp: {
    label: 'IPP / AirPrint',
    shortLabel: 'IPP/631',
    port: 631,
    description: 'Сучасний протокол, підтримує друк без драйверів (IPP Everywhere / AirPrint).',
    defaultQueue: 'ipp/print',
  },
  lpr: {
    label: 'LPR / LPD',
    shortLabel: 'LPR/515',
    port: 515,
    description: 'Класичний протокол для серверів друку та старших моделей принтерів.',
    defaultQueue: 'lp',
  },
  smb: {
    label: 'SMB (спільний принтер)',
    shortLabel: 'SMB/445',
    port: 445,
    description: 'Підключення принтера, розшареного на сервері або іншому ПК (\\\\сервер\\принтер).',
    defaultQueue: 'SharedPrinter',
  },
};

export const DRIVER_PRESETS: Record<TargetOS, string[]> = {
  windows: [
    'Microsoft IPP Class Driver',
    'Generic / Text Only',
    'HP Universal Printing PCL 6',
    'Canon Generic Plus UFR II',
    'Epson Universal Print Driver',
    'Brother Laser Type1 Class Driver',
    'Kyocera Classic Universaldriver PCL6',
    'Xerox Global Print Driver PCL6',
  ],
  linux: [
    'everywhere',
    'raw',
    'drv:///sample.drv/generic.ppd',
    'drv:///sample.drv/generpcl.ppd',
    'drv:///sample.drv/laserjet.ppd',
    'drv:///sample.drv/deskjet.ppd',
  ],
  macos: [
    'everywhere',
    'raw',
    '/System/Library/Frameworks/ApplicationServices.framework/Versions/A/Frameworks/PrintCore.framework/Versions/A/Resources/Generic.ppd',
  ],
};

export const DEFAULT_ADAPTER_BY_OS: Record<TargetOS, string> = {
  windows: 'Ethernet',
  linux: 'eth0',
  macos: 'Ethernet',
};

export const NETWORK_PRESETS: Array<{
  id: string;
  label: string;
  summary: string;
  patch: Partial<NetworkConfig>;
}> = [
  {
    id: 'office-static',
    label: 'Офісна статика',
    summary: '192.168.10.50/24 · DNS 1.1.1.1',
    patch: {
      ipMode: 'static',
      ipAddress: '192.168.10.50',
      subnetMask: '255.255.255.0',
      gateway: '192.168.10.1',
      dnsPrimary: '1.1.1.1',
      dnsSecondary: '8.8.8.8',
      workgroup: 'OFFICE',
    },
  },
  {
    id: 'home-dhcp',
    label: 'Дім (DHCP)',
    summary: 'Автоматична IP · DNS Cloudflare',
    patch: {
      ipMode: 'dhcp',
      dnsPrimary: '1.1.1.1',
      dnsSecondary: '1.0.0.1',
      workgroup: 'WORKGROUP',
    },
  },
  {
    id: 'lan-class-a',
    label: 'Корпоративна 10.x',
    summary: '10.0.1.25/24 · DNS 9.9.9.9',
    patch: {
      ipMode: 'static',
      ipAddress: '10.0.1.25',
      subnetMask: '255.255.255.0',
      gateway: '10.0.1.1',
      dnsPrimary: '9.9.9.9',
      dnsSecondary: '1.1.1.1',
      workgroup: 'CORP',
    },
  },
  {
    id: 'small-office',
    label: 'Малий офіс 192.168.1.x',
    summary: '192.168.1.100/24 · Шлюз .1',
    patch: {
      ipMode: 'static',
      ipAddress: '192.168.1.100',
      subnetMask: '255.255.255.0',
      gateway: '192.168.1.1',
      dnsPrimary: '8.8.8.8',
      dnsSecondary: '8.8.4.4',
      workgroup: 'WORKGROUP',
    },
  },
];

export const INITIAL_NETWORK: NetworkConfig = {
  adapterName: 'Ethernet',
  ipMode: 'static',
  ipAddress: '192.168.10.50',
  subnetMask: '255.255.255.0',
  gateway: '192.168.10.1',
  dnsPrimary: '1.1.1.1',
  dnsSecondary: '8.8.8.8',
  workgroup: 'OFFICE',
  hosts: [
    { id: 'h-1', ip: '192.168.10.10', hostname: 'fileserver.local', comment: 'Файловий сервер' },
  ],
  options: {
    autoDetectNetwork: true,
    configurePrinterPermissions: true,
    flushDns: true,
    resetWinsock: false,
    setPrivateProfile: true,
    enableDiscoveryFirewall: true,
    backupBeforeApply: true,
    verifyConnectivity: true,
    restartSpooler: true,
    enableWifi: false,
    wifiSsid: '',
    wifiSecurity: 'WPA2',
    wifiPassword: '',
  },
};

export const INITIAL_PRINTERS: NetworkPrinter[] = [
  {
    id: 'p-1',
    name: 'Бухгалтерія HP LaserJet',
    location: 'Кімната 204',
    host: '192.168.10.201',
    protocol: 'raw',
    port: 9100,
    queueName: '',
    driver: 'HP Universal Printing PCL 6',
    isDefault: true,
    testPage: false,
    checkReachability: true,
    autoDriverWindowsUpdate: true,
    enabled: true,
  },
  {
    id: 'p-2',
    name: 'Рецепція Canon i-SENSYS',
    location: '1 поверх, рецепція',
    host: '192.168.10.202',
    protocol: 'ipp',
    port: 631,
    queueName: 'ipp/print',
    driver: 'Microsoft IPP Class Driver',
    isDefault: false,
    testPage: false,
    checkReachability: true,
    autoDriverWindowsUpdate: true,
    enabled: true,
  },
  {
    id: 'p-3',
    name: 'Склад Етикетки TSC',
    location: 'Склад №2',
    host: '192.168.10.215',
    protocol: 'raw',
    port: 9100,
    queueName: '',
    driver: 'Generic / Text Only',
    isDefault: false,
    testPage: false,
    checkReachability: true,
    autoDriverWindowsUpdate: true,
    enabled: false,
  },
];

export const INITIAL_PROFILES: ConfigProfile[] = [
  {
    id: 'prof-office',
    name: 'Офіс — поверх 2',
    updatedAt: '2026-12-20T09:00:00Z',
    targetOS: 'windows',
    network: INITIAL_NETWORK,
    printers: INITIAL_PRINTERS,
  },
];
