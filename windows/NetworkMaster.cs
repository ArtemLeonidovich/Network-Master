// Network Master v1.0.10 — Portable Windows Desktop Application
// Developed by Artem Leonidovych

using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.IO;
using System.Net;
using System.Net.NetworkInformation;
using System.Net.Sockets;
using System.Runtime.InteropServices;
using System.Security.Principal;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using System.Windows.Forms;

namespace NetworkMasterPortable
{
    public class PrinterEntry
    {
        public string Name = "";
        public string Location = "";
        public string Host = "";
        public int Port = 9100;
        public string Protocol = "raw";
        public string Queue = "";
        public string Driver = "Microsoft IPP Class Driver";
        public bool IsDefault = false;
        public bool UseWindowsUpdate = true;
        public bool Enabled = true;
    }

    public class HostRow
    {
        public string Ip = "";
        public string Hostname = "";
        public string Comment = "";
    }

    public class SavedProfile
    {
        public string Name = "";
        public string TargetOS = "windows";
        public string Adapter = "Ethernet";
        public string Workgroup = "WORKGROUP";
        public bool Dhcp = false;
        public string Ip = "";
        public string Mask = "255.255.255.0";
        public string Gateway = "";
        public string Dns1 = "1.1.1.1";
        public string Dns2 = "8.8.8.8";
    }

    public class LanDeviceRow
    {
        public string Ip = "";
        public string Mac = "-";
        public string Hostname = "";
        public string Ports = "";
        public string DeviceType = "other";
        public int LatencyMs = 0;
        public bool HasSmb = false;
        public bool IsPrinter = false;
    }

    public class ShareRow
    {
        public string Host = "";
        public string Name = "";
        public string Comment = "";
        public string UncPath { get { return "\\\\" + Host + "\\" + Name; } }
    }

    public class CardPanel : Panel
    {
        public Color FillColor = Color.FromArgb(35, 58, 78);
        public Color BorderColor = Color.FromArgb(58, 90, 117);
        public int Radius = 10;

        public CardPanel()
        {
            DoubleBuffered = true;
            ResizeRedraw = true;
            BackColor = Color.Transparent;
        }

        protected override void OnPaint(PaintEventArgs e)
        {
            e.Graphics.SmoothingMode = SmoothingMode.AntiAlias;
            Rectangle rect = new Rectangle(0, 0, Math.Max(1, Width - 1), Math.Max(1, Height - 1));
            using (GraphicsPath path = RoundedRect(rect, Radius))
            {
                using (SolidBrush br = new SolidBrush(FillColor))
                {
                    e.Graphics.FillPath(br, path);
                }
                using (Pen pen = new Pen(BorderColor, 1f))
                {
                    e.Graphics.DrawPath(pen, path);
                }
            }
        }

        public static GraphicsPath RoundedRect(Rectangle b, int r)
        {
            int d = r * 2;
            GraphicsPath p = new GraphicsPath();
            if (d > b.Width) d = b.Width;
            if (d > b.Height) d = b.Height;
            p.AddArc(b.X, b.Y, d, d, 180, 90);
            p.AddArc(b.Right - d, b.Y, d, d, 270, 90);
            p.AddArc(b.Right - d, b.Bottom - d, d, d, 0, 90);
            p.AddArc(b.X, b.Bottom - d, d, d, 90, 90);
            p.CloseFigure();
            return p;
        }
    }

    public static class SubnetCalc
    {
        public static bool IsValidIPv4(string ip)
        {
            if (string.IsNullOrWhiteSpace(ip)) return false;
            string[] parts = ip.Trim().Split('.');
            if (parts.Length != 4) return false;
            for (int i = 0; i < 4; i++)
            {
                int n;
                if (!int.TryParse(parts[i], out n)) return false;
                if (n < 0 || n > 255) return false;
                if (n.ToString() != parts[i]) return false;
            }
            return true;
        }

        public static uint IpToInt(string ip)
        {
            string[] p = ip.Trim().Split('.');
            return (uint)((int.Parse(p[0]) << 24) + (int.Parse(p[1]) << 16) + (int.Parse(p[2]) << 8) + int.Parse(p[3]));
        }

        public static string IntToIp(uint v)
        {
            return ((v >> 24) & 255) + "." + ((v >> 16) & 255) + "." + ((v >> 8) & 255) + "." + (v & 255);
        }

        public static bool IsValidMask(string mask)
        {
            if (!IsValidIPv4(mask)) return false;
            uint m = IpToInt(mask);
            if (m == 0) return false;
            uint inv = ~m;
            return ((inv + 1) & inv) == 0;
        }

        public static int MaskToCidr(string mask)
        {
            if (!IsValidMask(mask)) return 24;
            uint m = IpToInt(mask);
            int c = 0;
            while ((m & 0x80000000u) != 0)
            {
                c++;
                m <<= 1;
            }
            return c;
        }

        public static bool SameSubnet(string a, string b, string mask)
        {
            if (!IsValidIPv4(a) || !IsValidIPv4(b) || !IsValidMask(mask)) return false;
            uint m = IpToInt(mask);
            return (IpToInt(a) & m) == (IpToInt(b) & m);
        }

        public static string GetInfoSummary(string ip, string mask, bool isEn)
        {
            if (!IsValidIPv4(ip) || !IsValidMask(mask)) return "";
            uint ipInt = IpToInt(ip);
            uint mInt = IpToInt(mask);
            int cidr = MaskToCidr(mask);
            uint net = ipInt & mInt;
            uint bcast = net | (~mInt);
            long usable = (long)(1UL << (32 - cidr)) - 2;
            if (cidr == 31) usable = 2;
            if (cidr == 32) usable = 1;
            uint first = cidr >= 31 ? net : net + 1;
            uint last = cidr >= 31 ? bcast : bcast - 1;
            if (isEn)
                return "Subnet /" + cidr + "  ·  Network: " + IntToIp(net) + "  ·  Range: " + IntToIp(first) + " — " + IntToIp(last) + "  ·  Hosts: " + usable;
            return "Підмережа /" + cidr + "  ·  Мережа: " + IntToIp(net) + "  ·  Діапазон: " + IntToIp(first) + " — " + IntToIp(last) + "  ·  Хостів: " + usable;
        }

        public static string GetClassLabel(string ip, bool isEn)
        {
            string[] p = ip.Trim().Split('.');
            int a = int.Parse(p[0]);
            int b = int.Parse(p[1]);
            string cls = "A";
            if (a >= 128 && a <= 191) cls = "B";
            else if (a >= 192 && a <= 223) cls = "C";
            else if (a >= 224 && a <= 239) cls = "D";
            bool priv = a == 10 || (a == 172 && b >= 16 && b <= 31) || (a == 192 && b == 168);
            if (isEn) return "Class " + cls + " · " + (priv ? "Private (RFC 1918)" : "Public");
            return "Клас " + cls + " · " + (priv ? "Приватна (RFC 1918)" : "Публічна");
        }
    }

    public class TopologyCanvas : Panel
    {
        public bool DarkMode = true;
        public bool IsEn = false;
        public bool Dhcp = false;
        public string Gateway = "";
        public string DnsText = "";
        public string Ip = "";
        public string Mask = "255.255.255.0";
        public string Adapter = "Ethernet";
        public string Workgroup = "WORKGROUP";
        public List<PrinterEntry> Printers = new List<PrinterEntry>();
        public List<LanDeviceRow> Devices = new List<LanDeviceRow>();

        public event Action<string> CopyIpRequested;
        public event Action<string> BrowseSharesRequested;
        public event Action<string, string, int> AddPrinterRequested;
        public event Action<string> OpenWebRequested;

        private class MapItem
        {
            public string Name = "";
            public string Ip = "";
            public string DisplayAddress = "";
            public string Subtitle = "";
            public string Kind = "device";
            public bool OutOfSubnet = false;
            public string WebUrl = "";
            public int PrinterPort = 9100;
            public bool CanAddPrinter = false;
        }

        private class NodeHit
        {
            public Rectangle Bounds;
            public MapItem Item;
        }

        private List<NodeHit> nodeHits = new List<NodeHit>();
        private ContextMenuStrip ctxMenu;
        private ToolTip mapTip;
        private string lastTipText = "";

        public TopologyCanvas()
        {
            DoubleBuffered = true;
            ResizeRedraw = true;
            Cursor = Cursors.Default;
            ctxMenu = new ContextMenuStrip();
            mapTip = new ToolTip();
            this.MouseUp += OnCanvasMouseUp;
            this.MouseMove += OnCanvasMouseMove;
        }

        private List<MapItem> BuildEndpointItems()
        {
            List<MapItem> items = new List<MapItem>();
            HashSet<string> seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);

            string gw = (Gateway ?? "").Trim();
            if (!string.IsNullOrEmpty(gw)) seen.Add(gw);
            string myIp = (Ip ?? "").Trim();
            if (!Dhcp && !string.IsNullOrEmpty(myIp)) seen.Add(myIp);

            // Workstation card always first
            MapItem ws = new MapItem
            {
                Name = IsEn ? "Workstation" : "Робоча станція",
                Ip = Dhcp ? "" : myIp,
                DisplayAddress = Dhcp ? "DHCP" : myIp,
                Subtitle = Adapter + (string.IsNullOrEmpty(Workgroup) ? "" : " · " + Workgroup),
                Kind = "workstation"
            };
            items.Add(ws);

            // Enabled printers
            foreach (var p in Printers)
            {
                if (!p.Enabled) continue;
                string host = (p.Host ?? "").Trim();
                if (string.IsNullOrEmpty(host) || seen.Contains(host)) continue;
                seen.Add(host);
                bool outSub = !Dhcp && SubnetCalc.IsValidIPv4(host) && !SubnetCalc.SameSubnet(host, Ip, Mask);
                string safeHost = Regex.Replace(host, @"[^a-zA-Z0-9._-]", "");
                items.Add(new MapItem
                {
                    Name = string.IsNullOrEmpty(p.Name) ? host : p.Name,
                    Ip = safeHost,
                    DisplayAddress = host + ":" + p.Port,
                    Subtitle = p.Protocol.ToUpper() + (outSub ? (IsEn ? " · Out of subnet" : " · Поза підмережею") : ""),
                    Kind = "printer",
                    OutOfSubnet = outSub,
                    WebUrl = string.IsNullOrEmpty(safeHost) ? "" : ("http://" + safeHost + "/"),
                    PrinterPort = p.Port,
                    CanAddPrinter = false
                });
            }

            // All discovered LAN devices
            foreach (var d in Devices)
            {
                string ip = (d.Ip ?? "").Trim();
                if (string.IsNullOrEmpty(ip) || seen.Contains(ip)) continue;
                seen.Add(ip);
                bool outSub = !Dhcp && SubnetCalc.IsValidIPv4(ip) && !SubnetCalc.SameSubnet(ip, Ip, Mask);
                string safeIp = Regex.Replace(ip, @"[^a-zA-Z0-9._-]", "");
                int pPort = 9100;
                if (d.Ports.Contains("631")) pPort = 631;
                else if (d.Ports.Contains("515")) pPort = 515;
                string sub = d.DeviceType;
                if (d.IsPrinter) sub = pPort == 631 ? "IPP" : (pPort == 515 ? "LPR" : "RAW");
                else if (d.HasSmb) sub = IsEn ? "PC · SMB" : "ПК · SMB";
                string web = "";
                if (d.Ports.Contains("443")) web = "https://" + safeIp + "/";
                else if (d.Ports.Contains("80")) web = "http://" + safeIp + "/";

                items.Add(new MapItem
                {
                    Name = (!string.IsNullOrEmpty(d.Hostname) && d.Hostname != ip) ? d.Hostname : ip,
                    Ip = safeIp,
                    DisplayAddress = d.IsPrinter ? (ip + ":" + pPort) : ip,
                    Subtitle = sub,
                    Kind = d.IsPrinter ? "printer" : "device",
                    OutOfSubnet = outSub,
                    WebUrl = web,
                    PrinterPort = pPort,
                    CanAddPrinter = !d.IsPrinter
                });
            }

            return items;
        }

        public int CalculateRequiredHeight()
        {
            List<MapItem> items = BuildEndpointItems();
            int rows = (items.Count + 3) / 4;
            if (rows < 1) rows = 1;
            return 162 + rows * 96 + 18;
        }

        private void OnCanvasMouseMove(object sender, MouseEventArgs e)
        {
            NodeHit hit = FindHit(e.Location);
            Cursor = hit != null ? Cursors.Hand : Cursors.Default;
            string nextTip = hit != null
                ? (hit.Item.Name + " (" + hit.Item.DisplayAddress + ") — " + (IsEn ? "Right-click for actions" : "Правий клік для меню"))
                : "";
            if (nextTip != lastTipText)
            {
                lastTipText = nextTip;
                mapTip.SetToolTip(this, nextTip);
            }
        }

        private void OnCanvasMouseUp(object sender, MouseEventArgs e)
        {
            if (e.Button != MouseButtons.Right) return;
            NodeHit hit = FindHit(e.Location);
            if (hit == null) return;
            ShowNodeMenu(hit.Item, e.Location);
        }

        private NodeHit FindHit(Point pt)
        {
            for (int i = nodeHits.Count - 1; i >= 0; i--)
            {
                if (nodeHits[i].Bounds.Contains(pt)) return nodeHits[i];
            }
            return null;
        }

        private void ShowNodeMenu(MapItem item, Point loc)
        {
            ctxMenu.Items.Clear();
            Color menuBg = DarkMode ? Color.FromArgb(23, 26, 33) : Color.White;
            Color menuFg = DarkMode ? Color.FromArgb(227, 236, 243) : Color.FromArgb(23, 26, 33);
            Color accentFg = DarkMode ? Color.FromArgb(102, 192, 244) : Color.FromArgb(26, 117, 184);
            ctxMenu.BackColor = menuBg;
            ctxMenu.ForeColor = menuFg;
            ctxMenu.ShowImageMargin = false;

            string ipText = !string.IsNullOrEmpty(item.Ip) ? item.Ip : item.DisplayAddress;
            ToolStripMenuItem hdr = new ToolStripMenuItem(item.Name + "  —  " + ipText);
            hdr.Enabled = false;
            hdr.Font = new Font("Segoe UI", 8.8f, FontStyle.Bold);
            hdr.ForeColor = accentFg;
            ctxMenu.Items.Add(hdr);
            ctxMenu.Items.Add(new ToolStripSeparator());

            if (!string.IsNullOrEmpty(item.Ip))
            {
                string copyVal = item.Ip;
                ToolStripMenuItem miCopy = new ToolStripMenuItem(IsEn ? "Copy IP: " + copyVal : "Копіювати IP: " + copyVal);
                miCopy.ForeColor = menuFg;
                miCopy.Click += (s, e) => { if (CopyIpRequested != null) CopyIpRequested(copyVal); };
                ctxMenu.Items.Add(miCopy);
            }

            if (item.Kind != "dns" && !string.IsNullOrEmpty(item.Ip) && item.Ip != "DHCP")
            {
                string shareIp = item.Ip;
                ToolStripMenuItem miShares = new ToolStripMenuItem(IsEn ? "Network folders & files" : "Мережеві папки та файли");
                miShares.ForeColor = menuFg;
                miShares.Click += (s, e) => { if (BrowseSharesRequested != null) BrowseSharesRequested(shareIp); };
                ctxMenu.Items.Add(miShares);
            }

            if (!string.IsNullOrEmpty(item.WebUrl))
            {
                string url = item.WebUrl;
                ToolStripMenuItem miWeb = new ToolStripMenuItem(IsEn ? "Open in browser (Web)" : "Відкрити у браузері (Web)");
                miWeb.ForeColor = menuFg;
                miWeb.Click += (s, e) => { if (OpenWebRequested != null) OpenWebRequested(url); };
                ctxMenu.Items.Add(miWeb);
            }

            if (item.CanAddPrinter && !string.IsNullOrEmpty(item.Ip))
            {
                string pName = item.Name;
                string pIp = item.Ip;
                int pPort = item.PrinterPort;
                ToolStripMenuItem miPrn = new ToolStripMenuItem(IsEn ? "Add as printer" : "Додати як принтер");
                miPrn.ForeColor = menuFg;
                miPrn.Click += (s, e) => { if (AddPrinterRequested != null) AddPrinterRequested(pName, pIp, pPort); };
                ctxMenu.Items.Add(miPrn);
            }

            ctxMenu.Show(this, loc);
        }

        protected override void OnPaint(PaintEventArgs e)
        {
            Graphics g = e.Graphics;
            g.SmoothingMode = SmoothingMode.AntiAlias;
            g.TextRenderingHint = System.Drawing.Text.TextRenderingHint.ClearTypeGridFit;
            nodeHits.Clear();

            Color bg = DarkMode ? Color.FromArgb(16, 24, 34) : Color.FromArgb(244, 247, 250);
            Color card = DarkMode ? Color.FromArgb(42, 71, 94) : Color.White;
            Color cardBorder = DarkMode ? Color.FromArgb(58, 90, 117) : Color.FromArgb(197, 210, 223);
            Color accent = DarkMode ? Color.FromArgb(102, 192, 244) : Color.FromArgb(26, 117, 184);
            Color dotBlue = DarkMode ? Color.FromArgb(78, 168, 222) : Color.FromArgb(26, 117, 184);
            Color green = DarkMode ? Color.FromArgb(164, 208, 7) : Color.FromArgb(76, 107, 34);
            Color warn = Color.FromArgb(245, 158, 11);
            Color lineCol = DarkMode ? Color.FromArgb(74, 106, 134) : Color.FromArgb(148, 163, 184);
            Color textMain = DarkMode ? Color.White : Color.FromArgb(23, 26, 33);
            Color textMuted = DarkMode ? Color.FromArgb(184, 199, 212) : Color.FromArgb(79, 96, 112);

            g.Clear(bg);
            int w = Math.Max(600, Width);
            int cx = w / 2;

            using (Pen busPen = new Pen(lineCol, 2f))
            {
                // Router / Gateway box at top
                string gwRaw = (Gateway ?? "").Trim();
                string gwDisp = Dhcp ? (string.IsNullOrEmpty(gwRaw) ? "DHCP" : gwRaw) : (string.IsNullOrEmpty(gwRaw) ? (IsEn ? "No gateway" : "Без шлюзу") : gwRaw);
                string gwSafe = Regex.Replace(gwRaw, @"[^a-zA-Z0-9._-]", "");
                Rectangle routerRect = new Rectangle(cx - 115, 16, 230, 56);
                DrawNode(g, routerRect, card, accent, textMain, textMuted,
                    IsEn ? "Router / Gateway" : "Роутер / Шлюз",
                    gwDisp,
                    dotBlue);
                nodeHits.Add(new NodeHit
                {
                    Bounds = routerRect,
                    Item = new MapItem
                    {
                        Name = IsEn ? "Router / Gateway" : "Роутер / Шлюз",
                        Ip = gwSafe,
                        DisplayAddress = gwDisp,
                        Kind = "router",
                        WebUrl = string.IsNullOrEmpty(gwSafe) ? "" : ("http://" + gwSafe + "/")
                    }
                });

                // DNS node to the right
                if (!string.IsNullOrWhiteSpace(DnsText))
                {
                    Rectangle dnsRect = new Rectangle(cx + 155, 22, 154, 44);
                    g.DrawLine(busPen, routerRect.Right, 44, dnsRect.Left, 44);
                    DrawNode(g, dnsRect, card, cardBorder, textMain, textMuted, "DNS", DnsText.Trim(), dotBlue);
                    nodeHits.Add(new NodeHit
                    {
                        Bounds = dnsRect,
                        Item = new MapItem { Name = "DNS", Ip = DnsText.Trim(), DisplayAddress = DnsText.Trim(), Kind = "dns" }
                    });
                }

                // Vertical line to Switch pill
                int busY = 108;
                g.DrawLine(busPen, cx, routerRect.Bottom, cx, busY - 14);

                Rectangle swRect = new Rectangle(cx - 82, busY - 14, 164, 28);
                using (GraphicsPath sp = CardPanel.RoundedRect(swRect, 7))
                using (SolidBrush sb = new SolidBrush(DarkMode ? Color.FromArgb(16, 24, 34) : Color.FromArgb(228, 236, 243)))
                using (Pen spen = new Pen(dotBlue, 1.3f))
                {
                    g.FillPath(sb, sp);
                    g.DrawPath(spen, sp);
                }
                using (Font f = new Font("Segoe UI", 8.8f, FontStyle.Bold))
                using (SolidBrush tb = new SolidBrush(accent))
                {
                    StringFormat sf = new StringFormat { Alignment = StringAlignment.Center, LineAlignment = StringAlignment.Center };
                    g.DrawString(IsEn ? "LAN Switch" : "Комутатор LAN", f, tb, swRect, sf);
                }

                // Endpoint rows (4 cards per row max so nothing overlaps)
                List<MapItem> items = BuildEndpointItems();
                int perRow = 4;
                int rowCount = (items.Count + perRow - 1) / perRow;
                int prevBusBottomY = swRect.Bottom;

                for (int r = 0; r < rowCount; r++)
                {
                    int rowStart = r * perRow;
                    int countInRow = Math.Min(perRow, items.Count - rowStart);
                    int nodeY = 158 + r * 96;
                    int rowBusY = nodeY - 18;
                    int cardW = Math.Min(178, Math.Max(138, (w - 60 - (countInRow - 1) * 16) / countInRow));
                    int totalW = countInRow * cardW + (countInRow - 1) * 16;
                    int firstCenter = cx - totalW / 2 + cardW / 2;
                    int step = cardW + 16;

                    g.DrawLine(busPen, cx, prevBusBottomY, cx, rowBusY);
                    if (countInRow > 1)
                        g.DrawLine(busPen, firstCenter, rowBusY, firstCenter + (countInRow - 1) * step, rowBusY);

                    for (int c = 0; c < countInRow; c++)
                    {
                        MapItem it = items[rowStart + c];
                        int nx = firstCenter + c * step;
                        bool isWs = it.Kind == "workstation";
                        Color nBorder = isWs ? green : (it.OutOfSubnet ? warn : cardBorder);
                        Color nDot = isWs ? green : (it.OutOfSubnet ? warn : dotBlue);

                        using (Pen pPen = new Pen(it.OutOfSubnet ? warn : lineCol, 2f))
                        {
                            if (it.OutOfSubnet) pPen.DashStyle = DashStyle.Dash;
                            g.DrawLine(pPen, nx, rowBusY, nx, nodeY);
                        }

                        Rectangle nRect = new Rectangle(nx - cardW / 2, nodeY, cardW, 74);
                        string shortTitle = it.Name.Length > 20 ? it.Name.Substring(0, 19) + "…" : it.Name;
                        DrawNode(g, nRect, card, nBorder, textMain, textMuted,
                            shortTitle,
                            it.DisplayAddress + "\n" + it.Subtitle,
                            nDot);
                        nodeHits.Add(new NodeHit { Bounds = nRect, Item = it });
                    }
                    prevBusBottomY = rowBusY;
                }
            }
        }

