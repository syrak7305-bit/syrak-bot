# Changelog – SyrakBot 5.0 (Plattform-Evolution)

**Version:** 5.0.0
**Basis:** 4.0.0
**Datum:** 2025

SyrakBot 5.0 erweitert den Bot von einem Befehls-Bot mit Dashboard zu einer
eigenständigen Plattform: Automatisierungen, lokale Intelligence, Gruppenfunktionen,
Game Center, ein vollständig überarbeitetes Control Center 2.0, ein Modulsystem für
Erweiterungen sowie sichere Backups. **Kein bestehender Befehl wurde entfernt oder
durch einen Platzhalter ersetzt.** Alle 58 bestehenden Befehle funktionieren
unverändert weiter; die 407 bestehenden Tests laufen weiterhin grün.

---

## Neu: Automatisierungssystem (`lib/automations.js`)

- **Engine** mit persistenter Aufgabenliste im Store (`meta.automations.tasks`) und
  Historie (`meta.automations.history`, max. 100 Einträge, max. 200 Aufgaben).
- **Zeitpläne:** einmalig (`once`), Intervall (`interval`, min. 60 s), täglich
  (`daily HH:MM`), wöchentlich (`weekly HH:MM`, Wochentage 0–6).
- **Aufgabentypen:** `announcement`, `reminder`, `report`, `keyword`, `event`,
  `welcome`, `goodbye`. Jede Automatisierung ist einzeln ein-/ausschaltbar.
- **Ereignis-Automatisierungen:** `member_join`, `member_leave`, `message` (Keyword-Regeln,
  Groß-/Kleinschreibung egal).
- **Platzhalter in Texten:** `{group}`, `{date}`, `{time}`, `{stats}`, `{count}`, `{bot}`.
- **Pro Gruppenprofil:** `enabled`, `timezone`, `quietHours` (Ruhezeiten).
- **Scheduler:** 30-Sekunden-Tick (`unref`), automatisch startbar/stoppbar, keine
  doppelten Ausführungen.
- **Befehle:** `!automations`, `!schedule`, `!announce`, `!reminders`, `!workflow`,
  `!events`, `!reports`.

## Neu: Syrak Intelligence (`lib/intelligence.js`)

- **Vollständig lokal und regelbasiert** – funktioniert ohne `AI_API_KEY`.
- **Befehlsvorschläge** per Levenshtein-Distanz/Ähnlichkeit (`!suggest`), inkl.
  automatischer Vorschläge bei unbekannten Befehlen mit Hinweis auf `!help`.
- **Systemdiagnose** (`!diagnose`, nur Owner): Präfix, Bot-Name, Zustandsspeicher,
  AI-Core, Control Center, Module, WhatsApp-Verbindung – mit ehrlichen Statusdetails.
- **Nutzungsanalyse** (`!insights`): Nachrichten, Befehle, Fehler, Erfolgsquote,
  Top-Befehle, ungenutzte Befehle, aktive Gruppen.
- **Chat-Präferenzen** (`!preferences`): z. B. Vorschläge pro Chat an/aus.
- **Lokale Antworten** auf Begrüßung, Dank, Verabschiedung, Hilfe, Uhrzeit, Datum, Status.
- **AI-Core-Status** (`!aistatus`): Provider, Modell, konfiguriert ja/nein – ohne Secrets.
- **Befehle:** `!suggest`, `!diagnose`, `!insights`, `!preferences`, `!aistatus`.

## Neu: Gruppenfunktionen (`lib/groups.js`)

- **Gruppenprofil:** Titel, Beschreibung, Regeln, eigenes Willkommenstext-Feld.
- **Aktivitätsstatistik** (`!groupstats`, `!activity`): Nachrichten, Befehle, aktive
  Nutzer, Top-Nutzer, Ranking (`!leaderboard`).
