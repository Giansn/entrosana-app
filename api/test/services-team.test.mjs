// services-team.test.mjs — Prüfungen, die vom Server aus verbinden (url:, mcp:, tcp:, tls:), stehen vorerst dem Team
// allein offen (dritte Runde, 2026-12-27, Punkt S11; Entscheid des Eigentümers, nachdem dieser Teil zweimal durch die
// unabhängige Prüfung gefallen war). Team heisst: Eigentümer oder Prüfende. SVC_OUTBOUND=all öffnet sie jedem Konto,
// ohne Angabe gilt «team». Das Lebenszeichen (webhook:) verbindet nicht vom Server aus und bleibt für jedes Konto.
// Durch den echten Dienst; gestellte Gegenstellen auf 127.0.0.1 und ein Nameserver für Tests, kein Netz.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:net";
import * as svc from "../services.mjs";
import { dnsStandIn } from "./dns-stand-in.mjs";
import { api } from "./services-api.mjs";

const TEAM_ONLY = { error: "checks that connect from our server are for the team at present; a heartbeat works for every account" };
const KINDS = ["url", "mcp", "tcp", "tls", "webhook"];
const listen = (srv) => new Promise((r) => srv.listen(0, "127.0.0.1", () => r(srv.address().port)));
// Eine Gegenstelle, die mit 204 antwortet und ihre Verbindungen zählt.
const answering = () => { const seen = [], srv = createServer((c) => { seen.push(Date.now()); c.on("error", () => {}); c.once("data", () => c.end("HTTP/1.1 204 No Content\r\nConnection: close\r\n\r\n")); }); return { srv, seen }; };
// Konten und Einträge wie auf der Plattform: ein Eigentümer, eine Prüfende, ein gewöhnliches Konto mit einem Eintrag
// von früher (geprüft, «ok») und einem Lebenszeichen.
const people = (port) => ({ account, service }) => {
  const owner = account("eigentum@example.org", "owner"), reviewer = account("pruefung@example.org", "reviewer"), user = account("nutzerin@example.org");
  return { owner, reviewer, user, old: service(user, "url", `http://127.0.0.1:${port}/alt`, { name: "von früher", state: "ok", status: "204 · 12 ms" }),
    beat: service(user, "webhook", null, { name: "sicherung" }), mine: service(owner, "url", `http://127.0.0.1:${port}/eigen`, { name: "eigener" }) };
};
const list = async (s, who) => { const r = await s.call(who, "GET", "/api/me/services"); return { s: r.s, kinds: r.j.kinds, outbound: r.j.outbound, items: Object.fromEntries((r.j.items || []).map((i) => [i.name, [i.state, i.status, i.paused]])) }; };

test("dienst: prüfungen vom server aus stehen nur dem team offen, auf allen drei wegen; das lebenszeichen jedem konto", async () => {
  const a = answering(); let dns = null, s = null;
  try {
    const port = await listen(a.srv);
    dns = await dnsStandIn((name, family) => family === 4 ? ["10.0.0.7"] : []);          // jeder Name zeigt nach innen: nichts verlässt die Maschine
    s = await api({ env: { SVC_DNS: dns.server }, prepare: people(port) });
    // Anlegen: jede Art, die vom Server aus verbindet, auch falsch geschrieben, bekommt 403; ein Lebenszeichen 200.
    const made = {};
    for (const check of ["url:https://dienst.test/", "mcp:https://dienst.test/mcp", "tcp:dienst.test:443", "tls:dienst.test", `url:http://127.0.0.1:${port}/`, "url:kein ziel", "tcp:ohne-port"]) {
      const r = await s.call(s.user, "POST", "/api/me/services", { name: "neu", check }); made[check] = [r.s, r.j.error];
    }
    assert.deepEqual(made, Object.fromEntries(Object.keys(made).map((check) => [check, [403, TEAM_ONLY.error]])));
    const beat = await s.call(s.user, "POST", "/api/me/services", { name: "nachtlauf", check: "webhook:" });
    assert.equal(beat.s, 200); assert.match(beat.j.hook_url, /\/api\/hooks\/[\w-]{20,}$/); assert.equal(beat.j.item.paused, false);
    assert.equal((await s.call(s.user, "POST", "/api/me/services", { name: "neu", check: "ftp:x" })).s, 400);            // keine Art, die es gibt
    // Ändern und «check now» an einem Eintrag von früher: 403. Entfernen darf das Konto ihn.
    assert.deepEqual(await s.call(s.user, "PATCH", `/api/me/services/${s.old}`, { name: "umbenannt" }), { s: 403, j: TEAM_ONLY });
    assert.deepEqual(await s.call(s.user, "POST", `/api/me/services/${s.old}/check`), { s: 403, j: TEAM_ONLY });
    // Für all das ging nichts hinaus: keine Frage an den Nameserver, keine Verbindung.
    assert.deepEqual([dns.asked, a.seen.length], [[], 0]);
    // Die Liste nennt nur, was das Konto anlegen darf, und zeigt den alten Eintrag als ruhend, nicht mit seinem alten Ergebnis.
    assert.deepEqual(await list(s, s.user), { s: 200, kinds: ["webhook"], outbound: false,
      items: { "von früher": ["wait", "not checked at present", true], sicherung: ["wait", "waiting for the first heartbeat", false], nachtlauf: ["wait", "waiting for the first heartbeat", false] } });
    // Das Lebenszeichen bleibt, wie es war: ändern, die Adresse erneuern, melden.
    assert.equal((await s.call(s.user, "PATCH", `/api/me/services/${s.beat}`, { name: "sicherung" })).s, 200);
    assert.equal((await s.call(s.user, "POST", `/api/me/services/${s.beat}/rotate`)).s, 200);
    assert.equal((await s.call(null, "GET", new URL(beat.j.hook_url).pathname)).s, 200);
    // Auch die Liste des Teams (alle Einträge aller Konten) zeigt ihn als ruhend, die Einträge des Teams nicht.
    const all = await s.call(s.owner, "GET", "/api/services");
    assert.deepEqual(Object.fromEntries(all.j.items.filter((i) => i.kind !== "webhook").map((i) => [i.name, [i.state, i.paused]])), { "von früher": ["wait", true], eigener: ["wait", false] });
    assert.equal((await s.call(s.user, "DELETE", `/api/me/services/${s.old}`)).s, 200);
    // Das Team darf: die Prüfende kommt bis zum Zielschutz (der Name zeigt nach innen, und sie ist nicht Eigentümerin) ...
    assert.deepEqual(await s.call(s.reviewer, "POST", "/api/me/services", { name: "neu", check: "tcp:dienst.test:443" }), { s: 400, j: { error: "the name points into a private network" } });
    assert.deepEqual(dns.asked.slice().sort(), ["dienst.test/4", "dienst.test/6"]);
    assert.deepEqual([(await list(s, s.reviewer)).kinds, (await list(s, s.reviewer)).outbound], [KINDS, true]);
    // ... und der Eigentümer prüft wie bisher, auch seine Gegenstelle auf 127.0.0.1.
    const mine = await s.call(s.owner, "POST", `/api/me/services/${s.mine}/check`);
    assert.deepEqual([mine.s, mine.j.item.state, mine.j.item.paused, a.seen.length], [200, "ok", false, 1]);
    const added = await s.call(s.owner, "POST", "/api/me/services", { name: "dazu", check: `tcp:127.0.0.1:${port}` });
    assert.deepEqual([added.s, added.j.item.state], [200, "ok"]);
    assert.deepEqual([(await list(s, s.owner)).kinds, (await list(s, s.owner)).outbound], [KINDS, true]);
    assert.equal(s.said(), "");                                                                       // keine Angabe: keine Zeile
  } finally { a.srv.close(); if (s) await s.stop(); if (dns) await dns.close(); }
});

