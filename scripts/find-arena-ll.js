// Arenornas och städernas lägen från Wikidata (CC0). Så här uppdateras de, t.ex. när nya klubbar lagts till:
//   1. Lägg ändringarna på en sidogren och kör workflowen "Leta arenornas positioner" där. Den hämtar rådata
//      (find-arena-ll.js hamta och stader) och lägger den på grenen: tools/arena_raw.json.gz och tools/stader_raw.json.gz.
//   2. node scripts/find-arena-ll.js matcha <arena_raw.json.gz>   jämför med klubbarnas arenor → tools/arena_found.json
//   3. Granska allt som inte är steg A och skriv besluten i scripts/arena-ll.js, kör sedan node scripts/arena-ll.js → src/arena_ll.json
// Fel stadsläge? Rätta i src/geo_fix.js. En stad får inte delas av två länder ("Boston (England)"), det kontrollerar tests/smoke.js.
const fs = require("fs"), path = require("path"), zlib = require("zlib");
const ROOT = path.join(__dirname, "..");
const R = require("../src/clubs.js"), GEO = require("../src/geo.js");
const OUT = path.join(ROOT, "tools", "arena_found.json");
const UA = "GroundlyBot/1.0 (https://groundly.football; https://github.com/viljopd-groundly/groundly)";
const sleep = ms => new Promise(r => setTimeout(r, ms));
const km = (a, b) => { const r = x => x * Math.PI / 180, dA = r(b[0] - a[0]), dO = r(b[1] - a[1]), h = Math.sin(dA / 2) ** 2 + Math.cos(r(a[0])) * Math.cos(r(b[0])) * Math.sin(dO / 2) ** 2; return 12742 * Math.asin(Math.sqrt(h)); };
const norm = s => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/ø/g, "o").replace(/æ/g, "ae").replace(/ß/g, "ss").replace(/ł/g, "l").replace(/đ/g, "d").replace(/ı/g, "i").replace(/[^a-z0-9]+/g, " ").trim();
const key = (s, city) => norm(s).replace(/ /g, "-").slice(0, 80) + "|" + city;
const RADIE = 45;

