import { useEffect, useRef } from 'react';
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
import { Compartment, EditorState } from '@codemirror/state';
import {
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

export interface CursorInfo {
  line: number;
  col: number;
  selected: number;
}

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
export function CodeEditor({ value, languageId, wrap, onChange, onSave, onCursor }: CodeEditorProps) {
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
}
