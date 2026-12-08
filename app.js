/* Prüfungstool RS – Oberfläche
   Eine Prüfung besteht aus mehreren Stationen, die nacheinander abgearbeitet werden:
   Reanimation → Skill → Fachgespräch → Fallbeispiel → Skill → Nachgespräch → Abschluss. */
"use strict";

let STAMM = null;
let S = null;            // wird unterhalb der Stationsdefinition gefüllt
const POOLS = {};
let SAA_SEITE = null;
let SAA_ZOOM = 150;
let FALL_DATEI = "";        // relativer Pfad der angezeigten Falldatei
let FALL_SEITE = 1;
let FALL_ZOOM = 150;
let RECHTS_ANSICHT = "fall";  // rechte Spalte: "fall" oder "saa"
let AKT_SPIEGEL = {};         // Kennung -> inhaltsgleiche Partnerpunkte
const IPAD = !!window.OFFLINE;  // Fassung ohne Programm im Hintergrund

/* Mögliche Stationen. Welche vorkommen, ergibt sich aus der Auswahl auf Seite 1. */
const STATIONEN = {
  rea:        { t: "Reanimation",              typ: "bogen", bogen: "reanimation", wahl: "rea_fall",   block: "rea",  rolle: "haupt" },
  rea_skill:  { t: "Skill Reanimation",        typ: "bogen", bogen: "skill",       wahl: "rea_skill",  block: "rea",  rolle: "skill" },
  rea_fg:     { t: "Fachgespräch Reanimation", typ: "fg",                          wahl: "rea_fall",   block: "rea",  rolle: "fachgespraech" },
  fall:       { t: "Fallbeispiel",             typ: "bogen", bogen: "abcde",       wahl: "fall",       block: "fall", rolle: "haupt" },
  fall_skill: { t: "Skill Fallbeispiel",       typ: "bogen", bogen: "skill",       wahl: "fall_skill", block: "fall", rolle: "skill" },
  fall_fg:    { t: "Nachgespräch",             typ: "fg",                          wahl: "fall",       block: "fall", rolle: "fachgespraech" }
};

function leereStation() {
  return { checkliste: {}, texte: {}, auswahl: {}, teile: {}, anmerkungen: {},
           abschnitte_aktiv: {}, regler: {}, zeiten: {}, ko: {}, stempel: {},
           nicht_bestanden: false, begruendung: "", rhythmus: "", notiz: "",
           zahlen: {}, doku_vollstaendig: "", doku_maengel: "",
           muendlich: { fragen: [], bewertung: {}, antwort: {}, notizen: {},
               aufgedeckt: {}, steller: {}, pruefer: [] } };
}

function leereUhr() {
  return { block: "", start: 0, ende: 0, pausiert: 0, pause_seit: 0, fertig: false };
}

function leerePruefung() {
  const st = {};
  Object.keys(STATIONEN).forEach(k => (st[k] = leereStation()));
  return {
    _id: "E" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
    _stand: Date.now(),
    schritt: 0,
    kopf: { pruefer: "", fachpruefer1: "", fachpruefer2: "",
            nachname: "", vorname: "", teamhelfer: "",
            lehrgang: "", lehrgang_frei: false, kennung: "",
            datum: new Date().toISOString().slice(0, 10) },
    wahl: { rea_fall: "", rea_skill: "", fall: "", fall_skill: "" },
    reihenfolge: "rea",      // "rea" = Reanimation zuerst, "fall" = Fallbeispiel zuerst
    uhr: leereUhr(),
    stationen: st,
    struktur_version: (typeof STAMM !== "undefined" && STAMM) ? STAMM.struktur_version : null,
    ko: {}, noten: {}, bemerkungen: "", saa_anhaengen: false, saa_anhang: []
  };
}

S = leerePruefung();

/* Eine geladene Prüfung übernehmen – aus dem Entwurf, aus dem Archiv oder
   beim Start. Fehlende Felder werden aus der leeren Prüfung ergänzt. */
function uebernehmePruefung(daten, meldung) {
  S = Object.assign(leerePruefung(), daten);
  S.noten = S.noten || {};
  S.ko = S.ko || {};
  S.wahl = Object.assign({ rea_fall: "", rea_skill: "", fall: "", fall_skill: "" }, S.wahl || {});
  S.reihenfolge = S.reihenfolge || "rea";
  S.uhr = S.uhr || leereUhr();
  S.stationen = S.stationen || {};
  Object.keys(STATIONEN).forEach(k => {
    S.stationen[k] = Object.assign(leereStation(), S.stationen[k] || {});
    S.stationen[k].muendlich = Object.assign({ fragen: [], bewertung: {}, notizen: {},
      aufgedeckt: {}, steller: {} }, S.stationen[k].muendlich || {});
  });
  Object.keys(POOLS).forEach(k => delete POOLS[k]);
  VERLAUF_KURS = null;
  merkeEntwurf();
  zeichneNavi();
  geheZu(S.schritt || 0);
  uhrZeichnen();
  if (meldung) toast(meldung, 6000);
}

/* ------------------------------------------------------------ Hilfsmittel */
const $ = (s, w = document) => w.querySelector(s);
const el = (tag, attr = {}, ...kinder) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attr)) {
    if (k === "class") n.className = v;
    else if (k === "html") n.innerHTML = v;
    else if (k.startsWith("on")) n.addEventListener(k.slice(2), v);
    else if (v !== null && v !== undefined && v !== false) n.setAttribute(k, v);
  }
  for (const kind of kinder.flat()) {
    if (kind === null || kind === undefined || kind === false) continue;
    n.appendChild(typeof kind === "string" ? document.createTextNode(kind) : kind);
  }
  return n;
};

function toast(text, dauer = 2600, aktion) {
  const t = $("#toast");
  t.innerHTML = "";
  t.appendChild(document.createTextNode(text));
  if (aktion) {
    t.appendChild(el("button", { class: "toast-knopf",
      onclick: () => { t.hidden = true; aktion.tun(); } }, aktion.t));
  }
  t.hidden = false;
  clearTimeout(toast._t);
  toast._t = setTimeout(() => (t.hidden = true), dauer);
}

/* Alle Anfragen laufen hier durch. Gibt es einen Offline-Unterbau (iPad-Fassung
   ohne Programm im Hintergrund), beantwortet der sie; sonst der Server. */
async function hole(pfad, optionen) {
  if (window.OFFLINE) return window.OFFLINE.anfrage(pfad, optionen);
  const a = await fetch(pfad, optionen);
  if (!a.ok) { let m = a.statusText; try { m = (await a.json()).fehler; } catch (e) {} throw new Error(m); }
  return a.json();
}
function sende(pfad, daten) {
  return hole(pfad, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify(daten)
  });
}

/* Doppelte Sicherung: der Server bekommt den Stand kurz verzögert, der
   Browserspeicher sofort. Stürzt der Browser ab oder bricht die Verbindung
   zum Server weg, ist der letzte Stand trotzdem da. */
const LOKAL_SCHLUESSEL = "pruefungstool_rs_entwurf";
let speicherTimer = null;
let lokalTimer = null;

function lokalSichern() {
  try { localStorage.setItem(LOKAL_SCHLUESSEL, JSON.stringify(S)); }
  catch (e) { /* Speicher voll oder gesperrt – der Server hat den Stand */ }
}

function lokalLesen() {
  try { return JSON.parse(localStorage.getItem(LOKAL_SCHLUESSEL) || "null"); }
  catch (e) { return null; }
}

function merkeEntwurf() {
  S._stand = Date.now();
  $("#speicher-status").textContent = "…";
  $("#speicher-status").classList.remove("gespeichert");
  clearTimeout(lokalTimer);
  lokalTimer = setTimeout(lokalSichern, 200);
  clearTimeout(speicherTimer);
  speicherTimer = setTimeout(async () => {
    try {
      await sende("/api/entwurf", S);
      lokalSichern();
      $("#speicher-status").textContent = "gesichert";
      $("#speicher-status").classList.add("gespeichert");
      verbindungMelden(true);
    } catch (e) {
      lokalSichern();
      $("#speicher-status").textContent = "nur im Browser gesichert";
      verbindungMelden(false);
    }
  }, 500);
}

/* Die Prüfung als Datei herunterladen – geht auch dann, wenn das Programm
   nicht mehr erreichbar ist, weil dafür kein Server gebraucht wird. */
function pruefungExportieren() {
  try {
    const k = S.kopf || {};
    const name = [(k.nachname || "Pruefung").toUpperCase(), k.vorname || "",
                  k.lehrgang || "", new Date().toISOString().slice(0, 10)]
      .filter(Boolean).join("_").replace(/[^\wäöüÄÖÜß.-]+/g, "_");
    const dateiname = name + "_Sicherung.json";
    dateiHerunterladen(new Blob([JSON.stringify(S, null, 1)],
      { type: "application/json" }), dateiname);
    toast("Sicherung gespeichert: " + dateiname, 5000);
  } catch (e) { alert("Sicherung fehlgeschlagen: " + e.message); }
}

/* Eine solche Sicherungsdatei wieder einlesen. */
function pruefungImportieren() {
  const feld = el("input", { type: "file", accept: ".json,application/json",
    style: "display:none",
    onchange: e => {
      const datei = e.target.files && e.target.files[0];
      if (!datei) return;
      const leser = new FileReader();
      leser.onload = () => {
        let daten;
        try { daten = JSON.parse(leser.result); }
        catch (err) { alert("Das ist keine gültige Sicherungsdatei."); return; }
        if (!daten || !daten.kopf || !daten.stationen) {
          alert("In dieser Datei steckt keine Prüfung.");
          return;
        }
        if (!confirm("Prüfung aus der Datei öffnen?\n\n"
            + ((daten.kopf.vorname || "") + " " + (daten.kopf.nachname || "")).trim()
            + "\n\nDie aktuelle Prüfung bleibt unter „Entwürfe“ erhalten.")) return;
        $("#modal").hidden = true;
        uebernehmePruefung(daten, "Prüfung aus der Sicherungsdatei geöffnet.");
      };
      leser.readAsText(datei);
      feld.remove();
    } });
  document.body.appendChild(feld);
  feld.click();
}

/* Sichtbare Warnung, wenn das Programm nicht mehr antwortet. */
let VERBINDUNG_OK = true;
function verbindungMelden(gut) {
  if (gut === VERBINDUNG_OK) return;
  VERBINDUNG_OK = gut;
  const leiste = $("#verbindung-weg");
  if (!leiste) return;
  if (gut) {
    leiste.hidden = true;
    leiste.innerHTML = "";
    toast("Verbindung zum Programm wieder da – alles gesichert.", 4000);
    return;
  }
  leiste.innerHTML = "";
  leiste.appendChild(el("strong", {}, "Keine Verbindung zum Programm."));
  leiste.appendChild(el("span", {},
    " Ihre Eingaben werden weiter im Browser gesichert, aber nicht mehr im Programm. "
    + "Dieses Fenster bitte offen lassen."));
  leiste.appendChild(el("button", { class: "knopf", onclick: pruefungExportieren },
    "Daten als Datei sichern"));
  leiste.appendChild(el("button", { class: "knopf", onclick: async () => {
    try { await sende("/api/entwurf", S); verbindungMelden(true); }
    catch (e) { toast("Das Programm antwortet weiterhin nicht.", 4000); }
  }}, "Erneut versuchen"));
  leiste.hidden = false;
}

window.addEventListener("beforeunload", lokalSichern);
document.addEventListener("visibilitychange", () => { if (document.hidden) lokalSichern(); });

function uhrzeitJetzt() {
  const d = new Date();
  return String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0");
}

function minutenZwischen(a, b) {
  if (!a || !b) return null;
  const [h1, m1] = a.split(":").map(Number);
  const [h2, m2] = b.split(":").map(Number);
  if ([h1, m1, h2, m2].some(isNaN)) return null;
  let d = (h2 * 60 + m2) - (h1 * 60 + m1);
  if (d < 0) d += 24 * 60;
  return d;
}

function dauerText(min) {
  if (min === null || min === undefined) return "–";
  if (min < 60) return min + " min";
  return Math.floor(min / 60) + " h " + String(min % 60).padStart(2, "0") + " min (" + min + " min)";
}

/* ------------------------------------------------------- Ablauf & Auswahl */
function ablauf() {
  const w = S.wahl;
  const rea = [], fall = [];
  if (w.rea_fall) rea.push("rea");
  if (w.rea_skill) rea.push("rea_skill");
  if (w.rea_fall || w.rea_skill) rea.push("rea_fg");
  if (w.fall) fall.push("fall");
  if (w.fall_skill) fall.push("fall_skill");
  if (w.fall || w.fall_skill) fall.push("fall_fg");
  // Welcher Prüfungsteil zuerst läuft, ist auf Seite 1 umstellbar. Der zuletzt
  // durchlaufene Teil bekommt automatisch „Ende der gesamten Prüfung“.
  return S.reihenfolge === "fall" ? fall.concat(rea) : rea.concat(fall);
}

/* Stationen eines Prüfungsteils in der Reihenfolge des Ablaufs */
function blockStationen(block) {
  return ablauf().filter(x => STATIONEN[x] && STATIONEN[x].block === block);
}
function ersteImBlock(id) {
  const l = blockStationen(STATIONEN[id].block);
  return l.length > 0 && l[0] === id;
}
function letzteImBlock(id) {
  const l = blockStationen(STATIONEN[id].block);
  return l.length > 0 && l[l.length - 1] === id;
}
function naechsteStation(id) {
  const folge = ablauf();
  const i = folge.indexOf(id);
  return i >= 0 && i < folge.length - 1 ? folge[i + 1] : null;
}

/* Reihenfolge der beiden Prüfungsteile tauschen. „Ende der gesamten Prüfung“
   wandert dabei auf die letzte Station der neuen Reihenfolge. */
function teileTauschen() {
  const altFolge = ablauf();
  const altLetzte = altFolge[altFolge.length - 1];
  let gesamtEnde = "";
  if (altLetzte) {
    gesamtEnde = S.stationen[altLetzte].zeiten["Ende der gesamten Prüfung"] || "";
    delete S.stationen[altLetzte].zeiten["Ende der gesamten Prüfung"];
  }
  S.reihenfolge = S.reihenfolge === "fall" ? "rea" : "fall";
  const neuFolge = ablauf();
  const neuLetzte = neuFolge[neuFolge.length - 1];
  if (gesamtEnde && neuLetzte) S.stationen[neuLetzte].zeiten["Ende der gesamten Prüfung"] = gesamtEnde;
  merkeEntwurf();
}

function ablaufBeschreibung() {
  return ablauf().map(id => {
    const def = STATIONEN[id];
    const e = { id: id, titel: def.t, block: def.block, typ: def.typ, rolle: def.rolle,
                bogen_id: def.typ === "bogen" ? def.bogen : null,
                untertitel: stationUntertitel(id),
                zeiten: zeitenVon(id) };
    if (def.typ === "bogen") {
      // Struktur mitgeben, damit das Protokoll ohne Nachschlagen erzeugt werden kann
      e.abschnitte = struktur(id);
      e.regler = (bogenVon(id).regler || []);
    }
    return e;
  });
}

function fallVon(id) { return STAMM.faelle.find(f => f.id === id) || null; }
function skillVon(id) { return STAMM.skills.find(s => s.id === id) || null; }

function stationUntertitel(id) {
  const def = STATIONEN[id];
  if (!def) return "";
  const wert = S.wahl[def.wahl];
  if (!wert) return "";
  const f = fallVon(wert); if (f) return f.nr + ". " + f.titel;
  const s = skillVon(wert); if (s) return s.titel;
  return "";
}

function quelleVon(id) {
  const def = STATIONEN[id];
  const direkt = S.wahl[def.wahl];
  if (direkt) return direkt;
  if (id === "rea_fg") return S.wahl.rea_skill || "";
  if (id === "fall_fg") return S.wahl.fall_skill || "";
  return "";
}

function bogenVon(id) {
  const def = STATIONEN[id];
  return STAMM.boegen.find(b => b.id === def.bogen) || STAMM.boegen[0];
}

/* Maßnahmen, die auf dem Zeitstrahl der Zusammenfassung auftauchen. Die
   Uhrzeit wird festgehalten, sobald der Punkt zum ersten Mal bewertet wird. */
const ZEITSTRAHL_PUNKTE = {
  reanimation: [
    { sid: "vitalcheck_1", t: "Atemkontrolle" },
    { sid: "hdm_0",        t: "Herzdruckmassage begonnen" },
    { sid: "defi_0",       t: "Defibrillator vorbereitet" },
    { sid: "analyse1_0",   t: "Defibrillation" },
    { sid: "beatmung_0",   t: "Atemweg gesichert (EGA)" },
    { sid: "beatmung_4",   t: "Kapnographie" }
  ],
  abcde: [
    { sid: "c_0",            t: "Blutungskontrolle" },
    { sid: "a_4",            t: "Beatmung" },
    { sid: "b_7",            t: "Sauerstoffgabe" },
    { sid: "c_kreislauf_4",  t: "Blutdruck gemessen" },
    { sid: "c_kreislauf_7",  t: "EKG 6-Kanal" },
    { sid: "c_kreislauf_8",  t: "EKG 12-Kanal" },
    { sid: "d_4",            t: "Blutzucker gemessen" }
  ]
};

/* Für diese Punkte wird beim Bewerten die Uhrzeit mitgeschrieben. */
function stempelPunkt(stationId, sid) {
  const def = STATIONEN[stationId];
  if (!def || def.typ !== "bogen") return null;
  const liste = ZEITSTRAHL_PUNKTE[def.bogen] || [];
  return liste.find(x => x.sid === sid) || null;
}

const UEBERGREIFEND = [
  { t: "Vorgehen laut erklärt / lautes Denken" },
  { t: "Hygienische Arbeitsweise durchgehend" },
  { t: "Patientensicherheit gewahrt", kritisch: true },
  { t: "Materialentsorgung korrekt" },
  { t: "Vollständige Dokumentation" }
];

function struktur(id) {
  const def = STATIONEN[id];
  const st = S.stationen[id];
  let abschnitte;

  if (def.bogen === "skill") {
    const sk = skillVon(S.wahl[def.wahl]);
    if (!sk) return [];
    const kritisch = new Set(sk.kritisch || []);
    abschnitte = [{ id: "skill", titel: sk.titel, farbe: "#1d4ed8",
      items: sk.schritte.map((t, i) => ({ t: t, kritisch: kritisch.has(i) })) }];
    // Der Übergreifend-Block lässt sich je Skill abschalten oder kürzen
    if (sk.uebergreifend !== false) {
      let items = UEBERGREIFEND;
      if (sk.uebergreifend === "ohne_doku") {
        items = items.filter(x => x.t !== "Vollständige Dokumentation");
      } else if (Array.isArray(sk.uebergreifend)) {
        items = sk.uebergreifend.map(t => (typeof t === "string" ? { t: t } : t));
      }
      abschnitte.push({ id: "skill_extra", titel: "Übergreifend", farbe: "#4f46e5", items: items });
    }
  } else {
    abschnitte = bogenVon(id).abschnitte.map(a => Object.assign({}, a, { items: a.items.slice() }));
    // Fallspezifische Zusatzpunkte anhängen
    const fall = fallVon(S.wahl[def.wahl]) || fallVon(quelleVon(id));
    (fall && fall.zusatzpunkte || []).forEach(z => {
      const ziel = abschnitte.find(a => a.id === z.abschnitt);
      if (ziel) z.items.forEach(it => ziel.items.push(Object.assign({ fallspezifisch: true }, it)));
    });
  }

  // Punkte, die nur bei schockbarem Rhythmus gelten, werden bei nicht schockbarem
  // Rhythmus nur ausgeblendet – die Nummerierung der Punkte bleibt dadurch stabil.
  if (st && st.rhythmus === "nicht_schockbar") {
    abschnitte = abschnitte.map(a => Object.assign({}, a, {
      items: a.items.map(it => (it.nur_schockbar ? Object.assign({}, it, { versteckt: true }) : it)) }));
  }
  return abschnitte;
}

