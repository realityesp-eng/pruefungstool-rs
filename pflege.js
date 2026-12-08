/* Pflegebereich – Inhalte des Programms bearbeiten, ohne JSON anzufassen.
   Vier Reiter: Daten prüfen, Fragen, Fallbeispiele, Skills, Einstellungen.
   Vor jedem Speichern legt das Programm eine datierte Sicherung an. */
"use strict";

let PFLEGE = null;            // geladene Rohdaten (Arbeitskopie)
let PFLEGE_REITER = "kurse";
let PFLEGE_AKTIV = false;
let PFLEGE_OFFEN = {};        // datei -> ungespeicherte Änderungen
let PFLEGE_WAHL = { korb: "allgemein", fall: "", skill: "" };
let PFLEGE_BERICHT = null;

const PFLEGE_REITER_LISTE = [
  { id: "kurse",         t: "Kursübersicht" },
  { id: "pruefen",       t: "Daten prüfen" },
  { id: "fragen",        t: "Fragen" },
  { id: "faelle",        t: "Fallbeispiele" },
  { id: "skills",        t: "Skills" },
  { id: "einstellungen", t: "Einstellungen" }
];

const PFLEGE_DATEI_NAME = {
  fragen: "Fragenkatalog", eigene_fragen: "Eigene Fragen", faelle: "Fallbeispiele",
  skills: "Skills", einstellungen: "Einstellungen", kurse: "Lehrgänge"
};

function pflegeGeaendert(datei) {
  PFLEGE_OFFEN[datei] = true;
  const anzeige = document.getElementById("pflege-stand");
  if (anzeige) pflegeStandZeigen(anzeige);
}

function pflegeStandZeigen(anzeige) {
  const offen = Object.keys(PFLEGE_OFFEN).filter(k => PFLEGE_OFFEN[k]);
  anzeige.textContent = offen.length
    ? "Ungespeichert: " + offen.map(k => PFLEGE_DATEI_NAME[k] || k).join(", ")
    : "alles gespeichert";
  anzeige.className = "pflege-stand" + (offen.length ? " offen" : "");
}

function pflegeOffeneFrage() {
  const offen = Object.keys(PFLEGE_OFFEN).filter(k => PFLEGE_OFFEN[k]);
  if (!offen.length) return true;
  return confirm("Es gibt ungespeicherte Änderungen (" +
    offen.map(k => PFLEGE_DATEI_NAME[k] || k).join(", ") +
    ").\n\nTrotzdem fortfahren? Die Änderungen gehen dann verloren.");
}

async function oeffnePflege() {
  const c = $("#inhalt"); c.innerHTML = "";
  c.appendChild(el("div", { class: "karte" }, el("div", { class: "leer" }, "Inhalte werden geladen …")));
  PFLEGE_AKTIV = true;
  try {
    PFLEGE = await hole("/api/pflege/daten");
    PFLEGE_OFFEN = {};
    PFLEGE_BERICHT = null;
    ansichtPflege();
  } catch (e) {
    c.innerHTML = "";
    c.appendChild(el("div", { class: "karte" }, el("div", { class: "leer" },
      "Inhalte konnten nicht geladen werden: " + e.message)));
  }
}

async function pflegeSpeichern(datei, inhalt) {
  try {
    const a = await sende("/api/pflege/speichern", { datei: datei, inhalt: inhalt });
    if (a.ok === false) {
      alert("Nicht gespeichert – bitte zuerst berichtigen:\n\n• " + a.fehler.join("\n• "));
      return false;
    }
    PFLEGE_OFFEN[datei] = false;
    toast((PFLEGE_DATEI_NAME[datei] || datei) + " gespeichert. "
          + "Eine Sicherung der vorherigen Fassung liegt unter .sicherung/daten.", 5000);
    try { STAMM = await hole("/api/stammdaten"); } catch (e) {}
    KATALOG = null;
    Object.keys(POOLS).forEach(k => delete POOLS[k]);
    ansichtPflege();
    return true;
  } catch (e) {
    alert("Speichern fehlgeschlagen: " + e.message);
    return false;
  }
}

/* ------------------------------------------------------------- Gerüst */
function ansichtPflege() {
  PFLEGE_AKTIV = true;
  const c = $("#inhalt"); c.innerHTML = "";

  const stand = el("span", { class: "pflege-stand", id: "pflege-stand" });
  pflegeStandZeigen(stand);

  c.appendChild(el("div", { class: "karte pflege-kopf" },
    el("div", {},
      el("h2", {}, el("span", { class: "punkt" }), "Inhalte pflegen"),
      el("p", { class: "klein", style: "margin:-6px 0 0" },
        IPAD
          ? "In dieser Fassung lassen sich die Inhalte nicht bearbeiten – das "
            + "geschieht am Mac. Hier steht die Übersicht über die Prüfungen dieses Geräts."
          : "Änderungen wirken sofort für die nächste Prüfung. Vor jedem Speichern wird "
            + "die bisherige Fassung unter .sicherung/daten abgelegt.")),
    el("div", { class: "pflege-kopf-rechts" }, stand,
      el("button", { class: "knopf", onclick: () => {
        if (!pflegeOffeneFrage()) return;
        PFLEGE_AKTIV = false; PFLEGE_OFFEN = {};
        geheZu(S.schritt || 0);
      }}, "Zurück zur Prüfung"))));

  const reiter = IPAD ? PFLEGE_REITER_LISTE.filter(r => r.id === "kurse")
                      : PFLEGE_REITER_LISTE;
  if (IPAD) PFLEGE_REITER = "kurse";
  c.appendChild(el("div", { class: "rechts-umschalter pflege-reiter" },
    reiter.map(r => el("button", {
      class: r.id === PFLEGE_REITER ? "aktiv" : "",
      onclick: () => { PFLEGE_REITER = r.id; ansichtPflege(); } }, r.t))));

  const ziel = el("div", {});
  c.appendChild(ziel);
  if (PFLEGE_REITER === "kurse") pflegeReiterKurse(ziel);
  else if (PFLEGE_REITER === "pruefen") pflegeReiterPruefen(ziel);
  else if (PFLEGE_REITER === "fragen") pflegeReiterFragen(ziel);
  else if (PFLEGE_REITER === "faelle") pflegeReiterFaelle(ziel);
  else if (PFLEGE_REITER === "skills") pflegeReiterSkills(ziel);
  else pflegeReiterEinstellungen(ziel);
  window.scrollTo(0, 0);
}

