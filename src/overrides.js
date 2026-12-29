// Rättningar som användare föreslagit och Viljo godkänt i appen (mod/overrides i databasen). Appen lägger dem ovanpå klubbdatan direkt (applyOverrides i
// src/template.html). Här läggs de även i grunddatan, så att webbsidorna, kalendrarna och guiderna visar samma sak. src/overrides.json hämtas före varje
// bygge (scripts/fetch-overrides.js): klubbens id -> { f: grundår, s: arena, cap: antal platser, l: serie, city: ort, nick: smeknamn, tix: biljettlänk, web: hemsida }
let O = {}; try { O = require("./overrides.json"); } catch (e) {}
const URL_OK = /^https:\/\/[^\s"'<>]+$/, txt = (v, n) => typeof v === "string" && v.trim() ? v.trim().slice(0, n) : null;
// samma kontroller som i appen. Det som inte går att använda tas bort
const rensa = o => { const u = {}; if (!o || typeof o !== "object") return u;
  if (o.f != null && +o.f > 1800 && +o.f < 2100) u.f = Math.round(+o.f); if (o.cap != null && +o.cap > 0 && +o.cap < 250000) u.cap = Math.round(+o.cap);
  if (txt(o.s, 80)) u.s = txt(o.s, 80); if (txt(o.l, 60)) u.l = txt(o.l, 60); if (txt(o.city, 60)) u.city = txt(o.city, 60); if (typeof o.nick === "string") u.nick = o.nick.trim().slice(0, 60);
  for (const k of ["tix", "web"]) if (typeof o[k] === "string" && URL_OK.test(o[k].trim())) u[k] = o[k].trim().slice(0, 300); return u; };
let GEO = null;
// lägger rättningen på klubbens rad. En serie måste finnas i listan (nivån följer med) och en ort måste ha koordinater, annars gäller det som stod
function rad(r, serie) { const o = Object.hasOwn(O, r[0]) && rensa(O[r[0]]); if (!o) return;
  if (o.f) r[5] = o.f; if (o.s) r[8] = o.s; if (o.cap) r[9] = o.cap; if (o.nick != null) r[10] = o.nick; if (o.l && serie[o.l] != null) { r[6] = o.l; r[7] = serie[o.l]; }
  if (o.city) { GEO = GEO || require("./geo.js"); if (GEO[o.city]) r[4] = o.city; } }
const falt = k => { const u = {}; for (const id in O) { const v = rensa(O[id])[k]; if (v) u[id] = v; } return u; };
module.exports = { rad, rensa, tix: falt("tix"), web: falt("web"), alla: O };
