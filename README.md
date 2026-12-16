# SyrakBot 🤖

Ein modularer, stabiler WhatsApp-Gruppenbot auf Basis von
[`@whiskeysockets/baileys`](https://github.com/WhiskeySockets/Baileys) – gebaut für den
**Dauerbetrieb (24/7)** in Gruppen.

SyrakBot verbindet sich als verknüpftes Gerät mit deinem WhatsApp-Account, lauscht auf
Befehle mit Präfix (Standard: `!`) und führt sie über klar getrennte Command-Module aus.
Die Verbindung wird bei Abbrüchen automatisch mit exponentiellem Backoff neu aufgebaut,
Abstürze werden abgefangen und die Session bleibt über Neustarts hinweg erhalten.

---

## Inhaltsverzeichnis

1. [Features](#features)
2. [Voraussetzungen](#voraussetzungen)
3. [Projektstruktur](#projektstruktur)
4. [Installation](#installation)
5. [Konfiguration](#konfiguration)
6. [Erster Start & QR-Login](#erster-start--qr-login)
7. [24/7-Betrieb mit PM2](#247-betrieb-mit-pm2)
8. [Befehle](#befehle)
9. [Einen neuen Command erstellen](#einen-neuen-command-erstellen)
10. [Stabilität & Reconnect-Logik](#stabilität--reconnect-logik)
11. [Troubleshooting](#troubleshooting)
12. [Sicherheit](#sicherheit)
13. [Lizenz](#lizenz)

---

## Features

- **Modulare Commands** – jeder Befehl liegt in einer eigenen Datei unter `commands/`
  und wird beim Start automatisch geladen und validiert.
- **Automatischer Reconnect** – exponentielle Wartezeiten, Sonderbehandlung für
  Logout (401), Session-Konflikt (440) und Server-Neustart (515).
- **QR-Login im Terminal** – kein separates Pairing-Skript nötig.
- **Gruppen-Whitelist / Blacklist** – der Bot arbeitet nur dort, wo er arbeiten soll.
- **Rechte-System** – Owner, Gruppen-Admin, „Bot muss Admin sein“-Prüfungen.
- **Cooldown pro Nutzer und Befehl** – verhindert Spam und API-Flooding.
- **Robuste Nachrichtenverarbeitung** – entpackt View-Once-, Ephemeral- und
  Caption-Nachrichten, erkennt Mentions, Zitate und LID-Absender.
- **Crash-Schutz** – `uncaughtException` und `unhandledRejection` werden geloggt,
  ohne den Prozess zu beenden.
- **Sauberes Herunterfahren** – SIGINT/SIGTERM schließen den Socket ordentlich.
- **PM2-ready** – `ecosystem.config.js` mit Memory-Limit, Backoff und Logs.

---

## Voraussetzungen

| Anforderung | Version / Hinweis |
|---|---|
| Node.js | **≥ 20** (empfohlen: 20 LTS oder 22 LTS) |
| npm | ≥ 10 |
| PM2 | `npm install -g pm2` (für 24/7) |
| ffmpeg | optional – nur für animierte Sticker aus Videos/GIFs (`sudo apt install ffmpeg`) |
| WhatsApp | ein Account, der als „verknüpftes Gerät“ genutzt werden darf |

> **Hinweis:** Der Bot benötigt eine eigene Telefonnummer bzw. ein eigenes
> WhatsApp-Konto. Die Nummer, mit der du den QR-Code scannst, ist danach das
> „Gerät“, auf dem der Bot läuft.

---

## Projektstruktur

```text
syrak-bot/
├── index.js               # Einstiegspunkt: Socket, Reconnect, Message-Handling, Command-Loader
├── config.js              # Präfix, Bot-Name, Owner, erlaubte Gruppen, Cooldown
├── package.json
├── .gitignore
├── ecosystem.config.js    # PM2-Konfiguration für 24/7-Betrieb
├── README.md              # Diese Datei
└── commands/
    ├── ping.js            # Latenz & Uptime
    ├── help.js            # Befehlsübersicht / Details
    ├── info.js            # System- und Bot-Infos
    ├── owner.js           # Kontaktkarte des Owners
    ├── sticker.js         # Bild/GIF → Sticker
    ├── tagall.js          # Alle Mitglieder erwähnen
    ├── kick.js            # Mitglied entfernen
    ├── promote.js         # Zum Admin machen
    ├── demote.js          # Admin-Rechte entziehen
    ├── weather.js         # Wetter via Open-Meteo
    └── wiki.js            # Wikipedia-Zusammenfassung
```

---

## Installation

```bash
# 1. Repository klonen
git clone https://github.com/syrak7305-bit/syrak-bot.git
cd syrak-bot

# 2. Abhängigkeiten installieren
npm install

# 3. Konfiguration anpassen (siehe unten)
#    Entweder config.js direkt bearbeiten oder Umgebungsvariablen setzen.

# 4. Bot starten
npm start
```

Beim ersten Start erscheint ein **QR-Code im Terminal**. Scanne ihn mit
WhatsApp → *Einstellungen* → *Verknüpfte Geräte* → *Gerät verknüpfen*.

Nach erfolgreichem Login wird die Session in `auth_info/` gespeichert. Diese Datei
enthält deine Login-Daten und darf **niemals** ins Repository gelangen
(steht bereits in `.gitignore`).

---

## Konfiguration

Alle Werte lassen sich in `config.js` setzen **oder** über Umgebungsvariablen
überschreiben (empfohlen für Secrets). Umgebungsvariablen haben Vorrang.

| Variable | Standard | Beschreibung |
|---|---|---|
| `BOT_NAME` | `SyrakBot` | Anzeigename des Bots |
| `BOT_PREFIX` | `!` | Befehlspräfix |
| `OWNER_NUMBERS` | *(leer)* | Kommagetrennte Nummern, z. B. `4915112345678,4917098765432` |
| `OWNER_NAME` | `SyrakBot Owner` | Name in der Kontaktkarte von `!owner` |
| `ALLOWED_GROUPS` | *(leer)* | Whitelist; leer = alle Gruppen. JID oder nur Nummer |
| `BLOCKED_GROUPS` | *(leer)* | Blacklist für Gruppen |
| `COMMAND_COOLDOWN_MS` | `3000` | Cooldown pro Nutzer/Befehl in ms |
| `OWNER_BYPASS_COOLDOWN` | `true` | Owner ignoriert Cooldowns |
| `MAX_TAG_COUNT` | `100` | Max. Mentions in `!tagall` |
| `SESSION_DIR` | `./auth_info` | Ordner für die WhatsApp-Session |
| `LOG_LEVEL` | `info` | `trace`/`debug`/`info`/`warn`/`error`/`silent` |
| `MARK_ONLINE` | `true` | Bot immer als „online“ anzeigen |
| `SYNC_FULL_HISTORY` | `false` | Vollen Chatverlauf laden (mehr RAM) |
| `RECONNECT_BASE_DELAY_MS` | `2000` | Basis-Wartezeit für Reconnects |
| `RECONNECT_MAX_DELAY_MS` | `60000` | Max. Wartezeit für Reconnects |
| `QUERY_TIMEOUT_MS` | `60000` | Timeout für WhatsApp-Queries |
| `GROUP_CACHE_MS` | `60000` | Cache-Dauer für Gruppen-Metadaten |
| `WIKI_LANG` | `de` | Standardsprache für `!wiki` |
| `WEATHER_LANG` | `de` | Sprache für die Ortssuche bei `!weather` |
| `TIME_ZONE` | `Europe/Berlin` | Zeitzone für Zeitangaben |
| `STICKER_PACK` | `SyrakBot` | Sticker-Packname |
| `STICKER_AUTHOR` | `Syrak` | Sticker-Autor |
| `STICKER_SIZE` | `512` | Maximale Sticker-Kante in px |
| `STICKER_QUALITY` | `80` | WebP-Qualität (10–100) |
| `REPLY_TO_UNKNOWN_COMMANDS` | `false` | Auf unbekannte Befehle antworten |

### Beispiel: `.env`

```env
BOT_NAME=SyrakBot
BOT_PREFIX=!
OWNER_NUMBERS=4915112345678
ALLOWED_GROUPS=120363012345678901@g.us
COMMAND_COOLDOWN_MS=3000
TIME_ZONE=Europe/Berlin
LOG_LEVEL=info
```

> Die Datei `.env` wird **nicht** automatisch geladen (keine zusätzliche
> Abhängigkeit). Nutze sie über PM2 (`env_file`) oder exportiere die Variablen
> in deiner Shell bzw. im Systemd-/Docker-Setup.

---

## Erster Start & QR-Login

### Direkt im Terminal

```bash
npm start
```

Du siehst:

```text
══════════════════════════════════════════════════════
  SyrakBot – QR-Code zum Anmelden
  WhatsApp → Einstellungen → Verknüpfte Geräte →
  Gerät verknüpfen → QR-Code scannen
══════════════════════════════════════════════════════

█▀▀▀▀▀█ ▄▀▄ █▀▀▀▀▀█
...
```

Nach dem Scannen:

```text
✅ Verbunden als SyrakBot (4915112345678@s.whatsapp.net)
Präfix: "!" · Commands: 11
```

### Über PM2 (headless Server)

```bash
pm2 start ecosystem.config.js
pm2 logs syrak-bot
```

Der QR-Code erscheint in den PM2-Logs. Sobald du eingeloggt bist, kannst du
die Logs mit `Ctrl+C` verlassen – der Bot läuft weiter.

> **QR abgelaufen?** WhatsApp-QRs sind nur wenige Sekunden gültig. Baileys
> erzeugt automatisch einen neuen QR, solange kein Login erfolgt ist. Einfach
> im Log bleiben und den aktuellsten Code scannen.

---

## 24/7-Betrieb mit PM2

```bash
# PM2 global installieren (einmalig)
npm install -g pm2

# Log-Verzeichnis anlegen
mkdir -p logs

# Bot starten
pm2 start ecosystem.config.js

# Status prüfen
pm2 status

# Logs ansehen (live)
pm2 logs syrak-bot

# Neustart / Stopp
pm2 restart syrak-bot
pm2 stop syrak-bot

# Autostart nach Server-Reboot aktivieren
pm2 startup
pm2 save
```

### Wichtige PM2-Einstellungen in `ecosystem.config.js`

| Option | Wert | Zweck |
|---|---|---|
| `instances` | `1` | **Zwingend 1** – eine WhatsApp-Session darf nur ein Prozess nutzen |
| `exec_mode` | `fork` | Kein Cluster-Modus (Baileys ist nicht cluster-fähig) |
| `autorestart` | `true` | Prozess nach Absturz neu starten |
| `max_memory_restart` | `600M` | Neustart bei Speicherleck |
| `restart_delay` | `5000` | 5 s Pause zwischen Neustarts |
| `exp_backoff_restart_delay` | `2000` | Exponentielles Backoff bei Crash-Loops |
| `max_restarts` | `100` | Schutz vor Endlos-Neustarts |
| `kill_timeout` | `8000` | Zeit für sauberes Herunterfahren (SIGTERM) |

> **Achtung:** Starte den Bot niemals zweimal gleichzeitig (z. B. `npm start`
> und parallel PM2). WhatsApp beendet dann eine der Verbindungen mit Code
> `440 connectionReplaced`, und der Bot beendet sich absichtlich.

---

## Befehle

Standardpräfix: `!`

| Befehl | Aliase | Beschreibung | Rechte |
|---|---|---|---|
| `!ping` | `!p`, `!speed` | Antwortzeit, Laufzeit, Serverzeit | – |
| `!help` | `!h`, `!menu` | Befehlsübersicht; `!help <befehl>` für Details | – |
| `!info` | `!botinfo`, `!status` | System-, Bot- und Gruppeninfos | – |
| `!owner` | `!creator`, `!kontakt` | Kontaktkarte des Owners | – |
| `!sticker` | `!s` | Bild/GIF → Sticker (Bild senden oder darauf antworten) | – |
| `!tagall` | `!everyone`, `!all` | Erwähnt alle Mitglieder | Gruppen-Admin |
| `!kick` | `!remove` | Entfernt Mitglied(er) | Admin + Bot-Admin |
| `!promote` | `!admin` | Macht Mitglied zum Admin | Admin + Bot-Admin |
| `!demote` | `!unadmin` | Entzieht Admin-Rechte | Admin + Bot-Admin |
| `!weather` | `!wetter`, `!w` | Wetter + 4-Tage-Vorhersage | – |
| `!wiki` | `!wikipedia` | Wikipedia-Zusammenfassung (`!wiki -en Berlin`) | – |

### Beispiele

```text
!ping
!help sticker
!sticker            (auf ein Bild antworten)
!tagall Team-Meeting um 18 Uhr
!kick @Max
!promote @Erika
!weather München
!wiki -en Albert Einstein
```

---

## Einen neuen Command erstellen

1. Neue Datei unter `commands/` anlegen, z. B. `commands/coinflip.js`.
2. Modul nach folgendem Schema exportieren:

```js
'use strict';

module.exports = {
  // Pflichtfelder
  name: 'coinflip',              // Befehlsname (ohne Präfix, klein)
  execute: async (ctx) => {
    const { reply } = ctx;
    const result = Math.random() < 0.5 ? 'Kopf' : 'Zahl';
    await reply(`🪙 *${result}!*`);
  },

  // Optionale Felder
  aliases: ['flip', 'münze'],    // alternative Namen
  description: 'Wirft eine Münze.',
  usage: '!coinflip',
  category: 'Tools',             // Allgemein | Info | Moderation | Tools | Sonstiges
  groupOnly: false,              // nur in Gruppen
  adminOnly: false,              // nur Gruppen-Admins (Owner immer erlaubt)
  botAdminOnly: false,           // Bot muss Gruppen-Admin sein
  ownerOnly: false,              // nur Bot-Owner
  needsMetadata: false,          // Gruppen-Metadaten vorab laden
  hidden: false,                 // in !help ausblenden
};
```

3. Bot neu starten (`pm2 restart syrak-bot` oder `npm start`). Der Command wird
   automatisch erkannt – **keine Registrierung in `index.js` nötig**.

### Der `ctx`-Parameter

Jeder Command erhält ein Kontextobjekt mit allem, was er braucht:

| Feld | Typ | Bedeutung |
|---|---|---|
| `sock` | Socket | Baileys-Socket für direkte API-Aufrufe |
| `msg` | object | Rohe WAMessage |
| `content` | object | Entpackte Nachricht (ohne view-once/ephemeral-Wrapper) |
| `chatId` | string | JID des Chats |
| `isGroup` | boolean | Gruppenchat? |
| `sender` | string | JID des Absenders |
| `isOwner` | boolean | Absender ist Bot-Owner |
| `isAdmin` | boolean | Absender ist Gruppen-Admin |
| `isBotAdmin` | boolean | Bot ist Gruppen-Admin |
| `groupMetadata` | object\|null | Gruppeninfos (nur wenn geladen) |
| `args` | string[] | Argumente als Array |
| `argsText` | string | Argumente als zusammenhängender Text |
| `prefix` | string | Aktives Präfix |
| `config` | object | Geladene Konfiguration |
| `helpers` | object | Utility-Funktionen (siehe unten) |
| `commands` | Map | Command-Registry |
| `reply(text)` | function | Antwortet auf die auslösende Nachricht |
| `send(content)` | function | Sendet beliebigen Inhalt (Bild, Sticker, Kontakt …) |
| `getGroupMetadata()` | function | Lädt (gecachte) Gruppen-Metadaten |

Wichtige Helper:

```js
helpers.getQuotedMessage(content)   // zitierte Nachricht (entpackt)
helpers.getMentionedJids(content)   // Array erwähnter JIDs
helpers.getQuotedSender(content)    // JID des Zitierten
helpers.isGroupAdmin(metadata, jid) // Admin-Check
helpers.isGroupOwner(metadata, jid) // Ersteller-Check
helpers.findParticipant(metadata, jid)
helpers.digitsOnly(jid)             // "49151...@s.whatsapp.net" -> "49151..."
helpers.formatUptime(ms)
helpers.formatBytes(bytes)
helpers.formatTime(date)
```

### Regeln für Commands

- **Niemals** `process.exit()` in einem Command aufrufen.
- Fehler **werfen** ist erlaubt – `index.js` fängt sie ab und antwortet mit einer
  Fehlermeldung, ohne den Bot zu beenden.
- Netzwerkaufrufe immer mit `timeout` versehen (siehe `weather.js` / `wiki.js`).
- Keine Secrets in Command-Dateien hardcoden – `ctx.config` nutzen.
- Ein Command = eine Datei = eine Verantwortlichkeit.

---

## Stabilität & Reconnect-Logik

`index.js` behandelt Verbindungsabbrüche differenziert:

| Disconnect-Code | Bedeutung | Reaktion |
|---|---|---|
| `401` (`loggedOut`) | Gerät wurde ausgeloggt | Session wird gelöscht, neuer QR-Code wird erzeugt |
| `440` (`connectionReplaced`) | Andere Instanz nutzt die Session | Prozess beendet sich (nur **eine** Instanz erlaubt) |
| `515` (`restartRequired`) | Server verlangt Socket-Neustart | Sofortiger Reconnect |
| `428` / `408` / sonstige | Verbindung verloren / Timeout | Reconnect mit exponentiellem Backoff + Jitter |

Zusätzlich:

- **Backoff:** `2s → 4s → 8s → … → max. 60s` (konfigurierbar).
- **Jitter:** 0–750 ms, damit mehrere Bots nicht synchron reconnecten.
- **Doppelte Reconnects** werden durch ein `reconnectTimer`-Guard verhindert.
- **Crash-Schutz:** Unbehandelte Fehler werden geloggt, der Prozess läuft weiter.
- **Graceful Shutdown:** `SIGINT`/`SIGTERM` schließen den Socket sauber.

---

## Troubleshooting

### Der QR-Code erscheint nicht

- Prüfe, ob `auth_info/` bereits eine gültige Session enthält. Wenn ja, verbindet
  sich der Bot ohne QR. Für einen neuen Login: `rm -rf auth_info` und neu starten.
- Bei PM2: `pm2 logs syrak-bot` – der QR steht in den Logs, nicht in der Konsole.

### „Connection closed (Code 401)“ / ständig neuer QR

Das Gerät wurde in WhatsApp unter *Verknüpfte Geräte* entfernt. Der Bot löscht
die Session automatisch und zeigt einen neuen QR. Scanne ihn erneut.

### „Code 440 – Session übernommen“

Es läuft mehr als eine Instanz mit derselben Session. Beende alle anderen
Prozesse (`pm2 list`, `ps aux | grep node`) und stelle sicher, dass
`instances: 1` gesetzt ist.

### `!sticker` funktioniert nicht bei Videos

Für animierte Sticker wird **ffmpeg** benötigt:

```bash
sudo apt update && sudo apt install -y ffmpeg
```

Bilder funktionieren ohne ffmpeg (via `sharp`).

### `sharp` lässt sich nicht installieren

`sharp` nutzt vorkompilierte Binaries. Auf exotischen Plattformen:

```bash
npm rebuild sharp --verbose
```

oder Node.js auf eine LTS-Version (20/22) aktualisieren.

### Bot reagiert nicht in einer Gruppe

- Ist die Gruppe in `ALLOWED_GROUPS` freigeschaltet (falls gesetzt)?
- Steht sie in `BLOCKED_GROUPS`?
- Wurde das Präfix korrekt verwendet (`!befehl`)?
- Für Admin-Befehle: Ist der Bot selbst Admin? (`!info` zeigt es an)

### Logs sind zu laut / zu leise

`LOG_LEVEL` setzen: `debug` für Fehlersuche, `warn` für ruhigen Betrieb.
Baileys-interne Logs werden nur bei `debug`/`trace` ausgegeben.

---

## Sicherheit

- `auth_info/` enthält die vollständigen Login-Daten deines WhatsApp-Accounts.
  **Niemals** teilen, committen oder in Backups ohne Verschlüsselung ablegen.
- `.env` und `auth_info/` sind in `.gitignore` ausgeschlossen.
- Owner-Nummern nur über Umgebungsvariablen setzen, wenn das Repo öffentlich ist.
- Der Bot sollte mit einem **eigenen WhatsApp-Konto** betrieben werden, nicht mit
  dem privaten Hauptkonto.
- Keine `sudo`-Rechte für den Bot-Prozess nötig – ein normaler Benutzer genügt.

---

## Lizenz

MIT – siehe `package.json`.
