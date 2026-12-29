/* Projektübersicht.
 *
 * Liest denselben Speicher wie die Projektverwaltung (entrosana-todo-demo:v3)
 * und zeigt alle Projekte nebeneinander: Fortschritt, offene Aufgaben je Bahn,
 * Rang der dringendsten Aufgabe und wann zuletzt etwas geschah. Ein Klick
 * öffnet das Projekt, indem er es aktiv setzt und auf /project wechselt.
 *
 * Ablegen und Löschen sind zwei verschiedene Dinge und stehen deshalb an zwei
 * verschiedenen Stellen:
 *
 *   Ablegen  bietet sich von selbst an, sobald in einem Projekt nichts mehr
 *            offen ist. Der Schalter erscheint erst dann. Das Projekt bekommt
 *            is_archived und archived_at (dieselben Feldnamen wie in der
 *            Todoist-Schnittstelle), verschwindet aus der Leiste und aus dem
 *            Feld oben und steht unten im Archiv: lesbar, jederzeit zurück.
 *
 *   Löschen  ist nie ein Vorschlag. Es steckt im Dreipunktmenü oben rechts an
 *            der Karte, hinter einer Rückfrage, und ist endgültig.
 *
 * Texte über I18N.t (i18n, 2026-12-01); t ist hier oft eine Aufgabe, darum I.t.
 */