test("dienst: SVC_OUTBOUND=all öffnet die prüfungen vom server aus für jedes konto, und der zielschutz gilt weiter", async () => {
  const a = answering(); let dns = null, s = null;
  try {
    const port = await listen(a.srv);
    dns = await dnsStandIn((name, family) => family === 4 ? ["10.0.0.7"] : []);
    s = await api({ env: { SVC_DNS: dns.server, SVC_OUTBOUND: "all" }, prepare: people(port) });
    // Das gewöhnliche Konto kommt jetzt bis zum Zielschutz, und der weist ab, was nach innen zeigt.
    assert.deepEqual(await s.call(s.user, "POST", "/api/me/services", { name: "neu", check: "tcp:dienst.test:443" }), { s: 400, j: { error: "the name points into a private network" } });
    assert.deepEqual(dns.asked.slice().sort(), ["dienst.test/4", "dienst.test/6"]);
    const now = await s.call(s.user, "POST", `/api/me/services/${s.old}/check`);
    assert.deepEqual([now.s, now.j.item.state, now.j.item.status, now.j.item.paused], [200, "off", "private address: only the owner may watch it from here", false]);
    assert.equal((await s.call(s.user, "PATCH", `/api/me/services/${s.old}`, { name: "von früher" })).s, 200);
    assert.equal(a.seen.length, 0);
    const mine = await list(s, s.user);
    assert.deepEqual([mine.kinds, mine.outbound, mine.items["von früher"]], [KINDS, true, ["off", "private address: only the owner may watch it from here", false]]);
  } finally { a.srv.close(); if (s) await s.stop(); if (dns) await dns.close(); }
});

test("dienst: nur das wort «all» öffnet; jede andere angabe lässt die prüfungen beim team und wird genannt", async () => {
  const lines = [], rule = (value) => svc.outboundForAll(value, (line) => lines.push(line));
  assert.deepEqual([rule("all"), rule(" all "), rule(undefined), rule(""), rule("team"), lines], [true, true, false, false, false, []]);
  for (const other of ["ALL", "All", "alle", "1", "true", "yes", "everyone", "all,team", "*"]) {
    lines.length = 0; assert.equal(rule(other), false, other);
    assert.deepEqual(lines, [`SVC_OUTBOUND: ${JSON.stringify(other)} is neither "all" nor "team"; checks that connect from the server stay with the team`]);
  }
  // Im Dienst: mit einer solchen Angabe startet er, sagt es in einer Zeile, und bleibt zu.
  let s = null;
  try {
    s = await api({ env: { SVC_OUTBOUND: "ALL" }, prepare: ({ account }) => ({ user: account("nutzerin@example.org") }) });
    assert.deepEqual(await s.call(s.user, "POST", "/api/me/services", { name: "neu", check: "tcp:192.0.2.1:9" }), { s: 403, j: TEAM_ONLY });
    assert.equal(s.said().trim(), 'SVC_OUTBOUND: "ALL" is neither "all" nor "team"; checks that connect from the server stay with the team');
  } finally { if (s) await s.stop(); }
  // parseCheck nennt die Art auch bei einem Fehler, damit die Frage «darf dieses Konto das» vor der Schreibweise kommt.
  assert.deepEqual([svc.parseCheck("url:kein ziel").kind, svc.parseCheck("tcp:x").kind, svc.parseCheck("tls:a b").kind, svc.parseCheck("ftp:x").kind], ["url", "tcp", "tls", undefined]);
});