function zeitenVon(id) {
  const def = STATIONEN[id];
  const liste = def.typ === "fg" ? ["Start", "Ende"] : (bogenVon(id).zeiten || ["Start", "Ende"]).slice();
  const folge = ablauf();
  if (folge.length && folge[folge.length - 1] === id) liste.push("Ende der gesamten Prüfung");
  return liste;
}

function saaQuellen(id) {
  const l = [];
  const def = STATIONEN[id];
  const f = fallVon(S.wahl[def.wahl]) || fallVon(quelleVon(id));
  const sk = skillVon(S.wahl[def.wahl]);
  if (f) (f.saa_bpr || []).forEach(x => l.push(x));
  if (sk) (sk.saa_bpr || []).forEach(x => { if (!l.some(y => y.s === x.s)) l.push(x); });
  if (!l.length) l.push({ t: "BPR Basismaßnahmen", s: 73 }, { t: "<c>ABCDE – Herangehensweise", s: 75 });
  return l;
}

function buchBegriffe(id) {
  const def = STATIONEN[id];
  const f = fallVon(S.wahl[def.wahl]) || fallVon(quelleVon(id));
  const sk = skillVon(S.wahl[def.wahl]);
  return [].concat((f && f.buchsuche) || [], (sk && sk.buchsuche) || []);
}

function alleSaaSeiten() {
  const seiten = [];
  ablauf().forEach(id => saaQuellen(id).forEach(q => { if (seiten.indexOf(q.s) < 0) seiten.push(q.s); }));
  return seiten;
}

/* --------------------------------------------------------------- Navigation */
function schritte() {
  return [{ id: "setup", t: "Prüfung anlegen" }]
    .concat(ablauf().map(id => ({ id: id, t: STATIONEN[id].t })))
    .concat([{ id: "abschluss", t: "Abschluss & PDF" }]);
}

/* Steht gerade ein Fachgespräch auf dem Bildschirm? Dann lassen sich Fragen
   aus der Datenbank direkt in dieses Gespräch übernehmen. */
function aktuellesFachgespraech() {
  const s = schritte()[S.schritt];
  return s && STATIONEN[s.id] && STATIONEN[s.id].typ === "fg" ? s.id : null;
}

function zeichneNavi() {
  const n = $("#navi"); n.innerHTML = "";
  const fg = aktuellesFachgespraech();
  const fragenKnopf = $("#btn-fragen");
  if (fragenKnopf) {
    fragenKnopf.textContent = fg ? "Fragen → Gespräch" : "Fragen";
    fragenKnopf.title = fg
      ? "Fragen-Datenbank – gefundene Frage mit einem Klick in dieses Gespräch übernehmen"
      : "Fragen-Datenbank durchsuchen";
  }
  const liste = schritte();
  liste.forEach((s, i) => {
    n.appendChild(el("button", {
      class: i === S.schritt ? "aktiv" : "",
      title: STATIONEN[s.id] ? stationUntertitel(s.id) : "",
      onclick: () => geheZu(i)
    }, el("span", { class: "nr" }, String(i)), s.t));
  });
}

/* Beim Verlassen einer Station bleiben keine Punkte offen: Was nicht bewertet
   wurde, gilt als „nicht erforderlich“. */
function offeneSchliessen(stationId) {
  const def = STATIONEN[stationId];
  if (!def || def.typ !== "bogen") return [];
  const st = S.stationen[stationId];
  const geschlossen = [];
  struktur(stationId).forEach(a => {
    if (a.optional && !st.abschnitte_aktiv[a.id]) return;
    a.items.forEach((it, i) => {
      if (it.versteckt) return;
      const typ = it.typ || "dreiweg";
      if (typ === "text" || typ === "jaNein") return;
      const sid = a.id + "_" + i;
      if (!st.checkliste[sid]) {
        st.checkliste[sid] = typ === "teilweise" ? "nicht" : "nicht_erforderlich";
        geschlossen.push(sid);
      }
    });
  });
  if (geschlossen.length) merkeEntwurf();
  return geschlossen;
}

function geheZu(i) {
  if (typeof PFLEGE_AKTIV !== "undefined" && PFLEGE_AKTIV) {
    if (!pflegeOffeneFrage()) return;
    PFLEGE_AKTIV = false; PFLEGE_OFFEN = {};
  }
  const liste = schritte();
  if (i > 0 && liste.length <= 2) {
    toast("Bitte zuerst auf Seite 1 mindestens ein Fallbeispiel oder einen Skill wählen.");
    i = 0;
  }
  const ziel = Math.max(0, Math.min(liste.length - 1, i));
  const vorher = liste[S.schritt];
  // Offene Punkte werden nur beim Weitergehen geschlossen – beim Zurückblättern
  // bleibt alles stehen, und rückgängig machen lässt es sich auch.
  if (vorher && STATIONEN[vorher.id] && ziel > S.schritt) {
    const offen = offeneSchliessen(vorher.id);
    if (offen.length) {
      const woher = vorher.id;
      toast(offen.length + " offene Punkte in „" + STATIONEN[woher].t
            + "“ wurden auf „nicht erforderlich“ gesetzt.", 7000,
        { t: "rückgängig", tun: () => {
            offen.forEach(sid => delete S.stationen[woher].checkliste[sid]);
            merkeEntwurf();
            toast("Die Punkte stehen wieder offen.");
            const jetzt = schritte()[S.schritt];
            if (jetzt && jetzt.id === woher) ansichtBogen(woher);
          } });
    }
  }
  S.schritt = ziel;
  zeichneNavi();
  const s = liste[S.schritt];
  if (s.id === "setup") ansichtSetup();
  else if (s.id === "abschluss") ansichtAbschluss();
  else if (STATIONEN[s.id].typ === "bogen") ansichtBogen(s.id);
  else ansichtFachgespraech(s.id);
  window.scrollTo(0, 0);
  merkeEntwurf();
}

function fussNavigation(aktuell) {
  const liste = schritte();
  const i = liste.findIndex(s => s.id === aktuell);
  const vor = liste[i - 1], nach = liste[i + 1];
  return el("div", { style: "display:flex;gap:10px;justify-content:space-between;margin-top:4px" },
    vor ? el("button", { class: "knopf", onclick: () => geheZu(i - 1) }, "← " + vor.t) : el("span", {}),
    nach ? el("button", { class: "knopf haupt gross", onclick: () => geheZu(i + 1) }, nach.t + " →") : el("span", {}));
}

/* --------------------------------------------------- 0) Prüfung anlegen */
function ansichtSetup() {
  const c = $("#inhalt"); c.innerHTML = "";

  /* Hinweis, wenn hinterlegte Quellen fehlen oder nur online liegen */
  const problem = (STAMM.quellen || []).filter(q => !q.vorhanden || !q.lokal);
  if (problem.length) {
    const box = el("div", { class: "karte warnung" },
      el("h2", {}, el("span", { class: "punkt warn" }), "Hinterlegte Dateien prüfen"));
    problem.forEach(q => {
      box.appendChild(el("div", { class: "quelle-zeile" },
        el("span", { class: "merker " + (q.vorhanden ? "warn" : "schlecht") },
          q.vorhanden ? "nur online" : "nicht gefunden"),
        el("div", {},
          el("strong", {}, q.name),
          el("div", { class: "pfad" }, q.pfad))));
    });
    box.appendChild(el("p", { class: "klein", style: "margin-top:10px" },
      problem.some(q => !q.vorhanden)
        ? "Fehlende Dateien bitte in einstellungen.json unter „pfade“ korrigieren. "
        : "" ,
      problem.some(q => q.vorhanden && !q.lokal)
        ? "Nur-Online-Dateien im Finder rechtsklicken → „Immer auf diesem Gerät behalten“."
        : ""));
    c.appendChild(box);
  }
  const reaFaelle = STAMM.faelle.filter(f => f.gruppe === "Reanimation");
  const restFaelle = STAMM.faelle.filter(f => f.gruppe !== "Reanimation");

  const fallWahl = (schluessel, liste, leerText, gruppiert) => {
    const sel = el("select", { onchange: e => {
      S.wahl[schluessel] = e.target.value; merkeEntwurf(); ansichtSetup(); zeichneNavi();
    }}, el("option", { value: "" }, leerText));
    if (gruppiert) {
      const g = {};
      liste.forEach(f => (g[f.gruppe] = g[f.gruppe] || []).push(f));
      Object.keys(g).forEach(name => {
        const og = el("optgroup", { label: name });
        g[name].forEach(f => og.appendChild(el("option",
          { value: f.id, selected: S.wahl[schluessel] === f.id }, f.nr + ". " + f.titel)));
        sel.appendChild(og);
      });
    } else {
      liste.forEach(f => sel.appendChild(el("option",
        { value: f.id, selected: S.wahl[schluessel] === f.id }, f.nr + ". " + f.titel)));
    }
    return sel;
  };

  const skillWahl = schluessel => {
    const sel = el("select", { onchange: e => {
      S.wahl[schluessel] = e.target.value; merkeEntwurf(); ansichtSetup(); zeichneNavi();
    }}, el("option", { value: "" }, "— kein Skill —"));
    const g = {};
    STAMM.skills.forEach(s => (g[s.gruppe] = g[s.gruppe] || []).push(s));
    Object.keys(g).forEach(name => {
      const og = el("optgroup", { label: name });
      g[name].forEach(s => og.appendChild(el("option",
        { value: s.id, selected: S.wahl[schluessel] === s.id }, s.titel)));
      sel.appendChild(og);
    });
    return sel;
  };

  const platz = block => (S.reihenfolge === "fall" ? (block === "fall" ? 1 : 2)
                                                  : (block === "rea" ? 1 : 2));

  c.appendChild(el("div", { class: "karte" },
    el("h2", {}, el("span", { class: "punkt" }), "Teil " + platz("rea") + " – Reanimation"),
    el("div", { class: "raster z2" },
      el("div", {}, el("label", { class: "feld" }, "Reanimations-Fallbeispiel"),
        fallWahl("rea_fall", reaFaelle, "— kein Reanimationsfall —", false)),
      el("div", {}, el("label", { class: "feld" }, "Skill zur Reanimation"), skillWahl("rea_skill")))));

  c.appendChild(el("div", { class: "karte" },
    el("h2", {}, el("span", { class: "punkt" }), "Teil " + platz("fall") + " – Fallbeispiel"),
    el("div", { class: "raster z2" },
      el("div", {}, el("label", { class: "feld" }, "Fallbeispiel"),
        fallWahl("fall", restFaelle, "— kein Fallbeispiel —", true)),
      el("div", {}, el("label", { class: "feld" }, "Skill zum Fallbeispiel"), skillWahl("fall_skill")))));

  const ersterTeil = S.reihenfolge === "fall" ? "Fallbeispiel" : "Reanimation";
  const zweiterTeil = S.reihenfolge === "fall" ? "Reanimation" : "Fallbeispiel";
  c.appendChild(el("div", { class: "karte" },
    el("h2", {}, el("span", { class: "punkt" }), "Reihenfolge der Prüfungsteile"),
    el("p", { class: "klein", style: "margin:-6px 0 12px" },
      "Der zuletzt durchlaufene Teil bekommt automatisch das Feld „Ende der gesamten Prüfung“ – "
      + "bei getauschter Reihenfolge endet die Prüfung also mit " + zweiterTeil + "."),
    el("div", { class: "reihenfolge" },
      el("span", { class: "teilchip" }, "1. " + ersterTeil,
        el("span", { class: "klein" }, "mit Skill und Fachgespräch")),
      el("span", { class: "pfeil" }, "→"),
      el("span", { class: "teilchip" }, "2. " + zweiterTeil,
        el("span", { class: "klein" }, "endet mit „Ende der gesamten Prüfung“")),
      el("button", { class: "knopf", title: "Reanimation und Fallbeispiel tauschen",
        onclick: () => { teileTauschen(); ansichtSetup(); zeichneNavi(); } }, "⇅ Teile tauschen"))));

  const folge = ablaufBeschreibung();
  c.appendChild(el("div", { class: "karte" },
    el("h2", {}, el("span", { class: "punkt" }), "Ablauf der Prüfung"),
    folge.length
      ? el("ol", { class: "ablauf" }, folge.map(a =>
          el("li", {}, el("strong", {}, a.titel),
            a.untertitel ? el("span", { class: "klein" }, " – " + a.untertitel) : null)))
      : el("div", { class: "leer" }, "Noch nichts gewählt. Reanimation, Fallbeispiel und Skills sind einzeln kombinierbar."),
    folge.length
      ? el("p", { class: "klein", style: "margin-top:8px" },
          "Die Stationen werden in dieser Reihenfolge durchlaufen; nicht Gewähltes entfällt. "
          + "Aus „Start“ und „Ende“ jeder Station werden die Dauern berechnet – je Station, je Prüfungsteil und gesamt.")
      : null));

  const feld = (beschriftung, schluessel, typ, vorschlaege) => {
    const listenId = vorschlaege ? "liste_" + schluessel : null;
    return el("div", {},
      el("label", { class: "feld" }, beschriftung),
      el("input", { type: typ || "text", value: S.kopf[schluessel] || "",
        list: listenId,
        oninput: e => { S.kopf[schluessel] = e.target.value; merkeEntwurf(); } }),
      vorschlaege && vorschlaege.length
        ? el("datalist", { id: listenId }, vorschlaege.map(n => el("option", { value: n })))
        : null);
  };
  const gemerkt = STAMM.pruefer || { vorsitz: [], fachpruefer: [] };

  /* Lehrgang: Auswahl aus der Kursliste oder eigene Bezeichnung */
  const kurse = STAMM.kurse || [];
  const bekannt = kurse.some(x => x.name === S.kopf.lehrgang);
  const frei = !!S.kopf.lehrgang_frei || (!!S.kopf.lehrgang && !bekannt);
  const kursFeld = el("input", { type: "text", placeholder: "eigene Bezeichnung …",
    value: S.kopf.lehrgang || "",
    oninput: e => { S.kopf.lehrgang = e.target.value; merkeEntwurf(); },
    onchange: e => kursMerken(e.target.value) });
  const kursWahl = el("select", { onchange: e => {
      if (e.target.value === "__frei__") { S.kopf.lehrgang_frei = true; S.kopf.lehrgang = ""; }
      else { S.kopf.lehrgang_frei = false; S.kopf.lehrgang = e.target.value; }
      merkeEntwurf(); ansichtSetup();
    }},
    el("option", { value: "" }, "— Lehrgang wählen —"),
    kurse.map(x => el("option", { value: x.name, selected: !frei && S.kopf.lehrgang === x.name },
      x.name + (x.start ? "  (" + x.start.split("-").reverse().join(".") + " – "
        + (x.ende || "").split("-").reverse().join(".") + ")" : ""))),
    el("option", { value: "__frei__", selected: frei }, "andere Bezeichnung eintragen …"));

  const hinweisKurs = frei ? el("p", { class: "klein", style: "margin-top:6px" },
    "Die Bezeichnung wird dauerhaft in die Liste aufgenommen, sobald das Feld verlassen wird.") : null;

  c.appendChild(el("div", { class: "karte" },
    el("h2", {}, el("span", { class: "punkt" }), "Prüfungskommission"),
    el("p", { class: "klein", style: "margin:-6px 0 12px" },
      "Prüfungsvorsitzende:r ist zugleich die Person, die dieses Protokoll erstellt und am Ende unterschreibt."),
    el("div", { class: "raster z3" },
      feld("Prüfungsvorsitzende:r", "pruefer", "text", gemerkt.vorsitz),
      feld("Fachprüfer:in 1", "fachpruefer1", "text", gemerkt.fachpruefer),
      feld("Fachprüfer:in 2", "fachpruefer2", "text", gemerkt.fachpruefer)),
    (gemerkt.vorsitz || []).length || (gemerkt.fachpruefer || []).length
      ? el("p", { class: "klein", style: "margin-top:8px" },
          "Zuletzt verwendete Namen stehen als Vorschlag im Feld zur Verfügung.")
      : null));

  c.appendChild(el("div", { class: "karte" },
    el("h2", {}, el("span", { class: "punkt" }), "Prüflinge & Lehrgang"),
    el("div", { class: "raster z4" },
      feld("Teamführer:in – Nachname", "nachname"),
      feld("Teamführer:in – Vorname", "vorname"),
      feld("Teamhelfer:in", "teamhelfer"),
      feld("Datum", "datum", "date")),
    el("div", { class: "raster z2", style: "margin-top:12px" },
      el("div", {}, el("label", { class: "feld" }, "Lehrgang"),
        kursWahl, frei ? el("div", { style: "margin-top:8px" }, kursFeld, hinweisKurs) : null),
      feld("Prüfungs-Nr. / Kennung", "kennung")),
    el("p", { class: "klein", style: "margin-top:10px" },
      "Das Protokoll wird als " +
      ((S.kopf.nachname || "NACHNAME").toUpperCase() + "_" + (S.kopf.vorname || "Vorname") +
       "_" + (S.kopf.lehrgang || "Lehrgang")).replace(/[^\wäöüÄÖÜß_.-]/g, "-") +
      ".pdf abgelegt – im Archiv unter Lehrgang und Datum.")));

  const notenSetup = notenKarte("setup");
  if (notenSetup) c.appendChild(notenSetup);

  (IPAD ? [] : [["rea_fall", "Reanimationsfall"], ["fall", "Fallbeispiel"]]).forEach(paar => {
    const schluessel = paar[0], label = paar[1];
    const fid = S.wahl[schluessel];
    if (!fid) return;
    const box = el("div", { class: "karte" },
      el("h2", {}, el("span", { class: "punkt" }), "Unterlagen – " + label),
      el("div", { class: "leer" }, "wird geladen …"));
    c.appendChild(box);
    hole("/api/falldateien?id=" + fid).then(d => {
      box.innerHTML = "";
      box.appendChild(el("h2", {}, el("span", { class: "punkt" }), "Unterlagen – " + label));
      const nurFall = d.dateien.filter(f => f.endung === ".pdf" && !/^EKG/i.test(f.name));
      const zeigen = nurFall.length ? nurFall : d.dateien.filter(f => f.endung === ".pdf");
      if (!zeigen.length) {
        box.appendChild(el("div", { class: "leer" }, "Kein PDF zum Fall gefunden. Pfad in einstellungen.json prüfen."));
        return;
      }
      const t = el("table", { class: "liste" },
        el("tr", {}, el("th", {}, "Datei"), el("th", {}, "Status"), el("th", {}, "")));
      zeigen.forEach(f => {
        const offline = !f.lokal_verfuegbar;
        t.appendChild(el("tr", {},
          el("td", {}, f.name),
          el("td", {}, el("span", { class: "merker " + (offline ? "warn" : "gut") },
            offline ? "nur online (OneDrive)" : "lokal verfügbar")),
          el("td", {}, el("button", { class: "knopf",
            onclick: () => window.open("/pdf/fall?p=" + encodeURIComponent(f.pfad), "_blank") }, "Öffnen"))));
      });
      box.appendChild(t);
      if (zeigen.some(f => !f.lokal_verfuegbar)) {
        box.appendChild(el("p", { class: "klein", style: "margin-top:10px" },
          "Hinweis: Im Finder auf den Ordner rechtsklicken → „Immer auf diesem Gerät behalten“, damit die Dateien auch offline funktionieren."));
      }
    }).catch(e => { box.innerHTML = ""; box.appendChild(el("div", { class: "leer" }, "Fehler: " + e.message)); });
  });

  c.appendChild(el("div", { style: "display:flex;gap:10px;justify-content:flex-end" },
    el("button", { class: "knopf", onclick: () => {
      if (confirm("Neu beginnen?\n\nDie aktuelle Prüfung bleibt unter „Entwürfe“ "
          + "gespeichert und lässt sich jederzeit wieder öffnen.")) {
        uebernehmePruefung(leerePruefung(), "Neue Prüfung begonnen.");
      }
    }}, "Neu beginnen"),
    ablauf().length
      ? el("button", { class: "knopf haupt gross", onclick: async () => {
          await kursMerken(S.kopf.lehrgang);
          geheZu(1);
        }}, "Prüfung starten: " + schritte()[1].t + " →")
      : null));
}

