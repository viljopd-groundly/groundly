// Enkla, statiska sidor som Google kan hitta: en per klubb, arena, stad (med minst två arenor), serie och land + sitemap.xml.
// Byggs vid varje publicering (efter nattens data), så kommande matcher och tabeller är färska.
//   site/klubb/<namn>/   site/arena/<namn>/   site/stad/<namn>/   site/serie/<namn>/   site/land/<namn>/   site/klubbar/
// Sidorna finns på svenska och engelska (en/…) och länkar in i appen (?klubb=<id>, ?arena=<klubbens id>), som tar över för planering och loggning.
const fs = require("fs"), path = require("path");
const ROOT = path.resolve(__dirname, ".."), SITE = path.join(ROOT, "site");
const CFG = (() => { try { return JSON.parse(fs.readFileSync(path.join(ROOT, "config", "site.json"), "utf8")); } catch (e) { return {}; } })();
const BASE = String(process.env.SITE_URL || CFG.url || "https://groundly.football/").replace(/\/?$/, "/");
const { calFile } = require("./build-cal.js");
const DIRS = ["klubb", "arena", "stad", "serie", "land", "klubbar", "guide", "p", "en"];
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
const clubSlug = {}, leagueSlug = {}, countrySlug = {};
{ const u = uniq(); Object.values(C).sort((a, b) => (a.t || 9) - (b.t || 9)).forEach(c => clubSlug[c.id] = u(c.n, c.city === "Guadalajara (Spanien)" ? "Guadalajara" : c.city)); } // den spanska klubben behåller sin adress från innan staden fick landet i namnet
// damlag som heter exakt som ett herrlag får "(dam)" i namnet, som i appen. Adressen (ovan) är kvar som den var
{ const nk = x => String(x || "").toLowerCase().trim(), men = new Set(Object.values(C).filter(c => !WL.has(c.l)).map(c => nk(c.n))); for (const c of Object.values(C)) if (WL.has(c.l) && !/\(dam\)/.test(c.n) && men.has(nk(c.n))) c.n += " (dam)"; }
// Samma regel som arenas() i src/template.html: samma namn i samma land är samma arena om orten eller antalet platser är lika.
// Delar klubbar från olika orter på arenan (Bahrain National Stadium) hör den till orten som ligger närmast
const GEO = require("../src/geo.js"), vag = (a, b) => { const r = x => x * Math.PI / 180, h = Math.sin(r(b[0] - a[0]) / 2) ** 2 + Math.cos(r(a[0])) * Math.cos(r(b[0])) * Math.sin(r(b[1] - a[1]) / 2) ** 2; return 2 * 6371 * Math.asin(Math.sqrt(h)) * 1.25; }; // uppskattad bilväg i km
const arenas = [], arenaAt = {};
{ const by = new Map(), LL = (() => { try { return JSON.parse(fs.readFileSync(path.join(ROOT, "src", "arena_ll.json"), "utf8")); } catch (e) { return {}; } })(), { key } = require("./find-arena-ll.js"), nm = s => slug(s).replace(/-/g, " "), lika = (a, b) => { a = nm(a); b = nm(b); return a === b || a.startsWith(b) || b.startsWith(a); };
  for (const c of Object.values(C)) if (c.s) { const k = slug(c.s); if (!by.has(k)) by.set(k, []); const L = by.get(k);
    let a = L.find(a => a.city === c.city || a.country === c.country && (lika(a.city, c.city) || (c.cap && a.clubs.some(o => o.cap === c.cap)) || !c.cap || a.clubs.every(o => !o.cap))); if (!a) { a = { s: c.s, city: c.city, country: c.country, cap: c.cap, clubs: [] }; L.push(a); arenas.push(a); }
    a.clubs.push(c); if (c.cap > (a.cap || 0)) a.cap = c.cap; arenaAt[c.id] = a; }
  for (const a of arenas) if (a.clubs.some(c => c.city !== a.city)) { let b = null; for (const c of a.clubs) { const ll = LL[key(a.s, c.city)], g = GEO[c.city]; if (ll && g && (!b || vag(ll, g) < b[0])) b = [vag(ll, g), c.city]; } if (b) a.city = b[1]; }
  // sudanesiska klubbar i Kigali: arenan ligger i det land som flest av klubbarna kommer från
  for (const a of arenas) if (a.clubs.some(c => c.country !== a.country)) { const n = {}; for (const c of a.clubs) n[c.country] = (n[c.country] || 0) + 1; a.country = Object.entries(n).sort((p, q) => q[1] - p[1])[0][0]; }
  const u = uniq(); arenas.slice().sort((a, b) => (b.cap || 0) - (a.cap || 0)).forEach(a => a.slug = u(a.s, a.city)); }
// fotot på arena- och stadssidorna, samma som på korten i appen: fria bilder från Wikimedia Commons med fotografens namn, licens och länkar under
const FO = require("./foton.js"), arenaFoto = a => a.clubs.map(c => FO.arena(a.s, c.city)).find(Boolean) || null, stadsFoto = o => o.names.map(FO.stad).find(Boolean) || null;
// texten under ett foto: fotografen, licensen och Anmäl bilden
const fotoText = (f, namn, x, kort) => { const l = (u, t, ti) => `<a href="${esc(u)}" rel="nofollow noopener" target="_blank"${ti ? ` title="${esc(ti)}"` : ""}>${esc(t)}</a>`;
  return `${x.foto.rad(l(f.u, f.n, f.f.replace(/\.\w+$/, "") + ", Wikimedia Commons"), f.lu ? l(f.lu, f.l) : x.foto.fri)}${kort ? "" : ` <a href="mailto:contact@groundly.football?subject=${encodeURIComponent(x.foto.ord + ": " + namn)}&amp;body=${encodeURIComponent(f.u + "\n\n")}">${x.foto.anmal}</a>`}`; };
const fotoHtml = (f, namn, up, x) => f ? `<figure class="foto${f.v ? " bred" : ""}"><img src="${up}foto/${f.i}.avif" width="960" height="${f.v ? 348 : 540}" alt="${esc(namn)}" onerror="this.parentNode.remove()"><figcaption>${fotoText(f, namn, x)}</figcaption></figure>` : "";
const arenaOf = c => arenaAt[c.id] || null;
// ---------- städer ----------
// Samma indelning som stadskorten i appen (cities() i src/template.html): en ort med ett längre namn (Palma de Mallorca) hör till staden,
// och orterna intill ligger inom 2,5 mil uppskattad bilväg. Städer med minst två arenor får en egen sida.
const NEAR_KM = 25;
const cities = (() => {
  const by = {}, at = n => by[n] = by[n] || { n, ar: [], cl: [], names: [n] }, ord = n => " " + slug(n).replace(/-/g, " ") + " ";
  for (const a of arenas) if (a.city) at(a.city).ar.push(a);
  for (const c of Object.values(C)) if (c.city) at(c.city).cl.push(c);
  // klubbar utan seriesystem (Clapton CFC) och landslagets arena om ingen klubb i listan spelar där (Wembley). De har inga egna sidor, länken går till kortet i appen
  for (const r of rows) if (r[7] == null && r[4] && !/landslag/i.test(r[6])) { const c = { id: r[0], n: r[1], country: r[3], city: r[4], l: r[6], s: r[8], cap: r[9] }; at(r[4]).cl.push(c); if (r[8]) at(r[4]).ar.push({ s: r[8], city: r[4], country: r[3], cap: r[9], clubs: [c], app: r[0] }); }
  for (const r of rows) if (/^nt-/.test(r[0]) && r[6] === "Landslag" && r[8] && r[4] && !arenas.some(a => a.country === r[3] && slug(a.s) === slug(r[8]))) at(r[4]).ar.push({ s: r[8], city: r[4], country: r[3], cap: r[9], clubs: [], nat: r[0], land: r[1], app: r[0] });
  for (const n of Object.keys(by)) { const m = Object.keys(by).filter(k => k !== n && ord(k).length < ord(n).length && ord(n).includes(ord(k)) && GEO[k] && GEO[n] && vag(GEO[k], GEO[n]) <= NEAR_KM)[0];
    if (m) { by[m].ar.push(...by[n].ar); by[m].cl.push(...by[n].cl); by[m].names.push(...by[n].names); delete by[n]; } }
  const L = Object.values(by).filter(o => GEO[o.n]);
  for (const o of L) { const l = {}; for (const x of [...o.cl, ...o.ar]) l[x.country] = (l[x.country] || 0) + 1; o.country = Object.entries(l).sort((a, b) => b[1] - a[1])[0][0];
    o.ar.sort((a, b) => (b.cap || 0) - (a.cap || 0) || a.s.localeCompare(b.s, "sv")); o.cl.sort((a, b) => (a.t || 9) - (b.t || 9) || WL.has(a.l) - WL.has(b.l) || (b.cap || 0) - (a.cap || 0) || a.n.localeCompare(b.n, "sv")); }
  for (const o of L) o.near = L.filter(p => p !== o && vag(GEO[o.n], GEO[p.n]) <= NEAR_KM).sort((a, b) => vag(GEO[o.n], GEO[a.n]) - vag(GEO[o.n], GEO[b.n]));
  return L; })();
