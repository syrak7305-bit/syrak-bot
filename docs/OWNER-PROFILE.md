# Owner-Profil (`!owner`) – Dokumentation

SyrakBot 4.0 erweitert den Befehl `!owner` um ein vollständig konfigurierbares
Owner-Profil. Alle Angaben stammen aus einer separaten Konfigurationsdatei und werden
**niemals automatisch** aus dem WhatsApp-Konto, der Telefonnummer oder anderen Quellen
befüllt.

---

## 1. Funktionsprinzip

- Die Profildaten liegen in `config/owner.json` (Pfad über `OWNER_PROFILE_FILE` änderbar).
- Fehlt die Datei, zeigt `!owner` wie bisher die Kontaktkarte des Owners.
- Es werden **keine** persönlichen Daten erfunden. Nicht konfigurierte Felder werden
  weggelassen.
- Telefonnummern, private Adressen oder Secrets werden **nicht** automatisch veröffentlicht.
- Die bestehenden Owner-Rechte und -Erkennungsmechanismen bleiben unverändert.

Die Logik steckt in `lib/owner-profile.js` (`loadOwnerProfile`, `normalizeProfile`,
`renderOwnerProfile`), der Befehl in `commands/owner.js`.

---

## 2. Datei anlegen

```bash
cp config/owner.example.json config/owner.json
```

`config/owner.json` steht in `.gitignore` und gehört **nicht** ins Repository – sie enthält
persönliche Angaben. `config/owner.example.json` dient als Vorlage.

### Beispiel

```json
{
  "name": "Dein Name",
  "role": "Projektinhaber und Entwickler von SyrakBot",
  "project": "SyrakBot",
  "about": "Kurze Beschreibung über dich.",
  "interests": ["Programmierung", "WhatsApp-Bots", "Open Source"],
  "skills": ["JavaScript / Node.js", "Python", "Linux & Termux"],
  "projects": [
    { "name": "SyrakBot", "description": "Modularer WhatsApp-Bot mit KI und Control Center." }
  ],
  "currentWork": ["SyrakBot 4.0 – Control Center & AI Core"],
  "vision": "Ein Bot, der Gruppenarbeit einfacher macht.",
  "status": "In aktiver Entwicklung",
  "contact": {
    "github": "https://github.com/syrak7305-bit/syrak-bot"
  }
}
```

---

## 3. Felder

| Feld | Typ | Bedeutung | Maximale Länge |
| --- | --- | --- | --- |
| `name` | Text | Name | 160 |
| `role` | Text | Rolle, z. B. „Projektinhaber und Entwickler von SyrakBot“ | 160 |
| `project` | Text | Projektname | 160 |
| `about` | Text | „Über mich“ | 600 |
| `interests` | Liste | Interessen | 12 Einträge à 200 |
| `skills` | Liste | Programmier-/Fachkenntnisse | 12 Einträge à 200 |
| `projects` | Liste | Projekte (Text oder `{ name, description }`) | 12 Einträge |
| `currentWork` | Liste | Aktuelle Arbeit an SyrakBot | 12 Einträge à 200 |
| `vision` | Text | Ziele und Visionen | 600 |
| `status` | Text | Kurzstatus | 160 |
| `contact` | Objekt | Kontaktmöglichkeiten (nur explizit) | max. 8 Schlüssel |

### Erlaubte Kontaktfelder

Nur diese Schlüssel werden übernommen – alles andere wird ignoriert:

`email`, `website`, `github`, `whatsapp`, `signal`, `telegram`, `discord`, `other`

Jedes Feld ist optional. Fehlt `contact` oder ist es leer, wird kein Kontaktblock
ausgegeben.

---

## 4. Darstellung

`renderOwnerProfile(profile)` erzeugt die Ausgabe für `!owner`:

- **ÜBER MICH** – `about`
- **INTERESSEN** – `interests`
- **KENNTNISSE** – `skills`
- **PROJEKTE** – `projects`
- **AKTUELLE ARBEIT** – `currentWork`
- **VISION** – `vision`
- **STATUS** – `status`
- **KONTAKT** – nur die explizit konfigurierten Felder

Leere Felder werden ausgelassen. Die bestehende Owner-Kontaktkarte (Nummern/JIDs) bleibt
erhalten und wird zusätzlich angezeigt, sofern ein Owner konfiguriert ist.

---

## 5. Sicherheit & Datenschutz

- **Keine automatische Veröffentlichung:** Nummern, Adressen oder Secrets werden nicht aus
  dem Bot oder dem WhatsApp-Konto übernommen.
- **Bereinigung:** `cleanText`/`cleanList`/`cleanProjects`/`cleanContact` entfernen
  Steuerzeichen, begrenzen Längen und filtern unbekannte Kontaktfelder.
- **Keine Secrets:** Die Datei ist für persönliche Angaben gedacht, nicht für Tokens.
  Zugangsdaten gehören in die `.env`.
- **Rechte unverändert:** `!owner` bleibt ein normaler Info-Befehl; die Owner-Erkennung
  (`OWNER_NUMBERS`, `OWNER_JIDS`, `OWNER_LIDS`, `OWNER_AUTO_SELF`) ist nicht betroffen.

---

## 6. Tests

`test/owner-profile.test.js` prüft u. a.:

- Laden und Normalisieren (Längenbegrenzung, Listen, Projekte, Kontaktfelder),
- Ignorieren unbekannter Kontaktfelder,
- Rendering (alle Abschnitte, leere Felder ausgelassen),
- Verhalten bei fehlender/ungültiger Datei,
- dass keine erfundenen Daten erscheinen.
