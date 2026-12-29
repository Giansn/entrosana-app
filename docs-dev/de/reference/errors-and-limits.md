<!-- i18n-src: 9ab6c045 -->
# Fehler und Grenzen

Jeder Fehler besteht aus einem Statuscode und einem Body `{"error": "…"}` mit dem Grund in einfachem Englisch. Für Skripte ist `error` da, immer auf Englisch. Bei den meisten Fehlern steht daneben `say`; damit zeigen die Seiten den Grund in der Sprache, in der sie gelesen werden. Das Feld enthält einen Schlüssel, einen englischen Satz und die Werte darin, zum Beispiel `{"key": "msg.work.noTitle", "text": "work {n} needs a title", "vars": {"n": 2}}`. Einige Fehler haben ein weiteres Feld; es steht dort, wo der Aufruf beschrieben ist.

## Statuscodes

| Code | Wann |
|---|---|
| 400 | ein Feld fehlt oder ist falsch aufgebaut; der Grund nennt es |
| 401 | kein Token oder ein abgelaufenes |
| 403 | das Token ist gültig, aber das Konto darf das nicht |
| 404 | unter dieser Kennung gibt es nichts, oder nichts, was du sehen darfst |
| 409 | der Stand der Dinge lässt es nicht zu: eine Kontrolle vor der Veröffentlichung ist nicht erfüllt, es gibt schon eine offene Bewerbung, das Konto hat schon 30 Dienste, ein `text_lang_was` stimmt nicht mehr, der Gründer will das eigene Konto löschen, `DELETE /api/me` nennt in `account` nicht das Konto dieses Tokens, das Token ist zu alt (`"fresh_required": true`) |
| 410 | ein Link aus einer Mail, der schon benutzt, abgelaufen oder ungültig ist |
| 411, 413, 415 | eine Datei beim Hochladen: ohne Längenangabe, zu gross oder von einer Art, die nicht angenommen wird; bei den anderen Aufrufen ist der Body zu gross (413) oder nicht als JSON gesendet (415) |
| 429 | eine Grenze ist erreicht; versuche es später noch einmal |
| 502 | eine Mail liess sich nicht senden |
| 503 | es werden schon 40 Dateien gleichzeitig heruntergeladen; ob die Datenbank antwortet, sagt `GET /api/healthz` |

## Grenzen je Stunde

Gezählt wird je Stunde im Arbeitsspeicher; gespeichert wird davon nichts, und ein Neustart der Plattform leert die Zähler. Eine Herkunft ist eine IPv4-Adresse oder die ersten 64 Bit einer IPv6-Adresse: Der Rest gehört zum selben Internetanschluss. Ein Anschluss ist eine IPv4-Adresse oder die ersten 48 Bit einer IPv6-Adresse. Über einer Grenze ist die Antwort 429, und der abgelehnte Aufruf speichert und ändert nichts; nur der erste Anmeldelink oder Vorschlag, der in einer Stunde abgelehnt wird, weil keine Mails mehr übrig sind, hinterlässt eine Zeile in der Aufzeichnung der Plattform, die das sagt.

