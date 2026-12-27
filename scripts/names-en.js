// Engelska namn på länder, städer, serier och klubbar för de statiska sidorna, guiderna och kalendrarna (samma källor som appen).
const fs = require("fs"), path = require("path");
const ROOT = path.resolve(__dirname, "..");
const EN = (() => { try { return JSON.parse(fs.readFileSync(path.join(ROOT, "src", "i18n", "en.json"), "utf8")); } catch (e) { return {}; } })();
const TPL = fs.readFileSync(path.join(ROOT, "src", "template.html"), "utf8");
const jsonOf = (re, empty = "{}") => { try { return JSON.parse((TPL.match(re) || [])[1] || empty); } catch (e) { return JSON.parse(empty); } };
// landnamn som saknas i en.json tas fram ur landkoden, som i appen (CISO + Intl.DisplayNames)
const CISO = jsonOf(/const CISO=(\{.*?\});/); let DN = null; try { DN = new Intl.DisplayNames(["en-GB"], { type: "region" }); } catch (e) {}
const dnOf = x => { try { return CISO[x] && DN ? DN.of(CISO[x]) : null; } catch (e) { return null; } };
const enName = x => EN[x] || dnOf(x);
const enPar = x => x.split(", ").map(y => y === "damer" || y === "dam" ? "women" : enName(y === "Bosnien" ? "Bosnien och Hercegovina" : y) || y).join(", "); // "damer, Belgien" → "women, Belgium"
const tr = (lang, x) => { if (lang === "sv" || x == null || x === "") return x; const d = enName(x); if (d) return d; const m = String(x).match(/^(.*) \(([^()]+)\)$/); return m ? `${enName(m[1]) || m[1]} (${enPar(m[2])})` : x; };
// klubbnamn: FC Copenhagen, Red Star Belgrade, Malmö FF (women)
const CLUBTR = new Set(jsonOf(/const CLUB_TR=new Set\((\[.*?\])\);/, "[]"));
const enClub = n => { const m = /^(.*?)( \(dam\))?( II| U\d\d)?$/.exec(n || ""); if (!m) return n; const b = CLUBTR.has(m[1]) && EN[m[1]] || (/ \(([^()]+)\)$/.test(m[1]) ? m[1].replace(/ \(([^()]+)\)$/, (q, x) => CISO[x] && enName(x) ? ` (${enName(x)})` : q) : m[1]); return b + (m[2] ? " (women)" : "") + (m[3] || ""); };
// adresserna för länder och serier bygger på namnen från starten, så att inget Google hittat flyttas när ett namn rättas
const NEWN = new Set(["USA", "Elfenbenskusten", "DR Kongo", "Kongo-Brazzaville", "Myanmar", "Bosnien och Hercegovina", "Trinidad och Tobago", "Antigua och Barbuda"]);
const enName0 = x => (!NEWN.has(x) && EN[x]) || dnOf(x);
const trSlug = x => { if (x == null || x === "") return x; const d = enName0(x); if (d) return d; const m = String(x).match(/^(.*) \(([^()]+)\)$/); return m ? `${enName0(m[1]) || m[1]} (${enName0(m[2]) || m[2]})` : x; };
module.exports = { EN, TPL, jsonOf, tr, enClub, trSlug };
