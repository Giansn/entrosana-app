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
  // Der Kasten liegt auf dem Grund der Seite. Tönt er ihn mit der Warnfarbe, zählt die Mischung. «--rand» sind nur die vier Linien an seinen Kanten, kein Grund.
  const tint = /background\s*:\s*color-mix\(in srgb,\s*var\(--warn\)\s*(\d+)%\s*,\s*transparent\)/.exec(rule[1]);
  const share = tint ? Number(tint[1]) / 100 : 0;
  if (!tint) assert.doesNotMatch(rule[1].replace("background:var(--rand);", ""), /background\s*:/, "der Kasten hat einen Grund, den dieser Test nicht lesen kann: " + rule[1].trim());
  for (const variant of ["dark", "lighter", "light"]) {
    const v = t[variant], warn = rgb(v["--warn"]), r = ratio(warn, mix(rgb(v["--paper"]), warn, share));
    assert.ok(r >= 4.5, `${NAMES[variant]}: --warn ${v["--warn"]} im Kasten «Danger zone» (${Math.round(share * 100)} % Warnfarbe über ${v["--paper"]}) hat ${r.toFixed(2)}:1`);
  }
});

// ---------------------------------------------------------------- Durchsicht der Barrierefreiheit (2026-12-27, abends)
// Bis dahin war gegen die Karte und den Grundton gerechnet. Der Schimmer steht aber fest im Fenster, und der Text rollt
// darüber: gleich unter der Kopfleiste hatte die leise Schrift 3.74:1. Hier wird der Schimmer nachgerechnet, wie er in
// app.css steht (drei Verläufe über dem Grundton), für fünf Fenstergrössen, und dazu das Korn, das obenauf liegt: es hebt
// die Farbe um einen festen Betrag, gemessen an gezeichneten Seiten (Chromium, 12 x 12 Punkte gemittelt). So folgt der
// Test jeder Änderung am Schimmer und an den Grundfarben. Gemessen waren #314A53, #3A525A und #C6DFE2.
const GRAIN = { dark: [15, 13, 13], lighter: [16, 13, 12], light: [19, 11, 8] };
const HEAD = 90;   // so weit reicht die Kopfleiste; dahinter rollt der Text nur durch
const TEXT = ["--ink", "--ink-2", "--muted", "--seal", "--seal-2", "--warn", "--verify-text", "--done-text", "--dev-text"];
function brightest(v, variant) {
  const layers = [...v["--schimmer"].matchAll(/radial-gradient\(([\d.]+)% ([\d.]+)% at (-?[\d.]+)% (-?[\d.]+)%, color-mix\(in srgb, var\((--[\w-]+)\) ([\d.]+)%, transparent\), transparent ([\d.]+)%\)/g)]
    .map((m) => ({ rx: m[1] / 100, ry: m[2] / 100, cx: m[3] / 100, cy: m[4] / 100, colour: rgb(v[m[5]]), share: m[6] / 100, end: m[7] / 100 })).reverse();
  assert.equal(layers.length, 3, "der Schimmer ist anders gebaut: dieser Test kann ihn nicht mehr nachrechnen");
  let worst = null;
  for (const [W, H] of [[1366, 900], [1920, 1080], [820, 1180], [390, 800], [320, 640]]) for (let y = HEAD; y < H; y += 20) for (let x = 0; x < W; x += 20) {
    let c = rgb(v["--paper"]);
    for (const l of layers) c = mix(c, l.colour, l.share * Math.max(0, 1 - Math.hypot((x - l.cx * W) / (l.rx * W), (y - l.cy * H) / (l.ry * H)) / l.end));
    c = c.map((n, i) => Math.min(255, n + GRAIN[variant][i]));
    if (!worst || (variant === "light" ? lum(c) < lum(worst) : lum(c) > lum(worst))) worst = c;   // hell: dunkle Schrift, also zählt der dunkelste Ort
  }
  return worst;
}

