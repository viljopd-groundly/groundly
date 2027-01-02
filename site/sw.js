// Groundly service worker: gör appen snabb vid återbesök och användbar utan täckning.
//  - sidan (index.html): sparad kopia direkt, så att appen startar på en gång. Appen frågar vid start (och när den
//    står öppen) via index.html?__check=1 om det finns en ny version; då sparas den och appen laddas om / visar "Ny version finns".
//  - appens filer och data (js, data/*.json, archive/*.json, ikoner): sparad kopia direkt, uppdateras i bakgrunden
//  - Firebase-biblioteken och typsnitt (versionerade): sparad kopia, hämtas bara en gång
//  - fotona på arenor och städer: sparad kopia, hämtas bara en gång (de 80 senaste, ungefär 5 MB)
//  - allt annat (inloggning, databasen, API:er): går direkt till nätet, sparas aldrig
const V = "groundly-v6", FOTO = "groundly-foto";
const SHELL = ["./", "index.html", "js/runtime.js", "js/firebase-config.js", "manifest.webmanifest", "icon-192.png", "apple-touch-icon.png", "logos/dynamisk.png", "logos/g-farten-mork.png", "logos/splash-g-farten-mork.webp", "logos/splash-g-farten-vit.webp", "logos/splash-g-farten-gul.webp", "logos/g-farten-vit.png", "logos/g-farten-gul.png", "fonts/BigShoulders.woff", "fonts/PublicSans.woff"];
self.addEventListener("install", e => { e.waitUntil(caches.open(V).then(c => c.addAll(SHELL)).then(() => caches.match("index.html")).then(r => r && r.text()).then(t => t && warm(t)).catch(() => {})); self.skipWaiting(); });
self.addEventListener("activate", e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V && k !== FOTO).map(k => caches.delete(k)))).then(() => self.clients.claim())); });

const put = (req, res) => { if (res && res.ok && (res.type === "basic" || res.type === "cors")) { const c = res.clone(); caches.open(V).then(x => x.put(req, c)); } return res; };
const fromCache = req => caches.match(req);
// appens kod och data ligger i versionerade filer (js/app.<hash>.js, js/data.<hash>.js) som aldrig ändras.
// När en ny index.html sparas hämtas filerna den pekar på direkt (så att appen startar även utan täckning),
// och gamla versioner tas bort ur den sparade kopian.
const HASHED = /js\/(app|data)\.[0-9a-f]{10}\.js$/;
async function warm(html) {
  try {
    const want = [...new Set((html.match(/js\/(?:app|data)\.[0-9a-f]{10}\.js/g) || []))];
    if (!want.length) return;
    const c = await caches.open(V);
    for (const f of want) if (!(await c.match(f))) { const r = await fetch(f); if (r.ok) await c.put(f, r); }
    for (const k of await c.keys()) { const u = new URL(k.url); if (HASHED.test(u.pathname) && !want.some(f => u.pathname.endsWith(f))) await c.delete(k); }
  } catch (x) {}
}

