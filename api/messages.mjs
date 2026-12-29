// messages.mjs — was der Dienst sagt, für die Menschen, die es lesen (T9, 2026-12-28).
//
// Der Dienst antwortet mit { error: "…" }, und ein beobachteter Dienst trägt ein Wort zu seinem Stand («late: heartbeat 3 h ago»).
// Das ist Englisch und für Programme; es bleibt, wie es ist, denn Skripte und die Konsolen lesen es. Die Seiten zeigten es bisher
// Menschen, auch auf einer deutschen Seite. Darum geht neben jedem solchen Text ein zweites Feld hinaus:
//   say: { key, text, vars }   key: Schlüssel im Wörterbuch; text: das Englische für Menschen; vars: die Werte in { }
// I18N.said() (assets/i18n.js) macht daraus den Satz in der Sprache der Seite.
//
// Die Stellen, die einen Fehler werfen, wissen davon nichts. say() erkennt den Text, wenn er hinausgeht, an dieser Liste. So
// kann keine Stelle vergessen werden, ohne dass es auffällt: api/test/messages.test.mjs liest alle Texte aus den Quellen und
// schlägt fehl, wenn einer weder hier noch unter PROGRAMS steht.
//
// MESSAGES: Schlüssel → [was ein Mensch liest, was der Dienst sagt …]. Steht nur ein Text da, sind beide gleich.
//   Der Satz steht meist mitten in einem anderen («Not saved: {error}.»): klein geschrieben, ohne Punkt am Ende.
//   {n} {a} {ms} sind Zahlen. {look} {why} {what} {beat} {ago} sind selbst Meldungen dieser Liste (why auch mehrere, mit «; »
//   getrennt); auch {code} kann eine sein. Alles andere ist Text, der so stehen bleibt, etwa ein Wort aus dem, was jemand getippt hat.
// tools/i18n-extract.mjs sammelt den ersten Text jedes Schlüssels für die Übersetzenden (Teil «server»).

