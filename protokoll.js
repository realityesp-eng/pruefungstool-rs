/* Protokoll-PDF im Browser – für die iPad-Fassung.
   Erzeugt dasselbe Dokument wie server.py, nur ohne Server: gleicher Aufbau,
   gleiche Schriftgrößen, gleiche Kopf- und Fußzeile. Gezeichnet wird mit
   pdf-lib; statt der Haken ✓/✗ stehen die Wörter, weil die Standardschrift
   diese Zeichen nicht enthält. */
"use strict";

const PDF_STIL = {
  h1: { groesse: 19, fett: true,  farbe: [0.06, 0.09, 0.16], oben: 0,  unten: 2 },
  h2: { groesse: 13.5, fett: true, farbe: [0.06, 0.09, 0.16], oben: 15, unten: 4 },
  h3: { groesse: 11, fett: true,  farbe: [0.2, 0.25, 0.33],  oben: 9,  unten: 2 },
  h4: { groesse: 10, fett: true,  farbe: [0.2, 0.25, 0.33],  oben: 8,  unten: 1 },
  p:  { groesse: 9.5, fett: false, farbe: [0.07, 0.09, 0.15], oben: 2,  unten: 2 },
  sub: { groesse: 9, fett: false, farbe: [0.39, 0.45, 0.55], oben: 0, unten: 8 },
  klein: { groesse: 8.5, fett: false, farbe: [0.58, 0.64, 0.72], oben: 1, unten: 4 },
  frage: { groesse: 10, fett: false, farbe: [0.06, 0.09, 0.16], oben: 2, unten: 2 },
  antwort: { groesse: 9, fett: false, farbe: [0.2, 0.25, 0.33], oben: 2, unten: 2 },
  quelle: { groesse: 8, fett: false, farbe: [0.39, 0.45, 0.55], oben: 1, unten: 2 },
  notiz: { groesse: 9, fett: false, farbe: [0.49, 0.23, 0.93], oben: 2, unten: 2 },
  leise: { groesse: 8.5, fett: false, farbe: [0.58, 0.64, 0.72], oben: 1, unten: 2 },
  tabelle: { groesse: 9, fett: false, farbe: [0.07, 0.09, 0.15] }
};
const PDF_FARBE = {
  gruen: [0.08, 0.49, 0.24], rot: [0.73, 0.11, 0.11], grau: [0.42, 0.45, 0.50],
  gelb: [0.63, 0.41, 0.04], schwarz: [0.06, 0.09, 0.16], hell: [0.58, 0.64, 0.72]
};
const PDF_WERT = {
  korrekt: ["korrekt", "gruen"], fehlerhaft: ["fehlerhaft", "rot"],
  nicht_erforderlich: ["nicht erforderlich", "grau"],
  ja: ["ja", "rot"], nein: ["nein", "gruen"],
  vollstaendig: ["vollständig", "gruen"], teilweise: ["teilweise", "gelb"],
  nicht: ["nicht erhoben", "rot"]
};
const PDF_ANTWORT = { ja: ["beantwortet", "gruen"], teils: ["teilweise beantwortet", "gelb"],
                      nein: ["nicht beantwortet", "rot"] };

/* ---------------------------------------------------- Inhalt aufbauen */
function pdfDatumDe(wert) {
  const t = String(wert || "");
  return /^\d{4}-\d{2}-\d{2}$/.test(t) ? t.split("-").reverse().join(".") : t;
}
function pdfKomma(zahl, stellen) {
  if (zahl === null || zahl === undefined) return "–";
  const t = (typeof zahl === "number" && stellen !== undefined)
    ? zahl.toFixed(stellen) : String(zahl);
  return t.replace(".", ",");
}

