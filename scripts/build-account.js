// Bygger sidan som länkarna i inloggningsmejlen ska leda till (nytt lösenord, bekräfta adressen) av src/account.html.
// Texterna hämtas ur src/i18n, så sidan kan visas på mejlets språk utan att ladda något mer. Anropas av build-web.js.
// Samma sida på två adresser: /account/ och /__/auth/action (Firebases egen sökväg, fast på vår domän).
// Vilken adress mejlen använder ställs in i Firebase: notification.sendEmail.callbackUri (Google låser den för en del projekt).
const fs = require("fs"), path = require("path"), crypto = require("crypto");
const ROOT = path.resolve(__dirname, ".."), SITE = path.join(ROOT, "site");
const SPRAK = ["en", "de", "da", "nb", "fi", "is", "es", "fr", "it", "nl", "pl", "pt"];
let html = fs.readFileSync(path.join(ROOT, "src", "account.html"), "utf8");
const K = [...new Set([...html.matchAll(/\$t\(("(?:[^"\\]|\\.)*")\)/g), ...html.matchAll(/\?\$t\(("(?:[^"\\]|\\.)*")\)/g)].map(m => JSON.parse(m[1])))];
const saknas = [], T = {};
for (const l of SPRAK) { const D = JSON.parse(fs.readFileSync(path.join(ROOT, "src", "i18n", l + ".json"), "utf8")); T[l] = K.map(k => { if (!D[k]) saknas.push(l + ": " + k); return D[k] || 0; }); }
if (saknas.length) console.warn("kontosidan saknar översättning:\n  " + saknas.join("\n  "));
// nyckeln är publik (samma som appen använder)
const KEY = (fs.readFileSync(path.join(SITE, "js", "firebase-config.js"), "utf8").match(/apiKey:\s*"([^"]+)"/) || [])[1];
if (!KEY) throw new Error("ingen apiKey i firebase-config.js");
const js = x => JSON.stringify(x).replace(/</g, "\\u003c");
html = html.replace("{{PIC}}", () => require("../src/arenabild.js").bild(2)).replace("{{K}}", () => js(K)).replace("{{T}}", () => js(T)).replace("{{KEY}}", () => js(KEY));
for (const [fil, up] of [["account/index.html", "../"], ["__/auth/action.html", "../../"]]) {
  let ut = html.replaceAll("{{UP}}", up);
  const skript = [...ut.matchAll(/<script>([\s\S]*?)<\/script>/g)]; if (skript.length !== 1) throw new Error("kontosidan ska ha ett enda skript");
  new Function(skript[0][1]);
  // lösenord skrivs in här: bara sidans eget skript får köras, och den får bara prata med Firebase Authentication
  const hash = crypto.createHash("sha256").update(skript[0][1]).digest("base64");
  ut = ut.replace("{{CSP}}", `default-src 'none'; script-src 'sha256-${hash}'; style-src 'unsafe-inline'; font-src 'self'; img-src 'self'; connect-src https://identitytoolkit.googleapis.com; base-uri 'none'; form-action 'none'`);
  if (/\{\{[A-Z]+\}\}/.test(ut)) throw new Error("kontosidan har en tom lucka kvar");
  const mal = path.join(SITE, fil); fs.mkdirSync(path.dirname(mal), { recursive: true }); fs.writeFileSync(mal, ut);
}
console.log(`site/account/index.html och site/__/auth/action.html ${html.length} byte, ${K.length} texter på ${SPRAK.length + 1} språk`);
