import { useState } from 'react';
import { X } from 'lucide-react';
import type { BookMetadata, BookStatus, CoverTheme } from '../types/book';

const COVER_THEMES: Array<{ id: CoverTheme; label: string; swatch: string }> = [
  { id: 'sage', label: 'Yashil barg', swatch: 'linear-gradient(135deg, #688574, #41594b)' },
  { id: 'amber', label: 'Oltin sahifa', swatch: 'linear-gradient(135deg, #c79a5b, #8b6332)' },
  { id: 'slate', label: 'Tinch tun', swatch: 'linear-gradient(135deg, #5c6b7c, #343f4d)' },
  { id: 'terracotta', label: 'Iliq loy', swatch: 'linear-gradient(135deg, #b8735b, #7d4534)' },
  { id: 'ocean', label: 'Tiniq suv', swatch: 'linear-gradient(135deg, #527c8e, #2f4e5c)' },
  { id: 'plum', label: 'Kechki osmon', swatch: 'linear-gradient(135deg, #7d627f, #4c394f)' }
];

interface BookModalProps {
  existingMeta?: BookMetadata | null;
  onClose: () => void;
  onSave: (data: {
    title: string;
    subtitle: string;
    author: string;
    description: string;
    coverTheme: CoverTheme;
    status: BookStatus;
  }) => Promise<void>;
}

export function BookModal({ existingMeta, onClose, onSave }: BookModalProps) {
  const [title, setTitle] = useState(existingMeta?.title ?? '');
  const [subtitle, setSubtitle] = useState(existingMeta?.subtitle ?? '');
  const [author, setAuthor] = useState(existingMeta?.author ?? '');
  const [description, setDescription] = useState(existingMeta?.description ?? '');
  const [coverTheme, setCoverTheme] = useState<CoverTheme>(
    (existingMeta?.coverTheme as CoverTheme) || 'sage'
  );
  const [status, setStatus] = useState<BookStatus>(existingMeta?.status ?? 'draft');
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || saving) return;
    setSaving(true);
    try {
      await onSave({
        title: title.trim(),
        subtitle: subtitle.trim(),
        author: author.trim(),
        description: description.trim(),
        coverTheme,
        status
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card glass-panel" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2>{existingMeta ? "Kitob ma'lumotlari" : 'Yangi kitob yaratish'}</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Yopish">
            <X size={16} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="modal-form">
          <label className="field">
            <span>Kitob nomi *</span>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Masalan: Sokin Sahifalar"
              autoFocus
              required
            />
          </label>

          <label className="field">
            <span>Qisqa sarlavha (ixtiyoriy)</span>
            <input
              type="text"
              value={subtitle}
              onChange={(e) => setSubtitle(e.target.value)}
              placeholder="Masalan: Fikrlar va mulohazalar to'plami"
            />
          </label>

          <div className="field-row">
            <label className="field">
              <span>Muallif</span>
              <input
                type="text"
                value={author}
                onChange={(e) => setAuthor(e.target.value)}
                placeholder="Ismingiz"
              />
            </label>

            {existingMeta && (
              <label className="field">
                <span>Holati</span>
                <select value={status} onChange={(e) => setStatus(e.target.value as BookStatus)}>
                  <option value="draft">Qoralama</option>
                  <option value="reading">O&apos;qilmoqda</option>
                  <option value="published">Tayyor</option>
                </select>
              </label>
            )}
          </div>

          <label className="field">
            <span>Qisqacha tavsif</span>
            <textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Kitob haqida bir-ikki jumla..."
            />
          </label>

          <div className="field">
            <span>Muqova rangi</span>
            <div className="cover-swatches">
              {COVER_THEMES.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={`cover-swatch ${coverTheme === item.id ? 'selected' : ''}`}
                  style={{ background: item.swatch }}
                  onClick={() => setCoverTheme(item.id)}
                  title={item.label}
                />
              ))}
            </div>
          </div>

          <div className="modal-actions">
            <button type="button" className="btn-secondary" onClick={onClose}>
              Bekor qilish
            </button>
            <button type="submit" className="btn-primary" disabled={!title.trim() || saving}>
              {saving ? 'Saqlanmoqda...' : existingMeta ? 'Saqlash' : 'Kitob yaratish'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
