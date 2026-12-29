// Letar webbplatser i Wikipedia: söker klubbens artikel på landets språk (och engelska), läser webbplatsen i faktarutan, i länkarna
// eller i Wikidata, och kontrollerar att sidan lever och handlar om klubben. Resultatet granskas innan det läggs i src/web_more.json.
// node scripts/find-web4.js <utfil> [land,…]   Körs i GitHub Actions (find-web.yml på en sidogren), eftersom det behöver öppet nät.
const fs = require("fs"), path = require("path"), UT = process.argv[2] || "web4.json", LAND = (process.argv[3] || "").split(",").filter(Boolean);
const C = require(path.join(__dirname, "..", "src", "clubs.js")), W = require(path.join(__dirname, "..", "src", "web.js"));
const UA = "GroundlyBot/1.0 (https://groundly.football; https://github.com/viljopd-groundly/groundly)";
const sov = ms => new Promise(r => setTimeout(r, ms));
const ES = ["es", "en"], FR = ["fr", "en"], PT = ["pt", "en"];
const SPR = { Sverige: ["sv", "en"], Tyskland: ["de", "en"], Österrike: ["de", "en"], Schweiz: ["de", "fr", "it"], Norge: ["no", "en"], Danmark: ["da", "en"], Finland: ["fi", "en"], Island: ["is", "en"], Italien: ["it", "en"], "San Marino": ["it", "en"], Spanien: ["es", "ca", "en"], Andorra: ["es", "ca", "en"], Portugal: PT, Brasilien: PT, Angola: PT, Frankrike: FR, Belgien: ["nl", "fr", "en"], Nederländerna: ["nl", "en"], Luxemburg: ["fr", "de"], Polen: ["pl", "en"], Tjeckien: ["cs", "en"], Slovakien: ["sk", "en"], Turkiet: ["tr", "en"], Rumänien: ["ro", "en"], Moldavien: ["ro", "en"], Ungern: ["hu", "en"], Slovenien: ["sl", "en"], "Bosnien och Hercegovina": ["en", "bs"], Albanien: ["en", "sq"], Kosovo: ["en", "sq"], Estland: ["et", "en"], Lettland: ["en", "lv"], Litauen: ["en", "lt"], Indonesien: ["id", "en"], Vietnam: ["vi", "en"], Färöarna: ["en", "da"], Malaysia: ["en", "ms"] };
for (const l of ["Argentina", "Chile", "Colombia", "Ecuador", "Peru", "Bolivia", "Paraguay", "Uruguay", "Venezuela", "Mexiko", "Costa Rica", "Honduras", "Guatemala", "El Salvador", "Nicaragua", "Panama"]) SPR[l] = ES;
for (const l of ["Algeriet", "Marocko", "Tunisien", "Senegal", "Elfenbenskusten", "Kamerun", "DR Kongo", "Kongo-Brazzaville", "Burkina Faso", "Burundi", "Mauretanien", "Rwanda"]) SPR[l] = FR;
const FORD = { en: "football club", sv: "fotboll", de: "Fußball", no: "fotball", da: "fodbold", fi: "jalkapallo", is: "knattspyrna", it: "calcio", es: "fútbol", ca: "futbol", pt: "futebol", fr: "football", nl: "voetbal", pl: "piłkarski", cs: "fotbal", sk: "futbal", tr: "futbol", ro: "fotbal", hu: "labdarúgó", sl: "nogomet", bs: "fudbal", sq: "futboll", et: "jalgpall", lv: "futbols", lt: "futbolo", id: "sepak bola", vi: "bóng đá", ms: "bola sepak" };
const GEN = new Set("fc fk ff if bk sk ik ifk bois ais gif aif goif il idrettslag fotboll fotball fodbold football club cf sc sv tsv vfl vfb tus tsg fsv ssv ssvg sg spvgg bsc afc cd ud ad ac as us ss sd asd acd ssd usd calcio de la el und och and the klub klubb verein sportverein spor kulubu e v 1 04 05 07 08 09 1899 futbol fussball fk fotballklubb fotbollsklubb".split(" "));
const N = s => String(s || "").toLowerCase().replace(/ß/g, "ss").replace(/ø/g, "o").replace(/æ/g, "ae").replace(/ł/g, "l").replace(/đ/g, "d").replace(/ı/g, "i").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/&/g, " and ").replace(/['’.]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
const NDE = s => N(String(s || "").replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/Ä/g, "Ae").replace(/Ö/g, "Oe").replace(/Ü/g, "Ue"));
const tok = s => N(s).split(" ").filter(x => x && !GEN.has(x));
const FOT = /fotball|fotboll|fodbold|fußball|fussball|football|soccer|calcio|fútbol|futbol|futebol|voetbal|jalkapallo|knattspyrna|piłk|fotbal|futbal|labdarúg|nogomet|fudbal|futboll|jalgpall|sepak ?bola|bola sepak|bóng đá|كرة|футбол/i;
const ARENA = /\|\s*(ground|stadion|stadium|arena|hemmaarena|hjemmebane|hemmaplan|stadio|estadio|estádio|estadi|stade|spielst[aä]tte|spielstaette|kotistadion|campo|bane|stadions?|stadionnavn|hjemmebane|venue|hazai|pályája|stadyum|stad|völlur|leikvangur|stade principal)[\w ]*=/i;
const EJ = /\b(women|ladies|damen|frauen|femminile|femenino|feminino|f[ée]minin|kvinner|kvinder|damlag|kvinnor|reserves?|academy|under-?\d+|u-?\d\d|ii|b team|juniors? team|season|saison|säsong|stagione|temporada|rivalry|derby)\b|\d{4}[–-]\d\d/i;
const pagar = {};
async function wiki(lang, params) {
  const url = `https://${lang}.wikipedia.org/w/api.php?format=json&formatversion=2&maxlag=8&` + new URLSearchParams(params);
  for (let i = 0; i < 5; i++) {
    while ((pagar[lang] || 0) >= 4) await sov(40);
    pagar[lang] = (pagar[lang] || 0) + 1;
    try {
      const ac = new AbortController(), t = setTimeout(() => ac.abort(), 25000);
      const s = await fetch(url, { signal: ac.signal, headers: { "User-Agent": UA, "Api-User-Agent": UA } }); clearTimeout(t);
      if (s.status === 429 || s.status >= 500) { await sov(1000 * (+s.headers.get("retry-after") || 3) + 500 * i); continue; }
      const j = await s.json(); if (j.error && j.error.code === "maxlag") { await sov(4000); continue; }
      return j;
    } catch (e) { await sov(1200 * (i + 1)); } finally { pagar[lang]--; }
  }
  return null;
}
const wt = p => { try { return p.revisions[0].slots.main.content || ""; } catch (e) { return ""; } };
const FALT = "website|web ?site|webbplats|hemsida|webbsida|homepage|home ?page|webpage|web page|web|sitio ?web|sitio|p[aá]gina ?web|pagina ?web|p[aá]gina|site ?web|siteweb|sito ?web|sitoweb|sito|site|s[ií]tio|url|nettsted|nettside|heimeside|hjemmeside|websted|verkkosivut?|kotisivut?|www|strona[ _]?(?:internetowa|www)?|internet|webstr[aá]nk[ay]|webov[ée] str[aá]nky|ofici[aá]ln[ií] web|honlap|weboldal|vefs[ií][ðd]a|heimas[ií][ðd]a|koduleht|m[aā]jaslapa|tinklalapis|svetain[eė]|web ?sitesi|resm[iî] ?(?:web )?site(?:si)?|situs ?web|laman ?web|trang ?web";
function lank(v) {
  if (!v) return null;
  let m = v.match(/https?:\/\/[^\s|\]}<>"']+/i); if (m) return m[0];
  m = v.match(/\{\{\s*(?:url|official url|oficjalna strona|webbplats)\s*\|\s*(?:1=)?([^|}\s]+)/i); if (m && /\./.test(m[1])) return "http://" + m[1];
  m = v.match(/\bwww\.[a-z0-9.-]+\.[a-z]{2,}[^\s|\]}<>"']*/i); if (m) return "http://" + m[0];
  m = v.match(/^\s*\[?([a-z0-9-]+\.)+[a-z]{2,}(\/[^\s|\]}<>"']*)?/i); if (m) return "http://" + m[0].replace(/[\[\s]/g, "");
  return null;
}
const rens = t => { let u = t.replace(/<!--[\s\S]*?-->/g, "").replace(/<ref[^>]*\/>/gi, "").replace(/<ref[\s\S]*?<\/ref>/gi, ""), f; do { f = u; u = u.replace(/\{\{\s*(?:cite|cita|citar|citation|webbref|tidningsref|literatur|internetquelle|kilde|kilde www|lien web|article|cytuj|web kayna|haber kayna|citace|citar web|cite web|cit)[^{}]*\}\}/gi, ""); } while (u !== f); return u; };
// texten i den första faktarutan (mallen som har en arena)
function ruta(t) { t = rens(t); const m = ARENA.exec(t); if (!m) return t; let i = m.index, d = 0; for (; i > 1; i--) { if (t[i] === "}" && t[i - 1] === "}") { d++; i--; } else if (t[i] === "{" && t[i - 1] === "{") { if (!d) break; d--; i--; } } let j = i + 1, n = 1; for (; j < t.length && n > 0; j++) { if (t[j] === "{" && t[j + 1] === "{") { n++; j++; } else if (t[j] === "}" && t[j + 1] === "}") { n--; j++; } } return t.slice(Math.max(0, i - 1), j); }
function urRuta(t) { t = ruta(t); const re = new RegExp("\\|\\s*(" + FALT + ")\\s*=([^\\n]{0,400})", "ig"); let m; while ((m = re.exec(t))) { const u = lank(m[2].replace(/<!--.*?-->/g, "").split(/\|\s*[a-zåäöæøéíó_ ]{3,24}\s*=/i)[0]); if (u && !SOC.test(u)) return u; } return null; }
const SOC = /facebook\.|instagram\.|twitter\.|\/\/x\.com|youtube\.|tiktok\.|wikipedia\.|wikimedia|web\.archive|archive\.(org|is|today)|vk\.com|linkedin\.|transfermarkt|soccerway|worldfootball|weltfussball|fussballdaten|fifa\.com|uefa\.com|svenskfotboll|fotball\.no|dbu\.dk|google\./i;
function urLankar(t) { t = rens(t);
  let m = t.match(/\{\{\s*(?:official(?: website)?|officiell webbplats|offizielle website|offisielt nettsted|offisielle lenker|sito ufficiale|site officiel|oficial|web oficial|oficjalna strona|resm[iî] site)\s*\|\s*(?:1=|url=)?\s*([^|}\s]+)/i); if (m && /\./.test(m[1]) && !SOC.test(m[1])) return /^http/.test(m[1]) ? m[1] : "http://" + m[1];
  const re = /\[(https?:\/\/[^\s\]]+)\s+([^\]]{3,120})\]/g; let b;
  while ((b = re.exec(t))) if (!SOC.test(b[1]) && /offici|offizi|ufficial|oficial|oficj|resm[iî]|webbplats|hemsida|homepage|website des|webseite|webpr[aä]senz|internetpr[aä]senz|internetauftritt|vereinsseite|nettsted|nettside|hjemmeside|kotisivu|verkkosivu|heimas/i.test(b[2]) && !/fan|suppor|ultra|förbund|liga\b|league\b/i.test(b[2])) return b[1];
  return null;
}
async function artikel(r) {
  const namn = r[1], alias = String(Array.isArray(r[2]) ? r[2].join(" ") : r[2] || ""), min = tok(namn).length ? tok(namn) : N(namn).split(" "), extra = new Set([...tok(alias), ...tok(r[4])]);
  const dam = /\bdamlag\b|\(dam\)/.test(alias + namn), ort = N(r[4] || "").split(" ")[0], ar = r[5] ? String(r[5]) : null, arena = tok(r[8] || "").filter(x => x.length > 4 && !/^(stadion|stadium|stadio|estadio|sportplatz|sportanlage|arena|municipal|comunale|idrottsplats|park|ground|field|stade|stadi)$/.test(x) && !x.startsWith(ort || "§"));
  const L = SPR[r[3]] || ["en"], kand = [];
  for (const lang of L) {
    const fragor = [`${namn} ${FORD[lang] || "football"}`, namn].concat(ort && !N(namn).includes(ort) ? [`${namn} ${r[4].replace(/\s*\(.*/, "")}`] : []);
    for (const q of fragor) {
      const j = await wiki(lang, { action: "query", generator: "search", gsrnamespace: "0", gsrlimit: "8", gsrsearch: q, prop: "revisions|pageprops", ppprop: "wikibase_item", rvprop: "content", rvslots: "main", rvsection: "0" });
      for (const p of (j && j.query && j.query.pages) || []) {
        const t = wt(p), T = [...new Set([...tok(p.title), ...NDE(p.title).split(" ").filter(x => x && !GEN.has(x))])];
        if (EJ.test(p.title) && !dam && !EJ.test(namn)) continue;
        if (!min.every(x => T.some(y => y === x || (x.length > 5 && (y.startsWith(x) || x.startsWith(y) && y.length > 5))))) continue;
        if (!ARENA.test(t) || !FOT.test(t)) continue;
        const nt = " " + N(t) + " ", fram = tok(p.title).filter(x => !min.some(y => x.startsWith(y) || y.startsWith(x)) && !extra.has(x)).length;
        const bev = { ort: !!(ort && nt.includes(" " + ort)), ar: !!(ar && t.includes(ar)), arena: arena.some(x => nt.includes(x)) };
        const p0 = 3 - .7 * fram + (bev.ort ? 1 : 0) + (bev.ar ? 1 : 0) + (bev.arena ? 1.5 : 0) + (dam && /women|dam|kvinn|frauen|femmin|femen|femin/i.test(p.title + t.slice(0, 1500)) ? 1 : 0);
        kand.push({ lang, title: p.title, t, q: p.pageprops && p.pageprops.wikibase_item, p: p0, bev });
      }
      if (kand.some(k => k.p >= 4)) break;
    }
    if (kand.some(k => k.p >= 5)) break;
  }
  kand.sort((a, b) => b.p - a.p); return kand.filter(k => k.p >= 3.9);
}
const wd = {};
async function wdsite(q) { if (!q) return null; if (wd[q] !== undefined) return wd[q]; try { const s = await fetch(`https://www.wikidata.org/w/api.php?action=wbgetclaims&format=json&property=P856&entity=${q}`, { headers: { "User-Agent": UA } }); const j = await s.json(); const L = ((j.claims && j.claims.P856) || []).filter(x => x.rank !== "deprecated"); const b = L.find(x => x.rank === "preferred") || L[0]; return wd[q] = b && b.mainsnak.datavalue ? b.mainsnak.datavalue.value : null; } catch (e) { return null; } }
const PARK = /domain (is )?for sale|buy this domain|parked|sedo\b|hugedomains|dan\.com|domän(en)? (är )?(till salu|parkerad|reserverad)|under construction|coming soon|index of \/|zu verkaufen|zum verkauf|en venta|website is for sale|satılıktır|domain names? for|related searches|this domain/i;
const SPEL = /\b(slot|slots|gacor|judi|togel|casino|kasino|poker|sbobet|bahis|escort|viagra|porn|1xbet|betting|bookmaker|scommesse|apuestas|wettanbieter)\b/i;
async function prov(r, url) {
  const ac = new AbortController(), t = setTimeout(() => ac.abort(), 14000);
  try {
    const s = await fetch(url, { signal: ac.signal, redirect: "follow", headers: { "user-agent": "Mozilla/5.0 (compatible; GroundlyBot/1.0; +https://groundly.football)", "accept-language": "sv,de,en;q=0.8", accept: "text/html,*/*" } });
    const slut = s.url; if ([401, 403, 405, 406, 409, 418, 429, 451, 503, 520, 521, 525].includes(s.status)) return { st: "spärr" + s.status, slut };
    if (!s.ok) return { st: "död" + s.status, slut };
    const h = (await s.text()).slice(0, 500000), g = re => ((h.match(re) || [])[1] || "").replace(/&amp;/g, "&").replace(/&#?\w+;/g, " ").replace(/\s+/g, " ").trim();
    const ti = g(/<title[^>]*>([\s\S]*?)<\/title>/i), og = g(/property=["']og:site_name["'][^>]*content=["']([^"']*)/i) || g(/content=["']([^"']*)["'][^>]*property=["']og:site_name/i), de = g(/name=["']description["'][^>]*content=["']([^"']*)/i), text = h.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, " ").replace(/<[^>]+>/g, " ");
    const R = N([ti, og, de].join(" ")) + " " + NDE([ti, og, de].join(" ")), T = N(text.slice(0, 200000)), min = tok(r[1]).length ? tok(r[1]) : N(r[1]).split(" ");
    return { st: "ok", slut, ti: ti.slice(0, 90), og: og.slice(0, 40), rub: min.every(x => R.includes(x)), text: min.every(x => T.includes(x)), fot: FOT.test(h), ort: !!(r[4] && T.includes(N(r[4]).split(" ")[0])), park: PARK.test(ti + " " + de + " " + text.slice(0, 3000)), spel: SPEL.test(ti + " " + de), len: h.length };
  } catch (e) { return { st: "död", fel: String((e.cause && e.cause.code) || e.name || e.message).slice(0, 40) }; } finally { clearTimeout(t); }
}
const vard = u => { try { return new URL(/^http/i.test(u) ? u : "http://" + u).hostname.replace(/^www\./, ""); } catch (e) { return ""; } };
async function hitta(r) {
  const A = await artikel(r); if (!A.length) return null; let sedd = null;
  for (const a of A.slice(0, 3)) {
    const bas = { n: r[1], c: r[3], s: r[4], l: r[6], wiki: a.lang + ":" + a.title, p: Math.round(a.p * 10) / 10, bev: Object.keys(a.bev).filter(k => a.bev[k]).join(",") }, sett = new Set(); let bast = null;
    for (const [kalla, ta] of [["ruta", async () => urRuta(a.t)], ["wikidata", () => wdsite(a.q)], ["länkar", async () => { const j = await wiki(a.lang, { action: "query", titles: a.title, prop: "revisions", rvprop: "content", rvslots: "main" }); const p = j && j.query && j.query.pages && j.query.pages[0]; return p && urLankar(wt(p)); }]]) {
      const u = await ta(), h = u && vard(u); if (!h || sett.has(h) || SOC.test(u)) continue; sett.add(h);
      let v = await prov(r, u.replace(/^http:/, "https:")); if (/^död/.test(v.st)) { const v2 = await prov(r, u.replace(/^https:/, "http:")); if (!/^död/.test(v2.st)) v = { ...v2, http: 1 }; }
      // en undersida på klubbens egen sajt: startsidan duger bättre
      try { const U = new URL(u.replace(/^http:/, "https:")); if (U.pathname.length > 1 && !/pitchero|laget\.se|svenskalag|blogspot|wordpress|google|idrottonline/.test(U.hostname)) { const v3 = await prov(r, U.origin + "/"); if (v3.st === "ok" && v3.fot && (v3.rub || v3.text)) v = v3; } } catch (e) {}
      const x = { ...bas, u, kalla, ...v }, g = v.st === "ok" && !v.park && !v.spel && v.fot && (v.rub || v.text) ? 3 : v.st === "ok" && !v.park && !v.spel ? 2 : /^spärr/.test(v.st) ? 2 : /^död/.test(v.st) ? 0 : 1; x.g = g;
      if (!bast || g > bast.g) bast = x; if (g === 3) return x;
    }
    if (bast && bast.g) return bast; sedd = sedd || bast || bas;
  }
  return sedd;
}
(async () => {
  for (const u of ["https://www.laget.se/HusqvarnaFF", "https://www.laget.se/IFKKumla", "https://www.svenskalag.se/husqvarnaff", "https://www.svenskfotboll.se/", "https://duckduckgo.com/html/?q=ifk+skovde", "https://www.bing.com/search?q=IFK+Sk%C3%B6vde+fotboll+officiell+hemsida"]) { const v = await prov(["x", "Husqvarna FF", "", "", "Huskvarna"], u); console.log("prov", u, JSON.stringify(v).slice(0, 220)); }
  // det som redan är hittat i en tidigare körning hoppas över
  const FORE = (() => { try { return JSON.parse(fs.readFileSync(path.join(__dirname, "..", "tools", "web4_raw.json"), "utf8")); } catch (e) { return {}; } })();
  const BARA = (() => { try { return new Set(JSON.parse(fs.readFileSync(path.join(__dirname, "..", "tools", "web4_only.json"), "utf8"))); } catch (e) { return null; } })();
  const L = C.filter(r => (!BARA || BARA.has(r[0])) && !FORE[r[0]] && !/landslag/i.test(r[6] || "") && !W[r[0]] && !/\bII\b/.test(r[1]) && (!LAND.length || LAND.includes(r[3]))); console.log("klubbar:", L.length);
  const ut = { ...FORE }; let i = 0, klar = 0, artik = 0;
  const SLUT = Date.now() + 35 * 60e3; // sparar det som hunnits efter 35 minuter
  const jobb = async () => { while (i < L.length && Date.now() < SLUT) { const r = L[i++]; try { const x = await hitta(r); if (x) { ut[r[0]] = x; artik++; } } catch (e) { console.log("fel", r[1], e.message); } if (++klar % 100 === 0) { console.log(klar, "artiklar", artik, "adresser", Object.values(ut).filter(x => x.u).length); fs.writeFileSync(UT, JSON.stringify(ut)); } } };
  await Promise.all(Array.from({ length: 12 }, jobb)); fs.writeFileSync(UT, JSON.stringify(ut, null, 1));
  // TheSportsDB för de närmaste länderna, där Wikipedia inte räckte
  // (gratisnyckeln säger ofta stopp: körs bara med SPORTSDB=1)
  if (!process.env.SPORTSDB) { const V = Object.values(ut).filter(x => x.u); console.log("artiklar", artik, "adresser", V.length, "lever", V.filter(x => x.st === "ok").length); process.exit(0); }
  const NARA = new Set(["Sverige", "Norge", "Danmark", "Finland", "Island", "England", "Skottland", "Tyskland", "Österrike", "Italien", "Spanien"]), kvar = C.filter(r => !/landslag/i.test(r[6] || "") && !W[r[0]] && !/\bII\b/.test(r[1]) && NARA.has(r[3]) && (!ut[r[0]] || !ut[r[0]].u || /^död/.test(ut[r[0]].st) || ut[r[0]].park)).slice(0, 170); console.log("sportsdb:", kvar.length);
  for (const r of kvar) {
    try { let s; for (let k = 0; k < 3; k++) { s = await fetch("https://www.thesportsdb.com/api/v1/json/123/searchteams.php?t=" + encodeURIComponent(r[1].replace(/\s*\(dam\)/, "")), { headers: { "User-Agent": UA } }); if (s.status !== 429) break; await sov(21000); } const j = s.ok ? await s.json() : null; if (!s.ok) console.log("sportsdb", s.status);
      const LND = { Sverige: "Sweden", Norge: "Norway", Danmark: "Denmark", Finland: "Finland", Island: "Iceland", England: "England", Skottland: "Scotland", Tyskland: "Germany", Österrike: "Austria", Italien: "Italy", Spanien: "Spain" };
      const t = ((j && j.teams) || []).find(t => t.strSport === "Soccer" && t.strCountry === LND[r[3]] && t.strWebsite); if (t && !SOC.test(t.strWebsite) && !(ut[r[0]] && ut[r[0]].u && t.strWebsite.includes(new URL(ut[r[0]].u).hostname.replace(/^www\./, "")))) { const u = (/^http/.test(t.strWebsite) ? "" : "https://") + t.strWebsite.trim(), v = await prov(r, u); ut[r[0]] = { n: r[1], c: r[3], s: r[4], l: r[6], wiki: "sportsdb:" + t.strTeam, p: 0, u, kalla: "sportsdb", ...v }; }
    } catch (e) {} await sov(2150);
  }
  fs.writeFileSync(UT, JSON.stringify(ut, null, 1)); const V = Object.values(ut).filter(x => x.u); console.log("artiklar", artik, "adresser", V.length, "lever", V.filter(x => x.st === "ok").length, "spärr", V.filter(x => /^spärr/.test(x.st)).length); process.exit(0);
})();
