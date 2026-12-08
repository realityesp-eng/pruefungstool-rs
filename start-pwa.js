/* Start der Web-Fassung (GitHub Pages, iPad).

   Das Programm liegt im Netz, die Unterlagen nicht. Beim ersten Start holt
   sich dieses Skript das Unterlagen-Paket - entweder aus einer Datei, die der
   Nutzer auswählt, oder verschlüsselt von derselben Adresse. Danach liegt
   alles im Gerät (IndexedDB) und das Programm läuft ohne Netz weiter.

   Bewusst in altem JavaScript ohne Modul-Syntax geschrieben, damit auch ein
   älteres Gerät wenigstens die Einrichtungsseite anzeigt. */
(function () {
  "use strict";

  var KONFIG = window.RS_KONFIG || {};
  var DB = "pruefungstool-rs";
  var LADEN = ["pdf-lib.min.js", "protokoll.js", "offline.js", "fragen.js", "pflege.js", "app.js"];

  /* ----------------------------------------------------------- Speicher */

  function datenbank() {
    return new Promise(function (ok, fehler) {
      var a = indexedDB.open(DB, 1);
      a.onupgradeneeded = function () {
        if (!a.result.objectStoreNames.contains("paket")) a.result.createObjectStore("paket");
      };
      a.onsuccess = function () { ok(a.result); };
      a.onerror = function () { fehler(a.error || new Error("Speicher nicht verfügbar")); };
    });
  }

  function lesen(schluessel) {
    return datenbank().then(function (db) {
      return new Promise(function (ok, fehler) {
        var a = db.transaction("paket", "readonly").objectStore("paket").get(schluessel);
        a.onsuccess = function () { ok(a.result); };
        a.onerror = function () { fehler(a.error); };
      });
    });
  }

  function schreiben(eintraege) {
    return datenbank().then(function (db) {
      return new Promise(function (ok, fehler) {
        var t = db.transaction("paket", "readwrite");
        var s = t.objectStore("paket");
        for (var k in eintraege) if (eintraege.hasOwnProperty(k)) s.put(eintraege[k], k);
        t.oncomplete = function () { ok(true); };
        t.onerror = function () { fehler(t.error); };
      });
    });
  }

  function leeren() {
    return datenbank().then(function (db) {
      return new Promise(function (ok) {
        var t = db.transaction("paket", "readwrite");
        t.objectStore("paket").clear();
        t.oncomplete = function () { ok(true); };
        t.onerror = function () { ok(false); };
      });
    });
  }

  /* -------------------------------------------------------- Oberfläche */

  function el(art, eigenschaften, inhalt) {
    var k = document.createElement(art);
    for (var n in eigenschaften || {}) {
      if (n === "stil") k.setAttribute("style", eigenschaften[n]);
      else if (n.slice(0, 2) === "on") k[n] = eigenschaften[n];
      else k.setAttribute(n, eigenschaften[n]);
    }
    if (inhalt !== undefined && inhalt !== null) k.textContent = inhalt;
    return k;
  }

  var STIL = [
    ".rs-start{max-width:620px;margin:40px auto;padding:0 20px;font:16px/1.55 -apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:var(--text,#111)}",
    ".rs-start h1{font-size:24px;margin:0 0 6px;color:var(--text,#111)}",
    ".rs-start p{margin:0 0 14px;color:var(--text2,#444)}",
    ".rs-kasten{border:1px solid var(--rand,#d6dae3);border-radius:14px;padding:20px;margin:0 0 18px;",
    "background:var(--flaeche,#fff);box-shadow:var(--schatten,none)}",
    ".rs-kasten h2{font-size:17px;margin:0 0 8px;color:var(--text,#111)}",
    ".rs-knopf{display:inline-block;min-height:48px;padding:12px 20px;border:0;border-radius:10px;",
    "background:#1d4ed8;color:#fff;font-size:17px;cursor:pointer;-webkit-appearance:none}",
    ".rs-knopf.still{background:var(--grau-hell,#eef1f7);color:var(--text,#1d2433);",
    "border:1px solid var(--rand,#d6dae3)}",
    ".rs-feld{width:100%;min-height:48px;font-size:17px;padding:10px 12px;",
    "border:1px solid var(--rand,#c7cdd9);border-radius:10px;margin:0 0 12px;",
    "background:var(--flaeche2,#fff);color:var(--text,#111);-webkit-appearance:none;box-sizing:border-box}",
    ".rs-balken{height:10px;border-radius:5px;background:var(--grau-hell,#e6e9f0);overflow:hidden;margin:12px 0 6px}",
    ".rs-balken i{display:block;height:100%;background:#1d4ed8;width:0;transition:width .2s}",
    ".rs-fehler{background:var(--rot-hell,#fdecec);border:1px solid var(--rot,#f3b7b7);",
    "color:var(--rot,#8a1f1f);padding:12px 14px;border-radius:10px;margin:0 0 14px}",
    ".rs-klein{font-size:14px;color:var(--text3,#667)}"
  ].join("");

  function flaeche() {
    var alt = document.getElementById("rs-start");
    if (alt) { alt.innerHTML = ""; return alt; }
    if (!document.getElementById("rs-start-stil")) {
      var s = el("style", { id: "rs-start-stil" });
      s.textContent = STIL;
      document.head.appendChild(s);
    }
    var kopf = document.querySelector("header.kopf");
    if (kopf) kopf.style.display = "none";
    var f = el("div", { id: "rs-start", "class": "rs-start" });
    var inhalt = document.getElementById("inhalt");
    (inhalt || document.body).appendChild(f);
    return f;
  }

  function meldung(text) {
    var f = document.getElementById("rs-start");
    if (!f) return;
    var alt = f.querySelector(".rs-fehler");
    if (alt) alt.parentNode.removeChild(alt);
    f.insertBefore(el("div", { "class": "rs-fehler" }, text), f.firstChild.nextSibling);
  }

  /* ----------------------------------------------------- Einrichtung */

  function zeigeEinrichtung(vorhanden) {
    var f = flaeche();
    f.appendChild(el("h1", {}, "Prüfungstool RS"));
    f.appendChild(el("p", {}, vorhanden
      ? "Unterlagen ersetzen. Begonnene Prüfungen und das Archiv bleiben erhalten."
      : "Einmal einrichten: die Unterlagen für dieses Gerät laden. Danach läuft das Programm ohne Netz."));

    if (KONFIG.paket_im_netz) {
      var k1 = el("div", { "class": "rs-kasten" });
      k1.appendChild(el("h2", {}, "Mit Passwort laden"));
      k1.appendChild(el("p", {}, "Das Passwort hast du von der Lehrgangsleitung."));
      var feld = el("input", { "class": "rs-feld", type: "password", placeholder: "Passwort",
                               autocapitalize: "off", autocomplete: "off", spellcheck: "false" });
      k1.appendChild(feld);
      var knopf1 = el("button", { "class": "rs-knopf" }, "Unterlagen laden");
      knopf1.onclick = function () { ausDemNetz(feld.value); };
      feld.onkeydown = function (e) { if (e.key === "Enter") ausDemNetz(feld.value); };
      k1.appendChild(knopf1);
      f.appendChild(k1);
    }

    var k2 = el("div", { "class": "rs-kasten" });
    k2.appendChild(el("h2", {}, "Aus einer Datei laden"));
    k2.appendChild(el("p", {}, "Die Datei endet auf .rspaket und liegt in „Dateien“."));
    // Ohne "accept": iPadOS kennt die Endung .rspaket nicht und würde die
    // Datei sonst ausgrauen. Geprüft wird stattdessen der Inhalt.
    var auswahl = el("input", { type: "file", stil: "display:none" });
    auswahl.onchange = function () { if (auswahl.files[0]) ausDerDatei(auswahl.files[0]); };
    var knopf2 = el("button", { "class": "rs-knopf still" }, "Datei auswählen");
    knopf2.onclick = function () { auswahl.click(); };
    k2.appendChild(auswahl);
    k2.appendChild(knopf2);
    f.appendChild(k2);

    if (vorhanden) {
      var zurueck = el("button", { "class": "rs-knopf still" }, "Abbrechen");
      zurueck.onclick = function () { location.href = location.pathname; };
      f.appendChild(zurueck);
    }
    f.appendChild(el("p", { "class": "rs-klein" },
      "Stand des Programms: " + (KONFIG.stand || "unbekannt")));
  }

  function fortschritt(text) {
    var f = flaeche();
    f.appendChild(el("h1", {}, "Prüfungstool RS"));
    f.appendChild(el("p", { id: "rs-schritt" }, text));
    var b = el("div", { "class": "rs-balken" });
    b.appendChild(el("i", { id: "rs-balken" }));
    f.appendChild(b);
    f.appendChild(el("p", { "class": "rs-klein" }, "Das kann beim ersten Mal eine Minute dauern. Bildschirm anlassen."));
    return {
      schritt: function (t) { var s = document.getElementById("rs-schritt"); if (s) s.textContent = t; },
      anteil: function (a) {
        var i = document.getElementById("rs-balken");
        if (i) i.style.width = Math.max(0, Math.min(100, Math.round(a * 100))) + "%";
      }
    };
  }

  function ausDerDatei(datei) {
    var p = fortschritt("Datei wird gelesen …");
    p.anteil(0.3);
    datei.text().then(function (text) {
      p.schritt("Unterlagen werden geprüft …");
      p.anteil(0.6);
      return uebernehmen(JSON.parse(text), p);
    }).catch(function (e) {
      zeigeEinrichtung(false);
      meldung("Die Datei konnte nicht gelesen werden: " + (e && e.message ? e.message : e));
    });
  }

  function ausDemNetz(passwort) {
    if (!passwort) { meldung("Bitte das Passwort eingeben."); return; }
    var p = fortschritt("Unterlagen werden geladen …");
    holen(KONFIG.paket_datei || "paket.bin", p).then(function (puffer) {
      p.schritt("Unterlagen werden entschlüsselt …");
      p.anteil(0.8);
      return entschluesseln(puffer, passwort);
    }).then(function (text) {
      return uebernehmen(JSON.parse(text), p);
    }).catch(function (e) {
      zeigeEinrichtung(false);
      var m = e && e.message ? e.message : String(e);
      if (m === "schluessel") m = "Das Passwort stimmt nicht.";
      meldung(m);
    });
  }

  function holen(adresse, p) {
    return fetch(adresse, { cache: "no-store" }).then(function (a) {
      if (!a.ok) throw new Error("Das Paket ist unter dieser Adresse nicht zu finden.");
      var gesamt = +(a.headers.get("content-length") || 0);
      if (!a.body || !gesamt) return a.arrayBuffer();
      var leser = a.body.getReader(), teile = [], gelesen = 0;
      return (function weiter() {
        return leser.read().then(function (r) {
          if (r.done) {
            var alles = new Uint8Array(gelesen), pos = 0;
            for (var i = 0; i < teile.length; i++) { alles.set(teile[i], pos); pos += teile[i].length; }
            return alles.buffer;
          }
          teile.push(r.value); gelesen += r.value.length;
          p.anteil(0.75 * gelesen / gesamt);
          return weiter();
        });
      })();
    });
  }

  function entschluesseln(puffer, passwort) {
    var b = new Uint8Array(puffer);
    var kennung = String.fromCharCode(b[0], b[1], b[2], b[3]);
    if (kennung !== "RSP1") return Promise.reject(new Error("Das ist kein gültiges Paket."));
    var salz = b.slice(4, 20), iv = b.slice(20, 32), rest = b.slice(32);
    var kodierer = new TextEncoder();
    return crypto.subtle.importKey("raw", kodierer.encode(passwort), "PBKDF2", false, ["deriveKey"])
      .then(function (roh) {
        return crypto.subtle.deriveKey(
          { name: "PBKDF2", salt: salz, iterations: 210000, hash: "SHA-256" },
          roh, { name: "AES-GCM", length: 256 }, false, ["decrypt"]);
      })
      .then(function (schluessel) {
        return crypto.subtle.decrypt({ name: "AES-GCM", iv: iv }, schluessel, rest);
      })
      .then(function (klar) { return new TextDecoder().decode(klar); })
      .catch(function (e) {
        if (e && e.message && e.message.indexOf("Paket") >= 0) throw e;
        throw new Error("schluessel");
      });
  }

  function uebernehmen(paket, p) {
    if (!paket || !paket.daten || !paket.daten.boegen) {
      return Promise.reject(new Error("In der Datei stecken keine Unterlagen."));
    }
    p.schritt("Unterlagen werden gespeichert …");
    p.anteil(0.9);
    return schreiben({
      daten: JSON.stringify(paket.daten),
      unterlagen: JSON.stringify(paket.unterlagen || null),
      stand: paket.stand || "",
      gespeichert: new Date().toISOString()
    }).then(function () {
      if (navigator.storage && navigator.storage.persist) {
        return navigator.storage.persist().catch(function () { return false; });
      }
    }).then(function () {
      p.schritt("Fertig. Das Programm startet …");
      p.anteil(1);
      setTimeout(function () { location.href = location.pathname; }, 600);
    });
  }

  /* --------------------------------------------------------- Programm */

  function skript(name) {
    return new Promise(function (ok, fehler) {
      var s = document.createElement("script");
      s.src = name;
      s.async = false;
      s.onload = function () { ok(true); };
      s.onerror = function () { fehler(new Error("Diese Datei fehlt: " + name)); };
      document.head.appendChild(s);
    });
  }

  function programmStarten(daten, unterlagen) {
    window.OFFLINE_DATEN = daten;
    window.RS_UNTERLAGEN = unterlagen;
    var kette = Promise.resolve();
    LADEN.forEach(function (n) { kette = kette.then(function () { return skript(n); }); });
    return kette.then(function () { fussNotiz(); });
  }

  function fussNotiz() {
    setTimeout(function () {
      var fuss = document.getElementById("siegel");
      if (!fuss || document.getElementById("rs-neu")) return;
      var a = el("a", { id: "rs-neu", href: "?einrichten=1",
                        stil: "margin-left:10px;color:inherit;opacity:.7" }, "Unterlagen aktualisieren");
      fuss.appendChild(a);
    }, 1500);
  }

  function keinSpeicher(e) {
    var f = flaeche();
    f.appendChild(el("h1", {}, "Prüfungstool RS"));
    f.appendChild(el("div", { "class": "rs-fehler" },
      "Dieses Gerät erlaubt der Seite keinen dauerhaften Speicher. "
      + "Im privaten Modus von Safari funktioniert das Programm nicht - "
      + "bitte ein normales Fenster benutzen."));
    f.appendChild(el("p", { "class": "rs-klein" }, String(e && e.message ? e.message : e)));
  }

  /* ------------------------------------------------------------ Ablauf */

  function los() {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("sw.js").catch(function () {});
    }
    if (navigator.storage && navigator.storage.persist) {
      navigator.storage.persist().catch(function () {});
    }
    var neu = location.search.indexOf("einrichten") >= 0;
    Promise.all([lesen("daten"), lesen("unterlagen")]).then(function (r) {
      if (neu || !r[0]) { zeigeEinrichtung(!!r[0]); return; }
      var daten, unterlagen = null;
      try {
        daten = JSON.parse(r[0]);
        if (r[1]) unterlagen = JSON.parse(r[1]);
      } catch (e) {
        zeigeEinrichtung(false);
        meldung("Die gespeicherten Unterlagen sind beschädigt. Bitte neu laden.");
        return;
      }
      return programmStarten(daten, unterlagen).catch(function (e) {
        var f = flaeche();
        f.appendChild(el("h1", {}, "Prüfungstool RS"));
        f.appendChild(el("div", { "class": "rs-fehler" },
          "Das Programm ist unvollständig geladen. Bitte die Seite neu laden."));
        f.appendChild(el("p", { "class": "rs-klein" }, String(e && e.message ? e.message : e)));
      });
    }).catch(keinSpeicher);
  }

  window.RS_START = { leeren: leeren, einrichten: function () { zeigeEinrichtung(true); } };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", los);
  else los();
})();