function pflegeSpeicherLeiste(datei, holeInhalt) {
  return el("div", { class: "pflege-leiste" },
    el("button", { class: "knopf haupt", onclick: async e => {
      e.target.disabled = true;
      await pflegeSpeichern(datei, holeInhalt());
      e.target.disabled = false;
    }}, "Speichern"),
    el("button", { class: "knopf", onclick: () => {
      if (!confirm("Alle Änderungen seit dem letzten Speichern verwerfen?")) return;
      oeffnePflege();
    }}, "Verwerfen"));
}

/* ------------------------------------------------------- Kursübersicht */
let PFLEGE_KURSE = null;
let PFLEGE_KURS_OFFEN = "";

function pflegeReiterKurse(ziel) {
  const box = el("div", { class: "karte" },
    el("h2", {}, el("span", { class: "punkt" }), "Kursübersicht"),
    el("p", { class: "klein", style: "margin:-8px 0 12px" },
      "Alle archivierten Prüfungen, nach Lehrgang gruppiert. Maßgeblich ist der "
      + "Ordner im Archiv – wird ein Protokoll in einen anderen Ordner verschoben, "
      + "zählt es zu diesem Lehrgang."));
  const inhalt = el("div", {});

  const laden = async () => {
    inhalt.innerHTML = "";
    inhalt.appendChild(el("div", { class: "leer" }, "Archiv wird gelesen …"));
    try {
      const d = await hole("/api/kursuebersicht");
      PFLEGE_KURSE = d.kurse || [];
    } catch (e) {
      inhalt.innerHTML = "";
      inhalt.appendChild(el("div", { class: "leer" }, "Fehler: " + e.message));
      return;
    }
    zeichnen();
  };

  const zeichnen = () => {
    inhalt.innerHTML = "";
    if (!PFLEGE_KURSE || !PFLEGE_KURSE.length) {
      inhalt.appendChild(el("div", { class: "leer" }, "Noch keine archivierten Prüfungen."));
      return;
    }
    const gesamt = PFLEGE_KURSE.reduce((a, k) => a + k.anzahl, 0);
    const best = PFLEGE_KURSE.reduce((a, k) => a + k.bestanden, 0);
    inhalt.appendChild(el("p", { class: "klein" },
      PFLEGE_KURSE.length + " Lehrgänge, " + gesamt + " Prüfungen, davon "
      + best + " bestanden (" + Math.round(best / gesamt * 100) + " %)."));

    PFLEGE_KURSE.forEach(k => {
      const offen = PFLEGE_KURS_OFFEN === k.kurs;
      const kopf = el("div", { class: "kurs-kopf", onclick: () => {
        PFLEGE_KURS_OFFEN = offen ? "" : k.kurs; zeichnen();
      }},
        el("span", { class: "kurs-pfeil" }, offen ? "▾" : "▸"),
        el("strong", {}, k.kurs),
        el("span", { class: "klein" },
          (k.von === k.bis ? datumDe(k.von) : datumDe(k.von) + " – " + datumDe(k.bis))),
        el("span", { style: "flex:1" }),
        el("span", { class: "merker gut" }, k.bestanden + " bestanden"),
        k.durchgefallen ? el("span", { class: "merker schlecht" },
          k.durchgefallen + " nicht bestanden") : null,
        k.notenschnitt ? el("span", { class: "merker" },
          "Ø Note " + String(k.notenschnitt).replace(".", ",")) : null);

      const block = el("div", { class: "kurs-block" + (offen ? " offen" : "") }, kopf);

      if (offen) {
        const vert = el("div", { class: "notenverteilung" });
        [1, 2, 3, 4, 5, 6].forEach(n => {
          const anzahl = k.verteilung[String(n)] || 0;
          vert.appendChild(el("div", { class: "noten-saeule" + (anzahl ? "" : " leer") },
            el("div", { class: "noten-zahl" }, String(anzahl)),
            el("div", { class: "noten-balken", style: "height:" +
              (anzahl ? Math.max(6, anzahl / k.anzahl * 60) : 2) + "px" }),
            el("div", { class: "noten-note" }, String(n))));
        });
        block.appendChild(el("div", { class: "kurs-zahlen" }, vert,
          el("div", { class: "klein" },
            k.anzahl + " Prüfungen" +
            (k.prozentschnitt !== null ? " · Ø " + k.prozentschnitt + " % der Punkte" : "") +
            (k.notenschnitt ? " · Ø Note " + String(k.notenschnitt).replace(".", ",") : ""))));

        const t = el("table", { class: "liste" },
          el("tr", {}, el("th", {}, "Prüfling"), el("th", {}, "Datum"), el("th", {}, "Dauer"),
            el("th", {}, "Punkte"), el("th", {}, "Note"), el("th", {}, "Ergebnis"), el("th", {}, "")));
        k.teilnehmende.forEach(p => {
          t.appendChild(el("tr", {},
            el("td", {}, el("strong", {}, p.name),
              p.kennung ? el("span", { class: "klein" }, "  Nr. " + p.kennung) : null,
              p.abweichung ? el("div", { class: "klein",
                title: "In der Datei steht ein anderer Lehrgang – maßgeblich ist der Ordner." },
                "in der Datei: " + p.abweichung) : null),
            el("td", {}, datumDe(p.datum)),
            el("td", {}, p.dauer_text || "–"),
            el("td", {}, p.prozent === null || p.prozent === undefined ? "–" : p.prozent + " %"),
            el("td", {}, p.note ? String(p.note) : "–"),
            el("td", {}, el("span", { class: "merker " + (p.bestanden ? "gut" : "schlecht") },
              p.bestanden ? "bestanden" : "nicht bestanden"),
              p.ko ? el("span", { class: "merker schlecht klein-merker" }, p.ko + "× K.-o.") : null),
            el("td", {},
              el("button", { class: "knopf", title: "Protokoll anzeigen",
                onclick: () => window.open("/archiv/" +
                  p.pdf.split("/").map(encodeURIComponent).join("/"), "_blank") }, "PDF"))));
        });
        block.appendChild(t);
      }
      inhalt.appendChild(block);
    });
  };

  box.appendChild(el("button", { class: "knopf", onclick: laden }, "Neu einlesen"));
  box.appendChild(inhalt);
  ziel.appendChild(box);
  if (PFLEGE_KURSE) zeichnen(); else laden();
}

