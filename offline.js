/* Offline-Unterbau für die iPad-Fassung.
   Das Programm läuft hier ohne Server: alle Schnittstellen werden im Browser
   beantwortet, die Auswertung rechnet dieselben Zahlen wie server.py.
   Was ein Server bräuchte – SAA/BPR- und Lehrbuchanzeige, Fall-PDFs, das
   Protokoll-PDF – entfällt; dafür gibt es den Export zum Mac. */
"use strict";

(function () {
  if (typeof OFFLINE_DATEN === "undefined") return;   // normale Fassung am Mac

  /* Eingebettete Unterlagen: SAA/BPR-Seiten und Fall-PDFs als Bilder */
  const UNTERLAGEN = (function () {
    if (window.RS_UNTERLAGEN) return window.RS_UNTERLAGEN;   // Web-Fassung: aus dem Gerät
    const knoten = document.getElementById("rs-unterlagen");
    if (!knoten) return null;
    try { return JSON.parse(knoten.textContent); } catch (e) { return null; }
  })();

  function fallDateien(fallId) {
    const liste = (UNTERLAGEN && UNTERLAGEN.faelle && UNTERLAGEN.faelle[fallId]) || [];
    return liste.map((d, i) => ({
      name: d.name, endung: ".pdf", art: d.art, groesse: 0,
      lokal_verfuegbar: true, seiten: (d.seiten || []).length,
      pfad: fallId + "|" + i
    }));
  }

  function bild(art, a, b) {
    if (!UNTERLAGEN) return "";
    if (art === "saa") return UNTERLAGEN.saa[String(a)] || "";
    if (art === "fall") {
      const [fallId, nr] = String(a).split("|");
      const datei = ((UNTERLAGEN.faelle || {})[fallId] || [])[+nr];
      if (!datei) return "";
      return (datei.seiten || [])[Math.max(0, (b || 1) - 1)] || "";
    }
    return "";
  }

  function buchSuche(begriff) {
    const seiten = OFFLINE_DATEN.buch_index || [];
    const b = String(begriff || "").trim().toLowerCase();
    if (!b || !seiten.length) return [];
    const treffer = [];
    for (let i = 0; i < seiten.length && treffer.length < 25; i++) {
      const low = seiten[i].toLowerCase();
      const pos = low.indexOf(b);
      if (pos < 0) continue;
      const von = Math.max(0, pos - 110);
      treffer.push({ seite: i + 1, text: seiten[i].slice(von, pos + 180).trim(),
                     anzahl: low.split(b).length - 1 });
    }
    treffer.sort((x, y) => y.anzahl - x.anzahl);
    return treffer;
  }

  /* ------------------------------------------------------------ Speicher */
  const SPEICHER = (function () {
    const ersatz = {};
    let echt = null;
    try {
      window.localStorage.setItem("__probe__", "1");
      window.localStorage.removeItem("__probe__");
      echt = window.localStorage;
    } catch (e) { echt = null; }
    return {
      dauerhaft: !!echt,
      lesen(k) {
        try { const t = echt ? echt.getItem(k) : ersatz[k];
              return t ? JSON.parse(t) : null; } catch (e) { return null; }
      },
      schreiben(k, wert) {
        const t = JSON.stringify(wert);
        try { if (echt) echt.setItem(k, t); else ersatz[k] = t; return true; }
        catch (e) { ersatz[k] = t; return false; }
      },
      loeschen(k) {
        try { if (echt) echt.removeItem(k); } catch (e) {}
        delete ersatz[k];
      },
      schluessel(praefix) {
        const l = [];
        if (echt) { for (let i = 0; i < echt.length; i++) {
          const k = echt.key(i); if (k && k.indexOf(praefix) === 0) l.push(k); } }
        Object.keys(ersatz).forEach(k => {
          if (k.indexOf(praefix) === 0 && l.indexOf(k) < 0) l.push(k); });
        return l;
      }
    };
  })();

  const SCHL = { entwurf: "rs_entwurf", entwuerfe: "rs_e_", archiv: "rs_a_",
                 eigene: "rs_eigene_fragen", kurse: "rs_kurse" };

  /* -------------------------------------------------------- Stammdaten */
  function kurse() {
    return SPEICHER.lesen(SCHL.kurse) || OFFLINE_DATEN.kurse.kurse || [];
  }
  function eigeneFragen() {
    return SPEICHER.lesen(SCHL.eigene) || OFFLINE_DATEN.eigene_fragen || {};
  }

  /* ------------------------------------------------- Auswertung (wie server.py) */
  const WERTUNG = { korrekt: 1, vollstaendig: 1, teilweise: 0.5, fehlerhaft: 0, nicht: 0 };
  const ANTWORT_WERT = { ja: 10, teils: 5, nein: 0 };
  const NOTENTEXT = { 1: "sehr gut", 2: "gut", 3: "befriedigend",
                      4: "ausreichend", 5: "mangelhaft", 6: "ungenügend" };
  const PRAKTISCHE_TEILE = ["reanimation", "fallbeispiel"];

  function minuten(a, b) {
    if (!a || !b) return null;
    const x = String(a).split(":"), y = String(b).split(":");
    const h1 = +x[0], m1 = +x[1], h2 = +y[0], m2 = +y[1];
    if ([h1, m1, h2, m2].some(isNaN)) return null;
    let d = (h2 * 60 + m2) - (h1 * 60 + m1);
    if (d < 0) d += 24 * 60;
    return d;
  }
  function dauerText(m) {
    if (m === null || m === undefined) return "–";
    if (m < 60) return m + " min";
    return Math.floor(m / 60) + " h " + String(m % 60).padStart(2, "0") + " min (" + m + " min)";
  }
  const prozent = (teil, ganz) => ganz ? Math.round(teil / ganz * 1000) / 10 : 0;

  function ganzeNote(werte) {
    const w = werte.filter(x => typeof x === "number");
    if (!w.length) return [null, null];
    const schnitt = Math.round(w.reduce((a, b) => a + b, 0) / w.length * 100) / 100;
    return [Math.floor(schnitt + 0.5), schnitt];
  }

  function notenAuswerten(pruefung) {
    const e = OFFLINE_DATEN.einstellungen.noten || {};
    const teile = e.teile || [];
    const eingetragen = pruefung.noten || {};
    const einzeln = [], werte = [];
    teile.forEach(teil => {
      let note = parseInt(eingetragen[teil.id], 10);
      if (isNaN(note) || note < 1 || note > 6) note = null;
      einzeln.push({ id: teil.id, t: teil.t, note: note, text: NOTENTEXT[note] || "" });
      if (note !== null) werte.push(note);
    });
    const nachId = {};
    einzeln.forEach(x => (nachId[x.id] = x.note));
    const [praktisch, praktischSchnitt] = ganzeNote(PRAKTISCHE_TEILE.map(i => nachId[i]));
    const schriftlich = nachId["schriftlich"];
    const [gerundet, schnitt] = ganzeNote([schriftlich, praktisch]);
    const grenze = e.nicht_bestanden_ab || 5;
    return {
      teile: einzeln,
      vollstaendig: werte.length === teile.length && teile.length > 0,
      durchschnitt: schnitt, note: gerundet, text: NOTENTEXT[gerundet] || "",
      praktisch: praktisch, praktisch_durchschnitt: praktischSchnitt,
      praktisch_text: NOTENTEXT[praktisch] || "", schriftlich: schriftlich,
      nicht_bestanden_teile: einzeln.filter(x => x.note !== null && x.note >= grenze).map(x => x.t)
    };
  }

  function muendlichWerte(m) {
    m = m || {};
    const fragen = m.fragen || [], bew = m.bewertung || {}, antw = m.antwort || {};
    const werte = [];
    for (let i = 0; i < fragen.length; i++) {
      const kat = antw[String(i)];
      if (kat in ANTWORT_WERT) werte.push(ANTWORT_WERT[kat]);
      else if (typeof bew[String(i)] === "number") werte.push(bew[String(i)]);
    }
    (m.pruefer || []).forEach(p => {
      if (p && p.bewertung in ANTWORT_WERT) werte.push(ANTWORT_WERT[p.bewertung]);
    });
    return werte;
  }

  function stationAuswerten(eintrag, daten, automatisch) {
    daten = daten || {};
    const ck = daten.checkliste || {};
    const gewertete = Object.keys(ck).map(k => ck[k]).filter(v => v in WERTUNG);
    const punkte = gewertete.reduce((a, v) => a + WERTUNG[v], 0);
    const korrekt = gewertete.filter(v => WERTUNG[v] === 1).length;
    const fehler = gewertete.filter(v => WERTUNG[v] === 0).length;
    const teils = gewertete.filter(v => WERTUNG[v] === 0.5).length;

    const reg = Object.keys(daten.regler || {})
      .filter(k => typeof daten.regler[k] === "number" && automatisch.indexOf(k) < 0)
      .map(k => daten.regler[k]);
    const m = daten.muendlich || {};
    const fragen = (m.fragen || []).concat((m.pruefer || []).filter(p => p && p.frage));
    const fw = muendlichWerte(m);

    const zeiten = daten.zeiten || {};
    const start = zeiten["Start"] || "", ende = zeiten["Ende"] || "";
    const d = minuten(start, ende);
    return {
      id: eintrag.id, titel: eintrag.titel || "", untertitel: eintrag.untertitel || "",
      block: eintrag.block || "",
      korrekt: korrekt, fehlerhaft: fehler, teilweise: teils,
      gewertet: gewertete.length, punkte: Math.round(punkte * 10) / 10,
      prozent_checkliste: prozent(punkte, gewertete.length),
      ko_kriterien: Object.keys(daten.ko || {}).filter(k => daten.ko[k]),
      nicht_bestanden: !!daten.nicht_bestanden, begruendung: daten.begruendung || "",
      hat_regler: reg.length > 0,
      prozent_regler: prozent(reg.reduce((a, b) => a + b, 0), reg.length * 10),
      hat_fragen: fw.length > 0, fragen: fragen.length,
      prozent_muendlich: prozent(fw.reduce((a, b) => a + b, 0), fw.length * 10),
      _reg: reg, _fw: fw, start: start, ende: ende, dauer: d, dauer_text: dauerText(d)
    };
  }

  function auswerten(pruefung) {
    const e = OFFLINE_DATEN.einstellungen;
    const gew = e.bewertung;
    const gStation = gew.gewicht_station || { haupt: 85, skill: 10, fachgespraech: 5 };
    const gInnen = gew.gewicht_innerhalb || { checkliste: 80, regler: 20 };
    const ablauf = pruefung.ablauf || [];
    const stationenDaten = pruefung.stationen || {};
    const automatisch = [];
    ablauf.forEach(a => (a.regler || []).forEach(r => {
      if (r.automatisch && automatisch.indexOf(r.id) < 0) automatisch.push(r.id); }));
    const stationen = ablauf.map(a =>
      stationAuswerten(a, stationenDaten[a.id], automatisch));

    stationen.forEach((st, i) => {
      const a = ablauf[i];
      st.rolle = a.rolle || (a.typ === "fg" ? "fachgespraech" : "haupt");
      if (st.rolle === "fachgespraech") {
        st.prozent = st.hat_fragen ? st.prozent_muendlich : null;
        return;
      }
      const teile = [], gewichte = [];
      if (st.gewertet) { teile.push(st.prozent_checkliste * gInnen.checkliste);
                         gewichte.push(gInnen.checkliste); }
      if (st.hat_regler) { teile.push(st.prozent_regler * gInnen.regler);
                           gewichte.push(gInnen.regler); }
      st.prozent = gewichte.length
        ? Math.round(teile.reduce((x, y) => x + y, 0) / gewichte.reduce((x, y) => x + y, 0) * 10) / 10
        : null;
    });

    const namen = { rea: "Reanimation", fall: "Fallbeispiel" };
    const folge = [];
    ablauf.forEach(a => { if (namen[a.block] && folge.indexOf(a.block) < 0) folge.push(a.block); });
    const bloecke = [];
    folge.forEach(blockId => {
      const teil = stationen.filter(x => x.block === blockId);
      if (!teil.length) return;
      const starts = teil.map(x => x.start).filter(Boolean).sort();
      const enden = teil.map(x => x.ende).filter(Boolean).sort();
      const bStart = starts[0] || "", bEnde = enden.length ? enden[enden.length - 1] : "";
      const dauer = minuten(bStart, bEnde);
      const anteile = [], gewichte = [], zusammen = [];
      teil.forEach(x => {
        if (x.prozent === null) return;
        const w = gStation[x.rolle] || 0;
        if (!w) return;
        anteile.push(x.prozent * w); gewichte.push(w);
        zusammen.push({ titel: x.titel, rolle: x.rolle, gewicht: w, prozent: x.prozent });
      });
      bloecke.push({
        id: blockId, titel: namen[blockId], start: bStart, ende: bEnde, dauer: dauer,
        dauer_text: dauerText(dauer),
        prozent: gewichte.length
          ? Math.round(anteile.reduce((a, b) => a + b, 0) / gewichte.reduce((a, b) => a + b, 0) * 10) / 10
          : null,
        anteile: zusammen,
        ueberzogen: dauer !== null && dauer > (gew.max_minuten_pro_teil || 45),
        stationen: teil.map(x => ({ id: x.id, titel: x.titel, untertitel: x.untertitel,
          start: x.start, ende: x.ende, dauer: x.dauer, dauer_text: x.dauer_text }))
      });
    });

    const summe = (l) => l.reduce((a, b) => a + b, 0);
    const alleReg = [].concat.apply([], stationen.map(x => x._reg));
    const alleFw = [].concat.apply([], stationen.map(x => x._fw));
    const punkte = summe(stationen.map(x => x.punkte));
    const gewertet = summe(stationen.map(x => x.gewertet));
    const werte = bloecke.map(b => b.prozent).filter(x => x !== null);
    const gesamt = werte.length ? Math.round(summe(werte) / werte.length * 10) / 10 : 0;

    let ko = Object.keys(pruefung.ko || {}).filter(k => pruefung.ko[k]);
    stationen.forEach(x => x.ko_kriterien.forEach(k => ko.push(x.titel + ": " + k)));
    const teileNichtBestanden = stationen.filter(x => x.nicht_bestanden).map(x => x.titel);
    const noten = notenAuswerten(pruefung);
    const bestanden = gesamt >= gew.bestehensgrenze_prozent && !ko.length
      && !teileNichtBestanden.length && !noten.nicht_bestanden_teile.length;

    const alleStarts = stationen.map(x => x.start).filter(Boolean).sort();
    let gStart = alleStarts[0] || "", gEnde = "";
    ablauf.forEach(a => {
      const z = (stationenDaten[a.id] || {}).zeiten || {};
      if (z["Ende der gesamten Prüfung"]) gEnde = z["Ende der gesamten Prüfung"];
    });
    if (!gEnde) {
      const alleEnden = stationen.map(x => x.ende).filter(Boolean).sort();
      gEnde = alleEnden.length ? alleEnden[alleEnden.length - 1] : "";
    }
    const gDauer = minuten(gStart, gEnde);
    stationen.forEach(x => { delete x._reg; delete x._fw; });

    return {
      stationen: stationen, bloecke: bloecke, gewichte: gStation,
      gesamt: {
        korrekt: summe(stationen.map(x => x.korrekt)),
        fehlerhaft: summe(stationen.map(x => x.fehlerhaft)),
        teilweise: summe(stationen.map(x => x.teilweise)),
        gewertet: gewertet, punkte: Math.round(punkte * 10) / 10,
        prozent_checkliste: prozent(punkte, gewertet),
        prozent_regler: prozent(summe(alleReg), alleReg.length * 10),
        prozent_muendlich: prozent(summe(alleFw), alleFw.length * 10),
        prozent_gesamt: gesamt, ko_kriterien: ko,
        teile_nicht_bestanden: teileNichtBestanden, bestanden: bestanden, noten: noten,
        grenze: gew.bestehensgrenze_prozent, max_minuten: gew.max_minuten_pro_teil || 45,
        start: gStart, ende: gEnde, dauer: gDauer, dauer_text: dauerText(gDauer)
      }
    };
  }

  /* --------------------------------------------------------- Fragenkatalog */
  function fragenkatalog() {
    const bank = OFFLINE_DATEN.fragen || {};
    const eigene = eigeneFragen();
    const faelle = {}, skills = {};
    (OFFLINE_DATEN.faelle.faelle || []).forEach(f => (faelle[f.id] = f.nr + ". " + f.titel));
    (OFFLINE_DATEN.skills.skills || []).forEach(s => (skills[s.id] = s.titel));
    const liste = [];
    const nimm = (fr, art, kennung, titel) => liste.push({
      frage: fr.frage || "", antwort: fr.antwort || "", quelle: fr.quelle || "",
      saa_seite: fr.saa_seite, buchsuche: fr.buchsuche, eigene: !!fr.eigene,
      art: art, kennung: kennung, herkunft: titel });
    Object.keys(bank.fragen || {}).forEach(k => {
      const art = (k in faelle) ? "fall" : (k in skills) ? "skill" : "fall";
      const titel = faelle[k] || (skills[k] ? "Skill: " + skills[k] : k);
      (bank.fragen[k] || []).forEach(fr => nimm(fr, art, k, titel));
    });
    Object.keys(bank.gruppen || {}).forEach(g => {
      const titel = g === "Skill" ? "Alle Skills" : "Gruppe: " + g;
      (bank.gruppen[g] || []).forEach(fr => nimm(fr, "gruppe", g, titel));
    });
    (bank.allgemein || []).forEach(fr => nimm(fr, "allgemein", "allgemein", "Allgemein"));
    Object.keys(eigene).forEach(k => {
      if (k.charAt(0) === "_") return;
      const titel = faelle[k] || (skills[k] ? "Skill: " + skills[k] : k);
      (eigene[k] || []).forEach(fr => nimm(Object.assign({}, fr, { eigene: true }), "eigene", k, titel));
    });
    const gesehen = {}, eindeutig = [];
    liste.forEach(fr => {
      const k = fr.frage + "|" + fr.art + "|" + fr.kennung;
      if (gesehen[k]) return;
      gesehen[k] = 1; eindeutig.push(fr);
    });
    return eindeutig;
  }

  /* ------------------------------------------------------------- Entwürfe */
  function entwuerfe() {
    return SPEICHER.schluessel(SCHL.entwuerfe).map(k => {
      const d = SPEICHER.lesen(k) || {};
      const kopf = d.kopf || {};
      const name = ((kopf.vorname || "") + " " + (kopf.nachname || "")).trim();
      return { id: d._id || k.slice(SCHL.entwuerfe.length), name: name || "ohne Namen",
        lehrgang: kopf.lehrgang || "", datum: kopf.datum || "", kennung: kopf.kennung || "",
        schritt: d.schritt || 0, stationen: (d.ablauf || []).length,
        archiviert: !!d._archiviert, stand: d._stand || 0,
        zeit: d._stand ? new Date(d._stand).toLocaleString("de-DE",
          { day: "2-digit", month: "2-digit", year: "numeric",
            hour: "2-digit", minute: "2-digit" }) : "—" };
    }).sort((a, b) => b.stand - a.stand);
  }

  /* --------------------------------------------------------------- Archiv */
  function archivListe() {
    return SPEICHER.schluessel(SCHL.archiv).map(k => {
      const d = SPEICHER.lesen(k) || {};
      const kopf = d.kopf || {};
      return { schluessel: k, daten: d,
        kurs: (kopf.lehrgang || "ohne Lehrgang").replace(/[^\wäöüÄÖÜß.-]+/g, "-"),
        datum: String(kopf.datum || "").slice(0, 10) };
    });
  }

  function base64ZuBytes(text) {
    const roh = atob(text);
    const bytes = new Uint8Array(roh.length);
    for (let i = 0; i < roh.length; i++) bytes[i] = roh.charCodeAt(i);
    return bytes;
  }

  async function protokollErzeugen(pruefung, ergebnis) {
    const logo = OFFLINE_DATEN.logo ? base64ZuBytes(OFFLINE_DATEN.logo) : null;
    const bytes = await protokollPdf(pruefung, ergebnis, OFFLINE_DATEN.einstellungen, logo);
    return new Blob([bytes], { type: "application/pdf" });
  }

  function archivieren(daten) {
    daten.ergebnis = auswerten(daten);
    daten.erstellt = new Date().toISOString().slice(0, 19);
    const kopf = daten.kopf || {};
    const name = ((kopf.nachname || "ohne").toUpperCase() + "_" + (kopf.vorname || "Angabe")
      + "_" + (kopf.lehrgang || "Lehrgang")).replace(/[^\wäöüÄÖÜß.-]+/g, "-");
    let schluessel = SCHL.archiv + name, zaehler = 2;
    while (SPEICHER.lesen(schluessel)) { schluessel = SCHL.archiv + name + "_" + zaehler; zaehler++; }
    const ok = SPEICHER.schreiben(schluessel, daten);
    daten._archiviert = true;
    SPEICHER.schreiben(SCHL.entwuerfe + (daten._id || "x"), daten);
    return { ok: true, pdf: name + ".json", ordner: "im Gerät gespeichert",
             ergebnis: daten.ergebnis, dauerhaft: ok && SPEICHER.dauerhaft };
  }

  /* --------------------------------------------------- Anfragen beantworten */
  function teile(pfad) {
    const i = pfad.indexOf("?");
    const weg = i < 0 ? pfad : pfad.slice(0, i);
    const q = {};
    if (i >= 0) pfad.slice(i + 1).split("&").forEach(p => {
      const [a, b] = p.split("=");
      q[decodeURIComponent(a)] = decodeURIComponent((b || "").replace(/\+/g, " "));
    });
    return [weg, q];
  }

  async function anfrage(pfad, optionen) {
    const [weg, q] = teile(pfad);
    const daten = optionen && optionen.body ? JSON.parse(optionen.body) : null;

    if (weg === "/api/stammdaten") {
      return {
        einstellungen: OFFLINE_DATEN.einstellungen,
        struktur_version: OFFLINE_DATEN.struktur_version,
        faelle: OFFLINE_DATEN.faelle.faelle || [],
        kurse: kurse(),
        pruefer: SPEICHER.lesen("rs_pruefer") || { vorsitz: [], fachpruefer: [] },
        skills: OFFLINE_DATEN.skills.skills || [],
        boegen: OFFLINE_DATEN.boegen.boegen || [],
        saa_verfuegbar: !!(UNTERLAGEN && Object.keys(UNTERLAGEN.saa || {}).length),
        buch_verfuegbar: !!(OFFLINE_DATEN.buch_index || []).length,
        fitz: true, dateimanager: "Dateien", quellen: [], offline: true,
        unterlagen: !!UNTERLAGEN
      };
    }
    if (weg === "/api/entwurf" && !daten) {
      if (q.id) {
        const d = SPEICHER.lesen(SCHL.entwuerfe + q.id);
        if (!d) throw new Error("Entwurf nicht gefunden");
        return d;
      }
      return SPEICHER.lesen(SCHL.entwurf) || {};
    }
    if (weg === "/api/entwurf" && daten) {
      SPEICHER.schreiben(SCHL.entwurf, daten);
      if (daten._id) SPEICHER.schreiben(SCHL.entwuerfe + daten._id, daten);
      return { ok: true };
    }
    if (weg === "/api/entwuerfe") return { entwuerfe: entwuerfe() };
    if (weg === "/api/entwurf-loeschen") {
      SPEICHER.loeschen(SCHL.entwuerfe + daten.id);
      return { ok: true };
    }
    if (weg === "/api/fragen") {
      const bank = OFFLINE_DATEN.fragen || {};
      const key = q.id || "";
      const fall = (OFFLINE_DATEN.faelle.faelle || []).find(f => f.id === key);
      const skill = (OFFLINE_DATEN.skills.skills || []).find(s => s.id === key);
      const gruppe = fall ? fall.gruppe : (skill ? "Skill" : null);
      return { eigene: eigeneFragen()[key] || [],
               fragen: (bank.fragen || {})[key] || [],
               gruppe: gruppe ? (bank.gruppen || {})[gruppe] || [] : [],
               allgemein: bank.allgemein || [] };
    }
    if (weg === "/api/fragenkatalog") return { fragen: fragenkatalog() };
    if (weg === "/api/buchsuche") return { treffer: buchSuche(q.q) };
    if (weg === "/api/falldateien") return { dateien: fallDateien(q.id || "") };
    if (weg === "/api/seitenzahl") return { seiten: 0 };
    if (weg === "/api/auswerten") return auswerten(daten);
    if (weg === "/api/abschliessen") {
      const a = archivieren(daten);
      try {
        a.blob = await protokollErzeugen(daten, daten.ergebnis);
        a.pdf = a.pdf.replace(/\.json$/, "") + ".pdf";
      } catch (e) {
        a.pdf_fehler = e.message;
      }
      return a;
    }
    if (weg === "/api/vorschau") {
      const erg = auswerten(daten);
      return { blob: await protokollErzeugen(daten, erg) };
    }
    if (weg === "/api/archiv") {
      return { ordner: "in diesem Gerät", eintraege: archivListe().map(x => ({
        name: x.schluessel.slice(SCHL.archiv.length) + ".json", pfad: x.schluessel,
        kurs: x.kurs, datum: x.datum, groesse: JSON.stringify(x.daten).length,
        zeit: (x.daten.erstellt || "").slice(0, 16).replace("T", " ") })) };
    }
    if (weg === "/api/archiv-laden") {
      const d = SPEICHER.lesen(q.p);
      if (!d) throw new Error("Prüfung nicht gefunden");
      return { pruefung: d };
    }
    if (weg === "/api/fragen-verlauf") {
      const gesucht = (q.lehrgang || "").trim().toLowerCase();
      const treffer = {};
      archivListe().forEach(x => {
        const kopf = x.daten.kopf || {};
        if (gesucht && (kopf.lehrgang || "").trim().toLowerCase() !== gesucht) return;
        const datum = String(kopf.datum || "").slice(0, 10);
        const gesehen = {};
        Object.keys(x.daten.stationen || {}).forEach(k => {
          ((x.daten.stationen[k].muendlich || {}).fragen || []).forEach(fr => {
            const t = (fr.frage || "").trim();
            if (!t || gesehen[t]) return;
            gesehen[t] = 1;
            const e = treffer[t] || (treffer[t] = { anzahl: 0, zuletzt: "" });
            e.anzahl++;
            if (datum > e.zuletzt) e.zuletzt = datum;
          });
        });
      });
      return { verlauf: treffer };
    }
    if (weg === "/api/kursuebersicht") {
      const kurse = {};
      archivListe().forEach(x => {
        const kopf = x.daten.kopf || {};
        const erg = x.daten.ergebnis || auswerten(x.daten);
        const g = erg.gesamt || {}, noten = g.noten || {};
        (kurse[x.kurs] = kurse[x.kurs] || []).push({
          name: ((kopf.vorname || "") + " " + (kopf.nachname || "")).trim() || "ohne Namen",
          kennung: kopf.kennung || "", datum: x.datum,
          prozent: g.prozent_gesamt, note: noten.note, praktisch: noten.praktisch,
          bestanden: !!g.bestanden, ko: (g.ko_kriterien || []).length,
          dauer_text: g.dauer_text || "–", pdf: "", abweichung: "",
          erstellt: (x.daten.erstellt || "").slice(0, 16).replace("T", " ") });
      });
      return { kurse: Object.keys(kurse).map(k => {
        const leute = kurse[k].sort((a, b) => (a.datum + a.name).localeCompare(b.datum + b.name));
        const noten = leute.map(x => x.note).filter(Boolean);
        const werte = leute.map(x => x.prozent).filter(x => typeof x === "number");
        const verteilung = {};
        [1, 2, 3, 4, 5, 6].forEach(n => (verteilung[n] = noten.filter(x => x === n).length));
        return { kurs: k, anzahl: leute.length,
          bestanden: leute.filter(x => x.bestanden).length,
          durchgefallen: leute.filter(x => !x.bestanden).length,
          notenschnitt: noten.length
            ? Math.round(noten.reduce((a, b) => a + b, 0) / noten.length * 100) / 100 : null,
          prozentschnitt: werte.length
            ? Math.round(werte.reduce((a, b) => a + b, 0) / werte.length * 10) / 10 : null,
          verteilung: verteilung,
          von: leute.map(x => x.datum).sort()[0] || "",
          bis: leute.map(x => x.datum).sort().pop() || "",
          teilnehmende: leute };
      }).sort((a, b) => (b.bis || "").localeCompare(a.bis || "")) };
    }
    if (weg === "/api/eigene-frage") {
      const bestand = eigeneFragen();
      const liste = bestand[daten.id] = bestand[daten.id] || [];
      if (!liste.some(x => x.frage === daten.frage)) {
        liste.push({ frage: daten.frage, antwort: daten.antwort || "", eigene: true });
      }
      SPEICHER.schreiben(SCHL.eigene, bestand);
      return { ok: true, anzahl: liste.length };
    }
    if (weg === "/api/eigene-frage-loeschen") {
      const bestand = eigeneFragen();
      bestand[daten.id] = (bestand[daten.id] || []).filter(x => x.frage !== daten.frage);
      if (!bestand[daten.id].length) delete bestand[daten.id];
      SPEICHER.schreiben(SCHL.eigene, bestand);
      return { ok: true };
    }
    if (weg === "/api/kurs-merken") {
      const liste = kurse().slice();
      const name = (daten.name || "").trim();
      if (name && !liste.some(k => (k.name || "").trim().toLowerCase() === name.toLowerCase())) {
        liste.push({ name: name, start: "", ende: "" });
        SPEICHER.schreiben(SCHL.kurse, liste);
      }
      return { ok: true, kurse: liste };
    }
    if (weg === "/api/pflege/daten") {
      return { faelle: OFFLINE_DATEN.faelle, skills: OFFLINE_DATEN.skills,
               fragen: OFFLINE_DATEN.fragen, eigene_fragen: eigeneFragen(),
               kurse: { kurse: kurse() }, einstellungen: OFFLINE_DATEN.einstellungen,
               boegen: (OFFLINE_DATEN.boegen.boegen || []).map(b => ({
                 id: b.id, titel: b.titel || b.id,
                 abschnitte: (b.abschnitte || []).map(a => ({ id: a.id, titel: a.titel || a.id }))
               })) };
    }
    if (weg === "/api/oeffnen") return { ok: true };
    throw new Error("In der iPad-Fassung nicht verfügbar: " + weg);
  }

  window.OFFLINE = { anfrage: anfrage, dauerhaft: SPEICHER.dauerhaft,
                     speicher: SPEICHER, auswerten: auswerten, bild: bild,
                     unterlagen: !!UNTERLAGEN, protokoll: protokollErzeugen };
})();
