import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import DOMPurify from 'dompurify';
import { renderMarkdown } from '../lib/markdown';
import type { MarkdownEditorHandle } from './MarkdownEditor';

interface VisualMarkdownEditorProps {
  value: string;
  onChange: (next: string) => void;
  onSave: () => void;
  fontClass: string;
  fontSize: number;
  lineHeight: number;
}

function serializeInline(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) return node.textContent ?? '';
  if (!(node instanceof HTMLElement)) return '';
  const inner = Array.from(node.childNodes).map(serializeInline).join('');
  switch (node.tagName) {
    case 'STRONG': case 'B': return `**${inner}**`;
    case 'EM': case 'I': return `*${inner}*`;
    case 'DEL': case 'S': case 'STRIKE': return `~~${inner}~~`;
    case 'CODE': return `\`${inner}\``;
    case 'A': return `[${inner}](${node.getAttribute('href') ?? ''})`;
    case 'IMG': return `![${node.getAttribute('alt') ?? ''}](${node.getAttribute('src') ?? ''})`;
    case 'BR': return '  \n';
    default: return inner;
  }
}

function serializeBlock(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) return node.textContent?.trim() ?? '';
  if (!(node instanceof HTMLElement)) return '';
  const children = Array.from(node.childNodes);
  const inline = () => children.map(serializeInline).join('').trim();
  switch (node.tagName) {
    case 'H1': return `# ${inline()}`;
    case 'H2': return `## ${inline()}`;
    case 'H3': return `### ${inline()}`;
    case 'H4': return `#### ${inline()}`;
    case 'P': return inline();
    case 'BLOCKQUOTE': return children.map(serializeBlock).filter(Boolean).join('\n').split('\n').map((line) => `> ${line}`).join('\n');
    case 'UL': case 'OL': {
      const ordered = node.tagName === 'OL';
      return children.filter((child) => child instanceof HTMLElement && child.tagName === 'LI').map((child, index) => {
        const item = child as HTMLElement;
        const nested = Array.from(item.children)
          .filter((element) => element.tagName === 'UL' || element.tagName === 'OL')
          .map((element) => serializeBlock(element).split('\n').map((line) => `  ${line}`).join('\n')).join('\n');
        const text = Array.from(item.childNodes)
          .filter((part) => !(part instanceof HTMLElement && (part.tagName === 'UL' || part.tagName === 'OL')))
          .map(serializeInline).join('').trim();
        return `${ordered ? `${index + 1}.` : '-'} ${text}${nested ? `\n${nested}` : ''}`;
      }).join('\n');
    }
    case 'TABLE': {
      const rows = Array.from(node.querySelectorAll('tr')).map((row) =>
        Array.from(row.querySelectorAll('th, td')).map((cell) =>
          serializeInline(cell).replace(/\|/g, '\\|').replace(/\n/g, ' ').trim()
        )
      );
      if (!rows.length) return '';
      const divider = rows[0].map(() => '---');
      return [`| ${rows[0].join(' | ')} |`, `| ${divider.join(' | ')} |`,
        ...rows.slice(1).map((row) => `| ${row.join(' | ')} |`)].join('\n');
    }
    case 'PRE': {
      const code = node.querySelector('code');
      const language = code?.className.match(/language-([\w+-]+)/)?.[1] ?? '';
      return `\`\`\`${language}\n${code?.textContent ?? node.textContent ?? ''}\n\`\`\``;
    }
    case 'HR': return '---';
    default: return children.map(serializeBlock).filter(Boolean).join('\n');
  }
}

function htmlToMarkdown(root: HTMLElement): string {
  return Array.from(root.childNodes).map(serializeBlock).filter(Boolean).join('\n\n').replace(/\n{3,}/g, '\n\n').trim();
}

