/* Fragen-Datenbank: durchsuchbarer Katalog aller Fragen.
   Aufruf aus dem Kopf der App (nur Nachschlagen) oder aus einem Fachgespräch
   (dann lassen sich Fragen direkt zur laufenden Prüfung hinzufügen). */
"use strict";

let KATALOG = null;

const ARTEN = [
  { id: "alle",      t: "Alle" },
  { id: "fall",      t: "Fälle" },
  { id: "skill",     t: "Skills" },
  { id: "gruppe",    t: "Gruppen" },
  { id: "allgemein", t: "Allgemein" },
  { id: "eigene",    t: "Eigene" }
];

/* Suchtext vereinheitlichen. Zwei Schreibweisen werden verglichen, damit sowohl
   „ödem“ als auch „oedem“ und „odem“ zum Treffer führen:
     „ae“: ä → ae, ö → oe, ü → ue, ß → ss
     „roh“: nur Akzente entfernen (ä → a, ö → o, ü → u, ß → ss)
   Die Rückgabe enthält zusätzlich, welcher Buchstabe im Original zu welchem
   normalisierten Zeichen gehört – daraus wird die Hervorhebung berechnet. */
function normMitIndex(text, modus) {
  text = String(text || "");
  let norm = "";
  const karte = [];
  for (let i = 0; i < text.length; i++) {
    let c = text.charAt(i).toLowerCase();
    let ersatz;
    if (modus === "ae" && c === "ä") ersatz = "ae";
    else if (modus === "ae" && c === "ö") ersatz = "oe";
    else if (modus === "ae" && c === "ü") ersatz = "ue";
    else if (c === "ß") ersatz = "ss";
    else ersatz = c.normalize("NFD").replace(/[̀-ͯ]/g, "");
    for (let k = 0; k < ersatz.length; k++) { norm += ersatz.charAt(k); karte.push(i); }
  }
  return { norm: norm, karte: karte };
}

function normalisiere(text, modus) { return normMitIndex(text, modus || "ae").norm; }

async function katalogLaden(neu) {
  if (!KATALOG || neu) {
    const d = await hole("/api/fragenkatalog");
    KATALOG = d.fragen.map(f => Object.assign({}, f, {
      _ae:   { frage: normalisiere(f.frage, "ae"),   antwort: normalisiere(f.antwort, "ae"),
                herkunft: normalisiere(f.herkunft + " " + (f.quelle || ""), "ae") },
      _roh:  { frage: normalisiere(f.frage, "roh"),  antwort: normalisiere(f.antwort, "roh"),
                herkunft: normalisiere(f.herkunft + " " + (f.quelle || ""), "roh") }
    }));
  }
  return KATALOG;
}

/* Trefferliste zu einer Eingabe. Jedes Wort muss irgendwo vorkommen (in einer
   der beiden Schreibweisen); Treffer in der Frage und am Wortanfang zählen mehr. */
function katalogSuchen(eingabe, art) {
  const roh = String(eingabe || "").trim().split(/\s+/).filter(Boolean);
  const treffer = [];
  KATALOG.forEach(f => {
    if (art !== "alle" && f.art !== art) return;
    let punkte = 0;
    for (const wort of roh) {
      let beste = -1;
      for (const modus of ["ae", "roh"]) {
        const w = normalisiere(wort, modus);
        const h = modus === "ae" ? f._ae : f._roh;
        const inFrage = h.frage.indexOf(w);
        const inAntwort = h.antwort.indexOf(w);
        const inHerkunft = h.herkunft.indexOf(w);
        if (inFrage < 0 && inAntwort < 0 && inHerkunft < 0) continue;
        let p = 0;
        if (inFrage >= 0) {
          p += 3;
          if (inFrage === 0 || h.frage.charAt(inFrage - 1) === " ") p += 2;
        }
        if (inHerkunft >= 0) p += 1;
        if (inAntwort >= 0) p += 0.5;
        beste = Math.max(beste, p);
      }
      if (beste < 0) return;      // dieses Wort kommt nirgends vor → kein Treffer
      punkte += beste;
    }
    treffer.push({ f: f, punkte: punkte });
  });
  if (roh.length) treffer.sort((a, b) => b.punkte - a.punkte);
  return treffer.map(t => t.f);
}

/* Fundstellen im Originaltext hervorheben (beide Schreibweisen berücksichtigt) */
function markiert(text, eingabe) {
  const woerter = String(eingabe || "").trim().split(/\s+/).filter(Boolean);
  if (!woerter.length) return [document.createTextNode(text)];
  const bereiche = [];
  ["ae", "roh"].forEach(modus => {
    const n = normMitIndex(text, modus);
    woerter.forEach(wort => {
      const w = normalisiere(wort, modus);
      if (!w) return;
      let pos = n.norm.indexOf(w);
      while (pos >= 0) {
        const von = n.karte[pos];
        const bis = n.karte[pos + w.length - 1] + 1;
        bereiche.push([von, bis]);
        pos = n.norm.indexOf(w, pos + w.length);
      }
    });
  });
  bereiche.sort((a, b) => a[0] - b[0]);
  const zusammen = [];
  bereiche.forEach(b => {
    const letzter = zusammen[zusammen.length - 1];
    if (letzter && b[0] <= letzter[1]) letzter[1] = Math.max(letzter[1], b[1]);
    else zusammen.push(b.slice());
  });
  const teile = [];
  let pos = 0;
  zusammen.forEach(b => {
    if (b[0] > pos) teile.push(document.createTextNode(text.slice(pos, b[0])));
    teile.push(el("mark", {}, text.slice(b[0], b[1])));
    pos = b[1];
  });
  if (pos < text.length) teile.push(document.createTextNode(text.slice(pos)));
  return teile;
}

