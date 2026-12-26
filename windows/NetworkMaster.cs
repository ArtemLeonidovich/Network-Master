// Network Master v1.0.4 — Portable Windows Executable
// Developed by Artem Leonidovych

using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Net;
using System.Net.NetworkInformation;
using System.Net.Sockets;
using System.Security.Principal;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using System.Windows.Forms;

namespace NetworkMasterPortable
{
    public class PrinterEntry
    {
        public string Name;
        public string Host;
        public int Port;
        public string Protocol;
        public string Queue;
        public string Driver;
        public bool IsDefault;
        public bool UseWindowsUpdate;

        public override string ToString()
        {
            string def = IsDefault ? " [Основний]" : "";
            string wu = UseWindowsUpdate ? " · Windows Update" : "";
            return Name + "  (" + Host + ":" + Port + " · " + Protocol.ToUpper() + wu + ")" + def;
        }
    }

    public class MainForm : Form
    {
        private const string AppName = "Network Master";
        private const string AppVersion = "1.0.4";
        private const string AppAuthor = "Developed by Artem Leonidovych";
        private const string UpdateApi = "https://api.github.com/repos/ArtemLeonidovich/Network-Master/releases/latest";

        // Dark Theme Colors
        private readonly Color BgChrome = Color.FromArgb(23, 26, 33);       // #171A21
        private readonly Color BgCanvas = Color.FromArgb(27, 40, 56);       // #1B2838
        private readonly Color BgCard = Color.FromArgb(42, 71, 94);         // #2A475E
        private readonly Color BgInput = Color.FromArgb(16, 24, 34);        // #101822
        private readonly Color TextMain = Color.FromArgb(199, 213, 224);    // #C7D5E0
        private readonly Color TextMuted = Color.FromArgb(143, 152, 160);   // #8F98A0
        private readonly Color AccentCyan = Color.FromArgb(102, 192, 244);  // #66C0F4
        private readonly Color AccentGreen = Color.FromArgb(92, 126, 16);   // #5C7E10

        private TextBox txtAdapter, txtIp, txtMask, txtGw, txtDns1, txtDns2, txtLog;
        private CheckBox chkDhcp, chkFlushDns, chkFirewall, chkWinUpdate;
        private CheckedListBox lstPrinters;
        private Button btnApply, btnRollback, btnScan, btnUpdate;
        private Label lblStatus;

        private readonly List<PrinterEntry> printers = new List<PrinterEntry>
        {
        new PrinterEntry { Name = "Бухгалтерія HP LaserJet", Host = "192.168.10.201", Port = 9100, Protocol = "raw", Queue = "", Driver = "HP Universal Printing PCL 6", IsDefault = true, UseWindowsUpdate = true },
        new PrinterEntry { Name = "Рецепція Canon i-SENSYS", Host = "192.168.10.202", Port = 631, Protocol = "ipp", Queue = "ipp/print", Driver = "Microsoft IPP Class Driver", IsDefault = false, UseWindowsUpdate = true }
        };

        public MainForm()
        {
            Text = AppName + " v" + AppVersion + " (Portable)";
            Size = new Size(800, 680);
            MinimumSize = new Size(740, 620);
            StartPosition = FormStartPosition.CenterScreen;
            BackColor = BgCanvas;
            ForeColor = TextMain;
            Font = new Font("Segoe UI", 9.5f);

            BuildUI();
            Log(AppName + " v" + AppVersion + " готовий до роботи.");
            Log(AppAuthor);
            DetectActiveNetwork();
            if (!IsAdmin())
                Log("[!] Порада: запустіть файл від імені Адміністратора для застосування змін.");
        }

