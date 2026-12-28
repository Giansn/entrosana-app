// Thema-Umschalter, gleiche Regel wie auf entrosana.com:
// ohne Attribut ist die Seite dunkel, data-theme="light" ist die gewählte Ausnahme.
// Der erste Teil läuft vor dem ersten Bild, damit nichts falsch aufblitzt.
try {
  if (localStorage.getItem("entrosana-theme") === "light") {
    document.documentElement.setAttribute("data-theme", "light");
  }
} catch (e) { /* Speicher gesperrt: dann eben ohne Erinnerung */ }

// Kurzes Menü (2026-12-26): wer nicht angemeldet ist, sieht in der Leiste nur Tools, Modules und Contribute, dazu «More».
// Ganz bleibt sie auf den Seiten, deren eigener Eintrag sonst fehlte (Arbeitsfläche, Projekte, Spur, Dienste), für
// Angemeldete und für alle, die «More» gewählt oder schon ein Projekt, die Spur oder die Dienste geöffnet haben.
// Läuft vor dem ersten Bild, damit nichts umspringt; ohne Skript steht die Leiste ganz da wie bisher.
try {
  (function () {
    var p = location.pathname.replace(/\/+$/, "") || "/";
    var inner = /^\/(workspace|projects?|records|services)$/.test(p);
    if (inner && p !== "/workspace") localStorage.setItem("entrosana-rail:more", "1");
    var t = JSON.parse(localStorage.getItem("entrosana-app:token") || "null");
    var isIn = !!(t && t.expires > new Date().toISOString()), full = inner || isIn || localStorage.getItem("entrosana-rail:more") === "1";
    if (!full) document.documentElement.setAttribute("data-rail", "short");
    if (isIn) document.documentElement.setAttribute("data-in", "");   // «Create an account» auf der Startseite: wer angemeldet ist, hat eines (K10; Regel in app.css)
  })();
} catch (e) { /* Speicher gesperrt: dann die ganze Leiste */ }
// Wer sich auf dieser Seite gerade anmeldet (me.js, status.js), bekommt die ganze Leiste sofort, nicht erst beim nächsten Laden.
window.__railFull = function () { document.documentElement.removeAttribute("data-rail"); var m = document.querySelector(".rail__more"); if (m) m.remove(); };
document.addEventListener("DOMContentLoaded", function () {
  var h = document.documentElement, last = document.querySelector('.rail__list > .rail__item[href="/contribute"]');
  if (h.getAttribute("data-rail") !== "short" || !last) return;
  var I = window.I18N || { t: function (k, f) { return f; }, ready: function (fn) { fn(); } };
  I.ready(function () {
    var NS = "http://www.w3.org/2000/svg", b = document.createElement("button"), g = document.createElement("span"), svg = document.createElementNS(NS, "svg"), pa = document.createElementNS(NS, "path");
    b.type = "button"; b.className = "rail__item rail__more"; g.className = "rail__glyph";
    svg.setAttribute("class", "ico"); svg.setAttribute("viewBox", "0 0 24 24"); svg.setAttribute("aria-hidden", "true"); svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor"); svg.setAttribute("stroke-width", "1.4"); svg.setAttribute("stroke-linecap", "round"); svg.setAttribute("stroke-linejoin", "round");
    pa.setAttribute("d", "M6 9.5l6 6 6-6"); svg.appendChild(pa); g.appendChild(svg);
    b.appendChild(g); b.appendChild(document.createTextNode(" " + I.t("rail.more", "More")));
    b.addEventListener("click", function () {
      h.removeAttribute("data-rail");
      try { localStorage.setItem("entrosana-rail:more", "1"); } catch (e) { /* siehe oben */ }
      var first = document.querySelector('.rail__list > .rail__item[href="/workspace"]'); b.remove(); if (first) first.focus();
    });
    last.parentNode.insertBefore(b, last.nextSibling);
  });
});

// "/" führt seit 2026-10-31 serverseitig auf /start (serve.mjs); die einmalige
// Weiche für Erstbesucher, die hier stand, ist damit entfallen.