function datumDe(wert) {
  const t = String(wert || "");
  return /^\d{4}-\d{2}-\d{2}$/.test(t) ? t.split("-").reverse().join(".") : (t || "—");
}

/* -------------------------------------------------------- Daten prüfen */
function pflegeReiterPruefen(ziel) {
  const box = el("div", { class: "karte" },
    el("h2", {}, el("span", { class: "punkt" }), "Daten prüfen"),
    el("p", { class: "klein", style: "margin:-8px 0 12px" },
      "Geht alle hinterlegten Inhalte durch: Pfade, Fallordner, Seitenzahlen in SAA/BPR, "
      + "Verweise in den Bewertungsbögen, Fragen und Einstellungen. Es wird nichts verändert."));
  const ergebnis = el("div", {});
  box.appendChild(el("button", { class: "knopf haupt gross", onclick: async e => {
    e.target.disabled = true; e.target.textContent = "prüfe …";
    try {
      const d = await hole("/api/pruefen");
      PFLEGE_BERICHT = d.bericht;
    } catch (err) { toast("Prüfung fehlgeschlagen: " + err.message, 5000); }
    e.target.disabled = false; e.target.textContent = "Jetzt prüfen";
    zeichneBericht();
  }}, "Jetzt prüfen"));
  box.appendChild(ergebnis);

  const zeichneBericht = () => {
    ergebnis.innerHTML = "";
    if (!PFLEGE_BERICHT) return;
    const zahl = stufe => PFLEGE_BERICHT.filter(x => x.stufe === stufe).length;
    ergebnis.appendChild(el("div", { class: "pruef-zusammenfassung" },
      el("span", { class: "merker " + (zahl("fehler") ? "schlecht" : "gut") },
        zahl("fehler") + " Fehler"),
      el("span", { class: "merker " + (zahl("warnung") ? "warn" : "gut") },
        zahl("warnung") + " Hinweise")));
    ["fehler", "warnung", "ok"].forEach(stufe => {
      PFLEGE_BERICHT.filter(x => x.stufe === stufe).forEach(x => {
        ergebnis.appendChild(el("div", { class: "pruef-zeile " + stufe },
          el("span", { class: "pruef-zeichen" },
            stufe === "fehler" ? "✗" : stufe === "warnung" ? "!" : "✓"),
          el("div", {},
            el("div", { class: "pruef-text" },
              el("strong", {}, x.bereich + ": "), x.text),
            x.hinweis ? el("div", { class: "pruef-hinweis" }, x.hinweis) : null)));
      });
    });
  };
  zeichneBericht();
  ziel.appendChild(box);
}

/* -------------------------------------------------------------- Fragen */
function pflegeKoerbe() {
  const l = [];
  (PFLEGE.faelle.faelle || []).forEach(f =>
    l.push({ wert: "fall:" + f.id, t: "Fall " + f.nr + ". " + f.titel, gruppe: "Fallbeispiele" }));
  (PFLEGE.skills.skills || []).forEach(sk =>
    l.push({ wert: "skill:" + sk.id, t: "Skill " + sk.titel, gruppe: "Skills" }));
  Object.keys(PFLEGE.fragen.gruppen || {}).forEach(g =>
    l.push({ wert: "gruppe:" + g, t: g === "Skill" ? "Alle Skills" : g, gruppe: "Gruppen" }));
  l.push({ wert: "allgemein", t: "Allgemeine Fragen", gruppe: "Allgemein" });
  Object.keys(PFLEGE.eigene_fragen || {}).filter(k => !k.startsWith("_")).forEach(k => {
    const f = (PFLEGE.faelle.faelle || []).find(x => x.id === k);
    const sk = (PFLEGE.skills.skills || []).find(x => x.id === k);
    l.push({ wert: "eigen:" + k, gruppe: "Eigene Fragen",
      t: f ? f.nr + ". " + f.titel : sk ? sk.titel : k });
  });
  return l;
}

