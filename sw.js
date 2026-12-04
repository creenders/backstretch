// The door's service worker: shows a notice when one arrives, and opens the door when it is tapped.
// It caches only the shell (no facts), so the door opens fast from the Home Screen.
const SHELL = ["./", "index.html", "art.js", "door.js", "config.js", "manifest.webmanifest", "icons/icon-192.png"];
self.addEventListener("install", e => { e.waitUntil(caches.open("door-shell-v2").then(c => c.addAll(SHELL))); self.skipWaiting(); });
self.addEventListener("activate", e => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", e => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET" || u.origin !== location.origin) return;
  e.respondWith(fetch(e.request).catch(() => caches.match(e.request)));
});
self.addEventListener("push", e => {
  let d = { title: "The Door", body: "Something landed." };
  try { d = e.data.json(); } catch (x) { if (e.data) d.body = e.data.text(); }
  e.waitUntil(Promise.all([
    self.registration.showNotification(d.title, { body: d.body, icon: "icons/icon-192.png", badge: "icons/icon-192.png", tag: "door-" + Date.now(), data: { horse: d.horse || null } }),
    self.clients.matchAll({ includeUncontrolled: true }).then(cs => cs.forEach(c => c.postMessage({ type: "notice", title: d.title, body: d.body, at: new Date().toISOString() })))
  ]));
});
self.addEventListener("notificationclick", e => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: "window" }).then(cs => cs.length ? cs[0].focus() : self.clients.openWindow("./")));
});
