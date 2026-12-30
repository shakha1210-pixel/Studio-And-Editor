using System.IO;
using System.Text;
using System.Text.Json;
using System.Windows;
using Microsoft.Win32;
using MyStudio.Interop;
using MyStudio.Models;

namespace MyStudio.Services;

public sealed class BridgeService
{
    private static readonly JsonSerializerOptions JsonOptions = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase
    };

    private readonly Window _window;
    private readonly LibraryService _library;
    private readonly AssetService _assets;
    private readonly CodeService _code;
    private readonly Action<string> _postMessage;

    public BridgeService(
        Window window,
        LibraryService library,
        AssetService assets,
        CodeService code,
        Action<string> postMessage)
    {
        _window = window;
        _library = library;
        _assets = assets;
        _code = code;
        _postMessage = postMessage;
    }

    public async Task HandleMessageAsync(string rawJson)
    {
        string? requestId = null;
        try
        {
            using var doc = JsonDocument.Parse(rawJson);
            var root = doc.RootElement;
            requestId = root.TryGetProperty("id", out var idEl) ? idEl.GetString() : null;
            string action = root.TryGetProperty("action", out var actEl) ? actEl.GetString() ?? "" : "";
            root.TryGetProperty("payload", out var payload);

            object? result = await DispatchAsync(action, payload);
            SendResponse(requestId, true, result, null);
        }
        catch (Exception ex)
        {
            SendResponse(requestId, false, null, ex.Message);
        }
    }

    private async Task<object?> DispatchAsync(string action, JsonElement payload)
    {
        switch (action)
        {
            case "window:startDrag":
                await _window.Dispatcher.InvokeAsync(() => WindowBackdrop.DragMoveWindow(_window));
                return null;

            case "window:minimize":
                await _window.Dispatcher.InvokeAsync(() => _window.WindowState = WindowState.Minimized);
                return null;

            case "window:maximizeToggle":
                await _window.Dispatcher.InvokeAsync(() =>
                {
                    _window.WindowState = _window.WindowState == WindowState.Maximized
                        ? WindowState.Normal
                        : WindowState.Maximized;
                });
                return new { isMaximized = _window.WindowState == WindowState.Maximized };

            case "window:close":
                {
                    // Without force, the window asks the page to save first and
                    // closes after the page calls window:close with force=true.
                    bool force = payload.ValueKind == JsonValueKind.Object &&
                                 payload.TryGetProperty("force", out var forceEl) &&
                                 forceEl.ValueKind == JsonValueKind.True;
                    await _window.Dispatcher.InvokeAsync(() =>
                    {
                        if (_window is MainWindow main)
                        {
                            if (force) main.ForceClose();
                            else main.RequestCloseWithFlush();
                        }
                        else
                        {
                            _window.Close();
                        }
                    });
                    return null;
                }

            case "window:getState":
                return new { isMaximized = _window.WindowState == WindowState.Maximized };

            case "window:applyAppearance":
                {
                    string theme = GetString(payload, "theme") ?? "light";
                    string backdrop = GetString(payload, "backdropMode") ?? "acrylic";
                    await _window.Dispatcher.InvokeAsync(() =>
                        WindowBackdrop.ApplyBackdrop(_window, theme, backdrop));
                    return null;
                }

            case "library:getState":
                return _library.GetLibraryState();

            case "settings:update":
                {
                    var settings = payload.Deserialize<AppSettings>(JsonOptions)
                                   ?? throw new ArgumentException("Sozlamalar formati noto'g'ri.");
                    var saved = _library.UpdateSettings(settings);
                    await _window.Dispatcher.InvokeAsync(() =>
                        WindowBackdrop.ApplyBackdrop(_window, saved.Theme, saved.BackdropMode));
                    return saved;
                }

            case "library:pickFolder":
                return await _window.Dispatcher.InvokeAsync<object?>(() =>
                {
                    var dialog = new OpenFolderDialog
                    {
                        Title = "Kitoblar kutubxonasi papkasini tanlang",
                        InitialDirectory = _library.GetSettings().LibraryPath
                    };
                    if (dialog.ShowDialog(_window) != true || string.IsNullOrWhiteSpace(dialog.FolderName))
                    {
                        return null;
                    }

                    var current = _library.GetSettings();
                    current.LibraryPath = dialog.FolderName;
                    _library.UpdateSettings(current);
                    return _library.GetLibraryState();
                });

            case "library:importFiles":
                return await _window.Dispatcher.InvokeAsync<object?>(() =>
                {
                    var dialog = new OpenFileDialog
                    {
                        Title = "Kitob (.mybook) yoki Markdown (.md) fayllarni tanlang",
                        Filter = "Kitob va Markdown (*.mybook;*.md;*.markdown;*.txt)|*.mybook;*.md;*.markdown;*.txt|Barcha fayllar (*.*)|*.*",
                        Multiselect = true
                    };
                    if (dialog.ShowDialog(_window) != true || dialog.FileNames.Length == 0)
                    {
                        return null;
                    }

                    string? title = GetString(payload, "title");
                    string storageFormat = GetString(payload, "storageFormat") ?? "mybook";
                    return _library.ImportFiles(dialog.FileNames, title, storageFormat);
                });

            case "library:createBook":
                return _library.CreateBook(
                    GetString(payload, "title") ?? "Yangi Kitob",
                    GetString(payload, "subtitle") ?? "",
                    GetString(payload, "author") ?? "",
                    GetString(payload, "description") ?? "",
                    GetString(payload, "coverTheme") ?? "sage",
                    GetString(payload, "storageFormat") ?? "mybook");

            case "book:convertFormat":
                {
                    string bookId = GetString(payload, "bookId") ?? "";
                    string targetFormat = GetString(payload, "targetFormat") ?? "mybook";
                    return _library.ConvertBookFormat(bookId, targetFormat);
                }

            case "library:updateBookMeta":
                {
                    var meta = payload.Deserialize<BookMetadata>(JsonOptions)
                               ?? throw new ArgumentException("Kitob ma'lumotlari noto'g'ri.");
                    return _library.UpdateBookMeta(meta);
                }

            case "library:deleteBook":
                {
                    string bookId = GetString(payload, "bookId") ?? "";
                    _library.DeleteBook(bookId);
                    return new { deleted = true };
                }

            case "chapter:read":
                {
                    string bookId = GetString(payload, "bookId") ?? "";
                    string chapterFile = GetString(payload, "chapterFile") ?? "";
                    string content = _library.ReadChapter(bookId, chapterFile);
                    return new { content };
                }

            case "chapter:write":
                {
                    string bookId = GetString(payload, "bookId") ?? "";
                    string chapterFile = GetString(payload, "chapterFile") ?? "";
                    string content = GetString(payload, "content") ?? "";
                    return _library.WriteChapter(bookId, chapterFile, content);
                }

            case "chapter:create":
                {
                    string bookId = GetString(payload, "bookId") ?? "";
                    string title = GetString(payload, "title") ?? "Yangi bob";
                    return _library.CreateChapter(bookId, title);
                }

            case "chapter:rename":
                {
                    string bookId = GetString(payload, "bookId") ?? "";
                    string chapterFile = GetString(payload, "chapterFile") ?? "";
                    string newTitle = GetString(payload, "newTitle") ?? "";
                    return _library.RenameChapter(bookId, chapterFile, newTitle);
                }

            case "chapter:delete":
                {
                    string bookId = GetString(payload, "bookId") ?? "";
                    string chapterFile = GetString(payload, "chapterFile") ?? "";
                    return _library.DeleteChapter(bookId, chapterFile);
                }

            case "chapter:reorder":
                {
                    string bookId = GetString(payload, "bookId") ?? "";
                    var ordered = payload.TryGetProperty("orderedFiles", out var arr)
                        ? arr.Deserialize<List<string>>(JsonOptions) ?? []
                        : [];
                    return _library.ReorderChapters(bookId, ordered);
                }

            case "book:search":
                {
                    string bookId = GetString(payload, "bookId") ?? "";
                    string query = GetString(payload, "query") ?? "";
                    return _library.SearchInBook(bookId, query);
                }

            case "chapter:saveSnapshot":
                {
                    string bookId = GetString(payload, "bookId") ?? "";
                    string chapterFile = GetString(payload, "chapterFile") ?? "";
                    string content = GetString(payload, "content") ?? "";
                    return _library.SaveChapterSnapshot(bookId, chapterFile, content);
                }

            case "chapter:listSnapshots":
                {
                    string bookId = GetString(payload, "bookId") ?? "";
                    string chapterFile = GetString(payload, "chapterFile") ?? "";
                    return _library.ListChapterSnapshots(bookId, chapterFile);
                }

            case "chapter:restoreSnapshot":
                {
                    string bookId = GetString(payload, "bookId") ?? "";
                    string chapterFile = GetString(payload, "chapterFile") ?? "";
                    string snapshotId = GetString(payload, "snapshotId") ?? "";
                    string content = _library.RestoreChapterSnapshot(bookId, chapterFile, snapshotId);
                    return new { content };
                }

            case "chapter:readSnapshot":
                {
                    string bookId = GetString(payload, "bookId") ?? "";
                    string chapterFile = GetString(payload, "chapterFile") ?? "";
                    string snapshotId = GetString(payload, "snapshotId") ?? "";
                    string content = _library.ReadChapterSnapshot(bookId, chapterFile, snapshotId);
                    return new { content };
                }

            case "book:exportMarkdown":
                return await _window.Dispatcher.InvokeAsync<object?>(() =>
                {
                    string bookId = GetString(payload, "bookId") ?? "";
                    string suggestedName = GetString(payload, "suggestedName") ?? "kitob.md";
                    var dialog = new SaveFileDialog
                    {
                        Title = "Yagona Markdown fayl sifatida saqlash",
                        Filter = "Markdown fayl (*.md)|*.md",
                        FileName = suggestedName.EndsWith(".md", StringComparison.OrdinalIgnoreCase)
                            ? suggestedName
                            : suggestedName + ".md"
                    };
                    if (dialog.ShowDialog(_window) != true) return new { saved = false, path = (string?)null };
                    string merged = _library.BuildMergedMarkdown(bookId);
                    File.WriteAllText(dialog.FileName, merged, new UTF8Encoding(false));
                    return new { saved = true, path = (string?)dialog.FileName };
                });

            case "book:exportMyBook":
                return await _window.Dispatcher.InvokeAsync<object?>(() =>
                {
                    string bookId = GetString(payload, "bookId") ?? "";
                    string suggestedName = GetString(payload, "suggestedName") ?? "kitob.mybook";
                    var dialog = new SaveFileDialog
                    {
                        Title = "Yagona .mybook kitob fayli sifatida saqlash",
                        Filter = "My Studio Kitob (*.mybook)|*.mybook",
                        FileName = suggestedName.EndsWith(".mybook", StringComparison.OrdinalIgnoreCase)
                            ? suggestedName
                            : suggestedName + ".mybook"
                    };
                    if (dialog.ShowDialog(_window) != true) return new { saved = false, path = (string?)null };
                    _library.ExportMyBookArchive(bookId, dialog.FileName);
                    return new { saved = true, path = (string?)dialog.FileName };
                });

            case "book:exportHtml":
                return await _window.Dispatcher.InvokeAsync<object?>(() =>
                {
                    string suggestedName = GetString(payload, "suggestedName") ?? "kitob.html";
                    string htmlContent = GetString(payload, "htmlDocument") ?? "";
                    var dialog = new SaveFileDialog
                    {
                        Title = "Chiroyli HTML sahifa sifatida saqlash",
                        Filter = "HTML fayl (*.html)|*.html",
                        FileName = suggestedName.EndsWith(".html", StringComparison.OrdinalIgnoreCase)
                            ? suggestedName
                            : suggestedName + ".html"
                    };
                    if (dialog.ShowDialog(_window) != true) return new { saved = false, path = (string?)null };
                    File.WriteAllText(dialog.FileName, htmlContent, new UTF8Encoding(false));
                    return new { saved = true, path = (string?)dialog.FileName };
                });

            case "code:listFiles":
                return _code.ListFiles();

            case "code:readFile":
                return new { content = _code.ReadFile(GetString(payload, "name") ?? "") };

            case "code:writeFile":
                return _code.WriteFile(
                    GetString(payload, "name") ?? "",
                    GetString(payload, "content") ?? "");

            case "code:createFile":
                return _code.CreateFile(
                    GetString(payload, "name") ?? "",
                    GetString(payload, "content"));

            case "code:deleteFile":
                return _code.DeleteFile(GetString(payload, "name") ?? "");

            case "code:renameFile":
                return _code.RenameFile(
                    GetString(payload, "name") ?? "",
                    GetString(payload, "newName") ?? "");

            case "code:listFolders":
                return _code.ListFolders();

            case "code:createFolder":
                return _code.CreateFolder(GetString(payload, "folder") ?? "");

            case "code:deleteFolder":
                return _code.DeleteFolder(GetString(payload, "folder") ?? "");

            case "code:importFiles":
                return await _window.Dispatcher.InvokeAsync<object?>(() =>
                {
                    var dialog = new OpenFileDialog
                    {
                        Title = "Kod fayllarini tanlang",
                        Filter = "Kod fayllari (*.html;*.css;*.js;*.ts;*.json;*.md;*.py;*.cs;*.sql;*.xml;*.svg)|*.html;*.htm;*.css;*.js;*.mjs;*.jsx;*.ts;*.tsx;*.json;*.md;*.markdown;*.txt;*.xml;*.svg;*.py;*.cs;*.java;*.c;*.cpp;*.h;*.sql|Barcha fayllar (*.*)|*.*",
                        Multiselect = true
                    };
                    if (dialog.ShowDialog(_window) != true || dialog.FileNames.Length == 0)
                    {
                        return _code.ListFiles();
                    }
                    return _code.ImportFiles(dialog.FileNames);
                });

            case "code:openInBrowser":
                return await _window.Dispatcher.InvokeAsync<object?>(() =>
                {
                    _code.OpenInBrowser(
                        GetString(payload, "htmlDocument") ?? "",
                        GetString(payload, "title") ?? "preview");
                    return new { opened = true };
                });

            case "assets:syncBingWallpapers":
                {
                    bool force = payload.ValueKind == JsonValueKind.Object &&
                                 payload.TryGetProperty("forceRefresh", out var fr) &&
                                 fr.ValueKind == JsonValueKind.True;
                    return await _assets.SyncBingWallpapersAsync(force);
                }

            case "assets:importWallpaper":
                return await _window.Dispatcher.InvokeAsync<object?>(() =>
                {
                    var dialog = new OpenFileDialog
                    {
                        Title = "Fon rasmini tanlang",
                        Filter = "Rasmlar (*.jpg;*.jpeg;*.png;*.webp)|*.jpg;*.jpeg;*.png;*.webp"
                    };
                    if (dialog.ShowDialog(_window) != true || string.IsNullOrWhiteSpace(dialog.FileName))
                    {
                        return null;
                    }
                    return _assets.ImportCustomWallpaper(dialog.FileName);
                });

            case "assets:deleteWallpaper":
                {
                    string id = GetString(payload, "wallpaperId") ?? "";
                    _assets.DeleteWallpaper(id);
                    return _assets.GetAllWallpapers();
                }

            case "assets:importFont":
                return await _window.Dispatcher.InvokeAsync<object?>(() =>
                {
                    var dialog = new OpenFileDialog
                    {
                        Title = "Shrift faylini tanlang (TTF/OTF/WOFF2)",
                        Filter = "Shriftlar (*.ttf;*.otf;*.woff;*.woff2)|*.ttf;*.otf;*.woff;*.woff2"
                    };
                    if (dialog.ShowDialog(_window) != true || string.IsNullOrWhiteSpace(dialog.FileName))
                    {
                        return null;
                    }
                    return _assets.ImportCustomFont(dialog.FileName);
                });

            case "assets:deleteFont":
                {
                    string id = GetString(payload, "fontId") ?? "";
                    _assets.DeleteCustomFont(id);
                    return _assets.GetCustomFonts();
                }

            case "library:openFolderInExplorer":
                {
                    string path = _library.GetSettings().LibraryPath;
                    if (Directory.Exists(path))
                    {
                        System.Diagnostics.Process.Start(new System.Diagnostics.ProcessStartInfo
                        {
                            FileName = path,
                            UseShellExecute = true
                        });
                    }
                    return new { opened = true };
                }

            default:
                throw new NotSupportedException($"Noma'lum buyruq: {action}");
        }
    }

    private static string? GetString(JsonElement obj, string prop)
    {
        if (obj.ValueKind != JsonValueKind.Object) return null;
        return obj.TryGetProperty(prop, out var el) && el.ValueKind == JsonValueKind.String
            ? el.GetString()
            : null;
    }

    private void SendResponse(string? id, bool ok, object? data, string? error)
    {
        string json = JsonSerializer.Serialize(new
        {
            type = "response",
            id,
            ok,
            data,
            error
        }, JsonOptions);
        _postMessage(json);
    }
}
