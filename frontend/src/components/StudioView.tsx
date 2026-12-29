import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Bold,
  BookOpen,
  Check,
  Code,
  Columns2,
  Command,
  Download,
  Eye,
  FileText,
  Heading1,
  Heading2,
  Heading3,
  History,
  Italic,
  List,
  ListOrdered,
  Link2,
  Strikethrough,
  Minus,
  MessageSquarePlus,
  PanelLeftClose,
  PanelLeftOpen,
  Pencil,
  Plus,
  Printer,
  Quote,
  Redo2,
  RefreshCw,
  Save,
  Search,
  Trash2,
  Undo2,
  X
} from 'lucide-react';
import { bridge, type ChapterSnapshotInfo } from '../lib/bridge';
import { collapseDiff, diffLines, occurrenceAtLine } from '../lib/diff';
import {
  buildStandaloneBookHtml,
  countWords,
  estimateReadingMinutes,
  extractTocHeadings,
  renderMarkdown
} from '../lib/markdown';
import { useDialog } from '../lib/useDialog';
import type {
  AppSettings,
  BookMetadata,
  BookStatus,
  BookSummary
} from '../types/book';
import { CommandPalette, type CommandItem } from './CommandPalette';
import { FindReplaceBar } from './FindReplaceBar';
import { MarkdownEditor, type MarkdownEditorHandle } from './MarkdownEditor';
import { SearchPanel } from './SearchPanel';
import { VisualMarkdownEditor } from './VisualMarkdownEditor';

type StudioPaneMode = 'write' | 'split' | 'preview';

/** An automatic snapshot is taken at most this often while the user keeps writing. */
const AUTO_SNAPSHOT_INTERVAL = 10 * 60 * 1000;
const SAVE_RETRY_DELAY = 4000;

export interface StudioRevealRequest {
  key: number;
  bookId: string;
  chapterFile: string;
  query: string;
  lineNumber: number;
}

interface StudioViewProps {
  book: BookSummary;
  books: BookSummary[];
  settings: AppSettings;
  zenMode: boolean;
  initialChapter?: string | null;
  revealRequest?: StudioRevealRequest | null;
  onRevealDone?: () => void;
  onBookUpdated: (book: BookSummary) => void;
  onUpdateBookMeta: (meta: BookMetadata) => Promise<void>;
  onSwitchToReader: (chapterFile: string) => void;
  onOpenOtherBook: (bookId: string, chapterFile: string, lineNumber: number, query: string) => void;
}