/* Eine von Hand eingetragene Lehrgangsbezeichnung dauerhaft in die Liste
   aufnehmen – ohne die Seite neu zu zeichnen, damit die Eingabe nicht
   unter den Händen wegspringt. */
async function kursMerken(name) {
  name = (name || "").trim();
  if (!name) return;
  const bekannt = (STAMM.kurse || []).some(k =>
    (k.name || "").trim().toLowerCase() === name.toLowerCase());
  if (bekannt) return;
  try {
    const a = await sende("/api/kurs-merken", { name: name });
    STAMM.kurse = a.kurse || STAMM.kurse;
    toast("Lehrgang „" + name + "“ steht künftig in der Liste.");
  } catch (e) {
    toast("Lehrgang konnte nicht gespeichert werden: " + e.message, 5000);
  }
}

/* Notizen, die sich durch die ganze Prüfung ziehen: dasselbe Feld in jeder
   Station, am Ende in der Zusammenfassung und im Protokoll. Unabhängig von
   den Anmerkungen der einzelnen Abschnitte. */
function notizKarte() {
  return el("div", { class: "karte notiz-gesamt" },
    el("h2", {}, el("span", { class: "punkt" }), "Notizen zur gesamten Prüfung",
      el("span", { class: "zaehler" }, "steht in jeder Station und im Protokoll")),
    el("textarea", {
      placeholder: "Was Ihnen über die ganze Prüfung hinweg auffällt …",
      oninput: e => {
        S.bemerkungen = e.target.value;
        merkeEntwurf();
        document.querySelectorAll(".karte.notiz-gesamt textarea").forEach(x => {
          if (x !== e.target) x.value = e.target.value;
        });
      } }, S.bemerkungen || ""));
}

/* ------------------------------------------------------- Station: Bogen */
/* Inhaltsgleiche Punkte eines Bogens: Kennung -> Partnerkennungen.
   Aus 'spiegel' in boegen.json, ausgewertet in beide Richtungen. */
function spiegelKarte(stationId) {
  const karte = {};
  const fuegeEin = (a, b) => {
    if (a === b) return;
    karte[a] = karte[a] || [];
    if (karte[a].indexOf(b) < 0) karte[a].push(b);
  };
  struktur(stationId).forEach(a => a.items.forEach((it, i) => {
    const eigen = a.id + "_" + i;
    [].concat(it.spiegel || []).forEach(ziel => { fuegeEin(eigen, ziel); fuegeEin(ziel, eigen); });
  }));
  return karte;
}

function ansichtBogen(id) {
  const c = $("#inhalt"); c.innerHTML = "";
  const st = S.stationen[id];
  const bogen = bogenVon(id);
  const abschnitte = struktur(id);
  AKT_SPIEGEL = spiegelKarte(id);

  const links = el("div", { class: "spalte" });
  const rechts = el("div", { class: "spalte" }, rechteSpalte(id));

  const startOben = startKarteOben(id);
  if (startOben) links.appendChild(startOben);

  links.appendChild(el("div", { class: "karte" },
    el("h2", {}, el("span", { class: "punkt" }), STATIONEN[id].t),
    el("p", { class: "klein", style: "margin:-8px 0 10px" }, stationUntertitel(id) || bogen.untertitel),
    el("div", { class: "tastatur-hilfe" },
      el("span", {}, el("kbd", {}, "↑"), " ", el("kbd", {}, "↓"), " Zeile wechseln"),
      el("span", {}, el("kbd", {}, "1"), " korrekt"),
      el("span", {}, el("kbd", {}, "2"), " teilweise"),
      el("span", {}, el("kbd", {}, "3"), " fehlerhaft"),
      el("span", {}, el("kbd", {}, "4"), " nicht erforderlich"))));

  links.appendChild(notizKarte());

  /* Reanimation: zuerst festlegen, ob der Rhythmus schockbar ist */
  if (bogen.rhythmusfrage) {
    const waehle = wert => {
      st.rhythmus = wert;
      if (wert === "nicht_schockbar") {
        // Bewertungen zu Schockpunkten verwerfen, damit sie nicht mitzählen
        bogen.abschnitte.forEach(a => a.items.forEach((it, i) => {
          if (it.nur_schockbar) delete st.checkliste[a.id + "_" + i];
        }));
      }
      merkeEntwurf(); ansichtBogen(id);
    };
    links.appendChild(el("div", { class: "karte rhythmus" },
      el("h2", {}, el("span", { class: "punkt" }), "Rhythmus im Fallbeispiel"),
      el("p", { class: "klein", style: "margin:-8px 0 10px" },
        "Bei nicht schockbarem Rhythmus entfallen alle Prüfpunkte rund um die Defibrillation."),
      el("div", { class: "wahl breit" },
        el("button", { class: st.rhythmus === "schockbar" ? "an" : "",
          "data-w": "korrekt", onclick: () => waehle("schockbar") }, "schockbar (VF / pVT)"),
        el("button", { class: st.rhythmus === "nicht_schockbar" ? "an" : "",
          "data-w": "nicht_erforderlich", onclick: () => waehle("nicht_schockbar") },
          "nicht schockbar (Asystolie / PEA)"))));
  }

  if (!abschnitte.length) {
    links.appendChild(el("div", { class: "karte" }, el("div", { class: "leer" },
      "Für diese Station ist keine Checkliste hinterlegt.")));
  }
  abschnitte.forEach(a => links.appendChild(abschnittBauen(id, a)));
  links.appendChild(zeitKarte(id));

  if ((bogen.regler || []).length) {
    const offenZaehler = el("span", { class: "zaehler" });
    const reglerBox = el("div", { class: "karte" },
      el("h2", {}, el("span", { class: "punkt" }), "Gesamtbeurteilung (0–10)", offenZaehler));
    const handRegler = bogen.regler.filter(r => !r.automatisch);
    const autoAnzeigen = [];

    // Ein nie angefasster Regler zählt nicht mit – das muss man auch sehen.
    const zaehlerZeigen = () => {
      const offen = handRegler.filter(r => typeof st.regler[r.id] !== "number").length;
      offenZaehler.textContent = offen
        ? offen + " von " + handRegler.length + " noch nicht bewertet"
        : "alle " + handRegler.length + " bewertet";
      offenZaehler.className = "zaehler" + (offen ? " offen" : " fertig");
    };

    const autoBerechnen = () => {
      const werte = handRegler.map(r => st.regler[r.id]).filter(v => typeof v === "number");
      if (!werte.length) {
        bogen.regler.filter(r => r.automatisch).forEach(r => { delete st.regler[r.id]; });
        autoAnzeigen.forEach(f => f(null));
        return;
      }
      const gerundet = Math.round(werte.reduce((a, b) => a + b, 0) / werte.length * 10) / 10;
      bogen.regler.filter(r => r.automatisch).forEach(r => { st.regler[r.id] = gerundet; });
      autoAnzeigen.forEach(f => f(gerundet));
    };

    bogen.regler.forEach(r => {
      if (r.automatisch) {
        const wert = el("div", { class: "regler-wert" }, "–");
        const balken = el("div", { class: "auto-balken" }, el("span", {}));
        autoAnzeigen.push(v => {
          if (v === null) {
            wert.textContent = "–"; wert.className = "regler-wert offen";
            balken.firstChild.style.width = "0%";
            return;
          }
          wert.textContent = v.toFixed(1).replace(".", ",");
          wert.className = "regler-wert " + (v >= 8 ? "gut" : v >= 5 ? "mittel" : "schlecht");
          balken.firstChild.style.width = (v * 10) + "%";
        });
        reglerBox.appendChild(el("div", { class: "regler-zeile automatisch" },
          el("span", { class: "name" }, r.t,
            el("span", { class: "klein" }, " – Durchschnitt der bewerteten Regler darüber")),
          balken, wert));
        return;
      }
      const gesetzt = () => typeof st.regler[r.id] === "number";
      const wert = el("div", { class: "regler-wert" });
      const schieber = el("input", { type: "range", min: "0", max: "10", step: "1",
        value: gesetzt() ? st.regler[r.id] : 7,
        oninput: e => {
          st.regler[r.id] = +e.target.value;
          faerben(); autoBerechnen(); zaehlerZeigen(); merkeEntwurf();
        } });
      const zeile = el("div", { class: "regler-zeile" },
        el("span", { class: "name" }, r.t), schieber, wert);
      const faerben = () => {
        if (!gesetzt()) {
          wert.textContent = "–";
          wert.className = "regler-wert offen";
          wert.title = "noch nicht bewertet – zählt nicht mit";
          zeile.classList.add("unbewertet");
          return;
        }
        const v = st.regler[r.id];
        wert.textContent = String(v);
        wert.className = "regler-wert " + (v >= 8 ? "gut" : v >= 5 ? "mittel" : "schlecht");
        wert.title = "";
        zeile.classList.remove("unbewertet");
      };
      faerben();
      reglerBox.appendChild(zeile);
    });
    autoBerechnen();
    zaehlerZeigen();
    reglerBox.appendChild(el("p", { class: "klein" },
      "Nicht angefasste Regler bleiben unbewertet und fließen nicht in die Wertung ein."));
    links.appendChild(reglerBox);
  }

  /* K.-o.-Kriterien dieser Station. Über Bestehen oder Nichtbestehen des
     ganzen Prüfungsteils wird am Ende im Gespräch entschieden – an einer
     Stelle statt an dreien. */
  const koListe = bogen.ko_kriterien || [];
  if (koListe.length) {
    const abschlussBox = el("div", { class: "karte" },
      el("h2", {}, el("span", { class: "punkt" }), "K.-o.-Kriterien dieser Station"));
    abschlussBox.appendChild(el("p", { class: "klein", style: "margin:-6px 0 6px" },
      "Ein Kreuz führt unabhängig von der Punktzahl zum Nichtbestehen der gesamten Prüfung."));
    const liste = el("div", { class: "ko-liste" });
    koListe.forEach(k => liste.appendChild(el("label", {},
      el("input", { type: "checkbox", checked: !!st.ko[k],
        onchange: e => { st.ko[k] = e.target.checked; merkeEntwurf(); ansichtBogen(id); } }),
      el("span", {}, k))));
    abschlussBox.appendChild(liste);
    links.appendChild(abschlussBox);
  }

  links.appendChild(fussNavigation(id));
  c.appendChild(el("div", { class: "arbeit" }, links, rechts));
  tastaturAktivieren();
}

/* Das Ende einer Station ist zugleich der Start der nächsten – über alle
   Stationen hinweg, in der Reihenfolge des Ablaufs. */
function zeitketteNachziehen(stationId) {
  const ziel = naechsteStation(stationId);
  const ende = S.stationen[stationId].zeiten["Ende"];
  if (!ziel || !ende) return null;
  if (S.stationen[ziel].zeiten["Start"] === ende) return null;
  S.stationen[ziel].zeiten["Start"] = ende;
  merkeEntwurf();
  return ziel;
}

/* Eine Zeit setzen: Kette weiterziehen und die Uhr im Kopf steuern. */
function zeitSetzen(stationId, name, wert, ohneMeldung) {
  const st = S.stationen[stationId];
  const block = STATIONEN[stationId].block;
  st.zeiten[name] = wert;
  if (wert && name === "Start" && ersteImBlock(stationId)) uhrStarten(block, wert);
  if (wert && name === "Ende") {
    const ziel = zeitketteNachziehen(stationId);
    if (ziel && !ohneMeldung) {
      toast("„" + STATIONEN[ziel].t + "“ läuft ab " + wert + ".", 3500);
    }
    if (letzteImBlock(stationId)) uhrStoppen(block, wert);
  }
  if (wert && name === "Ende der gesamten Prüfung") uhrStoppen(block, wert);
  merkeEntwurf();
  uhrZeichnen();
}

/* ------------------------------------------------------- Uhr im Kopf */
const UHR_NAME = { rea: "Reanimation", fall: "Fallbeispiel" };
const UHR_KURZ = { rea: "Rea", fall: "Fall" };

/* Uhrzeit HH:MM in einen Zeitpunkt umrechnen – so stimmt die Messung auch,
   wenn die Zeit von Hand eingetragen oder die Seite neu geladen wurde. */
function zeitpunktAus(hhmm) {
  const teile = String(hhmm || "").split(":");
  const h = parseInt(teile[0], 10), m = parseInt(teile[1], 10);
  if (isNaN(h) || isNaN(m)) return Date.now();
  const d = new Date(); d.setHours(h, m, 0, 0);
  let ms = d.getTime();
  if (ms > Date.now() + 120000) ms -= 24 * 60 * 60 * 1000;   // über Mitternacht
  return ms;
}

function uhrDaten() {
  if (!S.uhr) S.uhr = leereUhr();
  return S.uhr;
}

function uhrStarten(block, uhrzeit) {
  const u = uhrDaten();
  if (u.block === block && u.start) {
    // Die Messung läuft schon: eine korrigierte Startzeit wird übernommen,
    // damit Uhr und eingetragene Zeit zusammenpassen.
    const neu = zeitpunktAus(uhrzeit);
    if (neu !== u.start) {
      u.start = neu;
      uhrZeichnen(); merkeEntwurf();
    }
    return;
  }
  S.uhr = { block: block, start: zeitpunktAus(uhrzeit), ende: 0,
            pausiert: 0, pause_seit: 0, fertig: false };
  uhrZeichnen(); merkeEntwurf();
}

function uhrStoppen(block, uhrzeit) {
  const u = uhrDaten();
  if (!u.start || u.fertig || (block && u.block !== block)) return;
  if (u.pause_seit) { u.pausiert += Date.now() - u.pause_seit; u.pause_seit = 0; }
  const ende = zeitpunktAus(uhrzeit);
  u.ende = ende > u.start ? ende : Date.now();
  u.fertig = true;
  uhrZeichnen(); merkeEntwurf();
}

function uhrKnopf() {
  const u = uhrDaten();
  if (!u.start) return;
  if (u.fertig) {                       // erneut messen
    uhrNeustart();
    return;
  }
  if (u.pause_seit) {                   // fortsetzen
    u.pausiert += Date.now() - u.pause_seit;
    u.pause_seit = 0;
  } else {                              // anhalten
    u.pause_seit = Date.now();
  }
  uhrZeichnen(); merkeEntwurf();
}

/* Messung dieses Prüfungsteils von vorn beginnen – die eingetragenen Zeiten
   bleiben unberührt, es wird nur die Uhr zurückgesetzt. */
function uhrNeustart() {
  const u = uhrDaten();
  if (!u.block) return;
  if (!u.fertig && !confirm("Die Messung für „" + (UHR_NAME[u.block] || u.block)
      + "“ neu beginnen?\n\nDie eingetragenen Uhrzeiten bleiben unverändert.")) return;
  S.uhr = { block: u.block, start: Date.now(), ende: 0, pausiert: 0, pause_seit: 0, fertig: false };
  uhrZeichnen(); merkeEntwurf();
  toast("Messung für „" + (UHR_NAME[u.block] || u.block) + "“ neu gestartet.");
}

function uhrMillisekunden() {
  const u = uhrDaten();
  if (!u.block || !u.start) return 0;
  const bis = u.fertig ? (u.ende || Date.now()) : (u.pause_seit || Date.now());
  return Math.max(0, bis - u.start - (u.pausiert || 0));
}

function uhrText(sek) {
  const zwei = n => String(n).padStart(2, "0");
  if (sek >= 3600) return Math.floor(sek / 3600) + ":" + zwei(Math.floor(sek % 3600 / 60)) + ":" + zwei(sek % 60);
  return zwei(Math.floor(sek / 60)) + ":" + zwei(sek % 60);
}

function uhrZeichnen() {
  const kasten = $("#uhr");
  if (!kasten) return;
  const schwebend = $("#uhr-schwebend");
  const u = uhrDaten();
  if (!u.block || !u.start) {
    kasten.hidden = true;
    if (schwebend) schwebend.hidden = true;
    return;
  }
  kasten.hidden = false;
  const sek = Math.floor(uhrMillisekunden() / 1000);
  const grenze = ((STAMM && STAMM.einstellungen.bewertung) || {}).max_minuten_pro_teil || 45;
  const ueber = sek > grenze * 60;
  const zustand = u.fertig ? "fertig" : u.pause_seit ? "pause" : "laeuft";
  const zeit = uhrText(sek);
  $("#uhr-zeit").textContent = zeit;
  $("#uhr-teil").textContent = UHR_KURZ[u.block] || "";
  kasten.className = "uhr " + zustand + (ueber ? " ueber" : "");
  kasten.title = (UHR_NAME[u.block] || "") + " – " +
    (u.fertig ? "beendet" : u.pause_seit ? "angehalten" : "läuft") +
    " (Zeitrahmen " + grenze + " min)";
  const knopf = $("#uhr-pause");
  knopf.textContent = u.fertig ? "▶" : u.pause_seit ? "▶" : "❚❚";
  knopf.title = u.fertig ? "Messung wieder aufnehmen"
              : u.pause_seit ? "Messung fortsetzen" : "Messung anhalten";

  // Kleine Uhr, sobald die Kopfzeile nach oben weggescrollt ist
  if (schwebend) {
    const weg = window.scrollY > 70;
    schwebend.hidden = !weg;
    schwebend.className = "uhr uhr-schwebend " + zustand + (ueber ? " ueber" : "");
    schwebend.title = kasten.title;
    $("#uhr2-zeit").textContent = zeit;
    $("#uhr2-teil").textContent = UHR_KURZ[u.block] || "";
  }
}

