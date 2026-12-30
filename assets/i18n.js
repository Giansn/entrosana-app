/* i18n.js — Sprache der Oberfläche (2026-12-01). Steht im <head> jeder Seite direkt nach
 * theme.js und läuft vor dem ersten Bild.
 *
 * Englisch ist die Quelle und bleibt in den Seiten und Skripten stehen: die Konsole :8396
 * schreibt es dort hinein, tools/hub-sync.sh checkt es ein. Ein Wörterbuch
 * assets/i18n/<sprache>.json legt nur Übersetzungen darüber; fehlt ein Schlüssel oder die
 * ganze Sprache, bleibt das Englische stehen, nie ein leerer Text.
 *
 *   <a data-i18n="rail.tools">…</a>                 der Text des Elements; hat es Kindelemente
 *                                                   (Glyphe, Zähler), nur sein erster eigener Textknoten,
 *                                                   oder der Text in einer Grössenhülle der Konsole
 *   <p data-i18n-rich="k">Read <a>this</a>.</p>     Text mit Inline-Kindern: «Read <0>this</0>.»; die
 *                                                   Übersetzung ordnet die Marken um, die Elemente bleiben
 *   data-i18n-attr="placeholder:k1;aria-label:k2"   Attribute, Englisch = der Wert im HTML
 *   I18N.t("key", "English {name}", { name: x })    Text aus Skripten, mit {name}-Platzhaltern
 *   I18N.tn("key", n, "{count} item", "{count} items")   Mehrzahl nach Intl.PluralRules; Schlüssel
 *                                                   key.one, key.other (und few/many, wo die Sprache sie hat)
 *   I18N.said(antwort)                              was der Dienst sagt, in der Sprache der Seite (T9): neben error
 *                                                   (Englisch, für Programme) steht say mit Schlüssel, Englisch und Werten;
 *   I18N.sentence(text)                             derselbe Text als ganzer Satz, wo er allein steht
 *   I18N.area(a), I18N.erased(x)                    ein gespeichertes Gebiet als Wort; «(erased)», wo ein gelöschtes Konto stand
 *   I18N.num(n)                                     Zahlen; für en genau die Zahl, sonst Intl mit I18N.locale
 *   I18N.date(iso, "day"|"minute", englisch)        ein Zeitpunkt als Tag oder mit Uhrzeit, in der Zeitzone dessen, der
 *                                                   liest (2026-12-28, G1); für en «2026-12-28 01:26» oder das mitgegebene Englisch
 *   I18N.local(iso), I18N.ago(iso)                  derselbe Zeitpunkt als «2026-12-28 01:26»; vor wie vielen Kalendertagen er war
 *   I18N.book()                                     womit die Seite übersetzt: 0 kein Wörterbuch, 1 das eines früheren Stands, 2 das heutige
 *   Katalog und Checklisten (window.__catalogue, window.__seeds) werden beim Zuweisen übersetzt:
 *   cat.<abschnitt>.<slug>.<feld>, seed.<id>.<feld>; Einträge auf dem Gleis «contributed» (Text
 *   von Beitragenden) nie.
 *
 * Welche Sprachen an sind, setzt serve.mjs als data-i18n-on am <html> (UI_LANGS_ON, die eine
 * Stelle); ohne das Attribut nur en. Welche Sprache gilt: ?lang=xx in der Adresse (wird gemerkt;
 * so kommt man von entrosana.com/de/ in Deutsch an), sonst angemeldet die zuletzt verlangte, wenn das
 * Konto eine andere hat (ui_lang_here in der Marke), oder die des Kontos (ui_lang), sonst
 * localStorage["entrosana-app:lang"], sonst, wenn serve.mjs data-i18n-auto="1" setzt, die Sprache des
 * Browsers (mit der Länder-Erkennung: data-i18n-suggest), sonst en. Die Sprache des Browsers liegt
 * immer als Hinweis in I18N.hint.
 *
 * Länder-Erkennung (2026-12-01, aus; COUNTRY_HINT in serve.mjs): setzt serve.mjs data-i18n-suggest="de",
 * erscheint einmal ein Hinweis in dieser Sprache («Diese Seite gibt es auch auf Deutsch»), aber nur ohne
 * ?lang=, ohne ui_lang im Konto und ohne gemerkte Wahl, und nur wenn das Wörterbuch alle drei Texte hat.
 * «Auf Deutsch lesen» wählt wie der Umschalter; Schliessen merkt die Sprache der Seite als Wahl.
 *
 * Für en geschieht nichts: kein Abruf, keine Klasse, kein Eingriff ins DOM. Für eine andere
 * Sprache bekommt <html> lang und die Klasse i18n-wait (app.css blendet [data-i18n] so lange
 * aus), bis das Wörterbuch angewandt ist, höchstens SHOW_MS lang; dann steht Englisch da. Was Skripte
 * mit ready() zeichnen, wartet länger, bis WAIT_MS: einmal englisch gezeichnet, bliebe es so.
 * Das Wörterbuch kommt aus localStorage, solange es zum Stand des Servers passt (serve.mjs
 * setzt data-i18n-v am <html>), sonst einmal per Abruf. Bleibt der aus, gilt für diese Seite das
 * gemerkte eines früheren Stands, und zwar nach SHOW_MS für Rahmen und Skripte. Wer beim Laden mit t() zeichnet und
 * auch beim allerersten Besuch übersetzt sein will, wartet mit I18N.ready(fn); für en ruft
 * ready() sofort und synchron zurück, die Reihenfolge der Skripte bleibt dieselbe. */
