import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  AlertTriangle,
  Braces,
  CaseSensitive,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  ExternalLink,
  FileCode2,
  FileJson,
  FilePlus2,
  FileText,
  Folder,
  FolderOpen,
  FolderPlus,
  Hash,
  Loader2,
  Monitor,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
  Pencil,
  Radio,
  RefreshCw,
  Replace,
  ReplaceAll,
  Save,
  Search,
  Smartphone,
  Tablet,
  Trash2,
  Upload,
  X
} from 'lucide-react';
import { bridge } from '../lib/bridge';
import {
  baseNameOf,
  extOf,
  formatBytes,
  starterContentFor,
  validateCodeFileName,
  validateFolderName
} from '../lib/codeFiles';
import { detectLanguage, languageLabel } from '../lib/codeLangs';
import { findMatches } from '../lib/codeSearch';
import { buildCodeTree, type CodeTreeNode } from '../lib/codeTree';
import { buildLivePreview, type LivePreviewResult } from '../lib/livePreview';
import { useDialog } from '../lib/useDialog';
import { CodeEditor, type CodeEditorHandle, type CursorInfo } from './CodeEditor';
import type { CodeFileInfo, ThemeMode } from '../types/book';

type SaveState = 'idle' | 'saving' | 'saved' | 'error';
type DeviceWidth = 'desktop' | 'tablet' | 'mobile';
type DialogState = {
  mode: 'new' | 'rename' | 'delete' | 'new-folder' | 'delete-folder';
  target?: string;
} | null;

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : 'Xatolik yuz berdi';
}

function FileIcon({ name, size = 15 }: { name: string; size?: number }) {
  const ext = extOf(name);
  if (['html', 'htm', 'xml', 'svg'].includes(ext)) return <FileCode2 size={size} className="f-ico f-html" />;
  if (ext === 'css') return <Hash size={size} className="f-ico f-css" />;
  if (['js', 'mjs', 'jsx', 'ts', 'tsx'].includes(ext)) return <Braces size={size} className="f-ico f-js" />;
  if (ext === 'json') return <FileJson size={size} className="f-ico f-json" />;
  if (ext === 'md' || ext === 'markdown') return <FileText size={size} className="f-ico f-md" />;
  if (ext === 'py') return <FileCode2 size={size} className="f-ico f-py" />;
  if (ext === 'sql') return <FileCode2 size={size} className="f-ico f-sql" />;
  if (['cs', 'java', 'c', 'cpp', 'h'].includes(ext)) return <FileCode2 size={size} className="f-ico f-cs" />;
  return <FileText size={size} className="f-ico" />;
}

interface CodeViewProps {
  theme: ThemeMode;
  zenMode: boolean;
}

