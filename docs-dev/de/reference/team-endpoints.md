<!-- i18n-src: 8d1e07ce -->
# Endpunkte des Teams

Aufrufe für die Prüfenden und den Gründer. Sie nehmen ein Bearer-Token eines Kontos mit der Rolle «Prüfende» oder «Gründer» an oder das Dienst-Token der Konsole. Andere Konten erhalten 403, bei den Listen der Vorschläge und der Module aber ihre eigenen; Aufrufe ohne Anmeldung erhalten 401.

## Vorschläge prüfen

| Aufruf | Rolle | Was er tut |
|---|---|---|
| `GET /api/contributions` | Team | gibt die neuesten 200 Vorschläge mit ihrem Status zurück, mit `?mine=1` nur deine eigenen; von welchem Konto einer stammt und welche Kontrollen vor der Veröffentlichung fehlschlagen, zeigt erst der Abruf dieses einen Vorschlags |
| `PATCH /api/contributions/<id>` mit `{"status": "reviewing"}` | Team | nimmt einen bestätigten Vorschlag in Prüfung; braucht keine Begründung, speichert keine und verschickt keine Mail |
| `PATCH /api/contributions/<id>` mit `{"status": "admitted"}` oder `"rejected"` und `reason` | Team | entscheidet; die Begründung hat mindestens drei Zeichen und geht per Mail an die Person, die den Vorschlag eingereicht hat |
| `PATCH /api/contributions/<id>` mit `{"status": "published"}` und `reason` | Gründer | veröffentlicht einen Vorschlag, der angenommen oder in Prüfung ist, in einem Schritt; ist eine Kontrolle nicht erfüllt, ist die Antwort 409 mit der Liste der Kontrollen, die fehlgeschlagen sind |
| `PATCH /api/contributions/<id>` mit `{"status": "admitted"}` ab `published` | Gründer | nimmt ein Modul aus dem Katalog zurück; auch das braucht `reason`, eine Begründung. Ist das Konto der Person, die den Vorschlag eingereicht hat, gelöscht, wird auch der Vorschlag gelöscht, und `item` in der Antwort ist `null` |

Veröffentlichen kann seit dem 10. September 2026 nur der Gründer; versuchen es Prüfende, ist die Antwort 403.

## Bewerbungen

| Aufruf | Was er tut |
|---|---|
| `GET /api/applications`, `?all=1` mit den entschiedenen | offene Bewerbungen mit der Person, die sich bewirbt |
| `PATCH /api/applications/<id>` mit `{"outcome": "approved"}` oder `"declined"` und `reason` | entscheidet; wird die Bewerbung angenommen, erhält das Konto die Rolle «Beitragende» |

## Mitglieder, Einladungen, Anfragen, Dienste

| Aufruf | Was er tut |
|---|---|
| `GET /api/actors` | jedes Konto mit Rollen, Stand, Profil, der Zahl der Vorschläge, offenen Bewerbungen, Geräte, Einladungen, Dienste und Dateien, `dormant_notice`, `public_page`, `page_kind` (`person` oder `organisation`, auch wenn die Seite ausgeschaltet ist), `hold` (`null`, oder seit wann und weshalb das Team das Konto aus der Öffentlichkeit genommen hat), `about_lang` (die Sprache von `about` oder `null`, wenn sie niemand angegeben hat; mit `?lang=<code>` kommt `about` in dieser Sprache, wenn das Konto es darin hat) und `confirmed`: die Zeit der ersten Bestätigung, oder null beim Platzhalter eines Vorschlags, dessen Link noch nicht geöffnet wurde |
| `GET /api/invites` | die neuesten 500 Einladungen mit der Person, die sie verschickt hat, und dem Ergebnis |
| `GET /api/requests`, `?all=1` | offene Anfragen; `PATCH /api/requests/<id>` mit `{"handled": true}` hakt eine ab |
| `GET /api/services` | die Dienste aller Konten mit Konto und Ziel, dazu die Momentaufnahme des Rechners, auf dem die Plattform läuft |
| `GET /api/me/modules` | beim Gründer jedes veröffentlichte Modul; alle anderen, auch Prüfende, erhalten die, an denen sie mitarbeiten |
| `GET /api/audit/verify` | die Prüfung der Kette: ob sie stimmt und wie viele Zeilen sie hat |

