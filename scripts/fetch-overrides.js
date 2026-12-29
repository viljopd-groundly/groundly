// Hämtar rättningarna som är godkända i appen (mod/overrides, som alla får läsa) till src/overrides.json, så att de gäller på webbsidorna också.
// Körs före varje bygge i deploy.yml. Går hämtningen inte behålls den senaste versionen, och bygget fortsätter.
//   node scripts/fetch-overrides.js [svar.json]      svar.json = ett sparat svar, för test
const fs = require("fs"), path = require("path"), UT = path.join(__dirname, "..", "src", "overrides.json"), { rensa } = require("../src/overrides.js");
const url = "https://firestore.googleapis.com/v1/projects/groundly-d81f0/databases/(default)/documents/mod/overrides";
const val = x => x.mapValue ? Object.fromEntries(Object.entries(x.mapValue.fields || {}).map(([k, y]) => [k, val(y)])) : "integerValue" in x ? +x.integerValue : "doubleValue" in x ? +x.doubleValue : "stringValue" in x ? x.stringValue : "booleanValue" in x ? x.booleanValue : null;
(async () => {
  const j = process.argv[2] ? JSON.parse(fs.readFileSync(process.argv[2], "utf8")) : await (await fetch(url, { signal: AbortSignal.timeout(30000) })).json();
  if (!j || !j.fields) throw new Error("oväntat svar: " + JSON.stringify(j).slice(0, 200));
  const ids = new Set(require("../src/clubs.js").map(r => r[0])), ut = {}, okand = [];
  for (const id of Object.keys(j.fields).sort()) { const o = rensa(val(j.fields[id])); if (!Object.keys(o).length) continue; if (ids.has(id)) ut[id] = o; else okand.push(id); }
  let forr = {}; try { forr = JSON.parse(fs.readFileSync(UT, "utf8")); } catch (e) {}
  const nya = Object.keys(ut).filter(id => JSON.stringify(ut[id]) !== JSON.stringify(forr[id]));
  fs.writeFileSync(UT, "{\n" + Object.keys(ut).map(id => JSON.stringify(id) + ": " + JSON.stringify(ut[id])).join(",\n") + "\n}\n");
  console.log(`Godkända rättningar: ${Object.keys(ut).length} klubbar` + (nya.length ? ", nya eller ändrade: " + nya.map(id => id + " " + JSON.stringify(ut[id])).join("; ") : ", inget nytt") + (okand.length ? ". Klubbar som inte finns i listan: " + okand.join(", ") : ""));
})().catch(e => console.log("::warning::Kunde inte hämta de godkända rättningarna, den senaste versionen används: " + e.message));
