/* Zwei kleine Bausteine, die zwei Seiten brauchen: das Dreipunktmenü und die
 * Rückfrage vor dem Löschen. Beide gehören dem Haus, nicht dem Browser — die
 * eingebauten prompt()- und confirm()-Fenster sehen auf jedem Rechner anders
 * aus und stehen ausserhalb des Entwurfs.
 *
 * Liegt in einer eigenen Datei, weil die Übersicht (/projects) und die
 * Projektansicht (/project) dieselbe Rückfrage stellen und dieselbe Form
 * zeigen sollen. window.__dlg ist die einzige Aussenkante.
 * Texte über I18N.t (i18n, 2026-12-01).
 */
(function () {
  "use strict";
  var I = window.I18N, t = I.t;

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  /* ---- Dreipunktmenü ----
     knopf: der Auslöser. eintraege: [{ text, gefahr, tun }] */
  function menu(knopf, eintraege) {
    knopf.addEventListener("click", function (ev) {
      ev.stopPropagation();
      var offen = document.querySelector(".menu");
      if (offen) {
        var warMeins = offen.__quelle === knopf;
        zu();
        if (warMeins) return;
      }
      var box = el("div", "menu");
      box.__quelle = knopf;
      box.setAttribute("role", "menu");
      eintraege.forEach(function (e) {
        var b = el("button", "menu__item" + (e.gefahr ? " menu__item--warn" : ""), e.text);
        b.type = "button";
        b.setAttribute("role", "menuitem");
        // Erst der Fokus zurück auf den Auslöser, dann die Handlung (2026-12-27): sonst merkte sich die Rückfrage den Eintrag, den es
        // schon nicht mehr gab, und nach «Cancel» oder Escape stand der Fokus auf der Seite.
        b.addEventListener("click", function () { zu(); knopf.focus(); e.tun(); });
        box.appendChild(b);
      });
      // Der Auslöser trägt die Stellung: position:relative sitzt in app.css.
      knopf.parentNode.appendChild(box);
      knopf.setAttribute("aria-expanded", "true");
      setTimeout(function () {
        document.addEventListener("click", zu);
        document.addEventListener("keydown", aufTaste);
      }, 0);
      var erster = box.querySelector(".menu__item");
      if (erster) erster.focus();
    });

    function aufTaste(ev) {
      if (ev.key === "Escape") { zu(); knopf.focus(); return; }
      var wohin = ev.key === "ArrowDown" ? 1 : ev.key === "ArrowUp" ? -1 : 0, alle = [].slice.call(document.querySelectorAll(".menu .menu__item"));
      if (!wohin || !alle.length) return;
      ev.preventDefault(); alle[(alle.indexOf(document.activeElement) + wohin + alle.length) % alle.length].focus();
    }
    function zu() {
      // Nur der eigene Auslöser (2026-12-27): vorher meldeten alle aufklappbaren Knöpfe der Seite «zu», auch das offene Menü am Telefon.
      var box = document.querySelector(".menu");
      if (box) { box.__quelle.setAttribute("aria-expanded", "false"); box.remove(); }
      document.removeEventListener("click", zu);
      document.removeEventListener("keydown", aufTaste);
    }
  }

  /* ---- Rückfrage ----
     { titel, text, knopf, gefahr, weiter } */
  function frage(o) {
    var alt = document.getElementById("dlg");
    if (alt) alt.remove();
    var back = el("div", "dlg");
    back.id = "dlg";
    back.setAttribute("role", "dialog");
    back.setAttribute("aria-modal", "true");
    back.setAttribute("aria-label", o.titel);
    var box = el("div", "dlg__box");
    box.addEventListener("click", function (ev) { ev.stopPropagation(); });

    box.appendChild(el("h2", "dlg__title", o.titel));
    if (o.text) box.appendChild(el("p", "dlg__text", o.text));

    var foot = el("div", "dlg__foot");
    var ab = el("button", "dlg__cancel", t("dialog.cancel", "Cancel"));
    ab.type = "button";
    var ok = el("button", "dlg__ok" + (o.gefahr ? " dlg__ok--warn" : ""), o.knopf || t("dialog.ok", "OK"));
    ok.type = "button";
    foot.appendChild(ab); foot.appendChild(ok);
    box.appendChild(foot);
    back.appendChild(box);
    document.body.appendChild(back);

    var vorher = document.activeElement;
    function zu() {
      document.removeEventListener("keydown", aufTaste);
      back.remove();
      if (vorher && vorher.focus) vorher.focus();
    }
    // Enter gehört dem Knopf, der den Fokus hat (2026-12-27): vorher löste es immer «weiter» aus, auch auf «Cancel», und das Projekt war gelöscht.
    function aufTaste(ev) {
      if (ev.key === "Escape") { zu(); return; }
      if (ev.key === "Enter" && ev.repeat) { ev.preventDefault(); return; }   // die Taste ist noch vom Menü her gedrückt: das ist keine Antwort
      if (ev.key === "Tab") { ev.preventDefault(); (document.activeElement === ok ? ab : ok).focus(); }
    }
    ab.addEventListener("click", zu);
    back.addEventListener("click", zu);
    ok.addEventListener("click", function () { zu(); o.weiter(); });
    document.addEventListener("keydown", aufTaste);
    (o.gefahr ? ab : ok).focus();                       // wird etwas gelöscht, ist «Abbrechen» die Vorgabe
  }

  window.__dlg = { menu: menu, frage: frage };
})();
