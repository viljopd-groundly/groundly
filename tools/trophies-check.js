// Meriter mot API-Football: hämtar titellistan (/trophies) för klubbar och skriver tools/trophies_api.json
// + en läsbar jämförelse i GitHub-sammanfattningen. Ingenting i klubbdatan ändras här – avvikelser granskas för hand.
//
//   MODE=meriter  klubbar som har meriter inlagda (standard)
//   MODE=utan     klubbar i högsta serien som saknar meriter (för att hitta sådana som borde ha)
//   COUNTRIES     (valfritt, för MODE=utan) kommaseparerade länder som i klubbdatan, t.ex. "Sverige,Norge,Danmark"
//   LIMIT         max antal klubbar (standard 400)
const fs = require("fs"), path = require("path");
const { execSync } = require("child_process");
const ROOT = path.join(__dirname, "..");
const KEY = process.env.API_FOOTBALL_KEY;
if (!KEY) { console.error("API_FOOTBALL_KEY saknas"); process.exit(1); }
const MODE = process.env.MODE || "meriter", LIMIT = +process.env.LIMIT || 400;
const COUNTRIES = (process.env.COUNTRIES || "").split(",").map(s => s.trim()).filter(Boolean);
const sleep = ms => execSync(`sleep ${ms / 1000}`);

// anropet skrivs aldrig ut (nyckeln får inte hamna i loggen)
function get(q) {
  for (let i = 0; i < 4; i++) {
    let j;
    try { j = JSON.parse(execSync(`curl -sS -m 60 -H "x-apisports-key: $API_FOOTBALL_KEY" "https://v3.football.api-sports.io/${q}"`, { encoding: "utf8", maxBuffer: 64 << 20, env: process.env, stdio: ["ignore", "pipe", "ignore"] })); }
    catch (e) { sleep(3000); continue; }
    const errs = j.errors && (Array.isArray(j.errors) ? j.errors : Object.values(j.errors));
    if (errs && errs.length) { if (!Array.isArray(j.errors) && (j.errors.rateLimit || j.errors.requests)) { sleep(61000); continue; } throw new Error(String(errs[0]).slice(0, 120)); }
    return j;
  }
  throw new Error("API svarade inte");
}

// klubbdatan: en rad per klubb i src/clubs*.js
const clubs = [];
for (const f of fs.readdirSync(path.join(ROOT, "src")).filter(f => /^clubs.*\.js$/.test(f)).sort())
  for (const line of fs.readFileSync(path.join(ROOT, "src", f), "utf8").split("\n")) {
    const s = line.trim().replace(/,$/, ""); if (!s.startsWith('["')) continue;
    try { const a = JSON.parse(s); clubs.push({ id: a[0], name: a[1], country: a[3], league: a[6], tier: a[7], h: Array.isArray(a[11]) ? a[11] : [] }); } catch (e) {}
  }
const API = JSON.parse(fs.readFileSync(path.join(ROOT, "tools", "logo_ids.json"), "utf8"));
let pick = MODE === "utan"
  ? clubs.filter(c => c.tier === 1 && !c.h.length && !/landslag/i.test(c.league || "") && (!COUNTRIES.length || COUNTRIES.includes(c.country)))
  : clubs.filter(c => c.h.length);
pick = pick.filter(c => API[c.id]).slice(0, LIMIT);

// kvoten: avbryt hellre än att äta upp det nattliga jobbets anrop
const st = get("status"), req = st.response && st.response.requests;
const left = req ? req.limit_day - req.current : 0;
console.log(`Kvot kvar idag: ${left} · klubbar att hämta: ${pick.length}`);
if (left < pick.length + 1500) { console.error("För få anrop kvar idag – kör igen i morgon eller sänk LIMIT."); process.exit(1); }

const out = { updated: new Date().toISOString(), mode: MODE, clubs: {} };
const outFile = path.join(ROOT, "tools", MODE === "utan" ? "trophies_api_utan.json" : "trophies_api.json");
let n = 0;
for (const c of pick) {
  let list = [];
  try { list = (get(`trophies?team=${API[c.id]}`).response || []); } catch (e) { out.clubs[c.id] = { name: c.name, err: e.message }; continue; }
  // bara vinster; ungdoms-, reserv- och träningsturneringar räknas inte
  const wins = list.filter(t => /winner/i.test(t.place || "") && !/(U\d{2}|youth|junior|reserve|friendl|club friendlies|women)/i.test((t.league || "") + " " + (t.country || "")));
  const by = {};
  for (const t of wins) { const k = `${t.league}|${t.country || ""}`; const s = String(t.season || ""); (by[k] = by[k] || []).push(s); }
  out.clubs[c.id] = { name: c.name, country: c.country, ours: c.h,
    api: Object.entries(by).map(([k, s]) => { const [league, country] = k.split("|"); const ys = s.map(x => +String(x).slice(-4) || +String(x).slice(0, 4)).filter(Boolean).sort((a, b) => a - b); return { league, country, n: s.length, last: ys[ys.length - 1] || null, seasons: s }; }).sort((a, b) => b.n - a.n) };
  if (++n % 25 === 0) { console.log(`${n}/${pick.length}`); fs.writeFileSync(outFile, JSON.stringify(out)); }
  sleep(700);
}
fs.writeFileSync(outFile, JSON.stringify(out));

// läsbar sammanställning: våra meriter bredvid API:ts vinster (mest vunna först)
const lines = [`## Meriter mot API-Football (${MODE}) – ${Object.keys(out.clubs).length} klubbar`, ""];
for (const [id, c] of Object.entries(out.clubs)) {
  if (c.err) { lines.push(`- **${c.name}** (${id}): fel – ${c.err}`); continue; }
  const api = c.api.slice(0, 8).map(a => `${a.league} ×${a.n}${a.last ? " (senast " + a.last + ")" : ""}`).join("; ") || "inga vinster i API:t";
  lines.push(`- **${c.name}** (${id}, ${c.country}) · vårt: ${c.ours.join(" · ") || "–"} · API: ${api}`);
}
const md = lines.join("\n");
console.log(md);
if (process.env.GITHUB_STEP_SUMMARY) try { fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, md + "\n"); } catch (e) {}
