/* Offline-Hinterlegung. Beim ersten Besuch werden alle Programmdateien
   abgelegt; danach startet das Programm auch ohne Netz.

   Bewusst ohne skipWaiting: eine neue Fassung wird im Hintergrund geholt und
   erst beim nächsten Start übernommen. So ändert sich während einer laufenden
   Prüfung nichts unter der Hand. */
"use strict";

const LAGER = "rs-fcd59b3709";
const DATEIEN = [
  "./",
  "index.html",
  "konfig.js",
  "manifest.webmanifest",
  "app.js",
  "fragen.js",
  "pflege.js",
  "offline.js",
  "protokoll.js",
  "pdf-lib.min.js",
  "start-pwa.js",
  "stil.css",
  "symbol-180.png",
  "symbol-192.png",
  "symbol-512.png"
];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(LAGER).then(lager => {
    // einzeln statt addAll: eine fehlende Datei soll nicht die ganze
    // Hinterlegung verhindern
    return Promise.all(DATEIEN.map(d =>
      lager.add(d).catch(f => console.warn("nicht hinterlegt:", d, f))
    ));
  }));
});

self.addEventListener("activate", e => {
  e.waitUntil(
    caches.keys().then(namen => Promise.all(
      namen.filter(n => n.startsWith("rs-") && n !== LAGER).map(n => caches.delete(n))
    )).then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", e => {
  const anfrage = e.request;
  if (anfrage.method !== "GET") return;
  const adresse = new URL(anfrage.url);
  if (adresse.origin !== self.location.origin) return;
  if (adresse.pathname.endsWith("paket.bin")) return;   // nur einmal gebraucht

  e.respondWith(
    caches.match(anfrage, { ignoreSearch: true }).then(treffer => {
      if (treffer) {
        // im Hintergrund nach einer neueren Fassung sehen
        fetch(anfrage).then(frisch => {
          if (frisch && frisch.ok) caches.open(LAGER).then(l => l.put(anfrage, frisch));
        }).catch(() => {});
        return treffer;
      }
      return fetch(anfrage).then(frisch => {
        if (frisch && frisch.ok && frisch.type === "basic") {
          const kopie = frisch.clone();
          caches.open(LAGER).then(l => l.put(anfrage, kopie));
        }
        return frisch;
      }).catch(() => {
        if (anfrage.mode === "navigate") return caches.match("./");
        throw new Error("offline");
      });
    })
  );
});
