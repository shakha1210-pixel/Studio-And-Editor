# My Studio

Yozish studiyasi va tinch o'qish xonasi. Kitoblar oddiy **Markdown (`.md`)** fayllar
sifatida kompyuteringizda saqlanadi. Ilova Windows uchun WPF (WebView2) qobiq va React
interfeysdan iborat.

## Imkoniyatlar

- **Kutubxona** — kitoblar, qidiruv, holat filtrlari, 6 xil rangli CSS 3D muqovalar (hover'da ochiladi), o'qish jarayoni.
- **O'qish (Reader)** — mundarija, xatcho'plar, tahririy izohlar, shrift va sahifa sozlamalari.
- **Studio (muharrir)** — visual va Markdown rejimlari, yonma-yon jonli ko'rish (chap va o'ng
  panel birga sinxron aylanadi), avtosaqlash, versiyalar tarixi, tahririy izohlar,
  HTML / MD eksport, chop etish.
- **Kod** — alohida VS Code uslubidagi bo'lim: papkalar daraxti (papka yaratish, ichida fayl
  ochish, papkani o'chirish), fayl paneli, tablar, topish va almashtirish (`Ctrl + F`), sintaksis
  ranglari, live preview. HTML, CSS, JS, TS, JSX, JSON, Markdown, Python, C#, Java, C/C++, SQL, XML va SVG
  fayllari. HTML sahifa uchun live preview CSS/JS fayllarini o'zi ulaydi, har o'zgarishda
  yangilanadi; ekran kengligi (to'liq / planshet / telefon), xatolar paneli va "Brauzerda
  ochish" bor. Fayllar alohida `%LOCALAPPDATA%\MyStudio\code-workspace` papkasida saqlanadi va
  kitob kutubxonasiga aralashmaydi.
- **Tezkor buyruqlar** — `Ctrl + Shift + P` buyruqlar paneli (barcha amallar bir joyda),
  `Ctrl + F` bob ichidan topish va almashtirish.
- **Brend** — logo belgisi, ilova ikonkasi, ishga tushish ekrani (splash va boot ekrani).
- **Ko'rinish** — Liquid Glass panellar, aurora fon, sokin animatsiyalar, Light / Sepia / Dark
  mavzular, fon rasmlari va shrift kutubxonasi.

## Muharrir qisqa tugmalari

| Tugma | Amal |
| --- | --- |
| `Ctrl + S` | Bobni yoki kod faylini darhol saqlash |
| `Ctrl + Shift + P` | Buyruqlar paneli |
| `Ctrl + F` | Topish va almashtirish |
| `Ctrl + E` | O'qish ↔ Studio |
| `Ctrl + S` (Kod) | Faol kod faylini saqlash |
| `Ctrl + F` (Kod) | Faol kod faylidan topish va almashtirish (Esc — yopish) |
| `Ctrl + B` / `Ctrl + I` | Qalin / kursiv |
| `Ctrl + K` | Havola |
| `Ctrl + 1 / 2 / 3` | Sarlavha darajasi |
| `Ctrl + Z` / `Ctrl + Shift + Z` | Bekor qilish / qaytarish |
| `F11` | Zen / fokus rejimi |

## Ishga tushirish

```bash
npm install                 # faqat birinchi marta (frontend uchun)
npm run build               # interfeys + Windows qobiq
npm start                   # ilova oynasini ochish
```

Faqat interfeysni brauzerda ko'rish: `npm run dev:ui`.
Ikonkani qayta yaratish: `node scripts/make-icon.mjs`.

## Tayer exe (installer pack)

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/package-release.ps1
```

Natija `release/` papkasida: `MyStudio-win-x64/MyStudio.exe` (o'zi bilan .NET runtime oladi)
va `MyStudio-win-x64.zip`. Arxivni ochib, `MyStudio.exe` ni ikki marta bossangiz ilova ochiladi.
Kompyuterda WebView2 runtime bo'lishi kerak (Windows 11 da o'rnatilgan bo'ladi).