function protokollBloecke(pruefung, ergebnis, einstellungen) {
  const b = [];
  const k = pruefung.kopf || {};
  const ablauf = pruefung.ablauf || [];
  const daten = pruefung.stationen || {};
  const g = ergebnis.gesamt;
  const name = ((k.vorname || "") + " " + (k.nachname || "")).trim();

  b.push({ t: "tabelle", spalten: [0.32, 0.68], zeilen: [
    ["Prüfungsvorsitzende:r", k.pruefer || "–"],
    ["Fachprüfer:in 1", k.fachpruefer1 || "–"],
    ["Fachprüfer:in 2", k.fachpruefer2 || "–"],
    ["Teamführer:in", name || "–"],
    ["Teamhelfer:in", k.teamhelfer || "–"],
    ["Lehrgang", k.lehrgang || "–"],
    ["Prüfungs-Nr. / Kennung", k.kennung || "–"],
    ["Datum", pdfDatumDe(k.datum) || "–"]
  ], erste_grau: true });

  b.push({ t: "h2", x: "Ablauf" });
  b.push({ t: "tabelle", spalten: [0.52, 0.48],
    zeilen: ablauf.map((a, i) => [(i + 1) + ". " + (a.titel || ""), a.untertitel || "–"]) });

  b.push({ t: "h2", x: "Ergebnis" });
  const noten = g.noten || {};
  const zeilen = [
    ["Checklisten", g.prozent_checkliste + " % (" + g.korrekt + " korrekt, " + g.teilweise
      + " teilweise, " + g.fehlerhaft + " fehlerhaft von " + g.gewertet
      + " gewerteten Punkten – " + pdfKomma(g.punkte) + " Punkte)"],
    ["Gesamtbeurteilung", g.prozent_regler + " %"],
    ["Fachgespräche", g.prozent_muendlich + " %"],
    [{ x: "Gesamt", fett: true }, { x: g.prozent_gesamt + " % (Bestehensgrenze "
      + g.grenze + " %)", fett: true }]
  ];
  (noten.teile || []).forEach(teil => zeilen.push(["Note " + teil.t,
    teil.note ? teil.note + " – " + teil.text : "–"]));
  if (noten.praktisch) {
    zeilen.push(["Note Praktische Prüfung", noten.praktisch + " – " + noten.praktisch_text
      + "   (aus Reanimation und Fallbeispiel: " + pdfKomma(noten.praktisch_durchschnitt, 1) + ")"]);
  }
  if (noten.note) {
    const herkunft = [noten.schriftlich ? "schriftlich " + noten.schriftlich : null,
                      noten.praktisch ? "praktisch " + noten.praktisch : null]
                     .filter(Boolean).join(" und ");
    zeilen.push([{ x: "Gesamtnote", fett: true },
      { x: noten.note + " – " + noten.text + "   (" + herkunft + ": "
          + pdfKomma(noten.durchschnitt, 1) + ")", fett: true }]);
  }
  zeilen.push([{ x: "Bewertung", fett: true },
    { x: g.bestanden ? "BESTANDEN" : "NICHT BESTANDEN", fett: true,
      farbe: g.bestanden ? "gruen" : "rot" }]);
  b.push({ t: "tabelle", spalten: [0.32, 0.68], zeilen: zeilen, erste_grau: true });

  if ((g.ko_kriterien || []).length) {
    b.push({ t: "h3", x: "Erfüllte K.-o.-Kriterien" });
    g.ko_kriterien.forEach(x => b.push({ t: "p", x: "•  " + x, farbe: "rot" }));
  }
  const nichtBestanden = (ergebnis.stationen || []).filter(x => x.nicht_bestanden);
  if (nichtBestanden.length) {
    b.push({ t: "h3", x: "Nicht bestandene Prüfungsteile" });
    nichtBestanden.forEach(st => {
      b.push({ t: "p", x: st.titel, farbe: "rot", fett: true });
      b.push({ t: "leise", x: st.begruendung || "ohne Begründung" });
    });
  }

  b.push({ t: "h2", x: "Dauer der Prüfung" });
  const dauerZeilen = [[{ x: "Abschnitt", fett: true }, { x: "von – bis", fett: true },
                        { x: "Dauer", fett: true }]];
  (ergebnis.bloecke || []).forEach(bl => {
    dauerZeilen.push([{ x: bl.titel + " gesamt", fett: true },
      (bl.start || "–") + " – " + (bl.ende || "–"), { x: bl.dauer_text, fett: true }]);
    (bl.stationen || []).forEach(st => dauerZeilen.push(
      ["      " + st.titel, (st.start || "–") + " – " + (st.ende || "–"), st.dauer_text]));
  });
  dauerZeilen.push([{ x: "Gesamte Prüfung", fett: true },
    (g.start || "–") + " – " + (g.ende || "–"), { x: g.dauer_text, fett: true }]);
  b.push({ t: "tabelle", spalten: [0.52, 0.24, 0.24], zeilen: dauerZeilen });

  (pruefung.zeitstrahl || []).forEach(strahl => {
    b.push({ t: "h2", x: "Zeitstrahl " + strahl.titel });
    b.push({ t: "sub", x: strahl.start + " – " + strahl.ende + " Uhr  •  "
      + strahl.dauer + " Minuten" });
    b.push({ t: "tabelle", spalten: [0.14, 0.14, 0.72],
      zeilen: (strahl.ereignisse || []).map(e => [e.minute + " min", e.uhrzeit, e.t]) });
  });

  if ((ergebnis.bloecke || []).length) {
    b.push({ t: "h2", x: "Ergebnis je Prüfungsteil" });
    const z = [];
    ergebnis.bloecke.forEach(bl => {
      z.push([{ x: bl.titel, fett: true },
        { x: bl.prozent === null ? "–" : bl.prozent + " %", fett: true }, ""]);
      (bl.anteile || []).forEach(an => z.push(
        ["      " + an.titel, an.prozent + " %", { x: "Gewicht " + an.gewicht + " %",
          stil: "leise" }]));
    });
    b.push({ t: "tabelle", spalten: [0.52, 0.24, 0.24], zeilen: z });
  }

  b.push({ t: "h2", x: "Ergebnis je Station" });
  const stZeilen = [[{ x: "Station", fett: true }, { x: "Checkliste", fett: true },
                     { x: "Beurteilung", fett: true }, { x: "Fachgespräch", fett: true }]];
  (ergebnis.stationen || []).forEach(st => stZeilen.push([
    st.titel + (st.untertitel ? " – " + st.untertitel : ""),
    st.gewertet ? st.prozent_checkliste + " % (" + st.korrekt + "/" + st.gewertet + ")" : "–",
    st.hat_regler ? st.prozent_regler + " %" : "–",
    st.hat_fragen ? st.prozent_muendlich + " % (" + st.fragen + " Fragen)" : "–"]));
  b.push({ t: "tabelle", spalten: [0.4, 0.2, 0.2, 0.2], zeilen: stZeilen });

  /* --------------------------------------------------- Stationen einzeln */
  ablauf.forEach((a, i) => {
    b.push({ t: "seitenwechsel" });
    const d = daten[a.id] || {};
    const erg = (ergebnis.stationen || []).find(x => x.id === a.id) || {};
    b.push({ t: "h2", x: (i + 1) + ". " + (a.titel || "") });
    b.push({ t: "sub", x: (a.untertitel ? a.untertitel + "  •  " : "")
      + "Dauer: " + (erg.dauer_text || "–") });
    if (d.rhythmus) {
      b.push({ t: "klein", x: "Rhythmus: "
        + (d.rhythmus === "schockbar" ? "schockbar" : "nicht schockbar") });
    }
    if (erg.nicht_bestanden) {
      b.push({ t: "p", x: "Dieser Prüfungsteil wurde nicht bestanden.", fett: true, farbe: "rot" });
      b.push({ t: "leise", x: erg.begruendung || "ohne Begründung" });
    }
    if ((erg.ko_kriterien || []).length) {
      b.push({ t: "klein", x: "K.-o.-Kriterien: " + erg.ko_kriterien.join(", ") });
    }
    const zeiten = d.zeiten || {};
    const zZeilen = (a.zeiten || []).filter(n => zeiten[n]).map(n => [n, zeiten[n]]);
    if (zZeilen.length) b.push({ t: "tabelle", spalten: [0.52, 0.48], zeilen: zZeilen });

    if (a.typ === "bogen") protokollBogen(b, a, d);
    else protokollFachgespraech(b, d);
  });

  /* ------------------------------------------------------------ Abschluss */
  b.push({ t: "seitenwechsel" });
  if (pruefung.bemerkungen) {
    b.push({ t: "h2", x: "Bemerkungen" });
    String(pruefung.bemerkungen).split("\n").forEach(z => b.push({ t: "p", x: z }));
  }
  const anlage = pruefung.saa_anhang || [];
  if (pruefung.saa_anhaengen && anlage.length) {
    b.push({ t: "klein", x: "Anlage: SAA und BPR 2025, Seite " + anlage.join(", ") + "." });
  }
  b.push({ t: "unterschrift", name: k.pruefer || "" });
  const pr = (einstellungen.protokoll || {});
  const jetzt = new Date();
  const zwei = n => String(n).padStart(2, "0");
  b.push({ t: "klein", x: "* = K.-o.-relevanter Prüfungspunkt  •  erstellt am "
    + zwei(jetzt.getDate()) + "." + zwei(jetzt.getMonth() + 1) + "." + jetzt.getFullYear()
    + " um " + zwei(jetzt.getHours()) + ":" + zwei(jetzt.getMinutes()) + " Uhr" });
  b.push({ t: "leise", x: "© " + (pr.urheber || "") + "  •  erstellt von "
    + (pr.erstellt_von || "") + "  •  Version " + (pr.version || "") });
  return b;
}

