using System.IO;
using System.Net.Http;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using System.Windows.Media;
using MyStudio.Models;

namespace MyStudio.Services;

public sealed class AssetService
{
    public const string AssetsVirtualHost = "mystudio-assets.local";

    private static readonly JsonSerializerOptions JsonOptions = new()
    {
        WriteIndented = true,
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase
    };

    private static readonly HttpClient Http = new()
    {
        Timeout = TimeSpan.FromSeconds(12)
    };

    private readonly string _assetsRoot;
    private readonly string _fontsDir;
    private readonly string _wallpapersDir;
    private readonly string _bingManifestPath;
    private readonly string _customWallpapersPath;
    private readonly string _customFontsPath;

    static AssetService()
    {
        Http.DefaultRequestHeaders.UserAgent.ParseAdd("MyStudio/1.0 (Windows Desktop)");
    }

    public AssetService()
    {
        _assetsRoot = Path.Combine(
            Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
            "MyStudio",
            "assets");
        _fontsDir = Path.Combine(_assetsRoot, "fonts");
        _wallpapersDir = Path.Combine(_assetsRoot, "wallpapers");

        Directory.CreateDirectory(_fontsDir);
        Directory.CreateDirectory(_wallpapersDir);

        _bingManifestPath = Path.Combine(_wallpapersDir, "bing-manifest.json");
        _customWallpapersPath = Path.Combine(_wallpapersDir, "custom-manifest.json");
        _customFontsPath = Path.Combine(_fontsDir, "fonts-manifest.json");
    }

    public string AssetsRootPath => _assetsRoot;

    public List<string> GetSystemFontNames()
    {
        return Fonts.SystemFontFamilies
            .Select(f => f.Source)
            .Where(name => !string.IsNullOrWhiteSpace(name))
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .OrderBy(name => name, StringComparer.OrdinalIgnoreCase)
            .ToList();
    }

    public List<CustomFontInfo> GetCustomFonts()
    {
        var list = LoadJsonList<CustomFontInfo>(_customFontsPath);
        return list.Where(f => File.Exists(Path.Combine(_fontsDir, f.FileName))).ToList();
    }

    public CustomFontInfo ImportCustomFont(string sourcePath)
    {
        if (!File.Exists(sourcePath))
            throw new FileNotFoundException("Shrift fayli topilmadi.", sourcePath);

        string ext = Path.GetExtension(sourcePath).ToLowerInvariant();
        if (ext is not (".ttf" or ".otf" or ".woff" or ".woff2"))
            throw new NotSupportedException("Faqat TTF, OTF, WOFF yoki WOFF2 shriftlar qo'llab-quvvatlanadi.");

        string rawName = Path.GetFileNameWithoutExtension(sourcePath);
        string safeFile = $"{SanitizeFileSegment(rawName)}-{Guid.NewGuid().ToString("N")[..6]}{ext}";
        string destPath = Path.Combine(_fontsDir, safeFile);
        File.Copy(sourcePath, destPath, overwrite: true);

        string displayName = Regex.Replace(rawName, @"[-_]+", " ").Trim();
        if (string.IsNullOrWhiteSpace(displayName)) displayName = "Maxsus Shrift";

        var item = new CustomFontInfo
        {
            Id = Guid.NewGuid().ToString("N")[..8],
            Name = displayName,
            FileName = safeFile,
            Url = $"https://{AssetsVirtualHost}/fonts/{Uri.EscapeDataString(safeFile)}"
        };

        var list = GetCustomFonts();
        list.Add(item);
        SaveJsonList(_customFontsPath, list);
        return item;
    }

    public void DeleteCustomFont(string fontId)
    {
        var list = GetCustomFonts();
        var target = list.FirstOrDefault(f => f.Id == fontId);
        if (target != null)
        {
            string path = Path.Combine(_fontsDir, target.FileName);
            if (File.Exists(path)) File.Delete(path);
            list.RemoveAll(f => f.Id == fontId);
            SaveJsonList(_customFontsPath, list);
        }
    }

    public List<WallpaperItem> GetAllWallpapers()
    {
        var bing = LoadJsonList<WallpaperItem>(_bingManifestPath)
            .Where(w => File.Exists(Path.Combine(_wallpapersDir, GetFileNameFromUrl(w.Url))))
            .ToList();
        var custom = LoadJsonList<WallpaperItem>(_customWallpapersPath)
            .Where(w => File.Exists(Path.Combine(_wallpapersDir, GetFileNameFromUrl(w.Url))))
            .ToList();

        return [.. custom, .. bing];
    }

    public WallpaperItem ImportCustomWallpaper(string sourcePath)
    {
        if (!File.Exists(sourcePath))
            throw new FileNotFoundException("Rasm fayli topilmadi.", sourcePath);

        string ext = Path.GetExtension(sourcePath).ToLowerInvariant();
        if (ext is not (".jpg" or ".jpeg" or ".png" or ".webp"))
            throw new NotSupportedException("Faqat JPG, PNG yoki WebP rasmlar qo'llab-quvvatlanadi.");

        string rawName = Path.GetFileNameWithoutExtension(sourcePath);
        string safeFile = $"custom-{SanitizeFileSegment(rawName)}-{Guid.NewGuid().ToString("N")[..6]}{ext}";
        string destPath = Path.Combine(_wallpapersDir, safeFile);
        File.Copy(sourcePath, destPath, overwrite: true);

        var item = new WallpaperItem
        {
            Id = safeFile,
            Title = Regex.Replace(rawName, @"[-_]+", " ").Trim(),
            Source = "custom",
            Url = $"https://{AssetsVirtualHost}/wallpapers/{Uri.EscapeDataString(safeFile)}",
            Date = DateTime.Now.ToString("yyyy-MM-dd")
        };

        var list = LoadJsonList<WallpaperItem>(_customWallpapersPath);
        list.Insert(0, item);
        SaveJsonList(_customWallpapersPath, list);
        return item;
    }