/* Der Start eines Prüfungsteils steht ganz oben in der Station – er wird
   leicht übersehen, und er setzt zugleich die Uhr im Kopf in Gang. */
function startKarteOben(id) {
  if (!ersteImBlock(id)) return null;
  const st = S.stationen[id];
  const name = UHR_NAME[STATIONEN[id].block] || STATIONEN[id].t;
  const gesetzt = !!st.zeiten["Start"];
  const feld = el("input", { type: "time", value: st.zeiten["Start"] || "",
    title: "Startzeit – eine Korrektur zieht die Uhr oben rechts mit",
    oninput: e => zeitSetzen(id, "Start", e.target.value),
    onchange: () => ansichtBogen(id) });
  return el("div", { class: "karte start-oben" + (gesetzt ? " gesetzt" : "") },
    el("span", { class: "start-text" },
      gesetzt ? name + " läuft seit" : "Start " + name),
    feld,
    el("button", { class: "knopf" + (gesetzt ? "" : " haupt gross"),
      onclick: () => { zeitSetzen(id, "Start", uhrzeitJetzt()); ansichtBogen(id); } },
      gesetzt ? "auf jetzt setzen" : "jetzt starten"),
    el("span", { class: "klein" },
      gesetzt ? "Eine Korrektur hier zieht die Uhr oben rechts mit."
              : "Setzt zugleich die Uhr oben rechts in Gang."));
}

function zeitKarte(id) {
  const st = S.stationen[id];
  const box = el("div", { class: "karte" }, el("h2", {}, el("span", { class: "punkt" }), "Zeiten"));
  const dauer = el("p", { class: "klein" });
  const aktualisieren = () => {
    const m = minutenZwischen(st.zeiten["Start"], st.zeiten["Ende"]);
    dauer.textContent = m === null ? "Dauer wird berechnet, sobald Start und Ende gesetzt sind."
                                   : "Dauer dieser Station: " + dauerText(m);
  };
  const startOben = ersteImBlock(id);
  if (startOben) {
    box.appendChild(el("p", { class: "klein", style: "margin:-6px 0 8px" },
      "Die Startzeit steht oben am Anfang dieser Station."));
  }
  zeitenVon(id).forEach(name => {
    if (startOben && name === "Start") return;      // steht oben
    const uebernehmen = wert => {
      zeitSetzen(id, name, wert);
      aktualisieren();
    };
    const inp = el("input", { type: "time", value: st.zeiten[name] || "",
      oninput: e => uebernehmen(e.target.value) });
    box.appendChild(el("div", { class: "zeit-zeile" + (name.indexOf("Ende der") === 0 ? " hervor" : "") },
      el("span", { class: "name" }, name), inp,
      el("button", { class: "knopf", onclick: () => {
        inp.value = uhrzeitJetzt(); uebernehmen(inp.value);
      }}, "jetzt")));
  });
  aktualisieren();
  box.appendChild(dauer);
  const folgt = naechsteStation(id);
  box.appendChild(el("p", { class: "klein" },
    folgt ? "„Ende“ startet zugleich „" + STATIONEN[folgt].t + "“."
          : "Mit „Ende“ ist die Prüfung abgeschlossen."));
  return box;
}

/* ------------------------------------------------------- Abschnitte bauen */
function abschnittBauen(stationId, a) {
  const st = S.stationen[stationId];
  const optional = !!a.optional;
  const aktiv = () => !optional || !!st.abschnitte_aktiv[a.id];

  const koerper = el("div", { class: "abschnitt-koerper" });
  const zaehler = el("span", { class: "zaehler" });
  const sichtbare = a.items
    .map((it, i) => ({ it: it, i: i }))
    .filter(x => !x.it.versteckt);

  const aktualisieren = () => {
    if (!aktiv()) { zaehler.textContent = "nicht aktiviert"; return; }
    const gesetzt = sichtbare.filter(x => {
      const sid = a.id + "_" + x.i;
      return st.checkliste[sid] || st.texte[sid] || st.auswahl[sid];
    }).length;
    zaehler.textContent = gesetzt + "/" + sichtbare.length;
  };

  /* Setzt einen Wert, zieht inhaltsgleiche Punkte nach und füllt Zeitfelder.
     Rückgabe: true, wenn dabei eine Zeit gesetzt wurde (dann neu zeichnen). */
  const setzeWert = (sid, wert, item) => {
    if (wert) st.checkliste[sid] = wert; else delete st.checkliste[sid];
    // Inhaltsgleiche Punkte werden in beide Richtungen mitbewertet
    (AKT_SPIEGEL[sid] || []).forEach(partner => {
      if (wert) st.checkliste[partner] = wert; else delete st.checkliste[partner];
    });
    // Maßnahmen bekommen beim ersten Bewerten ihre Uhrzeit
    if (stempelPunkt(stationId, sid)) {
      st.stempel = st.stempel || {};
      const durchgefuehrt = ["korrekt", "teilweise", "fehlerhaft", "vollstaendig"].indexOf(wert) >= 0;
      if (durchgefuehrt && !st.stempel[sid]) st.stempel[sid] = uhrzeitJetzt();
      else if (!durchgefuehrt) delete st.stempel[sid];
      const merker = document.querySelector('[data-stempel="' + sid + '"]');
      if (merker) {
        merker.hidden = !st.stempel[sid];
        merker.textContent = st.stempel[sid] ? "⏱ " + st.stempel[sid] : "⏱";
      }
    }
    // Punkte, deren Fehlen für sich genommen ein K.-o.-Kriterium erfüllt
    if (item && item.ko_bei_fehler) {
      const kriterium = item.ko_bei_fehler;
      if (wert === "fehlerhaft" && !st.ko[kriterium]) {
        st.ko[kriterium] = true;
        toast("K.-o.-Kriterium gesetzt: " + kriterium, 6000,
          { t: "doch nicht", tun: () => {
              st.ko[kriterium] = false; merkeEntwurf(); ansichtBogen(stationId);
            } });
      } else if (wert !== "fehlerhaft" && st.ko[kriterium]) {
        st.ko[kriterium] = false;
      }
    }
    // Punkte wie „Übergabe“ oder „Notarzt nachgefordert“ tragen die Uhrzeit ein
    let zeitGesetzt = false;
    if (item && item.zeit && wert === "korrekt" && !st.zeiten[item.zeit]) {
      zeitSetzen(stationId, item.zeit, uhrzeitJetzt(), true);
      toast("Zeit „" + item.zeit + "“ auf " + st.zeiten[item.zeit] + " gesetzt.");
      zeitGesetzt = true;
    }
    merkeEntwurf();
    return zeitGesetzt;
  };

  const wahlKnoepfe = (sid, typ, item) => {
    let wahlen;
    if (typ === "jaNein") wahlen = [["ja", "ja"], ["nein", "nein"]];
    else if (typ === "teilweise") wahlen = [["vollstaendig", "vollständig"],
                                            ["teilweise", "teilweise"],
                                            ["nicht", "nicht erhoben"]];
    else wahlen = [["korrekt", "✓"], ["teilweise", "◐"],
                   ["fehlerhaft", "✗"], ["nicht_erforderlich", "–"]];
    return el("div", { class: "wahl" + (typ === "teilweise" ? " breit" : "") },
      wahlen.map(paar =>
        el("button", { "data-w": paar[0], class: st.checkliste[sid] === paar[0] ? "an" : "",
          onclick: e => {
            const zeitGesetzt = setzeWert(sid, st.checkliste[sid] === paar[0] ? undefined : paar[0], item);
            Array.prototype.forEach.call(e.target.parentNode.children, b =>
              b.classList.toggle("an", b.dataset.w === st.checkliste[sid]));
            const zeile = e.target.closest(".zeile");
            const zusatz = zeile && zeile.querySelector(".zusatzfeld");
            if (zusatz) zusatz.hidden = st.checkliste[sid] !== "korrekt";
            if (zeitGesetzt || (item && item.ko_bei_fehler)) { ansichtBogen(stationId); return; }
            if ((AKT_SPIEGEL[sid] || []).length) { aktualisieren(); ansichtBogen(stationId); return; }
            if (typ === "teilweise") { ansichtBogen(stationId); return; }
            aktualisieren();
          }}, paar[1])));
  };

  sichtbare.forEach(x => {
    const it = x.it, i = x.i;
    const sid = a.id + "_" + i;
    const typ = it.typ || "dreiweg";
    const titel = el("span", { class: "titel" },
      it.t,
      it.kritisch ? el("span", { class: "stern", title: "K.-o.-relevanter Punkt" }, " *") : null,
      it.fallspezifisch ? el("span", { class: "merker gut klein-merker" }, "fallspezifisch") : null,
      stempelPunkt(stationId, sid) ? el("span", {
        class: "merker klein-merker stempel", "data-stempel": sid,
        hidden: !(st.stempel || {})[sid],
        title: "Uhrzeit der Maßnahme – Klick setzt sie auf jetzt, Doppelklick löscht sie",
        onclick: e => {
          e.stopPropagation();
          st.stempel = st.stempel || {};
          st.stempel[sid] = uhrzeitJetzt();
          e.target.textContent = "⏱ " + st.stempel[sid];
          e.target.hidden = false;
          merkeEntwurf();
        },
        ondblclick: e => {
          e.stopPropagation();
          delete st.stempel[sid]; e.target.hidden = true; merkeEntwurf();
        } }, (st.stempel || {})[sid] ? "⏱ " + st.stempel[sid] : "⏱") : null,
      it.ko_bei_fehler ? el("span", { class: "merker schlecht klein-merker",
        title: "Als „fehlerhaft“ bewertet, setzt dieser Punkt das K.-o.-Kriterium: "
               + it.ko_bei_fehler }, "K.-o. bei fehlerhaft") : null,
      (AKT_SPIEGEL[sid] || []).length
        ? el("span", { class: "spiegel-hinweis",
            title: "inhaltsgleicher Punkt – wird automatisch mitbewertet" }, " ⇅") : null);

    let zeile;
    if (typ === "text") {
      zeile = el("div", { class: "zeile", "data-sid": sid, tabindex: "-1" }, titel,
        el("input", { class: "textfeld", type: "text", placeholder: "Eintrag …",
          value: st.texte[sid] || "",
          oninput: e => { st.texte[sid] = e.target.value; aktualisieren(); merkeEntwurf(); } }));
    } else if (typ === "dreiweg_text") {
      const feld = el("input", { class: "textfeld zusatzfeld", type: "text", placeholder: "Befund …",
        hidden: st.checkliste[sid] !== "korrekt", value: st.texte[sid] || "",
        oninput: e => { st.texte[sid] = e.target.value; aktualisieren(); merkeEntwurf(); } });
      zeile = el("div", { class: "zeile", "data-sid": sid, tabindex: "-1" },
        titel, feld, wahlKnoepfe(sid, "dreiweg", it));
    } else if (typ === "dreiweg_auswahl") {
      const auswahl = el("select", { class: "textfeld auswahlfeld",
        onchange: e => { st.auswahl[sid] = e.target.value; aktualisieren(); merkeEntwurf(); } },
        (it.optionen || []).map(o =>
          el("option", { value: o, selected: (st.auswahl[sid] || "") === o }, o)));
      const zz = it.zusatz_zahl;
      const zahlfeld = zz ? el("span", { class: "zahlfeld" },
        el("input", { type: "number", min: zz.min, max: zz.max, step: zz.schritt || 1,
          value: st.zahlen[sid] === undefined ? "" : st.zahlen[sid],
          oninput: e => { st.zahlen[sid] = e.target.value; merkeEntwurf(); } }),
        el("span", { class: "einheit" }, zz.beschriftung || "")) : null;
      zeile = el("div", { class: "zeile", "data-sid": sid, tabindex: "-1" },
        titel, auswahl, zahlfeld, wahlKnoepfe(sid, "dreiweg", it));
    } else if (typ === "teilweise") {
      zeile = el("div", { class: "zeile zeile-breit", "data-sid": sid, tabindex: "-1" },
        el("div", { class: "zeile-kopf" }, titel, wahlKnoepfe(sid, "teilweise", it)));
      if (st.checkliste[sid] === "teilweise") {
        if (!st.teile[sid]) st.teile[sid] = {};
        zeile.appendChild(el("div", { class: "teile" },
          el("span", { class: "klein" }, "erhoben:"),
          (it.teile || []).map(teil =>
            el("button", {
              class: "teil" + (st.teile[sid][teil.k] ? " an" : ""),
              title: teil.t,
              onclick: e => {
                st.teile[sid][teil.k] = !st.teile[sid][teil.k];
                e.target.classList.toggle("an", st.teile[sid][teil.k]);
                merkeEntwurf();
              }}, teil.k))));
      }
    } else {
      zeile = el("div", { class: "zeile" + (it.kritisch ? " kritisch" : ""),
        "data-sid": sid, tabindex: "-1" }, titel, wahlKnoepfe(sid, typ, it));
    }
    koerper.appendChild(zeile);
  });

  /* Anmerkungsfeld für den Abschnitt */
  koerper.appendChild(el("div", { class: "anmerkung" },
    el("input", { type: "text", placeholder: "Anmerkung zu diesem Abschnitt …",
      value: st.anmerkungen[a.id] || "",
      oninput: e => { st.anmerkungen[a.id] = e.target.value; merkeEntwurf(); } })));

  aktualisieren();

  const schnell = el("span", { class: "schnell" },
    el("button", { title: "Alle Punkte dieses Abschnitts auf korrekt setzen",
      onclick: e => {
        e.stopPropagation();
        sichtbare.forEach(x => {
          const t = x.it.typ || "dreiweg";
          if (t === "text" || t === "jaNein") return;
          const sid = a.id + "_" + x.i;
          setzeWert(sid, t === "teilweise" ? "vollstaendig" : "korrekt", x.it);
        });
        ansichtBogen(stationId);
      }}, "alle ✓"),
    el("button", { title: "Bewertungen dieses Abschnitts löschen",
      onclick: e => {
        e.stopPropagation();
        sichtbare.forEach(x => setzeWert(a.id + "_" + x.i, undefined, x.it));
        ansichtBogen(stationId);
      }}, "leeren"));

  const schalter = optional ? el("label", { class: "schalter", onclick: e => e.stopPropagation() },
    el("input", { type: "checkbox", checked: aktiv(),
      onchange: e => {
        st.abschnitte_aktiv[a.id] = e.target.checked;
        if (!e.target.checked) a.items.forEach((_, i) => delete st.checkliste[a.id + "_" + i]);
        merkeEntwurf(); ansichtBogen(stationId);
      } }),
    el("span", {}, "bei Bedarf")) : null;

  const kopf = el("div", { class: "abschnitt-kopf" },
    el("span", { class: "balken", style: "background:" + (a.farbe || "#64748b") }),
    el("h3", {}, a.titel), zaehler, schalter, aktiv() ? schnell : null);

  const box = el("div", { class: "abschnitt" + (aktiv() ? "" : " inaktiv") }, kopf, aktiv() ? koerper : null);
  kopf.addEventListener("click", () => { if (aktiv()) box.classList.toggle("zu"); });
  if (a.hinweis && aktiv()) koerper.appendChild(el("p", { class: "klein", style: "padding:6px 12px" }, a.hinweis));
  return box;
}

function tastaturAktivieren() {
  document.onkeydown = ev => {
    if (["INPUT", "TEXTAREA", "SELECT"].indexOf(ev.target.tagName) >= 0) return;
    const zeilen = Array.prototype.slice.call(document.querySelectorAll(".zeile"));
    if (!zeilen.length) return;
    let idx = zeilen.findIndex(z => z.classList.contains("markiert"));
    if (ev.key === "ArrowDown" || ev.key === "j") { idx = Math.min(zeilen.length - 1, idx + 1); ev.preventDefault(); }
    else if (ev.key === "ArrowUp" || ev.key === "k") { idx = Math.max(0, idx <= 0 ? 0 : idx - 1); ev.preventDefault(); }
    else if (["1", "2", "3", "4"].indexOf(ev.key) >= 0 && idx >= 0) {
      const knoepfe = zeilen[idx].querySelectorAll(".wahl button");
      const b = knoepfe[+ev.key - 1];
      if (b) b.click();
      const naechste = Math.min(zeilen.length - 1, idx + 1);
      zeilen.forEach(z => z.classList.remove("markiert"));
      zeilen[naechste].classList.add("markiert");
      zeilen[naechste].scrollIntoView({ block: "center", behavior: "smooth" });
      return;
    } else return;
    zeilen.forEach(z => z.classList.remove("markiert"));
    if (idx >= 0) { zeilen[idx].classList.add("markiert"); zeilen[idx].scrollIntoView({ block: "center", behavior: "smooth" }); }
  };
}

/* Bildadressen: am Mac vom Programm, auf dem iPad aus der Datei selbst. */
function bildSaa(seite, dpi) {
  return IPAD ? window.OFFLINE.bild("saa", seite) : "/bild/saa?s=" + seite + "&dpi=" + dpi;
}
function bildBuch(seite, dpi) {
  return IPAD ? "" : "/bild/buch?s=" + seite + "&dpi=" + dpi;
}
function bildFall(pfad, seite, dpi) {
  return IPAD ? window.OFFLINE.bild("fall", pfad, seite)
              : "/bild/fall?p=" + encodeURIComponent(pfad) + "&s=" + seite + "&dpi=" + dpi;
}

/* Eine Datei im Browser herunterladen – ohne Programm im Hintergrund. */
function dateiHerunterladen(blob, name) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
}

/* ------------------------------------------- Rechte Spalte: Fall & SAA */

/* Das Fallbeispiel des Prüfungsteils – gilt auch für die Skill-Station. */
function fallImBlock(stationId) {
  const def = STATIONEN[stationId];
  if (!def) return null;
  if (def.block === "rea") return fallVon(S.wahl.rea_fall);
  if (def.block === "fall") return fallVon(S.wahl.fall);
  return null;
}

/* Ohne Server lassen sich die großen PDFs nicht anzeigen. Stattdessen stehen
   hier die Fundstellen, die man im geteilten Bildschirm nachschlagen kann. */
function nachschlagenKarte(stationId) {
  const quellen = saaQuellen(stationId);
  const begriffe = buchBegriffe(stationId);
  const fall = fallImBlock(stationId);
  const box = el("div", { class: "karte" },
    el("h2", {}, el("span", { class: "punkt" }), "Nachschlagen"),
    el("p", { class: "klein", style: "margin:-8px 0 10px" },
      "Diese Fassung zeigt keine PDFs. Die Unterlagen lassen sich im geteilten "
      + "Bildschirm daneben öffnen – die Fundstellen stehen hier."));
  if (fall) {
    box.appendChild(el("p", { class: "feld" }, "Fallbeispiel"));
    box.appendChild(el("div", { class: "nachschlag-zeile" },
      el("strong", {}, fall.nr + ". " + fall.titel)));
    if (fall.ordner) {
      box.appendChild(el("div", { class: "nachschlag-zeile klein" }, fall.ordner));
    }
  }
  box.appendChild(el("p", { class: "feld", style: "margin-top:12px" }, "SAA & BPR 2025"));
  quellen.forEach(q => box.appendChild(el("div", { class: "nachschlag-zeile" },
    el("span", {}, q.t), el("strong", {}, "S. " + q.s))));
  if (begriffe.length) {
    box.appendChild(el("p", { class: "feld", style: "margin-top:12px" },
      "Im Lehrbuch nachschlagen"));
    begriffe.forEach(b => box.appendChild(el("div", { class: "nachschlag-zeile" }, b)));
  }
  return box;
}

