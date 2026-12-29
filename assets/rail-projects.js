/* Füllt die Projektliste in der Leiste, während die Seite noch geparst wird.
 *
 * Zwei Gründe für dieses Skript. Erstens das Flackern: ohne es trägt erst
 * app.js am Seitenende nach, der Browser zeichnet die leere Gruppe und die
 * Leiste springt bei jedem Wechsel. Zweitens die Quelle: die Projekte liegen
 * im Speicher der Verwaltung (entrosana-todo-demo:v3), nicht im Speicher des
 * Hubs. Vorher las die Leiste je nach Seite eine andere Liste.
 *
 * Auf /project füllt paintNav der Verwaltung dieselbe Gruppe. Dieses Skript
 * schreibt deshalb von sich aus nur, wenn sie noch leer ist.
 *
 * window.__rail() zeichnet auf Zuruf neu. Die Übersicht braucht das: wer dort
 * ein Projekt ablegt, zurückholt oder löscht, soll es sofort in der Leiste
 * sehen und nicht erst nach dem nächsten Seitenwechsel.
 */
(function () {
  "use strict";
  var PROJ = "entrosana-todo-demo:v3";
  var HUB = "entrosana-app:v1";
  var LANES = ["pending", "in_progress", "audit", "done"];
  var t = window.I18N ? window.I18N.t : function (k, f) { return f; };   // i18n.js steht im <head> (2026-12-01)

  function read(key) {
    try { return JSON.parse(localStorage.getItem(key) || "null"); } catch (e) { return null; }
  }
  function laneOf(t) {
    var id = t.section_id || t.status || "pending";
    return LANES.indexOf(id) >= 0 ? id : (t.checked ? "done" : "pending");
  }

  function male() {
    var box = document.getElementById("projects");
    if (!box) return;
    box.textContent = "";
    var s = read(PROJ);
    if (s && window.__hub && window.__hub.inPageLanguage) window.__hub.inPageLanguage(s.projects);   // ein zweiter Reiter in einer anderen Sprache (app.js)
    var ids = (s ? Object.keys(s.projects || {}) : []).filter(function (id) {
      // Abgelegtes stört hier nicht mehr; es steht auf /projects im Archiv.
      // Das gerade offene Projekt bleibt sichtbar, auch wenn es abgelegt ist,
      // sonst zeigt die Leiste nicht, wo man sich befindet.
      return !s.projects[id].is_archived || id === s.active;
    });
    if (!ids.length) {
      var none = document.createElement("p");
      none.className = "rail__none";
      none.textContent = t("rail.projectsNone", "none yet");
      box.appendChild(none);
    }
    ids.forEach(function (id) {
      var p = s.projects[id];
      var tasks = p.tasks || [];
      var done = tasks.filter(function (t) { return laneOf(t) === "done"; }).length;
      // Genau die Form, die paintNav der Kopie erzeugt: Punkt, Name als
      // blosser Text, Zähler. Nur so greift auf /project und auf allen
      // anderen Seiten derselbe Regelsatz aus app.css.
      var a = document.createElement("a");
      a.className = "navitem" + (id === s.active ? " is-on" : "");
      a.href = "/project?p=" + encodeURIComponent(id);
      a.appendChild(document.createElement("span")).className = "pdot";
      var nm = document.createElement("span"); nm.className = "navitem__t"; nm.textContent = p.name || t("rail.projectUntitled", "Untitled"); a.appendChild(window.I18N ? window.I18N.asEnglish(nm) : nm);   // Ellipse statt abgeschnittenem Zähler (2026-09-09)
      var cnt = document.createElement("span");
      cnt.className = "cnt";
      cnt.textContent = done + "/" + tasks.length;
      a.appendChild(cnt);
      box.appendChild(a);
    });
  }

  // Beim Laden nur zeichnen, wenn die Gruppe leer ist: auf /project füllt sie
  // paintNav der Kopie, und zwei Zeichner in derselben Gruppe flackern.
  var erste = document.getElementById("projects");
  if (erste && !erste.children.length) male();
  window.__rail = male;
  // Auf der ersten Seite nach der Wahl einer Sprache kommen die Texte erst nach der Leiste an: «none yet» blieb dort englisch (G5, 2026-12-28).
  if (window.I18N && window.I18N.lang !== "en") window.I18N.ready(function () { wieder(); });
  // «Zurück» zeigt eine aufbewahrte Seite, und ein zweiter Reiter ändert die Projekte (2026-12-27); auf /project zeichnet project.js.
  function wieder() { var m = document.getElementById("main"); if (!m || !("project" in m.dataset)) male(); }
  window.addEventListener("entrosana:i18n", wieder);   // sie kamen erst nach der Wartezeit von i18n.js
  window.addEventListener("pageshow", function (ev) { if (ev.persisted) wieder(); });
  window.addEventListener("storage", function (ev) { if (ev.key === PROJ || ev.key === null) wieder(); });

  // Die Zähler der Aufzeichnungskette kommen weiterhin aus dem Hub-Speicher.
  function set(id, value) {
    var n = document.getElementById(id);
    if (n) n.textContent = value || "";
  }
  var hub = read(HUB);
  if (hub) {
    var recs = hub.records || [];
    set("rec-count", recs.length);
    var heute = new Date().toDateString();
    set("rec-today", recs.filter(function (r) {
      return new Date(r.t).toDateString() === heute;
    }).length);
  }
  // Zähler (2026-09-10): die eigene Liste setzt ihn auf /services; der Schnappschuss von e14 zählt nur für das Team.
  try { var tk = JSON.parse(localStorage.getItem("entrosana-app:token") || "null"); if (window.__services && tk && (tk.standing === "owner" || tk.standing === "reviewer")) set("svc-count", window.__services.services.length); else set("svc-count", ""); } catch (e) { set("svc-count", ""); }

  // Die Projektliste klappt am Eintrag selbst auf und zu; der Zustand
  // übersteht den Seitenwechsel. Standard ist offen. Läuft synchron vor dem
  // ersten Zeichnen, darum blitzt beim Laden kein falscher Zustand auf.
  var wrap = document.getElementById("proj-wrap");
  var chev = document.querySelector(".rail__chev");
  if (wrap && chev) {
    var zu = false;
    try { zu = localStorage.getItem("entrosana-rail:projects") === "closed"; } catch (e) { /* Speicher gesperrt */ }
    if (zu) { wrap.classList.add("is-closed"); chev.setAttribute("aria-expanded", "false"); }
    chev.addEventListener("click", function () {
      var closed = wrap.classList.toggle("is-closed");
      chev.setAttribute("aria-expanded", closed ? "false" : "true");
      try { localStorage.setItem("entrosana-rail:projects", closed ? "closed" : "open"); } catch (e) { /* dito */ }
    });
  }

  // Die Gruppe «Record trail» ist zugeklappt, bis jemand sie öffnet (2026-12-27, Wunsch des Eigentümers: die
  // Aufzeichnung steht nur noch hier, zugeklappt). Die Wahl übersteht den Seitenwechsel. Auf der Seite der
  // Aufzeichnungen selbst steht die Gruppe offen, damit der aktive Eintrag sichtbar ist; das gilt nicht als Wahl.
  // <details> klappt auch ohne dieses Skript; es merkt sich nur die Wahl. Gespeichert wird allein nach einem Klick
  // oder Tastendruck auf den Titel, nicht nach dem Öffnen von hier aus.
  var fold = document.querySelector(".rail__fold");
  if (fold) {
    var offen = false, vonHand = false;
    try { offen = localStorage.getItem("entrosana-rail:records") === "open"; } catch (e) { /* Speicher gesperrt */ }
    if (offen || fold.querySelector(".is-active")) fold.open = true;
    var titel = fold.querySelector("summary");
    if (titel) titel.addEventListener("click", function () { vonHand = true; });
    fold.addEventListener("toggle", function () {
      if (!vonHand) return;
      vonHand = false;
      try { localStorage.setItem("entrosana-rail:records", fold.open ? "open" : "closed"); } catch (e) { /* dito */ }
      if (fold.open) fold.scrollIntoView({ block: "nearest" });   // in einem niedrigen Fenster öffnete sie sich unter dem Rand der Leiste
    });
  }

  // Der Burger unter 760 px klappt die Leiste auf und zu. Hier verdrahtet,
  // weil dieses Skript auf jeder Seite direkt nach der Leiste läuft.
  var burger = document.querySelector(".rail__burger");
  if (burger) burger.addEventListener("click", function () {
    var rail = burger.closest(".rail");
    var open = rail.classList.toggle("is-open");
    burger.setAttribute("aria-expanded", open ? "true" : "false");
  });
  // Escape schliesst es wieder (2026-12-27), und der Fokus geht zum Knopf zurück.
  if (burger) burger.closest(".rail").addEventListener("keydown", function (ev) {
    if (ev.key === "Escape" && burger.getAttribute("aria-expanded") === "true") { burger.click(); burger.focus(); }
  });
})();

