# My Studio

<p align="center">
  <strong>A focused desktop workspace for writing, reading, managing books, and editing code.</strong>
  <br />
  <em>Yozish, o‘qish, kitoblarni boshqarish va kod tahrirlash uchun yagona desktop muhiti.</em>
</p>

<p align="center">
  <img alt="Platform" src="https://img.shields.io/badge/platform-Windows-0078D4?style=flat-square" />
  <img alt="Frontend" src="https://img.shields.io/badge/frontend-React%2019%20%7C%20TypeScript-3178C6?style=flat-square" />
  <img alt="Desktop" src="https://img.shields.io/badge/desktop-C%23%20%7C%20WPF-512BD4?style=flat-square" />
  <img alt="Runtime" src="https://img.shields.io/badge/runtime-.NET%2011-512BD4?style=flat-square" />
</p>

<p align="center">
  <a href="#overview">English</a> ·
  <a href="#uzbek">O‘zbekcha</a>
</p>

---

## Overview

**My Studio** is a Windows desktop application that brings a book library, reading environment, writing studio, and code workspace together in one place.

The application combines a React and TypeScript interface with a native C# / WPF desktop host. The frontend runs inside Microsoft WebView2 and communicates with the host through a small JSON-based messaging bridge.

The goal is to provide a calm, customizable environment for long-form writing while keeping a separate, practical workspace for code editing.

### Key capabilities

- **Library** — organize books, search the collection, filter by reading status, choose covers, and track reading progress.
- **Reader** — navigate the table of contents, use bookmarks and editorial notes, and customize typography and page settings.
- **Writing Studio** — work in visual or Markdown mode, use synchronized side-by-side live preview, autosave, version history, editorial notes, export to HTML or Markdown, and print.
- **Code workspace** — edit project files in a VS Code-inspired interface with a file explorer, tabs, syntax highlighting, and live preview.
- **Live HTML preview** — preview HTML with linked CSS and JavaScript, switch between desktop, tablet, and phone viewport presets, inspect errors, and open a page in the browser.
- **Command palette** — access application actions from one place with Ctrl + Shift + P.
- **Appearance** — Light, Sepia, and Dark themes, Liquid Glass-inspired panels, aurora background, subtle motion, wallpaper options, and a font library.
- **Desktop integration** — native window behavior, file dialogs, and local filesystem-backed storage.

### Screenshots

Screenshots will be added after the next UI capture pass.

| Library | Reader |
| --- | --- |
| _Screenshot coming soon_ | _Screenshot coming soon_ |

| Writing Studio | Code Workspace |
| --- | --- |
| _Screenshot coming soon_ | _Screenshot coming soon_ |

---

## Architecture

My Studio follows a **web UI + native desktop host** architecture. React owns presentation and interaction; the WPF host provides desktop integration and access to local services.

### System architecture

~~~mermaid
flowchart TB
    subgraph UI["Presentation layer · React / TypeScript"]
      LIB["Library"]
      READ["Reader"]
      STUDIO["Writing Studio"]
      CODE["Code workspace"]
      SETTINGS["Settings"]
      BRIDGE["DesktopBridge"]
      LIB --> BRIDGE
      READ --> BRIDGE
      STUDIO --> BRIDGE
      CODE --> BRIDGE
      SETTINGS --> BRIDGE
    end

    subgraph HOST["Desktop integration · WebView2 + WPF"]
      WEBVIEW["Microsoft WebView2"]
      DISPATCH["BridgeService"]
      WINDOW["Window lifecycle and native dialogs"]
      WEBVIEW <--> DISPATCH
      DISPATCH --> WINDOW
    end

    subgraph SERVICES["Application services · C# / .NET"]
      LIBS["LibraryService"]
      CODES["CodeService"]
      ASSETS["AssetService"]
    end

    subgraph STORAGE["Local storage"]
      BOOKS["Book and library data"]
      WORKSPACE["Code workspace files"]
      ASSETFILES["Fonts, wallpapers, manifests"]
    end

    BRIDGE <-->|"JSON messages"| WEBVIEW
    DISPATCH --> LIBS
    DISPATCH --> CODES
    DISPATCH --> ASSETS
    LIBS --> BOOKS
    CODES --> WORKSPACE
    ASSETS --> ASSETFILES
~~~

### Request / response flow

1. A frontend feature calls the typed desktop bridge.
2. The bridge sends a JSON message containing an ID, action, and payload through WebView2.
3. The host-side BridgeService parses the message and dispatches the action to the relevant service.
4. The service performs the requested operation, such as reading or writing local application data.
5. The host returns a response with the same request ID. Host-originated events can also be sent to the frontend.

