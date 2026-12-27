#!/usr/bin/env node
// menu.mjs — die Leiste steht an einer Stelle, in modules.html, und kommt von dort auf jede andere Seite (2026-12-27).
//
//   node tools/menu.mjs           schreibt sie in die Seiten, deren Leiste abweicht, und nennt sie
//   node tools/menu.mjs --check   schreibt nichts, nennt die Seiten nur und endet mit 1, wenn es welche gibt
//
// Zwei Dinge behält jede Seite für sich: welcher Eintrag der aktive ist, und ihr «+» neben «Projects» (auf /project ein
// Knopf, sonst ein Link). Was ausserhalb der Leiste steht, bleibt unberührt; Leerzeilen zählen nicht als Abweichung.
// Ersetzt tools/build.py. Das schrieb sechs Seiten und assets/seeds.js aus Vorlagen vom August neu, samt der alten Leiste;
// gepflegt werden sie seit dem 2026-09-08 von Hand, ein Lauf hätte alles seither überschrieben.
import { readFileSync, readdirSync, realpathSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const SOURCE = "modules.html";
const MENU = /[ \t]*<aside class="rail seam">[\s\S]*?<\/aside>/;
const PLUS = /<(a|button) class="(?:iconbtn )?rail__plus"[\s\S]*?<\/\1>/;
const ACTIVE = /<a class="rail__item is-active" href="([^"]+)"/;
const noBlank = (s) => s.replace(/\n(?:[ \t]*\n)+/g, "\n");

// Die Seite mit der Leiste der Quelle, oder unverändert, wenn beide übereinstimmen.
export function withMenu(page, source) {
  const own = MENU.exec(page)[0], active = ACTIVE.exec(own), plus = PLUS.exec(own);
  let menu = MENU.exec(source)[0].replace(/ is-active/g, "").replace(/ aria-current="page"/g, "").replace(PLUS, (m) => plus ? plus[0] : m);
  if (active) {
    const entry = `<a class="rail__item" href="${active[1]}"`;
    if (!menu.includes(entry)) throw new Error(`der aktive Eintrag ${active[1]} steht nicht mehr in der Leiste von ${SOURCE}`);
    menu = menu.replace(entry, () => `<a class="rail__item is-active" href="${active[1]}" aria-current="page"`);
  }
  return noBlank(own) === noBlank(menu) ? page : page.replace(MENU, () => menu);
}

// Alle Seiten im Wurzelverzeichnis, die die Leiste tragen, mit dem Text, den sie haben sollten.
export function pages(root) {
  const read = (f) => readFileSync(join(root, f), "utf8"), source = read(SOURCE);
  return readdirSync(root).filter((f) => f.endsWith(".html") && MENU.test(read(f))).sort()
    .map((file) => { const now = read(file), want = withMenu(now, source); return { file, want, same: now === want }; });
}

// realpathSync: über eine symbolische Verknüpfung aufgerufen, täte das Werkzeug sonst nichts und meldete Erfolg.
if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = join(dirname(fileURLToPath(import.meta.url)), ".."), check = process.argv.includes("--check");
  const all = pages(root), off = all.filter((p) => !p.same);
  for (const p of off) { if (!check) writeFileSync(join(root, p.file), p.want); console.log(`${p.file}: ${check ? "weicht ab" : "Leiste ersetzt"}`); }
  console.log(`${all.length} Seiten mit der Leiste, ${off.length} ${check ? "weichen ab" : "ersetzt"}`);
  if (check && off.length) process.exitCode = 1;
}
