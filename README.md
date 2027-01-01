# Kartenscanner

Web-App, die Pokémonkarten mit der Handykamera erkennt, mit dem Cardmarket-Preis versieht und in einer Sammlung speichert. Sie läuft ohne Konto, ohne Server und ohne Claude.

**App:** https://3d-games-hub.github.io/pokemon-karten-scanner/

## So funktioniert sie

- **Erkennen:** Die App vergleicht das Kamerabild auf dem Gerät mit allen bekannten Karten (`daten/`). Kein Foto verlässt das Handy. Erkannte Karten werden sofort gespeichert. Set, Nummer und Sprache liest sie unten links auf der Karte ab, auch wenn sie das Bild nicht kennt (ein kleines neuronales Netz in `daten/leser.bin`, trainiert mit `werkzeug/lesen/`). Ist dort nichts zu lesen, etwa bei Karten vor 2017, vergleicht sie die Schrift mit den Kartenbildern von TCGdex und fragt im Zweifel nach der Nummer.
- **Preise:** Der „Ab“-Preis von Cardmarket in Euro (günstigstes Angebot, ohne Angebot der Trend), täglich aktualisiert, über die offene Schnittstelle von [TCGdex](https://tcgdex.dev). Sie gelten über alle Sprachen und Zustände hinweg.
- **Speichern:** Die Sammlung liegt im Browser des Geräts. Unter „Sammlung → Sichern“ gibt es eine Sicherungsdatei und eine CSV-Tabelle.
- **Verkaufen:** Unter „Sammlung → Verkaufen“ wählst du Karten und Preise. Die App gibt eine Datei für [TCG PowerTools](https://tcgpowertools.com) (dort „Import a file“) und eine nach Sets sortierte Liste aus. Direkt bei Cardmarket einstellen kann sie nicht, weil Cardmarket derzeit keine neuen Zugänge zur Schnittstelle vergibt. Die Vorschläge rechnen vom Trend aus. Vorgeschlagen wird der „Ab“-Preis; ein Abschlag nach Zustand (Faustregel) lässt sich zuschalten.
- **Finanzen:** Einkäufe, Verkäufe und Ausgaben eintragen, auch direkt aus den Details einer Karte. Die App rechnet den Gewinn im Jahr aus, verfolgt Sendungen (Dienst, Nummer, Stand, Link zur Sendungsverfolgung), zeigt je Plattform die Grenzen für die Meldung ans Finanzamt und gibt alles als Tabelle aus. Die Einträge sind Teil der Sicherungsdatei.
- **Neue Karten:** `.github/workflows/kartendaten.yml` ergänzt jede Woche neu erschienene Karten. Von Hand: Actions → „Kartendaten aktualisieren“ → „Run workflow“.

Grenzen:

- Gut 400 westliche und 3.800 asiatische Karten lassen sich nicht über die Kamera erkennen, weil es kein passendes Bild gibt. Sie sind über „Suchen“ zu finden. Mit `werkzeug/eigene.mjs` lassen sich einzelne davon aus einem eigenen Foto aufnehmen.
- Karten auf vereinfachtem Chinesisch (Kürzel mit C am Ende, etwa CSV3C) stehen nicht in den Kartendaten. Set und Nummer liest die App ab, ein Cardmarket-Preis ist dafür nicht hinterlegt.
- Bei vielen älteren asiatischen Karten kennt die App nur das westliche Bild mit demselben Motiv. Dann hilft es, über der Kamera „Japanisch“ oder „Chinesisch“ zu wählen.
- Japanisch und Chinesisch werden nicht automatisch unterschieden.
- Jubiläumskarten (Celebrations, McDonald’s 2021) erkennt die App am Logo mit der 25. Ist es nicht klar zu sehen oder gibt es die Karte auch in der Ausgabe zu 30 Jahren, fragt sie nach.
- Ob eine Karte normal, Reverse, Pokéball oder Meisterball ist, wählt man selbst.

## Entwicklung

```
npm ci
npm run datenbank                   # Kartendaten ergänzen
npm test                            # Preis- und Verkaufslogik
node test/erkennung.mjs 100         # Trefferquote mit nachgestellten Fotos
HOLO=1 node test/erkennung.mjs 100  # dasselbe mit Folienmuster, Schatten und Hülle
node test/kamera.mjs <id1> <id2>    # Durchlauf im Browser (braucht playwright)
```

Kartendaten und Bilder: TCGdex (MIT). Kein Angebot von Nintendo, The Pokémon Company oder Cardmarket.
