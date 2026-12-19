// Groundly: hälsokoll. Körs två gånger om dagen i det privata repot groundly-backup (.github/workflows/health.yml).
// Hittar den ett problem misslyckas körningen, och då skickar GitHub ett mejl till ägaren ("Run failed: Hälsokoll").
// Kontrollerar:
//   1. nattuppdateringen: data/standings.json ska vara uppdaterad i dag (räknas från kl 07 svensk tid)
//   2. liveresultaten: live-tjänsten ska ha dagens färdigspelade matcher när schemat säger att det finns sådana
//   3. API-Football: dagens förbrukning ska vara under 85 % av kvoten
//   4. fel i appen: samma felmeddelande från minst tre besök det senaste dygnet (Firestore errlog, kräver FIREBASE_SA)
//   5. den gemensamma kopian (meta/cache2): larmar en gång när den passerar 1 MB, och igen vid 2, 4, 8 MB … (kräver FIREBASE_SA)
// Skriptet läser bara; det ändrar ingenting.
const fs = require("fs");
const SITE = "https://viljopd-groundly.github.io/groundly/", LIVE = "https://groundly-live.viljo-pd.workers.dev";
const problems = [], notes = [];
const sleep = ms => new Promise(r => setTimeout(r, ms));
const day = t => new Date(t).toLocaleDateString("sv-SE", { timeZone: "Europe/Stockholm" });
const hour = () => +new Date().toLocaleString("sv-SE", { timeZone: "Europe/Stockholm", hour: "2-digit", hour12: false });
async function getJson(u, tries = 3) {
  for (let i = 1; ; i++) {
    try { const r = await fetch(u, { headers: { "Cache-Control": "no-cache" } }); if (!r.ok) throw new Error("HTTP " + r.status); return await r.json(); }
    catch (e) { if (i >= tries) throw e; await sleep(5000 * i); }
  }
}
const check = async (name, fn) => { try { await fn(); } catch (e) { problems.push(`${name}: kontrollen kunde inte göras (${String(e.message || e).slice(0, 160)})`); } };