function protokollBogen(b, eintrag, d) {
  const ck = d.checkliste || {}, texte = d.texte || {}, auswahl = d.auswahl || {};
  const aktiv = d.abschnitte_aktiv || {};
  (eintrag.abschnitte || []).forEach(a => {
    if (a.optional && !aktiv[a.id]) {
      b.push({ t: "h4", x: a.titel || "" });
      b.push({ t: "klein", x: "nicht Bestandteil dieser Prüfung" });
      return;
    }
    b.push({ t: "h4", x: a.titel || "" });
    const zeilen = [];
    (a.items || []).forEach((it, i) => {
      if (it.nur_schockbar && d.rhythmus === "nicht_schockbar") return;
      const sid = a.id + "_" + i;
      const typ = it.typ || "dreiweg";
      if (typ === "text") {
        zeilen.push([it.t, texte[sid] || "–"]);
        return;
      }
      let beschriftung = it.t + (it.kritisch ? " *" : "");
      if (typ === "dreiweg_text" && texte[sid]) beschriftung += ": " + texte[sid];
      if (typ === "dreiweg_auswahl" && auswahl[sid]) {
        beschriftung += ": " + auswahl[sid];
        const zahl = (d.zahlen || {})[sid];
        if (zahl !== undefined && zahl !== "") {
          beschriftung += " " + zahl + " " + ((it.zusatz_zahl || {}).beschriftung || "");
        }
      }
      if ((d.stempel || {})[sid]) beschriftung += "   [" + d.stempel[sid] + " Uhr]";
      if (typ === "teilweise" && ck[sid] === "teilweise") {
        const gemacht = (d.teile || {})[sid] || {};
        const ja = (it.teile || []).filter(x => gemacht[x.k]).map(x => x.k);
        const nein = (it.teile || []).filter(x => !gemacht[x.k]).map(x => x.k);
        beschriftung += "  (erhoben: " + (ja.join(", ") || "–")
          + " | nicht erhoben: " + (nein.join(", ") || "–") + ")";
      }
      const wert = PDF_WERT[ck[sid]];
      zeilen.push([beschriftung,
        wert ? { x: wert[0], farbe: wert[1] } : { x: "– nicht bewertet", farbe: "hell" }]);
    });
    if (zeilen.length) b.push({ t: "tabelle", spalten: [0.72, 0.28], zeilen: zeilen });
    const notiz = (d.anmerkungen || {})[a.id];
    if (notiz) b.push({ t: "notiz", x: "Anmerkung: " + notiz });
  });

  const regler = d.regler || {};
  const namen = {};
  (eintrag.regler || []).forEach(r => (namen[r.id] = r.t));
  const rZeilen = Object.keys(regler).filter(id => namen[id]).map(id => {
    const w = Math.max(0, Math.min(10, Math.round(regler[id])));
    return [namen[id], "#".repeat(w) + "-".repeat(10 - w) + "   " + regler[id] + "/10"];
  });
  if (rZeilen.length) {
    b.push({ t: "h4", x: "Gesamtbeurteilung (0–10)" });
    b.push({ t: "tabelle", spalten: [0.72, 0.28], zeilen: rZeilen, einfach: true });
  }
}