function pflegeKorbListe(wert) {
  const [art, schluessel] = wert.split(":");
  if (art === "fall" || art === "skill") {
    PFLEGE.fragen.fragen = PFLEGE.fragen.fragen || {};
    PFLEGE.fragen.fragen[schluessel] = PFLEGE.fragen.fragen[schluessel] || [];
    return { liste: PFLEGE.fragen.fragen[schluessel], datei: "fragen" };
  }
  if (art === "gruppe") {
    PFLEGE.fragen.gruppen[schluessel] = PFLEGE.fragen.gruppen[schluessel] || [];
    return { liste: PFLEGE.fragen.gruppen[schluessel], datei: "fragen" };
  }
  if (art === "eigen") {
    PFLEGE.eigene_fragen[schluessel] = PFLEGE.eigene_fragen[schluessel] || [];
    return { liste: PFLEGE.eigene_fragen[schluessel], datei: "eigene_fragen" };
  }
  PFLEGE.fragen.allgemein = PFLEGE.fragen.allgemein || [];
  return { liste: PFLEGE.fragen.allgemein, datei: "fragen" };
}

function pflegeReiterFragen(ziel) {
  const koerbe = pflegeKoerbe();
  if (!koerbe.some(k => k.wert === PFLEGE_WAHL.korb)) PFLEGE_WAHL.korb = "allgemein";
  const { liste, datei } = pflegeKorbListe(PFLEGE_WAHL.korb);

  const wahl = el("select", { onchange: e => {
    if (!pflegeOffeneFrage()) { e.target.value = PFLEGE_WAHL.korb; return; }
    PFLEGE_OFFEN = {};
    PFLEGE_WAHL.korb = e.target.value; ansichtPflege();
  }});
  const gruppen = {};
  koerbe.forEach(k => (gruppen[k.gruppe] = gruppen[k.gruppe] || []).push(k));
  Object.keys(gruppen).forEach(g => {
    const og = el("optgroup", { label: g });
    gruppen[g].forEach(k => og.appendChild(el("option",
      { value: k.wert, selected: PFLEGE_WAHL.korb === k.wert },
      k.t + "  (" + pflegeKorbListe(k.wert).liste.length + ")")));
    wahl.appendChild(og);
  });

  const box = el("div", { class: "karte" },
    el("h2", {}, el("span", { class: "punkt" }), "Fragen bearbeiten"),
    el("p", { class: "klein", style: "margin:-8px 0 12px" },
      "Fragen zu einem Fall oder Skill erscheinen nur dort. Gruppenfragen gelten für alle "
      + "Fälle dieser Gruppe, allgemeine Fragen überall. Im Fachgespräch werden zehn davon gezogen."),
    el("div", { class: "raster z2" },
      el("div", {}, el("label", { class: "feld" }, "Welche Fragen?"), wahl),
      el("div", { style: "display:flex;align-items:flex-end;gap:8px" },
        el("button", { class: "knopf", onclick: () => {
          liste.push({ frage: "", antwort: "" });
          pflegeGeaendert(datei); ansichtPflege();
        }}, "+ Neue Frage"),
        pflegeSpeicherLeiste(datei, () => datei === "fragen" ? PFLEGE.fragen : PFLEGE.eigene_fragen))));
  ziel.appendChild(box);

  if (!liste.length) {
    ziel.appendChild(el("div", { class: "karte" },
      el("div", { class: "leer" }, "Hier sind noch keine Fragen hinterlegt.")));
    return;
  }

  const verschiebeZiele = koerbe.filter(k => k.wert !== PFLEGE_WAHL.korb);
  liste.forEach((q, i) => {
    const feld = (beschriftung, schluessel, mehrzeilig, typ) => el("div", {},
      el("label", { class: "feld" }, beschriftung),
      mehrzeilig
        ? el("textarea", { style: "min-height:" + (schluessel === "frage" ? "60" : "110") + "px",
            oninput: e => { q[schluessel] = e.target.value; pflegeGeaendert(datei); } },
            q[schluessel] || "")
        : el("input", { type: typ || "text",
            value: q[schluessel] === undefined || q[schluessel] === null ? "" : q[schluessel],
            oninput: e => {
              const v = e.target.value;
              if (typ === "number") q[schluessel] = v === "" ? undefined : parseInt(v, 10);
              else q[schluessel] = v;
              pflegeGeaendert(datei);
            } }));

    ziel.appendChild(el("div", { class: "karte pflege-frage" },
      el("div", { class: "pflege-frage-kopf" },
        el("span", { class: "frage-nr" }, String(i + 1)),
        el("span", { style: "flex:1" }),
        verschiebeZiele.length ? el("select", { class: "verschieben",
          onchange: e => {
            if (!e.target.value) return;
            const nach = pflegeKorbListe(e.target.value);
            nach.liste.push(q);
            liste.splice(i, 1);
            pflegeGeaendert(datei); pflegeGeaendert(nach.datei);
            toast("Frage verschoben – noch nicht gespeichert.");
            ansichtPflege();
          }},
          el("option", { value: "" }, "verschieben nach …"),
          verschiebeZiele.map(k => el("option", { value: k.wert }, k.t))) : null,
        el("button", { class: "knopf loeschen", onclick: () => {
          if (!confirm("Diese Frage löschen?\n\n" + (q.frage || "(ohne Text)"))) return;
          liste.splice(i, 1); pflegeGeaendert(datei); ansichtPflege();
        }}, "Löschen")),
      feld("Frage", "frage", true),
      feld("Erwartete Antwort", "antwort", true),
      el("div", { class: "raster z3" },
        feld("Quelle", "quelle"),
        feld("SAA/BPR-Seite", "saa_seite", false, "number"),
        feld("Suchwort im Lehrbuch", "buchsuche"))));
  });
}

