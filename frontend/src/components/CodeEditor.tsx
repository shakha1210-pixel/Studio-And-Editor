import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import {
  defaultKeymap,
  history,
  historyKeymap,
  indentWithTab
} from '@codemirror/commands';
import {
  bracketMatching,
  indentOnInput,
  syntaxHighlighting
} from '@codemirror/language';
import { Compartment, EditorSelection, EditorState, StateEffect, StateField } from '@codemirror/state';
import {
  Decoration,
  drawSelection,
  EditorView,
  highlightActiveLine,
  highlightActiveLineGutter,
  highlightSpecialChars,
  keymap,
  lineNumbers,
  placeholder
} from '@codemirror/view';
import { codeHighlightStyle, languageExtensionFor, type CodeLanguageId } from '../lib/codeLangs';
import { findMatches } from '../lib/codeSearch';

export interface CursorInfo {
  line: number;
  col: number;
  selected: number;
}

export interface CodeEditorHandle {
  focus: () => void;
  getSelectedText: () => string;
  setSearch: (query: string, caseSensitive: boolean, index: number) => void;
  clearSearch: () => void;
  replaceMatch: (query: string, caseSensitive: boolean, index: number, replacement: string) => boolean;
  replaceAll: (query: string, caseSensitive: boolean, replacement: string) => number;
}

interface SearchState {
  query: string;
  caseSensitive: boolean;
  index: number;
}

const EMPTY_SEARCH: SearchState = { query: '', caseSensitive: false, index: 0 };
const setSearchEffect = StateEffect.define<SearchState>();

const searchField = StateField.define<SearchState>({
  create: () => EMPTY_SEARCH,
  update(value, tr) {
    for (const effect of tr.effects) {
      if (effect.is(setSearchEffect)) return effect.value;
    }
    return value;
  }
});

const searchDecorations = EditorView.decorations.compute(['doc', searchField], (state) => {
  const { query, caseSensitive, index } = state.field(searchField);
  const matches = findMatches(state.doc.toString(), query, caseSensitive);
  if (matches.length === 0) return Decoration.none;
  const active = Math.min(Math.max(index, 0), matches.length - 1);
  return Decoration.set(
    matches.map((m, i) =>
      Decoration.mark({ class: i === active ? 'cm-code-search-current' : 'cm-code-search-match' }).range(m.from, m.to)
    ),
    true
  );
});

const searchExtension = [searchField, searchDecorations];

interface CodeEditorProps {
  value: string;
  languageId: CodeLanguageId;
  wrap: boolean;
  onChange: (next: string) => void;
  onSave: () => void;
  onCursor: (info: CursorInfo) => void;
}

/**
 * CodeMirror 6 wrapper for the code section. The parent remounts it per file
 * (key={fileName}), so each open file starts with a clean editor instance.
 */
