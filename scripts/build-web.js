// Bygger webbversionen: src/template.html + datafilerna i src/ → site/index.html
// Kör: node scripts/build-web.js
// Skriver även site/data/flags.json och site/data/maps.json (statiska).
// site/data/fixtures.json och archive/ skrivs av nattjobbet, inte här.
const fs = require("fs"), path = require("path");
const ROOT = path.resolve(__dirname, ".."), SRC = path.join(ROOT, "src"), SITE = path.join(ROOT, "site");
const R = f => require(path.join(SRC, f));

const maps = R("maps.js");
// webbplatser: klubbarnas egna + damlag utan egen sida får moderklubbens + landslag/U21 får förbundets
function webAll() {
  const W = Object.assign({}, R("web.js"));
  const par = R("clubs_women.js").parents;
  for (const [w, p] of Object.entries(par)) if (!W[w] && W[p]) W[w] = W[p];
  for (const r of R("clubs.js")) if (r[6] === "U21-landslag" && !W[r[0]]) { const a = "nt-" + r[0].replace(/^u21-/, ""); if (W[a]) W[r[0]] = W[a]; }
  return W;
}
// meriter: ligatitlar efter 2025/26 läggs till automatiskt ur arkivet (scripts/champions.js)
function clubsWithTitles() {
  const clubs = R("clubs.js");
  let champ = {};
  try { champ = require("./champions.js").champions(SITE, 2026); } catch (e) { console.log("Ligamästare: " + e.message); return clubs; }
  const { applyTitles, loadWD, priorTopWins, hasLeague } = require("./champions.js");
  let en = {}; try { en = JSON.parse(fs.readFileSync(path.join(SRC, "i18n", "en.json"), "utf8")); } catch (e) {}
  const hasKey = k => !!en[k];
  const WD = loadWD(path.join(SRC, ".."));
  const added = [], skipped = [];
  const out = clubs.map(r => {
    const t = champ[r[0]];
    if (!t || !Array.isArray(r)) return r;
    // ingen ligarad men tidigare ligatitlar enligt Wikidata: hellre ingenting än en missvisande "Ligatitel ÅÅÅÅ"
    if (!hasLeague(r[11]) && priorTopWins(WD[r[0]], t[0].year) > 0) { skipped.push(`${r[1]} ${t.map(x => x.year).join(", ")}`); return r; }
    const h = applyTitles(r[11], t, r[3], hasKey);
    if (JSON.stringify(h) === JSON.stringify(r[11] || [])) return r;
    added.push(`${r[1]} ${t.map(x => x.year).join(", ")}`);
    const c = r.slice(); while (c.length < 12) c.push(c.length === 10 ? "" : null); c[11] = h; return c;
  });
  if (added.length) console.log("Ligamästare tillagda i meriterna: " + added.join("; "));
  if (skipped.length) console.log("Ligamästare som saknar handskriven ligarad (Wikidata visar tidigare titlar – skriv in antalet i src/clubs*.js): " + skipped.join("; "));
  return out;
}
// arenornas lägen (src/arena_ll.json, se scripts/arena-ll.js): ett par per klubb i klubbarnas ordning, som avstånd från staden i tusendels grader
function arenaLL() {
  let A = {}; try { A = JSON.parse(fs.readFileSync(path.join(SRC, "arena_ll.json"), "utf8")); } catch (e) {}
  const { key } = require("./find-arena-ll.js"), GEO = R("geo.js");
  return R("clubs.js").map(r => { const ll = r[8] && A[key(r[8], r[4])], g = GEO[r[4]]; return ll && g ? Math.round((ll[0] - g[0]) * 1000) + "," + Math.round((ll[1] - g[1]) * 1000) : ""; }).join(";").replace(/;+$/, "");
}
// foton på arenor och städer (tools/foto.json, se scripts/foto.js): fotots nummer per klubb i klubbarnas ordning och per stad i geo.js ordning,
// W efter numret = bred bild. Fotografens namn, licens och länkar läggs i site/foto/<nr>.json. Själva bilderna ligger på grenen foto och läggs in av deploy.yml
function foton() {
  const { F, arena, stad } = require("./foton.js"), d = path.join(SITE, "foto"), nr = x => x ? x.i + (x.v ? "W" : "") : ""; fs.mkdirSync(d, { recursive: true });
  for (const x of [...Object.values(F.a), ...Object.values(F.s)]) fs.writeFileSync(path.join(d, x.i + ".json"), JSON.stringify({ n: x.n, u: x.u, l: x.l, lu: x.lu }));
  return { a: R("clubs.js").map(r => nr(arena(r[8], r[4]))).join(",").replace(/,+$/, ""), s: Object.keys(R("geo.js")).map(n => nr(stad(n))).join(",").replace(/,+$/, "") };
}
// guiderna i appen: f = fotot av staden, fa = fotot av guidens första arena (på stadskortet, där stadens foto redan är överst)
function guider() {
  const { arena, stad } = require("./foton.js"), EN = require("../src/guides_en.js"), K = Object.fromEntries(R("clubs.js").map(r => [r[0], r]));
  const f = x => x ? { i: x.i, n: x.n, u: x.u, l: x.l, lu: x.lu } : undefined;
  return R("guides.js").filter(g => !g.draft).map(g => ({ slug: g.slug, city: g.city, land: g.country, ...(g.name && g.name !== g.city ? { name: g.name } : {}), short: g.short, pub: g.pub, ...(EN[g.slug] ? { en: EN[g.slug].short } : {}),
    f: f(stad(g.city)), fa: f(g.arenas.map(a => K[a.club] && arena(K[a.club][8], K[a.club][4])).find(Boolean)) }));
}
// appens data (klubbar, orter, tips, kartor m.m.) läggs i en egen fil js/data.<hash>.js som telefonen sparar,
// i stället för att bäddas in i index.html (som hämtas från nätet vid varje start)
const BUILD = new Date().toISOString().slice(0, 16).replace("T", " ");
const GD = {
  clubs: clubsWithTitles(), geo: R("geo.js"), arenall: arenaLL(), foto: foton(), tips: R("tips.js"),
  maps: Object.fromEntries(Object.entries(maps).map(([k, v]) => [k, { lon0: v.lon0, lon1: v.lon1, lat0: v.lat0, lat1: v.lat1, w: v.w, h: v.h, pts: v.pts }])),
  pubseed: R("pubseed.js"), renamed: R("renamed.js"), colors: R("colors.js"), cups: R("cups.js"), seasons: R("seasons.js"), web: webAll(), tix: R("tix.js"),
  wleagues: R("clubs_women.js").leagues.concat(R("clubs_x26.js").wleagues || []),
  logoids: (() => { try { return fs.readdirSync(path.join(SITE, "logos", "c")).filter(f => f.endsWith(".png")).map(f => f.slice(0, -4)).sort(); } catch (e) { return []; } })()
};
let html = fs.readFileSync(path.join(SRC, "template.html"), "utf8")
  .replace("/*CLUBS*/[]", "GD.clubs")
  .replace("/*GEO*/{}", "GD.geo")
  .replace('/*ARENALL*/""', "GD.arenall")
  .replace("/*FOTO*/null", "GD.foto")
  .replace("/*TIPS*/{derbies:[],cult:[]}", "GD.tips")
  .replace("/*MAPS*/{}", "GD.maps")
  .replace("/*PUBSEED*/[]", "GD.pubseed")
  .replace("/*RENAMED*/{}", "GD.renamed")
  .replace("/*COLORS*/{}", "GD.colors")
  .replace("/*CUPS*/[]", "GD.cups")
  .replace('/*BUILDID*/"dev"', '(window.GBUILD||"dev")')
  .replace("/*SEASONS*/{}", "GD.seasons")
  .replace("/*WEB*/{}", "GD.web")
  .replace("/*WLEAGUES*/[]", "GD.wleagues")
  .replace('/*LIVEURL*/""', JSON.stringify((() => { try { return JSON.parse(fs.readFileSync(path.join(ROOT, "config", "site.json"), "utf8")).live || ""; } catch (e) { return ""; } })()))
  .replace("/*LOGOIDS*/[]", "GD.logoids")
  .replace("/*GUIDES*/[]", JSON.stringify(guider()))
  .replace("/*KOFIX*/{}", JSON.stringify(require("../src/kofix.js")))
  .replace("/*PRELSKIP*/[]", JSON.stringify((() => { try { return require("../src/prel.js").together(JSON.parse(fs.readFileSync(path.join(ROOT, "site", "data", "fixtures.json"), "utf8")).rows); } catch (e) { return []; } })()));