export const MESSAGES = {
  // ── allgemein
  "msg.signedOut": ["your sign-in on this device has ended; sign in again", "no actor"],
  "msg.notAllowed": ["your account may not do this", "not allowed"],
  "msg.notFound": ["it could not be found; perhaps it has been deleted", "not found"],
  "msg.tooLarge": ["what you sent is too large", "body too large", "too large"],
  "msg.brokeOff": ["the connection broke off; try again", "read error"],
  "msg.internal": ["something went wrong on our side; try again in a moment", "internal"],
  "msg.tooManyRequests": ["too many requests; try again later", "too many requests"],
  "msg.tooManyChanges": ["too many changes this hour; try again later", "too many changes this hour; try again later", "too many changes; try again later"],
  "msg.tooManyEntries": ["too many entries this hour; try again later", "too many entries this hour"],
  "msg.tooManyUploads": ["too many uploads this hour; try again later", "too many uploads this hour"],
  "msg.tooManySearches": ["too many searches from your network; try again later", "too many searches from here; try again later"],
  "msg.mailFull": ["the platform has sent as many mails as it may this hour; try again later", "mail cap reached; try again later"],
  "msg.mailFailed": ["the mail could not be sent; try again later", "mail failed", "the mail could not be sent", "sending failed"],
  "msg.nothingToChange": ["nothing to change"],
  "msg.reasonNeeded": ["a reason is needed", "a reason is needed", "reason required"],
  "msg.reasonLong": ["the reason has at most {n} characters"],
  "msg.textLength": ["the text must have {a} to {n} characters", "text must be {a} to {n} characters"],
  "msg.textShort": ["the text is too short", "text too short"],

  // ── Anmeldung
  "msg.signIn.email": ["the e-mail address is missing or not valid", "bad email", "email missing or malformed"],
  "msg.signIn.three": ["three sign-in links went to this address within 20 minutes; open the newest one, or try again later"],
  "msg.signIn.tooMany": ["too many sign-in requests this hour; try again later"],
  "msg.signIn.link": ["this link is no longer valid; ask for a new one", "link invalid or expired"],
  "msg.signIn.void": ["this invitation is void: the address has an account now; ask for a sign-in link instead"],
  "msg.signIn.age": ["confirm that you are 13 or older"],
  "msg.signIn.againToChange": ["sign in again first: ask for a sign-in link, use it on this device, then change it", "fresh sign-in required: open a new link from your mail on this device, then change it"],
  "msg.signIn.againToErase": ["sign in again first: ask for a sign-in link, use it on this device, then erase", "fresh sign-in required: open a new link from your mail on this device, then erase"],

  // ── Namen. {look} sagt, welches Stück gemeint ist.
  "msg.name.missing": ["the name is missing", "name missing"],
  "msg.name.first": ["set your name first", "name missing: set your name first"],
  "msg.name.published": ["your name is missing; a published module carries it", "name missing: contributions are published under the submitter's name"],
  "msg.name.short": ["the name is too short", "name too short"],
  "msg.name.long": ["the name has more than {n} characters", "name longer than {n}"],
  "msg.name.link": ["the name must not contain a link, a web address or an e-mail address: {look}", "the name must not contain a link, a web address or an e-mail address: {look}", "name must not contain a link, a web address or an e-mail address: {look}"],
  "msg.name.ours": ["the name must not contain «entrosana»: it would read as if the platform itself were speaking"],
  "msg.name.alphabets": ["«{word}» mixes letters of two alphabets; type it again in one"],
  "msg.name.ourMailbox": ["an address at entrosana is for the entrosana team"],
  "msg.look.like": ["«{part}» looks like one"],
  "msg.look.space": ["«{part}» looks like one (put a space after the full stop)"],

  // ── Vorschläge
  "msg.proposal.titleShort": ["the title is missing or has fewer than {n} characters", "title missing or shorter than {n}"],
  "msg.proposal.titleLong": ["the title has more than {n} characters", "title longer than {n}"],
  "msg.proposal.area": ["choose an area", "area must be one of {list}"],
  "msg.proposal.text": ["the text of the proposal is missing", "summary missing"],
  "msg.proposal.textLong": ["the text of the proposal has more than {n} characters", "summary longer than {n}"],
  "msg.proposal.files": ["at most {n} links to files", "more than {n} files"],
  "msg.proposal.fileName": ["the name of a linked file is missing or too long", "file label missing or too long"],
  "msg.proposal.fileLink": ["the link to a file must begin with https:// and must not be too long", "file url must be https and short"],
  "msg.proposal.tooMany": ["too many proposals this hour; try again later"],
  "msg.proposal.delete": ["a proposal that is admitted or published cannot be deleted", "only unpublished, undecided or closed contributions can be deleted"],
  // Auch «Erase my data» auf einer Seite, die vor dem 28.12.2026 geöffnet wurde und darum kein Konto nennt. Eine solche Seite hat noch ihr altes Wörterbuch: ein neuer Satz stünde auf einer deutschen englisch da.
  "msg.proposal.step": ["this step is no longer possible; reload the page", "no transition {from} → {to}", "account (in the JSON body) must be the e-mail address of this sign-in"],
  "msg.proposal.secondReader": ["it takes a second person: whoever admits a proposal cannot also publish it", "second reading required: the same actor admitted this contribution"],

  // ── Veröffentlichen und zurücknehmen (nur das Team)
  "msg.publish.blocked": ["it cannot be published yet: {why}", "publication blocked: {why}"],
  "msg.publish.noName": ["the person who sent it has no name", "submitter has no name to publish under"],
  "msg.publish.noStanding": ["the person who sent it has no contributor standing", "submitter not approved as contributor"],
  "msg.publish.noAdmission": ["no admission is on record", "no admission on record"],
  "msg.publish.trail": ["its record trail did not verify", "record trail did not verify"],
  "msg.publish.area": ["its area is not valid", "area invalid"],
  "msg.publish.title": ["its title is missing", "title missing"],
  "msg.publish.short": ["its text is shorter than 40 characters", "proposal shorter than 40 characters"],
  "msg.publish.fileLink": ["a link to a file does not begin with https://", "file link not https"],
  "msg.publish.files": ["its list of files cannot be read", "files unreadable"],
  "msg.publish.isNot": ["this module is not published", "not published ({status})"],
  "msg.publish.original": ["original catalogue entry: it is edited in the catalogue, not taken back here"],
  "msg.publish.file": ["the catalogue file could not be changed; the module is still published"],

  // ── Module bearbeiten, Punkte, Rückhalt
  "msg.module.none": ["this module does not exist", "module not found"],
  "msg.module.notContributor": ["this account is not a contributor of this module", "not a contributor of this module"],
  "msg.module.isArea": ["this entry describes an area and is not a module; the team edits it in the console", "area description, not a module: the team edits it in the console"],
  "msg.module.titleShort": ["the title is too short", "title too short"],
  "msg.module.facts": ["at most {n} facts", "facts: up to {n} pairs"],
  "msg.module.gets": ["at most {n} lines under «What you get»", "gets: up to {n} lines"],
  // Was zu lang ist: {what} in «{what} has at most {n} characters» (msg.link.long). Auf den Seiten hat das meiste eine Grenze im Feld; zwei Felder mit einer
  // Angabe je Zeile haben keine.
  "msg.at.title": ["the title"],
  "msg.at.name": ["the name"],
  "msg.at.moduleWho": ["the line under the title"],
  "msg.at.moduleLede": ["the lead sentence"],
  "msg.at.moduleAbout": ["the text under «What it is»"],
  "msg.at.moduleNote": ["the closing note"],
  "msg.at.moduleMeta": ["the footer line"],
  "msg.at.factLabel": ["fact {n}: the label"],
  "msg.at.factValue": ["fact {n}: the value"],
  "msg.at.getsLine": ["line {n} under «What you get»"],
  "msg.at.serviceWhat": ["the text under «What it serves»"],
  "msg.module.noAccount": ["no account has this address", "no account with this address"],
  "msg.module.noStanding": ["this account has no contributor standing yet", "this account is not approved as contributor yet"],
  "msg.module.noName": ["this account has no name yet"],
  "msg.module.lastOne": ["a module keeps at least one contributor"],
  "msg.module.point": ["sign in to give a point"],
  "msg.hold.now": ["the team keeps your account out of public view; until it lifts the hold, {what}"],
  "msg.hold.module": ["you cannot change the text of a published module"],
  "msg.hold.invite": ["no invitation goes out in your name"],

  // ── Einladungen
  "msg.invite.name": ["set your name first; the invitation carries it"],
  "msg.invite.nameLink": ["your name contains a link, a web address or an e-mail address: {look}; change it first, the invitation carries it"],
  "msg.invite.nameFirst": ["{why}; change it first, the invitation carries it"],
  "msg.invite.message": ["the message must not contain a link or web address: {look}"],
  "msg.invite.self": ["that is your own address"],
  "msg.invite.tooMany": ["too many invitations; try again later"],
  "msg.invite.hasAccount": ["this address already has an account"],
  "msg.invite.recent": ["this address was invited within the last day"],

  // ── Bewerbung als Beitragende
  "msg.apply.have": ["your account already has contributor standing", "already approved"],
  "msg.apply.waiting": ["you have applied already, and the team has not decided yet", "application pending"],
  "msg.apply.decided": ["this has already been decided", "already decided"],

  // ── Profil, Bild, Geräte
  "msg.texts.twice": ["you already have a version in this language"],
  "msg.texts.unknown": ["say first which language the texts you have are in"],
  "msg.texts.many": ["at most {n} languages"],
  "msg.texts.moved": ["another version of your texts comes first by now; read your profile again"],
  "msg.profile.contact": ["the public e-mail is not a valid e-mail address", "contact must be an e-mail address"],
  "msg.profile.none": ["this page does not exist or is not public", "no public profile"],
  "msg.profile.device": ["that device is no longer signed in", "device not found"],
  "msg.profile.owner": ["the owner account cannot erase itself; hand ownership over first"],
  "msg.picture.size": ["the picture may have at most 180 KB", "image must be 1 byte to 180 KB"],
  "msg.picture.kind": ["the picture must be a JPEG, PNG or WebP", "image must be JPEG, PNG or WebP"],

  // ── Links und Werke im Portfolio. {what} ist eines der ersten neun, in msg.link.long auch eines aus den Modulen oben.
  "msg.at.linkLabel": ["link {n}: the label"],
  "msg.at.linkAddress": ["link {n}: the address"],
  "msg.at.workTitle": ["work {n}: the title"],
  "msg.at.workPublisher": ["work {n}: the publisher"],
  "msg.at.workDate": ["work {n}: the date"],
  "msg.at.workLink": ["work {n}: the link"],
  "msg.at.workSummary": ["work {n}: the summary"],
  "msg.at.website": ["the website"],
  "msg.at.portfolio": ["the portfolio link"],
  "msg.link.long": ["{what} has at most {n} characters"],
  "msg.link.encoded": ["{what} is too long", "{what} is too long once it is encoded"],
  "msg.link.spaces": ["{what} must not contain spaces or line breaks"],
  "msg.link.https": ["{what} must begin with https://"],
  "msg.link.whole": ["{what} must be a full address, like https://example.org/page"],
  "msg.link.password": ["{what} must not carry a user name or a password"],
  "msg.link.host": ["{what} needs a host name with a dot, like example.org"],
  "msg.link.signIn": ["{what} must not be a sign-in or invitation link"],
  "msg.link.inText": ["{what} must not contain a link, a web address or an e-mail address: {look}"],
  "msg.link.noLabel": ["link {n} needs a label"],
  "msg.link.noAddress": ["link {n} needs an address"],
  "msg.link.most": ["at most {n} links"],
  "msg.work.noTitle": ["work {n} needs a title"],
  "msg.work.most": ["at most {n} works"],
  "msg.date.form": ["{what} is a year (2024), a month (2024-05) or a day (2024-05-17)"],
  "msg.date.year": ["{what} needs a year between 1000 and 2100"],
  "msg.date.month": ["{what} needs a month between 01 and 12"],
  "msg.date.day": ["{what} names a day that does not exist"],

  // ── Dateien
  "msg.file.noName": ["the file has no name", "a file name is needed"],
  "msg.file.nameUnread": ["the file name could not be read"],
  "msg.file.empty": ["the file is empty"],
  "msg.file.kind": ["this kind of file is not accepted ({list})"],
  "msg.file.size": ["a file may have up to 50 MB"],
  "msg.file.quota": ["this would exceed the 400 MB of your account ({used} used)"],
  "msg.file.most": ["your account can hold at most {n} files", "up to {n} files per account"],
  "msg.file.incomplete": ["the file did not arrive complete; try again", "content-length did not match the bytes received"],
  "msg.file.notStored": ["the platform could not store the file; try again later", "could not store the file"],
  "msg.file.gone": ["this file does not exist (any more)", "no such file"],
  "msg.file.ending": ["the name must keep its ending .{ext}"],
  "msg.file.busy": ["many downloads at this moment; try again in a few seconds"],

  // ── Dienste: hinzufügen und prüfen
  "msg.service.gone": ["this service is no longer in your list", "service not found"],
  "msg.service.tooMany": ["too many new services this hour; try again later", "too many new services this hour"],
  "msg.service.most": ["at most {n} services per account"],
  "msg.service.teamOnly": ["checks that connect from our server are for the team at present; a heartbeat works for every account"],
  "msg.service.checks": ["too many checks; the timer keeps checking on its own"],
  "msg.service.busy": ["six checks are running already; try again in a moment"],
  "msg.service.whole": ["give a full address, https://…"],
  "msg.service.http": ["the address must begin with https:// or http://", "only http or https"],
  "msg.service.password": ["the address must not carry a user name or a password", "no credentials in the address"],
  "msg.service.port": ["give a host and a port, like mail.example.org:993", "tcp needs host:port"],
  "msg.service.host": ["give a host name, like example.org", "tls needs a host name"],
  "msg.service.noHost": ["the address has no host name", "host missing"],
  "msg.service.private": ["private address: only the owner may watch it from here"],
  "msg.service.unknownHost": ["this host name cannot be found", "name does not resolve"],
  "msg.service.inside": ["this host name points into a private network", "the name points into a private network"],
  "msg.service.slowHost": ["this host name cannot be found in time", "the name does not resolve in time"],

  // ── Dienste: der Stand in der Liste
  "msg.state.notYet": ["not checked yet"],
  "msg.state.paused": ["not checked at present"],
  "msg.state.reports": ["reports itself"],
  "msg.state.first": ["waiting for the first heartbeat"],
  "msg.state.beat": ["heartbeat {ago} ago"],
  "msg.state.beatWith": ["heartbeat {ago} ago · {note}"],
  "msg.state.late": ["late: {beat}"],
  "msg.state.silent": ["silent: {beat}"],
  "msg.ago.seconds": ["{n} s"],
  "msg.ago.minutes": ["{n} min"],
  "msg.ago.hours": ["{n} h"],
  "msg.ago.days": ["{n} d"],
  "msg.state.signIn": ["{n} · reachable, needs sign-in · {ms} ms", "{n} · reachable, needs sign-in · {ms} ms", "{n} · reachable, needs auth · {ms} ms"],
  "msg.state.noAnswer": ["no answer within 8 s"],
  "msg.state.unreachable": ["unreachable: {code}"],
  "msg.state.closedEarly": ["closed without an answer"],
  "msg.state.closedBefore": ["closed before it was connected"],
  "msg.state.closedHandshake": ["closed during the handshake"],
  "msg.state.answerSize": ["the answer is too large", "answer too large"],
  "msg.state.answers": ["too many interim answers"],
  "msg.state.redirects": ["too many redirects"],
  "msg.state.redirect": ["redirect refused: {why}"],
  "msg.state.notHttp": ["not an http(s) address"],
  "msg.state.notMcp": ["not an MCP endpoint ({n})"],
  "msg.state.tool": ["{name} · 1 tool · {ms} ms"],
  "msg.state.tools": ["{name} · {n} tools · {ms} ms"],
  "msg.state.toolsUnlisted": ["{name} · tools not listed · {ms} ms"],
  "msg.state.portClosed": ["port does not answer: {code}", "closed: {code}"],
  "msg.state.portOpen": ["port open · {ms} ms"],
  "msg.state.noCertificate": ["no certificate"],
  // Ein Tag steht für sich: «vor 1 Tag», «vor 3 Tagen». Das genauere Muster gilt (say() unten).
  "msg.state.expiredOne": ["certificate expired 1 day ago", "certificate expired 1 d ago"],
  "msg.state.expired": ["certificate expired {n} days ago", "certificate expired {n} d ago"],
  "msg.state.untrustedOne": ["certificate not trusted · 1 day left", "certificate not trusted · 1 d left"],
  "msg.state.untrusted": ["certificate not trusted · {n} days left", "certificate not trusted · {n} d left"],
  "msg.state.validOne": ["certificate valid for 1 more day · {ms} ms", "certificate valid 1 more days · {ms} ms"],
  "msg.state.valid": ["certificate valid for {n} more days · {ms} ms", "certificate valid {n} more days · {ms} ms"],
};

