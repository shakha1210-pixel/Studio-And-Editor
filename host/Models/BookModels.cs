using System.Text.Json.Serialization;

namespace MyStudio.Models;

public sealed class CustomFontInfo
{
    [JsonPropertyName("id")]
    public string Id { get; set; } = string.Empty;

    [JsonPropertyName("name")]
    public string Name { get; set; } = string.Empty;

    [JsonPropertyName("fileName")]
    public string FileName { get; set; } = string.Empty;

    [JsonPropertyName("url")]
    public string Url { get; set; } = string.Empty;
}

public sealed class WallpaperItem
{
    [JsonPropertyName("id")]
    public string Id { get; set; } = string.Empty;

    [JsonPropertyName("title")]
    public string Title { get; set; } = string.Empty;

    [JsonPropertyName("source")]
    public string Source { get; set; } = "bing"; // bing | custom | preset

    [JsonPropertyName("url")]
    public string Url { get; set; } = string.Empty;

    [JsonPropertyName("copyright")]
    public string? Copyright { get; set; }

    [JsonPropertyName("date")]
    public string? Date { get; set; }
}

public sealed class AppSettings
{
    [JsonPropertyName("libraryPath")]
    public string LibraryPath { get; set; } = string.Empty;

    [JsonPropertyName("theme")]
    public string Theme { get; set; } = "light"; // light | sepia | dark

    [JsonPropertyName("backdropMode")]
    public string BackdropMode { get; set; } = "acrylic"; // acrylic | mica | calm

    [JsonPropertyName("glassOpacity")]
    public double GlassOpacity { get; set; } = 0.42; // 0.12 .. 0.92

    [JsonPropertyName("backgroundSource")]
    public string BackgroundSource { get; set; } = "bing"; // desktop | bing | custom | preset

    [JsonPropertyName("activeWallpaperId")]
    public string? ActiveWallpaperId { get; set; }

    [JsonPropertyName("activeWallpaperUrl")]
    public string? ActiveWallpaperUrl { get; set; }

    [JsonPropertyName("wallpaperBlur")]
    public int WallpaperBlur { get; set; } = 10; // 0 .. 32 px

    [JsonPropertyName("wallpaperDim")]
    public double WallpaperDim { get; set; } = 0.25; // 0 .. 0.75

    [JsonPropertyName("wallpaperFit")]
    public string WallpaperFit { get; set; } = "cover"; // cover | contain

    [JsonPropertyName("bingAutoDaily")]
    public bool BingAutoDaily { get; set; } = true;

    [JsonPropertyName("fontFamily")]
    public string FontFamily { get; set; } = "serif"; // serif | sans | mono | custom:<name>

    [JsonPropertyName("customFontFamily")]
    public string? CustomFontFamily { get; set; }

    [JsonPropertyName("fontSize")]
    public int FontSize { get; set; } = 18;

    [JsonPropertyName("lineHeight")]
    public double LineHeight { get; set; } = 1.78;

    [JsonPropertyName("columnWidth")]
    public string ColumnWidth { get; set; } = "medium"; // narrow | medium | wide

    [JsonPropertyName("dailyWordGoal")]
    public int DailyWordGoal { get; set; } = 1000;

    [JsonPropertyName("typewriterMode")]
    public bool TypewriterMode { get; set; } = false;

    [JsonPropertyName("lastBookId")]
    public string? LastBookId { get; set; }
}

public sealed class BookmarkItem
{
    [JsonPropertyName("id")]
    public string Id { get; set; } = Guid.NewGuid().ToString("N")[..8];

    [JsonPropertyName("chapterFile")]
    public string ChapterFile { get; set; } = string.Empty;

    [JsonPropertyName("chapterTitle")]
    public string ChapterTitle { get; set; } = string.Empty;

    [JsonPropertyName("headingId")]
    public string? HeadingId { get; set; }

    [JsonPropertyName("note")]
    public string Note { get; set; } = string.Empty;

    [JsonPropertyName("scrollRatio")]
    public double ScrollRatio { get; set; }

    [JsonPropertyName("createdAt")]
    public string CreatedAt { get; set; } = DateTimeOffset.UtcNow.ToString("O");
}

public sealed class EditorNote
{
    [JsonPropertyName("id")]
    public string Id { get; set; } = Guid.NewGuid().ToString("N");

    [JsonPropertyName("chapterFile")]
    public string ChapterFile { get; set; } = string.Empty;

    [JsonPropertyName("quote")]
    public string Quote { get; set; } = string.Empty;

    [JsonPropertyName("text")]
    public string Text { get; set; } = string.Empty;

    [JsonPropertyName("createdAt")]
    public string CreatedAt { get; set; } = DateTimeOffset.UtcNow.ToString("O");
}

public sealed class SyncSourceInfo
{
    [JsonPropertyName("type")]
    public string Type { get; set; } = "local"; // local | github | url

