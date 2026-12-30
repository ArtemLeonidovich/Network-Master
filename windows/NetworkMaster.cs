// Advanced Network Master v1.1.21 — Portable Windows Desktop Application
// Developed by Artem Leonidovych

using System;
using Microsoft.Win32;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.IO;
using System.Net;
using System.Net.NetworkInformation;
using System.Net.Sockets;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Security.Principal;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;

[assembly: AssemblyTitle("Advanced Network Master")]
[assembly: AssemblyDescription("Portable network and printer configuration utility")]
[assembly: AssemblyCompany("Artem Leonidovych")]
[assembly: AssemblyProduct("Advanced Network Master")]
[assembly: AssemblyCopyright("Developed by Artem Leonidovych")]
[assembly: AssemblyVersion("1.1.21.0")]
[assembly: AssemblyFileVersion("1.1.21.0")]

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
        public string Adapter = "";
        public string Workgroup = "";
        public bool Dhcp = true;
        public string Ip = "";
        public string Mask = "";
        public string Gateway = "";
        public string Dns1 = "";
        public string Dns2 = "";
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
        public bool IsPhone = false;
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

    public class ToggleSwitch : CheckBox
    {
        public bool DarkMode = true;
        private bool isHovered = false;

        public ToggleSwitch()
        {
            SetStyle(ControlStyles.UserPaint | ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer | ControlStyles.ResizeRedraw | ControlStyles.SupportsTransparentBackColor, true);
            Cursor = Cursors.Hand;
            MinimumSize = new Size(44, 24);
            Padding = new Padding(0);
        }

        protected override void OnMouseEnter(EventArgs e)
        {
            base.OnMouseEnter(e);
            isHovered = true;
            Invalidate();
        }

        protected override void OnMouseLeave(EventArgs e)
        {
            base.OnMouseLeave(e);
            isHovered = false;
            Invalidate();
        }

        protected override void OnCheckedChanged(EventArgs e)
        {
            base.OnCheckedChanged(e);
            Invalidate();
        }

        public override Size GetPreferredSize(Size proposedSize)
        {
            Size textSize = string.IsNullOrEmpty(Text) ? Size.Empty : TextRenderer.MeasureText(Text, Font);
            int w = 46 + (textSize.Width > 0 ? textSize.Width + 6 : 0);
            int h = Math.Max(24, textSize.Height + 6);
            return new Size(w, h);
        }

        protected override void OnPaint(PaintEventArgs e)
        {
            Graphics g = e.Graphics;
            g.SmoothingMode = SmoothingMode.AntiAlias;
            Color bg = Parent != null && Parent.BackColor != Color.Transparent
                ? Parent.BackColor
                : (Parent is CardPanel ? ((CardPanel)Parent).FillColor : (DarkMode ? Color.FromArgb(35, 58, 78) : Color.White));
            if (Parent is CardPanel) bg = ((CardPanel)Parent).FillColor;
            using (SolidBrush brBg = new SolidBrush(bg))
            {
                g.FillRectangle(brBg, ClientRectangle);
            }

            int trackW = 36;
            int trackH = 19;
            int trackX = 1;
            int trackY = Math.Max(1, (Height - trackH) / 2);
            Rectangle trackRect = new Rectangle(trackX, trackY, trackW, trackH);

            Color onTrack = Enabled
                ? (isHovered ? Color.FromArgb(50, 178, 255) : Color.FromArgb(26, 159, 255))
                : Color.FromArgb(62, 114, 154);
            Color offTrack = DarkMode
                ? (isHovered ? Color.FromArgb(48, 78, 104) : Color.FromArgb(36, 56, 75))
                : (isHovered ? Color.FromArgb(182, 198, 214) : Color.FromArgb(203, 214, 226));
            Color offBorder = DarkMode ? Color.FromArgb(64, 98, 128) : Color.FromArgb(172, 188, 204);

            using (GraphicsPath path = CardPanel.RoundedRect(trackRect, trackH / 2))
            {
                using (SolidBrush trBr = new SolidBrush(Checked ? onTrack : offTrack))
                {
                    g.FillPath(trBr, path);
                }
                using (Pen trPen = new Pen(Checked ? onTrack : offBorder, 1f))
                {
                    g.DrawPath(trPen, path);
                }
            }

            int knobD = 13;
            int knobX = Checked ? (trackX + trackW - knobD - 3) : (trackX + 3);
            int knobY = trackY + (trackH - knobD) / 2;
            using (SolidBrush kbBr = new SolidBrush(Enabled ? Color.White : Color.FromArgb(215, 222, 228)))
            {
                g.FillEllipse(kbBr, knobX, knobY, knobD, knobD);
            }

            if (!string.IsNullOrEmpty(Text))
            {
                Rectangle txtRect = new Rectangle(trackX + trackW + 8, 0, Math.Max(10, Width - (trackX + trackW + 8)), Height);
                Color txtCol = Enabled ? ForeColor : (DarkMode ? Color.FromArgb(115, 130, 144) : Color.FromArgb(148, 160, 172));
                TextRenderer.DrawText(g, Text, Font, txtRect, txtCol, TextFormatFlags.Left | TextFormatFlags.VerticalCenter | TextFormatFlags.EndEllipsis | TextFormatFlags.NoPrefix);
            }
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
        public Dictionary<string, int> PingLatency = new Dictionary<string, int>(StringComparer.OrdinalIgnoreCase);
        public HashSet<string> PingFailed = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        public string WorkstationDistance = "";
        public float Zoom = 1.0f;
        public int LogicalWidth = 840;
        public string SelectedKey = "";
        public string SortMode = "default";
        public bool SpaceHeld = false;
        public bool HideLocalIdentity = false;
        public bool VpnRouteEnabled = false;
        public Dictionary<string, string> CustomNames = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        public HashSet<string> FavoriteKeys = new HashSet<string>(StringComparer.OrdinalIgnoreCase);

        public event Action<string> CopyIpRequested;
        public event Action<string> BrowseSharesRequested;
        public event Action<string, string, int> AddPrinterRequested;
        public event Action<string> OpenWebRequested;
        public event Action<string> PingRequested;
        public event Action<float> ZoomChanged;
        public event Action<string, string> RenameRequested;
        public event Action<string> ToggleFavoriteRequested;

        public string ResolveName(string key, string fallback)
        {
            string val;
            if (!string.IsNullOrEmpty(key) && CustomNames != null && CustomNames.TryGetValue(key, out val) && !string.IsNullOrWhiteSpace(val))
                return val.Trim();
            return fallback;
        }

        public bool IsFavorite(string key)
        {
            return !string.IsNullOrEmpty(key) && FavoriteKeys != null && FavoriteKeys.Contains(key);
        }

        public static bool IsPhoneHost(string hostname, IList<int> ports)
        {
            if (ports != null && (ports.Contains(62078) || ports.Contains(5555))) return true;
            if (string.IsNullOrEmpty(hostname)) return false;
            return Regex.IsMatch(hostname, @"(?i)\b(iphone|ipad|android|galaxy|samsung|xiaomi|redmi|poco|huawei|honor|pixel|oneplus|oppo|vivo|realme|nokia|motorola|moto|smartphone|phone|mobile|sm-[a-z]\d)");
        }

        public static int GetTypeSortOrder(string kind, string mode)
        {
            if (mode == "type_printer")
            {
                if (kind == "printer") return 0;
                if (kind == "workstation" || kind == "pc") return 1;
                if (kind == "phone") return 2;
                return 3;
            }
            if (mode == "type_phone")
            {
                if (kind == "phone") return 0;
                if (kind == "workstation" || kind == "pc") return 1;
                if (kind == "printer") return 2;
                return 3;
            }
            if (kind == "workstation" || kind == "pc") return 0;
            if (kind == "printer") return 1;
            if (kind == "phone") return 2;
            return 3;
        }

        public static string EstimateDistance(int rttMs, bool isRouter, bool isEn)
        {
            if (isRouter) return isEn ? "0 m (base)" : "0 м (база)";
            if (rttMs < 0) return isEn ? "≈ — m" : "≈ — м";
            if (rttMs <= 1) return isEn ? "≈ 1–5 m" : "≈ 1–5 м";
            if (rttMs <= 3) return isEn ? "≈ 5–12 m" : "≈ 5–12 м";
            if (rttMs <= 8) return isEn ? "≈ 12–22 m" : "≈ 12–22 м";
            if (rttMs <= 15) return isEn ? "≈ 22–35 m" : "≈ 22–35 м";
            if (rttMs <= 30) return isEn ? "≈ 35–55 m" : "≈ 35–55 м";
            return isEn ? "≈ 55+ m" : "≈ 55+ м";
        }

        private class MapItem
        {
            public string Key = "";
            public string Name = "";
            public string DefaultName = "";
            public string Ip = "";
            public string DisplayAddress = "";
            public string Subtitle = "";
            public string Kind = "device";
            public bool OutOfSubnet = false;
            public string WebUrl = "";
            public int PrinterPort = 9100;
            public bool HasSmb = false;
            public bool CanAddPrinter = false;
            public bool IsFavorite = false;
            public int LatencyMs = -1;
            public bool PingFail = false;
            public string DistanceText = "";
        }

        private class NodeHit
        {
            public Rectangle Bounds;
            public Rectangle StarBounds;
            public MapItem Item;
        }

        private List<NodeHit> nodeHits = new List<NodeHit>();
        private ContextMenuStrip ctxMenu;
        private ToolTip mapTip;
        private string lastTipText = "";
        private bool isPanning = false;
        private Point panStartScreen = Point.Empty;
        private Point panStartScroll = Point.Empty;
        private Font cachedTitleFont = new Font("Segoe UI", 8.8f, FontStyle.Bold);
        private Font cachedSubFont = new Font("Consolas", 7.8f);
        private Font cachedBadgeFont = new Font("Consolas", 7.1f, FontStyle.Bold);
        private Font cachedStarFont = new Font("Segoe UI Symbol", 11.2f, FontStyle.Regular);
        private StringFormat cachedCenterFmt = new StringFormat { Alignment = StringAlignment.Center, LineAlignment = StringAlignment.Center };

        public TopologyCanvas()
        {
            DoubleBuffered = true;
            ResizeRedraw = true;
            Cursor = Cursors.Default;
            ctxMenu = new ContextMenuStrip();
            mapTip = new ToolTip();
            this.MouseDown += OnCanvasMouseDown;
            this.MouseUp += OnCanvasMouseUp;
            this.MouseMove += OnCanvasMouseMove;
            this.MouseWheel += OnCanvasMouseWheel;
            this.MouseDoubleClick += OnCanvasMouseDoubleClick;
        }

        private void OnCanvasMouseDoubleClick(object sender, MouseEventArgs e)
        {
            if (e.Button != MouseButtons.Left || SpaceHeld) return;
            NodeHit hit = FindHit(e.Location);
            if (hit == null) return;
            float z = Zoom > 0.1f ? Zoom : 1.0f;
            Point logicalPt = new Point((int)Math.Round(e.X / z), (int)Math.Round(e.Y / z));
            if (hit.StarBounds.Contains(logicalPt)) return;
            if (RenameRequested != null) RenameRequested(hit.Item.Key, hit.Item.DefaultName);
        }

        private void OnCanvasMouseDown(object sender, MouseEventArgs e)
        {
            if (e.Button == MouseButtons.Left && SpaceHeld)
            {
                Panel sc = this.Parent as Panel;
                if (sc != null)
                {
                    isPanning = true;
                    panStartScreen = Cursor.Position;
                    panStartScroll = new Point(-sc.AutoScrollPosition.X, -sc.AutoScrollPosition.Y);
                    Cursor = Cursors.SizeAll;
                }
            }
        }

        private void OnCanvasMouseWheel(object sender, MouseEventArgs e)
        {
            if ((Control.ModifierKeys & Keys.Control) == Keys.Control)
            {
                float next = Zoom + (e.Delta > 0 ? 0.1f : -0.1f);
                if (next < 0.5f) next = 0.5f;
                if (next > 2.0f) next = 2.0f;
                next = (float)Math.Round(next, 2);
                if (Math.Abs(next - Zoom) > 0.001f)
                {
                    Zoom = next;
                    if (ZoomChanged != null) ZoomChanged(Zoom);
                }
            }
        }

        protected override void Dispose(bool disposing)
        {
            if (disposing)
            {
                if (cachedTitleFont != null) { cachedTitleFont.Dispose(); cachedTitleFont = null; }
                if (cachedSubFont != null) { cachedSubFont.Dispose(); cachedSubFont = null; }
                if (cachedBadgeFont != null) { cachedBadgeFont.Dispose(); cachedBadgeFont = null; }
                if (cachedStarFont != null) { cachedStarFont.Dispose(); cachedStarFont = null; }
                if (cachedCenterFmt != null) { cachedCenterFmt.Dispose(); cachedCenterFmt = null; }
                if (ctxMenu != null) { ctxMenu.Dispose(); ctxMenu = null; }
                if (mapTip != null) { mapTip.Dispose(); mapTip = null; }
            }
            base.Dispose(disposing);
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
            int wsLat = -1;
            bool wsFail = false;
            if (!string.IsNullOrEmpty(myIp))
            {
                int tmpWs;
                if (PingLatency != null && PingLatency.TryGetValue(myIp, out tmpWs)) wsLat = tmpWs;
                else if (PingFailed != null && PingFailed.Contains(myIp)) wsFail = true;
            }
            string wsDist = !string.IsNullOrEmpty(WorkstationDistance) ? WorkstationDistance : EstimateDistance(wsLat, false, IsEn);
            string wsDef = IsEn ? "Workstation" : "Робоча станція";
            string wsTitle = HideLocalIdentity
                ? (IsEn ? "Hidden device" : "Прихований пристрій")
                : ResolveName("workstation", wsDef);
            string wsDispAddr = HideLocalIdentity
                ? "•••.•••.•••.•••"
                : (Dhcp ? (string.IsNullOrEmpty(myIp) ? "DHCP" : myIp) : myIp);
            string wsSubTxt = HideLocalIdentity
                ? (IsEn ? "IP & name hidden" : "IP та ім'я приховано")
                : (Adapter + (string.IsNullOrEmpty(Workgroup) ? "" : " · " + Workgroup));
            MapItem ws = new MapItem
            {
                Key = "workstation",
                DefaultName = wsDef,
                Name = wsTitle,
                IsFavorite = IsFavorite("workstation"),
                Ip = HideLocalIdentity ? "" : myIp,
                DisplayAddress = wsDispAddr,
                Subtitle = wsSubTxt,
                Kind = "workstation",
                HasSmb = !HideLocalIdentity,
                LatencyMs = wsLat,
                PingFail = wsFail,
                DistanceText = wsDist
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
                int pLat = -1;
                bool pFail = false;
                int tmpP;
                if (PingLatency != null && PingLatency.TryGetValue(safeHost, out tmpP)) pLat = tmpP;
                else if (PingFailed != null && PingFailed.Contains(safeHost)) pFail = true;
                string prKey = "printer-" + safeHost.ToLowerInvariant();
                string prDef = string.IsNullOrEmpty(p.Name) ? host : p.Name;
                items.Add(new MapItem
                {
                    Key = prKey,
                    DefaultName = prDef,
                    Name = ResolveName(prKey, prDef),
                    IsFavorite = IsFavorite(prKey),
                    Ip = safeHost,
                    DisplayAddress = host + ":" + p.Port,
                    Subtitle = p.Protocol.ToUpper() + (outSub ? (IsEn ? " · Out of subnet" : " · Поза підмережею") : ""),
                    Kind = "printer",
                    OutOfSubnet = outSub,
                    WebUrl = string.IsNullOrEmpty(safeHost) ? "" : ("http://" + safeHost + "/"),
                    PrinterPort = p.Port,
                    HasSmb = false,
                    CanAddPrinter = false,
                    LatencyMs = pLat,
                    PingFail = pFail,
                    DistanceText = EstimateDistance(pLat, false, IsEn)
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
                bool isPh = !d.IsPrinter && (d.IsPhone || string.Equals(d.DeviceType, "Phone", StringComparison.OrdinalIgnoreCase) || IsPhoneHost(d.Hostname, null));
                bool isPc = !d.IsPrinter && !isPh && (d.HasSmb || d.Ports.Contains("3389") || (d.DeviceType != null && d.DeviceType.IndexOf("PC", StringComparison.OrdinalIgnoreCase) >= 0));
                string sub = d.DeviceType;
                string kind = "device";
                if (d.IsPrinter) { kind = "printer"; sub = "Printer · " + (pPort == 631 ? "IPP" : (pPort == 515 ? "LPR" : "RAW")); }
                else if (isPh) { kind = "phone"; sub = "Phone"; }
                else if (isPc) { kind = "pc"; sub = d.HasSmb ? (IsEn ? "PC · SMB" : "ПК · SMB") : (IsEn ? "PC / Server" : "ПК / Сервер"); }
                string web = "";
                if (d.Ports.Contains("443")) web = "https://" + safeIp + "/";
                else if (d.Ports.Contains("80")) web = "http://" + safeIp + "/";

                int dLat = d.LatencyMs > 0 ? d.LatencyMs : -1;
                bool dFail = false;
                int tmpD;
                if (PingLatency != null && PingLatency.TryGetValue(safeIp, out tmpD)) dLat = tmpD;
                else if (PingFailed != null && PingFailed.Contains(safeIp)) { dLat = -1; dFail = true; }

                string lanKey = "lan-" + safeIp.ToLowerInvariant();
                string lanDef = (!string.IsNullOrEmpty(d.Hostname) && d.Hostname != ip) ? d.Hostname : ip;
                items.Add(new MapItem
                {
                    Key = lanKey,
                    DefaultName = lanDef,
                    Name = ResolveName(lanKey, lanDef),
                    IsFavorite = IsFavorite(lanKey),
                    Ip = safeIp,
                    DisplayAddress = d.IsPrinter ? (ip + ":" + pPort) : ip,
                    Subtitle = sub,
                    Kind = kind,
                    OutOfSubnet = outSub,
                    WebUrl = web,
                    PrinterPort = pPort,
                    HasSmb = d.HasSmb,
                    CanAddPrinter = d.IsPrinter,
                    LatencyMs = dLat,
                    PingFail = dFail,
                    DistanceText = EstimateDistance(dLat, false, IsEn)
                });
            }

            if (SortMode == "favorites")
            {
                items.Sort((a, b) => (b.IsFavorite ? 1 : 0).CompareTo(a.IsFavorite ? 1 : 0));
            }
            else if (SortMode == "distance_asc")
            {
                items.Sort((a, b) =>
                {
                    int la = a.LatencyMs >= 0 ? a.LatencyMs : int.MaxValue;
                    int lb = b.LatencyMs >= 0 ? b.LatencyMs : int.MaxValue;
                    return la.CompareTo(lb);
                });
            }
            else if (SortMode == "distance_desc")
            {
                items.Sort((a, b) =>
                {
                    int la = a.LatencyMs >= 0 ? a.LatencyMs : -1;
                    int lb = b.LatencyMs >= 0 ? b.LatencyMs : -1;
                    return lb.CompareTo(la);
                });
            }
            else if (!string.IsNullOrEmpty(SortMode) && SortMode.StartsWith("type_"))
            {
                items.Sort((a, b) => GetTypeSortOrder(a.Kind, SortMode).CompareTo(GetTypeSortOrder(b.Kind, SortMode)));
            }

            return items;
        }

        public int CalculateRequiredHeight()
        {
            List<MapItem> items = BuildEndpointItems();
            int rows = (items.Count + 3) / 4;
            if (rows < 1) rows = 1;
            return 198 + rows * 114 + 18;
        }

        private void OnCanvasMouseMove(object sender, MouseEventArgs e)
        {
            if (isPanning)
            {
                Panel sc = this.Parent as Panel;
                if (sc != null)
                {
                    Point cur = Cursor.Position;
                    int nx = panStartScroll.X - (cur.X - panStartScreen.X);
                    int ny = panStartScroll.Y - (cur.Y - panStartScreen.Y);
                    if (nx < 0) nx = 0;
                    if (ny < 0) ny = 0;
                    sc.AutoScrollPosition = new Point(nx, ny);
                }
                return;
            }
            NodeHit hit = FindHit(e.Location);
            float z = Zoom > 0.1f ? Zoom : 1.0f;
            Point logicalPt = new Point((int)Math.Round(e.X / z), (int)Math.Round(e.Y / z));
            bool onStar = hit != null && hit.StarBounds.Contains(logicalPt);
            Cursor = SpaceHeld ? Cursors.SizeAll : (hit != null ? Cursors.Hand : Cursors.Default);
            string extraInfo = "";
            if (hit != null)
            {
                if (!string.IsNullOrEmpty(hit.Item.DistanceText)) extraInfo += " · " + hit.Item.DistanceText;
                if (hit.Item.LatencyMs >= 0) extraInfo += " (" + hit.Item.LatencyMs + " ms)";
                else if (hit.Item.PingFail) extraInfo += (IsEn ? " (timeout)" : " (таймаут)");
            }
            string nextTip = "";
            if (onStar)
            {
                nextTip = hit.Item.IsFavorite
                    ? (IsEn ? "Remove from favorites" : "Прибрати з вибраних")
                    : (IsEn ? "Add to favorites" : "Додати у вибрані");
            }
            else if (hit != null)
            {
                nextTip = hit.Item.Name + " (" + hit.Item.DisplayAddress + ")" + extraInfo + " — " + (IsEn ? "Double-click to rename · Right-click for menu" : "Подвійний клік — перейменувати · Правий клік — меню");
            }
            if (nextTip != lastTipText)
            {
                lastTipText = nextTip;
                mapTip.SetToolTip(this, nextTip);
            }
        }

        private void OnCanvasMouseUp(object sender, MouseEventArgs e)
        {
            if (isPanning)
            {
                isPanning = false;
                Cursor = SpaceHeld ? Cursors.SizeAll : Cursors.Default;
                return;
            }
            if (SpaceHeld) return;
            NodeHit hit = FindHit(e.Location);
            if (hit == null) return;
            float z = Zoom > 0.1f ? Zoom : 1.0f;
            Point logicalPt = new Point((int)Math.Round(e.X / z), (int)Math.Round(e.Y / z));
            if (e.Button == MouseButtons.Left && hit.StarBounds.Contains(logicalPt))
            {
                if (ToggleFavoriteRequested != null) ToggleFavoriteRequested(hit.Item.Key);
                return;
            }
            SelectedKey = hit.Item.Key;
            Invalidate();
            if (e.Button == MouseButtons.Right)
            {
                ShowNodeMenu(hit.Item, e.Location);
            }
        }

        private NodeHit FindHit(Point pt)
        {
            float z = Zoom > 0.1f ? Zoom : 1.0f;
            Point logicalPt = new Point((int)Math.Round(pt.X / z), (int)Math.Round(pt.Y / z));
            for (int i = nodeHits.Count - 1; i >= 0; i--)
            {
                if (nodeHits[i].Bounds.Contains(logicalPt)) return nodeHits[i];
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
            ToolStripMenuItem hdr = new ToolStripMenuItem((item.IsFavorite ? "★ " : "") + item.Name + "  —  " + ipText);
            hdr.Enabled = false;
            hdr.Font = new Font("Segoe UI", 8.8f, FontStyle.Bold);
            hdr.ForeColor = accentFg;
            ctxMenu.Items.Add(hdr);
            ctxMenu.Items.Add(new ToolStripSeparator());

            string favKey = item.Key;
            ToolStripMenuItem miFav = new ToolStripMenuItem(item.IsFavorite
                ? (IsEn ? "☆ Remove from favorites" : "☆ Прибрати з вибраних")
                : (IsEn ? "★ Add to favorites" : "★ Додати у вибрані"));
            miFav.ForeColor = Color.FromArgb(245, 158, 11);
            miFav.Click += (s, e) => { if (ToggleFavoriteRequested != null) ToggleFavoriteRequested(favKey); };
            ctxMenu.Items.Add(miFav);

            string renKey = item.Key;
            string renDef = item.DefaultName;
            ToolStripMenuItem miRen = new ToolStripMenuItem(IsEn ? "✎ Rename device..." : "✎ Перейменувати пристрій...");
            miRen.ForeColor = menuFg;
            miRen.Click += (s, e) => { if (RenameRequested != null) RenameRequested(renKey, renDef); };
            ctxMenu.Items.Add(miRen);

            if (!string.IsNullOrEmpty(item.Ip))
            {
                string copyVal = item.Ip;
                ToolStripMenuItem miCopy = new ToolStripMenuItem(IsEn ? "Copy IP: " + copyVal : "Копіювати IP: " + copyVal);
                miCopy.ForeColor = menuFg;
                miCopy.Click += (s, e) => { if (CopyIpRequested != null) CopyIpRequested(copyVal); };
                ctxMenu.Items.Add(miCopy);

                ToolStripMenuItem miPing = new ToolStripMenuItem(IsEn ? "Ping device (" + copyVal + ")" : "Пінг пристрою (" + copyVal + ")");
                miPing.ForeColor = accentFg;
                miPing.Click += (s, e) => { if (PingRequested != null) PingRequested(copyVal); };
                ctxMenu.Items.Add(miPing);
            }

            if ((item.Kind == "workstation" || item.Kind == "pc" || item.HasSmb) && !string.IsNullOrEmpty(item.Ip) && item.Ip != "DHCP")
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
            float z = Zoom > 0.1f ? Zoom : 1.0f;
            g.ScaleTransform(z, z);
            int w = Math.Max(640, LogicalWidth);
            int cx = w / 2;

            List<MapItem> items = BuildEndpointItems();

            // Top Legend bar: PC, Printer, Phone with device names
            List<string> pcNames = new List<string>();
            List<string> prnNames = new List<string>();
            List<string> phNames = new List<string>();
            foreach (var li in items)
            {
                string disp = (li.IsFavorite ? "★ " : "") + li.Name;
                if (li.Kind == "workstation" || li.Kind == "pc") pcNames.Add(disp);
                else if (li.Kind == "printer") prnNames.Add(disp);
                else if (li.Kind == "phone") phNames.Add(disp);
            }
            string pcSummary = "PC (" + pcNames.Count + "): " + (pcNames.Count > 0 ? string.Join(", ", pcNames.ToArray()) : "—");
            string prnSummary = "Printer (" + prnNames.Count + "): " + (prnNames.Count > 0 ? string.Join(", ", prnNames.ToArray()) : "—");
            string phSummary = "Phone (" + phNames.Count + "): " + (phNames.Count > 0 ? string.Join(", ", phNames.ToArray()) : "—");
            Color phoneCol = Color.FromArgb(167, 139, 250);
            Color selCol = Color.FromArgb(251, 191, 36);
            int topOff = 36;
            using (SolidBrush legBg = new SolidBrush(DarkMode ? Color.FromArgb(20, 30, 43) : Color.FromArgb(236, 241, 246)))
            using (Pen legPen = new Pen(cardBorder, 1f))
            using (SolidBrush bt = new SolidBrush(textMuted))
            using (SolidBrush bPc = new SolidBrush(green))
            using (SolidBrush bPr = new SolidBrush(dotBlue))
            using (SolidBrush bPh = new SolidBrush(phoneCol))
            {
                Rectangle legRect = new Rectangle(12, 6, w - 24, 24);
                g.FillRectangle(legBg, legRect);
                g.DrawRectangle(legPen, legRect);
                string combined = pcSummary + "   |   " + prnSummary + "   |   " + phSummary;
                if (combined.Length > 125) combined = combined.Substring(0, 124) + "…";
                g.FillEllipse(bPc, 20, 14, 7, 7);
                g.FillEllipse(bPr, 30, 14, 7, 7);
                g.FillEllipse(bPh, 40, 14, 7, 7);
                g.DrawString(combined, cachedBadgeFont, bt, new RectangleF(53, 8, w - 72, 20));
            }

            using (Pen busPen = new Pen(lineCol, 2f))
            {
                // Router / Gateway box at top
                string gwRaw = (Gateway ?? "").Trim();
                string gwDisp = Dhcp ? (string.IsNullOrEmpty(gwRaw) ? "DHCP" : gwRaw) : (string.IsNullOrEmpty(gwRaw) ? (IsEn ? "No gateway" : "Без шлюзу") : gwRaw);
                string gwSafe = Regex.Replace(gwRaw, @"[^a-zA-Z0-9._-]", "");
                int gwLat = -1;
                bool gwFail = false;
                if (!string.IsNullOrEmpty(gwSafe))
                {
                    int tmpGw;
                    if (PingLatency != null && PingLatency.TryGetValue(gwSafe, out tmpGw)) gwLat = tmpGw;
                    else if (PingFailed != null && PingFailed.Contains(gwSafe)) gwFail = true;
                }
                string routerDef = IsEn ? "Router / Gateway" : "Роутер / Шлюз";
                string routerTitle = ResolveName("router", routerDef);
                bool routerFav = IsFavorite("router");
                string gwLine = gwDisp + "\n" + EstimateDistance(0, true, IsEn) + (gwLat >= 0 ? (" · " + gwLat + " ms") : (gwFail ? (IsEn ? " · timeout" : " · таймаут") : ""));
                Color gwBorder = gwLat >= 0 ? Color.FromArgb(34, 197, 94) : (gwFail ? Color.FromArgb(239, 68, 68) : accent);
                Rectangle routerRect = new Rectangle(cx - 122, 12 + topOff, 244, 62);
                Rectangle routerStar = new Rectangle(routerRect.Right - 24, routerRect.Y + 6, 20, 20);
                DrawNode(g, routerRect, card, gwBorder, textMain, textMuted,
                    routerTitle,
                    gwLine,
                    gwLat >= 0 ? Color.FromArgb(34, 197, 94) : (gwFail ? Color.FromArgb(239, 68, 68) : dotBlue),
                    SelectedKey == "router", selCol, routerFav);
                if (VpnRouteEnabled)
                {
                    Rectangle vpnBadge = new Rectangle(routerRect.Left - 80, routerRect.Top + 17, 68, 26);
                    using (GraphicsPath vp = CardPanel.RoundedRect(vpnBadge, 6))
                    using (SolidBrush vb = new SolidBrush(Color.FromArgb(36, 16, 185, 129)))
                    using (Pen vpen = new Pen(Color.FromArgb(16, 185, 129), 1.2f))
                    using (Pen vline = new Pen(Color.FromArgb(16, 185, 129), 1.5f))
                    using (SolidBrush vtb = new SolidBrush(Color.FromArgb(52, 211, 153)))
                    {
                        vline.DashStyle = DashStyle.Dash;
                        g.DrawLine(vline, vpnBadge.Right, vpnBadge.Top + 13, routerRect.Left, routerRect.Top + 30);
                        g.FillPath(vb, vp);
                        g.DrawPath(vpen, vp);
                        g.DrawString("VPN ON", cachedBadgeFont, vtb, vpnBadge, cachedCenterFmt);
                    }
                }
                nodeHits.Add(new NodeHit
                {
                    Bounds = routerRect,
                    StarBounds = routerStar,
                    Item = new MapItem
                    {
                        Key = "router",
                        DefaultName = routerDef,
                        Name = routerTitle,
                        IsFavorite = routerFav,
                        Ip = gwSafe,
                        DisplayAddress = gwDisp,
                        Kind = "router",
                        LatencyMs = gwLat,
                        PingFail = gwFail,
                        DistanceText = EstimateDistance(0, true, IsEn),
                        WebUrl = string.IsNullOrEmpty(gwSafe) ? "" : ("http://" + gwSafe + "/")
                    }
                });

                // DNS node to the right
                if (!string.IsNullOrWhiteSpace(DnsText))
                {
                    string dnsTitle = ResolveName("dns", "DNS");
                    bool dnsFav = IsFavorite("dns");
                    Rectangle dnsRect = new Rectangle(cx + 155, 22 + topOff, 154, 44);
                    Rectangle dnsStar = new Rectangle(dnsRect.Right - 24, dnsRect.Y + 6, 20, 20);
                    g.DrawLine(busPen, routerRect.Right, 44 + topOff, dnsRect.Left, 44 + topOff);
                    DrawNode(g, dnsRect, card, cardBorder, textMain, textMuted, dnsTitle, DnsText.Trim(), dotBlue, SelectedKey == "dns", selCol, dnsFav);
                    nodeHits.Add(new NodeHit
                    {
                        Bounds = dnsRect,
                        StarBounds = dnsStar,
                        Item = new MapItem { Key = "dns", DefaultName = "DNS", Name = dnsTitle, IsFavorite = dnsFav, Ip = DnsText.Trim(), DisplayAddress = DnsText.Trim(), Kind = "dns" }
                    });
                }

                // Vertical line to Switch pill
                int busY = 108 + topOff;
                g.DrawLine(busPen, cx, routerRect.Bottom, cx, busY - 14);

                Rectangle swRect = new Rectangle(cx - 82, busY - 14, 164, 28);
                using (GraphicsPath sp = CardPanel.RoundedRect(swRect, 7))
                using (SolidBrush sb = new SolidBrush(DarkMode ? Color.FromArgb(16, 24, 34) : Color.FromArgb(228, 236, 243)))
                using (Pen spen = new Pen(dotBlue, 1.3f))
                {
                    g.FillPath(sb, sp);
                    g.DrawPath(spen, sp);
                }
                using (SolidBrush tb = new SolidBrush(accent))
                {
                    g.DrawString(IsEn ? "LAN Switch" : "Комутатор LAN", cachedTitleFont, tb, swRect, cachedCenterFmt);
                }

                // Endpoint rows (4 cards per row max so nothing overlaps)
                int perRow = 4;
                int rowCount = (items.Count + perRow - 1) / perRow;
                int prevBusBottomY = swRect.Bottom;
                Color okCol = Color.FromArgb(34, 197, 94);
                Color errCol = Color.FromArgb(239, 68, 68);
                Color badgeBg = DarkMode ? Color.FromArgb(16, 24, 34) : Color.White;

                for (int r = 0; r < rowCount; r++)
                {
                    int rowStart = r * perRow;
                    int countInRow = Math.Min(perRow, items.Count - rowStart);
                    int nodeY = 176 + topOff + r * 114;
                    int rowBusY = nodeY - 38;
                    int cardW = Math.Min(182, Math.Max(140, (w - 60 - (countInRow - 1) * 16) / countInRow));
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
                        bool isWs = it.Kind == "workstation" || it.Kind == "pc";
                        bool isPh = it.Kind == "phone";
                        Color kindColor = isWs ? green : (isPh ? phoneCol : dotBlue);
                        Color nBorder = it.OutOfSubnet ? warn : (it.LatencyMs >= 0 ? okCol : (it.PingFail ? errCol : (isWs || isPh ? kindColor : cardBorder)));
                        Color nDot = it.OutOfSubnet ? warn : (it.LatencyMs >= 0 ? okCol : (it.PingFail ? errCol : kindColor));

                        using (Pen pPen = new Pen(it.OutOfSubnet ? warn : (it.LatencyMs >= 0 ? okCol : (it.PingFail ? errCol : lineCol)), 2f))
                        {
                            if (it.OutOfSubnet) pPen.DashStyle = DashStyle.Dash;
                            g.DrawLine(pPen, nx, rowBusY, nx, nodeY);
                        }

                        // Approximate distance badge centered on connector line
                        string badgeTxt = it.PingFail
                            ? (IsEn ? "Timeout" : "Таймаут")
                            : (it.LatencyMs >= 0
                                ? (it.DistanceText + " · " + it.LatencyMs + "ms")
                                : (string.IsNullOrEmpty(it.DistanceText) ? (IsEn ? "≈ — m" : "≈ — м") : it.DistanceText));
                        int bW = Math.Min(cardW - 8, 134);
                        Rectangle bRect = new Rectangle(nx - bW / 2, nodeY - 26, bW, 19);
                        using (GraphicsPath bp = CardPanel.RoundedRect(bRect, 5))
                        using (SolidBrush bFill = new SolidBrush(badgeBg))
                        using (Pen bPen = new Pen(nBorder, 1f))
                        using (SolidBrush bText = new SolidBrush(it.LatencyMs >= 0 ? okCol : (it.PingFail ? errCol : textMuted)))
                        {
                            g.FillPath(bFill, bp);
                            g.DrawPath(bPen, bp);
                            g.DrawString(badgeTxt, cachedBadgeFont, bText, bRect, cachedCenterFmt);
                        }

                        Rectangle nRect = new Rectangle(nx - cardW / 2, nodeY, cardW, 74);
                        Rectangle nStar = new Rectangle(nRect.Right - 24, nRect.Y + 6, 20, 20);
                        string shortTitle = it.Name.Length > 18 ? it.Name.Substring(0, 17) + "…" : it.Name;
                        DrawNode(g, nRect, card, nBorder, textMain, textMuted,
                            shortTitle,
                            it.DisplayAddress + "\n" + it.Subtitle,
                            nDot,
                            SelectedKey == it.Key, selCol, it.IsFavorite);
                        nodeHits.Add(new NodeHit { Bounds = nRect, StarBounds = nStar, Item = it });
                    }
                    prevBusBottomY = rowBusY;
                }
            }
        }

        private void DrawNode(Graphics g, Rectangle r, Color fill, Color border, Color textMain, Color textMuted, string title, string sub, Color dotColor, bool selected, Color selColor, bool isFav)
        {
            using (GraphicsPath path = CardPanel.RoundedRect(r, 9))
            using (SolidBrush br = new SolidBrush(fill))
            using (Pen pen = new Pen(selected ? selColor : border, selected ? 2.4f : 1.5f))
            {
                g.FillPath(br, path);
                g.DrawPath(pen, path);
            }
            if (selected)
            {
                Rectangle outer = new Rectangle(r.X - 3, r.Y - 3, r.Width + 6, r.Height + 6);
                using (GraphicsPath op = CardPanel.RoundedRect(outer, 11))
                using (Pen open = new Pen(Color.FromArgb(180, selColor), 1.8f))
                {
                    g.DrawPath(open, op);
                }
            }
            using (SolidBrush db = new SolidBrush(dotColor))
            {
                g.FillEllipse(db, r.X + 11, r.Y + 12, 7, 7);
            }
            using (SolidBrush bt = new SolidBrush(textMain))
            using (SolidBrush bs = new SolidBrush(textMuted))
            using (SolidBrush starBr = new SolidBrush(isFav ? Color.FromArgb(245, 158, 11) : Color.FromArgb(120, textMuted)))
            {
                RectangleF titleRect = new RectangleF(r.X + 23, r.Y + 8, Math.Max(40, r.Width - 48), 19);
                using (StringFormat tf = new StringFormat { Trimming = StringTrimming.EllipsisCharacter, FormatFlags = StringFormatFlags.NoWrap })
                {
                    g.DrawString(title, cachedTitleFont, bt, titleRect, tf);
                }
                RectangleF starRect = new RectangleF(r.Right - 24, r.Y + 5, 20, 20);
                g.DrawString(isFav ? "★" : "☆", cachedStarFont, starBr, starRect, cachedCenterFmt);
                g.DrawString(sub, cachedSubFont, bs, new RectangleF(r.X + 11, r.Y + 30, r.Width - 20, r.Height - 33));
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
            txtHost = new TextBox { Text = existing != null ? existing.Host : "", Location = new Point(20, y), Size = new Size(205, 25), BackColor = inp, ForeColor = fg, BorderStyle = BorderStyle.FixedSingle };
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

            chkDef = new ToggleSwitch { Text = isEn ? "Set as default printer" : "Встановити за замовчуванням", Checked = existing != null && existing.IsDefault, Location = new Point(20, y), AutoSize = true, ForeColor = fg, DarkMode = dark };
            y += 26;
            chkWu = new ToggleSwitch { Text = isEn ? "Fetch driver from Windows Update automatically" : "Автоматично підтягувати драйвер з Windows Update", Checked = existing == null || existing.UseWindowsUpdate, Location = new Point(20, y), AutoSize = true, ForeColor = fg, DarkMode = dark };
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
                    MessageBox.Show(isEn ? "Please fill printer name and host/IP." : "Вкажіть назву та IP-адресу принтера.", "Advanced Network Master", MessageBoxButtons.OK, MessageBoxIcon.Warning);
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
        private const string AppName = "Advanced Network Master";
        private const string AppVersion = "1.1.21";
        private const string AppAuthor = "Developed by Artem Leonidovych";
        private const string UpdateApi = "https://api.github.com/repos/ArtemLeonidovich/Network-Master/releases/latest";
        private const string LogoBase64 = "iVBORw0KGgoAAAANSUhEUgAAAGAAAABgCAYAAADimHc4AAAviklEQVR42t29ebxtVXXn+x1zrrX7c849t+Fe7gUuoNIICIqCAmqAKCohGjtsEmPUl1ha1kssrbxPkjLExJdnUnlVqSpfVcX4yjzjMxqbxGCixg5KRaOCgAICAekuzW1Pt89u1pzj/bG6OdfeB8yrf+pT6372PWuvveZcc472N8ZslvBPPCRZAvUAqCSk/W1MV+5FWrvEtAZijEWSrqgqBkVRUBDIz8t6IPhWX2neh4Z3KYog4RX1+RUBLe6V4j5QRPIqpKqhOFdFRUHL+jR4rtTPFVPWpbghquDG64pfU9Pbjx89hrCZl5Eu6ob/VJL+ZIdt76S7+zKS/omYhdMQ08b295vu3suSvVf8oSnv+7nv6H/PY/6HPvZd/qfV+eJpr7Ot5bMSSbcZIcH09iLJMsiJYAc/cZ3yRDfYdDvOjTCtJfzoYQDpHHeh2fWMN/jRkYd05c5PMDl2N0AHkt3Y3nbT2d4XkZaA5JJUyp0CGgi/SN0IURUV0VoDCrnTogwENSEoiOQaALFOlZqiFCogILFkqK8EXRBBVPP7ADGK96KIIoJChs+GOjk2Vp0cBn0UmIIBdrB8xiVm9YGbxG382AFgeoArujv+/88AYxfAgJ+uAdDa8QzbWjpFN+75lFcwki4/LRnse3HSWb7YJJ0zTNrdY4ztgFhEChKExJynHVrTLad+QeSiZMXAkvrasF1VgcAExUwERbU0R2H5gGFafi+fVZQXwasWBb1T70Y+Gz/g3fhWN1n9its48AXs4MfS20Vv8VQzOnQz6bYzvWjG5qPfQEwX9ev/NAaIdFDAtpdwkxUA6e65yGwe+IoD0mRw8stbiye/I+luu9Ak3QSTFLJcNFyVUpy0ltkZex6dVsRvXA+I0iSwVNfLa36WOQ2C5go1px1alC+ZX7kAAe9RRESkLi+g3uGnw3U3XvtitvHwH/vJkeuf87ZbuOljr7ajo3c4AGltA5fldc/xD1togMUOTskbka1L/+TnmeHBA86v33l5Z+eZ728Pdp8vSSdvpXqn6qWoq6S0RB2sJJSqg/Xji85Wkq0zDJGKfhrVmdurmsWaMz7oVE1oVS20SiOnXDvjkpMaFRWRgvGq5bnm51pYWCOC+GzEdOPwZ6crd78L5K50+Qybrd7jEauIAb+JutEcSjc5YlLs4BQk7aHTFXPRBw9w9wdfLa3e8vt7u5/2X1qDPXuNSZy6TFFvyA2hITelUhjdWUGX+MuWtk/nfC/LVpTTxs2BjylOpbpaM7YqqhqgorCOWc2Q6tll/xBRBCTvt/eAemNSbGtwhu0svxFk7cy3/ujbo4M/MuOVu5GkAySIaYOPmRDTQSymtROTdPHZhvHjgx5Y7Bx34V90tj/pxcakzrspImI16NhcKgZ2NpTQWTxYindoCgI4WmlFg1B1pVXZ2mfMN1OUGhPeE9RbapmE/kRMBbtL2VJ8zgvNYXBQmRNjRd3UTNYf/vB09e5fPu2tB7K7/vR0xLZU/QSdjoHJLAOkfz6M7kDdBpJuE50eU2Cpu+eSv25v2/98IzL16pPcGJbqHghn0fCytxF9ZJ4ZafLMl4glNjulWSj8oEgYW2xl3yU2aXPviSVdS0bWDqVghql+y01QUSZggFQuThFQMSZzLkuz4cG/ma786JW/pDr5r7Yv+KEiLcQsoO4wkJuOvPDwFszgSQCc/a6jAKZ93IUfaW87+fmoTr33KTWJc6ZVQhvZmZjEEmvDfG0JiRRKaUAUPCWaofEpbX+pGDqnDg3qqs99XlZ98Jz6b/4sD5T3aXHuq+tRuaLH3rsUmCa9XVcli0/+0H5g8YxfEgDTPR71q7EGSNJFvYIfMTj1aovtufGh7/5+b9dZ/5sxydR7l4op1a+Q9BKZRYSVgGhEqlzHp2FMUEtOaKMrAgHqfQwfpWmOCu0JHXrliPPniYQRshLB4aI6r2G9AYytnHDkkCthmwmzCzKo94BkSpZMVx/8Hds/4Rr8xE4O3+gwndyFuGFe1CRdlATbOc5ko2MeP714Yf/zr0+6y6JumtOyNA9aO6a6vaFzDWxsxIDShARFpFLbGKcHZiPWBILzwFRU5zmxjeTkyzJlmgnTDDQrynqNiWaVJIHEKon1GJMDaO+LvhpTaV0OQ5n/7ECoRASfO2dFDH4y9OOjP3o+knzDpD2j03WfpywcYltdvKZotsbTf8/Lya9DP/+cSz7f3nbqFWjmQGxu5yQi4vygiogBoTRVRA7CpMpgRfi/QfzKB2igKaUglEzxWAvOwXAT3ASQjIXehL3bxuzaNmXPtgnttiMxHmuF8RSyqeHgasIjR1o8fDTl2LpFpxZJDe2O0ko8iCFzFSYN7H5Njwp1acyA/B51iths4+B12dpdP3WNKteIQLIIflzQwPRIB3utnw6dutHlgxOf/yWT9j3qTFNyKw3QIGSqAX78PfotNA8SEzxylrWUV3a3RBoNbTBGMUbZHAnjodJOx5xx4gaXnrPCRaevc94JI/Zscyy0PSRBm0ItdDCcGA6tGe58NOWGu7p87dYBN97d59hKG9OydLseI4pTExC9qMT7WgMKIFFrQJUJ8T4bmenqP14lpnWtmMS68YoTTNkUYdeF77Um7biVOz/x553tp79evXMi2NCcVOgmgNwx5KRho2sGRKobEbphxipbXDpXX+D2WiMExVoYTWC05jl5zzpXP/cQr7jgCOeeOKHVAaYCYwNZDtVzyxOnRhAwAtaQMyj10PKoh/ses3zhh10+9t+WueHWRSZZSn8p13DnCFyAVtpQ9q/SACotcQrWDR/9dHffZa9Qn5n1uz/qkQwR00KSnvjJMQV2Luy/4gdJd9du76YqJjd6mpuyGn7PmKCSCbIlAyKf0cznVDCPisg1kvFFMKWoV6z1OAfrK8oJu9f51asO8KbnHmV5UdGRQcaGzAm+eIwUBBbrc2pLaL8FXC7ErmCSiJCIYFoeuhmKcsNdbf6Pv9rB527YjkpCf+BRBK9heC8xA5wvTJOgmqfO3GTlyPTYbecCD4rtiXqnIkmfpLfXqps678YvXNh34Rck6Xn1zsgcLs9lgDbUO0QpYWA14zfiOqr4QhXRHO5VuF09Rhxra8JiZ8Q/u/JB3vmiI+za5tHVBJfVzLciSEehk8PE6QhWRsr6hrCZ5XzAQEtgeQGWBookQCYwMviJIdOceBbB9DPoZPz9LV2u+fguvvn9JdoDi03BO83zRQEdcg3QkAEATt3ETlbve7mY1mfEGOvHR12iXkkH+wSEbPjIszCtgmMNEhWDFwQqXEWXTaLOgXOzxxwfoBT2Xqt/FfFxrK16XnjuY/zxWx7i9L1T/EqKO2LB5Clpmyr0M7Ip3Hyv5Wu3t/nWj1rcdSDl8IplZd2ymdVDOu1E2bHk2bdjyln7p1xw2oTnnTHmKXszWsbCmmGaGdzQYDZavOD0KZf97v382fV9fv1DJ3Bss0OrVWq2zKFDYKpAxVhM2numaS19BlTc6CCJ+CGtxf2KJPjp+umF59aIcEFkOJ+wwcMa95WIRSW+PtfphgxUX/kDI571DXjuUw/zN++5h3QjxR1Ki0yWYlqKdDPuf0z5+Je6fPz6ATff3SPbTMEKtAxiwVrBpHW6bqRw32HlvkeUb96sfNBndBcnXHDGJq953pBXXThmx3ZB1yxuKkw3LKKWN12+wWkn/pgX/8bJTH0bY+ZpdkD9XDsEY5CkfUZr++mom+r02G0kirD3+f/Wp/1l7vx/L96DCOpd5ZxnEE451FeyqMTCW0l5kRqQEtGESKmO6Gq/MIfRxoAfKS98xlFSb9hcs7RaeYBmlqfc9oDh3/z1Ip/5xiLHjnSgZWn1oD+Qgtj5J4zjS+VttcpneVDDZJJw/U09rvv2Iu89YZO3vGidt18xZPeykB1LUaOMD7S55Mljzn3SOt/4YZv+oAjkKpEryR+IaeH1RZLlPc/7z0zX7vf3P/D5Egd4BWxn9wXf7mw75Xz1zgMmzH1EPqAgYCSxEX8a/qFCTbHZmUm4UaQFCmyvhUky4lhddbzgaQf44vvuQ1daSOpZGSvv/fgi/+lvtrM57JAMhHZLyA2SyZ2v5M5ymgnOCS7PJoDJnXNiPYktckxeC/SiqDomI8UN4fjj17nmF47y5kvHmKlBWsp9x+CZ/+tJHBsPaKVCmATPhThM4Cmq6kWMyUZHb85W73wmkCEtsdS5+yTt73170lk+Ls9L1PFdnVYI6mwkuSIb1PAB9ahUOBYQMKhKwNUQNDRTqtBqee74cZsfP+LZv3vE9Xe2eP0f7eba63Zhey26A4MYi4rBWiHzls1hwmRTcCjbBhNO2jnipJ0jTt69yXELYxY6UyYO1tYtkw3LNDPYVEgTwavBJob2wLC63uKzXx3wzXuFJ+8b8fCK8LYPHMftDyzQ7uTEr0DQTMBU9zQfN9g85MdH/qRQOZGaaqSdXc+8sbN86tnqMw9iqsx+yYBAyWKrEzucKKPZcLIloTVi1rygTOtsKIp6h/qMzZUpKiPIwLZSun3B+Tz4sRZGY2E6FJa3j3neWSv81DkbnLd/wlOOm7LU83SMkljIPGxmcGzDcvfhhJvubfGl7/f5+g8WWFvt0OorrdTjvIA6wLO5BomdFD6tTbtv8Jo/O7LQlJFwcSGnh0eMcZtHbs3W7j4fmIJtMGDnMwoGOK+IEQlQT5MZVcpZZ+lPmTIIoWfAtBmiNyV+zm/qUe8xkuVRZnHdqxS5H8NwRThx7wZvfclBXn/xKvt3ZqgKMjEwNeCKEa2iDyLUAVjbg4e7HjH8+TcW+ZPP7eSRgz16S3nqIY9BFOfzdhlr8L4S+yi9KEIdiJWWQ33OgNHRgAHJLAPa2045G/V55CB1htFEGhBKdm1oovk12nBCYaZyjv+YNVUlk7X2OVXq2FdMFGA6hZZk/IuXPcyvveQwOxcVXU/QiZAVjzACiQGxWkFq9eR+oehTIiBtjwwyHj5ieN9nlvngtcdBavNouepRiC+3ZkB+XjJdvYiYbHTsVhcwIGHOoU27rlp7isrUN3NBDVQT/Vae+0BDYiUovfJWgzbl8/MOGShcrXfQSzf59G/ew6XnjPCHU7LDgko+2NFqK3Q9GE82hpURZE5IjLLYVdK2kKjApsGNBTcR5FCb3annP771EJeds8Hr3n8yWk48UGH2CExqbYdmD5kZgiRpVhRgwZA6zNIs1oAZxoVS3qxrTtnyNJSxOJ6oQ8CSEImFlRV4w0sPcuk5I8YH2tiWzwepex46jvsfgb/9eovrbm1xxwMJh1YTplMhSZQdC54zTpxw6bkjXnTelJP3KHac4DYE7wX3UIeXP2fExeeu8JXv7KS/WOSBAqdY60I49YUYZlcJRKEpXLMaUI0+ScPRNmk4z3GWxilnQGPYJUZBRXtCc6RVvaGohN5FihS0VK4coxw+KmCUNPVIqsjSlOt/aPj31/b54nd7rB3tgLGQktuZ4njoENzyI+UTX8wYLE944bOGvPOl61x8psOvJpgEhhN49KCAceQTbSSmwzz6NNsemer4ZhvcbpPenl9JOtuOK1IRFaIqMXsljfXQVUC48KEFA0LsGjCtgrFRUNaQdQmIXl0P5lMUPiFteX54l6Hf2uS80zd5aOh5xwcH/Mv/aye3/eMiLm3TWUhIuwlp22JTS5IYksTQahtaPUvSs4yzFrfd0eXDf9/loRXPeaePmBjPu//rIl+4YRvdBZNPApFmjFvHSM0uBEAeQEVEfDZ6TCdHCxgqsRNu7zjvxvbS/rNVnSef70JpFMzMaJBuYa8DjZCQthoJd2UtAw2IBu6rAXoCRpamrkhd4lF1+CxjtDbmhD3rDIfCkUMdWtsMNpFq5owWzzWmJonXopqibiuO6dQzXfUs79zEGDh8pEd7MSWf7NdAIkWirTlYJYDzWg8T5J3ygphsdPRWt35PBUPnOuFYAmN7XobwM+PBM6oXtLM8Ew2MSaBOGrEgkv4IKQU/1Y8TjLX0lzscONbCiKe3U/Fq8laYXMYMedZyc8Ogk9x0pT1opYorRrycGkySl1+dtECV3rLNY4EypVGOL0s5ui1xXyshC38VFF+EXbEfnu+ES9MSJdcCU9NMrGkoFk3HGZJq/lGXCgFAPQ2whqxlziVoD/lAhaql05F8PLeEQOQaJgacM2Qbnuedd5TzThlxeE34++8u8NixLr1+Ph6Q+0yLV6XVKmCwmpyYUhM9/29m5mujgzLzXWZRyVZOuOGx5zvwyAeUAZkxglgzEz2HyMc7RzmPgTnVouS2Aj8b4Gk4/7OUyNIEmDzeNyVTyCc6O4/xE/7s3Q/w+udu5MEbcGD1IFf/wT6+fus2en2Pd6WWNhImQUpBTFJdKtGOFHg4yv/Q0GrVuRIYMSC2IDF8FJVIEuv5NVRSKgZGw03GG+vNPEjEhO7iEkmSzFwvoZyqx2+u5RGo1jkiBWxnEORdqtxs4dQFMkc2WasG/42F0bDH+37lUV5/+QbZgy3IZ5+zd8Hx/7zrIS58R4ujoy5posGwZVF5Rek8oJocPQTqotSAKthOF9tuN0AH+Vh4M3jbigG1YJWQUYLrAbErFFT7AWMMa2vrXH7RWfzKG3+W9eEm1phIg8r+vPcPPsyPD6zS6bQrXpeNVO+QVpvli36m0IIiqraWbOUwK//weUzarkSmGrgXQV2G9PrsuOzVlL7BjUek3/o4Vz9nDQ6lmERzt2CV6ZrllN0TrnzOKh++tkt7G7gZdQxoMBly8TvfQWv3Cehkgph85Ku70OPOT36Ku79xA53BoBKkrQO3LRgQcy40EBo1ZJ4DBdDpiHe+7Wpe/KLLcM5hbTz3t7x2/30P85vv/RD9/m6yzMWhl3eYNKX7lAsoEiJ5Ye/pdnogwtGv/xVJf1uRuq7bp1lG0uvTOfMSss1NTJKiG+v0bvoo3dSDJpFxKawcpxyXFf0tzFuVd8n7JzZhdOgxzn/zL7L/Tf+ctWMea3M4lWWOpd2WbbfcCl/+KiwuFNCqJlFZbdHDaFTC0DjiNHPtEEvyz+OnEdjY2OQZZ5/C5ZdehPN5Lj/LHM7ln8y5nKDAa6++kh27+ozH01qTwqmG3pGNNnCjIW5zA7c5xI1HTI4dpv/0F7JwzsVka0ciW1sGgOpdXmY0ZLqxSpIaDo52csfDAm0lc3mAqeRpDFLhBz9OYHMIxsS2v9C88eoqJz3rbJ78lndx8D5lvOIZHnFsHnWMjjqGh2G6OSWiZjhUK9GfmHYx9TXOElTl4/UmElwvzY/bWOO1r/hpWu0OqkqSWGxisTb/JNaSpgnOeU455WRe9uJL2Fw5lktSafvRYiA+F081BsTmzkUMGMt0Y53F515N9+QzyYarYGwNiYvxZLE2j3wRpN3Dnnoh7/uwQReFtOMpZ1ikxzu+dYfhujt28aQXPJ3NY+uYxEZYP5tmdPuW83/jfWxMOhijSJIg1iLG5n9tKQs18cJlBnMA+xYMkNB3RvglivJE6hhOBMaTjON2LXD1K18CUNv+OUdZ/1ve+HLabcicjzWg9AWVo2fmk02mLF/xFtJtO3Gjjdz+Fw4714RihMoYphvr7LnoMq579BJ+9t1w57oh6wuTvuXa76S87F3CqT//Ni77jx9k+cSdTNaH+SwH1Zzhq4e54NfeiZzwVKbDLLdbgZFQmgKrcYwUgZ/Srm3FgNnxqlrio/RDXaE1hs3VVV50+QWceNKJZM4FOYw5KmcMXpVnP/tZ/NRzzmZjdR1TOtsw6Ko61miRGNRleNtm+0t+BUksmk2q9szr6ySDfa97J18cvpanv30fZ/2zRU57U5eX/d4pnPi2/5OTXvpGHj3W4tnv+V2M38RnHkkSRkcOccZLX8JxL3kDG4c9NrGzHaqaHQdkdcyk8/tR3Glma2t2JGR3KZ1aOUCviiHj519z5dzG1dO6g8sFXn7LL70Css3oUdV80EogyjnNlJEkGIsfbyJLe9j+wjfiJ8PADFGbs6KMesckE0648lVMSEiu+FVO+a0/56pPXMspV7+Z9VVlsuboPe15PP2X38z46GNMhpvsPPV4zv7Va1g9lsc3Sp0BjUC6hsLSGIjXPBicz4M5Tjj+vUwB1ESs52vmMGtjfYPzzjqZSy+9qJLwUBS895XzLY/ynpe8+DLOPG0vGxvDwob6ecLFjBKroibBbaySnnQuyz91NW7jWNz9MsejRZygntHqKjBB953L3uddyrS9m/XDHjEGkxrWD8Gpb/iXnHzRM3Ar9/Ps334f43RHMUc5hOREjKjjo2A2d+APNPqvQYvZHmvjxjlupKSvMbiNdV7/6heRJC2yzFV4yXmHANde+zm+8IUvFtfqUaLMOXq9Pr9w9Yvx66sV2pyRonlyUaIfmzJdO0b3nJ9m6YIryNaO5FFww3dUfkEMJjE8et8BfvSNO+m2Q6eX48XhNOGsf/6bXPQb19A+8xImqy536vMEmPnIJqabRtFUsxIzt7Yq762zdQbdGo8n7Nw14BU/98K8skKyQ6n9z//lo/zZRz5dlA8xeH7v617zs+zcNWA0ntQTgMvAKmi6NsYntAjexFoma8foP+dVDM48n2z9WIGAwrYHGuSVTr/Pj+94iCMPP0KrLXinFfKabihywjPY/fJ3sH5Ecx9DZc5naNh0wPNorTTMUnD/LAwlhNdBFjBiEBhrGK2uccVlF7D/5JNx3ldzJNV7rDHcddddXPet2/jaN27hkUcextoaMhoRnPPs37+fl1/1fKarqxhjIxWfIV4xT0kDU1VK9nRzyNLlb6Z70mn4bJI765BZwRdFMUnCD791O346olz9UwZhbgLDFYcJBsJz2fBxi5qc0Dk/FNejlHwgGDMoaN7pzCGlI53yC6+5qnpQI//NX3z8r9ncmPDYYyt88lPXAvVgdfiMN7/xVbTaJmdi2GOITImqgk0QkxQgoLhbDOocmWnTv+jn8dOsQYc4gFTnSVPL5vqYO//hNtptaj9VZAHE2NCM471i26YK/us2zUdspa9q/iINrs04YXncL/kFI8L6+pBnnHNK4HzrQQlrLePRJn/5mS9iewNod/jYJ/6OfCVLLeXWGLxXLrjwmVz+vPPYXFnF2DKqkSBoz3M+krTQow/AxmNIq4uqq7qkYlDvmGa+Jrc0Fbke2PHe0+l1eOi+gzxy74N0OoUpCvxnmfPymafdF/x9/w2ma6ghluTay84ccR5t9vdZHzAHw4vEl0UEP1zn6ldcQavVrrB/Ht7nEv6FL36VW2+5h6TVJm13+OZ3b+f6627IpckFJqRQ6zf94isgGxFMpGlAvjww8pvHOHLtvyUlA5ug3gVdlapcFQQ18WJID+9pd1rceePdbK4PMVbie7TQloFhcs+3uP0D/5rOoF0kQ+cBhTnwPfius+MxW8DQYqONMiXb5OJkMmV5R49XvuyFlUaEzAH41Kc/S7ubsNxVdvSgZeFjH//0rAQUzviqn3kB55xzCpvrG9ikGP4L3E9BMUx7wOih+zh87b+j1W5TbglSCXlz4KI5mC1hGh2sEbLJlLu+exutjlYDPlJOGDCWgd3gO7/9L9g4skGSprPzlRuEDt1vaFIFpakG8xkwB+yWQZK1wnB1hStf8GxOfdKphfM1VYOMzR3lH7z/d7jn9i/zvW9+khu/+Unuvf1L/PZ73g1Q5H9qhmWZo93p8Yuv/RkYriDlFjRRewuhcBm2v8TG3Tez+tU/pb2wiDo3GwRH50UOKzDYlb/ynlanzbH7DvDIlz/KYJvBZfnqFuc8Szvh9j/+dQ7f+UNai8uoy2Zqj/+fmbhPtYZ5Js8mW8cBUcODG7xXhIw3vPZnqzLSqFQEdu/ezd59+9i7dx/H793H3n372LNnz1x+lwx57WteyvEn7WHtwH24g/dgWu0gOAua7jOShR2sfO/LbPzDX9JZahCmYlwIZGcBRjVe6z2d5SV++IHfZ3Tb9bQWLG40YbDLcuhvP8wtH/0YtPbkKY9gUFpr81A6jGCMWOe2pak1c9LRZeN05lrufDe44LyncNllF0fEq2+uI2bv8zmV6nPV3nJpqwjOOfbu3cdrXnkFDI8yvOVL2MRSrxHL667OvScZ7OTw9X/J+PYv015cBjedaXspIEK50jMmQ/mbMcLm0PC9//3XGbBGutTC33sj337/NZj+zkoQqnqk1qKYqAHdgumTDRGqrszkgqKbG67eGINubvCaV1yBtSmZc1Fp7z2Zc8U4gMd7jys+3nmc82RZ/nuTGaXveNMvXU13eQerd34f98idJK1uAXkDQBqEJ7azjcf+9k9wD95I2l8EN60JHjjjoJUN7hf/OUdrYZFHb7+dOz/0++xactzwW29nuOZI2sEIXEAWnamn0LQynopj4EhAy2M2DpjxLDUXR+MJe/Ys8epXzU87G2NIk4QkscUnPI8/zcOYPA44++yzeNFPX4RfX2HzB18maSWId7lfUB90rmhxkiBJn8c++x+Q1QdJOn0o0iCNKCLopdZp9ZKXIqjPoLOD2z75Kb70Cy/g4N0HSBeWcgGIgAZRG0IBCn+vIVgYE8fHnGkpjcoLKTImj3yv+vnL2Lt3L5lzJEWOxHuPMYYbvvkt/uIv/5p+f1Au1a+BeDmArvmY7Nvf/hb27dvLzDpb4C1vfBWf+cyX2bjr+/TPvQczOB6djmonWspXUc60OrjRBo/91R9x/GuvgbSLy6YVOIgIX/QpnPlQaX0R4TufcOAH92F7i8XNpird2A1phhPRfHBtoPo5/jJmgEjkqasxZZ8PVhvjeO2r87Szy1xVqWrOgPf+7r/h85+/Dpss4ZyPHFY57c1ai8sOsW15mX/17ncwmUxz2FkwxznHT1/+fM4//wy+9+2b2fzh1xg89w1MhquQduo0hARrvrwj6Q6YHD3Cwc/+Ece9+rcZbWS5Yw7W76p31bIn9S7f26DMObmyx4JYSzoYFBuFmIhDburQzKLGV3GPZjZKj5RyF61J03KviceLA+ZNuC2kYm11gysufyaXXvpcVKHdbpFYizFCmqbcdONNfO2GH9Dfexrd43bTP34vg+P30m98urt3I9tO5SN/8Tkm4xHtdgtrTD5sWUxVabU7vPud/wvYNut3fhcZHqa17TiS3iK20w+kv/SG+aZK6WCZjfvv4fDn/gPdpSXSwTbSwRLJYBvJYDvpYBtiDLa3QDpYJllYJhlsy+9bWEKMQcTktruiYPFRSFLLwq4WvR2G3o6E/s6E/g7LYBek7RahqZOG72kk1LfQgFBcC+dUbhFgjJA54QMf+FPWNzaq4EtV6fW6fO7vvsYoS+mp1CsGJTBB1LnydrvNbXcf4NfedQ2nPXk/4/G4ToihpGnCocMrtJcWmQw3OfLVj9A96amAMjn6CJK0Ki0oW5nDSUc62M7aHd/DpP+O9vFPwWf5tpFiLZNsjJ9OGX//b0gGO9AsQ01O8Kl63HhYpZ6bgimthJWHj/KPH/r3ZGopJ4h59Rzr9Tl4y/cg7eTL7kOtnzlk5lsZOqbt7efc2Fo8KZicmxMyt/HCeH2dyepRMJo/qFQ7r5hen/bCQvFgU9GnTpMEMLRwpuOVo+hkVF+rglgPNiVdWs4h6mQTnY5yNbYpSXchX5clEtWrxYwKFcENV9FsXN2TpwIMptPHjzZAXd39QthsdxFjbaVd5cTbcrzZT6f4jSMwZ16ftBew3UFeozH5Osdi7LwY3/aIGDdevdUP7y8m54rM1YB6EV0x76xYZtPu9+kM+kC+Xit3MiWTcryPjQOS3I9oTdg854vi6e3YlROwdNhCNadGJZ/CiCpJdwG6C5Utj3IBWmipFM8sBmTS/tIc+JczyCzsQCItL+/xocIGTM5NnE1b2O17C3sfrIw0xb5yXonHw4U5czqjiHD+EqUIjobWS+sFcpWbqEeUxAatD9UXQSVcRZYH4d77OJEYRI05AUzjRwKJDZhLuEarRkdSrSUL2mRsVZ8UG+pK1ecqAxbCeSp1DrS3gv1oPtMf8pG6CqOGQsKWx1wGxGVCLciJUi2waOSMatCTt745nb5srxRJsbydwdzJYESs3hKnjmCbyKLmS+m34q29lXJmcymqUq9HkED2JbeqzbZK8EUk6kW0QWFzgUZOqy235oxc8xPEATWhapUrAb2fJUZBtXrCcih9s6Nq1SOCH/ItIRu/VUSYR6KtxUuKNpXwLy9vKopWZqjCHcF2CtUy3FDjYiEICZ7zQussLo/frJIIMQOaAwuF7a4bWjCkkJ5YRYOTavC0nENfSGdomaTqTpVHrJJj1U2BWoWIKti5pa6/vNxMIFKZlpqQJm5zGIkFJIhpWZioEOM3eC9h3FPxtTlG0EjvzPBH63k49W3NJGrUGxrNrM6qpJUETJQ6Km40L6qjiZtr/taJuXmhfWjDI+ITS3PlxMq6giVXKhEFZ7oqj6N1DWLWCLBsa6Po1uMBylztrhkfSsusg5wlnc48JPYjWxuTphRpULZy61vi7nn1h+ar7M0WDQnoEOX2Av8XaezjPXjO73OGJGmK4NZEmpO4C58x1w01RiVEnliaQjLVHQklRIphU1NBRwlQTVRTQLg6mp7t8gxdgufLFj9HbWxmYecypzEgUy0wjkk6Q4b5jWt+rYkUgqXHKVpZqGb5MpCqCNc0iUXAY4qURp5SaPqB2DRJ05OGzja8N0Lt0Zf5R2VymGHcEzIgKF91eCtuz69vPgKIQootfm+4kvpLJeQBE+ZJNhQRqw/seXhLbIPrPcHm+bf/3kMagrjVobNxQBHcE1r7ZleleSHo5Nwe6KwUl+aqfh6N7eea6CG8rFE7qrXFWqyibKKaCJ3k68Cq+fzhs0pXsiXNHt9hzdBlLqGeAAXpvO9bqGFsMprm4wk6ETrQJpHZ6pxKXWqNqZ1otLpnK2ZW35UtcPT8o8kV2cIkz+2TbumfzeMU36L6GEtsrcB19jOYLB79rUkWELExHX6u048a2IBdWj+hJvRsa6sMRSNIrNIQUXcVwlWiwLzFd7PQvZxJHtPjCRgwR/qaUKxxf2TvIuLE07XD6RlxFT+B5W04CW2eNZDwPGwzs6q9vCoN96UF9I3WTDepEqKdOYCh8EMV6eZKtcybHS2RXZ7PFI2LhL9J2KBG2WqWQFg+CNiq23SGwBL0Qou6lDp4EgmfJVF+Jtp1hDKuCM41FIzaP830OdTOSLsatA8uVvU3MEV5zCbjyrxLk/hBRqBOnxQEibacDIkd/J2jO6EPqAOqatl1VEYLxkgkeU0iVXnNRp3ln5CBzTbV2+zEx+x3iUxSE6rPq5stAMoMCpKAu1sEUWGDNQ+kRGuLW3a67kywq0o5Nlt+LVNMDY2ZpWtAxBK9NJqoUac1QkblGzDqe2utUmn4LUqtCEWj7KvUNr3a+KHOcUXvTaDuW7W/3hzca0D4v1V5RHUKslo+TJvqNtOB0LYTELsYKQvWk0XbEYerIYPlTnXs0ZTsWjbqFHIjqmqYuSqnE0BWDYhUbxBeMrMWlHLmRd0n6vsrUxW3vSZHs0+zfRE0ckwJqP6r5/yh+fV04FF/LJ9trFqOAtVSGEt97Z9i2xjt99+wm7OuTALGNvyM1ja8vC/0A1GcUlVV+phYokupDHkZ2uQ6JNhixnOgTZGul0QPUdO8yLW8L986ZwOYlj8mAqzf9zkRMfhs9Ai+mHuNC6CYgg+6FUpqYFtrm65zCBtKQ+hXyo2cGttcznn5z4ytjapvuO3gljCknLPnUlQgYl7jt2ZsWmXoI3YL5dzyaoyhfEGmKop/NNl9ueKnJjt4vU9ULG74SF5Btn6b+gxMIpUkhV69oImRgFARgaQxb14bv89OfQydb7j9Y0z/OTYp1EqCkbDA2D7xoTMEnWMzirGPQLOCnFHEgYjwNcfyAaq8R+InP9L1u0HVgPhEpIUbHUHdBFV3s7oxYqyUbyaqnanMqGns2LXW5XJYMTIR2uzXfKIGsjQXTTRQ2RMd9VubmhipfsbMeEcjT6dNqVdyC121Lx4EyvkSfCseLDi8n/4D0/WcIGJJVD24Da/ZEOAm7yYP27R3PKp5yiQSktLLS4OoMfpovglpZuwmaniwu2LwsPmxyJzNQopRqrqfeWkJxVWIxsi9r5+j1fPDZzUDtsbOjvPkYobxdV8VVRFj1WVHNVv9tgKYtgeDETtAs6H2TrzS9k+66rCbrPy9ekfuBGKEI5JPUS/HPaWYHig0s39168rcfJk3qv5KHYGGe8kxhxDREEUJgkQQI/HfIiVtqu/UQ4eFVnrvo0CvKhd46Qo6Vm/xgDClMNvPeoO+ah+Ncpw4/yFHJW78le7eKx7o7LnM4KcK5SRisZjWsvHToUezS9o7z7nepn1QV7qRvIFldNlMlJbzacqGzfEPwRTNWpYqJfGBHS+RFrPmodp5N/8vymgG2yzXNA/XojUhc9mdujMzuZoS+xdtjRx4OKFY6uyBFBXH6+Dw6ifGbx54MWI/L5JY76YOFCvJUl44W9WFp/yi6e69/L7xwe891aSDs0XIyGdRzW7AUWHt4D0vodmpOljbyDg7WKIlXxO5MhXlaFXNzFoiSx9TxxY+2LdCva/jjUBKyzfyVTg+MPDxfhaNmAKhjGPCI56OXgOAivn1tpUOsH6ydm333P/0u6a1LNnhr/vyrUiFSBuQBDFto9maB57cWj7720l3eXu9lX0DSGtIxJBoc6S+on8YvGh9Q+hbmkeVxKsJFStgABJCJkvzfFbzQoGZQW7FNVNpQD0Vkspk1d+B4sXPeT98vnrTgzGaDVfd8P5nA7eL7RlV7wWP+kn+FhYx+R6ZprWkprVsxXQPu/HRh006+DmxLV+/sLl0hPk0xCooqebD1Fs5xnY7nLkWS2bkL0LUVUrzTDq3ZgyBkkTS3dDUKr6oBGdODF0hvIajD+xOKCBa3l1BqTpILYRNRYyqnxo3OvRWsf0vSbJgMS2P2yxqyPe5Rv0YcOh0jcHL7ne2s92mC6d+ZLr2wHv8dGRBXE7xwgxU0xNjExHa2HKf/tIW53NHfVgkIlIozRp9fKQ5lXQGQWBJiJk4tjl1JayCUICovs00qRK5muBeabQxTkuoqlfEq8+sjo/+VtLd+2FJF6xe+ZjTbAjqKF5uGeKtIEsGpMvnWtM93k2P3PQ7Se/499hW1xX7/NjmDufN3Hr89r1S+mrzEYeiRBypZjpTcW9+YBcpQ3hHBUSjB2kw+7p+NWPpuJukrxAAYuoEXLVxa2Bu1RcvuavzEU6MFZ9tGh0f/dfSPen3yFas37zPNToNNF5pLskAMRZ8hh89qjZdtKa98yvZ+r2PiqQvENtuAS5XMDXNRofzJZuBVG17Q+JJ8D1EIjVho3miDRNUIRRKH6Axc0MfMOeoX1LU4G/kZELfF0QajV1pBfHFNEirbrim40NvprX4AdFJUhHftAqS14sb49UIflLMrckTcW7zYTVWrRuufMePD/+tImeLSfeLScqwp1zuKAWFJCaw1n/mDbKUrGkQtgqOotR4oEGBpFPSuZm32YLq85fKypZf4w27q9xH8SBxCmry5f5G/Vh1uvIpv3ng1fjJdcYOrN980NWk1sr0bPHk8jkJKgZ8vhebHZxq3fo9DkhMuvxK01n+NZP0nolpm3IhXNExleINP7XTC4heIdLSEYapjpJAM69/qiXdN7xnaMLKXH3UsTpGqN9bTKOCGhrE8JkK0ZTCU5i1YPWJKt4JOl3TbPNzOl35Y9M++VvS7okfPWR0/FhOfEnJNw+Nl/VuLSaA2Bb4jM6el2Ja2xk9cq2xC6cyOXSDB6yYzrNMa/lKSbsXI62nYux2EUlnVx9qIKHzpK9kRmFG5tjz2Ew1ORDbjQj2EibpNM5+wxwkVDI4NjXVu81y4XHq/aaoux+f3axu42uarf0d6AMApney0ckRTLrdoxl+9BAqKeiEecfjprTEpHlDxKIuX2uV9Pfb9s5neWM7mg0fYnTkLnTy4BJi94lp7xYxfcQqCkY0H99oBFVViqGCbPWbMQBUVOPJ1EGA11yB8rgMiNNkNRytfU854bu8Ide4WqulKqSiMEWzg+onhxAeRsu8PtjFpxk/vFc0W8vXW0qC4hEM2jA7/6RDpF0wAkyyACe+HAFMumTSpacmg1NeKa3jX0S6+wVb2Nf/uY7jf/kPq/Nk+VwrrV0Jpp3vlpQsIaYNSEWzJzp+wqRufhhpFyrt8SKoJOA2wPRFkna1FKJapFeZnybaKSPIvN5QKOs7AtNVXiSUXmmYNYnKAvW6saKe2rHHtj8kQm62TK0N5dUI0br85ZaaqaTb0GyIKXf3xeDd+k9M0/8PV9xkY3Z45wEAAAAASUVORK5CYII=";
        private Image appLogoImage;
        private Icon appIconBig;
        private Icon appIconSmall;
        private bool suppressNetEvents = false;

        [DllImport("user32.dll", CharSet = CharSet.Auto)]
        private static extern IntPtr SendMessage(IntPtr hWnd, int msg, IntPtr wParam, IntPtr lParam);
        [DllImport("wininet.dll", SetLastError = true)]
        private static extern bool InternetSetOption(IntPtr hInternet, int dwOption, IntPtr lpBuffer, int dwBufferLength);
        [DllImport("user32.dll", SetLastError = true)]
        private static extern bool DestroyIcon(IntPtr hIcon);
        [DllImport("shell32.dll", CharSet = CharSet.Unicode)]
        private static extern uint ExtractIconEx(string szFileName, int nIconIndex, IntPtr[] phiconLarge, IntPtr[] phiconSmall, uint nIcons);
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
        private string latestPublishedVersion = "";
        private string lastAutoPrefix = "";
        private string latestExeName = "AdvancedNetworkMaster v" + "1.1.21" + ".exe";
        private bool routerUnlocked = false;
        private string currentShareRoot = "";
        private string currentBrowsePath = "";
        private List<LanDeviceRow> lanDevices = new List<LanDeviceRow>();
        private List<ShareRow> lanShares = new List<ShareRow>();

        private List<PrinterEntry> printers = new List<PrinterEntry>
        {

        };
        private List<HostRow> hosts = new List<HostRow>
        {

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
        private ToolTip appTip;
        private ListBox lstProfiles;
        private Label lblProfilesTitle;
        private Button btnProfSave, btnProfRename, btnProfDel;

        // View panels
        private Panel pnlNetwork, pnlNetSettingsBody, pnlPrinters, pnlDevices, pnlRouter, pnlVpn, pnlHotspot, pnlSpeedTest, pnlScript, pnlTopology, pnlGuide, pnlSettings, pnlUpdates, pnlAboutOverview;
        private Panel netTabBar, netTabHost, aboutTabBar, aboutTabHost;
        private Button btnNetTabSettings, btnNetTabTopology, btnAboutTabOverview, btnAboutTabGuide;
        private string activeNetworkTab = "settings";
        private string activeAboutTab = "overview";

        // Vertical resize splitters & heights
        private List<Panel> vSplitters = new List<Panel>();
        private Panel splitNetMap, splitNetLog, splitTopoMap, splitTopoGrid, splitDevGrid, splitRouterScript, splitAboutChangelog;
        private int netMapHeight = 256;
        private int netLogHeight = 120;
        private int topoMapHeight = 248;
        private int topoGridHeight = 154;
        private int devGridHeight = 196;
        private int routerScriptHeight = 180;
        private int aboutChangelogHeight = 220;

        // Devices & Shares controls
        private CardPanel devScanCard, devShareBar;
        private TextBox txtScanPrefix, txtShareHost, txtCurrentPath, txtDevStatus;
        private DataGridView gridDevices, gridFiles;
        private ListBox lstShares;
        private Button btnScanLan, btnListShares, btnBrowseUp, btnOpenExplorer, btnCopyUnc, btnDevAddPrinter, btnDevOpenWeb;
        private ProgressBar prgScanLan;

        // Router controls (credentials held in memory only)
        private CardPanel routerAuthCard, routerCfgCard;
        private TextBox txtRouterIp, txtRouterPort, txtRouterLogin, txtRouterPass, txtRouterScript;
        private ComboBox cmbRouterVendor, cmbRouterProto, cmbRouterSec;
        private TextBox txtRwSsid24, txtRwSsid5, txtRwWifiPass, txtRwLanIp, txtRwLanMask, txtRwDhcpStart, txtRwDhcpEnd, txtRwDns1, txtRwDns2;
        private CheckBox chkRwDhcp, chkRwUpnp, chkRwRemote, chkRwHideSsid, chkRwIncludePass;
        private Button btnRouterUnlock, btnRouterLock, btnRouterTest, btnRouterWeb, btnRouterCopy, btnRouterSave;
        private Label lblRouterStatus;
        private Panel pnlRouterLockedBody;

        // Network controls
        private Panel netMapScroll, topoScroll;
        private CardPanel netMapCard, netCardIpv4, netCardOpts, topoZoomBarCard, topoCalcCard;
        private TopologyCanvas netMapCanvas;
        private Label lblNetMapTitle, lblNetMapZoom, lblTopoZoom, lblNetZoomHint, lblTopoZoomHint;
        private Button btnNetMapScan, btnNetMapZoomOut, btnNetMapZoomIn, btnNetMapZoomReset, btnNetMapExpand;
        private Button btnTopoZoomOut, btnTopoZoomIn, btnTopoZoomReset, btnTopoExpand;
        private TrackBar trkNetMapZoom, trkTopoZoom;
        private ComboBox cmbNetMapSort, cmbTopoSort;
        private ProgressBar prgNetMapScan;
        private float netMapZoom = 1.0f;
        private float topoZoom = 1.0f;
        private bool netMapExpanded = false;
        private bool topoExpanded = false;
        private string topoSortMode = "default";
        private bool isSpacePanHeld = false;
        private TextBox txtAdapter, txtWorkgroup, txtIp, txtMask, txtGw, txtDns1, txtDns2, txtNetLog;
        private ComboBox cmbCidr;
        private Button btnModeStatic, btnModeDhcp, btnAutoDetect, btnApplyNet, btnRollbackNet;
        private Label lblSubnetSummary;
        private CheckBox chkAutoDetect, chkPrinterPerms, chkPrivateProf, chkFirewall, chkSpooler, chkFlushDns, chkVerifyPing, chkWinsock;
        private bool ipDhcp = true;

        // Printers controls
        private TextBox txtPrinterSearch;
        private DataGridView gridPrinters;
        private Label lblPrinterCount;
        private Button btnScanPrinters, btnAddPrinter, btnEditPrinter, btnDelPrinter, btnDefaultPrinter, btnInstallPrinters;
        private ProgressBar prgScanPrinters;

        // Script controls
        private TextBox txtScriptPreview;
        private Button btnScrApply, btnScrRollback, btnScrPs1, btnScrBat, btnScrCopy, btnScrSave, btnScrRun;
        private Label lblScrMeta;

        // Topology controls
        private TopologyCanvas topoCanvas;
        private TextBox txtCalcIp, txtCalcMask, txtTopoPingIp;
        private Label lblCalcResult, lblTopoPingStatus, lblCalcTitle;
        private Button btnTopoPingAll, btnTopoLiveAll, btnTopoPingOne, btnTopoLiveOne, btnFromProfRef;
        private ProgressBar prgTopoPing;
        private DataGridView gridTopoDevices;
        private Dictionary<string, int> topoPingLatency = new Dictionary<string, int>(StringComparer.OrdinalIgnoreCase);
        private HashSet<string> topoPingFailed = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        private Dictionary<string, int> topoPingSent = new Dictionary<string, int>(StringComparer.OrdinalIgnoreCase);
        private Dictionary<string, int> topoPingOk = new Dictionary<string, int>(StringComparer.OrdinalIgnoreCase);
        private List<string> topoCustomIps = new List<string>();
        private Dictionary<string, string> customDeviceNames = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        private HashSet<string> favoriteDevices = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        private bool hasSavedSettings = false;
        private int savedWinW = 1220, savedWinH = 790, savedWinX = int.MinValue, savedWinY = int.MinValue;
        private bool savedWinMax = false;
        private string savedAdapter = "", savedWorkgroup = "", savedIp = "", savedMask = "", savedGw = "", savedDns1 = "", savedDns2 = "";
        private bool savedAutoDetect = true, savedPrinterPerms = true, savedPrivateProf = true, savedFirewall = true, savedSpooler = true, savedFlushDns = true, savedVerifyPing = false, savedWinsock = false, savedAutoCheck = false;
        private System.Windows.Forms.Timer topoLiveTimer;
        private bool topoLiveAll = false;
        private bool topoLiveTickBusy = false;
        private HashSet<string> topoLiveIps = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        private string workstationDistance = "";

        // Guide controls
        private TextBox txtGuideBody;

        // Updates / About controls
        private CardPanel aboutInfoCard, aboutUpdCard, aboutChangelogCard;
        private Button btnCheckUpdates, btnUpdateApp;
        private ProgressBar prgUpdateApp;
        private CheckBox chkAutoCheck;
        private Label lblUpdateStatus, lblAboutOverviewTitle, lblAboutOverviewDesc, lblAboutChangelogTitle;
        private TextBox txtChangelog;

        // App Settings (Windows integration) controls
        private CheckBox chkSetStartup, chkSetDesktop, chkSetCtxExe, chkSetCtxLnk, chkSetCtxOpenVpn;
        private Label lblSetTitle1, lblSetDesc1, lblSetTitle2, lblSetDesc2, lblSetResetTitle, lblSetResetDesc, lblSetStatus;
        private Button btnSetRefresh, btnSetResetNetAll;
        private bool netResetBusy = false;
        private bool settingsToggleBusy = false;
        private bool ctxOpenVpnTab = true;
        private string pendingAddVpnApp = "";
        private bool launchMinimized = false;

        // Privacy & VPN controls
        private bool hideLocalIdentity = false;
        private bool vpnRouteEnabled = false;
        private string vpnProfileName = "";
        private string vpnLocationId = "nl-ams";
        private string vpnProtocol = "tor";
        private string lastExternalIp = "";
        private string lastExternalIsp = "";
        private string lastExternalLoc = "";
        private List<string[]> vpnGateServers = new List<string[]>();
        private string selectedVpnGateIp = "";
        private string selectedVpnGateCountry = "";
        private List<string> createdVpnProfiles = new List<string>();
        private bool autoRollbackVpn = true;
        private Process torProcess = null;
        private bool torConnected = false;
        private bool torConnecting = false;
        private Process singBoxProcess = null;
        private bool singBoxConnected = false;
        private bool singBoxConnecting = false;
        private bool osVpnConnected = false;
        private bool osVpnConnecting = false;
        private string preVpnExternalIp = "";
        private string lastTunnelError = "";
        private int activeProxyPort = 9080;
        private int activeHttpPort = 9080;
        private int activeSocksPort = 9050;
        private int splitHttpPort = 9080;
        private int splitSocksPort = 9050;
        private string vpnAppsScriptFmt = "bundle";
        private bool torProxyApplied = false;
        private int savedProxyEnable = 0;
        private string savedProxyServer = null;
        private string savedProxyOverride = null;
        private CancellationTokenSource torCts = null;
        private string activeVpnTab = "connection";
        private bool tunnelSplitOnly = false;
        private bool vpnAppsGridLoading = false;
        private List<string[]> vpnSplitApps = new List<string[]>();
        private Panel vpnTabBar, vpnTabHost, pnlVpnMainBody, pnlVpnAppsBody;
        private Button btnVpnTabConn, btnVpnTabApps;
        private Label lblVpnAppTitle, lblVpnAppStatus, lblVpnAppHint, lblVpnAppListTitle, lblVpnAppHttpLbl, lblVpnAppSocksLbl;
        private NumericUpDown numVpnAppHttpPort, numVpnAppSocksPort;
        private Button btnVpnAppTunnelToggle, btnVpnAppOpenAdd, btnVpnAppAddInline, btnVpnAppToggleAll, btnVpnAppLaunch, btnVpnAppSaveCfg, btnVpnAppRemove;
        private Button btnVpnAppFmtBundle, btnVpnAppFmtSingle, btnVpnAppFmtSingBox, btnVpnAppCopyScr, btnVpnAppSaveScr;
        private TextBox txtVpnAppScript;
        private DataGridView gridVpnApps;
        private Button btnTopoHideId, btnTopoVpn;
        private Label lblVpnIpTitle, lblVpnIpValue, lblVpnState, lblVpnLocTitle, lblVpnCfgTitle, lblVpnHint, lblVpnUri, lblVpnServers;
        private Button btnVpnCheckIp, btnVpnCopyIp, btnVpnHideIp, btnVpnRefreshProfiles, btnVpnFindServers, btnVpnConnect, btnVpnMaxSec, btnVpnNewIp, btnVpnTest, btnVpnOpenWin, btnVpnCopyCmd, btnVpnSaveCmd;
        private ComboBox cmbVpnLocation, cmbVpnProfiles, cmbVpnProto, cmbVpnServers;
        private TextBox txtVpnProfile, txtVpnUri, txtVpnScript;
        private CheckBox chkVpnDnsGuard, chkVpnKillSwitch, chkVpnRouteFlag, chkAutoRollbackVpn;
        private ProgressBar prgVpnTor;
        private string[][] vpnLocations = new string[][] {
            new string[] { "auto", "AUTO", "Автоматично — найшвидший", "Automatic — fastest exit", "Tor-Auto", "<YOUR_VPN_SERVER>:51820" },
            new string[] { "nl-ams", "NL", "Нідерланди — Амстердам", "Netherlands — Amsterdam", "VPN-Netherlands-Amsterdam", "<YOUR_VPN_SERVER>:51820" },
            new string[] { "de-fra", "DE", "Німеччина — Франкфурт", "Germany — Frankfurt", "VPN-Germany-Frankfurt", "<YOUR_VPN_SERVER>:51820" },
            new string[] { "pl-waw", "PL", "Польща — Варшава", "Poland — Warsaw", "VPN-Poland-Warsaw", "<YOUR_VPN_SERVER>:51820" },
            new string[] { "ch-zrh", "CH", "Швейцарія — Цюрих", "Switzerland — Zurich", "VPN-Switzerland-Zurich", "<YOUR_VPN_SERVER>:51820" },
            new string[] { "se-sto", "SE", "Швеція — Стокгольм", "Sweden — Stockholm", "VPN-Sweden-Stockholm", "<YOUR_VPN_SERVER>:51820" },
            new string[] { "gb-lon", "GB", "Велика Британія — Лондон", "United Kingdom — London", "VPN-UK-London", "<YOUR_VPN_SERVER>:51820" },
            new string[] { "fr-par", "FR", "Франція — Париж", "France — Paris", "VPN-France-Paris", "<YOUR_VPN_SERVER>:51820" },
            new string[] { "cz-prg", "CZ", "Чехія — Прага", "Czechia — Prague", "VPN-Czechia-Prague", "<YOUR_VPN_SERVER>:51820" },
            new string[] { "us-nyc", "US", "США — Нью-Йорк", "United States — New York", "VPN-US-NewYork", "<YOUR_VPN_SERVER>:51820" },
            new string[] { "ca-yyz", "CA", "Канада — Торонто", "Canada — Toronto", "VPN-Canada-Toronto", "<YOUR_VPN_SERVER>:51820" },
            new string[] { "jp-tyo", "JP", "Японія — Токіо", "Japan — Tokyo", "VPN-Japan-Tokyo", "<YOUR_VPN_SERVER>:51820" },
            new string[] { "ua-kyiv", "UA", "Україна — Київ", "Ukraine — Kyiv", "VPN-Ukraine-Kyiv", "<YOUR_VPN_SERVER>:51820" }
        };

        // Wi-Fi Hotspot (VPN sharing + dedicated Hotspot-only gateway) state & controls
        private string hsSsid = "ANM-VPN-Hotspot";
        private string hsPass = "VpnShare2026!";
        private string hsBand = "2.4ghz";
        private int hsMaxClients = 8;
        private string hsWifiAdapter = "Wi-Fi";
        private bool hsRouteVpn = true;
        private string hsVpnSource = "tor";
        private string hsVpnAdapter = "";
        private bool hsMaxSecurity = true;
        private bool hsDedicatedGw = true;
        private bool hsAutoGateway = true;
        private bool hsManualGwExpanded = false;
        private string hsGwIp = "192.168.137.1";
        private string hsMask = "255.255.255.0";
        private string hsDhcpStart = "192.168.137.10";
        private string hsDhcpEnd = "192.168.137.100";
        private string hsDns1 = "1.1.1.1";
        private string hsDns2 = "9.9.9.9";
        private bool hsKeepMainGw = true;
        private bool hsIsolateProxy = true;
        private int hsHttpPort = 9080;
        private int hsSocksPort = 9050;
        private bool hsAutoRollback = true;
        private bool hsActive = false;
        private bool hsBusy = false;
        private bool hsOwnedTunnel = false;
        private int hsConnectedClients = 0;
        private string hsActiveAdapterIp = "";
        private string hsActiveAdapterName = "";
        private string hsActiveEngine = "winrt";
        private Process hsWfdHostProc = null;
        private string hsWfdStopFile = "";
        private bool hsDrvBusy = false;
        private bool hsDrvInfoLoaded = false;
        private string hsDrvLastInfo = "";
        private string hsScriptTab = "start";
        private bool suppressHsEvents = false;
        private bool exitConfirmed = false;
        private CardPanel cardHsPackets, cardHsDriver, cardHsGw, cardHsScr;
        private Panel pnlHsManualGw, pnlHsPktGraph;
        private Label lblHsStatusTitle, lblHsStatusVal, lblHsRouteSummary, lblHsClientsVal, lblHsValidation, lblHsAutoSummary;
        private Label lblHsPktTitle, lblHsPktTxVal, lblHsPktRxVal, lblHsPktMeta;
        private Label lblHsDrvTitle, lblHsDrvInfo;
        private Label lblHsCardApTitle, lblHsCardGwTitle, lblHsSsid, lblHsPass, lblHsBand, lblHsMaxClients, lblHsWifiAdapter;
        private Label lblHsVpnSource, lblHsVpnAdapter, lblHsHttpPort, lblHsSocksPort;
        private Label lblHsGwIp, lblHsMask, lblHsDhcpStart, lblHsDhcpEnd, lblHsDns1, lblHsDns2, lblHsGwNote, lblHsScriptTitle;
        private TextBox txtHsSsid, txtHsPass, txtHsWifiAdapter, txtHsVpnAdapter, txtHsGwIp, txtHsMask, txtHsDhcpStart, txtHsDhcpEnd, txtHsDns1, txtHsDns2, txtHsScript, txtHsPktLog;
        private ComboBox cmbHsBand, cmbHsVpnSource;
        private NumericUpDown numHsMaxClients, numHsHttpPort, numHsSocksPort;
        private ToggleSwitch chkHsRouteVpn, chkHsMaxSec, chkHsAutoGw, chkHsDedicatedGw, chkHsKeepMainGw, chkHsIsolateProxy, chkHsAutoRollback;
        private Button btnHsToggle, btnHsMaxSec, btnHsSyncVpn, btnHsTest, btnHsRefresh, btnHsDrvUpdate, btnHsDrvInstallFile, btnHsDrvRollback, btnHsPktPause, btnHsPktClear, btnHsShowPass, btnHsGenPass, btnHsManualToggle, btnHsPreset192, btnHsPreset10, btnHsPreset172, btnHsScrStart, btnHsScrStop, btnHsScrCopy, btnHsScrSave;
        private System.Windows.Forms.Timer hsPacketTimer;
        private bool hsPktPaused = false;
        private long hsPrevTxPkts = -1, hsPrevRxPkts = -1, hsPrevTxBytes = -1, hsPrevRxBytes = -1, hsPrevDrops = -1;
        private long hsSessTxPkts = 0, hsSessRxPkts = 0, hsSessTxBytes = 0, hsSessRxBytes = 0, hsSessDrops = 0;
        private DateTime hsPrevPktTs = DateTime.MinValue;
        private List<int> hsTxHist = new List<int>();
        private List<int> hsRxHist = new List<int>();
        private List<string> hsPktLogLines = new List<string>();

        // Speed Test controls
        private SpeedGaugePanel speedGauge;
        private Label lblSpeedIpTitle, lblSpeedIpValue, lblSpeedIspValue, lblSpeedPhase, lblSpeedPingVal, lblSpeedJitterVal, lblSpeedDlVal, lblSpeedUlVal, lblSpeedHistTitle;
        private Button btnSpeedStart, btnSpeedCheckIp, btnSpeedCopyIp, btnSpeedHideIp, btnSpeedClearHist;
        private ProgressBar prgSpeedTest;
        private DataGridView gridSpeedHistory;
        private bool speedTestRunning = false;
        private CancellationTokenSource speedCts = null;
        private List<string[]> speedHistory = new List<string[]>();

        private string AppDataDir
        {
            get
            {
                string dir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), "NetworkMaster");
                if (!Directory.Exists(dir)) Directory.CreateDirectory(dir);
                return dir;
            }
        }

        private string ProfilesPath { get { return Path.Combine(AppDataDir, "profiles.txt"); } }
        private string SettingsPath { get { return Path.Combine(AppDataDir, "settings.ini"); } }

        public MainForm() : this(null) { }

        public MainForm(string[] startupArgs)
        {
            if (startupArgs != null)
            {
                for (int i = 0; i < startupArgs.Length; i++)
                {
                    string a = (startupArgs[i] ?? "").Trim();
                    if (string.Equals(a, "--minimized", StringComparison.OrdinalIgnoreCase))
                    {
                        launchMinimized = true;
                    }
                    else if (string.Equals(a, "--add-vpn-app", StringComparison.OrdinalIgnoreCase) && i + 1 < startupArgs.Length)
                    {
                        pendingAddVpnApp = (startupArgs[i + 1] ?? "").Trim().Trim('"');
                        i++;
                    }
                    else if (a.StartsWith("--add-vpn-app=", StringComparison.OrdinalIgnoreCase))
                    {
                        pendingAddVpnApp = a.Substring("--add-vpn-app=".Length).Trim().Trim('"');
                    }
                }
            }
            DoubleBuffered = true;
            Text = AppName + " v" + AppVersion;
            ShowIcon = true;
            ShowInTaskbar = true;
            Size = new Size(1220, 790);
            MinimumSize = new Size(1020, 680);
            StartPosition = FormStartPosition.CenterScreen;
            Font = new Font("Segoe UI", 9.2f);
            KeyPreview = true;
            KeyDown += (s, e) =>
            {
                if (e.KeyCode == Keys.Space && !(ActiveControl is TextBoxBase) && !(ActiveControl is ComboBox))
                {
                    if (!isSpacePanHeld)
                    {
                        isSpacePanHeld = true;
                        if (netMapCanvas != null) { netMapCanvas.SpaceHeld = true; netMapCanvas.Cursor = Cursors.SizeAll; }
                        if (topoCanvas != null) { topoCanvas.SpaceHeld = true; topoCanvas.Cursor = Cursors.SizeAll; }
                    }
                    e.SuppressKeyPress = true;
                }
            };
            KeyUp += (s, e) =>
            {
                if (e.KeyCode == Keys.Space)
                {
                    isSpacePanHeld = false;
                    if (netMapCanvas != null) { netMapCanvas.SpaceHeld = false; netMapCanvas.Cursor = Cursors.Default; }
                    if (topoCanvas != null) { topoCanvas.SpaceHeld = false; topoCanvas.Cursor = Cursors.Default; }
                }
            };
            Deactivate += (s, e) =>
            {
                isSpacePanHeld = false;
                if (netMapCanvas != null) { netMapCanvas.SpaceHeld = false; netMapCanvas.Cursor = Cursors.Default; }
                if (topoCanvas != null) { topoCanvas.SpaceHeld = false; topoCanvas.Cursor = Cursors.Default; }
            };
            FormClosing += (s, e) =>
            {
                if (!exitConfirmed && e.CloseReason == CloseReason.UserClosing)
                {
                    int choice = ShowExitCountdownDialog();
                    if (choice == 0)
                    {
                        e.Cancel = true;
                        return;
                    }
                    exitConfirmed = true;
                    if (choice == 2)
                    {
                        hsActive = false;
                        SaveSettings();
                        if (topoLiveTimer != null)
                        {
                            topoLiveTimer.Stop();
                            topoLiveTimer.Dispose();
                            topoLiveTimer = null;
                        }
                        return;
                    }
                }
                exitConfirmed = true;
                RollbackHotspotOnExit();
                StopTorAndRestoreProxy();
                SaveSettings();
                if (topoLiveTimer != null)
                {
                    topoLiveTimer.Stop();
                    topoLiveTimer.Dispose();
                    topoLiveTimer = null;
                }
            };

            appTip = new ToolTip { AutoPopDelay = 8000, InitialDelay = 280, ReshowDelay = 120, ShowAlways = true };
            LoadAppLogo();
            LoadProfiles();
            LoadSettings();
            BuildShell();
            BuildNetworkView();
            BuildPrintersView();
            BuildDevicesView();
            BuildRouterView();
            BuildVpnView();
            BuildHotspotView();
            BuildSpeedTestView();
            BuildScriptView();
            BuildTopologyView();
            BuildSettingsView();
            BuildUpdatesView();

            ApplyRestoredSettingsToControls();
            ApplyTheme();
            ApplyLanguage();
            SwitchSection(activeSection);
            SwitchNetworkTab(activeNetworkTab);
            SwitchAboutTab(activeAboutTab);
            UpdateIpModeUI();
            UpdateOsButtons();
            UpdateSubnetLabel();
            RefreshPrintersGrid();
            RefreshTopology();
            RefreshScript();
            RefreshRouterScript();
            AppendLog(AppName + " v" + AppVersion + " — " + AppAuthor);
            if (!hasSavedSettings) DetectActiveNetwork(true);
            if (!string.IsNullOrEmpty(pendingAddVpnApp))
            {
                HandleContextMenuAddVpnApp(pendingAddVpnApp);
            }
            else if (launchMinimized)
            {
                WindowState = FormWindowState.Minimized;
            }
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

            Label lblBrand = new Label { Text = AppName, Font = new Font("Segoe UI", 9.3f, FontStyle.Bold), Location = new Point(58, 17), Size = new Size(190, 20), AutoSize = false, TextAlign = ContentAlignment.MiddleLeft, Tag = "title" };
            lblBrandSub = new Label { Text = "v" + AppVersion + " · Portable", Font = new Font("Consolas", 8f), Location = new Point(59, 38), AutoSize = true, Tag = "accent" };
            Label lblAuthorSide = new Label { Text = AppAuthor, Font = new Font("Segoe UI", 7.4f), Location = new Point(18, 58), AutoSize = true, Tag = "muted" };
            sidebar.Controls.AddRange(new Control[] { lblBrand, lblBrandSub, lblAuthorSide });

            string[] keys = new string[] { "network", "printers", "devices", "router", "vpn", "hotspot", "speedtest", "script", "settings", "updates" };
            int ny = 80;
            foreach (string k in keys)
            {
                string key = k;
                Button nb = new Button
                {
                    Location = new Point(12, ny),
                    Size = new Size(228, 28),
                    FlatStyle = FlatStyle.Flat,
                    TextAlign = ContentAlignment.MiddleLeft,
                    Padding = new Padding(14, 0, 8, 0),
                    Font = new Font("Segoe UI", 8.8f, FontStyle.Bold),
                    Cursor = Cursors.Hand
                };
                nb.FlatAppearance.BorderSize = 0;
                nb.Paint += (s, e) =>
                {
                    if (activeSection == key)
                    {
                        using (SolidBrush br = new SolidBrush(Color.FromArgb(26, 159, 255)))
                        {
                            e.Graphics.FillRectangle(br, 0, 4, 3, nb.Height - 8);
                        }
                    }
                };
                nb.Click += (s, e) => SwitchSection(key);
                sidebar.Controls.Add(nb);
                navButtons[key] = nb;
                ny += 30;
            }

            // Saved profiles area at bottom
            lblProfilesTitle = new Label { Location = new Point(18, 388), AutoSize = true, Font = new Font("Segoe UI", 8.5f, FontStyle.Bold), Tag = "muted" };
            btnProfSave = new Button { Location = new Point(14, 410), Size = new Size(116, 28), FlatStyle = FlatStyle.Flat, Cursor = Cursors.Hand, Font = new Font("Segoe UI", 8.2f) };
            btnProfSave.Click += (s, e) => SaveCurrentProfile();
            btnProfRename = new Button { Text = "✎", Location = new Point(134, 410), Size = new Size(50, 28), FlatStyle = FlatStyle.Flat, Cursor = Cursors.Hand, Font = new Font("Segoe UI", 9.0f) };
            btnProfRename.Click += (s, e) => RenameSelectedProfile();
            btnProfDel = new Button { Text = "✕", Location = new Point(188, 410), Size = new Size(50, 28), FlatStyle = FlatStyle.Flat, Cursor = Cursors.Hand, Font = new Font("Segoe UI", 8.6f) };
            btnProfDel.Click += (s, e) => DeleteSelectedProfile();

            lstProfiles = new ListBox
            {
                Location = new Point(14, 444),
                Size = new Size(224, 140),
                BorderStyle = BorderStyle.FixedSingle,
                Anchor = AnchorStyles.Top | AnchorStyles.Bottom | AnchorStyles.Left,
                Font = new Font("Segoe UI", 8.6f)
            };
            lstProfiles.DoubleClick += (s, e) => LoadSelectedProfile();
            RefreshProfilesList();
            sidebar.Controls.AddRange(new Control[] { lblProfilesTitle, btnProfSave, btnProfRename, btnProfDel, lstProfiles });

            // Right main area container
            Panel rightHost = new Panel { Dock = DockStyle.Fill };
            Controls.Add(rightHost);
            rightHost.BringToFront();

            // Top header bar
            topBar = new Panel { Dock = DockStyle.Top, Height = 60 };
            rightHost.Controls.Add(topBar);

            lblBreadcrumb = new Label { Location = new Point(24, 20), Size = new Size(460, 22), AutoSize = false, AutoEllipsis = true, Font = new Font("Segoe UI", 9.8f, FontStyle.Bold) };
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

            lblPageTitle = new Label { Location = new Point(24, 14), Size = new Size(560, 30), AutoSize = false, AutoEllipsis = true, Font = new Font("Segoe UI", 16f, FontStyle.Bold), Tag = "title" };
            lblPageSubtitle = new Label { Location = new Point(26, 44), Size = new Size(580, 20), AutoSize = false, AutoEllipsis = true, Font = new Font("Segoe UI", 9.2f), Tag = "muted" };
            lblPageMeta = new Label { Location = new Point(26, 66), Size = new Size(580, 18), AutoSize = false, AutoEllipsis = true, Font = new Font("Consolas", 8.4f), Tag = "accent" };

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
            if (lblBreadcrumb != null)
                lblBreadcrumb.Width = Math.Max(140, btnLangUa.Left - lblBreadcrumb.Left - 14);
        }

        private void LayoutPageHeader()
        {
            int right = pageHeader.ClientSize.Width - 24;
            btnOsMac.Location = new Point(right - btnOsMac.Width, 30);
            btnOsLinux.Location = new Point(btnOsMac.Left - btnOsLinux.Width - 4, 30);
            btnOsWin.Location = new Point(btnOsLinux.Left - btnOsWin.Width - 4, 30);
            int maxTextW = Math.Max(200, btnOsWin.Left - 40);
            if (lblPageTitle != null) lblPageTitle.Width = maxTextW;
            if (lblPageSubtitle != null) lblPageSubtitle.Width = maxTextW;
            if (lblPageMeta != null) lblPageMeta.Width = maxTextW;
        }

        private Panel MakeVerticalSplitter(Action<int> onDragDelta)
        {
            Panel sp = new Panel
            {
                Height = 10,
                Cursor = Cursors.SizeNS,
                BackColor = Color.Transparent
            };
            bool dragging = false;
            bool hovered = false;
            int lastScreenY = 0;
            sp.Paint += (s, e) =>
            {
                e.Graphics.SmoothingMode = SmoothingMode.AntiAlias;
                Color lineCol = (dragging || hovered) ? cAccent : cCardBorder;
                int cw = sp.ClientSize.Width;
                int cy = sp.ClientSize.Height / 2;
                int barW = Math.Min(64, Math.Max(38, cw / 10));
                int bx = (cw - barW) / 2;
                using (Pen p = new Pen(lineCol, dragging ? 2.4f : 1.7f))
                {
                    p.StartCap = LineCap.Round;
                    p.EndCap = LineCap.Round;
                    e.Graphics.DrawLine(p, bx, cy, bx + barW, cy);
                }
                if (dragging || hovered)
                {
                    using (Pen pSoft = new Pen(Color.FromArgb(90, cAccent), 1f))
                    {
                        e.Graphics.DrawLine(pSoft, 10, cy, bx - 10, cy);
                        e.Graphics.DrawLine(pSoft, bx + barW + 10, cy, cw - 10, cy);
                    }
                }
            };
            sp.MouseEnter += (s, e) => { hovered = true; sp.Invalidate(); };
            sp.MouseLeave += (s, e) => { hovered = false; sp.Invalidate(); };
            sp.MouseDown += (s, e) =>
            {
                if (e.Button != MouseButtons.Left) return;
                dragging = true;
                lastScreenY = Control.MousePosition.Y;
                sp.Capture = true;
                sp.Invalidate();
            };
            sp.MouseMove += (s, e) =>
            {
                if (!dragging) return;
                int curY = Control.MousePosition.Y;
                int dy = curY - lastScreenY;
                if (dy != 0)
                {
                    lastScreenY = curY;
                    onDragDelta(dy);
                }
            };
            sp.MouseUp += (s, e) =>
            {
                if (!dragging) return;
                dragging = false;
                sp.Capture = false;
                sp.Invalidate();
            };
            vSplitters.Add(sp);
            return sp;
        }

        private void BuildNetworkView()
        {
            pnlNetwork = new Panel { Dock = DockStyle.Fill };
            contentHost.Controls.Add(pnlNetwork);

            // Isolated top tab bar & dedicated content host so tab pages can never overlap the tab bar
            netTabBar = new Panel { Dock = DockStyle.Top, Height = 44, Padding = new Padding(4, 4, 4, 8) };
            btnNetTabSettings = new Button { Text = "Параметри мережі", Location = new Point(4, 4), Size = new Size(172, 30), FlatStyle = FlatStyle.Flat, Font = new Font("Segoe UI", 8.8f, FontStyle.Bold), Cursor = Cursors.Hand };
            btnNetTabSettings.FlatAppearance.BorderSize = 1;
            btnNetTabSettings.Click += (s, e) => SwitchNetworkTab("settings");

            btnNetTabTopology = new Button { Text = "Топологія і підмережа", Location = new Point(182, 4), Size = new Size(192, 30), FlatStyle = FlatStyle.Flat, Font = new Font("Segoe UI", 8.8f, FontStyle.Bold), Cursor = Cursors.Hand };
            btnNetTabTopology.FlatAppearance.BorderSize = 1;
            btnNetTabTopology.Click += (s, e) => SwitchNetworkTab("topology");
            netTabBar.Controls.AddRange(new Control[] { btnNetTabSettings, btnNetTabTopology });

            netTabHost = new Panel { Dock = DockStyle.Fill };
            pnlNetSettingsBody = new Panel { Dock = DockStyle.Fill, AutoScroll = true };
            netTabHost.Controls.Add(pnlNetSettingsBody);

            pnlNetwork.Controls.Add(netTabHost);
            pnlNetwork.Controls.Add(netTabBar);
            netTabBar.SendToBack();
            netTabHost.BringToFront();

            // Connected devices map card at top of Network tab
            netMapCard = new CardPanel { Location = new Point(4, 4), Size = new Size(884, netMapHeight + 88), Anchor = AnchorStyles.Top | AnchorStyles.Left | AnchorStyles.Right };
            lblNetMapTitle = new Label { Text = "Підключені пристрої мережі (правий клік — IP і папки)", Location = new Point(16, 12), Size = new Size(428, 22), AutoSize = false, AutoEllipsis = true, Font = new Font("Segoe UI", 9.6f, FontStyle.Bold), Tag = "title" };
            cmbNetMapSort = new ComboBox { Location = new Point(456, 9), Size = new Size(184, 24), DropDownStyle = ComboBoxStyle.DropDownList, Font = new Font("Segoe UI", 8.0f), Anchor = AnchorStyles.Top | AnchorStyles.Right };
            cmbNetMapSort.Items.AddRange(new object[] { "За замовч.", "★ Вибрані спочатку", "Відстань: ближче → далі", "Відстань: далі → ближче", "Тип: PC → Printer → Phone", "Тип: Printer → PC → Phone", "Тип: Phone → PC → Printer" });
            cmbNetMapSort.SelectedIndex = 0;
            cmbNetMapSort.SelectedIndexChanged += (s, e) => ApplySortSelection(cmbNetMapSort.SelectedIndex);

            btnNetMapScan = new Button { Text = "Сканувати пристрої", Location = new Point(648, 8), Size = new Size(184, 26), FlatStyle = FlatStyle.Flat, Cursor = Cursors.Hand, Font = new Font("Segoe UI", 8.2f, FontStyle.Bold), Anchor = AnchorStyles.Top | AnchorStyles.Right };
            btnNetMapScan.Click += async (s, e) => { await ScanLanDevicesAsync(true); };
            prgNetMapScan = new ProgressBar { Location = new Point(648, 36), Size = new Size(184, 6), Style = ProgressBarStyle.Continuous, Minimum = 0, Maximum = 100, Value = 0, Visible = false, Anchor = AnchorStyles.Top | AnchorStyles.Right };

            btnNetMapExpand = new Button { Text = "⤢", Location = new Point(840, 8), Size = new Size(28, 26), FlatStyle = FlatStyle.Flat, Cursor = Cursors.Hand, Font = new Font("Segoe UI", 9.5f, FontStyle.Bold), Anchor = AnchorStyles.Top | AnchorStyles.Right };
            btnNetMapExpand.Click += (s, e) => { netMapExpanded = !netMapExpanded; ApplyNetMapExpandedLayout(); };

            netMapScroll = new Panel { Location = new Point(10, 46), Size = new Size(864, netMapHeight), AutoScroll = true, Anchor = AnchorStyles.Top | AnchorStyles.Left | AnchorStyles.Right };
            netMapCanvas = new TopologyCanvas { Location = Point.Empty, Size = new Size(846, netMapHeight - 2) };
            netMapCanvas.ZoomChanged += (z) => { netMapZoom = z; if (trkNetMapZoom != null) trkNetMapZoom.Value = Math.Max(50, Math.Min(200, (int)Math.Round(z * 100))); if (lblNetMapZoom != null) lblNetMapZoom.Text = Math.Round(z * 100) + "%"; SyncCanvas(netMapCanvas); };
            WireTopologyEvents(netMapCanvas);
            netMapScroll.Controls.Add(netMapCanvas);
            netMapScroll.Resize += (s, e) => { if (netMapCanvas != null) SyncCanvas(netMapCanvas); };

            lblNetZoomHint = new Label { Text = "Ctrl+колесо — масштаб · Space+миша — пересування", Location = new Point(16, netMapHeight + 56), Size = new Size(420, 18), AutoSize = false, AutoEllipsis = true, Font = new Font("Segoe UI", 7.8f), Tag = "muted", BackColor = Color.Transparent };
            btnNetMapZoomOut = new Button { Text = "−", Location = new Point(618, netMapHeight + 53), Size = new Size(26, 24), FlatStyle = FlatStyle.Flat, Cursor = Cursors.Hand, Font = new Font("Segoe UI", 9.0f, FontStyle.Bold), Anchor = AnchorStyles.Top | AnchorStyles.Right };
            trkNetMapZoom = new TrackBar { Location = new Point(646, netMapHeight + 53), Size = new Size(124, 26), Minimum = 50, Maximum = 200, Value = 100, SmallChange = 5, LargeChange = 10, TickStyle = TickStyle.None, AutoSize = false, Anchor = AnchorStyles.Top | AnchorStyles.Right };
            btnNetMapZoomIn = new Button { Text = "+", Location = new Point(772, netMapHeight + 53), Size = new Size(26, 24), FlatStyle = FlatStyle.Flat, Cursor = Cursors.Hand, Font = new Font("Segoe UI", 9.0f, FontStyle.Bold), Anchor = AnchorStyles.Top | AnchorStyles.Right };
            lblNetMapZoom = new Label { Text = "100%", Location = new Point(800, netMapHeight + 56), Size = new Size(40, 18), TextAlign = ContentAlignment.MiddleCenter, Font = new Font("Consolas", 7.9f), Tag = "muted", BackColor = Color.Transparent, Anchor = AnchorStyles.Top | AnchorStyles.Right };
            btnNetMapZoomReset = new Button { Text = "1:1", Location = new Point(841, netMapHeight + 53), Size = new Size(32, 24), FlatStyle = FlatStyle.Flat, Cursor = Cursors.Hand, Font = new Font("Segoe UI", 7.4f, FontStyle.Bold), Anchor = AnchorStyles.Top | AnchorStyles.Right };
            trkNetMapZoom.Scroll += (s, e) => SetCanvasZoom(netMapCanvas, ref netMapZoom, trkNetMapZoom.Value / 100.0f, lblNetMapZoom, trkNetMapZoom);
            btnNetMapZoomOut.Click += (s, e) => SetCanvasZoom(netMapCanvas, ref netMapZoom, netMapZoom - 0.1f, lblNetMapZoom, trkNetMapZoom);
            btnNetMapZoomIn.Click += (s, e) => SetCanvasZoom(netMapCanvas, ref netMapZoom, netMapZoom + 0.1f, lblNetMapZoom, trkNetMapZoom);
            btnNetMapZoomReset.Click += (s, e) => SetCanvasZoom(netMapCanvas, ref netMapZoom, 1.0f, lblNetMapZoom, trkNetMapZoom);

            netMapCard.Controls.AddRange(new Control[] { lblNetMapTitle, cmbNetMapSort, btnNetMapScan, prgNetMapScan, btnNetMapExpand, netMapScroll, lblNetZoomHint, btnNetMapZoomOut, trkNetMapZoom, btnNetMapZoomIn, lblNetMapZoom, btnNetMapZoomReset });
            netMapCard.Resize += (s, e) =>
            {
                if (lblNetMapTitle != null && cmbNetMapSort != null)
                    lblNetMapTitle.Width = Math.Max(140, cmbNetMapSort.Left - lblNetMapTitle.Left - 12);
                if (lblNetZoomHint != null && btnNetMapZoomOut != null)
                    lblNetZoomHint.Width = Math.Max(100, btnNetMapZoomOut.Left - lblNetZoomHint.Left - 12);
            };
            pnlNetSettingsBody.Controls.Add(netMapCard);

            splitNetMap = MakeVerticalSplitter((dy) =>
            {
                netMapHeight = Math.Max(140, Math.Min(720, netMapHeight + dy));
                netMapExpanded = netMapHeight >= 440;
                LayoutNetworkSettings();
            });
            splitNetMap.Anchor = AnchorStyles.Top | AnchorStyles.Left | AnchorStyles.Right;
            pnlNetSettingsBody.Controls.Add(splitNetMap);

            // IPv4 card (quick preset template cards removed)
            netCardIpv4 = new CardPanel { Location = new Point(4, 360), Size = new Size(884, 212), Anchor = AnchorStyles.Top | AnchorStyles.Left | AnchorStyles.Right };
            CardPanel cardNet = netCardIpv4;
            pnlNetSettingsBody.Controls.Add(cardNet);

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
            txtWorkgroup = MakeInput("WORKGROUP", 284, 69, 200);
            cardNet.Controls.Add(MakeFieldLabel("Основний DNS", 500, 50));
            txtDns1 = MakeInput("", 500, 69, 174);
            cardNet.Controls.Add(MakeFieldLabel("Резервний DNS", 690, 50));
            txtDns2 = MakeInput("", 690, 69, 174);

            cardNet.Controls.Add(MakeFieldLabel("IPv4-адреса", 18, 108));
            txtIp = MakeInput("", 18, 127, 210);
            cardNet.Controls.Add(MakeFieldLabel("Маска підмережі", 244, 108));
            txtMask = MakeInput("", 244, 127, 175);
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
            txtGw = MakeInput("", 500, 127, 200);

            Button btnDnsCf = MakeMiniBtn("Cloudflare", 710, 127, 76);
            btnDnsCf.Click += (s, e) => { txtDns1.Text = "1.1.1.1"; txtDns2.Text = "1.0.0.1"; RefreshScript(); };
            Button btnDnsG = MakeMiniBtn("Google", 790, 127, 74);
            btnDnsG.Click += (s, e) => { txtDns1.Text = "8.8.8.8"; txtDns2.Text = "8.8.4.4"; RefreshScript(); };

            lblSubnetSummary = new Label { Location = new Point(18, 172), Size = new Size(846, 22), AutoSize = false, AutoEllipsis = true, Font = new Font("Consolas", 8.6f), Tag = "accent", Anchor = AnchorStyles.Top | AnchorStyles.Left | AnchorStyles.Right };
            EventHandler changed = (s, e) => { if (suppressNetEvents) return; UpdateSubnetLabel(); RefreshPageMeta(); RefreshTopology(); RefreshScript(); };
            txtIp.TextChanged += changed;
            txtMask.TextChanged += changed;
            txtGw.TextChanged += changed;
            txtAdapter.TextChanged += changed;
            txtWorkgroup.TextChanged += changed;
            txtDns1.TextChanged += changed;
            txtDns2.TextChanged += changed;

            cardNet.Controls.AddRange(new Control[] { txtAdapter, txtWorkgroup, txtDns1, txtDns2, txtIp, txtMask, cmbCidr, txtGw, btnDnsCf, btnDnsG, lblSubnetSummary });

            // Automatic Actions & Permissions Card (2 responsive columns so text never overlaps at any DPI)
            netCardOpts = new CardPanel { Location = new Point(4, 584), Size = new Size(884, 152), Anchor = AnchorStyles.Top | AnchorStyles.Left | AnchorStyles.Right };
            CardPanel cardOpts = netCardOpts;
            pnlNetSettingsBody.Controls.Add(cardOpts);
            Label lOptTitle = new Label { Text = "Automatic Actions & Permissions", Location = new Point(18, 12), AutoSize = true, Font = new Font("Segoe UI", 10f, FontStyle.Bold), Tag = "title" };
            chkAutoDetect = new ToggleSwitch { Location = new Point(18, 40), Size = new Size(410, 24), AutoSize = false, Checked = true };
            chkPrinterPerms = new ToggleSwitch { Location = new Point(18, 67), Size = new Size(410, 24), AutoSize = false, Checked = true };
            chkPrivateProf = new ToggleSwitch { Location = new Point(18, 94), Size = new Size(410, 24), AutoSize = false, Checked = true };
            chkFirewall = new ToggleSwitch { Location = new Point(18, 121), Size = new Size(410, 24), AutoSize = false, Checked = true };
            chkSpooler = new ToggleSwitch { Location = new Point(448, 40), Size = new Size(410, 24), AutoSize = false, Checked = true };
            chkFlushDns = new ToggleSwitch { Location = new Point(448, 67), Size = new Size(410, 24), AutoSize = false, Checked = true };
            chkVerifyPing = new ToggleSwitch { Location = new Point(448, 94), Size = new Size(410, 24), AutoSize = false, Checked = true };
            chkWinsock = new ToggleSwitch { Location = new Point(448, 121), Size = new Size(410, 24), AutoSize = false, Checked = false };
            cardOpts.Controls.AddRange(new Control[] { lOptTitle, chkAutoDetect, chkPrinterPerms, chkPrivateProf, chkFirewall, chkSpooler, chkFlushDns, chkVerifyPing, chkWinsock });
            cardOpts.Resize += (s, e) => LayoutNetOptsCard();

            // Action Buttons + Log Console with vertical splitter
            btnApplyNet = new Button { Location = new Point(4, 748), Size = new Size(250, 38), FlatStyle = FlatStyle.Flat, Font = new Font("Segoe UI", 9.6f, FontStyle.Bold), Cursor = Cursors.Hand };
            btnApplyNet.FlatAppearance.BorderSize = 0;
            btnApplyNet.Click += async (s, e) => await ApplyAllAsync();

            btnRollbackNet = new Button { Location = new Point(266, 748), Size = new Size(170, 38), FlatStyle = FlatStyle.Flat, Font = new Font("Segoe UI", 9.2f, FontStyle.Bold), Cursor = Cursors.Hand };
            btnRollbackNet.Click += async (s, e) => await RollbackAsync();

            txtNetLog = new TextBox
            {
                Location = new Point(4, 796),
                Size = new Size(884, netLogHeight),
                Multiline = true,
                ReadOnly = true,
                ScrollBars = ScrollBars.Vertical,
                BorderStyle = BorderStyle.FixedSingle,
                Font = new Font("Consolas", 8.6f),
                Anchor = AnchorStyles.Top | AnchorStyles.Left | AnchorStyles.Right
            };
            splitNetLog = MakeVerticalSplitter((dy) =>
            {
                netLogHeight = Math.Max(80, Math.Min(480, netLogHeight + dy));
                LayoutNetworkSettings();
            });
            splitNetLog.Anchor = AnchorStyles.Top | AnchorStyles.Left | AnchorStyles.Right;
            pnlNetSettingsBody.Controls.AddRange(new Control[] { btnApplyNet, btnRollbackNet, txtNetLog, splitNetLog });
            pnlNetSettingsBody.Resize += (s, e) => LayoutNetworkSettings();
            LayoutNetOptsCard();
            LayoutNetworkSettings();
            UpdateIpModeUI();
        }

        private void LayoutNetOptsCard()
        {
            if (netCardOpts == null || chkAutoDetect == null) return;
            int colW = Math.Max(220, (netCardOpts.ClientSize.Width - 52) / 2);
            int rightX = 18 + colW + 16;
            CheckBox[] lefts = new CheckBox[] { chkAutoDetect, chkPrinterPerms, chkPrivateProf, chkFirewall };
            CheckBox[] rights = new CheckBox[] { chkSpooler, chkFlushDns, chkVerifyPing, chkWinsock };
            for (int i = 0; i < 4; i++)
            {
                lefts[i].Left = 18;
                lefts[i].Width = colW;
                rights[i].Left = rightX;
                rights[i].Width = colW;
            }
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

            lblPrinterCount = new Label { Location = new Point(544, 14), Size = new Size(68, 20), AutoSize = false, AutoEllipsis = true, Font = new Font("Segoe UI", 8.6f), Tag = "muted" };
            btnScanPrinters = new Button { Location = new Point(620, 6), Size = new Size(140, 28), FlatStyle = FlatStyle.Flat, Font = new Font("Segoe UI", 8.5f, FontStyle.Bold), Cursor = Cursors.Hand, Anchor = AnchorStyles.Top | AnchorStyles.Right };
            btnScanPrinters.Click += async (s, e) => await ScanPrintersAsync();
            prgScanPrinters = new ProgressBar { Location = new Point(620, 36), Size = new Size(140, 6), Style = ProgressBarStyle.Continuous, Minimum = 0, Maximum = 100, Value = 0, Visible = false, Anchor = AnchorStyles.Top | AnchorStyles.Right };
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
            pnlPrinters.Controls.AddRange(new Control[] { lblPrinterCount, btnScanPrinters, prgScanPrinters, btnAddPrinter });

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
            gridPrinters.RowTemplate.Height = 28;
            gridPrinters.Columns.Add(new DataGridViewCheckBoxColumn { Name = "Enabled", HeaderText = "On", FillWeight = 12 });
            gridPrinters.Columns.Add(new DataGridViewTextBoxColumn { Name = "Name", HeaderText = "Printer", ReadOnly = true, FillWeight = 32 });
            gridPrinters.Columns.Add(new DataGridViewTextBoxColumn { Name = "Address", HeaderText = "Address / Port", ReadOnly = true, FillWeight = 22 });
            gridPrinters.Columns.Add(new DataGridViewTextBoxColumn { Name = "Proto", HeaderText = "Protocol", ReadOnly = true, FillWeight = 12 });
            gridPrinters.Columns.Add(new DataGridViewTextBoxColumn { Name = "Driver", HeaderText = "Driver", ReadOnly = true, FillWeight = 28 });
            gridPrinters.CellPainting += (s, e) =>
            {
                if (e.RowIndex < 0 || e.ColumnIndex != 0) return;
                e.PaintBackground(e.ClipBounds, true);
                bool on = false;
                try { on = Convert.ToBoolean(e.FormattedValue); } catch { }
                int tw = 32, th = 16;
                int tx = e.CellBounds.X + (e.CellBounds.Width - tw) / 2;
                int ty = e.CellBounds.Y + (e.CellBounds.Height - th) / 2;
                e.Graphics.SmoothingMode = SmoothingMode.AntiAlias;
                Color trk = on ? Color.FromArgb(26, 159, 255) : (darkMode ? Color.FromArgb(52, 76, 98) : Color.FromArgb(182, 198, 212));
                using (GraphicsPath gp = new GraphicsPath())
                {
                    gp.AddArc(tx, ty, th, th, 90, 180);
                    gp.AddArc(tx + tw - th, ty, th, th, 270, 180);
                    gp.CloseFigure();
                    using (SolidBrush br = new SolidBrush(trk)) e.Graphics.FillPath(br, gp);
                }
                int ks = th - 4;
                int kx = on ? (tx + tw - ks - 2) : (tx + 2);
                using (SolidBrush kb = new SolidBrush(Color.White)) e.Graphics.FillEllipse(kb, kx, ty + 2, ks, ks);
                e.Handled = true;
            };
            gridPrinters.CellContentClick += (s, e) =>
            {
                if (e.RowIndex >= 0 && e.ColumnIndex == 0)
                {
                    gridPrinters.CommitEdit(DataGridViewDataErrorContexts.Commit);
                    PrinterEntry pe = gridPrinters.Rows[e.RowIndex].Tag as PrinterEntry;
                    if (pe != null)
                    {
                        pe.Enabled = Convert.ToBoolean(gridPrinters.Rows[e.RowIndex].Cells[0].Value);
                        gridPrinters.InvalidateCell(0, e.RowIndex);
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
            devScanCard = new CardPanel { Location = new Point(4, 4), Size = new Size(884, 62), Anchor = AnchorStyles.Top | AnchorStyles.Left | AnchorStyles.Right };
            Label lPref = MakeFieldLabel("Subnet (/24):", 16, 22);
            txtScanPrefix = MakeInput("", 98, 18, 120);
            btnScanLan = new Button { Location = new Point(228, 12), Size = new Size(176, 30), FlatStyle = FlatStyle.Flat, Font = new Font("Segoe UI", 8.6f, FontStyle.Bold), Cursor = Cursors.Hand };
            btnScanLan.FlatAppearance.BorderSize = 0;
            btnScanLan.Click += async (s, e) => await ScanLanDevicesAsync(false);
            prgScanLan = new ProgressBar { Location = new Point(228, 45), Size = new Size(176, 6), Style = ProgressBarStyle.Continuous, Minimum = 0, Maximum = 100, Value = 0, Visible = false };

            btnDevAddPrinter = new Button { Location = new Point(414, 15), Size = new Size(140, 32), FlatStyle = FlatStyle.Flat, Font = new Font("Segoe UI", 8.2f, FontStyle.Bold), Cursor = Cursors.Hand };
            btnDevAddPrinter.Click += (s, e) => AddSelectedDeviceAsPrinter();

            btnDevOpenWeb = new Button { Location = new Point(562, 15), Size = new Size(110, 32), FlatStyle = FlatStyle.Flat, Font = new Font("Segoe UI", 8.2f, FontStyle.Bold), Cursor = Cursors.Hand };
            btnDevOpenWeb.Click += (s, e) => OpenSelectedDeviceWeb();

            txtDevStatus = new TextBox { Location = new Point(682, 19), Size = new Size(188, 24), ReadOnly = true, BorderStyle = BorderStyle.FixedSingle, Font = new Font("Consolas", 8f), Anchor = AnchorStyles.Top | AnchorStyles.Left | AnchorStyles.Right };
            devScanCard.Controls.AddRange(new Control[] { lPref, txtScanPrefix, btnScanLan, prgScanLan, btnDevAddPrinter, btnDevOpenWeb, txtDevStatus });
            pnlDevices.Controls.Add(devScanCard);

            // Connected LAN devices grid
            gridDevices = new DataGridView
            {
                Location = new Point(4, 76),
                Size = new Size(884, devGridHeight),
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

            // Vertical splitter between LAN devices table and shared folders browser
            splitDevGrid = MakeVerticalSplitter((dy) =>
            {
                devGridHeight = Math.Max(96, Math.Min(540, devGridHeight + dy));
                LayoutDevicesSection();
            });
            splitDevGrid.Anchor = AnchorStyles.Top | AnchorStyles.Left | AnchorStyles.Right;
            pnlDevices.Controls.Add(splitDevGrid);

            // Network Shares & File Browser card
            devShareBar = new CardPanel { Location = new Point(4, 286), Size = new Size(884, 48), Anchor = AnchorStyles.Top | AnchorStyles.Left | AnchorStyles.Right };
            Label lSh = MakeFieldLabel("Host / IP:", 16, 15);
            txtShareHost = MakeInput(txtGw.Text.Trim(), 78, 11, 148);
            btnListShares = new Button { Location = new Point(236, 9), Size = new Size(160, 30), FlatStyle = FlatStyle.Flat, Font = new Font("Segoe UI", 8.2f, FontStyle.Bold), Cursor = Cursors.Hand };
            btnListShares.FlatAppearance.BorderSize = 0;
            btnListShares.Click += async (s, e) => await ScanHostSharesAsync(txtShareHost.Text.Trim());
            btnBrowseUp = MakeMiniBtn("..", 406, 10, 44);
            btnBrowseUp.Click += (s, e) => BrowseShareUp();
            txtCurrentPath = MakeInput("", 456, 11, 224);
            txtCurrentPath.ReadOnly = true;
            txtCurrentPath.Anchor = AnchorStyles.Top | AnchorStyles.Left | AnchorStyles.Right;
            btnOpenExplorer = new Button { Location = new Point(688, 9), Size = new Size(106, 30), FlatStyle = FlatStyle.Flat, Font = new Font("Segoe UI", 8.1f, FontStyle.Bold), Cursor = Cursors.Hand, Anchor = AnchorStyles.Top | AnchorStyles.Right };
            btnOpenExplorer.Click += (s, e) => OpenCurrentPathInExplorer();
            btnCopyUnc = new Button { Location = new Point(800, 9), Size = new Size(74, 30), FlatStyle = FlatStyle.Flat, Font = new Font("Segoe UI", 8.1f, FontStyle.Bold), Cursor = Cursors.Hand, Anchor = AnchorStyles.Top | AnchorStyles.Right };
            btnCopyUnc.Click += (s, e) => { if (!string.IsNullOrEmpty(txtCurrentPath.Text)) Clipboard.SetText(txtCurrentPath.Text); };
            devShareBar.Controls.AddRange(new Control[] { lSh, txtShareHost, btnListShares, btnBrowseUp, txtCurrentPath, btnOpenExplorer, btnCopyUnc });
            devShareBar.Resize += (s, e) =>
            {
                if (txtCurrentPath != null && btnOpenExplorer != null)
                    txtCurrentPath.Width = Math.Max(80, btnOpenExplorer.Left - txtCurrentPath.Left - 8);
            };
            pnlDevices.Controls.Add(devShareBar);

            // Split view: accessible shares list + live file browser grid
            lstShares = new ListBox
            {
                Location = new Point(4, 342),
                Size = new Size(256, 220),
                BorderStyle = BorderStyle.FixedSingle,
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
                Location = new Point(268, 342),
                Size = new Size(620, 220),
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
            gridFiles.Columns.Add(new DataGridViewTextBoxColumn { Name = "Name", HeaderText = "Name", FillWeight = 46 });
            gridFiles.Columns.Add(new DataGridViewTextBoxColumn { Name = "Size", HeaderText = "Size", FillWeight = 20 });
            gridFiles.Columns.Add(new DataGridViewTextBoxColumn { Name = "Modified", HeaderText = "Modified", FillWeight = 28 });
            gridFiles.DoubleClick += (s, e) => OpenSelectedFileOrFolder();
            pnlDevices.Controls.Add(gridFiles);

            pnlDevices.Resize += (s, e) => LayoutDevicesSection();
            LayoutDevicesSection();
        }

        private void BuildRouterView()
        {
            pnlRouter = new Panel { Dock = DockStyle.Fill, AutoScroll = true };
            contentHost.Controls.Add(pnlRouter);

            // Credential Gate Card (Router settings remain locked until login & password entered)
            routerAuthCard = new CardPanel { Location = new Point(4, 4), Size = new Size(884, 128), Anchor = AnchorStyles.Top | AnchorStyles.Left | AnchorStyles.Right };
            CardPanel authCard = routerAuthCard;
            Label lAuthTitle = new Label { Text = "Router Authentication (in-memory only)", Location = new Point(18, 12), AutoSize = true, Font = new Font("Segoe UI", 10f, FontStyle.Bold), Tag = "title" };
            authCard.Controls.Add(lAuthTitle);

            authCard.Controls.Add(MakeFieldLabel("Router IP", 18, 38));
            txtRouterIp = MakeInput(txtGw.Text.Trim(), 18, 56, 152);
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

            lblRouterStatus = new Label { Location = new Point(676, 94), Size = new Size(196, 22), AutoSize = false, AutoEllipsis = true, Font = new Font("Segoe UI", 8.2f), Tag = "accent", Anchor = AnchorStyles.Top | AnchorStyles.Left | AnchorStyles.Right };

            authCard.Controls.AddRange(new Control[] { txtRouterIp, cmbRouterProto, txtRouterPort, cmbRouterVendor, txtRouterLogin, txtRouterPass, btnRouterUnlock, btnRouterLock, btnRouterTest, btnRouterWeb, lblRouterStatus });
            pnlRouter.Controls.Add(authCard);

            // Locked settings container (sized cleanly via LayoutRouterSection)
            pnlRouterLockedBody = new Panel { Location = new Point(4, 140), Size = new Size(884, 460), Anchor = AnchorStyles.Top | AnchorStyles.Left | AnchorStyles.Right, Enabled = false };
            pnlRouter.Controls.Add(pnlRouterLockedBody);

            routerCfgCard = new CardPanel { Location = new Point(0, 0), Size = new Size(884, 212), Anchor = AnchorStyles.Top | AnchorStyles.Left | AnchorStyles.Right };
            CardPanel cfgCard = routerCfgCard;
            Label lCfg = new Label { Text = "Wi-Fi, LAN, DHCP & Security", Location = new Point(18, 12), AutoSize = true, Font = new Font("Segoe UI", 10f, FontStyle.Bold), Tag = "title" };
            cfgCard.Controls.Add(lCfg);

            cfgCard.Controls.Add(MakeFieldLabel("SSID 2.4 GHz", 18, 38));
            txtRwSsid24 = MakeInput("", 18, 56, 196);
            cfgCard.Controls.Add(MakeFieldLabel("SSID 5 GHz", 226, 38));
            txtRwSsid5 = MakeInput("", 226, 56, 196);
            cfgCard.Controls.Add(MakeFieldLabel("Security", 434, 38));
            cmbRouterSec = new ComboBox { DropDownStyle = ComboBoxStyle.DropDownList, Location = new Point(434, 56), Size = new Size(146, 26) };
            cmbRouterSec.Items.AddRange(new object[] { "WPA2+WPA3", "WPA3-SAE", "WPA2-PSK" });
            cmbRouterSec.SelectedIndex = 0;
            cfgCard.Controls.Add(MakeFieldLabel("New Wi-Fi Password", 592, 38));
            txtRwWifiPass = MakeInput("", 592, 56, 268);
            txtRwWifiPass.UseSystemPasswordChar = true;

            cfgCard.Controls.Add(MakeFieldLabel("LAN IP", 18, 92));
            txtRwLanIp = MakeInput("", 18, 110, 146);
            cfgCard.Controls.Add(MakeFieldLabel("LAN Mask", 176, 92));
            txtRwLanMask = MakeInput("", 176, 110, 146);
            cfgCard.Controls.Add(MakeFieldLabel("DHCP Start", 334, 92));
            txtRwDhcpStart = MakeInput("", 334, 110, 132);
            cfgCard.Controls.Add(MakeFieldLabel("DHCP End", 478, 92));
            txtRwDhcpEnd = MakeInput("", 478, 110, 132);
            cfgCard.Controls.Add(MakeFieldLabel("DNS 1", 622, 92));
            txtRwDns1 = MakeInput("", 622, 110, 114);
            cfgCard.Controls.Add(MakeFieldLabel("DNS 2", 746, 92));
            txtRwDns2 = MakeInput("", 746, 110, 114);

            chkRwDhcp = new ToggleSwitch { Location = new Point(18, 146), AutoSize = true, Checked = true, Text = "Enable DHCP" };
            chkRwUpnp = new ToggleSwitch { Location = new Point(176, 146), AutoSize = true, Checked = false, Text = "Enable UPnP" };
            chkRwRemote = new ToggleSwitch { Location = new Point(328, 146), AutoSize = true, Checked = false, Text = "Allow remote admin" };
            chkRwHideSsid = new ToggleSwitch { Location = new Point(522, 146), AutoSize = true, Checked = false, Text = "Hide SSID" };
            chkRwIncludePass = new ToggleSwitch { Location = new Point(18, 176), AutoSize = true, Checked = false, Text = "Include passwords when copying/saving script" };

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
                Size = new Size(884, routerScriptHeight),
                Multiline = true,
                ReadOnly = true,
                ScrollBars = ScrollBars.Both,
                WordWrap = false,
                BorderStyle = BorderStyle.FixedSingle,
                Font = new Font("Consolas", 8.8f),
                BackColor = Color.FromArgb(16, 24, 34),
                ForeColor = Color.FromArgb(209, 224, 238),
                Anchor = AnchorStyles.Top | AnchorStyles.Left | AnchorStyles.Right
            };
            splitRouterScript = MakeVerticalSplitter((dy) =>
            {
                routerScriptHeight = Math.Max(110, Math.Min(560, routerScriptHeight + dy));
                LayoutRouterSection();
            });
            splitRouterScript.Anchor = AnchorStyles.Top | AnchorStyles.Left | AnchorStyles.Right;
            pnlRouterLockedBody.Controls.AddRange(new Control[] { btnRouterCopy, btnRouterSave, txtRouterScript, splitRouterScript });
            pnlRouter.Resize += (s, e) => LayoutRouterSection();
            LayoutRouterSection();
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
            pnlTopology = new Panel { Dock = DockStyle.Fill, AutoScroll = true, Visible = false };
            netTabHost.Controls.Add(pnlTopology);

            // Two-row Ping toolbar (zero overlap): Row 1 Ping/Live/Sort/Expand; Row 2 Hide IP / VPN / Status
            CardPanel pingBar = new CardPanel { Location = new Point(4, 4), Size = new Size(884, 84), Anchor = AnchorStyles.Top | AnchorStyles.Left | AnchorStyles.Right };
            btnTopoPingAll = new Button { Location = new Point(14, 10), Size = new Size(102, 28), FlatStyle = FlatStyle.Flat, Font = new Font("Segoe UI", 8.1f, FontStyle.Bold), Cursor = Cursors.Hand };
            btnTopoPingAll.FlatAppearance.BorderSize = 0;
            btnTopoPingAll.Click += async (s, e) => await PingAllTopologyAsync();
            prgTopoPing = new ProgressBar { Location = new Point(14, 40), Size = new Size(102, 4), Style = ProgressBarStyle.Continuous, Minimum = 0, Maximum = 100, Value = 0, Visible = false };

            btnTopoLiveAll = new Button { Location = new Point(122, 10), Size = new Size(98, 28), FlatStyle = FlatStyle.Flat, Font = new Font("Segoe UI", 8.0f, FontStyle.Bold), Cursor = Cursors.Hand };
            btnTopoLiveAll.FlatAppearance.BorderSize = 1;
            btnTopoLiveAll.Click += (s, e) => ToggleLivePingAll();

            txtTopoPingIp = MakeInput("", 228, 12, 118);
            txtTopoPingIp.TextChanged += (s, e) => UpdateLivePingButtons();
            btnTopoPingOne = MakeMiniBtn("Ping IP", 352, 11, 66);
            btnTopoPingOne.Height = 27;
            btnTopoPingOne.Click += async (s, e) => await PingSingleDeviceAsync(txtTopoPingIp.Text.Trim(), true);

            btnTopoLiveOne = new Button { Location = new Point(424, 10), Size = new Size(86, 28), FlatStyle = FlatStyle.Flat, Font = new Font("Segoe UI", 8.0f, FontStyle.Bold), Cursor = Cursors.Hand };
            btnTopoLiveOne.FlatAppearance.BorderSize = 1;
            btnTopoLiveOne.Click += (s, e) => ToggleLivePingIp(txtTopoPingIp.Text.Trim());

            cmbTopoSort = new ComboBox { Location = new Point(648, 12), Size = new Size(184, 24), DropDownStyle = ComboBoxStyle.DropDownList, Font = new Font("Segoe UI", 8.0f), Anchor = AnchorStyles.Top | AnchorStyles.Right };
            cmbTopoSort.Items.AddRange(new object[] { "За замовч.", "★ Вибрані спочатку", "Відстань: ближче → далі", "Відстань: далі → ближче", "Тип: PC → Printer → Phone", "Тип: Printer → PC → Phone", "Тип: Phone → PC → Printer" });
            cmbTopoSort.SelectedIndex = 0;
            cmbTopoSort.SelectedIndexChanged += (s, e) => ApplySortSelection(cmbTopoSort.SelectedIndex);

            btnTopoExpand = new Button { Text = "⤢", Location = new Point(840, 11), Size = new Size(28, 26), FlatStyle = FlatStyle.Flat, Cursor = Cursors.Hand, Font = new Font("Segoe UI", 9.5f, FontStyle.Bold), Anchor = AnchorStyles.Top | AnchorStyles.Right };
            btnTopoExpand.Click += (s, e) => { topoExpanded = !topoExpanded; ApplyTopoExpandedLayout(); };

            btnTopoHideId = new Button { Location = new Point(14, 48), Size = new Size(128, 26), FlatStyle = FlatStyle.Flat, Font = new Font("Segoe UI", 7.9f, FontStyle.Bold), Cursor = Cursors.Hand };
            btnTopoHideId.FlatAppearance.BorderSize = 1;
            btnTopoHideId.Click += (s, e) => ToggleHideLocalIdentity();

            btnTopoVpn = new Button { Location = new Point(148, 48), Size = new Size(102, 26), FlatStyle = FlatStyle.Flat, Font = new Font("Segoe UI", 7.9f, FontStyle.Bold), Cursor = Cursors.Hand };
            btnTopoVpn.FlatAppearance.BorderSize = 1;
            btnTopoVpn.Click += (s, e) => SwitchSection("vpn");

            lblTopoPingStatus = new Label { Location = new Point(260, 52), Size = new Size(608, 20), AutoSize = false, AutoEllipsis = true, Font = new Font("Segoe UI", 8.1f), Tag = "muted", Anchor = AnchorStyles.Top | AnchorStyles.Left | AnchorStyles.Right };

            pingBar.Controls.AddRange(new Control[] { btnTopoPingAll, prgTopoPing, btnTopoLiveAll, txtTopoPingIp, btnTopoPingOne, btnTopoLiveOne, btnTopoHideId, btnTopoVpn, lblTopoPingStatus, cmbTopoSort, btnTopoExpand });
            pnlTopology.Controls.Add(pingBar);

            topoLiveTimer = new System.Windows.Forms.Timer { Interval = 1500 };
            topoLiveTimer.Tick += async (s, e) => await RunLivePingTickAsync();

            topoScroll = new Panel { Location = new Point(4, 72), Size = new Size(884, topoMapHeight), AutoScroll = true, Anchor = AnchorStyles.Top | AnchorStyles.Left | AnchorStyles.Right };
            topoCanvas = new TopologyCanvas { Location = Point.Empty, Size = new Size(866, topoMapHeight - 2) };
            topoCanvas.ZoomChanged += (z) => { topoZoom = z; if (trkTopoZoom != null) trkTopoZoom.Value = Math.Max(50, Math.Min(200, (int)Math.Round(z * 100))); if (lblTopoZoom != null) lblTopoZoom.Text = Math.Round(z * 100) + "%"; SyncCanvas(topoCanvas); };
            WireTopologyEvents(topoCanvas);
            topoScroll.Controls.Add(topoCanvas);
            topoScroll.Resize += (s, e) => { if (topoCanvas != null) SyncCanvas(topoCanvas); };
            pnlTopology.Controls.Add(topoScroll);

            topoZoomBarCard = new CardPanel { Location = new Point(4, 322), Size = new Size(884, 30), Anchor = AnchorStyles.Top | AnchorStyles.Left | AnchorStyles.Right };
            lblTopoZoomHint = new Label { Text = "Ctrl+колесо — масштаб · Space+миша — пересування", Location = new Point(12, 7), Size = new Size(420, 18), AutoSize = false, AutoEllipsis = true, Font = new Font("Segoe UI", 7.8f), Tag = "muted", BackColor = Color.Transparent };
            btnTopoZoomOut = new Button { Text = "−", Location = new Point(618, 3), Size = new Size(26, 23), FlatStyle = FlatStyle.Flat, Cursor = Cursors.Hand, Font = new Font("Segoe UI", 9.0f, FontStyle.Bold), Anchor = AnchorStyles.Top | AnchorStyles.Right };
            trkTopoZoom = new TrackBar { Location = new Point(646, 3), Size = new Size(124, 24), Minimum = 50, Maximum = 200, Value = 100, SmallChange = 5, LargeChange = 10, TickStyle = TickStyle.None, AutoSize = false, Anchor = AnchorStyles.Top | AnchorStyles.Right };
            btnTopoZoomIn = new Button { Text = "+", Location = new Point(772, 3), Size = new Size(26, 23), FlatStyle = FlatStyle.Flat, Cursor = Cursors.Hand, Font = new Font("Segoe UI", 9.0f, FontStyle.Bold), Anchor = AnchorStyles.Top | AnchorStyles.Right };
            lblTopoZoom = new Label { Text = "100%", Location = new Point(800, 6), Size = new Size(40, 18), TextAlign = ContentAlignment.MiddleCenter, Font = new Font("Consolas", 7.9f), Tag = "muted", BackColor = Color.Transparent, Anchor = AnchorStyles.Top | AnchorStyles.Right };
            btnTopoZoomReset = new Button { Text = "1:1", Location = new Point(841, 3), Size = new Size(34, 23), FlatStyle = FlatStyle.Flat, Cursor = Cursors.Hand, Font = new Font("Segoe UI", 7.4f, FontStyle.Bold), Anchor = AnchorStyles.Top | AnchorStyles.Right };
            trkTopoZoom.Scroll += (s, e) => SetCanvasZoom(topoCanvas, ref topoZoom, trkTopoZoom.Value / 100.0f, lblTopoZoom, trkTopoZoom);
            btnTopoZoomOut.Click += (s, e) => SetCanvasZoom(topoCanvas, ref topoZoom, topoZoom - 0.1f, lblTopoZoom, trkTopoZoom);
            btnTopoZoomIn.Click += (s, e) => SetCanvasZoom(topoCanvas, ref topoZoom, topoZoom + 0.1f, lblTopoZoom, trkTopoZoom);
            btnTopoZoomReset.Click += (s, e) => SetCanvasZoom(topoCanvas, ref topoZoom, 1.0f, lblTopoZoom, trkTopoZoom);
            topoZoomBarCard.Controls.AddRange(new Control[] { lblTopoZoomHint, btnTopoZoomOut, trkTopoZoom, btnTopoZoomIn, lblTopoZoom, btnTopoZoomReset });
            topoZoomBarCard.Resize += (s, e) =>
            {
                if (lblTopoZoomHint != null && btnTopoZoomOut != null)
                    lblTopoZoomHint.Width = Math.Max(100, btnTopoZoomOut.Left - lblTopoZoomHint.Left - 12);
            };
            pnlTopology.Controls.Add(topoZoomBarCard);

            splitTopoMap = MakeVerticalSplitter((dy) =>
            {
                topoMapHeight = Math.Max(140, Math.Min(720, topoMapHeight + dy));
                topoExpanded = topoMapHeight >= 440;
                LayoutTopologySection();
            });
            splitTopoMap.Anchor = AnchorStyles.Top | AnchorStyles.Left | AnchorStyles.Right;
            pnlTopology.Controls.Add(splitTopoMap);

            // Devices RTT & approximate distance table
            gridTopoDevices = new DataGridView
            {
                Location = new Point(4, 364),
                Size = new Size(884, topoGridHeight),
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
            gridTopoDevices.Columns.Add(new DataGridViewTextBoxColumn { Name = "Device", HeaderText = "Пристрій", FillWeight = 24 });
            gridTopoDevices.Columns.Add(new DataGridViewTextBoxColumn { Name = "Ip", HeaderText = "IP", FillWeight = 18 });
            gridTopoDevices.Columns.Add(new DataGridViewTextBoxColumn { Name = "Type", HeaderText = "Тип", FillWeight = 14 });
            gridTopoDevices.Columns.Add(new DataGridViewTextBoxColumn { Name = "Rtt", HeaderText = "RTT (ms)", FillWeight = 12 });
            gridTopoDevices.Columns.Add(new DataGridViewTextBoxColumn { Name = "Dist", HeaderText = "≈ Відстань", FillWeight = 17 });
            gridTopoDevices.Columns.Add(new DataGridViewTextBoxColumn { Name = "Status", HeaderText = "Статус", FillWeight = 15 });
            gridTopoDevices.CellDoubleClick += async (s, e) =>
            {
                if (e.RowIndex < 0) return;
                string rip = Convert.ToString(gridTopoDevices.Rows[e.RowIndex].Cells["Ip"].Value ?? "").Trim();
                if (!string.IsNullOrEmpty(rip)) { txtTopoPingIp.Text = rip; await PingSingleDeviceAsync(rip, false); }
            };
            gridTopoDevices.CellMouseDown += (s, e) =>
            {
                if (e.Button != MouseButtons.Right || e.RowIndex < 0) return;
                gridTopoDevices.ClearSelection();
                gridTopoDevices.Rows[e.RowIndex].Selected = true;
                string rip = Convert.ToString(gridTopoDevices.Rows[e.RowIndex].Cells["Ip"].Value ?? "").Trim();
                string rKey = ResolveTopoDeviceKey(rip, Convert.ToString(gridTopoDevices.Rows[e.RowIndex].Cells["Type"].Value ?? ""));
                string rDef = Convert.ToString(gridTopoDevices.Rows[e.RowIndex].Cells["Device"].Value ?? "").Replace("★ ", "");
                if (string.IsNullOrEmpty(rip)) return;
                txtTopoPingIp.Text = rip;
                ContextMenuStrip menu = new ContextMenuStrip();
                bool isFav = favoriteDevices.Contains(rKey);
                ToolStripMenuItem miFav = new ToolStripMenuItem(isFav
                    ? (isEn ? "☆ Remove from favorites" : "☆ Прибрати з вибраних")
                    : (isEn ? "★ Add to favorites" : "★ Додати у вибрані"));
                miFav.Click += (ms, me) => ToggleDeviceFavorite(rKey);
                ToolStripMenuItem miRen = new ToolStripMenuItem(isEn ? "✎ Rename device..." : "✎ Перейменувати пристрій...");
                miRen.Click += (ms, me) => PromptRenameDevice(rKey, rDef);
                bool isRowLive = topoLiveIps.Contains(rip);
                ToolStripMenuItem miLive = new ToolStripMenuItem(isRowLive
                    ? (isEn ? "Stop Live Ping (" + rip + ")" : "Зупинити Live Ping (" + rip + ")")
                    : (isEn ? "Start Live Ping (" + rip + ")" : "Запустити Live Ping (" + rip + ")"));
                miLive.Click += (ms, me) => ToggleLivePingIp(rip);
                ToolStripMenuItem miOnce = new ToolStripMenuItem(isEn ? "Ping now" : "Пінг зараз");
                miOnce.Click += async (ms, me) => await PingSingleDeviceAsync(rip, false);
                ToolStripMenuItem miCopy = new ToolStripMenuItem(isEn ? "Copy IP" : "Копіювати IP");
                miCopy.Click += (ms, me) => Clipboard.SetText(rip);
                menu.Items.AddRange(new ToolStripItem[] { miFav, miRen, new ToolStripSeparator(), miLive, miOnce, new ToolStripSeparator(), miCopy });
                menu.Show(Cursor.Position);
            };
            pnlTopology.Controls.Add(gridTopoDevices);

            splitTopoGrid = MakeVerticalSplitter((dy) =>
            {
                topoGridHeight = Math.Max(90, Math.Min(520, topoGridHeight + dy));
                LayoutTopologySection();
            });
            splitTopoGrid.Anchor = AnchorStyles.Top | AnchorStyles.Left | AnchorStyles.Right;
            pnlTopology.Controls.Add(splitTopoGrid);

            topoCalcCard = new CardPanel { Location = new Point(4, 530), Size = new Size(884, 232), Anchor = AnchorStyles.Top | AnchorStyles.Left | AnchorStyles.Right };
            CardPanel calcCard = topoCalcCard;
            pnlTopology.Controls.Add(calcCard);

            lblCalcTitle = new Label { Text = "IPv4 Subnet Calculator", Location = new Point(18, 14), AutoSize = true, Font = new Font("Segoe UI", 10.5f, FontStyle.Bold), Tag = "title" };
            txtCalcIp = MakeInput("", 18, 46, 210);
            txtCalcMask = MakeInput("", 242, 46, 210);
            btnFromProfRef = MakeMiniBtn("From profile", 468, 46, 120);
            btnFromProfRef.Click += (s, e) => { txtCalcIp.Text = txtIp.Text; txtCalcMask.Text = txtMask.Text; };
            lblCalcResult = new Label { Location = new Point(18, 90), Size = new Size(844, 126), Font = new Font("Consolas", 9.4f), Tag = "text", Anchor = AnchorStyles.Top | AnchorStyles.Left | AnchorStyles.Right };
            txtCalcIp.TextChanged += (s, e) => RefreshCalc();
            txtCalcMask.TextChanged += (s, e) => RefreshCalc();
            calcCard.Controls.AddRange(new Control[] { lblCalcTitle, txtCalcIp, txtCalcMask, btnFromProfRef, lblCalcResult });
            pnlTopology.Resize += (s, e) => LayoutTopologySection();
            RefreshCalc();
            LayoutTopologySection();
        }

        private void BuildSettingsView()
        {
            pnlSettings = new Panel { Dock = DockStyle.Fill, AutoScroll = true, Visible = false, Size = new Size(900, 660) };
            contentHost.Controls.Add(pnlSettings);

            CardPanel startCard = new CardPanel { Location = new Point(4, 4), Size = new Size(884, 152), Anchor = AnchorStyles.Top | AnchorStyles.Left | AnchorStyles.Right };
            lblSetTitle1 = new Label { Text = "Запуск системи та робочий стіл", Location = new Point(20, 14), Size = new Size(640, 22), Font = new Font("Segoe UI", 10.2f, FontStyle.Bold), Tag = "title" };
            lblSetDesc1 = new Label { Text = "Керуйте автозапуском Advanced Network Master разом із Windows та наявністю ярлика на робочому столі (без прав адміністратора).", Location = new Point(20, 38), Size = new Size(840, 20), Font = new Font("Segoe UI", 8.4f), Tag = "muted", Anchor = AnchorStyles.Top | AnchorStyles.Left | AnchorStyles.Right };

            chkSetStartup = new ToggleSwitch { Text = "Запускати програму при старті Windows (у згорнутому вигляді)", Location = new Point(20, 72), AutoSize = true, Font = new Font("Segoe UI", 9.0f) };
            chkSetStartup.CheckedChanged += (s, e) =>
            {
                if (settingsToggleBusy) return;
                SetRunAtStartup(chkSetStartup.Checked);
            };

            chkSetDesktop = new ToggleSwitch { Text = "Створити ярлик «Advanced Network Master» на робочому столі", Location = new Point(20, 108), AutoSize = true, Font = new Font("Segoe UI", 9.0f) };
            chkSetDesktop.CheckedChanged += (s, e) =>
            {
                if (settingsToggleBusy) return;
                SetDesktopShortcut(chkSetDesktop.Checked);
            };

            startCard.Controls.AddRange(new Control[] { lblSetTitle1, lblSetDesc1, chkSetStartup, chkSetDesktop });
            pnlSettings.Controls.Add(startCard);

            CardPanel ctxCard = new CardPanel { Location = new Point(4, 168), Size = new Size(884, 214), Anchor = AnchorStyles.Top | AnchorStyles.Left | AnchorStyles.Right };
            lblSetTitle2 = new Label { Text = "Контекстне меню файлових менеджерів (Провідник Windows)", Location = new Point(20, 14), Size = new Size(680, 22), Font = new Font("Segoe UI", 10.2f, FontStyle.Bold), Tag = "title" };
            lblSetDesc2 = new Label { Text = "Додає пункт «Додати програму для запуску через VPN» при правому кліку на файли .exe та ярлики .lnk у Провіднику Windows і Total Commander.", Location = new Point(20, 38), Size = new Size(840, 34), Font = new Font("Segoe UI", 8.4f), Tag = "muted", Anchor = AnchorStyles.Top | AnchorStyles.Left | AnchorStyles.Right };

            chkSetCtxExe = new ToggleSwitch { Text = "Додати опцію «Додати програму для запуску через VPN» для .exe файлів", Location = new Point(20, 82), AutoSize = true, Font = new Font("Segoe UI", 9.0f) };
            chkSetCtxExe.CheckedChanged += (s, e) =>
            {
                if (settingsToggleBusy) return;
                SetContextMenuExe(chkSetCtxExe.Checked);
            };

            chkSetCtxLnk = new ToggleSwitch { Text = "Додати опцію «Додати програму для запуску через VPN» для ярликів (.lnk)", Location = new Point(20, 118), AutoSize = true, Font = new Font("Segoe UI", 9.0f) };
            chkSetCtxLnk.CheckedChanged += (s, e) =>
            {
                if (settingsToggleBusy) return;
                SetContextMenuLnk(chkSetCtxLnk.Checked);
            };

            chkSetCtxOpenVpn = new ToggleSwitch { Text = "Автоматично відкривати вкладку «Програми через VPN» після додавання з меню", Location = new Point(20, 154), AutoSize = true, Checked = ctxOpenVpnTab, Font = new Font("Segoe UI", 9.0f) };
            chkSetCtxOpenVpn.CheckedChanged += (s, e) =>
            {
                if (settingsToggleBusy) return;
                ctxOpenVpnTab = chkSetCtxOpenVpn.Checked;
                SaveSettings();
                SetSettingsStatus(isEn ? "Context menu behavior saved." : "Параметр відкриття вкладки збережено.");
            };

            ctxCard.Controls.AddRange(new Control[] { lblSetTitle2, lblSetDesc2, chkSetCtxExe, chkSetCtxLnk, chkSetCtxOpenVpn });
            pnlSettings.Controls.Add(ctxCard);

            CardPanel resetCard = new CardPanel { Location = new Point(4, 394), Size = new Size(884, 144), Anchor = AnchorStyles.Top | AnchorStyles.Left | AnchorStyles.Right };
            lblSetResetTitle = new Label { Text = "Відновлення мережі, VPN та Proxy Windows за замовчуванням", Location = new Point(20, 14), Size = new Size(760, 22), Font = new Font("Segoe UI", 10.0f, FontStyle.Bold), Tag = "title" };
            lblSetResetDesc = new Label
            {
                Text = "Вирішує проблему, коли WhatsApp Desktop, Microsoft Store або інші програми не бачать мережу попри наявність інтернету: вимикає WinINET і WinHTTP проксі, видаляє правила Kill Switch / NAT / portproxy, повертає DHCP і DNS та скидає стек Winsock / TCP-IP.",
                Location = new Point(20, 38),
                Size = new Size(840, 44),
                Font = new Font("Segoe UI", 8.3f),
                Tag = "muted",
                Anchor = AnchorStyles.Top | AnchorStyles.Left | AnchorStyles.Right
            };
            btnSetResetNetAll = new Button
            {
                Text = "Відновити мережу, VPN та Proxy Windows за замовчуванням",
                Location = new Point(20, 92),
                Size = new Size(430, 36),
                FlatStyle = FlatStyle.Flat,
                Font = new Font("Segoe UI", 8.8f, FontStyle.Bold),
                Cursor = Cursors.Hand
            };
            btnSetResetNetAll.FlatAppearance.BorderSize = 1;
            btnSetResetNetAll.Click += async (s, e) => await ResetAllWindowsNetworkVpnProxyAsync();
            resetCard.Controls.AddRange(new Control[] { lblSetResetTitle, lblSetResetDesc, btnSetResetNetAll });
            pnlSettings.Controls.Add(resetCard);

            CardPanel stCard = new CardPanel { Location = new Point(4, 550), Size = new Size(884, 72), Anchor = AnchorStyles.Top | AnchorStyles.Left | AnchorStyles.Right };
            lblSetStatus = new Label { Text = "Стан системних інтеграцій синхронізовано з Windows.", Location = new Point(20, 26), Size = new Size(620, 22), Font = new Font("Segoe UI", 8.8f), Tag = "accent", Anchor = AnchorStyles.Top | AnchorStyles.Left | AnchorStyles.Right };
            btnSetRefresh = MakeMiniBtn("Перевірити стан", 698, 20, 166);
            btnSetRefresh.Height = 32;
            btnSetRefresh.Anchor = AnchorStyles.Top | AnchorStyles.Right;
            btnSetRefresh.Click += (s, e) =>
            {
                RefreshSystemIntegrationToggles();
                SetSettingsStatus(isEn ? "System integration status refreshed from Windows registry." : "Стан інтеграцій оновлено з реєстру Windows.");
            };
            stCard.Controls.AddRange(new Control[] { lblSetStatus, btnSetRefresh });
            pnlSettings.Controls.Add(stCard);

            pnlSettings.Resize += (s, e) =>
            {
                int w = Math.Max(720, pnlSettings.ClientSize.Width - 28);
                startCard.Width = w;
                ctxCard.Width = w;
                resetCard.Width = w;
                stCard.Width = w;
            };

            RefreshSystemIntegrationToggles();
        }

        private string BuildWindowsFullNetworkResetPsScript()
        {
            string bt = ((char)96).ToString();
            StringBuilder sb = new StringBuilder();
            sb.AppendLine("$ErrorActionPreference = 'SilentlyContinue'");
            sb.AppendLine("Get-Process -Name 'tor','sing-box' -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue");
            sb.AppendLine("rasdial /disconnect | Out-Null");
            sb.AppendLine("Get-VpnConnection -ErrorAction SilentlyContinue | Where-Object { $_.Name -like 'VPN-*' -or $_.Name -like 'ANM-*' } | ForEach-Object { Remove-VpnConnection -Name $_.Name -Force -PassThru:$false -ErrorAction SilentlyContinue }");
            sb.AppendLine("$inetKey = 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings'");
            sb.AppendLine("Set-ItemProperty -Path $inetKey -Name 'ProxyEnable' -Value 0 -Type DWord -Force");
            sb.AppendLine("Remove-ItemProperty -Path $inetKey -Name 'ProxyServer' -ErrorAction SilentlyContinue");
            sb.AppendLine("Remove-ItemProperty -Path $inetKey -Name 'ProxyOverride' -ErrorAction SilentlyContinue");
            sb.AppendLine("Remove-ItemProperty -Path $inetKey -Name 'AutoConfigURL' -ErrorAction SilentlyContinue");
            sb.AppendLine("Set-ItemProperty -Path $inetKey -Name 'AutoDetect' -Value 1 -Type DWord -Force");
            sb.AppendLine("try {");
            sb.AppendLine("  Add-Type -Namespace AnmWinInet -Name Native -MemberDefinition '[DllImport(\"wininet.dll\", SetLastError=true)] public static extern bool InternetSetOption(IntPtr hInternet, int dwOption, IntPtr lpBuffer, int dwBufferLength);'");
            sb.AppendLine("  [AnmWinInet.Native]::InternetSetOption([IntPtr]::Zero, 39, [IntPtr]::Zero, 0) | Out-Null");
            sb.AppendLine("  [AnmWinInet.Native]::InternetSetOption([IntPtr]::Zero, 37, [IntPtr]::Zero, 0) | Out-Null");
            sb.AppendLine("} catch {}");
            sb.AppendLine("netsh winhttp reset proxy | Out-Null");
            sb.AppendLine("netsh winhttp reset tracing | Out-Null");
            sb.AppendLine("Get-NetFirewallRule -ErrorAction SilentlyContinue | Where-Object { $_.DisplayName -like 'ANM-*' -or $_.DisplayName -like 'NetworkMaster*' } | Remove-NetFirewallRule -ErrorAction SilentlyContinue");
            sb.AppendLine("netsh advfirewall set allprofiles firewallpolicy blockinbound,allowoutbound | Out-Null");
            sb.AppendLine("try {");
            sb.AppendLine("  Add-Type -AssemblyName System.Runtime.WindowsRuntime");
            sb.AppendLine("  $asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation" + bt + "1' })[0]");
            sb.AppendLine("  $p = [Windows.Networking.Connectivity.NetworkInformation,Windows.Networking.Connectivity,ContentType=WindowsRuntime]::GetInternetConnectionProfile()");
            sb.AppendLine("  if ($p) {");
            sb.AppendLine("    $m = [Windows.Networking.NetworkOperators.NetworkOperatorTetheringManager,Windows.Networking.NetworkOperators,ContentType=WindowsRuntime]::CreateFromConnectionProfile($p)");
            sb.AppendLine("    if ($m.TetheringOperationalState -eq 'On') { $t = $asTaskGeneric.MakeGenericMethod([Windows.Networking.NetworkOperators.NetworkOperatorTetheringOperationResult,Windows.Networking.NetworkOperators,ContentType=WindowsRuntime]).Invoke($null, @($m.StopTetheringAsync())); $t.Wait() | Out-Null }");
            sb.AppendLine("  }");
            sb.AppendLine("} catch {}");
            sb.AppendLine("Remove-NetNat -Name 'ANM-Hotspot-VPN-NAT' -Confirm:$false -ErrorAction SilentlyContinue");
            sb.AppendLine("netsh interface portproxy reset | Out-Null");
            sb.AppendLine("try {");
            sb.AppendLine("  $ns = New-Object -ComObject HNetCfg.HNetShare");
            sb.AppendLine("  foreach ($c in $ns.EnumEveryConnection) { $cfg = $ns.INetSharingConfigurationForINetConnection.Invoke($c); if ($cfg.SharingEnabled) { $cfg.DisableSharing() } }");
            sb.AppendLine("} catch {}");
            sb.AppendLine("$icsKey = 'HKLM:\\SYSTEM\\CurrentControlSet\\Services\\icssvc\\Settings'");
            sb.AppendLine("if (Test-Path $icsKey) { Remove-ItemProperty -Path $icsKey -Name 'ScopeAddress','ScopeAddressBackup','StandaloneDhcpAddress' -ErrorAction SilentlyContinue }");
            sb.AppendLine("Restart-Service -Name icssvc -Force -ErrorAction SilentlyContinue");
            sb.AppendLine("Get-NetAdapter -Physical -ErrorAction SilentlyContinue | Where-Object { $_.Status -eq 'Up' } | ForEach-Object {");
            sb.AppendLine("  Set-NetIPInterface -InterfaceIndex $_.ifIndex -Dhcp Enabled -ErrorAction SilentlyContinue");
            sb.AppendLine("  Set-DnsClientServerAddress -InterfaceIndex $_.ifIndex -ResetServerAddresses -ErrorAction SilentlyContinue");
            sb.AppendLine("}");
            sb.AppendLine("ipconfig /flushdns | Out-Null");
            sb.AppendLine("ipconfig /registerdns | Out-Null");
            sb.AppendLine("arp -d * 2>$null | Out-Null");
            sb.AppendLine("netsh winsock reset | Out-Null");
            sb.AppendLine("netsh int ip reset | Out-Null");
            sb.AppendLine("netsh int ipv6 reset | Out-Null");
            sb.AppendLine("Restart-Service -Name Dnscache -Force -ErrorAction SilentlyContinue");
            sb.AppendLine("Restart-Service -Name NlaSvc -Force -ErrorAction SilentlyContinue");
            sb.AppendLine("Write-Output 'RESET_ALL_OK'");
            return sb.ToString();
        }

        private async Task ResetAllWindowsNetworkVpnProxyAsync()
        {
            if (netResetBusy) return;
            DialogResult confirm = MessageBox.Show(
                isEn
                    ? "Restore ALL Windows Network, VPN, and Proxy settings to factory defaults?\n\nThis will:\n• Stop active Tor / sing-box / VPN / Wi-Fi Hotspot tunnels\n• Disable WinINET & WinHTTP proxies (fixes WhatsApp Desktop & Store)\n• Remove Kill Switch / NAT / portproxy / ICS rules\n• Reset physical adapters to automatic DHCP & DNS\n• Flush DNS & reset Winsock / TCP-IP stack"
                    : "Відновити ВСІ мережеві, VPN та Proxy налаштування Windows за замовчуванням?\n\nБуде виконано:\n• Зупинка Tor / sing-box / VPN / точки Wi-Fi\n• Скидання системного проксі WinINET та WinHTTP (виправляє WhatsApp Desktop і Microsoft Store)\n• Видалення правил Kill Switch / NAT / portproxy / ICS\n• Повернення фізичних адаптерів до автоматичного DHCP та DNS\n• Очищення DNS і скидання стеку Winsock / TCP-IP",
                AppName,
                MessageBoxButtons.YesNo,
                MessageBoxIcon.Warning);
            if (confirm != DialogResult.Yes) return;

            netResetBusy = true;
            if (btnSetResetNetAll != null)
            {
                btnSetResetNetAll.Enabled = false;
                btnSetResetNetAll.Text = isEn ? "Restoring Windows network defaults..." : "Відновлення мережевих налаштувань...";
            }
            SetSettingsStatus(isEn ? "Resetting Windows Network, VPN & Proxy settings..." : "Виконується повне відновлення мережі, VPN та Proxy Windows...");
            try
            {
                // 1) Immediate in-process cleanup (current user WinINET proxy + local tunnels)
                StopTorAndRestoreProxy();
                RollbackCreatedVpnProfiles();
                hsActive = false;
                hsConnectedClients = 0;
                hsActiveAdapterIp = "";
                try
                {
                    using (RegistryKey rk = Registry.CurrentUser.OpenSubKey(@"Software\Microsoft\Windows\CurrentVersion\Internet Settings", true))
                    {
                        if (rk != null)
                        {
                            rk.SetValue("ProxyEnable", 0, RegistryValueKind.DWord);
                            try { rk.DeleteValue("ProxyServer", false); } catch { }
                            try { rk.DeleteValue("ProxyOverride", false); } catch { }
                            try { rk.DeleteValue("AutoConfigURL", false); } catch { }
                            rk.SetValue("AutoDetect", 1, RegistryValueKind.DWord);
                        }
                    }
                }
                catch { }

                // 2) Full elevated Windows system recovery (WinHTTP, Firewall, NAT, ICS, DHCP, DNS, Winsock, TCP/IP)
                string ps = BuildWindowsFullNetworkResetPsScript();
                int ec = 0;
                string outTxt = await Task.Run(() => RunPowerShellPossiblyElevated(ps, 45000, out ec));
                bool ok = ec == 0 || outTxt.IndexOf("RESET_ALL_OK", StringComparison.OrdinalIgnoreCase) >= 0;
                AppendLog(isEn ? "Full Windows Network/VPN/Proxy reset completed (code " + ec + ")." : "Повне відновлення мережі, VPN та Proxy Windows завершено (код " + ec + ").");
                SetSettingsStatus(ok
                    ? (isEn ? "Windows Network, VPN & Proxy settings restored to defaults." : "Усі мережеві, VPN та Proxy налаштування Windows відновлено за замовчуванням.")
                    : (isEn ? "Partial reset completed (run as Administrator for Winsock/Firewall)." : "Частково відновлено (підтвердьте права Адміністратора для Winsock/Firewall)."));
                UpdatePrivacyAndVpnButtons();
                UpdateHotspotButtonsAndTabs();
                UpdateHotspotStatusLabels();

                MessageBox.Show(
                    ok
                        ? (isEn
                            ? "All Windows Network, VPN, and Proxy settings have been restored to defaults!\n\nClose and reopen WhatsApp Desktop now. If WhatsApp still waits for Winsock completion, restart Windows once."
                            : "Усі мережеві, VPN та Proxy налаштування Windows успішно відновлено за замовчуванням!\n\nПовністю закрийте та знову відкрийте WhatsApp Desktop. Якщо потрібно завершити скидання Winsock, перезавантажте ПК один раз.")
                        : (isEn
                            ? "Reset finished with warnings (Administrator elevation may have been canceled):\n\n" + outTxt
                            : "Скидання виконано з попередженнями (можливо, скасовано запит Адміністратора):\n\n" + outTxt),
                    AppName,
                    MessageBoxButtons.OK,
                    ok ? MessageBoxIcon.Information : MessageBoxIcon.Warning);
            }
            finally
            {
                netResetBusy = false;
                if (btnSetResetNetAll != null) btnSetResetNetAll.Enabled = true;
                ApplySettingsLanguage();
            }
        }

        private void ApplySettingsLanguage()
        {
            if (lblSetTitle1 != null) lblSetTitle1.Text = isEn ? "Windows Startup & Desktop Shortcut" : "Запуск системи та робочий стіл";
            if (lblSetDesc1 != null) lblSetDesc1.Text = isEn
                ? "Control launching Advanced Network Master on Windows startup and managing the Desktop shortcut (current user, no Admin needed)."
                : "Керуйте автозапуском Advanced Network Master разом із Windows та наявністю ярлика на робочому столі (без прав адміністратора).";
            if (chkSetStartup != null) chkSetStartup.Text = isEn ? "Launch automatically when Windows starts (minimized)" : "Запускати програму при старті Windows (у згорнутому вигляді)";
            if (chkSetDesktop != null) chkSetDesktop.Text = isEn ? "Create 'Advanced Network Master' shortcut on Desktop" : "Створити ярлик «Advanced Network Master» на робочому столі";
            if (lblSetTitle2 != null) lblSetTitle2.Text = isEn ? "File-Manager Context Menu (Windows Explorer)" : "Контекстне меню файлових менеджерів (Провідник Windows)";
            if (lblSetDesc2 != null) lblSetDesc2.Text = isEn
                ? "Adds 'Add app to launch via VPN' when right-clicking .exe programs and .lnk shortcuts in Windows Explorer and file managers."
                : "Додає пункт «Додати програму для запуску через VPN» при правому кліку на файли .exe та ярлики .lnk у Провіднику Windows і файлових менеджерах.";
            if (chkSetCtxExe != null) chkSetCtxExe.Text = isEn ? "Add 'Add app to launch via VPN' to .exe context menu" : "Додати опцію «Додати програму для запуску через VPN» для .exe файлів";
            if (chkSetCtxLnk != null) chkSetCtxLnk.Text = isEn ? "Add 'Add app to launch via VPN' to .lnk shortcut context menu" : "Додати опцію «Додати програму для запуску через VPN» для ярликів (.lnk)";
            if (chkSetCtxOpenVpn != null) chkSetCtxOpenVpn.Text = isEn ? "Open 'Apps via VPN' tab automatically after adding from context menu" : "Автоматично відкривати вкладку «Програми через VPN» після додавання з меню";
            if (lblSetResetTitle != null) lblSetResetTitle.Text = isEn ? "Restore Windows Network, VPN & Proxy Settings to Defaults" : "Відновлення мережі, VPN та Proxy Windows за замовчуванням";
            if (lblSetResetDesc != null) lblSetResetDesc.Text = isEn
                ? "Fixes WhatsApp Desktop, Microsoft Store, and other apps failing to see the network despite active internet: clears WinINET & WinHTTP proxies, removes Kill Switch/NAT/portproxy rules, restores DHCP/DNS, and resets Winsock/TCP-IP."
                : "Вирішує проблему, коли WhatsApp Desktop, Microsoft Store або інші програми не бачать мережу попри наявність інтернету: вимикає WinINET і WinHTTP проксі, видаляє правила Kill Switch / NAT / portproxy, повертає DHCP і DNS та скидає стек Winsock / TCP-IP.";
            if (btnSetResetNetAll != null && !netResetBusy) btnSetResetNetAll.Text = isEn ? "Restore Windows Network, VPN & Proxy to Defaults" : "Відновити мережу, VPN та Proxy Windows за замовчуванням";
            if (btnSetRefresh != null) btnSetRefresh.Text = isEn ? "Refresh status" : "Перевірити стан";
        }

        private void SetSettingsStatus(string msg)
        {
            if (lblSetStatus != null && !IsDisposed) lblSetStatus.Text = msg;
        }

        private string GetDesktopShortcutPath()
        {
            return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory), AppName + ".lnk");
        }

        private bool IsRunAtStartupEnabled()
        {
            try
            {
                using (RegistryKey rk = Registry.CurrentUser.OpenSubKey(@"Software\Microsoft\Windows\CurrentVersion\Run", false))
                {
                    if (rk == null) return false;
                    string val = Convert.ToString(rk.GetValue("AdvancedNetworkMaster") ?? "");
                    return !string.IsNullOrWhiteSpace(val);
                }
            }
            catch { return false; }
        }

        private bool IsContextMenuExeEnabled()
        {
            try
            {
                using (RegistryKey rk = Registry.CurrentUser.OpenSubKey(@"Software\Classes\exefile\shell\AdvancedNetworkMaster_AddVpnApp", false))
                {
                    if (rk != null) return true;
                }
                using (RegistryKey rk2 = Registry.CurrentUser.OpenSubKey(@"Software\Classes\SystemFileAssociations\.exe\shell\AdvancedNetworkMaster_AddVpnApp", false))
                {
                    return rk2 != null;
                }
            }
            catch { return false; }
        }

        private bool IsContextMenuLnkEnabled()
        {
            try
            {
                using (RegistryKey rk = Registry.CurrentUser.OpenSubKey(@"Software\Classes\lnkfile\shell\AdvancedNetworkMaster_AddVpnApp", false))
                {
                    return rk != null;
                }
            }
            catch { return false; }
        }

        private void RefreshSystemIntegrationToggles()
        {
            settingsToggleBusy = true;
            try
            {
                if (chkSetStartup != null) chkSetStartup.Checked = IsRunAtStartupEnabled();
                if (chkSetDesktop != null) chkSetDesktop.Checked = File.Exists(GetDesktopShortcutPath());
                if (chkSetCtxExe != null) chkSetCtxExe.Checked = IsContextMenuExeEnabled();
                if (chkSetCtxLnk != null) chkSetCtxLnk.Checked = IsContextMenuLnkEnabled();
                if (chkSetCtxOpenVpn != null) chkSetCtxOpenVpn.Checked = ctxOpenVpnTab;
            }
            catch { }
            finally { settingsToggleBusy = false; }
        }

        private void SetRunAtStartup(bool enable)
        {
            try
            {
                using (RegistryKey rk = Registry.CurrentUser.CreateSubKey(@"Software\Microsoft\Windows\CurrentVersion\Run"))
                {
                    if (rk == null) throw new Exception("Registry key unavailable");
                    if (enable)
                    {
                        rk.SetValue("AdvancedNetworkMaster", "\"" + Application.ExecutablePath + "\" --minimized", RegistryValueKind.String);
                        SetSettingsStatus(isEn ? "Windows startup enabled." : "Автозапуск при старті Windows увімкнено.");
                    }
                    else
                    {
                        rk.DeleteValue("AdvancedNetworkMaster", false);
                        SetSettingsStatus(isEn ? "Windows startup disabled." : "Автозапуск при старті Windows вимкнено.");
                    }
                }
            }
            catch (Exception ex)
            {
                SetSettingsStatus((isEn ? "Startup error: " : "Помилка автозапуску: ") + ex.Message);
                RefreshSystemIntegrationToggles();
            }
        }

        private void SetDesktopShortcut(bool enable)
        {
            try
            {
                string lnkPath = GetDesktopShortcutPath();
                if (enable)
                {
                    string psLnk = SanitizePsSingle(lnkPath);
                    string psExe = SanitizePsSingle(Application.ExecutablePath);
                    string psDir = SanitizePsSingle(Path.GetDirectoryName(Application.ExecutablePath) ?? "");
                    string psCmd = "$ws = New-Object -ComObject WScript.Shell; $s = $ws.CreateShortcut('" + psLnk + "'); $s.TargetPath = '" + psExe + "'; $s.WorkingDirectory = '" + psDir + "'; $s.IconLocation = '" + psExe + ",0'; $s.Description = 'Advanced Network Master'; $s.Save()";
                    int ec;
                    string outTxt = RunPowerShellEncoded(psCmd, 12000, out ec);
                    if (ec != 0 && !File.Exists(lnkPath)) throw new Exception(string.IsNullOrWhiteSpace(outTxt) ? "Failed to create shortcut" : outTxt.Trim());
                    SetSettingsStatus(isEn ? "Desktop shortcut created." : "Ярлик створено на робочому столі.");
                }
                else
                {
                    if (File.Exists(lnkPath)) File.Delete(lnkPath);
                    SetSettingsStatus(isEn ? "Desktop shortcut removed." : "Ярлик видалено з робочого столу.");
                }
            }
            catch (Exception ex)
            {
                SetSettingsStatus((isEn ? "Shortcut error: " : "Помилка ярлика: ") + ex.Message);
                RefreshSystemIntegrationToggles();
            }
        }

        private void WriteContextMenuShellKey(string subKeyPath, bool enable)
        {
            string exe = Application.ExecutablePath;
            string menuLabel = isEn ? "Add app to launch via VPN" : "Додати програму для запуску через VPN";
            if (enable)
            {
                using (RegistryKey rk = Registry.CurrentUser.CreateSubKey(subKeyPath))
                {
                    if (rk == null) throw new Exception("Cannot create registry key");
                    rk.SetValue("", menuLabel, RegistryValueKind.String);
                    rk.SetValue("Icon", "\"" + exe + "\",0", RegistryValueKind.String);
                    using (RegistryKey cmd = rk.CreateSubKey("command"))
                    {
                        if (cmd != null) cmd.SetValue("", "\"" + exe + "\" --add-vpn-app \"%1\"", RegistryValueKind.String);
                    }
                }
            }
            else
            {
                try { Registry.CurrentUser.DeleteSubKeyTree(subKeyPath, false); } catch { }
            }
        }

        private void SetContextMenuExe(bool enable)
        {
            try
            {
                WriteContextMenuShellKey(@"Software\Classes\exefile\shell\AdvancedNetworkMaster_AddVpnApp", enable);
                WriteContextMenuShellKey(@"Software\Classes\SystemFileAssociations\.exe\shell\AdvancedNetworkMaster_AddVpnApp", enable);
                SetSettingsStatus(enable
                    ? (isEn ? "Context menu option added for .exe files." : "Опцію «Додати програму для запуску через VPN» додано для .exe файлів.")
                    : (isEn ? "Context menu option removed for .exe files." : "Опцію контекстного меню для .exe файлів видалено."));
            }
            catch (Exception ex)
            {
                SetSettingsStatus((isEn ? "Context menu error: " : "Помилка контекстного меню: ") + ex.Message);
                RefreshSystemIntegrationToggles();
            }
        }

        private void SetContextMenuLnk(bool enable)
        {
            try
            {
                WriteContextMenuShellKey(@"Software\Classes\lnkfile\shell\AdvancedNetworkMaster_AddVpnApp", enable);
                SetSettingsStatus(enable
                    ? (isEn ? "Context menu option added for .lnk shortcuts." : "Опцію «Додати програму для запуску через VPN» додано для ярликів (.lnk).")
                    : (isEn ? "Context menu option removed for .lnk shortcuts." : "Опцію контекстного меню для ярликів (.lnk) видалено."));
            }
            catch (Exception ex)
            {
                SetSettingsStatus((isEn ? "Context menu error: " : "Помилка контекстного меню: ") + ex.Message);
                RefreshSystemIntegrationToggles();
            }
        }

        private string ResolveLnkTarget(string lnkPath)
        {
            try
            {
                string psPath = SanitizePsSingle(lnkPath);
                int ec;
                string outTxt = RunPowerShellEncoded("$ws = New-Object -ComObject WScript.Shell; $s = $ws.CreateShortcut('" + psPath + "'); if ($s.TargetPath) { Write-Output $s.TargetPath }", 8000, out ec);
                string resolved = (outTxt ?? "").Trim();
                if (!string.IsNullOrEmpty(resolved) && File.Exists(resolved)) return resolved;
            }
            catch { }
            return "";
        }

        private static bool IsBrowserExePath(string path)
        {
            if (string.IsNullOrWhiteSpace(path)) return false;
            string f = Path.GetFileName(path).ToLowerInvariant();
            return f == "chrome.exe" || f == "msedge.exe" || f == "brave.exe" || f == "opera.exe" || f == "vivaldi.exe" || f == "firefox.exe";
        }

        private void HandleContextMenuAddVpnApp(string rawPath)
        {
            if (string.IsNullOrWhiteSpace(rawPath)) return;
            try
            {
                string target = rawPath.Trim().Trim('"');
                if (target.EndsWith(".lnk", StringComparison.OrdinalIgnoreCase))
                {
                    string resolved = ResolveLnkTarget(target);
                    if (!string.IsNullOrEmpty(resolved)) target = resolved;
                }
                if (string.IsNullOrWhiteSpace(target)) return;
                string name = Path.GetFileNameWithoutExtension(target);
                if (string.IsNullOrWhiteSpace(name)) name = "App";
                bool isBrowser = IsBrowserExePath(target);
                bool exists = false;
                for (int i = 0; i < vpnSplitApps.Count; i++)
                {
                    if (string.Equals(vpnSplitApps[i][1], target, StringComparison.OrdinalIgnoreCase))
                    {
                        exists = true;
                        if (vpnSplitApps[i].Length >= 6) vpnSplitApps[i][5] = "1";
                        break;
                    }
                }
                if (!exists)
                {
                    vpnSplitApps.Add(new string[] { name, target, "", "socks5", isBrowser ? "1" : "0", "1" });
                }
                SaveSettings();
                RefreshVpnAppsGrid();
                UpdateVpnAppsStatusLabel();
                RefreshVpnAppsScript();
                if (ctxOpenVpnTab)
                {
                    SwitchSection("vpn");
                    SwitchVpnTab("apps");
                }
                if (lblVpnState != null)
                {
                    lblVpnState.Text = (isEn ? "Added from Explorer context menu: " : "Додано з контекстного меню: ") + name;
                }
            }
            catch { }
        }

        private void BuildUpdatesView()
        {
            pnlUpdates = new Panel { Dock = DockStyle.Fill };
            contentHost.Controls.Add(pnlUpdates);

            // Isolated top tab bar & dedicated content host so tab pages never overlap the tab bar
            aboutTabBar = new Panel { Dock = DockStyle.Top, Height = 44, Padding = new Padding(4, 4, 4, 8) };
            btnAboutTabOverview = new Button { Text = "Огляд та оновлення", Location = new Point(4, 4), Size = new Size(176, 30), FlatStyle = FlatStyle.Flat, Font = new Font("Segoe UI", 8.8f, FontStyle.Bold), Cursor = Cursors.Hand };
            btnAboutTabOverview.FlatAppearance.BorderSize = 1;
            btnAboutTabOverview.Click += (s, e) => SwitchAboutTab("overview");

            btnAboutTabGuide = new Button { Text = "Інструкція", Location = new Point(186, 4), Size = new Size(132, 30), FlatStyle = FlatStyle.Flat, Font = new Font("Segoe UI", 8.8f, FontStyle.Bold), Cursor = Cursors.Hand };
            btnAboutTabGuide.FlatAppearance.BorderSize = 1;
            btnAboutTabGuide.Click += (s, e) => SwitchAboutTab("guide");
            aboutTabBar.Controls.AddRange(new Control[] { btnAboutTabOverview, btnAboutTabGuide });

            aboutTabHost = new Panel { Dock = DockStyle.Fill };
            pnlAboutOverview = new Panel { Dock = DockStyle.Fill, AutoScroll = true };
            pnlGuide = new Panel { Dock = DockStyle.Fill, Visible = false };
            aboutTabHost.Controls.Add(pnlAboutOverview);
            aboutTabHost.Controls.Add(pnlGuide);

            pnlUpdates.Controls.Add(aboutTabHost);
            pnlUpdates.Controls.Add(aboutTabBar);
            aboutTabBar.SendToBack();
            aboutTabHost.BringToFront();

            // Short functional overview card (Portable Windows block removed)
            aboutInfoCard = new CardPanel { Location = new Point(4, 4), Size = new Size(884, 146), Anchor = AnchorStyles.Top | AnchorStyles.Left | AnchorStyles.Right };
            lblAboutOverviewTitle = new Label { Text = AppName + " v" + AppVersion + "  ·  " + AppAuthor, Location = new Point(20, 14), AutoSize = true, Font = new Font("Segoe UI", 10.5f, FontStyle.Bold), Tag = "title" };
            lblAboutOverviewDesc = new Label
            {
                Location = new Point(20, 44),
                Size = new Size(842, 88),
                Font = new Font("Segoe UI", 8.8f),
                Tag = "text",
                Anchor = AnchorStyles.Top | AnchorStyles.Left | AnchorStyles.Right
            };
            aboutInfoCard.Controls.AddRange(new Control[] { lblAboutOverviewTitle, lblAboutOverviewDesc });
            pnlAboutOverview.Controls.Add(aboutInfoCard);

            // Updates Card
            aboutUpdCard = new CardPanel { Location = new Point(4, 162), Size = new Size(884, 134), Anchor = AnchorStyles.Top | AnchorStyles.Left | AnchorStyles.Right };
            Label luTitle = new Label { Text = "Application Updates", Location = new Point(20, 16), AutoSize = true, Font = new Font("Segoe UI", 10.5f, FontStyle.Bold), Tag = "title" };
            btnUpdateApp = new Button { Location = new Point(468, 14), Size = new Size(208, 34), FlatStyle = FlatStyle.Flat, Font = new Font("Segoe UI", 8.8f, FontStyle.Bold), Anchor = AnchorStyles.Top | AnchorStyles.Right, Cursor = Cursors.Hand, Visible = false };
            btnUpdateApp.FlatAppearance.BorderSize = 0;
            btnUpdateApp.Click += async (s, e) => await InstallUpdateAsync();
            prgUpdateApp = new ProgressBar { Location = new Point(468, 52), Size = new Size(394, 8), Style = ProgressBarStyle.Continuous, Minimum = 0, Maximum = 100, Value = 0, Visible = false, Anchor = AnchorStyles.Top | AnchorStyles.Right };
            btnCheckUpdates = new Button { Location = new Point(686, 14), Size = new Size(176, 34), FlatStyle = FlatStyle.Flat, Font = new Font("Segoe UI", 8.8f, FontStyle.Bold), Anchor = AnchorStyles.Top | AnchorStyles.Right, Cursor = Cursors.Hand };
            btnCheckUpdates.FlatAppearance.BorderSize = 0;
            btnCheckUpdates.Click += async (s, e) => await CheckUpdatesAsync();
            chkAutoCheck = new ToggleSwitch { Location = new Point(20, 56), Size = new Size(420, 24), AutoSize = false };
            lblUpdateStatus = new Label { Location = new Point(20, 88), Size = new Size(840, 28), Font = new Font("Segoe UI", 9f), Tag = "accent", Anchor = AnchorStyles.Top | AnchorStyles.Left | AnchorStyles.Right };
            aboutUpdCard.Controls.AddRange(new Control[] { luTitle, btnUpdateApp, btnCheckUpdates, prgUpdateApp, chkAutoCheck, lblUpdateStatus });
            aboutUpdCard.Resize += (s, e) =>
            {
                if (chkAutoCheck != null && prgUpdateApp != null)
                    chkAutoCheck.Width = Math.Max(180, prgUpdateApp.Left - chkAutoCheck.Left - 14);
            };
            pnlAboutOverview.Controls.Add(aboutUpdCard);

            // Changelog Card with vertical resize splitter
            aboutChangelogCard = new CardPanel { Location = new Point(4, 308), Size = new Size(884, aboutChangelogHeight), Anchor = AnchorStyles.Top | AnchorStyles.Left | AnchorStyles.Right };
            lblAboutChangelogTitle = new Label { Text = "Історія змін", Location = new Point(20, 14), AutoSize = true, Font = new Font("Segoe UI", 10.5f, FontStyle.Bold), Tag = "title" };
            txtChangelog = new TextBox
            {
                Location = new Point(20, 44),
                Size = new Size(842, aboutChangelogHeight - 62),
                Multiline = true,
                ReadOnly = true,
                ScrollBars = ScrollBars.Vertical,
                BorderStyle = BorderStyle.FixedSingle,
                Font = new Font("Segoe UI", 9f),
                Anchor = AnchorStyles.Top | AnchorStyles.Left | AnchorStyles.Right
            };
            aboutChangelogCard.Controls.AddRange(new Control[] { lblAboutChangelogTitle, txtChangelog });
            pnlAboutOverview.Controls.Add(aboutChangelogCard);

            splitAboutChangelog = MakeVerticalSplitter((dy) =>
            {
                aboutChangelogHeight = Math.Max(130, Math.Min(640, aboutChangelogHeight + dy));
                LayoutAboutSection();
            });
            splitAboutChangelog.Anchor = AnchorStyles.Top | AnchorStyles.Left | AnchorStyles.Right;
            pnlAboutOverview.Controls.Add(splitAboutChangelog);
            pnlAboutOverview.Resize += (s, e) => LayoutAboutSection();

            // Guide panel moved inside About tab
            txtGuideBody = new TextBox
            {
                Location = new Point(4, 4),
                Size = new Size(884, 520),
                Multiline = true,
                ReadOnly = true,
                ScrollBars = ScrollBars.Vertical,
                BorderStyle = BorderStyle.FixedSingle,
                Font = new Font("Segoe UI", 9.6f),
                Anchor = AnchorStyles.Top | AnchorStyles.Bottom | AnchorStyles.Left | AnchorStyles.Right
            };
            pnlGuide.Controls.Add(txtGuideBody);
            RefreshGuide();
            LayoutAboutSection();
        }

        private void LayoutNetworkSettings()
        {
            if (pnlNetSettingsBody == null || netMapCard == null) return;
            pnlNetSettingsBody.SuspendLayout();
            int w = Math.Max(520, pnlNetSettingsBody.ClientSize.Width - 12);
            int scrollH = netMapHeight;
            int cardH = scrollH + 88;
            int zoomY = scrollH + 53;

            netMapCard.SetBounds(4, 4, w, cardH);
            if (netMapScroll != null) netMapScroll.Height = scrollH;
            if (lblNetZoomHint != null) lblNetZoomHint.Top = zoomY + 3;
            if (btnNetMapZoomOut != null) btnNetMapZoomOut.Top = zoomY;
            if (trkNetMapZoom != null) trkNetMapZoom.Top = zoomY;
            if (btnNetMapZoomIn != null) btnNetMapZoomIn.Top = zoomY;
            if (lblNetMapZoom != null) lblNetMapZoom.Top = zoomY + 3;
            if (btnNetMapZoomReset != null) btnNetMapZoomReset.Top = zoomY;
            if (btnNetMapExpand != null)
            {
                btnNetMapExpand.Text = netMapExpanded ? "⤡" : "⤢";
                if (appTip != null) appTip.SetToolTip(btnNetMapExpand, netMapExpanded ? (isEn ? "Restore diagram size" : "Зменшити вікно схеми") : (isEn ? "Expand diagram window" : "Збільшити вікно схеми"));
            }

            int y = 4 + cardH + 2;
            if (splitNetMap != null) { splitNetMap.SetBounds(4, y, w, 10); y += 12; }
            if (netCardIpv4 != null) { netCardIpv4.SetBounds(4, y, w, 212); y += 224; }
            if (netCardOpts != null) { netCardOpts.SetBounds(4, y, w, 152); y += 164; }
            if (btnApplyNet != null) btnApplyNet.Top = y;
            if (btnRollbackNet != null) btnRollbackNet.Top = y;
            y += 48;
            if (txtNetLog != null) { txtNetLog.SetBounds(4, y, w, netLogHeight); y += netLogHeight + 2; }
            if (splitNetLog != null) { splitNetLog.SetBounds(4, y, w, 10); }
            if (netMapCanvas != null) SyncCanvas(netMapCanvas);
            pnlNetSettingsBody.ResumeLayout(true);
        }

        private void LayoutTopologySection()
        {
            if (pnlTopology == null || topoScroll == null) return;
            pnlTopology.SuspendLayout();
            int w = Math.Max(520, pnlTopology.ClientSize.Width - 12);
            int y = 94;
            topoScroll.SetBounds(4, y, w, topoMapHeight);
            y += topoMapHeight + 2;
            if (topoZoomBarCard != null) { topoZoomBarCard.SetBounds(4, y, w, 30); y += 32; }
            if (splitTopoMap != null) { splitTopoMap.SetBounds(4, y, w, 10); y += 12; }
            if (gridTopoDevices != null) { gridTopoDevices.SetBounds(4, y, w, topoGridHeight); y += topoGridHeight + 2; }
            if (splitTopoGrid != null) { splitTopoGrid.SetBounds(4, y, w, 10); y += 12; }
            if (topoCalcCard != null) { topoCalcCard.SetBounds(4, y, w, 232); }
            if (btnTopoExpand != null)
            {
                btnTopoExpand.Text = topoExpanded ? "⤡" : "⤢";
                if (appTip != null) appTip.SetToolTip(btnTopoExpand, topoExpanded ? (isEn ? "Restore diagram size" : "Зменшити вікно схеми") : (isEn ? "Expand diagram window" : "Збільшити вікно схеми"));
            }
            if (topoCanvas != null) SyncCanvas(topoCanvas);
            pnlTopology.ResumeLayout(true);
        }

        private void LayoutDevicesSection()
        {
            if (pnlDevices == null || gridDevices == null) return;
            pnlDevices.SuspendLayout();
            int w = Math.Max(520, pnlDevices.ClientSize.Width - 12);
            if (devScanCard != null) devScanCard.Width = w;
            int y = 76;
            gridDevices.SetBounds(4, y, w, devGridHeight);
            y += devGridHeight + 2;
            if (splitDevGrid != null) { splitDevGrid.SetBounds(4, y, w, 10); y += 12; }
            if (devShareBar != null) { devShareBar.SetBounds(4, y, w, 48); y += 56; }
            int bottomH = Math.Max(180, pnlDevices.ClientSize.Height - y - 8);
            int sharesW = 256;
            if (lstShares != null) lstShares.SetBounds(4, y, sharesW, bottomH);
            if (gridFiles != null) gridFiles.SetBounds(sharesW + 12, y, Math.Max(220, w - sharesW - 8), bottomH);
            pnlDevices.ResumeLayout(true);
        }

        private void LayoutRouterSection()
        {
            if (pnlRouter == null || pnlRouterLockedBody == null) return;
            pnlRouter.SuspendLayout();
            int w = Math.Max(520, pnlRouter.ClientSize.Width - 12);
            if (routerAuthCard != null) routerAuthCard.Width = w;
            int lockedH = 262 + routerScriptHeight + 16;
            pnlRouterLockedBody.SetBounds(4, 140, w, lockedH);
            if (routerCfgCard != null) routerCfgCard.Width = w;
            if (txtRouterScript != null) txtRouterScript.SetBounds(0, 262, w, routerScriptHeight);
            if (splitRouterScript != null) splitRouterScript.SetBounds(0, 262 + routerScriptHeight + 2, w, 10);
            pnlRouter.ResumeLayout(true);
        }

        private void LayoutAboutSection()
        {
            if (pnlAboutOverview == null || aboutChangelogCard == null) return;
            pnlAboutOverview.SuspendLayout();
            int w = Math.Max(520, pnlAboutOverview.ClientSize.Width - 12);
            if (aboutInfoCard != null) aboutInfoCard.Width = w;
            if (aboutUpdCard != null) aboutUpdCard.Width = w;
            int y = 308;
            aboutChangelogCard.SetBounds(4, y, w, aboutChangelogHeight);
            if (txtChangelog != null) txtChangelog.SetBounds(20, 44, Math.Max(200, w - 40), Math.Max(70, aboutChangelogHeight - 62));
            y += aboutChangelogHeight + 2;
            if (splitAboutChangelog != null) splitAboutChangelog.SetBounds(4, y, w, 10);
            pnlAboutOverview.ResumeLayout(true);
        }

        private void ApplyNetMapExpandedLayout()
        {
            netMapHeight = netMapExpanded ? 496 : 256;
            LayoutNetworkSettings();
        }

        private void ApplyTopoExpandedLayout()
        {
            topoMapHeight = topoExpanded ? 496 : 248;
            LayoutTopologySection();
        }

        private void SwitchAboutTab(string tab)
        {
            activeAboutTab = tab == "guide" ? "guide" : "overview";
            if (pnlAboutOverview != null) pnlAboutOverview.Visible = activeAboutTab == "overview";
            if (pnlGuide != null) pnlGuide.Visible = activeAboutTab == "guide";
            UpdateAboutTabStyles();
            if (activeAboutTab == "guide") RefreshGuide();
        }

        private void UpdateAboutTabStyles()
        {
            if (btnAboutTabOverview == null || btnAboutTabGuide == null) return;
            bool isOv = activeAboutTab == "overview";
            btnAboutTabOverview.BackColor = isOv ? cNavActive : cInput;
            btnAboutTabOverview.ForeColor = isOv ? cAccent : cTextMuted;
            btnAboutTabOverview.FlatAppearance.BorderColor = isOv ? cAccent : cCardBorder;
            btnAboutTabGuide.BackColor = !isOv ? cNavActive : cInput;
            btnAboutTabGuide.ForeColor = !isOv ? cAccent : cTextMuted;
            btnAboutTabGuide.FlatAppearance.BorderColor = !isOv ? cAccent : cCardBorder;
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

        private void SwitchNetworkTab(string tab)
        {
            activeNetworkTab = tab == "topology" ? "topology" : "settings";
            if (pnlNetSettingsBody != null) pnlNetSettingsBody.Visible = activeNetworkTab == "settings";
            if (pnlTopology != null) pnlTopology.Visible = activeNetworkTab == "topology";
            UpdateNetworkTabStyles();
            if (activeNetworkTab == "topology") LayoutTopologySection();
            else LayoutNetworkSettings();
            RefreshTopology();
        }

        private void UpdateNetworkTabStyles()
        {
            if (btnNetTabSettings == null || btnNetTabTopology == null) return;
            bool isSet = activeNetworkTab == "settings";
            btnNetTabSettings.BackColor = isSet ? cNavActive : cInput;
            btnNetTabSettings.ForeColor = isSet ? cAccent : cTextMuted;
            btnNetTabSettings.FlatAppearance.BorderColor = isSet ? cAccent : cCardBorder;
            btnNetTabTopology.BackColor = !isSet ? cNavActive : cInput;
            btnNetTabTopology.ForeColor = !isSet ? cAccent : cTextMuted;
            btnNetTabTopology.FlatAppearance.BorderColor = !isSet ? cAccent : cCardBorder;
        }

        private void SwitchSection(string key)
        {
            if (key == "topology") { key = "network"; activeNetworkTab = "topology"; }
            if (key == "guide") { key = "updates"; activeAboutTab = "guide"; }
            activeSection = key;
            pnlNetwork.Visible = key == "network";
            pnlPrinters.Visible = key == "printers";
            pnlDevices.Visible = key == "devices";
            pnlRouter.Visible = key == "router";
            if (pnlVpn != null) pnlVpn.Visible = key == "vpn";
            if (pnlHotspot != null) pnlHotspot.Visible = key == "hotspot";
            if (pnlSpeedTest != null) pnlSpeedTest.Visible = key == "speedtest";
            pnlScript.Visible = key == "script";
            if (pnlSettings != null) pnlSettings.Visible = key == "settings";
            pnlUpdates.Visible = key == "updates";
            UpdateNavStyles();
            UpdateNetworkTabStyles();
            UpdateAboutTabStyles();
            UpdateVpnTabStyles();
            if (key == "network") SwitchNetworkTab(activeNetworkTab);
            if (key == "updates") SwitchAboutTab(activeAboutTab);
            if (key == "vpn") SwitchVpnTab(activeVpnTab);
            if (key == "hotspot") { if (hsAutoGateway) ApplyAutoHotspotGateway(); LayoutHotspotGatewayCard(); RefreshHotspotValidation(); RefreshHotspotScript(); UpdateHotspotButtonsAndTabs(); UpdateHotspotStatusLabels(); if (!hsDrvInfoLoaded) { var _d = RefreshWifiDriverInfoAsync(); } }
            if (key == "settings") RefreshSystemIntegrationToggles();
            RefreshHeaderMeta();
            if (key == "script") RefreshScript();
            if (key == "router") RefreshRouterScript();
            if (key == "vpn") { RefreshVpnScript(); UpdateVpnAppsStatusLabel(); if (string.IsNullOrEmpty(lastExternalIp)) { var _ = CheckExternalIpAsync(); } }
            if (key == "speedtest" && string.IsNullOrEmpty(lastExternalIp)) { var _ = CheckExternalIpAsync(); }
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
            if (netTabBar != null) netTabBar.BackColor = cCanvas;
            if (vpnTabBar != null) vpnTabBar.BackColor = cCanvas;
            if (netTabHost != null) netTabHost.BackColor = cCanvas;
            if (aboutTabBar != null) aboutTabBar.BackColor = cCanvas;
            if (aboutTabHost != null) aboutTabHost.BackColor = cCanvas;
            if (pnlNetSettingsBody != null) pnlNetSettingsBody.BackColor = cCanvas;
            if (pnlTopology != null) pnlTopology.BackColor = cCanvas;
            if (pnlAboutOverview != null) pnlAboutOverview.BackColor = cCanvas;
            if (pnlGuide != null) pnlGuide.BackColor = cCanvas;
            if (pnlDevices != null) pnlDevices.BackColor = cCanvas;
            if (pnlRouter != null) pnlRouter.BackColor = cCanvas;
            if (pnlVpn != null) pnlVpn.BackColor = cCanvas;
            if (pnlVpnMainBody != null) pnlVpnMainBody.BackColor = cCanvas;
            if (pnlVpnAppsBody != null) pnlVpnAppsBody.BackColor = cCanvas;
            if (pnlHotspot != null) pnlHotspot.BackColor = cCanvas;
            if (pnlSpeedTest != null) pnlSpeedTest.BackColor = cCanvas;
            if (pnlSettings != null) pnlSettings.BackColor = cCanvas;
            foreach (Panel sp in vSplitters) if (sp != null) sp.Invalidate();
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
            if (btnProfRename != null) { btnProfRename.BackColor = cCard; btnProfRename.ForeColor = cAccent; btnProfRename.FlatAppearance.BorderColor = cCardBorder; }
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

            btnUpdateApp.BackColor = cGreen; btnUpdateApp.ForeColor = Color.White;
            btnCheckUpdates.BackColor = cPrimary; btnCheckUpdates.ForeColor = Color.White;

            // Grid themes
            DataGridView[] grids = new DataGridView[] { gridPrinters, gridDevices, gridFiles, gridVpnApps };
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
            if (txtVpnScript != null) { txtVpnScript.BackColor = Color.FromArgb(16, 24, 34); txtVpnScript.ForeColor = Color.FromArgb(209, 224, 238); }
            if (txtVpnAppScript != null) { txtVpnAppScript.BackColor = Color.FromArgb(16, 24, 34); txtVpnAppScript.ForeColor = Color.FromArgb(209, 224, 238); }
            if (txtHsScript != null) { txtHsScript.BackColor = Color.FromArgb(16, 24, 34); txtHsScript.ForeColor = Color.FromArgb(209, 224, 238); }
            if (txtHsPktLog != null) { txtHsPktLog.BackColor = Color.FromArgb(13, 20, 28); txtHsPktLog.ForeColor = Color.FromArgb(184, 199, 212); }
            if (pnlHsPktGraph != null) { pnlHsPktGraph.BackColor = Color.FromArgb(16, 24, 34); pnlHsPktGraph.Invalidate(); }
            if (lblHsPktTxVal != null) lblHsPktTxVal.ForeColor = Color.FromArgb(52, 211, 153);
            if (lblHsPktRxVal != null) lblHsPktRxVal.ForeColor = Color.FromArgb(56, 189, 248);
            if (numVpnAppHttpPort != null) { numVpnAppHttpPort.BackColor = cInput; numVpnAppHttpPort.ForeColor = cText; }
            if (numVpnAppSocksPort != null) { numVpnAppSocksPort.BackColor = cInput; numVpnAppSocksPort.ForeColor = cText; }
            if (numHsMaxClients != null) { numHsMaxClients.BackColor = cInput; numHsMaxClients.ForeColor = cText; }
            if (numHsHttpPort != null) { numHsHttpPort.BackColor = cInput; numHsHttpPort.ForeColor = cText; }
            if (numHsSocksPort != null) { numHsSocksPort.BackColor = cInput; numHsSocksPort.ForeColor = cText; }
            if (pnlHsManualGw != null) pnlHsManualGw.BackColor = cCard;
            if (btnSetResetNetAll != null)
            {
                btnSetResetNetAll.BackColor = Color.FromArgb(217, 119, 6);
                btnSetResetNetAll.ForeColor = Color.White;
                btnSetResetNetAll.FlatAppearance.BorderColor = Color.FromArgb(245, 158, 11);
            }
            UpdateVpnAppsScriptTabStyles();
            UpdateHotspotButtonsAndTabs();
            if (speedGauge != null) { speedGauge.DarkMode = darkMode; speedGauge.Invalidate(); }
            if (gridSpeedHistory != null)
            {
                gridSpeedHistory.BackgroundColor = cInput;
                gridSpeedHistory.GridColor = cCardBorder;
                gridSpeedHistory.ColumnHeadersDefaultCellStyle.BackColor = cChrome;
                gridSpeedHistory.ColumnHeadersDefaultCellStyle.ForeColor = cTextMuted;
                gridSpeedHistory.DefaultCellStyle.BackColor = cCard;
                gridSpeedHistory.DefaultCellStyle.ForeColor = cText;
                gridSpeedHistory.DefaultCellStyle.SelectionBackColor = cNavActive;
                gridSpeedHistory.DefaultCellStyle.SelectionForeColor = cAccent;
            }
            UpdatePrivacyAndVpnButtons();

            UpdateIpModeUI();
            UpdateNavStyles();
            UpdateNetworkTabStyles();
            UpdateAboutTabStyles();
            UpdateVpnTabStyles();
            UpdateOsButtons();
            if (topoCanvas != null) { topoCanvas.DarkMode = darkMode; topoCanvas.Invalidate(); }
            if (netMapCanvas != null) { netMapCanvas.DarkMode = darkMode; netMapCanvas.Invalidate(); }
            if (netMapScroll != null) netMapScroll.BackColor = cInput;
            if (topoScroll != null) topoScroll.BackColor = cInput;
            // Match zoom TrackBar background seamlessly to the surrounding CardPanel theme
            if (trkNetMapZoom != null) { trkNetMapZoom.BackColor = cCard; trkNetMapZoom.ForeColor = cAccent; }
            if (trkTopoZoom != null) { trkTopoZoom.BackColor = cCard; trkTopoZoom.ForeColor = cAccent; }
            if (lblNetZoomHint != null) lblNetZoomHint.BackColor = cCard;
            if (lblTopoZoomHint != null) lblTopoZoomHint.BackColor = cCard;
            if (lblNetMapZoom != null) lblNetMapZoom.BackColor = cCard;
            if (lblTopoZoom != null) lblTopoZoom.BackColor = cCard;
            Button[] zoomBtns = new Button[] { btnNetMapZoomOut, btnNetMapZoomIn, btnNetMapZoomReset, btnNetMapExpand, btnTopoZoomOut, btnTopoZoomIn, btnTopoZoomReset, btnTopoExpand };
            foreach (var zb in zoomBtns)
            {
                if (zb == null) continue;
                zb.BackColor = cInput;
                zb.ForeColor = cText;
                zb.FlatAppearance.BorderColor = cCardBorder;
            }
            if (btnNetMapScan != null)
            {
                btnNetMapScan.BackColor = cNavActive;
                btnNetMapScan.ForeColor = cAccent;
                btnNetMapScan.FlatAppearance.BorderColor = cCardBorder;
            }
            if (btnTopoPingAll != null)
            {
                btnTopoPingAll.BackColor = cAccent;
                btnTopoPingAll.ForeColor = darkMode ? Color.FromArgb(16, 24, 34) : Color.White;
            }
            UpdateLivePingButtons();
            if (gridTopoDevices != null)
            {
                gridTopoDevices.BackgroundColor = cCard;
                gridTopoDevices.GridColor = cCardBorder;
                gridTopoDevices.DefaultCellStyle.BackColor = cInput;
                gridTopoDevices.DefaultCellStyle.ForeColor = cText;
                gridTopoDevices.DefaultCellStyle.SelectionBackColor = cNavActive;
                gridTopoDevices.DefaultCellStyle.SelectionForeColor = cAccent;
                gridTopoDevices.ColumnHeadersDefaultCellStyle.BackColor = cNavActive;
                gridTopoDevices.ColumnHeadersDefaultCellStyle.ForeColor = cText;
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
                else if (c is ToggleSwitch)
                {
                    ToggleSwitch ts = (ToggleSwitch)c;
                    ts.DarkMode = darkMode;
                    ts.ForeColor = cText;
                    ts.Invalidate();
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
                    if (c != btnAutoDetect && c != btnModeStatic && c != btnModeDhcp && c != btnCheckUpdates && c != btnUpdateApp && c != btnNetMapScan && c != btnTopoPingAll && c != btnTopoLiveAll && c != btnTopoLiveOne && c != btnTopoHideId && c != btnTopoVpn && c != btnVpnHideIp && c != btnVpnConnect && c != btnVpnMaxSec && c != btnVpnNewIp && c != btnVpnTest && c != btnVpnTabConn && c != btnVpnTabApps && c != btnVpnAppLaunch && c != btnVpnAppTunnelToggle && c != btnVpnAppOpenAdd && c != btnVpnAppAddInline && c != btnVpnAppSaveScr && c != btnHsToggle && c != btnHsMaxSec && c != btnHsDrvUpdate && c != btnHsDrvRollback && c != btnSetResetNetAll && c != btnSpeedStart && c != btnSpeedHideIp && c != btnNetTabSettings && c != btnNetTabTopology && c != btnAboutTabOverview && c != btnAboutTabGuide)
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
                kv.Value.Invalidate();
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
            navButtons["vpn"].Text = "VPN";
            if (navButtons.ContainsKey("hotspot")) navButtons["hotspot"].Text = isEn ? "Wi-Fi Hotspot" : "Точка Wi-Fi";
            navButtons["speedtest"].Text = isEn ? "Speed Test" : "Тест швидкості";
            navButtons["script"].Text = isEn ? "Generated Script" : "Готовий скрипт";
            if (navButtons.ContainsKey("settings")) navButtons["settings"].Text = isEn ? "Settings" : "Налаштування";
            navButtons["updates"].Text = isEn ? "About" : "Про програму";
            ApplySettingsLanguage();
            ApplyHotspotLanguage();
            if (btnNetTabSettings != null) btnNetTabSettings.Text = isEn ? "Network Settings" : "Параметри мережі";
            if (btnNetTabTopology != null) btnNetTabTopology.Text = isEn ? "Topology & Subnet" : "Топологія і підмережа";
            if (btnAboutTabOverview != null) btnAboutTabOverview.Text = isEn ? "Overview & Updates" : "Огляд та оновлення";
            if (btnAboutTabGuide != null) btnAboutTabGuide.Text = isEn ? "Guide" : "Інструкція";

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
            if (btnProfRename != null) btnProfRename.Text = "✎";
            btnProfDel.Text = "✕";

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

            btnUpdateApp.Text = (isEn ? "Update program" : "Оновити програму") + (string.IsNullOrEmpty(latestVersion) ? "" : " (v" + latestVersion + ")");
            btnCheckUpdates.Text = isEn ? "Check for updates" : "Перевірити оновлення";
            chkAutoCheck.Text = isEn ? "Auto-check for updates on launch" : "Автоперевірка оновлень при відкритті";
            if (lblAboutOverviewDesc != null)
            {
                lblAboutOverviewDesc.Text = isEn
                    ? "Advanced Network Master is a utility for fast local network setup, device diagnostics, and network printer installation.\r\n" +
                      "• Automatic detection and configuration of IPv4, subnet mask, gateway, DNS, DHCP, and printer permissions.\r\n" +
                      "• LAN scanning (PC, Printer, Phone), interactive zoomable/pannable maps, sorting, and live Ping with distance estimates.\r\n" +
                      "• Shared SMB folder browser, router Wi-Fi/LAN settings, script generator with DHCP rollback, and saved profiles."
                    : "Advanced Network Master — утиліта для швидкого налаштування локальної мережі, діагностики пристроїв і підключення принтерів.\r\n" +
                      "• Автоматичне визначення й налаштування IPv4, маски, шлюзу, DNS, DHCP та дозволів для мережевих принтерів.\r\n" +
                      "• Сканування локальної мережі (PC, Printer, Phone), інтерактивні схеми з масштабом, сортування, Ping та відстань.\r\n" +
                      "• Огляд спільних SMB-папок, налаштування роутера, генерація скриптів із відкатом до DHCP та профілі.";
            }
            if (lblAboutChangelogTitle != null) lblAboutChangelogTitle.Text = isEn ? "Version History" : "Історія змін";
            if (string.IsNullOrEmpty(latestVersion))
                lblUpdateStatus.Text = isEn ? "Current version: v" + AppVersion + " · Every change bumps +0.0.1" : "Поточна версія: v" + AppVersion + " · Кожна зміна +0.0.1";

            if (lblNetMapTitle != null)
                lblNetMapTitle.Text = isEn ? "Connected Network Devices (right-click for IP & folders)" : "Підключені пристрої мережі (правий клік — IP і папки)";
            if (btnNetMapScan != null)
                btnNetMapScan.Text = isEn ? "Scan devices" : "Сканувати пристрої";
            if (btnTopoPingAll != null)
                btnTopoPingAll.Text = isEn ? "Ping all" : "Пінг усіх";
            if (btnTopoPingOne != null)
                btnTopoPingOne.Text = isEn ? "Ping IP" : "Пінг IP";
            UpdateLivePingButtons();
            if (lblCalcTitle != null)
                lblCalcTitle.Text = isEn ? "IPv4 Subnet Calculator" : "Калькулятор підмережі IPv4";
            if (btnFromProfRef != null)
                btnFromProfRef.Text = isEn ? "From profile" : "З профілю";
            if (lblTopoPingStatus != null && string.IsNullOrEmpty(lblTopoPingStatus.Text))
                lblTopoPingStatus.Text = isEn ? "≈ Distance estimated from ICMP RTT / Wi-Fi signal" : "≈ Відстань приблизна (за ICMP RTT / Wi-Fi сигналом)";
            if (gridTopoDevices != null && gridTopoDevices.Columns.Count >= 6)
            {
                gridTopoDevices.Columns["Device"].HeaderText = isEn ? "Device" : "Пристрій";
                gridTopoDevices.Columns["Type"].HeaderText = isEn ? "Type" : "Тип";
                gridTopoDevices.Columns["Dist"].HeaderText = isEn ? "≈ Distance" : "≈ Відстань";
                gridTopoDevices.Columns["Status"].HeaderText = isEn ? "Status" : "Статус";
            }

            string[] sortLabels = isEn
                ? new string[] { "Sort: Default", "★ Favorites first", "Distance: Nearest", "Distance: Farthest", "Type: PC → Printer → Phone", "Type: Printer → PC → Phone", "Type: Phone → PC → Printer" }
                : new string[] { "За замовч.", "★ Вибрані спочатку", "Відстань: ближче → далі", "Відстань: далі → ближче", "Тип: PC → Printer → Phone", "Тип: Printer → PC → Phone", "Тип: Phone → PC → Printer" };
            ComboBox[] sortBoxes = new ComboBox[] { cmbNetMapSort, cmbTopoSort };
            foreach (var sb in sortBoxes)
            {
                if (sb == null) continue;
                int prevIdx = sb.SelectedIndex >= 0 ? sb.SelectedIndex : GetSortIndex(topoSortMode);
                sb.Items.Clear();
                sb.Items.AddRange(sortLabels);
                sb.SelectedIndex = Math.Min(prevIdx, sortLabels.Length - 1);
            }

            string zoomHintTxt = isEn ? "Ctrl+Scroll — zoom · Space+Drag — pan" : "Ctrl+колесо — масштаб · Space+миша — пересування";
            if (lblNetZoomHint != null) lblNetZoomHint.Text = zoomHintTxt;
            if (lblTopoZoomHint != null) lblTopoZoomHint.Text = zoomHintTxt;

            txtChangelog.Text = isEn
                ? "v" + AppVersion + " — Added 3-Engine Wi-Fi SoftAP fallback (WinRT Mobile Hotspot + WinRT WiFiDirectAdvertisementPublisher Legacy SoftAP bypass + Legacy NDIS Hosted Network) specifically fixing Intel Dual Band Wireless-N 7260 WiFiDeviceOff on Windows 11 25H2, plus a full Wi-Fi Adapter Driver Manager: automatic original driver & NDIS backup (pnputil /export-driver), Windows Update WHQL driver update + SoftAP NDIS tuning (No SMPS / U-APSD Off / Packet Coalescing Off), local .INF/.CAB driver installer (e.g. Intel 18.33.17.1), and native one-click Rollback to Original Driver (DiRollbackDriver + backup restore).\r\nv1.1.20 — Fixed Windows 11 25H2 ICS/SharedAccess startup order, phantom Wfd PnP checks, and Event Log diagnostics.\r\nv1.1.19 — Removed DNS override on virtual SoftAP adapter and cleaned PowerShell error dialogs."
                : "v" + AppVersion + " — Додано 3-движковий запуск Wi-Fi SoftAP (WinRT Mobile Hotspot → автоматичний обхід через WinRT WiFiDirectAdvertisementPublisher Legacy SoftAP → класичний NDIS Hosted Network) для усунення WiFiDeviceOff на Intel Dual Band Wireless-N 7260 під Windows 11 25H2, а також менеджер драйвера Wi-Fi: автобекап оригінального драйвера й NDIS-параметрів (pnputil /export-driver), оновлення WHQL-драйвера через Windows Update + оптимізація SoftAP (No SMPS / U-APSD / Packet Coalescing), встановлення .INF/.CAB пакетів (напр. Intel 18.33.17.1) і відкат до оригінального драйвера (DiRollbackDriver + відновлення з бекапу).\r\nv1.1.20 — Виправлено порядок запуску ICS/SharedAccess, перевірку Wi-Fi Direct PnP та зчитування журналу подій Windows.\r\nv1.1.19 — Прибрано зміну DNS на віртуальному SoftAP адаптері та очищено діалоги помилок.";

            ApplyVpnAndSpeedLanguage();
            ApplyTooltips();
            RefreshHeaderMeta();
            RefreshGuide();
        }

        private void ApplyTooltips()
        {
            if (appTip == null) return;
            appTip.SetToolTip(navButtons["network"], isEn ? "IPv4, DNS, device map, topology, and Ping" : "Налаштування IPv4, DNS, карта пристроїв, топологія та Ping");
            appTip.SetToolTip(navButtons["printers"], isEn ? "Add, discover, and install network printers" : "Додавання, пошук і встановлення мережевих принтерів");
            appTip.SetToolTip(navButtons["devices"], isEn ? "Scan LAN devices and browse shared SMB folders" : "Сканування локальної мережі та огляд спільних SMB-папок");
            appTip.SetToolTip(navButtons["router"], isEn ? "Configure router Wi-Fi, LAN/DHCP, and security" : "Налаштування Wi-Fi, LAN/DHCP і безпеки роутера");
            appTip.SetToolTip(navButtons["vpn"], isEn ? "Route all traffic via VPN, pick location, and hide IP" : "Перенаправлення всього трафіку через VPN, вибір локації та маскування IP");
            if (navButtons.ContainsKey("hotspot")) appTip.SetToolTip(navButtons["hotspot"], isEn ? "Share VPN-routed Wi-Fi with a dedicated gateway exclusively for hotspot clients" : "Роздача Wi-Fi із VPN-трафіком та окремим шлюзом тільки для точки доступу");
            appTip.SetToolTip(navButtons["speedtest"], isEn ? "Graphical speed test with current IP display" : "Графічний тест швидкості інтернету та показ вашого IP");
            appTip.SetToolTip(navButtons["script"], isEn ? "Generate setup or DHCP rollback script" : "Генерація скрипту налаштування або відкату до DHCP");
            if (navButtons.ContainsKey("settings")) appTip.SetToolTip(navButtons["settings"], isEn ? "Windows startup, Desktop shortcut, and file-manager context menu" : "Автозапуск Windows, ярлик на робочому столі та контекстне меню для VPN");
            appTip.SetToolTip(navButtons["updates"], isEn ? "Overview, guide, updates, and changelog" : "Опис функціоналу, інструкція, оновлення та історія змін");

            if (btnNetTabSettings != null) appTip.SetToolTip(btnNetTabSettings, isEn ? "Device map, IPv4, DNS, and auto actions" : "Карта пристроїв, IPv4, DNS та автодії");
            if (btnNetTabTopology != null) appTip.SetToolTip(btnNetTabTopology, isEn ? "Topology diagram, distance, Ping, and subnet calculator" : "Схема мережі, відстань, Ping та калькулятор підмережі");
            if (btnAboutTabOverview != null) appTip.SetToolTip(btnAboutTabOverview, isEn ? "Overview, update check, and changelog" : "Огляд можливостей, перевірка оновлень та історія змін");
            if (btnAboutTabGuide != null) appTip.SetToolTip(btnAboutTabGuide, isEn ? "Execution guide and FAQ" : "Покрокова інструкція із запуску та FAQ");

            appTip.SetToolTip(btnLangUa, "Українська мова інтерфейсу");
            appTip.SetToolTip(btnLangEn, "English interface language");
            appTip.SetToolTip(btnTheme, isEn ? "Toggle Dark / Light theme" : "Перемкнути темну (Dark) / світлу тему");
            appTip.SetToolTip(btnQuickDownload, isEn ? "Save generated setup script" : "Зберегти готовий скрипт налаштування");
            appTip.SetToolTip(btnOsWin, isEn ? "Target Windows scripts" : "Команди та скрипт для Windows");
            appTip.SetToolTip(btnOsLinux, isEn ? "Target Linux scripts" : "Команди та скрипт для Linux");
            appTip.SetToolTip(btnOsMac, isEn ? "Target macOS scripts" : "Команди та скрипт для macOS");

            appTip.SetToolTip(btnProfSave, isEn ? "Save current settings as profile" : "Зберегти поточні налаштування як профіль");
            if (btnProfRename != null) appTip.SetToolTip(btnProfRename, isEn ? "Rename selected profile" : "Перейменувати вибраний профіль");
            appTip.SetToolTip(btnProfDel, isEn ? "Delete selected profile" : "Видалити вибраний профіль");
            appTip.SetToolTip(lstProfiles, isEn ? "Double-click to load a saved profile" : "Подвійний клік — завантажити профіль");

            appTip.SetToolTip(btnAutoDetect, isEn ? "Detect active network adapter, IP, gateway, and DNS" : "Автовизначити активний адаптер, IP, шлюз і DNS");
            appTip.SetToolTip(btnModeStatic, isEn ? "Use static IPv4 address" : "Фіксована IPv4-адреса");
            appTip.SetToolTip(btnModeDhcp, isEn ? "Obtain IPv4 automatically from router" : "Автоматичне отримання IP від роутера");
            appTip.SetToolTip(btnApplyNet, isEn ? "Apply network settings and printers (Admin)" : "Застосувати параметри мережі та принтерів");
            appTip.SetToolTip(btnRollbackNet, isEn ? "Reset active adapter back to DHCP" : "Повернути адаптер у режим DHCP");

            if (btnNetMapScan != null) appTip.SetToolTip(btnNetMapScan, isEn ? "Scan connected devices in the active LAN" : "Сканувати всі пристрої в поточній мережі");
            if (btnNetMapExpand != null) appTip.SetToolTip(btnNetMapExpand, netMapExpanded ? (isEn ? "Restore diagram size" : "Зменшити вікно схеми") : (isEn ? "Expand diagram window" : "Збільшити вікно схеми"));
            if (btnNetMapZoomOut != null) appTip.SetToolTip(btnNetMapZoomOut, isEn ? "Zoom out (-10%)" : "Зменшити масштаб (-10%)");
            if (btnNetMapZoomIn != null) appTip.SetToolTip(btnNetMapZoomIn, isEn ? "Zoom in (+10%)" : "Збільшити масштаб (+10%)");
            if (btnNetMapZoomReset != null) appTip.SetToolTip(btnNetMapZoomReset, isEn ? "Reset zoom to 100%" : "Скинути масштаб до 100%");
            if (trkNetMapZoom != null) appTip.SetToolTip(trkNetMapZoom, isEn ? "Adjust diagram zoom" : "Повзунок масштабу схеми");
            if (cmbNetMapSort != null) appTip.SetToolTip(cmbNetMapSort, isEn ? "Sort devices by distance or type" : "Сортування пристроїв за відстанню або типом");

            if (btnTopoPingAll != null) appTip.SetToolTip(btnTopoPingAll, isEn ? "One-shot Ping for all devices on the diagram" : "Одноразовий Ping для всіх пристроїв на схемі");
            if (btnTopoLiveAll != null) appTip.SetToolTip(btnTopoLiveAll, topoLiveAll ? (isEn ? "Stop continuous dynamic Ping for all devices" : "Зупинити постійний динамічний Ping усіх пристроїв") : (isEn ? "Start continuous real-time Ping for all devices" : "Запустити постійний динамічний Ping усіх пристроїв"));
            if (btnTopoPingOne != null) appTip.SetToolTip(btnTopoPingOne, isEn ? "One-shot Ping for the entered IP address" : "Одноразовий Ping для вказаного IP");
            if (btnTopoLiveOne != null) appTip.SetToolTip(btnTopoLiveOne, isEn ? "Toggle continuous real-time Ping for the entered IP" : "Увімкнути/вимкнути постійний динамічний Ping для вказаного IP");
            if (btnTopoExpand != null) appTip.SetToolTip(btnTopoExpand, topoExpanded ? (isEn ? "Restore diagram size" : "Зменшити вікно схеми") : (isEn ? "Expand diagram window" : "Збільшити вікно схеми"));
            if (btnTopoZoomOut != null) appTip.SetToolTip(btnTopoZoomOut, isEn ? "Zoom out (-10%)" : "Зменшити масштаб (-10%)");
            if (btnTopoZoomIn != null) appTip.SetToolTip(btnTopoZoomIn, isEn ? "Zoom in (+10%)" : "Збільшити масштаб (+10%)");
            if (btnTopoZoomReset != null) appTip.SetToolTip(btnTopoZoomReset, isEn ? "Reset zoom to 100%" : "Скинути масштаб до 100%");
            if (trkTopoZoom != null) appTip.SetToolTip(trkTopoZoom, isEn ? "Adjust diagram zoom" : "Повзунок масштабу схеми");
            if (cmbTopoSort != null) appTip.SetToolTip(cmbTopoSort, isEn ? "Sort devices by distance or type" : "Сортування пристроїв за відстанню або типом");
            if (btnFromProfRef != null) appTip.SetToolTip(btnFromProfRef, isEn ? "Load IP and mask from network settings" : "Підставити IP і маску з налаштувань мережі");

            appTip.SetToolTip(btnScanPrinters, isEn ? "Find network printers on ports 9100/631/515" : "Пошук принтерів у мережі (9100/631/515)");
            appTip.SetToolTip(btnAddPrinter, isEn ? "Add a printer manually" : "Додати новий принтер вручну");
            appTip.SetToolTip(btnInstallPrinters, isEn ? "Install selected printers with drivers" : "Встановити обрані принтери з драйверами");
            appTip.SetToolTip(btnDefaultPrinter, isEn ? "Set selected printer as default" : "Зробити вибраний принтер основним");
            appTip.SetToolTip(btnEditPrinter, isEn ? "Edit selected printer" : "Редагувати вибраний принтер");
            appTip.SetToolTip(btnDelPrinter, isEn ? "Remove selected printer from list" : "Видалити вибраний принтер");

            appTip.SetToolTip(btnScanLan, isEn ? "Discover PCs, printers, and phones on your LAN" : "Знайти ПК, принтери та телефони у мережі");
            appTip.SetToolTip(btnListShares, isEn ? "List accessible SMB shared folders" : "Отримати список доступних SMB-папок");
            appTip.SetToolTip(btnDevAddPrinter, isEn ? "Add selected printer device to Printers list" : "Додати вибраний принтер до списку");
            appTip.SetToolTip(btnDevOpenWeb, isEn ? "Open device web interface in browser" : "Відкрити веб-панель пристрою у браузері");
            appTip.SetToolTip(btnOpenExplorer, isEn ? "Open shared folder in Windows Explorer" : "Відкрити мережеву папку у Провіднику");
            appTip.SetToolTip(btnCopyUnc, isEn ? "Copy UNC network path" : "Скопіювати мережевий шлях UNC");

            appTip.SetToolTip(btnRouterUnlock, isEn ? "Unlock router settings in memory" : "Розблокувати форму налаштування роутера");
            appTip.SetToolTip(btnRouterLock, isEn ? "Lock and clear credentials from memory" : "Заблокувати та очистити пароль з пам’яті");
            appTip.SetToolTip(btnRouterTest, isEn ? "Check router reachability" : "Перевірити доступність роутера");
            appTip.SetToolTip(btnRouterWeb, isEn ? "Open router web admin page" : "Відкрити веб-панель роутера");
            appTip.SetToolTip(btnRouterCopy, isEn ? "Copy generated router script" : "Скопіювати скрипт для роутера");
            appTip.SetToolTip(btnRouterSave, isEn ? "Save generated router script to file" : "Зберегти скрипт роутера у файл");

            appTip.SetToolTip(btnScrApply, isEn ? "Script that applies current settings" : "Скрипт застосування налаштувань");
            appTip.SetToolTip(btnScrRollback, isEn ? "Script that reverts adapter to DHCP" : "Скрипт відкату до DHCP");
            appTip.SetToolTip(btnScrCopy, isEn ? "Copy script to clipboard" : "Скопіювати скрипт у буфер обміну");
            appTip.SetToolTip(btnScrSave, isEn ? "Save script to disk" : "Зберегти скрипт у файл");
            appTip.SetToolTip(btnScrRun, isEn ? "Run script on this PC" : "Виконати скрипт на цьому ПК");

            appTip.SetToolTip(btnCheckUpdates, isEn ? "Check for a newer version of Advanced Network Master" : "Перевірити наявність нової версії програми");
            appTip.SetToolTip(btnUpdateApp, isEn ? "Download and launch the updated version" : "Завантажити та запустити нову версію");

            string spTip = isEn ? "Drag vertically to resize panel" : "Потягніть угору/вниз, щоб змінити висоту";
            foreach (Panel sp in vSplitters) if (sp != null) appTip.SetToolTip(sp, spTip);
        }

        private void RefreshHeaderMeta()
        {
            string title = navButtons[activeSection].Text;
            if (activeSection == "printers") title = isEn ? "Network Printers" : "Мережеві принтери";
            string sub = "";
            if (activeSection == "network") sub = activeNetworkTab == "topology"
                ? (isEn ? "Visual network diagram, approximate distance, ping, and IPv4 subnet calculator" : "Візуальна схема локальної мережі, відстань, пінг та калькулятор підмережі")
                : (isEn ? "Configure IPv4, DNS, auto-detection, printer permissions, and network topology" : "Вкажіть параметри IPv4, DNS, автовиявлення, дозволи для принтерів і топологію мережі");
            else if (activeSection == "printers") sub = isEn ? "Add printers manually or discover them on the LAN with Windows Update drivers" : "Додайте принтери вручну або виявіть їх у мережі з драйверами Windows Update";
            else if (activeSection == "devices") sub = isEn ? "Scan all connected LAN devices and browse accessible shared folders and files natively" : "Виявлення всіх пристроїв локальної мережі та живий огляд доступних SMB-папок і файлів";
            else if (activeSection == "router") sub = isEn ? "Configure Wi-Fi, LAN/DHCP, and security options after entering router credentials" : "Керування Wi-Fi, LAN/DHCP і безпекою роутера після введення логіну та паролю";
            else if (activeSection == "vpn") sub = isEn ? "Route all traffic through a full-tunnel VPN, pick a location, and mask your IP" : "Перенаправлення всього трафіку через VPN, вибір локації та приховування IP-адреси";
            else if (activeSection == "hotspot") sub = isEn ? "Share Wi-Fi routed through VPN with an isolated gateway dedicated exclusively to hotspot clients" : "Роздача Wi-Fi із маршрутизацією через VPN та виділеним шлюзом тільки для точки доступу";
            else if (activeSection == "speedtest") sub = isEn ? "Measure live Ping, Jitter, Download, and Upload speeds alongside your current IP" : "Вимірювання Ping, Jitter, Download і Upload із графіком та показом вашого IP";
            else if (activeSection == "script") sub = isEn ? "Copy, save, or execute the automation script directly" : "Скопіюйте, збережіть або запустіть згенерований скрипт";
            else if (activeSection == "settings") sub = isEn ? "Windows startup launch, Desktop shortcut, and file-manager context menu for VPN" : "Автозапуск Windows, ярлик на робочому столі та контекстне меню файлових менеджерів для VPN";
            else if (activeSection == "updates" || activeSection == "guide") sub = isEn ? "Feature overview, execution guide, updates, and changelog" : "Короткий опис функціоналу, інструкція із запуску, оновлення та історія змін";

            if (activeSection == "vpn") title = isEn ? "VPN & Traffic Routing" : "VPN та захист трафіку";
            else if (activeSection == "hotspot") title = isEn ? "VPN Wi-Fi Hotspot" : "Точка Wi-Fi доступу з VPN";
            else if (activeSection == "speedtest") title = isEn ? "Internet Speed Test" : "Тест швидкості інтернету";
            else if (activeSection == "settings") title = isEn ? "App Settings" : "Налаштування програми";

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
                if (IsSafeHttpUrl(url))
                {
                    try { Process.Start(url.Trim()); } catch { }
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
            c.PingRequested += async (ip) =>
            {
                if (txtTopoPingIp != null) txtTopoPingIp.Text = ip;
                await PingSingleDeviceAsync(ip, true);
            };
            c.RenameRequested += (key, defName) => PromptRenameDevice(key, defName);
            c.ToggleFavoriteRequested += (key) => ToggleDeviceFavorite(key);
        }

        private static string[] SortModeKeys = new string[] { "default", "favorites", "distance_asc", "distance_desc", "type_pc", "type_printer", "type_phone" };

        private int GetSortIndex(string mode)
        {
            for (int i = 0; i < SortModeKeys.Length; i++)
            {
                if (string.Equals(SortModeKeys[i], mode, StringComparison.OrdinalIgnoreCase)) return i;
            }
            return 0;
        }

        private void ApplySortSelection(int idx)
        {
            if (idx < 0 || idx >= SortModeKeys.Length) idx = 0;
            topoSortMode = SortModeKeys[idx];
            if (cmbNetMapSort != null && cmbNetMapSort.SelectedIndex != idx) cmbNetMapSort.SelectedIndex = idx;
            if (cmbTopoSort != null && cmbTopoSort.SelectedIndex != idx) cmbTopoSort.SelectedIndex = idx;
            RefreshTopology();
        }

        private string ResolveDeviceName(string key, string fallback)
        {
            string val;
            if (!string.IsNullOrEmpty(key) && customDeviceNames.TryGetValue(key, out val) && !string.IsNullOrWhiteSpace(val))
                return val.Trim();
            return fallback;
        }

        private string ResolveTopoDeviceKey(string ip, string typeText)
        {
            string gw = txtGw != null ? txtGw.Text.Trim() : "";
            string myIp = txtIp != null ? txtIp.Text.Trim() : "";
            if (!string.IsNullOrEmpty(gw) && string.Equals(ip, gw, StringComparison.OrdinalIgnoreCase)) return "router";
            if (!string.IsNullOrEmpty(myIp) && string.Equals(ip, myIp, StringComparison.OrdinalIgnoreCase)) return "workstation";
            if (typeText != null && typeText.IndexOf("Printer (", StringComparison.OrdinalIgnoreCase) >= 0) return "printer-" + ip.ToLowerInvariant();
            if (typeText == "Manual IP" || typeText == "Вручну") return "custom-" + ip.ToLowerInvariant();
            return "lan-" + ip.ToLowerInvariant();
        }

        private void ToggleDeviceFavorite(string key)
        {
            if (string.IsNullOrEmpty(key)) return;
            if (favoriteDevices.Contains(key)) favoriteDevices.Remove(key);
            else favoriteDevices.Add(key);
            SaveSettings();
            RefreshTopology();
        }

        private void PromptRenameDevice(string key, string defaultName)
        {
            if (string.IsNullOrEmpty(key)) return;
            string cur = ResolveDeviceName(key, defaultName ?? key);
            using (Form dlg = new Form())
            {
                dlg.Text = isEn ? "Rename device" : "Перейменувати пристрій";
                dlg.Size = new Size(380, 168);
                dlg.FormBorderStyle = FormBorderStyle.FixedDialog;
                dlg.MaximizeBox = false;
                dlg.MinimizeBox = false;
                dlg.StartPosition = FormStartPosition.CenterParent;
                dlg.BackColor = cCanvas;
                dlg.ForeColor = cText;
                dlg.Font = new Font("Segoe UI", 9.0f);

                Label lbl = new Label { Text = isEn ? ("Device name (default: " + defaultName + "):") : ("Назва пристрою (за замовч.: " + defaultName + "):"), Location = new Point(16, 14), Size = new Size(332, 20), AutoEllipsis = true, ForeColor = cText };
                TextBox txt = new TextBox { Text = cur, Location = new Point(16, 40), Size = new Size(332, 24), BackColor = cInput, ForeColor = cText, BorderStyle = BorderStyle.FixedSingle };
                Button btnReset = new Button { Text = isEn ? "Reset" : "Скинути", Location = new Point(16, 80), Size = new Size(82, 28), FlatStyle = FlatStyle.Flat, BackColor = cCard, ForeColor = cTextMuted };
                btnReset.FlatAppearance.BorderColor = cCardBorder;
                btnReset.Click += (rs, re) => { txt.Text = ""; dlg.DialogResult = DialogResult.OK; dlg.Close(); };
                Button btnOk = new Button { Text = isEn ? "Save" : "Зберегти", DialogResult = DialogResult.OK, Location = new Point(176, 80), Size = new Size(84, 28), FlatStyle = FlatStyle.Flat, BackColor = cPrimary, ForeColor = Color.White };
                btnOk.FlatAppearance.BorderSize = 0;
                Button btnCancel = new Button { Text = isEn ? "Cancel" : "Скасувати", DialogResult = DialogResult.Cancel, Location = new Point(266, 80), Size = new Size(82, 28), FlatStyle = FlatStyle.Flat, BackColor = cCard, ForeColor = cText };
                btnCancel.FlatAppearance.BorderColor = cCardBorder;

                dlg.Controls.AddRange(new Control[] { lbl, txt, btnReset, btnOk, btnCancel });
                dlg.AcceptButton = btnOk;
                dlg.CancelButton = btnCancel;
                txt.SelectAll();

                if (dlg.ShowDialog(this) == DialogResult.OK)
                {
                    string nextName = txt.Text.Trim();
                    if (string.IsNullOrEmpty(nextName)) customDeviceNames.Remove(key);
                    else customDeviceNames[key] = nextName;
                    SaveSettings();
                    RefreshTopology();
                }
            }
        }

        private void SetCanvasZoom(TopologyCanvas c, ref float field, float nextZoom, Label lbl, TrackBar trk)
        {
            if (nextZoom < 0.5f) nextZoom = 0.5f;
            if (nextZoom > 2.0f) nextZoom = 2.0f;
            field = (float)Math.Round(nextZoom, 2);
            if (lbl != null) lbl.Text = Math.Round(field * 100) + "%";
            int pct = Math.Max(50, Math.Min(200, (int)Math.Round(field * 100)));
            if (trk != null && trk.Value != pct) trk.Value = pct;
            if (c != null) SyncCanvas(c);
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
            c.PingLatency = topoPingLatency;
            c.PingFailed = topoPingFailed;
            c.WorkstationDistance = workstationDistance;
            c.SortMode = topoSortMode;
            c.HideLocalIdentity = hideLocalIdentity;
            c.VpnRouteEnabled = vpnRouteEnabled;
            c.CustomNames = customDeviceNames;
            c.FavoriteKeys = favoriteDevices;
            float z = c == netMapCanvas ? netMapZoom : topoZoom;
            c.Zoom = z;
            int baseH = c.CalculateRequiredHeight();
            int baseW = 840;
            if (c == netMapCanvas && netMapScroll != null)
                baseW = Math.Max(640, netMapScroll.ClientSize.Width - 2);
            else if (c == topoCanvas && topoScroll != null)
                baseW = Math.Max(640, topoScroll.ClientSize.Width - 2);
            c.LogicalWidth = baseW;
            int targetW = (int)Math.Round(baseW * z);
            int targetH = (int)Math.Round(Math.Max(c == topoCanvas ? 276 : 250, baseH) * z);
            if (c.Width != targetW) c.Width = targetW;
            if (c.Height != targetH) c.Height = targetH;
            c.Invalidate();
        }

        private string DetectWifiDistanceEstimate()
        {
            try
            {
                string outTxt = RunCmd("netsh", "wlan show interfaces");
                Match m = Regex.Match(outTxt, @"Signal\s*:\s*(\d+)\s*%", RegexOptions.IgnoreCase);
                if (m.Success)
                {
                    int sig;
                    if (int.TryParse(m.Groups[1].Value, out sig))
                    {
                        if (sig >= 88) return isEn ? ("≈ 1–5 m (Wi-Fi " + sig + "%)") : ("≈ 1–5 м (Wi-Fi " + sig + "%)");
                        if (sig >= 72) return isEn ? ("≈ 5–12 m (Wi-Fi " + sig + "%)") : ("≈ 5–12 м (Wi-Fi " + sig + "%)");
                        if (sig >= 55) return isEn ? ("≈ 12–22 m (Wi-Fi " + sig + "%)") : ("≈ 12–22 м (Wi-Fi " + sig + "%)");
                        if (sig >= 38) return isEn ? ("≈ 22–35 m (Wi-Fi " + sig + "%)") : ("≈ 22–35 м (Wi-Fi " + sig + "%)");
                        return isEn ? ("≈ 35+ m (Wi-Fi " + sig + "%)") : ("≈ 35+ м (Wi-Fi " + sig + "%)");
                    }
                }
            }
            catch { }
            return "";
        }

        private async Task PingSingleDeviceAsync(string rawIp, bool showPopup)
        {
            string ip = (rawIp ?? "").Trim();
            if (string.IsNullOrEmpty(ip))
            {
                if (showPopup) MessageBox.Show(isEn ? "Enter an IP address to ping." : "Введіть IP-адресу для перевірки Ping.", AppName, MessageBoxButtons.OK, MessageBoxIcon.Information);
                return;
            }
            EnsureCustomTopoIp(ip);
            if (lblTopoPingStatus != null) lblTopoPingStatus.Text = (isEn ? "Pinging " : "Пінг ") + ip + "...";
            if (btnTopoPingOne != null) btnTopoPingOne.Enabled = false;
            int avgRtt = -1;
            int okCount = 0;
            await Task.Run(() =>
            {
                int total = 0;
                for (int k = 0; k < 2; k++)
                {
                    try
                    {
                        using (Ping p = new Ping())
                        {
                            PingReply rep = hideLocalIdentity
                                ? p.Send(ip, 1000, new byte[8], new PingOptions(64, false))
                                : p.Send(ip, 1000);
                            if (rep != null && rep.Status == IPStatus.Success)
                            {
                                total += (int)rep.RoundtripTime;
                                okCount++;
                            }
                        }
                    }
                    catch { }
                }
                if (okCount > 0) avgRtt = total / okCount;
            });

            RecordTopoPingSample(ip, okCount > 0, avgRtt);
            string gwIp = txtGw.Text.Trim();
            bool isGw = !string.IsNullOrEmpty(gwIp) && string.Equals(ip, gwIp, StringComparison.OrdinalIgnoreCase);
            string distTxt = TopologyCanvas.EstimateDistance(avgRtt, isGw, isEn);
            if (lblTopoPingStatus != null)
            {
                lblTopoPingStatus.Text = okCount > 0
                    ? (ip + ": " + avgRtt + " ms · " + distTxt + " (" + okCount + "/2)")
                    : (ip + ": " + (isEn ? "Timeout (0/2)" : "Таймаут (0/2)"));
            }
            if (btnTopoPingOne != null) btnTopoPingOne.Enabled = true;
            RefreshTopology();
            if (showPopup)
            {
                string msg = okCount > 0
                    ? ((isEn ? "Host is reachable: " : "Пристрій відповідає: ") + ip + "\nRTT: " + avgRtt + " ms (" + okCount + "/2)\n" + (isEn ? "Approx. distance from router: " : "Приблизна відстань від роутера: ") + distTxt)
                    : ((isEn ? "No ping reply from: " : "Немає відповіді на Ping від: ") + ip);
                MessageBox.Show(msg, "Ping", MessageBoxButtons.OK, okCount > 0 ? MessageBoxIcon.Information : MessageBoxIcon.Warning);
            }
        }

        private void EnsureCustomTopoIp(string ip)
        {
            string clean = (ip ?? "").Trim();
            if (string.IsNullOrEmpty(clean)) return;
            foreach (string existing in topoCustomIps)
                if (string.Equals(existing, clean, StringComparison.OrdinalIgnoreCase)) return;
            if (string.Equals(txtGw.Text.Trim(), clean, StringComparison.OrdinalIgnoreCase)) return;
            if (string.Equals(txtIp.Text.Trim(), clean, StringComparison.OrdinalIgnoreCase)) return;
            foreach (var p in printers)
                if (p.Enabled && string.Equals((p.Host ?? "").Trim(), clean, StringComparison.OrdinalIgnoreCase)) return;
            foreach (var d in lanDevices)
                if (string.Equals((d.Ip ?? "").Trim(), clean, StringComparison.OrdinalIgnoreCase)) return;
            topoCustomIps.Add(clean);
        }

        private void RecordTopoPingSample(string ip, bool ok, int rttMs)
        {
            int sCnt = 0;
            topoPingSent.TryGetValue(ip, out sCnt);
            topoPingSent[ip] = sCnt + 1;
            int oCnt = 0;
            topoPingOk.TryGetValue(ip, out oCnt);
            if (ok)
            {
                topoPingOk[ip] = oCnt + 1;
                topoPingLatency[ip] = rttMs;
                topoPingFailed.Remove(ip);
            }
            else
            {
                topoPingOk[ip] = oCnt;
                topoPingLatency.Remove(ip);
                topoPingFailed.Add(ip);
            }
        }

        private List<string> CollectAllTopoTargets()
        {
            HashSet<string> targets = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            string gw = txtGw.Text.Trim();
            if (!string.IsNullOrEmpty(gw)) targets.Add(gw);
            string myIp = txtIp.Text.Trim();
            if (!hideLocalIdentity && !string.IsNullOrEmpty(myIp)) targets.Add(myIp);
            foreach (var p in printers) { if (p.Enabled && !string.IsNullOrWhiteSpace(p.Host)) targets.Add(p.Host.Trim()); }
            foreach (var d in lanDevices) { if (!string.IsNullOrWhiteSpace(d.Ip)) targets.Add(d.Ip.Trim()); }
            foreach (var c in topoCustomIps) { if (!string.IsNullOrWhiteSpace(c)) targets.Add(c.Trim()); }
            return new List<string>(targets);
        }

        private void UpdateLivePingButtons()
        {
            Color greenBg = darkMode ? Color.FromArgb(24, 56, 46) : Color.FromArgb(224, 245, 234);
            Color greenFg = darkMode ? Color.FromArgb(74, 222, 128) : Color.FromArgb(21, 128, 61);
            Color greenBr = darkMode ? Color.FromArgb(34, 197, 94) : Color.FromArgb(74, 222, 128);
            Color stopBg = Color.FromArgb(220, 38, 38);

            if (btnTopoLiveAll != null)
            {
                btnTopoLiveAll.Text = topoLiveAll ? (isEn ? "■ Stop all" : "■ Стоп усі") : (isEn ? "● Live all" : "● Live усі");
                btnTopoLiveAll.BackColor = topoLiveAll ? stopBg : greenBg;
                btnTopoLiveAll.ForeColor = topoLiveAll ? Color.White : greenFg;
                btnTopoLiveAll.FlatAppearance.BorderColor = topoLiveAll ? stopBg : greenBr;
                if (appTip != null) appTip.SetToolTip(btnTopoLiveAll, topoLiveAll ? (isEn ? "Stop continuous dynamic Ping for all devices" : "Зупинити постійний динамічний Ping усіх пристроїв") : (isEn ? "Start continuous real-time Ping for all devices" : "Запустити постійний динамічний Ping усіх пристроїв"));
            }

            if (btnTopoLiveOne != null)
            {
                string curIp = txtTopoPingIp != null ? txtTopoPingIp.Text.Trim() : "";
                bool curActive = !string.IsNullOrEmpty(curIp) && topoLiveIps.Contains(curIp);
                btnTopoLiveOne.Text = curActive ? (isEn ? "■ Stop IP" : "■ Стоп IP") : (isEn ? "● Live IP" : "● Live IP");
                btnTopoLiveOne.BackColor = curActive ? stopBg : greenBg;
                btnTopoLiveOne.ForeColor = curActive ? Color.White : greenFg;
                btnTopoLiveOne.FlatAppearance.BorderColor = curActive ? stopBg : greenBr;
            }
        }

        private void SyncLivePingTimer()
        {
            if (topoLiveTimer == null) return;
            bool need = topoLiveAll || topoLiveIps.Count > 0;
            if (need && !topoLiveTimer.Enabled) topoLiveTimer.Start();
            else if (!need && topoLiveTimer.Enabled) topoLiveTimer.Stop();
        }

        private void ToggleLivePingAll()
        {
            topoLiveAll = !topoLiveAll;
            if (topoLiveAll && CollectAllTopoTargets().Count == 0)
            {
                topoLiveAll = false;
                MessageBox.Show(isEn ? "No devices found yet. Run Auto-detect, Scan LAN, or enter an IP." : "Поки немає пристроїв. Виконайте автовиявлення, сканування LAN або введіть IP.", AppName, MessageBoxButtons.OK, MessageBoxIcon.Information);
            }
            UpdateLivePingButtons();
            SyncLivePingTimer();
            RefreshTopology();
            if (topoLiveAll) { var _ = RunLivePingTickAsync(); }
        }

        private void ToggleLivePingIp(string rawIp)
        {
            string ip = (rawIp ?? "").Trim();
            if (string.IsNullOrEmpty(ip))
            {
                MessageBox.Show(isEn ? "Enter an IP address for live Ping." : "Введіть IP-адресу для постійного динамічного Ping.", AppName, MessageBoxButtons.OK, MessageBoxIcon.Information);
                return;
            }
            EnsureCustomTopoIp(ip);
            if (topoLiveIps.Contains(ip)) topoLiveIps.Remove(ip);
            else topoLiveIps.Add(ip);
            UpdateLivePingButtons();
            SyncLivePingTimer();
            RefreshTopology();
            if (topoLiveIps.Contains(ip)) { var _ = RunLivePingTickAsync(); }
        }

        private async Task RunLivePingTickAsync()
        {
            if (topoLiveTickBusy) return;
            HashSet<string> targetSet = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            if (topoLiveAll)
            {
                foreach (string ip in CollectAllTopoTargets()) targetSet.Add(ip);
            }
            foreach (string ip in topoLiveIps)
            {
                if (!string.IsNullOrWhiteSpace(ip)) targetSet.Add(ip.Trim());
            }
            if (targetSet.Count == 0) { SyncLivePingTimer(); return; }

            topoLiveTickBusy = true;
            List<string> list = new List<string>(targetSet);
            Dictionary<string, int> okMap = new Dictionary<string, int>(StringComparer.OrdinalIgnoreCase);
            List<string> failList = new List<string>();
            object lk = new object();

            try
            {
                await Task.Run(() =>
                {
                    Parallel.ForEach(list, new ParallelOptions { MaxDegreeOfParallelism = 12 }, ip =>
                    {
                        bool ok = false;
                        int rtt = -1;
                        try
                        {
                            using (Ping p = new Ping())
                            {
                                PingReply rep = hideLocalIdentity
                                    ? p.Send(ip, 850, new byte[8], new PingOptions(64, false))
                                    : p.Send(ip, 850);
                                if (rep != null && rep.Status == IPStatus.Success)
                                {
                                    ok = true;
                                    rtt = (int)rep.RoundtripTime;
                                }
                            }
                        }
                        catch { }
                        lock (lk)
                        {
                            if (ok) okMap[ip] = rtt;
                            else failList.Add(ip);
                        }
                    });
                });

                if (this.IsDisposed || !this.IsHandleCreated) return;
                foreach (var kv in okMap) RecordTopoPingSample(kv.Key, true, kv.Value);
                foreach (var f in failList) RecordTopoPingSample(f, false, -1);

                if (lblTopoPingStatus != null && (topoLiveAll || topoLiveIps.Count > 0))
                {
                    string modeTxt = topoLiveAll ? (isEn ? "ALL" : "УСІ") : string.Join(", ", new List<string>(topoLiveIps).ToArray());
                    lblTopoPingStatus.Text = "● LIVE [" + modeTxt + "]  " + okMap.Count + "/" + list.Count + " online  ·  " + DateTime.Now.ToString("HH:mm:ss");
                }
                RefreshTopology();
            }
            finally
            {
                topoLiveTickBusy = false;
            }
        }

        private async Task PingAllTopologyAsync()
        {
            HashSet<string> targets = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            string gw = txtGw.Text.Trim();
            if (!string.IsNullOrEmpty(gw)) targets.Add(gw);
            string myIp = txtIp.Text.Trim();
            if (!hideLocalIdentity && !string.IsNullOrEmpty(myIp)) targets.Add(myIp);
            foreach (var p in printers) { if (p.Enabled && !string.IsNullOrWhiteSpace(p.Host)) targets.Add(p.Host.Trim()); }
            foreach (var d in lanDevices) { if (!string.IsNullOrWhiteSpace(d.Ip)) targets.Add(d.Ip.Trim()); }

            if (targets.Count == 0)
            {
                MessageBox.Show(isEn ? "No devices found yet. Run Auto-detect or Scan LAN first." : "Поки немає пристроїв. Спочатку виконайте автовиявлення мережі або сканування LAN.", AppName, MessageBoxButtons.OK, MessageBoxIcon.Information);
                return;
            }
            if (btnTopoPingAll != null) btnTopoPingAll.Enabled = false;
            if (prgTopoPing != null) { prgTopoPing.Value = 0; prgTopoPing.Visible = true; }
            if (lblTopoPingStatus != null) lblTopoPingStatus.Text = isEn ? ("Pinging " + targets.Count + " device(s)...") : ("Перевірка Ping (" + targets.Count + " пристр.)...");

            List<string> list = new List<string>(targets);
            Dictionary<string, int> okMap = new Dictionary<string, int>(StringComparer.OrdinalIgnoreCase);
            HashSet<string> failSet = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            object lk = new object();
            string wifiEst = "";
            int doneCount = 0;
            int totalTargets = Math.Max(1, list.Count);

            await Task.Run(() =>
            {
                wifiEst = DetectWifiDistanceEstimate();
                Parallel.ForEach(list, new ParallelOptions { MaxDegreeOfParallelism = 12 }, ip =>
                {
                    int total = 0;
                    int ok = 0;
                    for (int k = 0; k < 2; k++)
                    {
                        try
                        {
                            using (Ping ping = new Ping())
                            {
                                PingReply rep = hideLocalIdentity
                                    ? ping.Send(ip, 600, new byte[8], new PingOptions(64, false))
                                    : ping.Send(ip, 600);
                                if (rep != null && rep.Status == IPStatus.Success)
                                {
                                    total += (int)rep.RoundtripTime;
                                    ok++;
                                }
                            }
                        }
                        catch { }
                    }
                    lock (lk)
                    {
                        if (ok > 0) okMap[ip] = total / ok;
                        else failSet.Add(ip);
                    }
                    int cur = Interlocked.Increment(ref doneCount);
                    int pct = Math.Min(100, (cur * 100) / totalTargets);
                    try { BeginInvoke(new Action(() => { if (prgTopoPing != null) prgTopoPing.Value = pct; })); } catch { }
                });
            });

            foreach (var kv in okMap) { topoPingLatency[kv.Key] = kv.Value; topoPingFailed.Remove(kv.Key); }
            foreach (var f in failSet) { topoPingLatency.Remove(f); topoPingFailed.Add(f); }
            if (!string.IsNullOrEmpty(wifiEst)) workstationDistance = wifiEst;

            if (lblTopoPingStatus != null)
                lblTopoPingStatus.Text = isEn
                    ? ("Done: " + okMap.Count + "/" + list.Count + " online · ≈ distance from RTT" + (string.IsNullOrEmpty(wifiEst) ? "" : "/Wi-Fi"))
                    : ("Готово: " + okMap.Count + "/" + list.Count + " у мережі · ≈ відстань за RTT" + (string.IsNullOrEmpty(wifiEst) ? "" : "/Wi-Fi"));
            if (btnTopoPingAll != null) btnTopoPingAll.Enabled = true;
            if (prgTopoPing != null) prgTopoPing.Visible = false;
            RefreshTopology();
        }

        private void RefreshTopoDevicesGrid()
        {
            if (gridTopoDevices == null) return;
            HashSet<string> seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            List<object[]> rows = new List<object[]>();
            List<int> rowRtts = new List<int>();
            List<string> rowKinds = new List<string>();
            List<string> rowIps = new List<string>();
            List<int> rowStates = new List<int>(); // 0=neutral, 1=ok, 2=fail, 3=live ok, 4=live fail, 5=live polling

            List<string> rowKeys = new List<string>();

            string gw = txtGw.Text.Trim();
            if (!string.IsNullOrEmpty(gw))
            {
                seen.Add(gw);
                int rtt;
                bool ok = topoPingLatency.TryGetValue(gw, out rtt);
                bool fail = !ok && topoPingFailed.Contains(gw);
                bool live = topoLiveAll || topoLiveIps.Contains(gw);
                string rName = ResolveDeviceName("router", isEn ? "Router / Gateway" : "Роутер / Шлюз");
                bool rFav = favoriteDevices.Contains("router");
                rows.Add(new object[] {
                    (rFav ? "★ " : "") + rName,
                    gw,
                    "Router",
                    FormatTopoRtt(gw, ok, rtt),
                    TopologyCanvas.EstimateDistance(0, true, isEn),
                    FormatTopoStatus(gw, ok, fail, live)
                });
                rowRtts.Add(0);
                rowKinds.Add("router");
                rowIps.Add(gw);
                rowKeys.Add("router");
                rowStates.Add(live ? (ok ? 3 : (fail ? 4 : 5)) : (ok ? 1 : (fail ? 2 : 0)));
            }

            string myIp = txtIp.Text.Trim();
            if (!string.IsNullOrEmpty(myIp) && !seen.Contains(myIp))
            {
                seen.Add(myIp);
                int rtt;
                bool ok = topoPingLatency.TryGetValue(myIp, out rtt);
                bool fail = !ok && topoPingFailed.Contains(myIp);
                bool live = topoLiveAll || topoLiveIps.Contains(myIp);
                string dist = !string.IsNullOrEmpty(workstationDistance) ? workstationDistance : TopologyCanvas.EstimateDistance(ok ? rtt : -1, false, isEn);
                string wsName = hideLocalIdentity
                    ? (isEn ? "Hidden device" : "Прихований пристрій")
                    : ResolveDeviceName("workstation", isEn ? "Workstation" : "Робоча станція");
                string wsDispIp = hideLocalIdentity ? "•••.•••.•••.•••" : myIp;
                bool wsFav = favoriteDevices.Contains("workstation");
                rows.Add(new object[] {
                    (wsFav ? "★ " : "") + wsName,
                    wsDispIp,
                    txtAdapter.Text.Trim(),
                    FormatTopoRtt(myIp, ok, rtt),
                    dist,
                    FormatTopoStatus(myIp, ok, fail, live)
                });
                rowRtts.Add(ok ? rtt : -1);
                rowKinds.Add("pc");
                rowIps.Add(wsDispIp);
                rowKeys.Add("workstation");
                rowStates.Add(live ? (ok ? 3 : (fail ? 4 : 5)) : (ok ? 1 : (fail ? 2 : 0)));
            }

            foreach (var p in printers)
            {
                if (!p.Enabled) continue;
                string h = (p.Host ?? "").Trim();
                if (string.IsNullOrEmpty(h) || seen.Contains(h)) continue;
                seen.Add(h);
                int rtt;
                bool ok = topoPingLatency.TryGetValue(h, out rtt);
                bool fail = !ok && topoPingFailed.Contains(h);
                bool live = topoLiveAll || topoLiveIps.Contains(h);
                string prKey = "printer-" + h.ToLowerInvariant();
                string prName = ResolveDeviceName(prKey, string.IsNullOrEmpty(p.Name) ? h : p.Name);
                bool prFav = favoriteDevices.Contains(prKey);
                rows.Add(new object[] {
                    (prFav ? "★ " : "") + prName,
                    h,
                    "Printer (" + p.Protocol.ToUpper() + ")",
                    FormatTopoRtt(h, ok, rtt),
                    TopologyCanvas.EstimateDistance(ok ? rtt : -1, false, isEn),
                    FormatTopoStatus(h, ok, fail, live)
                });
                rowRtts.Add(ok ? rtt : -1);
                rowKinds.Add("printer");
                rowIps.Add(h);
                rowKeys.Add(prKey);
                rowStates.Add(live ? (ok ? 3 : (fail ? 4 : 5)) : (ok ? 1 : (fail ? 2 : 0)));
            }

            foreach (var d in lanDevices)
            {
                string ip = (d.Ip ?? "").Trim();
                if (string.IsNullOrEmpty(ip) || seen.Contains(ip)) continue;
                seen.Add(ip);
                int rtt = d.LatencyMs > 0 ? d.LatencyMs : -1;
                int tmpR;
                bool ok = false;
                bool fail = false;
                if (topoPingLatency.TryGetValue(ip, out tmpR)) { rtt = tmpR; ok = true; }
                else if (topoPingFailed.Contains(ip)) { rtt = -1; fail = true; }
                else if (d.LatencyMs > 0) ok = true;
                bool live = topoLiveAll || topoLiveIps.Contains(ip);

                bool isPh = !d.IsPrinter && (d.IsPhone || string.Equals(d.DeviceType, "Phone", StringComparison.OrdinalIgnoreCase) || TopologyCanvas.IsPhoneHost(d.Hostname, null));
                string kindKey = d.IsPrinter ? "printer" : (isPh ? "phone" : (d.HasSmb ? "pc" : "device"));
                string lanKey = "lan-" + ip.ToLowerInvariant();
                string lanName = ResolveDeviceName(lanKey, (!string.IsNullOrEmpty(d.Hostname) && d.Hostname != ip) ? d.Hostname : ip);
                bool lanFav = favoriteDevices.Contains(lanKey);
                rows.Add(new object[] {
                    (lanFav ? "★ " : "") + lanName,
                    ip,
                    d.DeviceType,
                    FormatTopoRtt(ip, ok, rtt),
                    TopologyCanvas.EstimateDistance(ok ? rtt : -1, false, isEn),
                    FormatTopoStatus(ip, ok, fail, live)
                });
                rowRtts.Add(ok ? rtt : -1);
                rowKinds.Add(kindKey);
                rowIps.Add(ip);
                rowKeys.Add(lanKey);
                rowStates.Add(live ? (ok ? 3 : (fail ? 4 : 5)) : (ok ? 1 : (fail ? 2 : 0)));
            }

            foreach (var cip in topoCustomIps)
            {
                string ip = (cip ?? "").Trim();
                if (string.IsNullOrEmpty(ip) || seen.Contains(ip)) continue;
                seen.Add(ip);
                int rtt;
                bool ok = topoPingLatency.TryGetValue(ip, out rtt);
                bool fail = !ok && topoPingFailed.Contains(ip);
                bool live = topoLiveAll || topoLiveIps.Contains(ip);
                string cKey = "custom-" + ip.ToLowerInvariant();
                string cName = ResolveDeviceName(cKey, ip);
                bool cFav = favoriteDevices.Contains(cKey);
                rows.Add(new object[] {
                    (cFav ? "★ " : "") + cName,
                    ip,
                    isEn ? "Manual IP" : "Вручну",
                    FormatTopoRtt(ip, ok, rtt),
                    TopologyCanvas.EstimateDistance(ok ? rtt : -1, false, isEn),
                    FormatTopoStatus(ip, ok, fail, live)
                });
                rowRtts.Add(ok ? rtt : -1);
                rowKinds.Add("device");
                rowIps.Add(ip);
                rowKeys.Add(cKey);
                rowStates.Add(live ? (ok ? 3 : (fail ? 4 : 5)) : (ok ? 1 : (fail ? 2 : 0)));
            }

            List<int> order = new List<int>();
            for (int i = 0; i < rows.Count; i++) order.Add(i);
            if (topoSortMode == "favorites")
            {
                order.Sort((a, b) =>
                {
                    int fa = favoriteDevices.Contains(rowKeys[a]) ? 1 : 0;
                    int fb = favoriteDevices.Contains(rowKeys[b]) ? 1 : 0;
                    return fb.CompareTo(fa);
                });
            }
            else if (topoSortMode == "distance_asc")
            {
                order.Sort((a, b) =>
                {
                    if (rowKinds[a] == "router") return -1;
                    if (rowKinds[b] == "router") return 1;
                    int ra = rowRtts[a] >= 0 ? rowRtts[a] : int.MaxValue;
                    int rb = rowRtts[b] >= 0 ? rowRtts[b] : int.MaxValue;
                    return ra.CompareTo(rb);
                });
            }
            else if (topoSortMode == "distance_desc")
            {
                order.Sort((a, b) =>
                {
                    if (rowKinds[a] == "router") return -1;
                    if (rowKinds[b] == "router") return 1;
                    return rowRtts[b].CompareTo(rowRtts[a]);
                });
            }
            else if (!string.IsNullOrEmpty(topoSortMode) && topoSortMode.StartsWith("type_"))
            {
                order.Sort((a, b) =>
                {
                    if (rowKinds[a] == "router") return -1;
                    if (rowKinds[b] == "router") return 1;
                    return TopologyCanvas.GetTypeSortOrder(rowKinds[a], topoSortMode).CompareTo(TopologyCanvas.GetTypeSortOrder(rowKinds[b], topoSortMode));
                });
            }

            // Update existing rows in place when order is unchanged (prevents flicker & preserves selection during Live Ping)
            bool canPatch = gridTopoDevices.Rows.Count == order.Count;
            if (canPatch)
            {
                for (int i = 0; i < order.Count; i++)
                {
                    string existingIp = Convert.ToString(gridTopoDevices.Rows[i].Cells["Ip"].Value ?? "");
                    if (!string.Equals(existingIp, rowIps[order[i]], StringComparison.OrdinalIgnoreCase))
                    {
                        canPatch = false;
                        break;
                    }
                }
            }

            if (!canPatch)
            {
                gridTopoDevices.Rows.Clear();
                foreach (int idx in order) gridTopoDevices.Rows.Add(rows[idx]);
            }
            else
            {
                for (int i = 0; i < order.Count; i++)
                {
                    object[] vals = rows[order[i]];
                    DataGridViewRow gr = gridTopoDevices.Rows[i];
                    for (int c = 0; c < vals.Length && c < gr.Cells.Count; c++) gr.Cells[c].Value = vals[c];
                }
            }

            Color okCol = darkMode ? Color.FromArgb(74, 222, 128) : Color.FromArgb(21, 128, 61);
            Color errCol = darkMode ? Color.FromArgb(248, 113, 113) : Color.FromArgb(185, 28, 28);
            for (int i = 0; i < order.Count && i < gridTopoDevices.Rows.Count; i++)
            {
                int st = rowStates[order[i]];
                DataGridViewCell statusCell = gridTopoDevices.Rows[i].Cells["Status"];
                if (st == 1 || st == 3) statusCell.Style.ForeColor = okCol;
                else if (st == 2 || st == 4) statusCell.Style.ForeColor = errCol;
                else if (st == 5) statusCell.Style.ForeColor = cAccent;
                else statusCell.Style.ForeColor = cTextMuted;
            }
        }

        private string FormatTopoRtt(string ip, bool ok, int rtt)
        {
            int sent = 0;
            int okCnt = 0;
            topoPingSent.TryGetValue(ip, out sent);
            topoPingOk.TryGetValue(ip, out okCnt);
            string baseTxt = ok ? (rtt + " ms") : "—";
            return sent > 0 ? (baseTxt + " (" + okCnt + "/" + sent + ")") : baseTxt;
        }

        private string FormatTopoStatus(string ip, bool ok, bool fail, bool live)
        {
            if (live)
            {
                if (ok) return isEn ? "● Live · Reachable" : "● Live · Відповідає";
                if (fail) return isEn ? "● Live · Timeout" : "● Live · Таймаут";
                return isEn ? "● Live · Polling..." : "● Live · Опитування...";
            }
            if (ok) return isEn ? "Reachable" : "Відповідає";
            if (fail) return isEn ? "Timeout" : "Таймаут";
            return "—";
        }

        private void RefreshTopology()
        {
            SyncCanvas(topoCanvas);
            SyncCanvas(netMapCanvas);
            RefreshTopoDevicesGrid();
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
                    "• Windows Update drivers? Advanced Network Master queries Microsoft.Update.Session automatically and falls back to Microsoft IPP Class Driver.\r\n" +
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

        private static string B64Enc(string s)
        {
            if (string.IsNullOrEmpty(s)) return "";
            return Convert.ToBase64String(Encoding.UTF8.GetBytes(s));
        }

        private static string B64Dec(string s)
        {
            if (string.IsNullOrEmpty(s)) return "";
            try { return Encoding.UTF8.GetString(Convert.FromBase64String(s)); }
            catch { return ""; }
        }

        private static int ParseIntSafe(string s, int fallback, int minVal, int maxVal)
        {
            int v;
            if (!int.TryParse(s, out v)) return fallback;
            if (v < minVal) return minVal;
            if (v > maxVal) return maxVal;
            return v;
        }

        private static float ParseFloatSafe(string s, float fallback, float minVal, float maxVal)
        {
            float v;
            if (!float.TryParse(s, System.Globalization.NumberStyles.Float, System.Globalization.CultureInfo.InvariantCulture, out v)) return fallback;
            if (v < minVal) return minVal;
            if (v > maxVal) return maxVal;
            return v;
        }

        private void LoadSettings()
        {
            try
            {
                if (!File.Exists(SettingsPath)) return;
                bool loadedPrinters = false;
                bool loadedHosts = false;
                List<PrinterEntry> tmpPrinters = new List<PrinterEntry>();
                List<HostRow> tmpHosts = new List<HostRow>();
                customDeviceNames.Clear();
                favoriteDevices.Clear();
                topoCustomIps.Clear();

                foreach (string rawLine in File.ReadAllLines(SettingsPath, Encoding.UTF8))
                {
                    if (string.IsNullOrWhiteSpace(rawLine)) continue;
                    int eq = rawLine.IndexOf('=');
                    if (eq <= 0) continue;
                    string k = rawLine.Substring(0, eq).Trim();
                    string v = rawLine.Substring(eq + 1);

                    if (k == "darkMode") darkMode = v == "1";
                    else if (k == "isEn") isEn = v == "1";
                    else if (k == "targetOS") { if (v == "windows" || v == "linux" || v == "macos") targetOS = v; }
                    else if (k == "activeSection") { if (!string.IsNullOrEmpty(v)) activeSection = v; }
                    else if (k == "activeNetworkTab") { activeNetworkTab = v == "topology" ? "topology" : "settings"; }
                    else if (k == "activeAboutTab") { activeAboutTab = v == "guide" ? "guide" : "overview"; }
                    else if (k == "scriptFormat") { if (v == "ps1" || v == "bat" || v == "sh") scriptFormat = v; }
                    else if (k == "scriptMode") { scriptMode = v == "rollback" ? "rollback" : "apply"; }
                    else if (k == "ipDhcp") ipDhcp = v == "1";
                    else if (k == "adapter") savedAdapter = B64Dec(v);
                    else if (k == "workgroup") savedWorkgroup = B64Dec(v);
                    else if (k == "ip") savedIp = B64Dec(v);
                    else if (k == "mask") savedMask = B64Dec(v);
                    else if (k == "gw") savedGw = B64Dec(v);
                    else if (k == "dns1") savedDns1 = B64Dec(v);
                    else if (k == "dns2") savedDns2 = B64Dec(v);
                    else if (k == "optAutoDetect") savedAutoDetect = v == "1";
                    else if (k == "optPrinterPerms") savedPrinterPerms = v == "1";
                    else if (k == "optPrivateProf") savedPrivateProf = v == "1";
                    else if (k == "optFirewall") savedFirewall = v == "1";
                    else if (k == "optSpooler") savedSpooler = v == "1";
                    else if (k == "optFlushDns") savedFlushDns = v == "1";
                    else if (k == "optVerifyPing") savedVerifyPing = v == "1";
                    else if (k == "optWinsock") savedWinsock = v == "1";
                    else if (k == "optAutoCheck") savedAutoCheck = v == "1";
                    else if (k == "netMapZoom") netMapZoom = ParseFloatSafe(v, 1.0f, 0.5f, 2.0f);
                    else if (k == "topoZoom") topoZoom = ParseFloatSafe(v, 1.0f, 0.5f, 2.0f);
                    else if (k == "topoSortMode") { if (!string.IsNullOrEmpty(v)) topoSortMode = v; }
                    else if (k == "netMapHeight") netMapHeight = ParseIntSafe(v, 256, 170, 720);
                    else if (k == "netLogHeight") netLogHeight = ParseIntSafe(v, 120, 64, 480);
                    else if (k == "topoMapHeight") topoMapHeight = ParseIntSafe(v, 248, 170, 720);
                    else if (k == "topoGridHeight") topoGridHeight = ParseIntSafe(v, 154, 90, 520);
                    else if (k == "devGridHeight") devGridHeight = ParseIntSafe(v, 196, 110, 520);
                    else if (k == "routerScriptHeight") routerScriptHeight = ParseIntSafe(v, 180, 90, 520);
                    else if (k == "aboutChangelogHeight") aboutChangelogHeight = ParseIntSafe(v, 220, 100, 600);
                    else if (k == "winW") savedWinW = ParseIntSafe(v, 1220, 1020, 4096);
                    else if (k == "winH") savedWinH = ParseIntSafe(v, 790, 680, 2160);
                    else if (k == "winX") savedWinX = ParseIntSafe(v, int.MinValue, -4000, 8000);
                    else if (k == "winY") savedWinY = ParseIntSafe(v, int.MinValue, -4000, 4000);
                    else if (k == "winMax") savedWinMax = v == "1";
                    else if (k == "hideLocalIdentity") hideLocalIdentity = v == "1";
                    else if (k == "vpnRouteEnabled") vpnRouteEnabled = v == "1";
                    else if (k == "vpnProfileName") vpnProfileName = B64Dec(v);
                    else if (k == "vpnLocationId") { if (!string.IsNullOrEmpty(v)) vpnLocationId = v; }
                    else if (k == "vpnProtocol") { if (v == "tor" || v == "vless" || v == "hysteria2" || v == "tuic" || v == "os") vpnProtocol = v; else vpnProtocol = "tor"; }
                    else if (k == "autoRollbackVpn") autoRollbackVpn = v != "0";
                    else if (k == "activeVpnTab") { if (v == "apps" || v == "connection") activeVpnTab = v; }
                    else if (k == "ctxOpenVpnTab") ctxOpenVpnTab = v != "0";
                    else if (k == "splitHttpPort") splitHttpPort = ParseIntSafe(v, 9080, 1, 65535);
                    else if (k == "splitSocksPort") splitSocksPort = ParseIntSafe(v, 9050, 1, 65535);
                    else if (k == "hsSsid") { string sv = B64Dec(v); if (!string.IsNullOrEmpty(sv)) hsSsid = sv; }
                    else if (k == "hsPass") { string sv = B64Dec(v); if (!string.IsNullOrEmpty(sv)) hsPass = sv; }
                    else if (k == "hsBand") { if (v == "auto" || v == "2.4ghz" || v == "5ghz") hsBand = v; }
                    else if (k == "hsMaxClients") hsMaxClients = ParseIntSafe(v, 8, 1, 8);
                    else if (k == "hsWifiAdapter") { string sv = B64Dec(v); if (!string.IsNullOrEmpty(sv)) hsWifiAdapter = sv; }
                    else if (k == "hsRouteVpn") hsRouteVpn = v != "0";
                    else if (k == "hsMaxSecurity") hsMaxSecurity = v == "1";
                    else if (k == "hsVpnSource") { if (v == "auto-vpn" || v == "custom-adapter" || v == "tor" || v == "singbox") hsVpnSource = v; }
                    else if (k == "hsVpnAdapter") hsVpnAdapter = B64Dec(v);
                    else if (k == "hsDedicatedGw") hsDedicatedGw = v != "0";
                    else if (k == "hsAutoGateway") hsAutoGateway = v != "0";
                    else if (k == "hsGwIp") { string sv = B64Dec(v); if (!string.IsNullOrEmpty(sv)) hsGwIp = sv; }
                    else if (k == "hsMask") { string sv = B64Dec(v); if (!string.IsNullOrEmpty(sv)) hsMask = sv; }
                    else if (k == "hsDhcpStart") { string sv = B64Dec(v); if (!string.IsNullOrEmpty(sv)) hsDhcpStart = sv; }
                    else if (k == "hsDhcpEnd") { string sv = B64Dec(v); if (!string.IsNullOrEmpty(sv)) hsDhcpEnd = sv; }
                    else if (k == "hsDns1") { string sv = B64Dec(v); if (!string.IsNullOrEmpty(sv)) hsDns1 = sv; }
                    else if (k == "hsDns2") hsDns2 = B64Dec(v);
                    else if (k == "hsKeepMainGw") hsKeepMainGw = v != "0";
                    else if (k == "hsIsolateProxy") hsIsolateProxy = v != "0";
                    else if (k == "hsHttpPort") hsHttpPort = ParseIntSafe(v, 9080, 1, 65535);
                    else if (k == "hsSocksPort") hsSocksPort = ParseIntSafe(v, 9050, 1, 65535);
                    else if (k == "hsAutoRollback") hsAutoRollback = v != "0";
                    else if (k == "splitApp")
                    {
                        string[] sa = v.Split('|');
                        if (sa.Length >= 5)
                        {
                            string sName = B64Dec(sa[0]);
                            string sPath = B64Dec(sa[1]);
                            string sEn = sa.Length >= 6 ? (sa[5] == "0" ? "0" : "1") : "1";
                            if (!string.IsNullOrEmpty(sName) && !string.IsNullOrEmpty(sPath))
                                vpnSplitApps.Add(new string[] { sName, sPath, B64Dec(sa[2]), sa[3] == "http" ? "http" : "socks5", sa[4] == "1" ? "1" : "0", sEn });
                        }
                    }
                    else if (k == "spdHist")
                    {
                        string[] sh = v.Split('|');
                        if (sh.Length >= 6)
                        {
                            speedHistory.Add(new string[] { B64Dec(sh[0]), B64Dec(sh[1]), B64Dec(sh[2]), B64Dec(sh[3]), B64Dec(sh[4]), B64Dec(sh[5]) });
                        }
                    }
                    else if (k == "fav")
                    {
                        string fk = B64Dec(v);
                        if (!string.IsNullOrEmpty(fk)) favoriteDevices.Add(fk);
                    }
                    else if (k == "devName")
                    {
                        string[] parts = v.Split('|');
                        if (parts.Length >= 2)
                        {
                            string dk = B64Dec(parts[0]);
                            string dv = B64Dec(parts[1]);
                            if (!string.IsNullOrEmpty(dk) && !string.IsNullOrEmpty(dv)) customDeviceNames[dk] = dv;
                        }
                    }
                    else if (k == "customIp")
                    {
                        string ci = B64Dec(v);
                        if (!string.IsNullOrEmpty(ci) && !topoCustomIps.Contains(ci)) topoCustomIps.Add(ci);
                    }
                    else if (k == "hasPrinters") loadedPrinters = v == "1";
                    else if (k == "printer")
                    {
                        string[] pp = v.Split('|');
                        if (pp.Length >= 10)
                        {
                            tmpPrinters.Add(new PrinterEntry
                            {
                                Name = B64Dec(pp[0]),
                                Location = B64Dec(pp[1]),
                                Host = B64Dec(pp[2]),
                                Protocol = B64Dec(pp[3]),
                                Port = ParseIntSafe(pp[4], 9100, 1, 65535),
                                Queue = B64Dec(pp[5]),
                                Driver = B64Dec(pp[6]),
                                IsDefault = pp[7] == "1",
                                UseWindowsUpdate = pp[8] == "1",
                                Enabled = pp[9] == "1"
                            });
                        }
                    }
                    else if (k == "hasHosts") loadedHosts = v == "1";
                    else if (k == "host")
                    {
                        string[] hp = v.Split('|');
                        if (hp.Length >= 3)
                        {
                            tmpHosts.Add(new HostRow { Ip = B64Dec(hp[0]), Hostname = B64Dec(hp[1]), Comment = B64Dec(hp[2]) });
                        }
                    }
                }

                if (loadedPrinters) printers = tmpPrinters;
                if (loadedHosts) hosts = tmpHosts;
                hasSavedSettings = true;
            }
            catch { }
        }

        private void ApplyRestoredSettingsToControls()
        {
            if (!hasSavedSettings) return;
            suppressNetEvents = true;
            try
            {
                if (txtAdapter != null) txtAdapter.Text = savedAdapter;
                if (txtWorkgroup != null) txtWorkgroup.Text = savedWorkgroup;
                if (txtIp != null) txtIp.Text = savedIp;
                if (txtMask != null) txtMask.Text = savedMask;
                if (txtGw != null) txtGw.Text = savedGw;
                if (txtDns1 != null) txtDns1.Text = savedDns1;
                if (txtDns2 != null) txtDns2.Text = savedDns2;
                if (txtCalcIp != null) txtCalcIp.Text = savedIp;
                if (txtCalcMask != null) txtCalcMask.Text = savedMask;
                if (chkAutoDetect != null) chkAutoDetect.Checked = savedAutoDetect;
                if (chkPrinterPerms != null) chkPrinterPerms.Checked = savedPrinterPerms;
                if (chkPrivateProf != null) chkPrivateProf.Checked = savedPrivateProf;
                if (chkFirewall != null) chkFirewall.Checked = savedFirewall;
                if (chkSpooler != null) chkSpooler.Checked = savedSpooler;
                if (chkFlushDns != null) chkFlushDns.Checked = savedFlushDns;
                if (chkVerifyPing != null) chkVerifyPing.Checked = savedVerifyPing;
                if (chkWinsock != null) chkWinsock.Checked = savedWinsock;
                if (chkAutoCheck != null) chkAutoCheck.Checked = savedAutoCheck;
                if (txtVpnProfile != null) txtVpnProfile.Text = vpnProfileName;
                if (chkVpnRouteFlag != null) chkVpnRouteFlag.Checked = vpnRouteEnabled;
                if (chkAutoRollbackVpn != null) chkAutoRollbackVpn.Checked = autoRollbackVpn;
                if (chkSetCtxOpenVpn != null) chkSetCtxOpenVpn.Checked = ctxOpenVpnTab;
                if (cmbVpnLocation != null)
                {
                    for (int li = 0; li < vpnLocations.Length; li++)
                    {
                        if (vpnLocations[li][0] == vpnLocationId) { cmbVpnLocation.SelectedIndex = li; break; }
                    }
                }
                if (cmbVpnProto != null)
                {
                    cmbVpnProto.SelectedIndex = GetVpnProtocolIndex(vpnProtocol);
                }
                if (numVpnAppHttpPort != null) numVpnAppHttpPort.Value = Math.Max(1, Math.Min(65535, splitHttpPort));
                if (numVpnAppSocksPort != null) numVpnAppSocksPort.Value = Math.Max(1, Math.Min(65535, splitSocksPort));
                ApplyHotspotSettingsToControls();
                RefreshSpeedHistoryGrid();

                int nPct = Math.Max(50, Math.Min(200, (int)Math.Round(netMapZoom * 100)));
                int tPct = Math.Max(50, Math.Min(200, (int)Math.Round(topoZoom * 100)));
                if (trkNetMapZoom != null) trkNetMapZoom.Value = nPct;
                if (lblNetMapZoom != null) lblNetMapZoom.Text = nPct + "%";
                if (trkTopoZoom != null) trkTopoZoom.Value = tPct;
                if (lblTopoZoom != null) lblTopoZoom.Text = tPct + "%";

                int sIdx = GetSortIndex(topoSortMode);
                if (cmbNetMapSort != null && sIdx < cmbNetMapSort.Items.Count) cmbNetMapSort.SelectedIndex = sIdx;
                if (cmbTopoSort != null && sIdx < cmbTopoSort.Items.Count) cmbTopoSort.SelectedIndex = sIdx;

                Size = new Size(Math.Max(MinimumSize.Width, savedWinW), Math.Max(MinimumSize.Height, savedWinH));
                if (savedWinX != int.MinValue && savedWinY != int.MinValue)
                {
                    Rectangle target = new Rectangle(savedWinX, savedWinY, Width, Height);
                    bool visible = false;
                    foreach (Screen scr in Screen.AllScreens)
                    {
                        if (scr.WorkingArea.IntersectsWith(target)) { visible = true; break; }
                    }
                    if (visible)
                    {
                        StartPosition = FormStartPosition.Manual;
                        Location = new Point(savedWinX, savedWinY);
                    }
                }
                if (savedWinMax) WindowState = FormWindowState.Maximized;
            }
            catch { }
            finally { suppressNetEvents = false; }
        }

        private void SaveSettings()
        {
            try
            {
                List<string> lines = new List<string>();
                lines.Add("darkMode=" + (darkMode ? "1" : "0"));
                lines.Add("isEn=" + (isEn ? "1" : "0"));
                lines.Add("targetOS=" + (targetOS ?? "windows"));
                lines.Add("activeSection=" + (activeSection ?? "network"));
                lines.Add("activeNetworkTab=" + (activeNetworkTab ?? "settings"));
                lines.Add("activeAboutTab=" + (activeAboutTab ?? "overview"));
                lines.Add("scriptFormat=" + (scriptFormat ?? "ps1"));
                lines.Add("scriptMode=" + (scriptMode ?? "apply"));
                lines.Add("ipDhcp=" + (ipDhcp ? "1" : "0"));
                if (txtAdapter != null) lines.Add("adapter=" + B64Enc(txtAdapter.Text.Trim()));
                if (txtWorkgroup != null) lines.Add("workgroup=" + B64Enc(txtWorkgroup.Text.Trim()));
                if (txtIp != null) lines.Add("ip=" + B64Enc(txtIp.Text.Trim()));
                if (txtMask != null) lines.Add("mask=" + B64Enc(txtMask.Text.Trim()));
                if (txtGw != null) lines.Add("gw=" + B64Enc(txtGw.Text.Trim()));
                if (txtDns1 != null) lines.Add("dns1=" + B64Enc(txtDns1.Text.Trim()));
                if (txtDns2 != null) lines.Add("dns2=" + B64Enc(txtDns2.Text.Trim()));
                if (chkAutoDetect != null) lines.Add("optAutoDetect=" + (chkAutoDetect.Checked ? "1" : "0"));
                if (chkPrinterPerms != null) lines.Add("optPrinterPerms=" + (chkPrinterPerms.Checked ? "1" : "0"));
                if (chkPrivateProf != null) lines.Add("optPrivateProf=" + (chkPrivateProf.Checked ? "1" : "0"));
                if (chkFirewall != null) lines.Add("optFirewall=" + (chkFirewall.Checked ? "1" : "0"));
                if (chkSpooler != null) lines.Add("optSpooler=" + (chkSpooler.Checked ? "1" : "0"));
                if (chkFlushDns != null) lines.Add("optFlushDns=" + (chkFlushDns.Checked ? "1" : "0"));
                if (chkVerifyPing != null) lines.Add("optVerifyPing=" + (chkVerifyPing.Checked ? "1" : "0"));
                if (chkWinsock != null) lines.Add("optWinsock=" + (chkWinsock.Checked ? "1" : "0"));
                if (chkAutoCheck != null) lines.Add("optAutoCheck=" + (chkAutoCheck.Checked ? "1" : "0"));
                lines.Add("ctxOpenVpnTab=" + (ctxOpenVpnTab ? "1" : "0"));
                lines.Add("netMapZoom=" + netMapZoom.ToString("0.00", System.Globalization.CultureInfo.InvariantCulture));
                lines.Add("topoZoom=" + topoZoom.ToString("0.00", System.Globalization.CultureInfo.InvariantCulture));
                lines.Add("topoSortMode=" + (topoSortMode ?? "default"));
                lines.Add("netMapHeight=" + netMapHeight);
                lines.Add("netLogHeight=" + netLogHeight);
                lines.Add("topoMapHeight=" + topoMapHeight);
                lines.Add("topoGridHeight=" + topoGridHeight);
                lines.Add("devGridHeight=" + devGridHeight);
                lines.Add("routerScriptHeight=" + routerScriptHeight);
                lines.Add("aboutChangelogHeight=" + aboutChangelogHeight);

                Rectangle wb = WindowState == FormWindowState.Normal ? Bounds : RestoreBounds;
                lines.Add("winW=" + wb.Width);
                lines.Add("winH=" + wb.Height);
                lines.Add("winX=" + wb.X);
                lines.Add("winY=" + wb.Y);
                lines.Add("winMax=" + (WindowState == FormWindowState.Maximized ? "1" : "0"));
                lines.Add("hideLocalIdentity=" + (hideLocalIdentity ? "1" : "0"));
                lines.Add("vpnRouteEnabled=" + (vpnRouteEnabled ? "1" : "0"));
                lines.Add("vpnProfileName=" + B64Enc(vpnProfileName ?? ""));
                lines.Add("vpnLocationId=" + (vpnLocationId ?? "nl-ams"));
                lines.Add("vpnProtocol=" + (vpnProtocol ?? "tor"));
                lines.Add("autoRollbackVpn=" + (autoRollbackVpn ? "1" : "0"));
                lines.Add("activeVpnTab=" + (activeVpnTab ?? "connection"));
                lines.Add("splitHttpPort=" + splitHttpPort);
                lines.Add("splitSocksPort=" + splitSocksPort);
                lines.Add("hsSsid=" + B64Enc(hsSsid ?? "ANM-VPN-Hotspot"));
                lines.Add("hsPass=" + B64Enc(hsPass ?? "VpnShare2026!"));
                lines.Add("hsBand=" + (hsBand ?? "2.4ghz"));
                lines.Add("hsMaxClients=" + hsMaxClients);
                lines.Add("hsWifiAdapter=" + B64Enc(hsWifiAdapter ?? "Wi-Fi"));
                lines.Add("hsRouteVpn=" + (hsRouteVpn ? "1" : "0"));
                lines.Add("hsMaxSecurity=" + (hsMaxSecurity ? "1" : "0"));
                lines.Add("hsVpnSource=" + (hsVpnSource ?? "tor"));
                lines.Add("hsVpnAdapter=" + B64Enc(hsVpnAdapter ?? ""));
                lines.Add("hsDedicatedGw=" + (hsDedicatedGw ? "1" : "0"));
                lines.Add("hsAutoGateway=" + (hsAutoGateway ? "1" : "0"));
                lines.Add("hsGwIp=" + B64Enc(hsGwIp ?? "192.168.137.1"));
                lines.Add("hsMask=" + B64Enc(hsMask ?? "255.255.255.0"));
                lines.Add("hsDhcpStart=" + B64Enc(hsDhcpStart ?? "192.168.137.20"));
                lines.Add("hsDhcpEnd=" + B64Enc(hsDhcpEnd ?? "192.168.137.200"));
                lines.Add("hsDns1=" + B64Enc(hsDns1 ?? "1.1.1.1"));
                lines.Add("hsDns2=" + B64Enc(hsDns2 ?? "9.9.9.9"));
                lines.Add("hsKeepMainGw=" + (hsKeepMainGw ? "1" : "0"));
                lines.Add("hsIsolateProxy=" + (hsIsolateProxy ? "1" : "0"));
                lines.Add("hsHttpPort=" + hsHttpPort);
                lines.Add("hsSocksPort=" + hsSocksPort);
                lines.Add("hsAutoRollback=" + (hsAutoRollback ? "1" : "0"));
                foreach (string[] sa in vpnSplitApps)
                {
                    if (sa != null && sa.Length >= 5)
                    {
                        string sEn = sa.Length >= 6 ? (sa[5] == "0" ? "0" : "1") : "1";
                        lines.Add("splitApp=" + B64Enc(sa[0]) + "|" + B64Enc(sa[1]) + "|" + B64Enc(sa[2]) + "|" + sa[3] + "|" + sa[4] + "|" + sEn);
                    }
                }
                int maxSh = Math.Min(15, speedHistory.Count);
                for (int si = 0; si < maxSh; si++)
                {
                    string[] sh = speedHistory[si];
                    if (sh != null && sh.Length >= 6)
                    {
                        lines.Add("spdHist=" + B64Enc(sh[0]) + "|" + B64Enc(sh[1]) + "|" + B64Enc(sh[2]) + "|" + B64Enc(sh[3]) + "|" + B64Enc(sh[4]) + "|" + B64Enc(sh[5]));
                    }
                }

                foreach (string fk in favoriteDevices) lines.Add("fav=" + B64Enc(fk));
                foreach (var kv in customDeviceNames) lines.Add("devName=" + B64Enc(kv.Key) + "|" + B64Enc(kv.Value));
                foreach (string ci in topoCustomIps) lines.Add("customIp=" + B64Enc(ci));

                lines.Add("hasPrinters=1");
                foreach (var p in printers)
                {
                    lines.Add("printer=" + string.Join("|", new string[] {
                        B64Enc(p.Name), B64Enc(p.Location), B64Enc(p.Host), B64Enc(p.Protocol),
                        p.Port.ToString(), B64Enc(p.Queue), B64Enc(p.Driver),
                        p.IsDefault ? "1" : "0", p.UseWindowsUpdate ? "1" : "0", p.Enabled ? "1" : "0"
                    }));
                }

                lines.Add("hasHosts=1");
                foreach (var h in hosts)
                {
                    lines.Add("host=" + B64Enc(h.Ip) + "|" + B64Enc(h.Hostname) + "|" + B64Enc(h.Comment));
                }

                File.WriteAllLines(SettingsPath, lines.ToArray(), Encoding.UTF8);
            }
            catch { }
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

        private void RenameSelectedProfile()
        {
            int idx = lstProfiles.SelectedIndex;
            if (idx < 0 || idx >= profiles.Count)
            {
                MessageBox.Show(
                    isEn ? "Select a profile to rename." : "Оберіть профіль для перейменування.",
                    AppName, MessageBoxButtons.OK, MessageBoxIcon.Information);
                return;
            }
            string currentName = profiles[idx].Name;
            using (Form dlg = new Form())
            {
                dlg.Text = isEn ? "Rename profile" : "Перейменувати профіль";
                dlg.Size = new Size(360, 148);
                dlg.FormBorderStyle = FormBorderStyle.FixedDialog;
                dlg.MaximizeBox = false;
                dlg.MinimizeBox = false;
                dlg.StartPosition = FormStartPosition.CenterParent;
                dlg.BackColor = cCanvas;
                dlg.ForeColor = cText;
                dlg.Font = new Font("Segoe UI", 9.0f);

                Label lbl = new Label { Text = isEn ? "New profile name:" : "Нова назва профілю:", Location = new Point(16, 14), AutoSize = true, ForeColor = cText };
                TextBox txt = new TextBox { Text = currentName, Location = new Point(16, 38), Size = new Size(312, 24), BackColor = cInput, ForeColor = cText, BorderStyle = BorderStyle.FixedSingle };
                Button btnOk = new Button { Text = isEn ? "Save" : "Зберегти", DialogResult = DialogResult.OK, Location = new Point(156, 74), Size = new Size(84, 28), FlatStyle = FlatStyle.Flat, BackColor = cPrimary, ForeColor = Color.White };
                btnOk.FlatAppearance.BorderSize = 0;
                Button btnCancel = new Button { Text = isEn ? "Cancel" : "Скасувати", DialogResult = DialogResult.Cancel, Location = new Point(246, 74), Size = new Size(82, 28), FlatStyle = FlatStyle.Flat, BackColor = cCard, ForeColor = cText };
                btnCancel.FlatAppearance.BorderColor = cCardBorder;

                dlg.Controls.AddRange(new Control[] { lbl, txt, btnOk, btnCancel });
                dlg.AcceptButton = btnOk;
                dlg.CancelButton = btnCancel;
                txt.SelectAll();

                if (dlg.ShowDialog(this) == DialogResult.OK)
                {
                    string nextName = txt.Text.Trim();
                    if (!string.IsNullOrEmpty(nextName))
                    {
                        profiles[idx].Name = nextName;
                        PersistProfiles();
                        RefreshProfilesList();
                        if (idx < lstProfiles.Items.Count) lstProfiles.SelectedIndex = idx;
                    }
                }
            }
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

        private static string SanitizePsSingle(string raw)
        {
            if (string.IsNullOrEmpty(raw)) return "";
            string s = raw.Replace("\r", " ").Replace("\n", " ").Replace("\0", "").Trim();
            return s.Replace("'", "''");
        }

        private static string SanitizeNetshAdapter(string raw)
        {
            if (string.IsNullOrEmpty(raw)) return "Ethernet";
            string s = Regex.Replace(raw.Trim(), "[\"\\x60$\\r\\n\\0;&|<>%]", "");
            return string.IsNullOrEmpty(s) ? "Ethernet" : s;
        }

        private static void EnsureModernTls()
        {
            try
            {
                ServicePointManager.SecurityProtocol = (SecurityProtocolType)3072 | (SecurityProtocolType)12288;
            }
            catch
            {
                ServicePointManager.SecurityProtocol = (SecurityProtocolType)3072;
            }
        }

        private static bool IsPrivateOrReservedIpv4(string ip)
        {
            IPAddress addr;
            if (string.IsNullOrWhiteSpace(ip) || !IPAddress.TryParse(ip.Trim(), out addr)) return true;
            if (addr.AddressFamily != AddressFamily.InterNetwork) return true;
            byte[] b = addr.GetAddressBytes();
            if (b.Length != 4) return true;
            if (b[0] == 0 || b[0] == 10 || b[0] == 127) return true;
            if (b[0] == 100 && b[1] >= 64 && b[1] <= 127) return true;
            if (b[0] == 169 && b[1] == 254) return true;
            if (b[0] == 172 && b[1] >= 16 && b[1] <= 31) return true;
            if (b[0] == 192 && b[1] == 168) return true;
            if (b[0] == 198 && (b[1] == 18 || b[1] == 19)) return true;
            if (b[0] >= 224) return true;
            return false;
        }

        private static bool IsSafeHttpUrl(string url)
        {
            if (string.IsNullOrWhiteSpace(url)) return false;
            string s = url.Trim();
            if (s.Length > 2048) return false;
            for (int i = 0; i < s.Length; i++)
            {
                char ch = s[i];
                if (ch <= 32 || ch == '"' || ch == '\'' || ch == '<' || ch == '>' || ch == (char)96) return false;
            }
            Uri u;
            return Uri.TryCreate(s, UriKind.Absolute, out u) &&
                   (u.Scheme == Uri.UriSchemeHttp || u.Scheme == Uri.UriSchemeHttps) &&
                   !string.IsNullOrWhiteSpace(u.Host);
        }

        private static string SanitizeExplorerPath(string raw)
        {
            if (string.IsNullOrWhiteSpace(raw)) return "";
            string s = raw.Replace("\"", "").Replace("\r", "").Replace("\n", "").Replace("\0", "").Trim();
            if (s.StartsWith("\\\\") || (s.Length >= 3 && char.IsLetter(s[0]) && s[1] == ':' && (s[2] == '\\' || s[2] == '/')))
                return s;
            return "";
        }

        private static string EncodePsCommand(string script)
        {
            return Convert.ToBase64String(Encoding.Unicode.GetBytes(script ?? ""));
        }

        private string GetPrivateRunDir()
        {
            string runDir = Path.Combine(AppDataDir, "run");
            if (!Directory.Exists(runDir)) Directory.CreateDirectory(runDir);
            return runDir;
        }

        private static string CleanPowerShellOutput(string raw)
        {
            if (string.IsNullOrEmpty(raw)) return "";
            string text = raw.Trim();
            int clixmlIdx = text.IndexOf("#< CLIXML", StringComparison.OrdinalIgnoreCase);
            if (clixmlIdx < 0) clixmlIdx = text.IndexOf("<Objs Version=", StringComparison.OrdinalIgnoreCase);
            if (clixmlIdx < 0) return text;

            string prefix = clixmlIdx > 0 ? text.Substring(0, clixmlIdx).Trim() : "";
            string xmlPart = text.Substring(clixmlIdx);
            List<string> errLines = new List<string>();
            MatchCollection mc = Regex.Matches(xmlPart, "<S\\s+S=\"Error\"[^>]*>(.*?)</S>", RegexOptions.Singleline | RegexOptions.IgnoreCase);
            for (int i = 0; i < mc.Count; i++)
            {
                string s = mc[i].Groups[1].Value;
                s = s.Replace("_x000D__x000A_", "\n").Replace("_x000A_", "\n").Replace("_x000D_", "\n").Replace("_x0009_", " ");
                s = s.Replace("&lt;", "<").Replace("&gt;", ">").Replace("&quot;", "\"").Replace("&apos;", "'").Replace("&amp;", "&");
                foreach (string ln in s.Split(new char[] { '\n' }, StringSplitOptions.RemoveEmptyEntries))
                {
                    string t = ln.Trim();
                    if (string.IsNullOrEmpty(t)) continue;
                    if (t.StartsWith("At line:") || t.StartsWith("+ CategoryInfo") || t.StartsWith("+ FullyQualifiedErrorId") || t.StartsWith("+ ~~") || t.StartsWith("~~")) continue;
                    if (!errLines.Contains(t)) errLines.Add(t);
                }
            }
            string cleanErr = string.Join("\r\n", errLines.ToArray()).Trim();
            if (!string.IsNullOrEmpty(prefix) && !string.IsNullOrEmpty(cleanErr)) return prefix + "\r\n" + cleanErr;
            if (!string.IsNullOrEmpty(prefix)) return prefix;
            return cleanErr;
        }

        private string RunPowerShellEncoded(string script, int timeoutMs, out int exitCode)
        {
            exitCode = -1;
            StringBuilder outBuf = new StringBuilder();
            StringBuilder errBuf = new StringBuilder();
            string tmpScript = null;
            try
            {
                string payload = "$ProgressPreference = 'SilentlyContinue'\r\n" + (script ?? "");
                string cmdToEncode = payload;
                if (payload.Length > 2500)
                {
                    tmpScript = Path.Combine(GetPrivateRunDir(), "anm_ps_" + Guid.NewGuid().ToString("N") + ".ps1");
                    File.WriteAllText(tmpScript, payload, new UTF8Encoding(true));
                    cmdToEncode = "$ProgressPreference='SilentlyContinue'; $s=[System.IO.File]::ReadAllText('" + SanitizePsSingleQuote(tmpScript) + "',[System.Text.Encoding]::UTF8); & ([scriptblock]::Create($s))";
                }
                ProcessStartInfo psi = new ProcessStartInfo("powershell.exe", "-NoProfile -NonInteractive -EncodedCommand " + EncodePsCommand(cmdToEncode))
                {
                    CreateNoWindow = true,
                    UseShellExecute = false,
                    RedirectStandardOutput = true,
                    RedirectStandardError = true,
                    StandardOutputEncoding = Encoding.UTF8,
                    StandardErrorEncoding = Encoding.UTF8
                };
                using (Process p = new Process { StartInfo = psi })
                {
                    p.OutputDataReceived += (s, e) => { if (e.Data != null) lock (outBuf) { outBuf.AppendLine(e.Data); } };
                    p.ErrorDataReceived += (s, e) => { if (e.Data != null) lock (errBuf) { errBuf.AppendLine(e.Data); } };
                    p.Start();
                    p.BeginOutputReadLine();
                    p.BeginErrorReadLine();
                    if (!p.WaitForExit(timeoutMs > 0 ? timeoutMs : 15000))
                    {
                        try { p.Kill(); } catch { }
                        exitCode = -1;
                        return "Timeout";
                    }
                    p.WaitForExit();
                    exitCode = p.ExitCode;
                }
            }
            catch (Exception ex)
            {
                errBuf.AppendLine(ex.Message);
            }
            finally
            {
                if (!string.IsNullOrEmpty(tmpScript))
                {
                    try { if (File.Exists(tmpScript)) File.Delete(tmpScript); } catch { }
                }
            }
            string stdoutClean = outBuf.ToString().Trim();
            string stderrClean = CleanPowerShellOutput(errBuf.ToString());
            if (!string.IsNullOrEmpty(stdoutClean) && !string.IsNullOrEmpty(stderrClean)) return stdoutClean + "\r\n" + stderrClean;
            return !string.IsNullOrEmpty(stdoutClean) ? stdoutClean : stderrClean;
        }

        private string RunCmd(string file, string args)
        {
            StringBuilder outBuf = new StringBuilder();
            StringBuilder errBuf = new StringBuilder();
            var psi = new ProcessStartInfo(file, args)
            {
                CreateNoWindow = true,
                UseShellExecute = false,
                RedirectStandardOutput = true,
                RedirectStandardError = true,
                StandardOutputEncoding = Encoding.UTF8,
                StandardErrorEncoding = Encoding.UTF8
            };
            using (var p = new Process { StartInfo = psi })
            {
                p.OutputDataReceived += (s, e) => { if (e.Data != null) lock (outBuf) { outBuf.AppendLine(e.Data); } };
                p.ErrorDataReceived += (s, e) => { if (e.Data != null) lock (errBuf) { errBuf.AppendLine(e.Data); } };
                p.Start();
                p.BeginOutputReadLine();
                p.BeginErrorReadLine();
                if (!p.WaitForExit(30000))
                {
                    try { p.Kill(); } catch { }
                }
                else
                {
                    p.WaitForExit();
                }
                return (outBuf.ToString() + errBuf.ToString()).Trim();
            }
        }

        private bool DetectActiveNetwork(bool silent)
        {
            suppressNetEvents = true;
            bool found = false;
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
                        if (ip.StartsWith("169.254.") || ip.StartsWith("127.")) continue;
                        string gwIp = "";
                        foreach (var gw in props.GatewayAddresses)
                        {
                            if (gw.Address.AddressFamily == AddressFamily.InterNetwork)
                            {
                                string cand = gw.Address.ToString();
                                if (cand != "0.0.0.0") { gwIp = cand; break; }
                            }
                        }
                        if (string.IsNullOrEmpty(gwIp)) continue;
                        txtAdapter.Text = ni.Name;
                        txtIp.Text = ip;
                        string maskStr = ua.IPv4Mask != null ? ua.IPv4Mask.ToString() : "255.255.255.0";
                        txtMask.Text = maskStr;
                        txtGw.Text = gwIp;
                        string d1 = "";
                        string d2 = "";
                        foreach (var dns in props.DnsAddresses)
                        {
                            if (dns.AddressFamily != AddressFamily.InterNetwork) continue;
                            if (string.IsNullOrEmpty(d1)) d1 = dns.ToString();
                            else if (string.IsNullOrEmpty(d2)) { d2 = dns.ToString(); break; }
                        }
                        txtDns1.Text = d1;
                        txtDns2.Text = d2;

                        string[] ipParts = ip.Split('.');
                        if (ipParts.Length == 4)
                        {
                            string detectedPref = ipParts[0] + "." + ipParts[1] + "." + ipParts[2];
                            if (txtScanPrefix != null && (string.IsNullOrWhiteSpace(txtScanPrefix.Text) || txtScanPrefix.Text.Trim() == lastAutoPrefix))
                            {
                                txtScanPrefix.Text = detectedPref;
                            }
                            lastAutoPrefix = detectedPref;
                            if (txtRwDhcpStart != null && string.IsNullOrWhiteSpace(txtRwDhcpStart.Text)) txtRwDhcpStart.Text = detectedPref + ".100";
                            if (txtRwDhcpEnd != null && string.IsNullOrWhiteSpace(txtRwDhcpEnd.Text)) txtRwDhcpEnd.Text = detectedPref + ".220";
                        }
                        if (txtRouterIp != null && string.IsNullOrWhiteSpace(txtRouterIp.Text)) txtRouterIp.Text = gwIp;
                        if (txtRwLanIp != null && string.IsNullOrWhiteSpace(txtRwLanIp.Text)) txtRwLanIp.Text = gwIp;
                        if (txtRwLanMask != null && string.IsNullOrWhiteSpace(txtRwLanMask.Text)) txtRwLanMask.Text = maskStr;
                        if (txtRwDns1 != null && string.IsNullOrWhiteSpace(txtRwDns1.Text)) txtRwDns1.Text = d1;
                        if (txtRwDns2 != null && string.IsNullOrWhiteSpace(txtRwDns2.Text)) txtRwDns2.Text = d2;

                        AppendLog("[+] Auto-detected LAN: " + ni.Name + " (" + ip + " / gw " + gwIp + ")");
                        found = true;
                        break;
                    }
                    if (found) break;
                }
                if (!found && !silent) MessageBox.Show(isEn ? "No active IPv4 network connection found." : "Активне підключення до IPv4-мережі не знайдено.", AppName, MessageBoxButtons.OK, MessageBoxIcon.Information);
            }
            catch (Exception ex) { AppendLog("[!] Detect error: " + ex.Message); }
            finally
            {
                suppressNetEvents = false;
                RefreshAllDynamic();
            }
            return found;
        }

        private async Task ScanPrintersAsync()
        {
            if (!DetectActiveNetwork(true))
            {
                MessageBox.Show(isEn ? "No active IPv4 network connection found. Connect to Wi-Fi or Ethernet and try again." : "Активне підключення до мережі не знайдено. Підключіться до Wi-Fi або Ethernet і повторіть спробу.", AppName, MessageBoxButtons.OK, MessageBoxIcon.Warning);
                return;
            }
            string baseIp = txtIp.Text.Trim();
            string[] parts = baseIp.Split('.');
            if (parts.Length != 4) return;
            string prefix = parts[0] + "." + parts[1] + "." + parts[2] + ".";
            btnScanPrinters.Enabled = false;
            if (prgScanPrinters != null) { prgScanPrinters.Value = 0; prgScanPrinters.Visible = true; }
            AppendLog("[*] Scanning " + prefix + "1-254 (9100, 631, 515)...");
            int found = 0;
            int doneScan = 0;
            await Task.Run(() =>
            {
                int[] ports = new int[] { 9100, 631, 515 };
                Parallel.For(1, 255, new ParallelOptions { MaxDegreeOfParallelism = 24 }, i =>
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
                    int cur = Interlocked.Increment(ref doneScan);
                    if (cur % 6 == 0 || cur == 254)
                    {
                        int pct = Math.Min(100, (cur * 100) / 254);
                        try { BeginInvoke(new Action(() => { if (prgScanPrinters != null) prgScanPrinters.Value = pct; })); } catch { }
                    }
                });
            });
            RefreshPrintersGrid(); RefreshTopology(); RefreshScript(); RefreshPageMeta();
            btnScanPrinters.Enabled = true;
            if (prgScanPrinters != null) prgScanPrinters.Visible = false;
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
            string adapter = SanitizeNetshAdapter(txtAdapter.Text);
            string ip = txtIp.Text.Trim();
            string mask = txtMask.Text.Trim();
            string gw = txtGw.Text.Trim();
            string d1 = txtDns1.Text.Trim();
            string d2 = txtDns2.Text.Trim();
            bool doDhcp = ipDhcp, doPerms = chkPrinterPerms.Checked, doFw = chkFirewall.Checked, doFlush = chkFlushDns.Checked;
            if (!doDhcp && (!SubnetCalc.IsValidIPv4(ip) || !SubnetCalc.IsValidMask(mask)))
            {
                btnApplyNet.Enabled = true;
                MessageBox.Show(isEn ? "Enter a valid IPv4 address and subnet mask first." : "Вкажіть коректну IPv4-адресу та маску підмережі.", AppName, MessageBoxButtons.OK, MessageBoxIcon.Warning);
                return;
            }
            string safeGw = SubnetCalc.IsValidIPv4(gw) ? gw : "";
            string safeD1 = SubnetCalc.IsValidIPv4(d1) ? d1 : "";
            string safeD2 = SubnetCalc.IsValidIPv4(d2) ? d2 : "";
            await Task.Run(() =>
            {
                AppendLog("[*] Applying IPv4 to " + adapter + "...");
                if (doDhcp) RunCmd("netsh", "interface ipv4 set address name=\"" + adapter + "\" source=dhcp");
                else RunCmd("netsh", "interface ipv4 set address name=\"" + adapter + "\" static " + ip + " " + mask + (string.IsNullOrEmpty(safeGw) ? "" : " " + safeGw));
                if (!string.IsNullOrEmpty(safeD1))
                {
                    RunCmd("netsh", "interface ipv4 set dnsservers name=\"" + adapter + "\" static " + safeD1 + " primary");
                    if (!string.IsNullOrEmpty(safeD2)) RunCmd("netsh", "interface ipv4 add dnsservers name=\"" + adapter + "\" " + safeD2 + " index=2");
                }
                if (doPerms || doFw)
                {
                    AppendLog("[*] Configuring all Windows printer permissions...");
                    int psExit;
                    RunPowerShellEncoded("Get-NetConnectionProfile | Set-NetConnectionProfile -NetworkCategory Private -ErrorAction SilentlyContinue; foreach ($s in @('Spooler','FDResPub','fdPHost','SSDPSRV','upnphost','LanmanWorkstation','LanmanServer')) { Set-Service -Name $s -StartupType Automatic -ErrorAction SilentlyContinue; Start-Service -Name $s -ErrorAction SilentlyContinue }; New-Item -Path 'HKLM:\\SOFTWARE\\Policies\\Microsoft\\Windows NT\\Printers\\PointAndPrint' -Force | Out-Null; Set-ItemProperty -Path 'HKLM:\\SOFTWARE\\Policies\\Microsoft\\Windows NT\\Printers\\PointAndPrint' -Name 'RestrictDriverInstallationToAdministrators' -Value 0 -Type DWord -ErrorAction SilentlyContinue; Set-ItemProperty -Path 'HKLM:\\SYSTEM\\CurrentControlSet\\Control\\Print' -Name 'RpcAuthnLevelPrivacyEnabled' -Value 0 -Type DWord -ErrorAction SilentlyContinue; Set-ItemProperty -Path 'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\DriverSearching' -Name 'SearchOrderConfig' -Value 1 -Type DWord -ErrorAction SilentlyContinue", 20000, out psExit);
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
                    string pName = SanitizePsSingle(pr.Name);
                    string pHost = SanitizePsSingle(pr.Host);
                    string pDrv = SanitizePsSingle(string.IsNullOrWhiteSpace(pr.Driver) ? "Microsoft IPP Class Driver" : pr.Driver);
                    string pQueue = SanitizePsSingle(string.IsNullOrWhiteSpace(pr.Queue) ? "Printer" : pr.Queue);
                    int pPort = (pr.Port >= 1 && pr.Port <= 65535) ? pr.Port : 9100;
                    string portName = "IP_" + Regex.Replace(pr.Host ?? "", "[^a-zA-Z0-9._-]", "_") + "_" + pPort;
                    string ps;
                    if (pr.Protocol == "smb")
                    {
                        string share = pHost.StartsWith("\\\\") ? pHost : "\\\\" + pHost + "\\" + pQueue;
                        ps = "Add-Printer -ConnectionName '" + share + "' -ErrorAction SilentlyContinue";
                    }
                    else
                    {
                        string drvTok = Regex.Replace((pr.Name ?? "").Split(' ')[0], "[^a-zA-Z0-9_-]", "");
                        if (string.IsNullOrEmpty(drvTok)) drvTok = "Printer";
                        string wu = pr.UseWindowsUpdate ? "try { $s = New-Object -ComObject Microsoft.Update.Session; $q = $s.CreateUpdateSearcher().Search(\"IsInstalled=0 and Type='Driver'\"); $d = $q.Updates | Where-Object { $_.Title -match '" + drvTok + "|Printer|PCL' } | Select-Object -First 1; if ($d) { $c = New-Object -ComObject Microsoft.Update.UpdateColl; [void]$c.Add($d); $dl = $s.CreateUpdateDownloader(); $dl.Updates = $c; $dl.Download() | Out-Null; $ins = $s.CreateUpdateInstaller(); $ins.Updates = $c; $ins.Install() | Out-Null } } catch {}; " : "";
                        ps = wu + "if (-not (Get-PrinterPort -Name '" + SanitizePsSingle(portName) + "' -ErrorAction SilentlyContinue)) { Add-PrinterPort -Name '" + SanitizePsSingle(portName) + "' -PrinterHostAddress '" + pHost + "' -PortNumber " + pPort + " }; Add-PrinterDriver -Name '" + pDrv + "' -ErrorAction SilentlyContinue; $drv = if (Get-PrinterDriver -Name '" + pDrv + "' -ErrorAction SilentlyContinue) { '" + pDrv + "' } else { 'Microsoft IPP Class Driver' }; if (-not (Get-Printer -Name '" + pName + "' -ErrorAction SilentlyContinue)) { Add-Printer -Name '" + pName + "' -PortName '" + SanitizePsSingle(portName) + "' -DriverName $drv }";
                    }
                    int exitCode;
                    RunPowerShellEncoded(ps, 30000, out exitCode);
                    AppendLog("[+] Printer ready: " + pr.Name);
                }
            });
        }

        private async Task RollbackAsync()
        {
            if (!IsAdmin()) { MessageBox.Show(isEn ? "Run as Administrator." : "Запустіть від імені Адміністратора.", AppName, MessageBoxButtons.OK, MessageBoxIcon.Warning); return; }
            string adapter = SanitizeNetshAdapter(txtAdapter.Text);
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

        private static string FetchTextHttps(string url)
        {
            EnsureModernTls();
            HttpWebRequest req = (HttpWebRequest)WebRequest.Create(url);
            req.Method = "GET";
            req.UserAgent = "NetworkMaster/" + AppVersion;
            req.Accept = "application/vnd.github+json";
            req.Timeout = 15000;
            req.ReadWriteTimeout = 15000;
            req.AllowAutoRedirect = true;
            using (HttpWebResponse resp = (HttpWebResponse)req.GetResponse())
            using (Stream stream = resp.GetResponseStream())
            using (StreamReader sr = new StreamReader(stream, Encoding.UTF8))
            {
                return sr.ReadToEnd();
            }
        }

        private static void DownloadFileVerified(string url, string destPath, Action<long, long> onProgress)
        {
            EnsureModernTls();
            HttpWebRequest req = (HttpWebRequest)WebRequest.Create(url);
            req.Method = "GET";
            req.UserAgent = "NetworkMaster/" + AppVersion;
            req.Timeout = 30000;
            req.ReadWriteTimeout = 30000;
            req.AllowAutoRedirect = true;
            string partPath = destPath + ".part";
            long expectedLen = -1;
            try
            {
                using (HttpWebResponse resp = (HttpWebResponse)req.GetResponse())
                {
                    expectedLen = resp.ContentLength;
                    long totalRead = 0;
                    using (Stream src = resp.GetResponseStream())
                    using (FileStream dst = new FileStream(partPath, FileMode.Create, FileAccess.Write, FileShare.None))
                    {
                        byte[] buf = new byte[16384];
                        int read;
                        while ((read = src.Read(buf, 0, buf.Length)) > 0)
                        {
                            dst.Write(buf, 0, read);
                            totalRead += read;
                            if (onProgress != null) onProgress(totalRead, expectedLen);
                        }
                        dst.Flush();
                    }
                }
                FileInfo fi = new FileInfo(partPath);
                if (expectedLen > 0 && fi.Length != expectedLen)
                {
                    throw new IOException("Incomplete download.");
                }
                if (!IsValidPeExecutable(partPath))
                {
                    throw new InvalidDataException("Downloaded file failed PE integrity verification.");
                }
                if (File.Exists(destPath)) File.Delete(destPath);
                File.Move(partPath, destPath);
            }
            catch
            {
                try { if (File.Exists(partPath)) File.Delete(partPath); } catch { }
                throw;
            }
        }

        private async Task CheckUpdatesAsync()
        {
            btnCheckUpdates.Enabled = false;
            lblUpdateStatus.Text = isEn ? "Checking..." : "Перевірка...";
            await Task.Run(() =>
            {
                try
                {
                    latestExeUrl = "";
                    string json = FetchTextHttps(UpdateApi);
                    Match m = Regex.Match(json, "\"tag_name\"\\s*:\\s*\"([^\"]+)\"");
                    string latest = m.Success ? m.Groups[1].Value.TrimStart('v', 'V') : "";
                    MatchCollection assets = Regex.Matches(json, "\"browser_download_url\"\\s*:\\s*\"([^\"]+\\.exe)\"", RegexOptions.IgnoreCase);
                    foreach (Match am in assets)
                    {
                        string cand = am.Groups[1].Value;
                        if (!string.IsNullOrEmpty(latest) && cand.IndexOf(latest, StringComparison.OrdinalIgnoreCase) >= 0)
                        {
                            latestExeUrl = cand;
                            break;
                        }
                        if (string.IsNullOrEmpty(latestExeUrl)) latestExeUrl = cand;
                    }
                    if (!string.IsNullOrEmpty(latest))
                    {
                        latestPublishedVersion = latest;
                        bool hasNewer = CompareSemver(latest, AppVersion) > 0;
                        latestVersion = hasNewer ? latest : "";
                        latestExeName = "AdvancedNetworkMaster v" + latest + ".exe";
                        if (!IsDisposed && IsHandleCreated)
                        {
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
                    else
                    {
                        if (!IsDisposed && IsHandleCreated)
                        {
                            Invoke(new Action(() =>
                            {
                                btnUpdateApp.Visible = false;
                                lblUpdateStatus.Text = isEn ? "No published releases found yet." : "Опублікованих релізів ще не знайдено.";
                            }));
                        }
                    }
                }
                catch (WebException wex)
                {
                    HttpWebResponse hr = wex.Response as HttpWebResponse;
                    int code = hr != null ? (int)hr.StatusCode : 0;
                    string msg = code == 404
                        ? (isEn ? "No published releases found yet." : "Опублікованих релізів ще не знайдено.")
                        : (code == 403
                            ? (isEn ? "Rate limit reached. Try again later." : "Перевищено ліміт запитів. Спробуйте пізніше.")
                            : (code > 0
                                ? (isEn ? "Update server returned HTTP " + code : "Сервер оновлень повернув помилку HTTP " + code)
                                : (isEn ? "Network error while checking updates." : "Помилка мережі під час перевірки оновлень.")));
                    if (!IsDisposed && IsHandleCreated)
                    {
                        Invoke(new Action(() =>
                        {
                            btnUpdateApp.Visible = false;
                            lblUpdateStatus.Text = msg;
                        }));
                    }
                }
                catch
                {
                    if (!IsDisposed && IsHandleCreated)
                    {
                        Invoke(new Action(() =>
                        {
                            btnUpdateApp.Visible = false;
                            lblUpdateStatus.Text = isEn ? "Failed to check for updates." : "Не вдалося перевірити оновлення.";
                        }));
                    }
                }
            });
            btnCheckUpdates.Enabled = true;
        }

        private static bool IsValidPeExecutable(string filePath)
        {
            try
            {
                if (!File.Exists(filePath)) return false;
                FileInfo fi = new FileInfo(filePath);
                if (fi.Length < 4096) return false;
                using (FileStream fs = File.OpenRead(filePath))
                {
                    if (fs.ReadByte() != 0x4D || fs.ReadByte() != 0x5A) return false;
                    fs.Seek(0x3C, SeekOrigin.Begin);
                    byte[] offBytes = new byte[4];
                    if (fs.Read(offBytes, 0, 4) != 4) return false;
                    int peOffset = BitConverter.ToInt32(offBytes, 0);
                    if (peOffset < 0x40 || peOffset > fi.Length - 4) return false;
                    fs.Seek(peOffset, SeekOrigin.Begin);
                    return fs.ReadByte() == 0x50 && fs.ReadByte() == 0x45 && fs.ReadByte() == 0x00 && fs.ReadByte() == 0x00;
                }
            }
            catch { return false; }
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
            if (prgUpdateApp != null) { prgUpdateApp.Value = 0; prgUpdateApp.Visible = true; }
            lblUpdateStatus.Text = isEn ? "Downloading " + latestExeName + "..." : "Завантаження " + latestExeName + "...";
            string targetDir = Path.GetDirectoryName(Application.ExecutablePath);
            if (string.IsNullOrEmpty(targetDir)) targetDir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), "Downloads");
            string safeFileName = Regex.Replace(latestExeName, @"[^a-zA-Z0-9._ \-]", "");
            if (!safeFileName.EndsWith(".exe", StringComparison.OrdinalIgnoreCase)) safeFileName = "AdvancedNetworkMaster v" + latestVersion + ".exe";
            string destPath = Path.Combine(targetDir, safeFileName);
            if (string.Equals(Path.GetFullPath(destPath), Path.GetFullPath(Application.ExecutablePath), StringComparison.OrdinalIgnoreCase))
            {
                destPath = Path.Combine(targetDir, "AdvancedNetworkMaster v" + latestVersion + " (new).exe");
            }
            bool ok = false;
            string savedPath = "";
            string errMsg = "";
            int lastPct = -1;
            Action<long, long> reportProgress = (loaded, total) =>
            {
                int pct = total > 0 ? (int)Math.Min(100, (loaded * 100L) / total) : 0;
                if (pct != lastPct)
                {
                    lastPct = pct;
                    try
                    {
                        BeginInvoke(new Action(() =>
                        {
                            if (prgUpdateApp != null)
                            {
                                if (total > 0) { prgUpdateApp.Style = ProgressBarStyle.Continuous; prgUpdateApp.Value = pct; }
                                else prgUpdateApp.Style = ProgressBarStyle.Marquee;
                            }
                            string sz = total > 0
                                ? ((loaded / 1024) + " / " + (total / 1024) + " KB (" + pct + "%)")
                                : ((loaded / 1024) + " KB");
                            lblUpdateStatus.Text = (isEn ? "Downloading " : "Завантаження ") + latestExeName + " — " + sz;
                        }));
                    }
                    catch { }
                }
            };
            await Task.Run(() =>
            {
                try
                {
                    string tryPath = destPath;
                    try
                    {
                        DownloadFileVerified(latestExeUrl, tryPath, reportProgress);
                    }
                    catch
                    {
                        string dlDir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), "Downloads");
                        if (!Directory.Exists(dlDir)) dlDir = Path.GetTempPath();
                        tryPath = Path.Combine(dlDir, safeFileName);
                        DownloadFileVerified(latestExeUrl, tryPath, reportProgress);
                    }
                    savedPath = tryPath;
                    ok = true;
                }
                catch (Exception ex)
                {
                    errMsg = ex.Message;
                }
            });
            if (ok && File.Exists(savedPath))
            {
                try
                {
                    string workDir = Path.GetDirectoryName(savedPath);
                    Process.Start(new ProcessStartInfo(savedPath) { UseShellExecute = true, WorkingDirectory = string.IsNullOrEmpty(workDir) ? targetDir : workDir });
                    Application.Exit();
                    return;
                }
                catch
                {
                    lblUpdateStatus.Text = (isEn ? "Update saved to: " : "Оновлення збережено: ") + savedPath;
                }
            }
            else
            {
                lblUpdateStatus.Text = string.IsNullOrEmpty(errMsg)
                    ? (isEn ? "Failed to download update. Try again later." : "Не вдалося завантажити оновлення. Спробуйте пізніше.")
                    : ((isEn ? "Update error: " : "Помилка оновлення: ") + errMsg);
            }
            if (prgUpdateApp != null) { prgUpdateApp.Visible = false; prgUpdateApp.Style = ProgressBarStyle.Continuous; }
            btnUpdateApp.Enabled = true;
            btnCheckUpdates.Enabled = true;
        }

        private async Task ScanLanDevicesAsync(bool forceActiveNetwork)
        {
            bool detectedOk = DetectActiveNetwork(true);
            string prefix = "";
            if (forceActiveNetwork)
            {
                if (!detectedOk)
                {
                    MessageBox.Show(isEn ? "No active IPv4 network connection found. Connect to Wi-Fi or Ethernet and try again." : "Активне підключення до мережі не знайдено. Підключіться до Wi-Fi або Ethernet і повторіть спробу.", AppName, MessageBoxButtons.OK, MessageBoxIcon.Warning);
                    return;
                }
                prefix = lastAutoPrefix;
                if (txtScanPrefix != null) txtScanPrefix.Text = prefix;
            }
            else
            {
                prefix = (txtScanPrefix.Text ?? "").Trim().TrimEnd('.');
                if (string.IsNullOrEmpty(prefix) && detectedOk)
                {
                    prefix = lastAutoPrefix;
                    txtScanPrefix.Text = prefix;
                }
            }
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
                MessageBox.Show(isEn ? "Connect to an active network or enter a valid /24 subnet prefix." : "Підключіться до активної мережі або вкажіть коректний префікс підмережі (/24).", AppName, MessageBoxButtons.OK, MessageBoxIcon.Warning);
                return;
            }
            btnScanLan.Enabled = false;
            if (btnNetMapScan != null) btnNetMapScan.Enabled = false;
            if (prgScanLan != null) { prgScanLan.Value = 0; prgScanLan.Visible = true; }
            if (prgNetMapScan != null) { prgNetMapScan.Value = 0; prgNetMapScan.Visible = true; }
            txtDevStatus.Text = isEn ? "Scanning " + prefix + ".1-254..." : "Сканування " + prefix + ".1-254...";
            gridDevices.Rows.Clear();
            lanDevices.Clear();
            string gwIp = txtGw.Text.Trim();
            List<LanDeviceRow> found = new List<LanDeviceRow>();
            object locker = new object();
            int lanDone = 0;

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

                int[] probePorts = new int[] { 445, 9100, 631, 515, 80, 443, 3389, 22, 62078, 5555 };
                Parallel.For(1, 255, new ParallelOptions { MaxDegreeOfParallelism = 24 }, i =>
                {
                    string ip = prefix + "." + i;
                    bool alive = arpMap.ContainsKey(ip) || ip == gwIp;
                    int lat = 0;
                    try
                    {
                        using (Ping ping = new Ping())
                        {
                            PingReply rep = ping.Send(ip, 180);
                            if (rep != null && rep.Status == IPStatus.Success) { alive = true; lat = (int)rep.RoundtripTime; }
                        }
                    }
                    catch { }

                    // Skip heavy 8-port TCP probing for unresponsive hosts (cuts socket churn by ~75%)
                    if (!alive)
                    {
                        int curSkip = Interlocked.Increment(ref lanDone);
                        if (curSkip % 6 == 0 || curSkip == 254)
                        {
                            int pctSkip = Math.Min(100, (curSkip * 100) / 254);
                            try { BeginInvoke(new Action(() => { if (prgScanLan != null) prgScanLan.Value = pctSkip; if (prgNetMapScan != null) prgNetMapScan.Value = pctSkip; })); } catch { }
                        }
                        return;
                    }

                    List<int> openPorts = new List<int>();
                    foreach (int p in probePorts)
                    {
                        try
                        {
                            using (TcpClient tcp = new TcpClient())
                            {
                                IAsyncResult ar = tcp.BeginConnect(ip, p, null, null);
                                if (ar.AsyncWaitHandle.WaitOne(120) && tcp.Connected)
                                {
                                    tcp.EndConnect(ar);
                                    openPorts.Add(p);
                                }
                            }
                        }
                        catch { }
                    }

                    string host = ip;
                    try { string hn = Dns.GetHostEntry(ip).HostName; if (!string.IsNullOrEmpty(hn)) host = hn; } catch { }
                    string mac = arpMap.ContainsKey(ip) ? arpMap[ip] : "-";
                    bool hasSmb = openPorts.Contains(445);
                    bool isPrinter = openPorts.Contains(9100) || openPorts.Contains(631) || openPorts.Contains(515);
                    bool isPhone = !isPrinter && TopologyCanvas.IsPhoneHost(host, openPorts);
                    string dtype = "Other";
                    if (ip == gwIp) dtype = "Router";
                    else if (isPrinter) dtype = "Printer";
                    else if (isPhone) dtype = "Phone";
                    else if (hasSmb || openPorts.Contains(3389)) dtype = "PC / Server";
                    else if (openPorts.Contains(80) || openPorts.Contains(443)) dtype = "Web";
                    else if (openPorts.Contains(22)) dtype = "SSH";

                    List<string> pStr = new List<string>();
                    foreach (int op in openPorts) pStr.Add(op.ToString());
                    LanDeviceRow row = new LanDeviceRow { Ip = ip, Mac = mac, Hostname = host, Ports = string.Join(", ", pStr.ToArray()), DeviceType = dtype, LatencyMs = lat, HasSmb = hasSmb, IsPrinter = isPrinter, IsPhone = isPhone };
                    lock (locker) found.Add(row);
                    int curOk = Interlocked.Increment(ref lanDone);
                    int pctOk = Math.Min(100, (curOk * 100) / 254);
                    try { BeginInvoke(new Action(() => { if (prgScanLan != null) prgScanLan.Value = pctOk; if (prgNetMapScan != null) prgNetMapScan.Value = pctOk; })); } catch { }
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
            if (prgScanLan != null) prgScanLan.Visible = false;
            if (prgNetMapScan != null) prgNetMapScan.Visible = false;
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
            string full = SanitizeExplorerPath(gridFiles.SelectedRows[0].Tag as string);
            if (string.IsNullOrEmpty(full)) return;
            if (Directory.Exists(full)) ListUncDirectory(full);
            else if (File.Exists(full)) { try { Process.Start("explorer.exe", "/select,\"" + full + "\""); } catch { } }
        }

        private void OpenCurrentPathInExplorer()
        {
            string safePath = SanitizeExplorerPath(txtCurrentPath.Text);
            if (string.IsNullOrEmpty(safePath)) return;
            try { Process.Start("explorer.exe", "\"" + safePath + "\""); } catch { }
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
            if (r == null || !SubnetCalc.IsValidIPv4(r.Ip)) return;
            string url = r.Ports.Contains("443") ? "https://" + r.Ip + "/" : "http://" + r.Ip + "/";
            if (IsSafeHttpUrl(url)) { try { Process.Start(url); } catch { } }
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
            if (IsSafeHttpUrl(url)) { try { Process.Start(url); } catch { } }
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
            string user = Regex.Replace(txtRouterLogin.Text ?? "", @"[^a-zA-Z0-9._-]", "");
            if (string.IsNullOrEmpty(user)) user = "admin";
            string lanIp = Regex.Replace(txtRwLanIp.Text ?? "", @"[^0-9.]", "");
            if (!IsValidIpv4Simple(lanIp)) lanIp = "192.168.1.1";
            string lanMask = Regex.Replace(txtRwLanMask.Text ?? "", @"[^0-9.]", "");
            if (!IsValidIpv4Simple(lanMask)) lanMask = "255.255.255.0";
            string dhcpStart = Regex.Replace(txtRwDhcpStart.Text ?? "", @"[^0-9.]", "");
            if (!IsValidIpv4Simple(dhcpStart)) dhcpStart = "192.168.1.100";
            string dhcpEnd = Regex.Replace(txtRwDhcpEnd.Text ?? "", @"[^0-9.]", "");
            if (!IsValidIpv4Simple(dhcpEnd)) dhcpEnd = "192.168.1.200";
            string dns1 = Regex.Replace(txtRwDns1.Text ?? "", @"[^0-9.]", "");
            if (!IsValidIpv4Simple(dns1)) dns1 = "1.1.1.1";
            string dns2 = Regex.Replace(txtRwDns2.Text ?? "", @"[^0-9.]", "");
            if (!IsValidIpv4Simple(dns2)) dns2 = "";
            string cleanSsid = Regex.Replace(txtRwSsid24.Text ?? "", @"[\r\n\0""'\\$\[\];|&]", "").Trim();
            if (string.IsNullOrEmpty(cleanSsid)) cleanSsid = "Office-WiFi";
            string rawAuthPass = includeSecret ? (txtRouterPass.Text ?? "") : "********";
            string authPass = Regex.Replace(rawAuthPass, @"[\r\n\0]", "");
            string rawWifiPass = includeSecret ? (txtRwWifiPass.Text ?? "") : "********";
            string wifiPass = Regex.Replace(rawWifiPass, @"[\r\n\0""'\\$\[\];|&]", "");

            StringBuilder sb = new StringBuilder();
            if (vendor == "mikrotik")
            {
                sb.AppendLine("# " + AppName + " v" + AppVersion + " — MikroTik RouterOS");
                sb.AppendLine("# ssh " + user + "@" + gw + "  (password: " + authPass + ")");
                sb.AppendLine("/ip address set [find interface=bridge] address=" + lanIp + "/24");
                sb.AppendLine("/ip pool set [find name=default-dhcp] ranges=" + dhcpStart + "-" + dhcpEnd);
                sb.AppendLine("/ip dhcp-server set [find name=defconf] disabled=" + (chkRwDhcp.Checked ? "no" : "yes"));
                sb.AppendLine("/ip dns set servers=" + dns1 + (string.IsNullOrEmpty(dns2) ? "" : "," + dns2) + " allow-remote-requests=yes");
                sb.AppendLine("/interface wireless set [find default-name=wlan1] ssid=\"" + cleanSsid + "\" hide-ssid=" + (chkRwHideSsid.Checked ? "yes" : "no"));
                sb.AppendLine("/ip upnp set enabled=" + (chkRwUpnp.Checked ? "yes" : "no"));
                sb.AppendLine("/ip service set www disabled=" + (chkRwRemote.Checked ? "no" : "yes"));
                return sb.ToString();
            }
            sb.AppendLine("#!/usr/bin/env bash");
            sb.AppendLine("# " + AppName + " v" + AppVersion + " — Router Config (" + vendor.ToUpper() + ")");
            sb.AppendLine("# ssh " + user + "@" + gw + "  (password: " + authPass + ")");
            sb.AppendLine("uci set network.lan.ipaddr='" + lanIp + "'");
            sb.AppendLine("uci set network.lan.netmask='" + lanMask + "'");
            sb.AppendLine("uci set dhcp.lan.ignore='" + (chkRwDhcp.Checked ? "0" : "1") + "'");
            sb.AppendLine("uci set network.lan.dns='" + (string.IsNullOrEmpty(dns2) ? dns1 : (dns1 + " " + dns2)) + "'");
            sb.AppendLine("uci set wireless.default_radio0.ssid='" + cleanSsid + "'");
            sb.AppendLine("uci set wireless.default_radio0.key='" + wifiPass + "'");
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
                IntPtr[] large = new IntPtr[1];
                IntPtr[] small = new IntPtr[1];
                uint count = ExtractIconEx(Application.ExecutablePath, 0, large, small, 1);
                if (count > 0)
                {
                    if (large[0] != IntPtr.Zero)
                    {
                        using (Icon tmp = Icon.FromHandle(large[0])) { appIconBig = (Icon)tmp.Clone(); }
                        DestroyIcon(large[0]);
                    }
                    if (small[0] != IntPtr.Zero)
                    {
                        using (Icon tmp = Icon.FromHandle(small[0])) { appIconSmall = (Icon)tmp.Clone(); }
                        DestroyIcon(small[0]);
                    }
                    if (appIconBig != null) { this.Icon = appIconBig; return; }
                    if (appIconSmall != null) { appIconSmall.Dispose(); appIconSmall = null; }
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

        private void BuildVpnView()
        {
            pnlVpn = new Panel { Dock = DockStyle.Fill, Visible = false };
            contentHost.Controls.Add(pnlVpn);

            vpnTabBar = new Panel { Dock = DockStyle.Top, Height = 44, Padding = new Padding(4, 4, 4, 8) };
            btnVpnTabConn = new Button { Text = "Підключення і безпека", Location = new Point(4, 4), Size = new Size(192, 30), FlatStyle = FlatStyle.Flat, Font = new Font("Segoe UI", 8.8f, FontStyle.Bold), Cursor = Cursors.Hand };
            btnVpnTabConn.FlatAppearance.BorderSize = 1;
            btnVpnTabConn.Click += (s, e) => SwitchVpnTab("connection");

            btnVpnTabApps = new Button { Text = "Програми через VPN", Location = new Point(202, 4), Size = new Size(188, 30), FlatStyle = FlatStyle.Flat, Font = new Font("Segoe UI", 8.8f, FontStyle.Bold), Cursor = Cursors.Hand };
            btnVpnTabApps.FlatAppearance.BorderSize = 1;
            btnVpnTabApps.Click += (s, e) => SwitchVpnTab("apps");
            vpnTabBar.Controls.AddRange(new Control[] { btnVpnTabConn, btnVpnTabApps });

            vpnTabHost = new Panel { Dock = DockStyle.Fill, Size = new Size(900, 660) };
            pnlVpnMainBody = new Panel { Dock = DockStyle.Fill, AutoScroll = true, Size = new Size(900, 660) };
            pnlVpnAppsBody = new Panel { Dock = DockStyle.Fill, AutoScroll = true, Visible = false, Size = new Size(900, 660) };
            vpnTabHost.Controls.Add(pnlVpnMainBody);
            vpnTabHost.Controls.Add(pnlVpnAppsBody);
            pnlVpn.Controls.Add(vpnTabHost);
            pnlVpn.Controls.Add(vpnTabBar);
            vpnTabBar.SendToBack();

            CardPanel ipCard = new CardPanel { Location = new Point(4, 4), Size = new Size(884, 96), Anchor = AnchorStyles.Top | AnchorStyles.Left | AnchorStyles.Right };
            lblVpnIpTitle = new Label { Location = new Point(20, 14), Size = new Size(400, 18), Font = new Font("Segoe UI", 8.4f), Tag = "muted" };
            lblVpnIpValue = new Label { Text = "—", Location = new Point(20, 34), Size = new Size(340, 32), Font = new Font("Consolas", 16f, FontStyle.Bold), Tag = "title" };
            lblVpnState = new Label { Location = new Point(20, 68), Size = new Size(560, 18), AutoSize = false, AutoEllipsis = true, Font = new Font("Segoe UI", 8.2f), Tag = "accent" };

            btnVpnCheckIp = new Button { Location = new Point(470, 24), Size = new Size(118, 32), FlatStyle = FlatStyle.Flat, Font = new Font("Segoe UI", 8.3f, FontStyle.Bold), Cursor = Cursors.Hand, Anchor = AnchorStyles.Top | AnchorStyles.Right };
            btnVpnCheckIp.FlatAppearance.BorderSize = 1;
            btnVpnCheckIp.Click += async (s, e) => await CheckExternalIpAsync();

            btnVpnCopyIp = new Button { Location = new Point(596, 24), Size = new Size(92, 32), FlatStyle = FlatStyle.Flat, Font = new Font("Segoe UI", 8.3f, FontStyle.Bold), Cursor = Cursors.Hand, Anchor = AnchorStyles.Top | AnchorStyles.Right };
            btnVpnCopyIp.FlatAppearance.BorderSize = 1;
            btnVpnCopyIp.Click += (s, e) =>
            {
                if (!hideLocalIdentity && !string.IsNullOrEmpty(lastExternalIp))
                {
                    Clipboard.SetText(lastExternalIp);
                    MessageBox.Show((isEn ? "Copied IP: " : "IP скопійовано: ") + lastExternalIp, AppName, MessageBoxButtons.OK, MessageBoxIcon.Information);
                }
            };

            btnVpnHideIp = new Button { Location = new Point(696, 24), Size = new Size(168, 32), FlatStyle = FlatStyle.Flat, Font = new Font("Segoe UI", 8.3f, FontStyle.Bold), Cursor = Cursors.Hand, Anchor = AnchorStyles.Top | AnchorStyles.Right };
            btnVpnHideIp.FlatAppearance.BorderSize = 1;
            btnVpnHideIp.Click += (s, e) => ToggleHideLocalIdentity();

            ipCard.Controls.AddRange(new Control[] { lblVpnIpTitle, lblVpnIpValue, lblVpnState, btnVpnCheckIp, btnVpnCopyIp, btnVpnHideIp });
            pnlVpnMainBody.Controls.Add(ipCard);

            CardPanel cfgCard = new CardPanel { Location = new Point(4, 112), Size = new Size(884, 294), Anchor = AnchorStyles.Top | AnchorStyles.Left | AnchorStyles.Right };
            lblVpnLocTitle = new Label { Location = new Point(20, 14), Size = new Size(340, 20), Font = new Font("Segoe UI", 9.6f, FontStyle.Bold), Tag = "title" };
            cmbVpnLocation = new ComboBox { Location = new Point(20, 38), Size = new Size(320, 26), DropDownStyle = ComboBoxStyle.DropDownList, Font = new Font("Segoe UI", 8.8f) };
            foreach (var loc in vpnLocations) cmbVpnLocation.Items.Add(loc[1] + "  ·  " + (isEn ? loc[3] : loc[2]));
            cmbVpnLocation.SelectedIndex = 1;
            cmbVpnLocation.SelectedIndexChanged += (s, e) =>
            {
                int idx = cmbVpnLocation.SelectedIndex;
                if (idx >= 0 && idx < vpnLocations.Length)
                {
                    vpnLocationId = vpnLocations[idx][0];
                    bool isDef = string.IsNullOrWhiteSpace(vpnProfileName);
                    if (!isDef)
                    {
                        foreach (var l in vpnLocations) if (string.Equals(l[4], vpnProfileName.Trim(), StringComparison.OrdinalIgnoreCase)) isDef = true;
                    }
                    if (isDef && txtVpnProfile != null) { vpnProfileName = vpnLocations[idx][4]; txtVpnProfile.Text = vpnProfileName; }
                    RefreshVpnScript();
                }
            };

            Label lblProf = new Label { Text = "VPN-профіль / тунель", Location = new Point(358, 16), Size = new Size(220, 18), Font = new Font("Segoe UI", 8.2f), Tag = "muted" };
            txtVpnProfile = MakeInput(vpnProfileName, 358, 38, 250);
            txtVpnProfile.TextChanged += (s, e) => { vpnProfileName = txtVpnProfile.Text.Trim(); RefreshVpnScript(); };

            Label lblProto = new Label { Text = "Режим / протокол", Location = new Point(624, 16), Size = new Size(160, 18), Font = new Font("Segoe UI", 8.2f), Tag = "muted" };
            cmbVpnProto = new ComboBox { Location = new Point(624, 38), Size = new Size(240, 26), DropDownStyle = ComboBoxStyle.DropDownList, Font = new Font("Segoe UI", 8.6f), Anchor = AnchorStyles.Top | AnchorStyles.Right };
            cmbVpnProto.Items.AddRange(new object[] { "Tor (безкоштовно, без акаунта)", "VLESS + Reality (anti-DPI)", "Hysteria 2 (QUIC obfs)", "TUIC v5 (QUIC / BBR)", "Windows VPN / SSTP & L2TP" });
            cmbVpnProto.SelectedIndex = 0;
            cmbVpnProto.SelectedIndexChanged += (s, e) =>
            {
                vpnProtocol = GetVpnProtocolByIndex(cmbVpnProto.SelectedIndex);
                ApplyVpnConnectLabels();
                RefreshVpnScript();
            };

            Label lblSysProf = new Label { Text = "Виявлені VPN-профілі Windows:", Location = new Point(20, 74), Size = new Size(260, 18), Font = new Font("Segoe UI", 8.1f), Tag = "muted" };
            cmbVpnProfiles = new ComboBox { Location = new Point(20, 94), Size = new Size(256, 26), DropDownStyle = ComboBoxStyle.DropDownList, Font = new Font("Segoe UI", 8.4f) };
            cmbVpnProfiles.SelectedIndexChanged += (s, e) =>
            {
                string sel = Convert.ToString(cmbVpnProfiles.SelectedItem ?? "").Trim();
                if (!string.IsNullOrEmpty(sel) && txtVpnProfile != null) { txtVpnProfile.Text = sel; }
            };
            btnVpnRefreshProfiles = MakeMiniBtn("Знайти профілі", 282, 93, 118);
            btnVpnRefreshProfiles.Height = 27;
            btnVpnRefreshProfiles.Click += async (s, e) => await DetectWindowsVpnProfilesAsync();

            chkVpnDnsGuard = new ToggleSwitch { Text = "Захист від витоку DNS (Tor DNS / DoH 1.1.1.1)", Location = new Point(416, 76), AutoSize = true, Checked = true, Font = new Font("Segoe UI", 8.4f) };
            chkVpnDnsGuard.CheckedChanged += (s, e) => RefreshVpnScript();
            chkVpnKillSwitch = new ToggleSwitch { Text = "Kill Switch (блок поза тунелем)", Location = new Point(416, 104), AutoSize = true, Checked = false, Font = new Font("Segoe UI", 8.4f) };
            chkVpnKillSwitch.CheckedChanged += (s, e) => RefreshVpnScript();
            chkVpnRouteFlag = new ToggleSwitch { Text = "Позначити VPN/Tor активним на схемі", Location = new Point(20, 134), AutoSize = true, Checked = vpnRouteEnabled, Font = new Font("Segoe UI", 8.2f) };
            chkVpnRouteFlag.CheckedChanged += (s, e) => { vpnRouteEnabled = chkVpnRouteFlag.Checked; UpdatePrivacyAndVpnButtons(); RefreshTopology(); SaveSettings(); };
            chkAutoRollbackVpn = new ToggleSwitch { Text = "Видалити створений VPN при закритті", Location = new Point(316, 134), AutoSize = true, Checked = true, Font = new Font("Segoe UI", 8.2f) };
            chkAutoRollbackVpn.CheckedChanged += (s, e) => { autoRollbackVpn = chkAutoRollbackVpn.Checked; };

            prgVpnTor = new ProgressBar { Location = new Point(624, 139), Size = new Size(240, 14), Style = ProgressBarStyle.Continuous, Minimum = 0, Maximum = 100, Value = 0, Visible = false, Anchor = AnchorStyles.Top | AnchorStyles.Left | AnchorStyles.Right };

            lblVpnUri = new Label { Text = "URI (vless://, hysteria2://, hy2://, tuic://):", Location = new Point(20, 170), Size = new Size(844, 16), Font = new Font("Segoe UI", 8.0f), Tag = "muted", Visible = false };
            txtVpnUri = MakeInput("", 20, 188, 844);
            txtVpnUri.Anchor = AnchorStyles.Top | AnchorStyles.Left | AnchorStyles.Right;
            txtVpnUri.Font = new Font("Consolas", 8.6f);
            txtVpnUri.Visible = false;
            txtVpnUri.TextChanged += (s, e) => RefreshVpnScript();

            lblVpnServers = new Label { Text = "Живі перевірені VPN-сервери (VPNGate · SSTP/443 + L2TP · перевірка TCP):", Location = new Point(20, 170), Size = new Size(700, 16), Font = new Font("Segoe UI", 8.0f), Tag = "muted", Visible = false };
            cmbVpnServers = new ComboBox { Location = new Point(20, 188), Size = new Size(676, 26), DropDownStyle = ComboBoxStyle.DropDownList, Font = new Font("Consolas", 8.2f), Visible = false, Anchor = AnchorStyles.Top | AnchorStyles.Left | AnchorStyles.Right };
            cmbVpnServers.SelectedIndexChanged += (s, e) =>
            {
                int idx = cmbVpnServers.SelectedIndex;
                if (idx >= 0 && idx < vpnGateServers.Count)
                {
                    string[] srv = vpnGateServers[idx];
                    selectedVpnGateIp = srv[1];
                    selectedVpnGateCountry = srv[2];
                    if (txtVpnProfile != null) txtVpnProfile.Text = "ANM-" + srv[3] + "-" + srv[1].Replace(".", "-");
                    RefreshVpnScript();
                }
            };
            btnVpnFindServers = MakeMiniBtn("Перевірити живі", 704, 187, 160);
            btnVpnFindServers.Height = 27;
            btnVpnFindServers.Visible = false;
            btnVpnFindServers.Anchor = AnchorStyles.Top | AnchorStyles.Right;
            btnVpnFindServers.Click += async (s, e) => await LoadVpnGateServersAsync(true);

            btnVpnConnect = new Button { Location = new Point(20, 232), Size = new Size(178, 36), FlatStyle = FlatStyle.Flat, Font = new Font("Segoe UI", 8.4f, FontStyle.Bold), Cursor = Cursors.Hand };
            btnVpnConnect.FlatAppearance.BorderSize = 0;
            btnVpnConnect.Click += async (s, e) => await ToggleVpnOrTorAsync();

            btnVpnMaxSec = new Button { Location = new Point(206, 232), Size = new Size(166, 36), FlatStyle = FlatStyle.Flat, Font = new Font("Segoe UI", 8.2f, FontStyle.Bold), Cursor = Cursors.Hand };
            btnVpnMaxSec.FlatAppearance.BorderSize = 0;
            btnVpnMaxSec.Click += async (s, e) => await EnableMaxSecurityAsync();

            btnVpnNewIp = new Button { Location = new Point(380, 232), Size = new Size(104, 36), FlatStyle = FlatStyle.Flat, Font = new Font("Segoe UI", 8.2f, FontStyle.Bold), Cursor = Cursors.Hand, Enabled = false };
            btnVpnNewIp.FlatAppearance.BorderSize = 1;
            btnVpnNewIp.Click += async (s, e) => { if (vpnProtocol == "tor" && (torConnected || !torConnecting)) await ConnectTorAsync(); };

            btnVpnTest = new Button { Location = new Point(492, 232), Size = new Size(150, 36), FlatStyle = FlatStyle.Flat, Font = new Font("Segoe UI", 8.2f, FontStyle.Bold), Cursor = Cursors.Hand };
            btnVpnTest.FlatAppearance.BorderSize = 1;
            btnVpnTest.Click += async (s, e) => await RunVpnSecurityAuditAsync();

            btnVpnOpenWin = new Button { Location = new Point(650, 232), Size = new Size(214, 36), FlatStyle = FlatStyle.Flat, Font = new Font("Segoe UI", 8.1f, FontStyle.Bold), Cursor = Cursors.Hand, Anchor = AnchorStyles.Top | AnchorStyles.Right };
            btnVpnOpenWin.FlatAppearance.BorderSize = 1;
            btnVpnOpenWin.Click += (s, e) => { try { Process.Start("ms-settings:network-vpn"); } catch { } };

            cfgCard.Controls.AddRange(new Control[] { lblVpnLocTitle, cmbVpnLocation, lblProf, txtVpnProfile, lblProto, cmbVpnProto, lblSysProf, cmbVpnProfiles, btnVpnRefreshProfiles, chkVpnDnsGuard, chkVpnKillSwitch, chkVpnRouteFlag, chkAutoRollbackVpn, prgVpnTor, lblVpnUri, txtVpnUri, lblVpnServers, cmbVpnServers, btnVpnFindServers, btnVpnConnect, btnVpnMaxSec, btnVpnNewIp, btnVpnTest, btnVpnOpenWin });
            pnlVpnMainBody.Controls.Add(cfgCard);

            CardPanel scrCard = new CardPanel { Location = new Point(4, 418), Size = new Size(884, 224), Anchor = AnchorStyles.Top | AnchorStyles.Left | AnchorStyles.Right };
            lblVpnCfgTitle = new Label { Location = new Point(20, 12), Size = new Size(460, 20), Font = new Font("Segoe UI", 9.3f, FontStyle.Bold), Tag = "title" };
            btnVpnCopyCmd = MakeMiniBtn("Копіювати", 640, 10, 106);
            btnVpnCopyCmd.Anchor = AnchorStyles.Top | AnchorStyles.Right;
            btnVpnCopyCmd.Click += (s, e) => { if (txtVpnScript != null && !string.IsNullOrEmpty(txtVpnScript.Text)) Clipboard.SetText(txtVpnScript.Text); };
            btnVpnSaveCmd = MakeMiniBtn("Зберегти", 754, 10, 110);
            btnVpnSaveCmd.Anchor = AnchorStyles.Top | AnchorStyles.Right;
            btnVpnSaveCmd.Click += (s, e) =>
            {
                if (txtVpnScript == null) return;
                string ext = vpnProtocol == "tor" ? "torrc" : (IsSingBoxProto(vpnProtocol) ? "json" : (targetOS == "windows" ? "ps1" : "sh"));
                SaveFileDialog sfd = new SaveFileDialog { FileName = SanitizeVpnName(vpnProfileName) + "." + ext, Filter = "Config/Script (*." + ext + ")|*." + ext + "|All files (*.*)|*.*" };
                if (sfd.ShowDialog() == DialogResult.OK) File.WriteAllText(sfd.FileName, txtVpnScript.Text, Encoding.UTF8);
            };
            txtVpnScript = new TextBox { Location = new Point(20, 42), Size = new Size(844, 144), Multiline = true, ReadOnly = true, ScrollBars = ScrollBars.Both, WordWrap = false, Font = new Font("Consolas", 9.0f), BorderStyle = BorderStyle.FixedSingle, Anchor = AnchorStyles.Top | AnchorStyles.Left | AnchorStyles.Right };
            lblVpnHint = new Label { Location = new Point(20, 194), Size = new Size(844, 18), Font = new Font("Segoe UI", 7.9f), Tag = "muted", Anchor = AnchorStyles.Top | AnchorStyles.Left | AnchorStyles.Right };
            scrCard.Controls.AddRange(new Control[] { lblVpnCfgTitle, btnVpnCopyCmd, btnVpnSaveCmd, txtVpnScript, lblVpnHint });
            pnlVpnMainBody.Controls.Add(scrCard);

            pnlVpnMainBody.Resize += (s, e) =>
            {
                int w = Math.Max(720, pnlVpnMainBody.ClientSize.Width - 28);
                ipCard.Width = w;
                cfgCard.Width = w;
                scrCard.Width = w;
            };

            BuildVpnAppsTab();
            SwitchVpnTab(activeVpnTab);
        }

        private void SwitchVpnTab(string tab)
        {
            activeVpnTab = tab == "apps" ? "apps" : "connection";
            if (pnlVpnMainBody != null) pnlVpnMainBody.Visible = activeVpnTab == "connection";
            if (pnlVpnAppsBody != null) pnlVpnAppsBody.Visible = activeVpnTab == "apps";
            UpdateVpnTabStyles();
            if (activeVpnTab == "apps") { RefreshVpnAppsGrid(); UpdateVpnAppsStatusLabel(); }
        }

        private void UpdateVpnTabStyles()
        {
            if (btnVpnTabConn == null || btnVpnTabApps == null) return;
            bool isConn = activeVpnTab != "apps";
            btnVpnTabConn.BackColor = isConn ? cNavActive : cInput;
            btnVpnTabConn.ForeColor = isConn ? cAccent : cTextMuted;
            btnVpnTabConn.FlatAppearance.BorderColor = isConn ? cAccent : cCardBorder;
            btnVpnTabApps.BackColor = !isConn ? cNavActive : cInput;
            btnVpnTabApps.ForeColor = !isConn ? cAccent : cTextMuted;
            btnVpnTabApps.FlatAppearance.BorderColor = !isConn ? cAccent : cCardBorder;
        }

        private void BuildVpnAppsTab()
        {
            // Card 1: Header, tunnel status, HTTP/SOCKS5 ports, prominent + Add app (left-anchored so never clipped) & Local tunnel toggle
            CardPanel stCard = new CardPanel { Location = new Point(4, 4), Size = new Size(884, 114), Anchor = AnchorStyles.Top | AnchorStyles.Left | AnchorStyles.Right };
            lblVpnAppTitle = new Label { Text = "Ізольований запуск програм через VPN (Split Tunneling)", Location = new Point(18, 12), Size = new Size(844, 20), Font = new Font("Segoe UI", 9.6f, FontStyle.Bold), Tag = "title", Anchor = AnchorStyles.Top | AnchorStyles.Left | AnchorStyles.Right };
            lblVpnAppStatus = new Label { Location = new Point(18, 34), Size = new Size(844, 32), Font = new Font("Segoe UI", 8.1f), Tag = "muted", Anchor = AnchorStyles.Top | AnchorStyles.Left | AnchorStyles.Right };

            lblVpnAppHttpLbl = new Label { Text = "HTTP", Location = new Point(18, 77), Size = new Size(36, 18), Font = new Font("Consolas", 8.2f, FontStyle.Bold), Tag = "muted" };
            numVpnAppHttpPort = new NumericUpDown { Location = new Point(56, 74), Size = new Size(70, 24), Minimum = 1, Maximum = 65535, Value = Math.Max(1, Math.Min(65535, splitHttpPort)), Font = new Font("Consolas", 8.6f), BorderStyle = BorderStyle.FixedSingle };
            numVpnAppHttpPort.ValueChanged += (s, e) => { splitHttpPort = (int)numVpnAppHttpPort.Value; RefreshVpnAppsScript(); };

            lblVpnAppSocksLbl = new Label { Text = "SOCKS5", Location = new Point(136, 77), Size = new Size(52, 18), Font = new Font("Consolas", 8.2f, FontStyle.Bold), Tag = "muted" };
            numVpnAppSocksPort = new NumericUpDown { Location = new Point(190, 74), Size = new Size(70, 24), Minimum = 1, Maximum = 65535, Value = Math.Max(1, Math.Min(65535, splitSocksPort)), Font = new Font("Consolas", 8.6f), BorderStyle = BorderStyle.FixedSingle };
            numVpnAppSocksPort.ValueChanged += (s, e) => { splitSocksPort = (int)numVpnAppSocksPort.Value; RefreshVpnAppsScript(); };

            btnVpnAppOpenAdd = new Button { Text = "+ Додати програму", Location = new Point(280, 69), Size = new Size(162, 33), FlatStyle = FlatStyle.Flat, Font = new Font("Segoe UI", 8.5f, FontStyle.Bold), Cursor = Cursors.Hand };
            btnVpnAppOpenAdd.FlatAppearance.BorderSize = 0;
            btnVpnAppOpenAdd.BackColor = Color.FromArgb(26, 159, 255);
            btnVpnAppOpenAdd.ForeColor = Color.White;
            btnVpnAppOpenAdd.Click += (s, e) => ShowAddSplitAppDialog();

            btnVpnAppTunnelToggle = new Button { Location = new Point(450, 69), Size = new Size(224, 33), FlatStyle = FlatStyle.Flat, Font = new Font("Segoe UI", 8.2f, FontStyle.Bold), Cursor = Cursors.Hand };
            btnVpnAppTunnelToggle.FlatAppearance.BorderSize = 0;
            btnVpnAppTunnelToggle.Click += async (s, e) => await ToggleSplitTunnelOnlyAsync();

            stCard.Controls.AddRange(new Control[] { lblVpnAppTitle, lblVpnAppStatus, lblVpnAppHttpLbl, numVpnAppHttpPort, lblVpnAppSocksLbl, numVpnAppSocksPort, btnVpnAppOpenAdd, btnVpnAppTunnelToggle });
            pnlVpnAppsBody.Controls.Add(stCard);

            // Card 2: Configured apps list + Toggle switches in grid + Add / Launch / Save / Remove
            CardPanel listCard = new CardPanel { Location = new Point(4, 128), Size = new Size(884, 276), Anchor = AnchorStyles.Top | AnchorStyles.Left | AnchorStyles.Right };
            lblVpnAppListTitle = new Label { Text = "Список програм (0 / 0)", Location = new Point(18, 14), Size = new Size(520, 20), Font = new Font("Segoe UI", 8.9f, FontStyle.Bold), Tag = "title" };
            btnVpnAppToggleAll = MakeMiniBtn("Перемкнути усі", 718, 10, 148);
            btnVpnAppToggleAll.Height = 26;
            btnVpnAppToggleAll.Anchor = AnchorStyles.Top | AnchorStyles.Right;
            btnVpnAppToggleAll.Click += (s, e) =>
            {
                bool anyOff = false;
                foreach (string[] a in vpnSplitApps) { if (a.Length >= 6 && a[5] == "0") { anyOff = true; break; } }
                string target = anyOff ? "1" : "0";
                for (int i = 0; i < vpnSplitApps.Count; i++)
                {
                    if (vpnSplitApps[i].Length >= 6) vpnSplitApps[i][5] = target;
                    else if (vpnSplitApps[i].Length == 5)
                    {
                        string[] old = vpnSplitApps[i];
                        vpnSplitApps[i] = new string[] { old[0], old[1], old[2], old[3], old[4], target };
                    }
                }
                RefreshVpnAppsGrid();
                SaveSettings();
                UpdateVpnAppsStatusLabel();
            };

            gridVpnApps = new DataGridView
            {
                Location = new Point(18, 42),
                Size = new Size(848, 178),
                Anchor = AnchorStyles.Top | AnchorStyles.Left | AnchorStyles.Right,
                AllowUserToAddRows = false,
                AllowUserToDeleteRows = false,
                ReadOnly = false,
                RowHeadersVisible = false,
                SelectionMode = DataGridViewSelectionMode.FullRowSelect,
                MultiSelect = false,
                AutoSizeColumnsMode = DataGridViewAutoSizeColumnsMode.Fill,
                BorderStyle = BorderStyle.FixedSingle,
                EnableHeadersVisualStyles = false
            };
            gridVpnApps.RowTemplate.Height = 28;
            gridVpnApps.Columns.Add(new DataGridViewCheckBoxColumn { Name = "Enabled", HeaderText = "VPN", FillWeight = 8, ReadOnly = false });
            gridVpnApps.Columns.Add(new DataGridViewTextBoxColumn { Name = "Name", HeaderText = "Назва", FillWeight = 18, ReadOnly = true });
            gridVpnApps.Columns.Add(new DataGridViewTextBoxColumn { Name = "Exe", HeaderText = "Шлях до .exe", FillWeight = 40, ReadOnly = true });
            gridVpnApps.Columns.Add(new DataGridViewTextBoxColumn { Name = "Mode", HeaderText = "Режим", FillWeight = 9, ReadOnly = true });
            gridVpnApps.Columns.Add(new DataGridViewTextBoxColumn { Name = "Args", HeaderText = "Аргументи", FillWeight = 14, ReadOnly = true });
            gridVpnApps.Columns.Add(new DataGridViewTextBoxColumn { Name = "Iso", HeaderText = "Профіль", FillWeight = 11, ReadOnly = true });

            // Owner-draw modern toggle switch pill inside column 0 instead of legacy checkbox
            gridVpnApps.CellPainting += (s, e) =>
            {
                if (e.RowIndex < 0 || e.ColumnIndex != 0) return;
                e.PaintBackground(e.ClipBounds, true);
                bool on = false;
                try { on = Convert.ToBoolean(e.FormattedValue); } catch { }
                int tw = 32;
                int th = 16;
                int tx = e.CellBounds.X + (e.CellBounds.Width - tw) / 2;
                int ty = e.CellBounds.Y + (e.CellBounds.Height - th) / 2;
                e.Graphics.SmoothingMode = SmoothingMode.AntiAlias;
                Color trk = on ? Color.FromArgb(26, 159, 255) : (darkMode ? Color.FromArgb(52, 76, 98) : Color.FromArgb(182, 198, 212));
                using (GraphicsPath gp = new GraphicsPath())
                {
                    gp.AddArc(tx, ty, th, th, 90, 180);
                    gp.AddArc(tx + tw - th, ty, th, th, 270, 180);
                    gp.CloseFigure();
                    using (SolidBrush br = new SolidBrush(trk)) e.Graphics.FillPath(br, gp);
                }
                int ks = th - 4;
                int kx = on ? (tx + tw - ks - 2) : (tx + 2);
                using (SolidBrush kb = new SolidBrush(Color.White)) e.Graphics.FillEllipse(kb, kx, ty + 2, ks, ks);
                e.Handled = true;
            };
            gridVpnApps.CellContentClick += (s, e) =>
            {
                if (e.RowIndex >= 0 && e.ColumnIndex == 0) gridVpnApps.CommitEdit(DataGridViewDataErrorContexts.Commit);
            };
            gridVpnApps.CurrentCellDirtyStateChanged += (s, e) =>
            {
                if (gridVpnApps.IsCurrentCellDirty && gridVpnApps.CurrentCell != null && gridVpnApps.CurrentCell.ColumnIndex == 0)
                    gridVpnApps.CommitEdit(DataGridViewDataErrorContexts.Commit);
            };
            gridVpnApps.CellValueChanged += (s, e) =>
            {
                if (vpnAppsGridLoading || e.RowIndex < 0 || e.ColumnIndex != 0) return;
                if (e.RowIndex >= vpnSplitApps.Count) return;
                bool isOn = Convert.ToBoolean(gridVpnApps.Rows[e.RowIndex].Cells[0].Value);
                string[] old = vpnSplitApps[e.RowIndex];
                if (old.Length >= 6) old[5] = isOn ? "1" : "0";
                else if (old.Length == 5) vpnSplitApps[e.RowIndex] = new string[] { old[0], old[1], old[2], old[3], old[4], isOn ? "1" : "0" };
                UpdateVpnAppsListTitle();
                RefreshVpnAppsScript();
                gridVpnApps.InvalidateCell(0, e.RowIndex);
            };
            gridVpnApps.SelectionChanged += (s, e) => { if (!vpnAppsGridLoading) RefreshVpnAppsScript(); };
            gridVpnApps.CellDoubleClick += async (s, e) =>
            {
                if (e.RowIndex < 0 || e.ColumnIndex == 0 || e.RowIndex >= vpnSplitApps.Count) return;
                await LaunchSingleSplitAppAsync(e.RowIndex);
            };

            btnVpnAppLaunch = new Button { Text = "Запустити програми через VPN", Location = new Point(18, 228), Size = new Size(256, 34), FlatStyle = FlatStyle.Flat, Font = new Font("Segoe UI", 8.5f, FontStyle.Bold), Cursor = Cursors.Hand };
            btnVpnAppLaunch.FlatAppearance.BorderSize = 0;
            btnVpnAppLaunch.BackColor = Color.FromArgb(5, 150, 105);
            btnVpnAppLaunch.ForeColor = Color.White;
            btnVpnAppLaunch.Click += async (s, e) => await LaunchSelectedAppsViaVpnAsync();

            btnVpnAppAddInline = new Button { Text = "+ Додати програму", Location = new Point(282, 228), Size = new Size(160, 34), FlatStyle = FlatStyle.Flat, Font = new Font("Segoe UI", 8.4f, FontStyle.Bold), Cursor = Cursors.Hand };
            btnVpnAppAddInline.FlatAppearance.BorderSize = 0;
            btnVpnAppAddInline.BackColor = Color.FromArgb(26, 159, 255);
            btnVpnAppAddInline.ForeColor = Color.White;
            btnVpnAppAddInline.Click += (s, e) => ShowAddSplitAppDialog();

            btnVpnAppSaveCfg = MakeMiniBtn("Зберегти налаштування", 450, 228, 180);
            btnVpnAppSaveCfg.Height = 34;
            btnVpnAppSaveCfg.Click += (s, e) =>
            {
                SaveSettings();
                string msg = isEn
                    ? "Settings saved (" + vpnSplitApps.Count + " apps, HTTP :" + splitHttpPort + ", SOCKS5 :" + splitSocksPort + ")."
                    : "Налаштування збережено (програм: " + vpnSplitApps.Count + ", HTTP :" + splitHttpPort + ", SOCKS5 :" + splitSocksPort + ").";
                if (lblVpnState != null) lblVpnState.Text = msg;
                MessageBox.Show(msg, AppName, MessageBoxButtons.OK, MessageBoxIcon.Information);
            };

            btnVpnAppRemove = MakeMiniBtn("Видалити", 756, 228, 110);
            btnVpnAppRemove.Height = 34;
            btnVpnAppRemove.Anchor = AnchorStyles.Top | AnchorStyles.Right;
            btnVpnAppRemove.Click += (s, e) =>
            {
                if (gridVpnApps.SelectedRows.Count == 0) return;
                int idx = gridVpnApps.SelectedRows[0].Index;
                if (idx >= 0 && idx < vpnSplitApps.Count) { vpnSplitApps.RemoveAt(idx); RefreshVpnAppsGrid(); SaveSettings(); }
            };

            listCard.Controls.AddRange(new Control[] { lblVpnAppListTitle, btnVpnAppToggleAll, gridVpnApps, btnVpnAppLaunch, btnVpnAppAddInline, btnVpnAppSaveCfg, btnVpnAppRemove });
            pnlVpnAppsBody.Controls.Add(listCard);

            // Card 3: Generated launcher script / sing-box process_name preview (1-to-1 web parity)
            CardPanel scrAppCard = new CardPanel { Location = new Point(4, 416), Size = new Size(884, 232), Anchor = AnchorStyles.Top | AnchorStyles.Left | AnchorStyles.Right };
            btnVpnAppFmtBundle = new Button { Text = "Скрипт для усіх обраних", Location = new Point(18, 12), Size = new Size(188, 28), FlatStyle = FlatStyle.Flat, Font = new Font("Segoe UI", 8.1f, FontStyle.Bold), Cursor = Cursors.Hand };
            btnVpnAppFmtBundle.FlatAppearance.BorderSize = 1;
            btnVpnAppFmtBundle.Click += (s, e) => { vpnAppsScriptFmt = "bundle"; UpdateVpnAppsScriptTabStyles(); RefreshVpnAppsScript(); };

            btnVpnAppFmtSingle = new Button { Text = "Обрана програма", Location = new Point(212, 12), Size = new Size(146, 28), FlatStyle = FlatStyle.Flat, Font = new Font("Segoe UI", 8.1f, FontStyle.Bold), Cursor = Cursors.Hand };
            btnVpnAppFmtSingle.FlatAppearance.BorderSize = 1;
            btnVpnAppFmtSingle.Click += (s, e) => { vpnAppsScriptFmt = "single"; UpdateVpnAppsScriptTabStyles(); RefreshVpnAppsScript(); };

            btnVpnAppFmtSingBox = new Button { Text = "sing-box process_name", Location = new Point(364, 12), Size = new Size(166, 28), FlatStyle = FlatStyle.Flat, Font = new Font("Segoe UI", 8.1f, FontStyle.Bold), Cursor = Cursors.Hand };
            btnVpnAppFmtSingBox.FlatAppearance.BorderSize = 1;
            btnVpnAppFmtSingBox.Click += (s, e) => { vpnAppsScriptFmt = "singbox"; UpdateVpnAppsScriptTabStyles(); RefreshVpnAppsScript(); };

            btnVpnAppCopyScr = MakeMiniBtn("Копія", 652, 12, 96);
            btnVpnAppCopyScr.Height = 28;
            btnVpnAppCopyScr.Anchor = AnchorStyles.Top | AnchorStyles.Right;
            btnVpnAppCopyScr.Click += (s, e) => { if (txtVpnAppScript != null && !string.IsNullOrEmpty(txtVpnAppScript.Text)) Clipboard.SetText(txtVpnAppScript.Text); };

            btnVpnAppSaveScr = new Button { Text = "Завантажити", Location = new Point(754, 12), Size = new Size(112, 28), FlatStyle = FlatStyle.Flat, BackColor = Color.FromArgb(26, 159, 255), ForeColor = Color.White, Font = new Font("Segoe UI", 8.1f, FontStyle.Bold), Cursor = Cursors.Hand, Anchor = AnchorStyles.Top | AnchorStyles.Right };
            btnVpnAppSaveScr.FlatAppearance.BorderSize = 0;
            btnVpnAppSaveScr.Click += (s, e) => SaveVpnAppsScriptFile();

            txtVpnAppScript = new TextBox { Location = new Point(18, 48), Size = new Size(848, 134), Multiline = true, ReadOnly = true, ScrollBars = ScrollBars.Both, WordWrap = false, Font = new Font("Consolas", 8.8f), BorderStyle = BorderStyle.FixedSingle, Anchor = AnchorStyles.Top | AnchorStyles.Left | AnchorStyles.Right };
            lblVpnAppHint = new Label { Location = new Point(18, 188), Size = new Size(848, 34), Font = new Font("Segoe UI", 7.9f), Tag = "muted", Anchor = AnchorStyles.Top | AnchorStyles.Left | AnchorStyles.Right };

            scrAppCard.Controls.AddRange(new Control[] { btnVpnAppFmtBundle, btnVpnAppFmtSingle, btnVpnAppFmtSingBox, btnVpnAppCopyScr, btnVpnAppSaveScr, txtVpnAppScript, lblVpnAppHint });
            pnlVpnAppsBody.Controls.Add(scrAppCard);

            pnlVpnAppsBody.Resize += (s, e) =>
            {
                int w = Math.Max(720, pnlVpnAppsBody.ClientSize.Width - 28);
                stCard.Width = w;
                listCard.Width = w;
                scrAppCard.Width = w;
            };

            UpdateVpnAppsScriptTabStyles();
            RefreshVpnAppsGrid();
            UpdateVpnAppsStatusLabel();
        }

        private void UpdateVpnAppsScriptTabStyles()
        {
            Button[] tabs = new Button[] { btnVpnAppFmtBundle, btnVpnAppFmtSingle, btnVpnAppFmtSingBox };
            string[] ids = new string[] { "bundle", "single", "singbox" };
            for (int i = 0; i < tabs.Length; i++)
            {
                if (tabs[i] == null) continue;
                bool active = vpnAppsScriptFmt == ids[i];
                tabs[i].BackColor = active ? cNavActive : cInput;
                tabs[i].ForeColor = active ? cAccent : cTextMuted;
                tabs[i].FlatAppearance.BorderColor = active ? cAccent : cCardBorder;
            }
        }

        private static string SanitizeSplitPath(string p)
        {
            return Regex.Replace((p ?? "").Trim(), "[\"\\x60$\\r\\n\\0;|&<>]", "");
        }

        private static string SanitizeSplitArgs(string a)
        {
            return Regex.Replace((a ?? "").Trim(), "[\"\\x60$\\r\\n\\0;|&<>]", "");
        }

        private string BuildSplitAppPsBlock(string[] app, int httpP, int socksP)
        {
            string safeName = (app[0] ?? "App").Replace("\r", " ").Replace("\n", " ").Trim();
            string safeExe = SanitizeSplitPath(app[1]);
            string safeArgs = SanitizeSplitArgs(app.Length > 2 ? app[2] : "");
            bool useSocks = app.Length <= 3 || app[3] != "http";
            bool iso = app.Length > 4 && app[4] == "1";
            int usePort = useSocks ? socksP : httpP;
            string proxyUrl = (useSocks ? "socks5" : "http") + "://127.0.0.1:" + usePort;
            string httpUrl = "http://127.0.0.1:" + httpP;
            string slug = Regex.Replace(safeName.ToLowerInvariant(), "[^a-z0-9]+", "_").Trim('_');
            if (string.IsNullOrEmpty(slug)) slug = "app";
            string lower = safeExe.ToLowerInvariant();

            StringBuilder sb = new StringBuilder();
            sb.AppendLine("# " + safeName);
            sb.AppendLine("$env:HTTP_PROXY = '" + httpUrl + "'");
            sb.AppendLine("$env:HTTPS_PROXY = '" + httpUrl + "'");
            sb.AppendLine("$env:ALL_PROXY = '" + proxyUrl + "'");
            sb.AppendLine("$env:NO_PROXY = 'localhost,127.0.0.1,::1'");

            List<string> winArgs = new List<string>();
            if (lower.Contains("firefox"))
            {
                sb.AppendLine("$ffDir = \"$env:LOCALAPPDATA\\AdvancedNetworkMaster\\ff_" + slug + "\"");
                sb.AppendLine("New-Item -ItemType Directory -Force -Path $ffDir | Out-Null");
                sb.AppendLine("@'");
                sb.AppendLine("user_pref(\"network.proxy.type\", 1);");
                if (useSocks)
                {
                    sb.AppendLine("user_pref(\"network.proxy.socks\", \"127.0.0.1\");");
                    sb.AppendLine("user_pref(\"network.proxy.socks_port\", " + socksP + ");");
                    sb.AppendLine("user_pref(\"network.proxy.socks_version\", 5);");
                    sb.AppendLine("user_pref(\"network.proxy.socks_remote_dns\", true);");
                }
                else
                {
                    sb.AppendLine("user_pref(\"network.proxy.http\", \"127.0.0.1\");");
                    sb.AppendLine("user_pref(\"network.proxy.http_port\", " + httpP + ");");
                    sb.AppendLine("user_pref(\"network.proxy.ssl\", \"127.0.0.1\");");
                    sb.AppendLine("user_pref(\"network.proxy.ssl_port\", " + httpP + ");");
                }
                sb.AppendLine("user_pref(\"media.peerconnection.enabled\", false);");
                sb.AppendLine("'@ | Set-Content -Path \"$ffDir\\prefs.js\" -Encoding UTF8");
                winArgs.Add("-no-remote");
                winArgs.Add("-profile \"$ffDir\"");
                if (!string.IsNullOrEmpty(safeArgs)) winArgs.Add(safeArgs);
            }
            else
            {
                if (lower.Contains("chrome.exe") || lower.Contains("msedge.exe") || lower.Contains("brave.exe") || lower.Contains("opera.exe") || lower.Contains("vivaldi.exe"))
                {
                    winArgs.Add("--proxy-server=\"" + proxyUrl + "\"");
                    winArgs.Add("--host-resolver-rules=\"MAP * ~NOTFOUND , EXCLUDE 127.0.0.1\"");
                    if (iso) winArgs.Add("--user-data-dir=\"$env:LOCALAPPDATA\\AdvancedNetworkMaster\\profiles\\" + slug + "\"");
                }
                else if (lower.Contains("discord") || lower.Contains("code.exe") || lower.Contains("slack") || lower.Contains("spotify"))
                {
                    winArgs.Add("--proxy-server=\"" + proxyUrl + "\"");
                }
                if (!string.IsNullOrEmpty(safeArgs)) winArgs.Add(safeArgs);
            }

            string argsPart = "";
            if (winArgs.Count > 0)
            {
                List<string> quoted = new List<string>();
                foreach (string wa in winArgs) quoted.Add("'" + wa.Replace("'", "''") + "'");
                argsPart = " -ArgumentList @(" + string.Join(", ", quoted.ToArray()) + ")";
            }
            sb.AppendLine("$exe = [Environment]::ExpandEnvironmentVariables('" + safeExe.Replace("'", "''") + "')");
            sb.AppendLine("if ((Test-Path $exe) -or (Get-Command $exe -ErrorAction SilentlyContinue)) {");
            sb.AppendLine("  Start-Process -FilePath $exe" + argsPart);
            sb.AppendLine("} else {");
            sb.AppendLine("  Write-Warning \"Not found: $exe\"");
            sb.Append("}");
            return sb.ToString();
        }

        private void RefreshVpnAppsScript()
        {
            if (txtVpnAppScript == null) return;
            int httpP = (torConnected || singBoxConnected) ? activeHttpPort : splitHttpPort;
            int socksP = (torConnected || singBoxConnected) ? activeSocksPort : splitSocksPort;
            List<string[]> enabled = new List<string[]>();
            foreach (string[] a in vpnSplitApps)
            {
                if (a != null && a.Length >= 5 && (a.Length < 6 || a[5] != "0")) enabled.Add(a);
            }

            if (vpnAppsScriptFmt == "singbox")
            {
                List<string[]> src = enabled.Count > 0 ? enabled : vpnSplitApps;
                List<string> names = new List<string>();
                foreach (string[] a in src)
                {
                    string fn = Path.GetFileName(SanitizeSplitPath(a[1]));
                    if (!string.IsNullOrEmpty(fn) && !names.Contains(fn)) names.Add(fn);
                }
                if (names.Count == 0) names.Add("chrome.exe");
                List<string> esc = new List<string>();
                foreach (string n in names) esc.Add("\"" + JsonEsc(n) + "\"");
                txtVpnAppScript.Text =
                    "{\r\n" +
                    "  \"route\": {\r\n" +
                    "    \"final\": \"direct\",\r\n" +
                    "    \"rules\": [\r\n" +
                    "      { \"action\": \"sniff\" },\r\n" +
                    "      { \"ip_is_private\": true, \"outbound\": \"direct\" },\r\n" +
                    "      { \"process_name\": [" + string.Join(", ", esc.ToArray()) + "], \"outbound\": \"proxy\" }\r\n" +
                    "    ]\r\n" +
                    "  }\r\n" +
                    "}";
                return;
            }

            if (vpnAppsScriptFmt == "single")
            {
                string[] sel = null;
                if (gridVpnApps != null && gridVpnApps.SelectedRows.Count > 0)
                {
                    int idx = gridVpnApps.SelectedRows[0].Index;
                    if (idx >= 0 && idx < vpnSplitApps.Count) sel = vpnSplitApps[idx];
                }
                if (sel == null && vpnSplitApps.Count > 0) sel = vpnSplitApps[0];
                if (sel == null)
                {
                    txtVpnAppScript.Text = isEn
                        ? "# Click \"+ Add app\" to generate an isolated per-app VPN launch script."
                        : "# Додайте програму кнопкою «+ Додати програму», щоб згенерувати скрипт запуску через VPN.";
                    return;
                }
                txtVpnAppScript.Text =
                    "# Per-app VPN launcher for " + sel[0].Replace("\r", "").Replace("\n", "") + "\r\n" +
                    "# Global Windows system proxy and all other apps stay UNCHANGED.\r\n" +
                    BuildSplitAppPsBlock(sel, httpP, socksP).Replace("\n", "\r\n");
                return;
            }

            if (enabled.Count == 0)
            {
                txtVpnAppScript.Text = isEn
                    ? "# Check at least one app in the list to build a combined VPN launch script."
                    : "# Позначте принаймні одну програму у списку, щоб сформувати скрипт запуску через VPN.";
                return;
            }

            StringBuilder all = new StringBuilder();
            all.AppendLine("# Advanced Network Master — Per-app VPN bundle (" + enabled.Count + ")");
            all.AppendLine("# System proxy and all other Windows apps stay UNCHANGED.");
            all.AppendLine("$ErrorActionPreference = 'Continue'");
            all.AppendLine();
            for (int i = 0; i < enabled.Count; i++)
            {
                all.AppendLine(BuildSplitAppPsBlock(enabled[i], httpP, socksP));
                if (i + 1 < enabled.Count) all.AppendLine();
            }
            txtVpnAppScript.Text = all.ToString().Replace("\r\n", "\n").Replace("\n", "\r\n");
        }

        private void SaveVpnAppsScriptFile()
        {
            if (txtVpnAppScript == null) return;
            string fname = vpnAppsScriptFmt == "singbox" ? "singbox_split_apps.json" : (vpnAppsScriptFmt == "single" ? "vpn_app.ps1" : "vpn_apps_bundle.ps1");
            string filter = vpnAppsScriptFmt == "singbox" ? "JSON (*.json)|*.json|All files (*.*)|*.*" : "PowerShell (*.ps1)|*.ps1|All files (*.*)|*.*";
            SaveFileDialog sfd = new SaveFileDialog { FileName = fname, Filter = filter };
            if (sfd.ShowDialog() == DialogResult.OK)
                File.WriteAllText(sfd.FileName, txtVpnAppScript.Text, new UTF8Encoding(false));
        }

        private void AddSplitAppEntry(string name, string exe, string args, string mode, string iso, string enabled)
        {
            if (string.IsNullOrWhiteSpace(name) || string.IsNullOrWhiteSpace(exe)) return;
            foreach (string[] ex in vpnSplitApps)
            {
                if (ex != null && ex.Length >= 2 && string.Equals(ex[1], exe, StringComparison.OrdinalIgnoreCase))
                    return;
            }
            vpnSplitApps.Add(new string[] { name.Trim(), exe.Trim(), (args ?? "").Trim(), mode == "http" ? "http" : "socks5", iso == "1" ? "1" : "0", enabled == "0" ? "0" : "1" });
        }

        private void TryAddScannedApp(List<string[]> results, HashSet<string> seen, string name, string rawPath, string args, string mode, string iso)
        {
            if (string.IsNullOrWhiteSpace(name) || string.IsNullOrWhiteSpace(rawPath)) return;
            string cleaned = rawPath.Trim();
            int commaIdx = cleaned.IndexOf(',');
            if (commaIdx > 0 && cleaned.Length > commaIdx && cleaned.IndexOf(".exe", StringComparison.OrdinalIgnoreCase) > 0 && cleaned.IndexOf(".exe", StringComparison.OrdinalIgnoreCase) < commaIdx)
                cleaned = cleaned.Substring(0, commaIdx);
            cleaned = cleaned.Trim().Trim('"');
            if (!cleaned.EndsWith(".exe", StringComparison.OrdinalIgnoreCase)) return;
            try { cleaned = Environment.ExpandEnvironmentVariables(cleaned); } catch { }
            if (!File.Exists(cleaned)) return;
            string lower = cleaned.ToLowerInvariant();
            if (seen.Contains(lower)) return;
            string fName = Path.GetFileName(lower);
            if (args != "--processStart Discord.exe" && (fName.Contains("unins") || fName.StartsWith("setup") || fName.Contains("installer") || fName.Contains("vcredist") || fName.Contains("msiexec")))
                return;
            seen.Add(lower);
            string autoIso = iso;
            if (fName == "chrome.exe" || fName == "msedge.exe" || fName == "brave.exe" || fName == "opera.exe" || fName == "vivaldi.exe" || fName == "firefox.exe")
                autoIso = "1";
            results.Add(new string[] { name.Trim(), cleaned, args ?? "", mode ?? "socks5", autoIso });
        }

        private List<string[]> ScanInstalledWindowsApps()
        {
            List<string[]> results = new List<string[]>();
            HashSet<string> seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);

            string pf = Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles);
            string pf86 = Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86);
            string lad = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
            string ad = Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData);

            string[][] known = new string[][] {
                new string[] { "Google Chrome", Path.Combine(pf, "Google", "Chrome", "Application", "chrome.exe"), "", "socks5", "1" },
                new string[] { "Google Chrome", Path.Combine(pf86, "Google", "Chrome", "Application", "chrome.exe"), "", "socks5", "1" },
                new string[] { "Microsoft Edge", Path.Combine(pf86, "Microsoft", "Edge", "Application", "msedge.exe"), "", "socks5", "1" },
                new string[] { "Microsoft Edge", Path.Combine(pf, "Microsoft", "Edge", "Application", "msedge.exe"), "", "socks5", "1" },
                new string[] { "Mozilla Firefox", Path.Combine(pf, "Mozilla Firefox", "firefox.exe"), "", "socks5", "1" },
                new string[] { "Brave", Path.Combine(pf, "BraveSoftware", "Brave-Browser", "Application", "brave.exe"), "", "socks5", "1" },
                new string[] { "Opera", Path.Combine(lad, "Programs", "Opera", "opera.exe"), "", "socks5", "1" },
                new string[] { "Vivaldi", Path.Combine(lad, "Vivaldi", "Application", "vivaldi.exe"), "", "socks5", "1" },
                new string[] { "Telegram Desktop", Path.Combine(ad, "Telegram Desktop", "Telegram.exe"), "", "socks5", "0" },
                new string[] { "Discord", Path.Combine(lad, "Discord", "Update.exe"), "--processStart Discord.exe", "socks5", "0" },
                new string[] { "Slack", Path.Combine(lad, "slack", "slack.exe"), "", "socks5", "0" },
                new string[] { "Spotify", Path.Combine(ad, "Spotify", "Spotify.exe"), "", "socks5", "0" },
                new string[] { "VS Code", Path.Combine(lad, "Programs", "Microsoft VS Code", "Code.exe"), "", "http", "0" },
                new string[] { "qBittorrent", Path.Combine(pf, "qBittorrent", "qbittorrent.exe"), "", "socks5", "0" },
                new string[] { "Steam", Path.Combine(pf86, "Steam", "steam.exe"), "", "socks5", "0" }
            };
            foreach (string[] k in known) TryAddScannedApp(results, seen, k[0], k[1], k[2], k[3], k[4]);

            // Scan Windows Registry App Paths
            RegistryKey[] appPathRoots = new RegistryKey[] { Registry.LocalMachine, Registry.CurrentUser };
            foreach (RegistryKey root in appPathRoots)
            {
                try
                {
                    using (RegistryKey baseKey = root.OpenSubKey(@"SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths"))
                    {
                        if (baseKey == null) continue;
                        foreach (string subName in baseKey.GetSubKeyNames())
                        {
                            try
                            {
                                using (RegistryKey sub = baseKey.OpenSubKey(subName))
                                {
                                    if (sub == null) continue;
                                    string exe = sub.GetValue(null) as string;
                                    if (string.IsNullOrEmpty(exe)) continue;
                                    string nice = Path.GetFileNameWithoutExtension(subName);
                                    TryAddScannedApp(results, seen, nice, exe, "", "socks5", "0");
                                }
                            }
                            catch { }
                        }
                    }
                }
                catch { }
            }

            // Scan Windows Uninstall entries for DisplayIcon executables
            string[] uninstPaths = new string[] {
                @"SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall",
                @"SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall"
            };
            foreach (RegistryKey root in appPathRoots)
            {
                foreach (string up in uninstPaths)
                {
                    try
                    {
                        using (RegistryKey baseKey = root.OpenSubKey(up))
                        {
                            if (baseKey == null) continue;
                            foreach (string subName in baseKey.GetSubKeyNames())
                            {
                                try
                                {
                                    using (RegistryKey sub = baseKey.OpenSubKey(subName))
                                    {
                                        if (sub == null) continue;
                                        string dName = sub.GetValue("DisplayName") as string;
                                        string dIcon = sub.GetValue("DisplayIcon") as string;
                                        if (string.IsNullOrWhiteSpace(dName) || string.IsNullOrWhiteSpace(dIcon)) continue;
                                        if (dName.IndexOf("Update", StringComparison.OrdinalIgnoreCase) >= 0 || dName.IndexOf("Redistributable", StringComparison.OrdinalIgnoreCase) >= 0) continue;
                                        TryAddScannedApp(results, seen, dName, dIcon, "", "socks5", "0");
                                    }
                                }
                                catch { }
                            }
                        }
                    }
                    catch { }
                }
            }

            results.Sort((a, b) => string.Compare(a[0], b[0], StringComparison.OrdinalIgnoreCase));
            return results;
        }

        private void ShowAddSplitAppDialog()
        {
            Form dlg = new Form
            {
                Text = isEn ? "Add app to launch via VPN" : "Додати програму для запуску через VPN",
                Size = new Size(680, 520),
                MinimumSize = new Size(600, 440),
                StartPosition = FormStartPosition.CenterParent,
                FormBorderStyle = FormBorderStyle.Sizable,
                BackColor = cCanvas,
                ForeColor = cText,
                Font = new Font("Segoe UI", 8.6f)
            };

            string modalTab = "installed";
            Button tabInst = new Button { Text = isEn ? "Installed apps" : "Встановлені програми", Location = new Point(16, 14), Size = new Size(190, 32), FlatStyle = FlatStyle.Flat, Font = new Font("Segoe UI", 8.6f, FontStyle.Bold), Cursor = Cursors.Hand };
            Button tabMan = new Button { Text = isEn ? "Add manually" : "Додати вручну", Location = new Point(214, 14), Size = new Size(170, 32), FlatStyle = FlatStyle.Flat, Font = new Font("Segoe UI", 8.6f, FontStyle.Bold), Cursor = Cursors.Hand };
            tabInst.FlatAppearance.BorderSize = 1;
            tabMan.FlatAppearance.BorderSize = 1;

            Panel pInst = new Panel { Location = new Point(16, 56), Size = new Size(dlg.ClientSize.Width - 32, dlg.ClientSize.Height - 72), Anchor = AnchorStyles.Top | AnchorStyles.Bottom | AnchorStyles.Left | AnchorStyles.Right };
            Panel pMan = new Panel { Location = new Point(16, 56), Size = new Size(dlg.ClientSize.Width - 32, dlg.ClientSize.Height - 72), Anchor = AnchorStyles.Top | AnchorStyles.Bottom | AnchorStyles.Left | AnchorStyles.Right, Visible = false };

            // Installed tab UI
            TextBox txtSearch = new TextBox { Location = new Point(0, 4), Size = new Size(pInst.Width - 140, 26), BackColor = cInput, ForeColor = cText, BorderStyle = BorderStyle.FixedSingle, Anchor = AnchorStyles.Top | AnchorStyles.Left | AnchorStyles.Right };
            Button btnRescan = new Button { Text = isEn ? "Rescan" : "Оновити список", Location = new Point(pInst.Width - 130, 3), Size = new Size(130, 28), FlatStyle = FlatStyle.Flat, BackColor = cInput, ForeColor = cText, Cursor = Cursors.Hand, Anchor = AnchorStyles.Top | AnchorStyles.Right };
            btnRescan.FlatAppearance.BorderColor = cCardBorder;

            DataGridView gridFound = new DataGridView
            {
                Location = new Point(0, 38),
                Size = new Size(pInst.Width, pInst.Height - 90),
                Anchor = AnchorStyles.Top | AnchorStyles.Bottom | AnchorStyles.Left | AnchorStyles.Right,
                AllowUserToAddRows = false,
                AllowUserToDeleteRows = false,
                RowHeadersVisible = false,
                SelectionMode = DataGridViewSelectionMode.FullRowSelect,
                MultiSelect = false,
                AutoSizeColumnsMode = DataGridViewAutoSizeColumnsMode.Fill,
                BorderStyle = BorderStyle.FixedSingle,
                EnableHeadersVisualStyles = false,
                BackgroundColor = cInput,
                GridColor = cCardBorder
            };
            gridFound.DefaultCellStyle.BackColor = cInput;
            gridFound.DefaultCellStyle.ForeColor = cText;
            gridFound.DefaultCellStyle.SelectionBackColor = cNavActive;
            gridFound.DefaultCellStyle.SelectionForeColor = cText;
            gridFound.ColumnHeadersDefaultCellStyle.BackColor = cCard;
            gridFound.ColumnHeadersDefaultCellStyle.ForeColor = cTextMuted;
            gridFound.RowTemplate.Height = 28;
            gridFound.Columns.Add(new DataGridViewCheckBoxColumn { Name = "Sel", HeaderText = "VPN", FillWeight = 9, ReadOnly = false });
            gridFound.Columns.Add(new DataGridViewTextBoxColumn { Name = "Name", HeaderText = isEn ? "App name" : "Назва програми", FillWeight = 32, ReadOnly = true });
            gridFound.Columns.Add(new DataGridViewTextBoxColumn { Name = "Exe", HeaderText = isEn ? "Executable path" : "Шлях до .exe", FillWeight = 59, ReadOnly = true });
            gridFound.CellPainting += (s, e) =>
            {
                if (e.RowIndex < 0 || e.ColumnIndex != 0) return;
                e.PaintBackground(e.ClipBounds, true);
                bool on = false;
                try { on = Convert.ToBoolean(e.FormattedValue); } catch { }
                int tw = 32, th = 16;
                int tx = e.CellBounds.X + (e.CellBounds.Width - tw) / 2;
                int ty = e.CellBounds.Y + (e.CellBounds.Height - th) / 2;
                e.Graphics.SmoothingMode = SmoothingMode.AntiAlias;
                Color trk = on ? Color.FromArgb(26, 159, 255) : (darkMode ? Color.FromArgb(52, 76, 98) : Color.FromArgb(182, 198, 212));
                using (GraphicsPath gp = new GraphicsPath())
                {
                    gp.AddArc(tx, ty, th, th, 90, 180);
                    gp.AddArc(tx + tw - th, ty, th, th, 270, 180);
                    gp.CloseFigure();
                    using (SolidBrush br = new SolidBrush(trk)) e.Graphics.FillPath(br, gp);
                }
                int ks = th - 4;
                int kx = on ? (tx + tw - ks - 2) : (tx + 2);
                using (SolidBrush kb = new SolidBrush(Color.White)) e.Graphics.FillEllipse(kb, kx, ty + 2, ks, ks);
                e.Handled = true;
            };
            gridFound.CellContentClick += (s, e) =>
            {
                if (e.RowIndex >= 0 && e.ColumnIndex == 0) gridFound.CommitEdit(DataGridViewDataErrorContexts.Commit);
            };
            gridFound.CurrentCellDirtyStateChanged += (s, e) =>
            {
                if (gridFound.IsCurrentCellDirty && gridFound.CurrentCell != null && gridFound.CurrentCell.ColumnIndex == 0)
                    gridFound.CommitEdit(DataGridViewDataErrorContexts.Commit);
            };

            Label lblCount = new Label { Location = new Point(0, pInst.Height - 36), Size = new Size(340, 24), ForeColor = cTextMuted, Anchor = AnchorStyles.Bottom | AnchorStyles.Left };
            Button btnAddSel = new Button { Text = isEn ? "Add selected" : "Додати обрані", Location = new Point(pInst.Width - 160, pInst.Height - 40), Size = new Size(160, 34), FlatStyle = FlatStyle.Flat, BackColor = Color.FromArgb(26, 159, 255), ForeColor = Color.White, Font = new Font("Segoe UI", 8.6f, FontStyle.Bold), Cursor = Cursors.Hand, Anchor = AnchorStyles.Bottom | AnchorStyles.Right };
            btnAddSel.FlatAppearance.BorderSize = 0;
            Button btnCancel1 = new Button { Text = isEn ? "Cancel" : "Скасувати", Location = new Point(pInst.Width - 280, pInst.Height - 40), Size = new Size(110, 34), FlatStyle = FlatStyle.Flat, BackColor = cInput, ForeColor = cText, Cursor = Cursors.Hand, Anchor = AnchorStyles.Bottom | AnchorStyles.Right };
            btnCancel1.FlatAppearance.BorderColor = cCardBorder;
            btnCancel1.Click += (s, e) => dlg.Close();

            List<string[]> scanned = new List<string[]>();
            HashSet<string> checkedPaths = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            bool foundLoading = false;

            Action populateFound = () =>
            {
                foundLoading = true;
                gridFound.Rows.Clear();
                string q = txtSearch.Text.Trim().ToLowerInvariant();
                int shown = 0;
                foreach (string[] it in scanned)
                {
                    if (!string.IsNullOrEmpty(q) && it[0].ToLowerInvariant().IndexOf(q) < 0 && it[1].ToLowerInvariant().IndexOf(q) < 0)
                        continue;
                    int ri = gridFound.Rows.Add(checkedPaths.Contains(it[1]), it[0], it[1]);
                    gridFound.Rows[ri].Tag = it;
                    shown++;
                }
                lblCount.Text = (isEn ? "Found: " : "Знайдено програм: ") + shown;
                foundLoading = false;
            };

            gridFound.CellValueChanged += (s, e) =>
            {
                if (foundLoading || e.RowIndex < 0 || e.ColumnIndex != 0) return;
                string[] it = gridFound.Rows[e.RowIndex].Tag as string[];
                if (it == null) return;
                if (Convert.ToBoolean(gridFound.Rows[e.RowIndex].Cells[0].Value)) checkedPaths.Add(it[1]);
                else checkedPaths.Remove(it[1]);
            };

            Action runScan = () =>
            {
                Cursor prev = dlg.Cursor;
                dlg.Cursor = Cursors.WaitCursor;
                scanned = ScanInstalledWindowsApps();
                populateFound();
                dlg.Cursor = prev;
            };
            txtSearch.TextChanged += (s, e) => populateFound();
            btnRescan.Click += (s, e) => runScan();
            btnAddSel.Click += (s, e) =>
            {
                int added = 0;
                foreach (string[] it in scanned)
                {
                    if (!checkedPaths.Contains(it[1])) continue;
                    int before = vpnSplitApps.Count;
                    AddSplitAppEntry(it[0], it[1], it[2], it[3], it[4], "1");
                    if (vpnSplitApps.Count > before) added++;
                }
                if (added == 0)
                {
                    MessageBox.Show(isEn ? "Check at least one new app." : "Позначте хоча б одну нову програму зі списку.", AppName, MessageBoxButtons.OK, MessageBoxIcon.Information);
                    return;
                }
                RefreshVpnAppsGrid();
                SaveSettings();
                dlg.Close();
            };

            pInst.Controls.AddRange(new Control[] { txtSearch, btnRescan, gridFound, lblCount, btnCancel1, btnAddSel });

            // Manual tab UI
            Label lmName = new Label { Text = isEn ? "App name" : "Назва програми", Location = new Point(0, 10), Size = new Size(300, 18), ForeColor = cTextMuted };
            TextBox tmName = new TextBox { Location = new Point(0, 30), Size = new Size(pMan.Width, 26), BackColor = cInput, ForeColor = cText, BorderStyle = BorderStyle.FixedSingle, Anchor = AnchorStyles.Top | AnchorStyles.Left | AnchorStyles.Right };
            Label lmPath = new Label { Text = isEn ? "Executable path (.exe)" : "Шлях до файлу (.exe)", Location = new Point(0, 70), Size = new Size(300, 18), ForeColor = cTextMuted };
            TextBox tmPath = new TextBox { Location = new Point(0, 90), Size = new Size(pMan.Width - 130, 26), BackColor = cInput, ForeColor = cText, BorderStyle = BorderStyle.FixedSingle, Anchor = AnchorStyles.Top | AnchorStyles.Left | AnchorStyles.Right };
            Button bmBrowse = new Button { Text = isEn ? "Browse .exe..." : "Огляд .exe...", Location = new Point(pMan.Width - 120, 89), Size = new Size(120, 28), FlatStyle = FlatStyle.Flat, BackColor = cInput, ForeColor = cText, Cursor = Cursors.Hand, Anchor = AnchorStyles.Top | AnchorStyles.Right };
            bmBrowse.FlatAppearance.BorderColor = cCardBorder;
            bmBrowse.Click += (s, e) =>
            {
                OpenFileDialog ofd = new OpenFileDialog { Filter = "Executable (*.exe)|*.exe|All files (*.*)|*.*" };
                if (ofd.ShowDialog(dlg) == DialogResult.OK)
                {
                    tmPath.Text = ofd.FileName;
                    if (string.IsNullOrWhiteSpace(tmName.Text))
                        tmName.Text = Path.GetFileNameWithoutExtension(ofd.FileName);
                }
            };
            Label lmArgs = new Label { Text = isEn ? "Optional arguments" : "Аргументи (необов'язково)", Location = new Point(0, 130), Size = new Size(300, 18), ForeColor = cTextMuted };
            TextBox tmArgs = new TextBox { Location = new Point(0, 150), Size = new Size(pMan.Width - 160, 26), BackColor = cInput, ForeColor = cText, BorderStyle = BorderStyle.FixedSingle, Anchor = AnchorStyles.Top | AnchorStyles.Left | AnchorStyles.Right };
            Label lmMode = new Label { Text = isEn ? "Proxy mode" : "Режим проксі", Location = new Point(pMan.Width - 148, 130), Size = new Size(148, 18), ForeColor = cTextMuted, Anchor = AnchorStyles.Top | AnchorStyles.Right };
            ComboBox cmMode = new ComboBox { Location = new Point(pMan.Width - 148, 150), Size = new Size(148, 26), DropDownStyle = ComboBoxStyle.DropDownList, BackColor = cInput, ForeColor = cText, Anchor = AnchorStyles.Top | AnchorStyles.Right };
            cmMode.Items.AddRange(new object[] { "SOCKS5", "HTTP" });
            cmMode.SelectedIndex = 0;

            ToggleSwitch chmIso = new ToggleSwitch { Text = isEn ? "Isolated browser profile (keeps existing windows untouched)" : "Ізольований профіль браузера (не впливає на відкриті вікна)", Location = new Point(0, 194), AutoSize = true, Checked = true, ForeColor = cText, DarkMode = darkMode };

            Button bmAdd = new Button { Text = isEn ? "Add app" : "Додати програму", Location = new Point(pMan.Width - 168, pMan.Height - 40), Size = new Size(168, 34), FlatStyle = FlatStyle.Flat, BackColor = Color.FromArgb(26, 159, 255), ForeColor = Color.White, Font = new Font("Segoe UI", 8.6f, FontStyle.Bold), Cursor = Cursors.Hand, Anchor = AnchorStyles.Bottom | AnchorStyles.Right };
            bmAdd.FlatAppearance.BorderSize = 0;
            bmAdd.Click += (s, e) =>
            {
                if (string.IsNullOrWhiteSpace(tmName.Text) || string.IsNullOrWhiteSpace(tmPath.Text))
                {
                    MessageBox.Show(isEn ? "Specify both app name and .exe path." : "Вкажіть назву та шлях до .exe файлу.", AppName, MessageBoxButtons.OK, MessageBoxIcon.Information);
                    return;
                }
                AddSplitAppEntry(tmName.Text, tmPath.Text, tmArgs.Text, cmMode.SelectedIndex == 1 ? "http" : "socks5", chmIso.Checked ? "1" : "0", "1");
                RefreshVpnAppsGrid();
                SaveSettings();
                dlg.Close();
            };
            Button bmCancel = new Button { Text = isEn ? "Cancel" : "Скасувати", Location = new Point(pMan.Width - 288, pMan.Height - 40), Size = new Size(110, 34), FlatStyle = FlatStyle.Flat, BackColor = cInput, ForeColor = cText, Cursor = Cursors.Hand, Anchor = AnchorStyles.Bottom | AnchorStyles.Right };
            bmCancel.FlatAppearance.BorderColor = cCardBorder;
            bmCancel.Click += (s, e) => dlg.Close();

            pMan.Controls.AddRange(new Control[] { lmName, tmName, lmPath, tmPath, bmBrowse, lmArgs, tmArgs, lmMode, cmMode, chmIso, bmCancel, bmAdd });

            Action applyModalTabs = () =>
            {
                bool inst = modalTab == "installed";
                pInst.Visible = inst;
                pMan.Visible = !inst;
                tabInst.BackColor = inst ? cNavActive : cInput;
                tabInst.ForeColor = inst ? cAccent : cTextMuted;
                tabInst.FlatAppearance.BorderColor = inst ? cAccent : cCardBorder;
                tabMan.BackColor = !inst ? cNavActive : cInput;
                tabMan.ForeColor = !inst ? cAccent : cTextMuted;
                tabMan.FlatAppearance.BorderColor = !inst ? cAccent : cCardBorder;
            };
            tabInst.Click += (s, e) => { modalTab = "installed"; applyModalTabs(); };
            tabMan.Click += (s, e) => { modalTab = "manual"; applyModalTabs(); };

            dlg.Controls.AddRange(new Control[] { tabInst, tabMan, pInst, pMan });
            applyModalTabs();
            dlg.Shown += (s, e) => runScan();
            dlg.ShowDialog(this);
        }

        private void UpdateVpnAppsListTitle()
        {
            int enabledCount = 0;
            foreach (string[] a in vpnSplitApps)
            {
                if (a != null && (a.Length < 6 || a[5] != "0")) enabledCount++;
            }
            if (lblVpnAppListTitle != null)
                lblVpnAppListTitle.Text = (isEn ? "Configured apps (" : "Список програм (") + enabledCount + " / " + vpnSplitApps.Count + ")";
            if (btnVpnAppToggleAll != null)
            {
                bool anyOff = enabledCount < vpnSplitApps.Count;
                btnVpnAppToggleAll.Text = anyOff ? (isEn ? "Check all" : "Позначити усі") : (isEn ? "Uncheck all" : "Зняти усі");
            }
            if (btnVpnAppLaunch != null)
            {
                string suffix = enabledCount > 0 ? " (" + enabledCount + ")" : "";
                btnVpnAppLaunch.Text = (isEn ? "Launch apps via VPN" : "Запустити програми через VPN") + suffix;
            }
        }

        private void RefreshVpnAppsGrid()
        {
            if (gridVpnApps == null) return;
            vpnAppsGridLoading = true;
            gridVpnApps.Rows.Clear();
            foreach (string[] a in vpnSplitApps)
            {
                if (a == null || a.Length < 5) continue;
                bool isEnFlag = a.Length < 6 || a[5] != "0";
                gridVpnApps.Rows.Add(isEnFlag, a[0], a[1], a[3].ToUpperInvariant(), a[2], a[4] == "1" ? (isEn ? "Isolated" : "Окремий") : (isEn ? "Default" : "Звичайний"));
            }
            vpnAppsGridLoading = false;
            UpdateVpnAppsListTitle();
            RefreshVpnAppsScript();
        }

        private void UpdateVpnAppsStatusLabel()
        {
            bool running = torConnected || singBoxConnected;
            int httpP = running ? activeHttpPort : splitHttpPort;
            int socksP = running ? activeSocksPort : splitSocksPort;
            if (lblVpnAppStatus != null)
            {
                if (running)
                {
                    string modeNote = tunnelSplitOnly
                        ? (isEn ? "Rest of Windows traffic: UNCHANGED (isolated per-app mode)." : "Системний проксі та весь інший трафік Windows: БЕЗ ЗМІН.")
                        : (isEn ? "Global Windows proxy is also ON (full-tunnel mode)." : "Системний проксі Windows зараз теж УВІМК (повний тунель).");
                    lblVpnAppStatus.Text = (isEn ? "Local tunnel ACTIVE: HTTP 127.0.0.1:" : "Локальний тунель АКТИВНИЙ: HTTP 127.0.0.1:") + httpP + " · SOCKS5 :" + socksP + " — " + modeNote;
                }
                else
                {
                    lblVpnAppStatus.Text = isEn
                        ? "Only selected apps are routed through the local encrypted tunnel (Tor or sing-box). Your system proxy and all other traffic remain unchanged."
                        : "Лише обрані програми спрямовуються через локальний шифрований тунель (Tor або sing-box). Системний проксі та весь інший трафік залишаються без змін.";
                }
            }
            if (btnVpnAppTunnelToggle != null)
            {
                btnVpnAppTunnelToggle.Text = running ? (isEn ? "Stop local tunnel" : "Зупинити тунель") : (isEn ? "Start tunnel (apps only)" : "Тунель (лише для програм)");
                btnVpnAppTunnelToggle.BackColor = running ? Color.FromArgb(220, 38, 38) : Color.FromArgb(79, 70, 229);
                btnVpnAppTunnelToggle.ForeColor = Color.White;
            }
            if (lblVpnAppHint != null)
            {
                lblVpnAppHint.Text = isEn
                    ? "Click \"+ Add app\" to scan installed Windows programs or add manually. \"Launch apps via VPN\" starts checked apps in one click without changing Windows system proxy. For UDP apps ignoring proxy, use the sing-box process_name rule above."
                    : "Натисніть «+ Додати програму» для сканування встановлених програм Windows або ручного додавання. «Запустити програми через VPN» запускає їх в один клік без зміни системного проксі. Для UDP-програм використовуйте правило sing-box process_name вище.";
            }
            RefreshVpnAppsScript();
        }

        private async Task ToggleSplitTunnelOnlyAsync()
        {
            if (torConnecting || singBoxConnecting || osVpnConnecting) return;
            if (torConnected || singBoxConnected)
            {
                StopTorAndRestoreProxy();
                UpdatePrivacyAndVpnButtons();
                UpdateVpnAppsStatusLabel();
                RefreshTopology();
                return;
            }
            if (IsSingBoxProto(vpnProtocol) && !string.IsNullOrEmpty(txtVpnUri != null ? txtVpnUri.Text.Trim() : ""))
                await ConnectSingBoxAsync(false);
            else
                await ConnectTorAsync(false);
            UpdateVpnAppsStatusLabel();
        }

        private bool StartSplitAppProcess(string[] app, out string errorMsg)
        {
            errorMsg = "";
            string exePath = Environment.ExpandEnvironmentVariables(SanitizeSplitPath(app[1]));
            if (!File.Exists(exePath))
            {
                errorMsg = (isEn ? "File not found: " : "Файл не знайдено: ") + exePath;
                return false;
            }

            int httpP = (torConnected || singBoxConnected) ? activeHttpPort : splitHttpPort;
            int socksP = (torConnected || singBoxConnected) ? activeSocksPort : splitSocksPort;
            bool useSocks = app[3] != "http";
            int usePort = useSocks ? socksP : httpP;
            string proxyScheme = useSocks ? "socks5" : "http";
            string proxyUrl = proxyScheme + "://127.0.0.1:" + usePort;
            string httpUrl = "http://127.0.0.1:" + httpP;
            string lower = exePath.ToLowerInvariant();
            string slug = Regex.Replace(app[0].ToLowerInvariant(), "[^a-z0-9]+", "_").Trim('_');
            if (string.IsNullOrEmpty(slug)) slug = "app";

            string args = SanitizeSplitArgs(app.Length > 2 ? app[2] : "");
            try
            {
                if (lower.EndsWith("firefox.exe"))
                {
                    string ffDir = Path.Combine(GetSafeRuntimeRootDir("profiles"), "ff_" + slug);
                    Directory.CreateDirectory(ffDir);
                    StringBuilder prefs = new StringBuilder();
                    prefs.AppendLine("user_pref(\"network.proxy.type\", 1);");
                    if (useSocks)
                    {
                        prefs.AppendLine("user_pref(\"network.proxy.socks\", \"127.0.0.1\");");
                        prefs.AppendLine("user_pref(\"network.proxy.socks_port\", " + socksP + ");");
                        prefs.AppendLine("user_pref(\"network.proxy.socks_version\", 5);");
                        prefs.AppendLine("user_pref(\"network.proxy.socks_remote_dns\", true);");
                    }
                    else
                    {
                        prefs.AppendLine("user_pref(\"network.proxy.http\", \"127.0.0.1\");");
                        prefs.AppendLine("user_pref(\"network.proxy.http_port\", " + httpP + ");");
                        prefs.AppendLine("user_pref(\"network.proxy.ssl\", \"127.0.0.1\");");
                        prefs.AppendLine("user_pref(\"network.proxy.ssl_port\", " + httpP + ");");
                    }
                    prefs.AppendLine("user_pref(\"media.peerconnection.enabled\", false);");
                    File.WriteAllText(Path.Combine(ffDir, "prefs.js"), prefs.ToString(), new UTF8Encoding(false));
                    args = "-no-remote -profile \"" + ffDir + "\" " + args;
                }
                else if (lower.EndsWith("chrome.exe") || lower.EndsWith("msedge.exe") || lower.EndsWith("brave.exe") || lower.EndsWith("opera.exe") || lower.EndsWith("vivaldi.exe"))
                {
                    string extra = "--proxy-server=\"" + proxyUrl + "\" --host-resolver-rules=\"MAP * ~NOTFOUND , EXCLUDE 127.0.0.1\"";
                    if (app[4] == "1")
                    {
                        string profDir = Path.Combine(GetSafeRuntimeRootDir("profiles"), slug);
                        Directory.CreateDirectory(profDir);
                        extra += " --user-data-dir=\"" + profDir + "\"";
                    }
                    args = extra + " " + args;
                }
                else if (lower.Contains("discord") || lower.EndsWith("code.exe") || lower.EndsWith("slack.exe") || lower.EndsWith("spotify.exe"))
                {
                    args = "--proxy-server=\"" + proxyUrl + "\" " + args;
                }

                ProcessStartInfo psi = new ProcessStartInfo(exePath, args.Trim())
                {
                    UseShellExecute = false,
                    WorkingDirectory = Path.GetDirectoryName(exePath) ?? Environment.CurrentDirectory
                };
                psi.EnvironmentVariables["HTTP_PROXY"] = httpUrl;
                psi.EnvironmentVariables["HTTPS_PROXY"] = httpUrl;
                psi.EnvironmentVariables["ALL_PROXY"] = proxyUrl;
                psi.EnvironmentVariables["http_proxy"] = httpUrl;
                psi.EnvironmentVariables["https_proxy"] = httpUrl;
                psi.EnvironmentVariables["all_proxy"] = proxyUrl;
                psi.EnvironmentVariables["NO_PROXY"] = "localhost,127.0.0.1,::1";
                Process.Start(psi);
                return true;
            }
            catch (Exception ex)
            {
                errorMsg = ex.Message;
                return false;
            }
        }

        private async Task LaunchSingleSplitAppAsync(int idx)
        {
            if (idx < 0 || idx >= vpnSplitApps.Count) return;
            if (!torConnected && !singBoxConnected)
            {
                await ToggleSplitTunnelOnlyAsync();
                if (!torConnected && !singBoxConnected) return;
            }
            string err;
            if (StartSplitAppProcess(vpnSplitApps[idx], out err))
            {
                if (lblVpnState != null) lblVpnState.Text = (isEn ? "Launched via VPN: " : "Запущено через VPN: ") + vpnSplitApps[idx][0];
                UpdateVpnAppsStatusLabel();
            }
            else
            {
                MessageBox.Show((isEn ? "Failed to launch: " : "Не вдалося запустити: ") + err, AppName, MessageBoxButtons.OK, MessageBoxIcon.Warning);
            }
        }

        private async Task LaunchSelectedAppsViaVpnAsync()
        {
            List<string[]> targets = new List<string[]>();
            foreach (string[] a in vpnSplitApps)
            {
                if (a != null && a.Length >= 5 && (a.Length < 6 || a[5] != "0")) targets.Add(a);
            }
            if (targets.Count == 0 && gridVpnApps != null && gridVpnApps.SelectedRows.Count > 0)
            {
                int idx = gridVpnApps.SelectedRows[0].Index;
                if (idx >= 0 && idx < vpnSplitApps.Count) targets.Add(vpnSplitApps[idx]);
            }
            if (targets.Count == 0)
            {
                MessageBox.Show(isEn ? "Add and toggle on at least one app first." : "Спершу додайте та увімкніть перемикачем хоча б одну програму.", AppName, MessageBoxButtons.OK, MessageBoxIcon.Information);
                return;
            }
            if (!torConnected && !singBoxConnected)
            {
                await ToggleSplitTunnelOnlyAsync();
                if (!torConnected && !singBoxConnected) return;
            }

            int launched = 0;
            StringBuilder errs = new StringBuilder();
            foreach (string[] app in targets)
            {
                string err;
                if (StartSplitAppProcess(app, out err)) launched++;
                else errs.AppendLine(app[0] + ": " + err);
            }

            UpdateVpnAppsStatusLabel();
            string summary = isEn ? "Launched via VPN: " + launched + " / " + targets.Count : "Запущено через VPN: " + launched + " / " + targets.Count;
            if (lblVpnState != null) lblVpnState.Text = summary;
            if (errs.Length > 0)
                MessageBox.Show(summary + "\r\n\r\n" + errs.ToString(), AppName, MessageBoxButtons.OK, MessageBoxIcon.Warning);
        }

        private int GetVpnProtocolIndex(string proto)
        {
            if (proto == "vless") return 1;
            if (proto == "hysteria2") return 2;
            if (proto == "tuic") return 3;
            if (proto == "os") return 4;
            return 0;
        }

        private string GetVpnProtocolByIndex(int idx)
        {
            if (idx == 1) return "vless";
            if (idx == 2) return "hysteria2";
            if (idx == 3) return "tuic";
            if (idx == 4) return "os";
            return "tor";
        }

        private bool IsSingBoxProto(string proto)
        {
            return proto == "vless" || proto == "hysteria2" || proto == "tuic";
        }

        private string SanitizeVpnName(string raw)
        {
            string s = (raw ?? "").Trim();
            s = Regex.Replace(s, "[^\\p{L}\\p{N} _\\-\\.]", "");
            if (string.IsNullOrEmpty(s))
            {
                string[] loc = GetSelectedVpnLocation();
                return loc[4];
            }
            return s;
        }

        private string[] GetSelectedVpnLocation()
        {
            foreach (var l in vpnLocations) if (l[0] == vpnLocationId) return l;
            return vpnLocations[1];
        }

        private void RefreshVpnScript()
        {
            if (txtVpnScript == null) return;
            string[] loc = GetSelectedVpnLocation();
            string prof = SanitizeVpnName(vpnProfileName);
            bool dnsG = chkVpnDnsGuard == null || chkVpnDnsGuard.Checked;
            bool ks = chkVpnKillSwitch != null && chkVpnKillSwitch.Checked;
            StringBuilder sb = new StringBuilder();
            if (IsSingBoxProto(vpnProtocol))
            {
                string uriTxt = txtVpnUri != null ? txtVpnUri.Text.Trim() : "";
                string errMsg;
                int sbPort = singBoxConnected ? activeProxyPort : 10808;
                string cfgJson = BuildSingBoxConfigFromUri(vpnProtocol, uriTxt, dnsG, out errMsg, sbPort);
                if (!string.IsNullOrEmpty(cfgJson))
                {
                    sb.Append(cfgJson);
                }
                else
                {
                    sb.AppendLine("# " + vpnProtocol.ToUpperInvariant() + " (sing-box local mixed proxy 127.0.0.1:" + sbPort + ")");
                    if (vpnProtocol == "vless")
                        sb.AppendLine("# Paste URI above: vless://<uuid>@host:443?security=reality&sni=www.microsoft.com&pbk=<KEY>&sid=<SID>&fp=chrome#tag");
                    else if (vpnProtocol == "hysteria2")
                        sb.AppendLine("# Paste URI above: hysteria2://<password>@host:443/?sni=example.com&obfs=salamander&obfs-password=<OBFS>#tag");
                    else
                        sb.AppendLine("# Paste URI above: tuic://<uuid>:<password>@host:443?congestion_control=bbr&alpn=h3&sni=example.com#tag");
                    if (!string.IsNullOrEmpty(errMsg) && !string.IsNullOrEmpty(uriTxt))
                        sb.AppendLine("# Validation: " + errMsg);
                }
            }
            else if (vpnProtocol == "tor")
            {
                string cc = loc[1].ToLowerInvariant();
                bool hasCountry = Regex.IsMatch(cc, "^[a-z]{2}$");
                int sp = torConnected ? activeSocksPort : 9050;
                int hp = torConnected ? activeHttpPort : 9080;
                sb.AppendLine("# Tor configuration (" + loc[3] + ")");
                sb.AppendLine("# Encryption: AES-256-CTR + Curve25519 (ntor) multi-hop onion routing");
                sb.AppendLine("SocksPort 127.0.0.1:" + sp);
                sb.AppendLine("HTTPTunnelPort 127.0.0.1:" + hp);
                if (hasCountry) { sb.AppendLine("ExitNodes {" + cc + "}"); sb.AppendLine("StrictNodes 0"); }
                if (dnsG) { sb.AppendLine("DNSPort 127.0.0.1:9053"); sb.AppendLine("AutomapHostsOnResolve 1"); }
                sb.AppendLine("ClientUseIPv6 0");
                sb.AppendLine("SafeLogging 1");
                sb.AppendLine("AvoidDiskWrites 1");
                sb.AppendLine();
                sb.AppendLine("# Click 'Turn on VPN' or 'Max Security' above for one-click encrypted startup & system proxy.");
            }
            else if (targetOS == "windows")
            {
                string psEsc = SanitizePsSingle(prof);
                string srvIp = SubnetCalc.IsValidIPv4(selectedVpnGateIp) ? selectedVpnGateIp : "<VPNGATE_SERVER_IP>";
                string srvCountry = !string.IsNullOrEmpty(selectedVpnGateCountry) ? selectedVpnGateCountry : loc[3];
                sb.AppendLine("# Auto-create & connect Windows L2TP/IPsec VPN (" + srvCountry + ")");
                sb.AppendLine("# Public VPNGate credentials: PSK='vpn', user='vpn', pass='vpn'");
                sb.AppendLine("$server = '" + srvIp + "'");
                sb.AppendLine("$vpn = Get-VpnConnection -Name '" + psEsc + "' -ErrorAction SilentlyContinue");
                sb.AppendLine("if (-not $vpn) {");
                sb.AppendLine("  Add-VpnConnection -Name '" + psEsc + "' -ServerAddress $server -TunnelType L2tp -L2tpPsk 'vpn' -AuthenticationMethod Pap,Chap,MSChapv2 -EncryptionLevel Optional -SplitTunneling:$false -RememberCredential:$false -Force");
                sb.AppendLine("} else {");
                sb.AppendLine("  Set-VpnConnection -Name '" + psEsc + "' -SplitTunneling $false -RememberCredential $false -Force");
                sb.AppendLine("}");
                sb.AppendLine("& rasdial '" + psEsc + "' vpn vpn");
                if (dnsG) sb.AppendLine("Set-DnsClientServerAddress -InterfaceAlias '" + psEsc + "' -ServerAddresses ('1.1.1.1','1.0.0.1') -ErrorAction SilentlyContinue");
                if (ks) sb.AppendLine("Get-NetConnectionProfile | Where-Object InterfaceAlias -ne '" + psEsc + "'");
                sb.AppendLine();
                sb.AppendLine("# Disconnect & rollback (remove auto-created VPN profile):");
                sb.AppendLine("& rasdial '" + psEsc + "' /disconnect");
                sb.AppendLine("if (Get-VpnConnection -Name '" + psEsc + "' -ErrorAction SilentlyContinue) {");
                sb.AppendLine("  Remove-VpnConnection -Name '" + psEsc + "' -Force");
                sb.AppendLine("}");
            }
            else if (targetOS == "linux")
            {
                sb.AppendLine("nmcli connection modify '" + prof.Replace("'", "") + "' ipv4.never-default no ipv6.never-default no");
                if (dnsG) sb.AppendLine("nmcli connection modify '" + prof.Replace("'", "") + "' ipv4.ignore-auto-dns yes ipv4.dns '1.1.1.1 1.0.0.1'");
                sb.AppendLine("nmcli connection up '" + prof.Replace("'", "") + "'");
            }
            else
            {
                sb.AppendLine("scutil --nc start '" + prof.Replace("'", "") + "'");
            }
            txtVpnScript.Text = sb.ToString();
        }

        private async Task DetectWindowsVpnProfilesAsync()
        {
            List<string> found = new List<string>();
            await Task.Run(() =>
            {
                try
                {
                    int ec;
                    string output = RunPowerShellEncoded("Get-VpnConnection -ErrorAction SilentlyContinue | Select-Object -ExpandProperty Name", 8000, out ec);
                    foreach (string line in (output ?? "").Split(new char[] { '\r', '\n' }, StringSplitOptions.RemoveEmptyEntries))
                    {
                        string t = line.Trim();
                        if (!string.IsNullOrEmpty(t) && !found.Contains(t)) found.Add(t);
                    }
                }
                catch { }
            });
            if (this.IsDisposed || !this.IsHandleCreated) return;
            cmbVpnProfiles.Items.Clear();
            foreach (string name in found) cmbVpnProfiles.Items.Add(name);
            if (found.Count > 0) cmbVpnProfiles.SelectedIndex = 0;
            else MessageBox.Show(isEn ? "No Windows VPN profiles found. Use the free Tor mode above or add a VPN profile in Windows Settings -> Network & Internet -> VPN." : "Системні VPN-профілі Windows не знайдено. Оберіть безкоштовний режим Tor вище або додайте профіль у Параметрах Windows -> Мережа й Інтернет -> VPN.", AppName, MessageBoxButtons.OK, MessageBoxIcon.Information);
        }

        private static bool IsAsciiPath(string p)
        {
            if (string.IsNullOrEmpty(p)) return false;
            for (int i = 0; i < p.Length; i++)
            {
                if (p[i] > 127) return false;
            }
            return true;
        }

        private string GetSafeRuntimeRootDir(string sub)
        {
            string lad = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
            if (IsAsciiPath(lad)) return Path.Combine(lad, "AdvancedNetworkMaster", sub);
            string cad = Environment.GetFolderPath(Environment.SpecialFolder.CommonApplicationData);
            if (IsAsciiPath(cad)) return Path.Combine(cad, "AdvancedNetworkMaster", sub);
            return Path.Combine(@"C:\Users\Public\AdvancedNetworkMaster", sub);
        }

        private int FindAvailableTcpPort(int preferred)
        {
            int start = preferred > 1024 && preferred < 65000 ? preferred : 9080;
            for (int offset = 0; offset < 30; offset++)
            {
                int candidate = start + offset;
                try
                {
                    TcpListener tl = new TcpListener(IPAddress.Loopback, candidate);
                    tl.Start();
                    tl.Stop();
                    return candidate;
                }
                catch { }
            }
            return start;
        }

        private string GetTorRootDir()
        {
            return GetSafeRuntimeRootDir("tor");
        }

        private string FindTorExecutable()
        {
            string root = GetTorRootDir();
            string ladTor = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "AdvancedNetworkMaster", "tor");
            string[] candidates = new string[]
            {
                Path.Combine(root, "tor", "tor.exe"),
                Path.Combine(root, "tor.exe"),
                Path.Combine(ladTor, "tor", "tor.exe"),
                Path.Combine(ladTor, "tor.exe"),
                Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory), "Tor Browser", "Browser", "TorBrowser", "Tor", "tor.exe"),
                Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Tor Browser", "Browser", "TorBrowser", "Tor", "tor.exe"),
                Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), "Tor Browser", "Browser", "TorBrowser", "Tor", "tor.exe")
            };
            foreach (string c in candidates)
            {
                if (!string.IsNullOrEmpty(c) && File.Exists(c)) return c;
            }
            if (Directory.Exists(root))
            {
                try
                {
                    string[] hits = Directory.GetFiles(root, "tor.exe", SearchOption.AllDirectories);
                    if (hits.Length > 0) return hits[0];
                }
                catch { }
            }
            string pathEnv = Environment.GetEnvironmentVariable("PATH") ?? "";
            foreach (string dir in pathEnv.Split(new char[] { ';' }, StringSplitOptions.RemoveEmptyEntries))
            {
                try
                {
                    string p = Path.Combine(dir.Trim(), "tor.exe");
                    if (File.Exists(p)) return p;
                }
                catch { }
            }
            return "";
        }

        private bool CheckHttpHeadOk(string url)
        {
            try
            {
                EnsureModernTls();
                HttpWebRequest req = (HttpWebRequest)WebRequest.Create(url);
                req.Method = "HEAD";
                req.Timeout = 7000;
                req.ReadWriteTimeout = 7000;
                req.UserAgent = "AdvancedNetworkMaster/" + AppVersion;
                using (HttpWebResponse resp = (HttpWebResponse)req.GetResponse())
                {
                    return ((int)resp.StatusCode >= 200 && (int)resp.StatusCode < 300);
                }
            }
            catch { return false; }
        }

        private string ResolveLatestTorBundleUrl()
        {
            List<string> candidates = new List<string>();
            try
            {
                EnsureModernTls();
                HttpWebRequest req = (HttpWebRequest)WebRequest.Create("https://dist.torproject.org/torbrowser/");
                req.Timeout = 10000;
                req.ReadWriteTimeout = 10000;
                req.UserAgent = "AdvancedNetworkMaster/" + AppVersion;
                using (HttpWebResponse resp = (HttpWebResponse)req.GetResponse())
                using (StreamReader sr = new StreamReader(resp.GetResponseStream(), Encoding.UTF8))
                {
                    string html = sr.ReadToEnd();
                    MatchCollection mc = Regex.Matches(html, "href=\"(\\d+\\.\\d+(?:\\.\\d+)?)/\"");
                    foreach (Match m in mc)
                    {
                        string v = m.Groups[1].Value;
                        if (!candidates.Contains(v)) candidates.Add(v);
                    }
                }
            }
            catch { }
            candidates.Sort((a, b) => CompareSemver(b, a));
            string[] fallbacks = new string[] { "15.0.3", "15.0.1", "14.5.8", "14.5.7", "14.5.4", "14.5.1", "14.0.9" };
            for (int i = 0; i < fallbacks.Length; i++)
            {
                if (!candidates.Contains(fallbacks[i])) candidates.Add(fallbacks[i]);
            }

            int maxCheck = Math.Min(candidates.Count, 12);
            for (int i = 0; i < maxCheck; i++)
            {
                string ver = candidates[i];
                string file = "tor-expert-bundle-windows-x86_64-" + ver + ".tar.gz";
                if (!Regex.IsMatch(file, "^tor-expert-bundle-windows-x86_64-\\d+\\.\\d+(?:\\.\\d+)?\\.tar\\.gz$")) continue;
                string distUrl = "https://dist.torproject.org/torbrowser/" + ver + "/" + file;
                if (CheckHttpHeadOk(distUrl)) return distUrl;
                string archUrl = "https://archive.torproject.org/tor-package-archive/torbrowser/" + ver + "/" + file;
                if (CheckHttpHeadOk(archUrl)) return archUrl;
            }
            string bestVer = candidates.Count > 0 ? candidates[0] : "14.5.8";
            return "https://dist.torproject.org/torbrowser/" + bestVer + "/tor-expert-bundle-windows-x86_64-" + bestVer + ".tar.gz";
        }

        private async Task<string> DownloadAndExtractTorAsync(CancellationToken ct)
        {
            string root = GetTorRootDir();
            Directory.CreateDirectory(root);
            string archive = Path.Combine(root, "tor-expert-bundle.tar.gz");
            string foundExe = "";

            SetTorStatus(isEn ? "Checking latest verified Tor Expert Bundle..." : "Пошук перевіреної офіційної версії Tor...", 5);
            string url = await Task.Run(() => ResolveLatestTorBundleUrl());
            if (string.IsNullOrEmpty(url)) throw new Exception(isEn ? "Invalid Tor download URL." : "Некоректне посилання для завантаження Tor.");

            SetTorStatus(isEn ? "Downloading Tor Expert Bundle..." : "Завантаження Tor Expert Bundle...", 10);
            await Task.Run(() =>
            {
                EnsureModernTls();
                HttpWebRequest req = (HttpWebRequest)WebRequest.Create(url);
                req.Timeout = 25000;
                req.ReadWriteTimeout = 25000;
                req.UserAgent = "AdvancedNetworkMaster/" + AppVersion;
                using (ct.Register(() => { try { req.Abort(); } catch { } }))
                using (HttpWebResponse resp = (HttpWebResponse)req.GetResponse())
                using (Stream st = resp.GetResponseStream())
                using (FileStream fs = new FileStream(archive, FileMode.Create, FileAccess.Write, FileShare.None))
                {
                    long total = resp.ContentLength;
                    byte[] buf = new byte[65536];
                    long done = 0;
                    int n;
                    int lastPct = -1;
                    while ((n = st.Read(buf, 0, buf.Length)) > 0)
                    {
                        if (ct.IsCancellationRequested) break;
                        fs.Write(buf, 0, n);
                        done += n;
                        if (total > 0)
                        {
                            int pct = 10 + (int)Math.Min(42, (done * 42L) / total);
                            if (pct != lastPct)
                            {
                                lastPct = pct;
                                string mb = (done / 1048576.0).ToString("0.0") + " / " + (total / 1048576.0).ToString("0.0") + " MB";
                                SetTorStatus((isEn ? "Downloading Tor: " : "Завантаження Tor: ") + mb, pct);
                            }
                        }
                    }
                }
            });
            if (ct.IsCancellationRequested) return "";

            SetTorStatus(isEn ? "Extracting Tor files..." : "Розпакування файлів Tor...", 54);
            await Task.Run(() =>
            {
                bool extracted = false;
                string errText = "";
                try
                {
                    ProcessStartInfo psi = new ProcessStartInfo("tar.exe", "-xzf \"" + archive + "\" -C \"" + root + "\"")
                    {
                        CreateNoWindow = true,
                        UseShellExecute = false,
                        RedirectStandardError = true
                    };
                    using (Process p = Process.Start(psi))
                    {
                        errText = p.StandardError.ReadToEnd();
                        p.WaitForExit(45000);
                        extracted = p.ExitCode == 0;
                    }
                }
                catch (Exception ex) { errText = ex.Message; }

                if (!extracted)
                {
                    int ec;
                    string psOut = RunPowerShellEncoded("& tar -xzf '" + SanitizePsSingle(archive) + "' -C '" + SanitizePsSingle(root) + "'", 45000, out ec);
                    if (ec != 0) throw new Exception("tar failed: " + (string.IsNullOrWhiteSpace(errText) ? psOut : errText));
                }
                try { File.Delete(archive); } catch { }
            });

            foundExe = FindTorExecutable();
            if (string.IsNullOrEmpty(foundExe))
                throw new Exception(isEn ? "tor.exe was not found after extraction." : "tor.exe не знайдено після розпакування.");
            return foundExe;
        }

        private void SetTorStatus(string text, int pct)
        {
            if (IsDisposed || !IsHandleCreated) return;
            try
            {
                if (InvokeRequired)
                {
                    BeginInvoke(new Action(() => SetTorStatus(text, pct)));
                    return;
                }
                if (lblVpnState != null) lblVpnState.Text = text;
                if (prgVpnTor != null)
                {
                    prgVpnTor.Visible = pct > 0 && pct < 100;
                    prgVpnTor.Value = Math.Max(0, Math.Min(100, pct));
                }
            }
            catch { }
        }

        private static string FormatTorrcPath(string p)
        {
            string clean = (p ?? "").Trim().Replace("\"", "");
            return "\"" + clean.Replace("\\", "\\\\") + "\"";
        }

        private string WriteTorrc(string torExePath, int socksPort, int httpPort, bool ignoreExitCountry = false)
        {
            string root = GetTorRootDir();
            string dataDir = Path.Combine(root, "data");
            Directory.CreateDirectory(dataDir);
            try
            {
                string lockFile = Path.Combine(dataDir, "lock");
                if (File.Exists(lockFile) && (torProcess == null || torProcess.HasExited))
                    File.Delete(lockFile);
            }
            catch { }
            string torDir = Path.GetDirectoryName(torExePath) ?? root;
            string parentDir = Directory.GetParent(torDir) != null ? Directory.GetParent(torDir).FullName : root;
            string geo4 = Path.Combine(parentDir, "data", "geoip");
            string geo6 = Path.Combine(parentDir, "data", "geoip6");
            if (!File.Exists(geo4)) geo4 = Path.Combine(torDir, "geoip");
            if (!File.Exists(geo6)) geo6 = Path.Combine(torDir, "geoip6");

            string[] loc = GetSelectedVpnLocation();
            string cc = ignoreExitCountry ? "" : loc[1].ToLowerInvariant();
            StringBuilder sb = new StringBuilder();
            sb.AppendLine("SocksPort 127.0.0.1:" + socksPort);
            sb.AppendLine("HTTPTunnelPort 127.0.0.1:" + httpPort);
            sb.AppendLine("DataDirectory " + FormatTorrcPath(dataDir));
            if (File.Exists(geo4)) sb.AppendLine("GeoIPFile " + FormatTorrcPath(geo4));
            if (File.Exists(geo6)) sb.AppendLine("GeoIPv6File " + FormatTorrcPath(geo6));
            if (Regex.IsMatch(cc, "^[a-z]{2}$"))
            {
                sb.AppendLine("ExitNodes {" + cc + "}");
                sb.AppendLine("StrictNodes 0");
            }
            if (chkVpnDnsGuard == null || chkVpnDnsGuard.Checked)
            {
                sb.AppendLine("AutomapHostsOnResolve 1");
            }
            sb.AppendLine("ClientUseIPv6 0");
            sb.AppendLine("SafeLogging 1");
            sb.AppendLine("AvoidDiskWrites 1");

            string torrcPath = Path.Combine(root, "torrc");
            File.WriteAllText(torrcPath, sb.ToString(), new UTF8Encoding(false));
            return torrcPath;
        }

        private string JsonEsc(string s)
        {
            if (string.IsNullOrEmpty(s)) return "";
            StringBuilder sb = new StringBuilder(s.Length + 8);
            for (int i = 0; i < s.Length; i++)
            {
                char ch = s[i];
                if (ch == '\\') sb.Append("\\\\");
                else if (ch == '"') sb.Append("\\\"");
                else if (ch == '\r') sb.Append("\\r");
                else if (ch == '\n') sb.Append("\\n");
                else if (ch == '\t') sb.Append("\\t");
                else if (ch < 32) sb.Append("\\u" + ((int)ch).ToString("x4"));
                else sb.Append(ch);
            }
            return sb.ToString();
        }

        private Dictionary<string, string> ParseQuerySimple(string query)
        {
            Dictionary<string, string> map = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
            if (string.IsNullOrEmpty(query)) return map;
            string q = query.StartsWith("?") ? query.Substring(1) : query;
            string[] pairs = q.Split(new char[] { '&' }, StringSplitOptions.RemoveEmptyEntries);
            for (int i = 0; i < pairs.Length; i++)
            {
                int eq = pairs[i].IndexOf('=');
                if (eq <= 0) continue;
                string k = Uri.UnescapeDataString(pairs[i].Substring(0, eq).Replace('+', ' ')).Trim();
                string v = Uri.UnescapeDataString(pairs[i].Substring(eq + 1).Replace('+', ' ')).Trim();
                if (!string.IsNullOrEmpty(k)) map[k] = v;
            }
            return map;
        }

        private string GetQueryVal(Dictionary<string, string> map, string key, string fallback)
        {
            string val;
            if (map != null && map.TryGetValue(key, out val) && !string.IsNullOrEmpty(val)) return val;
            return fallback;
        }

        private string GetSingBoxRootDir()
        {
            return GetSafeRuntimeRootDir("sing-box");
        }

        private string FindSingBoxExecutable()
        {
            string root = GetSingBoxRootDir();
            string ladSb = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "AdvancedNetworkMaster", "sing-box");
            string[] roots = new string[] { root, ladSb };
            for (int i = 0; i < roots.Length; i++)
            {
                try
                {
                    if (Directory.Exists(roots[i]))
                    {
                        string direct = Path.Combine(roots[i], "sing-box.exe");
                        if (File.Exists(direct)) return direct;
                        string[] sub = Directory.GetFiles(roots[i], "sing-box.exe", SearchOption.AllDirectories);
                        if (sub != null && sub.Length > 0) return sub[0];
                    }
                }
                catch { }
            }
            try
            {
                string pathEnv = Environment.GetEnvironmentVariable("PATH") ?? "";
                foreach (string dir in pathEnv.Split(';'))
                {
                    if (string.IsNullOrWhiteSpace(dir)) continue;
                    string cand = Path.Combine(dir.Trim(), "sing-box.exe");
                    if (File.Exists(cand)) return cand;
                }
            }
            catch { }
            return "";
        }

        private string ResolveLatestSingBoxZipUrl()
        {
            EnsureModernTls();
            try
            {
                HttpWebRequest r1 = (HttpWebRequest)WebRequest.Create("https://github.com/SagerNet/sing-box/releases/latest");
                r1.Timeout = 10000;
                r1.ReadWriteTimeout = 10000;
                r1.AllowAutoRedirect = true;
                r1.UserAgent = "AdvancedNetworkMaster/" + AppVersion;
                using (HttpWebResponse resp1 = (HttpWebResponse)r1.GetResponse())
                {
                    string finalUri = resp1.ResponseUri != null ? resp1.ResponseUri.AbsoluteUri : "";
                    Match tm = Regex.Match(finalUri, @"/releases/tag/v(\d+\.\d+\.\d+)(?:$|[/?#])", RegexOptions.IgnoreCase);
                    if (tm.Success)
                    {
                        string ver = tm.Groups[1].Value;
                        return "https://github.com/SagerNet/sing-box/releases/download/v" + ver + "/sing-box-" + ver + "-windows-amd64.zip";
                    }
                }
            }
            catch { }

            try
            {
                HttpWebRequest req = (HttpWebRequest)WebRequest.Create("https://api.github.com/repos/SagerNet/sing-box/releases/latest");
                req.Timeout = 10000;
                req.ReadWriteTimeout = 10000;
                req.UserAgent = "AdvancedNetworkMaster/" + AppVersion;
                req.Accept = "application/vnd.github+json";
                using (HttpWebResponse resp = (HttpWebResponse)req.GetResponse())
                using (StreamReader sr = new StreamReader(resp.GetResponseStream(), Encoding.UTF8))
                {
                    string json = sr.ReadToEnd();
                    MatchCollection mc = Regex.Matches(json, "\"browser_download_url\"\\s*:\\s*\"(https://github\\.com/SagerNet/sing-box/releases/download/[^\"]+?-windows-amd64\\.zip)\"");
                    foreach (Match m in mc)
                    {
                        string url = m.Groups[1].Value;
                        if (url.StartsWith("https://github.com/SagerNet/sing-box/releases/download/", StringComparison.OrdinalIgnoreCase) &&
                            Regex.IsMatch(url, "sing-box-[^/]+-windows-amd64\\.zip$", RegexOptions.IgnoreCase))
                        {
                            return url;
                        }
                    }
                }
            }
            catch { }

            return "https://github.com/SagerNet/sing-box/releases/download/v1.14.12/sing-box-1.14.12-windows-amd64.zip";
        }

        private async Task<string> DownloadAndExtractSingBoxAsync(CancellationToken ct)
        {
            string root = GetSingBoxRootDir();
            Directory.CreateDirectory(root);
            string archive = Path.Combine(root, "sing-box.zip");

            SetTorStatus(isEn ? "Checking latest sing-box release..." : "Пошук останньої версії sing-box...", 5);
            string url = await Task.Run(() => ResolveLatestSingBoxZipUrl());
            if (string.IsNullOrEmpty(url))
                throw new Exception(isEn ? "Unable to resolve official sing-box download URL." : "Не вдалося отримати офіційне посилання sing-box.");

            SetTorStatus(isEn ? "Downloading sing-box..." : "Завантаження sing-box...", 12);
            await Task.Run(() =>
            {
                EnsureModernTls();
                HttpWebRequest req = (HttpWebRequest)WebRequest.Create(url);
                req.Timeout = 25000;
                req.ReadWriteTimeout = 25000;
                req.UserAgent = "AdvancedNetworkMaster/" + AppVersion;
                using (ct.Register(() => { try { req.Abort(); } catch { } }))
                using (HttpWebResponse resp = (HttpWebResponse)req.GetResponse())
                using (Stream st = resp.GetResponseStream())
                using (FileStream fs = new FileStream(archive, FileMode.Create, FileAccess.Write, FileShare.None))
                {
                    long total = resp.ContentLength;
                    byte[] buf = new byte[65536];
                    long done = 0;
                    int n;
                    int lastPct = -1;
                    while ((n = st.Read(buf, 0, buf.Length)) > 0)
                    {
                        if (ct.IsCancellationRequested) break;
                        fs.Write(buf, 0, n);
                        done += n;
                        if (total > 0)
                        {
                            int pct = 12 + (int)Math.Min(48, (done * 48L) / total);
                            if (pct != lastPct)
                            {
                                lastPct = pct;
                                string mb = (done / 1048576.0).ToString("0.0") + " / " + (total / 1048576.0).ToString("0.0") + " MB";
                                SetTorStatus((isEn ? "Downloading sing-box: " : "Завантаження sing-box: ") + mb, pct);
                            }
                        }
                    }
                }
            });
            if (ct.IsCancellationRequested) return "";

            SetTorStatus(isEn ? "Extracting sing-box..." : "Розпакування sing-box...", 65);
            await Task.Run(() =>
            {
                bool extracted = false;
                string lastExtractErr = "";
                try
                {
                    ProcessStartInfo psi = new ProcessStartInfo("tar.exe", "-xf \"" + archive + "\" -C \"" + root + "\"")
                    {
                        CreateNoWindow = true,
                        UseShellExecute = false,
                        RedirectStandardError = true
                    };
                    using (Process p = Process.Start(psi))
                    {
                        string err = p.StandardError.ReadToEnd();
                        p.WaitForExit(45000);
                        if (p.ExitCode == 0) extracted = true;
                        else lastExtractErr = "tar.exe: " + err;
                    }
                }
                catch (Exception ex) { lastExtractErr = ex.Message; }

                if (!extracted)
                {
                    int psEc;
                    string psCmd = "Expand-Archive -LiteralPath '" + SanitizePsSingle(archive) + "' -DestinationPath '" + SanitizePsSingle(root) + "' -Force";
                    string psOut = RunPowerShellEncoded(psCmd, 45000, out psEc);
                    if (psEc != 0) throw new Exception("Extract failed: " + lastExtractErr + " / " + (psOut ?? ""));
                }
                try { File.Delete(archive); } catch { }
            });

            string foundExe = FindSingBoxExecutable();
            if (string.IsNullOrEmpty(foundExe))
                throw new Exception(isEn ? "sing-box.exe was not found after extraction." : "sing-box.exe не знайдено після розпакування.");
            return foundExe;
        }

        private string BuildSingBoxConfigFromUri(string proto, string rawUri, bool dnsGuard, out string error, int listenPort = 10808)
        {
            error = "";
            string t = (rawUri ?? "").Trim();
            if (string.IsNullOrEmpty(t))
            {
                error = isEn ? "Paste a server URI first." : "Спершу вставте посилання сервера.";
                return "";
            }
            string normalized = t;
            if (proto == "vless")
            {
                if (!Regex.IsMatch(t, "^vless://", RegexOptions.IgnoreCase)) { error = isEn ? "URI must start with vless://" : "Посилання має починатися з vless://"; return ""; }
                normalized = Regex.Replace(t, "^vless://", "https://", RegexOptions.IgnoreCase);
            }
            else if (proto == "hysteria2")
            {
                if (!Regex.IsMatch(t, "^(hysteria2|hy2)://", RegexOptions.IgnoreCase)) { error = isEn ? "URI must start with hysteria2:// or hy2://" : "Посилання має починатися з hysteria2:// або hy2://"; return ""; }
                normalized = Regex.Replace(t, "^(hysteria2|hy2)://", "https://", RegexOptions.IgnoreCase);
            }
            else if (proto == "tuic")
            {
                if (!Regex.IsMatch(t, "^tuic://", RegexOptions.IgnoreCase)) { error = isEn ? "URI must start with tuic://" : "Посилання має починатися з tuic://"; return ""; }
                normalized = Regex.Replace(t, "^tuic://", "https://", RegexOptions.IgnoreCase);
            }
            else
            {
                error = "Unsupported protocol";
                return "";
            }

            Uri u;
            if (!Uri.TryCreate(normalized, UriKind.Absolute, out u))
            {
                error = isEn ? "Invalid URI syntax." : "Невірний синтаксис посилання.";
                return "";
            }
            string host = (u.Host ?? "").Trim().Trim('[', ']');
            if (string.IsNullOrEmpty(host) || !Regex.IsMatch(host, "^[a-zA-Z0-9._:\\-\\[\\]]{1,253}$"))
            {
                error = isEn ? "Invalid server host." : "Невірна адреса сервера.";
                return "";
            }
            int port = (u.IsDefaultPort || u.Port <= 0 || u.Port > 65535) ? 443 : u.Port;
            string userInfo = u.UserInfo ?? "";
            int colon = userInfo.IndexOf(':');
            string userPart = Uri.UnescapeDataString(colon >= 0 ? userInfo.Substring(0, colon) : userInfo).Trim();
            string passPart = colon >= 0 ? Uri.UnescapeDataString(userInfo.Substring(colon + 1)).Trim() : "";
            Dictionary<string, string> q = ParseQuerySimple(u.Query);

            string outboundJson = "";
            if (proto == "vless")
            {
                if (string.IsNullOrEmpty(userPart)) { error = isEn ? "VLESS UUID is required." : "Потрібен UUID для VLESS."; return ""; }
                string sni = GetQueryVal(q, "sni", "www.microsoft.com");
                string pbk = GetQueryVal(q, "pbk", "");
                string sid = GetQueryVal(q, "sid", "");
                if (!Regex.IsMatch(sid, "^[a-fA-F0-9]{0,16}$")) sid = "";
                string fp = GetQueryVal(q, "fp", "chrome").ToLowerInvariant();
                if (fp != "chrome" && fp != "firefox" && fp != "safari" && fp != "edge" && fp != "randomized") fp = "chrome";
                string flow = GetQueryVal(q, "flow", "xtls-rprx-vision");
                if (string.IsNullOrEmpty(pbk)) { error = isEn ? "Reality public key (pbk) is required." : "Потрібен параметр pbk (public key) для Reality."; return ""; }
                outboundJson =
                    "{\n" +
                    "      \"type\": \"vless\",\n" +
                    "      \"tag\": \"proxy\",\n" +
                    "      \"server\": \"" + JsonEsc(host) + "\",\n" +
                    "      \"server_port\": " + port + ",\n" +
                    "      \"uuid\": \"" + JsonEsc(userPart) + "\",\n" +
                    "      \"flow\": \"" + JsonEsc(flow) + "\",\n" +
                    "      \"tls\": {\n" +
                    "        \"enabled\": true,\n" +
                    "        \"server_name\": \"" + JsonEsc(sni) + "\",\n" +
                    "        \"utls\": { \"enabled\": true, \"fingerprint\": \"" + JsonEsc(fp) + "\" },\n" +
                    "        \"reality\": { \"enabled\": true, \"public_key\": \"" + JsonEsc(pbk) + "\", \"short_id\": \"" + JsonEsc(sid) + "\" }\n" +
                    "      }\n" +
                    "    }";
            }
            else if (proto == "hysteria2")
            {
                string pwd = string.IsNullOrEmpty(passPart) ? userPart : (userPart + ":" + passPart);
                if (string.IsNullOrEmpty(pwd)) { error = isEn ? "Hysteria 2 password is required." : "Потрібен пароль для Hysteria 2."; return ""; }
                string sni = GetQueryVal(q, "sni", host);
                string obfs = GetQueryVal(q, "obfs", "").ToLowerInvariant();
                string obfsPwd = GetQueryVal(q, "obfs-password", "");
                bool insecure = GetQueryVal(q, "insecure", "0") == "1";
                string obfsLine = (obfs == "salamander" && !string.IsNullOrEmpty(obfsPwd))
                    ? "      \"obfs\": { \"type\": \"salamander\", \"password\": \"" + JsonEsc(obfsPwd) + "\" },\n"
                    : "";
                outboundJson =
                    "{\n" +
                    "      \"type\": \"hysteria2\",\n" +
                    "      \"tag\": \"proxy\",\n" +
                    "      \"server\": \"" + JsonEsc(host) + "\",\n" +
                    "      \"server_port\": " + port + ",\n" +
                    "      \"password\": \"" + JsonEsc(pwd) + "\",\n" +
                    obfsLine +
                    "      \"tls\": { \"enabled\": true, \"server_name\": \"" + JsonEsc(sni) + "\", \"min_version\": \"1.3\", \"insecure\": " + (insecure ? "true" : "false") + ", \"alpn\": [\"h3\"] }\n" +
                    "    }";
            }
            else
            {
                if (string.IsNullOrEmpty(userPart) || string.IsNullOrEmpty(passPart)) { error = isEn ? "TUIC requires uuid:password in URI." : "Для TUIC потрібні uuid:password у посиланні."; return ""; }
                string sni = GetQueryVal(q, "sni", host);
                string cc = GetQueryVal(q, "congestion_control", "bbr").ToLowerInvariant();
                if (cc != "bbr" && cc != "cubic" && cc != "new_reno") cc = "bbr";
                string udp = GetQueryVal(q, "udp_relay_mode", "native").ToLowerInvariant();
                if (udp != "native" && udp != "quic") udp = "native";
                string alpn = GetQueryVal(q, "alpn", "h3");
                bool insecure = GetQueryVal(q, "allow_insecure", "0") == "1" || GetQueryVal(q, "insecure", "0") == "1";
                outboundJson =
                    "{\n" +
                    "      \"type\": \"tuic\",\n" +
                    "      \"tag\": \"proxy\",\n" +
                    "      \"server\": \"" + JsonEsc(host) + "\",\n" +
                    "      \"server_port\": " + port + ",\n" +
                    "      \"uuid\": \"" + JsonEsc(userPart) + "\",\n" +
                    "      \"password\": \"" + JsonEsc(passPart) + "\",\n" +
                    "      \"congestion_control\": \"" + JsonEsc(cc) + "\",\n" +
                    "      \"udp_relay_mode\": \"" + JsonEsc(udp) + "\",\n" +
                    "      \"zero_rtt_handshake\": false,\n" +
                    "      \"heartbeat\": \"10s\",\n" +
                    "      \"tls\": { \"enabled\": true, \"server_name\": \"" + JsonEsc(sni) + "\", \"min_version\": \"1.3\", \"insecure\": " + (insecure ? "true" : "false") + ", \"alpn\": [\"" + JsonEsc(alpn) + "\"] }\n" +
                    "    }";
            }

            string dnsBlock = dnsGuard
                ? "  \"dns\": { \"servers\": [ { \"type\": \"https\", \"tag\": \"remote-cf\", \"server\": \"1.1.1.1\", \"server_port\": 443, \"detour\": \"proxy\" }, { \"type\": \"https\", \"tag\": \"remote-q9\", \"server\": \"9.9.9.9\", \"server_port\": 443, \"detour\": \"proxy\" } ], \"strategy\": \"prefer_ipv4\", \"final\": \"remote-cf\" },\n"
                : "";
            int lp = listenPort > 1024 && listenPort < 65536 ? listenPort : 10808;
            return
                "{\n" +
                "  \"log\": { \"level\": \"warn\" },\n" +
                dnsBlock +
                "  \"inbounds\": [ { \"type\": \"mixed\", \"tag\": \"mixed-in\", \"listen\": \"127.0.0.1\", \"listen_port\": " + lp + " } ],\n" +
                "  \"outbounds\": [\n" +
                "    " + outboundJson + ",\n" +
                "    { \"type\": \"direct\", \"tag\": \"direct\" }\n" +
                "  ],\n" +
                "  \"route\": { \"final\": \"proxy\", \"rules\": [ { \"action\": \"sniff\" }, { \"ip_is_private\": true, \"outbound\": \"direct\" } ] }\n" +
                "}";
        }

        private bool IsLocalTcpPortOpen(int port, int timeoutMs)
        {
            try
            {
                using (TcpClient tc = new TcpClient())
                {
                    IAsyncResult ar = tc.BeginConnect("127.0.0.1", port, null, null);
                    bool ok = ar.AsyncWaitHandle.WaitOne(timeoutMs);
                    if (!ok) return false;
                    tc.EndConnect(ar);
                    return true;
                }
            }
            catch { return false; }
        }

        private void ApplyWindowsSystemProxy(bool enable, string hostPort)
        {
            const string regPath = @"Software\Microsoft\Windows\CurrentVersion\Internet Settings";
            string target = string.IsNullOrEmpty(hostPort) ? "127.0.0.1:9080" : hostPort;
            try
            {
                using (RegistryKey key = Registry.CurrentUser.OpenSubKey(regPath, true))
                {
                    if (key == null) return;
                    if (enable)
                    {
                        if (!torProxyApplied)
                        {
                            object pe = key.GetValue("ProxyEnable", 0);
                            savedProxyEnable = pe != null ? Convert.ToInt32(pe) : 0;
                            savedProxyServer = key.GetValue("ProxyServer", null) as string;
                            savedProxyOverride = key.GetValue("ProxyOverride", null) as string;
                        }
                        key.SetValue("ProxyEnable", 1, RegistryValueKind.DWord);
                        key.SetValue("ProxyServer", target, RegistryValueKind.String);
                        key.SetValue("ProxyOverride", "<local>;localhost;127.0.0.1;192.168.*;10.*;172.16.*;172.17.*;172.18.*;172.19.*;172.20.*;172.21.*;172.22.*;172.23.*;172.24.*;172.25.*;172.26.*;172.27.*;172.28.*;172.29.*;172.30.*;172.31.*", RegistryValueKind.String);
                        torProxyApplied = true;
                    }
                    else if (torProxyApplied)
                    {
                        key.SetValue("ProxyEnable", savedProxyEnable, RegistryValueKind.DWord);
                        if (savedProxyServer != null) key.SetValue("ProxyServer", savedProxyServer, RegistryValueKind.String);
                        else key.DeleteValue("ProxyServer", false);
                        if (savedProxyOverride != null) key.SetValue("ProxyOverride", savedProxyOverride, RegistryValueKind.String);
                        else key.DeleteValue("ProxyOverride", false);
                        torProxyApplied = false;
                    }
                }
                InternetSetOption(IntPtr.Zero, 39, IntPtr.Zero, 0);
                InternetSetOption(IntPtr.Zero, 37, IntPtr.Zero, 0);
            }
            catch { }
        }

        private void KillLocalTunnelProcessesOnly()
        {
            if (torProcess != null)
            {
                try
                {
                    if (!torProcess.HasExited) torProcess.Kill();
                    torProcess.WaitForExit(1500);
                }
                catch { }
                try { torProcess.Dispose(); } catch { }
                torProcess = null;
            }
            if (singBoxProcess != null)
            {
                try
                {
                    if (!singBoxProcess.HasExited) singBoxProcess.Kill();
                    singBoxProcess.WaitForExit(1500);
                }
                catch { }
                try { singBoxProcess.Dispose(); } catch { }
                singBoxProcess = null;
            }
        }

        private void StopTorAndRestoreProxy()
        {
            if (torCts != null)
            {
                try { torCts.Cancel(); torCts.Dispose(); } catch { }
                torCts = null;
            }
            KillLocalTunnelProcessesOnly();
            ApplyWindowsSystemProxy(false, "");
            torConnected = false;
            torConnecting = false;
            tunnelSplitOnly = false;
            singBoxConnected = false;
            singBoxConnecting = false;
            activeHttpPort = splitHttpPort > 0 ? splitHttpPort : 9080;
            activeSocksPort = splitSocksPort > 0 ? splitSocksPort : 9050;
            activeProxyPort = activeHttpPort;
        }

        private bool IsAnyVpnActive()
        {
            return torConnected || singBoxConnected || osVpnConnected;
        }

        private async Task ToggleVpnOrTorAsync()
        {
            if (torConnecting || singBoxConnecting || osVpnConnecting) return;
            if (IsAnyVpnActive()) await DisconnectVpnOrTorAsync();
            else await ConnectVpnOrTorAsync();
        }

        private async Task ConnectVpnOrTorAsync()
        {
            if (vpnProtocol == "tor") await ConnectTorAsync();
            else if (IsSingBoxProto(vpnProtocol)) await ConnectSingBoxAsync();
            else await ConnectFullTunnelVpnAsync();
        }

        private async Task EnableMaxSecurityAsync()
        {
            if (torConnecting || singBoxConnecting || osVpnConnecting) return;
            lastTunnelError = "";
            if (chkVpnDnsGuard != null) chkVpnDnsGuard.Checked = true;
            if (chkVpnKillSwitch != null) chkVpnKillSwitch.Checked = true;
            autoRollbackVpn = true;
            if (chkAutoRollbackVpn != null) chkAutoRollbackVpn.Checked = true;
            hideLocalIdentity = true;

            string uriTxt = txtVpnUri != null ? txtVpnUri.Text.Trim() : "";
            string sbErr;
            bool hasValidUri = false;
            if (!string.IsNullOrEmpty(uriTxt))
            {
                string detectedProto = "";
                if (Regex.IsMatch(uriTxt, "^vless://", RegexOptions.IgnoreCase)) detectedProto = "vless";
                else if (Regex.IsMatch(uriTxt, "^(hysteria2|hy2)://", RegexOptions.IgnoreCase)) detectedProto = "hysteria2";
                else if (Regex.IsMatch(uriTxt, "^tuic://", RegexOptions.IgnoreCase)) detectedProto = "tuic";
                if (!string.IsNullOrEmpty(detectedProto) && !string.IsNullOrEmpty(BuildSingBoxConfigFromUri(detectedProto, uriTxt, true, out sbErr)))
                {
                    vpnProtocol = detectedProto;
                    hasValidUri = true;
                }
            }
            if (!hasValidUri)
            {
                vpnProtocol = "tor";
            }
            if (cmbVpnProto != null) cmbVpnProto.SelectedIndex = GetVpnProtocolIndex(vpnProtocol);
            ApplyVpnConnectLabels();
            UpdatePrivacyAndVpnButtons();
            UpdateDisplayedIpLabels();
            RefreshTopology();
            RefreshVpnScript();
            SaveSettings();

            if (btnVpnMaxSec != null) btnVpnMaxSec.Enabled = false;
            try
            {
                if (hasValidUri) await ConnectSingBoxAsync(true);
                else await ConnectTorAsync(true);
            }
            finally
            {
                if (!IsDisposed && btnVpnMaxSec != null) btnVpnMaxSec.Enabled = true;
            }
            if (IsDisposed || !IsHandleCreated) return;

            if (torConnected || singBoxConnected)
            {
                await RunVpnSecurityAuditAsync(false);
            }
            else
            {
                string reason = string.IsNullOrEmpty(lastTunnelError)
                    ? (isEn ? "Tunnel did not complete startup (check firewall/antivirus or internet connection)." : "Тунель не зміг завершити запуск (перевірте брандмауер/антивірус або підключення до інтернету).")
                    : lastTunnelError;
                MessageBox.Show(
                    (isEn
                        ? "Max Security enabled DNS Guard, Kill Switch and Hide IP, but the encrypted tunnel failed to start:\r\n\r\n"
                        : "Максимальний захист увімкнув захист DNS, Kill Switch і приховування IP, але шифрований тунель не вдалося запустити:\r\n\r\n") +
                    reason +
                    (isEn
                        ? "\r\n\r\nTip: ensure Windows Firewall / antivirus allows tor.exe or switch exit country to Auto and try again."
                        : "\r\n\r\nПорада: переконайтеся, що брандмауер/антивірус не блокує tor.exe, або оберіть країну «Авто (Auto)» і повторіть спробу."),
                    AppName + " — " + (isEn ? "Max Security" : "Макс. захист"),
                    MessageBoxButtons.OK,
                    MessageBoxIcon.Warning);
            }
        }

        private async Task ConnectSingBoxAsync(bool applySystemProxy = true)
        {
            string uriTxt = txtVpnUri != null ? txtVpnUri.Text.Trim() : "";
            bool dnsG = chkVpnDnsGuard == null || chkVpnDnsGuard.Checked;
            int listenPort = FindAvailableTcpPort(10808);
            string errMsg;
            string cfgJson = BuildSingBoxConfigFromUri(vpnProtocol, uriTxt, dnsG, out errMsg, listenPort);
            if (string.IsNullOrEmpty(cfgJson))
            {
                lastTunnelError = errMsg;
                MessageBox.Show(errMsg, AppName, MessageBoxButtons.OK, MessageBoxIcon.Warning);
                return;
            }

            StopTorAndRestoreProxy();
            lastTunnelError = "";
            singBoxConnecting = true;
            torCts = new CancellationTokenSource();
            CancellationToken ct = torCts.Token;
            btnVpnConnect.Enabled = false;
            ApplyVpnConnectLabels();
            if (prgVpnTor != null) { prgVpnTor.Value = 4; prgVpnTor.Visible = true; }

            try
            {
                string sbExe = FindSingBoxExecutable();
                if (string.IsNullOrEmpty(sbExe))
                {
                    sbExe = await DownloadAndExtractSingBoxAsync(ct);
                }
                if (ct.IsCancellationRequested || IsDisposed || string.IsNullOrEmpty(sbExe)) return;

                string root = GetSingBoxRootDir();
                Directory.CreateDirectory(root);
                string cfgPath = Path.Combine(root, "config.json");
                File.WriteAllText(cfgPath, cfgJson, new UTF8Encoding(false));

                SetTorStatus((isEn ? "Starting sing-box (" : "Запуск sing-box (") + vpnProtocol.ToUpperInvariant() + ")...", 78);
                bool ready = false;
                StringBuilder errBuf = new StringBuilder();
                object errLock = new object();
                await Task.Run(() =>
                {
                    ProcessStartInfo psi = new ProcessStartInfo(sbExe, "run -c \"" + cfgPath + "\"")
                    {
                        CreateNoWindow = true,
                        UseShellExecute = false,
                        RedirectStandardOutput = true,
                        RedirectStandardError = true,
                        WorkingDirectory = Path.GetDirectoryName(sbExe) ?? root
                    };
                    Process proc = new Process();
                    proc.StartInfo = psi;
                    proc.OutputDataReceived += (s, ev) =>
                    {
                        if (string.IsNullOrEmpty(ev.Data)) return;
                        if (ev.Data.IndexOf("FATAL", StringComparison.OrdinalIgnoreCase) >= 0 || ev.Data.IndexOf("ERROR", StringComparison.OrdinalIgnoreCase) >= 0)
                        {
                            lock (errLock) { if (errBuf.Length < 1200) errBuf.AppendLine(ev.Data); }
                        }
                    };
                    proc.ErrorDataReceived += (s, ev) =>
                    {
                        if (string.IsNullOrEmpty(ev.Data)) return;
                        lock (errLock) { if (errBuf.Length < 1200) errBuf.AppendLine(ev.Data); }
                    };
                    proc.Start();
                    singBoxProcess = proc;
                    proc.BeginOutputReadLine();
                    proc.BeginErrorReadLine();

                    DateTime deadline = DateTime.UtcNow.AddSeconds(15);
                    while (!ct.IsCancellationRequested && DateTime.UtcNow < deadline && !proc.HasExited)
                    {
                        if (IsLocalTcpPortOpen(listenPort, 350)) { ready = true; break; }
                        Thread.Sleep(220);
                    }
                    if (proc.HasExited)
                    {
                        try { proc.WaitForExit(1000); } catch { }
                    }
                });

                string lastErr = "";
                lock (errLock) { lastErr = errBuf.ToString().Trim(); }
                if (ct.IsCancellationRequested || IsDisposed) { StopTorAndRestoreProxy(); return; }
                if (!ready)
                {
                    StopTorAndRestoreProxy();
                    lastTunnelError = string.IsNullOrEmpty(lastErr) ? ("port " + listenPort + " not ready") : lastErr;
                    SetTorStatus((isEn ? "sing-box failed: " : "Помилка запуску sing-box: ") + lastTunnelError, 0);
                    MessageBox.Show(
                        (isEn
                            ? "Could not start " + vpnProtocol.ToUpperInvariant() + " tunnel (sing-box):\r\n\r\n" + lastTunnelError
                            : "Не вдалося запустити тунель " + vpnProtocol.ToUpperInvariant() + " (sing-box):\r\n\r\n" + lastTunnelError),
                        AppName, MessageBoxButtons.OK, MessageBoxIcon.Warning);
                    return;
                }

                activeHttpPort = listenPort;
                activeSocksPort = listenPort;
                activeProxyPort = listenPort;
                splitHttpPort = listenPort;
                splitSocksPort = listenPort;
                if (numVpnAppHttpPort != null) numVpnAppHttpPort.Value = Math.Max(1, Math.Min(65535, listenPort));
                if (numVpnAppSocksPort != null) numVpnAppSocksPort.Value = Math.Max(1, Math.Min(65535, listenPort));
                tunnelSplitOnly = !applySystemProxy;
                if (applySystemProxy) ApplyWindowsSystemProxy(true, "127.0.0.1:" + listenPort);
                singBoxConnected = true;
                singBoxConnecting = false;
                vpnRouteEnabled = applySystemProxy;
                if (chkVpnRouteFlag != null) chkVpnRouteFlag.Checked = applySystemProxy;
                if (prgVpnTor != null) prgVpnTor.Visible = false;
                UpdatePrivacyAndVpnButtons();
                UpdateVpnAppsStatusLabel();
                RefreshVpnScript();
                RefreshVpnAppsScript();
                RefreshTopology();
                if (lblVpnState != null)
                    lblVpnState.Text = vpnProtocol.ToUpperInvariant() + (applySystemProxy
                        ? ((isEn ? " connected (127.0.0.1:" : " підключено (127.0.0.1:") + listenPort + ")")
                        : ((isEn ? " ready for selected apps only (127.0.0.1:" : " готовий тільки для обраних програм (127.0.0.1:") + listenPort + ")"));
                if (applySystemProxy) await CheckExternalIpAsync();
            }
            catch (Exception ex)
            {
                StopTorAndRestoreProxy();
                lastTunnelError = ex.Message;
                if (!IsDisposed)
                {
                    SetTorStatus((isEn ? "sing-box error: " : "Помилка sing-box: ") + ex.Message, 0);
                    MessageBox.Show((isEn ? "sing-box error: " : "Помилка sing-box: ") + ex.Message, AppName, MessageBoxButtons.OK, MessageBoxIcon.Warning);
                }
            }
            finally
            {
                singBoxConnecting = false;
                if (!IsDisposed)
                {
                    if (btnVpnConnect != null) btnVpnConnect.Enabled = true;
                    ApplyVpnConnectLabels();
                }
            }
        }

        private string FetchPlainIp(int proxyPort, int timeoutMs)
        {
            string[] endpoints = new string[] { "https://api.ipify.org", "https://icanhazip.com" };
            for (int i = 0; i < endpoints.Length; i++)
            {
                try
                {
                    HttpWebRequest req = (HttpWebRequest)WebRequest.Create(endpoints[i]);
                    req.Proxy = proxyPort > 0 ? new WebProxy("127.0.0.1", proxyPort) : null;
                    req.Timeout = timeoutMs;
                    req.ReadWriteTimeout = timeoutMs;
                    req.UserAgent = "AdvancedNetworkMaster/" + AppVersion;
                    using (HttpWebResponse resp = (HttpWebResponse)req.GetResponse())
                    using (StreamReader sr = new StreamReader(resp.GetResponseStream(), Encoding.UTF8))
                    {
                        string ip = (sr.ReadToEnd() ?? "").Trim();
                        if (!string.IsNullOrEmpty(ip) && ip.Length <= 45) return ip;
                    }
                }
                catch { }
            }
            return "";
        }

        private async Task RunVpnSecurityAuditAsync(bool offerMaxSecPrompt = true)
        {
            if (btnVpnTest != null) btnVpnTest.Enabled = false;
            if (lblVpnState != null) lblVpnState.Text = isEn ? "Running security & anonymity test..." : "Виконується тест безпеки та анонімності...";
            bool localTunnelActive = torConnected || singBoxConnected;
            bool osVpnNow = osVpnConnected;
            int pPort = activeProxyPort;
            bool isTorNow = torConnected;
            bool dnsChecked = chkVpnDnsGuard != null && chkVpnDnsGuard.Checked;
            bool ksChecked = chkVpnKillSwitch != null && chkVpnKillSwitch.Checked;
            bool hideOn = hideLocalIdentity;
            string beforeIpSnapshot = preVpnExternalIp ?? "";

            StringBuilder report = new StringBuilder();
            int score = 0;

            await Task.Run(() =>
            {
                EnsureModernTls();
                string directIp = "";
                string tunnelIp = "";
                bool torApiConfirmed = false;
                bool localPortOpen = false;
                bool osAdapterUp = false;
                int regProxyEnable = 0;
                string regProxyServer = "";

                directIp = FetchPlainIp(0, 6000);

                if (localTunnelActive)
                {
                    localPortOpen = IsLocalTcpPortOpen(pPort, 800);
                    if (isTorNow)
                    {
                        try
                        {
                            HttpWebRequest rt = (HttpWebRequest)WebRequest.Create("https://check.torproject.org/api/ip");
                            rt.Proxy = new WebProxy("127.0.0.1", pPort);
                            rt.Timeout = 14000;
                            rt.ReadWriteTimeout = 14000;
                            rt.UserAgent = "AdvancedNetworkMaster/" + AppVersion;
                            using (HttpWebResponse resp = (HttpWebResponse)rt.GetResponse())
                            using (StreamReader sr = new StreamReader(resp.GetResponseStream(), Encoding.UTF8))
                            {
                                string body = sr.ReadToEnd() ?? "";
                                torApiConfirmed = body.IndexOf("\"IsTor\":true", StringComparison.OrdinalIgnoreCase) >= 0;
                                string parsedIp = JsonGetString(body, "IP");
                                if (!string.IsNullOrEmpty(parsedIp)) tunnelIp = parsedIp.Trim();
                            }
                        }
                        catch { torApiConfirmed = false; }
                    }

                    if (string.IsNullOrEmpty(tunnelIp))
                    {
                        tunnelIp = FetchPlainIp(pPort, 12000);
                    }
                }
                else if (osVpnNow)
                {
                    try
                    {
                        foreach (NetworkInterface ni in NetworkInterface.GetAllNetworkInterfaces())
                        {
                            if (ni.OperationalStatus == OperationalStatus.Up &&
                                (ni.NetworkInterfaceType == NetworkInterfaceType.Ppp ||
                                 ni.NetworkInterfaceType == NetworkInterfaceType.Tunnel ||
                                 ni.Name.IndexOf("VPN", StringComparison.OrdinalIgnoreCase) >= 0))
                            {
                                osAdapterUp = true;
                                break;
                            }
                        }
                    }
                    catch { }
                }

                try
                {
                    using (RegistryKey key = Registry.CurrentUser.OpenSubKey(@"Software\Microsoft\Windows\CurrentVersion\Internet Settings", false))
                    {
                        if (key != null)
                        {
                            object pe = key.GetValue("ProxyEnable", 0);
                            regProxyEnable = pe != null ? Convert.ToInt32(pe) : 0;
                            regProxyServer = Convert.ToString(key.GetValue("ProxyServer", ""));
                        }
                    }
                }
                catch { }

                string dispDirect = hideOn ? "•••.•••.•••.•••" : (string.IsNullOrEmpty(directIp) ? "—" : directIp);
                string dispTunnel = hideOn ? "•••.•••.•••.•••" : (string.IsNullOrEmpty(tunnelIp) ? "—" : tunnelIp);

                report.AppendLine(isEn ? "Security & Anonymity Audit" : "Аудит безпеки та анонімності");
                report.AppendLine("----------------------------------");
                if (localTunnelActive && !string.IsNullOrEmpty(tunnelIp) && (string.IsNullOrEmpty(directIp) || !string.Equals(directIp, tunnelIp, StringComparison.OrdinalIgnoreCase)))
                {
                    score += 35;
                    report.AppendLine((isEn ? "[PASS] IP masked by tunnel: " : "[ОК] IP приховано тунелем: ") + dispDirect + " -> " + dispTunnel);
                }
                else if (osVpnNow && osAdapterUp)
                {
                    bool ipChanged = !string.IsNullOrEmpty(beforeIpSnapshot) && beforeIpSnapshot != "—" && !string.IsNullOrEmpty(directIp) && !string.Equals(beforeIpSnapshot, directIp, StringComparison.OrdinalIgnoreCase);
                    score += ipChanged ? 35 : 25;
                    report.AppendLine(isEn ? "[PASS] System Windows VPN tunnel is active." : "[ОК] Системний VPN-тунель Windows активний.");
                }
                else if (localTunnelActive)
                {
                    report.AppendLine((isEn ? "[FAIL] IP unchanged or unreachable (" : "[ПОМИЛКА] IP не змінився або недоступний (") + dispDirect + " / " + dispTunnel + ")");
                }
                else
                {
                    report.AppendLine((isEn ? "[WARN] No VPN/Tor tunnel active. Direct IP: " : "[УВАГА] VPN/Tor-тунель не активний. Прямий IP: ") + dispDirect);
                }

                if (localTunnelActive && localPortOpen) { score += 15; report.AppendLine((isEn ? "[PASS] Local encrypted proxy 127.0.0.1:" : "[ОК] Локальний шифрований проксі 127.0.0.1:") + pPort + (isEn ? " is listening." : " активний.")); }
                else if (osVpnNow && osAdapterUp) { score += 15; report.AppendLine(isEn ? "[PASS] OS VPN network adapter is up." : "[ОК] Мережевий адаптер системного VPN активний."); }
                else if (localTunnelActive) report.AppendLine((isEn ? "[FAIL] Local proxy port 127.0.0.1:" : "[ПОМИЛКА] Локальний порт проксі 127.0.0.1:") + pPort + (isEn ? " is closed." : " закритий."));
                else report.AppendLine(isEn ? "[INFO] Local tunnel port check skipped (disconnected)." : "[ІНФО] Перевірку локального порту пропущено (не підключено).");

                if (isTorNow)
                {
                    if (torApiConfirmed) { score += 20; report.AppendLine(isEn ? "[PASS] Tor multi-hop active (AES-256-CTR + Curve25519/ntor, IsTor=true)." : "[ОК] Багатошаровий Tor активний (AES-256-CTR + Curve25519/ntor, IsTor=true)."); }
                    else if (!string.IsNullOrEmpty(tunnelIp) && !string.Equals(directIp, tunnelIp, StringComparison.OrdinalIgnoreCase))
                    {
                        score += 15;
                        report.AppendLine(isEn ? "[PASS] Tor encrypted exit active (IP verified through Tor proxy)." : "[ОК] Шифрований вихід Tor активний (IP підтверджено через проксі).");
                    }
                    else report.AppendLine(isEn ? "[WARN] check.torproject.org could not confirm Tor exit." : "[УВАГА] check.torproject.org не підтвердив вихід через Tor.");
                }
                else if (localTunnelActive)
                {
                    score += 20;
                    report.AppendLine((isEn ? "[PASS] Anti-DPI protocol active (TLS 1.3): " : "[ОК] Протокол анти-DPI активний (TLS 1.3): ") + vpnProtocol.ToUpperInvariant());
                }
                else if (osVpnNow && osAdapterUp)
                {
                    score += 20;
                    report.AppendLine(isEn ? "[PASS] Full-tunnel OS VPN encryption active." : "[ОК] Шифрування повного системного VPN активне.");
                }
                else
                {
                    report.AppendLine((isEn ? "[INFO] Selected protocol: " : "[ІНФО] Обраний протокол: ") + vpnProtocol.ToUpperInvariant());
                }

                if (regProxyEnable == 1 && !string.IsNullOrEmpty(regProxyServer)) { score += 10; report.AppendLine((isEn ? "[PASS] Windows system proxy: ON (" : "[ОК] Системний проксі Windows: УВІМК (") + regProxyServer + ")"); }
                else if (osVpnNow && osAdapterUp) { score += 10; report.AppendLine(isEn ? "[PASS] System full-tunnel routing: ON (OS VPN)" : "[ОК] Системна маршрутизація всього трафіку: УВІМК (OS VPN)"); }
                else report.AppendLine(isEn ? "[INFO] Windows system proxy: OFF" : "[ІНФО] Системний проксі Windows: ВИМК");

                if (dnsChecked) { score += 10; report.AppendLine(isEn ? "[PASS] DNS leak protection enabled (DoH 1.1.1.1 / 9.9.9.9)." : "[ОК] Захист від витоку DNS увімкнено (DoH 1.1.1.1 / 9.9.9.9)."); }
                else report.AppendLine(isEn ? "[WARN] DNS leak protection disabled." : "[УВАГА] Захист від витоку DNS вимкнено.");

                if (ksChecked) { score += 5; report.AppendLine(isEn ? "[PASS] Kill Switch enabled." : "[ОК] Kill Switch увімкнено."); }
                else report.AppendLine(isEn ? "[INFO] Kill Switch disabled." : "[ІНФО] Kill Switch вимкнено.");

                if (hideOn) { score += 5; report.AppendLine(isEn ? "[PASS] Hide IP / hostname enabled." : "[ОК] Приховування IP / імені пристрою увімкнено."); }
                else report.AppendLine(isEn ? "[INFO] Hide IP / hostname disabled." : "[ІНФО] Приховування IP / імені пристрою вимкнено.");

                if (score > 100) score = 100;
                report.AppendLine();
                report.AppendLine((isEn ? "Score: " : "Оцінка: ") + score + " / 100");
            });

            if (IsDisposed || !IsHandleCreated) return;
            if (btnVpnTest != null) btnVpnTest.Enabled = true;
            if (lblVpnState != null) lblVpnState.Text = (isEn ? "Security score: " : "Оцінка безпеки: ") + score + "/100";
            if (score < 85 && offerMaxSecPrompt)
            {
                report.AppendLine();
                report.AppendLine(isEn
                    ? "Enable Max Security now (Tor/anti-DPI + proxy + DoH DNS + Kill Switch + Hide IP)?"
                    : "Увімкнути максимальний захист зараз (Tor/anti-DPI + проксі + DoH DNS + Kill Switch + приховування IP)?");
                DialogResult dr = MessageBox.Show(report.ToString(), AppName + " — " + (isEn ? "Security Test" : "Тест безпеки"), MessageBoxButtons.YesNo, MessageBoxIcon.Warning);
                if (dr == DialogResult.Yes) await EnableMaxSecurityAsync();
            }
            else
            {
                MessageBox.Show(report.ToString(), AppName + " — " + (isEn ? "Security Test" : "Тест безпеки"), MessageBoxButtons.OK, score >= 85 ? MessageBoxIcon.Information : MessageBoxIcon.Warning);
            }
        }

        private async Task DisconnectVpnOrTorAsync()
        {
            bool hadLocal = torConnected || torConnecting || singBoxConnected || singBoxConnecting;
            bool hadOs = osVpnConnected || osVpnConnecting;
            if (hadLocal)
            {
                bool wasSingBox = singBoxConnected || singBoxConnecting;
                StopTorAndRestoreProxy();
                vpnRouteEnabled = false;
                if (chkVpnRouteFlag != null) chkVpnRouteFlag.Checked = false;
                if (prgVpnTor != null) prgVpnTor.Visible = false;
                if (btnVpnNewIp != null) btnVpnNewIp.Enabled = false;
                if (lblVpnState != null) lblVpnState.Text = wasSingBox
                    ? (isEn ? "VPN tunnel stopped — direct connection restored" : "VPN-тунель зупинено — відновлено пряме з'єднання")
                    : (isEn ? "VPN (Tor) stopped — direct connection restored" : "VPN (Tor) зупинено — відновлено пряме з'єднання");
                UpdatePrivacyAndVpnButtons();
                UpdateVpnAppsStatusLabel();
                RefreshTopology();
                if (!hadOs) await CheckExternalIpAsync();
            }
            if (hadOs || !hadLocal)
            {
                await DisconnectVpnAsync();
            }
        }

        private async Task ConnectTorAsync(bool applySystemProxy = true)
        {
            StopTorAndRestoreProxy();
            lastTunnelError = "";
            torConnecting = true;
            torCts = new CancellationTokenSource();
            CancellationToken ct = torCts.Token;
            btnVpnConnect.Enabled = false;
            ApplyVpnConnectLabels();
            if (btnVpnNewIp != null) btnVpnNewIp.Enabled = false;
            if (prgVpnTor != null) { prgVpnTor.Value = 4; prgVpnTor.Visible = true; }

            try
            {
                string torExe = FindTorExecutable();
                if (string.IsNullOrEmpty(torExe))
                {
                    torExe = await DownloadAndExtractTorAsync(ct);
                }
                if (ct.IsCancellationRequested || IsDisposed || string.IsNullOrEmpty(torExe)) return;

                string[] loc = GetSelectedVpnLocation();
                bool hasCountryExit = Regex.IsMatch(loc[1].ToLowerInvariant(), "^[a-z]{2}$");
                int socksPort = FindAvailableTcpPort(9050);
                int httpPort = FindAvailableTcpPort(socksPort == 9080 ? 9081 : 9080);
                bool ready = false;
                int bootstrapPct = 0;
                string lastErr = "";
                bool usedAutoFallback = false;

                for (int attempt = 0; attempt < (hasCountryExit ? 2 : 1); attempt++)
                {
                    bool ignoreCc = attempt > 0;
                    if (ignoreCc)
                    {
                        KillLocalTunnelProcessesOnly();
                        usedAutoFallback = true;
                        SetTorStatus(isEn ? "Retrying Tor with fastest Auto exit..." : "Повторне підключення Tor через найшвидший авто-вузол...", 60);
                    }
                    else
                    {
                        SetTorStatus((isEn ? "Starting Tor (" : "Запуск Tor (") + loc[1] + ")...", 60);
                    }

                    string torrcPath = WriteTorrc(torExe, socksPort, httpPort, ignoreCc);
                    ready = false;
                    bootstrapPct = 0;
                    StringBuilder errBuf = new StringBuilder();
                    object errLock = new object();

                    await Task.Run(() =>
                    {
                        ProcessStartInfo psi = new ProcessStartInfo(torExe, "-f \"" + torrcPath + "\"")
                        {
                            CreateNoWindow = true,
                            UseShellExecute = false,
                            RedirectStandardOutput = true,
                            RedirectStandardError = true,
                            WorkingDirectory = Path.GetDirectoryName(torExe) ?? GetTorRootDir()
                        };
                        Process proc = new Process();
                        proc.StartInfo = psi;
                        proc.OutputDataReceived += (s, ev) =>
                        {
                            if (string.IsNullOrEmpty(ev.Data)) return;
                            string line = ev.Data;
                            Match bm = Regex.Match(line, @"Bootstrapped\s+(\d+)%");
                            if (bm.Success)
                            {
                                int bp = ParseIntSafe(bm.Groups[1].Value, 0, 0, 100);
                                if (bp > bootstrapPct) bootstrapPct = bp;
                                int uiPct = 60 + (bp * 38) / 100;
                                SetTorStatus((isEn ? "Connecting VPN (Tor): " : "Підключення VPN (Tor): ") + bp + "%", uiPct);
                                if (bp >= 100) ready = true;
                            }
                            if (line.IndexOf("[err]", StringComparison.OrdinalIgnoreCase) >= 0 || line.IndexOf("[warn]", StringComparison.OrdinalIgnoreCase) >= 0)
                            {
                                lock (errLock) { if (errBuf.Length < 1200) errBuf.AppendLine(line); }
                            }
                        };
                        proc.ErrorDataReceived += (s, ev) =>
                        {
                            if (string.IsNullOrEmpty(ev.Data)) return;
                            lock (errLock) { if (errBuf.Length < 1200) errBuf.AppendLine(ev.Data); }
                        };
                        proc.Start();
                        torProcess = proc;
                        proc.BeginOutputReadLine();
                        proc.BeginErrorReadLine();

                        DateTime deadline = DateTime.UtcNow.AddSeconds(ignoreCc ? 55 : 45);
                        while (!ct.IsCancellationRequested && DateTime.UtcNow < deadline && !proc.HasExited)
                        {
                            if (ready) break;
                            if (bootstrapPct >= 95 && IsLocalTcpPortOpen(httpPort, 200)) { ready = true; break; }
                            Thread.Sleep(250);
                        }
                        if (proc.HasExited)
                        {
                            try { proc.WaitForExit(1000); } catch { }
                        }
                    });

                    lock (errLock) { lastErr = errBuf.ToString().Trim(); }
                    if (ct.IsCancellationRequested || IsDisposed) { StopTorAndRestoreProxy(); return; }
                    if (ready) break;
                }

                if (!ready)
                {
                    StopTorAndRestoreProxy();
                    lastTunnelError = string.IsNullOrEmpty(lastErr)
                        ? (isEn ? "Tor bootstrap timeout (" + bootstrapPct + "%)" : "Таймаут підключення Tor (" + bootstrapPct + "%)")
                        : lastErr;
                    SetTorStatus((isEn ? "VPN (Tor) failed: " : "Не вдалося ввімкнути VPN (Tor): ") + lastTunnelError, 0);
                    MessageBox.Show(
                        (isEn
                            ? "Could not connect to Tor VPN:\r\n\r\n" + lastTunnelError + "\r\n\r\nCheck Windows Firewall/Antivirus or switch to Windows VPN (verified live VPNGate servers)."
                            : "Не вдалося підключитися до VPN (Tor):\r\n\r\n" + lastTunnelError + "\r\n\r\nПеревірте брандмауер/антивірус або перемкніть режим на Windows VPN (перевірені живі сервери VPNGate)."),
                        AppName, MessageBoxButtons.OK, MessageBoxIcon.Warning);
                    return;
                }

                activeHttpPort = httpPort;
                activeSocksPort = socksPort;
                activeProxyPort = httpPort;
                splitHttpPort = httpPort;
                splitSocksPort = socksPort;
                if (numVpnAppHttpPort != null) numVpnAppHttpPort.Value = Math.Max(1, Math.Min(65535, httpPort));
                if (numVpnAppSocksPort != null) numVpnAppSocksPort.Value = Math.Max(1, Math.Min(65535, socksPort));
                tunnelSplitOnly = !applySystemProxy;
                if (applySystemProxy) ApplyWindowsSystemProxy(true, "127.0.0.1:" + httpPort);
                torConnected = true;
                torConnecting = false;
                vpnRouteEnabled = applySystemProxy;
                if (chkVpnRouteFlag != null) chkVpnRouteFlag.Checked = applySystemProxy;
                if (prgVpnTor != null) prgVpnTor.Visible = false;
                if (btnVpnNewIp != null) btnVpnNewIp.Enabled = true;
                UpdatePrivacyAndVpnButtons();
                UpdateVpnAppsStatusLabel();
                RefreshVpnScript();
                RefreshVpnAppsScript();
                RefreshTopology();
                string exitTag = usedAutoFallback ? "Auto" : loc[1];
                if (lblVpnState != null)
                    lblVpnState.Text = applySystemProxy
                        ? ((isEn ? "VPN (Tor) connected (" : "VPN (Tor) підключено (") + exitTag + " · 127.0.0.1:" + httpPort + " / SOCKS5 :" + socksPort + ")")
                        : ((isEn ? "Tor ready for selected apps only (" : "Tor готовий тільки для обраних програм (") + exitTag + " · 127.0.0.1:" + httpPort + " / :" + socksPort + ")");
                if (applySystemProxy) await CheckExternalIpAsync();
            }
            catch (Exception ex)
            {
                StopTorAndRestoreProxy();
                lastTunnelError = ex.Message;
                if (!IsDisposed)
                {
                    SetTorStatus((isEn ? "Tor error: " : "Помилка Tor: ") + ex.Message, 0);
                    MessageBox.Show((isEn ? "VPN (Tor) error: " : "Помилка VPN (Tor): ") + ex.Message, AppName, MessageBoxButtons.OK, MessageBoxIcon.Warning);
                }
            }
            finally
            {
                torConnecting = false;
                if (!IsDisposed)
                {
                    if (btnVpnConnect != null) btnVpnConnect.Enabled = true;
                    ApplyVpnConnectLabels();
                }
            }
        }

        private static int ProbeTcpHostPortMs(string ip, int port, int timeoutMs)
        {
            if (string.IsNullOrEmpty(ip) || port < 1 || port > 65535) return -1;
            Stopwatch sw = Stopwatch.StartNew();
            try
            {
                using (TcpClient cli = new TcpClient())
                {
                    IAsyncResult ar = cli.BeginConnect(ip, port, null, null);
                    bool ok = ar.AsyncWaitHandle.WaitOne(timeoutMs, false);
                    if (!ok || !cli.Connected)
                    {
                        try { cli.Close(); } catch { }
                        return -1;
                    }
                    cli.EndConnect(ar);
                    sw.Stop();
                    return Math.Max(1, (int)sw.ElapsedMilliseconds);
                }
            }
            catch
            {
                return -1;
            }
        }

        private static void ExtractOvpnPortProto(string b64, out string proto, out int port)
        {
            proto = "tcp";
            port = 443;
            if (string.IsNullOrWhiteSpace(b64)) return;
            try
            {
                string ovpn = Encoding.UTF8.GetString(Convert.FromBase64String(b64.Trim()));
                Match pm = Regex.Match(ovpn, @"(?m)^\s*proto\s+(tcp|udp)", RegexOptions.IgnoreCase);
                if (pm.Success) proto = pm.Groups[1].Value.ToLowerInvariant();
                Match rm = Regex.Match(ovpn, @"(?m)^\s*remote\s+\S+\s+(\d{1,5})", RegexOptions.IgnoreCase);
                if (rm.Success)
                {
                    int pVal = ParseIntSafe(rm.Groups[1].Value, 443, 1, 65535);
                    port = pVal;
                }
            }
            catch { }
        }

        private async Task<List<string[]>> FetchVpnGateServersCoreAsync()
        {
            List<string[]> verified = new List<string[]>();
            await Task.Run(() =>
            {
                List<string[]> rawCandidates = new List<string[]>();
                try
                {
                    EnsureModernTls();
                    HttpWebRequest req = (HttpWebRequest)WebRequest.Create("https://www.vpngate.net/api/iphone/");
                    req.Timeout = 16000;
                    req.ReadWriteTimeout = 16000;
                    req.UserAgent = "AdvancedNetworkMaster/" + AppVersion;
                    using (HttpWebResponse resp = (HttpWebResponse)req.GetResponse())
                    using (StreamReader sr = new StreamReader(resp.GetResponseStream(), Encoding.UTF8))
                    {
                        string text = sr.ReadToEnd() ?? "";
                        string[] lines = text.Split(new char[] { '\r', '\n' }, StringSplitOptions.RemoveEmptyEntries);
                        foreach (string line in lines)
                        {
                            if (line.StartsWith("*") || line.StartsWith("#")) continue;
                            string[] p = line.Split(',');
                            if (p.Length < 15) continue;
                            string ip = p[1].Trim();
                            if (!Regex.IsMatch(ip, "^(?:(?:25[0-5]|2[0-4]\\d|1?\\d?\\d)\\.){3}(?:25[0-5]|2[0-4]\\d|1?\\d?\\d)$")) continue;
                            if (IsPrivateOrReservedIpv4(ip)) continue;
                            string cc = Regex.Replace(p[6].Trim().ToUpperInvariant(), "[^A-Z]", "");
                            if (cc.Length != 2) continue;
                            int score = ParseIntSafe(p[2].Trim(), 0, 0, int.MaxValue);
                            int ping = ParseIntSafe(p[3].Trim(), 0, 0, 9999);
                            long bps = 0;
                            long.TryParse(p[4].Trim(), out bps);
                            string mbps = (bps / 1000000.0).ToString("0.0", System.Globalization.CultureInfo.InvariantCulture);
                            string ovpnProto;
                            int ovpnPort;
                            ExtractOvpnPortProto(p[14], out ovpnProto, out ovpnPort);
                            rawCandidates.Add(new string[] { p[0].Trim(), ip, p[5].Trim(), cc, ping.ToString(), mbps, p[7].Trim(), score.ToString(), ovpnPort.ToString(), ovpnProto });
                        }
                    }
                }
                catch { }

                rawCandidates.Sort((a, b) => ParseIntSafe(b[7], 0, 0, int.MaxValue).CompareTo(ParseIntSafe(a[7], 0, 0, int.MaxValue)));

                // Pick up to 48 geographically diverse candidates (max 6 per country) for real live TCP verification
                List<string[]> toProbe = new List<string[]>();
                Dictionary<string, int> ccCounts = new Dictionary<string, int>(StringComparer.OrdinalIgnoreCase);
                foreach (string[] c in rawCandidates)
                {
                    int cnt = ccCounts.ContainsKey(c[3]) ? ccCounts[c[3]] : 0;
                    if (cnt >= 6) continue;
                    ccCounts[c[3]] = cnt + 1;
                    toProbe.Add(c);
                    if (toProbe.Count >= 48) break;
                }

                // Live concurrent TCP reachability probe: discard every dead/unresponsive server!
                object vLock = new object();
                ParallelOptions po = new ParallelOptions { MaxDegreeOfParallelism = 16 };
                Parallel.ForEach(toProbe, po, (c) =>
                {
                    string ip = c[1];
                    int ovpnPort = ParseIntSafe(c[8], 443, 1, 65535);
                    string ovpnProto = c[9];

                    int ms443 = ProbeTcpHostPortMs(ip, 443, 1400);
                    int msOvpn = -1;
                    if (ovpnProto == "tcp" && ovpnPort != 443)
                    {
                        msOvpn = ProbeTcpHostPortMs(ip, ovpnPort, 1400);
                    }

                    bool ok443 = ms443 > 0;
                    bool okOvpn = msOvpn > 0;
                    if (!ok443 && !okOvpn) return;

                    int bestMs = ok443 ? ms443 : msOvpn;
                    int bestPort = ok443 ? 443 : ovpnPort;
                    lock (vLock)
                    {
                        // [0]=host [1]=ip [2]=country [3]=cc [4]=measuredPingMs [5]=mbps [6]=sessions [7]=score [8]=verifiedPort [9]=supportsSstp("1"/"0")
                        verified.Add(new string[] { c[0], ip, c[2], c[3], bestMs.ToString(), c[5], c[6], c[7], bestPort.ToString(), ok443 ? "1" : "0" });
                    }
                });
            });

            verified.Sort((a, b) =>
            {
                int sA = a.Length >= 10 && a[9] == "1" ? 0 : 1;
                int sB = b.Length >= 10 && b[9] == "1" ? 0 : 1;
                if (sA != sB) return sA.CompareTo(sB);
                return ParseIntSafe(a[4], 9999, 0, 99999).CompareTo(ParseIntSafe(b[4], 9999, 0, 99999));
            });
            if (verified.Count > 28) verified = verified.GetRange(0, 28);
            return verified;
        }

        private static string FormatVpnGateLabel(string[] srv)
        {
            string tag = (srv.Length >= 10 && srv[9] == "1") ? "✓ SSTP/443" : ("✓ TCP/" + (srv.Length >= 9 ? srv[8] : "443"));
            return "[" + tag + "] " + srv[3] + " · " + srv[2] + "  |  " + srv[1] + ":" + (srv.Length >= 9 ? srv[8] : "443") + "  |  " + srv[4] + " ms  |  " + srv[5] + " Mbps";
        }

        private async Task LoadVpnGateServersAsync(bool showFeedback)
        {
            if (btnVpnFindServers != null) btnVpnFindServers.Enabled = false;
            if (lblVpnState != null) lblVpnState.Text = isEn ? "Testing public VPNGate servers via live TCP probe (removing dead nodes)..." : "Перевірка публічних VPN-серверів по TCP (видалення неробочих)...";
            List<string[]> found = await FetchVpnGateServersCoreAsync();
            if (this.IsDisposed || !this.IsHandleCreated) return;
            if (btnVpnFindServers != null) btnVpnFindServers.Enabled = true;
            vpnGateServers = found;
            if (cmbVpnServers != null)
            {
                cmbVpnServers.Items.Clear();
                foreach (string[] srv in found)
                {
                    cmbVpnServers.Items.Add(FormatVpnGateLabel(srv));
                }
                if (found.Count > 0)
                {
                    cmbVpnServers.SelectedIndex = 0;
                    selectedVpnGateIp = found[0][1];
                    selectedVpnGateCountry = found[0][2];
                }
            }
            if (lblVpnState != null)
                lblVpnState.Text = found.Count > 0
                    ? (isEn ? "Verified " + found.Count + " live responding VPN servers (dead servers excluded)." : "Перевірено " + found.Count + " робочих VPN-серверів (неробочі виключено).")
                    : (isEn ? "No live public VPNGate servers responded right now. Try Tor mode." : "Жоден публічний сервер VPNGate зараз не відповів. Спробуйте режим Tor.");
            if (showFeedback && found.Count == 0)
                MessageBox.Show(lblVpnState.Text, AppName, MessageBoxButtons.OK, MessageBoxIcon.Warning);
        }

        private string[] PickBestVpnGateServer(string targetCc)
        {
            if (vpnGateServers == null || vpnGateServers.Count == 0) return null;
            if (!string.IsNullOrEmpty(selectedVpnGateIp))
            {
                foreach (string[] s in vpnGateServers) if (s[1] == selectedVpnGateIp) return s;
            }
            if (!string.IsNullOrEmpty(targetCc) && targetCc.Length == 2)
            {
                foreach (string[] s in vpnGateServers)
                    if (string.Equals(s[3], targetCc, StringComparison.OrdinalIgnoreCase)) return s;
            }
            return vpnGateServers[0];
        }

        private void RollbackCreatedVpnProfiles()
        {
            if (!autoRollbackVpn) return;
            if (createdVpnProfiles == null || createdVpnProfiles.Count == 0) return;
            string[] toRemove = createdVpnProfiles.ToArray();
            createdVpnProfiles.Clear();
            foreach (string name in toRemove)
            {
                string safe = SanitizeVpnName(name);
                if (string.IsNullOrEmpty(safe)) continue;
                try
                {
                    string psEsc = SanitizePsSingle(safe);
                    int ec;
                    RunPowerShellEncoded("if (Get-VpnConnection -Name '" + psEsc + "' -ErrorAction SilentlyContinue) { & rasdial '" + psEsc + "' /disconnect; Remove-VpnConnection -Name '" + psEsc + "' -Force -ErrorAction SilentlyContinue }", 10000, out ec);
                }
                catch { }
            }
        }

        private async Task ConnectFullTunnelVpnAsync()
        {
            string prof = SanitizeVpnName(vpnProfileName);
            osVpnConnecting = true;
            preVpnExternalIp = lastExternalIp ?? "";
            if (btnVpnConnect != null) btnVpnConnect.Enabled = false;
            ApplyVpnConnectLabels();
            lblVpnState.Text = (isEn ? "Checking Windows VPN profile: " : "Перевірка VPN-профілю Windows: ") + prof + "...";
            string resultMsg = "";
            bool exists = false;
            bool createdNow = false;
            bool ok = false;
            string usedServerInfo = "";
            string[] loc = GetSelectedVpnLocation();

            bool profileFoundFirst = false;
            await Task.Run(() =>
            {
                try
                {
                    string psEsc = SanitizePsSingle(prof);
                    int ec;
                    string outTxt = RunPowerShellEncoded("if (Get-VpnConnection -Name '" + psEsc + "' -ErrorAction SilentlyContinue) { 'EXISTS' } else { 'MISSING' }", 8000, out ec);
                    profileFoundFirst = (outTxt ?? "").IndexOf("EXISTS", StringComparison.OrdinalIgnoreCase) >= 0;
                }
                catch { }
            });

            exists = profileFoundFirst;
            List<string[]> tryServers = new List<string[]>();
            if (!exists)
            {
                if (vpnGateServers.Count == 0)
                {
                    if (lblVpnState != null) lblVpnState.Text = isEn ? "Probing live public VPN servers (VPNGate)..." : "Перевірка живих публічних VPN-серверів (VPNGate)...";
                    List<string[]> fetched = await FetchVpnGateServersCoreAsync();
                    if (!IsDisposed && IsHandleCreated)
                    {
                        vpnGateServers = fetched;
                        if (cmbVpnServers != null && fetched.Count > 0)
                        {
                            cmbVpnServers.Items.Clear();
                            foreach (string[] srv in fetched)
                                cmbVpnServers.Items.Add(FormatVpnGateLabel(srv));
                            cmbVpnServers.SelectedIndex = 0;
                        }
                    }
                }
                string[] primary = PickBestVpnGateServer(loc[1]);
                if (primary != null && SubnetCalc.IsValidIPv4(primary[1])) tryServers.Add(primary);
                for (int i = 0; i < vpnGateServers.Count && tryServers.Count < 3; i++)
                {
                    if (primary != null && vpnGateServers[i][1] == primary[1]) continue;
                    if (SubnetCalc.IsValidIPv4(vpnGateServers[i][1])) tryServers.Add(vpnGateServers[i]);
                }
            }

            if (!exists && tryServers.Count == 0)
            {
                osVpnConnecting = false;
                if (btnVpnConnect != null) btnVpnConnect.Enabled = true;
                ApplyVpnConnectLabels();
                lblVpnState.Text = isEn
                    ? "No live VPNGate server responded. Switching to Tor is recommended."
                    : "Жоден публічний сервер VPNGate не відповів. Рекомендовано режим Tor.";
                DialogResult dr = MessageBox.Show(
                    isEn ? "No live public VPNGate server responded right now.\r\n\r\nConnect via free Tor VPN instead?"
                         : "Жоден публічний сервер VPNGate зараз не відповів.\r\n\r\nПідключити безкоштовний VPN через Tor прямо зараз?",
                    AppName, MessageBoxButtons.YesNo, MessageBoxIcon.Question);
                if (dr == DialogResult.Yes)
                {
                    vpnProtocol = "tor";
                    if (cmbVpnProto != null) cmbVpnProto.SelectedIndex = 0;
                    ApplyVpnConnectLabels();
                    await ConnectTorAsync(true);
                }
                return;
            }

            if (exists)
            {
                await Task.Run(() =>
                {
                    try
                    {
                        string psEsc = SanitizePsSingle(prof);
                        string dialCmd = "Set-VpnConnection -Name '" + psEsc + "' -SplitTunneling $false -RememberCredential $false -Force -ErrorAction SilentlyContinue; & rasdial '" + psEsc + "'";
                        int dEc;
                        string dOut = RunPowerShellEncoded(dialCmd, 25000, out dEc);
                        ok = dEc == 0;
                        resultMsg = (dOut ?? "").Trim();
                    }
                    catch (Exception ex) { resultMsg = ex.Message; }
                });
            }
            else
            {
                string psEsc = SanitizePsSingle(prof);
                for (int si = 0; si < tryServers.Count && !ok; si++)
                {
                    string[] srv = tryServers[si];
                    string srvIp = srv[1];
                    string srvHost = !string.IsNullOrWhiteSpace(srv[0]) ? (Regex.Replace(srv[0], "[^a-zA-Z0-9.-]", "") + ".opengw.net") : srvIp;
                    bool hasSstp = srv.Length >= 10 && srv[9] == "1";
                    usedServerInfo = srv[2] + " (" + srvIp + " · " + srv[4] + " ms)";

                    if (lblVpnState != null)
                        lblVpnState.Text = (isEn ? "Connecting (" + (si + 1) + "/" + tryServers.Count + "): " : "Підключення (" + (si + 1) + "/" + tryServers.Count + "): ") + usedServerInfo + "...";

                    await Task.Run(() =>
                    {
                        try
                        {
                            // Try SSTP (TCP/443) first when port 443 is verified open (works behind NAT), then L2TP/IPsec
                            string[] modes = hasSstp ? new string[] { "Sstp", "L2tp" } : new string[] { "L2tp" };
                            for (int mi = 0; mi < modes.Length && !ok; mi++)
                            {
                                string mode = modes[mi];
                                string addr = mode == "Sstp" ? srvHost : srvIp;
                                string cleanCmd = "if (Get-VpnConnection -Name '" + psEsc + "' -ErrorAction SilentlyContinue) { & rasdial '" + psEsc + "' /disconnect; Remove-VpnConnection -Name '" + psEsc + "' -Force -ErrorAction SilentlyContinue }";
                                int cEc;
                                RunPowerShellEncoded(cleanCmd, 8000, out cEc);

                                string addCmd = mode == "Sstp"
                                    ? "Add-VpnConnection -Name '" + psEsc + "' -ServerAddress '" + SanitizePsSingle(addr) + "' -TunnelType Sstp -AuthenticationMethod Pap,Chap,MSChapv2 -EncryptionLevel Optional -SplitTunneling:$false -RememberCredential:$false -Force"
                                    : "Add-VpnConnection -Name '" + psEsc + "' -ServerAddress '" + srvIp + "' -TunnelType L2tp -L2tpPsk 'vpn' -AuthenticationMethod Pap,Chap,MSChapv2 -EncryptionLevel Optional -SplitTunneling:$false -RememberCredential:$false -Force";
                                int aEc;
                                string aOut = RunPowerShellEncoded(addCmd, 14000, out aEc);
                                if (aEc != 0)
                                {
                                    resultMsg = mode + ": " + (aOut ?? "").Trim();
                                    continue;
                                }
                                createdNow = true;
                                int dEc;
                                string dOut = RunPowerShellEncoded("& rasdial '" + psEsc + "' vpn vpn", 18000, out dEc);
                                if (dEc == 0)
                                {
                                    ok = true;
                                    usedServerInfo = mode + " · " + usedServerInfo;
                                    resultMsg = (dOut ?? "").Trim();
                                    break;
                                }
                                resultMsg = mode + ": " + (dOut ?? "").Trim();
                                RunPowerShellEncoded(cleanCmd, 8000, out cEc);
                                createdNow = false;
                            }
                        }
                        catch (Exception ex) { resultMsg = ex.Message; }
                    });
                }
            }

            if (createdNow && ok && !createdVpnProfiles.Contains(prof)) createdVpnProfiles.Add(prof);
            osVpnConnecting = false;
            osVpnConnected = ok;
            if (this.IsDisposed || !this.IsHandleCreated) return;
            if (btnVpnConnect != null) btnVpnConnect.Enabled = true;

            vpnRouteEnabled = ok;
            if (chkVpnRouteFlag != null) chkVpnRouteFlag.Checked = ok;
            UpdatePrivacyAndVpnButtons();
            RefreshTopology();
            if (ok)
            {
                lblVpnState.Text = (isEn ? "Windows VPN connected: " : "Системний VPN підключено: ") + prof + (string.IsNullOrEmpty(usedServerInfo) ? "" : " · " + usedServerInfo);
                await CheckExternalIpAsync();
            }
            else
            {
                lblVpnState.Text = (isEn ? "OS VPN blocked/failed: " : "Системний VPN не підключився: ") + (string.IsNullOrEmpty(resultMsg) ? "SSTP/L2TP error" : resultMsg);
                DialogResult dr = MessageBox.Show(
                    (isEn
                        ? "Tested " + Math.Max(1, tryServers.Count) + " live VPNGate server(s), but Windows SSTP/L2TP was blocked by NAT, firewall, or ISP:\r\n\r\n" + resultMsg + "\r\n\r\nConnect via free Tor VPN right now (works over HTTPS/TCP anywhere)?"
                        : "Перевірено " + Math.Max(1, tryServers.Count) + " живих серверів VPNGate, але Windows SSTP/L2TP заблоковано NAT/провайдером:\r\n\r\n" + resultMsg + "\r\n\r\nУвімкнути безкоштовний VPN через Tor прямо зараз (працює через HTTPS/TCP у будь-якій мережі)?"),
                    AppName, MessageBoxButtons.YesNo, MessageBoxIcon.Question);
                if (dr == DialogResult.Yes)
                {
                    vpnProtocol = "tor";
                    if (cmbVpnProto != null) cmbVpnProto.SelectedIndex = 0;
                    ApplyVpnConnectLabels();
                    await ConnectTorAsync(true);
                }
            }
        }

        private async Task DisconnectVpnAsync()
        {
            string prof = SanitizeVpnName(vpnProfileName);
            if (btnVpnConnect != null) btnVpnConnect.Enabled = false;
            await Task.Run(() =>
            {
                try
                {
                    bool removeIt = autoRollbackVpn && createdVpnProfiles.Contains(prof);
                    string psEsc = SanitizePsSingle(prof);
                    string psCmd = removeIt
                        ? "if (Get-VpnConnection -Name '" + psEsc + "' -ErrorAction SilentlyContinue) { & rasdial '" + psEsc + "' /disconnect; Remove-VpnConnection -Name '" + psEsc + "' -Force -ErrorAction SilentlyContinue }"
                        : "if (Get-VpnConnection -Name '" + psEsc + "' -ErrorAction SilentlyContinue) { & rasdial '" + psEsc + "' /disconnect; Set-VpnConnection -Name '" + psEsc + "' -SplitTunneling $true -Force -ErrorAction SilentlyContinue }";
                    int ec;
                    RunPowerShellEncoded(psCmd, 12000, out ec);
                    if (removeIt) createdVpnProfiles.Remove(prof);
                }
                catch { }
            });
            osVpnConnected = false;
            osVpnConnecting = false;
            if (this.IsDisposed || !this.IsHandleCreated) return;
            if (btnVpnConnect != null) btnVpnConnect.Enabled = true;
            vpnRouteEnabled = false;
            if (chkVpnRouteFlag != null) chkVpnRouteFlag.Checked = false;
            UpdatePrivacyAndVpnButtons();
            RefreshTopology();
            lblVpnState.Text = isEn ? "Disconnected — defaults restored" : "Відключено — стандартні налаштування відновлено";
            await CheckExternalIpAsync();
        }

        private string JsonGetString(string json, string key)
        {
            if (string.IsNullOrEmpty(json) || string.IsNullOrEmpty(key)) return "";
            Match m = Regex.Match(json, "\"" + Regex.Escape(key) + "\"\\s*:\\s*\"([^\"]*)\"");
            return m.Success ? m.Groups[1].Value : "";
        }

        private async Task CheckExternalIpAsync()
        {
            if (lblVpnIpValue != null) lblVpnIpValue.Text = isEn ? "Checking..." : "Перевірка...";
            if (lblSpeedIpValue != null) lblSpeedIpValue.Text = isEn ? "Checking..." : "Перевірка...";
            if (lblSpeedIspValue != null) lblSpeedIspValue.Text = isEn ? "ISP: checking..." : "Провайдер: визначення...";
            bool useProxy = torConnected || singBoxConnected;
            int pPort = activeProxyPort;
            string resolvedIp = "";
            string resolvedIsp = "";
            string resolvedLoc = "";
            await Task.Run(() =>
            {
                EnsureModernTls();
                try
                {
                    HttpWebRequest req = (HttpWebRequest)WebRequest.Create("https://ipwho.is/");
                    if (useProxy) req.Proxy = new WebProxy("127.0.0.1", pPort);
                    req.Timeout = useProxy ? 12000 : 6000;
                    req.ReadWriteTimeout = useProxy ? 12000 : 6000;
                    req.UserAgent = "AdvancedNetworkMaster/" + AppVersion;
                    using (HttpWebResponse resp = (HttpWebResponse)req.GetResponse())
                    using (StreamReader sr = new StreamReader(resp.GetResponseStream(), Encoding.UTF8))
                    {
                        string body = sr.ReadToEnd() ?? "";
                        resolvedIp = JsonGetString(body, "ip");
                        resolvedIsp = JsonGetString(body, "isp");
                        if (string.IsNullOrEmpty(resolvedIsp)) resolvedIsp = JsonGetString(body, "org");
                        string city = JsonGetString(body, "city");
                        string country = JsonGetString(body, "country");
                        if (!string.IsNullOrEmpty(city) && !string.IsNullOrEmpty(country)) resolvedLoc = city + ", " + country;
                        else resolvedLoc = string.IsNullOrEmpty(country) ? city : country;
                    }
                }
                catch { }

                if (string.IsNullOrEmpty(resolvedIp))
                {
                    try
                    {
                        HttpWebRequest req = (HttpWebRequest)WebRequest.Create("https://api.ipify.org");
                        if (useProxy) req.Proxy = new WebProxy("127.0.0.1", pPort);
                        req.Timeout = useProxy ? 12000 : 5000;
                        req.ReadWriteTimeout = useProxy ? 12000 : 5000;
                        req.UserAgent = "AdvancedNetworkMaster/" + AppVersion;
                        using (HttpWebResponse resp = (HttpWebResponse)req.GetResponse())
                        using (StreamReader sr = new StreamReader(resp.GetResponseStream(), Encoding.UTF8))
                        {
                            resolvedIp = (sr.ReadToEnd() ?? "").Trim();
                        }
                    }
                    catch { resolvedIp = ""; }
                }
            });
            if (this.IsDisposed || !this.IsHandleCreated) return;
            lastExternalIp = string.IsNullOrEmpty(resolvedIp) ? "—" : resolvedIp;
            lastExternalIsp = resolvedIsp ?? "";
            lastExternalLoc = resolvedLoc ?? "";
            UpdateDisplayedIpLabels();
        }

        private void UpdateDisplayedIpLabels()
        {
            string shown = hideLocalIdentity
                ? "•••.•••.•••.•••"
                : (string.IsNullOrEmpty(lastExternalIp) ? "—" : lastExternalIp);
            if (lblVpnIpValue != null) lblVpnIpValue.Text = shown;
            if (lblSpeedIpValue != null) lblSpeedIpValue.Text = shown;
            if (lblSpeedIspValue != null)
            {
                string ispLabel = isEn ? "ISP: " : "Провайдер: ";
                if (hideLocalIdentity) lblSpeedIspValue.Text = ispLabel + "•••";
                else if (!string.IsNullOrEmpty(lastExternalIsp))
                    lblSpeedIspValue.Text = ispLabel + lastExternalIsp + (string.IsNullOrEmpty(lastExternalLoc) ? "" : " (" + lastExternalLoc + ")");
                else lblSpeedIspValue.Text = ispLabel + (isEn ? "—" : "не визначено");
            }
            RefreshSpeedHistoryGrid();
        }

        private void ToggleHideLocalIdentity()
        {
            hideLocalIdentity = !hideLocalIdentity;
            UpdatePrivacyAndVpnButtons();
            UpdateDisplayedIpLabels();
            RefreshTopology();
            SaveSettings();
        }

        private void ApplyVpnConnectLabels()
        {
            bool isSb = IsSingBoxProto(vpnProtocol);
            bool busy = torConnecting || singBoxConnecting || osVpnConnecting;
            bool active = IsAnyVpnActive();
            if (btnVpnConnect != null)
            {
                if (busy)
                {
                    btnVpnConnect.Text = isEn ? "Connecting VPN..." : "Підключення VPN...";
                    btnVpnConnect.BackColor = Color.FromArgb(217, 119, 6);
                }
                else if (active)
                {
                    btnVpnConnect.Text = isEn ? "Turn off VPN" : "Вимкнути VPN";
                    btnVpnConnect.BackColor = Color.FromArgb(220, 38, 38);
                }
                else
                {
                    btnVpnConnect.Text = isEn ? "Turn on VPN" : "Ввімкнути VPN";
                    btnVpnConnect.BackColor = Color.FromArgb(5, 150, 105);
                }
                btnVpnConnect.ForeColor = Color.White;
            }
            if (btnVpnMaxSec != null)
            {
                btnVpnMaxSec.Text = isEn ? "Max Security" : "Макс. захист";
                btnVpnMaxSec.BackColor = Color.FromArgb(79, 70, 229);
                btnVpnMaxSec.ForeColor = Color.White;
            }
            if (btnVpnNewIp != null)
            {
                btnVpnNewIp.Text = isEn ? "New Tor IP" : "Новий IP";
                btnVpnNewIp.Visible = vpnProtocol == "tor";
            }
            if (btnVpnTest != null)
            {
                btnVpnTest.Text = isEn ? "Security Test" : "Тест безпеки";
            }
            bool showPubServers = vpnProtocol == "os";
            if (lblVpnUri != null) lblVpnUri.Visible = isSb;
            if (txtVpnUri != null) txtVpnUri.Visible = isSb;
            if (lblVpnServers != null)
            {
                lblVpnServers.Visible = showPubServers;
                lblVpnServers.Text = isEn
                    ? "Live verified VPNGate servers (SSTP TCP/443 + L2TP · PSK/user/pass: vpn):"
                    : "Живі перевірені сервери VPNGate (SSTP TCP/443 + L2TP · PSK/логін/пароль: vpn):";
            }
            if (cmbVpnServers != null) cmbVpnServers.Visible = showPubServers;
            if (btnVpnFindServers != null)
            {
                btnVpnFindServers.Visible = showPubServers;
                btnVpnFindServers.Text = isEn ? "Find servers" : "Знайти сервери";
            }
            if (chkAutoRollbackVpn != null)
                chkAutoRollbackVpn.Text = isEn ? "Remove created VPN on exit" : "Видалити створений VPN при закритті";
            if (lblVpnHint != null)
            {
                lblVpnHint.Text = vpnProtocol == "tor"
                    ? (isEn ? "Tor requires no account: downloads official Tor Expert Bundle, enables local proxy, restores on close." : "Tor працює без акаунта: завантажує Tor Expert Bundle, вмикає локальний проксі і повертає все при закритті.")
                    : (isSb
                        ? (isEn ? "Paste your vless://, hysteria2://, hy2:// or tuic:// URI above. Runs via sing-box with automatic restore." : "Вставте vless://, hysteria2://, hy2:// або tuic:// вище. Працює через sing-box з відновленням при виході.")
                        : (isEn ? "OS VPN auto-creates a VPNGate profile or uses an existing one in Windows Settings -> VPN (or switch to Tor)." : "Системний VPN автоматично створює профіль VPNGate або використовує наявний у Параметрах Windows -> VPN (або оберіть Tor)."));
            }
        }

        private void UpdatePrivacyAndVpnButtons()
        {
            Color hideBg = hideLocalIdentity ? Color.FromArgb(79, 70, 229) : cInput;
            Color hideFg = hideLocalIdentity ? Color.White : cText;
            Color hideBr = hideLocalIdentity ? Color.FromArgb(99, 102, 241) : cCardBorder;
            string hideTxt = hideLocalIdentity ? (isEn ? "IP hidden" : "IP приховано") : (isEn ? "Hide my IP" : "Сховати мій IP");

            if (btnTopoHideId != null) { btnTopoHideId.Text = hideTxt; btnTopoHideId.BackColor = hideBg; btnTopoHideId.ForeColor = hideFg; btnTopoHideId.FlatAppearance.BorderColor = hideBr; }
            if (btnVpnHideIp != null) { btnVpnHideIp.Text = hideTxt; btnVpnHideIp.BackColor = hideBg; btnVpnHideIp.ForeColor = hideFg; btnVpnHideIp.FlatAppearance.BorderColor = hideBr; }
            if (btnSpeedHideIp != null) { btnSpeedHideIp.Text = hideTxt; btnSpeedHideIp.BackColor = hideBg; btnSpeedHideIp.ForeColor = hideFg; btnSpeedHideIp.FlatAppearance.BorderColor = hideBr; }

            if (btnTopoVpn != null)
            {
                bool anyVpnOrFlag = torConnected || singBoxConnected || osVpnConnected || vpnRouteEnabled;
                btnTopoVpn.Text = torConnected ? "TOR: ON" : (singBoxConnected ? vpnProtocol.ToUpperInvariant() + ": ON" : (anyVpnOrFlag ? "VPN: ON" : (isEn ? "Via VPN / Tor" : "VPN / Tor")));
                btnTopoVpn.BackColor = anyVpnOrFlag ? Color.FromArgb(5, 150, 105) : cInput;
                btnTopoVpn.ForeColor = anyVpnOrFlag ? Color.White : cAccent;
                btnTopoVpn.FlatAppearance.BorderColor = anyVpnOrFlag ? Color.FromArgb(16, 185, 129) : cCardBorder;
            }
            ApplyVpnConnectLabels();
            if (btnVpnNewIp != null) { btnVpnNewIp.BackColor = cCard; btnVpnNewIp.ForeColor = cAccent; btnVpnNewIp.FlatAppearance.BorderColor = cCardBorder; }
            if (btnVpnTest != null) { btnVpnTest.BackColor = cPrimary; btnVpnTest.ForeColor = Color.White; btnVpnTest.FlatAppearance.BorderColor = cPrimary; }
            if (btnVpnOpenWin != null) { btnVpnOpenWin.BackColor = cCard; btnVpnOpenWin.ForeColor = cAccent; btnVpnOpenWin.FlatAppearance.BorderColor = cCardBorder; }
            if (btnSpeedStart != null) { btnSpeedStart.BackColor = speedTestRunning ? Color.FromArgb(220, 38, 38) : cPrimary; btnSpeedStart.ForeColor = Color.White; }
        }

        private void BuildHotspotView()
        {
            pnlHotspot = new Panel { Dock = DockStyle.Fill, AutoScroll = true, Visible = false };
            contentHost.Controls.Add(pnlHotspot);

            // Card 1: Top Action Bar (Enable/Disable Hotspot FIRST!) + Status & Validation
            CardPanel statusCard = new CardPanel { Location = new Point(4, 4), Size = new Size(884, 146), Anchor = AnchorStyles.Top | AnchorStyles.Left | AnchorStyles.Right };

            btnHsToggle = new Button { Location = new Point(18, 12), Size = new Size(228, 38), FlatStyle = FlatStyle.Flat, Font = new Font("Segoe UI", 9.5f, FontStyle.Bold), Cursor = Cursors.Hand, Anchor = AnchorStyles.Top | AnchorStyles.Left };
            btnHsToggle.FlatAppearance.BorderSize = 1;
            btnHsToggle.Click += async (s, e) => await ToggleHotspotAsync();

            btnHsMaxSec = new Button { Location = new Point(254, 14), Size = new Size(174, 34), FlatStyle = FlatStyle.Flat, Font = new Font("Segoe UI", 8.2f, FontStyle.Bold), Cursor = Cursors.Hand, Anchor = AnchorStyles.Top | AnchorStyles.Left };
            btnHsMaxSec.FlatAppearance.BorderSize = 0;
            btnHsMaxSec.Click += async (s, e) => await EnableHotspotMaxSecurityAsync();

            btnHsSyncVpn = new Button { Location = new Point(436, 14), Size = new Size(166, 34), FlatStyle = FlatStyle.Flat, Font = new Font("Segoe UI", 8.1f, FontStyle.Bold), Cursor = Cursors.Hand, Anchor = AnchorStyles.Top | AnchorStyles.Left };
            btnHsSyncVpn.FlatAppearance.BorderSize = 1;
            btnHsSyncVpn.Click += (s, e) => SyncHotspotFromActiveVpn();

            btnHsTest = new Button { Location = new Point(610, 14), Size = new Size(112, 34), FlatStyle = FlatStyle.Flat, Font = new Font("Segoe UI", 8.2f, FontStyle.Bold), Cursor = Cursors.Hand, Anchor = AnchorStyles.Top | AnchorStyles.Right };
            btnHsTest.FlatAppearance.BorderSize = 1;
            btnHsTest.Click += async (s, e) => await TestHotspotReadinessAsync();

            btnHsRefresh = new Button { Location = new Point(730, 14), Size = new Size(134, 34), FlatStyle = FlatStyle.Flat, Font = new Font("Segoe UI", 8.2f, FontStyle.Bold), Cursor = Cursors.Hand, Anchor = AnchorStyles.Top | AnchorStyles.Right };
            btnHsRefresh.FlatAppearance.BorderSize = 1;
            btnHsRefresh.Click += async (s, e) => await RefreshHotspotStatusAsync(false);

            lblHsStatusTitle = new Label { Location = new Point(18, 57), Size = new Size(540, 16), AutoEllipsis = true, Font = new Font("Segoe UI", 8.0f), Tag = "muted" };
            lblHsStatusVal = new Label { Location = new Point(18, 74), Size = new Size(440, 23), Font = new Font("Segoe UI", 11.4f, FontStyle.Bold), Tag = "title" };
            lblHsClientsVal = new Label { Location = new Point(464, 78), Size = new Size(400, 18), AutoEllipsis = true, Font = new Font("Segoe UI", 8.2f), Tag = "muted", TextAlign = ContentAlignment.MiddleRight, Anchor = AnchorStyles.Top | AnchorStyles.Left | AnchorStyles.Right };
            lblHsRouteSummary = new Label { Location = new Point(18, 100), Size = new Size(846, 17), AutoEllipsis = true, Font = new Font("Consolas", 8.3f), Tag = "accent", Anchor = AnchorStyles.Top | AnchorStyles.Left | AnchorStyles.Right };
            lblHsValidation = new Label { Location = new Point(18, 121), Size = new Size(846, 18), AutoEllipsis = true, Font = new Font("Segoe UI", 8.1f, FontStyle.Bold), Anchor = AnchorStyles.Top | AnchorStyles.Left | AnchorStyles.Right };

            statusCard.Controls.AddRange(new Control[] { btnHsToggle, btnHsMaxSec, btnHsSyncVpn, btnHsTest, btnHsRefresh, lblHsStatusTitle, lblHsStatusVal, lblHsClientsVal, lblHsRouteSummary, lblHsValidation });
            pnlHotspot.Controls.Add(statusCard);

            // Card 2: Compact Live Wi-Fi Hotspot Packet Monitor
            cardHsPackets = new CardPanel { Location = new Point(4, 158), Size = new Size(884, 166), Anchor = AnchorStyles.Top | AnchorStyles.Left | AnchorStyles.Right };
            lblHsPktTitle = new Label { Location = new Point(18, 11), Size = new Size(580, 18), Font = new Font("Segoe UI", 9.0f, FontStyle.Bold), Tag = "title" };

            btnHsPktPause = new Button { Location = new Point(676, 8), Size = new Size(96, 24), FlatStyle = FlatStyle.Flat, Font = new Font("Segoe UI", 7.9f, FontStyle.Bold), Cursor = Cursors.Hand, Anchor = AnchorStyles.Top | AnchorStyles.Right };
            btnHsPktPause.FlatAppearance.BorderSize = 1;
            btnHsPktPause.Click += (s, e) =>
            {
                hsPktPaused = !hsPktPaused;
                UpdateHotspotButtonsAndTabs();
            };

            btnHsPktClear = new Button { Location = new Point(778, 8), Size = new Size(86, 24), FlatStyle = FlatStyle.Flat, Font = new Font("Segoe UI", 7.9f, FontStyle.Bold), Cursor = Cursors.Hand, Anchor = AnchorStyles.Top | AnchorStyles.Right };
            btnHsPktClear.FlatAppearance.BorderSize = 1;
            btnHsPktClear.Click += (s, e) => ClearHotspotPacketMonitor();

            lblHsPktTxVal = new Label { Location = new Point(18, 35), Size = new Size(422, 18), Font = new Font("Consolas", 8.5f, FontStyle.Bold), ForeColor = Color.FromArgb(52, 211, 153), Text = "TX: 0 pkt/s  (0.0 KB/s)  |  0 pkt" };
            lblHsPktRxVal = new Label { Location = new Point(448, 35), Size = new Size(416, 18), Font = new Font("Consolas", 8.5f, FontStyle.Bold), ForeColor = Color.FromArgb(56, 189, 248), Text = "RX: 0 pkt/s  (0.0 KB/s)  |  0 pkt", Anchor = AnchorStyles.Top | AnchorStyles.Left | AnchorStyles.Right };
            lblHsPktMeta = new Label { Location = new Point(18, 54), Size = new Size(846, 17), AutoEllipsis = true, Font = new Font("Consolas", 7.9f), Tag = "muted", Anchor = AnchorStyles.Top | AnchorStyles.Left | AnchorStyles.Right };

            pnlHsPktGraph = new Panel { Location = new Point(18, 76), Size = new Size(236, 78), BackColor = Color.FromArgb(16, 24, 34), BorderStyle = BorderStyle.FixedSingle };
            pnlHsPktGraph.Paint += (s, e) => DrawHotspotPacketGraph(e.Graphics, pnlHsPktGraph.ClientRectangle);

            txtHsPktLog = new TextBox
            {
                Location = new Point(264, 76),
                Size = new Size(600, 78),
                Multiline = true,
                ReadOnly = true,
                ScrollBars = ScrollBars.Vertical,
                WordWrap = false,
                BorderStyle = BorderStyle.FixedSingle,
                Font = new Font("Consolas", 7.9f),
                BackColor = Color.FromArgb(13, 20, 28),
                ForeColor = Color.FromArgb(184, 199, 212),
                Anchor = AnchorStyles.Top | AnchorStyles.Left | AnchorStyles.Right
            };

            cardHsPackets.Controls.AddRange(new Control[] { lblHsPktTitle, btnHsPktPause, btnHsPktClear, lblHsPktTxVal, lblHsPktRxVal, lblHsPktMeta, pnlHsPktGraph, txtHsPktLog });
            pnlHotspot.Controls.Add(cardHsPackets);

            hsPacketTimer = new System.Windows.Forms.Timer { Interval = 1000 };
            hsPacketTimer.Tick += (s, e) => PollHotspotPacketStats();

            // Card 3: Wi-Fi Adapter Driver Update / SoftAP Optimization / Rollback to Original
            cardHsDriver = new CardPanel { Location = new Point(4, 334), Size = new Size(884, 108), Anchor = AnchorStyles.Top | AnchorStyles.Left | AnchorStyles.Right };
            lblHsDrvTitle = new Label { Location = new Point(18, 11), Size = new Size(846, 18), Font = new Font("Segoe UI", 9.0f, FontStyle.Bold), Tag = "title", Anchor = AnchorStyles.Top | AnchorStyles.Left | AnchorStyles.Right };
            lblHsDrvInfo = new Label { Location = new Point(18, 33), Size = new Size(846, 20), AutoEllipsis = true, Font = new Font("Consolas", 8.2f), Tag = "accent", Anchor = AnchorStyles.Top | AnchorStyles.Left | AnchorStyles.Right };

            btnHsDrvUpdate = new Button { Location = new Point(18, 61), Size = new Size(310, 32), FlatStyle = FlatStyle.Flat, Font = new Font("Segoe UI", 8.4f, FontStyle.Bold), Cursor = Cursors.Hand, Anchor = AnchorStyles.Top | AnchorStyles.Left };
            btnHsDrvUpdate.FlatAppearance.BorderSize = 1;
            btnHsDrvUpdate.Click += async (s, e) => await UpdateWifiDriverAsync();

            btnHsDrvInstallFile = new Button { Location = new Point(338, 61), Size = new Size(216, 32), FlatStyle = FlatStyle.Flat, Font = new Font("Segoe UI", 8.3f, FontStyle.Bold), Cursor = Cursors.Hand, Anchor = AnchorStyles.Top | AnchorStyles.Left };
            btnHsDrvInstallFile.FlatAppearance.BorderSize = 1;
            btnHsDrvInstallFile.Click += async (s, e) => await InstallWifiDriverFromFileAsync();

            btnHsDrvRollback = new Button { Location = new Point(564, 61), Size = new Size(300, 32), FlatStyle = FlatStyle.Flat, Font = new Font("Segoe UI", 8.4f, FontStyle.Bold), Cursor = Cursors.Hand, Anchor = AnchorStyles.Top | AnchorStyles.Right };
            btnHsDrvRollback.FlatAppearance.BorderSize = 1;
            btnHsDrvRollback.Click += async (s, e) => await RollbackWifiDriverAsync();

            cardHsDriver.Controls.AddRange(new Control[] { lblHsDrvTitle, lblHsDrvInfo, btnHsDrvUpdate, btnHsDrvInstallFile, btnHsDrvRollback });
            pnlHotspot.Controls.Add(cardHsDriver);

            // Card 4: Wi-Fi Access Point & VPN Traffic Routing
            CardPanel apCard = new CardPanel { Location = new Point(4, 452), Size = new Size(884, 252), Anchor = AnchorStyles.Top | AnchorStyles.Left | AnchorStyles.Right };
            lblHsCardApTitle = new Label { Location = new Point(20, 12), Size = new Size(640, 20), Font = new Font("Segoe UI", 9.5f, FontStyle.Bold), Tag = "title" };

            lblHsSsid = new Label { Location = new Point(20, 40), Size = new Size(170, 16), Font = new Font("Segoe UI", 8.1f), Tag = "muted" };
            txtHsSsid = new TextBox { Text = hsSsid, Location = new Point(20, 58), Size = new Size(216, 24), BorderStyle = BorderStyle.FixedSingle, Font = new Font("Segoe UI", 8.8f) };
            txtHsSsid.TextChanged += (s, e) => OnHotspotFieldChanged();

            lblHsPass = new Label { Location = new Point(248, 40), Size = new Size(190, 16), Font = new Font("Segoe UI", 8.1f), Tag = "muted" };
            txtHsPass = new TextBox { Text = hsPass, Location = new Point(248, 58), Size = new Size(164, 24), BorderStyle = BorderStyle.FixedSingle, UseSystemPasswordChar = true, Font = new Font("Consolas", 8.8f) };
            txtHsPass.TextChanged += (s, e) => OnHotspotFieldChanged();

            btnHsShowPass = new Button { Text = "👁", Location = new Point(416, 57), Size = new Size(34, 25), FlatStyle = FlatStyle.Flat, Font = new Font("Segoe UI", 8.5f), Cursor = Cursors.Hand };
            btnHsShowPass.FlatAppearance.BorderSize = 1;
            btnHsShowPass.Click += (s, e) => { txtHsPass.UseSystemPasswordChar = !txtHsPass.UseSystemPasswordChar; };

            btnHsGenPass = new Button { Location = new Point(454, 57), Size = new Size(80, 25), FlatStyle = FlatStyle.Flat, Font = new Font("Segoe UI", 7.9f, FontStyle.Bold), Cursor = Cursors.Hand };
            btnHsGenPass.FlatAppearance.BorderSize = 1;
            btnHsGenPass.Click += (s, e) => { txtHsPass.Text = GenerateHotspotPassword(); txtHsPass.UseSystemPasswordChar = false; };

            lblHsBand = new Label { Location = new Point(20, 92), Size = new Size(156, 16), Font = new Font("Segoe UI", 8.1f), Tag = "muted" };
            cmbHsBand = new ComboBox { Location = new Point(20, 110), Size = new Size(156, 24), DropDownStyle = ComboBoxStyle.DropDownList, Font = new Font("Segoe UI", 8.5f) };
            cmbHsBand.Items.AddRange(new object[] { "Auto (2.4 / 5 GHz)", "2.4 GHz (сумісний)", "5 GHz" });
            cmbHsBand.SelectedIndex = 1;
            cmbHsBand.SelectedIndexChanged += (s, e) => OnHotspotFieldChanged();

            lblHsMaxClients = new Label { Location = new Point(188, 92), Size = new Size(124, 16), Font = new Font("Segoe UI", 8.1f), Tag = "muted" };
            numHsMaxClients = new NumericUpDown { Location = new Point(188, 110), Size = new Size(92, 24), Minimum = 1, Maximum = 8, Value = 8, BorderStyle = BorderStyle.FixedSingle, Font = new Font("Consolas", 8.8f) };
            numHsMaxClients.ValueChanged += (s, e) => OnHotspotFieldChanged();

            lblHsWifiAdapter = new Label { Location = new Point(292, 92), Size = new Size(240, 16), Font = new Font("Segoe UI", 8.1f), Tag = "muted" };
            txtHsWifiAdapter = new TextBox { Text = hsWifiAdapter, Location = new Point(292, 110), Size = new Size(242, 24), BorderStyle = BorderStyle.FixedSingle, Font = new Font("Segoe UI", 8.6f) };
            txtHsWifiAdapter.TextChanged += (s, e) => OnHotspotFieldChanged();

            chkHsRouteVpn = new ToggleSwitch { Location = new Point(20, 146), Size = new Size(340, 24), AutoSize = false, Checked = hsRouteVpn, Font = new Font("Segoe UI", 8.7f, FontStyle.Bold) };
            chkHsRouteVpn.CheckedChanged += (s, e) => { OnHotspotFieldChanged(); UpdateHotspotControlStates(); };

            lblHsVpnSource = new Label { Location = new Point(552, 40), Size = new Size(310, 16), Font = new Font("Segoe UI", 8.1f), Tag = "muted" };
            cmbHsVpnSource = new ComboBox { Location = new Point(552, 58), Size = new Size(312, 24), DropDownStyle = ComboBoxStyle.DropDownList, Font = new Font("Segoe UI", 8.4f), Anchor = AnchorStyles.Top | AnchorStyles.Left | AnchorStyles.Right };
            cmbHsVpnSource.Items.AddRange(new object[] { "Tor (isolated encrypted proxy — PC unchanged)", "sing-box (VLESS / Hy2 / TUIC — PC unchanged)", "Windows VPN (Split-Tunnel — PC unchanged)", "Custom VPN adapter (WireGuard / OpenVPN)" });
            cmbHsVpnSource.SelectedIndex = 0;
            cmbHsVpnSource.SelectedIndexChanged += (s, e) => { OnHotspotFieldChanged(); UpdateHotspotControlStates(); };

            lblHsVpnAdapter = new Label { Location = new Point(552, 92), Size = new Size(310, 16), Font = new Font("Segoe UI", 8.1f), Tag = "muted" };
            txtHsVpnAdapter = new TextBox { Text = hsVpnAdapter, Location = new Point(552, 110), Size = new Size(312, 24), BorderStyle = BorderStyle.FixedSingle, Font = new Font("Segoe UI", 8.5f), Anchor = AnchorStyles.Top | AnchorStyles.Left | AnchorStyles.Right };
            txtHsVpnAdapter.TextChanged += (s, e) => OnHotspotFieldChanged();

            lblHsHttpPort = new Label { Location = new Point(552, 146), Size = new Size(148, 16), Font = new Font("Segoe UI", 8.1f), Tag = "muted" };
            numHsHttpPort = new NumericUpDown { Location = new Point(552, 164), Size = new Size(148, 24), Minimum = 1, Maximum = 65535, Value = 9080, BorderStyle = BorderStyle.FixedSingle, Font = new Font("Consolas", 8.8f) };
            numHsHttpPort.ValueChanged += (s, e) => OnHotspotFieldChanged();

            lblHsSocksPort = new Label { Location = new Point(712, 146), Size = new Size(152, 16), Font = new Font("Segoe UI", 8.1f), Tag = "muted" };
            numHsSocksPort = new NumericUpDown { Location = new Point(712, 164), Size = new Size(152, 24), Minimum = 1, Maximum = 65535, Value = 9050, BorderStyle = BorderStyle.FixedSingle, Font = new Font("Consolas", 8.8f) };
            numHsSocksPort.ValueChanged += (s, e) => OnHotspotFieldChanged();

            chkHsAutoRollback = new ToggleSwitch { Location = new Point(20, 180), Size = new Size(512, 24), AutoSize = false, Checked = hsAutoRollback, Font = new Font("Segoe UI", 8.3f) };
            chkHsAutoRollback.CheckedChanged += (s, e) => OnHotspotFieldChanged();

            chkHsMaxSec = new ToggleSwitch { Location = new Point(20, 214), Size = new Size(844, 24), AutoSize = false, Checked = hsMaxSecurity, Font = new Font("Segoe UI", 8.6f, FontStyle.Bold), Anchor = AnchorStyles.Top | AnchorStyles.Left | AnchorStyles.Right };
            chkHsMaxSec.CheckedChanged += (s, e) => OnHotspotMaxSecurityToggled();

            apCard.Controls.AddRange(new Control[] {
                lblHsCardApTitle, lblHsSsid, txtHsSsid, lblHsPass, txtHsPass, btnHsShowPass, btnHsGenPass,
                lblHsBand, cmbHsBand, lblHsMaxClients, numHsMaxClients, lblHsWifiAdapter, txtHsWifiAdapter,
                chkHsRouteVpn, chkHsAutoRollback, chkHsMaxSec, lblHsVpnSource, cmbHsVpnSource, lblHsVpnAdapter, txtHsVpnAdapter,
                lblHsHttpPort, numHsHttpPort, lblHsSocksPort, numHsSocksPort
            });
            pnlHotspot.Controls.Add(apCard);

            // Card 5: Automatic Wi-Fi Gateway + Collapsible Manual Gateway Dropdown
            cardHsGw = new CardPanel { Location = new Point(4, 714), Size = new Size(884, 136), Anchor = AnchorStyles.Top | AnchorStyles.Left | AnchorStyles.Right };
            lblHsCardGwTitle = new Label { Location = new Point(20, 12), Size = new Size(640, 20), Font = new Font("Segoe UI", 9.5f, FontStyle.Bold), Tag = "title" };

            chkHsAutoGw = new ToggleSwitch { Location = new Point(20, 38), Size = new Size(844, 24), AutoSize = false, Checked = hsAutoGateway, Font = new Font("Segoe UI", 8.8f, FontStyle.Bold), Anchor = AnchorStyles.Top | AnchorStyles.Left | AnchorStyles.Right };
            chkHsAutoGw.CheckedChanged += (s, e) => OnHotspotAutoGatewayToggled();

            lblHsAutoSummary = new Label { Location = new Point(20, 68), Size = new Size(844, 20), AutoSize = false, AutoEllipsis = true, Font = new Font("Consolas", 8.3f), Tag = "accent", Anchor = AnchorStyles.Top | AnchorStyles.Left | AnchorStyles.Right };

            btnHsManualToggle = new Button { Location = new Point(20, 96), Size = new Size(844, 28), FlatStyle = FlatStyle.Flat, Font = new Font("Segoe UI", 8.4f, FontStyle.Bold), TextAlign = ContentAlignment.MiddleLeft, Padding = new Padding(8, 0, 8, 0), Cursor = Cursors.Hand, Anchor = AnchorStyles.Top | AnchorStyles.Left | AnchorStyles.Right };
            btnHsManualToggle.FlatAppearance.BorderSize = 1;
            btnHsManualToggle.Click += (s, e) =>
            {
                hsManualGwExpanded = !hsManualGwExpanded;
                LayoutHotspotGatewayCard();
                UpdateHotspotManualToggleText();
                UpdateHotspotButtonsAndTabs();
            };

            pnlHsManualGw = new Panel { Location = new Point(20, 132), Size = new Size(844, 182), Visible = hsManualGwExpanded, Anchor = AnchorStyles.Top | AnchorStyles.Left | AnchorStyles.Right };

            chkHsDedicatedGw = new ToggleSwitch { Location = new Point(0, 4), Size = new Size(444, 24), AutoSize = false, Checked = hsDedicatedGw, Font = new Font("Segoe UI", 8.5f, FontStyle.Bold) };
            chkHsDedicatedGw.CheckedChanged += (s, e) => { SwitchHotspotToManualGateway(); OnHotspotFieldChanged(); UpdateHotspotControlStates(); };

            btnHsPreset192 = new Button { Text = "192.168.137.1/24", Location = new Point(454, 4), Size = new Size(124, 24), FlatStyle = FlatStyle.Flat, Font = new Font("Consolas", 7.8f, FontStyle.Bold), Cursor = Cursors.Hand, Anchor = AnchorStyles.Top | AnchorStyles.Right };
            btnHsPreset192.FlatAppearance.BorderSize = 1;
            btnHsPreset192.Click += (s, e) => ApplyHotspotGatewayPreset("192.168.137.1", "255.255.255.0", "192.168.137.10", "192.168.137.100");

            btnHsPreset10 = new Button { Text = "10.137.0.1/24", Location = new Point(584, 4), Size = new Size(124, 24), FlatStyle = FlatStyle.Flat, Font = new Font("Consolas", 7.8f, FontStyle.Bold), Cursor = Cursors.Hand, Anchor = AnchorStyles.Top | AnchorStyles.Right };
            btnHsPreset10.FlatAppearance.BorderSize = 1;
            btnHsPreset10.Click += (s, e) => ApplyHotspotGatewayPreset("10.137.0.1", "255.255.255.0", "10.137.0.10", "10.137.0.100");

            btnHsPreset172 = new Button { Text = "172.24.0.1/24", Location = new Point(714, 4), Size = new Size(130, 24), FlatStyle = FlatStyle.Flat, Font = new Font("Consolas", 7.8f, FontStyle.Bold), Cursor = Cursors.Hand, Anchor = AnchorStyles.Top | AnchorStyles.Right };
            btnHsPreset172.FlatAppearance.BorderSize = 1;
            btnHsPreset172.Click += (s, e) => ApplyHotspotGatewayPreset("172.24.0.1", "255.255.255.0", "172.24.0.10", "172.24.0.100");

            lblHsGwIp = new Label { Location = new Point(0, 36), Size = new Size(136, 16), Font = new Font("Segoe UI", 8.1f), Tag = "muted" };
            txtHsGwIp = new TextBox { Text = hsGwIp, Location = new Point(0, 54), Size = new Size(134, 24), BorderStyle = BorderStyle.FixedSingle, Font = new Font("Consolas", 8.8f) };
            txtHsGwIp.TextChanged += (s, e) => OnHotspotGatewayIpEdited();

            lblHsMask = new Label { Location = new Point(142, 36), Size = new Size(136, 16), Font = new Font("Segoe UI", 8.1f), Tag = "muted" };
            txtHsMask = new TextBox { Text = hsMask, Location = new Point(142, 54), Size = new Size(134, 24), BorderStyle = BorderStyle.FixedSingle, Font = new Font("Consolas", 8.8f) };
            txtHsMask.TextChanged += (s, e) => { SwitchHotspotToManualGateway(); OnHotspotFieldChanged(); };

            lblHsDhcpStart = new Label { Location = new Point(284, 36), Size = new Size(132, 16), Font = new Font("Segoe UI", 8.1f), Tag = "muted" };
            txtHsDhcpStart = new TextBox { Text = hsDhcpStart, Location = new Point(284, 54), Size = new Size(132, 24), BorderStyle = BorderStyle.FixedSingle, Font = new Font("Consolas", 8.6f) };
            txtHsDhcpStart.TextChanged += (s, e) => { SwitchHotspotToManualGateway(); OnHotspotFieldChanged(); };

            lblHsDhcpEnd = new Label { Location = new Point(424, 36), Size = new Size(132, 16), Font = new Font("Segoe UI", 8.1f), Tag = "muted" };
            txtHsDhcpEnd = new TextBox { Text = hsDhcpEnd, Location = new Point(424, 54), Size = new Size(132, 24), BorderStyle = BorderStyle.FixedSingle, Font = new Font("Consolas", 8.6f) };
            txtHsDhcpEnd.TextChanged += (s, e) => { SwitchHotspotToManualGateway(); OnHotspotFieldChanged(); };

            lblHsDns1 = new Label { Location = new Point(564, 36), Size = new Size(132, 16), Font = new Font("Segoe UI", 8.1f), Tag = "muted" };
            txtHsDns1 = new TextBox { Text = hsDns1, Location = new Point(564, 54), Size = new Size(132, 24), BorderStyle = BorderStyle.FixedSingle, Font = new Font("Consolas", 8.6f) };
            txtHsDns1.TextChanged += (s, e) => { SwitchHotspotToManualGateway(); OnHotspotFieldChanged(); };

            lblHsDns2 = new Label { Location = new Point(704, 36), Size = new Size(136, 16), Font = new Font("Segoe UI", 8.1f), Tag = "muted" };
            txtHsDns2 = new TextBox { Text = hsDns2, Location = new Point(704, 54), Size = new Size(136, 24), BorderStyle = BorderStyle.FixedSingle, Font = new Font("Consolas", 8.6f) };
            txtHsDns2.TextChanged += (s, e) => { SwitchHotspotToManualGateway(); OnHotspotFieldChanged(); };

            chkHsKeepMainGw = new ToggleSwitch { Location = new Point(0, 90), Size = new Size(416, 24), AutoSize = false, Checked = hsKeepMainGw, Font = new Font("Segoe UI", 8.4f) };
            chkHsKeepMainGw.CheckedChanged += (s, e) => { SwitchHotspotToManualGateway(); OnHotspotFieldChanged(); };

            chkHsIsolateProxy = new ToggleSwitch { Location = new Point(424, 90), Size = new Size(416, 24), AutoSize = false, Checked = hsIsolateProxy, Font = new Font("Segoe UI", 8.4f) };
            chkHsIsolateProxy.CheckedChanged += (s, e) => { SwitchHotspotToManualGateway(); OnHotspotFieldChanged(); };

            lblHsGwNote = new Label { Location = new Point(0, 122), Size = new Size(844, 54), Font = new Font("Segoe UI", 8.1f), Tag = "muted", Anchor = AnchorStyles.Top | AnchorStyles.Left | AnchorStyles.Right };

            pnlHsManualGw.Controls.AddRange(new Control[] {
                chkHsDedicatedGw, btnHsPreset192, btnHsPreset10, btnHsPreset172,
                lblHsGwIp, txtHsGwIp, lblHsMask, txtHsMask, lblHsDhcpStart, txtHsDhcpStart,
                lblHsDhcpEnd, txtHsDhcpEnd, lblHsDns1, txtHsDns1, lblHsDns2, txtHsDns2,
                chkHsKeepMainGw, chkHsIsolateProxy, lblHsGwNote
            });

            cardHsGw.Controls.AddRange(new Control[] {
                lblHsCardGwTitle, chkHsAutoGw, lblHsAutoSummary, btnHsManualToggle, pnlHsManualGw
            });
            pnlHotspot.Controls.Add(cardHsGw);

            // Card 4: Generated PowerShell Script Preview (Start / Stop)
            cardHsScr = new CardPanel { Location = new Point(4, 516), Size = new Size(884, 224), Anchor = AnchorStyles.Top | AnchorStyles.Left | AnchorStyles.Right };
            lblHsScriptTitle = new Label { Location = new Point(20, 12), Size = new Size(270, 20), Font = new Font("Segoe UI", 9.2f, FontStyle.Bold), Tag = "title" };

            btnHsScrStart = new Button { Location = new Point(300, 10), Size = new Size(146, 26), FlatStyle = FlatStyle.Flat, Font = new Font("Segoe UI", 8.1f, FontStyle.Bold), Cursor = Cursors.Hand };
            btnHsScrStart.FlatAppearance.BorderSize = 1;
            btnHsScrStart.Click += (s, e) => { hsScriptTab = "start"; UpdateHotspotButtonsAndTabs(); RefreshHotspotScript(); };

            btnHsScrStop = new Button { Location = new Point(452, 10), Size = new Size(146, 26), FlatStyle = FlatStyle.Flat, Font = new Font("Segoe UI", 8.1f, FontStyle.Bold), Cursor = Cursors.Hand };
            btnHsScrStop.FlatAppearance.BorderSize = 1;
            btnHsScrStop.Click += (s, e) => { hsScriptTab = "stop"; UpdateHotspotButtonsAndTabs(); RefreshHotspotScript(); };

            btnHsScrCopy = new Button { Location = new Point(668, 10), Size = new Size(92, 26), FlatStyle = FlatStyle.Flat, Font = new Font("Segoe UI", 8.1f, FontStyle.Bold), Cursor = Cursors.Hand, Anchor = AnchorStyles.Top | AnchorStyles.Right };
            btnHsScrCopy.FlatAppearance.BorderSize = 1;
            btnHsScrCopy.Click += (s, e) => { if (txtHsScript != null && !string.IsNullOrEmpty(txtHsScript.Text)) Clipboard.SetText(txtHsScript.Text); };

            btnHsScrSave = new Button { Location = new Point(766, 10), Size = new Size(98, 26), FlatStyle = FlatStyle.Flat, Font = new Font("Segoe UI", 8.1f, FontStyle.Bold), Cursor = Cursors.Hand, Anchor = AnchorStyles.Top | AnchorStyles.Right };
            btnHsScrSave.FlatAppearance.BorderSize = 1;
            btnHsScrSave.Click += (s, e) =>
            {
                using (SaveFileDialog sfd = new SaveFileDialog { Filter = "PowerShell (*.ps1)|*.ps1", FileName = hsScriptTab == "stop" ? "stop-vpn-wifi-hotspot.ps1" : "start-vpn-wifi-hotspot.ps1" })
                {
                    if (sfd.ShowDialog(this) == DialogResult.OK)
                    {
                        File.WriteAllText(sfd.FileName, txtHsScript.Text, new UTF8Encoding(true));
                        AppendLog((isEn ? "Saved Hotspot script: " : "Збережено скрипт точки Wi-Fi: ") + sfd.FileName);
                    }
                }
            };

            txtHsScript = new TextBox
            {
                Location = new Point(20, 44),
                Size = new Size(844, 166),
                Multiline = true,
                ReadOnly = true,
                ScrollBars = ScrollBars.Both,
                WordWrap = false,
                BorderStyle = BorderStyle.FixedSingle,
                Font = new Font("Consolas", 8.3f),
                Anchor = AnchorStyles.Top | AnchorStyles.Left | AnchorStyles.Right | AnchorStyles.Bottom
            };

            cardHsScr.Controls.AddRange(new Control[] { lblHsScriptTitle, btnHsScrStart, btnHsScrStop, btnHsScrCopy, btnHsScrSave, txtHsScript });
            pnlHotspot.Controls.Add(cardHsScr);

            ApplyHotspotSettingsToControls();
            LayoutHotspotGatewayCard();
            UpdateHotspotControlStates();
            RefreshHotspotValidation();
            RefreshHotspotScript();
        }

        private void ResolveAutoHotspotGateway(out string gw, out string mask, out string dhcpStart, out string dhcpEnd)
        {
            string mainIp = txtIp != null ? txtIp.Text.Trim() : "";
            string mainMask = txtMask != null ? txtMask.Text.Trim() : "255.255.255.0";
            string[,] candidates = new string[,]
            {
                { "192.168.137.1", "255.255.255.0", "192.168.137.10", "192.168.137.100" },
                { "10.137.0.1",    "255.255.255.0", "10.137.0.10",    "10.137.0.100"    },
                { "172.24.0.1",    "255.255.255.0", "172.24.0.10",    "172.24.0.100"    },
                { "10.237.137.1",  "255.255.255.0", "10.237.137.10",  "10.237.137.100"  }
            };
            for (int i = 0; i < candidates.GetLength(0); i++)
            {
                string cGw = candidates[i, 0];
                string cMask = candidates[i, 1];
                if (!IsValidIpv4Simple(mainIp) || !SubnetsOverlap(cGw, cMask, mainIp, mainMask))
                {
                    gw = cGw;
                    mask = cMask;
                    dhcpStart = candidates[i, 2];
                    dhcpEnd = candidates[i, 3];
                    return;
                }
            }
            gw = "10.237.137.1";
            mask = "255.255.255.0";
            dhcpStart = "10.237.137.10";
            dhcpEnd = "10.237.137.100";
        }

        private void ApplyAutoHotspotGateway()
        {
            string gw, mask, startIp, endIp;
            ResolveAutoHotspotGateway(out gw, out mask, out startIp, out endIp);
            hsDedicatedGw = true;
            hsGwIp = gw;
            hsMask = mask;
            hsDhcpStart = startIp;
            hsDhcpEnd = endIp;
            if (!IsValidIpv4Simple(hsDns1)) hsDns1 = "1.1.1.1";
            if (!IsValidIpv4Simple(hsDns2)) hsDns2 = "9.9.9.9";
            hsKeepMainGw = true;
            hsIsolateProxy = true;

            if (txtHsGwIp == null) return;
            suppressHsEvents = true;
            try
            {
                if (chkHsAutoGw != null) chkHsAutoGw.Checked = true;
                if (chkHsDedicatedGw != null) chkHsDedicatedGw.Checked = true;
                txtHsGwIp.Text = hsGwIp;
                txtHsMask.Text = hsMask;
                txtHsDhcpStart.Text = hsDhcpStart;
                txtHsDhcpEnd.Text = hsDhcpEnd;
                txtHsDns1.Text = hsDns1;
                txtHsDns2.Text = hsDns2;
                if (chkHsKeepMainGw != null) chkHsKeepMainGw.Checked = true;
                if (chkHsIsolateProxy != null) chkHsIsolateProxy.Checked = true;
            }
            finally { suppressHsEvents = false; }
        }

        private void SwitchHotspotToManualGateway()
        {
            if (suppressHsEvents || !hsAutoGateway) return;
            hsAutoGateway = false;
            suppressHsEvents = true;
            try
            {
                if (chkHsAutoGw != null) chkHsAutoGw.Checked = false;
            }
            finally { suppressHsEvents = false; }
        }

        private void OnHotspotAutoGatewayToggled()
        {
            if (suppressHsEvents || chkHsAutoGw == null) return;
            hsAutoGateway = chkHsAutoGw.Checked;
            if (hsAutoGateway)
            {
                ApplyAutoHotspotGateway();
                hsManualGwExpanded = false;
            }
            else
            {
                hsManualGwExpanded = true;
            }
            LayoutHotspotGatewayCard();
            UpdateHotspotManualToggleText();
            UpdateHotspotControlStates();
            UpdateHotspotButtonsAndTabs();
            RefreshHotspotValidation();
            RefreshHotspotScript();
            UpdateHotspotStatusLabels();
        }

        private void LayoutHotspotGatewayCard()
        {
            if (cardHsGw == null || pnlHsManualGw == null || cardHsScr == null) return;
            pnlHsManualGw.Visible = hsManualGwExpanded;
            cardHsGw.Height = hsManualGwExpanded ? 324 : 136;
            cardHsScr.Top = cardHsGw.Bottom + 10;
        }

        private void UpdateHotspotManualToggleText()
        {
            if (btnHsManualToggle == null) return;
            if (hsManualGwExpanded)
            {
                btnHsManualToggle.Text = isEn
                    ? "▾  Hide manual gateway settings (IP, mask, DHCP, DNS)"
                    : "▾  Приховати ручне налаштування шлюзу (IP, маска, DHCP, DNS)";
            }
            else
            {
                btnHsManualToggle.Text = isEn
                    ? "▸  Manual gateway settings (IP, mask, DHCP, DNS)"
                    : "▸  Ручне налаштування шлюзу (IP, маска, DHCP, DNS)";
            }
        }

        private static int HsVpnSourceToIndex(string src)
        {
            if (src == "singbox") return 1;
            if (src == "auto-vpn") return 2;
            if (src == "custom-adapter") return 3;
            return 0; // "tor" (isolated encrypted channel by default)
        }

        private static string HsIndexToVpnSource(int idx)
        {
            if (idx == 1) return "singbox";
            if (idx == 2) return "auto-vpn";
            if (idx == 3) return "custom-adapter";
            return "tor";
        }

        private void ApplyHotspotSettingsToControls()
        {
            if (txtHsSsid == null) return;
            if (hsAutoGateway) ApplyAutoHotspotGateway();
            suppressHsEvents = true;
            try
            {
                txtHsSsid.Text = hsSsid;
                txtHsPass.Text = hsPass;
                cmbHsBand.SelectedIndex = hsBand == "2.4ghz" ? 1 : (hsBand == "5ghz" ? 2 : 0);
                numHsMaxClients.Value = Math.Max(1, Math.Min(8, hsMaxClients));
                txtHsWifiAdapter.Text = hsWifiAdapter;
                chkHsRouteVpn.Checked = hsRouteVpn;
                if (chkHsMaxSec != null) chkHsMaxSec.Checked = hsMaxSecurity;
                cmbHsVpnSource.SelectedIndex = HsVpnSourceToIndex(hsVpnSource);
                txtHsVpnAdapter.Text = hsVpnAdapter;
                if (chkHsAutoGw != null) chkHsAutoGw.Checked = hsAutoGateway;
                chkHsDedicatedGw.Checked = hsDedicatedGw;
                txtHsGwIp.Text = hsGwIp;
                txtHsMask.Text = hsMask;
                txtHsDhcpStart.Text = hsDhcpStart;
                txtHsDhcpEnd.Text = hsDhcpEnd;
                txtHsDns1.Text = hsDns1;
                txtHsDns2.Text = hsDns2;
                chkHsKeepMainGw.Checked = hsKeepMainGw;
                chkHsIsolateProxy.Checked = hsIsolateProxy;
                numHsHttpPort.Value = Math.Max(1, Math.Min(65535, hsHttpPort));
                numHsSocksPort.Value = Math.Max(1, Math.Min(65535, hsSocksPort));
                chkHsAutoRollback.Checked = hsAutoRollback;
            }
            finally { suppressHsEvents = false; }
            LayoutHotspotGatewayCard();
            UpdateHotspotManualToggleText();
            UpdateHotspotControlStates();
            RefreshHotspotValidation();
            RefreshHotspotScript();
            UpdateHotspotStatusLabels();
        }

        private void OnHotspotMaxSecurityToggled()
        {
            if (suppressHsEvents || chkHsMaxSec == null) return;
            hsMaxSecurity = chkHsMaxSec.Checked;
            if (hsMaxSecurity)
            {
                suppressHsEvents = true;
                try
                {
                    hsRouteVpn = true;
                    hsDedicatedGw = true;
                    hsKeepMainGw = true;
                    hsIsolateProxy = true;
                    hsAutoRollback = true;
                    hsDns1 = "1.1.1.1";
                    hsDns2 = "9.9.9.9";
                    if (string.IsNullOrEmpty(hsPass) || hsPass.Length < 12) hsPass = GenerateHotspotPassword();
                    if (hsVpnSource != "tor" && hsVpnSource != "singbox")
                    {
                        if (vpnProtocol == "vless" || vpnProtocol == "hysteria2" || vpnProtocol == "tuic")
                        {
                            hsVpnSource = "singbox";
                            hsHttpPort = singBoxConnected ? activeHttpPort : 10809;
                            hsSocksPort = singBoxConnected ? activeSocksPort : 10808;
                        }
                        else
                        {
                            hsVpnSource = "tor";
                            hsHttpPort = torConnected ? activeHttpPort : splitHttpPort;
                            hsSocksPort = torConnected ? activeSocksPort : splitSocksPort;
                        }
                    }
                    chkHsRouteVpn.Checked = true;
                    chkHsDedicatedGw.Checked = true;
                    chkHsKeepMainGw.Checked = true;
                    chkHsIsolateProxy.Checked = true;
                    chkHsAutoRollback.Checked = true;
                    txtHsDns1.Text = hsDns1;
                    txtHsDns2.Text = hsDns2;
                    txtHsPass.Text = hsPass;
                    cmbHsVpnSource.SelectedIndex = HsVpnSourceToIndex(hsVpnSource);
                    numHsHttpPort.Value = Math.Max(1, Math.Min(65535, hsHttpPort));
                    numHsSocksPort.Value = Math.Max(1, Math.Min(65535, hsSocksPort));
                }
                finally { suppressHsEvents = false; }
            }
            UpdateHotspotControlStates();
            UpdateHotspotButtonsAndTabs();
            RefreshHotspotValidation();
            RefreshHotspotScript();
            UpdateHotspotStatusLabels();
        }

        private async Task<bool> EnsureHotspotIsolatedTunnelAsync()
        {
            // Stage 2 of the 3-stage isolated Wi-Fi Hotspot pipeline:
            // Starts an isolated encrypted Tor or sing-box tunnel with applySystemProxy = false
            // so the PC's main network, WinINET/WinHTTP proxy, gateway, DNS, and PC apps (WhatsApp, etc.) remain 100% UNTOUCHED.
            if (!hsRouteVpn) return true;
            if (hsVpnSource != "tor" && hsVpnSource != "singbox") return true;

            if (hsVpnSource == "singbox")
            {
                if (!singBoxConnected)
                {
                    string uriTxt = txtVpnUri != null ? txtVpnUri.Text.Trim() : "";
                    string sbErr;
                    string det = "";
                    if (!string.IsNullOrEmpty(uriTxt))
                    {
                        if (Regex.IsMatch(uriTxt, "^vless://", RegexOptions.IgnoreCase)) det = "vless";
                        else if (Regex.IsMatch(uriTxt, "^(hysteria2|hy2)://", RegexOptions.IgnoreCase)) det = "hysteria2";
                        else if (Regex.IsMatch(uriTxt, "^tuic://", RegexOptions.IgnoreCase)) det = "tuic";
                    }
                    if (!string.IsNullOrEmpty(det) && !string.IsNullOrEmpty(BuildSingBoxConfigFromUri(det, uriTxt, true, out sbErr)))
                    {
                        vpnProtocol = det;
                        if (cmbVpnProto != null) cmbVpnProto.SelectedIndex = GetVpnProtocolIndex(vpnProtocol);
                        AppendLog(isEn
                            ? "Hotspot isolated channel: starting sing-box (" + det.ToUpperInvariant() + ") without touching PC system proxy..."
                            : "Ізольований канал Wi-Fi: запуск sing-box (" + det.ToUpperInvariant() + ") без зміни мережі/проксі ПК...");
                        await ConnectSingBoxAsync(false);
                        if (singBoxConnected) hsOwnedTunnel = true;
                    }
                    else
                    {
                        // No valid VLESS/Hysteria2/TUIC URI configured -> fall back cleanly to isolated Tor
                        hsVpnSource = "tor";
                        suppressHsEvents = true;
                        try { if (cmbHsVpnSource != null) cmbHsVpnSource.SelectedIndex = HsVpnSourceToIndex("tor"); }
                        finally { suppressHsEvents = false; }
                        AppendLog(isEn
                            ? "Hotspot isolated channel: no sing-box URI set, falling back to isolated encrypted Tor (PC network untouched)..."
                            : "Ізольований канал Wi-Fi: URI для sing-box не задано, перемикання на ізольований зашифрований Tor (мережа ПК без змін)...");
                    }
                }
                if (singBoxConnected)
                {
                    hsHttpPort = activeHttpPort > 0 ? activeHttpPort : hsHttpPort;
                    hsSocksPort = activeSocksPort > 0 ? activeSocksPort : hsSocksPort;
                    suppressHsEvents = true;
                    try
                    {
                        if (numHsHttpPort != null) numHsHttpPort.Value = Math.Max(1, Math.Min(65535, hsHttpPort));
                        if (numHsSocksPort != null) numHsSocksPort.Value = Math.Max(1, Math.Min(65535, hsSocksPort));
                    }
                    finally { suppressHsEvents = false; }
                    return true;
                }
            }

            if (hsVpnSource == "tor")
            {
                if (!torConnected)
                {
                    AppendLog(isEn
                        ? "Hotspot isolated channel: starting encrypted Tor proxy strictly for Wi-Fi Hotspot (PC network & proxy untouched)..."
                        : "Ізольований канал Wi-Fi: запуск зашифрованого проксі Tor тільки для точки Wi-Fi (мережа та проксі ПК не змінюються)...");
                    await ConnectTorAsync(false);
                    if (torConnected) hsOwnedTunnel = true;
                }
                if (torConnected)
                {
                    hsHttpPort = activeHttpPort > 0 ? activeHttpPort : hsHttpPort;
                    hsSocksPort = activeSocksPort > 0 ? activeSocksPort : hsSocksPort;
                    suppressHsEvents = true;
                    try
                    {
                        if (numHsHttpPort != null) numHsHttpPort.Value = Math.Max(1, Math.Min(65535, hsHttpPort));
                        if (numHsSocksPort != null) numHsSocksPort.Value = Math.Max(1, Math.Min(65535, hsSocksPort));
                    }
                    finally { suppressHsEvents = false; }
                    return true;
                }
                return false;
            }
            return true;
        }

        private async Task EnableHotspotMaxSecurityAsync()
        {
            if (hsBusy) return;
            hsMaxSecurity = true;
            if (chkHsMaxSec != null)
            {
                suppressHsEvents = true;
                try { chkHsMaxSec.Checked = true; } finally { suppressHsEvents = false; }
            }
            OnHotspotMaxSecurityToggled();

            // STRICT ISOLATION: NEVER modify PC global proxy, PC DNS, or PC Kill Switch.
            // Only configure Hotspot-scoped encryption, isolated tunnel (applySystemProxy = false), and Hotspot interface firewall rules.
            if (hsVpnSource != "tor" && hsVpnSource != "singbox")
            {
                string uriTxt = txtVpnUri != null ? txtVpnUri.Text.Trim() : "";
                string sbErr;
                bool hasSb = false;
                if (!string.IsNullOrEmpty(uriTxt))
                {
                    string det = Regex.IsMatch(uriTxt, "^vless://", RegexOptions.IgnoreCase) ? "vless"
                        : (Regex.IsMatch(uriTxt, "^(hysteria2|hy2)://", RegexOptions.IgnoreCase) ? "hysteria2"
                        : (Regex.IsMatch(uriTxt, "^tuic://", RegexOptions.IgnoreCase) ? "tuic" : ""));
                    if (!string.IsNullOrEmpty(det) && !string.IsNullOrEmpty(BuildSingBoxConfigFromUri(det, uriTxt, true, out sbErr)))
                    {
                        hsVpnSource = "singbox";
                        hasSb = true;
                    }
                }
                if (!hasSb) hsVpnSource = "tor";
                suppressHsEvents = true;
                try { if (cmbHsVpnSource != null) cmbHsVpnSource.SelectedIndex = HsVpnSourceToIndex(hsVpnSource); }
                finally { suppressHsEvents = false; }
            }

            SaveSettings();
            RefreshHotspotScript();
            UpdateHotspotStatusLabels();

            // Start (or restart) Wi-Fi Hotspot — ToggleHotspotAsync will automatically start the isolated tunnel (applySystemProxy=false)
            if (hsActive) hsActive = false;
            await ToggleHotspotAsync();
        }

        private void OnHotspotFieldChanged()
        {
            if (suppressHsEvents || txtHsSsid == null) return;
            hsSsid = txtHsSsid.Text.Trim();
            hsPass = txtHsPass.Text;
            hsBand = cmbHsBand.SelectedIndex == 1 ? "2.4ghz" : (cmbHsBand.SelectedIndex == 2 ? "5ghz" : "auto");
            hsMaxClients = (int)numHsMaxClients.Value;
            hsWifiAdapter = txtHsWifiAdapter.Text.Trim();
            hsRouteVpn = chkHsRouteVpn.Checked;
            if (chkHsMaxSec != null) hsMaxSecurity = chkHsMaxSec.Checked;
            hsVpnSource = HsIndexToVpnSource(cmbHsVpnSource.SelectedIndex);
            hsVpnAdapter = txtHsVpnAdapter.Text.Trim();
            if (chkHsAutoGw != null) hsAutoGateway = chkHsAutoGw.Checked;
            hsDedicatedGw = chkHsDedicatedGw.Checked;
            hsGwIp = txtHsGwIp.Text.Trim();
            hsMask = txtHsMask.Text.Trim();
            hsDhcpStart = txtHsDhcpStart.Text.Trim();
            hsDhcpEnd = txtHsDhcpEnd.Text.Trim();
            hsDns1 = txtHsDns1.Text.Trim();
            hsDns2 = txtHsDns2.Text.Trim();
            hsKeepMainGw = chkHsKeepMainGw.Checked;
            hsIsolateProxy = chkHsIsolateProxy.Checked;
            hsHttpPort = (int)numHsHttpPort.Value;
            hsSocksPort = (int)numHsSocksPort.Value;
            hsAutoRollback = chkHsAutoRollback.Checked;

            RefreshHotspotValidation();
            RefreshHotspotScript();
            UpdateHotspotStatusLabels();
        }

        private void OnHotspotGatewayIpEdited()
        {
            if (suppressHsEvents || txtHsGwIp == null) return;
            SwitchHotspotToManualGateway();
            string gw = txtHsGwIp.Text.Trim();
            string[] oct = gw.Split('.');
            if (oct.Length == 4 && IsValidIpv4Simple(gw))
            {
                suppressHsEvents = true;
                try
                {
                    string pref = oct[0] + "." + oct[1] + "." + oct[2] + ".";
                    if (txtHsDhcpStart != null) txtHsDhcpStart.Text = pref + "10";
                    if (txtHsDhcpEnd != null) txtHsDhcpEnd.Text = pref + "100";
                }
                finally { suppressHsEvents = false; }
            }
            OnHotspotFieldChanged();
        }

        private void ApplyHotspotGatewayPreset(string gw, string mask, string startIp, string endIp)
        {
            suppressHsEvents = true;
            try
            {
                hsAutoGateway = false;
                if (chkHsAutoGw != null) chkHsAutoGw.Checked = false;
                if (chkHsDedicatedGw != null) chkHsDedicatedGw.Checked = true;
                if (txtHsGwIp != null) txtHsGwIp.Text = gw;
                if (txtHsMask != null) txtHsMask.Text = mask;
                if (txtHsDhcpStart != null) txtHsDhcpStart.Text = startIp;
                if (txtHsDhcpEnd != null) txtHsDhcpEnd.Text = endIp;
            }
            finally { suppressHsEvents = false; }
            OnHotspotFieldChanged();
            UpdateHotspotControlStates();
        }

        private void UpdateHotspotControlStates()
        {
            if (cmbHsVpnSource == null) return;
            bool vpnOn = chkHsRouteVpn.Checked;
            string src = HsIndexToVpnSource(cmbHsVpnSource.SelectedIndex);
            bool proxyMode = vpnOn && (src == "tor" || src == "singbox");
            bool adapterMode = vpnOn && (src == "auto-vpn" || src == "custom-adapter");
            cmbHsVpnSource.Enabled = vpnOn;
            txtHsVpnAdapter.Enabled = adapterMode;
            numHsHttpPort.Enabled = proxyMode;
            numHsSocksPort.Enabled = proxyMode;
            chkHsIsolateProxy.Enabled = proxyMode;

            bool gwOn = chkHsDedicatedGw.Checked;
            txtHsGwIp.Enabled = gwOn;
            txtHsMask.Enabled = gwOn;
            txtHsDhcpStart.Enabled = gwOn;
            txtHsDhcpEnd.Enabled = gwOn;
            txtHsDns1.Enabled = gwOn;
            txtHsDns2.Enabled = gwOn;
            chkHsKeepMainGw.Enabled = gwOn;
        }

        private void SyncHotspotFromActiveVpn()
        {
            suppressHsEvents = true;
            try
            {
                chkHsRouteVpn.Checked = true;
                if (vpnProtocol == "tor")
                {
                    cmbHsVpnSource.SelectedIndex = HsVpnSourceToIndex("tor");
                    numHsHttpPort.Value = Math.Max(1, Math.Min(65535, torConnected ? activeHttpPort : splitHttpPort));
                    numHsSocksPort.Value = Math.Max(1, Math.Min(65535, torConnected ? activeSocksPort : splitSocksPort));
                }
                else if (vpnProtocol == "vless" || vpnProtocol == "hysteria2" || vpnProtocol == "tuic")
                {
                    cmbHsVpnSource.SelectedIndex = HsVpnSourceToIndex("singbox");
                    numHsHttpPort.Value = Math.Max(1, Math.Min(65535, singBoxConnected ? activeHttpPort : 10809));
                    numHsSocksPort.Value = Math.Max(1, Math.Min(65535, singBoxConnected ? activeSocksPort : 10808));
                }
                else
                {
                    cmbHsVpnSource.SelectedIndex = HsVpnSourceToIndex("auto-vpn");
                    if (!string.IsNullOrEmpty(vpnProfileName)) txtHsVpnAdapter.Text = vpnProfileName;
                }
            }
            finally { suppressHsEvents = false; }
            OnHotspotFieldChanged();
            UpdateHotspotControlStates();
            AppendLog(isEn ? "Wi-Fi Hotspot synced with active VPN mode (" + vpnProtocol + ")." : "Точку Wi-Fi синхронізовано з активним режимом VPN (" + vpnProtocol + ").");
        }

        private static string GenerateHotspotPassword()
        {
            const string chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$";
            const int targetLen = 16;
            int maxValid = 256 - (256 % chars.Length);
            StringBuilder sb = new StringBuilder(targetLen);
            byte[] buf = new byte[32];
            using (var rng = System.Security.Cryptography.RandomNumberGenerator.Create())
            {
                while (sb.Length < targetLen)
                {
                    rng.GetBytes(buf);
                    for (int i = 0; i < buf.Length && sb.Length < targetLen; i++)
                    {
                        if (buf[i] < maxValid) sb.Append(chars[buf[i] % chars.Length]);
                    }
                }
            }
            return sb.ToString();
        }

        private static bool IsValidIpv4Simple(string ip)
        {
            if (string.IsNullOrEmpty(ip)) return false;
            string[] p = ip.Trim().Split('.');
            if (p.Length != 4) return false;
            for (int i = 0; i < 4; i++)
            {
                int n = 0;
                if (!int.TryParse(p[i], out n) || n < 0 || n > 255) return false;
            }
            return true;
        }

        private static uint Ipv4ToUint(string ip)
        {
            string[] p = ip.Trim().Split('.');
            if (p.Length != 4) return 0;
            uint a = 0, b = 0, c = 0, d = 0;
            if (!uint.TryParse(p[0], out a) || !uint.TryParse(p[1], out b) || !uint.TryParse(p[2], out c) || !uint.TryParse(p[3], out d)) return 0;
            return (a << 24) | (b << 16) | (c << 8) | d;
        }

        private static bool IsPrivateRfc1918(string ip)
        {
            if (!IsValidIpv4Simple(ip)) return false;
            string[] p = ip.Trim().Split('.');
            int a = int.Parse(p[0]);
            int b = int.Parse(p[1]);
            if (a == 10) return true;
            if (a == 172 && b >= 16 && b <= 31) return true;
            if (a == 192 && b == 168) return true;
            return false;
        }

        private static int MaskToCidrPrefix(string mask)
        {
            if (!IsValidIpv4Simple(mask)) return 24;
            uint m = Ipv4ToUint(mask);
            int bits = 0;
            bool zeroSeen = false;
            for (int i = 31; i >= 0; i--)
            {
                bool one = ((m >> i) & 1u) == 1u;
                if (one)
                {
                    if (zeroSeen) return -1;
                    bits++;
                }
                else
                {
                    zeroSeen = true;
                }
            }
            return bits;
        }

        private static bool SubnetsOverlap(string ipA, string maskA, string ipB, string maskB)
        {
            if (!IsValidIpv4Simple(ipA) || !IsValidIpv4Simple(maskA) || !IsValidIpv4Simple(ipB) || !IsValidIpv4Simple(maskB)) return false;
            uint mA = Ipv4ToUint(maskA);
            uint mB = Ipv4ToUint(maskB);
            uint common = mA & mB;
            return (Ipv4ToUint(ipA) & common) == (Ipv4ToUint(ipB) & common);
        }

        private static string GetNetworkCidr(string gwIp, string mask)
        {
            int pfx = MaskToCidrPrefix(mask);
            if (pfx < 8 || pfx > 30) pfx = 24;
            uint net = Ipv4ToUint(gwIp) & Ipv4ToUint(mask);
            return ((net >> 24) & 255) + "." + ((net >> 16) & 255) + "." + ((net >> 8) & 255) + "." + (net & 255) + "/" + pfx;
        }

        private static string SanitizePsSingleQuote(string raw)
        {
            return (raw ?? "").Replace("\r", "").Replace("\n", "").Replace("\0", "").Replace("'", "''").Trim();
        }

        private string ValidateHotspotConfiguration(out bool isError)
        {
            isError = false;
            if (string.IsNullOrEmpty(hsSsid) || hsSsid.Length > 32)
            {
                isError = true;
                return isEn ? "Error: Wi-Fi SSID must be 1–32 characters." : "Помилка: назва Wi-Fi (SSID) має містити від 1 до 32 символів.";
            }
            if (string.IsNullOrEmpty(hsPass) || hsPass.Length < 8 || hsPass.Length > 63)
            {
                isError = true;
                return isEn ? "Error: WPA2/WPA3 passphrase must be 8–63 characters." : "Помилка: пароль WPA2/WPA3 має містити від 8 до 63 символів.";
            }
            if (hsDedicatedGw)
            {
                if (!IsValidIpv4Simple(hsGwIp) || !IsPrivateRfc1918(hsGwIp))
                {
                    isError = true;
                    return isEn ? "Error: Dedicated Hotspot gateway must be a private RFC 1918 IPv4 (192.168.x.x, 10.x.x.x, or 172.16–31.x.x)." : "Помилка: шлюз точки Wi-Fi має бути приватною IPv4-адресою (192.168.x.x, 10.x.x.x або 172.16–31.x.x).";
                }
                int pfx = MaskToCidrPrefix(hsMask);
                if (pfx < 16 || pfx > 29)
                {
                    isError = true;
                    return isEn ? "Error: Invalid Hotspot subnet mask (use e.g. 255.255.255.0)." : "Помилка: некоректна маска підмережі Wi-Fi (наприклад, 255.255.255.0).";
                }
                if (!IsValidIpv4Simple(hsDns1))
                {
                    isError = true;
                    return isEn ? "Error: Primary Hotspot DNS must be a valid IPv4 address." : "Помилка: основний DNS для Wi-Fi має бути коректною IPv4-адресою.";
                }
                string mainIp = txtIp != null ? txtIp.Text.Trim() : "";
                string mainMask = txtMask != null ? txtMask.Text.Trim() : "255.255.255.0";
                if (IsValidIpv4Simple(mainIp) && SubnetsOverlap(hsGwIp, hsMask, mainIp, mainMask))
                {
                    isError = true;
                    return isEn
                        ? "Conflict: Hotspot subnet overlaps your PC's main LAN (" + mainIp + "). Pick another preset like 10.137.0.1/24."
                        : "Конфлікт: підмережа Wi-Fi перетинається з основною мережею ПК (" + mainIp + "). Оберіть інший шлюз, наприклад 10.137.0.1/24.";
                }
            }
            if (hsRouteVpn && hsVpnSource == "custom-adapter" && string.IsNullOrEmpty(hsVpnAdapter))
            {
                return isEn ? "Warning: Specify the exact VPN adapter name (e.g. WireGuard or OpenVPN TAP)." : "Увага: вкажіть точну назву VPN-адаптера (наприклад WireGuard або OpenVPN TAP).";
            }
            if (hsRouteVpn && hsVpnSource == "tor" && !torConnected)
            {
                return isEn
                    ? "Ready (Isolated): Clicking Start will auto-launch encrypted Tor ONLY for Wi-Fi Hotspot (PC network & apps untouched)."
                    : "Готово (ізольовано): при запуску автоматично увімкнеться зашифрований Tor ТІЛЬКИ для Wi-Fi (мережа та програми ПК не зміняться).";
            }
            if (hsRouteVpn && hsVpnSource == "singbox" && !singBoxConnected)
            {
                return isEn
                    ? "Ready (Isolated): Clicking Start will auto-launch sing-box (or Tor fallback) ONLY for Wi-Fi Hotspot (PC network untouched)."
                    : "Готово (ізольовано): при запуску автоматично увімкнеться sing-box (або Tor) ТІЛЬКИ для Wi-Fi (мережа ПК не зміниться).";
            }
            return isEn
                ? "Ready: 1) PC network UNTOUCHED  →  2) Isolated encrypted channel  →  3) Wi-Fi Hotspot (" + (hsDedicatedGw ? hsGwIp + "/" + MaskToCidrPrefix(hsMask) : "Windows default") + ")."
                : "Готово: 1) Мережа ПК БЕЗ ЗМІН  →  2) Ізольований шифрований канал  →  3) Точка Wi-Fi (" + (hsDedicatedGw ? hsGwIp + "/" + MaskToCidrPrefix(hsMask) : "стандартний Windows") + ").";
        }

        private void RefreshHotspotValidation()
        {
            if (lblHsValidation == null) return;
            bool isErr = false;
            string msg = ValidateHotspotConfiguration(out isErr);
            lblHsValidation.Text = msg;
            if (isErr) lblHsValidation.ForeColor = Color.FromArgb(248, 113, 113);
            else if (msg.StartsWith("Note:") || msg.StartsWith("Warning:") || msg.StartsWith("Увага:") || msg.StartsWith("Підказка:"))
                lblHsValidation.ForeColor = Color.FromArgb(251, 191, 36);
            else
                lblHsValidation.ForeColor = Color.FromArgb(52, 211, 153);
        }

        private string BuildHotspotStartPsScript()
        {
            string ssid = SanitizePsSingleQuote(string.IsNullOrEmpty(hsSsid) ? "ANM-VPN-Hotspot" : hsSsid);
            string pass = SanitizePsSingleQuote(string.IsNullOrEmpty(hsPass) ? "VpnShare2026!" : hsPass);
            string wifiAd = SanitizePsSingleQuote(string.IsNullOrEmpty(hsWifiAdapter) ? "Wi-Fi" : hsWifiAdapter);
            string gw = IsValidIpv4Simple(hsGwIp) ? hsGwIp : "192.168.137.1";
            string mask = IsValidIpv4Simple(hsMask) ? hsMask : "255.255.255.0";
            int pfx = MaskToCidrPrefix(mask);
            if (pfx < 16 || pfx > 29) pfx = 24;
            string dns1 = IsValidIpv4Simple(hsDns1) ? hsDns1 : "1.1.1.1";
            string dns2 = IsValidIpv4Simple(hsDns2) ? hsDns2 : "9.9.9.9";
            string vpnAdapter = SanitizePsSingleQuote(hsVpnAdapter);
            int httpP = Math.Max(1, Math.Min(65535, hsHttpPort));
            int socksP = Math.Max(1, Math.Min(65535, hsSocksPort));
            string winrtBand = hsBand == "5ghz" ? "FiveGigahertz" : (hsBand == "auto" ? "Auto" : "TwoPointFourGigahertz");
            string bt = ((char)96).ToString();

            StringBuilder sb = new StringBuilder();
            sb.AppendLine("# Advanced Network Master v" + AppVersion + " — 3-Stage Isolated Wi-Fi Hotspot (Engine 1: WinRT Mobile Hotspot)");
            sb.AppendLine("# Stage 1: PC Main Network UNTOUCHED (no WinINET/WinHTTP proxy, no PC gateway or PC DNS edits)");
            sb.AppendLine("# Stage 2: Isolated Encrypted Proxy/VPN Channel (" + (hsRouteVpn ? hsVpnSource : "direct") + ", Protection & Encryption: " + (hsMaxSecurity ? "ON" : "OFF") + ")");
            sb.AppendLine("# Stage 3: Wi-Fi Hotspot Broadcast on Isolated Gateway (" + gw + "/" + pfx + ")");
            sb.AppendLine("$ProgressPreference = 'SilentlyContinue'");
            sb.AppendLine("$ErrorActionPreference = 'Continue'");
            sb.AppendLine("$Ssid = '" + ssid + "'");
            sb.AppendLine("$Pass = '" + pass + "'");
            sb.AppendLine("$HotspotGw = '" + gw + "'");
            sb.AppendLine("$HotspotPrefix = " + pfx);
            sb.AppendLine("$HotspotDns = @('" + dns1 + "', '" + dns2 + "')");
            sb.AppendLine();

            sb.AppendLine("# === STAGE 1: AUTO-PROVISION ALL WINDOWS 11 (incl. 25H2 Build 26200) HOTSPOT PREREQUISITES ===");
            sb.AppendLine("# Main PC LAN / Gateway / DNS / WinINET / WinHTTP Proxy remain 100% UNTOUCHED.");
            sb.AppendLine("$script:wfdEnabledNow = $false");
            sb.AppendLine("$script:physWifi = $null");
            sb.AppendLine("$script:wlanApiInfo = 'NotRun'");
            sb.AppendLine("$script:wfdPnpInfo = 'Unknown'");
            sb.AppendLine("$script:airplaneMode = '0'");
            sb.AppendLine("$script:hsTrace = ''");
            sb.AppendLine("$script:activeMgr = $null");
            sb.AppendLine("$script:chosenProfName = 'None'");
            sb.AppendLine("$script:lastAddErr = ''");
            sb.AppendLine("$script:tetherProfiles = @()");
            sb.AppendLine("function Clear-StaleIcsBindings {");
            sb.AppendLine("  try {");
            sb.AppendLine("    $hnet = New-Object -ComObject HNetCfg.HNetShare");
            sb.AppendLine("    foreach ($conn in $hnet.EnumEveryConnection) {");
            sb.AppendLine("      try {");
            sb.AppendLine("        $sc = $hnet.INetSharingConfigurationForINetConnection($conn)");
            sb.AppendLine("        if ($sc -and $sc.SharingEnabled) { $sc.DisableSharing() }");
            sb.AppendLine("      } catch {}");
            sb.AppendLine("    }");
            sb.AppendLine("    try { [System.Runtime.InteropServices.Marshal]::ReleaseComObject($hnet) | Out-Null } catch {}");
            sb.AppendLine("  } catch {}");
            sb.AppendLine("}");
            sb.AppendLine("function Invoke-HotspotAutoProvision($runScan) {");
            sb.AppendLine("  try {");
            sb.AppendLine("    # 1. Clean non-standard SharedAccess\\Enabled value if present; configure icssvc idle timeout & unblock sharing policies");
            sb.AppendLine("    $legacySaKey = 'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\SharedAccess'");
            sb.AppendLine("    if (Test-Path $legacySaKey) {");
            sb.AppendLine("      if ($null -ne (Get-ItemProperty -Path $legacySaKey -Name 'Enabled' -ErrorAction SilentlyContinue).Enabled) {");
            sb.AppendLine("        Remove-ItemProperty -Path $legacySaKey -Name 'Enabled' -ErrorAction SilentlyContinue");
            sb.AppendLine("      }");
            sb.AppendLine("    }");
            sb.AppendLine("    $icsSetKey = 'HKLM:\\SYSTEM\\CurrentControlSet\\Services\\icssvc\\Settings'");
            sb.AppendLine("    if (-not (Test-Path $icsSetKey)) { New-Item -Path $icsSetKey -Force -ErrorAction SilentlyContinue | Out-Null }");
            sb.AppendLine("    Set-ItemProperty -Path $icsSetKey -Name 'PeerlessTimeoutEnabled' -Value 0 -Type DWord -ErrorAction SilentlyContinue");
            sb.AppendLine("    Set-ItemProperty -Path $icsSetKey -Name 'PeerlessTimeout' -Value 120 -Type DWord -ErrorAction SilentlyContinue");
            sb.AppendLine("    $ncPol = 'HKLM:\\SOFTWARE\\Policies\\Microsoft\\Windows\\NetworkConnections'");
            sb.AppendLine("    if (Test-Path $ncPol) {");
            sb.AppendLine("      $blk = (Get-ItemProperty -Path $ncPol -Name 'NC_ShowSharedAccessUI' -ErrorAction SilentlyContinue).NC_ShowSharedAccessUI");
            sb.AppendLine("      if ($null -ne $blk -and [int]$blk -eq 0) { Remove-ItemProperty -Path $ncPol -Name 'NC_ShowSharedAccessUI' -ErrorAction SilentlyContinue }");
            sb.AppendLine("    }");
            sb.AppendLine("    $ncsiPol = 'HKLM:\\SOFTWARE\\Policies\\Microsoft\\Windows\\NetworkConnectivityStatusIndicator'");
            sb.AppendLine("    if (Test-Path $ncsiPol) {");
            sb.AppendLine("      $blk2 = (Get-ItemProperty -Path $ncsiPol -Name 'FBlockDefaultNetworkSharing' -ErrorAction SilentlyContinue).FBlockDefaultNetworkSharing");
            sb.AppendLine("      if ($null -ne $blk2 -and [int]$blk2 -ne 0) { Set-ItemProperty -Path $ncsiPol -Name 'FBlockDefaultNetworkSharing' -Value 0 -Type DWord -ErrorAction SilentlyContinue }");
            sb.AppendLine("    }");
            sb.AppendLine("    $apKey = 'HKLM:\\SYSTEM\\CurrentControlSet\\Control\\RadioManagement\\SystemRadioState'");
            sb.AppendLine("    if (Test-Path $apKey) {");
            sb.AppendLine("      $apVal = (Get-ItemProperty -Path $apKey -ErrorAction SilentlyContinue).'(default)'");
            sb.AppendLine("      if ($null -ne $apVal) { $script:airplaneMode = $apVal.ToString() }");
            sb.AppendLine("    }");
            sb.AppendLine("    # 2. Ensure core hotspot services are enabled & running (Intel 7260 requires SharedAccess ready on Attempt 1)");
            sb.AppendLine("    foreach ($svcName in @('WlanSvc','RmSvc','WdiServiceHost','BFE','MpsSvc','iphlpsvc','SharedAccess','icssvc')) {");
            sb.AppendLine("      $svc = Get-Service -Name $svcName -ErrorAction SilentlyContinue");
            sb.AppendLine("      if ($svc) {");
            sb.AppendLine("        $stType = (Get-CimInstance Win32_Service -Filter (\"Name='\" + $svcName + \"'\") -ErrorAction SilentlyContinue).StartMode");
            sb.AppendLine("        if ($stType -eq 'Disabled') { Set-Service -Name $svcName -StartupType Manual -ErrorAction SilentlyContinue }");
            sb.AppendLine("      }");
            sb.AppendLine("    }");
            sb.AppendLine("    Set-Service -Name 'WlanSvc' -StartupType Automatic -ErrorAction SilentlyContinue");
            sb.AppendLine("    foreach ($coreSvc in @('WlanSvc','RmSvc','WdiServiceHost','BFE','MpsSvc','iphlpsvc','SharedAccess')) {");
            sb.AppendLine("      if ((Get-Service -Name $coreSvc -ErrorAction SilentlyContinue).Status -ne 'Running') { Start-Service -Name $coreSvc -ErrorAction SilentlyContinue }");
            sb.AppendLine("    }");
            sb.AppendLine("    # 3. Re-enable PRESENT disabled Wi-Fi Direct / Wi-Fi PnP devices");
            sb.AppendLine("    $wfdDevs = Get-PnpDevice -Class Net -ErrorAction SilentlyContinue | Where-Object { $_.FriendlyName -match 'Wi-Fi Direct|Hosted Network|Wi-Fi|Wireless|WLAN|802\\.11' }");
            sb.AppendLine("    $wfdStates = @()");
            sb.AppendLine("    foreach ($dev in $wfdDevs) {");
            sb.AppendLine("      $isPres = [bool]$dev.Present");
            sb.AppendLine("      if ($isPres -and ($dev.ConfigManagerErrorCode -eq 22 -or $dev.Status -eq 'Error')) {");
            sb.AppendLine("        Enable-PnpDevice -InstanceId $dev.InstanceId -Confirm:$false -ErrorAction SilentlyContinue");
            sb.AppendLine("        $script:wfdEnabledNow = $true");
            sb.AppendLine("      }");
            sb.AppendLine("      if ($dev.FriendlyName -match 'Wi-Fi Direct') { $wfdStates += ($dev.Status + ':' + $(if ($isPres) { 'P' } else { 'NP' })) }");
            sb.AppendLine("    }");
            sb.AppendLine("    $script:wfdPnpInfo = if ($wfdStates.Count -gt 0) { ($wfdStates -join ',') } else { 'NoWfdDev' }");
            sb.AppendLine("    $hidAdaps = Get-NetAdapter -IncludeHidden -ErrorAction SilentlyContinue | Where-Object { ($_.InterfaceDescription -match 'Wi-Fi Direct|Hosted Network|Wi-Fi|Wireless|WLAN|802\\.11' -or $_.Name -match 'Wi-Fi|WLAN') -and $_.Status -eq 'Disabled' }");
            sb.AppendLine("    foreach ($ha in $hidAdaps) {");
            sb.AppendLine("      Enable-NetAdapter -Name $ha.Name -Confirm:$false -ErrorAction SilentlyContinue");
            sb.AppendLine("      $script:wfdEnabledNow = $true");
            sb.AppendLine("    }");
            sb.AppendLine("    # 4. Wake physical Wi-Fi NIC out of D3 power-save sleep & ensure WlanSvc autoconfig is ON");
            sb.AppendLine("    $script:physWifi = Get-NetAdapter -Name '" + wifiAd + "' -ErrorAction SilentlyContinue");
            sb.AppendLine("    if (-not $script:physWifi) { $script:physWifi = Get-NetAdapter -Physical -ErrorAction SilentlyContinue | Where-Object { $_.InterfaceDescription -match 'Wi-Fi|Wireless|802\\.11|WLAN' -or $_.Name -match 'Wi-Fi|WLAN' } | Select-Object -First 1 }");
            sb.AppendLine("    if ($script:physWifi) {");
            sb.AppendLine("      if ($script:physWifi.Status -eq 'Disabled') { Enable-NetAdapter -Name $script:physWifi.Name -Confirm:$false -ErrorAction SilentlyContinue; $script:wfdEnabledNow = $true; Start-Sleep -Seconds 2 }");
            sb.AppendLine("      Set-NetAdapterPowerManagement -Name $script:physWifi.Name -AllowComputerToTurnOffDevice Disabled -ErrorAction SilentlyContinue");
            sb.AppendLine("      $q34 = [char]34; try { cmd /c ('netsh wlan set autoconfig enabled=yes interface=' + $q34 + $script:physWifi.Name + $q34) 2>nul | Out-Null } catch {}");
            sb.AppendLine("    }");
            sb.AppendLine("    if ($runScan) { try { cmd /c \"netsh wlan show networks\" 2>nul | Out-Null; Start-Sleep -Milliseconds 1200 } catch {} }");
            sb.AppendLine("    if ($script:wfdEnabledNow) { Start-Sleep -Seconds 2 }");
            sb.AppendLine("  } catch {}");
            sb.AppendLine("}");
            sb.AppendLine("function Wake-WlanApiRadio($doScan) {");
            sb.AppendLine("  try {");
            sb.AppendLine("    if (-not ('AnmWlanRadioHelper' -as [type])) {");
            sb.AppendLine("      $wlanSrc = @'");
            sb.AppendLine("using System;");
            sb.AppendLine("using System.Runtime.InteropServices;");
            sb.AppendLine("public static class AnmWlanRadioHelper {");
            sb.AppendLine("  [StructLayout(LayoutKind.Sequential)]");
            sb.AppendLine("  struct WLAN_PHY_RADIO_STATE { public uint dwPhyIndex; public uint dot11SoftwareRadioState; public uint dot11HardwareRadioState; }");
            sb.AppendLine("  [DllImport(\"wlanapi.dll\")] static extern uint WlanOpenHandle(uint v, IntPtr r, out uint nv, out IntPtr h);");
            sb.AppendLine("  [DllImport(\"wlanapi.dll\")] static extern uint WlanCloseHandle(IntPtr h, IntPtr r);");
            sb.AppendLine("  [DllImport(\"wlanapi.dll\")] static extern uint WlanEnumInterfaces(IntPtr h, IntPtr r, out IntPtr p);");
            sb.AppendLine("  [DllImport(\"wlanapi.dll\")] static extern void WlanFreeMemory(IntPtr p);");
            sb.AppendLine("  [DllImport(\"wlanapi.dll\")] static extern uint WlanQueryInterface(IntPtr h, ref Guid g, int op, IntPtr r, out uint sz, out IntPtr d, IntPtr vt);");
            sb.AppendLine("  [DllImport(\"wlanapi.dll\")] static extern uint WlanSetInterface(IntPtr h, ref Guid g, int op, uint sz, ref WLAN_PHY_RADIO_STATE d, IntPtr r);");
            sb.AppendLine("  [DllImport(\"wlanapi.dll\")] static extern uint WlanScan(IntPtr h, ref Guid g, IntPtr s, IntPtr ie, IntPtr r);");
            sb.AppendLine("  public static string WakeAll(bool triggerScan) {");
            sb.AppendLine("    IntPtr h = IntPtr.Zero; IntPtr lp = IntPtr.Zero;");
            sb.AppendLine("    try {");
            sb.AppendLine("      uint nv; uint rc = WlanOpenHandle(2, IntPtr.Zero, out nv, out h);");
            sb.AppendLine("      if (rc != 0) return \"OpenErr:\" + rc;");
            sb.AppendLine("      rc = WlanEnumInterfaces(h, IntPtr.Zero, out lp);");
            sb.AppendLine("      if (rc != 0 || lp == IntPtr.Zero) return \"EnumErr:\" + rc;");
            sb.AppendLine("      int cnt = Marshal.ReadInt32(lp, 0); if (cnt <= 0) return \"Ifs:0\";");
            sb.AppendLine("      int setOk = 0; int hwOff = 0; int swOff = 0; int scanOk = 0;");
            sb.AppendLine("      for (int i = 0; i < cnt; i++) {");
            sb.AppendLine("        IntPtr ip = new IntPtr(lp.ToInt64() + 8 + (long)i * 532);");
            sb.AppendLine("        byte[] gb = new byte[16]; Marshal.Copy(ip, gb, 0, 16); Guid g = new Guid(gb);");
            sb.AppendLine("        int phys = 4; IntPtr qp = IntPtr.Zero; uint qsz = 0; int ifSwOff = 0;");
            sb.AppendLine("        if (WlanQueryInterface(h, ref g, 4, IntPtr.Zero, out qsz, out qp, IntPtr.Zero) == 0 && qp != IntPtr.Zero) {");
            sb.AppendLine("          try {");
            sb.AppendLine("            int n = Marshal.ReadInt32(qp, 0); if (n > 0 && n <= 16) phys = n;");
            sb.AppendLine("            if (qsz >= (uint)(4 + phys * 12)) {");
            sb.AppendLine("              for (int p = 0; p < phys; p++) {");
            sb.AppendLine("                if (Marshal.ReadInt32(qp, 4 + p * 12 + 4) == 2) { swOff++; ifSwOff++; }");
            sb.AppendLine("                if (Marshal.ReadInt32(qp, 4 + p * 12 + 8) == 2) hwOff++;");
            sb.AppendLine("              }");
            sb.AppendLine("            }");
            sb.AppendLine("          } finally { WlanFreeMemory(qp); }");
            sb.AppendLine("        }");
            sb.AppendLine("        if (ifSwOff > 0 || triggerScan) {");
            sb.AppendLine("          for (uint p = 0; p < (uint)phys; p++) {");
            sb.AppendLine("            WLAN_PHY_RADIO_STATE st = new WLAN_PHY_RADIO_STATE(); st.dwPhyIndex = p; st.dot11SoftwareRadioState = 1; st.dot11HardwareRadioState = 0;");
            sb.AppendLine("            if (WlanSetInterface(h, ref g, 4, 12, ref st, IntPtr.Zero) == 0) setOk++;");
            sb.AppendLine("          }");
            sb.AppendLine("          if (triggerScan && WlanScan(h, ref g, IntPtr.Zero, IntPtr.Zero, IntPtr.Zero) == 0) scanOk++;");
            sb.AppendLine("        }");
            sb.AppendLine("      }");
            sb.AppendLine("      return \"Ifs:\" + cnt + \",SetOn:\" + setOk + \",HwOff:\" + hwOff + \",SwOff:\" + swOff + \",Scan:\" + scanOk;");
            sb.AppendLine("    } catch (Exception ex) { return \"Ex:\" + ex.GetType().Name; }");
            sb.AppendLine("    finally { if (lp != IntPtr.Zero) WlanFreeMemory(lp); if (h != IntPtr.Zero) WlanCloseHandle(h, IntPtr.Zero); }");
            sb.AppendLine("  }");
            sb.AppendLine("}");
            sb.AppendLine("'@");
            sb.AppendLine("      Add-Type -TypeDefinition $wlanSrc -ErrorAction SilentlyContinue | Out-Null");
            sb.AppendLine("    }");
            sb.AppendLine("    if ('AnmWlanRadioHelper' -as [type]) { $script:wlanApiInfo = [AnmWlanRadioHelper]::WakeAll([bool]$doScan) }");
            sb.AppendLine("    if ($doScan) { Start-Sleep -Milliseconds 1500 }");
            sb.AppendLine("  } catch { $script:wlanApiInfo = 'WlanApiErr' }");
            sb.AppendLine("}");
            sb.AppendLine("Invoke-HotspotAutoProvision $false");
            sb.AppendLine("Wake-WlanApiRadio $false");
            sb.AppendLine();

            sb.AppendLine("# Verify & sync SharedAccess\\Parameters ScopeAddress (auto-restores 192.168.137.1 if stale custom IP remained from earlier runs)");
            sb.AppendLine("$needIcsRestart = $script:wfdEnabledNow");
            sb.AppendLine("$icsKey = 'HKLM:\\SYSTEM\\CurrentControlSet\\Services\\SharedAccess\\Parameters'");
            sb.AppendLine("$targetScope = " + (hsDedicatedGw ? "$HotspotGw" : "'192.168.137.1'"));
            sb.AppendLine("if (Test-Path $icsKey) {");
            sb.AppendLine("  $curScope = (Get-ItemProperty -Path $icsKey -Name 'ScopeAddress' -ErrorAction SilentlyContinue).ScopeAddress");
            sb.AppendLine("  if ($targetScope -ne '192.168.137.1') {");
            sb.AppendLine("    if ($curScope -and -not (Get-ItemProperty -Path $icsKey -Name 'AnmOrigScopeAddress' -ErrorAction SilentlyContinue).AnmOrigScopeAddress) {");
            sb.AppendLine("      Set-ItemProperty -Path $icsKey -Name 'AnmOrigScopeAddress' -Value $curScope -Type String -ErrorAction SilentlyContinue");
            sb.AppendLine("    }");
            sb.AppendLine("    if ($curScope -ne $targetScope) {");
            sb.AppendLine("      Set-ItemProperty -Path $icsKey -Name 'ScopeAddress' -Value $targetScope -Type String -ErrorAction SilentlyContinue");
            sb.AppendLine("      Set-ItemProperty -Path $icsKey -Name 'ScopeAddressBackup' -Value $targetScope -Type String -ErrorAction SilentlyContinue");
            sb.AppendLine("      $needIcsRestart = $true");
            sb.AppendLine("    }");
            sb.AppendLine("  } elseif ($curScope -and $curScope -ne '192.168.137.1') {");
            sb.AppendLine("    Set-ItemProperty -Path $icsKey -Name 'ScopeAddress' -Value '192.168.137.1' -Type String -ErrorAction SilentlyContinue");
            sb.AppendLine("    Set-ItemProperty -Path $icsKey -Name 'ScopeAddressBackup' -Value '192.168.137.1' -Type String -ErrorAction SilentlyContinue");
            sb.AppendLine("    $curDhcp = (Get-ItemProperty -Path $icsKey -Name 'StandaloneDhcpAddress' -ErrorAction SilentlyContinue).StandaloneDhcpAddress");
            sb.AppendLine("    if ($curDhcp -and $curDhcp -ne '192.168.137.1') { Set-ItemProperty -Path $icsKey -Name 'StandaloneDhcpAddress' -Value '192.168.137.1' -Type String -ErrorAction SilentlyContinue }");
            sb.AppendLine("    $needIcsRestart = $true");
            sb.AppendLine("  }");
            sb.AppendLine("}");
            sb.AppendLine("if ($needIcsRestart) { Restart-Service -Name 'icssvc' -Force -ErrorAction SilentlyContinue; Start-Sleep -Milliseconds 1500 }");
            sb.AppendLine("elseif ((Get-Service -Name 'icssvc' -ErrorAction SilentlyContinue).Status -ne 'Running') { Start-Service -Name 'icssvc' -ErrorAction SilentlyContinue; Start-Sleep -Milliseconds 900 }");
            sb.AppendLine();

            sb.AppendLine("# === STAGE 3 PREP: AUTO-WAKE WI-FI RADIO + START SOFTAP (WinRT + Stability Verification) ===");
            sb.AppendLine("Add-Type -AssemblyName System.Runtime.WindowsRuntime");
            sb.AppendLine("[Windows.Networking.NetworkOperators.NetworkOperatorTetheringOperationResult,Windows.Networking.NetworkOperators,ContentType=WindowsRuntime] | Out-Null");
            sb.AppendLine("[Windows.Networking.NetworkOperators.TetheringWiFiBand,Windows.Networking.NetworkOperators,ContentType=WindowsRuntime] | Out-Null");
            sb.AppendLine("$asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation" + bt + "1' })[0]");
            sb.AppendLine("$asTaskAction = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncAction' })[0]");
            sb.AppendLine("function Invoke-WinRTAsync($op, $resType) {");
            sb.AppendLine("  $task = $asTaskGeneric.MakeGenericMethod($resType).Invoke($null, @($op))");
            sb.AppendLine("  $task.Wait() | Out-Null");
            sb.AppendLine("  return $task.Result");
            sb.AppendLine("}");
            sb.AppendLine("$script:wifiRadioInfo = 'Unknown'");
            sb.AppendLine("function Enable-WiFiRadio {");
            sb.AppendLine("  try {");
            sb.AppendLine("    [Windows.Devices.Radios.Radio,Windows.System.Devices,ContentType=WindowsRuntime] | Out-Null");
            sb.AppendLine("    [Windows.Devices.Radios.RadioAccessStatus,Windows.System.Devices,ContentType=WindowsRuntime] | Out-Null");
            sb.AppendLine("    [Windows.Devices.Radios.RadioState,Windows.System.Devices,ContentType=WindowsRuntime] | Out-Null");
            sb.AppendLine("    $acc = Invoke-WinRTAsync ([Windows.Devices.Radios.Radio]::RequestAccessAsync()) ([Windows.Devices.Radios.RadioAccessStatus])");
            sb.AppendLine("    $radios = Invoke-WinRTAsync ([Windows.Devices.Radios.Radio]::GetRadiosAsync()) ([System.Collections.Generic.IReadOnlyList[Windows.Devices.Radios.Radio]])");
            sb.AppendLine("    $foundWifi = $false; $turnedOn = $false; $lastSt = 'NoWiFiRadio'");
            sb.AppendLine("    foreach ($rad in $radios) {");
            sb.AppendLine("      if ($rad -and $rad.Kind.ToString() -eq 'WiFi') {");
            sb.AppendLine("        $foundWifi = $true; $lastSt = $rad.State.ToString()");
            sb.AppendLine("        if ($lastSt -ne 'On') {");
            sb.AppendLine("          $setRes = Invoke-WinRTAsync ($rad.SetStateAsync([Windows.Devices.Radios.RadioState]::On)) ([Windows.Devices.Radios.RadioAccessStatus])");
            sb.AppendLine("          $turnedOn = $true; $lastSt = $rad.State.ToString() + '/' + $setRes.ToString()");
            sb.AppendLine("        }");
            sb.AppendLine("      }");
            sb.AppendLine("    }");
            sb.AppendLine("    if ($turnedOn) {");
            sb.AppendLine("      for ($w = 0; $w -lt 12; $w++) {");
            sb.AppendLine("        Start-Sleep -Milliseconds 500");
            sb.AppendLine("        $r2 = Invoke-WinRTAsync ([Windows.Devices.Radios.Radio]::GetRadiosAsync()) ([System.Collections.Generic.IReadOnlyList[Windows.Devices.Radios.Radio]])");
            sb.AppendLine("        $anyOn = $false");
            sb.AppendLine("        foreach ($rad in $r2) { if ($rad -and $rad.Kind.ToString() -eq 'WiFi') { $lastSt = $rad.State.ToString(); if ($lastSt -eq 'On') { $anyOn = $true; break } } }");
            sb.AppendLine("        if ($anyOn) { Start-Sleep -Milliseconds 1500; break }");
            sb.AppendLine("      }");
            sb.AppendLine("    }");
            sb.AppendLine("    $script:wifiRadioInfo = if ($foundWifi) { $lastSt + ' (access:' + $acc.ToString() + ')' } else { 'NoWiFiRadio' }");
            sb.AppendLine("  } catch { $script:wifiRadioInfo = 'RadioApiUnavailable' }");
            sb.AppendLine("}");
            sb.AppendLine("function Get-HotspotFailureDiagnostics {");
            sb.AppendLine("  $wn = if ($script:physWifi) { $script:physWifi.Name + ':' + $script:physWifi.Status } else { 'NoWifiNic' }");
            sb.AppendLine("  $icsS = (Get-Service -Name 'icssvc' -ErrorAction SilentlyContinue).Status");
            sb.AppendLine("  $saS = (Get-Service -Name 'SharedAccess' -ErrorAction SilentlyContinue).Status");
            sb.AppendLine("  $scAddr = (Get-ItemProperty -Path 'HKLM:\\SYSTEM\\CurrentControlSet\\Services\\SharedAccess\\Parameters' -Name 'ScopeAddress' -ErrorAction SilentlyContinue).ScopeAddress");
            sb.AppendLine("  $drvInfo = ''");
            sb.AppendLine("  try {");
            sb.AppendLine("    $dl = (cmd /c 'netsh wlan show drivers' 2>nul) | Where-Object { $_ -match 'Hosted network|Wi-Fi Direct|Driver|Постачальник|Розміщена|Пряме' } | Select-Object -First 3");
            sb.AppendLine("    if ($dl) { $drvInfo = (($dl | ForEach-Object { ($_.ToString().Trim() -replace '\\s{2,}',' ') }) -join ' / ') }");
            sb.AppendLine("  } catch {}");
            sb.AppendLine("  $d = 'Prof=' + $script:chosenProfName + '; Radio=' + $script:wifiRadioInfo + '; WlanApi=' + $script:wlanApiInfo + '; Wfd=' + $script:wfdPnpInfo + '; Nic=' + $wn + '; Svc=ics:' + $icsS + ',sa:' + $saS + '; Scope=' + $scAddr + '; Airplane=' + $script:airplaneMode");
            sb.AppendLine("  if ($script:lastAddErr) { $d += '; AddErr=' + ($script:lastAddErr -replace '[\\r\\n\\|]+',' ') }");
            sb.AppendLine("  if ($drvInfo) { $d += '; Drv=' + ($drvInfo -replace '[\\r\\n\\|]+',' ') }");
            sb.AppendLine("  return $d");
            sb.AppendLine("}");
            sb.AppendLine("function Get-TetheringManagerAndProfile($profIndex) {");
            sb.AppendLine("  $candidates = @()");
            sb.AppendLine("  $inetProf = [Windows.Networking.Connectivity.NetworkInformation,Windows.Networking.Connectivity,ContentType=WindowsRuntime]::GetInternetConnectionProfile()");
            sb.AppendLine("  if ($inetProf) { $candidates += $inetProf }");
            sb.AppendLine("  $allProfs = [Windows.Networking.Connectivity.NetworkInformation,Windows.Networking.Connectivity,ContentType=WindowsRuntime]::GetConnectionProfiles()");
            sb.AppendLine("  foreach ($cp in $allProfs) { if ($cp -and $cp.GetNetworkConnectivityLevel().ToString() -eq 'InternetAccess') { $candidates += $cp } }");
            sb.AppendLine("  foreach ($cp in $allProfs) { if ($cp -and $cp.GetNetworkConnectivityLevel().ToString() -ne 'None') { $candidates += $cp } }");
            sb.AppendLine("  foreach ($cp in $allProfs) { if ($cp) { $candidates += $cp } }");
            sb.AppendLine("  $enabledList = @(); $seenIds = @(); $lc = 'NoProfile'");
            sb.AppendLine("  foreach ($cand in $candidates) {");
            sb.AppendLine("    try {");
            sb.AppendLine("      $aid = if ($cand.NetworkAdapter) { $cand.NetworkAdapter.NetworkAdapterId.ToString() } else { $cand.ProfileName }");
            sb.AppendLine("      if ($seenIds -contains $aid) { continue }");
            sb.AppendLine("      $cVal = [Windows.Networking.NetworkOperators.NetworkOperatorTetheringManager,Windows.Networking.NetworkOperators,ContentType=WindowsRuntime]::GetTetheringCapabilityFromConnectionProfile($cand).ToString()");
            sb.AppendLine("      if ($lc -eq 'NoProfile' -or $cVal -eq 'Enabled') { $lc = $cVal }");
            sb.AppendLine("      if ($cVal -eq 'Enabled') { $seenIds += $aid; $enabledList += $cand }");
            sb.AppendLine("    } catch {}");
            sb.AppendLine("  }");
            sb.AppendLine("  $script:tetherProfiles = $enabledList");
            sb.AppendLine("  $script:lastCap = $lc");
            sb.AppendLine("  if ($enabledList.Count -eq 0) { return $null }");
            sb.AppendLine("  $pickIdx = if ($profIndex -lt $enabledList.Count) { $profIndex } else { 0 }");
            sb.AppendLine("  $prof = $enabledList[$pickIdx]");
            sb.AppendLine("  $iana = if ($prof.NetworkAdapter) { $prof.NetworkAdapter.IanaInterfaceType.ToString() } else { '?' }");
            sb.AppendLine("  $script:chosenProfName = ($prof.ProfileName -replace '[\\r\\n\\|]+','') + '(Iana:' + $iana + ',#' + $pickIdx + '/' + $enabledList.Count + ')'");
            sb.AppendLine("  return [Windows.Networking.NetworkOperators.NetworkOperatorTetheringManager,Windows.Networking.NetworkOperators,ContentType=WindowsRuntime]::CreateFromConnectionProfile($prof)");
            sb.AppendLine("}");
            sb.AppendLine("function Get-LiveTetheringState($curMgr) {");
            sb.AppendLine("  try { if ($curMgr -and $curMgr.TetheringOperationalState.ToString() -eq 'On') { $script:activeMgr = $curMgr; return 'On' } } catch {}");
            sb.AppendLine("  $lastS = 'Off'");
            sb.AppendLine("  try {");
            sb.AppendLine("    $profs = @()");
            sb.AppendLine("    $p0 = [Windows.Networking.Connectivity.NetworkInformation,Windows.Networking.Connectivity,ContentType=WindowsRuntime]::GetInternetConnectionProfile()");
            sb.AppendLine("    if ($p0) { $profs += $p0 }");
            sb.AppendLine("    $profs += [Windows.Networking.Connectivity.NetworkInformation,Windows.Networking.Connectivity,ContentType=WindowsRuntime]::GetConnectionProfiles()");
            sb.AppendLine("    foreach ($pr in $profs) {");
            sb.AppendLine("      if (-not $pr) { continue }");
            sb.AppendLine("      try {");
            sb.AppendLine("        $m2 = [Windows.Networking.NetworkOperators.NetworkOperatorTetheringManager,Windows.Networking.NetworkOperators,ContentType=WindowsRuntime]::CreateFromConnectionProfile($pr)");
            sb.AppendLine("        $s2 = $m2.TetheringOperationalState.ToString()");
            sb.AppendLine("        if ($s2 -eq 'On') { $script:activeMgr = $m2; return 'On' }");
            sb.AppendLine("        if ($s2 -eq 'InTransition') { $lastS = 'InTransition' }");
            sb.AppendLine("      } catch {}");
            sb.AppendLine("    }");
            sb.AppendLine("  } catch {}");
            sb.AppendLine("  return $lastS");
            sb.AppendLine("}");
            sb.AppendLine("function Wait-TetheringStable($mObj) {");
            sb.AppendLine("  $onHits = 0; $lastSeen = 'Off'");
            sb.AppendLine("  for ($chk = 0; $chk -lt 8; $chk++) {");
            sb.AppendLine("    Start-Sleep -Milliseconds 500");
            sb.AppendLine("    $lastSeen = Get-LiveTetheringState $mObj");
            sb.AppendLine("    if ($lastSeen -eq 'On') { $onHits++; if ($onHits -ge 3) { return 'On' } }");
            sb.AppendLine("    elseif ($lastSeen -eq 'Off' -and $chk -ge 3) { return 'Off' }");
            sb.AppendLine("    else { $onHits = 0 }");
            sb.AppendLine("  }");
            sb.AppendLine("  return $lastSeen");
            sb.AppendLine("}");
            sb.AppendLine("function Apply-HotspotApConfig($mObj, $forceAutoBand) {");
            sb.AppendLine("  $c = $mObj.GetCurrentAccessPointConfiguration()");
            sb.AppendLine("  $c.Ssid = $Ssid");
            sb.AppendLine("  $c.Passphrase = $Pass");
            sb.AppendLine("  try {");
            sb.AppendLine("    if ($forceAutoBand) {");
            sb.AppendLine("      $c.Band = [Windows.Networking.NetworkOperators.TetheringWiFiBand,Windows.Networking.NetworkOperators,ContentType=WindowsRuntime]::Auto");
            sb.AppendLine("    } else {");
            sb.AppendLine("      $desiredBand = [Windows.Networking.NetworkOperators.TetheringWiFiBand,Windows.Networking.NetworkOperators,ContentType=WindowsRuntime]::" + winrtBand);
            sb.AppendLine("      if ($c.IsBandSupported($desiredBand)) { $c.Band = $desiredBand }");
            sb.AppendLine("      elseif ($c.IsBandSupported([Windows.Networking.NetworkOperators.TetheringWiFiBand,Windows.Networking.NetworkOperators,ContentType=WindowsRuntime]::TwoPointFourGigahertz)) { $c.Band = [Windows.Networking.NetworkOperators.TetheringWiFiBand,Windows.Networking.NetworkOperators,ContentType=WindowsRuntime]::TwoPointFourGigahertz }");
            sb.AppendLine("      else { $c.Band = [Windows.Networking.NetworkOperators.TetheringWiFiBand,Windows.Networking.NetworkOperators,ContentType=WindowsRuntime]::Auto }");
            sb.AppendLine("    }");
            sb.AppendLine("  } catch {}");
            sb.AppendLine("  try {");
            sb.AppendLine("    $asTaskAction.Invoke($null, @($mObj.ConfigureAccessPointAsync($c))).Wait() | Out-Null");
            sb.AppendLine("  } catch {");
            sb.AppendLine("    try {");
            sb.AppendLine("      $c.Band = [Windows.Networking.NetworkOperators.TetheringWiFiBand,Windows.Networking.NetworkOperators,ContentType=WindowsRuntime]::Auto");
            sb.AppendLine("      $asTaskAction.Invoke($null, @($mObj.ConfigureAccessPointAsync($c))).Wait() | Out-Null");
            sb.AppendLine("    } catch {}");
            sb.AppendLine("  }");
            sb.AppendLine("}");
            sb.AppendLine("Enable-WiFiRadio");
            sb.AppendLine("$script:lastCap = 'NoProfile'");
            sb.AppendLine("$mgr = Get-TetheringManagerAndProfile 0");
            sb.AppendLine("if (-not $mgr) { Write-Output ('HOTSPOT_ERR|' + $script:lastCap + '|' + (Get-HotspotFailureDiagnostics)); exit 1 }");
            sb.AppendLine("if ((Get-LiveTetheringState $mgr) -eq 'On') {");
            sb.AppendLine("  try { Invoke-WinRTAsync ($script:activeMgr.StopTetheringAsync()) ([Windows.Networking.NetworkOperators.NetworkOperatorTetheringOperationResult,Windows.Networking.NetworkOperators,ContentType=WindowsRuntime]) | Out-Null; Start-Sleep -Milliseconds 1200 } catch {}");
            sb.AppendLine("}");
            sb.AppendLine("# Attempt 1: Use user band (2.4 GHz default — best compatibility with Intel 7260) + SharedAccess Running");
            sb.AppendLine("Apply-HotspotApConfig $mgr $false");
            sb.AppendLine("$stStr = 'Unknown'");
            sb.AppendLine("$appliedNativeOnly = $false");
            sb.AppendLine("for ($attempt = 1; $attempt -le 3; $attempt++) {");
            sb.AppendLine("  $res = Invoke-WinRTAsync ($mgr.StartTetheringAsync()) ([Windows.Networking.NetworkOperators.NetworkOperatorTetheringOperationResult,Windows.Networking.NetworkOperators,ContentType=WindowsRuntime])");
            sb.AppendLine("  $stStr = $res.Status.ToString()");
            sb.AppendLine("  try { if ($res.AdditionalErrorMessage) { $script:lastAddErr = $res.AdditionalErrorMessage.ToString() } } catch {}");
            sb.AppendLine("  if ($stStr -eq 'Success' -or (Get-LiveTetheringState $mgr) -eq 'On') {");
            sb.AppendLine("    $stableSt = Wait-TetheringStable $mgr");
            sb.AppendLine("    if ($stableSt -eq 'On') { $stStr = 'Success'; $mgr = $script:activeMgr; break }");
            sb.AppendLine("    $stStr = 'StoppedAfterStart'");
            sb.AppendLine("    $script:hsTrace += ('A' + $attempt + ':DroppedTo' + $stableSt + ';')");
            sb.AppendLine("    if ($attempt -eq 1) {");
            sb.AppendLine("      # Attempt 2: Clear stale legacy ICS bindings, stop SharedAccess so icssvc takes exclusive ICS ownership, try Band=Auto");
            sb.AppendLine("      Clear-StaleIcsBindings");
            sb.AppendLine("      Stop-Service -Name 'icssvc' -Force -ErrorAction SilentlyContinue");
            sb.AppendLine("      Stop-Service -Name 'SharedAccess' -Force -ErrorAction SilentlyContinue");
            sb.AppendLine("      Remove-ItemProperty -Path 'HKLM:\\SYSTEM\\CurrentControlSet\\Services\\WlanSvc\\Parameters' -Name 'HostedNetworkSettings' -ErrorAction SilentlyContinue");
            sb.AppendLine("      Start-Sleep -Milliseconds 1000");
            sb.AppendLine("      Start-Service -Name 'icssvc' -ErrorAction SilentlyContinue");
            sb.AppendLine("      Start-Sleep -Milliseconds 1800");
            sb.AppendLine("      $freshMgr = Get-TetheringManagerAndProfile 0");
            sb.AppendLine("      if ($freshMgr) { $mgr = $freshMgr }");
            sb.AppendLine("      Apply-HotspotApConfig $mgr $true");
            sb.AppendLine("    } elseif ($attempt -eq 2) {");
            sb.AppendLine("      # Attempt 3: Alternate tetherable profile (if available) + untouched native AP config");
            sb.AppendLine("      Stop-Service -Name 'icssvc' -Force -ErrorAction SilentlyContinue");
            sb.AppendLine("      Start-Service -Name 'SharedAccess' -ErrorAction SilentlyContinue");
            sb.AppendLine("      Start-Sleep -Milliseconds 700");
            sb.AppendLine("      Start-Service -Name 'icssvc' -ErrorAction SilentlyContinue");
            sb.AppendLine("      Start-Sleep -Milliseconds 1600");
            sb.AppendLine("      $altIdx = if ($script:tetherProfiles.Count -gt 1) { 1 } else { 0 }");
            sb.AppendLine("      $freshMgr = Get-TetheringManagerAndProfile $altIdx");
            sb.AppendLine("      if ($freshMgr) { $mgr = $freshMgr }");
            sb.AppendLine("      $appliedNativeOnly = $true");
            sb.AppendLine("    }");
            sb.AppendLine("    continue");
            sb.AppendLine("  }");
            sb.AppendLine("  if ($stStr -eq 'WiFiDeviceOff' -or $stStr -eq 'Unknown') {");
            sb.AppendLine("    $script:hsTrace += ('A' + $attempt + ':' + $stStr + ';')");
            sb.AppendLine("    if ($attempt -eq 1) {");
            sb.AppendLine("      Invoke-HotspotAutoProvision $true");
            sb.AppendLine("      Enable-WiFiRadio");
            sb.AppendLine("      Wake-WlanApiRadio $true");
            sb.AppendLine("      Stop-Service -Name 'SharedAccess' -Force -ErrorAction SilentlyContinue");
            sb.AppendLine("      Restart-Service -Name 'icssvc' -Force -ErrorAction SilentlyContinue");
            sb.AppendLine("      Start-Sleep -Milliseconds 2000");
            sb.AppendLine("      $freshMgr = Get-TetheringManagerAndProfile 0");
            sb.AppendLine("      if ($freshMgr) { $mgr = $freshMgr }");
            sb.AppendLine("      Apply-HotspotApConfig $mgr $true");
            sb.AppendLine("    } elseif ($attempt -eq 2) {");
            sb.AppendLine("      Start-Service -Name 'SharedAccess' -ErrorAction SilentlyContinue");
            sb.AppendLine("      Restart-Service -Name 'icssvc' -Force -ErrorAction SilentlyContinue");
            sb.AppendLine("      Start-Sleep -Milliseconds 1800");
            sb.AppendLine("      $altIdx = if ($script:tetherProfiles.Count -gt 1) { 1 } else { 0 }");
            sb.AppendLine("      $freshMgr = Get-TetheringManagerAndProfile $altIdx");
            sb.AppendLine("      if ($freshMgr) { $mgr = $freshMgr }");
            sb.AppendLine("      Apply-HotspotApConfig $mgr $false");
            sb.AppendLine("    }");
            sb.AppendLine("  } elseif ($stStr -eq 'OperationInProgress') {");
            sb.AppendLine("    Start-Sleep -Seconds 2");
            sb.AppendLine("    if ((Wait-TetheringStable $mgr) -eq 'On') { $stStr = 'Success'; $mgr = $script:activeMgr; break }");
            sb.AppendLine("  } elseif ($stStr -eq 'BandNotSupported') {");
            sb.AppendLine("    Apply-HotspotApConfig $mgr $true");
            sb.AppendLine("    Start-Sleep -Milliseconds 1000");
            sb.AppendLine("  } else { break }");
            sb.AppendLine("}");
            sb.AppendLine("if ($stStr -ne 'Success' -and (Get-LiveTetheringState $mgr) -ne 'On') { Write-Output ('HOTSPOT_ERR|' + $stStr + '|' + $script:hsTrace + (Get-HotspotFailureDiagnostics)); exit 1 }");
            sb.AppendLine("if ($appliedNativeOnly -and $mgr) { try { Apply-HotspotApConfig $mgr $false } catch {} }");
            sb.AppendLine("$script:hsTrace += 'AfterStart=On;'");
            sb.AppendLine();

            sb.AppendLine("# Wait for Wi-Fi Direct Virtual Adapter to come UP and read live Hotspot gateway IP (NEVER call Set-DnsClientServerAddress on ICS virtual adapter!)");
            sb.AppendLine("$actualGw = ''");
            sb.AppendLine("$hsAdap = $null");
            sb.AppendLine("for ($try = 0; $try -lt 10; $try++) {");
            sb.AppendLine("  Start-Sleep -Milliseconds 700");
            sb.AppendLine("  $hsAdap = Get-NetAdapter -IncludeHidden -ErrorAction SilentlyContinue | Where-Object { ($_.InterfaceDescription -like '*Wi-Fi Direct Virtual Adapter*' -or $_.Name -like 'Local Area Connection*') -and $_.Status -eq 'Up' } | Select-Object -First 1");
            sb.AppendLine("  if ($hsAdap) {");
            sb.AppendLine("    $ipObj = Get-NetIPAddress -InterfaceIndex $hsAdap.ifIndex -AddressFamily IPv4 -ErrorAction SilentlyContinue | Where-Object { $_.IPAddress -notlike '169.254.*' } | Select-Object -First 1");
            sb.AppendLine("    if ($ipObj) { $actualGw = $ipObj.IPAddress; break }");
            sb.AppendLine("  }");
            sb.AppendLine("}");
            sb.AppendLine("if (-not $actualGw) { $actualGw = $HotspotGw }");
            sb.AppendLine("$actualSubnet = (($actualGw -split '\\.')[0..2] -join '.') + '.0/24'");
            sb.AppendLine("$script:hsTrace += ('AfterWait=' + (Get-LiveTetheringState $mgr) + '(gw=' + $actualGw + ');')");
            sb.AppendLine();

            AppendHotspotStage2AndSecurityPs(sb, vpnAdapter, httpP, socksP, dns1, dns2);

            sb.AppendLine();
            sb.AppendLine("$finalSt = Get-LiveTetheringState $mgr");
            sb.AppendLine("if ($finalSt -ne 'On') {");
            sb.AppendLine("  $script:hsTrace += ('FinalDrop=' + $finalSt + ';')");
            sb.AppendLine("  Get-NetFirewallRule -DisplayName 'ANM-Hotspot-MaxSec*' -ErrorAction SilentlyContinue | Remove-NetFirewallRule -ErrorAction SilentlyContinue");
            sb.AppendLine("  Start-Sleep -Milliseconds 900");
            sb.AppendLine("  $freshEnd = Get-TetheringManagerAndProfile 0");
            sb.AppendLine("  if ($freshEnd) {");
            sb.AppendLine("    $mgr = $freshEnd");
            sb.AppendLine("    try { Invoke-WinRTAsync ($mgr.StartTetheringAsync()) ([Windows.Networking.NetworkOperators.NetworkOperatorTetheringOperationResult,Windows.Networking.NetworkOperators,ContentType=WindowsRuntime]) | Out-Null; $finalSt = Wait-TetheringStable $mgr } catch {}");
            sb.AppendLine("  }");
            sb.AppendLine("}");
            sb.AppendLine("if ($finalSt -ne 'On') { Write-Output ('HOTSPOT_ERR|StoppedAfterStart|' + $script:hsTrace + (Get-HotspotFailureDiagnostics)); exit 1 }");
            sb.AppendLine("if ($script:activeMgr) { $mgr = $script:activeMgr }");
            sb.AppendLine("$liveSsid = $mgr.GetCurrentAccessPointConfiguration().Ssid");
            sb.AppendLine("$hsAdapName = if ($hsAdap) { $hsAdap.Name } else { '' }");
            sb.AppendLine("Write-Output ('HOTSPOT_OK|' + $liveSsid + '|' + $actualGw + '|' + $hsAdapName)");
            return sb.ToString();
        }

        private void AppendHotspotStage2AndSecurityPs(StringBuilder sb, string vpnAdapter, int httpP, int socksP, string dns1, string dns2)
        {
            if (hsRouteVpn)
            {
                if (hsVpnSource == "tor" || hsVpnSource == "singbox")
                {
                    sb.AppendLine("# === STAGE 2: ISOLATED ENCRYPTED " + hsVpnSource.ToUpperInvariant() + " CHANNEL ONLY FOR HOTSPOT ===");
                    sb.AppendLine("# PC system proxy (WinINET/WinHTTP) & main gateway remain 100% untouched.");
                    sb.AppendLine("$tunnelLive = $false");
                    sb.AppendLine("try { $tc = New-Object System.Net.Sockets.TcpClient; $ar = $tc.BeginConnect('127.0.0.1', " + httpP + ", $null, $null); if ($ar.AsyncWaitHandle.WaitOne(1200, $false) -and $tc.Connected) { $tunnelLive = $true }; $tc.Close() } catch {}");
                    sb.AppendLine("Write-Output ('ISOLATED_TUNNEL=' + $(if ($tunnelLive) { 'UP' } else { 'WAITING' }))");
                    sb.AppendLine("try { cmd /c (\"netsh interface portproxy delete v4tov4 listenaddress=\" + $actualGw + \" listenport=" + httpP + "\") 2>nul | Out-Null } catch {}");
                    sb.AppendLine("try { cmd /c (\"netsh interface portproxy add v4tov4 listenaddress=\" + $actualGw + \" listenport=" + httpP + " connectaddress=127.0.0.1 connectport=" + httpP + "\") 2>nul | Out-Null } catch {}");
                    sb.AppendLine("try { cmd /c (\"netsh interface portproxy delete v4tov4 listenaddress=\" + $actualGw + \" listenport=" + socksP + "\") 2>nul | Out-Null } catch {}");
                    sb.AppendLine("try { cmd /c (\"netsh interface portproxy add v4tov4 listenaddress=\" + $actualGw + \" listenport=" + socksP + " connectaddress=127.0.0.1 connectport=" + socksP + "\") 2>nul | Out-Null } catch {}");
                    sb.AppendLine("Remove-NetFirewallRule -DisplayName 'ANM-Hotspot-VPN-Proxy' -ErrorAction SilentlyContinue");
                    string remoteArg = hsIsolateProxy ? (" -RemoteAddress $actualSubnet") : "";
                    sb.AppendLine("if ($hsAdap) {");
                    sb.AppendLine("  New-NetFirewallRule -DisplayName 'ANM-Hotspot-VPN-Proxy' -Direction Inbound -Action Allow -Protocol TCP -InterfaceAlias $hsAdap.Name -LocalAddress $actualGw -LocalPort @(" + httpP + "," + socksP + ")" + remoteArg + " -ErrorAction SilentlyContinue | Out-Null");
                    sb.AppendLine("} else {");
                    sb.AppendLine("  New-NetFirewallRule -DisplayName 'ANM-Hotspot-VPN-Proxy' -Direction Inbound -Action Allow -Protocol TCP -LocalAddress $actualGw -LocalPort @(" + httpP + "," + socksP + ")" + remoteArg + " -ErrorAction SilentlyContinue | Out-Null");
                    sb.AppendLine("}");
                }
                else
                {
                    sb.AppendLine("# === STAGE 2: SPLIT-TUNNEL VPN ADAPTER ONLY FOR HOTSPOT (PC MAIN GATEWAY UNTOUCHED) ===");
                    if (hsKeepMainGw)
                    {
                        sb.AppendLine("try {");
                        sb.AppendLine("  $vpnConns = Get-VpnConnection -ErrorAction SilentlyContinue | Where-Object { $_.ConnectionStatus -eq 'Connected' }");
                        sb.AppendLine("  foreach ($vc in $vpnConns) {");
                        sb.AppendLine("    if (-not $vc.SplitTunneling) { Set-VpnConnection -Name $vc.Name -SplitTunneling $true -ErrorAction SilentlyContinue }");
                        sb.AppendLine("  }");
                        sb.AppendLine("} catch {}");
                    }
                    if (hsVpnSource == "custom-adapter" && !string.IsNullOrEmpty(vpnAdapter))
                    {
                        sb.AppendLine("$vpnAdap = Get-NetAdapter -Name '" + vpnAdapter + "' -ErrorAction SilentlyContinue | Where-Object { $_.Status -eq 'Up' } | Select-Object -First 1");
                    }
                    else
                    {
                        sb.AppendLine("$vpnAdap = Get-NetAdapter -ErrorAction SilentlyContinue | Where-Object { $_.Status -eq 'Up' -and ($_.InterfaceDescription -match 'WAN Miniport|WireGuard|OpenVPN|TAP-Windows|Wintun|TUN|VPN|SSTP|L2TP') } | Select-Object -First 1");
                        if (!string.IsNullOrEmpty(vpnAdapter))
                        {
                            sb.AppendLine("if (-not $vpnAdap) { $vpnAdap = Get-NetAdapter -Name '" + vpnAdapter + "' -ErrorAction SilentlyContinue | Where-Object { $_.Status -eq 'Up' } | Select-Object -First 1 }");
                        }
                    }
                    sb.AppendLine("if ($vpnAdap -and $hsAdap) {");
                    sb.AppendLine("  Set-NetIPInterface -InterfaceIndex $hsAdap.ifIndex -Forwarding Enabled -ErrorAction SilentlyContinue");
                    sb.AppendLine("  Set-NetIPInterface -InterfaceIndex $vpnAdap.ifIndex -Forwarding Enabled -ErrorAction SilentlyContinue");
                    sb.AppendLine("  Write-Output ('VPN_ADAPTER=' + $vpnAdap.Name)");
                    sb.AppendLine("} else {");
                    sb.AppendLine("  Write-Output 'VPN_ADAPTER=NONE'");
                    sb.AppendLine("}");
                }
            }

            if (hsMaxSecurity)
            {
                sb.AppendLine();
                sb.AppendLine("# === CHANNEL PROTECTION & ENCRYPTION (SAFE FIREWALL PRECEDENCE — NEVER BLOCKS $actualGw OR DHCP/DNS) ===");
                sb.AppendLine("Get-NetFirewallRule -DisplayName 'ANM-Hotspot-MaxSec*' -ErrorAction SilentlyContinue | Remove-NetFirewallRule -ErrorAction SilentlyContinue");
                sb.AppendLine("$pcLanSubnets = @()");
                sb.AppendLine("try {");
                sb.AppendLine("  $otherIps = Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue | Where-Object { $_.IPAddress -notlike '127.*' -and $_.IPAddress -notlike '169.254.*' -and (-not $hsAdap -or $_.InterfaceIndex -ne $hsAdap.ifIndex) }");
                sb.AppendLine("  foreach ($oip in $otherIps) {");
                sb.AppendLine("    $sub = (($oip.IPAddress -split '\\.')[0..2] -join '.') + '.0/24'");
                sb.AppendLine("    if ($sub -ne $actualSubnet -and ($pcLanSubnets -notcontains $sub)) { $pcLanSubnets += $sub }");
                sb.AppendLine("  }");
                sb.AppendLine("} catch {}");
                sb.AppendLine("if ($hsAdap) {");
                sb.AppendLine("  New-NetFirewallRule -DisplayName 'ANM-Hotspot-MaxSec-DHCP-Allow' -Direction Inbound -Action Allow -Protocol UDP -InterfaceAlias $hsAdap.Name -LocalPort @(67,68) -ErrorAction SilentlyContinue | Out-Null");
                sb.AppendLine("  New-NetFirewallRule -DisplayName 'ANM-Hotspot-MaxSec-DNS-Allow-In' -Direction Inbound -Action Allow -Protocol UDP -InterfaceAlias $hsAdap.Name -LocalAddress $actualGw -LocalPort 53 -RemoteAddress $actualSubnet -ErrorAction SilentlyContinue | Out-Null");
                sb.AppendLine("  New-NetFirewallRule -DisplayName 'ANM-Hotspot-MaxSec-DNS-Allow-Out' -Direction Outbound -Action Allow -InterfaceAlias $hsAdap.Name -RemotePort 53 -RemoteAddress @('" + dns1 + "','" + dns2 + "',$actualGw) -ErrorAction SilentlyContinue | Out-Null");
                sb.AppendLine("  if ($pcLanSubnets.Count -gt 0) {");
                sb.AppendLine("    New-NetFirewallRule -DisplayName 'ANM-Hotspot-MaxSec-LAN-Isolate' -Direction Inbound -Action Block -InterfaceAlias $hsAdap.Name -RemoteAddress $actualSubnet -LocalAddress $pcLanSubnets -ErrorAction SilentlyContinue | Out-Null");
                sb.AppendLine("    New-NetFirewallRule -DisplayName 'ANM-Hotspot-MaxSec-LAN-DNS-Block' -Direction Outbound -Action Block -Protocol UDP -InterfaceAlias $hsAdap.Name -RemotePort 53 -RemoteAddress $pcLanSubnets -ErrorAction SilentlyContinue | Out-Null");
                sb.AppendLine("  }");
                sb.AppendLine("}");
            }
        }

        private string BuildHotspotStopPsScript()
        {
            string gw = IsValidIpv4Simple(hsGwIp) ? hsGwIp : "192.168.137.1";
            string liveGw = IsValidIpv4Simple(hsActiveAdapterIp) ? hsActiveAdapterIp : "192.168.137.1";
            int httpP = Math.Max(1, Math.Min(65535, hsHttpPort));
            int socksP = Math.Max(1, Math.Min(65535, hsSocksPort));
            string bt = ((char)96).ToString();

            StringBuilder sb = new StringBuilder();
            sb.AppendLine("# Advanced Network Master v" + AppVersion + " — Stop Wi-Fi Hotspot (All 3 Engines) & Clean Rollback");
            sb.AppendLine("# Restores only Hotspot NAT / ICS / portproxy / Firewall / MaxSec rules (main PC LAN untouched).");
            sb.AppendLine("$ErrorActionPreference = 'SilentlyContinue'");
            sb.AppendLine("Add-Type -AssemblyName System.Runtime.WindowsRuntime");
            sb.AppendLine("[Windows.Networking.NetworkOperators.NetworkOperatorTetheringOperationResult,Windows.Networking.NetworkOperators,ContentType=WindowsRuntime] | Out-Null");
            sb.AppendLine("$asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation" + bt + "1' })[0]");
            sb.AppendLine("$profs = @()");
            sb.AppendLine("$ip0 = [Windows.Networking.Connectivity.NetworkInformation,Windows.Networking.Connectivity,ContentType=WindowsRuntime]::GetInternetConnectionProfile()");
            sb.AppendLine("if ($ip0) { $profs += $ip0 }");
            sb.AppendLine("$profs += [Windows.Networking.Connectivity.NetworkInformation,Windows.Networking.Connectivity,ContentType=WindowsRuntime]::GetConnectionProfiles()");
            sb.AppendLine("foreach ($p in $profs) {");
            sb.AppendLine("  if (-not $p) { continue }");
            sb.AppendLine("  try {");
            sb.AppendLine("    $mgr = [Windows.Networking.NetworkOperators.NetworkOperatorTetheringManager,Windows.Networking.NetworkOperators,ContentType=WindowsRuntime]::CreateFromConnectionProfile($p)");
            sb.AppendLine("    if ($mgr.TetheringOperationalState.ToString() -eq 'On') {");
            sb.AppendLine("      $op = $mgr.StopTetheringAsync()");
            sb.AppendLine("      $task = $asTaskGeneric.MakeGenericMethod([Windows.Networking.NetworkOperators.NetworkOperatorTetheringOperationResult,Windows.Networking.NetworkOperators,ContentType=WindowsRuntime]).Invoke($null, @($op))");
            sb.AppendLine("      $task.Wait() | Out-Null");
            sb.AppendLine("      break");
            sb.AppendLine("    }");
            sb.AppendLine("  } catch {}");
            sb.AppendLine("}");
            sb.AppendLine("try { cmd /c \"netsh wlan stop hostednetwork\" 2>nul | Out-Null } catch {}");
            sb.AppendLine("try {");
            sb.AppendLine("  $hnet = New-Object -ComObject HNetCfg.HNetShare");
            sb.AppendLine("  foreach ($conn in $hnet.EnumEveryConnection) {");
            sb.AppendLine("    try { $sc = $hnet.INetSharingConfigurationForINetConnection($conn); if ($sc -and $sc.SharingEnabled) { $sc.DisableSharing() } } catch {}");
            sb.AppendLine("  }");
            sb.AppendLine("  try { [System.Runtime.InteropServices.Marshal]::ReleaseComObject($hnet) | Out-Null } catch {}");
            sb.AppendLine("} catch {}");
            sb.AppendLine("Remove-NetNat -Name 'ANM-Hotspot-VPN-NAT' -Confirm:$false -ErrorAction SilentlyContinue");
            sb.AppendLine("Get-NetFirewallRule -DisplayName 'ANM-Hotspot-*' -ErrorAction SilentlyContinue | Remove-NetFirewallRule -ErrorAction SilentlyContinue");
            sb.AppendLine("try { cmd /c \"netsh interface portproxy delete v4tov4 listenaddress=" + gw + " listenport=" + httpP + "\" 2>nul | Out-Null } catch {}");
            sb.AppendLine("try { cmd /c \"netsh interface portproxy delete v4tov4 listenaddress=" + gw + " listenport=" + socksP + "\" 2>nul | Out-Null } catch {}");
            sb.AppendLine("try { cmd /c \"netsh interface portproxy delete v4tov4 listenaddress=" + liveGw + " listenport=" + httpP + "\" 2>nul | Out-Null } catch {}");
            sb.AppendLine("try { cmd /c \"netsh interface portproxy delete v4tov4 listenaddress=" + liveGw + " listenport=" + socksP + "\" 2>nul | Out-Null } catch {}");
            sb.AppendLine("Write-Output 'HOTSPOT_STOPPED'");
            return sb.ToString();
        }

        private void StopWiFiDirectHostProcess()
        {
            try
            {
                if (!string.IsNullOrEmpty(hsWfdStopFile))
                {
                    try { File.WriteAllText(hsWfdStopFile, "STOP"); } catch { }
                }
                if (hsWfdHostProc != null)
                {
                    try
                    {
                        if (!hsWfdHostProc.HasExited)
                        {
                            if (!hsWfdHostProc.WaitForExit(2500))
                            {
                                try { hsWfdHostProc.Kill(); } catch { }
                            }
                        }
                    }
                    catch { }
                    try { hsWfdHostProc.Dispose(); } catch { }
                    hsWfdHostProc = null;
                }
                if (!string.IsNullOrEmpty(hsWfdStopFile))
                {
                    try { if (File.Exists(hsWfdStopFile)) File.Delete(hsWfdStopFile); } catch { }
                    hsWfdStopFile = "";
                }
            }
            catch { }
        }

        private async Task<string> TryStartWiFiDirectLegacyApAsync()
        {
            // Engine 2: Direct WinRT WiFiDirectAdvertisementPublisher Legacy SoftAP (bypasses icssvc WiFiDeviceOff!)
            StopWiFiDirectHostProcess();
            string runDir = GetPrivateRunDir();
            string token = Guid.NewGuid().ToString("N");
            string scriptPath = Path.Combine(runDir, "anm_wfd_" + token + ".ps1");
            string statusPath = Path.Combine(runDir, "anm_wfd_st_" + token + ".txt");
            string stopPath = Path.Combine(runDir, "anm_wfd_stop_" + token + ".flag");
            hsWfdStopFile = stopPath;

            string ssid = SanitizePsSingleQuote(string.IsNullOrEmpty(hsSsid) ? "ANM-VPN-Hotspot" : hsSsid);
            string pass = SanitizePsSingleQuote(string.IsNullOrEmpty(hsPass) ? "VpnShare2026!" : hsPass);
            string gw = IsValidIpv4Simple(hsGwIp) ? hsGwIp : "192.168.137.1";
            string mask = IsValidIpv4Simple(hsMask) ? hsMask : "255.255.255.0";
            int pfx = MaskToCidrPrefix(mask);
            if (pfx < 16 || pfx > 29) pfx = 24;
            string dns1 = IsValidIpv4Simple(hsDns1) ? hsDns1 : "1.1.1.1";
            string dns2 = IsValidIpv4Simple(hsDns2) ? hsDns2 : "9.9.9.9";
            string vpnAdapter = SanitizePsSingleQuote(hsVpnAdapter);
            int httpP = Math.Max(1, Math.Min(65535, hsHttpPort));
            int socksP = Math.Max(1, Math.Min(65535, hsSocksPort));
            int myPid = Process.GetCurrentProcess().Id;

            StringBuilder sb = new StringBuilder();
            sb.AppendLine("$ProgressPreference = 'SilentlyContinue'");
            sb.AppendLine("$ErrorActionPreference = 'Continue'");
            sb.AppendLine("$Ssid = '" + ssid + "'");
            sb.AppendLine("$Pass = '" + pass + "'");
            sb.AppendLine("$HotspotGw = '" + gw + "'");
            sb.AppendLine("$HotspotPrefix = " + pfx);
            sb.AppendLine("$StatusFile = '" + SanitizePsSingleQuote(statusPath) + "'");
            sb.AppendLine("$StopFile = '" + SanitizePsSingleQuote(stopPath) + "'");
            sb.AppendLine("$ParentPid = " + myPid);
            sb.AppendLine("try {");
            sb.AppendLine("  Add-Type -AssemblyName System.Runtime.WindowsRuntime");
            sb.AppendLine("  [Windows.Devices.WiFiDirect.WiFiDirectAdvertisementPublisher,Windows.Devices.WiFiDirect,ContentType=WindowsRuntime] | Out-Null");
            sb.AppendLine("  [Windows.Devices.WiFiDirect.WiFiDirectAdvertisementListenStateDiscoverability,Windows.Devices.WiFiDirect,ContentType=WindowsRuntime] | Out-Null");
            sb.AppendLine("  [Windows.Security.Credentials.PasswordCredential,Windows.Security.Credentials,ContentType=WindowsRuntime] | Out-Null");
            sb.AppendLine("  $pub = New-Object Windows.Devices.WiFiDirect.WiFiDirectAdvertisementPublisher");
            sb.AppendLine("  $adv = $pub.Advertisement");
            sb.AppendLine("  $adv.ListenStateDiscoverability = [Windows.Devices.WiFiDirect.WiFiDirectAdvertisementListenStateDiscoverability]::Normal");
            sb.AppendLine("  $adv.IsAutonomousGroupOwnerEnabled = $true");
            sb.AppendLine("  $adv.LegacySettings.IsEnabled = $true");
            sb.AppendLine("  $adv.LegacySettings.Ssid = $Ssid");
            sb.AppendLine("  $cred = New-Object Windows.Security.Credentials.PasswordCredential");
            sb.AppendLine("  $cred.Password = $Pass");
            sb.AppendLine("  $adv.LegacySettings.Passphrase = $cred");
            sb.AppendLine("  $pub.Start()");
            sb.AppendLine("  $pubSt = $pub.Status.ToString()");
            sb.AppendLine("  for ($i = 0; $i -lt 16; $i++) {");
            sb.AppendLine("    Start-Sleep -Milliseconds 400");
            sb.AppendLine("    $pubSt = $pub.Status.ToString()");
            sb.AppendLine("    if ($pubSt -eq 'Started' -or $pubSt -eq 'Aborted') { break }");
            sb.AppendLine("  }");
            sb.AppendLine("  if ($pubSt -ne 'Started') {");
            sb.AppendLine("    [System.IO.File]::WriteAllText($StatusFile, 'WFD_ERR|' + $pubSt)");
            sb.AppendLine("    exit 1");
            sb.AppendLine("  }");
            sb.AppendLine("  $hsAdap = $null");
            sb.AppendLine("  for ($t = 0; $t -lt 12; $t++) {");
            sb.AppendLine("    Start-Sleep -Milliseconds 500");
            sb.AppendLine("    $hsAdap = Get-NetAdapter -IncludeHidden -ErrorAction SilentlyContinue | Where-Object { $_.InterfaceDescription -like '*Wi-Fi Direct Virtual Adapter*' -and $_.Status -eq 'Up' } | Select-Object -First 1");
            sb.AppendLine("    if ($hsAdap) { break }");
            sb.AppendLine("  }");
            sb.AppendLine("  $actualGw = $HotspotGw");
            sb.AppendLine("  $icsBound = $false");
            sb.AppendLine("  if ($hsAdap) {");
            sb.AppendLine("    # Bind ICS from PC internet adapter -> Wi-Fi Direct Virtual Adapter (gives clients DHCP + NAT without changing PC LAN!)");
            sb.AppendLine("    try {");
            sb.AppendLine("      $defRoute = Get-NetRoute -DestinationPrefix '0.0.0.0/0' -ErrorAction SilentlyContinue | Sort-Object RouteMetric, InterfaceMetric | Select-Object -First 1");
            sb.AppendLine("      $pubNic = if ($defRoute) { Get-NetAdapter -InterfaceIndex $defRoute.InterfaceIndex -ErrorAction SilentlyContinue } else { $null }");
            sb.AppendLine("      if ($pubNic -and $pubNic.InterfaceGuid -ne $hsAdap.InterfaceGuid) {");
            sb.AppendLine("        Start-Service -Name 'SharedAccess' -ErrorAction SilentlyContinue");
            sb.AppendLine("        $hnet = New-Object -ComObject HNetCfg.HNetShare");
            sb.AppendLine("        $pubCfg = $null; $privCfg = $null");
            sb.AppendLine("        foreach ($c in $hnet.EnumEveryConnection) {");
            sb.AppendLine("          $p = $hnet.NetConnectionProps($c)");
            sb.AppendLine("          $sc = $hnet.INetSharingConfigurationForINetConnection($c)");
            sb.AppendLine("          if ($sc.SharingEnabled) { try { $sc.DisableSharing() } catch {} }");
            sb.AppendLine("          if ($p.Guid -eq $pubNic.InterfaceGuid) { $pubCfg = $sc }");
            sb.AppendLine("          if ($p.Guid -eq $hsAdap.InterfaceGuid) { $privCfg = $sc }");
            sb.AppendLine("        }");
            sb.AppendLine("        if ($pubCfg -and $privCfg) {");
            sb.AppendLine("          $pubCfg.EnableSharing(0)");
            sb.AppendLine("          $privCfg.EnableSharing(1)");
            sb.AppendLine("          $icsBound = $true");
            sb.AppendLine("          Start-Sleep -Milliseconds 1200");
            sb.AppendLine("        }");
            sb.AppendLine("        try { [System.Runtime.InteropServices.Marshal]::ReleaseComObject($hnet) | Out-Null } catch {}");
            sb.AppendLine("      }");
            sb.AppendLine("    } catch {}");
            sb.AppendLine("    $ipObj = Get-NetIPAddress -InterfaceIndex $hsAdap.ifIndex -AddressFamily IPv4 -ErrorAction SilentlyContinue | Where-Object { $_.IPAddress -notlike '169.254.*' } | Select-Object -First 1");
            sb.AppendLine("    if ($ipObj) {");
            sb.AppendLine("      $actualGw = $ipObj.IPAddress");
            sb.AppendLine("    } else {");
            sb.AppendLine("      try { New-NetIPAddress -InterfaceIndex $hsAdap.ifIndex -IPAddress $HotspotGw -PrefixLength $HotspotPrefix -ErrorAction SilentlyContinue | Out-Null } catch {}");
            sb.AppendLine("      $actualGw = $HotspotGw");
            sb.AppendLine("    }");
            sb.AppendLine("    $actualSubnet = (($actualGw -split '\\.')[0..2] -join '.') + '.0/24'");
            sb.AppendLine("    if (-not $icsBound) {");
            sb.AppendLine("      Set-NetIPInterface -InterfaceIndex $hsAdap.ifIndex -Forwarding Enabled -ErrorAction SilentlyContinue");
            sb.AppendLine("      Remove-NetNat -Name 'ANM-Hotspot-VPN-NAT' -Confirm:$false -ErrorAction SilentlyContinue");
            sb.AppendLine("      try { New-NetNat -Name 'ANM-Hotspot-VPN-NAT' -InternalIPInterfaceAddressPrefix $actualSubnet -ErrorAction SilentlyContinue | Out-Null } catch {}");
            sb.AppendLine("    }");
            sb.AppendLine("  } else {");
            sb.AppendLine("    $actualSubnet = (($actualGw -split '\\.')[0..2] -join '.') + '.0/24'");
            sb.AppendLine("  }");

            AppendHotspotStage2AndSecurityPs(sb, vpnAdapter, httpP, socksP, dns1, dns2);

            sb.AppendLine("  $hsAdapName = if ($hsAdap) { $hsAdap.Name } else { 'Wi-Fi Direct' }");
            sb.AppendLine("  [System.IO.File]::WriteAllText($StatusFile, 'WFD_OK|' + $Ssid + '|' + $actualGw + '|' + $hsAdapName)");
            sb.AppendLine("  while (-not (Test-Path $StopFile)) {");
            sb.AppendLine("    if (-not (Get-Process -Id $ParentPid -ErrorAction SilentlyContinue)) { break }");
            sb.AppendLine("    if ($pub.Status.ToString() -ne 'Started') { break }");
            sb.AppendLine("    Start-Sleep -Milliseconds 700");
            sb.AppendLine("  }");
            sb.AppendLine("  try { $pub.Stop() } catch {}");
            sb.AppendLine("} catch {");
            sb.AppendLine("  try { [System.IO.File]::WriteAllText($StatusFile, 'WFD_ERR|' + $_.Exception.Message) } catch {}");
            sb.AppendLine("  exit 1");
            sb.AppendLine("}");

            try
            {
                File.WriteAllText(scriptPath, sb.ToString(), new UTF8Encoding(true));
                ProcessStartInfo psi = new ProcessStartInfo("powershell.exe", "-NoProfile -NonInteractive -ExecutionPolicy Bypass -WindowStyle Hidden -File \"" + scriptPath + "\"")
                {
                    UseShellExecute = !IsAdmin(),
                    CreateNoWindow = true,
                    WindowStyle = ProcessWindowStyle.Hidden
                };
                if (!IsAdmin()) psi.Verb = "runas";
                Process p = Process.Start(psi);
                hsWfdHostProc = p;

                string result = "";
                for (int w = 0; w < 36; w++)
                {
                    await Task.Delay(500);
                    if (File.Exists(statusPath))
                    {
                        try { result = File.ReadAllText(statusPath, Encoding.UTF8).Trim(); } catch { }
                        if (!string.IsNullOrEmpty(result)) break;
                    }
                    if (p == null || p.HasExited) break;
                }
                try { if (File.Exists(statusPath)) File.Delete(statusPath); } catch { }
                if (!string.IsNullOrEmpty(result) && result.StartsWith("WFD_OK|"))
                {
                    return result;
                }
                StopWiFiDirectHostProcess();
                try { if (File.Exists(scriptPath)) File.Delete(scriptPath); } catch { }
                return string.IsNullOrEmpty(result) ? "WFD_ERR|Timeout" : result;
            }
            catch (Exception ex)
            {
                StopWiFiDirectHostProcess();
                return "WFD_ERR|" + ex.Message;
            }
        }

        private async Task<string> TryStartLegacyHostedNetworkAsync()
        {
            // Engine 3: Classic NDIS 6.30 Hosted Network (built specifically for legacy Intel 7260 drivers)
            string ssid = SanitizePsSingleQuote(string.IsNullOrEmpty(hsSsid) ? "ANM-VPN-Hotspot" : hsSsid);
            string pass = SanitizePsSingleQuote(string.IsNullOrEmpty(hsPass) ? "VpnShare2026!" : hsPass);
            string gw = IsValidIpv4Simple(hsGwIp) ? hsGwIp : "192.168.137.1";
            string mask = IsValidIpv4Simple(hsMask) ? hsMask : "255.255.255.0";
            int pfx = MaskToCidrPrefix(mask);
            if (pfx < 16 || pfx > 29) pfx = 24;
            string dns1 = IsValidIpv4Simple(hsDns1) ? hsDns1 : "1.1.1.1";
            string dns2 = IsValidIpv4Simple(hsDns2) ? hsDns2 : "9.9.9.9";
            string vpnAdapter = SanitizePsSingleQuote(hsVpnAdapter);
            int httpP = Math.Max(1, Math.Min(65535, hsHttpPort));
            int socksP = Math.Max(1, Math.Min(65535, hsSocksPort));

            StringBuilder sb = new StringBuilder();
            sb.AppendLine("$ProgressPreference = 'SilentlyContinue'");
            sb.AppendLine("$ErrorActionPreference = 'Continue'");
            sb.AppendLine("$Ssid = '" + ssid + "'");
            sb.AppendLine("$Pass = '" + pass + "'");
            sb.AppendLine("$HotspotGw = '" + gw + "'");
            sb.AppendLine("$HotspotPrefix = " + pfx);
            sb.AppendLine("$q = [char]34");
            sb.AppendLine("$setOut = (cmd /c ('netsh wlan set hostednetwork mode=allow ssid=' + $q + $Ssid + $q + ' key=' + $q + $Pass + $q) 2>&1) -join ' '");
            sb.AppendLine("$startOut = (cmd /c 'netsh wlan start hostednetwork' 2>&1) -join ' '");
            sb.AppendLine("$startExit = $LASTEXITCODE");
            sb.AppendLine("Start-Sleep -Milliseconds 1200");
            sb.AppendLine("$hsAdap = Get-NetAdapter -IncludeHidden -ErrorAction SilentlyContinue | Where-Object { ($_.InterfaceDescription -like '*Hosted Network Virtual Adapter*' -or $_.InterfaceDescription -like '*Wi-Fi Direct Virtual Adapter*') -and $_.Status -eq 'Up' } | Select-Object -First 1");
            sb.AppendLine("if ($startExit -ne 0 -and -not $hsAdap) {");
            sb.AppendLine("  Write-Output ('HOSTED_ERR|' + ($startOut -replace '[\\r\\n\\|]+',' '))");
            sb.AppendLine("  exit 1");
            sb.AppendLine("}");
            sb.AppendLine("$actualGw = $HotspotGw");
            sb.AppendLine("$icsBound = $false");
            sb.AppendLine("if ($hsAdap) {");
            sb.AppendLine("  try {");
            sb.AppendLine("    $defRoute = Get-NetRoute -DestinationPrefix '0.0.0.0/0' -ErrorAction SilentlyContinue | Sort-Object RouteMetric, InterfaceMetric | Select-Object -First 1");
            sb.AppendLine("    $pubNic = if ($defRoute) { Get-NetAdapter -InterfaceIndex $defRoute.InterfaceIndex -ErrorAction SilentlyContinue } else { $null }");
            sb.AppendLine("    if ($pubNic -and $pubNic.InterfaceGuid -ne $hsAdap.InterfaceGuid) {");
            sb.AppendLine("      Start-Service -Name 'SharedAccess' -ErrorAction SilentlyContinue");
            sb.AppendLine("      $hnet = New-Object -ComObject HNetCfg.HNetShare");
            sb.AppendLine("      $pubCfg = $null; $privCfg = $null");
            sb.AppendLine("      foreach ($c in $hnet.EnumEveryConnection) {");
            sb.AppendLine("        $p = $hnet.NetConnectionProps($c)");
            sb.AppendLine("        $sc = $hnet.INetSharingConfigurationForINetConnection($c)");
            sb.AppendLine("        if ($sc.SharingEnabled) { try { $sc.DisableSharing() } catch {} }");
            sb.AppendLine("        if ($p.Guid -eq $pubNic.InterfaceGuid) { $pubCfg = $sc }");
            sb.AppendLine("        if ($p.Guid -eq $hsAdap.InterfaceGuid) { $privCfg = $sc }");
            sb.AppendLine("      }");
            sb.AppendLine("      if ($pubCfg -and $privCfg) { $pubCfg.EnableSharing(0); $privCfg.EnableSharing(1); $icsBound = $true; Start-Sleep -Milliseconds 1200 }");
            sb.AppendLine("      try { [System.Runtime.InteropServices.Marshal]::ReleaseComObject($hnet) | Out-Null } catch {}");
            sb.AppendLine("    }");
            sb.AppendLine("  } catch {}");
            sb.AppendLine("  $ipObj = Get-NetIPAddress -InterfaceIndex $hsAdap.ifIndex -AddressFamily IPv4 -ErrorAction SilentlyContinue | Where-Object { $_.IPAddress -notlike '169.254.*' } | Select-Object -First 1");
            sb.AppendLine("  if ($ipObj) { $actualGw = $ipObj.IPAddress } else { try { New-NetIPAddress -InterfaceIndex $hsAdap.ifIndex -IPAddress $HotspotGw -PrefixLength $HotspotPrefix -ErrorAction SilentlyContinue | Out-Null } catch {}; $actualGw = $HotspotGw }");
            sb.AppendLine("  $actualSubnet = (($actualGw -split '\\.')[0..2] -join '.') + '.0/24'");
            sb.AppendLine("  if (-not $icsBound) {");
            sb.AppendLine("    Set-NetIPInterface -InterfaceIndex $hsAdap.ifIndex -Forwarding Enabled -ErrorAction SilentlyContinue");
            sb.AppendLine("    Remove-NetNat -Name 'ANM-Hotspot-VPN-NAT' -Confirm:$false -ErrorAction SilentlyContinue");
            sb.AppendLine("    try { New-NetNat -Name 'ANM-Hotspot-VPN-NAT' -InternalIPInterfaceAddressPrefix $actualSubnet -ErrorAction SilentlyContinue | Out-Null } catch {}");
            sb.AppendLine("  }");
            sb.AppendLine("} else { $actualSubnet = (($actualGw -split '\\.')[0..2] -join '.') + '.0/24' }");

            AppendHotspotStage2AndSecurityPs(sb, vpnAdapter, httpP, socksP, dns1, dns2);

            sb.AppendLine("$hsAdapName = if ($hsAdap) { $hsAdap.Name } else { 'Hosted Network' }");
            sb.AppendLine("Write-Output ('HOSTED_OK|' + $Ssid + '|' + $actualGw + '|' + $hsAdapName)");

            int ec = 0;
            string outTxt = await Task.Run(() => RunPowerShellPossiblyElevated(sb.ToString(), 25000, out ec));
            foreach (string ln in (outTxt ?? "").Split(new char[] { '\r', '\n' }, StringSplitOptions.RemoveEmptyEntries))
            {
                if (ln.StartsWith("HOSTED_OK|") || ln.StartsWith("HOSTED_ERR|")) return ln.Trim();
            }
            return "HOSTED_ERR|" + CleanPowerShellOutput(outTxt);
        }

        private void RefreshHotspotScript()
        {
            if (txtHsScript == null) return;
            txtHsScript.Text = hsScriptTab == "stop" ? BuildHotspotStopPsScript() : BuildHotspotStartPsScript();
        }

        private string RunPowerShellPossiblyElevated(string script, int timeoutMs, out int exitCode)
        {
            if (IsAdmin())
            {
                return RunPowerShellEncoded(script, timeoutMs, out exitCode);
            }
            exitCode = -1;
            string runDir = GetPrivateRunDir();
            string token = Guid.NewGuid().ToString("N");
            string tmpScript = Path.Combine(runDir, "anm_el_" + token + ".ps1");
            string tmpOut = Path.Combine(runDir, "anm_out_" + token + ".txt");
            try
            {
                File.WriteAllText(tmpScript, (script ?? "") + "\r\n", new UTF8Encoding(true));
                string safeIn = SanitizePsSingleQuote(tmpScript);
                string safeOut = SanitizePsSingleQuote(tmpOut);
                string runner = "$ProgressPreference='SilentlyContinue'; $s=[System.IO.File]::ReadAllText('" + safeIn + "',[System.Text.Encoding]::UTF8); try { & ([scriptblock]::Create($s)) *>&1 | Out-File -LiteralPath '" + safeOut + "' -Encoding UTF8 } catch { $_.Exception.Message | Out-File -LiteralPath '" + safeOut + "' -Encoding UTF8; exit 1 }";
                ProcessStartInfo psi = new ProcessStartInfo("powershell.exe", "-NoProfile -NonInteractive -WindowStyle Hidden -EncodedCommand " + EncodePsCommand(runner))
                {
                    UseShellExecute = true,
                    Verb = "runas",
                    WindowStyle = ProcessWindowStyle.Hidden
                };
                using (Process p = Process.Start(psi))
                {
                    if (p != null)
                    {
                        if (!p.WaitForExit(timeoutMs > 0 ? timeoutMs : 25000))
                        {
                            try { p.Kill(); } catch { }
                            return "Timeout";
                        }
                        exitCode = p.ExitCode;
                    }
                }
                if (File.Exists(tmpOut)) return CleanPowerShellOutput(File.ReadAllText(tmpOut, Encoding.UTF8));
                return "";
            }
            catch (Exception ex)
            {
                return ex.Message;
            }
            finally
            {
                try { if (File.Exists(tmpScript)) File.Delete(tmpScript); } catch { }
                try { if (File.Exists(tmpOut)) File.Delete(tmpOut); } catch { }
            }
        }

        private async Task ToggleHotspotAsync()
        {
            if (hsBusy) return;
            if (!hsActive)
            {
                bool isErr = false;
                string vMsg = ValidateHotspotConfiguration(out isErr);
                if (isErr)
                {
                    MessageBox.Show(vMsg, AppName, MessageBoxButtons.OK, MessageBoxIcon.Warning);
                    return;
                }
            }

            hsBusy = true;
            UpdateHotspotButtonsAndTabs();
            UpdateHotspotStatusLabels();
            try
            {
                bool starting = !hsActive;
                if (starting && hsRouteVpn && (hsVpnSource == "tor" || hsVpnSource == "singbox"))
                {
                    bool tOk = await EnsureHotspotIsolatedTunnelAsync();
                    if (!tOk)
                    {
                        DialogResult dr = MessageBox.Show(
                            isEn
                                ? "Could not start the isolated encrypted channel (" + hsVpnSource + ") right now.\n\nStart Wi-Fi Hotspot directly without " + hsVpnSource + " (your PC's main network still remains untouched)?"
                                : "Не вдалося запустити ізольований шифрований канал (" + hsVpnSource + ") зараз.\n\nЗапустити точку доступу Wi-Fi напряму без " + hsVpnSource + " (основна мережа ПК все одно залишиться без змін)?",
                            AppName, MessageBoxButtons.YesNo, MessageBoxIcon.Warning);
                        if (dr != DialogResult.Yes) return;
                    }
                    RefreshHotspotScript();
                }

                if (!starting)
                {
                    StopWiFiDirectHostProcess();
                }
                string ps = starting ? BuildHotspotStartPsScript() : BuildHotspotStopPsScript();
                int ec = 0;
                string res = await Task.Run(() => RunPowerShellPossiblyElevated(ps, 65000, out ec));
                if (starting)
                {
                    if (ec == 0 && res.IndexOf("HOTSPOT_OK|", StringComparison.OrdinalIgnoreCase) >= 0)
                    {
                        hsActive = true;
                        hsActiveEngine = "winrt";
                        hsActiveAdapterIp = hsDedicatedGw ? hsGwIp : "192.168.137.1";
                        hsActiveAdapterName = "";
                        foreach (string ln in res.Split(new char[] { '\r', '\n' }, StringSplitOptions.RemoveEmptyEntries))
                        {
                            if (ln.StartsWith("HOTSPOT_OK|"))
                            {
                                string[] hp = ln.Split('|');
                                if (hp.Length >= 3 && IsValidIpv4Simple(hp[2].Trim())) hsActiveAdapterIp = hp[2].Trim();
                                if (hp.Length >= 4) hsActiveAdapterName = hp[3].Trim();
                                break;
                            }
                        }
                        StartHotspotPacketMonitor();
                        AppendLog((isEn ? "Wi-Fi Hotspot started [Mobile Hotspot] (PC network untouched): " : "Точку Wi-Fi запущено [Mobile Hotspot] (мережа ПК без змін): ") + hsSsid + " (" + hsActiveAdapterIp + ")");
                        if (hsRouteVpn && (hsVpnSource == "auto-vpn" || hsVpnSource == "custom-adapter") && res.IndexOf("VPN_ADAPTER=NONE", StringComparison.OrdinalIgnoreCase) >= 0)
                        {
                            MessageBox.Show(
                                isEn
                                    ? "Wi-Fi Hotspot '" + hsSsid + "' is broadcasting on gateway " + hsActiveAdapterIp + ", but no active Windows VPN adapter was detected.\nConnect a VPN adapter or switch channel source to Tor / sing-box for an automatic isolated encrypted tunnel (PC network untouched)."
                                    : "Точку Wi-Fi «" + hsSsid + "» запущено на шлюзі " + hsActiveAdapterIp + ", але активний Windows VPN-адаптер не виявлено.\nПідключіть VPN-адаптер або оберіть джерело Tor / sing-box для автоматичного ізольованого шифрованого каналу (мережа ПК без змін).",
                                AppName, MessageBoxButtons.OK, MessageBoxIcon.Information);
                        }
                    }
                    else
                    {
                        // Engine 1 failed — automatically cascade to Engine 2 (WinRT WiFiDirectAdvertisementPublisher Legacy AP) and Engine 3 (netsh hostednetwork)!
                        string cleanMsg = CleanPowerShellOutput(res);
                        string errCode = "";
                        string errDetail = "";
                        foreach (string ln in (cleanMsg ?? "").Split(new char[] { '\r', '\n' }, StringSplitOptions.RemoveEmptyEntries))
                        {
                            if (ln.StartsWith("HOTSPOT_ERR|"))
                            {
                                string[] ep = ln.Split('|');
                                if (ep.Length >= 2) errCode = ep[1].Trim();
                                if (ep.Length >= 3) errDetail = ep[2].Trim();
                                break;
                            }
                        }
                        bool hwSwitchOff = !string.IsNullOrEmpty(errDetail) && errDetail.IndexOf("HwOff:0", StringComparison.OrdinalIgnoreCase) < 0 && errDetail.IndexOf("HwOff:", StringComparison.OrdinalIgnoreCase) >= 0;
                        bool airplaneOn = !string.IsNullOrEmpty(errDetail) && errDetail.IndexOf("Airplane=1", StringComparison.OrdinalIgnoreCase) >= 0;
                        string wfdDiag = "";
                        string hostedDiag = "";
                        bool fallbackOk = false;

                        if (!hwSwitchOff && !airplaneOn)
                        {
                            AppendLog(isEn ? "Engine 1 (icssvc) failed (" + errCode + ") — trying Engine 2 (Wi-Fi Direct Legacy SoftAP)..." : "Режим 1 (icssvc) не спрацював (" + errCode + ") — запуск Режиму 2 (Wi-Fi Direct Legacy SoftAP)...");
                            string wfdRes = await TryStartWiFiDirectLegacyApAsync();
                            if (wfdRes.StartsWith("WFD_OK|"))
                            {
                                string[] wp = wfdRes.Split('|');
                                hsActive = true;
                                hsActiveEngine = "wfd";
                                hsActiveAdapterIp = (wp.Length >= 3 && IsValidIpv4Simple(wp[2].Trim())) ? wp[2].Trim() : hsGwIp;
                                hsActiveAdapterName = wp.Length >= 4 ? wp[3].Trim() : "Wi-Fi Direct";
                                fallbackOk = true;
                                StartHotspotPacketMonitor();
                                AppendLog((isEn ? "Wi-Fi Hotspot started via Engine 2 [Wi-Fi Direct SoftAP] (PC network untouched): " : "Точку Wi-Fi запущено через Режим 2 [Wi-Fi Direct SoftAP] (мережа ПК без змін): ") + hsSsid + " (" + hsActiveAdapterIp + ")");
                            }
                            else
                            {
                                wfdDiag = wfdRes;
                                AppendLog(isEn ? "Engine 2 failed (" + wfdRes + ") — trying Engine 3 (Legacy Hosted Network)..." : "Режим 2 не спрацював (" + wfdRes + ") — запуск Режиму 3 (Legacy Hosted Network)...");
                                string hostRes = await TryStartLegacyHostedNetworkAsync();
                                if (hostRes.StartsWith("HOSTED_OK|"))
                                {
                                    string[] hp3 = hostRes.Split('|');
                                    hsActive = true;
                                    hsActiveEngine = "hosted";
                                    hsActiveAdapterIp = (hp3.Length >= 3 && IsValidIpv4Simple(hp3[2].Trim())) ? hp3[2].Trim() : hsGwIp;
                                    hsActiveAdapterName = hp3.Length >= 4 ? hp3[3].Trim() : "Hosted Network";
                                    fallbackOk = true;
                                    StartHotspotPacketMonitor();
                                    AppendLog((isEn ? "Wi-Fi Hotspot started via Engine 3 [Hosted Network] (PC network untouched): " : "Точку Wi-Fi запущено через Режим 3 [Hosted Network] (мережа ПК без змін): ") + hsSsid + " (" + hsActiveAdapterIp + ")");
                                }
                                else
                                {
                                    hostedDiag = hostRes;
                                }
                            }
                        }

                        if (!fallbackOk)
                        {
                            hsActive = false;
                            hsActiveEngine = "";
                            StopHotspotPacketMonitor();
                            string fullDiag = errDetail;
                            if (!string.IsNullOrEmpty(wfdDiag)) fullDiag += (string.IsNullOrEmpty(fullDiag) ? "" : "; ") + "E2=" + wfdDiag;
                            if (!string.IsNullOrEmpty(hostedDiag)) fullDiag += (string.IsNullOrEmpty(fullDiag) ? "" : "; ") + "E3=" + hostedDiag;

                            if (hwSwitchOff || airplaneOn)
                            {
                                string causeHint = hwSwitchOff
                                    ? (isEn ? "Windows reports the HARDWARE Wi-Fi switch (Fn+Wi-Fi / physical switch / BIOS RF Kill) is OFF." : "Windows повідомляє, що вимкнено АПАРАТНИЙ перемикач Wi-Fi (клавіша Fn+Wi-Fi / перемикач на корпусі / BIOS).")
                                    : (isEn ? "Windows Airplane Mode is currently ON." : "У Windows зараз увімкнено «Режим польоту».");
                                MessageBox.Show(causeHint + "\n\n[" + fullDiag + "]", AppName, MessageBoxButtons.OK, MessageBoxIcon.Warning);
                            }
                            else
                            {
                                DialogResult openWifi = MessageBox.Show(
                                    (isEn
                                        ? "All 3 SoftAP engines (1. Mobile Hotspot / icssvc, 2. Wi-Fi Direct Legacy SoftAP, 3. Legacy Hosted Network) were blocked by your Wi-Fi adapter driver.\n\nTry clicking «Update & Optimize Wi-Fi Driver» above (e.g. Intel 7260 official driver 18.33.17.1 + SoftAP NDIS tuning)."
                                        : "Усі 3 механізми запуску точки Wi-Fi (1. Mobile Hotspot / icssvc, 2. Wi-Fi Direct Legacy SoftAP, 3. Legacy Hosted Network) було відхилено драйвером Wi-Fi адаптера.\n\nНатисніть «Оновити / оптимізувати драйвер Wi-Fi» вище (для Intel 7260 рекомендується офіційний драйвер 18.33.17.1 + SoftAP-тюнінг).")
                                    + (string.IsNullOrEmpty(fullDiag) ? "" : "\n\n[" + fullDiag + "]")
                                    + (isEn ? "\n\nOpen Windows Mobile Hotspot Settings now?" : "\n\nВідкрити параметри Мобільного хот-споту Windows зараз?"),
                                    AppName, MessageBoxButtons.YesNo, MessageBoxIcon.Warning);
                                if (openWifi == DialogResult.Yes)
                                {
                                    try { Process.Start(new ProcessStartInfo("ms-settings:network-mobilehotspot") { UseShellExecute = true }); }
                                    catch { try { Process.Start(new ProcessStartInfo("ms-settings:network-wifi") { UseShellExecute = true }); } catch { } }
                                }
                            }
                        }
                    }
                }
                else
                {
                    hsActive = false;
                    hsActiveEngine = "";
                    hsConnectedClients = 0;
                    hsActiveAdapterIp = "";
                    hsActiveAdapterName = "";
                    StopHotspotPacketMonitor();
                    if (hsOwnedTunnel && tunnelSplitOnly)
                    {
                        StopTorAndRestoreProxy();
                        hsOwnedTunnel = false;
                    }
                    AppendLog(isEn ? "Wi-Fi Hotspot stopped and Hotspot-only rules rolled back (PC main network untouched)." : "Точку Wi-Fi зупинено, правила точки Wi-Fi відкочено (основна мережа ПК не змінювалась).");
                }
            }
            finally
            {
                hsBusy = false;
                UpdateHotspotButtonsAndTabs();
                UpdateHotspotStatusLabels();
            }
            await RefreshHotspotStatusAsync(true);
        }

        private async Task RefreshWifiDriverInfoAsync()
        {
            if (lblHsDrvInfo == null) return;
            hsDrvInfoLoaded = true;
            string probe =
                "$ProgressPreference = 'SilentlyContinue'\r\n" +
                "$ErrorActionPreference = 'SilentlyContinue'\r\n" +
                "$wifi = Get-NetAdapter -Physical | Where-Object { $_.InterfaceDescription -match 'Wi-Fi|Wireless|802\\.11|WLAN' -or $_.Name -match 'Wi-Fi|WLAN' } | Select-Object -First 1\r\n" +
                "if (-not $wifi) { Write-Output 'DRV_INFO|NONE'; exit 0 }\r\n" +
                "$pnp = Get-CimInstance Win32_PnPSignedDriver | Where-Object { $_.DeviceID -eq $wifi.PnPDeviceID } | Select-Object -First 1\r\n" +
                "$ver = if ($pnp -and $pnp.DriverVersion) { $pnp.DriverVersion } else { $wifi.DriverVersionString }\r\n" +
                "$prov = if ($pnp -and $pnp.DriverProviderName) { $pnp.DriverProviderName } else { $wifi.DriverProvider }\r\n" +
                "$dt = if ($pnp -and $pnp.DriverDate) { $pnp.DriverDate.ToString('yyyy-MM-dd') } else { '' }\r\n" +
                "$inf = if ($pnp -and $pnp.InfName) { $pnp.InfName } else { '' }\r\n" +
                "$bk = Test-Path (Join-Path $env:ProgramData 'AdvancedNetworkMaster\\DriverBackup\\orig_meta.txt')\r\n" +
                "$softAp = ''\r\n" +
                "try { $dl = (cmd /c 'netsh wlan show drivers' 2>nul) | Where-Object { $_ -match 'Hosted network|Розміщена' } | Select-Object -First 1; if ($dl) { $softAp = ($dl.ToString().Trim() -replace '\\s{2,}',' ') -replace '\\|','/' } } catch {}\r\n" +
                "Write-Output ('DRV_INFO|' + ($wifi.InterfaceDescription -replace '\\|',' ') + '|' + $ver + '|' + $prov + '|' + $dt + '|' + $inf + '|' + $bk + '|' + $softAp)";
            int ec = 0;
            string res = await Task.Run(() => RunPowerShellEncoded(probe, 10000, out ec));
            string formatted = isEn ? "Wi-Fi adapter not detected." : "Wi-Fi адаптер не виявлено.";
            foreach (string ln in (res ?? "").Split(new char[] { '\r', '\n' }, StringSplitOptions.RemoveEmptyEntries))
            {
                if (ln.StartsWith("DRV_INFO|"))
                {
                    string[] p = ln.Split('|');
                    if (p.Length >= 7 && p[1] != "NONE")
                    {
                        bool hasBk = string.Equals(p[6].Trim(), "True", StringComparison.OrdinalIgnoreCase);
                        string bkTag = hasBk
                            ? (isEn ? "  ·  [Original backup saved]" : "  ·  [Бекап оригіналу збережено]")
                            : (isEn ? "  ·  [Backup auto-created on update]" : "  ·  [Бекап створиться авто при оновленні]");
                        formatted = p[1].Trim() + "  ·  v" + p[2].Trim() + " (" + p[3].Trim() + (string.IsNullOrEmpty(p[4].Trim()) ? "" : ", " + p[4].Trim()) + ")" + bkTag;
                        if (p.Length >= 8 && !string.IsNullOrEmpty(p[7].Trim())) formatted += "  ·  " + p[7].Trim();
                    }
                    break;
                }
            }
            hsDrvLastInfo = formatted;
            if (!this.IsDisposed && lblHsDrvInfo != null)
            {
                lblHsDrvInfo.Text = formatted;
            }
        }

        private string BuildWifiDriverBackupSnippetPs()
        {
            StringBuilder sb = new StringBuilder();
            sb.AppendLine("$bkDir = Join-Path $env:ProgramData 'AdvancedNetworkMaster\\DriverBackup'");
            sb.AppendLine("if (-not (Test-Path $bkDir)) { New-Item -Path $bkDir -ItemType Directory -Force -ErrorAction SilentlyContinue | Out-Null }");
            sb.AppendLine("$metaFile = Join-Path $bkDir 'orig_meta.txt'");
            sb.AppendLine("if (-not (Test-Path $metaFile)) {");
            sb.AppendLine("  $pnpOrig = Get-CimInstance Win32_PnPSignedDriver -ErrorAction SilentlyContinue | Where-Object { $_.DeviceID -eq $wifi.PnPDeviceID } | Select-Object -First 1");
            sb.AppendLine("  $origInf = if ($pnpOrig -and $pnpOrig.InfName) { $pnpOrig.InfName } else { '' }");
            sb.AppendLine("  $origVer = if ($pnpOrig -and $pnpOrig.DriverVersion) { $pnpOrig.DriverVersion } else { $wifi.DriverVersionString }");
            sb.AppendLine("  $metaLines = @('AdapterName=' + $wifi.Name, 'InterfaceDesc=' + $wifi.InterfaceDescription, 'InstanceId=' + $wifi.PnPDeviceID, 'InfName=' + $origInf, 'DriverVersion=' + $origVer, 'BackupUtc=' + (Get-Date).ToUniversalTime().ToString('o'))");
            sb.AppendLine("  Set-Content -Path $metaFile -Value $metaLines -Encoding UTF8 -ErrorAction SilentlyContinue");
            sb.AppendLine("  try { Get-NetAdapterAdvancedProperty -Name $wifi.Name -ErrorAction SilentlyContinue | Select-Object DisplayName, RegistryKeyword, RegistryValue | Export-Csv -Path (Join-Path $bkDir 'orig_advprops.csv') -NoTypeInformation -Encoding UTF8 -ErrorAction SilentlyContinue } catch {}");
            sb.AppendLine("  try { $pm = Get-NetAdapterPowerManagement -Name $wifi.Name -ErrorAction SilentlyContinue; if ($pm) { Set-Content -Path (Join-Path $bkDir 'orig_power.txt') -Value $pm.AllowComputerToTurnOffDevice.ToString() -Encoding UTF8 } } catch {}");
            sb.AppendLine("  $drvExportDir = Join-Path $bkDir 'orig_driver'");
            sb.AppendLine("  if (-not (Test-Path $drvExportDir)) { New-Item -Path $drvExportDir -ItemType Directory -Force -ErrorAction SilentlyContinue | Out-Null }");
            sb.AppendLine("  if ($origInf -like 'oem*.inf') { try { & pnputil.exe /export-driver $origInf $drvExportDir 2>&1 | Out-Null } catch {} }");
            sb.AppendLine("}");
            return sb.ToString();
        }

        private async Task UpdateWifiDriverAsync()
        {
            if (hsDrvBusy || hsBusy) return;
            DialogResult ask = MessageBox.Show(
                isEn
                    ? "Update & optimize your Wi-Fi adapter driver for Hotspot (SoftAP)?\n\nWhat this does:\n1. Saves an immutable backup of your current original Wi-Fi driver & settings to %ProgramData%\\AdvancedNetworkMaster\\DriverBackup (so you can roll back anytime).\n2. Searches Windows Update for an official WHQL-signed newer Wi-Fi driver and installs it if available.\n3. Applies safe SoftAP NDIS tuning (disables Wi-Fi power-saving sleep, MIMO SMPS & U-APSD that cause WiFiDeviceOff on Intel 7260) and restarts the Wi-Fi adapter.\n\nNote: Windows 11 Kernel-Mode Code Signing blocks unsigned custom .sys drivers, so only signed official drivers + safe NDIS tuning + 3-engine SoftAP are used.\n\nYour Wi-Fi will reconnect briefly (5–15 seconds). Continue?"
                    : "Оновити та оптимізувати драйвер Wi-Fi адаптера для роботи точки доступу (SoftAP)?\n\nЩо буде виконано:\n1. Створиться повний бекап вашого поточного оригінального драйвера та налаштувань у %ProgramData%\\AdvancedNetworkMaster\\DriverBackup (для відкату в 1 клік).\n2. Пошук і встановлення офіційного підписаного WHQL-драйвера Wi-Fi через Windows Update (якщо доступний новіший).\n3. Застосування безпечного SoftAP NDIS-тюнінгу (вимкнення енергозбереження Wi-Fi, MIMO SMPS та U-APSD, що викликають WiFiDeviceOff на Intel 7260) та перезапуск адаптера.\n\nПримітка: Windows 11 блокує непідписані власні .sys драйвери ядра (DSE/HVCI), тому використовуються лише підписані офіційні драйвери + NDIS SoftAP-тюнінг + 3-режимний запуск SoftAP.\n\nWi-Fi ненадовго перепідключиться (5–15 сек). Продовжити?",
                AppName, MessageBoxButtons.YesNo, MessageBoxIcon.Question);
            if (ask != DialogResult.Yes) return;

            hsDrvBusy = true;
            UpdateHotspotButtonsAndTabs();
            if (lblHsDrvInfo != null) lblHsDrvInfo.Text = isEn ? "Backing up original driver, checking Windows Update & tuning SoftAP NDIS..." : "Збереження бекапу оригіналу, пошук у Windows Update та SoftAP-тюнінг...";
            try
            {
                StringBuilder sb = new StringBuilder();
                sb.AppendLine("$ProgressPreference = 'SilentlyContinue'");
                sb.AppendLine("$ErrorActionPreference = 'Continue'");
                sb.AppendLine("$wifi = Get-NetAdapter -Physical -ErrorAction SilentlyContinue | Where-Object { $_.InterfaceDescription -match 'Wi-Fi|Wireless|802\\.11|WLAN' -or $_.Name -match 'Wi-Fi|WLAN' } | Select-Object -First 1");
                sb.AppendLine("if (-not $wifi) { Write-Output 'DRV_UPD_ERR|No physical Wi-Fi adapter found.'; exit 1 }");
                sb.Append(BuildWifiDriverBackupSnippetPs());
                sb.AppendLine("$wuResult = 'NoNewerInWU'");
                sb.AppendLine("try {");
                sb.AppendLine("  $sess = New-Object -ComObject Microsoft.Update.Session");
                sb.AppendLine("  $searcher = $sess.CreateUpdateSearcher()");
                sb.AppendLine("  $sr = $searcher.Search(\"IsInstalled=0 and Type='Driver' and IsHidden=0\")");
                sb.AppendLine("  $toInstall = New-Object -ComObject Microsoft.Update.UpdateColl");
                sb.AppendLine("  foreach ($u in $sr.Updates) {");
                sb.AppendLine("    $t = ($u.Title + ' ' + $u.DriverClass + ' ' + $u.DriverModel + ' ' + $u.DriverManufacturer)");
                sb.AppendLine("    if ($t -match 'Wi-Fi|Wireless|WLAN|802\\.11|7260|Intel.*Net|Realtek.*88|Realtek.*8188|Qualcomm.*Wireless|MediaTek.*Wi-Fi|Broadcom.*802') {");
                sb.AppendLine("      try { if ($u.EulaAccepted -eq $false) { $u.AcceptEula() } } catch {}");
                sb.AppendLine("      $toInstall.Add($u) | Out-Null");
                sb.AppendLine("    }");
                sb.AppendLine("  }");
                sb.AppendLine("  if ($toInstall.Count -gt 0) {");
                sb.AppendLine("    $dl = $sess.CreateUpdateDownloader(); $dl.Updates = $toInstall; $dl.Download() | Out-Null");
                sb.AppendLine("    $inst = $sess.CreateUpdateInstaller(); $inst.Updates = $toInstall; $ir = $inst.Install()");
                sb.AppendLine("    $wuResult = 'Installed:' + $toInstall.Count + ':Code=' + $ir.ResultCode + ':Reboot=' + $ir.RebootRequired");
                sb.AppendLine("  }");
                sb.AppendLine("} catch { $wuResult = 'WUSkipped:' + $_.Exception.Message }");
                sb.AppendLine("# Apply safe NDIS SoftAP parameters on the Wi-Fi adapter (fully reversible via Rollback)");
                sb.AppendLine("$tunedCount = 0");
                sb.AppendLine("try { Set-NetAdapterPowerManagement -Name $wifi.Name -AllowComputerToTurnOffDevice Disabled -ErrorAction SilentlyContinue; $tunedCount++ } catch {}");
                sb.AppendLine("$adv = Get-NetAdapterAdvancedProperty -Name $wifi.Name -ErrorAction SilentlyContinue");
                sb.AppendLine("foreach ($prop in $adv) {");
                sb.AppendLine("  $dn = ($prop.DisplayName + ' ' + $prop.RegistryKeyword)");
                sb.AppendLine("  try {");
                sb.AppendLine("    if ($dn -match 'MIMO Power Save|MIMOPowerSaveMode') {");
                sb.AppendLine("      $v = $prop.ValidDisplayValues | Where-Object { $_ -match 'No SMPS|Disabled' } | Select-Object -First 1");
                sb.AppendLine("      if ($v) { Set-NetAdapterAdvancedProperty -Name $wifi.Name -DisplayName $prop.DisplayName -DisplayValue $v -NoRestart -ErrorAction SilentlyContinue; $tunedCount++ }");
                sb.AppendLine("    } elseif ($dn -match 'U-APSD|uAPSDSupport') {");
                sb.AppendLine("      $v = $prop.ValidDisplayValues | Where-Object { $_ -match 'Disabled|Off' } | Select-Object -First 1");
                sb.AppendLine("      if ($v) { Set-NetAdapterAdvancedProperty -Name $wifi.Name -DisplayName $prop.DisplayName -DisplayValue $v -NoRestart -ErrorAction SilentlyContinue; $tunedCount++ }");
                sb.AppendLine("    } elseif ($dn -match 'Packet Coalescing|PacketCoalescing') {");
                sb.AppendLine("      $v = $prop.ValidDisplayValues | Where-Object { $_ -match 'Disabled|Off' } | Select-Object -First 1");
                sb.AppendLine("      if ($v) { Set-NetAdapterAdvancedProperty -Name $wifi.Name -DisplayName $prop.DisplayName -DisplayValue $v -NoRestart -ErrorAction SilentlyContinue; $tunedCount++ }");
                sb.AppendLine("    } elseif ($dn -match 'Throughput Booster|ThroughputBooster') {");
                sb.AppendLine("      $v = $prop.ValidDisplayValues | Where-Object { $_ -match 'Enabled|On' } | Select-Object -First 1");
                sb.AppendLine("      if ($v) { Set-NetAdapterAdvancedProperty -Name $wifi.Name -DisplayName $prop.DisplayName -DisplayValue $v -NoRestart -ErrorAction SilentlyContinue; $tunedCount++ }");
                sb.AppendLine("    }");
                sb.AppendLine("  } catch {}");
                sb.AppendLine("}");
                sb.AppendLine("try { cmd /c 'netsh wlan set hostednetwork mode=allow' 2>nul | Out-Null } catch {}");
                sb.AppendLine("try { & pnputil.exe /scan-devices 2>&1 | Out-Null } catch {}");
                sb.AppendLine("try { Restart-NetAdapter -Name $wifi.Name -Confirm:$false -ErrorAction SilentlyContinue; Start-Sleep -Seconds 3 } catch {}");
                sb.AppendLine("$pnpNow = Get-CimInstance Win32_PnPSignedDriver -ErrorAction SilentlyContinue | Where-Object { $_.DeviceID -eq $wifi.PnPDeviceID } | Select-Object -First 1");
                sb.AppendLine("$verNow = if ($pnpNow -and $pnpNow.DriverVersion) { $pnpNow.DriverVersion } else { '' }");
                sb.AppendLine("Write-Output ('DRV_UPD_OK|' + ($wifi.InterfaceDescription -replace '\\|',' ') + '|' + $verNow + '|' + $wuResult + '|' + $tunedCount)");

                int ec = 0;
                string res = await Task.Run(() => RunPowerShellPossiblyElevated(sb.ToString(), 90000, out ec));
                string okLine = "";
                foreach (string ln in (res ?? "").Split(new char[] { '\r', '\n' }, StringSplitOptions.RemoveEmptyEntries))
                {
                    if (ln.StartsWith("DRV_UPD_OK|") || ln.StartsWith("DRV_UPD_ERR|")) { okLine = ln.Trim(); break; }
                }
                if (okLine.StartsWith("DRV_UPD_OK|"))
                {
                    string[] parts = okLine.Split('|');
                    string nicModel = parts.Length > 1 ? parts[1] : "Wi-Fi";
                    string verNow = parts.Length > 2 ? parts[2] : "";
                    string wuRes = parts.Length > 3 ? parts[3] : "";
                    string tuned = parts.Length > 4 ? parts[4] : "0";
                    AppendLog((isEn ? "Wi-Fi driver optimized (" : "Драйвер Wi-Fi оптимізовано (") + nicModel + " v" + verNow + ", WU=" + wuRes + ", NDIS tuned=" + tuned + ")");
                    bool isIntel7260 = nicModel.IndexOf("7260", StringComparison.OrdinalIgnoreCase) >= 0;
                    bool isLatest7260 = verNow.StartsWith("18.33.17", StringComparison.OrdinalIgnoreCase);
                    if (isIntel7260 && !isLatest7260 && wuRes.StartsWith("NoNewerInWU"))
                    {
                        DialogResult openCat = MessageBox.Show(
                            (isEn
                                ? "Original driver backed up and SoftAP NDIS tuning applied (" + tuned + " parameters).\n\nAdapter: " + nicModel + " (current: v" + verNow + ").\nWindows Update did not push a newer build automatically because Intel 7260 is legacy.\n\nThe final official WHQL-signed Intel 7260 driver is v18.33.17.1 on Microsoft Update Catalog (.cab). You can download it and install in 1 click using «Install .INF / .CAB Driver».\n\nOpen Microsoft Update Catalog for Intel 7260 v18.33.17.1 now?"
                                : "Оригінальний драйвер збережено в бекап, а SoftAP NDIS-тюнінг застосовано (" + tuned + " параметрів).\n\nАдаптер: " + nicModel + " (поточна версія: v" + verNow + ").\nWindows Update не знайшов новішої збірки автоматично, оскільки Intel 7260 є картою минулого покоління.\n\nФінальний офіційний WHQL-драйвер для Intel 7260 — це v18.33.17.1 у Microsoft Update Catalog (.cab). Завантажте його та встановіть в 1 клік кнопкою «Встановити .INF / .CAB».\n\nВідкрити сторінку Microsoft Update Catalog для Intel 7260 v18.33.17.1 зараз?"),
                            AppName, MessageBoxButtons.YesNo, MessageBoxIcon.Information);
                        if (openCat == DialogResult.Yes)
                        {
                            try { Process.Start(new ProcessStartInfo("https://www.catalog.update.microsoft.com/Search.aspx?q=Intel+-+net+-+18.33.17.1") { UseShellExecute = true }); } catch { }
                        }
                    }
                    else
                    {
                        MessageBox.Show(
                            (isEn
                                ? "Wi-Fi driver update & SoftAP optimization completed!\n\nAdapter: " + nicModel + "\nDriver version: " + verNow + "\nWindows Update: " + wuRes + "\nSoftAP NDIS parameters tuned: " + tuned + "\nOriginal backup: Saved (can roll back anytime)."
                                : "Оновлення та SoftAP-оптимізацію драйвера Wi-Fi завершено!\n\nАдаптер: " + nicModel + "\nВерсія драйвера: " + verNow + "\nWindows Update: " + wuRes + "\nОптимізовано NDIS параметрів: " + tuned + "\nБекап оригіналу: збережено (відкат доступний будь-коли)."),
                            AppName, MessageBoxButtons.OK, MessageBoxIcon.Information);
                    }
                }
                else
                {
                    MessageBox.Show(
                        (isEn ? "Could not update Wi-Fi driver:\n\n" : "Не вдалося оновити драйвер Wi-Fi:\n\n") + (string.IsNullOrEmpty(okLine) ? CleanPowerShellOutput(res) : okLine),
                        AppName, MessageBoxButtons.OK, MessageBoxIcon.Warning);
                }
            }
            finally
            {
                hsDrvBusy = false;
                UpdateHotspotButtonsAndTabs();
                await RefreshWifiDriverInfoAsync();
            }
        }

        private async Task InstallWifiDriverFromFileAsync()
        {
            if (hsDrvBusy || hsBusy) return;
            string pickedFile = "";
            using (OpenFileDialog ofd = new OpenFileDialog())
            {
                ofd.Title = isEn ? "Select signed Wi-Fi driver package (.inf or .cab)" : "Оберіть пакет драйвера Wi-Fi (.inf або .cab)";
                ofd.Filter = "Driver Packages (*.cab;*.inf)|*.cab;*.inf|All files (*.*)|*.*";
                if (ofd.ShowDialog(this) != DialogResult.OK) return;
                pickedFile = ofd.FileName;
            }
            if (string.IsNullOrEmpty(pickedFile) || !File.Exists(pickedFile)) return;

            hsDrvBusy = true;
            UpdateHotspotButtonsAndTabs();
            if (lblHsDrvInfo != null) lblHsDrvInfo.Text = isEn ? "Backing up original driver & installing selected package..." : "Збереження бекапу оригіналу та встановлення обраного пакета...";
            try
            {
                StringBuilder sb = new StringBuilder();
                sb.AppendLine("$ProgressPreference = 'SilentlyContinue'");
                sb.AppendLine("$ErrorActionPreference = 'Continue'");
                sb.AppendLine("$pkg = '" + SanitizePsSingleQuote(pickedFile) + "'");
                sb.AppendLine("$wifi = Get-NetAdapter -Physical -ErrorAction SilentlyContinue | Where-Object { $_.InterfaceDescription -match 'Wi-Fi|Wireless|802\\.11|WLAN' -or $_.Name -match 'Wi-Fi|WLAN' } | Select-Object -First 1");
                sb.AppendLine("if ($wifi) {");
                sb.Append(BuildWifiDriverBackupSnippetPs());
                sb.AppendLine("}");
                sb.AppendLine("$infTarget = $pkg");
                sb.AppendLine("$tmpExt = ''");
                sb.AppendLine("if ($pkg -match '\\.cab$') {");
                sb.AppendLine("  $tmpExt = Join-Path $env:TEMP ('anm_cab_' + [Guid]::NewGuid().ToString('N'))");
                sb.AppendLine("  New-Item -Path $tmpExt -ItemType Directory -Force | Out-Null");
                sb.AppendLine("  & expand.exe -F:* $pkg $tmpExt 2>&1 | Out-Null");
                sb.AppendLine("  $foundInf = Get-ChildItem -Path $tmpExt -Filter '*.inf' -Recurse -ErrorAction SilentlyContinue | Select-Object -First 1");
                sb.AppendLine("  if (-not $foundInf) { Write-Output 'DRV_INST_ERR|No .inf file found inside .cab archive.'; exit 1 }");
                sb.AppendLine("  $infTarget = $foundInf.FullName");
                sb.AppendLine("}");
                sb.AppendLine("$pnpOut = (& pnputil.exe /add-driver $infTarget /install 2>&1) -join ' '");
                sb.AppendLine("$pnpEc = $LASTEXITCODE");
                sb.AppendLine("try { & pnputil.exe /scan-devices 2>&1 | Out-Null } catch {}");
                sb.AppendLine("if ($wifi) { try { Restart-NetAdapter -Name $wifi.Name -Confirm:$false -ErrorAction SilentlyContinue; Start-Sleep -Seconds 3 } catch {} }");
                sb.AppendLine("if ($tmpExt -and (Test-Path $tmpExt)) { Remove-Item -Path $tmpExt -Recurse -Force -ErrorAction SilentlyContinue }");
                sb.AppendLine("if ($pnpEc -eq 0 -or $pnpEc -eq 3010 -or $pnpEc -eq 259) { Write-Output ('DRV_INST_OK|' + $pnpEc + '|' + ($pnpOut -replace '[\\r\\n\\|]+',' ')) } else { Write-Output ('DRV_INST_ERR|Exit=' + $pnpEc + ' ' + ($pnpOut -replace '[\\r\\n\\|]+',' ')) }");

                int ec = 0;
                string res = await Task.Run(() => RunPowerShellPossiblyElevated(sb.ToString(), 90000, out ec));
                string line = "";
                foreach (string ln in (res ?? "").Split(new char[] { '\r', '\n' }, StringSplitOptions.RemoveEmptyEntries))
                {
                    if (ln.StartsWith("DRV_INST_OK|") || ln.StartsWith("DRV_INST_ERR|")) { line = ln.Trim(); break; }
                }
                if (line.StartsWith("DRV_INST_OK|"))
                {
                    AppendLog((isEn ? "Installed Wi-Fi driver package: " : "Встановлено пакет драйвера Wi-Fi: ") + Path.GetFileName(pickedFile));
                    MessageBox.Show(
                        (isEn
                            ? "Driver package installed successfully!\n\nIf Windows requests a reboot (code 3010), restart your PC and test the Wi-Fi Hotspot again.\nYou can restore the original driver anytime with «Rollback to Original Driver»."
                            : "Пакет драйвера успішно встановлено!\n\nЯкщо Windows потребує перезавантаження (код 3010), перезавантажте ПК і перевірте точку доступу Wi-Fi.\nВи завжди можете повернути попередній драйвер кнопкою «Відкотити до оригінального драйвера»."),
                        AppName, MessageBoxButtons.OK, MessageBoxIcon.Information);
                }
                else
                {
                    MessageBox.Show(
                        (isEn ? "Could not install driver package:\n\n" : "Не вдалося встановити пакет драйвера:\n\n") + (string.IsNullOrEmpty(line) ? CleanPowerShellOutput(res) : line),
                        AppName, MessageBoxButtons.OK, MessageBoxIcon.Warning);
                }
            }
            finally
            {
                hsDrvBusy = false;
                UpdateHotspotButtonsAndTabs();
                await RefreshWifiDriverInfoAsync();
            }
        }

        private async Task RollbackWifiDriverAsync()
        {
            if (hsDrvBusy || hsBusy) return;
            DialogResult ask = MessageBox.Show(
                isEn
                    ? "Roll back your Wi-Fi adapter to the original driver and restore original NDIS / power settings?\n\nThis invokes Windows native DiRollbackDriver (newdev.dll) and restores the backed-up original OEM driver & advanced properties.\n\nWi-Fi will reconnect briefly (5–15 seconds). Continue?"
                    : "Відкотити Wi-Fi адаптер до оригінального драйвера та відновити початкові NDIS / параметри живлення?\n\nБуде виконано системний відкат Windows DiRollbackDriver (newdev.dll) та відновлення збереженої резервної копії оригінального драйвера і налаштувань.\n\nWi-Fi ненадовго перепідключиться (5–15 сек). Продовжити?",
                AppName, MessageBoxButtons.YesNo, MessageBoxIcon.Question);
            if (ask != DialogResult.Yes) return;

            hsDrvBusy = true;
            UpdateHotspotButtonsAndTabs();
            if (lblHsDrvInfo != null) lblHsDrvInfo.Text = isEn ? "Rolling back Wi-Fi adapter to original driver..." : "Відкат Wi-Fi адаптера до оригінального драйвера...";
            try
            {
                StringBuilder sb = new StringBuilder();
                sb.AppendLine("$ProgressPreference = 'SilentlyContinue'");
                sb.AppendLine("$ErrorActionPreference = 'Continue'");
                sb.AppendLine("$wifi = Get-NetAdapter -Physical -ErrorAction SilentlyContinue | Where-Object { $_.InterfaceDescription -match 'Wi-Fi|Wireless|802\\.11|WLAN' -or $_.Name -match 'Wi-Fi|WLAN' } | Select-Object -First 1");
                sb.AppendLine("if (-not $wifi) { Write-Output 'DRV_RB_ERR|No physical Wi-Fi adapter found.'; exit 1 }");
                sb.AppendLine("$bkDir = Join-Path $env:ProgramData 'AdvancedNetworkMaster\\DriverBackup'");
                sb.AppendLine("$restoredProps = 0");
                sb.AppendLine("$advCsv = Join-Path $bkDir 'orig_advprops.csv'");
                sb.AppendLine("if (Test-Path $advCsv) {");
                sb.AppendLine("  try {");
                sb.AppendLine("    $rows = Import-Csv -Path $advCsv -ErrorAction SilentlyContinue");
                sb.AppendLine("    foreach ($r in $rows) {");
                sb.AppendLine("      if ($r.RegistryKeyword -and $null -ne $r.RegistryValue -and $r.RegistryValue -ne '') {");
                sb.AppendLine("        try { Set-NetAdapterAdvancedProperty -Name $wifi.Name -RegistryKeyword $r.RegistryKeyword -RegistryValue $r.RegistryValue -NoRestart -ErrorAction SilentlyContinue; $restoredProps++ } catch {}");
                sb.AppendLine("      }");
                sb.AppendLine("    }");
                sb.AppendLine("  } catch {}");
                sb.AppendLine("}");
                sb.AppendLine("$pmFile = Join-Path $bkDir 'orig_power.txt'");
                sb.AppendLine("if (Test-Path $pmFile) {");
                sb.AppendLine("  try {");
                sb.AppendLine("    $pmVal = (Get-Content -Path $pmFile -Raw -ErrorAction SilentlyContinue).Trim()");
                sb.AppendLine("    if ($pmVal -eq 'Enabled' -or $pmVal -eq 'Disabled') { Set-NetAdapterPowerManagement -Name $wifi.Name -AllowComputerToTurnOffDevice $pmVal -ErrorAction SilentlyContinue }");
                sb.AppendLine("  } catch {}");
                sb.AppendLine("}");
                sb.AppendLine("$rbSrc = @'");
                sb.AppendLine("using System;");
                sb.AppendLine("using System.Runtime.InteropServices;");
                sb.AppendLine("public static class AnmDriverRollbackHelper {");
                sb.AppendLine("  [StructLayout(LayoutKind.Sequential)]");
                sb.AppendLine("  struct SP_DEVINFO_DATA { public uint cbSize; public Guid ClassGuid; public uint DevInst; public IntPtr Reserved; }");
                sb.AppendLine("  [DllImport(\"setupapi.dll\", SetLastError = true, CharSet = CharSet.Unicode)]");
                sb.AppendLine("  static extern IntPtr SetupDiCreateDeviceInfoList(IntPtr classGuid, IntPtr hwndParent);");
                sb.AppendLine("  [DllImport(\"setupapi.dll\", SetLastError = true, CharSet = CharSet.Unicode)]");
                sb.AppendLine("  static extern bool SetupDiOpenDeviceInfo(IntPtr deviceInfoSet, string deviceInstanceId, IntPtr hwndParent, uint openFlags, ref SP_DEVINFO_DATA deviceInfoData);");
                sb.AppendLine("  [DllImport(\"setupapi.dll\", SetLastError = true)]");
                sb.AppendLine("  static extern bool SetupDiDestroyDeviceInfoList(IntPtr deviceInfoSet);");
                sb.AppendLine("  [DllImport(\"newdev.dll\", SetLastError = true, CharSet = CharSet.Unicode)]");
                sb.AppendLine("  static extern bool DiRollbackDriver(IntPtr deviceInfoSet, ref SP_DEVINFO_DATA deviceInfoData, IntPtr hwndParent, uint flags, out bool needReboot);");
                sb.AppendLine("  public static string Rollback(string instanceId) {");
                sb.AppendLine("    IntPtr set = SetupDiCreateDeviceInfoList(IntPtr.Zero, IntPtr.Zero);");
                sb.AppendLine("    if (set == IntPtr.Zero || set.ToInt64() == -1) return \"CreateListErr:\" + Marshal.GetLastWin32Error();");
                sb.AppendLine("    try {");
                sb.AppendLine("      SP_DEVINFO_DATA data = new SP_DEVINFO_DATA();");
                sb.AppendLine("      data.cbSize = (uint)Marshal.SizeOf(typeof(SP_DEVINFO_DATA));");
                sb.AppendLine("      if (!SetupDiOpenDeviceInfo(set, instanceId, IntPtr.Zero, 0, ref data)) return \"OpenDevErr:\" + Marshal.GetLastWin32Error();");
                sb.AppendLine("      bool needReboot = false;");
                sb.AppendLine("      if (DiRollbackDriver(set, ref data, IntPtr.Zero, 1, out needReboot)) return \"OK:Reboot=\" + needReboot;");
                sb.AppendLine("      int err = Marshal.GetLastWin32Error();");
                sb.AppendLine("      return \"Err:0x\" + err.ToString(\"X8\");");
                sb.AppendLine("    } finally { SetupDiDestroyDeviceInfoList(set); }");
                sb.AppendLine("  }");
                sb.AppendLine("}");
                sb.AppendLine("'@");
                sb.AppendLine("if (-not ('AnmDriverRollbackHelper' -as [type])) { Add-Type -TypeDefinition $rbSrc -ErrorAction SilentlyContinue | Out-Null }");
                sb.AppendLine("$rbRes = 'NoHelper'");
                sb.AppendLine("if ('AnmDriverRollbackHelper' -as [type]) { $rbRes = [AnmDriverRollbackHelper]::Rollback($wifi.PnPDeviceID) }");
                sb.AppendLine("$usedBackup = $false");
                sb.AppendLine("if ($rbRes -notlike 'OK:*') {");
                sb.AppendLine("  $bkDrvDir = Join-Path $bkDir 'orig_driver'");
                sb.AppendLine("  $bkInf = if (Test-Path $bkDrvDir) { Get-ChildItem -Path $bkDrvDir -Filter '*.inf' -Recurse -ErrorAction SilentlyContinue | Select-Object -First 1 } else { $null }");
                sb.AppendLine("  if ($bkInf) {");
                sb.AppendLine("    & pnputil.exe /add-driver $bkInf.FullName /install 2>&1 | Out-Null");
                sb.AppendLine("    if ($LASTEXITCODE -eq 0 -or $LASTEXITCODE -eq 3010 -or $LASTEXITCODE -eq 259) { $usedBackup = $true; $rbRes = 'RestoredFromBackup:' + $bkInf.Name }");
                sb.AppendLine("  }");
                sb.AppendLine("}");
                sb.AppendLine("try { & pnputil.exe /scan-devices 2>&1 | Out-Null } catch {}");
                sb.AppendLine("try { Restart-NetAdapter -Name $wifi.Name -Confirm:$false -ErrorAction SilentlyContinue; Start-Sleep -Seconds 3 } catch {}");
                sb.AppendLine("$pnpNow = Get-CimInstance Win32_PnPSignedDriver -ErrorAction SilentlyContinue | Where-Object { $_.DeviceID -eq $wifi.PnPDeviceID } | Select-Object -First 1");
                sb.AppendLine("$verNow = if ($pnpNow -and $pnpNow.DriverVersion) { $pnpNow.DriverVersion } else { '' }");
                sb.AppendLine("Write-Output ('DRV_RB_OK|' + ($wifi.InterfaceDescription -replace '\\|',' ') + '|' + $verNow + '|' + $rbRes + '|' + $restoredProps)");

                int ec = 0;
                string res = await Task.Run(() => RunPowerShellPossiblyElevated(sb.ToString(), 75000, out ec));
                string line = "";
                foreach (string ln in (res ?? "").Split(new char[] { '\r', '\n' }, StringSplitOptions.RemoveEmptyEntries))
                {
                    if (ln.StartsWith("DRV_RB_OK|") || ln.StartsWith("DRV_RB_ERR|")) { line = ln.Trim(); break; }
                }
                if (line.StartsWith("DRV_RB_OK|"))
                {
                    string[] p = line.Split('|');
                    string nic = p.Length > 1 ? p[1] : "Wi-Fi";
                    string ver = p.Length > 2 ? p[2] : "";
                    string rbStatus = p.Length > 3 ? p[3] : "";
                    string propsN = p.Length > 4 ? p[4] : "0";
                    AppendLog((isEn ? "Wi-Fi driver rollback completed: " : "Відкат драйвера Wi-Fi виконано: ") + nic + " v" + ver + " (" + rbStatus + ", props=" + propsN + ")");
                    bool noPrev = rbStatus.IndexOf("E0000236", StringComparison.OrdinalIgnoreCase) >= 0;
                    MessageBox.Show(
                        (isEn
                            ? "Wi-Fi driver rollback completed.\n\nAdapter: " + nic + "\nActive driver version: " + ver + "\nDriver rollback status: " + (noPrev ? "Already on original driver (NDIS & power settings restored)" : rbStatus) + "\nRestored adapter parameters: " + propsN
                            : "Відкат драйвера Wi-Fi завершено.\n\nАдаптер: " + nic + "\nПоточна версія драйвера: " + ver + "\nСтатус відкату драйвера: " + (noPrev ? "Вже встановлено оригінальний драйвер (NDIS і живлення відновлено)" : rbStatus) + "\nВідновлено параметрів адаптера: " + propsN),
                        AppName, MessageBoxButtons.OK, MessageBoxIcon.Information);
                }
                else
                {
                    MessageBox.Show(
                        (isEn ? "Could not roll back Wi-Fi driver:\n\n" : "Не вдалося виконати відкат драйвера Wi-Fi:\n\n") + (string.IsNullOrEmpty(line) ? CleanPowerShellOutput(res) : line),
                        AppName, MessageBoxButtons.OK, MessageBoxIcon.Warning);
                }
            }
            finally
            {
                hsDrvBusy = false;
                UpdateHotspotButtonsAndTabs();
                await RefreshWifiDriverInfoAsync();
            }
        }

        private async Task RefreshHotspotStatusAsync(bool silent)
        {
            if (hsActiveEngine == "wfd" && hsWfdHostProc != null)
            {
                bool alive = false;
                try { alive = !hsWfdHostProc.HasExited; } catch { }
                if (alive)
                {
                    hsActive = true;
                    if (!this.IsDisposed)
                    {
                        StartHotspotPacketMonitor();
                        UpdateHotspotButtonsAndTabs();
                        UpdateHotspotStatusLabels();
                    }
                    return;
                }
                hsActiveEngine = "";
            }
            string probe =
                "try {\r\n" +
                "  $profs = @()\r\n" +
                "  $p0 = [Windows.Networking.Connectivity.NetworkInformation,Windows.Networking.Connectivity,ContentType=WindowsRuntime]::GetInternetConnectionProfile()\r\n" +
                "  if ($p0) { $profs += $p0 }\r\n" +
                "  $profs += [Windows.Networking.Connectivity.NetworkInformation,Windows.Networking.Connectivity,ContentType=WindowsRuntime]::GetConnectionProfiles()\r\n" +
                "  $st = 'Off'; $cc = 0; $eng = ''\r\n" +
                "  foreach ($p in $profs) {\r\n" +
                "    if (-not $p) { continue }\r\n" +
                "    try {\r\n" +
                "      $m = [Windows.Networking.NetworkOperators.NetworkOperatorTetheringManager,Windows.Networking.NetworkOperators,ContentType=WindowsRuntime]::CreateFromConnectionProfile($p)\r\n" +
                "      $cur = $m.TetheringOperationalState.ToString()\r\n" +
                "      if ($cur -eq 'On') { $st = 'On'; $cc = $m.ClientCount; $eng = 'winrt'; break }\r\n" +
                "    } catch {}\r\n" +
                "  }\r\n" +
                "  if ($st -ne 'On') {\r\n" +
                "    try {\r\n" +
                "      $hn = (cmd /c 'netsh wlan show hostednetwork' 2>nul) -join ' '\r\n" +
                "      if ($hn -match 'Status\\s*:\\s*Started|Стан\\s*:\\s*Запущено|Состояние\\s*:\\s*Запущено') { $st = 'On'; $eng = 'hosted' }\r\n" +
                "    } catch {}\r\n" +
                "  }\r\n" +
                "  $ad = Get-NetAdapter -IncludeHidden -ErrorAction SilentlyContinue | Where-Object { ($_.InterfaceDescription -like '*Wi-Fi Direct Virtual Adapter*' -or $_.InterfaceDescription -like '*Hosted Network Virtual Adapter*' -or $_.Name -like 'Local Area Connection*') -and $_.Status -eq 'Up' } | Select-Object -First 1\r\n" +
                "  $ip = ''; $an = ''\r\n" +
                "  if ($ad) {\r\n" +
                "    $an = $ad.Name\r\n" +
                "    $ip = (Get-NetIPAddress -InterfaceIndex $ad.ifIndex -AddressFamily IPv4 -ErrorAction SilentlyContinue | Where-Object { $_.IPAddress -notlike '169.254.*' } | Select-Object -First 1 -ExpandProperty IPAddress)\r\n" +
                "  }\r\n" +
                "  Write-Output ('HS_STAT|' + $st + '|' + $cc + '|' + $ip + '|' + $an + '|' + $eng)\r\n" +
                "} catch { Write-Output 'HS_STAT|Unknown|0|||' }";
            int ec = 0;
            string outTxt = await Task.Run(() => RunPowerShellEncoded(probe, 10000, out ec));
            foreach (string rawLine in outTxt.Split(new char[] { '\r', '\n' }, StringSplitOptions.RemoveEmptyEntries))
            {
                if (rawLine.StartsWith("HS_STAT|"))
                {
                    string[] parts = rawLine.Split('|');
                    if (parts.Length >= 4)
                    {
                        hsActive = string.Equals(parts[1], "On", StringComparison.OrdinalIgnoreCase);
                        hsConnectedClients = ParseIntSafe(parts[2], 0, 0, 64);
                        hsActiveAdapterIp = parts[3].Trim();
                        if (parts.Length >= 5 && !string.IsNullOrEmpty(parts[4].Trim())) hsActiveAdapterName = parts[4].Trim();
                        if (parts.Length >= 6) hsActiveEngine = hsActive ? parts[5].Trim() : "";
                    }
                    break;
                }
            }
            if (!this.IsDisposed)
            {
                if (hsActive) StartHotspotPacketMonitor();
                else StopHotspotPacketMonitor();
                UpdateHotspotButtonsAndTabs();
                UpdateHotspotStatusLabels();
                if (!silent) AppendLog((isEn ? "Hotspot status: " : "Статус точки Wi-Fi: ") + (hsActive ? "ON" : "OFF") + ", clients: " + hsConnectedClients);
            }
        }

        private async Task TestHotspotReadinessAsync()
        {
            if (hsBusy) return;
            string bt = ((char)96).ToString();
            string probe =
                "$ProgressPreference = 'SilentlyContinue'\r\n" +
                "$ErrorActionPreference = 'SilentlyContinue'\r\n" +
                "$w = (Get-Service -Name 'WlanSvc').Status\r\n" +
                "$r = (Get-Service -Name 'RmSvc').Status\r\n" +
                "$s = (Get-Service -Name 'SharedAccess').Status\r\n" +
                "$i = (Get-Service -Name 'icssvc').Status\r\n" +
                "$wifi = Get-NetAdapter -Physical | Where-Object { $_.InterfaceDescription -match 'Wi-Fi|Wireless|802\\.11|WLAN' -or $_.Name -match 'Wi-Fi|WLAN' } | Select-Object -First 1\r\n" +
                "$wName = if ($wifi) { $wifi.Name + ' (' + $wifi.Status + ')' } else { 'NONE' }\r\n" +
                "$wfdPnp = Get-PnpDevice -Class Net | Where-Object { $_.FriendlyName -match 'Wi-Fi Direct Virtual Adapter' }\r\n" +
                "$wfdSt = if ($wfdPnp) { (($wfdPnp | ForEach-Object { $_.Status + ':' + $(if ($_.Present) { 'P' } else { 'NP' }) }) -join ',') } else { 'Standby/None' }\r\n" +
                "$scopeAddr = (Get-ItemProperty -Path 'HKLM:\\SYSTEM\\CurrentControlSet\\Services\\SharedAccess\\Parameters' -Name 'ScopeAddress' -ErrorAction SilentlyContinue).ScopeAddress\r\n" +
                "$saTxt = if ($scopeAddr) { $scopeAddr.ToString() } else { 'default' }\r\n" +
                "$drvSoftAp = ''\r\n" +
                "try { $dl = (cmd /c 'netsh wlan show drivers' 2>nul) | Where-Object { $_ -match 'Hosted network|Wi-Fi Direct|Розміщена|Пряме' } | Select-Object -First 2; if ($dl) { $drvSoftAp = (($dl | ForEach-Object { ($_.ToString().Trim() -replace '\\s{2,}',' ') }) -join ' | ') -replace '\\|','/' } } catch {}\r\n" +
                "$radioState = 'Unknown'\r\n" +
                "try {\r\n" +
                "  Add-Type -AssemblyName System.Runtime.WindowsRuntime\r\n" +
                "  [Windows.Devices.Radios.Radio,Windows.System.Devices,ContentType=WindowsRuntime] | Out-Null\r\n" +
                "  $asT = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation" + bt + "1' })[0]\r\n" +
                "  $t = $asT.MakeGenericMethod([System.Collections.Generic.IReadOnlyList[Windows.Devices.Radios.Radio]]).Invoke($null, @([Windows.Devices.Radios.Radio]::GetRadiosAsync()))\r\n" +
                "  $t.Wait() | Out-Null\r\n" +
                "  $wRad = $t.Result | Where-Object { $_.Kind.ToString() -eq 'WiFi' } | Select-Object -First 1\r\n" +
                "  $radioState = if ($wRad) { $wRad.State.ToString() } else { 'NoWiFiRadio' }\r\n" +
                "} catch {}\r\n" +
                "$cap = 'NoProfile'; $state = 'Off'\r\n" +
                "try {\r\n" +
                "  $cands = @()\r\n" +
                "  $p0 = [Windows.Networking.Connectivity.NetworkInformation,Windows.Networking.Connectivity,ContentType=WindowsRuntime]::GetInternetConnectionProfile()\r\n" +
                "  if ($p0) { $cands += $p0 }\r\n" +
                "  $cands += [Windows.Networking.Connectivity.NetworkInformation,Windows.Networking.Connectivity,ContentType=WindowsRuntime]::GetConnectionProfiles()\r\n" +
                "  foreach ($c in $cands) {\r\n" +
                "    if (-not $c) { continue }\r\n" +
                "    $cv = [Windows.Networking.NetworkOperators.NetworkOperatorTetheringManager,Windows.Networking.NetworkOperators,ContentType=WindowsRuntime]::GetTetheringCapabilityFromConnectionProfile($c).ToString()\r\n" +
                "    $cap = $cv\r\n" +
                "    if ($cv -eq 'Enabled') {\r\n" +
                "      $m = [Windows.Networking.NetworkOperators.NetworkOperatorTetheringManager,Windows.Networking.NetworkOperators,ContentType=WindowsRuntime]::CreateFromConnectionProfile($c)\r\n" +
                "      $state = $m.TetheringOperationalState.ToString()\r\n" +
                "      break\r\n" +
                "    }\r\n" +
                "  }\r\n" +
                "} catch { $cap = 'Error' }\r\n" +
                "$vAdap = Get-NetAdapter | Where-Object { ($_.InterfaceDescription -like '*Wi-Fi Direct Virtual Adapter*' -or $_.Name -like 'Local Area Connection*') -and $_.Status -eq 'Up' } | Select-Object -First 1\r\n" +
                "$vIp = if ($vAdap) { (Get-NetIPAddress -InterfaceIndex $vAdap.ifIndex -AddressFamily IPv4 | Where-Object { $_.IPAddress -notlike '169.254.*' } | Select-Object -First 1 -ExpandProperty IPAddress) } else { '' }\r\n" +
                "$tUp = $false\r\n" +
                "try { $tc = New-Object System.Net.Sockets.TcpClient; $ar = $tc.BeginConnect('127.0.0.1', " + hsHttpPort + ", $null, $null); if ($ar.AsyncWaitHandle.WaitOne(800, $false) -and $tc.Connected) { $tUp = $true }; $tc.Close() } catch {}\r\n" +
                "Write-Output ('TEST|' + $w + '|' + $s + '|' + $i + '|' + $wName + '|' + $cap + '|' + $state + '|' + $vIp + '|' + $tUp + '|' + $radioState + '|' + $r + '|' + $wfdSt + '|' + $saTxt + '|' + $drvSoftAp)";
            int ec = 0;
            string outTxt = await Task.Run(() => RunPowerShellEncoded(probe, 14000, out ec));
            string[] p = new string[0];
            foreach (string ln in outTxt.Split(new char[] { '\r', '\n' }, StringSplitOptions.RemoveEmptyEntries))
            {
                if (ln.StartsWith("TEST|")) { p = ln.Split('|'); break; }
            }
            if (p.Length < 13)
            {
                MessageBox.Show(isEn ? "Hotspot diagnostic probe returned no data." : "Діагностика точки Wi-Fi не повернула даних.", AppName, MessageBoxButtons.OK, MessageBoxIcon.Warning);
                return;
            }
            bool capOk = string.Equals(p[5], "Enabled", StringComparison.OrdinalIgnoreCase);
            bool wifiOk = p[4] != "NONE";
            bool radioOn = string.Equals(p[9], "On", StringComparison.OrdinalIgnoreCase);
            bool wfdStandby = p[11].IndexOf(":NP", StringComparison.OrdinalIgnoreCase) >= 0 || p[11].IndexOf("OK", StringComparison.OrdinalIgnoreCase) >= 0;
            StringBuilder msg = new StringBuilder();
            msg.AppendLine(isEn ? "Wi-Fi Hotspot Readiness Diagnostics (Windows 11)" : "Діагностика готовності точки доступу Wi-Fi (Windows 11)");
            msg.AppendLine("----------------------------------------");
            msg.AppendLine((wifiOk ? "[OK] " : "[ERR] ") + (isEn ? "Wi-Fi Adapter: " : "Wi-Fi адаптер: ") + p[4]);
            msg.AppendLine((wfdStandby ? "[OK] " : "[INFO] ") + "Wi-Fi Direct Virtual Adapter (PnP): " + p[11]
                + (p[11].IndexOf(":NP", StringComparison.OrdinalIgnoreCase) >= 0 ? (isEn ? " (standby — activated by icssvc on Start)" : " (режим очікування — активується icssvc при старті)") : ""));
            msg.AppendLine((radioOn ? "[OK] " : "[AUTO] ") + (isEn ? "Wi-Fi Radio State: " : "Стан Wi-Fi радіомодуля: ") + p[9]
                + (radioOn ? "" : (isEn ? " (auto-turned ON on Hotspot start)" : " (буде автоувімкнено при запуску)")));
            msg.AppendLine((capOk ? "[OK] " : "[ERR] ") + (isEn ? "WinRT Tethering Capability: " : "Підтримка Mobile Hotspot (WinRT): ") + p[5]);
            msg.AppendLine("[INFO] " + (isEn ? "Hotspot State: " : "Поточний стан Hotspot: ") + p[6] + (string.IsNullOrEmpty(p[7]) ? "" : " (" + p[7] + ")"));
            msg.AppendLine("[INFO] Services — WlanSvc: " + p[1] + " | RmSvc: " + p[10] + " | SharedAccess: " + p[2] + " (Scope=" + p[12] + ") | icssvc: " + p[3]);
            if (p.Length >= 14 && !string.IsNullOrEmpty(p[13]))
            {
                msg.AppendLine("[INFO] " + (isEn ? "Wi-Fi Driver SoftAP: " : "Драйвер Wi-Fi (SoftAP): ") + p[13]);
            }
            msg.AppendLine((p[8] == "True" ? "[OK] " : "[INFO] ") + (isEn ? "Isolated Proxy Port 127.0.0.1:" : "Ізольований проксі 127.0.0.1:") + hsHttpPort + " — " + (p[8] == "True" ? "LISTENING" : (isEn ? "starts automatically on Hotspot ON" : "запуститься автоматично при ввімкненні")));
            msg.AppendLine();
            msg.AppendLine(capOk && wifiOk
                ? (isEn ? "Result: Ready — all Windows 11 Hotspot prerequisites apply automatically on Start." : "Результат: Готово — усі налаштування Windows 11 застосуються автоматично при запуску.")
                : (isEn ? "Action: Ensure Wi-Fi adapter is present and PC has an active Ethernet or Wi-Fi connection." : "Рекомендація: Переконайтесь, що Wi-Fi адаптер присутній і ПК підключено до Ethernet або Wi-Fi."));
            MessageBox.Show(msg.ToString(), AppName, MessageBoxButtons.OK, (capOk && wifiOk) ? MessageBoxIcon.Information : MessageBoxIcon.Warning);
        }

        private void StartHotspotPacketMonitor()
        {
            if (hsPacketTimer == null) return;
            if (!hsPacketTimer.Enabled)
            {
                hsPrevTxPkts = -1;
                hsPrevRxPkts = -1;
                hsPrevTxBytes = -1;
                hsPrevRxBytes = -1;
                hsPrevDrops = -1;
                hsPrevPktTs = DateTime.MinValue;
                hsPacketTimer.Start();
            }
            PollHotspotPacketStats();
        }

        private void StopHotspotPacketMonitor()
        {
            if (hsPacketTimer != null && hsPacketTimer.Enabled) hsPacketTimer.Stop();
            hsPrevTxPkts = -1;
            hsPrevRxPkts = -1;
            hsPrevTxBytes = -1;
            hsPrevRxBytes = -1;
            hsPrevDrops = -1;
            hsPrevPktTs = DateTime.MinValue;
            if (lblHsPktMeta != null && !this.IsDisposed)
            {
                lblHsPktMeta.Text = isEn
                    ? "Waiting for Wi-Fi Hotspot to start — live TX/RX packets, throughput & active flows will appear here."
                    : "Очікування запуску точки Wi-Fi — живі TX/RX пакети, швидкість і активні потоки з'являться тут.";
            }
        }

        private void ClearHotspotPacketMonitor()
        {
            hsSessTxPkts = 0; hsSessRxPkts = 0; hsSessTxBytes = 0; hsSessRxBytes = 0; hsSessDrops = 0;
            hsTxHist.Clear();
            hsRxHist.Clear();
            hsPktLogLines.Clear();
            if (lblHsPktTxVal != null) lblHsPktTxVal.Text = "TX: 0 pkt/s  (0.0 KB/s)  |  0 pkt";
            if (lblHsPktRxVal != null) lblHsPktRxVal.Text = "RX: 0 pkt/s  (0.0 KB/s)  |  0 pkt";
            if (txtHsPktLog != null)
            {
                txtHsPktLog.Text = isEn
                    ? "Packet log cleared. Waiting for Hotspot traffic..."
                    : "Журнал пакетів очищено. Очікування трафіку точки Wi-Fi...";
            }
            if (pnlHsPktGraph != null) pnlHsPktGraph.Invalidate();
        }

        private static string FormatByteSize(long bytes)
        {
            if (bytes < 1024) return bytes + " B";
            double kb = bytes / 1024.0;
            if (kb < 1024.0) return kb.ToString("0.0") + " KB";
            double mb = kb / 1024.0;
            if (mb < 1024.0) return mb.ToString("0.00") + " MB";
            return (mb / 1024.0).ToString("0.00") + " GB";
        }

        private void PollHotspotPacketStats()
        {
            if (this.IsDisposed || hsPktPaused) return;
            if (!hsActive)
            {
                if (hsPacketTimer != null && hsPacketTimer.Enabled) hsPacketTimer.Stop();
                return;
            }
            try
            {
                string targetGw = !string.IsNullOrEmpty(hsActiveAdapterIp) ? hsActiveAdapterIp : (hsDedicatedGw ? hsGwIp : "192.168.137.1");
                string subnetPrefix = "";
                string[] octs = targetGw.Split('.');
                if (octs.Length == 4) subnetPrefix = octs[0] + "." + octs[1] + "." + octs[2] + ".";

                NetworkInterface matched = null;
                NetworkInterface fallbackWifi = null;
                NetworkInterface[] allNics = NetworkInterface.GetAllNetworkInterfaces();
                for (int i = 0; i < allNics.Length; i++)
                {
                    NetworkInterface ni = allNics[i];
                    if (ni.OperationalStatus != OperationalStatus.Up || ni.NetworkInterfaceType == NetworkInterfaceType.Loopback) continue;
                    if (!string.IsNullOrEmpty(hsActiveAdapterName) && string.Equals(ni.Name, hsActiveAdapterName, StringComparison.OrdinalIgnoreCase))
                    {
                        matched = ni;
                        break;
                    }
                    if (ni.Description != null && (ni.Description.IndexOf("Wi-Fi Direct Virtual Adapter", StringComparison.OrdinalIgnoreCase) >= 0
                        || ni.Description.IndexOf("Hosted Network Virtual Adapter", StringComparison.OrdinalIgnoreCase) >= 0))
                    {
                        matched = ni;
                        break;
                    }
                    if (matched == null && !string.IsNullOrEmpty(subnetPrefix))
                    {
                        try
                        {
                            foreach (UnicastIPAddressInformation ua in ni.GetIPProperties().UnicastAddresses)
                            {
                                if (ua.Address != null && ua.Address.AddressFamily == AddressFamily.InterNetwork && ua.Address.ToString().StartsWith(subnetPrefix))
                                {
                                    matched = ni;
                                    break;
                                }
                            }
                        }
                        catch { }
                    }
                    if (fallbackWifi == null && ni.NetworkInterfaceType == NetworkInterfaceType.Wireless80211) fallbackWifi = ni;
                }
                if (matched == null) matched = fallbackWifi;
                if (matched == null) return;

                IPv4InterfaceStatistics st = matched.GetIPv4Statistics();
                long txPkts = st.UnicastPacketsSent + st.NonUnicastPacketsSent;
                long rxPkts = st.UnicastPacketsReceived + st.NonUnicastPacketsReceived;
                long txBytes = st.BytesSent;
                long rxBytes = st.BytesReceived;
                long drops = st.OutgoingPacketsDiscarded + st.IncomingPacketsDiscarded + st.OutgoingPacketsWithErrors + st.IncomingPacketsWithErrors;
                DateTime now = DateTime.UtcNow;

                double txPps = 0, rxPps = 0, txKbps = 0, rxKbps = 0;
                long dTxP = 0, dRxP = 0, dDrops = 0;
                if (hsPrevTxPkts >= 0 && hsPrevPktTs != DateTime.MinValue)
                {
                    double dt = Math.Max(0.25, (now - hsPrevPktTs).TotalSeconds);
                    dTxP = Math.Max(0, txPkts - hsPrevTxPkts);
                    dRxP = Math.Max(0, rxPkts - hsPrevRxPkts);
                    long dTxB = Math.Max(0, txBytes - hsPrevTxBytes);
                    long dRxB = Math.Max(0, rxBytes - hsPrevRxBytes);
                    dDrops = Math.Max(0, drops - hsPrevDrops);

                    txPps = dTxP / dt;
                    rxPps = dRxP / dt;
                    txKbps = (dTxB / 1024.0) / dt;
                    rxKbps = (dRxB / 1024.0) / dt;

                    hsSessTxPkts += dTxP;
                    hsSessRxPkts += dRxP;
                    hsSessTxBytes += dTxB;
                    hsSessRxBytes += dRxB;
                    hsSessDrops += dDrops;
                }
                hsPrevTxPkts = txPkts;
                hsPrevRxPkts = rxPkts;
                hsPrevTxBytes = txBytes;
                hsPrevRxBytes = rxBytes;
                hsPrevDrops = drops;
                hsPrevPktTs = now;

                int activeFlows = 0;
                try
                {
                    TcpConnectionInformation[] conns = IPGlobalProperties.GetIPGlobalProperties().GetActiveTcpConnections();
                    for (int i = 0; i < conns.Length; i++)
                    {
                        TcpConnectionInformation ci = conns[i];
                        if (ci.State != TcpState.Established) continue;
                        string lIp = ci.LocalEndPoint != null ? ci.LocalEndPoint.Address.ToString() : "";
                        string rIp = ci.RemoteEndPoint != null ? ci.RemoteEndPoint.Address.ToString() : "";
                        int lPort = ci.LocalEndPoint != null ? ci.LocalEndPoint.Port : 0;
                        if ((!string.IsNullOrEmpty(subnetPrefix) && (lIp.StartsWith(subnetPrefix) || rIp.StartsWith(subnetPrefix)))
                            || lPort == hsHttpPort || lPort == hsSocksPort)
                        {
                            activeFlows++;
                        }
                    }
                }
                catch { }

                hsTxHist.Add((int)Math.Min(1000000, Math.Round(txPps)));
                hsRxHist.Add((int)Math.Min(1000000, Math.Round(rxPps)));
                if (hsTxHist.Count > 30) hsTxHist.RemoveAt(0);
                if (hsRxHist.Count > 30) hsRxHist.RemoveAt(0);

                if (lblHsPktTxVal != null)
                    lblHsPktTxVal.Text = "TX: " + Math.Round(txPps) + " pkt/s  (" + txKbps.ToString("0.0") + " KB/s)  |  " + hsSessTxPkts + " pkt (" + FormatByteSize(hsSessTxBytes) + ")";
                if (lblHsPktRxVal != null)
                    lblHsPktRxVal.Text = "RX: " + Math.Round(rxPps) + " pkt/s  (" + rxKbps.ToString("0.0") + " KB/s)  |  " + hsSessRxPkts + " pkt (" + FormatByteSize(hsSessRxBytes) + ")";
                if (lblHsPktMeta != null)
                    lblHsPktMeta.Text = (isEn ? "Adapter: " : "Адаптер: ") + matched.Name
                        + "  ·  GW: " + targetGw
                        + "  ·  " + (isEn ? "Flows: " : "Потоки: ") + activeFlows
                        + "  ·  " + (isEn ? "Drops: " : "Втрати: ") + hsSessDrops;

                string ts = DateTime.Now.ToString("HH:mm:ss");
                string line = "[" + ts + "] TX +" + dTxP + " pkt (" + txKbps.ToString("0.0") + " KB/s) | RX +" + dRxP + " pkt (" + rxKbps.ToString("0.0") + " KB/s) | flows:" + activeFlows + (dDrops > 0 ? " | DROP +" + dDrops : "");
                hsPktLogLines.Insert(0, line);
                if (hsPktLogLines.Count > 36) hsPktLogLines.RemoveAt(hsPktLogLines.Count - 1);
                if (txtHsPktLog != null) txtHsPktLog.Text = string.Join("\r\n", hsPktLogLines.ToArray());
                if (pnlHsPktGraph != null) pnlHsPktGraph.Invalidate();
            }
            catch { }
        }

        private void DrawHotspotPacketGraph(Graphics g, Rectangle bounds)
        {
            if (bounds.Width < 10 || bounds.Height < 10) return;
            g.Clear(Color.FromArgb(16, 24, 34));
            using (Pen gridPen = new Pen(Color.FromArgb(30, 41, 59)))
            {
                g.DrawLine(gridPen, 4, bounds.Height / 2, bounds.Width - 4, bounds.Height / 2);
            }
            int count = Math.Min(hsTxHist.Count, hsRxHist.Count);
            int peak = 10;
            for (int i = 0; i < count; i++)
            {
                if (hsTxHist[i] > peak) peak = hsTxHist[i];
                if (hsRxHist[i] > peak) peak = hsRxHist[i];
            }
            int slots = 30;
            float slotW = (bounds.Width - 8f) / slots;
            int maxH = bounds.Height - 20;
            using (SolidBrush txBrush = new SolidBrush(Color.FromArgb(16, 185, 129)))
            using (SolidBrush rxBrush = new SolidBrush(Color.FromArgb(56, 189, 248)))
            {
                for (int i = 0; i < count; i++)
                {
                    int slotIdx = (slots - count) + i;
                    float x = 4f + slotIdx * slotW;
                    float bw = Math.Max(2f, (slotW - 2f) / 2f);
                    int th = Math.Max(2, (int)Math.Round((hsTxHist[i] / (double)peak) * maxH));
                    int rh = Math.Max(2, (int)Math.Round((hsRxHist[i] / (double)peak) * maxH));
                    g.FillRectangle(txBrush, x, bounds.Height - 4 - th, bw, th);
                    g.FillRectangle(rxBrush, x + bw + 0.5f, bounds.Height - 4 - rh, bw, rh);
                }
            }
            using (Font f = new Font("Consolas", 7.0f))
            using (SolidBrush tb = new SolidBrush(Color.FromArgb(148, 163, 184)))
            {
                g.DrawString("TX ■  RX ■  peak " + peak + " pkt/s", f, tb, 5, 3);
            }
        }

        private int ShowExitCountdownDialog()
        {
            int choice = 1; // 0 = cancel, 1 = exit now, 2 = reset network defaults & exit
            int secondsLeft = 10;
            bool resetting = false;

            using (Form dlg = new Form())
            {
                dlg.Text = isEn ? ("Closing " + AppName) : ("Завершення роботи " + AppName);
                dlg.Size = new Size(510, 310);
                dlg.FormBorderStyle = FormBorderStyle.FixedDialog;
                dlg.StartPosition = FormStartPosition.CenterParent;
                dlg.MaximizeBox = false;
                dlg.MinimizeBox = false;
                dlg.ShowInTaskbar = false;
                dlg.TopMost = true;
                dlg.BackColor = cCanvas;
                dlg.ForeColor = cText;
                if (appIconSmall != null) dlg.Icon = appIconSmall;

                Label lblTitle = new Label
                {
                    Location = new Point(22, 16),
                    Size = new Size(450, 24),
                    Font = new Font("Segoe UI", 10.5f, FontStyle.Bold),
                    ForeColor = darkMode ? Color.White : Color.FromArgb(23, 26, 33),
                    Text = isEn ? "Restore Windows network settings to defaults?" : "Повернути всі мережеві налаштування за замовчуванням?"
                };

                Label lblDesc = new Label
                {
                    Location = new Point(22, 46),
                    Size = new Size(450, 56),
                    Font = new Font("Segoe UI", 8.6f),
                    ForeColor = cTextMuted,
                    Text = isEn
                        ? "Before exiting, you can reset all Windows network, VPN, Proxy (WinINET + WinHTTP), Wi-Fi Hotspot, Kill Switch, DNS and Winsock settings to defaults so apps like WhatsApp Desktop work cleanly."
                        : "Перед закриттям можна скинути всі мережеві, VPN, Proxy (WinINET + WinHTTP), точку Wi-Fi, Kill Switch, DNS та Winsock до стандартних параметрів Windows (вирішує проблеми з WhatsApp Desktop та іншими програмами)."
                };

                Label lblCountdown = new Label
                {
                    Location = new Point(22, 110),
                    Size = new Size(450, 20),
                    Font = new Font("Consolas", 9.0f, FontStyle.Bold),
                    ForeColor = cAccent,
                    Text = isEn ? ("Auto-closing in " + secondsLeft + " s...") : ("Автоматичне закриття через " + secondsLeft + " с...")
                };

                ProgressBar prg = new ProgressBar
                {
                    Location = new Point(22, 134),
                    Size = new Size(450, 12),
                    Style = ProgressBarStyle.Continuous,
                    Minimum = 0,
                    Maximum = 10,
                    Value = 10
                };

                Button btnResetExit = new Button
                {
                    Location = new Point(22, 162),
                    Size = new Size(450, 38),
                    FlatStyle = FlatStyle.Flat,
                    Font = new Font("Segoe UI", 9.0f, FontStyle.Bold),
                    BackColor = Color.FromArgb(217, 119, 6),
                    ForeColor = Color.White,
                    Cursor = Cursors.Hand,
                    Text = isEn ? "Restore all network defaults & Exit" : "Повернути всі мережеві налаштування за замовчуванням і закрити"
                };
                btnResetExit.FlatAppearance.BorderColor = Color.FromArgb(245, 158, 11);
                btnResetExit.FlatAppearance.BorderSize = 1;

                Button btnExitNow = new Button
                {
                    Location = new Point(22, 210),
                    Size = new Size(220, 34),
                    FlatStyle = FlatStyle.Flat,
                    Font = new Font("Segoe UI", 8.6f, FontStyle.Bold),
                    BackColor = cCard,
                    ForeColor = cText,
                    Cursor = Cursors.Hand,
                    Text = isEn ? ("Exit now (" + secondsLeft + " s)") : ("Закрити зараз (" + secondsLeft + " с)")
                };
                btnExitNow.FlatAppearance.BorderColor = cCardBorder;
                btnExitNow.FlatAppearance.BorderSize = 1;

                Button btnCancel = new Button
                {
                    Location = new Point(252, 210),
                    Size = new Size(220, 34),
                    FlatStyle = FlatStyle.Flat,
                    Font = new Font("Segoe UI", 8.6f, FontStyle.Bold),
                    BackColor = cInput,
                    ForeColor = cTextMuted,
                    Cursor = Cursors.Hand,
                    Text = isEn ? "Cancel" : "Скасувати"
                };
                btnCancel.FlatAppearance.BorderColor = cCardBorder;
                btnCancel.FlatAppearance.BorderSize = 1;

                System.Windows.Forms.Timer tmr = new System.Windows.Forms.Timer { Interval = 1000 };
                tmr.Tick += (ts, te) =>
                {
                    if (resetting) return;
                    secondsLeft--;
                    if (secondsLeft <= 0)
                    {
                        tmr.Stop();
                        choice = 1;
                        dlg.DialogResult = DialogResult.OK;
                        dlg.Close();
                        return;
                    }
                    prg.Value = Math.Max(0, Math.Min(10, secondsLeft));
                    lblCountdown.Text = isEn ? ("Auto-closing in " + secondsLeft + " s...") : ("Автоматичне закриття через " + secondsLeft + " с...");
                    btnExitNow.Text = isEn ? ("Exit now (" + secondsLeft + " s)") : ("Закрити зараз (" + secondsLeft + " с)");
                };

                btnResetExit.Click += async (bs, be) =>
                {
                    if (resetting) return;
                    resetting = true;
                    tmr.Stop();
                    btnResetExit.Enabled = false;
                    btnExitNow.Enabled = false;
                    btnCancel.Enabled = false;
                    prg.Style = ProgressBarStyle.Marquee;
                    lblCountdown.Text = isEn
                        ? "Restoring Windows Network, VPN, Proxy & Hotspot to defaults..."
                        : "Відновлення мережі, VPN, Proxy та точки Wi-Fi Windows...";
                    try
                    {
                        StopTorAndRestoreProxy();
                        RollbackCreatedVpnProfiles();
                        string ps = BuildWindowsFullNetworkResetPsScript();
                        await Task.Run(() => { int ec = 0; RunPowerShellPossiblyElevated(ps, 45000, out ec); });
                    }
                    catch { }
                    choice = 2;
                    if (!dlg.IsDisposed)
                    {
                        dlg.DialogResult = DialogResult.Yes;
                        dlg.Close();
                    }
                };

                btnExitNow.Click += (bs, be) =>
                {
                    if (resetting) return;
                    tmr.Stop();
                    choice = 1;
                    dlg.DialogResult = DialogResult.OK;
                    dlg.Close();
                };

                btnCancel.Click += (bs, be) =>
                {
                    if (resetting) return;
                    tmr.Stop();
                    choice = 0;
                    dlg.DialogResult = DialogResult.Cancel;
                    dlg.Close();
                };

                dlg.FormClosing += (fs, fe) =>
                {
                    if (resetting) { fe.Cancel = true; return; }
                    tmr.Stop();
                    if (dlg.DialogResult == DialogResult.None) choice = 0;
                };

                dlg.Controls.AddRange(new Control[] { lblTitle, lblDesc, lblCountdown, prg, btnResetExit, btnExitNow, btnCancel });
                tmr.Start();
                dlg.ShowDialog(this);
                tmr.Stop();
                tmr.Dispose();
            }
            return choice;
        }

        private void RollbackHotspotOnExit()
        {
            StopHotspotPacketMonitor();
            StopWiFiDirectHostProcess();
            if (hsActive && hsAutoRollback)
            {
                hsActive = false;
                hsActiveEngine = "";
                try
                {
                    int ec = 0;
                    RunPowerShellEncoded(BuildHotspotStopPsScript(), 8000, out ec);
                }
                catch { }
            }
            if (hsOwnedTunnel && tunnelSplitOnly)
            {
                try { StopTorAndRestoreProxy(); } catch { }
                hsOwnedTunnel = false;
            }
        }

        private void UpdateHotspotStatusLabels()
        {
            if (lblHsStatusVal == null) return;
            string gwDisplay = !string.IsNullOrEmpty(hsActiveAdapterIp) ? hsActiveAdapterIp : (hsDedicatedGw ? hsGwIp : "192.168.137.1");
            if (hsBusy)
            {
                lblHsStatusVal.Text = isEn ? "Applying isolated Wi-Fi Hotspot..." : "Застосування ізольованої точки Wi-Fi...";
                lblHsStatusVal.ForeColor = cAccent;
            }
            else if (hsActive)
            {
                string engTag = hsActiveEngine == "wfd" ? " [Wi-Fi Direct SoftAP]" : (hsActiveEngine == "hosted" ? " [Hosted Network]" : " [Mobile Hotspot]");
                lblHsStatusVal.Text = (isEn ? "Active — " : "Активна — ") + hsSsid + engTag;
                lblHsStatusVal.ForeColor = Color.FromArgb(52, 211, 153);
            }
            else
            {
                lblHsStatusVal.Text = isEn ? "Inactive (PC network untouched)" : "Вимкнено (мережа ПК без змін)";
                lblHsStatusVal.ForeColor = cText;
            }

            string chanTxt;
            if (!hsRouteVpn) chanTxt = isEn ? "Direct" : "Прямий";
            else if (hsVpnSource == "tor") chanTxt = "Tor :" + hsHttpPort + "/:" + hsSocksPort;
            else if (hsVpnSource == "singbox") chanTxt = "sing-box :" + hsHttpPort;
            else if (hsVpnSource == "custom-adapter") chanTxt = "VPN " + (string.IsNullOrEmpty(hsVpnAdapter) ? "Adapter" : hsVpnAdapter);
            else chanTxt = "VPN Split-Tunnel";

            string secTag = hsMaxSecurity ? (isEn ? " [Enc+Guard]" : " [Захист+Шифр]") : "";
            lblHsRouteSummary.Text = (isEn ? "PC LAN (UNCHANGED)  →  " : "Мережа ПК (БЕЗ ЗМІН)  →  ")
                + chanTxt + secTag + "  →  Wi-Fi " + gwDisplay + "/" + MaskToCidrPrefix(hsMask);
            lblHsClientsVal.Text = (isEn ? "Wi-Fi clients: " : "Wi-Fi клієнти: ") + hsConnectedClients + " / " + hsMaxClients
                + "  ·  " + (isEn ? "PC apps untouched" : "Програми ПК без змін");
            if (lblHsAutoSummary != null)
            {
                string modeLabel = hsAutoGateway
                    ? (isEn ? "[AUTO]" : "[АВТО]")
                    : (isEn ? "[MANUAL]" : "[РУЧНИЙ]");
                lblHsAutoSummary.Text = modeLabel + "  " + (isEn ? "Wi-Fi Gateway: " : "Шлюз Wi-Fi: ") + hsGwIp + "/" + MaskToCidrPrefix(hsMask)
                    + "  ·  DHCP: " + hsDhcpStart + "–" + hsDhcpEnd
                    + "  ·  DNS: " + hsDns1 + (string.IsNullOrEmpty(hsDns2) ? "" : " / " + hsDns2);
            }
        }

        private void UpdateHotspotButtonsAndTabs()
        {
            if (btnHsToggle == null) return;
            btnHsToggle.Enabled = !hsBusy && !hsDrvBusy;
            if (hsActive)
            {
                btnHsToggle.Text = hsBusy ? (isEn ? "Stopping..." : "Зупинка...") : (isEn ? "Stop Wi-Fi Hotspot" : "Вимкнути точку Wi-Fi");
                btnHsToggle.BackColor = Color.FromArgb(220, 38, 38);
                btnHsToggle.ForeColor = Color.White;
                btnHsToggle.FlatAppearance.BorderColor = Color.FromArgb(239, 68, 68);
            }
            else
            {
                btnHsToggle.Text = hsBusy ? (isEn ? "Starting..." : "Запуск...") : (isEn ? "Start Wi-Fi Hotspot" : "Увімкнути точку Wi-Fi");
                btnHsToggle.BackColor = Color.FromArgb(5, 150, 105);
                btnHsToggle.ForeColor = Color.White;
                btnHsToggle.FlatAppearance.BorderColor = Color.FromArgb(16, 185, 129);
            }
            if (btnHsMaxSec != null)
            {
                btnHsMaxSec.Enabled = !hsBusy;
                btnHsMaxSec.Text = hsMaxSecurity
                    ? (isEn ? "Shield + Enc: ON" : "Захист і шифр.: УВІМК")
                    : (isEn ? "Shield + Encrypt" : "Захист і шифрування");
                btnHsMaxSec.BackColor = Color.FromArgb(79, 70, 229);
                btnHsMaxSec.ForeColor = Color.White;
            }
            if (btnHsDrvUpdate != null)
            {
                btnHsDrvUpdate.Enabled = !hsDrvBusy && !hsBusy;
                btnHsDrvUpdate.Text = hsDrvBusy
                    ? (isEn ? "Working on driver..." : "Оновлення драйвера...")
                    : (isEn ? "Update & Optimize Wi-Fi Driver" : "Оновити / оптимізувати драйвер Wi-Fi");
                btnHsDrvUpdate.BackColor = Color.FromArgb(14, 116, 144);
                btnHsDrvUpdate.ForeColor = Color.White;
                btnHsDrvUpdate.FlatAppearance.BorderColor = Color.FromArgb(6, 182, 212);
            }
            if (btnHsDrvInstallFile != null)
            {
                btnHsDrvInstallFile.Enabled = !hsDrvBusy && !hsBusy;
                btnHsDrvInstallFile.Text = isEn ? "Install .INF / .CAB Driver" : "Встановити .INF / .CAB";
            }
            if (btnHsDrvRollback != null)
            {
                btnHsDrvRollback.Enabled = !hsDrvBusy && !hsBusy;
                btnHsDrvRollback.Text = isEn ? "Rollback to Original Driver" : "Відкотити до оригінального драйвера";
                btnHsDrvRollback.BackColor = Color.FromArgb(146, 64, 14);
                btnHsDrvRollback.ForeColor = Color.White;
                btnHsDrvRollback.FlatAppearance.BorderColor = Color.FromArgb(245, 158, 11);
            }
            if (btnHsPktPause != null)
            {
                btnHsPktPause.Text = hsPktPaused
                    ? (isEn ? "Resume" : "Продовжити")
                    : (isEn ? "Pause" : "Пауза");
            }
            Button[] secBtns = new Button[] { btnHsTest, btnHsRefresh, btnHsSyncVpn, btnHsDrvInstallFile, btnHsPktPause, btnHsPktClear, btnHsShowPass, btnHsGenPass, btnHsPreset192, btnHsPreset10, btnHsPreset172, btnHsScrCopy, btnHsScrSave };
            foreach (Button b in secBtns)
            {
                if (b == null) continue;
                b.BackColor = cCard;
                b.ForeColor = b == btnHsSyncVpn || b == btnHsRefresh || b == btnHsTest || b == btnHsDrvInstallFile ? cAccent : cText;
                b.FlatAppearance.BorderColor = cCardBorder;
            }
            if (btnHsManualToggle != null)
            {
                btnHsManualToggle.BackColor = hsManualGwExpanded ? cNavActive : cInput;
                btnHsManualToggle.ForeColor = hsManualGwExpanded ? cAccent : cText;
                btnHsManualToggle.FlatAppearance.BorderColor = hsManualGwExpanded ? cAccent : cCardBorder;
            }
            if (pnlHsManualGw != null)
            {
                pnlHsManualGw.BackColor = cCard;
            }
            if (btnHsScrStart != null && btnHsScrStop != null)
            {
                bool st = hsScriptTab != "stop";
                btnHsScrStart.BackColor = st ? cNavActive : cInput;
                btnHsScrStart.ForeColor = st ? cAccent : cTextMuted;
                btnHsScrStart.FlatAppearance.BorderColor = st ? cAccent : cCardBorder;
                btnHsScrStop.BackColor = !st ? cNavActive : cInput;
                btnHsScrStop.ForeColor = !st ? cAccent : cTextMuted;
                btnHsScrStop.FlatAppearance.BorderColor = !st ? cAccent : cCardBorder;
            }
        }

        private void ApplyHotspotLanguage()
        {
            if (lblHsStatusTitle == null) return;
            lblHsStatusTitle.Text = isEn ? "ISOLATED WI-FI HOTSPOT (PC NETWORK UNTOUCHED → VPN/PROXY → WI-FI)" : "ІЗОЛЬОВАНА ТОЧКА WI-FI (МЕРЕЖА ПК БЕЗ ЗМІН → PROXY/VPN → WI-FI)";
            if (btnHsTest != null) btnHsTest.Text = isEn ? "Test Wi-Fi" : "Тест Wi-Fi";
            btnHsRefresh.Text = isEn ? "Check status" : "Оновити статус";
            btnHsSyncVpn.Text = isEn ? "Sync VPN (" + vpnProtocol.ToUpperInvariant() + ")" : "Підхопити VPN (" + vpnProtocol.ToUpperInvariant() + ")";
            if (lblHsPktTitle != null) lblHsPktTitle.Text = isEn ? "Live Wi-Fi Hotspot Packet Monitor (TX / RX)" : "Живий монітор пакетів точки доступу Wi-Fi (TX / RX)";
            if (btnHsPktClear != null) btnHsPktClear.Text = isEn ? "Clear" : "Очистити";
            if (lblHsPktMeta != null && !hsActive)
                lblHsPktMeta.Text = isEn
                    ? "Waiting for Wi-Fi Hotspot to start — live TX/RX packets, throughput & active flows will appear here."
                    : "Очікування запуску точки Wi-Fi — живі TX/RX пакети, швидкість і активні потоки з'являться тут.";
            if (txtHsPktLog != null && hsPktLogLines.Count == 0)
                txtHsPktLog.Text = isEn
                    ? "Start the Wi-Fi Hotspot above to trace live transmitted & received data packets in real time."
                    : "Увімкніть точку доступу Wi-Fi вище, щоб відстежувати пакети даних (TX/RX) у реальному часі.";
            if (lblHsDrvTitle != null)
                lblHsDrvTitle.Text = isEn
                    ? "Wi-Fi Adapter Driver Manager (WHQL Update, SoftAP Tuning & Original Rollback)"
                    : "Керування драйвером Wi-Fi адаптера (оновлення, оптимізація SoftAP та відкат до оригіналу)";
            if (lblHsDrvInfo != null && string.IsNullOrEmpty(hsDrvLastInfo))
                lblHsDrvInfo.Text = isEn
                    ? "Detecting Wi-Fi adapter driver & backup state..."
                    : "Визначення драйвера Wi-Fi адаптера та стану резервної копії...";

            lblHsCardApTitle.Text = isEn ? "Isolated Encrypted Channel & Wi-Fi Hotspot" : "Ізольований шифрований канал та точка Wi-Fi";
            lblHsSsid.Text = isEn ? "Wi-Fi Name (SSID)" : "Назва мережі (SSID)";
            lblHsPass.Text = isEn ? "WPA2/WPA3 Password (8+)" : "Пароль WPA2/WPA3 (8+)";
            btnHsGenPass.Text = isEn ? "Generate" : "Згенерувати";
            lblHsBand.Text = isEn ? "Frequency Band" : "Діапазон частот";
            lblHsMaxClients.Text = isEn ? "Max clients" : "Макс. клієнтів";
            lblHsWifiAdapter.Text = isEn ? "Wi-Fi adapter" : "Wi-Fi адаптер";
            chkHsRouteVpn.Text = isEn ? "Route Wi-Fi via isolated Proxy / VPN (PC network unchanged)" : "Роздавати Wi-Fi через ізольований Proxy / VPN (мережа ПК без змін)";
            chkHsAutoRollback.Text = isEn ? "Stop Hotspot & rollback Hotspot-only rules on exit" : "Вимикати точку Wi-Fi та відкочувати її правила при закритті";
            if (chkHsMaxSec != null)
                chkHsMaxSec.Text = isEn
                    ? "Channel Protection & Encryption (Hotspot-only DNS leak guard + client LAN isolation; PC untouched)"
                    : "Захист і шифрування каналу Wi-Fi (DNS-захист + ізоляція LAN тільки на точці Wi-Fi; мережа ПК без змін)";
            lblHsVpnSource.Text = isEn ? "Isolated Proxy / VPN channel for Wi-Fi clients" : "Ізольований канал Proxy / VPN для клієнтів Wi-Fi";
            lblHsVpnAdapter.Text = isEn ? "VPN adapter name (for Split-Tunnel / Custom)" : "Назва VPN-адаптера (для Split-Tunnel / ручного)";
            lblHsHttpPort.Text = isEn ? "Isolated HTTP proxy port" : "Ізольований HTTP-проксі порт";
            lblHsSocksPort.Text = isEn ? "Isolated SOCKS5 port" : "Ізольований SOCKS5 порт";

            int prevSrc = HsVpnSourceToIndex(hsVpnSource);
            suppressHsEvents = true;
            try
            {
                cmbHsVpnSource.Items.Clear();
                cmbHsVpnSource.Items.AddRange(isEn
                    ? new object[] { "Tor (isolated encrypted proxy — PC unchanged)", "sing-box (VLESS / Hy2 / TUIC — PC unchanged)", "Windows VPN (Split-Tunnel — PC unchanged)", "Custom VPN adapter (WireGuard / OpenVPN)" }
                    : new object[] { "Tor (ізольований шифрований проксі — мережа ПК без змін)", "sing-box (VLESS / Hy2 / TUIC — мережа ПК без змін)", "Windows VPN-адаптер (Split-Tunnel — мережа ПК без змін)", "Конкретний VPN-адаптер (WireGuard / OpenVPN)" });
                cmbHsVpnSource.SelectedIndex = Math.Min(prevSrc, cmbHsVpnSource.Items.Count - 1);
            }
            finally { suppressHsEvents = false; }

            lblHsCardGwTitle.Text = isEn ? "Dedicated Gateway ONLY for Wi-Fi Hotspot" : "Окремий шлюз тільки для роздачі Wi-Fi";
            if (chkHsAutoGw != null)
                chkHsAutoGw.Text = isEn ? "Automatic gateway configuration for Wi-Fi Hotspot (recommended)" : "Автоматичне налаштування шлюзу для роздачі Wi-Fi (рекомендовано)";
            chkHsDedicatedGw.Text = isEn ? "Use an isolated gateway subnet exclusively for Wi-Fi Hotspot" : "Використовувати окрему підмережу і шлюз тільки для Wi-Fi";
            lblHsGwIp.Text = isEn ? "Hotspot Gateway IP" : "Шлюз Wi-Fi (IPv4)";
            lblHsMask.Text = isEn ? "Hotspot Subnet Mask" : "Маска підмережі";
            lblHsDhcpStart.Text = isEn ? "DHCP Range Start" : "DHCP початок";
            lblHsDhcpEnd.Text = isEn ? "DHCP Range End" : "DHCP кінець";
            lblHsDns1.Text = isEn ? "Hotspot DNS 1" : "DNS 1 (Wi-Fi)";
            lblHsDns2.Text = isEn ? "Hotspot DNS 2" : "DNS 2 (Wi-Fi)";
            chkHsKeepMainGw.Text = isEn ? "Keep PC's main LAN gateway & apps completely untouched" : "Лишати основну мережу, шлюз та програми ПК без змін";
            chkHsIsolateProxy.Text = isEn ? "Restrict isolated proxy access to Wi-Fi subnet only" : "Обмежити ізольований проксі лише підмережею Wi-Fi";
            lblHsGwNote.Text = isEn
                ? "Isolation guarantee: PC's main Ethernet/Wi-Fi adapter, WinINET/WinHTTP proxy, gateway, and apps (WhatsApp, browsers, LAN) are NEVER modified. All encryption, proxy forwarding, and firewall rules apply strictly to the Wi-Fi Hotspot adapter."
                : "Гарантія ізоляції: основний адаптер ПК, системний проксі Windows (WinINET/WinHTTP), шлюз і програми (WhatsApp, браузери, LAN) НІКОЛИ не змінюються. Усі правила шифрування, проксі та брандмауера діють суворо на адаптері точки Wi-Fi.";

            lblHsScriptTitle.Text = isEn ? "Isolated Hotspot Automation Script" : "Скрипт ізольованої точки Wi-Fi (PowerShell)";
            btnHsScrStart.Text = isEn ? "Start Hotspot + VPN" : "Запуск Wi-Fi + VPN";
            btnHsScrStop.Text = isEn ? "Stop & Rollback" : "Зупинка і відкат";
            btnHsScrCopy.Text = isEn ? "Copy" : "Копіювати";
            btnHsScrSave.Text = isEn ? "Save .ps1" : "Зберегти .ps1";

            UpdateHotspotManualToggleText();
            UpdateHotspotButtonsAndTabs();
            UpdateHotspotStatusLabels();
            RefreshHotspotValidation();
        }

        private void BuildSpeedTestView()
        {
            pnlSpeedTest = new Panel { Dock = DockStyle.Fill, AutoScroll = true, Visible = false };
            contentHost.Controls.Add(pnlSpeedTest);

            CardPanel ipCard = new CardPanel { Location = new Point(4, 4), Size = new Size(884, 88), Anchor = AnchorStyles.Top | AnchorStyles.Left | AnchorStyles.Right };
            lblSpeedIpTitle = new Label { Location = new Point(20, 10), Size = new Size(340, 18), Font = new Font("Segoe UI", 8.2f), Tag = "muted" };
            lblSpeedIpValue = new Label { Text = "—", Location = new Point(20, 29), Size = new Size(440, 28), Font = new Font("Consolas", 15f, FontStyle.Bold), Tag = "title" };
            lblSpeedIspValue = new Label { Text = "Провайдер: —", Location = new Point(20, 60), Size = new Size(455, 18), AutoSize = false, AutoEllipsis = true, Font = new Font("Segoe UI", 8.4f, FontStyle.Bold), Tag = "accent" };
            btnSpeedCheckIp = new Button { Location = new Point(492, 28), Size = new Size(110, 30), FlatStyle = FlatStyle.Flat, Font = new Font("Segoe UI", 8.2f, FontStyle.Bold), Cursor = Cursors.Hand, Anchor = AnchorStyles.Top | AnchorStyles.Right };
            btnSpeedCheckIp.FlatAppearance.BorderSize = 1;
            btnSpeedCheckIp.Click += async (s, e) => await CheckExternalIpAsync();
            btnSpeedCopyIp = new Button { Location = new Point(610, 28), Size = new Size(92, 30), FlatStyle = FlatStyle.Flat, Font = new Font("Segoe UI", 8.2f, FontStyle.Bold), Cursor = Cursors.Hand, Anchor = AnchorStyles.Top | AnchorStyles.Right };
            btnSpeedCopyIp.FlatAppearance.BorderSize = 1;
            btnSpeedCopyIp.Click += (s, e) => { if (!hideLocalIdentity && !string.IsNullOrEmpty(lastExternalIp)) Clipboard.SetText(lastExternalIp); };
            btnSpeedHideIp = new Button { Location = new Point(710, 28), Size = new Size(154, 30), FlatStyle = FlatStyle.Flat, Font = new Font("Segoe UI", 8.2f, FontStyle.Bold), Cursor = Cursors.Hand, Anchor = AnchorStyles.Top | AnchorStyles.Right };
            btnSpeedHideIp.FlatAppearance.BorderSize = 1;
            btnSpeedHideIp.Click += (s, e) => ToggleHideLocalIdentity();
            ipCard.Controls.AddRange(new Control[] { lblSpeedIpTitle, lblSpeedIpValue, lblSpeedIspValue, btnSpeedCheckIp, btnSpeedCopyIp, btnSpeedHideIp });
            pnlSpeedTest.Controls.Add(ipCard);

            CardPanel mainCard = new CardPanel { Location = new Point(4, 102), Size = new Size(884, 294), Anchor = AnchorStyles.Top | AnchorStyles.Left | AnchorStyles.Right };
            speedGauge = new SpeedGaugePanel { Location = new Point(16, 14), Size = new Size(852, 206), Anchor = AnchorStyles.Top | AnchorStyles.Left | AnchorStyles.Right, DarkMode = darkMode };

            lblSpeedPhase = new Label { Location = new Point(20, 226), Size = new Size(260, 20), Font = new Font("Segoe UI", 8.5f, FontStyle.Bold), Tag = "muted" };
            prgSpeedTest = new ProgressBar { Location = new Point(20, 252), Size = new Size(260, 8), Style = ProgressBarStyle.Continuous, Minimum = 0, Maximum = 100, Value = 0 };
            btnSpeedStart = new Button { Location = new Point(296, 228), Size = new Size(176, 38), FlatStyle = FlatStyle.Flat, Font = new Font("Segoe UI", 9.4f, FontStyle.Bold), Cursor = Cursors.Hand };
            btnSpeedStart.FlatAppearance.BorderSize = 0;
            btnSpeedStart.Click += async (s, e) => await RunSpeedTestAsync();

            Label lP = new Label { Text = "Ping", Location = new Point(496, 224), AutoSize = true, Font = new Font("Segoe UI", 8.0f), Tag = "muted" };
            lblSpeedPingVal = new Label { Text = "—", Location = new Point(496, 244), Size = new Size(86, 26), Font = new Font("Consolas", 13f, FontStyle.Bold), Tag = "title" };
            Label lJ = new Label { Text = "Jitter", Location = new Point(588, 224), AutoSize = true, Font = new Font("Segoe UI", 8.0f), Tag = "muted" };
            lblSpeedJitterVal = new Label { Text = "—", Location = new Point(588, 244), Size = new Size(86, 26), Font = new Font("Consolas", 13f, FontStyle.Bold), Tag = "title" };
            Label lD = new Label { Text = "Download", Location = new Point(680, 224), AutoSize = true, Font = new Font("Segoe UI", 8.0f), Tag = "accent" };
            lblSpeedDlVal = new Label { Text = "—", Location = new Point(680, 244), Size = new Size(96, 26), Font = new Font("Consolas", 13f, FontStyle.Bold), Tag = "title" };
            Label lU = new Label { Text = "Upload", Location = new Point(780, 224), AutoSize = true, Font = new Font("Segoe UI", 8.0f), ForeColor = Color.FromArgb(164, 208, 7) };
            lblSpeedUlVal = new Label { Text = "—", Location = new Point(780, 244), Size = new Size(96, 26), Font = new Font("Consolas", 13f, FontStyle.Bold), Tag = "title" };

            mainCard.Controls.AddRange(new Control[] { speedGauge, lblSpeedPhase, prgSpeedTest, btnSpeedStart, lP, lblSpeedPingVal, lJ, lblSpeedJitterVal, lD, lblSpeedDlVal, lU, lblSpeedUlVal });
            pnlSpeedTest.Controls.Add(mainCard);

            lblSpeedHistTitle = new Label { Location = new Point(8, 408), AutoSize = true, Font = new Font("Segoe UI", 9.2f, FontStyle.Bold), Tag = "title" };
            btnSpeedClearHist = MakeMiniBtn("Очистити", 784, 404, 100);
            btnSpeedClearHist.Anchor = AnchorStyles.Top | AnchorStyles.Right;
            btnSpeedClearHist.Click += (s, e) => { speedHistory.Clear(); RefreshSpeedHistoryGrid(); SaveSettings(); };

            gridSpeedHistory = new DataGridView
            {
                Location = new Point(4, 434),
                Size = new Size(884, 134),
                Anchor = AnchorStyles.Top | AnchorStyles.Left | AnchorStyles.Right | AnchorStyles.Bottom,
                AllowUserToAddRows = false,
                AllowUserToDeleteRows = false,
                ReadOnly = true,
                RowHeadersVisible = false,
                SelectionMode = DataGridViewSelectionMode.FullRowSelect,
                AutoSizeColumnsMode = DataGridViewAutoSizeColumnsMode.Fill,
                BorderStyle = BorderStyle.FixedSingle,
                EnableHeadersVisualStyles = false
            };
            gridSpeedHistory.Columns.Add(new DataGridViewTextBoxColumn { Name = "Time", HeaderText = "Час", FillWeight = 16 });
            gridSpeedHistory.Columns.Add(new DataGridViewTextBoxColumn { Name = "Ip", HeaderText = "IP", FillWeight = 22 });
            gridSpeedHistory.Columns.Add(new DataGridViewTextBoxColumn { Name = "Ping", HeaderText = "Ping (ms)", FillWeight = 14 });
            gridSpeedHistory.Columns.Add(new DataGridViewTextBoxColumn { Name = "Jitter", HeaderText = "Jitter (ms)", FillWeight = 14 });
            gridSpeedHistory.Columns.Add(new DataGridViewTextBoxColumn { Name = "Dl", HeaderText = "Download (Mbps)", FillWeight = 17 });
            gridSpeedHistory.Columns.Add(new DataGridViewTextBoxColumn { Name = "Ul", HeaderText = "Upload (Mbps)", FillWeight = 17 });
            pnlSpeedTest.Controls.AddRange(new Control[] { lblSpeedHistTitle, btnSpeedClearHist, gridSpeedHistory });
        }

        private void ApplyVpnAndSpeedLanguage()
        {
            if (lblVpnIpTitle != null) lblVpnIpTitle.Text = isEn ? "Current external IP" : "Поточний зовнішній IP";
            if (btnVpnCheckIp != null) btnVpnCheckIp.Text = isEn ? "Check IP" : "Перевірити IP";
            if (btnVpnCopyIp != null) btnVpnCopyIp.Text = isEn ? "Copy" : "Копія";
            if (lblVpnLocTitle != null) lblVpnLocTitle.Text = isEn ? "Exit Country / VPN Location" : "Країна виходу / локація VPN";
            if (lblVpnCfgTitle != null) lblVpnCfgTitle.Text = isEn ? "Tor / Full-tunnel config & commands" : "Конфігурація Tor / команди повного тунелю";
            if (btnVpnRefreshProfiles != null) btnVpnRefreshProfiles.Text = isEn ? "Find profiles" : "Знайти профілі";
            if (btnVpnOpenWin != null) btnVpnOpenWin.Text = isEn ? "Windows VPN Settings" : "Налаштування VPN Windows";
            if (btnVpnCopyCmd != null) btnVpnCopyCmd.Text = isEn ? "Copy" : "Копія";
            if (btnVpnSaveCmd != null) btnVpnSaveCmd.Text = isEn ? "Save" : "Зберегти";
            if (chkVpnDnsGuard != null) chkVpnDnsGuard.Text = isEn ? "DNS leak protection (Tor DNS / 1.1.1.1)" : "Захист від витоку DNS (Tor DNS / 1.1.1.1)";
            if (chkVpnKillSwitch != null) chkVpnKillSwitch.Text = isEn ? "Kill Switch note (block outside tunnel)" : "Kill Switch (блок поза тунелем)";
            if (chkVpnRouteFlag != null) chkVpnRouteFlag.Text = isEn ? "Mark VPN/Tor active on diagrams" : "Позначити VPN/Tor активним на схемі";
            if (btnVpnTabConn != null) btnVpnTabConn.Text = isEn ? "Connection & Security" : "Підключення і безпека";
            if (btnVpnTabApps != null) btnVpnTabApps.Text = isEn ? "Apps via VPN" : "Програми через VPN";
            if (lblVpnAppTitle != null) lblVpnAppTitle.Text = isEn ? "Isolated app launch via VPN (Split Tunneling)" : "Ізольований запуск програм через VPN (Split Tunneling)";
            if (btnVpnAppOpenAdd != null) btnVpnAppOpenAdd.Text = isEn ? "+ Add app" : "+ Додати програму";
            if (btnVpnAppAddInline != null) btnVpnAppAddInline.Text = isEn ? "+ Add app" : "+ Додати програму";
            if (btnVpnFindServers != null) btnVpnFindServers.Text = isEn ? "Verify live" : "Перевірити живі";
            if (btnVpnAppSaveCfg != null) btnVpnAppSaveCfg.Text = isEn ? "Save settings" : "Зберегти налаштування";
            if (btnVpnAppRemove != null) btnVpnAppRemove.Text = isEn ? "Remove" : "Видалити";
            if (btnVpnAppFmtBundle != null) btnVpnAppFmtBundle.Text = isEn ? "All checked (.ps1)" : "Усі позначені (.ps1)";
            if (btnVpnAppFmtSingle != null) btnVpnAppFmtSingle.Text = isEn ? "Selected app (.ps1)" : "Обрана програма (.ps1)";
            if (btnVpnAppFmtSingBox != null) btnVpnAppFmtSingBox.Text = isEn ? "sing-box rules (.json)" : "sing-box правила (.json)";
            if (btnVpnAppCopyScr != null) btnVpnAppCopyScr.Text = isEn ? "Copy" : "Копія";
            if (btnVpnAppSaveScr != null) btnVpnAppSaveScr.Text = isEn ? "Download" : "Завантажити";
            if (gridVpnApps != null && gridVpnApps.Columns.Count >= 6)
            {
                gridVpnApps.Columns["Name"].HeaderText = isEn ? "Name" : "Назва";
                gridVpnApps.Columns["Exe"].HeaderText = isEn ? "Path to .exe" : "Шлях до .exe";
                gridVpnApps.Columns["Mode"].HeaderText = isEn ? "Mode" : "Режим";
                gridVpnApps.Columns["Args"].HeaderText = isEn ? "Args" : "Аргументи";
                gridVpnApps.Columns["Iso"].HeaderText = isEn ? "Profile" : "Профіль";
            }
            UpdateVpnTabStyles();
            UpdateVpnAppsScriptTabStyles();
            UpdateVpnAppsStatusLabel();
            RefreshVpnAppsGrid();
            RefreshVpnAppsScript();
            ApplyVpnConnectLabels();
            if (lblVpnState != null && string.IsNullOrEmpty(lblVpnState.Text))
                lblVpnState.Text = IsAnyVpnActive() ? (isEn ? "VPN connected" : "VPN підключено") : (isEn ? "Direct connection" : "Пряме підключення");

            if (cmbVpnLocation != null)
            {
                int prev = cmbVpnLocation.SelectedIndex;
                cmbVpnLocation.Items.Clear();
                foreach (var loc in vpnLocations) cmbVpnLocation.Items.Add(loc[1] + "  ·  " + (isEn ? loc[3] : loc[2]));
                cmbVpnLocation.SelectedIndex = prev >= 0 && prev < vpnLocations.Length ? prev : 1;
            }

            if (lblSpeedIpTitle != null) lblSpeedIpTitle.Text = isEn ? "Your current IP address" : "Ваша поточна IP-адреса";
            if (btnSpeedCheckIp != null) btnSpeedCheckIp.Text = isEn ? "Refresh IP" : "Оновити IP";
            if (btnSpeedCopyIp != null) btnSpeedCopyIp.Text = isEn ? "Copy" : "Копія";
            if (btnSpeedStart != null && !speedTestRunning) btnSpeedStart.Text = isEn ? "Start speed test" : "Почати тест";
            if (lblSpeedPhase != null && !speedTestRunning) lblSpeedPhase.Text = isEn ? "Ready to start" : "Готово до запуску";
            if (lblSpeedHistTitle != null) lblSpeedHistTitle.Text = isEn ? "Recent measurements" : "Історія вимірювань";
            if (btnSpeedClearHist != null) btnSpeedClearHist.Text = isEn ? "Clear" : "Очистити";
            if (gridSpeedHistory != null && gridSpeedHistory.Columns.Count >= 6)
                gridSpeedHistory.Columns["Time"].HeaderText = isEn ? "Time" : "Час";

            UpdatePrivacyAndVpnButtons();
            UpdateDisplayedIpLabels();
            RefreshVpnScript();
        }

        private void RefreshSpeedHistoryGrid()
        {
            if (gridSpeedHistory == null) return;
            gridSpeedHistory.Rows.Clear();
            foreach (var row in speedHistory)
            {
                if (row == null || row.Length < 6) continue;
                gridSpeedHistory.Rows.Add(row[0], hideLocalIdentity ? "•••.•••.•••.•••" : row[1], row[2], row[3], row[4], row[5]);
            }
        }

        private async Task RunSpeedTestAsync()
        {
            if (speedTestRunning)
            {
                if (speedCts != null) speedCts.Cancel();
                return;
            }
            speedTestRunning = true;
            speedCts = new CancellationTokenSource();
            CancellationToken ct = speedCts.Token;
            btnSpeedStart.Text = isEn ? "Stop test" : "Зупинити";
            UpdatePrivacyAndVpnButtons();
            prgSpeedTest.Value = 4;
            speedGauge.DlSamples.Clear();
            speedGauge.UlSamples.Clear();
            speedGauge.ValueMbps = 0;
            speedGauge.Phase = "ping";
            speedGauge.Invalidate();
            lblSpeedPingVal.Text = "—";
            lblSpeedJitterVal.Text = "—";
            lblSpeedDlVal.Text = "—";
            lblSpeedUlVal.Text = "—";

            try
            {
                EnsureModernTls();
                if (string.IsNullOrEmpty(lastExternalIp) || lastExternalIp == "—") await CheckExternalIpAsync();

                lblSpeedPhase.Text = isEn ? "Measuring Ping..." : "Вимірювання Ping...";
                double bestPing = -1;
                double jitter = 0;
                List<long> rtts = new List<long>();
                await Task.Run(() =>
                {
                    string target = "1.1.1.1";
                    for (int i = 0; i < 6; i++)
                    {
                        if (ct.IsCancellationRequested) break;
                        try
                        {
                            using (Ping p = new Ping())
                            {
                                PingReply rep = hideLocalIdentity
                                    ? p.Send(target, 1500, new byte[8], new PingOptions(64, false))
                                    : p.Send(target, 1500);
                                if (rep != null && rep.Status == IPStatus.Success) rtts.Add(rep.RoundtripTime);
                            }
                        }
                        catch { }
                    }
                    if (rtts.Count > 0)
                    {
                        bestPing = rtts[0];
                        for (int i = 1; i < rtts.Count; i++) if (rtts[i] < bestPing) bestPing = rtts[i];
                        if (rtts.Count > 1)
                        {
                            double sum = 0;
                            for (int i = 1; i < rtts.Count; i++) sum += Math.Abs(rtts[i] - rtts[i - 1]);
                            jitter = sum / (rtts.Count - 1);
                        }
                    }
                });
                if (ct.IsCancellationRequested || this.IsDisposed) return;
                lblSpeedPingVal.Text = bestPing >= 0 ? (bestPing.ToString("0") + " ms") : "—";
                lblSpeedJitterVal.Text = bestPing >= 0 ? (jitter.ToString("0.0") + " ms") : "—";
                prgSpeedTest.Value = 22;

                // Download throughput test
                lblSpeedPhase.Text = isEn ? "Testing Download..." : "Тест завантаження...";
                speedGauge.Phase = "download";
                double dlMbps = 0;
                await Task.Run(() =>
                {
                    int[] sizes = new int[] { 2 * 1024 * 1024, 6 * 1024 * 1024 };
                    long totalBytes = 0;
                    Stopwatch swAll = Stopwatch.StartNew();
                    byte[] buf = new byte[65536];
                    for (int si = 0; si < sizes.Length; si++)
                    {
                        if (ct.IsCancellationRequested) break;
                        HttpWebRequest req = (HttpWebRequest)WebRequest.Create("https://speed.cloudflare.com/__down?bytes=" + sizes[si]);
                        req.Timeout = 12000;
                        req.ReadWriteTimeout = 12000;
                        req.UserAgent = "NetworkMaster/" + AppVersion;
                        using (ct.Register(() => { try { req.Abort(); } catch { } }))
                        using (HttpWebResponse resp = (HttpWebResponse)req.GetResponse())
                        using (Stream st = resp.GetResponseStream())
                        {
                            int n;
                            Stopwatch swChunk = Stopwatch.StartNew();
                            long cBytes = 0;
                            while ((n = st.Read(buf, 0, buf.Length)) > 0)
                            {
                                if (ct.IsCancellationRequested) break;
                                totalBytes += n;
                                cBytes += n;
                                if (cBytes >= 262144 && swChunk.ElapsedMilliseconds >= 120)
                                {
                                    double inst = (cBytes * 8.0) / Math.Max(0.05, swChunk.Elapsed.TotalSeconds) / 1000000.0;
                                    try { BeginInvoke(new Action(() => { if (!IsDisposed) { speedGauge.ValueMbps = inst; if (speedGauge.DlSamples.Count > 36) speedGauge.DlSamples.RemoveAt(0); speedGauge.DlSamples.Add(inst); speedGauge.Invalidate(); } })); } catch { }
                                    swChunk.Restart();
                                    cBytes = 0;
                                }
                            }
                        }
                    }
                    swAll.Stop();
                    if (totalBytes > 0) dlMbps = (totalBytes * 8.0) / Math.Max(0.05, swAll.Elapsed.TotalSeconds) / 1000000.0;
                });
                if (ct.IsCancellationRequested || this.IsDisposed) return;
                lblSpeedDlVal.Text = dlMbps.ToString("0.0");
                speedGauge.ValueMbps = dlMbps;
                prgSpeedTest.Value = 62;

                // Upload throughput test
                lblSpeedPhase.Text = isEn ? "Testing Upload..." : "Тест відвантаження...";
                speedGauge.Phase = "upload";
                double ulMbps = 0;
                await Task.Run(() =>
                {
                    int[] sizes = new int[] { 512 * 1024, 2 * 1024 * 1024 };
                    long totalBytes = 0;
                    Stopwatch swAll = Stopwatch.StartNew();
                    for (int si = 0; si < sizes.Length; si++)
                    {
                        if (ct.IsCancellationRequested) break;
                        byte[] payload = new byte[sizes[si]];
                        for (int k = 0; k < payload.Length; k += 16) payload[k] = (byte)((k * 31 + si * 17) & 0xFF);
                        Stopwatch swOne = Stopwatch.StartNew();
                        HttpWebRequest req = (HttpWebRequest)WebRequest.Create("https://speed.cloudflare.com/__up");
                        req.Method = "POST";
                        req.ContentType = "application/octet-stream";
                        req.ContentLength = payload.Length;
                        req.Timeout = 15000;
                        req.ReadWriteTimeout = 15000;
                        req.UserAgent = "NetworkMaster/" + AppVersion;
                        using (ct.Register(() => { try { req.Abort(); } catch { } }))
                        {
                            using (Stream st = req.GetRequestStream()) { st.Write(payload, 0, payload.Length); }
                            using (HttpWebResponse resp = (HttpWebResponse)req.GetResponse()) { resp.Close(); }
                        }
                        swOne.Stop();
                        totalBytes += payload.Length;
                        double inst = (payload.Length * 8.0) / Math.Max(0.05, swOne.Elapsed.TotalSeconds) / 1000000.0;
                        try { BeginInvoke(new Action(() => { if (!IsDisposed) { speedGauge.ValueMbps = inst; speedGauge.UlSamples.Add(inst); speedGauge.Invalidate(); } })); } catch { }
                    }
                    swAll.Stop();
                    if (totalBytes > 0) ulMbps = (totalBytes * 8.0) / Math.Max(0.05, swAll.Elapsed.TotalSeconds) / 1000000.0;
                });
                if (ct.IsCancellationRequested || this.IsDisposed) return;

                lblSpeedUlVal.Text = ulMbps.ToString("0.0");
                speedGauge.ValueMbps = dlMbps;
                speedGauge.Phase = "done";
                speedGauge.Invalidate();
                prgSpeedTest.Value = 100;
                lblSpeedPhase.Text = isEn ? "Test complete" : "Тест завершено";

                speedHistory.Insert(0, new string[] {
                    DateTime.Now.ToString("HH:mm:ss"),
                    string.IsNullOrEmpty(lastExternalIp) ? "—" : lastExternalIp,
                    bestPing >= 0 ? bestPing.ToString("0") : "—",
                    bestPing >= 0 ? jitter.ToString("0.0") : "—",
                    dlMbps.ToString("0.0"),
                    ulMbps.ToString("0.0")
                });
                if (speedHistory.Count > 15) speedHistory.RemoveRange(15, speedHistory.Count - 15);
                RefreshSpeedHistoryGrid();
                SaveSettings();
            }
            catch (Exception ex)
            {
                if (!ct.IsCancellationRequested && !this.IsDisposed)
                {
                    lblSpeedPhase.Text = (isEn ? "Error: " : "Помилка: ") + ex.Message;
                    speedGauge.Phase = "error";
                    speedGauge.Invalidate();
                }
            }
            finally
            {
                speedTestRunning = false;
                if (speedCts != null) { speedCts.Dispose(); speedCts = null; }
                if (!this.IsDisposed)
                {
                    btnSpeedStart.Text = isEn ? "Start speed test" : "Почати тест";
                    UpdatePrivacyAndVpnButtons();
                }
            }
        }

        protected override void Dispose(bool disposing)
        {
            if (disposing)
            {
                RollbackHotspotOnExit();
                StopTorAndRestoreProxy();
                RollbackCreatedVpnProfiles();
                if (speedCts != null) { try { speedCts.Cancel(); speedCts.Dispose(); } catch { } speedCts = null; }
                if (appLogoImage != null) { appLogoImage.Dispose(); appLogoImage = null; }
                if (appIconSmall != null && appIconSmall != appIconBig) { appIconSmall.Dispose(); appIconSmall = null; }
                if (appIconBig != null) { appIconBig.Dispose(); appIconBig = null; }
            }
            base.Dispose(disposing);
        }
    }

    public class SpeedGaugePanel : Panel
    {
        public bool DarkMode = true;
        public double ValueMbps = 0;
        public string Phase = "idle";
        public List<double> DlSamples = new List<double>();
        public List<double> UlSamples = new List<double>();
        private static readonly int[] Ticks = new int[] { 0, 5, 10, 25, 50, 100, 250, 500, 1000 };

        public SpeedGaugePanel()
        {
            DoubleBuffered = true;
            ResizeRedraw = true;
        }

        private double MapRatio(double mbps)
        {
            double v = Math.Max(0, Math.Min(1000, mbps));
            for (int i = 0; i < Ticks.Length - 1; i++)
            {
                if (v <= Ticks[i + 1])
                {
                    double local = (v - Ticks[i]) / (double)(Ticks[i + 1] - Ticks[i]);
                    return (i + local) / (Ticks.Length - 1);
                }
            }
            return 1.0;
        }

        protected override void OnPaint(PaintEventArgs e)
        {
            Graphics g = e.Graphics;
            g.SmoothingMode = SmoothingMode.AntiAlias;
            Color bg = DarkMode ? Color.FromArgb(35, 58, 78) : Color.White;
            Color track = DarkMode ? Color.FromArgb(16, 24, 34) : Color.FromArgb(220, 229, 238);
            Color fg = DarkMode ? Color.White : Color.FromArgb(23, 26, 33);
            Color muted = DarkMode ? Color.FromArgb(143, 152, 160) : Color.FromArgb(91, 110, 127);
            Color dlCol = DarkMode ? Color.FromArgb(102, 192, 244) : Color.FromArgb(26, 117, 184);
            Color ulCol = DarkMode ? Color.FromArgb(164, 208, 7) : Color.FromArgb(76, 107, 34);
            Color activeCol = Phase == "upload" ? ulCol : (Phase == "ping" ? Color.FromArgb(245, 158, 11) : dlCol);

            g.Clear(bg);

            // Left: Semicircular speedometer gauge
            int cx = 135;
            int cy = 122;
            int rad = 84;
            Rectangle arcRect = new Rectangle(cx - rad, cy - rad, rad * 2, rad * 2);
            using (Pen tp = new Pen(track, 12f) { StartCap = LineCap.Round, EndCap = LineCap.Round })
            {
                g.DrawArc(tp, arcRect, 150f, 240f);
            }
            double ratio = MapRatio(ValueMbps);
            float sweep = (float)(ratio * 240.0);
            if (sweep > 1f)
            {
                using (Pen ap = new Pen(activeCol, 12f) { StartCap = LineCap.Round, EndCap = LineCap.Round })
                {
                    g.DrawArc(ap, arcRect, 150f, sweep);
                }
            }
            double needleDeg = 150.0 + ratio * 240.0;
            double nRad = needleDeg * Math.PI / 180.0;
            int nx = cx + (int)Math.Round((rad - 18) * Math.Cos(nRad));
            int ny = cy + (int)Math.Round((rad - 18) * Math.Sin(nRad));
            using (Pen np = new Pen(activeCol, 3f) { EndCap = LineCap.Round }) g.DrawLine(np, cx, cy, nx, ny);
            using (SolidBrush hub = new SolidBrush(fg)) g.FillEllipse(hub, cx - 6, cy - 6, 12, 12);

            using (Font valFont = new Font("Consolas", 18f, FontStyle.Bold))
            using (Font unitFont = new Font("Segoe UI", 8.5f))
            using (SolidBrush fb = new SolidBrush(fg))
            using (SolidBrush mb = new SolidBrush(muted))
            using (StringFormat sf = new StringFormat { Alignment = StringAlignment.Center })
            {
                g.DrawString(ValueMbps.ToString(ValueMbps >= 100 ? "0" : "0.0"), valFont, fb, cx, cy + 20, sf);
                g.DrawString("Mbps", unitFont, mb, cx, cy + 48, sf);
            }

            // Right: Live Download / Upload chart
            int chX = 280;
            int chY = 26;
            int chW = Math.Max(180, Width - chX - 16);
            int chH = Math.Max(90, Height - 52);
            Rectangle chBox = new Rectangle(chX, chY, chW, chH);
            using (SolidBrush cbg = new SolidBrush(track)) g.FillRectangle(cbg, chBox);
            double peak = 10.0;
            foreach (double v in DlSamples) if (v > peak) peak = v;
            foreach (double v in UlSamples) if (v > peak) peak = v;
            double maxVal = Math.Max(10.0, Math.Ceiling(peak * 1.15));

            using (Pen gp = new Pen(DarkMode ? Color.FromArgb(40, 56, 72) : Color.FromArgb(204, 214, 224), 1f))
            {
                for (int i = 1; i <= 3; i++)
                {
                    int gy = chY + chH - (i * chH) / 4;
                    g.DrawLine(gp, chX, gy, chX + chW, gy);
                }
            }
            DrawSeries(g, DlSamples, chX, chY, chW, chH, maxVal, dlCol);
            DrawSeries(g, UlSamples, chX, chY, chW, chH, maxVal, ulCol);

            using (Font cf = new Font("Segoe UI", 7.8f))
            using (SolidBrush mb = new SolidBrush(muted))
            using (SolidBrush db = new SolidBrush(dlCol))
            using (SolidBrush ub = new SolidBrush(ulCol))
            {
                g.DrawString("Download / Upload  (max " + maxVal.ToString("0") + " Mbps)", cf, mb, chX, chY - 18);
                g.DrawString("● Download", cf, db, chX, chY + chH + 6);
                g.DrawString("● Upload", cf, ub, chX + 86, chY + chH + 6);
            }
        }

        private void DrawSeries(Graphics g, List<double> vals, int x, int y, int w, int h, double maxVal, Color col)
        {
            if (vals == null || vals.Count < 2) return;
            PointF[] pts = new PointF[vals.Count];
            for (int i = 0; i < vals.Count; i++)
            {
                float px = x + (i / (float)(vals.Count - 1)) * w;
                float py = y + h - 4 - (float)(Math.Min(maxVal, vals[i]) / maxVal) * (h - 10);
                pts[i] = new PointF(px, py);
            }
            using (Pen p = new Pen(col, 2.2f)) g.DrawLines(p, pts);
        }
    }

    static class Program
    {
        [DllImport("shell32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        private static extern int SetCurrentProcessExplicitAppUserModelID(string appID);

        [STAThread]
        static void Main(string[] args)
        {
            Application.SetUnhandledExceptionMode(UnhandledExceptionMode.CatchException);
            Application.ThreadException += (s, e) =>
            {
                try { MessageBox.Show("Помилка запуску Advanced Network Master:\n" + e.Exception.Message, "Advanced Network Master", MessageBoxButtons.OK, MessageBoxIcon.Error); } catch { }
            };
            AppDomain.CurrentDomain.UnhandledException += (s, e) =>
            {
                Exception ex = e.ExceptionObject as Exception;
                if (ex != null)
                {
                    try { MessageBox.Show("Критична помилка Advanced Network Master:\n" + ex.Message, "Advanced Network Master", MessageBoxButtons.OK, MessageBoxIcon.Error); } catch { }
                }
            };
            try { SetCurrentProcessExplicitAppUserModelID("ArtemLeonidovych.AdvancedNetworkMaster"); } catch { }
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            try
            {
                Application.Run(new MainForm(args));
            }
            catch (Exception ex)
            {
                MessageBox.Show("Не вдалося запустити Advanced Network Master:\n" + ex.Message, "Advanced Network Master", MessageBoxButtons.OK, MessageBoxIcon.Error);
            }
        }
    }
}
