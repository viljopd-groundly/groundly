// Enkla, statiska sidor som Google kan hitta: en per klubb, arena, serie och land + sitemap.xml.
// Byggs vid varje publicering (efter nattens data), så kommande matcher och tabeller är färska.
//   site/klubb/<namn>/   site/arena/<namn>/   site/serie/<namn>/   site/land/<namn>/   site/klubbar/
// Sidorna finns på svenska och engelska (en/…) och länkar in i appen (?klubb=<id>, ?arena=<klubbens id>), som tar över för planering och loggning.
const fs = require("fs"), path = require("path");
const ROOT = path.resolve(__dirname, ".."), SITE = path.join(ROOT, "site");
const CFG = (() => { try { return JSON.parse(fs.readFileSync(path.join(ROOT, "config", "site.json"), "utf8")); } catch (e) { return {}; } })();
const BASE = String(process.env.SITE_URL || CFG.url || "https://groundly.football/").replace(/\/?$/, "/");
const { calFile } = require("./build-cal.js");
const DIRS = ["klubb", "arena", "serie", "land", "klubbar", "guide", "p", "en"];
for (const d of DIRS) fs.rmSync(path.join(SITE, d), { recursive: true, force: true });

// ---------- data ----------
const rows = require(path.join(ROOT, "src", "clubs.js"));
const C = {};
for (const r of rows) {
  if (/^nt-/.test(r[0]) || r[6] === "Landslag" || r[7] == null) continue; // landslag har egna vyer i appen
  C[r[0]] = { id: r[0], n: r[1], country: r[3], city: r[4], f: r[5], l: r[6], t: r[7], s: r[8], cap: r[9], nick: r[10] };
}
// damlag har klubbens stad; c.city är orten där arenan ligger och styr resvägen
const WPAR = require("../src/clubs_women.js").parents || {};
const homeCity = c => (C[WPAR[c.id]] || {}).city || c.city;
// "Hamilton (Skottland)" visas som "Hamilton" när landet ändå står bredvid
const ort = (x, t) => t(String(x.city || "").replace(" (" + x.country + ")", ""));
const arenaIn = (c, t) => c.s && c.city && homeCity(c) !== c.city && !c.s.includes(c.city) ? ` (${t(c.city)})` : "";
const read = f => { try { return JSON.parse(fs.readFileSync(path.join(SITE, "data", f), "utf8")); } catch (e) { return null; } };
const KOFIX = require("../src/kofix.js"), PREL = require("../src/prel.js"), allRows = (read("fixtures.json") || {}).rows || [];
const isPrel = PREL.prelim(allRows, PREL.together(allRows));
// r[7] = källans datum (matchens id i appen), r[8] = preliminär tid
const fixRow = r => { const k = r[2] && KOFIX[`${r[0]}|${r[1]}|${r[2]}`], q = r.slice(0, 7); q[7] = r[3]; q[8] = !k && isPrel(r); if (k) { q[2] = k; q[3] = k.slice(0, 10); } return q; };
// hela schemat, inte bara fixtures-next.json (45 dagar): i vinteruppehållet ligger nästa match längre fram än så
const fx = allRows.map(fixRow), past = allRows;
const ST = (read("standings.json") || {}).leagues || {};
const now = Date.now();
const upcoming = fx.filter(r => r[2] ? Date.parse(r[2]) > now - 2 * 36e5 : r[3] >= new Date().toISOString().slice(0, 10)).sort((a, b) => String(a[2] || a[3]).localeCompare(String(b[2] || b[3])));
const played = past.filter(r => r[4]).sort((a, b) => String(b[2] || b[3]).localeCompare(String(a[2] || a[3])));
const byTeam = {}, lastByTeam = {};
for (const r of upcoming) for (const id of [r[0], r[1]]) if (C[id]) (byTeam[id] = byTeam[id] || []).push(r);
for (const r of played) for (const id of [r[0], r[1]]) if (C[id]) { const a = (lastByTeam[id] = lastByTeam[id] || []); if (a.length < 5) a.push(r); }
// ---------- förra säsongen (arkivet) ----------
// Har den nya säsongen inte börjat visar klubb- och seriesidorna förra säsongens sluttabell och senaste resultat.
const AIX = (() => { try { return JSON.parse(fs.readFileSync(path.join(SITE, "archive", "index.json"), "utf8")); } catch (e) { return []; } })();
const ATEAMS = (() => { try { return JSON.parse(fs.readFileSync(path.join(SITE, "archive", "teams.json"), "utf8")); } catch (e) { return {}; } })();
const arcCache = {}, arcFile = k => k in arcCache ? arcCache[k] : (arcCache[k] = (() => { try { return JSON.parse(fs.readFileSync(path.join(SITE, "archive", k + ".json"), "utf8")); } catch (e) { return null; } })());
const started = l => { const s = ST[l]; return !!(s && (s.groups || []).some(g => g.rows.some(r => r[3] > 0))); };
const codeOf = {}; for (const r of AIX) if (!(r[1] in codeOf)) codeOf[r[1]] = r[0]; // nyaste säsongen ligger först per serie
const seasonLabel = l => { const r = AIX.find(x => x[0] === codeOf[l]), s = ST[l] && String(ST[l].season || ""); return r && s && r[2].startsWith(s) ? r[3] : s; };
// sluttabell ur arkivets matcher (3 p för vinst). Bara raka serier där alla lag spelat lika många matcher; slutspel och uppdelade serier hoppas över
// run = säsongen pågår men källans tabell är tom (t.ex. Zambia, Highland League): då räknas alla lag som spelat, utan krav på lika många matcher
// strecken för uppflyttning, kval och nedflyttning: samma regler som i appen (funktionerna hämtas ur src/template.html), platserna för färdigspelade säsonger ur archive/zones.json
const ZON = (() => { try { return JSON.parse(fs.readFileSync(path.join(SITE, "archive", "zones.json"), "utf8")); } catch (e) { return { d: [], z: {} }; } })();
const ZKOD = (() => { const T = fs.readFileSync(path.join(__dirname, "..", "src", "template.html"), "utf8"), ta = (a, b) => { const i = T.indexOf(a), j = T.indexOf(b, i); if (i < 0 || j < 0) throw new Error("Hittar inte " + a + " i mallen"); return T.slice(i, j); };
  return ta("function tblZone(", "// färdigspelade säsonger, och serier där källan inte") + "\n" + ta("function arcZones(", "function officialRowsHtml("); })();
const zonesFor = lang => new Function("$t", "lgT", "esc", "ZON", ZKOD + ";return{tblZones,tblLegendHtml,arcZones};")((k, a) => tr(lang, k).replace(/\{(\d)\}/g, (m, i) => a ? a[i] : m), v => tr(lang, v), esc, ZON);
const finals = {}, finalTable = (k, run) => k in finals ? finals[k] : (finals[k] = (() => { const d = arcFile(k); if (!d || d.tier === "CUP") return null;
  const ms = d.m.filter(m => m[4] != null && m[5] != null && !m[7] && !m[9]), cnt = d.t.map(() => 0); ms.forEach(m => { cnt[m[0]]++; cnt[m[1]]++; });
  const mx = Math.max(0, ...cnt), ok = i => run ? cnt[i] > 0 : cnt[i] >= mx * .5, T = d.t.map((t, i) => ({ i, id: t[1] || null, n: t[0], s: 0, gm: 0, im: 0, p: 0 }));
  for (const [h, a, , , gh, ga] of ms) { if (!ok(h) || !ok(a)) continue; const H = T[h], A = T[a]; H.s++; A.s++; H.gm += gh; H.im += ga; A.gm += ga; A.im += gh; if (gh > ga) H.p += 3; else if (gh < ga) A.p += 3; else { H.p++; A.p++; } }
  const L = T.filter(x => ok(x.i) && x.s).sort((a, b) => b.p - a.p || (b.gm - b.im) - (a.gm - a.im) || b.gm - a.gm || a.n.localeCompare(b.n, "sv"));
  if (L.length < 6 || !run && (L.some(x => x.s !== L[0].s) || L[0].s < 10)) return null;
  return { season: d.s, l: d.l, rows: L.map((x, k) => [x.id, x.n, k + 1, x.s, 0, 0, 0, x.gm, x.im, x.p]) }; })());