/* Der Rollhinweis der Leiste (2026-09-10, dritter Durchgang).
 *
 * Vorgeschichte: der Systembalken schneidet beide 26-px-Rundungen und setzt
 * unter Windows Pfeile in die Ecken. Ganz ausblenden verbarg, dass unten noch
 * etwas liegt. Ein dauerhaft sichtbarer Griff wurde zur senkrechten Linie,
 * weil die Leiste nur knapp überläuft: bei 773 px Inhalt in 591 px Rahmen
 * deckt der Griff drei Viertel der Bahn und stösst dabei an die Zähler.
 *
 * Ein Verlauf an der Unterkante war der nächste Versuch und ebenfalls falsch:
 * er hängt am Polster der Leiste, nicht am Kartenrand, und stand als graues
 * Rechteck mit harten Kanten über «Verify chain».
 *
 * Es bleibt der Griff, und den gibt es nur während des Rollens. Im
 * Ruhezustand steht an der Kante nichts.
 *
 * Seit dem 2026-12-28 rollt nur noch die Liste, Marke und Fuss stehen. Dass es weitergeht, verrät auch die Ruhe: die Liste blendet unten aus,
 * wo noch etwas kommt, und oben, was schon weggerollt ist (is-more, is-past in app.css), als Maske auf ihr selbst und darum ohne Kante, anders
 * als der Verlauf von damals.
 */
