import type {
  AppSettings,
  BookMetadata,
  BookSummary,
  ChapterSummary,
  ChapterSearchMatch,
  CodeFileInfo,
  LibraryStatePayload,
  WallpaperItem,
  CustomFontInfo
} from '../types/book';
import { countWords } from './markdown';
import { STARTER_CHAPTERS, STARTER_STATE } from './starterData';
import { CODE_STARTER_FILES } from './codeStarter';
import { validateCodeFileName, validateFolderName } from './codeFiles';

interface WebView2Host {
  postMessage(message: unknown): void;
  addEventListener(type: 'message', listener: (ev: MessageEvent) => void): void;
  removeEventListener(type: 'message', listener: (ev: MessageEvent) => void): void;
}

declare global {
  interface Window {
    chrome?: {
      webview?: WebView2Host;
    };
  }
}

export interface ChapterSnapshotInfo {
  id: string;
  createdAt: string;
  wordCount: number;
  preview: string;
}

interface PendingCall {
  resolve: (value: unknown) => void;
  reject: (err: Error) => void;
}

type EventHandler = (data: unknown) => void;

const STORAGE_KEY_STATE = 'mystudio_fallback_state_v1';
const STORAGE_KEY_CHAPTERS = 'mystudio_fallback_chapters_v1';
const STORAGE_KEY_SNAPSHOTS = 'mystudio_fallback_snapshots_v1';
const STORAGE_KEY_CODE = 'mystudio_fallback_code_v1';
const STORAGE_KEY_CODE_FOLDERS = 'mystudio_fallback_code_folders_v1';

class DesktopBridge {
  private pending = new Map<string, PendingCall>();
  private eventListeners = new Map<string, Set<EventHandler>>();
  private seq = 0;

  constructor() {
    const webview = window.chrome?.webview;
    if (webview) {
      webview.addEventListener('message', (ev) => {
        const msg = ev.data;
        if (!msg || typeof msg !== 'object') return;
        const record = msg as Record<string, unknown>;

        if (record.type === 'response' && typeof record.id === 'string') {
          const call = this.pending.get(record.id);
          if (!call) return;
          this.pending.delete(record.id);
          if (record.ok) {
            call.resolve(record.data);
          } else {
            call.reject(new Error(typeof record.error === 'string' ? record.error : 'Xatolik yuz berdi'));
          }
        } else if (record.type === 'event' && typeof record.name === 'string') {
          const listeners = this.eventListeners.get(record.name);
          listeners?.forEach((fn) => fn(record.data));
        }
      });
    }
  }

  public get isDesktopHost(): boolean {
    return Boolean(window.chrome?.webview);
  }

  public onEvent(name: string, handler: EventHandler): () => void {
    let set = this.eventListeners.get(name);
    if (!set) {
      set = new Set();
      this.eventListeners.set(name, set);
    }
    set.add(handler);
    return () => {
      set?.delete(handler);
    };
  }

  private callHost<T>(action: string, payload?: unknown): Promise<T> {
    const webview = window.chrome?.webview;
    if (!webview) {
      return this.callBrowserFallback<T>(action, payload);
    }

    const id = `req_${++this.seq}_${Date.now()}`;
    return new Promise<T>((resolve, reject) => {
      this.pending.set(id, {
        resolve: resolve as (v: unknown) => void,
        reject
      });
      webview.postMessage({ id, action, payload: payload ?? null });
    });
  }

  // Browser preview fallback so npm run dev works standalone too
  private loadFallback(): { state: LibraryStatePayload; chapters: Record<string, Record<string, string>> } {
    const rawState = localStorage.getItem(STORAGE_KEY_STATE);
    const rawChapters = localStorage.getItem(STORAGE_KEY_CHAPTERS);
    const state: LibraryStatePayload = rawState ? JSON.parse(rawState) : structuredClone(STARTER_STATE);
    const chapters: Record<string, Record<string, string>> = rawChapters
      ? JSON.parse(rawChapters)
      : structuredClone(STARTER_CHAPTERS);
    return { state, chapters };
  }

  private saveFallback(state: LibraryStatePayload, chapters: Record<string, Record<string, string>>): void {
    localStorage.setItem(STORAGE_KEY_STATE, JSON.stringify(state));
    localStorage.setItem(STORAGE_KEY_CHAPTERS, JSON.stringify(chapters));
  }