// Nur für Programme: keine Seite löst das aus, oder es ist in jeder Sprache dasselbe. Zeigt eine Seite es doch einmal, steht der
// englische Text da, und in einer anderen Sprache ein Satz davor (I18N.said).
export const PROGRAMS = [
  "json only", "bad json", "body must be an object", "a JSON object is expected", "bad request target", "method not allowed",
  "purpose must be «login»", "token missing", "bearer token required", "not for service actors", "only e-mail actors can erase themselves",
  "trail longer than {n}", "files must be a list", "org_id must be a positive integer", "state unknown", "role unknown", "ui_lang must be one of en, de, es",
  "outcome must be approved or declined", "interest missing", "{name} must be true or false", "kind must be person or organisation",
  "content-length is needed", "bad image data", "no picture", "only webhooks have an address", "unknown address", "too many heartbeats",
  "check must start with url:, mcp:, tcp:, tls: or webhook:", "unknown check", "{n} · {ms} ms",
  "links must be a list", "works must be a list", "{what} must be text", "link {n} must be an object with label and url", "link {n}: the label must be text",
  "work {n} must be an object with a name", "work {n}: {name} must be text",
  "texts must be an object", "texts: unknown language code", "texts: each language must be an object or null", "texts: known are {list}", "text_lang must be a language code or null",
  "sections must be a list", "at most {n} sections", "sections: unknown section; known are {list}", "sections: on must be true or false", "sections: {name} is listed twice",
];

