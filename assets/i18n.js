/* i18n.js — Sprache der Oberfläche (2026-12-01). Steht im <head> jeder Seite direkt nach
 * theme.js und läuft vor dem ersten Bild.
 *
 * Englisch ist die Quelle und bleibt in den Seiten und Skripten stehen: die Konsole :8396
 * schreibt es dort hinein, tools/hub-sync.sh checkt es ein. Ein Wörterbuch
 * assets/i18n/<sprache>.json legt nur Übersetzungen darüber; fehlt ein Schlüssel oder die
 * ganze Sprache, bleibt das Englische stehen, nie ein leerer Text.
 *
 *   <a data-i18n="rail.tools">…</a>                 der Text des Elements; hat es Kindelemente
 *                                                   (Glyphe, Zähler), nur sein erster eigener Textknoten
 *   data-i18n-attr="placeholder:k1;aria-label:k2"   Attribute, Englisch = der Wert im HTML
 *   I18N.t("key", "English {name}", { name: x })    Text aus Skripten, mit {name}-Platzhaltern
 *
 * Welche Sprache: angemeldet die des Kontos (ui_lang, von /me in die Marke geschrieben),
 * sonst localStorage["entrosana-app:lang"], sonst en. Es gilt nur, was in ENABLED steht.
 * Die Sprache des Browsers schaltet nichts um (Entscheid des Eigentümers steht aus); sie
 * liegt nur als Hinweis in I18N.hint.
 *
 * Für en geschieht nichts: kein Abruf, keine Klasse, kein Eingriff ins DOM. Für eine andere
 * Sprache bekommt <html> lang und die Klasse i18n-wait (app.css blendet [data-i18n] so lange
 * aus), bis das Wörterbuch angewandt ist, höchstens WAIT_MS lang; dann steht Englisch da.
 * Das Wörterbuch kommt aus localStorage, solange es zum Stand des Servers passt (serve.mjs
 * setzt data-i18n-v am <html>), sonst einmal per Abruf. Wer beim Laden mit t() zeichnet und
 * auch beim allerersten Besuch übersetzt sein will, wartet mit I18N.ready(fn); für en ruft
 * ready() sofort und synchron zurück, die Reihenfolge der Skripte bleibt dieselbe. */