~~~mermaid
sequenceDiagram
    participant UI as React feature
    participant DB as DesktopBridge
    participant WV as WebView2
    participant BS as BridgeService
    participant S as .NET service

    UI->>DB: invoke(action, payload)
    DB->>WV: postMessage({ id, action, payload })
    WV->>BS: WebMessageReceived
    BS->>S: dispatch action
    S-->>BS: result
    BS-->>WV: { type: response, id, ok, data }
    WV-->>DB: response message
    DB-->>UI: resolve result
~~~

### Browser fallback

When the application is opened outside the WebView2 desktop host, the frontend has a browser fallback. It uses localStorage for a limited set of development/demo state, including library state, chapters, snapshots, and code data. Host-only capabilities such as native dialogs and desktop window operations are not available in this mode.

---

## Technology stack

| Area | Technologies |
| --- | --- |
| Frontend | React 19, TypeScript, Vite |
| Desktop host | C#, .NET 11, WPF |
| Web runtime | Microsoft WebView2 |
| Frontend ↔ host communication | JSON messages over WebView2 |
| Local persistence | Local filesystem, JSON manifests, browser localStorage fallback |
| Packaging | PowerShell release script, self-contained Windows x64 output |

---

## Repository structure

~~~text
.
├── frontend/
│   └── src/
│       └── lib/
│           └── bridge.ts          # Frontend desktop bridge
├── host/
│   ├── MyStudio.csproj            # WPF / .NET desktop host project
│   ├── MainWindow                 # Main desktop window and WebView2 lifecycle
│   └── ...                        # Bridge and application services
├── scripts/
│   ├── make-icon.mjs              # Application icon generation
│   └── package-release.ps1        # Windows release packaging
├── package.json
└── README.md
~~~

The tree above highlights the main application boundaries; it is not an exhaustive listing of every source file.

---

## Data and storage

The desktop application stores its data locally under the current Windows user's Local AppData directory.

| Data | Location / owner |
| --- | --- |
| Application assets | %LOCALAPPDATA%\\MyStudio\\assets |
| Custom fonts and wallpapers | Managed by AssetService; includes asset files and JSON manifests |
| Code workspace | %LOCALAPPDATA%\\MyStudio\\code-workspace |
| WebView2 profile | %LOCALAPPDATA%\\MyStudio\\WebView2 |
| Book and library data | Managed by the desktop library service |

The code workspace is kept separate from the book library so code files do not mix with writing projects.

---

## Getting started

### Platform

- Windows desktop environment.
- Node.js and npm for frontend dependencies and scripts.
- .NET 11 SDK for building the desktop host.
- Microsoft Edge WebView2 Runtime to run the desktop application.

### Install dependencies

Clone the repository and install the frontend dependencies:

~~~bash
git clone https://github.com/shakha1210-pixel/Studio-And-Editor.git
cd Studio-And-Editor
npm install
~~~

### Run in development

Start the frontend UI in a browser:

~~~bash
npm run dev:ui
~~~

The browser fallback is intended for UI development and does not provide the full native desktop feature set.

### Build and launch the desktop application

~~~bash
npm run build
npm start
~~~

The build command builds the interface and Windows desktop host. The start command opens the application window.

### Create a Windows release package

Run the packaging script from PowerShell:

~~~powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/package-release.ps1
~~~

The release output is written to the release/ directory. The package includes a Windows x64 application folder and a ZIP archive. The packaged executable is self-contained with the .NET runtime; the WebView2 Runtime is still required on the target machine.

### Regenerate the application icon

~~~bash
node scripts/make-icon.mjs
~~~

---

## Keyboard shortcuts

| Shortcut | Action |
| --- | --- |
| Ctrl + S | Save the current chapter or active code file |
| Ctrl + Shift + P | Open the command palette |
| Ctrl + F | Find and replace within the current chapter |
| Ctrl + E | Switch between Reader and Studio |
| Ctrl + B | Toggle bold |
| Ctrl + I | Toggle italic |
| Ctrl + K | Insert a link |
| Ctrl + 1 / 2 / 3 | Apply heading level |
| Ctrl + Z | Undo |
| Ctrl + Shift + Z | Redo |
| F11 | Toggle Zen / focus mode |

---

## Design principles

- **Writing-first:** keep the writing and reading experience focused and comfortable.
- **Clear boundaries:** keep book data and code workspace data separate.
- **Native where it matters:** use the desktop host for filesystem access, dialogs, and window lifecycle.
- **Graceful fallback:** allow the frontend UI to run in a browser for development, with clearly limited capabilities.
- **Local-first:** keep application data on the user's machine.

## Current scope and notes

- My Studio is currently documented as a Windows desktop application.
- Browser mode is a development fallback, not a replacement for the native desktop host.
- Some desktop actions require WebView2 and the WPF host.
- Screenshots and additional release documentation will be added as the UI and packaging workflow are finalized.

