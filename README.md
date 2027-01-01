# Kartenscanner

Web-App, die Pokémonkarten mit der Handykamera erkennt, mit dem Cardmarket-Preis versieht und in einer Sammlung speichert. Sie läuft ohne Konto, ohne Server und ohne Claude.

**App:** https://3d-games-hub.github.io/pokemon-karten-scanner/

## So funktioniert sie

- **Erkennen:** Die App vergleicht das Kamerabild auf dem Gerät mit allen bekannten Karten (`daten/`). Kein Foto verlässt das Handy. Erkannte Karten werden sofort gespeichert. Ob eine Karte deutsch, englisch oder japanisch ist, entscheidet ein Vergleich der Schrift mit den Kartenbildern von TCGdex. Bleiben mehrere Sets möglich, fragt die App nach der Nummer.
- **Preise:** Cardmarket-Trendpreise in Euro, täglich aktualisiert, über die offene Schnittstelle von [TCGdex](https://tcgdex.dev). Sie gelten über alle Sprachen und Zustände hinweg.
- **Speichern:** Die Sammlung liegt im Browser des Geräts. Unter „Sammlung → Sichern“ gibt es eine Sicherungsdatei und eine CSV-Tabelle.
- **Neue Karten:** `.github/workflows/kartendaten.yml` ergänzt jede Woche neu erschienene Karten. Von Hand: Actions → „Kartendaten aktualisieren“ → „Run workflow“.

Grenzen:

- Rund 1.500 westliche und 5.100 asiatische Karten lassen sich nicht über die Kamera erkennen, weil TCGdex kein passendes Bild hat. Sie sind über „Suchen“ zu finden.
- Bei vielen älteren asiatischen Karten kennt die App nur das westliche Bild mit demselben Motiv. Dann hilft es, über der Kamera „Japanisch“ oder „Chinesisch“ zu wählen.
- Japanisch und Chinesisch werden nicht automatisch unterschieden.
- Ob eine Karte normal, Reverse, Pokéball oder Meisterball ist, wählt man selbst.

## Entwicklung

```
npm ci
npm run datenbank                   # Kartendaten ergänzen
npm test                            # Preislogik
node test/erkennung.mjs 100         # Trefferquote mit nachgestellten Fotos
HOLO=1 node test/erkennung.mjs 100  # dasselbe mit Folienmuster, Schatten und Hülle
node test/kamera.mjs <id1> <id2>    # Durchlauf im Browser (braucht playwright)
```

Kartendaten und Bilder: TCGdex (MIT). Kein Angebot von Nintendo, The Pokémon Company oder Cardmarket.
