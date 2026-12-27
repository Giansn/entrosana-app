// page-style.test.mjs — Regeln der Gestaltung, an denen ein Fehler hing (zweite Runde nach der unabhängigen Prüfung
// vom 2026-12-27, Punkt C1). Ohne Browser lässt sich nur prüfen, dass die Regel dasteht; gemessen wurde in Chromium,
// Firefox und WebKit bei 1024, 1366 und 390 px (siehe launch/SECURITY-FIXES-20261227.md, «Second round»).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const css = readFileSync(join(ROOT, "assets", "app.css"), "utf8");
// Die Erklärungen einer Regel als Text, ohne Leerraum, oder null, wenn es die Regel nicht gibt.
const rule = (selector) => { const i = css.indexOf("\n" + selector + "{"); return i < 0 ? null : css.slice(css.indexOf("{", i) + 1, css.indexOf("}", i)).replace(/\s+/g, ""); };

// Der Schalter «Show my public page» steht in einem .field. Dort gilt für jedes input «width:100%»: das unsichtbare,
// absolut gesetzte Kästchen des Schalters wurde so breit wie das Feld, und die Kontoseite liess sich im Reiter
// «Profile» ab 1024 px um 345 px zur Seite schieben.
test("gestaltung: das kästchen eines schalters in einem feld nimmt nicht die breite des feldes", () => {
  const field = rule(".field input, .field select, .field textarea"), toggle = rule(".field .toggle input");
  assert.ok(field && /width:100%/.test(field), "die Regel für Felder hat sich geändert: dieser Test muss neu überlegt werden");
  assert.ok(toggle, "es fehlt die Regel «.field .toggle input»");
  assert.match(toggle, /width:auto/); assert.match(toggle, /min-height:0/);
  assert.ok(css.indexOf("\n.field .toggle input{") > css.indexOf("\n.field input, .field select, .field textarea{"), "die Ausnahme muss nach der Regel stehen, sonst gewinnt die Regel");
});

