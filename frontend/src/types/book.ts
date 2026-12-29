export type ThemeMode = 'light' | 'sepia' | 'dark';
export type BackdropMode = 'acrylic' | 'mica' | 'calm';
export type FontFamilyChoice = 'serif' | 'sans' | 'mono';
export type ColumnWidthChoice = 'narrow' | 'medium' | 'wide';
export type BookStatus = 'draft' | 'reading' | 'published';
export type CoverTheme = 'sage' | 'amber' | 'slate' | 'plum' | 'terracotta' | 'ocean';
export type AppMode = 'library' | 'reader' | 'studio' | 'code';

export interface CodeFileInfo { name: string; size: number; updatedAt: string; }

export interface WallpaperItem { id: string; title: string; source: 'bing' | 'custom' | 'preset' | string; url: string; copyright?: string | null; date?: string | null; }

export interface CustomFontInfo { id: string; name: string; fileName: string; url: string; }

export interface AppSettings {
  libraryPath: string;
  theme: ThemeMode;
  backdropMode: BackdropMode;
  /** 0.12 = clearer glass, 0.92 = denser glass */
  glassOpacity?: number;
  backgroundSource?: 'desktop' | 'bing' | 'custom' | 'preset' | string;
  activeWallpaperId?: string | null;
  activeWallpaperUrl?: string | null;
  wallpaperBlur?: number;
  wallpaperDim?: number;
  wallpaperFit?: 'cover' | 'contain' | string;
  bingAutoDaily?: boolean;
  fontFamily: FontFamilyChoice;
  customFontFamily?: string | null;
  fontSize: number;
  lineHeight: number;
  columnWidth: ColumnWidthChoice;
  lastBookId?: string | null;
}

export interface EditorNote {
  id: string;
  chapterFile: string;
  quote: string;
  text: string;
  createdAt: string;
}

export interface BookmarkItem {
  id: string;
  chapterFile: string;
  chapterTitle: string;
  headingId?: string | null;
  note: string;
  scrollRatio: number;
  createdAt: string;
}

export interface SyncSourceInfo {
  type: string;
  remoteUrl?: string | null;
  lastSyncedAt?: string | null;
}

export interface BookMetadata {
  id: string;
  title: string;
  subtitle: string;
  author: string;
  description: string;
  coverTheme: CoverTheme | string;
  status: BookStatus;
  chapterOrder: string[];
  lastReadChapter?: string | null;
  lastScrollRatio: number;
  bookmarks: BookmarkItem[];
  editorNotes?: EditorNote[];
  syncSource?: SyncSourceInfo | null;
  createdAt: string;
  updatedAt: string;
}

export interface ChapterSummary {
  fileName: string;
  title: string;
  wordCount: number;
  updatedAt: string;
}

export interface BookSummary {
  meta: BookMetadata;
  chapters: ChapterSummary[];
  totalWords: number;
}

export interface LibraryStatePayload {
  settings: AppSettings;
  books: BookSummary[];
  osPlatform: 'windows10' | 'windows11' | string;
  systemFonts?: string[];
  customFonts?: CustomFontInfo[];
  wallpapers?: WallpaperItem[];
}

export interface ChapterSearchMatch {
  chapterFile: string;
  chapterTitle: string;
  lineNumber: number;
  snippet: string;
}

export interface TocHeading {
  id: string;
  level: number;
  text: string;
}