/* -------------------------------------------------------- Fallbeispiele */
function pflegeSeitenListe(traeger, schluessel, datei) {
  const liste = traeger[schluessel] = traeger[schluessel] || [];
  const box = el("div", { class: "pflege-liste" });
  liste.forEach((x, i) => box.appendChild(el("div", { class: "pflege-zeile" },
    el("input", { type: "text", value: x.t || "", placeholder: "Bezeichnung, z. B. BPR Reanimation",
      oninput: e => { x.t = e.target.value; pflegeGeaendert(datei); } }),
    el("input", { type: "number", class: "schmal", value: x.s === undefined ? "" : x.s,
      placeholder: "Seite",
      oninput: e => { x.s = e.target.value === "" ? undefined : parseInt(e.target.value, 10);
                      pflegeGeaendert(datei); } }),
    el("button", { class: "knopf loeschen", title: "Zeile entfernen",
      onclick: () => { liste.splice(i, 1); pflegeGeaendert(datei); ansichtPflege(); } }, "✕"))));
  box.appendChild(el("button", { class: "knopf", onclick: () => {
    liste.push({ t: "", s: undefined }); pflegeGeaendert(datei); ansichtPflege();
  }}, "+ SAA/BPR-Seite"));
  return box;
}

function pflegeTextListe(traeger, schluessel, datei, platzhalter, knopf) {
  const liste = traeger[schluessel] = traeger[schluessel] || [];
  const box = el("div", { class: "pflege-liste" });
  liste.forEach((x, i) => box.appendChild(el("div", { class: "pflege-zeile" },
    el("input", { type: "text", value: x || "", placeholder: platzhalter,
      oninput: e => { liste[i] = e.target.value; pflegeGeaendert(datei); } }),
    el("button", { class: "knopf loeschen", title: "Zeile entfernen",
      onclick: () => { liste.splice(i, 1); pflegeGeaendert(datei); ansichtPflege(); } }, "✕"))));
  box.appendChild(el("button", { class: "knopf", onclick: () => {
    liste.push(""); pflegeGeaendert(datei); ansichtPflege();
  }}, knopf));
  return box;
}