        private void DrawNode(Graphics g, Rectangle r, Color fill, Color border, Color textMain, Color textMuted, string title, string sub, Color dotColor)
        {
            using (GraphicsPath path = CardPanel.RoundedRect(r, 9))
            using (SolidBrush br = new SolidBrush(fill))
            using (Pen pen = new Pen(border, 1.5f))
            {
                g.FillPath(br, path);
                g.DrawPath(pen, path);
            }
            using (SolidBrush db = new SolidBrush(dotColor))
            {
                g.FillEllipse(db, r.X + 11, r.Y + 12, 7, 7);
            }
            using (Font ft = new Font("Segoe UI", 8.8f, FontStyle.Bold))
            using (Font fs = new Font("Consolas", 7.8f))
            using (SolidBrush bt = new SolidBrush(textMain))
            using (SolidBrush bs = new SolidBrush(textMuted))
            {
                g.DrawString(title, ft, bt, r.X + 23, r.Y + 8);
                g.DrawString(sub, fs, bs, new RectangleF(r.X + 11, r.Y + 30, r.Width - 20, r.Height - 33));
            }
        }
    }

    public class AddPrinterDialog : Form
    {
        public PrinterEntry Result;
        private TextBox txtName, txtLoc, txtHost, txtPort, txtQueue, txtDriver;
        private ComboBox cmbProto;
        private CheckBox chkDef, chkWu;

        public AddPrinterDialog(PrinterEntry existing, bool dark, bool isEn)
        {
            Color bg = dark ? Color.FromArgb(27, 40, 56) : Color.FromArgb(232, 238, 243);
            Color inp = dark ? Color.FromArgb(16, 24, 34) : Color.White;
            Color fg = dark ? Color.White : Color.FromArgb(23, 26, 33);
            Color muted = dark ? Color.FromArgb(184, 199, 212) : Color.FromArgb(79, 96, 112);

            Text = existing == null ? (isEn ? "New Network Printer" : "Новий мережевий принтер") : (isEn ? "Edit Printer" : "Редагування принтера");
            Size = new Size(460, 420);
            FormBorderStyle = FormBorderStyle.FixedDialog;
            MaximizeBox = false;
            MinimizeBox = false;
            StartPosition = FormStartPosition.CenterParent;
            BackColor = bg;
            ForeColor = fg;
            Font = new Font("Segoe UI", 9f);

            int y = 16;
            txtName = AddField(isEn ? "Printer name" : "Назва принтера", existing != null ? existing.Name : "", ref y, inp, fg, muted);
            txtLoc = AddField(isEn ? "Location (optional)" : "Розташування (необов'язково)", existing != null ? existing.Location : "", ref y, inp, fg, muted);

            Controls.Add(new Label { Text = isEn ? "IP address or host" : "IP-адреса або хост", ForeColor = muted, Location = new Point(20, y), AutoSize = true });
            Controls.Add(new Label { Text = isEn ? "Protocol" : "Протокол", ForeColor = muted, Location = new Point(235, y), AutoSize = true });
            Controls.Add(new Label { Text = isEn ? "Port" : "Порт", ForeColor = muted, Location = new Point(350, y), AutoSize = true });
            y += 18;
            txtHost = new TextBox { Text = existing != null ? existing.Host : "192.168.1.210", Location = new Point(20, y), Size = new Size(205, 25), BackColor = inp, ForeColor = fg, BorderStyle = BorderStyle.FixedSingle };
            cmbProto = new ComboBox { DropDownStyle = ComboBoxStyle.DropDownList, Location = new Point(235, y), Size = new Size(105, 25), BackColor = inp, ForeColor = fg };
            cmbProto.Items.AddRange(new object[] { "raw", "ipp", "lpr", "smb" });
            cmbProto.SelectedItem = existing != null ? existing.Protocol : "raw";
            txtPort = new TextBox { Text = (existing != null ? existing.Port : 9100).ToString(), Location = new Point(350, y), Size = new Size(72, 25), BackColor = inp, ForeColor = fg, BorderStyle = BorderStyle.FixedSingle };
            cmbProto.SelectedIndexChanged += (s, e) =>
            {
                string pr = cmbProto.SelectedItem.ToString();
                txtPort.Text = pr == "ipp" ? "631" : (pr == "lpr" ? "515" : (pr == "smb" ? "445" : "9100"));
            };
            Controls.AddRange(new Control[] { txtHost, cmbProto, txtPort });
            y += 34;

            txtQueue = AddField(isEn ? "Queue / Share name (optional)" : "Черга / Спільний ресурс (необов'язково)", existing != null ? existing.Queue : "", ref y, inp, fg, muted);
            txtDriver = AddField(isEn ? "Driver" : "Драйвер", existing != null ? existing.Driver : "Microsoft IPP Class Driver", ref y, inp, fg, muted);

            chkDef = new CheckBox { Text = isEn ? "Set as default printer" : "Встановити за замовчуванням", Checked = existing != null && existing.IsDefault, Location = new Point(20, y), AutoSize = true, ForeColor = fg };
            y += 24;
            chkWu = new CheckBox { Text = isEn ? "Fetch driver from Windows Update automatically" : "Автоматично підтягувати драйвер з Windows Update", Checked = existing == null || existing.UseWindowsUpdate, Location = new Point(20, y), AutoSize = true, ForeColor = fg };
            Controls.AddRange(new Control[] { chkDef, chkWu });
            y += 36;

            Button btnCancel = new Button { Text = isEn ? "Cancel" : "Скасувати", Location = new Point(216, y), Size = new Size(96, 32), FlatStyle = FlatStyle.Flat, BackColor = inp, ForeColor = fg };
            btnCancel.Click += (s, e) => { DialogResult = DialogResult.Cancel; Close(); };
            Button btnOk = new Button { Text = isEn ? "Save" : "Зберегти", Location = new Point(322, y), Size = new Size(100, 32), FlatStyle = FlatStyle.Flat, BackColor = Color.FromArgb(26, 159, 255), ForeColor = Color.White };
            btnOk.FlatAppearance.BorderSize = 0;
            btnOk.Click += (s, e) =>
            {
                if (string.IsNullOrWhiteSpace(txtName.Text) || string.IsNullOrWhiteSpace(txtHost.Text))
                {
                    MessageBox.Show(isEn ? "Please fill printer name and host/IP." : "Вкажіть назву та IP-адресу принтера.", "Network Master", MessageBoxButtons.OK, MessageBoxIcon.Warning);
                    return;
                }
                int portNum;
                if (!int.TryParse(txtPort.Text, out portNum) || portNum < 1 || portNum > 65535) portNum = 9100;
                Result = new PrinterEntry
                {
                    Name = txtName.Text.Trim(),
                    Location = txtLoc.Text.Trim(),
                    Host = txtHost.Text.Trim(),
                    Protocol = cmbProto.SelectedItem.ToString(),
                    Port = portNum,
                    Queue = txtQueue.Text.Trim(),
                    Driver = string.IsNullOrWhiteSpace(txtDriver.Text) ? "Microsoft IPP Class Driver" : txtDriver.Text.Trim(),
                    IsDefault = chkDef.Checked,
                    UseWindowsUpdate = chkWu.Checked,
                    Enabled = existing == null || existing.Enabled
                };
                DialogResult = DialogResult.OK;
                Close();
            };
            Controls.AddRange(new Control[] { btnCancel, btnOk });
        }

        private TextBox AddField(string label, string val, ref int y, Color inp, Color fg, Color muted)
        {
            Controls.Add(new Label { Text = label, ForeColor = muted, Location = new Point(20, y), AutoSize = true });
            y += 18;
            TextBox tb = new TextBox { Text = val, Location = new Point(20, y), Size = new Size(402, 25), BackColor = inp, ForeColor = fg, BorderStyle = BorderStyle.FixedSingle };
            Controls.Add(tb);
            y += 34;
            return tb;
        }
    }

    public class MainForm : Form
    {
        private const string AppName = "Network Master";
        private const string AppVersion = "1.0.10";
        private const string AppAuthor = "Developed by Artem Leonidovych";
        private const string UpdateApi = "https://api.github.com/repos/ArtemLeonidovich/Network-Master/releases/latest";
        private const string LogoBase64 = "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";
        private const string IconIcoBase64 = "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CP85GQj/OBgI/zcYB/83GAf/NxgH/zcYB/83GAf/NhgH/zYYB/82Fwf/NhcH/zYXB/82Fwf/NhcH/zYXB/82Fwf/NhcH/zYXB/82Fwf/NhcH/zUXB/81Fwf/NRcH/zYXB/81Fwb/ORoJ/6BbUv/khoK14oWBDuWHg1PQeXT1Wy4e/z0bCP8+HAn/PhwJ/z8cCf8/HAn/PhwJ/z4bCf89Gwn/PRoJ/zwaCP88Ggj/OxoJ/zsaCf87Ggn/OhoJ/zoaCf86GQj/ORkI/zkZCP85GQj/ORkI/zkZCP85GQj/ORkI/zkZCP85GQj/ORkI/zkZCP85GAj/ORgI/zgYCP84GQj/OBgI/zcYCP83GAf/NxgH/zYXB/82Fwf/NhgH/zYYB/82GAf/NhcH/zYYB/82GAf/NhcH/zYXB/82GAf/NhcH/zYXB/82Fwf/NhcH/zYXB/81Fwf/NRcH/zUXB/81Fwf/NRcH/zIWBf9bLyH/1Hx38eWHg0fmiISYrmNa/0IeDP8/HAn/PxwJ/z8cCf8/HAn/PxwJ/z4cCf8+Gwn/PhsJ/z0bCf88Ggj/OxoJ/zoaCf86GQj/ORkI/zgZCP84GQj/OBkI/zkZCP85GQj/ORkI/zkZCP85GQj/ORkI/zoZCP86GQj/ORkI/zkZCP85GQj/ORkI/zgYCP84GAj/NxgI/zcYB/82Fwf/NRcH/zUXBv81Fwb/NRcG/zUXBv81Fwf/NhcH/zYXB/82GAf/NhgH/zYYB/82GAf/NhcH/zYXB/82Fwf/NhcH/zYXB/82Fwf/NhcH/zUXB/81Fwf/NRcH/zUXB/81Fwb/PBwM/7NnYP/miISP5IaCy5BQRP8+Gwj/PxsJ/z4bCf8+Gwn/PhsK/z4bCf8+Gwn/PhsJ/z4bCf89Gwn/PBoJ/zoZCP85GQf/ORkH/zgZB/84GAf/OBgH/zcYB/83GAf/OBgH/zkZCP85GQj/ORkI/zkZCP85GQj/ORkI/zkYCP84GAj/OBgI/zgYCP83GAf/NRcH/zQWB/80Fgb/NBcG/zYYB/81Fwf/NRcG/zUXB/80Fwb/NBYG/zUXB/81Fwf/NhcH/zYYB/83GAf/NhgH/zYXB/81Fwf/NhcH/zUXB/82Fwf/NhcH/zYXB/80Fgf/MxYG/zMVBv8zFQb/NRcG/zUXBv+SUkj/5YeDw+KFgeGBRzr/OhoJ/zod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";
        private Image appLogoImage;
        private Icon appIconBig;
        private Icon appIconSmall;

        [DllImport("user32.dll", CharSet = CharSet.Auto)]
        private static extern IntPtr SendMessage(IntPtr hWnd, int msg, IntPtr wParam, IntPtr lParam);
        private const int WM_SETICON = 0x0080;
        private const int ICON_SMALL = 0;
        private const int ICON_BIG = 1;

        private bool darkMode = true;
        private bool isEn = false;
        private string targetOS = "windows";
        private string activeSection = "network";
        private string scriptFormat = "ps1";
        private string scriptMode = "apply";
        private string printerProtoFilter = "all";
        private string latestExeUrl = "";
        private string latestVersion = "";
        private string latestExeName = "NetworkMaster v" + "1.0.10" + ".exe";
        private bool routerUnlocked = false;
        private string currentShareRoot = "";
        private string currentBrowsePath = "";
        private List<LanDeviceRow> lanDevices = new List<LanDeviceRow>();
        private List<ShareRow> lanShares = new List<ShareRow>();

        private List<PrinterEntry> printers = new List<PrinterEntry>
        {
        new PrinterEntry { Name = "Бухгалтерія HP LaserJet", Location = "Кімната 204", Host = "192.168.10.201", Port = 9100, Protocol = "raw", Queue = "", Driver = "HP Universal Printing PCL 6", IsDefault = true, UseWindowsUpdate = true, Enabled = true },
        new PrinterEntry { Name = "Рецепція Canon i-SENSYS", Location = "1 поверх, рецепція", Host = "192.168.10.202", Port = 631, Protocol = "ipp", Queue = "ipp/print", Driver = "Microsoft IPP Class Driver", IsDefault = false, UseWindowsUpdate = true, Enabled = true },
        new PrinterEntry { Name = "Склад Етикетки TSC", Location = "Склад №2", Host = "192.168.10.215", Port = 9100, Protocol = "raw", Queue = "", Driver = "Generic / Text Only", IsDefault = false, UseWindowsUpdate = true, Enabled = false }
        };
        private List<HostRow> hosts = new List<HostRow>
        {
        new HostRow { Ip = "192.168.10.10", Hostname = "fileserver.local", Comment = "Файловий сервер" }
        };
        private List<SavedProfile> profiles = new List<SavedProfile>();

        // Theme colors
        private Color cChrome, cCanvas, cCard, cCardBorder, cInput, cText, cTextMuted, cAccent, cPrimary, cGreen, cNavActive;

        // Shell controls
        private Panel sidebar, topBar, pageHeader, contentHost, logoBox;
        private Label lblBrandSub, lblBreadcrumb, lblPageTitle, lblPageSubtitle, lblPageMeta;
        private Button btnLangUa, btnLangEn, btnTheme, btnQuickDownload;
        private Button btnOsWin, btnOsLinux, btnOsMac;
        private Dictionary<string, Button> navButtons = new Dictionary<string, Button>();
        private ListBox lstProfiles;
        private Label lblProfilesTitle;
        private Button btnProfSave, btnProfDel;

        // View panels
        private Panel pnlNetwork, pnlPrinters, pnlDevices, pnlRouter, pnlScript, pnlTopology, pnlGuide, pnlUpdates;

        // Devices & Shares controls
        private TextBox txtScanPrefix, txtShareHost, txtCurrentPath, txtDevStatus;
        private DataGridView gridDevices, gridFiles;
        private ListBox lstShares;
        private Button btnScanLan, btnListShares, btnBrowseUp, btnOpenExplorer, btnCopyUnc, btnDevAddPrinter, btnDevOpenWeb;

        // Router controls (credentials held in memory only)
        private TextBox txtRouterIp, txtRouterPort, txtRouterLogin, txtRouterPass, txtRouterScript;
        private ComboBox cmbRouterVendor, cmbRouterProto, cmbRouterSec;
        private TextBox txtRwSsid24, txtRwSsid5, txtRwWifiPass, txtRwLanIp, txtRwLanMask, txtRwDhcpStart, txtRwDhcpEnd, txtRwDns1, txtRwDns2;
        private CheckBox chkRwDhcp, chkRwUpnp, chkRwRemote, chkRwHideSsid, chkRwIncludePass;
        private Button btnRouterUnlock, btnRouterLock, btnRouterTest, btnRouterWeb, btnRouterCopy, btnRouterSave;
        private Label lblRouterStatus;
        private Panel pnlRouterLockedBody;

        // Network controls
        private Panel netMapScroll, topoScroll;
        private TopologyCanvas netMapCanvas;
        private Label lblNetMapTitle;
        private Button btnNetMapScan;
        private TextBox txtAdapter, txtWorkgroup, txtIp, txtMask, txtGw, txtDns1, txtDns2, txtNetLog;
        private ComboBox cmbCidr;
        private Button btnModeStatic, btnModeDhcp, btnAutoDetect, btnApplyNet, btnRollbackNet;
        private Label lblSubnetSummary;
        private CheckBox chkAutoDetect, chkPrinterPerms, chkPrivateProf, chkFirewall, chkSpooler, chkFlushDns, chkVerifyPing, chkWinsock;
        private bool ipDhcp = false;

        // Printers controls
        private TextBox txtPrinterSearch;
        private DataGridView gridPrinters;
        private Label lblPrinterCount;
        private Button btnScanPrinters, btnAddPrinter, btnEditPrinter, btnDelPrinter, btnDefaultPrinter, btnInstallPrinters;

        // Script controls
        private TextBox txtScriptPreview;
        private Button btnScrApply, btnScrRollback, btnScrPs1, btnScrBat, btnScrCopy, btnScrSave, btnScrRun;
        private Label lblScrMeta;

        // Topology controls
        private TopologyCanvas topoCanvas;
        private TextBox txtCalcIp, txtCalcMask;
        private Label lblCalcResult;

        // Guide controls
        private TextBox txtGuideBody;

        // Updates controls
        private Button btnDownloadExe, btnCheckUpdates, btnUpdateApp;
        private CheckBox chkAutoCheck;
        private Label lblUpdateStatus, lblExeNotice;
        private TextBox txtChangelog;

        private string ProfilesPath
        {
            get
            {
                string dir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), "NetworkMaster");
                if (!Directory.Exists(dir)) Directory.CreateDirectory(dir);
                return Path.Combine(dir, "profiles.txt");
            }
        }

        public MainForm()
        {
            DoubleBuffered = true;
            Text = AppName + " v" + AppVersion;
            ShowIcon = true;
            ShowInTaskbar = true;
            Size = new Size(1220, 790);
            MinimumSize = new Size(1020, 680);
            StartPosition = FormStartPosition.CenterScreen;
            Font = new Font("Segoe UI", 9.2f);

            LoadAppLogo();
            LoadProfiles();
            BuildShell();
            BuildNetworkView();
            BuildPrintersView();
            BuildDevicesView();
            BuildRouterView();
            BuildScriptView();
            BuildTopologyView();
            BuildGuideView();
            BuildUpdatesView();

            ApplyTheme();
            ApplyLanguage();
            SwitchSection("network");
            UpdateSubnetLabel();
            RefreshPrintersGrid();
            RefreshTopology();
            RefreshScript();
            RefreshRouterScript();
            AppendLog(AppName + " v" + AppVersion + " — " + AppAuthor);
            DetectActiveNetwork(true);
        }

        protected override void OnHandleCreated(EventArgs e)
        {
            base.OnHandleCreated(e);
            ApplyWindowIcons();
        }

        protected override void OnShown(EventArgs e)
        {
            base.OnShown(e);
            ApplyWindowIcons();
        }

        private void ComputeThemeColors()
        {
            if (darkMode)
            {
                cChrome = Color.FromArgb(23, 26, 33);
                cCanvas = Color.FromArgb(27, 40, 56);
                cCard = Color.FromArgb(35, 58, 78);
                cCardBorder = Color.FromArgb(58, 90, 117);
                cInput = Color.FromArgb(16, 24, 34);
                cText = Color.FromArgb(199, 213, 224);
                cTextMuted = Color.FromArgb(143, 152, 160);
                cAccent = Color.FromArgb(102, 192, 244);
                cPrimary = Color.FromArgb(26, 159, 255);
                cGreen = Color.FromArgb(92, 126, 16);
                cNavActive = Color.FromArgb(42, 71, 94);
            }
            else
            {
                cChrome = Color.FromArgb(244, 247, 250);
                cCanvas = Color.FromArgb(232, 238, 243);
                cCard = Color.White;
                cCardBorder = Color.FromArgb(197, 210, 223);
                cInput = Color.FromArgb(244, 247, 250);
                cText = Color.FromArgb(23, 26, 33);
                cTextMuted = Color.FromArgb(79, 96, 112);
                cAccent = Color.FromArgb(26, 117, 184);
                cPrimary = Color.FromArgb(26, 130, 220);
                cGreen = Color.FromArgb(76, 107, 34);
                cNavActive = Color.FromArgb(215, 226, 236);
            }
        }

        private Bitmap MakeFlagBitmap(bool ukraine)
        {
            Bitmap bmp = new Bitmap(18, 12);
            using (Graphics g = Graphics.FromImage(bmp))
            {
                if (ukraine)
                {
                    g.FillRectangle(new SolidBrush(Color.FromArgb(0, 87, 183)), 0, 0, 18, 6);
                    g.FillRectangle(new SolidBrush(Color.FromArgb(255, 215, 0)), 0, 6, 18, 6);
                }
                else
                {
                    g.FillRectangle(new SolidBrush(Color.FromArgb(1, 33, 105)), 0, 0, 18, 12);
                    using (Pen wp = new Pen(Color.White, 2.2f))
                    {
                        g.DrawLine(wp, 0, 0, 18, 12);
                        g.DrawLine(wp, 18, 0, 0, 12);
                        g.DrawLine(wp, 9, 0, 9, 12);
                        g.DrawLine(wp, 0, 6, 18, 6);
                    }
                    using (Pen rp = new Pen(Color.FromArgb(200, 16, 46), 1.3f))
                    {
                        g.DrawLine(rp, 9, 0, 9, 12);
                        g.DrawLine(rp, 0, 6, 18, 6);
                    }
                }
            }
            return bmp;
        }

        private void BuildShell()
        {
            // Left Sidebar
            sidebar = new Panel { Dock = DockStyle.Left, Width = 252 };
            Controls.Add(sidebar);

            logoBox = new Panel { Location = new Point(18, 18), Size = new Size(34, 34), BackColor = Color.Transparent };
            logoBox.Paint += (s, e) =>
            {
                e.Graphics.SmoothingMode = SmoothingMode.AntiAlias;
                e.Graphics.InterpolationMode = InterpolationMode.HighQualityBicubic;
                e.Graphics.PixelOffsetMode = PixelOffsetMode.HighQuality;
                if (appLogoImage != null)
                {
                    e.Graphics.DrawImage(appLogoImage, new Rectangle(0, 0, 34, 34));
                }
            };
            sidebar.Controls.Add(logoBox);

            Label lblBrand = new Label { Text = AppName, Font = new Font("Segoe UI", 12f, FontStyle.Bold), Location = new Point(60, 16), AutoSize = true, Tag = "title" };
            lblBrandSub = new Label { Text = "v" + AppVersion + " · Portable", Font = new Font("Consolas", 8f), Location = new Point(61, 38), AutoSize = true, Tag = "accent" };
            Label lblAuthorSide = new Label { Text = AppAuthor, Font = new Font("Segoe UI", 7.4f), Location = new Point(18, 58), AutoSize = true, Tag = "muted" };
            sidebar.Controls.AddRange(new Control[] { lblBrand, lblBrandSub, lblAuthorSide });

            string[] keys = new string[] { "network", "printers", "devices", "router", "script", "topology", "guide", "updates" };
            int ny = 84;
            foreach (string k in keys)
            {
                string key = k;
                Button nb = new Button
                {
                    Location = new Point(12, ny),
                    Size = new Size(228, 33),
                    FlatStyle = FlatStyle.Flat,
                    TextAlign = ContentAlignment.MiddleLeft,
                    Padding = new Padding(12, 0, 8, 0),
                    Font = new Font("Segoe UI", 9f, FontStyle.Bold),
                    Cursor = Cursors.Hand
                };
                nb.FlatAppearance.BorderSize = 0;
                nb.Click += (s, e) => SwitchSection(key);
                sidebar.Controls.Add(nb);
                navButtons[key] = nb;
                ny += 35;
            }

            // Saved profiles area at bottom
            lblProfilesTitle = new Label { Location = new Point(18, 378), AutoSize = true, Font = new Font("Segoe UI", 8.5f, FontStyle.Bold), Tag = "muted" };
            btnProfSave = new Button { Location = new Point(14, 400), Size = new Size(110, 28), FlatStyle = FlatStyle.Flat, Cursor = Cursors.Hand, Font = new Font("Segoe UI", 8.2f) };
            btnProfSave.Click += (s, e) => SaveCurrentProfile();
            btnProfDel = new Button { Location = new Point(128, 400), Size = new Size(110, 28), FlatStyle = FlatStyle.Flat, Cursor = Cursors.Hand, Font = new Font("Segoe UI", 8.2f) };
            btnProfDel.Click += (s, e) => DeleteSelectedProfile();

            lstProfiles = new ListBox
            {
                Location = new Point(14, 434),
                Size = new Size(224, 146),
                BorderStyle = BorderStyle.FixedSingle,
                Anchor = AnchorStyles.Top | AnchorStyles.Bottom | AnchorStyles.Left,
                Font = new Font("Segoe UI", 8.6f)
            };
            lstProfiles.DoubleClick += (s, e) => LoadSelectedProfile();
            RefreshProfilesList();
            sidebar.Controls.AddRange(new Control[] { lblProfilesTitle, btnProfSave, btnProfDel, lstProfiles });

            // Right main area container
            Panel rightHost = new Panel { Dock = DockStyle.Fill };
            Controls.Add(rightHost);
            rightHost.BringToFront();

            // Top header bar
            topBar = new Panel { Dock = DockStyle.Top, Height = 60 };
            rightHost.Controls.Add(topBar);

            lblBreadcrumb = new Label { Location = new Point(24, 20), AutoSize = true, Font = new Font("Segoe UI", 9.8f, FontStyle.Bold) };
            topBar.Controls.Add(lblBreadcrumb);

            btnLangUa = new Button
            {
                Text = " UA",
                Image = MakeFlagBitmap(true),
                ImageAlign = ContentAlignment.MiddleLeft,
                TextImageRelation = TextImageRelation.ImageBeforeText,
                Size = new Size(58, 32),
                FlatStyle = FlatStyle.Flat,
                Cursor = Cursors.Hand,
                Font = new Font("Segoe UI", 8.2f, FontStyle.Bold),
                Anchor = AnchorStyles.Top | AnchorStyles.Right
            };
            btnLangUa.Click += (s, e) => { isEn = false; ApplyLanguage(); ApplyTheme(); RefreshAllDynamic(); };

            btnLangEn = new Button
            {
                Text = " EN",
                Image = MakeFlagBitmap(false),
                ImageAlign = ContentAlignment.MiddleLeft,
                TextImageRelation = TextImageRelation.ImageBeforeText,
                Size = new Size(58, 32),
                FlatStyle = FlatStyle.Flat,
                Cursor = Cursors.Hand,
                Font = new Font("Segoe UI", 8.2f, FontStyle.Bold),
                Anchor = AnchorStyles.Top | AnchorStyles.Right
            };
            btnLangEn.Click += (s, e) => { isEn = true; ApplyLanguage(); ApplyTheme(); RefreshAllDynamic(); };

            btnTheme = new Button
            {
                Size = new Size(82, 32),
                FlatStyle = FlatStyle.Flat,
                Cursor = Cursors.Hand,
                Font = new Font("Segoe UI", 8.5f, FontStyle.Bold),
                Anchor = AnchorStyles.Top | AnchorStyles.Right
            };
            btnTheme.Click += (s, e) => { darkMode = !darkMode; ApplyTheme(); ApplyLanguage(); RefreshTopology(); };

            btnQuickDownload = new Button
            {
                Size = new Size(160, 32),
                FlatStyle = FlatStyle.Flat,
                Cursor = Cursors.Hand,
                Font = new Font("Segoe UI", 8.5f, FontStyle.Bold),
                Anchor = AnchorStyles.Top | AnchorStyles.Right
            };
            btnQuickDownload.FlatAppearance.BorderSize = 0;
            btnQuickDownload.Click += (s, e) => SaveGeneratedScript();

            topBar.Controls.AddRange(new Control[] { btnLangUa, btnLangEn, btnTheme, btnQuickDownload });
            topBar.Resize += (s, e) => LayoutTopBar();

            // Page header strip with OS switcher
            pageHeader = new Panel { Dock = DockStyle.Top, Height = 92 };
            rightHost.Controls.Add(pageHeader);
            pageHeader.BringToFront();

            lblPageTitle = new Label { Location = new Point(24, 14), AutoSize = true, Font = new Font("Segoe UI", 16f, FontStyle.Bold), Tag = "title" };
            lblPageSubtitle = new Label { Location = new Point(26, 44), AutoSize = true, Font = new Font("Segoe UI", 9.2f), Tag = "muted" };
            lblPageMeta = new Label { Location = new Point(26, 66), AutoSize = true, Font = new Font("Consolas", 8.4f), Tag = "accent" };

            btnOsWin = MakeOsBtn("Windows");
            btnOsLinux = MakeOsBtn("Linux");
            btnOsMac = MakeOsBtn("macOS");
            pageHeader.Controls.AddRange(new Control[] { lblPageTitle, lblPageSubtitle, lblPageMeta, btnOsWin, btnOsLinux, btnOsMac });
            pageHeader.Resize += (s, e) => LayoutPageHeader();

            // Content host
            contentHost = new Panel { Dock = DockStyle.Fill, Padding = new Padding(20, 12, 20, 16) };
            rightHost.Controls.Add(contentHost);
            contentHost.BringToFront();

            LayoutTopBar();
            LayoutPageHeader();
        }

        private Button MakeOsBtn(string label)
        {
            string osKey = label.ToLowerInvariant();
            Button b = new Button
            {
                Text = label,
                Size = new Size(76, 30),
                FlatStyle = FlatStyle.Flat,
                Font = new Font("Segoe UI", 8.5f, FontStyle.Bold),
                Cursor = Cursors.Hand,
                Anchor = AnchorStyles.Top | AnchorStyles.Right
            };
            b.Click += (s, e) =>
            {
                targetOS = osKey;
                if (targetOS != "windows") scriptFormat = "sh";
                else if (scriptFormat == "sh") scriptFormat = "ps1";
                UpdateOsButtons();
                RefreshScript();
                RefreshGuide();
            };
            return b;
        }

        private void LayoutTopBar()
        {
            int right = topBar.ClientSize.Width - 20;
            btnQuickDownload.Location = new Point(right - btnQuickDownload.Width, 14);
            right = btnQuickDownload.Left - 10;
            btnTheme.Location = new Point(right - btnTheme.Width, 14);
            right = btnTheme.Left - 10;
            btnLangEn.Location = new Point(right - btnLangEn.Width, 14);
            right = btnLangEn.Left - 2;
            btnLangUa.Location = new Point(right - btnLangUa.Width, 14);
        }

        private void LayoutPageHeader()
        {
            int right = pageHeader.ClientSize.Width - 24;
            btnOsMac.Location = new Point(right - btnOsMac.Width, 30);
            btnOsLinux.Location = new Point(btnOsMac.Left - btnOsLinux.Width - 4, 30);
            btnOsWin.Location = new Point(btnOsLinux.Left - btnOsWin.Width - 4, 30);
        }

        private void BuildNetworkView()
        {
            pnlNetwork = new Panel { Dock = DockStyle.Fill, AutoScroll = true };
            contentHost.Controls.Add(pnlNetwork);

            // Connected devices map card at top of Network tab
            CardPanel cardMap = new CardPanel { Location = new Point(4, 4), Size = new Size(884, 304), Anchor = AnchorStyles.Top | AnchorStyles.Left | AnchorStyles.Right };
            lblNetMapTitle = new Label { Text = "Підключені пристрої мережі (правий клік — IP і папки)", Location = new Point(16, 12), AutoSize = true, Font = new Font("Segoe UI", 9.6f, FontStyle.Bold), Tag = "title" };
            btnNetMapScan = new Button { Text = "Сканувати пристрої", Location = new Point(706, 8), Size = new Size(162, 28), FlatStyle = FlatStyle.Flat, Cursor = Cursors.Hand, Font = new Font("Segoe UI", 8.2f, FontStyle.Bold), Anchor = AnchorStyles.Top | AnchorStyles.Right };
            btnNetMapScan.Click += async (s, e) => { await ScanLanDevicesAsync(); };
            netMapScroll = new Panel { Location = new Point(10, 42), Size = new Size(864, 252), AutoScroll = true, Anchor = AnchorStyles.Top | AnchorStyles.Left | AnchorStyles.Right };
            netMapCanvas = new TopologyCanvas { Location = Point.Empty, Size = new Size(846, 250) };
            WireTopologyEvents(netMapCanvas);
            netMapScroll.Controls.Add(netMapCanvas);
            netMapScroll.Resize += (s, e) => { if (netMapCanvas != null) netMapCanvas.Width = Math.Max(640, netMapScroll.ClientSize.Width - 2); };
            cardMap.Controls.AddRange(new Control[] { lblNetMapTitle, btnNetMapScan, netMapScroll });
            pnlNetwork.Controls.Add(cardMap);

            int yOff = 320;

            // Quick templates row
            string[,] presets = new string[,]
            {
                { "Офісна статика", "192.168.10.50/24", "192.168.10.50", "255.255.255.0", "192.168.10.1", "1.1.1.1", "8.8.8.8", "0" },
                { "Дім (DHCP)", "Автоматична IP", "192.168.1.50", "255.255.255.0", "192.168.1.1", "1.1.1.1", "1.0.0.1", "1" },
                { "Корпоративна 10.x", "10.0.1.25/24", "10.0.1.25", "255.255.255.0", "10.0.1.1", "9.9.9.9", "1.1.1.1", "0" },
                { "Малий офіс", "192.168.1.100/24", "192.168.1.100", "255.255.255.0", "192.168.1.1", "8.8.8.8", "8.8.4.4", "0" }
            };
            for (int i = 0; i < 4; i++)
            {
                int idx = i;
                CardPanel cp = new CardPanel { Location = new Point(4 + i * 224, yOff), Size = new Size(212, 58), Cursor = Cursors.Hand };
                Label lt = new Label { Text = presets[idx, 0], Location = new Point(12, 10), AutoSize = true, Font = new Font("Segoe UI", 9.2f, FontStyle.Bold), Tag = "title" };
                Label ls = new Label { Text = presets[idx, 1], Location = new Point(12, 32), AutoSize = true, Font = new Font("Consolas", 8.2f), Tag = "muted" };
                EventHandler applyPreset = (s, e) =>
                {
                    ipDhcp = presets[idx, 7] == "1";
                    txtIp.Text = presets[idx, 2];
                    txtMask.Text = presets[idx, 3];
                    txtGw.Text = presets[idx, 4];
                    txtDns1.Text = presets[idx, 5];
                    txtDns2.Text = presets[idx, 6];
                    UpdateIpModeUI();
                    UpdateSubnetLabel();
                    RefreshScript();
                    RefreshTopology();
                };
                cp.Click += applyPreset;
                lt.Click += applyPreset;
                ls.Click += applyPreset;
                cp.Controls.AddRange(new Control[] { lt, ls });
                pnlNetwork.Controls.Add(cp);
            }

            // IPv4 card
            CardPanel cardNet = new CardPanel { Location = new Point(4, yOff + 70), Size = new Size(884, 212), Anchor = AnchorStyles.Top | AnchorStyles.Left | AnchorStyles.Right };
            pnlNetwork.Controls.Add(cardNet);

            Label lNetTitle = new Label { Text = "IPv4 Interface Settings", Location = new Point(18, 14), AutoSize = true, Font = new Font("Segoe UI", 10.5f, FontStyle.Bold), Tag = "title" };
            btnAutoDetect = new Button { Location = new Point(518, 10), Size = new Size(160, 30), FlatStyle = FlatStyle.Flat, Cursor = Cursors.Hand, Font = new Font("Segoe UI", 8.2f, FontStyle.Bold), Anchor = AnchorStyles.Top | AnchorStyles.Right };
            btnAutoDetect.Click += (s, e) => DetectActiveNetwork(false);

            btnModeStatic = new Button { Location = new Point(686, 10), Size = new Size(92, 30), FlatStyle = FlatStyle.Flat, Cursor = Cursors.Hand, Font = new Font("Segoe UI", 8.2f, FontStyle.Bold), Anchor = AnchorStyles.Top | AnchorStyles.Right };
            btnModeStatic.Click += (s, e) => { ipDhcp = false; UpdateIpModeUI(); RefreshScript(); RefreshTopology(); };
            btnModeDhcp = new Button { Location = new Point(780, 10), Size = new Size(88, 30), FlatStyle = FlatStyle.Flat, Cursor = Cursors.Hand, Font = new Font("Segoe UI", 8.2f, FontStyle.Bold), Anchor = AnchorStyles.Top | AnchorStyles.Right };
            btnModeDhcp.Click += (s, e) => { ipDhcp = true; UpdateIpModeUI(); RefreshScript(); RefreshTopology(); };
            cardNet.Controls.AddRange(new Control[] { lNetTitle, btnAutoDetect, btnModeStatic, btnModeDhcp });

            cardNet.Controls.Add(MakeFieldLabel("Адаптер / Adapter", 18, 50));
            txtAdapter = MakeInput("Ethernet", 18, 69, 250);
            cardNet.Controls.Add(MakeFieldLabel("Робоча група / Workgroup", 284, 50));
            txtWorkgroup = MakeInput("OFFICE", 284, 69, 200);
            cardNet.Controls.Add(MakeFieldLabel("Основний DNS", 500, 50));
            txtDns1 = MakeInput("1.1.1.1", 500, 69, 174);
            cardNet.Controls.Add(MakeFieldLabel("Резервний DNS", 690, 50));
            txtDns2 = MakeInput("8.8.8.8", 690, 69, 174);

            cardNet.Controls.Add(MakeFieldLabel("IPv4-адреса", 18, 108));
            txtIp = MakeInput("192.168.10.50", 18, 127, 210);
            cardNet.Controls.Add(MakeFieldLabel("Маска підмережі", 244, 108));
            txtMask = MakeInput("255.255.255.0", 244, 127, 175);
            cmbCidr = new ComboBox { DropDownStyle = ComboBoxStyle.DropDownList, Location = new Point(425, 127), Size = new Size(60, 26), Font = new Font("Consolas", 8.8f) };
            cmbCidr.Items.AddRange(new object[] { "/24", "/25", "/26", "/23", "/22", "/16" });
            cmbCidr.SelectedIndex = 0;
            cmbCidr.SelectedIndexChanged += (s, e) =>
            {
                string c = cmbCidr.SelectedItem.ToString();
                if (c == "/24") txtMask.Text = "255.255.255.0";
                else if (c == "/25") txtMask.Text = "255.255.255.128";
                else if (c == "/26") txtMask.Text = "255.255.255.192";
                else if (c == "/23") txtMask.Text = "255.255.254.0";
                else if (c == "/22") txtMask.Text = "255.255.252.0";
                else if (c == "/16") txtMask.Text = "255.255.0.0";
            };
            cardNet.Controls.Add(MakeFieldLabel("Основний шлюз / Gateway", 500, 108));
            txtGw = MakeInput("192.168.10.1", 500, 127, 200);

            Button btnDnsCf = MakeMiniBtn("Cloudflare", 710, 127, 76);
            btnDnsCf.Click += (s, e) => { txtDns1.Text = "1.1.1.1"; txtDns2.Text = "1.0.0.1"; RefreshScript(); };
            Button btnDnsG = MakeMiniBtn("Google", 790, 127, 74);
            btnDnsG.Click += (s, e) => { txtDns1.Text = "8.8.8.8"; txtDns2.Text = "8.8.4.4"; RefreshScript(); };

            lblSubnetSummary = new Label { Location = new Point(18, 172), AutoSize = true, Font = new Font("Consolas", 8.6f), Tag = "accent" };
            EventHandler changed = (s, e) => { UpdateSubnetLabel(); RefreshPageMeta(); RefreshTopology(); RefreshScript(); };
            txtIp.TextChanged += changed;
            txtMask.TextChanged += changed;
            txtGw.TextChanged += changed;
            txtAdapter.TextChanged += changed;
            txtWorkgroup.TextChanged += changed;
            txtDns1.TextChanged += changed;
            txtDns2.TextChanged += changed;

            cardNet.Controls.AddRange(new Control[] { txtAdapter, txtWorkgroup, txtDns1, txtDns2, txtIp, txtMask, cmbCidr, txtGw, btnDnsCf, btnDnsG, lblSubnetSummary });

            // Automatic Actions & Permissions Card
            CardPanel cardOpts = new CardPanel { Location = new Point(4, yOff + 294), Size = new Size(884, 148), Anchor = AnchorStyles.Top | AnchorStyles.Left | AnchorStyles.Right };
            pnlNetwork.Controls.Add(cardOpts);
            Label lOptTitle = new Label { Text = "Automatic Actions & Permissions", Location = new Point(18, 12), AutoSize = true, Font = new Font("Segoe UI", 10f, FontStyle.Bold), Tag = "title" };
            chkAutoDetect = new CheckBox { Location = new Point(18, 42), AutoSize = true, Checked = true };
            chkPrinterPerms = new CheckBox { Location = new Point(18, 68), AutoSize = true, Checked = true };
            chkPrivateProf = new CheckBox { Location = new Point(18, 94), AutoSize = true, Checked = true };
            chkFirewall = new CheckBox { Location = new Point(18, 118), AutoSize = true, Checked = true };
            chkSpooler = new CheckBox { Location = new Point(450, 42), AutoSize = true, Checked = true };
            chkFlushDns = new CheckBox { Location = new Point(450, 68), AutoSize = true, Checked = true };
            chkVerifyPing = new CheckBox { Location = new Point(450, 94), AutoSize = true, Checked = true };
            chkWinsock = new CheckBox { Location = new Point(450, 118), AutoSize = true, Checked = false };
            cardOpts.Controls.AddRange(new Control[] { lOptTitle, chkAutoDetect, chkPrinterPerms, chkPrivateProf, chkFirewall, chkSpooler, chkFlushDns, chkVerifyPing, chkWinsock });

            // Action Buttons + Log Console
            btnApplyNet = new Button { Location = new Point(4, yOff + 456), Size = new Size(250, 38), FlatStyle = FlatStyle.Flat, Font = new Font("Segoe UI", 9.6f, FontStyle.Bold), Cursor = Cursors.Hand };
            btnApplyNet.FlatAppearance.BorderSize = 0;
            btnApplyNet.Click += async (s, e) => await ApplyAllAsync();

            btnRollbackNet = new Button { Location = new Point(266, yOff + 456), Size = new Size(170, 38), FlatStyle = FlatStyle.Flat, Font = new Font("Segoe UI", 9.2f, FontStyle.Bold), Cursor = Cursors.Hand };
            btnRollbackNet.Click += async (s, e) => await RollbackAsync();

            txtNetLog = new TextBox
            {
                Location = new Point(4, yOff + 506),
                Size = new Size(884, 110),
                Multiline = true,
                ReadOnly = true,
                ScrollBars = ScrollBars.Vertical,
                BorderStyle = BorderStyle.FixedSingle,
                Font = new Font("Consolas", 8.6f),
                Anchor = AnchorStyles.Top | AnchorStyles.Left | AnchorStyles.Right
            };
            pnlNetwork.Controls.AddRange(new Control[] { btnApplyNet, btnRollbackNet, txtNetLog });
            UpdateIpModeUI();
        }

        private void BuildPrintersView()
        {
            pnlPrinters = new Panel { Dock = DockStyle.Fill };
            contentHost.Controls.Add(pnlPrinters);

            txtPrinterSearch = new TextBox { Location = new Point(4, 8), Size = new Size(240, 28), BorderStyle = BorderStyle.FixedSingle };
            txtPrinterSearch.TextChanged += (s, e) => RefreshPrintersGrid();
            pnlPrinters.Controls.Add(txtPrinterSearch);

            string[] protos = new string[] { "all", "raw", "ipp", "lpr", "smb" };
            int px = 256;
            foreach (string pr in protos)
            {
                string prKey = pr;
                Button pb = MakeMiniBtn(pr.ToUpper(), px, 8, 52);
                pb.Click += (s, e) => { printerProtoFilter = prKey; RefreshPrintersGrid(); };
                pnlPrinters.Controls.Add(pb);
                px += 56;
            }

            lblPrinterCount = new Label { Location = new Point(544, 14), AutoSize = true, Font = new Font("Segoe UI", 8.6f), Tag = "muted" };
            btnScanPrinters = new Button { Location = new Point(620, 6), Size = new Size(140, 32), FlatStyle = FlatStyle.Flat, Font = new Font("Segoe UI", 8.5f, FontStyle.Bold), Cursor = Cursors.Hand, Anchor = AnchorStyles.Top | AnchorStyles.Right };
            btnScanPrinters.Click += async (s, e) => await ScanPrintersAsync();
            btnAddPrinter = new Button { Location = new Point(768, 6), Size = new Size(122, 32), FlatStyle = FlatStyle.Flat, Font = new Font("Segoe UI", 8.5f, FontStyle.Bold), Cursor = Cursors.Hand, Anchor = AnchorStyles.Top | AnchorStyles.Right };
            btnAddPrinter.FlatAppearance.BorderSize = 0;
            btnAddPrinter.Click += (s, e) =>
            {
                using (var dlg = new AddPrinterDialog(null, darkMode, isEn))
                {
                    if (dlg.ShowDialog(this) == DialogResult.OK && dlg.Result != null)
                    {
                        if (dlg.Result.IsDefault) foreach (var x in printers) x.IsDefault = false;
                        printers.Add(dlg.Result);
                        RefreshPrintersGrid(); RefreshTopology(); RefreshScript(); RefreshPageMeta();
                    }
                }
            };
            pnlPrinters.Controls.AddRange(new Control[] { lblPrinterCount, btnScanPrinters, btnAddPrinter });

            gridPrinters = new DataGridView
            {
                Location = new Point(4, 52),
                Size = new Size(886, 480),
                Anchor = AnchorStyles.Top | AnchorStyles.Bottom | AnchorStyles.Left | AnchorStyles.Right,
                AllowUserToAddRows = false,
                AllowUserToDeleteRows = false,
                RowHeadersVisible = false,
                SelectionMode = DataGridViewSelectionMode.FullRowSelect,
                MultiSelect = false,
                AutoSizeColumnsMode = DataGridViewAutoSizeColumnsMode.Fill,
                BorderStyle = BorderStyle.FixedSingle,
                EnableHeadersVisualStyles = false
            };
            gridPrinters.Columns.Add(new DataGridViewCheckBoxColumn { Name = "Enabled", HeaderText = "On", FillWeight = 12 });
            gridPrinters.Columns.Add(new DataGridViewTextBoxColumn { Name = "Name", HeaderText = "Printer", ReadOnly = true, FillWeight = 32 });
            gridPrinters.Columns.Add(new DataGridViewTextBoxColumn { Name = "Address", HeaderText = "Address / Port", ReadOnly = true, FillWeight = 22 });
            gridPrinters.Columns.Add(new DataGridViewTextBoxColumn { Name = "Proto", HeaderText = "Protocol", ReadOnly = true, FillWeight = 12 });
            gridPrinters.Columns.Add(new DataGridViewTextBoxColumn { Name = "Driver", HeaderText = "Driver", ReadOnly = true, FillWeight = 28 });
            gridPrinters.CellContentClick += (s, e) =>
            {
                if (e.RowIndex >= 0 && e.ColumnIndex == 0)
                {
                    gridPrinters.CommitEdit(DataGridViewDataErrorContexts.Commit);
                    PrinterEntry pe = gridPrinters.Rows[e.RowIndex].Tag as PrinterEntry;
                    if (pe != null)
                    {
                        pe.Enabled = Convert.ToBoolean(gridPrinters.Rows[e.RowIndex].Cells[0].Value);
                        RefreshPageMeta(); RefreshTopology(); RefreshScript();
                    }
                }
            };
            pnlPrinters.Controls.Add(gridPrinters);

            btnInstallPrinters = new Button { Location = new Point(4, 544), Size = new Size(210, 36), FlatStyle = FlatStyle.Flat, Font = new Font("Segoe UI", 9f, FontStyle.Bold), Anchor = AnchorStyles.Bottom | AnchorStyles.Left, Cursor = Cursors.Hand };
            btnInstallPrinters.FlatAppearance.BorderSize = 0;
            btnInstallPrinters.Click += async (s, e) => await InstallSelectedPrintersAsync();

            btnDefaultPrinter = new Button { Location = new Point(224, 544), Size = new Size(150, 36), FlatStyle = FlatStyle.Flat, Anchor = AnchorStyles.Bottom | AnchorStyles.Left, Cursor = Cursors.Hand };
            btnDefaultPrinter.Click += (s, e) =>
            {
                PrinterEntry pe = SelectedPrinter();
                if (pe == null) return;
                foreach (var x in printers) x.IsDefault = false;
                pe.IsDefault = true;
                RefreshPrintersGrid(); RefreshScript();
            };

            btnEditPrinter = new Button { Location = new Point(382, 544), Size = new Size(110, 36), FlatStyle = FlatStyle.Flat, Anchor = AnchorStyles.Bottom | AnchorStyles.Left, Cursor = Cursors.Hand };
            btnEditPrinter.Click += (s, e) =>
            {
                PrinterEntry pe = SelectedPrinter();
                if (pe == null) return;
                using (var dlg = new AddPrinterDialog(pe, darkMode, isEn))
                {
                    if (dlg.ShowDialog(this) == DialogResult.OK && dlg.Result != null)
                    {
                        if (dlg.Result.IsDefault) foreach (var x in printers) x.IsDefault = false;
                        pe.Name = dlg.Result.Name; pe.Location = dlg.Result.Location; pe.Host = dlg.Result.Host;
                        pe.Protocol = dlg.Result.Protocol; pe.Port = dlg.Result.Port; pe.Queue = dlg.Result.Queue;
                        pe.Driver = dlg.Result.Driver; pe.IsDefault = dlg.Result.IsDefault; pe.UseWindowsUpdate = dlg.Result.UseWindowsUpdate;
                        RefreshPrintersGrid(); RefreshTopology(); RefreshScript();
                    }
                }
            };

            btnDelPrinter = new Button { Location = new Point(500, 544), Size = new Size(110, 36), FlatStyle = FlatStyle.Flat, Anchor = AnchorStyles.Bottom | AnchorStyles.Left, Cursor = Cursors.Hand };
            btnDelPrinter.Click += (s, e) =>
            {
                PrinterEntry pe = SelectedPrinter();
                if (pe == null) return;
                printers.Remove(pe);
                RefreshPrintersGrid(); RefreshTopology(); RefreshScript(); RefreshPageMeta();
            };

            pnlPrinters.Controls.AddRange(new Control[] { btnInstallPrinters, btnDefaultPrinter, btnEditPrinter, btnDelPrinter });
        }

        private void BuildDevicesView()
        {
            pnlDevices = new Panel { Dock = DockStyle.Fill, AutoScroll = true };
            contentHost.Controls.Add(pnlDevices);

            // Top scanner toolbar card
            CardPanel scanCard = new CardPanel { Location = new Point(4, 4), Size = new Size(884, 62), Anchor = AnchorStyles.Top | AnchorStyles.Left | AnchorStyles.Right };
            Label lPref = MakeFieldLabel("Subnet (/24):", 16, 22);
            string defPref = "192.168.1";
            string[] ipOct = txtIp.Text.Split('.');
            if (ipOct.Length == 4) defPref = ipOct[0] + "." + ipOct[1] + "." + ipOct[2];
            txtScanPrefix = MakeInput(defPref, 98, 18, 120);
            btnScanLan = new Button { Location = new Point(228, 15), Size = new Size(176, 32), FlatStyle = FlatStyle.Flat, Font = new Font("Segoe UI", 8.6f, FontStyle.Bold), Cursor = Cursors.Hand };
            btnScanLan.FlatAppearance.BorderSize = 0;
            btnScanLan.Click += async (s, e) => await ScanLanDevicesAsync();

            btnDevAddPrinter = new Button { Location = new Point(414, 15), Size = new Size(140, 32), FlatStyle = FlatStyle.Flat, Font = new Font("Segoe UI", 8.2f, FontStyle.Bold), Cursor = Cursors.Hand };
            btnDevAddPrinter.Click += (s, e) => AddSelectedDeviceAsPrinter();

            btnDevOpenWeb = new Button { Location = new Point(562, 15), Size = new Size(110, 32), FlatStyle = FlatStyle.Flat, Font = new Font("Segoe UI", 8.2f, FontStyle.Bold), Cursor = Cursors.Hand };
            btnDevOpenWeb.Click += (s, e) => OpenSelectedDeviceWeb();

            txtDevStatus = new TextBox { Location = new Point(682, 19), Size = new Size(188, 24), ReadOnly = true, BorderStyle = BorderStyle.FixedSingle, Font = new Font("Consolas", 8f), Anchor = AnchorStyles.Top | AnchorStyles.Left | AnchorStyles.Right };
            scanCard.Controls.AddRange(new Control[] { lPref, txtScanPrefix, btnScanLan, btnDevAddPrinter, btnDevOpenWeb, txtDevStatus });
            pnlDevices.Controls.Add(scanCard);

            // Connected LAN devices grid
            gridDevices = new DataGridView
            {
                Location = new Point(4, 76),
                Size = new Size(884, 196),
                Anchor = AnchorStyles.Top | AnchorStyles.Left | AnchorStyles.Right,
                AllowUserToAddRows = false,
                AllowUserToDeleteRows = false,
                ReadOnly = true,
                RowHeadersVisible = false,
                SelectionMode = DataGridViewSelectionMode.FullRowSelect,
                MultiSelect = false,
                AutoSizeColumnsMode = DataGridViewAutoSizeColumnsMode.Fill,
                BorderStyle = BorderStyle.FixedSingle,
                EnableHeadersVisualStyles = false
            };
            gridDevices.Columns.Add(new DataGridViewTextBoxColumn { Name = "Ip", HeaderText = "IP", FillWeight = 20 });
            gridDevices.Columns.Add(new DataGridViewTextBoxColumn { Name = "Host", HeaderText = "Hostname", FillWeight = 28 });
            gridDevices.Columns.Add(new DataGridViewTextBoxColumn { Name = "Mac", HeaderText = "MAC", FillWeight = 22 });
            gridDevices.Columns.Add(new DataGridViewTextBoxColumn { Name = "Type", HeaderText = "Type", FillWeight = 16 });
            gridDevices.Columns.Add(new DataGridViewTextBoxColumn { Name = "Ports", HeaderText = "Open Ports", FillWeight = 24 });
            gridDevices.Columns.Add(new DataGridViewTextBoxColumn { Name = "Ping", HeaderText = "ms", FillWeight = 10 });
            gridDevices.SelectionChanged += (s, e) =>
            {
                if (gridDevices.SelectedRows.Count > 0)
                {
                    LanDeviceRow row = gridDevices.SelectedRows[0].Tag as LanDeviceRow;
                    if (row != null) txtShareHost.Text = row.Ip;
                }
            };
            gridDevices.DoubleClick += async (s, e) => await ScanHostSharesAsync(txtShareHost.Text.Trim());
            pnlDevices.Controls.Add(gridDevices);

            // Network Shares & File Browser card
            CardPanel shareBar = new CardPanel { Location = new Point(4, 282), Size = new Size(884, 48), Anchor = AnchorStyles.Top | AnchorStyles.Left | AnchorStyles.Right };
            Label lSh = MakeFieldLabel("Host / IP:", 16, 15);
            txtShareHost = MakeInput(txtGw.Text.Trim(), 78, 11, 148);
            btnListShares = new Button { Location = new Point(236, 9), Size = new Size(160, 30), FlatStyle = FlatStyle.Flat, Font = new Font("Segoe UI", 8.2f, FontStyle.Bold), Cursor = Cursors.Hand };
            btnListShares.FlatAppearance.BorderSize = 0;
            btnListShares.Click += async (s, e) => await ScanHostSharesAsync(txtShareHost.Text.Trim());
            btnBrowseUp = MakeMiniBtn("..", 406, 10, 44);
            btnBrowseUp.Click += (s, e) => BrowseShareUp();
            txtCurrentPath = MakeInput("", 456, 11, 224);
            txtCurrentPath.ReadOnly = true;
            btnOpenExplorer = new Button { Location = new Point(688, 9), Size = new Size(106, 30), FlatStyle = FlatStyle.Flat, Font = new Font("Segoe UI", 8.1f, FontStyle.Bold), Cursor = Cursors.Hand, Anchor = AnchorStyles.Top | AnchorStyles.Right };
            btnOpenExplorer.Click += (s, e) => OpenCurrentPathInExplorer();
            btnCopyUnc = new Button { Location = new Point(800, 9), Size = new Size(74, 30), FlatStyle = FlatStyle.Flat, Font = new Font("Segoe UI", 8.1f, FontStyle.Bold), Cursor = Cursors.Hand, Anchor = AnchorStyles.Top | AnchorStyles.Right };
            btnCopyUnc.Click += (s, e) => { if (!string.IsNullOrEmpty(txtCurrentPath.Text)) Clipboard.SetText(txtCurrentPath.Text); };
            shareBar.Controls.AddRange(new Control[] { lSh, txtShareHost, btnListShares, btnBrowseUp, txtCurrentPath, btnOpenExplorer, btnCopyUnc });
            pnlDevices.Controls.Add(shareBar);

            // Split view: accessible shares list + live file browser grid
            lstShares = new ListBox
            {
                Location = new Point(4, 338),
                Size = new Size(256, 238),
                BorderStyle = BorderStyle.FixedSingle,
                Anchor = AnchorStyles.Top | AnchorStyles.Bottom | AnchorStyles.Left,
                Font = new Font("Consolas", 8.8f)
            };
            lstShares.SelectedIndexChanged += (s, e) =>
            {
                if (lstShares.SelectedIndex >= 0 && lstShares.SelectedIndex < lanShares.Count)
                {
                    ShareRow sr = lanShares[lstShares.SelectedIndex];
                    currentShareRoot = sr.UncPath;
                    ListUncDirectory(sr.UncPath);
                }
            };
            pnlDevices.Controls.Add(lstShares);

            gridFiles = new DataGridView
            {
                Location = new Point(268, 338),
                Size = new Size(620, 238),
                Anchor = AnchorStyles.Top | AnchorStyles.Bottom | AnchorStyles.Left | AnchorStyles.Right,
                AllowUserToAddRows = false,
                AllowUserToDeleteRows = false,
                ReadOnly = true,
                RowHeadersVisible = false,
                SelectionMode = DataGridViewSelectionMode.FullRowSelect,
                MultiSelect = false,
                AutoSizeColumnsMode = DataGridViewAutoSizeColumnsMode.Fill,
                BorderStyle = BorderStyle.FixedSingle,
                EnableHeadersVisualStyles = false
            };
            gridFiles.Columns.Add(new DataGridViewTextBoxColumn { Name = "Name", HeaderText = "Name", FillWeight = 46 });
            gridFiles.Columns.Add(new DataGridViewTextBoxColumn { Name = "Size", HeaderText = "Size", FillWeight = 20 });
            gridFiles.Columns.Add(new DataGridViewTextBoxColumn { Name = "Modified", HeaderText = "Modified", FillWeight = 28 });
            gridFiles.DoubleClick += (s, e) => OpenSelectedFileOrFolder();
            pnlDevices.Controls.Add(gridFiles);
        }

        private void BuildRouterView()
        {
            pnlRouter = new Panel { Dock = DockStyle.Fill, AutoScroll = true };
            contentHost.Controls.Add(pnlRouter);

            // Credential Gate Card (Router settings remain locked until login & password entered)
            CardPanel authCard = new CardPanel { Location = new Point(4, 4), Size = new Size(884, 128), Anchor = AnchorStyles.Top | AnchorStyles.Left | AnchorStyles.Right };
            Label lAuthTitle = new Label { Text = "Router Authentication (in-memory only)", Location = new Point(18, 12), AutoSize = true, Font = new Font("Segoe UI", 10f, FontStyle.Bold), Tag = "title" };
            authCard.Controls.Add(lAuthTitle);

            authCard.Controls.Add(MakeFieldLabel("Router IP", 18, 38));
            txtRouterIp = MakeInput(string.IsNullOrEmpty(txtGw.Text) ? "192.168.1.1" : txtGw.Text.Trim(), 18, 56, 152);
            authCard.Controls.Add(MakeFieldLabel("Protocol", 180, 38));
            cmbRouterProto = new ComboBox { DropDownStyle = ComboBoxStyle.DropDownList, Location = new Point(180, 56), Size = new Size(80, 26) };
            cmbRouterProto.Items.AddRange(new object[] { "http", "https" });
            cmbRouterProto.SelectedIndex = 0;
            cmbRouterProto.SelectedIndexChanged += (s, e) => { txtRouterPort.Text = cmbRouterProto.SelectedItem.ToString() == "https" ? "443" : "80"; RefreshRouterScript(); };
            authCard.Controls.Add(MakeFieldLabel("Port", 268, 38));
            txtRouterPort = MakeInput("80", 268, 56, 62);
            authCard.Controls.Add(MakeFieldLabel("Firmware", 340, 38));
            cmbRouterVendor = new ComboBox { DropDownStyle = ComboBoxStyle.DropDownList, Location = new Point(340, 56), Size = new Size(138, 26) };
            cmbRouterVendor.Items.AddRange(new object[] { "openwrt", "mikrotik", "tplink", "asus", "keenetic" });
            cmbRouterVendor.SelectedIndex = 0;
            cmbRouterVendor.SelectedIndexChanged += (s, e) => RefreshRouterScript();

            authCard.Controls.Add(MakeFieldLabel("Login", 490, 38));
            txtRouterLogin = MakeInput("", 490, 56, 152);
            authCard.Controls.Add(MakeFieldLabel("Password", 652, 38));
            txtRouterPass = MakeInput("", 652, 56, 168);
            txtRouterPass.UseSystemPasswordChar = true;

            btnRouterUnlock = new Button { Location = new Point(18, 88), Size = new Size(188, 30), FlatStyle = FlatStyle.Flat, Font = new Font("Segoe UI", 8.5f, FontStyle.Bold), Cursor = Cursors.Hand };
            btnRouterUnlock.FlatAppearance.BorderSize = 0;
            btnRouterUnlock.Click += (s, e) => UnlockRouterSettings();

            btnRouterLock = new Button { Location = new Point(214, 88), Size = new Size(158, 30), FlatStyle = FlatStyle.Flat, Font = new Font("Segoe UI", 8.5f, FontStyle.Bold), Cursor = Cursors.Hand, Enabled = false };
            btnRouterLock.Click += (s, e) => LockRouterSettings();

            btnRouterTest = new Button { Location = new Point(380, 88), Size = new Size(146, 30), FlatStyle = FlatStyle.Flat, Font = new Font("Segoe UI", 8.4f, FontStyle.Bold), Cursor = Cursors.Hand, Enabled = false };
            btnRouterTest.Click += async (s, e) => await TestRouterAuthAsync();

            btnRouterWeb = new Button { Location = new Point(534, 88), Size = new Size(132, 30), FlatStyle = FlatStyle.Flat, Font = new Font("Segoe UI", 8.4f, FontStyle.Bold), Cursor = Cursors.Hand };
            btnRouterWeb.Click += (s, e) => OpenRouterWebAdmin();

            lblRouterStatus = new Label { Location = new Point(676, 94), Size = new Size(196, 22), Font = new Font("Segoe UI", 8.2f), Tag = "accent" };

            authCard.Controls.AddRange(new Control[] { txtRouterIp, cmbRouterProto, txtRouterPort, cmbRouterVendor, txtRouterLogin, txtRouterPass, btnRouterUnlock, btnRouterLock, btnRouterTest, btnRouterWeb, lblRouterStatus });
            pnlRouter.Controls.Add(authCard);

            // Locked settings container
            pnlRouterLockedBody = new Panel { Location = new Point(4, 140), Size = new Size(884, 436), Anchor = AnchorStyles.Top | AnchorStyles.Bottom | AnchorStyles.Left | AnchorStyles.Right, Enabled = false };
            pnlRouter.Controls.Add(pnlRouterLockedBody);

            CardPanel cfgCard = new CardPanel { Location = new Point(0, 0), Size = new Size(884, 212), Anchor = AnchorStyles.Top | AnchorStyles.Left | AnchorStyles.Right };
            Label lCfg = new Label { Text = "Wi-Fi, LAN, DHCP & Security", Location = new Point(18, 12), AutoSize = true, Font = new Font("Segoe UI", 10f, FontStyle.Bold), Tag = "title" };
            cfgCard.Controls.Add(lCfg);

            cfgCard.Controls.Add(MakeFieldLabel("SSID 2.4 GHz", 18, 38));
            txtRwSsid24 = MakeInput("Office-WiFi-2.4G", 18, 56, 196);
            cfgCard.Controls.Add(MakeFieldLabel("SSID 5 GHz", 226, 38));
            txtRwSsid5 = MakeInput("Office-WiFi-5G", 226, 56, 196);
            cfgCard.Controls.Add(MakeFieldLabel("Security", 434, 38));
            cmbRouterSec = new ComboBox { DropDownStyle = ComboBoxStyle.DropDownList, Location = new Point(434, 56), Size = new Size(146, 26) };
            cmbRouterSec.Items.AddRange(new object[] { "WPA2+WPA3", "WPA3-SAE", "WPA2-PSK" });
            cmbRouterSec.SelectedIndex = 0;
            cfgCard.Controls.Add(MakeFieldLabel("New Wi-Fi Password", 592, 38));
            txtRwWifiPass = MakeInput("", 592, 56, 268);
            txtRwWifiPass.UseSystemPasswordChar = true;

            cfgCard.Controls.Add(MakeFieldLabel("LAN IP", 18, 92));
            txtRwLanIp = MakeInput("192.168.1.1", 18, 110, 146);
            cfgCard.Controls.Add(MakeFieldLabel("LAN Mask", 176, 92));
            txtRwLanMask = MakeInput("255.255.255.0", 176, 110, 146);
            cfgCard.Controls.Add(MakeFieldLabel("DHCP Start", 334, 92));
            txtRwDhcpStart = MakeInput("192.168.1.100", 334, 110, 132);
            cfgCard.Controls.Add(MakeFieldLabel("DHCP End", 478, 92));
            txtRwDhcpEnd = MakeInput("192.168.1.220", 478, 110, 132);
            cfgCard.Controls.Add(MakeFieldLabel("DNS 1", 622, 92));
            txtRwDns1 = MakeInput("1.1.1.1", 622, 110, 114);
            cfgCard.Controls.Add(MakeFieldLabel("DNS 2", 746, 92));
            txtRwDns2 = MakeInput("8.8.8.8", 746, 110, 114);

            chkRwDhcp = new CheckBox { Location = new Point(18, 148), AutoSize = true, Checked = true, Text = "Enable DHCP" };
            chkRwUpnp = new CheckBox { Location = new Point(160, 148), AutoSize = true, Checked = false, Text = "Enable UPnP" };
            chkRwRemote = new CheckBox { Location = new Point(296, 148), AutoSize = true, Checked = false, Text = "Allow remote admin" };
            chkRwHideSsid = new CheckBox { Location = new Point(470, 148), AutoSize = true, Checked = false, Text = "Hide SSID" };
            chkRwIncludePass = new CheckBox { Location = new Point(18, 178), AutoSize = true, Checked = false, Text = "Include passwords when copying/saving script" };

            EventHandler rwChanged = (s, e) => RefreshRouterScript();
            txtRwSsid24.TextChanged += rwChanged; txtRwSsid5.TextChanged += rwChanged; txtRwWifiPass.TextChanged += rwChanged;
            txtRwLanIp.TextChanged += rwChanged; txtRwLanMask.TextChanged += rwChanged;
            txtRwDhcpStart.TextChanged += rwChanged; txtRwDhcpEnd.TextChanged += rwChanged;
            txtRwDns1.TextChanged += rwChanged; txtRwDns2.TextChanged += rwChanged;
            cmbRouterSec.SelectedIndexChanged += rwChanged;
            chkRwDhcp.CheckedChanged += rwChanged; chkRwUpnp.CheckedChanged += rwChanged;
            chkRwRemote.CheckedChanged += rwChanged; chkRwHideSsid.CheckedChanged += rwChanged;

            cfgCard.Controls.AddRange(new Control[] { txtRwSsid24, txtRwSsid5, cmbRouterSec, txtRwWifiPass, txtRwLanIp, txtRwLanMask, txtRwDhcpStart, txtRwDhcpEnd, txtRwDns1, txtRwDns2, chkRwDhcp, chkRwUpnp, chkRwRemote, chkRwHideSsid, chkRwIncludePass });
            pnlRouterLockedBody.Controls.Add(cfgCard);

            btnRouterCopy = new Button { Location = new Point(0, 222), Size = new Size(140, 32), FlatStyle = FlatStyle.Flat, Font = new Font("Segoe UI", 8.5f, FontStyle.Bold), Cursor = Cursors.Hand };
            btnRouterCopy.Click += (s, e) => { Clipboard.SetText(BuildRouterScriptText(chkRwIncludePass.Checked)); };
            btnRouterSave = new Button { Location = new Point(150, 222), Size = new Size(160, 32), FlatStyle = FlatStyle.Flat, Font = new Font("Segoe UI", 8.5f, FontStyle.Bold), Cursor = Cursors.Hand };
            btnRouterSave.FlatAppearance.BorderSize = 0;
            btnRouterSave.Click += (s, e) => SaveRouterScript();

            txtRouterScript = new TextBox
            {
                Location = new Point(0, 262),
                Size = new Size(884, 168),
                Multiline = true,
                ReadOnly = true,
                ScrollBars = ScrollBars.Both,
                WordWrap = false,
                BorderStyle = BorderStyle.FixedSingle,
                Font = new Font("Consolas", 8.8f),
                BackColor = Color.FromArgb(16, 24, 34),
                ForeColor = Color.FromArgb(209, 224, 238),
                Anchor = AnchorStyles.Top | AnchorStyles.Bottom | AnchorStyles.Left | AnchorStyles.Right
            };
            pnlRouterLockedBody.Controls.AddRange(new Control[] { btnRouterCopy, btnRouterSave, txtRouterScript });
        }

        private void BuildScriptView()
        {
            pnlScript = new Panel { Dock = DockStyle.Fill };
            contentHost.Controls.Add(pnlScript);

            lblScrMeta = new Label { Location = new Point(6, 12), AutoSize = true, Font = new Font("Consolas", 8.8f), Tag = "accent" };
            btnScrApply = new Button { Location = new Point(4, 38), Size = new Size(132, 32), FlatStyle = FlatStyle.Flat, Font = new Font("Segoe UI", 8.5f, FontStyle.Bold), Cursor = Cursors.Hand };
            btnScrApply.Click += (s, e) => { scriptMode = "apply"; RefreshScript(); ApplyTheme(); };
            btnScrRollback = new Button { Location = new Point(140, 38), Size = new Size(132, 32), FlatStyle = FlatStyle.Flat, Font = new Font("Segoe UI", 8.5f, FontStyle.Bold), Cursor = Cursors.Hand };
            btnScrRollback.Click += (s, e) => { scriptMode = "rollback"; RefreshScript(); ApplyTheme(); };
            btnScrPs1 = new Button { Location = new Point(290, 38), Size = new Size(120, 32), FlatStyle = FlatStyle.Flat, Font = new Font("Consolas", 8.5f, FontStyle.Bold), Cursor = Cursors.Hand };
            btnScrPs1.Click += (s, e) => { scriptFormat = "ps1"; RefreshScript(); ApplyTheme(); };
            btnScrBat = new Button { Location = new Point(414, 38), Size = new Size(100, 32), FlatStyle = FlatStyle.Flat, Font = new Font("Consolas", 8.5f, FontStyle.Bold), Cursor = Cursors.Hand };
            btnScrBat.Click += (s, e) => { scriptFormat = "bat"; RefreshScript(); ApplyTheme(); };

            btnScrCopy = new Button { Location = new Point(540, 38), Size = new Size(108, 32), FlatStyle = FlatStyle.Flat, Anchor = AnchorStyles.Top | AnchorStyles.Right, Cursor = Cursors.Hand };
            btnScrCopy.Click += (s, e) => { Clipboard.SetText(txtScriptPreview.Text); MessageBox.Show(isEn ? "Script copied to clipboard." : "Скрипт скопійовано у буфер обміну.", AppName, MessageBoxButtons.OK, MessageBoxIcon.Information); };
            btnScrSave = new Button { Location = new Point(656, 38), Size = new Size(110, 32), FlatStyle = FlatStyle.Flat, Anchor = AnchorStyles.Top | AnchorStyles.Right, Cursor = Cursors.Hand };
            btnScrSave.FlatAppearance.BorderSize = 0;
            btnScrSave.Click += (s, e) => SaveGeneratedScript();
            btnScrRun = new Button { Location = new Point(774, 38), Size = new Size(114, 32), FlatStyle = FlatStyle.Flat, Anchor = AnchorStyles.Top | AnchorStyles.Right, Cursor = Cursors.Hand };
            btnScrRun.FlatAppearance.BorderSize = 0;
            btnScrRun.Click += async (s, e) => await ApplyAllAsync();

            txtScriptPreview = new TextBox
            {
                Location = new Point(4, 82),
                Size = new Size(886, 496),
                Multiline = true,
                ReadOnly = true,
                ScrollBars = ScrollBars.Both,
                WordWrap = false,
                BorderStyle = BorderStyle.FixedSingle,
                Font = new Font("Consolas", 9f),
                BackColor = Color.FromArgb(16, 24, 34),
                ForeColor = Color.FromArgb(209, 224, 238),
                Anchor = AnchorStyles.Top | AnchorStyles.Bottom | AnchorStyles.Left | AnchorStyles.Right
            };
            pnlScript.Controls.AddRange(new Control[] { lblScrMeta, btnScrApply, btnScrRollback, btnScrPs1, btnScrBat, btnScrCopy, btnScrSave, btnScrRun, txtScriptPreview });
        }

        private void BuildTopologyView()
        {
            pnlTopology = new Panel { Dock = DockStyle.Fill, AutoScroll = true };
            contentHost.Controls.Add(pnlTopology);

            topoScroll = new Panel { Location = new Point(4, 4), Size = new Size(884, 262), AutoScroll = true, Anchor = AnchorStyles.Top | AnchorStyles.Left | AnchorStyles.Right };
            topoCanvas = new TopologyCanvas { Location = Point.Empty, Size = new Size(866, 260) };
            WireTopologyEvents(topoCanvas);
            topoScroll.Controls.Add(topoCanvas);
            topoScroll.Resize += (s, e) => { if (topoCanvas != null) topoCanvas.Width = Math.Max(640, topoScroll.ClientSize.Width - 2); };
            pnlTopology.Controls.Add(topoScroll);

            CardPanel calcCard = new CardPanel { Location = new Point(4, 274), Size = new Size(884, 232), Anchor = AnchorStyles.Top | AnchorStyles.Left | AnchorStyles.Right };
            pnlTopology.Controls.Add(calcCard);

            Label lct = new Label { Text = "IPv4 Subnet Calculator", Location = new Point(18, 14), AutoSize = true, Font = new Font("Segoe UI", 10.5f, FontStyle.Bold), Tag = "title" };
            txtCalcIp = MakeInput("192.168.10.50", 18, 46, 210);
            txtCalcMask = MakeInput("255.255.255.0", 242, 46, 210);
            Button btnFromProf = MakeMiniBtn("From profile", 468, 46, 120);
            btnFromProf.Click += (s, e) => { txtCalcIp.Text = txtIp.Text; txtCalcMask.Text = txtMask.Text; };
            lblCalcResult = new Label { Location = new Point(18, 90), Size = new Size(844, 126), Font = new Font("Consolas", 9.4f), Tag = "text" };
            txtCalcIp.TextChanged += (s, e) => RefreshCalc();
            txtCalcMask.TextChanged += (s, e) => RefreshCalc();
            calcCard.Controls.AddRange(new Control[] { lct, txtCalcIp, txtCalcMask, btnFromProf, lblCalcResult });
            RefreshCalc();
        }

        private void BuildGuideView()
        {
            pnlGuide = new Panel { Dock = DockStyle.Fill };
            contentHost.Controls.Add(pnlGuide);

            txtGuideBody = new TextBox
            {
                Location = new Point(4, 4),
                Size = new Size(884, 560),
                Multiline = true,
                ReadOnly = true,
                ScrollBars = ScrollBars.Vertical,
                BorderStyle = BorderStyle.FixedSingle,
                Font = new Font("Segoe UI", 9.8f),
                Anchor = AnchorStyles.Top | AnchorStyles.Bottom | AnchorStyles.Left | AnchorStyles.Right
            };
            pnlGuide.Controls.Add(txtGuideBody);
            RefreshGuide();
        }

        private void BuildUpdatesView()
        {
            pnlUpdates = new Panel { Dock = DockStyle.Fill, AutoScroll = true };
            contentHost.Controls.Add(pnlUpdates);

            // Portable EXE Card (ONLY EXE download button)
            CardPanel exeCard = new CardPanel { Location = new Point(4, 4), Size = new Size(884, 124), Anchor = AnchorStyles.Top | AnchorStyles.Left | AnchorStyles.Right };
            Label leTitle = new Label { Text = "Portable Windows (no install)", Location = new Point(20, 16), AutoSize = true, Font = new Font("Segoe UI", 10.5f, FontStyle.Bold), Tag = "title" };
            btnDownloadExe = new Button { Location = new Point(20, 48), Size = new Size(250, 38), FlatStyle = FlatStyle.Flat, Font = new Font("Segoe UI", 9.2f, FontStyle.Bold), Cursor = Cursors.Hand };
            btnDownloadExe.FlatAppearance.BorderSize = 0;
            btnDownloadExe.Click += async (s, e) =>
            {
                if (string.IsNullOrEmpty(latestExeUrl)) await CheckUpdatesAsync();
                string exactName = "NetworkMaster v" + AppVersion + ".exe";
                if (!string.IsNullOrEmpty(latestExeUrl) && latestExeUrl.StartsWith("https://", StringComparison.OrdinalIgnoreCase))
                {
                    using (SaveFileDialog sfd = new SaveFileDialog { Filter = "Application (*.exe)|*.exe", FileName = exactName, Title = isEn ? "Save " + exactName : "Зберегти " + exactName })
                    {
                        if (sfd.ShowDialog(this) != DialogResult.OK) return;
                        btnDownloadExe.Enabled = false;
                        lblExeNotice.Text = (isEn ? "Downloading " : "Завантаження ") + exactName + "...";
                        try
                        {
                            string dlUrl = latestExeUrl;
                            string destPath = sfd.FileName;
                            await Task.Run(() =>
                            {
                                using (System.Net.WebClient wc = new System.Net.WebClient())
                                {
                                    wc.Headers.Add("User-Agent", "NetworkMaster/" + AppVersion);
                                    wc.DownloadFile(dlUrl, destPath);
                                }
                            });
                            lblExeNotice.Text = (isEn ? "Saved: " : "Збережено: ") + Path.GetFileName(sfd.FileName);
                        }
                        catch (Exception ex)
                        {
                            lblExeNotice.Text = (isEn ? "Download error: " : "Помилка завантаження: ") + ex.Message;
                        }
                        finally
                        {
                            btnDownloadExe.Enabled = true;
                        }
                    }
                }
                else
                {
                    lblExeNotice.Text = isEn ? "No published EXE release available yet." : "Файл " + exactName + " ще не опубліковано на сервері оновлень.";
                }
            };
            lblExeNotice = new Label { Location = new Point(20, 94), AutoSize = true, Font = new Font("Segoe UI", 8.5f), Tag = "muted" };
            exeCard.Controls.AddRange(new Control[] { leTitle, btnDownloadExe, lblExeNotice });
            pnlUpdates.Controls.Add(exeCard);

            // Updates Card
            CardPanel updCard = new CardPanel { Location = new Point(4, 142), Size = new Size(884, 128), Anchor = AnchorStyles.Top | AnchorStyles.Left | AnchorStyles.Right };
            Label luTitle = new Label { Text = "Application Updates", Location = new Point(20, 16), AutoSize = true, Font = new Font("Segoe UI", 10.5f, FontStyle.Bold), Tag = "title" };
            btnUpdateApp = new Button { Location = new Point(468, 14), Size = new Size(208, 34), FlatStyle = FlatStyle.Flat, Font = new Font("Segoe UI", 8.8f, FontStyle.Bold), Anchor = AnchorStyles.Top | AnchorStyles.Right, Cursor = Cursors.Hand, Visible = false };
            btnUpdateApp.FlatAppearance.BorderSize = 0;
            btnUpdateApp.Click += async (s, e) => await InstallUpdateAsync();
            btnCheckUpdates = new Button { Location = new Point(686, 14), Size = new Size(176, 34), FlatStyle = FlatStyle.Flat, Font = new Font("Segoe UI", 8.8f, FontStyle.Bold), Anchor = AnchorStyles.Top | AnchorStyles.Right, Cursor = Cursors.Hand };
            btnCheckUpdates.FlatAppearance.BorderSize = 0;
            btnCheckUpdates.Click += async (s, e) => await CheckUpdatesAsync();
            chkAutoCheck = new CheckBox { Location = new Point(20, 54), AutoSize = true };
            lblUpdateStatus = new Label { Location = new Point(20, 84), Size = new Size(840, 28), Font = new Font("Segoe UI", 9f), Tag = "accent" };
            updCard.Controls.AddRange(new Control[] { luTitle, btnUpdateApp, btnCheckUpdates, chkAutoCheck, lblUpdateStatus });
            pnlUpdates.Controls.Add(updCard);

            // About & Changelog
            CardPanel aboutCard = new CardPanel { Location = new Point(4, 284), Size = new Size(884, 280), Anchor = AnchorStyles.Top | AnchorStyles.Bottom | AnchorStyles.Left | AnchorStyles.Right };
            Label laTitle = new Label { Text = AppName + " v" + AppVersion + "  ·  " + AppAuthor, Location = new Point(20, 16), AutoSize = true, Font = new Font("Segoe UI", 10.5f, FontStyle.Bold), Tag = "title" };
            txtChangelog = new TextBox
            {
                Location = new Point(20, 48),
                Size = new Size(842, 212),
                Multiline = true,
                ReadOnly = true,
                ScrollBars = ScrollBars.Vertical,
                BorderStyle = BorderStyle.FixedSingle,
                Font = new Font("Segoe UI", 9f),
                Anchor = AnchorStyles.Top | AnchorStyles.Bottom | AnchorStyles.Left | AnchorStyles.Right
            };
            aboutCard.Controls.AddRange(new Control[] { laTitle, txtChangelog });
            pnlUpdates.Controls.Add(aboutCard);
        }

        private Label MakeFieldLabel(string text, int x, int y)
        {
            return new Label { Text = text, Location = new Point(x, y), AutoSize = true, Font = new Font("Segoe UI", 8.2f), Tag = "muted" };
        }

        private TextBox MakeInput(string text, int x, int y, int width)
        {
            return new TextBox { Text = text, Location = new Point(x, y), Size = new Size(width, 26), BorderStyle = BorderStyle.FixedSingle, Font = new Font("Consolas", 9.2f) };
        }

        private Button MakeMiniBtn(string text, int x, int y, int width)
        {
            Button b = new Button { Text = text, Location = new Point(x, y), Size = new Size(width, 26), FlatStyle = FlatStyle.Flat, Font = new Font("Segoe UI", 8f, FontStyle.Bold), Cursor = Cursors.Hand };
            return b;
        }

        private void SwitchSection(string key)
        {
            activeSection = key;
            pnlNetwork.Visible = key == "network";
            pnlPrinters.Visible = key == "printers";
            pnlDevices.Visible = key == "devices";
            pnlRouter.Visible = key == "router";
            pnlScript.Visible = key == "script";
            pnlTopology.Visible = key == "topology";
            pnlGuide.Visible = key == "guide";
            pnlUpdates.Visible = key == "updates";
            UpdateNavStyles();
            RefreshHeaderMeta();
            if (key == "script") RefreshScript();
            if (key == "network" || key == "topology") RefreshTopology();
            if (key == "router") RefreshRouterScript();
        }

        private void ApplyTheme()
        {
            ComputeThemeColors();
            BackColor = cCanvas;
            ForeColor = cText;
            sidebar.BackColor = cChrome;
            topBar.BackColor = cChrome;
            pageHeader.BackColor = cCanvas;
            contentHost.BackColor = cCanvas;
            lstProfiles.BackColor = cInput;
            lstProfiles.ForeColor = cText;

            PaintTree(this);

            // Specific styled buttons
            btnQuickDownload.BackColor = cPrimary;
            btnQuickDownload.ForeColor = Color.White;
            btnTheme.BackColor = cCard;
            btnTheme.ForeColor = cText;
            btnTheme.FlatAppearance.BorderColor = cCardBorder;
            btnLangUa.BackColor = !isEn ? cNavActive : cInput;
            btnLangUa.ForeColor = !isEn ? cAccent : cTextMuted;
            btnLangUa.FlatAppearance.BorderColor = cCardBorder;
            btnLangEn.BackColor = isEn ? cNavActive : cInput;
            btnLangEn.ForeColor = isEn ? cAccent : cTextMuted;
            btnLangEn.FlatAppearance.BorderColor = cCardBorder;
            btnProfSave.BackColor = cCard; btnProfSave.ForeColor = cText; btnProfSave.FlatAppearance.BorderColor = cCardBorder;
            btnProfDel.BackColor = cCard; btnProfDel.ForeColor = cTextMuted; btnProfDel.FlatAppearance.BorderColor = cCardBorder;

            btnApplyNet.BackColor = cGreen; btnApplyNet.ForeColor = Color.White;
            btnRollbackNet.BackColor = cCard; btnRollbackNet.ForeColor = cText; btnRollbackNet.FlatAppearance.BorderColor = cCardBorder;
            btnAutoDetect.BackColor = cInput; btnAutoDetect.ForeColor = cAccent; btnAutoDetect.FlatAppearance.BorderColor = cAccent;
            btnScanPrinters.BackColor = cInput; btnScanPrinters.ForeColor = cAccent; btnScanPrinters.FlatAppearance.BorderColor = cCardBorder;
            btnAddPrinter.BackColor = cPrimary; btnAddPrinter.ForeColor = Color.White;
            btnInstallPrinters.BackColor = cGreen; btnInstallPrinters.ForeColor = Color.White;
            btnDefaultPrinter.BackColor = cCard; btnDefaultPrinter.ForeColor = cText; btnDefaultPrinter.FlatAppearance.BorderColor = cCardBorder;
            btnEditPrinter.BackColor = cCard; btnEditPrinter.ForeColor = cText; btnEditPrinter.FlatAppearance.BorderColor = cCardBorder;
            btnDelPrinter.BackColor = cCard; btnDelPrinter.ForeColor = Color.FromArgb(248, 113, 113); btnDelPrinter.FlatAppearance.BorderColor = cCardBorder;

            btnScrSave.BackColor = cPrimary; btnScrSave.ForeColor = Color.White;
            btnScrRun.BackColor = cGreen; btnScrRun.ForeColor = Color.White;
            btnScrCopy.BackColor = cCard; btnScrCopy.ForeColor = cText; btnScrCopy.FlatAppearance.BorderColor = cCardBorder;
            btnScrApply.BackColor = scriptMode == "apply" ? cNavActive : cInput; btnScrApply.ForeColor = cText; btnScrApply.FlatAppearance.BorderColor = cCardBorder;
            btnScrRollback.BackColor = scriptMode == "rollback" ? cNavActive : cInput; btnScrRollback.ForeColor = cText; btnScrRollback.FlatAppearance.BorderColor = cCardBorder;
            btnScrPs1.BackColor = scriptFormat == "ps1" ? cNavActive : cInput; btnScrPs1.ForeColor = cText; btnScrPs1.FlatAppearance.BorderColor = cCardBorder;
            btnScrBat.BackColor = scriptFormat == "bat" ? cNavActive : cInput; btnScrBat.ForeColor = cText; btnScrBat.FlatAppearance.BorderColor = cCardBorder;

            btnDownloadExe.BackColor = cGreen; btnDownloadExe.ForeColor = Color.White;
            btnUpdateApp.BackColor = cGreen; btnUpdateApp.ForeColor = Color.White;
            btnCheckUpdates.BackColor = cPrimary; btnCheckUpdates.ForeColor = Color.White;

            // Grid themes
            DataGridView[] grids = new DataGridView[] { gridPrinters, gridDevices, gridFiles };
            foreach (var g in grids)
            {
                if (g == null) continue;
                g.BackgroundColor = cInput;
                g.GridColor = cCardBorder;
                g.ColumnHeadersDefaultCellStyle.BackColor = cChrome;
                g.ColumnHeadersDefaultCellStyle.ForeColor = cTextMuted;
                g.DefaultCellStyle.BackColor = cCard;
                g.DefaultCellStyle.ForeColor = cText;
                g.DefaultCellStyle.SelectionBackColor = cPrimary;
                g.DefaultCellStyle.SelectionForeColor = Color.White;
            }
            if (lstShares != null) { lstShares.BackColor = cInput; lstShares.ForeColor = cText; }
            btnScanLan.BackColor = cPrimary; btnScanLan.ForeColor = Color.White;
            btnListShares.BackColor = cGreen; btnListShares.ForeColor = Color.White;
            btnDevAddPrinter.BackColor = cCard; btnDevAddPrinter.ForeColor = cText; btnDevAddPrinter.FlatAppearance.BorderColor = cCardBorder;
            btnDevOpenWeb.BackColor = cCard; btnDevOpenWeb.ForeColor = cAccent; btnDevOpenWeb.FlatAppearance.BorderColor = cCardBorder;
            btnOpenExplorer.BackColor = cCard; btnOpenExplorer.ForeColor = cText; btnOpenExplorer.FlatAppearance.BorderColor = cCardBorder;
            btnCopyUnc.BackColor = cCard; btnCopyUnc.ForeColor = cText; btnCopyUnc.FlatAppearance.BorderColor = cCardBorder;
            btnRouterUnlock.BackColor = cPrimary; btnRouterUnlock.ForeColor = Color.White;
            btnRouterLock.BackColor = cCard; btnRouterLock.ForeColor = Color.FromArgb(248, 113, 113); btnRouterLock.FlatAppearance.BorderColor = cCardBorder;
            btnRouterTest.BackColor = cCard; btnRouterTest.ForeColor = cAccent; btnRouterTest.FlatAppearance.BorderColor = cCardBorder;
            btnRouterWeb.BackColor = cCard; btnRouterWeb.ForeColor = cAccent; btnRouterWeb.FlatAppearance.BorderColor = cCardBorder;
            btnRouterCopy.BackColor = cCard; btnRouterCopy.ForeColor = cText; btnRouterCopy.FlatAppearance.BorderColor = cCardBorder;
            btnRouterSave.BackColor = cGreen; btnRouterSave.ForeColor = Color.White;

            txtScriptPreview.BackColor = Color.FromArgb(16, 24, 34);
            txtScriptPreview.ForeColor = Color.FromArgb(209, 224, 238);
            txtRouterScript.BackColor = Color.FromArgb(16, 24, 34);
            txtRouterScript.ForeColor = Color.FromArgb(209, 224, 238);
            txtGuideBody.BackColor = cCard; txtGuideBody.ForeColor = cText;
            txtChangelog.BackColor = cInput; txtChangelog.ForeColor = cText;
            txtNetLog.BackColor = cInput; txtNetLog.ForeColor = cText;

            UpdateIpModeUI();
            UpdateNavStyles();
            UpdateOsButtons();
            if (topoCanvas != null) { topoCanvas.DarkMode = darkMode; topoCanvas.Invalidate(); }
            if (netMapCanvas != null) { netMapCanvas.DarkMode = darkMode; netMapCanvas.Invalidate(); }
            if (btnNetMapScan != null)
            {
                btnNetMapScan.BackColor = cNavActive;
                btnNetMapScan.ForeColor = cAccent;
                btnNetMapScan.FlatAppearance.BorderColor = cCardBorder;
            }
        }

        private void PaintTree(Control root)
        {
            foreach (Control c in root.Controls)
            {
                if (c is CardPanel)
                {
                    CardPanel cp = (CardPanel)c;
                    cp.FillColor = cCard;
                    cp.BorderColor = cCardBorder;
                    cp.Invalidate();
                }
                else if (c is TextBox && c != txtScriptPreview && c != txtRouterScript)
                {
                    c.BackColor = cInput;
                    c.ForeColor = cText;
                }
                else if (c is ComboBox)
                {
                    c.BackColor = cInput;
                    c.ForeColor = cText;
                }
                else if (c is CheckBox)
                {
                    c.ForeColor = cText;
                }
                else if (c is Label)
                {
                    string tag = c.Tag as string;
                    if (tag == "title") c.ForeColor = darkMode ? Color.White : Color.FromArgb(23, 26, 33);
                    else if (tag == "accent") c.ForeColor = cAccent;
                    else if (tag == "muted") c.ForeColor = cTextMuted;
                    else c.ForeColor = cText;
                }
                else if (c is Button && c.Parent is CardPanel)
                {
                    if (c != btnAutoDetect && c != btnModeStatic && c != btnModeDhcp && c != btnDownloadExe && c != btnCheckUpdates && c != btnUpdateApp && c != btnNetMapScan)
                    {
                        c.BackColor = cInput;
                        c.ForeColor = cText;
                        ((Button)c).FlatAppearance.BorderColor = cCardBorder;
                    }
                }
                if (c.HasChildren) PaintTree(c);
            }
        }

        private void UpdateNavStyles()
        {
            foreach (var kv in navButtons)
            {
                bool active = kv.Key == activeSection;
                kv.Value.BackColor = active ? cNavActive : cChrome;
                kv.Value.ForeColor = active ? cAccent : cTextMuted;
            }
        }

        private void UpdateOsButtons()
        {
            Button[] arr = new Button[] { btnOsWin, btnOsLinux, btnOsMac };
            string[] keys = new string[] { "windows", "linux", "macos" };
            for (int i = 0; i < 3; i++)
            {
                bool active = targetOS == keys[i];
                arr[i].BackColor = active ? cNavActive : cInput;
                arr[i].ForeColor = active ? cAccent : cTextMuted;
                arr[i].FlatAppearance.BorderColor = cCardBorder;
            }
        }

        private void UpdateIpModeUI()
        {
            txtIp.Enabled = !ipDhcp;
            txtMask.Enabled = !ipDhcp;
            cmbCidr.Enabled = !ipDhcp;
            txtGw.Enabled = !ipDhcp;
            btnModeStatic.BackColor = !ipDhcp ? cNavActive : cInput;
            btnModeStatic.ForeColor = !ipDhcp ? cAccent : cTextMuted;
            btnModeStatic.FlatAppearance.BorderColor = cCardBorder;
            btnModeDhcp.BackColor = ipDhcp ? cNavActive : cInput;
            btnModeDhcp.ForeColor = ipDhcp ? cAccent : cTextMuted;
            btnModeDhcp.FlatAppearance.BorderColor = cCardBorder;
        }

        private void ApplyLanguage()
        {
            int activeP = 0;
            foreach (var p in printers) if (p.Enabled) activeP++;
            navButtons["network"].Text = isEn ? "Network" : "Мережа";
            navButtons["printers"].Text = (isEn ? "Printers" : "Принтери") + "   (" + activeP + "/" + printers.Count + ")";
            navButtons["devices"].Text = isEn ? "Devices & Shares" : "Пристрої та папки";
            navButtons["router"].Text = isEn ? "Router" : "Роутер";
            navButtons["script"].Text = isEn ? "Generated Script" : "Готовий скрипт";
            navButtons["topology"].Text = isEn ? "Topology & Subnet" : "Топологія і підмережа";
            navButtons["guide"].Text = isEn ? "Guide" : "Інструкція";
            navButtons["updates"].Text = isEn ? "Updates & EXE" : "Оновлення та EXE";

            btnScanLan.Text = isEn ? "Scan all LAN devices" : "Сканувати мережу";
            btnDevAddPrinter.Text = isEn ? "+ Add as printer" : "+ Як принтер";
            btnDevOpenWeb.Text = isEn ? "Open Web" : "Веб-інтерфейс";
            btnListShares.Text = isEn ? "Find shared folders" : "Знайти папки";
            btnOpenExplorer.Text = isEn ? "Open Explorer" : "У Провіднику";
            btnCopyUnc.Text = isEn ? "Copy" : "Копія";

            btnRouterUnlock.Text = isEn ? "Unlock router settings" : "Розблокувати роутер";
            btnRouterLock.Text = isEn ? "Lock & clear" : "Заблокувати і очистити";
            btnRouterTest.Text = isEn ? "Test auth" : "Перевірити доступ";
            btnRouterWeb.Text = isEn ? "Open Web Admin" : "Веб-панель";
            btnRouterCopy.Text = isEn ? "Copy script" : "Копіювати";
            btnRouterSave.Text = isEn ? "Save script" : "Зберегти скрипт";
            chkRwIncludePass.Text = isEn ? "Include passwords when copying/saving" : "Включити паролі при копіюванні/збереженні";

            lblProfilesTitle.Text = isEn ? "SAVED PROFILES" : "ЗБЕРЕЖЕНІ ПРОФІЛІ";
            btnProfSave.Text = isEn ? "Save" : "Зберегти";
            btnProfDel.Text = isEn ? "Delete" : "Видалити";

            btnTheme.Text = darkMode ? "Dark" : (isEn ? "Light" : "Світла");
            btnQuickDownload.Text = isEn ? "Download script" : "Завантажити скрипт";

            btnAutoDetect.Text = isEn ? "Auto-detect LAN" : "Автовиявити мережу";
            btnModeStatic.Text = isEn ? "Static IP" : "Статична IP";
            btnModeDhcp.Text = isEn ? "DHCP (auto)" : "DHCP (авто)";
            btnApplyNet.Text = isEn ? "Apply Network & Printers" : "Застосувати налаштування";
            btnRollbackNet.Text = isEn ? "Rollback to DHCP" : "Відкат до DHCP";

            chkAutoDetect.Text = isEn ? "Auto-detect active local network on launch" : "Автовиявлення доступної локальної мережі при запуску";
            chkPrinterPerms.Text = isEn ? "Configure all printer permissions automatically" : "Автоматично налаштувати всі дозволи для принтера";
            chkPrivateProf.Text = isEn ? "Set network profile to Private" : "Перевести профіль мережі у «Приватний»";
            chkFirewall.Text = isEn ? "Enable firewall rules & printer ports" : "Відкрити брандмауер і порти друку";
            chkSpooler.Text = isEn ? "Restart Print Spooler service" : "Перезапустити службу друку (Spooler)";
            chkFlushDns.Text = isEn ? "Flush DNS cache" : "Очистити кеш DNS";
            chkVerifyPing.Text = isEn ? "Verify gateway connectivity (ping)" : "Перевірити доступність шлюзу (ping)";
            chkWinsock.Text = isEn ? "Reset Winsock (reboot required)" : "Скинути Winsock (потрібен ребут)";

            btnScanPrinters.Text = isEn ? "Discover on LAN" : "Виявити в мережі";
            btnAddPrinter.Text = isEn ? "+ Add printer" : "+ Додати принтер";
            btnInstallPrinters.Text = isEn ? "Install selected printers" : "Встановити обрані принтери";
            btnDefaultPrinter.Text = isEn ? "Set default" : "За замовчуванням";
            btnEditPrinter.Text = isEn ? "Edit" : "Редагувати";
            btnDelPrinter.Text = isEn ? "Delete" : "Видалити";

            btnScrApply.Text = isEn ? "Apply Setup" : "Налаштування";
            btnScrRollback.Text = isEn ? "Rollback (DHCP)" : "Відкат (DHCP)";
            btnScrCopy.Text = isEn ? "Copy" : "Копіювати";
            btnScrSave.Text = isEn ? "Save" : "Зберегти";
            btnScrRun.Text = isEn ? "Run now" : "Запустити";

            btnDownloadExe.Text = (isEn ? "Download " : "Завантажити ") + "NetworkMaster v" + AppVersion + ".exe";
            btnUpdateApp.Text = (isEn ? "Update program" : "Оновити програму") + (string.IsNullOrEmpty(latestVersion) ? "" : " (v" + latestVersion + ")");
            btnCheckUpdates.Text = isEn ? "Check for updates" : "Перевірити оновлення";
            chkAutoCheck.Text = isEn ? "Auto-check for updates on launch" : "Автоперевірка оновлень при відкритті";
            if (string.IsNullOrEmpty(latestVersion))
                lblUpdateStatus.Text = isEn ? "Current version: v" + AppVersion + " · Every change bumps +0.0.1" : "Поточна версія: v" + AppVersion + " · Кожна зміна +0.0.1";

            if (lblNetMapTitle != null)
                lblNetMapTitle.Text = isEn ? "Connected Network Devices (right-click for IP & folders)" : "Підключені пристрої мережі (правий клік — IP і папки)";
            if (btnNetMapScan != null)
                btnNetMapScan.Text = isEn ? "Scan devices" : "Сканувати пристрої";

            txtChangelog.Text = isEn
                ? "v" + AppVersion + " — Fixed downloaded EXE filename so the browser and desktop Save dialog always match the current app version (NetworkMaster v" + AppVersion + ".exe).\r\nv1.0.9 — Added interactive connected-devices map directly on the Network tab with right-click context menu.\r\nv1.0.8 — Added 'Update program' button in the Updates section with SemVer check and automatic download & launch.\r\nv1.0.7 — Fixed Windows taskbar icon, versioned EXE name, live LAN device scanner, SMB folder & file browser, and credential-gated Router settings."
                : "v" + AppVersion + " — Виправлено ім’я завантажуваного EXE-файлу: тепер діалог збереження у браузері та десктопній програмі завжди точно відповідає поточній версії (NetworkMaster v" + AppVersion + ".exe).\r\nv1.0.9 — Додано інтерактивну карту підключених пристроїв на вкладці «Мережа» з контекстним меню.\r\nv1.0.8 — Додано кнопку «Оновити програму» у розділі оновлень із точним порівнянням версій та автоматичним запуском нової версії.\r\nv1.0.7 — Виправлено іконку на панелі задач, версія у назві EXE, живе сканування пристроїв LAN, огляд SMB-папок і файлів та налаштування роутера за логіном/паролем.";

            RefreshHeaderMeta();
            RefreshGuide();
        }

        private void RefreshHeaderMeta()
        {
            string title = navButtons[activeSection].Text;
            if (activeSection == "printers") title = isEn ? "Network Printers" : "Мережеві принтери";
            string sub = "";
            if (activeSection == "network") sub = isEn ? "Configure IPv4, DNS, auto-detection, and automatic printer permissions" : "Вкажіть параметри IPv4, DNS, автовиявлення та дозволи для принтерів";
            else if (activeSection == "printers") sub = isEn ? "Add printers manually or discover them on the LAN with Windows Update drivers" : "Додайте принтери вручну або виявіть їх у мережі з драйверами Windows Update";
            else if (activeSection == "devices") sub = isEn ? "Scan all connected LAN devices and browse accessible shared folders and files natively" : "Виявлення всіх пристроїв локальної мережі та живий огляд доступних SMB-папок і файлів";
            else if (activeSection == "router") sub = isEn ? "Configure Wi-Fi, LAN/DHCP, and security options after entering router credentials" : "Керування Wi-Fi, LAN/DHCP і безпекою роутера після введення логіну та паролю";
            else if (activeSection == "script") sub = isEn ? "Copy, save, or execute the automation script directly" : "Скопіюйте, збережіть або запустіть згенерований скрипт";
            else if (activeSection == "topology") sub = isEn ? "Visual network diagram and IPv4 subnet calculator" : "Візуальна схема локальної мережі та калькулятор підмережі";
            else if (activeSection == "guide") sub = isEn ? "Step-by-step instructions and troubleshooting FAQ" : "Покрокова інструкція для Windows, Linux і macOS";
            else if (activeSection == "updates") sub = isEn ? "Portable EXE download, background updates, and changelog" : "Завантаження NetworkMaster v" + AppVersion + ".exe, перевірка оновлень та історія версій";

            lblBreadcrumb.Text = AppName + "  /  " + title;
            lblPageTitle.Text = title;
            lblPageSubtitle.Text = sub;
            RefreshPageMeta();
        }

        private void RefreshPageMeta()
        {
            int activeP = 0;
            foreach (var p in printers) if (p.Enabled) activeP++;
            lblPageMeta.Text = "v" + AppVersion + "  ·  " + (ipDhcp ? "DHCP" : txtIp.Text) + "  ·  " + (isEn ? "Printers in script: " : "Принтерів у скрипті: ") + activeP;
            navButtons["printers"].Text = (isEn ? "Printers" : "Принтери") + "   (" + activeP + "/" + printers.Count + ")";
        }

        private void RefreshAllDynamic()
        {
            UpdateSubnetLabel();
            RefreshPrintersGrid();
            RefreshTopology();
            RefreshCalc();
            RefreshScript();
            RefreshGuide();
        }

        private void UpdateSubnetLabel()
        {
            lblSubnetSummary.Text = ipDhcp ? (isEn ? "DHCP mode — IP, mask, and gateway assigned automatically" : "Режим DHCP — IP, маска та шлюз видаються роутером автоматично") : SubnetCalc.GetInfoSummary(txtIp.Text, txtMask.Text, isEn);
        }

        private void RefreshPrintersGrid()
        {
            gridPrinters.Rows.Clear();
            string q = (txtPrinterSearch.Text ?? "").Trim().ToLowerInvariant();
            int shown = 0;
            foreach (var p in printers)
            {
                if (printerProtoFilter != "all" && p.Protocol != printerProtoFilter) continue;
                if (!string.IsNullOrEmpty(q) && !p.Name.ToLowerInvariant().Contains(q) && !p.Host.ToLowerInvariant().Contains(q) && !p.Location.ToLowerInvariant().Contains(q)) continue;
                int rowIdx = gridPrinters.Rows.Add(
                    p.Enabled,
                    p.Name + (p.IsDefault ? (isEn ? "  [Default]" : "  [Основний]") : "") + (string.IsNullOrEmpty(p.Location) ? "" : " — " + p.Location),
                    p.Host + ":" + p.Port,
                    p.Protocol.ToUpper(),
                    p.Driver + (p.UseWindowsUpdate ? " (WU)" : "")
                );
                gridPrinters.Rows[rowIdx].Tag = p;
                shown++;
            }
            lblPrinterCount.Text = shown + " / " + printers.Count;
        }

        private PrinterEntry SelectedPrinter()
        {
            if (gridPrinters.SelectedRows.Count == 0) return null;
            return gridPrinters.SelectedRows[0].Tag as PrinterEntry;
        }

        private void WireTopologyEvents(TopologyCanvas c)
        {
            c.CopyIpRequested += (ip) =>
            {
                try { Clipboard.SetText(ip); } catch { }
                MessageBox.Show((isEn ? "Copied IP: " : "IP скопійовано: ") + ip, AppName, MessageBoxButtons.OK, MessageBoxIcon.Information);
            };
            c.BrowseSharesRequested += async (ip) =>
            {
                txtShareHost.Text = ip;
                SwitchSection("devices");
                await ScanHostSharesAsync(ip);
            };
            c.OpenWebRequested += (url) =>
            {
                if (!string.IsNullOrEmpty(url) && (url.StartsWith("http://", StringComparison.OrdinalIgnoreCase) || url.StartsWith("https://", StringComparison.OrdinalIgnoreCase)))
                {
                    try { Process.Start(url); } catch { }
                }
            };
            c.AddPrinterRequested += (name, ip, port) =>
            {
                foreach (var ex in printers)
                {
                    if (string.Equals(ex.Host, ip, StringComparison.OrdinalIgnoreCase) && ex.Port == port) return;
                }
                string proto = port == 631 ? "ipp" : (port == 515 ? "lpr" : "raw");
                printers.Add(new PrinterEntry { Name = name, Host = ip, Port = port, Protocol = proto, Driver = "Microsoft IPP Class Driver", UseWindowsUpdate = true, Enabled = true });
                RefreshPrintersGrid(); RefreshTopology(); RefreshScript(); RefreshPageMeta();
                MessageBox.Show((isEn ? "Added printer: " : "Додано принтер: ") + name, AppName, MessageBoxButtons.OK, MessageBoxIcon.Information);
            };
        }

        private void SyncCanvas(TopologyCanvas c)
        {
            if (c == null) return;
            c.DarkMode = darkMode;
            c.IsEn = isEn;
            c.Dhcp = ipDhcp;
            c.Gateway = txtGw.Text.Trim();
            c.DnsText = txtDns1.Text.Trim();
            c.Ip = txtIp.Text.Trim();
            c.Mask = txtMask.Text.Trim();
            c.Adapter = txtAdapter.Text.Trim();
            c.Workgroup = txtWorkgroup.Text.Trim();
            c.Printers = printers;
            c.Devices = lanDevices;
            int reqH = c.CalculateRequiredHeight();
            if (c == netMapCanvas)
            {
                int targetH = Math.Max(250, reqH);
                if (c.Height != targetH) c.Height = targetH;
                if (netMapScroll != null)
                {
                    int targetW = Math.Max(640, netMapScroll.ClientSize.Width - 2);
                    if (c.Width != targetW) c.Width = targetW;
                }
            }
            else if (c == topoCanvas)
            {
                int targetH = Math.Max(260, reqH);
                if (c.Height != targetH) c.Height = targetH;
                if (topoScroll != null)
                {
                    int targetW = Math.Max(640, topoScroll.ClientSize.Width - 2);
                    if (c.Width != targetW) c.Width = targetW;
                }
            }
            c.Invalidate();
        }

        private void RefreshTopology()
        {
            SyncCanvas(topoCanvas);
            SyncCanvas(netMapCanvas);
        }

        private void RefreshCalc()
        {
            if (lblCalcResult == null) return;
            string ip = txtCalcIp.Text.Trim();
            string mask = txtCalcMask.Text.Trim();
            if (!SubnetCalc.IsValidIPv4(ip) || !SubnetCalc.IsValidMask(mask))
            {
                lblCalcResult.Text = isEn ? "Enter a valid IPv4 address and subnet mask." : "Введіть коректну IPv4-адресу та маску підмережі.";
                return;
            }
            uint ipInt = SubnetCalc.IpToInt(ip);
            uint mInt = SubnetCalc.IpToInt(mask);
            int cidr = SubnetCalc.MaskToCidr(mask);
            uint net = ipInt & mInt;
            uint bcast = net | (~mInt);
            uint wild = ~mInt;
            long hostsCount = (long)(1UL << (32 - cidr)) - 2;
            if (cidr == 31) hostsCount = 2;
            if (cidr == 32) hostsCount = 1;
            uint first = cidr >= 31 ? net : net + 1;
            uint last = cidr >= 31 ? bcast : bcast - 1;
            lblCalcResult.Text = (isEn ? "CIDR:              /" : "CIDR:              /") + cidr + "\r\n" +
                (isEn ? "Network Address:   " : "Адреса мережі:     ") + SubnetCalc.IntToIp(net) + "\r\n" +
                (isEn ? "Broadcast:         " : "Broadcast:         ") + SubnetCalc.IntToIp(bcast) + "\r\n" +
                (isEn ? "Usable Range:      " : "Робочий діапазон:  ") + SubnetCalc.IntToIp(first) + " — " + SubnetCalc.IntToIp(last) + "\r\n" +
                (isEn ? "Wildcard Mask:     " : "Зворотна маска:    ") + SubnetCalc.IntToIp(wild) + "\r\n" +
                (isEn ? "Usable Hosts:      " : "Доступно хостів:   ") + hostsCount + "\r\n" +
                (isEn ? "Class / Type:      " : "Клас і тип:        ") + SubnetCalc.GetClassLabel(ip, isEn);
        }

        private void RefreshGuide()
        {
            if (txtGuideBody == null) return;
            if (isEn)
            {
                txtGuideBody.Text = "Execution Guide (" + targetOS.ToUpper() + ")\r\n\r\n" +
                    "1. Open the Network tab and click 'Auto-detect LAN' or enter your IPv4/DNS values.\r\n" +
                    "2. Open the Printers tab to add printers manually or scan the active subnet on ports 9100/631/515.\r\n" +
                    "3. Keep 'Configure all printer permissions automatically' enabled to set Private profile, Spooler/WSD/SSDP services, firewall ports, Point and Print policies, and RpcAuthnLevelPrivacyEnabled.\r\n" +
                    "4. Click 'Apply Network & Printers' (run NetworkMaster.exe as Administrator) or export a script from 'Generated Script'.\r\n\r\n" +
                    "FAQ\r\n" +
                    "• Best protocol? Raw TCP/IP (9100) for classic office laser printers; IPP (631) for driverless printing.\r\n" +
                    "• Windows Update drivers? Network Master queries Microsoft.Update.Session automatically and falls back to Microsoft IPP Class Driver.\r\n" +
                    "• How to undo? Switch 'Generated Script' to 'Rollback (DHCP)' or click 'Rollback to DHCP'.";
            }
            else
            {
                txtGuideBody.Text = "Інструкція із запуску (" + targetOS.ToUpper() + ")\r\n\r\n" +
                    "1. У розділі «Мережа» натисніть «Автовиявити мережу» або вкажіть IPv4/DNS вручну.\r\n" +
                    "2. У розділі «Принтери» додайте принтери або запустіть автопошук у підмережі (порти 9100/631/515).\r\n" +
                    "3. Залиште увімкненою опцію «Автоматично налаштувати всі дозволи для принтера» — програма сама налаштує Приватний профіль, служби Spooler/WSD/SSDP, порти брандмауера, Point and Print та RpcAuthnLevelPrivacyEnabled.\r\n" +
                    "4. Натисніть «Застосувати налаштування» (від імені Адміністратора) або збережіть скрипт у розділі «Готовий скрипт».\r\n\r\n" +
                    "Часті запитання\r\n" +
                    "• Який протокол обрати? Raw TCP/IP (9100) для офісних лазерних принтерів; IPP (631) для сучасного друку без драйверів.\r\n" +
                    "• Драйвери Windows Update? Програма шукає їх через Microsoft.Update.Session та використовує Microsoft IPP Class Driver як резервний варіант.\r\n" +
                    "• Як відкотити зміни? Перемкніть режим на «Відкат (DHCP)» або натисніть кнопку «Відкат до DHCP».";
            }
        }

        private string BuildScriptText()
        {
            StringBuilder sb = new StringBuilder();
            string adapter = string.IsNullOrWhiteSpace(txtAdapter.Text) ? "Ethernet" : txtAdapter.Text.Trim();
            int activeP = 0;
            foreach (var p in printers) if (p.Enabled) activeP++;

            if (targetOS == "windows" && scriptFormat == "bat")
            {
                sb.AppendLine("@echo off");
                sb.AppendLine("chcp 65001 >nul");
                sb.AppendLine("title " + AppName + " v" + AppVersion);
                sb.AppendLine("net session >nul 2>&1 || (powershell -Command \"Start-Process '%~f0' -Verb RunAs\" & exit /b)");
                sb.AppendLine("set \"ADAPTER=" + adapter + "\"");
                if (scriptMode == "rollback")
                {
                    sb.AppendLine("netsh interface ipv4 set address name=\"%ADAPTER%\" source=dhcp");
                    sb.AppendLine("netsh interface ipv4 set dnsservers name=\"%ADAPTER%\" source=dhcp");
                    sb.AppendLine("ipconfig /renew & ipconfig /flushdns");
                }
                else
                {
                    if (ipDhcp) sb.AppendLine("netsh interface ipv4 set address name=\"%ADAPTER%\" source=dhcp");
                    else sb.AppendLine("netsh interface ipv4 set address name=\"%ADAPTER%\" static " + txtIp.Text.Trim() + " " + txtMask.Text.Trim() + " " + txtGw.Text.Trim());
                    if (!string.IsNullOrWhiteSpace(txtDns1.Text)) sb.AppendLine("netsh interface ipv4 set dnsservers name=\"%ADAPTER%\" static " + txtDns1.Text.Trim() + " primary");
                    if (!string.IsNullOrWhiteSpace(txtDns2.Text)) sb.AppendLine("netsh interface ipv4 add dnsservers name=\"%ADAPTER%\" " + txtDns2.Text.Trim() + " index=2");
                    sb.AppendLine("netsh advfirewall firewall set rule group=\"File and Printer Sharing\" new enable=Yes >nul 2>&1");
                    sb.AppendLine("netsh advfirewall firewall set rule group=\"Network Discovery\" new enable=Yes >nul 2>&1");
                    sb.AppendLine("netsh advfirewall firewall add rule name=\"NetworkMaster Printer TCP\" dir=out action=allow protocol=TCP remoteport=9100,631,515,445 >nul 2>&1");
                    sb.AppendLine("for %%S in (Spooler FDResPub fdPHost SSDPSRV upnphost LanmanWorkstation LanmanServer) do (sc config %%S start= auto >nul 2>&1 & net start %%S >nul 2>&1)");
                    sb.AppendLine("reg add \"HKLM\\SOFTWARE\\Policies\\Microsoft\\Windows NT\\Printers\\PointAndPrint\" /v RestrictDriverInstallationToAdministrators /t REG_DWORD /d 0 /f >nul 2>&1");
                    sb.AppendLine("reg add \"HKLM\\SYSTEM\\CurrentControlSet\\Control\\Print\" /v RpcAuthnLevelPrivacyEnabled /t REG_DWORD /d 0 /f >nul 2>&1");
                }
                sb.AppendLine("pause");
                return sb.ToString();
            }

            if (targetOS == "linux" || targetOS == "macos")
            {
                sb.AppendLine("#!/usr/bin/env bash");
                sb.AppendLine("# " + AppName + " v" + AppVersion + " (" + targetOS + ")");
                sb.AppendLine("# " + AppAuthor);
                sb.AppendLine("set -euo pipefail");
                sb.AppendLine(scriptMode == "rollback" ? "echo \"Rollback to DHCP\"" : "echo \"Applying network & " + activeP + " printers\"");
                foreach (var p in printers)
                {
                    if (!p.Enabled) continue;
                    string uri = p.Protocol == "ipp" ? "ipp://" + p.Host + ":" + p.Port + "/" + (string.IsNullOrEmpty(p.Queue) ? "ipp/print" : p.Queue) : "socket://" + p.Host + ":" + p.Port;
                    sb.AppendLine("lpadmin -p '" + p.Name.Replace(" ", "_") + "' -E -v '" + uri + "' -m everywhere");
                }
                return sb.ToString();
            }

            // Windows PowerShell
            sb.AppendLine("#Requires -RunAsAdministrator");
            sb.AppendLine("# " + AppName + " v" + AppVersion + " — " + AppAuthor);
            sb.AppendLine("$ErrorActionPreference = 'Continue'");
            if (chkAutoDetect.Checked)
            {
                sb.AppendLine("$Route = Get-NetRoute -DestinationPrefix '0.0.0.0/0' -AddressFamily IPv4 -ErrorAction SilentlyContinue | Sort-Object RouteMetric,InterfaceMetric | Select-Object -First 1");
                sb.AppendLine("$Adapter = if ($Route) { Get-NetAdapter -InterfaceIndex $Route.InterfaceIndex } else { Get-NetAdapter -Name '" + adapter.Replace("'", "''") + "' }");
            }
            else
            {
                sb.AppendLine("$Adapter = Get-NetAdapter -Name '" + adapter.Replace("'", "''") + "'");
            }
            if (scriptMode == "rollback")
            {
                sb.AppendLine("Set-NetIPInterface -InterfaceIndex $Adapter.ifIndex -Dhcp Enabled");
                sb.AppendLine("Set-DnsClientServerAddress -InterfaceIndex $Adapter.ifIndex -ResetServerAddresses");
                sb.AppendLine("ipconfig /renew | Out-Null; ipconfig /flushdns | Out-Null");
            }
            else
            {
                if (ipDhcp)
                    sb.AppendLine("Set-NetIPInterface -InterfaceIndex $Adapter.ifIndex -Dhcp Enabled");
                else
                    sb.AppendLine("New-NetIPAddress -InterfaceIndex $Adapter.ifIndex -IPAddress '" + txtIp.Text.Trim() + "' -PrefixLength " + SubnetCalc.MaskToCidr(txtMask.Text) + " -DefaultGateway '" + txtGw.Text.Trim() + "' -ErrorAction SilentlyContinue");

                if (!string.IsNullOrWhiteSpace(txtDns1.Text))
                    sb.AppendLine("Set-DnsClientServerAddress -InterfaceIndex $Adapter.ifIndex -ServerAddresses @('" + txtDns1.Text.Trim() + "'" + (string.IsNullOrWhiteSpace(txtDns2.Text) ? "" : ",'" + txtDns2.Text.Trim() + "'") + ")");

                if (chkPrivateProf.Checked || chkPrinterPerms.Checked)
                    sb.AppendLine("Set-NetConnectionProfile -InterfaceIndex $Adapter.ifIndex -NetworkCategory Private -ErrorAction SilentlyContinue");

                if (chkFirewall.Checked || chkPrinterPerms.Checked)
                {
                    sb.AppendLine("Enable-NetFirewallRule -DisplayGroup 'File and Printer Sharing','Network Discovery' -ErrorAction SilentlyContinue");
                    sb.AppendLine("New-NetFirewallRule -DisplayName 'NetworkMaster Printer TCP' -Direction Outbound -Action Allow -Protocol TCP -RemotePort 9100,631,515,445 -ErrorAction SilentlyContinue | Out-Null");
                    sb.AppendLine("New-NetFirewallRule -DisplayName 'NetworkMaster Printer UDP' -Direction Outbound -Action Allow -Protocol UDP -RemotePort 3702,5353 -ErrorAction SilentlyContinue | Out-Null");
                }

                if (chkPrinterPerms.Checked)
                {
                    sb.AppendLine("foreach ($s in @('Spooler','FDResPub','fdPHost','SSDPSRV','upnphost','LanmanWorkstation','LanmanServer')) { Set-Service $s -StartupType Automatic -ErrorAction SilentlyContinue; Start-Service $s -ErrorAction SilentlyContinue }");
                    sb.AppendLine("New-Item 'HKLM:\\SOFTWARE\\Policies\\Microsoft\\Windows NT\\Printers\\PointAndPrint' -Force | Out-Null");
                    sb.AppendLine("Set-ItemProperty 'HKLM:\\SOFTWARE\\Policies\\Microsoft\\Windows NT\\Printers\\PointAndPrint' -Name RestrictDriverInstallationToAdministrators -Value 0 -Type DWord -ErrorAction SilentlyContinue");
                    sb.AppendLine("Set-ItemProperty 'HKLM:\\SYSTEM\\CurrentControlSet\\Control\\Print' -Name RpcAuthnLevelPrivacyEnabled -Value 0 -Type DWord -ErrorAction SilentlyContinue");
                    sb.AppendLine("Set-ItemProperty 'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\DriverSearching' -Name SearchOrderConfig -Value 1 -Type DWord -ErrorAction SilentlyContinue");
                }

                foreach (var p in printers)
                {
                    if (!p.Enabled) continue;
                    string pName = p.Name.Replace("'", "''");
                    string pHost = p.Host.Replace("'", "''");
                    string pDrv = p.Driver.Replace("'", "''");
                    string portName = "IP_" + pHost + "_" + p.Port;
                    sb.AppendLine("Add-PrinterPort -Name '" + portName + "' -PrinterHostAddress '" + pHost + "' -PortNumber " + p.Port + " -ErrorAction SilentlyContinue");
                    sb.AppendLine("Add-PrinterDriver -Name '" + pDrv + "' -ErrorAction SilentlyContinue");
                    sb.AppendLine("$drv = if (Get-PrinterDriver -Name '" + pDrv + "' -ErrorAction SilentlyContinue) { '" + pDrv + "' } else { 'Microsoft IPP Class Driver' }");
                    sb.AppendLine("Add-Printer -Name '" + pName + "' -PortName '" + portName + "' -DriverName $drv -ErrorAction SilentlyContinue");
                }
            }
            return sb.ToString();
        }

        private void RefreshScript()
        {
            if (txtScriptPreview == null) return;
            string code = BuildScriptText();
            txtScriptPreview.Text = code;
            string ext = targetOS == "windows" ? (scriptFormat == "bat" ? ".bat" : ".ps1") : ".sh";
            string fname = "setup_network" + (scriptMode == "rollback" ? "_rollback" : "") + ext;
            lblScrMeta.Text = fname + "  ·  " + code.Split('\n').Length + (isEn ? " lines" : " рядків");
            btnScrPs1.Enabled = targetOS == "windows";
            btnScrBat.Enabled = targetOS == "windows";
        }

        private void SaveGeneratedScript()
        {
            string ext = targetOS == "windows" ? (scriptFormat == "bat" ? "bat" : "ps1") : "sh";
            string fname = "setup_network" + (scriptMode == "rollback" ? "_rollback" : "") + "." + ext;
            using (SaveFileDialog sfd = new SaveFileDialog { FileName = fname, Filter = "Script (*." + ext + ")|*." + ext + "|All (*.*)|*.*" })
            {
                if (sfd.ShowDialog(this) == DialogResult.OK)
                {
                    File.WriteAllText(sfd.FileName, BuildScriptText(), new UTF8Encoding(ext == "ps1"));
                    AppendLog("[+] Saved script: " + sfd.FileName);
                }
            }
        }

        private void LoadProfiles()
        {
            profiles.Clear();
            try
            {
                if (!File.Exists(ProfilesPath)) return;
                foreach (string line in File.ReadAllLines(ProfilesPath, Encoding.UTF8))
                {
                    string[] p = line.Split('|');
                    if (p.Length >= 9)
                    {
                        profiles.Add(new SavedProfile
                        {
                            Name = p[0], TargetOS = p[1], Adapter = p[2], Workgroup = p[3],
                            Dhcp = p[4] == "1", Ip = p[5], Mask = p[6], Gateway = p[7], Dns1 = p[8], Dns2 = p.Length > 9 ? p[9] : ""
                        });
                    }
                }
            }
            catch { }
        }

        private void PersistProfiles()
        {
            try
            {
                List<string> lines = new List<string>();
                foreach (var p in profiles)
                {
                    lines.Add(string.Join("|", new string[] { p.Name.Replace("|", ""), p.TargetOS, p.Adapter, p.Workgroup, p.Dhcp ? "1" : "0", p.Ip, p.Mask, p.Gateway, p.Dns1, p.Dns2 }));
                }
                File.WriteAllLines(ProfilesPath, lines.ToArray(), Encoding.UTF8);
            }
            catch { }
        }

        private void RefreshProfilesList()
        {
            if (lstProfiles == null) return;
            lstProfiles.Items.Clear();
            foreach (var p in profiles) lstProfiles.Items.Add(p.Name + " (" + (p.Dhcp ? "DHCP" : p.Ip) + ")");
        }

        private void SaveCurrentProfile()
        {
            string name = (isEn ? "Profile " : "Профіль ") + (profiles.Count + 1);
            profiles.Insert(0, new SavedProfile
            {
                Name = name, TargetOS = targetOS, Adapter = txtAdapter.Text.Trim(), Workgroup = txtWorkgroup.Text.Trim(),
                Dhcp = ipDhcp, Ip = txtIp.Text.Trim(), Mask = txtMask.Text.Trim(), Gateway = txtGw.Text.Trim(),
                Dns1 = txtDns1.Text.Trim(), Dns2 = txtDns2.Text.Trim()
            });
            PersistProfiles();
            RefreshProfilesList();
        }

        private void LoadSelectedProfile()
        {
            int idx = lstProfiles.SelectedIndex;
            if (idx < 0 || idx >= profiles.Count) return;
            SavedProfile p = profiles[idx];
            targetOS = p.TargetOS;
            txtAdapter.Text = p.Adapter;
            txtWorkgroup.Text = p.Workgroup;
            ipDhcp = p.Dhcp;
            txtIp.Text = p.Ip;
            txtMask.Text = p.Mask;
            txtGw.Text = p.Gateway;
            txtDns1.Text = p.Dns1;
            txtDns2.Text = p.Dns2;
            UpdateIpModeUI(); UpdateOsButtons(); RefreshAllDynamic();
        }

        private void DeleteSelectedProfile()
        {
            int idx = lstProfiles.SelectedIndex;
            if (idx < 0 || idx >= profiles.Count) return;
            profiles.RemoveAt(idx);
            PersistProfiles();
            RefreshProfilesList();
        }

        private void AppendLog(string line)
        {
            if (txtNetLog == null) return;
            if (InvokeRequired) { Invoke(new Action<string>(AppendLog), line); return; }
            txtNetLog.AppendText("[" + DateTime.Now.ToString("HH:mm:ss") + "] " + line + Environment.NewLine);
        }

        private bool IsAdmin()
        {
            using (var id = WindowsIdentity.GetCurrent())
                return new WindowsPrincipal(id).IsInRole(WindowsBuiltInRole.Administrator);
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
                string o = p.StandardOutput.ReadToEnd() + p.StandardError.ReadToEnd();
                p.WaitForExit();
                return o.Trim();
            }
        }

        private void DetectActiveNetwork(bool silent)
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
                            if (gw.Address.AddressFamily == AddressFamily.InterNetwork) { txtGw.Text = gw.Address.ToString(); break; }
                        }
                        if (props.DnsAddresses.Count > 0 && props.DnsAddresses[0].AddressFamily == AddressFamily.InterNetwork)
                            txtDns1.Text = props.DnsAddresses[0].ToString();
                        AppendLog("[+] Auto-detected LAN: " + ni.Name + " (" + ip + " / gw " + txtGw.Text + ")");
                        RefreshAllDynamic();
                        return;
                    }
                }
                if (!silent) MessageBox.Show(isEn ? "No active IPv4 adapter found." : "Активний IPv4 адаптер не знайдено.", AppName, MessageBoxButtons.OK, MessageBoxIcon.Information);
            }
            catch (Exception ex) { AppendLog("[!] Detect error: " + ex.Message); }
        }

        private async Task ScanPrintersAsync()
        {
            string baseIp = txtIp.Text.Trim();
            string[] parts = baseIp.Split('.');
            if (parts.Length != 4) return;
            string prefix = parts[0] + "." + parts[1] + "." + parts[2] + ".";
            btnScanPrinters.Enabled = false;
            AppendLog("[*] Scanning " + prefix + "1-254 (9100, 631, 515)...");
            int found = 0;
            await Task.Run(() =>
            {
                int[] ports = new int[] { 9100, 631, 515 };
                Parallel.For(1, 255, new ParallelOptions { MaxDegreeOfParallelism = 48 }, i =>
                {
                    string ip = prefix + i;
                    foreach (int port in ports)
                    {
                        try
                        {
                            using (var tcp = new TcpClient())
                            {
                                var ar = tcp.BeginConnect(ip, port, null, null);
                                if (ar.AsyncWaitHandle.WaitOne(180) && tcp.Connected)
                                {
                                    tcp.EndConnect(ar);
                                    string name = "Printer_" + ip.Replace(".", "_");
                                    try { string hn = Dns.GetHostEntry(ip).HostName; if (!string.IsNullOrEmpty(hn)) name = hn.Split('.')[0]; } catch { }
                                    string proto = port == 631 ? "ipp" : (port == 515 ? "lpr" : "raw");
                                    Invoke(new Action(() =>
                                    {
                                        bool exists = false;
                                        foreach (var ex in printers) if (ex.Host == ip) { exists = true; break; }
                                        if (!exists)
                                        {
                                            printers.Add(new PrinterEntry { Name = name, Host = ip, Port = port, Protocol = proto, Driver = "Microsoft IPP Class Driver", UseWindowsUpdate = true, Enabled = true });
                                            found++;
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
            RefreshPrintersGrid(); RefreshTopology(); RefreshScript(); RefreshPageMeta();
            btnScanPrinters.Enabled = true;
            MessageBox.Show(isEn ? "Discovery complete. New printers found: " + found : "Сканування завершено. Знайдено нових принтерів: " + found, AppName, MessageBoxButtons.OK, MessageBoxIcon.Information);
        }

        private async Task ApplyAllAsync()
        {
            if (!IsAdmin())
            {
                MessageBox.Show(isEn ? "Please run NetworkMaster.exe as Administrator." : "Запустіть NetworkMaster.exe від імені Адміністратора.", AppName, MessageBoxButtons.OK, MessageBoxIcon.Warning);
                return;
            }
            btnApplyNet.Enabled = false;
            string adapter = txtAdapter.Text.Trim();
            string ip = txtIp.Text.Trim();
            string mask = txtMask.Text.Trim();
            string gw = txtGw.Text.Trim();
            string d1 = txtDns1.Text.Trim();
            string d2 = txtDns2.Text.Trim();
            bool doDhcp = ipDhcp, doPerms = chkPrinterPerms.Checked, doFw = chkFirewall.Checked, doFlush = chkFlushDns.Checked;
            await Task.Run(() =>
            {
                AppendLog("[*] Applying IPv4 to " + adapter + "...");
                if (doDhcp) RunCmd("netsh", "interface ipv4 set address name=\"" + adapter + "\" source=dhcp");
                else RunCmd("netsh", "interface ipv4 set address name=\"" + adapter + "\" static " + ip + " " + mask + (string.IsNullOrEmpty(gw) ? "" : " " + gw));
                if (!string.IsNullOrEmpty(d1))
                {
                    RunCmd("netsh", "interface ipv4 set dnsservers name=\"" + adapter + "\" static " + d1 + " primary");
                    if (!string.IsNullOrEmpty(d2)) RunCmd("netsh", "interface ipv4 add dnsservers name=\"" + adapter + "\" " + d2 + " index=2");
                }
                if (doPerms || doFw)
                {
                    AppendLog("[*] Configuring all Windows printer permissions...");
                    RunCmd("powershell", "-NoProfile -ExecutionPolicy Bypass -Command \"Get-NetConnectionProfile | Set-NetConnectionProfile -NetworkCategory Private -ErrorAction SilentlyContinue; foreach ($s in @('Spooler','FDResPub','fdPHost','SSDPSRV','upnphost','LanmanWorkstation','LanmanServer')) { Set-Service -Name $s -StartupType Automatic -ErrorAction SilentlyContinue; Start-Service -Name $s -ErrorAction SilentlyContinue }; New-Item -Path 'HKLM:\\SOFTWARE\\Policies\\Microsoft\\Windows NT\\Printers\\PointAndPrint' -Force | Out-Null; Set-ItemProperty -Path 'HKLM:\\SOFTWARE\\Policies\\Microsoft\\Windows NT\\Printers\\PointAndPrint' -Name 'RestrictDriverInstallationToAdministrators' -Value 0 -Type DWord -ErrorAction SilentlyContinue; Set-ItemProperty -Path 'HKLM:\\SYSTEM\\CurrentControlSet\\Control\\Print' -Name 'RpcAuthnLevelPrivacyEnabled' -Value 0 -Type DWord -ErrorAction SilentlyContinue; Set-ItemProperty -Path 'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\DriverSearching' -Name 'SearchOrderConfig' -Value 1 -Type DWord -ErrorAction SilentlyContinue\"");
                    RunCmd("netsh", "advfirewall firewall set rule group=\"File and Printer Sharing\" new enable=Yes");
                    RunCmd("netsh", "advfirewall firewall set rule group=\"Network Discovery\" new enable=Yes");
                    RunCmd("netsh", "advfirewall firewall add rule name=\"NetworkMaster Printer TCP\" dir=out action=allow protocol=TCP remoteport=9100,631,515,445");
                    RunCmd("netsh", "advfirewall firewall add rule name=\"NetworkMaster Printer UDP\" dir=out action=allow protocol=UDP remoteport=3702,5353");
                }
                if (doFlush) RunCmd("ipconfig", "/flushdns");
            });
            await InstallSelectedPrintersAsync();
            btnApplyNet.Enabled = true;
            AppendLog("[+] All done!");
        }

        private async Task InstallSelectedPrintersAsync()
        {
            if (!IsAdmin()) { MessageBox.Show(isEn ? "Run as Administrator." : "Запустіть від імені Адміністратора.", AppName, MessageBoxButtons.OK, MessageBoxIcon.Warning); return; }
            await Task.Run(() =>
            {
                foreach (var pr in printers)
                {
                    if (!pr.Enabled) continue;
                    string pName = pr.Name.Replace("'", "''");
                    string pHost = pr.Host.Replace("'", "''");
                    string pDrv = pr.Driver.Replace("'", "''");
                    string portName = "IP_" + pHost + "_" + pr.Port;
                    string ps;
                    if (pr.Protocol == "smb")
                    {
                        string share = pHost.StartsWith("\\\\") ? pHost : "\\\\" + pHost + "\\" + (string.IsNullOrEmpty(pr.Queue) ? "Printer" : pr.Queue);
                        ps = "Add-Printer -ConnectionName '" + share + "' -ErrorAction SilentlyContinue";
                    }
                    else
                    {
                        string wu = pr.UseWindowsUpdate ? "try { $s = New-Object -ComObject Microsoft.Update.Session; $q = $s.CreateUpdateSearcher().Search(\"IsInstalled=0 and Type='Driver'\"); $d = $q.Updates | Where-Object { $_.Title -match '" + pName.Split(' ')[0] + "|Printer|PCL' } | Select-Object -First 1; if ($d) { $c = New-Object -ComObject Microsoft.Update.UpdateColl; [void]$c.Add($d); $dl = $s.CreateUpdateDownloader(); $dl.Updates = $c; $dl.Download() | Out-Null; $ins = $s.CreateUpdateInstaller(); $ins.Updates = $c; $ins.Install() | Out-Null } } catch {}; " : "";
                        ps = wu + "if (-not (Get-PrinterPort -Name '" + portName + "' -ErrorAction SilentlyContinue)) { Add-PrinterPort -Name '" + portName + "' -PrinterHostAddress '" + pHost + "' -PortNumber " + pr.Port + " }; Add-PrinterDriver -Name '" + pDrv + "' -ErrorAction SilentlyContinue; $drv = if (Get-PrinterDriver -Name '" + pDrv + "' -ErrorAction SilentlyContinue) { '" + pDrv + "' } else { 'Microsoft IPP Class Driver' }; if (-not (Get-Printer -Name '" + pName + "' -ErrorAction SilentlyContinue)) { Add-Printer -Name '" + pName + "' -PortName '" + portName + "' -DriverName $drv }";
                    }
                    RunCmd("powershell", "-NoProfile -ExecutionPolicy Bypass -Command \"" + ps + "\"");
                    AppendLog("[+] Printer ready: " + pr.Name);
                }
            });
        }

        private async Task RollbackAsync()
        {
            if (!IsAdmin()) { MessageBox.Show(isEn ? "Run as Administrator." : "Запустіть від імені Адміністратора.", AppName, MessageBoxButtons.OK, MessageBoxIcon.Warning); return; }
            string adapter = txtAdapter.Text.Trim();
            await Task.Run(() =>
            {
                RunCmd("netsh", "interface ipv4 set address name=\"" + adapter + "\" source=dhcp");
                RunCmd("netsh", "interface ipv4 set dnsservers name=\"" + adapter + "\" source=dhcp");
                RunCmd("ipconfig", "/renew");
                RunCmd("ipconfig", "/flushdns");
                AppendLog("[+] Rollback to DHCP completed.");
            });
        }

        private int CompareSemver(string a, string b)
        {
            string[] pa = Regex.Replace(a ?? "", @"^v", "", RegexOptions.IgnoreCase).Split('-')[0].Split('.');
            string[] pb = Regex.Replace(b ?? "", @"^v", "", RegexOptions.IgnoreCase).Split('-')[0].Split('.');
            int len = Math.Max(pa.Length, Math.Max(pb.Length, 3));
            for (int i = 0; i < len; i++)
            {
                int na = 0, nb = 0;
                if (i < pa.Length) int.TryParse(pa[i], out na);
                if (i < pb.Length) int.TryParse(pb[i], out nb);
                if (na > nb) return 1;
                if (na < nb) return -1;
            }
            return 0;
        }

        private async Task CheckUpdatesAsync()
        {
            btnCheckUpdates.Enabled = false;
            lblUpdateStatus.Text = isEn ? "Checking..." : "Перевірка...";
            await Task.Run(() =>
            {
                try
                {
                    ServicePointManager.SecurityProtocol = (SecurityProtocolType)3072;
                    using (var wc = new WebClient())
                    {
                        wc.Headers.Add("User-Agent", "NetworkMaster/" + AppVersion);
                        wc.Encoding = Encoding.UTF8;
                        string json = wc.DownloadString(UpdateApi);
                        Match m = Regex.Match(json, "\"tag_name\"\\s*:\\s*\"([^\"]+)\"");
                        Match a = Regex.Match(json, "\"browser_download_url\"\\s*:\\s*\"([^\"]+\\.exe)\"");
                        if (a.Success) latestExeUrl = a.Groups[1].Value;
                        if (m.Success)
                        {
                            string latest = m.Groups[1].Value.TrimStart('v', 'V');
                            bool hasNewer = CompareSemver(latest, AppVersion) > 0;
                            latestVersion = hasNewer ? latest : "";
                            latestExeName = "NetworkMaster v" + latest + ".exe";
                            Invoke(new Action(() =>
                            {
                                btnUpdateApp.Visible = hasNewer;
                                btnUpdateApp.Text = (isEn ? "Update program" : "Оновити програму") + " (v" + latest + ")";
                                lblUpdateStatus.Text = hasNewer
                                    ? (isEn ? "New version available: v" + latest : "Доступна нова версія: v" + latest)
                                    : (isEn ? "You are running the latest version v" + AppVersion : "У вас встановлена актуальна версія v" + AppVersion);
                            }));
                        }
                    }
                }
                catch
                {
                    Invoke(new Action(() =>
                    {
                        btnUpdateApp.Visible = false;
                        lblUpdateStatus.Text = isEn ? "No published updates found right now." : "Нових оновлень зараз не знайдено.";
                    }));
                }
            });
            btnCheckUpdates.Enabled = true;
        }

        private async Task InstallUpdateAsync()
        {
            if (string.IsNullOrEmpty(latestExeUrl))
            {
                await CheckUpdatesAsync();
            }
            if (string.IsNullOrEmpty(latestExeUrl))
            {
                lblUpdateStatus.Text = isEn ? "Updated EXE file is not published yet." : "Оновлений файл " + latestExeName + " ще не опубліковано.";
                return;
            }
            if (!latestExeUrl.StartsWith("https://", StringComparison.OrdinalIgnoreCase))
            {
                lblUpdateStatus.Text = isEn ? "Invalid update download URL." : "Некоректна адреса завантаження оновлення.";
                return;
            }
            btnUpdateApp.Enabled = false;
            btnCheckUpdates.Enabled = false;
            lblUpdateStatus.Text = isEn ? "Downloading " + latestExeName + "..." : "Завантаження " + latestExeName + "...";
            string targetDir = Path.GetDirectoryName(Application.ExecutablePath);
            if (string.IsNullOrEmpty(targetDir)) targetDir = Path.GetTempPath();
            string safeFileName = Regex.Replace(latestExeName, @"[^a-zA-Z0-9._ \-]", "");
            if (!safeFileName.EndsWith(".exe", StringComparison.OrdinalIgnoreCase)) safeFileName = "NetworkMaster_update.exe";
            string destPath = Path.Combine(targetDir, safeFileName);
            string tempPath = Path.Combine(Path.GetTempPath(), "nm_update_" + Guid.NewGuid().ToString("N") + ".exe");
            bool ok = false;
            await Task.Run(() =>
            {
                try
                {
                    ServicePointManager.SecurityProtocol = (SecurityProtocolType)3072;
                    using (var wc = new WebClient())
                    {
                        wc.Headers.Add("User-Agent", "NetworkMaster/" + AppVersion);
                        wc.DownloadFile(latestExeUrl, tempPath);
                    }
                    ok = File.Exists(tempPath) && new FileInfo(tempPath).Length > 1024;
                }
                catch { }
            });
            if (ok)
            {
                try
                {
                    string batPath = Path.Combine(Path.GetTempPath(), "nm_apply_update.cmd");
                    string bat = "@echo off\r\ntimeout /t 2 /nobreak >nul\r\nmove /Y \"" + tempPath + "\" \"" + destPath + "\" >nul 2>&1\r\nif exist \"" + destPath + "\" (start \"\" \"" + destPath + "\") else (start \"\" \"" + tempPath + "\")\r\ndel \"%~f0\"\r\n";
                    File.WriteAllText(batPath, bat, Encoding.Default);
                    Process.Start(new ProcessStartInfo("cmd.exe", "/c \"" + batPath + "\"") { CreateNoWindow = true, UseShellExecute = false });
                    Application.Exit();
                    return;
                }
                catch
                {
                    lblUpdateStatus.Text = isEn ? "Update downloaded to: " + tempPath : "Оновлення завантажено до: " + tempPath;
                }
            }
            else
            {
                lblUpdateStatus.Text = isEn ? "Failed to download update. Try again later." : "Не вдалося завантажити оновлення. Спробуйте пізніше.";
            }
            btnUpdateApp.Enabled = true;
            btnCheckUpdates.Enabled = true;
        }

        private async Task ScanLanDevicesAsync()
        {
            string prefix = (txtScanPrefix.Text ?? "").Trim().TrimEnd('.');
            string[] parts = prefix.Split('.');
            if (parts.Length == 4) prefix = parts[0] + "." + parts[1] + "." + parts[2];
            string[] octets = prefix.Split('.');
            bool validPrefix = octets.Length == 3;
            if (validPrefix)
            {
                for (int oi = 0; oi < 3; oi++)
                {
                    int val;
                    if (!int.TryParse(octets[oi], out val) || val < 0 || val > 255) { validPrefix = false; break; }
                }
            }
            if (!validPrefix)
            {
                MessageBox.Show(isEn ? "Enter a valid /24 subnet prefix (e.g., 192.168.1)." : "Введіть коректний префікс підмережі (наприклад, 192.168.1).", AppName, MessageBoxButtons.OK, MessageBoxIcon.Warning);
                return;
            }
            btnScanLan.Enabled = false;
            if (btnNetMapScan != null) btnNetMapScan.Enabled = false;
            txtDevStatus.Text = isEn ? "Scanning " + prefix + ".1-254..." : "Сканування " + prefix + ".1-254...";
            gridDevices.Rows.Clear();
            lanDevices.Clear();
            string gwIp = txtGw.Text.Trim();
            List<LanDeviceRow> found = new List<LanDeviceRow>();
            object locker = new object();

            await Task.Run(() =>
            {
                Dictionary<string, string> arpMap = new Dictionary<string, string>();
                try
                {
                    string arpOut = RunCmd("arp", "-a");
                    foreach (Match m in Regex.Matches(arpOut, @"(\d{1,3}(?:\.\d{1,3}){3})\s+([0-9a-fA-F]{2}(?:-[0-9a-fA-F]{2}){5})"))
                    {
                        arpMap[m.Groups[1].Value] = m.Groups[2].Value.Replace('-', ':').ToUpper();
                    }
                }
                catch { }

                int[] probePorts = new int[] { 22, 80, 443, 445, 515, 631, 3389, 9100 };
                Parallel.For(1, 255, new ParallelOptions { MaxDegreeOfParallelism = 48 }, i =>
                {
                    string ip = prefix + "." + i;
                    bool alive = false;
                    int lat = 0;
                    try
                    {
                        using (Ping ping = new Ping())
                        {
                            PingReply rep = ping.Send(ip, 220);
                            if (rep != null && rep.Status == IPStatus.Success) { alive = true; lat = (int)rep.RoundtripTime; }
                        }
                    }
                    catch { }

                    List<int> openPorts = new List<int>();
                    foreach (int p in probePorts)
                    {
                        try
                        {
                            using (TcpClient tcp = new TcpClient())
                            {
                                IAsyncResult ar = tcp.BeginConnect(ip, p, null, null);
                                if (ar.AsyncWaitHandle.WaitOne(110) && tcp.Connected)
                                {
                                    tcp.EndConnect(ar);
                                    openPorts.Add(p);
                                    alive = true;
                                }
                            }
                        }
                        catch { }
                    }
                    if (!alive) return;

                    string host = ip;
                    try { string hn = Dns.GetHostEntry(ip).HostName; if (!string.IsNullOrEmpty(hn)) host = hn; } catch { }
                    string mac = arpMap.ContainsKey(ip) ? arpMap[ip] : "-";
                    bool hasSmb = openPorts.Contains(445);
                    bool isPrinter = openPorts.Contains(9100) || openPorts.Contains(631) || openPorts.Contains(515);
                    string dtype = "Other";
                    if (ip == gwIp) dtype = "Router";
                    else if (isPrinter) dtype = "Printer";
                    else if (hasSmb || openPorts.Contains(3389)) dtype = "PC / Server";
                    else if (openPorts.Contains(80) || openPorts.Contains(443)) dtype = "Web";
                    else if (openPorts.Contains(22)) dtype = "SSH";

                    List<string> pStr = new List<string>();
                    foreach (int op in openPorts) pStr.Add(op.ToString());
                    LanDeviceRow row = new LanDeviceRow { Ip = ip, Mac = mac, Hostname = host, Ports = string.Join(", ", pStr.ToArray()), DeviceType = dtype, LatencyMs = lat, HasSmb = hasSmb, IsPrinter = isPrinter };
                    lock (locker) found.Add(row);
                });

                found.Sort((a, b) =>
                {
                    string[] pa = a.Ip.Split('.'); string[] pb = b.Ip.Split('.');
                    for (int k = 0; k < 4; k++)
                    {
                        int ia = int.Parse(pa[k]); int ib = int.Parse(pb[k]);
                        if (ia != ib) return ia.CompareTo(ib);
                    }
                    return 0;
                });
            });

            lanDevices = found;
            foreach (var r in lanDevices)
            {
                int idx = gridDevices.Rows.Add(r.Ip, r.Hostname, r.Mac, r.DeviceType, r.Ports, r.LatencyMs);
                gridDevices.Rows[idx].Tag = r;
            }
            txtDevStatus.Text = (isEn ? "Found devices: " : "Знайдено пристроїв: ") + lanDevices.Count;
            btnScanLan.Enabled = true;
            if (btnNetMapScan != null) btnNetMapScan.Enabled = true;
            RefreshTopology();

            // Automatically enumerate SMB shares from devices with port 445 open
            lanShares.Clear();
            lstShares.Items.Clear();
            foreach (var r in lanDevices)
            {
                if (r.HasSmb) await AppendHostSharesAsync(r.Ip);
            }
        }

        private async Task ScanHostSharesAsync(string host)
        {
            string safe = Regex.Replace(host ?? "", @"[^a-zA-Z0-9._-]", "");
            if (string.IsNullOrEmpty(safe)) return;
            lanShares.Clear();
            lstShares.Items.Clear();
            gridFiles.Rows.Clear();
            txtCurrentPath.Text = "";
            txtDevStatus.Text = (isEn ? "Checking shares on " : "Пошук папок на ") + safe + "...";
            await AppendHostSharesAsync(safe);
            txtDevStatus.Text = (isEn ? "Shared folders: " : "Доступних папок: ") + lanShares.Count;
        }

        private async Task AppendHostSharesAsync(string host)
        {
            List<ShareRow> discovered = new List<ShareRow>();
            await Task.Run(() =>
            {
                try
                {
                    string output = RunCmd("net", "view \\\\" + host);
                    foreach (string rawLine in output.Split(new char[] { '\r', '\n' }, StringSplitOptions.RemoveEmptyEntries))
                    {
                        Match m = Regex.Match(rawLine, @"^(.+?)\s+Disk\s*(.*)$");
                        if (m.Success)
                        {
                            string sName = m.Groups[1].Value.Trim();
                            string sComm = m.Groups[2].Value.Trim();
                            if (!string.IsNullOrEmpty(sName))
                                discovered.Add(new ShareRow { Host = host, Name = sName, Comment = sComm });
                        }
                    }
                }
                catch { }
            });
            foreach (var sr in discovered)
            {
                bool exists = false;
                foreach (var ex in lanShares) if (ex.UncPath.Equals(sr.UncPath, StringComparison.OrdinalIgnoreCase)) { exists = true; break; }
                if (!exists)
                {
                    lanShares.Add(sr);
                    lstShares.Items.Add(sr.UncPath + (string.IsNullOrEmpty(sr.Comment) ? "" : "  (" + sr.Comment + ")"));
                }
            }
        }

        private void ListUncDirectory(string path)
        {
            gridFiles.Rows.Clear();
            currentBrowsePath = path;
            txtCurrentPath.Text = path;
            try
            {
                DirectoryInfo di = new DirectoryInfo(path);
                foreach (DirectoryInfo sub in di.GetDirectories())
                {
                    int ri = gridFiles.Rows.Add("[DIR] " + sub.Name, isEn ? "Folder" : "Папка", sub.LastWriteTime.ToString("yyyy-MM-dd HH:mm"));
                    gridFiles.Rows[ri].Tag = sub.FullName;
                }
                foreach (FileInfo fi in di.GetFiles())
                {
                    string sz = fi.Length < 1024 ? fi.Length + " B" : (fi.Length < 1048576 ? (fi.Length / 1024.0).ToString("0.0") + " KB" : (fi.Length / 1048576.0).ToString("0.0") + " MB");
                    int ri = gridFiles.Rows.Add(fi.Name, sz, fi.LastWriteTime.ToString("yyyy-MM-dd HH:mm"));
                    gridFiles.Rows[ri].Tag = fi.FullName;
                }
            }
            catch (Exception ex)
            {
                txtDevStatus.Text = (isEn ? "Access error: " : "Немає доступу: ") + ex.Message;
            }
        }

        private void BrowseShareUp()
        {
            if (string.IsNullOrEmpty(currentBrowsePath) || string.IsNullOrEmpty(currentShareRoot)) return;
            if (currentBrowsePath.TrimEnd('\\').Equals(currentShareRoot.TrimEnd('\\'), StringComparison.OrdinalIgnoreCase)) return;
            DirectoryInfo parent = Directory.GetParent(currentBrowsePath);
            if (parent != null && parent.FullName.Length >= currentShareRoot.Length) ListUncDirectory(parent.FullName);
        }

        private void OpenSelectedFileOrFolder()
        {
            if (gridFiles.SelectedRows.Count == 0) return;
            string full = gridFiles.SelectedRows[0].Tag as string;
            if (string.IsNullOrEmpty(full)) return;
            if (Directory.Exists(full)) ListUncDirectory(full);
            else if (File.Exists(full)) { try { Process.Start("explorer.exe", "/select,\"" + full + "\""); } catch { } }
        }

        private void OpenCurrentPathInExplorer()
        {
            if (string.IsNullOrEmpty(txtCurrentPath.Text)) return;
            try { Process.Start("explorer.exe", "\"" + txtCurrentPath.Text + "\""); } catch { }
        }

        private void AddSelectedDeviceAsPrinter()
        {
            if (gridDevices.SelectedRows.Count == 0) return;
            LanDeviceRow r = gridDevices.SelectedRows[0].Tag as LanDeviceRow;
            if (r == null) return;
            int port = r.Ports.Contains("631") ? 631 : (r.Ports.Contains("515") ? 515 : 9100);
            string proto = port == 631 ? "ipp" : (port == 515 ? "lpr" : "raw");
            printers.Add(new PrinterEntry { Name = r.Hostname, Host = r.Ip, Port = port, Protocol = proto, Driver = "Microsoft IPP Class Driver", UseWindowsUpdate = true, Enabled = true });
            RefreshPrintersGrid(); RefreshTopology(); RefreshScript(); RefreshPageMeta();
            MessageBox.Show((isEn ? "Added printer: " : "Додано принтер: ") + r.Hostname, AppName, MessageBoxButtons.OK, MessageBoxIcon.Information);
        }

        private void OpenSelectedDeviceWeb()
        {
            if (gridDevices.SelectedRows.Count == 0) return;
            LanDeviceRow r = gridDevices.SelectedRows[0].Tag as LanDeviceRow;
            if (r == null) return;
            string url = r.Ports.Contains("443") ? "https://" + r.Ip + "/" : "http://" + r.Ip + "/";
            try { Process.Start(url); } catch { }
        }

        private void UnlockRouterSettings()
        {
            if (string.IsNullOrWhiteSpace(txtRouterLogin.Text) || string.IsNullOrEmpty(txtRouterPass.Text))
            {
                MessageBox.Show(isEn ? "Enter both router login and password to unlock settings." : "Щоб відкрити налаштування роутера, введіть і логін, і пароль.", AppName, MessageBoxButtons.OK, MessageBoxIcon.Warning);
                return;
            }
            routerUnlocked = true;
            pnlRouterLockedBody.Enabled = true;
            btnRouterLock.Enabled = true;
            btnRouterTest.Enabled = true;
            lblRouterStatus.Text = isEn ? "Unlocked (memory only)" : "Розблоковано";
            RefreshRouterScript();
        }

        private void LockRouterSettings()
        {
            routerUnlocked = false;
            txtRouterPass.Text = "";
            txtRwWifiPass.Text = "";
            chkRwIncludePass.Checked = false;
            pnlRouterLockedBody.Enabled = false;
            btnRouterLock.Enabled = false;
            btnRouterTest.Enabled = false;
            lblRouterStatus.Text = isEn ? "Locked" : "Заблоковано";
            RefreshRouterScript();
        }

        private void OpenRouterWebAdmin()
        {
            string host = Regex.Replace(txtRouterIp.Text ?? "", @"[^a-zA-Z0-9._-]", "");
            if (string.IsNullOrEmpty(host)) return;
            string proto = cmbRouterProto.SelectedItem.ToString() == "https" ? "https" : "http";
            int port = 80;
            int.TryParse(txtRouterPort.Text, out port);
            if (port < 1 || port > 65535) port = proto == "https" ? 443 : 80;
            string url = proto + "://" + host + ":" + port + "/";
            try { Process.Start(url); } catch { }
        }

        private async Task TestRouterAuthAsync()
        {
            string host = Regex.Replace(txtRouterIp.Text ?? "", @"[^a-zA-Z0-9._-]", "");
            string proto = cmbRouterProto.SelectedItem.ToString() == "https" ? "https" : "http";
            int port = 80;
            int.TryParse(txtRouterPort.Text, out port);
            if (port < 1 || port > 65535) port = proto == "https" ? 443 : 80;
            string login = txtRouterLogin.Text.Trim();
            string pass = txtRouterPass.Text;
            string url = proto + "://" + host + ":" + port + "/";
            lblRouterStatus.Text = isEn ? "Checking..." : "Перевірка...";
            await Task.Run(() =>
            {
                try
                {
                    HttpWebRequest req = (HttpWebRequest)WebRequest.Create(url);
                    req.Timeout = 4000;
                    string tok = Convert.ToBase64String(Encoding.ASCII.GetBytes(login + ":" + pass));
                    req.Headers["Authorization"] = "Basic " + tok;
                    using (HttpWebResponse resp = (HttpWebResponse)req.GetResponse())
                    {
                        Invoke(new Action(() => { lblRouterStatus.Text = "HTTP " + (int)resp.StatusCode + " OK"; }));
                    }
                }
                catch (WebException wex)
                {
                    HttpWebResponse hr = wex.Response as HttpWebResponse;
                    string msg = hr != null ? "HTTP " + (int)hr.StatusCode : (isEn ? "Unreachable" : "Немає зв'язку");
                    Invoke(new Action(() => { lblRouterStatus.Text = msg; }));
                }
                catch
                {
                    Invoke(new Action(() => { lblRouterStatus.Text = isEn ? "Check failed" : "Помилка перевірки"; }));
                }
            });
        }

        private string BuildRouterScriptText(bool includeSecret)
        {
            string vendor = cmbRouterVendor.SelectedItem == null ? "openwrt" : cmbRouterVendor.SelectedItem.ToString();
            string gw = Regex.Replace(txtRouterIp.Text ?? "", @"[^a-zA-Z0-9._-]", "");
            if (string.IsNullOrEmpty(gw)) gw = "192.168.1.1";
            string user = Regex.Replace(txtRouterLogin.Text ?? "", @"[^a-zA-Z0-9._-]", "");
            if (string.IsNullOrEmpty(user)) user = "admin";
            string authPass = includeSecret ? txtRouterPass.Text : "********";
            string wifiPass = includeSecret ? txtRwWifiPass.Text : "********";

            StringBuilder sb = new StringBuilder();
            if (vendor == "mikrotik")
            {
                sb.AppendLine("# " + AppName + " v" + AppVersion + " — MikroTik RouterOS");
                sb.AppendLine("# ssh " + user + "@" + gw + "  (password: " + authPass + ")");
                sb.AppendLine("/ip address set [find interface=bridge] address=" + txtRwLanIp.Text.Trim() + "/24");
                sb.AppendLine("/ip pool set [find name=default-dhcp] ranges=" + txtRwDhcpStart.Text.Trim() + "-" + txtRwDhcpEnd.Text.Trim());
                sb.AppendLine("/ip dhcp-server set [find name=defconf] disabled=" + (chkRwDhcp.Checked ? "no" : "yes"));
                sb.AppendLine("/ip dns set servers=" + txtRwDns1.Text.Trim() + (string.IsNullOrWhiteSpace(txtRwDns2.Text) ? "" : "," + txtRwDns2.Text.Trim()) + " allow-remote-requests=yes");
                sb.AppendLine("/interface wireless set [find default-name=wlan1] ssid=\"" + txtRwSsid24.Text.Replace("\"", "\\\"") + "\" hide-ssid=" + (chkRwHideSsid.Checked ? "yes" : "no"));
                sb.AppendLine("/ip upnp set enabled=" + (chkRwUpnp.Checked ? "yes" : "no"));
                sb.AppendLine("/ip service set www disabled=" + (chkRwRemote.Checked ? "no" : "yes"));
                return sb.ToString();
            }
            sb.AppendLine("#!/usr/bin/env bash");
            sb.AppendLine("# " + AppName + " v" + AppVersion + " — Router Config (" + vendor.ToUpper() + ")");
            sb.AppendLine("# ssh " + user + "@" + gw + "  (password: " + authPass + ")");
            sb.AppendLine("uci set network.lan.ipaddr='" + txtRwLanIp.Text.Trim().Replace("'", "") + "'");
            sb.AppendLine("uci set network.lan.netmask='" + txtRwLanMask.Text.Trim().Replace("'", "") + "'");
            sb.AppendLine("uci set dhcp.lan.ignore='" + (chkRwDhcp.Checked ? "0" : "1") + "'");
            sb.AppendLine("uci set network.lan.dns='" + txtRwDns1.Text.Trim() + " " + txtRwDns2.Text.Trim() + "'");
            sb.AppendLine("uci set wireless.default_radio0.ssid='" + txtRwSsid24.Text.Replace("'", "") + "'");
            sb.AppendLine("uci set wireless.default_radio0.key='" + wifiPass.Replace("'", "") + "'");
            sb.AppendLine("uci set wireless.default_radio0.hidden='" + (chkRwHideSsid.Checked ? "1" : "0") + "'");
            sb.AppendLine("uci set upnpd.config.enabled='" + (chkRwUpnp.Checked ? "1" : "0") + "'");
            sb.AppendLine("uci commit && /etc/init.d/network reload && wifi reload");
            return sb.ToString();
        }

        private void RefreshRouterScript()
        {
            if (txtRouterScript == null) return;
            txtRouterScript.Text = BuildRouterScriptText(false);
        }

        private void SaveRouterScript()
        {
            if (!routerUnlocked) return;
            string ext = cmbRouterVendor.SelectedItem.ToString() == "mikrotik" ? "rsc" : "sh";
            using (SaveFileDialog sfd = new SaveFileDialog { FileName = "router_config." + ext, Filter = "Script (*." + ext + ")|*." + ext + "|All (*.*)|*.*" })
            {
                if (sfd.ShowDialog(this) == DialogResult.OK)
                {
                    File.WriteAllText(sfd.FileName, BuildRouterScriptText(chkRwIncludePass.Checked), new UTF8Encoding(false));
                }
            }
        }

        private void LoadAppLogo()
        {
            try
            {
                if (!string.IsNullOrEmpty(LogoBase64))
                {
                    byte[] bytes = Convert.FromBase64String(LogoBase64);
                    using (MemoryStream ms = new MemoryStream(bytes))
                    {
                        using (Image tmp = Image.FromStream(ms))
                        {
                            appLogoImage = new Bitmap(tmp);
                        }
                    }
                }
            }
            catch { }

            try
            {
                if (!string.IsNullOrEmpty(IconIcoBase64))
                {
                    byte[] icoBytes = Convert.FromBase64String(IconIcoBase64);
                    using (MemoryStream msBig = new MemoryStream(icoBytes))
                    {
                        appIconBig = new Icon(msBig, new Size(48, 48));
                    }
                    using (MemoryStream msSmall = new MemoryStream(icoBytes))
                    {
                        appIconSmall = new Icon(msSmall, new Size(16, 16));
                    }
                    using (MemoryStream msMain = new MemoryStream(icoBytes))
                    {
                        this.Icon = new Icon(msMain);
                    }
                    return;
                }
            }
            catch { }

            try
            {
                Icon exeIcon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
                if (exeIcon != null)
                {
                    this.Icon = exeIcon;
                    appIconBig = exeIcon;
                    appIconSmall = exeIcon;
                }
            }
            catch { }
        }

        private void ApplyWindowIcons()
        {
            try
            {
                if (!IsHandleCreated) return;
                if (appIconBig != null) SendMessage(this.Handle, WM_SETICON, new IntPtr(ICON_BIG), appIconBig.Handle);
                if (appIconSmall != null) SendMessage(this.Handle, WM_SETICON, new IntPtr(ICON_SMALL), appIconSmall.Handle);
            }
            catch { }
        }
    }

    static class Program
    {
        [DllImport("shell32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        private static extern int SetCurrentProcessExplicitAppUserModelID(string appID);

        [STAThread]
        static void Main()
        {
            try { SetCurrentProcessExplicitAppUserModelID("ArtemLeonidovych.NetworkMaster"); } catch { }
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            Application.Run(new MainForm());
        }
    }
}
