// services-page.test.mjs — die Seite «Running services» (services.html mit assets/services-ui.js) richtet sich nach dem,
// was die Schnittstelle dem Konto antwortet (dritte Runde, 2026-12-27, Punkt S11). Die vier Arten von Prüfungen, die
// vom Server aus verbinden, standen fest in der Seite und wurden jedem Konto angeboten; seit sie vorerst nur dem Team
// offenstehen, hätte ein gewöhnliches Konto ein Formular gesehen, dessen Absenden mit 403 endet, und in seiner Liste
// ein altes Ergebnis, das niemand mehr prüft.
// Das Skript läuft hier ohne Browser (page-stand-in.mjs); das Formular entsteht dafür aus dem echten services.html.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { page } from "./page-stand-in.mjs";
import { parse, decode } from "../../i18n-html.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const HTML = readFileSync(join(ROOT, "services.html"), "utf8");
// Das Fenster «Add a service», wie es in services.html steht, als Baum für den Seiten-Ersatz. Dazu das wenige, was
// ein Browser an diesen Elementen von selbst kann und der Ersatz nicht: der Wert einer Auswahl, Öffnen und
// Schliessen des Fensters, «davor einfügen».
export function formFromPage(body, make) {
  const find = (n) => { if (n.t === "el" && n.attrs.id && n.attrs.id.value === "svc-add") return n; for (const k of n.kids || []) { const hit = find(k); if (hit) return hit; } return null; };
  const build = (n) => {
    const e = make(n.name, Object.fromEntries(Object.entries(n.attrs).map(([k, a]) => [k, a.value])));
    if ("hidden" in n.attrs) e.hidden = true;
    if ("selected" in n.attrs) e.selected = true;
    for (const k of n.kids) { if (k.t === "el") e.appendChild(build(k)); else if (k.t === "text") { const t = make("#text"); t._text = decode(HTML.slice(k.s, k.e)); e.appendChild(t); } }
    const valueOf = (o) => o.value || o.getAttribute("value") || "";
    if (n.name === "select") Object.defineProperty(e, "value", { get() { const os = e.querySelectorAll("option"); const on = os.find((o) => o.selected) || os[0]; return on ? valueOf(on) : ""; }, set(v) { for (const o of e.querySelectorAll("option")) o.selected = valueOf(o) === v; } });
    return e;
  };
  const dlg = build(find(parse(HTML)));
  dlg.showModal = () => { dlg.open = true; }; dlg.close = () => { dlg.open = false; };
  const actions = dlg.querySelector(".actions"); actions.before = (n) => actions.parentNode.insertBefore(n, actions);
  body.appendChild(dlg);
}

const KEY = "entrosana-app:token", LATER = new Date(Date.now() + 30 * 86400e3).toISOString();
const signedIn = { [KEY]: JSON.stringify({ token: "tok", expires: LATER, id: 3 }) };
const LISTS = { groups: ["Public", "LAN and tailnet", "Data", "Jobs"], places: ["via tunnel", "cloudflared", "LAN", "tailnet", "container only", "oneshot", "cloud", "on site"], intervals: [5, 15, 60, 240, 1440], max: 30 };
const item = (more) => ({ id: 1, name: "dienst", what: "", group: "Public", place: "via tunnel", kind: "url", interval: 60, target_hint: "https://dienst.example.org", state: "ok", status: "200 · 12 ms", checked: "2026-12-20T10:00:00.000Z", ms: 12, beat: null, created: "2026-12-01T10:00:00.000Z", paused: false, ...more });
const TEAM_FORM = "Checks that connect from our server are for the team at present. A heartbeat works for every account: your service calls the address shown here.";
const TEAM_ROW = "Not checked at present: checks that connect from our server are for the team.";
const TEAM_INFO = "At present the first way, a check that connects from our server, is for the platform's team. The second, the heartbeat, works for every account.";
// Die Seite mit der Antwort der Schnittstelle; sent sammelt, was das Formular abschickt.
const open = async (answer, sent = []) => {
  const p = await page({ script: "assets/services-ui.js", hosts: ["svc-ui"], prepare: formFromPage, store: answer ? signedIn : {}, api: {
    "GET /api/me/services": () => [200, answer], "POST /api/me/services": (r) => { sent.push(r.body); return [200, { ok: true, item: item({ id: 9, kind: "webhook", name: r.body.name, state: "wait", status: "waiting for the first heartbeat" }), hook_url: "https://entrosana.app/api/hooks/abcdefghijklmnopqrstuv" }]; } } });
  const dlg = p.body.querySelector("#svc-add");
  return { p, dlg, kinds: () => dlg.querySelectorAll("#svc-kind option").map((o) => o.getAttribute("value")), hub: () => dlg.querySelector("#svc-dir [data-dir='hub']"),
    dir: () => dlg.querySelector("#svc-dir .is-on").getAttribute("data-dir"), note: () => dlg.querySelectorAll(".svc__team").map((n) => n.textContent),
    add: () => p.withText(/^\+ Add a service$/, "button")[0].click() };
};