(function () {
  "use strict";
  var ENABLED = ["en"];                   // die eine Stelle: erst wenn de/es hier stehen, sieht jemand etwas davon
  var KNOWN = ["en", "de", "es"];         // wie UI_LANGS in api/i18n.mjs (api/test/i18n.test.mjs prüft das)
  var NAMES = { en: "English", de: "Deutsch", es: "Español" };
  var KEY = "entrosana-app:lang", TOKEN = "entrosana-app:token", CACHE = "entrosana-app:i18n:", WAIT_MS = 1000;
  var root = document.documentElement;

  function get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function set(k, v) { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) { /* Speicher gesperrt */ } }
  function token() { try { var t = JSON.parse(get(TOKEN) || "null"); return t && t.expires > new Date().toISOString() ? t : null; } catch (e) { return null; } }
  function on(l) { return ENABLED.indexOf(l) >= 0; }
  function choose() {
    var t = token();
    if (t && t.ui_lang && on(t.ui_lang)) return t.ui_lang;   // das Konto gewinnt, sobald es bekannt ist
    var l = get(KEY) || "";
    return on(l) ? l : "en";
  }
  var hint = null;
  try { (navigator.languages || [navigator.language]).some(function (x) { var l = String(x || "").slice(0, 2).toLowerCase(); if (KNOWN.indexOf(l) >= 0) { hint = l; return true; } return false; }); } catch (e) {}

  var lang = choose(), dict = null, waiting = [], settled = lang === "en";

  function lookup(key) {
    var v = dict && Object.prototype.hasOwnProperty.call(dict, key) ? dict[key] : null;
    if (v && typeof v === "object") v = v.text;               // Form mit Quell-Hash: { text, src }
    return typeof v === "string" && v ? v : null;
  }
  function fill(s, vars) {
    return !vars ? s : String(s).replace(/\{(\w+)\}/g, function (m, k) { return Object.prototype.hasOwnProperty.call(vars, k) && vars[k] != null ? String(vars[k]) : m; });
  }
  // Text aus Skripten: Übersetzung, sonst das mitgegebene Englisch, sonst der Schlüssel; nie leer.
  function t(key, fallback, vars) { return fill(lookup(key) || fallback || key, vars); }

  // Der erste eigene Textknoten mit Inhalt; Leerraum davor und danach bleibt stehen.
  function ownText(el) {
    for (var n = el.firstChild; n; n = n.nextSibling) if (n.nodeType === 3 && /\S/.test(n.nodeValue)) return n;
    return null;
  }
  function apply(scope) {
    if (!dict) return;
    var host = scope || document;
    var list = host.querySelectorAll ? host.querySelectorAll("[data-i18n],[data-i18n-attr]") : [];
    Array.prototype.forEach.call(list, function (el) {
      var k = el.getAttribute("data-i18n"), v = k ? lookup(k) : null;
      if (v) {
        if (!el.firstElementChild) el.textContent = v;
        else { var n = ownText(el); if (n) { var m = /^(\s*)[\s\S]*?(\s*)$/.exec(n.nodeValue); n.nodeValue = m[1] + v + m[2]; } }
      }
      var a = el.getAttribute("data-i18n-attr");
      if (a) a.split(";").forEach(function (pair) {
        var i = pair.indexOf(":"); if (i < 1) return;
        var w = lookup(pair.slice(i + 1).trim()); if (w) el.setAttribute(pair.slice(0, i).trim(), w);
      });
    });
  }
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
    var ver = root.getAttribute("data-i18n-v") || "0";
    try { var c = JSON.parse(get(CACHE + lang) || "null"); if (c && c.v === ver && c.d) dict = c.d; } catch (e) {}
    if (dict) { settle(); domReady(function () { apply(); show(); }); }
    else {
      var timer = setTimeout(function () { show(); settle(); }, WAIT_MS);   // langsames Netz: lieber Englisch als nichts
      fetch("/assets/i18n/" + lang + ".json?v=" + encodeURIComponent(ver)).then(function (r) { return r.ok ? r.json() : null; }).then(function (d) {
        if (!d || typeof d !== "object") return;
        dict = d; set(CACHE + lang, JSON.stringify({ v: ver, d: d }));
        domReady(function () { clearTimeout(timer); apply(); show(); settle(); announce(); });
      }).catch(function () { /* bleibt Englisch, nach WAIT_MS sichtbar */ });
    }
  }

  // Sprache wählen: merken, beim angemeldeten Konto auch dort (ui_lang), dann die Seite neu laden,
  // damit auch der Text aus Skripten in der neuen Sprache entsteht.
  function pick(l) {
    if (!on(l)) return;
    set(KEY, l);
    var tk = token();
    if (tk) {
      tk.ui_lang = l; set(TOKEN, JSON.stringify(tk));
      try { fetch("/api/me", { method: "PATCH", keepalive: true, headers: { "Content-Type": "application/json", "Authorization": "Bearer " + tk.token }, body: JSON.stringify({ ui_lang: l }) }).catch(function () {}); } catch (e) {}
    }
    if (l !== lang) location.reload();
  }
  // Der Umschalter in der Leiste; erscheint erst, wenn mehr als eine Sprache an ist. Zweimal eingesetzt,
  // sichtbar ist je nach Breite einer: auf dem Schreibtisch über den Verweisen in .rail__end, unter 760 px
  // im aufgeklappten Kontoblock .rail__account (app.css blendet je den anderen Ort aus).
  function switcher() {
    if (ENABLED.length < 2) return;
    Array.prototype.forEach.call(document.querySelectorAll(".rail__account, .rail__end"), function (box) {
      if (box.querySelector(".rail__lang")) return;
      var g = document.createElement("div"); g.className = "rail__lang"; g.setAttribute("role", "group"); g.setAttribute("aria-label", t("lang.label", "Language"));
      ENABLED.forEach(function (l) {
        var b = document.createElement("button"); b.type = "button"; b.className = "rail__langbtn"; b.lang = l;
        b.textContent = l.toUpperCase(); b.title = NAMES[l] || l; b.setAttribute("aria-pressed", String(l === lang));
        b.addEventListener("click", function () { pick(l); });
        g.appendChild(b);
      });
      if (box.classList.contains("rail__end")) box.insertBefore(g, box.firstChild); else box.appendChild(g);
    });
  }
  if (ENABLED.length > 1) domReady(function () { ready(switcher); });

  window.I18N = { lang: lang, enabled: ENABLED.slice(), known: KNOWN.slice(), names: NAMES, hint: hint,
                  t: t, apply: apply, ready: ready, set: pick, switcher: switcher };
})();
