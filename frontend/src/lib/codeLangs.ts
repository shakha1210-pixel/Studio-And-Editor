import { css } from '@codemirror/lang-css';
import { html } from '@codemirror/lang-html';
import { javascript } from '@codemirror/lang-javascript';
import { markdown } from '@codemirror/lang-markdown';
import {
  HighlightStyle,
  StreamLanguage,
  syntaxHighlighting
} from '@codemirror/language';
import type { Extension } from '@codemirror/state';
import { tags } from '@lezer/highlight';
import { extOf } from './codeFiles';

export type CodeLanguageId =
  | 'html'
  | 'css'
  | 'js'
  | 'jsx'
  | 'ts'
  | 'tsx'
  | 'json'
  | 'markdown'
  | 'python'
  | 'cs'
  | 'java'
  | 'c'
  | 'sql'
  | 'text';

export function detectLanguage(fileName: string): CodeLanguageId {
  switch (extOf(fileName)) {
    case 'html':
    case 'htm':
    case 'xml':
    case 'svg':
      return 'html';
    case 'css':
      return 'css';
    case 'js':
    case 'mjs':
      return 'js';
    case 'jsx':
      return 'jsx';
    case 'ts':
      return 'ts';
    case 'tsx':
      return 'tsx';
    case 'json':
      return 'json';
    case 'md':
    case 'markdown':
      return 'markdown';
    case 'py':
      return 'python';
    case 'cs':
      return 'cs';
    case 'java':
      return 'java';
    case 'c':
    case 'cpp':
    case 'h':
      return 'c';
    case 'sql':
      return 'sql';
    default:
      return 'text';
  }
}

export function languageLabel(id: CodeLanguageId): string {
  switch (id) {
    case 'html': return 'HTML';
    case 'css': return 'CSS';
    case 'js': return 'JavaScript';
    case 'jsx': return 'JSX';
    case 'ts': return 'TypeScript';
    case 'tsx': return 'TSX';
    case 'json': return 'JSON';
    case 'markdown': return 'Markdown';
    case 'python': return 'Python';
    case 'cs': return 'C#';
    case 'java': return 'Java';
    case 'c': return 'C / C++';
    case 'sql': return 'SQL';
    default: return 'Matn';
  }
}

const PY_KEYWORDS = new Set([
  'and', 'as', 'assert', 'async', 'await', 'break', 'class', 'continue', 'def', 'del',
  'elif', 'else', 'except', 'finally', 'for', 'from', 'global', 'if', 'import', 'in',
  'is', 'lambda', 'nonlocal', 'not', 'or', 'pass', 'raise', 'return', 'try', 'while',
  'with', 'yield', 'match', 'case'
]);
const PY_ATOMS = new Set(['True', 'False', 'None']);

const pythonLanguage = StreamLanguage.define({
  name: 'python',
  startState: () => ({ quote: '', expectName: false }),
  token(stream, state) {
    if (state.quote) {
      while (!stream.eol()) {
        if (stream.match(state.quote)) {
          state.quote = '';
          break;
        }
        if (stream.next() === '\\') stream.next();
      }
      return 'string';
    }
    if (stream.eatSpace()) return null;
    if (stream.peek() === '#') {
      stream.skipToEnd();
      return 'comment';
    }
    for (const q of ['"""', "'''"]) {
      if (stream.match(q)) {
        state.quote = q;
        return 'string';
      }
    }
    const quoteChar = stream.peek();
    if (quoteChar === '"' || quoteChar === "'") {
      stream.next();
      state.quote = quoteChar;
      return 'string';
    }
    if (stream.match(/^(?:0[xXoObB][0-9a-fA-F_]+|\d[\d_]*(?:\.\d+)?(?:[eE][+-]?\d+)?[jJ]?)/)) {
      return 'number';
    }
    if (stream.match(/^@[A-Za-z_]\w*/)) return 'meta';
    if (stream.match(/^[A-Za-z_]\w*/)) {
      const word = stream.current();
      if (PY_ATOMS.has(word)) return 'atom';
      if (PY_KEYWORDS.has(word)) {
        state.expectName = word === 'def' || word === 'class';
        return 'keyword';
      }
      if (state.expectName) {
        state.expectName = false;
        return 'className';
      }
      return 'variableName';
    }
    state.expectName = false;
    if (stream.match(/^(?:\*\*|\/\/|[-+*/%=<>!&|^~]+)/)) return 'operator';
    stream.next();
    return 'punctuation';
  }
});