const cityPages = cities.filter(o => o.ar.length > 1).sort((a, b) => b.ar.length - a.ar.length), cityOf = {}; for (const o of cityPages) for (const n of o.names) cityOf[n] = o;
// ländernas flaggor, samma bilder som i appen: på lands- och seriesidorna och vid landslagens arenor
const FLAGGA = {};
{ const F = read("flags.json") || {}, d = path.join(SITE, "p", "flagga"); fs.mkdirSync(d, { recursive: true });
  for (const r of rows) { const m = /^nt-/.test(r[0]) && r[6] === "Landslag" && /^data:image\/webp;base64,(.+)$/.exec(F[r[0]] || ""); if (m) { fs.writeFileSync(path.join(d, r[0] + ".webp"), Buffer.from(m[1], "base64")); FLAGGA[r[3]] = r[0] + ".webp"; } }
  for (const o of cityPages) for (const a of o.ar) if (a.nat && FLAGGA[a.country]) a.flagga = FLAGGA[a.country]; }
const flagga = (land, up) => FLAGGA[land] ? `<img class="flagga" src="${up}p/flagga/${FLAGGA[land]}" width="64" height="64" alt="">` : "";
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
const DIR = { sv: { club: "klubb", arena: "arena", city: "stad", league: "serie", country: "land", all: "klubbar" }, en: { club: "en/club", arena: "en/stadium", city: "en/city", league: "en/league", country: "en/country", all: "en/clubs" } };
// engelska adresser för serier och länder (klubbar och arenor har samma namn på båda språken)
const leagueSlugEn = {}, countrySlugEn = {};
{ const u = uniq(); Object.values(leagues).sort((a, b) => (a.t || 9) - (b.t || 9)).forEach(L => { leagueSlugEn[L.l] = u(trSlug(L.l), trSlug(L.country)); }); }
{ const u = uniq(); Object.values(countries).forEach(k => { countrySlugEn[k.n] = u(trSlug(k.n)); }); }
const citySlug = {}, citySlugEn = {}; // Köpenhamn: stad/kopenhamn/ och en/city/copenhagen/
{ const u = uniq(), e = uniq(); for (const o of cityPages) { citySlug[o.n] = u(o.n); citySlugEn[o.n] = e(trSlug(o.n)); } }
const SL = { sv: { league: leagueSlug, country: countrySlug, city: citySlug }, en: { league: leagueSlugEn, country: countrySlugEn, city: citySlugEn } };
// "in the USA", "in the Netherlands"
const the = k => /^(USA|Netherlands|United |Dominican Republic|Philippines|Gambia|Maldives|Central African|Seychelles|Bahamas|Comoros|DR Congo|US )|Islands$/.test(k) ? "the " + k : k;
// "A, B och C" och den längsta beskrivningen med högst tre namn som får plats i Googles träfflista
const rada = (L, och) => L.length > 1 ? L.slice(0, -1).join(", ") + ` ${och} ` + L[L.length - 1] : L[0] || "";
const korta = f => [3, 2, 1].map(f).find(t => t.length <= 165) || f(1);
const X = {
  sv: { foto: { ord: "Foto", rad: (a, b) => `Foto: ${a}, ${b}, beskuren.`, fri: "fri bild", anmal: "Anmäl bilden" }, locale: "sv-SE", ha: ["Hemma", "Borta"], prel: "prel. tid", og: "sv_SE", crumbs: "Brödsmulor", clubs: "Klubbar", open: "Öppna appen", contact: "Kontakt",
    foot1: "Planera fotbollsresor och logga matcherna du sett. Matchtider visas i svensk tid och kan ändras; kontrollera alltid hos klubben.",
    foot2: "Klubbmärken tillhör respektive klubb och visas bara för att identifiera lagen. Groundly har ingen koppling till klubbar, ligor eller förbund. Tyska avsparkstider delvis från OpenLigaDB (ODbL).",
    tier: t => t === 1 ? "högsta serien" : t ? `nivå ${t}` : "", table: "Tabell", final: "Sluttabell", team: "Lag", mp: "M", pts: "P", res: { W: "V", D: "O", L: "F" },
    clubDesc: (c, home, hk) => `${c.n} från ${homeCity(c) || c.country}${c.s ? ` spelar på ${c.s}${arenaIn(c, v => v)}` : ""}${c.l ? ` (${c.l})` : ""}.${home ? ` Nästa hemmamatch: ${hk} mot ${(C[home[1]] || {}).n || home[1]}.` : ""} Se arenan, kommande matcher och planera din fotbollsresa.`,
    f: { country: "Land", city: "Stad", league: "Serie", arena: "Arena", cap: "Kapacitet", founded: "Grundad", nick: "Smeknamn" },
    planTo: n => `Planera en resa till ${n}`, tix: "Biljetter hos klubben", cal: "Lägg till matcherna i kalendern", upcoming: "Kommande matcher", none: "Inga kommande matcher i schemat just nu.", latest: "Senaste resultat",
    clubTitle: n => `${n}: arena, matcher och resa | Groundly`,
    arenaDesc: (a, nk, next, lag) => `${a.s} i ${a.city || a.country}${a.cap ? ` tar ${nf(a.cap)} åskådare` : ""}. Hemmaarena för ${lag}.${next ? ` Nästa match: ${nk}, ${(C[next[0]] || {}).n} mot ${(C[next[1]] || {}).n || next[1]}.` : ""} Planera din fotbollsresa med Groundly.`,
    seats: n => nf(n) + " platser", homeTeams: "Hemmalag", planHere: "Planera en resa hit", upcomingAt: s => `Kommande matcher på ${s}`, arenaTitle: (a, p) => `${a.s}, ${p}: matcher och resa | Groundly`,
    leagueDesc: (L, n, tb) => `${L.l}, ${L.country}${L.t ? `, ${X.sv.tier(L.t)}` : ""}. ${n} lag${tb ? ", tabell" : ""} och kommande matcher. Planera din fotbollsresa med Groundly.`,
    nTeams: n => `${n} lag`, teams: "Lagen", leagueTitle: l => `${l}: tabell, lag och matcher | Groundly`,
    football: k => `Fotboll i ${k}`, nClubsLeagues: (c, l) => `${c} klubbar · ${l} serier`, leagues: "Serier", biggest: "Största arenorna",
    countryTitle: k => `Fotboll i ${k}: serier, klubbar och arenor | Groundly`, countryDesc: k => `Alla serier, klubbar och arenor i ${k} på Groundly: tabeller, kommande matcher och resväg för din fotbollsresa.`,
    allTitle: "Klubbar, arenor och serier i hela världen | Groundly", allDesc: (c, a, l) => `${c} klubbar och ${a} arenor i ${l} länder, med kommande matcher, tabeller och resväg.`,
    allH1: "Klubbar och arenor", allSub: (c, a, l) => `${c} klubbar · ${a} arenor · ${l} länder`, nClubs: n => n === 1 ? "1 klubb" : `${n} klubbar`,
    city: { h: p => `Fotboll i ${p}`, title: p => `Fotboll i ${p}: arenor, klubbar och matcher | Groundly`, nAr: n => n === 1 ? "1 arena" : `${n} arenor`, all: "Fotbollsstäder", och: "och", open: p => `Öppna ${p} i appen`,
      desc: (p, o) => korta(k => `${X.sv.city.nAr(o.ar.length)} och ${X.sv.nClubs(o.cl.length)} i ${p}: ${o.ar.length > k ? o.ar.slice(0, k).map(a => a.s).join(", ") + " med flera" : rada(o.ar.map(a => a.s), "och")}. Se kommande matcher, vilka lag som spelar var och planera din fotbollsresa.`),
      ar: p => `Arenor i ${p}`, lag: (N, k) => N.length > k ? rada([...N.slice(0, k), N.length - k === 1 ? "ett lag till" : `${N.length - k} lag till`], "och") : rada(N, "och"), fler: n => n === 1 ? "Och 1 arena till." : `Och ${n} arenor till.`, near: "Arenor intill", nearSub: "inom 2,5 mil", ma: (p, n) => `Matcher i ${p}${n ? " och orterna intill" : ""}`, maNote: "Schemat uppdateras varje natt.", more: "Fler matcher i appen", cl: p => `Klubbar i ${p}`, close: p => `Fler städer nära ${p}`, mer: p => `Fler arenor i ${p}`, alla: p => `Alla arenor och matcher i ${p}`, km: v => `${v < 95 ? String(Math.max(1, Math.round(v)) / 10).replace(".", ",") : Math.round(v / 10)} mil`,
      lead: d => [`I ${d.p} finns ${X.sv.city.nAr(d.n)} och ${X.sv.nClubs(d.k)} på Groundly. ` + (!d.a.cap ? `På ${d.a.s} spelar ${d.lag(d.a)}, och ${d.b.s} är hemmaplan för ${d.lag(d.b)}.` : `Störst är ${d.a.s} med ${nf(d.a.cap)} platser${d.a.nat ? ", där landslaget spelar" : `, hemmaplan för ${d.lag(d.a)}`}.${!d.tva ? "" : ` Därefter kommer ${d.b.s}${d.b.cap ? /\)$/.test(d.b.s) ? ` med ${nf(d.b.cap)} platser` : ` (${nf(d.b.cap)})` : ""}${d.b.nat ? ", där landslaget spelar" : `${/\)$/.test(d.b.s) ? "," : ""} där ${d.lag(d.b)} håller till`}.`}`),
        d.nx ? `Nästa match i stan: ${d.nx}.${d.m30 > 1 ? ` De närmaste 30 dagarna spelas ${d.m30} matcher i ${d.p}${d.i30 ? ` och ${d.i30} i orterna intill` : ""}.` : ""}` : `Just nu finns ingen match i ${d.p} i schemat.${d.i30 ? ` I orterna intill spelas ${d.i30 === 1 ? "1 match" : d.i30 + " matcher"} de närmaste 30 dagarna.` : ""}`,
        d.nn === 1 ? `Tätt intill ligger ${d.nar} i ${d.orter}.` : d.nn ? `Tätt intill, inom 2,5 mil, finns ${d.nn} arenor till i ${d.orter}.` : ""] },
    allC: { h: "Fotbollsstäder", title: n => `Fotbollsstäder: arenor, klubbar och matcher i ${n} städer | Groundly`, desc: (n, l) => `${n} städer i ${l} länder med minst två fotbollsarenor. Se arenorna, klubbarna och matcherna i varje stad och planera din fotbollsresa.`, sub: (n, l) => `${n} städer i ${l} länder, alla med minst två arenor. Siffran visar hur många.`, ovr: "Fler länder", link: "Fotbollsstäder", sec: "Städer med flera arenor" } },
  en: { foto: { ord: "Photo", rad: (a, b) => `Photo: ${a}, ${b}, cropped.`, fri: "public domain", anmal: "Report photo" }, locale: "en-GB", ha: ["Home", "Away"], prel: "time TBC", og: "en_GB", crumbs: "Breadcrumbs", clubs: "Clubs", open: "Open the app", contact: "Contact",
    foot1: "Plan football trips and log the matches you've been to. Kick-off times are local time at the stadium and can change; always check with the club.",
    foot2: "Club crests belong to each club and are shown only to identify the teams. Groundly has no connection to clubs, leagues or associations. German kick-off times partly from OpenLigaDB (ODbL).",
    tier: t => t === 1 ? "top flight" : t ? `tier ${t}` : "", table: "Table", final: "Final table", team: "Team", mp: "P", pts: "Pts", res: { W: "W", D: "D", L: "L" },
    clubDesc: (c, home, hk) => `${c.n} from ${tr("en", homeCity(c)) || tr("en", c.country)}${c.s ? ` play at ${c.s}${arenaIn(c, v => tr("en", v))}` : ""}${c.l ? ` (${tr("en", c.l)})` : ""}.${home ? ` Next home match: ${hk} against ${(C[home[1]] || {}).n || home[1]}.` : ""} See the stadium, upcoming fixtures and plan your football trip.`,
    f: { country: "Country", city: "City", league: "League", arena: "Stadium", cap: "Capacity", founded: "Founded", nick: "Nickname" },
    planTo: n => `Plan a trip to ${n}`, tix: "Tickets from the club", cal: "Add fixtures to your calendar", upcoming: "Upcoming fixtures", none: "No upcoming fixtures in the schedule right now.", latest: "Latest results",
    clubTitle: n => `${n}: stadium, fixtures and travel | Groundly`,
    arenaDesc: (a, nk, next, lag) => `${a.s} in ${tr("en", a.city) || tr("en", a.country)}${a.cap ? ` holds ${nfL(a.cap, "en")} spectators` : ""}. Home ground of ${lag}.${next ? ` Next match: ${nk}, ${(C[next[0]] || {}).n} v ${(C[next[1]] || {}).n || next[1]}.` : ""} Plan your football trip with Groundly.`,
    seats: n => nfL(n, "en") + " seats", homeTeams: "Home teams", planHere: "Plan a trip here", upcomingAt: s => `Upcoming fixtures at ${s}`, arenaTitle: (a, p) => `${a.s}, ${p}: fixtures and travel | Groundly`,
    leagueDesc: (L, n, tb) => `${tr("en", L.l)}, ${tr("en", L.country)}${L.t ? `, ${X.en.tier(L.t)}` : ""}. ${n} teams${tb ? ", table" : ""} and upcoming fixtures. Plan your football trip with Groundly.`,
    nTeams: n => `${n} teams`, teams: "Teams", leagueTitle: l => `${l}: table, teams and fixtures | Groundly`,
    football: k => `Football in ${the(k)}`, nClubsLeagues: (c, l) => `${c} clubs · ${l} leagues`, leagues: "Leagues", biggest: "Biggest stadiums",
    countryTitle: k => `Football in ${the(k)}: leagues, clubs and stadiums | Groundly`, countryDesc: k => `All leagues, clubs and stadiums in ${the(k)} on Groundly: tables, upcoming fixtures and directions for your football trip.`,
    allTitle: "Clubs, stadiums and leagues around the world | Groundly", allDesc: (c, a, l) => `${c} clubs and ${a} stadiums in ${l} countries, with upcoming fixtures, tables and directions.`,
    allH1: "Clubs and stadiums", allSub: (c, a, l) => `${c} clubs · ${a} stadiums · ${l} countries`, nClubs: n => n === 1 ? "1 club" : `${n} clubs`,
    city: { h: p => `Football in ${p}`, title: p => `Football in ${p}: stadiums, clubs and fixtures | Groundly`, nAr: n => n === 1 ? "1 stadium" : `${n} stadiums`, all: "Football cities", och: "and", open: p => `Open ${p} in the app`,
      desc: (p, o) => korta(k => `${X.en.city.nAr(o.ar.length)} and ${X.en.nClubs(o.cl.length)} in ${p}: ${o.ar.length > k ? o.ar.slice(0, k).map(a => a.s).join(", ") + " and more" : rada(o.ar.map(a => a.s), "and")}. See upcoming fixtures, who plays where and plan your football trip.`),
      ar: p => `Stadiums in ${p}`, lag: (N, k) => N.length > k ? rada([...N.slice(0, k), N.length - k === 1 ? "one more team" : `${N.length - k} more teams`], "and") : rada(N, "and"), fler: n => n === 1 ? "And 1 more stadium." : `And ${n} more stadiums.`, near: "Stadiums nearby", nearSub: "within 25 km", ma: (p, n) => `Fixtures in ${p}${n ? " and nearby" : ""}`, maNote: "The schedule is updated every night.", more: "More fixtures in the app", cl: p => `Clubs in ${p}`, close: p => `More cities near ${p}`, mer: p => `More stadiums in ${p}`, alla: p => `All stadiums and fixtures in ${p}`, km: v => `${v < 100 ? Math.max(1, Math.round(v)) : Math.round(v / 10) * 10} km`,
      lead: d => [`Groundly lists ${X.en.city.nAr(d.n)} and ${X.en.nClubs(d.k)} in ${d.p}. ` + (!d.a.cap ? `${d.a.s} is home to ${d.lag(d.a)}, and ${d.b.s} is home to ${d.lag(d.b)}.` : `The biggest is ${d.a.s} with ${nfL(d.a.cap, "en")} seats${d.a.nat ? ", where the national team play" : `, home of ${d.lag(d.a)}`}.${!d.tva ? "" : ` Next in size is ${d.b.s}${d.b.cap ? /\)$/.test(d.b.s) ? ` with ${nfL(d.b.cap, "en")} seats` : ` (${nfL(d.b.cap, "en")})` : ""}${d.b.nat ? ", where the national team play" : `, home of ${d.lag(d.b)}`}.`}`),
        d.nx ? `Next match in town: ${d.nx}.${d.m30 > 1 ? ` Over the next 30 days there are ${d.m30} matches in ${d.p}${d.i30 ? ` and ${d.i30} nearby` : ""}.` : ""}` : `There is no match in ${d.p} in the schedule right now.${d.i30 ? ` Nearby there ${d.i30 === 1 ? "is 1 match" : `are ${d.i30} matches`} over the next 30 days.` : ""}`,
        d.nn === 1 ? `Right next door you will find ${d.nar} in ${d.orter}.` : d.nn ? `Right next door, within 25 km, there are ${d.nn} more stadiums in ${d.orter}.` : ""] },
    allC: { h: "Football cities", title: n => `Football cities: stadiums, clubs and fixtures in ${n} cities | Groundly`, desc: (n, l) => `${n} cities in ${l} countries with at least two football stadiums. See the stadiums, clubs and fixtures in each city and plan your football trip.`, sub: (n, l) => `${n} cities in ${l} countries, all with at least two stadiums. The number shows how many.`, ovr: "More countries", link: "Football cities", sec: "Cities with several stadiums" } },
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
<footer><p><b>Groundly.</b> ${cls === "guide" ? x.foot1.replace("svensk tid", "arenans lokala tid") : x.foot1}${HASG ? ` <a href="${up}${lang === "en" ? "en/guide/" : "guide/"}">${lang === "en" ? "Football guides" : "Fotbollsguider"}</a>` : ""} · <a href="${up}${DIR[lang].city}/">${x.allC.link}</a></p>
<p>${x.foot2}</p>
<p>${x.contact}: <a href="mailto:contact@groundly.football">contact@groundly.football</a></p></footer>
<script>/* tillbaka: från en annan Groundly-sida går pilen ett steg bakåt, annars till appen (hemskärmsappen har ingen egen bakåtknapp) */(function(){var b=document.querySelector(".back"),r=document.referrer,root=new URL(b.getAttribute("href"),location.href);root.search="";if(location.hash==="#hem")b.href=root.href+"?go=hem";if(document.documentElement.classList.contains("inapp"))b.hidden=false;if(!r||r.indexOf(root.href)!==0)return;b.hidden=false;if(new URL(r).pathname!==root.pathname)b.addEventListener("click",function(e){if(history.length>1){e.preventDefault();history.back();}});})();</script>
${lang === "en" ? `<script>/* har man redan valt språk i appen behålls det när man går in i den */try{if(localStorage.getItem("fk-lang"))document.querySelectorAll('a[href*="lang=en"]').forEach(function(a){a.href=a.getAttribute("href").replace(/([?&])lang=en&?/,"$1").replace(/[?&]$/,"")})}catch(e){}</script>` : ""}<script>/* kom besökaren via en märkt länk (?src=club m.fl.) följer märkningen med in i appen, så att statistiken ser varifrån */(function(){var s=new URLSearchParams(location.search).get("src");if(!s||!/^[a-z]{1,12}$/.test(s))return;document.querySelectorAll('a[href*="?klubb="],a[href*="?arena="],a[href*="?stad="],a[href*="?resa="]').forEach(function(a){a.href+="&src="+s;});})();</script></body></html>`;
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
const matchList = (list, up, me, plats) => `<ul class="ml${plats ? " mp" : ""}">${list.map(r => {
  const home = r[0] === me, opp = home ? r[1] : r[0], o = C[opp];
  return `<li><span class="when">${esc(fmtKoL(r, lang))}${me ? " · " + x.ha[home ? 0 : 1] : ""}</span>${plats ? `<span class="pl">${plats(r)}</span>` : ""}<span class="who">${me ? `<span class="lag">${crestImg(opp, up, 22)}${o ? clubLink(opp, up) : esc(opp)}</span>` : `<span class="lag">${crestImg(r[0], up, 22)}${clubLink(r[0], up)}</span><i class="mot">–</i><span class="lag">${crestImg(r[1], up, 22)}${clubLink(r[1], up)}</span>`}</span><span class="meta">${esc(t(r[5]) || "")}${r[4] ? " · " + esc(r[4]) : ""}${r[8] ? " · " + x.prel : ""}</span></li>`;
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
  return s.groups.slice(0, 3).map(g => `<h2>${x.table}${s.groups.length > 1 && g.name ? ", " + esc(g.name) : ""} ${s.season ? `<small>${esc(seasonLabel(lname))}</small>` : ""}</h2>${tblHtml(g.rows, up, zOff(lname, g, s))}`).join(""); };
// länk till stadens sida, om staden har en
const cityLink = (name, country, up, txt) => { const o = cityOf[name], n = esc(txt || ort({ city: name, country }, t)); return o ? `<a href="${up}${D.city}/${SL[lang].city[o.n]}/">${n}</a>` : n; };
// arenorna på stads- och arenasidorna: märket, namnet, lagen som spelar där och antalet platser
const lagen = (a, n = 2) => x.city.lag(a.clubs.filter(c => !(WL.has(c.l) && a.clubs.some(d => d.id === crestOf(c.id) && d.id !== c.id))).map(c => c.n), n);
const iApp = (up, k, v) => `${up}?${k}=${encodeURIComponent(v)}${lang === "en" ? "&lang=en" : ""}`;
const arList = (A, up, ortTxt) => `<ul class="arl">${A.map(([a, o]) => `<li>${a.clubs.length ? crestImg(a.clubs[0].id, up, 30) : a.flagga ? `<img class="crest fl" src="${up}p/flagga/${a.flagga}" width="30" height="30" alt="" loading="lazy">` : ""}<span class="t">${a.slug ? `<a href="${up}${D.arena}/${a.slug}/">${esc(a.s)}</a>` : `<a rel="nofollow" href="${iApp(up, "arena", a.app)}">${esc(a.s)}</a>`}<span class="meta">${[esc(a.nat ? t(a.land) : lagen(a)), ortTxt ? cityLink(o.n, o.country, up) : ""].filter(Boolean).join(" · ")}</span></span>${a.cap ? `<span class="cap">${nfL(a.cap, lang)}</span>` : ""}</li>`).join("")}</ul>`;
const ctryLink = (n, up) => countries[n] ? `<a href="${up}${D.country}/${cSlug[n]}/">${esc(t(n))}</a>` : esc(t(n));

// ---------- klubbsidor ----------
// heter två klubbar likadant (Fram, Al Nasr …) står staden med i sidans titel
const sammaNamn = {}; for (const c of Object.values(C)) sammaNamn[c.n.toLowerCase()] = (sammaNamn[c.n.toLowerCase()] || 0) + 1;
const titelNamn = c => sammaNamn[c.n.toLowerCase()] > 1 ? `${c.n}, ${ort({ city: homeCity(c), country: c.country }, t) || t(c.country)}` : c.n;
for (const c of Object.values(C)) {
  const dir = D.club + "/" + clubSlug[c.id], alt = OD.club + "/" + clubSlug[c.id], up = "../".repeat(dir.split("/").length), a = arenaOf(c), L = leagues[c.l];
  const next = (byTeam[c.id] || []).slice(0, 8), home = (byTeam[c.id] || []).find(r => r[0] === c.id), last = lastByTeam[c.id] || [];
  const desc = x.clubDesc(c, home, home ? fmtKoL(home, lang) : "");
  const facts = [[x.f.country, ctryLink(c.country, up)], [x.f.city, homeCity(c) ? cityLink(homeCity(c), c.country, up) : ""], [x.f.league, L ? `<a href="${up}${D.league}/${lSlug[c.l]}/">${esc(t(c.l))}</a>${c.t ? ` <span class="meta">(${x.tier(c.t)})</span>` : ""}` : esc(t(c.l) || "")],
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
  write(dir, page(lang, dir, alt, x.clubTitle(titelNamn(c)), desc, body, { ld, open: "klubb=" + encodeURIComponent(c.id), crumbs: [[t(c.country), countries[c.country] ? `${D.country}/${cSlug[c.country]}/` : ""], ...(L ? [[t(c.l), `${D.league}/${lSlug[c.l]}/`]] : []), [c.n]] }), (c.t === 1 ? 0.8 : c.t === 2 ? 0.7 : 0.5) - (lang === "en" ? 0.1 : 0));
}
// klubbar som bytt namn: den gamla adressen skickar vidare
for (const [old, id] of [["if-sylvia", "sylvia"]]) if (C[id] && clubSlug[id] !== old) { const d = path.join(SITE, D.club, old); fs.mkdirSync(d, { recursive: true });
  // flyttade adresser: vidareskickning direkt + canonical, utan noindex. Google läser det som en permanent flytt och för över det den gamla adressen byggt upp.
  fs.writeFileSync(path.join(d, "index.html"), `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><title>${esc(C[id].n)}</title><link rel="canonical" href="${BASE}${D.club}/${clubSlug[id]}/"><meta http-equiv="refresh" content="0; url=../${clubSlug[id]}/"></head><body><a href="../${clubSlug[id]}/">${esc(C[id].n)}</a></body></html>`); }
// ---------- arenasidor ----------
for (const a of arenas) {
  const dir = D.arena + "/" + a.slug, alt = OD.arena + "/" + a.slug, up = "../".repeat(dir.split("/").length), ids = new Set(a.clubs.map(c => c.id));
  const next = upcoming.filter(r => ids.has(r[0])).slice(0, 10), co = cityOf[a.city], op = co && ort({ city: co.n, country: co.country }, t);
  const desc = x.arenaDesc(a, next.length ? fmtKoL(next[0], lang) : "", next[0], lagen(a, 3));
  const body = `<section class="hero"><div><h1>${esc(a.s)}</h1><p class="sub">${[a.city ? cityLink(a.city, a.country, up) : "", esc(t(a.country))].filter(Boolean).join(", ")}${a.cap ? " · " + x.seats(a.cap) : ""}</p></div></section>${fotoHtml(arenaFoto(a), a.s, up, x)}
<h2>${x.homeTeams}</h2><ul class="clubs">${a.clubs.map(c => `<li>${crestImg(c.id, up, 28)}<a href="${up}${D.club}/${clubSlug[c.id]}/">${esc(c.n)}</a> <span class="meta">${esc(t(c.l) || "")}</span></li>`).join("")}</ul>
<p class="cta"><a class="btn big" rel="nofollow" href="${planApp(up, a.clubs[0].id, next[0])}">${x.planHere}</a></p>${guideLine(lang, a.clubs.map(c => c.id), up)}
${next.length ? `<h2>${esc(x.upcomingAt(a.s))}</h2>${matchList(next, up, null)}` : `<p class="meta">${x.none}</p>`}${co ? `<h2>${esc(x.city.mer(op))}</h2>${arList(co.ar.filter(b => b !== a).slice(0, 5).map(b => [b, co]), up)}<p class="till"><a href="${up}${D.city}/${SL[lang].city[co.n]}/">${esc(x.city.alla(op))}</a></p>` : ""}`;
  const ld = { "@context": "https://schema.org", "@type": "StadiumOrArena", name: a.s, url: BASE + dir + "/", address: { "@type": "PostalAddress", addressLocality: ort(a, t), addressCountry: t(a.country) }, ...(a.cap ? { maximumAttendeeCapacity: a.cap } : {}) };
  write(dir, page(lang, dir, alt, x.arenaTitle(a, ort(a, t) || t(a.country)), desc, body, { ld, open: "arena=" + encodeURIComponent(a.clubs[0].id), crumbs: [[t(a.country), countries[a.country] ? `${D.country}/${cSlug[a.country]}/` : ""], [a.s]] }), ((a.cap || 0) > 20000 ? 0.7 : 0.5) - (lang === "en" ? 0.1 : 0));
}
// ---------- stadssidor ----------
const idag = new Date().toISOString().slice(0, 10), om30 = dayPlus(idag, 29);
for (const o of cityPages) {
  const dir = D.city + "/" + SL[lang].city[o.n], alt = OD.city + "/" + SL[other].city[o.n], up = "../".repeat(dir.split("/").length), p = ort({ city: o.n, country: o.country }, t), pl = / \(.*\)$/.test(o.n) ? `${p}, ${t(o.country)}` : p;
  const egna = new Set(o.names), intill = new Set(o.near.flatMap(q => q.names)), near = o.near.flatMap(q => q.ar.map(a => [a, q])).sort((a, b) => (b[0].cap || 0) - (a[0].cap || 0));
  const own = upcoming.filter(r => C[r[0]] && egna.has(C[r[0]].city)), all = near.length ? upcoming.filter(r => C[r[0]] && (egna.has(C[r[0]].city) || intill.has(C[r[0]].city))) : own, nx = own[0], cn = id => (C[id] || {}).n || id;
  const nxt = nx ? `${cn(nx[0])} ${lang === "en" ? "v" : "mot"} ${cn(nx[1])}, ${fmtKoL(nx[8] ? [nx[0], nx[1], null, nx[3]] : nx, lang).replace(/\.$/, "")}` : "", orter = [...new Set(near.map(q => q[1]))].map(q => ort({ city: q.n, country: q.country }, t)), n30 = L => L.filter(r => (r[2] || r[3]).slice(0, 10) <= om30).length;
  // "därefter kommer" bara när ingen arena med lag i de två högsta serierna saknar antal platser
  const lead = x.city.lead({ p, n: o.ar.length, k: o.cl.length, a: o.ar[0], b: o.ar[1], tva: !o.ar.some(a => !a.cap && a.clubs.some(c => c.t < 3)), lag: a => lagen(a), nx: nxt, m30: n30(own), i30: n30(all) - n30(own), nn: near.length, nar: near.length === 1 ? near[0][0].s : "", orter: rada(orter.length > 4 ? [...orter.slice(0, 3), lang === "en" ? `${orter.length - 3} more places` : `${orter.length - 3} orter till`] : orter, x.city.och) }).filter(Boolean);
  const plats = r => { const c = C[r[0]]; return esc([c.s, egna.has(c.city) ? "" : ort(c, t)].filter(Boolean).join(", ") || p); }, f0 = nx ? dayPlus(nx[3], -1) : idag, fr = f0 > idag ? f0 : idag, lq = lang === "en" ? "&lang=en" : "";
  const grann = cityPages.filter(q => q !== o).map(q => [q, vag(GEO[o.n], GEO[q.n])]).filter(q => q[1] <= 300).sort((a, b) => a[1] - b[1]).slice(0, 8);
  const body = `<section class="hero"><div><h1>${esc(x.city.h(p))}</h1><p class="sub">${ctryLink(o.country, up)} · ${x.city.nAr(o.ar.length)} · ${x.nClubs(o.cl.length)}</p></div></section>${fotoHtml(stadsFoto(o), p, up, x)}
${lead.map(q => `<p class="lead">${esc(q)}</p>`).join("")}
<p class="cta"><a class="btn big" rel="nofollow" href="${up}?resa=${encodeURIComponent([o.n, fr, dayPlus(fr, 13), 50, ""].join("|"))}&till=stad${lq}">${esc(x.planTo(p))}</a> <a class="btn ghost" rel="nofollow" href="${iApp(up, "stad", o.n)}">${esc(x.city.open(p))}</a></p>${guideLine(lang, o.cl.map(c => c.id), up)}
<h2>${esc(x.city.ar(p))}</h2>${arList(o.ar.map(a => [a, o]), up)}
${near.length ? `<h2>${x.city.near} <small>${x.city.nearSub}</small></h2>${arList(near.slice(0, 12), up, true)}${near.length > 12 ? `<p class="meta till">${x.city.fler(near.length - 12)} <a rel="nofollow" href="${iApp(up, "stad", o.n)}">${esc(x.city.open(p))}</a></p>` : ""}` : ""}
${all.length ? `<h2>${esc(x.city.ma(p, all.length > own.length))}</h2>${matchList(all.slice(0, 15), up, null, plats)}<p class="meta till">${x.city.maNote}${all.length > 15 ? ` <a rel="nofollow" href="${iApp(up, "stad", o.n)}">${x.city.more}</a>` : ""}</p>` : ""}
<h2>${esc(x.city.cl(p))}</h2><ul class="clubs">${o.cl.map(c => `<li>${crestImg(c.id, up, 28)}${clubSlug[c.id] ? clubLink(c.id, up) : `<a rel="nofollow" href="${iApp(up, "klubb", c.id)}">${esc(c.n)}</a>`} <span class="meta">${esc(t(c.l) || "")}</span></li>`).join("")}</ul>
${grann.length ? `<h2>${esc(x.city.close(p))}</h2><ul class="clubs cols">${grann.map(([q, v]) => `<li>${cityLink(q.n, q.country, up)} <span class="meta">${x.city.nAr(q.ar.length)}, ${x.city.km(v)}</span></li>`).join("")}</ul>` : ""}`;
  const ld = { "@context": "https://schema.org", "@type": "City", name: p, url: BASE + dir + "/", containedInPlace: { "@type": "Country", name: t(o.country) }, geo: { "@type": "GeoCoordinates", latitude: GEO[o.n][0], longitude: GEO[o.n][1] },
    containsPlace: o.ar.map(a => ({ "@type": "StadiumOrArena", name: a.s, ...(a.slug ? { url: `${BASE}${D.arena}/${a.slug}/` } : {}), address: { "@type": "PostalAddress", addressLocality: p, addressCountry: t(o.country) }, ...(a.cap ? { maximumAttendeeCapacity: a.cap } : {}) })) };
  write(dir, page(lang, dir, alt, x.city.title(pl), x.city.desc(p, o), body, { ld, open: "stad=" + encodeURIComponent(o.n), crumbs: [[t(o.country), countries[o.country] ? `${D.country}/${cSlug[o.country]}/` : ""], [p]] }), (o.ar.length > 9 ? 0.9 : o.ar.length > 4 ? 0.8 : 0.7) - (lang === "en" ? 0.1 : 0));
}
{ // översikten: alla städer med en egen sida, land för land. Länder med en eller två städer samlas sist
  const dir = D.city, alt = OD.city, up = "../".repeat(dir.split("/").length), by = {}; for (const o of cityPages) (by[o.country] = by[o.country] || []).push(o);
  const L = Object.entries(by).sort((a, b) => b[1].length - a[1].length || t(a[0]).localeCompare(t(b[0]), lang)), nm = o => ort({ city: o.n, country: o.country }, t), stor = L.filter(k => k[1].length > 2), ovr = L.filter(k => k[1].length < 3).flatMap(k => k[1]).sort((a, b) => nm(a).localeCompare(nm(b), lang));
  const knapp = (o, land) => `<li><a href="${up}${dir}/${SL[lang].city[o.n]}/">${esc(nm(o))} <span class="meta">${land && t(o.country) !== nm(o) ? esc(t(o.country)) + " " : ""}${o.ar.length}</span></a></li>`;
  write(dir, page(lang, dir, alt, x.allC.title(cityPages.length), x.allC.desc(cityPages.length, L.length), `<h1>${x.allC.h}</h1><p class="sub">${x.allC.sub(cityPages.length, L.length)}</p>${stor.map(([k, os]) => `<h2>${ctryLink(k, up)}</h2><ul class="orter">${os.map(o => knapp(o)).join("")}</ul>`).join("")}<h2>${x.allC.ovr}</h2><ul class="orter">${ovr.map(o => knapp(o, true)).join("")}</ul>`, { crumbs: [[x.allC.h]] }), 0.7 - (lang === "en" ? 0.1 : 0)); }
// ---------- seriesidor ----------
for (const L of Object.values(leagues)) {
  const dir = D.league + "/" + lSlug[L.l], alt = OD.league + "/" + SL[other].league[L.l], up = "../".repeat(dir.split("/").length), ids = new Set(L.clubs.map(c => c.id));
  // seriens egna matcher; bara om schemat saknar dem visas andra matcher mellan seriens lag (cup, slutspel under annat namn)
  const own = upcoming.filter(r => r[5] === L.l), next = (own.length ? own : upcoming.filter(r => ids.has(r[0]) && ids.has(r[1]))).slice(0, 12);
  const body = `<section class="hero">${flagga(L.country, up)}<div><h1>${esc(t(L.l))}</h1><p class="sub">${esc(t(L.country))}${L.t ? " · " + x.tier(L.t) : ""} · ${x.nTeams(L.clubs.length)}</p></div></section>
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
  const cs = cityPages.filter(o => o.country === k.n);
  const ar = arenas.filter(a => a.country === k.n).sort((a, b) => (b.cap || 0) - (a.cap || 0)).slice(0, 12);
  const body = `<section class="hero">${flagga(k.n, up)}<div><h1>${esc(x.football(t(k.n)))}</h1><p class="sub">${x.nClubsLeagues(k.clubs, ls.length)}</p></div></section>
<h2>${x.leagues}</h2><ul class="clubs">${ls.map(L => `<li><a href="${up}${D.league}/${lSlug[L.l]}/">${esc(t(L.l))}</a> <span class="meta">${x.tier(L.t)} · ${x.nTeams(L.clubs.length)}</span></li>`).join("")}</ul>
${cs.length ? `<h2>${x.allC.sec}</h2><ul class="orter">${cs.map(o => `<li><a href="${up}${D.city}/${SL[lang].city[o.n]}/">${esc(ort({ city: o.n, country: o.country }, t))} <span class="meta">${o.ar.length}</span></a></li>`).join("")}</ul>` : ""}
${ar.length ? `<h2>${x.biggest}</h2><ul class="clubs">${ar.map(a => `<li><a href="${up}${D.arena}/${a.slug}/">${esc(a.s)}</a> <span class="meta">${esc(ort(a, t) || "")}${a.cap ? " · " + nfL(a.cap, lang) : ""}</span></li>`).join("")}</ul>` : ""}`;
  write(dir, page(lang, dir, alt, x.countryTitle(t(k.n)), x.countryDesc(t(k.n)), body, { crumbs: [[t(k.n)]] }), 0.6 - (lang === "en" ? 0.1 : 0));
}
{
  const dir = D.all, alt = OD.all, up = "../".repeat(dir.split("/").length), list = Object.values(countries).sort((a, b) => b.clubs - a.clubs);
  const nc = nfL(Object.keys(C).length, lang), na = nfL(arenas.length, lang);
  write(dir, page(lang, dir, alt, x.allTitle, x.allDesc(nc, na, list.length),
    `<h1>${x.allH1}</h1><p class="sub">${x.allSub(nc, na, list.length)}</p><p class="cta"><a class="btn ghost" href="${up}${D.city}/">${x.allC.sec}</a></p><ul class="clubs cols">${list.map(k => `<li><a href="${up}${D.country}/${cSlug[k.n]}/">${esc(t(k.n))}</a> <span class="meta">${x.nClubs(k.clubs)}</span></li>`).join("")}</ul>`), 0.7 - (lang === "en" ? 0.1 : 0));
}
// sidan som visas när en adress inte finns (GitHub Pages: 404.html). <base> gör att länkarna fungerar oavsett var man hamnat
if (lang === "sv") {
  const nf = (h, sub, a) => `<h1>${h}</h1><p class="sub">${sub}</p><p class="cta">${a.map(([u, n], i) => `<a class="btn ${i ? "ghost" : "big"}" href="${u}">${n}</a>`).join("")}</p>`;
  const b = `<div id="nf-sv">${nf("Offside!", "Sidan finns inte, eller så har den flyttat.", [["./", "Öppna appen"], ["klubbar/", "Klubbar och arenor"], ...(HASG ? [["guide/", "Fotbollsguider"]] : [])])}</div><div id="nf-en" lang="en" hidden>${nf("Offside!", "This page doesn't exist, or it has moved.", [["./?lang=en", "Open the app"], ["en/clubs/", "Clubs and stadiums"], ...(HASG ? [["en/guide/", "Football guides"]] : [])])}</div>
<script>if(location.pathname.indexOf("/en/")===0||!/^(sv|nb|nn|no|da)/i.test(navigator.language||"sv")){document.getElementById("nf-en").hidden=false;document.getElementById("nf-sv").hidden=true;document.documentElement.lang="en";addEventListener("DOMContentLoaded",function(){document.querySelector("footer").innerHTML=document.getElementById("nf-fot").innerHTML;document.querySelector(".top .oapp").textContent=${JSON.stringify(X.en.open)}})}</script><template id="nf-fot"><p><b>Groundly.</b> ${X.en.foot1}${HASG ? ` <a href="en/guide/">Football guides</a>` : ""} · <a href="${DIR.en.city}/">${X.en.allC.link}</a></p><p>${X.en.foot2}</p><p>${X.en.contact}: <a href="mailto:contact@groundly.football">contact@groundly.football</a></p></template>`;
  fs.writeFileSync(path.join(SITE, "404.html"), page("sv", "", null, "Sidan finns inte | Groundly", "Sidan finns inte, eller så har den flyttat.", b, { noindex: true }).replace('<meta charset="utf-8">', '<meta charset="utf-8"><base href="/">').replace(/<link rel="canonical"[^>]*>/, ""));
}
// arenor som bytt namn (src/renamed.js): den gamla adressen skickar vidare till den nya och tas inte med i sitemap
for (const [old, now] of Object.entries(require(path.join(__dirname, "..", "src", "renamed.js")))) {
  for (const a of arenas.filter(y => y.s === now)) {
    const os = slug(old); if (!os || os === a.slug || arenas.some(y => y.slug === os)) continue;
    const d = path.join(SITE, D.arena, os); fs.mkdirSync(d, { recursive: true });
    fs.writeFileSync(path.join(d, "index.html"), `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><title>${esc(now)}</title><link rel="canonical" href="${BASE}${D.arena}/${a.slug}/"><meta http-equiv="refresh" content="0; url=../${a.slug}/"></head><body><a href="../${a.slug}/">${esc(now)}</a></body></html>`);
  }
}
// klubbar som fått en annan arena eller ort genom en rättning (src/fix_clubs.js eller godkänd i appen): den gamla arenasidan skickar vidare, om ingen annan har adressen
for (const id in rows.raw || {}) { const r = rows.raw[id], a = arenaAt[id]; if (!a || !r[8]) continue; for (const os of new Set([slug(r[8]), slug(r[8] + " " + (r[4] || ""))])) { if (os === a.slug || arenas.some(y => y.slug === os) || arenas.some(y => slug(y.s) === os)) continue;
  const d = path.join(SITE, D.arena, os); if (fs.existsSync(path.join(d, "index.html"))) continue; fs.mkdirSync(d, { recursive: true });
  fs.writeFileSync(path.join(d, "index.html"), `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><title>${esc(a.s)}</title><link rel="canonical" href="${BASE}${D.arena}/${a.slug}/"><meta http-equiv="refresh" content="0; url=../${a.slug}/"></head><body><a href="../${a.slug}/">${esc(a.s)}</a></body></html>`); } }
// arenor som hade en sida per ort men är en och samma (2026-12-29): gammal adress -> en av klubbarna som spelar där
for (const [os, id] of Object.entries({ "al-ahed-stadium-aley": "lb-alakhaaalahl", "al-seeb-stadium-al-musannah": "om-almusannah", "al-seeb-stadium-fanja": "om-fanja", "al-seeb-stadium-samail": "om-samail", "extra-arena-ranheim": "no4-ranheimii", "football-centre-mff-khovd": "mn-khovd",
  "red-bull-arena-wals-siezenheim": "at2-liefering", "sohar-regional-sports-complex-sohar": "om-sohar", "sportpark-de-toekomst-amsterdam": "jaja", "stad-al-bahrayn-al-watani-bahrain-national-stadium-hidd": "bh-alhidd", "stad-al-bahrayn-al-watani-bahrain-national-stadium-malkiya": "bh-malkiya",
  "stad-al-bahrayn-al-watani-bahrain-national-stadium-muharraq": "bh-almuharraq", "stad-al-bahrayn-al-watani-bahrain-national-stadium-riffa": "bh-riffa", "stadio-comunale-fiorenzuola-d-arda": "it4-fiorenzuola", "strommen-stadion-strommen": "no-lrenskogif", "kigali-pele-stadium-kigali": "rw-apr" })) {
  const a = arenaAt[id]; if (!a || a.slug === os || arenas.some(y => y.slug === os)) continue; const d = path.join(SITE, D.arena, os); fs.mkdirSync(d, { recursive: true });
  fs.writeFileSync(path.join(d, "index.html"), `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><title>${esc(a.s)}</title><link rel="canonical" href="${BASE}${D.arena}/${a.slug}/"><meta http-equiv="refresh" content="0; url=../${a.slug}/"></head><body><a href="../${a.slug}/">${esc(a.s)}</a></body></html>`); }
// klubbar vars namn var fel eller har ändrats: samma sak, gammal adress -> klubbens id
for (const [os, id] of Object.entries({ "motala-aik-fk": "motala" })) { const c = C[id], ny = clubSlug[id]; if (!c || !ny || os === ny) continue;
  const d = path.join(SITE, D.club, os); fs.mkdirSync(d, { recursive: true });
  fs.writeFileSync(path.join(d, "index.html"), `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><title>${esc(c.n)}</title><link rel="canonical" href="${BASE}${D.club}/${ny}/"><meta http-equiv="refresh" content="0; url=../${ny}/"></head><body><a href="../${ny}/">${esc(c.n)}</a></body></html>`); }
}
for (const c of Object.values(C)) c.n = c.n0; // guiderna sköter sina egna namn
// ---------- stil, sitemap, robots ----------
fs.mkdirSync(path.join(SITE, "p"), { recursive: true });
fs.writeFileSync(path.join(SITE, "p", "style.css"), `@font-face{font-family:BS;src:url(../fonts/BigShoulders.woff) format("woff");font-display:swap}
@font-face{font-family:PS;src:url(../fonts/PublicSans.woff) format("woff");font-display:swap}
:root{--bg:#eff3ee;--surface:#fff;--line:#d3dfd6;--fg:#10231a;--muted:#566b5e;--accent:#1f7a45;--btn:#1f7a45;--btnfg:#fff;--top:#173d2b;--topline:#173d2b;--sub:#47594e;--hair:#cddbd1;--tk:#fff;--tkline:#c3d6c9;color-scheme:light}
:root[data-theme="dark"]{--bg:#0b1224;--surface:#152038;--line:#26324d;--fg:#e8edf5;--muted:#8f9bb3;--accent:#6FD08C;--btn:#6FD08C;--btnfg:#0b1a12;--top:rgba(11,18,36,.92);--topline:#1f6a3e;--sub:#b4bed0;--hair:#2f3d5e;--tk:#e9f3ec;--tkline:#e9f3ec;color-scheme:dark}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--fg);font:15px/1.5 PS,system-ui,sans-serif}
a{color:var(--accent);text-decoration:none}a:hover{text-decoration:underline}
.top{position:sticky;top:0;display:flex;justify-content:space-between;align-items:center;padding:10px max(16px,calc((100% - 968px)/2));background:var(--top);backdrop-filter:blur(8px);border-bottom:2px solid var(--topline);z-index:2}
.back{display:grid;place-items:center;width:44px;height:44px;margin:-6px -4px -6px -8px;border-radius:50%;color:#fff;flex:none}.back[hidden]{display:none}.inapp .oapp{display:none}.back:hover{background:rgba(255,255,255,.14)}.top .brand{margin-right:auto}
.brand{display:flex;align-items:center;gap:10px;color:#fff;font:800 26px BS,sans-serif;text-transform:uppercase;letter-spacing:.5px}.brand img{border-radius:8px}.brand b{font-weight:inherit}
.hd{display:flex;align-items:center;gap:14px}.lang{color:#fff;font-size:13px;font-weight:600;white-space:nowrap}.top{gap:12px}.top .btn{white-space:nowrap}
.btn{display:inline-flex;align-items:center;justify-content:center;text-align:center;min-height:42px;padding:8px 16px;border:1px solid var(--btn);border-radius:10px;background:var(--btn);color:var(--btnfg);font:600 15px/1.25 PS,system-ui,sans-serif}.top .btn{background:#6fd08c;border-color:#6fd08c;color:#0b1a12;min-height:38px;font-size:14px}.btn:hover{text-decoration:none;filter:brightness(1.08)}
.btn.big{min-height:46px;padding:10px 18px}.btn.ghost{background:var(--surface);color:var(--fg);border-color:var(--line)}
main{max-width:1000px;margin:0 auto;padding:18px 16px 40px}
.crumbs{font-size:13px;color:var(--muted);margin-bottom:14px}
.hero{display:flex;align-items:center;gap:18px;margin:6px 0 18px}.hero>div{min-width:0}.hero h1{font:800 46px/1 BS,sans-serif;text-transform:uppercase;margin:0;overflow-wrap:anywhere;hyphens:auto}.sub{color:var(--muted);margin:6px 0 0}
.foto{margin:0 0 20px;max-width:720px}.foto img{display:block;width:100%;height:auto;aspect-ratio:16/9;object-fit:cover;border-radius:12px;background:#dfe6e0}.foto.bred img{aspect-ratio:800/290}.foto figcaption{margin-top:6px;font-size:13px;line-height:1.4;color:var(--muted)}.foto figcaption a{color:inherit;text-decoration:underline;text-underline-offset:2px}
.flagga{width:64px;height:64px;border-radius:50%;box-shadow:0 0 0 1px var(--line);flex:none}@media(max-width:560px){.flagga{width:56px;height:56px}}
h1{font:800 40px/1.05 BS,sans-serif;text-transform:uppercase;margin:14px 0 6px}h2 a{color:inherit}h2{font:800 26px BS,sans-serif;text-transform:uppercase;margin:30px 0 10px}h2 small{color:var(--muted);font:500 13px PS,sans-serif;text-transform:none}
.facts{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:8px;margin:0}.facts div{background:var(--surface);border:1px solid var(--line);border-radius:12px;padding:10px 12px}.facts dt{color:var(--muted);font-size:13px}.facts dd{margin:2px 0 0;font-weight:600}@media(max-width:497px){.facts div:last-child:nth-child(odd){grid-column:1/-1}}
.sub+.clubs{margin-top:16px}.cta{margin:22px 0;display:flex;gap:10px;flex-wrap:wrap;align-items:center}
.ml,.clubs{list-style:none;padding:0;margin:0;display:grid;gap:6px}.ml li{display:grid;grid-template-columns:185px 1fr auto;gap:10px;align-items:center;background:var(--surface);border:1px solid var(--line);border-radius:12px;padding:9px 12px}
.when{color:var(--muted);font-size:13px}.who{display:flex;align-items:center;gap:7px;flex-wrap:wrap;font-weight:600}.who a{color:var(--fg)}.lag{display:flex;align-items:center;gap:8px;min-width:0}.lag .crest{width:22px;height:22px}.mot{font-style:normal}.meta{color:var(--muted);font-size:13px}
.res{color:#fff;font-weight:800;padding:2px 9px;border-radius:8px}.rV{background:#1f6a3e}.rF{background:#6a1f2a}.rO{background:#3a4560}
/* listor: ett vitt kort med rader, som i appen. Hela raden går att trycka på */
.clubs{gap:0;background:var(--surface);border:1px solid var(--line);border-radius:12px;padding:0 14px;overflow:hidden}.clubs li{position:relative;display:flex;align-items:center;gap:10px;min-height:46px;padding:8px 0;border-bottom:1px solid var(--line);margin-bottom:-1px}.clubs a{font-weight:600;color:var(--fg);min-width:0}.clubs li .meta{margin-left:auto;text-align:right}
.clubs li>a::after,.arl .t>a::after{content:"";position:absolute;inset:0}.arl .meta a{position:relative;z-index:1}@media(hover:hover){.clubs li:hover>a,.arl li:hover .t>a{color:var(--accent)}}
@media(min-width:760px){.clubs{grid-template-columns:1fr 1fr;column-gap:36px}.clubs.cols{grid-template-columns:repeat(3,1fr)}.clubs:has(>li:only-child){grid-template-columns:1fr}}
.gline{background:#01381f;border-radius:14px;padding:14px 16px;margin:0 0 8px;display:grid;gap:2px}.gline a{color:#6FD08C;font-weight:700;font-size:16px}.gline .meta{color:#cfe3d6}
.lead{max-width:46em;margin:0 0 10px;font-size:16px}.till{margin:12px 0 0}.till a{font-weight:600}
.arl{list-style:none;padding:0;margin:0;display:grid;gap:6px}.arl li{position:relative;display:flex;align-items:center;gap:12px;background:var(--surface);border:1px solid var(--line);border-radius:12px;padding:9px 14px 9px 12px}.arl .t{flex:1;min-width:0;display:grid;gap:1px}.arl .t>a{font-weight:600;color:var(--fg);overflow-wrap:anywhere}.arl .cap{color:var(--muted);font-variant-numeric:tabular-nums;white-space:nowrap}.fl{border-radius:50%}.ml.mp li{grid-template-columns:minmax(0,270px) 1fr auto;row-gap:0}.pl{color:var(--muted);font-size:13px}.ml.mp .when{grid-area:1/1}.ml.mp .pl{grid-area:2/1}.ml.mp .who{grid-area:1/2/3/3}.ml.mp .meta{grid-area:1/3/3/4}
@media(min-width:760px){.arl{grid-template-columns:1fr 1fr}}
.orter{list-style:none;padding:0;margin:0;display:flex;flex-wrap:wrap;gap:8px}.orter a{display:flex;align-items:baseline;gap:7px;background:var(--surface);border:1px solid var(--line);border-radius:10px;padding:9px 13px;font-weight:600;color:var(--fg)}.orter .meta{font-weight:400}
.crest{object-fit:contain;flex:none}:root[data-theme="dark"] img.crest:not(.fl){filter:drop-shadow(0 0 .8px rgba(255,255,255,.95)) drop-shadow(0 0 .8px rgba(255,255,255,.6))}.ini{display:inline-grid;place-items:center;border-radius:50%;background:#26324d;color:#e8edf5;font-size:10px;font-weight:700}
.tbl{width:100%;border-collapse:separate;border-spacing:0;font-size:14px;background:var(--surface);border:1px solid var(--line);border-radius:12px;overflow:hidden;padding:4px 6px}.tbl tr:last-child td,.tbl tr:has(+.zl) td{border-bottom:0}.tbl th,.tbl td{padding:7px 6px;border-bottom:1px solid var(--line);text-align:center}.tbl .l{text-align:left}.tbl td.l>span{display:flex;align-items:center;gap:7px}.tbl td.l a{color:var(--fg)}.tbl th{color:var(--muted);font-weight:600;font-size:12px}.tbl tr.zl td{border-top:2px solid color-mix(in srgb,var(--fg) 32%,transparent)}.tzleg{list-style:none;margin:12px 0 0;padding:0;display:flex;flex-wrap:wrap;gap:4px 16px;font-size:13px;color:var(--muted)}.tzleg li{display:inline-flex;align-items:baseline;gap:6px;padding:0;border:0}.tzleg b{color:var(--fg)}
footer{max-width:1000px;margin:0 auto;padding:20px 16px 40px;color:var(--muted);font-size:13px;border-top:1px solid var(--line)}
@media(max-width:560px){.hero h1{font-size:clamp(28px,8.4vw,36px)}}@media(max-width:420px){.brand{font-size:22px;gap:8px}.hd{gap:10px}.top .btn{padding:7px 12px;font-size:13px}}@media(max-width:360px){.top{padding:10px 12px;gap:8px}.brand{font-size:19px;gap:6px}.brand img{width:28px;height:28px}.hd{gap:8px}.lang{font-size:12px}.top .btn{padding:6px 10px;font-size:12px}}@media(max-width:560px){.ml li{grid-template-columns:1fr auto}.ml .when{grid-column:1/-1}.who:has(.lag){flex-direction:column;align-items:flex-start;gap:6px}.mot{display:none}.ml li:has(.mot){grid-template-columns:auto 1fr}.ml li:has(.mot) .when{grid-column:1}.ml li:has(.mot) .who{grid-area:2/1/3/3}.ml li:has(.mot) .meta{grid-area:1/2;text-align:right}.ml.mp li{row-gap:8px}.ml.mp .pl{grid-area:3/1/4/3}}
`);
// ---------- reseguider ----------
// guidens städer (guidens egen stad först, sedan klubbarnas) som knappar till stadssidorna
const cityBtns = (lang, stad, ids, up) => { const L = [...new Set([stad, ...ids.map(id => (C[id] || {}).city)].map(n => cityOf[n]).filter(Boolean))].filter((o, i, A) => !A.slice(0, i).some(q => q.near.includes(o))).slice(0, 3); // orter intill (Norderstedt) finns redan på stadens sida
  return L.length ? `<p class="cta">${L.map(o => `<a class="btn ghost" href="${up}${DIR[lang].city}/${SL[lang].city[o.n]}/">${esc(X[lang].city.alla(ort({ city: o.n, country: o.country }, v => tr(lang, v))))}</a>`).join(" ")}</p>` : ""; };
require("./build-guides.js")({ ROOT, SITE, BASE, C, clubSlug, arenaOf, upcoming: allRows.map(fixRow).filter(r => r[2] ? Date.parse(r[2]) > now - 2 * 36e5 : r[3] >= new Date().toISOString().slice(0, 10)).sort((a, b) => String(a[2] || a[3]).localeCompare(String(b[2] || b[3]))), esc, crestImg, fmtKoL, tr, enClub, page, write, ST, tzFor, cityBtns, foto: { stad: FO.stad, arena: FO.arena, html: fotoHtml, text: fotoText, X } });
const urls = [["", 1.0], ...out];
// datum per sida (scripts/sajtkarta.js). Startsidan är appen, där räknas en ändring i mallen.
const kartan = require("./sajtkarta.js"), KD = kartan.datera(urls.map(([u]) => [u, fs.readFileSync(u ? path.join(SITE, u, "index.html") : path.join(ROOT, "src", "template.html"), "utf8")]), process.env.SIDOR_FORRA, new Date().toISOString().slice(0, 10));
kartan.spara(path.join(SITE, "p", "sidor.json.gz"), KD.minne);
fs.writeFileSync(path.join(SITE, "sitemap.xml"), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map(([u, p]) => `<url><loc>${esc(BASE + u.split("/").map(encodeURIComponent).join("/"))}</loc>${KD.datum[u] ? `<lastmod>${KD.datum[u]}</lastmod>` : ""}<priority>${p.toFixed(1)}</priority></url>`).join("\n")}\n</urlset>\n`);
fs.writeFileSync(path.join(SITE, "robots.txt"), `User-agent: *\nAllow: /\nSitemap: ${BASE}sitemap.xml\n`);
console.log(`sidor: ${Object.keys(C).length} klubbar, ${arenas.length} arenor, ${cityPages.length} städer, ${Object.keys(leagues).length} serier, ${Object.keys(countries).length} länder, på svenska och engelska (${out.length} sidor i sitemap.xml${KD.kand ? `, ${KD.andrade} ändrade sedan förra publiceringen` : ", utan datum: förra avtrycken gick inte att läsa"})`);