        private void BuildUI()
        {
            var header = new Panel { Dock = DockStyle.Top, Height = 64, BackColor = BgChrome, Padding = new Padding(20, 10, 20, 10) };
            var lblTitle = new Label { Text = AppName, Font = new Font("Segoe UI", 16f, FontStyle.Bold), ForeColor = Color.White, AutoSize = true, Location = new Point(20, 10) };
            var lblSub = new Label { Text = "v" + AppVersion + "  ·  " + AppAuthor, Font = new Font("Segoe UI", 8.5f), ForeColor = TextMuted, AutoSize = true, Location = new Point(22, 38) };
            btnUpdate = new Button
            {
                Text = "Перевірити оновлення",
                BackColor = BgCard,
                ForeColor = AccentCyan,
                FlatStyle = FlatStyle.Flat,
                Size = new Size(180, 34),
                Location = new Point(580, 15),
                Anchor = AnchorStyles.Top | AnchorStyles.Right,
                Cursor = Cursors.Hand
            };
            btnUpdate.FlatAppearance.BorderColor = Color.FromArgb(60, 95, 125);
            btnUpdate.Click += async (s, e) => await CheckUpdatesAsync();
            header.Controls.AddRange(new Control[] { lblTitle, lblSub, btnUpdate });
            Controls.Add(header);

            var pnlNet = new Panel { Location = new Point(20, 80), Size = new Size(744, 175), BackColor = BgCard, Anchor = AnchorStyles.Top | AnchorStyles.Left | AnchorStyles.Right };
            Controls.Add(pnlNet);

            var lblNetTitle = new Label { Text = "Параметри локальної мережі (IPv4)", Font = new Font("Segoe UI", 10f, FontStyle.Bold), ForeColor = AccentCyan, Location = new Point(16, 12), AutoSize = true };
            chkDhcp = new CheckBox { Text = "DHCP (автоматична IP)", Checked = false, ForeColor = TextMain, Location = new Point(540, 11), AutoSize = true };
            chkDhcp.CheckedChanged += (s, e) => ToggleDhcpFields();
            pnlNet.Controls.AddRange(new Control[] { lblNetTitle, chkDhcp });

            pnlNet.Controls.Add(MakeLabel("Адаптер:", 16, 44));
            txtAdapter = MakeInput("Ethernet", 16, 63, 210);
            pnlNet.Controls.Add(MakeLabel("IP-адреса:", 246, 44));
            txtIp = MakeInput("192.168.10.50", 246, 63, 150);
            pnlNet.Controls.Add(MakeLabel("Маска:", 412, 44));
            txtMask = MakeInput("255.255.255.0", 412, 63, 150);
            pnlNet.Controls.Add(MakeLabel("Шлюз:", 578, 44));
            txtGw = MakeInput("192.168.10.1", 578, 63, 148);

            pnlNet.Controls.Add(MakeLabel("Основний DNS:", 16, 102));
            txtDns1 = MakeInput("1.1.1.1", 16, 121, 160);
            pnlNet.Controls.Add(MakeLabel("Резервний DNS:", 196, 102));
            txtDns2 = MakeInput("8.8.8.8", 196, 121, 160);

            chkFlushDns = new CheckBox { Text = "Очистити кеш DNS", Checked = true, ForeColor = TextMain, Location = new Point(386, 122), AutoSize = true };
            chkFirewall = new CheckBox { Text = "Усі дозволи для принтерів", Checked = true, ForeColor = TextMain, Location = new Point(536, 122), AutoSize = true };

            pnlNet.Controls.AddRange(new Control[] { txtAdapter, txtIp, txtMask, txtGw, txtDns1, txtDns2, chkFlushDns, chkFirewall });
            ToggleDhcpFields();

            var pnlPrinters = new Panel { Location = new Point(20, 270), Size = new Size(744, 170), BackColor = BgCard, Anchor = AnchorStyles.Top | AnchorStyles.Left | AnchorStyles.Right };
            Controls.Add(pnlPrinters);
            pnlPrinters.Controls.Add(new Label { Text = "Мережеві принтери та виявлення у підмережі", Font = new Font("Segoe UI", 10f, FontStyle.Bold), ForeColor = AccentCyan, Location = new Point(16, 12), AutoSize = true });

            btnScan = new Button
            {
                Text = "Знайти принтери в мережі",
                BackColor = BgInput,
                ForeColor = AccentCyan,
                FlatStyle = FlatStyle.Flat,
                Size = new Size(200, 28),
                Location = new Point(528, 9),
                Anchor = AnchorStyles.Top | AnchorStyles.Right,
                Cursor = Cursors.Hand
            };
            btnScan.FlatAppearance.BorderColor = Color.FromArgb(60, 95, 125);
            btnScan.Click += async (s, e) => await ScanPrintersAsync();
            pnlPrinters.Controls.Add(btnScan);

            lstPrinters = new CheckedListBox
            {
                Location = new Point(16, 44),
                Size = new Size(712, 92),
                BackColor = BgInput,
                ForeColor = TextMain,
                BorderStyle = BorderStyle.FixedSingle,
                CheckOnClick = true,
                Anchor = AnchorStyles.Top | AnchorStyles.Left | AnchorStyles.Right
            };
            foreach (var p in printers)
                lstPrinters.Items.Add(p, true);
            pnlPrinters.Controls.Add(lstPrinters);

            chkWinUpdate = new CheckBox
            {
                Text = "Автоматично підтягувати драйвери з Windows Update під час встановлення",
                Checked = true,
                ForeColor = TextMain,
                Location = new Point(16, 142),
                AutoSize = true
            };
            pnlPrinters.Controls.Add(chkWinUpdate);

            btnApply = new Button
            {
                Text = "Застосувати налаштування",
                BackColor = AccentGreen,
                ForeColor = Color.White,
                Font = new Font("Segoe UI", 10f, FontStyle.Bold),
                FlatStyle = FlatStyle.Flat,
                Size = new Size(250, 40),
                Location = new Point(20, 454),
                Cursor = Cursors.Hand
            };
            btnApply.FlatAppearance.BorderSize = 0;
            btnApply.Click += async (s, e) => await ApplyAllAsync();

            btnRollback = new Button
            {
                Text = "Відкат до DHCP",
                BackColor = BgCard,
                ForeColor = TextMain,
                FlatStyle = FlatStyle.Flat,
                Size = new Size(160, 40),
                Location = new Point(282, 454),
                Cursor = Cursors.Hand
            };
            btnRollback.FlatAppearance.BorderColor = Color.FromArgb(60, 95, 125);
            btnRollback.Click += async (s, e) => await RollbackAsync();

            lblStatus = new Label
            {
                Text = "Готово",
                ForeColor = TextMuted,
                Location = new Point(460, 464),
                Size = new Size(300, 22),
                TextAlign = ContentAlignment.MiddleRight,
                Anchor = AnchorStyles.Top | AnchorStyles.Right
            };
            Controls.AddRange(new Control[] { btnApply, btnRollback, lblStatus });

            txtLog = new TextBox
            {
                Location = new Point(20, 508),
                Size = new Size(744, 118),
                Multiline = true,
                ReadOnly = true,
                ScrollBars = ScrollBars.Vertical,
                BackColor = BgInput,
                ForeColor = TextMain,
                BorderStyle = BorderStyle.FixedSingle,
                Font = new Font("Consolas", 9f),
                Anchor = AnchorStyles.Top | AnchorStyles.Bottom | AnchorStyles.Left | AnchorStyles.Right
            };
            Controls.Add(txtLog);
        }