test("seite: ein konto, dem prüfungen vom server aus nicht offenstehen, bekommt nur das lebenszeichen angeboten, mit einem satz dazu", async () => {
  const sent = [];
  const v = await open({ items: [item({ id: 1, name: "von früher", state: "wait", status: "not checked at present", paused: true }), item({ id: 2, name: "sicherung", kind: "webhook", target_hint: null, state: "ok", status: "heartbeat 12 min ago", beat: "2026-12-27T08:00:00.000Z" })],
    team: false, machine: null, kinds: ["webhook"], outbound: false, ...LISTS }, sent);
  assert.deepEqual(v.p.errors, []); assert.deepEqual(v.p.unanswered, []);
  // Das Formular: keine Art zur Wahl, die Richtung «The platform checks my service» ist weg, darunter der eine Satz.
  assert.deepEqual(v.kinds(), []);
  assert.deepEqual([v.hub().hidden, v.hub().style.display, v.dir(), v.note()], [true, "none", "mine", [TEAM_FORM]]);
  v.add();
  assert.deepEqual([v.dlg.open, v.dir(), v.dlg.querySelector("#svc-kind-field").hidden, v.note()], [true, "mine", true, [TEAM_FORM]]);
  v.dlg.querySelector("#svc-name").value = "nachtlauf"; v.dlg.querySelector("[data-act='svc-save']").click(); await v.p.settle();
  assert.deepEqual(sent.map((b) => [b.name, b.check]), [["nachtlauf", "webhook:"]]);
  assert.match(v.p.text(), /The secret address for «nachtlauf»/);
  // Die Liste: der Eintrag von früher zeigt den Satz statt eines Ergebnisses und hat keinen «check now»; das Lebenszeichen ist, wie es war.
  const rows = v.p.all((n) => n.tag === "tr" && n.querySelector(".svc__n")).map((tr) => [tr.querySelector(".svc__n").textContent, tr.querySelector(".svc__s").textContent, tr.querySelectorAll("button").map((b) => b.textContent)]);
  assert.deepEqual(rows, [["von früherhttps://dienst.example.org", TEAM_ROW, ["remove"]], ["sicherung", "heartbeat 12 min agolast 2026-12-27 08:00", ["new address", "remove"]]]);
  assert.doesNotMatch(v.p.text(), /checked 2026-12-20|200 · 12 ms/);
  // Die Erklärung hinter dem (i) sagt es auch, und nennt die Schritte zur Wahl der Richtung nicht.
  const info = v.p.body.querySelector(".svc__infodlg").textContent;
  assert.ok(info.includes(TEAM_INFO)); assert.doesNotMatch(info, /Choose the direction|If the platform checks it/); assert.match(info, /If it reports to the platform:/);
});

test("seite: dem team, und jedem konto, dem die antwort es nennt, steht jede art zur wahl", async () => {
  // Team: alle vier Arten, die Richtung, kein Satz; der Eintrag zeigt sein Ergebnis und «check now».
  let v = await open({ items: [item({})], team: true, machine: null, kinds: ["url", "mcp", "tcp", "tls", "webhook"], outbound: true, ...LISTS });
  assert.deepEqual(v.p.errors, []);
  assert.deepEqual([v.kinds(), v.hub().hidden, v.dir(), v.note()], [["url", "mcp", "tcp", "tls"], false, "hub", []]);
  v.add(); assert.deepEqual([v.dlg.open, v.dir(), v.dlg.querySelector("#svc-kind-field").hidden, v.dlg.querySelector("#svc-kind").value], [true, "hub", false, "url"]);
  assert.match(v.p.text(), /200 · 12 mschecked 2026-12-20 10:00/); assert.equal(v.p.withText(/^check now$/, "button").length, 1);
  const info = v.p.body.querySelector(".svc__infodlg").textContent;
  assert.ok(!info.includes(TEAM_INFO)); assert.match(info, /Choose the direction/);
  // Nennt die Antwort nur einen Teil der Arten, steht nur dieser Teil zur Wahl.
  v = await open({ items: [], team: false, machine: null, kinds: ["tls", "url", "webhook"], outbound: true, ...LISTS });
  assert.deepEqual([v.kinds(), v.hub().hidden, v.note()], [["url", "tls"], false, []]);
  // Eine Antwort ohne das Feld outbound (die Seite trifft einen älteren Dienst): wie bisher alles.
  v = await open({ items: [item({ paused: undefined })], team: false, machine: null, kinds: ["url", "mcp", "tcp", "tls", "webhook"], ...LISTS });
  assert.deepEqual([v.kinds(), v.hub().hidden, v.note()], [["url", "mcp", "tcp", "tls"], false, []]); assert.equal(v.p.withText(/^check now$/, "button").length, 1);
});

test("seite: ohne konto sagt die erklärung, wem prüfungen vom server aus offenstehen", async () => {
  const v = await open(null);
  assert.deepEqual(v.p.errors, []); assert.deepEqual(v.p.calls, []);
  assert.ok(v.p.text().includes(TEAM_INFO)); assert.match(v.p.text(), /Choose the direction/);
});