function pflegeReiterFaelle(ziel) {
  const faelle = PFLEGE.faelle.faelle = PFLEGE.faelle.faelle || [];
  if (!faelle.some(f => f.id === PFLEGE_WAHL.fall)) PFLEGE_WAHL.fall = (faelle[0] || {}).id || "";
  const fall = faelle.find(f => f.id === PFLEGE_WAHL.fall);

  const wahl = el("select", { onchange: e => {
    if (!pflegeOffeneFrage()) { e.target.value = PFLEGE_WAHL.fall; return; }
    PFLEGE_WAHL.fall = e.target.value; ansichtPflege();
  }});
  const gruppen = {};
  faelle.forEach(f => (gruppen[f.gruppe] = gruppen[f.gruppe] || []).push(f));
  Object.keys(gruppen).forEach(g => {
    const og = el("optgroup", { label: g });
    gruppen[g].forEach(f => og.appendChild(el("option",
      { value: f.id, selected: f.id === PFLEGE_WAHL.fall }, f.nr + ". " + f.titel)));
    wahl.appendChild(og);
  });

  ziel.appendChild(el("div", { class: "karte" },
    el("h2", {}, el("span", { class: "punkt" }), "Fallbeispiele"),
    el("div", { class: "raster z2" },
      el("div", {}, el("label", { class: "feld" }, "Fall auswählen"), wahl),
      el("div", { style: "display:flex;align-items:flex-end;gap:8px;flex-wrap:wrap" },
        el("button", { class: "knopf", onclick: () => {
          const nummern = faelle.map(f => +f.nr || 0);
          const kennungen = faelle.map(f => f.id);
          let n = 1; while (kennungen.indexOf("F" + String(n).padStart(2, "0")) >= 0) n++;
          const neu = { id: "F" + String(n).padStart(2, "0"),
            nr: Math.max(0, ...nummern) + 1, titel: "Neuer Fall", gruppe: "Non-Trauma",
            bogen: "abcde", ordner: "", saa_bpr: [], buchsuche: [] };
          faelle.push(neu); PFLEGE_WAHL.fall = neu.id;
          pflegeGeaendert("faelle"); ansichtPflege();
        }}, "+ Neuer Fall"),
        pflegeSpeicherLeiste("faelle", () => PFLEGE.faelle)))));

  if (!fall) return;
  const aendern = (schluessel, wert) => { fall[schluessel] = wert; pflegeGeaendert("faelle"); };
  const bogenWahl = el("select", { onchange: e => { aendern("bogen", e.target.value); ansichtPflege(); } },
    (PFLEGE.boegen || []).filter(b => b.id !== "skill").map(b =>
      el("option", { value: b.id, selected: fall.bogen === b.id }, b.titel)));
  const gruppenNamen = Array.from(new Set(faelle.map(f => f.gruppe).concat(
    ["Reanimation", "Trauma", "Non-Trauma"])));

  ziel.appendChild(el("div", { class: "karte" },
    el("h2", {}, el("span", { class: "punkt" }), fall.nr + ". " + fall.titel),
    el("div", { class: "raster z4" },
      el("div", {}, el("label", { class: "feld" }, "Kennung (unveränderlich)"),
        el("input", { type: "text", value: fall.id, disabled: true })),
      el("div", {}, el("label", { class: "feld" }, "Nummer"),
        el("input", { type: "number", value: fall.nr,
          oninput: e => aendern("nr", parseInt(e.target.value, 10) || 0) })),
      el("div", {}, el("label", { class: "feld" }, "Gruppe"),
        el("select", { onchange: e => { aendern("gruppe", e.target.value); ansichtPflege(); } },
          gruppenNamen.map(g => el("option", { value: g, selected: fall.gruppe === g }, g)))),
      el("div", {}, el("label", { class: "feld" }, "Bewertungsbogen"), bogenWahl)),
    el("div", { style: "margin-top:12px" },
      el("label", { class: "feld" }, "Titel"),
      el("input", { type: "text", value: fall.titel,
        oninput: e => aendern("titel", e.target.value) })),
    el("div", { style: "margin-top:12px" },
      el("label", { class: "feld" }, "Ordner mit den Unterlagen (unterhalb des Fallbeispiel-Ordners)"),
      el("input", { type: "text", value: fall.ordner || "",
        placeholder: "Fallbeispiele/02. Intern/25. Prüfungsfall …",
        oninput: e => aendern("ordner", e.target.value) }),
      el("p", { class: "klein" },
        "Aus diesem Ordner stammen Fallbeschreibung und EKG in der rechten Spalte. "
        + "Ob der Ordner existiert, meldet „Daten prüfen“."))));

  ziel.appendChild(el("div", { class: "karte" },
    el("h2", {}, el("span", { class: "punkt" }), "SAA/BPR-Seiten und Lehrbuch"),
    el("p", { class: "klein", style: "margin:-8px 0 10px" },
      "Diese Seiten stehen während der Station als Reiter bereit."),
    pflegeSeitenListe(fall, "saa_bpr", "faelle"),
    el("label", { class: "feld", style: "margin-top:14px" }, "Suchwörter fürs Lehrbuch"),
    pflegeTextListe(fall, "buchsuche", "faelle", "z. B. Anaphylaxie", "+ Suchwort")));

  /* Zusatzpunkte */
  const bogen = (PFLEGE.boegen || []).find(b => b.id === fall.bogen);
  const zusatz = fall.zusatzpunkte = fall.zusatzpunkte || [];
  const zBox = el("div", { class: "karte" },
    el("h2", {}, el("span", { class: "punkt" }), "Fallspezifische Zusatzpunkte"),
    el("p", { class: "klein", style: "margin:-8px 0 10px" },
      "Werden an einen Abschnitt des Bewertungsbogens angehängt und nur bei diesem Fall geprüft."));
  zusatz.forEach((z, zi) => {
    const items = z.items = z.items || [];
    const block = el("div", { class: "pflege-block" },
      el("div", { class: "pflege-zeile" },
        el("label", { class: "feld", style: "margin:0" }, "Abschnitt"),
        el("select", { onchange: e => { z.abschnitt = e.target.value; pflegeGeaendert("faelle"); } },
          (bogen ? bogen.abschnitte : []).map(a =>
            el("option", { value: a.id, selected: z.abschnitt === a.id }, a.titel))),
        el("button", { class: "knopf loeschen", onclick: () => {
          zusatz.splice(zi, 1); pflegeGeaendert("faelle"); ansichtPflege();
        }}, "Abschnitt entfernen")));
    items.forEach((it, ii) => block.appendChild(el("div", { class: "pflege-zeile" },
      el("input", { type: "text", value: it.t || "", placeholder: "Prüfpunkt",
        oninput: e => { it.t = e.target.value; pflegeGeaendert("faelle"); } }),
      el("label", { class: "schalter" },
        el("input", { type: "checkbox", checked: !!it.kritisch,
          onchange: e => { it.kritisch = e.target.checked || undefined; pflegeGeaendert("faelle"); } }),
        el("span", {}, "K.-o.-relevant")),
      el("button", { class: "knopf loeschen", onclick: () => {
        items.splice(ii, 1); pflegeGeaendert("faelle"); ansichtPflege();
      }}, "✕"))));
    block.appendChild(el("button", { class: "knopf", onclick: () => {
      items.push({ t: "" }); pflegeGeaendert("faelle"); ansichtPflege();
    }}, "+ Prüfpunkt"));
    zBox.appendChild(block);
  });
  zBox.appendChild(el("button", { class: "knopf", onclick: () => {
    zusatz.push({ abschnitt: (bogen && bogen.abschnitte[0] || {}).id, items: [{ t: "" }] });
    pflegeGeaendert("faelle"); ansichtPflege();
  }}, "+ Abschnitt mit Zusatzpunkten"));
  ziel.appendChild(zBox);

  ziel.appendChild(el("div", { class: "karte" },
    el("button", { class: "knopf loeschen", onclick: () => {
      const fragen = (PFLEGE.fragen.fragen || {})[fall.id] || [];
      if (!confirm("Fall „" + fall.nr + ". " + fall.titel + "“ löschen?"
          + (fragen.length ? "\n\nDie " + fragen.length + " zugehörigen Fragen bleiben erhalten "
            + "und werden unter „Daten prüfen“ als verwaist gemeldet." : ""))) return;
      faelle.splice(faelle.indexOf(fall), 1);
      PFLEGE_WAHL.fall = ""; pflegeGeaendert("faelle"); ansichtPflege();
    }}, "Diesen Fall löschen")));
}

