// Meriter mot Wikidata: för varje klubb med meriter hämtas de säsonger där klubben står som vinnare (P1346),
// grupperade per tävling (P3450). Resultatet sparas i tools/trophies_wd.json och skrivs som en läsbar jämförelse
// i GitHub-sammanfattningen. Ingenting i klubbdatan ändras här – avvikelser granskas för hand mot källor.
// (API-Footballs titellista finns bara för spelare och tränare, inte för lag.)
//
//   MODE=meriter  klubbar som har meriter inlagda (standard)
//   MODE=utan     klubbar i högsta serien som saknar meriter; COUNTRIES = kommaseparerade länder som i klubbdatan
//   LIMIT         max antal klubbar (standard 400)
const fs = require("fs"), path = require("path");
const ROOT = path.join(__dirname, "..");
const MODE = process.env.MODE || "meriter", LIMIT = +process.env.LIMIT || 400;
const COUNTRIES = (process.env.COUNTRIES || "").split(",").map(s => s.trim()).filter(Boolean);
const UA = "groundly-bot/1.0 (https://github.com/viljopd-groundly/groundly)";
const wait = ms => new Promise(r => setTimeout(r, ms));

async function getJson(url, tries = 4) {
  for (let i = 0; i < tries; i++) {
    try { const r = await fetch(url, { headers: { "User-Agent": UA, Accept: "application/json, application/sparql-results+json" } }); if (r.status === 429 || r.status >= 500) { await wait(5000 * (i + 1)); continue; } return await r.json(); }
    catch (e) { await wait(3000 * (i + 1)); }
  }
  throw new Error("svarade inte: " + url.slice(0, 80));
}
const sparql = q => getJson("https://query.wikidata.org/sparql?format=json&query=" + encodeURIComponent(q)).then(j => j.results.bindings);

// klubbdatan och landkoderna (samma som appen använder)
const clubs = [];
for (const f of fs.readdirSync(path.join(ROOT, "src")).filter(f => /^clubs.*\.js$/.test(f)).sort())
  for (const line of fs.readFileSync(path.join(ROOT, "src", f), "utf8").split("\n")) {
    const s = line.trim().replace(/,$/, ""); if (!s.startsWith('["')) continue;
    try { const a = JSON.parse(s); clubs.push({ id: a[0], name: a[1], country: a[3], league: a[6], tier: a[7], f: a[5], h: Array.isArray(a[11]) ? a[11] : [] }); } catch (e) {}
  }
const tpl = fs.readFileSync(path.join(ROOT, "src", "template.html"), "utf8");
const CISO = JSON.parse(tpl.match(/const CISO=(\{.*?\});/)[1]);
const iso = c => ({ England: "GB", Skottland: "GB", Wales: "GB", Nordirland: "GB", Frankrike: "FR" })[c] || CISO[c] || "";

let pick = MODE === "utan"
  ? clubs.filter(c => c.tier === 1 && !c.h.length && !/landslag/i.test(c.league || "") && (!COUNTRIES.length || COUNTRIES.includes(c.country)))
  : clubs.filter(c => c.h.length);
pick = pick.filter(c => !/\(dam\)|landslag/i.test(c.name + " " + (c.league || ""))).slice(0, LIMIT);

(async () => {
  const out = { updated: new Date().toISOString(), mode: MODE, clubs: {} };
  // 1) Wikidata-id: sök fotbollsklubbar med namnet och välj den i rätt land (helst med samma grundår)
  for (const c of pick) {
    try {
      const s = await getJson(`https://www.wikidata.org/w/api.php?action=query&list=search&format=json&srlimit=8&srnamespace=0&srsearch=${encodeURIComponent(c.name + " haswbstatement:P31=Q476028")}`);
      const ids = (s.query && s.query.search || []).map(x => x.title).filter(t => /^Q\d+$/.test(t));
      if (!ids.length) { out.clubs[c.id] = { name: c.name, country: c.country, ours: c.h, err: "hittade ingen klubb i Wikidata" }; continue; }
      const rows = await sparql(`SELECT ?q ?iso (YEAR(?inc) AS ?y) WHERE { VALUES ?q { ${ids.map(i => "wd:" + i).join(" ")} } OPTIONAL { ?q wdt:P17/wdt:P297 ?iso } OPTIONAL { ?q wdt:P571 ?inc } }`);
      const ok = ids.filter(q => rows.some(r => r.q.value.endsWith("/" + q) && (!iso(c.country) || (r.iso && r.iso.value === iso(c.country)))));
      const best = ok.find(q => rows.some(r => r.q.value.endsWith("/" + q) && r.y && +r.y.value === +c.f)) || ok[0];
      out.clubs[c.id] = best ? { name: c.name, country: c.country, ours: c.h, qid: best } : { name: c.name, country: c.country, ours: c.h, err: "ingen träff i rätt land" };
    } catch (e) { out.clubs[c.id] = { name: c.name, country: c.country, ours: c.h, err: e.message }; }
    await wait(250);
  }
  // 2) vinster per tävling, 30 klubbar per fråga
  const withQ = Object.entries(out.clubs).filter(([, c]) => c.qid);
  for (let i = 0; i < withQ.length; i += 30) {
    const part = withQ.slice(i, i + 30);
    try {
      const rows = await sparql(`SELECT ?club ?comp ?compLabel (COUNT(DISTINCT ?season) AS ?n) (MAX(?y) AS ?last) (GROUP_CONCAT(DISTINCT STR(?y); separator=",") AS ?years) WHERE {
        VALUES ?club { ${part.map(([, c]) => "wd:" + c.qid).join(" ")} }
        ?season wdt:P1346 ?club ; wdt:P3450 ?comp .
        OPTIONAL { ?season wdt:P582 ?e } OPTIONAL { ?season wdt:P585 ?p } OPTIONAL { ?season wdt:P580 ?s }
        BIND(YEAR(COALESCE(?e, ?p, ?s)) AS ?y)
        SERVICE wikibase:label { bd:serviceParam wikibase:language "en". }
      } GROUP BY ?club ?comp ?compLabel`);
      for (const [, c] of part) c.wd = rows.filter(r => r.club.value.endsWith("/" + c.qid)).map(r => ({ comp: r.compLabel.value, n: +r.n.value, last: r.last ? +r.last.value : null, years: (r.years && r.years.value || "").split(",").filter(Boolean).map(Number).sort((a, b) => a - b) })).sort((a, b) => b.n - a.n);
    } catch (e) { for (const [, c] of part) c.err = e.message; }
    await wait(1000);
  }
  const outFile = path.join(ROOT, "tools", MODE === "utan" ? "trophies_wd_utan.json" : "trophies_wd.json");
  fs.writeFileSync(outFile, JSON.stringify(out));
  const lines = [`## Meriter mot Wikidata (${MODE}) – ${Object.keys(out.clubs).length} klubbar`, ""];
  for (const [id, c] of Object.entries(out.clubs)) {
    if (c.err) { lines.push(`- **${c.name}** (${id}, ${c.country}): ${c.err} · vårt: ${c.ours.join(" · ")}`); continue; }
    const wd = (c.wd || []).slice(0, 8).map(a => `${a.comp} ×${a.n}${a.last ? " (senast " + a.last + ")" : ""}`).join("; ") || "inga vinster registrerade";
    lines.push(`- **${c.name}** (${id}, ${c.country}, ${c.qid}) · vårt: ${c.ours.join(" · ")} · Wikidata: ${wd}`);
  }
  const md = lines.join("\n");
  console.log(md);
  if (process.env.GITHUB_STEP_SUMMARY) try { fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, md + "\n"); } catch (e) {}
})();
