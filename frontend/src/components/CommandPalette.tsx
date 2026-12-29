import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Search } from 'lucide-react';

export interface CommandItem {
  id: string;
  label: string;
  hint?: string;
  group: string;
  kbd?: string;
  icon?: ReactNode;
  run: () => void;
}

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  commands: CommandItem[];
}

/** Quick command launcher for the editor: type a few letters, press Enter. */
export function CommandPalette({ open, onClose, commands }: CommandPaletteProps) {
  const [query, setQuery] = useState('');
  const [index, setIndex] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setIndex(0);
    const id = window.requestAnimationFrame(() => {
      inputRef.current?.focus();
    });
    return () => window.cancelAnimationFrame(id);
  }, [open]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return commands;
    const words = q.split(/\s+/);
    return commands.filter((command) => {
      const haystack = `${command.label} ${command.hint ?? ''} ${command.group} ${command.kbd ?? ''}`.toLowerCase();
      return words.every((word) => haystack.includes(word));
    });
  }, [commands, query]);

  useEffect(() => {
    setIndex(0);
  }, [query]);

  useEffect(() => {
    if (!open) return;
    const active = listRef.current?.querySelector<HTMLElement>('.palette-item.active');
    active?.scrollIntoView({ block: 'nearest' });
  }, [index, open]);

  const groups = useMemo(() => {
    const map = new Map<string, Array<{ item: CommandItem; order: number }>>();
    filtered.forEach((item, order) => {
      const bucket = map.get(item.group) ?? [];
      bucket.push({ item, order });
      map.set(item.group, bucket);
    });
    return Array.from(map.entries());
  }, [filtered]);

  if (!open) return null;

  const run = (item?: CommandItem) => {
    if (!item) return;
    onClose();
    item.run();
  };

  return (
    <div
      className="palette-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        className="palette glass-panel"
        role="dialog"
        aria-modal="true"
        aria-label="Buyruqlar paneli"
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            event.preventDefault();
            event.stopPropagation();
            onClose();
          } else if (event.key === 'ArrowDown') {
            event.preventDefault();
            setIndex((value) => (filtered.length ? Math.min(filtered.length - 1, value + 1) : 0));
          } else if (event.key === 'ArrowUp') {
            event.preventDefault();
            setIndex((value) => Math.max(0, value - 1));
          } else if (event.key === 'Enter') {
            event.preventDefault();
            run(filtered[index]);
          }
        }}
      >
        <div className="palette-search">
          <Search size={16} aria-hidden />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Buyruq yoki amal nomini yozing..."
            aria-label="Buyruq qidirish"
            spellCheck={false}
            autoComplete="off"
          />
          <kbd>Esc</kbd>
        </div>

        <div className="palette-list" ref={listRef} role="listbox" aria-label="Buyruqlar">
          {filtered.length === 0 && (
            <p className="palette-empty">Hech narsa topilmadi. Boshqa so&apos;z bilan urinib ko&apos;ring.</p>
          )}
          {groups.map(([group, bucket]) => (
            <div key={group} className="palette-group">
              <div className="palette-group-title">{group}</div>
              {bucket.map(({ item, order }) => {
                const active = order === index;
                return (
                  <button
                    key={item.id}
                    type="button"
                    role="option"
                    aria-selected={active}
                    className={`palette-item ${active ? 'active' : ''}`}
                    onMouseEnter={() => setIndex(order)}
                    onClick={() => run(item)}
                  >
                    <span className="palette-item-icon" aria-hidden>
                      {item.icon}
                    </span>
                    <span className="palette-item-text">
                      <span>{item.label}</span>
                      {item.hint && <small>{item.hint}</small>}
                    </span>
                    {item.kbd && <kbd>{item.kbd}</kbd>}
                  </button>
                );
              })}
            </div>
          ))}
        </div>

        <footer className="palette-foot" aria-hidden>
          <span>
            <kbd>↑</kbd>
            <kbd>↓</kbd> tanlash
          </span>
          <span>
            <kbd>Enter</kbd> bajarish
          </span>
          <span>
            <kbd>Esc</kbd> yopish
          </span>
        </footer>
      </section>
    </div>
  );
}
