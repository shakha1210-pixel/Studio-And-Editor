using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Text;
using MyStudio.Models;

namespace MyStudio.Services;

/// <summary>
/// Separate code workspace for the "Kod" section. Files live in their own
/// folder under the app data directory, so the book library stays untouched.
/// </summary>
public sealed class CodeService
{
    public static readonly HashSet<string> AllowedExtensions = new(StringComparer.OrdinalIgnoreCase)
    {
        ".html", ".htm", ".css", ".js", ".mjs", ".jsx", ".ts", ".tsx", ".json",
        ".md", ".markdown", ".txt", ".xml", ".svg", ".py", ".cs", ".java",
        ".c", ".cpp", ".h", ".sql"
    };

    private readonly string _workspaceDir;

    public CodeService()
    {
        _workspaceDir = Path.Combine(
            Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
            "MyStudio",
            "code-workspace");
        Directory.CreateDirectory(_workspaceDir);
        SeedStarterFiles();
    }

    public string WorkspacePath => _workspaceDir;

    public List<CodeFileInfo> ListFiles()
    {
        return Directory.GetFiles(_workspaceDir)
            .Where(path => !Path.GetFileName(path).StartsWith('.'))
            .Select(path => CreateInfo(new FileInfo(path)))
            .OrderBy(info => info.Name, StringComparer.OrdinalIgnoreCase)
            .ToList();
    }

    public string ReadFile(string name)
    {
        string path = ResolveFile(name, mustExist: true);
        return File.ReadAllText(path, Encoding.UTF8);
    }

    public CodeFileInfo WriteFile(string name, string content)
    {
        string path = ResolveFile(name, mustExist: true);
        File.WriteAllText(path, content ?? string.Empty, new UTF8Encoding(false));
        return CreateInfo(new FileInfo(path));
    }

    public CodeFileInfo CreateFile(string name, string? content)
    {
        string path = ResolveFile(name, mustExist: false);
        if (File.Exists(path))
        {
            throw new InvalidOperationException("Bunday fayl allaqachon mavjud.");
        }
        File.WriteAllText(path, content ?? string.Empty, new UTF8Encoding(false));
        return CreateInfo(new FileInfo(path));
    }

    public List<CodeFileInfo> DeleteFile(string name)
    {
        string path = ResolveFile(name, mustExist: true);
        File.Delete(path);
        return ListFiles();
    }

    public List<CodeFileInfo> RenameFile(string name, string newName)
    {
        string path = ResolveFile(name, mustExist: true);
        string target = ResolveFile(newName, mustExist: false);
        if (string.Equals(path, target, StringComparison.OrdinalIgnoreCase))
        {
            return ListFiles();
        }
        if (File.Exists(target))
        {
            throw new InvalidOperationException("Bu nom band. Boshqa nom tanlang.");
        }
        File.Move(path, target);
        return ListFiles();
    }

    public List<CodeFileInfo> ImportFiles(IReadOnlyList<string> sourcePaths)
    {
        foreach (string source in sourcePaths)
        {
            if (!File.Exists(source)) continue;
            string ext = Path.GetExtension(source);
            if (string.IsNullOrEmpty(ext) || !AllowedExtensions.Contains(ext)) continue;

            string baseName = Path.GetFileNameWithoutExtension(source);
            string candidate = Path.GetFileName(source);
            int index = 2;
            while (File.Exists(Path.Combine(_workspaceDir, candidate)))
            {
                candidate = $"{baseName}-{index}{ext}";
                index++;
            }
            File.Copy(source, Path.Combine(_workspaceDir, candidate));
        }
        return ListFiles();
    }

    public bool OpenInBrowser(string htmlDocument, string title)
    {
        string dir = Path.Combine(Path.GetTempPath(), "MyStudioPreview");
        Directory.CreateDirectory(dir);

        string safeTitle = new string((title ?? "preview")
            .Where(ch => char.IsLetterOrDigit(ch) || ch == '-' || ch == '_')
            .ToArray());
        if (string.IsNullOrEmpty(safeTitle)) safeTitle = "preview";

        string file = Path.Combine(dir, $"{safeTitle}.html");
        File.WriteAllText(file, htmlDocument ?? string.Empty, new UTF8Encoding(false));
        Process.Start(new ProcessStartInfo
        {
            FileName = file,
            UseShellExecute = true
        });
        return true;
    }