| Was | Grenze |
|---|---|
| Vorschläge, Anfragen und das Kontaktformular | 5 in der Stunde je Herkunft und 15 in der Stunde je Anschluss, zusammen gezählt |
| Anmeldelinks an eine E-Mail-Adresse | 3 innert 20 Minuten, so lange gilt ein Link; ein Link, der geöffnet wurde oder sich nicht senden liess, zählt nicht. Adressen mit einem `+tag` zählen zusammen, getrennt von der Adresse ohne. Darüber enthält die Antwort `"reason": "address"` |
| Anmeldelinks von einem Anschluss | 5 in der Stunde; ab dem sechsten kommen sie aus einem Vorrat von 30 in der Stunde, den sich alle Anschlüsse teilen, damit sich eine Klasse gemeinsam anmelden kann |
| Vorschläge, Anfragen, Kontaktformular und Einladungen | 5 in der Stunde je E-Mail-Adresse, zusammen gezählt |
| Anmeldelinks insgesamt | 60 in der Stunde, für sich gezählt, damit die anderen Formulare sie nicht aufbrauchen; darüber ist die Antwort auf die Anforderung eines Links 429 |
| gespeicherte Anfragen insgesamt | 200 in der Stunde |
| Kontaktformular insgesamt | 20 in der Stunde; darüber ist die Antwort 429 |
| Änderungen eines Kontos | 120 in der Stunde, beim Team 1’200: jeder Aufruf, der eine Zeile in die Aufzeichnung der Plattform schreibt, zum Beispiel das Speichern des Profils, des Portfolios, eines Bildes, eines Journaleintrags, einer Datei, eines Dienstes oder eines Moduls oder das Herunterladen der eigenen Daten; darüber ist die Antwort «too many changes this hour; try again later». Abmelden, auf diesem oder auf anderen Geräten, und das Löschen des Kontos zählen nicht und gehen immer. Etwas zurückzunehmen zählt, wird aber nie abgelehnt: einen Eintrag oder eine Datei privat stellen oder löschen, das Bild, einen Link oder eine Arbeit entfernen, einen Abschnitt oder die ganze öffentliche Seite ausschalten, einen Vorschlag zurückziehen oder löschen, den eigenen Namen von einem Modul nehmen, eine beitragende Person oder einen Dienst entfernen |
| gleichzeitiges Herunterladen von Dateien | 40 für die ganze Plattform; darüber ist die Antwort 503 mit `Retry-After` |
| alle anderen Mails insgesamt | 60 Aufrufe in der Stunde, die Mails senden; eine Anfrage sendet zwei. Darüber wird nichts nachgeholt. Bei einem Vorschlag ohne Anmeldung mit seiner E-Mail-Adresse, bei einer Einladung und beim Kontaktformular ist die Antwort 429, und gespeichert wird nichts (sende den Vorschlag später oder angemeldet noch einmal, oder schreib an info@entrosana.com, ein Postfach, das ein grosses Sprachmodell (LLM) lesen kann). Eine Anfrage wird gespeichert, aber weder ihre Bestätigung noch die Mitteilung an das Team geht hinaus (das Team findet sie trotzdem in seiner Liste). Die Mitteilungen an das Team über eine neue Bewerbung oder einen bestätigten Vorschlag entfallen ebenso (beide stehen auf der Seite «Offene Entscheide»). Die Mitteilung an ein lange nicht benutztes Konto wartet auf den nächsten Durchgang, sechs Stunden später, und die drei Monate zählen erst ab einer Mitteilung, die hinausgegangen ist. Mails zu einem Entscheid und die Mitteilung über ein neues Gerät zählen nicht und gehen immer hinaus |
| Einladungen | 10 Versuche in der Stunde je Konto, mitgezählt auch die an eine E-Mail-Adresse mit Konto |
| Suchen | 1’200 in der Stunde je Herkunft |
| Journaleinträge | 60 in der Stunde je Konto |
| Punkte | 120 Änderungen in der Stunde je Konto |
| «jetzt prüfen» bei einem Dienst | für Konten, denen Prüfungen offenstehen, zurzeit das Team (sonst 403): 60 in der Stunde je Konto; höchstens sechs Prüfungen gleichzeitig für alle Konten zusammen, bei einer siebten ist die Antwort 429 |
| neue Dienste | 30 Versuche in der Stunde je Konto, abgelehnte mitgezählt |
| Lebenszeichen | 600 in der Stunde je Adresse |
| Hochladen von Dateien | 60 in der Stunde je Konto |

## Grössen

| Was | Grenze |
|---|---|
| Body eines Aufrufs | JSON bis 256 KB; beim Hochladen einer Datei bis 50 MB |
| Dienste je Konto | 30 |
| Dateien je Konto | 200, zusammen 400 MB |
| Journaleintrag | 2’000 Zeichen |
| Text eines Vorschlags | 4’000 Zeichen; 10 Links zu Dateien |
| Begründung eines Entscheids | 3 bis 2’000 Zeichen |
| Text eines Moduls | 4’000 Zeichen; 12 Eckdaten; 8 Zeilen unter «Was du erhältst» |
