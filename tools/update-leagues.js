// Flyttar klubbar till rätt serie när en ny säsong har börjat dyka upp hos källan. Körs i nattjobbet, efter att matcher och tabeller hämtats.
// En klubb flyttas bara när den har minst två kommande matcher i en annan serie OCH inga i sin nuvarande, och finns i den nya seriens tabell.
// Klubbar som försvunnit ur sin serie utan att synas någon annanstans får "senast känd" (sista fältet 0).
// Kör: node tools/update-leagues.js [--dry]      Logg: tools/league-log.json
const fs = require("fs"), path = require("path"), ROOT = path.resolve(__dirname, ".."), SRC = path.join(ROOT, "src");
const read = f => JSON.parse(fs.readFileSync(path.join(ROOT, "site", "data", f), "utf8"));
function plan(C, ST, rows, today, WL) {
  const tier = {}, land = {}, num = {}; // nivå och land för serier som redan har kontrollerade klubbar
  for (const c of Object.values(C)) if (c[6] && c[7] != null && c[12]) { tier[c[6]] = tier[c[6]] || c[7]; (land[c[6]] = land[c[6]] || {})[c[3]] = 1; num[c[6]] = (num[c[6]] || 0) + 1; }
  const fut = {}; for (const r of rows) if (r[3] >= today && !r[4]) for (const i of [r[0], r[1]]) if (C[i]) { const o = fut[i] = fut[i] || {}; o[r[5]] = (o[r[5]] || 0) + 1; }
  const tab = {}; for (const l in ST) tab[l] = new Set(ST[l].groups.flatMap(g => g.rows.map(r => r[0]).filter(Boolean)));
  const moves = [], lost = [], isNat = c => /landslag/i.test(c[6] || "");
  for (const id in C) {
    const c = C[id], l = c[6]; if (!l || isNat(c)) continue; const f = fut[id] || {};
    if (f[l]) { if (!c[12] && f[l] >= 2 && tier[l] && tab[l] && tab[l].has(id)) moves.push([id, l, c[7], 1]); continue; } // tillbaka i schemat: kontrollerad igen
    const to = Object.keys(f).filter(x => x !== l && tier[x] && f[x] >= 2 && WL.has(x) === WL.has(l) && land[x][c[3]] && tab[x] && (tab[x].has(id) || !tab[x].size));
    if (to.length === 1) { moves.push([id, to[0], tier[to[0]], 1]); continue; }
    if (to.length || !c[12]) continue;
    // borta: seriens nya säsong är inlagd (tabellen full, matcher framåt) men klubben finns inte med
    const n = ST[l] ? ST[l].groups.reduce((s, g) => Math.max(s, g.rows.length), 0) : 0, live = tab[l] ? [...tab[l]].filter(i => fut[i] && fut[i][l]).length : 0;
    if (n >= 6 && !tab[l].has(id) && live >= 0.8 * tab[l].size && ST[l].groups.reduce((s, g) => s + g.rows.length, 0) >= 0.8 * num[l] && !Object.values(tab).some(t => t.has(id))) lost.push([id, l, c[7], 0]);
  }
  return { moves, lost };
}
// byter serie, nivå och kontrollflagga i klubbens rad, och ändrar inget annat
function editRow(text, c, l, t, v) {
  const q = s => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), at = text.search(new RegExp('\\["' + q(c[0]) + '"\\s*,')); if (at < 0) throw new Error("raden saknas");
  let d = 0, s = false, e = at; for (; e < text.length; e++) { const h = text[e]; if (s) { if (h === "\\") e++; else if (h === '"') s = false; } else if (h === '"') s = true; else if (h === "[") d++; else if (h === "]" && --d === 0) break; }
  const row = text.slice(at, e + 1).replace(new RegExp('"' + q(c[6]) + '"(\\s*,\\s*)' + c[7] + "(?=\\s*,)"), (_, m) => JSON.stringify(l) + m + t).replace(/(,\s*)[01]\]$/, (_, m) => m + v + "]");
  const o = JSON.parse(row); if (o[6] !== l || o[7] !== t || o[12] !== v || o.length !== c.length || o.some((x, k) => ![6, 7, 12].includes(k) && JSON.stringify(x) !== JSON.stringify(c[k]))) throw new Error("raden gick inte att ändra säkert");
  return text.slice(0, at) + row + text.slice(e + 1);
}
module.exports = { plan, editRow };
if (require.main === module) {
  const files = fs.readdirSync(SRC).filter(f => /^clubs.*\.js$/.test(f)), C = {}, F = {}, T = {};
  for (const f of files) { T[f] = fs.readFileSync(path.join(SRC, f), "utf8"); const L = require(path.join(SRC, f)); if (!Array.isArray(L)) continue; for (const c of L) if (Array.isArray(c)) { C[c[0]] = (L.raw || {})[c[0]] || c; F[c[0]] = f; } } // raw = raden som den står i filen, utan rättningarna (src/clubs.js)
  const WL = new Set(require(path.join(SRC, "clubs_women.js")).leagues.concat(require(path.join(SRC, "clubs_x26.js")).wleagues || []));
  const ST = read("standings.json").leagues, rows = read("fixtures.json").rows, today = new Date().toISOString().slice(0, 10);
  const { moves, lost } = plan(C, ST, rows, today, WL), all = [...moves, ...lost], done = [], fel = [];
  if (all.length > 600) { console.log(`Serier: ${all.length} ändringar är orimligt många, inget ändrat.`); process.exit(0); }
  for (const [id, l, t, v] of all) { const f = F[id], c = C[id]; try { T[f] = editRow(T[f], c, l, t, v); done.push([id, c[1], c[3], c[6], v ? l : "(senast känd)"]); } catch (e) { fel.push(c[1] + ": " + e.message); } }
  console.log(`### Serier\n${done.filter(x => x[4] !== "(senast känd)").length} klubbar flyttade, ${lost.length} ur sin serie, ${fel.length} fel`); for (const d of done) console.log(`- ${d[1]} (${d[2]}): ${d[3]} → ${d[4]}`); for (const x of fel) console.log("- FEL " + x);
  if (!process.argv.includes("--dry") && done.length) {
    const LOG = path.join(__dirname, "league-log.json"); let log = []; try { log = JSON.parse(fs.readFileSync(LOG, "utf8")); } catch (e) {}
    log.unshift({ d: today, n: done }); fs.writeFileSync(LOG, JSON.stringify(log.slice(0, 60), null, 1) + "\n");
    for (const f of new Set(done.map(x => F[x[0]]))) fs.writeFileSync(path.join(SRC, f), T[f]);
  }
}
