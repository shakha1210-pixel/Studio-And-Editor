using System.Globalization;
using System.IO;
using System.IO.Compression;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using MyStudio.Models;

namespace MyStudio.Services;

public sealed partial class LibraryService
{
    private static readonly JsonSerializerOptions JsonOptions = new()
    {
        WriteIndented = true,
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase
    };

    private static readonly HashSet<string> ReservedWinNames = new(StringComparer.OrdinalIgnoreCase)
    {
        "CON", "PRN", "AUX", "NUL",
        "COM1", "COM2", "COM3", "COM4", "COM5", "COM6", "COM7", "COM8", "COM9",
        "LPT1", "LPT2", "LPT3", "LPT4", "LPT5", "LPT6", "LPT7", "LPT8", "LPT9"
    };

    private const string SingleFilePrefix = "__file__:";
    private const string ArchivePrefix = "__mybook__:";
    private const string MyBookExtension = ".mybook";

    private readonly string _appDataDir;
    private readonly string _settingsPath;
    private readonly string _seedMarkerPath;
    private readonly string _snapshotsRoot;
    private readonly AssetService _assets;
    private AppSettings _settings;

    public LibraryService(AssetService assets)
    {
        _assets = assets;
        _appDataDir = Path.Combine(
            Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
            "MyStudio");
        Directory.CreateDirectory(_appDataDir);

        _settingsPath = Path.Combine(_appDataDir, "settings.json");
        _seedMarkerPath = Path.Combine(_appDataDir, ".seeded");
        _snapshotsRoot = Path.Combine(_appDataDir, "snapshots");
        Directory.CreateDirectory(_snapshotsRoot);

        _settings = LoadSettings();
        EnsureLibraryDirectory();
        SeedStarterBooksIfFirstRun();
    }

    public AppSettings GetSettings() => _settings;

    public AppSettings UpdateSettings(AppSettings updated)
    {
        if (!string.IsNullOrWhiteSpace(updated.LibraryPath))
        {
            _settings.LibraryPath = Path.GetFullPath(updated.LibraryPath);
        }

        _settings.Theme = updated.Theme is "dark" or "sepia" ? updated.Theme : "light";
        _settings.BackdropMode = updated.BackdropMode is "mica" or "calm" ? updated.BackdropMode : "acrylic";
        _settings.GlassOpacity = Math.Clamp(updated.GlassOpacity, 0.12, 0.92);
        _settings.BackgroundSource = updated.BackgroundSource is "desktop" or "bing" or "custom" or "preset"
            ? updated.BackgroundSource
            : "bing";
        _settings.ActiveWallpaperId = updated.ActiveWallpaperId;
        _settings.ActiveWallpaperUrl = updated.ActiveWallpaperUrl;
        _settings.WallpaperBlur = Math.Clamp(updated.WallpaperBlur, 0, 32);
        _settings.WallpaperDim = Math.Clamp(updated.WallpaperDim, 0, 0.78);
        _settings.WallpaperFit = updated.WallpaperFit == "contain" ? "contain" : "cover";
        _settings.BingAutoDaily = updated.BingAutoDaily;
        _settings.FontFamily = string.IsNullOrWhiteSpace(updated.FontFamily) ? "serif" : updated.FontFamily.Trim();
        _settings.CustomFontFamily = string.IsNullOrWhiteSpace(updated.CustomFontFamily) ? null : updated.CustomFontFamily.Trim();
        _settings.FontSize = Math.Clamp(updated.FontSize, 13, 32);
        _settings.LineHeight = Math.Clamp(updated.LineHeight, 1.35, 2.35);
        _settings.ColumnWidth = updated.ColumnWidth is "narrow" or "wide" ? updated.ColumnWidth : "medium";
        _settings.DailyWordGoal = Math.Clamp(updated.DailyWordGoal, 50, 50000);
        _settings.TypewriterMode = updated.TypewriterMode;
        _settings.LastBookId = updated.LastBookId;

        EnsureLibraryDirectory();
        SaveSettings();
        return _settings;
    }

    public LibraryStatePayload GetLibraryState()
    {
        EnsureLibraryDirectory();
        return new LibraryStatePayload
        {
            Settings = _settings,
            Books = ScanBooks(),
            OsPlatform = Environment.OSVersion.Version.Build >= 22000 ? "windows11" : "windows10",
            SystemFonts = _assets.GetSystemFontNames(),
            CustomFonts = _assets.GetCustomFonts(),
            Wallpapers = _assets.GetAllWallpapers()
        };
    }

    public BookSummary CreateBook(
        string title,
        string subtitle,
        string author,
        string description,
        string coverTheme,
        string storageFormat = "mybook")
    {
        EnsureLibraryDirectory();
        string cleanTitle = string.IsNullOrWhiteSpace(title) ? "Yangi Kitob" : title.Trim();
        bool useArchive = string.Equals(storageFormat, "mybook", StringComparison.OrdinalIgnoreCase);

        string firstChapterFile = "01-kirish.md";
        string firstChapterContent =
            $"# {cleanTitle}\n\n" +
            (string.IsNullOrWhiteSpace(subtitle) ? "" : $"*{subtitle.Trim()}*\n\n") +
            "Yozishni shu yerdan boshlang...\n";

        var now = DateTimeOffset.UtcNow.ToString("O");
        string slug = MakeUniqueSlug(_settings.LibraryPath, cleanTitle, "kitob");

        if (useArchive)
        {
            string archiveFileName = slug + MyBookExtension;
            string archivePath = Path.Combine(_settings.LibraryPath, archiveFileName);
            string bookId = ArchivePrefix + archiveFileName;
            var meta = new BookMetadata
            {
                Id = bookId,
                Title = cleanTitle,
                Subtitle = subtitle.Trim(),
                Author = string.IsNullOrWhiteSpace(author) ? Environment.UserName : author.Trim(),
                Description = description.Trim(),
                CoverTheme = string.IsNullOrWhiteSpace(coverTheme) ? "sage" : coverTheme.Trim(),
                Status = "draft",
                StorageFormat = "mybook",
                ChapterOrder = [firstChapterFile],
                LastReadChapter = firstChapterFile,
                LastScrollRatio = 0,
                SyncSource = new SyncSourceInfo { Type = "local" },
                CreatedAt = now,
                UpdatedAt = now
            };

            WriteNewArchive(archivePath, meta, new Dictionary<string, string>
            {
                [firstChapterFile] = firstChapterContent
            });
            return BuildBookSummaryFromArchive(archivePath, bookId, meta);
        }

        string bookDir = Path.Combine(_settings.LibraryPath, slug);
        Directory.CreateDirectory(bookDir);
        WriteTextUtf8(Path.Combine(bookDir, firstChapterFile), firstChapterContent);

        var folderMeta = new BookMetadata
        {
            Id = slug,
            Title = cleanTitle,
            Subtitle = subtitle.Trim(),
            Author = string.IsNullOrWhiteSpace(author) ? Environment.UserName : author.Trim(),
            Description = description.Trim(),
            CoverTheme = string.IsNullOrWhiteSpace(coverTheme) ? "sage" : coverTheme.Trim(),
            Status = "draft",
            StorageFormat = "folder",
            ChapterOrder = [firstChapterFile],
            LastReadChapter = firstChapterFile,
            LastScrollRatio = 0,
            SyncSource = new SyncSourceInfo { Type = "local" },
            CreatedAt = now,
            UpdatedAt = now
        };

        SaveBookMeta(bookDir, folderMeta);
        return BuildBookSummaryFromFolder(bookDir, folderMeta);
    }

