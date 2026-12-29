/* me.js — /me: das Konto. Anmelden über den Verweis per Mail (dieselbe Bestätigung
 * wie für Beiträge), Name setzen, Stand sehen, sich als Beitragende bewerben,
 * abmelden. Sammler registrieren sich frei; Beitragende und Beiträge werden
 * freigegeben (Entscheid des Eigentümers, 2026-09-08). Ohne Server bleibt der
 * Text ehrlich: was auf dem Gerät liegt, bleibt auf dem Gerät.
 * Texte über I18N.t (i18n, 2026-12-01); in profile() heissen t und I anders, dort I18N.t. */
(function () {
  "use strict";
  var I = window.I18N, t = I.t, tn = I.tn;
  var host = document.getElementById("me");
  if (!host) return;
  var q = new URLSearchParams(location.search), TOKEN_KEY = "entrosana-app:token", uid = 0;
  // Gezeichnet wird, sobald das Wörterbuch feststeht; für en sofort und synchron, wie vorher.
  I.ready(function () {
  var WORDS = { collector: t("me.standing.collector", "Collector"), contributor: t("me.standing.contributor", "Contributor"), reviewer: t("me.standing.reviewer", "Team"), owner: t("me.standing.owner", "Owner") };
  var ROLES = [["", "—"], ["teacher", t("me.role.teacher", "Teacher")], ["school-head", t("me.role.schoolHead", "School head")], ["student", t("me.role.student", "Student")], ["parent", t("me.role.parent", "Parent")], ["social-worker", t("me.role.socialWorker", "Social worker")], ["developer", t("me.role.developer", "Developer")], ["researcher", t("me.role.researcher", "Researcher")], ["other", t("me.role.other", "Other")]];
  // Sprachen der Welt (ISO 639-1 plus gsw) aus assets/languages.js: [Code, englischer Name, Eigenname].
  var LANGS = window.__languages || [["de", "German", "Deutsch"], ["en", "English", "English"], ["fr", "French", "Français"], ["it", "Italian", "Italiano"], ["es", "Spanish", "Español"]];
  // Sprachnamen in der Sprache der Oberfläche (Intl.DisplayNames, i18n); für en bleibt die englische Liste, der Name
  // in der Sprache selbst (dritte Stelle) bleibt immer.
  if (window.I18N && I18N.lang !== "en" && window.Intl && Intl.DisplayNames) try {
    var dn = new Intl.DisplayNames([I18N.locale || I18N.lang], { type: "language" });
    // Als Eintrag einer Liste gross: auf Spanisch heisst eine Sprache im Satz «alemán», in einer Liste «Alemán».
    LANGS = LANGS.map(function (l) { var n = null; try { n = dn.of(l[0]); } catch (e) {} return n && n !== l[0] ? [l[0], n.charAt(0).toUpperCase() + n.slice(1), l[2]] : l; });
  } catch (e) { /* ältere Browser: englische Namen */ }
  function langByCode(c) { for (var i = 0; i < LANGS.length; i++) if (LANGS[i][0] === c) return LANGS[i]; return null; }
  function langName(c) { var l = langByCode(c); return l ? (l[2] || l[1]) : c; }
  function langBoth(l) { return l[1] + (l[2] && l[2] !== l[1] ? " · " + l[2] : ""); }   // «German · Deutsch»: in der Sprache der Seite und in der eigenen
  // Sprachwähler: Tippen filtert, Pfeile und Enter wählen, Chips zeigen die Auswahl (Buchstabenleiste entfernt 2026-09-10).
  function langPicker(selected, max) {
    var sel = selected.slice(), hi = -1;
    var wrap = el("div", "langpick"), chips = el("div", "langpick__chips");
    var input = el("input"); input.type = "text"; input.autocomplete = "off"; input.placeholder = t("me.langs.placeholder", "Type a letter or a name…");
    input.setAttribute("role", "combobox"); input.setAttribute("aria-expanded", "false"); input.setAttribute("aria-autocomplete", "list");
    var list = el("div", "langpick__list"); list.setAttribute("role", "listbox"); list.hidden = true;
    // Die Liste der Treffer (vierte Runde, dritte Prüfung N5): sie hatte keinen Namen, das Feld nannte sie nicht, und
    // welchen Treffer die Pfeiltasten markieren, war nur zu sehen. Jetzt trägt sie die Worte, die über dem Feld stehen,
    // das Feld nennt sie (aria-controls) und den markierten Treffer (aria-activedescendant), und jeder Treffer sagt,
    // ob er markiert ist (aria-selected).
    list.id = "langpick-list-" + (++uid); list.setAttribute("aria-label", t("me.edit.langs", "Languages")); input.setAttribute("aria-controls", list.id);
    var plain = I18N.plain;   // «espanol» findet «Español» (2026-12-29)
    function starts(l, q) { return plain(l[1]).indexOf(q) === 0 || plain(l[2]).indexOf(q) === 0 || l[0] === q; }
    function contains(l, q) { return plain(l[1]).indexOf(q) >= 0 || plain(l[2]).indexOf(q) >= 0; }
    var pick = { el: wrap, input: input, value: function () { return sel.slice(); }, set: function (codes) { sel = codes.slice(); render(); }, changed: null };   // changed ruft, wer wissen will, dass sich die Auswahl geändert hat (K1)
    function render() {
      chips.textContent = "";
      sel.forEach(function (code) { var c = el("span", "chip langpick__chip", langName(code)); var x = el("button", "langpick__x", "×"); x.type = "button"; x.setAttribute("aria-label", t("me.langs.remove", "Remove {lang}", { lang: langName(code) })); x.addEventListener("click", function () { sel = sel.filter(function (k) { return k !== code; }); render(); input.focus(); }); c.appendChild(x); chips.appendChild(c); });
      if (!sel.length) chips.appendChild(el("span", "langpick__empty", t("me.langs.empty", "No language chosen yet.")));
      input.disabled = sel.length >= max; input.placeholder = input.disabled ? t("me.langs.max", "Up to {max} languages.", { max: max }) : t("me.langs.placeholder", "Type a letter or a name…");
      if (pick.changed) pick.changed();
    }
    function filter() {
      var q = plain(input.value.trim()); list.textContent = ""; hi = -1; input.removeAttribute("aria-activedescendant");
      if (!q) { list.hidden = true; input.setAttribute("aria-expanded", "false"); return; }
      var free = LANGS.filter(function (l) { return sel.indexOf(l[0]) < 0; });
      // Ein einzelner Buchstabe: nur englische Namen mit diesem Anfang, damit unter S nicht «Albanian · Shqip» steht.
      var m = q.length === 1 ? free.filter(function (l) { return plain(l[1]).indexOf(q) === 0; }) : free.filter(function (l) { return starts(l, q); });
      if (!m.length) m = free.filter(function (l) { return contains(l, q); });
      m.slice(0, q.length === 1 ? 60 : 12).forEach(function (l) { var b = el("button", "langpick__opt", langBoth(l)); b.type = "button"; b.setAttribute("role", "option"); b.id = list.id + "-" + l[0]; b.setAttribute("aria-selected", "false"); b.setAttribute("data-code", l[0]); b.addEventListener("click", function () { add(l[0]); }); list.appendChild(b); });
      // Eine listbox enthält nur Einträge: auch der Satz «kein Treffer» ist einer, einer, den man nicht wählen kann.
      if (!m.length) { var none = el("span", "langpick__none", t("me.langs.noMatch", "No language matches «{q}».", { q: input.value })); none.setAttribute("role", "option"); none.setAttribute("aria-disabled", "true"); none.setAttribute("aria-selected", "false"); list.appendChild(none); }
      list.hidden = false; input.setAttribute("aria-expanded", "true");
    }
    function add(code) { if (sel.indexOf(code) < 0 && sel.length < max) sel.push(code); input.value = ""; render(); filter(); if (!input.disabled) input.focus(); }
    function mark(opts) {
      for (var i = 0; i < opts.length; i++) { opts[i].classList.toggle("is-hi", i === hi); opts[i].setAttribute("aria-selected", String(i === hi)); }
      if (opts[hi]) { input.setAttribute("aria-activedescendant", opts[hi].id); opts[hi].scrollIntoView({ block: "nearest" }); } else input.removeAttribute("aria-activedescendant");
    }
    input.addEventListener("input", filter);
    input.addEventListener("keydown", function (e) {
      var opts = list.querySelectorAll(".langpick__opt");
      if (e.key === "ArrowDown") { e.preventDefault(); hi = Math.min(hi + 1, opts.length - 1); mark(opts); }
      else if (e.key === "ArrowUp") { e.preventDefault(); hi = Math.max(hi - 1, 0); mark(opts); }
      else if (e.key === "Enter") { e.preventDefault(); if (opts.length) add(opts[hi < 0 ? 0 : hi].getAttribute("data-code")); }
      else if (e.key === "Escape") { input.value = ""; filter(); }
      else if (e.key === "Backspace" && !input.value && sel.length) { sel.pop(); render(); }
    });
    wrap.appendChild(chips); wrap.appendChild(input); wrap.appendChild(list); render();
    return pick;
  }
  // Die eine Zeile, der Ort und die Biographie, je Sprache (030, 2026-12-28; Eigentümer: «make the profile able to include multiple languages»). Die drei Felder stehen einmal da;
  // gibt es mehr als eine Fassung, wählt ein Reiter je Sprache, welche sie zeigen. In welcher Sprache eine Fassung ist, sagt nur die Zeile darüber, bei einer wie bei fünf.
  //   V   die Fassungen, wie sie hier stehen: { lang, about, place, bio, was }; die erste gilt, wo eine andere oder einer ihrer Texte fehlt. lang "": noch nicht gesagt.
  //   S   die Fassungen, wie sie gespeichert sind; was zeigt darauf und ist null, solange eine Fassung neu ist.
  // Hinaus geht nur, was sich unterscheidet (body), je Sprache und Feld; was der Dienst daraus macht, steht in api/profile-texts.mjs.
  // draft: was hier offen war, als die Seite sich neu zeichnete. say() ruft, wer wissen will, dass sich etwas geändert hat.
  var TEXTS = ["about", "place", "bio"], MAX_VERSIONS = 5, openTab = null;   // openTab: die Sprache des Reiters, der zuletzt offen war, über ein Neuzeichnen hinweg
  function textVersions(me, fields, draft, say) {
    var S = [stored(me.text_lang, me.profile || {})].concat(Object.keys(me.texts || {}).map(function (c) { return stored(c, me.texts[c]); }));
    var V = draft ? merged(draft) : S.map(fresh), at = 0;
    function plain(x) { return String(x || "").replace(/\r\n?/g, "\n").trim(); }   // wie ein Feld den Text zurückgibt: verglichen wird, was darin steht
    function stored(lang, x) { return { lang: lang || "", about: plain(x.about), place: plain(x.place), bio: plain(x.bio) }; }
    function fresh(s) { return { lang: s.lang, about: s.about, place: s.place, bio: s.bio, was: s }; }
    function has(v) { return TEXTS.some(function (k) { return v[k].trim(); }); }
    // Kam die Antwort auf ein Speichern nie an, ist schon gespeichert, was hier noch als offen steht: genau so, unter seiner Sprache.
    function known(v) { return S.some(function (s) { return s.lang === v.lang && TEXTS.every(function (k) { return v[k].trim() === s[k]; }); }); }
    function differs(v) { return !v.was || TEXTS.some(function (k) { return v[k].trim() !== v.was[k]; }); }
    function names(list) { return list.map(function (v) { return langName(v.lang); }).join(", "); }
    // Neu gezeichnet: was hier getippt oder gewählt ist, gilt; alles andere kommt vom Dienst, auch was ein anderes Gerät inzwischen gespeichert hat. Was hier weggenommen ist,
    // bleibt weg. Was ein anderes Gerät weggenommen hat, kommt nur wieder, wenn hier darin getippt wurde.
    function merged(d) {
      var out = [], used = [];
      S.forEach(function (s, i) {
        var v = d.V.filter(function (x) { return x.was ? x.was.lang === s.lang || (!i && !x.was.lang) : x.lang === s.lang; })[0];
        if (!v) { if (!d.S.some(function (x) { return x.lang === s.lang; })) out.push(fresh(s)); return; }
        // over: hier neu angelegt anstelle der gespeicherten, die hier weggenommen ist; von der bleibt nichts.
        var n = fresh(s), over = !v.was && d.S.some(function (x) { return x.lang === s.lang; }); used.push(v); if (!v.was || v.lang !== v.was.lang) n.lang = v.lang;
        TEXTS.forEach(function (k) { if (v.was ? v[k].trim() !== v.was[k] : over || v[k].trim()) n[k] = v[k]; }); out.push(n);
      });
      d.V.forEach(function (v) { if (used.indexOf(v) < 0 && differs(v) && !known(v)) out.push({ lang: v.lang, about: v.about, place: v.place, bio: v.bio, was: null }); });
      // Eine, die hier eine Sprache bekam, unter der ein anderes Gerät inzwischen selbst eine angelegt hat: beide bleiben, und die von hier braucht wieder eine Sprache.
      out.forEach(function (n) { if (n.lang && !(n.was && n.lang === n.was.lang) && out.some(function (x) { return x !== n && x.lang === n.lang; })) n.lang = ""; });
      return out.length ? out : S.map(fresh);
    }

    var box = el("div", "pft"), tabs = el("div", "tabs pft__tabs"), pane = el("div", "pft__pane"), sel = el("select"), act = el("div", "pft__act");
    var fL = field(t("me.texts.in", "These texts are in"), sel, " "), add = el("button", "btn btn--ghost btn--sm", t("me.texts.add", "Add another language")), rem = el("button", "btn btn--ghost btn--sm", t("me.texts.remove", "Remove this version"));
    var full = el("span", "fine", t("me.langs.max", "Up to {max} languages.", { max: MAX_VERSIONS })); add.type = rem.type = "button"; pane.id = "me-texts"; fL.className += " pft__lang";
    [add, full, rem].forEach(function (b) { act.appendChild(b); }); [fL, act, fields.about, fields.place, fields.bio].forEach(function (f) { pane.appendChild(f); }); box.appendChild(tabs); box.appendChild(pane);

    function draw() {
      var v = V[at], many = V.length > 1, taken = V.filter(function (x) { return x !== v && x.lang; }).map(function (x) { return x.lang; });
      openTab = v.lang; tabs.hidden = !many; tabs.textContent = "";
      if (many) V.forEach(function (x, i) {
        var b = el("button", "tabs__b" + (i === at ? " is-on" : ""), x.lang ? langName(x.lang) : t("me.texts.new", "New language")); if (x.lang) b.lang = x.lang;
        b.type = "button"; b.id = "me-texts-" + i; b.setAttribute("role", "tab"); b.setAttribute("aria-controls", pane.id); b.setAttribute("aria-selected", String(i === at)); b.tabIndex = i === at ? 0 : -1;
        b.addEventListener("click", function () { keep(); show(i); });
        b.addEventListener("keydown", function (ev) {
          var to = ev.key === "ArrowRight" ? i + 1 : ev.key === "ArrowLeft" ? i - 1 : ev.key === "Home" ? 0 : ev.key === "End" ? V.length - 1 : null;
          if (to === null || ev.altKey || ev.ctrlKey || ev.metaKey) return; ev.preventDefault(); keep(); show((to + V.length) % V.length);
        });
        tabs.appendChild(b);
      });
      [[tabs, "role", "tablist"], [tabs, "aria-label", t("me.texts.tabs", "Versions by language")], [pane, "role", "tabpanel"], [pane, "aria-labelledby", "me-texts-" + at]].forEach(function (x) { if (many) x[0].setAttribute(x[1], x[2]); else x[0].removeAttribute(x[1]); });
      // Zuerst die Sprachen, die am nächsten liegen: die aus «Languages» und die der Plattform; darunter alle anderen. «Noch nicht gesagt» steht nur da, solange es stimmt oder
      // solange es die einzige Fassung ist.
      sel.textContent = ""; var near = ((me.profile || {}).langs || []).concat(I.enabled || []), opt = function (l) { var o = el("option", null, l[0] ? langBoth(l) : l[1]); o.value = l[0]; o.disabled = taken.indexOf(l[0]) >= 0; sel.appendChild(o); };
      if (!v.lang || !many) opt(["", t("me.texts.unsaid", "not said yet")]);
      var by = function (a, b) { return a[1].localeCompare(b[1], I.locale || "en"); }, close = function (l) { return near.indexOf(l[0]) >= 0; };
      LANGS.filter(close).sort(by).forEach(opt); sel.appendChild(el("hr")); LANGS.filter(function (l) { return !close(l); }).sort(by).forEach(opt); sel.value = v.lang;
      TEXTS.forEach(function (k) { var n = fields[k].input; n.value = v[k]; n.dir = "auto"; n.setAttribute("lang", v.lang); });
      add.hidden = V.length >= MAX_VERSIONS; full.hidden = !add.hidden; rem.hidden = !many;
      help(!many ? t("me.texts.helpOne", "You can write these texts in other languages too. Visitors then see the version in the language of the page they open, or this one if there is none.")
        : at ? t("me.texts.helpOther", "What you leave empty here is taken from the version «{lang}».", { lang: langName(V[0].lang) })
        : t("me.texts.helpFirst", "Visitors see the version in the language of the page they open, or this one if there is none. A text left empty in another version is taken from here."));
    }
    function help(text) { fL.baseHelp = text; fL.classList.remove("is-bad"); sel.removeAttribute("aria-invalid"); fL.help.textContent = text; fL.help.hidden = false; }
    // keep() liest, was in den Feldern steht, und nicht nur, was der Browser als Tippen meldet: was er selbst ausfüllt, zählt auch. show() zeigt eine andere Fassung darin.
    function keep() { TEXTS.forEach(function (k) { V[at][k] = fields[k].input.value; }); }
    function show(i, focus) { at = i; draw(); if (focus !== false && tabs.children[at]) tabs.children[at].focus(); }
    function which(i, msg) { if (i !== at) show(i, false); bad(fL, msg); }

    TEXTS.forEach(function (k) { fields[k].input.addEventListener("input", say); });
    sel.addEventListener("change", function () { keep(); V[at].lang = sel.value; draw(); say(); });
    // Eine zweite Fassung braucht die Sprache der ersten: sonst könnte die Seite nicht sagen, welche welche ist. So steht auch nie mehr als ein Reiter ohne Sprache da.
    add.addEventListener("click", function () {
      keep(); for (var i = 0; i < V.length; i++) if (!V[i].lang) return which(i, t("me.texts.sayFirst", "First say which language these texts are in."));
      V.push({ lang: "", about: "", place: "", bio: "", was: null }); show(V.length - 1, false); sel.focus();
    });
    rem.addEventListener("click", function () {
      keep(); var v = V[at]; if (has(v) && !confirm(t("me.texts.removeAsk", "Remove the version «{lang}»? Its texts are deleted when you save the profile.", { lang: v.lang ? langName(v.lang) : t("me.texts.new", "New language") }))) return;
      V.splice(at, 1); show(Math.max(0, at - 1)); if (V.length < 2) sel.focus(); say();
    });
    var here = V.map(function (v) { return v.lang; }); at = Math.max(0, here.indexOf(openTab !== null && here.indexOf(openTab) >= 0 ? openTab : I.lang)); draw();

    return {
      el: box,
      // Was «Save profile» schickt, oder null. Eine Fassung heisst nach ihrer Sprache, auch die erste: hat ein anderes Gerät inzwischen eine andere zur ersten gemacht, trifft
      // der Text trotzdem die richtige. Nur ohne Sprache, oder wenn gerade ihre Sprache wechselt, stehen die Felder der ersten für sich wie früher (about, place, bio).
      body: function () {
        keep(); var out = {}, texts = {}, first = S[0], of = function (s) { return V.filter(function (v) { return v.was === s; })[0]; }, one = of(first), moved = !!one && one.lang !== first.lang;
        // lone: nur noch eine steht da, sie war nicht die erste, und niemand sagt ihre Sprache. Sie wird die erste, mit allem, was darin steht.
        var lone = V.length === 1 && !V[0].lang && V[0] !== one ? V[0] : null;
        S.forEach(function (s, i) { var v = of(s); if (v && (!i || v.lang === s.lang)) return; if (s.lang) texts[s.lang] = null; else TEXTS.forEach(function (k) { if (s[k]) out[k] = ""; }); });
        if (moved) out.text_lang = one.lang || null;
        if (lone) { if (first.lang) out.text_lang = null; TEXTS.forEach(function (k) { out[k] = lone[k].trim(); }); }
        V.forEach(function (v) {
          if (v === lone) return; var to = {}, whole = !v.was || (v !== one && v.lang !== v.was.lang); if (whole && !(has(v) && v.lang)) return;   // hier neu unter dieser Sprache: alles, was dasteht
          // Ein leeres Feld einer neuen Fassung geht nicht mit: hat ein zweiter Tab dieselbe Sprache schon angelegt, löschte es dessen Text. Steht sie anstelle einer, die von hier
          // weggeht (over), gehen alle drei mit: sonst bliebe von der alten stehen, was die neue leer lässt.
          var over = texts[v.lang] === null;
          TEXTS.forEach(function (k) { var x = v[k].trim(); if (whole ? x || over : x !== v.was[k]) to[k] = x; }); if (!Object.keys(to).length) return;
          if (v === one && (moved || !v.lang)) Object.keys(to).forEach(function (k) { out[k] = to[k]; }); else texts[v.lang] = to;
        });
        // Ohne Sprache genannt ist «die erste», welche das auch ist. Welche es nach dem Wissen dieser Seite ist, geht darum mit: ist es inzwischen eine andere, schreibt der Dienst nichts.
        if (Object.keys(out).length) out.text_lang_was = first.lang || null;
        if (Object.keys(texts).length) out.texts = texts;
        return Object.keys(out).length ? out : null;
      },
      // Ob hier etwas noch nicht gespeichert ist. Der Text einer neuen Fassung zählt auch, solange ihre Sprache fehlt; body() lässt ihn dann weg.
      open: function () { return !!this.body() || V.some(function (v) { return !v.was && has(v); }); },
      // Fehlt einer Fassung mit Text die Sprache, geht nichts hinaus: gesagt wird es an ihrem Reiter.
      missing: function () { keep(); for (var i = 0; V.length > 1 && i < V.length; i++) if (!V[i].lang && has(V[i])) { which(i, t("me.texts.sayWhich", "Say which language these texts are in.")); return true; } return false; },
      draft: function () { return { V: V, S: S }; },
      // Gespeichert ist, was beim Senden dastand (sent), nicht, was seither dazukam. Eine Fassung ohne Text behält der Dienst nicht; der Satz dazu nennt sie.
      sending: function () {
        keep(); var sent = V.map(function (v) { return { v: v, s: stored(v.lang, v) }; });
        return function () {
          var gone = sent.filter(function (x) { return sent.length > 1 && !has(x.s); }), left = sent.filter(function (x) { return gone.indexOf(x) < 0; });
          S = left.map(function (x) { return x.s; }); gone.forEach(function (x) { x.v.was = null; }); left.forEach(function (x) { x.v.was = x.s; }); if (!S.length) S = [stored("", {})];
          gone = gone.map(function (x) { return x.s; }).filter(function (s) { return s.lang; });
          return gone.length ? t("me.texts.dropped", "Without text, and so not kept: {langs}.", { langs: names(gone) }) : "";
        };
      }
    };
  }
  var hub = window.__hub || null;
  function roleWord(r) { for (var i = 0; i < ROLES.length; i++) if (ROLES[i][0] === r) return ROLES[i][1]; return r || ""; }
  // Kleine Anfangsbuchstaben mitten im Satz nur im Englischen: im Deutschen steht ein Hauptwort gross (K11, T9f).
  function small(s) { return I.lang === "en" ? s.toLowerCase() : s; }
  function when2(iso) { return iso ? I.date(iso, "minute") : ""; }
  // Handlungen nach Tagen (Wunsch des Eigentümers, 2026-09-09): heute, gestern, dann das Datum.
  function dayLabel(iso) { var n = I.ago(iso); return n === 0 ? t("me.day.today", "Today") : n === 1 ? t("me.day.yesterday", "Yesterday") : I.date(iso, "day"); }
  function timeOf(iso) { return I.local(iso).slice(11, 16); }
  function byDay(items, getIso) { var groups = [], map = {}; items.forEach(function (it) { var d = I.local(getIso(it)).slice(0, 10); if (!map[d]) { map[d] = { label: dayLabel(getIso(it)), items: [] }; groups.push(map[d]); } map[d].items.push(it); }); return groups; }
  function dayHead(list, g) { var li = el("li", "me__day"); li.appendChild(el("span", null, g.label)); li.appendChild(el("span", "me__n", tn("me.journal.entries", g.items.length, "{count} entry", "{count} entries"))); list.appendChild(li); }
  // Checklisten, die jemand auf /contribute geöffnet hat: sie liegen als Datei in diesem Browser.
  function deviceFiles() { var st = hub ? hub.state() : null; return st && st.projects ? Object.keys(st.projects).map(function (id) { return st.projects[id]; }) : []; }
  var EXPLAIN = { collector: t("me.explain.collector", "You keep projects and records on this device, send proposals and follow them. Publishing under your name needs contributor standing, which the team grants."),
                  contributor: t("me.explain.contributor", "Approved: the owner can publish your admitted proposals under your name."),
                  reviewer: t("me.explain.reviewer", "You read and decide on proposals and applications."), owner: t("me.explain.owner", "The last word on every decision.") };
  // Stand eines Beitrags als Wort; vorher stand der Schlüssel selbst da, für en bleibt es so.
  function statusWord(s) {
    return s === "received" ? t("me.status.received", "received") : s === "confirmed" ? t("me.status.confirmed", "confirmed") : s === "reviewing" ? t("me.status.reviewing", "reviewing")
         : s === "admitted" ? t("me.status.admitted", "admitted") : s === "published" ? t("me.status.published", "published") : s === "rejected" ? t("me.status.rejected", "rejected")
         : s === "withdrawn" ? t("me.status.withdrawn", "withdrawn") : s;
  }

  function el(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }
  function token() { try { var t = JSON.parse(localStorage.getItem(TOKEN_KEY) || "null"); return t && t.expires > new Date().toISOString() ? t : null; } catch (e) { return null; } }
  function saveToken(t) { try { localStorage.setItem(TOKEN_KEY, JSON.stringify(t)); } catch (e) {} if (window.__railFull) window.__railFull(); }
  function dropToken() { try { localStorage.removeItem(TOKEN_KEY); } catch (e) {} }
  // Die Seite bleibt bei dem Konto, für das sie gezeichnet ist (shown, 2026-12-28). Die Anmeldung wird erst beim Senden gelesen: hatte sich in einem zweiten Tab jemand
  // anderes angemeldet, gingen Einträge, Profil und Links von hier in dessen Konto. Jetzt geht die Anfrage dann ohne Anmeldung hinaus, auch beim Lesen, der Dienst lehnt
  // sie ab, und die Seite sagt, dass die eigene Anmeldung zu Ende ist. anyone: was dem Gerät gilt und nicht dem Konto, also das Abmelden.
  var shown = null;
  function mine() { var t = token(); return t && (!shown || I.sameAccount(t, shown)) ? t : null; }
  function inSign(what, value) { var t = mine(); if (t) { t[what] = value; saveToken(t); } }   // Name und Bild stehen auch in der Anmeldung, für die Leiste
  function headers(json, anyone) { var h = json ? { "Content-Type": "application/json" } : {}; var t = anyone ? token() : mine(); if (t) h["Authorization"] = "Bearer " + t.token; return h; }
  // Eine Antwort gilt nur, solange die Seite steht, von der aus gefragt wurde (2026-12-28, zweiter Blick). Kam sie erst, nachdem sich jemand abgemeldet oder den
  // Browser geleert hatte, standen Name und Adresse wieder da und blieben. round zählt, wie oft die Seite abgemeldet gezeichnet wurde.
  // cleared zählt die Leerungen: danach kommt auch keine Datei mehr an, die vorher angefordert wurde (die eigenen Dateien, der Export des Kontos).
  var round = 0, cleared = 0;
  function api(path, opts) {
    opts = opts || {}; var asked = round, never = new Promise(function () {});
    return fetch(path, Object.assign({ headers: headers(!!opts.body) }, opts))
      .then(function (r) { return r.json().then(function (j) { return { s: r.status, j: j }; }, function () { return { s: r.ok ? 0 : r.status, j: {} }; }); })
      .then(function (r) { return asked === round ? r : never; }, function (e) { if (asked === round) throw e; return never; });
  }
  // Seit 2026-09-10 hat /me Reiter: block() hängt in das gerade gewählte Fach.
  // Abgemeldet bleibt target === host, dort ändert sich nichts.
  var target = host;
  function block(eyebrow, h, sub) {
    var s = el("section", "block"); if (eyebrow) s.appendChild(el("span", "eyebrow", eyebrow));
    if (h) s.appendChild(el("h1", "work__h", h)); if (sub) s.appendChild(el("p", "work__sub work__sub--wide", sub)); target.appendChild(s); return s;
  }
  function note(out, kind, text) { out.textContent = ""; out.appendChild(el("p", "note note--" + kind, text)); }
  function live() { var o = el("div", "submit__out"); o.setAttribute("role", "status"); o.setAttribute("aria-live", "polite"); return o; }
  function field(label, input, help, optional) {
    var id = "me-" + (++uid), f = el("div", "field"), l = el("label", null, label);
    l.htmlFor = id; input.id = id;
    if (optional) { l.appendChild(document.createTextNode(" ")); l.appendChild(el("span", "opt", t("me.field.optional", "(optional)"))); }
    var h = el("span", "help", help || ""); h.id = id + "-help"; if (!help) h.hidden = true;
    input.setAttribute("aria-describedby", h.id);
    f.appendChild(l); f.appendChild(input); f.appendChild(h);
    f.help = h; f.baseHelp = help || ""; f.input = input;
    input.addEventListener("input", function () { if (f.classList.contains("is-bad")) { f.classList.remove("is-bad"); f.help.textContent = f.baseHelp; f.help.hidden = !f.baseHelp; input.removeAttribute("aria-invalid"); } });
    return f;
  }
  function bad(f, msg) { f.classList.add("is-bad"); f.help.hidden = false; f.help.textContent = msg; f.input.setAttribute("aria-invalid", "true"); f.input.focus(); }
  function when(iso) { return iso ? I.date(iso, "day") : "—"; }
  function paintRail() { if (window.__account && window.__account.paint) window.__account.paint(); }
  // Warum etwas nicht ging: der Satz des Dienstes, in der Sprache der Seite (T9). Ausser bei 401: dann ist die Anmeldung auf diesem Gerät zu Ende
  // (abgelaufen oder anderswo abgemeldet), und «no actor» sagt das niemandem (dritte Runde). Bis 28.12. riet der Satz, die Seite neu zu laden; das verwarf, was getippt
  // war. Nötig ist es nicht: jede Anfrage liest die Marke neu, nach der Anmeldung in einem zweiten Tab genügt derselbe Knopf.
  function why(r) { return r.s === 401 ? I.otherAccount(token(), shown) || t("me.why.signedOut", "your sign-in on this device has ended; sign in again in a second tab, then try again here") : (I.said(r.j) || t("me.why.noAnswer", "the platform did not answer as expected; try again in a moment")); }
  // Derselbe Grund als ganzer Satz, wo er allein steht.
  function whySentence(r) { return I.sentence(why(r)); }
  var SAVED = t("me.portfolio.saved", "Saved.");

  // Ein gesperrter Knopf verliert in Chromium den Fokus (2026-12-27): wer mit der Tastatur arbeitet, stand nach der Antwort oben
  // auf der Seite. lock() sperrt und gibt zurück, was wieder öffnet; den Fokus bekommt der Knopf nur, wenn ihn seither nichts anderes hat.
  function lock(btn) {
    var had = document.activeElement === btn; btn.disabled = true;
    return function () { btn.disabled = false; if (had && (!document.activeElement || document.activeElement === document.body)) btn.focus(); };
  }

  // Eine Änderung, deren Antwort zählt (2026-12-27, sechste Durchsicht, P2): was der Dienst nicht annahm, sagt die Seite, und das
  // Formular bleibt offen mit dem, was jemand getippt hat. Vorher zeichnete sie in jedem Fall neu, und der Text war weg.
  function change(path, opts, out, btn, done, no) {
    var unlock = lock(btn); out.textContent = "";
    var stop = function (text) { unlock(); note(out, "warn", text); };
    api(path, opts).then(function (r) { if (r.s === 200) done(r); else stop(no ? no(why(r)) : t("me.notSaved", "Not saved: {error}.", { error: why(r) })); },
      function () { stop(t("me.unreachable", "The platform's server is not reachable right now.")); });
  }
  function notDeleted(error) { return t("me.notDeleted", "Not deleted: {error}.", { error: error }); }

  // Der Schalter «Show my public page» (dritte Runde, U5): er sagt nur, was er weiss.
  // Was im Dienst steht, weiss die Seite aus zwei Quellen: aus der Antwort auf ihr eigenes Speichern und aus
  // GET /api/me. Kommt die Antwort nicht, kommt sie als Fehler oder kommt sie nicht innert PAGE_WAIT, liest der
  // Schalter nach und zeigt und sagt, was gespeichert ist: eine verlorene Antwort heisst nicht «nicht gespeichert».
  // Eine Speicherung ohne Antwort bleibt in pagePending stehen, auch über eine Neuzeichnung hinweg («Save profile»
  // zeichnet neu). Kommt sie doch noch an, liest der Schalter, der dann gilt, noch einmal nach; der alte handelt nicht
  // mehr und schickt nichts mehr.
  var PAGE_WAIT = 10000;   // so lange wartet der Schalter auf die Antwort (ms), dann liest er nach
  var pageCtl = null;      // der Schalter der Seite, wie sie gerade gezeichnet ist
  var pagePending = [];    // Speicherungen des Schalters ohne Antwort: { want }
  var pageFlash = null;    // ein Satz, den der Schalter nach dem nächsten Zeichnen sagt (ein Name macht die Seite öffentlich)
  var savedFlash = null;   // ebenso der Satz unter «Save profile» (2026-12-28): die Seite zeichnet sich nach dem Speichern neu, und bis dahin sagte sie nichts dazu
  // Wer die Seite verlässt, bevor sie weiss, ob die letzte Wahl am Schalter gespeichert ist: die Wahl geht in einer
  // Anfrage hinaus, die die Seite überlebt. Sonst bliebe gespeichert, was die Person zuletzt nicht mehr wollte (an aus
  // Versehen, gleich wieder aus, Seite zu). Es hängt an der Wahl, nicht an der laufenden Speicherung: die Wahl kann
  // noch hinter einer laufenden Speicherung warten. Die Speicherung selbst überlebt die Seite auch (keepalive in
  // pgSave, vierte Runde): WebKit gibt beim Verlassen alle Anfragen der Seite auf und meldet sie ihr als gescheitert,
  // bevor «pagehide» kommt; die Seite hält dann auch das Nachlesen für gescheitert und vergisst die Wahl (unknown).
  window.addEventListener("pagehide", function () { if (pageCtl) pageCtl.leave(); });

  // Im Profilformular getippt und noch nicht gespeichert (K1, 2026-12-27): { id, v }, sonst null. Wer die Seite damit verlässt, wird gefragt, wie bei Links
  // und Werken (portfolio.js), und der Text übersteht es, wenn die Seite sich neu zeichnet (ein neues Bild, eine Bewerbung). Vorher war er ohne ein Wort weg.
  // In v stehen nur die geänderten Felder (2026-12-28): mit allen stellte die neu gezeichnete Seite auch alte Werte über neuere von einem anderen Gerät.
  var typed = null;
  // Ebenso die kleinen Formulare (28.12., Fund des unabhängigen Blicks): ein neuer Eintrag und einer in Arbeit, die Bewerbung, die Einladung, der Titel einer Datei. Wer sich
  // abmeldete oder die Seite verliess, verlor ihren Text ohne ein Wort. watch() merkt sich je Feld, wem es gehört und was zuerst darin stand; eines, das nicht mehr auf der
  // Seite steht (abgebrochen, gespeichert), zählt nicht. keep() behält den Text dazu, wenn die Seite sich neu zeichnet; ein neues Bild genügte, und er war weg. gone() leert
  // das Feld, auch das neu gezeichnete, wenn die Antwort erst danach kommt: sonst stünde da noch einmal, was schon gesendet ist.
  var drafts = {};
  function watch(key, id, input) { drafts[key] = { id: id, n: input, from: input.value }; }
  function keep(key, id, input) { var old = drafts[key]; watch(key, id, input); if (old && old.id === id && old.n.value !== old.from) input.value = old.n.value; }
  function gone(key, input) { var x = drafts[key]; if (x && x.n.value === input.value) x.n.value = ""; input.value = ""; }
  function half() { return Object.keys(drafts).some(function (k) { var x = drafts[k]; return x.n.isConnected && x.n.value.trim() !== x.from.trim(); }); }
  window.addEventListener("beforeunload", function (ev) { if (!(typed || half()) || window.__cleared) return; ev.preventDefault(); ev.returnValue = ""; });

  // Ob solcher Text offen ist: danach richten sich die Frage vor dem Abmelden (unten) und die vor einem Wechsel der Sprache (i18n.js). Wer nicht angemeldet ist, hat hier
  // nur das Formular für die Anmeldung; darin weiss es i18n.js.
  window.__typed = function () {
    var form = window.__portfolioForm, signin = host.querySelector(".signin");
    return !!(typed || half() || (form && form.typed && form.typed()) || (signin && I18N.typed(signin)));
  };
  // Wer sich abmeldet, wird vorher gefragt, wenn solcher Text offen ist (2026-12-28): hier und vom Knopf in der Leiste (app.js). Vorher war er mit dem einen Knopf
  // ohne ein Wort weg, und der andere fragte erst, als schon abgemeldet war. question: was der Knopf ohnehin fragt; es bleibt bei einer Frage.
  window.__mayLeave = function (question) {
    var ask = [question, window.__typed() && t("me.typed.signOut", "What you typed on this page is not saved yet. If you sign out now, it is lost. Sign out all the same?")].filter(Boolean).join(" ");
    return !ask || confirm(ask);
  };

  // Abgemeldet: die Adresse nennen, der Verweis kommt per Mail und meldet dieses Gerät an.
  // msg: { kind, text }; focus dazu, wenn die Person eben selbst abgemeldet hat: ihr Knopf ist weg, der Fokus geht zu dem Satz, der sagt, was geschehen ist.
  // Gibt den Absatz mit dem Satz zurück.
  function signedOut(msg) {
    host.textContent = ""; target = host; round++;
    typed = null; drafts = {}; if (window.__portfolioForm && window.__portfolioForm.drop) window.__portfolioForm.drop();   // die Formulare sind weg, also auch ihre Entwürfe
    var sec = block(t("me.eyebrow", "Your account"), t("me.signIn.title", "Sign in or create an account"), t("me.signIn.sub", "One link by mail does both, no password. Anyone can join; publishing under your name is approved by the team."));
    var said = null; if (msg) { said = el("p", "note note--" + msg.kind, msg.text); sec.appendChild(said); if (msg.focus) { said.tabIndex = -1; said.focus(); } }
    var card = el("div", "card submit"), form = el("form", "signin"); form.noValidate = true; card.appendChild(form); sec.appendChild(card);
    var email = el("input"); email.type = "email"; email.autocomplete = "email"; email.inputMode = "email"; email.maxLength = 254; email.required = true;
    var name = el("input"); name.type = "text"; name.autocomplete = "name"; name.maxLength = 120;
    var fE = field(t("me.signIn.email", "Your e-mail"), email, t("me.signIn.emailHelp", "We send the link there. Open it on the device you want to use; it works for 20 minutes."));
    var fN = field(t("me.field.name", "Your name"), name, t("me.signIn.nameHelp", "Needed before you contribute."), true);
    form.appendChild(fE); form.appendChild(fN);
    // Alter (2026-09-10): Urteilsfähigkeit ab etwa 13; jüngere Lernende bringt eine Lehrperson oder ein Elternteil ein. Nichts davon wird gespeichert.
    var age = el("input"); age.type = "checkbox"; age.id = "age-ok"; var fA = el("div", "field me__age"); var la = el("label", "toggle"); la.htmlFor = "age-ok";
    la.appendChild(age); var atr = el("span", "toggle__track"); atr.appendChild(el("span", "toggle__dot")); la.appendChild(atr); la.appendChild(el("span", "toggle__label", t("me.signIn.age", "I am 13 or older."))); fA.appendChild(la);
    var hg = el("span", "help", t("me.signIn.ageHelp", "Required. The platform stores no age; it only asks. Younger learners take part through a teacher or a parent, who holds the account.")); hg.id = "age-help"; fA.appendChild(hg);
    // Eigene Fehlerzeile statt bad() auf hg: was dort steht, soll neben dem Fehler stehen bleiben.
    // help und input machen fA zu einem Feld, wie bad() es erwartet (vorher TypeError, keine Meldung).
    var ae = el("span", "help me__age-err"); ae.id = "age-err"; ae.hidden = true; fA.appendChild(ae); form.appendChild(fA);
    fA.help = ae; fA.input = age; age.setAttribute("aria-describedby", "age-help age-err");
    age.addEventListener("change", function () { if (age.checked && fA.classList.contains("is-bad")) { fA.classList.remove("is-bad"); ae.hidden = true; ae.textContent = ""; age.removeAttribute("aria-invalid"); } });
    // Dass man die Richtlinien annimmt, steht für sich über dem Knopf (K2, 2026-12-27); vorher war es der letzte Satz unter der Frage nach dem Alter.
    // Der Knopf nennt die Zeile, damit sie auch hört, wer von Feld zu Feld geht (wie die Lizenz im Vorschlagsformular).
    var accept = el("p", "submit__licence", t("me.signIn.accept", "By creating an account you accept ")); accept.id = "accept";
    var acceptA = el("a", null, t("me.signIn.guidelines", "the guidelines")); acceptA.href = "/guidelines"; accept.appendChild(acceptA); accept.appendChild(document.createTextNode(".")); form.appendChild(accept);
    var actions = el("div", "actions"), go = el("button", "btn", t("me.signIn.send", "Send me the link")); go.type = "submit"; go.setAttribute("aria-describedby", accept.id); actions.appendChild(go); form.appendChild(actions);
    var out = live(); form.appendChild(out);
    // Gesendet (Eigentümer 2026-10-31, «bemerkbarer»): das Formular weicht einer deutlichen
    // Bestätigung in derselben Karte; «Send again» schickt nochmals, «Other address» holt das Formular zurück.
    var sent = null;
    function showSent(addr) {
      if (sent) sent.remove();
      sent = el("div", "me__sent"); sent.setAttribute("role", "status"); sent.tabIndex = -1;
      sent.appendChild(el("span", "me__sent-i", "✓"));
      var body = el("div", "me__sent-b");
      body.appendChild(el("p", "me__sent-t", t("me.sent.title", "Mail sent. Check your Inbox or Spam.")));
      body.appendChild(el("p", "me__sent-l", t("me.sent.to", "to {addr}", { addr: addr })));
      var row = el("div", "actions"), again = el("button", "btn btn--ghost", t("me.sent.again", "Send again")), other = el("button", "btn btn--ghost", t("me.sent.other", "Other address"));
      again.type = "button"; other.type = "button"; row.appendChild(again); row.appendChild(other); body.appendChild(row);
      var aout = live(); body.appendChild(aout); sent.appendChild(body);
      again.addEventListener("click", function () { send(again, aout); });
      other.addEventListener("click", function () { sent.remove(); sent = null; form.hidden = false; out.textContent = ""; email.focus(); });
      form.hidden = true; card.appendChild(sent);
      sent.scrollIntoView({ block: "center", behavior: "smooth" }); sent.focus({ preventScroll: true });
    }
    function send(btn, where) {
      var unlock = lock(btn), kept = I18N.sending(form); note(where, "idle", t("me.sending", "Sending…"));
      api("/api/verify/request", { method: "POST", body: JSON.stringify(Object.assign({ email: email.value.trim(), name: name.value.trim(), purpose: "login", age_ok: true }, I18N.lang !== "en" ? { ui_lang: I18N.lang } : {})) })
        .then(function (r) {
          unlock();
          if (r.s === 202) { kept(); if (where === out) { out.textContent = ""; showSent(email.value.trim()); } else note(where, "ok", t("me.sent.sentAgain", "Sent again.")); }
          else if (r.s === 429 && r.j && r.j.reason === "address") note(where, "warn", t("me.sent.three", "Three sign-in links went to this address within 20 minutes. Open the newest one, and look in the spam folder too. You can ask for another one in about 20 minutes."));
          else if (r.s === 429) note(where, "warn", t("me.sent.tooMany", "The limit for this hour is reached: for your connection or the whole platform. Try again in an hour."));
          else note(where, "warn", t("me.sent.failed", "Not sent ({code}). Nothing was stored.", { code: r.s }));
        })
        .catch(function () { unlock(); note(where, "idle", t("me.unreachable", "The platform's server is not reachable right now.")); });
    }
    form.addEventListener("submit", function (ev) {
      ev.preventDefault();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.value.trim())) { bad(fE, t("me.signIn.badEmail", "An address we can send the link to.")); return; }
      if (!age.checked) { bad(fA, t("me.signIn.badAge", "Tick the box: an account is for people aged 13 or older.")); return; }
      send(go, out);
    });
    sec.appendChild(el("p", "fine", t("me.signIn.files", "With an account you can keep up to 400 MB of files on the platform's server in Switzerland: worksheets, slides, concepts, CVs. Each file is private unless you set it public. Up to 50 MB per file.")));
    var p = el("p", "fine");   // nur noch der Datenschutz-Verweis; der Gerätehinweis davor ist weg (Eigentümer 2026-09-11: solche Vorspanne verwirren)
    var a = el("a", null, t("me.signIn.privacy", "How the platform treats your data")); a.href = "https://entrosana.com/privacy/"; a.rel = "noopener"; p.appendChild(a); p.appendChild(document.createTextNode(".")); sec.appendChild(p);
    return said;
  }

  // Angemeldet: das Profil als Portfolio (2026-09-10). Links die Person mit
  // Biographie, Ort und Bearbeiten; rechts die Arbeit als geführte Liste,
  // Module zuoberst, dann Oversight, Journal, Dokumente. Unter dem Strich das
  // Konto: Team, Einladen, Geräte, Daten, Aufklärung, Gefahrenzone. Vorher
  // zwölf gleichrangige Karten, dann Reiter mit Karten; beides Kästen.
  function profile(me) {
    var was = document.activeElement, onSave = !!savedFlash && !!was && was.type === "submit" && host.contains(was);   // der Knopf geht mit der alten Zeichnung, der Fokus soll auf dem neuen stehen
    host.textContent = ""; target = host; shown = { id: me.id, email: me.email };
    var t = token(), pr = me.profile || {}, team = me.standing === "owner" || me.standing === "reviewer";
    // Das Team hält zurück, was dieses Konto öffentlich gestellt hat (029): { since, reason }, sonst null. Dann stimmt
    // nirgends, dass andere etwas davon sehen; jede Stelle unten, die das sagt, sieht darum hier nach.
    var held = me.hold || null;
    var wrap = block(null, null, null), pf = el("div", "pf"); wrap.appendChild(pf);

    // ---------------------------------------------------------------- links
    var side = el("aside", "pf__id"); pf.appendChild(side);
    var av = el("div", "pf__av");
    if (me.avatar) { var img = el("img"); img.src = "/api/avatars/" + me.id + "?v=" + encodeURIComponent(me.avatar); img.alt = ""; av.appendChild(img); }
    else av.textContent = (me.name || me.email || "?").trim().charAt(0).toUpperCase();
    side.appendChild(av);
    side.appendChild(el("h1", "pf__name", me.name || I18N.t("me.id.noName", "No name yet")));
    side.appendChild(el("p", "pf__handle", I18N.t("me.id.since", "{standing} · since {date}", { standing: small(WORDS[me.standing] || me.standing), date: when(me.created) })));
    ["about", "bio"].forEach(function (k) { var x = I18N.textIn(me, k); if (x.text) side.appendChild(I18N.put(el("p", "pf__bio"), x)); });   // in der Sprache der Seite, wo es sie gibt (030)
    var facts = el("div", "pf__facts");
    function fact(icon, node) { var f = el("span", "pf__fact"); f.innerHTML = icon; f.appendChild(node); facts.appendChild(f); }
    var I = { pin: '<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="M12 21s6-5.5 6-11a6 6 0 1 0-12 0c0 5.5 6 11 6 11z"/><circle cx="12" cy="10" r="2.2"/></svg>',
              org: '<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20V9l8-5 8 5v11"/><path d="M9 20v-6h6v6"/></svg>',
              web: '<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"><circle cx="12" cy="12" r="8.4"/><path d="M3.6 12h16.8M12 3.6a15 15 0 0 1 0 16.8 15 15 0 0 1 0-16.8"/></svg>',
              role: '<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"><path d="M4 6h16M4 12h10M4 18h7"/></svg>',
              mail: '<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><rect x="3.5" y="5.5" width="17" height="13" rx="2"/><path d="M3.5 7.5l8.5 6 8.5-6"/></svg>' };
    var here = I18N.textIn(me, "place"); if (here.text) fact(I.pin, I18N.put(el("span"), here));
    if (pr.org) fact(I.org, el("span", null, pr.org));
    if (pr.role) fact(I.role, el("span", null, roleWord(pr.role)));
    if (pr.website) { var wa = el("a", null, pr.website.replace(/^https:\/\//, "")); wa.href = pr.website; wa.rel = "noopener"; fact(I.web, wa); }
    if (pr.contact) { var cm = el("a", null, pr.contact); cm.href = "mailto:" + encodeURIComponent(pr.contact).replace("%40", "@"); fact(I.mail, cm); }
    var pm = el("span", "muted", I18N.t("me.id.emailPrivate", "{email} · private", { email: me.email })); fact(I.mail, pm);
    side.appendChild(facts);
    if (pr.langs && pr.langs.length) { var chips = el("div", "pf__chips"); pr.langs.forEach(function (c) { chips.appendChild(el("span", "chip", langName(c))); }); side.appendChild(chips); }
    // Klare Knöpfe mit dem Namen der Funktion, untereinander (Wunsch des Eigentümers, 2026-09-11).
    var btns = el("div", "pf__btns"); side.appendChild(btns);
    var editBtn = el("button", "btn btn--ghost pf__edit", I18N.t("me.id.edit", "Edit profile")); editBtn.type = "button"; btns.appendChild(editBtn);
    var q1 = el("a", "btn btn--ghost", I18N.t("me.id.publicPage", "View public page ↗")); q1.href = me.slug ? "/contributors/" + me.slug : "/p/" + me.id; q1.target = "_blank"; q1.rel = "noopener";
    var q2 = el("a", "btn btn--ghost", I18N.t("me.id.invite", "Invite someone")); q2.href = "#invite"; q2.addEventListener("click", function (ev) { ev.preventDefault(); show("invite"); });
    var q3 = el("a", "btn btn--ghost", I18N.t("me.id.account", "Account and devices")); q3.href = "#account"; q3.addEventListener("click", function (ev) { ev.preventDefault(); show("account"); });
    btns.appendChild(q2); btns.appendChild(q3);
    // Die Seite gibt es nur eingeschaltet und mit Namen (2026-12-27); der Knopf kommt und geht mit dem Schalter unten.
    function viewButton() { if (me.public_page && me.name && !held) btns.insertBefore(q1, q2); else if (q1.parentNode) q1.parentNode.removeChild(q1); }
    viewButton();

    // Bearbeiten: Name, Organisation, Rolle, Ort, eine Zeile, Biographie, Website, Sprachen, Bild.
    // Seit 2026-12-26 der Reiter «Profile» rechts: vorher klappte das Formular in der schmalen linken Spalte unter den
    // Knöpfen auf, während rechts etwas anderes stand (Eigentümer: «not clear where what is done»).
    var edit = el("div", "pf__edit-form");
    editBtn.addEventListener("click", function () { show("profile"); nameIn.focus(); });
    var nf = el("form"); nf.noValidate = true; edit.appendChild(nf);
    var nameIn = el("input"); nameIn.type = "text"; nameIn.maxLength = 120; nameIn.autocomplete = "name"; nameIn.value = me.name || "";
    var orgIn = el("input"); orgIn.type = "text"; orgIn.maxLength = 200; orgIn.autocomplete = "organization"; orgIn.value = pr.org || "";
    var roleIn = el("select"); ROLES.forEach(function (r) { var o = el("option", null, r[1]); o.value = r[0]; roleIn.appendChild(o); }); roleIn.value = pr.role || "";
    var placeIn = el("input"); placeIn.type = "text"; placeIn.maxLength = 120; placeIn.autocomplete = "address-level2";
    var aboutIn = el("textarea"); aboutIn.rows = 2; aboutIn.maxLength = 280;
    var bioIn = el("textarea"); bioIn.rows = 7; bioIn.maxLength = 4000;
    var webIn = el("input"); webIn.type = "url"; webIn.maxLength = 200; webIn.placeholder = "https://…"; webIn.value = pr.website || "";
    var contactIn = el("input"); contactIn.type = "email"; contactIn.maxLength = 254; contactIn.autocomplete = "off"; contactIn.value = pr.contact || "";
    var fN = field(I18N.t("me.field.name", "Your name"), nameIn, me.name ? I18N.t("me.edit.nameHelp", "Contributions are published under this name.") : I18N.t("me.edit.nameHelpNew", "Needed before you apply or contribute; publications carry it."));
    var fO = field(I18N.t("me.edit.org", "School or organisation"), orgIn, null, true), fR = field(I18N.t("me.edit.role", "Role"), roleIn, null, true);
    var fP = field(I18N.t("me.edit.place", "Place"), placeIn, I18N.t("me.edit.placeHelp", "Town or region, in your words. Shown next to your name."), true);
    var fA = field(I18N.t("me.edit.about", "One line about you"), aboutIn, I18N.t("me.edit.aboutHelp", "Up to 280 characters; the headline under your name."), true);
    var fB = field(I18N.t("me.edit.bio", "Biography"), bioIn, I18N.t("me.edit.bioHelp", "Your own words, up to 4000 characters. Shown on your public page. Line breaks are kept."), true);
    var fW = field(I18N.t("me.edit.website", "Website"), webIn, I18N.t("me.edit.websiteHelp", "https only."), true);
    var fC = field(I18N.t("me.edit.contact", "Public e-mail"), contactIn, I18N.t("me.edit.contactHelp", "Shown on your public page, for anyone who wants to write to you. Your sign-in address ({email}) stays private and is not affected.", { email: me.email }), true);
    var picker = langPicker(pr.langs || [], 12);
    var fL = field(I18N.t("me.edit.langs", "Languages"), picker.input, I18N.tn("me.edit.langsHelp", LANGS.length, "Type a name and choose it from the list. Up to 12 languages.", "Type a name and choose it from the list. Up to 12 languages.", { n: LANGS.length }), true);
    fL.insertBefore(picker.el, fL.querySelector(".help")); picker.el.insertBefore(picker.input, picker.el.querySelector(".langpick__list"));
    // Öffentliche Seite (2026-12-27, Audit Fund 10): aus, bis die Person sie hier einschaltet. Vorher hatte jedes Konto mit
    // einem Namen eine; Konten von früher behalten ihre und schalten sie hier aus.
    // Der Schalter speichert sofort und für sich (zweite Runde, C5). Vorher galt er erst mit «Save profile», neun Felder
    // weiter unten, und nichts sagte das: wer ausschaltete und die Seite verliess, blieb öffentlich. Er steht darum vor
    // dem Formular, nicht mehr darin.
    // Dritte Runde: er wird während des Speicherns nicht gesperrt («disabled» nahm ihm in Chromium und Firefox den
    // Tastaturfokus) und nie ersetzt. Wer in der Zeit noch einmal umschaltet, verliert nichts: sobald die Antwort da
    // ist, wird gespeichert, was der Schalter dann zeigt. Und er sagt nur, was er weiss, siehe PAGE_WAIT oben.
    var pageT = toggle(I18N.t("me.edit.publicPage", "Show my public page"), me.public_page), box = pageT.input;
    var fPg = el("div", "field me__page"); fPg.appendChild(pageT);
    var pgHelp = el("span", "help", I18N.t("me.edit.publicPageHelp", "Off: nobody outside the platform's team can open your profile, and the platform's search does not find you. On: your name, what you fill in below, your public journal entries and public files are on a page anyone can open, at /p/{id}. A published module carries your name either way. This switch saves at once.", { id: me.id })
      + (me.name ? "" : " " + I18N.t("me.edit.publicPageHelpNoName", "Your account has no name yet: the page appears only once you have saved a name below.")));
    if (held) { pgHelp = holdNote(); box.setAttribute("aria-describedby", "me-hold me-hold-effect"); }   // am Schalter vorgelesen: was ist und was es heisst
    else { pgHelp.id = "me-page-help"; box.setAttribute("aria-describedby", "me-page-help"); }
    fPg.appendChild(pgHelp);
    var pgOut = live(); fPg.appendChild(pgOut);
    var ctl = {}, pgBusy = false, pgStale = false, pgCur = null, pgPromised = false;
    var pgChosen = false;   // der Schalter zeigt, was die Person hier gewählt hat (nicht, was die Seite aus dem Dienst gelesen hat)
    var pgWish = null;      // ihre letzte Wahl, solange die Seite nicht weiss, was daraus geworden ist; sonst null
    pageCtl = ctl;                                                    // ab jetzt gilt dieser Schalter; einer von vor dem Zeichnen handelt nicht mehr
    function pgAlive() { return pageCtl === ctl; }
    function pgSay(kind, text, promise) { pgPromised = !!promise; note(pgOut, kind, text + (promise || "")); }
    function pgBusyNow(on) { pgBusy = on; if (on) box.setAttribute("aria-busy", "true"); else box.removeAttribute("aria-busy"); }
    // Der Hinweis unter dem Schalter, solange das Team die Seite zurückhält (029): dass es so ist, warum, was das heisst und
    // wohin ein Widerspruch geht. Er steht anstelle des Satzes, der den Schalter erklärt («a page anyone can open»).
    function holdNote() {
      var n = el("div", "pfh");
      var head = el("p", "pfh__t", I18N.t("me.hold.title", "Your public page is on hold: the team has taken it out of public view.")); head.id = "me-hold"; n.appendChild(head);
      n.appendChild(el("p", "pfh__r", I18N.t("me.hold.reason", "Reason given by the team, {date}: {reason}", { date: when(held.since), reason: held.reason })));
      var effect = el("p", null, I18N.t("me.hold.effect", "Nobody else can open your page, your public files or your picture, and the search does not find you. Until the team lifts the hold, no invitation goes out in your name, and you cannot change the text of a published module. Nothing was changed or deleted: you can still read, change, download and erase what is in your account. This switch saves at once, but switching the page on does not lift the hold.")); effect.id = "me-hold-effect"; n.appendChild(effect);
      var where = I18N.t("me.hold.object", "If you object, write to {mail} and say why. A person on our team decides about it. A large language model (LLM) can read the mail too.", { mail: "\u0000" }).split("\u0000"), p = el("p"), a = el("a", null, "info@entrosana.com");
      a.href = "mailto:info@entrosana.com?subject=" + encodeURIComponent("Hold: https://entrosana.app/p/" + me.id);
      p.appendChild(document.createTextNode(where[0])); p.appendChild(a); p.appendChild(document.createTextNode(where[1] || "")); n.appendChild(p);
      return n;
    }
    // In den Reitern mit Dateien und Journal: derselbe Umstand in einem Satz.
    function holdHere(sec) { if (held) sec.appendChild(el("p", "quiet pfh__here", I18N.t("me.hold.here", "While the team's hold stands, only you see what is public here. The reason is under «Profile»."))); }
    // Ohne Namen gibt es keine Seite, auch eingeschaltet nicht (publicProfile im Dienst): das steht im Satz.
    function pgState(on) { return on && held ? I18N.t("me.hold.isOn", "Your public page is switched on, but the team's hold keeps it out of public view.") : !on ? I18N.t("me.edit.publicPageIsOff", "Your public page is off.") : me.name ? I18N.t("me.edit.publicPageIsOn", "Your public page is on.") : I18N.t("me.edit.publicPageIsOnNoName", "Your public page is switched on; it appears once you have saved a name."); }
    function pgSaved(on) { return on && held ? I18N.t("me.hold.savedOn", "Saved: your public page is switched on, but the team's hold keeps it out of public view.") : !on ? I18N.t("me.edit.publicPageOff", "Saved: your public page is off.") : me.name ? I18N.t("me.edit.publicPageOn", "Saved: your public page is on.") : I18N.t("me.edit.publicPageOnNoName", "Saved. Your public page appears once you have saved a name."); }
    // Ist noch eine Speicherung unterwegs, die etwas anderes will, als gerade gespeichert ist, kann sich der Stand noch ändern: das sagen.
    function pgOnTheWay(stored) { return pagePending.some(function (x) { return x.want !== stored; }) ? " " + I18N.t("me.edit.publicPagePending", "An earlier save is still on its way; this line changes if it arrives.") : ""; }
    var pgEarlier = function () { return I18N.t("me.edit.publicPageEarlier", "An earlier save has arrived."); };
    // Der Dienst hält stored; want wollte die Speicherung, um die es ging; lead sagt, was mit ihr war.
    function pgSettled(stored, want, lead) {
      me.public_page = stored; viewButton();
      if (stored === want && box.checked !== want) return pgSave();   // angekommen, aber inzwischen umgeschaltet: das gilt und wird gespeichert
      pgBusyNow(false); pgWish = null;                                // die Seite weiss jetzt, was gespeichert ist, und sagt es
      if (stored === want) return pgSay("ok", pgSaved(stored), pgOnTheWay(stored));
      if (box.checked === stored) return pgSay("idle", pgState(stored), pgOnTheWay(stored));   // zurückgeschaltet auf das, was gespeichert ist: nichts ist falsch
      box.checked = stored; pgChosen = false; pgSay("warn", lead + " " + pgState(stored), pgOnTheWay(stored));
    }
    // Eine ältere Speicherung ist angekommen (eine von vor dem Neuzeichnen, oder eine, auf die nicht länger gewartet
    // wurde), und der Dienst hält jetzt stored.
    function pgArrived(stored) {
      me.public_page = stored; viewButton();
      // Die ältere Speicherung hat überschrieben, was die Person zuletzt hier gewählt hat: ihre Wahl gilt, sie wird noch einmal gespeichert.
      if (box.checked !== stored && pgChosen) return pgSave();
      pgBusyNow(false); pgWish = null;
      if (box.checked !== stored) { box.checked = stored; return pgSay("warn", pgEarlier() + " " + pgState(stored), pgOnTheWay(stored)); }
      if (pgPromised) pgSay("idle", pgState(stored), pgOnTheWay(stored));   // die Zeile hatte angekündigt, dass sie sich ändert
    }
    // Nachlesen, was gespeichert ist. done(stored) zeigt und sagt es; lead steht vor dem Satz, wenn sich nichts lesen lässt.
    // Auch das Nachlesen wartet höchstens PAGE_WAIT: sonst stünde «Saving…» ohne Ende da, wenn der Dienst gar nicht antwortet.
    function pgRead(lead, done) {
      pgBusyNow(true);
      var over = false, unknown = function () {
        if (over || !pgAlive()) return; over = true; clearTimeout(timer);
        // Der Schalter geht zurück auf das, was die Seite zuletzt gelesen hat, und die Wahl ist vergessen (vierte Runde,
        // dritte Prüfung N2). Vorher ging sie beim Verlassen der Seite doch noch hinaus: der Schalter zeigte «aus», die
        // Seite sagte «Not saved», und ein Besucher bekam die Seite. Nur wenn die Wahl ist, was der Schalter jetzt zeigt
        // (hin und zurück, solange die erste Speicherung lief), bleibt sie: dann hält der Dienst vielleicht das Gegenteil.
        pgBusyNow(false); box.checked = !!me.public_page; pgChosen = false; if (pgWish !== box.checked) pgWish = null;
        pgSay("warn", (lead ? lead + " " : "") + I18N.t("me.edit.publicPageUnknown", "The platform could not be asked what is stored; reload this page to see whether your public page is on."));
      };
      var timer = setTimeout(unknown, PAGE_WAIT);
      api("/api/me").then(function (r) {
        if (over || !pgAlive()) return;
        if (r.s !== 401 && (r.s !== 200 || typeof r.j.public_page !== "boolean")) return unknown();
        over = true; clearTimeout(timer);
        if (r.s === 401) { pgBusyNow(false); box.checked = !!me.public_page; pgChosen = false; pgWish = null; return pgSay("warn", I18N.sentence(I18N.otherAccount(token(), shown)) || I18N.t("me.edit.publicPageSignedOut", "Your sign-in on this device has ended, so nothing can be saved or read here. Sign in again in a second tab, then try again here.")); }
        if (pgStale) { pgStale = false; return pgRead(lead, done); }   // während des Lesens kam eine ältere Speicherung an: noch einmal
        done(r.j.public_page);
      }, unknown);
    }
    function pgSave() {
      var x = { want: box.checked, late: false }; pgCur = x; pagePending.push(x);
      pgBusyNow(true); pgSay("idle", I18N.t("me.saving", "Saving…"));
      var notSaved = function (error) { return I18N.t("me.edit.publicPageNotSaved", "Not saved: {error}.", { error: error }); };
      var after = function (x2) { return function (stored) { pgSettled(stored, x2.want, x2.lead); }; };
      // Keine Antwort innert PAGE_WAIT: nicht länger «Saving…», sondern nachlesen und sagen, was gespeichert ist.
      var timer = setTimeout(function () {
        if (!pgAlive() || pgCur !== x) return;
        x.late = true; pgCur = null; x.lead = I18N.t("me.edit.publicPageNoAnswer", "No answer from the platform within {n} seconds.", { n: PAGE_WAIT / 1000 });
        pgRead(x.lead, after(x));
      }, PAGE_WAIT);
      // Die Antwort ist da, oder die Anfrage ist gescheitert. next() nur, wenn dieser Schalter noch gilt und noch auf sie wartet.
      var end = function (next) {
        clearTimeout(timer); pagePending.splice(pagePending.indexOf(x), 1);
        if (!pgAlive()) { if (pageCtl) pageCtl.arrived(); return; }   // inzwischen neu gezeichnet: der neue Schalter liest nach
        if (x.late || pgCur !== x) return ctl.arrived();
        pgCur = null; next();
      };
      // keepalive (vierte Runde): die Speicherung kommt an, auch wenn die Person die Seite verlässt, während sie unterwegs
      // ist. WebKit gibt sie sonst auf, sobald die Person einem Verweis folgt: «aus» kam so nie an (gemessen).
      api("/api/me", { method: "PATCH", keepalive: true, body: JSON.stringify({ public_page: x.want }) }).then(function (r) {
        end(function () {
          if (r.s === 200 && r.j.public_page === x.want) {
            // Der eigenen Antwort ist nur zu trauen, wenn keine ältere Speicherung mehr unterwegs ist oder eben ankam.
            if (!pagePending.length && !pgStale) return pgSettled(x.want, x.want, null);
            // Sonst nachlesen. Hat eine ältere diese hier schon überschrieben, gilt, was die Person eben gewählt hat: noch einmal speichern.
            pgStale = false; x.lead = pgEarlier();
            return pgRead(x.lead, function (stored) { if (stored !== x.want && box.checked === x.want) return pgSave(); pgSettled(stored, x.want, x.lead); });
          }
          // Ein 200 ohne die erwartete Antwort (etwa die Seite eines Zwischenrechners): gesagt wird das, nicht «200».
          x.lead = notSaved(r.s === 200 ? I18N.t("me.edit.publicPageOddAnswer", "the platform's answer could not be read") : why(r)); pgRead(x.lead, after(x));
        });
      }, function () { end(function () { x.lead = notSaved(I18N.t("me.edit.publicPageUnreachable", "the platform's server is not reachable")); pgRead(x.lead, after(x)); }); });
    }
    ctl.arrived = function () {
      if (pgBusy) { pgStale = true; return; }   // eine Speicherung oder ein Nachlesen läuft: danach wird noch einmal gelesen
      pgRead(null, pgArrived);
    };
    ctl.leave = function () {
      if (pgWish === null) return;
      try { fetch("/api/me", { method: "PATCH", keepalive: true, headers: headers(true), body: JSON.stringify({ public_page: pgWish }) }); } catch (e) {}
    };
    box.addEventListener("change", function () { if (!pgAlive()) return; pgChosen = true; pgWish = box.checked; if (!pgBusy) pgSave(); });
    // Nach dem Zeichnen (ein Augenblick später, damit die Zeile als Änderung vorgelesen wird): «Save profile» hat einem
    // Konto mit eingeschalteter Seite eben den Namen gegeben, also ist die Seite jetzt für alle da; oder eine
    // Speicherung von vor dem Zeichnen ist noch unterwegs und kann den Stand noch ändern.
    var pgFirst = pageFlash && me.name && me.public_page && held ? ["ok", pgSaved(true), ""] : pageFlash && me.name && me.public_page ? ["ok", I18N.t("me.edit.publicPageNowPublic", "Saved. With your name saved, your public page is public now: anyone can open it at /p/{id}.", { id: me.id }), ""]
      : pgOnTheWay(!!me.public_page) ? ["idle", pgState(!!me.public_page), pgOnTheWay(!!me.public_page)] : null;
    pageFlash = null;
    if (pgFirst) setTimeout(function () { if (pgAlive() && !pgBusy && !pgOut.textContent) pgSay(pgFirst[0], pgFirst[1], pgFirst[2]); }, 300);
    edit.insertBefore(fPg, nf);
    var own = typed && typed.id === me.id ? typed : null, tv = textVersions(me, { about: fA, place: fP, bio: fB }, own && own.t, touched);   // was es je Sprache gibt
    var fs1 = el("fieldset"); [fN, fO, fR, tv.el, fC, fW, fL].forEach(function (f) { fs1.appendChild(f); }); nf.appendChild(fs1);
    var na = el("div", "actions"), nb = el("button", "btn", I18N.t("me.edit.save", "Save profile")); nb.type = "submit"; na.appendChild(nb);
    nf.appendChild(na); var nout = live(); nf.appendChild(nout);
    // Verglichen wird mit dem, was die Felder gleich nach dem Zeichnen zeigen: wer alles zurücknimmt, hat nichts Offenes mehr (K1).
    var IN = { name: nameIn, org: orgIn, role: roleIn, contact: contactIn, website: webIn };
    function now() { var x = { langs: picker.value() }; Object.keys(IN).forEach(function (k) { x[k] = IN[k].value; }); return x; }
    function same(a, b) { return JSON.stringify(a) === JSON.stringify(b); }
    var clean = now();
    function changed() { var x = now(), v = {}; Object.keys(x).forEach(function (k) { if (!same(x[k], clean[k])) v[k] = x[k]; }); return Object.keys(v).length ? v : null; }
    function touched() {
      var before = !!typed, v = changed(), t = tv.open() && tv.draft(); typed = v || t ? { id: me.id, v: v || {}, t: t } : null;
      if (typed && !before) note(nout, "idle", I18N.t("me.portfolio.dirty", "Not saved yet.")); else if (!typed && before) nout.textContent = "";
    }
    if (own) {   // die Seite hat sich neu gezeichnet, während hier etwas getippt war
      Object.keys(IN).forEach(function (k) { if (k in typed.v) IN[k].value = typed.v[k]; }); if (typed.v.langs) picker.set(typed.v.langs);
      if (!changed() && !tv.open()) typed = null; else note(nout, "idle", I18N.t("me.portfolio.dirtyKept", "Not saved yet: what you typed here is still only on this page."));
    } else typed = null;
    Object.keys(IN).forEach(function (k) { IN[k].addEventListener("input", touched); }); picker.changed = touched;
    var flash = savedFlash; savedFlash = null;
    if (flash) setTimeout(function () { if (!nf.isConnected) return; if (onSave && (!document.activeElement || document.activeElement === document.body)) nb.focus({ preventScroll: true }); if (!nout.textContent) note(nout, "ok", flash); }, 300);
    nf.addEventListener("submit", function (ev) {
      ev.preventDefault(); var v = nameIn.value.trim();
      if (v.length < 2) { bad(fN, I18N.t("me.edit.badName", "At least two characters.")); return; }
      var w = webIn.value.trim(); if (w && !/^https:\/\/\S+$/.test(w)) { bad(fW, I18N.t("me.edit.badWebsite", "An https:// link.")); return; }
      var cmail = contactIn.value.trim(); if (cmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cmail)) { bad(fC, I18N.t("me.edit.badContact", "An e-mail address, or leave it empty.")); return; }
      // Hinaus geht nur, was hier geändert wurde (2026-12-28): sonst schriebe diese Seite über, was inzwischen auf einem anderen Gerät gespeichert wurde.
      if (tv.missing()) return;
      var send = changed(), texts = tv.body(); if (!send && !texts) return refresh(nout); send = send || {};
      Object.keys(send).forEach(function (k) { if (typeof send[k] === "string") send[k] = send[k].trim(); });
      var unlock = lock(nb), sent = now(), stored = tv.sending(); note(nout, "idle", I18N.t("me.saving", "Saving…"));
      api("/api/me", { method: "PATCH", body: JSON.stringify(Object.assign({}, send, texts)) })
        .then(function (r) {
          unlock();
          if (r.s === 200) {
            // Was der Dienst jetzt hat, ist der neue Stand der Felder, auch wenn sich die Seite gleich nicht neu lesen lässt: wer dann den alten Text wieder hinschrieb,
            // drückte «Save profile», und es ging nichts hinaus (zehnter Leser).
            Object.keys(send).forEach(function (k) { clean[k] = sent[k]; }); inSign("name", v);
            // Ein Dienst, der keine Fassungen kennt (die Version davor, nach einem Weg zurück), übergeht sie und nennt in der Antwort keine. Die Seite bleibt dann, wie sie ist, und sagt es.
            if (texts && (texts.texts || "text_lang" in texts) && !r.j.texts) { touched(); note(nout, "warn", I18N.t("me.portfolio.dirtyKept", "Not saved yet: what you typed here is still only on this page.")); return; }
            var empty = stored(); touched(); pageFlash = !me.name; savedFlash = [SAVED, empty].filter(Boolean).join(" "); refresh(nout, savedFlash);
          }
          // Inzwischen ist eine andere Fassung die erste: durch ein anderes Gerät, oder weil die Antwort auf das letzte Speichern nie ankam. Die Seite liest neu; was hier getippt
          // ist, steht danach noch da, als nicht gespeichert. Ist nichts mehr offen, steht «Saved.» da.
          else if (r.s === 409) { touched(); savedFlash = SAVED; refresh(nout); }
          else note(nout, "warn", I18N.t("me.notSaved", "Not saved: {error}.", { error: why(r) })); })
        .catch(function () { unlock(); note(nout, "warn", I18N.t("me.unreachable", "The platform's server is not reachable right now.")); });
    });
    // Profilbild: Datei wählen, im Browser auf 256 px verkleinern, als JPEG senden (data:-URL, siehe 2026-09-09).
    var pic = el("div", "actions me__pic"); var fileIn = el("input"); fileIn.type = "file"; fileIn.accept = "image/*"; fileIn.hidden = true; fileIn.setAttribute("aria-label", I18N.t("me.pic.choose", "Choose a picture"));
    var pb = el("button", "btn btn--ghost", me.avatar ? I18N.t("me.pic.change", "Change picture") : I18N.t("me.pic.add", "Add a picture")); pb.type = "button"; pb.addEventListener("click", function () { fileIn.click(); });
    var pout = live(); pic.appendChild(pb);
    if (me.avatar) { var rb = el("button", "btn btn--ghost", I18N.t("me.pic.remove", "Remove picture")); rb.type = "button"; rb.addEventListener("click", function () { api("/api/me/avatar", { method: "DELETE" })
      .then(function (r) { if (r.s === 200) { inSign("avatar", null); refresh(pout, SAVED); } else note(pout, "warn", I18N.t("me.notSaved", "Not saved: {error}.", { error: why(r) })); },   // bis 28.12. geschah bei einer Absage nichts, ohne ein Wort
        function () { note(pout, "warn", I18N.t("me.unreachable", "The platform's server is not reachable right now.")); }); }); pic.appendChild(rb); }
    pic.appendChild(fileIn); edit.insertBefore(pout, edit.firstChild); edit.insertBefore(pic, edit.firstChild);   // Bild zuoberst (2026-12-26): der Knopf stand unter «Save profile» am Ende des Formulars
    fileIn.addEventListener("change", function () {
      var f = fileIn.files && fileIn.files[0]; if (!f) return;
      if (!/^image\//.test(f.type)) { note(pout, "warn", I18N.t("me.pic.notImage", "This browser does not recognise that file as a picture. A JPEG, PNG or WebP picture works.")); return; }
      note(pout, "idle", I18N.t("me.pic.reading", "Reading the picture…"));
      var rd = new FileReader();
      rd.onerror = function () { note(pout, "warn", I18N.t("me.pic.readFile", "The browser could not read that file.")); };
      rd.onload = function () {
        var im = new Image();
        im.onload = function () {
          var S = 256, c = document.createElement("canvas"); c.width = S; c.height = S; var g = c.getContext("2d");
          var w = im.naturalWidth || im.width, h = im.naturalHeight || im.height;
          if (!w || !h) { note(pout, "warn", I18N.t("me.pic.readImage", "The browser could not read that image.")); return; }
          var s = Math.min(w, h), sx = (w - s) / 2, sy = (h - s) / 2;
          g.fillStyle = "#fff"; g.fillRect(0, 0, S, S); g.drawImage(im, sx, sy, s, s, 0, 0, S, S);
          var data; try { data = c.toDataURL("image/jpeg", 0.85); } catch (e) { note(pout, "warn", I18N.t("me.pic.convert", "The browser could not convert that image.")); return; }
          note(pout, "idle", I18N.t("me.pic.uploading", "Uploading…"));
          api("/api/me/avatar", { method: "POST", body: JSON.stringify({ data: data, type: "image/jpeg" }) })
            .then(function (r) { if (r.s === 200) { inSign("avatar", r.j.avatar); refresh(pout, SAVED); } else note(pout, "warn", I18N.t("me.notSaved", "Not saved: {error}.", { error: why(r) })); })
            .catch(function () { note(pout, "warn", I18N.t("me.unreachable", "The platform's server is not reachable right now.")); });
        };
        im.onerror = function () { note(pout, "warn", I18N.t("me.pic.formats", "The browser could not read that image. JPEG, PNG or WebP work best.")); };
        im.src = rd.result;
      };
      rd.readAsDataURL(f); fileIn.value = "";
    });

    // ---------------------------------------------------------------- rechts
    var main = el("div", "pf__main"); pf.appendChild(main);
    // Reiter rechts: My work, Profile, Account, Invite, für das Team Review. Das Konto stand vorher
    // als Kastenstapel unter dem Profil (Kritik des Eigentümers, 2026-09-10). Seit 2026-12-26 hat jede Aufgabe
    // genau einen Ort: Profil und Einladen sind eigene Reiter, und die Knöpfe links öffnen den Reiter gleichen Namens.
    var TABS = [["work", I18N.t("me.tab.work", "My work")], ["profile", I18N.t("me.tab.profile", "Profile")], ["account", I18N.t("me.tab.account", "Account")], ["invite", I18N.t("me.tab.invite", "Invite")]].concat(team ? [["team", I18N.t("me.tab.review", "Review")]] : []);
    var tabs = el("div", "tabs"), panes = {}, tabBtn = {};
    // Reiter, wie Hilfsmittel sie erwarten (vierte Runde, dritte Prüfung N5; dasselbe Muster wie die Gebiete auf /modules,
    // assets/cards.js). Die Knöpfe trugen role=tab, standen aber in keiner tablist, und nichts sagte, welches Fach zu
    // welchem Reiter gehört. Jetzt: die Zeile ist eine tablist mit Namen, jeder Reiter nennt sein Fach (aria-controls),
    // jedes Fach ist ein tabpanel mit dem Namen seines Reiters. In der Tab-Reihenfolge steht nur der gewählte Reiter;
    // Pfeil links und rechts, Pos1 und Ende wechseln ihn und nehmen den Fokus mit. Die Adressen (#profile, #account,
    // #invite) bleiben, wie sie waren: show() schreibt sie wie bisher.
    tabs.setAttribute("role", "tablist"); tabs.setAttribute("aria-label", I18N.t("me.eyebrow", "Your account"));
    TABS.forEach(function (d, i) {
      var b = el("button", "tabs__b", d[1]); b.type = "button"; b.setAttribute("role", "tab"); b.id = "me-tab-" + d[0]; b.setAttribute("aria-controls", "me-pane-" + d[0]);
      b.addEventListener("click", function () { show(d[0]); });
      b.addEventListener("keydown", function (ev) {
        var to = ev.key === "ArrowRight" ? i + 1 : ev.key === "ArrowLeft" ? i - 1 : ev.key === "Home" ? 0 : ev.key === "End" ? TABS.length - 1 : null;
        if (to === null || ev.altKey || ev.ctrlKey || ev.metaKey) return;
        ev.preventDefault(); to = TABS[(to + TABS.length) % TABS.length][0]; show(to); tabBtn[to].focus();
      });
      tabs.appendChild(b); tabBtn[d[0]] = b;
      var pn = el("div", "me__pane"); pn.hidden = true; pn.id = "me-pane-" + d[0]; pn.setAttribute("role", "tabpanel"); pn.setAttribute("aria-labelledby", b.id); panes[d[0]] = pn;
    });
    main.appendChild(tabs); TABS.forEach(function (d) { main.appendChild(panes[d[0]]); });
    function show(key, anchor) {
      if (!panes[key]) key = "work";
      TABS.forEach(function (d) { var on = d[0] === key; panes[d[0]].hidden = !on; tabBtn[d[0]].classList.toggle("is-on", on); tabBtn[d[0]].setAttribute("aria-selected", String(on)); tabBtn[d[0]].tabIndex = on ? 0 : -1; });
      try { history.replaceState(history.state, "", "/me" + (key === "work" ? "" : "#" + key)); } catch (e) {}
      if (anchor) { var a = document.getElementById(anchor); if (a) a.scrollIntoView({ block: "start" }); }
    }
    var pane = panes.profile;
    psect(I18N.t("me.profile.title", "Profile"), null, null, I18N.t("me.profile.sub", "What others see on your public page. Your sign-in address stays private.")).appendChild(edit);
    // Portfolio (028, 2026-12-27): Links, Werke, Abschnitte der Seite und «Person oder Organisation» zeichnet assets/portfolio.js.
    if (window.__portfolioForm) window.__portfolioForm({ me: me, api: api, el: el, field: field, bad: bad, note: note, live: live, why: why, toggle: toggle, psect: psect, form: nf, person: [fO, fR], fields: { name: fN, about: fA, bio: fB } });
    pane = panes.work;
    function psect(title, rightText, rightHref, sub) {
      var s = el("div", "psect"), h = el("div", "psect__h"); h.appendChild(el("h2", null, title));
      // Rechts ein klarer Knopf mit dem Namen der Funktion statt einer leisen Zeile (Wunsch des Eigentümers, 2026-09-11).
      if (rightText) { var r = el(rightHref ? "a" : "span", rightHref ? "btn btn--ghost btn--sm" : null, rightText); if (rightHref) r.href = rightHref; h.appendChild(r); }
      s.appendChild(h); if (sub) s.appendChild(el("p", "psect__s", sub)); pane.appendChild(s); return s;
    }
    function row(href, title, sub, right, rightOk) {
      var a = el(href ? "a" : "div", "row2"); if (href) a.href = href;
      a.appendChild(el("span", "row2__t", title)); a.appendChild(el("span", "row2__s", sub || ""));
      var m = el("span", "row2__m"); if (rightOk) { m.appendChild(el("span", "ok", right)); } else m.textContent = right || "";
      a.appendChild(m); return a;
    }
    // Dieselbe Zählung wie auf dem Arbeitsplatz (K6, 2026-12-27). Vorher zählten auch die drei Vorschläge, die dort jeder neue Browser bekommt («3 · 21 open»,
    // ohne dass jemand etwas angefangen hatte), und eine Checkliste von /contribute zweimal: als Datei und auf dem Brett.
    var begun = hub ? hub.projects() : [], openSteps = begun.reduce(function (n, p) { return n + p.steps.filter(function (s) { return !s.checked; }).length; }, 0);
    var ledeParts = [];

    // Module zuoberst.
    if (me.standing !== "collector") {
      var sm = psect(I18N.t("me.modules.title", "Modules"), I18N.t("me.modules.edit", "Edit modules"), "/me/modules", I18N.t("me.modules.sub", "Published under your name. Proposals you sent are listed under Documents."));
      var ml = el("div", "rowlist"); sm.appendChild(ml); ml.appendChild(el("p", "quiet", I18N.t("me.loading", "Loading…")));
      var STATE = { finished: I18N.t("me.modules.state.finished", "finished"), available: I18N.t("me.modules.state.finished", "finished"), development: I18N.t("me.modules.state.development", "in development"), idea: I18N.t("me.modules.state.idea", "an idea"), running: I18N.t("me.modules.state.running", "running") };
      api("/api/me/modules").then(function (r) {
        if (r.s !== 200) throw new Error("no list");   // ein Fehler des Dienstes ist keine leere Liste (zweite Durchsicht): der Satz steht im catch
        ml.textContent = ""; var items = r.j.items || [];
        if (r.j.team) sm.insertBefore(el("p", "quiet", I18N.t("me.modules.team", "As the owner you can edit every module in the catalogue.")), ml);
        if (!items.length) { var np = el("p", "quiet"); np.appendChild(document.createTextNode(I18N.t("me.modules.empty.before", "No published module under your name yet. "))); var npa = el("a", null, I18N.t("me.modules.empty.link", "Propose a module")); npa.href = "/contribute/submit"; np.appendChild(npa); np.appendChild(document.createTextNode(I18N.t("me.modules.empty.after", " to start one."))); ml.appendChild(np); return; }
        items.forEach(function (m) { var r = row(m.url, I18N.t("cat.modules." + m.slug + ".title", m.title), [I18N.area(m.area), I18N.tn("me.modules.points", m.points, "{count} point", "{count} points")].filter(Boolean).join(" · "), STATE[m.state] || m.state || "", /finished|available|running/.test(m.state || "")); I18N.asEnglish(r.firstChild); ml.appendChild(r); });
      }).catch(function () { ml.textContent = ""; ml.appendChild(el("p", "quiet", I18N.t("me.modules.unreachable", "The platform's server is not reachable; the list waits."))); });
    }

    // Oversight: Zahl und Weg, die Listen selbst stehen in der Leiste.
    var so = psect(I18N.t("me.oversight.title", "Overview"), I18N.t("me.oversight.open", "Open projects"), "/projects", I18N.t("me.oversight.sub", "Your projects are in the menu, your services on their own page."));
    var ol = el("div", "rowlist"); so.appendChild(ol);
    ol.appendChild(row("/projects", I18N.t("me.oversight.projects", "Projects"), I18N.t("me.oversight.projectsSub", "on this device, with their steps"), openSteps ? I18N.tn("me.oversight.projectsOpen", openSteps, "{n} · {open} open step", "{n} · {open} open steps", { n: begun.length, open: openSteps }) : String(begun.length)));
    var svcRow = row("/services", I18N.t("me.oversight.services", "Running services"), I18N.t("me.oversight.servicesSub", "what you asked the platform to watch"), "—"); ol.appendChild(svcRow);
    api("/api/me/services").then(function (r) { if (r.s === 200) svcRow.querySelector(".row2__m").textContent = String((r.j.items || []).length); }).catch(function () {});
    var oa = el("div", "actions"); var np2 = el("a", "btn btn--ghost", I18N.t("me.oversight.new", "New project")); np2.href = "/project?new=1"; oa.appendChild(np2); so.appendChild(oa);

    // Schalter «sichtbar» als Baustein für Journal und Dateien.
    function toggle(labelText, on) { var w = el("label", "toggle"); var cb = el("input"); cb.type = "checkbox"; cb.autocomplete = "off";   // nach «Zurück» stellt der Browser sonst die frühere Stellung wieder her, und der Schalter zeigte nicht, was gespeichert ist
      cb.checked = !!on; var tr = el("span", "toggle__track"); tr.appendChild(el("span", "toggle__dot")); w.appendChild(cb); w.appendChild(tr); w.appendChild(el("span", "toggle__label", labelText)); w.input = cb; return w; }
    // Journal: Formular, dann die Zeitleiste mit den bisherigen Handlungen.
    var sj = psect(I18N.t("me.journal.title", "Journal"), null, null, I18N.t("me.journal.sub", "What you learned, tried, changed. Public entries appear on your public page while the page and its section «Journal» are on; private ones stay with your account."));
    holdHere(sj);
    var jf = el("form"); jf.noValidate = true; var jta = el("textarea"); jta.rows = 3; jta.maxLength = 2000; keep("entry", me.id, jta);
    var fJ = field(I18N.t("me.journal.new", "New entry"), jta, null); jf.appendChild(fJ);
    var pubWrap = el("label", "toggle"); var pubCb = el("input"); pubCb.type = "checkbox"; pubCb.autocomplete = "off"; pubCb.checked = false;   /* privat, bis jemand es anders will (2026-12-27) */ var ptr = el("span", "toggle__track"); ptr.appendChild(el("span", "toggle__dot")); pubWrap.appendChild(pubCb); pubWrap.appendChild(ptr); pubWrap.appendChild(el("span", "toggle__label", I18N.t("me.journal.visible", "Visible on my public profile"))); jf.appendChild(pubWrap);
    var ja = el("div", "actions"); var jb = el("button", "btn", I18N.t("me.journal.add", "Add entry")); jb.type = "submit"; ja.appendChild(jb); jf.appendChild(ja); var jout = live(); jf.appendChild(jout); sj.appendChild(jf);
    var jl = el("div", "tl"); sj.appendChild(jl);
    function paintJournal() {
      api("/api/me/journal").then(function (r) {
        if (r.s !== 200) throw new Error("no list");
        jl.textContent = ""; var items = r.j.items || [];
        if (!items.length) { jl.appendChild(el("p", "quiet", I18N.t("me.journal.empty", "No entries yet."))); return; }
        items.forEach(function (e) {
          var d = el("div", "tl__d"); d.id = "j" + e.id;
          d.appendChild(el("span", "tl__k", dayLabel(e.created) + " " + timeOf(e.created) + (e.updated ? " · " + I18N.t("me.journal.edited", "edited") : "") + (e.public ? "" : " · " + I18N.t("me.journal.private", "private"))));
          var txt = el("p", "tl__t", e.text); d.appendChild(txt);
          // Ein Knopf «Edit» je Eintrag: Text, Sichtbarkeit und Löschen an einem Ort (Wunsch des Eigentümers, 2026-09-11).
          var acts = el("div", "tl__acts"); var ed = el("button", "btn btn--ghost btn--sm", I18N.t("me.action.edit", "Edit")); ed.type = "button";
          ed.addEventListener("click", function () {
            var open = d.querySelector(".edit-panel"); if (open) { open.remove(); txt.hidden = false; return; }
            var p = el("form", "edit-panel"); p.noValidate = true;
            var ta = el("textarea"); ta.value = e.text; ta.rows = 3; ta.maxLength = 2000; watch("entry " + e.id, me.id, ta); var fE = field(I18N.t("me.journal.entry", "Entry"), ta, null); p.appendChild(fE);
            var vis = toggle(I18N.t("me.journal.visible", "Visible on my public profile"), e.public); p.appendChild(vis);
            var a2 = el("div", "actions"); var sv = el("button", "btn", I18N.t("me.action.save", "Save")); sv.type = "submit"; var cn = el("button", "btn btn--ghost", I18N.t("me.action.cancel", "Cancel")); cn.type = "button"; var dl = el("button", "btn btn--danger", I18N.t("me.journal.delete", "Delete entry")); dl.type = "button";
            cn.addEventListener("click", function () { p.remove(); txt.hidden = false; ed.focus(); });   // der Fokus geht mit dem Feld verloren: zurück zum Knopf, der es geöffnet hat
            dl.addEventListener("click", function () { if (!confirm(I18N.t("me.journal.deleteConfirm", "Delete this entry? This cannot be undone."))) return; change("/api/me/journal/" + e.id, { method: "DELETE" }, po, dl, paintJournal, notDeleted); });
            var po = live(); a2.appendChild(sv); a2.appendChild(cn); a2.appendChild(dl); p.appendChild(a2); p.appendChild(po);
            p.addEventListener("submit", function (ev) { ev.preventDefault(); var v = ta.value.trim(); if (!v) { bad(fE, I18N.t("me.journal.writeFirst", "Write a line first.")); return; } change("/api/me/journal/" + e.id, { method: "PATCH", body: JSON.stringify({ text: v, public: vis.input.checked }) }, po, sv, paintJournal); });
            txt.hidden = true; d.insertBefore(p, acts); ta.focus();
          });
          acts.appendChild(ed); d.appendChild(acts); jl.appendChild(d);
        });
      }).catch(function () { jl.textContent = ""; jl.appendChild(el("p", "quiet", I18N.t("me.journal.unreachable", "The platform's server is not reachable; entries wait."))); });
    }
    jf.addEventListener("submit", function (ev) { ev.preventDefault(); var v = jta.value.trim(); if (!v) { bad(fJ, I18N.t("me.journal.writeFirst", "Write a line first.")); return; } var unlock = lock(jb); note(jout, "idle", I18N.t("me.saving", "Saving…"));
      api("/api/me/journal", { method: "POST", body: JSON.stringify({ text: v, public: pubCb.checked }) }).then(function (r) { unlock(); if (r.s === 201) { gone("entry", jta); jout.textContent = ""; paintJournal(); } else note(jout, "warn", I18N.t("me.notSaved", "Not saved: {error}.", { error: why(r) })); }).catch(function () { unlock(); note(jout, "warn", I18N.t("me.unreachable", "The platform's server is not reachable right now.")); }); });
    paintJournal();

    // Dokumente: was gesendet wurde, was gehostet wird, was auf dem Gerät liegt.
    var sd = psect(I18N.t("me.docs.title", "Documents"), null, null, I18N.t("me.docs.sub", "Files you keep on the platform, what you sent, and checklists stored in this browser."));
    holdHere(sd);
    // Dateien auf dem Hub (2026-09-10): 400 MB je Konto, 50 MB je Datei, auf dem
    // eigenen Server neben den Konten. Privat, bis man eine Datei öffentlich stellt.
    function fmt(b) { return b >= 1048576 ? (b / 1048576).toFixed(b >= 10485760 ? 0 : 1) + " MB" : b >= 1024 ? Math.round(b / 1024) + " KB" : b + " B"; }
    var quota = el("p", "quiet mono", I18N.t("me.counting", "Counting…")); sd.appendChild(quota);
    var fl = el("div", "rowlist"); sd.appendChild(fl);
    // Hochladen mit Titel (Wunsch des Eigentümers, 2026-09-11): nach der Wahl der Datei
    // erscheint ein Formular mit Titel und Sichtbarkeit, erst «Upload» sendet. Jede Zeile
    // hat einen Knopf «Edit», der Titel, Sichtbarkeit und Löschen an einem Ort zeigt.
    function cleanTitle(name) { return String(name || "").replace(/\.[a-z0-9]{1,8}$/i, "").replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 60); }
    var fact = el("div", "actions"); var fileIn2 = el("input"); fileIn2.type = "file"; fileIn2.hidden = true; fileIn2.setAttribute("aria-label", I18N.t("me.files.choose", "Choose a file to upload"));
    fileIn2.accept = ".pdf,.png,.jpg,.jpeg,.webp,.gif,.md,.txt,.csv,.docx,.xlsx,.pptx,.odt,.ods,.odp,.zip";
    var upBtn = el("button", "btn btn--ghost", I18N.t("me.files.upload", "Upload a file")); upBtn.type = "button"; upBtn.addEventListener("click", function () { fileIn2.click(); });
    var fout = live(); fact.appendChild(upBtn); fact.appendChild(fileIn2); sd.appendChild(fact);
    var upForm = el("form", "edit-panel"); upForm.hidden = true; upForm.noValidate = true; sd.appendChild(upForm); sd.appendChild(fout);
    // Eine Datei, die der Dienst nur diesem Konto gibt, braucht dessen Anmeldung, und die schickt ein Verweis nicht mit (sie
    // steht in einer Kopfzeile, nicht in einem Cookie): ein Klick auf die eigene private Datei zeigte «no such file»
    // (2026-12-27). Darum holt die Seite sie und reicht sie weiter, wie den Export. Der Knopf «Edit» in derselben Zeile
    // hat seinen Klick schon für sich genommen (defaultPrevented).
    function ownFile(a, f) {
      var busy = false;
      function take(ev) {
        if (ev.defaultPrevented || ev.button > 1) return;
        ev.preventDefault(); if (busy) return; busy = true;
        var no = function (error) { note(fout, "warn", I18N.t("me.files.notFetched", "«{name}» was not downloaded: {error}.", { name: f.name, error: error })); };
        note(fout, "idle", I18N.t("me.files.fetching", "Downloading «{name}» ({size})…", { name: f.name, size: fmt(f.size) }));
        var mine = fout.firstChild, before = cleared;   // die Zeile gehört allen Dateien: geleert wird sie nur, solange die eigene Meldung dasteht (2026-12-27)
        fetch(a.href, { headers: headers() }).then(function (r) {
          // Ohne gültige Anmeldung sagt der Dienst 404, wie zu einer Datei, die es nicht gibt. Darum fragt die Seite nach, bevor sie
          // jemandem sagt, die eigene Datei sei weg (sechste Durchsicht, P1).
          if (r.status !== 200) return r.json().catch(function () { return {}; }).then(function (j) {
            var a = { s: r.status, j: j }; if (a.s !== 404) return no(why(a));
            return api("/api/me").then(function (m) { no(why(m.s === 401 ? m : a)); });
          });
          return r.blob().then(function (b) {
            if (before !== cleared) return;
            var s = document.createElement("a"); s.href = URL.createObjectURL(b); s.download = f.name; document.body.appendChild(s); s.click(); s.remove();
            setTimeout(function () { URL.revokeObjectURL(s.href); }, 60000); if (fout.firstChild === mine) fout.textContent = "";
          });
        }).catch(function () { no(I18N.t("me.files.brokeOff", "it did not arrive in full; try again")); }).then(function () { busy = false; });
      }
      a.addEventListener("click", take); a.addEventListener("auxclick", take);   // auxclick: die mittlere Taste
    }
    function paintFiles() {
      api("/api/me/files").then(function (r) {
        if (r.s !== 200) { quota.textContent = ""; return; }
        var items = r.j.items || [];
        quota.textContent = I18N.t("me.files.quota", "{used} of {quota} used · on the platform's server in Switzerland · up to {max} per file", { used: fmt(r.j.used), quota: fmt(r.j.quota), max: fmt(r.j.max_file) });
        fl.textContent = "";
        if (!items.length) { fl.appendChild(el("p", "quiet", I18N.t("me.files.empty", "No file on the platform yet."))); return; }
        // «public» heisst bei einer Datei: jeder mit dem Verweis kann sie öffnen, ob die öffentliche Seite an ist oder aus
        // (2026-12-27, zweite Runde). Bis die Seite eine Wahl wurde, stand hier «on your page» und am Schalter «Visible on
        // my public page»: wer die Seite aus hat, durfte glauben, die Datei bleibe unter sich.
        items.forEach(function (f) {
          var rr = row("/api/files/" + me.id + "/" + f.id + "/" + encodeURIComponent(f.name), f.label || cleanTitle(f.name), f.name + " · " + fmt(f.size) + " · " + when(f.created), !f.public ? I18N.t("me.files.private", "private") : held ? I18N.t("me.hold.public", "public, on hold") : I18N.t("me.files.onPage", "public"), f.public && !held);
          var m = rr.querySelector(".row2__m"); var ed = el("button", "btn btn--ghost btn--sm", I18N.t("me.action.edit", "Edit")); ed.type = "button"; m.appendChild(ed); fl.appendChild(rr);
          if (!f.public || held) ownFile(rr, f);
          ed.addEventListener("click", function (ev) {
            ev.preventDefault(); var open = rr.nextSibling; if (open && open.classList && open.classList.contains("edit-panel")) { open.remove(); return; }
            var p = el("form", "edit-panel"); p.noValidate = true;
            var ti = el("input"); ti.type = "text"; ti.maxLength = 60; ti.value = f.label || ""; ti.placeholder = cleanTitle(f.name); watch("title " + f.id, me.id, ti);
            var fT = field(I18N.t("me.files.title", "Title on your page"), ti, I18N.t("me.files.titleHelpEdit", "Short, like «CV» or «Concept Waldtag». Empty means the file name.")); p.appendChild(fT);
            var vis = toggle(I18N.t("me.files.visible", "Public: anyone with the link can open it"), f.public); p.appendChild(vis);
            var acts = el("div", "actions"); var sv = el("button", "btn", I18N.t("me.action.save", "Save")); sv.type = "submit"; var cn = el("button", "btn btn--ghost", I18N.t("me.action.cancel", "Cancel")); cn.type = "button"; var dl = el("button", "btn btn--danger", I18N.t("me.files.delete", "Delete file")); dl.type = "button";
            cn.addEventListener("click", function () { p.remove(); ed.focus(); });
            dl.addEventListener("click", function () { if (!confirm(I18N.t("me.files.deleteConfirm", "Delete «{name}» from the platform? This cannot be undone.", { name: f.name }))) return; change("/api/me/files/" + f.id, { method: "DELETE" }, po, dl, paintFiles, notDeleted); });
            var po = live(); acts.appendChild(sv); acts.appendChild(cn); acts.appendChild(dl); p.appendChild(acts); p.appendChild(po);
            p.addEventListener("submit", function (e2) { e2.preventDefault(); change("/api/me/files/" + f.id, { method: "PATCH", body: JSON.stringify({ label: ti.value.trim(), public: vis.input.checked }) }, po, sv, paintFiles); });
            rr.parentNode.insertBefore(p, rr.nextSibling); ti.focus();
          });
        });
      }).catch(function () { quota.textContent = ""; });
    }
    fileIn2.addEventListener("change", function () {
      var f = fileIn2.files && fileIn2.files[0]; fileIn2.value = ""; if (!f) return;
      if (f.size > 52428800) { note(fout, "warn", I18N.t("me.files.tooBig", "A file may have up to 50 MB; this one has {size}.", { size: fmt(f.size) })); return; }
      upForm.textContent = ""; upForm.hidden = false; fout.textContent = "";
      upForm.appendChild(el("p", "edit-panel__t", f.name + " · " + fmt(f.size)));
      var ti = el("input"); ti.type = "text"; ti.maxLength = 60; ti.value = cleanTitle(f.name); watch("file", me.id, ti);
      var fT = field(I18N.t("me.files.title", "Title on your page"), ti, I18N.t("me.files.titleHelp", "Short, like «CV» or «Concept Waldtag».")); upForm.appendChild(fT);
      var vis = toggle(I18N.t("me.files.visible", "Public: anyone with the link can open it"), false); upForm.appendChild(vis);
      var acts = el("div", "actions"); var go = el("button", "btn", I18N.t("me.files.uploadButton", "Upload")); go.type = "submit"; var cancel = el("button", "btn btn--ghost", I18N.t("me.action.cancel", "Cancel")); cancel.type = "button";
      cancel.addEventListener("click", function () { upForm.hidden = true; upForm.textContent = ""; upBtn.focus(); });
      acts.appendChild(go); acts.appendChild(cancel); upForm.appendChild(acts);
      upForm.onsubmit = function (ev) {
        ev.preventDefault(); var t = ti.value.trim(); if (!t) { bad(fT, I18N.t("me.files.needTitle", "Give the file a title.")); return; }
        var unlock = lock(go); note(fout, "idle", I18N.t("me.files.uploading", "Uploading {name} ({size})…", { name: f.name, size: fmt(f.size) }));
        var h = headers(false); h["Content-Type"] = "application/octet-stream"; h["X-File-Name"] = encodeURIComponent(f.name); h["X-File-Label"] = encodeURIComponent(t); if (vis.input.checked) h["X-Public"] = "1";
        fetch("/api/me/files", { method: "PUT", headers: h, body: f })
          .then(function (r) { return r.json().then(function (j) { return { s: r.status, j: j }; }, function () { return { s: r.ok ? 0 : r.status, j: {} }; }); })
          .then(function (r) { unlock(); if (r.s === 201) { upForm.hidden = true; upForm.textContent = ""; note(fout, "ok", r.j.item.public && held ? I18N.t("me.hold.stored", "Stored as «{name}» ({size}) and set to public. While the team's hold stands, only you can open it.", { name: r.j.item.label || r.j.item.name, size: fmt(r.j.item.size) }) : r.j.item.public ? I18N.t("me.files.storedPublic", "Stored as «{name}» ({size}), public: anyone with the link can open it.", { name: r.j.item.label || r.j.item.name, size: fmt(r.j.item.size) }) : I18N.t("me.files.storedPrivate", "Stored as «{name}» ({size}), private until you set it visible.", { name: r.j.item.label || r.j.item.name, size: fmt(r.j.item.size) })); paintFiles(); } else note(fout, "warn", I18N.t("me.files.notStored", "Not stored: {error}.", { error: why(r) })); })
          .catch(function () { unlock(); note(fout, "warn", I18N.t("me.unreachable", "The platform's server is not reachable right now.")); });
      };
      ti.focus(); ti.select();
    });
    paintFiles();
    sd.appendChild(el("p", "quiet", I18N.t("me.docs.sent", "Proposals you sent, and checklists stored in this browser:")));
    var dl2 = el("div", "rowlist"); sd.appendChild(dl2);
    api("/api/contributions?mine=1").then(function (r) {   // «Proposals you sent»: auch beim Team nur eigene
      if (r.s !== 200) throw new Error("no list");
      var items = r.j.items || [];
      if (!items.length) dl2.appendChild(el("p", "quiet", I18N.t("me.docs.none", "No proposals sent from this account yet.")));
      items.forEach(function (c) { var rr = row("/contribute/status?id=" + c.id, c.title, (c.files || []).map(function (f) { return f.label || f.url; }).join(" · "), statusWord(c.status)); dl2.appendChild(rr); });
    }).catch(function () { dl2.appendChild(el("p", "quiet", I18N.t("me.docs.unreachable", "The platform's server is not reachable; the list of proposals waits."))); });
    deviceFiles().forEach(function (p) { var rr = row(null, p.title || p.id, I18N.t("me.docs.deviceFile", "checklist in this browser"), ""); var b = el("button", "btn btn--ghost btn--sm", I18N.t("me.docs.download", "Download .md")); b.type = "button"; b.addEventListener("click", function () { hub.download(String(p.id).replace("/", "-") + ".md", hub.markdown(p)); }); rr.querySelector(".row2__m").appendChild(b); dl2.appendChild(rr); });

    // Beitragen: Sammler bewerben sich hier; alle anderen sehen ihren Stand in einer Zeile.
    var sc = psect(I18N.t("me.contrib.title", "Contributing"), I18N.t("me.contrib.open", "Open contributions"), "/contribute/status", null);
    if (me.standing === "collector") {
      var app = me.application;
      if (app && !app.decided) sc.appendChild(el("p", "note note--idle", I18N.t("me.apply.pending", "Your application from {date} is with the team. They answer by mail.", { date: when(app.created) })));
      else {
        if (app && app.outcome === "declined") sc.appendChild(el("p", "note note--warn", I18N.t("me.apply.declined", "Your application from {date} was declined: {reason} You may apply again.", { date: when(app.created), reason: app.reason || I18N.t("me.apply.noReason", "no reason recorded") })));
        sc.appendChild(el("p", "quiet", I18N.t("me.apply.intro", "Collectors keep projects and records and can send proposals. For an admitted proposal to be published under your name, the team approves you as contributor first.")));
        var af = el("form"); af.noValidate = true; var ta = el("textarea"); ta.rows = 4; ta.maxLength = 2000; ta.placeholder = I18N.t("me.apply.placeholder", "Where you work, what you would bring, and why it belongs on the platform."); keep("apply", me.id, ta);
        var fAp = field(I18N.t("me.apply.label", "Apply as contributor"), ta, I18N.t("me.apply.help", "20 to 2000 characters. The team reads it against the rules on the page «Contribute»; it reaches the team as a notice to sygnif@entrosana.com, a mailbox that a large language model (LLM) can read.")); af.appendChild(fAp);
        var aa = el("div", "actions"), ab = el("button", "btn", I18N.t("me.apply.send", "Send application")); ab.type = "submit"; aa.appendChild(ab); af.appendChild(aa); var aout = live(); af.appendChild(aout); sc.appendChild(af);
        af.addEventListener("submit", function (ev) {
          ev.preventDefault(); var v = ta.value.trim();
          if (!me.name) { note(aout, "warn", I18N.t("me.apply.nameFirst", "Set your name first; approvals and publications carry it.")); edit.hidden = false; nameIn.focus(); return; }
          if (v.length < 20) { bad(fAp, I18N.t("me.apply.tooShort", "A few sentences, at least 20 characters.")); return; }
          var unlock = lock(ab); note(aout, "idle", I18N.t("me.sending", "Sending…"));
          api("/api/me/apply", { method: "POST", body: JSON.stringify({ text: v }) }).then(function (r) { unlock(); if (r.s === 202) { gone("apply", ta); refresh(aout, I18N.t("me.apply.sent", "Your application has reached the team.")); } else note(aout, "warn", I18N.t("me.apply.notSent", "Not sent: {error}.", { error: why(r) })); }).catch(function () { unlock(); note(aout, "warn", I18N.t("me.unreachable", "The platform's server is not reachable right now.")); });
        });
      }
    } else sc.appendChild(el("p", "quiet", (EXPLAIN[me.standing] || "") + " " + I18N.t("me.contrib.propose", "You can propose a module on the page «Contribute».")));


    // ---------------------------------------------------------------- Review
    if (team) {
      pane = panes.team;
      var st = psect(I18N.t("me.review.title", "Review queue"), I18N.t("me.review.open", "Open review queue"), "/review", I18N.t("me.review.sub", "Proposals, decisions and contributor applications. Every decision needs a reason."));
      var tcount = el("p", "quiet", I18N.t("me.counting", "Counting…")); st.appendChild(tcount);
      var tlist = el("div", "rowlist"); st.appendChild(tlist);
      var tact = el("div", "actions");
      var tapp = el("a", "btn btn--ghost", I18N.t("me.review.applications", "Applications")); tapp.href = "/review?tab=applications"; tact.appendChild(tapp);
      var tmem = el("a", "btn btn--ghost", I18N.t("me.review.members", "Members")); tmem.href = "/review?tab=members"; tact.appendChild(tmem); st.appendChild(tact);
      Promise.all([api("/api/contributions"), api("/api/applications")]).then(function (rs) {
        var waiting = (rs[0].j.items || []).filter(function (c) { return ["received", "confirmed", "reviewing"].indexOf(c.status) >= 0; }).sort(function (x, y) { return y.id - x.id; });
        var apps = (rs[1].j.items || []).length;
        tcount.textContent = I18N.tn("me.review.waiting", waiting.length, "{count} proposal waiting", "{count} proposals waiting") + " · " + I18N.tn("me.review.appsOpen", apps, "{count} application open.", "{count} applications open.");
        waiting.slice(0, 8).forEach(function (c) { tlist.appendChild(row("/review?c=" + c.id, "#" + c.id + " " + c.title, [I18N.area(c.area), I18N.date(c.created, "day")].filter(Boolean).join(" · "), statusWord(c.status))); });
        var n = waiting.length + apps; if (n) tabBtn.team.appendChild(el("span", "tabs__n", String(n)));
      }).catch(function () { tcount.textContent = ""; });
    }

    // ---------------------------------------------------------------- Account
    pane = panes.invite;

    // Einladen: jedes Konto lädt per Adresse ein; die Mail trägt den Anmeldelink unter dem eigenen Namen.
    var secI = psect(I18N.t("me.invite.title", "Invite"), null, null, I18N.t("me.invite.sub", "Bring a colleague, a parent, another teacher. They get a mail that shows your name, not your e-mail address. An account is created only if they open the link in it and confirm the age rule. The team decides who becomes a contributor.")); secI.id = "invite";
    var iform = el("form"); var iEmail = el("input"); iEmail.type = "email"; iEmail.required = true; iEmail.placeholder = I18N.t("me.invite.emailPlaceholder", "their e-mail address"); iEmail.maxLength = 254; iEmail.autocomplete = "off";
    var iMsg = el("textarea"); iMsg.rows = 3; iMsg.maxLength = 500; iMsg.placeholder = I18N.t("me.invite.msgPlaceholder", "A line from you (optional)"); keep("invite", me.id, iEmail); keep("line", me.id, iMsg);
    // field() bindet die Beschriftung an das Feld (2026-12-27); vorher hiessen beide Felder nur nach ihrem Beispieltext.
    var fE = field(I18N.t("me.invite.address", "Address"), iEmail), fM = field(I18N.t("me.invite.message", "Your message"), iMsg, I18N.t("me.invite.messageHelp", "Optional, up to 500 characters, without links or web addresses; it goes into the mail as your words."));
    var iBtn = el("button", "btn", I18N.t("me.invite.send", "Send the invitation")); iBtn.type = "submit"; var iOut = el("div"); var iAct = el("div", "actions"); iAct.appendChild(iBtn);
    iform.appendChild(fE); iform.appendChild(fM); iform.appendChild(iAct); iform.appendChild(iOut); secI.appendChild(iform);
    var iList = el("div", "rowlist"); secI.appendChild(iList);
    function paintInvites() {
      api("/api/me/invites").then(function (r) {
        iList.textContent = ""; var items = r.j.items || []; if (!items.length) return;
        items.forEach(function (i) { iList.appendChild(row(null, I18N.erased(i.email), i.accepted ? I18N.t("me.invite.acceptedOn", "accepted {date}", { date: I18N.date(i.accepted, "day") }) : I18N.t("me.invite.sentOn", "sent {date}, not accepted yet", { date: I18N.date(i.created, "day") }), i.accepted ? I18N.t("me.invite.accepted", "accepted") : I18N.t("me.invite.sent", "sent"), !!i.accepted)); });
      }).catch(function () {});
    }
    iform.addEventListener("submit", function (ev) {
      ev.preventDefault();
      if (!me.name) { note(iOut, "warn", I18N.t("me.invite.nameFirst", "Set your name first; the invitation carries it.")); return; }
      note(iOut, "idle", I18N.t("me.sending", "Sending…")); var unlock = lock(iBtn);
      api("/api/me/invites", { method: "POST", body: JSON.stringify({ email: iEmail.value.trim(), message: iMsg.value.trim() }) }).then(function (r) {
        unlock();
        if (r.s === 200) { note(iOut, "ok", I18N.t("me.invite.done", "Sent to {email}. The link is valid for seven days.", { email: String(r.j.item.email) })); gone("invite", iEmail); gone("line", iMsg); paintInvites(); }
        else note(iOut, "warn", I18N.t("me.invite.notSent", "Not sent: {error}.", { error: why(r) }));
      }).catch(function () { unlock(); note(iOut, "warn", I18N.t("me.unreachable", "The platform's server is not reachable right now.")); });
    });
    paintInvites();

    // ---------------------------------------------------------------- Account
    pane = panes.account;

    // Geräte: jede Anmeldung ist ein Gerät; einzeln oder überall abmelden. Alle Abmeldungen stehen hier (2026-12-26):
    // «Sign out on this device» stand unter «Your data», «Sign out everywhere» in der Gefahrenzone.
    var secDev = psect(I18N.t("me.devices.title", "Devices and sign-out"), null, null, I18N.t("me.devices.sub", "Every sign-in link opens a 30-day session on one device. You get a mail whenever a new device signs in."));
    var dvl = el("div", "rowlist"); secDev.appendChild(dvl); dvl.appendChild(el("p", "quiet", I18N.t("me.loading", "Loading…")));
    var dva = el("div", "actions"); var dvAll = el("button", "btn btn--ghost", I18N.t("me.devices.signOutOthers", "Sign out everywhere else")); dvAll.type = "button"; dvAll.hidden = true; var dvEvery = el("button", "btn btn--danger", I18N.t("me.devices.signOutAll", "Sign out everywhere")); dvEvery.type = "button"; var dvMsg = el("span", "fine", ""); dvMsg.setAttribute("role", "status");
    dva.appendChild(dvAll); dva.appendChild(dvEvery); dva.appendChild(dvMsg); secDev.appendChild(dva);
    var listed = false;
    function paintDevices() {
      // Kommt die Liste nicht, bleibt stehen, was dasteht; vorher wurde sie leer, und «Sign out everywhere else» verschwand.
      var lost = function (text) { if (!listed) { dvl.textContent = ""; dvl.appendChild(el("p", "quiet", text)); } };
      var unreachable = function () { lost(I18N.t("me.unreachable", "The platform's server is not reachable right now.")); };
      api("/api/me/devices").then(function (r) {
        if (r.s !== 200) return r.s === 401 ? lost(whySentence(r)) : unreachable();
        listed = true; dvl.textContent = ""; var items = (r.j.items || []);
        items.forEach(function (d) {
          var rr = row(null, I18N.t("me.devices.signedIn", "Signed in {when}", { when: when2(d.created) }) + (d.current ? " · " + I18N.t("me.devices.thisDevice", "this device") : ""), (d.last_used ? I18N.t("me.devices.lastUsed", "last used {when}", { when: when2(d.last_used) }) + " · " : "") + I18N.t("me.devices.until", "until {date}", { date: I18N.date(d.expires, "day") }), d.current ? I18N.t("me.devices.current", "current") : "", d.current);
          if (!d.current) { var b = el("button", "btn btn--ghost btn--sm", I18N.t("me.devices.signOut", "Sign out")); b.type = "button"; b.addEventListener("click", function () { api("/api/me/devices/" + d.id, { method: "DELETE" }).then(function (r) { var out = r.s === 200 || r.s === 404 /* schon abgemeldet */; dvMsg.textContent = out ? "" : r.s === 401 ? whySentence(r) : notOut(); if (out) paintDevices(); }, function () { dvMsg.textContent = notOut(); }); }); rr.querySelector(".row2__m").textContent = ""; rr.querySelector(".row2__m").appendChild(b); }
          dvl.appendChild(rr);
        });
        dvAll.hidden = items.length < 2;
      }).catch(unreachable);
    }
    function notOut() { return I18N.t("me.devices.notConfirmed", "The server did not confirm this: devices may still be signed in. Try again."); }
    dvAll.addEventListener("click", function () { api("/api/me/devices", { method: "DELETE" }).then(function (r) { dvMsg.textContent = r.s === 200 ? I18N.t("me.devices.removed", "{n} signed out.", { n: String(r.j.removed) }) : r.s === 401 ? whySentence(r) : notOut(); if (r.s === 200) paintDevices(); }, function () { dvMsg.textContent = notOut(); }); });
    dvEvery.addEventListener("click", function () { if (!window.__mayLeave(I18N.t("me.devices.signOutAllConfirm", "Sign out on every device, including this one?"))) return; dvMsg.textContent = "";
      // Nur wenn der Dienst es bestätigt, geht die Seite weiter: sonst sähe ein Fehler aus wie ein Erfolg, und jede Anmeldung gälte noch
      // (sechste Durchsicht, P3). Auch 401 heisst nur, dass dieses Gerät abgemeldet ist, nicht die anderen.
      api("/api/me/devices?all=1", { method: "DELETE" }).then(function (r) {
        if (r.s !== 200) { dvMsg.textContent = r.s === 401 ? whySentence(r) : notOut(); return; }
        if (mine()) dropToken(); window.__cleared = true; location.href = "/me";   // nur die eigene: inzwischen kann ein anderes Konto angemeldet sein
      }, function () { dvMsg.textContent = notOut(); }); });
    paintDevices();

    // Deine Daten: herunterladen; was gespeichert ist und wer es sieht, steht eingeklappt darunter.
    var sec3 = psect(I18N.t("me.data.title", "Your data"), I18N.t("me.info.privacy", "Privacy statement ↗"), "https://entrosana.com/privacy", I18N.t("me.data.sub", "Download what is stored with your account. Erasing is at the end of this page: your account goes with everything in it, and a published module stays only where you asked for that."));
    var da = el("div", "actions");
    var ex = el("a", "btn btn--ghost", I18N.t("me.data.download", "Download my data")); ex.href = "/api/me/export";
    // Erst die Antwort ansehen, dann speichern (2026-12-27): bis dahin landete jede Antwort in der Datei, auch eine Absage
    // («too many changes this hour», abgelaufene Anmeldung), und wer nicht hineinsah, hielt sie für seine Daten. Bricht
    // die Antwort mitten im Export ab, ist sie kein JSON; auch dann wird nichts gespeichert.
    var exOut = el("div"); exOut.setAttribute("role", "status");
    var exNo = function (why) { note(exOut, "warn", I18N.t("me.data.notDownloaded", "Nothing was downloaded: {error}.", { error: why })); };
    ex.addEventListener("click", function (ev) {
      ev.preventDefault(); exOut.textContent = ""; var before = cleared;
      fetch("/api/me/export", { headers: headers() }).then(function (r) {
        return r.json().then(function (j) {
          if (before !== cleared) return;
          if (r.status !== 200) return exNo(why({ s: r.status, j: j }));
          var a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([JSON.stringify(j, null, 2)], { type: "application/json" }));
          a.download = "entrosana-export.json"; document.body.appendChild(a); a.click(); a.remove();
        });
      }).catch(function () { exNo(I18N.t("me.data.brokeOff", "the platform's answer did not arrive in full; try again")); });
    });
    var so2 = el("button", "btn btn--ghost", I18N.t("me.data.signOut", "Sign out on this device")); so2.type = "button";
    so2.addEventListener("click", function () {
      if (!window.__mayLeave()) return;
      var done = function () { dropToken(); paintRail(); signedOut({ kind: "ok", focus: true, text: I18N.t("me.data.signedOut", "Signed out on this device. Other devices stay signed in.") }); };
      api("/api/me/token", { method: "DELETE", headers: headers(false, true) }).then(done, done);
    });
    // Abmelden und den Browser leeren (T24, 2026-12-27): Projekte und Spur bleiben nach dem Abmelden liegen, und auf einem Schulrechner sah sie die
    // nächste Person. Geleert wird sofort und in jedem Fall; die Marke steht dann nur noch in der Anfrage, und die geht auch hinaus, wenn jemand die
    // Seite gleich schliesst (keepalive). Dann sagt die Seite, ob der Dienst das Abmelden bestätigt hat; 401 heisst, dass die Anmeldung schon zu Ende war.
    // Name und Adresse gehen sofort vom Bildschirm (2026-12-28), nicht erst mit der Antwort: antwortete der Server nicht, standen sie zehn Sekunden da, und der Fokus
    // war auf der leeren Seite. Mit der Antwort ändert sich nur der Satz; das Formular darunter bleibt, wer schon tippt, tippt weiter.
    var so3 = el("button", "btn btn--ghost", I18N.t("me.data.signOutClear", "Sign out and clear this browser")); so3.type = "button";
    // Einträge der früheren Seite «Running services» gehen mit; die Frage nennt sie, wenn es welche gibt (gezählt wie in services-ui.js, legacyItems).
    function oldServices() { try { return JSON.parse(localStorage.getItem("entrosana-services:v1")).items.filter(function (i) { return i && i.name; }).length; } catch (e) { return 0; } }
    so3.addEventListener("click", function () {
      var old = oldServices();
      if (!confirm(I18N.t("me.data.signOutClearAsk", "This deletes all projects and the record trail in this browser for good, including those of other people who used it. They are kept nowhere else. You can export the record trail first, but not the projects. Anything typed and not yet saved is lost too, here and in other open tabs of the platform.")
        + (old ? " " + I18N.tn("me.data.signOutClearOld", old, "It also deletes {count} entry from the earlier version of «Running services» that was never moved to an account.", "It also deletes {count} entries from the earlier version of «Running services» that were never moved to an account.") : ""))) return;
      var h = headers(false, true), over = false, timer; hub.clear(); cleared++; paintRail();
      var said = signedOut({ kind: "idle", focus: true, text: I18N.t("me.data.signingOutClear", "Everything entrosana.app kept in this browser is deleted. Signing this device out…") });
      said.setAttribute("role", "status");
      var done = function (r) {
        if (over) return; over = true; clearTimeout(timer); var ok = !!r && (r.s === 200 || r.s === 401);
        said.className = "note note--" + (ok ? "ok" : "warn");
        said.textContent = ok ? I18N.t("me.data.signedOutClear", "Signed out, and everything entrosana.app kept in this browser is deleted. Only the time of the clearing stays, so that «Back» shows nothing from before. Other devices stay signed in.")
          : I18N.t("me.data.signedOutClearNoServer", "Everything entrosana.app kept in this browser is deleted. Only the time of the clearing stays, so that «Back» shows nothing from before. The server did not confirm the sign-out: this device may still be listed under «Devices and sign-out». If it is, you can sign it out there the next time you sign in.");
      };
      timer = setTimeout(done, PAGE_WAIT);
      api("/api/me/token", { method: "DELETE", headers: h, keepalive: true }).then(done, function () { done(null); });
    });
    da.appendChild(ex); sec3.appendChild(da); sec3.appendChild(exOut); if (hub) dva.insertBefore(so3, dva.firstChild); dva.insertBefore(so2, dva.firstChild);

    // Aufklärung: was der Record Trail ist und wer was sieht; Einzelheiten in der Datenschutzerklärung. Seit 2026-12-26
    // eingeklappt unter «Your data»: fünf Absätze standen als eigener Abschnitt zwischen den Knöpfen.
    var folds = el("div", "folds"), fold = el("details", "fold"), fsm = el("summary"), secInfo = el("div", "fold__body");
    fsm.appendChild(el("b", null, I18N.t("me.info.title", "What is stored and who sees it"))); fold.appendChild(fsm); fold.appendChild(secInfo); folds.appendChild(fold); sec3.appendChild(folds);
    [I18N.t("me.info.trail", "Record trail: a list of the pages and projects you opened in this browser and of the steps you ticked, moved or reopened, with their wording. It is stored only here: we do not see it, and it leaves the device only when you export it. Without an account it is gone as soon as you reload or open another page. Signed in, it stays in this browser even after you sign out, and so do your projects; on a shared computer the next person can see both. «Sign out and clear this browser» deletes them. Separately, the platform keeps a record of its own: who did what and when, under an account number. The privacy statement says what it holds."),
     I18N.t("me.info.public", "Public, if your public page is on: your profile page with name, standing, picture, organisation, role, the one line about you, the biography and the place in every language you give them, the public e-mail if you set one, website, the address of your portfolio, your links, your works and papers, languages, the date you joined, your published modules, and the journal entries and files you mark public. A page that presents an organisation says so, says that entrosana has not checked it, and leaves out organisation and role; a section you switch off is left out. Public either way: modules published under your name; a file you mark public, for anyone who has its link; points as a count, never by name. If the team takes this out of public view, you get the reason by mail."),
     I18N.t("me.info.private", "Seen only by you: private journal entries, private files and the record trail in this browser. The platform gives the team no way to open them; whoever runs the server could technically read the entries and files stored there. What the team (owner and reviewers) sees, to do its work: your account with its sign-in e-mail address, your profile (also while your public page is off), proposals before they are published, applications, requests, the invitations you send (address and message) and the services you watch (with their address)."),
     I18N.t("me.info.files", "Files: up to 400 MB per account, 50 MB per file, stored next to the accounts on the platform's server in Switzerland. A file is private until you set it public; a public file can be downloaded by anyone with the link, whether your public page is on or off, and appears on that page while it is on. Deleting a file removes it; erasing the account removes them all."),
     I18N.t("me.info.where", "Where it rests, where it is processed: your data rests on a virtual server in Switzerland that we rent from Infomaniak Network SA (Geneva), with a nightly backup that is encrypted and kept at GitHub (USA), which cannot read it. Copies also lie on our own computers in Switzerland, not all of them encrypted. Delivery runs through Cloudflare (USA), our code lives at GitHub (USA), and mail to us can be read by Claude, a large language model (LLM) run by Anthropic (USA), before a person decides. Notices from our mailboxes can run through Telegram, a provider outside the EEA.")
    ].concat(team ? [] : [   // die Konten des Teams löscht der Dienst nie von selbst (dormantSweep in api/maintenance.mjs)
     I18N.t("me.info.unused", "Unused accounts: if nobody signs in for 24 months, we write to you. If nobody signs in during the three months after that either, the account is erased in the same way as if you had erased it.")
    ]).forEach(function (s) { secInfo.appendChild(el("p", "tl__t", s)); });

    // Gefahrenzone: was nicht rückgängig zu machen ist, zuletzt und abgesetzt.
    var dz = el("div", "danger"); dz.appendChild(el("p", "h3", I18N.t("me.danger.title", "Danger zone")));
    function dzrow(lead, rest, node) { var r = el("div", "danger__row"); var p2 = el("p"); p2.appendChild(el("b", null, lead)); p2.appendChild(document.createTextNode(" " + rest)); r.appendChild(p2); if (node) r.appendChild(node); dz.appendChild(r); }
    if (me.standing === "owner") dzrow(I18N.t("me.danger.ownerLead", "Erasing is not open to the owner."), I18N.t("me.danger.ownerRest", "Hand ownership over first; every other account, reviewers included, erases itself here."), null);
    else { var er = el("a", "btn btn--danger", I18N.t("me.danger.erase", "Erase my data")); er.href = "/contribute/status"; dzrow(I18N.t("me.danger.eraseLead", "Erase my data."), I18N.t("me.danger.eraseRest", "Your account goes with everything in it: address, name, profile, files, journal, portfolio, proposals and services. On the next page you decide for each published module whether it stays in the catalogue under your name. Nothing is erased before you confirm there."), er); }
    pane.appendChild(dz);

    var want = (location.hash || "").replace("#", "");
    show(want || (me.name ? "work" : "profile"));
    // Ein Verweis auf /me#invite oder /me#account wechselt den Reiter auch dann, wenn die Seite schon offen ist.
    window.onhashchange = function () { show((location.hash || "").replace("#", "")); };
  }

  // ui_lang (i18n, 2026-12-01): die Sprache des Kontos wandert mit in die Marke; i18n.js liest sie im <head>.
  // Geschrieben und weggenommen wird nur die Anmeldung, mit der gefragt wurde: steht inzwischen die von jemand anderem da, bekäme sie sonst diese Nummer und diesen Namen.
  // out: wo es steht, wenn die Seite schon da ist und sich nicht neu lesen lässt (2026-12-28, neunter Leser). «Save profile» ohne eine Änderung machte dann das Formular zum
  // Anmelden aus ihr oder «Not reachable», und ein angefangener Eintrag im Journal war weg. Jetzt bleibt sie: immer, wenn der Dienst nicht antwortet, und nach einer beendeten
  // Anmeldung, solange sie Text hält, der noch nicht gespeichert ist, oder ein anderes Konto angemeldet ist.
  // done: was eben gelungen ist. Bleibt die Seite stehen, steht das zuerst da; vorher sagte sie nur, der Server sei nicht erreichbar, und die Bewerbung war doch da (zehnter Leser).
  function refresh(out, done) {
    var asked = mine(), stands = function () { return !!out && out.isConnected; }, stay = function (text) { pageFlash = savedFlash = null; note(out, "warn", (done ? done + " " : "") + text); };
    api("/api/me").then(function (r) {
      var now = token(), tk = now && asked && now.token === asked.token ? now : null;
      if (r.s === 200) {
        if (tk) {
          tk.id = r.j.id; tk.name = r.j.name; tk.email = r.j.email; tk.standing = r.j.standing; tk.avatar = r.j.avatar || null;
          saveToken(tk); I18N.heard(r.j.ui_lang);   // eine Wahl, die das Konto noch nicht hat, gilt weiter und geht noch einmal hinaus (i18n.js)
        }
        paintRail(); profile(r.j);
      }
      // Nur 401 heisst, dass die Anmeldung zu Ende ist. Startet der Dienst gerade neu (502), bleibt sie auf dem Gerät: vorher war
      // abgemeldet, wer in diesem Augenblick die Seite öffnete (sechste Durchsicht).
      else if (r.s === 401 && stands() && (window.__typed() || I.otherAccount(token(), shown))) stay(whySentence(r));
      else if (r.s === 401) { pageFlash = savedFlash = null; if (tk) dropToken(); paintRail(); signedOut({ kind: "idle", text: (done ? done + " " : "") + t("me.expired", "Your sign-in on this device has expired. Ask for a new link.") }); }
      else throw new Error("HTTP " + r.s);
    }).catch(function () {
      if (stands()) { stay(t("me.unreachable", "The platform's server is not reachable right now.")); return; }
      pageFlash = savedFlash = null; host.textContent = ""; block(t("me.eyebrow", "Your account"), t("me.notReachable", "Not reachable"), t("me.unreachableDevice", "The platform's server is not reachable right now. What is on this device stays on this device.")); });
  }

  // Den Verweis aus der Mail einlösen. ageOk: die Bestätigung des Alters, die eine Einladung braucht (zweite Runde, B2).
  function redeem(linkToken, ageOk) {
    host.textContent = ""; target = host;
    var sec = block(t("me.verify.eyebrow", "Signing in"), t("me.verify.title", "One moment…"), null);
    api("/api/verify?token=" + encodeURIComponent(linkToken) + (ageOk ? "&age_ok=1" : "") + (I.lang !== "en" ? "&ui_lang=" + I.lang : "")).then(function (r) {
      // Der Verweis steht nach der ersten Antwort nie mehr in der Adresse. Auch nicht, solange eine Einladung noch nach
      // dem Alter fragt (dritte Runde, P11): dort ist er noch nicht verbraucht, und in der Adresse bliebe er bis zu sieben
      // Tage im Verlauf des Browsers und reiste als Referer mit jeder Anfrage der Seite. Die Seite behält ihn selbst
      // (linkToken) und löst ihn mit der Bestätigung ein; wer vorher neu lädt, öffnet den Verweis aus dem Brief noch einmal.
      history.replaceState(history.state, "", "/me");
      if (r.s === 409 && r.j.age_required) { askAge(linkToken); return; }
      // Der Dienst antwortet nicht oder nimmt gerade nichts an: über den Verweis sagt das nichts.
      if (r.s >= 500 || r.s === 429) { sec.querySelector("h1").textContent = t("me.notReachable", "Not reachable"); sec.appendChild(el("p", "sub", t("me.verify.later", "The platform's server did not answer. Open the link from the mail again in a moment."))); return; }
      if (r.s === 200 && r.j.token) { saveToken({ token: r.j.token, expires: r.j.expires, id: r.j.actor.id, email: r.j.actor.email, name: r.j.actor.name, standing: r.j.actor.standing }); paintRail(); refresh(); }
      // Ein Bestätigungsverweis (Adresse, Vorschlag) bringt keine Marke mehr (2026-12-27, Audit Fund 9): hier landet er nur, wenn jemand ihn von Hand an /me hängt.
      else if (r.s === 200) signedOut({ kind: "ok", text: t("me.verify.confirmedOnly", "Your address is confirmed. This link does not sign a device in; ask for a sign-in link below.") });
      // Jede Art von Verweis, der nicht mehr geht, bekommt ihren eigenen Satz (zweite Runde, C12; reason kommt vom Dienst).
      // Vorher immer «already used, or older than an hour», auch für eine nichtige Einladung, gleich über «works for 20 minutes».
      else signedOut({ kind: "warn", text: r.j.reason === "void" ? t("me.verify.void", "This invitation no longer works: this address has an account already. Ask for a sign-in link below.")
        : r.j.reason === "used" ? t("me.verify.used", "This link was already used; a link works once. Ask for a new one below.")
        : r.j.reason === "expired" ? t("me.verify.expired", "This link has expired. Ask for a new one below.")
        : t("me.verify.bad", "This link does not work. Ask for a new one below.") });
    }).catch(function () { sec.querySelector("h1").textContent = t("me.notReachable", "Not reachable"); });
  }
  // Die Frage nach dem Alter vor einem Konto aus einer Einladung, wie im Anmeldeformular. Nichts davon wird gespeichert.
  function askAge(linkToken) {
    host.textContent = ""; target = host;
    var sec = block(t("me.eyebrow", "Your account"), t("me.invited.title", "You were invited"), t("me.invited.sub", "One question before your account is created. The platform stores no age; it only asks."));
    var card = el("div", "card submit"), form = el("form", "signin"); form.noValidate = true; card.appendChild(form); sec.appendChild(card);
    var age = el("input"); age.type = "checkbox"; age.id = "age-ok"; var fA = el("div", "field me__age"); var la = el("label", "toggle"); la.htmlFor = "age-ok";
    la.appendChild(age); var atr = el("span", "toggle__track"); atr.appendChild(el("span", "toggle__dot")); la.appendChild(atr); la.appendChild(el("span", "toggle__label", t("me.signIn.age", "I am 13 or older."))); fA.appendChild(la);
    var hg = el("span", "help"); hg.id = "age-help"; hg.appendChild(document.createTextNode(t("me.invited.accept", "By creating the account you accept "))); var hga = el("a", null, t("me.signIn.guidelines", "the guidelines")); hga.href = "/guidelines";
    // In einem neuen Fenster (vierte Runde, dritte Prüfung N1): die Seite hält den Verweis aus dem Brief nur noch im
    // Speicher. Wer den Richtlinien im selben Fenster folgte, fand bei «zurück» das Anmeldeformular und kein Wort mehr
    // von der Einladung. noopener: das neue Fenster bekommt keinen Griff auf diese Seite.
    hga.target = "_blank"; hga.rel = "noopener"; hg.appendChild(hga); hg.appendChild(document.createTextNode(".")); fA.appendChild(hg);
    // Die Fehlerzeile (dritte Runde, P11): «Please confirm this first.» erschien nur sichtbar, niemand hörte es, und der
    // Fokus blieb auf dem Knopf. Jetzt ist die Zeile von Anfang an da und leer (role=alert: was hineinkommt, wird
    // angesagt), das Feld verweist auf sie, gilt als ungültig und bekommt den Fokus.
    var ae = el("span", "help me__age-err"); ae.id = "age-err"; ae.setAttribute("role", "alert"); fA.appendChild(ae); form.appendChild(fA);
    age.setAttribute("aria-describedby", "age-help age-err");
    age.addEventListener("change", function () { if (age.checked) { fA.classList.remove("is-bad"); ae.textContent = ""; age.removeAttribute("aria-invalid"); } });
    var actions = el("div", "actions"), go = el("button", "btn", t("me.invited.create", "Create my account")); go.type = "submit"; actions.appendChild(go); form.appendChild(actions);
    // Der Verweis steht nicht mehr in der Adresse (redeem): wer die Seite neu lädt, braucht den aus dem Brief noch einmal.
    form.appendChild(el("p", "fine", t("me.invited.keep", "The link from your mail has not been used yet. If you reload or leave this page before you confirm, open the link in the mail again.")));
    form.addEventListener("submit", function (ev) {
      ev.preventDefault();
      if (!age.checked) { fA.classList.add("is-bad"); ae.textContent = t("me.invited.confirmFirst", "Please confirm this first."); age.setAttribute("aria-invalid", "true"); age.focus(); return; }
      redeem(linkToken, true);
    });
  }

  if (q.get("verify")) redeem(q.get("verify"), false);
  else if (token()) refresh();
  else signedOut(null);
  });
})();
