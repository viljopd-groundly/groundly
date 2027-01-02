// Röktest före varje publicering: öppnar appen i en mobil webbläsare och klickar igenom det viktigaste.
// Körs i GitHub Actions (deploy.yml) efter bygget – misslyckas något stoppas publiceringen.
// Lokalt: node scripts/build-web.js && node tests/smoke.js
let pw; try { pw = require("playwright"); } catch (e) { pw = require("/opt/node-tools/node_modules/playwright"); }
const { chromium, devices } = pw;
const start = require("./server.js");
const URL = "http://localhost:" + (+process.env.PORT || 8099) + "/";
const results = [];
const check = (name, ok, info) => { results.push({ name, ok: !!ok, info }); console.log((ok ? "✓ " : "✗ ") + name + (info ? " – " + info : "")); };

async function page(b, { lang = "sv", look = "", user = true, fs: data = null, home = "Jönköping" } = {}) {
  const ctx = await b.newContext({ ...devices["iPhone 13"] });
  await ctx.route(/^https?:\/\/(?!localhost)/, r => r.abort());            // inga externa anrop i testet
  await ctx.addInitScript(([lang, look, user, data, home]) => {
    window.GROUNDLY_FIREBASE_BASE = "/fb"; localStorage.setItem("fk-lang", lang); if (look) localStorage.setItem("fk-look", look); if (home) localStorage.setItem("fk-home", home);
    if (user && !localStorage.getItem("fake-auth")) localStorage.setItem("fake-auth", JSON.stringify({ uid: "uidT", displayName: "Testa", email: "t@example.com" }));
    if (!localStorage.getItem("fake-fs")) localStorage.setItem("fake-fs", JSON.stringify(data || { "users/uidT/data/logg": { attended: [], since: "2025-01-01", wishMatches: [], wishClubs: [] } }));
  }, [lang, look, user, data, home]);
  const p = await ctx.newPage(); const errs = []; p.on("pageerror", e => errs.push(e.message));
  await p.goto(URL); await p.waitForFunction(() => typeof dbState !== "undefined" && dbState === "ready", null, { timeout: 30000 });
  if (user) await p.waitForFunction(() => myState === "ready", null, { timeout: 15000 });
  await p.waitForTimeout(1500);
  return { p, ctx, errs };
}