/* -------------------------------------------------------------- Skills */
function pflegeReiterSkills(ziel) {
  const skills = PFLEGE.skills.skills = PFLEGE.skills.skills || [];
  if (!skills.some(x => x.id === PFLEGE_WAHL.skill)) PFLEGE_WAHL.skill = (skills[0] || {}).id || "";
  const sk = skills.find(x => x.id === PFLEGE_WAHL.skill);

  const wahl = el("select", { onchange: e => {
    if (!pflegeOffeneFrage()) { e.target.value = PFLEGE_WAHL.skill; return; }
    PFLEGE_WAHL.skill = e.target.value; ansichtPflege();
  }});
  const gruppen = {};
  skills.forEach(x => (gruppen[x.gruppe] = gruppen[x.gruppe] || []).push(x));
  Object.keys(gruppen).forEach(g => {
    const og = el("optgroup", { label: g });
    gruppen[g].forEach(x => og.appendChild(el("option",
      { value: x.id, selected: x.id === PFLEGE_WAHL.skill }, x.titel)));
    wahl.appendChild(og);
  });

  ziel.appendChild(el("div", { class: "karte" },
    el("h2", {}, el("span", { class: "punkt" }), "Skills"),
    el("div", { class: "raster z2" },
      el("div", {}, el("label", { class: "feld" }, "Skill auswählen"), wahl),
      el("div", { style: "display:flex;align-items:flex-end;gap:8px;flex-wrap:wrap" },
        el("button", { class: "knopf", onclick: () => {
          const kennungen = skills.map(x => x.id);
          let n = 1; while (kennungen.indexOf("S" + String(n).padStart(2, "0")) >= 0) n++;
          const neu = { id: "S" + String(n).padStart(2, "0"), titel: "Neuer Skill",
            gruppe: "Basismaßnahmen", saa_bpr: [], buchsuche: [], schritte: [""], kritisch: [] };
          skills.push(neu); PFLEGE_WAHL.skill = neu.id;
          pflegeGeaendert("skills"); ansichtPflege();
        }}, "+ Neuer Skill"),
        pflegeSpeicherLeiste("skills", () => PFLEGE.skills)))));

  if (!sk) return;
  const aendern = (schluessel, wert) => { sk[schluessel] = wert; pflegeGeaendert("skills"); };
  const gruppenNamen = Array.from(new Set(skills.map(x => x.gruppe)));
  const schritte = sk.schritte = sk.schritte || [];
  const kritisch = new Set(sk.kritisch || []);

  ziel.appendChild(el("div", { class: "karte" },
    el("h2", {}, el("span", { class: "punkt" }), sk.titel),
    el("div", { class: "raster z3" },
      el("div", {}, el("label", { class: "feld" }, "Kennung (unveränderlich)"),
        el("input", { type: "text", value: sk.id, disabled: true })),
      el("div", {}, el("label", { class: "feld" }, "Gruppe"),
        el("select", { onchange: e => { aendern("gruppe", e.target.value); ansichtPflege(); } },
          gruppenNamen.map(g => el("option", { value: g, selected: sk.gruppe === g }, g)))),
      el("div", {}, el("label", { class: "feld" }, "Übergreifende Punkte"),
        el("select", { onchange: e => {
            const v = e.target.value;
            aendern("uebergreifend", v === "ja" ? undefined : v === "nein" ? false : "ohne_doku");
          }},
          el("option", { value: "ja", selected: sk.uebergreifend === undefined || sk.uebergreifend === true },
            "vollständig anhängen"),
          el("option", { value: "ohne_doku", selected: sk.uebergreifend === "ohne_doku" },
            "ohne Dokumentation"),
          el("option", { value: "nein", selected: sk.uebergreifend === false },
            "nicht anhängen")))),
    el("div", { style: "margin-top:12px" },
      el("label", { class: "feld" }, "Titel"),
      el("input", { type: "text", value: sk.titel,
        oninput: e => aendern("titel", e.target.value) }))));

  const sBox = el("div", { class: "karte" },
    el("h2", {}, el("span", { class: "punkt" }), "Checkliste"),
    el("p", { class: "klein", style: "margin:-8px 0 10px" },
      "Die Reihenfolge entspricht der Prüfung. „K.-o.-relevant“ markiert den Punkt mit einem Stern."));
  schritte.forEach((t, i) => sBox.appendChild(el("div", { class: "pflege-zeile" },
    el("span", { class: "frage-nr" }, String(i + 1)),
    el("input", { type: "text", value: t, placeholder: "Arbeitsschritt",
      oninput: e => { schritte[i] = e.target.value; pflegeGeaendert("skills"); } }),
    el("label", { class: "schalter" },
      el("input", { type: "checkbox", checked: kritisch.has(i),
        onchange: e => {
          if (e.target.checked) kritisch.add(i); else kritisch.delete(i);
          sk.kritisch = Array.from(kritisch).sort((a, b) => a - b);
          pflegeGeaendert("skills");
        } }),
      el("span", {}, "K.-o.")),
    el("button", { class: "knopf", title: "nach oben", disabled: i === 0,
      onclick: () => {
        schritte.splice(i - 1, 0, schritte.splice(i, 1)[0]);
        sk.kritisch = Array.from(kritisch).map(x => x === i ? i - 1 : x === i - 1 ? i : x).sort((a, b) => a - b);
        pflegeGeaendert("skills"); ansichtPflege();
      }}, "↑"),
    el("button", { class: "knopf loeschen", title: "Schritt entfernen",
      onclick: () => {
        schritte.splice(i, 1);
        sk.kritisch = Array.from(kritisch).filter(x => x !== i).map(x => x > i ? x - 1 : x);
        pflegeGeaendert("skills"); ansichtPflege();
      }}, "✕"))));
  sBox.appendChild(el("button", { class: "knopf", onclick: () => {
    schritte.push(""); pflegeGeaendert("skills"); ansichtPflege();
  }}, "+ Arbeitsschritt"));
  ziel.appendChild(sBox);

  ziel.appendChild(el("div", { class: "karte" },
    el("h2", {}, el("span", { class: "punkt" }), "SAA/BPR-Seiten und Lehrbuch"),
    pflegeSeitenListe(sk, "saa_bpr", "skills"),
    el("label", { class: "feld", style: "margin-top:14px" }, "Suchwörter fürs Lehrbuch"),
    pflegeTextListe(sk, "buchsuche", "skills", "z. B. Venenpunktion", "+ Suchwort")));

  ziel.appendChild(el("div", { class: "karte" },
    el("button", { class: "knopf loeschen", onclick: () => {
      if (!confirm("Skill „" + sk.titel + "“ löschen?")) return;
      skills.splice(skills.indexOf(sk), 1);
      PFLEGE_WAHL.skill = ""; pflegeGeaendert("skills"); ansichtPflege();
    }}, "Diesen Skill löschen")));
}