// ---------------------------------------------------------------- Mit der Tastatur (2026-12-27, abends, Punkte K1, K2, K3 und K6)
// Auch hier lässt sich ohne Browser nur prüfen, dass die Regel dasteht und dass ihre Zahlen zueinander passen. Gemessen wurde in Chromium,
// Firefox und WebKit bei 1366 und 390 px, vorwärts und rückwärts durch acht Ansichten (launch/pruefung-release/tastatur.cjs, fokus-kopf.cjs).
const plain = css.replace(/\/\*[\s\S]*?\*\//g, "");   // ohne Kommentare
const px = (v) => { const m = /^([\d.]+)(rem|px)$/.exec(v || ""); assert.ok(m, "kein Mass in rem oder px: " + v); return Number(m[1]) * (m[2] === "rem" ? 16 : 1); };
const value = (body, name) => new RegExp("(?:^|;)" + name + ":([^;]+)").exec(body || "")?.[1];
// So weit reicht die feste Kopfleiste hinunter, wo sie in einer Zeile steht: der Abstand, in dem sie klebt, und ihre Höhe.
const HEADER = px(value(rule(".top"), "top")) + px(value(rule(".top"), "height"));

// «.vh» macht den Sprunglink 1 × 1 px gross und schneidet ihn ab, auch mit dem Fokus darauf: das erste Tab auf jeder Seite zeigte nichts.
test("tastatur: der sprunglink ist zu sehen, sobald er den fokus hat, und steht auf jeder seite zuvorderst", () => {
  const hides = rule(".vh"), shows = rule("a.vh:focus");
  assert.ok(shows, "es fehlt die Regel «a.vh:focus»: der Sprunglink bleibt unsichtbar");
  for (const [name, seen] of [["width", "auto"], ["height", "auto"], ["overflow", "visible"], ["clip-path", "none"], ["position", "fixed"]]) {
    assert.ok(value(hides, name), `.vh setzt ${name} nicht mehr: dieser Test muss neu überlegt werden`); assert.equal(value(shows, name), seen, `mit dem Fokus gilt ${name} von .vh weiter`);
  }
  // Er liegt über allem anderen, auch über der Kopfleiste, unter der er sonst verschwände.
  const above = Number(value(shows, "z-index"));
  for (const file of ["app.css", "project.css", "project-shell.css"]) for (const m of readFileSync(join(ROOT, "assets", file), "utf8").matchAll(/z-index:\s*(\d+)/g)) assert.ok(Number(m[1]) < above || Number(m[1]) === above && file === "app.css", `${file}: z-index ${m[1]} liegt über dem Sprunglink (${above})`);
  const pages = [...readdirSync(ROOT).filter((f) => f.endsWith(".html")), "docs-site/shell.html", "atrium-site/shell.html"];
  assert.ok(pages.length > 15, "zu wenige Seiten gefunden: " + pages.length);
  for (const f of pages) {
    const html = readFileSync(join(ROOT, f), "utf8"), first = /<(?:a|button|input|select|textarea|summary)\b[^>]*>/.exec(html.slice(html.indexOf("<body")))?.[0] || "";
    assert.match(first, /class="vh" href="#main"/, `${f}: das erste, was den Fokus bekommt, ist nicht der Sprunglink`); assert.match(html, /\sid="main"/, `${f}: der Sprunglink führt nirgends hin`);
  }
});

// Rückwärts mit der Tastatur und bei jedem Sprung zu einer Stelle rückt der Browser das Ziel an den oberen Rand, und dort liegt die Kopfleiste.
test("tastatur: was den fokus bekommt oder angesprungen wird, liegt unter der kopfleiste, nicht dahinter", () => {
  const room = /(?:^|\})\s*html\{ scroll-padding-block:([\d.]+rem) ([\d.]+rem) \}/.exec(plain);
  assert.ok(room, "es fehlt der Abstand für Fokus und Sprünge (html, scroll-padding-block)");
  assert.ok(px(room[1]) >= HEADER + 8, `der Abstand ist ${px(room[1])} px, die Kopfleiste reicht bis ${HEADER} px`);
  assert.ok(px(room[2]) > 0, "unten bleibt kein Platz für den Rahmen um den Fokus");
  // Ein eigener Abstand am Ziel zählte zweimal (so stand es bei «#join»).
  assert.doesNotMatch(plain, /scroll-margin(?:-top|-block)?\s*:/, "ein Ziel hat noch seinen eigenen Abstand");
});

// Das Verzeichnis klebte 19 px unter dem Fensterrand: Titel und erster Eintrag verschwanden hinter der Leiste, sobald man rollte.
const TOC = /\.doctoc\{([^}]*position:sticky[^}]*)\}/.exec(plain)?.[1].replace(/\s+/g, "");
test("doku: das verzeichnis der seite klebt unter der kopfleiste und rollt für sich, wenn es höher ist als das fenster", () => {
  assert.ok(TOC, "das Verzeichnis klebt nicht mehr: dieser Test muss neu überlegt werden");
  const top = px(value(TOC, "top")), rest = /^calc\(100vh-([\d.]+rem)\)$/.exec(value(TOC, "max-height"));
  assert.ok(top >= HEADER + 8, `es klebt bei ${top} px, die Kopfleiste reicht bis ${HEADER} px`);
  assert.ok(rest, "ohne grösste Höhe reicht ein langes Verzeichnis unter den Fensterrand, wo niemand hinkommt"); assert.ok(px(rest[1]) >= top, "es reicht unter den Fensterrand");
  assert.equal(value(TOC, "overflow-y"), "auto");
});

test("karten: die letzte zeile einer karte bricht um, statt mit «…» zu enden", () => {
  const line = rule(".mcard__m > span:first-child"); assert.ok(line);
  assert.doesNotMatch(line, /nowrap|ellipsis|overflow:hidden/); assert.match(line, /overflow-wrap:anywhere/); assert.match(line, /min-width:0/);
});