    [JsonPropertyName("remoteUrl")]
    public string? RemoteUrl { get; set; }

    [JsonPropertyName("lastSyncedAt")]
    public string? LastSyncedAt { get; set; }
}

public sealed class BookMetadata
{
    [JsonPropertyName("id")]
    public string Id { get; set; } = string.Empty;

    [JsonPropertyName("title")]
    public string Title { get; set; } = string.Empty;

    [JsonPropertyName("subtitle")]
    public string Subtitle { get; set; } = string.Empty;

    [JsonPropertyName("author")]
    public string Author { get; set; } = string.Empty;

    [JsonPropertyName("description")]
    public string Description { get; set; } = string.Empty;

    [JsonPropertyName("coverTheme")]
    public string CoverTheme { get; set; } = "sage";

    [JsonPropertyName("status")]
    public string Status { get; set; } = "draft"; // draft | reading | published

    [JsonPropertyName("storageFormat")]
    public string StorageFormat { get; set; } = "folder"; // mybook | folder | single-md

    [JsonPropertyName("chapterOrder")]
    public List<string> ChapterOrder { get; set; } = [];

    [JsonPropertyName("lastReadChapter")]
    public string? LastReadChapter { get; set; }

    [JsonPropertyName("lastScrollRatio")]
    public double LastScrollRatio { get; set; }

    [JsonPropertyName("bookmarks")]
    public List<BookmarkItem> Bookmarks { get; set; } = [];

    [JsonPropertyName("editorNotes")]
    public List<EditorNote> EditorNotes { get; set; } = [];

    [JsonPropertyName("authorNote")]
    public string AuthorNote { get; set; } = string.Empty;

    [JsonPropertyName("chapterNotes")]
    public Dictionary<string, string> ChapterNotes { get; set; } = new();

    [JsonPropertyName("wordGoal")]
    public int WordGoal { get; set; }

    [JsonPropertyName("syncSource")]
    public SyncSourceInfo? SyncSource { get; set; }

    [JsonPropertyName("createdAt")]
    public string CreatedAt { get; set; } = DateTimeOffset.UtcNow.ToString("O");

    [JsonPropertyName("updatedAt")]
    public string UpdatedAt { get; set; } = DateTimeOffset.UtcNow.ToString("O");
}

public sealed class ChapterSummary
{
    [JsonPropertyName("fileName")]
    public string FileName { get; set; } = string.Empty;

    [JsonPropertyName("title")]
    public string Title { get; set; } = string.Empty;

    [JsonPropertyName("wordCount")]
    public int WordCount { get; set; }

    [JsonPropertyName("updatedAt")]
    public string UpdatedAt { get; set; } = string.Empty;
}

public sealed class BookSummary
{
    [JsonPropertyName("meta")]
    public BookMetadata Meta { get; set; } = new();

    [JsonPropertyName("chapters")]
    public List<ChapterSummary> Chapters { get; set; } = [];

    [JsonPropertyName("totalWords")]
    public int TotalWords { get; set; }
}

public sealed class ChapterSearchMatch
{
    [JsonPropertyName("chapterFile")]
    public string ChapterFile { get; set; } = string.Empty;

    [JsonPropertyName("chapterTitle")]
    public string ChapterTitle { get; set; } = string.Empty;

    [JsonPropertyName("lineNumber")]
    public int LineNumber { get; set; }

    [JsonPropertyName("snippet")]
    public string Snippet { get; set; } = string.Empty;
}

public sealed class ChapterSnapshotInfo
{
    [JsonPropertyName("id")]
    public string Id { get; set; } = string.Empty;

    [JsonPropertyName("createdAt")]
    public string CreatedAt { get; set; } = string.Empty;

    [JsonPropertyName("wordCount")]
    public int WordCount { get; set; }

    [JsonPropertyName("preview")]
    public string Preview { get; set; } = string.Empty;
}

public sealed class CodeFileInfo
{
    [JsonPropertyName("name")]
    public string Name { get; set; } = string.Empty;

    [JsonPropertyName("size")]
    public long Size { get; set; }

    [JsonPropertyName("updatedAt")]
    public string UpdatedAt { get; set; } = string.Empty;
}

public sealed class LibraryStatePayload
{
    [JsonPropertyName("settings")]
    public AppSettings Settings { get; set; } = new();

    [JsonPropertyName("books")]
    public List<BookSummary> Books { get; set; } = [];

    [JsonPropertyName("osPlatform")]
    public string OsPlatform { get; set; } = "windows";

    [JsonPropertyName("systemFonts")]
    public List<string> SystemFonts { get; set; } = [];

    [JsonPropertyName("customFonts")]
    public List<CustomFontInfo> CustomFonts { get; set; } = [];

    [JsonPropertyName("wallpapers")]
    public List<WallpaperItem> Wallpapers { get; set; } = [];
}