function protokollFachgespraech(b, d) {
  const m = d.muendlich || {};
  const doku = d.doku_vollstaendig;
  if (doku === "ja" || doku === "nein") {
    b.push({ t: "p", x: "Dokumentation vollständig: " + doku,
      farbe: doku === "ja" ? "gruen" : "rot", fett: true });
    if (doku === "nein") b.push({ t: "leise", x: d.doku_maengel || "ohne Angabe" });
  }
  if (d.notiz) b.push({ t: "notiz", x: "Notiz zum Gespräch: " + d.notiz });
  const fragen = m.fragen || [];
  if (!fragen.length) b.push({ t: "klein", x: "Keine Fragen erfasst." });
  fragen.forEach((fr, i) => {
    const kat = (m.antwort || {})[String(i)];
    const note = (m.bewertung || {})[String(i)];
    let kopf = "Frage " + (i + 1);
    const wer = (m.steller || {})[String(i)];
    if (wer) kopf += "  •  gestellt von: " + wer;
    if (kat && PDF_ANTWORT[kat]) kopf += "  •  " + PDF_ANTWORT[kat][0];
    else if (note !== undefined) kopf += "  •  Bewertung: " + note + "/10";
    if (fr.eigene) kopf += "  •  eigene Frage";
    b.push({ t: "h4", x: kopf });
    b.push({ t: "frage", x: fr.frage || "" });
    b.push({ t: "antwort", x: "Erwartete Antwort: " + (fr.antwort || "") });
    if (fr.quelle) b.push({ t: "quelle", x: "Quelle: " + fr.quelle });
    const notiz = (m.notizen || {})[String(i)];
    if (notiz) b.push({ t: "notiz", x: "Notiz: " + notiz });
  });
  const rollen = { fachpruefer1: "Fachprüfer:in 1", fachpruefer2: "Fachprüfer:in 2" };
  const pruefer = (m.pruefer || []).filter(p => p && (p.bewertung || (p.notiz || "").trim()
    || (p.frage || "").trim()));
  if (pruefer.length) {
    b.push({ t: "h3", x: "Fragen der Fachprüfer:innen" });
    b.push({ t: "tabelle", spalten: [0.72, 0.28], zeilen: pruefer.map(p => {
      let wer = p.name || p.steller || rollen[p.rolle] || "Fachprüfer:in";
      if (p.name && rollen[p.rolle]) wer += " (" + rollen[p.rolle] + ")";
      const zusatz = [p.frage, p.notiz].filter(x => (x || "").trim());
      if (zusatz.length) wer += "\n" + zusatz.join(" – ");
      const a = PDF_ANTWORT[p.bewertung];
      return [wer, a ? { x: a[0], farbe: a[1] } : { x: "– nicht bewertet", farbe: "hell" }];
    }) });
  }
}