export function CodeView({ theme, zenMode }: CodeViewProps) {
  const [fileList, setFileList] = useState<CodeFileInfo[]>([]);
  const [folders, setFolders] = useState<string[]>([]);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [files, setFiles] = useState<Record<string, string>>({});
  const [activeFile, setActiveFile] = useState<string | null>(null);
  const [tabs, setTabs] = useState<string[]>([]);
  const [dirty, setDirty] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [filter, setFilter] = useState('');
  const [previewOpen, setPreviewOpen] = useState(true);
  const [liveOn, setLiveOn] = useState(true);
  const [wrap, setWrap] = useState(false);
  const [cursor, setCursor] = useState<CursorInfo>({ line: 1, col: 1, selected: 0 });
  const [preview, setPreview] = useState<LivePreviewResult | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [device, setDevice] = useState<DeviceWidth>('desktop');
  const [saveState, setSaveState] = useState<SaveState>('idle');
  const [notice, setNotice] = useState<string | null>(null);
  const [dialog, setDialog] = useState<DialogState>(null);
  const [dialogValue, setDialogValue] = useState('');
  const [dialogError, setDialogError] = useState<string | null>(null);
  const [findOpen, setFindOpen] = useState(false);
  const [replaceOpen, setReplaceOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [replacement, setReplacement] = useState('');
  const [caseSensitive, setCaseSensitive] = useState(false);
  const [matchIndex, setMatchIndex] = useState(0);

  const filesRef = useRef<Record<string, string>>(files);
  const activeNameRef = useRef<string | null>(activeFile);
  const tabsRef = useRef<string[]>(tabs);
  const dirtyRef = useRef<Set<string>>(dirty);
  const themeRef = useRef<ThemeMode>(theme);
  const saveTimersRef = useRef<Record<string, number>>({});
  const noticeTimerRef = useRef<number | null>(null);
  const previewFrameRef = useRef<HTMLIFrameElement>(null);
  const editorRef = useRef<CodeEditorHandle>(null);
  const findInputRef = useRef<HTMLInputElement>(null);

  filesRef.current = files;
  activeNameRef.current = activeFile;
  tabsRef.current = tabs;
  dirtyRef.current = dirty;
  themeRef.current = theme;

  const showNotice = useCallback((text: string) => {
    setNotice(text);
    if (noticeTimerRef.current) window.clearTimeout(noticeTimerRef.current);
    noticeTimerRef.current = window.setTimeout(() => setNotice(null), 2400);
  }, []);

  const saveFile = useCallback(
    async (name: string): Promise<boolean> => {
      const content = filesRef.current[name];
      if (content === undefined) return true;
      const timers = saveTimersRef.current;
      if (timers[name]) {
        window.clearTimeout(timers[name]);
        delete timers[name];
      }
      setSaveState('saving');
      try {
        const info = await bridge.writeCodeFile(name, content);
        setFileList((prev) => prev.map((f) => (f.name === name ? info : f)));
        if (filesRef.current[name] === content) {
          if (dirtyRef.current.has(name)) {
            const nextDirty = new Set(dirtyRef.current);
            nextDirty.delete(name);
            dirtyRef.current = nextDirty;
            setDirty((prev) => {
              if (!prev.has(name)) return prev;
              const next = new Set(prev);
              next.delete(name);
              return next;
            });
          }
          setSaveState('saved');
        }
        return true;
      } catch (err) {
        setSaveState('error');
        showNotice(`Saqlanmadi: ${errorMessage(err)}`);
        return false;
      }
    },
    [showNotice]
  );

  const handleSaveNow = useCallback(() => {
    const name = activeNameRef.current;
    if (name) void saveFile(name);
  }, [saveFile]);

  // Initial load: list workspace files and open index.html (or the first file).
  useEffect(() => {
    let mounted = true;
    void (async () => {
      try {
        const list = await bridge.listCodeFiles();
        if (!mounted) return;
        setFileList(list);
        try {
          const folderList = await bridge.listCodeFolders();
          if (mounted) setFolders(folderList);
        } catch {
          // Folder listing is optional; the tree still builds from file paths.
        }
        const first =
          list.find((f) => f.name.toLowerCase() === 'index.html') ??
          list.find((f) => ['html', 'htm'].includes(extOf(f.name))) ??
          list[0];
        if (first) {
          const res = await bridge.readCodeFile(first.name);
          if (!mounted) return;
          filesRef.current = { [first.name]: res.content };
          setFiles({ [first.name]: res.content });
          activeNameRef.current = first.name;
          setActiveFile(first.name);
          setTabs([first.name]);
        }
      } catch (err) {
        if (mounted) setLoadError(errorMessage(err));
      } finally {
        if (mounted) setLoading(false);
      }
    })();
    return () => {
      mounted = false;
    };
  }, []);

  // Save pending edits when leaving the code section and clear timers.
  useEffect(() => {
    return () => {
      for (const name of Array.from(dirtyRef.current)) {
        const content = filesRef.current[name];
        if (content !== undefined) void bridge.writeCodeFile(name, content);
      }
      for (const id of Object.values(saveTimersRef.current)) window.clearTimeout(id);
      saveTimersRef.current = {};
      if (noticeTimerRef.current) window.clearTimeout(noticeTimerRef.current);
    };
  }, []);

  // Window close: save unsaved files first, then close the desktop window.
  useEffect(() => {
    const onCloseRequested = () => {
      void (async () => {
        for (const name of Array.from(dirtyRef.current)) {
          await saveFile(name);
        }
        await bridge.close(true);
      })();
    };
    window.addEventListener('studio:flush-and-close', onCloseRequested);
    return () => window.removeEventListener('studio:flush-and-close', onCloseRequested);
  }, [saveFile]);

  const openFind = useCallback(() => {
    const selected = editorRef.current?.getSelectedText() ?? '';
    if (selected && !selected.includes('\n')) {
      setQuery(selected);
      setMatchIndex(0);
    }
    setFindOpen(true);
  }, []);

  const closeFind = useCallback(() => {
    setFindOpen(false);
    setReplaceOpen(false);
    editorRef.current?.clearSearch();
    editorRef.current?.focus();
  }, []);

  // Global Ctrl+S and Ctrl+F inside the code section.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey)) return;
      const key = event.key.toLowerCase();
      if (key === 's') {
        event.preventDefault();
        handleSaveNow();
      } else if (key === 'f') {
        event.preventDefault();
        openFind();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [handleSaveNow, openFind]);

  const runPreview = useCallback(() => {
    const name = activeNameRef.current;
    if (!name || filesRef.current[name] === undefined) {
      setPreview(null);
      return;
    }
    setPreview(buildLivePreview(filesRef.current, name, themeRef.current));
    setPreviewError(null);
  }, []);

  const activeContent = activeFile !== null ? files[activeFile] : undefined;

  // In-file search and replace (Ctrl+F). The editor only renders highlights;
  // all query state lives here so it survives tab switches.
  const matches = useMemo(
    () => (query && activeContent !== undefined ? findMatches(activeContent, query, caseSensitive) : []),
    [activeContent, query, caseSensitive]
  );
  const matchCount = matches.length;
  const safeIndex = matchCount ? Math.min(matchIndex, matchCount - 1) : 0;

  useEffect(() => {
    const editor = editorRef.current;
    if (!editor) return;
    if (!findOpen || !query) {
      editor.clearSearch();
      return;
    }
    editor.setSearch(query, caseSensitive, safeIndex);
  }, [findOpen, query, caseSensitive, safeIndex, activeFile]);

  useEffect(() => {
    if (!findOpen) return;
    const input = findInputRef.current;
    if (input) {
      input.focus();
      input.select();
    }
  }, [findOpen]);

  const stepMatch = (delta: number) => {
    if (matchCount === 0) return;
    setMatchIndex((prev) => (Math.min(prev, matchCount - 1) + delta + matchCount) % matchCount);
  };

  const handleReplaceCurrent = () => {
    if (!query || matchCount === 0) return;
    editorRef.current?.replaceMatch(query, caseSensitive, safeIndex, replacement);
  };

  const handleReplaceAll = () => {
    if (!query || matchCount === 0) return;
    const total = editorRef.current?.replaceAll(query, caseSensitive, replacement) ?? 0;
    setMatchIndex(0);
    if (total > 0) showNotice(`${total} ta almashtirildi`);
  };

  // Refresh right away when the preview opens, the active file changes or the theme changes.
  useEffect(() => {
    if (!previewOpen) return;
    runPreview();
  }, [previewOpen, activeFile, theme, runPreview]);

  // Live mode: refresh shortly after edits stop.
  useEffect(() => {
    if (!previewOpen || !liveOn || activeContent === undefined || !activeFile) return;
    const id = window.setTimeout(runPreview, 420);
    return () => window.clearTimeout(id);
  }, [previewOpen, liveOn, activeContent, activeFile, runPreview]);

  // Runtime errors from the sandboxed preview frame.
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      const frame = previewFrameRef.current;
      if (!frame || event.source !== frame.contentWindow) return;
      const data = event.data as { __studioPreviewError?: unknown } | null;
      if (data && typeof data.__studioPreviewError === 'string') {
        setPreviewError(data.__studioPreviewError.slice(0, 300));
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, []);

  const openFile = async (name: string) => {
    activeNameRef.current = name;
    setActiveFile(name);
    setTabs((prev) => (prev.includes(name) ? prev : [...prev, name]));
    if (filesRef.current[name] === undefined) {
      try {
        const res = await bridge.readCodeFile(name);
        filesRef.current = { ...filesRef.current, [name]: res.content };
        setFiles((prev) => ({ ...prev, [name]: res.content }));
      } catch (err) {
        showNotice(`Ochilmadi: ${errorMessage(err)}`);
      }
    }
  };

  const handleEditorChange = useCallback(
    (next: string) => {
      const name = activeNameRef.current;
      if (!name) return;
      filesRef.current = { ...filesRef.current, [name]: next };
      setFiles((prev) => ({ ...prev, [name]: next }));
      if (!dirtyRef.current.has(name)) {
        const nextDirty = new Set(dirtyRef.current);
        nextDirty.add(name);
        dirtyRef.current = nextDirty;
        setDirty(nextDirty);
      }
      setSaveState('idle');
      const timers = saveTimersRef.current;
      if (timers[name]) window.clearTimeout(timers[name]);
      timers[name] = window.setTimeout(() => {
        void saveFile(name);
      }, 800);
    },
    [saveFile]
  );

  const closeTab = (name: string) => {
    if (dirtyRef.current.has(name)) void saveFile(name);
    const currentTabs = tabsRef.current;
    const index = currentTabs.indexOf(name);
    const remaining = currentTabs.filter((t) => t !== name);
    tabsRef.current = remaining;
    setTabs(remaining);
    if (activeNameRef.current === name) {
      const next = remaining[Math.min(index, remaining.length - 1)] ?? null;
      activeNameRef.current = next;
      setActiveFile(next);
    }
  };

  const openDialog = (
    mode: 'new' | 'rename' | 'delete' | 'new-folder' | 'delete-folder',
    target?: string
  ) => {
    setDialog({ mode, target });
    setDialogValue(mode === 'rename' && target ? target : '');
    setDialogError(null);
  };

  const closeDialog = () => setDialog(null);
  const dialogRef = useDialog<HTMLDivElement>(Boolean(dialog), closeDialog);

  const handleDialogSubmit = async () => {
    if (!dialog) return;

    if (dialog.mode === 'delete') {
      if (!dialog.target) return;
      try {
        const list = await bridge.deleteCodeFile(dialog.target);
        const target = dialog.target;
        const timers = saveTimersRef.current;
        if (timers[target]) {
          window.clearTimeout(timers[target]);
          delete timers[target];
        }
        setFileList(list);
        const nextFiles = { ...filesRef.current };
        delete nextFiles[target];
        filesRef.current = nextFiles;
        setFiles(nextFiles);
        if (dirtyRef.current.has(target)) {
          const nextDirty = new Set(dirtyRef.current);
          nextDirty.delete(target);
          dirtyRef.current = nextDirty;
          setDirty(nextDirty);
        }
        const currentTabs = tabsRef.current;
        const index = currentTabs.indexOf(target);
        const remaining = currentTabs.filter((t) => t !== target);
        tabsRef.current = remaining;
        setTabs(remaining);
        if (activeNameRef.current === target) {
          const next = remaining[Math.min(index, remaining.length - 1)] ?? null;
          activeNameRef.current = next;
          setActiveFile(next);
        }
        closeDialog();
        showNotice(`${target} o‘chirildi`);
      } catch (err) {
        setDialogError(errorMessage(err));
      }
      return;
    }

    if (dialog.mode === 'delete-folder') {
      const folder = dialog.target;
      if (!folder) return;
      try {
        const list = await bridge.deleteCodeFolder(folder);
        const prefix = folder + '/';
        setFileList(list);
        setFolders((prev) => prev.filter((f) => f !== folder && !f.startsWith(prefix)));
        const nextFiles = { ...filesRef.current };
        for (const key of Object.keys(nextFiles)) {
          if (key.startsWith(prefix)) delete nextFiles[key];
        }
        filesRef.current = nextFiles;
        setFiles(nextFiles);
        const nextDirty = new Set(Array.from(dirtyRef.current).filter((key) => !key.startsWith(prefix)));
        dirtyRef.current = nextDirty;
        setDirty(nextDirty);
        const timers = saveTimersRef.current;
        for (const key of Object.keys(timers)) {
          if (key.startsWith(prefix)) {
            window.clearTimeout(timers[key]);
            delete timers[key];
          }
        }
        const remaining = tabsRef.current.filter((t) => !t.startsWith(prefix));
        tabsRef.current = remaining;
        setTabs(remaining);
        if (activeNameRef.current?.startsWith(prefix)) {
          const next = remaining[remaining.length - 1] ?? null;
          activeNameRef.current = next;
          setActiveFile(next);
        }
        closeDialog();
        showNotice(`${folder} papkasi o‘chirildi`);
      } catch (err) {
        setDialogError(errorMessage(err));
      }
      return;
    }

    const raw = dialogValue.trim().replace(/\\/g, '/');

    if (dialog.mode === 'new-folder') {
      const parent = dialog.target ?? '';
      const folderPath = parent ? `${parent}/${raw.replace(/^\/+|\/+$/g, '')}` : raw.replace(/^\/+|\/+$/g, '');
      const validation = validateFolderName(folderPath);
      if (validation) {
        setDialogError(validation);
        return;
      }
      if (folders.some((f) => f.toLowerCase() === folderPath.toLowerCase())) {
        setDialogError('Bunday papka allaqachon mavjud.');
        return;
      }
      try {
        const list = await bridge.createCodeFolder(folderPath);
        setFolders(list);
        setCollapsed((prev) => {
          if (!prev.has(folderPath) && !prev.has(parent)) return prev;
          const next = new Set(prev);
          next.delete(folderPath);
          next.delete(parent);
          return next;
        });
        closeDialog();
        showNotice(`${folderPath} papkasi yaratildi`);
      } catch (err) {
        setDialogError(errorMessage(err));
      }
      return;
    }

    if (dialog.mode === 'new') {
      const folder = dialog.target ?? '';
      const fullName = folder ? `${folder}/${raw}` : raw;
      const validation = validateCodeFileName(fullName);
      if (validation) {
        setDialogError(validation);
        return;
      }
      if (fileList.some((f) => f.name.toLowerCase() === fullName.toLowerCase())) {
        setDialogError('Bunday fayl allaqachon mavjud.');
        return;
      }
      try {
        const content = starterContentFor(fullName);
        const info = await bridge.createCodeFile(fullName, content);
        setFileList((prev) => [...prev, info].sort((a, b) => a.name.localeCompare(b.name)));
        if (folder) {
          setFolders((prev) => (prev.includes(folder) ? prev : [...prev, folder]));
          setCollapsed((prev) => {
            if (!prev.has(folder)) return prev;
            const next = new Set(prev);
            next.delete(folder);
            return next;
          });
        }
        filesRef.current = { ...filesRef.current, [fullName]: content };
        setFiles((prev) => ({ ...prev, [fullName]: content }));
        setTabs((prev) => (prev.includes(fullName) ? prev : [...prev, fullName]));
        activeNameRef.current = fullName;
        setActiveFile(fullName);
        closeDialog();
        showNotice(`${fullName} yaratildi`);
      } catch (err) {
        setDialogError(errorMessage(err));
      }
      return;
    }

    const validation = validateCodeFileName(raw);
    if (validation) {
      setDialogError(validation);
      return;
    }

    if (dialog.mode === 'rename' && dialog.target) {
      const oldName = dialog.target;
      const newName = raw;
      if (newName === oldName) {
        closeDialog();
        return;
      }
      if (fileList.some((f) => f.name.toLowerCase() === newName.toLowerCase())) {
        setDialogError('Bu nom band. Boshqa nom tanlang.');
        return;
      }
      try {
        const timers = saveTimersRef.current;
        if (timers[oldName]) {
          window.clearTimeout(timers[oldName]);
          delete timers[oldName];
        }
        const list = await bridge.renameCodeFile(oldName, newName);
        const content = filesRef.current[oldName];
        if (content !== undefined) {
          await bridge.writeCodeFile(newName, content);
        }
        setFileList(list);
        if (content !== undefined) {
          const nextFiles = { ...filesRef.current, [newName]: content };
          delete nextFiles[oldName];
          filesRef.current = nextFiles;
          setFiles(nextFiles);
        }
        if (dirtyRef.current.has(oldName)) {
          const nextDirty = new Set(dirtyRef.current);
          nextDirty.delete(oldName);
          dirtyRef.current = nextDirty;
          setDirty(nextDirty);
        }
        const nextTabs = tabsRef.current.map((t) => (t === oldName ? newName : t));
        tabsRef.current = nextTabs;
        setTabs(nextTabs);
        if (activeNameRef.current === oldName) {
          activeNameRef.current = newName;
          setActiveFile(newName);
        }
        closeDialog();
        showNotice(`${oldName} → ${newName}`);
      } catch (err) {
        setDialogError(errorMessage(err));
      }
    }
  };

  const handleImport = async () => {
    try {
      const list = await bridge.importCodeFiles();
      if (list) {
        setFileList(list);
        showNotice('Fayllar ish maydoniga qo‘shildi');
      }
    } catch (err) {
      showNotice(errorMessage(err));
    }
  };

  const handleOpenInBrowser = async () => {
    if (!preview || preview.kind !== 'frame') return;
    try {
      await bridge.openCodeInBrowser(preview.html, activeNameRef.current ?? 'preview');
    } catch (err) {
      showNotice(`Brauzerda ochilmadi: ${errorMessage(err)}`);
    }
  };

  const language = activeFile ? detectLanguage(activeFile) : 'text';
  const trimmedFilter = filter.trim().toLowerCase();
  const visibleFiles = fileList.filter((f) => f.name.toLowerCase().includes(trimmedFilter));
  const codeTree = useMemo(() => buildCodeTree(fileList, folders), [fileList, folders]);
  const dirtyActive = activeFile ? dirty.has(activeFile) : false;
  const toggleFolder = (path: string) => {
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  };

  const renderFileRow = (f: CodeFileInfo, depth: number): ReactNode => {
    const active = f.name === activeFile;
    return (
      <div key={f.name} role="listitem" className={`code-file-row ${active ? 'active' : ''}`}>
        <button
          type="button"
          className="code-file-open"
          style={{ paddingLeft: 9 + depth * 14 }}
          onClick={() => void openFile(f.name)}
          title={f.name}
        >
          <FileIcon name={f.name} />
          <span className="code-file-name">{baseNameOf(f.name)}</span>
          {dirty.has(f.name) && <span className="code-dirty-dot" aria-label="Saqlanmagan" />}
        </button>
        <div className="code-file-acts">
          <button
            type="button"
            className="code-file-act"
            onClick={() => openDialog('rename', f.name)}
            title="Nomini o'zgartirish"
            aria-label={`${f.name} nomini o'zgartirish`}
          >
            <Pencil size={12} />
          </button>
          <button
            type="button"
            className="code-file-act danger"
            onClick={() => openDialog('delete', f.name)}
            title="O'chirish"
            aria-label={`${f.name} faylini o'chirish`}
          >
            <Trash2 size={12} />
          </button>
        </div>
      </div>
    );
  };

  const renderTreeNodes = (nodes: CodeTreeNode[]): ReactNode =>
    nodes.map((node) => {
      if (node.kind === 'file') return renderFileRow(node.info, node.depth);
      const isCollapsed = collapsed.has(node.path);
      return (
        <div key={`dir:${node.path}`} className="code-tree-group">
          <div className="code-folder-row" style={{ paddingLeft: 4 + node.depth * 14 }}>
            <button
              type="button"
              className="code-folder-toggle"
              onClick={() => toggleFolder(node.path)}
              title={isCollapsed ? `${node.path} papkasini ochish` : `${node.path} papkasini yopish`}
              aria-expanded={!isCollapsed}
            >
              {isCollapsed ? <ChevronRight size={13} className="code-folder-chevron" /> : <ChevronDown size={13} className="code-folder-chevron" />}
              {isCollapsed ? (
                <Folder size={14} className="f-ico f-folder" />
              ) : (
                <FolderOpen size={14} className="f-ico f-folder" />
              )}
              <span className="code-file-name">{node.name}</span>
            </button>
            <div className="code-file-acts">
              <button
                type="button"
                className="code-file-act"
                onClick={() => openDialog('new', node.path)}
                title="Papkada yangi fayl"
                aria-label={`${node.path} papkasida yangi fayl`}
              >
                <FilePlus2 size={12} />
              </button>
              <button
                type="button"
                className="code-file-act danger"
                onClick={() => openDialog('delete-folder', node.path)}
                title="Papkani o'chirish"
                aria-label={`${node.path} papkasini o'chirish`}
              >
                <Trash2 size={12} />
              </button>
            </div>
          </div>
          {!isCollapsed && node.children.length > 0 && renderTreeNodes(node.children)}
        </div>
      );
    });

  const savedLabel = saveState === 'error'
    ? 'Saqlash xatosi'
    : dirtyActive
      ? 'Saqlanmoqda...'
      : saveState === 'saved'
        ? 'Saqlandi'
        : 'Tayyor';

  return (
    <div className={`code-shell ${zenMode ? 'code-zen' : ''}`}>
      {sidebarOpen && (
        <aside className="code-sidebar glass-sidebar" aria-label="Kod fayllari">
          <div className="code-side-head">
            <span className="code-side-title">Fayllar</span>
            <span className="code-side-count">{fileList.length}</span>
            <div className="code-side-actions">
              {bridge.isDesktopHost && (
                <button
                  type="button"
                  className="code-icon-btn"
                  onClick={() => void handleImport()}
                  title="Diskdan fayl qo'shish"
                  aria-label="Diskdan fayl qo'shish"
                >
                  <Upload size={14} />
                </button>
              )}
              <button
                type="button"
                className="code-icon-btn"
                onClick={() => openDialog('new-folder')}
                title="Yangi papka"
                aria-label="Yangi papka"
              >
                <FolderPlus size={15} />
              </button>
              <button
                type="button"
                className="code-icon-btn"
                onClick={() => openDialog('new')}
                title="Yangi fayl"
                aria-label="Yangi fayl"
              >
                <FilePlus2 size={15} />
              </button>
            </div>
          </div>
          <div className="code-side-search">
            <input
              type="text"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              placeholder="Fayl izlash..."
              aria-label="Fayl izlash"
              spellCheck={false}
            />
            {filter && (
              <button type="button" className="code-icon-btn" onClick={() => setFilter('')} aria-label="Izlashni tozalash">
                <X size={12} />
              </button>
            )}
          </div>
          <div className="code-file-list" role="list">
            {trimmedFilter ? visibleFiles.map((f) => renderFileRow(f, 0)) : renderTreeNodes(codeTree)}
            {fileList.length > 0 && visibleFiles.length === 0 && (
              <p className="code-side-empty">«{filter}» bo‘yicha fayl topilmadi.</p>
            )}
            {fileList.length === 0 && !loading && (
              <p className="code-side-empty">Hozircha fayl yo‘q. Yangi fayl yarating.</p>
            )}
          </div>
          <div className="code-side-foot">
            <span>HTML · CSS · JS · TS · JSON</span>
            <span>MD · PY · C# · SQL</span>
          </div>
        </aside>
      )}

      <section className="code-main">
        <div className="code-tabsbar">
          <button
            type="button"
            className="code-action"
            onClick={() => setSidebarOpen((v) => !v)}
            title={sidebarOpen ? 'Fayllar panelini yopish' : 'Fayllar panelini ochish'}
            aria-label={sidebarOpen ? 'Fayllar panelini yopish' : 'Fayllar panelini ochish'}
            aria-pressed={sidebarOpen}
          >
            {sidebarOpen ? <PanelLeftClose size={15} /> : <PanelLeftOpen size={15} />}
          </button>

          <div className="code-tabs" role="tablist" aria-label="Ochiq fayllar">
            {tabs.map((name) => {
              const active = name === activeFile;
              return (
                <div key={name} className={`code-tab ${active ? 'active' : ''}`}>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={active}
                    className="code-tab-main"
                    onClick={() => void openFile(name)}
                    title={name}
                  >
                    <FileIcon name={name} size={13} />
                    <span className="code-tab-name">{name}</span>
                    {dirty.has(name) && <span className="code-dirty-dot" aria-label="Saqlanmagan" />}
                  </button>
                  <button
                    type="button"
                    className="code-tab-close"
                    onClick={() => closeTab(name)}
                    title="Tabni yopish"
                    aria-label={`${name} tabini yopish`}
                  >
                    <X size={12} />
                  </button>
                </div>
              );
            })}
          </div>

          <div className="code-tab-actions">
            <button
              type="button"
              className={`code-action ${findOpen ? 'active' : ''}`}
              onClick={() => (findOpen ? closeFind() : openFind())}
              disabled={!activeFile}
              title="Topish va almashtirish (Ctrl+F)"
              aria-label="Topish va almashtirish"
              aria-pressed={findOpen}
            >
              <Search size={14} />
            </button>
            <button
              type="button"
              className="code-action"
              onClick={handleSaveNow}
              disabled={!activeFile}
              title="Saqlash (Ctrl+S)"
              aria-label="Saqlash"
            >
              {dirtyActive ? <Save size={14} /> : <Check size={14} />}
            </button>
            <button
              type="button"
              className={`code-action code-live-btn ${liveOn && previewOpen ? 'active' : ''}`}
              onClick={() => setLiveOn((v) => !v)}
              aria-pressed={liveOn}
              title={liveOn ? "Live yoqilgan: o'zgarishda yangilanadi" : "Live o'chirilgan: qo'lda yangilang"}
            >
              <Radio size={14} />
              <span>Live</span>
            </button>
            <button
              type="button"
              className={`code-action ${previewOpen ? 'active' : ''}`}
              onClick={() => setPreviewOpen((v) => !v)}
              title={previewOpen ? "Preview panelini yopish" : "Preview panelini ochish"}
              aria-label="Preview panelini almashtirish"
              aria-pressed={previewOpen}
            >
              {previewOpen ? <PanelRightClose size={15} /> : <PanelRightOpen size={15} />}
            </button>
          </div>
        </div>

        {loading ? (
          <div className="code-empty">
            <div className="code-empty-card">
              <Loader2 size={26} className="code-spin" />
              <p>Ish maydoni ochilmoqda...</p>
            </div>
          </div>
        ) : loadError ? (
          <div className="code-empty">
            <div className="code-empty-card">
              <AlertTriangle size={26} />
              <h2>Fayllar yuklanmadi</h2>
              <p>{loadError}</p>
            </div>
          </div>
        ) : activeFile ? (
          <>
            <div className={`code-body ${previewOpen ? 'preview-open' : ''}`}>
              <div className="code-editor-pane">
                {activeContent !== undefined ? (
                  <CodeEditor
                    key={activeFile}
                    ref={editorRef}
                    value={activeContent}
                    languageId={language}
                    wrap={wrap}
                    onChange={handleEditorChange}
                    onSave={handleSaveNow}
                    onCursor={setCursor}
                  />
                ) : (
                  <div className="code-loading">
                    <Loader2 size={20} className="code-spin" />
                    <span>Fayl ochilmoqda...</span>
                  </div>
                )}

                {findOpen && (
                  <div className="code-find" role="search" aria-label="Kod ichidan topish">
                    <div className="code-find-row">
                      <button
                        type="button"
                        className="code-icon-btn code-find-toggle"
                        onClick={() => setReplaceOpen((v) => !v)}
                        title={replaceOpen ? 'Almashtirish qatorini yashirish' : 'Almashtirish qatorini ko‘rsatish'}
                        aria-label="Almashtirish qatorini almashtirish"
                        aria-pressed={replaceOpen}
                      >
                        {replaceOpen ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                      </button>
                      <div className="code-find-field">
                        <Search size={13} className="code-find-ico" />
                        <input
                          ref={findInputRef}
                          type="text"
                          value={query}
                          onChange={(e) => {
                            setQuery(e.target.value);
                            setMatchIndex(0);
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              stepMatch(e.shiftKey ? -1 : 1);
                            } else if (e.key === 'Escape') {
                              e.preventDefault();
                              closeFind();
                            }
                          }}
                          placeholder="Topish"
                          aria-label="Topish"
                          spellCheck={false}
                        />
                      </div>
                      <span className={`code-find-count ${query && matchCount === 0 ? 'none' : ''}`}>
                        {query ? `${matchCount ? safeIndex + 1 : 0}/${matchCount}` : ''}
                      </span>
                      <button
                        type="button"
                        className="code-icon-btn"
                        onClick={() => stepMatch(-1)}
                        disabled={matchCount === 0}
                        title="Oldingi topilma (Shift+Enter)"
                        aria-label="Oldingi topilma"
                      >
                        <ChevronUp size={14} />
                      </button>
                      <button
                        type="button"
                        className="code-icon-btn"
                        onClick={() => stepMatch(1)}
                        disabled={matchCount === 0}
                        title="Keyingi topilma (Enter)"
                        aria-label="Keyingi topilma"
                      >
                        <ChevronDown size={14} />
                      </button>
                      <button
                        type="button"
                        className={`code-icon-btn code-find-case ${caseSensitive ? 'active' : ''}`}
                        onClick={() => {
                          setCaseSensitive((v) => !v);
                          setMatchIndex(0);
                        }}
                        title="Katta-kichik harfni farqlash"
                        aria-label="Katta-kichik harfni farqlash"
                        aria-pressed={caseSensitive}
                      >
                        <CaseSensitive size={15} />
                      </button>
                      <button
                        type="button"
                        className="code-icon-btn"
                        onClick={closeFind}
                        title="Yopish (Esc)"
                        aria-label="Topishni yopish"
                      >
                        <X size={14} />
                      </button>
                    </div>
                    {replaceOpen && (
                      <div className="code-find-row">
                        <span className="code-find-spacer" aria-hidden />
                        <div className="code-find-field">
                          <Replace size={13} className="code-find-ico" />
                          <input
                            type="text"
                            value={replacement}
                            onChange={(e) => setReplacement(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                handleReplaceCurrent();
                              } else if (e.key === 'Escape') {
                                e.preventDefault();
                                closeFind();
                              }
                            }}
                            placeholder="Almashtirish"
                            aria-label="Almashtirish matni"
                            spellCheck={false}
                          />
                        </div>
                        <span className="code-find-count" />
                        <button
                          type="button"
                          className="code-icon-btn"
                          onClick={handleReplaceCurrent}
                          disabled={matchCount === 0}
                          title="Joriy topilmani almashtirish (Enter)"
                          aria-label="Joriy topilmani almashtirish"
                        >
                          <Replace size={14} />
                        </button>
                        <button
                          type="button"
                          className="code-icon-btn"
                          onClick={handleReplaceAll}
                          disabled={matchCount === 0}
                          title="Hammasini almashtirish"
                          aria-label="Hammasini almashtirish"
                        >
                          <ReplaceAll size={14} />
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {previewOpen && (
                <section className="code-preview-pane" aria-label="Live preview">
                  <div className="code-preview-bar">
                    <span className={`code-live-dot ${preview && preview.kind === 'frame' && liveOn ? 'on' : ''}`} aria-hidden />
                    <span className="code-preview-title" title={preview?.title ?? ''}>
                      {preview?.title ?? 'Live preview'}
                    </span>
                    <div className="code-device-group" role="group" aria-label="Ekran kengligi">
                      <button
                        type="button"
                        className={`code-icon-btn ${device === 'desktop' ? 'active' : ''}`}
                        onClick={() => setDevice('desktop')}
                        title="To'liq kenglik"
                        aria-label="To'liq kenglik"
                        aria-pressed={device === 'desktop'}
                      >
                        <Monitor size={14} />
                      </button>
                      <button
                        type="button"
                        className={`code-icon-btn ${device === 'tablet' ? 'active' : ''}`}
                        onClick={() => setDevice('tablet')}
                        title="Planshet (768px)"
                        aria-label="Planshet kengligi"
                        aria-pressed={device === 'tablet'}
                      >
                        <Tablet size={14} />
                      </button>
                      <button
                        type="button"
                        className={`code-icon-btn ${device === 'mobile' ? 'active' : ''}`}
                        onClick={() => setDevice('mobile')}
                        title="Telefon (390px)"
                        aria-label="Telefon kengligi"
                        aria-pressed={device === 'mobile'}
                      >
                        <Smartphone size={14} />
                      </button>
                    </div>
                    <button type="button" className="code-icon-btn" onClick={runPreview} title="Yangilash" aria-label="Previewni yangilash">
                      <RefreshCw size={14} />
                    </button>
                    {preview?.kind === 'frame' && (
                      <button
                        type="button"
                        className="code-icon-btn"
                        onClick={() => void handleOpenInBrowser()}
                        title="Brauzerda ochish"
                        aria-label="Brauzerda ochish"
                      >
                        <ExternalLink size={14} />
                      </button>
                    )}
                  </div>

                  {preview?.kind === 'message' ? (
                    <div className="code-preview-message">
                      <div>
                        <p className="code-preview-message-title">{preview.title}</p>
                        <p>{preview.note}</p>
                      </div>
                    </div>
                  ) : preview?.kind === 'frame' ? (
                    <div className={`code-preview-stage device-${device}`}>
                      <iframe
                        ref={previewFrameRef}
                        className="code-preview-frame"
                        title={`Live preview: ${preview.title}`}
                        sandbox="allow-scripts allow-modals allow-forms allow-popups"
                        srcDoc={preview.html}
                      />
                    </div>
                  ) : (
                    <div className="code-preview-message">
                      <div>
                        <p>Ko‘rish uchun fayl tanlang.</p>
                      </div>
                    </div>
                  )}

                  {preview?.note && preview.kind === 'frame' && !previewError && (
                    <div className="code-preview-note-bar">
                      <span>{preview.note}</span>
                    </div>
                  )}
                  {previewError && (
                    <div className="code-preview-error" role="alert">
                      <AlertTriangle size={13} />
                      <span>{previewError}</span>
                    </div>
                  )}
                </section>
              )}
            </div>

            <footer className="code-statusbar">
              <div className="code-status-left">
                <span>{languageLabel(language)}</span>
                <span>Ln {cursor.line}, Col {cursor.col}</span>
                {cursor.selected > 0 && <span>{cursor.selected} belgi tanlangan</span>}
                <span>Spaces: 2</span>
                <button
                  type="button"
                  className={`code-status-btn ${wrap ? 'active' : ''}`}
                  onClick={() => setWrap((v) => !v)}
                  title="Uzun qatorlarni ko'chirish"
                  aria-pressed={wrap}
                >
                  Wrap: {wrap ? 'on' : 'off'}
                </button>
              </div>
              <div className="code-status-right">
                <span>{activeFile}</span>
                {activeContent !== undefined && <span>{formatBytes(new Blob([activeContent]).size)}</span>}
                <span className={`code-save-state ${saveState === 'error' ? 'error' : dirtyActive ? 'dirty' : ''}`}>{savedLabel}</span>
              </div>
            </footer>
          </>
        ) : (
          <div className="code-empty">
            <div className="code-empty-card">
              <div className="code-empty-mark">
                <FileCode2 size={34} />
              </div>
              <h2>Kod bo‘limi</h2>
              <p>
                VS Code uslubidagi muharrir. HTML, CSS, JavaScript, TypeScript, JSON, Markdown,
                Python, C#, SQL va boshqa fayl turlarini yozing. HTML sahifa o‘ng tomondagi live
                preview’da darhol ko‘rinadi.
              </p>
              <div className="code-empty-types">
                <span>HTML</span><span>CSS</span><span>JS / TS</span><span>JSON</span>
                <span>MD</span><span>PY</span><span>C#</span><span>SQL</span><span>XML</span>
              </div>
              <button type="button" className="btn-primary" onClick={() => openDialog('new')}>
                <FilePlus2 size={15} /> Yangi fayl
              </button>
            </div>
          </div>
        )}
      </section>

      {dialog && (
        <div
          className="code-dialog-overlay"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) closeDialog();
          }}
        >
          <section
            ref={dialogRef}
            className="code-dialog glass-panel"
            role="dialog"
            aria-modal="true"
            aria-labelledby="code-dialog-title"
            tabIndex={-1}
          >
            <header className="code-dialog-head">
              <h2 id="code-dialog-title">
                {dialog.mode === 'new'
                  ? dialog.target
                    ? `Yangi fayl — ${dialog.target}`
                    : 'Yangi fayl'
                  : dialog.mode === 'new-folder'
                    ? dialog.target
                      ? `Yangi papka — ${dialog.target}`
                      : 'Yangi papka'
                    : dialog.mode === 'rename'
                      ? 'Nomini o‘zgartirish'
                      : dialog.mode === 'delete-folder'
                        ? 'Papkani o‘chirish'
                        : 'Faylni o‘chirish'}
              </h2>
              <button type="button" className="icon-btn" onClick={closeDialog} aria-label="Yopish">
                <X size={15} />
              </button>
            </header>

            {dialog.mode === 'delete' || dialog.mode === 'delete-folder' ? (
              <div className="code-dialog-body">
                <p>
                  {dialog.mode === 'delete-folder' ? (
                    <>
                      <strong>{dialog.target}</strong> papkasi va ichidagi barcha fayllar ish
                      maydonidan o‘chiriladi. Bu amalni ortga qaytarib bo‘lmaydi.
                    </>
                  ) : (
                    <>
                      <strong>{dialog.target}</strong> fayli ish maydonidan o‘chiriladi. Bu amalni
                      ortga qaytarib bo‘lmaydi.
                    </>
                  )}
                </p>
                {dialogError && <p className="code-dialog-error">{dialogError}</p>}
                <div className="code-dialog-actions">
                  <button type="button" className="btn-soft btn-sm" onClick={closeDialog}>
                    Bekor qilish
                  </button>
                  <button
                    type="button"
                    className="btn-primary btn-sm code-danger-btn"
                    onClick={() => void handleDialogSubmit()}
                    data-autofocus
                  >
                    <Trash2 size={14} /> O‘chirish
                  </button>
                </div>
              </div>
            ) : (
              <form
                className="code-dialog-body"
                onSubmit={(event) => {
                  event.preventDefault();
                  void handleDialogSubmit();
                }}
              >
                <label htmlFor="code-dialog-input">
                  {dialog.mode === 'new'
                    ? 'Fayl nomi va turi'
                    : dialog.mode === 'new-folder'
                      ? 'Papka nomi'
                      : 'Yangi nom (papka bilan birga ham bo‘ladi)'}
                </label>
                <input
                  id="code-dialog-input"
                  type="text"
                  value={dialogValue}
                  onChange={(event) => {
                    setDialogValue(event.target.value);
                    setDialogError(null);
                  }}
                  placeholder={
                    dialog.mode === 'new-folder'
                      ? 'masalan: assets'
                      : dialog.mode === 'new' && dialog.target
                        ? `masalan: yangi.html (${dialog.target} ichida)`
                        : dialog.mode === 'new'
                          ? 'masalan: sahifa.html yoki papka/sahifa.html'
                          : 'masalan: app.js yoki src/app.js'
                  }
                  spellCheck={false}
                  autoComplete="off"
                  data-autofocus
                />
                <p className="code-dialog-hint">
                  {dialog.mode === 'new-folder'
                    ? 'Papka ichida papka ham yaratish mumkin: masalan: assets/icons'
                    : 'Turlar: .html, .css, .js, .ts, .jsx, .tsx, .json, .md, .py, .cs, .sql, .xml, .svg, .txt'}
                </p>
                {dialogError && <p className="code-dialog-error" role="alert">{dialogError}</p>}
                <div className="code-dialog-actions">
                  <button type="button" className="btn-soft btn-sm" onClick={closeDialog}>
                    Bekor qilish
                  </button>
                  <button type="submit" className="btn-primary btn-sm">
                    {dialog.mode === 'new' ? (
                      <>
                        <FilePlus2 size={14} /> Yaratish
                      </>
                    ) : dialog.mode === 'new-folder' ? (
                      <>
                        <FolderPlus size={14} /> Yaratish
                      </>
                    ) : (
                      <>
                        <Pencil size={14} /> Saqlash
                      </>
                    )}
                  </button>
                </div>
              </form>
            )}
          </section>
        </div>
      )}

      {notice && (
        <div className="studio-toast glass-panel" role="status">
          {notice}
        </div>
      )}
    </div>
  );
}
