// Hämtar typsnitten (Bricolage Grotesque, Figtree, JetBrains Mono) från npm-paketen @fontsource och lägger dem
// i site/fonts/ med en fonts.css, så att sidan inte behöver hämta något från Google (besökarens IP skickas då inte dit).
// Bara latin och latin-ext (räcker för alla appens tolv språk). Körs via .github/workflows/fetch-fonts.yml.
const fs = require("fs"), path = require("path");
const OUT = path.join(__dirname, "..", "site", "fonts");
fs.mkdirSync(OUT, { recursive: true });
const pick = [
  ["@fontsource-variable/bricolage-grotesque", ["opsz.css", "index.css"]],
  ["@fontsource/figtree", ["400.css", "500.css", "600.css", "700.css"]],
  ["@fontsource/jetbrains-mono", ["500.css", "700.css"]],
];
let css = "/* Typsnitt hämtade från @fontsource (SIL Open Font License). Genereras av tools/fetch-fonts.js. */\n";
for (const [pkg, files] of pick) {
  const dir = path.dirname(require.resolve(pkg + "/package.json"));
  // variabla paketet: första filen som finns (opsz.css har både storlek och vikt)
  const list = pkg.includes("variable") ? [files.find(f => fs.existsSync(path.join(dir, f)))] : files;
  for (const f of list) {
    const src = fs.readFileSync(path.join(dir, f), "utf8");
    for (const m of src.matchAll(/\/\*\s*([^*]+?)\s*\*\/\s*@font-face\s*{([^}]*)}/g)) {
      const name = m[1], body = m[2];
      if (!/-latin(-ext)?-/.test(name)) continue;
      const u = body.match(/url\(\.\/files\/([^)]+\.woff2)\)/);
      if (!u) continue;
      fs.copyFileSync(path.join(dir, "files", u[1]), path.join(OUT, u[1]));
      const nb = body.replace(/src:[^;]+;/, `src:url(fonts/${u[1]}) format("woff2");`).replace(/\s+/g, " ").trim();
      css += `@font-face{${nb}}\n`;
    }
  }
}
// CSS:en klistras in överst i src/template.html (familjen heter där "Bricolage Grotesque", utan "Variable")
fs.writeFileSync(path.join(OUT, "fonts.css"), css);
console.log(fs.readdirSync(OUT).join("\n"));
console.log(css);