function rechteSpalte(stationId) {
  if (IPAD && !window.OFFLINE.unterlagen) {
    const halter = el("div", { class: "klebrig" });
    halter.appendChild(nachschlagenKarte(stationId));
    return halter;
  }
  const fall = fallImBlock(stationId);
  if (!fall) RECHTS_ANSICHT = "saa";
  const halter = el("div", { class: "klebrig" });
  const zeichne = () => {
    halter.innerHTML = "";
    const umschalter = el("div", { class: "rechts-umschalter" });
    if (fall) {
      umschalter.appendChild(el("button", {
        class: RECHTS_ANSICHT === "fall" ? "aktiv" : "",
        onclick: () => { RECHTS_ANSICHT = "fall"; zeichne(); } }, "Fallbeispiel"));
    }
    umschalter.appendChild(el("button", {
      class: RECHTS_ANSICHT === "saa" ? "aktiv" : "",
      onclick: () => { RECHTS_ANSICHT = "saa"; zeichne(); } }, "SAA & BPR · Lehrbuch"));
    halter.appendChild(umschalter);
    halter.appendChild(RECHTS_ANSICHT === "fall" && fall ? fallPanel(fall) : saaPanel(stationId));
  };
  zeichne();
  return halter;
}

/* Fallbeschreibung, EKG und weitere Unterlagen des Falls – wie die SAA-Seiten
   als Bild gerendert, damit kein PDF-Plugin nötig ist. */
function fallPanel(fall) {
  const kopf = () => el("h2", {}, el("span", { class: "punkt" }),
    "Fallbeispiel " + fall.nr + ". " + fall.titel);
  const box = el("div", { class: "karte fallakte" }, kopf(),
    el("div", { class: "leer" }, "Unterlagen werden geladen …"));

  hole("/api/falldateien?id=" + encodeURIComponent(fall.id)).then(d => {
    const anzeigbar = (d.dateien || []).filter(f =>
      [".pdf", ".jpg", ".jpeg", ".png"].indexOf(f.endung) >= 0);
    box.innerHTML = "";
    box.appendChild(kopf());
    if (!anzeigbar.length) {
      box.appendChild(el("div", { class: "leer" },
        "Keine Unterlagen gefunden. Pfad in einstellungen.json unter „fallbeispiele_ordner“ prüfen."));
      return;
    }
    if (!anzeigbar.some(f => f.pfad === FALL_DATEI)) { FALL_DATEI = anzeigbar[0].pfad; FALL_SEITE = 1; }

    const inhalt = el("div", {});
    const zeichne = () => {
      inhalt.innerHTML = "";
      const datei = anzeigbar.find(f => f.pfad === FALL_DATEI) || anzeigbar[0];
      const adresse = encodeURIComponent(datei.pfad);

      const reiter = el("div", { class: "tabs" }, anzeigbar.map(f =>
        el("button", { class: f.pfad === FALL_DATEI ? "aktiv" : "", title: f.name,
          onclick: () => { FALL_DATEI = f.pfad; FALL_SEITE = 1; zeichne(); } }, f.art || f.name)));
      inhalt.appendChild(reiter);

      if (!datei.lokal_verfuegbar) {
        inhalt.appendChild(el("p", { class: "klein" },
          "Diese Datei liegt nur online in OneDrive. Im Finder rechtsklicken → „Immer auf diesem Gerät behalten“."));
      }

      if (datei.endung === ".pdf") {
        const seiten = datei.seiten || 1;
        if (FALL_SEITE > seiten) FALL_SEITE = 1;
        const bild = el("img", { class: "seiten-bild",
          src: bildFall(datei.pfad, FALL_SEITE, FALL_ZOOM), alt: datei.name });
        if (IPAD) bild.style.width = FALL_ZOOM + "%";
        const anzeige = el("span", { class: "klein" }, "Seite " + FALL_SEITE + " von " + seiten);
        const blaettern = richtung => {
          FALL_SEITE = Math.min(seiten, Math.max(1, FALL_SEITE + richtung));
          bild.src = bildFall(datei.pfad, FALL_SEITE, FALL_ZOOM);
          anzeige.textContent = "Seite " + FALL_SEITE + " von " + seiten;
        };
        const zoomen = schritt => {
          FALL_ZOOM = Math.min(300, Math.max(90, FALL_ZOOM + schritt));
          if (IPAD) bild.style.width = FALL_ZOOM + "%";
          else bild.src = bildFall(datei.pfad, FALL_SEITE, FALL_ZOOM);
        };
        inhalt.appendChild(el("div", { class: "blaettern" },
          el("button", { class: "knopf", title: "vorherige Seite", onclick: () => blaettern(-1) }, "‹"),
          anzeige,
          el("button", { class: "knopf", title: "nächste Seite", onclick: () => blaettern(1) }, "›"),
          el("span", { style: "flex:1" }),
          el("button", { class: "knopf", title: "kleiner", onclick: () => zoomen(-30) }, "−"),
          el("button", { class: "knopf", title: "größer", onclick: () => zoomen(30) }, "+"),
          IPAD ? null : el("button", { class: "knopf",
            title: "Vollständiges PDF in einem neuen Reiter öffnen",
            onclick: () => window.open("/pdf/fall?p=" + adresse, "_blank") }, "ganzes PDF")));
        inhalt.appendChild(el("div", { class: "fall-rahmen" }, bild));
      } else {
        inhalt.appendChild(el("div", { class: "blaettern" },
          el("span", { class: "klein" }, datei.name),
          el("span", { style: "flex:1" }),
          IPAD ? null : el("button", { class: "knopf",
            onclick: () => window.open("/pdf/fall?p=" + adresse, "_blank") }, "einzeln öffnen")));
        inhalt.appendChild(el("div", { class: "fall-rahmen" },
          el("img", { class: "seiten-bild",
            src: IPAD ? bildFall(datei.pfad, 1, FALL_ZOOM) : "/pdf/fall?p=" + adresse,
            alt: datei.name })));
      }
    };
    zeichne();
    box.appendChild(inhalt);
  }).catch(e => {
    box.innerHTML = "";
    box.appendChild(kopf());
    box.appendChild(el("div", { class: "leer" }, "Unterlagen nicht lesbar: " + e.message));
  });

  return box;
}

function saaPanel(stationId) {
  const quellen = saaQuellen(stationId);
  if (SAA_SEITE === null || !quellen.some(q => q.s === SAA_SEITE)) SAA_SEITE = quellen[0] && quellen[0].s;

  const bild = el("img", { class: "seiten-bild", src: bildSaa(SAA_SEITE, SAA_ZOOM),
    alt: "SAA/BPR-Seite" });
  if (IPAD) bild.style.width = SAA_ZOOM + "%";
  const seitenAnzeige = el("span", { class: "klein" }, "Seite " + SAA_SEITE);
  const zeige = s => {
    SAA_SEITE = s;
    bild.src = bildSaa(s, SAA_ZOOM);
    seitenAnzeige.textContent = "Seite " + s;
    Array.prototype.forEach.call(tabs.children, b => b.classList.toggle("aktiv", +b.dataset.s === s));
  };
  const tabs = el("div", { class: "tabs" }, quellen.map(q =>
    el("button", { "data-s": q.s, class: q.s === SAA_SEITE ? "aktiv" : "", onclick: () => zeige(q.s) },
      q.t + " (S. " + q.s + ")")));

  const steuerung = el("div", { class: "blaettern" },
    el("button", { class: "knopf", title: "vorherige Seite", onclick: () => zeige(Math.max(1, SAA_SEITE - 1)) }, "‹"),
    seitenAnzeige,
    el("button", { class: "knopf", title: "nächste Seite", onclick: () => zeige(SAA_SEITE + 1) }, "›"),
    el("span", { style: "flex:1" }),
    el("button", { class: "knopf", title: "kleiner", onclick: () => {
      SAA_ZOOM = Math.max(90, SAA_ZOOM - 30);
      if (IPAD) bild.style.width = SAA_ZOOM + "%"; else bild.src = bildSaa(SAA_SEITE, SAA_ZOOM); }}, "−"),
    el("button", { class: "knopf", title: "größer", onclick: () => {
      SAA_ZOOM = Math.min(300, SAA_ZOOM + 30);
      if (IPAD) bild.style.width = SAA_ZOOM + "%"; else bild.src = bildSaa(SAA_SEITE, SAA_ZOOM); }}, "+"),
    IPAD ? null : el("button", { class: "knopf", onclick: () =>
      window.open("/pdf/saa?s=" + SAA_SEITE + "," + (SAA_SEITE + 1), "_blank") }, "als PDF öffnen"));

  return el("div", { class: "karte" },
    el("h2", {}, el("span", { class: "punkt" }), "SAA & BPR 2025"),
    STAMM.saa_verfuegbar ? tabs : null,
    STAMM.saa_verfuegbar ? steuerung : null,
    STAMM.saa_verfuegbar ? el("div", { class: "bild-rahmen" }, bild)
      : el("div", { class: "leer" }, "SAA/BPR-PDF nicht gefunden. Pfad in einstellungen.json prüfen."),
    el("div", { style: "margin-top:12px" }, buchSuche(stationId)));
}

function buchSuche(stationId) {
  const begriffe = buchBegriffe(stationId);
  const eingabe = el("input", { type: "text", placeholder: "Im Lehrbuch suchen …", value: begriffe[0] || "" });
  const ergebnis = el("div", { class: "treffer", hidden: true });
  const anzeige = el("div", { hidden: true });

  const zeigeBuchseite = seite => {
    anzeige.hidden = false; anzeige.innerHTML = "";
    anzeige.appendChild(el("div", { class: "blaettern" },
      el("button", { class: "knopf", onclick: () => zeigeBuchseite(Math.max(1, seite - 1)) }, "‹"),
      el("span", { class: "klein" }, "Lehrbuch, PDF-Seite " + seite),
      el("button", { class: "knopf", onclick: () => zeigeBuchseite(seite + 1) }, "›"),
      el("span", { style: "flex:1" }),
      el("button", { class: "knopf", onclick: () => { anzeige.hidden = true; } }, "schließen")));
    if (IPAD) {
      anzeige.appendChild(el("div", { class: "leer" },
        "Seite " + seite + " im Lehrbuch nachschlagen – in dieser Fassung ist nur die "
        + "Suche enthalten, nicht die Seiten selbst."));
    } else {
      anzeige.appendChild(el("div", { class: "bild-rahmen klein-rahmen" },
        el("img", { class: "seiten-bild", src: bildBuch(seite, 150), alt: "Lehrbuchseite" })));
    }
  };

  const suchen = async () => {
    const q = eingabe.value.trim();
    if (!q) return;
    ergebnis.innerHTML = "<div>suche …</div>"; ergebnis.hidden = false;
    try {
      const d = await hole("/api/buchsuche?q=" + encodeURIComponent(q));
      ergebnis.innerHTML = "";
      if (!d.treffer.length) { ergebnis.appendChild(el("div", {}, "Keine Treffer.")); return; }
      d.treffer.slice(0, 12).forEach(t => ergebnis.appendChild(el("div",
        { onclick: () => zeigeBuchseite(t.seite) },
        el("span", { class: "s" }, "S. " + t.seite + " "), t.text.slice(0, 150) + " …")));
    } catch (e) { ergebnis.innerHTML = ""; ergebnis.appendChild(el("div", {}, "Fehler: " + e.message)); }
  };
  eingabe.addEventListener("keydown", e => { if (e.key === "Enter") suchen(); });

  return el("div", {},
    el("label", { class: "feld" }, "Lehrbuch „retten – Rettungssanitäter“"),
    el("div", { class: "such-zeile" }, eingabe, el("button", { class: "knopf", onclick: suchen }, "Suchen")),
    el("div", { class: "tabs" }, begriffe.map(b =>
      el("button", { onclick: () => { eingabe.value = b; suchen(); } }, b))),
    ergebnis, anzeige);
}

/* Wie eine Antwort bewertet wird – dreistufig statt Punktskala. */
const ANTWORT_STUFEN = [
  { id: "ja",    t: "beantwortet",       w: "korrekt",    wert: 10 },
  { id: "teils", t: "teilweise",         w: "teilweise",  wert: 5 },
  { id: "nein",  t: "nicht beantwortet", w: "fehlerhaft", wert: 0 }
];
const ANTWORT_TEXT = { ja: "beantwortet", teils: "teilweise beantwortet",
                       nein: "nicht beantwortet" };

function antwortWahl(aktuell, setzen) {
  const box = el("div", { class: "wahl breit antwort-wahl" });
  ANTWORT_STUFEN.forEach(stufe => box.appendChild(el("button", {
    "data-w": stufe.w, class: aktuell === stufe.id ? "an" : "",
    onclick: () => setzen(aktuell === stufe.id ? "" : stufe.id) }, stufe.t)));
  return box;
}

/* ------------------------------------------------- Station: Fachgespräch */

/* Welche Fragen im selben Lehrgang schon gestellt wurden – aus dem Archiv.
   Prüflinge reden miteinander; frische Fragen sind mehr wert. */
let VERLAUF = {};
let VERLAUF_KURS = null;

async function verlaufLaden(lehrgang) {
  const k = (lehrgang || "").trim();
  if (VERLAUF_KURS === k) return VERLAUF;
  try {
    const d = await hole("/api/fragen-verlauf?lehrgang=" + encodeURIComponent(k));
    VERLAUF = d.verlauf || {};
  } catch (e) { VERLAUF = {}; }
  VERLAUF_KURS = k;
  return VERLAUF;
}

function schonGestellt(text) {
  return VERLAUF[String(text || "").trim()] || null;
}

function verlaufMerker(text) {
  const v = schonGestellt(text);
  if (!v) return null;
  const datum = v.zuletzt ? v.zuletzt.split("-").reverse().join(".") : "";
  return el("span", { class: "merker warn klein-merker",
    title: "In diesem Lehrgang bereits gestellt" + (v.anzahl > 1 ? " (" + v.anzahl + "×)" : "") },
    "schon gestellt" + (datum ? " · " + datum : ""));
}