    public void DeleteWallpaper(string wallpaperId)
    {
        var custom = LoadJsonList<WallpaperItem>(_customWallpapersPath);
        var found = custom.FirstOrDefault(w => w.Id == wallpaperId);
        if (found != null)
        {
            string filePath = Path.Combine(_wallpapersDir, GetFileNameFromUrl(found.Url));
            if (File.Exists(filePath)) File.Delete(filePath);
            custom.RemoveAll(w => w.Id == wallpaperId);
            SaveJsonList(_customWallpapersPath, custom);
        }
    }

    public async Task<List<WallpaperItem>> SyncBingWallpapersAsync(bool forceRefresh = false)
    {
        var cached = LoadJsonList<WallpaperItem>(_bingManifestPath)
            .Where(w => File.Exists(Path.Combine(_wallpapersDir, GetFileNameFromUrl(w.Url))))
            .ToList();

        string todayKey = DateTime.UtcNow.ToString("yyyyMMdd");
        if (!forceRefresh && cached.Any(w => w.Id == $"bing-{todayKey}"))
        {
            return GetAllWallpapers();
        }

        const string endpoint = "https://www.bing.com/HPImageArchive.aspx?format=js&idx=0&n=8&mkt=en-US";
        string json = await Http.GetStringAsync(endpoint);
        using var doc = JsonDocument.Parse(json);
        if (!doc.RootElement.TryGetProperty("images", out var imagesEl) || imagesEl.ValueKind != JsonValueKind.Array)
        {
            return GetAllWallpapers();
        }

        var updatedBing = new List<WallpaperItem>();
        foreach (var imgEl in imagesEl.EnumerateArray())
        {
            string startDate = imgEl.TryGetProperty("startdate", out var sd) ? sd.GetString() ?? "" : "";
            string relUrl = imgEl.TryGetProperty("url", out var u) ? u.GetString() ?? "" : "";
            string title = imgEl.TryGetProperty("title", out var t) ? t.GetString() ?? "Bing Kunlik Fon" : "Bing Kunlik Fon";
            string copyright = imgEl.TryGetProperty("copyright", out var c) ? c.GetString() ?? "" : "";

            if (string.IsNullOrWhiteSpace(relUrl) || string.IsNullOrWhiteSpace(startDate)) continue;

            string fileName = $"bing-{SanitizeFileSegment(startDate)}.jpg";
            string localPath = Path.Combine(_wallpapersDir, fileName);

            if (!File.Exists(localPath))
            {
                string fullUrl = relUrl.StartsWith("http", StringComparison.OrdinalIgnoreCase)
                    ? relUrl
                    : $"https://www.bing.com{relUrl}";
                try
                {
                    byte[] bytes = await Http.GetByteArrayAsync(fullUrl);
                    if (bytes.Length > 4096)
                    {
                        string tmp = localPath + ".tmp";
                        await File.WriteAllBytesAsync(tmp, bytes);
                        File.Move(tmp, localPath, overwrite: true);
                    }
                }
                catch
                {
                    continue;
                }
            }

            if (File.Exists(localPath))
            {
                updatedBing.Add(new WallpaperItem
                {
                    Id = $"bing-{startDate}",
                    Title = title,
                    Source = "bing",
                    Url = $"https://{AssetsVirtualHost}/wallpapers/{Uri.EscapeDataString(fileName)}",
                    Copyright = copyright,
                    Date = startDate
                });
            }
        }

        if (updatedBing.Count > 0)
        {
            SaveJsonList(_bingManifestPath, updatedBing);
            PruneOldBingFiles(updatedBing);
        }

        return GetAllWallpapers();
    }

    private void PruneOldBingFiles(List<WallpaperItem> activeItems)
    {
        var keep = activeItems.Select(w => GetFileNameFromUrl(w.Url)).ToHashSet(StringComparer.OrdinalIgnoreCase);
        foreach (var file in Directory.GetFiles(_wallpapersDir, "bing-*.jpg"))
        {
            string name = Path.GetFileName(file);
            if (!keep.Contains(name))
            {
                try { File.Delete(file); } catch { }
            }
        }
    }

    private static string GetFileNameFromUrl(string url)
    {
        if (Uri.TryCreate(url, UriKind.Absolute, out var uri))
        {
            return Uri.UnescapeDataString(Path.GetFileName(uri.LocalPath));
        }
        return Path.GetFileName(url);
    }

    private static string SanitizeFileSegment(string raw)
    {
        string cleaned = Regex.Replace(raw, @"[^a-zA-Z0-9_-]+", "-").Trim('-');
        return string.IsNullOrEmpty(cleaned) ? "asset" : cleaned.Length > 40 ? cleaned[..40] : cleaned;
    }

    private static List<T> LoadJsonList<T>(string path)
    {
        if (!File.Exists(path)) return [];
        try
        {
            return JsonSerializer.Deserialize<List<T>>(File.ReadAllText(path, Encoding.UTF8), JsonOptions) ?? [];
        }
        catch
        {
            return [];
        }
    }

    private static void SaveJsonList<T>(string path, List<T> items)
    {
        string tmp = path + ".tmp";
        File.WriteAllText(tmp, JsonSerializer.Serialize(items, JsonOptions), new UTF8Encoding(false));
        File.Move(tmp, path, overwrite: true);
    }
}