/* stationId: wenn gesetzt, lassen sich Fragen direkt hinzufügen */
async function zeigeFragenDatenbank(stationId) {
  $("#modal-titel").textContent = stationId
    ? "Fragen-Datenbank – Frage zur Prüfung hinzufügen"
    : "Fragen-Datenbank";
  const inhalt = $("#modal-inhalt");
  inhalt.innerHTML = "";
  inhalt.appendChild(el("div", { class: "leer" }, "Katalog wird geladen …"));
  $("#modal").hidden = false;

  try { await verlaufLaden(S.kopf.lehrgang); } catch (e) {}
  try { await katalogLaden(); }
  catch (e) { inhalt.innerHTML = ""; inhalt.appendChild(el("div", { class: "leer" }, "Fehler: " + e.message)); return; }

  let art = "alle";
  const MAX = 40;

  const eingabe = el("input", { type: "text", class: "fd-suche",
    placeholder: "Buchstaben oder Schlagwort eingeben, z. B. „hyp“, „tourniquet“, „CPAP“ …",
    autocomplete: "off" });
  const chips = el("div", { class: "tabs" });
  const zaehler = el("div", { class: "klein", style: "margin:6px 0" });
  const liste = el("div", { class: "fd-liste" });

  const bereitsGewaehlt = () => {
    if (!stationId) return [];
    return S.stationen[stationId].muendlich.fragen.map(x => x.frage);
  };

  const zeichne = () => {
    const alle = katalogSuchen(eingabe.value, art);
    zaehler.textContent = alle.length + (alle.length === 1 ? " Frage" : " Fragen") +
      (eingabe.value.trim() ? " gefunden" : " im Katalog") +
      (alle.length > MAX ? " – die ersten " + MAX + " werden angezeigt" : "");
    liste.innerHTML = "";
    if (!alle.length) {
      liste.appendChild(el("div", { class: "leer" }, "Keine passende Frage gefunden."));
      return;
    }
    const gewaehlt = bereitsGewaehlt();
    alle.slice(0, MAX).forEach(f => {
      const schon = gewaehlt.indexOf(f.frage) >= 0;
      const antwort = el("div", { class: "fd-antwort", hidden: true },
        markiert(f.antwort, eingabe.value),
        f.quelle ? el("div", { class: "klein", style: "margin-top:6px" }, "Quelle: " + f.quelle) : null);
      const knoepfe = el("div", { class: "fd-knoepfe" },
        el("button", { class: "knopf", onclick: () => { antwort.hidden = !antwort.hidden; } }, "Antwort"),
        stationId ? el("button", {
          class: "knopf " + (schon ? "" : "haupt"), disabled: schon,
          onclick: e => {
            const st = S.stationen[stationId];
            st.muendlich.fragen.push({ frage: f.frage, antwort: f.antwort, quelle: f.quelle,
              saa_seite: f.saa_seite, buchsuche: f.buchsuche, eigene: f.eigene || undefined });
            merkeEntwurf();
            e.target.textContent = "✓ hinzugefügt"; e.target.disabled = true;
            e.target.classList.remove("haupt");
            ansichtFachgespraech(stationId);
          } }, schon ? "✓ bereits dabei" : "+ hinzufügen") : null);

      liste.appendChild(el("div", { class: "fd-eintrag" },
        el("div", { class: "fd-frage" }, markiert(f.frage, eingabe.value)),
        el("div", { class: "fd-herkunft" },
          el("span", { class: "merker " + (f.eigene ? "warn" : "gut") },
            f.eigene ? "eigene Frage" : f.herkunft),
          f.eigene ? el("span", { class: "klein" }, "  " + f.herkunft) : null,
          verlaufMerker(f.frage)),
        antwort, knoepfe));

      // Eigene Fragen lassen sich wieder entfernen (z. B. bei Fehleingaben)
      if (f.eigene) {
        knoepfe.appendChild(el("button", { class: "knopf loeschen",
          title: "Diese eigene Frage dauerhaft löschen",
          onclick: async () => {
            if (!confirm("Diese eigene Frage dauerhaft löschen?\n\n" + f.frage)) return;
            try {
              await sende("/api/eigene-frage-loeschen", { id: f.kennung, frage: f.frage });
              await katalogLaden(true);
              Object.keys(POOLS).forEach(k => delete POOLS[k]);
              zeichne();
              toast("Frage gelöscht.");
            } catch (e) { toast("Löschen fehlgeschlagen: " + e.message, 5000); }
          } }, "Löschen"));
      }
    });
  };

  ARTEN.forEach(a => chips.appendChild(el("button", {
    class: a.id === art ? "aktiv" : "", "data-art": a.id,
    onclick: () => {
      art = a.id;
      Array.prototype.forEach.call(chips.children, b => b.classList.toggle("aktiv", b.dataset.art === art));
      zeichne();
    } }, a.t)));

  eingabe.addEventListener("input", zeichne);
  inhalt.innerHTML = "";
  inhalt.appendChild(eingabe);
  inhalt.appendChild(chips);
  inhalt.appendChild(zaehler);
  inhalt.appendChild(liste);
  zeichne();
  setTimeout(() => eingabe.focus(), 50);
}