    public BookSummary? ImportFiles(IReadOnlyList<string> filePaths, string? targetBookTitle, string storageFormat = "mybook")
    {
        var myBookFiles = filePaths
            .Where(p => !string.IsNullOrWhiteSpace(p) && File.Exists(p) &&
                        p.EndsWith(MyBookExtension, StringComparison.OrdinalIgnoreCase))
            .ToList();

        if (myBookFiles.Count > 0)
        {
            EnsureLibraryDirectory();
            string src = myBookFiles[0];
            string baseSlug = Slugify(Path.GetFileNameWithoutExtension(src), "kitob");
            string uniqueSlug = MakeUniqueSlug(_settings.LibraryPath, baseSlug, "kitob");
            string destName = uniqueSlug + MyBookExtension;
            string destPath = Path.Combine(_settings.LibraryPath, destName);
            File.Copy(src, destPath, overwrite: false);
            string bookId = ArchivePrefix + destName;
            var meta = LoadArchiveMeta(destPath, bookId);
            return BuildBookSummaryFromArchive(destPath, bookId, meta);
        }

        var validFiles = filePaths
            .Where(p => !string.IsNullOrWhiteSpace(p) && File.Exists(p) &&
                        (p.EndsWith(".md", StringComparison.OrdinalIgnoreCase) ||
                         p.EndsWith(".markdown", StringComparison.OrdinalIgnoreCase) ||
                         p.EndsWith(".txt", StringComparison.OrdinalIgnoreCase)))
            .ToList();

        if (validFiles.Count == 0) return null;

        EnsureLibraryDirectory();
        string rawTitle = !string.IsNullOrWhiteSpace(targetBookTitle)
            ? targetBookTitle.Trim()
            : Path.GetFileNameWithoutExtension(validFiles[0]);

        string slug = MakeUniqueSlug(_settings.LibraryPath, rawTitle, "kitob");
        var order = new List<string>();
        var chapterContents = new Dictionary<string, string>();
        int idx = 1;
        foreach (var src in validFiles)
        {
            string baseName = Slugify(Path.GetFileNameWithoutExtension(src), $"bob-{idx}");
            string destName = $"{idx:D2}-{baseName}.md";
            while (chapterContents.ContainsKey(destName))
            {
                idx++;
                destName = $"{idx:D2}-{baseName}.md";
            }

            chapterContents[destName] = File.ReadAllText(src, Encoding.UTF8);
            order.Add(destName);
            idx++;
        }

        var now = DateTimeOffset.UtcNow.ToString("O");
        bool useArchive = string.Equals(storageFormat, "mybook", StringComparison.OrdinalIgnoreCase);

        if (useArchive)
        {
            string archiveName = slug + MyBookExtension;
            string archivePath = Path.Combine(_settings.LibraryPath, archiveName);
            string bookId = ArchivePrefix + archiveName;
            var meta = new BookMetadata
            {
                Id = bookId,
                Title = FormatDisplayTitle(rawTitle),
                Author = Environment.UserName,
                Description = $"{validFiles.Count} ta Markdown fayldan yaratilgan kitob.",
                CoverTheme = "ocean",
                Status = "reading",
                StorageFormat = "mybook",
                ChapterOrder = order,
                LastReadChapter = order.FirstOrDefault(),
                SyncSource = new SyncSourceInfo { Type = "local" },
                CreatedAt = now,
                UpdatedAt = now
            };
            WriteNewArchive(archivePath, meta, chapterContents);
            return BuildBookSummaryFromArchive(archivePath, bookId, meta);
        }

        string bookDir = Path.Combine(_settings.LibraryPath, slug);
        Directory.CreateDirectory(bookDir);
        foreach (var kv in chapterContents)
        {
            WriteTextUtf8(Path.Combine(bookDir, kv.Key), kv.Value);
        }

        var folderMeta = new BookMetadata
        {
            Id = slug,
            Title = FormatDisplayTitle(rawTitle),
            Author = Environment.UserName,
            Description = $"{validFiles.Count} ta Markdown fayldan import qilindi.",
            CoverTheme = "ocean",
            Status = "reading",
            StorageFormat = "folder",
            ChapterOrder = order,
            LastReadChapter = order.FirstOrDefault(),
            SyncSource = new SyncSourceInfo { Type = "local" },
            CreatedAt = now,
            UpdatedAt = now
        };
        SaveBookMeta(bookDir, folderMeta);
        return BuildBookSummaryFromFolder(bookDir, folderMeta);
    }

    public BookSummary ConvertBookFormat(string bookId, string targetFormat)
    {
        var loc = ResolveBookLocation(bookId);
        var oldSummary = LoadSummary(loc);

        var chapterContents = new Dictionary<string, string>();
        foreach (var ch in oldSummary.Chapters)
        {
            chapterContents[ch.FileName] = ReadChapter(bookId, ch.FileName);
        }

        if (string.Equals(targetFormat, "mybook", StringComparison.OrdinalIgnoreCase))
        {
            if (loc.Kind == BookKind.Archive) return oldSummary;

            string slug = MakeUniqueSlug(_settings.LibraryPath, oldSummary.Meta.Title, "kitob");
            string archiveName = slug + MyBookExtension;
            string archivePath = Path.Combine(_settings.LibraryPath, archiveName);
            string newBookId = ArchivePrefix + archiveName;

            var newMeta = CloneMeta(oldSummary.Meta, newBookId, "mybook");
            WriteNewArchive(archivePath, newMeta, chapterContents);
            DeleteBook(bookId);
            return BuildBookSummaryFromArchive(archivePath, newBookId, newMeta);
        }

        // Convert to folder
        if (loc.Kind == BookKind.Folder) return oldSummary;

        string folderSlug = MakeUniqueSlug(_settings.LibraryPath, oldSummary.Meta.Title, "kitob");
        string bookDir = Path.Combine(_settings.LibraryPath, folderSlug);
        Directory.CreateDirectory(bookDir);
        foreach (var kv in chapterContents)
        {
            WriteTextUtf8(Path.Combine(bookDir, kv.Key), kv.Value);
        }

        var folderMeta = CloneMeta(oldSummary.Meta, folderSlug, "folder");
        SaveBookMeta(bookDir, folderMeta);
        DeleteBook(bookId);
        return BuildBookSummaryFromFolder(bookDir, folderMeta);
    }

