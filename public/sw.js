// Service worker d'Octopus : met en cache uniquement les ressources statiques (icônes, scripts, styles).
// Aucune page ni donnée RH n'est jamais mise en cache : hors connexion, seule une page d'information s'affiche.
const VERSION = "octopus-v1";
const HORS_LIGNE = "/hors-ligne.html";
const STATIQUE = [HORS_LIGNE, "/icons/icon-192.png", "/icons/icon-512.png"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(STATIQUE)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== "GET" || u.origin !== location.origin) return;
  if (r.mode === "navigate") {
    e.respondWith(fetch(r).catch(() => caches.match(HORS_LIGNE)));
    return;
  }
  if (u.pathname.startsWith("/_next/static/") || u.pathname.startsWith("/icons/")) {
    e.respondWith(caches.match(r).then((hit) => hit || fetch(r).then((rep) => {
      if (rep.ok) { const copie = rep.clone(); caches.open(VERSION).then((c) => c.put(r, copie)); }
      return rep;
    })));
  }
});