// ---- AI på/av: på bara om firebase-config.js har en aiEndpoint ----
const cfg = fs.readFileSync(path.join(SITE, "js", "firebase-config.js"), "utf8");
const aiOn = /aiEndpoint\s*:\s*"[^"\s]+"/.test(cfg);

// ---- ändringar för webben (varje rad måste träffa, annars stoppas bygget) ----
const LOGIN = `<button class="btn primary" data-glogin>Logga in eller skapa konto</button>`;
const swaps = [
  ["const AI_ON=true;", `const AI_ON=${aiOn};`],
  // matchschemat från claude.ai-databasen ligger som fil i stället (sparar läsningar i Firestore)
  [`if(!db){dbFailed=true;DBM=[];remergeMatches();return;}
  db.collection("matches").onSnapshot(snap=>{DBM=snap.docs.map(d=>({...d.data(),_id:d.id})).filter(m=>m&&m.homeName&&m.city);remergeMatches();},
    ()=>{dbFailed=true;DBM=[];remergeMatches();});
  db.doc("meta/info").onSnapshot(s=>{META=s.exists?s.data():null;render();},()=>{});})();`,
   `fetch("data/dbmatches.json").then(r=>r.json()).then(j=>{DBM=(j.docs||[]).map(d=>({...d.data,_id:d.id})).filter(m=>m&&m.homeName&&m.city);META={updated:j.updated||null,count:DBM.length};remergeMatches();render();}).catch(()=>{dbFailed=true;DBM=[];remergeMatches();});})();`],
  [`blobUrl=id=>"/_blob/"+id`, `blobUrl=id=>(window.GROUNDLY_BLOB||(i=>"/_blob/"+i))(id)`],
  [`<b>Matchschemat kan inte visas här.</b><div>Öppna sidan inloggad på claude.ai för att se matcher. Klubbsöket fungerar ändå.</div>`,
   `<b>Matchschemat kunde inte hämtas.</b><div>Kontrollera anslutningen och ladda om sidan. Klubbsöket fungerar ändå.</div>`],
  [`<b>Forumet kan inte visas här.</b><div>Öppna sidan inloggad på claude.ai för att läsa och skriva.</div>`,
   `<b>Forumet kunde inte hämtas.</b><div>Kontrollera anslutningen och ladda om sidan.</div>`],
  [`<b>Matchberättelserna kan inte visas här.</b><div>Öppna sidan inloggad på claude.ai för att läsa och skriva.</div>`,
   `<b>Matchberättelserna kunde inte hämtas.</b><div>Kontrollera anslutningen och ladda om sidan.</div>`],
  [`Du kan läsa forumet. För att skriva behöver ägaren bjuda in dig till sidan med redigeringsrätt.</span>`,
   `Du kan läsa forumet. Logga in för att skriva.</span><button class="btn small primary" data-glogin>Logga in</button>`],
  [`Du kan läsa matchberättelserna. För att skriva behöver ägaren bjuda in dig till sidan.</span>`,
   `Du kan läsa matchberättelserna. Logga in för att skriva och kommentera.</span><button class="btn small primary" data-glogin>Logga in</button>`],
  [`"Logga in på claude.ai för att spara."`, `"Logga in för att spara."`],
  [`<b>Logga in för att spara.</b><div>Dina matcher och klubbar sparas på ditt claude.ai-konto, så du behöver öppna sidan inloggad.</div>`,
   `<b>Logga in för att spara.</b><div>Dina matcher och klubbar sparas på ditt Groundly-konto, så att du når dem på alla dina enheter.</div><div style="margin-top:10px">${LOGIN}</div>`],
  [`Betygen kan inte visas här. Öppna sidan inloggad på claude.ai.`, `Betygen kunde inte hämtas.`],
  [`Be ägaren bjuda in dig så att du kan använda sidan.`, `Logga in och försök igen.`],
  [`I Claude-appen på mobilen öppnar Spara bild delningsmenyn, så du kan skicka bilden direkt till Instagram eller andra appar.`,
   `Bilden laddas ner som en fil. På mobilen kan du också hålla fingret på bilden för att dela den.`]
];
// texter i HTML-mallar ligger inlindade i $t("…") (översättning) – prova även den formen
const wrapT = x => (">" + x).replace(/>([^<>]*[A-Za-zÅÄÖåäö][^<>]*)</g, (m, txt) => { const k = txt.trim(); if (txt.includes("${")) return m; const pre = txt.match(/^\s*/)[0], post = txt.match(/\s*$/)[0]; return ">" + pre + "${$t(" + JSON.stringify(k) + ")}" + post + "<"; }).slice(1);
for (let [a, b] of swaps) {
  if (!html.includes(a) && html.includes(wrapT(a))) { a = wrapT(a); b = wrapT(b); }
  if (!html.includes(a)) throw new Error("Hittar inte texten att byta:\n  " + a.slice(0, 120));
  html = html.split(a).join(b);
}