## Rollen

Ein Konto erhält die Rolle «Beitragende», wenn seine Bewerbung angenommen wird (`PATCH /api/applications/<id>`). Der Gründer vergibt und entzieht Rollen auf dem Server:

```bash
node api/admin.mjs grant someone@example.org reviewer
node api/admin.mjs revoke someone@example.org reviewer
```

Die Rollen heissen `contributor`, `reviewer` und `owner`. Jeder Schritt ist eine Zeile in der Aufzeichnung der Plattform; eine Mail geht nicht hinaus.

## Aus der Öffentlichkeit nehmen

Das Team kann aus der Öffentlichkeit nehmen, was ein Konto anderen zeigt, und es wieder freigeben. Einen API-Aufruf dafür gibt es nicht; der Gründer tut es auf dem Server, mit der Nummer des Kontos:

```bash
node api/admin.mjs hold 42
node api/admin.mjs lift 42
```

`hold` liest die Begründung von der Standardeingabe: Tippe sie ein, und schliesse auf einer leeren Zeile mit Ctrl-D ab, oder gib mit `< reason.txt` eine Datei an. Eine Begründung auf der Befehlszeile lehnt der Befehl ab, weil sie sonst im Verlauf der Shell stehen bliebe.

Die Nummer steht im Betreff einer Meldung und in der Adresse einer Seite oder Datei: `https://entrosana.app/p/<number>`, `https://entrosana.app/api/files/<number>/…`. Statt der Nummer kannst du auch diese Adressen angeben oder die E-Mail-Adresse des Kontos. Eine Adresse mit Namen, `https://entrosana.app/contributors/<name>`, geht nicht: Bis du handelst, kann sie zu einem anderen Konto mit demselben Namen führen. Der Befehl ändert dann nichts und listet die Konten mit diesem Namen und ihren Nummern auf.

Sieh dir die Seite an, bevor du sie aus der Öffentlichkeit nimmst: Solange der Entscheid gilt, antwortet sie auch dem Team mit 404. Führe den Befehl unter dem Benutzer aus, unter dem der Dienst der Plattform läuft; die Mail geht mit dessen Einstellungen hinaus.

`hold` wirkt zuerst und sendet dann die Begründung Wort für Wort an das Konto; nenne darin deshalb keine Drittperson. Die Begründung hat höchstens 600 Zeichen. Geht die Mail nicht hinaus, gilt der Entscheid trotzdem, und der Befehl sagt es; führe ihn dann noch einmal mit der Nummer und der Begründung aus: Er ersetzt die Begründung und sendet die Mail erneut. Auch `lift` wirkt zuerst und sendet dem Konto dann einen Satz; geht diese Mail nicht hinaus, zeigt der Befehl ihren Text, damit du ihn senden kannst. `list` zeigt alle geltenden Entscheide. Was ein solcher Entscheid umfasst, steht unter [Seite oder Datei melden](/get-started/set-up-your-profile#seite-oder-datei-melden).

Jeder dieser Schritte ist eine Zeile in der Aufzeichnung der Plattform, mit der Nummer des Kontos und ohne die Begründung.

## Ein Modul zurücknehmen

Ein veröffentlichtes Modul nimmt der Gründer auf der Seite «Offene Entscheide» zurück, in der Konsole oder auf dem Server mit der Nummer des Vorschlags:

```bash
node api/admin.mjs unpublish 12
```

Alle drei Wege tun dasselbe. Das Modul verlässt den Katalog. Seine Seite mit allen späteren Änderungen am Text, seine Punkte und die Liste der Beitragenden werden mitgelöscht, der Vorschlag ist wieder *angenommen*, so, wie er eingereicht wurde, und die Begründung geht Wort für Wort per Mail an die Person, die ihn eingereicht hat. Auf dem Server liest der Befehl die Begründung von der Standardeingabe, wie `hold`. Lässt sich die Katalogdatei nicht ändern, geschieht nichts, und es geht keine Mail hinaus. Einträge, die nicht aus einem Vorschlag stammen, lassen sich so nicht zurücknehmen.