    public BookSummary UpdateBookMeta(BookMetadata updated)
    {
        var loc = ResolveBookLocation(updated.Id);
        BookMetadata existing = LoadMeta(loc);

        existing.Title = string.IsNullOrWhiteSpace(updated.Title) ? existing.Title : updated.Title.Trim();
        existing.Subtitle = updated.Subtitle?.Trim() ?? string.Empty;
        existing.Author = updated.Author?.Trim() ?? string.Empty;
        existing.Description = updated.Description?.Trim() ?? string.Empty;
        existing.CoverTheme = string.IsNullOrWhiteSpace(updated.CoverTheme) ? existing.CoverTheme : updated.CoverTheme;
        existing.Status = updated.Status is "reading" or "published" ? updated.Status : "draft";
        if (updated.ChapterOrder is { Count: > 0 } && loc.Kind != BookKind.SingleMd)
        {
            existing.ChapterOrder = updated.ChapterOrder;
        }
        existing.LastReadChapter = updated.LastReadChapter ?? existing.LastReadChapter;
        existing.LastScrollRatio = Math.Clamp(updated.LastScrollRatio, 0, 1);
        existing.Bookmarks = updated.Bookmarks ?? existing.Bookmarks;
        existing.EditorNotes = updated.EditorNotes ?? existing.EditorNotes;
        existing.AuthorNote = updated.AuthorNote ?? existing.AuthorNote;
        existing.ChapterNotes = updated.ChapterNotes ?? existing.ChapterNotes;
        existing.WordGoal = Math.Clamp(updated.WordGoal, 0, 500000);
        existing.SyncSource = updated.SyncSource ?? existing.SyncSource;
        existing.UpdatedAt = DateTimeOffset.UtcNow.ToString("O");

        SaveMeta(loc, existing);
        return LoadSummary(loc, existing);
    }

    public void DeleteBook(string bookId)
    {
        var loc = ResolveBookLocation(bookId);
        switch (loc.Kind)
        {
            case BookKind.Archive:
                if (File.Exists(loc.Path)) File.Delete(loc.Path);
                break;
            case BookKind.SingleMd:
                if (File.Exists(loc.Path)) File.Delete(loc.Path);
                string singleMeta = GetSingleMetaPath(loc.SingleFileName!);
                if (File.Exists(singleMeta)) File.Delete(singleMeta);
                break;
            case BookKind.Folder:
                if (Directory.Exists(loc.Path)) Directory.Delete(loc.Path, recursive: true);
                break;
        }
    }

    public string ReadChapter(string bookId, string chapterFile)
    {
        EnsureSafeSingleSegment(chapterFile);
        var loc = ResolveBookLocation(bookId);

        if (loc.Kind == BookKind.Archive)
        {
            using var zip = ZipFile.OpenRead(loc.Path);
            var entry = FindChapterEntry(zip, chapterFile)
                        ?? throw new FileNotFoundException("Bob topilmadi", chapterFile);
            using var reader = new StreamReader(entry.Open(), Encoding.UTF8);
            return reader.ReadToEnd();
        }

        string path = ResolveDiskChapterPath(loc, chapterFile);
        if (!File.Exists(path))
        {
            throw new FileNotFoundException("Bob topilmadi", chapterFile);
        }
        return File.ReadAllText(path, Encoding.UTF8);
    }

    public ChapterSummary WriteChapter(string bookId, string chapterFile, string content)
    {
        EnsureSafeSingleSegment(chapterFile);
        var loc = ResolveBookLocation(bookId);
        var meta = LoadMeta(loc);
        meta.UpdatedAt = DateTimeOffset.UtcNow.ToString("O");

        if (loc.Kind == BookKind.Archive)
        {
            UpdateArchive(loc.Path, meta, new Dictionary<string, string>
            {
                [chapterFile] = content
            }, null);
            return BuildChapterSummaryFromContent(chapterFile, content, meta.UpdatedAt);
        }

        string path = ResolveDiskChapterPath(loc, chapterFile);
        WriteTextUtf8(path, content);
        SaveMeta(loc, meta);
        return BuildChapterSummaryFromDisk(chapterFile, path);
    }

    public BookSummary CreateChapter(string bookId, string chapterTitle)
    {
        var loc = ResolveBookLocation(bookId);
        if (loc.Kind == BookKind.SingleMd)
        {
            throw new InvalidOperationException("Yagona .md faylga yangi bob qo'shish uchun avval uni .mybook yoki papkali kitobga aylantiring.");
        }

        string cleanTitle = string.IsNullOrWhiteSpace(chapterTitle) ? "Yangi bob" : chapterTitle.Trim();
        var meta = LoadMeta(loc);
        var existingFiles = GetExistingChapterNames(loc);

        int nextNum = Math.Max(meta.ChapterOrder.Count, existingFiles.Count) + 1;
        string slug = Slugify(cleanTitle, $"bob-{nextNum}");
        string fileName = $"{nextNum:D2}-{slug}.md";
        while (existingFiles.Contains(fileName, StringComparer.OrdinalIgnoreCase))
        {
            nextNum++;
            fileName = $"{nextNum:D2}-{slug}.md";
        }

        string body = $"# {cleanTitle}\n\n";
        if (!meta.ChapterOrder.Contains(fileName, StringComparer.OrdinalIgnoreCase))
        {
            meta.ChapterOrder.Add(fileName);
        }
        meta.UpdatedAt = DateTimeOffset.UtcNow.ToString("O");

        if (loc.Kind == BookKind.Archive)
        {
            UpdateArchive(loc.Path, meta, new Dictionary<string, string> { [fileName] = body }, null);
            return BuildBookSummaryFromArchive(loc.Path, loc.BookId, meta);
        }

        string chaptersRoot = GetChaptersRoot(loc.Path);
        WriteTextUtf8(Path.Combine(chaptersRoot, fileName), body);
        SaveBookMeta(loc.Path, meta);
        return BuildBookSummaryFromFolder(loc.Path, meta);
    }

    public BookSummary RenameChapter(string bookId, string chapterFile, string newTitle)
    {
        EnsureSafeSingleSegment(chapterFile);
        string cleanTitle = newTitle.Trim();
        if (string.IsNullOrWhiteSpace(cleanTitle))
        {
            throw new ArgumentException("Bob nomi bo'sh bo'lishi mumkin emas.");
        }

        string content = ReadChapter(bookId, chapterFile);
        string updatedContent = ReplaceOrPrependHeading(content, cleanTitle);
        _ = WriteChapter(bookId, chapterFile, updatedContent);

        var loc = ResolveBookLocation(bookId);
        return LoadSummary(loc);
    }

    public BookSummary DeleteChapter(string bookId, string chapterFile)
    {
        EnsureSafeSingleSegment(chapterFile);
        var loc = ResolveBookLocation(bookId);
        if (loc.Kind == BookKind.SingleMd)
        {
            throw new InvalidOperationException("Yagona faylli kitobning yagona bobini o'chirib bo'lmaydi.");
        }

        var meta = LoadMeta(loc);
        meta.ChapterOrder.RemoveAll(f => string.Equals(f, chapterFile, StringComparison.OrdinalIgnoreCase));
        if (string.Equals(meta.LastReadChapter, chapterFile, StringComparison.OrdinalIgnoreCase))
        {
            meta.LastReadChapter = meta.ChapterOrder.FirstOrDefault();
            meta.LastScrollRatio = 0;
        }
        meta.Bookmarks.RemoveAll(b => string.Equals(b.ChapterFile, chapterFile, StringComparison.OrdinalIgnoreCase));
        meta.ChapterNotes.Remove(chapterFile);
        meta.EditorNotes.RemoveAll(note => string.Equals(note.ChapterFile, chapterFile, StringComparison.OrdinalIgnoreCase));
        meta.UpdatedAt = DateTimeOffset.UtcNow.ToString("O");

        if (loc.Kind == BookKind.Archive)
        {
            UpdateArchive(loc.Path, meta, null, [chapterFile]);
            return BuildBookSummaryFromArchive(loc.Path, loc.BookId, meta);
        }

        string path = ResolveDiskChapterPath(loc, chapterFile);
        if (File.Exists(path)) File.Delete(path);
        SaveBookMeta(loc.Path, meta);
        return BuildBookSummaryFromFolder(loc.Path, meta);
    }