export const VisualMarkdownEditor = forwardRef<MarkdownEditorHandle, VisualMarkdownEditorProps>(
  function VisualMarkdownEditor({ value, onChange, onSave, fontClass, fontSize, lineHeight }, ref) {
    const rootRef = useRef<HTMLDivElement>(null);
    const onChangeRef = useRef(onChange);
    const onSaveRef = useRef(onSave);
    const lastHtmlRef = useRef('');
    const lastEmittedMarkdownRef = useRef<string | null>(null);
    const selectionRef = useRef<Range | null>(null);
    onChangeRef.current = onChange;
    onSaveRef.current = onSave;

    useEffect(() => {
      const root = rootRef.current;
      if (!root) return;
      if (lastEmittedMarkdownRef.current === value) return;
      const html = renderMarkdown(value);
      root.innerHTML = html;
      lastHtmlRef.current = html;
      lastEmittedMarkdownRef.current = null;
    }, [value]);

    useImperativeHandle(ref, () => ({
      wrapSelection: (before, after = before, placeholderText = 'matn') => {
        const root = rootRef.current;
        if (!root) return;
        if (selectionRef.current) { const selection = window.getSelection(); selection?.removeAllRanges(); selection?.addRange(selectionRef.current); }
        const command = before === '**' ? 'bold' : before === '*' ? 'italic' : before === '~~' ? 'strikeThrough' : null;
        if (command) {
          document.execCommand(command, false);
        } else {
          const selectedText = window.getSelection()?.toString() ?? '';
          document.execCommand('insertText', false, `${before}${selectedText || placeholderText}${after}`);
        }
        root.focus();
      },
      prefixLine: (prefix) => {
        if (selectionRef.current) { const selection = window.getSelection(); selection?.removeAllRanges(); selection?.addRange(selectionRef.current); }
        const commands: Record<string, string> = { '# ': 'formatBlock', '## ': 'formatBlock', '### ': 'formatBlock', '> ': 'formatBlock', '- ': 'insertUnorderedList', '1. ': 'insertOrderedList' };
        const command = commands[prefix];
        if (command === 'formatBlock') document.execCommand(command, false, prefix === '# ' ? 'h1' : prefix === '## ' ? 'h2' : prefix === '### ' ? 'h3' : 'blockquote');
        else if (command) document.execCommand(command, false);
        rootRef.current?.focus();
      },
      insertSnippet: (snippet) => {
        const root = rootRef.current;
        if (!root) return;
        if (selectionRef.current) { const selection = window.getSelection(); selection?.removeAllRanges(); selection?.addRange(selectionRef.current); }
        if (snippet.includes('---')) document.execCommand('insertHTML', false, '<hr />');
        else if (snippet.includes('```')) document.execCommand('insertHTML', false, '<pre><code></code></pre>');
        else document.execCommand('insertText', false, snippet);
        root.focus();
      },
      revealText: (query: string, occurrence = 0, caseSensitive = false) => {
        const root = rootRef.current;
        const highlightRegistry = (window as unknown as {
          CSS?: { highlights?: { set: (name: string, highlight: unknown) => void; delete: (name: string) => void } };
          Highlight?: new (range: Range) => unknown;
        });
        highlightRegistry.CSS?.highlights?.delete('find-hit');
        if (!root || !query) return;
        const nodes: Text[] = [];
        const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
        let current: Node | null;
        let full = '';
        while ((current = walker.nextNode())) {
          nodes.push(current as Text);
          full += current.textContent ?? '';
        }
        const haystack = caseSensitive ? full : full.toLowerCase();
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
        let startNode: Text | null = null;
        let startOffset = 0;
        let endNode: Text | null = null;
        let endOffset = 0;
        let acc = 0;
        for (const node of nodes) {
          const length = node.textContent?.length ?? 0;
          if (!startNode && index < acc + length) {
            startNode = node;
            startOffset = index - acc;
          }
          if (index + needle.length <= acc + length) {
            endNode = node;
            endOffset = index + needle.length - acc;
            break;
          }
          acc += length;
        }
        if (!startNode || !endNode) return;
        const range = document.createRange();
        range.setStart(startNode, startOffset);
        range.setEnd(endNode, endOffset);
        // Paint the hit with the CSS Custom Highlight API so the caret and the
        // focus stay in the find bar while the user keeps typing.
        if (highlightRegistry.CSS?.highlights && highlightRegistry.Highlight) {
          highlightRegistry.CSS.highlights.set('find-hit', new highlightRegistry.Highlight(range));
        } else {
          const selection = window.getSelection();
          selection?.removeAllRanges();
          selection?.addRange(range);
        }
        const block = startNode.parentElement?.closest('p, li, blockquote, h1, h2, h3, pre, td') ?? startNode.parentElement;
        block?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      },
      undo: () => {
        document.execCommand('undo');
      },
      redo: () => {
        document.execCommand('redo');
      },
      focus: () => rootRef.current?.focus(),
      getSelectedText: () => {
        const root = rootRef.current;
        const selection = window.getSelection();
        if (root && selection && !selection.isCollapsed && selection.anchorNode && root.contains(selection.anchorNode)) {
          return selection.toString().trim();
        }
        return selectionRef.current?.toString().trim() ?? '';
      }
    }), []);

    const handleInput = () => {
      const root = rootRef.current;
      if (!root) return;
      (window as unknown as { CSS?: { highlights?: { delete: (name: string) => void } } }).CSS?.highlights?.delete('find-hit');
      const markdown = htmlToMarkdown(root);
      const html = root.innerHTML;
      if (html !== lastHtmlRef.current) {
        lastHtmlRef.current = html;
        lastEmittedMarkdownRef.current = markdown;
        onChangeRef.current(markdown);
      }
    };

    return (
      <div
        ref={rootRef}
        className={`visual-editor ${fontClass}`}
        contentEditable
        suppressContentEditableWarning
        role="textbox"
        aria-label="Vizual matn muharriri"
        aria-multiline="true"
        spellCheck
        onInput={handleInput}
        onMouseUp={() => { const selection = window.getSelection(); if (selection?.rangeCount) selectionRef.current = selection.getRangeAt(0).cloneRange(); }}
        onKeyUp={() => { const selection = window.getSelection(); if (selection?.rangeCount) selectionRef.current = selection.getRangeAt(0).cloneRange(); }}
        onBlur={() => { const selection = window.getSelection(); if (selection?.rangeCount) selectionRef.current = selection.getRangeAt(0).cloneRange(); }}
        onKeyDown={(event) => {
          if (!(event.ctrlKey || event.metaKey)) return;
          const key = event.key.toLowerCase();
          const run = (fn: () => void) => {
            event.preventDefault();
            fn();
            handleInput();
          };
          if (key === 's') {
            event.preventDefault();
            onSaveRef.current();
            return;
          }
          if (key === 'k') {
            run(() => document.execCommand('insertText', false, `[${window.getSelection()?.toString() || 'havola matni'}](https://)`));
            return;
          }
          if (key === '1' || key === '2' || key === '3') {
            run(() => document.execCommand('formatBlock', false, `h${key}`));
          }
        }}
        onPaste={(event) => {
          const html = event.clipboardData.getData('text/html');
          if (!html) return;
          event.preventDefault();
          document.execCommand('insertHTML', false, DOMPurify.sanitize(html));
          handleInput();
        }}
        style={{ '--studio-font-size': `${fontSize}px`, '--studio-line-height': String(lineHeight) } as React.CSSProperties}
      />
    );
  }
);
