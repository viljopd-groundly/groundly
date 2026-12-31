// "Senast ändrad" i sajtkartan (site/sitemap.xml): datumet byts bara när sidans text verkligen är en annan än vid förra publiceringen.
// Google använder datumen bara om de stämmer. Ungefär 650 av 16 000 sidor ändras på ett dygn (matcher spelas, nya tillkommer).
// Minnet är site/p/sidor.json.gz: adress -> textens avtryck och datum. Det publiceras med sajten och hämtas därifrån före nästa bygge (deploy.yml).
// SIDOR_FORRA: en sökväg till förra minnet, "okand" (gick inte att hämta: hellre inget datum än fel datum) eller tomt/"ny" (första gången: dagens datum).
const fs = require("fs"), path = require("path"), zlib = require("zlib"), crypto = require("crypto");
// sidans egen text: titel, beskrivning och innehållet i <main>. Utseende, sidhuvud, sidfot och skript räknas inte som en ändring.
const text = h => ((h.match(/<title>[^<]*/) || [""])[0] + (h.match(/<meta name="description"[^>]*/) || [""])[0] + (h.match(/<main[\s\S]*<\/main>/) || [h])[0]).replace(/<(script|style)[\s\S]*?<\/\1>/g, " ").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
const avtryck = t => crypto.createHash("sha1").update(t).digest("hex").slice(0, 8);
const las = forra => { if (!forra || forra === "ny") return {}; if (forra === "okand") return null; try { const s = JSON.parse(zlib.gunzipSync(fs.readFileSync(forra)).toString("utf8")).sidor; return s && Object.keys(s).length ? s : null; } catch (e) { return null; } };
// sidor: [adress, html eller text]. Ger { datum: adress -> "åååå-mm-dd" eller "", minne, andrade }.
const datera = (sidor, forra, idag) => {
  const F = las(forra), datum = {}, minne = {}; let andrade = 0;
  for (const [u, h] of sidor) { const a = avtryck(text(h)), [fa, fd] = F && F[u] ? F[u].split(" ") : []; const d = !F ? "" : fa === a ? fd || "" : idag; if (F && fa !== a) andrade++; datum[u] = d; minne[u] = (a + " " + d).trim(); }
  return { datum, minne, andrade, kand: !!F };
};
const spara = (fil, minne) => { fs.mkdirSync(path.dirname(fil), { recursive: true }); fs.writeFileSync(fil, zlib.gzipSync(JSON.stringify({ sidor: minne }), { level: 9 })); };
module.exports = { datera, spara, text };
