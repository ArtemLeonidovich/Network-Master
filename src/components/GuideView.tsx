import { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { Lang, UI_TEXT } from '../i18n';
import { TargetOS } from '../types';

interface GuideViewProps {
  lang: Lang;
  targetOS: TargetOS;
}

export function GuideView({ lang, targetOS }: GuideViewProps) {
  const t = UI_TEXT[lang];
  const [copied, setCopied] = useState<string | null>(null);

  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const el = document.createElement('textarea');
      el.value = text;
      document.body.appendChild(el);
      el.select();
      document.execCommand('copy');
      document.body.removeChild(el);
    }
    setCopied(text);
    setTimeout(() => setCopied(null), 1500);
  };

  const renderCmd = (cmd: string) => (
    <div className="mt-2 flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-lg bg-[#101822] text-slate-100">
      <code className="text-xs font-mono overflow-x-auto whitespace-nowrap">{cmd}</code>
      <button
        type="button"
        onClick={() => copy(cmd)}
        title={lang === 'uk' ? 'Скопіювати команду в буфер обміну' : 'Copy command to clipboard'}
        className="inline-flex items-center gap-1 text-xs text-slate-300 hover:text-white shrink-0 cursor-pointer"
      >
        {copied === cmd ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
        {copied === cmd ? t.copied : t.copyShort}
      </button>
    </div>
  );

  const osLabel = targetOS === 'windows' ? 'Windows' : targetOS === 'linux' ? 'Linux' : 'macOS';

  const faq =
    lang === 'uk'
      ? [
          {
            q: 'Який протокол принтера краще обрати?',
            a: 'Для більшості офісних лазерних принтерів (HP, Canon, Kyocera, Brother) найкраще підходить Raw TCP/IP (порт 9100). Для сучасних моделей без встановлення фірмових драйверів обирайте IPP / AirPrint (порт 631).',
          },
          {
            q: 'Як працює підтягування драйверів із Windows Update?',
            a: 'Скрипти та портативний застосунок автоматично вмикають пошук драйверів у Windows Update, шукають відповідний драйвер за виробником/моделлю через Windows Update API, а якщо точного збігу немає — безпечно підставляють Microsoft IPP Class Driver.',
          },
          {
            q: 'Як швидко повернути попередні налаштування?',
            a: 'У розділі «Готовий скрипт» перемкніть режим на «Відкат (DHCP)», завантажте файл і запустіть його від імені Адміністратора.',
          },
          {
            q: 'Де зберігаються мої профілі та список принтерів?',
            a: 'Усі дані зберігаються локально лише у вашому браузері (localStorage) та нікуди не передаються. Ви можете зберегти конфігурацію в JSON-файл через бічне меню.',
          },
        ]
      : [
          {
            q: 'Which printer protocol should I choose?',
            a: 'For most office laser printers (HP, Canon, Kyocera, Brother), Raw TCP/IP (port 9100) is the fastest and most reliable. For modern driverless printers, pick IPP / AirPrint (port 631).',
          },
          {
            q: 'How does Windows Update driver fetching work?',
            a: 'Generated scripts and the portable Windows app enable Windows Update driver searching, query the Windows Update API for matching printer drivers, and safely fall back to Microsoft IPP Class Driver when no exact match is returned.',
          },
          {
            q: 'How can I revert changes quickly?',
            a: 'Open "Generated Script", switch to "Rollback (DHCP)", download the file, and run it with administrator privileges.',
          },
          {
            q: 'Where are my profiles and printers stored?',
            a: 'Everything stays locally in your browser (localStorage). Use Export/Import JSON in the sidebar to move configs between PCs.',
          },
        ];

  return (
    <div className="space-y-6 max-w-4xl">
      <section className="rounded-xl bg-white dark:bg-[#2A475E]/65 border border-[#C5D2DF] dark:border-[#3A5A75]/70 divide-y divide-[#C5D2DF] dark:divide-[#3A5A75]/70">
        <div className="px-6 py-5">
          <h2 className="text-base font-semibold text-[#171A21] dark:text-white">
            {t.guideRunTitle(osLabel)}
          </h2>
          <p className="mt-1 text-xs text-[#5B6E7F] dark:text-[#8F98A0]">{t.guideRunIntro}</p>
        </div>

        {targetOS === 'windows' && (
          <>
            <div className="px-6 py-5">
              <h3 className="text-sm font-semibold text-[#171A21] dark:text-white">
                {lang === 'uk' ? '1. Портативний застосунок (NetworkMaster.exe)' : '1. Portable Windows App (NetworkMaster.exe)'}
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-[#4F6070] dark:text-[#B8C7D4]">
                {lang === 'uk'
                  ? 'Завантажте NetworkMaster.exe у розділі «Про програму» (після перевірки оновлень) і запустіть від імені Адміністратора — програма автоматично виявить доступну локальну мережу, налаштує всі дозволи для принтерів і підтягне драйвери з Windows Update.'
                  : 'Download NetworkMaster.exe from "About" (after checking for updates) and run as Administrator — it automatically detects the active local network, configures all printer permissions, and fetches drivers from Windows Update.'}
              </p>
            </div>
            <div className="px-6 py-5">
              <h3 className="text-sm font-semibold text-[#171A21] dark:text-white">
                {lang === 'uk' ? '2. Скрипт швидкого налаштування (setup_network.ps1)' : '2. Quick Setup Script (setup_network.ps1)'}
              </h3>
              {renderCmd('powershell -ExecutionPolicy Bypass -File .\\setup_network.ps1')}
            </div>
          </>
        )}

        {targetOS === 'linux' && (
          <>
            <div className="px-6 py-5">
              <h3 className="text-sm font-semibold text-[#171A21] dark:text-white">
                {lang === 'uk' ? '1. Встановіть CUPS (для принтерів)' : '1. Install CUPS (for printing)'}
              </h3>
              {renderCmd('sudo apt update && sudo apt install -y cups network-manager netcat-openbsd')}
            </div>
            <div className="px-6 py-5">
              <h3 className="text-sm font-semibold text-[#171A21] dark:text-white">
                {lang === 'uk' ? '2. Запустіть скрипт' : '2. Execute the script'}
              </h3>
              {renderCmd('chmod +x setup_network_linux.sh && sudo ./setup_network_linux.sh')}
            </div>
          </>
        )}

        {targetOS === 'macos' && (
          <>
            <div className="px-6 py-5">
              <h3 className="text-sm font-semibold text-[#171A21] dark:text-white">
                {lang === 'uk' ? '1. Перевірте назву мережевого сервісу' : '1. Check the network service name'}
              </h3>
              {renderCmd('networksetup -listallnetworkservices')}
            </div>
            <div className="px-6 py-5">
              <h3 className="text-sm font-semibold text-[#171A21] dark:text-white">
                {lang === 'uk' ? '2. Запустіть скрипт у Terminal' : '2. Run the script in Terminal'}
              </h3>
              {renderCmd('chmod +x setup_network_macos.sh && sudo ./setup_network_macos.sh')}
            </div>
          </>
        )}
      </section>

      <section className="rounded-xl bg-white dark:bg-[#2A475E]/65 border border-[#C5D2DF] dark:border-[#3A5A75]/70 divide-y divide-[#C5D2DF] dark:divide-[#3A5A75]/70">
        <div className="px-6 py-5">
          <h2 className="text-base font-semibold text-[#171A21] dark:text-white">{t.faqTitle}</h2>
        </div>
        {faq.map((item) => (
          <div key={item.q} className="px-6 py-4">
            <h3 className="text-sm font-semibold text-[#171A21] dark:text-white">{item.q}</h3>
            <p className="mt-1 text-xs leading-relaxed text-[#4F6070] dark:text-[#B8C7D4]">{item.a}</p>
          </div>
        ))}
      </section>
    </div>
  );
}