(function () {
  "use strict";
  var I = window.I18N;
  var KEY = "entrosana-todo-demo:v3";
  var LANES = [
    { id: "pending", name: function () { return I.t("overview.lane.pending", "Pending"); } },
    { id: "in_progress", name: function () { return I.t("overview.lane.inProgress", "In progress"); } },
    { id: "audit", name: function () { return I.t("overview.lane.audit", "To be audited"); } },
    { id: "done", name: function () { return I.t("overview.lane.done", "Done"); } }
  ];

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function load() {
    var s = null; try { s = JSON.parse(localStorage.getItem(KEY) || "null"); } catch (e) { return null; }
    if (s && window.__hub && window.__hub.inPageLanguage) window.__hub.inPageLanguage(s.projects);   // ein zweiter Reiter in einer anderen Sprache (app.js)
    return s;
  }
  function write(fn) {
    // Immer frisch lesen, schreiben, zurücklegen: die Verwaltung hält ihren
    // eigenen Stand im Speicher, und wir wollen ihr nichts überbügeln.
    try {
      var s = load();
      if (!s) return null;
      fn(s);
      localStorage.setItem(KEY, JSON.stringify(s));
      // Die Leiste zeigt dieselbe Liste und muss dieselbe Änderung sehen.
      if (window.__rail) window.__rail();
      return s;
    } catch (e) { return null; }
  }
  function laneOf(t) {
    var id = t.section_id || t.status || "pending";
    return LANES.some(function (l) { return l.id === id; }) ? id : (t.checked ? "done" : "pending");
  }
  function uiPrio(t) { return 5 - (t.priority || 1); }
  function when(iso) {
    if (!iso) return I.t("overview.when.none", "no date");
    var d = new Date(iso), n = new Date();
    var tage = Math.round((new Date(n.getFullYear(), n.getMonth(), n.getDate()) - new Date(d.getFullYear(), d.getMonth(), d.getDate())) / 86400000);   // Kalendertage: vor 47 Stunden ist nicht «gestern»
    if (d.toDateString() === n.toDateString()) {
      return String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0");
    }
    if (tage <= 1) return I.t("overview.when.yesterday", "yesterday");
    if (tage < 7) return I.tn("overview.when.daysAgo", tage, "{n} days ago", "{n} days ago", { n: I.num(tage) });
    return I.date(d, "day");
  }
  function ring(done, total) {
    var r = 21.5, c = 2 * Math.PI * r, off = total ? c * (1 - done / total) : c;
    return '<div class="ring"><svg width="50" height="50" viewBox="0 0 50 50">' +
      '<circle cx="25" cy="25" r="' + r + '" fill="none" stroke="var(--line)" stroke-width="3.5"/>' +
      '<circle cx="25" cy="25" r="' + r + '" fill="none" stroke="var(--done)" stroke-width="3.5" ' +
      'stroke-dasharray="' + c.toFixed(1) + '" stroke-dashoffset="' + off.toFixed(1) +
      '" stroke-linecap="round"/></svg><span>' + done + "/" + total + "</span></div>";
  }
  // Der Link sagt, welches Projekt gemeint ist (2026-12-27): so geht er auch in einem neuen Reiter auf.
  function adresse(id) { return "/project?p=" + encodeURIComponent(id); }
  /* Ablegen, Zurückholen und Löschen (2026-12-27, Durchsicht der Barrierefreiheit). Die Liste wird danach neu gezeichnet,
     und der Knopf, auf dem jemand stand, ist weg. Darum geht der Fokus an dieselbe Stelle der Liste; ist sie leer, zum
     selben Projekt in der anderen, und ohne Projekte zu «New project». Was geschah, sagt eine Zeile neben der Liste: für
     Vorleser, und für alle zu sehen, wenn der Browser nichts speichert (vorher tat «Archive» dann nichts und sagte nichts). */
  var said = el("p", "vh"); said.setAttribute("role", "status");
  function sage(satz, warnung) { said.className = warnung ? "note note--warn" : "vh"; said.textContent = satz; }
  function knoepfe(archiv) { return [].slice.call(host.querySelectorAll(archiv ? ".ov__row .ov__more" : ".ov__card .ov__more")); }
  function aendere(id, fn, satz) {
    var archiv = false, stelle = 0;
    [false, true].forEach(function (a) { knoepfe(a).forEach(function (b, i) { if (b.__projekt === id) { archiv = a; stelle = i; } }); });
    if (!write(fn)) { sage(I.t("overview.notStored", "Nothing was changed: this browser's storage is full or switched off."), true); return; }
    zeichne();
    var hier = knoepfe(archiv), dort = knoepfe(!archiv), selbes = dort.filter(function (b) { return b.__projekt === id; });
    var ziel = hier[Math.min(stelle, hier.length - 1)] || selbes[0] || dort[0] || host.querySelector("a.btn");
    if (ziel) ziel.focus();
    sage(satz);
  }
  function archiviere(id, name) {
    aendere(id, function (s) {
      var p = s.projects[id];
      if (!p) return;
      p.is_archived = true;
      p.archived_at = new Date().toISOString();
      // Ein abgelegtes Projekt darf nicht das aktive bleiben, sonst öffnet
      // /project etwas, das in der Leiste nicht mehr steht.
      if (s.active === id) {
        var frei = Object.keys(s.projects).filter(function (i) {
          return !s.projects[i].is_archived;
        });
        s.active = frei.length ? frei[0] : null;
      }
    }, I.t("overview.said.archived", "“{name}” is in the archive.", { name: name }));
  }
  function hole(id, name) {
    aendere(id, function (s) {
      var p = s.projects[id];
      if (!p) return;
      p.is_archived = false;
      delete p.archived_at;
      s.active = id;
    }, I.t("overview.said.restored", "“{name}” is back from the archive.", { name: name }));
  }
  function loesche(id, name) {
    window.__dlg.frage({
      titel: I.t("overview.delete.title", "Delete “{name}”?", { name: name }),
      text: I.t("overview.delete.text", "This removes the project and all its tasks from this device. It cannot be undone. To keep it without it being in the way, archive it instead."),
      knopf: I.t("overview.delete.button", "Delete"), gefahr: true,
      weiter: function () {
        aendere(id, function (s) {
          delete s.projects[id];
          if (s.active === id) {
            var frei = Object.keys(s.projects).filter(function (i) {
              return !s.projects[i].is_archived;
            });
            s.active = frei.length ? frei[0] : (Object.keys(s.projects)[0] || null);
          }
        }, I.t("overview.said.deleted", "“{name}” is deleted.", { name: name }));
      }
    });
  }
  function dreiPunkte(k) {
    var halter = el("div", "ov__menu"), name = k.p.name || I.t("overview.untitled", "Untitled");
    var b = el("button", "ov__more" + (k.fertig && !k.abgelegt ? " ov__more--fertig" : ""), "⋯");
    b.type = "button"; b.__projekt = k.id;
    b.title = k.fertig && !k.abgelegt
      ? I.t("overview.menu.titleDone", "Everything is done — you can archive this project")
      : I.t("overview.menu.title", "Archive or delete this project");
    b.setAttribute("aria-label", I.t("overview.menu.ariaLabel", "Archive or delete {name}", { name: name }));
    b.setAttribute("aria-haspopup", "menu");
    b.setAttribute("aria-expanded", "false");
    var punkte = [];
    if (k.abgelegt) {
      punkte.push({ text: I.t("overview.menu.restore", "Restore from archive"), tun: function () { hole(k.id, name); } });
    } else {
      punkte.push({ text: k.fertig ? I.t("overview.menu.archiveDone", "Archive · everything done") : I.t("overview.menu.archive", "Archive project"),
                    tun: function () { archiviere(k.id, name); } });
    }
    punkte.push({ text: I.t("overview.menu.delete", "Delete project"), gefahr: true,
                  tun: function () { loesche(k.id, name); } });
    window.__dlg.menu(b, punkte);
    halter.appendChild(b);
    return halter;
  }

  var host = document.getElementById("overview");
  if (!host) return;
  host.parentNode.insertBefore(said, host);

  function zeichne() {
    host.textContent = "";
    var state = load();
    var ids = state ? Object.keys(state.projects || {}) : [];

    // Kennzahlen je Projekt, einmal für beide Listen.
    var alles = ids.map(function (id) {
      var p = state.projects[id];
      var tasks = p.tasks || [];
      var proBahn = {};
      LANES.forEach(function (l) { proBahn[l.id] = 0; });
      var letzte = p.added_at || null, p1 = 0;
      tasks.forEach(function (t) {
        proBahn[laneOf(t)] = (proBahn[laneOf(t)] || 0) + 1;
        if (uiPrio(t) === 1 && !t.checked) p1++;
        var st = t.completed_at || t.added_at;
        if (st && (!letzte || st > letzte)) letzte = st;
      });
      var done = tasks.filter(function (t) { return laneOf(t) === "done"; }).length;
      return { id: id, p: p, done: done, total: tasks.length, proBahn: proBahn, p1: p1,
               letzte: letzte, fertig: tasks.length > 0 && done === tasks.length,
               abgelegt: !!p.is_archived };
    });
    var aktiv = alles.filter(function (k) { return !k.abgelegt; });
    var archiv = alles.filter(function (k) { return k.abgelegt; });

    if (!alles.length) {
      host.innerHTML = '<div class="card empty"><h2>' + I.t("overview.empty.title", "No projects yet.") + "</h2><p>" + I.t("overview.empty.text", "Open a checklist from Tools, Modules or Contribute, or start your own.") + "</p>" +
        '<a class="btn" href="/project?new=1">' + I.t("overview.empty.new", "New project") + '</a></div>';
      return;
    }

    var offen = 0, gesamt = 0, p1 = 0;
    aktiv.forEach(function (k) { offen += k.total - k.done; gesamt += k.total; p1 += k.p1; });
    var kopf = el("p", "work__sub");
    kopf.textContent = I.tn("overview.head.projects", aktiv.length, "{count} project", "{count} projects") + " · " +
      I.tn("overview.head.openOf", gesamt, "{open} open of {total} tasks", "{open} open of {total} tasks", { open: I.num(offen), total: I.num(gesamt) }) +
      (p1 ? " · " + I.t("overview.head.p1", "{n} at rank p1", { n: I.num(p1) }) : "") +
      (archiv.length ? " · " + I.t("overview.head.archived", "{n} archived", { n: I.num(archiv.length) }) : "");
    host.appendChild(kopf);

    aktiv.sort(function (a, b) { return String(b.letzte || "").localeCompare(String(a.letzte || "")); });
    archiv.sort(function (a, b) {
      return String(b.p.archived_at || "").localeCompare(String(a.p.archived_at || ""));
    });

    if (!aktiv.length) {
      var leer = el("div", "card ov__none");
      leer.appendChild(el("p", "h3", I.t("overview.none.title", "Nothing open.")));
      leer.appendChild(el("p", "ov__m", I.t("overview.none.text", "Every project is archived. Restore one below, or start a new one from the menu.")));
      host.appendChild(leer);
    }

    var grid = el("div", "ov");
    aktiv.forEach(function (k) {
      var a = el("div", "card ov__card" + (k.fertig ? " ov__card--fertig" : ""));

      var head = el("div", "ov__head");
      head.innerHTML = ring(k.done, k.total);
      var titel = el("div", "ov__titel");
      titel.appendChild(I.asEnglish(el("p", "h3", k.p.name || I.t("overview.untitled", "Untitled"))));
      // Der Zähler steht im Ring und je Bahn; hier nur Stand und Datum (2026-10-31). Angefangen ist, was eine Karte aus «Pending» heraus hat (2026-12-27).
      var angefangen = k.done || k.proBahn.in_progress || k.proBahn.audit;
      titel.appendChild(el("p", "ov__m", !angefangen ? I.t("overview.card.notStarted", "not started yet")
        : (k.fertig ? I.t("overview.card.allDone", "all done") : I.t("overview.card.inProgress", "in progress")) + (k.letzte ? " · " + I.t("overview.card.lastActivity", "last activity {when}", { when: when(k.letzte) }) : "")));
      head.appendChild(titel);
      head.appendChild(dreiPunkte(k));
      a.appendChild(head);

      var bahnen = el("div", "ov__lanes");
      LANES.forEach(function (l) {
        var row = el("div", "ov__lane");
        row.appendChild(el("span", "sec__badge ov__dot"));
        row.lastChild.setAttribute("data-lane", l.id);
        row.appendChild(el("span", "ov__lname", l.name()));
        row.appendChild(el("span", "ov__lcount", String(k.proBahn[l.id] || 0)));
        bahnen.appendChild(row);
      });
      a.appendChild(bahnen);

      var fuss = el("div", "ov__foot");
      if (k.p1) fuss.appendChild(el("span", "ov__p1", I.t("overview.card.p1", "{n} at p1", { n: I.num(k.p1) })));
      // Der Schalter kommt von selbst, sobald nichts mehr offen ist — und nur dann.
      if (k.fertig) {
        var ab = el("button", "ov__arch", I.t("overview.card.archive", "Archive"));
        ab.type = "button";
        ab.title = I.t("overview.card.archiveTitle", "Move to the archive. Nothing is deleted.");
        ab.addEventListener("click", function (ev) {
          ev.stopPropagation();
          archiviere(k.id, k.p.name || I.t("overview.untitled", "Untitled"));
        });
        fuss.appendChild(ab);
      }
      var go = el("a", "ov__go", I.t("overview.open", "Open →"));
      go.href = adresse(k.id);
      fuss.appendChild(go);
      a.appendChild(fuss);

      // Die ganze Karte öffnet, die beiden Schalter im Fuss nicht.
      a.addEventListener("click", function (ev) {
        if (ev.target.closest("button,a")) return;
        location.href = adresse(k.id);
      });
      grid.appendChild(a);
    });
    host.appendChild(grid);

    if (!archiv.length) return;

    var trenner = el("p", "eyebrow ov__abschnitt");
    trenner.textContent = I.t("overview.archive.eyebrow", "ARCHIVE");   // den Strich davor setzt .eyebrow::before
    host.appendChild(trenner);
    var hinweis = el("p", "work__sub");
    hinweis.textContent = I.t("overview.archive.hint", "Out of the way, not gone. Open one to read it, or put it back.");
    host.appendChild(hinweis);

    var liste = el("div", "card ov__archiv");
    archiv.forEach(function (k) {
      var row = el("div", "ov__row");
      row.appendChild(el("span", "pdot"));
      row.appendChild(I.asEnglish(el("span", "ov__rname", k.p.name || I.t("overview.untitled", "Untitled"))));
      row.appendChild(el("span", "ov__rcount", k.done + "/" + k.total));
      row.appendChild(el("span", "ov__rwhen", I.t("overview.archive.when", "archived {when}", { when: when(k.p.archived_at) })));

      var zurueck = el("button", "ov__back", I.t("overview.archive.restore", "Restore"));
      zurueck.type = "button";
      zurueck.addEventListener("click", function () { hole(k.id, k.p.name || I.t("overview.untitled", "Untitled")); });
      row.appendChild(zurueck);

      var go = el("a", "ov__go", I.t("overview.open", "Open →"));
      go.href = adresse(k.id);
      row.appendChild(go);
      row.appendChild(dreiPunkte(k));
      liste.appendChild(row);
    });
    host.appendChild(liste);
  }

  I.ready(function () { zeichne(); });
  window.addEventListener("entrosana:i18n", function () { window.__hub.keep(host, zeichne); });   // das Wörterbuch kam erst nach dem ersten Zeichnen (app.js)
  // «Zurück» zeigt eine aufbewahrte Seite, und ein zweiter Reiter ändert die Projekte: neu zeichnen (2026-12-27).
  window.addEventListener("pageshow", function (ev) { if (ev.persisted) zeichne(); });
  window.addEventListener("storage", function (ev) { if (ev.key === KEY || ev.key === null) zeichne(); });
})();