// Anmeldeknopf im Kopf der Landeseite (2026-10-31): liegt ein gültiger Login auf dem Gerät,
// zeigt er dasselbe wie die Kopfpille im Hub, Kreis mit Initiale oder Bild und Name, und
// führt auf /me. Abmelden bleibt im Hub und auf /me.
// Texte über I18N.t (i18n, 2026-12-01); i18n.js steht erst nach dieser Datei, daher lokal mit Rückfall auf Englisch.
document.addEventListener("DOMContentLoaded", function () {
  var a = document.querySelector("[data-acct]");
  if (!a) return;
  var I = window.I18N || { t: function (k, f, v) { return String(f).replace(/\{(\w+)\}/g, function (m, x) { return v && v[x] != null ? v[x] : m; }); }, ready: function (fn) { fn(); } };
  I.ready(function () {
  try {
    var t = JSON.parse(localStorage.getItem("entrosana-app:token") || "null");
    if (!(t && t.expires > new Date().toISOString())) return;
    var label = t.name || t.email || I.t("theme.acct.fallback", "Account");
    var av = document.createElement("span"); av.className = "rail__avatar"; av.setAttribute("aria-hidden", "true");   // Schmuck: der Buchstabe wird gezeichnet, nicht geschrieben (wie in app.js)
    var initial = label.trim().charAt(0).toUpperCase();
    // Lädt das Bild nicht, steht der Anfangsbuchstabe da (2026-12-27, zweite Runde, C11; wie in app.js).
    if (t.avatar && t.id) { var im = document.createElement("img"); im.src = "/api/avatars/" + t.id + "?v=" + encodeURIComponent(t.avatar); im.alt = ""; im.className = "rail__avatarimg";
      im.addEventListener("error", function () { av.textContent = ""; av.setAttribute("data-initial", initial); }); av.appendChild(im); }
    else av.setAttribute("data-initial", initial);
    var nm = document.createElement("span"); nm.className = "rail__acctname"; nm.textContent = label;
    a.textContent = ""; a.appendChild(av); a.appendChild(nm);
    a.className = "rail__acct is-in solo__me"; a.setAttribute("aria-label", I.t("theme.acct.aria", "Your account: {name}", { name: label }));
  } catch (e) { /* siehe oben */ }
  });
});

document.addEventListener("DOMContentLoaded", function () {
  document.querySelectorAll("[data-theme-toggle]").forEach(function (b) {
    b.setAttribute("aria-pressed", String(document.documentElement.getAttribute("data-theme") === "light"));   // der Stand steht von Anfang an da, nicht erst nach dem ersten Klick (2026-12-27)
    b.addEventListener("click", function () {
      var h = document.documentElement;
      var goingLight = h.getAttribute("data-theme") !== "light";
      if (goingLight) {
        h.setAttribute("data-theme", "light");
      } else {
        h.removeAttribute("data-theme");
      }
      b.setAttribute("aria-pressed", String(goingLight));
      try {
        localStorage.setItem("entrosana-theme", goingLight ? "light" : "dark");
      } catch (e) { /* siehe oben */ }
    });
  });
});