        private Label MakeLabel(string text, int x, int y)
        {
            return new Label { Text = text, ForeColor = TextMuted, Font = new Font("Segoe UI", 8f), Location = new Point(x, y), AutoSize = true };
        }

        private TextBox MakeInput(string text, int x, int y, int width)
        {
            return new TextBox { Text = text, Location = new Point(x, y), Size = new Size(width, 25), BackColor = BgInput, ForeColor = Color.White, BorderStyle = BorderStyle.FixedSingle };
        }

        private void ToggleDhcpFields()
        {
            bool manual = !chkDhcp.Checked;
            txtIp.Enabled = manual;
            txtMask.Enabled = manual;
            txtGw.Enabled = manual;
        }

        private void Log(string line)
        {
            if (InvokeRequired) { Invoke(new Action<string>(Log), line); return; }
            txtLog.AppendText("[" + DateTime.Now.ToString("HH:mm:ss") + "] " + line + Environment.NewLine);
        }

        private bool IsAdmin()
        {
            using (var identity = WindowsIdentity.GetCurrent())
            {
                return new WindowsPrincipal(identity).IsInRole(WindowsBuiltInRole.Administrator);
            }
        }

        private void DetectActiveNetwork()
        {
            try
            {
                foreach (var ni in NetworkInterface.GetAllNetworkInterfaces())
                {
                    if (ni.OperationalStatus != OperationalStatus.Up) continue;
                    if (ni.NetworkInterfaceType == NetworkInterfaceType.Loopback || ni.NetworkInterfaceType == NetworkInterfaceType.Tunnel) continue;
                    var props = ni.GetIPProperties();
                    if (props.GatewayAddresses.Count == 0) continue;
                    foreach (var ua in props.UnicastAddresses)
                    {
                        if (ua.Address.AddressFamily != AddressFamily.InterNetwork) continue;
                        string ip = ua.Address.ToString();
                        if (ip.StartsWith("169.254.")) continue;
                        txtAdapter.Text = ni.Name;
                        txtIp.Text = ip;
                        if (ua.IPv4Mask != null) txtMask.Text = ua.IPv4Mask.ToString();
                        foreach (var gw in props.GatewayAddresses)
                        {
                            if (gw.Address.AddressFamily == AddressFamily.InterNetwork)
                            {
                                txtGw.Text = gw.Address.ToString();
                                break;
                            }
                        }
                        Log("[+] Автовиявлено мережу: " + ni.Name + " (" + ip + ", шлюз " + txtGw.Text + ")");
                        return;
                    }
                }
            }
            catch (Exception ex)
            {
                Log("[!] Не вдалося автовизначити мережу: " + ex.Message);
            }
        }

