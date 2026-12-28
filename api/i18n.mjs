// i18n.mjs — Sprachen der Oberfläche auf der Seite des Dienstes (2026-12-01).
// Bekannt sind en, de und es; dieselbe Liste steht als KNOWN in assets/i18n.js
// (geprüft in test/i18n.test.mjs). Welche davon die Seiten schon anbieten, steht
// nur dort (ENABLED); der Dienst nimmt jede bekannte an, damit ein Konto seine Wahl
// behält, während eine Sprache noch ausgeschaltet ist. Englisch ist immer der Rückfall.
// Nicht zu verwechseln mit languages.mjs: die ISO-Liste für «Sprachen, die ich spreche».
export const UI_LANGS = ["en", "de", "es"];
export const FALLBACK = "en";
// Schreibweise von Zahlen und Daten je Sprache (Mails, Docs). Dieselbe Tabelle steht als LOCALES in assets/i18n.js
// (test/i18n.test.mjs prüft das). de in Schweizer Form, es lateinamerikanisch (es-419, Entscheid des Eigentümers
// 2026-12-01: 1,234.5 und 35% statt 1234,5 und 35 % in es-ES). Das Sprachkürzel selbst (html lang, hreflang,
// Content-Language, ?lang=es, /es/) bleibt «es»: eine spanische Fassung für alle, und hreflang kennt 419 nicht.
// Anrede: de «du» («ihr» für eine Schule, eine Organisation oder eine Familie als Ganzes), es «usted»; das ist allein Sache des Textes (Wörterbuch), kein Schalter.
export const LOCALES = { en: "en", de: "de-CH", es: "es-419" };

// Eine bekannte Sprache oder der Rückfall; für Mails und alles, was eine Sprache braucht.
export function uiLang(x) {
  const l = String(x == null ? "" : x).trim().toLowerCase();
  return UI_LANGS.includes(l) ? l : FALLBACK;
}
// Für Eingaben: "" und null löschen (→ null), Bekanntes gilt, alles andere ist ein Fehler (undefined).
export function parseUiLang(x) {
  if (x === null) return null;
  const l = String(x).trim().toLowerCase();
  if (!l) return null;
  return UI_LANGS.includes(l) ? l : undefined;
}