  private async callBrowserFallback<T>(action: string, payload?: unknown): Promise<T> {
    const { state, chapters } = this.loadFallback();
    const p = (payload ?? {}) as Record<string, unknown>;

    const loadCodeFiles = (): Record<string, string> => {
      const raw = localStorage.getItem(STORAGE_KEY_CODE);
      if (raw) {
        try {
          return JSON.parse(raw) as Record<string, string>;
        } catch {
          // Corrupted fallback data: start again from the starter workspace.
        }
      }
      return structuredClone(CODE_STARTER_FILES);
    };
    const saveCodeFiles = (files: Record<string, string>): void => {
      localStorage.setItem(STORAGE_KEY_CODE, JSON.stringify(files));
    };
    const codeInfos = (files: Record<string, string>): CodeFileInfo[] =>
      Object.keys(files)
        .sort((a, b) => a.localeCompare(b))
        .map((name) => ({ name, size: files[name].length, updatedAt: new Date().toISOString() }));
    const loadCodeFolders = (files: Record<string, string>): string[] => {
      let stored: string[] = [];
      const raw = localStorage.getItem(STORAGE_KEY_CODE_FOLDERS);
      if (raw) {
        try {
          stored = JSON.parse(raw) as string[];
        } catch {
          stored = [];
        }
      }
      const set = new Set<string>(stored);
      for (const name of Object.keys(files)) {
        let slash = name.indexOf('/');
        while (slash > 0) {
          set.add(name.slice(0, slash));
          slash = name.indexOf('/', slash + 1);
        }
      }
      return Array.from(set).sort((a, b) => a.localeCompare(b));
    };
    const saveCodeFolders = (folders: string[]): void => {
      localStorage.setItem(STORAGE_KEY_CODE_FOLDERS, JSON.stringify(folders));
    };

    switch (action) {
      case 'window:startDrag':
      case 'window:minimize':
      case 'window:close':
      case 'window:applyAppearance':
      case 'library:openFolderInExplorer':
        return undefined as T;

      case 'window:maximizeToggle':
      case 'window:getState':
        return { isMaximized: false } as T;

      case 'library:getState':
        return state as T;

      case 'settings:update': {
        state.settings = { ...state.settings, ...(p as Partial<AppSettings>) };
        this.saveFallback(state, chapters);
        return state.settings as T;
      }

      case 'library:pickFolder':
      case 'library:importFiles':
        return null as T;
      case 'code:listFiles': {
        const files = loadCodeFiles();
        saveCodeFiles(files);
        return codeInfos(files) as T;
      }
      case 'code:readFile': {
        const files = loadCodeFiles();
        const name = String(p.name ?? '');
        if (!(name in files)) throw new Error('Fayl topilmadi');
        return { content: files[name] } as T;
      }
      case 'code:writeFile': {
        const files = loadCodeFiles();
        const name = String(p.name ?? '');
        if (!(name in files)) throw new Error('Fayl topilmadi');
        files[name] = String(p.content ?? '');
        saveCodeFiles(files);
        return { name, size: files[name].length, updatedAt: new Date().toISOString() } as T;
      }
      case 'code:createFile': {
        const files = loadCodeFiles();
        const name = String(p.name ?? '').trim();
        const error = validateCodeFileName(name);
        if (error) throw new Error(error);
        if (name in files) throw new Error('Bunday fayl allaqachon mavjud');
        files[name] = String(p.content ?? '');
        saveCodeFiles(files);
        return { name, size: files[name].length, updatedAt: new Date().toISOString() } as T;
      }
      case 'code:deleteFile': {
        const files = loadCodeFiles();
        delete files[String(p.name ?? '')];
        saveCodeFiles(files);
        return codeInfos(files) as T;
      }
      case 'code:renameFile': {
        const files = loadCodeFiles();
        const oldName = String(p.name ?? '');
        const newName = String(p.newName ?? '').trim();
        const error = validateCodeFileName(newName);
        if (error) throw new Error(error);
        if (!(oldName in files)) throw new Error('Fayl topilmadi');
        if (newName in files && newName !== oldName) throw new Error('Bu nom band');
        if (newName !== oldName) {
          files[newName] = files[oldName];
          delete files[oldName];
          saveCodeFiles(files);
        }
        return codeInfos(files) as T;
      }
      case 'code:listFolders': {
        return loadCodeFolders(loadCodeFiles()) as T;
      }
      case 'code:createFolder': {
        const files = loadCodeFiles();
        const folder = String(p.folder ?? '').trim().replace(/\\/g, '/').replace(/\/+$/, '');
        const error = validateFolderName(folder);
        if (error) throw new Error(error);
        const folders = loadCodeFolders(files);
        if (folders.some((f) => f.toLowerCase() === folder.toLowerCase())) {
          throw new Error('Bunday papka allaqachon mavjud');
        }
        saveCodeFolders([...folders, folder]);
        return loadCodeFolders(files) as T;
      }
      case 'code:deleteFolder': {
        const files = loadCodeFiles();
        const folder = String(p.folder ?? '').trim().replace(/\\/g, '/').replace(/\/+$/, '');
        if (!folder) throw new Error('Papka nomi bo\u2018sh');
        const prefix = folder + '/';
        for (const key of Object.keys(files)) {
          if (key.startsWith(prefix)) delete files[key];
        }
        saveCodeFiles(files);
        saveCodeFolders(loadCodeFolders(files).filter((f) => f !== folder && !f.startsWith(prefix)));
        return codeInfos(files) as T;
      }
      case 'code:importFiles':
        return null as T;
      case 'code:openInBrowser': {
        const blob = new Blob([String(p.htmlDocument ?? '')], { type: 'text/html' });
        const url = URL.createObjectURL(blob);
        window.open(url, '_blank', 'noopener');
        window.setTimeout(() => URL.revokeObjectURL(url), 60000);
        return { opened: true } as T;
      }

      case 'assets:syncBingWallpapers':
        return (state.wallpapers ?? []) as T;
      case 'assets:importWallpaper':
      case 'assets:importFont':
        return null as T;
      case 'assets:deleteFont':
        return (state.customFonts ?? []) as T;
      case 'assets:deleteWallpaper': {
        const id = String(p.wallpaperId || '');
        state.wallpapers = (state.wallpapers ?? []).filter((w) => w.id !== id);
        if (state.settings.activeWallpaperId === id) {
          state.settings = { ...state.settings, activeWallpaperId: null, activeWallpaperUrl: null, backgroundSource: 'desktop' };
        }
        this.saveFallback(state, chapters);
        return state.wallpapers as T;
      }

      case 'library:createBook': {
        const title = String(p.title || 'Yangi Kitob');
        const id = title.toLowerCase().replace(/[^a-z0-9]+/g, '-') + '-' + Date.now().toString().slice(-4);
        const fileName = '01-kirish.md';
        const content = `# ${title}\n\nYozishni shu yerdan boshlang...\n`;
        const now = new Date().toISOString();
        const book: BookSummary = {
          meta: {
            id,
            title,
            subtitle: String(p.subtitle || ''),
            author: String(p.author || 'Muallif'),
            description: String(p.description || ''),
            coverTheme: String(p.coverTheme || 'sage'),
            status: 'draft',
            chapterOrder: [fileName],
            lastReadChapter: fileName,
            lastScrollRatio: 0,
            bookmarks: [],
            syncSource: { type: 'local' },
            createdAt: now,
            updatedAt: now
          },
          chapters: [{ fileName, title, wordCount: countWords(content), updatedAt: now }],
          totalWords: countWords(content)
        };
        chapters[id] = { [fileName]: content };
        state.books.unshift(book);
        this.saveFallback(state, chapters);
        return book as T;
      }

      case 'library:updateBookMeta': {
        const meta = p as unknown as BookMetadata;
        const book = state.books.find((b) => b.meta.id === meta.id);
        if (!book) throw new Error('Kitob topilmadi');
        book.meta = { ...book.meta, ...meta, updatedAt: new Date().toISOString() };
        this.saveFallback(state, chapters);
        return book as T;
      }

      case 'library:deleteBook': {
        const id = String(p.bookId);
        state.books = state.books.filter((b) => b.meta.id !== id);
        delete chapters[id];
        this.saveFallback(state, chapters);
        return { deleted: true } as T;
      }

      case 'chapter:read': {
        const bookId = String(p.bookId);
        const file = String(p.chapterFile);
        return { content: chapters[bookId]?.[file] ?? '' } as T;
      }

      case 'chapter:write': {
        const bookId = String(p.bookId);
        const file = String(p.chapterFile);
        const content = String(p.content ?? '');
        chapters[bookId] = chapters[bookId] ?? {};
        chapters[bookId][file] = content;
        const book = state.books.find((b) => b.meta.id === bookId);
        if (book) {
          const ch = book.chapters.find((c) => c.fileName === file);
          const headingMatch = content.match(/^#\s+(.+)$/m);
          if (ch) {
            if (headingMatch) ch.title = headingMatch[1].trim();
            ch.wordCount = countWords(content);
            ch.updatedAt = new Date().toISOString();
          }
          book.totalWords = book.chapters.reduce((sum, c) => sum + c.wordCount, 0);
          book.meta.updatedAt = new Date().toISOString();
        }
        this.saveFallback(state, chapters);
        return (book?.chapters.find((c) => c.fileName === file) ?? {
          fileName: file,
          title: file,
          wordCount: countWords(content),
          updatedAt: new Date().toISOString()
        }) as T;
      }

      case 'chapter:create': {
        const bookId = String(p.bookId);
        const title = String(p.title || 'Yangi bob');
        const book = state.books.find((b) => b.meta.id === bookId);
        if (!book) throw new Error('Kitob topilmadi');
        const num = book.chapters.length + 1;
        const fileName = `${String(num).padStart(2, '0')}-bob-${num}.md`;
        const content = `# ${title}\n\n`;
        chapters[bookId] = chapters[bookId] ?? {};
        chapters[bookId][fileName] = content;
        const summary: ChapterSummary = {
          fileName,
          title,
          wordCount: countWords(content),
          updatedAt: new Date().toISOString()
        };
        book.chapters.push(summary);
        book.meta.chapterOrder.push(fileName);
        this.saveFallback(state, chapters);
        return book as T;
      }

      case 'chapter:rename': {
        const bookId = String(p.bookId);
        const file = String(p.chapterFile);
        const newTitle = String(p.newTitle || '');
        const book = state.books.find((b) => b.meta.id === bookId);
        if (!book) throw new Error('Kitob topilmadi');
        const ch = book.chapters.find((c) => c.fileName === file);
        if (ch) ch.title = newTitle;
        const existing = chapters[bookId]?.[file] ?? '';
        chapters[bookId][file] = existing.replace(/^#\s+.+$/m, `# ${newTitle}`);
        this.saveFallback(state, chapters);
        return book as T;
      }

      case 'chapter:delete': {
        const bookId = String(p.bookId);
        const file = String(p.chapterFile);
        const book = state.books.find((b) => b.meta.id === bookId);
        if (!book) throw new Error('Kitob topilmadi');
        book.chapters = book.chapters.filter((c) => c.fileName !== file);
        book.meta.chapterOrder = book.meta.chapterOrder.filter((f) => f !== file);
        book.meta.editorNotes = (book.meta.editorNotes ?? []).filter((note) => note.chapterFile !== file);
        if (chapters[bookId]) delete chapters[bookId][file];
        this.saveFallback(state, chapters);
        return book as T;
      }

      case 'chapter:saveSnapshot': {
        const key = String(p.bookId) + '::' + String(p.chapterFile);
        const snapshots = JSON.parse(localStorage.getItem(STORAGE_KEY_SNAPSHOTS) || '{}') as Record<string, Array<ChapterSnapshotInfo & { content: string }>>;
        const content = String(p.content ?? '');
        const item = { id: String(Date.now()), createdAt: new Date().toISOString(), wordCount: countWords(content), preview: content.trim().replace(/\\s+/g, ' ').slice(0, 110), content };
        snapshots[key] = [item, ...(snapshots[key] ?? [])].slice(0, 40);
        localStorage.setItem(STORAGE_KEY_SNAPSHOTS, JSON.stringify(snapshots));
        const { content: _content, ...info } = item;
        return info as T;
      }
      case 'chapter:listSnapshots': {
        const key = String(p.bookId) + '::' + String(p.chapterFile);
        const snapshots = JSON.parse(localStorage.getItem(STORAGE_KEY_SNAPSHOTS) || '{}') as Record<string, Array<ChapterSnapshotInfo & { content: string }>>;
        return (snapshots[key] ?? []).map(({ content: _content, ...info }) => info) as T;
      }
      case 'chapter:restoreSnapshot': {
        const key = String(p.bookId) + '::' + String(p.chapterFile);
        const snapshots = JSON.parse(localStorage.getItem(STORAGE_KEY_SNAPSHOTS) || '{}') as Record<string, Array<ChapterSnapshotInfo & { content: string }>>;
        const item = (snapshots[key] ?? []).find((snapshot) => snapshot.id === String(p.snapshotId));
        if (!item) throw new Error('Versiya topilmadi');
        chapters[String(p.bookId)] = chapters[String(p.bookId)] ?? {};
        chapters[String(p.bookId)][String(p.chapterFile)] = item.content;
        this.saveFallback(state, chapters);
        return { content: item.content } as T;
      }
      case 'chapter:readSnapshot': {
        const key = String(p.bookId) + '::' + String(p.chapterFile);
        const snapshots = JSON.parse(localStorage.getItem(STORAGE_KEY_SNAPSHOTS) || '{}') as Record<string, Array<ChapterSnapshotInfo & { content: string }>>;
        const item = (snapshots[key] ?? []).find((snapshot) => snapshot.id === String(p.snapshotId));
        if (!item) throw new Error('Versiya topilmadi');
        return { content: item.content } as T;
      }
      case 'book:search': {
        const bookId = String(p.bookId);
        const query = String(p.query ?? '').trim();
        if (!query) return [] as T;
        const book = state.books.find((b) => b.meta.id === bookId);
        if (!book) throw new Error('Kitob topilmadi');
        const needle = query.toLowerCase();
        const matches: ChapterSearchMatch[] = [];
        for (const ch of book.chapters) {
          const lines = (chapters[bookId]?.[ch.fileName] ?? '').replace(/\r\n/g, '\n').split('\n');
          for (let i = 0; i < lines.length; i += 1) {
            const raw = lines[i];
            const hit = raw.toLowerCase().indexOf(needle);
            if (hit < 0) continue;
            let line = raw.trim();
            if (line.length > 140) {
              const start = Math.max(0, hit - 40);
              line = (start > 0 ? '...' : '') + line.slice(start, start + 140) + (start + 140 < line.length ? '...' : '');
            }
            matches.push({
              chapterFile: ch.fileName,
              chapterTitle: ch.title,
              lineNumber: i + 1,
              snippet: line
            });
            if (matches.length >= 60) return matches as T;
          }
        }
        return matches as T;
      }

      case 'chapter:reorder': {
        const bookId = String(p.bookId);
        const ordered = (p.orderedFiles as string[]) ?? [];
        const book = state.books.find((b) => b.meta.id === bookId);
        if (!book) throw new Error('Kitob topilmadi');
        book.meta.chapterOrder = ordered;
        book.chapters.sort((a, b) => ordered.indexOf(a.fileName) - ordered.indexOf(b.fileName));
        this.saveFallback(state, chapters);
        return book as T;
      }

      default:
        throw new Error(`Brauzer rejimida qo'llab-quvvatlanmaydi: ${action}`);
    }
  }

  public startDrag(): Promise<void> {
    return this.callHost('window:startDrag');
  }

  public minimize(): Promise<void> {
    return this.callHost('window:minimize');
  }

  public maximizeToggle(): Promise<{ isMaximized: boolean }> {
    return this.callHost('window:maximizeToggle');
  }

  public close(force = false): Promise<void> {
    return this.callHost('window:close', force ? { force: true } : undefined);
  }

  public getWindowState(): Promise<{ isMaximized: boolean }> {
    return this.callHost('window:getState');
  }

  public applyAppearance(theme: string, backdropMode: string): Promise<void> {
    return this.callHost('window:applyAppearance', { theme, backdropMode });
  }

  public getLibraryState(): Promise<LibraryStatePayload> {
    return this.callHost('library:getState');
  }

  public updateSettings(settings: AppSettings): Promise<AppSettings> {
    return this.callHost('settings:update', settings);
  }

  public syncBingWallpapers(forceRefresh = false): Promise<WallpaperItem[]> {
    return this.callHost('assets:syncBingWallpapers', { forceRefresh });
  }

  public importWallpaper(): Promise<WallpaperItem | null> {
    return this.callHost('assets:importWallpaper');
  }

  public deleteWallpaper(wallpaperId: string): Promise<WallpaperItem[]> {
    return this.callHost('assets:deleteWallpaper', { wallpaperId });
  }

  public importFont(): Promise<CustomFontInfo | null> {
    return this.callHost('assets:importFont');
  }

  public deleteFont(fontId: string): Promise<CustomFontInfo[]> {
    return this.callHost('assets:deleteFont', { fontId });
  }

  public pickFolder(): Promise<LibraryStatePayload | null> {
    return this.callHost('library:pickFolder');
  }

  public importFiles(title?: string): Promise<BookSummary | null> {
    return this.callHost('library:importFiles', { title: title ?? null });
  }

  public openLibraryFolder(): Promise<void> {
    return this.callHost('library:openFolderInExplorer');
  }

  public createBook(input: {
    title: string;
    subtitle: string;
    author: string;
    description: string;
    coverTheme: string;
  }): Promise<BookSummary> {
    return this.callHost('library:createBook', input);
  }

  public updateBookMeta(meta: BookMetadata): Promise<BookSummary> {
    return this.callHost('library:updateBookMeta', meta);
  }

  public deleteBook(bookId: string): Promise<void> {
    return this.callHost('library:deleteBook', { bookId });
  }

  public readChapter(bookId: string, chapterFile: string): Promise<{ content: string }> {
    return this.callHost('chapter:read', { bookId, chapterFile });
  }

  public writeChapter(bookId: string, chapterFile: string, content: string): Promise<ChapterSummary> {
    return this.callHost('chapter:write', { bookId, chapterFile, content });
  }

  public createChapter(bookId: string, title: string): Promise<BookSummary> {
    return this.callHost('chapter:create', { bookId, title });
  }

  public renameChapter(bookId: string, chapterFile: string, newTitle: string): Promise<BookSummary> {
    return this.callHost('chapter:rename', { bookId, chapterFile, newTitle });
  }

  public deleteChapter(bookId: string, chapterFile: string): Promise<BookSummary> {
    return this.callHost('chapter:delete', { bookId, chapterFile });
  }

  public saveChapterSnapshot(bookId: string, chapterFile: string, content: string): Promise<ChapterSnapshotInfo> {
    return this.callHost('chapter:saveSnapshot', { bookId, chapterFile, content });
  }

  public listChapterSnapshots(bookId: string, chapterFile: string): Promise<ChapterSnapshotInfo[]> {
    return this.callHost('chapter:listSnapshots', { bookId, chapterFile });
  }

  public restoreChapterSnapshot(bookId: string, chapterFile: string, snapshotId: string): Promise<{ content: string }> {
    return this.callHost('chapter:restoreSnapshot', { bookId, chapterFile, snapshotId });
  }

  public searchBook(bookId: string, query: string): Promise<ChapterSearchMatch[]> {
    return this.callHost('book:search', { bookId, query });
  }

  public readChapterSnapshot(bookId: string, chapterFile: string, snapshotId: string): Promise<{ content: string }> {
    return this.callHost('chapter:readSnapshot', { bookId, chapterFile, snapshotId });
  }

  public reorderChapters(bookId: string, orderedFiles: string[]): Promise<BookSummary> {
    return this.callHost('chapter:reorder', { bookId, orderedFiles });
  }

  public listCodeFiles(): Promise<CodeFileInfo[]> {
    return this.callHost('code:listFiles');
  }

  public readCodeFile(name: string): Promise<{ content: string }> {
    return this.callHost('code:readFile', { name });
  }

  public writeCodeFile(name: string, content: string): Promise<CodeFileInfo> {
    return this.callHost('code:writeFile', { name, content });
  }

  public createCodeFile(name: string, content?: string): Promise<CodeFileInfo> {
    return this.callHost('code:createFile', { name, content: content ?? '' });
  }

  public deleteCodeFile(name: string): Promise<CodeFileInfo[]> {
    return this.callHost('code:deleteFile', { name });
  }

  public renameCodeFile(name: string, newName: string): Promise<CodeFileInfo[]> {
    return this.callHost('code:renameFile', { name, newName });
  }

  public listCodeFolders(): Promise<string[]> {
    return this.callHost('code:listFolders');
  }

  public createCodeFolder(folder: string): Promise<string[]> {
    return this.callHost('code:createFolder', { folder });
  }

  public deleteCodeFolder(folder: string): Promise<CodeFileInfo[]> {
    return this.callHost('code:deleteFolder', { folder });
  }

  public importCodeFiles(): Promise<CodeFileInfo[] | null> {
    return this.callHost('code:importFiles');
  }

  public openCodeInBrowser(htmlDocument: string, title: string): Promise<{ opened: boolean }> {
    return this.callHost('code:openInBrowser', { htmlDocument, title });
  }

  public exportMarkdown(bookId: string, suggestedName: string): Promise<{ saved: boolean; path?: string }> {
    return this.callHost('book:exportMarkdown', { bookId, suggestedName });
  }

  public exportHtml(
    bookId: string,
    suggestedName: string,
    htmlDocument: string
  ): Promise<{ saved: boolean; path?: string }> {
    return this.callHost('book:exportHtml', { bookId, suggestedName, htmlDocument });
  }
}

export const bridge = new DesktopBridge();
