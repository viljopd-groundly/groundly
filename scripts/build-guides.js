// Bygger reseguiderna (src/guides.js). Får hjälpfunktionerna från build-pages.js så att matcher, länkar och märken blir likadana.
const fs = require("fs"), path = require("path");
module.exports = ({ ROOT, SITE, BASE, C, clubSlug, arenaOf, upcoming, esc, crestImg, fmtKoL, tr, page, write }) => {
  const G0 = require(path.join(ROOT, "src", "guides.js")), EN = require(path.join(ROOT, "src", "guides_en.js"));
  // texterna runt guiderna; en guide utan engelsk text byggs bara på svenska
  const TXT = {
    sv: { base: "guide", club: "klubb", loc: "sv-SE", crumbs: "Brödsmulor", guides: "Guider", eye: "Fotbollsguide", wk1: "Hemmamatcher att resa till", wk2: "Helger med flera matcher", up1: "Uppdateras varje dag efter spelschemat.", up2: "Räknas om varje dag efter spelschemat.",
      pick: "Välj en helg och öppna den i reseplaneraren. Prel. betyder att dag och tid inte är fastställda.", prel: "prel.", prelT: "prel. tid", plan: "Planera helgen", show: "visa matchen", more: n => `Mer om ${n}`, how: "Så tar du dig dit", again: "Hinner du en match till?", small: c => `Mindre arenor i ${c} med omnejd.`,
      next: (d, o) => `Nästa hemmamatch: ${d} mot ${o}`, home: "Kommande hemmamatcher", note: "Matcherna uppdateras av sig själva, men tider kan flyttas. Kontrollera alltid hos klubben innan du bokar.", upd: d => `Texten uppdaterad ${d}. Groundly är fristående och samarbetar inte med klubbarna. Ser du något fel?`, write: "Skriv till oss", subj: c => "Guiden till " + c,
      allT: "Fotbollsguider: resor till Europas arenor | Groundly", allD: "Guider till fotbollsresor: resväg, biljetter, mindre arenor och helger med flera matcher.", allH: "Fotbollsguider", allS: "Resväg, biljetter och helger med flera matcher." },
    en: { base: "en/guide", club: "en/club", loc: "en-GB", crumbs: "Breadcrumbs", guides: "Guides", eye: "Football guide", wk1: "Home matches to travel to", wk2: "Weekends with several matches", up1: "Updated daily from the fixture list.", up2: "Recalculated daily from the fixture list.",
      pick: "Pick a weekend and open it in the trip planner. TBC means the day and time are not final yet.", prel: "TBC", prelT: "time TBC", plan: "Plan this weekend", show: "show the match", more: n => `More about ${n}`, how: "How to get there", again: "Time for another match?", small: c => `Smaller grounds in and around ${c}.`,
      next: (d, o) => `Next home match: ${d} v ${o}`, home: "Upcoming home matches", note: "The fixtures update by themselves, but times can change. Always check with the club before you book.", upd: d => `Text updated ${d}. Groundly is independent and does not work with the clubs. Spotted a mistake?`, write: "Write to us", subj: c => "Guide to " + c,
      allT: "Football guides: trips to Europe's stadiums | Groundly", allD: "Guides to football trips: how to get there, tickets, smaller grounds and weekends with several matches.", allH: "Football guides", allS: "How to get there, tickets and weekends with several matches." },
  };
  const enOf = g => { const e = EN[g.slug]; return e ? { ...g, name: null, smallIntro: null, extra: null, after: null, quote: null, ...e, arenas: g.arenas.map((a, i) => ({ ...a, ...e.arenas[i] })) } : null; };
  for (const lang of ["sv", "en"]) {
  const L = TXT[lang], G = lang === "en" ? G0.map(enOf).filter(Boolean) : G0;
  const fmtKo = r => fmtKoL(r, lang), lq = lang === "en" ? "&lang=en" : "";
  const DAY = 864e5, iso = t => new Date(t).toISOString().slice(0, 10);
  const loc = r => new Date(r[2]).toLocaleDateString("sv-SE", { timeZone: "Europe/Stockholm" }); // yyyy-mm-dd
  const svDay = (d, o) => new Date(d + "T12:00:00Z").toLocaleDateString(L.loc, { timeZone: "UTC", ...o });
  const span = (a, b) => a === b ? svDay(a, { day: "numeric", month: "long" }) : a.slice(0, 7) === b.slice(0, 7) ? `${+a.slice(8)}–${svDay(b, { day: "numeric", month: "long" })}` : `${svDay(a, { day: "numeric", month: "long" })} – ${svDay(b, { day: "numeric", month: "long" })}`;
  const clubA = (id, up) => C[id] ? `<a href="${up}${L.club}/${clubSlug[id]}/">${esc(C[id].n)}</a>` : esc(id);
  // helger (fre–sön) med flest och tyngst matcher de närmaste tio veckorna, utan krockar (minst 3,5 timmar mellan avspark)
  const weekends = g => {
    const w = { ...g.near, ...g.main }; g.small.forEach(id => w[id] = 1);
    const by = {};
    for (const r of upcoming) { if (!w[r[0]] || !r[2] || !C[r[0]] || !C[r[1]]) continue; const t = Date.parse(r[2]); if (t < Date.now() || t > Date.now() + (g.days || 70) * DAY) continue;
      const d = loc(r), wd = new Date(d + "T12:00:00Z").getUTCDay(); if (wd >= 1 && wd <= 4) continue;
      const fri = iso(Date.parse(d + "T12:00:00Z") - ((wd + 2) % 7) * DAY); (by[fri] = by[fri] || []).push(r); }
    const all = Object.entries(by).map(([fri, rs]) => { const pick = [];
      for (const r of rs.sort((a, b) => w[b[0]] - w[a[0]] || (a[2] < b[2] ? -1 : 1))) if (pick.length < 3 && pick.every(p => Math.abs(Date.parse(p[2]) - Date.parse(r[2])) >= 3.5 * 36e5)) pick.push(r);
      pick.sort((a, b) => a[2] < b[2] ? -1 : 1);
      const ds = pick.flatMap(r => [loc(r), r[7]]).sort(); // planeraren får med även källans datum, så att matchen syns där
      return { from: loc(pick[0]), to: loc(pick[pick.length - 1]), p0: ds[0], p1: ds[ds.length - 1], pick, s: pick.reduce((s, r) => s + w[r[0]], 0) };
    }).filter(x => x.pick.length > (g.single ? 0 : 1)).sort((a, b) => b.s - a.s || (a.from < b.from ? -1 : 1));
    // de tre bästa, men varje huvudlag (vikt 3) ska finnas med i minst en av dem om det har en helg
    const top = all.slice(0, 3), has = (x, id) => x.pick.some(r => r[0] === id), big = Object.keys(g.main).filter(id => g.main[id] === 3);
    for (const id of big) if (!top.some(x => has(x, id))) { const alt = all.filter(x => has(x, id)).sort((a, b) => a.from < b.from ? -1 : 1)[0]; if (!alt) continue;
      for (let k = top.length - 1; k >= 0; k--) if (!big.some(o => has(top[k], o) && top.filter(x => has(x, o)).length === 1)) { top[k] = alt; break; } }
    return top.sort((a, b) => a.from < b.from ? -1 : 1);
  };
  const live = G.filter(g => !g.draft);
  for (const g of G) {
    const dir = L.base + "/" + g.slug, up = "../".repeat(dir.split("/").length), svg = fs.readFileSync(path.join(ROOT, "src", "guidebild", g.slug + ".svg"), "utf8");
    // samma format som delade resor i appen (stad|från|till|avstånd|matcher); matchens id är of-<datum>-<hemma>-<borta>
    const plan = w => `${up}?resa=${encodeURIComponent([g.city, w.p0, w.p1, g.km || 50, w.pick.map(r => `of-${r[7]}-${r[0]}-${r[1]}`).join(",")].join("|"))}&guide=${g.slug}${lq}`;
    const wk = weekends(g), mains = Object.keys(g.main);
    const more = upcoming.filter(r => mains.includes(r[0]) && C[r[1]]).slice(0, 8);
    // hela matchen går att trycka på och öppnar matchkortet i appen; stänger man det kommer man tillbaka hit
    const mLink = r => `<a class="mgo" rel="nofollow" href="${up}?m=${encodeURIComponent([r[0], r[1], r[7]].join("~"))}&guide=${g.slug}${lq}" aria-label="${esc(`${C[r[0]].n} – ${C[r[1]].n}, ${L.show}`)}"></a><svg class="chv" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>`;
    const tick = r => { const d = loc(r), c = C[r[0]], a = arenaOf(c); return `<li class="tk"><div class="td"><span>${esc(svDay(d, { weekday: "short" }).replace(".", ""))}</span><b>${+d.slice(8)}</b><span>${new Date(r[2]).toLocaleTimeString("sv-SE", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Stockholm" })}</span>${r[8] ? `<i>${L.prel}</i>` : ""}</div><div class="tm"><div>${crestImg(r[0], up, 22)}<b>${esc(C[r[0]].n)}</b></div><div>${crestImg(r[1], up, 22)}<b>${esc(C[r[1]].n)}</b></div><p>${esc([a && a.s, tr(lang, r[5])].filter(Boolean).join(" · "))}</p></div>${mLink(r)}</li>`; };
    const route = a => `<ol class="rt">${a.route.map(([n, t, k]) => `<li class="${k}"><b>${esc(n)}</b>${t ? `<span>${esc(t)}</span>` : ""}</li>`).join("")}</ol>`;
    const body = `<nav class="crumbs" aria-label="${L.crumbs}">${live.length ? `<a href="../">${L.guides}</a>` : L.guides} › ${esc(g.city)}</nav>
<section class="gh"><div class="gt"><p>${L.eye}</p><h1>${esc(g.city)}</h1><p class="gl">${esc(g.lead)}</p></div>${svg}</section>
${wk.length ? `<h2 id="helger">${wk.some(x => x.pick.length < 2) ? L.wk1 : L.wk2}</h2><p class="gi">${wk.some(x => x.pick.length < 2) ? L.up1 : L.up2} ${L.pick}</p><div class="wk">${wk.map(w => `<section><h3>${esc(span(w.from, w.to))}</h3><ul>${w.pick.map(tick).join("")}</ul><a class="btn" rel="nofollow" href="${plan(w)}">${L.plan}</a></section>`).join("")}</div>` : ""}
${(g.extra || []).map(e => `<h2>${esc(e.h)}</h2>${e.p.map(t => `<p class="gp">${esc(t)}</p>`).join("")}`).join("")}
${g.arenas.map(a => `<section class="ar"><div><h2>${esc(a.name)}</h2>${a.text.map(t => `<p>${esc(t)}</p>`).join("")}<p class="al"><a href="${esc(a.tickets[1])}" rel="noopener" target="_blank">${esc(a.tickets[0])}</a><a href="${up}${L.club}/${clubSlug[a.club]}/">${esc(L.more(C[a.club].n))}</a></p></div><div class="rb"><h3>${L.how}</h3>${route(a)}<p><b>${esc(a.fare[0])}</b> ${esc(a.fare[1])}</p></div></section>`).join("\n")}
${g.quote ? `<figure class="qt"><h2>${esc(g.quote.h)}</h2><blockquote>${esc(g.quote.t)}</blockquote><figcaption><b>${esc(g.quote.by)}</b><br>${esc(g.quote.m)}</figcaption></figure>` : ""}
${(g.after ? [g.after] : []).map(e => `<h2>${esc(e.h)}</h2>${e.p.map(t => `<p class="gp">${esc(t)}</p>`).join("")}`).join("")}
${g.smallShow.length ? `<h2>${L.again}</h2><p class="gi">${esc(g.smallIntro || L.small(g.city))}</p>` : ""}
<ul class="sm">${g.smallShow.filter(id => C[id]).map(id => { const n = upcoming.find(r => r[0] === id && C[r[1]]); return `<li>${crestImg(id, up, 30)}<div><b>${clubA(id, up)}</b><span>${C[id].s ? esc(C[id].s) + ". " : ""}${esc(g.smallNote[id] || "")}</span>${n ? `<span>${esc(L.next(fmtKo(n), C[n[1]].n))}</span>` : ""}</div></li>`; }).join("")}</ul>
${more.length ? `<h2>${L.home}</h2><ul class="ml">${more.map(r => `<li class="go"><span class="when">${esc(fmtKo(r))}</span><span class="who"><span class="lag">${crestImg(r[0], up, 22)}${esc(C[r[0]].n)}</span><i class="mot">–</i><span class="lag">${crestImg(r[1], up, 22)}${esc(C[r[1]].n)}</span></span><span class="meta">${esc(tr(lang, r[5]) || "")}${r[8] ? " · " + L.prelT : ""}</span>${mLink(r)}</li>`).join("")}</ul>` : ""}
<p class="gi">${L.note}</p>
<p class="gi">${esc(L.upd(svDay(g.updated, { day: "numeric", month: "long", year: "numeric" })))} <a href="mailto:contact@groundly.football?subject=${encodeURIComponent(L.subj(g.city))}">${L.write}</a>.</p>`;
    const ld = { "@context": "https://schema.org", "@type": "Article", headline: g.title, description: g.desc, dateModified: g.updated, inLanguage: lang, mainEntityOfPage: BASE + dir + "/", author: { "@type": "Organization", name: "Groundly", url: BASE }, about: { "@type": "City", name: g.city } };
    const img = [`og-guide-${g.slug}${lang === "en" ? "-en" : ""}.png`, `og-guide-${g.slug}.png`].find(f => fs.existsSync(path.join(SITE, f))) || null;
    const alt = EN[g.slug] ? TXT[lang === "sv" ? "en" : "sv"].base + "/" + g.slug : null;
    fs.mkdirSync(path.join(SITE, dir), { recursive: true });
    fs.writeFileSync(path.join(SITE, dir, "bild.svg"), svg.replace("<svg ", '<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="830" '));
    write(dir, page(lang, dir, alt, g.title + " | Groundly", g.desc, body, { ld, cls: "guide", img, noindex: g.draft }), 0.8, g.draft);
  }
  // översikten: visar bara publicerade guider
  if (live.length) write(L.base, page(lang, L.base, TXT[lang === "sv" ? "en" : "sv"].base, L.allT, L.allD, `<h1>${L.allH}</h1><p class="sub">${L.allS}</p><ul class="gc">${live.map(g => `<li><a href="${g.slug}/"><img src="${g.slug}/bild.svg" width="1080" height="830" alt=""><b>${esc(g.city)}</b><span>${esc(g.lead)}</span></a></li>`).join("")}</ul>`, { cls: "guide" }), 0.8);
  }
  // stil (egen fil, så att klubbsidornas stil inte växer)
  fs.writeFileSync(path.join(SITE, "p", "guide.css"), `.guide main{max-width:1000px}.guide h1{margin:14px 0 6px}.guide .sub{margin:0}.guide h2{font:800 34px/1.1 BS,sans-serif;text-transform:none;margin:52px 0 8px}.guide h3{font:700 19px/1.3 PS,sans-serif;margin:0 0 12px}.guide main p{line-height:1.6}
.gh{background:#01381f;color:#e8edf5;border-radius:20px;overflow:hidden;display:grid;align-items:end}.gt{padding:26px 22px 8px}.gt p{margin:0}.gt>p:first-child{color:#f39015;font-weight:700}.gh h1{font-size:clamp(76px,23vw,150px);line-height:.95;margin:4px 0 12px}.gt .gl{font-size:18px;max-width:34em}.sil{display:block;width:100%;height:auto;overflow:visible}.guide footer{max-width:1000px}
.gp{max-width:42em;margin:0 0 14px}.gi{color:var(--sub);margin:0 0 16px}.guide h2+.ml{margin-top:14px}.ml+.gi{margin-top:18px}
.wk{display:grid;gap:26px}.wk h3{font:700 24px/1.2 BS,sans-serif}.wk ul{list-style:none;margin:0 0 14px;padding:0;display:grid;gap:10px}
.tk,.ml li.go{position:relative;padding-right:34px}.mgo{position:absolute;inset:0;border-radius:inherit}.chv{position:absolute;right:10px;top:50%;margin-top:-9px;color:#35523f;pointer-events:none}.ml .chv{color:var(--muted)}.mgo:active{background:rgba(31,122,69,.12)}.mgo:focus-visible{outline:3px solid #f59016;outline-offset:-3px}@media(hover:hover){.mgo:hover{background:rgba(31,122,69,.07)}}.tm b{font-weight:700}.tk{display:flex;background:var(--tk);border:1px solid var(--tkline);color:#0f2418;border-radius:14px;overflow:hidden}.td{flex:0 0 78px;display:grid;align-content:center;justify-items:center;padding:12px 4px;border-right:2px dashed #9dbba7;font-size:14px;font-weight:700;line-height:1.3}.td i{font-size:12px;font-style:normal;font-weight:500;color:#35523f}.td b{font:800 38px/1 BS,sans-serif}.tm{padding:12px 14px;display:grid;gap:5px;align-content:center;min-width:0}.tm div{display:flex;gap:8px;align-items:center;line-height:1.25}.tm a{color:#0f2418;font-weight:700}.guide .tm p{margin:2px 0 0;font-size:14px;line-height:1.35;color:#35523f}.tm .ini{color:#e8edf5}
.ar{display:grid;gap:8px 44px}.ar h2{margin-bottom:4px}.al{display:flex;flex-wrap:wrap;gap:8px 22px;font-weight:600}.rb{background:var(--surface);border:1px solid var(--line);border-radius:16px;padding:20px;align-self:end}.rb>p{margin:14px 0 0;padding-top:14px;border-top:1px solid var(--hair)}
.rt{list-style:none;margin:0;padding:0}.rt li{position:relative;padding:0 0 20px 34px;line-height:1.4}.rt b,.rt span{display:block}.rt span{color:var(--sub);font-size:15px}.rt li:before{content:"";position:absolute;left:0;top:2px;width:18px;height:18px;border:4px solid var(--accent);border-radius:50%;background:var(--surface);z-index:1}.rt li:after{content:"";position:absolute;left:10px;top:12px;bottom:-4px;width:6px;background:var(--accent)}.rt .walk:after{left:11px;width:0;background:none;border-left:4px dotted #8f9bb3}.rt .end{padding-bottom:0}.rt .end:before{background:#f39015;border-color:#f39015}.rt .end:after{display:none}
.qt{margin:56px 0 0;background:#f39015;color:#1d1202;border-radius:20px;padding:26px 24px}.guide .qt h2{margin:0 0 8px}.qt blockquote{margin:0;font-size:21px;line-height:1.5;max-width:36em}.qt figcaption{margin-top:14px;font-size:15px}.qt figcaption b{font-size:17px}
.sm{list-style:none;margin:0;padding:0}.sm li{display:flex;gap:14px;padding:14px 0;border-top:1px solid var(--hair)}.sm li:last-child{border-bottom:1px solid var(--hair)}.sm span:not(.crest){display:block;color:var(--sub);font-size:15px}.sm .crest{margin-top:3px}
.gc{list-style:none;margin:20px 0 0;padding:0;display:grid;gap:18px;grid-template-columns:repeat(auto-fill,minmax(270px,1fr))}.gc a{display:block;background:#01381f;border-radius:16px;overflow:hidden;color:#e8edf5;padding-bottom:16px}.gc b,.gc a>span{display:block;padding:0 16px}.gc img{display:block;width:100%;height:auto;margin-bottom:14px}.gc b{font:800 34px/1.2 BS,sans-serif;text-transform:uppercase}.gc a>span{color:#b9d3c4;font-size:15px}
@media(min-width:760px){.gh{grid-template-columns:1fr 1.15fr}.gt{padding:30px 0 84px 36px;align-self:center;position:relative;z-index:1}.gh h1{font-size:118px}.wk{grid-template-columns:repeat(3,1fr);gap:22px}.wk section{display:flex;flex-direction:column}.wk ul{flex:1;align-content:start}.wk .btn{align-self:start}.ar{grid-template-columns:1fr 1fr;margin-top:12px}.rb{margin-top:52px}.qt{padding:36px 40px}}
`);
  return G0.filter(g => !g.draft);
};