- **Challenges** (`!groupchallenge`): Ziel, Einheit, Fortschritt, Beitreten, automatischer
  Abschluss bei Zielerreichung, Historie (max. 5 aktive).
- **Wettbewerbe** (`!competition`): Punktevergabe, Beenden, Historie (max. 3 aktive).
- **Umfragen** (`!polls`): 2–10 Optionen, Einzel- oder Mehrfachwahl, anonym möglich,
  Stimmen zurückziehen/ändern, Auswertung mit Gewinner, max. 100 Umfragen.
- **Moderationsprotokoll** (`!modlog`): transparente Einträge (Aktion, Ziel, Auslöser,
  Grund) und Statistik nach Aktion.
- **Konfigurierbare Moderationsregeln** (`!groupconfig`): Antispam, Flood-Limit (2–50),
  Flood-Fenster (1–120 s), Spam-Löschung.
- **Spam-/Flood-Erkennung:** Wiederholung und Nachrichtenflut, nur aktiv, wenn die Gruppe
  Antispam eingeschaltet hat; keine stille Überwachung.
- **Befehle:** `!groupstats`, `!activity`, `!groupchallenge`, `!competition`, `!polls`,
  `!modlog`, `!groupconfig`, `!leaderboard`.

## Neu: Game Center (`lib/gamecenter.js`)

- **Quiz & Trivia** (`!quiz`, `!trivia`): 20 lokale Fragen, 2 Minuten Zeit, 10 XP für
  richtige und 2 XP für falsche Antworten.
- **Tägliche Herausforderung** (`!challenge`, `!challenge done`): einmal pro Tag, +20 XP.
- **Schere-Stein-Papier** und **Würfel** als Minispiele.
- **Erfolge & Abzeichen** (`!achievements`, `!badges`): 7 Erfolge.
- **Saisonale Rangliste** (`!season`, Format `YYYY-Sn`) und Übersicht (`!gamecenter`).
- **Faire Mechanik:** kein Echtgeld, kein Glücksspiel, keine manipulativen
  Belohnungsschleifen – nur XP und Abzeichen fürs Spielen.
- **Befehle:** `!quiz`, `!trivia`, `!challenge`, `!achievements`, `!badges`, `!season`,
  `!gamecenter`.

## Neu: Control Center 2.0 (`dashboard/`, `lib/dashboard/server.js`)

- **Login-Bug behoben:** Die CSS-Regel `display: flex` der Login-Maske hat das
  HTML-Attribut `hidden` überstimmt. Jetzt gilt global
  `[hidden] { display: none !important; }` – nach erfolgreicher Anmeldung verschwindet
  das Login-Fenster und die App wird angezeigt.
- **Fremdscript entfernt:** Das extern eingebundene Script
  (`sites.super.myninja.ai/.../ninja-daytona-script.js`) wurde aus
  `dashboard/index.html` entfernt.
- **Fünf Ansichten:** Dashboard, Command Manager, Automation Manager, AI Manager,
  System Manager – dunkles Theme, responsiv, Live-Status per SSE.
- **Neue API-Endpunkte** (alle nur mit gültigem Token/Cookie):
  - `POST /api/commands/toggle` – Befehle global aktivieren/deaktivieren (persistiert in
    `meta.commandSettings.disabled`); `GET /api/commands` liefert zusätzlich `enabled`
    und `uses`.
  - `GET/POST /api/automations`, `POST /api/automations/toggle|delete|run`.
  - `GET /api/ai` – AI-Status, Insights, Einstellungen ohne Secrets.
  - `GET /api/system` – Module, Backups, Datenbankinfo, Diagnose, Befehls-Einstellungen;
    `POST /api/system/backup`, `POST /api/system/modules/toggle`,
    `POST /api/system/modules/reload`.
  - `GET /api/gamecenter` – Saison und Rangliste.
