import {
  BookOpen,
  Code2,
  Feather,
  Library,
  Maximize2,
  Minimize2,
  Minus,
  Moon,
  Palette,
  Settings,
  Square,
  Sun,
  X
} from 'lucide-react';
import { bridge } from '../lib/bridge';
import { BrandMark } from './BrandMark';
import type { AppMode, BookSummary, ThemeMode } from '../types/book';

interface TitleBarProps {
  mode: AppMode;
  onModeChange: (mode: AppMode) => void;
  activeBook: BookSummary | null;
  theme: ThemeMode;
  onThemeChange: (theme: ThemeMode) => void;
  zenMode: boolean;
  onToggleZen: () => void;
  onOpenSettings: () => void;
  isMaximized: boolean;
  onMaximizeToggle: () => void;
}

export function TitleBar({
  mode,
  onModeChange,
  activeBook,
  theme,
  onThemeChange,
  zenMode,
  onToggleZen,
  onOpenSettings,
  isMaximized,
  onMaximizeToggle
}: TitleBarProps) {
  const handleMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;
    if (target.closest('button, input, select, a, [data-no-drag="true"]')) return;
    if (e.button === 0) {
      void bridge.startDrag();
    }
  };

  const handleDoubleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;
    if (target.closest('button, input, select, a, [data-no-drag="true"]')) return;
    onMaximizeToggle();
  };

  return (
    <header
      className={`titlebar ${zenMode ? 'titlebar-zen' : ''}`}
      onMouseDown={handleMouseDown}
      onDoubleClick={handleDoubleClick}
    >
      <div className="titlebar-left">
        <div className="brand-mark" title="My Studio">
          <BrandMark size={27} />
        </div>
        <span className="brand-name">My Studio</span>
        {activeBook && (mode === 'reader' || mode === 'studio') && (
          <span className="title-breadcrumb" title={activeBook.meta.title}>
            <span className="crumb-sep">/</span>
            {activeBook.meta.title}
          </span>
        )}
      </div>

      <nav className="mode-switcher" aria-label="Ish rejimi" data-no-drag="true">
        <button
          type="button"
          className={`mode-pill ${mode === 'library' ? 'active' : ''}`}
          onClick={() => onModeChange('library')}
        >
          <Library size={14} />
          <span>Kutubxona</span>
        </button>
        <button
          type="button"
          className={`mode-pill ${mode === 'reader' ? 'active' : ''}`}
          onClick={() => onModeChange('reader')}
          disabled={!activeBook}
          title={activeBook ? "O'qish rejimi (Ctrl+E)" : 'Avval kitob tanlang'}
        >
          <BookOpen size={14} />
          <span>O&apos;qish</span>
        </button>
        <button
          type="button"
          className={`mode-pill ${mode === 'studio' ? 'active' : ''}`}
          onClick={() => onModeChange('studio')}
          disabled={!activeBook}
          title={activeBook ? 'Studio rejimi (Ctrl+E)' : 'Avval kitob tanlang'}
        >
          <Feather size={14} />
          <span>Studio</span>
        </button>
        <button
          type="button"
          className={`mode-pill ${mode === 'code' ? 'active' : ''}`}
          onClick={() => onModeChange('code')}
          title="Kod muharriri va live preview"
        >
          <Code2 size={14} />
          <span>Kod</span>
        </button>
      </nav>

      <div className="titlebar-right" data-no-drag="true">
        <div className="theme-pills" role="group" aria-label="Mavzu">
          <button
            type="button"
            className={`icon-pill ${theme === 'light' ? 'active' : ''}`}
            onClick={() => onThemeChange('light')}
            title="Light — Iliq qog'oz"
          >
            <Sun size={14} />
          </button>
          <button
            type="button"
            className={`icon-pill ${theme === 'sepia' ? 'active' : ''}`}
            onClick={() => onThemeChange('sepia')}
            title="Sepia — Sokin sahifa"
          >
            <Palette size={14} />
          </button>
          <button
            type="button"
            className={`icon-pill ${theme === 'dark' ? 'active' : ''}`}
            onClick={() => onThemeChange('dark')}
            title="Dark — Tinch tun"
          >
            <Moon size={14} />
          </button>
        </div>

        {mode !== 'library' && (
          <button
            type="button"
            className={`title-action-btn ${zenMode ? 'active' : ''}`}
            onClick={onToggleZen}
            title="Fokus / Zen rejimi (F11)"
          >
            {zenMode ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
          </button>
        )}

        <button
          type="button"
          className="title-action-btn"
          onClick={onOpenSettings}
          title="Sozlamalar"
        >
          <Settings size={15} />
        </button>

        {bridge.isDesktopHost && (
          <div className="window-controls">
            <button
              type="button"
              className="win-btn"
              onClick={() => void bridge.minimize()}
              aria-label="Yig'ish"
            >
              <Minus size={14} />
            </button>
            <button
              type="button"
              className="win-btn"
              onClick={onMaximizeToggle}
              aria-label={isMaximized ? 'Tiklash' : 'Kattalashtirish'}
            >
              <Square size={11} />
            </button>
            <button
              type="button"
              className="win-btn win-close"
              onClick={() => void bridge.close()}
              aria-label="Yopish"
            >
              <X size={14} />
            </button>
          </div>
        )}
      </div>
    </header>
  );
}
