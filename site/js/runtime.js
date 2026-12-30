// Groundly – webbversionens runtime.
// Ersätter claude.ai:s window.claude.use("db"|"user"|"assets"|"downloads"|"sample")
// med Firebase (Auth + Firestore + Storage), så att appens kod kan vara oförändrad.
// Läsning av gemensamt innehåll fungerar utan inloggning; skrivning kräver konto.
import CONFIG from "./firebase-config.js";
// texter översätts med appens $t (nycklarna är den svenska texten)
const $t = (s, v) => (typeof window.$t === "function" ? window.$t(s, v) : s);
const LANGC = window.LANG || "sv";
const LOC = { sv: "sv_SE", nb: "nb_NO", da: "da_DK", fi: "fi_FI", is: "is_IS", de: "de_DE", en: "en_GB", es: "es_ES", fr: "fr_FR", it: "it_IT", nl: "nl_NL", pl: "pl_PL", pt: "pt_BR" };

const FB = (window.GROUNDLY_FIREBASE_BASE || "https://www.gstatic.com/firebasejs/10.14.1").replace(/\/$/, "");
const NONE = { use: async () => null };
const done = rt => { try { window.__groundlyReady(rt); } catch (e) {} };

// ---------- hjälpare ----------
const err = (code, msg) => Object.assign(new Error(msg || code), { code });
const mapErr = e => {
  const c = (e && e.code) || "";
  if (/permission-denied|unauthenticated|unauthorized/.test(c)) return err("invalid_argument", $t("Saknar behörighet"));
  if (/resource-exhausted|invalid-argument|quota-exceeded/.test(c)) return err("quota_exceeded", $t("För stort"));
  return err(c || "unknown", e && e.message);
};
const hex32 = () => [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, "0")).join("");
// Artifaktens privata sökväg data/users/{uid}/logg blir users/{uid}/data/logg i Firestore.
const mapPath = p => {
  const m = /^data\/users\/([^/]+)\/(.+)$/.exec(p);
  return m ? `users/${m[1]}/data/${m[2]}` : p;
};
const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