const I18NV = require("crypto").createHash("md5").update(fs.readdirSync(path.join(SRC, "i18n")).sort().map(f => fs.readFileSync(path.join(SRC, "i18n", f), "utf8")).join("|")).digest("hex").slice(0, 8);
// ---- dokumenthuvud + runtime (claude.ai lade till skelettet automatiskt) ----
const SITE_URL = String(process.env.SITE_URL || (() => { try { return JSON.parse(fs.readFileSync(path.join(ROOT, "config", "site.json"), "utf8")).url; } catch (e) { return ""; } })() || "https://groundly.football/").replace(/\/?$/, "/");
const head = `<!doctype html>
<html lang="sv" class="ny">
<head>
<meta charset="utf-8">
<!-- Hello Travelpayouts -->
<!-- typsnitten hämtas direkt, så att loggan och rubrikerna ritas i rätt typsnitt från början (inget hopp vid start) -->
<link rel="preload" href="fonts/BigShoulders.woff" as="font" type="font/woff" crossorigin>
<link rel="preload" href="fonts/PublicSans.woff" as="font" type="font/woff" crossorigin>
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no,viewport-fit=cover">
<meta name="description" content="Groundly – planera fotbollsresor och logga matcherna du sett. Matcher i 175 länder, arenor, serietabeller, forum och matchberättelser.">
<meta name="theme-color" content="#1d6b3b">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Groundly">
<meta property="og:locale" content="sv_SE">
<meta property="og:title" content="Groundly – planera fotbollsresor och logga matcherna du sett">
<meta property="og:description" content="Matcher i 175 länder, resplanering, arenor och tabeller – för dig som åker på fotboll.">
<meta property="og:url" content="${SITE_URL}">
<meta property="og:image" content="${SITE_URL}og.png?v=3">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="Groundly – planera fotbollsresor och logga matcherna du sett">
<meta name="twitter:card" content="summary_large_image">
<link rel="canonical" href="${SITE_URL}">
<!-- manifestet gör sajten installerbar. Det läses bara på mobil och surfplatta (och i redan installerade appar):
     på datorn är webbsidan bättre, så där föreslås favorit i stället för app -->
<script>(function(){var u=navigator.userAgent||"",m=/Android|iPhone|iPad|iPod|Mobile/i.test(u)||(navigator.platform==="MacIntel"&&navigator.maxTouchPoints>1),s=false;try{s=matchMedia("(display-mode: standalone)").matches||navigator.standalone===true;}catch(e){}if(m||s)document.write('<link rel="manifest" href="manifest.webmanifest">');})();</script>
<link rel="apple-touch-icon" id="touchIcon" href="apple-touch-icon.png">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="Groundly">
<meta name="apple-mobile-web-app-status-bar-style" content="default">
<!-- startbild medan appen laddar (iPhone, hemskärmsappen) -->
<link rel="apple-touch-startup-image" media="(device-width: 440px) and (device-height: 956px) and (-webkit-device-pixel-ratio: 3) and (orientation: portrait) and (prefers-color-scheme: dark)" href="splash/dark-440x956@3.png">
<link rel="apple-touch-startup-image" media="(device-width: 430px) and (device-height: 932px) and (-webkit-device-pixel-ratio: 3) and (orientation: portrait) and (prefers-color-scheme: dark)" href="splash/dark-430x932@3.png">
<link rel="apple-touch-startup-image" media="(device-width: 428px) and (device-height: 926px) and (-webkit-device-pixel-ratio: 3) and (orientation: portrait) and (prefers-color-scheme: dark)" href="splash/dark-428x926@3.png">
<link rel="apple-touch-startup-image" media="(device-width: 420px) and (device-height: 912px) and (-webkit-device-pixel-ratio: 3) and (orientation: portrait) and (prefers-color-scheme: dark)" href="splash/dark-420x912@3.png">
<link rel="apple-touch-startup-image" media="(device-width: 402px) and (device-height: 874px) and (-webkit-device-pixel-ratio: 3) and (orientation: portrait) and (prefers-color-scheme: dark)" href="splash/dark-402x874@3.png">
<link rel="apple-touch-startup-image" media="(device-width: 393px) and (device-height: 852px) and (-webkit-device-pixel-ratio: 3) and (orientation: portrait) and (prefers-color-scheme: dark)" href="splash/dark-393x852@3.png">
<link rel="apple-touch-startup-image" media="(device-width: 390px) and (device-height: 844px) and (-webkit-device-pixel-ratio: 3) and (orientation: portrait) and (prefers-color-scheme: dark)" href="splash/dark-390x844@3.png">
<link rel="apple-touch-startup-image" media="(device-width: 375px) and (device-height: 812px) and (-webkit-device-pixel-ratio: 3) and (orientation: portrait) and (prefers-color-scheme: dark)" href="splash/dark-375x812@3.png">
<link rel="apple-touch-startup-image" media="(device-width: 360px) and (device-height: 780px) and (-webkit-device-pixel-ratio: 3) and (orientation: portrait) and (prefers-color-scheme: dark)" href="splash/dark-360x780@3.png">
<link rel="apple-touch-startup-image" media="(device-width: 414px) and (device-height: 896px) and (-webkit-device-pixel-ratio: 3) and (orientation: portrait) and (prefers-color-scheme: dark)" href="splash/dark-414x896@3.png">
<link rel="apple-touch-startup-image" media="(device-width: 414px) and (device-height: 896px) and (-webkit-device-pixel-ratio: 2) and (orientation: portrait) and (prefers-color-scheme: dark)" href="splash/dark-414x896@2.png">
<link rel="apple-touch-startup-image" media="(device-width: 375px) and (device-height: 667px) and (-webkit-device-pixel-ratio: 2) and (orientation: portrait) and (prefers-color-scheme: dark)" href="splash/dark-375x667@2.png">
<link rel="apple-touch-startup-image" media="(device-width: 320px) and (device-height: 568px) and (-webkit-device-pixel-ratio: 2) and (orientation: portrait) and (prefers-color-scheme: dark)" href="splash/dark-320x568@2.png">
<link rel="apple-touch-startup-image" media="(device-width: 1024px) and (device-height: 1366px) and (-webkit-device-pixel-ratio: 2) and (orientation: portrait) and (prefers-color-scheme: dark)" href="splash/dark-1024x1366@2.png">
<link rel="apple-touch-startup-image" media="(device-width: 834px) and (device-height: 1194px) and (-webkit-device-pixel-ratio: 2) and (orientation: portrait) and (prefers-color-scheme: dark)" href="splash/dark-834x1194@2.png">
<link rel="apple-touch-startup-image" media="(device-width: 820px) and (device-height: 1180px) and (-webkit-device-pixel-ratio: 2) and (orientation: portrait) and (prefers-color-scheme: dark)" href="splash/dark-820x1180@2.png">
<link rel="apple-touch-startup-image" media="(device-width: 810px) and (device-height: 1080px) and (-webkit-device-pixel-ratio: 2) and (orientation: portrait) and (prefers-color-scheme: dark)" href="splash/dark-810x1080@2.png">
<link rel="apple-touch-startup-image" media="(device-width: 768px) and (device-height: 1024px) and (-webkit-device-pixel-ratio: 2) and (orientation: portrait) and (prefers-color-scheme: dark)" href="splash/dark-768x1024@2.png">
<link rel="apple-touch-startup-image" media="(device-width: 744px) and (device-height: 1133px) and (-webkit-device-pixel-ratio: 2) and (orientation: portrait) and (prefers-color-scheme: dark)" href="splash/dark-744x1133@2.png">
<link rel="apple-touch-startup-image" media="(device-width: 440px) and (device-height: 956px) and (-webkit-device-pixel-ratio: 3) and (orientation: portrait) and (prefers-color-scheme: light)" href="splash/light-440x956@3.png">
<link rel="apple-touch-startup-image" media="(device-width: 430px) and (device-height: 932px) and (-webkit-device-pixel-ratio: 3) and (orientation: portrait) and (prefers-color-scheme: light)" href="splash/light-430x932@3.png">
<link rel="apple-touch-startup-image" media="(device-width: 428px) and (device-height: 926px) and (-webkit-device-pixel-ratio: 3) and (orientation: portrait) and (prefers-color-scheme: light)" href="splash/light-428x926@3.png">
<link rel="apple-touch-startup-image" media="(device-width: 420px) and (device-height: 912px) and (-webkit-device-pixel-ratio: 3) and (orientation: portrait) and (prefers-color-scheme: light)" href="splash/light-420x912@3.png">
<link rel="apple-touch-startup-image" media="(device-width: 402px) and (device-height: 874px) and (-webkit-device-pixel-ratio: 3) and (orientation: portrait) and (prefers-color-scheme: light)" href="splash/light-402x874@3.png">
<link rel="apple-touch-startup-image" media="(device-width: 393px) and (device-height: 852px) and (-webkit-device-pixel-ratio: 3) and (orientation: portrait) and (prefers-color-scheme: light)" href="splash/light-393x852@3.png">
<link rel="apple-touch-startup-image" media="(device-width: 390px) and (device-height: 844px) and (-webkit-device-pixel-ratio: 3) and (orientation: portrait) and (prefers-color-scheme: light)" href="splash/light-390x844@3.png">
<link rel="apple-touch-startup-image" media="(device-width: 375px) and (device-height: 812px) and (-webkit-device-pixel-ratio: 3) and (orientation: portrait) and (prefers-color-scheme: light)" href="splash/light-375x812@3.png">
<link rel="apple-touch-startup-image" media="(device-width: 360px) and (device-height: 780px) and (-webkit-device-pixel-ratio: 3) and (orientation: portrait) and (prefers-color-scheme: light)" href="splash/light-360x780@3.png">
<link rel="apple-touch-startup-image" media="(device-width: 414px) and (device-height: 896px) and (-webkit-device-pixel-ratio: 3) and (orientation: portrait) and (prefers-color-scheme: light)" href="splash/light-414x896@3.png">
<link rel="apple-touch-startup-image" media="(device-width: 414px) and (device-height: 896px) and (-webkit-device-pixel-ratio: 2) and (orientation: portrait) and (prefers-color-scheme: light)" href="splash/light-414x896@2.png">
<link rel="apple-touch-startup-image" media="(device-width: 375px) and (device-height: 667px) and (-webkit-device-pixel-ratio: 2) and (orientation: portrait) and (prefers-color-scheme: light)" href="splash/light-375x667@2.png">
<link rel="apple-touch-startup-image" media="(device-width: 320px) and (device-height: 568px) and (-webkit-device-pixel-ratio: 2) and (orientation: portrait) and (prefers-color-scheme: light)" href="splash/light-320x568@2.png">
<link rel="apple-touch-startup-image" media="(device-width: 1024px) and (device-height: 1366px) and (-webkit-device-pixel-ratio: 2) and (orientation: portrait) and (prefers-color-scheme: light)" href="splash/light-1024x1366@2.png">
<link rel="apple-touch-startup-image" media="(device-width: 834px) and (device-height: 1194px) and (-webkit-device-pixel-ratio: 2) and (orientation: portrait) and (prefers-color-scheme: light)" href="splash/light-834x1194@2.png">
<link rel="apple-touch-startup-image" media="(device-width: 820px) and (device-height: 1180px) and (-webkit-device-pixel-ratio: 2) and (orientation: portrait) and (prefers-color-scheme: light)" href="splash/light-820x1180@2.png">
<link rel="apple-touch-startup-image" media="(device-width: 810px) and (device-height: 1080px) and (-webkit-device-pixel-ratio: 2) and (orientation: portrait) and (prefers-color-scheme: light)" href="splash/light-810x1080@2.png">
<link rel="apple-touch-startup-image" media="(device-width: 768px) and (device-height: 1024px) and (-webkit-device-pixel-ratio: 2) and (orientation: portrait) and (prefers-color-scheme: light)" href="splash/light-768x1024@2.png">
<link rel="apple-touch-startup-image" media="(device-width: 744px) and (device-height: 1133px) and (-webkit-device-pixel-ratio: 2) and (orientation: portrait) and (prefers-color-scheme: light)" href="splash/light-744x1133@2.png">
<!-- reserv om telefonen inte läser prefers-color-scheme i startbildens media -->
<link rel="apple-touch-startup-image" media="(device-width: 440px) and (device-height: 956px) and (-webkit-device-pixel-ratio: 3) and (orientation: portrait)" href="splash/dark-440x956@3.png">
<link rel="apple-touch-startup-image" media="(device-width: 430px) and (device-height: 932px) and (-webkit-device-pixel-ratio: 3) and (orientation: portrait)" href="splash/dark-430x932@3.png">
<link rel="apple-touch-startup-image" media="(device-width: 428px) and (device-height: 926px) and (-webkit-device-pixel-ratio: 3) and (orientation: portrait)" href="splash/dark-428x926@3.png">
<link rel="apple-touch-startup-image" media="(device-width: 420px) and (device-height: 912px) and (-webkit-device-pixel-ratio: 3) and (orientation: portrait)" href="splash/dark-420x912@3.png">
<link rel="apple-touch-startup-image" media="(device-width: 402px) and (device-height: 874px) and (-webkit-device-pixel-ratio: 3) and (orientation: portrait)" href="splash/dark-402x874@3.png">
<link rel="apple-touch-startup-image" media="(device-width: 393px) and (device-height: 852px) and (-webkit-device-pixel-ratio: 3) and (orientation: portrait)" href="splash/dark-393x852@3.png">
<link rel="apple-touch-startup-image" media="(device-width: 390px) and (device-height: 844px) and (-webkit-device-pixel-ratio: 3) and (orientation: portrait)" href="splash/dark-390x844@3.png">
<link rel="apple-touch-startup-image" media="(device-width: 375px) and (device-height: 812px) and (-webkit-device-pixel-ratio: 3) and (orientation: portrait)" href="splash/dark-375x812@3.png">
<link rel="apple-touch-startup-image" media="(device-width: 360px) and (device-height: 780px) and (-webkit-device-pixel-ratio: 3) and (orientation: portrait)" href="splash/dark-360x780@3.png">
<link rel="apple-touch-startup-image" media="(device-width: 414px) and (device-height: 896px) and (-webkit-device-pixel-ratio: 3) and (orientation: portrait)" href="splash/dark-414x896@3.png">
<link rel="apple-touch-startup-image" media="(device-width: 414px) and (device-height: 896px) and (-webkit-device-pixel-ratio: 2) and (orientation: portrait)" href="splash/dark-414x896@2.png">
<link rel="apple-touch-startup-image" media="(device-width: 375px) and (device-height: 667px) and (-webkit-device-pixel-ratio: 2) and (orientation: portrait)" href="splash/dark-375x667@2.png">
<link rel="apple-touch-startup-image" media="(device-width: 320px) and (device-height: 568px) and (-webkit-device-pixel-ratio: 2) and (orientation: portrait)" href="splash/dark-320x568@2.png">
<link rel="apple-touch-startup-image" media="(device-width: 1024px) and (device-height: 1366px) and (-webkit-device-pixel-ratio: 2) and (orientation: portrait)" href="splash/dark-1024x1366@2.png">
<link rel="apple-touch-startup-image" media="(device-width: 834px) and (device-height: 1194px) and (-webkit-device-pixel-ratio: 2) and (orientation: portrait)" href="splash/dark-834x1194@2.png">
<link rel="apple-touch-startup-image" media="(device-width: 820px) and (device-height: 1180px) and (-webkit-device-pixel-ratio: 2) and (orientation: portrait)" href="splash/dark-820x1180@2.png">
<link rel="apple-touch-startup-image" media="(device-width: 810px) and (device-height: 1080px) and (-webkit-device-pixel-ratio: 2) and (orientation: portrait)" href="splash/dark-810x1080@2.png">
<link rel="apple-touch-startup-image" media="(device-width: 768px) and (device-height: 1024px) and (-webkit-device-pixel-ratio: 2) and (orientation: portrait)" href="splash/dark-768x1024@2.png">
<link rel="apple-touch-startup-image" media="(device-width: 744px) and (device-height: 1133px) and (-webkit-device-pixel-ratio: 2) and (orientation: portrait)" href="splash/dark-744x1133@2.png">
<script>
// startskärmen får samma bakgrund som appens valda utseende (sparas av applyTheme), annars appens standard (Groundly ljus)
(function(){var c=null;try{c=localStorage.getItem("gl-bg")}catch(e){}var ny=!c;if(!c)c="rgb(239, 243, 238)";var m=c.match(/[0-9]+/g)||[0,0,0],l=(+m[0]*299+ +m[1]*587+ +m[2]*114)/1000;var r=document.documentElement;r.style.setProperty("--gbg",c);r.style.setProperty("--gfg",l>150?"#0f1f14":"#fff");r.style.background=c;
// hemskärmsappen på iPhone: startskärmens logga ska stå exakt där iPhones startbild har den, 88 punkter ovanför skärmens mitt.
// Sidan kan byta höjd medan den startar (844 till 797 punkter när klockraden får sin plats). Nederkanten står still, så läget räknas
// därifrån och följer med av sig självt. Förut räknades det ut en enda gång, och loggan hoppade i höjdled när sidan bytte höjd efteråt
try{if(navigator.standalone)r.style.setProperty("--sptop","calc(100% - "+(screen.height/2+88)+"px)")}catch(e){}
// iPhone sparar startbilden när appen läggs till på hemskärmen. Den som lade till appen före den nya ordbilden (dec 2026) har den gamla
// texten där och får behålla den även här (html.sbg), annars byter namnet utseende vid varje start. Avgörs här, före all ritning
try{if(navigator.standalone){var sb=localStorage.getItem("gl-sb");if(!sb){sb=ny?"2":"1";localStorage.setItem("gl-sb",sb)}if(sb==="1")r.classList.add("sbg")}}catch(e){}
// länk till en klubb (?klubb=…): sidan hålls dold tills klubbkortet är öppet, så att Hem inte hinner synas först (släpps senast efter 3 s)
try{if(/[?&](klubb|arena|stad)=/.test(location.search)){r.classList.add("dl");setTimeout(function(){r.classList.remove("dl")},3000)}}catch(e){}
try{var t=document.querySelector('meta[name="theme-color"]');if(t)t.setAttribute("content",c)}catch(e){}try{if(localStorage.getItem("fk-bars")==="light")r.setAttribute("data-bars","light")}catch(e){}})();
</script>
<style>html.dl .wrap{visibility:hidden}#splash{position:fixed;inset:0;z-index:99999;background:var(--gbg,#0b1224);transition:opacity .3s}#splash .sp{position:absolute;left:0;right:0;top:var(--sptop,calc(50% - 88px));text-align:center}@media (orientation:landscape){#splash .sp{top:calc(50% - 88px)}}#splash .lg,#splash.varu img{display:block;margin:0 auto;width:120px;height:120px;border-radius:27px}#splash img,#splash.varu .lg{display:none}#splash b svg{display:block;margin:0 auto}#splash b i,html.sbg #splash b svg{display:none}html.sbg #splash b i{display:inline;font-style:normal}#splash b{display:block;margin-top:16px;line-height:30px;height:30px;color:var(--gfg,#fff);font:800 30px/30px -apple-system,system-ui,Helvetica,sans-serif;white-space:nowrap}#splash.ios{transition:opacity .45s ease}#splash.out{opacity:0;pointer-events:none}</style>
<script>
// språk: ?lang=xx, sparat val (fk-lang) eller, vid första besöket, telefonens språk (okänt språk ger engelska). Den som använt appen på svenska
// före bytet (dec 2026) behåller svenska, liksom den som kommer från en av våra svenska sidor (de engelska skickar med lang=en). Sökmotorer får
// svenska eftersom startsidans texter är på svenska. Översättningen laddas före appen.
(function(){var ok={sv:1,en:1,nb:1,da:1,de:1,es:1,fr:1,it:1,nl:1,pl:1,pt:1,fi:1,is:1},L=null; // språk som är färdigöversatta
try{var q=new URLSearchParams(location.search).get("lang");if(q==="no"||q==="nn")q="nb";if(q&&ok[q]){localStorage.setItem("fk-lang",q);}var st=localStorage.getItem("fk-lang");if(st&&ok[st])L=st;}catch(e){}
try{if(!L&&(localStorage.getItem("gl-bg")!==null||/bot|crawl|spider|lighthouse|preview/i.test(navigator.userAgent)||document.referrer.indexOf(location.origin+"/")===0&&!/\\/en\\//.test(document.referrer)))L="sv"}catch(e){}
if(!L){var ls=navigator.languages&&navigator.languages.length?navigator.languages:[navigator.language||"sv"];for(var i=0;i<ls.length&&!L;i++){var c=String(ls[i]||"").toLowerCase().split("-")[0];if(c==="no"||c==="nn")c="nb";if(ok[c])L=c;}if(!L)L="en";}try{if(!localStorage.getItem("fk-lang"))localStorage.setItem("fk-lang",L)}catch(e){}
window.LANG=L;document.documentElement.lang=L;if(L!=="sv")document.write('<script src="i18n/'+L+'.js?v=${I18NV}"><\\/script>');})();
</script>
<script>
// Appens kod frågar window.claude.use(...) direkt vid start; runtime.js (Firebase) svarar när den är klar.
(function(){var ready,p=new Promise(function(r){ready=r});window.__groundlyReady=ready;
setTimeout(function(){ready({use:function(){return Promise.resolve(null)}})},15000);
window.claude={use:function(n){return p.then(function(rt){return rt.use(n)})}};})();
</script>
<script type="module" src="js/runtime.js?v=${require("crypto").createHash("md5").update(fs.readFileSync(path.join(SITE, "js", "runtime.js"))).digest("hex").slice(0, 8)}"></script>
<script>if("serviceWorker" in navigator)addEventListener("load",function(){navigator.serviceWorker.register("sw.js").catch(function(){})});</script>
`;
html = head + html.replace('<meta name="claude:viewport-fit-sides" content="cover">\n', "") + "\n</html>\n";

