import DOMPurify from 'dompurify';
import { marked, Marked, type Tokens } from 'marked';
import type { BookSummary, ThemeMode, TocHeading } from '../types/book';

function stripFrontmatter(markdown: string): string {
  const normalized = markdown.replace(/\r\n/g, '\n');
  if (!normalized.startsWith('---\n')) return normalized;
  const endIdx = normalized.indexOf('\n---\n', 4);
  if (endIdx === -1) return normalized;
  return normalized.slice(endIdx + 5);
}

function slugifyHeading(text: string, seen: Map<string, number>): string {
  const base = text
    .toLowerCase()
    .replace(/[`*_~[\]()<>'’‘"]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '') || 'bolim';

  const count = seen.get(base) ?? 0;
  seen.set(base, count + 1);
  return count === 0 ? base : `${base}-${count + 1}`;
}

export function extractTocHeadings(markdown: string): TocHeading[] {
  const body = stripFrontmatter(markdown);
  const tokens = marked.lexer(body);
  const seen = new Map<string, number>();
  const headings: TocHeading[] = [];

  for (const token of tokens) {
    if (token.type === 'heading') {
      const h = token as Tokens.Heading;
      if (h.depth <= 3) {
        const cleanText = h.text.replace(/[*_`~]/g, '').trim();
        headings.push({
          id: slugifyHeading(cleanText, seen),
          level: h.depth,
          text: cleanText
        });
      }
    }
  }

  return headings;
}

export function renderMarkdown(markdown: string): string {
  const body = stripFrontmatter(markdown);
  const seen = new Map<string, number>();

  const instance = new Marked({
    gfm: true,
    breaks: false,
    renderer: {
      heading({ tokens, depth, text }: Tokens.Heading) {
        const cleanText = text.replace(/[*_`~]/g, '').trim();
        const id = slugifyHeading(cleanText, seen);
        const inner = this.parser.parseInline(tokens);
        return `<h${depth} id="${id}">${inner}</h${depth}>\n`;
      }
    }
  });

  const rawHtml = instance.parse(body) as string;
  return DOMPurify.sanitize(rawHtml);
}

export function countWords(markdown: string): number {
  const body = stripFrontmatter(markdown).trim();
  if (!body) return 0;
  const matches = body.match(/[\p{L}\p{N}]+(?:['’‘-][\p{L}\p{N}]+)*/gu);
  return matches ? matches.length : 0;
}

export function estimateReadingMinutes(words: number): number {
  return Math.max(1, Math.ceil(words / 190));
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function buildStandaloneBookHtml(
  book: BookSummary,
  chapters: Array<{ title: string; content: string }>,
  theme: ThemeMode
): string {
  const palette =
    theme === 'dark'
      ? { bg: '#15171c', fg: '#e5e0d5', muted: '#9c968b', quote: '#c9a87c' }
      : theme === 'sepia'
        ? { bg: '#f3ebd7', fg: '#3a2e22', muted: '#7a6855', quote: '#936e45' }
        : { bg: '#faf8f4', fg: '#22201d', muted: '#756f66', quote: '#8c6d46' };

  const sections = chapters
    .map((ch) => `<section class="chapter">\n${renderMarkdown(ch.content)}\n</section>`)
    .join('\n');

  const safeTitle = escapeHtml(book.meta.title);
  const safeSub = book.meta.subtitle ? `<p class="sub">${escapeHtml(book.meta.subtitle)}</p>` : '';
  const safeAuthor = book.meta.author ? `<p class="author">${escapeHtml(book.meta.author)}</p>` : '';

  return `<!doctype html>
<html lang="uz">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>${safeTitle}</title>
<style>
  body { background: ${palette.bg}; color: ${palette.fg}; font-family: 'Sitka Text', Georgia, serif; line-height: 1.82; margin: 0; padding: 3.5rem 1.5rem; }
  main { max-width: 700px; margin: 0 auto; }
  header { text-align: center; padding-bottom: 2.5rem; margin-bottom: 3rem; border-bottom: 1px solid rgba(128,128,128,0.2); }
  header h1 { font-size: 2.35rem; margin: 0 0 0.5rem; font-weight: 600; }
  header .sub { color: ${palette.muted}; font-style: italic; margin: 0.3rem 0; font-size: 1.08rem; }
  header .author { color: ${palette.muted}; margin-top: 1.1rem; font-size: 0.95rem; }
  section.chapter { margin-bottom: 3.8rem; }
  h1, h2, h3 { font-weight: 600; line-height: 1.32; }
  blockquote { border-left: 3px solid ${palette.quote}; margin: 1.5rem 0; padding: 0.25rem 1.25rem; color: ${palette.muted}; font-style: italic; }
  pre, code { font-family: 'Cascadia Code', Consolas, monospace; font-size: 0.9em; background: rgba(128,128,128,0.1); border-radius: 6px; }
  code { padding: 0.15em 0.38em; }
  pre { padding: 1rem 1.15rem; overflow-x: auto; }
  hr { border: none; border-top: 1px solid rgba(128,128,128,0.22); margin: 2.5rem 0; }
  @media print { body { background: #fff; color: #111; } section.chapter { page-break-after: always; } }
</style>
</head>
<body>
<main>
  <header>
    <h1>${safeTitle}</h1>
    ${safeSub}
    ${safeAuthor}
  </header>
  ${sections}
</main>
</body>
</html>`;
}