self.addEventListener("fetch", e => {
  const req = e.request; if (req.method !== "GET") return;
  const url = new URL(req.url);
  const same = url.origin === self.location.origin;
  // sidan: sparad kopia direkt (nätet bara första gången)
  // klubb-, arena-, serie- och landsidorna (och sitemap m.m.) är vanliga sidor: hämtas från nätet, inte appens kopia
  const scope = new URL(self.registration.scope).pathname;
  const rest = url.pathname.startsWith(scope) ? url.pathname.slice(scope.length) : url.pathname;
  // inloggningens hjälpfiler (__/auth/, __/firebase/): alltid direkt från nätet, sparas aldrig
  if (same && rest.startsWith("__/")) return;
  // arkivfilerna som letas igenom när någon lägger in en egen lista (upp till 600 stycken) sparas inte i telefonen
  if (same && url.search === "?lista" && rest.startsWith("archive/")) return;
  if (req.mode === "navigate" && same && rest !== "" && rest !== "index.html") { e.respondWith((/^(en\/)?guide\//.test(rest) ? fetch(req, { cache: "no-cache" }) : fetch(req)).catch(() => caches.match(req))); return; } // guiderna: fråga alltid om det finns en nyare version
  // appen själv: sparad kopia direkt, så att appen och startskärmens logga syns på en gång (även utan täckning).
  // Appen frågar själv vid start om det finns en nyare version (__check nedan) och laddar då in den bakom startskärmen.
  // Nätet används bara första gången (ingen sparad kopia än).
  if (req.mode === "navigate") {
    e.respondWith((async () => {
      const hit = await fromCache("index.html");
      if (hit) return hit;
      return fetch(req, { cache: "no-cache" }).then(r => { if (r && r.ok) { put(new Request("index.html"), r.clone()); e.waitUntil(r.clone().text().then(warm)); } return r; });
    })());
    return;
  }
  // inställningsfilen (nycklar för påminnelser, inloggning m.m.): alltid färsk från nätet, sparad kopia bara utan täckning
  if (same && rest === "js/firebase-config.js") { e.respondWith(fetch(req, { cache: "no-cache" }).then(r => put(req, r)).catch(() => fromCache(req))); return; }
  // finns det en ny version av sidan? hämta, jämför med den sparade och spara den nya
  if (same && url.searchParams.has("__check")) {
    e.respondWith((async () => {
      try {
        const net = await fetch(new Request("index.html?cb=" + Date.now(), { cache: "no-store" })); // unik adress: förbi alla mellanlager
        if (!net.ok) return new Response('{"changed":false}', { headers: { "content-type": "application/json" } });
        const txt = await net.clone().text();
        const old = await fromCache("index.html"); const oldTxt = old ? await old.text() : null;
        const changed = oldTxt !== null && oldTxt !== txt;
        if (oldTxt !== txt) { const c = await caches.open(V); await c.put("index.html", net); await warm(txt); }
        return new Response(JSON.stringify({ changed }), { headers: { "content-type": "application/json" } });
      } catch (x) { return new Response('{"changed":false}', { headers: { "content-type": "application/json" } }); }
    })());
    return;
  }
  // versionerade bibliotek och typsnitt: sparad kopia
  if (url.hostname === "www.gstatic.com" && url.pathname.startsWith("/firebasejs/")) {
    e.respondWith(fromCache(req).then(r => r || fetch(req).then(x => put(req, x))));
    return;
  }
  // fotona ändras aldrig (ett nytt foto får ett nytt nummer): sparad kopia direkt, så att de inte dyker upp i efterhand
  if (same && /^foto\/[0-9a-z]+\.avif$/.test(rest)) {
    e.respondWith(caches.open(FOTO).then(async c => {
      const hit = await c.match(req); if (hit) return hit;
      const r = await fetch(req); if (r.ok) c.put(req, r.clone()).then(() => c.keys()).then(ks => Promise.all(ks.slice(0, Math.max(0, ks.length - 80)).map(k => c.delete(k)))).catch(() => {});
      return r;
    }));
    return;
  }
  // arkivets innehållsförteckning: nätet först, så att nya serier syns direkt
  if (same && url.pathname.endsWith("/archive/index.json")) {
    e.respondWith(fetch(req).then(x => put(req, x)).catch(() => fromCache(req)));
    return;
  }
  // versionerade filer: sparad kopia, hämtas bara en gång
  if (same && HASHED.test(url.pathname)) { e.respondWith(fromCache(req).then(r => r || fetch(req).then(x => put(req, x)))); return; }
  // egna filer och data: sparad kopia direkt + uppdatera i bakgrunden
  if (same && /\.(js|json|png|webmanifest|svg|woff2?)$/.test(url.pathname) && !url.pathname.endsWith("/sw.js")) {
    e.respondWith(fromCache(req).then(hit => {
      const net = fetch(req).catch(x => { if (hit) throw x; return new Promise(r => setTimeout(r, 600)).then(() => fetch(req)); }).then(x => put(req, x)).catch(() => hit || Response.error()); // ett nytt försök om nätet svajar
      if (hit) { e.waitUntil(net); return hit; }
      return net;
    }));
  }
});

// påminnelser (webbpush från tools/push.js): datan innehåller titel, text och vart notisen leder
self.addEventListener("push", e => {
  let d = {}; try { d = e.data ? e.data.json() : {}; } catch (x) { d = { data: { body: e.data && e.data.text() } }; }
  const x = d.data || {}, n = d.notification || {};
  const title = x.title || n.title || "Groundly";
  e.waitUntil(self.registration.showNotification(title, { body: x.body || n.body || "", icon: "icon-192.png", badge: "icon-192.png", tag: x.tag || undefined, data: { url: x.url || "./" } }));
});
self.addEventListener("notificationclick", e => {
  e.notification.close(); const url = new URL((e.notification.data && e.notification.data.url) || "./", self.registration.scope).href;
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(cs => { for (const c of cs) { if (c.url.startsWith(self.registration.scope) && "focus" in c) { c.navigate(url).catch(() => {}); return c.focus(); } } return self.clients.openWindow(url); }));
});
