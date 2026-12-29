import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, ChevronUp, Replace, ReplaceAll, Search, X } from 'lucide-react';

interface FindReplaceBarProps {
  open: boolean;
  value: string;
  onApply: (next: string) => void;
  onReveal: (query: string, occurrence: number, caseSensitive: boolean) => void;
  onClose: () => void;
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function findMatches(text: string, query: string, caseSensitive: boolean): number[] {
  if (!query) return [];
  const pattern = new RegExp(escapeRegExp(query), caseSensitive ? 'g' : 'gi');
  const positions: number[] = [];
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(text)) !== null) {
    positions.push(match.index);
    if (match[0].length === 0) pattern.lastIndex += 1;
  }
  return positions;
}

/** In-chapter find and replace with match counter and jump-to-match. */
export function FindReplaceBar({ open, value, onApply, onReveal, onClose }: FindReplaceBarProps) {
  const [query, setQuery] = useState('');
  const [replacement, setReplacement] = useState('');
  const [caseSensitive, setCaseSensitive] = useState(false);
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const revealRef = useRef(onReveal);
  revealRef.current = onReveal;

  const matches = useMemo(() => findMatches(value, query, caseSensitive), [value, query, caseSensitive]);
  const safeActive = matches.length ? Math.min(active, matches.length - 1) : 0;

  useEffect(() => {
    if (!open) return;
    const id = window.requestAnimationFrame(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    });
    return () => window.cancelAnimationFrame(id);
  }, [open]);

  useEffect(() => {
    setActive(0);
  }, [query, caseSensitive]);

  useEffect(() => {
    if (!open) return;
    if (!query || matches.length === 0) {
      revealRef.current('', 0, false);
      return;
    }
    revealRef.current(query, safeActive, caseSensitive);
  }, [open, query, caseSensitive, safeActive, matches.length]);

  // Clear the painted find hit when the bar closes.
  useEffect(() => {
    if (!open) return;
    return () => revealRef.current('', 0, false);
  }, [open]);

  if (!open) return null;

  const step = (delta: number) => {
    if (matches.length === 0) return;
    setActive((safeActive + delta + matches.length) % matches.length);
  };

  const replaceOne = () => {
    if (matches.length === 0) return;
    const start = matches[safeActive];
    onApply(value.slice(0, start) + replacement + value.slice(start + query.length));
  };

  const replaceAll = () => {
    if (matches.length === 0) return;
    const pattern = new RegExp(escapeRegExp(query), caseSensitive ? 'g' : 'gi');
    onApply(value.replace(pattern, () => replacement));
  };

  return (
    <div className="find-bar glass-panel" role="search" aria-label="Topish va almashtirish">
      <div className="find-row">
        <div className="find-field">
          <Search size={14} aria-hidden />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Bobdan topish..."
            aria-label="Qidiruv so'zi"
            spellCheck={false}
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                event.stopPropagation();
                onClose();
              } else if (event.key === 'Enter') {
                event.preventDefault();
                step(event.shiftKey ? -1 : 1);
              }
            }}
          />
        </div>
        <span className={`find-count ${query && matches.length === 0 ? 'empty' : ''}`} aria-live="polite">
          {query ? (matches.length ? `${safeActive + 1} / ${matches.length}` : '0 ta') : ''}
        </span>
        <button type="button" className="mini-icon-btn" onClick={() => step(-1)} disabled={!matches.length} title="Oldingi moslik (Shift+Enter)" aria-label="Oldingi moslik">
          <ChevronUp size={14} />
        </button>
        <button type="button" className="mini-icon-btn" onClick={() => step(1)} disabled={!matches.length} title="Keyingi moslik (Enter)" aria-label="Keyingi moslik">
          <ChevronDown size={14} />
        </button>
        <button
          type="button"
          className={`mini-icon-btn find-case ${caseSensitive ? 'active' : ''}`}
          onClick={() => setCaseSensitive((v) => !v)}
          title="Katta-kichik harfni farqlash"
          aria-pressed={caseSensitive}
        >
          Aa
        </button>
        <button type="button" className="mini-icon-btn" onClick={onClose} title="Yopish (Esc)" aria-label="Yopish">
          <X size={14} />
        </button>
      </div>
      <div className="find-row">
        <div className="find-field">
          <Replace size={14} aria-hidden />
          <input
            type="text"
            value={replacement}
            onChange={(event) => setReplacement(event.target.value)}
            placeholder="Almashtirish matni..."
            aria-label="Almashtirish matni"
            spellCheck={false}
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                event.stopPropagation();
                onClose();
              } else if (event.key === 'Enter') {
                event.preventDefault();
                replaceOne();
              }
            }}
          />
        </div>
        <button type="button" className="btn-soft btn-xs" onClick={replaceOne} disabled={!matches.length} title="Joriy moslikni almashtirish (Enter)">
          <Replace size={13} />
          <span>Almashtirish</span>
        </button>
        <button type="button" className="btn-soft btn-xs" onClick={replaceAll} disabled={!matches.length} title="Barcha mosliklarni almashtirish">
          <ReplaceAll size={13} />
          <span>Hammasi</span>
        </button>
      </div>
    </div>
  );
}