/* ------------------------------------------------------- Einstellungen */
function pflegeReiterEinstellungen(ziel) {
  const e = PFLEGE.einstellungen;
  const b = e.bewertung = e.bewertung || {};
  const gs = b.gewicht_station = b.gewicht_station || {};
  const gi = b.gewicht_innerhalb = b.gewicht_innerhalb || {};
  const pr = e.protokoll = e.protokoll || {};
  const aendern = () => pflegeGeaendert("einstellungen");

  const text = (beschriftung, traeger, schluessel, hinweis) => el("div", {},
    el("label", { class: "feld" }, beschriftung),
    el("input", { type: "text", value: traeger[schluessel] || "",
      oninput: ev => { traeger[schluessel] = ev.target.value; aendern(); } }),
    hinweis ? el("p", { class: "klein" }, hinweis) : null);
  const zahl = (beschriftung, traeger, schluessel, nach) => el("div", {},
    el("label", { class: "feld" }, beschriftung),
    el("input", { type: "number", value: traeger[schluessel],
      oninput: ev => {
        traeger[schluessel] = ev.target.value === "" ? 0 : parseFloat(ev.target.value);
        aendern(); if (nach) nach();
      } }));

  ziel.appendChild(el("div", { class: "karte" },
    el("h2", {}, el("span", { class: "punkt" }), "Einstellungen"),
    el("p", { class: "klein", style: "margin:-8px 0 12px" },
      "Gilt ab der nächsten Berechnung – auch für eine bereits laufende Prüfung."),
    pflegeSpeicherLeiste("einstellungen", () => PFLEGE.einstellungen)));

  ziel.appendChild(el("div", { class: "karte" },
    el("h2", {}, el("span", { class: "punkt" }), "Schule und Lehrgang"),
    el("div", { class: "raster z2" },
      text("Schule", e, "schule"),
      text("Bezeichnung der Ausbildung", e, "lehrgangsbezeichnung"))));

  const summeStation = el("span", { class: "merker" });
  const summeInnen = el("span", { class: "merker" });
  const summenZeigen = () => {
    const s1 = (gs.haupt || 0) + (gs.skill || 0) + (gs.fachgespraech || 0);
    summeStation.textContent = "Summe " + s1 + " %";
    summeStation.className = "merker " + (Math.round(s1) === 100 ? "gut" : "schlecht");
    const s2 = (gi.checkliste || 0) + (gi.regler || 0);
    summeInnen.textContent = "Summe " + s2 + " %";
    summeInnen.className = "merker " + (Math.round(s2) === 100 ? "gut" : "schlecht");
  };

  ziel.appendChild(el("div", { class: "karte" },
    el("h2", {}, el("span", { class: "punkt" }), "Bewertung"),
    el("p", { class: "klein", style: "margin:-8px 0 10px" },
      "Ein Prüfungsteil setzt sich aus Hauptstation, Skill und Fachgespräch zusammen; "
      + "die drei Gewichte müssen zusammen 100 ergeben."),
    el("div", { class: "raster z4" },
      zahl("Hauptstation %", gs, "haupt", summenZeigen),
      zahl("Skill %", gs, "skill", summenZeigen),
      zahl("Fachgespräch %", gs, "fachgespraech", summenZeigen),
      el("div", {}, el("label", { class: "feld" }, "Kontrolle"), summeStation)),
    el("p", { class: "klein", style: "margin:14px 0 6px" },
      "Innerhalb einer Station: Checkliste gegen Gesamtbeurteilung."),
    el("div", { class: "raster z4" },
      zahl("Checkliste %", gi, "checkliste", summenZeigen),
      zahl("Gesamtbeurteilung %", gi, "regler", summenZeigen),
      el("div", {}, el("label", { class: "feld" }, "Kontrolle"), summeInnen),
      el("div", {})),
    el("div", { class: "raster z2", style: "margin-top:14px" },
      zahl("Bestehensgrenze %", b, "bestehensgrenze_prozent"),
      zahl("Zeitrahmen je Prüfungsteil (Minuten)", b, "max_minuten_pro_teil"))));
  summenZeigen();

  ziel.appendChild(el("div", { class: "karte" },
    el("h2", {}, el("span", { class: "punkt" }), "K.-o.-Kriterien der Abschlussseite"),
    el("p", { class: "klein", style: "margin:-8px 0 10px" },
      "Zusätzlich zu den Kriterien, die in den Bewertungsbögen stehen."),
    pflegeTextListe(e, "ko_kriterien", "einstellungen", "Kriterium", "+ Kriterium")));

  const p = e.pfade = e.pfade || {};
  ziel.appendChild(el("div", { class: "karte" },
    el("h2", {}, el("span", { class: "punkt" }), "Pfade"),
    el("p", { class: "klein", style: "margin:-8px 0 10px" },
      "Relative Pfade beziehen sich auf den Programmordner. Ob sie stimmen, "
      + "meldet „Daten prüfen“."),
    text("SAA und BPR (PDF)", p, "saa_bpr_pdf"),
    text("Lehrbuch (PDF)", p, "buch_pdf"),
    text("Ordner mit den Fallbeispielen", p, "fallbeispiele_ordner"),
    text("Archiv", p, "archiv_ordner"),
    text("Logo für die Kopfzeile", p, "logo")));

  ziel.appendChild(el("div", { class: "karte" },
    el("h2", {}, el("span", { class: "punkt" }), "Protokoll"),
    el("div", { class: "raster z2" },
      text("Titel", pr, "titel"),
      text("Zuständigkeit (Fußzeile)", pr, "zustaendig"),
      text("Urhebervermerk", pr, "urheber"),
      text("Erstellt von", pr, "erstellt_von"),
      text("Version", pr, "version"))));
}
