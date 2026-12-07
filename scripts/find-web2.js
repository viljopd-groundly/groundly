// Letar officiella webbplatser (Wikidata P856) för klubbar som saknar en, land för land.
// Matchar på normaliserat klubbnamn inom samma land och kräver en entydig träff. Kontrollerar sedan att sidan svarar.
// Körs i GitHub Actions (öppet nät): node scripts/find-web2.js  -> tools/web_found2.json (granskas innan den används)
const fs = require("fs"), path = require("path");
const ROOT = path.join(__dirname, "..");
const R = f => require(path.join(ROOT, "src", f));
const UA = { "User-Agent": "GroundlyBot/1.0 (https://github.com/viljopd-groundly/groundly)", "Accept": "application/sparql-results+json" };
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function sparql(q) {
  for (let i = 0; i < 4; i++) {
    try { const r = await fetch("https://query.wikidata.org/sparql", { method: "POST", headers: { ...UA, "Content-Type": "application/x-www-form-urlencoded" }, body: "query=" + encodeURIComponent(q) }); if (r.ok) { const t = await r.text(); try { return JSON.parse(t); } catch (e) { console.log("trasigt svar, försöker igen"); } } else console.log("sparql", r.status); } catch (e) { console.log("sparql fel", e.message); }
    await sleep(4000 * (i + 1));
  }
  return null;
}
const DROP = new Set("fc cf sc ac afc cd ca club clube clubul de del do da des du la le el futbol football fussball futebol soccer calcio sk fk if bk ff ik sv vfb vfl tsv fsv ssv cfc us ss sd ud rc rcd jk sa sac ec se fbc kv kvc rsc nk hnk gnk ofk fkk mfk sfc pfc fca as asd ssd usd ks gks mks tj sv1 1 i".split(" "));
const norm = s => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/ø/g, "o").replace(/æ/g, "ae").replace(/ß/g, "ss").replace(/&/g, " and ").replace(/\(dam\)|\bwomen\b|\bfemenino\b|\bfeminino\b|\bfemminile\b|\bfrauen\b|\bladies\b/g, " ").replace(/[^a-z0-9 ]+/g, " ").split(/\s+/).filter(t => t && !DROP.has(t)).join(" ");
const host = u => String(u || "").replace(/^https?:\/\//, "").replace(/\/+$/, "");
const SOCIAL = /facebook\.|instagram\.|twitter\.|x\.com|youtube\.|tiktok\.|wikipedia\.|vk\.com|linkedin\./i;
// länder där Wikidata använder ett annat land än vi
const QOVR = { "England": "Q145", "Skottland": "Q145", "Wales": "Q145", "Nordirland": "Q145", "Tahiti": "Q30971", "Palestina": "Q219060", "Kongo-Brazzaville": "Q971", "DR Kongo": "Q974", "Taiwan": "Q865", "Hongkong": "Q8646", "Macao": "Q14773", "Kina": "Q148", "USA": "Q30", "Kosovo": "Q1246", "Guam": "Q16635", "Puerto Rico": "Q1183" };
const TYPES = "wd:Q476028 wd:Q103229495 wd:Q15944511 wd:Q2140665 wd:Q17156793 wd:Q113487669 wd:Q20639856 wd:Q1478437 wd:Q847017";

(async () => {
  const web = Object.assign({}, R("web.js"));
  const par = R("clubs_women.js").parents || {};
  const clubs = R("clubs.js").filter(r => !web[r[0]] && !(par[r[0]] && web[par[r[0]]]) && !/landslag/i.test(r[6] || ""));
  const byCountry = {};
  for (const r of clubs) (byCountry[r[3]] = byCountry[r[3]] || []).push(r);
  console.log("saknar webbplats:", clubs.length, "länder:", Object.keys(byCountry).length);
  const found = {}, amb = {};
  for (const [country, list] of Object.entries(byCountry)) {
    const cfilter = QOVR[country] ? `?t wdt:P17 wd:${QOVR[country]} .` : `?t wdt:P17 ?c . ?c rdfs:label "${country.replace(/"/g, "")}"@sv .`;
    const q = `SELECT ?t ?site ?l WHERE { VALUES ?ty { ${TYPES} } ?t wdt:P31 ?ty . ${cfilter} ?t wdt:P856 ?site .
      { ?t rdfs:label ?l } UNION { ?t skos:altLabel ?l } FILTER(LANG(?l) IN ("en","sv","mul","de","es","fr","pt","it","nl")) }`;
    const res = await sparql(q);
    const rows = (res && res.results.bindings) || [];
    const idx = {}; // normaliserat namn -> {qid: site}
    for (const b of rows) {
      const n = norm(b.l.value); if (!n) continue;
      const qid = b.t.value.split("/").pop();
      (idx[n] = idx[n] || {})[qid] = idx[n][qid] || host(b.site.value);
    }
    let hits = 0;
    for (const r of list) {
      const n = norm(r[1]); if (!n) continue;
      const m = idx[n]; if (!m) continue;
      const sites = [...new Set(Object.values(m).filter(s => !SOCIAL.test(s)))];
      if (sites.length === 1) { found[r[0]] = { site: sites[0], qid: Object.keys(m).join(","), name: r[1], country, league: r[6] }; hits++; }
      else if (sites.length > 1) amb[r[0]] = { name: r[1], country, sites };
    }
    console.log(country, list.length, "rader", rows.length, "träffar", hits);
    await sleep(1200);
  }
  // kontrollera att sidorna svarar
  const ids = Object.keys(found); let dead = 0;
  for (let i = 0; i < ids.length; i += 12) {
    await Promise.all(ids.slice(i, i + 12).map(async id => {
      const u = "https://" + found[id].site.replace(/^https?:\/\//, "");
      let ok = false;
      for (const url of [u, u.replace(/^https:/, "http:")]) {
        try { const ac = new AbortController(); const t = setTimeout(() => ac.abort(), 12000);
          const r = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0 (compatible; GroundlyBot/1.0)" }, redirect: "follow", signal: ac.signal }); clearTimeout(t);
          found[id].status = r.status; found[id].final = host(r.url);
          if (r.status < 400 || r.status === 403 || r.status === 429) { ok = true; break; } } catch (e) { found[id].err = String(e.message || e).slice(0, 60); }
      }
      found[id].ok = ok; if (!ok) dead++;
    }));
  }
  fs.writeFileSync(path.join(ROOT, "tools", "web_found2.json"), JSON.stringify({ found, amb }, null, 1));
  console.log("hittade:", ids.length, "svarar inte:", dead, "tvetydiga:", Object.keys(amb).length);
})();