    public BookSummary ReorderChapters(string bookId, List<string> orderedFiles)
    {
        var loc = ResolveBookLocation(bookId);
        if (loc.Kind == BookKind.SingleMd)
        {
            return LoadSummary(loc);
        }

        var meta = LoadMeta(loc);
        var existing = GetExistingChapterNames(loc).ToHashSet(StringComparer.OrdinalIgnoreCase);
        var nextOrder = orderedFiles.Where(f => existing.Contains(f)).Distinct(StringComparer.OrdinalIgnoreCase).ToList();
        foreach (var f in existing)
        {
            if (!nextOrder.Contains(f, StringComparer.OrdinalIgnoreCase))
            {
                nextOrder.Add(f);
            }
        }

        meta.ChapterOrder = nextOrder;
        meta.UpdatedAt = DateTimeOffset.UtcNow.ToString("O");
        SaveMeta(loc, meta);
        return LoadSummary(loc, meta);
    }

    public List<ChapterSearchMatch> SearchInBook(string bookId, string query)
    {
        if (string.IsNullOrWhiteSpace(query)) return [];
        string needle = query.Trim();

        var loc = ResolveBookLocation(bookId);
        var summary = LoadSummary(loc);
        var matches = new List<ChapterSearchMatch>();

        foreach (var ch in summary.Chapters)
        {
            string text = ReadChapter(bookId, ch.FileName);
            var lines = text.Replace("\r\n", "\n").Split('\n');
            for (int i = 0; i < lines.Length; i++)
            {
                int hit = lines[i].IndexOf(needle, StringComparison.OrdinalIgnoreCase);
                if (hit < 0) continue;

                string line = lines[i].Trim();
                if (line.Length > 140)
                {
                    int start = Math.Max(0, hit - 40);
                    int len = Math.Min(140, line.Length - start);
                    line = (start > 0 ? "..." : "") + line.Substring(start, len) + (start + len < line.Length ? "..." : "");
                }

                matches.Add(new ChapterSearchMatch
                {
                    ChapterFile = ch.FileName,
                    ChapterTitle = ch.Title,
                    LineNumber = i + 1,
                    Snippet = line
                });

                if (matches.Count >= 60) return matches;
            }
        }

        return matches;
    }

    public ChapterSnapshotInfo SaveChapterSnapshot(string bookId, string chapterFile, string content)
    {
        EnsureSafeSingleSegment(chapterFile);
        string dir = GetSnapshotDir(bookId, chapterFile);
        Directory.CreateDirectory(dir);

        string id = DateTimeOffset.UtcNow.ToString("yyyyMMdd-HHmmss-fff");
        string path = Path.Combine(dir, id + ".md");
        WriteTextUtf8(path, content);

        // Keep last 40 snapshots per chapter
        var all = Directory.GetFiles(dir, "*.md").OrderByDescending(f => f).Skip(40).ToList();
        foreach (var old in all)
        {
            try { File.Delete(old); } catch { }
        }

        return BuildSnapshotInfo(path);
    }

    public List<ChapterSnapshotInfo> ListChapterSnapshots(string bookId, string chapterFile)
    {
        EnsureSafeSingleSegment(chapterFile);
        string dir = GetSnapshotDir(bookId, chapterFile);
        if (!Directory.Exists(dir)) return [];

        return Directory.GetFiles(dir, "*.md")
            .OrderByDescending(f => f)
            .Take(40)
            .Select(BuildSnapshotInfo)
            .ToList();
    }

    public string ReadChapterSnapshot(string bookId, string chapterFile, string snapshotId)
    {
        EnsureSafeSingleSegment(chapterFile);
        EnsureSafeSingleSegment(snapshotId);
        string dir = GetSnapshotDir(bookId, chapterFile);
        string path = Path.GetFullPath(Path.Combine(dir, snapshotId + ".md"));
        EnsureWithinDirectory(dir, path);

        if (!File.Exists(path))
            throw new FileNotFoundException("Versiya topilmadi.", snapshotId);

        return File.ReadAllText(path, Encoding.UTF8);
    }

    public string RestoreChapterSnapshot(string bookId, string chapterFile, string snapshotId)
    {
        EnsureSafeSingleSegment(chapterFile);
        EnsureSafeSingleSegment(snapshotId);
        string dir = GetSnapshotDir(bookId, chapterFile);
        string path = Path.GetFullPath(Path.Combine(dir, snapshotId + ".md"));
        EnsureWithinDirectory(dir, path);

        if (!File.Exists(path))
            throw new FileNotFoundException("Versiya topilmadi.", snapshotId);

        string content = File.ReadAllText(path, Encoding.UTF8);
        _ = WriteChapter(bookId, chapterFile, content);
        return content;
    }

    public string BuildMergedMarkdown(string bookId)
    {
        var loc = ResolveBookLocation(bookId);
        var summary = LoadSummary(loc);

        var sb = new StringBuilder();
        sb.AppendLine($"# {summary.Meta.Title}");
        if (!string.IsNullOrWhiteSpace(summary.Meta.Subtitle))
        {
            sb.AppendLine($"*{summary.Meta.Subtitle}*");
        }
        if (!string.IsNullOrWhiteSpace(summary.Meta.Author))
        {
            sb.AppendLine($"\nMuallif: **{summary.Meta.Author}**");
        }
        sb.AppendLine("\n---\n");

        foreach (var ch in summary.Chapters)
        {
            string text = ReadChapter(bookId, ch.FileName);
            sb.AppendLine(text.TrimEnd());
            sb.AppendLine("\n\n---\n");
        }

        return sb.ToString();
    }

    public string ExportMyBookArchive(string bookId, string destPath)
    {
        var loc = ResolveBookLocation(bookId);
        var summary = LoadSummary(loc);
        var chapters = new Dictionary<string, string>();
        foreach (var ch in summary.Chapters)
        {
            chapters[ch.FileName] = ReadChapter(bookId, ch.FileName);
        }

        var exportMeta = CloneMeta(summary.Meta, summary.Meta.Id, "mybook");
        WriteNewArchive(destPath, exportMeta, chapters);
        return destPath;
    }

