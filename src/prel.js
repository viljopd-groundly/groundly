// Preliminära avsparkstider. Källan ger ofta en hel omgång samma dag och tid tills ligan har satt schemat.
// En match räknas som preliminär när minst 80 % av omgången har exakt samma avspark, det är mer än två veckor kvar,
// det inte är seriens sista omgång (då spelas alla samtidigt på riktigt) och serien inte brukar spela hela omgångar samtidigt.
// Rader: [hemma, borta, avspark|null, datum, resultat, serie, nivå]. Appen har samma regel (prelSet i template.html).
const need = teams => Math.max(5, Math.ceil(teams / 2 * 0.8));
const groups = rows => { const L = {}; for (const r of rows) { const x = L[r[5]] = L[r[5]] || { t: new Set(), g: {}, last: "" }; x.t.add(r[0]); x.t.add(r[1]); if (r[2]) { x.g[r[2]] = (x.g[r[2]] || 0) + 1; if (r[2] > x.last) x.last = r[2]; } } return L; };
// serier där minst hälften av de spelade matcherna gått i samlade omgångar
exports.together = (rows, now = Date.now()) => Object.entries(groups(rows.filter(r => r[2] && Date.parse(r[2]) < now))).filter(([, x]) => { const n = need(x.t.size), v = Object.values(x.g), s = v.reduce((a, b) => a + b, 0); return s >= 20 && v.filter(c => c >= n).reduce((a, b) => a + b, 0) / s >= 0.5; }).map(([l]) => l).sort();
exports.prelim = (rows, skip, now = Date.now()) => { const S = new Set(skip), L = groups(rows), out = new Set();
  for (const [l, x] of Object.entries(L)) if (!S.has(l)) for (const [ko, c] of Object.entries(x.g)) if (c >= need(x.t.size) && ko !== x.last && Date.parse(ko) > now + 14 * 864e5) out.add(l + "|" + ko);
  return r => !!r[2] && out.has(r[5] + "|" + r[2]); };
