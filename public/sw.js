// DevOps Quest service worker: offline support + evening streak reminders. No server needed.
const CACHE = "dq-v2";
const CORE = ["./", "./index.html", "./manifest.webmanifest", "./icon-192.png"];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(CORE)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith("dq-v") && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
// Network first (so new versions show up right away), cache as the offline fallback. Same-origin GETs only.
self.addEventListener("fetch", e => {
  const r = e.request;
  if (r.method !== "GET" || new URL(r.url).origin !== location.origin) return;
  // pages are revalidated with the server every time, so a stale HTTP-cached copy never hides a new version
  const req = r.mode === "navigate" ? new Request(r.url, { cache: "no-cache", credentials: "same-origin" }) : r;
  e.respondWith(fetch(req).then(res => {
    if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(r, copy)); }
    return res;
  }).catch(() => caches.match(r).then(m => m || caches.match("./index.html"))));
});

const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
// Periodic Background Sync (Chrome/Edge, installed app). The page keeps the state in Cache Storage.
self.addEventListener("periodicsync", e => {
  if (e.tag !== "streak-reminder") return;
  e.waitUntil((async () => {
    const res = await (await caches.open("dq-state")).match("__state");
    const s = res ? await res.json() : {};
    if (!s.remind || s.lastDay === today() || new Date().getHours() < 17) return;
    await self.registration.showNotification("Pip misses you! 🔥", {
      body: s.streak ? `Learn something today to keep your ${s.streak}-day streak.` : "A 5-minute level is waiting for you.",
      icon: "icon-192.png", badge: "icon-192.png", tag: "streak-reminder"
    });
  })());
});
self.addEventListener("notificationclick", e => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: "window" }).then(ws => ws.length ? ws[0].focus() : self.clients.openWindow("./#home")));
});
