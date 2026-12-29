import { useState, type CSSProperties } from 'react';
import {
  Check,
  Cloud,
  FolderOpen,
  Image as ImageIcon,
  Keyboard,
  Palette,
  Plus,
  RefreshCw,
  Sparkles,
  Trash2,
  Type,
  X
} from 'lucide-react';
import { bridge } from '../lib/bridge';
import { useDialog } from '../lib/useDialog';
import type {
  WallpaperItem,
  CustomFontInfo,
  AppSettings,
  BackdropMode,
  ColumnWidthChoice,
  FontFamilyChoice,
  ThemeMode
} from '../types/book';

interface SettingsModalProps {
  settings: AppSettings;
  wallpapers: WallpaperItem[];
  systemFonts: string[];
  customFonts: CustomFontInfo[];
  onImportFont: () => Promise<void>;
  onDeleteFont: (fontId: string) => Promise<void>;
  onSyncWallpapers: () => Promise<boolean | void>;
  onImportWallpaper: () => Promise<void>;
  onDeleteWallpaper: (wallpaperId: string) => Promise<void>;
  osPlatform: string;
  onUpdateSettings: (next: AppSettings) => Promise<void>;
  onPickFolder: () => Promise<void>;
  onClose: () => void;
}

type SettingsTab = 'appearance' | 'wallpaper' | 'reading' | 'library' | 'sync' | 'shortcuts';

const TABS: Array<{ id: SettingsTab; label: string; title: string; desc: string; icon: typeof Palette }> = [
  { id: 'appearance', label: "Ko'rinish", title: "Ko'rinish va shaffoflik", desc: 'Mavzu, glass effekti va oynaning tinchligi', icon: Palette },
  { id: 'wallpaper', label: 'Fon rasmi', title: 'Fon rasmi', desc: "Bing kunlik rasmlari yoki o'z rasmingiz", icon: ImageIcon },
  { id: 'reading', label: "O'qish", title: "O'qish va tipografiya", desc: "Shrift, o'lcham va matn ustuni", icon: Type },
  { id: 'library', label: 'Kutubxona', title: 'Kutubxona papkasi', desc: "Kitoblar saqlanadigan .md papka", icon: FolderOpen },
  { id: 'sync', label: 'Sinxronizatsiya', title: 'Online sinxronizatsiya', desc: "Kelajakdagi bulut manbalari", icon: Cloud },
  { id: 'shortcuts', label: 'Qisqa tugmalar', title: 'Qisqa tugmalar', desc: 'Tez bajarish uchun klaviatura tugmalari', icon: Keyboard }
];