(function () {
  var rail = document.querySelector(".rail"), list = rail && rail.querySelector(".rail__list");
  if (!list) return;
  list.tabIndex = -1;   // Firefox hielt mit Tab sonst auch auf dem Kasten selbst; die Einträge darin sind der Halt

  var MIN = 26;
  var bar = document.createElement("div");
  bar.className = "rail__scroll";
  bar.setAttribute("aria-hidden", "true");
  bar.appendChild(document.createElement("i"));
  rail.insertBefore(bar, rail.firstChild);
  var thumb = bar.firstChild;

  var idle;
  function mark(name, on) { if (rail.classList.contains(name) !== on) rail.classList.toggle(name); }
  function draw() {
    var sh = list.scrollHeight, ch = list.clientHeight, max = sh - ch;
    mark("is-more", max - list.scrollTop > 2); mark("is-past", max > 2 && list.scrollTop > 2);
    if (max < 3) { rail.classList.remove("has-scroll"); return; }
    rail.classList.add("has-scroll");
    var h = Math.max(MIN, Math.round(ch * ch / sh));
    thumb.style.height = h + "px";
    thumb.style.transform = "translateY(" + (list.offsetTop + Math.round((ch - h) * (list.scrollTop / max))) + "px)";
  }
  function wake() {
    rail.classList.add("is-scrolling");
    clearTimeout(idle);
    idle = setTimeout(function () { rail.classList.remove("is-scrolling"); }, 700);
  }

  list.addEventListener("scroll", function () { draw(); wake(); }, { passive: true });
  addEventListener("resize", draw);
  // Auch jeder Eintrag: klappt eine Gruppe auf oder kommen Projekte dazu, wächst der Inhalt und nicht der Kasten.
  if (window.ResizeObserver) { var seen = new ResizeObserver(draw); [list].concat(Array.prototype.slice.call(list.children)).forEach(function (n) { seen.observe(n); }); }
  draw();
  // Der Eintrag dieser Seite ist zu sehen, auch wenn er weit unten in einer Liste steht, die rollt. Noch einmal, wenn die Seite fertig geladen ist: der Umschalter
  // EN/DE kommt erst dann in den Fuss und nimmt der Liste eine Zeile. Hat unterdessen jemand gerollt, bleibt sie, wo sie ist.
  var at = 0;
  function here() {
    var on = list.querySelector(".is-active"); if (!on || list.scrollTop !== at) return;
    draw(); if (rail.classList.contains("is-more")) on.scrollIntoView({ block: "nearest" }); at = list.scrollTop;
  }
  here(); window.addEventListener("load", here);
})();
