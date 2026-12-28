<!-- i18n-src: 01c92f50 -->
# Konten und Profile

Alles zum angemeldeten Konto, zu seiner öffentlichen Seite, seinem Journal, seinen Bewerbungen und Einladungen. Alle Aufrufe brauchen ein Bearer-Token, ausser sie sind als «ohne Token» bezeichnet.

## Wer bin ich

`GET /api/me`

```json
{"id": 12, "kind": "email", "email": "you@example.org", "name": "Anna Meier", "created": "2026-11-03T08:15:00.000Z",
 "roles": ["contributor"], "standing": "contributor", "slug": "anna-meier", "public_page": false, "ui_lang": "de", "hold": null,
 "profile": {"org": "", "role": "teacher", "about": "", "bio": "", "place": "", "contact": "", "website": "", "langs": ["de"]},
 "text_lang": "en", "texts": {"de": {"about": "", "place": "", "bio": ""}}, "avatar": null}
```

`standing` ergibt sich aus den Rollen: «owner» (Gründer), «reviewer» (Prüfende), «contributor» (Beitragende) oder, wenn keine gesetzt ist, «collector» (Sammler).

`hold` ist `null` oder `{"since", "reason"}`, solange das Team das, was das Konto zeigt, [aus der Öffentlichkeit genommen](/get-started/set-up-your-profile#seite-oder-datei-melden) hat. Kein Aufruf setzt diesen Entscheid oder hebt ihn auf.

`about`, `place` und `bio` in `profile` sind die erste Fassung dieser drei Texte. `text_lang` ist ihre Sprache oder `null`, solange sie niemand angegeben hat; `texts` enthält die weiteren Fassungen nach Sprachcode, die älteste zuerst.

## Profil ändern

`PATCH /api/me` mit einem oder mehreren dieser Felder; Felder, die fehlen, bleiben, wie sie sind, und eine leere Zeichenfolge leert ein Feld, nur den Namen nicht.

| Feld | Regel |
|---|---|
| `name` | 2 bis 120 Zeichen auf einer Zeile. Abgelehnt wird, was eindeutig ein Link oder eine Adresse ist: mit `https://` oder einem anderen Schema, mit `www.`, mit einem Pfad hinter einem Wort mit Punkt (`evil-example.com/login`, auch `St.Gallen/Rotmonten`: setze nach dem Punkt ein Leerzeichen) oder eine E-Mail-Adresse; die Antwort nennt die Stelle. Titel und Initialen sind in Ordnung (`Prof.Dr. Anna Meier`, `h.meier`). Abgelehnt werden auch ein Name mit dem Wort «entrosana», das nur die Konten des Teams tragen, und ein Wort, das lateinische Buchstaben mit gleich aussehenden eines anderen Alphabets mischt, zum Beispiel des kyrillischen. Unsichtbare Zeichen werden entfernt, ausser den Verbindungszeichen, die Persisch, Arabisch, indische Schriften und Emojis brauchen. Wer eine Einladung verschicken will, braucht zudem einen Namen nach der strengeren Regel für Texte, die in einem fremden Postfach ankommen: kein Wort mit Punkt, das sich als Webadresse lesen lässt (`h.meier`, `evil-example.com`) |
| `org` | bis 200 |
| `role` | ein Wert aus `teacher`, `school-head`, `student`, `parent`, `social-worker`, `developer`, `researcher`, `other` |
| `about` | bis 280 |
| `bio` | bis 4’000 |
| `place` | bis 120 |
| `text_lang` | die Sprache, in der `about`, `place` und `bio` sind: ein Sprachcode aus der Liste der entrosana-Plattform; `null` oder eine leere Zeichenfolge heisst, dass sie nicht bekannt ist. 400, wenn schon eine andere Fassung diese Sprache hat |
| `texts` | `about`, `place` und `bio` in weiteren Sprachen, nach Sprachcode: `{"de": {"bio": "…"}, "es": null}`. Was fehlt, bleibt, wie es ist; `null` entfernt eine Fassung, und der Code in `text_lang` meint die erste Fassung. Zusammen höchstens fünf Fassungen; ohne `text_lang` gibt es keine zweite |
| `text_lang_was` | freiwillig: in welcher Sprache die erste Fassung war, als du sie zuletzt gelesen hast, oder `null`. Ist inzwischen eine andere Fassung die erste, ist die Antwort 409, und nichts wird geschrieben; ohne dieses Feld gelten `about`, `place`, `bio` und `text_lang` für die Fassung, die gerade die erste ist |
| `contact` | eine E-Mail-Adresse für die öffentliche Seite und nichts dahinter, also kein `?subject=…` und kein `?cc=…`; eine Adresse bei entrosana ist dem Team vorbehalten, und ein Wort, das zwei Alphabete mischt, wird abgelehnt wie bei einem Namen |
| `website` | eine Adresse mit `https://`, nach der Regel für `url` bei einem Link unter [Portfolio, Links, Arbeiten, Abschnitte und Art der Seite](#portfolio-links-arbeiten-abschnitte-und-art-der-seite) |
| `langs` | ein Array mit Sprachcodes aus der Liste der entrosana-Plattform |
| `ui_lang` | die Sprache, in der du die Plattform liest, `en` oder `de`; auch die Mails an dich kommen in dieser Sprache. Auch `es` wird angenommen; spanische Texte fehlen aber noch, und die Mails an dich kommen dann auf Englisch. Eine leere Zeichenfolge löscht die Wahl, und bei der nächsten Anmeldung übernimmt das Konto die Sprache der Seite |
| `public_page` | `true` oder `false`: ob es deine öffentliche Seite gibt. Bei einem neuen Konto ausgeschaltet, bis du `true` sendest; bei jedem anderen Wert ist die Antwort 400 |

```bash
curl -X PATCH https://entrosana.app/api/me -H "Authorization: Bearer $T" -H "Content-Type: application/json" \
  -d '{"role": "teacher", "place": "Belp", "langs": ["de", "fr"]}'
```

Eine Fassung ohne Text wird nicht behalten. Wird die erste geleert, tritt die älteste der anderen an ihre Stelle, und `text_lang` ändert sich mit. Alles in einem Aufruf wird geprüft, bevor etwas geschrieben wird.

Die Antwort enthält `name`, `profile`, `text_lang` und `texts` noch einmal. Jede Änderung ist eine Zeile in der Aufzeichnung der Plattform, mit den Namen der geänderten Felder und ohne deren Inhalt oder Sprache; nur bei der öffentlichen Seite steht dabei, ob sie ein- oder ausgeschaltet wurde.

## Bild

`POST /api/me/avatar` mit `{"data": "…"}`: das Bild als base64 oder als URL mit `data:`, ein JPEG, PNG oder WebP mit höchstens 180 KB (die Kontoseite verkleinert ein Bild vor dem Senden auf 256 × 256). Die Antwort enthält `avatar`, den Schlüssel des Bildes, ebenso `GET /api/me`. `DELETE /api/me/avatar` entfernt es.

`GET /api/avatars/<id>` sendet das Bild an alle, solange die öffentliche Seite des Kontos eingeschaltet ist. Ist sie ausgeschaltet oder hat das Team das Konto aus der Öffentlichkeit genommen, kommt das Bild nur mit seinem Schlüssel, `GET /api/avatars/<id>?v=<key>`, den nur das Konto selbst erfährt; sonst ist die Antwort 404, auch für das Team. Ein neues Bild hat einen neuen Schlüssel. Solange ein solcher Entscheid gilt, hat auch das bisherige Bild einen anderen.

## Portfolio, Links, Arbeiten, Abschnitte und Art der Seite

`GET /api/me/portfolio` gibt zurück, was das Konto neben den Feldern des Profils für seine öffentliche Seite enthält:

```json
{"ok": true, "kind": "person",
 "sections": [{"key": "about", "on": true}, {"key": "documents", "on": true}, {"key": "links", "on": true},
              {"key": "works", "on": true}, {"key": "contributions", "on": true}, {"key": "journal", "on": true}],
 "portfolio_url": "https://example.org/portfolio",
 "links": [{"label": "School website", "url": "https://example.org/"}],
 "works": [{"name": "…", "publisher": "", "releaseDate": "2025-03", "url": "", "summary": ""}],
 "limits": {"links": 12, "works": 30, "label": 60, "url": 300, "name": 160, "publisher": 120, "summary": 600}}
```

`PUT /api/me/portfolio` nimmt einen oder mehrere der fünf Teile an. Ein Teil, der fehlt, bleibt, wie er ist; eine Liste ersetzt die gespeicherte ganz, in der gesendeten Reihenfolge. Alles wird geprüft, bevor etwas geschrieben wird: Wird ein Teil abgelehnt, ändert sich keiner.

| Teil | Regel |
|---|---|
| `kind` | `person` oder `organisation`: was die öffentliche Seite vorstellt. Das gibst du selbst an; entrosana prüft es nicht, und auf der Seite einer Organisation steht das unter dem Namen. `org` und `role` fallen dort weg |
| `portfolio_url` | die Adresse eines Portfolios an einem anderen Ort, nach der Regel für `url` bei einem Link; eine leere Zeichenfolge entfernt sie. Solange sie gesetzt ist, zeigt die öffentliche Seite eine Schaltfläche, die dorthin führt |
| `links` | höchstens 12 Objekte `{"label", "url"}`. `label`: 1 bis 60 Zeichen auf einer Zeile; abgelehnt, wenn ein Link, eine Webadresse oder eine E-Mail-Adresse darin steht, nach der Regel für `name` oben. `url`: eine Adresse mit `https://`, deren Hostname einen Punkt hat, ohne Benutzernamen und Passwort, ohne Leerzeichen, höchstens 300 Zeichen, so wie du sie liest, und 1’200, so wie ein Browser sie kodiert; gespeichert wird sie so, wie ein Browser sie liest. Ein Anmelde- oder Einladungslink der Plattform wird abgelehnt: Er würde andere bei dem Konto anmelden, für das er gemacht ist |
| `works` | höchstens 30 Objekte mit den Feldnamen von `publications` aus JSON Resume: `name` (1 bis 160 Zeichen, Pflicht), `publisher` (bis 120), `releaseDate` (`2025`, `2025-03` oder `2025-03-17`), `url` (wie bei einem Link), `summary` (bis 600, Zeilenumbrüche bleiben erhalten). Für `name`, `publisher` und `summary` gilt dieselbe Regel wie für den Namen eines Links |
| `sections` | die Abschnitte der Seite in der gewünschten Reihenfolge, jeder als `{"key", "on"}` oder nur als Schlüssel. Schlüssel: `about`, `documents`, `links`, `works`, `contributions`, `journal`; ein Schlüssel, der fehlt, wird hinten angefügt und ist eingeschaltet |

```bash
curl -X PUT https://entrosana.app/api/me/portfolio -H "Authorization: Bearer $T" -H "Content-Type: application/json" \
  -d '{"links": [{"label": "School website", "url": "https://example.org/"}], "sections": ["works", {"key": "journal", "on": false}]}'
```

Die Antwort ist der gespeicherte Stand, wie ihn `GET` zurückgibt, nur ohne die Grenzen. Wird etwas abgelehnt, ist die Antwort 400 und nennt den Eintrag, zum Beispiel `link 2: the address must begin with https://`. Jede Änderung ist eine Zeile in der Aufzeichnung der Plattform, mit den Namen der Teile, der Zahl der Einträge und der gewählten Art der Seite, nie mit dem Inhalt der Einträge, und zählt zu den [Änderungen eines Kontos](/reference/errors-and-limits); eine abgelehnte zählt nicht.

## Öffentliche Profile (ohne Token)

`GET /api/profiles/<id>` und `GET /api/profiles/slug/<name>` geben zurück:

```json
{"ok": true, "profile": {"id": 12, "name": "…", "slug": "…", "kind": "person", "sections": ["about", "documents", "links", "works", "contributions", "journal"],
  "standing": "contributor", "since": "2026-09-10", "avatar": null, "contact": "", "files": [],
  "profile": {"org": "", "role": "", "about": "", "bio": "", "place": "", "website": "", "langs": []}, "text_lang": null, "texts": {},
  "portfolio_url": "", "links": [{"label": "…", "url": "https://…"}], "works": [{"name": "…", "publisher": "", "releaseDate": "", "url": "", "summary": ""}],
  "modules": [{"title": "…", "slug": "…", "published": "…"}], "journal": [{"id": 1, "text": "…", "created": "…", "updated": null}]}}
```

Ein Profil ist nur öffentlich, solange das Konto seine Seite eingeschaltet hat (`public_page`), einen Namen hat und nicht vom Team aus der Öffentlichkeit genommen ist; sonst antworten beide Aufrufe 404, und die Suche lässt die Person und ihre Journaleinträge weg. Die E-Mail-Adresse zum Anmelden ist nie dabei.

`sections` nennt die Abschnitte, die das Konto zeigt, in seiner Reihenfolge. Ein ausgeschalteter Abschnitt wird nicht gesendet: `bio` kommt leer ohne `about`, `files` ohne `documents`, `website` und `links` ohne `links`, `works` ohne `works`, `modules` ohne `contributions`, `journal` ohne `journal`. `portfolio_url` gehört zu keinem Abschnitt. Bei `kind` `organisation` kommen `org` und `role` leer.

`text_lang` und `texts` sind dieselben wie in `GET /api/me`. Ist der Abschnitt `about` ausgeschaltet, kommt `bio` aber in jeder Fassung leer, und eine Fassung, von der nichts bleibt, wird nicht gesendet. Die öffentliche Seite zeigt jeden der drei Texte in der Sprache der Seite, und wo er fehlt, den der ersten Fassung.

`slug` ist der Name in einfachen Buchstaben, und `/contributors/<slug>` ist die zweite Adresse der Seite. Unter den Konten, deren Seite eingeschaltet ist, behält das früheste mit einem Namen die einfache Form; ein späteres erhält `_<number>` angehängt. Konten, deren Seite ausgeschaltet oder aus der Öffentlichkeit genommen ist, zählen nicht. Die Adresse mit dem Namen kann sich deshalb ändern, wenn ein früheres Konto mit demselben Namen seine Seite ein- oder ausschaltet, wenn das Team es aus der Öffentlichkeit nimmt oder diesen Entscheid aufhebt. Die Adresse mit der Nummer, `/p/<id>`, ändert sich nie: Verwende sie, wo ein Link lange halten soll.

## Journal

| Aufruf | Was er tut |
|---|---|
| `GET /api/me/journal` | deine Einträge, die neuesten zuerst: `{"items": [{"id", "text", "public", "created", "updated"}]}` |
| `POST /api/me/journal` | `{"text": "…", "public": true}`; Text 1 bis 2’000 Zeichen; ohne Angabe ist `public` false, ein Eintrag bleibt also privat, ausser du sendest `true`; bei allem ausser `true` oder `false` ist die Antwort 400; 60 Einträge in der Stunde; antwortet 201 mit `item` |
| `PATCH /api/me/journal/<id>` | `text`, `public` oder beides; `public` ist `true` oder `false`, bei allem anderen ist die Antwort 400 |
| `DELETE /api/me/journal/<id>` | löscht ihn |

## Um den Stand «Beitragende» bewerben

`POST /api/me/apply` mit `{"text": "…"}`, 20 bis 2’000 Zeichen. Antwortet 202 mit `{"application": {"id", "created"}}`. Offen sein kann immer nur eine Bewerbung; der Entscheid kommt per Mail und steht auch in der Antwort auf `GET /api/me`.

## Einladungen

| Aufruf | Was er tut |
|---|---|
| `GET /api/me/invites` | die neuesten 100 Einladungen, die du verschickt hast; `accepted` ist die Zeit, zu der daraus ein Konto entstanden ist, oder null |
| `POST /api/me/invites` | `{"email": "…", "message": "…"}`; die Nachricht bis 500 Zeichen, ohne Links und Webadressen (sonst 400); 403, solange das Team dein Konto [aus der Öffentlichkeit genommen](/get-started/set-up-your-profile#seite-oder-datei-melden) hat; dein Name muss angegeben sein; deine eigene E-Mail-Adresse und solche mit einem Konto werden abgelehnt; zehn Versuche in der Stunde je Konto, mitgezählt auch die an eine E-Mail-Adresse mit Konto; der Link gilt sieben Tage und funktioniert nicht mehr, sobald es zur E-Mail-Adresse ein Konto gibt |

## Daten herunterladen und Konto löschen

- `GET /api/me/export` gibt eine JSON-Datei zurück mit dem, was bei deinem Konto gespeichert ist: Konto, Profil in allen Sprachen, Journal, die Adresse des Portfolios, die Links, die Arbeiten und Publikationen und die Wahl der Abschnitte für deine öffentliche Seite, Bewerbungen, Vorschläge mit den Links zu ihren Dateien (die von vor dem 1. November 2026 auch mit dem Record Trail, der dabei war), Anfragen unter deiner E-Mail-Adresse, die Einladungen, die du verschickt hast, Dienste, die Liste deiner Dateien, Punkte, die Module, an denen du mitarbeitest, die Zeiten deiner angemeldeten Geräte, ein Entscheid des Teams, das Konto aus der Öffentlichkeit zu nehmen, mit der Begründung, und die Zeilen der Aufzeichnung zu deinem Konto und deinen Vorschlägen.
- `DELETE /api/me` löscht das Konto. Braucht ein frisches Token und einen Body, der das Konto nennt, das du meinst: `{"account": "you@example.org"}`. Ohne `account` oder mit der Adresse eines anderen Kontos ist die Antwort 409, und nichts wird gelöscht. Freiwillig im selben Body: `"keep": [ids]` und `"remove": [ids]` bestimmen für jeden veröffentlichten Vorschlag, ob das Modul unter deinem Namen im Katalog bleibt oder mitgelöscht wird; ohne sie gilt die Namensnennung, die beim Vorschlag gesetzt ist. Antwortet `{"ok": true, "kept": n, "unpublished": n, "deleted": n}`.

> **Owner:** Das Konto des Gründers kann sich nicht selbst löschen; die Antwort ist 409, bis er seine Rechte auf dem Server an ein anderes Konto weitergegeben hat.
