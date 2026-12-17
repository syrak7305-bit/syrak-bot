# SyrakBot 3.3.0 – Level-System, Charakter, Owner-Fix

**Datum:** 2026-12-17
**Basis:** 3.2.0
**Regel:** Direkt im bestehenden Projekt weiterentwickelt. Keine Funktion aus 3.2
wurde entfernt, kein Befehl umbenannt, keine Datei „neu von Grund auf“ gebaut.

---

## 1. Behobene Fehler

### `!owner` behauptete, es sei kein Owner eingerichtet

**Symptom:** Der Bot erkannte den Absender eindeutig als Owner (Befehle mit
Owner-Rechten funktionierten), aber `!owner` antwortete „Ich habe keinen Owner“.

**Ursache:** Der Befehl prüfte ausschließlich `config.ownerNumbers`. Bei
`OWNER_AUTO_SELF=true` (Standard) steht dort nichts – der Owner ergibt sich aus
dem eigenen Konto. Die Prüfung war also unvollständig, nicht die Erkennung.

**Lösung:**

- `config.js` bekam zwei neue Funktionen:
  - `getOwnerNumbers()` – sammelt alle bekannten Owner-Nummern aus
    `OWNER_NUMBERS`, `OWNER_AUTO_SELF`, `OWNER_JIDS` und `OWNER_LIDS`
  - `getOwnerSummary()` – liefert zusätzlich `configured`, `source`, `selfJids`,
    `jids`, `lids`
- `commands/owner.js` wurde auf `getOwnerSummary()` umgestellt und behandelt
  jetzt drei Fälle sauber:
  1. Nummer(n) bekannt → echte vCard-Kontaktkarte(n)
  2. nur LID/eigenes Konto → erklärt den tatsächlichen Zustand, statt ihn zu leugnen
  3. wirklich nichts konfiguriert → erklärt `OWNER_NUMBERS` und `OWNER_AUTO_SELF`

### `!info` zeigte „Owner: nicht konfiguriert“

Dieselbe Ursache. Die Zeile lautet jetzt:

- `nicht eingerichtet` – nur wenn es stimmt
- `1 Nummer (OWNER_NUMBERS)` – bei eingetragener Nummer
- `eigenes Konto (OWNER_AUTO_SELF)` – beim eigenen Konto als Owner

### Prüfung aller bestehenden Befehle

Alle 48 Befehle aus 3.2 wurden automatisiert durchgespielt: 6 Argumentvarianten
× 4 Kontexte (Gruppe/Owner mit Metadaten, Gruppe/Mitglied mit Metadaten,
Gruppe/Owner ohne Metadaten, DM/Owner) = **1152 Aufrufe**.

Ergebnis: **keine Ausnahmen, keine Handler-Fehler, keine stummen Nicht-Antworten.**
Über die beiden Owner-Anzeigen hinaus gab es keine weiteren Defekte.

### Reaktion auf Nachrichten von Mitgliedern

Der Handler unterscheidet nicht zwischen Owner und Mitglied – geprüft und mit
`test/leveling.test.js` („Der Bot reagiert auch auf Nachrichten von Nicht-Ownern“)
dauerhaft abgesichert.

---

## 2. Neues Level- und Ranking-System

**`lib/leveling.js`** (neu, ~500 Zeilen) – die komplette Logik:

| Funktion | Zweck |
|---|---|
| `xpForLevel(level)` | XP-Schwelle eines Levels (Dreieckszahl) |
| `levelForXp(xp)` | Level zu einem XP-Stand (exakte Umkehrung) |
| `progressFor(xp)` | Level, aktuelle XP, benötigte XP, Prozent |
| `progressBar(percent)` | Textbalken für die Ausgabe |
| `createLeveling({store, config, logger})` | Dienst mit Persistenz |

**XP-Kurve:** `xpForLevel(n) = 100 · n · (n+1) / 2`
→ Level 1 = 100, Level 2 = 300, Level 3 = 600, Level 4 = 1000, Level 10 = 5500.
Obergrenze: Level 500.

**Speicherung:** `data/state.json` → `chats[<chatId>].levels[<userId>]` mit
`xp`, `level`, `messages`, `lastXpAt`, `windowStart`, `windowXp`, `lastHash`,
`lastHashAt`, `dailyAt`, `firstSeenAt`, `name`, `aliases`.

**XP für jede Nachricht:** Der Aufruf sitzt in `lib/handler.js` direkt nach
`recordMessage()` und damit **vor** der Präfix-Erkennung. Jede Nachricht zählt,
nicht nur Befehle.

**Trennung pro Gruppe:** Der Chat ist Teil des Speicherpfads. Dieselbe Person hat
in jeder Gruppe ein eigenes Level.

**Level-Up im Chat:** Bei `xpAnnounceLevelUp` schreibt der Bot automatisch eine
Glückwunsch-Nachricht (7 wechselnde Vorlagen aus `lib/personality.js`).

**Spam-Schutz – drei unabhängige Bremsen:**

1. `XP_COOLDOWN_MS` (Standard 20 s) – Mindestabstand pro Person und Chat
2. gleicher Text zählt innerhalb von 10 Minuten nur einmal (FNV-1a-Hash)
3. `XP_HOURLY_CAP` (Standard 600) – Obergrenze pro Person und Stunde