(async () => {
  // 1. nattuppdateringen
  await check("Nattuppdateringen", async () => {
    const st = await getJson(SITE + "data/standings.json?t=" + Date.now());
    const upd = String(st.updated || "");
    if (hour() >= 7 && day(upd) !== day(Date.now())) problems.push(`Nattuppdateringen har inte gått i dag. Senast uppdaterad ${upd ? day(upd) + " " + new Date(upd).toLocaleTimeString("sv-SE", { timeZone: "Europe/Stockholm", hour: "2-digit", minute: "2-digit" }) : "okänt"}. Titta under Actions → Bygg och publicera i repot groundly.`);
    else notes.push(`Nattuppdateringen: ok (${upd})`);
  });

  // 2. liveresultaten
  let fx = null;
  await check("Liveresultaten", async () => {
    fx = await getJson(SITE + "data/fixtures-next.json?t=" + Date.now());
    const now = Date.now();
    const done = (fx.rows || []).filter(r => { const t = Date.parse(r[2] || ""); return t && t < now - 3 * 36e5 && t > now - 12 * 36e5; }).length;
    let j = null;
    // en nystartad server kan svara utan listan (API-Football spärrar ibland frågan): fråga upp till fyra gånger med en halv minuts mellanrum
    for (let i = 0; i < 4; i++) {
      j = await getJson(LIVE + "/live?t=" + Date.now());
      if (j.fel || (j.d || []).length || done < 8) break;
      if (i < 3) await sleep(30000);
    }
    if (j.fel) problems.push(`Live-tjänsten svarar med fel: ${String(j.orsak || "okänt").slice(0, 200)}`);
    else if (done >= 8 && !(j.d || []).length) problems.push(`Liveresultaten saknas: enligt schemat har ${done} matcher spelats färdigt de senaste timmarna, men live-tjänsten har inga resultat efter fyra försök (senaste hämtningen: ${JSON.stringify(j.di || null)}). Kör Actions → Live-koll i repot groundly för detaljer.`);
    else notes.push(`Liveresultaten: ok (${(j.d || []).length} färdigspelade i tjänsten, ${done} enligt schemat, ${(j.m || []).length} pågår)`);
  });

  // 3. API-Football: kvoten
  await check("API-Football", async () => {
    // statusfrågan kommer direkt efter livefrågan ovan, och API-Football spärrar ofta en fråga som kommer för tätt
    // ("Too many requests ... per minute"): vänta och fråga igen i stället för att larma
    let s = null;
    for (let i = 0; i < 3; i++) { s = await getJson(LIVE + "/status?t=" + Date.now()); if (!(s.fel && /too many requests|ratelimit/i.test([].concat(s.fel).join(" ")))) break; await sleep(30000); }
    if (s.fel && /too many requests|ratelimit/i.test([].concat(s.fel).join(" "))) { notes.push("API-Football: kvoten kunde inte läsas just nu (spärr per minut), inget larm"); return; }
    if (s.fel) { problems.push(`API-Football svarar med fel: ${[].concat(s.fel).join("; ").slice(0, 200)}`); return; }
    if (s.idag && s.max && s.idag / s.max > 0.85) problems.push(`API-Football: ${s.idag} av ${s.max} anrop använda i dag (${Math.round(100 * s.idag / s.max)} %). Tar kvoten slut slutar liveresultaten fungera till midnatt (UTC).`);
    else notes.push(`API-Football: ok (${s.idag} av ${s.max} anrop i dag)`);
  });

  // 4. fel i appen
  let sa = null; try { sa = JSON.parse(process.env.FIREBASE_SA || ""); } catch (e) {}
  if (sa && sa.private_key) await check("Fel i appen", async () => {
    const admin = require("firebase-admin");
    admin.initializeApp({ credential: admin.credential.cert(sa) });
    const since = admin.firestore.Timestamp.fromMillis(Date.now() - 864e5);
    const snap = await admin.firestore().collection("errlog").where("t", ">=", since).limit(2000).get();
    const by = new Map();
    const diag = [];
    snap.forEach(d => { const x = d.data() || {}; const k = String(x.m || "").slice(0, 160); if (!k) return;
      // "Diagnos: …" är mätvärden vi samlar in med flit (t.ex. bottenmenyn på iPhone), inte fel – de visas men larmar inte
      if (k.startsWith("Diagnos:")) { if (diag.length < 8) diag.push(`${k} ${String(x.s || "").slice(0, 300)} · ${((String(x.ua || "").match(/OS (\d+[_\d]*)/) || [])[1] || "").replace(/_/g, ".")} · ${x.v || ""}`); return; } const g = by.get(k) || { n: 0, p: new Set(), v: new Set() }; g.n++; if (x.p) g.p.add(x.p); if (x.v) g.v.add(x.v); by.set(k, g); });
    const bad = [...by].filter(([, g]) => g.n >= 3).sort((a, b) => b[1].n - a[1].n).slice(0, 5);
    bad.forEach(([m, g]) => problems.push(`Fel i appen ${g.n} gånger senaste dygnet: "${m}" (vy: ${[...g.p].join(", ") || "okänd"}; version: ${[...g.v].join(", ") || "okänd"}). Mer i appen under Statistik → Fel i appen.`));
    diag.forEach(t => notes.push("Diagnos: " + t.replace(/^Diagnos:\s*/, "")));
    if (!bad.length) notes.push(`Fel i appen: ok (${snap.size} felrapporter senaste dygnet, inget fel tre gånger eller fler)`);
  });
  else notes.push("Fel i appen: hoppades över (FIREBASE_SA saknas)");

  // 5. den gemensamma kopian: det en ny telefon laddar ner vid första start. Kopiejobbet sätter lvlAt när en ny nivå nås;
  // hälsokollen går var tolfte timme, så larmet kommer en gång per nivå.
  if (sa && sa.private_key) await check("Gemensam kopia", async () => {
    const admin = require("firebase-admin");
    if (!admin.apps.length) admin.initializeApp({ credential: admin.credential.cert(sa) });
    const s = await admin.firestore().doc("meta/cache2").get(); const c = s.exists ? s.data() : null;
    if (!c || !Number.isFinite(c.fb)) { notes.push("Gemensam kopia: storleken finns inte än"); return; }
    const mb = (c.fb / 1e6).toFixed(2).replace(".", ",");
    if (c.lvl >= 1 && c.lvlAt && Date.now() - Date.parse(c.lvlAt) < 12 * 36e5) problems.push(`Den gemensamma kopian har passerat ${2 ** (c.lvl - 1)} MB (nu ${mb} MB). En ny telefon laddar ner hela kopian vid första start, så det är dags att bygga om appen så att den bara hämtar det som visas (betyg, forum, profiler). Varningen kommer en gång nu och igen vid ${2 ** c.lvl} MB.`);
    else notes.push(`Gemensam kopia: ${mb} MB (varning vid ${c.lvl >= 1 ? 2 ** c.lvl : 1} MB)`);
  });

  const out = [`## Hälsokoll ${day(Date.now())} ${new Date().toLocaleTimeString("sv-SE", { timeZone: "Europe/Stockholm", hour: "2-digit", minute: "2-digit" })}`, "",
    ...(problems.length ? ["**Problem:**", ...problems.map(p => "- " + p), ""] : ["Allt ser bra ut.", ""]), ...notes.map(n => "- " + n)].join("\n");
  console.log(out);
  if (process.env.GITHUB_STEP_SUMMARY) try { fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, out + "\n"); } catch (e) {}
  problems.forEach(p => console.log("::error::" + p.replace(/\r?\n/g, " ")));
  process.exit(problems.length ? 1 : 0);
})().catch(e => { console.log("::error::Hälsokollen kraschade: " + String(e.message || e).slice(0, 200)); process.exit(1); });
