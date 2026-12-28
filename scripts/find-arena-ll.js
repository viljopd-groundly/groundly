// Letar arenornas koordinater i Wikidata (CC0). Körs i GitHub Actions (öppet nät):
//   node scripts/find-arena-ll.js            alla arenor som saknas i tools/arena_found.json
//   ALLA=1 node scripts/find-arena-ll.js     alla på nytt
// Resultatet hamnar i tools/arena_found.json och granskas innan scripts/arena-ll.js gör src/arena_ll.json av det.
const fs = require("fs"), path = require("path");
const ROOT = path.join(__dirname, "..");
const R = require("../src/clubs.js"), GEO = require("../src/geo.js");
const OUT = path.join(ROOT, "tools", "arena_found.json");
const UA = { "User-Agent": "GroundlyBot/1.0 (https://groundly.football; https://github.com/viljopd-groundly/groundly)" };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const norm = s => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/ø/g, "o").replace(/æ/g, "ae").replace(/ß/g, "ss").replace(/ł/g, "l").replace(/đ/g, "d").replace(/ı/g, "i").replace(/[^a-z0-9]+/g, " ").trim();
const key = (s, city) => norm(s).replace(/ /g, "-").slice(0, 80) + "|" + city;
const km = (a, b) => { const r = x => x * Math.PI / 180, dA = r(b[0] - a[0]), dO = r(b[1] - a[1]), h = Math.sin(dA / 2) ** 2 + Math.cos(r(a[0])) * Math.cos(r(b[0])) * Math.sin(dO / 2) ** 2; return 12742 * Math.asin(Math.sqrt(h)); };
async function J(params) {
  const u = "https://www.wikidata.org/w/api.php?format=json&formatversion=2&maxlag=5&" + new URLSearchParams(params);
  for (let i = 0; i < 6; i++) {
    try {
      const r = await fetch(u, { headers: UA, signal: AbortSignal.timeout(30000) });
      if (r.status === 429 || r.status >= 500) { await sleep((+r.headers.get("retry-after") || 3 * (i + 1)) * 1000); continue; }
      const j = await r.json(); if (j.error && j.error.code === "maxlag") { await sleep(4000); continue; } return j;
    } catch (e) { await sleep(2000 * (i + 1)); }
  }
  return null;
}
// ord som inte säger vilken arena det är
const GEN = new Set("stadion stadium stadio estadio estadi stade stadionul arena arenan park parken sportplatz sportpark sportanlage sportzentrum sportforum sports sport complex complexe complejo centro centre center ground field pitch municipal municipale comunale communal communale campo campos de deportes deportivo sportivo sportif sportivi idrottsplats ip idrettsplass idraetspark idraettens stadyumu stadi stadyum stadiumi stadiya city town the of la le les el los da do dos das di del della delle dei al an der den am im in und och og y e football fussball futebol futbol calcio kunstgras kunstrasen kunstgress konstgras plan plass banen bane vallen vall ny new nuevo nya nowy nove old gamla gamle".split(" "));
const words = s => norm(s).split(" ").filter(Boolean);
const core = s => words(s).filter(w => !GEN.has(w));
function sim(a, b, city) {
  if (norm(a) === norm(b)) return 1;
  const cw = new Set(words(city)); let A = core(a), B = core(b); const a1 = A.filter(w => !cw.has(w)), b1 = B.filter(w => !cw.has(w));
  if (a1.length && b1.length) { A = a1; B = b1; } if (!A.length || !B.length) return norm(a).replace(/ /g, "") === norm(b).replace(/ /g, "") ? 1 : 0;
  const SB = new Set(B), hit = A.filter(w => SB.has(w) || B.some(x => x.length > 4 && w.length > 4 && (x.startsWith(w) || w.startsWith(x)))).length;
  const joined = A.join("") === B.join("") ? 1 : 0; return Math.max(joined, hit / Math.max(A.length, B.length) * .9 + (hit === Math.min(A.length, B.length) ? .1 : 0));
}
const VENUE = /stadium|stadion|stadi|arena|ground|football|soccer|sports? (venue|complex|cent|facility|field|park)|pitch|athletic|velodrome|multi-purpose|idrott|sportplatz|campo|park\b/i;
const ents = new Map();
async function load(ids) {
  const need = [...new Set(ids)].filter(i => !ents.has(i));
  for (let i = 0; i < need.length; i += 50) {
    const j = await J({ action: "wbgetentities", ids: need.slice(i, i + 50).join("|"), props: "labels|aliases|descriptions|claims" });
    for (const [id, e] of Object.entries((j && j.entities) || {})) {
      const c = e.claims || {}, v = p => (c[p] || []).filter(x => x.rank !== "deprecated").map(x => x.mainsnak.datavalue && x.mainsnak.datavalue.value).filter(Boolean);
      const co = v("P625")[0]; const names = new Set(); Object.values(e.labels || {}).forEach(l => names.add(l.value)); Object.values(e.aliases || {}).forEach(l => l.forEach(x => names.add(x.value))); v("P1448").forEach(x => x.text && names.add(x.text)); v("P2561").forEach(x => x.text && names.add(x.text));
      ents.set(id, { id, names: [...names], ll: co ? [co.latitude, co.longitude] : null, desc: ((e.descriptions || {}).en || {}).value || "", occ: v("P466").map(x => x.id), t: v("P31").map(x => x.id), rivd: v("P576").length > 0 || v("P3999").length > 0, cap: v("P1083").map(x => +x.amount)[0] || null });
    }
    await sleep(120);
  }
}
(async () => {
  const W = new Map();
  for (const r of R) { if (!r[8] || !GEO[r[4]]) continue; const k = key(r[8], r[4]); if (!W.has(k)) W.set(k, { k, s: r[8], city: r[4], c: r[3], ll: GEO[r[4]], clubs: [], cap: r[9] || null }); W.get(k).clubs.push(r[1]); }
  let F = {}; try { if (!process.env.ALLA) F = JSON.parse(fs.readFileSync(OUT, "utf8")); } catch (e) {}
  const L = [...W.values()].filter(w => !F[w.k] || !F[w.k].ll); console.log("arenor", W.size, "att leta", L.length);
  const clean = s => s.replace(/[":!()*~?\\\/[\]{}^+<>|&]/g, " ").replace(/(^|\s)-+/g, " ").replace(/\s+/g, " ").trim();
  // 1) fritext på namnet inom 40 km från staden
  const hits = new Map(); let n = 0;
  const near = (w, q, r) => J({ action: "query", list: "search", srnamespace: "0", srlimit: "12", srsearch: `${q} nearcoord:${r}km,${w.ll[0]},${w.ll[1]}` });
  const pool = async (list, fn, par) => { let i = 0; await Promise.all(Array.from({ length: par }, async () => { while (i < list.length) { const w = list[i++]; await fn(w); if (++n % 250 === 0) console.log("  ", n); await sleep(60); } })); };
  await pool(L, async w => { const j = await near(w, clean(w.s), 40); hits.set(w.k, ((j && j.query && j.query.search) || []).map(x => x.title)); }, 3);
  await load([...hits.values()].flat());
  const best = (w, ids, clubNames) => {
    let b = null;
    for (const id of ids) {
      const e = ents.get(id); if (!e || !e.ll) continue; const d = km(w.ll, e.ll); if (d > 45) continue;
      let nm = "", sc = 0; for (const x of e.names) { const v = sim(w.s, x, w.city); if (v > sc) { sc = v; nm = x; } }
      const venue = VENUE.test(e.desc) || e.names.some(x => VENUE.test(x)); const occ = clubNames && e.occ.some(o => { const q = ents.get(o); return q && q.names.some(x => w.clubs.some(c => norm(c) === norm(x) || sim(c.replace(/ \(dam\)$/, ""), x, "") >= .95)); });
      const generic = !core(w.s).filter(x => !words(w.city).includes(x)).length;
      let tot = sc + (venue ? .15 : -.5) + (occ ? .5 : 0) - d / 150 - (e.rivd ? .25 : 0) - (generic && d > 8 ? .5 : 0);
      if (w.cap && e.cap) tot += Math.abs(w.cap - e.cap) / Math.max(w.cap, e.cap) < .15 ? .15 : 0;
      if (!b || tot > b.tot) b = { id, tot: +tot.toFixed(3), sim: +sc.toFixed(2), namn: nm || e.names[0], km: +d.toFixed(1), ll: e.ll.map(x => +x.toFixed(5)), occ: !!occ, desc: e.desc.slice(0, 70), rivd: e.rivd || undefined };
    }
    return b;
  };
  const kvar = [];
  for (const w of L) { const b = best(w, hits.get(w.k) || []); if (b && b.sim >= .75 && b.tot >= .75) F[w.k] = { s: w.s, c: w.c, clubs: w.clubs.slice(0, 3), ...b, steg: 1 }; else kvar.push(w); }
  console.log("steg 1:", L.length - kvar.length, "träffar,", kvar.length, "kvar");
  // 2) alla arenor i trakten: jämför alias och vilka klubbar som spelar där (fångar sponsornamn)
  const TYPES = ["Q483110", "Q1154710", "Q1076486", "Q2310214", "Q589481", "Q15238777", "Q1049757", "Q641226"]; n = 0;
  await pool(kvar, async w => { const j = await near(w, TYPES.map(t => "haswbstatement:P31=" + t).join("|").replace(/\|haswbstatement:/g, "|"), 20); hits.set(w.k, ((j && j.query && j.query.search) || []).map(x => x.title)); }, 3);
  await load(kvar.flatMap(w => hits.get(w.k) || [])); await load(kvar.flatMap(w => (hits.get(w.k) || []).flatMap(i => (ents.get(i) || { occ: [] }).occ)));
  let s2 = 0; for (const w of kvar) { const b = best(w, hits.get(w.k) || [], true); if (b && (b.occ || (b.sim >= .75 && b.tot >= .7))) { F[w.k] = { s: w.s, c: w.c, clubs: w.clubs.slice(0, 3), ...b, steg: 2 }; s2++; } else F[w.k] = { s: w.s, c: w.c, clubs: w.clubs.slice(0, 3), ll: null, nara: b ? `${b.namn} (${b.sim}, ${b.km} km, ${b.desc})` : undefined }; }
  console.log("steg 2:", s2, "träffar till");
  fs.writeFileSync(OUT, "{\n" + Object.entries(F).sort((a, b) => a[0].localeCompare(b[0])).map(([k, v]) => JSON.stringify(k) + ":" + JSON.stringify(v)).join(",\n") + "\n}\n");
  const ok = Object.values(F).filter(x => x.ll).length; console.log("klart:", ok, "av", W.size, "har koordinater");
})();
