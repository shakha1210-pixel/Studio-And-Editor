export interface SearchMatch {
  from: number;
  to: number;
}

/**
 * Finds every non-overlapping match of `query` in `text`.
 * Offsets are character indexes in the original text.
 */
export function findMatches(text: string, query: string, caseSensitive: boolean): SearchMatch[] {
  if (!query) return [];
  const haystack = caseSensitive ? text : text.toLowerCase();
  const needle = caseSensitive ? query : query.toLowerCase();
  const result: SearchMatch[] = [];
  let pos = 0;
  while (pos <= haystack.length - needle.length) {
    const at = haystack.indexOf(needle, pos);
    if (at < 0) break;
    result.push({ from: at, to: at + needle.length });
    pos = at + needle.length;
  }
  return result;
}