(async () => {
  const srv = await start(); const b = await chromium.launch();
  try {
    // 1. Alla vyer öppnas utan fel, på svenska och engelska, i alla utseenden
    for (const [lang, look] of [["sv", ""], ["en", ""], ["sv", "ticket"], ["sv", "kit"], ["en", "modern"]]) {
      const { p, ctx, errs } = await page(b, { lang, look });
      for (const m of ["hem", "matcher", "klubbar", "landslag", "arenor", "stader", "tabell", "tips", "quiz", "resa", "flode", "reportage", "forum", "mine", "profil"]) { await p.evaluate(m => setMode(m), m); await p.waitForTimeout(150); }
      const raw = await p.evaluate(() => document.body.innerText.includes("${$t"));
      check(`vyer ${lang}${look ? " / " + look : ""}`, !errs.length && !raw, errs.slice(0, 2).join(" | ") || (raw ? "obehandlad text" : ""));
      await ctx.close();
    }
    // 1b. Arenakortet: öppnas från listan, hemmalaget leder till klubbkortet, klubbkortet tillbaka till arenan och pilen hela vägen ut
    {
      const { p, ctx, errs } = await page(b); const tap = async s => { await p.locator(s).first().click(); await p.waitForTimeout(500); };
      await p.evaluate(() => goTop("arenor")); await p.waitForTimeout(400); await tap("#arenaList .card.cyr[data-arenac]");
      const kort = await p.evaluate(() => { const c = document.querySelector("#arenaList .card.ax"); return c && c.querySelectorAll(".axc").length > 0 && !!c.querySelector(".prep"); });
      await tap("#arenaList .card.ax .axc"); const klubb = await p.evaluate(() => (mode === "klubbar" || mode === "landslag") && !!openClub);
      await tap("#tbBack"); const ater = await p.evaluate(() => mode === "arenor" && !!document.querySelector("#arenaList .card.ax")); await tap("#tbBack");
      const ut = await p.evaluate(() => mode === "arenor" && !document.querySelector("#arenaList .card.ax"));
      check("arenakortet: öppna, till klubben och tillbaka", kort && klubb && ater && ut && !errs.length, [kort, klubb, ater, ut].join(" ") + (errs[0] ? " " + errs[0] : ""));
      const hot = await p.evaluate(() => Object.values(C).filter(c => c.s && !/[?&]latitude=-?\d/.test(bookingUrl(c.s, c.city))).length); check("hotellänkarna skickar med platsen", hot === 0, hot ? hot + " klubbar saknar plats" : ""); await ctx.close();
    }
    // 1d. Städer och arenor: ingen stad delas av två länder (då hamnar en klubb på fel sida jorden), alla länder har tidszon, arenorna har egna lägen nära sin stad
    {
      const { p, ctx, errs } = await page(b, {});
      const r = await p.evaluate(() => {
        const L = {}, km = (a, b) => Math.hypot((a[0] - b[0]) * 111, (a[1] - b[1]) * 111 * Math.cos(a[0] * Math.PI / 180)); Object.values(C).forEach(c => { if (c.city) (L[c.city] = L[c.city] || new Set()).add(c.c); });
        const dubb = Object.keys(L).filter(k => L[k].size > 1 && k !== "Kigali"), utan = Object.keys(L).filter(k => !GEO[k]), tz = [...new Set(Object.values(C).map(c => c.c))].filter(l => !tzOf({ country: l })), A = Object.values(C).filter(c => c.s && arenaLL(c.s, c.city)), langt = A.filter(c => km(arenaLL(c.s, c.city), GEO[c.city]) > 46);
        return { dubb, utan, tz, egna: A.length, langt: langt.map(c => c.n), anfield: km(arenaLL("Anfield", "Liverpool") || [0, 0], [53.431, -2.961]) < .5, kan: tzOf({ city: "Las Palmas", country: "Spanien" }) };
      });
      check("städer, tidszoner och arenornas lägen", !r.dubb.length && !r.utan.length && !r.tz.length && r.egna > 2500 && !r.langt.length && r.anfield && r.kan === "Atlantic/Canary" && !errs.length, JSON.stringify(r).slice(0, 300)); await ctx.close();
    }
    // 1e. Sidhuvudet på surfplatta och dator: inget krockar, inte ens på språk med långa ord. Arenans namn ligger överst i kortet och ryms på bredden
    {
      const { p, ctx, errs } = await page(b, { lang: "fr" }), ut = [];
      await p.evaluate(() => openArenaCard(clubArena(C.lfc).rk)); await p.waitForTimeout(500);
      for (const w of [320, 390, 768, 820, 1024, 1280]) {
        await p.setViewportSize({ width: w, height: 800 }); await p.waitForTimeout(250);
        const k = await p.evaluate(() => { const L = [...document.querySelectorAll(".topbar a,.topbar button")].map(e => e.getBoundingClientRect()).filter(r => r.width > 4 && r.height > 4); let n = 0; for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) if (Math.min(L[i].right, L[j].right) - Math.max(L[i].left, L[j].left) > 1 && Math.min(L[i].bottom, L[j].bottom) - Math.max(L[i].top, L[j].top) > 4) n++; const c = document.querySelector(".card.ax"), h = c && c.querySelector(".kn"), R = e => { const g = document.createRange(); g.selectNodeContents(e); return g.getBoundingClientRect(); }; return [n, !!h && parseFloat(getComputedStyle(h).fontSize) >= 28 && R(h).top - c.getBoundingClientRect().top < 40 && [...h.children].every(e => R(e).right <= c.getBoundingClientRect().right - 8)]; });
        ut.push(w + ":" + k.join("/"));
      }
      check("sidhuvudet på breda skärmar och arenans namn överst i kortet", ut.every(x => /:0\/true$/.test(x)) && !errs.length, ut.join(" ") + (errs[0] ? " " + errs[0] : "")); await ctx.close();
    }
    // 1f. De färdiga sidorna: klubb, arena och stad (med bild), serie, land och guide laddar allt de behöver och är inte bredare än mobilen
    {
      const { ctx } = await page(b, { user: false }), ut = [];
      for (const v of ["klubb/liverpool/", "arena/anfield/", "en/stadium/anfield/", "stad/liverpool/", "en/city/london/", "stad/", "serie/premier-league/", "land/england/", "guide/", "guide/liverpool/", "en/guide/hamburg/"]) {
        const p = await ctx.newPage(), fel = []; p.on("response", r => { if (r.status() >= 400) fel.push(r.status() + " " + r.url().slice(-60)); }); p.on("pageerror", e => fel.push(e.message));
        await p.goto(URL + v); await p.waitForTimeout(300);
        const r = await p.evaluate(() => { const f = document.querySelector("figure.foto"), i = f && f.querySelector("img"), h = document.querySelector("h1"); return { h1: !!h, bred: document.documentElement.scrollWidth - innerWidth, foto: f ? i.complete && i.naturalWidth > 0 && f.querySelectorAll("figcaption a").length > 1 && h.getBoundingClientRect().top < f.getBoundingClientRect().top : null, utan: [...document.querySelectorAll('img[src*="foto/"]')].filter(i => !i.complete || !i.naturalWidth || !(i.closest("figure,li") || i).querySelector('figcaption a[href*="commons.wikimedia.org"],.fk a[href*="commons.wikimedia.org"]')).length }; }); // utan = foton som inte laddas eller saknar fotografens namn
        if (!r.h1 || r.bred > 1 || fel.length || r.foto === false || r.utan) ut.push(v + " " + JSON.stringify(r) + " " + fel.slice(0, 2).join(" ")); await p.close();
      }
      check("de färdiga sidorna: klubb, arena, stad, serie, land och guide", !ut.length, ut.join(" | ")); await ctx.close();
    }
    // 1g. Spöktangentbordet på iPhone: efter en annan app tror telefonen att tangentbordet täcker hela skärmen (visualViewport.height = -47).
    // Menyn, toppraden och öppna rutor ska ändå ligga rätt, och sidan får inte skrolla i väg av sig själv.
    {
      const ctx = await b.newContext({ ...devices["iPhone 13"], viewport: { width: 390, height: 797 } }); await ctx.route(/^https?:\/\/(?!localhost)/, r => r.abort());
      await ctx.addInitScript(() => {
        window.GROUNDLY_FIREBASE_BASE = "/fb"; localStorage.setItem("fk-lang", "sv"); localStorage.setItem("gl-ob", "done"); localStorage.setItem("gl-inst", "never");
        const F = new EventTarget(); Object.assign(F, { height: 797, width: 390, scale: 1, offsetTop: 0, offsetLeft: 0 }); Object.defineProperty(window, "visualViewport", { value: F });
        let on = false, L = 0; const upd = () => { if (!on) return; const y = scrollY; if (y - L > 844) L = y - 844; if (y < L) L = y; const o = Math.round(y - L); if (o !== F.offsetTop) { F.offsetTop = o; document.documentElement.style.setProperty("--sim", o + "px"); F.dispatchEvent(new Event("scroll")); } };
        // menyn sitter fast i telefonens fönster (L), eller är sticky mot samma fönster och aldrig längre ner än sidans slut
        const men = () => { requestAnimationFrame(men); const n = document.querySelector(".bnav"), h = document.documentElement; if (!n) return; if (!on) { h.style.setProperty("--simn", "0px"); return; } const st = getComputedStyle(n).position === "sticky", v = parseFloat(h.style.getPropertyValue("--vvd")) || 0, e = h.scrollHeight, y = scrollY; h.style.setProperty("--simn", (st ? Math.min(L + 797 + v, e) - Math.min(y + 797 + v, e) : L - y) + "px"); }; requestAnimationFrame(men);
        // telefonen räknar om skärmen när ett tangentbord stängs (window.bot = vilken sort som hjälper)
        window.bot = ""; document.addEventListener("focusout", e => { if (e.target.id !== "vvbot" || (e.target.getAttribute("inputmode") || "riktig") !== bot) return; on = false; F.height = 797; F.offsetTop = 0; document.documentElement.style.setProperty("--sim", "0px"); setTimeout(() => { F.dispatchEvent(new Event("resize")); F.dispatchEvent(new Event("scroll")); }, 50); }, true);
        addEventListener("scroll", upd, { capture: true }); window.spok = () => { on = true; L = scrollY; F.height = -47; F.dispatchEvent(new Event("resize")); upd(); };
        addEventListener("DOMContentLoaded", () => { const s = document.createElement("style"); s.textContent = ".bnav{translate:0 var(--simn,0px)}.phview{top:calc(0px - var(--sim,0px))!important;bottom:var(--sim,0px)!important}.topbar{translate:0 calc(-1*var(--sim,0px))}"; document.head.appendChild(s); });
      });
      const p = await ctx.newPage(), errs = []; p.on("pageerror", e => errs.push(e.message)); await p.goto(URL + "?klubb=stp"); await p.waitForFunction(() => typeof dbState !== "undefined" && dbState === "ready", null, { timeout: 30000 }); await p.waitForTimeout(1200);
      const lage = () => p.evaluate(() => [Math.round(document.querySelector(".bnav").getBoundingClientRect().bottom), Math.round(document.querySelector(".topbar").getBoundingClientRect().top), Math.round(scrollY)]), ut = [];
      await p.evaluate(() => { scrollTo(0, 200); spok(); }); await p.waitForTimeout(500);
      for (const [dy, vill] of [[400, 600], [900, 1500], [-300, 1200]]) { await p.evaluate(d => scrollBy(0, d), dy); await p.waitForTimeout(1500); const [m, t, y] = await lage(); if (Math.abs(m - 797) > 2 || Math.abs(t) > 2 || Math.abs(y - vill) > 3) ut.push(`efter ${dy}: menyn ${m}, toppraden ${t}, skroll ${y} (väntat ${vill})`); }
      await p.evaluate(() => openSettings()); await p.waitForTimeout(400); const o = await p.evaluate(() => { const r = document.getElementById("setOv").getBoundingClientRect(); return [Math.round(r.top), Math.round(r.bottom)]; }); if (Math.abs(o[0]) > 2 || Math.abs(o[1] - 797) > 2) ut.push("inställningarna " + o.join("–"));
      // boten: när fingret släpps efter en skroll öppnas och stängs ett osynligt fält, och telefonen räknar om
      await p.evaluate(() => { closeSettings && closeSettings(); }).catch(() => {}); await p.keyboard.press("Escape"); await p.waitForTimeout(300);
      for (const slag of ["none", "riktig"]) {
        await p.evaluate(s => { bot = s; }, slag); const y0 = await p.evaluate(() => { dispatchEvent(new TouchEvent("touchstart")); scrollBy(0, 200); return Math.round(scrollY); }); await p.waitForTimeout(60); await p.evaluate(() => dispatchEvent(new TouchEvent("touchend"))); await p.waitForTimeout(1300);
        const r = await p.evaluate(() => ({ vh: visualViewport.height, kvar: !!document.getElementById("vvbot"), y: Math.round(scrollY), m: Math.round(document.querySelector(".bnav").getBoundingClientRect().bottom), pos: getComputedStyle(document.querySelector(".bnav")).position }));
        if (slag === "none" ? r.vh === 797 && (r.kvar || Math.abs(r.y - y0) > 2 || Math.abs(r.m - 797) > 2 || r.pos !== "fixed") : r.kvar || Math.abs(r.m - 797) > 2) ut.push("boten " + slag + " " + JSON.stringify(r) + " från " + y0);
        if (slag === "none" && r.vh !== 797) ut.push("boten kördes inte " + JSON.stringify(r));
      }
      check("menyn på iPhone efter en annan app (spöktangentbord)", !ut.length && !errs.length, ut.concat(errs.slice(0, 1)).join(" | ")); await ctx.close();
    }
    // 1h. Klubbkortets rutor: inga ord bryts mitt i (webbadresser, långa arenanamn) och alla rader är fulla. Knappen till matchen heter Matchinfo och öppnar matchen
    {
      const { p, ctx, errs } = await page(b), ut = []; await p.setViewportSize({ width: 390, height: 844 }); await p.evaluate(() => goTop("klubbar")); await p.waitForTimeout(400);
      const prov = await p.evaluate(() => {
        const box = document.getElementById("clubList"), L = Object.values(C).filter(c => !isNat(c)), host = c => (webUrl(c) || "").replace(/^https:\/\/(www\.)?/, "").replace(/\/.*$/, ""), fel = [];
        const val = [...L.sort((a, b) => host(b).length - host(a).length).slice(0, 25), ...L.filter(c => /RheinEnergie|Vanderpoorten|Ludwigsparkstadion|Stadsparksvallen/.test(c.s || ""))];
        for (const c of val) {
          openClub = c.id; box.innerHTML = clubCard(c, false); fitCard("clubList"); const g = box.querySelector(".cxfacts"), G = g.getBoundingClientRect(), rad = {}; g.classList.add("mat");
          for (const d of g.children) { const e = d.querySelector("dd"), r = document.createRange(), q = d.getBoundingClientRect(); r.selectNodeContents(e); if (r.getBoundingClientRect().right > e.getBoundingClientRect().right + .6) fel.push(c.n + ": " + e.innerText); rad[Math.round(q.top)] = Math.max(rad[Math.round(q.top)] || 0, q.right); }
          if (Object.values(rad).some(x => x < G.right - 1.5)) fel.push(c.n + ": tom plats"); g.classList.remove("mat");
        } openClub = null; renderClubs(); return { antal: val.length, fel };
      }); if (prov.antal < 28 || prov.fel.length) ut.push(prov.antal + " prövade", ...prov.fel.slice(0, 3));
      const id = await p.evaluate(() => { const f = Object.values(C).find(c => !isNat(c) && upcomingFor(c.id)[0]); return f && f.id; });
      await p.evaluate(id => { const x = document.createElement("button"); x.dataset.open = id; document.body.appendChild(x); x.click(); x.remove(); }, id); await p.waitForTimeout(600);
      const kn = p.locator(".cxnext [data-mopen]").first(), txt = (await kn.innerText()).trim(); await kn.click(); await p.waitForTimeout(500);
      if (txt !== "Matchinfo" || !await p.evaluate(() => !!document.getElementById("msOv"))) ut.push("knappen: " + txt);
      const pr = await p.evaluate(() => { for (const c of Object.values(C)) { const m = upcomingFor(c.id).find(isPrel); if (m) { const d = document.createElement("div"); d.innerHTML = matchRow(m, Date.now()); return (d.querySelector(".ko").textContent.match(/prel/g) || []).length; } } return 1; }); if (pr !== 1) ut.push("prel. står " + pr + " gånger i tidsrutan");
      check("klubbkortets rutor och Matchinfo", !ut.length && !errs.length, ut.concat(errs.slice(0, 1)).join(" | ")); await ctx.close();
    }
    // 1i. Tabellerna: strecken för uppflyttning, kval och nedflyttning finns även i färdigspelade säsonger och där källan inte skickar med platserna
    {
      const { p, ctx, errs } = await page(b), ut = []; await p.evaluate(() => setMode("tabell")); await p.waitForTimeout(700);
      for (const [l, s, vill] of [["Ettan Södra", "2026", "1,2,12,13"], ["Superettan", "2026", "2,3,12,14"], ["Premier League", "2005-06", "4,17"]]) {
        await p.evaluate(([l, s]) => { tblLeague = l; tblSeason = s; renderTable(); }, [l, s]); await p.waitForTimeout(900);
        const r = await p.evaluate(() => { const t = document.querySelector("#tblBox .ltbl"); return { streck: t ? [...t.tBodies[0].rows].map((r, i) => r.classList.contains("zl") ? i : 0).filter(Boolean).join() : "ingen tabell", text: document.querySelectorAll("#tblBox .tzleg li").length }; });
        if (r.streck !== vill || r.text < 2) ut.push(`${l} ${s}: ${JSON.stringify(r)}`);
      }
      // samma streck på webbens seriesidor (byggs av scripts/build-pages.js, finns inte om bara appen är byggd)
      const sida = require("path").join(__dirname, "..", "site", "serie", "ettan-sodra", "index.html"); if (require("fs").existsSync(sida)) { const h = require("fs").readFileSync(sida, "utf8"), n = (h.match(/<tr class="zl">/g) || []).length; if (n < 2 || !h.includes('class="tzleg"')) ut.push("webbsidan Ettan Södra: " + n + " streck"); }
      // källan har skickat startår 2286 för en serie: inga säsonger i framtiden i arkivet
      const arkiv = require("path").join(__dirname, "..", "site", "archive", "index.json"), fram = JSON.parse(require("fs").readFileSync(arkiv, "utf8")).filter(x => +x[2].slice(0, 4) > new Date().getFullYear() + 1 || +x[2].slice(0, 4) < 1900); if (fram.length) ut.push("orimlig säsong: " + fram.slice(0, 3).map(x => x[1] + " " + x[3]).join());
      check("strecken i färdigspelade tabeller", !ut.length && !errs.length, ut.concat(errs.slice(0, 1)).join(" | ")); await ctx.close();
    }
    // 1j. Matcher i en stad: hela ortnamnet ska stämma (Rom fick förut matcher i Tromsø), och "Matcher i …" på arenakortet leder direkt till listan, inte till kalendern ovanför
    {
      const { p, ctx, errs } = await page(b), ut = [];
      const r = await p.evaluate(() => { const o = {}; radius = 0; for (const [q, fel, ratt] of [["Rom", "Tromsø", "Rom"], ["Nice", "Chojnice", "Nice"], ["Essen", "Tessenderlo", "Essen"], ["Hambu", "Bad Hamburg", "Hamburg"], ["Wembley", "Wemb", "London"]]) { cityQ = q; o[q] = [placeHit({ city: fel, venue: "" }), placeHit({ city: ratt, venue: q === "Wembley" ? "Wembley Stadium" : "" })]; } cityQ = "Córdoba"; o.cordoba = [placeHit({ city: "Córdoba (Argentina)", venue: "" }), placeHit({ city: "Córdoba", venue: "" })]; cityQ = ""; return o; });
      for (const [q, [fel, ratt]] of Object.entries(r)) if ((fel && q !== "Hambu") || !ratt) ut.push(q + " " + fel + " " + ratt);
      const stad = await p.evaluate(() => { const t = today(), x = arenas().find(x => x.city && cityUp(x.city) > 5 && arenaUpcoming(x).length > 5); goTop("arenor"); const q = document.getElementById("aq"); q.value = x.s; q.dispatchEvent(new Event("input", { bubbles: true })); return { rk: x.rk, city: x.city }; }); await p.waitForTimeout(700);
      await p.evaluate(rk => { const c = [...document.querySelectorAll("#arenaList [data-arenac]")].find(e => e.dataset.arenac === rk); c && c.click(); }, stad.rk); await p.waitForTimeout(600);
      await p.evaluate(() => { const l = document.querySelector("#arenaList .card.ax .cxsh [data-city]"); l && l.click(); }); await p.waitForTimeout(900);
      const v = await p.evaluate(() => { const c = document.getElementById("matchCount"), k = c.getBoundingClientRect(), m = document.querySelector("#matchList .mrow"); return { mode, stad: cityQ, text: c.innerText.slice(0, 60), topp: Math.round(k.top), rad: m ? Math.round(m.getBoundingClientRect().top) : null, h: innerHeight }; });
      if (v.mode !== "matcher" || v.stad !== stad.city || !/^[1-9]/.test(v.text) || v.topp < 60 || v.topp > 220 || !(v.rad < v.h - 200)) ut.push(JSON.stringify([stad, v]));
      check("matcher i en stad: rätt ort och direkt till listan", !ut.length && !errs.length, ut.concat(errs.slice(0, 1)).join(" | ")); await ctx.close();
    }
    // 1k. Städer: listan närmast hemma först, kortet med orterna intill, lika många matcher på kortet som i listan det leder till, och pilen tillbaka till rätt ställe
    {
      const { p, ctx, errs } = await page(b), ut = [], lage = () => p.evaluate(() => ({ mode, stad: openStad, q: cq, y: Math.round(scrollY), pil: !document.getElementById("tbBack").hidden, kort: (document.querySelector("#stadList .card.sel .kn") || {}).textContent || "" })), klick = async f => { await p.evaluate(f); await p.waitForTimeout(600); };
      await klick(`homeTown = "Jönköping"; goTop("stader")`);
      const l = await p.evaluate(() => ({ n: +document.querySelector("#cyCount b").textContent, namn: [...document.querySelectorAll("#stadList .cyr .name")].slice(0, 2).map(e => e.textContent), dubb: cities().filter(o => new Set(o.ar.map(x => x.k)).size < o.ar.length).map(o => o.n), utan: cities().filter(o => !GEO[o.n]).length }));
      if (l.n < 2000 || l.namn.join() !== "Jönköping,Huskvarna" || l.dubb.length || l.utan) ut.push("listan " + JSON.stringify(l));
      await klick(`document.querySelectorAll("#stadList .cyr")[12].scrollIntoView({block:"center"})`); const y0 = (await lage()).y; await klick(`document.querySelectorAll("#stadList .cyr")[12].click()`); const a = await lage(); await klick(`document.getElementById("tbBack").click()`); const a2 = await lage();
      if (!a.kort || !a.pil || a2.stad || a2.pil || Math.abs(a2.y - y0) > 3) ut.push("tillbaka " + JSON.stringify([y0, a, a2]));
      await klick(`openCityCard("Jönköping")`); const j = await p.evaluate(() => document.querySelector("#stadList .card.sel").innerText); if (!/Stadsparksvallen/.test(j) || !/Vapenvallen/.test(j)) ut.push("orterna intill saknas");
      await klick(`document.querySelector("#stadList .cynear [data-stad]").click()`); const c = await lage(); await klick(`document.getElementById("tbBack").click()`); const c2 = await lage(); if (c.kort === "Jönköping" || !c.pil || c2.kort !== "Jönköping") ut.push("nära " + JSON.stringify([c, c2]));
      const m = await p.evaluate(() => { const s = cySoon(), o = cities().map(o => [o, cyMatches(o).filter(s).length]).sort((a, b) => b[1] - a[1])[0][0]; openCityCard(o.n); return { stad: o.n, n: cyMatches(o, cyNear(o).length && cyMatches(o, 1).filter(s).length > cyMatches(o).filter(s).length).filter(s).length }; }); await p.waitForTimeout(600);
      if (m.n) { await klick(`document.querySelector("#stadList .kfakta [data-city]").click()`); const v = await p.evaluate(() => { const pl = resolvePlace(); return { mode, text: document.getElementById("matchCount").innerText, spelade: MATCHES.filter(x => inDates(x) && mPast(x) && placeDist(x, pl) !== null).length }; }); if (v.mode !== "matcher" || Math.abs(parseInt(v.text) - v.spelade - m.n) > 3) /* listan räknar även dagens redan spelade matcher, kortet bara de kommande */ ut.push("matcherna " + JSON.stringify([m, v])); await klick(`document.querySelector("#matchCount [data-stad]").click()`); if ((await lage()).kort === "") ut.push("från matcherna"); }
      await klick(`goTop("stader")`); const t = await lage(); if (t.stad || t.q || t.pil) ut.push("fliken " + JSON.stringify(t));
      if (!await p.evaluate(() => { const a = upIndex(); cy30(); cyMatches(cities()[0], 1); return a === upIndex(); })) ut.push("matchindexet räknas om i onödan");
      check("städer: listan, kortet, orterna intill och vägen tillbaka", !ut.length && !errs.length, ut.concat(errs.slice(0, 1)).join(" | ")); await ctx.close();
    }
    // 1k2. Foton på arena- och stadskorten: namnet ovanför, fotografens namn och licens under, och inget foto utan den texten. Platser utan foto har bara text
    {
      const fs = require("fs"), dir = require("path").join(__dirname, "..", "site", "foto"), ut = [], { p, ctx, errs } = await page(b), fil = fs.existsSync(dir) ? fs.readdirSync(dir) : [], bild = new Set(fil.filter(f => f.endsWith(".avif")).map(f => f.slice(0, -5)));
      for (const f of fil.filter(f => f.endsWith(".json"))) { const x = JSON.parse(fs.readFileSync(dir + "/" + f, "utf8")); if (!x.n || !/^https:\/\/commons\.wikimedia\.org\/wiki\/File:/.test(x.u) || !!x.l !== !!x.lu || (x.lu && !/^https:\/\/creativecommons\.org\//.test(x.lu))) ut.push("uppgifter " + f); }
      const r = await p.evaluate(() => { const A = arenas().map(x => [x.rk, fotoA(x)]), S = cities().map(o => [o.n, fotoS(o)]), f = L => [(L.find(x => x[1]) || [])[0], (L.find(x => !x[1]) || [])[0]]; return { nr: [...A, ...S].map(x => x[1].replace("W", "")).filter(Boolean), a: f(A), s: f(S) }; });
      const saknas = r.nr.filter(i => !bild.has(i) || !fil.includes(i + ".json")); if (saknas.length) ut.push("bilder saknas " + saknas.length);
      for (const [fn, L] of [["openArenaCard", r.a], ["openCityCard", r.s]]) for (const [k, vill] of [[L[0], true], [L[1], false]]) { if (k === undefined) continue;
        await p.evaluate(([fn, k]) => window.eval(fn)(k), [fn, k]); await p.waitForTimeout(700);
        const o = await p.evaluate(() => { const c = [...document.querySelectorAll(".card.sel.kx")].find(e => e.offsetParent), f = c && c.querySelector(".kf"), i = f && f.querySelector("img"), a = f ? [...f.querySelectorAll("figcaption a")].map(x => x.href) : []; return { namn: !!c && !!c.querySelector(".kn"), foto: !!f, ok: !f || (i.complete && i.naturalWidth > 0 && a.length >= 2 && a[0].startsWith("https://commons.wikimedia.org/") && a[a.length - 1].startsWith("mailto:") && c.querySelector(".kn").getBoundingClientRect().bottom <= f.getBoundingClientRect().top + 1) }; });
        if (!o.namn || o.foto !== vill || !o.ok) ut.push(k + " " + JSON.stringify(o)); }
      // guidernas bilder i appen: foton med fotografer och licenser på en rad under, och den tecknade bilden om fotot inte går att visa
      await p.evaluate(() => { RESA_TAB = "top"; setMode("resa"); }); await p.waitForTimeout(900);
      const gd = () => p.evaluate(() => { const k = [...document.querySelectorAll(".guides")].find(e => e.offsetParent), I = k ? [...k.querySelectorAll(".gdcard img")] : []; I.forEach(i => i.loading = "eager"); return { n: I.length, foto: I.filter(i => /foto\/\w+\.avif$/.test(i.src) && i.complete && i.naturalWidth).length, ritad: I.filter(i => /bild\.svg$/.test(i.src) && i.complete && i.naturalWidth).length, namn: k ? k.querySelectorAll('.gdfk a[href*="commons.wikimedia.org"]').length : 0 }; });
      await gd(); await p.waitForTimeout(700); const g1 = await gd(); if (!g1.n || g1.foto + g1.ritad !== g1.n || g1.namn !== g1.foto) ut.push("guiderna " + JSON.stringify(g1));
      if (g1.foto) { await p.evaluate(() => document.querySelectorAll(".guides [data-gdf]").forEach(i => i.src = "foto/finnsinte.avif")); await p.waitForTimeout(700); const g2 = await gd(); if (g2.ritad !== g2.n || g2.namn) ut.push("guiderna utan foton " + JSON.stringify(g2)); }
      check("foton på arenor och städer: namnet överst, fotograf och licens under", !ut.length && !errs.length, ut.slice(0, 4).concat(errs.slice(0, 1)).join(" | ") || (r.nr.length ? "" : "inga foton i bygget")); await ctx.close();
    }
    // 1l. Stadssidorna på webben: samma städer, och lika många arenor och klubbar, som på stadskorten i appen. "Planera en resa till …" öppnar planeraren med staden och en väg tillbaka till sidan
    {
      const fs = require("fs"), dir = require("path").join(__dirname, "..", "site", "stad"), ut = [], { p, ctx, errs } = await page(b, { user: false });
      if (fs.existsSync(dir)) {
        const app = await p.evaluate(() => cities().filter(o => o.ar.length > 1).map(o => [o.n, o.ar.length + "," + o.cl.length])), web = {};
        for (const d of fs.readdirSync(dir)) { const f = dir + "/" + d + "/index.html"; if (!fs.existsSync(f)) continue; const h = fs.readFileSync(f, "utf8"), n = /\?stad=([^"&]+)/.exec(h), q = /<p class="sub">.*? · (\d+) arenor · (\d+) klubb/.exec(h); if (n && q) web[decodeURIComponent(n[1])] = q[1] + "," + q[2]; }
        const fel = app.filter(([n, a]) => web[n] !== a); if (app.length < 300 || fel.length || Object.keys(web).length !== app.length) ut.push(`${app.length} i appen, ${Object.keys(web).length} på webben, skiljer: ` + fel.slice(0, 4).map(([n, a]) => `${n} ${a}/${web[n]}`).join("; "));
        await p.goto(URL + "stad/hamburg/"); await p.click(".cta .btn.big"); await p.waitForSelector(".tripshared [data-pgback]", { timeout: 15000 }).catch(() => {}); const t = await p.evaluate(() => (document.querySelector(".tripshared") || {}).innerText || ""); if (!t.includes("Resa till Hamburg")) ut.push("planeraren: " + t.slice(0, 80));
        else { await p.click("[data-pgback]"); await p.waitForTimeout(900); if (!p.url().endsWith("/stad/hamburg/")) ut.push("tillbaka: " + p.url()); }
      }
      check("stadssidorna på webben stämmer med appen", !ut.length && !errs.length, ut.concat(errs.slice(0, 1)).join(" | ")); await ctx.close();
    }
    // 1m. Rättningar som är godkända i appen (src/overrides.json) gäller i grunddatan och på klubbsidorna på webben, och nattjobbet som flyttar klubbar mellan serier kan läsa och ändra klubblistan
    {
      const fs = require("fs"), path = require("path"), ROT = path.join(__dirname, ".."), ut = [], OV = JSON.parse(fs.readFileSync(path.join(ROT, "src", "overrides.json"), "utf8")), { p, ctx, errs } = await page(b, { user: false }), KD = path.join(ROT, "site", "klubb");
      const med = Object.entries(OV).filter(([, o]) => o.cap), app = await p.evaluate(ids => Object.fromEntries(ids.map(id => [id, (CLUBS.find(r => r[0] === id) || [])[9]])), med.map(x => x[0]));
      for (const [id, o] of med) if (app[id] !== o.cap) ut.push(`${id}: ${app[id]} i appen, ${o.cap} godkänt`);
      if (fs.existsSync(KD) && med.length) { const kvar = new Map(med.map(([id, o]) => ["?klubb=" + encodeURIComponent(id) + '"', [id, o.cap]])); for (const d of fs.readdirSync(KD)) { const f = path.join(KD, d, "index.html"); if (!fs.existsSync(f)) continue; const h = fs.readFileSync(f, "utf8"); for (const [k, [id, cap]] of kvar) if (h.includes(k)) { kvar.delete(k); if (!h.replace(/[\s\u00a0\u202f]/g, "").includes(">" + cap + "<")) ut.push(id + ": webbsidan visar inte " + cap); } if (!kvar.size) break; } if (kvar.size) ut.push("hittar inte sidan för " + [...kvar.values()].map(x => x[0]).join(", ")); }
      try { const { editRow } = require("../tools/update-leagues.js"), SRC = path.join(ROT, "src"); let n = 0; for (const f of fs.readdirSync(SRC).filter(f => /^clubs.*\.js$/.test(f) && f !== "clubs.js")) { const L = require(path.join(SRC, f)), T = fs.readFileSync(path.join(SRC, f), "utf8"); if (!Array.isArray(L)) { ut.push(f + " är ingen klubblista"); continue; } for (const c of L.filter(c => Array.isArray(c) && c[6] && c[7] != null).slice(0, 5)) { editRow(T, c, "Testserie", 9, 1); n++; } } if (n < 50) ut.push("bara " + n + " rader provade"); } catch (e) { ut.push("nattjobbet: " + e.message); }
      check("godkända rättningar på webben, och nattjobbet kan flytta klubbar", !ut.length && !errs.length, ut.concat(errs.slice(0, 1)).slice(0, 4).join(" | ")); await ctx.close();
    }
    // 1c. Bakåt: pil när en tråd öppnas, "Allt om klubben" finns kvar när man kommer tillbaka, och telefonens bakåt stänger en öppen ruta först
    {
      const { p, ctx, errs } = await page(b, { fs: { "users/uidT/data/logg": { attended: [], since: "2025-01-01", wishMatches: [], wishClubs: [] }, "profiles/u2": { name: "Adrian" }, "forum/u2": { posts: [{ id: "p1", title: "Bästa läktaren?", body: "Vad tycker ni?", club: "mff", kind: "fraga", at: "2026-12-18T10:00:00Z" }] } } });
      const klick = async s => { await p.evaluate(s => document.querySelector(s).click(), s); await p.waitForTimeout(500); }, pil = () => p.evaluate(() => !document.getElementById("tbBack").hidden);
      await p.evaluate(() => goTop("forum")); await p.waitForTimeout(400); await klick("#forumList [data-thread]"); const a1 = await pil() && await p.evaluate(() => !!openThread); await klick("#tbBack"); const a2 = await p.evaluate(() => mode === "forum" && !openThread);
      await p.evaluate(() => { const b = document.createElement("button"); b.dataset.open = "mff"; document.body.appendChild(b); b.click(); b.remove(); }); await p.waitForTimeout(400); await klick(".cxboxes [data-commclub]"); await klick("#flodeList [data-homethread]"); await klick("#tbBack"); const a3 = await p.evaluate(() => mode === "flode" && flodeClub === "mff");
      await p.evaluate(() => openSettings()); await p.waitForTimeout(200); await p.goBack(); await p.waitForTimeout(500); const a4 = await p.evaluate(() => mode === "flode" && !document.getElementById("setOv"));
      check("bakåt: tråd, Allt om klubben och öppen ruta", a1 && a2 && a3 && a4 && !errs.length, [a1, a2, a3, a4].join(" ") + (errs[0] ? " " + errs[0] : "")); await ctx.close();
    }
    // 2. Planera resa: sök, spara, välj matcher, biljett, checklista, flera städer, ihopfällt kort
    {
      const { p, ctx, errs } = await page(b);
      const city = await p.evaluate(() => { const now = Date.now(); const m = MATCHES.find(x => x.kickoff && mTs(x) > now + 3 * 864e5 && x.city && GEO[x.city] && String(x.tier) === "1"); return m && m.city; });
      const d = await p.evaluate(() => { const t = today(); return [addDays(t, 3), addDays(t, 12)]; });
      await p.evaluate(() => goTop("resa"));
      // innehållet står still när man skriver (förut kröp det ner en bildpunkt för varje bokstav, se fixTabGap)
      await p.waitForTimeout(500); const form = () => p.evaluate(() => document.querySelector("#resaForm").getBoundingClientRect().top); const f0 = await form(); await p.focus("#rCity"); for (const c of "Hambu") { await p.keyboard.type(c); await p.waitForTimeout(160); } const f1 = await form();
      check("resa: formuläret står still när man skriver", Math.abs(f1 - f0) < .6, (f1 - f0).toFixed(1) + " px");
      await p.fill("#rCity", city); await p.fill("#rFrom", d[0]); await p.fill("#rTo", d[1]); await p.click("#resaForm button[type=submit]"); await p.waitForTimeout(400);
      const n = await p.evaluate(() => document.querySelectorAll("#resaList .mrow").length);
      check("resa: sök visar matcher", n > 0, city + ", " + n + " matcher");
      await p.evaluate(() => document.querySelector("[data-tripsave]").click()); await p.waitForTimeout(300);
      check("resa: spara", await p.evaluate(() => myTrips().length === 1));
      await p.evaluate(() => { document.querySelectorAll("#resaList [data-wishm]")[0].click(); }); await p.waitForTimeout(300);
      // i planeraren två knappar per match även när den är tillagd (lagnamnen och serien är också knappar, de räknas inte); biljetten bockas av i den sparade resan
      const kn = await p.evaluate(() => [...document.querySelectorAll("#resaList .mrow .mp.mpr button, #resaList .mrow .mpr button")].length ? Math.max(...[...document.querySelectorAll("#resaList .mrow")].map(r => r.querySelectorAll(".mpr button").length)) : -1);
      await p.evaluate(() => { RESA = { ...RESA, city: "" }; renderResa(); }); await p.waitForTimeout(200);
      await p.evaluate(() => { const b = document.querySelector(".trip [data-tixm]"); b && b.click(); }); await p.waitForTimeout(300);
      check("resa: två knappar per match, Har biljett i den sparade resan", kn === 2 && await p.evaluate(() => MY.wishMatches.length === 1 && MY.wishMatches[0].tix === true), "knappar " + kn);
      const card = await p.evaluate(() => { const t = document.querySelector(".trip"); return t && !t.classList.contains("closed") && !!t.querySelector(".tripcheck"); });
      check("resa: kort med Att boka", card);
      await p.evaluate(() => document.querySelector("[data-tripbk$=':h']").click()); await p.waitForTimeout(200);
      check("resa: bocka hotell", await p.evaluate(() => myTrips()[0].bk && myTrips()[0].bk.h === true));
      await p.evaluate(() => document.querySelector("[data-tripx]").click()); await p.waitForTimeout(200);
      check("resa: fäll ihop", await p.evaluate(() => !!document.querySelector(".trip.closed")));
      await p.evaluate(() => document.querySelector("[data-tripx]").click()); await p.waitForTimeout(150);
      await p.evaluate(() => document.querySelector(".tripmenu [data-tripadd]").click()); await p.waitForTimeout(300);
      const c2 = await p.evaluate(c => { const m = MATCHES.find(x => x.kickoff && x.city && x.city !== c && GEO[x.city]); return m && m.city; }, city);
      await p.fill("#rCity", c2); await p.click("#resaForm button[type=submit]"); await p.waitForTimeout(300);
      await p.evaluate(() => document.querySelector("[data-legadd]").click()); await p.waitForTimeout(300);
      check("resa: lägg till stad", await p.evaluate(() => (myTrips()[0].legs || []).length === 2));
      await p.evaluate(() => document.querySelector("[data-tripask]").click()); await p.waitForTimeout(400);
      check("resa: Fråga i forumet + tillbaka", await p.evaluate(() => mode === "forum" && !!document.getElementById("fTitle").value && !document.getElementById("backPill").hidden));
      await p.click(await p.isVisible("#tbBack") ? "#tbBack" : "#backPill"); await p.waitForTimeout(300);
      await p.evaluate(() => { const b = document.querySelector("[data-wdel]"); b && b.click(); }); await p.waitForTimeout(150);
      await p.evaluate(() => { const b = document.querySelector("[data-wdelok]"); b && b.click(); }); await p.waitForTimeout(300);
      check("resa: ta bort match med bekräftelse", await p.evaluate(() => mode === "resa" && MY.wishMatches.length === 0));
      await p.evaluate(() => { const t = document.querySelector(".trip"); if (t.classList.contains("closed")) t.querySelector("[data-tripx]").click(); }); await p.waitForTimeout(150);
      await p.evaluate(() => { if (!document.querySelector(".tripmenu")) document.querySelector("[data-tripmenu]").click(); }); await p.waitForTimeout(150);
      await p.evaluate(() => document.querySelector(".tripmenu [data-tripdel]").click()); await p.waitForTimeout(150);
      const asked = await p.evaluate(() => !!document.querySelector(".tripdelask") && myTrips().length === 1);
      await p.evaluate(() => document.querySelector("[data-tripdelok]").click()); await p.waitForTimeout(200);
      check("resa: ta bort resa frågar först", asked && await p.evaluate(() => myTrips().length === 0));
      await p.evaluate(() => { RESA_TAB = "top"; renderResa(); }); await p.waitForTimeout(300);
      check("topplistan visar städer", await p.evaluate(() => document.querySelectorAll(".toprow").length >= 3));
      check("resa: inga sidfel", !errs.length, errs.slice(0, 2).join(" | "));
      await ctx.close();
    }
    // 2b. Påminnelse om osparad resa när man lämnar planeraren
    {
      const { p, ctx, errs } = await page(b);
      const city = await p.evaluate(() => { const now = Date.now(); const m = MATCHES.find(x => x.kickoff && mTs(x) > now + 3 * 864e5 && x.city && GEO[x.city] && String(x.tier) === "1"); return m && m.city; });
      const d = await p.evaluate(() => { const t = today(); return [addDays(t, 3), addDays(t, 12)]; });
      await p.evaluate(() => goTop("resa"));
      await p.fill("#rCity", city); await p.fill("#rFrom", d[0]); await p.fill("#rTo", d[1]); await p.click("#resaForm button[type=submit]"); await p.waitForTimeout(400);
      await p.evaluate(() => document.querySelectorAll("#resaList [data-wishm]")[0].click()); await p.waitForTimeout(300);
      await p.evaluate(() => goTop("hem")); await p.waitForTimeout(200);
      check("resa: påminnelse om osparad resa", await p.evaluate(() => !!document.getElementById("tripAsk") && mode === "resa"));
      await p.evaluate(() => document.getElementById("taSave").click()); await p.waitForTimeout(300);
      check("resa: spara från påminnelsen", await p.evaluate(() => mode === "hem" && myTrips().length === 1 && !document.getElementById("tripAsk")), errs.join(" | "));
      await p.evaluate(() => goTop("resa")); await p.waitForTimeout(300);
      check("klubbförslag: godkänd klubb läggs in", await p.evaluate(() => { applyClubX([{ id: "u-test", n: "Testklubben IF", c: "Sverige", city: "Skövde", l: "Division 4" }]); return !!C["u-test"] && C["u-test"].user && CLUBS.some(r => r[0] === "u-test"); }));
      await p.evaluate(() => { if (NY) { const mt = document.querySelector('[data-resatab="mine"]'); if (mt) mt.click(); } }); await p.waitForTimeout(300);
      { const had = await p.evaluate(() => { const b = document.querySelector(NY ? "#resaList [data-tripopen]" : ".trip .tripmore [data-tripopen]"); if (!b) return false; b.click(); return true; }); await p.waitForTimeout(400);
        check("resa: knapp Lägg till fler matcher", had && await p.evaluate(() => !!document.querySelector("#resaList [data-wishm]") && !!document.getElementById("rTo"))); }
      { const nt = await p.evaluate(() => addDays(today(), 14)); await p.fill("#rTo", nt); await p.click("#resaForm button[type=submit]"); await p.waitForTimeout(400);
        check("resa: ändra datum på sparad resa", await p.evaluate(nt => myTrips().length === 1 && myTrips()[0].to === nt, nt)); }
      { const c2 = await p.evaluate(c1 => { const t = today(), e = addDays(t, 14); const m = MATCHES.find(x => x.city && x.city !== c1 && GEO[x.city] && GEO[c1] && roadKm(GEO[x.city], GEO[c1]) > 150 && x.kickoff && koDay(x.kickoff) > t && koDay(x.kickoff) <= e); return m && m.city; }, city);
        if (c2) { await p.fill("#rCity", c2); await p.click("#resaForm button[type=submit]"); await p.waitForTimeout(400);
          await p.evaluate(() => [...document.querySelectorAll("#resaList [data-wishm]")].find(b => !isWishM(b.dataset.wishm))?.click()); await p.waitForTimeout(300);
          check("resa: ny stad i öppen resa läggs till i resan", await p.evaluate(() => myTrips().length === 1 && tripLegs(myTrips()[0]).length === 2)); } }
      await ctx.close();
    }
    // 3. Logga match, tidsändring, kalenderval, statistikkö
    {
      const { p, ctx, errs } = await page(b);
      const ok = await p.evaluate(() => { const m = MATCHES.find(x => x.kickoff && mTs(x) > Date.now() + 2 * 864e5 && x.home && x.away); const w = { ...slim(m), kickoff: new Date(Date.parse(m.kickoff) - 3 * 36e5).toISOString() }; mutate(d => { d.wishMatches = [w]; }); return !!m; });
      await p.waitForTimeout(300); await p.evaluate(() => goTop("hem")); await p.waitForTimeout(300);
      check("varning för ny matchtid", ok && await p.evaluate(() => !!document.querySelector(".moved [data-wmok]")));
      await p.evaluate(() => document.querySelector(".moved [data-wmok]").click()); await p.waitForTimeout(300);
      check("ny tid kan kvitteras", await p.evaluate(() => wishMoves().length === 0));
      await p.evaluate(() => { const m = MATCHES.find(x => x.score && x.home && x.away); mutate(d => { d.attended = [...d.attended, attendFromMatch(m)]; }); });
      await p.waitForTimeout(300);
      check("logga match", await p.evaluate(() => MY.attended.length === 1));
      await p.evaluate(() => { const m = MATCHES.find(x => x.kickoff && mTs(x) > Date.now()); document.body.insertAdjacentHTML("beforeend", calBtn(m, "btn", "Kal")); document.querySelector("[data-cal]:last-of-type").click(); });
      await p.waitForTimeout(200);
      check("kalender öppnar val (ingen direktnedladdning)", await p.evaluate(() => document.querySelectorAll("#calOv .calopt").length === 3));
      check("Mer om matchen på Hem fäller ut", await p.evaluate(() => { goTop("hem"); const b = document.querySelector('[data-homemore^="hero"]'); if (!b) return true; b.click(); const ok = document.querySelector('[data-homemore^="hero"]').getAttribute("aria-expanded") === "true"; document.querySelector('[data-homemore^="hero"]').click(); return ok && typeof moreBtn === "function"; }));
      check("matchfakta (tabell/form) för en dammatch", await p.evaluate(async () => { await Promise.all([loadXD("standings"), loadXD("players")]); const m = MATCHES.find(x => x.home && x.away && womenM(x) && [x.home, x.away].every(id => ((stRow(x.comp, id) || {}).r || [])[3] > 2)); if (!m) return true; const f = matchFacts(m); return f.length >= 2 && !/åskådare/.test(heroWhy(m)); }));
      check("gammal cachekopia skriver inte över kontot (3-vägssammanslagning)", await p.evaluate(() => {
        const base = { attended: [{ id: "a1" }, { id: "a2" }], trips: [], fav: "x" };
        const mine = { attended: [{ id: "a1" }, { id: "a2" }, { id: "a9" }], trips: [], fav: "x" };
        const srv = { attended: [{ id: "a1" }, { id: "a2" }, { id: "a3" }, { id: "a4" }], trips: [{ id: "t1" }, { id: "t2" }], fav: "y" };
        const r = merge3(base, mine, srv); const ids = r.attended.map(x => x.id).join(",");
        const del = merge3(base, { ...base, attended: [{ id: "a1" }] }, srv).attended.map(x => x.id).join(",");
        return ids === "a1,a2,a3,a4,a9" && r.trips.length === 2 && r.fav === "y" && del === "a1,a3,a4";
      }));
      check("Din nästa resa visas på startsidan", await p.evaluate(() => { if (myState !== "ready") return true; const keep = MY.trips, kw = MY.wishMatches; const t = { id: "nt1", city: "London", from: addDays(today(), 3), to: addDays(today(), 9), r: 50 }; MY.trips = [t]; const L = resaMatches(t) || []; if (!L.length) { MY.trips = keep; return true; } MY.wishMatches = [{ id: L[0].m._id }]; goTop("hem"); renderHome0(); const ok = !!document.querySelector(".nexttrip"); MY.wishMatches = []; renderHome0(); const hidden = !!document.querySelector(".nexttrip .ntempty"); MY.trips = keep; MY.wishMatches = kw; renderHome0(); return ok && hidden; }));
      check("sök lag i Matcher", await p.evaluate(() => { const m = MATCHES.find(x => x.home && C[x.home] && x.kickoff && koDay(x.kickoff) >= today() && koDay(x.kickoff) <= addDays(today(), 25)); if (!m) return false; dFrom = today(); dTo = addDays(today(), 400); pickMQ("team", m.home, C[m.home].n); const n = +document.getElementById("matchCount").querySelector("b").textContent; const ok = n > 0 && n === MATCHES.filter(x => inDates(x) && gOkM(x) && (x.home === m.home || x.away === m.home)).length; document.getElementById("cityClear").click(); return ok && MQ === null; }));
      check("sökförslag för lag och land", await p.evaluate(() => { const h = mqHits(C[MATCHES.find(x => x.home && C[x.home]).home].n); return h.teams.length > 0; }));
      check("anonym statistik finns", await p.evaluate(() => typeof track === "function" && USAGE_KEYS.size > 50));
      // bilderna man delar (match, säsong, karta, arenapass): alla ritas i båda formaten och har namnet i vitt längst ner, även med långa namn
      const bild = await p.evaluate(async () => { const keep = MY.attended, fel = []; const L = MATCHES.filter(x => x.score && C[x.home] && C[x.away]).slice(0, 14).map(attendFromMatch); L[0] = { ...L[0], homeName: "Borussia Mönchengladbach", awayName: "Trinidad och Tobago (dam)", venue: "The Karl-Liebknecht-Stadion am Babelsberger Park", score: "10-10" }; MY.attended = L;
        for (const id of ["match", "season", "map", "pass"]) { const i = document.createElement("img"); i.id = "img-" + id; document.body.appendChild(i); }
        for (const f of ["feed", "story"]) { shareFmt = f; for (const [id, rita] of [["match", () => drawMatch(L[0])], ["season", drawSeason], ["map", drawMap], ["pass", drawPass]]) { delete STUDIO[id]; try { await rita(); } catch (e) { fel.push(id + " " + e.message); continue; }
          const cv = STUDIO[id] && STUDIO[id].cv, H = f === "story" ? 1920 : 1350; if (!cv || cv.width !== 1080 || cv.height !== H) { fel.push(id + " " + f + " saknas"); continue; } const d = cv.getContext("2d").getImageData(142, H - (f === "story" ? 126 : 96), 260, 60).data; let vit = 0; for (let k = 0; k < d.length; k += 4) if (d[k] > 245 && d[k + 1] > 245 && d[k + 2] > 245) vit++; if (vit < 1500) fel.push(id + " " + f + " utan namn " + vit); } }
        MY.attended = keep; shareFmt = "feed"; document.querySelectorAll("body>img[id^=img-]").forEach(e => e.remove()); return fel; });
      check("bilderna man delar ritas i båda formaten med namnet", !bild.length, bild.join(", "));
      check("logga/kalender: inga sidfel", !errs.length, errs.slice(0, 2).join(" | "));
      await ctx.close();
    }
    // 4. Utloggad besökare
    {
      const { p, ctx, errs } = await page(b, { user: false });
      for (const m of ["hem", "matcher", "resa", "forum", "mine"]) { await p.evaluate(m => setMode(m), m); await p.waitForTimeout(150); }
      check("utloggad: alla vyer", !errs.length, errs.slice(0, 2).join(" | "));
      await ctx.close();
    }
    // 4b. Startskärmen: namnet ritas som vektor direkt i sidan. Den som lade till appen på iPhone före bytet (dec 2026) behåller texten som finns i telefonens sparade startbild.
    // Loggan står still på skärmen när sidan byter höjd under starten (844 till 797 punkter när klockraden får sin plats)
    {
      const r = [], lage = []; for (const gammal of [false, true]) { const ctx = await b.newContext({ ...devices["iPhone 13"], viewport: { width: 390, height: 844 }, screen: { width: 390, height: 844 } }); await ctx.route(/^https?:\/\/(?!localhost)/, r => r.abort()); await ctx.route(/js\/(app|data)\./, r => r.abort());
        await ctx.addInitScript(g => { Object.defineProperty(navigator, "standalone", { get: () => true }); if (g) localStorage.setItem("gl-bg", "rgb(239, 243, 238)"); }, gammal);
        const p = await ctx.newPage(); for (let i = 0; i < 2; i++) { await p.setViewportSize({ width: 390, height: 844 }); await p.goto(URL, { waitUntil: "domcontentloaded" }); r.push(await p.evaluate(() => { const e = document.querySelector("#splash b"), g = e && e.querySelector("svg path"), t = e && e.querySelector("i"); return !e ? "saknas" : g && g.getBoundingClientRect().width > 140 && !t.getBoundingClientRect().width ? "bild" : t && t.getBoundingClientRect().width > 100 && !g.getBoundingClientRect().width ? t.textContent : "fel"; }));
          for (const h of [844, 797]) { await p.setViewportSize({ width: 390, height: h }); lage.push(await p.evaluate(() => 844 - innerHeight + document.querySelector("#splash .lg").getBoundingClientRect().top)); } } await ctx.close(); }
      check("startskärmen: samma namn som i iPhones startbild", r.join() === "bild,bild,Groundly,Groundly", r.join());
      check("startskärmen: loggan står still när sidan byter höjd", lage.every(y => Math.abs(y - 334) < .6), lage.join(" "));
      // loggan ska finnas i sidans första bild (vektor, ingen bild som laddas efteråt), och startbilden som iPhone sparar ska ha samma logga
      { const ctx = await b.newContext({ ...devices["iPhone 13"], viewport: { width: 390, height: 664 }, screen: { width: 390, height: 844 } }); await ctx.route(/^https?:\/\/(?!localhost)/, r => r.abort()); await ctx.addInitScript(() => { Object.defineProperty(navigator, "standalone", { get: () => false }); localStorage.setItem("gl-ob", "done"); localStorage.setItem("gl-inst", "never"); }); const p = await ctx.newPage(); await p.goto(URL, { waitUntil: "domcontentloaded" });
        const forst = await p.evaluate(() => { const s = document.getElementById("splash"), g = s && s.querySelector("svg.lg"), i = s && s.querySelector("img"); return !!g && g.querySelectorAll("path").length === 2 && g.getBoundingClientRect().width === 120 && !i.getBoundingClientRect().width; });
        await p.waitForFunction(() => { const l = document.querySelectorAll('link[rel="apple-touch-startup-image"]'); return l.length === 1 && l[0].href.startsWith("data:"); }, null, { timeout: 30000 }).catch(() => {});
        const f = await p.evaluate(async () => { const l = document.querySelector('link[rel="apple-touch-startup-image"]'), im = new Image(); im.src = l.href; try { await im.decode(); } catch (e) { return "ingen startbild"; } const c = document.createElement("canvas"); c.width = 120; c.height = 120; const x = c.getContext("2d"), k = im.width / 390; x.drawImage(im, 135 * k, 334 * k, 120 * k, 120 * k, 0, 0, 120, 120); const d = x.getImageData(0, 0, 120, 120).data, n = { vit: 0, orange: 0, grön: 0 }; for (let i = 0; i < d.length; i += 4) { const [r, g, b] = [d[i], d[i + 1], d[i + 2]]; if (r > 245 && g > 245 && b > 245) n.vit++; else if (r > 225 && g > 125 && g < 165 && b < 45) n.orange++; else if (r < 12 && g > 46 && g < 66 && b < 41) n.grön++; } return n; });
        check("startskärmen: loggan finns i första bilden och i iPhones startbild", forst && f.vit > 1900 && f.orange > 400 && f.grön > 9500, JSON.stringify([forst, f])); await ctx.close(); }
    }
    // 4c. Första besöket: en fråga i taget (lag, sedan ort) och sedan en ruta var för matcher, resor och arenor, inget annat. Appförslaget kommer när man har
    // svarat på frågorna (eller vid nästa besök). Telefonens språk väljs
    // vid första besöket, men den som redan använt appen på svenska behåller det, och sökmotorer får svenska
    {
      const ny = async (o, fore, fran) => { const ctx = await b.newContext({ ...devices["iPhone 13"], viewport: { width: 390, height: 664 }, timezoneId: "Europe/Stockholm", ...o }); await ctx.route(/^https?:\/\/(?!localhost)/, r => r.abort()); await ctx.addInitScript(() => { window.GROUNDLY_FIREBASE_BASE = "/fb"; }); if (fore) await ctx.addInitScript(fore); const p = await ctx.newPage(); p.on("pageerror", e => errs.push("första besöket: " + e.message)); await p.goto(URL, fran ? { referer: URL + fran } : {}); return p; }, redo = async p => { await p.waitForFunction(() => typeof dbState !== "undefined" && dbState === "ready" && typeof myState !== "undefined" && myState !== "loading", null, { timeout: 30000 }); await p.waitForTimeout(900); }, errs = [];
      const p = await ny({ locale: "sv-SE" }); await redo(p); const ruta = () => p.evaluate(() => ({ fraga: document.querySelectorAll(".valk").length, steg: (document.querySelector(".valk .wsteg") || {}).textContent, inst: document.querySelectorAll(".instcard").length, anpassa: document.querySelectorAll(".homecust").length, konto: document.querySelectorAll('.gsamla [data-glogin="up"]').length, matcher: document.querySelectorAll(".gveckan .mrad").length, resa: document.querySelectorAll(".gvart .gdtiles a").length, antal: [...document.querySelectorAll("#homeBody > *")].filter(e => e.offsetParent).length, under: (() => { const h = document.querySelector("#homeBody .gveckan"); return h ? Math.round(h.getBoundingClientRect().top + scrollY) : 9999; })() }));
      const a0 = await ruta(); await p.click("#obFavIn"); await p.keyboard.type("malm", { delay: 40 }); await p.waitForTimeout(150); const forslag = await p.evaluate(() => [...document.querySelectorAll("#obFavSug .rsugi")].map(x => x.dataset.obpick)); await p.click('#obFavSug [data-obpick="mff"]'); await p.waitForTimeout(250); const vald = await p.evaluate(() => [document.querySelectorAll(".valk .obchip").length, document.getElementById("obFavIn").value]); await p.click("[data-wnext]"); await p.waitForTimeout(200); const a1 = await ruta();
      await p.click("#obHomeIn"); await p.keyboard.type("Malm", { delay: 40 }); await p.waitForTimeout(150); await p.click('#obHomeSug [data-obort="Malmö"]'); await p.waitForTimeout(400); const a2 = await ruta(), kontosteg = await p.evaluate(() => [document.querySelectorAll('.valk [data-glogin="up"]').length, document.querySelectorAll(".gsamla").length]); await p.click("[data-wskip=konto]"); await p.waitForTimeout(300); const klart = await p.evaluate(() => [document.querySelectorAll(".valk").length, localStorage.getItem("fk-favs"), localStorage.getItem("fk-home"), !!document.querySelector("#homeBody .nyteams [data-teamview=mff]"), document.querySelectorAll("#homeBody .gnara .mrad").length, document.querySelectorAll("#homeBody .instcard").length]); await p.context().close();
      check("första besöket: lag, ort och sedan konto, en sak i taget, och svaren sparas", a0.fraga === 1 && a0.steg === "Steg 1 av 3" && !a0.inst && !a0.anpassa && a0.konto === 1 && a0.matcher === 3 && a0.resa === 3 && a0.antal === 4 && a0.under < 560 && forslag[0] === "mff" && vald[0] === 1 && vald[1] === "" && a1.steg === "Steg 2 av 3" && a2.steg === "Steg 3 av 3" && kontosteg.join() === "1,0" && klart[0] === 0 && klart[1] === '["mff"]' && klart[2] === "Malmö" && klart[3] && klart[4] > 0 && klart[5] === 1 && !errs.length, JSON.stringify([a0, forslag.slice(0, 3), vald, a1.steg, a2.steg, kontosteg, klart, errs]));
      const spr = []; for (const [o, fore, fran] of [[{ locale: "de-DE" }], [{ locale: "no-NO" }], [{ locale: "zh-CN" }], [{ locale: "en-GB" }, () => { if (!sessionStorage.t) { sessionStorage.t = 1; localStorage.setItem("gl-bg", "rgb(239, 243, 238)"); } }], [{ locale: "en-US", userAgent: "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)" }], [{ locale: "en-GB" }, null, "klubbar/"], [{ locale: "de-DE" }, null, "en/clubs/"]]) { const q = await ny(o, fore, fran); await q.waitForFunction(() => window.LANG); spr.push(await q.evaluate(() => LANG)); await q.context().close(); }
      check("första besöket: telefonens språk, men svenska för den som redan använt appen, kommer från en svensk sida eller är en sökmotor", spr.join() === "de,nb,en,sv,sv,sv,de", spr.join());
    }
    // 4d. Egen lista: en Excelfil med två blad (olika kolumner), en fråga, lägga in, ångra, och samma lista en gång till. Arenan gäller som den var då.
    {
      const logg = { "users/uidT/data/logg": { attended: [{ id: "g1", date: "2004-05-15", home: "ars", away: "lei", homeName: "Arsenal", awayName: "Leicester City", venue: "Highbury", city: "London", country: "England", score: "2–1" }], since: "2025-01-01", wishMatches: [], wishClubs: [] } };
      const { p, ctx, errs } = await page(b, { fs: logg }), klar = q => q.waitForFunction(() => typeof LI !== "undefined" && LI && !LI.laser, null, { timeout: 60000 }), tal = q => q.evaluate(() => [...document.querySelectorAll("#liOv .li-n b")].map(e => e.textContent).join());
      const bort = await p.evaluate(() => [myArenas().length, isVisited("ars")].join());
      await p.evaluate(() => { mySub = "been"; mySubAuto = false; setMode("mine"); }); await p.click(".li-rad"); await p.waitForSelector("#liIn", { state: "attached" }); await p.setInputFiles("#liIn", require("path").join(__dirname, "lista.xlsx")); await p.waitForTimeout(100); await klar(p);
      const t1 = await tal(p), fraga = await p.evaluate(() => [...document.querySelectorAll("#liOv .li-k .o b")].map(e => e.textContent).join()); await p.click('[data-li="fri"]'); const t2 = await tal(p); await p.click('[data-li="in"]'); await p.waitForFunction(() => LI.steg === 3); await p.waitForSelector("#liMap svg");
      const inlagt = await p.evaluate(() => MY.attended.slice(1).map(a => [a.date, a.home || a.homeName, a.away || a.awayName, a.score, a.venue, a.with || ""].join(" ")).join("|")), t3 = await tal(p);
      await p.click('[data-li="angra"]'); const angrat = await p.evaluate(() => MY.attended.length); await p.click('[data-li="in"]'); await p.waitForFunction(() => LI.steg === 3); await p.click("#liX"); await p.evaluate(() => listaOppna()); await p.setInputFiles("#liIn", require("path").join(__dirname, "lista.xlsx")); await p.waitForTimeout(100); await klar(p); const t4 = await tal(p);
      check("egen lista: Excel med två blad läses, frågar om det okända laget, läggs in, ångras och läggs aldrig in dubbelt", bort === "1,false" && t1 === "3,1,1" && fraga === "Tenhults IF" && t2 === "4,0,1" && inlagt === "2019-05-11 kff hif 1–0 Guldfågeln Arena Pappa|2012-03-10 hff Tenhults IF 3–1 Vapenvallen |2009-10-04 aik dif 2–0 Råsunda |2023-10-29 sheff rothe 2–0 Hillsborough Stadium " && t3 === "5,5,2,10" && angrat === 1 && t4 === "0,0,5" && !errs.length, JSON.stringify([bort, t1, fraga, t2, inlagt, t3, angrat, t4, errs]));
      await p.click("#liX"); const stor = await p.evaluate(() => { mutate(d => { for (let i = 0; i < 90; i++) d.attended.push({ id: "s" + i, date: new Date(Date.UTC(2015, 0, 1 + i)).toISOString().slice(0, 10), home: "jsö", away: "hif", homeName: "Jönköpings Södra IF", awayName: "Helsingborgs IF", score: "1–0" }); }); mySub = "been"; setMode("mine"); const r = document.querySelector(".li-rad"); return [MY.attended.length > 60, !!r, !!r && r.getBoundingClientRect().height > 40, liGrupp() !== null].join(); });
      check("egen lista: rutan syns även med många matcher och efter att en lista lagts in", stor === "true,true,true,true", stor);
      // + Logga, Logga match: listan är ett val i formuläret (inte i menyn, och inte för tv-matcher)
      const via = []; await p.click("#bnLog"); via.push(await p.evaluate(() => [...document.querySelectorAll("#plusSheet .pitem")].map(e => e.dataset.plus).join("+")));
      await p.click('#plusSheet [data-plus="log"]'); await p.click("#addMatchForm .amalt [data-liopen]"); await p.waitForSelector("#liOv", { timeout: 8000 }); await p.click("#liX"); await p.waitForSelector("#liOv", { state: "detached" });
      const val = () => p.evaluate(() => [...document.querySelectorAll("#addMatchForm .amalt .btn")].map(e => e.id || "lista").join("+")); via.push(await val()); await p.click('#addMatchForm [data-logtv="1"]'); via.push(await val()); await p.click('#addMatchForm [data-logtv="0"]');
      await p.click("#addMatchForm #arcOpen"); await p.waitForSelector("#arcBox"); via.push(await p.evaluate(() => { const f = !!document.getElementById("addMatchForm"); ARC.open = false; renderMine(); return f; }));
      check("egen lista: ett val i Logga match, bredvid matcharkivet", via.join() === "log+rep,arcOpen+lista,arcOpen,false", via.join());
      // text utan rubriker, i olika ordning och på olika språk, och arenor under gamla namn
      const text = await p.evaluate(async () => { const ut = []; for (const t of ["Mina matcher 2019\n11/5 Kalmar FF - Helsingborg 1-0", "1-0\tKalmar FF\tHelsingborgs IF\t11.5.2019\n2-0\tSheffield Wednesday\tRotherham\t29.10.2023", "Oct 29, 2023,Sheff Weds,Rotherham Utd\nMay 15, 2004,Arsenal,Leicester", "2019-05-11 Kalmar FF Helsingborg 1–0"]) { liOppna(); await liLas(async () => liTexten(t)); ut.push(LI.rader.map(r => r.t ? r.d + " " + r.t.x.h + " " + r.t.x.a : r.d + " " + r.h + "?" + r.a).join("+")); } return ut.join(" | "); });
      check("egen lista: text utan rubriker, månader på engelska och allt på en rad", text === "2019-05-11 kff hif | 2019-05-11 kff hif+2023-10-29 sheff rothe | 2023-10-29 sheff rothe+2004-05-15 ars lei | 2019-05-11 kff hif", text);
      const ar = await p.evaluate(() => { const fel = []; for (const id in VENUE_HIST) { if (!C[id]) { fel.push("okänt lag " + id); continue; } let f = ""; for (const [d, , o] of VENUE_HIST[id]) { if (!/^\d{4}-\d\d-\d\d$/.test(d) || d <= f) fel.push(id + " " + d); f = d; if (o && !GEO[o]) fel.push("ort saknas " + o); } } for (const id in LI_AR) if (!C[id]) fel.push("okänt lag i LI_AR " + id);
        for (const [a, id, d, v] of [["Reebok Stadium", "bol", "2005-11-05", null], ["Highbury", "ars", "2004-05-15", null], ["Friends Arena", "aik", "2015-05-01", null], ["Olympiastadion", "bmu", "2003-05-01", null], ["Wembley", "lei", "2021-05-15", "Wembley Stadium"], ["Celtic Park", "lei", "2016-07-16", "Celtic Park"], ["Tenhults IP", "hff", "2014-05-17", "Tenhults IP"]]) { const x = liArena(a, { home: id, venue: venueAt(id, d), city: C[id].city, country: C[id].c }, d); if ((x && x.venue) !== v) fel.push(a + " → " + (x && x.venue)); } return fel; });
      check("gamla arenor: klubbar, datum och orter stämmer, och gamla namn blir samma arena", !ar.length, ar.slice(0, 5).join(", ")); await ctx.close();
      // länken groundly.football/?lista för den som inte har något konto: matcherna hittas först, och läggs in av sig själva efter inloggningen
      const u = await page(b, { user: false }), q = u.p; await q.evaluate(() => setMode("mine")); await q.click("#mineBody .li-rad"); await q.waitForSelector("#liTa"); const u0 = await q.evaluate(() => [myState, document.querySelectorAll("#mineBody [data-glogin]").length > 0].join()); await q.goto(URL + "?lista"); await q.waitForSelector("#liTa", { timeout: 30000 }); await q.fill("#liTa", "2019-05-11;Kalmar FF;Helsingborg\n2023-10-29;Sheff Wed;Rotherham"); await q.click("#liLas"); await q.waitForTimeout(100); await klar(q); const u1 = [await tal(q), q.url().includes("lista")].join();
      await q.click('.li-fot .btn'); await q.click("[data-ggoogle]"); await q.waitForFunction(() => typeof LI !== "undefined" && LI && LI.steg === 3, null, { timeout: 40000 }); const u2 = await q.evaluate(() => [MY.attended.length, localStorage.getItem("gl-listam")].join());
      check("egen lista: rutan i Min fotboll och länken fungerar utan konto, och listan läggs in efter inloggningen", u0 === "none,true" && u1 === "2,0,0,false" && u2 === "2," && !u.errs.length, JSON.stringify([u0, u1, u2, u.errs])); await u.ctx.close();
    }
    // 5. Andra språk: samma quiz som på svenska, och inga svenska namn som slinker igenom ur datan
    {
      const sig = () => { const o = []; for (const [cat, lvl] of [["mix", "latt"], ["mix", "medel"], ["geo", "medel"], ["landslag", "svar"], ["cup_a", "medel"]]) for (let s = 1; s <= 12; s++) o.push(genQuiz(cat, lvl, 10, s * 7919).map(q => [q.club || q.key || "d", q.opts.indexOf(q.a)].join(":")).join(" ")); return o.join("|"); };
      const A = await page(b, { user: false }), B = await page(b, { lang: "pl" }); const s1 = await A.p.evaluate(sig); await A.ctx.close(); const p = B.p;
      check("quizet ger samma frågor på alla språk", s1.length > 500 && s1 === await p.evaluate(sig));
      check("quizets svar är översatta", await p.evaluate(() => { for (let s = 1; s <= 30; s++) for (const q of genQuiz("geo", "medel", 10, s * 31)) if (!q.opts.includes(q.a) || q.opts.some(o => ["Tyskland", "Frankrike", "Spanien", "Köpenhamn", "Rom"].includes(o))) return false; return true; }));
      const left = await p.evaluate(() => [...new Set(MATCHES.map(m => m.comp).filter(Boolean))].filter(c => /cupen|kval|bekern|pokalen|kamper|damer|\bdam\b/i.test(c) && lgT(c) === c));
      check("cuper och kval är översatta", !left.length, left.slice(0, 5).join(", "));
      check("städer och länder: söks på eget språk, sparas med appens namn", await p.evaluate(() => (GEO_N[norm("Kopenhaga")] || [])[0] === "Köpenhamn" && svOrt("Kopenhaga") === "Köpenhamn" && svLand("Niemcy") === "Tyskland" && svComp(lgT("FA-cupen")) === "FA-cupen"));
      check("polska: inga sidfel", !B.errs.length, B.errs.slice(0, 2).join(" | "));
      await B.ctx.close();
    }
    // Sajtkartan: alla sidor finns, ingen ber Google att låta bli, och datumen byts bara när texten är ändrad
    {
      const fs = require("fs"), path = require("path"), S = path.join(__dirname, "..", "site"), rader = [...fs.readFileSync(path.join(S, "sitemap.xml"), "utf8").matchAll(/<loc>https:\/\/groundly\.football\/([^<]*)<\/loc>(?:<lastmod>([^<]*)<\/lastmod>)?/g)], imorgon = new Date(Date.now() + 864e5).toISOString().slice(0, 10), fel = [];
      for (const [, u, d] of rader) { const f = path.join(S, decodeURIComponent(u), "index.html"); if (d && (!/^20\d\d-\d\d-\d\d$/.test(d) || d >= imorgon)) fel.push(u + " " + d); if (!fs.existsSync(f)) { fel.push(u + " saknas"); continue; } const h = Buffer.alloc(3000), fd = fs.openSync(f); fs.readSync(fd, h, 0, 3000, 0); fs.closeSync(fd); if (/content="noindex"|http-equiv="refresh"/.test(h.toString("utf8"))) fel.push(u + " ska inte synas"); }
      const { datera, spara } = require("../scripts/sajtkarta.js"), tmp = path.join(require("os").tmpdir(), `sidor-${process.pid}.gz`), sida = (t, stil = "") => `<title>A</title><header>${stil}</header><main class="${stil}"><p>${t}</p></main>`;
      const d1 = datera([["a/", sida("ett")], ["b/", sida("två")]], "ny", "2026-01-01"); spara(tmp, d1.minne); const d2 = datera([["a/", sida("ett", "nytt utseende")], ["b/", sida("tre")], ["c/", sida("ny")]], tmp, "2026-01-05"), d3 = datera([["a/", sida("ett")]], "okand", "2026-01-05"); fs.unlinkSync(tmp);
      check("sajtkartan: alla sidor finns och får synas i Google", rader.length > 15000 && !fel.length, rader.length + " sidor " + fel.slice(0, 3).join(", "));
      check("sajtkartan: datumet byts bara när sidans text är ändrad", JSON.stringify([d1.datum, d2.datum, d2.andrade, d3.datum]) === JSON.stringify([{ "a/": "2026-01-01", "b/": "2026-01-01" }, { "a/": "2026-01-01", "b/": "2026-01-05", "c/": "2026-01-05" }, 2, { "a/": "" }]), JSON.stringify([d1.datum, d2.datum, d3.datum]));
    }
    // 6. Sidan som länkarna i inloggningsmejlen leder till (site/account/), med låtsassvar från Firebase
    {
      const svar = (r, s, j) => r.fulfill({ status: s, contentType: "application/json", headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "*" }, body: JSON.stringify(j) });
      const utgangen = r => svar(r, 400, { error: { code: 400, message: "EXPIRED_OOB_CODE" } }), nyckel = (require("fs").readFileSync(require("path").join(__dirname, "..", "site", "js", "firebase-config.js"), "utf8").match(/apiKey:\s*"([^"]+)"/) || [])[1];
      const konto = async (q, api, opt = {}) => {
        const ctx = await b.newContext({ ...devices["iPhone 13"], locale: "sv-SE", ...opt }), anrop = [], errs = [];
        await ctx.route(/^https?:\/\/(?!localhost)/, r => { const u = r.request().url(); if (!u.startsWith("https://identitytoolkit.googleapis.com/v1/accounts:")) { anrop.push("främmande " + u.slice(0, 60)); return r.abort(); } const d = JSON.parse(r.request().postData() || "{}"); anrop.push([u.split("accounts:")[1].split("?")[0], u.split("key=")[1] === nyckel, d, r.request().headers()["x-firebase-locale"] || ""]); return api(r, d); });
        await ctx.addInitScript(() => { window.GROUNDLY_FIREBASE_BASE = "/fb"; localStorage.setItem("gl-ob", "done"); });
        const p = await ctx.newPage(); p.on("pageerror", e => errs.push(e.message)); p.on("console", m => { if (/Content Security|Refused/i.test(m.text())) errs.push(m.text().slice(0, 120)); });
        await p.goto(URL + "account/" + q); await p.waitForSelector("#box h1"); return { p, ctx, anrop, errs };
      };
      const h1 = p => p.evaluate(() => document.querySelector("#box h1").textContent);
      const k = await konto("?mode=resetPassword&oobCode=KOD1&apiKey=FEL&lang=sv&continueUrl=https%3A%2F%2Fond.example%2F", (r, d) => svar(r, 200, { email: d.newPassword ? "anna@exempel.se" : "<img src=x>anna@exempel.se", requestType: "PASSWORD_RESET" })), p = k.p;
      const f1 = [await h1(p), await p.evaluate(() => [document.querySelector("#box p b").textContent, document.querySelectorAll("#box img").length].join())];
      await p.fill("#pw", "abc"); await p.click("#box .btn"); const kort = await p.textContent("#box .msg"), antal = k.anrop.length;
      await p.fill("#pw", "hemligt1"); await p.click("#box .btn"); await p.waitForFunction(() => /bytt/.test(document.querySelector("#box h1").textContent));
      const efter = await p.evaluate(() => [location.search, document.querySelector("#box .btn").getAttribute("href"), document.body.innerHTML.includes("ond.example")]);
      check("nytt lösenord: kontot visas, för kort lösenord stoppas, det nya sparas och koden försvinner ur adressen", f1[0] === "Välj nytt lösenord" && f1[1] === "<img src=x>anna@exempel.se,0" && kort === "Lösenordet måste ha minst 6 tecken." && antal === 1 && JSON.stringify(k.anrop) === JSON.stringify([["resetPassword", true, { oobCode: "KOD1" }, ""], ["resetPassword", true, { oobCode: "KOD1", newPassword: "hemligt1" }, ""]]) && efter.join() === ",../?loggain,false" && !k.errs.length, JSON.stringify([f1, kort, antal, k.anrop, efter, k.errs]));
      await p.click("#box .btn"); await p.waitForSelector("#gPw", { timeout: 20000 }); await p.waitForTimeout(200); const inl = await p.evaluate(() => [document.getElementById("gMail").value, document.activeElement.id, location.search].join());
      await p.fill("#gPw", "hemligt1"); await p.click("[data-gform] .btn.primary"); await p.waitForFunction(() => typeof myId !== "undefined" && !!myId, null, { timeout: 20000 });
      check("nytt lösenord: Logga in öppnar inloggningen med adressen ifylld, och det går att logga in", inl === "anna@exempel.se,gPw,", inl); await k.ctx.close();
      const g = await konto("?mode=resetPassword&oobCode=KOD2&lang=de", (r, d) => d.requestType ? svar(r, 200, { email: d.email }) : utgangen(r)); const g1 = await h1(g.p); await g.p.fill("#mail", "anna@exempel.se"); await g.p.click("#box .btn"); await g.p.waitForFunction(x => document.querySelector("#box h1").textContent !== x, g1);
      check("nytt lösenord: gammal länk ger en ny, på mejlets språk", g1 === "Der Link gilt nicht mehr" && await h1(g.p) === "Schau in dein Postfach" && JSON.stringify(g.anrop[1]) === JSON.stringify(["sendOobCode", true, { requestType: "PASSWORD_RESET", email: "anna@exempel.se", clientType: "CLIENT_TYPE_WEB", continueUrl: "https://groundly.football/?loggain" }, "de"]) && g.anrop.length === 2 && !g.errs.length, JSON.stringify([g1, g.anrop, g.errs])); await g.ctx.close();
      {
        const { p: q, ctx } = await page(b, { user: false }); await q.evaluate(() => groundlyLogin("in")); await q.fill("#gMail", "anna@exempel.se"); await q.click("[data-greset]"); await q.waitForTimeout(200); await q.evaluate(() => { window.__mejlFel = "auth/unauthorized-continue-uri"; }); await q.click("[data-greset]"); await q.waitForTimeout(200);
        const m = await q.evaluate(() => [JSON.stringify(window.__mejl), document.querySelector("#gMail").closest(".gdlg-card").querySelector(".msg").className]);
        check("glömt lösenordet: mejlet leder tillbaka till Groundly, och skickas även om adressen inte godtas", m[0] === JSON.stringify([["lösenord anna@exempel.se", "https://groundly.football/?loggain"], ["lösenord anna@exempel.se", "https://groundly.football/?loggain"], ["lösenord anna@exempel.se", ""]]) && m[1] === "msg", m.join(" ")); await ctx.close();
        const e = await konto("", utgangen); await e.p.goto(URL + "__/auth/action.html?mode=resetPassword&oobCode=K&lang=sv"); await e.p.waitForSelector("#box h1"); await e.p.waitForTimeout(300);
        const v = await e.p.evaluate(() => [document.querySelector("#box h1").textContent, document.querySelector(".brand img").naturalWidth > 0, document.fonts.check("800 28px BS"), document.querySelector(".brand").href === location.origin + "/"].join()); check("samma sida på Firebases sökväg: rätt logga, typsnitt och länkar", v === "Länken gäller inte längre,true,true,true" && !e.errs.length, v + " " + e.errs.join()); await e.ctx.close();
      }
      const rad = []; for (const [q, api, opt] of [["?mode=verifyEmail&oobCode=K&lang=sv", r => svar(r, 200, { email: "a@b.se" })], ["?mode=verifyEmail&oobCode=K&lang=no", utgangen], ["?mode=recoverEmail&oobCode=K&lang=en", r => svar(r, 200, { email: "a@b.se" })], ["?mode=resetPassword&oobCode=K&lang=xx", r => r.abort(), { locale: "fr-FR" }], ["", utgangen]]) { const x = await konto(q, api, opt); rad.push(await h1(x.p), x.anrop.map(a => a[0]).join("+")); if (x.errs.length) rad.push(x.errs[0]); await x.ctx.close(); }
      check("mejlens länkar: bekräfta adressen, gammal länk, få tillbaka adressen, utan nät och trasig länk", rad.join("|") === "Adressen är bekräftad|update|Lenken gjelder ikke lenger|update|Your old address is back|resetPassword+update|Pas de connexion. Vérifie le réseau.|resetPassword|Länken är inte hel|", rad.join("|"));
    }
  } catch (e) { check("testet kraschade", false, e.message.split("\n")[0]); }
  await b.close(); srv.close();
  const bad = results.filter(r => !r.ok);
  console.log(`\n${results.length - bad.length} av ${results.length} gick igenom.`);
  if (process.env.GITHUB_STEP_SUMMARY) require("fs").appendFileSync(process.env.GITHUB_STEP_SUMMARY, `### Röktest\n${results.map(r => `- ${r.ok ? "✅" : "❌"} ${r.name}${r.info ? " – " + r.info : ""}`).join("\n")}\n`);
  process.exit(bad.length ? 1 : 0);
})();
