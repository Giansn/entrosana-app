<!-- i18n-src: 31c11750 -->
# Dienste und Lebenszeichen

Du hast Dinge, die laufen müssen: einen Schulserver, einen gemeinsamen Ordner, eine Sicherung in der Nacht, einen MCP-Server, den dein Assistent benutzt. Die Seite «Laufende Dienste» führt deine Liste davon und zeigt für jeden Eintrag einen Punkt: grün, wenn der Dienst geantwortet hat; gelb, wenn etwas nicht stimmt; ein leerer Ring, solange die entrosana-Plattform noch nichts von ihm gehört hat oder ihn zurzeit nicht prüft. Das Prüfen übernimmt die Plattform. Fällt etwas aus, schickt sie keine Nachricht; schau deshalb ab und zu auf der Seite «Laufende Dienste» nach.

## Zwei Richtungen

**Die Plattform prüft deinen Dienst.** Du gibst der Plattform die Adresse deines Dienstes, und sie ruft ihn in einem festen Abstand auf. Zurzeit ist diese Richtung dem Team der Plattform vorbehalten, also dem Gründer und den Prüfenden; die andere, das Lebenszeichen, funktioniert mit jedem Konto. Es gibt vier Arten:

| Art | Was du angibst | Was die Plattform tut |
|---|---|---|
| Adresse | eine Webadresse, `https://…` | öffnet sie und erwartet eine Antwort mit einem Status unter 400 |
| MCP | den Endpunkt eines MCP-Servers («Streamable HTTP») | sendet `initialize` und `tools/list` und zählt die Werkzeuge; verlangt der Server einen Schlüssel, steht in der Liste «Anmeldung nötig» |
| Port | `host:port` | prüft, ob der Port antwortet |
| Zertifikat | einen Hostnamen | liest das TLS-Zertifikat; zwei Wochen bevor es abläuft, wird der Punkt gelb |

**Dein Dienst meldet sich bei der Plattform.** Für Dinge, die die Plattform nicht selbst erreicht: einen Rechner in deinem Netz, einen Cronjob, ein Skript für die Sicherung. Die Plattform gibt dir eine geheime Webadresse. Dein Programm ruft sie bei jedem Lauf auf; ein solcher Aufruf heisst Lebenszeichen. Solange die Aufrufe kommen, bleibt der Punkt grün. Bleiben sie länger aus als der gewählte Abstand, wird der Punkt gelb, und in der Liste steht «verspätet»; nach dem doppelten Abstand steht dort «verstummt».

## Abstand

Alle 5 oder 15 Minuten, jede Stunde, alle 4 Stunden, einmal am Tag. Bei einer Prüfung ist das der Abstand, in dem die Plattform den Dienst aufruft. Bei einem Lebenszeichen ist es der Abstand, in dem ein Aufruf eintreffen muss.

## Von wo aus geprüft wird

Die Plattform prüft von ihrem Server in der Schweiz aus. Adressen in privaten Netzen, etwa 10.x, 192.168.x, `.local` und Namen in einem Tailnet, werden abgelehnt; nur für den Gründer der Plattform gilt das nicht, weil der Rechner, auf dem die Plattform läuft, selbst in einem solchen Netz steht. Die Plattform achtet darauf vor jeder Prüfung, nicht nur beim Eintragen, und noch einmal bei jeder Weiterleitung, mit der eine Adresse antwortet: Zeigt ein Name später in ein privates Netz, wird der Punkt gelb, und die Liste nennt den Grund.

## Wer was sieht

Du siehst deine Liste, und das Team der Plattform sieht sie auch: Der Gründer und die Prüfenden können die Dienste jedes Kontos lesen, mit der ganzen Adresse, an die eine Prüfung geht. Schreib deshalb keine Passwörter und keine Schlüssel in eine Adresse. Ausser dir und dem Team sieht niemand deine Dienste. Die Liste ist nicht öffentlich; dir zeigt sie Name, Kategorie und Ergebnis. Der Gründer sieht in derselben Liste auch die Dienste des Rechners, auf dem die Plattform läuft; sie werden alle zehn Minuten dort abgelesen.

## Grenzen

Bis zu 30 Dienste je Konto. Die Adresse für ein Lebenszeichen nimmt 600 Aufrufe in der Stunde an. «jetzt prüfen» geht 60 Mal in der Stunde; das betrifft nur Konten, deren Dienste die Plattform prüft, zurzeit die des Teams.
