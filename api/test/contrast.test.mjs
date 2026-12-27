// contrast.test.mjs — die Warnfarbe ist als Schrift lesbar, in jeder der drei Farbfassungen (vierte Runde nach der
// dritten Prüfung vom 2026-12-27, N5: «color-contrast» auf «Danger zone», «Erase my data» und dem Knopf «p1» auf /project).
// Die Plattform hat drei Fassungen ihrer Farben: dunkel (ohne Attribut), dieselbe eine Stufe heller für Geräte, deren
// System hell eingestellt ist («Heller Arbeitsplatz», @media prefers-color-scheme: light), und die helle, die der
// Umschalter wählt (data-theme="light"). Die zweite hob Grund, Karten und die leise Schrift an, die Warnfarbe aber
// nicht: auf der helleren Karte stand sie mit 3.95:1 (verlangt sind 4.5:1), im getönten Kasten «Danger zone» mit 4.04:1.
// Jetzt hebt die zweite Fassung auch --warn an, und der Kasten «Danger zone» trägt keine Tönung mehr, auf der die
// Warnfarbe in der hellen Fassung nur 4.03:1 hatte.
// Gerechnet wird hier aus den Werten in assets/app.css und assets/project-shell.css (die /project ihren eigenen Satz
// mitgibt), mit der Formel aus WCAG 2.x; kein Browser.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const lin = (c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
const lum = ([r, g, b]) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
const rgb = (hex) => { const m = /^#([0-9a-f]{6})$/i.exec(hex); assert.ok(m, "keine Farbe als #rrggbb: " + hex); return [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16)); };
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const mix = (under, over, share) => under.map((c, i) => c * (1 - share) + over[i] * share);

// Die drei Sätze von Werten aus einer Datei: was in «:root{…}» steht (der Reihe nach, das Spätere gilt), dazu was die
// hellere Stufe und was die helle Fassung überschreiben.
function tokens(file) {
  const css = readFileSync(join(ROOT, file), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  const sets = { dark: {}, lighter: {}, light: {} };
  const take = (into, body) => { for (const m of body.matchAll(/(--[\w-]+)\s*:\s*([^;}]+)/g)) into[m[1]] = m[2].trim(); };
  // Die hellere Stufe steht in einem @media-Block; ihn zuerst herauslösen, der Rest ist ohne Schachtelung zu lesen.
  const media = /@media\s*\(prefers-color-scheme:\s*light\)\s*\{\s*:root:not\(\[data-theme="light"\]\)\s*\{([^}]*)\}\s*\}/g;
  for (const m of css.matchAll(media)) take(sets.lighter, m[1]);
  const rest = css.replace(media, "");
  for (const m of rest.matchAll(/(?<=^|\})\s*:root\s*\{([^}]*)\}/g)) take(sets.dark, m[1]);
  for (const m of rest.matchAll(/(?<=^|\})\s*:root\[data-theme="light"\]\s*\{([^}]*)\}/g)) take(sets.light, m[1]);
  return { dark: sets.dark, lighter: { ...sets.dark, ...sets.lighter }, light: { ...sets.dark, ...sets.light }, css: rest };
}

const NAMES = { dark: "dunkel", lighter: "dunkel, eine Stufe heller (System hell)", light: "hell" };

test("farben: die warnfarbe hat als schrift 4.5:1 auf karte und grund, in allen drei fassungen", () => {
  for (const file of ["assets/app.css", "assets/project-shell.css"]) {
    const t = tokens(file);
    for (const variant of ["dark", "lighter", "light"]) {
      const v = t[variant]; if (file !== "assets/app.css" && variant === "light") continue;   // die helle Fassung von /project steht in project.css
      for (const surface of ["--card-bg", "--paper"]) {
        const r = ratio(rgb(v["--warn"]), rgb(v[surface]));
        assert.ok(r >= 4.5, `${file}, ${NAMES[variant]}: --warn ${v["--warn"]} auf ${surface} ${v[surface]} hat ${r.toFixed(2)}:1`);
      }
    }
  }
});

test("farben: «Danger zone» steht auf einem grund, auf dem die warnfarbe 4.5:1 hat, in allen drei fassungen", () => {
  const t = tokens("assets/app.css");
  const rule = /\.danger\s*\{([^}]*)\}/.exec(t.css); assert.ok(rule, "die Regel .danger fehlt");
  assert.match(t.css, /\.danger \.h3\s*\{\s*color:var\(--warn\)/, "die Überschrift des Kastens trägt nicht mehr die Warnfarbe: dann prüft dieser Test nichts");
  // Der Kasten liegt auf dem Grund der Seite. Tönt er ihn mit der Warnfarbe, zählt die Mischung.
  const tint = /background\s*:\s*color-mix\(in srgb,\s*var\(--warn\)\s*(\d+)%\s*,\s*transparent\)/.exec(rule[1]);
  const share = tint ? Number(tint[1]) / 100 : 0;
  if (!tint) assert.doesNotMatch(rule[1], /background\s*:/, "der Kasten hat einen Grund, den dieser Test nicht lesen kann: " + rule[1].trim());
  for (const variant of ["dark", "lighter", "light"]) {
    const v = t[variant], warn = rgb(v["--warn"]), r = ratio(warn, mix(rgb(v["--paper"]), warn, share));
    assert.ok(r >= 4.5, `${NAMES[variant]}: --warn ${v["--warn"]} im Kasten «Danger zone» (${Math.round(share * 100)} % Warnfarbe über ${v["--paper"]}) hat ${r.toFixed(2)}:1`);
  }
});