const CLIKE_KEYWORDS = new Set([
  // C# / Java / C / C++
  'abstract', 'as', 'async', 'await', 'auto', 'base', 'bool', 'boolean', 'break', 'byte',
  'case', 'catch', 'char', 'checked', 'class', 'const', 'constexpr', 'continue', 'decimal',
  'default', 'delegate', 'delete', 'do', 'double', 'else', 'enum', 'event', 'explicit',
  'export', 'extends', 'extern', 'false', 'final', 'finally', 'fixed', 'float', 'for',
  'foreach', 'friend', 'from', 'get', 'goto', 'if', 'implements', 'implicit', 'import',
  'in', 'init', 'inline', 'instanceof', 'int', 'interface', 'internal', 'is', 'lock',
  'long', 'mutable', 'namespace', 'native', 'new', 'noexcept', 'null', 'object', 'operator',
  'out', 'override', 'package', 'params', 'partial', 'private', 'protected', 'public',
  'readonly', 'record', 'ref', 'register', 'required', 'return', 'sbyte', 'sealed', 'set',
  'short', 'signed', 'sizeof', 'stackalloc', 'static', 'string', 'struct', 'super', 'switch',
  'synchronized', 'template', 'this', 'throw', 'throws', 'transient', 'true', 'try',
  'typedef', 'typeid', 'typename', 'typeof', 'uint', 'ulong', 'unchecked', 'union',
  'unsafe', 'unsigned', 'ushort', 'using', 'var', 'virtual', 'void', 'volatile', 'when',
  'where', 'while', 'yield', 'dynamic', 'strictfp', 'assert', 'instanceof'
]);
const CLIKE_ATOMS = new Set(['true', 'false', 'null', 'NULL', 'nullptr']);

const clikeLanguage = StreamLanguage.define({
  name: 'clike',
  startState: () => ({ blockComment: false }),
  token(stream, state) {
    if (state.blockComment) {
      if (stream.skipTo('*/')) {
        stream.match('*/');
        state.blockComment = false;
      } else {
        stream.skipToEnd();
      }
      return 'comment';
    }
    if (stream.eatSpace()) return null;
    if (stream.match('//')) {
      stream.skipToEnd();
      return 'comment';
    }
    if (stream.match('/*')) {
      state.blockComment = true;
      return 'comment';
    }
    if (stream.sol() && stream.peek() === '#') {
      stream.skipToEnd();
      return 'meta';
    }
    const quoteChar = stream.peek();
    if (quoteChar === '"' || quoteChar === "'") {
      stream.next();
      while (!stream.eol()) {
        const ch = stream.next();
        if (ch === '\\') stream.next();
        else if (ch === quoteChar) break;
      }
      return 'string';
    }
    if (stream.match(/^\d[\d_]*(?:\.\d+)?(?:[eE][+-]?\d+)?[fFdDlLuU]?/)) return 'number';
    if (stream.match(/^[A-Za-z_]\w*/)) {
      const word = stream.current();
      if (CLIKE_ATOMS.has(word)) return 'atom';
      if (CLIKE_KEYWORDS.has(word)) return 'keyword';
      if (/^[A-Z]/.test(word)) return 'typeName';
      return 'variableName';
    }
    if (stream.match(/^(?:<<|>>|=>|==|!=|<=|>=|&&|\|\||\+\+|--|[-+*/%=<>!&|^~?:]+)/)) return 'operator';
    stream.next();
    return 'punctuation';
  }
});

const SQL_KEYWORDS = new Set([
  'SELECT', 'FROM', 'WHERE', 'INSERT', 'INTO', 'VALUES', 'UPDATE', 'SET', 'DELETE', 'CREATE',
  'TABLE', 'DROP', 'ALTER', 'ADD', 'PRIMARY', 'KEY', 'FOREIGN', 'REFERENCES', 'INDEX', 'JOIN',
  'INNER', 'LEFT', 'RIGHT', 'OUTER', 'FULL', 'ON', 'GROUP', 'BY', 'ORDER', 'HAVING', 'LIMIT',
  'OFFSET', 'AS', 'DISTINCT', 'UNION', 'ALL', 'AND', 'OR', 'NOT', 'NULL', 'IS', 'IN', 'LIKE',
  'BETWEEN', 'CASE', 'WHEN', 'THEN', 'ELSE', 'END', 'DESC', 'ASC', 'COUNT', 'SUM', 'AVG', 'MIN',
  'MAX', 'DEFAULT', 'UNIQUE', 'VIEW', 'BEGIN', 'COMMIT', 'ROLLBACK', 'EXISTS', 'IF', 'WITH',
  'INTEGER', 'INT', 'TEXT', 'VARCHAR', 'BOOLEAN', 'DATE', 'DATETIME', 'TRUE', 'FALSE'
]);

const sqlLanguage = StreamLanguage.define({
  name: 'sql',
  startState: () => ({ blockComment: false }),
  token(stream, state) {
    if (state.blockComment) {
      if (stream.skipTo('*/')) {
        stream.match('*/');
        state.blockComment = false;
      } else {
        stream.skipToEnd();
      }
      return 'comment';
    }
    if (stream.eatSpace()) return null;
    if (stream.match('--')) {
      stream.skipToEnd();
      return 'comment';
    }
    if (stream.match('/*')) {
      state.blockComment = true;
      return 'comment';
    }
    if (stream.peek() === "'") {
      stream.next();
      while (!stream.eol()) {
        const ch = stream.next();
        if (ch === "'") {
          if (stream.peek() === "'") {
            stream.next();
            continue;
          }
          break;
        }
      }
      return 'string';
    }
    if (stream.match(/^\d+(?:\.\d+)?/)) return 'number';
    if (stream.match(/^[A-Za-z_]\w*/)) {
      const word = stream.current();
      return SQL_KEYWORDS.has(word.toUpperCase()) ? 'keyword' : 'variableName';
    }
    if (stream.match(/^(?:<>|!=|<=|>=|[-+*/%=<>]+)/)) return 'operator';
    stream.next();
    return 'punctuation';
  }
});