    private List<BookSummary> ScanBooks()
    {
        var results = new List<BookSummary>();
        if (!Directory.Exists(_settings.LibraryPath)) return results;

        // 1. Single-file .mybook archives
        foreach (var file in Directory.GetFiles(_settings.LibraryPath, $"*{MyBookExtension}"))
        {
            string fileName = Path.GetFileName(file);
            if (fileName.StartsWith('.')) continue;
            string bookId = ArchivePrefix + fileName;
            try
            {
                var meta = LoadArchiveMeta(file, bookId);
                results.Add(BuildBookSummaryFromArchive(file, bookId, meta));
            }
            catch
            {
                // Skip unreadable corrupted archive without crashing scan
            }
        }

        // 2. Folder books
        foreach (var dir in Directory.GetDirectories(_settings.LibraryPath))
        {
            string folderName = Path.GetFileName(dir);
            if (folderName.StartsWith('.')) continue;

            bool hasMeta = File.Exists(Path.Combine(dir, "book.json"));
            var mdFiles = DiscoverDiskChapterFiles(dir);
            if (!hasMeta && mdFiles.Count == 0) continue;

            var meta = LoadFolderMeta(dir, folderName);
            results.Add(BuildBookSummaryFromFolder(dir, meta));
        }

        // 3. Loose .md files directly in LibraryPath
        foreach (var file in Directory.GetFiles(_settings.LibraryPath, "*.md"))
        {
            string fileName = Path.GetFileName(file);
            if (fileName.StartsWith('.')) continue;
            string bookId = SingleFilePrefix + fileName;
            var meta = LoadSingleMdMeta(bookId, fileName);
            results.Add(BuildBookSummaryFromSingleMd(file, meta, fileName));
        }

        return results
            .OrderByDescending(b => DateTimeOffset.TryParse(b.Meta.UpdatedAt, out var dt) ? dt : DateTimeOffset.MinValue)
            .ToList();
    }

    private BookSummary LoadSummary(BookLocation loc, BookMetadata? metaOverride = null)
    {
        var meta = metaOverride ?? LoadMeta(loc);
        return loc.Kind switch
        {
            BookKind.Archive => BuildBookSummaryFromArchive(loc.Path, loc.BookId, meta),
            BookKind.SingleMd => BuildBookSummaryFromSingleMd(loc.Path, meta, loc.SingleFileName!),
            _ => BuildBookSummaryFromFolder(loc.Path, meta)
        };
    }

    private BookMetadata LoadMeta(BookLocation loc) => loc.Kind switch
    {
        BookKind.Archive => LoadArchiveMeta(loc.Path, loc.BookId),
        BookKind.SingleMd => LoadSingleMdMeta(loc.BookId, loc.SingleFileName!),
        _ => LoadFolderMeta(loc.Path, loc.BookId)
    };

    private void SaveMeta(BookLocation loc, BookMetadata meta)
    {
        switch (loc.Kind)
        {
            case BookKind.Archive:
                UpdateArchive(loc.Path, meta, null, null);
                break;
            case BookKind.SingleMd:
                SaveSingleFileMeta(loc.SingleFileName!, meta);
                break;
            default:
                SaveBookMeta(loc.Path, meta);
                break;
        }
    }

    private List<string> GetExistingChapterNames(BookLocation loc)
    {
        if (loc.Kind == BookKind.SingleMd) return [loc.SingleFileName!];
        if (loc.Kind == BookKind.Archive)
        {
            using var zip = ZipFile.OpenRead(loc.Path);
            return zip.Entries
                .Where(e => IsChapterEntry(e.FullName))
                .Select(e => Path.GetFileName(e.FullName))
                .Where(n => !string.IsNullOrEmpty(n))
                .Distinct(StringComparer.OrdinalIgnoreCase)
                .ToList();
        }
        return DiscoverDiskChapterFiles(loc.Path);
    }

    private BookSummary BuildBookSummaryFromArchive(string archivePath, string bookId, BookMetadata meta)
    {
        meta.Id = bookId;
        meta.StorageFormat = "mybook";

        using var zip = ZipFile.OpenRead(archivePath);
        var entries = zip.Entries
            .Where(e => IsChapterEntry(e.FullName))
            .ToDictionary(e => Path.GetFileName(e.FullName), e => e, StringComparer.OrdinalIgnoreCase);

        var ordered = OrderChapterNames(meta.ChapterOrder, entries.Keys);
        meta.ChapterOrder = ordered;

        var chapters = new List<ChapterSummary>();
        foreach (var file in ordered)
        {
            if (!entries.TryGetValue(file, out var entry)) continue;
            using var reader = new StreamReader(entry.Open(), Encoding.UTF8);
            string text = reader.ReadToEnd();
            string updatedAt = entry.LastWriteTime.UtcDateTime.ToString("O");
            chapters.Add(BuildChapterSummaryFromContent(file, text, updatedAt));
        }

        return new BookSummary
        {
            Meta = meta,
            Chapters = chapters,
            TotalWords = chapters.Sum(c => c.WordCount)
        };
    }

    private BookSummary BuildBookSummaryFromFolder(string bookDir, BookMetadata meta)
    {
        meta.StorageFormat = "folder";
        string chaptersRoot = GetChaptersRoot(bookDir);
        var diskFiles = DiscoverDiskChapterFiles(bookDir);
        var ordered = OrderChapterNames(meta.ChapterOrder, diskFiles);
        meta.ChapterOrder = ordered;

        var chapters = new List<ChapterSummary>();
        foreach (var file in ordered)
        {
            string fullPath = Path.Combine(chaptersRoot, file);
            if (File.Exists(fullPath))
            {
                chapters.Add(BuildChapterSummaryFromDisk(file, fullPath));
            }
        }

        return new BookSummary
        {
            Meta = meta,
            Chapters = chapters,
            TotalWords = chapters.Sum(c => c.WordCount)
        };
    }

    private BookSummary BuildBookSummaryFromSingleMd(string fullPath, BookMetadata meta, string fileName)
    {
        meta.StorageFormat = "single-md";
        var chapters = new List<ChapterSummary>();
        if (File.Exists(fullPath))
        {
            chapters.Add(BuildChapterSummaryFromDisk(fileName, fullPath));
        }
        return new BookSummary
        {
            Meta = meta,
            Chapters = chapters,
            TotalWords = chapters.Sum(c => c.WordCount)
        };
    }

    private static List<string> OrderChapterNames(List<string> preferred, IEnumerable<string> available)
    {
        var diskSet = available.ToHashSet(StringComparer.OrdinalIgnoreCase);
        var ordered = new List<string>();
        foreach (var f in preferred)
        {
            if (diskSet.Contains(f) && !ordered.Contains(f, StringComparer.OrdinalIgnoreCase))
            {
                ordered.Add(f);
            }
        }
        foreach (var f in diskSet.OrderBy(x => x, StringComparer.OrdinalIgnoreCase))
        {
            if (!ordered.Contains(f, StringComparer.OrdinalIgnoreCase))
            {
                ordered.Add(f);
            }
        }
        return ordered;
    }

    private static ChapterSummary BuildChapterSummaryFromDisk(string fileName, string fullPath)
    {
        string content = File.ReadAllText(fullPath, Encoding.UTF8);
        string updatedAt = File.GetLastWriteTimeUtc(fullPath).ToString("O");
        return BuildChapterSummaryFromContent(fileName, content, updatedAt);
    }

    private static ChapterSummary BuildChapterSummaryFromContent(string fileName, string content, string updatedAt)
    {
        string title = ExtractHeadingTitle(content) ?? FormatDisplayTitle(Path.GetFileNameWithoutExtension(fileName));
        int wordCount = CountWords(content);
        return new ChapterSummary
        {
            FileName = fileName,
            Title = title,
            WordCount = wordCount,
            UpdatedAt = updatedAt
        };
    }