// ---------- hämta ----------
const PRE = `PREFIX wd: <http://www.wikidata.org/entity/> PREFIX wdt: <http://www.wikidata.org/prop/direct/> PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#> PREFIX skos: <http://www.w3.org/2004/02/skos/core#> PREFIX schema: <http://schema.org/> PREFIX wikibase: <http://wikiba.se/ontology#> `;
const SRV = ["https://qlever.dev/api/wikidata", "https://qlever.cs.uni-freiburg.de/api/wikidata", "https://query.wikidata.org/sparql"];
async function Q(namn, q) {
  for (let i = 0; i < 6; i++) {
    const u = SRV[i % SRV.length];
    try {
      const r = await fetch(u, { method: "POST", headers: { "User-Agent": UA, "Content-Type": "application/x-www-form-urlencoded", Accept: "text/tab-separated-values" }, body: new URLSearchParams({ query: PRE + q }), signal: AbortSignal.timeout(240000) });
      const t = await r.text();
      if (!r.ok) { console.log("  ", namn, u, r.status, t.slice(0, 300).replace(/\s+/g, " ")); await sleep(4000); continue; }
      const L = t.split("\n").slice(1).filter(Boolean).map(l => l.split("\t").map(x => x.replace(/^<http:\/\/www\.wikidata\.org\/entity\/(Q\d+)>$/, "$1").replace(/^"((?:[^"\\]|\\.)*)"(?:@[\w-]+|\^\^.*)?$/, (_, s) => s.replace(/\\(.)/g, "$1"))));
      console.log("  ", namn, L.length, "rader från", new URL(u).host); if (L.length) return L;
    } catch (e) { console.log("  ", namn, u, String(e).slice(0, 200)); await sleep(4000); }
  }
  return [];
}
async function hamta(fil) {
  // idrottsplatser, plus allt som någon klubb har som hemmaplan (vad det än räknas som)
  const V = `{ ?v wdt:P31/wdt:P279* wd:Q1076486 } UNION { ?k0 wdt:P115 ?v } UNION { ?v wdt:P466 ?k1 . ?k1 wdt:P31/wdt:P279* wd:Q847017 }`;
  const pos = await Q("lägen", `SELECT DISTINCT ?v ?c WHERE { ${V} ?v wdt:P625 ?c }`);
  // bara det som ligger i närheten av någon av våra städer
  const rut = new Map(), G = (a, b) => Math.floor(a) + "," + Math.floor(b);
  for (const r of R) { const g = r[8] && GEO[r[4]]; if (!g) continue; const f = Math.max(.2, Math.cos(g[0] * Math.PI / 180)), dl = RADIE / 111, do_ = dl / f; for (let a = Math.floor(g[0] - dl); a <= Math.floor(g[0] + dl); a++) for (let b = Math.floor(g[1] - do_); b <= Math.floor(g[1] + do_); b++) { const k = a + "," + b; if (!rut.has(k)) rut.set(k, new Map()); rut.get(k).set(r[4], g); } }
  const E = {};
  for (const [v, c] of pos) { const m = /Point\(\s*(-?[\d.eE-]+)\s+(-?[\d.eE-]+)\s*\)/i.exec(c || ""); if (!m) continue; const ll = [+m[2], +m[1]], h = rut.get(G(ll[0], ll[1])); if (!h || ![...h.values()].some(g => km(g, ll) <= RADIE)) continue; if (!E[v]) E[v] = { ll: ll.map(x => +x.toFixed(5)), n: [], k: [] }; }
  console.log("nära våra städer:", Object.keys(E).length);
  const add = (rows, fn) => { for (const r of rows) if (E[r[0]]) fn(E[r[0]], r); };
  add(await Q("namn", `SELECT DISTINCT ?v ?n WHERE { ${V} ?v rdfs:label ?n }`), (e, r) => { if (!e.n.includes(r[1])) e.n.push(r[1]); });
  add(await Q("andra namn", `SELECT DISTINCT ?v ?n WHERE { ${V} ?v skos:altLabel ?n }`), (e, r) => { if (!e.n.includes(r[1])) e.n.push(r[1]); });
  add(await Q("officiella namn", `SELECT DISTINCT ?v ?n WHERE { ${V} ?v wdt:P1448 ?n }`), (e, r) => { if (!e.n.includes(r[1])) e.n.push(r[1]); });
  add(await Q("beskrivning", `SELECT DISTINCT ?v ?d WHERE { ${V} ?v schema:description ?d FILTER(LANG(?d) = "en") }`), (e, r) => { e.d = r[1].slice(0, 90); });
  add(await Q("sort", `SELECT DISTINCT ?v ?t WHERE { ?v wdt:P31/wdt:P279* wd:Q1076486 . ?v wdt:P31 ?t }`), (e, r) => { (e.t = e.t || []).push(r[1]); });
  add(await Q("fotbollsarenor", `SELECT DISTINCT ?v ?s WHERE { VALUES ?t { wd:Q483110 wd:Q1154710 wd:Q589481 wd:Q1049757 wd:Q641226 } ?v wdt:P31/wdt:P279* ?t . ?v wdt:P625 ?s }`), e => { e.a = 1; });
  add(await Q("platser", `SELECT DISTINCT ?v ?x WHERE { ${V} ?v wdt:P1083 ?x }`), (e, r) => { e.cap = Math.max(e.cap || 0, Math.round(+r[1]) || 0); });
  add(await Q("rivna", `SELECT DISTINCT ?v ?x WHERE { ${V} { ?v wdt:P576 ?x } UNION { ?v wdt:P3999 ?x } }`), (e, r) => { e.rivd = String(r[1]).slice(0, 10); });
  const club = kind => (e, r) => { let k = e.k.find(x => x[0] === r[1]); if (!k) e.k.push(k = [r[1], kind, []]); else if (!k[1].includes(kind)) k[1] += kind; if (!k[2].includes(r[2])) k[2].push(r[2]); };
  add(await Q("klubbar med hemmaplan", `SELECT DISTINCT ?v ?k ?n WHERE { ?k wdt:P115 ?v . ?v wdt:P625 ?c . { ?k rdfs:label ?n } UNION { ?k skos:altLabel ?n } }`), club("h"));
  add(await Q("klubbar på arenan", `SELECT DISTINCT ?v ?k ?n WHERE { ?v wdt:P466 ?k . ?v wdt:P625 ?c . { ?k rdfs:label ?n } UNION { ?k skos:altLabel ?n } }`), club("p"));
  fs.writeFileSync(fil, zlib.gzipSync(JSON.stringify(E), { level: 9 })); console.log("sparat", Object.keys(E).length, "platser,", (fs.statSync(fil).size / 1e6).toFixed(1), "MB");
  if (Object.keys(E).length < 5000) { console.log("för få platser, något gick fel"); process.exit(1); }
}