## License

No license has been specified in this repository yet. Until a license is added, standard copyright applies and reuse or redistribution is not automatically granted.

---

<a id="uzbek"></a>
# O‘zbekcha

## Loyiha haqida

**My Studio** — kitoblar kutubxonasi, o‘qish muhiti, yozuv muharriri va kod bilan ishlash imkoniyatlarini bitta Windows desktop ilovasida birlashtiruvchi dastur.

Ilova React va TypeScript asosidagi interfeysni C# / WPF desktop qobig‘i bilan birlashtiradi. Frontend Microsoft WebView2 ichida ishlaydi va desktop host bilan JSON xabarlariga asoslangan bridge orqali muloqot qiladi.

Asosiy maqsad — katta hajmdagi matnlar bilan ishlash uchun qulay, sozlanadigan va chalg‘itmaydigan muhit yaratish; shu bilan birga kod tahrirlash uchun alohida ish maydonini taqdim etish.

### Asosiy imkoniyatlar

- **Kutubxona** — kitoblarni tartiblash, qidirish, o‘qish holati bo‘yicha filtrlash, muqova tanlash va jarayonni kuzatish.
- **Reader** — mundarija, xatcho‘plar, tahririy izohlar, shrift va sahifa sozlamalari.
- **Writing Studio** — vizual yoki Markdown rejimida yozish, sinxron yonma-yon live preview, avtomatik saqlash, versiyalar tarixi, tahririy izohlar, HTML / Markdown eksporti va chop etish.
- **Code workspace** — VS Code uslubidagi fayl paneli, tablar, sintaksis ranglari va live preview bilan kod tahrirlash.
- **HTML live preview** — HTML sahifani CSS va JavaScript bilan ko‘rish, desktop / planshet / telefon o‘lchamlarini tanlash, xatolarni ko‘rish va sahifani brauzerda ochish.
- **Buyruqlar paneli** — Ctrl + Shift + P orqali amallarga tezkor kirish.
- **Ko‘rinish** — Light, Sepia va Dark mavzulari, Liquid Glass uslubidagi panellar, aurora fon, sokin animatsiyalar, fon rasmlari va shrift kutubxonasi.
- **Desktop integratsiyasi** — native oyna boshqaruvi, fayl dialoglari va lokal fayl tizimi bilan ishlash.

### Screenshot’lar

Screenshot’lar keyingi UI capture bosqichida qo‘shiladi.

| Kutubxona | O‘qish oynasi |
| --- | --- |
| _Screenshot tez orada qo‘shiladi_ | _Screenshot tez orada qo‘shiladi_ |

| Yozuv muharriri | Kod muharriri |
| --- | --- |
| _Screenshot tez orada qo‘shiladi_ | _Screenshot tez orada qo‘shiladi_ |

---

## Arxitektura

My Studio **web interfeys + native desktop host** arxitekturasidan foydalanadi. React interfeys va foydalanuvchi harakatlarini boshqaradi; WPF host esa desktop imkoniyatlari va lokal servislarni taqdim etadi.

### Tizim arxitekturasi

Yuqoridagi diagrammada frontend modullari, WebView2 orqali xabar almashinuvi, BridgeService, .NET servislar va lokal saqlash qatlamlari ko‘rsatilgan.

### So‘rov va javob oqimi

1. Frontend moduli desktop bridge orqali amalni chaqiradi.
2. Bridge WebView2 orqali ID, action va payload maydonlariga ega JSON xabarini yuboradi.
3. Host ichidagi BridgeService xabarni tahlil qiladi va kerakli servisga yo‘naltiradi.
4. Servis lokal ma’lumotni o‘qish yoki yozish kabi amalni bajaradi.
5. Host so‘rov ID’siga mos javobni frontendga qaytaradi. Host frontendga alohida event’lar ham yuborishi mumkin.

### Brauzer fallback rejimi

Ilova WebView2 desktop host’siz brauzerda ochilganda frontend cheklangan fallback rejimidan foydalanadi. Bu rejim kutubxona holati, boblar, snapshot’lar va kod ma’lumotlarining bir qismini localStorage’da saqlaydi. Native fayl dialoglari va desktop oyna boshqaruvi kabi imkoniyatlar brauzer rejimida mavjud emas.

---

## Texnologiyalar

| Qatlam | Texnologiyalar |
| --- | --- |
| Frontend | React 19, TypeScript, Vite |
| Desktop host | C#, .NET 11, WPF |
| Web runtime | Microsoft WebView2 |
| Frontend ↔ host aloqa | WebView2 orqali JSON xabarlari |
| Lokal saqlash | Lokal fayl tizimi, JSON manifestlar, brauzerda localStorage fallback |
| Paketlash | PowerShell release skripti, Windows x64 self-contained build |

