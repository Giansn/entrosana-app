// own-process.mjs — Prüfungen in einem eigenen Prozess fahren und messen (2026-12-27, dritte Runde). Speicher und
// Rechenzeit einer Prüfung lassen sich im Prozess des Tests nicht sauber lesen: dort läuft auch die gestellte
// Gegenstelle, und der Höchststand an Speicher gehört allen Tests der Datei zusammen. Hier läuft nur die Seite, die
// prüft, wie im Dienst; die Gegenstelle bleibt beim Test.
// apart(spec) startet diese Datei als Programm und liefert, was sie meldet:
//   results   je Prüfung «state · status», Millisekunden als «N ms»
//   cpu_ms    Rechenzeit des Prozesses für die Prüfungen (user und system)
//   peak_mb   Höchststand an Speicher des Prozesses (maxRSS)
//   kept_mb   nur mit spec.held: um wie viel der Heap nach einer vollen Speicherbereinigung grösser ist als vor den
//             Prüfungen, in dem Augenblick, in dem die Gegenstelle alle Prüfungen festhält
// spec: { checks: [{ kind, target }], timeout, held } — held ist die Adresse einer Gegenstelle, die unter /held sagt,
// wie viele Anfragen sie gerade festhält, und sie unter /release loslässt. Die Prüfungen laufen wie für den
// Eigentümer (owner), denn die Gegenstellen stehen auf 127.0.0.1.
// program(source, env) fährt daneben ein beliebiges kleines Programm in einem eigenen Prozess.
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const SELF = fileURLToPath(import.meta.url);
const MB = 1024 * 1024;

export function apart(spec) {
  return new Promise((done, fail) => {
    const child = spawn(process.execPath, ["--no-warnings", "--expose-gc", SELF, JSON.stringify(spec)], { stdio: ["ignore", "pipe", "pipe"] });
    let out = "", err = ""; child.stdout.on("data", (d) => { out += d; }); child.stderr.on("data", (d) => { err += d; });
    child.on("close", (code) => { try { if (code !== 0) throw new Error("exit " + code); done(JSON.parse(out)); } catch (e) { fail(new Error("own-process: " + e.message + " " + err.trim().slice(0, 300))); } });
  });
}

// Ein Programm (der Text eines Moduls) in einem eigenen Prozess: wie er endete und was er ausgab. Für alles, was den
// Prozess beenden kann, und für Einstellungen, die nur beim Start gelesen werden (env).
export function program(source, env = {}) {
  return new Promise((done) => {
    const child = spawn(process.execPath, ["--no-warnings", "--input-type=module", "-e", source], { stdio: ["ignore", "pipe", "pipe"], env: { ...process.env, ...env } });
    let out = "", err = ""; child.stdout.on("data", (d) => { out += d; }); child.stderr.on("data", (d) => { err += d; });
    child.on("close", (code, signal) => done({ code, signal, out: out.trim(), err: err.trim() }));
  });
}

if (process.argv[1] === SELF) {
  const { runCheck } = await import("../services.mjs");
  const spec = JSON.parse(process.argv[2]), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  if (spec.held) await fetch(spec.held + "/held");                       // fetch einmal benutzt, bevor gemessen wird
  globalThis.gc(); const heap = process.memoryUsage().heapUsed, cpu = process.cpuUsage();
  const running = spec.checks.map((c) => runCheck(c, { owner: true, timeout: spec.timeout || 8000 }));
  let kept = null;
  if (spec.held) {
    for (let i = 0; i < 500 && Number(await (await fetch(spec.held + "/held")).text()) < spec.checks.length; i++) await sleep(20);
    globalThis.gc(); kept = (process.memoryUsage().heapUsed - heap) / MB;
    await fetch(spec.held + "/release");
  }
  const results = (await Promise.all(running)).map((r) => r.state + " · " + String(r.status).replace(/\d+ ms/g, "N ms"));
  const used = process.cpuUsage(cpu);
  console.log(JSON.stringify({ results, cpu_ms: Math.round((used.user + used.system) / 1000), peak_mb: Math.round(process.resourceUsage().maxRSS / 1024), kept_mb: kept == null ? null : Math.round(kept * 10) / 10 }));
  process.exit(0);
}