    private static BookMetadata LoadArchiveMeta(string archivePath, string bookId)
    {
        using var zip = ZipFile.OpenRead(archivePath);
        var metaEntry = zip.GetEntry("book.json");
        if (metaEntry != null)
        {
            try
            {
                using var reader = new StreamReader(metaEntry.Open(), Encoding.UTF8);
                var parsed = JsonSerializer.Deserialize<BookMetadata>(reader.ReadToEnd(), JsonOptions);
                if (parsed != null)
                {
                    parsed.Id = bookId;
                    parsed.StorageFormat = "mybook";
                    return parsed;
                }
            }
            catch
            {
            }
        }

        var now = DateTimeOffset.UtcNow.ToString("O");
        var chapters = zip.Entries
            .Where(e => IsChapterEntry(e.FullName))
            .Select(e => Path.GetFileName(e.FullName))
            .OrderBy(n => n, StringComparer.OrdinalIgnoreCase)
            .ToList();

        return new BookMetadata
        {
            Id = bookId,
            Title = FormatDisplayTitle(Path.GetFileNameWithoutExtension(archivePath)),
            Author = Environment.UserName,
            CoverTheme = "sage",
            Status = "draft",
            StorageFormat = "mybook",
            ChapterOrder = chapters,
            LastReadChapter = chapters.FirstOrDefault(),
            SyncSource = new SyncSourceInfo { Type = "local" },
            CreatedAt = now,
            UpdatedAt = File.GetLastWriteTimeUtc(archivePath).ToString("O")
        };
    }

    private static BookMetadata LoadFolderMeta(string bookDir, string bookId)
    {
        string metaPath = Path.Combine(bookDir, "book.json");
        if (File.Exists(metaPath))
        {
            try
            {
                var parsed = JsonSerializer.Deserialize<BookMetadata>(File.ReadAllText(metaPath, Encoding.UTF8), JsonOptions);
                if (parsed != null)
                {
                    parsed.Id = bookId;
                    parsed.StorageFormat = "folder";
                    return parsed;
                }
            }
            catch
            {
            }
        }

        var now = DateTimeOffset.UtcNow.ToString("O");
        var chapters = DiscoverDiskChapterFiles(bookDir).OrderBy(x => x, StringComparer.OrdinalIgnoreCase).ToList();
        return new BookMetadata
        {
            Id = bookId,
            Title = FormatDisplayTitle(Path.GetFileName(bookDir)),
            Author = Environment.UserName,
            CoverTheme = "sage",
            Status = "draft",
            StorageFormat = "folder",
            ChapterOrder = chapters,
            LastReadChapter = chapters.FirstOrDefault(),
            SyncSource = new SyncSourceInfo { Type = "local" },
            CreatedAt = now,
            UpdatedAt = now
        };
    }

    private BookMetadata LoadSingleMdMeta(string bookId, string singleFileName)
    {
        string metaPath = GetSingleMetaPath(singleFileName);
        if (File.Exists(metaPath))
        {
            try
            {
                var parsed = JsonSerializer.Deserialize<BookMetadata>(File.ReadAllText(metaPath, Encoding.UTF8), JsonOptions);
                if (parsed != null)
                {
                    parsed.Id = bookId;
                    parsed.StorageFormat = "single-md";
                    return parsed;
                }
            }
            catch
            {
            }
        }

        var now = DateTimeOffset.UtcNow.ToString("O");
        string fullPath = Path.Combine(_settings.LibraryPath, singleFileName);
        string title = File.Exists(fullPath)
            ? ExtractHeadingTitle(File.ReadAllText(fullPath, Encoding.UTF8)) ?? FormatDisplayTitle(Path.GetFileNameWithoutExtension(singleFileName))
            : FormatDisplayTitle(Path.GetFileNameWithoutExtension(singleFileName));

        return new BookMetadata
        {
            Id = bookId,
            Title = title,
            Author = Environment.UserName,
            CoverTheme = "slate",
            Status = "reading",
            StorageFormat = "single-md",
            ChapterOrder = [singleFileName],
            LastReadChapter = singleFileName,
            SyncSource = new SyncSourceInfo { Type = "local" },
            CreatedAt = now,
            UpdatedAt = File.Exists(fullPath) ? File.GetLastWriteTimeUtc(fullPath).ToString("O") : now
        };
    }

    private static void WriteNewArchive(string archivePath, BookMetadata meta, Dictionary<string, string> chapters)
    {
        string? dir = Path.GetDirectoryName(archivePath);
        if (!string.IsNullOrEmpty(dir)) Directory.CreateDirectory(dir);

        string tmpPath = archivePath + ".tmp";
        using (var fs = new FileStream(tmpPath, FileMode.Create, FileAccess.Write, FileShare.None))
        using (var zip = new ZipArchive(fs, ZipArchiveMode.Create))
        {
            WriteZipText(zip, "book.json", JsonSerializer.Serialize(meta, JsonOptions));
            foreach (var kv in chapters)
            {
                WriteZipText(zip, $"chapters/{kv.Key}", kv.Value);
            }
        }
        File.Move(tmpPath, archivePath, overwrite: true);
    }

    private static void UpdateArchive(
        string archivePath,
        BookMetadata updatedMeta,
        Dictionary<string, string>? updatedChapters,
        HashSet<string>? deleteChapters)
    {
        string tmpPath = archivePath + ".tmp";
        var writtenNames = new HashSet<string>(StringComparer.OrdinalIgnoreCase);

        using (var srcZip = ZipFile.OpenRead(archivePath))
        using (var destFs = new FileStream(tmpPath, FileMode.Create, FileAccess.Write, FileShare.None))
        using (var destZip = new ZipArchive(destFs, ZipArchiveMode.Create))
        {
            WriteZipText(destZip, "book.json", JsonSerializer.Serialize(updatedMeta, JsonOptions));

            foreach (var entry in srcZip.Entries)
            {
                if (string.Equals(entry.FullName, "book.json", StringComparison.OrdinalIgnoreCase)) continue;
                if (!IsChapterEntry(entry.FullName)) continue;

                string fileName = Path.GetFileName(entry.FullName);
                if (deleteChapters != null && deleteChapters.Contains(fileName)) continue;
                if (writtenNames.Contains(fileName)) continue;

                writtenNames.Add(fileName);
                if (updatedChapters != null && updatedChapters.TryGetValue(fileName, out var newText))
                {
                    WriteZipText(destZip, $"chapters/{fileName}", newText);
                }
                else
                {
                    var destEntry = destZip.CreateEntry($"chapters/{fileName}", CompressionLevel.Optimal);
                    using var srcStream = entry.Open();
                    using var dstStream = destEntry.Open();
                    srcStream.CopyTo(dstStream);
                }
            }

            if (updatedChapters != null)
            {
                foreach (var kv in updatedChapters)
                {
                    if (writtenNames.Contains(kv.Key)) continue;
                    writtenNames.Add(kv.Key);
                    WriteZipText(destZip, $"chapters/{kv.Key}", kv.Value);
                }
            }
        }

        File.Move(tmpPath, archivePath, overwrite: true);
    }

    private static void WriteZipText(ZipArchive zip, string entryName, string content)
    {
        var entry = zip.CreateEntry(entryName, CompressionLevel.Optimal);
        using var writer = new StreamWriter(entry.Open(), new UTF8Encoding(false));
        writer.Write(content);
    }

    private static ZipArchiveEntry? FindChapterEntry(ZipArchive zip, string fileName)
    {
        return zip.Entries.FirstOrDefault(e =>
            IsChapterEntry(e.FullName) &&
            string.Equals(Path.GetFileName(e.FullName), fileName, StringComparison.OrdinalIgnoreCase));
    }

