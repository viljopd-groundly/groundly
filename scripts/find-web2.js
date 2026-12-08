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
  const tok = s => norm(s).split(" ").filter(Boolean);
  const same = (a, b) => a.length === b.length && a.every(x => b.includes(x));
  // hämtar ett lands klubbar; delas upp per klubbtyp om Wikidata inte orkar svara på allt på en gång
  async function fetchCountry(cfilter) {
    const q = ty => `SELECT ?t ?site ?l ?city WHERE { VALUES ?ty { ${ty} } ?t wdt:P31 ?ty . ${cfilter} ?t wdt:P856 ?site .
      { ?t rdfs:label ?l } UNION { ?t skos:altLabel ?l } FILTER(LANG(?l) IN ("en","sv","mul","de","es","fr","pt","it","nl","no","da","pl","tr"))
      OPTIONAL { ?t wdt:P131|wdt:P159 ?loc . ?loc rdfs:label ?city . FILTER(LANG(?city) IN ("en","sv","mul")) } }`;
    let res = await sparql(q(TYPES)); if (res) return res.results.bindings;
    const rows = []; for (const ty of TYPES.split(" ")) { const r = await sparql(q(ty)); if (r) rows.push(...r.results.bindings); await sleep(800); }
    return rows;
  }
  for (const [country, list] of Object.entries(byCountry)) {
    const cfilter = QOVR[country] ? `?t wdt:P17 wd:${QOVR[country]} .` : `?t wdt:P17 ?c . ?c rdfs:label "${country.replace(/"/g, "")}"@sv .`;
    const rows = await fetchCountry(cfilter);
    const Q = {}; // qid -> {site, names:[tokens], cities:Set}
    for (const b of rows) {
      const qid = b.t.value.split("/").pop(); const e = Q[qid] = Q[qid] || { site: host(b.site.value), names: [], cities: new Set() };
      const t = tok(b.l.value); if (t.length && !e.names.some(n => same(n, t))) e.names.push(t);
      if (b.city) e.cities.add(norm(b.city.value));
    }
    let hits = 0;
    for (const r of list) {
      const mine = tok(r[1]); if (!mine.length) continue;
      const city = tok(r[4] || ""), noCity = mine.filter(x => !city.includes(x));
      // poäng: 3 exakt (oavsett ordning), 2 samma utan ortnamn, 1 ett extra ord i den ena
      const cands = [];
      for (const [qid, e] of Object.entries(Q)) {
        if (SOCIAL.test(e.site)) continue;
        let sc = 0;
        for (const n of e.names) {
          const nNo = n.filter(x => !city.includes(x));
          if (same(n, mine)) sc = Math.max(sc, 3);
          else if (noCity.length && same(nNo, noCity)) sc = Math.max(sc, 2);
          else if (mine.length >= 1 && Math.abs(n.length - mine.length) === 1) { const [sh, lo] = n.length < mine.length ? [n, mine] : [mine, n]; if (sh.length && sh.join(" ").length >= 5 && sh.every(x => lo.includes(x))) sc = Math.max(sc, 1); }
        }
        if (sc) cands.push({ qid, site: e.site, sc, cityOk: city.length > 0 && [...e.cities].some(c => city.every(x => c.includes(x))) });
      }
      if (!cands.length) continue;
      const top = Math.max(...cands.map(c => c.sc));
      let best = cands.filter(c => c.sc === top);
      if (new Set(best.map(c => c.site)).size > 1 && best.some(c => c.cityOk)) best = best.filter(c => c.cityOk);
      const sites = [...new Set(best.map(c => c.site))];
      if (sites.length === 1 && (top >= 2 || best[0].cityOk)) { found[r[0]] = { site: sites[0], qid: best.map(c => c.qid).join(","), score: top, cityOk: best[0].cityOk, name: r[1], country, league: r[6] }; hits++; }
      else if (sites.length > 1 || top === 1) amb[r[0]] = { name: r[1], country, sites, score: top };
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
  fs.writeFileSync(path.join(ROOT, "tools", (process.env.OUT || "web_found2.json")), JSON.stringify({ found, amb }, null, 1));
  console.log("hittade:", ids.length, "svarar inte:", dead, "tvetydiga:", Object.keys(amb).length);
})();