(function () {
  "use strict";
  var root = document.documentElement;
  var KNOWN = ["en", "de", "es"];         // wie UI_LANGS in api/i18n.mjs (api/test/i18n.test.mjs prüft das)
  var ENABLED = (root.getAttribute("data-i18n-on") || "en").split(",").filter(function (l) { return /^[a-z]{2}$/.test(l); });
  if (ENABLED.indexOf("en") < 0) ENABLED.unshift("en");
  var AUTO = root.getAttribute("data-i18n-auto") === "1";
  var SUGGEST = root.getAttribute("data-i18n-suggest") || "";
  // Docs-Hosts: dort steht die Sprache in der Adresse (/de/…) und docs-render.mjs setzt sie fest; kein Umschalter
  // von hier, die Seite bringt ihre eigenen Verweise mit.
  var FIXED = root.getAttribute("data-i18n-fixed");
  // Übersetzung zu einem Englisch, das sich seither geändert hat: Englisch zeigen (Vorgabe), oder mit
  // data-i18n-stale="show" die alte Übersetzung (SHOW_STALE in serve.mjs).
  var SHOW_STALE = root.getAttribute("data-i18n-stale") === "show";
  var NAMES = { en: "English", de: "Deutsch", es: "Español" };
  // Schreibweise von Zahlen und Daten je Sprache; de in Schweizer Form (1’234, 01.12.2026), es lateinamerikanisch
  // (1,234.5, 01/12/2026). Wie LOCALES in api/i18n.mjs.
  var LOCALES = { en: "en", de: "de-CH", es: "es-419" };
  var KEY = "entrosana-app:lang", TOKEN = "entrosana-app:token", CACHE = "entrosana-app:i18n:", SHOW_MS = 1000, WAIT_MS = 3000;

  function get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function set(k, v) { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) { /* Speicher gesperrt */ } }
  function token() { try { var t = JSON.parse(get(TOKEN) || "null"); return t && t.expires > new Date().toISOString() ? t : null; } catch (e) { return null; } }
  function on(l) { return ENABLED.indexOf(l) >= 0; }
  var hint = null;
  try { (navigator.languages || [navigator.language]).some(function (x) { var l = String(x || "").slice(0, 2).toLowerCase(); if (KNOWN.indexOf(l) >= 0) { hint = l; return true; } return false; }); } catch (e) {}
  var asked = null;
  try { asked = (new URLSearchParams(location.search).get("lang") || "").toLowerCase(); } catch (e) {}
  if (asked && on(asked) && !FIXED) { set(KEY, asked); here(asked); }   // ausdrücklich verlangt: gilt und wird gemerkt
  // Verlangt eine Adresse eine andere Sprache als die des Kontos, gilt sie auf diesem Gerät, bis jemand etwas anderes verlangt (2026-12-30): bis dahin galt sie nur für die eine Seite,
  // und der nächste Klick führte in die Sprache des Kontos zurück. Sie steht in der Marke (ui_lang_here) und geht mit ihr. Das Konto erfährt nichts davon und behält seine Sprache, auch
  // für die Briefe: einen Verweis kann jemand anderes geschickt haben. Der Vermerk geht mit jeder Wahl im Umschalter, wenn eine Adresse die Sprache des Kontos verlangt, und wenn das
  // Konto eine andere nennt als zuletzt (heard): dann wurde seither auf einem anderen Gerät gewählt.
  function here(l) {
    var t = token(), x = t && t.ui_lang && t.ui_lang !== l ? l : undefined; if (!t || t.ui_lang_here === x) return;
    t.ui_lang_here = x; set(TOKEN, JSON.stringify(t));
  }
  function held(t) { return t && on(t.ui_lang_here) ? t.ui_lang_here : (t && t.ui_lang) || ""; }   // was angemeldet auf diesem Gerät gilt
  function choose() {
    if (FIXED) return on(FIXED) ? FIXED : "en";
    if (asked && on(asked)) return asked;
    var l = held(token());
    if (on(l)) return l;   // das Konto gewinnt, sobald es bekannt ist
    l = get(KEY) || "";
    if (on(l)) return l;
    var auto = SUGGEST || hint;
    return AUTO && auto && on(auto) ? auto : "en";
  }
  // Eine Wahl liegt vor: ?lang=, die Sprache des Kontos oder die auf dem Gerät gemerkte.
  function chosen() { return !!((asked && on(asked)) || held(token()) || on(get(KEY) || "")); }

  var lang = choose(), dict = null, older = false /* dict gehört zu einem früheren Stand */, waiting = [], settled = lang === "en";
  // Ohne ?lang= in der Adresse: es gälte bei jedem «Zurück» und jedem Neuladen von vorn, auch über einer neueren Wahl.
  function drop() {
    if (!asked) return;
    try { var u = new URL(location.href); u.searchParams.delete("lang"); history.replaceState(history.state, "", u.pathname + u.search + u.hash); asked = null; } catch (e) {}
  }
  // Ist die verlangte Sprache gemerkt, braucht die Adresse sie nicht mehr. Sie bleibt, wo sie sonst verloren wäre: ohne Speicher.
  if (on(asked) && !FIXED && wish() === asked) drop();
  var locale = LOCALES[lang] || lang;

  // Kürzel wie hashOf in i18n-html.mjs (FNV-1a, 32 Bit, 8 Hex-Zeichen).
  function hash(x) {
    var h = 0x811c9dc5, str = String(x);
    for (var i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
    return ("0000000" + h.toString(16)).slice(-8);
  }
  function glatt(x) { return String(x).replace(/\s+/g, " ").trim(); }
  // Übersetzung zu key; mit english nur, wenn sie aus genau diesem Englisch entstand (src), siehe SHOW_STALE.
  function lookup(key, english) {
    var v = dict && Object.prototype.hasOwnProperty.call(dict, key) ? dict[key] : null, x = v;
    if (v && typeof v === "object") x = v.text;               // Form mit Quell-Hash: { text, src }
    if (typeof x !== "string" || !x) return null;
    if (!SHOW_STALE && english != null && v && typeof v === "object" && v.src && v.src !== hash(english)) return null;
    return x;
  }
  function fill(s, vars) {
    return !vars ? s : String(s).replace(/\{(\w+)\}/g, function (m, k) { return Object.prototype.hasOwnProperty.call(vars, k) && vars[k] != null ? String(vars[k]) : m; });
  }
  // Text aus Skripten: Übersetzung, sonst das mitgegebene Englisch, sonst der Schlüssel; nie leer.
  function t(key, fallback, vars) { return fill(lookup(key, fallback) || fallback || key, vars); }
  // Zahl: für en wie bisher String(n), sonst in der Schreibweise der Sprache. Spanisch ohne Zeichen zwischen den Tausendern (2026-12-29): «4,000»
  // liest sich in vielen Ländern als vier, und die festen Texte schreiben 4000.
  function num(n, opts) {
    if (lang === "en" || typeof n !== "number" || !isFinite(n)) return String(n);
    try { return new Intl.NumberFormat(locale, Object.assign({ useGrouping: lang !== "es" }, opts)).format(n); } catch (e) { return String(n); }
  }
  // Mehrzahl: key.one / key.other (de, es); Englisch wie bisher n === 1. {count} ist die Zahl.
  var rules = null;
  function tn(key, n, one, other, vars) {
    var v = {}, k; for (k in (vars || {})) v[k] = vars[k];
    if (v.count == null) v.count = num(n);
    if (lang !== "en" && dict) {
      try { rules = rules || new Intl.PluralRules(locale); } catch (e) { rules = { select: function (x) { return x === 1 ? "one" : "other"; } }; }
      var cat = rules.select(n), hit = lookup(key + "." + cat, cat === "one" ? one : other) || lookup(key + ".other", other);
      if (hit) return fill(hit, v);
    }
    return fill(n === 1 ? one : other, v);
  }
  // Was der Dienst sagt (api/messages.mjs, T9, 2026-12-28). Eine Meldung ist { key, text, vars }; ein Wert kann selbst eine sein oder
  // eine Liste davon («; » dazwischen). Antworten ohne say tragen einen Text, den nur ein Programm auslösen kann: auf einer englischen
  // Seite steht er da, in einer anderen Sprache mit einem Satz davor. Der Stand eines Dienstes steht in status statt in error.
  function sayText(m) {
    if (Array.isArray(m)) return m.map(sayText).join("; ");
    if (!m || typeof m !== "object") return typeof m === "number" ? num(m) : String(m == null ? "" : m);
    var v = {}, k; for (k in (m.vars || {})) v[k] = sayText(m.vars[k]);
    return t(m.key, m.text, v);
  }
  function said(j) {
    if (!j) return "";
    if (j.say) return sayText(j.say);
    if (!j.error) return String(j.status || "");
    return lang === "en" ? String(j.error) : t("msg.raw", "the platform answered: «{error}»", { error: j.error });
  }
  function sentence(x) { var s = String(x == null ? "" : x); return s ? s.charAt(0).toUpperCase() + s.slice(1) + (/[.!?]$/.test(s) ? "" : ".") : ""; }
  // Was der Dienst als Kürzel speichert, als Wort: das Gebiet eines Moduls oder Vorschlags (T9e) und die Stelle eines gelöschten Kontos (T9h, D7).
  function area(a) {
    return a === "social" ? t("status.area.social", "social") : a === "nature-based" ? t("status.area.natureBased", "nature-based")
         : a === "technical" ? t("status.area.technical", "technical") : a === "other" ? t("status.area.other", "other") : a || "";
  }
  // Die drei Texte eines Profils, die es je Sprache gibt (030, 2026-12-28): about, place, bio. x ist, was der Dienst über ein Konto liefert (profile, text_lang, texts). Gibt es
  // den Text in der Sprache l (ohne l: die der Seite), gilt der, sonst der der ersten Fassung; lang sagt, welche es ist, und "" heisst, niemand hat es gesagt. put() schreibt ihn
  // in ein Element, mit seiner Sprache, damit eine Vorlesestimme ihn nicht in der der Seite liest, und mit seiner Schreibrichtung.
  function textIn(x, key, l) { var v = (x.texts || {})[l || lang] || {}; return v[key] ? { text: v[key], lang: l || lang } : { text: (x.profile || {})[key] || "", lang: x.text_lang || "" }; }
  function put(n, x) { n.textContent = x.text; n.setAttribute("lang", x.lang); n.dir = "auto"; return n; }
  // Texte des Katalogs und der Checklisten, die es in der Sprache der Seite noch nicht gibt, stehen englisch da (2026-12-29, mit Spanisch: die der Module warten).
  // asEnglish(n) sagt es am Element (lang="en"), damit eine Vorlesestimme sie nicht spanisch liest, und nimmt es weg, sobald dort etwas anderes steht; still(x) sagt es
  // von einem Text allein. Was jemand selbst geschrieben hat, gehört nicht dazu: dessen Sprache kennt die Seite nicht.
  var only = {};
  function still(x) { return Object.prototype.hasOwnProperty.call(only, glatt(x)); }
  function asEnglish(n) {
    if (still(/^(INPUT|TEXTAREA)$/.test(n.tagName) ? n.value : n.textContent)) n.setAttribute("lang", "en"); else if (n.getAttribute("lang") === "en") n.removeAttribute("lang");
    return n;
  }
  function erased(x) { return x === "(erased)" ? t("me.erased", "(erased)") : x; }
  // Zum Suchen: klein, und Akzente zählen nicht. Wer «modulo» oder «aleman» tippt, meint «Módulo» und «Alemán» (2026-12-29; der Dienst rechnet ebenso, plain in api/db.mjs).
  function plain(x) { return String(x || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, ""); }
  // Gehören zwei Anmeldungen demselben Konto? Eine Seite bleibt bei dem Konto, für das sie gezeichnet ist (2026-12-28). Wer sich in einem zweiten Tab selbst neu
  // anmeldet, hat eine andere Marke und dieselbe Nummer. Bis zum 27.12. legte /contribute/status Anmeldungen ohne Nummer ab, sie gelten noch: dort zählt die Adresse.
  function sameAccount(a, b) { return !!a && !!b && (a.token === b.token || (a.id && b.id ? a.id === b.id : !!a.email && a.email === b.email)); }
  // Steht im Browser inzwischen die Anmeldung eines anderen Kontos (now), sagt eine offene Seite das und nennt ihr eigenes (own; 2026-12-28, neunter Leser). «Ihre Anmeldung
  // ist beendet; melden Sie sich wieder an» schickte auf die Kontoseite, und dort steht das andere Konto, ohne ein Formular zum Anmelden. Sonst "".
  function otherAccount(now, own) {
    return now && own && own.email && !sameAccount(now, own) ? t("me.why.other", "this browser is now signed in with another account; in a second tab, sign out and sign in as {email}, then try again here", { email: own.email }) : "";
  }
  // Ein Zeitpunkt, wie ihn die Uhr dessen zeigt, der liest: «2026-12-28 01:26» (G1, 2026-12-28). Bis dahin standen auf den Seiten die Zeiten
  // des Dienstes, in UTC: eine Stunde hinter der Schweizer Uhr, im Sommer zwei, und kurz nach Mitternacht hiess «heute» noch «gestern».
  // Gespeichert, in der Schnittstelle und im Export bleibt UTC. Ein Datum ohne Uhrzeit ist kein Zeitpunkt und bleibt, was es ist.
  var DAY = /^\d{4}-\d{2}-\d{2}$/;
  function local(v) {
    if (v == null || v === "") return "";
    var d = v instanceof Date ? v : new Date(v); if (DAY.test(String(v)) || isNaN(d.getTime())) return String(v);
    function two(n) { return (n < 10 ? "0" : "") + n; }
    return d.getFullYear() + "-" + two(d.getMonth() + 1) + "-" + two(d.getDate()) + " " + two(d.getHours()) + ":" + two(d.getMinutes());
  }
  // Vor wie vielen Kalendertagen das war: 0 heute, 1 gestern.
  function ago(v) { return Math.round((Date.parse(local(new Date()).slice(0, 10)) - Date.parse(local(v).slice(0, 10))) / 864e5); }
  // Als Tag ("day") oder mit Uhrzeit ("minute"), in der Schreibweise der Sprache. Für en gilt das mitgegebene Englisch, wo eines dabei ist.
  function date(v, kind, english) {
    if (v == null || v === "") return english !== undefined ? english : "";
    var l = local(v), only = DAY.test(l), d = v instanceof Date ? v : new Date(only ? l + "T00:00:00Z" : v);
    if (isNaN(d.getTime())) return english !== undefined ? english : String(v);
    if (lang === "en") return english !== undefined ? english : l.slice(0, kind === "minute" ? 16 : 10);
    var o = { year: "numeric", month: "2-digit", day: "2-digit" }; if (only) o.timeZone = "UTC";
    if (kind === "minute" && !only) { o.hour = "2-digit"; o.minute = "2-digit"; o.hourCycle = "h23"; }
    try { return new Intl.DateTimeFormat(locale, o).format(d); } catch (e) { return english !== undefined ? english : l; }
  }

  var FS = /^\s*(fs-(xs|sm|md|lg|xl|2xl)\s*)+$/;
  function isFs(n) { return n && n.nodeType === 1 && n.tagName === "SPAN" && FS.test(n.className || ""); }
  // Der erste eigene Textknoten mit Inhalt; sonst der in einer alleinigen Grössenhülle der Konsole.
  function ownText(el) {
    for (var n = el.firstChild; n; n = n.nextSibling) if (n.nodeType === 3 && /\S/.test(n.nodeValue)) return n;
    if (el.children.length === 1 && isFs(el.firstElementChild)) return ownText(el.firstElementChild);
    return null;
  }
  function swap(n, v) { var m = /^(\s*)[\s\S]*?(\s*)$/.exec(n.nodeValue); n.nodeValue = m[1] + v + m[2]; }
  // data-i18n-rich: Marken <N>…</N> und <N/> gegen die Kindelemente. Die Quelle entsteht wie richSource in
  // i18n-html.mjs; Kinder ohne Buchstaben (Zahl, Glyphe, <br>) sind undurchsichtig und behalten ihren Inhalt.
  var RICH = /<(\d+)>([\s\S]*?)<\/\1>|<(\d+)\/>/g;
  function tags(x) { var a = [], m; RICH.lastIndex = 0; while ((m = RICH.exec(x))) a.push(Number(m[1] || m[3])); return a.sort().join(","); }
  function richSrc(el) {
    var out = "", i = 0;
    for (var n = el.firstChild; n; n = n.nextSibling) {
      if (n.nodeType === 3) out += n.nodeValue;
      else if (n.nodeType === 1) {
        var idx = i++, inner = null;
        if (!n.children.length) inner = n.textContent;
        else if (n.children.length === 1 && isFs(n.firstElementChild) && !n.firstElementChild.children.length) inner = n.firstElementChild.textContent;
        out += inner != null && /[A-Za-z]/.test(inner) ? "<" + idx + ">" + glatt(inner) + "</" + idx + ">" : "<" + idx + "/>";
      }
    }
    return glatt(out);
  }
  function rich(el, key) {
    var src = richSrc(el), v = lookup(key, src);
    if (!v || tags(v) !== tags(src)) return;                  // keine, veraltet, oder Marken passen nicht: Englisch bleibt
    var kids = Array.prototype.slice.call(el.children), open = {}, m;
    RICH.lastIndex = 0; while ((m = RICH.exec(src))) if (m[1]) open[m[1]] = true;
    var frag = document.createDocumentFragment(), pos = 0;
    var lead = el.firstChild && el.firstChild.nodeType === 3 ? /^\s*/.exec(el.firstChild.nodeValue)[0] : "";
    var tail = el.lastChild && el.lastChild.nodeType === 3 ? /\s*$/.exec(el.lastChild.nodeValue)[0] : "";
    if (lead) frag.appendChild(document.createTextNode(lead));
    RICH.lastIndex = 0;
    while ((m = RICH.exec(v))) {
      if (m.index > pos) frag.appendChild(document.createTextNode(v.slice(pos, m.index)));
      pos = RICH.lastIndex;
      var k = kids[Number(m[1] || m[3])];
      if (m[1] && open[m[1]]) { var tx = ownText(k); if (tx) swap(tx, m[2]); }
      frag.appendChild(k);
    }
    if (pos < v.length) frag.appendChild(document.createTextNode(v.slice(pos)));
    if (tail) frag.appendChild(document.createTextNode(tail));
    while (el.firstChild) el.removeChild(el.firstChild);
    el.appendChild(frag);
  }
  function apply(scope) {
    if (!dict) return;
    var host = scope || document;
    var list = host.querySelectorAll ? host.querySelectorAll("[data-i18n],[data-i18n-attr],[data-i18n-rich]") : [];
    Array.prototype.forEach.call(list, function (el) {
      var k = el.getAttribute("data-i18n"), n = k && !el.hasAttribute("data-leer") ? ownText(el) : null;
      var v = n ? lookup(k, glatt(n.nodeValue)) : null;       // nur über dem Englisch, aus dem die Übersetzung entstand
      if (v) swap(n, v);
      var r = el.getAttribute("data-i18n-rich");
      if (r) rich(el, r);
      var a = el.getAttribute("data-i18n-attr");
      if (a) a.split(";").forEach(function (pair) {
        var i = pair.indexOf(":"); if (i < 1) return;
        var an = pair.slice(0, i).trim(), cur = el.getAttribute(an);
        var x = cur == null ? null : lookup(pair.slice(i + 1).trim(), glatt(cur)); if (x) el.setAttribute(an, x);
      });
    });
  }

  // Katalog und Checklisten: jeder Text eines Eintrags hat einen Schlüssel aus seinem Pfad. Dieselbe
  // Regel steht in tools/i18n-extract.mjs (contentKeys); api/test/i18n-runtime.test.mjs hält beide gleich.
  var SKIP_FIELD = { slug: 1, seed: 1, track: 1, area: 1, updated: 1, state: 1, by: 1, repo: 1, id: 1, section: 1, draft: 1 };
  function contentKeys(kind, data, fn) {
    if (!data || typeof data !== "object") return;
    if (kind === "cat") {
      Object.keys(data).forEach(function (sec) {
        var s = data[sec]; if (!s || typeof s !== "object") return;
        if (typeof s.title === "string") fn("cat." + sec + ".title", s.title, s, "title");
        (s.tracks || []).forEach(function (tr) { if (tr && tr.id) ["name", "short"].forEach(function (f) { if (typeof tr[f] === "string") fn("cat." + sec + ".tracks." + tr.id + "." + f, tr[f], tr, f); }); });
        (s.list || []).forEach(function (e) {
          if (!e || !e.slug || e.track === "contributed") return;          // Text von Beitragenden wird nie übersetzt
          visit(e, "cat." + sec + "." + e.slug, fn);
        });
      });
    } else {
      Object.keys(data).forEach(function (id) { visit(data[id], "seed." + id.replace(/\//g, "."), fn); });
    }
  }
  // Jeder Text unter obj mit Pfad, Eltern und Feld, damit sich der Wert ersetzen lässt.
  function visit(obj, prefix, fn) {
    if (!obj || typeof obj !== "object") return;
    var keys = Array.isArray(obj) ? obj.map(function (x, i) { return i; }) : Object.keys(obj).filter(function (k) { return !SKIP_FIELD[k]; });
    keys.forEach(function (k) {
      var v = obj[k], p = prefix + "." + k;
      if (typeof v === "string") { if (/\S/.test(v) && !/^(https?:|mailto:|\/)/.test(v)) fn(p, v, obj, k); }
      else visit(v, p, fn);
    });
  }
  function overlay(kind, data) {
    if (!dict || !data) return data;
    contentKeys(kind, data, function (key, english, parent, field) {
      var v = lookup(key, glatt(english)); if (!v) { only[glatt(english)] = 1; return; }
      // Das Englische bleibt unsichtbar am Eintrag (parent.__en), damit die Suche auch englische Wörter findet.
      try { if (!parent.__en) Object.defineProperty(parent, "__en", { value: {}, enumerable: false }); parent.__en[field] = english; } catch (e) {}
      parent[field] = v;
    });
    if (kind === "cat") fixedLines(data);
    return data;
  }
  // Ein Modul von Beitragenden trägt neben ihren Worten feste Zeilen, die der Dienst beim Veröffentlichen schreibt (entryFor in api/publish.mjs). Sie
  // stehen in der Sprache der Seite, die Worte der Person nie (T9g, K5, 2026-12-28). Übersetzt wird nur, was Zeichen für Zeichen die feste Zeile ist:
  // hat die Person sie auf /me/modules geändert, ist es ihr Text.
  function fixedLines(data) {
    function put(o, f, v) { try { if (!o.__en) Object.defineProperty(o, "__en", { value: {}, enumerable: false }); o.__en[f] = o[f]; } catch (e) {} o[f] = v; }
    var PAIRS = [["Area", "area", t("contributed.fact.area", "Area")], ["Contributed by", "by", t("contributed.fact.by", "Contributed by")]],
        LINES = [["Status", "published; text as submitted by the contributor", t("contributed.fact.status", "Status"), t("contributed.fact.published", "published; text as submitted by the contributor")],
                 ["Record trail", "verified on the server", t("contributed.fact.trail", "Record trail"), t("contributed.fact.verified", "verified on the server")]];
    ((data.modules || {}).list || []).forEach(function (e) {
      if (!e || e.track !== "contributed") return;
      if (e.who === e.area + " · contributed") put(e, "who", t("contributed.who", "{area} · contributed", { area: area(e.area) }));
      if (e.meta === "contributed · text by the contributor") put(e, "meta", t("contributed.meta", "contributed · text by the contributor"));
      // Zu einem Modul mit mehreren Beitragenden steht in by die ganze Liste, in der Zeile weiter der erste Name (2026-12-28).
      function stands(field, v) { return v === e[field] || (field === "by" && (", " + e.by + ", ").indexOf(", " + v + ", ") >= 0); }
      (e.facts || []).forEach(function (f) {
        PAIRS.forEach(function (p) { if (f[0] === p[0] && stands(p[1], f[1])) { f[0] = p[2]; f[1] = p[1] === "area" ? area(f[1]) : f[1]; } });
        LINES.forEach(function (p) { if (f[0] === p[0] && f[1] === p[1]) { f[0] = p[2]; f[1] = p[3]; } });
      });
      (e.downloads || []).forEach(function (g) { if (g && g.lang === "Files") g.lang = t("contributed.files", "Files"); });   // so schreibt es api/publish.mjs
    });
  }
  // window.__catalogue und window.__seeds werden von ihren Dateien zugewiesen; für eine andere Sprache
  // als en fängt ein Setter das ab und übersetzt, sobald das Wörterbuch da ist (auch nachträglich).
  var content = {};
  function trap(name, kind) {
    try {
      var cur = window[name];
      Object.defineProperty(window, name, { configurable: true, enumerable: true,
        get: function () { return content[name]; }, set: function (v) { content[name] = overlay(kind, v); } });
      if (cur !== undefined) window[name] = cur;
    } catch (e) { /* ohne Setter bleibt der Katalog englisch */ }
  }
  function overlayAll() { overlay("cat", content.__catalogue); overlay("seed", content.__seeds); }

  function book() { return !dict ? 0 : older ? 1 : 2; }
  // ready(fn): fn läuft, sobald feststeht, womit t() übersetzt (Wörterbuch da, oder Englisch nach WAIT_MS).
  function settle() {
    if (settled) return;
    settled = true;
    var fns = waiting; waiting = [];
    fns.forEach(function (fn) { try { fn(); } catch (e) { setTimeout(function () { throw e; }); } });
  }
  function ready(fn) { if (settled) fn(); else waiting.push(fn); }
  function announce() { try { window.dispatchEvent(new CustomEvent("entrosana:i18n", { detail: { lang: lang } })); } catch (e) {} }
  function domReady(fn) { if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", fn); else fn(); }
  function show() { root.classList.remove("i18n-wait"); }

  if (lang !== "en") {
    root.setAttribute("lang", lang);
    root.classList.add("i18n-wait");
    trap("__catalogue", "cat"); trap("__seeds", "seed");
    var ver = root.getAttribute("data-i18n-v") || "0", past = null;
    // Woher das Wörterbuch kommt, in dieser Reihenfolge, damit auch der allererste Besuch übersetzt zeichnet:
    // 1. aus dem Speicher des Geräts, wenn es zum heutigen Stand gehört;
    // 2. aus der Seite selbst: bei ?lang=xx legt serve.mjs es als <script type="application/json" id="i18n-dict">
    //    vor dieses Skript (Daten, kein Code, also mit der CSP vereinbar);
    // 3. per Abruf, höchstens WAIT_MS gewartet.
    // Ein gemerktes eines früheren Stands (past) galt bis 2026-12-30 auf der ersten Seite nach jeder neuen Fassung, und was sich seither geändert hatte, stand dort englisch oder im alten
    // Wortlaut. Jetzt gilt es nur, wenn das heutige ausbleibt, nach SHOW_MS oder mit einer Absage, und dann für die ganze Seite; kommt das heutige später doch, ist es für die nächste.
    try { var c = JSON.parse(get(CACHE + lang) || "null"); if (c && c.d) { if (c.v === ver) dict = c.d; else past = c.d; } } catch (e) {}
    if (!dict) try {
      var inl = document.getElementById("i18n-dict");
      if (inl && inl.getAttribute("data-lang") === lang) { dict = JSON.parse(inl.textContent); set(CACHE + lang, JSON.stringify({ v: ver, d: dict })); }
    } catch (e) { dict = null; }
    if (dict) { settle(); domReady(function () { apply(); show(); }); }
    else {
      // Langsames Netz oder Gerät: der Rahmen der Seite steht nach einer Sekunde englisch da, lieber als leer, und wird deutsch, sobald die Texte kommen. Was Skripte zeichnen, wurde
      // es nicht mehr und wartet darum drei (2026-12-28, vom Manager auf /me gesehen). Kommt statt der Texte eine Absage, wartet niemand. Hat der Browser noch die eines früheren Stands, wartet
      // auch das Gezeichnete nur eine Sekunde, und statt des Englischen kommen sie.
      var use = function (d) { dict = d; overlayAll(); domReady(function () { clearTimeout(early); clearTimeout(late); apply(); show(); settle(); announce(); }); };
      var none = function () { if (past && !dict) { older = true; use(past); } else if (!older) { show(); settle(); } };
      var early = setTimeout(past ? function () { if (!dict) none(); } : show, SHOW_MS), late = setTimeout(settle, WAIT_MS);
      fetch("/assets/i18n/" + lang + ".json?v=" + encodeURIComponent(ver)).then(function (r) { return r.ok ? r.json() : null; }).then(function (d) {
        if (!d || typeof d !== "object") return none();
        set(CACHE + lang, JSON.stringify({ v: ver, d: d })); if (!older) use(d);
      }).catch(none);
    }
  }

  // Getippt und noch nicht gespeichert (2026-12-28). Je Feld steht in __was, was darin stand, bevor jemand tippte; offen ist, was davon abweicht und zu sehen ist. Das
  // Suchfeld zählt nicht, ein Kästchen auch nicht (Safari gibt ihm beim Klick keinen Fokus; sein Wert «on» galt dort als getippt), ebenso wenig das Feld, das niemand sieht.
  // Die Seite sagt, was gespeichert ist: var kept = I18N.sending(form) beim Senden, kept() nach der Zusage; was seither dazukam, bleibt offen.
  // Eine Seite, die es genauer weiss, legt window.__typed an (me.js, project.js). Im Browser wird dafür nichts gespeichert.
  function note(f, was) { if (/^(INPUT|TEXTAREA)$/.test(f.tagName) && !/^(search|checkbox|radio)$/.test(f.type) && f.getAttribute("aria-hidden") !== "true" && f.__was === undefined) f.__was = was; }
  function meet(ev) {
    var f = ev.target; if (ev.type === "input") touched = true;
    note(f, ev.type === "input" ? f.defaultValue || "" : f.value);   // ohne Fokus füllt nur der Browser selbst ein Feld aus
  }
  function met(box) { return [box].concat([].slice.call(box.querySelectorAll("input, textarea"))).filter(function (f) { return f.__was !== undefined; }); }
  function typed(box) { return met(box || document).some(function (f) { return f.value.trim() !== f.__was.trim() && f.getClientRects().length > 0; }); }
  function sending(box) { var now = met(box).map(function (f) { return [f, f.value]; }); return function () { now.forEach(function (x) { x[0].__was = x[1]; }); }; }
  document.addEventListener("focusin", meet, true); document.addEventListener("input", meet, true);
  // Nach «Zurück» setzt Chromium den Text erst nach dem Laden wieder ein und meldet es mit keinem Ereignis (Hinweis der Sitzung für entrosana.com). Was jetzt in den
  // Feldern steht, hat die Seite selbst hineingeschrieben; was später davon abweicht, hat jemand getippt.
  domReady(function () { [].slice.call(document.querySelectorAll("input, textarea")).forEach(function (f) { note(f, f.value); }); });

  // Sprache wählen: merken, beim angemeldeten Konto auch dort (ui_lang), dann die Seite neu laden,
  // damit auch der Text aus Skripten in der neuen Sprache entsteht. Ein ?lang= in der Adresse fällt
  // dabei weg, sonst gälte nach dem Laden wieder die alte Wahl.
  // Neu laden verwirft, was getippt und noch nicht gespeichert ist; das geschah ohne ein Wort (2026-12-28). Gefragt wird, bevor die Wahl gemerkt ist: wer ablehnt,
  // behält Text und Sprache, auch auf der nächsten Seite. Der Umschalter fragt selbst, denn «beforeunload» kennt Safari auf dem iPhone nicht. Nach einem Ja fragt
  // die Seite nicht noch einmal (__cleared). may() gilt auch unmittelbar vor dem Laden: bis das Wörterbuch da ist, kann jemand zu tippen beginnen.
  // Dann war die Wahl schon gemerkt und geschickt, und trotz des Neins sprach die nächste Seite die andere Sprache (dritte Durchsicht). stay() stellt zurück, was vor der
  // Wahl galt; before hält es fest, bis die Seite lädt: [im Browser, die Marke]. picks: nur die letzte Wahl lädt und fragt, sonst fragte jeder Druck auf DE für sich.
  var picks = 0, before = null;
  function stay() {
    var was = before, now = token(); picks++; before = null; if (!was) return;
    set(KEY, was[0]); if (was[1] && now && now.token === was[1].token) save(was[1].ui_lang || null, was[1].ui_lang_here);
  }
  function pick(l) {
    if (!on(l)) return;
    var loads = l !== lang, yes = false;   // steht die Seite schon in dieser Sprache, bleibt sie; nur ?lang= fällt aus der Adresse
    function may() {
      if (yes || !(window.__typed || typed)()) return true;
      yes = confirm(t("lang.typed", "What you typed on this page is not saved yet. If you change the language now, it is lost. Change it all the same?"));
      if (yes) window.__cleared = true;
      return yes;
    }
    if (loads && !may()) { stay(); return; }
    var mine = ++picks; before = loads ? before || [get(KEY), token()] : null;
    set(KEY, l); if (!loads) drop();
    // Vor dem Neuladen auf zweierlei warten, höchstens anderthalb Sekunden: auf das Wörterbuch, damit die neue Seite sofort übersetzt zeichnet, und auf das Konto.
    var ver = root.getAttribute("data-i18n-v") || "0", done = false;
    var once = function () { if (done) return; done = true; if (!loads || mine !== picks) return; if (may()) again(); else stay(); };
    var words = l === "en" ? null : fetch("/assets/i18n/" + l + ".json?v=" + encodeURIComponent(ver)).then(function (r) { return r.ok ? r.json() : null; })
      .then(function (d) { if (d && typeof d === "object") set(CACHE + l, JSON.stringify({ v: ver, d: d })); }).catch(function () {});
    var saved = save(l); if (!words && !saved) { once(); return; }
    setTimeout(once, 1500); Promise.all([words, saved]).then(once);
  }
  // Die Wahl ans Konto. Bis das Konto sie bestätigt, steht in der Marke ui_lang_open: die Sprache, die das Konto davor hatte («» für keine). Vorher sprang die Sprache
  // wortlos zurück, wenn das Speichern einmal scheiterte (2026-12-28). Bestätigt ist sie mit der Antwort auf das letzte Speichern, wenn kein früheres mehr unterwegs ist:
  // wer DE, EN, DE drückte, verlor den Vermerk schon mit der ersten Zusage (dritte Durchsicht).
  // stays: was dabei als ui_lang_here stehen bleibt; ohne geht der Vermerk, denn gewählt ist jetzt l.
  var saves = 0, under = 0;
  function save(l, stays) {
    var tk = token(); if (!tk) return null;
    if (tk.ui_lang_open === undefined) tk.ui_lang_open = tk.ui_lang || "";
    tk.ui_lang = l; tk.ui_lang_here = stays; set(TOKEN, JSON.stringify(tk));
    var mine = ++saves; under++;
    try {
      return fetch("/api/me", { method: "PATCH", keepalive: true, headers: { "Content-Type": "application/json", "Authorization": "Bearer " + tk.token }, body: JSON.stringify({ ui_lang: l }) }).then(function (r) {
        under--; var now = token(); if (r.ok && mine === saves && !under && now && now.token === tk.token && now.ui_lang === l) { delete now.ui_lang_open; set(TOKEN, JSON.stringify(now)); }
      }, function () { under--; });
    } catch (e) { under--; return null; }
  }
  // Das Konto nennt seine Sprache. Hat es noch die von vor der Wahl, kam die Wahl nie an und geht noch einmal hinaus. Sonst gilt das Konto: es hat sie, oder ein anderes
  // Gerät hat seither gewählt. Wurde auf dieser Seite schon gewählt, ist die Auskunft älter als die Wahl.
  function heard(l) {
    var tk = token(); if (!tk || saves) return;
    l = l || "";
    if (tk.ui_lang_open !== undefined && l === tk.ui_lang_open && l !== (tk.ui_lang || "")) { save(tk.ui_lang, tk.ui_lang_here); return; }
    if (l !== (tk.ui_lang || "")) delete tk.ui_lang_here;
    tk.ui_lang = l || null; delete tk.ui_lang_open; set(TOKEN, JSON.stringify(tk));
  }
  // Blieb die Antwort aus, etwa weil die Seite schon neu lud, fragt die nächste Seite nach, gleich welche. Bis dahin wartete das auf die Kontoseite (die fragt ohnehin,
  // me.js): wer in der Zwischenzeit auf einem anderen Gerät wählte, bekam die alte Wahl von hier zurück.
  domReady(function () {
    var tk = token(); if (!tk || tk.ui_lang_open === undefined || location.pathname === "/me") return;
    fetch("/api/me", { headers: { "Authorization": "Bearer " + tk.token } }).then(function (r) { return r.ok ? r.json() : null; }).then(function (me) {
      var now = token(); if (me && now && now.token === tk.token) heard(me.ui_lang);
    }).catch(function () { /* das Konto ist nicht erreichbar: der Vermerk bleibt für die nächste Seite */ });
  });
  function again() { drop(); location.reload(); }
  // «Zurück» nach einem Wechsel auf einer anderen Seite (2026-12-28): der Browser hält eine verlassene Seite fertig gezeichnet bereit, in der Sprache von vorher; wer DE
  // gedrückt hatte und zurückging, las wieder Englisch. Sie lädt neu, wenn sich die Wahl geändert hat, seit sie verlassen wurde. Ist auf ihr etwas getippt, bleibt sie.
  var left = "", touched = false;   // touched: etwas getippt oder gewählt, gespeichert oder nicht
  function wish() { return held(token()) || get(KEY) || ""; }
  window.addEventListener("pagehide", function () { left = wish(); });
  window.addEventListener("pageshow", function (ev) { var l = wish(); if (ev.persisted && !FIXED && !touched && !(window.__typed || typed)() && l !== left && l !== lang && on(l)) again(); });
  // Der Umschalter; erscheint erst, wenn mehr als eine Sprache an ist. Orte: auf dem Schreibtisch über den
  // Verweisen in .rail__end, unter 760 px im aufgeklappten Kontoblock .rail__account (app.css blendet je den
  // anderen Ort aus); auf Seiten ohne Leiste (/start, Profil) in der Kopfzeile .solo__top vor dem Themenknopf
  // (Schreibtisch) und am Anfang der Fusszeile .solo__foot (unter 760 px, wo die Kopfzeile voll ist).
  function switcher() {
    if (ENABLED.length < 2 || FIXED) return;
    Array.prototype.forEach.call(document.querySelectorAll(".rail__account, .rail__end, .solo__top, .solo__foot"), function (box) {
      if (box.querySelector(".rail__lang")) return;
      var g = document.createElement("div"); g.className = "rail__lang"; g.setAttribute("role", "group"); g.setAttribute("aria-label", t("lang.label", "Language"));
      ENABLED.forEach(function (l) {
        var b = document.createElement("button"); b.type = "button"; b.className = "rail__langbtn"; b.lang = l;
        b.textContent = l.toUpperCase(); b.title = NAMES[l] || l; b.setAttribute("aria-pressed", String(l === lang));
        b.addEventListener("click", function () { pick(l); });
        g.appendChild(b);
      });
      if (box.classList.contains("rail__end") || box.classList.contains("solo__foot")) { if (box.classList.contains("solo__foot")) g.className += " rail__lang--foot"; box.insertBefore(g, box.firstChild); }
      else if (box.classList.contains("solo__top")) { g.className += " rail__lang--solo"; box.insertBefore(g, box.querySelector("[data-theme-toggle]")); }
      else box.appendChild(g);
    });
  }
  if (ENABLED.length > 1) domReady(function () { ready(switcher); });

  // Der Hinweis der Länder-Erkennung (siehe oben). Die Texte kommen aus dem Wörterbuch der vorgeschlagenen Sprache,
  // nicht der Seite: er spricht die an, die diese Sprache lesen. Fehlt einer, erscheint nichts (nie Englisch).
  function offer() {
    var s = SUGGEST;
    if (!s || FIXED || s === lang || !on(s) || chosen() || document.querySelector(".langhint")) return;
    var ver = root.getAttribute("data-i18n-v") || "0";
    var show = function (d) {
      if (!d || typeof d !== "object") return;
      var t = function (key, english) {                      // wie lookup(), aber im Wörterbuch d
        var v = Object.prototype.hasOwnProperty.call(d, key) ? d[key] : null, x = v && typeof v === "object" ? v.text : v;
        if (typeof x !== "string" || !x) return null;
        return !SHOW_STALE && v && typeof v === "object" && v.src && v.src !== hash(english) ? null : x;
      };
      var text = t("lang.hint.text", "This page is also available in English."), go = t("lang.hint.go", "Read it in English"),
          close = t("lang.hint.dismiss", "Dismiss");
      if (!text || !go || !close || chosen()) return;
      var box = document.createElement("div"); box.className = "langhint"; box.lang = s; box.setAttribute("role", "note");
      var p = document.createElement("p"); p.className = "langhint__text"; p.textContent = text;
      var a = document.createElement("button"); a.type = "button"; a.className = "langhint__go"; a.textContent = go;
      a.addEventListener("click", function () { pick(s); });
      var x = document.createElement("button"); x.type = "button"; x.className = "langhint__close"; x.setAttribute("aria-label", close); x.title = close;
      x.textContent = "×";
      x.addEventListener("click", function () { set(KEY, lang); if (box.parentNode) box.parentNode.removeChild(box); });
      box.appendChild(p); box.appendChild(a); box.appendChild(x);
      document.body.appendChild(box);
    };
    try { var c = JSON.parse(get(CACHE + s) || "null"); if (c && c.d) { show(c.d); return; } } catch (e) {}
    fetch("/assets/i18n/" + s + ".json?v=" + encodeURIComponent(ver)).then(function (r) { return r.ok ? r.json() : null; })
      .then(function (d) { if (d && typeof d === "object") { set(CACHE + s, JSON.stringify({ v: ver, d: d })); show(d); } }).catch(function () {});
  }
  if (SUGGEST) domReady(function () { ready(offer); });

  window.I18N = { lang: lang, locale: lang === "en" ? undefined : locale, enabled: ENABLED.slice(), known: KNOWN.slice(), names: NAMES, hint: hint,
                  t: t, tn: tn, said: said, sentence: sentence, area: area, erased: erased, plain: plain, textIn: textIn, put: put, still: still, asEnglish: asEnglish, sameAccount: sameAccount, otherAccount: otherAccount, num: num, date: date, local: local, ago: ago, apply: apply, ready: ready, set: pick, heard: heard, switcher: switcher,
                  typed: typed, sending: sending, contentKeys: contentKeys, hash: hash, book: book };
})();