const jsonLanguage = StreamLanguage.define({
  name: 'json',
  startState: () => ({ blockComment: false }),
  token(stream, state) {
    if (state.blockComment) {
      if (stream.skipTo('*/')) {
        stream.match('*/');
        state.blockComment = false;
      } else {
        stream.skipToEnd();
      }
      return 'comment';
    }
    if (stream.eatSpace()) return null;
    if (stream.match('//')) {
      stream.skipToEnd();
      return 'comment';
    }
    if (stream.match('/*')) {
      state.blockComment = true;
      return 'comment';
    }
    if (stream.peek() === '"') {
      stream.next();
      let escaped = false;
      while (!stream.eol()) {
        const ch = stream.next();
        if (escaped) escaped = false;
        else if (ch === '\\') escaped = true;
        else if (ch === '"') break;
      }
      return stream.match(/\s*:/, false) ? 'propertyName' : 'string';
    }
    if (stream.match(/^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/)) return 'number';
    if (stream.match(/^(?:true|false|null)\b/)) return 'atom';
    stream.next();
    return 'punctuation';
  }
});

export const codeHighlightStyle = HighlightStyle.define([
  { tag: [tags.keyword, tags.controlKeyword, tags.modifier], class: 'tok-keyword' },
  { tag: tags.operatorKeyword, class: 'tok-op' },
  { tag: [tags.string, tags.special(tags.string), tags.regexp], class: 'tok-string' },
  { tag: [tags.comment, tags.lineComment, tags.blockComment, tags.docComment], class: 'tok-comment' },
  { tag: [tags.number, tags.integer, tags.float], class: 'tok-number' },
  { tag: [tags.bool, tags.null, tags.atom, tags.constant(tags.variableName)], class: 'tok-atom' },
  { tag: [tags.typeName, tags.className, tags.namespace], class: 'tok-type' },
  { tag: [tags.function(tags.variableName), tags.function(tags.propertyName), tags.standard(tags.variableName)], class: 'tok-fn' },
  { tag: [tags.propertyName, tags.attributeName, tags.definition(tags.propertyName)], class: 'tok-property' },
  { tag: [tags.tagName, tags.angleBracket], class: 'tok-tag' },
  { tag: tags.attributeValue, class: 'tok-string' },
  { tag: [tags.variableName, tags.definition(tags.variableName)], class: 'tok-var' },
  { tag: tags.operator, class: 'tok-op' },
  { tag: [tags.punctuation, tags.bracket, tags.separator], class: 'tok-punct' },
  { tag: [tags.meta, tags.annotation, tags.processingInstruction, tags.macroName], class: 'tok-meta' },
  { tag: tags.url, class: 'tok-meta' },
  { tag: tags.invalid, class: 'tok-invalid' },
  // Markdown tokens reuse the same classes as the Studio editor.
  { tag: tags.heading1, class: 'cm-md-h1' },
  { tag: tags.heading2, class: 'cm-md-h2' },
  { tag: tags.heading3, class: 'cm-md-h3' },
  { tag: tags.heading, class: 'cm-md-h3' },
  { tag: tags.strong, class: 'cm-md-strong' },
  { tag: tags.emphasis, class: 'cm-md-em' },
  { tag: tags.quote, class: 'cm-md-quote' },
  { tag: tags.monospace, class: 'cm-md-code' },
  { tag: [tags.link, tags.url], class: 'cm-md-link' },
  { tag: tags.contentSeparator, class: 'cm-md-hr' },
  { tag: tags.strikethrough, class: 'cm-md-meta' }
]);

const extensionCache = new Map<CodeLanguageId, Extension>();

export function languageExtensionFor(id: CodeLanguageId): Extension {
  const cached = extensionCache.get(id);
  if (cached) return cached;

  let ext: Extension;
  switch (id) {
    case 'html':
      ext = html({ autoCloseTags: true, matchClosingTags: true });
      break;
    case 'css':
      ext = css();
      break;
    case 'js':
      ext = javascript();
      break;
    case 'jsx':
      ext = javascript({ jsx: true });
      break;
    case 'ts':
      ext = javascript({ typescript: true });
      break;
    case 'tsx':
      ext = javascript({ jsx: true, typescript: true });
      break;
    case 'json':
      ext = jsonLanguage;
      break;
    case 'markdown':
      ext = markdown();
      break;
    case 'python':
      ext = pythonLanguage;
      break;
    case 'cs':
    case 'java':
    case 'c':
      ext = clikeLanguage;
      break;
    case 'sql':
      ext = sqlLanguage;
      break;
    default:
      ext = [];
  }

  extensionCache.set(id, ext);
  return ext;
}

export function codeLanguageExtensions(id: CodeLanguageId): Extension[] {
  return [languageExtensionFor(id), syntaxHighlighting(codeHighlightStyle)];
}