/* ------------------------------------------------------------- Zeichnen */
async function protokollPdf(pruefung, ergebnis, einstellungen, logoDaten) {
  const L = window.PDFLib;
  if (!L) throw new Error("Die PDF-Bibliothek fehlt in dieser Datei.");
  const dok = await L.PDFDocument.create();
  const normal = await dok.embedFont(L.StandardFonts.Helvetica);
  const fett = await dok.embedFont(L.StandardFonts.HelveticaBold);
  let logo = null;
  if (logoDaten) {
    try { logo = await dok.embedPng(logoDaten); } catch (e) { logo = null; }
  }

  const pr = einstellungen.protokoll || {};
  const rand = pr.rand || {};
  const links = rand.links || 71, rechts = rand.rechts || 42.5;
  const oben = rand.oben || 76.5, unten = rand.unten || 34;
  const blatt = { b: 595.28, h: 841.89 };
  const breite = blatt.b - links - rechts;
  const farbe = n => {
    const c = Array.isArray(n) ? n : (PDF_FARBE[n] || PDF_FARBE.schwarz);
    return L.rgb(c[0], c[1], c[2]);
  };

  let seite = null, y = 0;
  const seiten = [];
  const neueSeite = () => {
    seite = dok.addPage([blatt.b, blatt.h]);
    seiten.push(seite);
    y = blatt.h - oben;
  };
  const platz = hoehe => { if (y - hoehe < unten + 14) neueSeite(); };

  /* Text umbrechen */
  const umbrechen = (text, schrift, groesse, maxBreite) => {
    const zeilen = [];
    String(text === null || text === undefined ? "" : text).split("\n").forEach(absatz => {
      const woerter = absatz.split(/\s+/).filter(x => x.length);
      if (!woerter.length) { zeilen.push(""); return; }
      let zeile = "";
      woerter.forEach(wort => {
        const probe = zeile ? zeile + " " + wort : wort;
        if (schrift.widthOfTextAtSize(probe, groesse) <= maxBreite) zeile = probe;
        else { if (zeile) zeilen.push(zeile); zeile = wort; }
      });
      if (zeile) zeilen.push(zeile);
    });
    return zeilen;
  };

  /* Die Standardschrift kann nur WinAnsi. Was darin fehlt, wird ersetzt;
     Gedankenstrich, Anfuehrungszeichen und Aufzaehlungspunkt bleiben erhalten. */
  const ERLAUBT = new RegExp("[^\\u0020-\\u007E\\u00A0-\\u00FF\\n"
    + "\\u20AC\\u201A\\u0192\\u201E\\u2026\\u2020\\u2021\\u02C6\\u2030\\u0160\\u2039\\u0152\\u017D"
    + "\\u2018\\u2019\\u201C\\u201D\\u2022\\u2013\\u2014\\u02DC\\u2122\\u0161\\u203A\\u0153\\u017E\\u0178]", "g");
  const ERSATZ = [["\\u2713", "+"], ["\\u2717", "x"], ["\\u2011", "-"], ["\\u00A0", " "]];
  const sauber = t => {
    let x = String(t === null || t === undefined ? "" : t);
    ERSATZ.forEach(e => { x = x.replace(new RegExp(e[0], "g"), e[1]); });
    return x.replace(ERLAUBT, "");
  };

  const schreibe = (text, { groesse, fett: istFett, farbe: f, x = links, maxBreite = breite }) => {
    const schrift = istFett ? fett : normal;
    const zeilen = umbrechen(sauber(text), schrift, groesse, maxBreite);
    const zeilenhoehe = groesse * 1.25;
    zeilen.forEach(z => {
      platz(zeilenhoehe);
      seite.drawText(z, { x: x, y: y - groesse, size: groesse, font: schrift, color: farbe(f) });
      y -= zeilenhoehe;
    });
    return zeilen.length;
  };

  neueSeite();
  const bloecke = protokollBloecke(pruefung, ergebnis, einstellungen);
  bloecke.forEach(bl => {
    if (bl.t === "seitenwechsel") { neueSeite(); return; }
    if (bl.t === "abstand") { y -= bl.h || 8; return; }

    if (bl.t === "unterschrift") {
      platz(96);
      y -= 14;
      seite.drawText("Unterschrift", { x: links, y: y - 10, size: 9.5, font: fett,
        color: farbe("schwarz") });
      y -= 14;
      schreibe("Die Richtigkeit des Protokolls und das Ergebnis werden bestätigt.",
        PDF_STIL.leise);
      y -= 44;
      const halb = breite / 2 - 10;
      seite.drawLine({ start: { x: links, y: y }, end: { x: links + halb, y: y },
        thickness: 0.7, color: farbe("hell") });
      seite.drawLine({ start: { x: links + breite / 2 + 10, y: y },
        end: { x: links + breite, y: y }, thickness: 0.7, color: farbe("hell") });
      y -= 12;
      seite.drawText("Ort, Datum", { x: links, y: y, size: 9, font: normal,
        color: farbe("grau") });
      seite.drawText("Prüfungsvorsitzende:r" + (bl.name ? " (" + sauber(bl.name) + ")" : ""),
        { x: links + breite / 2 + 10, y: y, size: 9, font: normal, color: farbe("grau") });
      y -= 16;
      return;
    }

    if (bl.t === "tabelle") {
      const groesse = PDF_STIL.tabelle.groesse;
      const anteile = bl.spalten || [1];
      bl.zeilen.forEach(zeile => {
        const felder = zeile.map((feld, i) => {
          const o = (feld && typeof feld === "object") ? feld : { x: feld };
          const stil = o.stil ? PDF_STIL[o.stil] : null;
          const g = stil ? stil.groesse : groesse;
          const schrift = o.fett ? fett : normal;
          const w = anteile[i] * breite - 6;
          return { zeilen: umbrechen(sauber(o.x), schrift, g, w), groesse: g,
                   fett: !!o.fett, farbe: o.farbe || (stil ? stil.farbe : null)
                     || (bl.erste_grau && i === 0 ? "grau" : PDF_STIL.tabelle.farbe), w: w };
        });
        const hoehe = Math.max.apply(null, felder.map(f => f.zeilen.length * f.groesse * 1.2)) + 3;
        platz(hoehe);
        let x = links;
        felder.forEach((f, i) => {
          let yy = y;
          f.zeilen.forEach(z => {
            seite.drawText(z, { x: x + 2, y: yy - f.groesse, size: f.groesse,
              font: f.fett ? fett : normal, color: farbe(f.farbe) });
            yy -= f.groesse * 1.2;
          });
          x += anteile[i] * breite;
        });
        y -= hoehe;
        if (!bl.einfach) {
          seite.drawLine({ start: { x: links, y: y + 1 }, end: { x: links + breite, y: y + 1 },
            thickness: 0.3, color: L.rgb(0.93, 0.95, 0.97) });
        }
      });
      y -= 4;
      return;
    }

    const stil = PDF_STIL[bl.t] || PDF_STIL.p;
    y -= stil.oben || 0;
    schreibe(bl.x, { groesse: stil.groesse, fett: bl.fett !== undefined ? bl.fett : stil.fett,
      farbe: bl.farbe || stil.farbe });
    y -= stil.unten || 0;
  });

  /* Kopf- und Fußzeile auf jede Seite */
  const stand = "Stand: " + new Date().toLocaleDateString("de-DE");
  const zustaendig = pr.zustaendig || "";
  const titel = pr.titel || "Prüfungsprotokoll";
  const unterzeile = einstellungen.lehrgangsbezeichnung || "";
  seiten.forEach((s, i) => {
    const xRechts = blatt.b - rechts;
    const linieY = blatt.h - oben + 8.5;
    if (logo) {
      const lb = 118, lh = 118 * 256 / 710;
      s.drawImage(logo, { x: xRechts - lb, y: linieY + 2, width: lb, height: lh });
    }
    s.drawText(sauber(unterzeile), { x: links, y: linieY + 26, size: 7.5, font: normal,
      color: farbe("grau") });
    s.drawText(sauber(titel), { x: links, y: linieY + 8, size: 17, font: fett,
      color: farbe("schwarz") });
    s.drawLine({ start: { x: links, y: linieY }, end: { x: xRechts, y: linieY },
      thickness: 0.7, color: farbe("schwarz") });
    const fussY = 20;
    s.drawText(stand, { x: links, y: fussY, size: 8, font: normal, color: farbe("grau") });
    const mitte = normal.widthOfTextAtSize(sauber(zustaendig), 8);
    s.drawText(sauber(zustaendig), { x: (links + xRechts - mitte) / 2, y: fussY, size: 8,
      font: normal, color: farbe("grau") });
    const nummer = "Seite " + (i + 1) + " von " + seiten.length;
    s.drawText(nummer, { x: xRechts - normal.widthOfTextAtSize(nummer, 8), y: fussY,
      size: 8, font: normal, color: farbe("grau") });
  });

  dok.setTitle(sauber(titel + " – " + (((pruefung.kopf || {}).vorname || "") + " "
    + ((pruefung.kopf || {}).nachname || "")).trim()));
  dok.setAuthor(sauber(pr.erstellt_von || ""));
  dok.setSubject(sauber(einstellungen.lehrgangsbezeichnung || ""));
  dok.setProducer("Prüfungstool RS " + (pr.version || "") + " (iPad)");
  return dok.save();
}