const FSC = window.__fsCount = { r: 0, w: 0 };
function countFs(M) {
  const F = { ...M };
  const srv = x => x && x.metadata && !x.metadata.fromCache;
  F.getDoc = async (...a) => { const x = await M.getDoc(...a); if (srv(x)) FSC.r++; return x; };
  F.getDocs = async (...a) => { const x = await M.getDocs(...a); if (srv(x)) FSC.r += Math.max(1, x.size); return x; };
  for (const k of ["setDoc", "updateDoc", "deleteDoc", "addDoc"]) if (M[k]) F[k] = (...a) => { FSC.w++; return M[k](...a); };
  F.onSnapshot = (...a) => {
    const i = a.findIndex(x => typeof x === "function"); if (i < 0) return M.onSnapshot(...a);
    const cb = a[i]; let first = true, prev = null;
    a[i] = x => {
      try {
        if (srv(x)) {
          if (typeof x.docChanges === "function") { FSC.r += first ? Math.max(1, x.size) : x.docChanges().length; first = false; }
          else if (!x.metadata.hasPendingWrites) { const j = JSON.stringify(x.exists() ? x.data() : null); if (first || j !== prev) FSC.r++; first = false; prev = j; }
        }
      } catch (e) {}
      return cb(x);
    };
    return M.onSnapshot(...a);
  };
  return F;
}
async function boot() {
  if (!CONFIG || !CONFIG.apiKey || /DIN_|YOUR_/.test(CONFIG.apiKey)) { console.warn("[groundly] firebase-config.js saknas – kör utan konton"); done(NONE); return; }
  let app, A, F, S = null;
  try {
    [app, A, F] = await Promise.all([
      import(`${FB}/firebase-app.js`), import(`${FB}/firebase-auth.js`), import(`${FB}/firebase-firestore.js`)]);
    if (CONFIG.storageBucket && CONFIG.photos !== false) { try { S = await import(`${FB}/firebase-storage.js`); } catch (e) { S = null; } }
  } catch (e) { console.warn("[groundly] kunde inte ladda Firebase", e); done(NONE); return; }

  // ungefärlig räkning av databasens läsningar och skrivningar från den här enheten (för Statistik, gratisplanens gränser).
  // Läsningar ur webbläsarens cache räknas inte – de kostar inget. Skickas med den anonyma statistiken (fs_r/fs_w).
  const M_setDoc = F.setDoc; F = countFs(F);
  const fbApp = app.initializeApp(CONFIG); window.__groundlyApp = fbApp; // behövs av påminnelserna längre ner (annat kodblock)
  const auth = A.getAuth(fbApp);
  try { auth.languageCode = LANGC; } catch (e) {}
  // lokal cache i webbläsaren: sparad data visas direkt vid återbesök, ändringar hämtas sedan
  let fs;
  try { fs = F.initializeFirestore(fbApp, { ignoreUndefinedProperties: true, localCache: F.persistentLocalCache && F.persistentMultipleTabManager ? F.persistentLocalCache({ tabManager: F.persistentMultipleTabManager() }) : undefined }); }
  catch (e) { try { fs = F.initializeFirestore(fbApp, { ignoreUndefinedProperties: true }); } catch (e2) { fs = F.getFirestore(fbApp); } }
  const st = S ? S.getStorage(fbApp) : null;
  // anonym användningsstatistik: bara antal per sak och dag, utan användar-id (se USAGE_KEYS i appen)
  window.groundlyUsage = async counts => {
    if (!F.increment || /^(localhost|127\.)/.test(location.hostname) && !window.GROUNDLY_FIREBASE_BASE) return;
    const day = new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Stockholm" });
    const d = {}; for (const [k, n] of Object.entries(counts)) if (Number.isInteger(n) && n > 0 && n < (k.startsWith("fs_") ? 100000 : 1000)) d[k] = F.increment(n);
    // allt i en skrivning (den räknas själv i fs_w vid nästa sändning); nekas den skickas resten utan fs_r/fs_w
    if (!Object.keys(d).length) return;
    try { await F.setDoc(F.doc(fs, "usage", day), d, { merge: true }); }
    catch (e) { const rest = { ...d }; delete rest.fs_r; delete rest.fs_w; if (Object.keys(rest).length && Object.keys(rest).length < Object.keys(d).length) await F.setDoc(F.doc(fs, "usage", day), rest, { merge: true }); else throw e; }
  };

  // anonyma felrapporter: vad som gick fel, var och i vilken version – utan användar-id (se reportErr i appen)
  window.groundlyErr = async rec => {
    if (!F.addDoc || /^(localhost|127\.)/.test(location.hostname) && !window.GROUNDLY_FIREBASE_BASE) return;
    const s = (v, n) => String(v == null ? "" : v).slice(0, n);
    await F.addDoc(F.collection(fs, "errlog"), { m: s(rec.m, 300), s: s(rec.s, 600), v: s(rec.v, 20), p: s(rec.p, 40), ua: s(rec.ua, 200), lang: s(rec.lang, 5), t: F.serverTimestamp() });
  };
  // anonyma räknare: hur många som lagt en match i Vill gå (wishcnt/{match}) och vilka städer folk planerar resor till (tripcity/{år-mån})
  window.groundlyBump = async (coll, id, field, delta) => {
    if (!F.increment || !/^(wishcnt|tripcity)$/.test(coll)) return;
    // resmål: ett dokument per månad och stad (tripcities/{år-mån}_{stad}), eftersom databasreglerna inte kan läsa ut
    // vilket fält som ändrats i ett gemensamt dokument
    if (coll === "tripcity") { const c = String(field).slice(0, 60); await F.setDoc(F.doc(fs, "tripcities", id + "_" + c.replace(/\//g, "-")), { m: id, c, n: F.increment(1), ...(F.serverTimestamp ? { _u: F.serverTimestamp() } : {}) }, { merge: true }); return; }
    await F.setDoc(F.doc(fs, coll, id), { [field]: F.increment(delta), ...(F.serverTimestamp ? { _u: F.serverTimestamp() } : {}) }, { merge: true });
  };
  // räknarna (Vill gå per match, resmål per månad) finns i meta/cache (byggs varannan timme); sedan läses bara de som ändrats
  // räknarna ligger också i ett eget litet dokument (meta/cnt), så att appen slipper läsa hela kopian för dem
  let cntP = null;
  const cntDoc = () => cntP || (cntP = (async () => { try { const s = await F.getDoc(F.doc(fs, "meta", "cnt")); return s.exists() ? s.data() : null; } catch (e) { return null; } })());
  const cntBase = async () => { try { let c = await cntDoc(); if (!c || !c.at) { const idx = await cacheIndex(); c = idx && idx.cnt; } return c && c.at && Date.now() - Date.parse(c.at) < 8 * 36e5 ? c : null; } catch (e) { return null; } };
  const cntDelta = async (coll, at) => (await F.getDocs(F.query(F.collection(fs, coll), F.where("_u", ">", F.Timestamp.fromMillis(Date.parse(at)))))).docs;
  window.groundlyWishTop = async n => {
    try { const c = await cntBase(); if (c && c.w) { const o = { ...c.w }; (await cntDelta("wishcnt", c.at)).forEach(d => { const v = d.data().n; if (v > 0) o[d.id] = v; else delete o[d.id]; }); return o; } } catch (e) {}
    const q = F.query(F.collection(fs, "wishcnt"), F.orderBy("n", "desc"), F.limit(n || 150));
    const o = {}; (await F.getDocs(q)).docs.forEach(d => { const v = d.data().n; if (v > 0) o[d.id] = v; }); return o;
  };
  window.groundlyTripCities = async months => {
    const o = {};
    try { const c = await cntBase(); if (c && c.t && months.every(m => c.t[m])) {
      const cur = {}; for (const m of months) cur[m] = { ...c.t[m] };
      (await cntDelta("tripcities", c.at)).forEach(d => { const x = d.data(); if (x && cur[x.m] && typeof x.c === "string" && Number.isFinite(x.n)) cur[x.m][x.c] = x.n; });
      for (const m of months) for (const src of [cur[m], (c.tl && c.tl[m]) || {}]) for (const [k, v] of Object.entries(src)) if (v > 0) o[k] = (o[k] || 0) + v;
      return o; } } catch (e) {}
    for (const m of months) { try { const s = await F.getDoc(F.doc(fs, "tripcity", m)); if (s.exists()) for (const [k, v] of Object.entries(s.data())) if (Number.isFinite(v) && v > 0) o[k] = (o[k] || 0) + v; } catch (e) {} }
    try { (await F.getDocs(F.query(F.collection(fs, "tripcities"), F.where("m", "in", months.slice(0, 10))))).docs.forEach(d => { const x = d.data(); if (x && typeof x.c === "string" && Number.isFinite(x.n) && x.n > 0) o[x.c] = (o[x.c] || 0) + x.n; }); } catch (e) {}
    return o;
  };
  // för moderatorernas statistik: de senaste felrapporterna
  window.groundlyErrList = async n => {
    const q = F.query(F.collection(fs, "errlog"), F.orderBy("t", "desc"), F.limit(n || 300));
    return (await F.getDocs(q)).docs.map(d => ({ id: d.id, ...d.data(), t: d.data().t && d.data().t.toDate ? d.data().t.toDate().toISOString() : "" }));
  };

  // vänta på första inloggningsbeskedet
  let user = await new Promise(res => { const off = A.onAuthStateChanged(auth, u => { off(); res(u); }); });
  try { await A.getRedirectResult(auth); } catch (e) {}
  let first = true;
  A.onAuthStateChanged(auth, u => {
    if (first) { first = false; return; }
    const was = user ? user.uid : null, now = u ? u.uid : null; user = u;
    if (was !== now) location.reload(); // appen läser identiteten en gång vid start
  });

  // ---------- profil (visningsnamn) ----------
  const profRef = uid => F.doc(fs, "profiles", uid);
  async function ensureProfile(u, wanted) {
    if (!u) return;
    try {
      const s = await F.getDoc(profRef(u.uid));
      const name = (wanted || (s.exists() && s.data().name) || (u.displayName || "").split(" ")[0] || "Supporter").slice(0, 40);
      if (!s.exists() || wanted) await F.setDoc(profRef(u.uid), stamp({ name, at: new Date().toISOString() }), { merge: true });
    } catch (e) { console.warn("[groundly] profil", e); }
  }
  if (user) ensureProfile(user);

  let adminCache = null;
  async function isAdmin() {
    if (!user) return false;
    if (adminCache !== null) return adminCache;
    try { const s = await F.getDoc(F.doc(fs, "config", "admins")); adminCache = !!(s.exists() && (s.data().uids || []).includes(user.uid)); }
    catch (e) { adminCache = false; }
    return adminCache;
  }

  // ---------- db ----------
  const PRELOAD = { forum: 1, comments: 1 };
  const LAZY = { forum: ["forum", "tips", "profil", "hem", "flode"], pubs: ["klubbar", "arenor", "landslag", "matcher", "tips"], tipnotes: ["tips", "mine"], fixes: ["mine"], comments: ["reportage", "flode"] };
  // _u = senast ändrad (servertid). Används för att bara hämta det som ändrats sedan cachen byggdes.
  // Fältet syns aldrig för appen; _gone markerar ett raderat konto tills cachen byggts om.
  const CAN_DELTA = !!(F.query && F.where && F.serverTimestamp && F.Timestamp);
  const clean = d => { if (!d || typeof d !== "object") return d; if (!("_u" in d) && !("_gone" in d)) return d; const x = { ...d }; delete x._u; delete x._gone; return x; };
  const stamp = data => CAN_DELTA && data && typeof data === "object" ? { ...data, _u: F.serverTimestamp() } : data;
  const docSnap = s => { const raw = s.exists() ? s.data() : undefined; const gone = !!(raw && raw._gone); return { id: s.id, exists: s.exists() && !gone, data: () => gone ? undefined : clean(raw), metadata: { fromCache: !!(s.metadata && s.metadata.fromCache), hasPendingWrites: !!(s.metadata && s.metadata.hasPendingWrites) } }; };
  // ---------- cache + ändringar ----------
  // Ett jobb (privata repot) bygger varannan timme en kopia av de gemensamma samlingarna i meta/cache (+ meta/cache-<namn>-<n>).
  // Appen läser kopian (1–3 dokument) och lyssnar sedan bara på dokument som ändrats efter att den byggdes,
  // i stället för att läsa alla dokument i varje samling vid varje start.
  let idxP = null;
  const cacheIndex = () => idxP || (idxP = (async () => {
    if (!CAN_DELTA || window.GROUNDLY_NOCACHE) return null;
    try { const s = await F.getDoc(F.doc(fs, "meta", "cache")); return s.exists() ? s.data() : null; } catch (e) { return null; }
  })());
  async function cacheBase(name) {
    const idx = await cacheIndex(); const e = idx && idx.c && idx.c[name];
    if (!e || !e.at) return null;
    try {
      let j = e.j;
      if (!j && e.parts > 0) { const ps = await Promise.all(Array.from({ length: e.parts }, (_, i) => F.getDoc(F.doc(fs, "meta", `cache-${name}-${i}`)))); if (ps.some(p => !p.exists() || (e.pat && p.data().at !== e.pat))) return null; j = ps.map(p => p.data().j || "").join(""); }
      return { at: e.at, docs: JSON.parse(j || "{}") };
    } catch (e2) { return null; }
  }
  // >>> sparad kopia + ändringslogg
  // Senast kända innehåll sparas i telefonen (IndexedDB): serverns kopia med tiden då den gällde (at), och för sig
  // de ändringar appen sett efter den tiden (<namn>#d). Båda visas direkt vid nästa start; bara serverns kopia byggs vidare på,
  // så att resultatet alltid blir exakt detsamma som om hela kopian lästs. Är kopian högst en vecka gammal hämtar appen sedan bara ändringarna efter den tiden
  // (litet index meta/cache2 + ändringsdokumenten meta/cs-*) i stället för hela kopian. Annars, eller om något saknas,
  // läses hela kopian som förut. Utan IndexedDB används localStorage som förut (då alltid hela kopian).
  const LKEY = n => "gl-cc-" + n;   // äldre format (bara innehållet); tas bort när kopian finns i IndexedDB
  let idbP = null;
  const idb = () => idbP || (idbP = new Promise(res => {
    const t = setTimeout(() => res(null), 3000);
    try { const r = indexedDB.open("groundly-cache", 1);
      r.onupgradeneeded = () => { try { r.result.createObjectStore("c"); } catch (e) {} };
      r.onsuccess = () => { clearTimeout(t); res(r.result); }; r.onerror = () => { clearTimeout(t); res(null); }; r.onblocked = () => { clearTimeout(t); res(null); };
    } catch (e) { clearTimeout(t); res(null); }
  }));
  const applyCh = (docs, ch) => { const m = { ...docs }; for (const [id, x] of Object.entries(ch || {})) { if (x === 0) delete m[id]; else m[id] = x; } return m; };
  async function localGet(name) {
    const d = await idb();
    if (d) { const [v, w] = await Promise.all([name, name + "#d"].map(k => new Promise(res => { try { const q = d.transaction("c").objectStore("c").get(k); q.onsuccess = () => res(q.result || null); q.onerror = () => res(null); } catch (e) { res(null); } })));
      if (v && typeof v.j === "string") { try { const docs = JSON.parse(v.j); let view = docs;
        if (w && w.at === v.at && typeof w.j === "string") view = applyCh(docs, JSON.parse(w.j));
        return { at: v.at || null, docs, view }; } catch (e) {} } }
    try { const raw = localStorage.getItem(LKEY(name)); if (raw) { const docs = JSON.parse(raw); return { at: null, docs, view: docs }; } } catch (e) {}
    return null;
  }
  const asSnap = m => { const docs = Object.entries(m).map(([id, d]) => ({ id, exists: true, data: () => JSON.parse(JSON.stringify(d)) })); return { size: docs.length, empty: !docs.length, docs }; };
  // base = { at, docs } (serverns kopia; skrivs en gång per start), ch = ändringar efter base.at ({ id: dokument | 0 })
  const lsT = {}, baseSaved = {};
  function keepLocal(name, base, ch) {
    clearTimeout(lsT[name]);
    lsT[name] = setTimeout(() => idb().then(d => {
      try {
        if (!d) { const j = JSON.stringify(applyCh(base.docs, ch)); if (j.length < 1.5e6) localStorage.setItem(LKEY(name), j); else localStorage.removeItem(LKEY(name)); return; }
        const t = d.transaction("c", "readwrite"), st = t.objectStore("c");
        if (baseSaved[name] !== base) { baseSaved[name] = base; const j = JSON.stringify(base.docs); if (j.length < 2e7) st.put({ at: base.at || null, j }, name); else st.delete(name); }
        st.put({ at: base.at || null, j: JSON.stringify(ch || {}) }, name + "#d");
        t.oncomplete = () => { try { localStorage.removeItem(LKEY(name)); } catch (e) {} };
      } catch (e) {}
    }), 1500);
  }
  let c2P = null;
  const cache2 = () => c2P || (c2P = (async () => {
    if (!CAN_DELTA || window.GROUNDLY_NOCACHE || window.GROUNDLY_NOSEG) return null;
    try { const s = await F.getDoc(F.doc(fs, "meta", "cache2")); const x = s.exists() ? s.data() : null; return x && x.v === 1 && x.at && x.from0 && Array.isArray(x.segs) ? x : null; } catch (e) { return null; }
  })());
  const segP = {};
  const segLoad = s => segP[s.k] || (segP[s.k] = (async () => {
    const ps = await Promise.all(Array.from({ length: s.parts || 1 }, (_, i) => F.getDoc(F.doc(fs, "meta", `${s.k}-${i}`))));
    if (ps.some(p => !p.exists() || p.data().at !== s.to)) throw new Error("ändringar saknas");
    return JSON.parse(ps.map(p => p.data().j || "").join(""));
  })());
  // den sparade kopian framförd till cache2.at med ändringsloggen, eller null (då läses hela kopian)
  async function fromLocal(name, L) {
    if (!L || !L.at || !L.docs) return null;
    const c2 = await cache2(); if (!c2) return null;
    const x = Date.parse(L.at);
    if (!(x >= Date.parse(c2.from0) && x <= Date.parse(c2.at))) return null;
    const need = c2.segs.filter(s => Date.parse(s.to) > x);
    // välj det billigaste: ändringarna eller hela kopian (en läsning räknas som ~7 kB nedladdning, ungefär lika stor del av gratiskvoten)
    if (Number.isFinite(c2.fb) && Number.isFinite(c2.fp)) { const cost = (n, b) => n + b / 7000; if (cost(need.reduce((a, s) => a + (s.parts || 1), 0), need.reduce((a, s) => a + (s.b || 0), 0)) > cost(c2.fp, c2.fb)) return null; }
    try {
      const all = await Promise.all(need.map(segLoad));
      let docs = L.docs; for (const ch of all) if (ch && ch[name]) docs = applyCh(docs, ch[name]);
      return { at: c2.at, docs };
    } catch (e) { return null; }
  }
  // storleken på hela gemensamma kopian (det en ny telefon laddar ner), för Statistik
  window.groundlyCacheSize = async () => { const c = await cache2(); return c && Number.isFinite(c.fb) ? c.fb : null; };
  // <<< sparad kopia + ändringslogg
  // Egna skrivningar som väntar på servern. Ett dokument med väntande serverTimestamp faller ur frågan (_u > base.at)
  // tills servern svarat, och då skulle den gamla kopian visas en stund (en gillning hoppar tillbaka). Därför läggs den
  // senaste egna versionen ovanpå tills servern bekräftat den.
  const PEND = {}, PSUB = {};
  const pendFire = n => (PSUB[n] || []).forEach(f => { try { f(); } catch (e) {} });
  function pendStart(path, x) {
    const s = String(path).split("/"); if (s.length !== 2 || !CAN_DELTA) return () => {};
    const [n, id] = s, P = PEND[n] || (PEND[n] = {}), e = P[id] || (P[id] = { n: 0, x: null, t: 0 });
    e.n++; e.x = x; clearTimeout(e.t); pendFire(n);
    return ok => { e.n--; if (e.n > 0 || P[id] !== e) return;
      if (!ok) { delete P[id]; pendFire(n); return; }
      e.t = setTimeout(() => { if (P[id] === e && !e.n) { delete P[id]; pendFire(n); } }, 8000); };
  }
  function cached(name, ref, next, onErr, full) {
    let off = null, dead = false, fresh = false;
    const Lp = localGet(name).catch(() => null);
    Lp.then(L => { if (L && !dead && !fresh) next(asSnap(L.view)); });
    const next2 = s => { fresh = true; try { const m = {}; s.docs.forEach(d => { m[d.id] = d.data(); }); keepLocal(name, { at: null, docs: m }, null); } catch (e) {} next(s); };
    (async () => {
      let base = null;
      try { base = await fromLocal(name, await Lp); } catch (e) { base = null; }
      if (!base) base = await cacheBase(name);
      if (dead) return;
      if (!base) { off = full(next2); return; }
      let last = {}, live = true;
      const emit = delta => { last = delta; const ch = {}; for (const [id, d] of Object.entries(delta)) ch[id] = d && d._gone ? 0 : clean(d);
        const P = PEND[name], vis = { ...ch };
        if (P) for (const [id, e] of Object.entries(P)) { if (!e.n && id in delta) { clearTimeout(e.t); delete P[id]; continue; } vis[id] = e.x === 0 ? 0 : clean(e.x); }
        const m = applyCh(base.docs, vis); fresh = true; keepLocal(name, base, ch); next(asSnap(m)); };
      const re = () => { if (!dead && live) emit(last); };
      (PSUB[name] || (PSUB[name] = [])).push(re);
      const unsub = () => { live = false; const L = PSUB[name]; if (L) { const i = L.indexOf(re); if (i >= 0) L.splice(i, 1); } };
      emit({});
      const q = F.query(ref, F.where("_u", ">", F.Timestamp.fromMillis(Date.parse(base.at))));
      off = F.onSnapshot(q, s => { const delta = {}; s.docs.forEach(d => { delta[d.id] = d.data(); }); emit(delta); },
        () => { unsub(); if (!dead) { try { off && off(); } catch (e) {} off = full(next2); } });
      const off0 = off; off = () => { unsub(); off0(); };
    })();
    return () => { dead = true; if (off) off(); };
  }

  const db = {
    doc(path) {
      const ref = F.doc(fs, mapPath(path));
      return {
        id: ref.id,
        async set(data) { const done = pendStart(path, data); try { await F.setDoc(ref, stamp(data)); done(true); } catch (e) { done(false); throw mapErr(e); } },
        async update(data) { try { await F.updateDoc(ref, stamp(data)); } catch (e) { throw mapErr(e); } },
        // gemensamma dokument tas inte bort direkt utan töms och märks, så att cachade kopior också försvinner
        async delete() { const soft = CAN_DELTA && !/^(users|mod|meta|config)\//.test(ref.path), done = soft ? pendStart(path, 0) : () => {};
          try { if (soft) await F.setDoc(ref, { _gone: true, _u: F.serverTimestamp() }); else await F.deleteDoc(ref); done(true); } catch (e) { done(false); throw mapErr(e); } },
        async get() { try { return docSnap(await F.getDoc(ref)); } catch (e) { throw mapErr(e); } },
        onSnapshot(next, onErr) { return F.onSnapshot(ref, { includeMetadataChanges: true }, s => next(docSnap(s)), e => onErr && onErr(mapErr(e))); }
      };
    },
    collection(name) {
      const ref = F.collection(fs, mapPath(name));
      const wrap = s => { const docs = s.docs.filter(d => { const x = d.data(); return !(x && x._gone); }).map(d => ({ id: d.id, exists: true, data: () => clean(d.data()) })); return { size: docs.length, empty: !docs.length, docs }; };
      return {
        async get() { try { return wrap(await F.getDocs(ref)); } catch (e) { throw mapErr(e); } },
        onSnapshot(next, onErr) {
          const full = (nx = next) => F.onSnapshot(ref, s => nx(wrap(s)), e => onErr && onErr(mapErr(e)));
          const sub = () => cached(name, ref, next, onErr, full);
          // samlingar som bara behövs i vissa vyer hämtas först när man öppnar vyn (sparar läsningar). Forumet behövs på Hem (rutan Community), så det hämtas direkt.
          const need = LAZY[name];
          if (!need || need.includes(window.__gmode)) return sub();
          let off = null, dead = false;
          const go = () => { if (!off && !dead) { off = sub(); window.removeEventListener("gmode", h); } };
          const h = ev => { if (need.includes(ev.detail)) go(); };
          window.addEventListener("gmode", h);
          // forum och kommentarer hämtas ändå i bakgrunden en stund efter start (aktivitetsmärket behöver dem);
          // pubtips, tipsanteckningar och rättelser först när vyn öppnas – den senast kända kopian visas direkt
          if (PRELOAD[name]) setTimeout(() => (window.requestIdleCallback || (f => f()))(go), 6000);
          return () => { dead = true; window.removeEventListener("gmode", h); if (off) off(); };
        }
      };
    }
  };

  // ---------- user ----------
  const NAMES = {}, PROFS = {}; let profBaseP = null;
  const userNs = {
    async id() { return user ? user.uid : null; },
    async canEdit() { return isAdmin(); },
    async setName(n) { const v = String(n || "").trim().slice(0, 40); if (!user || !v) throw err("invalid_argument"); await F.setDoc(profRef(user.uid), stamp({ name: v, at: new Date().toISOString() }), { merge: true }); NAMES[user.uid] = v; return v; },
    // favoritlag och land (flagga) visas vid ens namn; namnet måste redan finnas (reglerna kräver det)
    async setProfile(p) { if (!user) throw err("invalid_argument"); const ok = v => typeof v === "string" && /^[\w-]{1,24}$/.test(v) ? v : null;
      const name = NAMES[user.uid] || (await (async () => { try { const s = await F.getDoc(profRef(user.uid)); return s.exists() ? s.data().name : ""; } catch (e) { return ""; } })()) || (user.displayName || "").split(" ")[0] || "Supporter";
      const ini = p && typeof p.ini === "string" && /^[\p{L}\p{N}]{1,3}$/u.test(p.ini) ? p.ini : null;
      await F.setDoc(profRef(user.uid), stamp({ name: String(name).slice(0, 40), fav: ok(p && p.fav), cc: ok(p && p.cc), ini }), { merge: true }); PROFS[user.uid] = { fav: ok(p && p.fav), cc: ok(p && p.cc), ini }; },
    async profiles(ids) {
      const out = {};
      // namn och favoritlag läses i första hand ur läscachen (meta/cache, byggs varannan timme) – en läsning per profil bara för helt nya konton
      const pb = await (profBaseP || (profBaseP = cacheBase("profiles").catch(() => null)));
      await Promise.all([...new Set(ids)].slice(0, 200).map(async id => {
        if (!(id in NAMES) && pb && pb.docs && pb.docs[id]) { const d = pb.docs[id]; NAMES[id] = String(d.name || ""); PROFS[id] = { fav: typeof d.fav === "string" ? d.fav : null, cc: typeof d.cc === "string" ? d.cc : null, ini: typeof d.ini === "string" ? d.ini.slice(0, 3) : null }; }
        if (!(id in NAMES)) { try { const s = await F.getDoc(profRef(id)); const d = s.exists() ? s.data() : {}; NAMES[id] = String(d.name || ""); PROFS[id] = { fav: typeof d.fav === "string" ? d.fav : null, cc: typeof d.cc === "string" ? d.cc : null, ini: typeof d.ini === "string" ? d.ini.slice(0, 3) : null }; } catch (e) { NAMES[id] = ""; PROFS[id] = {}; } }
        out[id] = { name: NAMES[id], ...(PROFS[id] || {}) };
      }));
      return out;
    }
  };

  // ---------- assets (bilder i Firebase Storage) ----------
  const bucket = CONFIG.storageBucket;
  window.GROUNDLY_BLOB = id => `https://firebasestorage.googleapis.com/v0/b/${bucket}/o/photos%2F${id}?alt=media`;
  const assets = st ? {
    async upload(blob, opt) {
      if (!user) throw err("invalid_argument");
      const type = (opt && opt.type) || blob.type || "";
      if (!/^image\/(jpeg|png|webp)$/.test(type)) throw err("unsupported_type");
      if (blob.size > 8 * 1024 * 1024) throw err("too_large");
      const id = hex32();
      try { await S.uploadBytes(S.ref(st, `photos/${id}`), blob, { contentType: type, customMetadata: { owner: user.uid } }); }
      catch (e) { const c = e && e.code || ""; throw /quota|retry-limit/.test(c) ? err("quota_or_state") : /unauthorized/.test(c) ? err("too_large") : mapErr(e); }
      return { id, url: window.GROUNDLY_BLOB(id) };
    },
    async delete(id) { if (!/^[0-9a-f]{32}$/.test(id)) return; try { await S.deleteObject(S.ref(st, `photos/${id}`)); } catch (e) {} },
    url: id => window.GROUNDLY_BLOB(id)
  } : null;

  // ---------- downloads ----------
  const downloads = {
    async save({ filename, data }) {
      const blob = data instanceof Blob ? data : new Blob([data], { type: /\.json$/.test(filename) ? "application/json" : /\.csv$/.test(filename) ? "text/csv;charset=utf-8" : "text/plain;charset=utf-8" });
      const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = filename || "groundly"; document.body.appendChild(a); a.click();
      setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
    }
  };

  // ---------- AI (valfritt, via egen server) ----------
  let sample = null;
  if (CONFIG.aiEndpoint) {
    const call = async (messages, opts = {}) => {
      if (!user) throw err("not_granted");
      const token = await user.getIdToken();
      const r = await fetch(CONFIG.aiEndpoint, { method: "POST", headers: { "content-type": "application/json", authorization: "Bearer " + token },
        body: JSON.stringify({ messages: typeof messages === "string" ? [{ role: "user", content: messages }] : messages, tier: opts.modelTier || "quick", tools: opts.tools || null }), signal: opts.signal });
      if (r.status === 429) throw err("rate_limited");
      if (!r.ok) throw err("sampling_disabled");
      return r.json();
    };
    sample = async (m, o) => { const d = await call(m, o); if (o && o.onText) o.onText({ text: d.text }); return d; };
    sample.json = async (m, o) => { const d = await call(m, { ...o, json: true }); try { return d.json !== undefined ? d.json : JSON.parse(d.text); } catch (e) { throw err("invalid_json"); } };
    sample.limits = async () => ({ tools: true });
  }

  // ---------- konto-UI ----------
  installAccountUi({ A, F, fs, auth, getUser: () => user, ensureProfile, isAdmin, profileName: async () => user ? (await userNs.profiles([user.uid]))[user.uid].name : "" });

  const caps = { db, user: userNs, assets, downloads, sample };
  done({ use: async n => (n in caps ? caps[n] : null) });
}

// ================= inloggning =================
const SHIELD = `<svg viewBox="0 0 24 24" width="10" height="10" aria-hidden="true"><path d="M12 2 4 5v6c0 5 3.4 9.5 8 11 4.6-1.5 8-6 8-11V5z" fill="currentColor"/></svg>`;
function installAccountUi({ A, F, fs, auth, getUser, ensureProfile, profileName, isAdmin }) {
  const css = `
  .topbar{grid-template-columns:auto 1fr auto auto}
  .gacc{position:relative;justify-self:end}
  .gacc-btn{all:unset;cursor:pointer;display:inline-flex;align-items:center;gap:6px;height:36px;padding:0 12px;border-radius:18px;font:600 13px var(--f-body,system-ui);background:var(--soft,#eee);color:var(--fg,#111)}
  .gacc-btn{white-space:nowrap}
  .gacc-btn svg{flex:none}
  @media (max-width:480px){.topbar .tbtitle{display:none}.gacc-btn .gl{display:none}.gacc-btn[data-glogin]{width:36px;padding:0;justify-content:center}}
  .gacc-btn .mod{position:absolute;right:-2px;bottom:-2px;width:16px;height:16px;border-radius:50%;background:#c58b00;color:#fff;display:grid;place-items:center;border:2px solid var(--surface,#fff)}
  .gacc-btn{position:relative}
  .gdlg-card .role{display:inline-flex;align-items:center;gap:6px;font-weight:600;font-size:13px;padding:4px 10px;border-radius:999px;background:#fff3cc;color:#6b4b00;margin:0 0 12px}
  .gacc-btn .dot{width:22px;height:22px;border-radius:50%;display:grid;place-items:center;background:var(--accent,#1d6b3b);color:var(--chalk,#fff);font-size:12px}
  .gdlg{position:fixed;inset:0;z-index:9999;display:grid;place-items:center;background:rgba(0,0,0,.45);padding:16px}
  .gdlg[hidden]{display:none}
  .gdlg-card{width:min(420px,100%);max-height:calc(100vh - 32px);overflow:auto;background:var(--surface,#fff);color:var(--fg,#111);border-radius:16px;padding:20px;box-shadow:0 10px 40px rgba(0,0,0,.25);font:15px/1.45 var(--f-body,system-ui)}
  .gdlg-card h2{margin:0 0 6px;font:800 28px/1.1 var(--f-display,system-ui);text-transform:uppercase}
  .gdlg-card p{margin:0 0 14px;color:var(--muted,#555)}
  .gdlg-card label{display:block;font-weight:600;font-size:13px;margin:10px 0 4px}
  .gdlg-card input{width:100%;box-sizing:border-box;font:inherit;padding:10px 12px;border-radius:10px;border:1px solid var(--line,#ccc);background:var(--bg,#fff);color:inherit}
  .gdlg-card .row{display:flex;gap:8px;flex-wrap:wrap;margin-top:14px}
  .gdlg-card .row .btn{flex:1}
  .gdlg-card .terms{font-size:12.5px;line-height:1.4;margin:10px 0 0}.gdlg-card .terms .link,.gdlg-card label.chk .link{font-size:inherit;padding:0;display:inline}
  .gdlg-card label.chk{display:flex;gap:8px;align-items:flex-start;font-weight:400;font-size:13px;line-height:1.4;margin:12px 0 2px}.gdlg-card label.chk input{width:auto;margin-top:2px;flex:none}
  .gdlg-card .or{display:flex;align-items:center;gap:10px;margin:16px 0 4px;color:var(--muted,#666);font-size:13px}
  .gdlg-card .or:before,.gdlg-card .or:after{content:"";flex:1;height:1px;background:var(--line,#ddd)}
  .gdlg-card .msg{min-height:1.2em;margin-top:10px;font-size:14px}
  .gdlg-card .msg.err{color:#b3261e}
  .gdlg-card .link{all:unset;cursor:pointer;color:var(--accent,#1d6b3b);font-weight:600;font-size:14px}
  .gdlg-card .x{float:right}
  .gdlg-card .gdel{margin-top:18px;padding-top:12px;border-top:1px solid var(--line,#ddd)}.gdlg-card .gdel .link{color:#b3261e}
  .gdlg-card .btn.danger{background:#b3261e;border-color:#b3261e;color:#fff}.gdlg-card .btn.danger:disabled{opacity:.45}`;
  document.head.insertAdjacentHTML("beforeend", `<style>${css}</style>`);
  const dlg = document.createElement("div"); dlg.className = "gdlg"; dlg.hidden = true; dlg.setAttribute("role", "dialog"); dlg.setAttribute("aria-modal", "true");
  document.body.appendChild(dlg);
  const close = () => { dlg.hidden = true; dlg.innerHTML = ""; };
  dlg.addEventListener("click", e => { if (e.target === dlg) close(); });
  document.addEventListener("keydown", e => { if (e.key === "Escape" && !dlg.hidden) close(); });

  const MSG = {
    "auth/invalid-credential": $t("Fel e-post eller lösenord."), "auth/wrong-password": $t("Fel e-post eller lösenord."), "auth/user-not-found": $t("Fel e-post eller lösenord."),
    "auth/email-already-in-use": $t("Det finns redan ett konto med den e-postadressen. Logga in i stället."), "auth/weak-password": $t("Lösenordet måste ha minst 6 tecken."),
    "auth/invalid-email": $t("E-postadressen ser inte rätt ut."), "auth/too-many-requests": $t("För många försök. Vänta en stund och försök igen."),
    "auth/popup-closed-by-user": $t("Inloggningen avbröts."), "auth/network-request-failed": $t("Ingen anslutning. Kontrollera nätet.")
  };
  const say = (t, bad) => { const m = dlg.querySelector(".msg"); if (m) { m.textContent = t; m.className = "msg" + (bad ? " err" : ""); } };

  // mejlen (nytt lösenord, bekräfta adressen): när man är klar på Firebases sida leder knappen Fortsätt tillbaka till Groundly.
  // Skulle Firebase inte godta adressen skickas mejlet ändå, utan knappen.
  const medRetur = async (skicka, q) => { try { return await skicka({ url: "https://groundly.football/" + q }); } catch (e) { if (/continue-uri/.test(e.code || "")) return skicka(); throw e; } };

  function openLogin(view = "in") {
    const up = view === "up";
    dlg.innerHTML = `<div class="gdlg-card"><button class="btn small x" data-gx>${$t("Stäng")}</button>
      <h2>${up ? $t("Skapa konto") : $t("Logga in")}</h2><p>${up ? $t("Samla dina arenor på en karta, spara resor och följ dina lag i både mobilen och datorn. Det är gratis.") : $t("Samla dina matcher och arenor, planera resor och följ dina lag.")}</p>
      <button class="btn primary" data-ggoogle style="width:100%">${$t("Fortsätt med Google")}</button>
      ${CONFIG.apple ? `<button class="btn" data-gapple style="width:100%;margin-top:8px;background:#000;border-color:#000;color:#fff"><svg width="15" height="18" viewBox="0 0 15 18" aria-hidden="true" style="vertical-align:-3px;margin-right:6px"><path fill="currentColor" d="M12.4 9.6c0-2.3 1.9-3.4 2-3.5-1.1-1.6-2.8-1.8-3.4-1.8-1.4-.1-2.8.9-3.5.9-.7 0-1.8-.8-3-.8C3 4.4 1.6 5.3.8 6.7c-1.7 2.9-.4 7.1 1.2 9.4.8 1.1 1.7 2.4 2.9 2.3 1.2 0 1.6-.7 3-.7s1.8.7 3 .7c1.3 0 2.1-1.1 2.8-2.3.9-1.3 1.3-2.6 1.3-2.6s-2.5-1-2.6-3.9zM10.2 2.8c.6-.8 1.1-1.8 1-2.8-.9 0-2 .6-2.7 1.4-.6.7-1.1 1.7-1 2.7 1 .1 2-.5 2.7-1.3z"/></svg>${$t("Fortsätt med Apple")}</button>` : ""}
      <p class="terms">${$t("Genom att fortsätta godkänner du {0}. Kränkande innehåll tolereras inte.", [`<button class="link" type="button" data-privacy="1" data-terms="1">${$t("villkoren och reglerna för innehåll")}</button>`])}</p>
      <div class="or">${$t("eller med e-post")}</div>
      <form data-gform>
        ${up ? `<label for="gName">${$t("Visningsnamn")}</label><input id="gName" maxlength="40" autocomplete="nickname" required>` : ""}
        <label for="gMail">${$t("E-post")}</label><input id="gMail" type="email" autocomplete="email" required>
        <label for="gPw">${$t("Lösenord")}</label><input id="gPw" type="password" minlength="6" autocomplete="${up ? "new-password" : "current-password"}" required>
        ${up ? `<label class="chk"><input type="checkbox" id="gTerms" required> <span>${$t("Jag godkänner {0} och förstår att kränkande innehåll inte tolereras.", [`<button class="link" type="button" data-privacy="1" data-terms="1">${$t("villkoren och reglerna för innehåll")}</button>`])}</span></label>` : ""}
        <div class="row"><button class="btn primary" type="submit">${up ? $t("Skapa konto") : $t("Logga in")}</button></div>
      </form>
      <div class="msg" aria-live="polite"></div>
      <div class="row" style="justify-content:space-between">
        <button class="link" data-gswap>${up ? $t("Har du konto? Logga in") : $t("Ny här? Skapa konto gratis")}</button>
        ${up ? "" : `<button class="link" data-greset>${$t("Glömt lösenordet?")}</button>`}
      </div></div>`;
    dlg.hidden = false;
    dlg.querySelector("[data-gx]").onclick = close;
    dlg.querySelector("[data-gswap]").onclick = () => openLogin(up ? "in" : "up");
    const r = dlg.querySelector("[data-greset]");
    if (r) r.onclick = async () => {
      const mail = dlg.querySelector("#gMail").value.trim(); if (!mail) { say($t("Skriv din e-postadress först."), true); return; }
      try { await medRetur(s => A.sendPasswordResetEmail(auth, mail, s), "?loggain"); say($t("Om adressen finns får du ett mejl med en länk för att välja nytt lösenord.")); } catch (e) { say(MSG[e.code] || $t("Det gick inte att skicka mejlet."), true); }
    };
    dlg.querySelector("[data-ggoogle]").onclick = async () => {
      const p = new A.GoogleAuthProvider();
      try { await A.signInWithPopup(auth, p); }
      catch (e) {
        if (/popup-blocked|operation-not-supported/.test(e.code || "")) { try { await A.signInWithRedirect(auth, p); return; } catch (e2) { e = e2; } }
        say(MSG[e.code] || $t("Inloggningen misslyckades."), true);
      }
    };
    // Logga in med Apple (krävs av App Store när Google finns). Slås på med apple: true i firebase-config.js
    const ap = dlg.querySelector("[data-gapple]");
    if (ap) ap.onclick = async () => {
      const p = new A.OAuthProvider("apple.com"); p.addScope("email"); p.addScope("name");
      try { auth.languageCode = LANGC; p.setCustomParameters({ locale: LOC[LANGC] || "sv_SE" }); } catch (e) {}
      try { const r = await A.signInWithPopup(auth, p); if (r && r.user) await ensureProfile(r.user, r.user.displayName || ""); }
      catch (e) {
        if (/popup-blocked|operation-not-supported/.test(e.code || "")) { try { await A.signInWithRedirect(auth, p); return; } catch (e2) { e = e2; } }
        say(MSG[e.code] || $t("Inloggningen misslyckades."), true);
      }
    };
    dlg.querySelector("[data-gform]").onsubmit = async ev => {
      ev.preventDefault();
      const mail = dlg.querySelector("#gMail").value.trim(), pw = dlg.querySelector("#gPw").value;
      say(up ? $t("Skapar konto…") : $t("Loggar in…"));
      try {
        if (up) {
          const name = dlg.querySelector("#gName").value.trim().slice(0, 40);
          const c = await A.createUserWithEmailAndPassword(auth, mail, pw);
          try { await A.updateProfile(c.user, { displayName: name }); } catch (e) {}
          await ensureProfile(c.user, name);
          try { await medRetur(s => A.sendEmailVerification(c.user, s), ""); } catch (e) {}
        } else await A.signInWithEmailAndPassword(auth, mail, pw);
      } catch (e) { say(MSG[e.code] || $t("Det gick inte. Försök igen."), true); }
    };
    // har man just bytt lösenord (site/account/) är adressen redan ifylld
    const mailIn = dlg.querySelector("#gMail"); try { const m = sessionStorage.getItem("gl-mail"); if (m && !up) mailIn.value = m; } catch (e) {}
    setTimeout(() => { const f = dlg.querySelector(up ? "#gName" : mailIn.value ? "#gPw" : "#gMail"); if (f) f.focus(); }, 30);
  }

  async function openAccount() {
    const u = getUser(); const name = await profileName(); const mod = await isAdmin();
    dlg.innerHTML = `<div class="gdlg-card"><button class="btn small x" data-gx>${$t("Stäng")}</button>
      <h2>${$t("Ditt konto")}</h2><p>${$t("Inloggad som {0}.", [esc(u.email || $t("Google- eller Apple-konto"))])}</p>
      ${mod ? `<div class="role">${SHIELD} ${$t("Moderator: du kan dölja inlägg och matchberättelser, sköta rättelser och läsa feedback")}</div>` : ""}
       ${mod ? `<div class="row"><button class="btn" data-gmod>${SHIELD} ${$t("Rättelser och feedback")}</button></div>` : ""}
      <div class="msg" aria-live="polite"></div>
      <div class="row"><button class="btn" data-gout>${$t("Logga ut")}</button></div>
      <div class="gdel"><button class="link" data-gdel>${$t("Radera mitt konto")}</button></div></div>`;
    dlg.hidden = false;
    dlg.querySelector("[data-gx]").onclick = close;
    const gm = dlg.querySelector("[data-gmod]"); if (gm) gm.onclick = () => { close(); if (window.groundlyOpenMod) window.groundlyOpenMod(); };
    dlg.querySelector("[data-gout]").onclick = () => A.signOut(auth);
    dlg.querySelector("[data-gdel]").onclick = () => confirmDelete(u);
    // namnet ändras under Inställningar (Ändra namn och initialer), inte här
    if (dlg.querySelector("[data-gname]")) dlg.querySelector("[data-gname]").onsubmit = async ev => {
      ev.preventDefault(); const v = dlg.querySelector("#gNm").value.trim(); if (!v) return;
      await ensureProfile(u, v); say($t("Namnet är sparat. Det syns efter omladdning.")); setTimeout(() => location.reload(), 900);
    };
  }

  // radera kontot: allt användaren sparat eller skrivit, sedan själva kontot
  const OWN = ["forum", "ratings", "pubs", "quiz", "reports", "likes", "stats", "hype", "votes", "tipnotes", "fixes", "public", "cheers", "comments", "legends", "legvotes", "trsug", "trvote", "feedback", "profiles"];
  function confirmDelete(u) {
    const DELW = $t("RADERA");
    dlg.innerHTML = `<div class="gdlg-card"><h2>${$t("Radera mitt konto?")}</h2>
      <p>${$t("Det här tar bort ditt konto och allt du har sparat eller skrivit: dina loggade matcher, favoriter, foruminlägg, matchberättelser, kommentarer, legender, betyg och topplisteplatser.")} <b>${$t("Det går inte att ångra.")}</b></p>
      <p>${$t("Vill du behålla dina matcher, spara först en säkerhetskopia under Min fotboll → Matcher, längst ner.")}</p>
      <label for="gDelOk">${$t("Skriv {0} för att bekräfta", [`<b>${esc(DELW)}</b>`])}</label><input id="gDelOk" autocomplete="off">
      <div class="msg" aria-live="polite"></div>
      <div class="row"><button class="btn" data-gx>${$t("Avbryt")}</button><button class="btn danger" data-gdelgo disabled>${$t("Radera kontot")}</button></div></div>`;
    const inp = dlg.querySelector("#gDelOk"), go = dlg.querySelector("[data-gdelgo]");
    dlg.querySelector("[data-gx]").onclick = () => openAccount();
    inp.oninput = () => { go.disabled = inp.value.trim().toUpperCase() !== DELW.toUpperCase(); };
    go.onclick = async () => {
      go.disabled = true; say($t("Raderar…"));
      try {
        // Firebase kräver en färsk inloggning för att ta bort ett konto – be om den först, innan något raderas
        const cu = auth.currentUser; if (!cu) throw new Error("utloggad");
        const fresh = Date.now() - Date.parse(cu.metadata.lastSignInTime || 0) < 4 * 60 * 1000;
        if (!fresh) {
          const google = (cu.providerData || []).some(p => p.providerId === "google.com");
          const apple = (cu.providerData || []).some(p => p.providerId === "apple.com");
          if (google) await A.reauthenticateWithPopup(cu, new A.GoogleAuthProvider());
          else if (apple) await A.reauthenticateWithPopup(cu, new A.OAuthProvider("apple.com"));
          else { const pw = window.prompt($t("Skriv ditt lösenord för att bekräfta")); if (!pw) { say($t("Avbrutet."), true); go.disabled = false; return; }
            await A.reauthenticateWithCredential(cu, A.EmailAuthProvider.credential(cu.email, pw)); }
        }
        const uid = cu.uid;
        // först ett "borttaget"-märke (syns i cachens ändringar), sedan raderas dokumentet helt
        for (const c of OWN) { try { if (F.serverTimestamp && c !== "profiles" && c !== "feedback") await F.setDoc(F.doc(fs, c, uid), { _gone: true, _u: F.serverTimestamp() }); else await F.deleteDoc(F.doc(fs, c, uid)); } catch (e) { try { await F.deleteDoc(F.doc(fs, c, uid)); } catch (e2) {} } }
        try { await F.deleteDoc(F.doc(fs, "users", uid, "data", "logg")); } catch (e) {}
        try { await F.deleteDoc(F.doc(fs, "users", uid, "data", "push")); } catch (e) {}
        await A.deleteUser(cu);
        try { localStorage.removeItem("fk-pending-logg"); } catch (e) {}
        say($t("Ditt konto är raderat."));
        setTimeout(() => location.reload(), 1200);
      } catch (e) { say(e && e.code === "auth/popup-closed-by-user" ? $t("Avbrutet.") : $t("Det gick inte att radera kontot. Logga ut och in igen och försök på nytt."), true); go.disabled = false; }
    };
    setTimeout(() => inp.focus(), 30);
  }

  // kontoknapp i toppfältet
  const btn = document.createElement("div"); btn.className = "gacc";
  const u = getUser();
  btn.innerHTML = u ? `<button class="gacc-btn" data-gacct aria-label="${esc($t("Ditt konto"))}"><span class="dot">${esc(((u.displayName || u.email || "?")[0] || "?").toUpperCase())}</span></button>`
    : `<button class="gacc-btn" data-glogin aria-label="${esc($t("Logga in"))}" title="${esc($t("Logga in"))}"><svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><circle cx="12" cy="8" r="4" fill="none" stroke="currentColor" stroke-width="2"/><path d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg><span class="gl">${esc($t("Logga in"))}</span></button>`;
  if (u) isAdmin().then(m => { if (m) { const b = btn.querySelector(".gacc-btn"); if (b) { b.insertAdjacentHTML("beforeend", `<span class="mod" title="Moderator">${SHIELD}</span>`); b.setAttribute("aria-label", $t("Ditt konto (moderator)")); } } });
  const place = () => { const tb = document.querySelector(".topbar"); const th = document.getElementById("themeBtn"); if (tb && th) tb.insertBefore(btn, th); else if (tb) tb.appendChild(btn); else document.body.prepend(btn); };
  place();

  // all inloggning i appen (även knappar som appen själv ritar) går via data-glogin
  document.addEventListener("click", e => {
    const t = e.target.closest && e.target.closest("[data-glogin],[data-gacct]"); if (!t) return;
    e.preventDefault(); e.stopPropagation();
    // kontoknappen öppnar sidan Mitt konto i appen; själva kontoinställningarna (logga ut, radera) finns längst ner där
    if (t.hasAttribute("data-gacct")) { if (window.groundlyGoAccount && !t.hasAttribute("data-gacctdlg")) window.groundlyGoAccount(); else openAccount(); } else openLogin(t.dataset.glogin === "up" ? "up" : "in");
  }, true);
  window.groundlyLogin = openLogin;
  // ?loggain: knappen "Logga in" på sidan för nytt lösenord. Adressen rensas direkt, och den som redan är inloggad märker inget.
  try { const u = new URL(location.href); if (u.searchParams.has("loggain")) { u.searchParams.delete("loggain"); history.replaceState(null, "", u.toString()); if (!getUser()) openLogin("in"); } } catch (e) {}

  // ---------- påminnelser i telefonen (webbpush via Firebase Cloud Messaging) ----------
  // Slås på med vapidKey i firebase-config.js. Token och val sparas privat i users/{uid}/data/push;
  // utskicket görs av tools/push.js (GitHub Actions) med tjänstekontot.
  const ios = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const standalone = window.matchMedia && matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
  const canPush = !!(CONFIG.vapidKey && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window);
  const pushRef = () => F.doc(fs, "users", getUser().uid, "data", "push");
  let M = null;
  const msg = async () => { if (!M) { const m = await import(`${FB}/firebase-messaging.js`); M = { m, inst: m.getMessaging(window.__groundlyApp) }; } return M; };
  window.groundlyPush = {
    // "on" = påslaget här, "off", "ios-home" = iPhone utan hemskärmsapp, "blocked" = nekat i webbläsaren, "none" = stöds inte
    state: async () => {
      if (!CONFIG.vapidKey) return "none";
      if (ios && !standalone) return "ios-home";
      if (!canPush) return "none";
      if (Notification.permission === "denied") return "blocked";
      if (!getUser()) return "off";
      try { const d = await F.getDoc(pushRef()); const x = d.exists() ? d.data() : null; const tok = localStorage.getItem("fk-push-token");
        return x && x.on && tok && (x.tokens || []).some(t => t.t === tok) ? "on" : "off"; } catch (e) { return "off"; }
    },
    prefs: async () => { if (!getUser()) return null; try { const d = await F.getDoc(pushRef()); return d.exists() ? d.data().prefs || null : null; } catch (e) { return null; } },
    enable: async prefs => {
      if (!getUser() || !canPush) return "none";
      const perm = await Notification.requestPermission(); if (perm !== "granted") return perm === "denied" ? "blocked" : "off";
      const reg = await navigator.serviceWorker.ready; const { m, inst } = await msg();
      const token = await m.getToken(inst, { vapidKey: CONFIG.vapidKey, serviceWorkerRegistration: reg });
      if (!token) return "off";
      localStorage.setItem("fk-push-token", token);
      const d = await F.getDoc(pushRef()); const x = d.exists() ? d.data() : {};
      const tokens = (x.tokens || []).filter(t => t.t !== token).slice(-4).concat([{ t: token, at: new Date().toISOString(), ua: navigator.userAgent.slice(0, 120) }]);
      let tz = "Europe/Stockholm"; try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone || tz; } catch (e) {}
      const home = (window.groundlyHome && window.groundlyHome()) || x.home || null;
      await F.setDoc(pushRef(), { on: true, tokens, prefs: { wish: true, log: true, wk: true, ...(x.prefs || {}), ...(prefs || {}) }, tz, lang: LANGC, sent: x.sent || {}, ...(home ? { home } : {}) });
      return "on";
    },
    setHome: async home => { if (!getUser()) return; try { const d = await F.getDoc(pushRef()); if (!d.exists()) return; const x = d.data(); if (JSON.stringify(x.home || null) === JSON.stringify(home || null)) return; await F.setDoc(pushRef(), { ...x, home: home || null }); } catch (e) {} },
    setPrefs: async prefs => { if (!getUser()) return; const d = await F.getDoc(pushRef()); const x = d.exists() ? d.data() : {}; await F.setDoc(pushRef(), { ...x, prefs: { ...(x.prefs || {}), ...prefs } }); },
    disable: async () => {
      if (!getUser()) return "off"; const tok = localStorage.getItem("fk-push-token");
      try { const { m, inst } = await msg(); await m.deleteToken(inst); } catch (e) {}
      const d = await F.getDoc(pushRef()); const x = d.exists() ? d.data() : {};
      const tokens = (x.tokens || []).filter(t => t.t !== tok);
      await F.setDoc(pushRef(), { ...x, tokens, on: tokens.length > 0 });
      localStorage.removeItem("fk-push-token"); return "off";
    }
  };
  try { window.dispatchEvent(new Event("groundly-push")); } catch (e) {}
}

boot().catch(e => { console.error("[groundly]", e); done(NONE); });