Zusätzlich: `XP_MIN_LENGTH` (Standard 4 Zeichen) und `XP_MAX_PER_MESSAGE`
(Standard 25).

**Kein doppeltes Profil bei wechselnder Kennung:** WhatsApp liefert je nach
Gruppe `…@lid` oder `…@s.whatsapp.net`. `resolveUserKey()` sucht vorhandene
Einträge über die gespeicherten Aliase und `sameUser()` und führt sie zusammen.
`pickUserKey()` bevorzugt die Telefonnummer.

**Neue Befehle:**

| Befehl | Aliase | Beschreibung |
|---|---|---|
| `!rank` | `rang`, `xp`, `me` | Eigenes Level, XP, Platz, Fortschritt |
| `!top` | `leaderboard`, `rangliste`, `bestenliste`, `best` | Top 10 (bzw. `!top 25`) |
| `!level` | `lvl`, `stufe` | Level einer Person |
| `!profile` | `profil`, `spielerprofil`, `card` | Spielerprofil inkl. Tagesbonus |
| `!daily` | `täglich`, `taeglich`, `bonus` | Täglicher Bonus, einmal pro 24 h |
| `!resetxp` | `xpreset`, `resetrank` | Admin: XP einer Person zurücksetzen |

**`lib/ranking-view.js`** (neu) – gemeinsame Darstellung: Zielperson auflösen
(Mention → Zitat → Nummer → Absender), Namen anzeigen, Zahlen formatieren,
Fortschrittsbalken bauen, Rang-Abzeichen.

**Persistenz über Neustart:** getestet in `test/leveling.test.js`
(„XP überleben einen Neustart“) – Store schließen, neu laden, Werte identisch.

---

## 3. Charakter und neue Funktionen

**`lib/personality.js`** (neu) – alle Texte an einer Stelle, ohne KI, ohne
Netzwerk. Grundregel im Dateikopf: *frech, selbstbewusst, nie beleidigend.*
Der Spott trifft immer die Situation oder den Bot selbst, nie die Person.

Enthalten: 7 Level-Up-Vorlagen, 10 Witze, 10 Fakten, 5 Sprüche für unbekannte
Befehle, 4 Fehler-Sprüche, 4 Tagesbonus-Sprüche, Rang-Kommentare pro Levelstufe.

**`!about`** zeigt jetzt: Wer ich bin · Wie ich gebaut bin · Meine Geschichte ·
Mein Entwickler · Was ich kann · Was ich nicht kann · Laufzeit und Präfix.
Befehlsanzahl und Laufzeit kommen live aus dem laufenden System.

**Unbekannte Befehle** antworten jetzt mit einer frechen Zeile statt mit einer
Standardfloskel. **Fehlermeldungen** bekommen einen trockenen Kommentar angehängt.

**Neue Spaß-Befehle:** `!joke` (`witz`, `scherz`) und `!fact` (`fakt`, `funfact`).

**`!menu`** hat die neue Kategorie „Level“ mit eigenem Symbol.

---

## 4. Kostenloser 24/7-Server

Siehe [`DEPLOYMENT.md`](DEPLOYMENT.md), Abschnitt „Dauerhaft kostenloses
Hosting“. Kurzfassung: **Oracle Cloud Always Free** ist die einzige seriöse
Option, die dauerhaft kostenlos und ohne Abschaltung ist. Render/Fly/Railway
Free sind für einen Baileys-Bot unbrauchbar (Spin-Down, flüchtiges Dateisystem,
kein dauerhaft laufender Prozess).

**Wichtig und ehrlich:** Eine echte 24/7-Verbindung wurde hier **nicht**
getestet. In dieser Umgebung gibt es keinen dauerhaft laufenden Server und
keine echte WhatsApp-Session. Was getestet wurde, steht in Abschnitt 6.

---

## 5. Sicherheit

- `auth_info/` und `.env` bleiben in `.gitignore` – geprüft, nicht verändert.
- Keine Session-Daten, keine Telefonnummer, keine Schlüssel im Repository.
- Der PID-Lock (`data/bot.lock`) verhindert weiterhin den Doppelstart mit
  derselben Session.
- Neue `.env`-Variablen (`XP_*`) enthalten keine Geheimnisse.
- Die neuen Befehle lesen nur den Store; sie schreiben keine Dateien und öffnen
  keine Netzwerkverbindungen.

---

## 6. Tests

```
npm test        → 339 Tests, 339 bestanden, 0 fehlgeschlagen
npm run check   → 88 Dateien syntaktisch in Ordnung
```

Neu: `test/leveling.test.js` (29 Tests) und `test/owner.test.js` (10 Tests).
Zwei bestehende Tests in `test/error-handling.test.js` und
`test/legacy-commands.test.js` prüften den exakten Wortlaut „Unbekannter
Befehl“. Da dieser Text bewusst durch die neuen Persönlichkeits-Zeilen ersetzt
wurde, prüfen sie jetzt auf den Befehlsnamen – die Absicht („der Nutzer bekommt
einen hilfreichen Hinweis“) bleibt unverändert.

**Nicht getestet (und nicht behauptet):** echte WhatsApp-Verbindung, echter
24/7-Betrieb, Verhalten nach einem echten Server-Neustart.
