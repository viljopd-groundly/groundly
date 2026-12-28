// Andra steget i scripts/find-arena-ll.js: jämför platserna från Wikidata med klubbarnas arenor och skriver tools/arena_found.json.
//   steg "A" = säker (namnet stämmer, eller klubben har platsen som hemmaplan och namnet är besläktat)
//   steg "B" = klubbens hemmaplan enligt Wikidata men med ett annat namn (sponsornamn, ny arena …), ska granskas
const fs = require("fs"), zlib = require("zlib");
const { norm, key, km, RADIE, OUT, R, GEO } = require("./find-arena-ll.js");
// ord som inte säger vilken arena det är
const GEN = new Set(("stadion stadium stadio estadio estadi stade stadionul arena arenan park parken parc parque parco sportplatz sportpark sportanlage sportzentrum sportforum sports sport sporting complex complexe complejo complexo centro centre center ground grounds field fields pitch municipal municipale municipio miejski mestsky mestski gradski gradskog communal comunale communale comunal campo campos camp de deportes deportivo deportiva sportivo sportiva sportif sportivi esportivo idrottsplats idrottsplatsen ip idrettsplass idraetspark idraettens idraetsanlaeg idrottspark stadyumu stadi stadyum stadiumi stadiya stadions staadion stadionas stadionet stadi city town of the la le les el los da do dos das di du del della delle dei al an der den dem am im in und och og y e i a za football futball fussball fotball fotbollsplan futebol futbol futbola fotbal calcio kunstgras kunstrasen kunstgress konstgras konstgrasplan plan plass planen banen bane vallen vall ny new nuevo nya nowy nove old gamla gamle nr no national nacional nazionale").split(" "));
const words = s => norm(s).split(" ").filter(Boolean);
const core = s => words(s).filter(w => !GEN.has(w));
function lev(a, b) { if (Math.abs(a.length - b.length) > 2) return 9; let p = Array.from({ length: b.length + 1 }, (_, i) => i); for (let i = 1; i <= a.length; i++) { const c = [i]; for (let j = 1; j <= b.length; j++) c[j] = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); p = c; } return p[b.length]; }
const same = (x, w) => x === w || (x.length > 4 && w.length > 4 && (x.startsWith(w) || w.startsWith(x))) || (x.length > 5 && w.length > 5 && lev(x, w) <= (Math.min(x.length, w.length) > 8 ? 2 : 1));
function sim(a, b, cw) {
  const na = norm(a), nb = norm(b); if (!na || !nb) return 0; if (na === nb || na.replace(/ /g, "") === nb.replace(/ /g, "")) return 1;
  let A = core(a), B = core(b); const a1 = A.filter(w => !cw.has(w)), b1 = B.filter(w => !cw.has(w));
  if (a1.length && b1.length) { A = a1; B = b1; } else if (a1.length || b1.length) return 0; // den ena har ett eget namn, den andra bara ortens
  if (!A.length || !B.length) return 0;
  if (A.join("") === B.join("")) return .97;
  const hit = A.filter(w => B.some(x => same(x, w))).length; return hit / Math.max(A.length, B.length) * .85 + (hit === Math.min(A.length, B.length) ? .1 : 0);
}
// klubbnamn utan FC, IF och liknande
const KG = new Set("fc cf afc sc ac as us ss sv fk if bk ff ik sk nk hk ks kf ca cd ud sd ad rcd rc fsv vfl vfb vfr tsv tus svg spvgg sg tsg spvg bsc bsv ssv esv ssd asd srl aps club clube klub calcio football futbol futebol fussball fotball fotboll fodbold soccer team the de and e v ev association sportverein sportvereinigung ofk mfk msk tj sfc bc gd sad saf ltd limited idrettslag idrottsforening idraetsforening il ils bois gif boldklub sportklubb sports sport 1 i".split(" "));
const kcore = s => { const w = words(s), c = w.filter(x => !KG.has(x) && !/^(18|19|20)?\d\d$/.test(x)); return (c.length ? c : w).join(" "); };
const DAM = /\b(dam|women|women s|kvinnor|damer|femenino|feminino|femminile|frauen|ladies|kvinder|vrouwen|feminine|feminines|femeni)\b/;
const BAD = /\b(ice|hockey|curling|swimming|aquatic|golf|tennis|race ?track|racecourse|circuit|motor|speedway|ski|velodrome|baseball|basketball|handball|volleyball|bowling|climbing|bullring|gymnasium|indoor|fitness|equestrian|shooting|rowing|badminton|squash|skate|bowls|cricket ground in|softball|padel|horse|riding|squash)\b/i;
const FOOT = /football|soccer|stadium|stadion|futbol|fotboll/i;
const EJ = new Set(["Q1048525", "Q1763828", "Q2022036", "Q2338524", "Q721207", "Q200023", "Q1193438", "Q682943"]);
module.exports = fil => {
  const E = JSON.parse(zlib.gunzipSync(fs.readFileSync(fil))), G = new Map();
  for (const [id, e] of Object.entries(E)) { e.id = id; const k = Math.floor(e.ll[0]) + "," + Math.floor(e.ll[1]); if (!G.has(k)) G.set(k, []); G.get(k).push(e); e.kn = e.k.map(([q, s, n]) => ({ q, s, n: new Set(n.map(norm)), c: new Set(n.map(kcore)) })); }
  // samma plats kan ligga in två gånger: "nära" slås ihop i granskningen
  const nearby = (ll, r) => { const f = Math.max(.2, Math.cos(ll[0] * Math.PI / 180)), dl = r / 111, o = dl / f, out = []; for (let a = Math.floor(ll[0] - dl); a <= Math.floor(ll[0] + dl); a++) for (let b = Math.floor(ll[1] - o); b <= Math.floor(ll[1] + o); b++) for (const e of G.get(a + "," + b) || []) { const d = km(ll, e.ll); if (d <= r) out.push([e, d]); } return out; };
  const W = new Map();
  for (const r of R) { if (!r[8] || !GEO[r[4]]) continue; const k = key(r[8], r[4]); if (!W.has(k)) W.set(k, { k, s: r[8], city: r[4], c: r[3], ll: GEO[r[4]], clubs: [], cap: null }); const w = W.get(k); w.clubs.push(r); w.cap = Math.max(w.cap || 0, r[9] || 0); }
  const F = {}, stat = {};
  for (const w of W.values()) {
    const cw = new Set(words(w.city)), mk = w.clubs.map(r => { const d = / \(dam\)$/.test(r[1]), nm = r[1].replace(/ \(dam\)$/, ""); return { d, n: norm(nm), c: kcore(nm) }; });
    const generic = !core(w.s).filter(x => !cw.has(x)).length, C = [];
    for (const [e, d] of nearby(w.ll, RADIE)) {
      let sc = 0, nm = ""; for (const n of e.n) { const v = sim(w.s, n, cw); if (v > sc) { sc = v; nm = n; if (v === 1) break; } }
      // spelar klubben här enligt Wikidata? 2 = samma namn, 1 = samma kärna
      let kl = 0, hem = false; for (const k of e.kn) for (const m of mk) { const v = k.n.has(m.n) ? 2 : m.c.length > 2 && k.c.has(m.c) ? 1 : 0; if (v > kl) kl = v; if (v && k.s.includes("h")) hem = true; }
      if (!kl && sc < .5) continue;
      const bad = BAD.test(e.d || "") && !/football|soccer|multi/i.test(e.d || "") || (e.t || []).length && (e.t || []).every(t => EJ.has(t));
      const cap = w.cap && e.cap ? (Math.abs(w.cap - e.cap) / Math.max(w.cap, e.cap) < .15 ? 1 : Math.min(w.cap, e.cap) / Math.max(w.cap, e.cap) < .35 ? -1 : 0) : 0;
      const tot = sc + (kl ? .35 + .1 * kl + (hem ? .1 : 0) : 0) + (e.a ? .2 : FOOT.test(e.d || "") ? .12 : 0) - (bad ? .6 : 0) - (e.rivd ? .35 : 0) - d / 100 - (generic && sc < 1 && !kl ? .3 : 0) - (generic && d > 10 ? .4 : 0) + cap * .12;
      C.push({ e, d, sc, nm, kl, hem, bad, cap, tot });
    }
    C.sort((a, b) => b.tot - a.tot); const b = C[0], rad = x => ({ id: x.e.id, namn: x.nm || x.e.n[0], km: +x.d.toFixed(1), sim: +x.sc.toFixed(2), klubb: x.kl || undefined, d: x.e.d, rivd: x.e.rivd });
    const u = { s: w.s, c: w.c, city: w.city, clubs: w.clubs.slice(0, 3).map(r => r[1]), cap: w.cap || undefined };
    let steg = "";
    if (b && !b.bad) {
      // flera olika platser med samma namn i trakten? då räcker inte namnet
      const lika = C.filter(x => x !== b && x.sc >= b.sc - .02 && !x.bad && km(x.e.ll, b.e.ll) > 1.5 && x.tot > b.tot - .15);
      if (b.kl && b.sc >= .5) steg = "A"; else if (b.sc >= .9 && !b.e.rivd && !lika.length && b.d <= (generic ? 10 : 30) && (b.e.a || b.sc >= .95 || FOOT.test(b.e.d || ""))) steg = "A"; else if (b.sc >= .9 && !lika.length) steg = "C"; else if (b.kl) steg = "B"; else if (b.sc >= .6) steg = "D";
      if (steg === "A" && b.e.rivd && !b.cap) steg = "R"; // riven eller stängd enligt Wikidata
      if (steg && steg !== "A" && lika.length) u.lika = lika.slice(0, 3).map(x => `${x.nm} ${x.d.toFixed(1)} km`);
    }
    F[w.k] = steg === "A" ? { s: w.s, clubs: u.clubs, steg, ll: b.e.ll, ...rad(b), d: undefined } : steg ? { ...u, steg, ll: b.e.ll, ...rad(b) } : { ...u, steg: "-", ll: null }; if (C[1] && steg !== "A") F[w.k].alt = C.slice(1, 4).map(x => ({ id: x.e.id, namn: x.nm || x.e.n[0], ll: x.e.ll, km: +x.d.toFixed(1), sim: +x.sc.toFixed(2), klubb: x.kl || undefined })); stat[steg || "-"] = (stat[steg || "-"] || 0) + 1;
  }
  fs.writeFileSync(OUT, "{\n" + Object.entries(F).sort((a, b) => a[0].localeCompare(b[0])).map(([k, v]) => JSON.stringify(k) + ":" + JSON.stringify(v)).join(",\n") + "\n}\n"); console.log("arenor", W.size, JSON.stringify(stat));
};
