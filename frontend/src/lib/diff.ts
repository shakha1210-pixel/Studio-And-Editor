export interface DiffLine {
  type: 'same' | 'add' | 'del';
  text: string;
}

const MAX_LINES = 900;

/** Line-based diff (LCS) between two texts. Large texts fall back to a plain replace marker. */
export function diffLines(oldText: string, newText: string): DiffLine[] {
  const a = oldText.replace(/\r\n/g, '\n').split('\n');
  const b = newText.replace(/\r\n/g, '\n').split('\n');

  if (a.length > MAX_LINES || b.length > MAX_LINES) {
    return [
      ...a.map((text) => ({ type: 'del' as const, text })),
      ...b.map((text) => ({ type: 'add' as const, text }))
    ];
  }

  const n = a.length;
  const m = b.length;
  const width = m + 1;
  const table = new Uint16Array((n + 1) * width);

  for (let i = n - 1; i >= 0; i -= 1) {
    for (let j = m - 1; j >= 0; j -= 1) {
      table[i * width + j] =
        a[i] === b[j]
          ? table[(i + 1) * width + j + 1] + 1
          : Math.max(table[(i + 1) * width + j], table[i * width + j + 1]);
    }
  }

  const out: DiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) {
      out.push({ type: 'same', text: a[i] });
      i += 1;
      j += 1;
    } else if (table[(i + 1) * width + j] >= table[i * width + j + 1]) {
      out.push({ type: 'del', text: a[i] });
      i += 1;
    } else {
      out.push({ type: 'add', text: b[j] });
      j += 1;
    }
  }
  while (i < n) {
    out.push({ type: 'del', text: a[i] });
    i += 1;
  }
  while (j < m) {
    out.push({ type: 'add', text: b[j] });
    j += 1;
  }
  return out;
}

/** Collapse unchanged runs so the preview stays short. */
export function collapseDiff(lines: DiffLine[], context = 2): DiffLine[] {
  const keep = new Array<boolean>(lines.length).fill(false);
  lines.forEach((line, index) => {
    if (line.type === 'same') return;
    for (let k = Math.max(0, index - context); k <= Math.min(lines.length - 1, index + context); k += 1) {
      keep[k] = true;
    }
  });
  const out: DiffLine[] = [];
  let skipped = 0;
  const flushSkipped = () => {
    if (skipped > 0) {
      out.push({ type: 'same', text: `… ${skipped} ta o‘zgarmagan qator …` });
      skipped = 0;
    }
  };
  lines.forEach((line, index) => {
    if (keep[index]) {
      flushSkipped();
      out.push(line);
    } else {
      skipped += 1;
    }
  });
  if (out.length === 0) return lines.slice(0, 40);
  return out;
}

/** Count how many matches of `query` start before the match on `lineNumber` (1-based). */
export function occurrenceAtLine(content: string, lineNumber: number, query: string): number {
  if (!query) return 0;
  const lines = content.replace(/\r\n/g, '\n').split('\n');
  const needle = query.toLowerCase();
  let count = 0;
  const countIn = (line: string, until: number) => {
    const lower = line.toLowerCase();
    let from = 0;
    let idx: number;
    while ((idx = lower.indexOf(needle, from)) !== -1 && idx < until) {
      count += 1;
      from = idx + needle.length;
    }
  };
  for (let i = 0; i < Math.min(lineNumber - 1, lines.length); i += 1) {
    countIn(lines[i], Number.POSITIVE_INFINITY);
  }
  const target = lines[lineNumber - 1] ?? '';
  const hit = target.toLowerCase().indexOf(needle);
  if (hit >= 0) countIn(target, hit);
  return count;
}
