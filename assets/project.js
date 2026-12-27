/* Vertical sections (workflow lanes) + drag between them.
 * Default: list stacked top→bottom
 *   Pending
 *   In progress
 *   To be audited
 *   Done
 * Drag a task onto another section to move it.
 * Board = same sections side-by-side (optional).
 * Texte über I18N.t (i18n, 2026-12-01); Bahnnamen nur in der Anzeige (laneName), gespeichert bleibt Englisch.
 */
(function () {
  "use strict";
  var I = window.I18N, t = I.t, tn = I.tn;
  var KEY = "entrosana-todo-demo:v3";

  // Fixed workflow sections — vertical lanes
  var LANES = [
    { id: "pending",     name: "Pending",        color: "#8F95A1" },
    { id: "in_progress", name: "In progress",    color: "#2BD4E8" },
    { id: "audit",       name: "To be audited",  color: "#7FE7F3" },
    { id: "done",        name: "Done",           color: "#2FB89E" }
  ];

  var drag = { id: null };
  var folded = {};   // Listenansicht: zugeklappte Abschnitte; das Zeichnen öffnete sie sonst wieder

  // Angezeigter Name einer Bahn; LANES und p.sections behalten das Englische.
  function laneName(id) {
    return id === "in_progress" ? t("project.lane.inProgress", "In progress")
         : id === "audit" ? t("project.lane.audit", "To be audited")
         : id === "done" ? t("project.lane.done", "Done")
         : t("project.lane.pending", "Pending");
  }

  function uid(p) { return (p || "x") + Math.random().toString(36).slice(2, 9); }
  // Fälligkeit in Worten: heute, morgen, in n Tagen, n Tage überfällig.
  function dueWord(date) {
    var t0 = new Date(today() + "T00:00:00Z").getTime(), t1 = new Date(date + "T00:00:00Z").getTime(), n = Math.round((t1 - t0) / 86400e3);
    if (n === 0) return { text: t("project.due.today", "due today"), today: true, over: false };
    if (n === 1) return { text: t("project.due.tomorrow", "due tomorrow"), today: false, over: false };
    var late = -n;
    if (n < 0) return { text: tn("project.due.overdue", late, "{count} day overdue", "{count} days overdue"), today: false, over: true };
    return { text: n <= 14 ? tn("project.due.inDays", n, "due in {count} day", "due in {count} days") : t("project.due.on", "due {date}", { date: I.date(date, "day", date) }), today: false, over: false };
  }
  function today() {
    var d = new Date();
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") +
      "-" + String(d.getDate()).padStart(2, "0");
  }
  function uiPrio(t) { return 5 - (t.priority || 1); }
  function laneOf(task) {
    var id = task.section_id || task.status || "pending";
    if (LANES.some(function (l) { return l.id === id; })) return id;
    return task.checked ? "done" : "pending";
  }
  function laneMeta(id) {
    return LANES.filter(function (l) { return l.id === id; })[0] || LANES[0];
  }

  function taskObj(o) {
    var sec = o.section_id || o.status || "pending";
    if (!LANES.some(function (l) { return l.id === sec; })) sec = "pending";
    return {
      id: o.id,
      content: o.content || "",
      description: o.description || "",       // short blurb on the card
      instructions: o.instructions || "",     // longer detail in the popup
      priority: o.priority != null ? o.priority : 1,
      section_id: sec,
      parent_id: o.parent_id || null,
      order: o.order != null ? o.order : 0,
      labels: o.labels || [],
      due: o.due || null,
      checked: sec === "done" || !!o.checked,
      completed_at: o.completed_at || null
    };
  }

  function ensureLanes(p) {
    // Project always has the four workflow sections in order
    p.sections = LANES.map(function (l, i) {
      return { id: l.id, name: l.name, order: i, color: l.color, fixed: true };
    });
  }

  // Das Beispiel beim ersten Besuch, in der Sprache der Seite. Die Texte beschreiben die Karte, auf der sie stehen.
  function seed() {
    var doing = laneName("in_progress");
    var p = {
      id: "demo", name: t("project.demo.name", "Demo project"), color: "#2BD4E8", view: "board", sort: "manual", showDone: true, sections: [],
      tasks: [
        taskObj({ id: "a", content: t("project.demo.move", "Move this card to {lane}", { lane: doing }),
          description: t("project.demo.moveNote", "Drag it there, or choose the column in its list."),
          priority: 4, section_id: "pending", order: 0 }),
        taskObj({ id: "a2", content: t("project.demo.prio", "Give this card a priority"),
          description: t("project.demo.prioNote", "Click p2. p1 is the highest, p4 the lowest."),
          priority: 3, section_id: "pending", order: 1 }),
        taskObj({ id: "b", content: t("project.demo.details", "Someone is working on this"),
          description: t("project.demo.detailsNote", "A short description stays on the card."),
          instructions: t("project.demo.detailsLong", "Longer instructions go here, step by step. They do not crowd the board."),
          priority: 3, section_id: "in_progress", order: 0 }),
        taskObj({ id: "c", content: t("project.demo.audit", "Ready for a second person"),
          description: t("project.demo.auditNote", "Someone who did not do the work looks at it before it is done."),
          priority: 2, section_id: "audit", order: 0, due: { date: today(), string: "today", is_recurring: false } }),
        taskObj({ id: "d", content: t("project.demo.done", "Already finished"),
          description: t("project.demo.doneNote", "Click the circle to reopen it."), priority: 1, section_id: "done", order: 0, checked: true })
      ]
    };
    ensureLanes(p);
    return { active: "demo", projects: { demo: p } };
  }

  function migrate(raw) {
    if (!raw || !raw.projects) return seed();
    Object.keys(raw.projects).forEach(function (id) {
      var p = raw.projects[id];
      if (!p || typeof p !== "object") { delete raw.projects[id]; return; }
      p.id = id;
      ensureLanes(p);
      if (!p.view) p.view = "board";
      if (!Array.isArray(p.tasks)) p.tasks = [];     // ohne Liste blieb die ganze Seite leer
      p.tasks.forEach(function (t, i) {
        // map old status field → section
        if (t.status && LANES.some(function (l) { return l.id === t.status; })) {
          t.section_id = t.status;
        }
        if (!t.section_id || !LANES.some(function (l) { return l.id === t.section_id; })) {
          t.section_id = t.checked ? "done" : "pending";
        }
        if (t.order == null) t.order = i;
        if (t.priority == null) t.priority = 1;
        if (!t.labels) t.labels = [];
        if (t.description == null) t.description = "";
        if (t.instructions == null) t.instructions = "";
        t.checked = t.section_id === "done";
      });
    });
    if (!raw.projects[raw.active]) raw.active = Object.keys(raw.projects).filter(function (id) { return !raw.projects[id].is_archived; })[0] || Object.keys(raw.projects)[0] || null;
    return raw;
  }

  /* Der Speicher des Browsers (2026-12-27). seen: der Text, den dieser Reiter zuletzt gelesen oder geschrieben hat.
     Steht dort inzwischen ein anderer, hat ein zweiter Reiter gespeichert.
     - Gespeichert wird nur das Projekt, das hier offen ist, in den Stand, der gerade gilt. Vorher schrieb jeder Reiter
       seinen ganzen Stand, und was im anderen dazugekommen war, war weg.
     - Nimmt der Browser nichts an (voll oder gesperrt), steht das über dem Brett. Vorher sah die Karte gespeichert aus.
     - Was sich nicht lesen lässt, wird beiseitegelegt und nicht mit dem Beispiel überschrieben. */
  var seen = null, unsaved = false, locked = false;
  function load() {
    var raw = null;
    try { raw = localStorage.getItem(KEY); } catch (e) { return seed(); }
    seen = raw;
    if (raw) {
      try { return migrate(JSON.parse(raw)); } catch (e) {
        try { localStorage.setItem(KEY + ":unreadable", raw); } catch (e2) { locked = true; }
        return seed();
      }
    }
    try {
      var old = localStorage.getItem("entrosana-todo-demo:v2") || localStorage.getItem("entrosana-todo-demo:v1");
      if (old) return migrate(JSON.parse(old));
    } catch (e) {}
    return seed();
  }
  var changes = -1;                                     // das erste Speichern beim Laden zählt nicht als Änderung
  function save() {
    var p = project(); changes++;
    try {
      if (locked) throw new Error("locked");
      var raw = localStorage.getItem(KEY), now = null;
      if (raw && raw !== seen) { try { now = migrate(JSON.parse(raw)); } catch (e) {} }
      if (now) { if (p) now.projects[state.active] = p; now.active = state.active; state = now; }
      var text = JSON.stringify(state);
      localStorage.setItem(KEY, text); seen = text; unsaved = false;
    } catch (e) { unsaved = true; }
    tellUnsaved();
  }
  function tellUnsaved() {
    var n = document.getElementById("unsaved"), main = document.getElementById("main");
    if (!unsaved) { if (n) n.remove(); return; }
    if (n || !main) return;
    n = el("p", "note unsaved", t("project.unsaved", "This browser is not storing your changes: its storage is full or switched off. What you change here will be gone when you leave or reload this page."));
    n.id = "unsaved"; n.setAttribute("role", "alert");
    main.parentNode.insertBefore(n, main);
  }
  // Was ein anderer Reiter speichert, gilt auch hier; offen bleibt das Projekt, das hier offen ist.
  function refresh() {
    var raw = null;
    try { raw = localStorage.getItem(KEY); } catch (e) { return; }
    if (raw === seen || unsaved) return;
    var mine = state.active;
    state = load();
    if (state.projects[mine]) state.active = mine;
    else toast(t("project.toast.removedElsewhere", "This project was removed in another tab"));
    paint();
  }
  window.addEventListener("storage", function (ev) { if (ev.key === KEY || ev.key === null) refresh(); });
  window.addEventListener("pageshow", function (ev) { if (ev.persisted) refresh(); });
  document.addEventListener("visibilitychange", function () { if (!document.hidden) refresh(); });
  window.addEventListener("beforeunload", function (ev) { if (unsaved && changes > 0) ev.preventDefault(); });

  var state = { active: null, projects: {} };            // gelesen wird, sobald das Wörterbuch feststeht (unten): das Beispiel entsteht in der Sprache der Seite

  function project() { return state.projects[state.active] || null; }
  // Hat ein anderer Reiter gespeichert, sind Projekt und Karten neue Objekte: ein offenes Fenster sucht seines über die Kennung.
  function live(p) { return state.projects[p.id] || p; }
  function liveTask(p, task) { return live(p).tasks.filter(function (x) { return x.id === task.id; })[0] || null; }
  function sections(p) {
    ensureLanes(p);
    return p.sections.slice().sort(function (a, b) { return a.order - b.order; });
  }
  function sortList(list, mode) {
    var a = list.slice();
    if (mode === "priority") a.sort(function (x, y) { return y.priority - x.priority || x.order - y.order; });
    else if (mode === "due") a.sort(function (x, y) {
      var dx = x.due ? x.due.date : "9999", dy = y.due ? y.due.date : "9999";
      return dx < dy ? -1 : dx > dy ? 1 : x.order - y.order;
    });
    else a.sort(function (x, y) { return x.order - y.order; });
    return a;
  }
  function tops(p, secId) {
    var list = p.tasks.filter(function (x) {
      return !x.parent_id && laneOf(x) === secId;
    });
    if (!p.showDone && secId === "done") return [];
    return sortList(list, p.sort);
  }
  function kids(p, parentId) {
    return sortList(p.tasks.filter(function (x) { return x.parent_id === parentId; }), "manual");
  }
  function progress(p) {
    var top = p.tasks.filter(function (x) { return !x.parent_id; });
    var done = top.filter(function (x) { return laneOf(x) === "done"; }).length;
    return done + "/" + top.length;
  }
  function reindex(group) { group.forEach(function (x, i) { x.order = i; }); }
  // UI p1 = highest (red) … p4 = lowest (grey). Stored as API scale 4…1.
  function cyclePriority(p, task) {
    var ui = uiPrio(task);
    var next = ui >= 4 ? 1 : ui + 1;
    task.priority = 5 - next;
    save(); paint();
    toast(t("project.toast.priority", "Priority p{n}", { n: next }));
  }

  /* Jeder Schritt ist eine Zeile der Aufzeichnung, im Wortlaut des früheren Bretts in app.js (2026-12-27). Die Seiten der
     Werkzeuge und die der Aufzeichnung versprechen es; seit dem neuen Brett entstand beim Abhaken keine mehr. */
  function note(kind, text, p) {
    try { if (window.__hub) window.__hub.record(kind, text, p.seed || p.id); } catch (e) { /* ohne Aufzeichnung geht der Schritt trotzdem */ }
  }

  function moveToSection(p, task, sectionId, beforeTask, after) {
    var from = laneOf(task);
    if (from !== sectionId) note(sectionId === "done" ? "done" : from === "done" ? "undone" : "lane",
      sectionId === "done" ? "Step done — " + task.content : from === "done" ? "Step reopened — " + task.content :
      "Task moved — " + task.content + ": " + laneMeta(from).name + " → " + laneMeta(sectionId).name, p);
    task.section_id = sectionId;
    task.checked = sectionId === "done";
    task.completed_at = task.checked ? (task.completed_at || new Date().toISOString()) : null;
    task.parent_id = null; // top-level when changing lane
    var group = p.tasks.filter(function (x) {
      return x !== task && !x.parent_id && laneOf(x) === sectionId;
    }).sort(function (a, b) { return a.order - b.order; });
    if (beforeTask && beforeTask !== task && laneOf(beforeTask) === sectionId) {
      var i = group.indexOf(beforeTask);
      if (i < 0) i = group.length;
      group.splice(after ? i + 1 : i, 0, task);
    } else {
      group.push(task);
    }
    reindex(group);
  }

  /* Eigenes Eingabefenster statt prompt(): der Browserdialog gehoert dem
   * Browser, nicht der Seite. Gleiche Form wie das Details-Fenster.
   * Asynchron, deshalb bekommt jeder Aufrufer einen Rueckruf. */
  function ask(frage, vorgabe, weiter) {
    var back = el("div", "modal-back"), close;
    back.id = "ask-modal";
    back.setAttribute("role", "dialog");
    back.setAttribute("aria-modal", "true");
    back.setAttribute("aria-label", frage);
    var box = el("div", "modal modal--ask");
    box.addEventListener("click", function (ev) { ev.stopPropagation(); });

    var head = el("div", "modal__head");
    head.appendChild(el("h2", "modal__title", frage));
    var x = el("button", "modal__x", "\u2715");
    x.type = "button"; x.title = t("project.modal.close", "Close"); x.setAttribute("aria-label", x.title);
    box.appendChild(head);

    var inp = el("input", "modal__input");
    inp.type = "text";
    inp.setAttribute("aria-label", frage);
    inp.value = vorgabe || "";
    box.appendChild(inp);

    var foot = el("div", "modal__foot");
    var cancel = el("button", "btn-cancel", t("project.modal.cancel", "Cancel"));
    cancel.type = "button";
    var ok = el("button", "btn-primary", t("project.ask.create", "Create"));
    ok.type = "button";
    foot.appendChild(cancel); foot.appendChild(ok);
    box.appendChild(foot);
    head.appendChild(x);

    inp.addEventListener("keydown", function (ev) { if (ev.key === "Enter") { ev.preventDefault(); submit(); } });
    function submit() {
      var v = inp.value.trim();
      if (!v) { inp.focus(); return; }
      close();
      weiter(v);
    }
    back.appendChild(box);
    close = openModal(back);
    x.addEventListener("click", close);
    cancel.addEventListener("click", close);
    back.addEventListener("click", close);
    ok.addEventListener("click", submit);
    setTimeout(function () { inp.focus(); inp.select(); }, 0);
  }

  function toast(msg) {
    var n = document.getElementById("toast");
    if (!n) {
      n = document.createElement("div");
      n.id = "toast"; n.className = "toast"; document.body.appendChild(n);
    }
    n.textContent = msg;
    n.classList.add("on");
    clearTimeout(n._t);
    n._t = setTimeout(function () { n.classList.remove("on"); }, 2000);
  }

  /* Beide Fenster (ask, openDetails) gleich (2026-12-27): Escape schliesst, Tab bleibt im Fenster, danach steht der
     Fokus wieder dort, wo er war. Gibt die Funktion zurück, die das Fenster schliesst. */
  function openModal(back) {
    var from = document.activeElement, k = from && from.dataset ? from.dataset.k : null;
    function onKey(ev) {
      if (ev.key === "Escape") { close(); return; }
      if (ev.key !== "Tab") return;
      var f = back.querySelectorAll("button,input,select,textarea"), first = f[0], last = f[f.length - 1], at = document.activeElement;
      if (!back.contains(at) || (!ev.shiftKey && at === last)) { ev.preventDefault(); first.focus(); }
      else if (ev.shiftKey && at === first) { ev.preventDefault(); last.focus(); }
    }
    function close() {
      document.removeEventListener("keydown", onKey);
      back.remove();
      var m = byKey(k) || (from && from.isConnected ? from : null); if (m) m.focus({ preventScroll: true });
    }
    document.body.appendChild(back);
    document.addEventListener("keydown", onKey);
    return close;
  }
  // Beschriftung und Feld gehören zusammen: ein Klick auf das Wort trifft das Feld, und Vorleser nennen es.
  function field(box, id, label, input) {
    var l = el("label", "modal__label", label); l.htmlFor = id; input.id = id;
    box.appendChild(l); if (!input.parentNode) box.appendChild(input);
  }

  /** Modal: short description + longer step-by-step instructions */
  function openDetails(p, task) {
    var backdrop = el("div", "modal-back"), closeDetails;
    backdrop.id = "task-modal";
    backdrop.setAttribute("role", "dialog");
    backdrop.setAttribute("aria-modal", "true");
    backdrop.setAttribute("aria-label", t("project.details.aria", "Task details"));

    var box = el("div", "modal");
    box.addEventListener("click", function (ev) { ev.stopPropagation(); });

    // Der Titel steht einmal da und wird an Ort bearbeitet, wie auf der Karte. Vorher stand er als Überschrift und
    // darunter noch einmal in einem Feld, das lange Titel abschnitt.
    var head = el("div", "modal__head");
    var titleIn = el("textarea", "modal__title");
    titleIn.rows = 1; titleIn.value = task.content;
    titleIn.placeholder = t("project.task.titlePlaceholder", "Task title");
    titleIn.setAttribute("aria-label", t("project.task.titleAria", "Task title"));
    titleIn.addEventListener("input", function () { fitTitles(titleIn); });
    titleIn.addEventListener("keydown", function (ev) { if (ev.key === "Enter") ev.preventDefault(); });
    head.appendChild(titleIn);
    var x = el("button", "modal__x", "✕");
    x.type = "button";
    x.title = t("project.modal.close", "Close"); x.setAttribute("aria-label", x.title);
    head.appendChild(x);
    box.appendChild(head);

    var meta = el("p", "modal__meta",
      t("project.details.meta", "{lane} · priority p{p}", { lane: laneName(laneOf(task)), p: uiPrio(task) }));
    box.appendChild(meta);

    var descIn = el("textarea", "modal__area");
    descIn.rows = 3;
    descIn.value = task.description || "";
    descIn.placeholder = t("project.details.descriptionPlaceholder", "Short summary visible on the board card…");
    field(box, "task-description", t("project.details.description", "Description (on card)"), descIn);

    // Detailed instructions (popup only)
    var instIn = el("textarea", "modal__area modal__area--tall");
    instIn.rows = 10;
    instIn.value = task.instructions || "";
    instIn.placeholder = t("project.details.instructionsPlaceholder", "Step-by-step instructions, checklist, links, notes for the person doing the work…");
    field(box, "task-instructions", t("project.details.instructions", "Detailed instructions"), instIn);

    // Fälligkeit (2026-09-09): Datum setzen oder leeren; die Karte zeigt es als Pille.
    var dueRow = el("div", "modal__row");
    var dueIn = el("input", "modal__input modal__input--date"); dueIn.type = "date"; dueIn.value = task.due && task.due.date ? task.due.date : "";
    var dueClear = el("button", "btn-cancel", t("project.details.dueClear", "Clear")); dueClear.type = "button"; dueClear.addEventListener("click", function () { dueIn.value = ""; });
    dueRow.appendChild(dueIn); dueRow.appendChild(dueClear);
    field(box, "task-due", t("project.details.due", "Due date"), dueIn); box.appendChild(dueRow);

    // Platz in der Spalte (2026-12-27, statt ↑ ↓ auf der Karte): nur bei eigener Reihenfolge und wenn es etwas zu ordnen gibt.
    var peers = p.sort === "manual" ? tops(p, laneOf(task)) : [], at = peers.indexOf(task), posIn = null;
    if (at >= 0 && peers.length > 1) {
      posIn = el("select", "modal__input modal__input--pos");
      peers.forEach(function (x, i) {
        var op = el("option", null, t("project.details.positionOf", "{n} of {count}", { n: i + 1, count: peers.length }));
        op.value = String(i); if (i === at) op.selected = true;
        posIn.appendChild(op);
      });
      field(box, "task-position", t("project.details.position", "Position in {lane}", { lane: laneName(laneOf(task)) }), posIn);
    }

    var foot = el("div", "modal__foot");
    var del = el("button", "btn-cancel btn-cancel--del", t("project.task.delete", "Delete task"));
    del.type = "button";
    del.addEventListener("click", function () {
      if (!confirm(t("project.task.deleteConfirm", "Delete “{name}”?", { name: task.content }))) return;
      var q = live(p); q.tasks = q.tasks.filter(function (x) { return x.id !== task.id && x.parent_id !== task.id; });
      closeDetails(); save(); paint();
    });
    foot.appendChild(del);
    var cancel = el("button", "btn-cancel", t("project.modal.cancel", "Cancel"));
    cancel.type = "button";
    var saveBtn = el("button", "btn-primary", t("project.details.save", "Save"));
    saveBtn.type = "button";
    saveBtn.addEventListener("click", function () {
      var title = titleIn.value.trim(), now = liveTask(p, task);
      if (!title) { toast(t("project.toast.titleEmpty", "Title can’t be empty")); return; }
      if (!now) { toast(t("project.toast.taskGone", "This task was deleted in another tab")); return; }
      now.content = title;
      now.description = descIn.value.trim();
      now.instructions = instIn.value; // keep internal newlines
      now.due = dueIn.value ? { date: dueIn.value, string: dueIn.value, is_recurring: false } : null;
      if (posIn && +posIn.value !== at) {
        var others = tops(live(p), laneOf(now)).filter(function (x) { return x !== now; });
        others.splice(+posIn.value, 0, now); reindex(others);
      }
      save();
      closeDetails();
      paint();
      toast(t("project.toast.detailsSaved", "Details saved"));
    });
    foot.appendChild(cancel);
    foot.appendChild(saveBtn);
    box.appendChild(foot);

    backdrop.appendChild(box);
    closeDetails = openModal(backdrop); fitTitles(titleIn);
    [x, cancel, backdrop].forEach(function (n) { n.addEventListener("click", closeDetails); });
    setTimeout(function () { descIn.focus(); }, 0);
  }
  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  /* Der Titel hat genau so viele Zeilen, wie er braucht (2026-12-27; vorher immer eine leere dazu). Erst alle auf eine
     Zeile, dann alle messen, dann alle setzen: der Browser rechnet das Brett so zweimal, nicht einmal je Zeile. */
  function fitTitles(only) {
    var all = only && only.nodeType ? [only] : [].slice.call(document.querySelectorAll(".task .task__content"));
    if (!all.length) return;
    all.forEach(function (n) { n.rows = 1; });
    var cs = getComputedStyle(all[0]), line = parseFloat(cs.lineHeight) || 22, pad = (parseFloat(cs.paddingTop) || 0) + (parseFloat(cs.paddingBottom) || 0);
    var need = all.map(function (n) { return Math.max(1, Math.round((n.scrollHeight - pad) / line)); });
    all.forEach(function (n, i) { n.rows = need[i]; });
  }
  // Wie viele Zeilen ein Titel braucht, hängt an der Breite und an der Schrift; beides kann sich nach dem Zeichnen ändern.
  function watchWidth() {
    var wide = 0;
    if (window.ResizeObserver) new ResizeObserver(function (e) {
      var w = Math.round(e[0].contentRect.width); if (w !== wide) { wide = w; fitTitles(); }
    }).observe(document.getElementById("main"));
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { fitTitles(); });
  }
  function clearMarks() {
    document.querySelectorAll(".drop-before,.drop-after,.is-over,.is-dragging,.sec--over").forEach(function (n) {
      n.classList.remove("drop-before", "drop-after", "is-over", "is-dragging", "sec--over");
    });
  }

  /* ---------- parse ---------- */
  function parseQuick(raw, p) {
    var text = raw;
    var out = { content: "", priority: 1, labels: [], section_id: null, due: null };
    text = text.replace(/\b(pending|in.?progress|doing|audit|review|done)\b/i, function (m) {
      var k = m.toLowerCase().replace(/\s+/g, "");
      if (k === "pending") out.section_id = "pending";
      else if (k === "inprogress" || k === "doing") out.section_id = "in_progress";
      else if (k === "audit" || k === "review") out.section_id = "audit";
      else if (k === "done") out.section_id = "done";
      return " ";
    });
    text = text.replace(/\bp([1-4])\b/i, function (_, n) { out.priority = 5 - (+n); return " "; });
    text = text.replace(/@([^\s@#]+)/g, function (_, l) { out.labels.push(l); return " "; });
    text = text.replace(/\b(\d{4}-\d{2}-\d{2})\b/, function (_, d) {
      out.due = { date: d, string: d, is_recurring: false }; return " ";
    });
    if (!out.due) text = text.replace(/\b(today|tomorrow)\b/i, function (_, w) {
      var d = new Date();
      if (w.toLowerCase() === "tomorrow") d.setDate(d.getDate() + 1);
      var iso = d.toISOString().slice(0, 10);
      out.due = { date: iso, string: w.toLowerCase(), is_recurring: false };
      return " ";
    });
    out.content = text.replace(/\s+/g, " ").trim();
    return out;
  }

  /* ---------- paint ----------
     Jede Änderung zeichnet das Brett neu. Damit Fokus und Ausschnitt das überstehen (2026-12-27: der Fokus fiel auf die
     Seite zurück, das Brett sprang zur ersten Spalte), trägt jedes Bedienelement in data-k einen Namen, der gleich
     bleibt: «prio:<Karte>», «add:<Spalte>». Ist die Karte weg, geht der Fokus an «+ Add» ihrer Spalte. */
  function key(n, k) { n.dataset.k = k; return n; }
  function byKey(k) { return k ? [].filter.call(document.querySelectorAll("[data-k]"), function (n) { return n.dataset.k === k; })[0] || null : null; }
  function place(main) {
    var n = document.activeElement, k = n && n.dataset ? n.dataset.k : null, col = n && n.closest ? n.closest("[data-section]") : null;
    var add = col ? "add:" + col.dataset.section : null, same = main.dataset.project === state.active;
    var text = k && /^(TEXTAREA|INPUT)$/.test(n.tagName) ? { v: n.value, a: n.selectionStart, b: n.selectionEnd } : null;
    var board = main.querySelector(".board"), left = board ? board.scrollLeft : 0, y = window.scrollY, down = {};
    main.querySelectorAll(".col").forEach(function (c) { down[c.dataset.section] = c.querySelector(".col__body").scrollTop; });
    return function () {
      if (same) {
        var b = main.querySelector(".board");
        if (b) { b.scrollLeft = left; b.querySelectorAll(".col").forEach(function (c) { c.querySelector(".col__body").scrollTop = down[c.dataset.section] || 0; }); }
        if (window.scrollY !== y) window.scrollTo({ top: y, behavior: "instant" });
      }
      var m = byKey(k) || (k && same ? byKey(add) : null);
      if (!m) return;
      if (text && m.dataset.k === k && m.value !== text.v) { m.value = text.v; m.dispatchEvent(new Event("input")); }
      m.focus({ preventScroll: true });
      if (text && m.dataset.k === k && m.setSelectionRange) m.setSelectionRange(text.a, text.b);
    };
  }
  function paint() {
    var main = document.getElementById("main"), back = place(main);
    painting = true;
    paintNav();
    main.textContent = "";
    painting = false;
    var p = project();
    main.dataset.project = p ? state.active : "";   // project-head.js: das Menü «⋯» gilt dem gezeigten Projekt, nicht dem zuletzt gespeicherten
    if (!p) {
      main.appendChild(el("div", "view", t("project.empty", "No project.")));
      return;
    }
    ensureLanes(p);
    var view = el("div", "view");
    view.appendChild(head(p));
    if (p.view === "board") { var board = boardView(p); view.appendChild(laneBar(p, board)); view.appendChild(board); }
    else view.appendChild(listView(p));
    view.appendChild(addBar(p));
    main.appendChild(view);
    fitTitles();
    back();
  }

  function paintNav() {
    var projects = document.getElementById("projects");
    if (!projects) return;

    projects.textContent = "";
    Object.keys(state.projects).forEach(function (id) {
      var pr = state.projects[id];
      // Abweichung vom Original: abgelegte Projekte stehen nicht in der
      // Leiste, sondern im Archiv auf /projects. Das gerade offene bleibt
      // sichtbar, sonst zeigt die Leiste nicht, wo man sich befindet.
      if (pr.is_archived && id !== state.active) return;
      var b = el("button", "navitem" + (id === state.active ? " is-on" : ""));
      b.type = "button";
      b.appendChild(el("span", "pdot"));
      b.appendChild(el("span", "navitem__t", pr.name));
      b.appendChild(el("span", "cnt", progress(pr)));
      b.addEventListener("click", function () {
        state.active = id; save(); paint();
        var burger = document.querySelector(".rail.is-open .rail__burger"); if (burger) burger.click();   // am Telefon: das Menü zu, sonst liegt es über dem gewählten Projekt
      });
      projects.appendChild(key(b, "project:" + id));
    });
  }

  /* Titel der Karte und Name des Projekts werden an Ort bearbeitet (2026-12-27 für beide gleich): Enter oder Verlassen
     speichert, Escape holt den gespeicherten Text zurück, leer bleibt keiner. Vorher stand der getippte Text sofort in
     der Karte: Escape brachte nichts zurück, und ein geleerter Titel blieb leer.
     blur statt change: nach einem Neuzeichnen hält der Browser mitgenommenen Text nicht für eine Änderung. */
  var painting = false;
  function inPlace(field, read, write) {
    function reset() { field.value = read(); field.dispatchEvent(new Event("input")); }
    field.value = read();
    field.addEventListener("blur", function () {
      if (painting) return;                             // das Feld fällt gerade weg; sein Text geht mit ins neue
      var v = field.value.trim();
      if (!v) toast(t("project.toast.titleEmpty", "Title can’t be empty"));
      if (!v || v === read()) reset(); else { write(v); if (field.isConnected) reset(); }
    });
    field.addEventListener("keydown", function (ev) {
      if (ev.key === "Escape") reset();
      if (ev.key === "Escape" || (ev.key === "Enter" && !ev.shiftKey)) { ev.preventDefault(); field.blur(); }
    });
  }

  function head(p) {
    var h = el("div", "view__head");
    var title = el("h1", "view__title");
    var inp = el("input");
    inp.setAttribute("aria-label", t("project.name.label", "Project name"));
    inPlace(inp, function () { return p.name; }, function (v) { p.name = v; save(); paint(); });
    title.appendChild(key(inp, "name"));
    h.appendChild(title);

    var tools = el("div", "view__tools");
    var seg = el("div", "seg");
    [["list", t("project.view.list", "List")], ["board", t("project.view.board", "Board")]].forEach(function (v) {
      var b = el("button", p.view === v[0] ? "is-on" : "", v[1]);
      b.type = "button";
      b.setAttribute("aria-pressed", String(p.view === v[0]));
      b.addEventListener("click", function () { p.view = v[0]; save(); paint(); });
      seg.appendChild(key(b, "view:" + v[0]));
    });
    tools.appendChild(seg);

    var sel = el("select");
    sel.setAttribute("aria-label", t("project.sort.label", "Sort order"));
    [["manual", t("project.sort.manual", "Manual order")], ["priority", t("project.sort.priority", "Priority")], ["due", t("project.sort.due", "Due date")]].forEach(function (o) {
      var op = el("option", null, o[1]); op.value = o[0];
      if (p.sort === o[0]) op.selected = true;
      sel.appendChild(op);
    });
    sel.addEventListener("change", function () { p.sort = sel.value; save(); paint(); });
    tools.appendChild(key(sel, "sort"));

    var hide = el("button", "ghost", p.showDone ? t("project.view.hideDone", "Hide done") : t("project.view.showDone", "Show done"));
    hide.type = "button";
    hide.addEventListener("click", function () { p.showDone = !p.showDone; save(); paint(); });
    tools.appendChild(key(hide, "showdone"));

    h.appendChild(tools);
    return h;
  }

  /* ===== VERTICAL SECTIONS (primary) ===== */
  function listView(p) {
    var wrap = el("div", "lanes");
    sections(p).forEach(function (sec) {
      if (sec.id === "done" && !p.showDone) return;

      var block = el("section", "sec sec--" + sec.id);
      block.id = "sec-" + sec.id;

      var h = el("div", "sec__h");
      var badge = el("span", "sec__badge");
      badge.setAttribute("data-lane", sec.id);
      h.appendChild(badge);
      h.appendChild(el("span", "sec__name", laneName(sec.id)));
      var mine = tops(p, sec.id);
      h.appendChild(el("span", "sec__n", String(mine.length)));
      // collapse toggle
      var chev = el("button", "sec__chev");
      chev.type = "button";
      chev.title = t("project.section.collapse", "Collapse section");
      chev.setAttribute("aria-label", chev.title);
      function fold() {
        block.classList.toggle("is-collapsed", !!folded[sec.id]);
        chev.textContent = folded[sec.id] ? "▸" : "▾"; chev.setAttribute("aria-expanded", String(!folded[sec.id]));
      }
      chev.addEventListener("click", function () { folded[sec.id] = !folded[sec.id]; fold(); });
      fold();
      h.insertBefore(key(chev, "fold:" + sec.id), h.firstChild);
      block.appendChild(h);

      var body = el("div", "sec__body");
      body.dataset.section = sec.id;
      wireSectionDrop(body, block, p, sec.id);

      if (!mine.length) {
        body.appendChild(el("div", "sec__empty", t("project.section.empty", "Drop tasks here · or add below")));
      }
      mine.forEach(function (task) {
        body.appendChild(taskRow(p, task, false));
        kids(p, task.id).forEach(function (c) {
          body.appendChild(taskRow(p, c, true));
        });
      });

      // add in this section
      body.appendChild(addButton(p, sec.id, "sec__add", t("project.section.addTask", "+ Add task")));

      block.appendChild(body);
      wrap.appendChild(block);
    });
    return wrap;
  }

  // «+ Add» ist in beiden Ansichten dasselbe Fenster (2026-12-27); die Liste hatte ein eigenes kleines Formular, das beim
  // Neuzeichnen samt Text verschwand. Mit Rang, Label und Termin in einer Zeile geht es in der Zeile unter dem Brett.
  function addButton(p, laneId, cls, label) {
    var b = el("button", cls, label); b.type = "button";
    b.addEventListener("click", function () {
      ask(t("project.ask.taskIn", "Task in {lane}", { lane: laneName(laneId) }), "", function (name) { addTask(p, { content: name, section_id: laneId }); });
    });
    return key(b, "add:" + laneId);
  }
  function addTask(p, o) {
    var q = live(p); o.id = uid("t"); o.order = q.tasks.length; q.tasks.push(taskObj(o)); save(); paint();
  }

  /* Bahnenleiste für Telefone (2026-09-08): ein Tipp rollt das Brett zur Bahn,
     die sichtbare Bahn ist markiert. Auf dem Schreibtisch versteckt (CSS). */
  function laneBar(p, board) {
    var bar = el("div", "lanebar");
    var lanes = sections(p).filter(function (s) { return s.id !== "done" || p.showDone; });
    lanes.forEach(function (sec) {
      var b = el("button", "lanebar__b", laneName(sec.id) + " "); b.type = "button"; b.dataset.section = sec.id;
      b.appendChild(el("span", "lanebar__n", String(tops(p, sec.id).length)));
      b.addEventListener("click", function () {
        var col = board.querySelector('.col[data-section="' + sec.id + '"]');
        if (col) col.scrollIntoView({ behavior: "smooth", inline: "start", block: "nearest" });
      });
      bar.appendChild(b);
    });
    function markLane() {
      var cols = board.querySelectorAll(".col"); if (!cols.length) return;
      var bl = board.getBoundingClientRect().left, best = null, bestD = 1e9;
      cols.forEach(function (c) { var d = Math.abs(c.getBoundingClientRect().left - bl); if (d < bestD) { bestD = d; best = c.dataset.section; } });
      bar.querySelectorAll(".lanebar__b").forEach(function (b) { b.classList.toggle("is-on", b.dataset.section === best); });
    }
    board.addEventListener("scroll", markLane, { passive: true });
    setTimeout(markLane, 0);
    return bar;
  }

  /* board = same sections horizontal */
  function boardView(p) {
    var wrap = el("div", "board");
    sections(p).forEach(function (sec) {
      if (sec.id === "done" && !p.showDone) return;
      var col = el("div", "col");
      col.dataset.section = sec.id;
      var h = el("div", "col__h");
      var badge = el("span", "sec__badge");
      badge.setAttribute("data-lane", sec.id);
      h.appendChild(badge);
      h.appendChild(document.createTextNode(laneName(sec.id)));
      var mine = tops(p, sec.id);
      h.appendChild(el("span", "col__cnt", String(mine.length)));
      col.appendChild(h);
      var body = el("div", "col__body");
      wireSectionDrop(body, col, p, sec.id);
      mine.forEach(function (task) { body.appendChild(taskRow(p, task, false)); });
      if (!mine.length) body.appendChild(el("div", "sec__empty", t("project.column.empty", "Drop here")));
      body.appendChild(addButton(p, sec.id, "col__add", t("project.column.add", "+ Add")));
      col.appendChild(body);
      wrap.appendChild(col);
    });
    return wrap;
  }

  function taskRow(p, task, isSub) {
    var row = el("div", "task" + (laneOf(task) === "done" ? " done" : "") + (isSub ? " task--sub" : ""));
    row.dataset.id = task.id;

    /* Karte (2026-12-27): Kreis und Titel in einer Zeile, darunter Beschreibung und Fälligkeit, zuunterst eine Zeile
       mit Rang, Spalte, Details und Griff. Platz in der Spalte und Löschen stehen im Fenster «Details»; die Knöpfe
       dafür (↑ ↓ ⓘ ✕) hielten vorher auf jeder Karte rechts 35 Pixel frei. */
    function startDrag(ev) {
      if (p.sort !== "manual") { p.sort = "manual"; toast(t("project.toast.sortManual", "Sort → manual")); }
      drag.id = task.id;
      row.classList.add("is-dragging");
      if (ev.dataTransfer) {
        ev.dataTransfer.effectAllowed = "move";
        try { ev.dataTransfer.setData("text/plain", task.id); } catch (e) {}
      }
    }
    // Ziehen lässt sich die ganze Karte, auch am Titel: er nimmt die Maus erst an, wenn er bearbeitet wird (project.css,
    // .task__content:not(:focus)); auf dem Text eines Textfelds beginnt Chromium sonst kein Ziehen. Ein Klick darauf
    // beginnt die Bearbeitung dort, wohin geklickt wurde.
    row.draggable = true;
    row.addEventListener("dragstart", function (ev) { if (ev.target === row) startDrag(ev); else ev.preventDefault(); });
    row.addEventListener("click", function (ev) {
      var r = name.getBoundingClientRect(), x = ev.clientX, y = ev.clientY;
      if (ev.target !== row || x < r.left || x > r.right || y < r.top || y > r.bottom) return;
      name.focus();
      var at = document.caretPositionFromPoint ? document.caretPositionFromPoint(x, y) : null;
      at = at && at.offsetNode === name ? at.offset : name.value.length; name.setSelectionRange(at, at);
    });
    row.addEventListener("dragend", function () {
      drag.id = null;
      row.classList.remove("is-dragging");
      clearMarks();
    });

    // Done TICK (circle) — grey until complete
    var check = el("button", "check" + (task.checked ? " on" : ""));
    check.type = "button";
    check.title = laneOf(task) === "done" ? t("project.task.checkReopen", "Done — click to reopen") : t("project.task.checkDone", "Mark done (moves to Done column)");
    check.setAttribute("aria-label", task.checked ? t("project.task.markNotDone", "Mark not done") : t("project.task.markDone", "Mark done"));
    check.addEventListener("click", function () {
      if (laneOf(task) === "done") moveToSection(p, task, "pending");
      else moveToSection(p, task, "done");
      save(); paint();
    });
    row.appendChild(key(check, "check:" + task.id));

    var name = el("textarea", "task__content");
    name.rows = 1;
    name.setAttribute("aria-label", t("project.task.titleAria", "Task title"));
    name.addEventListener("focus", function () { row.draggable = false; });   // beim Bearbeiten wählt die Maus Text aus
    name.addEventListener("blur", function () { row.draggable = true; });
    name.placeholder = t("project.task.titlePlaceholder", "Task title");
    name.addEventListener("input", function () { fitTitles(name); });
    inPlace(name, function () { return task.content; }, function (v) { task.content = v; save(); });
    row.appendChild(key(name, "title:" + task.id));

    // Short description preview on the card
    if (task.description) {
      var descPrev = el("p", "task__desc", task.description);
      descPrev.title = t("project.task.descTitle", "Open Details for full instructions");
      descPrev.addEventListener("click", function (ev) {
        ev.stopPropagation();
        openDetails(p, task);
      });
      row.appendChild(descPrev);
    }

    // Fälligkeit und Etiketten: nur wenn es welche gibt, sonst kostet es keine Zeile.
    if ((task.due && task.due.date) || (task.labels || []).length) {
      var info = el("div", "task__info");
      if (task.due && task.due.date) {
        var done = laneOf(task) === "done", d = dueWord(task.due.date);
        var pd = el("span", "pill " + (done ? "pill--due" : d.over ? "pill--over" : d.today ? "pill--today" : "pill--due"), d.text);
        pd.title = t("project.due.title", "Due {date}", { date: I.date(task.due.date, "day", task.due.date) }); info.appendChild(pd);
      }
      (task.labels || []).forEach(function (l) {
        info.appendChild(el("span", "pill pill--lbl", l));
      });
      row.appendChild(info);
    }

    var meta = el("div", "task__meta");
    // Priority FLAG (square + p#) — click cycles. Not a tick.
    var ui = uiPrio(task);
    var prio = el("button", "prio prio--" + ui, "p" + ui);
    prio.type = "button";
    prio.title = t("project.task.prioTitle", "Priority — click for p1 red → p2 orange → p3 blue → p4 grey");
    prio.setAttribute("aria-label", t("project.task.prioAria", "Priority p{n}, click to change", { n: ui }));
    prio.addEventListener("click", function (ev) {
      ev.stopPropagation();
      cyclePriority(p, task);
    });
    meta.appendChild(key(prio, "prio:" + task.id));

    // Column select: the way to move a card without dragging it
    var move = el("select", "move-sel");
    move.setAttribute("aria-label", t("project.task.moveTo", "Move to column"));
    move.title = t("project.task.moveTo", "Move to column");
    LANES.forEach(function (lane) {
      var op = el("option", null, laneName(lane.id));
      op.value = lane.id;
      if (lane.id === laneOf(task)) op.selected = true;
      move.appendChild(op);
    });
    move.addEventListener("change", function () {
      var dest = move.value;
      if (dest === laneOf(task)) return;
      moveToSection(p, task, dest);
      save(); paint();
      toast("→ " + laneName(dest));
    });
    meta.appendChild(key(move, "move:" + task.id));

    // Details: instructions, due date, position in the column, delete
    var hasDetail = !!(task.description || task.instructions);
    var det = el("button", "pill pill--detail" + (hasDetail ? " has-text" : ""), t("project.task.details", "Details"));   // gestrichelt, solange nichts darin steht
    det.type = "button";
    det.title = t("project.task.detailsTitle", "Description, instructions, due date, position, delete");
    det.addEventListener("click", function (ev) {
      ev.stopPropagation();
      openDetails(p, task);
    });
    meta.appendChild(key(det, "details:" + task.id));

    // Der Griff, nur wo es Berührung gibt: er hebt die Karte sofort, ohne langes Drücken.
    var grip = el("span", "grip", "⠿");
    grip.setAttribute("aria-hidden", "true");
    meta.appendChild(grip);
    row.appendChild(meta);

    // drop on task = reorder within / take target's section
    row.addEventListener("dragover", function (ev) {
      if (!drag.id || drag.id === task.id) return;
      ev.preventDefault();
      var r = row.getBoundingClientRect();
      var after = (ev.clientY - r.top) > r.height / 2;
      row.classList.toggle("drop-after", after);
      row.classList.toggle("drop-before", !after);
    });
    row.addEventListener("dragleave", function () {
      row.classList.remove("drop-before", "drop-after");
    });
    row.addEventListener("drop", function (ev) {
      if (!drag.id || drag.id === task.id) return;
      ev.preventDefault(); ev.stopPropagation();
      var after = row.classList.contains("drop-after");
      clearMarks();
      var moving = p.tasks.filter(function (x) { return x.id === drag.id; })[0];
      if (!moving) return;
      moveToSection(p, moving, laneOf(task), task, after);
      save(); paint();
      toast("→ " + laneName(laneOf(task)));
    });

    wireTouch(p, task, row, grip);
    return row;
  }

  /* ---- Berührung (2026-09-08) ----
     HTML5-Drag feuert auf Telefonen nicht. Nach Android-Konvention (Material):
     der Griff hebt die Karte sofort, ein langer Druck auf die Karte ebenso; ein
     Schatten folgt dem Finger, die Bahn unter dem Finger nimmt die Karte an,
     das Brett rollt am Rand mit. Kurzes Vibrieren beim Aufnehmen, wo der Browser es erlaubt.
     Quer wischen rollt das Brett (2026-12-27): vorher schob es die Karte unter dem Finger in die nächste Bahn, und wer
     nur nachsehen wollte, was dort steht, hatte sie verschoben. */
  var touch = { id: null, lifted: false, ghost: null, timer: null, x: 0, y: 0, startX: 0, startY: 0, moved: false, gx: 0, gy: 0 };
  function wireTouch(p, task, row, grip) {
    function lift(x, y, pointerId) {
      touch.lifted = true;
      row.classList.add("is-dragging");
      var r = row.getBoundingClientRect();
      var g = row.cloneNode(true); g.className = "task task--ghost";
      g.style.width = r.width + "px"; g.style.left = r.left + "px"; g.style.top = r.top + "px";
      document.body.appendChild(g); touch.ghost = g; touch.gx = r.left - x; touch.gy = r.top - y;
      try { row.setPointerCapture(pointerId); } catch (e) {}
      if (navigator.vibrate) { try { navigator.vibrate(12); } catch (e) {} }
    }
    function unlift() {
      touch.lifted = false;
      if (touch.ghost) { touch.ghost.remove(); touch.ghost = null; }
      row.classList.remove("is-dragging"); clearMarks();
    }
    function target(x, y) {
      if (touch.ghost) touch.ghost.style.display = "none";
      var at = document.elementFromPoint(x, y);
      if (touch.ghost) touch.ghost.style.display = "";
      if (!at || !at.closest) return null;
      var col = at.closest(".col"); if (!col) return null;
      var over = at.closest(".task"); if (over === row) over = null;
      var after = false;
      if (over) { var rr = over.getBoundingClientRect(); after = (y - rr.top) > rr.height / 2; }
      return { col: col, section: col.dataset.section, row: over, after: after };
    }
    function mark(tg) {
      clearMarks(); row.classList.add("is-dragging");
      if (!tg) return;
      tg.col.classList.add("sec--over");
      if (tg.row) tg.row.classList.add(tg.after ? "drop-after" : "drop-before");
    }
    function autoScroll(x) {
      var board = row.closest(".board"); if (!board) return;
      var b = board.getBoundingClientRect();
      if (x < b.left + 44) board.scrollLeft -= 16; else if (x > b.right - 44) board.scrollLeft += 16;
    }
    function drop(x, y) {
      var tg = target(x, y); unlift();
      if (!tg) return;
      if (p.sort !== "manual") p.sort = "manual";
      var moving = p.tasks.filter(function (z) { return z.id === task.id; })[0]; if (!moving) return;
      var before = tg.row ? p.tasks.filter(function (z) { return z.id === tg.row.dataset.id; })[0] : null;
      moveToSection(p, moving, tg.section, before || null, tg.after);
      save(); paint(); toast("→ " + laneName(tg.section));
    }
    function down(ev, immediate) {
      if (ev.pointerType !== "touch") return;
      if (!immediate && ev.target.closest("button,select,textarea")) return;   // ein Titel, der gerade bearbeitet wird, behält seinen langen Druck
      clearTimeout(touch.timer);
      touch.id = ev.pointerId; touch.startX = touch.x = ev.clientX; touch.startY = touch.y = ev.clientY; touch.moved = false;
      if (immediate) lift(ev.clientX, ev.clientY, ev.pointerId);
      else touch.timer = setTimeout(function () { if (!touch.moved && touch.id === ev.pointerId) lift(touch.x, touch.y, ev.pointerId); }, 350);
    }
    function move(ev) {
      if (ev.pointerId !== touch.id) return;
      touch.x = ev.clientX; touch.y = ev.clientY;
      var dx = touch.x - touch.startX, dy = touch.y - touch.startY;
      if (!touch.lifted) { if (Math.abs(dx) > 10 || Math.abs(dy) > 10) { touch.moved = true; clearTimeout(touch.timer); } return; }
      if (ev.cancelable) ev.preventDefault();
      if (touch.ghost) { touch.ghost.style.left = (touch.x + touch.gx) + "px"; touch.ghost.style.top = (touch.y + touch.gy) + "px"; }
      mark(target(touch.x, touch.y)); autoScroll(touch.x);
    }
    function up(ev) {
      if (ev.pointerId !== touch.id) return;
      clearTimeout(touch.timer);
      if (touch.lifted) drop(touch.x, touch.y);
      touch.id = null;
    }
    function cancel(ev) { if (ev.pointerId !== touch.id) return; clearTimeout(touch.timer); if (touch.lifted) unlift(); touch.id = null; }
    // Ist die Karte aufgehoben, rollt der Browser nicht mehr mit; ohne das bräche er das Ziehen nach dem langen Druck ab.
    row.addEventListener("touchmove", function (ev) { if (touch.lifted && ev.cancelable) ev.preventDefault(); }, { passive: false });
    grip.addEventListener("pointerdown", function (ev) { down(ev, true); });
    row.addEventListener("pointerdown", function (ev) { if (ev.target === grip || grip.contains(ev.target)) return; down(ev, false); });
    [row, grip].forEach(function (n) { n.addEventListener("pointermove", move); n.addEventListener("pointerup", up); n.addEventListener("pointercancel", cancel); });
  }

  function wireSectionDrop(body, block, p, sectionId) {
    function over(ev) {
      if (!drag.id) return;
      ev.preventDefault();
      body.classList.add("is-over");
      block.classList.add("sec--over");
    }
    function leave(ev) {
      // only clear when leaving the body itself
      if (!body.contains(ev.relatedTarget)) {
        body.classList.remove("is-over");
        block.classList.remove("sec--over");
      }
    }
    body.addEventListener("dragover", over);
    body.addEventListener("dragleave", leave);
    body.addEventListener("drop", function (ev) {
      if (!drag.id) return;
      // if dropped on a task, task handler already ran
      if (ev.target.closest && ev.target.closest(".task") && ev.target.closest(".task") !== body) {
        // task drop handled separately
      }
      ev.preventDefault();
      clearMarks();
      var moving = p.tasks.filter(function (x) { return x.id === drag.id; })[0];
      if (!moving) return;
      // if already handled by task drop, skip — but task drop stops propagation
      moveToSection(p, moving, sectionId, null, false);
      save(); paint();
      toast("→ " + laneName(sectionId));
    });
  }

  function addBar(p) {
    var wrap = el("div", "addbar");
    var inp = el("input", "addbar__input");
    inp.type = "text";
    inp.placeholder = t("project.addbar.placeholder", "Add task…  pending | doing | audit | done · @label · p1 · today");
    inp.addEventListener("keydown", function (ev) {
      if (ev.key !== "Enter" || !inp.value.trim()) return;
      var q = parseQuick(inp.value, p);
      if (!q.content) return;
      var sec = q.section_id || "pending";
      inp.value = "";                                   // sonst nähme das Zeichnen den Text mit ins neue Feld
      addTask(p, { content: q.content, priority: q.priority, labels: q.labels, due: q.due, section_id: sec });
      toast(t("project.toast.addedTo", "Added → {lane}", { lane: laneName(sec) }));
    });
    wrap.appendChild(key(inp, "addbar"));

    wrap.appendChild(el("p", "addbar__hint",
      t("project.addbar.hint", "The circle marks a task as done, p1 to p4 is its priority. Drag a card to move it.")));
    return wrap;
  }

  /* chrome */
  var addBtn = document.getElementById("btn-add-project");
  if (addBtn) addBtn.addEventListener("click", function () {
    ask(t("project.ask.projectName", "Project name"), t("project.ask.newProject", "New project"), function (name) {
      var id = uid("p");
      var pr = {
        id: id, name: name, color: "#299438", view: "board", sort: "manual",
        showDone: true, sections: [], tasks: []
      };
      ensureLanes(pr);
      state.projects[id] = pr;
      state.active = id; save(); paint();
    });
  });

  I.ready(function () { state = load(); save(); });
  /* Öffnen aus einer Checkliste (2026-09-09): /project?p=<seed>. Die Saat aus
     seeds.js (oder die Hub-Datei aus app.js) wird ein Projekt dieses Bretts,
     Schritte werden Aufgaben in «Pending», Notizen zur Beschreibung. Gibt es das
     Projekt schon, wird es nur aktiv. Vorher landete «Open the checklist» auf
     einem leeren Projekt, weil dieses Brett die Saaten nie gelesen hat.
     Erst wenn das Wörterbuch feststeht (i18n): sonst würden beim ersten Besuch in einer anderen Sprache
     die englischen Schritte zu Karten; für en sofort, wie vorher. */
  I.ready(function openFromQuery() {
    var pid = new URLSearchParams(location.search).get("p"); if (!pid) return;
    if (state.projects[pid]) { if (state.active !== pid) { state.active = pid; save(); } return; }
    var seed = (window.__seeds || {})[pid], hubP = null;
    try { hubP = window.__hub && window.__hub.state().projects[pid]; } catch (e) {}
    var steps = hubP && hubP.steps ? hubP.steps.filter(function (s) { return !s.parent_id; }).map(function (s) { return { t: s.content || s.t || "", n: s.note || s.description || "", done: !!(s.checked || s.done) }; })
              : (seed && seed.steps ? seed.steps.map(function (s) { return { t: s.t || s.content || "", n: s.n || s.note || "", i: s.i || "", done: false }; }) : null);
    if (!steps || !steps.length) return;
    var now = new Date().toISOString();
    var np = { id: pid, name: (hubP && hubP.title) || (seed && seed.title) || pid, seed: pid, created_at: now, updated_at: now, sort: "manual", view: "board", showDone: true,
      tasks: steps.map(function (s, i) { return taskObj({ id: uid("t"), content: s.t, description: s.n, instructions: s.i || "", section_id: s.done ? "done" : "pending", checked: s.done, order: i, added_at: now }); }) };
    state.projects[pid] = np; state.active = pid; save();
    try { if (window.__hub && !hubP) window.__hub.record("open", "Project opened from checklist " + pid, pid); } catch (e) {}
  });

  // Gezeichnet wird, sobald das Wörterbuch feststeht; für en sofort und synchron, wie vorher.
  I.ready(function () { paint(); watchWidth(); });
})();
