// Bygger site/archive/index.json från filerna i site/archive/<kod>/<säsong>.json.
// Körs i slutet av nattjobbet (och kan köras för hand): node tools/archive-index.js [site-mapp]
// names.json: källans egna lagnamn, för den som lägger in en egen lista i appen (js/lista.js). i = namn -> lag-id (bara när källan skriver
// annorlunda än vi och namnet är entydigt), u = lag utan id -> säsonger där de finns. Namnen är skrivna som appens norm() gör dem.
// Varje rad: [kod, liganamn, säsongsnyckel, säsongsetikett, antal matcher]. Nyaste säsongen först per kod,
// så att appen visar ligans nuvarande namn (t.ex. Championship, inte First Division).
const fs = require("fs"), path = require("path");
const norm = s => String(s ?? "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/ø/g, "o").replace(/æ/g, "ae").replace(/ß/g, "ss").replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();
function buildIndex(site) {
  const A = path.join(site, "archive"), rows = [], teams = {}, namn = new Map(), utan = {};
  let L = null; try { L = require("./archive-lag.js"); L.sok = L.sokare(require("../src/clubs.js")); } catch (e) { L = null; } // lag som saknar vårt id får det här, om namnet är entydigt
  for (const code of fs.readdirSync(A).sort()) {
    const dir = path.join(A, code);
    if (!fs.statSync(dir).isDirectory()) continue;
    const seasons = fs.readdirSync(dir).filter(f => /^\d{4}(-\d{2})?\.json$/.test(f)).map(f => f.slice(0, -5)).sort().reverse();
    for (const s of seasons) {
      let j; try { j = JSON.parse(fs.readFileSync(path.join(dir, s + ".json"), "utf8")); } catch (e) { continue; }
      if (!j || !Array.isArray(j.m) || !j.m.length) continue;
      if (L && L.fyllLag(j, code, L.sok)) fs.writeFileSync(path.join(dir, s + ".json"), JSON.stringify(j));
      rows.push([code, j.l || code, s, s.includes("-") ? s.replace("-", "/") : s, j.m.length]);
      // lag-id -> säsonger där laget finns (för "Sök lag" i arkivet)
      for (const t of j.t || []) if (t && t[0] && !/^(int|wc|ec)\./.test(code) && !/\bU\d\d\b/.test(t[0])) { const k = norm(t[0]); if (t[1]) { if (!namn.has(k)) namn.set(k, t[1]); else if (namn.get(k) !== t[1]) namn.set(k, null); } else (utan[k] = utan[k] || []).push(code + "/" + s); }
      for (const t of j.t || []) if (t && t[1]) (teams[t[1]] = teams[t[1]] || []).push(code + "/" + s);
    }
  }
  fs.writeFileSync(path.join(A, "index.json"), JSON.stringify(rows));
  for (const k in teams) teams[k] = [...new Set(teams[k])].sort((a, b) => b.split("/")[1].localeCompare(a.split("/")[1]));
  fs.writeFileSync(path.join(A, "teams.json"), JSON.stringify(teams));
  const vara = new Map(require("../src/clubs.js").map(r => [r[0], norm(r[1])])), i = {}; for (const [k, id] of namn) if (id && k && vara.has(id) && vara.get(id) !== k && !utan[k]) i[k] = id;
  fs.writeFileSync(path.join(A, "names.json"), JSON.stringify({ i, u: utan }));
  return rows;
}
if (require.main === module) {
  const site = path.resolve(process.argv[2] || path.join(__dirname, "..", "site"));
  const rows = buildIndex(site);
  console.log(`archive/index.json: ${rows.length} säsonger i ${new Set(rows.map(r => r[0])).size} serier`);
}
module.exports = { buildIndex };
