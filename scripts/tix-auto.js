// Lägger de godkända biljettsidorna ur tools/tix_found.json i src/tix_auto.json: node scripts/tix-auto.js
const fs = require("fs"), path = require("path"), ok = require("./tix-ok.js"), R = path.join(__dirname, "..");
const F = JSON.parse(fs.readFileSync(path.join(R, "tools", "tix_found.json"), "utf8")), ids = new Set(require("../src/clubs.js").map(r => r[0]));
// granskade för hand: rätt adress, eller null = visa ingen
let FIX = {}; try { FIX = JSON.parse(fs.readFileSync(path.join(R, "tools", "tix_fix.json"), "utf8")); } catch (e) {}
const out = {}; for (const id of Object.keys({ ...F, ...FIX }).sort()) { if (!ids.has(id)) continue; if (id in FIX) { if (FIX[id]) out[id] = FIX[id]; continue; } const f = F[id]; if (ok(f) || f.ok && !ok.bad(f.u)) out[id] = f.u; }
fs.writeFileSync(path.join(R, "src", "tix_auto.json"), "{\n" + Object.entries(out).map(([k, v]) => JSON.stringify(k) + ":" + JSON.stringify(v)).join(",\n") + "\n}\n");
console.log(Object.keys(out).length + " biljettsidor");