// serien senaste gången den spelades, resp. serien klubben spelade i då (HBK 2026: Allsvenskan, fast klubben nu ligger i Superettan)
const lastSeasonOf = l => AIX.filter(x => x[0] === codeOf[l]).map(x => x[0] + "/" + x[2]).find(k => { const d = arcFile(k); return d && d.m.some(m => m[4] != null); }) || null;
const running = l => { const r = AIX.find(x => x[0] === codeOf[l]), d = r && arcFile(r[0] + "/" + r[2]); return d && d.m.some(m => m[4] != null) && d.m.some(m => m[4] == null) ? r[0] + "/" + r[2] : null; };
const lastSeasonFor = id => (ATEAMS[id] || []).slice(0, 8).find(k => { const d = arcFile(k); if (!d || d.tier === "CUP") return false; const i = d.t.findIndex(t => t[1] === id); return i >= 0 && d.m.filter(m => (m[0] === i || m[1] === i) && m[4] != null).length >= 10; }) || null;
for (const c of Object.values(C)) if (c.l && ST[c.l] && !started(c.l)) { const k = lastSeasonFor(c.id), d = k && arcFile(k); if (!d) continue; const i = d.t.findIndex(t => t[1] === c.id), nm = j => d.t[j][1] && C[d.t[j][1]] ? d.t[j][1] : d.t[j][0];
  const seen = new Set((lastByTeam[c.id] || []).map(r => [r[0], r[1], r[3]].join("|")));
  const add = d.m.filter(m => (m[0] === i || m[1] === i) && m[4] != null && !m[9]).map(m => [nm(m[0]), nm(m[1]), null, m[2], m[4] + "–" + m[5], d.l]).filter(r => !seen.has([r[0], r[1], r[3]].join("|")));
  lastByTeam[c.id] = [...(lastByTeam[c.id] || []), ...add].sort((a, b) => String(b[3]).localeCompare(String(a[3]))).slice(0, 5); c.lastSeason = k; }
const logos = new Set((() => { try { return fs.readdirSync(path.join(SITE, "logos", "c")).filter(f => f.endsWith(".png")).map(f => f.slice(0, -4)); } catch (e) { return []; } })());
// damlaget i en klubb med herrlag visar klubbens märke (samma par som i appen: namn utan dam-ord + land)
const WL = new Set((() => { try { return require("../src/clubs_women.js").leagues.concat(require("../src/clubs_x26.js").wleagues || []); } catch (e) { return []; } })());
const crestOf = (() => { const nm = s => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9 ]+/g, " ").replace(/\b(dam|damer|women|ladies|femenino|femeni|feminine|feminines|frauen|femminile|wfc|lfc|kvinner)\b/g, " ").replace(/\s+/g, " ").trim();
  const men = new Map(), m = {}; for (const c of Object.values(C)) if (!WL.has(c.l)) { const k = nm(c.n) + "|" + c.country; if (!men.has(k)) men.set(k, c.id); }
  for (const c of Object.values(C)) if (WL.has(c.l)) { const p = men.get(nm(c.n) + "|" + c.country); if (p && logos.has(p)) m[c.id] = p; }
  return id => m[id] || id; })();