    private static bool IsChapterEntry(string entryFullName)
    {
        if (entryFullName.EndsWith('/')) return false;
        return entryFullName.EndsWith(".md", StringComparison.OrdinalIgnoreCase);
    }

    private enum BookKind { Folder, SingleMd, Archive }
    private readonly record struct BookLocation(BookKind Kind, string Path, string BookId, string? SingleFileName);

    private BookLocation ResolveBookLocation(string bookId)
    {
        if (string.IsNullOrWhiteSpace(bookId))
        {
            throw new ArgumentException("Kitob ID bo'sh bo'lishi mumkin emas.");
        }

        if (bookId.StartsWith(ArchivePrefix, StringComparison.Ordinal))
        {
            string fileName = bookId[ArchivePrefix.Length..];
            EnsureSafeSingleSegment(fileName);
            string full = Path.GetFullPath(Path.Combine(_settings.LibraryPath, fileName));
            EnsureWithinDirectory(_settings.LibraryPath, full);
            return new BookLocation(BookKind.Archive, full, bookId, null);
        }

        if (bookId.StartsWith(SingleFilePrefix, StringComparison.Ordinal))
        {
            string fileName = bookId[SingleFilePrefix.Length..];
            EnsureSafeSingleSegment(fileName);
            string full = Path.GetFullPath(Path.Combine(_settings.LibraryPath, fileName));
            EnsureWithinDirectory(_settings.LibraryPath, full);
            return new BookLocation(BookKind.SingleMd, full, bookId, fileName);
        }

        EnsureSafeSingleSegment(bookId);
        string bookDir = Path.GetFullPath(Path.Combine(_settings.LibraryPath, bookId));
        EnsureWithinDirectory(_settings.LibraryPath, bookDir);
        return new BookLocation(BookKind.Folder, bookDir, bookId, null);
    }

    private string ResolveDiskChapterPath(BookLocation loc, string chapterFile)
    {
        if (loc.Kind == BookKind.SingleMd)
        {
            if (!string.Equals(chapterFile, loc.SingleFileName, StringComparison.OrdinalIgnoreCase))
            {
                throw new InvalidOperationException("Bob fayli mos kelmadi.");
            }
            return loc.Path;
        }

        string chaptersRoot = GetChaptersRoot(loc.Path);
        string full = Path.GetFullPath(Path.Combine(chaptersRoot, chapterFile));
        EnsureWithinDirectory(loc.Path, full);
        return full;
    }

    private string GetSnapshotDir(string bookId, string chapterFile)
    {
        string safeBook = Slugify(bookId.Replace(ArchivePrefix, "mb-").Replace(SingleFilePrefix, "md-"), "book");
        string safeCh = Slugify(Path.GetFileNameWithoutExtension(chapterFile), "chapter");
        return Path.Combine(_snapshotsRoot, safeBook, safeCh);
    }

    private static ChapterSnapshotInfo BuildSnapshotInfo(string filePath)
    {
        string content = File.ReadAllText(filePath, Encoding.UTF8);
        string preview = Regex.Replace(content.Trim(), @"\s+", " ");
        if (preview.Length > 110) preview = preview[..110] + "...";
        return new ChapterSnapshotInfo
        {
            Id = Path.GetFileNameWithoutExtension(filePath),
            CreatedAt = File.GetLastWriteTimeUtc(filePath).ToString("O"),
            WordCount = CountWords(content),
            Preview = preview
        };
    }

    private static BookMetadata CloneMeta(BookMetadata src, string newId, string newFormat) => new()
    {
        Id = newId,
        Title = src.Title,
        Subtitle = src.Subtitle,
        Author = src.Author,
        Description = src.Description,
        CoverTheme = src.CoverTheme,
        Status = src.Status,
        StorageFormat = newFormat,
        ChapterOrder = [.. src.ChapterOrder],
        LastReadChapter = src.LastReadChapter,
        LastScrollRatio = src.LastScrollRatio,
        Bookmarks = [.. src.Bookmarks],
        AuthorNote = src.AuthorNote,
        ChapterNotes = new Dictionary<string, string>(src.ChapterNotes),
        WordGoal = src.WordGoal,
        SyncSource = src.SyncSource,
        CreatedAt = src.CreatedAt,
        UpdatedAt = DateTimeOffset.UtcNow.ToString("O")
    };

    private static string GetChaptersRoot(string bookDir)
    {
        string sub = Path.Combine(bookDir, "chapters");
        return Directory.Exists(sub) ? sub : bookDir;
    }

    private static List<string> DiscoverDiskChapterFiles(string bookDir)
    {
        string root = GetChaptersRoot(bookDir);
        if (!Directory.Exists(root)) return [];

        return Directory.GetFiles(root, "*.md")
            .Select(Path.GetFileName)
            .Where(name => !string.IsNullOrEmpty(name) && !name!.StartsWith('.'))
            .Cast<string>()
            .ToList();
    }

    private string GetSingleMetaPath(string singleFileName)
    {
        string metaDir = Path.Combine(_settings.LibraryPath, ".mystudio-meta");
        Directory.CreateDirectory(metaDir);
        return Path.Combine(metaDir, $"{singleFileName}.json");
    }

    private static void SaveBookMeta(string bookDir, BookMetadata meta)
    {
        Directory.CreateDirectory(bookDir);
        WriteTextUtf8(Path.Combine(bookDir, "book.json"), JsonSerializer.Serialize(meta, JsonOptions));
    }

    private void SaveSingleFileMeta(string singleFileName, BookMetadata meta)
    {
        WriteTextUtf8(GetSingleMetaPath(singleFileName), JsonSerializer.Serialize(meta, JsonOptions));
    }

    private AppSettings LoadSettings()
    {
        string defaultLibrary = Path.Combine(
            Environment.GetFolderPath(Environment.SpecialFolder.MyDocuments),
            "My Studio Books");

        if (!File.Exists(_settingsPath))
        {
            return new AppSettings { LibraryPath = defaultLibrary };
        }

        try
        {
            var loaded = JsonSerializer.Deserialize<AppSettings>(File.ReadAllText(_settingsPath, Encoding.UTF8), JsonOptions);
            if (loaded != null)
            {
                if (string.IsNullOrWhiteSpace(loaded.LibraryPath))
                {
                    loaded.LibraryPath = defaultLibrary;
                }
                if (loaded.GlassOpacity <= 0) loaded.GlassOpacity = 0.42;
                if (loaded.DailyWordGoal <= 0) loaded.DailyWordGoal = 1000;
                return loaded;
            }
        }
        catch
        {
        }

        return new AppSettings { LibraryPath = defaultLibrary };
    }

    private void SaveSettings()
    {
        WriteTextUtf8(_settingsPath, JsonSerializer.Serialize(_settings, JsonOptions));
    }

