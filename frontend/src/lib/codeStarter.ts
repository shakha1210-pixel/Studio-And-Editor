/** Starter workspace used by the browser preview fallback (no desktop host). */
export const CODE_STARTER_FILES: Record<string, string> = {
  'index.html': `<!doctype html>
<html lang="uz">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Birinchi sahifa</title>
  <link rel="stylesheet" href="styles.css" />
</head>
<body>
  <main class="card">
    <p class="eyebrow">Live preview</p>
    <h1>Salom, dunyo!</h1>
    <p class="lead">Bu faylni tahrirlang — o'ng tomondagi sahifa darhol yangilanadi.</p>
    <button id="count" type="button">Bosildi: 0</button>
  </main>
  <script src="app.js"></script>
</body>
</html>
`,
  'styles.css': `:root {
  color-scheme: light;
  font-family: "Segoe UI", system-ui, sans-serif;
}

body {
  margin: 0;
  min-height: 100vh;
  display: grid;
  place-items: center;
  background: linear-gradient(135deg, #f4efe4, #e3ece6);
  color: #24261f;
}

.card {
  width: min(420px, 88vw);
  padding: 32px;
  border-radius: 20px;
  background: rgba(255, 255, 255, 0.78);
  box-shadow: 0 24px 60px rgba(32, 46, 38, 0.16);
  text-align: center;
}

.eyebrow {
  margin: 0;
  text-transform: uppercase;
  letter-spacing: 0.14em;
  font-size: 11px;
  color: #4e6c5b;
}

h1 {
  margin: 6px 0 10px;
  font-size: 30px;
}

.lead {
  margin: 0;
  color: #67685f;
  line-height: 1.6;
}

button {
  margin-top: 16px;
  padding: 10px 18px;
  border: 0;
  border-radius: 10px;
  background: #4e6c5b;
  color: #fff;
  font: inherit;
  cursor: pointer;
}

button:hover {
  filter: brightness(1.08);
}
`,
  'app.js': `const button = document.getElementById('count');
let clicks = 0;

button.addEventListener('click', () => {
  clicks += 1;
  button.textContent = \`Bosildi: \${clicks}\`;
});
`
};