fs.mkdirSync(path.join(SITE, "data"), { recursive: true });
// översättningar: src/i18n/<språk>.json -> site/i18n/<språk>.js
fs.mkdirSync(path.join(SITE, "i18n"), { recursive: true });
for (const f of fs.readdirSync(path.join(SRC, "i18n")).filter(f => /^[a-z]{2}\.json$/.test(f))) {
  const d = JSON.parse(fs.readFileSync(path.join(SRC, "i18n", f), "utf8"));
  fs.writeFileSync(path.join(SITE, "i18n", f.replace(/json$/, "js")), "window.I18N=" + JSON.stringify(d) + ";\n");
}
// startskärmen (loggan) flyttas upp direkt efter sin stil, före all annan css och kod, så den syns så fort sidan börjar läsas;
// loggan ligger som vektor i sidan (svg.lg) och ritas därför i första bilden. Som <img> kom den några hundradelar efter namnet, även inbäddad, och
// då blinkade den när iPhones startbild byttes mot sidan (dec 2026)
{ const m = html.match(/<div id="splash"[\s\S]*?<\/div><\/div>\n<script>\/\* hemskärmsappen[\s\S]*?<\/script>\n/);
  const i = html.indexOf("</style>", html.indexOf("<style>#splash"));
  if (m && i > 0 && m.index > i) {
    const blk = m[0];
    html = html.slice(0, m.index) + html.slice(m.index + m[0].length);
    html = html.slice(0, i + 8) + "\n" + blk + html.slice(i + 8);
  } else console.warn("startskärmen kunde inte flyttas upp");
}
// appens stora skript och datan blir egna, versionerade filer (js/app.<hash>.js, js/data.<hash>.js): sparas av telefonen och
// hämtas bara när de ändrats. index.html blir liten och är snabb att hämta vid varje start.
let APPJS = "";
{ const re = /<script>([\s\S]*?)<\/script>/g; let m, big = null; while ((m = re.exec(html))) if (!big || m[1].length > big[1].length) big = m;
  APPJS = big[1];
  // koden för egna listor (Excel, CSV) hämtas först när någon öppnar den: js/lista.js
  { const li = /\/\/ -+ egen lista: många matcher på en gång -+\n[\s\S]*?\/\/ -+ slut egen lista -+\n/.exec(APPJS); if (!li) throw new Error("listans kod hittas inte i mallen");
    new Function(li[0]); fs.writeFileSync(path.join(SITE, "js", "lista.js"), li[0]);
    APPJS = APPJS.replace(li[0], () => "").replace('/*LISTAFIL*/"js/lista.js"', () => JSON.stringify("js/lista.js?v=" + require("crypto").createHash("md5").update(li[0]).digest("hex").slice(0, 8))); }
  const h = x => require("crypto").createHash("md5").update(x).digest("hex").slice(0, 10);
  const dataJs = "window.GD=" + JSON.stringify(GD) + ";\n";
  const dn = "data." + h(dataJs) + ".js", an = "app." + h(APPJS) + ".js", JS = path.join(SITE, "js");
  for (const f of fs.readdirSync(JS)) if (/^(app|data)\.[0-9a-f]{10}\.js$/.test(f) && f !== dn && f !== an) fs.unlinkSync(path.join(JS, f));
  fs.writeFileSync(path.join(JS, dn), dataJs); fs.writeFileSync(path.join(JS, an), APPJS);
  const tags = `<script>window.GBUILD=${JSON.stringify(BUILD)};</script>\n<script src="js/${dn}"></script>\n<script src="js/${an}"></script>`;
  html = html.slice(0, big.index) + tags + html.slice(big.index + big[0].length);
  console.log(`js/${dn} ${dataJs.length} byte, js/${an} ${APPJS.length} byte`);
}
fs.writeFileSync(path.join(SITE, "index.html"), html);
fs.writeFileSync(path.join(SITE, "data", "flags.json"), JSON.stringify(R("flags.js")));
fs.writeFileSync(path.join(SITE, "data", "maps.json"), JSON.stringify(Object.fromEntries(Object.entries(maps).map(([k, v]) => [k, { path: v.path, path2: v.path2 || null }]))));
fs.writeFileSync(path.join(SITE, ".nojekyll"), "");

