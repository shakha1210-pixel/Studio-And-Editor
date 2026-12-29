import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { BookOpen, Library, Loader2, Search, X } from 'lucide-react';
import { bridge } from '../lib/bridge';
import { useDialog } from '../lib/useDialog';
import type { BookSummary, ChapterSearchMatch } from '../types/book';

type SearchScope = 'chapter' | 'book' | 'library';

interface SearchHit {
  key: string;
  bookId: string;
  bookTitle: string;
  chapterFile: string;
  chapterTitle: string;
  lineNumber: number;
  snippet: string;
}

interface SearchPanelProps {
  open: boolean;
  onClose: () => void;
  book: BookSummary;
  books: BookSummary[];
  activeChapter: string;
  content: string;
  /** Flush pending edits so the disk search sees the latest text. */
  onFlush: () => Promise<void>;
  onJump: (chapterFile: string, lineNumber: number, query: string) => void;
  onOpenOtherBook: (bookId: string, chapterFile: string, lineNumber: number, query: string) => void;
}

const CHAPTER_HIT_LIMIT = 120;

function chapterHits(content: string, book: BookSummary, activeChapter: string, query: string): SearchHit[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return [];
  const lines = content.replace(/\r\n/g, '\n').split('\n');
  const chapterTitle = book.chapters.find((c) => c.fileName === activeChapter)?.title ?? activeChapter;
  const hits: SearchHit[] = [];
  for (let i = 0; i < lines.length; i += 1) {
    const raw = lines[i];
    const at = raw.toLowerCase().indexOf(needle);
    if (at < 0) continue;
    let snippet = raw.trim();
    if (snippet.length > 140) {
      const start = Math.max(0, at - 40);
      snippet = (start > 0 ? '...' : '') + snippet.slice(start, start + 140) + (start + 140 < snippet.length ? '...' : '');
    }
    hits.push({
      key: `${activeChapter}:${i}`,
      bookId: book.meta.id,
      bookTitle: book.meta.title,
      chapterFile: activeChapter,
      chapterTitle,
      lineNumber: i + 1,
      snippet
    });
    if (hits.length >= CHAPTER_HIT_LIMIT) break;
  }
  return hits;
}

function Highlighted({ text, query }: { text: string; query: string }): ReactNode {
  const needle = query.trim();
  if (!needle) return text;
  const lower = text.toLowerCase();
  const target = needle.toLowerCase();
  const parts: ReactNode[] = [];
  let from = 0;
  let at: number;
  let key = 0;
  while ((at = lower.indexOf(target, from)) !== -1) {
    if (at > from) parts.push(text.slice(from, at));
    parts.push(<mark key={key}>{text.slice(at, at + needle.length)}</mark>);
    key += 1;
    from = at + needle.length;
  }
  if (parts.length === 0) return text;
  if (from < text.length) parts.push(text.slice(from));
  return parts;
}

