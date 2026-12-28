// services-form.mjs — das Fenster «Add a service» aus dem echten services.html, für den Seitenersatz (page-stand-in.mjs). Kein Test.
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { parse, decode } from "../../i18n-html.mjs";

const HTML = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "..", "services.html"), "utf8");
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
