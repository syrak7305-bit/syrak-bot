# SyrakBot 5.0 🤖

Ein modularer, stabiler WhatsApp-Gruppenbot auf Basis von
[`@whiskeysockets/baileys`](https://github.com/WhiskeySockets/Baileys) – gebaut für den
**Dauerbetrieb (24/7)** in Gruppen und im Privatchat.

SyrakBot verbindet sich als verknüpftes Gerät mit deinem WhatsApp-Account, lauscht auf
Befehle mit Präfix (Standard: `!`) und führt sie über klar getrennte Command-Module aus.
Die Verbindung wird bei Abbrüchen automatisch mit exponentiellem Backoff neu aufgebaut,
Abstürze werden abgefangen, die Session bleibt über Neustarts hinweg erhalten – und ein
optionaler **KI-Chatmodus** erlaubt natürliche Gespräche, ohne dass der Bot ungefragt
auf jede Nachricht antwortet.

> **Neu in 4.0 – Control Center & AI Core:**
> - **Syrak Control Center:** eigenes Web-Dashboard mit Live-Daten (Verbindungsstatus,
>   Uptime, Nachrichten, Befehle, Fehler, Gruppen, Systemlast, Aktivitäten), Token-Login,
>   Live-Updates per SSE, responsivem Dark-Mode-Design und Gruppen-Einstellungen zum
>   Umschalten. Siehe [`docs/DASHBOARD.md`](docs/DASHBOARD.md).
> - **Syrak AI Core:** erweiterte KI-Schnittstelle mit Status ohne Secrets,
>   Sprachnachrichten-Transkription (optional), ehrlichen Fehlermeldungen und dem Befehl
>   `!ai`. Ohne API-Key bleibt der Bot voll funktionsfähig.
> - **Owner-Profil:** `!owner` zeigt ein konfigurierbares Profil aus `config/owner.json`
>   (Rolle, Über mich, Interessen, Kenntnisse, Projekte, Vision, Kontakt nur wenn
>   konfiguriert). Siehe [`docs/OWNER-PROFILE.md`](docs/OWNER-PROFILE.md).
> - **58 Befehle**, **407 automatisierte Tests**.
>
> **Neu in 3.2:** **48 Befehle** statt 32, **300 automatisierte Tests**.
> Der entscheidende Fehler ist behoben: `index.js` hat den Socket als erstes
> Argument an `handler.handleMessage()` übergeben – der Handler bekam dadurch
> den Socket statt der Nachricht und brach sofort ab. Ergebnis war, dass
> **keine einzige Nachricht verarbeitet wurde**. Seit 3.2 antwortet der Bot
> auch auf die **eigenen Nachrichten des Owners** (vom selben Handy aus), in
> DMs und in Gruppen. Dazu: Begrüßung/Abschied werden jetzt wirklich gesendet
> (vorher wurde das Event nur zum Cache-Leeren benutzt), Antilink, Verwarnungen
> (`!warn`/`!warns`/`!unwarn`), Gruppen-Einstellungen (`!settings`), Statistik
> (`!stats`), ein kuratiertes FAQ ohne KI (`!faq`), Utility (`!hash`, `!b64`,
> `!password`, `!timestamp`) und Spiele (`!dice`, `!coinflip`, `!8ball`, `!rps`).
>
> **Neu in 3.1:** QR-Code wird wieder angezeigt (der `onQr`-Callback war leer –
> der Bot blieb deshalb stumm bei „warte auf QR-Code“), Session wird bei
> `loggedOut`/`badSession` **archiviert statt gelöscht**, alte Sockets werden vor
> einem Reconnect geschlossen, Reconnects können nicht mehr verloren gehen.
> Owner-Erkennung repariert (eigenes Konto = Owner, robuste
> Nummern-Normalisierung, `OWNER_JIDS`, LID↔Telefonnummer), `!sticker` und die
> Moderationsbefehle wieder funktionsfähig, Alias-Konflikt „kontakt“ gelöst,
> 217 automatisierte Tests.
>
> **Neu in 3.0:** 32 Befehle statt 11, modulare `lib/`-Architektur, KI-Chatmodus,
> Rechte-System pro Befehl, vollständige
> Deployment-Dokumentation ([`DEPLOYMENT.md`](DEPLOYMENT.md)).

---

## Was ist neu in 5.0

SyrakBot 5.0 erweitert den Bot um eine Plattform-Schicht, ohne bestehende Befehle zu
entfernen:

- **Automatisierungssystem:** Ankündigungen, Erinnerungen, Berichte, Workflows,
  Ereignis- und Keyword-Regeln, zeitgesteuerte Aufgaben und Gruppenprofile
  (`!automations`, `!schedule`, `!announce`, `!reminders`, `!workflow`, `!events`, `!reports`).
- **Syrak Intelligence:** lokale, regelbasierte Vorschläge, Diagnose, Nutzungsanalyse,
  Chat-Präferenzen und AI-Status – funktioniert vollständig ohne `AI_API_KEY`
  (`!suggest`, `!diagnose`, `!insights`, `!preferences`, `!aistatus`).
- **Gruppenfunktionen:** Gruppenprofil, Aktivität, Rankings, Challenges, Wettbewerbe,
  Umfragen, Moderationsprotokoll und konfigurierbare Moderationsregeln
  (`!groupstats`, `!activity`, `!groupchallenge`, `!competition`, `!polls`, `!modlog`,
  `!groupconfig`, `!leaderboard`).
- **Game Center:** Quiz, Trivia, Tageschallenge, Schere-Stein-Papier, Würfel, Erfolge,
  Abzeichen und saisonale Rangliste – fair und ohne Echtgeld
  (`!quiz`, `!trivia`, `!challenge`, `!achievements`, `!badges`, `!season`, `!gamecenter`).
- **Control Center 2.0:** fünf Ansichten (Dashboard, Command Manager, Automation Manager,
  AI Manager, System Manager), reparierter Login und Live-Status.
- **Modulsystem:** einheitliche Erweiterungsschnittstelle mit Abhängigkeitsprüfung,
  Isolation defekter Module, kontrolliertem Reload und Beispielmodul in `modules/`
  (`!modules`).
- **Sichere Backups:** `!backup` erstellt, prüft und stellt Backups der Zustandsdatei
  wieder her – ohne WhatsApp-Auth-Daten und ohne Secrets.

Details: [`CHANGELOG-5.0.md`](CHANGELOG-5.0.md) und
[`ABSCHLUSSBERICHT-5.0.md`](ABSCHLUSSBERICHT-5.0.md).

---

## Inhaltsverzeichnis

1. [Was ist neu in 4.0](#was-ist-neu-in-40)
2. [Features](#features)
3. [Voraussetzungen](#voraussetzungen)
4. [Projektstruktur](#projektstruktur)
5. [Installation](#installation)
6. [Konfiguration](#konfiguration)
7. [Erster Start & QR-Login](#erster-start--qr-login)
8. [24/7-Betrieb mit PM2](#247-betrieb-mit-pm2)
9. [Control Center (Dashboard)](#control-center-dashboard)
10. [Befehle](#befehle)
11. [Chat-Modus (KI)](#chat-modus-ki)
12. [Syrak AI Core](#syrak-ai-core)
13. [Owner-Profil](#owner-profil)
14. [KI-Anbieter einrichten](#ki-anbieter-einrichten)
15. [Einen neuen Command erstellen](#einen-neuen-command-erstellen)
16. [Tests](#tests)
17. [Stabilität & Reconnect-Logik](#stabilität--reconnect-logik)
18. [Sicherheit](#sicherheit)
19. [Troubleshooting](#troubleshooting)
20. [Lizenz](#lizenz)

---

## Was ist neu in 3.2

3.2 ist die Version, die den Bot zum ersten Mal wirklich benutzbar macht – und
zwar auch für den Owner selbst.

| Bereich | 3.1 | 3.2 |
|---|---|---|
| Befehle | 32 (31 sichtbar, 1 versteckt) | **48** (47 sichtbar, 1 versteckt) |
| Registry-Einträge inkl. Aliase | 110 | **170+** |
| Tests | 217 | **300** |
| Eigene Nachrichten des Owners | wurden ignoriert | **werden verarbeitet** |
| Begrüßung/Abschied | Event wurde nur zum Cache-Leeren genutzt | **wird gesendet** |
| Moderation | Kick/Promote/Demote/Tagall | **+ Antilink, Verwarnungen, Nachricht löschen** |
| Wissen | – | **kuratiertes FAQ ohne KI** |
| Statistik | – | **`!stats`** |

### Der eigentliche Fehler

In `index.js` stand:

```js
async function handleMessage(socket, msg) {
  return handler.handleMessage(socket, msg);   // ← falsch
}
```

`lib/handler.js` erwartet aber **nur die Nachricht**. Der Handler bekam also den
Socket als „Nachricht", fand kein `msg.key` und kehrte sofort zurück. Deshalb
hat der Bot auf **gar nichts** reagiert – nicht auf Fremde, nicht auf den Owner.
Genau das ist in 3.2 behoben und durch `test/wiring.test.js` dauerhaft
abgesichert: Der Test geht durch die echte `index.js`-Verdrahtung, nicht durch
den Handler direkt.

### Warum der Owner jetzt antworten bekommt

WhatsApp/Baileys liefert die eigenen Nachrichten nur, wenn `emitOwnEvents`
aktiv ist; sie kommen dann als `type: 'append'` an. Damit das sicher
funktioniert, sind drei Dinge nötig, die alle in 3.2 geprüft und getestet sind:

1. `EMIT_OWN_EVENTS=true` – sonst sieht der Bot die eigenen Nachrichten nie.
2. `PROCESS_OWN_MESSAGES=true` – der Handler darf `fromMe` nicht wegfiltern.
3. `OWNER_AUTO_SELF=true` – das eigene Konto gilt automatisch als Owner, auch
   wenn sich die LID nach einem Re-Login ändert. Zusätzlich werden LID und
   Telefonnummer des eigenen Kontos einander zugeordnet.

Ein **Anti-Schleifen-Schutz** verhindert, dass die Antwort des Bots wieder einen
Befehl auslöst: gesendete Nachrichten-IDs und -Texte werden kurzzeitig
gemerkt und beim Wiedereintreffen verworfen.

---

## Was ist neu in 3.0

Die Version 2.0 war ein funktionierender Gruppenbot mit 11 Befehlen in einer einzigen
`index.js`. 3.0 baut darauf auf, ohne etwas zu entfernen: **alle 11 Befehle existieren
weiter und funktionieren unverändert**, wurden aber intern auf die neue Architektur
umgestellt und um Fehlerbehandlung ergänzt.

| Bereich | 2.0 | 3.0 |
|---|---|---|
| Befehle | 11 | **32** (11 alte + 21 neue) |
| Struktur | eine große `index.js` | `index.js` + **19 Module** in `lib/` |
| Rechte | global (Owner/Admin) | **pro Befehl** deklariert (`ownerOnly`, `adminOnly`, `groupOnly`, `botAdminOnly`) |
| KI | – | **Chatmodus** + `!summarize`, `!write`, `!translate` |
| Persistenz | keine | atomares JSON (`data/state.json`) für Regeln, Begrüßung, Erinnerungen |
| Tests | keine | **200 automatisierte Tests** in 10 Suites |
| Instanzschutz | – | **PID-Lock** verhindert Doppelstart |
| Logging | `console.log` | **pino** mit Redaction sensibler Felder |
| Doku | README | README + [`DEPLOYMENT.md`](DEPLOYMENT.md) + [`.env.example`](.env.example) |

---

## Features

- **Syrak Control Center:** Web-Dashboard mit Live-Daten, Token-Login und Gruppen-Einstellungen
- **Syrak AI Core:** optionale KI mit Sprachnachrichten-Transkription und ehrlichen Fehlern
- **Konfigurierbares Owner-Profil** über `config/owner.json`

- **Modulare Commands** – jeder Befehl liegt in einer eigenen Datei unter `commands/`,
  wird beim Start automatisch geladen, validiert und bei Namenskonflikten abgelehnt.
- **Rechte-System pro Befehl** – Owner, Gruppen-Admin, „Bot muss Admin sein“ und
  „nur in Gruppen“ werden deklarativ im Command-Modul angegeben und zentral geprüft.
  Die Prüfung erfolgt **immer serverseitig**, nie auf Basis von Nutzereingaben.
- **KI-Chatmodus** – optional, deutsch, kurze Antworten, **reagiert nur bei Ansprache**
  (Direktnachricht, Erwähnung, Antwort auf den Bot oder Nennung des Bot-Namens).
  Pro Chat ein- und ausschaltbar, mit Cooldown und Stundenlimit.
- **Austauschbarer KI-Anbieter** – OpenAI, lokales Ollama oder jede OpenAI-kompatible
  API. Schlüssel ausschließlich über Umgebungsvariablen, niemals im Code.
- **Automatischer Reconnect** – exponentielle Wartezeiten mit Jitter,
  Sonderbehandlung für Logout (401), Session-Konflikt (440) und Server-Neustart (515).
- **Instanzschutz** – ein PID-Lock verhindert, dass zwei Prozesse dieselbe Session
  gleichzeitig nutzen (häufigste Ursache für `440 connectionReplaced`).
- **Atomare Persistenz** – Zustand wird über temporäre Datei + `rename` geschrieben,
  damit ein Absturz mitten im Schreiben keine kaputte JSON-Datei hinterlässt.
- **Robuste Nachrichtenverarbeitung** – entpackt View-Once-, Ephemeral-, Caption- und
  Edit-Nachrichten, erkennt Mentions, Zitate und LID-Absender.
- **Eigene Nachrichten bewusst behandelt** – standardmäßig ignoriert, um Endlosschleifen
  zu verhindern; das Verhalten ist über `PROCESS_OWN_MESSAGES` steuerbar.
- **Fehlertoleranz** – ein fehlerhafter Befehl bricht nie den Bot ab; jeder Befehl läuft
  mit Zeitlimit, Fehler werden geloggt und dem Nutzer verständlich gemeldet.
- **Crash-Schutz** – `uncaughtException` und `unhandledRejection` werden geloggt, ohne
  den Prozess zu beenden.
- **Sauberes Herunterfahren** – SIGINT/SIGTERM schließen den Socket ordentlich und
  geben den Lock frei.
- **PM2-ready** – `ecosystem.config.js` mit Memory-Limit, Backoff, Logs und
  `instances: 1` (bewusst, siehe [`DEPLOYMENT.md`](DEPLOYMENT.md)).

---

## Voraussetzungen

| Anforderung | Version / Hinweis |
|---|---|
| Node.js | **≥ 20** (empfohlen: 22 LTS) |
| npm | ≥ 10 |
| PM2 | `npm install -g pm2` (für 24/7) |
| ffmpeg | optional – nur für animierte Sticker aus Videos (`sudo apt install ffmpeg`) |
| WhatsApp | ein Account, der als „verknüpftes Gerät“ genutzt werden darf |

Der Bot benötigt **keinen eingehenden Port** und **keine Datenbank**. Er verbindet sich
ausgehend zu den WhatsApp-Servern.

---

## Projektstruktur

```text
syrak-bot/
├── index.js                 # Einstiegspunkt: Socket, Reconnect, Message-Handling
├── config.js                # zentrale Konfiguration (liest .env, validiert Werte)
├── ecosystem.config.js      # PM2-Konfiguration für 24/7-Betrieb
├── package.json
├── .env.example             # Vorlage für alle Umgebungsvariablen
├── DEPLOYMENT.md            # Schritt-für-Schritt-Anleitung für Ubuntu + PM2
├── README.md                # Diese Datei
│
├── lib/                     # 27 Module – die eigentliche Logik
│   ├── env.js               # .env-Lader (ohne dotenv-Abhängigkeit)
│   ├── logger.js            # pino-Logger mit Redaction
│   ├── http.js              # fetch-Wrapper mit Timeout/Fehlerbehandlung
│   ├── message.js           # Nachrichten entpacken, Absender/JID ermitteln
│   ├── helpers.js           # Argument-Parsing, Textwerkzeuge
│   ├── format.js            # Bytes, Dauer, Datum, Load, Speicher
│   ├── math.js              # Rechenparser (ohne eval)
│   ├── wikipedia.js         # Wikipedia-REST/Action-API
│   ├── faq.js               # kuratiertes FAQ ohne KI (keine erfundenen Antworten)
│   ├── moderation.js        # Verwarnungen, Link-Erkennung, Zielauflösung
│   ├── permissions.js       # Rechteprüfung (Owner/Admin/Group/BotAdmin)
│   ├── rate-limit.js        # Cooldown + Sliding-Window-Limiter
│   ├── store.js             # atomare JSON-Persistenz
│   ├── ai.js                # KI-Schnittstelle (OpenAI-kompatibel)
│   ├── voice.js             # Sprachnachrichten: Download + Transkription
│   ├── telemetry.js         # Live-Telemetrie für das Control Center
│   ├── owner-profile.js     # Owner-Profil (config/owner.json)
│   ├── dashboard/
│   │   └── server.js        # HTTP-Server, API, SSE, Auth (Node-Bordmittel)
│   ├── chat-mode.js         # Trigger-Erkennung + Gesprächsverlauf
│   ├── reminders.js         # Erinnerungsdienst
│   ├── instance-lock.js     # PID-Lock gegen Doppelstart
│   ├── session.js           # Session-Archivierung (nie löschen)
│   ├── qr.js                # QR-Ausgabe im Terminal
│   ├── command-loader.js    # Commands laden und validieren
│   ├── connection-manager.js# Reconnect-Logik mit Backoff
│   ├── greetings.js         # Begrüßung/Abschied bei Gruppenereignissen
│   └── handler.js           # zentrale Nachrichtenverarbeitung
│
├── commands/                # 58 Befehle, je eine Datei
├── dashboard/               # Control-Center-Frontend (HTML/CSS/JS)
├── config/                  # owner.example.json (owner.json ist lokal/ignoriert)
├── docs/                    # DASHBOARD.md, OWNER-PROFILE.md
├── scripts/
│   ├── check.js             # Syntaxprüfung aller JS-Dateien
│   └── dump-commands.js     # Entwicklerhilfe: Befehlsliste ausgeben
│
├── test/                    # 20 Test-Suites, 407 Tests
│   ├── helpers/harness.js   # Testumgebung mit Fake-Socket
│   ├── legacy-commands.test.js
│   ├── new-commands.test.js
│   ├── new-commands-3.2.test.js
│   ├── commands-registry.test.js
│   ├── wiring.test.js       # Regressionstest durch die echte index.js
│   ├── owner-detection.test.js
│   ├── owner-config.test.js
│   ├── permissions.test.js
│   ├── chat-mode.test.js
│   ├── error-handling.test.js
│   ├── reconnect.test.js
│   ├── qr.test.js
│   ├── session.test.js
│   ├── own-messages.test.js
│   ├── telemetry.test.js
│   ├── owner-profile.test.js
│   ├── ai-core.test.js
│   └── dashboard.test.js
│
├── auth_info/               # WhatsApp-Session (NIE committen – in .gitignore)
├── data/                    # Laufzeitdaten: state.json, bot.lock (in .gitignore)
└── logs/                    # PM2-Logs (in .gitignore)
```

---

## Installation

```bash
# 1. Repository klonen
git clone https://github.com/syrak7305-bit/syrak-bot.git
cd syrak-bot

# 2. Abhängigkeiten installieren
npm install --omit=dev

# 3. Konfiguration anlegen
cp .env.example .env
chmod 600 .env
nano .env          # optional: OWNER_NUMBERS setzen (siehe Owner-Erkennung)

# 4. Prüfen und starten
npm run check      # Syntaxprüfung
npm start
```

Beim ersten Start erscheint ein **QR-Code im Terminal**. Scanne ihn mit
WhatsApp → *Einstellungen* → *Verknüpfte Geräte* → *Gerät verknüpfen*.

Nach erfolgreichem Login wird die Session in `auth_info/` gespeichert. Diese Datei
enthält deine Login-Daten und darf **niemals** ins Repository gelangen (steht bereits
in `.gitignore`).

> Eine vollständige Anleitung für einen frischen Ubuntu-Server (inkl. Node-Installation,
> PM2-Autostart, Logrotation, Firewall und Kostenübersicht) steht in
> **[`DEPLOYMENT.md`](DEPLOYMENT.md)**.

---

## Konfiguration

Alle Werte lassen sich über Umgebungsvariablen setzen. Die Datei `.env` im
Projektverzeichnis wird beim Start **automatisch geladen** (`lib/env.js`, ohne
zusätzliche Abhängigkeit). Bereits gesetzte echte Umgebungsvariablen (PM2, systemd,
Docker) haben **Vorrang** vor der `.env`-Datei.

Eine vollständige, kommentierte Vorlage mit allen 54 Variablen liegt in
[`.env.example`](.env.example).

### Identität & Owner

| Variable | Standard | Beschreibung |
|---|---|---|
| `BOT_NAME` | `SyrakBot` | Anzeigename; wird im Chatmodus als Ansprache erkannt |
| `BOT_PREFIX` | `!` | Befehlspräfix |
| `OWNER_NAME` | `SyrakBot Owner` | Name in der Kontaktkarte von `!owner` |
| `OWNER_NUMBERS` | *(leer)* | Owner-Telefonnummern. `+49 151 12345678`, `0151 12345678`, `0049…` und `4915112345678` werden **alle** korrekt normalisiert |
| `OWNER_JIDS` | *(leer)* | Owner als vollständige JID (`4915112345678@s.whatsapp.net` oder `123456789@lid`) |
| `OWNER_LIDS` | *(leer)* | Nur die LID des Owners (`123456789012345@lid`) |
| `OWNER_AUTO_SELF` | `true` | Das eigene WhatsApp-Konto (die Bot-Nummer) gilt automatisch als Owner |
| `DEFAULT_COUNTRY_CODE` | `49` | Ländervorwahl für nationale Schreibweise (`0163…`) |
| `PROCESS_OWN_MESSAGES` | `true` | Eigene Nachrichten verarbeiten (nötig, um vom eigenen Handy zu steuern) |
| `EMIT_OWN_EVENTS` | `true` | Baileys meldet auch Nachrichten anderer verknüpfter Geräte |

### Owner-Erkennung (wichtig!)

Der Bot läuft normalerweise **auf dem WhatsApp-Konto seines Besitzers**. Deshalb
gilt das eigene Konto automatisch als Owner (`OWNER_AUTO_SELF=true`) – eine
zusätzliche Konfiguration ist nicht nötig.

Zusätzlich werden `OWNER_NUMBERS`, `OWNER_JIDS` und `OWNER_LIDS` geprüft.
Telefonnummern werden dabei robust normalisiert:

| Eingabe | wird zu |
|---|---|
| `+49 151 12345678` | `4915112345678` |
| `0151 12345678` | `4915112345678` |
| `0049 151 12345678` | `4915112345678` |
| `+49 (0) 151 12345678` | `4915112345678` |
| `4915112345678:12@s.whatsapp.net` | `4915112345678` |

In Gruppen liefert WhatsApp oft nur eine **LID** statt der Telefonnummer. Der Bot
ergänzt die fehlenden Kennungen automatisch aus den Gruppen-Metadaten
(`participantAlt`, `phoneNumber`), sodass `OWNER_NUMBERS` auch dort greift.

> **Ohne eigene Session und ohne `OWNER_NUMBERS`/`OWNER_JIDS`/`OWNER_LIDS` ist
> niemand Owner.** `!server`, `!reload` und alle Owner-Aktionen sind dann gesperrt.

Nummer sicher hinterlegen, ohne sie ins Repository zu schreiben:

```bash
npm run setup:owner -- +4915112345678
```

Das Skript schreibt `OWNER_NUMBERS` in die lokale `.env` (die in `.gitignore`
steht) und setzt die Dateirechte auf `600`.

### Gruppen-Zugriff & Verhalten

| Variable | Standard | Beschreibung |
|---|---|---|
| `ALLOWED_GROUPS` | *(leer)* | Whitelist; leer = alle Gruppen erlaubt |
| `BLOCKED_GROUPS` | *(leer)* | Blacklist, hat Vorrang vor der Whitelist |
| `PREFIX_REQUIRED` | `true` | Müssen Befehle mit Präfix beginnen? |
| `REPLY_TO_UNKNOWN_COMMANDS` | `true` | Hinweis bei unbekanntem Befehl senden |
| `COMMAND_COOLDOWN_MS` | `3000` | Cooldown pro Nutzer und Befehl |
| `OWNER_BYPASS_COOLDOWN` | `true` | Owner ignoriert Cooldowns |
| `MAX_TAG_COUNT` | `100` | Max. Erwähnungen bei `!tagall` |
| `COMMAND_TIMEOUT_MS` | `30000` | Zeitlimit pro Befehl |
| `TIME_ZONE` | `Europe/Berlin` | Zeitzone für Zeitangaben |

### Chatmodus & KI

| Variable | Standard | Beschreibung |
|---|---|---|
| `CHAT_MODE_DEFAULT` | `dm` | `dm` (nur Privatchat), `all` (auch Gruppen) oder `off` |
| `CHAT_COOLDOWN_MS` | `8000` | Pause zwischen zwei KI-Antworten im selben Chat |
| `CHAT_MAX_PER_HOUR` | `30` | Maximale KI-Antworten pro Chat und Stunde |
| `CHAT_ALIASES` | *(leer)* | Zusätzliche Namen, auf die der Bot in Gruppen hört |
| `AI_SYSTEM_PROMPT` | *(leer)* | Eigene Systemanweisung (leer = Standard aus `config.js`) |
| `AI_PROVIDER` | `none` | `none`, `openai`, `ollama` oder `custom` |
| `AI_API_KEY` | *(leer)* | API-Schlüssel – **nur hier**, nie im Code |
| `AI_BASE_URL` | *(leer)* | Basis-URL (leer = Anbieter-Standard) |
| `AI_MODEL` | *(leer)* | Modellname, z. B. `gpt-4o-mini` oder `llama3.1` |
| `AI_MAX_TOKENS` | `400` | Maximale Antwortlänge |
| `AI_TEMPERATURE` | `0.7` | Kreativität (0.0–2.0) |
| `AI_TIMEOUT_MS` | `30000` | Zeitlimit pro KI-Anfrage |

### Begrüßung, Sticker, externe Dienste

| Variable | Standard | Beschreibung |
|---|---|---|
| `WELCOME_TEXT` | `Willkommen {user} in *{group}*!` | Platzhalter: `{user}` `{name}` `{group}` `{count}` |
| `GOODBYE_TEXT` | `{name} hat *{group}* verlassen.` | Abschiedstext |
| `WELCOME_DELAY_MS` | `2000` | Verzögerung vor der Begrüßung |
| `STICKER_PACK` | `SyrakBot` | Sticker-Packname |
| `STICKER_AUTHOR` | `Syrak` | Sticker-Autor |
| `STICKER_SIZE` | `512` | Maximale Kantenlänge in px |
| `STICKER_QUALITY` | `80` | WebP-Qualität (1–100) |
| `WEATHER_LANG` | `de` | Sprache der Wetterbeschreibung |
| `WIKI_LANG` | `de` | Sprache für Wikipedia |
| `SUPPORT_CONTACT` | *(leer)* | Kontakt für `!support` |
| `REPO_URL` | Repo-Link | Link für `!about` / `!info` |

### Technik & Server

| Variable | Standard | Beschreibung |
|---|---|---|
| `LOG_LEVEL` | `info` | `trace`/`debug`/`info`/`warn`/`error`/`silent` |
| `SESSION_DIR` | `./auth_info` | Ordner für die WhatsApp-Session |
| `DATA_DIR` | `./data` | Laufzeitdaten (Zustand, Erinnerungen, Lock) |
| `STATE_FILE` | `data/state.json` | Alternativer Pfad für den Zustand |
| `LOCK_FILE` | `data/bot.lock` | Alternativer Pfad für den Instanz-Lock |
| `MARK_ONLINE` | `true` | Bot als „online“ anzeigen |
| `SYNC_FULL_HISTORY` | `false` | Vollen Chatverlauf laden (mehr RAM) |
| `RECONNECT_BASE_DELAY_MS` | `2000` | Basis-Wartezeit für Reconnects |
| `RECONNECT_MAX_DELAY_MS` | `60000` | Maximale Wartezeit für Reconnects |
| `QUERY_TIMEOUT_MS` | `60000` | Timeout für WhatsApp-Abfragen |
| `GROUP_CACHE_MS` | `60000` | Cache-Dauer für Gruppenmetadaten |
| `PROCESS_OWN_MESSAGES` | `false` | Eigene Nachrichten verarbeiten (Schleifengefahr) |
| `PROCESS_APPEND` | `false` | Angehängte Nachrichten verarbeiten |
| `EMIT_OWN_EVENTS` | `false` | Eigene Ereignisse über den Socket senden |
| `MEMORY_CHECK_INTERVAL_MS` | `300000` | Intervall der Speicherprüfung |
| `MEMORY_WARN_MB` | `512` | Warnschwelle für den Speicherverbrauch |
| `REMINDERS_MAX_PER_CHAT` | `20` | Maximale Erinnerungen pro Chat |

---

## Erster Start & QR-Login

### Direkt im Terminal

```bash
npm start
```

Im Terminal erscheint ein QR-Code. Scanne ihn mit WhatsApp →
*Einstellungen* → *Verknüpfte Geräte* → *Gerät verknüpfen* → *QR-Code scannen*.

Nach dem Login steht im Log:

```text
✅ WhatsApp-Verbindung hergestellt – Bot ist online.
```

### Wenn kein QR-Code erscheint

Der QR-Code wird von `lib/qr.js` über `qrcode-terminal` gezeichnet. Erscheint er
nicht, prüfe in dieser Reihenfolge:

| Symptom | Ursache | Lösung |
|---|---|---|
| `QR-Code erhalten (#1) …` erscheint, aber keine Grafik | `qrcode-terminal` fehlt | `npm install` |
| Weder QR noch „Verbinde mit WhatsApp …“ | DNS/Netzwerk blockiert (`EAI_AGAIN`) | Internet prüfen, DNS testen: `getent hosts web.whatsapp.com` |
| `Verbindung geschlossen (Code 440)` | Eine zweite Instanz nutzt dieselbe Session | Nur **eine** Instanz laufen lassen (`pm2 delete` / `pm2 stop`) |
| Endlos „Reconnect in …s“ | Session defekt | Log prüfen; Session wird automatisch archiviert und ein neuer QR erzeugt |
| `Verbindung geschlossen (Code 401)` | Gerät wurde ausgeloggt | Neuen QR-Code scannen (alte Session liegt unter `auth_info.invalid-…`) |

Die QR-Daten werden zusätzlich mit `debug`-Level geloggt (`LOG_LEVEL=debug`),
falls das Terminal keine Blockzeichen darstellen kann.

### Über PM2 (headless Server)

```bash
pm2 start ecosystem.config.js
pm2 logs syrak-bot
```

Der QR-Code erscheint in den Logs. Nach dem Scannen:

```bash
pm2 save
pm2 startup
```

---

## 24/7-Betrieb mit PM2

```bash
npm install -g pm2
mkdir -p logs
pm2 start ecosystem.config.js
pm2 status
pm2 logs syrak-bot --lines 100
pm2 restart syrak-bot
pm2 stop syrak-bot
pm2 save && pm2 startup
```

### Wichtige Einstellungen in `ecosystem.config.js`

| Einstellung | Wert | Grund |
|---|---|---|
| `instances` | `1` | **Muss 1 bleiben.** Zwei Instanzen auf derselben Session lösen `440 connectionReplaced` aus. |
| `exec_mode` | `fork` | Cluster-Modus ist für diesen Bot nicht geeignet |
| `autorestart` | `true` | Neustart nach Absturz |
| `max_memory_restart` | `600M` | Schutz vor Speicherlecks |
| `exp_backoff_restart_delay` | `2000` | Wartezeit wächst bei wiederholten Abstürzen |
| `kill_timeout` | `8000` | Zeit für sauberes Herunterfahren (Lock freigeben) |

Die vollständige Anleitung inklusive Logrotation, Firewall und Fehlerbehebung steht in
**[`DEPLOYMENT.md`](DEPLOYMENT.md)**.

---

## Befehle

Alle Befehle sind modular in `commands/` abgelegt. `!help` und `!menu` erzeugen die
Liste automatisch aus den geladenen Modulen – neue Befehle erscheinen dort ohne
manuelle Pflege.

**Legende der Rechte:** `alle` = jeder · `Owner` = nur `OWNER_NUMBERS` ·
`Admin` = Gruppen-Admin oder Owner · `Gruppe` = nur in Gruppen · `Bot-Admin` = der Bot
muss Admin sein.

### Allgemein

| Befehl | Aliase | Rechte | Beschreibung |
|---|---|---|---|
| `!menu` | `übersicht` | alle | Kompakte Befehlsübersicht nach Kategorien |
| `!help` | `h`, `hilfe`, `commands` | alle | Ausführliche Hilfe, auch `!help <befehl>` |
| `!about` | `über`, `ueber` | alle | Ausführliche Vorstellung: Bot, Entwicklung, Entwickler |
| `!ping` | `p`, `speed` | alle | Antwortzeit des Bots |
| `!support` | `kontakt`, `contact`, `kontakte`, `hilfe2` | alle | Support- und Kontaktmöglichkeiten |

### Info

| Befehl | Aliase | Rechte | Beschreibung |
|---|---|---|---|
| `!info` | `botinfo`, `bot` | alle | Infos und Laufzeitdaten des Bots |
| `!owner` | `creator`, `besitzer`, `inhaber`, `ownerinfo` | alle | Kontaktkarte des Owners |
| `!uptime` | `laufzeit` | alle | Wie lange der Bot bereits läuft |
| `!status` | `zustand` | Admin | Technischer Zustand (Verbindung, Speicher, KI) |
| `!server` | `system`, `sysinfo` | **Owner** | Systeminformationen des Servers |
| `!stats` | `statistik`, `zahlen`, `counter` | alle | Nutzungsstatistik (Nachrichten, Befehle, Fehler) |
| `!dashboard` | `controlcenter`, `cc` | **Owner** | Status des Control Centers (Adresse, Port, Token-Herkunft – nie das Token) |

### Chat & Text (KI)

| Befehl | Aliase | Rechte | Beschreibung |
|---|---|---|---|
| `!chat on/off` | `chatmode`, `ki` | alle¹ | Chatmodus für diesen Chat umschalten |
| `!translate` | `übersetzen`, `tr` | alle | Text in eine andere Sprache übersetzen |
| `!summarize` | `zusammenfassen`, `summary` | alle | Text in wenigen Sätzen zusammenfassen |
| `!write` | `schreiben`, `formuliere` | alle | Text nach einer Vorgabe formulieren |
| `!ai` | `aicore` | alle | Status der AI Core, `!ai ask <Frage>`, `!ai transcribe` (Antwort auf Sprachnachricht) |

¹ In Gruppen nur Gruppen-Admins oder der Owner.

### Gruppe

| Befehl | Aliase | Rechte | Beschreibung |
|---|---|---|---|
| `!groupinfo` | `gruppeninfo`, `ginfo` | Gruppe | Informationen über die aktuelle Gruppe |
| `!admins` | `adminlist`, `adminsliste` | Gruppe | Alle Admins der Gruppe auflisten |
| `!rules` | `regeln`, `regel` | Gruppe² | Gruppenregeln anzeigen oder festlegen |
| `!welcome` | `begrüßung`, `willkommen` | Admin + Gruppe | Begrüßungstext verwalten |
| `!goodbye` | `abschied`, `tschüss` | Admin + Gruppe | Abschiedstext verwalten |
| `!poll` | `umfrage`, `abstimmung` | Admin + Gruppe | Umfrage mit mehreren Optionen erstellen |
| `!settings` | `einstellungen`, `optionen`, `config` | Admin + Gruppe | Alle Gruppen-Einstellungen auf einen Blick ändern |

² Anzeigen darf jeder, Ändern nur Admins/Owner.

### Moderation

| Befehl | Aliase | Rechte | Beschreibung |
|---|---|---|---|
| `!kick` | `remove`, `entfernen` | Admin + Gruppe + Bot-Admin | Mitglied entfernen |
| `!promote` | `admin`, `befördern` | Admin + Gruppe + Bot-Admin | Mitglied zum Admin machen |
| `!demote` | `unadmin`, `degradieren` | Admin + Gruppe + Bot-Admin | Admin-Rechte entziehen |
| `!tagall` | `everyone`, `all` | Admin + Gruppe | Alle Mitglieder erwähnen |
| `!antilink` | `nolinks`, `linkverbot` | Admin + Gruppe | Links von Nicht-Admins automatisch löschen |
| `!warn` | `verwarnen`, `warnung` | Admin + Gruppe | Mitglied verwarnen (zählt mit) |
| `!warns` | `verwarnungen`, `warnungen` | Gruppe | Verwarnungen dieser Gruppe anzeigen |
| `!unwarn` | `entwarnen`, `unwarnung` | Admin + Gruppe | Eine oder alle Verwarnungen zurücknehmen |
| `!del` | `delete`, `löschen`, `loeschen`, `rm` | Admin + Gruppe + Bot-Admin | Nachricht löschen (nur per Antwort/Zitat) |

### Tools

| Befehl | Aliase | Rechte | Beschreibung |
|---|---|---|---|
| `!sticker` | `s`, `stiker` | alle | Bild/GIF → Sticker (Antwort auf ein Medium) |
| `!weather` | `wetter`, `w` | alle | Wetter und Vorhersage (Open-Meteo) |
| `!wiki` | `wikipedia`, `pedia` | alle | Wikipedia-Zusammenfassung |
| `!define` | `definiere`, `bedeutung` | alle | Begriff über Wikipedia erklären |
| `!calculate` | `calc`, `rechne` | alle | Mathematischer Ausdruck (ohne `eval`) |
| `!choose` | `wähle`, `entscheide` | alle | Zufällig aus mehreren Optionen wählen |
| `!remind` | `erinnere`, `erinnerung` | alle | Erinnerung anlegen |
| `!hash` | `prüfsumme`, `pruefsumme`, `checksum` | alle | MD5/SHA1/SHA256/SHA512 eines Textes |
| `!b64` | `base64`, `b64encode`, `b64decode` | alle | Base64 kodieren oder dekodieren |
| `!password` | `passwort`, `pw`, `genpass` | alle | Sicheres Zufallspasswort erzeugen |
| `!timestamp` | `ts`, `zeitstempel`, `unixtime` | alle | Unix-Zeit ↔ Datum umrechnen |

### Wissen

| Befehl | Aliase | Rechte | Beschreibung |
|---|---|---|---|
| `!faq` | `hilfe-faq`, `wissen`, `frage` | alle | Beantwortet häufige Fragen – ohne KI, ohne Erfindungen |

### Spaß

| Befehl | Aliase | Rechte | Beschreibung |
|---|---|---|---|
| `!dice` | `würfel`, `wuerfel`, `roll`, `w20`, `d6` | alle | Würfeln, auch `2d6+1` |
| `!coinflip` | `münze`, `muenze`, `coin`, `kopfoderzahl` | alle | Münzwurf, optional mit Tipp |
| `!8ball` | `magic8ball`, `kugel`, `orakel` | alle | Scherzhafte Antwort auf Ja/Nein-Fragen |
| `!rps` | `scheresteinpapier`, `ssp` | alle | Schere, Stein, Papier gegen den Bot |
| `!joke` | `witz`, `scherz` | alle | Ein flacher Witz, frei Haus |
| `!fact` | `fakt`, `funfact` | alle | Ein kurzer Fakt |

### Level & Ranking

Jede Nachricht bringt XP – nicht nur Befehle. Die Werte gelten **pro Chat**:
in einer anderen Gruppe fängt jede Person wieder bei null an. Alles liegt in
`data/state.json` und überlebt damit jeden Neustart.

| Befehl | Aliase | Rechte | Beschreibung |
|---|---|---|---|
| `!rank` | `rang`, `xp`, `me` | alle | Eigenes Level, XP und Platz im Chat |
| `!top` | `leaderboard`, `rangliste`, `bestenliste`, `best` | alle | Die aktivsten Mitglieder (`!top 25` für mehr) |
| `!level` | `lvl`, `stufe` | alle | Level einer Person (Mention, Zitat oder Nummer) |
| `!profile` | `profil`, `spielerprofil`, `card` | alle | Spielerprofil mit Fortschritt und Tagesbonus |
| `!daily` | `täglich`, `taeglich`, `bonus` | alle | Täglicher XP-Bonus, einmal pro 24 Stunden |
| `!resetxp` | `xpreset`, `resetrank` | Admin + Gruppe | XP einer Person zurücksetzen |

**XP-Kurve:** Dreieckszahlen – Level 1 = 100 XP, Level 2 = 300 XP,
Level 3 = 600 XP, Level 4 = 1000 XP. Ein Level-Up wird automatisch in den
Chat geschrieben (abschaltbar über `XP_ANNOUNCE_LEVEL_UP`).

**Spam-Schutz** (drei unabhängige Bremsen, alle über `.env` einstellbar):

1. `XP_COOLDOWN_MS` – Mindestabstand zwischen zwei XP-Vergaben pro Person
2. gleicher Text zählt innerhalb von 10 Minuten nur einmal
3. `XP_HOURLY_CAP` – Obergrenze pro Person und Stunde

Dazu kommen `XP_MIN_LENGTH` (zu kurze Nachrichten bringen nichts) und
`XP_MAX_PER_MESSAGE` (Deckel pro Nachricht).

### Intern

| Befehl | Aliase | Rechte | Beschreibung |
|---|---|---|---|
| `!reload` | `neuladen` | **Owner**, versteckt | Alle Befehle neu laden |

### Automatisierung

| Befehl | Aliase | Rechte | Beschreibung |
|---|---|---|---|
| `!automations` | `auto`, `automation`, `automatisierung` | alle | Verwaltet Automatisierungen (Ankündigungen, Erinnerungen, Berichte, Regeln) |
| `!schedule` | `zeitplan`, `plane` | alle | Legt zeitgesteuerte Aufgaben an (täglich, wöchentlich, Intervall) |
| `!announce` | `ankündigung`, `ankuendigung` | Admin | Sendet oder plant eine Gruppenankündigung |
| `!reminders` | `erinnerungen`, `erinnerungsliste` | alle | Zeigt und verwaltet deine Erinnerungen |
| `!workflow` | `ablauf`, `workflows` | Admin | Erstellt und verwaltet mehrstufige, zeitversetzte Abläufe |
| `!events` | `ereignisse`, `event` | Admin | Verwaltet ereignisbasierte Automatisierungen |
| `!reports` | `berichte`, `report` | Admin | Verwaltet automatische Gruppenberichte |

### Intelligence

| Befehl | Aliase | Rechte | Beschreibung |
|---|---|---|---|
| `!suggest` | `vorschlag`, `vorschläge`, `tipp` | alle | Schlägt passende Befehle zu einer Eingabe vor |
| `!diagnose` | `diag`, `check`, `prüfung` | Owner | Prüft die wichtigsten Systemkomponenten |
| `!insights` | `analyse`, `einblicke`, `nutzung` | alle | Zeigt eine Nutzungsanalyse des Bots |
| `!preferences` | `prefs`, `präferenzen` | alle | Zeigt und ändert die Intelligence-Einstellungen dieses Chats |
| `!aistatus` | `ki-status`, `ai-status` | alle | Zeigt den Status des AI-Cores |

### Gruppenfunktionen

| Befehl | Aliase | Rechte | Beschreibung |
|---|---|---|---|
| `!groupstats` | `gruppenstats`, `gstats` | alle | Zeigt Statistiken und Profil dieser Gruppe |
| `!activity` | `aktivität`, `aktivitaet` | alle | Zeigt die Aktivität der Gruppe |
| `!groupchallenge` | `gruppenchallenge`, `gchallenge` | Admin | Erstellt und verwaltet Gruppen-Challenges |
| `!competition` | `wettbewerb`, `comp` | Admin | Erstellt und verwaltet Gruppen-Wettbewerbe |
| `!polls` | `umfragen`, `abstimmungen` | alle | Erstellt und wertet persistente Umfragen aus |
| `!modlog` | `modprotokoll`, `moderation` | Admin | Zeigt das Moderationsprotokoll dieser Gruppe |
| `!groupconfig` | `gruppenconfig`, `gruppenprofil` | Admin | Konfiguriert Gruppenprofil und Moderationsregeln |
| `!leaderboard` | – | alle | Zeigt die Rangliste der Gruppe |

### Game Center

| Befehl | Aliase | Rechte | Beschreibung |
|---|---|---|---|
| `!quiz` | `quizfrage` | alle | Spielt ein Quiz mit lokalen Fragen |
| `!trivia` | `wissensfrage`, `triviafrage` | alle | Spielt eine Trivia-Frage |
| `!challenge` | `tageschallenge` | alle | Zeigt die tägliche Herausforderung |
| `!achievements` | `erfolge`, `achievement` | alle | Zeigt deine Erfolge im Game Center |
| `!badges` | `abzeichen`, `badge` | alle | Zeigt deine freigeschalteten Abzeichen |
| `!season` | `saison`, `saisonrangliste` | alle | Zeigt die saisonale Rangliste |
| `!gamecenter` | `gc`, `spiele`, `minigames` | alle | Zeigt die Übersicht des Game Centers |

### System

| Befehl | Aliase | Rechte | Beschreibung |
|---|---|---|---|
| `!modules` | `module`, `modul`, `erweiterungen` | alle/Owner | Zeigt und verwaltet die Module des Bots |
| `!backup` | `backups`, `sicherung` | Owner | Erstellt, listet und stellt Backups der Bot-Datenbank wieder her |

### Beispiele

```text
!ping
!wiki Quantencomputer
!weather Berlin
!calculate (3+4)*2^3
!choose Pizza | Sushi | Burger
!remind 30m Tee aufsetzen
!translate en Guten Morgen
!summarize <Text>
!write Eine kurze Entschuldigung an meinen Nachbarn wegen der Musik gestern
!poll Wann treffen wir uns? | Montag | Mittwoch | Freitag
!rules add Sei freundlich
```

---

## Control Center (Dashboard)

SyrakBot 5.0 bringt das **Control Center 2.0** mit – ein eigenes Web-Dashboard, direkt
mit dem Bot verbunden und ausschließlich mit echten Live-Daten. Es bietet fünf Ansichten
(Dashboard, Command Manager, Automation Manager, AI Manager, System Manager), einen
reparierten Login und Live-Updates per SSE.

```env
DASHBOARD_ENABLED=true
DASHBOARD_HOST=127.0.0.1
DASHBOARD_PORT=3000
DASHBOARD_TOKEN=
DASHBOARD_STREAM_INTERVAL_MS=2000
```

Beim Start ist das Dashboard unter `http://127.0.0.1:3000` erreichbar. Ist
`DASHBOARD_TOKEN` leer, wird ein Token erzeugt und nach `data/dashboard-token` geschrieben
(Rechte `0600`). Mit diesem Token meldest du dich im Browser an.

Das Dashboard zeigt Verbindungsstatus, Uptime, Nachrichten-/Befehlszähler, Fehler, aktive
Gruppen, Systemlast, Aktivitätsverlauf und erlaubt das Umschalten der Gruppen-Einstellungen
(Willkommen, Abschied, Anti-Link, KI-Chatmodus). Der Owner-Befehl `!dashboard` nennt
Adresse, Port und Token-Herkunft, aber niemals das Token selbst.

Vollständige Dokumentation inkl. API-Referenz und Sicherheitsdetails:
[`docs/DASHBOARD.md`](docs/DASHBOARD.md).

---

## Chat-Modus (KI)

Der Chatmodus ist die einzige Funktion, bei der der Bot **ohne Befehl** antwortet.
Er ist bewusst zurückhaltend: Der Bot antwortet **nicht** auf jede Nachricht, sondern
nur, wenn er tatsächlich angesprochen wird.

### Wann antwortet der Bot?

Eine Antwort wird nur ausgelöst, wenn **mindestens eine** dieser Bedingungen zutrifft:

1. **Direktnachricht** – im Privatchat (Standardverhalten, `CHAT_MODE_DEFAULT=dm`).
2. **Erwähnung** – die Nachricht enthält `@<Bot-Nummer>`.
3. **Antwort** – die Nachricht ist eine Antwort auf eine Bot-Nachricht.
4. **Namensnennung** – der `BOT_NAME` (oder ein Wert aus `CHAT_ALIASES`) kommt im Text
   vor.

In Gruppen ist der Chatmodus **standardmäßig aus**. Er muss dort erst mit
`!chat on` aktiviert werden (nur Admins/Owner).

### Ein- und Ausschalten

```text
!chat on      → Chatmodus für diesen Chat aktivieren
!chat off     → Chatmodus für diesen Chat deaktivieren
!chat         → aktuellen Status anzeigen
```

Die Einstellung gilt **pro Chat** und wird in `data/state.json` gespeichert, überlebt
also Neustarts.

### Schutzmechanismen

| Mechanismus | Standard | Zweck |
|---|---|---|
| Cooldown | 8 s (`CHAT_COOLDOWN_MS`) | Verhindert, dass der Bot mehrere Nachrichten hintereinander beantwortet |
| Stundenlimit | 30 pro Chat (`CHAT_MAX_PER_HOUR`) | Kostenkontrolle bei bezahlten APIs |
| Gesprächsverlauf | letzte N Runden | Kontext für sinnvolle Antworten |
| Zeitlimit | 30 s (`AI_TIMEOUT_MS`) | Hängende API-Anfragen blockieren den Bot nicht |

### Verhalten ohne KI-Schlüssel

Ist kein KI-Anbieter konfiguriert (`AI_PROVIDER=none` oder kein Schlüssel), bleibt der
Chatmodus deaktiviert und `!chat on` antwortet mit einem Hinweis. **Der Bot läuft
ansonsten normal weiter** – alle nicht-KI-Befehle funktionieren uneingeschränkt.

---

## Syrak AI Core

Die AI Core ist die KI-Schicht des Bots. Sie ist **optional**: Ohne API-Key bleibt der Bot
voll funktionsfähig und antwortet ehrlich, dass die KI nicht konfiguriert ist – es werden
niemals erfundene Antworten als Fakten ausgegeben.

- `!ai` bzw. `!ai status` zeigt Anbieter, Modell und ob ein API-Key gesetzt ist (ohne den
  Key selbst).
- `!ai ask <Frage>` stellt eine Frage an die KI.
- `!ai transcribe` transkribiert eine Sprachnachricht (als Antwort darauf), sofern
  `AI_TRANSCRIBE_MODEL` konfiguriert ist.
- Im Chat-Modus werden Sprachnachrichten – wenn Transkription konfiguriert ist –
  transkribiert und in den Gesprächskontext einbezogen.

Neue Variablen:

| Variable | Bedeutung |
| --- | --- |
| `AI_TRANSCRIBE_MODEL` | Modell für `/audio/transcriptions` (z. B. `whisper-1`); leer = deaktiviert |
| `AI_VOICE_MAX_BYTES` | Maximale Größe einer Sprachnachricht (Standard 16 MB) |

API-Keys werden ausschließlich über Umgebungsvariablen gesetzt und nie im Repository oder
Dashboard angezeigt.

---

## Owner-Profil

`!owner` zeigt zusätzlich zur Kontaktkarte ein konfigurierbares Profil aus
`config/owner.json` (Vorlage: `config/owner.example.json`). Felder: Name, Rolle, Über mich,
Interessen, Kenntnisse, Projekte, aktuelle Arbeit, Vision, Status und Kontaktmöglichkeiten.
Kontaktdaten erscheinen nur, wenn sie explizit eingetragen sind; es werden keine
Telefonnummern, Adressen oder Secrets automatisch veröffentlicht und keine Daten erfunden.
Die Datei ist in `.gitignore` und gehört nicht ins Repository.

Details: [`docs/OWNER-PROFILE.md`](docs/OWNER-PROFILE.md).

---

## KI-Anbieter einrichten

Die KI-Funktionen (`!chat`, `!summarize`, `!write`, `!translate`) nutzen eine
OpenAI-kompatible `/chat/completions`-Schnittstelle. Der Anbieter ist austauschbar.

### Variante A: OpenAI

```env
AI_PROVIDER=openai
AI_API_KEY=sk-...
AI_MODEL=gpt-4o-mini
AI_MAX_TOKENS=400
AI_TEMPERATURE=0.7
```

### Variante B: Lokales Ollama (kostenlos, kein Schlüssel)

```bash
# Ollama installieren und Modell laden
curl -fsSL https://ollama.com/install.sh | sh
ollama pull llama3.1
```

```env
AI_PROVIDER=ollama
AI_BASE_URL=http://127.0.0.1:11434/v1
AI_MODEL=llama3.1
```

> Ollama benötigt deutlich mehr RAM (8 GB+) als ein reiner Bot-Server. Für einen
> 2-GB-VPS ist ein gehosteter Anbieter die günstigere Wahl.

### Variante C: Beliebige OpenAI-kompatible API

```env
AI_PROVIDER=custom
AI_BASE_URL=https://dein-anbieter.example/v1
AI_API_KEY=...
AI_MODEL=dein-modell
```

### Kosten

Bei `gpt-4o-mini` kostet eine typische kurze Antwort (~500 Input-, ~150 Output-Token)
rund **0,00014 USD**. Bei realistischer Nutzung (100–600 Antworten pro Monat) sind das
**1–3 USD pro Monat**. Details und Rechenweg stehen in [`DEPLOYMENT.md`](DEPLOYMENT.md).

> **Sicherheit:** API-Schlüssel gehören ausschließlich in `.env` (die in `.gitignore`
> steht). Der Schlüssel wird nie geloggt – `lib/logger.js` redigiert entsprechende
> Felder.

---

## Einen neuen Command erstellen

1. Neue Datei in `commands/` anlegen, z. B. `commands/beispiel.js`:

```js
'use strict';

module.exports = {
  name: 'beispiel',
  aliases: ['bsp'],
  category: 'Tools',
  description: 'Macht etwas Nützliches.',
  usage: '!beispiel <text>',
  // Optional: ownerOnly, adminOnly, groupOnly, botAdminOnly, needsMetadata, hidden
  async execute(ctx) {
    const { args, reply } = ctx;
    if (args.length === 0) {
      await reply('Bitte gib einen Text an: !beispiel <text>');
      return;
    }
    await reply(`Du hast geschrieben: ${args.join(' ')}`);
  },
};
```

2. `npm run check` ausführen (Syntaxprüfung).
3. Bot neu starten oder `!reload` als Owner senden.

Der Loader validiert `name`, `aliases` und `execute`, verhindert doppelte Namen und
Alias-Konflikte und überspringt fehlerhafte Dateien mit einer Logmeldung, ohne den
Start abzubrechen.

### Der `ctx`-Parameter

| Feld | Bedeutung |
|---|---|
| `ctx.msg` | Rohobjekt der Nachricht |
| `ctx.chatId` | JID des Chats (Gruppe oder DM) |
| `ctx.sender` | JID des Absenders |
| `ctx.senderNumber` | Telefonnummer des Absenders |
| `ctx.isGroup` | `true` in Gruppen |
| `ctx.isOwner` | `true`, wenn der Absender Owner ist |
| `ctx.isAdmin` | `true`, wenn der Absender Gruppen-Admin ist |
| `ctx.botIsAdmin` | `true`, wenn der Bot Gruppen-Admin ist |
| `ctx.args` | Argumente als Array |
| `ctx.text` | Argumente als String |
| `ctx.command` | Aufgerufener Befehlsname |
| `ctx.reply(text, opts)` | Antwortet auf die auslösende Nachricht |
| `ctx.send(content, opts)` | Sendet eine eigene Nachricht in den Chat |
| `ctx.store` | Persistenter Zustand |
| `ctx.ai` | KI-Schnittstelle |
| `ctx.helpers` | Hilfsfunktionen |
| `ctx.config` | Konfiguration |
| `ctx.leveling` | Level-System (`getRecord`, `getLeaderboard`, `getRank`, `claimDaily`, …) |
| `ctx.personality` | Texte und Charakter (Witze, Level-Up-Sprüche, `aboutText`) |

### Regeln für Commands

- Immer `'use strict';` und `module.exports = { ... }`.
- `execute()` muss eine `async`-Funktion sein.
- Fehler nicht verschlucken: werfen ist in Ordnung, der Handler fängt sie ab und
  meldet sie dem Nutzer.
- Keine globalen Zustände – Persistenz über `ctx.store`.
- Keine Secrets loggen.

---

## Tests

```bash
npm test           # alle 407 Tests
npm run check      # Syntaxprüfung aller 95 JS-Dateien
npm run commands   # Befehlsregister ausgeben (58 Befehle)
```

| Suite | Tests | Inhalt |
|---|---|---|
| `legacy-commands.test.js` | 22 | Alle 11 Befehle aus 2.0 – unverändertes Verhalten |
| `new-commands.test.js` | 49 | Die 21 Befehle aus 3.0 inkl. Aliase und Fehlerfälle |
| `new-commands-3.2.test.js` | 75 | Alle 16 Befehle aus 3.2: Utility, Spaß, Moderation, Statistik, FAQ |
| `wiring.test.js` | 8 | **Regressionstest durch die echte `index.js`** – hätte den Owner-Bug gefunden |
| `owner-detection.test.js` | 17 | Owner-Erkennung, LIDs, Gerätekennungen, `fromMe` |
| `owner-config.test.js` | 16 | Telefonnummern-Normalisierung, `OWNER_JIDS`, `OWNER_AUTO_SELF`, LID↔Telefonnummer über Gruppen-Metadaten, `.env`-Persistenz, „keine hart codierte Nummer“ |
| `commands-registry.test.js` | 8 | Alle 57 Befehle laden, Alias-Konflikte, Metadaten, Smoke-Test jedes Befehls |
| `permissions.test.js` | 19 | Owner/Admin/Group/Bot-Admin-Prüfungen |
| `chat-mode.test.js` | 22 | Trigger-Regeln, Cooldown, Verlauf, KI-Ausfälle |
| `error-handling.test.js` | 14 | Fehler in Befehlen, Zeitlimits, kaputte Eingaben |
| `reconnect.test.js` | 26 | Reconnect-Logik, QR-Fallback, badSession (**Simulationen**, siehe Hinweis unten) |
| `own-messages.test.js` | 13 | Eigene Nachrichten: Verarbeitung, Dedupe, Echo-Schutz, keine Selbst-Antwort-Schleife |
| `qr.test.js` | 5 | QR-Code-Rendering im Terminal, leere/kaputte Eingaben |
| `session.test.js` | 6 | Session wird archiviert, niemals gelöscht |
| `leveling.test.js` | 29 | XP-Kurve, Level-Berechnung, XP pro Nachricht, Trennung pro Chat, Spam-Schutz, Persistenz über Neustart, `!rank`/`!top`/`!level`/`!profile`/`!daily` |
| `owner.test.js` | 10 | `!owner` und `!info` für alle vier Owner-Quellen – der behobene Bug |
| `telemetry.test.js` | 15 | Telemetrie: Zähler, Aktivitäten, Fehler, Gruppen, Verlauf, Sanitizing, Subscribe |
| `owner-profile.test.js` | 17 | Owner-Profil: Laden, Normalisieren, Rendering, Datenschutz |
| `ai-core.test.js` | 15 | AI Core: Einstellungen ohne Secrets, Fehlercodes, Sprachnachrichten/Transkription |
| `dashboard.test.js` | 21 | Control Center: Auth, Cookies, API, Einstellungen, Security-Header, Pfad-Traversal, Rate-Limit, SSE, Token-Datei |

> **Hinweis zur Aussagekraft:** Die Tests laufen gegen den echten Handler mit einem
> Fake-Socket. Sie prüfen Logik, Rechte und Nachrichtenaufbau – **nicht** eine echte
> WhatsApp-Verbindung. Die Reconnect-Tests sind ausdrücklich als Simulationen markiert.
> Ein echter 24/7-Betrieb auf einem Server wurde im Rahmen der Entwicklung **nicht**
> verifiziert; die Checkliste dafür steht in [`DEPLOYMENT.md`](DEPLOYMENT.md).

---

## Stabilität & Reconnect-Logik

| Ereignis | Reaktion |
|---|---|
| Verbindungsabbruch (408, 428, 503) | Reconnect mit exponentiellem Backoff + Jitter |
| `restartRequired` (515) | Sofortiger Reconnect |
| `loggedOut` (401) | Session **archivieren** (nicht löschen), dann neuer QR-Code |
| `connectionReplaced` (440) | **Kein** Reconnect – eine andere Instanz nutzt die Session |
| `badSession` (500) | Session **archivieren** (nicht löschen), neu anmelden |
| Unbekannter Fehler | Reconnect mit Backoff |

Der Backoff berechnet sich als `min(Basis × 2^(Versuche−1), Maximum)` plus einem
zufälligen Jitter von 0–750 ms, damit mehrere Instanzen nicht synchron reconnecten.

Zusätzlich schützt ein **PID-Lock** (`data/bot.lock`) vor dem Doppelstart: Startet man
den Bot zweimal, beendet sich die zweite Instanz mit einer klaren Meldung, statt die
Session zu übernehmen.

---

## Sicherheit

- **Session-Daten** (`auth_info/`) werden nie committet und nie geloggt. Wer sie hat,
  hat Vollzugriff auf den WhatsApp-Account.
- **`.env`** steht in `.gitignore`; `.env.example` enthält nur Platzhalter.
- **API-Schlüssel** ausschließlich über Umgebungsvariablen. `lib/logger.js` redigiert
  `apiKey`, `authorization` und ähnliche Felder.
- **Rechteprüfung** erfolgt immer serverseitig anhand der Absender-JID – nie anhand von
  Textinhalten, die ein Nutzer beeinflussen kann.
- **Eingabevalidierung** in allen Befehlen: Längenlimits, Typen, Zahlenbereiche.
- **Kein `eval`** – `!calculate` nutzt einen eigenen rekursiven Parser.
- **Minimale Abhängigkeiten** – nur 4 Pakete: `@whiskeysockets/baileys`, `pino`,
  `qrcode-terminal`, `sharp`. Kein `axios`, kein `dotenv`, keine Datenbank.
- **Keine eingehenden Ports** – der Bot verbindet sich nur ausgehend.

---

## Troubleshooting

### Der QR-Code erscheint nicht

`pm2 logs syrak-bot` prüfen. Bei bereits vorhandener Session in `auth_info/` wird kein
QR-Code erzeugt – dann ist der Bot schon angemeldet. Zum Neu-Anmelden `auth_info/`
leeren.

### „Connection closed (Code 401)“ / ständig neuer QR

Die Session ist ungültig (z. B. am Handy abgemeldet). `auth_info/` löschen und neu
scannen.

### „Code 440 – Session übernommen“

Eine zweite Instanz nutzt dieselbe Session. Prüfen:

```bash
pm2 list
ps aux | grep node
```

Nur **eine** Instanz darf laufen (`instances: 1`). Der PID-Lock verhindert das
normalerweise automatisch.

### `!sticker` funktioniert nicht bei Videos

`ffmpeg` fehlt: `sudo apt install ffmpeg`. Für Bilder wird `ffmpeg` nicht benötigt.

### `sharp` lässt sich nicht installieren

Node-Version prüfen (`node -v`, ≥ 20). Auf sehr alten Systemen hilft
`npm rebuild sharp` oder `npm install --build-from-source sharp`.

### Bot reagiert nicht in einer Gruppe

1. Ist die Gruppe in `BLOCKED_GROUPS`?
2. Ist `ALLOWED_GROUPS` gesetzt und die Gruppe nicht enthalten?
3. Beginnt der Befehl mit dem Präfix (falls `PREFIX_REQUIRED=true`)?
4. Ist der Absender berechtigt (bei Admin-Befehlen)?

### Logs sind zu laut / zu leise

`LOG_LEVEL` anpassen: `debug` für mehr, `warn` für weniger.

### Der Bot antwortet doppelt

`PROCESS_OWN_MESSAGES` muss `false` sein (Standard). Steht es auf `true`, verarbeitet
der Bot seine eigenen Nachrichten und kann Schleifen erzeugen.

---

## Lizenz

MIT – siehe Repository. Nutzung auf eigene Verantwortung; die Nutzung eines
WhatsApp-Accounts als Bot kann gegen die Nutzungsbedingungen von WhatsApp verstoßen.