// ---------- hjälp ----------
const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const MAPCH = { "ø": "o", "æ": "ae", "å": "a", "ß": "ss", "ł": "l", "đ": "d", "ı": "i", "œ": "oe", "þ": "th", "ð": "d" };
const slug = s => String(s || "").toLowerCase().replace(/[øæåßłđıœþð]/g, c => MAPCH[c]).normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "x";
const uniq = () => { const used = new Set(); return (base, alt) => { let s = slug(base); if (used.has(s) && alt) s = slug(base + " " + alt); let k = s, i = 2; while (used.has(k)) k = s + "-" + i++; used.add(k); return k; }; };
const fmtKo = r => {
  if (!r[2]) return new Date(r[3] + "T12:00:00Z").toLocaleDateString("sv-SE", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
  const d = new Date(r[2]);
  return d.toLocaleDateString("sv-SE", { weekday: "short", day: "numeric", month: "short", timeZone: "Europe/Stockholm" }) + " " + d.toLocaleTimeString("sv-SE", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Stockholm" });
};
const tierTxt = t => t === 1 ? "högsta serien" : t ? `nivå ${t}` : "";
const nf = n => Number(n).toLocaleString("sv-SE");

// ---------- adresser ----------
const clubSlug = {}, arenaSlug = {}, leagueSlug = {}, countrySlug = {};
{ const u = uniq(); Object.values(C).sort((a, b) => (a.t || 9) - (b.t || 9)).forEach(c => clubSlug[c.id] = u(c.n, c.city === "Guadalajara (Spanien)" ? "Guadalajara" : c.city)); } // den spanska klubben behåller sin adress från innan staden fick landet i namnet
const arenas = {}; // nyckel: arena|stad
for (const c of Object.values(C)) if (c.s) { const k = slug(c.s) + "|" + slug(c.city); (arenas[k] = arenas[k] || { s: c.s, city: c.city, country: c.country, cap: c.cap, clubs: [] }).clubs.push(c); if (c.cap > (arenas[k].cap || 0)) arenas[k].cap = c.cap; }
{ const u = uniq(); Object.entries(arenas).sort((a, b) => (b[1].cap || 0) - (a[1].cap || 0)).forEach(([k, a]) => { arenaSlug[k] = u(a.s, a.city); a.slug = arenaSlug[k]; }); }
// bilden överst på arenasidorna, samma som på arenakortet i appen (src/arenabild.js): ett fåtal filer som alla sidor delar
const AB = require("../src/arenabild.js"), ABD = AB.delar(), GSLUG = Object.fromEntries(require("../src/guides.js").filter(g => ABD.stad[g.city]).map(g => [g.city, g.slug]));
{ const d = path.join(SITE, "p", "arena"); fs.mkdirSync(d, { recursive: true });
  AB.STORLEK.forEach((namn, k) => { for (const v of [0, 1]) fs.writeFileSync(path.join(d, namn + (v ? "-2" : "") + ".svg"), AB.bild(k, v, null, ABD)); for (const [ort, sl] of Object.entries(GSLUG)) fs.writeFileSync(path.join(d, sl + "-" + namn + ".svg"), AB.bild(k, 0, ort, ABD)); }); }
const arenaBild = a => { const namn = AB.STORLEK[AB.storlek(a.cap, Math.min(...a.clubs.map(c => c.t || 9)))]; return GSLUG[a.city] ? GSLUG[a.city] + "-" + namn : namn + (AB.vand(slug(a.s).slice(0, 80)) ? "-2" : ""); };
const arenaOf = c => c.s ? arenas[slug(c.s) + "|" + slug(c.city)] : null;
const leagues = {};
// klubbar som gått i konkurs eller bytt namn: serien står kvar på klubbsidan men de räknas inte till seriens lag
const GONE = new Set(["kifw", "iksuw", "lskw", "no-lysekloste"]);
for (const c of Object.values(C)) if (c.l && !GONE.has(c.id)) { const k = c.l; (leagues[k] = leagues[k] || { l: c.l, t: c.t, countries: {}, clubs: [] }).clubs.push(c); leagues[k].countries[c.country] = (leagues[k].countries[c.country] || 0) + 1; }
for (const L of Object.values(leagues)) L.country = Object.entries(L.countries).sort((a, b) => b[1] - a[1])[0][0];
{ const u = uniq(); Object.values(leagues).sort((a, b) => (a.t || 9) - (b.t || 9)).forEach(L => { L.slug = u(L.l, L.country); leagueSlug[L.l] = L.slug; }); }
const countries = {};
for (const c of Object.values(C)) (countries[c.country] = countries[c.country] || { n: c.country, clubs: 0, leagues: new Set() }).clubs++, countries[c.country].leagues.add(c.l);
{ const u = uniq(); Object.values(countries).forEach(k => { k.slug = u(k.n); countrySlug[k.n] = k.slug; }); }

// ---------- språk ----------
// Sidorna byggs på svenska (roten: klubb/, arena/, serie/, land/, klubbar/) och engelska (en/club/, en/stadium/, en/league/,
// en/country/, en/clubs/). Namn på länder, städer och serier översätts med appens engelska översättningar (src/i18n/en.json).
// Engelska sidor visar avsparkstiden i arenans lokala tid (samma tidszoner som appen); de svenska i svensk tid som förut.
const { EN, jsonOf, tr, enClub, trSlug } = require("./names-en.js");
const nfL = (v, lang) => Number(v).toLocaleString(lang === "en" ? "en-GB" : "sv-SE");
const TZC = jsonOf(/const TZ_COUNTRY=(\{.*?\});/), TZCITY = jsonOf(/const TZ_CITY=(\{.*?\});/);
const tzFor = id => { const c = C[id]; return (c && (TZCITY[c.city] || TZC[c.country])) || "UTC"; };
const DIR = { sv: { club: "klubb", arena: "arena", league: "serie", country: "land", all: "klubbar" }, en: { club: "en/club", arena: "en/stadium", league: "en/league", country: "en/country", all: "en/clubs" } };
// engelska adresser för serier och länder (klubbar och arenor har samma namn på båda språken)
const leagueSlugEn = {}, countrySlugEn = {};
{ const u = uniq(); Object.values(leagues).sort((a, b) => (a.t || 9) - (b.t || 9)).forEach(L => { leagueSlugEn[L.l] = u(trSlug(L.l), trSlug(L.country)); }); }
{ const u = uniq(); Object.values(countries).forEach(k => { countrySlugEn[k.n] = u(trSlug(k.n)); }); }
const SL = { sv: { league: leagueSlug, country: countrySlug }, en: { league: leagueSlugEn, country: countrySlugEn } };
// "in the USA", "in the Netherlands"
const the = k => /^(USA|Netherlands|United |Dominican Republic|Philippines|Gambia|Maldives|Central African|Seychelles|Bahamas|Comoros|DR Congo|US )|Islands$/.test(k) ? "the " + k : k;
const X = {
  sv: { locale: "sv-SE", ha: ["Hemma", "Borta"], prel: "prel. tid", og: "sv_SE", crumbs: "Brödsmulor", clubs: "Klubbar", open: "Öppna appen", contact: "Kontakt",
    foot1: "– planera fotbollsresor och logga matcherna du sett. Matchtider visas i svensk tid och kan ändras; kontrollera alltid hos klubben.",
    foot2: "Klubbmärken tillhör respektive klubb och visas bara för att identifiera lagen. Groundly har ingen koppling till klubbar, ligor eller förbund. Tyska avsparkstider delvis från OpenLigaDB (ODbL).",
    tier: t => t === 1 ? "högsta serien" : t ? `nivå ${t}` : "", table: "Tabell", final: "Sluttabell", team: "Lag", mp: "M", pts: "P", res: { W: "V", D: "O", L: "F" },
    clubDesc: (c, home, hk) => `${c.n} från ${homeCity(c) || c.country}${c.s ? ` spelar på ${c.s}${arenaIn(c, v => v)}` : ""}${c.l ? ` (${c.l})` : ""}.${home ? ` Nästa hemmamatch: ${hk} mot ${(C[home[1]] || {}).n || home[1]}.` : ""} Se arenan, kommande matcher och planera din fotbollsresa.`,
    f: { country: "Land", city: "Stad", league: "Serie", arena: "Arena", cap: "Publikkapacitet", founded: "Grundad", nick: "Smeknamn" },
    planTo: n => `Planera en resa till ${n}`, tix: "Biljetter hos klubben", cal: "Lägg till matcherna i kalendern", upcoming: "Kommande matcher", none: "Inga kommande matcher i schemat just nu.", latest: "Senaste resultat",
    clubTitle: n => `${n} – arena, matcher och resa | Groundly`,
    arenaDesc: (a, nk, next) => `${a.s} i ${a.city || a.country}${a.cap ? ` tar ${nf(a.cap)} åskådare` : ""}. Hemmaarena för ${a.clubs.map(c => c.n).join(" och ")}.${next ? ` Nästa match: ${nk}, ${(C[next[0]] || {}).n} mot ${(C[next[1]] || {}).n || next[1]}.` : ""} Planera din fotbollsresa med Groundly.`,
    seats: n => nf(n) + " platser", homeTeams: "Hemmalag", planHere: "Planera en resa hit", upcomingAt: s => `Kommande matcher på ${s}`, arenaTitle: (a, p) => `${a.s}, ${p} – matcher och resa | Groundly`,
    leagueDesc: (L, n, tb) => `${L.l} – ${L.country}${L.t ? `, ${X.sv.tier(L.t)}` : ""}. ${n} lag${tb ? ", tabell" : ""} och kommande matcher. Planera din fotbollsresa med Groundly.`,
    nTeams: n => `${n} lag`, teams: "Lagen", leagueTitle: l => `${l} – tabell, lag och matcher | Groundly`,
    football: k => `Fotboll i ${k}`, nClubsLeagues: (c, l) => `${c} klubbar · ${l} serier`, leagues: "Serier", biggest: "Största arenorna",
    countryTitle: k => `Fotboll i ${k} – serier, klubbar och arenor | Groundly`, countryDesc: k => `Alla serier, klubbar och arenor i ${k} på Groundly: tabeller, kommande matcher och resväg för din fotbollsresa.`,
    allTitle: "Klubbar, arenor och serier i hela världen | Groundly", allDesc: (c, a, l) => `${c} klubbar och ${a} arenor i ${l} länder – med kommande matcher, tabeller och resväg.`,
    allH1: "Klubbar och arenor", allSub: (c, a, l) => `${c} klubbar · ${a} arenor · ${l} länder`, nClubs: n => n === 1 ? "1 klubb" : `${n} klubbar` },
  en: { locale: "en-GB", ha: ["Home", "Away"], prel: "time TBC", og: "en_GB", crumbs: "Breadcrumbs", clubs: "Clubs", open: "Open the app", contact: "Contact",
    foot1: "– plan football trips and log the matches you've been to. Kick-off times are local time at the stadium and can change; always check with the club.",
    foot2: "Club crests belong to each club and are shown only to identify the teams. Groundly has no connection to clubs, leagues or associations. German kick-off times partly from OpenLigaDB (ODbL).",
    tier: t => t === 1 ? "top flight" : t ? `tier ${t}` : "", table: "Table", final: "Final table", team: "Team", mp: "P", pts: "Pts", res: { W: "W", D: "D", L: "L" },
    clubDesc: (c, home, hk) => `${c.n} from ${tr("en", homeCity(c)) || tr("en", c.country)}${c.s ? ` play at ${c.s}${arenaIn(c, v => tr("en", v))}` : ""}${c.l ? ` (${tr("en", c.l)})` : ""}.${home ? ` Next home match: ${hk} against ${(C[home[1]] || {}).n || home[1]}.` : ""} See the stadium, upcoming fixtures and plan your football trip.`,
    f: { country: "Country", city: "City", league: "League", arena: "Stadium", cap: "Capacity", founded: "Founded", nick: "Nickname" },
    planTo: n => `Plan a trip to ${n}`, tix: "Tickets from the club", cal: "Add fixtures to your calendar", upcoming: "Upcoming fixtures", none: "No upcoming fixtures in the schedule right now.", latest: "Latest results",
    clubTitle: n => `${n} – stadium, fixtures and travel | Groundly`,
    arenaDesc: (a, nk, next) => `${a.s} in ${tr("en", a.city) || tr("en", a.country)}${a.cap ? ` holds ${nfL(a.cap, "en")} spectators` : ""}. Home ground of ${a.clubs.map(c => c.n).join(" and ")}.${next ? ` Next match: ${nk}, ${(C[next[0]] || {}).n} v ${(C[next[1]] || {}).n || next[1]}.` : ""} Plan your football trip with Groundly.`,
    seats: n => nfL(n, "en") + " seats", homeTeams: "Home teams", planHere: "Plan a trip here", upcomingAt: s => `Upcoming fixtures at ${s}`, arenaTitle: (a, p) => `${a.s}, ${p} – fixtures and travel | Groundly`,
    leagueDesc: (L, n, tb) => `${tr("en", L.l)} – ${tr("en", L.country)}${L.t ? `, ${X.en.tier(L.t)}` : ""}. ${n} teams${tb ? ", table" : ""} and upcoming fixtures. Plan your football trip with Groundly.`,
    nTeams: n => `${n} teams`, teams: "Teams", leagueTitle: l => `${l} – table, teams and fixtures | Groundly`,
    football: k => `Football in ${the(k)}`, nClubsLeagues: (c, l) => `${c} clubs · ${l} leagues`, leagues: "Leagues", biggest: "Biggest stadiums",
    countryTitle: k => `Football in ${the(k)} – leagues, clubs and stadiums | Groundly`, countryDesc: k => `All leagues, clubs and stadiums in ${the(k)} on Groundly: tables, upcoming fixtures and directions for your football trip.`,
    allTitle: "Clubs, stadiums and leagues around the world | Groundly", allDesc: (c, a, l) => `${c} clubs and ${a} stadiums in ${l} countries – with upcoming fixtures, tables and directions.`,
    allH1: "Clubs and stadiums", allSub: (c, a, l) => `${c} clubs · ${a} stadiums · ${l} countries`, nClubs: n => n === 1 ? "1 club" : `${n} clubs` },
};
const fmtKoL = (r, lang) => {
  if (lang === "sv") return fmtKo(r);
  if (!r[2]) return new Date(r[3] + "T12:00:00Z").toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
  const d = new Date(r[2]), tz = tzFor(r[0]);
  return d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: tz }) + " " + d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: tz });
};