/** Full-text search in the open chapter, the whole book, or the whole library. */
export function SearchPanel({
  open,
  onClose,
  book,
  books,
  activeChapter,
  content,
  onFlush,
  onJump,
  onOpenOtherBook
}: SearchPanelProps) {
  const [query, setQuery] = useState('');
  const [scope, setScope] = useState<SearchScope>('book');
  const [remoteHits, setRemoteHits] = useState<SearchHit[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [index, setIndex] = useState(0);
  const dialogRef = useDialog<HTMLElement>(open, onClose);
  const inputRef = useRef<HTMLInputElement>(null);
  const seqRef = useRef(0);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setScope('book');
    setRemoteHits([]);
    setSearchError(null);
    setIndex(0);
    setSearching(false);
    seqRef.current += 1;
  }, [open]);

  const trimmed = query.trim();
  const localHits = useMemo(
    () => (scope === 'chapter' ? chapterHits(content, book, activeChapter, trimmed) : []),
    [scope, content, book, activeChapter, trimmed]
  );

  useEffect(() => {
    if (!open || scope === 'chapter' || trimmed.length < 2) {
      setRemoteHits([]);
      setSearching(false);
      setSearchError(null);
      return;
    }
    const seq = ++seqRef.current;
    setSearching(true);
    setSearchError(null);
    const timer = window.setTimeout(() => {
      void (async () => {
        try {
          await onFlush();
          let hits: SearchHit[] = [];
          if (scope === 'book') {
            const matches: ChapterSearchMatch[] = await bridge.searchBook(book.meta.id, trimmed);
            hits = matches.map((m, i) => ({
              key: `${m.chapterFile}:${m.lineNumber}:${i}`,
              bookId: book.meta.id,
              bookTitle: book.meta.title,
              chapterFile: m.chapterFile,
              chapterTitle: m.chapterTitle,
              lineNumber: m.lineNumber,
              snippet: m.snippet
            }));
          } else {
            const perBook = await Promise.all(
              books.map(async (target) => {
                try {
                  const matches = await bridge.searchBook(target.meta.id, trimmed);
                  return matches.map((m, i) => ({
                    key: `${target.meta.id}:${m.chapterFile}:${m.lineNumber}:${i}`,
                    bookId: target.meta.id,
                    bookTitle: target.meta.title,
                    chapterFile: m.chapterFile,
                    chapterTitle: m.chapterTitle,
                    lineNumber: m.lineNumber,
                    snippet: m.snippet
                  }));
                } catch {
                  return [] as SearchHit[];
                }
              })
            );
            hits = perBook.flat().slice(0, 120);
          }
          if (seq !== seqRef.current) return;
          setRemoteHits(hits);
        } catch (error) {
          if (seq !== seqRef.current) return;
          setRemoteHits([]);
          setSearchError(error instanceof Error ? error.message : 'Qidirib bo‘lmadi');
        } finally {
          if (seq === seqRef.current) setSearching(false);
        }
      })();
    }, 220);
    return () => window.clearTimeout(timer);
  }, [open, scope, trimmed, book.meta.id, books, onFlush]);

  const hits = scope === 'chapter' ? localHits : remoteHits;
  const safeIndex = hits.length ? Math.min(index, hits.length - 1) : 0;

  useEffect(() => {
    setIndex(0);
  }, [query, scope]);

  useEffect(() => {
    if (!open) return;
    const id = window.requestAnimationFrame(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    });
    return () => window.cancelAnimationFrame(id);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    dialogRef.current?.querySelector<HTMLElement>('.search-hit.active')?.scrollIntoView({ block: 'nearest' });
  }, [safeIndex, open, dialogRef]);

  if (!open) return null;

  const activate = (hit?: SearchHit) => {
    if (!hit || !trimmed) return;
    if (hit.bookId === book.meta.id) {
      onJump(hit.chapterFile, hit.lineNumber, trimmed);
    } else {
      onOpenOtherBook(hit.bookId, hit.chapterFile, hit.lineNumber, trimmed);
    }
  };

  const grouped = new Map<string, Array<{ hit: SearchHit; order: number }>>();
  hits.forEach((hit, order) => {
    const label = hit.bookId === book.meta.id ? hit.chapterTitle : `${hit.bookTitle} · ${hit.chapterTitle}`;
    const bucket = grouped.get(label) ?? [];
    bucket.push({ hit, order });
    grouped.set(label, bucket);
  });

  return (
    <div
      className="palette-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        ref={dialogRef}
        className="palette search-panel glass-panel"
        role="dialog"
        aria-modal="true"
        aria-label="Butun matndan qidirish"
        tabIndex={-1}
      >
        <div className="palette-search">
          <Search size={16} aria-hidden />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Bob, kitob yoki kutubxonadan qidirish..."
            aria-label="Qidiruv so'zi"
            spellCheck={false}
            autoComplete="off"
            onKeyDown={(event) => {
              if (event.key === 'ArrowDown') {
                event.preventDefault();
                setIndex((value) => (hits.length ? Math.min(hits.length - 1, value + 1) : 0));
              } else if (event.key === 'ArrowUp') {
                event.preventDefault();
                setIndex((value) => Math.max(0, value - 1));
              } else if (event.key === 'Enter') {
                event.preventDefault();
                activate(hits[safeIndex]);
              }
            }}
          />
          {searching && <Loader2 size={15} className="spin" aria-hidden />}
          <button type="button" className="mini-icon-btn" onClick={onClose} aria-label="Yopish">
            <X size={14} />
          </button>
        </div>

        <div className="search-scopes" role="tablist" aria-label="Qidiruv doirasi">
          {(
            [
              ['chapter', 'Shu bob'],
              ['book', 'Butun kitob'],
              ['library', 'Kutubxona']
            ] as Array<[SearchScope, string]>
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={scope === id}
              className={`search-scope ${scope === id ? 'active' : ''}`}
              onClick={() => setScope(id)}
            >
              {id === 'library' ? <Library size={13} /> : id === 'book' ? <BookOpen size={13} /> : <Search size={13} />}
              <span>{label}</span>
              {scope === id && trimmed && !searching && (
                <span className="search-scope-count">{hits.length}</span>
              )}
            </button>
          ))}
        </div>

        <div className="palette-list search-results" role="listbox" aria-label="Qidiruv natijalari">
          {trimmed.length === 0 && (
            <p className="palette-empty">
              So&apos;z yozing. <kbd>Ctrl+Shift+F</kbd> istalgan vaqtda ochadi.
            </p>
          )}
          {trimmed.length > 0 && trimmed.length < 2 && scope !== 'chapter' && (
            <p className="palette-empty">Qidirish uchun kamida 2 ta harf yozing.</p>
          )}
          {searchError && <p className="snapshot-error search-error">{searchError}</p>}
          {trimmed.length >= 1 && !searching && !searchError && hits.length === 0 &&
            !(trimmed.length < 2 && scope !== 'chapter') && (
              <p className="palette-empty">&ldquo;{trimmed}&rdquo; bo&apos;yicha hech narsa topilmadi.</p>
            )}
          {Array.from(grouped.entries()).map(([label, bucket]) => (
            <div key={label} className="palette-group">
              <div className="palette-group-title">{label}</div>
              {bucket.map(({ hit, order }) => (
                <button
                  key={hit.key}
                  type="button"
                  role="option"
                  aria-selected={order === safeIndex}
                  className={`search-hit ${order === safeIndex ? 'active' : ''}`}
                  onMouseEnter={() => setIndex(order)}
                  onClick={() => activate(hit)}
                >
                  <span className="search-hit-line">{hit.lineNumber}</span>
                  <span className="search-hit-text">
                    <Highlighted text={hit.snippet} query={trimmed} />
                  </span>
                </button>
              ))}
            </div>
          ))}
        </div>

        <footer className="palette-foot" aria-hidden>
          <span>
            <kbd>↑</kbd>
            <kbd>↓</kbd> tanlash
          </span>
          <span>
            <kbd>Enter</kbd> ochish
          </span>
          <span>
            <kbd>Esc</kbd> yopish
          </span>
        </footer>
      </section>
    </div>
  );
}
