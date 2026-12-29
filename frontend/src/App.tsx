import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Minimize2 } from 'lucide-react';
import { BookModal } from './components/BookModal';
import { BootScreen } from './components/BootScreen';
import { CodeView } from './components/CodeView';
import { LibraryView } from './components/LibraryView';
import { ReaderView } from './components/ReaderView';
import { SettingsModal } from './components/SettingsModal';
import { StudioView, type StudioRevealRequest } from './components/StudioView';
import { TitleBar } from './components/TitleBar';
import { bridge } from './lib/bridge';
import type {
  AppMode,
  AppSettings,
  BookMetadata,
  BookStatus,
  BookSummary,
  CoverTheme,
  LibraryStatePayload,
  ThemeMode,
  WallpaperItem
} from './types/book';

export function App() {
  const [libraryState, setLibraryState] = useState<LibraryStatePayload | null>(null);
  const [mode, setMode] = useState<AppMode>('library');
  const [activeBookId, setActiveBookId] = useState<string | null>(null);
  const [targetChapter, setTargetChapter] = useState<string | null>(null);
  const [revealRequest, setRevealRequest] = useState<StudioRevealRequest | null>(null);
  const [zenMode, setZenMode] = useState(false);
  const [isMaximized, setIsMaximized] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [bookModalTarget, setBookModalTarget] = useState<{
    open: boolean;
    meta?: BookMetadata | null;
  }>({ open: false });
  const [bootMinDone, setBootMinDone] = useState(false);
  const [bootGone, setBootGone] = useState(false);

  useEffect(() => {
    // Outside the desktop host there is no acrylic window, so the browser
    // preview paints its own opaque paper background instead of showing grey.
    document.documentElement.dataset.host = bridge.isDesktopHost ? 'desktop' : 'browser';
    let mounted = true;
    void bridge.getLibraryState().then((state) => {
      if (!mounted) return;
      setLibraryState(state);
      if (state.settings.lastBookId && state.books.some((b) => b.meta.id === state.settings.lastBookId)) {
        setActiveBookId(state.settings.lastBookId);
      } else if (state.books[0]) {
        setActiveBookId(state.books[0].meta.id);
      }
      void bridge.applyAppearance(state.settings.theme, state.settings.backdropMode);
    });

    void bridge.getWindowState().then((st) => {
      if (mounted && st) setIsMaximized(st.isMaximized);
    });

    const offClose = bridge.onEvent('window:closeRequested', () => {
      if (modeRef.current === 'studio' || modeRef.current === 'code') {
        window.dispatchEvent(new Event('studio:flush-and-close'));
      } else {
        void bridge.close(true);
      }
    });

    const off = bridge.onEvent('window:state', (data) => {
      const rec = data as { isMaximized?: boolean } | null;
      if (rec && typeof rec.isMaximized === 'boolean') {
        setIsMaximized(rec.isMaximized);
      }
    });

    return () => {
      mounted = false;
      off();
      offClose();
    };
  }, []);

  useEffect(() => {
    const id = window.setTimeout(() => setBootMinDone(true), 1450);
    return () => window.clearTimeout(id);
  }, []);

  const modeRef = useRef(mode);
  modeRef.current = mode;

  const settings = libraryState?.settings;
  const books = libraryState?.books ?? [];
  const bootReady = Boolean(libraryState && libraryState.settings) && bootMinDone;

  useEffect(() => {
    if (!bootReady) return;
    const id = window.setTimeout(() => setBootGone(true), 560);
    return () => window.clearTimeout(id);
  }, [bootReady]);

  const activeBook = useMemo(
    () => books.find((b) => b.meta.id === activeBookId) ?? null,
    [books, activeBookId]
  );

  // Sync theme attributes to root element
  useEffect(() => {
    if (!settings) return;
    document.documentElement.setAttribute('data-theme', settings.theme);
    document.documentElement.setAttribute('data-backdrop', settings.backdropMode);
    document.documentElement.style.setProperty('--glass-opacity', String(settings.glassOpacity ?? 0.42));
    const safeWallpaperUrl = (settings.activeWallpaperUrl ?? '').replace(/[\"\\\\]/g, '');
    document.documentElement.style.setProperty('--wallpaper-image', safeWallpaperUrl ? `url(\"${safeWallpaperUrl}\")` : 'none');
    document.documentElement.style.setProperty('--wallpaper-blur', `${settings.wallpaperBlur ?? 8}px`);
    document.documentElement.style.setProperty('--wallpaper-dim', String(settings.wallpaperDim ?? 0.22));
    document.documentElement.style.setProperty('--wallpaper-fit', settings.wallpaperFit === 'contain' ? 'contain' : 'cover');
    document.documentElement.dataset.wallpaper = safeWallpaperUrl ? 'on' : 'off';
    const selectedFont = (settings.customFontFamily ?? '').replace(/[\\'\";]/g, '');
    document.documentElement.style.setProperty('--custom-font-family', selectedFont ? `\"${selectedFont}\", sans-serif` : 'inherit');
    const fontFaces = (libraryState?.customFonts ?? []).map((font) => `@font-face{font-family:'${font.name.replace(/[\\'\";]/g, '')}';src:url('${font.url}')}`).join('\n');
    let fontStyle = document.getElementById('studio-custom-fonts') as HTMLStyleElement | null;
    if (!fontStyle) { fontStyle = document.createElement('style'); fontStyle.id = 'studio-custom-fonts'; document.head.appendChild(fontStyle); }
    fontStyle.textContent = fontFaces;
  }, [settings?.theme, settings?.backdropMode, settings?.glassOpacity, settings?.activeWallpaperUrl, settings?.wallpaperBlur, settings?.wallpaperDim, settings?.wallpaperFit, libraryState?.customFonts, settings?.customFontFamily]);

  // Global keyboard shortcuts (Ctrl+E switch mode, F11 Zen, Esc exit Zen/Modals)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'F11') {
        e.preventDefault();
        if (mode !== 'library') setZenMode((v) => !v);
        return;
      }
      if (e.key === 'Escape') {
        if (showSettings) {
          setShowSettings(false);
          return;
        }
        if (bookModalTarget.open) {
          setBookModalTarget({ open: false });
          return;
        }
        if (zenMode) {
          setZenMode(false);
        }
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'e') {
        if (!activeBook) return;
        e.preventDefault();
        setMode((prev) => (prev === 'studio' ? 'reader' : 'studio'));
      }
    };

    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [mode, zenMode, activeBook, showSettings, bookModalTarget.open]);

  const handleUpdateSettings = useCallback(async (next: AppSettings) => {
    setLibraryState((prev) => (prev ? { ...prev, settings: next } : prev));
    const saved = await bridge.updateSettings(next);
    setLibraryState((prev) => (prev ? { ...prev, settings: saved } : prev));
  }, []);

  const settingsRef = useRef<AppSettings | null>(null);
  settingsRef.current = settings ?? null;
  const bingStartedRef = useRef(false);

  // Fetch Bing wallpapers quietly on launch and rotate to today's image when auto mode is on.
  const syncBing = useCallback(async (force: boolean): Promise<boolean> => {
    if (!bridge.isDesktopHost) return false;
    try {
      const wallpapers = await bridge.syncBingWallpapers(force);
      setLibraryState((prev) => (prev ? { ...prev, wallpapers } : prev));
      const cur = settingsRef.current;
      if (cur && cur.bingAutoDaily !== false) {
        const bing = wallpapers.filter((w) => w.source === 'bing');
        if (bing.length > 0) {
          const todayKey = new Date().toISOString().slice(0, 10).replace(/-/g, '');
          const newest = [todayKey, ...bing.map((w) => String(w.id).replace(/^bing-/, ''))].sort().reverse()[0];
          const pick: WallpaperItem | undefined =
            wallpapers.find((w) => w.id === `bing-${todayKey}`) ??
            bing.find((w) => w.id === `bing-${newest}`) ??
            bing[0];
          if (pick && (cur.activeWallpaperId !== pick.id || cur.activeWallpaperUrl !== pick.url)) {
            const next = { ...cur, activeWallpaperId: pick.id, activeWallpaperUrl: pick.url, backgroundSource: pick.source };
            settingsRef.current = next;
            setLibraryState((prev) => (prev ? { ...prev, settings: next } : prev));
            const saved = await bridge.updateSettings(next);
            setLibraryState((prev) => (prev ? { ...prev, settings: saved } : prev));
          }
        }
      }
      return true;
    } catch {
      // Offline or Bing unreachable: keep the cached wallpapers.
      return !force;
    }
  }, []);

  useEffect(() => {
    if (!libraryState || !settings || bingStartedRef.current) return;
    bingStartedRef.current = true;
    if (!bridge.isDesktopHost) return;
    void syncBing(false);
    const id = window.setInterval(() => void syncBing(false), 4 * 60 * 60 * 1000);
    return () => window.clearInterval(id);
  }, [libraryState, settings, syncBing]);

  const handleImportWallpaper = useCallback(async () => {
    const wallpaper = await bridge.importWallpaper();
    if (wallpaper) setLibraryState((prev) => (prev ? { ...prev, wallpapers: [wallpaper, ...(prev.wallpapers ?? [])] } : prev));
  }, []);

  const handleDeleteWallpaper = useCallback(
    async (wallpaperId: string) => {
      const wallpapers = await bridge.deleteWallpaper(wallpaperId);
      setLibraryState((prev) => (prev ? { ...prev, wallpapers } : prev));
      const cur = settingsRef.current;
      if (cur && cur.activeWallpaperId === wallpaperId) {
        await handleUpdateSettings({ ...cur, activeWallpaperId: null, activeWallpaperUrl: null, backgroundSource: 'desktop' });
      }
    },
    [handleUpdateSettings]
  );

  const handleImportFont = useCallback(async () => {
    const font = await bridge.importFont();
    if (font) setLibraryState((prev) => (prev ? { ...prev, customFonts: [...(prev.customFonts ?? []), font] } : prev));
  }, []);

  const handleDeleteFont = useCallback(async (fontId: string) => {
    const customFonts = await bridge.deleteFont(fontId);
    setLibraryState((prev) => (prev ? { ...prev, customFonts } : prev));
  }, []);

  const handleThemeChange = useCallback(
    (theme: ThemeMode) => {
      if (!settings) return;
      void handleUpdateSettings({ ...settings, theme });
    },
    [settings, handleUpdateSettings]
  );

  const handleUpdateBook = useCallback((updatedBook: BookSummary) => {
    setLibraryState((prev) => {
      if (!prev) return prev;
      const exists = prev.books.some((b) => b.meta.id === updatedBook.meta.id);
      const nextBooks = exists
        ? prev.books.map((b) => (b.meta.id === updatedBook.meta.id ? updatedBook : b))
        : [updatedBook, ...prev.books];
      return { ...prev, books: nextBooks };
    });
  }, []);

  const handleUpdateBookMeta = useCallback(
    async (meta: BookMetadata) => {
      const updated = await bridge.updateBookMeta(meta);
      handleUpdateBook(updated);
    },
    [handleUpdateBook]
  );

  const handleOpenSearchResult = useCallback(
    (bookId: string, chapterFile: string, lineNumber: number, query: string) => {
      setActiveBookId(bookId);
      setTargetChapter(chapterFile);
      setMode('studio');
      setRevealRequest({ key: Date.now(), bookId, chapterFile, query, lineNumber });
      if (settings && settings.lastBookId !== bookId) {
        void handleUpdateSettings({ ...settings, lastBookId: bookId });
      }
    },
    [settings, handleUpdateSettings]
  );

  const handleRevealDone = useCallback(() => setRevealRequest(null), []);

  const openBook = useCallback(
    (bookId: string, nextMode: AppMode, chapter?: string | null) => {
      setActiveBookId(bookId);
      setTargetChapter(chapter ?? null);
      setRevealRequest(null);
      setMode(nextMode);
      if (settings && settings.lastBookId !== bookId) {
        void handleUpdateSettings({ ...settings, lastBookId: bookId });
      }
    },
    [settings, handleUpdateSettings]
  );

  const handleCreateOrEditBook = async (form: {
    title: string;
    subtitle: string;
    author: string;
    description: string;
    coverTheme: CoverTheme;
    status: BookStatus;
  }) => {
    if (bookModalTarget.meta) {
      const updated = await bridge.updateBookMeta({
        ...bookModalTarget.meta,
        title: form.title,
        subtitle: form.subtitle,
        author: form.author,
        description: form.description,
        coverTheme: form.coverTheme,
        status: form.status
      });
      handleUpdateBook(updated);
      return;
    }

    const created = await bridge.createBook({
      title: form.title,
      subtitle: form.subtitle,
      author: form.author,
      description: form.description,
      coverTheme: form.coverTheme
    });
    handleUpdateBook(created);
    openBook(created.meta.id, 'studio', created.chapters[0]?.fileName ?? null);
  };

  const handleDeleteBook = async (bookId: string) => {
    await bridge.deleteBook(bookId);
    setLibraryState((prev) => {
      if (!prev) return prev;
      return { ...prev, books: prev.books.filter((b) => b.meta.id !== bookId) };
    });
    if (activeBookId === bookId) {
      setActiveBookId(null);
      setMode('library');
    }
  };

  const handleImportFiles = async () => {
    const imported = await bridge.importFiles();
    if (imported) {
      handleUpdateBook(imported);
      openBook(imported.meta.id, 'reader', imported.chapters[0]?.fileName ?? null);
    }
  };

  const handlePickFolder = async () => {
    const nextState = await bridge.pickFolder();
    if (nextState) {
      setLibraryState(nextState);
      setActiveBookId(nextState.books[0]?.meta.id ?? null);
      setMode('library');
    }
  };

  const handleMaximizeToggle = async () => {
    const res = await bridge.maximizeToggle();
    if (res) setIsMaximized(res.isMaximized);
  };

  if (!libraryState || !settings) {
    return <BootScreen leaving={false} />;
  }

  return (
    <>
      <div className={`app-shell backdrop-${settings.backdropMode} ${zenMode ? 'zen-active' : ''} booted`}>
        <div className="ambient" aria-hidden>
          <span className="ambient-orb orb-a" />
          <span className="ambient-orb orb-b" />
          <span className="ambient-orb orb-c" />
          <span className="ambient-grain" />
        </div>
      {!zenMode && (
        <TitleBar
          mode={mode}
          onModeChange={(next) => {
            if (next !== 'library' && next !== 'code' && !activeBook) return;
            setTargetChapter(null);
            setMode(next);
          }}
          activeBook={activeBook}
          theme={settings.theme}
          onThemeChange={handleThemeChange}
          zenMode={zenMode}
          onToggleZen={() => setZenMode((v) => !v)}
          onOpenSettings={() => setShowSettings(true)}
          isMaximized={isMaximized}
          onMaximizeToggle={() => void handleMaximizeToggle()}
        />
      )}

      {zenMode && (
        <button
          type="button"
          className="zen-exit-pill glass-panel"
          onClick={() => setZenMode(false)}
          title="Fokus rejimidan chiqish (Esc / F11)"
        >
          <Minimize2 size={13} />
          <span>Zen chiqish (Esc)</span>
        </button>
      )}

      <main className="app-content view-enter" key={`${mode}:${activeBookId ?? 'none'}`}>
        {mode === 'library' && (
          <LibraryView
            books={books}
            libraryPath={settings.libraryPath}
            onOpenReader={(id) => openBook(id, 'reader')}
            onOpenStudio={(id) => openBook(id, 'studio')}
            onNewBook={() => setBookModalTarget({ open: true, meta: null })}
            onEditBook={(b) => setBookModalTarget({ open: true, meta: b.meta })}
            onDeleteBook={handleDeleteBook}
            onImportFiles={handleImportFiles}
            onPickFolder={handlePickFolder}
          />
        )}

        {mode === 'reader' && activeBook && (
          <ReaderView
            book={activeBook}
            settings={settings}
            zenMode={zenMode}
            initialChapter={targetChapter}
            onUpdateSettings={handleUpdateSettings}
            onUpdateBookMeta={handleUpdateBookMeta}
            onSwitchToStudio={(ch) => {
              setTargetChapter(ch);
              setMode('studio');
            }}
          />
        )}

        {mode === 'code' && <CodeView theme={settings.theme} zenMode={zenMode} />}

        {mode === 'studio' && activeBook && (
          <StudioView
            book={activeBook}
            books={books}
            settings={settings}
            zenMode={zenMode}
            initialChapter={targetChapter}
            revealRequest={revealRequest}
            onRevealDone={handleRevealDone}
            onBookUpdated={handleUpdateBook}
            onUpdateBookMeta={handleUpdateBookMeta}
            onSwitchToReader={(ch) => {
              setTargetChapter(ch);
              setMode('reader');
            }}
            onOpenOtherBook={handleOpenSearchResult}
          />
        )}
      </main>

      {bookModalTarget.open && (
        <BookModal
          existingMeta={bookModalTarget.meta}
          onClose={() => setBookModalTarget({ open: false })}
          onSave={handleCreateOrEditBook}
        />
      )}

      {showSettings && (
        <SettingsModal
          settings={settings}
          wallpapers={libraryState.wallpapers ?? []}
          systemFonts={libraryState.systemFonts ?? []}
          customFonts={libraryState.customFonts ?? []}
          onImportFont={handleImportFont}
          onDeleteFont={handleDeleteFont}
          osPlatform={libraryState.osPlatform}
          onSyncWallpapers={() => syncBing(true)}
          onImportWallpaper={handleImportWallpaper}
          onDeleteWallpaper={handleDeleteWallpaper}
          onUpdateSettings={handleUpdateSettings}
          onPickFolder={handlePickFolder}
          onClose={() => setShowSettings(false)}
        />
      )}
      </div>
      {!bootGone && <BootScreen leaving={bootReady} />}
    </>
  );
}