// ---------- sidmall ----------
const TIX = require("../src/tix.js"); // klubbarnas egna biljettsidor
const HASG = require("../src/guides.js").some(g => !g.draft);
// alt: samma sida på det andra språket (hreflang), så att Google visar rätt språk
const page = (lang, dir, alt, title, desc, body, { ld = null, crumbs = [], cls = "", img = null, noindex = false, open = "" } = {}) => {
  const x = X[lang], depth = dir.split("/").filter(Boolean).length, up = "../".repeat(depth), url = BASE + dir + (dir ? "/" : "");
  const svUrl = BASE + (lang === "sv" ? dir : alt) + "/", enUrl = BASE + (lang === "en" ? dir : alt) + "/";
  const cr = crumbs.length ? `<nav class="crumbs" aria-label="${x.crumbs}"><a href="${up}${DIR[lang].all}/">${x.clubs}</a>${crumbs.map(([t, h]) => ` › ${h ? `<a href="${up}${h}">${esc(t)}</a>` : esc(t)}`).join("")}</nav>` : "";
  return `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title><meta name="description" content="${esc(desc)}"><link rel="canonical" href="${esc(url)}">${noindex ? `<meta name="robots" content="noindex">` : ""}
${alt ? `<link rel="alternate" hreflang="sv" href="${esc(svUrl)}"><link rel="alternate" hreflang="en" href="${esc(enUrl)}"><link rel="alternate" hreflang="x-default" href="${esc(enUrl)}">\n` : ""}<meta property="og:type" content="website"><meta property="og:site_name" content="Groundly"><meta property="og:locale" content="${x.og}">
<meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}"><meta property="og:url" content="${esc(url)}">
<meta property="og:image" content="${BASE}${img || "og.png?v=3"}"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta name="twitter:card" content="summary_large_image">
<meta name="theme-color" content="#173d2b"><script>/* samma utseende som i appen: ljust, eller mörkt om man valt Biljetten */try{if(localStorage.getItem("fk-look")==="ticket"){document.documentElement.dataset.theme="dark";document.querySelector("meta[name=theme-color]").content="#0b1224"}}catch(e){}</script><link rel="icon" href="${up}favicon.ico" sizes="16x16 32x32 48x48"><link rel="icon" type="image/png" sizes="96x96" href="${up}favicon-96.png"><link rel="apple-touch-icon" href="${up}apple-touch-icon.png"><link rel="stylesheet" href="${up}p/style.css">${cls === "guide" ? `<link rel="stylesheet" href="${up}p/guide.css">` : ""}
${ld ? `<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, "\\u003c")}</script>` : ""}</head><body${cls ? ` class="${cls}"` : ""}>
<script>/* ett klubbmärke som inte kom fram (dålig täckning): försök igen två gånger, visa annars klubbens första bokstav */document.addEventListener("error",function(e){var i=e.target;if(!i||i.tagName!=="IMG"||!i.classList.contains("crest"))return;var n=+(i.dataset.r||0);if(n<2){i.dataset.r=n+1;setTimeout(function(){i.loading="eager";i.src=i.src.split("?")[0]+"?r="+(n+1)},n?4000:1000);return}var s=document.createElement("span"),x=i.nextSibling,w=i.getAttribute("width")+"px";s.className="crest ini";s.style.width=s.style.height=w;s.textContent=((x&&x.textContent||"").trim().charAt(0)||"?").toUpperCase();i.replaceWith(s)},true)</script>
<script>/* redan i appen (hemskärmen, eller hit från appen i samma flik): ingen "Öppna appen" */(function(){var a=matchMedia("(display-mode: standalone)").matches||navigator.standalone===true;try{var r=document.referrer;if(r&&new URL(r).href.split(/[?#]/)[0]===new URL("${up}",location.href).href.split(/[?#]/)[0])sessionStorage.setItem("gl-inapp","1");a=a||sessionStorage.getItem("gl-inapp")==="1"}catch(e){}if(a)document.documentElement.classList.add("inapp")})();</script>
<header class="top"><a class="back"${cls === "guide" ? "" : " hidden"} href="${up}${cls === "guide" ? "?go=inspiration" : ""}" aria-label="${lang === "en" ? "Back" : "Tillbaka"}"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 12H5M11 6l-6 6 6 6"/></svg></a><a class="brand" href="${up}${lang === "en" ? "?lang=en" : ""}"><img src="${up}icon-192.png" width="32" height="32" alt=""><span><b>Ground</b>ly</span></a><span class="hd">${alt ? `<a class="lang" href="${up}${lang === "sv" ? alt : alt}/" hreflang="${lang === "sv" ? "en" : "sv"}" lang="${lang === "sv" ? "en" : "sv"}">${lang === "sv" ? "English" : "Svenska"}</a>` : ""}<a class="btn oapp" href="${up}${open ? `?${open}${lang === "en" ? "&lang=en" : ""}` : lang === "en" ? "?lang=en" : ""}">${x.open}</a></span></header>
<main>${cr}${body}</main>
<footer><p><a href="${up}">Groundly</a> ${cls === "guide" ? x.foot1.replace("svensk tid", "arenans lokala tid") : x.foot1}${HASG ? ` <a href="${up}${lang === "en" ? "en/guide/" : "guide/"}">${lang === "en" ? "Football guides" : "Fotbollsguider"}</a>` : ""}</p>
<p>${x.foot2}</p>
<p>${x.contact}: <a href="mailto:contact@groundly.football">contact@groundly.football</a></p></footer>
<script>/* tillbaka: från en annan Groundly-sida går pilen ett steg bakåt, annars till appen (hemskärmsappen har ingen egen bakåtknapp) */(function(){var b=document.querySelector(".back"),r=document.referrer,root=new URL(b.getAttribute("href"),location.href);root.search="";if(location.hash==="#hem")b.href=root.href+"?go=hem";if(document.documentElement.classList.contains("inapp"))b.hidden=false;if(!r||r.indexOf(root.href)!==0)return;b.hidden=false;if(new URL(r).pathname!==root.pathname)b.addEventListener("click",function(e){if(history.length>1){e.preventDefault();history.back();}});})();</script>
${lang === "en" ? `<script>/* har man redan valt språk i appen behålls det när man går in i den */try{if(localStorage.getItem("fk-lang"))document.querySelectorAll('a[href*="lang=en"]').forEach(function(a){a.href=a.getAttribute("href").replace(/([?&])lang=en&?/,"$1").replace(/[?&]$/,"")})}catch(e){}</script>` : ""}<script>/* kom besökaren via en märkt länk (?src=club m.fl.) följer märkningen med in i appen, så att statistiken ser varifrån */(function(){var s=new URLSearchParams(location.search).get("src");if(!s||!/^[a-z]{1,12}$/.test(s))return;document.querySelectorAll('a[href*="?klubb="],a[href*="?arena="],a[href*="?resa="]').forEach(function(a){a.href+="&src="+s;});})();</script></body></html>`;
};
// "Läs guiden till …" på svenska klubb- och arenasidor i guidens stad
const GUIDE = {}; for (const g of require("../src/guides.js")) if (!g.draft) for (const id of [...Object.keys(g.main), ...g.small, ...Object.keys(g.near || {}), ...(g.also || [])]) GUIDE[id] = g;
const GEN = require("../src/guides_en.js");
const guideLine = (lang, ids, up) => { const g = ids.map(i => GUIDE[i]).find(Boolean); if (g && lang === "en") return GEN[g.slug] ? `<p class="gline"><a href="${up}en/guide/${g.slug}/">Read the football guide to ${esc(GEN[g.slug].name || g.city)}</a><span class="meta">Inspiration, how to get there and weekends with several matches</span></p>` : ""; return g ? `<p class="gline"><a href="${up}guide/${g.slug}/">Läs fotbollsguiden till ${esc(g.name || g.city)}</a><span class="meta">Inspiration, resväg och helger med flera matcher</span></p>` : ""; };
const out = [];
const write = (dir, html, prio = 0.5, hidden = false) => { const d = path.join(SITE, dir); fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(path.join(d, "index.html"), html); if (!hidden) out.push([dir + "/", prio]); };
const COL = require("../src/colors.js"); // samma färger som appens brickor när märket saknas
const crestImg = (id0, up, sz = 28) => { const id = crestOf(id0); return logos.has(id) ? `<img class="crest" src="${up}logos/c/${encodeURIComponent(id)}.png" width="${sz}" height="${sz}" alt="" loading="lazy">` : `<span class="crest ini" style="width:${sz}px;height:${sz}px${COL[id] ? `;background:${COL[id][0]};color:${COL[id][1]};box-shadow:inset 0 0 0 1px #0003` : ""}">${esc((C[id] ? C[id].n : String(id0 || "?")).replace(/[^A-Za-zÅÄÖåäö0-9 ]/g, "").split(" ").filter(Boolean).slice(0, 2).map(w => w[0]).join("").toUpperCase())}</span>`; };

for (const lang of ["sv", "en"]) {
if (lang === "en") for (const c of Object.values(C)) { c.n0 = c.n; c.n = enClub(c.n); }
const x = X[lang], D = DIR[lang], other = lang === "sv" ? "en" : "sv", OD = DIR[other], t = v => tr(lang, v);
const lSlug = SL[lang].league, cSlug = SL[lang].country;
const app = (up, id) => `${up}?klubb=${encodeURIComponent(id)}${lang === "en" ? "&lang=en" : ""}`; // engelska sidor öppnar appen på engelska
// "Planera en resa": reseplaneraren med klubbens nästa hemmamatch vald, dagen före till dagen efter. Utan hemmamatch: staden två veckor framåt
const GEOC = require("../src/geo.js"), dayPlus = (d, n) => new Date(Date.parse(d + "T12:00:00Z") + n * 864e5).toISOString().slice(0, 10);
const planApp = (up, id, r) => { const c = C[r ? r[0] : id]; if (!c || !c.city || !GEOC[c.city]) return app(up, id); const t0 = new Date().toISOString().slice(0, 10);
  const p = r ? [c.city, dayPlus(r[3], -1), dayPlus(r[3], 1), 50, `of-${r[7]}-${r[0]}-${r[1]}`] : [c.city, t0, dayPlus(t0, 13), 50, ""];
  return `${up}?resa=${encodeURIComponent(p.join("|"))}&till=${encodeURIComponent(c.id)}${lang === "en" ? "&lang=en" : ""}`; };
const clubLink = (id, up) => C[id] ? `<a href="${up}${D.club}/${clubSlug[id]}/">${esc(C[id].n)}</a>` : esc(id);
const matchList = (list, up, me) => `<ul class="ml">${list.map(r => {
  const home = r[0] === me, opp = home ? r[1] : r[0], o = C[opp];
  return `<li><span class="when">${esc(fmtKoL(r, lang))}${me ? " · " + x.ha[home ? 0 : 1] : ""}</span><span class="who">${me ? `<span class="lag">${crestImg(opp, up, 22)}${o ? clubLink(opp, up) : esc(opp)}</span>` : `<span class="lag">${crestImg(r[0], up, 22)}${clubLink(r[0], up)}</span><i class="mot">–</i><span class="lag">${crestImg(r[1], up, 22)}${clubLink(r[1], up)}</span>`}</span><span class="meta">${esc(t(r[5]) || "")}${r[4] ? " · " + esc(r[4]) : ""}${r[8] ? " · " + x.prel : ""}</span></li>`;
}).join("")}</ul>`;
const resList = (list, up, me) => `<ul class="ml">${list.map(r => { const [gh, ga] = String(r[4]).split(/[–-]/).map(Number); const home = r[0] === me, opp = home ? r[1] : r[0]; const my = home ? gh : ga, th = home ? ga : gh; const res = my > th ? x.res.W : my < th ? x.res.L : x.res.D, rc = my > th ? "V" : my < th ? "F" : "O";
  return `<li><span class="when">${esc(new Date((r[3] || "") + "T12:00:00Z").toLocaleDateString(x.locale, { day: "numeric", month: "short", timeZone: "UTC" }))} · ${x.ha[home ? 0 : 1]}</span><span class="who"><span class="lag">${crestImg(opp, up, 22)}${clubLink(opp, up)}</span></span><span class="res r${rc}" title="${res}">${esc(r[4])}</span></li>`; }).join("")}</ul>`;
const { tblZones, tblLegendHtml, arcZones } = zonesFor(lang);
const tblHtml = (rows, up, zs = []) => `<table class="tbl"><thead><tr><th>#</th><th class="l">${x.team}</th><th>${x.mp}</th><th>+/-</th><th>${x.pts}</th></tr></thead><tbody>${rows.map((r, i) => `<tr${i && ((zs[i] || {}).l || "") !== ((zs[i - 1] || {}).l || "") ? ' class="zl"' : ""}><td>${r[2]}</td><td class="l"><span>${C[r[0]] ? crestImg(r[0], up, 18) + clubLink(r[0], up) : esc(r[1])}</span></td><td>${r[3]}</td><td>${r[7] - r[8] > 0 ? "+" : ""}${r[7] - r[8]}</td><td><b>${r[9] == null ? "–" : r[9]}</b></td></tr>`).join("")}</tbody></table>${tblLegendHtml(zs)}`;
const zFin = (k, f) => { const [kod, sas] = k.split("/"); return arcZones(kod, sas, f.rows.length, +arcFile(k).tier || null) || []; };
const zOff = (lname, g, s) => { const T = (leagues[lname] || {}).t, z = tblZones(g, T).map(q => q && q.k === "oth" ? null : q); if (z.some(Boolean) || s.groups.length > 1) return z; const r = AIX.find(q => q[0] === codeOf[lname] && q[2].startsWith(String(s.season))); return r && arcZones(codeOf[lname], r[2], g.rows.length, T) || z; };
const table = (lname, up, last) => { const s = ST[lname];
  if (!started(lname)) { const run = running(lname), g = run && finalTable(run, true); if (run) return g ? `<h2>${x.table} <small>${esc(g.season)}</small></h2>${tblHtml(g.rows, up, zFin(run, g))}` : "";
    const f = last && finalTable(last); return f ? `<h2>${x.final}${f.l !== lname || last !== lastSeasonOf(lname) ? " " + esc(t(f.l)) : ""} <small>${esc(f.season)}</small></h2>${tblHtml(f.rows, up, zFin(last, f))}` : ""; }
  return s.groups.slice(0, 3).map(g => `<h2>${x.table}${s.groups.length > 1 && g.name ? " – " + esc(g.name) : ""} ${s.season ? `<small>${esc(seasonLabel(lname))}</small>` : ""}</h2>${tblHtml(g.rows, up, zOff(lname, g, s))}`).join(""); };
const ctryLink = (n, up) => countries[n] ? `<a href="${up}${D.country}/${cSlug[n]}/">${esc(t(n))}</a>` : esc(t(n));

// ---------- klubbsidor ----------
for (const c of Object.values(C)) {
  const dir = D.club + "/" + clubSlug[c.id], alt = OD.club + "/" + clubSlug[c.id], up = "../".repeat(dir.split("/").length), a = arenaOf(c), L = leagues[c.l];
  const next = (byTeam[c.id] || []).slice(0, 8), home = (byTeam[c.id] || []).find(r => r[0] === c.id), last = lastByTeam[c.id] || [];
  const desc = x.clubDesc(c, home, home ? fmtKoL(home, lang) : "");
  const facts = [[x.f.country, ctryLink(c.country, up)], [x.f.city, esc(ort({ city: homeCity(c), country: c.country }, t))], [x.f.league, L ? `<a href="${up}${D.league}/${lSlug[c.l]}/">${esc(t(c.l))}</a>${c.t ? ` <span class="meta">(${x.tier(c.t)})</span>` : ""}` : esc(t(c.l) || "")],
    [x.f.arena, a ? `<a href="${up}${D.arena}/${a.slug}/">${esc(c.s)}</a>${esc(arenaIn(c, t))}` : esc((c.s || "") + arenaIn(c, t))], [x.f.cap, c.cap ? nfL(c.cap, lang) : ""], [x.f.founded, c.f || ""], [x.f.nick, esc(lang === "en" && EN[c.nick + "|smeknamn"] || c.nick || "")]].filter(v => v[1]);
  const body = `<section class="hero">${crestImg(c.id, up, 64)}<div><h1>${esc(c.n)}</h1><p class="sub">${esc([ort({ city: homeCity(c), country: c.country }, t), t(c.country)].filter(Boolean).join(", "))}${c.l ? " · " + esc(t(c.l)) : ""}</p></div></section>
<dl class="facts">${facts.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join("")}</dl>
<p class="cta"><a class="btn big" rel="nofollow" href="${planApp(up, c.id, home)}">${esc(x.planTo(c.n))}</a>${TIX[c.id] ? ` <a class="btn ghost" href="${esc(TIX[c.id])}" target="_blank" rel="noopener">${x.tix}</a>` : ""}${byTeam[c.id] ? ` <a class="btn ghost" href="webcal://${BASE.replace(/^https?:\/\//, "")}cal/${lang === "en" ? "en/" : ""}${calFile(c.id)}">${x.cal}</a>` : ""}</p>${guideLine(lang, [c.id], up)}
${next.length ? `<h2>${x.upcoming}</h2>${matchList(next, up, c.id)}` : `<p class="meta">${x.none}</p>`}
${last.length ? `<h2>${x.latest}</h2>${resList(last, up, c.id)}` : ""}
${c.l && ST[c.l] ? table(c.l, up, c.lastSeason) : ""}`;
  const ld = { "@context": "https://schema.org", "@type": "SportsTeam", name: c.n, sport: "Soccer", url: BASE + dir + "/", ...(c.f ? { foundingDate: String(c.f) } : {}), ...(logos.has(c.id) ? { logo: BASE + "logos/c/" + encodeURIComponent(c.id) + ".png" } : {}),
    ...(c.s ? { location: { "@type": "StadiumOrArena", name: c.s, address: { "@type": "PostalAddress", addressLocality: ort(c, t), addressCountry: t(c.country) }, ...(c.cap ? { maximumAttendeeCapacity: c.cap } : {}) } } : {}),
    ...(c.l ? { memberOf: { "@type": "SportsOrganization", name: t(c.l) } } : {}) };
  write(dir, page(lang, dir, alt, x.clubTitle(c.n), desc, body, { ld, open: "klubb=" + encodeURIComponent(c.id), crumbs: [[t(c.country), countries[c.country] ? `${D.country}/${cSlug[c.country]}/` : ""], ...(L ? [[t(c.l), `${D.league}/${lSlug[c.l]}/`]] : []), [c.n]] }), (c.t === 1 ? 0.8 : c.t === 2 ? 0.7 : 0.5) - (lang === "en" ? 0.1 : 0));
}
// klubbar som bytt namn: den gamla adressen skickar vidare
for (const [old, id] of [["if-sylvia", "sylvia"]]) if (C[id] && clubSlug[id] !== old) { const d = path.join(SITE, D.club, old); fs.mkdirSync(d, { recursive: true });
  fs.writeFileSync(path.join(d, "index.html"), `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><title>${esc(C[id].n)}</title><meta name="robots" content="noindex"><link rel="canonical" href="${BASE}${D.club}/${clubSlug[id]}/"><meta http-equiv="refresh" content="0; url=../${clubSlug[id]}/"></head><body><a href="../${clubSlug[id]}/">${esc(C[id].n)}</a></body></html>`); }
// ---------- arenasidor ----------
for (const a of Object.values(arenas)) {
  const dir = D.arena + "/" + a.slug, alt = OD.arena + "/" + a.slug, up = "../".repeat(dir.split("/").length), ids = new Set(a.clubs.map(c => c.id));
  const next = upcoming.filter(r => ids.has(r[0])).slice(0, 10);
  const desc = x.arenaDesc(a, next.length ? fmtKoL(next[0], lang) : "", next[0]);
  const body = `<img class="apic" src="${up}p/arena/${arenaBild(a)}.svg" width="1400" height="250" alt=""><section class="hero"><div><h1>${esc(a.s)}</h1><p class="sub">${esc([ort(a, t), t(a.country)].filter(Boolean).join(", "))}${a.cap ? " · " + x.seats(a.cap) : ""}</p></div></section>
<h2>${x.homeTeams}</h2><ul class="clubs">${a.clubs.map(c => `<li>${crestImg(c.id, up, 28)}<a href="${up}${D.club}/${clubSlug[c.id]}/">${esc(c.n)}</a> <span class="meta">${esc(t(c.l) || "")}</span></li>`).join("")}</ul>
<p class="cta"><a class="btn big" rel="nofollow" href="${planApp(up, a.clubs[0].id, next[0])}">${x.planHere}</a></p>${guideLine(lang, a.clubs.map(c => c.id), up)}
${next.length ? `<h2>${esc(x.upcomingAt(a.s))}</h2>${matchList(next, up, null)}` : `<p class="meta">${x.none}</p>`}`;
  const ld = { "@context": "https://schema.org", "@type": "StadiumOrArena", name: a.s, url: BASE + dir + "/", address: { "@type": "PostalAddress", addressLocality: ort(a, t), addressCountry: t(a.country) }, ...(a.cap ? { maximumAttendeeCapacity: a.cap } : {}) };
  write(dir, page(lang, dir, alt, x.arenaTitle(a, ort(a, t) || t(a.country)), desc, body, { ld, open: "arena=" + encodeURIComponent(a.clubs[0].id), crumbs: [[t(a.country), countries[a.country] ? `${D.country}/${cSlug[a.country]}/` : ""], [a.s]] }), ((a.cap || 0) > 20000 ? 0.7 : 0.5) - (lang === "en" ? 0.1 : 0));
}
// ---------- seriesidor ----------
for (const L of Object.values(leagues)) {
  const dir = D.league + "/" + lSlug[L.l], alt = OD.league + "/" + SL[other].league[L.l], up = "../".repeat(dir.split("/").length), ids = new Set(L.clubs.map(c => c.id));
  // seriens egna matcher; bara om schemat saknar dem visas andra matcher mellan seriens lag (cup, slutspel under annat namn)
  const own = upcoming.filter(r => r[5] === L.l), next = (own.length ? own : upcoming.filter(r => ids.has(r[0]) && ids.has(r[1]))).slice(0, 12);
  const body = `<section class="hero"><div class="pin">🏆</div><div><h1>${esc(t(L.l))}</h1><p class="sub">${esc(t(L.country))}${L.t ? " · " + x.tier(L.t) : ""} · ${x.nTeams(L.clubs.length)}</p></div></section>
${ST[L.l] ? table(L.l, up, lastSeasonOf(L.l)) : ""}
${next.length ? `<h2>${x.upcoming}</h2>${matchList(next, up, null)}` : ""}
<h2>${x.teams}</h2><ul class="clubs">${L.clubs.slice().sort((a, b) => a.n.localeCompare(b.n, "sv")).map(c => `<li>${crestImg(c.id, up, 24)}<a href="${up}${D.club}/${clubSlug[c.id]}/">${esc(c.n)}</a> <span class="meta">${esc(t(homeCity(c)) || "")}</span></li>`).join("")}</ul>`;
  write(dir, page(lang, dir, alt, x.leagueTitle(t(L.l)), x.leagueDesc(L, L.clubs.length, !!ST[L.l]), body, { crumbs: [[t(L.country), countries[L.country] ? `${D.country}/${cSlug[L.country]}/` : ""], [t(L.l)]] }), (L.t === 1 ? 0.8 : 0.6) - (lang === "en" ? 0.1 : 0));
}
// ---------- landsidor + översikt ----------
for (const k of Object.values(countries)) {
  const dir = D.country + "/" + cSlug[k.n], alt = OD.country + "/" + SL[other].country[k.n], up = "../".repeat(dir.split("/").length);
  // serier där bara någon enstaka klubb finns med (t.ex. Division 1 dam) tas inte med i listan, om landet har större serier
  const la = [...k.leagues].filter(Boolean).map(l => leagues[l]).filter(L => L && L.country === k.n), lb = la.filter(L => L.clubs.length > 3), ls = (lb.length ? lb : la).sort((a, b) => (a.t || 9) - (b.t || 9) || a.l.localeCompare(b.l, "sv"));
  const ar = Object.values(arenas).filter(a => a.country === k.n).sort((a, b) => (b.cap || 0) - (a.cap || 0)).slice(0, 12);
  const body = `<section class="hero"><div class="pin">⚽</div><div><h1>${esc(x.football(t(k.n)))}</h1><p class="sub">${x.nClubsLeagues(k.clubs, ls.length)}</p></div></section>
<h2>${x.leagues}</h2><ul class="clubs">${ls.map(L => `<li><a href="${up}${D.league}/${lSlug[L.l]}/">${esc(t(L.l))}</a> <span class="meta">${x.tier(L.t)} · ${x.nTeams(L.clubs.length)}</span></li>`).join("")}</ul>
${ar.length ? `<h2>${x.biggest}</h2><ul class="clubs">${ar.map(a => `<li><a href="${up}${D.arena}/${a.slug}/">${esc(a.s)}</a> <span class="meta">${esc(ort(a, t) || "")}${a.cap ? " · " + nfL(a.cap, lang) : ""}</span></li>`).join("")}</ul>` : ""}`;
  write(dir, page(lang, dir, alt, x.countryTitle(t(k.n)), x.countryDesc(t(k.n)), body, { crumbs: [[t(k.n)]] }), 0.6 - (lang === "en" ? 0.1 : 0));
}
{
  const dir = D.all, alt = OD.all, up = "../".repeat(dir.split("/").length), list = Object.values(countries).sort((a, b) => b.clubs - a.clubs);
  const nc = nfL(Object.keys(C).length, lang), na = nfL(Object.keys(arenas).length, lang);
  write(dir, page(lang, dir, alt, x.allTitle, x.allDesc(nc, na, list.length),
    `<h1>${x.allH1}</h1><p class="sub">${x.allSub(nc, na, list.length)}</p><ul class="clubs cols">${list.map(k => `<li><a href="${up}${D.country}/${cSlug[k.n]}/">${esc(t(k.n))}</a> <span class="meta">${x.nClubs(k.clubs)}</span></li>`).join("")}</ul>`), 0.7 - (lang === "en" ? 0.1 : 0));
}
// sidan som visas när en adress inte finns (GitHub Pages: 404.html). <base> gör att länkarna fungerar oavsett var man hamnat
if (lang === "sv") {
  const nf = (h, sub, a) => `<h1>${h}</h1><p class="sub">${sub}</p><p class="cta">${a.map(([u, n], i) => `<a class="btn ${i ? "ghost" : "big"}" href="${u}">${n}</a>`).join("")}</p>`;
  const b = `<div id="nf-sv">${nf("Offside!", "Sidan finns inte, eller så har den flyttat.", [["./", "Öppna appen"], ["klubbar/", "Klubbar och arenor"], ...(HASG ? [["guide/", "Fotbollsguider"]] : [])])}</div><div id="nf-en" lang="en" hidden>${nf("Offside!", "This page doesn't exist, or it has moved.", [["./?lang=en", "Open the app"], ["en/clubs/", "Clubs and stadiums"], ...(HASG ? [["en/guide/", "Football guides"]] : [])])}</div>
<script>if(location.pathname.indexOf("/en/")===0||!/^(sv|nb|nn|no|da)/i.test(navigator.language||"sv")){document.getElementById("nf-en").hidden=false;document.getElementById("nf-sv").hidden=true}</script>`;
  fs.writeFileSync(path.join(SITE, "404.html"), page("sv", "", null, "Sidan finns inte | Groundly", "Sidan finns inte, eller så har den flyttat.", b, { noindex: true }).replace('<meta charset="utf-8">', '<meta charset="utf-8"><base href="/">').replace(/<link rel="canonical"[^>]*>/, ""));
}
// arenor som bytt namn (src/renamed.js): den gamla adressen skickar vidare till den nya och tas inte med i sitemap
for (const [old, now] of Object.entries(require(path.join(__dirname, "..", "src", "renamed.js")))) {
  for (const a of Object.values(arenas).filter(y => y.s === now)) {
    const os = slug(old); if (!os || os === a.slug || Object.values(arenas).some(y => y.slug === os)) continue;
    const d = path.join(SITE, D.arena, os); fs.mkdirSync(d, { recursive: true });
    fs.writeFileSync(path.join(d, "index.html"), `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><title>${esc(now)}</title><meta name="robots" content="noindex"><link rel="canonical" href="${BASE}${D.arena}/${a.slug}/"><meta http-equiv="refresh" content="0; url=../${a.slug}/"></head><body><a href="../${a.slug}/">${esc(now)}</a></body></html>`);
  }
}
// klubbar vars namn var fel eller har ändrats: samma sak, gammal adress -> klubbens id
for (const [os, id] of Object.entries({ "motala-aik-fk": "motala" })) { const c = C[id], ny = clubSlug[id]; if (!c || !ny || os === ny) continue;
  const d = path.join(SITE, D.club, os); fs.mkdirSync(d, { recursive: true });
  fs.writeFileSync(path.join(d, "index.html"), `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><title>${esc(c.n)}</title><meta name="robots" content="noindex"><link rel="canonical" href="${BASE}${D.club}/${ny}/"><meta http-equiv="refresh" content="0; url=../${ny}/"></head><body><a href="../${ny}/">${esc(c.n)}</a></body></html>`); }
}
for (const c of Object.values(C)) c.n = c.n0; // guiderna sköter sina egna namn
// ---------- stil, sitemap, robots ----------
fs.mkdirSync(path.join(SITE, "p"), { recursive: true });
fs.writeFileSync(path.join(SITE, "p", "style.css"), `@font-face{font-family:BS;src:url(../fonts/BigShoulders.woff) format("woff");font-display:swap}
@font-face{font-family:PS;src:url(../fonts/PublicSans.woff) format("woff");font-display:swap}
:root{--bg:#eff3ee;--surface:#fff;--line:#d3dfd6;--fg:#10231a;--muted:#566b5e;--accent:#1d6b3b;--btn:#1f7a45;--btnfg:#fff;--top:#173d2b;--topline:#173d2b;--sub:#47594e;--hair:#cddbd1;--tk:#fff;--tkline:#c3d6c9;color-scheme:light}
:root[data-theme="dark"]{--bg:#0b1224;--surface:#152038;--line:#26324d;--fg:#e8edf5;--muted:#8f9bb3;--accent:#6FD08C;--btn:#6FD08C;--btnfg:#0b1a12;--top:rgba(11,18,36,.92);--topline:#1f6a3e;--sub:#b4bed0;--hair:#2f3d5e;--tk:#e9f3ec;--tkline:#e9f3ec;color-scheme:dark}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--fg);font:15px/1.5 PS,system-ui,sans-serif}
a{color:var(--accent);text-decoration:none}a:hover{text-decoration:underline}
.top{position:sticky;top:0;display:flex;justify-content:space-between;align-items:center;padding:10px 16px;background:var(--top);backdrop-filter:blur(8px);border-bottom:2px solid var(--topline);z-index:2}
.back{display:grid;place-items:center;width:44px;height:44px;margin:-6px -4px -6px -8px;border-radius:50%;color:#fff;flex:none}.back[hidden]{display:none}.inapp .oapp{display:none}.back:hover{background:rgba(255,255,255,.14)}.top .brand{margin-right:auto}
.brand{display:flex;align-items:center;gap:10px;color:#fff;font:800 26px BS,sans-serif;text-transform:uppercase;letter-spacing:.5px}.brand img{border-radius:8px}.brand b{color:#6FD08C}
.hd{display:flex;align-items:center;gap:14px}.lang{color:#fff;font-size:13px;font-weight:600;white-space:nowrap}.top{gap:12px}.top .btn{white-space:nowrap}
.btn{display:inline-flex;align-items:center;justify-content:center;text-align:center;min-height:42px;padding:8px 16px;border:1px solid var(--btn);border-radius:10px;background:var(--btn);color:var(--btnfg);font:600 15px/1.25 PS,system-ui,sans-serif}.top .btn{background:#6fd08c;border-color:#6fd08c;color:#0b1a12;min-height:38px;font-size:14px}.btn:hover{text-decoration:none;filter:brightness(1.08)}
.btn.big{min-height:46px;padding:10px 18px}.btn.ghost{background:var(--surface);color:var(--fg);border-color:var(--line)}
main{max-width:860px;margin:0 auto;padding:18px 16px 40px}
.crumbs{font-size:13px;color:var(--muted);margin-bottom:14px}
.hero{display:flex;align-items:center;gap:18px;margin:6px 0 18px}.hero>div{min-width:0}.hero h1{font:800 46px/1 BS,sans-serif;text-transform:uppercase;margin:0;overflow-wrap:anywhere;hyphens:auto}.sub{color:var(--muted);margin:6px 0 0}
.apic{display:block;width:100%;height:clamp(118px,34vw,200px);object-fit:cover;object-position:50% 100%;border-radius:14px;margin:10px 0 18px;background:#063a24}.apic+.hero{margin-top:0}
.pin{width:64px;height:64px;border-radius:16px;background:var(--surface);display:grid;place-items:center;font-size:30px;color:var(--accent);flex:none}
h1{font:800 40px/1.05 BS,sans-serif;text-transform:uppercase}h2{font:800 26px BS,sans-serif;text-transform:uppercase;margin:30px 0 10px}h2 small{color:var(--muted);font:500 13px PS,sans-serif;text-transform:none}
.facts{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:8px;margin:0}.facts div{background:var(--surface);border:1px solid var(--line);border-radius:12px;padding:10px 12px}.facts dt{color:var(--muted);font-size:13px}.facts dd{margin:2px 0 0;font-weight:600}@media(max-width:497px){.facts div:last-child:nth-child(odd){grid-column:1/-1}}
.sub+.clubs{margin-top:16px}.cta{margin:22px 0;display:flex;gap:10px;flex-wrap:wrap;align-items:center}
.ml,.clubs{list-style:none;padding:0;margin:0;display:grid;gap:6px}.ml li{display:grid;grid-template-columns:185px 1fr auto;gap:10px;align-items:center;background:var(--surface);border:1px solid var(--line);border-radius:12px;padding:9px 12px}
.when{color:var(--muted);font-size:13px}.who{display:flex;align-items:center;gap:7px;flex-wrap:wrap;font-weight:600}.who a{color:var(--fg)}.lag{display:flex;align-items:center;gap:8px;min-width:0}.lag .crest{width:22px;height:22px}.mot{font-style:normal}.meta{color:var(--muted);font-size:13px}
.res{color:#fff;font-weight:800;padding:2px 9px;border-radius:8px}.rV{background:#1f6a3e}.rF{background:#6a1f2a}.rO{background:#3a4560}
.clubs li{display:flex;align-items:center;gap:9px;padding:6px 2px;border-bottom:1px solid var(--line)}.clubs a{font-weight:600}.clubs li .meta{white-space:nowrap}.clubs.cols li:not(:has(img)){flex-wrap:wrap;row-gap:2px}.cols{grid-template-columns:repeat(auto-fill,minmax(200px,1fr));column-gap:20px}
.gline{background:#01381f;border-radius:14px;padding:14px 16px;margin:0 0 8px;display:grid;gap:2px}.gline a{color:#6FD08C;font-weight:700;font-size:16px}.gline .meta{color:#cfe3d6}
.crest{object-fit:contain;flex:none}.ini{display:inline-grid;place-items:center;border-radius:50%;background:#26324d;color:#e8edf5;font-size:10px;font-weight:700}
.tbl{width:100%;border-collapse:collapse;font-size:14px}.tbl th,.tbl td{padding:7px 6px;border-bottom:1px solid var(--line);text-align:center}.tbl .l{text-align:left}.tbl td.l>span{display:flex;align-items:center;gap:7px}.tbl td.l a{color:var(--fg)}.tbl th{color:var(--muted);font-weight:600;font-size:12px}.tbl tr.zl td{border-top:2px solid color-mix(in srgb,var(--fg) 32%,transparent)}.tzleg{list-style:none;margin:12px 0 0;padding:0;display:flex;flex-wrap:wrap;gap:4px 16px;font-size:13px;color:var(--muted)}.tzleg li{display:inline-flex;align-items:baseline;gap:6px;padding:0;border:0}.tzleg b{color:var(--fg)}
footer{max-width:860px;margin:0 auto;padding:20px 16px 40px;color:var(--muted);font-size:13px;border-top:1px solid var(--line)}
@media(max-width:560px){.hero h1{font-size:clamp(28px,8.4vw,36px)}}@media(max-width:420px){.brand{font-size:22px;gap:8px}.hd{gap:10px}.top .btn{padding:7px 12px;font-size:13px}}@media(max-width:360px){.top{padding:10px 12px;gap:8px}.brand{font-size:19px;gap:6px}.brand img{width:28px;height:28px}.hd{gap:8px}.lang{font-size:12px}.top .btn{padding:6px 10px;font-size:12px}}@media(max-width:560px){.ml li{grid-template-columns:1fr auto}.ml .when{grid-column:1/-1}.who:has(.lag){flex-direction:column;align-items:flex-start;gap:6px}.mot{display:none}.ml li:has(.mot){grid-template-columns:auto 1fr}.ml li:has(.mot) .when{grid-column:1}.ml li:has(.mot) .who{grid-area:2/1/3/3}.ml li:has(.mot) .meta{grid-area:1/2;text-align:right}}
`);
// ---------- reseguider ----------
require("./build-guides.js")({ ROOT, SITE, BASE, C, clubSlug, arenaOf, upcoming: allRows.map(fixRow).filter(r => r[2] ? Date.parse(r[2]) > now - 2 * 36e5 : r[3] >= new Date().toISOString().slice(0, 10)).sort((a, b) => String(a[2] || a[3]).localeCompare(String(b[2] || b[3]))), esc, crestImg, fmtKoL, tr, enClub, page, write, ST, tzFor });
const today = new Date().toISOString().slice(0, 10);
const urls = [["", 1.0], ...out];
fs.writeFileSync(path.join(SITE, "sitemap.xml"), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map(([u, p]) => `<url><loc>${esc(BASE + u.split("/").map(encodeURIComponent).join("/"))}</loc><lastmod>${today}</lastmod><priority>${p.toFixed(1)}</priority></url>`).join("\n")}\n</urlset>\n`);
fs.writeFileSync(path.join(SITE, "robots.txt"), `User-agent: *\nAllow: /\nSitemap: ${BASE}sitemap.xml\n`);
console.log(`sidor: ${Object.keys(C).length} klubbar, ${Object.keys(arenas).length} arenor, ${Object.keys(leagues).length} serier, ${Object.keys(countries).length} länder, på svenska och engelska (${out.length} sidor i sitemap.xml)`);
