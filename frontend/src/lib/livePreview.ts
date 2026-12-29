import { renderMarkdown } from './markdown';
import { extOf } from './codeFiles';
import type { ThemeMode } from '../types/book';

/**
 * Builds the document shown in the live preview panel.
 * Local CSS and JS files that the HTML references are inlined, so the preview
 * works inside a sandboxed iframe in both the desktop host and the browser.
 */

const ERROR_BRIDGE =
  '<script>(function(){function send(m){try{parent.postMessage({__studioPreviewError:String(m)},"*")}catch(e){}}' +
  'window.addEventListener("error",function(e){send(e.message||(e.error&&e.error.message)||"Xatolik")});' +
  'window.addEventListener("unhandledrejection",function(e){send((e.reason&&e.reason.message)||e.reason||"Xatolik")});})();</script>';

export interface LivePreviewResult {
  kind: 'frame' | 'message';
  html: string;
  title: string;
  note?: string;
}

function normalizeRef(ref: string): string {
  return ref.trim().replace(/^\.\//, '').replace(/^\/+/, '').split(/[?#]/)[0];
}

function findFile(files: Record<string, string>, name: string): string | undefined {
  if (name in files) return files[name];
  const lower = name.toLowerCase();
  const key = Object.keys(files).find((k) => k.toLowerCase() === lower);
  return key === undefined ? undefined : files[key];
}

function inlineAssets(source: string, files: Record<string, string>): string {
  let out = source;

  out = out.replace(/<link\b[^>]*>/gi, (tag) => {
    if (!/\brel\s*=\s*["']?stylesheet/i.test(tag)) return tag;
    const href = tag.match(/\bhref\s*=\s*["']([^"']+)["']/i)?.[1];
    if (!href) return tag;
    const name = normalizeRef(href);
    const css = findFile(files, name);
    if (css === undefined) return tag;
    return `<style data-source="${name}">\n${css}\n</style>`;
  });

  out = out.replace(
    /<script\b([^>]*)\bsrc\s*=\s*["']([^"']+)["']([^>]*)>\s*<\/script>/gi,
    (whole, before: string, src: string, after: string) => {
      const name = normalizeRef(src);
      const js = findFile(files, name);
      if (js === undefined) return whole;
      const attrs = `${before} ${after}`
        .replace(/\b(?:src|integrity|crossorigin)\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
        .replace(/\s+/g, ' ')
        .trim();
      return `<script${attrs ? ` ${attrs}` : ''}>\n${js}\n</script>`;
    }
  );

  return out;
}

function injectAfterHeadOpen(html: string, snippet: string): string {
  if (/<head[^>]*>/i.test(html)) return html.replace(/<head[^>]*>/i, (match) => match + snippet);
  if (/<html[^>]*>/i.test(html)) return html.replace(/<html[^>]*>/i, (match) => match + `<head>${snippet}</head>`);
  return `<head>${snippet}</head>` + html;
}

function injectBeforeHeadEnd(html: string, snippet: string): string {
  if (/<\/head>/i.test(html)) return html.replace(/<\/head>/i, `${snippet}\n</head>`);
  return injectAfterHeadOpen(html, snippet);
}

function injectBeforeBodyEnd(html: string, snippet: string): string {
  if (/<\/body>/i.test(html)) return html.replace(/<\/body>/i, `${snippet}\n</body>`);
  return html + `\n${snippet}`;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function wrapDocument(body: string, title: string, theme: ThemeMode): string {
  const palette =
    theme === 'dark'
      ? { bg: '#1b1e25', fg: '#e4dfd5', muted: '#a7a095', code: '#2a2f38', border: 'rgba(255,247,232,0.12)', accent: '#c5a374' }
      : theme === 'sepia'
        ? { bg: '#f7efde', fg: '#392c1e', muted: '#6d5a45', code: '#efe2c9', border: 'rgba(118,92,58,0.2)', accent: '#885d35' }
        : { bg: '#fffdf9', fg: '#25221e', muted: '#686157', code: '#f1ece2', border: 'rgba(112,98,78,0.18)', accent: '#4e6c5b' };

  return `<!doctype html>
<html lang="uz">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${escapeHtml(title)}</title>
<style>
  :root { color-scheme: light dark; }
  body { margin: 0; padding: 28px 30px; background: ${palette.bg}; color: ${palette.fg}; font-family: "Sitka Text", Georgia, serif; line-height: 1.75; }
  main { max-width: 720px; margin: 0 auto; }
  h1, h2, h3, h4 { font-weight: 600; line-height: 1.3; margin: 1.4em 0 0.55em; }
  h1 { font-size: 1.9rem; margin-top: 0; }
  h2 { font-size: 1.45rem; } h3 { font-size: 1.2rem; }
  p { margin: 0.65em 0; }
  a { color: ${palette.accent}; }
  blockquote { margin: 1em 0; padding: 0.2em 1.1em; border-left: 3px solid ${palette.accent}; color: ${palette.muted}; font-style: italic; }
  code, pre { font-family: "Cascadia Code", Consolas, monospace; }
  code { background: ${palette.code}; padding: 0.12em 0.35em; border-radius: 5px; font-size: 0.9em; }
  pre { background: ${palette.code}; border: 1px solid ${palette.border}; padding: 14px 16px; border-radius: 10px; overflow: auto; font-size: 0.86rem; line-height: 1.6; }
  pre code { background: none; padding: 0; }
  hr { border: none; border-top: 1px solid ${palette.border}; margin: 1.8em 0; }
  table { border-collapse: collapse; width: 100%; }
  th, td { border: 1px solid ${palette.border}; padding: 6px 10px; text-align: left; }
  img { max-width: 100%; }
  ul, ol { padding-left: 1.4em; }
</style>
</head>
<body>
<main>
${body}
</main>
</body>
</html>`;
}

function findBaseHtml(files: Record<string, string>): { name: string; content: string } | null {
  const names = Object.keys(files);
  const index = names.find((n) => n.toLowerCase() === 'index.html' || n.toLowerCase() === 'index.htm');
  const chosen = index ?? names.find((n) => ['html', 'htm'].includes(extOf(n)));
  return chosen ? { name: chosen, content: files[chosen] } : null;
}

function message(title: string, note: string): LivePreviewResult {
  return { kind: 'message', html: '', title, note };
}

export function buildLivePreview(
  files: Record<string, string>,
  activeFile: string,
  theme: ThemeMode
): LivePreviewResult {
  const activeContent = files[activeFile] ?? '';
  const ext = extOf(activeFile);

  if (ext === 'html' || ext === 'htm') {
    const doc = inlineAssets(activeContent, files);
    return { kind: 'frame', html: injectAfterHeadOpen(doc, ERROR_BRIDGE), title: activeFile };
  }

  if (ext === 'svg') {
    const doc = `<!doctype html><html><head><meta charset="utf-8" /><style>html,body{margin:0;height:100%;display:grid;place-items:center;background:#ffffff}svg{max-width:92%;max-height:92%}</style></head><body>${activeContent}</body></html>`;
    return { kind: 'frame', html: injectAfterHeadOpen(doc, ERROR_BRIDGE), title: activeFile };
  }

  if (ext === 'css') {
    const base = findBaseHtml(files);
    if (!base) return message(activeFile, 'CSS natijasini ko‘rish uchun index.html fayli kerak.');
    let doc = inlineAssets(base.content, files);
    doc = injectBeforeHeadEnd(doc, `<style data-source="${activeFile}">\n${activeContent}\n</style>`);
    return { kind: 'frame', html: injectAfterHeadOpen(doc, ERROR_BRIDGE), title: `${base.name} · ${activeFile}`, note: `${activeFile} → ${base.name}` };
  }

  if (ext === 'js' || ext === 'mjs') {
    const base = findBaseHtml(files);
    if (!base) return message(activeFile, 'JavaScript natijasini ko‘rish uchun index.html fayli kerak.');
    let doc = inlineAssets(base.content, files);
    doc = injectBeforeBodyEnd(doc, `<script data-source="${activeFile}">\n${activeContent}\n</script>`);
    return { kind: 'frame', html: injectAfterHeadOpen(doc, ERROR_BRIDGE), title: `${base.name} · ${activeFile}`, note: `${activeFile} → ${base.name}` };
  }

  if (ext === 'jsx' || ext === 'ts' || ext === 'tsx') {
    return message(activeFile, 'TS va JSX fayllarni brauzer to‘g‘ridan-to‘g‘ri ishga tushirmaydi. Build qiling yoki JavaScript va HTML fayllardan foydalaning.');
  }

  if (ext === 'md' || ext === 'markdown') {
    return {
      kind: 'frame',
      html: wrapDocument(renderMarkdown(activeContent), activeFile, theme),
      title: activeFile
    };
  }

  if (ext === 'json') {
    let note: string | undefined;
    let body: string;
    try {
      body = `<pre>${escapeHtml(JSON.stringify(JSON.parse(activeContent), null, 2))}</pre>`;
    } catch (err) {
      note = `JSON xato: ${err instanceof Error ? err.message : 'noto‘g‘ri format'}`;
      body = `<pre>${escapeHtml(activeContent)}</pre>`;
    }
    return { kind: 'frame', html: wrapDocument(body, activeFile, theme), title: activeFile, note };
  }

  if (ext === 'xml') {
    return {
      kind: 'frame',
      html: wrapDocument(`<pre>${escapeHtml(activeContent)}</pre>`, activeFile, theme),
      title: activeFile
    };
  }

  return message(activeFile, 'Bu fayl turi uchun live preview yo‘q. Sintaksis va saqlash ishlaydi.');
}