const safeUrl = (url?: string | null) => (url ?? '').replace(/["\\]/g, '');

function Slider({
  label,
  value,
  display,
  min,
  max,
  step = 1,
  onChange
}: {
  label: string;
  value: number;
  display: string;
  min: number;
  max: number;
  step?: number;
  onChange: (next: number) => void;
}) {
  const fill = ((value - min) / (max - min)) * 100;
  return (
    <label className="settings-slider">
      <span className="settings-slider-head">
        <span>{label}</span>
        <strong>{display}</strong>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        style={{ '--fill': `${fill}%` } as CSSProperties}
        onChange={(event) => onChange(Number(event.target.value))}
      />
    </label>
  );
}

export function SettingsModal({
  settings,
  wallpapers,
  systemFonts,
  customFonts,
  onImportFont,
  onDeleteFont,
  onSyncWallpapers,
  onImportWallpaper,
  onDeleteWallpaper,
  osPlatform,
  onUpdateSettings,
  onPickFolder,
  onClose
}: SettingsModalProps) {
  const [tab, setTab] = useState<SettingsTab>('appearance');
  const [syncing, setSyncing] = useState(false);
  const [wpNote, setWpNote] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const dialogRef = useDialog<HTMLDivElement>(true, onClose);

  const update = (patch: Partial<AppSettings>) => {
    void onUpdateSettings({ ...settings, ...patch });
  };

  const activeTab = TABS.find((item) => item.id === tab) ?? TABS[0];
  const activeWallpaper = wallpapers.find((item) => item.id === settings.activeWallpaperId) ?? null;
  const wallpaperUrl = safeUrl(settings.activeWallpaperUrl);
  const hasWallpaper = Boolean(wallpaperUrl);
  const bingAuto = settings.bingAutoDaily !== false;
  const fit = settings.wallpaperFit === 'contain' ? 'contain' : 'cover';
  const blur = settings.wallpaperBlur ?? 8;
  const dim = settings.wallpaperDim ?? 0.22;

  const chooseWallpaper = (item: WallpaperItem | null) => {
    if (item) {
      update({ activeWallpaperId: item.id, activeWallpaperUrl: item.url, backgroundSource: item.source });
    } else {
      update({ activeWallpaperId: null, activeWallpaperUrl: null, backgroundSource: 'desktop' });
    }
  };

  const handleDeleteWallpaper = async (item: WallpaperItem) => {
    setDeletingId(null);
    setWpNote(null);
    try {
      await onDeleteWallpaper(item.id);
      setWpNote('Rasm o‘chirildi');
    } catch {
      setWpNote('Rasmni o‘chirib bo‘lmadi');
    }
    window.setTimeout(() => setWpNote(null), 3500);
  };

  const handleSync = async () => {
    if (syncing) return;
    setSyncing(true);
    setWpNote(null);
    let ok: boolean | void = false;
    try {
      ok = await onSyncWallpapers();
    } catch {
      ok = false;
    }
    setSyncing(false);
    setWpNote(ok === false ? "Internetga ulanib bo'lmadi — keshlangan rasmlar qoldi." : 'Bing galereyasi yangilandi');
    window.setTimeout(() => setWpNote(null), 4000);
  };

  return (
    <div className="modal-backdrop settings-backdrop" onClick={onClose}>
      <div
        className="modal-card settings-shell glass-panel"
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label="Sozlamalar"
        tabIndex={-1}
        onClick={(event) => event.stopPropagation()}
      >
        <aside className="settings-side">
          <div className="settings-side-head">
            <span className="settings-side-mark">
              <Sparkles size={17} />
            </span>
            <h2>Sozlamalar</h2>
            <p>My Studio&apos;ni o&apos;zingizga moslang</p>
          </div>
          <nav aria-label="Sozlamalar bo'limlari">
            {TABS.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  className={`settings-nav-btn ${tab === item.id ? 'active' : ''}`}
                  aria-current={tab === item.id ? 'page' : undefined}
                  onClick={() => setTab(item.id)}
                >
                  <Icon size={16} />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
          <div className="settings-side-foot">My Studio · {osPlatform === 'windows11' ? 'Windows 11' : 'Windows 10'}</div>
        </aside>

        <div className="settings-main">
          <header className="settings-main-head">
            <div>
              <h3>{activeTab.title}</h3>
              <p>{activeTab.desc}</p>
            </div>
            <button type="button" className="icon-btn" onClick={onClose} aria-label="Yopish">
              <X size={16} />
            </button>
          </header>

          <div className="settings-panels" key={tab}>
            {tab === 'appearance' && (
              <div className="settings-panel">
                <div className="settings-group">
                  <div className="settings-group-title">Mavzu</div>
                  <div className="theme-cards" role="radiogroup" aria-label="Mavzu">
                    {(
                      [
                        ['light', 'Yorug‘', "Kunduzgi tinch qog'oz"],
                        ['sepia', 'Sepia', 'Iliq kitobiy sahifa'],
                        ['dark', 'Tungi', "Ko'zni charchatmaydigan qora"]
                      ] as Array<[ThemeMode, string, string]>
                    ).map(([id, label, desc]) => {
                      const active = settings.theme === id;
                      return (
                        <button
                          key={id}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          className={`theme-card theme-${id} ${active ? 'active' : ''}`}
                          onClick={() => update({ theme: id })}
                        >
                          <span className="theme-preview" aria-hidden>
                            <i />
                            <i />
                            <i />
                            <i />
                          </span>
                          <span className="theme-card-name">{label}</span>
                          <span className="theme-card-desc">{desc}</span>
                          {active && <Check size={20} className="theme-check" />}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="settings-group">
                  <div className="settings-group-title">Liquid Glass</div>
                  <div className="settings-row">
                    <div className="settings-row-text">
                      <div className="settings-row-label">Oyna materiali</div>
                      <div className="settings-row-desc">
                        {osPlatform === 'windows11' ? 'Windows 11 Acrylic / Mica oyna effekti' : 'Windows 10 Acrylic / Blur shaffof oyna effekti'}
                      </div>
                    </div>
                    <div className="settings-row-control segmented settings-seg">
                      {(
                        [
                          ['acrylic', 'Acrylic'],
                          ['mica', 'Mica'],
                          ['calm', 'Tiniq']
                        ] as Array<[BackdropMode, string]>
                      ).map(([id, label]) => (
                        <button
                          key={id}
                          type="button"
                          className={settings.backdropMode === id ? 'active' : ''}
                          onClick={() => update({ backdropMode: id })}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="settings-stack">
                    <Slider
                      label="Shaffoflik — yuqori bo'lsa, fon ko'proq ko'rinadi"
                      min={12}
                      max={92}
                      value={Math.round((settings.glassOpacity ?? 0.42) * 100)}
                      display={`${Math.round((1 - (settings.glassOpacity ?? 0.42)) * 100)}%`}
                      onChange={(next) => update({ glassOpacity: next / 100 })}
                    />
                  </div>
                </div>
              </div>
            )}

            {tab === 'wallpaper' && (
              <div className="settings-panel">
                <div className="wp-hero">
                  {hasWallpaper ? (
                    <>
                      <span
                        className="wp-hero-img"
                        style={{ backgroundImage: `url("${wallpaperUrl}")`, filter: `blur(${blur}px)` }}
                      />
                      <span className="wp-hero-dim" style={{ background: `rgba(10, 14, 22, ${dim})` }} />
                      <div className="wp-hero-meta">
                        <strong>{activeWallpaper?.title ?? 'Tanlangan fon'}</strong>
                        {activeWallpaper?.copyright && <span>{activeWallpaper.copyright}</span>}
                      </div>
                    </>
                  ) : (
                    <div className="wp-hero-empty">
                      <ImageIcon size={24} />
                      <span>Fon rasmi tanlanmagan</span>
                      <small>Galereyadan rasm tanlang yoki Bing&apos;dan yangilang.</small>
                    </div>
                  )}
                </div>

                <div className="wp-actions">
                  <button
                    type="button"
                    className="btn-primary btn-sm"
                    onClick={() => void handleSync()}
                    disabled={!bridge.isDesktopHost || syncing}
                  >
                    <RefreshCw size={14} className={syncing ? 'spin' : undefined} />
                    <span>{syncing ? 'Yangilanmoqda...' : "Bing'dan yangilash"}</span>
                  </button>
                  <button
                    type="button"
                    className="btn-secondary btn-sm"
                    onClick={() => void onImportWallpaper()}
                    disabled={!bridge.isDesktopHost || syncing}
                  >
                    <Plus size={14} />
                    <span>Rasm qo&apos;shish</span>
                  </button>
                  {wpNote && <span className="wp-status" role="status">{wpNote}</span>}
                </div>

                {!bridge.isDesktopHost && (
                  <p className="settings-hint">
                    Bing rasmlari va shaxsiy fayllar faqat desktop ilovada yuklanadi. Brauzerda avval keshlangan fonlar ko&apos;rinadi.
                  </p>
                )}

                <div className="wp-gallery" role="radiogroup" aria-label="Fon rasmi galereyasi">
                  <button
                    type="button"
                    role="radio"
                    aria-checked={!hasWallpaper}
                    className={`wp-tile wp-tile-none ${!hasWallpaper ? 'active' : ''}`}
                    onClick={() => chooseWallpaper(null)}
                  >
                    <ImageIcon size={18} />
                    <span className="wp-tile-name">Fon rasmsiz</span>
                  </button>
                  {wallpapers.map((item) => {
                    const active = settings.activeWallpaperId === item.id;
                    const canDelete = item.source === 'custom' && bridge.isDesktopHost;
                    const confirming = deletingId === item.id;
                    return (
                      <div key={item.id} className={`wp-tile-wrap ${active ? 'active' : ''}`}>
                        <button
                          type="button"
                          role="radio"
                          aria-checked={active}
                          className={`wp-tile ${active ? 'active' : ''}`}
                          style={{ backgroundImage: `url("${safeUrl(item.url)}")` }}
                          title={item.copyright ? `${item.title} — ${item.copyright}` : item.title}
                          onClick={() => chooseWallpaper(item)}
                        >
                          <span className="wp-tile-badge">{item.source === 'bing' ? 'Bing' : 'Shaxsiy'}</span>
                          {active && <Check size={20} className="wp-tile-check" />}
                          <span className="wp-tile-name">{item.title}</span>
                        </button>
                        {canDelete && (
                          <button
                            type="button"
                            className={`wp-tile-del ${confirming ? 'confirm' : ''}`}
                            title={confirming ? 'Yana bosing — rasm o‘chiriladi' : 'Rasmni o‘chirish'}
                            aria-label={confirming ? 'O‘chirishni tasdiqlang' : 'Rasmni o‘chirish'}
                            onClick={(event) => {
                              event.stopPropagation();
                              if (!confirming) {
                                setDeletingId(item.id);
                                window.setTimeout(() => {
                                  setDeletingId((cur) => (cur === item.id ? null : cur));
                                }, 3000);
                                return;
                              }
                              void handleDeleteWallpaper(item);
                            }}
                          >
                            <Trash2 size={12} />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>

                <div className="settings-group">
                  <div className="settings-row">
                    <div className="settings-row-text">
                      <div className="settings-row-label">Bing kunlik rasmi avtomatik</div>
                      <div className="settings-row-desc">
                        Ilova ochilganda kunlik Bing rasmi o&apos;zi yuklanadi va fon qilib qo&apos;yiladi.
                      </div>
                    </div>
                    <div className="settings-row-control">
                      <button
                        type="button"
                        role="switch"
                        aria-checked={bingAuto}
                        aria-label="Bing kunlik rasmi avtomatik"
                        className={`settings-switch ${bingAuto ? 'on' : ''}`}
                        onClick={() => update({ bingAutoDaily: !bingAuto })}
                      >
                        <span className="settings-switch-thumb" />
                      </button>
                    </div>
                  </div>
                  <div className="settings-row">
                    <div className="settings-row-text">
                      <div className="settings-row-label">Ekran&apos;ga moslash</div>
                      <div className="settings-row-desc">Rasm oyna o&apos;lchamiga avtomatik moslashadi</div>
                    </div>
                    <div className="settings-row-control segmented settings-seg">
                      {(
                        [
                          ['cover', "To'ldirish"],
                          ['contain', "Sig'dirish"]
                        ] as Array<['cover' | 'contain', string]>
                      ).map(([id, label]) => (
                        <button
                          key={id}
                          type="button"
                          className={fit === id ? 'active' : ''}
                          onClick={() => update({ wallpaperFit: id })}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="settings-stack">
                    <Slider
                      label="Fon xiraligi"
                      min={0}
                      max={24}
                      value={blur}
                      display={`${blur}px`}
                      onChange={(next) => update({ wallpaperBlur: next })}
                    />
                    <Slider
                      label="Fon qoraytirish"
                      min={0}
                      max={65}
                      value={Math.round(dim * 100)}
                      display={`${Math.round(dim * 100)}%`}
                      onChange={(next) => update({ wallpaperDim: next / 100 })}
                    />
                  </div>
                </div>
              </div>
            )}

            {tab === 'reading' && (
              <div className="settings-panel">
                <div className="settings-group">
                  <div className="settings-group-title">Shrift uslubi</div>
                  <div className="settings-row">
                    <div className="settings-row-text">
                      <div className="settings-row-label">Kitob shrifti</div>
                      <div className="settings-row-desc">Uzoq o&apos;qish uchun mos shrift uslubi</div>
                    </div>
                    <div className="settings-row-control segmented settings-seg">
                      {(
                        [
                          ['serif', 'Serif'],
                          ['sans', 'Sans'],
                          ['mono', 'Mono']
                        ] as Array<[FontFamilyChoice, string]>
                      ).map(([id, label]) => (
                        <button
                          key={id}
                          type="button"
                          className={settings.fontFamily === id ? 'active' : ''}
                          onClick={() => update({ fontFamily: id })}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="settings-stack">
                    <div>
                      <div className="settings-row-label">Shriftlar kutubxonasi</div>
                      <div className="settings-row-desc">Kompyuterdagi shriftlar yoki import qilingan shriftlar</div>
                    </div>
                    <select
                      className="settings-select"
                      aria-label="Shrift tanlash"
                      value={settings.customFontFamily ? `custom:${settings.customFontFamily}` : settings.fontFamily}
                      onChange={(event) => {
                        const value = event.target.value;
                        if (value.startsWith('custom:')) update({ customFontFamily: value.slice(7), fontFamily: 'serif' });
                        else update({ fontFamily: value as FontFamilyChoice, customFontFamily: null });
                      }}
                    >
                      <optgroup label="Standart uslublar">
                        <option value="serif">Serif — kitobiy</option>
                        <option value="sans">Sans — zamonaviy</option>
                        <option value="mono">Mono — texnik</option>
                      </optgroup>
                      <optgroup label="Tizim shriftlari">
                        {systemFonts.slice(0, 150).map((font) => (
                          <option key={font} value={`custom:${font}`}>{font}</option>
                        ))}
                      </optgroup>
                      {customFonts.length > 0 && (
                        <optgroup label="Import qilingan">
                          {customFonts.map((font) => (
                            <option key={font.id} value={`custom:${font.name}`}>{font.name}</option>
                          ))}
                        </optgroup>
                      )}
                    </select>
                    <div className="settings-btn-row">
                      <button
                        type="button"
                        className="btn-secondary btn-sm"
                        onClick={() => void onImportFont()}
                        disabled={!bridge.isDesktopHost}
                      >
                        Shrift import qilish (.ttf, .otf, .woff2)
                      </button>
                    </div>
                    {customFonts.map((font) => (
                      <div className="font-library-item" key={font.id}>
                        <span>{font.name}</span>
                        <button type="button" className="btn-quiet btn-sm" onClick={() => void onDeleteFont(font.id)}>
                          O&apos;chirish
                        </button>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="settings-group">
                  <div className="settings-group-title">Matn o&apos;lchamlari</div>
                  <div className="settings-stack">
                    <Slider
                      label="Shrift o'lchami"
                      min={14}
                      max={28}
                      value={settings.fontSize}
                      display={`${settings.fontSize}px`}
                      onChange={(next) => update({ fontSize: next })}
                    />
                    <Slider
                      label="Satr oralig'i"
                      min={1.3}
                      max={2.2}
                      step={0.1}
                      value={settings.lineHeight}
                      display={settings.lineHeight.toFixed(1)}
                      onChange={(next) => update({ lineHeight: next })}
                    />
                  </div>
                  <div className="settings-row">
                    <div className="settings-row-text">
                      <div className="settings-row-label">Sahifa kengligi</div>
                      <div className="settings-row-desc">Matn ustuni eni</div>
                    </div>
                    <div className="settings-row-control segmented settings-seg">
                      {(
                        [
                          ['narrow', 'Tor'],
                          ['medium', "O'rtacha"],
                          ['wide', 'Keng']
                        ] as Array<[ColumnWidthChoice, string]>
                      ).map(([id, label]) => (
                        <button
                          key={id}
                          type="button"
                          className={settings.columnWidth === id ? 'active' : ''}
                          onClick={() => update({ columnWidth: id })}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {tab === 'library' && (
              <div className="settings-panel">
                <div className="settings-group">
                  <div className="settings-group-title">Kutubxona papkasi (.md)</div>
                  <div className="settings-stack">
                    <code className="folder-path">{settings.libraryPath}</code>
                    <div className="settings-btn-row">
                      <button
                        type="button"
                        className="btn-secondary btn-sm"
                        onClick={() => void bridge.openLibraryFolder()}
                        disabled={!bridge.isDesktopHost}
                      >
                        <FolderOpen size={14} />
                        <span>Explorer&apos;da ochish</span>
                      </button>
                      <button
                        type="button"
                        className="btn-primary btn-sm"
                        onClick={() => void onPickFolder()}
                        disabled={!bridge.isDesktopHost}
                      >
                        Papkani o&apos;zgartirish
                      </button>
                    </div>
                  </div>
                </div>
                <p className="settings-hint">
                  Har bir kitob shu papkada alohida jild sifatida saqlanadi. Boblar oddiy Markdown (.md) fayllar — ularni istalgan
                  matn muharririda ochish mumkin.
                </p>
              </div>
            )}

            {tab === 'sync' && (
              <div className="settings-panel">
                <div className="settings-note">
                  <Cloud size={18} />
                  <div>
                    Hozircha kitoblar lokal <code>.md</code> papkalarda saqlanadi. Har bir kitob <code>book.json</code> ichida
                    online manba maydoni bilan tayyor — keyingi bosqichda GitHub, shaxsiy API yoki bulutli repolarni
                    to&apos;g&apos;ridan-to&apos;g&apos;ri ulash mumkin.
                  </div>
                </div>
              </div>
            )}

            {tab === 'shortcuts' && (
              <div className="settings-panel">
                <div className="shortcut-cards">
                  <div className="shortcut-card"><kbd>Ctrl + ⇧ + P</kbd><span>Buyruqlar paneli</span></div>
                  <div className="shortcut-card"><kbd>Ctrl + F</kbd><span>Topish va almashtirish</span></div>
                  <div className="shortcut-card"><kbd>Ctrl + ⇧ + F</kbd><span>Kitob va kutubxonadan qidirish</span></div>
                  <div className="shortcut-card"><kbd>Ctrl + E</kbd><span>O&apos;qish ↔ Studio</span></div>
                  <div className="shortcut-card"><kbd>Ctrl + S</kbd><span>Bobni darhol saqlash</span></div>
                  <div className="shortcut-card"><kbd>Ctrl + B / I</kbd><span>Qalin / Kursiv</span></div>
                  <div className="shortcut-card"><kbd>Ctrl + K</kbd><span>Havola qo&apos;shish</span></div>
                  <div className="shortcut-card"><kbd>Ctrl + 1 / 2 / 3</kbd><span>Sarlavha darajasi</span></div>
                  <div className="shortcut-card"><kbd>Ctrl + Z / ⇧ Z</kbd><span>Bekor qilish / qaytarish</span></div>
                  <div className="shortcut-card"><kbd>F11</kbd><span>Zen / Fokus rejimi</span></div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
