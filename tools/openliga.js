// Tyska avsparkstider från OpenLigaDB (https://www.openligadb.de, Open Database License). API-Football kan ligga en vecka efter
// när DFL och DFB sätter en omgång. Tiden byts bara när API:et har hela omgången samma tid (preliminärt) och OpenLigaDB har en satt omgång.
// Får aldrig stoppa nattjobbet: vid fel används API:ets tider som de är.
const { execFileSync } = require("child_process");
const LG = { "de.1": "bl1", "de.2": "bl2", "de.3": "bl3" };
const most = a => { const c = {}; a.forEach(x => c[x] = (c[x] || 0) + 1); return Math.max(0, ...Object.values(c)); };
// fx = API-Footballs matcher (ändras på plats), ol = OpenLigaDB:s, idA/idO = lag → klubbens id
exports.apply = (fx, ol, idA, idO, now = Date.now()) => {
  const st = { bytta: 0, okända: [] }, byPair = new Map(), rounds = {};
  for (const m of ol) { const o = m.group && m.group.groupOrderID; (rounds[o] = rounds[o] || []).push(m);
    const h = idO(m.team1.teamName), a = idO(m.team2.teamName); for (const [id, t] of [[h, m.team1], [a, m.team2]]) if (!id && !st.okända.includes(t.teamName)) st.okända.push(t.teamName);
    if (h && a) byPair.set(h + "|" + a, m); }
  const set = {}; for (const [o, l] of Object.entries(rounds)) set[o] = most(l.map(m => m.matchDateTimeUTC)) < l.length * 0.8;
  const cnt = {}; for (const f of fx) cnt[f.fixture.date] = (cnt[f.fixture.date] || 0) + 1;
  const need = Math.ceil(new Set(fx.map(f => f.teams.home.id)).size / 2 * 0.8);
  for (const f of fx) { const s = f.fixture.status && f.fixture.status.short; if (!["NS", "TBD"].includes(s)) continue;
    if (s === "NS" && cnt[f.fixture.date] < need) continue; // API:et har redan satt tid
    const h = idA(f.teams.home), a = idA(f.teams.away), m = h && a && byPair.get(h + "|" + a); if (!m || m.matchIsFinished || !set[m.group.groupOrderID]) continue;
    const t = Date.parse(m.matchDateTimeUTC); if (!(t > now) || Math.abs(t - Date.parse(f.fixture.date)) > 6 * 864e5) continue;
    f.fixture.date = new Date(t).toISOString().replace(/\.000Z$/, "+00:00"); f.fixture.status.short = "NS"; st.bytta++; }
  return st; };
exports.fix = (code, season, fx, idA, idO) => { if (!LG[code]) return null;
  try { const ol = JSON.parse(execFileSync("curl", ["-sSf", "-m", "40", "--retry", "2", `https://api.openligadb.de/getmatchdata/${LG[code]}/${season}`], { encoding: "utf8", maxBuffer: 5e7 }));
    return Array.isArray(ol) && ol.length ? exports.apply(fx, ol, idA, idO) : { fel: "tomt svar" }; }
  catch (e) { return { fel: String(e.message).slice(0, 120) }; } };