async function ansichtFachgespraech(id) {
  const c = $("#inhalt"); c.innerHTML = "";
  const st = S.stationen[id];
  const quelle = quelleVon(id);
  await verlaufLaden(S.kopf.lehrgang);

  if (!POOLS[quelle]) {
    try {
      const d = await hole("/api/fragen?id=" + encodeURIComponent(quelle));
      POOLS[quelle] = [].concat(d.eigene || [], d.fragen || [], d.gruppe || [], d.allgemein || []);
    } catch (e) { POOLS[quelle] = []; }
  }
  const pool = POOLS[quelle] || [];
  if (!st.muendlich.fragen.length) zieheFragen(id, pool);

  const fragenStand = el("p", { class: "klein", style: "margin:0 0 12px" });
  st.muendlich.antwort = st.muendlich.antwort || {};
  st.muendlich.pruefer = st.muendlich.pruefer || [];
  const fragenStandZeigen = () => {
    const n = st.muendlich.fragen.length;
    const bewertet = st.muendlich.fragen.filter((_, i) => st.muendlich.antwort[i]).length;
    const ja = st.muendlich.fragen.filter((_, i) => st.muendlich.antwort[i] === "ja").length;
    const teils = st.muendlich.fragen.filter((_, i) => st.muendlich.antwort[i] === "teils").length;
    fragenStand.textContent = bewertet + " von " + n + " Fragen bewertet"
      + (bewertet ? "  ·  " + ja + " beantwortet, " + teils + " teilweise, "
                    + (bewertet - ja - teils) + " nicht beantwortet" : "")
      + (bewertet < n ? "  –  offene Fragen zählen nicht mit." : "");
    fragenStand.className = "klein" + (bewertet < n ? " offen-hinweis" : "");
  };
  fragenStandZeigen();

  c.appendChild(el("div", { class: "karte" },
    el("h2", {}, el("span", { class: "punkt" }), STATIONEN[id].t),
    el("p", { class: "klein", style: "margin:-8px 0 4px" },
      (stationUntertitel(id) || "—") + "  •  " + pool.length + " Fragen im Katalog, " +
      st.muendlich.fragen.length + " für diese Prüfung ausgewählt"),
    fragenStand,
    el("div", { style: "display:flex;gap:8px;flex-wrap:wrap" },
      el("button", { class: "knopf", onclick: () => {
        const verloren = Object.keys(st.muendlich.bewertung || {}).length
                       + Object.keys(st.muendlich.notizen || {}).length;
        if (verloren && !confirm("Neu ziehen verwirft die bisherigen Bewertungen und Notizen "
            + "dieses Gesprächs.\n\nWirklich zehn neue Fragen ziehen?")) return;
        zieheFragen(id, pool); ansichtFachgespraech(id);
      }}, "10 Fragen neu ziehen"),
      el("button", { class: "knopf", title: "Eine weitere Frage aus dem Katalog anhängen",
        onclick: () => { ergaenzeFrage(id, pool); ansichtFachgespraech(id); } }, "+ Frage aus Katalog"),
      el("button", { class: "knopf haupt", title: "Eigene Frage formulieren",
        onclick: () => eigeneFrage(id) }, "+ Eigene Frage"),
      el("button", { class: "knopf", title: "Im gesamten Fragenkatalog suchen",
        onclick: () => zeigeFragenDatenbank(id) }, "🔍 Frage suchen"),
      el("button", { class: "knopf", onclick: () => {
        st.muendlich.fragen.forEach((_, i) => { st.muendlich.aufgedeckt[i] = true; });
        merkeEntwurf(); ansichtFachgespraech(id);
      }}, "Alle Antworten zeigen"),
      el("button", { class: "knopf", onclick: () => {
        st.muendlich.aufgedeckt = {}; merkeEntwurf(); ansichtFachgespraech(id);
      }}, "Alle Antworten verbergen"))));

  c.appendChild(notizKarte());

  /* Dokumentation: erster Punkt des Gesprächs */
  const maengel = el("textarea", {
    placeholder: "Was war an der Dokumentation unvollständig oder fehlerhaft?",
    hidden: st.doku_vollstaendig !== "nein",
    oninput: e => { st.doku_maengel = e.target.value; merkeEntwurf(); } }, st.doku_maengel || "");
  c.appendChild(el("div", { class: "karte" },
    el("h2", {}, el("span", { class: "punkt" }), "Dokumentation vollständig?"),
    el("div", { class: "wahl breit" },
      el("button", { "data-w": "korrekt", class: st.doku_vollstaendig === "ja" ? "an" : "",
        onclick: () => { st.doku_vollstaendig = "ja"; merkeEntwurf(); ansichtFachgespraech(id); } }, "ja"),
      el("button", { "data-w": "fehlerhaft", class: st.doku_vollstaendig === "nein" ? "an" : "",
        onclick: () => { st.doku_vollstaendig = "nein"; merkeEntwurf(); ansichtFachgespraech(id); } }, "nein")),
    maengel));

  if (!st.muendlich.fragen.length) {
    c.appendChild(el("div", { class: "karte" }, el("div", { class: "leer" },
      pool.length ? "Alle Fragen abgewählt. Über „10 Fragen neu ziehen“ neu bestücken."
                  : "Für dieses Thema sind noch keine Fragen hinterlegt.")));
  }

  st.muendlich.fragen.forEach((fr, i) => {
    const auf = !!st.muendlich.aufgedeckt[i];
    const stufe = st.muendlich.antwort[i] || "";
    const bewertet = !!stufe;
    const wertAnzeige = el("span", { class: bewertet
        ? "merker " + (stufe === "ja" ? "gut" : stufe === "teils" ? "warn" : "schlecht")
        : "merker offen",
      title: bewertet ? "" : "noch nicht bewertet – zählt nicht mit" },
      bewertet ? ANTWORT_TEXT[stufe] : "nicht bewertet");

    c.appendChild(el("div", { class: "frage-karte" + (bewertet ? "" : " unbewertet") },
      el("div", { class: "frage-kopf" },
        el("span", { class: "frage-nr" + (fr.eigene ? " eigen" : "") }, String(i + 1)),
        el("span", { class: "frage-text" }, fr.frage,
          fr.eigene ? el("span", { class: "merker warn klein-merker" }, "eigene Frage") : null,
          verlaufMerker(fr.frage)),
        el("span", { class: "frage-werkzeuge" },
          el("button", { class: "knopf", onclick: () => {
            st.muendlich.aufgedeckt[i] = !auf; merkeEntwurf(); ansichtFachgespraech(id);
          }}, auf ? "Antwort verbergen" : "Antwort zeigen"),
          el("button", { class: "knopf", title: "Frage gegen eine andere aus dem Katalog tauschen",
            onclick: () => { tauscheFrage(id, pool, i); ansichtFachgespraech(id); } }, "↻"),
          el("button", { class: "knopf loeschen", title: "Frage abwählen – sie entfällt für diese Prüfung",
            onclick: () => { entferneFrage(id, i); ansichtFachgespraech(id); } }, "✕"))),
      auf ? el("div", { class: "antwort-box" }, fr.antwort,
        el("div", { class: "quelle" },
          fr.quelle ? el("span", {}, "Quelle: " + fr.quelle) : null,
          fr.saa_seite && (!IPAD || window.OFFLINE.bild("saa", fr.saa_seite))
            ? el("button", { class: "knopf", onclick: () =>
                zeigeQuelle("SAA/BPR 2025, Seite " + fr.saa_seite, bildSaa(fr.saa_seite, 160)) },
                "SAA/BPR S. " + fr.saa_seite)
            : (fr.saa_seite ? el("span", { class: "klein" }, "SAA/BPR S. " + fr.saa_seite) : null),
          fr.buchsuche ? el("button", { class: "knopf", onclick: async () => {
            const d = await hole("/api/buchsuche?q=" + encodeURIComponent(fr.buchsuche));
            if (!d.treffer.length) { toast("Kein Treffer im Lehrbuch für: " + fr.buchsuche); return; }
            if (IPAD) { toast("Lehrbuch, Seite " + d.treffer[0].seite, 5000); return; }
            zeigeQuelle("Lehrbuch, PDF-Seite " + d.treffer[0].seite, bildBuch(d.treffer[0].seite, 160));
          }}, "Im Lehrbuch nachschlagen") : null)) : null,
      el("div", { class: "frage-fuss" },
        el("select", { class: "steller", title: "Wer hat diese Frage gestellt?",
          onchange: e => { st.muendlich.steller[i] = e.target.value; merkeEntwurf(); } },
          fragestellerListe().map(n =>
            el("option", { value: n, selected: (st.muendlich.steller[i] || "") === n },
              n || "gestellt von …"))),
        antwortWahl(stufe, v => {
          if (v) st.muendlich.antwort[i] = v; else delete st.muendlich.antwort[i];
          merkeEntwurf(); ansichtFachgespraech(id);
        }),
        el("input", { type: "text",
          class: stufe === "teils" && !(st.muendlich.notizen[i] || "").trim() ? "pflichtnotiz" : "",
          placeholder: stufe === "teils"
            ? "Was fehlte in der Antwort? (bitte ausfüllen)" : "Notiz zur Antwort …",
          value: st.muendlich.notizen[i] || "",
          oninput: e => {
            st.muendlich.notizen[i] = e.target.value;
            e.target.classList.toggle("pflichtnotiz",
              stufe === "teils" && !e.target.value.trim());
            merkeEntwurf();
          } }))));
  });

  /* Wie gut wurden die Fragen der beiden Fachprüfer:innen beantwortet?
     Die Fragen selbst werden hier nicht erfasst – nur das Ergebnis. */
  const ROLLEN = [
    { rolle: "fachpruefer1", t: "Fachprüfer:in 1" },
    { rolle: "fachpruefer2", t: "Fachprüfer:in 2" }
  ];
  st.muendlich.pruefer = st.muendlich.pruefer || [];
  // Frühere frei eingetragene Fragen in das neue Schema überführen
  st.muendlich.pruefer.forEach(x => {
    if (x.rolle || !x.frage) return;
    const treffer = ROLLEN.find(r => S.kopf[r.rolle] && S.kopf[r.rolle] === x.steller);
    x.rolle = (treffer || ROLLEN[0]).rolle;
    x.notiz = [x.frage, x.notiz].filter(Boolean).join(" – ");
    delete x.frage;
  });
  ROLLEN.forEach(r => {
    if (!st.muendlich.pruefer.some(x => x.rolle === r.rolle)) {
      st.muendlich.pruefer.push({ rolle: r.rolle });
    }
  });
  st.muendlich.pruefer = ROLLEN.map(r =>
    st.muendlich.pruefer.find(x => x.rolle === r.rolle));

  const bewertetP = st.muendlich.pruefer.filter(x => x.bewertung).length;
  const pBox = el("div", { class: "karte pruefer-fragen" },
    el("h2", {}, el("span", { class: "punkt" }), "Fragen der Fachprüfer:innen",
      el("span", { class: "zaehler" }, bewertetP + " von 2 bewertet")),
    el("p", { class: "klein", style: "margin:-8px 0 10px" },
      "Wie gut wurden die Fragen der beiden Fachprüfer:innen beantwortet? "
      + "Zählt gleichberechtigt in die Bewertung des Fachgesprächs."));
  ROLLEN.forEach((r, i) => {
    const e = st.muendlich.pruefer[i];
    e.name = S.kopf[r.rolle] || "";
    pBox.appendChild(el("div", { class: "pruefer-zeile" },
      el("div", { class: "pruefer-kopf" },
        el("span", { class: "frage-nr eigen" }, String(i + 1)),
        el("div", { class: "pruefer-name" },
          el("strong", {}, e.name || r.t),
          e.name ? el("span", { class: "klein" }, " · " + r.t)
                 : el("span", { class: "klein" }, " · Name auf Seite 1 eintragen"))),
      el("div", { class: "pruefer-fuss" },
        antwortWahl(e.bewertung || "", v => {
          e.bewertung = v || undefined; merkeEntwurf(); ansichtFachgespraech(id);
        }),
        el("input", { type: "text",
          class: e.bewertung === "teils" && !(e.notiz || "").trim() ? "pflichtnotiz" : "",
          placeholder: e.bewertung === "teils"
            ? "Was fehlte in den Antworten? (bitte ausfüllen)"
            : "Notiz zu den Fragen dieser Prüferin / dieses Prüfers …",
          value: e.notiz || "",
          oninput: ev2 => {
            e.notiz = ev2.target.value;
            ev2.target.classList.toggle("pflichtnotiz",
              e.bewertung === "teils" && !ev2.target.value.trim());
            merkeEntwurf();
          } }))));
  });
  c.appendChild(pBox);

  c.appendChild(el("div", { class: "karte" },
    el("h2", {}, el("span", { class: "punkt" }), "Notizen zum Gespräch"),
    el("textarea", { placeholder: "Freie Notizen zum Verlauf des Gesprächs …",
      oninput: e => { st.notiz = e.target.value; merkeEntwurf(); } }, st.notiz || "")));

  c.appendChild(zeitgrenzeKarte(id));

  const begruendung = el("textarea", {
    placeholder: "Begründung für das Nichtbestehen dieses Prüfungsteils …",
    hidden: !st.nicht_bestanden,
    oninput: e => { st.begruendung = e.target.value; merkeEntwurf(); } }, st.begruendung || "");
  const teilName = UHR_NAME[STATIONEN[id].block] || "dieser Prüfungsteil";
  const teilStationen = blockStationen(STATIONEN[id].block).map(x => STATIONEN[x].t).join(", ");
  c.appendChild(el("div", { class: "karte" },
    el("h2", {}, el("span", { class: "punkt" }), "Bewertung des Prüfungsteils " + teilName),
    el("p", { class: "klein", style: "margin:-8px 0 10px" },
      "Gilt für den gesamten Teil: " + teilStationen + "."),
    el("label", { class: "nicht-bestanden" },
      el("input", { type: "checkbox", checked: !!st.nicht_bestanden,
        onchange: e => {
          st.nicht_bestanden = e.target.checked;
          begruendung.hidden = !e.target.checked;
          merkeEntwurf();
        } }),
      el("span", {}, "Der Prüfungsteil " + teilName + " wurde nicht bestanden")),
    begruendung));

  const noteFg = notenKarte(id);
  if (noteFg) c.appendChild(noteFg);

  c.appendChild(zeitKarte(id));
  c.appendChild(fussNavigation(id));
}

/* Ein Prüfungsteil darf nur eine begrenzte Zeit dauern. Die Karte zeigt, wann
   er spätestens beendet sein muss. */
function zeitgrenzeKarte(fgId) {
  const grenze = (STAMM.einstellungen.bewertung || {}).max_minuten_pro_teil || 45;
  const block = STATIONEN[fgId].block;
  const teil = ablauf().filter(x => STATIONEN[x].block === block);
  const starts = teil.map(x => S.stationen[x].zeiten["Start"]).filter(Boolean).sort();
  const beginn = starts[0];
  const ende = S.stationen[fgId].zeiten["Ende"];

  const box = el("div", { class: "karte zeitgrenze" },
    el("h2", {}, el("span", { class: "punkt" }), "Zeitrahmen (höchstens " + grenze + " min)"));
  if (!beginn) {
    box.appendChild(el("div", { class: "leer" },
      "Sobald die Startzeit der ersten Station eingetragen ist, erscheint hier die späteste Endzeit."));
    return box;
  }
  const [h, m] = beginn.split(":").map(Number);
  const spaet = (h * 60 + m + grenze) % (24 * 60);
  const spaetText = String(Math.floor(spaet / 60)).padStart(2, "0") + ":" +
                    String(spaet % 60).padStart(2, "0");
  const verbraucht = ende ? minutenZwischen(beginn, ende) : null;
  const ueber = verbraucht !== null && verbraucht > grenze;

  box.appendChild(el("table", { class: "liste" },
    el("tr", {}, el("td", {}, "Beginn des Prüfungsteils"), el("td", {}, el("strong", {}, beginn))),
    el("tr", {}, el("td", {}, "Spätestens beendet um"),
      el("td", {}, el("strong", { class: ueber ? "ueberzogen" : "" }, spaetText))),
    el("tr", {}, el("td", {}, "Bisher verbraucht"),
      el("td", {}, verbraucht === null
        ? el("span", { class: "klein" }, "Endzeit noch nicht eingetragen")
        : el("strong", { class: ueber ? "ueberzogen" : "" }, dauerText(verbraucht))))));
  if (ueber) {
    box.appendChild(el("p", { class: "klein", style: "margin-top:8px;color:var(--rot)" },
      "Der Zeitrahmen ist um " + (verbraucht - grenze) + " Minuten überschritten."));
  }
  return box;
}

/* Eingabefeld für eine Teilnote. 'ort' entscheidet, wo es erscheint. */
function notenKarte(ort) {
  const teile = ((STAMM.einstellungen.noten || {}).teile || []).filter(t => t.ort === ort);
  if (!teile.length) return null;
  const texte = {1:"sehr gut",2:"gut",3:"befriedigend",4:"ausreichend",5:"mangelhaft",6:"ungenügend"};
  const box = el("div", { class: "karte note-karte" },
    el("h2", {}, el("span", { class: "punkt" }),
      teile.length === 1 ? "Note " + teile[0].t : "Noten"));
  teile.forEach(t => {
    const anzeige = el("span", { class: "notentext" });
    const zeigen = () => {
      const n = parseInt(S.noten[t.id], 10);
      anzeige.textContent = n >= 1 && n <= 6 ? texte[n] : "noch nicht vergeben";
      anzeige.className = "notentext" + (n >= 5 ? " schlecht" : "");
    };
    box.appendChild(el("div", { class: "note-zeile" },
      el("span", { class: "name" }, t.t),
      el("select", { onchange: e => { S.noten[t.id] = e.target.value; zeigen(); merkeEntwurf(); } },
        el("option", { value: "" }, "— Note —"),
        [1,2,3,4,5,6].map(n => el("option",
          { value: String(n), selected: String(S.noten[t.id] || "") === String(n) }, String(n)))),
      anzeige));
    zeigen();
  });
  return box;
}

function fragestellerListe() {
  const k = S.kopf;
  return ["", k.pruefer || "Prüfungsvorsitz",
          k.fachpruefer1 || "Fachprüfer:in 1",
          k.fachpruefer2 || "Fachprüfer:in 2"];
}

async function eigeneFrage(id) {
  const st = S.stationen[id];
  const frage = prompt("Eigene Frage eingeben:");
  if (!frage || !frage.trim()) return;
  const antwort = prompt("Erwartete Antwort (kann leer bleiben):") || "";
  const neu = { frage: frage.trim(), antwort: antwort.trim(), eigene: true };
  st.muendlich.fragen.push(neu);
  const i = st.muendlich.fragen.length - 1;
  st.muendlich.aufgedeckt[i] = true;
  merkeEntwurf();
  // Frage dauerhaft sichern, damit sie beim nächsten Mal wieder vorgeschlagen wird
  const quelle = quelleVon(id);
  try {
    await sende("/api/eigene-frage", { id: quelle, frage: neu.frage, antwort: neu.antwort });
    if (POOLS[quelle] && !POOLS[quelle].some(f => f.frage === neu.frage)) {
      POOLS[quelle].unshift(neu);
    }
    toast("Frage gespeichert – sie wird künftig wieder vorgeschlagen.");
  } catch (e) { toast("Frage konnte nicht gespeichert werden: " + e.message, 5000); }
  ansichtFachgespraech(id);
}

function zieheFragen(id, pool) {
  const st = S.stationen[id];
  const kopie = pool.slice();
  for (let i = kopie.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const h = kopie[i]; kopie[i] = kopie[j]; kopie[j] = h;
  }
  // Fragen, die im selben Lehrgang schon gestellt wurden, rutschen nach hinten
  kopie.sort((a, b) => (schonGestellt(a.frage) ? 1 : 0) - (schonGestellt(b.frage) ? 1 : 0));
  st.muendlich.fragen = kopie.slice(0, 10);
  st.muendlich.bewertung = {}; st.muendlich.antwort = {};
  st.muendlich.notizen = {}; st.muendlich.aufgedeckt = {};
  merkeEntwurf();
}

function ergaenzeFrage(id, pool) {
  const st = S.stationen[id];
  const benutzt = st.muendlich.fragen.map(f => f.frage);
  const frei = pool.filter(f => benutzt.indexOf(f.frage) < 0);
  if (!frei.length) { toast("Keine weiteren Fragen im Katalog."); return; }
  st.muendlich.fragen.push(frei[Math.floor(Math.random() * frei.length)]);
  merkeEntwurf();
}

function tauscheFrage(id, pool, i) {
  const st = S.stationen[id];
  const benutzt = st.muendlich.fragen.map(f => f.frage);
  const frei = pool.filter(f => benutzt.indexOf(f.frage) < 0);
  if (!frei.length) { toast("Keine weiteren Fragen im Katalog."); return; }
  st.muendlich.fragen[i] = frei[Math.floor(Math.random() * frei.length)];
  delete st.muendlich.aufgedeckt[i];
  delete (st.muendlich.antwort || {})[i];
  delete st.muendlich.notizen[i];
  merkeEntwurf();
}

function entferneFrage(id, i) {
  const st = S.stationen[id];
  st.muendlich.fragen.splice(i, 1);
  const verschiebe = obj => {
    const neu = {};
    Object.keys(obj).forEach(k => {
      const n = +k;
      if (n < i) neu[n] = obj[k];
      else if (n > i) neu[n - 1] = obj[k];
    });
    return neu;
  };
  st.muendlich.bewertung = verschiebe(st.muendlich.bewertung);
  st.muendlich.antwort = verschiebe(st.muendlich.antwort || {});
  st.muendlich.notizen = verschiebe(st.muendlich.notizen);
  st.muendlich.aufgedeckt = verschiebe(st.muendlich.aufgedeckt);
  st.muendlich.steller = verschiebe(st.muendlich.steller || {});
  merkeEntwurf();
}

function zeigeQuelle(titel, bildAdresse) {
  $("#modal-titel").textContent = titel;
  const inhalt = $("#modal-inhalt"); inhalt.innerHTML = "";
  inhalt.appendChild(el("img", { class: "seiten-bild", src: bildAdresse, alt: titel }));
  $("#modal").hidden = false;
}

/* --------------------------------------------------------- Zeitstrahl */
/* Alle festgehaltenen Zeitpunkte eines Prüfungsteils, von Minute 0 an. */
function zeitstrahl(block) {
  const stationen = blockStationen(block);
  if (!stationen.length) return null;
  const ereignisse = [];
  stationen.forEach(id => {
    const def = STATIONEN[id], st = S.stationen[id];
    const z = st.zeiten || {};
    if (z["Start"]) ereignisse.push({ uhrzeit: z["Start"], t: def.t, art: "station" });
    if (z["Nachforderung"]) {
      ereignisse.push({ uhrzeit: z["Nachforderung"], t: "Notarzt nachgefordert", art: "nachforderung" });
    }
    Object.keys(st.stempel || {}).forEach(sid => {
      const p = stempelPunkt(id, sid);
      if (p && st.stempel[sid]) {
        ereignisse.push({ uhrzeit: st.stempel[sid], t: p.t, art: "massnahme" });
      }
    });
    if (z["Ende"]) ereignisse.push({ uhrzeit: z["Ende"], t: def.t + " beendet", art: "station" });
  });
  if (ereignisse.length < 2) return null;
  const start = ereignisse.map(e => e.uhrzeit).sort()[0];
  ereignisse.forEach(e => { e.minute = minutenZwischen(start, e.uhrzeit) || 0; });
  ereignisse.sort((a, b) => a.minute - b.minute);
  const dauer = ereignisse[ereignisse.length - 1].minute;
  return { block: block, titel: UHR_NAME[block] || block, start: start,
           ende: ereignisse[ereignisse.length - 1].uhrzeit, dauer: dauer,
           ereignisse: ereignisse };
}

