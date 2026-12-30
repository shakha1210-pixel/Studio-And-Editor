import { useMemo, useState } from 'react';
import {
  BookOpen,
  Cloud,
  Feather,
  FilePlus2,
  FolderOpen,
  Pencil,
  Plus,
  Search,
  Trash2
} from 'lucide-react';
import { bridge } from '../lib/bridge';
import { estimateReadingMinutes } from '../lib/markdown';
import type { BookStatus, BookSummary } from '../types/book';
import { BrandMark } from './BrandMark';

interface LibraryViewProps {
  books: BookSummary[];
  libraryPath: string;
  onOpenReader: (bookId: string) => void;
  onOpenStudio: (bookId: string) => void;
  onNewBook: () => void;
  onEditBook: (book: BookSummary) => void;
  onDeleteBook: (bookId: string) => Promise<void>;
  onImportFiles: () => Promise<void>;
  onPickFolder: () => Promise<void>;
}

const STATUS_LABELS: Record<BookStatus, string> = {
  draft: 'Qoralama',
  reading: "O'qilmoqda",
  published: 'Tayyor'
};

export function LibraryView({
  books,
  libraryPath,
  onOpenReader,
  onOpenStudio,
  onNewBook,
  onEditBook,
  onDeleteBook,
  onImportFiles,
  onPickFolder
}: LibraryViewProps) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<'all' | BookStatus>('all');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const filteredBooks = useMemo(() => {
    const q = query.trim().toLowerCase();
    return books.filter((b) => {
      if (filter !== 'all' && b.meta.status !== filter) return false;
      if (!q) return true;
      return (
        b.meta.title.toLowerCase().includes(q) ||
        b.meta.author.toLowerCase().includes(q) ||
        b.meta.subtitle.toLowerCase().includes(q) ||
        b.meta.description.toLowerCase().includes(q)
      );
    });
  }, [books, query, filter]);

  const totalWords = useMemo(
    () => books.reduce((sum, b) => sum + b.totalWords, 0),
    [books]
  );

  return (
    <div className="library-view">
      <div className="library-hero">
        <div className="hero-copy">
          <span className="hero-eyebrow">Shaxsiy kutubxona</span>
          <h1>Kutubxonangiz</h1>
          <p className="hero-subtitle">
            <span>{books.length} ta kitob</span>
            <span className="dot">•</span>
            <span>{totalWords.toLocaleString('uz-UZ')} so&apos;z</span>
            <span className="dot">•</span>
            <button
              type="button"
              className="path-pill"
              onClick={() => void (bridge.isDesktopHost ? onPickFolder() : undefined)}
              title="Kutubxona papkasini o'zgartirish"
            >
              <FolderOpen size={13} />
              <span>{libraryPath}</span>
            </button>
          </p>
        </div>

        <div className="hero-actions">
          <div className="sync-chip" title="Keyingi bosqichda online variantlar ulanadi">
            <Cloud size={14} />
            <span>Lokal MD • Online sync tayyor</span>
          </div>
          {bridge.isDesktopHost && (
            <button type="button" className="btn-secondary" onClick={() => void onImportFiles()}>
              <FilePlus2 size={15} />
              <span>MD fayl ochish</span>
            </button>
          )}
          <button type="button" className="btn-primary" onClick={onNewBook}>
            <Plus size={16} />
            <span>Yangi kitob</span>
          </button>
        </div>
      </div>

      <div className="library-controls">
        <div className="search-box">
          <Search size={15} />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Kitob nomi, muallif yoki tavsif bo'yicha qidirish..."
          />
        </div>

        <div className="filter-pills">
          {(
            [
              ['all', 'Barchasi'],
              ['reading', "O'qilmoqda"],
              ['draft', 'Qoralama'],
              ['published', 'Tayyor']
            ] as Array<['all' | BookStatus, string]>
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              className={`filter-pill ${filter === id ? 'active' : ''}`}
              onClick={() => setFilter(id)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {filteredBooks.length === 0 ? (
        <div className="empty-state glass-card">
          <BrandMark size={62} />
          <h3>{books.length === 0 ? "Kutubxona hozircha bo'sh" : 'Hech narsa topilmadi'}</h3>
          <p>
            {books.length === 0
              ? "Yangi kitob yarating yoki kompyuteringizdagi tayyor .md fayllarni oching."
              : "Qidiruv so'zini yoki filtrni o'zgartirib ko'ring."}
          </p>
          {books.length === 0 && (
            <button type="button" className="btn-primary" onClick={onNewBook}>
              <Plus size={16} />
              <span>Birinchi kitobni boshlash</span>
            </button>
          )}
        </div>
      ) : (
        <div className="books-grid">
          {filteredBooks.map((book, cardIndex) => {
            const readMinutes = estimateReadingMinutes(book.totalWords);
            const chapterIndex = book.meta.lastReadChapter
              ? Math.max(
                  0,
                  book.chapters.findIndex((c) => c.fileName === book.meta.lastReadChapter)
                )
              : 0;
            const totalCh = Math.max(1, book.chapters.length);
            const progressPct =
              book.chapters.length === 0
                ? 0
                : Math.round(((chapterIndex + book.meta.lastScrollRatio) / totalCh) * 100);
            const isConfirming = confirmDeleteId === book.meta.id;

            return (
              <article
                key={book.meta.id}
                className="book-card glass-card"
                style={{ animationDelay: `${Math.min(cardIndex, 9) * 55}ms` }}
              >
                <div className="book-stage">
                  <div className="book-3d">
                    <div className="book-pages" aria-hidden="true" />
                    <div
                      className={`book-cover cover-${book.meta.coverTheme || 'sage'}`}
                      onClick={() => onOpenReader(book.meta.id)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') onOpenReader(book.meta.id);
                      }}
                    >
                      <div className="book-spine" />
                      <div className="cover-top">
                        <span className="status-badge">
                          {STATUS_LABELS[book.meta.status] ?? 'Qoralama'}
                        </span>
                        <span className="cover-words">{book.chapters.length} bob</span>
                      </div>
                      <div className="cover-center">
                        <h3>{book.meta.title}</h3>
                        {book.meta.subtitle && <p>{book.meta.subtitle}</p>}
                      </div>
                      <div className="cover-bottom">
                        <span>{book.meta.author || 'Muallif'}</span>
                        <span>~{readMinutes} daq</span>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="book-card-body">
                  {book.meta.description && (
                    <p className="book-desc">{book.meta.description}</p>
                  )}

                  <div className="book-progress-row">
                    <div className="progress-track">
                      <div className="progress-fill" style={{ width: `${progressPct}%` }} />
                    </div>
                    <span className="progress-label">{progressPct}%</span>
                  </div>

                  <div className="book-card-actions">
                    <button
                      type="button"
                      className="btn-soft flex-1"
                      onClick={() => onOpenReader(book.meta.id)}
                    >
                      <BookOpen size={14} />
                      <span>O&apos;qish</span>
                    </button>
                    <button
                      type="button"
                      className="btn-soft flex-1"
                      onClick={() => onOpenStudio(book.meta.id)}
                    >
                      <Feather size={14} />
                      <span>Studio</span>
                    </button>
                    <button
                      type="button"
                      className="icon-btn"
                      onClick={() => onEditBook(book)}
                      title="Kitob ma'lumotlari"
                    >
                      <Pencil size={14} />
                    </button>
                    {isConfirming ? (
                      <button
                        type="button"
                        className="btn-danger-sm"
                        onClick={() => {
                          setConfirmDeleteId(null);
                          void onDeleteBook(book.meta.id);
                        }}
                      >
                        O&apos;chirish?
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="icon-btn"
                        onClick={() => setConfirmDeleteId(book.meta.id)}
                        title="O'chirish"
                      >
                        <Trash2 size={14} />
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
