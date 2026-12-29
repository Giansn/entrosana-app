// Eine Trennlinie für alles (2026-12-29). Was zwei Dinge trennt, ist die auslaufende Linie von entrosana.com: die Werte stehen einmal, in assets/app.css unter :root, und jede Regel, die eine
// Linie zieht, nimmt sie von dort. Dieser Test liest die vier Stylesheets und fällt, sobald jemand eine feste Linie, einen zweiten Verlauf oder einen Kasten mit hartem Rand dazuschreibt.
//   Eine Linie:   border-top:1px solid var(--line); border-image:var(--trenn) 1          (aufrecht: border-left oder border-right mit var(--trenn-hoch))
//   Ein Kasten:   border:1px solid var(--fest); background:var(--rand-grund), <Grund>     (ohne eigenen Grund: var(--rand))
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const FILES = ["app", "portfolio", "project", "project-shell"], sheet = (f) => readFileSync(join(ROOT, "assets", f + ".css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/url\([^)]*\)/g, "url()");
const rules = (css) => [...css.matchAll(/([^{};]+)\{([^{}]*)\}/g)].map(([, selector, body]) => ({ selector: selector.trim().replace(/\s+/g, " "), body, set: body.split(";").map((d) => /^\s*([\w-]+)\s*:\s*([\s\S]+?)\s*(?:!important)?\s*$/.exec(d)).filter(Boolean).map(([, name, value]) => [name, value.replace(/\s+/g, " ")]) }));

// Was mit Absicht einen festen Strich oder einen geschlossenen Rand trägt. Wer hier etwas ergänzt, trennt damit nichts, sondern zeichnet etwas zum Drücken, zum Ausfüllen oder eine Marke.
const BARS = /^(\.svc__flag|\.ov__card|\.ov__none|\.draft|\.hint|\.svc__bubble|\.callout|\.missing|\.pfh|\.doc blockquote)$/;   // der Balken einer Notiz oder eines Standes, 2 bis 3 px
const DRAWN = /(^|\s)(\.eyebrow::before|\.tabs__b\.is-on::after|\.rail|\.top|\.nav|\.drop-before|\.drop-after|\.task\.drop-before|\.task\.drop-after)$/;   // Strich vor der Rubrik, gewählter Reiter, Lichtkante von Menü und Kopf, Ablegeplatz
const CLOSED = new RegExp("(?:^|[\\s.])(?:" + [
  // zum Drücken
  "btn(?:-cancel)?|iconbtn(?:\\[data-theme-toggle\\])?|act|bar__b|ov__more|ov__arch|ov__back|dlg__cancel|dlg__ok|modal__x|pdfdlg__foot (?:a|button)|code__copy|rail__plus|rail__langbtn|lanebar__b|ghost|lane|seg|toggle__track|check|box",
  "filters button|langpick__letter|langpick__opt|pick__seed|sec__add|step__act|solo__me",
  // zum Ausfüllen und Auswählen
  "input(?:\\[[^\\]]*\\])?|textarea|select|modal__input|modal__area|move-sel|search|step__note|inline-edit|lbl|sec__addin|col__addin|menu|langpick__list|docsearch__r",
  // Marken und Bilder
  "kbd|tag|pill|chip|due|prio|origin|tabs__n|led--wait|(?:sec__badge|col__badge--pending)(?:\\[data-lane=\"pending\"\\])?|(?:sec__h|col__h)\\[data-lane=\"pending\"\\]::before|li::before|rail__avatar|me__avatar|idband__av|pf__av|hero__av",
  // Menü und Kopf der Seite, Ablegeplätze
  "rail|top|nav|sec__empty|col__empty|col__addb",
].join("|") + ")$|^::picker\\(select\\)$");

const HELD = /^\.(col|sec)$/;   // Kästen ohne eigene Kante, damit nicht zwei Linien nebeneinander stehen: ihr Grund hält sie, die Linie steht in der Lücke oder zwischen den Zeilen

const OURS = /^var\(--trenn(-hoch)?\) 1$/, seen = (v) => !/^(0|none)\b/.test(v) && !/(^|\s)(transparent|var\(--fest\))$/.test(v);
export function foreign(css) {
  const out = [];
  for (const { selector, body, set } of rules(css)) {
    const all = Object.fromEntries(set), say = (why) => out.push(`${selector} { ${why} }`), last = (re) => selector.split(",").every((x) => re.test(x.trim()));
    if (/@|^(from|to|\d+%)/.test(selector)) continue;
    for (const [name, value] of set) {
      const side = /^border-(top|bottom|left|right|block|inline)(-start|-end)?$/.exec(name);
      if (side && seen(value)) { const want = /left|right|inline/.test(side[1]) ? "var(--trenn-hoch) 1" : "var(--trenn) 1"; if (all["border-image"] !== want && !(BARS.test(selector) && /^[23]px/.test(value))) say(`${name}:${value}`); }
      if (/^border-(width|style)$/.test(name) && /\s/.test(value)) say(`${name}:${value}`);                                                                   // eine Seite auf Umwegen
      if (/^border-(top|bottom|left|right|block|inline)[\w-]*-(width|style)$/.test(name) && !/^(0|none)/.test(value)) say(`${name}:${value}`);
      if (/^border-image/.test(name) && !OURS.test(value) && value !== "none") say(`${name}:${value}`);
      if (name === "border" && seen(value) && !last(CLOSED)) say(`${name}:${value}`);                                                                          // ein Kasten mit hartem Rand
      if (name === "border" && /var\(--fest\)$/.test(value) && !/^var\(--rand(-grund)?\)/.test(all.background || "") && !HELD.test(selector)) say(`${name}:${value}, ohne --rand im Grund`);
      if (name === "box-shadow" && /(^|, ?)(inset )?0 -?[12]px 0( 0)? /.test(value) && !last(DRAWN)) say(`${name}:${value}`);                                // eine Linie als Schatten
      if (/^(outline|box-shadow)$/.test(name) && /(^|\s)[12]px( solid| dashed)? var\(--line/.test(value)) say(`${name}:${value}`);                              // ein Rand als Umriss oder Schatten
    }
    const thin = /(?:^|[;\s])(?:height|width):\s*(?:[12]|1\.5)px/.test(body) && set.some(([n, v]) => /^background(-color|-image)?$/.test(n) && v !== "none"); if (thin && !last(DRAWN)) say("ein Strich aus einer dünnen Fläche");
    if (/linear-gradient/.test(body) && /(?:^|[\s/])1px(?:[\s;]|$)/.test(set.filter(([n]) => /^background/.test(n)).map(([, v]) => v).join(" "))) say("ein eigener Verlauf als Linie");
  }
  return out;
}

test("eine linie: in den vier stylesheets steht keine feste linie, kein zweiter verlauf und kein kasten mit hartem rand", () => {
  for (const f of FILES) assert.deepEqual(foreign(sheet(f)), [], `assets/${f}.css: siehe den Kopf dieses Tests`);
});
test("eine linie: die prüfung sieht, was sie sehen soll", () => {
  for (const css of [".x{ border-top:1px solid var(--line) }", ".x{ border-bottom:1px dashed var(--line-ui) }", ".x{ border-left:1px solid var(--line); border-image:var(--trenn) 1 }", ".x{ border-block-end:1px solid red }", ".x{ border-width:0 0 1px; }", ".x{ border-bottom-style:solid }",
    ".x{ border-top:1px solid var(--line); border-image:linear-gradient(90deg, red, transparent) 1 }", ".x::after{ content:\"\"; height:1px; background:var(--line) }", ".x{ background:linear-gradient(90deg, red, transparent) bottom / 100% 1px no-repeat }", ".x{ box-shadow:inset 0 -1px 0 var(--line) }", ".x{ box-shadow:0 0 0 1px var(--line) }", ".x{ outline:1px solid var(--line-ui) }",
    ".x{ border:1px solid var(--line) }", ".x{ border:1px solid var(--fest); background:var(--card-bg) }", ".card, .btn{ border:1px solid var(--line) }", "@media (max-width:40rem){ .x{ border-top:1px solid var(--line) } }", ".hint{ border-left:1px solid var(--line) }"]) assert.ok(foreign(css).length, css);
  for (const css of [".x{ border-top:1px solid var(--line); border-image:var(--trenn) 1 }", ".x{ border-left:1px solid var(--line); border-image:var(--trenn-hoch) 1 }", ".x{ border-top:0 }", ".x{ border-bottom:1px solid var(--fest) }", ".x{ border:1px solid var(--fest); background:var(--rand-grund), var(--card-bg) }", ".x .btn, .x input{ border:1px solid var(--line-ui) }",
    ".hint{ border:1px solid var(--fest); border-left:2px solid var(--seal); background:var(--rand) }"]) assert.deepEqual(foreign(css), [], css);
});

// Die Werte: dieselben wie auf entrosana.com, einmal für alle Seiten.
const app = sheet("app"), root = (selector) => rules(app).filter((r) => r.selector === selector).flatMap((r) => r.set), value = (selector, name) => root(selector).filter(([n]) => n === name).map(([, v]) => v);
test("eine linie: ihre werte stehen einmal in app.css, laufen an beiden enden aus und sind hell und dunkel kräftig genug", () => {
  const LIGHT = ':root[data-theme="light"]', fade = (deg) => [`linear-gradient(${deg}deg, transparent, var(--trenn-ton) 18%, var(--trenn-ton) 82%, transparent)`];
  assert.deepEqual(value(":root", "--trenn"), [...fade(90), "none"], "einmal der Verlauf, einmal «none» für Papier und vorgegebene Farben"); assert.deepEqual(value(":root", "--trenn-hoch"), [...fade(180), "none"]);
  assert.deepEqual(value(":root", "--trenn-ton"), ["color-mix(in srgb, var(--seal) 45%, transparent)"]); assert.deepEqual(value(LIGHT, "--trenn-ton"), ["color-mix(in srgb, var(--seal) 60%, transparent)"]);
  assert.equal(value(":root", "--rand")[0].match(/var\(--trenn(-hoch)?\) (top|bottom|left|right) \/ (100% 1px|1px 100%) no-repeat border-box/g)?.length, 4, "ein Kasten trägt sie an seinen vier Kanten"); assert.deepEqual(value(":root", "--rand-grund"), ["var(--rand)"]); assert.deepEqual(value(LIGHT, "--rand-grund"), ["none"], "hell hebt sein Grund ihn ab");
  for (const f of FILES.slice(1)) assert.doesNotMatch(sheet(f), /--(trenn|rand|fest)[\w-]*\s*:/, `${f}.css nimmt die Werte aus app.css`);
});
test("eine linie: auf papier und bei vorgegebenen farben steht die feste linie, statt dass keine da wäre", () => {
  assert.match(app, /@media print, \(forced-colors:active\)\{ :root\{ --trenn:none; --trenn-hoch:none \} \}/); assert.match(app, /@media print\{ :root\{ --fest:var\(--line\) \} \}/); assert.equal(value(":root", "--fest")[0], "transparent", "ein durchsichtiger Rand wird bei vorgegebenen Farben von selbst sichtbar");
});
test("eine linie: eine je tabellenzeile, nicht eine je zelle", () => {
  assert.deepEqual(rules(app).find((r) => r.selector === ".tbl tr, .rev__tbl tr, .doc tr")?.set, [["background", "var(--trenn) bottom / 100% 1px no-repeat"]]);
  for (const cells of [".tbl td", ".rev__tbl td,.rev__tbl th", ".doc th, .doc td"]) assert.equal(Object.fromEntries(rules(app).find((r) => r.selector === cells).set)["border-bottom"], "1px solid var(--fest)", cells);
});
test("eine linie je überschrift: wo die gruppe darunter mit ihrer eigenen beginnt, zieht der abschnitt keine", () => {
  const line = (selector) => rules(app).find((r) => r.selector === selector)?.body.trim();
  assert.equal(line(".lp-hero + .lp-sec"), "border-top:0", "Startseite, über «What you find here»"); assert.equal(line(".hair + .hair:has(> .eyebrow + .folds)::before"), "content:none", "Contribute, über «Good to know»");
  for (const selector of [".doc__pn", ".col__h"]) for (const r of rules(app).filter((x) => x.selector === selector)) assert.doesNotMatch(r.body, /border/, `${selector}: die Kästen darunter bringen ihre Kante mit`);
});
test("eine linie, wo zwei nebeneinander stünden: auf der projekttafel in der mitte der lücke, in der liste zwischen den zeilen, in der prüfliste zwischen zwei abgeschlossenen", () => {
  const css = sheet("project") + sheet("project-shell"), of = (selector) => rules(css).filter((r) => r.selector === selector), all = (selector) => Object.assign({}, ...of(selector).map((r) => Object.fromEntries(r.set)));
  for (const selector of [".col", ".sec", ".col .task"]) for (const r of of(selector)) assert.doesNotMatch(r.body, /--rand|--trenn/, `${selector}: ihr Grund hält sie, eigene Kanten stünden neben der Linie`);
  const [line, none] = of(".col + .col::after").map((r) => Object.fromEntries(r.set)); assert.equal(line["border-left"], "1px solid var(--line)"); assert.equal(line["border-image"], "var(--trenn-hoch) 1"); assert.equal(line.left, "calc(var(--spalt) / -2 - 1px)");
  assert.equal(all(".col").position, "relative", "die Linie misst sich an ihrer Spalte"); assert.equal(all(".board").gap, "var(--spalt)"); assert.equal(of(".board").filter((r) => r.set.some(([n]) => /gap$/.test(n))).length, 1, "wer die Lücke ändert, ändert --spalt, sonst steht die Linie nicht in der Mitte");
  assert.deepEqual(none, { content: "none" }); assert.match(css, /@media print, \(forced-colors:active\)\{ \.col \+ \.col::after\{ content:none \} \}/, "dort haben die Spalten ihren geschlossenen Rand"); for (const selector of [".col", ".sec"]) assert.equal(all(selector).border, "1px solid var(--fest)", selector);
  const ground = (selector) => Object.fromEntries(rules(app).find((r) => r.selector === selector).set).background; assert.equal(ground(".rev--done"), "var(--trenn) bottom / 100% 1px no-repeat border-box"); assert.equal(ground(".rev--done:not(:has(+ .rev--done))"), "none", "vor einer Karte und am Ende der Liste steht keine");
});