    private void EnsureLibraryDirectory()
    {
        if (string.IsNullOrWhiteSpace(_settings.LibraryPath))
        {
            _settings.LibraryPath = Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.MyDocuments),
                "My Studio Books");
        }
        Directory.CreateDirectory(_settings.LibraryPath);
    }

    private void SeedStarterBooksIfFirstRun()
    {
        if (File.Exists(_seedMarkerPath)) return;
        if (ScanBooks().Count > 0)
        {
            WriteTextUtf8(_seedMarkerPath, DateTimeOffset.UtcNow.ToString("O"));
            return;
        }

        var now = DateTimeOffset.UtcNow.ToString("O");
        string guideDir = Path.Combine(_settings.LibraryPath, "sokin-sahifalar");
        Directory.CreateDirectory(guideDir);
        WriteTextUtf8(Path.Combine(guideDir, "01-xush-kelibsiz.md"), """
# Sokin Sahifalar

**My Studio** — bu sizning shaxsiy yozish ustaxonangiz va tinch o'qish xonangiz. Har bir kitob oddiy va ishonchli **Markdown (`.md`)** fayllar yoki yagona **`.mybook`** kitob fayli ko'rinishida saqlanadi.

> "Yaxshi kitob — bu sokinlik bilan suhbatlashish san'ati. Chalg'ituvchi tugmalar yo'qolganda, fikrlar tiniqlashadi."

## Ikki muhit, bir joyda

- **O'qish (Calm Reader):** Ko'zni toliqtirmaydigan shrift, issiq qog'oz (*Light*), *Sepia* yoki yumshoq tun (*Dark*) rejimi, mundarija va xatcho'plar.
- **Studio (MD Muharrir):** Boblar daraxti, topish va almashtirish (`Ctrl+F`), bob qaydnomalari, tarixiy versiyalar va jonli ko'rish.
""");
        SaveBookMeta(guideDir, new BookMetadata
        {
            Id = "sokin-sahifalar",
            Title = "Sokin Sahifalar",
            Subtitle = "My Studio bilan tanishuv qo'llanmasi",
            Author = "My Studio",
            Description = "Yozish studiyasi va tinch o'qish muhitining imkoniyatlarini ko'rsatuvchi boshlang'ich kitobcha.",
            CoverTheme = "sage",
            Status = "reading",
            StorageFormat = "folder",
            ChapterOrder = ["01-xush-kelibsiz.md"],
            LastReadChapter = "01-xush-kelibsiz.md",
            SyncSource = new SyncSourceInfo { Type = "local" },
            CreatedAt = now,
            UpdatedAt = now
        });

        WriteTextUtf8(_seedMarkerPath, now);
        SaveSettings();
    }

    private static void WriteTextUtf8(string path, string content)
    {
        string? dir = Path.GetDirectoryName(path);
        if (!string.IsNullOrEmpty(dir)) Directory.CreateDirectory(dir);
        string temp = path + ".tmp";
        File.WriteAllText(temp, content, new UTF8Encoding(encoderShouldEmitUTF8Identifier: false));
        File.Move(temp, path, overwrite: true);
    }

    private static void EnsureSafeSingleSegment(string name)
    {
        if (string.IsNullOrWhiteSpace(name) ||
            name.Contains('/') ||
            name.Contains('\\') ||
            name.Contains("..") ||
            Path.IsPathRooted(name))
        {
            throw new ArgumentException("Noto'g'ri fayl yoki papka nomi.");
        }
    }

    private static void EnsureWithinDirectory(string rootDir, string candidatePath)
    {
        string rootFull = Path.GetFullPath(rootDir).TrimEnd(Path.DirectorySeparatorChar) + Path.DirectorySeparatorChar;
        string candFull = Path.GetFullPath(candidatePath);
        if (!candFull.StartsWith(rootFull, StringComparison.OrdinalIgnoreCase) &&
            !string.Equals(candFull.TrimEnd(Path.DirectorySeparatorChar), rootFull.TrimEnd(Path.DirectorySeparatorChar), StringComparison.OrdinalIgnoreCase))
        {
            throw new UnauthorizedAccessException("Ruxsat etilmagan yo'l.");
        }
    }

    private static string MakeUniqueSlug(string parentDir, string input, string fallback)
    {
        string baseSlug = Slugify(input, fallback);
        string candidate = baseSlug;
        int i = 2;
        while (Directory.Exists(Path.Combine(parentDir, candidate)) ||
               File.Exists(Path.Combine(parentDir, candidate + ".md")) ||
               File.Exists(Path.Combine(parentDir, candidate + MyBookExtension)))
        {
            candidate = $"{baseSlug}-{i++}";
        }
        return candidate;
    }

    private static string Slugify(string input, string fallback)
    {
        string normalized = input.Normalize(NormalizationForm.FormKD)
            .Replace("'", "")
            .Replace("’", "")
            .Replace("‘", "")
            .Replace("`", "");

        var sb = new StringBuilder();
        bool prevDash = false;
        foreach (char c in normalized.ToLowerInvariant())
        {
            if (char.GetUnicodeCategory(c) == UnicodeCategory.NonSpacingMark) continue;
            if ((c >= 'a' && c <= 'z') || (c >= '0' && c <= '9'))
            {
                sb.Append(c);
                prevDash = false;
            }
            else if (!prevDash && sb.Length > 0)
            {
                sb.Append('-');
                prevDash = true;
            }
        }

        string slug = sb.ToString().Trim('-');
        if (string.IsNullOrEmpty(slug) || ReservedWinNames.Contains(slug))
        {
            return fallback;
        }
        return slug.Length > 48 ? slug[..48].TrimEnd('-') : slug;
    }

    private static string FormatDisplayTitle(string raw)
    {
        string cleaned = Regex.Replace(raw, @"^\d+[-_\s]*", "").Replace('-', ' ').Replace('_', ' ').Trim();
        if (string.IsNullOrEmpty(cleaned)) return raw;
        return char.ToUpper(cleaned[0]) + cleaned[1..];
    }

    private static string? ExtractHeadingTitle(string markdown)
    {
        using var reader = new StringReader(markdown);
        string? line;
        bool inFrontMatter = false;
        int lineNum = 0;

        while ((line = reader.ReadLine()) != null)
        {
            lineNum++;
            string trimmed = line.Trim();
            if (lineNum == 1 && trimmed == "---")
            {
                inFrontMatter = true;
                continue;
            }
            if (inFrontMatter)
            {
                if (trimmed == "---") inFrontMatter = false;
                continue;
            }
            if (string.IsNullOrWhiteSpace(trimmed)) continue;

            if (trimmed.StartsWith('#'))
            {
                string heading = trimmed.TrimStart('#').Trim();
                if (!string.IsNullOrEmpty(heading)) return heading;
            }
            break;
        }

        return null;
    }

    private static string ReplaceOrPrependHeading(string markdown, string newTitle)
    {
        var lines = markdown.Replace("\r\n", "\n").Split('\n').ToList();
        for (int i = 0; i < Math.Min(lines.Count, 12); i++)
        {
            string trimmed = lines[i].Trim();
            if (string.IsNullOrWhiteSpace(trimmed)) continue;
            if (trimmed.StartsWith("# "))
            {
                lines[i] = $"# {newTitle}";
                return string.Join("\n", lines);
            }
            break;
        }
        return $"# {newTitle}\n\n" + markdown.TrimStart();
    }

    private static int CountWords(string markdown)
    {
        if (string.IsNullOrWhiteSpace(markdown)) return 0;
        return WordRegex().Matches(markdown).Count;
    }

    [GeneratedRegex(@"[\p{L}\p{N}]+(?:['’‘-][\p{L}\p{N}]+)*", RegexOptions.Compiled)]
    private static partial Regex WordRegex();
}
