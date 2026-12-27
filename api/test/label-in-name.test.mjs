// label-in-name.test.mjs — der Name eines Bedienelements enthält, was sichtbar auf ihm geschrieben steht (WCAG 2.5.3;
// vierte Runde nach der dritten Prüfung vom 2026-12-27, N5: «label-content-name-mismatch» auf fast jeder Seite).
// Wer mit der Stimme bedient, sagt, was er liest. Trägt ein Knopf einen eigenen Namen (aria-label), in dem das Gelesene
// nicht vorkommt, findet die Sprachsteuerung ihn nicht. Gezählt wird jeder Text, der auf dem Element steht, auch einer
// unter aria-hidden; in Wörter zerlegt muss er am Stück im Namen stehen (so prüft es axe). Drei Stellen:
//  - der Suchknopf im Kopf: geschrieben stand «Search ⌘K», der Name ist «Search the platform». Der Hinweis auf das
//    Kürzel ist Schmuck (das Kürzel steht in aria-keyshortcuts): er steht jetzt als Attribut am <kbd> und wird vom
//    Stylesheet gezeichnet.
//  - die Verknüpfung zum Konto, angemeldet: geschrieben stand «B Bruno Privat» (der Anfangsbuchstabe im Kreis), in der
//    Leiste dazu die Zeile darunter; der Name war «Your account: Bruno Privat». Der Buchstabe wird jetzt gezeichnet wie
//    der Hinweis oben, und in der Leiste nennt der Name auch die Zeile darunter. Ebenso auf der Landeseite.
//  - die Verknüpfung zum Modul auf der Landeseite: ihr Name war «The module Value System», geschrieben steht die
//    Bildunterschrift. Jetzt ist ihr Name, was sie zeigt: die Beschreibung des Bildes und die Unterschrift.
// Die Skripte laufen im Seitenersatz (page-stand-in.mjs); die Seiten und das Stylesheet werden als Text gelesen.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { page } from "./page-stand-in.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
// Wörter, wie die Regel sie bildet: Klammern samt Inhalt fallen weg, was kein Buchstabe und keine Ziffer ist, trennt.
const words = (s) => String(s).normalize("NFKD").replace(/\([^()]*\)/g, " ").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim().split(/\s+/).filter(Boolean);
const within = (name, written) => { const n = words(name), w = words(written); if (!w.length) return true; for (let i = 0; i + w.length <= n.length; i++) if (w.every((x, j) => x === n[i + j])) return true; return false; };
// Was auf einem Element des Seitenersatzes geschrieben steht: der Text all seiner Kinder, aria-hidden hin oder her.
const writtenOn = (n) => (n.children.length ? n.children.map(writtenOn).join(" ") : n.textContent);
const CSS = readFileSync(join(ROOT, "assets", "app.css"), "utf8");

