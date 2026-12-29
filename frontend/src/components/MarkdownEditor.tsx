import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import {
  defaultKeymap,
  history,
  historyKeymap,
  indentWithTab,
  redo,
  undo
} from '@codemirror/commands';
import { markdown } from '@codemirror/lang-markdown';
import { HighlightStyle, syntaxHighlighting } from '@codemirror/language';
import { EditorState } from '@codemirror/state';
import { EditorView, keymap, placeholder } from '@codemirror/view';
import { tags } from '@lezer/highlight';

export interface MarkdownEditorHandle {
  wrapSelection: (before: string, after?: string, placeholderText?: string) => void;
  prefixLine: (prefix: string) => void;
  insertSnippet: (snippet: string) => void;
  jumpToLine?: (lineNumber: number) => void;
  revealText?: (query: string, occurrence?: number, caseSensitive?: boolean) => void;
  undo?: () => void;
  redo?: () => void;
  focus: () => void;
  getSelectedText: () => string;
}

interface MarkdownEditorProps {
  value: string;
  onChange: (next: string) => void;
  onSave: () => void;
  fontClass: string;
  fontSize: number;
  lineHeight: number;
}

const calmHighlightStyle = HighlightStyle.define([
  { tag: tags.heading1, class: 'cm-md-h1' },
  { tag: tags.heading2, class: 'cm-md-h2' },
  { tag: tags.heading3, class: 'cm-md-h3' },
  { tag: tags.heading, class: 'cm-md-h3' },
  { tag: tags.strong, class: 'cm-md-strong' },
  { tag: tags.emphasis, class: 'cm-md-em' },
  { tag: tags.quote, class: 'cm-md-quote' },
  { tag: tags.monospace, class: 'cm-md-code' },
  { tag: tags.link, class: 'cm-md-link' },
  { tag: tags.url, class: 'cm-md-url' },
  { tag: tags.processingInstruction, class: 'cm-md-meta' },
  { tag: tags.contentSeparator, class: 'cm-md-hr' }
]);

