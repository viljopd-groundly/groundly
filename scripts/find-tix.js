// Letar klubbarnas egna biljettsidor: hämtar klubbens startsida (src/web.js) och tar den bästa länken till biljetter.
// Körs i GitHub Actions (find-tix.yml). Resultatet hamnar i tools/tix_found.json och granskas innan det läggs in i src/tix.js.
// Ett par anrop per klubb, en klubb i taget per webbplats, och robots.txt respekteras. Andrahandssajter tas aldrig med.
const fs = require("fs"), path = require("path");
const WEB = require("../src/web.js"), CLUBS = [...require("../src/clubs.js")];
try { const w = require("../src/clubs_women.js"); (w.rows || w).forEach && CLUBS.push(...(Array.isArray(w.rows || w) ? (w.rows || w) : [])); } catch (e) {}
const OUT = path.join(__dirname, "..", "tools", "tix_found.json");
const UA = "Mozilla/5.0 (compatible; GroundlyBot/1.0; +https://groundly.football)";
const only = (process.env.LIGOR || "").split(";").map(x => x.trim()).filter(Boolean), MAX = +(process.env.MAX || 5000);
// ordet för biljetter på olika språk (utan accenter)
const WORD = /\b(tickets?|ticketing|ticketshop|ticket-?shop|ticket-?office|biljett(er|kop|en)?|kop-?biljett(er)?|billett?(er|salg)?|billet(ter|salg)?|billets?|billetterie|billetts|liput|lippu(kauppa)?|midar|midasala|entradas?|taquilla|bilhetes?|bilheteira|ingressos?|biglietti|biglietteria|kaarten|kaartverkoop|karten|eintrittskarten|tageskarten|bilety|bilet|vstupenky|vstupne|listky|jegyek|jegyvasarlas|bilete|ulaznice|karte|vstopnice)\b|εισιτηρια|билет|квитк|チケット|티켓|购票|票務/i;
const BAD = /(season|sasong|arskort|abonn|abono|dauerkart|saisonkart|karnet|seizoen|kausikort|hospitality|vip|lounge|corporate|exchange|resale|zweitmarkt|weiterverkauf|gift|gavekort|presentkort|gutschein|terms|villkor|agb|faq|policy|privacy|privat|cookie|news|nyhet|artikel|article|press|login|logga|konto|account|jobb|career|parking|museum|tour|rundtur|akademi|academy|dam-|women|frauen|feminin|esport|u21|u23)/i;
const RESALE = /(viagogo|stubhub|seatpick|livefootballtickets|footballticketnet|ticombo|p1travel|gigsberg|tickets-?for|onlineticket|sportsevents365|seatunique|ftnfootball|1boxoffice)/i;
const TRACK = /^(utm_|gclid|fbclid|_gl|_ga|mc_|ref$|source$)/i;
const plain = s => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/ø/g, "o").replace(/ð/g, "d").replace(/ł/g, "l").replace(/ß/g, "ss");
const dec = s => String(s || "").replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&nbsp;/g, " ").replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&#(\d+);/g, (_, h) => String.fromCodePoint(+h)).replace(/&[a-z]+;/g, " ").replace(/\s+/g, " ").trim();
const get = async (u, ms = 15000) => { const c = new AbortController(), t = setTimeout(() => c.abort(), ms);
  try { const r = await fetch(u, { redirect: "follow", signal: c.signal, headers: { "user-agent": UA, accept: "text/html,application/xhtml+xml", "accept-language": "sv,en;q=0.8,*;q=0.5" } });
    const ty = r.headers.get("content-type") || ""; const body = /html|xml|text/.test(ty) ? (await r.text()).slice(0, 900000) : ""; return { st: r.status, url: r.url, body, ty }; }
  catch (e) { return { st: 0, url: u, body: "", fel: String(e.cause && e.cause.code || e.name).slice(0, 40) }; } finally { clearTimeout(t); } };
