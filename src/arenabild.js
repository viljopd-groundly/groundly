// Bilderna överst på arenakortet: fyra arenor i guidernas stil, från liten plats till stor skål, med omgivning som växer med arenan.
// Arenor i städer som har en guide får stadens egen siluett (tv-tornet i Berlin, Liver Building i Liverpool), hämtad ur guidens bild.
// Byggs in i appens data av scripts/build-web.js. Marken ligger på y = 204 och mitten på x = 450. Ytan är 1400 x 250 (x från -250 till 1150):
// mobilen visar mitten (ungefär 113 till 787), breda skärmar hela.
const fs = require("fs"), path = require("path");
const D = "#01200f", D2 = "#00140a", G0 = "#063a24", G1 = "#07452a", G2 = "#0c5231", O = "#f39015", L = "#f4efe6", MARK = "#022b17";
const n = v => +(+v).toFixed(1);
const r = (x, y, w, h, f, rx) => `<rect x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}"${rx ? ` rx="${rx}"` : ""}${f ? ` fill="${f}"` : ""}/>`;
const p = (d, f) => `<path d="${d}"${f ? ` fill="${f}"` : ""}/>`;
const ln = (d, w) => `<path d="${d}" stroke-width="${w}"/>`; // ligger i en grupp med streckfärg
const streck = (s, c = D) => `<g fill="none" stroke="${c}">${s}</g>`;
// upplyst läktare: orange ljus, stolpar och publikens huvuden i nederkant
function ljus(x, y, w, h, fack, sc = 1) {
  let s = r(x, y, w, h, O), st = ""; for (let i = 1; i < fack; i++) st += `M${n(x + i * w / fack)} ${y}v${h}`;
  let hu = ""; const k = Math.round(w / (9.4 * sc)); for (let i = 0; i < k; i++) { const R = (3.3 + (i * 7 % 3) * .6) * sc, cx = x + (i + .5) * w / k + ((i * 5) % 3 - 1) * .8; hu += `<circle cx="${n(cx)}" cy="${n(y + h - 1.2 * sc - (i * 5 % 4) * .8 * sc)}" r="${n(R)}"/>`; }
  return s + `<g fill="${D}">${hu}</g>` + streck(ln(st, 3.4 * sc));
}
// strålkastarmast i fackverk
function mast(x, topp, fot = 204, b = 52, h = 38, kol = 4, rad = 3) {
  let z = "", y = topp + h + 2; const w = 4.6; for (let i = 0; y < fot - 8; y += 14, i++) z += i % 2 ? `M${x + w - 1} ${y}L${x - w + 1} ${n(Math.min(fot, y + 14))}` : `M${x - w + 1} ${y}L${x + w - 1} ${n(Math.min(fot, y + 14))}`;
  let s = streck(ln(`M${x - w} ${fot}L${x - w + 1.4} ${topp + h}M${x + w} ${fot}L${x + w - 1.4} ${topp + h}`, 3) + ln(z, 1.6)) + r(x - b / 2, topp, b, h, D, 2);
  const cw = (b - 7) / kol, ch = (h - 7) / rad; for (let i = 0; i < kol; i++) for (let j = 0; j < rad; j++) s += r(x - b / 2 + 3.5 + i * cw + 1.4, topp + 3.5 + j * ch + 1.3, cw - 2.8, ch - 2.6, L);
  return s;
}
const M = 450; // mitten
const ARENA = {
  // liten plats: träläktare med sadeltak, klubbstuga och en ljusstolpe
  liten: () => mast(M + 128, 62, 204, 34, 24, 3, 2)
    + p(`M${M - 176} 204V166L${M - 143} 143L${M - 110} 166V204Z`, D) + r(M - 160, 172, 13, 13, O) + r(M - 139, 172, 13, 13, O) + r(M - 121, 142, 7, 24, D)
    + p(`M${M - 88} 140L${M - 66} 112H${M + 66}L${M + 88} 140V147H${M - 88}Z`, D) + ljus(M - 78, 147, 156, 25, 6, .95) + r(M - 82, 145, 6, 40, D) + r(M + 76, 145, 6, 40, D) + r(M - 88, 171, 176, 33, D)
    + streck(ln(`M${M - 252} 190H${M - 176}M${M + 88} 190H${M + 262}`, 3) + ln([...Array(4)].map((_, i) => `M${M - 246 + i * 22} 190V204`).join("") + [...Array(9)].map((_, i) => `M${M + 96 + i * 20} 190V204`).join(""), 2.6)),
  // klassisk läktare med platt tak, gavlar och en mast i varje hörn
  klassisk: () => mast(M - 196, 20) + mast(M + 196, 20)
    + p(`M${M - 232} 204V176L${M - 158} 152V204ZM${M + 232} 204V176L${M + 158} 152V204Z`, D)
    + p(`M${M - 150} 96H${M + 150}L${M + 162} 118H${M - 162}Z`, D) + streck(ln(`M${M - 118} 96V82M${M - 40} 96V82M${M + 40} 96V82M${M + 118} 96V82`, 4) + ln(`M${M - 118} 82L${M - 76} 96M${M - 40} 82L${M + 2} 96M${M + 40} 82L${M - 2} 96M${M + 118} 82L${M + 76} 96`, 2))
    + ljus(M - 146, 118, 292, 27, 9, 1.1) + r(M - 152, 116, 8, 42, D) + r(M + 144, 116, 8, 42, D) + r(M - 160, 144, 320, 60, D),
  // modern läktare med välvt tak och bärande båge
  bage: () => { const X = 190, y0 = 112, topp = 14, b = t => (1 - t) * (1 - t) * y0 + 2 * t * (1 - t) * topp + t * t * y0; let st = ""; for (let i = 1; i < 12; i++) { const t = i / 12; st += `M${n(M - X + 2 * X * t)} ${n(b(t))}V116`; }
    return streck(ln(`M${M - X} ${y0}Q${M} ${topp} ${M + X} ${y0}`, 7) + ln(st, 2.6))
      + p(`M${M - 246} 204V160H${M - 196}V204ZM${M + 246} 204V160H${M + 196}V204Z`, D) + r(M - 240, 168, 21, 12, O) + r(M + 219, 168, 21, 12, O) + streck(ln(`M${M - 229.5} 168v12M${M + 229.5} 168v12`, 3))
      + p(`M${M - 222} 124Q${M} 74 ${M + 222} 124V136H${M - 222}Z`, D) + ljus(M - 206, 134, 412, 26, 13, 1.1) + r(M - 214, 130, 9, 44, D) + r(M + 205, 130, 9, 44, D) + r(M - 214, 159, 428, 45, D); },
  // stor skål med master, vajrar och lysande fasad
  stor: () => { const X = 268, tak = x => 116 - 22 * (1 - ((x - M) / X) ** 2), P = [[-186, -214, 24], [-66, -76, 12], [66, 76, 12], [186, 214, 24]];
    const vaj = P.map(([f, t, y]) => [-74, -38, 34, 72].map(d => { const xx = Math.max(-X + 4, Math.min(X - 4, f + d)); return `M${M + t} ${y}L${n(M + xx)} ${n(tak(M + xx))}`; }).join("")).join("");
    let post = ""; for (let i = 0; i <= 26; i++) { const u = i / 26 * 2 - 1; post += `M${n(M + u * 256)} ${n(126 - 20 * (1 - u * u))}L${n(M + u * 240)} ${n(168 - 8 * (1 - u * u))}`; }
    return streck(ln(P.map(([f, t, y]) => `M${M + f} ${n(tak(M + f) + 6)}L${M + t} ${y}`).join(""), 7) + ln(vaj, 2))
      + p(`M${M - X} 116Q${M} 72 ${M + X} 116L${M + X - 8} 130Q${M} 88 ${M - X + 8} 130Z`, D)
      + p(`M${M - 256} 126Q${M} 86 ${M + 256} 126L${M + 240} 168Q${M} 152 ${M - 240} 168Z`, O) + streck(ln(post, 4)) + p(`M${M - 244} 164Q${M} 148 ${M + 244} 164L${M + 226} 204H${M - 226}Z`, D); },
};
// ---- omgivningen bakom (G2), ritad över hela bredden ----
const gran = (x, h) => { const y = t => n(204 - h * (1 - t)); return `M${x} ${y(0)}L${n(x + h * .15)} ${y(.36)}H${n(x + h * .07)}L${n(x + h * .2)} ${y(.64)}H${n(x + h * .09)}L${n(x + h * .25)} ${y(.92)}H${n(x + h * .03)}V204H${n(x - h * .03)}V${y(.92)}H${n(x - h * .25)}L${n(x - h * .09)} ${y(.64)}H${n(x - h * .2)}L${n(x - h * .07)} ${y(.36)}H${n(x - h * .15)}Z`; };
const hus = (x, w, h, t) => `M${x} 204V${204 - h}L${x + w / 2} ${204 - h - t}L${x + w} ${204 - h}V204Z`;
const block = (x, w, h) => `M${x} 204V${204 - h}H${x + w}V204Z`;
const kyrka = (x, h) => `M${x} 204V${n(204 - h * .52)}L${x + 13} ${204 - h}L${x + 26} ${n(204 - h * .52)}V204ZM${x + 26} 204V${n(204 - h * .36)}L${x + 32} ${n(204 - h * .5)}H${x + 66}L${x + 72} ${n(204 - h * .36)}V204Z`;
const BAK = {
  liten: () => p("M-250 204V178Q-130 160 0 178T250 180T480 176Q620 156 740 178T960 172T1150 180V204Z") + p(kyrka(150, 118)) + p(hus(232, 34, 34, 15)) + p(hus(-120, 40, 38, 16)) + [[-232, 88], [-200, 66], [-168, 98], [-34, 78], [14, 70], [44, 96], [78, 74], [106, 58], [640, 84], [668, 112], [700, 92], [730, 66], [768, 104], [800, 80], [836, 110], [872, 86], [930, 68], [1010, 92], [1044, 114], [1082, 76], [1116, 100]].map(([x, h]) => p(gran(x, h))).join(""),
  klassisk: () => p([hus(-246, 52, 50, 18), block(-188, 40, 58), hus(-142, 56, 48, 20), block(-80, 14, 96), hus(-60, 54, 66, 20), hus(0, 64, 46, 22), hus(70, 48, 60, 20), block(118, 40, 40), kyrka(170, 150), hus(250, 46, 52, 20), hus(560, 50, 58, 20), block(618, 14, 118), hus(632, 70, 56, 20), hus(708, 44, 74, 22), block(752, 48, 46), hus(806, 50, 62, 20), hus(858, 42, 48, 18), block(906, 44, 66), hus(956, 60, 50, 22), kyrka(1024, 116), hus(1102, 48, 56, 18)].join("")),
  bage: () => p([block(-250, 46, 88), hus(-198, 42, 70, 18), block(-150, 50, 116), block(-94, 40, 82), hus(-48, 42, 92, 18), block(0, 44, 70), block(48, 52, 104), hus(104, 40, 74, 18), block(150, 44, 92), kyrka(200, 158), block(610, 46, 84), block(660, 40, 122), block(668, 20, 138), hus(704, 44, 90, 20), block(752, 54, 112), block(812, 40, 76), block(856, 44, 98), hus(906, 44, 78, 18), block(956, 50, 120), block(1012, 42, 86), block(1060, 40, 104), hus(1106, 44, 72, 18)].join("")),
  stor: () => p([block(-250, 40, 112), block(-204, 54, 86), block(-144, 40, 140), block(-98, 46, 104), block(-46, 40, 124), block(0, 46, 96), block(50, 44, 132), block(98, 52, 88), block(154, 36, 150), `M190 204V96H206L212 30L218 96H234V204Z`, block(640, 40, 118), block(648, 24, 134), block(690, 52, 92), block(786, 48, 128), block(838, 30, 156), block(870, 30, 104), block(906, 46, 134), block(958, 40, 96), block(1004, 52, 118), block(1062, 38, 146), block(1106, 44, 92)].join("")) + p("M752 204L757.500 92H766.500L772 204Z") + p("M760 82L762 14L764 82Z") + `<circle cx="762" cy="88" r="16"/>`,
};
// städernas siluetter ur guidernas bilder (src/guidebild): allt mellan cirkeln och arenan, vänstra och högra halvan för sig så att de hamnar på var sin sida
const SIDA = { v: 172, h: 728 };
// Oslo och Sheffield ligger bland kullar (guidens egen kulle är för smal här)
const KULLE = { oslo: "M-250 204V166Q-60 146 120 164T420 150Q560 92 704 96T920 128T1150 146V204Z", sheffield: "M-250 204V150Q-80 128 110 142T450 150Q620 132 760 124T1150 140V204Z" };
function matt(el) { // ungefärlig utbredning: x från och till, överkant
  const g = k => { const m = new RegExp("\\b" + k + '="(-?[\\d.]+)"').exec(el); return m ? +m[1] : 0; };
  if (/^<rect/.test(el)) return [g("x"), g("x") + g("width"), g("y")]; if (/^<(circle|ellipse)/.test(el)) { const R = g("r") || g("rx"); return [g("cx") - R, g("cx") + R, g("cy") - (g("r") || g("ry"))]; }
  const X = [], Y = []; let x = 0, y = 0; // guidernas bilder använder bara stora bokstäver (absoluta lägen)
  for (const [, c, a] of ((/\bd="([^"]+)"/.exec(el) || [])[1] || "").matchAll(/([MLHVQTCSAZ])([^MLHVQTCSAZ]*)/g)) { const N = (a.match(/-?\d*\.?\d+/g) || []).map(Number); if (c === "H") X.push(x = N[N.length - 1]); else if (c === "V") Y.push(y = N[N.length - 1]); else if (c === "A") for (let i = 0; i + 7 <= N.length; i += 7) { X.push(x = N[i + 5]); Y.push(y = N[i + 6]); } else for (let i = 0; i + 2 <= N.length; i += 2) { X.push(x = N[i]); Y.push(y = N[i + 1]); } }
  return [Math.min(...X), Math.max(...X), Math.min(...Y)];
}
function stad(slug) {
  const f = path.join(__dirname, "guidebild", slug + ".svg"); if (!fs.existsSync(f)) return "";
  const el = [...fs.readFileSync(f, "utf8").matchAll(/<(rect|path|circle|ellipse)\b([^>]*)>/g)].map(m => m[0].replace(/\s*\/?>$/, "/>")), mark = el.find(e => e.includes('fill="' + MARK + '"')), y0 = mark ? +/\by="([\d.]+)"/.exec(mark)[1] : 1090;
  // det mitt bakom arenan (Öresundsbron) och breda kullar hoppas över
  const sil = el.slice(1, el.findIndex(e => e.includes(D))).map(e => [...matt(e), e]).filter(([a, b]) => b - a < 700 && !((a + b) / 2 > 400 && (a + b) / 2 < 700)), v = sil.filter(([a, b]) => a + b < 1080), h = sil.filter(([a, b]) => a + b >= 1080);
  const S = n(Math.min(.4, 194 / (y0 - Math.min(...sil.map(x => x[2])))) * 100) / 100; // inga spiror utanför bilden
  const grupp = (L, cx) => { if (!L.length) return ""; const a = Math.min(...L.map(x => x[0])), b = Math.max(...L.map(x => x[1])); return `<g transform="translate(${n(cx - S * (a + b) / 2)} ${n(204 - S * y0)}) scale(${S})">${L.map(x => x[3].replace(` fill="${G2}"`, "")).join("")}</g>`; };
  return (KULLE[slug] ? p(KULLE[slug]) : "") + grupp(v, SIDA.v) + grupp(h, SIDA.h);
}
// ytterkanterna bredvid stadens siluett (syns bara på breda skärmar)
const KANT = p([block(-250, 46, 76), hus(-198, 44, 62, 18), block(-148, 50, 98), hus(-92, 42, 74, 18), block(-44, 40, 88), block(2, 40, 64), hus(848, 40, 66, 18), block(894, 46, 84), hus(946, 42, 60, 18), block(994, 50, 96), hus(1050, 44, 72, 18), block(1100, 50, 80)].join(""));
// ---- publiken och flaggorna längst fram, samma på alla ----
function fram() {
  let s = "", x = 0, i = 2; while (x < 900) { const q = (i * 37) % 11 / 11, R = 6.6 + q * 2.7, y = 226 + ((i * 53) % 7 - 3) * 1.05; s += `<circle cx="${n(x)}" cy="${n(y)}" r="${n(R)}"/><ellipse cx="${n(x)}" cy="${n(y + R * 2.1)}" rx="${n(R * 1.75)}" ry="${n(R * 1.5)}"/>`; x += 13.8 + q * 4.5; i++; }
  const bredd = n(x), flagga = (x, y, v) => `<g transform="translate(${x} ${y}) scale(${v} 1)"><path d="M-.6 64L12.4 0h2.8L2.4 64ZM13 1Q26 -5 38 2T62 0L58 26Q46 31 34 25T8 27Z"/></g>`;
  // publiken ritas en gång och upprepas åt sidorna
  return `<g fill="${D2}"><g id="axfolk">${s}</g><use href="#axfolk" x="${-bredd}"/><use href="#axfolk" x="${bredd}"/>${r(-250, 236, 1400, 14)}${flagga(148, 158, 1)}${flagga(752, 161, -1)}</g>`;
}
const STORLEK = ["liten", "klassisk", "bage", "stor"];
module.exports = {
  STORLEK,
  // samma regel som arenaPic i src/template.html: antalet platser, annars nivån på laget som spelar där
  storlek: (platser, niva) => platser ? (platser <= 3000 ? 0 : platser <= 15000 ? 1 : platser <= 40000 ? 2 : 3) : (niva || 9) <= 2 ? 1 : 0,
  // varannan arena får omgivningen spegelvänd
  vand: nyckel => [...String(nyckel)].reduce((a, c) => a + c.charCodeAt(0), 0) % 2,
  // bitarna som appen sätter ihop: himlen, omgivningen per storlek, arenan per storlek och publiken
  delar: () => ({ bak: STORLEK.map(k => BAK[k]()), stad: Object.fromEntries(require("./guides.js").map(g => [g.city, stad(g.slug)]).filter(x => x[1]).map(([c, s]) => [c, KANT + s])), arena: STORLEK.map(k => ARENA[k]()), fram: r(-250, 204, 1400, 46, MARK) + fram() }),
  // stadens bild, som cyPic på stadskortet i appen: siluetten och stadens arenor framför (storlekarna, störst först), den största i mitten
  stadsbild: (T, vand, ort, d = module.exports.delar()) => { const n = T.length, k = Math.max(1, ...T), s = ort && d.stad[ort], hus = `${d.bak[k]}<g transform="translate(395 0)">${d.bak[k]}</g>`;
    const P = n < 2 ? [[450, .8]] : n === 2 ? [[330, .58], [640, .46]] : [[450, .52], [214, .38], [686, .38], [-20, .36], [920, .36], [-236, .34], [1136, .34]];
    const ar = i => { const q = P[i][1] * (T[i] === 1 ? 1.12 : 1); return `<use href="#a${T[i]}" transform="translate(${(P[i][0] - q * 450).toFixed(1)} ${(204 * (1 - q)).toFixed(1)}) scale(${q.toFixed(3)})"/>`; };
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-250 0 1400 250" preserveAspectRatio="xMidYMax slice" aria-hidden="true"><defs>${[...new Set(T)].map(t => `<g id="a${t}">${d.arena[t]}</g>`).join("")}</defs>${r(-250, 0, 1400, 250, G0)}<circle cx="450" cy="262" r="262" fill="${G1}"/><g fill="${G2}"${vand && !s ? ' transform="translate(900) scale(-1 1)"' : ""}>${s ? `<g transform="translate(0 61) scale(1 .7)">${hus}</g>${s}` : hus}</g>${T.map((_, i) => ar(n - 1 - i)).join("")}${d.fram.replace(/<g transform="translate\((148|752) 1\d\d\) scale\(-?1 1\)">.*?<\/g>/g, "")}</svg>`; },
  // hela bilden (storlek 0 till 3). vand = omgivningen spegelvänd, så att inte alla arenor får samma bild. En stad med guide har sin egen siluett
  bild: (k, vand, ort, d = module.exports.delar()) => { const s = ort && d.stad[ort]; return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-250 0 1400 250" preserveAspectRatio="xMidYMax slice" aria-hidden="true">${r(-250, 0, 1400, 250, G0)}<circle cx="450" cy="262" r="262" fill="${G1}"/><g fill="${G2}"${vand && !s ? ' transform="translate(900) scale(-1 1)"' : ""}>${s || d.bak[k]}</g>${d.arena[k]}${d.fram}</svg>`; },
};
