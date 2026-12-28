<!-- i18n-src: 884fa004 -->
# Record Trail

Die entrosana-Plattform führt zwei Ketten von Einträgen. Die eine gehört Ihnen und liegt in Ihrem Browser; die andere gehört der Plattform und liegt auf dem Server. Beide sind Hash-Ketten: Jeder Eintrag hat ein Siegel (einen Hash), das aus seinem Inhalt und dem Siegel des vorherigen Eintrags berechnet ist. Ändert jemand später einen Eintrag oder entfernt einen aus der Mitte, stimmt die Kette nicht mehr.

## Ihr Record Trail, im Browser

Jeder Schritt auf einer Tafel ist ein Eintrag: eine Karte, die Sie abhaken, wieder öffnen oder in eine andere Spalte verschieben. Dazu kommen jede Seite, die Sie öffnen, und jedes Projekt, das Sie aus einer Checkliste anlegen. Ohne Konto besteht die Liste nur, solange Sie auf der Seite bleiben; sind Sie angemeldet, bleibt sie in diesem Browser. Öffnen Sie im Menü **Record Trail** (die Rubrik ist zugeklappt, bis Sie sie öffnen): **Alle Einträge** und **Heute** zeigen die Einträge; **Kette prüfen** rechnet die Siegel nach und sagt Ihnen, ob die Kette stimmt; **Exportieren** lädt die Liste als Markdown-Datei herunter. Nichts davon erreicht die Plattform, auch nicht mit einem Vorschlag.

## Die Aufzeichnung der Plattform, auf dem Server

Jeder wichtige Schritt der Plattform ist eine Zeile: ein angeforderter Anmeldelink, eine bestätigte E-Mail-Adresse, ein eingegangener Vorschlag, ein Entscheid, eine Veröffentlichung, eine vergebene Rolle, ein eingetragener Dienst, eine hochgeladene Datei. Jede Zeile enthält die Zeit, die Art, die Kontonummer der Person, die gehandelt hat, den Gegenstand und einen kurzen Text. Zeilen seit dem 1. November 2026 enthalten weder Namen noch Adressen noch Texte der Personen, die die Plattform nutzen: nur Kontonummern, einen gekürzten Hash der E-Mail-Adresse, wo ein Link angefordert oder eine Einladung verschickt wurde, und die Webadresse eines veröffentlichten Moduls, die aus seinem Titel gebildet ist. Ältere Zeilen können zudem den Titel eines Vorschlags, die Begründung eines Entscheids oder den Namen eines beobachteten Dienstes enthalten, und Zeilen aus der Einrichtung der Plattform im September 2026 nennen unsere eigene E-Mail-Adresse. Liess sich eine Mail nicht senden, steht in der Zeile nur die Art des Fehlers: seine Klasse und der Code des Mailservers. Gerät trotzdem etwas in eine Zeile, das wie eine E-Mail-Adresse aussieht, wird es durch `<address>` ersetzt, bevor die Zeile geschrieben wird.

`GET /api/audit/verify` rechnet die ganze Kette nach und antwortet, ob sie stimmt und wie lang sie ist. Aufrufen darf das nur das Team (die Prüfenden und die Inhaberin oder der Inhaber).

## Warum die Aufzeichnung dauerhaft bleibt

Anhand der Kette kann das Team prüfen, ob die Geschichte eines Moduls später geändert wurde: wer es vorgeschlagen, wer entschieden und wer es veröffentlicht hat, und wann. Deshalb bleibt sie dauerhaft; so steht es auch in der Datenschutzerklärung.

## Was nach dem Löschen bleibt

Wird ein Konto gelöscht, bleiben seine Zeilen in der Aufzeichnung, mit der Kontonummer und einem gekürzten Hash der E-Mail-Adresse. Name und Adresse stehen nicht darin. Hat die Person gewählt, dass ein veröffentlichtes Modul unter ihrem Namen bleibt, steht der Name beim Modul, nicht in der Aufzeichnung.
