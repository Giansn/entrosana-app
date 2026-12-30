<!-- i18n-src: 7d418e80 -->
# Lebenszeichen einrichten

Für Programme und Rechner, die die entrosana-Plattform nicht selbst erreicht: Diese rufen stattdessen die Plattform auf, und der Punkt bleibt grün, solange die Aufrufe kommen.

## Schritte

1. Melde dich an und öffne [entrosana.app/services](https://entrosana.app/services).
2. Drücke **+ Dienst eintragen** und gib dem Dienst einen Namen.
3. Wähle unter **Wer ruft wen auf** die Richtung **Mein Dienst meldet sich bei der Plattform**. Eintippen musst du nichts, das Feld für die Adresse verschwindet.
4. Stelle unter **Wie oft** ein, in welchem Abstand ein Aufruf eintreffen muss. Läuft das Programm jede Stunde, wähle «alle 4 Stunden». Dann wird der Punkt nicht gelb, wenn es sich einmal verspätet.
5. Drücke **Eintragen und Adresse anzeigen**. Die geheime Adresse erscheint nur dieses eine Mal, mit einer fertigen Befehlszeile.
6. Kopiere die Adresse in das Programm oder auf den Rechner, den du beobachten möchtest, und lass sie nach jedem erfolgreichen Lauf aufrufen.

## Die Adresse

```
https://entrosana.app/api/hooks/<long random key>
```

GET und POST zählen beide. Ein freiwilliger Text `status` wird gespeichert und in der Liste gezeigt.

```bash
curl -fsS "https://entrosana.app/api/hooks/<key>?status=ok"
```

In einem Cronjob, wenn die Arbeit getan ist:

```
17 3 * * * /usr/local/bin/backup.sh && curl -fsS "https://entrosana.app/api/hooks/<key>?status=ok"
```

## Was sich bewährt

- Lege die Adresse in einer Datei mit den Rechten 600 ausserhalb jedes Repositorys ab und lies sie von dort.
- Ruf die Adresse nur nach einem Erfolg auf. Ein misslungener Lauf zeigt sich dann als fehlendes Lebenszeichen.
- **neue Adresse** in der Zeile erstellt eine neue und macht die alte ungültig. Tu das, wenn die Adresse in fremde Hände geraten sein könnte.

> **Warning:** Die Adresse wird nur einmal gezeigt. Wer sie hat, kann den Punkt grün halten. Behandle sie deshalb wie ein Passwort.