        private string RunCmd(string file, string args)
        {
            var psi = new ProcessStartInfo(file, args)
            {
                CreateNoWindow = true,
                UseShellExecute = false,
                RedirectStandardOutput = true,
                RedirectStandardError = true,
                StandardOutputEncoding = Encoding.UTF8,
                StandardErrorEncoding = Encoding.UTF8
            };
            using (var p = Process.Start(psi))
            {
                string output = p.StandardOutput.ReadToEnd() + p.StandardError.ReadToEnd();
                p.WaitForExit();
                return output.Trim();
            }
        }

        private async Task ScanPrintersAsync()
        {
            string baseIp = txtIp.Text.Trim();
            var parts = baseIp.Split('.');
            if (parts.Length != 4)
            {
                MessageBox.Show("Вкажіть коректну IP-адресу підмережі (наприклад, 192.168.1.50).", AppName, MessageBoxButtons.OK, MessageBoxIcon.Warning);
                return;
            }
            string prefix = parts[0] + "." + parts[1] + "." + parts[2] + ".";
            btnScan.Enabled = false;
            lblStatus.Text = "Сканування мережі...";
            Log("Пошук мережевих принтерів у " + prefix + "1-254 (порти 9100, 631, 515)...");

            int foundCount = 0;
            await Task.Run(() =>
            {
                int[] ports = new[] { 9100, 631, 515 };
                Parallel.For(1, 255, new ParallelOptions { MaxDegreeOfParallelism = 48 }, i =>
                {
                    string ip = prefix + i;
                    foreach (int port in ports)
                    {
                        try
                        {
                            using (var client = new TcpClient())
                            {
                                var ar = client.BeginConnect(ip, port, null, null);
                                bool ok = ar.AsyncWaitHandle.WaitOne(220);
                                if (ok && client.Connected)
                                {
                                    client.EndConnect(ar);
                                    string hostName = ip;
                                    try { hostName = Dns.GetHostEntry(ip).HostName; } catch { }
                                    string proto = port == 631 ? "ipp" : (port == 515 ? "lpr" : "raw");
                                    var entry = new PrinterEntry
                                    {
                                        Name = (hostName != ip ? hostName.Split('.')[0] : "Printer_" + ip.Replace(".", "_")),
                                        Host = ip,
                                        Port = port,
                                        Protocol = proto,
                                        Queue = port == 631 ? "ipp/print" : (port == 515 ? "lp" : ""),
                                        Driver = "Microsoft IPP Class Driver",
                                        IsDefault = false,
                                        UseWindowsUpdate = true
                                    };
                                    Invoke(new Action(() =>
                                    {
                                        bool exists = false;
                                        foreach (var existing in lstPrinters.Items)
                                        {
                                            var pe = existing as PrinterEntry;
                                            if (pe != null && pe.Host == ip) { exists = true; break; }
                                        }
                                        if (!exists)
                                        {
                                            lstPrinters.Items.Add(entry, true);
                                            foundCount++;
                                            Log("[+] Знайдено: " + entry.ToString());
                                        }
                                    }));
                                    break;
                                }
                            }
                        }
                        catch { }
                    }
                });
            });

            Log("[*] Сканування завершено. Нових принтерів: " + foundCount);
            lblStatus.Text = "Знайдено: " + foundCount;
            btnScan.Enabled = true;
        }