export function StudioView({
  book,
  books,
  settings,
  zenMode,
  initialChapter,
  revealRequest,
  onRevealDone,
  onBookUpdated,
  onUpdateBookMeta,
  onSwitchToReader,
  onOpenOtherBook
}: StudioViewProps) {
  const [activeChapter, setActiveChapter] = useState<string>(
    initialChapter || book.meta.lastReadChapter || book.chapters[0]?.fileName || ''
  );
  const [content, setContent] = useState('');
  const [savedContent, setSavedContent] = useState('');
  const [paneMode, setPaneMode] = useState<StudioPaneMode>('split');
  const [scrollSync, setScrollSync] = useState(true);
  const [editorMode, setEditorMode] = useState<'visual' | 'markdown'>('visual');
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [saveState, setSaveState] = useState<'saved' | 'dirty' | 'saving' | 'error'>('saved');
  const [saveError, setSaveError] = useState<string | null>(null);
  const [newChapterTitle, setNewChapterTitle] = useState('');
  const [addingChapter, setAddingChapter] = useState(false);
  const [renamingFile, setRenamingFile] = useState<string | null>(null);
  const [renameText, setRenameText] = useState('');
  const [confirmDeleteFile, setConfirmDeleteFile] = useState<string | null>(null);
  const [exportNotice, setExportNotice] = useState<string | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [snapshots, setSnapshots] = useState<ChapterSnapshotInfo[]>([]);
  const [historyBusy, setHistoryBusy] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [notesOpen, setNotesOpen] = useState(false);
  const [noteQuote, setNoteQuote] = useState('');
  const [noteDraft, setNoteDraft] = useState('');
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [findOpen, setFindOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [chapterLoading, setChapterLoading] = useState(false);
  const [loadedChapter, setLoadedChapter] = useState('');
  const [chapterFilter, setChapterFilter] = useState('');
  const [dragFile, setDragFile] = useState<string | null>(null);
  const [dragOverFile, setDragOverFile] = useState<string | null>(null);
  const [restorePreview, setRestorePreview] = useState<{
    snapshot: ChapterSnapshotInfo;
    loading: boolean;
    oldContent: string;
    newContent: string;
  } | null>(null);
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);
  const [sessionBase, setSessionBase] = useState(0);
  const [activeFormats, setActiveFormats] = useState<{
    bold?: boolean;
    italic?: boolean;
    strike?: boolean;
    ul?: boolean;
    ol?: boolean;
  }>({});

  const editorRef = useRef<MarkdownEditorHandle>(null);
  const workspaceRef = useRef<HTMLDivElement>(null);
  const autosaveTimerRef = useRef<number | null>(null);
  const bookIdRef = useRef(book.meta.id);
  bookIdRef.current = book.meta.id;
  const activeChapterRef = useRef(activeChapter);
  activeChapterRef.current = activeChapter;
  const contentRef = useRef(content);
  contentRef.current = content;
  const savedContentRef = useRef(savedContent);
  savedContentRef.current = savedContent;
  const flushSaveRef = useRef<(bid: string, ch: string, text: string) => Promise<boolean>>(async () => true);
  const saveQueueRef = useRef<Promise<unknown>>(Promise.resolve());
  const retryTimerRef = useRef<number | null>(null);
  const lastAutoSnapRef = useRef<{ content: string; at: number }>({ content: '', at: 0 });
  const pendingRevealRef = useRef<{ chapterFile: string; query: string; occurrence: number } | null>(null);
  const revealAppliedKeyRef = useRef<number | null>(null);

  const historyDialogRef = useDialog<HTMLElement>(historyOpen, () => {
    setHistoryOpen(false);
    setRestorePreview(null);
  });
  const notesDialogRef = useDialog<HTMLElement>(notesOpen, () => setNotesOpen(false));

  const isSingleFileBook = book.meta.id.startsWith('__file__:');

  useEffect(() => {
    const next = initialChapter || book.meta.lastReadChapter || book.chapters[0]?.fileName || '';
    setActiveChapter(next);
  }, [book.meta.id]);

  useEffect(() => {
    if (!activeChapter && book.chapters[0]?.fileName) {
      setActiveChapter(book.chapters[0].fileName);
    }
  }, [activeChapter, book.chapters]);

  const autoSnapshot = useCallback((targetBookId: string, targetChapter: string, text: string) => {
    if (!targetChapter) return;
    lastAutoSnapRef.current = { content: text, at: Date.now() };
    void bridge.saveChapterSnapshot(targetBookId, targetChapter, text).catch(() => {});
  }, []);

  const flushSave = useCallback(
    async (targetBookId: string, targetChapter: string, text: string): Promise<boolean> => {
      if (!targetChapter || text === savedContentRef.current) {
        setSaveState('saved');
        setSaveError(null);
        return true;
      }

      const run = async (): Promise<boolean> => {
        setSaveState('saving');
        try {
          const updatedChapter = await bridge.writeChapter(targetBookId, targetChapter, text);
          setSavedContent(text);
          setSaveState('saved');
          setSaveError(null);
          setLastSavedAt(
            new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
          );

          const updatedChapters = book.chapters.map((c) =>
            c.fileName === targetChapter ? updatedChapter : c
          );
          const totalWords = updatedChapters.reduce((sum, c) => sum + c.wordCount, 0);
          onBookUpdated({
            ...book,
            chapters: updatedChapters,
            totalWords
          });

          // Keep a silent automatic backup while the user writes for a long time.
          const auto = lastAutoSnapRef.current;
          if (text !== auto.content && Date.now() - auto.at >= AUTO_SNAPSHOT_INTERVAL) {
            autoSnapshot(targetBookId, targetChapter, text);
          }
          return true;
        } catch (error) {
          setSaveState('error');
          setSaveError(
            error instanceof Error && error.message
              ? error.message
              : 'Matnni saqlab bo‘lmadi. Disk yoki fayl band bo‘lishi mumkin.'
          );
          // Keep retrying while the chapter stays unsaved.
          if (retryTimerRef.current) window.clearTimeout(retryTimerRef.current);
          retryTimerRef.current = window.setTimeout(() => {
            retryTimerRef.current = null;
            if (activeChapterRef.current && contentRef.current !== savedContentRef.current) {
              void flushSaveRef.current(bookIdRef.current, activeChapterRef.current, contentRef.current);
            }
          }, SAVE_RETRY_DELAY);
          return false;
        }
      };

      // Save calls run one after another so two writes never race each other.
      const next = saveQueueRef.current.then(run, run);
      saveQueueRef.current = next.then(() => undefined, () => undefined);
      return next;
    },
    [book, onBookUpdated, autoSnapshot]
  );

  flushSaveRef.current = flushSave;

  useEffect(() => {
    if (!activeChapter) {
      setContent('');
      setSavedContent('');
      setLoadedChapter('');
      setSaveState('saved');
      setChapterLoading(false);
      return;
    }

    let cancelled = false;
    setChapterLoading(true);
    void bridge
      .readChapter(book.meta.id, activeChapter)
      .then((res) => {
        if (!cancelled) {
          setContent(res.content);
          setSavedContent(res.content);
          setLoadedChapter(activeChapter);
          lastAutoSnapRef.current = { content: res.content, at: Date.now() };
          setSaveState('saved');
          setSaveError(null);
          setSessionBase(countWords(res.content));
          setChapterLoading(false);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setContent('');
          setSavedContent('');
          setLoadedChapter(activeChapter);
          setChapterLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [book.meta.id, activeChapter]);

  useEffect(() => {
    const flushPending = () => {
      if (autosaveTimerRef.current) {
        window.clearTimeout(autosaveTimerRef.current);
        autosaveTimerRef.current = null;
      }
      if (activeChapterRef.current && contentRef.current !== savedContentRef.current) {
        void flushSaveRef.current(bookIdRef.current, activeChapterRef.current, contentRef.current);
      }
    };

    window.addEventListener('beforeunload', flushPending);
    return () => {
      window.removeEventListener('beforeunload', flushPending);
      if (retryTimerRef.current) window.clearTimeout(retryTimerRef.current);
      flushPending();
    };
  }, []);

  // The desktop host asks the page to save before the window closes.
  useEffect(() => {
    const onCloseRequested = () => {
      void (async () => {
        if (autosaveTimerRef.current) {
          window.clearTimeout(autosaveTimerRef.current);
          autosaveTimerRef.current = null;
        }
        let ok = true;
        if (activeChapterRef.current && contentRef.current !== savedContentRef.current) {
          ok = await flushSaveRef.current(bookIdRef.current, activeChapterRef.current, contentRef.current);
        }
        if (ok) void bridge.close(true);
      })();
    };
    window.addEventListener('studio:flush-and-close', onCloseRequested);
    return () => window.removeEventListener('studio:flush-and-close', onCloseRequested);
  }, []);

  // In split view the preview follows the editor scroll position, and the editor follows the preview.
  useEffect(() => {
    if (paneMode !== 'split' || !scrollSync) return;
    const workspace = workspaceRef.current;
    if (!workspace) return;
    const editorPane = workspace.querySelector<HTMLElement>('.studio-editor-pane');
    const previewPane = workspace.querySelector<HTMLElement>('.studio-preview-pane');
    if (!editorPane || !previewPane) return;

    let owner: 'editor' | 'preview' | null = null;
    let releaseTimer = 0;

    const follow = (source: 'editor' | 'preview') => () => {
      // Ignore the scroll event caused by the other pane being moved by us.
      if (owner && owner !== source) return;
      owner = source;
      const from = source === 'editor' ? editorPane : previewPane;
      const to = source === 'editor' ? previewPane : editorPane;
      const fromMax = from.scrollHeight - from.clientHeight;
      const toMax = to.scrollHeight - to.clientHeight;
      if (fromMax > 0 && toMax > 0) {
        const ratio = Math.min(1, Math.max(0, from.scrollTop / fromMax));
        const target = ratio * toMax;
        if (Math.abs(to.scrollTop - target) > 1) to.scrollTop = target;
      }
      window.clearTimeout(releaseTimer);
      releaseTimer = window.setTimeout(() => {
        owner = null;
      }, 140);
    };
    const onEditorScroll = follow('editor');
    const onPreviewScroll = follow('preview');
    editorPane.addEventListener('scroll', onEditorScroll, { passive: true });
    previewPane.addEventListener('scroll', onPreviewScroll, { passive: true });

    // Line up the preview with the current editor position as soon as the split opens.
    const editorMax = editorPane.scrollHeight - editorPane.clientHeight;
    const previewMax = previewPane.scrollHeight - previewPane.clientHeight;
    if (editorMax > 0 && previewMax > 0) {
      const ratio = Math.min(1, Math.max(0, editorPane.scrollTop / editorMax));
      previewPane.scrollTop = ratio * previewMax;
    }

    return () => {
      editorPane.removeEventListener('scroll', onEditorScroll);
      previewPane.removeEventListener('scroll', onPreviewScroll);
      window.clearTimeout(releaseTimer);
    };
  }, [paneMode, scrollSync, chapterLoading, editorMode, activeChapter]);

  const handleEditorChange = (next: string) => {
    setContent(next);
    setSaveState('dirty');

    if (autosaveTimerRef.current) {
      window.clearTimeout(autosaveTimerRef.current);
    }
    const ch = activeChapter;
    const bid = book.meta.id;
    autosaveTimerRef.current = window.setTimeout(() => {
      void flushSave(bid, ch, next);
    }, 900);
  };

  // Keep the formatting toolbar in sync with the caret in the visual editor.
  useEffect(() => {
    if (editorMode !== 'visual' || paneMode === 'preview') {
      setActiveFormats((prev) => (Object.keys(prev).length ? {} : prev));
      return;
    }
    const update = () => {
      const selection = window.getSelection();
      const anchor = selection?.anchorNode;
      const element = anchor
        ? anchor.nodeType === Node.ELEMENT_NODE
          ? (anchor as Element)
          : anchor.parentElement
        : null;
      if (!element?.closest('.visual-editor')) {
        setActiveFormats((prev) => (Object.keys(prev).length ? {} : prev));
        return;
      }
      const next = {
        bold: document.queryCommandState('bold'),
        italic: document.queryCommandState('italic'),
        strike: document.queryCommandState('strikeThrough'),
        ul: document.queryCommandState('insertUnorderedList'),
        ol: document.queryCommandState('insertOrderedList')
      };
      setActiveFormats((prev) =>
        prev.bold === next.bold &&
        prev.italic === next.italic &&
        prev.strike === next.strike &&
        prev.ul === next.ul &&
        prev.ol === next.ol
          ? prev
          : next
      );
    };
    document.addEventListener('selectionchange', update);
    return () => document.removeEventListener('selectionchange', update);
  }, [editorMode, paneMode]);

  // Editor-level shortcuts. Ctrl+F is captured so it opens the in-chapter bar
  // instead of the browser search; Ctrl+Shift+P opens the command palette.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const mod = event.ctrlKey || event.metaKey;
      if (!mod) return;
      const key = event.key.toLowerCase();
      if (event.shiftKey && key === 'p') {
        event.preventDefault();
        event.stopPropagation();
        setSearchOpen(false);
        setPaletteOpen((value) => !value);
      } else if (event.shiftKey && key === 'f') {
        event.preventDefault();
        event.stopPropagation();
        setPaletteOpen(false);
        setFindOpen(false);
        setSearchOpen(true);
      } else if (!event.shiftKey && key === 'f') {
        event.preventDefault();
        event.stopPropagation();
        setPaletteOpen(false);
        setSearchOpen(false);
        setFindOpen(true);
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, []);

  const loadSnapshots = async () => {
    if (!activeChapter) return;
    setHistoryBusy(true);
    setHistoryError(null);
    try {
      setSnapshots(await bridge.listChapterSnapshots(book.meta.id, activeChapter));
    } catch (error) {
      setHistoryError(error instanceof Error ? error.message : 'Versiyalarni yuklab bo‘lmadi');
    } finally {
      setHistoryBusy(false);
    }
  };

  const handleOpenHistory = async () => {
    if (!activeChapter) return;
    if (autosaveTimerRef.current) window.clearTimeout(autosaveTimerRef.current);
    await flushSave(book.meta.id, activeChapter, contentRef.current);
    setHistoryOpen(true);
    await loadSnapshots();
  };

  const handleCreateSnapshot = async () => {
    if (!activeChapter) return;
    setHistoryBusy(true);
    setHistoryError(null);
    try {
      await bridge.saveChapterSnapshot(book.meta.id, activeChapter, contentRef.current);
      await loadSnapshots();
      showTempNotice('Versiya tarixga saqlandi');
    } catch (error) {
      setHistoryError(error instanceof Error ? error.message : 'Versiyani saqlab bo‘lmadi');
    } finally {
      setHistoryBusy(false);
    }
  };

  const handleRequestRestore = async (snapshot: ChapterSnapshotInfo) => {
    setHistoryError(null);
    const oldContent = contentRef.current;
    setRestorePreview({ snapshot, loading: true, oldContent, newContent: '' });
    try {
      const res = await bridge.readChapterSnapshot(book.meta.id, activeChapter, snapshot.id);
      setRestorePreview({ snapshot, loading: false, oldContent: contentRef.current, newContent: res.content });
    } catch (error) {
      setRestorePreview(null);
      setHistoryError(error instanceof Error ? error.message : 'Versiyani o‘qib bo‘lmadi');
    }
  };

  const handleRestoreSnapshot = async (snapshot: ChapterSnapshotInfo) => {
    setHistoryBusy(true);
    setHistoryError(null);
    try {
      const current = contentRef.current;
      if (current !== savedContentRef.current) await flushSave(book.meta.id, activeChapter, current);
      await bridge.saveChapterSnapshot(book.meta.id, activeChapter, current);
      const restored = await bridge.restoreChapterSnapshot(book.meta.id, activeChapter, snapshot.id);
      const updatedChapter = await bridge.writeChapter(book.meta.id, activeChapter, restored.content);
      setContent(restored.content);
      setSavedContent(restored.content);
      lastAutoSnapRef.current = { content: restored.content, at: Date.now() };
      setRestorePreview(null);
      setSaveState('saved');
      setSaveError(null);
      const updatedChapters = book.chapters.map((chapter) => chapter.fileName === activeChapter ? updatedChapter : chapter);
      onBookUpdated({ ...book, chapters: updatedChapters, totalWords: updatedChapters.reduce((sum, chapter) => sum + chapter.wordCount, 0) });
      await loadSnapshots();
      showTempNotice('Versiya tiklandi');
    } catch (error) {
      setHistoryError(error instanceof Error ? error.message : 'Versiyani tiklab bo‘lmadi');
    } finally {
      setHistoryBusy(false);
    }
  };

  const handleManualSave = () => {
    if (autosaveTimerRef.current) {
      window.clearTimeout(autosaveTimerRef.current);
    }
    void flushSave(book.meta.id, activeChapterRef.current, contentRef.current);
  };

  const handleSwitchChapter = async (nextFile: string) => {
    if (nextFile === activeChapter) return;
    if (autosaveTimerRef.current) {
      window.clearTimeout(autosaveTimerRef.current);
    }
    if (content !== savedContent && activeChapter) {
      await flushSave(book.meta.id, activeChapter, content);
    }
    // Leave an automatic backup before moving to another chapter.
    if (activeChapter && contentRef.current && contentRef.current !== lastAutoSnapRef.current.content) {
      autoSnapshot(book.meta.id, activeChapter, contentRef.current);
    }
    setActiveChapter(nextFile);
  };

  const handleCreateChapter = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newChapterTitle.trim()) return;
    const updated = await bridge.createChapter(book.meta.id, newChapterTitle.trim());
    onBookUpdated(updated);
    const created = updated.chapters[updated.chapters.length - 1];
    if (created) {
      setActiveChapter(created.fileName);
    }
    setNewChapterTitle('');
    setAddingChapter(false);
  };

  const handleRenameSubmit = async (chapterFile: string) => {
    if (!renameText.trim()) {
      setRenamingFile(null);
      return;
    }
    const updated = await bridge.renameChapter(book.meta.id, chapterFile, renameText.trim());
    onBookUpdated(updated);
    if (chapterFile === activeChapter) {
      const res = await bridge.readChapter(book.meta.id, chapterFile);
      setContent(res.content);
      setSavedContent(res.content);
    }
    setRenamingFile(null);
  };

  const handleDeleteChapter = async (chapterFile: string) => {
    const updated = await bridge.deleteChapter(book.meta.id, chapterFile);
    onBookUpdated(updated);
    setConfirmDeleteFile(null);
    if (chapterFile === activeChapter) {
      setActiveChapter(updated.chapters[0]?.fileName ?? '');
    }
  };

  const handleMoveChapter = async (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= book.chapters.length) return;
    const order = book.chapters.map((c) => c.fileName);
    const [moved] = order.splice(index, 1);
    order.splice(target, 0, moved);
    const updated = await bridge.reorderChapters(book.meta.id, order);
    onBookUpdated(updated);
  };

  const handleDropChapter = async (targetFile: string) => {
    const source = dragFile;
    setDragFile(null);
    setDragOverFile(null);
    if (!source || source === targetFile) return;
    const order = book.chapters.map((c) => c.fileName);
    const from = order.indexOf(source);
    const to = order.indexOf(targetFile);
    if (from < 0 || to < 0) return;
    order.splice(from, 1);
    order.splice(to, 0, source);
    if (order.every((file, index) => file === book.chapters[index]?.fileName)) return;
    const updated = await bridge.reorderChapters(book.meta.id, order);
    onBookUpdated(updated);
  };

  const showTempNotice = (msg: string) => {
    setExportNotice(msg);
    window.setTimeout(() => setExportNotice(null), 3200);
  };

  const chapterEditorNotes = (book.meta.editorNotes ?? []).filter((note) => note.chapterFile === activeChapter);

  const handleNewEditorNote = () => {
    const quote = editorRef.current?.getSelectedText() ?? '';
    if (!quote) {
      showTempNotice('Izoh biriktirish uchun avval matndan parcha belgilang');
      return;
    }
    setNoteQuote(quote);
    setNoteDraft('');
    setEditingNoteId(null);
    setNotesOpen(true);
  };

  const handleEditEditorNote = (note: NonNullable<BookMetadata['editorNotes']>[number]) => {
    setNoteQuote(note.quote);
    setNoteDraft(note.text);
    setEditingNoteId(note.id);
    setNotesOpen(true);
  };

  const handleSaveEditorNote = async () => {
    const text = noteDraft.trim();
    if (!text) return;
    const notes = [...(book.meta.editorNotes ?? [])];
    if (editingNoteId) {
      const index = notes.findIndex((note) => note.id === editingNoteId);
      if (index >= 0) notes[index] = { ...notes[index], quote: noteQuote, text };
    } else {
      notes.unshift({
        id: `note-${Date.now()}`,
        chapterFile: activeChapter,
        quote: noteQuote,
        text,
        createdAt: new Date().toISOString()
      });
    }
    await onUpdateBookMeta({ ...book.meta, editorNotes: notes });
    setNotesOpen(false);
    showTempNotice(editingNoteId ? 'Izoh yangilandi' : 'Izoh saqlandi');
  };

  const handleDeleteEditorNote = async (noteId: string) => {
    const notes = (book.meta.editorNotes ?? []).filter((note) => note.id !== noteId);
    await onUpdateBookMeta({ ...book.meta, editorNotes: notes });
    if (editingNoteId === noteId) setNotesOpen(false);
    showTempNotice('Izoh o‘chirildi');
  };

  const exportBaseName = book.meta.id.startsWith('__file__:')
    ? book.meta.id.slice('__file__:'.length).replace(/\.md$/i, '')
    : book.meta.id;

  const handleExportMd = async () => {
    await flushSave(book.meta.id, activeChapter, content);
    const res = await bridge.exportMarkdown(book.meta.id, `${exportBaseName}.md`);
    if (res?.saved) showTempNotice('Markdown eksport qilindi');
  };

  const handleExportHtml = async () => {
    await flushSave(book.meta.id, activeChapter, content);
    const chaptersData: Array<{ title: string; content: string }> = [];
    for (const ch of book.chapters) {
      const res = await bridge.readChapter(book.meta.id, ch.fileName);
      chaptersData.push({ title: ch.title, content: res.content });
    }
    const html = buildStandaloneBookHtml(book, chaptersData, settings.theme);
    const res = await bridge.exportHtml(book.meta.id, `${exportBaseName}.html`, html);
    if (res?.saved) showTempNotice('HTML kitob saqlandi');
  };

  const previewHtml = useMemo(() => renderMarkdown(content), [content]);
  const outlineHeadings = useMemo(() => extractTocHeadings(content), [content]);
  const handleJumpToHeading = (headingIndex: number) => {
    const lines = content.split(/\r?\n/);
    let currentHeading = -1;
    let targetLine = 1;
    for (let lineIndex = 0; lineIndex < lines.length; lineIndex += 1) {
      const match = lines[lineIndex].match(/^ {0,3}(#{1,3})\s+(.+?)\s*#*\s*$/);
      if (!match) continue;
      currentHeading += 1;
      if (currentHeading === headingIndex) {
        targetLine = lineIndex + 1;
        break;
      }
    }
    setPaneMode('write');
    setEditorMode('markdown');
    window.setTimeout(() => editorRef.current?.jumpToLine?.(targetLine), 0);
  };
  const handleSearchFlush = useCallback(async () => {
    if (autosaveTimerRef.current) {
      window.clearTimeout(autosaveTimerRef.current);
      autosaveTimerRef.current = null;
    }
    await flushSaveRef.current(bookIdRef.current, activeChapterRef.current, contentRef.current);
  }, []);

  const handleSearchJump = async (chapterFile: string, lineNumber: number, query: string) => {
    if (chapterFile === activeChapterRef.current) {
      const occurrence = occurrenceAtLine(contentRef.current, lineNumber, query);
      setSearchOpen(false);
      const delay = paneMode === 'preview' ? 120 : 0;
      if (paneMode === 'preview') setPaneMode('split');
      window.setTimeout(() => editorRef.current?.revealText?.(query, occurrence, false), delay);
      return;
    }
    if (autosaveTimerRef.current) window.clearTimeout(autosaveTimerRef.current);
    if (activeChapterRef.current && contentRef.current !== savedContentRef.current) {
      await flushSave(book.meta.id, activeChapterRef.current, contentRef.current);
    }
    try {
      const res = await bridge.readChapter(book.meta.id, chapterFile);
      pendingRevealRef.current = {
        chapterFile,
        query,
        occurrence: occurrenceAtLine(res.content, lineNumber, query)
      };
    } catch {
      pendingRevealRef.current = { chapterFile, query, occurrence: 0 };
    }
    setSearchOpen(false);
    setActiveChapter(chapterFile);
  };

  // After a search jump into another chapter, reveal the hit once the text is loaded.
  useEffect(() => {
    if (chapterLoading || !activeChapter || loadedChapter !== activeChapter) return;
    const pending = pendingRevealRef.current;
    if (!pending || pending.chapterFile !== activeChapter) return;
    pendingRevealRef.current = null;
    if (paneMode === 'preview') setPaneMode('split');
    window.setTimeout(() => {
      editorRef.current?.revealText?.(pending.query, pending.occurrence, false);
    }, 140);
  }, [chapterLoading, loadedChapter, activeChapter, content, paneMode]);

  // A search result from another book opens this view with a reveal request.
  useEffect(() => {
    if (!revealRequest || revealRequest.bookId !== book.meta.id) return;
    if (chapterLoading || loadedChapter !== revealRequest.chapterFile) return;
    if (revealAppliedKeyRef.current === revealRequest.key) return;
    revealAppliedKeyRef.current = revealRequest.key;
    const occurrence = occurrenceAtLine(contentRef.current, revealRequest.lineNumber, revealRequest.query);
    if (paneMode === 'preview') setPaneMode('split');
    window.setTimeout(() => {
      editorRef.current?.revealText?.(revealRequest.query, occurrence, false);
    }, 140);
    onRevealDone?.();
  }, [revealRequest, chapterLoading, loadedChapter, book.meta.id, content, paneMode, onRevealDone]);

  const restoreDiff = useMemo(() => {
    if (!restorePreview || restorePreview.loading) return [];
    return collapseDiff(diffLines(restorePreview.oldContent, restorePreview.newContent));
  }, [restorePreview]);

  const words = useMemo(() => countWords(content), [content]);
  const chars = content.length;
  const readMinutes = useMemo(() => estimateReadingMinutes(words), [words]);
  const sessionDelta = Math.max(0, words - sessionBase);

  const editAction = (action: () => void) => {
    if (paneMode === 'preview') {
      setPaneMode('write');
      window.setTimeout(action, 90);
    } else {
      action();
    }
  };

  const toggleZen = () => {
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'F11', bubbles: true }));
  };

  const paletteCommands: CommandItem[] = [
    {
      id: 'save',
      group: 'Fayl',
      label: 'Bobni saqlash',
      kbd: 'Ctrl S',
      icon: <Save size={15} />,
      run: handleManualSave
    },
    ...(!isSingleFileBook
      ? [
          {
            id: 'new-chapter',
            group: 'Fayl',
            label: 'Yangi bob qo‘shish',
            icon: <Plus size={15} />,
            run: () => {
              setSidebarOpen(true);
              setAddingChapter(true);
            }
          }
        ]
      : []),
    {
      id: 'history',
      group: 'Fayl',
      label: 'Versiyalar tarixi',
      hint: 'Oxirgi 20 ta nusxani ko‘rish va tiklash',
      icon: <History size={15} />,
      run: () => void handleOpenHistory()
    },
    {
      id: 'notes',
      group: 'Fayl',
      label: 'Tahririy izohlar',
      icon: <MessageSquarePlus size={15} />,
      run: () => setNotesOpen(true)
    },
    {
      id: 'reader',
      group: 'Fayl',
      label: 'O‘qish rejimida ochish',
      kbd: 'Ctrl E',
      icon: <BookOpen size={15} />,
      run: () => {
        void (async () => {
          await flushSave(book.meta.id, activeChapterRef.current, contentRef.current);
          onSwitchToReader(activeChapterRef.current);
        })();
      }
    },
    ...(bridge.isDesktopHost
      ? [
          {
            id: 'export-html',
            group: 'Fayl',
            label: 'HTML kitob sifatida saqlash',
            icon: <Download size={15} />,
            run: () => void handleExportHtml()
          },
          {
            id: 'export-md',
            group: 'Fayl',
            label: 'Markdown (.md) eksport',
            icon: <FileText size={15} />,
            run: () => void handleExportMd()
          }
        ]
      : []),
    {
      id: 'print',
      group: 'Fayl',
      label: 'Chop etish / PDF',
      icon: <Printer size={15} />,
      run: () => window.print()
    },

    {
      id: 'find',
      group: 'Tahrir',
      label: 'Bobdan topish va almashtirish',
      kbd: 'Ctrl F',
      icon: <Search size={15} />,
      run: () => setFindOpen(true)
    },
    {
      id: 'search-all',
      group: 'Tahrir',
      label: 'Butun kitob va kutubxonadan qidirish',
      kbd: 'Ctrl Shift F',
      icon: <BookOpen size={15} />,
      run: () => setSearchOpen(true)
    },
    {
      id: 'undo',
      group: 'Tahrir',
      label: 'Bekor qilish',
      kbd: 'Ctrl Z',
      icon: <Undo2 size={15} />,
      run: () => editAction(() => editorRef.current?.undo?.())
    },
    {
      id: 'redo',
      group: 'Tahrir',
      label: 'Qaytarish',
      hint: 'Ctrl + Shift + Z',
      icon: <Redo2 size={15} />,
      run: () => editAction(() => editorRef.current?.redo?.())
    },

    {
      id: 'h1',
      group: 'Format',
      label: 'Sarlavha 1',
      kbd: 'Ctrl 1',
      icon: <Heading1 size={15} />,
      run: () => editAction(() => editorRef.current?.prefixLine('# '))
    },
    {
      id: 'h2',
      group: 'Format',
      label: 'Sarlavha 2',
      kbd: 'Ctrl 2',
      icon: <Heading2 size={15} />,
      run: () => editAction(() => editorRef.current?.prefixLine('## '))
    },
    {
      id: 'h3',
      group: 'Format',
      label: 'Sarlavha 3',
      kbd: 'Ctrl 3',
      icon: <Heading3 size={15} />,
      run: () => editAction(() => editorRef.current?.prefixLine('### '))
    },
    {
      id: 'bold',
      group: 'Format',
      label: 'Qalin matn',
      kbd: 'Ctrl B',
      icon: <Bold size={15} />,
      run: () => editAction(() => editorRef.current?.wrapSelection('**', '**', 'qalin matn'))
    },
    {
      id: 'italic',
      group: 'Format',
      label: 'Kursiv matn',
      kbd: 'Ctrl I',
      icon: <Italic size={15} />,
      run: () => editAction(() => editorRef.current?.wrapSelection('*', '*', 'kursiv'))
    },
    {
      id: 'strike',
      group: 'Format',
      label: 'Ustidan chizilgan matn',
      icon: <Strikethrough size={15} />,
      run: () => editAction(() => editorRef.current?.wrapSelection('~~', '~~', 'ustidan chizilgan matn'))
    },
    {
      id: 'link',
      group: 'Format',
      label: 'Havola qo‘shish',
      kbd: 'Ctrl K',
      icon: <Link2 size={15} />,
      run: () => editAction(() => editorRef.current?.wrapSelection('[', '](https://)', 'havola matni'))
    },
    {
      id: 'quote',
      group: 'Format',
      label: 'Iqtibos',
      icon: <Quote size={15} />,
      run: () => editAction(() => editorRef.current?.prefixLine('> '))
    },
    {
      id: 'ul',
      group: 'Format',
      label: 'Belgili ro‘yxat',
      icon: <List size={15} />,
      run: () => editAction(() => editorRef.current?.prefixLine('- '))
    },
    {
      id: 'ol',
      group: 'Format',
      label: 'Raqamlangan ro‘yxat',
      icon: <ListOrdered size={15} />,
      run: () => editAction(() => editorRef.current?.prefixLine('1. '))
    },
    {
      id: 'task',
      group: 'Format',
      label: 'Vazifalar ro‘yxati',
      icon: <List size={15} />,
      run: () => editAction(() => editorRef.current?.prefixLine('- [ ] '))
    },
    {
      id: 'inline-code',
      group: 'Format',
      label: 'Qatordagi kod',
      icon: <Code size={15} />,
      run: () => editAction(() => editorRef.current?.wrapSelection('`', '`', 'kod'))
    },
    {
      id: 'code-block',
      group: 'Format',
      label: 'Kod bloki',
      icon: <Code size={15} />,
      run: () => editAction(() => editorRef.current?.insertSnippet('\n```\n\n```\n'))
    },
    {
      id: 'hr',
      group: 'Format',
      label: 'Bo‘lim chizig‘i',
      icon: <Minus size={15} />,
      run: () => editAction(() => editorRef.current?.insertSnippet('\n---\n'))
    },

    {
      id: 'toggle-sidebar',
      group: 'Ko‘rinish',
      label: sidebarOpen ? 'Yon panelni yopish' : 'Yon panelni ochish',
      icon: sidebarOpen ? <PanelLeftClose size={15} /> : <PanelLeftOpen size={15} />,
      run: () => setSidebarOpen((value) => !value)
    },
    {
      id: 'pane-write',
      group: 'Ko‘rinish',
      label: 'Faqat yozish rejimi',
      icon: <Pencil size={15} />,
      run: () => setPaneMode('write')
    },
    {
      id: 'pane-split',
      group: 'Ko‘rinish',
      label: 'Yonma-yon ko‘rinish',
      icon: <Columns2 size={15} />,
      run: () => setPaneMode('split')
    },
    {
      id: 'pane-preview',
      group: 'Ko‘rinish',
      label: 'Sahifa ko‘rinishi',
      icon: <Eye size={15} />,
      run: () => setPaneMode('preview')
    },
    {
      id: 'mode-visual',
      group: 'Ko‘rinish',
      label: 'Visual muharrir',
      icon: <Pencil size={15} />,
      run: () => {
        setPaneMode((value) => (value === 'preview' ? 'split' : value));
        setEditorMode('visual');
      }
    },
    {
      id: 'mode-markdown',
      group: 'Ko‘rinish',
      label: 'Markdown muharrir',
      icon: <FileText size={15} />,
      run: () => {
        setPaneMode((value) => (value === 'preview' ? 'split' : value));
        setEditorMode('markdown');
      }
    },
    {
      id: 'zen',
      group: 'Ko‘rinish',
      label: zenMode ? 'Zen rejimidan chiqish' : 'Zen / fokus rejimi',
      kbd: 'F11',
      icon: <Eye size={15} />,
      run: toggleZen
    },

    ...(book.chapters.length > 1
      ? book.chapters.map((chapter, index) => ({
          id: `chapter-${chapter.fileName}`,
          group: 'Boblar',
          label: `${index + 1}. ${chapter.title}`,
          hint: chapter.fileName === activeChapter ? 'Hozir ochiq' : `${chapter.wordCount} so‘z`,
          icon: <FileText size={15} />,
          run: () => void handleSwitchChapter(chapter.fileName)
        }))
      : [])
  ];

  return (
    <div className="studio-shell">
      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        commands={paletteCommands}
      />
      <SearchPanel
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        book={book}
        books={books}
        activeChapter={activeChapter}
        content={content}
        onFlush={handleSearchFlush}
        onJump={(chapterFile, lineNumber, query) => void handleSearchJump(chapterFile, lineNumber, query)}
        onOpenOtherBook={(bookId, chapterFile, lineNumber, query) => {
          setSearchOpen(false);
          onOpenOtherBook(bookId, chapterFile, lineNumber, query);
        }}
      />
      <FindReplaceBar
        open={findOpen}
        value={content}
        onApply={handleEditorChange}
        onReveal={(query, occurrence, caseSensitive) =>
          editorRef.current?.revealText?.(query, occurrence, caseSensitive)
        }
        onClose={() => setFindOpen(false)}
      />
      {saveError && (
        <div className="studio-toast studio-toast-error glass-panel" role="alert">
          <AlertTriangle size={15} aria-hidden />
          <div className="studio-toast-text">
            <strong>Saqlanmadi</strong>
            <span>{saveError}</span>
          </div>
          <button
            type="button"
            className="btn-soft btn-xs"
            onClick={() => void flushSave(book.meta.id, activeChapterRef.current, contentRef.current)}
          >
            <RefreshCw size={13} /> Qayta urinish
          </button>
          <button
            type="button"
            className="mini-icon-btn"
            onClick={() => setSaveError(null)}
            title="Bildirishnomani yopish"
            aria-label="Bildirishnomani yopish"
          >
            <X size={14} />
          </button>
        </div>
      )}
      {exportNotice && !saveError && (
        <div className="studio-toast glass-panel" role="status">
          {exportNotice}
        </div>
      )}
      {notesOpen && (
        <div className="snapshot-overlay" role="presentation" onMouseDown={(event) => {
          if (event.target === event.currentTarget) setNotesOpen(false);
        }}>
          <section ref={notesDialogRef} tabIndex={-1} className="snapshot-dialog editor-notes-dialog" role="dialog" aria-modal="true" aria-labelledby="editor-notes-title">
            <header className="snapshot-dialog-head">
              <div>
                <h2 id="editor-notes-title">Tahririy izohlar</h2>
                <p>{book.chapters.find((chapter) => chapter.fileName === activeChapter)?.title ?? activeChapter}</p>
              </div>
              <button type="button" className="icon-btn" onClick={() => setNotesOpen(false)} aria-label="Yopish">×</button>
            </header>
            <div className="editor-note-form">
              <label htmlFor="editor-note-quote">Belgilangan matn</label>
              <blockquote className="editor-note-quote">{noteQuote}</blockquote>
              <label htmlFor="editor-note-text">Izoh</label>
              <textarea
                id="editor-note-text"
                value={noteDraft}
                onChange={(event) => setNoteDraft(event.target.value)}
                placeholder="Tahririy qaydingizni yozing..."
                rows={3}
                data-autofocus
              />
              <div className="editor-note-form-actions">
                <button type="button" className="btn-soft btn-xs" onClick={() => setNotesOpen(false)}>Bekor qilish</button>
                <button type="button" className="btn-primary btn-xs" onClick={() => void handleSaveEditorNote()} disabled={!noteDraft.trim()}>
                  <Save size={13} /> {editingNoteId ? 'Yangilash' : 'Saqlash'}
                </button>
              </div>
            </div>
            <div className="editor-notes-list-head">Ushbu bobdagi izohlar ({chapterEditorNotes.length})</div>
            <div className="editor-notes-list">
              {chapterEditorNotes.length === 0 && <p className="snapshot-empty">Hozircha izoh yo‘q.</p>}
              {chapterEditorNotes.map((note) => (
                <article className="editor-note-item" key={note.id}>
                  <blockquote>{note.quote}</blockquote>
                  <p>{note.text}</p>
                  <div className="editor-note-item-footer">
                    <span>{new Date(note.createdAt).toLocaleString()}</span>
                    <div>
                      <button type="button" className="mini-icon-btn" onClick={() => handleEditEditorNote(note)} title="Izohni tahrirlash"><Pencil size={13} /></button>
                      <button type="button" className="mini-icon-btn" onClick={() => void handleDeleteEditorNote(note.id)} title="Izohni o‘chirish"><Trash2 size={13} /></button>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          </section>
        </div>
      )}
      {historyOpen && (
        <div className="snapshot-overlay" role="presentation" onMouseDown={(event) => {
          if (event.target === event.currentTarget) setHistoryOpen(false);
        }}>
          <section ref={historyDialogRef} tabIndex={-1} className="snapshot-dialog" role="dialog" aria-modal="true" aria-labelledby="snapshot-title">
            <header className="snapshot-dialog-head">
              <div>
                <h2 id="snapshot-title">Versiyalar tarixi</h2>
                <p>{book.chapters.find((chapter) => chapter.fileName === activeChapter)?.title ?? activeChapter}</p>
              </div>
              <button type="button" className="icon-btn" onClick={() => setHistoryOpen(false)} aria-label="Yopish">×</button>
            </header>
            {restorePreview && (
              <div className="diff-panel" role="region" aria-label="Versiyani taqqoslash">
                <div className="diff-panel-head">
                  <div>
                    <strong>Taqqoslash</strong>
                    <span>
                      Tanlangan versiya ({new Date(restorePreview.snapshot.createdAt).toLocaleString()}) → joriy matn
                    </span>
                  </div>
                  <button
                    type="button"
                    className="mini-icon-btn"
                    onClick={() => setRestorePreview(null)}
                    title="Taqqoslashni yopish"
                    aria-label="Taqqoslashni yopish"
                  >
                    <X size={14} />
                  </button>
                </div>
                {restorePreview.loading ? (
                  <p className="snapshot-empty">Versiya o‘qilmoqda...</p>
                ) : (
                  <>
                    <div className="diff-body">
                      {restoreDiff.map((line, index) => (
                        <div key={index} className={`diff-line diff-${line.type}`}>
                          <span className="diff-sign" aria-hidden>
                            {line.type === 'add' ? '+' : line.type === 'del' ? '−' : ' '}
                          </span>
                          <span className="diff-text">{line.text || ' '}</span>
                        </div>
                      ))}
                    </div>
                    <div className="diff-panel-actions">
                      <span className="diff-legend">− versiyada bor · + joriy matnda bor</span>
                      <button type="button" className="btn-soft btn-xs" onClick={() => setRestorePreview(null)}>
                        Bekor qilish
                      </button>
                      <button
                        type="button"
                        className="btn-primary btn-xs"
                        disabled={historyBusy}
                        onClick={() => void handleRestoreSnapshot(restorePreview.snapshot)}
                      >
                        <History size={13} /> Versiyani tiklash
                      </button>
                    </div>
                  </>
                )}
              </div>
            )}
            <div className="snapshot-toolbar">
              <span>Oxirgi 40 ta versiya saqlanadi · har 10 daqiqada avtomatik nusxa olinadi</span>
              <button type="button" className="btn-primary btn-xs" onClick={() => void handleCreateSnapshot()} disabled={historyBusy}>
                <Save size={13} /> Hozirgi holatni saqlash
              </button>
            </div>
            {historyError && <p className="snapshot-error">{historyError}</p>}
            {historyBusy && <p className="snapshot-empty">Yuklanmoqda...</p>}
            {!historyBusy && snapshots.length === 0 && <p className="snapshot-empty">Hali versiya yo‘q. Birinchi nusxani yarating.</p>}
            <div className="snapshot-list">
              {snapshots.map((snapshot) => (
                <article className="snapshot-item" key={snapshot.id}>
                  <div className="snapshot-item-meta">
                    <strong>{new Date(snapshot.createdAt).toLocaleString()}</strong>
                    <span>{snapshot.wordCount} so‘z</span>
                  </div>
                  <p>{snapshot.preview || 'Bo‘sh bob'}</p>
                  <button type="button" className="btn-soft btn-xs" disabled={historyBusy} onClick={() => void handleRequestRestore(snapshot)}>Tiklash</button>
                </article>
              ))}
            </div>
          </section>
        </div>
      )}
      {!zenMode && sidebarOpen && (
        <aside className="studio-sidebar glass-sidebar">
          <div className="studio-book-header">
            <div className="studio-book-title" title={book.meta.title}>
              {book.meta.title}
            </div>
            <select
              className="status-select"
              value={book.meta.status}
              onChange={(e) =>
                void onUpdateBookMeta({
                  ...book.meta,
                  status: e.target.value as BookStatus
                })
              }
              aria-label="Kitob holati"
            >
              <option value="draft">Qoralama</option>
              <option value="reading">O&apos;qilmoqda</option>
              <option value="published">Tayyor</option>
            </select>
          </div>

          <div className="sidebar-section-head">
            <span>Boblar ({book.chapters.length})</span>
            {!isSingleFileBook && (
              <button
                type="button"
                className="icon-btn"
                onClick={() => setAddingChapter((v) => !v)}
                title="Yangi bob qo'shish"
              >
                <Plus size={15} />
              </button>
            )}
          </div>

          {addingChapter && (
            <form className="inline-add-form" onSubmit={handleCreateChapter}>
              <input
                type="text"
                value={newChapterTitle}
                onChange={(e) => setNewChapterTitle(e.target.value)}
                placeholder="Bob nomi..."
                autoFocus
              />
              <button type="submit" className="btn-primary btn-xs">
                Qo&apos;shish
              </button>
            </form>
          )}

          {book.chapters.length > 5 && (
            <div className="chapter-filter">
              <Search size={13} aria-hidden />
              <input
                type="text"
                value={chapterFilter}
                onChange={(event) => setChapterFilter(event.target.value)}
                placeholder="Boblardan qidirish..."
                aria-label="Boblarni filtrlash"
                spellCheck={false}
              />
              {chapterFilter && (
                <button
                  type="button"
                  className="mini-icon-btn"
                  onClick={() => setChapterFilter('')}
                  title="Filtrni tozalash"
                  aria-label="Filtrni tozalash"
                >
                  <X size={12} />
                </button>
              )}
            </div>
          )}

          <div className="chapters-list">
            {book.chapters
              .map((ch, idx) => ({ ch, idx }))
              .filter(({ ch }) => {
                const needle = chapterFilter.trim().toLowerCase();
                return !needle || ch.title.toLowerCase().includes(needle);
              })
              .map(({ ch, idx }) => {
              const isActive = ch.fileName === activeChapter;
              const isRenaming = renamingFile === ch.fileName;
              const isConfirmDel = confirmDeleteFile === ch.fileName;

              return (
                <div
                  key={ch.fileName}
                  className={`chapter-row ${isActive ? 'active' : ''} ${dragFile === ch.fileName ? 'dragging' : ''} ${dragOverFile === ch.fileName && dragFile !== ch.fileName ? 'drag-over' : ''}`}
                  draggable={!isSingleFileBook && !isRenaming}
                  onDragStart={(event) => {
                    setDragFile(ch.fileName);
                    event.dataTransfer.effectAllowed = 'move';
                    event.dataTransfer.setData('text/plain', ch.fileName);
                  }}
                  onDragOver={(event) => {
                    if (!dragFile) return;
                    event.preventDefault();
                    event.dataTransfer.dropEffect = 'move';
                    if (dragOverFile !== ch.fileName) setDragOverFile(ch.fileName);
                  }}
                  onDragLeave={() => {
                    if (dragOverFile === ch.fileName) setDragOverFile(null);
                  }}
                  onDrop={(event) => {
                    event.preventDefault();
                    void handleDropChapter(ch.fileName);
                  }}
                  onDragEnd={() => {
                    setDragFile(null);
                    setDragOverFile(null);
                  }}
                >
                  {isRenaming ? (
                    <form
                      className="rename-form"
                      onSubmit={(e) => {
                        e.preventDefault();
                        void handleRenameSubmit(ch.fileName);
                      }}
                    >
                      <input
                        type="text"
                        value={renameText}
                        onChange={(e) => setRenameText(e.target.value)}
                        onBlur={() => void handleRenameSubmit(ch.fileName)}
                        autoFocus
                      />
                    </form>
                  ) : (
                    <button
                      type="button"
                      className="chapter-select-btn"
                      onClick={() => void handleSwitchChapter(ch.fileName)}
                    >
                      <span className="ch-idx">{idx + 1}.</span>
                      <span className="ch-name">{ch.title}</span>
                      <span className="ch-words">{ch.wordCount}</span>
                    </button>
                  )}

                  {!isSingleFileBook && !isRenaming && (
                    <div className="chapter-row-actions">
                      {idx > 0 && (
                        <button
                          type="button"
                          className="mini-icon-btn"
                          onClick={() => void handleMoveChapter(idx, -1)}
                          title="Yuqoriga"
                        >
                          <ArrowUp size={12} />
                        </button>
                      )}
                      {idx < book.chapters.length - 1 && (
                        <button
                          type="button"
                          className="mini-icon-btn"
                          onClick={() => void handleMoveChapter(idx, 1)}
                          title="Pastga"
                        >
                          <ArrowDown size={12} />
                        </button>
                      )}
                      <button
                        type="button"
                        className="mini-icon-btn"
                        onClick={() => {
                          setRenamingFile(ch.fileName);
                          setRenameText(ch.title);
                        }}
                        title="Nomini o'zgartirish"
                      >
                        <Pencil size={12} />
                      </button>
                      {book.chapters.length > 1 &&
                        (isConfirmDel ? (
                          <button
                            type="button"
                            className="btn-danger-xs"
                            onClick={() => void handleDeleteChapter(ch.fileName)}
                          >
                            Ha
                          </button>
                        ) : (
                          <button
                            type="button"
                            className="mini-icon-btn"
                            onClick={() => setConfirmDeleteFile(ch.fileName)}
                            title="Bobni o'chirish"
                          >
                            <Trash2 size={12} />
                          </button>
                        ))}
                    </div>
                  )}
                </div>
              );
            })}
            {chapterFilter.trim() &&
              !book.chapters.some((ch) => ch.title.toLowerCase().includes(chapterFilter.trim().toLowerCase())) && (
                <p className="snapshot-empty">Bob topilmadi.</p>
              )}
            {activeChapter && outlineHeadings.length > 0 && (
              <div className="chapter-outline" aria-label="Bob sarlavhalari">
                <div className="chapter-outline-title">Bob ichidagi sarlavhalar</div>
                {outlineHeadings.map((heading, headingIndex) => (
                  <button
                    key={heading.id}
                    type="button"
                    className={`chapter-outline-item level-${heading.level}`}
                    onClick={() => handleJumpToHeading(headingIndex)}
                    title="Sarlavhaga o'tish"
                  >
                    <span className="chapter-outline-marker">H{heading.level}</span>
                    <span>{heading.text}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="studio-sidebar-footer">
            <div className="export-label">Eksport</div>
            <div className="export-actions">
              {bridge.isDesktopHost && (
                <>
                  <button
                    type="button"
                    className="btn-soft btn-xs"
                    onClick={() => void handleExportHtml()}
                    title="Chiroyli HTML sahifa sifatida saqlash"
                  >
                    <Download size={13} />
                    <span>HTML</span>
                  </button>
                  <button
                    type="button"
                    className="btn-soft btn-xs"
                    onClick={() => void handleExportMd()}
                    title="Barcha boblarni bitta .md faylga birlashtirish"
                  >
                    <FileText size={13} />
                    <span>.MD</span>
                  </button>
                </>
              )}
              <button
                type="button"
                className="btn-soft btn-xs"
                onClick={() => window.print()}
                title="Chop etish / PDF"
              >
                <Printer size={13} />
                <span>PDF</span>
              </button>
            </div>
          </div>
        </aside>
      )}

      <div className="studio-main">
        <div className="studio-toolbar">
          <div className="studio-toolbar-left">
            {!zenMode && (
              <button
                type="button"
                className="icon-btn"
                onClick={() => setSidebarOpen((v) => !v)}
                title={sidebarOpen ? 'Panelni yopish' : 'Panelni ochish'}
              >
                {sidebarOpen ? <PanelLeftClose size={16} /> : <PanelLeftOpen size={16} />}
              </button>
            )}

            <div className="history-group">
              <button
                type="button"
                className="tool-btn"
                onClick={() => editorRef.current?.undo?.()}
                title="Bekor qilish (Ctrl+Z)"
                aria-label="Bekor qilish"
              >
                <Undo2 size={15} />
              </button>
              <button
                type="button"
                className="tool-btn"
                onClick={() => editorRef.current?.redo?.()}
                title="Qaytarish (Ctrl+Shift+Z)"
                aria-label="Qaytarish"
              >
                <Redo2 size={15} />
              </button>
            </div>
            <div className="format-group">
              <button
                type="button"
                className="tool-btn"
                onClick={() => editorRef.current?.prefixLine('# ')}
                title="Katta sarlavha (H1) — Ctrl+1"
              >
                <Heading1 size={15} />
              </button>
              <button
                type="button"
                className="tool-btn"
                onClick={() => editorRef.current?.prefixLine('## ')}
                title="Bo'lim sarlavhasi (H2) — Ctrl+2"
              >
                <Heading2 size={15} />
              </button>
              <button
                type="button"
                className="tool-btn"
                onClick={() => editorRef.current?.prefixLine('### ')}
                title="Kichik sarlavha (H3) — Ctrl+3"
              >
                <Heading3 size={15} />
              </button>
              <span className="tool-sep" aria-hidden />
              <button
                type="button"
                className={`tool-btn ${activeFormats.bold ? 'active' : ''}`}
                onClick={() => editorRef.current?.wrapSelection('**', '**', 'qalin matn')}
                title="Qalin (Ctrl+B)"
              >
                <Bold size={14} />
              </button>
              <button
                type="button"
                className={`tool-btn ${activeFormats.italic ? 'active' : ''}`}
                onClick={() => editorRef.current?.wrapSelection('*', '*', 'kursiv')}
                title="Kursiv (Ctrl+I)"
              >
                <Italic size={14} />
              </button>
              <button
                type="button"
                className={`tool-btn ${activeFormats.strike ? 'active' : ''}`}
                onClick={() => editorRef.current?.wrapSelection('~~', '~~', 'ustidan chizilgan matn')}
                title="Ustidan chizish"
              >
                <Strikethrough size={14} />
              </button>
              <span className="tool-sep" aria-hidden />
              <button
                type="button"
                className="tool-btn"
                onClick={() => editorRef.current?.prefixLine('> ')}
                title="Iqtibos"
              >
                <Quote size={14} />
              </button>
              <button
                type="button"
                className={`tool-btn ${activeFormats.ul ? 'active' : ''}`}
                onClick={() => editorRef.current?.prefixLine('- ')}
                title="Belgili ro'yxat"
              >
                <List size={15} />
              </button>
              <button
                type="button"
                className={`tool-btn ${activeFormats.ol ? 'active' : ''}`}
                onClick={() => editorRef.current?.prefixLine('1. ')}
                title="Raqamlangan ro'yxat"
              >
                <ListOrdered size={15} />
              </button>
              <span className="tool-sep" aria-hidden />
              <button
                type="button"
                className="tool-btn"
                onClick={() => editorRef.current?.wrapSelection('[', '](https://)', 'havola matni')}
                title="Havola qo'shish (Ctrl+K)"
              >
                <Link2 size={14} />
              </button>
              <button
                type="button"
                className="tool-btn"
                onClick={() => editorRef.current?.insertSnippet('\n\`\`\`\n\n\`\`\`\n')}
                title="Kod bloki"
              >
                <Code size={14} />
              </button>
              <button
                type="button"
                className="tool-btn"
                onClick={() => editorRef.current?.insertSnippet('\n---\n')}
                title="Bo'lim chizig'i"
              >
                <Minus size={14} />
              </button>
            </div>
          </div>

          <div className="studio-toolbar-right">
            <button
              type="button"
              className="btn-soft btn-sm palette-trigger"
              onClick={() => setPaletteOpen(true)}
              title="Buyruqlar paneli (Ctrl+Shift+P)"
            >
              <Command size={14} />
              <span>Buyruqlar</span>
            </button>
            <button
              type="button"
              className={`btn-soft btn-sm ${findOpen ? 'active' : ''}`}
              onClick={() => setFindOpen((value) => !value)}
              title="Bobdan topish va almashtirish (Ctrl+F)"
              aria-label="Bobdan topish va almashtirish"
            >
              <Search size={14} />
            </button>
            <button
              type="button"
              className="btn-soft btn-sm"
              onClick={() => setSearchOpen(true)}
              title="Butun kitob va kutubxonadan qidirish (Ctrl+Shift+F)"
              aria-label="Butun kitob va kutubxonadan qidirish"
            >
              <BookOpen size={14} />
              <span className="search-trigger-label">Kitobdan</span>
            </button>
            <div className="segmented editor-mode-switch" aria-label="Tahrirlash rejimi">
              <button type="button" className={editorMode === 'visual' ? 'active' : ''} onClick={() => setEditorMode('visual')}>Visual</button>
              <button type="button" className={editorMode === 'markdown' ? 'active' : ''} onClick={() => setEditorMode('markdown')}>Markdown</button>
            </div>
            <div className="segmented">
              <button
                type="button"
                className={paneMode === 'write' ? 'active' : ''}
                onClick={() => setPaneMode('write')}
                title="Faqat yozish"
              >
                <Pencil size={13} />
                <span>Yozish</span>
              </button>
              <button
                type="button"
                className={paneMode === 'split' ? 'active' : ''}
                onClick={() => setPaneMode('split')}
                title="Yonma-yon jonli ko'rish"
              >
                <Columns2 size={13} />
                <span>Yonma-yon</span>
              </button>
              <button
                type="button"
                className={paneMode === 'preview' ? 'active' : ''}
                onClick={() => setPaneMode('preview')}
                title="Sahifa ko'rinishi"
              >
                <Eye size={13} />
                <span>Ko&apos;rish</span>
              </button>
            </div>

            {paneMode === 'split' && (
              <button
                type="button"
                className={`btn-soft btn-sm ${scrollSync ? 'active' : ''}`}
                onClick={() => setScrollSync((value) => !value)}
                aria-pressed={scrollSync}
                title={scrollSync ? 'Yon panelni sinxron aylantirish — o‘chirish uchun bosing' : 'Yon panelni sinxron aylantirish — yoqish uchun bosing'}
              >
                <Link2 size={14} />
                <span>Sinxron</span>
              </button>
            )}

            <button
              type="button"
              className="btn-soft btn-sm"
              onClick={handleNewEditorNote}
              title="Belgilangan matnga izoh qo‘shish"
            >
              <MessageSquarePlus size={14} />
              <span>Izohlar ({chapterEditorNotes.length})</span>
            </button>

            <button
              type="button"
              className="btn-soft btn-sm"
              onClick={() => void handleOpenHistory()}
              title="Bob versiyalari tarixi"
            >
              <History size={14} />
              <span>Tarix</span>
            </button>

            <button
              type="button"
              className={`save-pill ${saveState}`}
              onClick={handleManualSave}
              title={lastSavedAt ? `Saqlash (Ctrl+S) · oxirgi saqlash ${lastSavedAt}` : 'Saqlash (Ctrl+S)'}
            >
              {saveState === 'saved' ? (
                <Check size={13} />
              ) : saveState === 'error' ? (
                <AlertTriangle size={13} />
              ) : (
                <Save size={13} />
              )}
              <span>
                {saveState === 'saving'
                  ? 'Saqlanmoqda...'
                  : saveState === 'error'
                    ? 'Saqlanmadi — qayta urinish'
                    : saveState === 'dirty'
                      ? 'Saqlash'
                      : 'Saqlandi'}
              </span>
            </button>

            <button
              type="button"
              className="btn-soft btn-sm"
              onClick={async () => {
                await flushSave(book.meta.id, activeChapter, content);
                onSwitchToReader(activeChapter);
              }}
              title="O'qish rejimida ochish (Ctrl+E)"
            >
              <BookOpen size={14} />
              <span>O&apos;qish</span>
            </button>
          </div>
        </div>

        <div ref={workspaceRef} className={`studio-workspace pane-${paneMode}`}>
          {paneMode !== 'preview' && (
            <div className="studio-editor-pane">
              <div className="studio-sheet">
                {chapterLoading ? (
                  <div className="studio-skeleton" role="status" aria-label="Bob ochilmoqda">
                    <div className="skeleton skeleton-title" />
                    <div className="skeleton" />
                    <div className="skeleton" />
                    <div className="skeleton skeleton-short" />
                    <div className="skeleton skeleton-subtitle" />
                    <div className="skeleton" />
                    <div className="skeleton skeleton-medium" />
                    <div className="skeleton skeleton-short" />
                  </div>
                ) : editorMode === 'visual' ? (
                  <VisualMarkdownEditor
                    ref={editorRef}
                    value={content}
                    onChange={handleEditorChange}
                    onSave={handleManualSave}
                    fontClass={settings.customFontFamily ? 'font-custom' : `font-${settings.fontFamily}`}
                    fontSize={settings.fontSize}
                    lineHeight={settings.lineHeight}
                  />
                ) : (
                  <MarkdownEditor
                    ref={editorRef}
                    value={content}
                    onChange={handleEditorChange}
                    onSave={handleManualSave}
                    fontClass={settings.customFontFamily ? 'font-custom' : `font-${settings.fontFamily}`}
                    fontSize={settings.fontSize}
                    lineHeight={settings.lineHeight}
                  />
                )}
              </div>
            </div>
          )}

          {paneMode !== 'write' && (
            <div className="studio-preview-pane">
              <article
                className={`reader-paper preview-paper font-${settings.fontFamily} width-${settings.columnWidth}`}
                style={{
                  fontSize: `${settings.fontSize}px`,
                  lineHeight: settings.lineHeight
                }}
              >
                {chapterLoading ? (
                  <div className="reader-skeleton" role="status" aria-label="Ko'rinish tayyorlanmoqda">
                    <div className="skeleton skeleton-title" />
                    <div className="skeleton skeleton-meta" />
                    <div className="skeleton" />
                    <div className="skeleton" />
                    <div className="skeleton skeleton-short" />
                    <div className="skeleton skeleton-subtitle" />
                    <div className="skeleton" />
                    <div className="skeleton skeleton-medium" />
                  </div>
                ) : (
                  <div
                    className="markdown-prose"
                    dangerouslySetInnerHTML={{ __html: previewHtml }}
                  />
                )}
              </article>
            </div>
          )}
        </div>

        <footer className="studio-statusbar">
          <div className="status-left">
            <code>{activeChapter || '—'}</code>
          </div>
          <div className="status-right">
            {sessionDelta > 0 && (
              <>
                <span className="status-session">Sessiya: +{sessionDelta} so&apos;z</span>
                <span className="dot">•</span>
              </>
            )}
            <span>{words} so&apos;z</span>
            <span className="dot">•</span>
            <span>{chars} belgi</span>
            <span className="dot">•</span>
            <span>~{readMinutes} daq o&apos;qish</span>
            <span className="dot">•</span>
            <span>Jami kitob: {book.totalWords} so&apos;z</span>
            {lastSavedAt && (
              <>
                <span className="dot">•</span>
                <span className="status-saved">Saqlangan: {lastSavedAt}</span>
              </>
            )}
          </div>
        </footer>
      </div>
    </div>
  );
}