test("farben: jede schriftfarbe hat 4.5:1 auf karte, feld, grundton und dort, wo der schimmer ihr am nächsten kommt", () => {
  const t = tokens("assets/app.css");
  for (const variant of ["dark", "lighter", "light"]) {
    const v = t[variant], grounds = { "der Schimmer": brightest(v, variant), "--paper": rgb(v["--paper"]), "--card-bg": rgb(v["--card-bg"]), "--field-bg": rgb(v["--field-bg"]) };
    for (const token of TEXT) for (const [name, ground] of Object.entries(grounds)) {
      const r = ratio(rgb(v[token]), ground);
      assert.ok(r >= 4.5, `${NAMES[variant]}: ${token} ${v[token]} auf ${name} (${ground.map(Math.round)}) hat ${r.toFixed(2)}:1`);
    }
    // Text auf einer gefüllten Fläche: Knöpfe und das Häkchen.
    for (const fill of ["--seal", "--verify", "--warn"]) { const r = ratio(rgb(v["--btn-fg"]), rgb(v[fill])); assert.ok(r >= 4.5, `${NAMES[variant]}: --btn-fg auf ${fill} hat ${r.toFixed(2)}:1`); }
  }
});

// Die Startseite hat keine feste Kopfleiste, ihre Wortmarke steht darum zuoberst im Fenster, wo der Schimmer noch heller ist als gleich unter der
// Leiste. Gemessen an gezeichneten Seiten bei 320 und 359 px (Chromium, 12 x 12 Punkte gemittelt). Eine Stufe heller hatte sie 4.25:1 (K7).
test("farben: die wortmarke der startseite hat 4.5:1, auch auf dem schmalsten telefon", () => {
  const t = tokens("assets/app.css"), ground = { dark: "#304F58", lighter: "#3A5861", light: "#C1DCE0" };
  for (const variant of ["dark", "lighter", "light"]) { const r = ratio(rgb(t[variant]["--seal"]), rgb(ground[variant])); assert.ok(r >= 4.5, `${NAMES[variant]}: --seal ${t[variant]["--seal"]} auf ${ground[variant]} hat ${r.toFixed(2)}:1`); }
});

