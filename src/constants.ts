export const APP_NAME = 'Network Master';
export const APP_VERSION = '1.0.5';
export const APP_AUTHOR = 'Developed by Artem Leonidovych';

// Внутрішня адреса API перевірки оновлень (не відображається в інтерфейсі)
const UPDATE_OWNER = 'ArtemLeonidovich';
const UPDATE_REPO = 'Network-Master';
export const UPDATE_CHECK_ENDPOINT = `https://api.github.com/repos/${UPDATE_OWNER}/${UPDATE_REPO}/releases/latest`;

export const APP_DESCRIPTION =
  `Network Master v${APP_VERSION} — швидке автоматичне налаштування локальної мережі та підключення мережевих принтерів. ${APP_AUTHOR}.`;

export interface ChangelogEntry {
  version: string;
  date: string;
  changes: {
    uk: string[];
    en: string[];
  };
}

// Кожна наступна зміна в програмі має підвищувати APP_VERSION на 0.0.1
export const CHANGELOG: ChangelogEntry[] = [
  {
    version: '1.0.5',
    date: '2026-12-26',
    changes: {
      uk: [
        'Повністю перероблено інтерфейс десктопної версії (NetworkMaster.exe): тепер він точно відповідає веб-попередньому перегляду — бічна навігація, усі 6 розділів (Мережа, Принтери, Готовий скрипт, Топологія і підмережа, Інструкція, Оновлення та EXE), перемикач тем Dark / Світла, перемикач мови UA / EN з прапорцями, вибір ОС Windows / Linux / macOS та збережені профілі.',
        'У десктопній версії додано графічну схему топології мережі, калькулятор підмережі, генератор скриптів із режимом відкату та діалог додавання принтерів.',
      ],
      en: [
        'Completely rebuilt the desktop UI (NetworkMaster.exe) to match the web preview: sidebar navigation, all 6 sections (Network, Printers, Generated Script, Topology & Subnet, Guide, Updates & EXE), Dark / Light theme switcher, UA / EN language toggle with flags, OS selector, and saved profiles.',
        'Added the graphical network topology diagram, live subnet calculator, script generator with rollback mode, and add-printer dialog to the desktop app.',
      ],
    },
  },
  {
    version: '1.0.4',
    date: '2026-12-26',
    changes: {
      uk: [
        'Додано автовиявлення активної локальної мережі (адаптер, підмережа, шлюз, DNS) у веб-інтерфейсі та всіх згенерованих скриптах і застосунку.',
        'Додано автоматичне налаштування всіх дозволів для підключення мережевих принтерів (приватний профіль, служби Spooler/WSD/SSDP, порти 9100/631/515/445/3702/5353, політики Point and Print та RpcAuthnLevelPrivacyEnabled).',
        'Розділ Portable Windows застосунок (без встановлення) спрощено: залишено лише завантаження NetworkMaster.exe.',
      ],
      en: [
        'Added automatic local network detection (active adapter, subnet, gateway, DNS) in the web UI, generated scripts, and portable app.',
        'Added automatic configuration of all Windows permissions required for network printers (Private profile, Spooler/WSD/SSDP services, ports 9100/631/515/445/3702/5353, Point and Print policies, and RpcAuthnLevelPrivacyEnabled).',
        'Simplified the Portable Windows app section to show only the NetworkMaster.exe download button.',
      ],
    },
  },
  {
    version: '1.0.3',
    date: '2026-12-26',
    changes: {
      uk: [
        'Додано перемикач мови з прапорцями (Українська / English) біля перемикача тем.',
        'Виправлено завантаження Portable Windows-застосунку: тепер при відсутності опублікованого .exe автоматично завантажується готовий однофайловий NetworkMaster_Portable.ps1 із графічним вікном і кнопкою «Зібрати .EXE» всередині.',
      ],
      en: [
        'Added a language switcher with flags (Ukrainian / English) next to the theme toggle.',
        'Fixed the Portable Windows download flow: when no compiled .exe release is published yet, it automatically downloads a single-file NetworkMaster_Portable.ps1 with a native GUI and a built-in "Build .EXE" button.',
      ],
    },
  },
  {
    version: '1.0.2',
    date: '2026-12-26',
    changes: {
      uk: [
        'Додано виявлення мережевих принтерів у локальній підмережі (TCP 9100 / IPP 631 / LPR 515 + WSD) та імпорт знайдених пристроїв.',
        'Додано автоматичне підтягування драйверів принтерів із Windows Update (із резервним драйвером Microsoft IPP Class Driver).',
        'Темну тему перейменовано на «Dark».',
        'Прибрано всі видимі посилання на репозиторій; перевірка та завантаження оновлень збережено у фоновому режимі.',
      ],
      en: [
        'Added network printer discovery across the local subnet (TCP 9100 / IPP 631 / LPR 515 + WSD) and clipboard import.',
        'Added automatic printer driver fetching from Windows Update with Microsoft IPP Class Driver fallback.',
        'Renamed the dark theme toggle label to "Dark".',
        'Removed all visible repository links while keeping background update checking active.',
      ],
    },
  },
  {
    version: '1.0.1',
    date: '2026-12-26',
    changes: {
      uk: [
        'Програму перейменовано на Network Master та додано підпис "Developed by Artem Leonidovych".',
        'Додано систему версійності (+0.0.1 за кожну зміну) та вбудовану перевірку оновлень.',
        'Оновлено оформлення у темному стилі (за замовчуванням) із перемикачем світлої/темної теми.',
      ],
      en: [
        'Renamed the app to Network Master and added "Developed by Artem Leonidovych".',
        'Added versioning (+0.0.1 per change) and built-in update checking.',
        'Updated the UI to the dark theme by default with a light/dark toggle.',
      ],
    },
  },
  {
    version: '1.0.0',
    date: '2026-12-26',
    changes: {
      uk: [
        'Перший реліз: налаштування IPv4/DHCP, DNS, hosts, брандмауера та Wi-Fi.',
        'Менеджер мережевих принтерів (Raw TCP/IP, IPP, LPR, SMB) і перевірка сумісності підмереж.',
        'Генерація скриптів для Windows, Linux і macOS та сценарій відкату до DHCP.',
      ],
      en: [
        'Initial release: IPv4/DHCP, DNS, hosts, firewall, and Wi-Fi setup.',
        'Network printer manager (Raw TCP/IP, IPP, LPR, SMB) with subnet validation.',
        'Script generation for Windows, Linux, and macOS plus DHCP rollback.',
      ],
    },
  },
];

export function compareSemver(a: string, b: string): number {
  const clean = (v: string) =>
    v
      .trim()
      .replace(/^v/i, '')
      .split('-')[0]
      .split('.')
      .map((n) => parseInt(n, 10) || 0);
  const pa = clean(a);
  const pb = clean(b);
  const len = Math.max(pa.length, pb.length, 3);
  for (let i = 0; i < len; i++) {
    const na = pa[i] ?? 0;
    const nb = pb[i] ?? 0;
    if (na > nb) return 1;
    if (na < nb) return -1;
  }
  return 0;
}
