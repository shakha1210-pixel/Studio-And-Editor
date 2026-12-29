using System.ComponentModel;
using System.Diagnostics;
using System.IO;
using System.Text.Json;
using System.Windows;
using System.Windows.Media;
using System.Windows.Media.Animation;
using System.Windows.Threading;
using Microsoft.Web.WebView2.Core;
using MyStudio.Interop;
using MyStudio.Services;

namespace MyStudio;

public partial class MainWindow : Window
{
    private const string VirtualHostName = "mystudio.local";

    private static readonly JsonSerializerOptions JsonOptions = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase
    };

    private readonly AssetService _assets;
    private readonly LibraryService _library;
    private readonly CodeService _code;
    private BridgeService? _bridge;
    private bool _revealed;
    private bool _forceClose;
    private bool _closeAsked;

    public MainWindow()
    {
        InitializeComponent();
        _assets = new AssetService();
        _code = new CodeService();
        _library = new LibraryService(_assets);
        ApplySplashTheme(_library.GetSettings().Theme);

        SourceInitialized += OnSourceInitialized;
        Loaded += OnLoaded;
        StateChanged += OnStateChanged;
    }

    protected override void OnClosing(CancelEventArgs e)
    {
        // Let the page save unsaved chapter text before the window goes away.
        if (_forceClose || WebView.CoreWebView2 == null)
        {
            base.OnClosing(e);
            return;
        }

        e.Cancel = true;
        RequestCloseWithFlush();
    }

    /// <summary>Ask the page to flush pending edits. The page calls window:close(force) when done.</summary>
    public void RequestCloseWithFlush()
    {
        if (_closeAsked || WebView.CoreWebView2 == null) return;
        _closeAsked = true;

        string evt = JsonSerializer.Serialize(new
        {
            type = "event",
            name = "window:closeRequested",
            data = new { }
        }, JsonOptions);
        PostJson(evt);

        // If the page could not save, allow the user to try closing again.
        var reset = new DispatcherTimer { Interval = TimeSpan.FromMilliseconds(1500) };
        reset.Tick += (_, _) =>
        {
            reset.Stop();
            _closeAsked = false;
        };
        reset.Start();
    }

    public void ForceClose()
    {
        _forceClose = true;
        Close();
    }

    private void OnSourceInitialized(object? sender, EventArgs e)
    {
        WindowBackdrop.InitializeGlassFrame(this);
        var settings = _library.GetSettings();
        WindowBackdrop.ApplyBackdrop(this, settings.Theme, settings.BackdropMode);
    }

    private async void OnLoaded(object sender, RoutedEventArgs e)
    {
        StartSplashAnimation();

        // Safety net: never keep the splash screen up if navigation stalls.
        var safety = new DispatcherTimer { Interval = TimeSpan.FromSeconds(12) };
        safety.Tick += (_, _) =>
        {
            safety.Stop();
            RevealWebView();
        };
        safety.Start();

        try
        {
            string userDataDir = Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                "MyStudio",
                "WebView2");
            Directory.CreateDirectory(userDataDir);

            var env = await CoreWebView2Environment.CreateAsync(null, userDataDir);
            await WebView.EnsureCoreWebView2Async(env);

            var core = WebView.CoreWebView2;
            core.Settings.IsStatusBarEnabled = false;
            core.Settings.IsZoomControlEnabled = false;
            core.Settings.AreBrowserAcceleratorKeysEnabled = false;
            core.Settings.AreDefaultContextMenusEnabled = true;

            core.SetVirtualHostNameToFolderMapping(
                AssetService.AssetsVirtualHost,
                _assets.AssetsRootPath,
                CoreWebView2HostResourceAccessKind.Allow);

            _bridge = new BridgeService(this, _library, _assets, _code, PostJson);

            core.WebMessageReceived += async (_, args) =>
            {
                if (_bridge == null) return;
                string raw = args.WebMessageAsJson;
                await _bridge.HandleMessageAsync(raw);
            };

            core.NewWindowRequested += (_, args) =>
            {
                if (IsExternalHttpUri(args.Uri))
                {
                    args.Handled = true;
                    OpenExternalUrl(args.Uri);
                }
            };

            core.NavigationStarting += (_, args) =>
            {
                if (IsExternalHttpUri(args.Uri))
                {
                    args.Cancel = true;
                    OpenExternalUrl(args.Uri);
                }
            };

            core.NavigationCompleted += (_, _) => Dispatcher.BeginInvoke(RevealWebView);

            _ = SyncBingInBackgroundAsync();

            string? devUrl = Environment.GetEnvironmentVariable("MYSTUDIO_DEV_URL");
            if (!string.IsNullOrWhiteSpace(devUrl))
            {
                core.Navigate(devUrl);
                return;
            }

            string? distDir = ResolveDistDirectory();
            if (distDir == null)
            {
                core.NavigateToString("""
                    <html><body style="font-family:Segoe UI,sans-serif;padding:40px;color:#eee;background:#1a1c20">
                    <h2>My Studio UI topilmadi</h2>
                    <p>Avval <code>npm run build:ui</code> buyrug'ini ishga tushiring.</p>
                    </body></html>
                    """);
                RevealWebView();
                return;
            }

            core.SetVirtualHostNameToFolderMapping(
                VirtualHostName,
                distDir,
                CoreWebView2HostResourceAccessKind.Allow);
            core.Navigate($"https://{VirtualHostName}/index.html");
        }
        catch (Exception ex)
        {
            MessageBox.Show(
                $"WebView2 ishga tushmadi: {ex.Message}",
                "My Studio",
                MessageBoxButton.OK,
                MessageBoxImage.Error);
        }
    }

    private void StartSplashAnimation()
    {
        var glide = new DoubleAnimation
        {
            From = -82,
            To = 212,
            Duration = TimeSpan.FromMilliseconds(1350),
            RepeatBehavior = RepeatBehavior.Forever,
            EasingFunction = new SineEase { EasingMode = EasingMode.EaseInOut }
        };
        SplashBarShift.BeginAnimation(TranslateTransform.XProperty, glide);
    }

    private void ApplySplashTheme(string theme)
    {
        bool dark = string.Equals(theme, "dark", StringComparison.OrdinalIgnoreCase);
        bool sepia = string.Equals(theme, "sepia", StringComparison.OrdinalIgnoreCase);

        Color top = dark ? Color.FromRgb(0x23, 0x28, 0x30) : sepia ? Color.FromRgb(0xF3, 0xE9, 0xD5) : Color.FromRgb(0xF9, 0xF5, 0xEE);
        Color mid = dark ? Color.FromRgb(0x18, 0x1C, 0x22) : sepia ? Color.FromRgb(0xEC, 0xDF, 0xC6) : Color.FromRgb(0xF0, 0xE9, 0xDC);
        Color bottom = dark ? Color.FromRgb(0x11, 0x13, 0x18) : sepia ? Color.FromRgb(0xE4, 0xD4, 0xB6) : Color.FromRgb(0xE7, 0xDF, 0xCE);
        var background = new LinearGradientBrush { StartPoint = new Point(0, 0), EndPoint = new Point(1, 1) };
        background.GradientStops.Add(new GradientStop(top, 0));
        background.GradientStops.Add(new GradientStop(mid, 0.55));
        background.GradientStops.Add(new GradientStop(bottom, 1));
        Splash.Background = background;

        Color foreground = dark ? Color.FromRgb(0xE4, 0xDF, 0xD5) : sepia ? Color.FromRgb(0x39, 0x2C, 0x1E) : Color.FromRgb(0x25, 0x22, 0x1E);
        Color muted = dark ? Color.FromRgb(0xA7, 0xA0, 0x95) : sepia ? Color.FromRgb(0x6D, 0x5A, 0x45) : Color.FromRgb(0x68, 0x61, 0x57);
        Color accent = dark ? Color.FromRgb(0xC5, 0xA3, 0x74) : sepia ? Color.FromRgb(0x88, 0x5D, 0x35) : Color.FromRgb(0x4E, 0x6C, 0x5B);
        SplashEyebrow.Foreground = new SolidColorBrush(accent);
        SplashTitle.Foreground = new SolidColorBrush(foreground);
        SplashSub.Foreground = new SolidColorBrush(muted);
        SplashFoot.Foreground = new SolidColorBrush(muted);
        SplashTrack.Background = new SolidColorBrush(Color.FromArgb(dark ? (byte)0x26 : (byte)0x1C, foreground.R, foreground.G, foreground.B));

        Color barEdge = dark ? Color.FromRgb(0xC5, 0xA3, 0x74) : sepia ? Color.FromRgb(0x9A, 0x6A, 0x3E) : Color.FromRgb(0x4E, 0x6C, 0x5B);
        var bar = new LinearGradientBrush { StartPoint = new Point(0, 0), EndPoint = new Point(1, 0) };
        bar.GradientStops.Add(new GradientStop(Color.FromArgb(0, barEdge.R, barEdge.G, barEdge.B), 0));
        bar.GradientStops.Add(new GradientStop(Color.FromArgb(255, barEdge.R, barEdge.G, barEdge.B), 0.5));
        bar.GradientStops.Add(new GradientStop(Color.FromArgb(0, barEdge.R, barEdge.G, barEdge.B), 1));
        SplashBar.Background = bar;
    }

    private void RevealWebView()
    {
        if (_revealed) return;
        _revealed = true;

        var ease = new CubicEase { EasingMode = EasingMode.EaseOut };
        var fadeOut = new DoubleAnimation(1, 0, TimeSpan.FromMilliseconds(560)) { EasingFunction = ease };
        fadeOut.Completed += (_, _) =>
        {
            Splash.Visibility = Visibility.Collapsed;
            SplashBarShift.BeginAnimation(TranslateTransform.XProperty, null);
        };
        Splash.BeginAnimation(OpacityProperty, fadeOut);
    }

    private async Task SyncBingInBackgroundAsync()
    {
        try
        {
            if (_library.GetSettings().BackgroundSource != "bing") return;
            var items = await _assets.SyncBingWallpapersAsync(false);
            if (items.Count > 0)
            {
                string evt = JsonSerializer.Serialize(new
                {
                    type = "event",
                    name = "wallpapers:updated",
                    data = items
                }, JsonOptions);
                PostJson(evt);
            }
        }
        catch
        {
            // Offline or Bing unreachable; cached wallpapers continue working seamlessly
        }
    }

    private void PostJson(string json)
    {
        Dispatcher.BeginInvoke(() =>
        {
            if (WebView.CoreWebView2 != null)
            {
                WebView.CoreWebView2.PostWebMessageAsJson(json);
            }
        });
    }

    private void OnStateChanged(object? sender, EventArgs e)
    {
        RootGrid.Margin = WindowState == WindowState.Maximized
            ? new Thickness(7)
            : new Thickness(0);

        if (WebView.CoreWebView2 != null)
        {
            string evt = JsonSerializer.Serialize(new
            {
                type = "event",
                name = "window:state",
                data = new { isMaximized = WindowState == WindowState.Maximized }
            });
            WebView.CoreWebView2.PostWebMessageAsJson(evt);
        }
    }

    private static string? ResolveDistDirectory()
    {
        string bundled = Path.Combine(AppContext.BaseDirectory, "wwwroot");
        if (File.Exists(Path.Combine(bundled, "index.html")))
        {
            return bundled;
        }

        var probeRoots = new[]
        {
            Directory.GetCurrentDirectory(),
            AppContext.BaseDirectory
        };

        foreach (var start in probeRoots)
        {
            var dir = new DirectoryInfo(start);
            for (int depth = 0; depth < 7 && dir != null; depth++)
            {
                string candidate = Path.Combine(dir.FullName, "frontend", "dist");
                if (File.Exists(Path.Combine(candidate, "index.html")))
                {
                    return candidate;
                }
                dir = dir.Parent;
            }
        }

        return null;
    }

    private static bool IsExternalHttpUri(string uriText)
    {
        if (!Uri.TryCreate(uriText, UriKind.Absolute, out var uri)) return false;
        if (uri.Host.Equals(VirtualHostName, StringComparison.OrdinalIgnoreCase)) return false;
        if (uri.Host.Equals(AssetService.AssetsVirtualHost, StringComparison.OrdinalIgnoreCase)) return false;
        if (uri.Host.Equals("localhost", StringComparison.OrdinalIgnoreCase)) return false;
        if (uri.Host.Equals("127.0.0.1", StringComparison.OrdinalIgnoreCase)) return false;
        return uri.Scheme == Uri.UriSchemeHttp || uri.Scheme == Uri.UriSchemeHttps;
    }

    private static void OpenExternalUrl(string url)
    {
        try
        {
            Process.Start(new ProcessStartInfo
            {
                FileName = url,
                UseShellExecute = true
            });
        }
        catch
        {
        }
    }
}