// syntaxkontroll av appens skript
new Function(APPJS); // appens stora skript
// statiska sidor per klubb, arena, serie och land + sitemap.xml (site/klubb/… m.fl.)
try { require("child_process").execFileSync(process.execPath, [path.join(__dirname, "build-pages.js")], { stdio: "inherit" }); } catch (e) { console.warn("klubb- och arenasidorna kunde inte byggas"); if (process.env.CI) throw e; }
// API-lag-id -> vårt lag-id, för liveresultaten (site/data/apiteams.json)
try { const L = JSON.parse(fs.readFileSync(path.join(ROOT, "tools", "logo_ids.json"), "utf8")); const inv = {}; for (const [our, api] of Object.entries(L)) inv[api] = our; try { Object.assign(inv, JSON.parse(fs.readFileSync(path.join(ROOT, "tools", "nat_ids.json"), "utf8"))); } catch (e) {} fs.mkdirSync(path.join(SITE, "data"), { recursive: true }); fs.writeFileSync(path.join(SITE, "data", "apiteams.json"), JSON.stringify(inv)); } catch (e) { console.warn("apiteams.json kunde inte byggas"); }
// sidan som länkarna i inloggningsmejlen leder till (site/account/): utan den kan ingen välja nytt lösenord, så ett fel stoppar bygget
require("child_process").execFileSync(process.execPath, [path.join(__dirname, "build-account.js")], { stdio: "inherit" });
// kalenderflöden per lag (site/cal/*.ics)
try { require("child_process").execFileSync(process.execPath, [path.join(__dirname, "build-cal.js")], { stdio: "inherit" }); } catch (e) { console.warn("kalenderflödena kunde inte byggas"); }
console.log(`site/index.html ${html.length} byte, AI ${aiOn ? "på" : "av"}, skript ok`);
