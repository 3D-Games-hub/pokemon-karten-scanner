# Kartenscanner

Web-App, die Pokémonkarten mit der Handykamera erkennt, mit dem Cardmarket-Preis versieht und in einer Sammlung speichert. Sie läuft ohne Konto, ohne Server und ohne Claude.

**App:** https://3d-games-hub.github.io/pokemon-karten-scanner/

## So funktioniert sie

- **Erkennen:** Die App vergleicht das Kamerabild auf dem Gerät mit allen bekannten Karten (`daten/`). Kein Foto verlässt das Handy. Erkannte Karten werden sofort gespeichert. Gibt es dasselbe Bild in mehreren Sets, fragt die App nach der Nummer.
- **Preise:** Cardmarket-Trendpreise in Euro, täglich aktualisiert, über die offene Schnittstelle von [TCGdex](https://tcgdex.dev). Sie gelten über alle Sprachen und Zustände hinweg.
- **Speichern:** Die Sammlung liegt im Browser des Geräts. Unter „Sammlung → Sichern“ gibt es eine Sicherungsdatei und eine CSV-Tabelle.
- **Neue Karten:** `.github/workflows/kartendaten.yml` ergänzt jede Woche neu erschienene Karten. Von Hand: Actions → „Kartendaten aktualisieren“ → „Run workflow“.

Rund 1.500 Karten haben bei TCGdex noch kein Bild. Die Kamera erkennt sie nicht, sie lassen sich aber über „Suchen“ hinzufügen. Sets, die es nur auf Japanisch gibt, sind nicht enthalten.

## Entwicklung

```
npm ci
npm run datenbank                   # Kartendaten ergänzen
npm test                            # Preislogik
node test/erkennung.mjs 100         # Trefferquote mit nachgestellten Fotos
node test/kamera.mjs <id1> <id2>    # Durchlauf im Browser (braucht playwright)
```

Kartendaten und Bilder: TCGdex (MIT). Kein Angebot von Nintendo, The Pokémon Company oder Cardmarket.