---

## Repository tuzilishi

~~~text
.
├── frontend/
│   └── src/
│       └── lib/
│           └── bridge.ts          # Frontend desktop bridge
├── host/
│   ├── MyStudio.csproj            # WPF / .NET desktop host loyihasi
│   ├── MainWindow                 # Asosiy desktop oyna va WebView2 lifecycle
│   └── ...                        # Bridge va application servislar
├── scripts/
│   ├── make-icon.mjs              # Ilova ikonkasini yaratish
│   └── package-release.ps1        # Windows release paketlash
├── package.json
└── README.md
~~~

Bu daraxt asosiy qismlarni ko‘rsatadi; barcha source fayllarning to‘liq ro‘yxati emas.

---

## O‘rnatish va ishga tushirish

### Talablar

- Windows desktop muhiti.
- Frontend dependency va skriptlari uchun Node.js hamda npm.
- Desktop host’ni build qilish uchun .NET 11 SDK.
- Desktop ilovani ishga tushirish uchun Microsoft Edge WebView2 Runtime.

### Loyihani yuklab olish

~~~bash
git clone https://github.com/shakha1210-pixel/Studio-And-Editor.git
cd Studio-And-Editor
npm install
~~~

### Development rejimi

Interfeysni brauzerda ishga tushirish:

~~~bash
npm run dev:ui
~~~

Brauzer fallback rejimi UI ishlab chiqish uchun mo‘ljallangan; u native desktop imkoniyatlarining barchasini taqdim etmaydi.

### Desktop ilovani build qilish va ishga tushirish

~~~bash
npm run build
npm start
~~~

Build buyrug‘i interfeys va Windows desktop host’ni build qiladi. Start buyrug‘i ilova oynasini ochadi.

### Windows release paketini yaratish

PowerShell’da quyidagi skriptni bajaring:

~~~powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/package-release.ps1
~~~

Natija release/ papkasiga yoziladi. Paket ichida Windows x64 ilova papkasi va ZIP arxiv bo‘ladi. EXE .NET runtime bilan self-contained tarzda yig‘iladi, ammo target kompyuterda WebView2 Runtime bo‘lishi kerak.

### Ilova ikonkasini qayta yaratish

~~~bash
node scripts/make-icon.mjs
~~~

---

## Klaviatura qisqa tugmalari

| Tugma | Amal |
| --- | --- |
| Ctrl + S | Faol bob yoki kod faylini saqlash |
| Ctrl + Shift + P | Buyruqlar panelini ochish |
| Ctrl + F | Joriy bob ichidan topish va almashtirish |
| Ctrl + E | Reader va Studio o‘rtasida o‘tish |
| Ctrl + B | Qalin yozuv |
| Ctrl + I | Kursiv yozuv |
| Ctrl + K | Havola qo‘shish |
| Ctrl + 1 / 2 / 3 | Sarlavha darajasini tanlash |
| Ctrl + Z | Bekor qilish |
| Ctrl + Shift + Z | Qaytarish |
| F11 | Zen / fokus rejimini yoqish yoki o‘chirish |

---

## Dizayn tamoyillari

- **Yozuvga yo‘naltirilgan:** yozish va o‘qish jarayoni qulay hamda chalg‘itmaydigan bo‘lishi kerak.
- **Aniq ajratilgan ma’lumotlar:** kitoblar va kod workspace ma’lumotlari bir-biriga aralashmaydi.
- **Kerakli joyda native imkoniyatlar:** fayl tizimi, dialoglar va oyna lifecycle’i desktop host orqali boshqariladi.
- **Fallback:** frontend brauzerda ham ishlashi mumkin, lekin imkoniyatlari cheklangan.
- **Local-first:** ilova ma’lumotlari foydalanuvchining kompyuterida saqlanadi.

## Hozirgi holat va izohlar

- My Studio hozircha Windows desktop ilovasi sifatida hujjatlashtirilgan.
- Brauzer rejimi native desktop host o‘rnini bosmaydi; u development fallback hisoblanadi.
- Ayrim desktop amallari uchun WebView2 va WPF host talab qilinadi.
- Screenshot’lar va qo‘shimcha release hujjatlari keyingi bosqichlarda qo‘shiladi.

## Litsenziya

Repository’da hozircha litsenziya ko‘rsatilmagan. Litsenziya qo‘shilmaguncha standart mualliflik huquqi amal qiladi; qayta foydalanish yoki tarqatishga avtomatik ruxsat berilmaydi.

---

<p align="center">
  <sub>My Studio · Built for focused work.</sub>
</p>
