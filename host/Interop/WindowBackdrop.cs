using System.Runtime.InteropServices;
using System.Windows;
using System.Windows.Interop;
using System.Windows.Media;

namespace MyStudio.Interop;

/// <summary>
/// Applies native Windows 10 Acrylic/Blur and Windows 11 Mica/Acrylic glass backdrops
/// along with dark/light immersive titlebar hints and borderless window drag support.
/// </summary>
public static class WindowBackdrop
{
    private const int DWMWA_USE_IMMERSIVE_DARK_MODE = 20;
    private const int DWMWA_WINDOW_CORNER_PREFERENCE = 33;
    private const int DWMWA_SYSTEMBACKDROP_TYPE = 38;

    private const int DWMWCP_ROUND = 2;
    private const int DWMSBT_NONE = 1;
    private const int DWMSBT_MAINWINDOW = 2;      // Mica
    private const int DWMSBT_TRANSIENTWINDOW = 3; // Acrylic

    private const int WCA_ACCENT_POLICY = 19;
    private const int ACCENT_DISABLED = 0;
    private const int ACCENT_ENABLE_BLURBEHIND = 3;
    private const int ACCENT_ENABLE_ACRYLICBLURBEHIND = 4;

    private const int WM_NCLBUTTONDOWN = 0x00A1;
    private const int HTCAPTION = 2;

    [StructLayout(LayoutKind.Sequential)]
    private struct MARGINS
    {
        public int cxLeftWidth;
        public int cxRightWidth;
        public int cyTopHeight;
        public int cyBottomHeight;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct AccentPolicy
    {
        public int AccentState;
        public int AccentFlags;
        public uint GradientColor;
        public int AnimationId;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct WindowCompositionAttributeData
    {
        public int Attribute;
        public IntPtr Data;
        public int SizeOfData;
    }

    [DllImport("dwmapi.dll")]
    private static extern int DwmExtendFrameIntoClientArea(IntPtr hWnd, ref MARGINS pMarInset);

    [DllImport("dwmapi.dll")]
    private static extern int DwmSetWindowAttribute(IntPtr hwnd, int attr, ref int attrValue, int attrSize);

    [DllImport("user32.dll")]
    private static extern int SetWindowCompositionAttribute(IntPtr hwnd, ref WindowCompositionAttributeData data);

    [DllImport("user32.dll")]
    private static extern bool ReleaseCapture();

    [DllImport("user32.dll")]
    private static extern IntPtr SendMessage(IntPtr hWnd, int Msg, IntPtr wParam, IntPtr lParam);

    public static bool IsWindows11OrLater()
    {
        var version = Environment.OSVersion.Version;
        return version.Major >= 10 && version.Build >= 22000;
    }

    public static bool SupportsWin11SystemBackdrop()
    {
        var version = Environment.OSVersion.Version;
        return version.Major >= 10 && version.Build >= 22621;
    }

    public static void InitializeGlassFrame(Window window)
    {
        var hwnd = new WindowInteropHelper(window).Handle;
        if (hwnd == IntPtr.Zero) return;

        var source = HwndSource.FromHwnd(hwnd);
        if (source?.CompositionTarget != null)
        {
            source.CompositionTarget.BackgroundColor = Colors.Transparent;
        }

        var margins = new MARGINS
        {
            cxLeftWidth = -1,
            cxRightWidth = -1,
            cyTopHeight = -1,
            cyBottomHeight = -1
        };
        _ = DwmExtendFrameIntoClientArea(hwnd, ref margins);

        if (IsWindows11OrLater())
        {
            int cornerPref = DWMWCP_ROUND;
            _ = DwmSetWindowAttribute(hwnd, DWMWA_WINDOW_CORNER_PREFERENCE, ref cornerPref, sizeof(int));
        }
    }

    public static void ApplyBackdrop(Window window, string theme, string backdropMode)
    {
        var hwnd = new WindowInteropHelper(window).Handle;
        if (hwnd == IntPtr.Zero) return;

        bool isDark = string.Equals(theme, "dark", StringComparison.OrdinalIgnoreCase);
        int darkFlag = isDark ? 1 : 0;
        _ = DwmSetWindowAttribute(hwnd, DWMWA_USE_IMMERSIVE_DARK_MODE, ref darkFlag, sizeof(int));

        bool wantsGlass = !string.Equals(backdropMode, "calm", StringComparison.OrdinalIgnoreCase);

        if (SupportsWin11SystemBackdrop())
        {
            // Clear Win10 accent policy so Win11 DWM backdrop renders cleanly
            SetWin10Accent(hwnd, ACCENT_DISABLED, 0);

            int backdropType = !wantsGlass
                ? DWMSBT_NONE
                : string.Equals(backdropMode, "mica", StringComparison.OrdinalIgnoreCase)
                    ? DWMSBT_MAINWINDOW
                    : DWMSBT_TRANSIENTWINDOW;

            _ = DwmSetWindowAttribute(hwnd, DWMWA_SYSTEMBACKDROP_TYPE, ref backdropType, sizeof(int));
            return;
        }

        // Windows 10 (1803+) Acrylic / BlurBehind
        if (!wantsGlass)
        {
            SetWin10Accent(hwnd, ACCENT_DISABLED, 0);
            return;
        }

        // GradientColor format is AABBGGRR.
        // Ultra-light OS tint lets CSS glassOpacity control exact transparency and desktop blur shine through.
        uint tint = theme.ToLowerInvariant() switch
        {
            "dark" => 0x16191614,  // subtle translucent slate
            "sepia" => 0x16D8E8F2, // subtle warm parchment (ABGR)
            _ => 0x14F2F6FA        // subtle alabaster (ABGR)
        };

        int accentState = string.Equals(backdropMode, "mica", StringComparison.OrdinalIgnoreCase)
            ? ACCENT_ENABLE_BLURBEHIND
            : ACCENT_ENABLE_ACRYLICBLURBEHIND;

        SetWin10Accent(hwnd, accentState, tint);
    }

    private static void SetWin10Accent(IntPtr hwnd, int accentState, uint gradientColor)
    {
        var accent = new AccentPolicy
        {
            AccentState = accentState,
            AccentFlags = accentState == ACCENT_DISABLED ? 0 : 2,
            GradientColor = gradientColor,
            AnimationId = 0
        };

        int size = Marshal.SizeOf(accent);
        IntPtr ptr = Marshal.AllocHGlobal(size);
        try
        {
            Marshal.StructureToPtr(accent, ptr, false);
            var data = new WindowCompositionAttributeData
            {
                Attribute = WCA_ACCENT_POLICY,
                Data = ptr,
                SizeOfData = size
            };
            _ = SetWindowCompositionAttribute(hwnd, ref data);
        }
        finally
        {
            Marshal.FreeHGlobal(ptr);
        }
    }

    public static void DragMoveWindow(Window window)
    {
        var hwnd = new WindowInteropHelper(window).Handle;
        if (hwnd == IntPtr.Zero) return;
        ReleaseCapture();
        _ = SendMessage(hwnd, WM_NCLBUTTONDOWN, new IntPtr(HTCAPTION), IntPtr.Zero);
    }
}