function zeitstrahlAlle() {
  return ["rea", "fall"]
    .filter(b => blockStationen(b).length)
    .sort((a, b) => ablauf().findIndex(x => STATIONEN[x].block === a)
                  - ablauf().findIndex(x => STATIONEN[x].block === b))
    .map(zeitstrahl).filter(Boolean);
}

const ZS_FARBE = { station: "var(--akzent)", nachforderung: "var(--rot)",
                   massnahme: "var(--gruen)" };

function zeitstrahlKarte(strahl) {
  const spur = el("div", { class: "zs-spur" }, el("div", { class: "zs-achse" }));
  strahl.ereignisse.forEach(e => {
    const anteil = strahl.dauer ? (e.minute / strahl.dauer) * 100 : 0;
    spur.appendChild(el("div", { class: "zs-marke " + e.art,
      style: "left:" + anteil + "%",
      title: e.minute + " min – " + e.uhrzeit + " Uhr – " + e.t }));
  });

  const t = el("table", { class: "liste zs-liste" },
    el("tr", {}, el("th", {}, "Minute"), el("th", {}, "Uhrzeit"), el("th", {}, "Ereignis")));
  strahl.ereignisse.forEach(e => t.appendChild(el("tr", { class: "zs-" + e.art },
    el("td", {}, e.minute + " min"),
    el("td", {}, e.uhrzeit),
    el("td", {}, el("span", { class: "zs-punkt " + e.art }), e.t))));

  return el("div", { class: "karte" },
    el("h2", {}, el("span", { class: "punkt" }), "Zeitstrahl " + strahl.titel,
      el("span", { class: "zaehler" }, strahl.start + " – " + strahl.ende
        + "  ·  " + strahl.dauer + " min")),
    spur,
    el("div", { class: "zs-skala" },
      el("span", {}, "0 min"),
      el("span", {}, Math.round(strahl.dauer / 2) + " min"),
      el("span", {}, strahl.dauer + " min")),
    t);
}

/* Was fehlt noch? Vor dem Archivieren sammelt diese Prüfung alle Lücken
   zusammen und bietet den Sprung an die betroffene Stelle an. */
function vollstaendigkeit() {
  const fehlt = [];
  const liste = schritte();
  const sprung = id => Math.max(0, liste.findIndex(x => x.id === id));
  const k = S.kopf;
  [["pruefer", "Prüfungsvorsitzende:r"], ["fachpruefer1", "Fachprüfer:in 1"],
   ["fachpruefer2", "Fachprüfer:in 2"], ["nachname", "Nachname des Prüflings"],
   ["vorname", "Vorname des Prüflings"], ["lehrgang", "Lehrgang"],
   ["datum", "Datum"]].forEach(p => {
    if (!String(k[p[0]] || "").trim()) fehlt.push({ t: p[1], schritt: 0 });
  });

  ((STAMM.einstellungen.noten || {}).teile || []).forEach(t => {
    const n = parseInt(S.noten[t.id], 10);
    if (!(n >= 1 && n <= 6)) fehlt.push({ t: "Note " + t.t, schritt: sprung(t.ort) });
  });

  const folge = ablauf();
  folge.forEach(id => {
    const def = STATIONEN[id], st = S.stationen[id];
    if (!st.zeiten["Start"]) fehlt.push({ t: "Startzeit – " + def.t, schritt: sprung(id) });
    if (!st.zeiten["Ende"]) fehlt.push({ t: "Endzeit – " + def.t, schritt: sprung(id) });

    if (def.typ === "bogen") {
      let offen = 0;
      struktur(id).forEach(a => {
        if (a.optional && !st.abschnitte_aktiv[a.id]) return;
        a.items.forEach((it, i) => {
          if (it.versteckt) return;
          if ((it.typ || "dreiweg") === "text") return;
          if (!st.checkliste[a.id + "_" + i]) offen++;
        });
      });
      if (offen) fehlt.push({ t: offen + " unbewertete Punkte – " + def.t, schritt: sprung(id) });
      struktur(id).forEach(a => {
        if (a.optional && !st.abschnitte_aktiv[a.id]) return;
        a.items.forEach((it, i) => {
          if (!it.ko_bei_fehler || it.versteckt) return;
          const w = st.checkliste[a.id + "_" + i];
          if (w === "nicht_erforderlich") {
            fehlt.push({ t: "„" + it.t + "“ steht auf „nicht erforderlich“ – "
              + def.t + ": bitte bestätigen", schritt: sprung(id) });
          }
        });
      });
      const hand = (bogenVon(id).regler || []).filter(r => !r.automatisch);
      const offenR = hand.filter(r => typeof st.regler[r.id] !== "number").length;
      if (offenR) fehlt.push({ t: offenR + " unbewertete Regler – " + def.t, schritt: sprung(id) });
    } else {
      const n = (st.muendlich.fragen || []).length;
      const b = (st.muendlich.fragen || []).filter((_, i) =>
        (st.muendlich.antwort || {})[i]).length;
      const offenP = (st.muendlich.pruefer || []).filter(x => x.rolle && !x.bewertung).length;
      if (offenP) {
        fehlt.push({ t: "Fragen der Fachprüfer:innen noch nicht bewertet (" + offenP
                     + "×) – " + def.t, schritt: sprung(id) });
      }
      const ohneGrund = (st.muendlich.fragen || []).filter((_, i) =>
        (st.muendlich.antwort || {})[i] === "teils"
        && !((st.muendlich.notizen || {})[i] || "").trim()).length
        + (st.muendlich.pruefer || []).filter(x =>
            x.bewertung === "teils" && !(x.notiz || "").trim()).length;
      if (ohneGrund) {
        fehlt.push({ t: ohneGrund + "× „teilweise“ ohne Kommentar – " + def.t,
                     schritt: sprung(id) });
      }
      if (!n) fehlt.push({ t: "Noch keine Fragen erfasst – " + def.t, schritt: sprung(id) });
      else if (b < n) fehlt.push({ t: (n - b) + " unbewertete Fragen – " + def.t, schritt: sprung(id) });
      if (!st.doku_vollstaendig) {
        fehlt.push({ t: "Dokumentation vollständig? – " + def.t, schritt: sprung(id) });
      }
    }
  });

  const letzte = folge[folge.length - 1];
  if (letzte && !S.stationen[letzte].zeiten["Ende der gesamten Prüfung"]) {
    fehlt.push({ t: "Ende der gesamten Prüfung", schritt: sprung(letzte) });
  }
  return fehlt;
}

function vollstaendigkeitKarte(fehlt) {
  if (!fehlt.length) {
    return el("div", { class: "karte vollstaendig gut" },
      el("h2", {}, el("span", { class: "punkt" }), "Vollständig"),
      el("p", { class: "klein", style: "margin:-8px 0 0" },
        "Alle Angaben, Zeiten und Bewertungen sind erfasst."));
  }
  const box = el("div", { class: "karte vollstaendig" },
    el("h2", {}, el("span", { class: "punkt warn" }),
      "Noch offen (" + fehlt.length + ")"),
    el("p", { class: "klein", style: "margin:-8px 0 10px" },
      "Archivieren ist trotzdem möglich – offene Punkte fallen dann aus der Wertung."));
  fehlt.forEach(f => box.appendChild(el("div", { class: "fehlt-zeile" },
    el("span", {}, f.t),
    el("button", { class: "knopf", onclick: () => geheZu(f.schritt) }, "dorthin →"))));
  return box;
}

/* ------------------------------------------------------------- Abschluss */
async function ansichtAbschluss() {
  const c = $("#inhalt"); c.innerHTML = "";
  S.ablauf = ablaufBeschreibung();
  S.saa_anhang = alleSaaSeiten();
  S.zeitstrahl = zeitstrahlAlle();

  let erg;
  try {
    erg = await sende("/api/auswerten", S);
    verbindungMelden(true);
  } catch (e) {
    verbindungMelden(false);
    c.appendChild(el("div", { class: "karte warnung" },
      el("h2", {}, el("span", { class: "punkt warn" }), "Das Programm antwortet nicht"),
      el("p", {}, "Die Zusammenfassung wird im Programm berechnet – dafür muss es laufen. "
        + "Ihre Eingaben sind nicht verloren: sie stehen weiter in diesem Fenster und "
        + "sind zusätzlich im Browser gesichert."),
      el("p", { class: "klein" }, "Meldung des Browsers: " + e.message),
      el("ol", { class: "ablauf" },
        el("li", {}, "Unten „Daten als Datei sichern“ – das geht ohne das Programm."),
        el("li", {}, "Das Terminal-Fenster des Programms suchen. Fehlt es, "
          + "start.command erneut starten und die dort angezeigte Adresse verwenden."),
        el("li", {}, "Dann „Erneut versuchen“ – dieses Fenster muss dafür nicht neu geladen werden.")),
      el("div", { style: "display:flex;gap:10px;flex-wrap:wrap;margin-top:12px" },
        el("button", { class: "knopf haupt gross", onclick: pruefungExportieren },
          "Daten als Datei sichern"),
        el("button", { class: "knopf gross", onclick: () => ansichtAbschluss() },
          "Erneut versuchen"),
        el("button", { class: "knopf", onclick: () => geheZu(Math.max(0, S.schritt - 1)) },
          "Zurück zur letzten Station"))));
    c.appendChild(fussNavigation("abschluss"));
    return;
  }

  const g = erg.gesamt;
  c.appendChild(el("div", { class: "karte" },
    el("h2", {}, el("span", { class: "punkt" }), "Gesamtergebnis"),
    el("div", { class: "ergebnis-raster" },
      kachel(g.prozent_checkliste + " %",
        "Checklisten (" + g.korrekt + " ✓ · " + g.teilweise + " ◐ · " + g.fehlerhaft + " ✗)"),
      kachel(g.prozent_regler + " %", "Gesamtbeurteilung"),
      kachel(g.prozent_muendlich + " %", "Fachgespräche"),
      kachel(g.prozent_gesamt + " %", "Gesamt (Grenze " + g.grenze + " %)"),
      g.noten && g.noten.note
        ? kachel("Note " + g.noten.note, g.noten.text)
        : null),
    el("div", { style: "margin-top:14px" },
      el("div", { class: "urteil " + (g.bestanden ? "ja" : "nein") },
        g.bestanden ? "BESTANDEN" : "NICHT BESTANDEN")),
    (g.teile_nicht_bestanden || []).length
      ? el("p", { class: "klein", style: "margin-top:10px;color:var(--rot)" },
          "Nicht bestandene Prüfungsteile: " + g.teile_nicht_bestanden.join(", "))
      : null,
    (g.ko_kriterien || []).length
      ? el("p", { class: "klein", style: "margin-top:4px;color:var(--rot)" },
          "Erfüllte K.-o.-Kriterien: " + g.ko_kriterien.join(" · "))
      : null));

  const fehlt = vollstaendigkeit();
  c.appendChild(vollstaendigkeitKarte(fehlt));

  const zBox = el("div", { class: "karte" },
    el("h2", {}, el("span", { class: "punkt" }), "Dauer der Prüfung"));
  const t = el("table", { class: "liste" },
    el("tr", {}, el("th", {}, "Abschnitt"), el("th", {}, "Von"), el("th", {}, "Bis"), el("th", {}, "Dauer")));
  (erg.bloecke || []).forEach(bl => {
    t.appendChild(el("tr", { class: "block-zeile" },
      el("td", {}, el("strong", {}, bl.titel + " gesamt")),
      el("td", {}, bl.start || "–"), el("td", {}, bl.ende || "–"),
      el("td", {}, el("strong", {}, bl.dauer_text))));
    (bl.stationen || []).forEach(s => {
      t.appendChild(el("tr", {},
        el("td", { style: "padding-left:26px;color:var(--text2)" }, s.titel),
        el("td", {}, s.start || "–"), el("td", {}, s.ende || "–"), el("td", {}, s.dauer_text)));
    });
  });
  t.appendChild(el("tr", { class: "gesamt-zeile" },
    el("td", {}, el("strong", {}, "Gesamte Prüfung")),
    el("td", {}, g.start || "–"), el("td", {}, g.ende || "–"),
    el("td", {}, el("strong", {}, g.dauer_text))));
  zBox.appendChild(t);
  if (!g.ende) {
    zBox.appendChild(el("p", { class: "klein", style: "margin-top:8px" },
      "Für die Gesamtdauer fehlt noch „Ende der gesamten Prüfung“ auf der letzten Station."));
  }
  c.appendChild(zBox);

  (S.zeitstrahl || []).forEach(strahl => c.appendChild(zeitstrahlKarte(strahl)));

  const stBox = el("div", { class: "karte" },
    el("h2", {}, el("span", { class: "punkt" }), "Ergebnis je Station"));
  const t2 = el("table", { class: "liste" },
    el("tr", {}, el("th", {}, "Station"), el("th", {}, "Checkliste"),
      el("th", {}, "Beurteilung"), el("th", {}, "Fachgespräch")));
  (erg.stationen || []).forEach(s => {
    t2.appendChild(el("tr", {},
      el("td", {}, el("strong", {}, s.titel),
        s.untertitel ? el("div", { class: "klein" }, s.untertitel) : null),
      el("td", {}, s.gewertet ? s.prozent_checkliste + " % (" + s.korrekt + "/" + s.gewertet + ")" : "–"),
      el("td", {}, s.hat_regler ? s.prozent_regler + " %" : "–"),
      el("td", {}, s.hat_fragen ? s.prozent_muendlich + " % (" + s.fragen + " Fragen)" : "–")));
  });
  stBox.appendChild(t2);
  c.appendChild(stBox);

  /* Noten: hier nur noch die Übersicht – eingetragen wird an den jeweiligen Stellen */
  const noten = g.noten || {};
  if ((noten.teile || []).length) {
    const nBox = el("div", { class: "karte" },
      el("h2", {}, el("span", { class: "punkt" }), "Noten"),
      el("p", { class: "klein", style: "margin:-8px 0 12px" },
        "Eingetragen werden die Noten auf Seite 1 (schriftlich) und jeweils nach dem "
        + "Fachgespräch. Reanimation und Fallbeispiel ergeben zuerst eine praktische Note; "
        + "die Gesamtnote ist das Mittel aus der schriftlichen und der praktischen Note. "
        + "Gerundet wird jeweils auf eine ganze Note, ab ,5 nach oben."));
    const t = el("table", { class: "liste" });
    noten.teile.forEach(x => t.appendChild(el("tr", {},
      el("td", {}, x.t),
      el("td", {}, x.note
        ? el("strong", { class: x.note >= 5 ? "ueberzogen" : "" }, x.note + " – " + x.text)
        : el("span", { class: "klein" }, "noch nicht vergeben")))));
    if (noten.praktisch) {
      t.appendChild(el("tr", { class: "block-zeile" },
        el("td", {}, el("strong", {}, "Praktische Prüfung")),
        el("td", {}, el("strong", { class: noten.praktisch >= 5 ? "ueberzogen" : "" },
            noten.praktisch + " – " + noten.praktisch_text),
          el("span", { class: "klein" }, "  aus Reanimation und Fallbeispiel: "
            + Number(noten.praktisch_durchschnitt).toFixed(1).replace(".", ",")))));
    }
    if (noten.note) {
      const herkunft = [noten.schriftlich ? "schriftlich " + noten.schriftlich : null,
                        noten.praktisch ? "praktisch " + noten.praktisch : null]
                       .filter(Boolean).join(" und ");
      t.appendChild(el("tr", { class: "gesamt-zeile" },
        el("td", {}, el("strong", {}, "Gesamtnote")),
        el("td", {}, el("strong", {}, noten.note + " – " + noten.text),
          el("span", { class: "klein" }, "  " + herkunft + ": "
            + Number(noten.durchschnitt).toFixed(1).replace(".", ",")))));
    }
    nBox.appendChild(t);
    c.appendChild(nBox);
  }

  /* Ergebnis je Prüfungsteil mit Gewichtung */
  if ((erg.bloecke || []).length) {
    const bBox = el("div", { class: "karte" },
      el("h2", {}, el("span", { class: "punkt" }), "Ergebnis je Prüfungsteil"),
      el("p", { class: "klein", style: "margin:-8px 0 10px" },
        "Gewichtung: Hauptstation " + (erg.gewichte.haupt || 0) + " %, Skill " +
        (erg.gewichte.skill || 0) + " %, Fachgespräch " + (erg.gewichte.fachgespraech || 0) + " %."));
    const t2 = el("table", { class: "liste" });
    erg.bloecke.forEach(bl => {
      t2.appendChild(el("tr", { class: "block-zeile" },
        el("td", {}, el("strong", {}, bl.titel)),
        el("td", {}, el("strong", {}, bl.prozent === null ? "–" : bl.prozent + " %"))));
      (bl.anteile || []).forEach(an => t2.appendChild(el("tr", {},
        el("td", { style: "padding-left:26px;color:var(--text2)" },
          an.titel, el("span", { class: "klein" }, "  Gewicht " + an.gewicht + " %")),
        el("td", {}, an.prozent + " %"))));
    });
    bBox.appendChild(t2);
    c.appendChild(bBox);
  }

  /* K.-o.: was in den Stationen angekreuzt wurde, steht hier nur noch zur
     Kenntnis. Zusätzliche Kriterien liegen eingeklappt darunter, damit nichts
     versehentlich doppelt angekreuzt wird. */
  const global = STAMM.einstellungen.ko_kriterien || [];
  const ausStationen = (g.ko_kriterien || []).filter(x => global.indexOf(x) < 0);
  const koBox = el("div", { class: "karte" },
    el("h2", {}, el("span", { class: "punkt" }), "K.-o.-Kriterien"));
  if (ausStationen.length) {
    koBox.appendChild(el("p", { class: "klein", style: "margin:-8px 0 8px" },
      "In den Stationen angekreuzt – sie zählen bereits:"));
    ausStationen.forEach(x => koBox.appendChild(el("div", { class: "ko-gesetzt" }, "✗  " + x)));
  } else {
    koBox.appendChild(el("p", { class: "klein", style: "margin:-8px 0 8px" },
      "In den Stationen wurde kein K.-o.-Kriterium angekreuzt."));
  }
  const weitere = el("div", { class: "ko-liste" });
  global.forEach(k => {
    weitere.appendChild(el("label", {},
      el("input", { type: "checkbox", checked: !!S.ko[k],
        onchange: e => { S.ko[k] = e.target.checked; merkeEntwurf(); ansichtAbschluss(); } }),
      el("span", {}, k)));
  });
  koBox.appendChild(el("details", { open: global.some(k => S.ko[k]) ? "open" : false },
    el("summary", { class: "klein" },
      "Zusätzliches Kriterium eintragen, das in keiner Station steht"),
    weitere));
  c.appendChild(koBox);

  c.appendChild(el("div", { class: "karte notiz-gesamt" },
    el("h2", {}, el("span", { class: "punkt" }), "Notizen & Rückmeldung"),
    el("p", { class: "klein", style: "margin:-8px 0 10px" },
      "Hier stehen die Notizen, die Sie während der Prüfung festgehalten haben. "
      + "Ergänzen und abschließen – der Text geht so ins Protokoll."),
    el("textarea", { style: "min-height:140px",
      placeholder: "Freitext für das Protokoll …",
      oninput: e => { S.bemerkungen = e.target.value; merkeEntwurf(); } }, S.bemerkungen || "")));

  const anhangWahl = el("input", { type: "checkbox", checked: !!S.saa_anhaengen,
    onchange: e => { S.saa_anhaengen = e.target.checked; merkeEntwurf(); } });

  c.appendChild(el("div", { class: "karte" },
    el("h2", {}, el("span", { class: "punkt" }), "Protokoll erzeugen"),
    el("p", { class: "klein", style: "margin:-8px 0 10px" },
      IPAD
        ? "Das Protokoll wird auf dem Gerät erzeugt und landet in „Dateien“. "
          + "Die Prüfung bleibt zusätzlich im Archiv dieses Geräts."
        : "Das PDF enthält alle Stationen, alle Zeiten und Dauern sowie beide Fachgespräche in einem Dokument."),
    IPAD ? null
      : el("label", { style: "display:flex;gap:9px;align-items:center;font-size:13px;margin-bottom:12px" },
          anhangWahl, el("span", {}, "Passende SAA/BPR-Seiten anhängen (" +
            (alleSaaSeiten().map(s => "S. " + s).join(", ") || "keine") + ")")),
    el("div", { style: "display:flex;gap:10px;flex-wrap:wrap" },
      el("button", { class: "knopf haupt gross", onclick: async e => {
        if (fehlt.length && !confirm("Es sind noch " + fehlt.length
            + " Punkte offen.\n\n" + (IPAD ? "Prüfung trotzdem abschließen?"
              : "Protokoll trotzdem erzeugen und archivieren?"))) return;
        const beschriftung = e.target.textContent;
        e.target.disabled = true;
        e.target.textContent = IPAD ? "speichere …" : "erzeuge PDF …";
        try {
          const a = await sende("/api/abschliessen", S);
          if (IPAD) {
            if (a.blob) {
              dateiHerunterladen(a.blob, a.pdf);
              toast("Protokoll erzeugt: " + a.pdf, 6000);
            } else {
              toast("Protokoll nicht erzeugt: " + (a.pdf_fehler || "unbekannter Fehler"), 7000);
            }
            if (!window.OFFLINE.dauerhaft) setTimeout(pruefungExportieren, 1200);
            zeigeArchiv();
          } else {
            toast("Gespeichert: " + a.pdf);
            await sende("/api/oeffnen", { pfad: "archiv:" + a.pdf, modus: "datei" });
            zeigeArchiv();
          }
        } catch (err) { toast("Fehler: " + err.message, 5000); }
        e.target.disabled = false; e.target.textContent = beschriftung;
      }}, IPAD ? "Prüfung abschließen & Datei sichern" : "PDF erzeugen & archivieren"),
      el("button", { class: "knopf gross",
        title: "Das fertige Protokoll ansehen, bevor es archiviert wird",
        onclick: async e => {
          e.target.disabled = true;
          try { await zeigeVorschau(); }
          catch (err) { toast("Vorschau nicht möglich: " + err.message, 5000); }
          e.target.disabled = false;
        }}, "Vorschau"),
      el("button", { class: "knopf", onclick: () => {
        if (confirm("Neue Prüfung beginnen?\n\nDie aktuelle Prüfung bleibt unter "
            + "„Entwürfe“ gespeichert und lässt sich jederzeit wieder öffnen.")) {
          uebernehmePruefung(leerePruefung(), "Neue Prüfung begonnen.");
        }
      }}, "Neue Prüfung"))));
}

