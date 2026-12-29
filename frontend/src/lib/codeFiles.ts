/** File name helpers for the separate "Kod" workspace. */

export const CODE_EXTENSIONS = [
  'html', 'htm', 'css', 'js', 'mjs', 'jsx', 'ts', 'tsx', 'json',
  'md', 'markdown', 'txt', 'xml', 'svg', 'py', 'cs', 'java',
  'c', 'cpp', 'h', 'sql'
];

export const CODE_ACCEPT_LABEL = 'HTML, CSS, JS, TS, JSON, MD, PY, C#, SQL, XML...';

export function extOf(name: string): string {
  const dot = name.lastIndexOf('.');
  if (dot <= 0 || dot === name.length - 1) return '';
  return name.slice(dot + 1).toLowerCase();
}

export function isAllowedCodeName(name: string): boolean {
  return CODE_EXTENSIONS.includes(extOf(name));
}

/** Returns an Uzbek error message, or null when the name is valid. */
export function validateCodeFileName(raw: string): string | null {
  const name = raw.trim();
  if (!name) return 'Fayl nomini yozing.';
  if (name.length > 120) return 'Fayl nomi juda uzun.';
  if (/[\\/:*?"<>|]/.test(name)) return 'Nomda \\ / : * ? " < > | belgilarini ishlatmang.';
  if (name.startsWith('.') || name.endsWith('.')) return 'Nom nuqta bilan boshlanmaydi yoki tugamaydi.';
  const ext = extOf(name);
  if (!ext) return "Kengaytmani qo'shing, masalan: sahifa.html";
  if (!CODE_EXTENSIONS.includes(ext)) return `.${ext} turi qo'llab-quvvatlanmaydi.`;
  return null;
}

/** Small starter content for a newly created file. */
export function starterContentFor(name: string): string {
  switch (extOf(name)) {
    case 'html':
    case 'htm':
      return [
        '<!doctype html>',
        '<html lang="uz">',
        '<head>',
        '  <meta charset="utf-8" />',
        '  <meta name="viewport" content="width=device-width, initial-scale=1" />',
        '  <title>Yangi sahifa</title>',
        '</head>',
        '<body>',
        '  <h1>Salom!</h1>',
        '</body>',
        '</html>',
        ''
      ].join('\n');
    case 'css':
      return `/* ${name} */\n\nbody {\n  font-family: system-ui, sans-serif;\n}\n`;
    case 'js':
    case 'mjs':
    case 'jsx':
    case 'ts':
    case 'tsx':
      return `// ${name}\n`;
    case 'json':
      return '{\n  "nom": "qiymat"\n}\n';
    case 'md':
    case 'markdown':
      return `# ${name.replace(/\.(md|markdown)$/i, '')}\n\n`;
    case 'py':
      return `# ${name}\n\nprint("Salom, dunyo!")\n`;
    case 'cs':
      return `// ${name}\n`;
    case 'sql':
      return `-- ${name}\nSELECT 1;\n`;
    case 'svg':
      return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 120">\n  <rect width="200" height="120" rx="16" fill="#4e6c5b" />\n</svg>\n';
    case 'xml':
      return '<?xml version="1.0" encoding="utf-8"?>\n<root>\n</root>\n';
    default:
      return '';
  }
}

export function formatBytes(size: number): string {
  if (!Number.isFinite(size) || size <= 0) return '0 B';
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
  return `${(size / (1024 * 1024)).toFixed(1)} MB`;
}