// städernas lägen: alla orter i Wikidata som heter som någon av våra städer (för att granska src/geo.js)
async function stader(fil) {
  const N = new Set(); for (const c of [...R.map(r => r[4]), ...Object.keys(GEO)]) if (c) N.add(String(c).replace(/ \([^)]*\)$/, ""));
  const L = [...N], out = {}, esc = x => x.replace(/["\\]/g, ""), langs = "sv en mul de es it fr pt nl nb da fi pl tr cs is ro hr sq".split(" ");
  // o = ort (tätort, stad, by), annars bara ett område (kommun, provins) vars mitt kan ligga långt från staden
  const ta = (rows, o) => { for (const [n, v, c, p, iso, sl] of rows) { const m = /Point\(\s*(-?[\d.eE-]+)\s+(-?[\d.eE-]+)\s*\)/i.exec(c || ""); if (!m) continue; const q = (out[n] = out[n] || {}), x = q[v] || (q[v] = { ll: [+(+m[2]).toFixed(4), +(+m[1]).toFixed(4)], p: 0, iso: iso || "", sl: +sl || 0 }); x.p = Math.max(x.p, Math.round(+p) || 0); if (o) x.o = 1; } };
  for (let i = 0; i < L.length; i += 300) { const del = L.slice(i, i + 300);
    for (const [vad, ls] of [["rdfs:label", langs], ["skos:altLabel", ["sv", "en"]]]) for (const t of ["Q486972", "Q56061"])
      ta(await Q("städer " + i + " " + vad + " " + t, `SELECT DISTINCT (STR(?n) AS ?s) ?v ?c ?p ?iso ?sl WHERE { VALUES ?n { ${del.flatMap(x => ls.map(l => `"${esc(x)}"@${l}`)).join(" ")} } ?v ${vad} ?n . ?v wdt:P31/wdt:P279* wd:${t} . ?v wdt:P625 ?c . OPTIONAL { ?v wdt:P1082 ?p } OPTIONAL { ?v wdt:P17 ?l . ?l wdt:P297 ?iso } OPTIONAL { ?v wikibase:sitelinks ?sl } }`), t === "Q486972"); }
  fs.writeFileSync(fil, zlib.gzipSync(JSON.stringify(out), { level: 9 })); console.log("städer med träff", Object.keys(out).length, "av", L.length);
}

module.exports = { norm, key, km, RADIE, ROOT, OUT, R, GEO };
if (require.main === module) (async () => { const [steg, fil] = process.argv.slice(2); if (steg === "hamta") await hamta(fil); else if (steg === "stader") await stader(fil); else if (steg === "matcha") require("./match-arena-ll.js")(fil); else console.log("hamta <fil> | matcha <fil>"); })();