/* Das fertige Protokoll ansehen, bevor es ins Archiv geschrieben wird.
   Angezeigt wird dasselbe HTML, aus dem auch das PDF entsteht. */
async function zeigeVorschau() {
  S.ablauf = ablaufBeschreibung();
  S.saa_anhang = alleSaaSeiten();
  S.zeitstrahl = zeitstrahlAlle();
  if (IPAD) {
    const d = await sende("/api/vorschau", S);
    const adresse = URL.createObjectURL(d.blob);
    const fenster = window.open(adresse, "_blank");
    if (!fenster) {
      dateiHerunterladen(d.blob, "Protokoll-Vorschau.pdf");
      toast("Vorschau in „Dateien“ gespeichert.", 5000);
    }
    setTimeout(() => URL.revokeObjectURL(adresse), 60000);
    return;
  }
  $("#modal-titel").textContent = "Vorschau – so wird das Protokoll aussehen";
  const inhalt = $("#modal-inhalt"); inhalt.innerHTML = "";
  inhalt.appendChild(el("div", { class: "leer" }, "Protokoll wird gesetzt …"));
  $("#modal").hidden = false;
  const d = await sende("/api/vorschau", S);
  inhalt.innerHTML = "";
  const rahmen = el("iframe", { class: "vorschau-rahmen", title: "Protokollvorschau" });
  inhalt.appendChild(el("p", { class: "klein" },
    "Gestrichelte Linien zeigen, wo im PDF eine neue Seite beginnt. "
    + "Kopf- und Fußzeile mit Logo kommen erst im PDF dazu."));
  inhalt.appendChild(rahmen);
  rahmen.srcdoc = d.html;
}

function dateimanager() {
  return (STAMM && STAMM.dateimanager) || "Ordner";
}

function kachel(zahl, beschriftung) {
  return el("div", { class: "kachel" },
    el("div", { class: "zahl" }, zahl),
    el("div", { class: "beschriftung" }, beschriftung));
}

/* ------------------------------------------------------------- Archiv */
async function zeigeArchiv() {
  const d = await hole("/api/archiv");
  const inhalt = $("#modal-inhalt"); inhalt.innerHTML = "";
  $("#modal-titel").textContent = "Archiv – " + d.ordner;
  const pdfs = d.eintraege.filter(e => e.name.slice(-4) === ".pdf");
  if (!pdfs.length) {
    inhalt.appendChild(el("div", { class: "leer" }, "Noch keine archivierten Prüfungen."));
  } else {
    const t = el("table", { class: "liste" },
      el("tr", {}, el("th", {}, "Lehrgang"), el("th", {}, "Datum"), el("th", {}, "Datei"),
        el("th", {}, "Erstellt"), el("th", {}, "Größe"), el("th", {}, "")));
    let letzterKurs = null;
    pdfs.forEach(e => {
      const neuerKurs = e.kurs !== letzterKurs;
      letzterKurs = e.kurs;
      const adresse = e.pfad.split("/").map(encodeURIComponent).join("/");
      t.appendChild(el("tr", { class: neuerKurs ? "block-zeile" : "" },
        el("td", {}, neuerKurs ? el("strong", {}, e.kurs || "—") : ""),
        el("td", {}, e.datum || "—"),
        el("td", {}, e.name),
        el("td", {}, e.zeit),
        el("td", {}, Math.round(e.groesse / 1024) + " kB"),
        el("td", {},
          IPAD ? null : el("button", { class: "knopf",
            onclick: () => window.open("/archiv/" + adresse, "_blank") }, "Anzeigen"),
          IPAD ? null : " ",
          IPAD ? null : el("button", { class: "knopf", title: "PDF in der Standardanwendung öffnen",
            onclick: () => sende("/api/oeffnen", { pfad: "archiv:" + e.pfad, modus: "datei" }) }, "PDF öffnen"),
          IPAD ? null : " ",
          IPAD ? null : el("button", { class: "knopf", title: "Datei im " + dateimanager() + " anzeigen",
            onclick: () => sende("/api/oeffnen", { pfad: "archiv:" + e.pfad, modus: "ordner" }) },
            "Im " + dateimanager() + " zeigen"),
          IPAD ? el("button", { class: "knopf", title: "Protokoll erneut erzeugen",
            onclick: async ev => {
              ev.target.disabled = true;
              try {
                const d = await hole("/api/archiv-laden?p=" + encodeURIComponent(e.pfad));
                const erg = window.OFFLINE.auswerten(d.pruefung);
                const blob = await window.OFFLINE.protokoll(d.pruefung, erg);
                dateiHerunterladen(blob, e.name.replace(/\.json$/, "") + ".pdf");
                toast("Protokoll gespeichert.", 4000);
              } catch (err) { toast("Nicht möglich: " + err.message, 6000); }
              ev.target.disabled = false;
            }}, "PDF") : null,
          IPAD ? " " : null,
          IPAD ? el("button", { class: "knopf", title: "Diese Prüfung als Datei sichern",
            onclick: async () => {
              try {
                const d = await hole("/api/archiv-laden?p=" + encodeURIComponent(e.pfad));
                const alt = S; S = d.pruefung; pruefungExportieren(); S = alt;
              } catch (err) { toast("Nicht möglich: " + err.message, 5000); }
            }}, "Als Datei sichern") : null,
          " ",
          el("button", { class: "knopf",
            title: "Diese Prüfung wieder öffnen, korrigieren und neu ausgeben",
            onclick: async () => {
              if (!confirm("Diese Prüfung zur Korrektur öffnen?\n\n" + e.name
                  + "\n\nDie aktuelle Prüfung bleibt unter „Entwürfe“ erhalten. "
                  + "Beim Archivieren entsteht eine zusätzliche Datei, "
                  + "das vorhandene Protokoll bleibt unverändert.")) return;
              try {
                const d = await hole("/api/archiv-laden?p=" + adresse);
                const geladen = Object.assign({}, d.pruefung);
                geladen._id = "E" + Date.now().toString(36);
                delete geladen._archiviert;
                $("#modal").hidden = true;
                uebernehmePruefung(geladen,
                  "Prüfung aus dem Archiv geöffnet – beim Archivieren entsteht eine neue Datei.");
              } catch (err) { toast("Laden nicht möglich: " + err.message, 6000); }
            }}, "Zur Korrektur öffnen"))));
    });
    inhalt.appendChild(t);
  }
  $("#modal").hidden = false;
}

/* ----------------------------------------------------------- Entwürfe */
/* Jeder Zwischenstand liegt unter seiner eigenen Kennung. So lassen sich
   mehrere Prüflinge nebeneinander führen, und nichts geht verloren. */
async function zeigeEntwuerfe() {
  $("#modal-titel").textContent = "Entwürfe – begonnene Prüfungen";
  const inhalt = $("#modal-inhalt"); inhalt.innerHTML = "";
  inhalt.appendChild(el("div", { class: "leer" }, "wird geladen …"));
  $("#modal").hidden = false;

  let d;
  try { d = await hole("/api/entwuerfe"); }
  catch (e) {
    inhalt.innerHTML = "";
    inhalt.appendChild(el("div", { class: "leer" }, "Fehler: " + e.message));
    return;
  }
  inhalt.innerHTML = "";
  inhalt.appendChild(el("p", { class: "klein" },
    "Jede begonnene Prüfung wird laufend gesichert. „Öffnen“ wechselt zu ihr – "
    + "die gerade bearbeitete bleibt dabei ebenfalls erhalten."));
  inhalt.appendChild(el("div", { style: "display:flex;gap:8px;flex-wrap:wrap;margin:10px 0 14px" },
    el("button", { class: "knopf", title: "Die aktuelle Prüfung als Datei herunterladen",
      onclick: pruefungExportieren }, "Aktuelle Prüfung als Datei sichern"),
    el("button", { class: "knopf", title: "Eine solche Datei wieder einlesen",
      onclick: pruefungImportieren }, "Sicherungsdatei öffnen")));

  const eintraege = d.entwuerfe || [];
  if (!eintraege.length) {
    inhalt.appendChild(el("div", { class: "leer" }, "Noch keine Entwürfe."));
    return;
  }
  const t = el("table", { class: "liste" },
    el("tr", {}, el("th", {}, "Prüfling"), el("th", {}, "Lehrgang"), el("th", {}, "Datum"),
      el("th", {}, "Stand"), el("th", {}, "Zuletzt"), el("th", {}, "")));
  eintraege.forEach(e => {
    const aktuell = e.id === S._id;
    t.appendChild(el("tr", { class: aktuell ? "block-zeile" : "" },
      el("td", {}, el("strong", {}, e.name),
        aktuell ? el("span", { class: "merker gut klein-merker" }, "geöffnet") : null,
        e.archiviert ? el("span", { class: "merker klein-merker" }, "archiviert") : null),
      el("td", {}, e.lehrgang || "—"),
      el("td", {}, (e.datum || "").split("-").reverse().join(".") || "—"),
      el("td", {}, "Schritt " + (e.schritt + 1)),
      el("td", {}, e.zeit),
      el("td", {},
        aktuell ? el("span", { class: "klein" }, "wird bearbeitet")
          : el("button", { class: "knopf haupt", onclick: async () => {
              try {
                const g = await hole("/api/entwurf?id=" + encodeURIComponent(e.id));
                $("#modal").hidden = true;
                uebernehmePruefung(g, "Entwurf geöffnet: " + e.name);
              } catch (err) { toast("Öffnen nicht möglich: " + err.message, 5000); }
            }}, "Öffnen"),
        " ",
        el("button", { class: "knopf loeschen", disabled: aktuell,
          title: aktuell ? "Die gerade bearbeitete Prüfung lässt sich nicht löschen"
                         : "Diesen Entwurf endgültig löschen",
          onclick: async () => {
            if (!confirm("Entwurf endgültig löschen?\n\n" + e.name
                + (e.archiviert ? "\n\nDas archivierte Protokoll bleibt erhalten." : ""))) return;
            try {
              await sende("/api/entwurf-loeschen", { id: e.id });
              toast("Entwurf gelöscht.");
              zeigeEntwuerfe();
            } catch (err) { toast("Löschen nicht möglich: " + err.message, 5000); }
          }}, "Löschen"))));
  });
  inhalt.appendChild(t);
}

/* --------------------------------------------------------------- Start */
async function start() {
  try { STAMM = await hole("/api/stammdaten"); }
  catch (e) {
    document.body.innerHTML = "<p style='padding:40px'>Server nicht erreichbar: " + e.message + "</p>";
    return;
  }
  $("#kopf-schule").textContent = STAMM.einstellungen.schule + " · " + STAMM.einstellungen.lehrgangsbezeichnung;
  const pr = STAMM.einstellungen.protokoll || {};
  const siegel = $("#siegel");
  if (siegel) {
    siegel.textContent = "© " + (pr.urheber || "") + " · erstellt von " +
      (pr.erstellt_von || "") + " · Version " + (pr.version || "");
  }
  /* Zwei Quellen: der Server-Entwurf und die Sicherung im Browser. Genommen
     wird der neuere Stand – nach einem Absturz ist das die Browser-Sicherung. */
  let entwurf = null;
  try { entwurf = await hole("/api/entwurf"); } catch (e) {}
  const lokal = lokalLesen();
  const brauchbar = x => x && x.kopf && x.stationen;
  let quelle = null, meldung = "";
  if (brauchbar(lokal) && (!brauchbar(entwurf) || (lokal._stand || 0) > (entwurf._stand || 0))) {
    quelle = lokal;
    meldung = "Eingaben aus der Browser-Sicherung wiederhergestellt – "
            + "sie hatten es nicht mehr bis zum Programm geschafft.";
  } else if (brauchbar(entwurf)) {
    quelle = entwurf;
  }
  if (quelle && quelle.struktur_version && quelle.struktur_version !== STAMM.struktur_version) {
    // Niemals stillschweigend verwerfen – das wäre eine ganze Prüfung.
    const k = quelle.kopf || {};
    const wer = ((k.vorname || "") + " " + (k.nachname || "")).trim() || "ohne Namen";
    quelle = confirm("Die Bewertungsbögen wurden geändert, seit diese Prüfung begonnen "
      + "wurde:\n\n" + wer + (k.lehrgang ? " · " + k.lehrgang : "")
      + "\n\nEntwurf trotzdem öffnen? Einzelne Bewertungen können dann an einer "
      + "anderen Stelle stehen – bitte den Bogen einmal durchsehen.\n\n"
      + "Abbrechen beginnt eine neue Prüfung; der Entwurf bleibt unter „Entwürfe“ erhalten.")
      ? quelle : null;
    if (!quelle) toast("Neue Prüfung begonnen – der alte Entwurf steht unter „Entwürfe“.", 7000);
  }
  if (quelle) {
    S = Object.assign(leerePruefung(), quelle);
    S.noten = S.noten || {};
    S.ko = S.ko || {};
    Object.keys(STATIONEN).forEach(k => {
      S.stationen[k] = Object.assign(leereStation(), S.stationen[k] || {});
      S.stationen[k].muendlich = Object.assign({ fragen: [], bewertung: {}, notizen: {},
        aufgedeckt: {}, steller: {} }, S.stationen[k].muendlich || {});
    });
    if (meldung) setTimeout(() => toast(meldung, 8000), 400);
  }
  if (!S._id) S._id = "E" + Date.now().toString(36);
  S.struktur_version = STAMM.struktur_version;
  S.reihenfolge = S.reihenfolge || "rea";
  S.uhr = S.uhr || leereUhr();
  if (IPAD && !window.OFFLINE.dauerhaft) {
    const leiste = $("#verbindung-weg");
    if (leiste) {
      leiste.innerHTML = "";
      leiste.appendChild(el("strong", {}, "Dieses Gerät speichert nichts dauerhaft."));
      leiste.appendChild(el("span", {},
        " Safari erlaubt einer geöffneten Datei keinen Speicher. Die Prüfung lebt nur "
        + "in diesem Fenster – nach jeder Station „Daten als Datei sichern“."));
      leiste.appendChild(el("button", { class: "knopf", onclick: pruefungExportieren },
        "Daten als Datei sichern"));
      leiste.hidden = false;
      VERBINDUNG_OK = false;
    }
  }
  $("#btn-archiv").onclick = zeigeArchiv;
  const knopfEntwuerfe = $("#btn-entwuerfe");
  if (knopfEntwuerfe) knopfEntwuerfe.onclick = zeigeEntwuerfe;
  const knopfPflege = $("#btn-pflege");
  if (knopfPflege) knopfPflege.onclick = oeffnePflege;
  $("#btn-fragen").onclick = () => zeigeFragenDatenbank(aktuellesFachgespraech());
  $("#uhr-pause").onclick = uhrKnopf;
  const knopfNeustart = $("#uhr-neustart");
  if (knopfNeustart) knopfNeustart.onclick = uhrNeustart;
  window.addEventListener("scroll", uhrZeichnen, { passive: true });
  setInterval(uhrZeichnen, 1000);
  uhrZeichnen();
  $("#modal-zu").onclick = () => ($("#modal").hidden = true);
  $("#modal").addEventListener("click", e => { if (e.target.id === "modal") $("#modal").hidden = true; });
  if (!STAMM.fitz) toast("PyMuPDF fehlt – SAA-Anzeige und PDF-Export sind deaktiviert.", 7000);
  zeichneNavi();
  geheZu(S.schritt || 0);
}
start();
