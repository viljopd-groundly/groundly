// Direktlänkar till klubbarnas egna biljettsidor (klubb-id: adress). Används i klubbkortet, matchkortet, på Att boka-listan,
// på klubbsidorna och i guidernas matchruta. De flesta kommer från klubbarnas startsidor (src/tix_auto.json, se scripts/find-tix.js
// och scripts/tix-auto.js); de här är satta för hand och går före.
const HAND = {
  "de5-mecklenburgs": "https://fcm-schwerin.de/nachwuchs/ticketinfos/",
  "de5-ankerwismar": "https://www.fc-anker.de/stadion/", // priserna står på arenasidan
};
let AUTO = {};
try { AUTO = require("./tix_auto.json"); } catch (e) {}
const all = { ...AUTO, ...HAND };
// arenorna i guiderna har handplockade länkar; de som bara går till klubbens startsida används inte om en riktig biljettsida är hittad
const bare = u => { try { const x = new URL(u); return x.pathname === "/" && !/^(tickets?|billet|billett|biljett|ticketing)\./.test(x.hostname) && !/ebiljett/.test(x.hostname); } catch (e) { return true; } };
try { for (const g of require("./guides.js")) for (const a of g.arenas || []) if (a.club && a.tickets && !HAND[a.club] && !(bare(a.tickets[1]) && all[a.club])) all[a.club] = a.tickets[1]; } catch (e) {}
// damlag utan egen sida: klubbens gemensamma biljettsida (men inte en sida som bara gäller herrlaget)
try { const P = require("./clubs_women.js").parents || {}; for (const w in P) if (!all[w] && all[P[w]] && !/mens?[-/]|\/men$|maschile|herr|masculin/i.test(all[P[w]])) all[w] = all[P[w]]; } catch (e) {}
Object.assign(all, require("./overrides.js").tix); // rättningar som är godkända i appen
module.exports = all;
