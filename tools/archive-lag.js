// Fyller i vårt lag-id på lag i arkivet som saknar det. Äldre säsonger hämtades innan klubbarna fanns i Groundly, så t.ex. Tranmere, Rapid Wien och
// Young Boys låg i arkivet utan koppling: de syntes inte under "Sök lag" och fick varken arena eller plats på kartan.
// Körs i slutet av nattjobbet (tools/archive-index.js) och kan köras för hand: node tools/archive-lag.js [site-mapp] [torr]
// Försiktigt: namnet måste vara detsamma (utan FC, IF, årtal och liknande) och bara passa en enda klubb i landet. Hellre inget id än fel.
const fs = require("fs"), path = require("path");
const STOP = new Set("fc cf sc sv vfl vfb tsg fk ac as bc kv sk afc club clube de ssc rb ev cd ud rc rcd ca sd calcio us ss acf ogc losc sbv bvo sad fsv bsc spvgg tsv sg vv cfc if ik bk ff fk il aif ifk nk hnk pfc kf fotboll fotball football futbol the of and aa ae ao aek pae mke mks ks ts ssv sco stade 1 1893 1899 1900 1901 1903 1904 1905 1906 1907 1909 1910 1913 1917 1919 1846 1848 1860 1889 1928 1945 1967 04 05 07 08 09 29 31 96 98 63 65".split(" "));
// orden som skiljer två klubbar i samma stad får aldrig strykas (AEK, 1860): då räknas de som en del av namnet
const SPAR = { "aek": 1, "1860": 1, "stade": 1, "ao": 1, "mks": 1, "ks": 1 };
const ren = (s, stop) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/ø/gi, "o").replace(/æ/gi, "ae").replace(/ł/gi, "l").replace(/ı/g, "i").replace(/đ/gi, "d").replace(/ß/g, "ss").toLowerCase().replace(/[’'`´.]/g, "").replace(/\butd\b/g, "united").replace(/\bsheffield wed\b/g, "sheffield wednesday").replace(/&/g, " and ").replace(/[^a-z0-9 ]/g, " ").split(/\s+/).filter(w => w && !(stop && STOP.has(w) && !SPAR[w])).join(" ");
// Assyriska BK, FF och IF är tre olika klubbar: har båda namnen en sådan beteckning måste de ha minst en gemensam. I Norden räknas även FC och FK som skilda.
const TYP = new Set("ifk aif bk ik if ff fk il gif bois is fc afc cf sc sv vfl vfb tsg tsv ssv fsv spvgg sg cd ud sd rc rcd ca ac as us ss ssc bc sk nk hnk kf vv".split(" ")), FOT = { fc: 1, fk: 1, afc: 1, cf: 1, kf: 1, nk: 1 };
const typer = (s, nord) => new Set(ren(s).split(" ").filter(w => TYP.has(w)).map(w => !nord && FOT[w] ? "F" : w));
const RES = / (II|III|B|U1\d|U2\d|2)$/;
// namn som källan skriver på ett helt eget sätt (land|namn i arkivet: vårt id). Tomt = en annan klubb än den som namnet liknar.
const ALIAS = { "en|Wimbledon FC": "", "en|Macclesfield Town": "maccl", "en|Hereford United": "heref", "en|Chester City": "chest2", "en|King's Lynn": "kings", "en|Sheffield Utd": "shu", "en|West Brom": "wba", "en|Havant & Waterlooville": "en7-havantwville",
  "at|Kapfenberger SV 1919": "at2-svkapfenberg", "at|FC Blau Weiß Linz": "at2-bwlinz", "it|Brescia Calcio": "it-unionbresc", "it|Delfino Pescara": "it-pescara", "it|Carpi FC": "it-athleticca", "it|Carpi": "it-athleticca", "it|Reggina 1914": "it4-reggina", "it|US Alessandria 1912": "it4-alessandria", "it|FC Bari 1908": "it-bari", "it|AS Varese 1910": "it4-cittadivares",
  "de|Bor. Mönchengladbach": "bmg", "de|BAK '07": "de5-berlinerak07", "de|Tennis Borussia": "de5-tennisboruss", "de|Lichtenberg": "de5-svlichtenber", "de|FC Teutonia 05": "de5-teutoniaotte", "de|1. FC Lok Leipzig": "lokom",
  "es|FC Andorra": "fcan", "es|Yeclano Deportivo": "es4-yeclano", "es|UE Olot": "es4-olot", "es|CDA Navalcarnero": "es4-navalcarnero", "es|CE Manresa": "es4-manresa", "es|Atlético Sanluqueño CF": "es4-sanluqueno",
  "gr|AEK Athen": "aek", "gr|Aris Saloniki": "gr-aris", "gr|OFI Heraklion": "gr-ofikreta", "gr|AE Lárissa": "gr2-larisa", "gr|Panionios GSS": "gr2-panionios", "hu|Ferencvárosi TC": "hu-ferencvaros", "hu|Puskás FC": "hu-puskasakad", "hu|Paksi SE": "hu-paksi",
  "cz|MFK Karviná": "cz2-karvina", "cz|AC Sparta Praha": "cz-sparta", "cz|SK Slavia Praha": "sla", "cz|SFC Opava": "cz2-opava", "cz|FC Fastav Zlín": "cz-zlin", "ch|Neuchâtel Xamax FCS": "ch2-neuchatelxam", "ch|FC Thun Berner Oberland": "ch-thun", "ch|FC Rapperswil-Jona": "ch2-rapperswil",
  "bg|PFC Ludogorets Razgrad": "bg-ludogorets", "bg|Arda Kardzhali": "bg-ardakardzjal", "bg|Cherno More Varna": "bg-tjernomoreva", "cy|Paphos FC": "cy-pafos", "cy|Karmiotissa Polemidion": "cy-karmiotissa", "cy|APOEL Nikosia": "cy-apoel", "cy|Omonia Nikosia": "cy-omonianicosi", "cy|Nea Salamina": "cy-neasalamis",
  "tr|İstanbul Başakşehir": "tr-basaksehir", "tr|BB Erzurumspor": "tr-erzurumspo", "tr|MKE Ankaragücü": "tr3-ankaragucu", "pt|União Torreense": "scu", "ro|CS Universitatea Craiova": "ro-universitate", "ro|FC Universitatea Craiova": "", "rs|IMT Beograd": "rs-imtnovibeo", "rs|Crvena Zvezda": "rs-zvezda", "sk|MFK Zemplín Michalovce": "sk-zemplinmicha",
  "se|Umea FF": "umefc", "se|Nyköping": "nykbis", "se|Sylvia": "sylvia", "se|Ariana": "afcm", "se|Lindome": "lindo", "se|Enskede": "enske", "se|Karlslund": "karlsl", "se|Boden": "boden",
  "ru|Zenit St. Petersburg": "ru-zenit", "uefa|Dinamo Kiev": "ua-dynamokyiv", "uefa|FC Sheriff": "md-sherifftiras", "uefa|Shakhtar Donetsk": "sha", "uefa|FC Shakhtar Donetsk": "sha",
  "de|BSG Chemie Leipzig": "chemi", "de|TuS Bersenbrück": "de5-bersenbruck", "dk|B.93 København": "dk3-b93", "dk|BK Frem København": "dk4-frem", "dk|Middelfart Boldklub": "dk3-middelfartbk", "dk|VSK Aarhus": "dk3-vskarhus", "dk|Hillerød GI": "hilf", "dk|AB Copenhagen": "ab",
  "es|UB Conquense": "es4-conquense", "es|Arenas de Getxo": "sp-arenasclub", "es|CP Mijas Las Lagunas": "es4-mijaslaslagu", "es|Zaragoza": "sp-realzarago", "fr|FC Villefranche Beaujolais": "fr-fcvillefra", "fr|Quevilly": "fr-usquevilly", "fr|Le Puy Foot": "fr-lepuyfoot4", "fr|Caen": "fr-smcaen",
  "no|Pors Grenland": "no-pors", "ch|FC Breitenrain Bern": "ch3-breitenrain", "cy|Olympiakos Nikosia": "cy-olympiakosni", "at|ASK Voitsberg": "at2-voitsberg", "at|SC/ESV Parndorf": "at3-parndorf", "pt|Louletano": "po-louletanod", "se|Grebbestad": "grebb" };
function sokare(clubs) {
  const land = {}, namnAv = new Map(), alla = { h: new Map(), d: new Map(), r: new Map() }, lagg = (m, k, id) => { if (!k || k.length < 3) return; const s = m.get(k); if (s) s.add(id); else m.set(k, new Set([id])); };
  for (const c of clubs) {
    if (!c[1] || /landslag/i.test(c[6] || "")) continue; const dam = /\(dam\)/i.test(c[1]), n0 = c[1].replace(/\s*\((dam|herr)\)\s*/i, ""), res = RES.test(n0), n = n0.replace(RES, ""), t = dam ? "d" : res ? "r" : "h";
    if (res && (dam || !/ (II|B|2)$/.test(n0))) continue; namnAv.set(c[0], n); const L = (land[c[3]] = land[c[3]] || { h: new Map(), d: new Map(), r: new Map() })[t], G = alla[t];
    for (const m of [L, G]) { lagg(m, "=" + ren(n), c[0]); lagg(m, "~" + ren(n, 1), c[0]); }
    if (!res) for (const a of String(c[2] || "").split(/\s{2,}|,/)) if (a.trim().length > 3) lagg(L, "=" + ren(a), c[0]); // smeknamn och kortnamn bara inom landet
  }
  return (namn, kod, land0) => {
    const [p, s] = kod.split("."); if (/^(int|wc|ec)$/.test(p) || land0 === "Landslag") return null; const dam = /^w/.test(s || "") || /\bW$|\(w\)|\bWomen\b|\bLadies\b|\bFéminines\b|\bFrauen\b/i.test(namn); namn = namn.replace(/\s*(\bW|\(w\)|\bWomen|\bLadies|\bFrauen|\(dam\))$/i, "").replace(/\s*\([A-Z]{2,3}\)\s*$/, "").trim();
    if (/\bU\d\d\b/.test(namn) || / III$/.test(namn)) return null; const res = RES.test(namn); if (res) { if (dam || p === "uefa") return null; namn = namn.replace(RES, ""); }
    const L = p === "uefa" ? [alla] : [land[land0], p === "en" ? land.Wales : null, p === "wal" ? land.England : null, p === "fr" ? land.Monaco : null, p === "ch" ? land.Liechtenstein : null].filter(Boolean), t = dam ? "d" : res ? "r" : "h";
    const nord = /^(se|no|dk|fi|is|fo)$/.test(p), T = typer(namn, nord);
    if (!res && p + "|" + namn in ALIAS) return ALIAS[p + "|" + namn] || null; if (p === "uefa") { const k = Object.keys(ALIAS).find(k => k.endsWith("|" + namn)); if (k) return ALIAS[k]; }
    for (const k of ["=" + ren(namn), "~" + ren(namn, 1)]) { let S = [...new Set(L.flatMap(x => [...(x[t].get(k) || [])]))]; if (k[0] === "~") S = S.filter(id => { const U = typer(namnAv.get(id) || "", nord); return !T.size || !U.size || [...T].some(x => U.has(x)); }); if (S.length === 1) return S[0]; if (S.length > 1) return null; }
    return null;
  };
}
function fyllLag(j, kod, sok) { let n = 0; const har = new Set((j.t || []).map(t => t && t[1]).filter(Boolean)); for (const t of j.t || []) if (t && t[0] && !t[1]) { const id = sok(t[0], kod, j.c); if (id && !har.has(id)) { t[1] = id; har.add(id); n++; } } return n; }
module.exports = { sokare, fyllLag };
if (require.main === module) {
  const site = path.resolve(process.argv[2] || path.join(__dirname, "..", "site")), torr = process.argv[3] === "torr", A = path.join(site, "archive"), clubs = require("../src/clubs.js"), sok = sokare(clubs), namn = new Map(clubs.map(c => [c[0], c[1]])), par = new Map(), kvar = new Map(); let filer = 0, lag = 0;
  for (const kod of fs.readdirSync(A)) { const d = path.join(A, kod); if (!fs.statSync(d).isDirectory()) continue;
    for (const f of fs.readdirSync(d)) { if (!f.endsWith(".json")) continue; const j = JSON.parse(fs.readFileSync(path.join(d, f), "utf8")), fore = (j.t || []).map(t => !!(t && t[1])); const n = fyllLag(j, kod, sok);
      (j.t || []).forEach((t, i) => { if (fore[i]) return; if (t[1]) { const k = kod.split(".")[0] + " | " + t[0] + " → " + namn.get(t[1]) + " (" + t[1] + ")"; par.set(k, (par.get(k) || 0) + 1); } else kvar.set(kod + " | " + t[0], (kvar.get(kod + " | " + t[0]) || 0) + 1); });
      if (n) { filer++; lag += n; if (!torr) fs.writeFileSync(path.join(d, f), JSON.stringify(j)); } } }
  console.log(`${lag} lag i ${filer} säsonger fick id, ${[...kvar.values()].reduce((a, b) => a + b, 0)} saknar fortfarande`);
  if (torr) fs.writeFileSync("/tmp/arklag.json", JSON.stringify({ par: [...par], kvar: [...kvar].sort((a, b) => b[1] - a[1]) }));
}
