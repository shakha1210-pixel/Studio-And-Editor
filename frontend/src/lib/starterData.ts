import type { BookSummary, LibraryStatePayload } from '../types/book';

export const STARTER_CHAPTERS: Record<string, Record<string, string>> = {
  'sokin-sahifalar': {
    '01-xush-kelibsiz.md': `# Sokin Sahifalar

**My Studio** — bu sizning shaxsiy yozish ustaxonangiz va tinch o'qish xonangiz. Har bir kitob oddiy va ishonchli **Markdown (\`.md\`)** fayllar shaklida o'z kompyuteringizda saqlanadi.

> "Yaxshi kitob — bu sokinlik bilan suhbatlashish san'ati. Chalg'ituvchi tugmalar yo'qolganda, fikrlar tiniqlashadi."

## Ikki muhit, bir joyda

Yuqori paneldagi rejim tugmalari orqali bir soniyada almashishingiz mumkin:

1. **O'qish (Calm Reader):** Ko'zni toliqtirmaydigan shrift, issiq qog'oz (*Light*), *Sepia* yoki yumshoq tun (*Dark*) rejimi, mundarija va xatcho'plar.
2. **Studio (MD Muharrir):** Boblar daraxti, yonma-yon jonli ko'rish (*Split*), fokus rejimi (\`F11\`) va avtomatik saqlash.

## Foydali qisqa tugmalar

- \`Ctrl + S\` — joriy bobni darhol saqlash
- \`Ctrl + E\` — **O'qish** va **Studio** rejimlari orasida tezkor almashish
- \`F11\` — Chalg'itmaydigan *Zen / Focus* rejimi
`,
    '02-yozish-madaniyati.md': `# Markdown bilan Erkin Yozish

Kitob yozayotganda dizayn haqida qayg'urish shart emas. Siz matn oqimiga e'tibor bering, qolganini **My Studio** chiroyli sahifaga aylantiradi.

### Matn uslublari

Oddiy matn ichida *urg'u berilgan fikrlar*, **muhim iboralar** va hatto she'riy parchalarni ham tabiiy yozishingiz mumkin:

> Tonggi shabada derazadan kirar,  
> Oq qog'oz ustida sokin iz qolar.  
> Har bir so'z — ko'ngilning bir parchasi,  
> Vaqt o'tib kitobda qalblarga borar.
`,
    '03-online-rejalar.md': `# Online Variantlar va Kelajak

Hozir barcha kitoblaringiz to'liq lokal \`.md\` papkalarda saqlanadi — internet bo'lmasa ham soniyasiga ochiladi va tahrirlanadi.

Keyingi bosqichda ushbu tuzilma ustiga osonlik bilan qo'shish mumkin:

- **Git / GitHub sinxronizatsiyasi** — yozgan boblaringizni bir tugma bilan online repoga uzatish
- **Veb-sayt / API bilan ulanish** — online variantlarni tortib olish va yangilash
- **PDF / EPUB eksport** — o'quvchilarga tayyor elektron kitob chiqarish
`
  },
  'tonggi-fikrlar': {
    '01-boshlanish.md': `# Tonggi Fikrlar

*Qoralama — muallifning shaxsiy daftari*

Har bir katta kitob bitta kichik qayd bilan boshlanadi. Bu bo'limni o'z kitobingiz uchun qoralama maydoniga aylantirishingiz yoki o'chirib, o'z \`.md\` fayllaringizni yuklashingiz mumkin.
`
  }
};

export const STARTER_STATE: LibraryStatePayload = {
  osPlatform: 'windows10',
  settings: {
    libraryPath: 'Documents\\My Studio Books',
    theme: 'light',
    backdropMode: 'acrylic',
    fontFamily: 'serif',
    fontSize: 18,
    lineHeight: 1.78,
    columnWidth: 'medium',
    lastBookId: 'sokin-sahifalar'
  },
  books: [
    {
      meta: {
        id: 'sokin-sahifalar',
        title: 'Sokin Sahifalar',
        subtitle: "My Studio bilan tanishuv qo'llanmasi",
        author: 'My Studio',
        description: "Yozish studiyasi va tinch o'qish muhitining imkoniyatlarini ko'rsatuvchi boshlang'ich kitobcha.",
        coverTheme: 'sage',
        status: 'reading',
        chapterOrder: ['01-xush-kelibsiz.md', '02-yozish-madaniyati.md', '03-online-rejalar.md'],
        lastReadChapter: '01-xush-kelibsiz.md',
        lastScrollRatio: 0,
        bookmarks: [],
        syncSource: { type: 'local' },
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      },
      chapters: [
        { fileName: '01-xush-kelibsiz.md', title: 'Sokin Sahifalar', wordCount: 95, updatedAt: new Date().toISOString() },
        { fileName: '02-yozish-madaniyati.md', title: 'Markdown bilan Erkin Yozish', wordCount: 62, updatedAt: new Date().toISOString() },
        { fileName: '03-online-rejalar.md', title: 'Online Variantlar va Kelajak', wordCount: 58, updatedAt: new Date().toISOString() }
      ],
      totalWords: 215
    } as BookSummary,
    {
      meta: {
        id: 'tonggi-fikrlar',
        title: 'Tonggi Fikrlar',
        subtitle: 'Mualliflik qoralamalari va qisqa mulohazalar',
        author: 'Muallif',
        description: "Studio rejimida tahrirlash va sinab ko'rish uchun namuna qoralama kitob.",
        coverTheme: 'amber',
        status: 'draft',
        chapterOrder: ['01-boshlanish.md'],
        lastReadChapter: '01-boshlanish.md',
        lastScrollRatio: 0,
        bookmarks: [],
        syncSource: { type: 'local' },
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      },
      chapters: [
        { fileName: '01-boshlanish.md', title: 'Tonggi Fikrlar', wordCount: 38, updatedAt: new Date().toISOString() }
      ],
      totalWords: 38
    } as BookSummary
  ]
};