export const NUMBERS = new Set(["n", "a", "ms"]), INSIDE = new Set(["look", "why", "what", "beat", "ago", "code"]);
// Vorlage → Muster: feste Teile wörtlich, {n} als Zahl, alles andere so kurz wie möglich.
export const shape = (tpl) => new RegExp("^" + tpl.split(/(\{\w+\})/).map((p) => {
  const m = /^\{(\w+)\}$/.exec(p); return m ? `(?<${m[1]}>${NUMBERS.has(m[1]) ? "-?\\d+" : ".+?"})` : p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); }).join("") + "$", "su");
const EXACT = new Map(), SHAPES = [];
for (const [key, [text, ...from]] of Object.entries(MESSAGES)) for (const f of from.length ? from : [text])
  if (/\{\w+\}/.test(f)) SHAPES.push({ key, text, rx: shape(f), fixed: f.replace(/\{\w+\}/g, "").length }); else EXACT.set(f, { key, text });
SHAPES.sort((a, b) => b.fixed - a.fixed);   // das genauere Muster zuerst: «the name must not contain …» vor «{what} must not contain …»

// Der Satz für Menschen zu einem Text des Dienstes, oder null (nur für Programme).
export function say(text) {
  const s = typeof text === "string" ? text : ""; if (!s || s.length > 1000) return null;
  const e = EXACT.get(s); if (e) return { key: e.key, text: e.text };
  for (const x of SHAPES) {
    const m = x.rx.exec(s); if (!m) continue;
    const vars = {}; for (const [k, v] of Object.entries(m.groups)) vars[k] = NUMBERS.has(k) ? Number(v) : INSIDE.has(k) ? inside(v) : v;
    return { key: x.key, text: x.text, vars };
  }
  return null;
}
// Eine Meldung in einer Meldung; oder mehrere («publication blocked: a; b»). Ist ein Teil unbekannt, bleibt der ganze Text stehen.
function inside(v) {
  const one = say(v); if (one) return one;
  const all = v.split("; ").map(say); return all.length > 1 && all.every(Boolean) ? all : v;
}