        private async Task ApplyAllAsync()
        {
            if (!IsAdmin())
            {
                MessageBox.Show("Запустіть NetworkMaster.exe від імені Адміністратора.", AppName, MessageBoxButtons.OK, MessageBoxIcon.Warning);
                return;
            }
            btnApply.Enabled = false;
            lblStatus.Text = "Виконується...";
            bool useWu = chkWinUpdate.Checked;
            await Task.Run(() =>
            {
                string adapter = txtAdapter.Text.Trim();
                Log("Налаштування адаптера: " + adapter);
                if (chkDhcp.Checked)
                    Log(RunCmd("netsh", "interface ipv4 set address name=\"" + adapter + "\" source=dhcp"));
                else
                {
                    string gwPart = string.IsNullOrWhiteSpace(txtGw.Text) ? "" : " " + txtGw.Text.Trim();
                    Log(RunCmd("netsh", "interface ipv4 set address name=\"" + adapter + "\" static " + txtIp.Text.Trim() + " " + txtMask.Text.Trim() + gwPart));
                }

                if (!string.IsNullOrWhiteSpace(txtDns1.Text))
                {
                    Log(RunCmd("netsh", "interface ipv4 set dnsservers name=\"" + adapter + "\" static " + txtDns1.Text.Trim() + " primary"));
                    if (!string.IsNullOrWhiteSpace(txtDns2.Text))
                        Log(RunCmd("netsh", "interface ipv4 add dnsservers name=\"" + adapter + "\" " + txtDns2.Text.Trim() + " index=2"));
                }
                else if (chkDhcp.Checked)
                    Log(RunCmd("netsh", "interface ipv4 set dnsservers name=\"" + adapter + "\" source=dhcp"));

                if (chkFirewall.Checked)
                {
                    Log("Налаштування всіх дозволів для підключення мережевих принтерів...");
                    RunCmd("powershell", "-NoProfile -ExecutionPolicy Bypass -Command \"Get-NetConnectionProfile | Set-NetConnectionProfile -NetworkCategory Private -ErrorAction SilentlyContinue; foreach ($s in @('Spooler','FDResPub','fdPHost','SSDPSRV','upnphost','LanmanWorkstation','LanmanServer')) { Set-Service -Name $s -StartupType Automatic -ErrorAction SilentlyContinue; Start-Service -Name $s -ErrorAction SilentlyContinue }; New-Item -Path 'HKLM:\\SOFTWARE\\Policies\\Microsoft\\Windows NT\\Printers\\PointAndPrint' -Force | Out-Null; Set-ItemProperty -Path 'HKLM:\\SOFTWARE\\Policies\\Microsoft\\Windows NT\\Printers\\PointAndPrint' -Name 'RestrictDriverInstallationToAdministrators' -Value 0 -Type DWord -ErrorAction SilentlyContinue; Set-ItemProperty -Path 'HKLM:\\SOFTWARE\\Policies\\Microsoft\\Windows NT\\Printers\\PointAndPrint' -Name 'NoWarningNoElevationOnInstall' -Value 1 -Type DWord -ErrorAction SilentlyContinue; Set-ItemProperty -Path 'HKLM:\\SYSTEM\\CurrentControlSet\\Control\\Print' -Name 'RpcAuthnLevelPrivacyEnabled' -Value 0 -Type DWord -ErrorAction SilentlyContinue; Set-ItemProperty -Path 'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\DriverSearching' -Name 'SearchOrderConfig' -Value 1 -Type DWord -ErrorAction SilentlyContinue\"");
                    RunCmd("netsh", "advfirewall firewall set rule group=\"File and Printer Sharing\" new enable=Yes");
                    RunCmd("netsh", "advfirewall firewall set rule group=\"Network Discovery\" new enable=Yes");
                    RunCmd("netsh", "advfirewall firewall add rule name=\"NetworkMaster Printer TCP\" dir=out action=allow protocol=TCP remoteport=9100,631,515,445");
                    RunCmd("netsh", "advfirewall firewall add rule name=\"NetworkMaster Printer UDP\" dir=out action=allow protocol=UDP remoteport=3702,5353");
                    Log("[+] Усі дозволи, служби та правила брандмауера для принтерів налаштовано.");
                }

                if (chkFlushDns.Checked)
                {
                    RunCmd("ipconfig", "/flushdns");
                    Log("[+] Кеш DNS очищено.");
                }

                if (useWu)
                {
                    Log("Увімкнення пошуку драйверів у Windows Update...");
                    RunCmd("powershell", "-NoProfile -ExecutionPolicy Bypass -Command \"Set-ItemProperty -Path 'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\DriverSearching' -Name 'SearchOrderConfig' -Value 1 -ErrorAction SilentlyContinue\"");
                }

                foreach (var item in lstPrinters.CheckedItems)
                {
                    var pr = item as PrinterEntry;
                    if (pr == null) continue;
                    Log("Підключення принтера: " + pr.Name + " (" + pr.Host + ":" + pr.Port + ")");
                    string pName = pr.Name.Replace("'", "''");
                    string pHost = pr.Host.Replace("'", "''");
                    string pDrv = pr.Driver.Replace("'", "''");
                    string portName = "IP_" + pHost + "_" + pr.Port;
                    string psScript;
                    if (pr.Protocol == "smb")
                    {
                        string share = pHost.StartsWith("\\\\") ? pHost : "\\\\" + pHost + "\\" + (string.IsNullOrEmpty(pr.Queue) ? "Printer" : pr.Queue);
                        psScript = "Add-Printer -ConnectionName '" + share + "' -ErrorAction Stop";
                    }
                    else
                    {
                        string wuBlock = (useWu && pr.UseWindowsUpdate)
                            ? "try { $s = New-Object -ComObject Microsoft.Update.Session; $q = $s.CreateUpdateSearcher().Search(\"IsInstalled=0 and Type='Driver'\"); $d = $q.Updates | Where-Object { $_.Title -match '" + pName.Split(' ')[0] + "|Printer|PCL|LaserJet|Canon|Epson|Brother|Kyocera|Xerox' } | Select-Object -First 1; if ($d) { $dl = $s.CreateUpdateDownloader(); $dl.Updates = New-Object -ComObject Microsoft.Update.UpdateColl; [void]$dl.Updates.Add($d); $dl.Download() | Out-Null; $ins = $s.CreateUpdateInstaller(); $ins.Updates = $dl.Updates; $ins.Install() | Out-Null } } catch {}; "
                            : "";
                        psScript = wuBlock +
                                   "if (-not (Get-PrinterPort -Name '" + portName + "' -ErrorAction SilentlyContinue)) { Add-PrinterPort -Name '" + portName + "' -PrinterHostAddress '" + pHost + "' -PortNumber " + pr.Port + " }; " +
                                   "Add-PrinterDriver -Name '" + pDrv + "' -ErrorAction SilentlyContinue; " +
                                   "$drv = if (Get-PrinterDriver -Name '" + pDrv + "' -ErrorAction SilentlyContinue) { '" + pDrv + "' } else { 'Microsoft IPP Class Driver' }; " +
                                   "if (-not (Get-Printer -Name '" + pName + "' -ErrorAction SilentlyContinue)) { Add-Printer -Name '" + pName + "' -PortName '" + portName + "' -DriverName $drv }";
                        if (pr.IsDefault)
                            psScript += "; (New-Object -ComObject WScript.Network).SetDefaultPrinter('" + pName + "')";
                    }
                    string res = RunCmd("powershell", "-NoProfile -ExecutionPolicy Bypass -Command \"" + psScript + "\"");
                    Log(string.IsNullOrEmpty(res) ? "[+] Готово: " + pr.Name : res);
                }
                Log("[+] Усі операції завершено.");
            });
            lblStatus.Text = "Завершено";
            btnApply.Enabled = true;
        }