// EN und DE stehen oben auf der Landeseite und auf den Profilen auf demselben hellen Grund. Mit --muted hatten sie 4.20:1 und eine Stufe heller 4.39:1 (2026-12-28).
test("farben: die sprachknöpfe oben auf der landeseite und den profilen haben 4.5:1", () => {
  const t = tokens("assets/app.css"), ground = { dark: "#304F58", lighter: "#3A5861", light: "#C1DCE0" }, token = /\.solo__top \.rail__langbtn\{\s*color:var\((--[\w-]+)\)/.exec(t.css)?.[1]; assert.ok(token, "die Farbe dieser Knöpfe ist nicht mehr eigens gesetzt");
  for (const variant of ["dark", "lighter", "light"]) { const r = ratio(rgb(t[variant][token]), rgb(ground[variant])); assert.ok(r >= 4.5, `${NAMES[variant]}: ${token} ${t[variant][token]} auf ${ground[variant]} hat ${r.toFixed(2)}:1`); }
});

test("farben: /project trägt dieselben schriftfarben wie der rest", () => {
  const app = tokens("assets/app.css"), shell = tokens("assets/project-shell.css"), board = tokens("assets/project.css");
  for (const variant of ["dark", "lighter"]) for (const [mine, theirs] of [["--e-muted", "--muted"], ["--warn", "--warn"]]) assert.equal(shell[variant][mine], app[variant][theirs], `${NAMES[variant]}: ${mine} in project-shell.css`);
  assert.equal(board.light["--e-muted"], app.light["--muted"], "hell: --e-muted in project.css");
  assert.equal(board.dark["--due"], "var(--verify-text)", "«due in 5 days» ist Schrift, keine Fläche");
});

// Zeichen, keine Schrift: Initialen im Kreis, das «+» und ein Symbol. Für sie gelten 3:1 (WCAG 1.4.11, grosse Schrift 1.4.3).
const SIGNS = /\.rail__plus:hover|\.iconbtn--info\.is-on|\.rail__avatar|\.hero__av|\.pf__av|\.me__avatar|\.idband__av/;
test("farben: was fläche ist, wird nicht schrift; gewähltes trägt die tinte; nichts nimmt der schrift die deckkraft", () => {
  const sets = tokens("assets/app.css");
  for (const file of ["assets/app.css", "assets/portfolio.css", "assets/project.css", "assets/project-shell.css"]) {
    const css = readFileSync(join(ROOT, file), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    for (const [, sel, body] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      const name = `${file}: ${sel.trim().split("\n").pop()}`, colour = /(?<![-\w])color\s*:\s*([^;}]+)/.exec(body)?.[1].trim();
      assert.ok(!["var(--verify)", "var(--done)", "#C9A227"].includes(colour), `${name}: als Schrift gilt der Ton mit «-text»`);
      const tint = /background(?:-color)?\s*:\s*color-mix\(in srgb,\s*var\((--[\w-]+)\)\s*([\d.]+)%,\s*transparent/.exec(body);
      if (tint && tint[1] !== "--ink" && colour?.replace("-text", "") === `var(${tint[1]})`) {
        assert.match(sel, SIGNS, `${name}: Schrift auf einer Tönung ihrer eigenen Farbe`);
        for (const variant of ["dark", "lighter", "light"]) { const v = sets[variant], r = ratio(rgb(v[tint[1]]), mix(brightest(v, variant), rgb(v[tint[1]]), tint[2] / 100)); assert.ok(r >= 3, `${NAMES[variant]}, ${name}: das Zeichen hat ${r.toFixed(2)}:1`); }
      }
      if (/::placeholder|^\s*\.crumb i\s*$|\.rev--done(?!\w)/.test(sel)) assert.doesNotMatch(body, /opacity\s*:\s*(?!1\b)/, `${name}: Deckkraft nimmt der Schrift den Kontrast`);
      if (/\.callout/.test(sel)) assert.doesNotMatch(body, /background\s*:[^;]*var\(--(seal|warn|verify|done)\)/, `${name}: der Kasten steht auf der Kartenfarbe`);
    }
  }
  assert.match(readFileSync(join(ROOT, "assets/app.css"), "utf8"), /^::placeholder\{ color:var\(--muted\); opacity:1 \}$/m, "ohne eigene Regel zeichnet der Browser den Beispieltext in seinem Grau");
});

// Alle Texte nennen den Punkt eines Dienstes, der nicht antwortet, «amber»; er trug das Rot der Fehlermeldungen (zweite Durchsicht).
// Bernstein heisst hier: ein Farbton zwischen Orange und Gelb, der Punkt mit 3:1 (WCAG 1.4.11), Zahl und Wort daneben mit 4.5:1.
test("dienste: «amber» ist bernstein, und zu sehen, in allen drei fassungen", () => {
  const t = tokens("assets/app.css"), hue = ([r, g, b]) => { const max = Math.max(r, g, b), d = max - Math.min(r, g, b); return max === r ? 60 * (((g - b) / d) % 6) : max === g ? 60 * ((b - r) / d + 2) : 60 * ((r - g) / d + 4); };
  const dot = /(?<=^|\})\s*#svc-ui \.led--warn\s*\{\s*background:(#[0-9A-Fa-f]{6})/.exec(t.css), light = /:root\[data-theme="light"\] #svc-ui \.led--warn\s*\{\s*background:(#[0-9A-Fa-f]{6})/.exec(t.css); assert.ok(dot && light, "der Punkt hat keine eigene Farbe");
  assert.match(t.css, /#svc-ui span\.note--warn, #svc-ui \.svc__s\.warn, #svc-ui \.grp__s\.warn\s*\{\s*color:var\(--dev-text\)/, "Zahl und Wort haben eine andere Farbe als der Punkt");
  for (const variant of ["dark", "lighter", "light"]) for (const surface of ["--card-bg", "--paper"]) {
    const v = t[variant], ground = rgb(v[surface]), point = rgb((variant === "light" ? light : dot)[1]), word = rgb(v["--dev-text"]);
    for (const [c, least, what] of [[point, 3, "Punkt"], [word, 4.5, "Wort"]]) { const h = hue(c); assert.ok(h >= 36 && h <= 50, `${what}, ${NAMES[variant]}: Farbton ${h.toFixed(0)}°`); const r = ratio(c, ground); assert.ok(r >= least, `${what}, ${NAMES[variant]}, ${surface}: ${r.toFixed(2)}:1`); }
  }
  assert.ok(hue(rgb(t.dark["--warn"])) < 20 || hue(rgb(t.dark["--warn"])) > 340, "die Warnfarbe ist rot: darum braucht der Punkt eine eigene");
});

// WCAG 1.4.1: ein Verweis im Text ist an mehr zu erkennen als an der Farbe. Die Orte stammen aus der Durchsicht aller Seiten.
test("verweise: mitten im text sind sie unterstrichen", () => {
  const css = readFileSync(join(ROOT, "assets/app.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, ""), lined = new Set();
  for (const [, sel, body] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) if (/text-decoration\s*:\s*underline/.test(body)) for (const s of sel.split(",")) lined.add(s.trim());
  for (const s of [".help a", ".submit__rule a", ".submit__licence a", ".fine a", ".fold__body a:not(.mcard)", ".work__sub a", ".lp-end__t a:not(.btn)", ".note--idle a", ".rev__t a", "a.fine", ".doc p a", ".doc li a", ".doc td a", ".mcard__contact a"]) assert.ok(lined.has(s), s + " ist nur an der Farbe zu erkennen");
});

// Die zwei Konsolen des Teams (Durchsicht 6, Punkt 9). Die Hinweiszeile im Kopf eines Abschnitts lag bei 4.29.
test("konsolen: der hinweis im kopf eines abschnitts hat 4.5:1, verweise im text sind unterstrichen, lange wörter brechen um", () => {
  const ux = readFileSync(join(ROOT, "admin-modules-ux.py"), "utf8"), app = readFileSync(join(ROOT, "admin-app.py"), "utf8"), v = (k) => new RegExp(`--${k}:(#[0-9A-Fa-f]{6})`).exec(ux)[1];
  const heads = [...ux.matchAll(/^\.sec--\w+>header\{background:rgba\((\d+),(\d+),(\d+),(\.\d+)\)\}/gm)]; assert.equal(heads.length, 2);
  for (const [, r, g, b, a] of heads) { const x = ratio(rgb(v("muted")), mix(rgb(v("panel2")), [r, g, b].map(Number), Number(a))); assert.ok(x >= 4.5, "Hinweis im Kopf: " + x.toFixed(2)); }
  for (const under of ["bg", "panel", "panel2"]) assert.ok(ratio(rgb(v("muted")), rgb(v(under))) >= 4.5, under);
  assert.match(ux, /^p a:not\(\.btn\),\.intro a:not\(\.btn\)\{text-decoration:underline;/m); assert.match(app, /^p:not\(\.unterweg\) a:not\(\.btn\),ul:not\(\[class\]\) a:not\(\.btn\)\{text-decoration:underline;/m);
  assert.match(app, /^td,li,pre\{overflow-wrap:anywhere\}/m); assert.match(app, /^td:not\(:first-child\)\{min-width:min\(7\.5rem,12vw\)\}/m); assert.match(app, /^td a:not\(\.btn\)\{display:inline-block;min-height:24px\}/m);
});
