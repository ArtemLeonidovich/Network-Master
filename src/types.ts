export type TargetOS = 'windows' | 'linux' | 'macos';

export type ScriptFormat = 'ps1' | 'bat' | 'sh';

export type IpMode = 'static' | 'dhcp';

export type PrinterProtocol = 'raw' | 'ipp' | 'lpr' | 'smb';

export type NavSection =
  | 'network'
  | 'printers'
  | 'devices'
  | 'router'
  | 'vpn'
  | 'hotspot'
  | 'speedtest'
  | 'script'
  | 'topology'
  | 'guide'
  | 'settings'
  | 'updates';

export interface HostEntry {
  id: string;
  ip: string;
  hostname: string;
  comment: string;
}

export interface NetworkOptions {
  autoDetectNetwork?: boolean;
  configurePrinterPermissions?: boolean;
  flushDns: boolean;
  resetWinsock: boolean;
  setPrivateProfile: boolean;
  enableDiscoveryFirewall: boolean;
  backupBeforeApply: boolean;
  verifyConnectivity: boolean;
  restartSpooler: boolean;
  enableWifi: boolean;
  wifiSsid: string;
  wifiSecurity: 'WPA2' | 'WPA3' | 'OPEN';
  wifiPassword: string;
}

export interface NetworkConfig {
  adapterName: string;
  ipMode: IpMode;
  ipAddress: string;
  subnetMask: string;
  gateway: string;
  dnsPrimary: string;
  dnsSecondary: string;
  workgroup: string;
  hosts: HostEntry[];
  options: NetworkOptions;
}

export interface NetworkPrinter {
  id: string;
  name: string;
  location: string;
  host: string;
  protocol: PrinterProtocol;
  port: number;
  queueName: string;
  driver: string;
  isDefault: boolean;
  testPage: boolean;
  checkReachability: boolean;
  autoDriverWindowsUpdate?: boolean;
  enabled: boolean;
}

export interface ConfigProfile {
  id: string;
  name: string;
  updatedAt: string;
  targetOS: TargetOS;
  network: NetworkConfig;
  printers: NetworkPrinter[];
}

export interface SubnetInfo {
  valid: boolean;
  cidr: number;
  networkAddress: string;
  broadcastAddress: string;
  firstUsable: string;
  lastUsable: string;
  wildcardMask: string;
  totalAddresses: number;
  usableHosts: number;
  ipClass: string;
  isPrivate: boolean;
}

export interface ValidationIssue {
  field: string;
  severity: 'error' | 'warning';
  message: string;
}