    private string ResolveFile(string name, bool mustExist)
    {
        string clean = (name ?? string.Empty).Trim();
        if (string.IsNullOrEmpty(clean) || clean.Length > 120)
        {
            throw new ArgumentException("Fayl nomi bo'sh bo'lmasligi kerak.");
        }
        if (clean.IndexOfAny(Path.GetInvalidFileNameChars()) >= 0 || clean.Contains('/') || clean.Contains('\\'))
        {
            throw new ArgumentException("Fayl nomida taqiqlangan belgilar bor.");
        }
        if (clean.StartsWith('.') || clean.EndsWith('.'))
        {
            throw new ArgumentException("Fayl nomi nuqta bilan boshlanmaydi yoki tugamaydi.");
        }
        string ext = Path.GetExtension(clean);
        if (string.IsNullOrEmpty(ext) || !AllowedExtensions.Contains(ext))
        {
            throw new ArgumentException("Bu fayl turi qo'llab-quvvatlanmaydi.");
        }

        string root = Path.GetFullPath(_workspaceDir) + Path.DirectorySeparatorChar;
        string path = Path.GetFullPath(Path.Combine(_workspaceDir, clean));
        if (!path.StartsWith(root, StringComparison.OrdinalIgnoreCase))
        {
            throw new ArgumentException("Fayl nomi noto'g'ri.");
        }
        if (mustExist && !File.Exists(path))
        {
            throw new FileNotFoundException("Fayl topilmadi.", clean);
        }
        return path;
    }

    private static CodeFileInfo CreateInfo(FileInfo info)
    {
        return new CodeFileInfo
        {
            Name = info.Name,
            Size = info.Length,
            UpdatedAt = info.LastWriteTimeUtc.ToString("O", CultureInfo.InvariantCulture)
        };
    }

    private void SeedStarterFiles()
    {
        if (Directory.GetFiles(_workspaceDir).Length > 0) return;

        File.WriteAllText(Path.Combine(_workspaceDir, "index.html"), """
            <!doctype html>
            <html lang="uz">
            <head>
              <meta charset="utf-8" />
              <meta name="viewport" content="width=device-width, initial-scale=1" />
              <title>Birinchi sahifa</title>
              <link rel="stylesheet" href="styles.css" />
            </head>
            <body>
              <main class="card">
                <p class="eyebrow">Live preview</p>
                <h1>Salom, dunyo!</h1>
                <p class="lead">Bu faylni tahrirlang — o'ng tomondagi sahifa darhol yangilanadi.</p>
                <button id="count" type="button">Bosildi: 0</button>
              </main>
              <script src="app.js"></script>
            </body>
            </html>
            """, new UTF8Encoding(false));

        File.WriteAllText(Path.Combine(_workspaceDir, "styles.css"), """
            :root {
              color-scheme: light;
              font-family: "Segoe UI", system-ui, sans-serif;
            }

            body {
              margin: 0;
              min-height: 100vh;
              display: grid;
              place-items: center;
              background: linear-gradient(135deg, #f4efe4, #e3ece6);
              color: #24261f;
            }

            .card {
              width: min(420px, 88vw);
              padding: 32px;
              border-radius: 20px;
              background: rgba(255, 255, 255, 0.78);
              box-shadow: 0 24px 60px rgba(32, 46, 38, 0.16);
              text-align: center;
            }

            .eyebrow {
              margin: 0;
              text-transform: uppercase;
              letter-spacing: 0.14em;
              font-size: 11px;
              color: #4e6c5b;
            }

            h1 {
              margin: 6px 0 10px;
              font-size: 30px;
            }

            .lead {
              margin: 0;
              color: #67685f;
              line-height: 1.6;
            }

            button {
              margin-top: 16px;
              padding: 10px 18px;
              border: 0;
              border-radius: 10px;
              background: #4e6c5b;
              color: #fff;
              font: inherit;
              cursor: pointer;
            }

            button:hover {
              filter: brightness(1.08);
            }
            """, new UTF8Encoding(false));

        File.WriteAllText(Path.Combine(_workspaceDir, "app.js"), """
            const button = document.getElementById('count');
            let clicks = 0;

            button.addEventListener('click', () => {
              clicks += 1;
              button.textContent = `Bosildi: ${clicks}`;
            });
            """, new UTF8Encoding(false));
    }
}
