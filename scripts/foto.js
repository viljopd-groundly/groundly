// Foton på arenor och städer, från Wikimedia Commons. tools/foto.json säger vilket foto varje arena och stad har, med fotografens namn och licens
// (läses av scripts/foton.js). Själva bilderna är många och ligger därför på en egen gren, "foto", som deploy.yml lägger i site/foto.
//   node scripts/foto.js hamta <mapp>                       hämtar och beskär de bilder som saknas i mappen, och tar bort dem som inte används längre
//   node scripts/foto.js bort <vad> [<vad> …]               tar bort ett foto för gott. vad = länken till bilden, filnamnet, "arena|ort" eller stadens namn
//   node scripts/foto.js byt <"arena|ort" eller stad> <fil>  byter till ett annat foto på Wikimedia Commons, med fotograf och licens därifrån
// Körs av .github/workflows/foto.yml. Regler: bara CC BY, CC BY-SA, CC0 och fria bilder, inga egna villkor från fotografen, och inga foton där
// människor, konstverk eller klubbmärken är huvudsaken. Bildtexten har alltid fotografens namn, licensen, länkar till båda och "beskuren".
const fs = require("fs"), path = require("path"), FIL = path.join(__dirname, "..", "tools", "foto.json");
const UA = "GroundlyBot/1.0 (https://groundly.football; https://github.com/viljopd-groundly/groundly)", sleep = ms => new Promise(r => setTimeout(r, ms));
const UNDANTAG = process.env.FOTO_UNDANTAG ? new RegExp(process.env.FOTO_UNDANTAG, "i") : null; // namn som inte ska användas (hemligheten FOTO_UNDANTAG)
const VILLKOR = /e-?mail|contact|kontakt|\bask\b|prior|not permitted|nicht gestattet|legal action|abmahn|prosecut|payment|invoice|\bfee\b|commercial use (is )?(not|only)|outside (of )?(wikipedia|wikimedia)|print media|exact(ly)?\b|in the immediate vicinity|genau|unverz[uü]glich|courtesy/i;
const LIC = /^(CC BY(-SA)? [1-4]\.\d( [a-z]{2,4})?|CC0|Public domain)$/i;
// varför ett foto inte får användas ("" = det får det). x = uppgifterna från info()
const nej = x => !x ? "finns inte på Wikimedia Commons" : !LIC.test(x.li) ? `licensen ${x.li || "saknas"}` : x.re ? `begränsning: ${x.re}` : UNDANTAG && UNDANTAG.test([x.ar, x.att, x.cr, x.pe, x.arl].join(" ")) ? "undantag" : VILLKOR.test(x.pe) ? "egna villkor" : !/jpe?g|png|webp/i.test(x.m) ? "filtypen" : x.w < 600 || x.h < 300 ? "för liten" : (/unknown author|no machine-readable/i.test(x.ar) || !x.ar) && !x.att ? "fotografen är okänd" : "";
// fotografens namn så som hen vill ha det, utan allt annat som brukar stå i fältet
function namn(x) {
  let t = (x.att && !(x.ar && (x.att.length > 64 || x.att.endsWith(" by " + x.ar))) ? x.att : x.ar || "").replace(/[\u200b\u200e\u200f]/g, "").replace(/&gt;|&lt;/g, " ").replace(/\s+/g, " ").trim(), m;
  if (/^(own work|eget arbete|self.?made|\[?\d\]?)\.?$/i.test(t) && (m = /User:([^"?&]+)/.exec(x.arl || ""))) t = decodeURIComponent(m[1]).replace(/_/g, " ");
  if ((m = /^(?:I,|Jag,)\s*([^,]+),/i.exec(t))) t = m[1]; if ((m = /original uploader was (.+?)\.?$/i.exec(t))) t = m[1]; if ((m = /(?:photo|media|image|picture|work|file)\s+(?:was|is)\s+(?:a work |taken |made |created |produced )*by\s+(?:me, )?([^.,(]+)/i.exec(t))) t = m[1];
  if ((m = /wiki\/(?:User|Benutzer|Användare):([^\s/]+)/i.exec(t))) t = decodeURIComponent(m[1]).replace(/_/g, " "); if ((m = /^https?:\/\/(?:www\.)?flickr\.com\/(?:people|photos)\/([^\s/]+)/i.exec(t))) t = m[1] + " (Flickr)";
  if ((m = /^U\.?S\.? Navy\b.*?(?:photo|image) by\s+(.+)$/i.exec(t))) t = m[1].replace(/\s*(?:\.|released|\(|\/).*$/i, "") + ", U.S. Navy"; if ((m = /^(.*?)\s+Autorem\b/i.exec(t))) t = m[1];
  t = t.replace(/^original photographer and uploader was\s+/i, "").replace(/\s+(?:took this (?:picture|photo)|released (?:it|this)).*$/i, "").replace(/\s*\(\s*(?:contact at|more photos|(?:[a-z]+:,?\s*)+\)).*$/i, "").replace(/,?\s*Photo - Contact\b.*$/i, "").replace(/\s+\d?\d:\d\d, \d.*$/, "").replace(/\s*=?\s+[a-z]{2,8}:(?:User|Benutzer):.*$/i, "").replace(/,\s*User\s*:\s*\S+$/i, "").replace(/\s+(?:at|on)\s+(?:the\s+)?[A-Z][a-z]+\s+Wikipedia\b(?!\)).*$/, "");
  t = t.replace(/\s*@\s*(Mapillary|Flickr)(?:\.com)?\s*$/i, " ($1)").replace(/^@\s*/, "");
  t = t.replace(/^(?:File:|Fil:)?[^:]{3,90}\.(?:jpe?g|png|tiff?)\s*:\s*/i, "").replace(/\s*\(?\s*(?:talk|diskussion|discuter|discusión|dyskusja|talk page)\b(?:\s*·[^)]*|\s*\/[^)]*)?\s*\)?(?:\s*\d\d:\d\d,.*)?$/i, "").replace(/\s*\d\d:\d\d, \d+ \w+ \d{4}.*$/, "").replace(/^[-–\s]+/, "").replace(/\s+(?:on|at) (?:[a-z]{2}|commons)\.?(?: ?wikipedia)?\.?$/i, "").replace(/^(?:[^:]{2,60}):\s*Photo:\s*/i, "").replace(/\((?:user|benutzer|bruker|användare|utente|usuario)\s?:\s?([^)]*)\)/gi, (_, u) => t.trim().startsWith("(") ? u : "").replace(/\s*\[[^\]]*\]/g, "");
  for (let i = 0; i < 2; i++) t = t.trim().replace(/^(?:photo(?:graph)?s?(?: taken)? by|photo:|foto:|bild:|image by|picture by|by|taken by|created by|©\s*foto:|©|\(c\)|credit:|attribution:|original by|originally uploaded by|english wikipedia user|wikipedia user|azerbaijan wikipedia user|photographer:|author:)\s*/i, "").replace(/^(?:[a-z]{2,3}:)?\s*(?:user|benutzer|utilisateur|usuario|utente|bruker|användare)\s?:\s*/i, "");
  t = t.replace(/[\s,;:/(|-]*(?:licen[sz]e[d]?|lizenz)?[\s:]*(?:under)?[\s(]*(?:creative commons|cc)[ -]*(?:by|0|attribution).*$/i, "").replace(/[\s,;/(|-]*(?:(?:via|from|on|at|und|auf|at the)\s+)?(?:wikipedia\/)?wikimedia(?: commons)?\)?\.?$/i, "").replace(/[\s,;/(|-]*(?:(?:via|from|at|on)\s+)?(?:the\s+)?(?:[a-z]+(?:-language)?\s+)?wikipedia(?: project)?\.?\)?$/i, "").replace(/\s*[(,.]?\s*(?:transferred by|derivative work|derived work|cropped (?:by|file)|modified by|edited by|this file was uploaded|this photo was taken with|please |feel free|later version).*$/i, "").replace(/\s+at the (?:english|german|portuguese|dutch|italian)(?:-language)?$|\s+at (?:English|German|Portuguese|Dutch|Arabic|Danish)$/i, "").replace(/^(.{3,}?)\s+\1$/, "$1").replace(/\/?\s*https?:\/\/\S+\s*\/?/g, " ").replace(/\s+/g, " ").replace(/[\s,;:/(|=*-]+$/, "").trim();
  t = t.replace(/^User\s+(?=\S)/, "").replace(/^photo © \d{4} by /i, "").replace(/(\S)\s+from\s+(?:[A-ZÅÄÖ][^,]*(?:,.*)?)$/, "$1").replace(/^\(\s*(?:User:)?\s*([^)]+?)\s*\)$/, "$1").replace(/\s+([,.)])/g, "$1").replace(/\(\s+/g, "(").trim();
  if (/^(unknown(?: author)?|anonymous.*|okänd|unknown,.*|talk|own work|if you .*|to see all .*|contato.*|i|i took .*|撮影者自身.*)$/i.test(t)) t = "";
  if (!t && (m = /User:([^"?&/]+)/.exec(x.arl || ""))) t = decodeURIComponent(m[1]).replace(/_/g, " ");
  return t;
}
const licens = x => /^public domain$/i.test(x.li) ? ["", ""] : [x.li.replace(/ ([a-z]{2,4})$/, (_, l) => " " + l.toUpperCase()), (x.lu || "").replace(/^http:/, "https:") || "https://creativecommons.org/licenses/" + x.li.toLowerCase().replace(/^cc /, "").replace(/ /g, "/") + "/"];
// posten i tools/foto.json, eller null om fotografens namn inte går att läsa ut (då får fotot inte visas)
function post(f, x) { const [l, lu] = licens(x), n = namn(x); return !n || n.length > 64 || /\[|\]|https?:|@|\bmail\b|please|taken with/i.test(n) ? null : { f, n, u: x.u, l, lu, ...(x.w / x.h > 3.2 ? { v: 1 } : {}) }; }

const las = () => { const F = JSON.parse(fs.readFileSync(FIL, "utf8")); F.nej = F.nej || []; return F; };
const spara = F => { const rad = o => "{\n" + Object.keys(o).sort((a, b) => a.localeCompare(b, "sv")).map(k => JSON.stringify(k) + ":" + JSON.stringify(o[k])).join(",\n") + "\n}"; fs.writeFileSync(FIL, `{"n":${F.n},\n"nej":${JSON.stringify([...new Set(F.nej || [])].sort())},\n"a":${rad(F.a)},\n"s":${rad(F.s)}}\n`); };
const filnamn = s => { let t = String(s).trim(); const m = /(?:File|Fil|Datei|Image)(?::|%3A)([^?#]+)/i.exec(t); if (m) { t = m[1]; try { t = decodeURIComponent(t); } catch (e) {} } return t.replace(/_/g, " ").trim(); };

async function api(p) { for (let i = 0; i < 8; i++) { try { const r = await fetch("https://commons.wikimedia.org/w/api.php", { method: "POST", headers: { "User-Agent": UA, "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ format: "json", formatversion: "2", maxlag: "5", ...p }), signal: AbortSignal.timeout(60000) }); if (r.ok) { const j = await r.json(); if (!j.error) return j; } } catch (e) {} await sleep(3000 * (i + 1)); } return {}; }
// uppgifter om filer på Wikimedia Commons: mått, adresser, fotograf, licens
async function info(L) {
  const I = {}, txt = h => String(h || "").replace(/<br\s*\/?>/gi, " ").replace(/<[^>]*>/g, " ").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim(), lank = h => { const m = /href="([^"]+)"/.exec(String(h || "")); return m ? m[1].replace(/^\/\//, "https://") : ""; };
  for (let i = 0; i < L.length; i += 40) {
    const j = await api({ action: "query", prop: "imageinfo", iiprop: "url|size|mime|extmetadata", iiurlwidth: "330", iiextmetadatafilter: "Artist|Credit|LicenseShortName|LicenseUrl|Attribution|Permission|Restrictions", titles: L.slice(i, i + 40).map(f => "File:" + f).join("|") }), nn = {};
    ((j.query || {}).normalized || []).forEach(x => nn[x.to] = x.from);
    for (const p of (j.query || {}).pages || []) { const ii = (p.imageinfo || [])[0]; if (!ii) continue; const e = ii.extmetadata || {}, g = k => txt((e[k] || {}).value);
      I[(nn[p.title] || p.title).replace(/^File:/, "")] = { w: ii.width, h: ii.height, m: ii.mime, th: ii.thumburl, url: ii.url, u: ii.descriptionurl, ar: g("Artist").slice(0, 200), arl: lank((e.Artist || {}).value), att: g("Attribution").slice(0, 300), cr: g("Credit").slice(0, 160), li: g("LicenseShortName"), lu: g("LicenseUrl"), pe: g("Permission").slice(0, 700), re: g("Restrictions") }; }
  }
  return I;
}

// 960 × 540 (breda bilder 960 × 348), aldrig större än originalet. Wikimedia har bilderna färdiga i vissa bredder, den minsta som räcker hämtas
const BREDD = [960, 1280, 1920, 3840], MATT = v => v ? 960 / 348 : 16 / 9;
function adress(x, v) { const r = MATT(v), del = Math.min(x.w, x.h * r), B = Math.round(Math.min(960, del)), vill = x.w * B / del, W = BREDD.find(b => b >= vill - 1 && b < x.w); return { B, H: Math.round(B / r), u: W && /\/330px-/.test(x.th || "") ? x.th.replace("/330px-", `/${W}px-`) : x.url }; }
async function hamta(mapp) {
  const sharp = require("sharp"), F = las(), P = new Map(), lf = path.join(mapp, "lista.json"); fs.mkdirSync(mapp, { recursive: true });
  for (const x of [...Object.values(F.a), ...Object.values(F.s)]) P.set(x.i, x);
  let har = {}; try { har = JSON.parse(fs.readFileSync(lf, "utf8")); } catch (e) {}
  let bort = 0; for (const f of fs.readdirSync(mapp)) { const m = /^(\w+)\.avif$/.exec(f); if (m && (!P.has(m[1]) || har[m[1]] !== P.get(m[1]).f)) { fs.unlinkSync(path.join(mapp, f)); delete har[m[1]]; bort++; } }
  for (const i of Object.keys(har)) if (!fs.existsSync(path.join(mapp, i + ".avif"))) delete har[i];
  const vill = [...P.values()].filter(x => !har[x.i]), I = await info(vill.map(x => x.f)), fel = []; let n = 0, kB = 0, k = 0;
  const skriv = () => fs.writeFileSync(lf, JSON.stringify(Object.fromEntries(Object.entries(har).sort())) + "\n");
  console.log("foton", P.size, "har", Object.keys(har).length, "borttagna", bort, "hämtas", vill.length);
  const en = async x => { const y = I[x.f], varfor = nej(y); if (varfor) { fel.push(x.f + ": " + varfor); return; } const a = adress(y, x.v);
    for (let i = 0; i < 9; i++) { try { const r = await fetch(a.u, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(90000) });
      if (r.ok) { const b = await sharp(Buffer.from(await r.arrayBuffer()), { limitInputPixels: 6e8 }).rotate().resize(a.B, a.H, { fit: "cover" }).flatten({ background: "#fff" }).avif({ quality: 44, effort: 4 }).toBuffer(); fs.writeFileSync(path.join(mapp, x.i + ".avif"), b); har[x.i] = x.f; n++; kB += b.length / 1024; if (n % 200 === 0) { skriv(); console.log("  ", n, "av", vill.length, Math.round(kB / n), "kB i snitt"); } return; }
      if (r.status === 404) break; await sleep(Math.max(+r.headers.get("retry-after") * 1000 || 0, r.status === 429 ? 6000 * (i + 1) : 2500)); } catch (e) { if (i > 3) { fel.push(x.f + ": " + String(e.message || e).slice(0, 80)); return; } await sleep(3000); } }
    fel.push(x.f + ": gick inte att hämta"); };
  await Promise.all(Array.from({ length: 4 }, async () => { while (k < vill.length) await en(vill[k++]); })); skriv();
  console.log("hämtade", n, "i snitt", Math.round(kB / (n || 1)), "kB, fel", fel.length); fel.slice(0, 80).forEach(f => console.log("  ", f));
}

// vilka platser ett ord gäller: [["a","nyckel"], ["s","stad"]]
function platser(F, vad) {
  const { key } = require("./find-arena-ll.js"), f = filnamn(vad), ut = [];
  for (const t of ["a", "s"]) for (const [k, x] of Object.entries(F[t])) if (x.f === f) ut.push([t, k]); if (ut.length) return ut;
  if (vad.includes("|")) { const [s, o] = vad.split("|"), k = key(s.trim(), o.trim()); return require("../src/clubs.js").some(r => r[8] && key(r[8], r[4]) === k) || F.a[k] ? [["a", k]] : []; }
  const stad = Object.keys(require("../src/geo.js")).find(n => n.toLowerCase() === vad.trim().toLowerCase()); if (stad) return [["s", stad]];
  const s0 = key(vad, "").split("|")[0], K = new Set([...Object.keys(F.a), ...require("../src/clubs.js").filter(r => r[8]).map(r => key(r[8], r[4]))]); return [...K].filter(k => k.split("|")[0] === s0).map(k => ["a", k]);
}
function bort(L) { const F = las(); let n = 0; for (const vad of L) { const T = platser(F, vad); if (!T.length) { console.log("hittar inte:", vad); continue; } for (const [t, k] of T) if (F[t][k]) { console.log("tar bort", k, F[t][k].f); F.nej.push(F[t][k].f); delete F[t][k]; n++; } } for (const t of ["a", "s"]) for (const [k, x] of Object.entries(F[t])) if (F.nej.includes(x.f)) { delete F[t][k]; n++; } if (n) spara(F); console.log("borttagna", n); }
async function byt(vad, fil) {
  const F = las(), T = platser(F, vad), f = filnamn(fil); if (T.length !== 1) throw Error(T.length ? `flera platser heter så: ${T.map(x => x[1]).join(", ")}` : `hittar inte ${vad}`);
  const x = (await info([f]))[f], varfor = nej(x) || (F.nej.includes(f) ? "har tagits bort tidigare" : ""); if (varfor) throw Error(`${f}: ${varfor}`); const p = post(f, x); if (!p) throw Error(`${f}: fotografens namn går inte att läsa ut`);
  const [t, k] = T[0], samma = [...Object.values(F.a), ...Object.values(F.s)].find(y => y.f === f); F[t][k] = { i: samma ? samma.i : (++F.n).toString(36), ...p }; spara(F); console.log(k, JSON.stringify(F[t][k]));
}
module.exports = { nej, namn, post, spara, las, info, adress };
if (require.main === module) { const [, , vad, ...r] = process.argv; (async () => { if (vad === "hamta" && r[0]) await hamta(r[0]); else if (vad === "bort" && r.length) bort(r); else if (vad === "byt" && r.length === 2) await byt(r[0], r[1]); else throw Error("hamta <mapp> | bort <vad> … | byt <plats> <fil>"); })().catch(e => { console.error(String(e.message || e)); process.exit(1); }); }