export const CodeEditor = forwardRef<CodeEditorHandle, CodeEditorProps>(function CodeEditor(
  { value, languageId, wrap, onChange, onSave, onCursor },
  ref
) {
  const containerRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);
  const wrapCompartmentRef = useRef(new Compartment());
  const onChangeRef = useRef(onChange);
  const onSaveRef = useRef(onSave);
  const onCursorRef = useRef(onCursor);
  const initialValueRef = useRef(value);
  const initialWrapRef = useRef(wrap);
  onChangeRef.current = onChange;
  onSaveRef.current = onSave;
  onCursorRef.current = onCursor;

  useImperativeHandle(ref, () => ({
    focus() {
      viewRef.current?.focus();
    },
    getSelectedText() {
      const view = viewRef.current;
      if (!view) return '';
      const { from, to } = view.state.selection.main;
      return from === to ? '' : view.state.sliceDoc(from, to);
    },
    setSearch(query, caseSensitive, index) {
      const view = viewRef.current;
      if (!view) return;
      const matches = findMatches(view.state.doc.toString(), query, caseSensitive);
      const safeIndex = matches.length ? Math.min(Math.max(index, 0), matches.length - 1) : 0;
      const match = matches[safeIndex];
      view.dispatch({
        effects: setSearchEffect.of({ query, caseSensitive, index: safeIndex }),
        selection: match ? EditorSelection.single(match.from, match.to) : undefined,
        scrollIntoView: Boolean(match)
      });
    },
    clearSearch() {
      viewRef.current?.dispatch({ effects: setSearchEffect.of(EMPTY_SEARCH) });
    },
    replaceMatch(query, caseSensitive, index, replacement) {
      const view = viewRef.current;
      if (!view) return false;
      const matches = findMatches(view.state.doc.toString(), query, caseSensitive);
      const match = matches[index];
      if (!match) return false;
      view.dispatch({ changes: { from: match.from, to: match.to, insert: replacement } });
      const after = findMatches(view.state.doc.toString(), query, caseSensitive);
      const nextIndex = after.length ? Math.min(index, after.length - 1) : 0;
      const next = after[nextIndex];
      view.dispatch({
        effects: setSearchEffect.of({ query, caseSensitive, index: nextIndex }),
        selection: next ? EditorSelection.single(next.from, next.to) : undefined,
        scrollIntoView: Boolean(next)
      });
      view.focus();
      return true;
    },
    replaceAll(query, caseSensitive, replacement) {
      const view = viewRef.current;
      if (!view) return 0;
      const matches = findMatches(view.state.doc.toString(), query, caseSensitive);
      if (matches.length === 0) return 0;
      view.dispatch({
        changes: matches.map((m) => ({ from: m.from, to: m.to, insert: replacement }))
      });
      view.dispatch({ effects: setSearchEffect.of({ query, caseSensitive, index: 0 }) });
      view.focus();
      return matches.length;
    }
  }), []);

  useEffect(() => {
    if (!containerRef.current) return;

    const state = EditorState.create({
      doc: initialValueRef.current,
      extensions: [
        lineNumbers(),
        highlightActiveLineGutter(),
        highlightActiveLine(),
        highlightSpecialChars(),
        history(),
        drawSelection(),
        indentOnInput(),
        bracketMatching(),
        languageExtensionFor(languageId),
        syntaxHighlighting(codeHighlightStyle),
        searchExtension,
        wrapCompartmentRef.current.of(initialWrapRef.current ? EditorView.lineWrapping : []),
        placeholder('Kod yozishni shu yerdan boshlang...'),
        keymap.of([
          {
            key: 'Mod-s',
            run: () => {
              onSaveRef.current();
              return true;
            }
          },
          indentWithTab,
          ...defaultKeymap,
          ...historyKeymap
        ]),
        EditorView.updateListener.of((update) => {
          if (update.docChanged) {
            onChangeRef.current(update.state.doc.toString());
          }
          if (update.docChanged || update.selectionSet) {
            const head = update.state.selection.main.head;
            const line = update.state.doc.lineAt(head);
            onCursorRef.current({
              line: line.number,
              col: head - line.from + 1,
              selected: update.state.selection.main.to - update.state.selection.main.from
            });
          }
        })
      ]
    });

    const view = new EditorView({
      state,
      parent: containerRef.current
    });
    viewRef.current = view;
    view.focus();

    return () => {
      view.destroy();
      viewRef.current = null;
    };
    // The editor is created once per mounted file; language and wrap changes go through dispatch below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // External value replacement (for example when a file is reloaded).
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const currentDoc = view.state.doc.toString();
    if (value !== currentDoc) {
      view.dispatch({ changes: { from: 0, to: currentDoc.length, insert: value } });
    }
  }, [value]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    view.dispatch({
      effects: wrapCompartmentRef.current.reconfigure(wrap ? EditorView.lineWrapping : [])
    });
  }, [wrap]);

  return <div ref={containerRef} className="code-cm" />;
});
