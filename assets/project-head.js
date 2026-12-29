/* Verbindet das Brett mit der Seite: Name des Projekts im Pfad der Kopfzeile und im Reiter, Menü «⋯» hinter dem Titel.
 *
 * Bis 2026-12-27 hängte dieses Skript die Werkzeuge des Projekts in die Kopfzeile; mit einem etwas längeren Namen brach
 * sie um. Jetzt stehen sie in einer eigenen Zeile über dem Brett (project.js, head), und die Kopfzeile ist die aller Seiten.
 * Das Brett zeichnet bei jeder Änderung neu, deshalb der MutationObserver.
 * Texte über I18N.t (i18n, 2026-12-01).
 */
(function () {
  "use strict";
  var I = window.I18N, t = I.t, tn = I.tn;

  function sync() {
    var top = document.querySelector("header.top");
    var head = document.querySelector(".view__head");
    if (!top || !head) return;

    // Name der Datei in den Pfad der Pille und in den Reiter spiegeln.
    var input = head.querySelector(".view__title input");
    var name = document.getElementById("proj-name");
    if (input && name && name.textContent !== input.value) { name.textContent = input.value; I.asEnglish(name); }
    if (input && input.value && document.title !== input.value) document.title = input.value;

    // Das Menü nur einmal je Zeichnung, gleich hinter dem Titel.
    var titel = head.querySelector(".view__title");
    if (titel && !head.querySelector(".top__menu")) ablegenUndMenue(titel);
  }

  /* ---- Ablegen und Löschen ----
     Beides steht im Dreipunktmenü hinter dem Namen des Projekts. Es gilt dem Projekt, das diese Seite zeigt (main
     trägt seine Kennung): bis 2026-12-27 galt es dem zuletzt gespeicherten, und wer in einem zweiten Reiter ein anderes
     Projekt geöffnet hatte, löschte hier dieses andere.

     Dass ein Projekt fertig ist, zeigt der Punkt am Dreipunktknopf, und der
     Eintrag heisst dann anders. Gelöscht wird nur nach Rückfrage.

     Geschrieben wird hier unmittelbar in den Speicher und sofort danach die
     Seite gewechselt oder neu geladen. Die Kopie hält ihren eigenen Stand im
     Arbeitsspeicher und würde ihn beim nächsten save() zurückschreiben — nach
     dem Wechsel gibt es kein nächstes save() mehr. */
  var KEY = "entrosana-todo-demo:v3";
  var LANES = ["pending", "in_progress", "audit", "done"];

  function lies() {
    try { return JSON.parse(localStorage.getItem(KEY) || "null"); } catch (e) { return null; }
  }
  // Gibt zurück, ob es gespeichert ist (2026-12-27): nahm der Browser nichts an, wechselte die Seite trotzdem, und nichts war geschehen.
  function schreibe(fn) {
    try {
      var s = lies();
      if (!s) return nichts();
      fn(s);
      localStorage.setItem(KEY, JSON.stringify(s));
      return true;
    } catch (e) { return nichts(); }
  }
  // Derselbe Satz wie auf der Übersicht, über dem Brett. Neu eingesetzt wird er auch beim zweiten Mal angesagt.
  function nichts() {
    var main = document.getElementById("main"), n = document.getElementById("notstored");
    if (n) n.remove();
    n = document.createElement("p"); n.id = "notstored"; n.className = "note note--warn unsaved"; n.setAttribute("role", "alert");
    n.textContent = t("overview.notStored", "Nothing was changed: this browser's storage is full or switched off.");
    main.parentNode.insertBefore(n, main);
    return false;
  }
  function bahn(t) {
    var id = t.section_id || t.status || "pending";
    return LANES.indexOf(id) >= 0 ? id : (t.checked ? "done" : "pending");
  }
  function nachId(s) {
    // Nach dem Weglegen oder Löschen auf ein Projekt zeigen, das es noch gibt.
    var frei = Object.keys(s.projects).filter(function (i) { return !s.projects[i].is_archived; });
    return frei.length ? frei[0] : (Object.keys(s.projects)[0] || null);
  }

  function ablegenUndMenue(titel) {
    var s = lies(), pid = (document.getElementById("main") || {}).dataset.project;
    var p = s && s.projects ? s.projects[pid] : null;
    if (!p) return;
    var tasks = p.tasks || [];
    var offen = tasks.filter(function (t) { return bahn(t) !== "done"; }).length;
    var fertig = tasks.length > 0 && offen === 0;
    var name = p.name || t("projectHead.untitled", "Untitled");

    if (!window.__dlg) return;
    var halter = document.createElement("div");
    halter.className = "top__menu";
    var b = document.createElement("button");
    b.type = "button";
    b.className = "top__more" + (fertig && !p.is_archived ? " top__more--fertig" : "");
    b.textContent = "⋯";
    b.title = fertig && !p.is_archived
      ? t("projectHead.menu.doneTitle", "Everything is done — you can archive this project")
      : t("projectHead.menu.title", "Archive or delete this project");
    b.setAttribute("aria-label", t("projectHead.menu.title", "Archive or delete this project"));
    b.setAttribute("aria-haspopup", "menu");
    b.setAttribute("aria-expanded", "false");

    var punkte = [];
    if (p.is_archived) {
      punkte.push({ text: t("projectHead.menu.restore", "Restore from archive"), tun: function () {
        if (schreibe(function (st) {
          var pr = st.projects[pid];
          if (!pr) return;
          pr.is_archived = false;
          delete pr.archived_at;
        })) location.reload();
      } });
    } else {
      // Ist alles erledigt, sagt der Eintrag es auch — das ist der Vorschlag.
      punkte.push({ text: fertig ? t("projectHead.menu.archiveDone", "Archive · everything done") : t("projectHead.menu.archive", "Archive project"),
                    tun: function () {
        if (schreibe(function (st) {
          var pr = st.projects[pid];
          if (!pr) return;
          pr.is_archived = true;
          pr.archived_at = new Date().toISOString();
          if (st.active === pid) st.active = nachId(st);
        })) location.href = "/projects";
      } });
    }
    punkte.push({ text: t("projectHead.menu.delete", "Delete project"), gefahr: true, tun: function () {
      window.__dlg.frage({
        // Der Name, der gerade dasteht (2026-12-27): das Menü wird nach dem Umbenennen nicht neu gezeichnet und fragte nach dem alten.
        titel: t("projectHead.delete.title", "Delete “{name}”?", { name: (document.getElementById("proj-name") || {}).textContent || name }),
        text: t("projectHead.delete.text", "This removes the project and all its tasks from this device. It cannot be undone. To keep it without it being in the way, archive it instead."),
        knopf: t("projectHead.delete.button", "Delete"), gefahr: true,
        weiter: function () {
          if (schreibe(function (st) {
            delete st.projects[pid];
            if (st.active === pid) st.active = nachId(st);
          })) location.replace("/projects");              // «Zurück» führt nicht mehr hierher: ein Projekt aus einer Checkliste legte sich sonst neu und leer an
        }
      });
    } });
    window.__dlg.menu(b, punkte);
    halter.appendChild(b);
    titel.parentNode.insertBefore(halter, titel.nextSibling);
  }

  // Erste Zeichnung, sobald das Wörterbuch feststeht; für en sofort und synchron, wie vorher.
  I.ready(sync);
  var main = document.getElementById("main");
  if (main) new MutationObserver(sync).observe(main, { childList: true, subtree: true });
})();
