// Foton på arenor och städer: tools/foto.json (görs av scripts/foto.js) för appen (build-web.js) och webbsidorna (build-pages.js).
// Ett foto räknas bara om bilden finns i site/foto (från grenen foto, se deploy.yml), annars visas platsen med bara text.
// Varje foto: i = nummer (bilden är foto/<i>.avif), n = fotografen, u = bildens sida på Wikimedia Commons, l och lu = licensen och dess länk (tomt = fri bild), v = 1 för breda bilder
const fs = require("fs"), path = require("path"), { key } = require("./find-arena-ll.js");
let F = { a: {}, s: {} }; try { F = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "tools", "foto.json"), "utf8")); } catch (e) {}
const finns = new Set((() => { try { return fs.readdirSync(path.join(__dirname, "..", "site", "foto")).filter(f => f.endsWith(".avif")).map(f => f.slice(0, -5)); } catch (e) { return []; } })());
for (const t of ["a", "s"]) for (const k of Object.keys(F[t])) if (!finns.has(F[t][k].i)) delete F[t][k];
// en arena som bytt namn behåller sitt foto (src/renamed.js: gammalt namn → nytt)
const gamla = {}; for (const [o, n] of Object.entries(require("../src/renamed.js"))) (gamla[n] = gamla[n] || []).push(o);
const arena = (s, ort) => s ? [s, ...(gamla[s] || [])].map(x => F.a[key(x, ort)]).find(Boolean) || null : null, stad = n => F.s[n] || null;
module.exports = { F, arena, stad };
