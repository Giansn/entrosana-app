<!-- i18n-src: 8332e2e1 -->
# Dateien im Konto aufbewahren

Jedes Konto hat 400 MB auf dem Server der entrosana-Plattform in der Schweiz: für die Dateien deiner Module, für Arbeitsblätter und für alles, worauf du in einem Vorschlag verlinken möchtest.

## Schritte

1. Öffne [deine Kontoseite](https://entrosana.app/me), Reiter **Meine Arbeit**, Abschnitt **Dokumente**.
2. Drücke **Eine Datei hochladen**, wähle die Datei, gib ihr einen Titel und drücke **Hochladen**. Bis 50 MB je Datei, 200 Dateien je Konto.
3. Entscheide bei jeder Datei, ob sie **öffentlich** ist. Eine öffentliche Datei hat einen Link, den jede Person öffnen kann; eine private gibt die Plattform nur dir heraus, wenn du angemeldet bist. Auch dem Team bietet sie keinen Weg, eine private Datei zu öffnen; wer den Server verwaltet, könnte sie technisch lesen.
4. Über **Bearbeiten** in der Zeile einer Datei änderst du ihren Titel, stellst sie öffentlich oder privat oder löschst sie. Eine gelöschte Datei ist sofort aus deinem Konto verschwunden und spätestens nach etwa sieben Wochen auch aus dem nächtlichen Archiv; ältere Kopien ausserhalb dieses Archivs können sie noch enthalten ([Was wir speichern, und wie lange](/privacy/retention)).

## Erlaubte Dateien

`.pdf`, `.png`, `.jpg`, `.jpeg`, `.webp`, `.gif`, `.md`, `.txt`, `.csv`, `.docx`, `.xlsx`, `.pptx`, `.odt`, `.ods`, `.odp`, `.zip`.

Andere Dateien werden abgelehnt; die Meldung nennt alle erlaubten Endungen. Umbenennen lässt sich eine Datei nur über die API; ihre Endung behält sie auch dort.

## Links

Der Link einer öffentlichen Datei hat die Form `https://entrosana.app/api/files/<account>/<file>/<name>`. Verwende ihn in einem Vorschlag oder auf der Seite eines Moduls. Er funktioniert nicht mehr, wenn du die Datei löschst, umbenennst oder privat stellst: Der Link enthält den Namen der Datei; mit einem anderen Namen meldet die Plattform 404 (nicht gefunden). Für andere funktioniert er auch nicht, solange das Team dein Konto [aus der Öffentlichkeit genommen](/get-started/set-up-your-profile#seite-oder-datei-melden) hat. Bei einer privaten Datei sehen alle ausser dir dieselbe Meldung. Beachte: Eine Kopie, die abgerufen wurde, als die Datei öffentlich war, kann danach noch etwa fünf Minuten ausgeliefert werden.

> **Note:** Jedes Hochladen, Ändern und Löschen einer Datei ist eine Zeile in der Aufzeichnung der Plattform, mit der Nummer der Datei und ohne ihren Inhalt.
