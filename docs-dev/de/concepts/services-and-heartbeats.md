<!-- i18n-src: 13b1a25a -->
# Dienste und Lebenszeichen

Sie haben Dinge, die laufen müssen: einen Schulserver, einen gemeinsamen Ordner, eine Sicherung in der Nacht, einen MCP-Server, den Ihr Assistent benutzt. Die Seite «Laufende Dienste» führt Ihre Liste davon und zeigt für jeden Eintrag einen Punkt: grün, wenn der Dienst geantwortet hat; gelb, wenn etwas nicht stimmt; ein leerer Ring, solange die entrosana-Plattform noch nichts von ihm gehört hat oder ihn zurzeit nicht prüft. Das Prüfen übernimmt die Plattform. Fällt etwas aus, schickt sie keine Nachricht; schauen Sie deshalb ab und zu auf der Seite «Laufende Dienste» nach.

## Zwei Richtungen

**Die Plattform prüft Ihren Dienst.** Sie geben der Plattform die Adresse Ihres Dienstes, und sie ruft ihn in einem festen Abstand auf. Zurzeit ist diese Richtung dem Team der Plattform vorbehalten, also der Inhaberin oder dem Inhaber und den Prüfenden; die andere, das Lebenszeichen, funktioniert mit jedem Konto. Es gibt vier Arten:

| Art | Was Sie angeben | Was die Plattform tut |
|---|---|---|
| Adresse | eine Webadresse, `https://…` | öffnet sie und erwartet eine Antwort mit einem Status unter 400 |
| MCP | den Endpunkt eines MCP-Servers («Streamable HTTP») | sendet `initialize` und `tools/list` und zählt die Werkzeuge; verlangt der Server einen Schlüssel, steht in der Liste «Anmeldung nötig» |
| Port | `host:port` | prüft, ob der Port antwortet |
| Zertifikat | einen Hostnamen | liest das TLS-Zertifikat und warnt zwei Wochen, bevor es abläuft |

**Ihr Dienst meldet sich bei der Plattform.** Für Dinge, die die Plattform nicht selbst erreicht: einen Rechner in Ihrem Netz, einen Cronjob, ein Skript für die Sicherung. Die Plattform gibt Ihnen eine geheime Webadresse. Ihr Programm ruft sie bei jedem Lauf auf; ein solcher Aufruf heisst Lebenszeichen. Solange die Aufrufe kommen, bleibt der Punkt grün. Bleiben sie länger aus als der gewählte Abstand, wird der Punkt gelb, und in der Liste steht «verspätet»; nach dem doppelten Abstand steht dort «verstummt».

## Abstand

Alle 5 oder 15 Minuten, jede Stunde, alle 4 Stunden, einmal am Tag. Bei einer Prüfung ist das der Abstand, in dem die Plattform den Dienst aufruft. Bei einem Lebenszeichen ist es der Abstand, in dem ein Aufruf eintreffen muss.

## Von wo aus geprüft wird

Die Plattform prüft von ihrem Server in der Schweiz aus. Adressen in privaten Netzen, etwa 10.x, 192.168.x, `.local` und Namen in einem Tailnet, werden abgelehnt; nur für die Inhaberin oder den Inhaber der Plattform gilt das nicht, weil der Rechner, auf dem die Plattform läuft, selbst in einem solchen Netz steht. Die Plattform achtet darauf vor jeder Prüfung, nicht nur beim Eintragen, und noch einmal bei jeder Weiterleitung, mit der eine Adresse antwortet: Zeigt ein Name später in ein privates Netz, wird der Punkt gelb, und die Liste nennt den Grund.

## Wer was sieht

Sie sehen Ihre Liste, und das Team der Plattform sieht sie auch: Die Inhaberin oder der Inhaber und die Prüfenden können die Dienste jedes Kontos lesen, mit der ganzen Adresse, an die eine Prüfung geht. Schreiben Sie deshalb keine Passwörter und keine Schlüssel in eine Adresse. Sonst sieht sie niemand. Die Liste ist nicht öffentlich; Ihnen zeigt sie Name, Kategorie und Ergebnis. Die Inhaberin oder der Inhaber sieht in derselben Liste auch die Dienste des Rechners, auf dem die Plattform läuft; sie werden alle zehn Minuten dort abgelesen.

## Grenzen

Bis zu 30 Dienste je Konto. Die Adresse für ein Lebenszeichen nimmt 600 Aufrufe in der Stunde an. «jetzt prüfen» geht 60 Mal in der Stunde; das betrifft nur Konten, deren Dienste die Plattform prüft, zurzeit die des Teams.
