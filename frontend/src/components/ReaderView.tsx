import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bookmark,
  BookmarkPlus,
  ChevronLeft,
  ChevronRight,
  Feather,
  List,
  MessageSquareText,
  Minus,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Trash2,
  Type
} from 'lucide-react';
import { bridge } from '../lib/bridge';
import {
  countWords,
  estimateReadingMinutes,
  extractTocHeadings,
  renderMarkdown
} from '../lib/markdown';
import type {
  AppSettings,
  BookmarkItem,
  BookMetadata,
  BookSummary,
  ColumnWidthChoice,
  FontFamilyChoice,
  ThemeMode
} from '../types/book';

interface ReaderViewProps {
  book: BookSummary;
  settings: AppSettings;
  zenMode: boolean;
  onUpdateSettings: (next: AppSettings) => Promise<void>;
  onUpdateBookMeta: (meta: BookMetadata) => Promise<void>;
  onSwitchToStudio: (chapterFile: string) => void;
  initialChapter?: string | null;
}

export function ReaderView({
  book,
  settings,
  zenMode,
  onUpdateSettings,
  onUpdateBookMeta,
  onSwitchToStudio,
  initialChapter
}: ReaderViewProps) {
  const defaultChapter =
    initialChapter ||
    book.meta.lastReadChapter ||
    book.chapters[0]?.fileName ||
    '';

  const [activeChapter, setActiveChapter] = useState(defaultChapter);
  const [content, setContent] = useState('');
  const [loading, setLoading] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(true);
  const [drawerTab, setDrawerTab] = useState<'toc' | 'bookmarks' | 'notes'>('toc');
  const [typoOpen, setTypoOpen] = useState(false);
  const [bookmarkOpen, setBookmarkOpen] = useState(false);
  const [bookmarkNote, setBookmarkNote] = useState('');
  const [scrollRatio, setScrollRatio] = useState(book.meta.lastScrollRatio || 0);

  const scrollRef = useRef<HTMLDivElement>(null);
  const pendingScrollRatioRef = useRef<number | null>(book.meta.lastScrollRatio || 0);
  const saveScrollTimerRef = useRef<number | null>(null);
  const latestMetaRef = useRef(book.meta);
  const pendingNoteQuoteRef = useRef<string | null>(null);
  latestMetaRef.current = book.meta;

  useEffect(() => {
    const next =
      initialChapter ||
      book.meta.lastReadChapter ||
      book.chapters[0]?.fileName ||
      '';
    setActiveChapter(next);
    pendingScrollRatioRef.current =
      next === book.meta.lastReadChapter ? book.meta.lastScrollRatio || 0 : 0;
  }, [book.meta.id]);

  useEffect(() => {
    if (!activeChapter && book.chapters[0]?.fileName) {
      setActiveChapter(book.chapters[0].fileName);
    }
  }, [activeChapter, book.chapters]);

  useEffect(() => {
    if (!activeChapter) {
      setContent('');
      return;
    }
    let cancelled = false;
    setLoading(true);
    void bridge
      .readChapter(book.meta.id, activeChapter)
      .then((res) => {
        if (!cancelled) {
          setContent(res.content);
          setLoading(false);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setContent('');
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [book.meta.id, activeChapter]);

  // Restore scroll once chapter content renders
  useEffect(() => {
    if (loading || !scrollRef.current) return;
    const targetRatio = pendingScrollRatioRef.current;
    if (targetRatio === null) return;
    pendingScrollRatioRef.current = null;

    requestAnimationFrame(() => {
      const el = scrollRef.current;
      if (!el) return;
      const maxScroll = Math.max(0, el.scrollHeight - el.clientHeight);
      el.scrollTop = maxScroll * targetRatio;
      setScrollRatio(targetRatio);
    });
  }, [loading, content]);

  useEffect(() => {
    return () => {
      if (saveScrollTimerRef.current) {
        window.clearTimeout(saveScrollTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (loading || !pendingNoteQuoteRef.current || !scrollRef.current) return;
    const quote = pendingNoteQuoteRef.current;
    pendingNoteQuoteRef.current = null;

    // Run after the scroll-position restoration effect so note navigation wins.
    requestAnimationFrame(() => {
      const container = scrollRef.current;
      const root = container?.querySelector('.markdown-prose');
      if (!root) return;
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      let node: Node | null;
      while ((node = walker.nextNode())) {
        const value = node.textContent ?? '';
        const index = value.indexOf(quote);
        if (index < 0) continue;
        const range = document.createRange();
        range.setStart(node, index);
        range.setEnd(node, index + quote.length);
        const selection = window.getSelection();
        selection?.removeAllRanges();
        selection?.addRange(range);
        const block = node.parentElement?.closest('p, li, blockquote, h1, h2, h3') ?? node.parentElement;
        block?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        break;
      }
    });
  }, [loading, content]);
  const renderedHtml = useMemo(() => renderMarkdown(content), [content]);
  const tocHeadings = useMemo(() => extractTocHeadings(content), [content]);
  const words = useMemo(() => countWords(content), [content]);
  const readMinutes = useMemo(() => estimateReadingMinutes(words), [words]);

  const currentIdx = book.chapters.findIndex((c) => c.fileName === activeChapter);
  const prevChapter = currentIdx > 0 ? book.chapters[currentIdx - 1] : null;
  const nextChapter =
    currentIdx >= 0 && currentIdx < book.chapters.length - 1
      ? book.chapters[currentIdx + 1]
      : null;

  const activeChapterTitle =
    book.chapters[currentIdx]?.title ?? activeChapter;

  const handleSelectChapter = useCallback(
    (chapterFile: string, targetScroll = 0) => {
      pendingScrollRatioRef.current = targetScroll;
      setActiveChapter(chapterFile);
      setScrollRatio(targetScroll);
      void onUpdateBookMeta({
        ...latestMetaRef.current,
        lastReadChapter: chapterFile,
        lastScrollRatio: targetScroll
      });
    },
    [onUpdateBookMeta]
  );

  const handleScroll = () => {
    const el = scrollRef.current;
    if (!el || !activeChapter) return;
    const maxScroll = Math.max(1, el.scrollHeight - el.clientHeight);
    const ratio = Math.min(1, Math.max(0, el.scrollTop / maxScroll));
    setScrollRatio(ratio);

    if (saveScrollTimerRef.current) {
      window.clearTimeout(saveScrollTimerRef.current);
    }
    saveScrollTimerRef.current = window.setTimeout(() => {
      void onUpdateBookMeta({
        ...latestMetaRef.current,
        lastReadChapter: activeChapter,
        lastScrollRatio: Number(ratio.toFixed(4))
      });
    }, 550);
  };

  const scrollToHeading = (headingId: string) => {
    const el = scrollRef.current?.querySelector(`#${CSS.escape(headingId)}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const handleAddBookmark = async () => {
    if (!activeChapter) return;
    const item: BookmarkItem = {
      id: `${Date.now().toString(36)}`,
      chapterFile: activeChapter,
      chapterTitle: activeChapterTitle,
      note: bookmarkNote.trim(),
      scrollRatio: Number(scrollRatio.toFixed(4)),
      createdAt: new Date().toISOString()
    };
    await onUpdateBookMeta({
      ...book.meta,
      bookmarks: [item, ...(book.meta.bookmarks ?? [])]
    });
    setBookmarkNote('');
    setBookmarkOpen(false);
    setDrawerOpen(true);
    setDrawerTab('bookmarks');
  };

  const handleRemoveBookmark = async (id: string) => {
    await onUpdateBookMeta({
      ...book.meta,
      bookmarks: (book.meta.bookmarks ?? []).filter((b) => b.id !== id)
    });
  };

  const updateSetting = (patch: Partial<AppSettings>) => {
    void onUpdateSettings({ ...settings, ...patch });
  };

  return (
    <div className="reader-shell">
      {!zenMode && drawerOpen && (
        <aside className="reader-drawer glass-sidebar">
          <div className="drawer-tabs drawer-tabs-three">
            <button type="button" className={drawerTab === 'toc' ? 'active' : ''} onClick={() => setDrawerTab('toc')}>
              <List size={14} /><span>Mundarija</span>
            </button>
            <button type="button" className={drawerTab === 'bookmarks' ? 'active' : ''} onClick={() => setDrawerTab('bookmarks')}>
              <Bookmark size={14} /><span>Xatcho&apos;p ({book.meta.bookmarks?.length ?? 0})</span>
            </button>
            <button type="button" className={drawerTab === 'notes' ? 'active' : ''} onClick={() => setDrawerTab('notes')}>
              <MessageSquareText size={14} /><span>Izohlar ({book.meta.editorNotes?.length ?? 0})</span>
            </button>
          </div>

          {drawerTab === 'toc' ? (
            <div className="drawer-list">
              {book.chapters.map((ch, idx) => {
                const isActive = ch.fileName === activeChapter;
                return (
                  <div key={ch.fileName} className="toc-group">
                    <button
                      type="button"
                      className={`toc-chapter-btn ${isActive ? 'active' : ''}`}
                      onClick={() => handleSelectChapter(ch.fileName, 0)}
                    >
                      <span className="toc-num">{idx + 1}.</span>
                      <span className="toc-title">{ch.title}</span>
                    </button>

                    {isActive && tocHeadings.length > 1 && (
                      <div className="toc-headings">
                        {tocHeadings.map((h) => (
                          <button
                            key={h.id}
                            type="button"
                            className={`toc-heading-btn level-${h.level}`}
                            onClick={() => scrollToHeading(h.id)}
                          >
                            {h.text}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          ) : drawerTab === 'bookmarks' ? (
            <div className="drawer-list">
              {!book.meta.bookmarks?.length ? (
                <div className="drawer-empty">
                  Hozircha xatcho&apos;plar yo&apos;q. Yuqoridagi xatcho&apos;p tugmasi orqali
                  muhim joylarni belgilang.
                </div>
              ) : (
                book.meta.bookmarks.map((bm) => (
                  <div key={bm.id} className="bookmark-item">
                    <button
                      type="button"
                      className="bookmark-jump"
                      onClick={() => {
                        if (bm.chapterFile === activeChapter && scrollRef.current) {
                          const max = Math.max(
                            0,
                            scrollRef.current.scrollHeight - scrollRef.current.clientHeight
                          );
                          scrollRef.current.scrollTo({
                            top: max * bm.scrollRatio,
                            behavior: 'smooth'
                          });
                        } else {
                          handleSelectChapter(bm.chapterFile, bm.scrollRatio);
                        }
                      }}
                    >
                      <div className="bookmark-ch">{bm.chapterTitle}</div>
                      {bm.note && <div className="bookmark-note">{bm.note}</div>}
                      <div className="bookmark-meta">
                        {Math.round(bm.scrollRatio * 100)}% pozitsiya
                      </div>
                    </button>
                    <button
                      type="button"
                      className="icon-btn"
                      onClick={() => void handleRemoveBookmark(bm.id)}
                      title="O'chirish"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                ))
              )}
            </div>
          ) : (
            <div className="drawer-list">
              {!book.meta.editorNotes?.length ? (
                <div className="drawer-empty">Hozircha tahririy izohlar yo&apos;q. Studio rejimida matndan parcha belgilang va izoh qo&apos;shing.</div>
              ) : (
                [...book.meta.editorNotes].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map((note) => {
                  const chapter = book.chapters.find((item) => item.fileName === note.chapterFile);
                  const isCurrent = note.chapterFile === activeChapter;
                  return (
                    <button type="button" key={note.id} className="reader-editor-note" onClick={() => {
                      if (!isCurrent) {
                        pendingNoteQuoteRef.current = note.quote;
                        handleSelectChapter(note.chapterFile, 0);
                      } else {
                        pendingNoteQuoteRef.current = null;
                        const root = scrollRef.current?.querySelector('.markdown-prose');
                        if (!root) return;
                        const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
                        let node: Node | null;
                        while ((node = walker.nextNode())) {
                          const value = node.textContent ?? '';
                          const index = value.indexOf(note.quote);
                          if (index < 0) continue;
                          const range = document.createRange();
                          range.setStart(node, index);
                          range.setEnd(node, index + note.quote.length);
                          const selection = window.getSelection();
                          selection?.removeAllRanges();
                          selection?.addRange(range);
                          (node.parentElement?.closest('p, li, blockquote, h1, h2, h3') ?? node.parentElement)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                          break;
                        }
                        pendingNoteQuoteRef.current = null;
                      }
                    }}>
                      <span className="reader-editor-note-chapter">{chapter?.title ?? note.chapterFile}</span>
                      <span className="reader-editor-note-quote">{note.quote}</span>
                      <span className="reader-editor-note-text">{note.text}</span>
                    </button>
                  );
                })
              )}
            </div>
          )}
        </aside>
      )}

      <div className="reader-main">
        <div className="reader-progress-bar">
          <div
            className="reader-progress-fill"
            style={{ width: `${Math.round(scrollRatio * 100)}%` }}
          />
        </div>

        <div className={`reader-toolbar ${zenMode ? 'reader-toolbar-zen' : ''}`}>
          <div className="reader-toolbar-left">
            {!zenMode && (
              <button
                type="button"
                className="icon-btn"
                onClick={() => setDrawerOpen((v) => !v)}
                title={drawerOpen ? 'Mundarijani yopish' : 'Mundarijani ochish'}
              >
                {drawerOpen ? <PanelLeftClose size={16} /> : <PanelLeftOpen size={16} />}
              </button>
            )}
            <div className="reader-chapter-meta">
              <span className="reader-chapter-name">{activeChapterTitle}</span>
              <span className="reader-read-time">
                {words} so&apos;z • ~{readMinutes} daq o&apos;qish
              </span>
            </div>
          </div>

          <div className="reader-toolbar-right">
            <div className="popover-anchor">
              <button
                type="button"
                className={`btn-soft btn-sm ${typoOpen ? 'active' : ''}`}
                onClick={() => {
                  setTypoOpen((v) => !v);
                  setBookmarkOpen(false);
                }}
                title="Shrift va sahifa sozlamalari"
              >
                <Type size={14} />
                <span>Aa</span>
              </button>

              {typoOpen && (
                <div className="floating-popover glass-panel">
                  <div className="pop-group">
                    <label>Mavzu</label>
                    <div className="segmented">
                      {(
                        [
                          ['light', 'Light'],
                          ['sepia', 'Sepia'],
                          ['dark', 'Dark']
                        ] as Array<[ThemeMode, string]>
                      ).map(([id, label]) => (
                        <button
                          key={id}
                          type="button"
                          className={settings.theme === id ? 'active' : ''}
                          onClick={() => updateSetting({ theme: id })}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="pop-group">
                    <label>Shrift</label>
                    <div className="segmented">
                      {(
                        [
                          ['serif', 'Serif'],
                          ['sans', 'Sans'],
                          ['mono', 'Mono']
                        ] as Array<[FontFamilyChoice, string]>
                      ).map(([id, label]) => (
                        <button
                          key={id}
                          type="button"
                          className={settings.fontFamily === id ? 'active' : ''}
                          onClick={() => updateSetting({ fontFamily: id })}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="pop-group">
                    <label>Shrift o&apos;lchami ({settings.fontSize}px)</label>
                    <div className="stepper">
                      <button
                        type="button"
                        onClick={() =>
                          updateSetting({ fontSize: Math.max(14, settings.fontSize - 1) })
                        }
                      >
                        <Minus size={14} />
                      </button>
                      <span>{settings.fontSize}px</span>
                      <button
                        type="button"
                        onClick={() =>
                          updateSetting({ fontSize: Math.min(28, settings.fontSize + 1) })
                        }
                      >
                        <Plus size={14} />
                      </button>
                    </div>
                  </div>

                  <div className="pop-group">
                    <label>Satr oralig&apos;i ({settings.lineHeight.toFixed(2)})</label>
                    <input
                      type="range"
                      min="1.45"
                      max="2.15"
                      step="0.05"
                      value={settings.lineHeight}
                      onChange={(e) =>
                        updateSetting({ lineHeight: parseFloat(e.target.value) })
                      }
                    />
                  </div>

                  <div className="pop-group">
                    <label>Sahifa kengligi</label>
                    <div className="segmented">
                      {(
                        [
                          ['narrow', 'Tor'],
                          ['medium', "O'rta"],
                          ['wide', 'Keng']
                        ] as Array<[ColumnWidthChoice, string]>
                      ).map(([id, label]) => (
                        <button
                          key={id}
                          type="button"
                          className={settings.columnWidth === id ? 'active' : ''}
                          onClick={() => updateSetting({ columnWidth: id })}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </div>

            <div className="popover-anchor">
              <button
                type="button"
                className={`btn-soft btn-sm ${bookmarkOpen ? 'active' : ''}`}
                onClick={() => {
                  setBookmarkOpen((v) => !v);
                  setTypoOpen(false);
                }}
                title="Shu joyga xatcho'p qo'yish"
              >
                <BookmarkPlus size={14} />
              </button>

              {bookmarkOpen && (
                <div className="floating-popover glass-panel">
                  <div className="pop-group">
                    <label>Xatcho&apos;p eslatmasi (ixtiyoriy)</label>
                    <input
                      type="text"
                      value={bookmarkNote}
                      onChange={(e) => setBookmarkNote(e.target.value)}
                      placeholder="Masalan: Muhim fikr..."
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') void handleAddBookmark();
                      }}
                      autoFocus
                    />
                  </div>
                  <button
                    type="button"
                    className="btn-primary btn-sm full-width"
                    onClick={() => void handleAddBookmark()}
                  >
                    Saqlash ({Math.round(scrollRatio * 100)}%)
                  </button>
                </div>
              )}
            </div>

            <button
              type="button"
              className="btn-soft btn-sm"
              onClick={() => onSwitchToStudio(activeChapter)}
              title="Studio rejimida tahrirlash (Ctrl+E)"
            >
              <Feather size={14} />
              <span>Tahrirlash</span>
            </button>
          </div>
        </div>

        <div
          ref={scrollRef}
          className="reader-scroll"
          onScroll={handleScroll}
          onClick={() => {
            if (typoOpen) setTypoOpen(false);
            if (bookmarkOpen) setBookmarkOpen(false);
          }}
        >
          <article
            className={`reader-paper ${settings.customFontFamily ? 'font-custom' : `font-${settings.fontFamily}`} width-${settings.columnWidth}`}
            style={{
              fontSize: `${settings.fontSize}px`,
              lineHeight: settings.lineHeight
            }}
          >
            {loading ? (
              <div className="reader-skeleton" role="status" aria-label="Sahifa ochilmoqda">
                <div className="skeleton skeleton-title" />
                <div className="skeleton skeleton-meta" />
                <div className="skeleton" />
                <div className="skeleton" />
                <div className="skeleton skeleton-short" />
                <div className="skeleton skeleton-subtitle" />
                <div className="skeleton" />
                <div className="skeleton" />
                <div className="skeleton skeleton-medium" />
                <div className="skeleton skeleton-short" />
              </div>
            ) : (
              <div
                className="markdown-prose"
                dangerouslySetInnerHTML={{ __html: renderedHtml }}
              />
            )}

            {!loading && (prevChapter || nextChapter) && (
              <footer className="chapter-nav-footer">
                {prevChapter ? (
                  <button
                    type="button"
                    className="chapter-nav-card"
                    onClick={() => handleSelectChapter(prevChapter.fileName, 0)}
                  >
                    <ChevronLeft size={16} />
                    <div>
                      <span className="nav-dir">Oldingi bob</span>
                      <strong>{prevChapter.title}</strong>
                    </div>
                  </button>
                ) : (
                  <div />
                )}

                {nextChapter && (
                  <button
                    type="button"
                    className="chapter-nav-card next"
                    onClick={() => handleSelectChapter(nextChapter.fileName, 0)}
                  >
                    <div>
                      <span className="nav-dir">Keyingi bob</span>
                      <strong>{nextChapter.title}</strong>
                    </div>
                    <ChevronRight size={16} />
                  </button>
                )}
              </footer>
            )}
          </article>
        </div>
      </div>
    </div>
  );
}