        private async Task RollbackAsync()
        {
            if (!IsAdmin())
            {
                MessageBox.Show("Запустіть NetworkMaster.exe від імені Адміністратора.", AppName, MessageBoxButtons.OK, MessageBoxIcon.Warning);
                return;
            }
            btnRollback.Enabled = false;
            await Task.Run(() =>
            {
                string adapter = txtAdapter.Text.Trim();
                Log("Повернення адаптера " + adapter + " у режим DHCP...");
                RunCmd("netsh", "interface ipv4 set address name=\"" + adapter + "\" source=dhcp");
                RunCmd("netsh", "interface ipv4 set dnsservers name=\"" + adapter + "\" source=dhcp");
                RunCmd("ipconfig", "/renew");
                RunCmd("ipconfig", "/flushdns");
                Log("[+] Відкат до DHCP завершено.");
            });
            btnRollback.Enabled = true;
        }

        private async Task CheckUpdatesAsync()
        {
            btnUpdate.Enabled = false;
            Log("Перевірка наявності оновлень...");
            await Task.Run(() =>
            {
                try
                {
                    ServicePointManager.SecurityProtocol = (SecurityProtocolType)3072; // TLS 1.2
                    using (var wc = new WebClient())
                    {
                        wc.Headers.Add("User-Agent", "NetworkMaster/" + AppVersion);
                        wc.Encoding = Encoding.UTF8;
                        string json = wc.DownloadString(UpdateApi);
                        var m = Regex.Match(json, "\"tag_name\"\\s*:\\s*\"([^\"]+)\"");
                        var a = Regex.Match(json, "\"browser_download_url\"\\s*:\\s*\"([^\"]+\\.exe)\"");
                        if (m.Success)
                        {
                            string latest = m.Groups[1].Value.TrimStart('v', 'V');
                            Log("[+] Доступна остання версія: v" + latest + " (встановлено v" + AppVersion + ")");
                            if (latest != AppVersion)
                            {
                                var dr = MessageBox.Show("Доступна нова версія v" + latest + "! Завантажити оновлення зараз?", AppName, MessageBoxButtons.YesNo, MessageBoxIcon.Information);
                                if (dr == DialogResult.Yes && a.Success)
                                    Process.Start(a.Groups[1].Value);
                            }
                            else
                            {
                                MessageBox.Show("У вас встановлена найновіша версія v" + AppVersion + ".", AppName, MessageBoxButtons.OK, MessageBoxIcon.Information);
                            }
                        }
                        else
                        {
                            Log("[!] Нових релізів поки немає.");
                        }
                    }
                }
                catch (Exception ex)
                {
                    Log("[!] Не вдалося перевірити оновлення: " + ex.Message);
                }
            });
            btnUpdate.Enabled = true;
        }
    }

    static class Program
    {
        [STAThread]
        static void Main()
        {
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            Application.Run(new MainForm());
        }
    }
}
