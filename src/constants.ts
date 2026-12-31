export const APP_NAME = 'Advanced Network Master';
export const APP_VERSION = '1.1.29';
export const EXE_DOWNLOAD_FILENAME = `${APP_NAME.replace(/\s+/g, '')} v${APP_VERSION}.exe`;
export const APP_AUTHOR = 'Developed by Artem Leonidovych';

// Внутрішня адреса API перевірки оновлень (не відображається в інтерфейсі)
const UPDATE_OWNER = 'ArtemLeonidovich';
const UPDATE_REPO = 'Network-Master';
export const UPDATE_CHECK_ENDPOINT = `https://api.github.com/repos/${UPDATE_OWNER}/${UPDATE_REPO}/releases/latest`;

export const APP_DESCRIPTION =
  `${APP_NAME} v${APP_VERSION} — швидке автоматичне налаштування локальної мережі та підключення мережевих принтерів. ${APP_AUTHOR}.`;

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
    version: '1.1.29',
    date: '2026-12-31',
    changes: {
      uk: [
        'Оновлено дизайн ярлика Android (Adaptive Icon + круглі mipmap-ресурси): логотип ANM з кільцями мережі та хвилями Wi-Fi точно відцентровано в безпечній зоні круглої маски, щоб усе зображення повністю вміщалось у кружечок без жодного обрізання на всіх оболонках (HyperOS, One UI, Pixel).',
        'Налаштовано відображення назви Android-додатку: у системних налаштуваннях, списку додатків і верхній шапці інтерфейсу відображається повна назва «Advanced Network Master» без обрізання, а на робочому столі телефону — лаконічний підпис «ANM», який ніколи не обрізається трикрапкою.',
      ],
      en: [
        'Redesigned the Android launcher icon (Adaptive Icon + round mipmap assets): centered the ANM emblem, network rings, and Wi-Fi arcs strictly inside the circular safe zone so the entire icon fits cleanly inside round launcher masks without clipping on any Android skin.',
        'Fixed Android app naming across launcher & UI: full "Advanced Network Master" name is now shown without truncation in the in-app header and Android system settings, while the home screen desktop shortcut uses a crisp "ANM" label that never clips with ellipsis.',
      ],
    },
  },
  {
    version: '1.1.28',
    date: '2026-12-31',
    changes: {
      uk: [
        'Додано вбудоване самооновлення Android-додатку (AppSelfUpdater.kt + PackageInstaller.Session + AppUpdateReceiver MY_PACKAGE_REPLACED): кнопка «Оновити додаток» у розділі «Ще» самостійно завантажує новий APK із прогрес-баром, перевіряє цілісність та підпис, перезаписує додаток поверх поточної версії зі збереженням усіх налаштувань і автоматично перезапускається. У GitHub Actions додано постійний кеш ключа підпису APK.',
        'У розділ Android VPN додано кнопку «Шифрування» з інтерактивною панеллю сучасних криптографічних моделей: 1-клік «Максимально зашифрувати трафік» (3-вузлове цибулеве шифрування Tor X25519 + AES-256-CTR + Ed25519 + ConnectionPadding + ізоляція ланцюжків), суворий TLS 1.3 AEAD (AES-256-GCM / ChaCha20-Poly1305), Anti-DPI фрагментація TLS ClientHello SNI, суворий Kill Switch без відкату на відкритий трафік, блокування витоків IPv6 (::/0) та Zero-Trust ізоляція публічного Wi-Fi.',
      ],
      en: [
        'Added native in-app Android self-update (AppSelfUpdater.kt + PackageInstaller.Session + MY_PACKAGE_REPLACED AppUpdateReceiver): tapping "Update App" downloads the latest release APK with live progress, validates integrity & signing certificate, updates in-place preserving all user settings, and automatically relaunches. Added persistent APK signing keystore caching in GitHub Actions.',
        'Added an "Encryption" button & modern cryptographic control sheet in Android VPN: one-tap Maximum Encryption (3-hop Tor onion X25519 + AES-256-CTR + Ed25519 + ConnectionPadding + stream isolation), strict TLS 1.3 AEAD (AES-256-GCM / ChaCha20-Poly1305), Anti-DPI TLS ClientHello SNI fragmentation, strict no-plaintext Kill Switch, IPv6 leak blocking (::/0), and Zero-Trust Wi-Fi LAN isolation.',
      ],
    },
  },
  {
    version: '1.1.27',
    date: '2026-12-31',
    changes: {
      uk: [
        'Виправлено перекриття верхньої шапки та інтерфейсу системною панеллю статусу телефону (годинник, сповіщення, VPN, Wi-Fi, батарея, виріз камери) і нижньою панеллю навігації на Android 15 / Xiaomi HyperOS / Samsung One UI: WebView обгорнуто в нативний FrameLayout-контейнер із реальними системними відступами (systemBars + displayCutout + IME) та безшовним фоном під світлу й темну тему.',
      ],
      en: [
        'Fixed the Android phone status bar (clock, notifications, VPN, Wi-Fi, battery, display cutout) and bottom navigation bar overlapping the app header on Android 15 / Xiaomi HyperOS / Samsung One UI by wrapping the WebView in a native FrameLayout root container that applies real systemBars + displayCutout + IME insets with seamless dark/light theme matching.',
      ],
    },
  },
  {
    version: '1.1.26',
    date: '2026-12-31',
    changes: {
      uk: [
        'Вирішено проблему блокування Telegram на робочому місці в Android APK: переведено AnmVpnService з DNS-only на повноцінний системний VPN-тунель усього трафіку 0.0.0.0/0 на базі нативного рушія tun2socks (gVisor) + вбудованого 3-вузлового шифрованого Tor (ReachableAddresses *:80,*:443 для обходу корпоративних фаєрволів) + локального моста LocalSocksBridge із шифрованим DNS-over-HTTPS / Tor DNS, автоматичним перемиканням (failover) та LAN split-tunnel для роутера й принтерів.',
        'Додано автоматичний підбір найкращих серверів (ServerAutoSelector.kt): багатопотокове (24 потоки) тестування живих SOCKS5, HTTPS-CONNECT та Telegram MTProto Fake-TLS серверів напряму з поточної мережі користувача з реальною перевіркою підключення до Telegram DC2 (149.154.167.51:443), ранжуванням за мінімальною затримкою та 1-кліковим підключенням (плюс миттєвий запуск MTProto через tg://proxy).',
        'Додано 4-етапний аудит захисту трафіку «Перевірити захист і Telegram»: реальна перевірка Telegram напряму vs через VPN-тунель, перевірка маскування публічної IP-адреси, шифрування DNS (DoH TLS 1.3) та live-лічильник тунельованих з’єднань Telegram DC і переданих КБ/МБ трафіку.',
      ],
      en: [
        'Fixed Telegram remaining blocked on restricted workplace Wi-Fi in Android APK: upgraded AnmVpnService from DNS-only to a real full-device 0.0.0.0/0 VPN tunnel powered by native gVisor tun2socks + embedded 3-hop Tor (ReachableAddresses *:80,*:443 for strict corporate firewalls) + LocalSocksBridge with encrypted DoH / Tor DNS, automatic server failover, and RFC1918 LAN split-tunneling.',
        'Added automatic best-server selection (ServerAutoSelector.kt): 24-thread live benchmarking of SOCKS5, HTTPS-CONNECT, and Telegram MTProto Fake-TLS servers from the user’s actual network against real Telegram DC2 (149.154.167.51:443), ranked by lowest latency with one-tap full-VPN connect and instant tg://proxy MTProto activation.',
        'Added a 4-point "Audit Protection & Telegram" verifier checking direct vs VPN Telegram DC reachability, real exit IP masking, encrypted DoH TLS 1.3 DNS, and live Telegram DC connection & byte telemetry.',
      ],
    },
  },
  {
    version: '1.1.25',
    date: '2026-12-31',
    changes: {
      uk: [
        'Повністю перероблено Android-додаток під сучасні смартфони: створено окремий Android-інтерфейс (AndroidAppShell + 5-вкладочна нижня навігація, компактна 52px шапка, Bottom Sheets, синхронізація системних панелей Android) та прибрано з APK увесь не-Android функціонал (скрипти Windows/Linux/macOS, перемикачі ПК-ОС, Windows SoftAP/Driver Manager, завантаження .exe, десктопний сайдбар).',
        'Виправлено й перевірено роботу VPN для Android: переписано нативний AnmVpnService.kt — віртуальний TUN DNS 10.214.0.1 без конфліктів маршрутизації, реальний RFC 768 UDP pseudo-header checksum (виправляє блокування пакетів ядром Android 12–15 на Samsung/Xiaomi), блокуючий режим setBlocking(true), шифрований DNS-over-HTTPS (DoH TLS 1.3 для Cloudflare, AdGuard Ad-Block, Quad9, Google) із резервним protect()-ed UDP/53, live-телеметрія пакетів/затримки/домену, кнопка живої перевірки тунелю «Перевірити роботу VPN» та пряме відкриття профілів VPNGate (.ovpn) у OpenVPN Connect через FileProvider.',
        'Додано автономні нативні Kotlin-модулі (NetworkBridge.kt) для тесту швидкості (Cloudflare Ping/Download/Upload), визначення публічного IP/ISP, списку серверів VPNGate та перевірки оновлень Android APK — додаток тепер працює повністю незалежно без зовнішнього сервера.',
      ],
      en: [
        'Redesigned the Android app specifically for modern smartphones: added a dedicated Android-only mobile shell (5-tab thumb-zone navigation, compact 52px top bar, Bottom Sheets, system bar theme sync) and removed all non-Android functionality from the APK (Windows/Linux/macOS switchers, PowerShell/BAT/SH scripts, Windows SoftAP/Driver Manager, .exe downloads, desktop sidebar).',
        'Fixed and verified Android VPN functionality: rebuilt native AnmVpnService.kt with virtual TUN DNS 10.214.0.1 (no route conflicts), real RFC 768 UDP pseudo-header checksums (fixing packet drops on Android 12–15 Samsung/Xiaomi kernels), setBlocking(true), encrypted DNS-over-HTTPS (DoH TLS 1.3 for Cloudflare, AdGuard Ad-Block, Quad9, Google) with protect()-ed UDP/53 fallback, live packet/latency/domain telemetry, a live "Verify VPN Tunnel" diagnostic, and direct VPNGate .ovpn launch into OpenVPN Connect via FileProvider.',
        'Added standalone native Kotlin engines in NetworkBridge.kt for Cloudflare speed tests, public IP/ISP lookup, VPNGate server browsing, and Android APK update checks so the APK runs 100% independently without a backend server.',
      ],
    },
  },
  {
    version: '1.1.24',
    date: '2026-12-31',
    changes: {
      uk: [
        'Виправлено помилку компіляції Android APK у GitHub Actions (конфлікт peer-залежностей npm ERESOLVE між vite та esbuild: додано --legacy-peer-deps), додано автоматичне прийняття ліцензій Android SDK та монохромну векторну іконку сповіщення для Android VpnService.',
      ],
      en: [
        'Fixed Android APK compilation failure in GitHub Actions (npm ERESOLVE peer dependency conflict between vite and esbuild resolved with --legacy-peer-deps), added automatic Android SDK license acceptance, and added a monochrome vector notification icon for Android VpnService.',
      ],
    },
  },
  {
    version: '1.1.23',
    date: '2026-12-31',
    changes: {
      uk: [
        'Створено повноцінну Android-адаптацію програми та нативний Gradle/Kotlin проєкт (/android) для компіляції підписаного APK (Android 8.0–15, API 26–35) із автоматичною збіркою та синхронізацією окремої гілки android-mobile через GitHub Actions.',
        'Реалізовано нативні Android-модулі: реальний багатопотоковий LAN-сканер (LanScanner.kt), зчитування живих параметрів Wi-Fi (SSID, IPv4, шлюз, DNS, сигнал dBm, швидкість), вбудований Android VpnService DNS Guard (AnmVpnService.kt) із лічильником пакетів, тест мережевих принтерів TCP/9100 та експорт файлів у Downloads через MediaStore.',
        'Адаптовано мобільний інтерфейс: додано нижню навігаційну панель під великий палець (MobileBottomNav + Material Bottom Sheet), нативну панель AndroidLivePanel, обробку апаратної кнопки «Назад» та завантаження Android APK у розділі «Про програму».',
      ],
      en: [
        'Added full Android mobile adaptation and a native Gradle/Kotlin project (/android) compiling a signed Android APK (Android 8.0–15, API 26–35) with automated GitHub Actions builds and dedicated android-mobile branch sync.',
        'Implemented native Android modules: multithreaded LAN scanner (LanScanner.kt), live Wi-Fi telemetry (SSID, IPv4, gateway, DNS, RSSI, link speed), non-blackholing Android VpnService DNS Guard (AnmVpnService.kt) with packet counters, RAW TCP/9100 printer tester, and MediaStore Downloads export.',
        'Adapted mobile UI with a thumb-zone bottom navigation bar and Material bottom sheet (MobileBottomNav), native AndroidLivePanel, hardware Back button integration, and direct Android APK downloads in About/Updates.',
      ],
    },
  },
  {
    version: '1.1.22',
    date: '2026-12-30',
    changes: {
      uk: [
        'Виправлено помилку компіляції Windows EXE у .NET Framework 4.0 / C# 5 (CS1984: виклик await RefreshWifiDriverInfoAsync() винесено за межі блоків finally у методах оновлення, встановлення та відкату драйвера Wi-Fi).',
      ],
      en: [
        'Fixed Windows EXE compilation failure under .NET Framework 4.0 / C# 5 (CS1984: moved await RefreshWifiDriverInfoAsync() out of finally clauses in Wi-Fi driver update, install, and rollback methods).',
      ],
    },
  },
  {
    version: '1.1.21',
    date: '2026-12-30',
    changes: {
      uk: [
        'Реалізовано 3-режимний автоматичний запуск точки доступу Wi-Fi (вирішує WiFiDeviceOff на адаптерах Intel Dual Band Wireless-N 7260 та Windows 11 25H2): Режим 1 — Windows Mobile Hotspot (2.4 ГГц + SharedAccess), Режим 2 — прямий WinRT WiFiDirectAdvertisementPublisher у режимі Legacy SoftAP (повністю обходить відмову служби icssvc), Режим 3 — класичний NDIS Hosted Network (netsh wlan hostednetwork). Основна мережа ПК і системний проксі лишаються 100% без змін.',
        'Додано менеджер драйвера Wi-Fi адаптера у розділі «Точка Wi-Fi»: кнопка «Оновити / оптимізувати драйвер Wi-Fi» автоматично створює повну резервну копію поточного драйвера й параметрів у %ProgramData%\\AdvancedNetworkMaster\\DriverBackup, шукає офіційні WHQL-оновлення у Windows Update, застосовує безпечний SoftAP NDIS-тюнінг (вимкнення сну Wi-Fi, MIMO SMPS, U-APSD) і для Intel 7260 пропонує пряме завантаження фінального офіційного WHQL-драйвера 18.33.17.1.',
        'Додано кнопки «Встановити .INF / .CAB» (автоматичне розпакування .cab та інсталяція через pnputil) і «Відкотити до оригінального драйвера» (системний відкат Windows DiRollbackDriver + відновлення збереженої резервної копії оригінального OEM-драйвера та параметрів адаптера).',
      ],
      en: [
        'Added a 3-engine automatic Wi-Fi Hotspot cascade (resolving WiFiDeviceOff on Intel Dual Band Wireless-N 7260 & Windows 11 25H2): Engine 1 — Windows Mobile Hotspot (2.4 GHz + SharedAccess), Engine 2 — direct WinRT WiFiDirectAdvertisementPublisher Legacy SoftAP (completely bypassing icssvc WiFiDeviceOff), Engine 3 — classic NDIS Hosted Network (netsh wlan hostednetwork), keeping the PC main network and system proxy 100% untouched.',
        'Added a Wi-Fi Adapter Driver Manager in the Wi-Fi Hotspot section: "Update & Optimize Wi-Fi Driver" creates an immutable backup of your original driver & adapter settings in %ProgramData%\\AdvancedNetworkMaster\\DriverBackup, searches Windows Update for WHQL-signed Wi-Fi drivers, applies safe SoftAP NDIS tuning (disables Wi-Fi power-save sleep, MIMO SMPS & U-APSD), and offers a direct link to the final official Intel 7260 WHQL driver 18.33.17.1.',
        'Added "Install .INF / .CAB Driver" (auto-extracts .cab packages and installs via pnputil) and "Rollback to Original Driver" (invokes native Windows DiRollbackDriver via newdev.dll and restores the backed-up original OEM driver & NDIS properties).',
      ],
    },
  },
  {
    version: '1.1.20',
    date: '2026-12-30',
    changes: {
      uk: [
        'Усунено миттєве вимкнення точки доступу Wi-Fi після старту (A1/A2/A3:DroppedToOff) на Windows 11 25H2: припинено ручний запуск служби SharedAccess перед icssvc (служба icssvc тепер сама коректно захоплює ексклюзивну сесію ICS), прибрано нестандартний ключ реєстру SharedAccess\\Enabled та передчасне блокування COM-інтерфейсу HNetCfg.HNetShare перед першою спробою.',
        'Виправлено хибне спрацьовування перевірки прихованих пристроїв Microsoft Wi-Fi Direct Virtual Adapter (стан Unknown без присутності Present=False є нормою в очікуванні, тому icssvc більше не перезапускається дарма при кожному запуску), додано авто-відновлення ScopeAddress до 192.168.137.1 після попередніх змін та авто-вибір діапазону Auto при роздачі Wi-Fi через Wi-Fi.',
        'Додано стабільний опитувач запуску (Wait-TetheringStable), 3-етапне прогресивне відновлення (включно з очищенням HostedNetworkSettings та резервним запуском без перевизначення параметрів AP і з альтернативним профілем) та зчитування точних помилок із журналу подій Windows (icssvc / SharedAccess / WLAN-AutoConfig) і підтримки SoftAP драйвера.',
      ],
      en: [
        'Fixed Windows 11 25H2 Mobile Hotspot immediately dropping to Off across all attempts (A1/A2/A3:DroppedToOff): stopped manually starting SharedAccess before icssvc so icssvc claims exclusive ICS ownership cleanly, removed the non-standard SharedAccess\\Enabled registry key, and eliminated premature HNetCfg.HNetShare COM locking before attempt 1.',
        'Fixed phantom non-present Microsoft Wi-Fi Direct Virtual Adapter PnP detection (Present=False with Status=Unknown is normal standby and no longer forces needless icssvc restarts on every run), added automatic ScopeAddress restoration to 192.168.137.1 if modified previously, and defaulted Wi-Fi-over-Wi-Fi sharing to Auto band to prevent single-radio channel conflicts.',
        'Added Wait-TetheringStable polling, 3-stage progressive recovery (including stale HostedNetworkSettings cleanup and zero-override native AP / alternate-profile fallback), and automatic Windows Event Log (icssvc / SharedAccess / WLAN-AutoConfig) plus Wi-Fi driver SoftAP capability diagnostics.',
      ],
    },
  },
  {
    version: '1.1.19',
    date: '2026-12-30',
    changes: {
      uk: [
        'Виправлено помилку «Wi-Fi Hotspot stopped unexpectedly (state: Off)» після успішного старту на Windows 11 25H2: прибрано виклик Set-DnsClientServerAddress на віртуальному адаптері Wi-Fi Direct Virtual Adapter (який спричиняв негайне скидання служби ICS/icssvc) та усунено конфлікт фонового WlanScan перед запуском SoftAP.',
        'Додано автоматичне очищення завислих прив’язок Internet Connection Sharing (HNetCfg.HNetShare) перед запуском точки Wi-Fi, прогрів усіх залежних служб (SharedAccess, BFE, MpsSvc, iphlpsvc, WlanSvc, RmSvc, WdiServiceHost) та зняття політики FBlockDefaultNetworkSharing.',
        'Додано перевірку стабільності точки доступу через живий стан усіх профілів WinRT (Get-LiveTetheringState) з автоматичним відновленням при скиданні, а сирий PowerShell throw замінено на чистий діалог із точною діагностикою та швидким переходом у параметри Мобільного хот-споту Windows.',
      ],
      en: [
        'Fixed "Wi-Fi Hotspot stopped unexpectedly (state: Off)" immediately after StartTetheringAsync on Windows 11 25H2: removed ICS-destabilizing Set-DnsClientServerAddress on the virtual Wi-Fi Direct adapter and eliminated the unsolicited WlanScan race condition before SoftAP startup.',
        'Added automatic stale Internet Connection Sharing binding cleanup (HNetCfg.HNetShare) when Hotspot is Off, full warm-up of dependent services (SharedAccess, BFE, MpsSvc, iphlpsvc, WlanSvc, RmSvc, WdiServiceHost), and clearing of FBlockDefaultNetworkSharing policy.',
        'Added post-start stability verification across fresh WinRT profiles (Get-LiveTetheringState) with automatic icssvc/SharedAccess recovery, and replaced raw PowerShell throw traces with a clean diagnostic dialog.',
      ],
    },
  },
  {
    version: '1.1.18',
    date: '2026-12-30',
    changes: {
      uk: [
        'Повне автоматичне налаштування всіх параметрів Windows 11 (включно з 25H2, збірка 26200) перед запуском точки доступу Wi-Fi: автоматичне ввімкнення прихованого адаптера Microsoft Wi-Fi Direct Virtual Adapter (через PnP і Get-NetAdapter -IncludeHidden), автоконфігурація реєстру SharedAccess/icssvc/політик та запуск служб WlanSvc, RmSvc, WdiServiceHost, SharedAccess, icssvc.',
        'Усунено помилку «WiFiDeviceOff: On (access:Allowed)» на Windows 11 25H2: вимикається режим сну D3 для Wi-Fi адаптера, примусово активується WlanSvc autoconfig та програмний радіомодуль кожного PHY через системний wlanapi.dll (WlanSetInterface + WlanScan), а при повторі автоматично перезапускається icssvc з перестворенням WinRT-менеджера та діапазоном Auto (і безпечним перезапуском незадіяного Wi-Fi адаптера без торкання Ethernet).',
        'Розширено діагностику «Тест Wi-Fi» (додано статус прихованого Wi-Fi Direct Virtual Adapter PnP та реєстру SharedAccess) і пряме відкриття параметрів Мобільного хот-споту Windows за апаратного блокування.',
      ],
      en: [
        'Full automatic Windows 11 (including 25H2 Build 26200) Mobile Hotspot provisioning before startup: auto-enables hidden Microsoft Wi-Fi Direct Virtual Adapter via PnP and Get-NetAdapter -IncludeHidden, configures SharedAccess/icssvc/policy registry flags, and starts WlanSvc, RmSvc, WdiServiceHost, SharedAccess, and icssvc in the proper sequence.',
        'Fixed "WiFiDeviceOff: On (access:Allowed)" on Windows 11 25H2: disables Wi-Fi NIC D3 power-save sleep, forces WlanSvc autoconfig ON and per-PHY software radio ON via native wlanapi.dll (WlanSetInterface + WlanScan), restarts icssvc with a fresh WinRT manager and Auto-band fallback on retry, and safely cycles an idle Wi-Fi NIC only when it does not carry the PC default route.',
        'Expanded "Test Wi-Fi" readiness diagnostics with hidden Wi-Fi Direct Virtual Adapter PnP status and SharedAccess registry state, plus a direct shortcut to Windows Mobile Hotspot Settings if hardware RF kill is active.',
      ],
    },
  },
  {
    version: '1.1.17',
    date: '2026-12-30',
    changes: {
      uk: [
        'Виправлено помилку запуску точки доступу Wi-Fi «WiFiDeviceOff»: додано автоматичне ввімкнення програмного Wi-Fi радіомодуля Windows через WinRT (Windows.Devices.Radios.Radio + запуск служби RmSvc) з очікуванням ініціалізації Wi-Fi Direct і 3-етапним повтором запуску SoftAP.',
        'Прибрано сирий технічний XML (#< CLIXML / Preparing modules for first use) з усіх повідомлень PowerShell у програмі — тепер помилки відображаються зрозумілою мовою, а при апаратному блокуванні Wi-Fi пропонується одним кліком відкрити налаштування Wi-Fi Windows.',
        'У кнопку «Тест Wi-Fi» додано відображення живого стану Wi-Fi радіомодуля та служби RmSvc.',
      ],
      en: [
        'Fixed the Windows Wi-Fi Hotspot "WiFiDeviceOff" startup error by automatically waking the Windows Wi-Fi software radio via WinRT (Windows.Devices.Radios.Radio + RmSvc service wake-up) with initialization polling and a 3-attempt SoftAP retry loop.',
        'Eliminated raw PowerShell CLIXML ("#< CLIXML / Preparing modules for first use") from error dialogs via $ProgressPreference = SilentlyContinue and a clean CLIXML parser, plus added a direct prompt to open Windows Wi-Fi Settings if hardware RF kill is active.',
        'Added live Wi-Fi Radio state and RmSvc status to the "Test Wi-Fi" readiness diagnostic.',
      ],
    },
  },
  {
    version: '1.1.16',
    date: '2026-12-30',
    changes: {
      uk: [
        'Виправлено 5 причин відмови точки доступу Wi-Fi на Windows: усунено конфлікт пріоритету Windows Firewall Block>Allow (правило ізоляції LAN більше не блокує власний шлюз 192.168.137.1, DHCP і DNS клієнтів), виправлено аварійне переривання скрипту на netsh portproxy, додано авто-розблокування служб WlanSvc / SharedAccess / icssvc, перебір усіх доступних WinRT-профілів з автоматичним відкатом діапазону частот на Auto та додано 1-клік тест готовності «Тест Wi-Fi».',
        'Перенесено головну кнопку «Увімкнути точку Wi-Fi / Вимкнути точку Wi-Fi» вгору на верхню панель дій у веб- та Windows-версіях для миттєвого доступу.',
        'Додано компактне вікно живого відстеження пакетів даних точки доступу Wi-Fi (TX/RX pkt/s, KB/s, загальний обсяг, втрати, активні TCP-потоки, 30-секундний живий графік та журнал пакетів із кнопками «Пауза» й «Очистити»).',
      ],
      en: [
        'Fixed 5 root causes behind Windows Wi-Fi Hotspot failures: resolved Windows Firewall Block>Allow precedence bug (LAN isolation now dynamically blocks only other PC LAN subnets and never blocks the Hotspot gateway 192.168.137.1, DHCP, or client DNS), prevented script aborts on netsh portproxy, added automatic WlanSvc / SharedAccess / icssvc service unblocking, multi-profile WinRT scanning with Auto band fallback, and added a 1-click "Test Wi-Fi" readiness diagnostic.',
        'Moved the primary "Start Wi-Fi Hotspot / Stop Wi-Fi Hotspot" button to the top action bar in both Web and Windows Desktop views for instant access.',
        'Added a compact Live Wi-Fi Hotspot Packet Monitor window showing real-time TX/RX pkt/s, KB/s, session totals, dropped packets, active flows, a 30-second bar sparkline, and a scrollable timestamped packet feed with Pause and Clear controls.',
      ],
    },
  },
  {
    version: '1.1.15',
    date: '2026-12-29',
    changes: {
      uk: [
        'Повністю переписано архітектуру точки доступу Wi-Fi за 3-етапним ізольованим принципом: (1) основна мережа ПК, шлюз, DNS, системний проксі та всі програми ПК (WhatsApp Desktop, браузери, ігри, локальні сервіси) залишаються 100% без змін; (2) окремий ізольований захищений і зашифрований канал Proxy/VPN (Tor / sing-box VLESS+Reality / Hysteria 2 / TUIC або Split-Tunnel Windows VPN) запускається виключно для клієнтів точки Wi-Fi без увімкнення системного проксі Windows; (3) роздача Wi-Fi Hotspot працює у власній ізольованій підмережі.',
        'Усунено причину порушення роботи програм ПК при ввімкненні захисту точки Wi-Fi: режим «Захист і шифрування каналу Wi-Fi» тепер застосовує правила DNS-захисту (UDP+TCP 53) та ізоляції клієнтів від LAN суворо на інтерфейсі точки доступу (-InterfaceAlias) і більше ніколи не змінює глобальний проксі, DNS або брандмауер самого ПК.',
        'Додано візуальну схему 3-етапного ізольованого маршруту в інтерфейсі та автоматичний запуск/зупинку ізольованого шифрованого каналу одним кліком при старті/зупинці точки доступу Wi-Fi.',
      ],
      en: [
        'Rewrote the Wi-Fi Hotspot architecture around a strict 3-stage isolated pipeline: (1) the PC’s main network, gateway, DNS, system proxy, and desktop apps (WhatsApp Desktop, browsers, games, LAN tools) remain 100% untouched; (2) a dedicated isolated encrypted Proxy/VPN channel (Tor / sing-box VLESS+Reality / Hysteria 2 / TUIC or Split-Tunnel Windows VPN) runs exclusively for Wi-Fi Hotspot clients with applySystemProxy = false; (3) Wi-Fi Hotspot broadcasts on its own isolated subnet.',
        'Eliminated PC app interference when enabling Hotspot security: "Channel Protection & Encryption" now scopes all DNS leak-guard (UDP+TCP 53) and client-to-LAN isolation firewall rules strictly to the Hotspot virtual interface (-InterfaceAlias) and never alters the PC’s global proxy, DNS, or firewall.',
        'Added a visual 3-stage isolated pipeline indicator in the UI and automatic one-click lifecycle management for the isolated encrypted tunnel when starting or stopping Wi-Fi Hotspot.',
      ],
    },
  },
  {
    version: '1.1.14',
    date: '2026-12-29',
    changes: {
      uk: [
        'Виправлено помилку компіляції Windows EXE (замінено помилкову змінну кольору фону у вікні зворотного відліку при виході) та виконано повний статичний аналіз усіх 262 методів програми.',
        'Посилено мережеву й системну безпеку Windows-версії: прибрано застарілий відкат на TLS 1.0 (суворо TLS 1.2 / TLS 1.3), переведено запуск довгих привілейованих PowerShell-скриптів у приватний каталог користувача без ризику переповнення командного рядка UAC, закрито ін\'єкцію команд у генераторі скриптів MikroTik/OpenWrt, додано фільтрацію приватних/службових IP при скануванні VPN-серверів, посилено перевірку URL та переведено генератор паролів Wi-Fi на 16-символьний криптостійкий CSPRNG без зміщення.',
        'Оптимізовано та захищено серверну частину від мережевого навантаження: додано обмеження частоти запитів і ліміт одночасних тестів швидкості, дедуплікацію паралельних запитів до зовнішніх API, сувору перевірку приватних IPv4/IPv6 діапазонів, перевірку хостів перенаправлення й обмеження розміру при завантаженні релізу та розширено очищення небезпечних директив у .ovpn профілях.',
      ],
      en: [
        'Fixed Windows EXE compilation error (corrected background theme color reference in the Exit Countdown dialog) and verified all 262 desktop methods with full static analysis.',
        'Hardened Windows desktop network and system security: removed legacy TLS 1.0 fallback (strict TLS 1.2 / TLS 1.3 only), moved long/elevated PowerShell execution to a private per-user script runner preventing ShellExecuteEx command-line overflow, sanitized MikroTik/OpenWrt script inputs against command injection, blocked private/reserved IPs during VPN server probing, tightened URL validation, and upgraded Wi-Fi passphrase generation to unbiased 16-character CSPRNG.',
        'Hardened and optimized backend server resilience: added bounded per-IP rate limiting and concurrent speed-test caps, single-flight deduplication for upstream fetches, strict IPv4/IPv6 private-range filtering, HTTPS host-allowlisted redirect validation with download size cap, and expanded .ovpn directive sanitization.',
      ],
    },
  },
  {
    version: '1.1.13',
    date: '2026-12-29',
    changes: {
      uk: [
        'Виправлено роботу та видимість точки доступу Wi-Fi у Windows: прибрано конфліктний класичний ICS (HNetCfg.HNetShare) та видалення IP на Wi-Fi Direct Virtual Adapter, які глушили трансляцію SSID; додано автоматичний запуск служби WlanSvc і Wi-Fi адаптера, перевірку підтримуваних діапазонів (IsBandSupported з безпечним діапазоном 2.4 ГГц за замовчуванням), коректну зупинку попередньої точки перед переналаштуванням, правильний ключ реєстру SharedAccess\\Parameters та фінальну перевірку статусу TetheringOperationalState = On.',
        'У налаштуваннях точки доступу Wi-Fi додано режим «Максимальний захист» (кнопка в один клік та перемикач, як у розділі VPN): автоматично активує шифрований VPN/Tor тунель, захист від витоку DNS (1.1.1.1 / 9.9.9.9), ізоляцію клієнтів від локальної мережі ПК, брандмауерний Kill Switch та надійний WPA2/WPA3 пароль із чистим відкатом правил при вимкненні.',
        'Перед закриттям програми додано вікно зі зворотним відліком (10 секунд), де можна одним кліком повернути всі мережеві, VPN, Proxy, Wi-Fi Hotspot та брандмауерні налаштування системи за замовчуванням перед виходом, закрити програму негайно або скасувати вихід.',
      ],
      en: [
        'Fixed Windows Wi-Fi Hotspot startup and SSID visibility: removed conflicting legacy ICS (HNetCfg.HNetShare) and Wi-Fi Direct Virtual Adapter IP removal that dropped the SoftAP beacon; added WlanSvc & Wi-Fi adapter wake-up, band capability checks (IsBandSupported with universal 2.4 GHz default), clean stop-before-reconfigure, correct SharedAccess\\Parameters registry path, and final TetheringOperationalState = On verification.',
        'Added a "Maximum Security" mode to Wi-Fi Hotspot settings (one-click button and toggle switch, matching the VPN section): enables encrypted VPN/Tor tunneling, DNS leak guard (1.1.1.1 / 9.9.9.9), client-to-LAN isolation, firewall Kill Switch, and strong WPA2/WPA3 passphrase with full rule cleanup on stop.',
        'Added a 10-second Exit Countdown dialog before closing the application with options to restore all Windows network, VPN, Proxy, Wi-Fi Hotspot, and firewall settings to defaults before exiting, close immediately, or cancel.',
      ],
    },
  },
  {
    version: '1.1.12',
    date: '2026-12-29',
    changes: {
      uk: [
        'У розділі «Налаштування» додано кнопку повного відновлення всіх мережевих, VPN та Proxy налаштувань Windows за замовчуванням: очищає системний WinINET та WinHTTP проксі (вирішує проблему, коли WhatsApp Desktop або Microsoft Store не бачать мережу), знімає правила Kill Switch/брандмауера ANM, відключає VPN/Hotspot/NAT/ICS, скидає адаптери на авто-DHCP/DNS та перезапускає стек Winsock/TCP-IP і служби Dnscache/NlaSvc.',
        'У розділі «Точка Wi-Fi» налаштування шлюзу для роздачі Wi-Fi тепер працює автоматично за замовчуванням — програма сама обирає вільну ізольовану підмережу (192.168.137.1/24 → 10.137.0.1/24 → 172.24.0.1/24) без конфліктів з основною мережею ПК.',
        'Усі поля ручного введення параметрів шлюзу (IP, маска, діапазон DHCP, DNS та параметри ізоляції) приховано у випадаюче меню, щоб не перевантажувати інтерфейс.',
      ],
      en: [
        'Added a one-click "Reset all Windows Network, VPN & Proxy settings to defaults" button in Settings: clears WinINET & WinHTTP proxies (fixing WhatsApp Desktop / Microsoft Store "no network" issues), removes ANM Kill Switch/Firewall rules, stops VPN/Hotspot/NAT/ICS, restores adapters to DHCP/auto-DNS, and resets Winsock, TCP/IP, Dnscache, and NlaSvc.',
        'Enabled automatic Wi-Fi Hotspot gateway configuration by default — automatically picks a conflict-free isolated subnet (192.168.137.1/24 → 10.137.0.1/24 → 172.24.0.1/24) while keeping the PC’s main LAN gateway untouched.',
        'Moved all manual Wi-Fi Hotspot gateway presets and inputs (Gateway IP, Subnet Mask, DHCP range, DNS, isolation toggles) into a collapsible dropdown panel.',
      ],
    },
  },
  {
    version: '1.1.11',
    date: '2026-12-29',
    changes: {
      uk: [
        'Додано новий розділ меню «Точка Wi-Fi» для створення точки доступу Wi-Fi, яка роздає інтернет уже через VPN (підтримуються активний Windows VPN-адаптер через ICS/NAT, окремий VPN-адаптер WireGuard/OpenVPN, локальний тунель Tor та sing-box VLESS + Reality / Hysteria 2 / TUIC v5).',
        'Реалізовано виділений ізольований шлюз і підмережу виключно для роздачі Wi-Fi (швидкі пресети 192.168.137.1/24, 10.137.0.1/24, 172.24.0.1/24, власні DHCP-діапазон та DNS 1.1.1.1 / 9.9.9.9) — основний LAN-адаптер і шлюз самого ПК залишаються повністю незмінними.',
        'Додано автоматичну перевірку перетину підмережі точки Wi-Fi з основною локальною мережею ПК, генератор надійних WPA2/WPA3-паролів, синхронізацію з активним VPN в один клік та готові скрипти запуску і відкату для Windows, Linux і macOS.',
        'У Windows-версії додано живий запуск/зупинку точки доступу через Windows Mobile Hotspot (WinRT), моніторинг кількості підключених Wi-Fi клієнтів і автоматичне вимкнення з відкатом правил NAT/проксі/ICS при закритті програми.',
      ],
      en: [
        'Added a new "Wi-Fi Hotspot" menu section to broadcast a Wi-Fi access point already routed through VPN (supporting active Windows VPN adapters via ICS/NAT, custom WireGuard/OpenVPN adapters, local Tor tunnel, and sing-box VLESS + Reality / Hysteria 2 / TUIC v5).',
        'Added a dedicated isolated gateway and subnet exclusively for Wi-Fi Hotspot clients (quick presets 192.168.137.1/24, 10.137.0.1/24, 172.24.0.1/24, custom DHCP pool and Hotspot DNS 1.1.1.1 / 9.9.9.9) while leaving the PC’s main LAN adapter and default gateway completely untouched.',
        'Added automatic subnet overlap detection against the PC’s primary LAN, a strong WPA2/WPA3 passphrase generator, one-click sync with the active VPN mode, and full Start/Stop rollback scripts for Windows, Linux, and macOS.',
        'Added native Windows Mobile Hotspot (WinRT) one-click Start/Stop, live connected client count monitoring, and automatic Hotspot stop & NAT/proxy/ICS rollback on application exit.',
      ],
    },
  },
  {
    version: '1.1.10',
    date: '2026-12-29',
    changes: {
      uk: [
        'Виправлено критичну помилку запуску VPN (Tor) та запуску окремих програм через тунель («Invalid escape sequence in quoted string / Reading config failed»): тепер усі Windows-шляхи у torrc (DataDirectory, GeoIPFile, GeoIPv6File) коректно екрануються (\\\\) з очищенням застарілого lock-файлу.',
        'Виправлено повторне підключення Tor на найшвидший авто-вузол: скасування попереднього процесу більше не перериває другу спробу підключення, а діагностика раннього завершення процесу виводиться повністю.',
        'Оновлено підтримку VLESS + Reality, Hysteria 2 і TUIC v5 до актуальної схеми sing-box 1.14 (типізовані HTTPS DoH-сервери DNS, правило { "action": "sniff" }, видалення застарілих параметрів), додано завантаження sing-box без лімітів GitHub API, резервне розпакування через Expand-Archive та зрозумілі сповіщення при помилці.',
        'Прибрано неробочі шаблонні режими WireGuard та OpenVPN зі списку протоколів (залишено лише 5 реально працюючих сценаріїв: Tor, VLESS + Reality, Hysteria 2, TUIC v5 та Windows VPN із живими перевіреними серверами VPNGate SSTP/L2TP).',
      ],
      en: [
        'Fixed the fatal Tor VPN and per-app tunnel startup error ("Invalid escape sequence in quoted string / Reading config failed"): all Windows paths in torrc (DataDirectory, GeoIPFile, GeoIPv6File) are now properly backslash-escaped (\\\\) with stale lock cleanup.',
        'Fixed Tor automatic retry onto the fastest Auto exit node so stopping the first process no longer cancels the retry cancellation token, and ensured early-exit diagnostics flush completely.',
        'Upgraded VLESS + Reality, Hysteria 2, and TUIC v5 configs to the sing-box 1.14 schema (typed HTTPS DoH DNS servers, { "action": "sniff" } route rule, removed deprecated fields), added rate-limit-free sing-box release resolution, PowerShell Expand-Archive fallback, and clear error dialogs.',
        'Removed non-working template-only WireGuard and OpenVPN modes from the protocol list, leaving only the 5 verified working scenarios (Tor, VLESS + Reality, Hysteria 2, TUIC v5, and Windows VPN with live TCP-verified VPNGate SSTP/L2TP servers).',
      ],
    },
  },
  {
    version: '1.1.9',
    date: '2026-12-29',
    changes: {
      uk: [
        'Додано живу TCP-перевірку публічних VPN-серверів (VPNGate): усі неробочі або заблоковані сервери автоматично виключаються зі списку, відображається реальний TCP-пінг та статус SSTP/OpenVPN, а у Windows-версії додано автоматичний перебір живих серверів (SSTP TCP/443 + L2TP), надійний HTTP HEAD-пошук Tor Expert Bundle та автоповтор підключення Tor через найшвидший авто-вузол.',
        'Виправлено відображення кнопки «+ Додати програму» на вкладці «Програми через VPN» у Windows-версії (усунено обрізання елементів на правому краї контейнера), тепер можна будь-коли обрати програму зі списку встановлених або додати .exe вручну.',
        'Усі галочки в інтерфейсі веб- та Windows-версії замінено на сучасні перемикачі (Toggle Switches), включно з таблицею програм через VPN.',
        'Додано новий розділ «Налаштування» з перемикачами запуску при старті Windows, створення ярлика на робочому столі та додавання пункту «Додати програму для запуску через VPN» у контекстне меню файлових менеджерів (.exe і .lnk) із нативною обробкою аргументу --add-vpn-app.',
        'Оновлено інтерфейс відповідно до сучасних стандартів десктопних застосунків (індикатор активного розділу, збалансовані картки та перемикачі) без зміни фірмової кольорової схеми.',
      ],
      en: [
        'Added live TCP reachability probing for public VPNGate servers: unresponsive or dead servers are automatically removed, real TCP ping and SSTP/OpenVPN status are displayed, and Windows desktop now tries verified live servers with SSTP TCP/443 + L2TP fallback, HEAD-verified Tor Expert Bundle downloads, and automatic Tor exit-node retry.',
        'Fixed the missing "+ Add app" button in the Windows "Apps via VPN" tab (resolved panel layout clipping) so installed system apps and manual .exe files can always be added.',
        'Replaced every checkbox across both web and Windows desktop interfaces with modern toggle switches, including inside the Apps via VPN grid.',
        'Added a new "Settings" section with toggle switches for launch on Windows startup, Desktop shortcut creation, and adding "Add app to launch via VPN" to the file-manager context menu (.exe and .lnk) with native --add-vpn-app CLI handling.',
        'Modernized desktop and web UI polish (active sidebar accent bars, refined spacing and switch controls) while keeping the exact Steam Dark/Light color palette.',
      ],
    },
  },
  {
    version: '1.1.8',
    date: '2026-12-29',
    changes: {
      uk: [
        'Виправлено роботу кнопки VPN: при вимкненому VPN кнопка завжди має назву «Ввімкнути VPN», при підключеному — «Вимкнути VPN», і більше не змінюється на «Запустити Tor» після ввімкнення прапорця «Позначити VPN/Tor активним на схемі».',
        'Усунуто збої запуску Tor та «Максимального захисту» (20/100): виправлено блокування потоків виводу процесу, сумісність із кириличними іменами користувачів Windows, автоматичний підбір вільних локальних портів, м’який вибір вихідної країни (StrictNodes 0) та надійну перевірку вихідного IP і статусу Tor у тесті безпеки.',
        'Приведено вкладку «Програми через VPN» у Windows-версії до повної відповідності веб-версії: додано налаштування портів HTTP/SOCKS5, попередній перегляд і експорт скриптів (Усі позначені .ps1 / Обрана програма .ps1 / sing-box .json) із кнопками копіювання та завантаження.',
        'Проведено повне тестування функціоналу та аудит безпеки: додано захисні HTTP-заголовки, очищення сторонніх .ovpn-конфігів від небезпечних директив виконання команд, захист серверних запитів від приватних адрес, а також безпечний запуск PowerShell/скриптів без ризику ін’єкції параметрів.',
      ],
      en: [
        'Fixed the main VPN button behavior: always labeled "Turn on VPN" when disconnected and "Turn off VPN" when connected, and decoupled from the "Mark VPN/Tor active on diagrams" checkbox so it never morphs into "Start Tor".',
        'Fixed Tor and "Max Security" startup failures (previously scoring 20/100): resolved process stdout/stderr pipe deadlocks, non-ASCII Windows user path issues, automatic free local port selection, non-blocking exit node selection (StrictNodes 0), and reliable Tor/VPN exit IP verification in the Security Test.',
        'Aligned the Windows desktop "Apps via VPN" tab 1-to-1 with the web version: added HTTP/SOCKS5 port fields and live script preview/export tabs (All checked .ps1 / Selected app .ps1 / sing-box .json) with Copy and Download actions.',
        'Completed full functional and security testing: added protective HTTP response headers, stripped unsafe command-execution directives from third-party .ovpn files, blocked private/internal IP lookups on the server, and hardened PowerShell and generated script escaping.',
      ],
    },
  },
  {
    version: '1.1.7',
    date: '2026-12-29',
    changes: {
      uk: [
        'На вкладці «Програми через VPN» прибрано панель швидкого додавання популярних програм та форму з головного екрана.',
        'Залишено кнопку «Додати програму», яка відкриває окреме вікно з двома вкладками: вибір уже встановлених програм (у Windows-версії сканує реєстр App Paths, Uninstall та типові папки) із пошуком і множинним вибором, а також ручне додавання програми.',
        'Додано позначки вибору програм у списку, кнопку «Запустити програми через VPN» (запускає одразу всі позначені програми через тунель або формує єдиний скрипт у веб-версії) і кнопку «Зберегти налаштування».',
      ],
      en: [
        'Removed the quick-add popular apps bar and inline form from the "Apps via VPN" tab.',
        'Kept a single "Add app" button opening a modal dialog with two tabs: selecting installed programs (scans Windows Registry App Paths, Uninstall entries, and common paths on desktop) with search and multi-select, plus manual app entry.',
        'Added per-app checkboxes, a "Launch apps via VPN" button (launches all checked apps through the local tunnel on desktop or downloads a combined script on web), and an explicit "Save settings" button.',
      ],
    },
  },
  {
    version: '1.1.6',
    date: '2026-12-29',
    changes: {
      uk: [
        'У розділі «VPN» додано окрему закладку «Програми через VPN» (Split Tunneling): дозволяє запускати обрані програми (Chrome, Edge, Firefox, Brave, Opera, Telegram, Discord, VS Code або будь-який власний .exe) через локальний шифрований тунель (Tor або sing-box), залишаючи системний проксі та весь інший трафік Windows без змін.',
        'Для браузерів автоматично створюється ізольований профіль із захистом від витоку DNS (включно з remote DNS і вимкненням WebRTC у Firefox), підтримується автопошук встановлених програм, збереження списку та експорт .bat/.ps1/.sh лаунчерів і правил sing-box process_name.',
      ],
      en: [
        'Added a dedicated "Apps via VPN" (Split Tunneling) tab in the VPN section: launch individual apps (Chrome, Edge, Firefox, Brave, Opera, Telegram, Discord, VS Code, or any custom .exe) through the local encrypted tunnel (Tor or sing-box) while keeping your system proxy and all other traffic unchanged.',
        'Browsers automatically use isolated profiles with DNS leak protection (including remote DNS and WebRTC disabling in Firefox), alongside installed-app detection, persistent app lists, .bat/.ps1/.sh launcher exports, and sing-box process_name split-tunnel rules.',
      ],
    },
  },
  {
    version: '1.1.5',
    date: '2026-12-29',
    changes: {
      uk: [
        'Додано кнопку «Макс. захист» / «Максимальний захист» (у Windows і веб-версії): одним натисканням вмикає захист від витоку DNS (DoH Cloudflare 1.1.1.1 + Quad9 9.9.9.9), Kill Switch, автоматичний відкат профілю та проксі при виході, приховування IP/імені пристрою і найнадійніший доступний протокол шифрування (VLESS + Reality / Hysteria 2 / TUIC v5 при наявності URI або багатошаровий Tor AES-256-CTR + Curve25519/ntor).',
        'Посилено конфігурації шифрування: TLS 1.3 (min_version: 1.3), ChaCha20-Poly1305 / AES-256-GCM, SHA-512, вимкнення IPv6-витоків і SafeLogging у Tor, подвійний DoH-DNS. Звіт «Тест безпеки» у Windows-версії повністю локалізовано українською мовою та додано швидкий перехід до ввімкнення максимального захисту.',
        'Об’єднано кнопки «Підключити VPN» та «Відключити VPN» в одну перемикальну кнопку (зелена — підключити, червона — відключити/зупинити).',
      ],
      en: [
        'Added a one-click "Max Security" button (Windows & web): enables DNS leak protection (DoH Cloudflare 1.1.1.1 + Quad9 9.9.9.9), Kill Switch, auto-rollback on exit, Hide IP/hostname, and the strongest available encrypted protocol (VLESS + Reality / Hysteria 2 / TUIC v5 when a URI is provided, or multi-hop Tor AES-256-CTR + Curve25519/ntor).',
        'Hardened generated encryption configs: TLS 1.3 (min_version: 1.3), ChaCha20-Poly1305 / AES-256-GCM, SHA-512, Tor IPv6 leak prevention & SafeLogging, and dual DoH resolvers. Fully localized the Windows Security Test report with a prompt to enable Max Security when the score is below 85.',
        'Merged "Connect VPN" and "Disconnect VPN" into a single toggle button (green to connect, red to disconnect/stop).',
      ],
    },
  },
  {
    version: '1.1.4',
    date: '2026-12-29',
    changes: {
      uk: [
        'У розділі «Тест швидкості» додано визначення та відображення назви інтернет-провайдера (ISP) поряд із публічною IP-адресою та в історії вимірювань (підтримує приховування при увімкненому маскуванні IP).',
        'У розділі «VPN» додано автоматичне створення профілю Windows VPN (L2TP/IPsec) без потреби ручного налаштування в Параметрах Windows, а також автоматичне відключення та видалення створеного профілю (відкат до стандартних налаштувань) при відключенні або закритті програми.',
        'Додано пошук реальних робочих публічних VPN-серверів із каталогу VPNGate (University of Tsukuba) із пінгом, швидкістю, кількістю сесій, вибором сервера та завантаженням конфігурацій OpenVPN (.ovpn).',
      ],
      en: [
        'Added ISP (internet service provider) detection and display in Speed Test alongside the public IP address and inside the measurement history (masked when Hide IP is enabled).',
        'Added automatic Windows VPN profile creation (L2TP/IPsec) in the VPN section without manual setup in Windows Settings, plus automatic disconnect and profile removal (rollback to defaults) on disconnect or app exit.',
        'Added live public VPN server discovery from the VPNGate directory (University of Tsukuba) with ping, speed, session count, server selection, and OpenVPN (.ovpn) config download.',
      ],
    },
  },
  {
    version: '1.1.3',
    date: '2026-12-29',
    changes: {
      uk: [
        'Додано протоколи маскування трафіку (anti-DPI) у розділ «VPN»: VLESS + Reality (XTLS-Vision, uTLS), Hysteria 2 (QUIC/HTTP3 + обфускація Salamander) і TUIC v5 (QUIC/BBR). Підтримується швидкий імпорт посилань vless://, hysteria2://, hy2:// та tuic://, експорт конфігів sing-box JSON / Xray JSON / Hysteria YAML, а у Windows-застосунку — нативний запуск через sing-box (127.0.0.1:10808) із автоматичним відновленням проксі при закритті.',
        'Додано реальний тест безпеки та анонімності з’єднання: у веб-версії (/api/vpn/audit + перевірка витоку WebRTC через STUN + HTTPS/TLS + заголовки проксі + сигнали приватності + звірка часового поясу + стійкість протоколу), а у Windows-версії — прямий IP проти IP через тунель, перевірка локального порту, check.torproject.org, системний проксі Windows, DNS-захист і приховування IP.',
      ],
      en: [
        'Added anti-DPI traffic obfuscation protocols to the VPN section: VLESS + Reality (XTLS-Vision, uTLS), Hysteria 2 (QUIC/HTTP3 + Salamander obfuscation), and TUIC v5 (QUIC/BBR). Includes URI auto-parsing (vless://, hysteria2://, hy2://, tuic://), sing-box JSON / Xray JSON / Hysteria YAML exports, and native Windows sing-box execution (127.0.0.1:10808) with automatic proxy restore on close.',
        'Added a live connection security and anonymity test: in the web app (/api/vpn/audit, real WebRTC STUN leak probe, HTTPS/TLS, proxy headers, privacy signals, timezone correlation, and protocol strength), and on Windows desktop (direct vs tunnel IP, local proxy port check, check.torproject.org verification, Windows proxy registry, DNS guard, and IP masking).',
      ],
    },
  },
  {
    version: '1.1.2',
    date: '2026-12-29',
    changes: {
      uk: [
        'Додано повноцінний режим «Tor (безкоштовно, без акаунта)» у розділі «VPN» із вибором країни виходу (NL, DE, PL, CH, SE, GB, FR, CZ, US, CA, JP, UA або Auto). У Windows-версії Tor автоматично завантажується з офіційного сервера Tor Project (Expert Bundle), запускається у фоні, перемикає системний проксі 127.0.0.1:9080 (SOCKS5 :9050), перевіряє реальний вихідний IP через тунель, підтримує кнопку «Новий IP» і гарантовано відновлює початковий проксі при відключенні або закритті програми.',
        'Виправлено помилку Set-VpnConnection / rasdial на неіснуючих профілях на зразок «VPN-Netherlands-Amsterdam»: додано перевірку наявності профілю через Get-VpnConnection перед підключенням та в усіх згенерованих скриптах, а також зрозумілу підказку про перехід на Tor без власного VPN-сервера.',
      ],
      en: [
        'Added a full "Tor (free, no account)" mode in the VPN section with exit country selection (NL, DE, PL, CH, SE, GB, FR, CZ, US, CA, JP, UA, or Auto). On Windows desktop it downloads the official Tor Expert Bundle, launches Tor in the background, switches the system proxy to 127.0.0.1:9080 (SOCKS5 :9050), verifies the real exit IP through the tunnel, supports "New Tor IP", and automatically restores original proxy settings on disconnect or exit.',
        'Fixed Set-VpnConnection / rasdial errors on placeholder profile names like "VPN-Netherlands-Amsterdam" by checking Get-VpnConnection before connecting and inside generated scripts, with clear guidance to use Tor mode if no VPN server exists.',
      ],
    },
  },
  {
    version: '1.1.1',
    date: '2026-12-29',
    changes: {
      uk: [
        'Виправлено помилки компіляції C# (CS0103) у windows/NetworkMaster.cs під час малювання індикатора «VPN ON» на схемі мережі: замінено неоголошені UiDraw.RoundedRect та cachedMetaFont на CardPanel.RoundedRect, cachedBadgeFont і кешований cachedCenterFmt.',
      ],
      en: [
        'Fixed C# compiler errors (CS0103) in windows/NetworkMaster.cs when drawing the "VPN ON" badge on the network diagram by replacing undeclared UiDraw.RoundedRect and cachedMetaFont with CardPanel.RoundedRect, cachedBadgeFont, and cachedCenterFmt.',
      ],
    },
  },
  {
    version: '1.1.0',
    date: '2026-12-29',
    changes: {
      uk: [
        'Програму перейменовано на «Advanced Network Master».',
        'Версію додатку оновлено до 1.1.0 (надалі кожна зміна підвищує версію на +0.0.1).',
        'Оновлено фірмовий логотип, favicon браузера, іконку вікна та багаторозмірну іконку Windows (.ico) з нового файлу Logo_02.png.',
      ],
      en: [
        'Renamed the application to "Advanced Network Master".',
        'Updated the app version to 1.1.0 (all subsequent changes increment by +0.0.1).',
        'Replaced the brand logo, browser favicon, desktop window icon, and multi-resolution Windows icon (.ico) from Logo_02.png.',
      ],
    },
  },
  {
    version: '1.0.24',
    date: '2026-12-29',
    changes: {
      uk: [
        'Додано окремий пункт меню «VPN» із вибором локацій, перенаправленням усього трафіку (повний тунель / SplitTunneling = false), нативним підключенням/відключенням у Windows-версії, генерацією команд і конфігурацій для Windows/Linux/macOS (OS VPN, WireGuard, OpenVPN) та перевіркою зовнішнього IP.',
        'Додано окремий пункт меню «Тест швидкості» з графічним спідометром, живим графіком швидкості (Download / Upload), вимірюванням Ping і Jitter, показом вашого IP (із підтримкою маскування) та історією тестів.',
        'Синхронізовано приховування IP та імені пристрою (анонімний мінімальний ICMP-пакет у Windows-версії) і кнопку VPN між розділом «VPN», діаграмами мережі та панеллю Ping на вкладці «Топологія і підмережа».',
      ],
      en: [
        'Added a dedicated "VPN" menu section with location selection, full-tunnel traffic routing (SplitTunneling = false), native Windows connect/disconnect support, OS VPN / WireGuard / OpenVPN command and config generation, and live external IP checking.',
        'Added a dedicated "Speed Test" menu section with a graphical speedometer gauge, live Download/Upload throughput chart, real Ping and Jitter measurement, public IP display (with mask toggle), and saved test history.',
        'Synced Hide IP & Hostname (including minimal anonymous ICMP payloads on Windows desktop) and VPN status across the VPN section, network diagrams, and the Topology & Subnet Ping toolbar.',
      ],
    },
  },
  {
    version: '1.0.23',
    date: '2026-12-28',
    changes: {
      uk: [
        'Додано функцію приховування IP-адреси та імені локального пристрою під час пінгування мережі (маскування у схемах, таблиці, статусах Ping та виключення власного IP із масового/Live пінгу; у Windows-версії також використовується мінімальний анонімний ICMP-пакет без передачі імені хоста).',
        'Додано кнопку перенаправлення трафіку через VPN: у Windows-версії — реальне виявлення системних VPN-профілів, підключення/відключення через rasdial, увімкнення режиму повного тунелю (SplitTunneling = false), перевірка зовнішнього IP та швидкий перехід у налаштування VPN Windows.',
        'У веб-версії додано панель керування VPN-режимом із перевіркою поточного зовнішнього IP (/api/my-ip) та готовими командами для повного тунелювання трафіку через VPN на Windows, Linux і macOS.',
      ],
      en: [
        'Added local IP and hostname hiding during network pinging (masks workstation details across diagrams, tables, and Ping status, excludes self-IP from bulk/live ping, and sends minimal anonymous ICMP payloads without hostname disclosure on desktop).',
        'Added a VPN traffic redirection button: on Windows desktop it detects native VPN profiles, connects/disconnects via rasdial, toggles full-tunnel routing (SplitTunneling = false), verifies external exit IP, and opens Windows VPN settings.',
        'In the web app, added a VPN traffic modal with live external exit-IP checking (/api/my-ip) and ready-to-copy full-tunnel VPN routing commands for Windows, Linux, and macOS.',
      ],
    },
  },
  {
    version: '1.0.22',
    date: '2026-12-28',
    changes: {
      uk: [
        'В обох вікнах схеми пристроїв додано можливість перейменовувати пристрої (подвійний клік, кнопка редагування або контекстне меню) та зірочку ★ для додавання у вибрані.',
        'У верхньому описі схеми, таблиці топології та сортуванні додано відображення вибраних пристроїв (★) і опцію сортування «Вибрані спочатку».',
        'Додано автоматичне збереження всіх налаштувань програми при закритті (вкладки, тема, мова, масштаб і сортування схем, параметри мережі, принтери, розділювачі, перейменовані та вибрані пристрої, розмір і позиція вікна у Windows-версії) із повним відновленням при повторному запуску.',
      ],
      en: [
        'Added device renaming (double-click, edit button, or right-click menu) and a ★ favorite star toggle on every device card in both diagram windows.',
        'Added favorite ★ markers in the diagram legend and topology table plus a "Favorites first" sort option.',
        'Added automatic saving of all app settings on close (active tabs, theme, language, diagram zoom & sort, network fields, printers, splitter heights, custom device names & favorites, plus window bounds on desktop) and restoring them on next launch.',
      ],
    },
  },
  {
    version: '1.0.21',
    date: '2026-12-28',
    changes: {
      uk: [
        'У вкладці «Топологія і підмережа» додано кнопки постійного динамічного Ping для окремого IP («Live IP» / «Стоп») та для всіх пристроїв одразу («Live усі» / «Стоп»).',
        'У таблиці пристроїв додано відображення затримки (RTT) у реальному часі з міні-графіком останніх відгуків (у веб-версії), лічильником успішних пакетів (ok/всього) та індикацією активного Live Ping без мерехтіння.',
        'У Windows-версії додано контекстне меню правою кнопкою миші на таблиці топології (Live Ping / Ping зараз / Копіювати IP) та дворядкову панель Ping без перекриття елементів.',
      ],
      en: [
        'Added continuous dynamic Ping toggle buttons for individual IPs (Live IP / Stop) and for all devices (Live all / Stop) on the Topology & Subnet tab.',
        'Enhanced the device table with real-time RTT updates, mini latency sparkline bars (web), live ok/sent counters, and flicker-free live status indicators.',
        'Added a right-click context menu on the desktop topology table (Live Ping / Ping now / Copy IP) and reorganized the Ping toolbar onto two clean rows.',
      ],
    },
  },
  {
    version: '1.0.20',
    date: '2026-12-28',
    changes: {
      uk: [
        'Виправлено перекриття верхньої панелі вкладок у розділі «Мережа» («Параметри мережі» / «Топологія і підмережа»): переведено вміст вкладок в окремі ізольовані контейнери із гарантованим порядком розміщення.',
        'Додано вертикальну зміну розміру внутрішніх вікон і блоків (розділювачі ↕ між картою пристроїв, параметрами, таблицями пристроїв/папок, логами, скриптами та історією змін).',
        'Усунуто потенційні накладання елементів інтерфейсу на різних розмірах вікна та масштабі DPI (статус пінгу vs сортування, заголовок карти, підказки масштабу, чекбокси параметрів, заголовок/хлібні крихти та шлях SMB).',
      ],
      en: [
        'Fixed the overlapping tab bar in the Network section (Network Settings / Topology & Subnet) by isolating tab pages inside dedicated containers with guaranteed dock ordering.',
        'Added vertical resizing for internal panels and views (draggable ↕ splitters for device maps, device/share tables, RTT table, logs, scripts, and changelog).',
        'Eliminated potential UI overlaps across window sizes and DPI scales (ping status vs sort box, map title, zoom hints, option checkboxes, page subtitle/breadcrumb, and SMB path field).',
      ],
    },
  },
  {
    version: '1.0.19',
    date: '2026-12-28',
    changes: {
      uk: [
        'Прибрано швидкі шаблони мережі («Офісна статика», «Дім (DHCP)», «Корпоративна 10.x», «Малий офіс»).',
        'Фон під бігунком зміни масштабу приведено до єдиного стилю з рештою інтерфейсу програми.',
        'Розділ «Оновлення та EXE» перейменовано на «Про програму»: прибрано блок Portable Windows (no install), додано короткий опис функціоналу та перенесено туди розділ «Інструкція».',
        'Додано можливість перейменування збережених профілів.',
        'Додано кнопку розгортання / збільшення вікна для обох схем розташування пристроїв (та вертикальне розтягування у веб-версії).',
        'Додано спливаючі підказки з коротким описом дії при наведенні на кнопки та пункти меню.',
      ],
      en: [
        'Removed the 4 quick network preset template cards (Office Static, Home DHCP, Corporate 10.x, Small Office).',
        'Unified the zoom slider background with the rest of the application theme.',
        'Renamed "Updates & EXE" to "About": removed the Portable Windows (no install) block, added a short functional overview, and moved the Guide inside.',
        'Added renaming support for saved profiles.',
        'Added expand/enlarge window controls for both device layout diagrams (plus vertical resize in the web app).',
        'Added concise hover tooltips describing actions on buttons and menu items.',
      ],
    },
  },
  {
    version: '1.0.18',
    date: '2026-12-28',
    changes: {
      uk: [
        'Для обох схем розташування пристроїв додано бігунок масштабу (як у Excel), масштабування через Ctrl+коліщатко та пересування схеми захопленням із затиснутим Space (як у Photoshop).',
        'Додано виявлення та відображення підключених мобільних телефонів (Phone) із назвами пристроїв.',
        'Додано сортування пристроїв за відстанню від роутера та за типом (PC, Printer, Phone).',
        'На схемах додано обводку вибраного кліком пристрою та верхній блок опису PC, Printer і Phone із назвами пристроїв.',
        'Оновлено контекстне меню відповідно до типу пристрою: прибрано «Додати як принтер» для не-принтерів і неактуальні пункти для кожного типу.',
        'Покращено перевірку та завантаження оновлень із репозиторію: додано кешований серверний проксі /api/check-update, коректну обробку помилок HTTP та індикатор прогресу для всіх кнопок завантаження.',
      ],
      en: [
        'Added an Excel-style zoom slider, Ctrl+Scroll zooming, and Photoshop-style Space+Drag panning on both device layout diagrams.',
        'Added detection and display of connected mobile phones (Phone) with device names.',
        'Added sorting by distance from the router and by device type (PC, Printer, Phone).',
        'Added a selection highlight outline on click and a top PC/Printer/Phone summary legend with device names on both diagrams.',
        'Made the right-click context menu strictly type-aware: removed "Add as printer" for non-printers and hid irrelevant actions per device type.',
        'Improved repository update checking and downloads: added a cached /api/check-update proxy, accurate HTTP error reporting, and progress bars for all download triggers.',
      ],
    },
  },
  {
    version: '1.0.17',
    date: '2026-12-28',
    changes: {
      uk: [
        'Об’єднано пункти меню «Мережа» і «Топологія і підмережа» в один розділ із вкладками («Параметри мережі» та «Топологія і підмережа»).',
        'Додано наближення та віддалення (Zoom In / Zoom Out, скидання 1:1 та Ctrl+коліщатко) для схем розташування пристроїв у веб- та десктопній версіях.',
        'Додано компактні індикатори прогресу (progress bar) під кнопками сканування мереж, пристроїв і масового пінгу.',
        'Додано індикатор прогресу завантаження під час скачування EXE та оновлення програми.',
      ],
      en: [
        'Merged the Network and Topology & Subnet menu items into a single section with tabs (Network Settings and Topology & Subnet).',
        'Added Zoom In / Zoom Out controls (plus 1:1 reset and Ctrl+Wheel) for device layout diagrams in both web and desktop versions.',
        'Added compact progress bars right beneath the network/device scan and bulk ping buttons.',
        'Added download progress bars when downloading the EXE or updating the program.',
      ],
    },
  },
  {
    version: '1.0.16',
    date: '2026-12-28',
    changes: {
      uk: [
        'У розділі «Топологія і підмережа» (веб-версія та десктопний NetworkMaster.exe) додано відображення приблизної відстані підключених пристроїв від роутера (≈) та можливість перевірки Ping для окремого або всіх пристроїв одразу.',
      ],
      en: [
        'Added approximate distance from the router (≈) for connected devices and single/bulk Ping controls in the Topology & Subnet view (both web and desktop NetworkMaster.exe).',
      ],
    },
  },
  {
    version: '1.0.15',
    date: '2026-12-28',
    changes: {
      uk: [
        'Прибрано всі значення за замовчуванням при автоскануванні мережі, налаштуванні мережі, принтерах і параметрах роутера: при натисканні «Сканувати» програма автоматично визначає й сканує саме ту активну мережу, до якої підключений користувач.',
      ],
      en: [
        'Removed all default preset values from network auto-scanning, initial network settings, printers, and router forms: clicking Scan now automatically detects and scans the active network the user is connected to.',
      ],
    },
  },
  {
    version: '1.0.14',
    date: '2026-12-28',
    changes: {
      uk: [
        'Додано повноцінний маніфест Windows 10/11 (ідентифікатор застосунку, версія, DPI-масштабування, сумісність) замість стандартного MyApplication.app, додано перевірку .NET-збірки в CI та заголовок контрольної суми SHA-256 під час завантаження EXE.',
      ],
      en: [
        'Added a proper Windows 10/11 application manifest (replacing default MyApplication.app), added .NET assembly load verification in CI, and added SHA-256 integrity headers to EXE downloads.',
      ],
    },
  },
  {
    version: '1.0.13',
    date: '2026-12-27',
    changes: {
      uk: [
        'Усунуто причину блокування/зникнення EXE-файлу Windows («Windows не може знайти…» / «файл пошкоджено»): прибрано зайві прапорці PowerShell ExecutionPolicy Bypass, замінено WebClient на потоковий HttpWebRequest із атомарним збереженням через тимчасовий файл, а завантаження тепер чесно показує фактичну версію опублікованого релізу замість підміни імені старого файлу.',
      ],
      en: [
        'Fixed root causes behind missing/corrupted EXE launch errors: removed unnecessary PowerShell ExecutionPolicy Bypass flags, replaced WebClient with streaming HttpWebRequest and atomic verified writes, and stopped relabeling older published releases as newer versions.',
      ],
    },
  },
  {
    version: '1.0.12',
    date: '2026-12-27',
    changes: {
      uk: [
        'Оптимізовано Windows-застосунок та посилено захист від пошкоджених файлів: перезібрано іконку NetworkMaster.ico у повній сумісності з Windows (32-bit DIB), прибрано дублікат іконки з коду (~46 КБ), кешовано шрифти карти мережі, усунуто зайві перерахунки при запуску, зменшено навантаження сканера LAN на сокети (~75%) та додано сувору перевірку розміру і PE-заголовка під час завантаження та збірки.',
      ],
      en: [
        'Optimized the Windows app and hardened executable integrity: rebuilt NetworkMaster.ico in full Windows-compatible format (32-bit DIB), removed ~46 KB of duplicated icon data, cached topology map fonts, eliminated redundant startup recalculations, cut LAN scanner socket load by ~75%, and enforced strict size + PE header validation on download and CI builds.',
      ],
    },
  },
  {
    version: '1.0.11',
    date: '2026-12-26',
    changes: {
      uk: [
        'Покращено стабільність запуску та оновлення Windows EXE: додано повні метадані збірки (назва, версія, розробник), прибрано тимчасовий .cmd-скрипт оновлення, який блокувався системою захисту, додано перевірку цілісності виконуваного файлу (MZ) та інформативний обробник помилок запуску.',
      ],
      en: [
        'Improved Windows EXE launch & update reliability: added full assembly metadata (name, version, author), removed the temporary .cmd updater script that could trigger security blocks, added PE/MZ integrity validation, and added startup error dialogs.',
      ],
    },
  },
  {
    version: '1.0.10',
    date: '2026-12-26',
    changes: {
      uk: [
        'Виправлено нумерацію та назву завантажуваного EXE-файлу: тепер діалог збереження у браузері та десктопній програмі завжди точно відповідає поточній версії (NetworkMaster v1.0.10.exe без підміни пробілу на крапку).',
      ],
      en: [
        'Fixed the downloaded EXE filename so the browser and desktop Save dialog always match the current app version (NetworkMaster v1.0.10.exe without replacing spaces with dots).',
      ],
    },
  },
  {
    version: '1.0.9',
    date: '2026-12-26',
    changes: {
      uk: [
        'На вкладці «Мережа» додано інтерактивну карту всіх підключених пристроїв у темному стилі (Роутер / Шлюз, DNS, Комутатор LAN, Робоча станція, принтери та знайдені LAN-пристрої з іменами й IP).',
        'Додано контекстне меню правою кнопкою миші на будь-якому пристрої: показ і копіювання IP-адреси, перехід до доступних мережевих папок та огляду файлів, відкриття веб-інтерфейсу й швидке додавання принтера.',
      ],
      en: [
        'Added an interactive connected-devices map on the Network tab (Router / Gateway, DNS, LAN Switch, Workstation, printers, and discovered LAN devices with names and IPs).',
        'Added a right-click context menu on every device to view & copy its IP address, jump to accessible shared folders and files, open its Web UI, or add it as a printer.',
      ],
    },
  },
  {
    version: '1.0.8',
    date: '2026-12-26',
    changes: {
      uk: [
        'У розділі «Оновлення та EXE» додано кнопку «Оновити програму», яка автоматично з’являється за наявності новішої версії (і у веб-версії, і в десктопному NetworkMaster.exe).',
        'У десктопному застосунку додано точне порівняння версій (SemVer) та автоматичне завантаження і запуск оновленої версії програми.',
      ],
      en: [
        'Added an "Update program" button in the Updates section that automatically appears whenever a newer version is available (in both the web app and desktop NetworkMaster.exe).',
        'Added numeric SemVer comparison and automatic download & launch of the updated executable in the desktop app.',
      ],
    },
  },
  {
    version: '1.0.7',
    date: '2026-12-26',
    changes: {
      uk: [
        'Виправлено відображення іконки програми на панелі задач Windows: додано повний набір розмірів (16, 24, 32, 48, 64, 128, 256 px), 32-бітний DIB формат і явне призначення іконок вікна та AppUserModelID.',
        'Додано номер версії у назву завантажуваного виконуваного файлу (наприклад: NetworkMaster v1.0.7.exe).',
        'Додано розділ «Пристрої та папки» для виявлення всіх підключених мережевих пристроїв у локальній мережі та перегляду доступних мережевих папок і файлів (у десктопній версії — нативно в реальному часі).',
        'Додано розділ «Роутер» із параметрами Wi-Fi, LAN/DHCP і безпеки, доступними лише після введення логіну та паролю роутера (облікові дані не зберігаються на диску).',
      ],
      en: [
        'Fixed the Windows taskbar icon by adding a full multi-size icon set (16, 24, 32, 48, 64, 128, 256 px), 32-bit DIB frames, explicit WM_SETICON assignment, and AppUserModelID.',
        'Added the version number to the downloaded executable filename (e.g., NetworkMaster v1.0.7.exe).',
        'Added the "Devices & Shares" section to discover all connected LAN devices and browse accessible network folders and files (live native support in the desktop app).',
        'Added the "Router" section with Wi-Fi, LAN/DHCP, and security settings unlocked only after entering the router login and password (credentials are kept strictly in memory).',
      ],
    },
  },
  {
    version: '1.0.6',
    date: '2026-12-26',
    changes: {
      uk: [
        'Додано фірмовий логотип Network Master біля назви програми у веб-інтерфейсі та десктопній версії.',
        'Додано логотип як іконку вкладки браузера (favicon), іконку вікна десктопного застосунку та багаторозмірний ярлик NetworkMaster.ico для .exe файлу.',
      ],
      en: [
        'Added the Network Master logo next to the app name in both the web and desktop interfaces.',
        'Added the logo as the browser favicon, desktop window icon, and multi-resolution NetworkMaster.ico shortcut icon for the .exe file.',
      ],
    },
  },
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
