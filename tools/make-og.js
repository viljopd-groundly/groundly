// Ritar förhandsbilden som visas när någon delar en länk till Groundly (site/og.png, 1200×630).
// Kör lokalt när utseendet ändrats: node tools/make-og.js  (kräver playwright)
const path = require("path"), fs = require("fs");
let pw; try { pw = require("playwright"); } catch (e) { pw = require("/opt/node-tools/node_modules/playwright"); }
const ROOT = path.resolve(__dirname, "..");
const b64 = f => fs.readFileSync(path.join(ROOT, f)).toString("base64");
const html = `<!doctype html><html><head><meta charset="utf-8"><style>
@font-face{font-family:BS;src:url(data:font/woff;base64,${b64("site/fonts/BigShoulders.woff")}) format("woff");font-weight:100 900}
@font-face{font-family:PS;src:url(data:font/woff;base64,${b64("site/fonts/PublicSans.woff")}) format("woff");font-weight:100 900}
*{box-sizing:border-box;margin:0}
/* samma stil som utseendet "Groundly ljus": ljus bakgrund, mörkgrön menyrad, vita kort, grön accent */
body{width:1200px;height:630px;overflow:hidden;background:#eef3ef;font-family:PS,sans-serif;color:#10231a;position:relative}
.top{position:absolute;left:0;right:0;top:0;height:150px;background:#173d2b;display:flex;align-items:center;gap:26px;padding:0 70px}
.top img{width:96px;height:96px;border-radius:22px;box-shadow:0 6px 18px rgba(0,0,0,.35)}
.wm{font-family:BS;font-weight:800;font-size:104px;line-height:.9;letter-spacing:1px;text-transform:uppercase;color:#fff}
.pitch{position:absolute;right:-110px;top:205px;width:560px;height:380px;border:3px solid rgba(31,122,69,.16);border-radius:18px}
.pitch:before{content:"";position:absolute;left:50%;top:0;bottom:0;border-left:3px solid rgba(31,122,69,.16)}
.pitch:after{content:"";position:absolute;left:50%;top:50%;width:130px;height:130px;margin:-65px 0 0 -65px;border:3px solid rgba(31,122,69,.16);border-radius:50%}
.card{position:absolute;left:70px;right:250px;top:200px;background:#fff;border:3px solid #1F7A45;border-radius:22px;padding:34px 40px 36px;box-shadow:0 10px 30px rgba(16,35,26,.08)}
h1{font-family:BS;font-weight:800;font-size:64px;line-height:.98;text-transform:uppercase;letter-spacing:.5px}
.chips{display:flex;flex-wrap:wrap;gap:12px;margin-top:26px}
.chips b{font-weight:600;font-size:24px;padding:9px 20px;border-radius:99px;border:2px solid #d3dfd6;color:#1F7A45;background:#fff}
.chips b:first-child{background:#1F7A45;border-color:#1F7A45;color:#fff}
.foot{position:absolute;left:70px;bottom:30px;font-size:22px;color:#566b5e}
</style></head><body><div class="top"><img src="data:image/png;base64,${b64("site/icon-512.png")}"><div class="wm">Groundly</div></div><div class="pitch"></div>
<div class="card"><h1>Planera fotbollsresor och logga matcherna du sett</h1>
<div class="chips"><b>Matcher i 175 länder</b><b>Resor</b><b>Arenor</b><b>Tabeller</b></div></div>
<div class="foot">${process.env.OG_URL || "viljopd-groundly.github.io/groundly"}</div></body></html>`;
(async () => {
  const b = await pw.chromium.launch(); const p = await b.newPage({ viewport: { width: 1200, height: 630 } });
  await p.setContent(html); await p.waitForTimeout(300);
  await p.screenshot({ path: path.join(ROOT, "site", "og.png") }); await b.close();
  console.log("site/og.png klar");
})();