export const MarkdownEditor = forwardRef<MarkdownEditorHandle, MarkdownEditorProps>(
  function MarkdownEditor({ value, onChange, onSave, fontClass, fontSize, lineHeight }, ref) {
    const containerRef = useRef<HTMLDivElement>(null);
    const viewRef = useRef<EditorView | null>(null);
    const onChangeRef = useRef(onChange);
    const onSaveRef = useRef(onSave);
    onChangeRef.current = onChange;
    onSaveRef.current = onSave;

    const wrapSelection = (before: string, after = before, defaultText = 'matn') => {
      const view = viewRef.current;
      if (!view) return;
      const sel = view.state.selection.main;
      const selected = view.state.sliceDoc(sel.from, sel.to);
      const inner = selected || defaultText;
      const insert = `${before}${inner}${after}`;
      view.dispatch({
        changes: { from: sel.from, to: sel.to, insert },
        selection: {
          anchor: sel.from + before.length,
          head: sel.from + before.length + inner.length
        }
      });
      view.focus();
    };

    const prefixLine = (prefix: string) => {
      const view = viewRef.current;
      if (!view) return;
      const sel = view.state.selection.main;
      const line = view.state.doc.lineAt(sel.from);
      const already = line.text.startsWith(prefix);
      view.dispatch({
        changes: already
          ? { from: line.from, to: line.from + prefix.length, insert: '' }
          : { from: line.from, to: line.from, insert: prefix }
      });
      view.focus();
    };

    const insertSnippet = (snippet: string) => {
      const view = viewRef.current;
      if (!view) return;
      const sel = view.state.selection.main;
      view.dispatch({
        changes: { from: sel.from, to: sel.to, insert: snippet },
        selection: { anchor: sel.from + snippet.length }
      });
      view.focus();
    };

    useImperativeHandle(ref, () => ({
      wrapSelection,
      prefixLine,
      insertSnippet,
      jumpToLine: (lineNumber: number) => {
        const view = viewRef.current;
        if (!view) return;
        const line = view.state.doc.line(Math.min(Math.max(1, lineNumber), view.state.doc.lines));
        view.dispatch({
          selection: { anchor: line.from },
          effects: EditorView.scrollIntoView(line.from, { y: 'center' })
        });
        view.focus();
      },
      revealText: (query: string, occurrence = 0, caseSensitive = false) => {
        const view = viewRef.current;
        if (!view || !query) return;
        const doc = view.state.doc.toString();
        const haystack = caseSensitive ? doc : doc.toLowerCase();
        const needle = caseSensitive ? query : query.toLowerCase();
        let index = -1;
        let from = 0;
        let count = -1;
        while ((index = haystack.indexOf(needle, from)) !== -1) {
          count += 1;
          if (count === occurrence) break;
          from = index + needle.length;
        }
        if (index === -1) return;
        view.dispatch({
          selection: { anchor: index, head: index + query.length },
          effects: EditorView.scrollIntoView(index, { y: 'center' })
        });
      },
      undo: () => {
        const view = viewRef.current;
        if (view) {
          undo(view);
          view.focus();
        }
      },
      redo: () => {
        const view = viewRef.current;
        if (view) {
          redo(view);
          view.focus();
        }
      },
      focus: () => viewRef.current?.focus(),
      getSelectedText: () => {
        const view = viewRef.current;
        if (!view) return '';
        const selection = view.state.selection.main;
        return selection.empty ? '' : view.state.sliceDoc(selection.from, selection.to).trim();
      }
    }));

    useEffect(() => {
      if (!containerRef.current) return;

      const customKeymap = keymap.of([
        {
          key: 'Mod-s',
          run: () => {
            onSaveRef.current();
            return true;
          }
        },
        {
          key: 'Mod-b',
          run: () => {
            wrapSelection('**', '**', 'qalin matn');
            return true;
          }
        },
        {
          key: 'Mod-i',
          run: () => {
            wrapSelection('*', '*', 'kursiv');
            return true;
          }
        },
        {
          key: 'Mod-k',
          run: () => {
            wrapSelection('[', '](https://)', 'havola matni');
            return true;
          }
        },
        {
          key: 'Mod-1',
          run: () => {
            prefixLine('# ');
            return true;
          }
        },
        {
          key: 'Mod-2',
          run: () => {
            prefixLine('## ');
            return true;
          }
        },
        {
          key: 'Mod-3',
          run: () => {
            prefixLine('### ');
            return true;
          }
        },
        {
          key: 'Mod-Shift-7',
          run: () => {
            prefixLine('1. ');
            return true;
          }
        },
        {
          key: 'Mod-Shift-8',
          run: () => {
            prefixLine('- ');
            return true;
          }
        },
        {
          key: 'Mod-Shift-9',
          run: () => {
            prefixLine('> ');
            return true;
          }
        },
        indentWithTab,
        ...defaultKeymap,
        ...historyKeymap
      ]);

      const state = EditorState.create({
        doc: value,
        extensions: [
          history(),
          markdown(),
          syntaxHighlighting(calmHighlightStyle),
          EditorView.lineWrapping,
          placeholder("Sokinlikda yozishni boshlang... (# Sarlavha, > iqtibos, **qalin**)"),
          customKeymap,
          EditorView.updateListener.of((update) => {
            if (update.docChanged) {
              onChangeRef.current(update.state.doc.toString());
            }
          })
        ]
      });

      const view = new EditorView({
        state,
        parent: containerRef.current
      });
      viewRef.current = view;

      return () => {
        view.destroy();
        viewRef.current = null;
      };
    }, []);

    useEffect(() => {
      const view = viewRef.current;
      if (!view) return;
      const currentDoc = view.state.doc.toString();
      if (value !== currentDoc) {
        view.dispatch({
          changes: { from: 0, to: currentDoc.length, insert: value }
        });
      }
    }, [value]);

    return (
      <div
        ref={containerRef}
        className={`cm-host ${fontClass}`}
        style={
          {
            '--studio-font-size': `${fontSize}px`,
            '--studio-line-height': `${lineHeight}`
          } as React.CSSProperties
        }
      />
    );
  }
);
