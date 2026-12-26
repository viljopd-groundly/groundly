// Hämtar klubbmärken från API-Football (gratis, räknas inte mot kvoten) till site/logos/c/<vårt id>.png.
// Bara nya märken hämtas; misslyckade sparas i tools/logo_bad.json och hoppas över i 30 dagar.
// Kör: node tools/fetch-logos.js   (LOGO_MAX begränsar antalet per körning, standard 4000)
const fs = require("fs"), path = require("path"), { execFileSync } = require("child_process");
const ROOT = path.resolve(__dirname, ".."), DIR = path.join(ROOT, "site", "logos", "c");
const ids = JSON.parse(fs.readFileSync(path.join(__dirname, "logo_ids.json"), "utf8"));
const BADF = path.join(__dirname, "logo_bad.json"); let bad = {}; try { bad = JSON.parse(fs.readFileSync(BADF, "utf8")); } catch (e) {}
const MAX = +(process.env.LOGO_MAX || 4000), now = Date.now();
fs.mkdirSync(DIR, { recursive: true });
let got = 0, fail = 0, tried = 0; const fresh = [];
for (const [id, aid] of Object.entries(ids)) {
  if (!/^[\p{L}\p{N}_-]+$/u.test(id)) continue;
  const f = path.join(DIR, id + ".png");
  if (fs.existsSync(f)) continue;
  if (bad[id] && now - bad[id] < 30 * 864e5) continue;
  if (tried >= MAX) break; tried++;
  // bildservern begränsar snabba anrop – försök upp till tre gånger med paus innan märket räknas som saknat
  const dl = () => execFileSync("curl", ["-sSfL", "-m", "30", `https://media.api-sports.io/football/teams/${aid}.png`], { maxBuffer: 8 << 20 });
  try {
    let buf = null; for (let k = 0; k < 3 && !buf; k++) { try { buf = dl(); } catch (e) { if (k === 2) throw e; execFileSync("sleep", [String(2 + 3 * k)]); } }
    if (buf.length > 200 && buf[0] === 0x89 && buf[1] === 0x50) { fs.writeFileSync(f, buf); fresh.push(f); got++; delete bad[id]; }
    else { bad[id] = now; fail++; }
  } catch (e) { bad[id] = now; fail++; }
  execFileSync("sleep", ["0.25"]);
}
(async () => {
// märken som källan saknar men som klubben har på sin egen sida (tools/logo_url.json: vårt id -> adress). SVG och andra format görs om till PNG
let urls = {}; try { urls = JSON.parse(fs.readFileSync(path.join(__dirname, "logo_url.json"), "utf8")); } catch (e) {}
let sharp = null; try { sharp = require("sharp"); } catch (e) {}
const egna = {};
if (sharp) for (const [id, url] of Object.entries(urls)) {
  const f = path.join(DIR, id + ".png"); if (fs.existsSync(f) || !/^https:\/\//.test(url)) continue;
  try {
    const buf = execFileSync("curl", ["-sSfL", "-m", "30", "-A", "Mozilla/5.0 (compatible; Groundly)", url], { maxBuffer: 16 << 20 });
    const png = await sharp(buf, /\.svg(\?|$)/.test(url) ? { density: 300 } : {}).resize(400, 400, { fit: "inside" }).png().toBuffer();
    fs.writeFileSync(f, png); fresh.push(f); delete bad[id]; egna[id] = "ok";
  } catch (e) { egna[id] = String(e.stderr || e.message).trim().slice(-160); }
}
// nya märken görs små direkt (samma behandling som resten av mappen, så att platshållarna nedan fortfarande blir lika)
const opt = require("./crest-opt.js"); const trimmed = opt.available() && fresh.length ? await opt.trimFiles(fresh) : 0; const small = opt.available() && fresh.length ? await opt.optimizeFiles(fresh) : null;
// platshållare ("image not available", "official logo soon", tom sköld): samma bild hos många olika klubbar tas bort
const crypto = require("crypto"), byHash = {};
for (const f of fs.readdirSync(DIR)) { if (!f.endsWith(".png")) continue; const h = crypto.createHash("md5").update(fs.readFileSync(path.join(DIR, f))).digest("hex"); (byHash[h] = byHash[h] || []).push(f); }
let ph = 0; for (const fl of Object.values(byHash)) if (fl.length >= 5) for (const f of fl) { fs.unlinkSync(path.join(DIR, f)); bad[f.slice(0, -4)] = now; ph++; }
fs.writeFileSync(BADF, JSON.stringify(bad));
console.log(JSON.stringify({ klubbmärken: { hämtade: got, misslyckade: fail, platshållare: ph, från_klubben: egna, totalt: fs.readdirSync(DIR).length, komprimerade: small, beskurna: trimmed } }));
})();