// «Zurück» nach dem Abmelden (2026-12-27, siebte Durchsicht): der Browser hält eine verlassene Seite eine Weile fertig
// gezeichnet bereit. War sie angemeldet und ist inzwischen abgemeldet worden (oder jemand anders angemeldet), zeigte sie Namen,
// Adresse und Journal der vorigen Person, auf einem geteilten Schulrechner der nächsten. Dann lädt sie neu. Dieses Skript, weil
// jede Seite es lädt. Ist die Anmeldung dieselbe, geschieht nichts: getippter Text bleibt stehen.
// Gemerkt wird die letzte Anmeldung, die diese Seite kannte, schon beim Klick: «überall abmelden» löscht sie, bevor die
// Seite verlassen wird, und dann wäre beim Verlassen niemand mehr da. Bis die neue Seite steht, ist die alte unsichtbar.
//
// Nach «Sign out and clear this browser» (T24) reicht das nicht (2026-12-28, zweiter Blick): war beim Tippen niemand angemeldet, sieht die Anmeldung vorher und
// nachher gleich aus; und lädt der Browser die Seite neu, füllt Chromium ihre Felder wieder mit dem, was beim Verlassen darin stand, auch mit Name und Adresse.
// Darum legt der Knopf die Zeit der Leerung ab (app.js, clear), sonst nichts, und nur er. Eine Seite, die danach aufgerufen wird, trägt diese Zeit in ihrem Eintrag
// des Verlaufs; kommt eine ohne sie, und nicht mit einem gewöhnlichen Aufruf (also mit «Zurück», «Vorwärts», «Neu laden» oder in einem wieder geöffneten Reiter), ist
// sie von vorher und wird von vorn geladen. Im Speicher eines Reiters (sessionStorage) wüsste davon nicht, wer unterdessen auf einer anderen Seite war, etwa im
// Postfach mit dem Anmeldeverweis: dort kommt keine Meldung an.
(function () {
  var CLEARED = "entrosana-cleared";
  function get(k) { try { return localStorage.getItem(k) || ""; } catch (e) { return ""; } }
  function who() { try { return (JSON.parse(get("entrosana-app:token") || "null") || {}).token || ""; } catch (e) { return ""; } }
  // Von vorn: ein neuer Eintrag an der Stelle des alten, denn nur zu einem neuen merkt sich der Browser keine Felder. Ohne den Teil ab «?»: er nennt, was offen war,
  // und «/project?p=…» legte die Checkliste im geleerten Browser gleich wieder an (gefunden von COM). Ohne Rückfrage wegen getipptem Text: speichern
  // liesse er sich nicht mehr, und bliebe die Seite wegen der Frage stehen, sähe die nächste Person, was hier eben gelöscht wurde. Wer mit «beforeunload» fragt
  // (me.js, portfolio.js, project.js), sieht darum auf __cleared; ihm zuvorkommen lässt sich nicht: Chromium ruft diese Zuhörer in der Reihenfolge, in der sie dazukamen.
  // Und mit einem Zusatz, der an ihr anders ist als eben (28.12., Fund des unabhängigen Blicks): Firefox hält Getipptes auch selbst fest, das eines geschlossenen oder
  // entladenen Reiters und über einen Neustart hinweg, und trägt es ein, wenn die erste Seite, die im Reiter fertig lädt, genau dieselbe Adresse hat. Wann, erfährt keine
  // Seite; darum bleibt der Zusatz, solange sie offen ist, auch wo ein Skript die Adresse umschreibt. Die Reiter von /me tun das beim Zeichnen, und der Text von vorher stünde im
  // Formular der nächsten Person. «autocomplete» bleibt, wie es ist: es hilft beim Ausfüllen, und Firefox fragt hier nicht danach.
  // Er zählt hinauf: mit 1 und 2 im Wechsel hatte der dritte Aufruf wieder die Adresse des ersten, und Firefox den Text von damals dazu (Fund des Blicks auf 9f4ceaa).
  var extra = (/[?&](fresh=[1-9]\d{0,8})(?=&|$)/.exec(location.search) || [])[1], put = history.replaceState;
  // Bis die neue Seite da ist, läuft die alte weiter: eine Antwort, die erst dann kommt, legte die Zahl der Dienste oder die Nummer eines Vorschlags wieder in den eben
  // geleerten Browser (Fund des unabhängigen Blicks, 28.12.). Darum legt sie ab hier nichts mehr ab, welches Skript es auch versucht.
  function fresh() {
    window.__cleared = true; document.documentElement.hidden = true; try { Object.getPrototypeOf(localStorage).setItem = function () {}; } catch (e) { /* kein Speicher: dann liegt dort auch nichts */ }
    location.replace("?fresh=" + (extra ? Number(extra.slice(6)) + 1 : 1));   // ohne den Pfad davor: aus entrosana.app//anderswo.example/x führte er zum Namen anderswo.example
  }
  if (extra) history.replaceState = function (state, title, to) {
    if (to == null) return put.call(history, state, title);
    to = String(to); return put.call(history, state, title, /[?&]fresh=/.test(to) ? to : to.replace(/^([^?#]*)(\?[^#]*)?/, function (m, path, q) { return path + (q ? q + "&" : "?") + extra; }));
  };
  var at = get(CLEARED), was = who(), note = function () { was = who() || was; };
  function stamp() { if (at && (history.state || {}).cleared !== at) try { history.replaceState(Object.assign({}, history.state, { cleared: at }), ""); } catch (e) { /* ohne Vermerk: dann lädt sie einmal zu viel */ } }
  // Nach einem gewöhnlichen Aufruf gilt eine Seite nie als alt, sonst lüde sie ohne Ende: auch fresh() ist einer.
  function called() { var p = window.performance, n = p && p.getEntriesByType && p.getEntriesByType("navigation")[0]; return n ? n.type === "navigate" : !(p && p.navigation && p.navigation.type); }
  var then = (history.state || {}).cleared, active = navigator.userActivation;
  if (then ? then !== at : at && !called()) fresh(); else stamp();
  window.addEventListener("hashchange", stamp);   // ein Sprung in der Seite macht einen neuen Eintrag, ohne Vermerk
  document.addEventListener("click", note, true); window.addEventListener("pagehide", note);
  // Der Reiter, in dem geleert wurde, lädt nicht neu; dort steht dann das Formular zum Anmelden, und sein Eintrag im Verlauf ist noch einer von vorher. Mit dem ersten
  // Tippen wird er einer von danach, sonst wäre dieser Text nach «Zurück» weg (Fund des unabhängigen Blicks, 28.12.). Nicht schon beim Leeren: Firefox merkt sich
  // Getipptes nur neu, wenn jemand tippt, und hält bis dahin für diesen Reiter das von vorher fest.
  // Und davor: ruft jemand in einem wieder geöffneten Reiter, der noch leer ist, dieselbe Adresse selbst auf, hält diese Seite sich für neu, und Firefox trägt ihr den Text
  // von vor dem Leeren ein (Fund des Blicks auf 9f4ceaa). Zu sehen ist es daran, dass Text in ein Feld kommt, in dem niemand ist, bevor jemand etwas getan hat.
  document.addEventListener("input", function (ev) {
    if (at && !then && !extra && ev.isTrusted && active && !active.hasBeenActive && ev.target !== document.activeElement) { if (!window.__cleared) fresh(); return; }
    var now = get(CLEARED); if (now === at) return; at = now; was = who(); stamp();
  }, true);
  window.addEventListener("pageshow", function (ev) {
    if (!ev.persisted) return;
    if (get(CLEARED) !== at) fresh(); else if (who() !== was) { document.documentElement.hidden = true; location.reload(); }
  });
  // In einem anderen Reiter wurde dieser Browser geleert: hier stünden Projekte, Spur und Konto noch da, und der nächste Schritt schriebe sie zurück. Darum lädt
  // auch diese Seite von vorn. Nur localStorage.clear() meldet sich ohne Namen eines Schlüssels.
  window.addEventListener("storage", function (ev) { if (ev.key === null) fresh(); });
})();