test("kopf: auf dem suchknopf jeder seite steht geschrieben nur, was auch in seinem namen steht; der hinweis auf das kürzel wird gezeichnet", () => {
  let seen = 0;
  for (const f of readdirSync(ROOT).filter((x) => x.endsWith(".html"))) {
    const html = readFileSync(join(ROOT, f), "utf8"), m = /<button\b[^>]*\bdata-search\b[^>]*>([\s\S]*?)<\/button>/.exec(html);
    if (!m) continue; seen++;
    const name = (/aria-label="([^"]*)"/.exec(m[0]) || [])[1]; assert.equal(name, "Search the platform", f);
    assert.match(m[0], /aria-keyshortcuts="Meta\+K Control\+K"/, f + ": das Kürzel steht nicht mehr am Knopf");
    const written = m[1].replace(/<[^>]+>/g, " ");
    assert.ok(within(name, written), `${f}: auf dem Suchknopf steht «${written.replace(/\s+/g, " ").trim()}» geschrieben, sein Name ist «${name}»`);
    assert.match(m[1], /<span class="search__g" aria-hidden="true">/, f);
    if (f === "start.html") continue;   // die Landeseite hat den runden Knopf nur mit dem Zeichen
    assert.deepEqual(words(written), ["search"], f);
    assert.match(m[1], /<kbd aria-hidden="true" data-kbd="⌘K"><\/kbd>/, f + ": der Hinweis auf das Kürzel steht als Text im Knopf");
  }
  assert.equal(seen, 17, "Seiten mit einem Suchknopf: " + seen);
  // Gezeichnet wird der Hinweis vom Stylesheet, und das Skript der Suche schreibt ihn als Attribut, nicht als Text.
  assert.match(CSS, /\.search kbd::before\s*\{\s*content:\s*attr\(data-kbd\)/, "das Stylesheet zeichnet den Hinweis nicht");
  const search = readFileSync(join(ROOT, "assets", "search.js"), "utf8");
  assert.match(search, /querySelectorAll\("\[data-search\] kbd"\)[^\n]*setAttribute\("data-kbd"/); assert.doesNotMatch(search, /k\.textContent = apple/);
});

test("kopf und leiste: auf der verknüpfung zum konto steht geschrieben nur, was auch in ihrem namen steht", async () => {
  const app = readFileSync(join(ROOT, "assets", "app.js"), "utf8"), at = app.indexOf("/* Konto in der Leiste");
  assert.ok(at > 0, "der Block «Konto in der Leiste» in assets/app.js ist nicht zu finden");
  const draw = (store) => page({ script: { name: "assets/app.js (Konto in der Leiste)", text: app.slice(at) }, store,
    prepare: (body, make) => { for (const where of ["top__acct", "rail__account"]) { const box = body.appendChild(make("div", { class: where })), a = box.appendChild(make("a", { class: "rail__acct", href: "/me" }));
      const av = a.appendChild(make("span", { class: "rail__avatar" })); av.textContent = "?"; const two = a.appendChild(make("span")); for (const c of ["rail__acctname", "rail__acctsub"]) two.appendChild(make("span", { class: c })); } } });
  const both = (p) => p.all((n) => n.tag === "a" && /\brail__acct\b/.test(n.className));
  const signedIn = (extra) => ({ "entrosana-app:token": JSON.stringify({ token: "t", expires: "2999-01-01T00:00:00.000Z", id: 3, email: "bruno.privat@example.org", name: "Bruno Privat", standing: "collector", ...extra }) });
  let p = await draw(signedIn()); assert.deepEqual(p.errors, []);
  let [top, rail] = both(p);
  for (const a of [top, rail]) { const av = a.querySelector(".rail__avatar");
    assert.equal(av.textContent, "", "der Anfangsbuchstabe steht als Text im Kreis und zählt zu dem, was auf der Verknüpfung geschrieben steht"); assert.equal(av.getAttribute("data-initial"), "B"); assert.equal(av.getAttribute("aria-hidden"), "true"); }
  // Oben im Kopf ist die Zeile unter dem Namen nicht zu sehen (CSS: .top__acct .rail__acctsub), in der Leiste schon.
  assert.equal(top.getAttribute("aria-label"), "Your account: Bruno Privat"); assert.ok(within(top.getAttribute("aria-label"), "Bruno Privat"));
  assert.equal(writtenOn(rail).replace(/\s+/g, " ").trim(), "Bruno Privat collector · bruno.privat@example.org");
  assert.ok(within(rail.getAttribute("aria-label"), writtenOn(rail)), `in der Leiste steht «${writtenOn(rail).replace(/\s+/g, " ").trim()}» geschrieben, der Name ist «${rail.getAttribute("aria-label")}»`);
  assert.equal(rail.getAttribute("aria-label"), "Your account: Bruno Privat, collector · bruno.privat@example.org");
  // Ein Konto ohne Namen zeigt die Adresse; die Zeile darunter nennt dann nur den Stand.
  p = await draw({ "entrosana-app:token": JSON.stringify({ token: "t", expires: "2999-01-01T00:00:00.000Z", id: 4, email: "nemo@example.org", name: null, standing: "collector" }) }); [top, rail] = both(p);
  assert.equal(top.getAttribute("aria-label"), "Your account: nemo@example.org"); assert.ok(within(rail.getAttribute("aria-label"), writtenOn(rail)), `«${writtenOn(rail)}» steht nicht in «${rail.getAttribute("aria-label")}»`);
  // Mit einem Bild steht im Kreis das Bild; lädt es nicht, wird der Buchstabe gezeichnet, nicht geschrieben.
  p = await draw(signedIn({ avatar: "0123456789abcdef0123456789abcdef" })); [top] = both(p);
  const av = top.querySelector(".rail__avatar"), img = av.querySelector("img"); assert.ok(img); assert.equal(av.getAttribute("data-initial"), null); assert.equal(img.alt, "");
  img.fire("error"); assert.equal(av.querySelector("img"), null); assert.equal(av.textContent, ""); assert.equal(av.getAttribute("data-initial"), "B");
  // Niemand angemeldet: das Fragezeichen steht im Kreis, und kein Buchstabe von vorher wird mehr gezeichnet.
  p = await draw({}); [top, rail] = both(p);
  for (const a of [top, rail]) { assert.equal(a.querySelector(".rail__avatar").textContent, "?"); assert.equal(a.querySelector(".rail__avatar").getAttribute("data-initial"), null); assert.equal(a.getAttribute("aria-label"), "Sign in or register"); }
  assert.match(CSS, /\.rail__avatar\[data-initial\]::before\s*\{\s*content:\s*attr\(data-initial\)/, "das Stylesheet zeichnet den Anfangsbuchstaben nicht");
});

test("landeseite: die verknüpfung zum konto und die zum modul heissen, wie sie aussehen", async () => {
  const theme = readFileSync(join(ROOT, "assets", "theme.js"), "utf8"), from = theme.indexOf("// Anmeldeknopf im Kopf der Landeseite");
  assert.ok(from > 0, "der Block «Anmeldeknopf im Kopf der Landeseite» in assets/theme.js ist nicht zu finden");
  const p = await page({ script: { name: "assets/theme.js (Anmeldeknopf)", text: theme.slice(from) }, ready: true,
    store: { "entrosana-app:token": JSON.stringify({ token: "t", expires: "2999-01-01T00:00:00.000Z", id: 3, email: "bruno.privat@example.org", name: "Bruno Privat", standing: "collector" }) },
    prepare: (body, make) => { body.appendChild(make("a", { "data-acct": "", href: "/me" })); } });
  assert.deepEqual(p.errors, []);
  const a = p.all((n) => n.tag === "a")[0], av = a.querySelector(".rail__avatar");
  assert.equal(av.textContent, "", "der Anfangsbuchstabe steht als Text im Kreis"); assert.equal(av.getAttribute("data-initial"), "B");
  assert.equal(a.getAttribute("aria-label"), "Your account: Bruno Privat"); assert.equal(writtenOn(a).trim(), "Bruno Privat"); assert.ok(within(a.getAttribute("aria-label"), writtenOn(a)));
  // Die Verknüpfung zum Modul: kein eigener Name mehr, also heisst sie, wie sie aussieht.
  const start = readFileSync(join(ROOT, "start.html"), "utf8"), link = /<a class="lp-stack"[^>]*>[\s\S]*?<\/a>/.exec(start);
  assert.ok(link, "die Verknüpfung .lp-stack fehlt auf der Landeseite");
  assert.doesNotMatch(link[0].split(">")[0], /aria-label/, "die Verknüpfung trägt einen Namen, in dem ihre Bildunterschrift nicht vorkommt");
  assert.match(link[0], /<img class="lp-stack__s lp-stack__s--front"[^>]*\balt="A slide from the module Value System:[^"]+"/, "das vordere Bild hat keine Beschreibung mehr");
  assert.match(link[0], /<span class="lp-stack__cap"[^>]*>From the module «Value System»/);
  assert.equal((link[0].match(/\balt=""/g) || []).length, 2, "die zwei Bilder dahinter sind Schmuck und bleiben ohne Beschreibung");
});