- **Deaktivierte Befehle** werden im Handler still ignoriert (keine Antwort, kein Fehler).
- **Sicherheit unverändert streng:** Token-Auth, HttpOnly-Cookie, Rate-Limits,
  Security-Header, Pfad-Traversal-Schutz; kein Endpunkt ohne Authentifizierung.

## Neu: Modulsystem (`lib/modules.js`, `modules/`)

- **Einheitliche Modulschnittstelle** (`apiVersion: 1`) mit Manifest:
  `id`, `name`, `version`, `description`, `dependencies`, `setup(api)`, `stop()`.
- **Zentrale Registry** mit Validierung (ID-Muster, SemVer, API-Version,
  Abhängigkeitsliste), Duplikatschutz und Statusmodell
  (`registered`, `active`, `disabled`, `error`).
- **Abhängigkeitsprüfung** und **Isolation defekter Module:** Ein fehlerhaftes Modul
  landet im Zustand `error`, andere Module laufen weiter.
- **Kontrolliertes Neuladen** (`reload`), **Deaktivieren/Aktivieren** (persistiert in
  `meta.modules.disabled`), **Versionsinformationen** und **Statusübersicht**.
- **Erweiterungsordner `modules/`:** `*.js` werden geladen, Dateien mit `_`-Präfix
  übersprungen; fremde Module werden vor dem Laden validiert und niemals ungeprüft
  ausgeführt.
- **Dokumentation & Vorlagen:** `modules/README.md`, `modules/_template.js`,
  Beispielmodul `modules/example.js` (Befehl `!modulinfo`).
- **Befehl:** `!modules` (Liste für alle, Verwalten nur Owner).
- **Bugfix:** Beim erneuten Initialisieren (Reload/Enable) werden alte Befehls- und
  Hook-Registrierungen des Moduls zuerst entfernt – zuvor schlug das mit
  „Befehl ist bereits durch ein Modul belegt" fehl.

## Neu: Sichere Backups (`lib/backup.js`)

- **Backups der Zustandsdatei** in `data/backups/backup-<ISO>.json` mit Dateirechten
  `0600`, inkl. Metadaten (Zeitpunkt, Bot, Version, Label).
- **Restore** mit Namensvalidierung (Pfad-Traversal-Schutz), automatischem
  Sicherheitsbackup vor der Wiederherstellung und Prüfung des Inhalts.
- **Aufräumen** (`prune`, Standard: 20 Backups behalten), **Übersicht**
  (`getDatabaseInfo`).
- **Datenschutz:** Backups enthalten ausschließlich Chats, Nutzer und Metadaten – niemals
  `auth_info/` (WhatsApp-Sitzung) und niemals Secrets aus der `.env`.
- **Bugfix:** Mehrere Backups innerhalb derselben Millisekunde überschreiben sich nicht
  mehr (Kollisionsauflösung im Dateinamen).
- **Befehl:** `!backup` (nur Owner).

## Integration & Qualität

- **`index.js`:** bindet Automatisierungen, Intelligence, Gruppen, Game Center, Module
  und Backups ein und übergibt sie an Handler und Dashboard; Scheduler wird beim Start
  gestartet und beim Beenden gestoppt.
- **`lib/handler.js`:** global deaktivierte Befehle werden übersprungen; alle neuen
  Dienste stehen den Befehlen über den Kontext zur Verfügung.
- **Betrieb ohne KI:** Start und alle normalen Funktionen laufen ohne `AI_API_KEY`;
  Intelligence ist vollständig lokal.
- **Termux/Linux:** keine neuen Abhängigkeiten, keine nativen Module, nur Node-Bordmittel.
- **Tests:** 141 neue Tests in 8 Dateien (Automations, Intelligence, Groups, Game Center,
  Modules, Backup, neue Befehle, Dashboard 5.0). Gesamtstand: **548 Tests, 548 grün**.
- **Prüfungen:** `npm test` ✅, `npm run check` ✅ (131 Dateien), `npm audit` ✅
  (0 Schwachstellen).
