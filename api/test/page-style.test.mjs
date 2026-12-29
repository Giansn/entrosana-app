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

// Unter 375 px bricht die Leiste um und reicht weiter hinunter, als der Abstand oben annimmt: in WebKit lag bei 320 px ein Verweis der Leitlinien
// noch ganz dahinter, und ein Sprung in den Docs endete dort. Gemessen über alle Seiten in Chromium, Firefox und WebKit, deutsch und englisch.
test("tastatur: auf schmalen fenstern, wo die kopfleiste umbricht, geht der abstand mit", () => {
  const steps = [...plain.matchAll(/@media \(max-width:([\d.]+)px\)\{ html\{ scroll-padding-top:([\d.]+rem) \} \}/g)].map((m) => ({ below: Number(m[1]), room: px(m[2]), at: m.index }));
  const base = /(?:^|\})\s*html\{ scroll-padding-block:([\d.]+rem)/.exec(plain), room = (width) => steps.filter((s) => width <= s.below).at(-1)?.room ?? px(base[1]);   // das Spätere gilt
  for (const s of steps) assert.ok(s.at > base.index, "die Stufe steht vor der Regel, die sie ändern soll, und gilt darum nicht");
  for (const [width, reaches] of [[280, 174], [320, 174], [359, 174], [360, 122], [374, 122], [375, 96], [430, 96]]) assert.ok(room(width) >= reaches, `bei ${width} px reicht die Kopfleiste bis ${reaches} px, der Abstand ist ${room(width)} px`);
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

// Ein Kasten, der rollen kann, schneidet ab, was über seinen Rand steht: am letzten Eintrag fehlte unten der Rahmen um den Fokus, bei langen auch rechts.
test("doku: im verzeichnis der seite ist der rahmen um den fokus ganz zu sehen", () => {
  const ring = /outline:([\d.]+px)solid[^;]*;outline-offset:([\d.]+px)/.exec(rule(":focus-visible")), needs = px(ring[1]) + px(ring[2]);
  const [, right, bottom] = (value(TOC, "padding") || "").match(/0|[\d.]+rem/g)?.map((v) => (v === "0" ? 0 : px(v))) || [];
  assert.ok(right >= needs, `rechts bleiben ${right ?? 0} px, der Rahmen braucht ${needs}`); assert.ok(bottom >= needs, `unten bleiben ${bottom ?? 0} px, der Rahmen braucht ${needs}`);
  assert.equal(px(value(TOC, "margin-right").replace("-", "")), right, "der Platz für den Rahmen nimmt dem Text Breite weg");
});

test("karten: die letzte zeile einer karte bricht um, statt mit «…» zu enden", () => {
  const line = rule(".mcard__m > span:first-child"); assert.ok(line);
  assert.doesNotMatch(line, /nowrap|ellipsis|overflow:hidden/); assert.match(line, /overflow-wrap:anywhere/); assert.match(line, /min-width:0/);
});

// Seit 28.12. nennt eine Meldung das Konto, mit dem man sich wieder anmelden soll. Eine lange Adresse schob /me/modules auf einem Telefon auf 499 px (Fenster: 320 und 390 px).
// Wo der Satz stehen kann, prüft other-account.test.mjs: in einem p.note oder neben einem Knopf. Ein Schild (span.note) bleibt ausgenommen.
test("meldungen: eine lange adresse in einem satz bricht um, statt die seite seitwärts zu schieben", () => {
  assert.match(rule("p.note, .actions > .fine") || "", /overflow-wrap:anywhere/); assert.doesNotMatch(rule(".note"), /overflow-wrap/);
});

test("suchfeld: der hinweis auf das kürzel bricht nicht, auch neben einem langen pfad (elfter leser, 2026-12-28)", () => {
  assert.match(plain, /\.search kbd\{[^}]*white-space:nowrap/);
});

// Der Pfad oben endete auf einem Tablet in «…» («Handbuch / Anleitungen /…»). Gemessen von 744 bis 1440 px in drei Browsern, beide Sprachen (Manager und Leiste, 2026-12-28).
test("kopfleiste: von 760 bis 1000 px steht im pfad nur der bereich, auf jeder seite, in den docs und im atrium; eine seite ohne bereich behält ihren namen", () => {
  assert.ok(plain.includes("@media (min-width:760px) and (max-width:1000px){ .top .crumb i:has(+ b), .top .crumb i + b{ display:none } }"), "die Regel fehlt");
  const read = (...f) => readFileSync(join(ROOT, ...f), "utf8"), paths = readdirSync(ROOT).filter((f) => f.endsWith(".html")).map((f) => [f, (/<span class="crumb"[^>]*>(.*)<\/span>/.exec(read(f)) || [])[1]]).filter((x) => x[1]); assert.ok(paths.length >= 14, String(paths.length));
  // Der Name der Seite steht in <b>. Steht ein Bereich davor, trennt sie ein <i>, das mit dem Namen wegfällt; sonst bliebe «Bereich /» stehen.
  for (const [f, inside] of paths) assert.match(inside, /^(<b\b[^>]*>[^<]+<\/b>|(<a\b[^>]*>[^<]+<\/a>|[^<]+) ?<i>\/<\/i> <b\b[^>]*>[^<]+<\/b>)$/, f);
  assert.match(read("docs-render.mjs"), /`\$\{esc\(group\)\} <i>\/<\/i> <b>\$\{esc\(label\)\}<\/b>`/); assert.match(read("assets", "detail.js"), /crumb\.appendChild\(el\("i", null, "\/"\)\)[^\n]*\n\s*crumb\.appendChild\(own\("b", null, e\.title\)\)/, "die Seite eines Moduls oder Werkzeugs");
  // Auf dem Brett steht der Name, den die Person gewählt hat: dort bricht der Pfad um wie anderswo, statt in einer Zeile zu enden.
  const shell = read("assets", "project-shell.css").replace(/\/\*[\s\S]*?\*\//g, ""), one = shell.indexOf("\n.top .crumb{ min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap }"), two = shell.indexOf("@media (min-width:760px) and (max-width:1199.98px){ .top .crumb{ white-space:normal; overflow-wrap:anywhere } }");
  assert.ok(one > 0 && two > one, "die Ausnahme muss nach der Regel stehen");
  // Bis 1000 px bekommt ihr längstes Wort seinen Platz, statt mitten im Wort zu brechen: das geht nur nach der Regel, die überall bricht.
  const three = shell.indexOf("@media (min-width:760px) and (max-width:1000px){ .top .crumb{ min-width:min-content; overflow-wrap:normal } }"); assert.ok(three > two, "die engere Regel muss nach der weiteren stehen");
});

// ---------------------------------------------------------------- Die öffentliche Seite /p/<id> (2026-12-28)
// Eigentümer: «too squished. learn from other portfolio websites», «mach auch die trennung zwischen den verschiedenen kategorieren klarer». Ihr Aussehen steht in portfolio.css, das auch
// /me lädt. Gemessen wurde in Chromium, Firefox und WebKit bei 13 Breiten, mit grösseren Buchstaben und quer am Telefon (launch/pruefung-release/profil-luft/profil-check.cjs).
const pageCss = readFileSync(join(ROOT, "assets", "portfolio.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
const own = (selector, css = pageCss) => new RegExp("(?:^|[}{\\n])\\s*" + selector.replace(/[.[\]>*()+]/g, "\\$&") + "\\{([^{}]*)\\}").exec(css)?.[1];
const at = (query) => new RegExp("@media " + query.replace(/[.()]/g, "\\$&") + "\\{((?:[^{}]*\\{[^{}]*\\})*)").exec(pageCss)?.[1];   // die Regeln, die nur in solchen Fenstern gelten
// Alle Regeln, die an einem dieser Teile selbst hängen und etwas zu «what» sagen, aus beiden Dateien: so fällt auch eine auf, die anderswo steht und etwas wieder wegnimmt.
const about = (part, what) => [...(plain + pageCss).matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(([, list, body]) => what.test(body) && list.split(",").some((x) => new RegExp("\\." + part + "(?![\\w-])[^\\s>+~]*$").test(x.trim()))).map(([, list]) => list.trim());
const FIRST = ".solo--page .pgrid--side .psect:first-child, .solo--page .pgrid--side .psect[hidden]:first-child + .psect";
// Es ist die eine Linie der Plattform; ihre Werte stehen in app.css und in one-line.test.mjs. Ein Leser nahm die frühere Linie weg, und kein Test merkte es (2026-12-28).
test("öffentliche seite: die auslaufende linie von entrosana.com trennt die teile der seite, und nur die teile", () => {
  const LINE = ".pgrid, .solo--page .psect, .pfr";
  assert.equal(own(LINE).trim(), "border-top:1px solid var(--line-ui); border-image:var(--trenn) 1", "unter dem Kopf, über jedem Abschnitt, über dem Hinweis am Fuss");
  // Keine andere Regel nimmt sie weg, ausser beim ersten Abschnitt neben den Angaben, und zwischen den Angaben steht keine: sonst sähe man nicht mehr, wo ein Teil aufhört.
  assert.deepEqual(about("psect", /border/), [LINE, FIRST]); assert.deepEqual(about("pgrid", /border/), [LINE]); assert.deepEqual(about("pfr", /border/), [LINE]);
  for (const part of ["pfact", "pfacts", "pmain", "pgrid--side"]) assert.deepEqual(about(part, /border|outline|box-shadow|background/), [], part);
});
// «its to lose. much space not used. make it more dense but not too stuffed»; am Morgen hiess es noch «too squished». Zwischen 1.2 und 2rem liegt beides nicht.
test("öffentliche seite: vor und nach jeder linie ist luft, aber nicht zu viel", () => {
  const room = (css) => /(?:^|\s)padding:([\d.]+)rem 0 ([\d.]+)rem /.exec(own(".solo--page .psect", css)).slice(1).map(Number);
  for (const css of [pageCss, at("(min-width:45em)")]) for (const n of room(css)) assert.ok(n >= 1.2 && n <= 2, `${n}rem neben der Linie`);
  assert.deepEqual(about("psect", /padding/), [".solo--page .psect", ".solo--page .psect", FIRST]);
  for (const [selector, css] of [[".pgrid"], [".pfr"], [".pgrid--side", at("(min-width:56.25em)")]]) { const n = Number(/(?:margin|padding)-top:([\d.]+)rem/.exec(own(selector, css))[1]); assert.ok(n >= 1 && n <= 2, `${selector}: ${n}rem`); }
});
// Vorher stand links ein leeres Drittel unter den Überschriften.
test("öffentliche seite: in einem breiten fenster stehen die angaben links neben den abschnitten, und der erste beginnt ohne eigene linie", () => {
  const wide = at("(min-width:56.25em)"); assert.match(own(".pgrid--side", wide), /display:grid; grid-template-columns:17rem minmax\(0,1fr\); gap:0 3rem; align-items:start;/); assert.match(own(".pgrid--side .pfacts", wide), /grid-template-columns:minmax\(0,1fr\);/);
  assert.equal(own(FIRST, wide)?.trim(), "padding-top:0; border-top:0", "er steht gleich unter der Linie des Kopfs, auch wenn vor ihm die Biographie fehlt"); assert.doesNotMatch(pageCss.replace(wide, ""), /pgrid--side/, "schmaler steht alles untereinander, und jeder Abschnitt hat seine Linie");
});
// «portfolio butten should be on hight of name» (Eigentümer, 2026-12-28): die Mitte des Knopfs liegt auf der Mitte der ersten Zeile des Namens. Die vier Zahlen dafür stehen in vier Regeln.
test("öffentliche seite: ab 45em stehen die knöpfe rechts auf der höhe des namens", () => {
  const wide = at("(min-width:45em)"), num = (selector, what) => Number(new RegExp("(?:^|\\s)" + what + "([\\d.]+)").exec(own(selector))[1]), above = (num(".hero__kind", "line-height:") + num(".hero__kind", "margin:0 0 ")).toFixed(2);
  assert.match(own(".hero__id", wide), /flex-basis:14rem/, "die Texte lassen rechts Platz"); assert.match(own(".hero__act"), /flex:1 1 15rem/);
  assert.ok(own(".hero__act", wide).includes(`margin-top:calc(${above}rem + max(0px, (var(--step-3) * ${num(".hero__name", "line-height:")} - ${num(".hero__act .btn", "min-height:")}rem) / 2))`), own(".hero__act", wide));
  // Ab 62em nebeneinander, damit der Kopf niedrig bleibt; nur bei einer Person. Der zweite Knopf einer Organisation ist lang und nähme ihrem Namen den Platz.
  const row = at("(min-width:62em)"), person = ".hero:not(.hero--org) .hero__act"; assert.match(own(person, row), /flex:0 1 auto; justify-content:flex-end/); assert.match(own(person + " .btn", row), /flex:none;/); assert.equal(row.split("{").length - 1, 2, "für eine Organisation gilt hier nichts");
});
test("öffentliche seite: der satz unter dem namen einer organisation ist so gut zu lesen wie gewöhnlicher text", () => {
  const body = own(".pfn"); assert.ok(Number(/font-size:([\d.]+)rem/.exec(body)[1]) >= 0.9, body); assert.match(body, /color:var\(--ink-2\)/); assert.doesNotMatch(body, /opacity|display|visibility|max-height|overflow/);
});
test("öffentliche seite: sie zeichnet Rubriken, Zeilen und Zeitleiste anders als /me, und nichts davon erreicht /me", () => {
  // Was hier an einer gemeinsamen Klasse hängt, gilt nur unter .solo--page. Die eine Ausnahme galt schon immer auf beiden Seiten: lange Adressen brechen um.
  const both = [".rowlist .row2__t", ".rowlist .row2__s"], found = [];
  for (const [, list] of pageCss.matchAll(/([^{}]+)\{[^{}]*\}/g)) for (const sel of list.split(",").map((x) => x.trim())) if (/\.(psect|row2|rowlist|tl|cards)(__\w+)?\b/.test(sel)) { found.push(sel); if (!both.includes(sel)) assert.match(sel, /^\.solo--page /, `«${sel}» gälte auch auf /me`); }
  assert.ok(found.length >= 15, "Regeln gefunden: " + found.length);
  const pages = readdirSync(ROOT).filter((f) => f.endsWith(".html") && readFileSync(join(ROOT, f), "utf8").includes("solo--page")); assert.deepEqual(pages, ["contributor.html"], "nur die öffentliche Seite trägt die Klasse");
});
test("öffentliche seite: vom früheren kopf ist nichts übrig, und die gemeinsame datei weiss nichts vom neuen", () => {
  assert.doesNotMatch(plain, /\.(hero|fact2|facts2|bio|pfact|pfacts|pgrid|pmain)(--|__|\b)/); for (const f of ["portfolio.css", "profile.js"]) assert.doesNotMatch(readFileSync(join(ROOT, "assets", f), "utf8"), /hero--pf|hero__(meta|contact|wide)|facts2|fact2|pfb__a/, f);
});
test("öffentliche seite: was in einer sprachfassung fehlt, ist auch wirklich weg", () => {
  // Zeile und Abschnitt sind Raster, und «display:grid» ist stärker als das Attribut hidden: ohne diese Regeln stünde eine Beschriftung ohne Wert da, eine Überschrift ohne Text.
  assert.match(own(".pfact"), /display:grid/); assert.match(own(".pfact[hidden]"), /^ display:none $/); assert.match(own(".solo--page .psect[hidden]"), /^ display:none $/);
});
test("öffentliche seite: fehlt neben den texten der platz, weichen die knöpfe nach unten, bevor ein name mitten im wort bricht; die grenzen wachsen mit den buchstaben", () => {
  assert.match(own(".hero"), /display:flex; flex-wrap:wrap;/);
  // Ohne eigene Mindestbreite verlangt die Spalte die Breite ihres längsten Wortes, höchstens die ganze Reihe; «anywhere» beim Namen oder «min-width:0» an der Spalte nähme ihr das.
  assert.match(own(".hero__id"), /max-width:100%/); assert.doesNotMatch(own(".hero__id"), /min-width/); assert.match(own(".hero__name"), /overflow-wrap:break-word/); assert.match(own(".hero__act .btn"), /white-space:normal/, "auch ein langer Knopf bricht um, statt hinauszuragen");
  const asked = [...pageCss.matchAll(/@media ([^{]+)\{((?:[^{}]*\{[^{}]*\})*)/g)].filter(([, , body]) => /\.hero|\.pfact|\.solo--page/.test(body)).map((m) => m[1]);
  assert.deepEqual(asked, ["(max-width:22.49em)", "(min-width:45em)", "(min-width:56.25em)", "(min-width:62em)", "(min-width:30em) and (max-height:26em)", "(min-width:30em) and (max-width:44.99em) and (max-height:26em)", "(min-width:45em) and (max-width:59.99em) and (max-height:26em)"], "in em: wer im Browser grössere Buchstaben einstellt, behält die schmale Ansicht länger");
  // Ein Telefon quer: das Bild ist klein und steht nah bei den Texten. Mit dem grossen fiel ein langer Name darunter, und der Satz über die Organisation lag bei 568 × 320 unter dem Rand (Leser, 2026-12-28).
  const low = at("(min-width:30em) and (max-height:26em)"); assert.match(own(".hero", low), /column-gap:1\.4rem/); assert.match(own(".hero__av", low), /width:4\.6rem; height:4\.6rem/); assert.match(own(".hero__id", low), /flex-basis:14rem/);
  // Dort stehen die Knöpfe unter den Texten, sonst nehmen sie ihnen den Platz und der Satz ist auch bei gewöhnlichen Namen abgeschnitten. Über 45em nur bei einer Organisation: eine Person behält
  // «Portfolio» auf der Höhe des Namens.
  assert.equal(at("(min-width:30em) and (max-width:44.99em) and (max-height:26em)").trim(), ".hero__act{ flex-basis:100% }"); assert.equal(at("(min-width:45em) and (max-width:59.99em) and (max-height:26em)").trim(), ".hero--org .hero__act{ flex-basis:100%; margin-top:1rem }");
  assert.match(readFileSync(join(ROOT, "assets", "profile.js"), "utf8"), /org = p\.kind === "organisation", hero = el\("div", org \? "hero hero--org" : "hero"\)/);
});

// Drei Checklisten hat jedes Konto von Anfang an, und die Leiste nennt sie auf jeder Seite. Auf Deutsch stand dort «Eigene Sprache…» statt «Eigene Sprache
// hinzufügen»: zwei Zeilen waren erlaubt, drei nötig (2026-12-28). Seit der Zähler daneben keinen Abstand mehr dazu hält, passen 14 Zeichen in die Spalte (114 px): zwei Zeilen genügen.
// Drei Sprachen sind der häufige Fall. Mit der allgemeinen Regel für schmale Geräte (8rem je Reiter) stand die dritte allein in einer zweiten Zeile und füllte sie.
test("profil: die reiter der sprachen sind am handy so breit wie ihr wort, und die regel steht nach der allgemeinen", () => {
  const general = plain.indexOf("@media (max-width:559.98px){ .tabs__b{"), own = plain.indexOf("@media (max-width:559.98px){ .pft__tabs .tabs__b{");
  assert.ok(general > 0, "die allgemeine Regel hat sich geändert: dieser Test muss neu überlegt werden"); assert.ok(own > general, "die Regel für die Sprachen fehlt oder steht zu früh");
  const body = plain.slice(plain.indexOf(".tabs__b{", own) + 9, plain.indexOf("}", own)).replace(/\s+/g, ""); assert.equal(value(body, "flex"), "none"); assert.equal(value(body, "max-width"), "100%");
  assert.ok(px(value(rule(".tabs__b"), "min-height")) >= 44, "die Höhe für den Finger");
});

test("leiste: zugeklappt ist die projektliste auch für die tastatur und für vorleseprogramme zu", () => {
  assert.equal(value(rule(".rail__proj.is-closed > .nav__projects"), "visibility"), "hidden", "nur die Höhe 0 lässt die Verweise in der Reihe von Tab");
  assert.match(rule(".rail__proj > .nav__projects"), /transition:visibility\.22s/, "ohne den Übergang ist die Liste beim Zuklappen weg, bevor sie zugefahren ist"); assert.match(rule(".rail__proj"), /transition:grid-template-rows\.22s/);
});

// In einem niedrigen Fenster rollt die Liste des Menüs für sich (2026-12-27); gemessen in drei Browsern von 560 bis 1000 px Höhe. Ohne diese Regeln wurden die Einträge gestaucht, lag der Fokus in der
// Ausblendung am Rand oder war sein Rahmen abgeschnitten, und mit offener Gruppe fehlte eine Zeile (Lücke in den Tests, die der zehnte Leser fand).
test("leiste: in einem niedrigen fenster wird kein eintrag gestaucht, der fokus liegt nicht in der ausblendung, sein rahmen ist ganz zu sehen, und eine offene gruppe rechnet mit", () => {
  const from = plain.indexOf("@supports (height:100dvh){ @media (min-width:760px){"); assert.ok(from > 0, "der Block für niedrige Fenster fehlt");
  const body = (selector) => { const k = plain.indexOf(" " + selector + "{", from); return k < 0 ? null : plain.slice(plain.indexOf("{", k) + 1, plain.indexOf("}", k)).replace(/\s+/g, " ").replace(/\s*;\s*/g, ";").trim(); }, list = body(".rail__list");
  assert.equal(value(body(".rail__list > *"), "flex-shrink"), "0"); assert.equal(value(list, "min-height"), "0"); assert.equal(value(list, "overflow"), "hidden auto");
  const fade = [value(body(".rail.is-more .rail__list"), "--unten"), value(body(".rail.is-past .rail__list"), "--oben")]; for (const f of fade) assert.ok(px(value(list, "scroll-padding-block")) >= px(f), "der Fokus läge in der Ausblendung");
  const [up, side] = value(list, "padding").split(" "); assert.equal(value(list, "margin"), `-${up} -${side}`, "der Kasten reicht nicht bis an den Rand der Leiste"); assert.ok(px(up) >= 3, "der Rahmen um den Fokus wäre abgeschnitten");
  // «Record trail» offen sind vier Zeilen mehr: die Abstände werden schon in einem höheren Fenster kleiner, und der Umschalter teilt sich die Zeile mit den Verweisen am Fuss.
  const start = (b) => Number(/100dvh - ([\d.]+)rem/.exec(value(b, "--luft"))[1]); assert.ok(start(body(".rail:has(.rail__fold[open])")) > start(body(".rail")));
  const low = plain.indexOf("@media (min-width:760px) and (max-height:41rem){ .rail:has(.rail__fold[open]) .rail__end .rail__lang{"); assert.ok(low > from, "die Regel für den Umschalter fehlt"); assert.match(plain.slice(low, plain.indexOf("}", low)), /flex-basis:auto; padding:0/);
});

test("leiste: die namen der checklisten, die jedes konto von anfang an hat, stehen in jeder sprache ganz da", () => {
  const allowed = /\n\.nav__projects \.navitem__t\{[^}]*-webkit-line-clamp:(\d+); line-clamp:(\d+);/.exec(css); assert.ok(allowed, "die Regel für die Namen hat sich geändert: dieser Test muss neu überlegt werden");
  assert.equal(allowed[1], allowed[2]);
  assert.match(css, /\n@supports \(-moz-appearance:none\)\{ \.nav__projects \.navitem__t\{ padding-bottom:\.15em; margin-bottom:-\.15em \} \}/, "ohne den Rand schneidet Firefox der letzten Zeile den Bogen des «g» ab");
  assert.match(css, /\n\.nav__projects \.navitem__t\{[^}]*line-clamp:3; line-height:1\.25 \}/, "in Chromium und WebKit stünden im Rand die Spitzen einer vierten Zeile: dort gibt es keinen");
  const lines = (name) => name.split(" ").reduce(([n, used], word) => (n && used + 1 + word.length <= 14 ? [n, used + 1 + word.length] : [n + Math.ceil(word.length / 14), word.length % 14 || 14]), [0, 0])[0];   // ein Wort, das länger ist als die Zeile, bricht um
  assert.match(css, /\n\.nav__projects \.navitem \.cnt\{ padding-left:0 \}/); assert.equal(lines("Eigene Sprache hinzufügen"), 2); assert.equal(lines("Eigene Unterrichtssprache hinzufügen"), 4); assert.equal(lines("Work out a module"), 2);
  const first = JSON.parse(/var PROPOSED = (\[[^\]]+\])/.exec(readFileSync(join(ROOT, "assets", "app.js"), "utf8"))[1]), books = readdirSync(join(ROOT, "assets", "i18n")).filter((f) => f.endsWith(".json"));
  assert.equal(first.length, 3); assert.ok(books.includes("en.json") && books.includes("de.json")); let seen = 0;
  for (const f of books) for (const id of first) {
    const words = JSON.parse(readFileSync(join(ROOT, "assets", "i18n", f), "utf8")), entry = words["seed." + id.replace("/", ".") + ".title"], name = entry && entry.text;
    if (!entry && !/^(en|de)\.json$/.test(f)) continue;
    assert.ok(name && / /.test(name), f + " kennt den Namen von " + id + " nicht"); seen++;
    assert.ok(lines(name) <= Number(allowed[1]), `${f}: «${name}» braucht ${lines(name)} Zeilen, erlaubt sind ${allowed[1]}`);
  }
  assert.ok(seen >= 6);
});

// Zwei Funde vom 28.12.2026: «Copy» lag auf der ersten Zeile jedes Codes, über dem keine Sprache steht, sobald sie lang war; und im Suchfeld stand «Im Han» statt «Im Handbuch suchen».
test("doku: über dem code ist platz für «Copy», in jedem kasten; das suchfeld zeigt ein kurzes wort und heisst für vorleseprogramme ganz", () => {
  const top = (sel) => px((/padding-top:([^;]+)/.exec(rule(sel) || "") || [])[1]), copy = rule(".code__copy"), down = px(/top:([^;]+)/.exec(copy)[1]), size = px(/font-size:([^;]+)/.exec(copy)[1]), pad = px(/padding:([\d.]+rem)/.exec(copy)[1]);
  assert.ok(top(".code pre") >= down + size * 1.4 + 2 * pad, "der Knopf reicht in die erste Zeile"); assert.doesNotMatch(rule(".doc pre[data-lang]"), /padding/, "die Regel für Kästen mit Sprache nähme den Platz wieder weg");
  const words = (l) => JSON.parse(readFileSync(join(ROOT, "assets", "i18n", l + ".json"), "utf8")); assert.deepEqual(["docs.shell.searchShort", "docs.shell.search"].map((k) => [words("en")[k].text, words("de")[k].text]), [["Search", "Suchen"], ["Search the docs", "Im Handbuch suchen"]]);
  for (const f of ["docs-site", "atrium-site"]) { const field = /<input type="search" id="doc-q"[^>]*>/.exec(readFileSync(join(ROOT, f, "shell.html"), "utf8"))[0]; assert.match(field, / placeholder="Search" aria-label="Search the docs" data-i18n-attr="placeholder:docs\.shell\.searchShort;aria-label:docs\.shell\.search" /, f); }
});

// Ein Knopf, der allein breiter ist als seine Zeile, bricht in jeder Breite um (2026-12-29). Die Regel galt nur unter 760 px: auf einem Telefon, das quer liegt
// (932 x 430), schob «Cerrar la sesión y vaciar este navegador» auf /me die Seite um 2 px zur Seite.
test("gestaltung: ein langer knopf in einer handlungszeile bricht in jeder breite um", () => {
  assert.match(rule(".btn"), /white-space:nowrap/, "ein Knopf bricht von selbst um: dieser Test muss neu überlegt werden");
  assert.match(rule(".actions .btn") || "", /white-space:normal/);
  assert.match(rule(".actions"), /flex-wrap:wrap/, "sonst würden die Knöpfe zuerst schmal statt in die nächste Zeile zu rücken");
  assert.ok(css.indexOf("\n.actions .btn{") > css.indexOf("\n.btn{"), "die Ausnahme steht nach der Regel");
});