const robotsOk = async o => { const r = await get(o + "/robots.txt", 8000); if (r.st !== 200) return true; let me = false, ok = true;
  for (const l of r.body.split(/\r?\n/)) { const m = /^\s*(user-agent|disallow|allow)\s*:\s*(.*?)\s*(#.*)?$/i.exec(l); if (!m) continue; const k = m[1].toLowerCase(), v = m[2];
    if (k === "user-agent") me = v === "*" || /groundly/i.test(v); else if (me && k === "disallow" && v === "/") ok = false; else if (me && k === "allow" && v === "/") ok = true; } return ok; };
const clean = u => { try { const x = new URL(u); if (!/^https?:$/.test(x.protocol)) return null; x.protocol = "https:"; x.hash = x.hash.length > 1 && /^#\/|^#!/.test(x.hash) ? x.hash : ""; for (const k of [...x.searchParams.keys()]) if (TRACK.test(k)) x.searchParams.delete(k); return x.href; } catch (e) { return null; } };
const links = (html, base) => { const out = []; for (const m of html.matchAll(/<a\b([^>]*)>([\s\S]{0,600}?)<\/a>/gi)) { const h = /\bhref\s*=\s*("([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(m[1]); if (!h) continue; const raw = dec(h[2] || h[3] || h[4] || ""); if (!raw || /^(#|mailto:|tel:|javascript:)/i.test(raw)) continue;
    let u; try { u = new URL(raw, base).href; } catch (e) { continue; } u = clean(u); if (!u || /\.(pdf|jpe?g|png|zip)(\?|$)/i.test(u)) continue; const al = /\b(?:aria-label|title)\s*=\s*"([^"]*)"/i.exec(m[1]); const im = /\balt\s*=\s*"([^"]*)"/i.exec(m[2]); const t = dec(m[2]) || dec(al && al[1]) || dec(im && im[1]); out.push([u, t.slice(0, 80)]); } return out; };
const score = ([u, t], home) => { if (RESALE.test(u)) return -99; const x = new URL(u), hrf = plain(decodeURIComponent(x.hostname + x.pathname).toLowerCase()).replace(/[-_/.]+/g, " "), tx = plain(t).toLowerCase(); let s = 0;
  const T = WORD.test(tx), H = WORD.test(hrf); if (!T && !H) return -9; if (T) s += tx.length <= 24 ? 5 : tx.length <= 45 ? 3 : 1; if (H) s += 3; if (/^(tickets?|biljetter|kop biljett(er)?|billetter|entradas|biglietti|billetterie|kaarten|liput|bilety)$/.test(tx)) s += 2;
  if (/(^|\.)(tickets?|ticketing|ticketshop|shop|billett?er|biljett(er)?|entradas|billetterie|kaarten|liput|bilety)\./.test(x.hostname) || /(ticketmaster|ebiljett|tickster|eventim|ticketco|lippu|tix\.is|stubb|vivaticket|ticketone|see tickets|secutix|tickets\.com|eticketing)/.test(x.hostname)) s += 1;
  if (BAD.test(tx)) s -= 4; if (BAD.test(hrf)) s -= 3; if (x.pathname.split("/").length > 6) s -= 1; if (/\d{4}/.test(x.pathname)) s -= 2; if (u === home) s -= 9; return s; };
const PATHS = { Sverige: ["biljetter"], Danmark: ["billetter", "billetsalg"], Norge: ["billetter"], Finland: ["liput"], Spanien: ["entradas", "tickets"], Italien: ["biglietteria", "biglietti"], Frankrike: ["billetterie"], Portugal: ["bilhetes", "bilheteira"], Nederländerna: ["tickets", "kaarten"], Belgien: ["tickets"], Polen: ["bilety"], Tyskland: ["tickets"], Österrike: ["tickets"], Schweiz: ["tickets"] };
const one = async (id, web, land) => { const start = /^https?:/.test(web) ? web.replace(/^http:/, "https:") : "https://" + web; let r = await get(start); if (!r.st && !/^https:\/\/www\./.test(start)) r = await get(start.replace("https://", "https://www."));
  if (!r.st || r.st >= 400) return { fel: r.fel || "http " + r.st }; const home = clean(r.url), o = new URL(r.url).origin; if (!(await robotsOk(o))) return { fel: "robots" };
  const L = links(r.body, r.url).map(l => [score(l, home), ...l]).filter(l => l[0] > 2).sort((a, b) => b[0] - a[0]); const seen = new Set(), top = L.filter(l => !seen.has(l[1]) && seen.add(l[1])).slice(0, 4);
  for (const [s, u, t] of top.slice(0, 2)) { const c = await get(u); if (c.st === 200 || [401, 403, 405, 429, 503].includes(c.st)) return { u, t, s, st: c.st, via: "länk", alt: top.slice(0, 4).filter(x => x[1] !== u).map(x => [x[1], x[2]]) }; }
  for (const p of [...(PATHS[land] || []), "tickets"]) { const u = o + "/" + p, c = await get(u); if (c.st !== 200 || clean(c.url) === home) continue; const ti = plain(dec((/<title[^>]*>([\s\S]*?)<\/title>/i.exec(c.body) || [])[1]) + " " + dec((/<h1[^>]*>([\s\S]*?)<\/h1>/i.exec(c.body) || [])[1])); if (WORD.test(ti.toLowerCase())) return { u: clean(c.url), t: ti.slice(0, 80), s: 0, st: 200, via: "sökväg" }; }
  return { fel: r.body.length < 5000 ? "tom sida" : "ingen länk" }; };
(async () => { let F = {}; try { F = JSON.parse(fs.readFileSync(OUT, "utf8")); } catch (e) {}
  const seen = new Set(), J = CLUBS.filter(c => WEB[c[0]] && !seen.has(c[0]) && seen.add(c[0]) && (!only.length || only.includes(c[6]))).slice(0, MAX); let i = 0, n = 0;
  await Promise.all(Array.from({ length: 24 }, async () => { while (i < J.length) { const c = J[i++]; let r; try { r = await one(c[0], WEB[c[0]], c[3]); } catch (e) { r = { fel: String(e.message).slice(0, 60) }; } F[c[0]] = r; if (r.u) n++; } }));
  fs.writeFileSync(OUT, "{\n" + Object.keys(F).sort().map(k => JSON.stringify(k) + ":" + JSON.stringify(F[k])).join(",\n") + "\n}\n");
  const fel = {}; for (const c of J) { const f = F[c[0]].fel; if (f) fel[f] = (fel[f] || 0) + 1; } console.log(`${n} av ${J.length} klubbar`, JSON.stringify(fel)); process.exit(0); })();
