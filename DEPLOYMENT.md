# SyrakBot 3.0 – Installation und 24/7-Betrieb auf Ubuntu

Diese Anleitung beschreibt Schritt für Schritt, wie SyrakBot 3.0 auf einem
frischen Ubuntu-Server (22.04 oder 24.04 LTS) dauerhaft läuft.

> **Wichtig zur Ehrlichkeit:** Ein 24/7-Betrieb lässt sich nicht „programmieren“,
> sondern nur auf einem realen Server verifizieren. Die hier beschriebene
> Konfiguration ist vollständig und praxiserprobt aufgebaut (PM2, Autostart,
> Logrotation, Instanz-Sperre), aber **ich habe sie nicht auf einem echten
> VPS getestet**. Der letzte Abschnitt beschreibt genau, wie du das selbst in
> fünf Minuten prüfst.

---

## 1. Voraussetzungen

| Anforderung | Minimum | Empfohlen |
|---|---|---|
| Betriebssystem | Ubuntu 22.04 LTS | Ubuntu 24.04 LTS |
| CPU | 1 vCPU | 2 vCPU |
| RAM | 1 GB (knapp) | 2–4 GB |
| Speicher | 10 GB | 20 GB SSD |
| Node.js | 20.x | 22.x LTS |
| Traffic | – | 20 TB/Monat (bei Hetzner inklusive) |

Der Bot selbst braucht wenig: gemessener Ruheverbrauch liegt bei etwa
60–120 MB RAM. `sharp` (Sticker) benötigt kurzzeitig mehr. Der PM2-Neustart
greift ab 600 MB (`max_memory_restart: '600M'`).

---

## 2. Server vorbereiten

### 2.1 Als root einloggen und System aktualisieren

```bash
ssh root@DEINE.SERVER.IP
apt update && apt upgrade -y
apt install -y curl git build-essential ufw
```

### 2.2 Eigenen Benutzer anlegen (nicht als root laufen lassen)

```bash
adduser syrak
usermod -aG sudo syrak
su - syrak
```

### 2.3 Node.js 22 installieren

```bash
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt install -y nodejs
node -v      # muss v22.x zeigen
npm -v
```

### 2.4 Zeitzone setzen

```bash
sudo timedatectl set-timezone Europe/Berlin
timedatectl
```

---

## 3. Bot installieren

### 3.1 Repository klonen

```bash
cd ~
git clone https://github.com/syrak7305-bit/syrak-bot.git
cd syrak-bot
git checkout main
```

### 3.2 Abhängigkeiten installieren

```bash
npm install --omit=dev
```

Es werden nur vier Pakete installiert: `@whiskeysockets/baileys`, `pino`,
`qrcode-terminal` und `sharp`.

### 3.3 Konfiguration anlegen

```bash
cp .env.example .env
chmod 600 .env
nano .env
```

Am einfachsten die Owner-Nummer über das Skript setzen – es normalisiert die
Schreibweise und schreibt sie nur in die lokale `.env`:

```bash
npm run setup:owner -- +4915112345678
```

Oder von Hand:

```env
OWNER_NUMBERS=4915112345678      # +49 151 12345678 wird genauso erkannt
BOT_NAME=SyrakBot
LOG_LEVEL=info
CHAT_MODE_DEFAULT=dm
```

Weitere sinnvolle Werte:

```env
# Das eigene Konto ist automatisch Owner (Standard: true)
OWNER_AUTO_SELF=true

# Eigene Nachrichten verarbeiten, damit du vom Handy aus steuern kannst
PROCESS_OWN_MESSAGES=true
EMIT_OWN_EVENTS=true
```

Für den KI-Chatmodus zusätzlich:

```env
AI_PROVIDER=openai
AI_API_KEY=sk-...
AI_MODEL=gpt-4o-mini
```

> **Sicherheit:** Die `.env` enthält Geheimnisse. Sie steht in `.gitignore`
> und darf niemals committet oder weitergegeben werden. `chmod 600` sorgt
> dafür, dass nur der Besitzer sie lesen kann.

### 3.3b Dasselbe WhatsApp-Konto auf dem Server betreiben (Multi-Device)

Das ist der wichtigste Punkt für deinen Fall: Der Bot läuft auf **deinem**
WhatsApp-Konto, aktuell lokal auf dem Chromebook. WhatsApp erlaubt bis zu
**vier verknüpfte Geräte** gleichzeitig – das Handy bleibt dabei normal
nutzbar. Der Bot auf dem VPS ist einfach ein weiteres verknüpftes Gerät.

**Wichtig: Es darf immer nur EINE Bot-Instanz mit derselben Session laufen.**
Zwei gleichzeitig führen zu `Disconnect 440 (conflict)` – und WhatsApp kann
die Verknüpfung des älteren Geräts lösen. Deshalb:

1. **Lokal stoppen:** auf dem Chromebook `Strg + C` bzw. `npm run pm2:stop`.
2. **Session übertragen** (empfohlen, kein neuer QR-Code nötig):

   ```bash
   # auf dem Chromebook:
   rsync -av --progress auth_info/ BENUTZER@DEINE.SERVER.IP:~/syrak-bot/auth_info/

   # Rechte auf dem Server einschränken:
   chmod -R 700 ~/syrak-bot/auth_info
   ```

   Alternative ohne Kopieren: auf dem Server `npm start` ausführen und den
   QR-Code mit **demselben** Handy scannen. Das ist ein zusätzliches
   verknüpftes Gerät; die alte lokale Session bleibt gültig, darf aber nicht
   parallel laufen.
3. **Auf dem Server starten:** `pm2 start ecosystem.config.js && pm2 save`.
4. **Prüfen:** im Chat `!ping` und `!server` senden.

Wenn du später wieder lokal testen willst: erst `pm2 stop syrak-bot` auf dem
Server, dann lokal starten. Der Instanz-Lock (`data/bot.lock`) verhindert
Doppelstarts nur **innerhalb** eines Rechners, nicht über zwei Rechner hinweg.

> **Ehrlich gesagt:** Ein 24/7-Betrieb ist erst dann erreicht, wenn der Bot auf
> einem dauerhaft laufenden Server mit `pm2 save` + `pm2 startup` läuft. Bis
> dahin läuft er nur so lange, wie dein Chromebook an und online ist.

### 3.4 Erster Start und QR-Code scannen

```bash
npm start
```

Im Terminal erscheint ein QR-Code. Auf dem Handy:
**WhatsApp → Einstellungen → Verknüpfte Geräte → Gerät verknüpfen → QR scannen.**

Nach erfolgreicher Verbindung erscheint `✅ Verbunden`. Mit `Strg + C` beenden –
die Session liegt jetzt in `auth_info/` und bleibt erhalten.

> **`auth_info/` ist ein Schlüssel zu deinem WhatsApp-Konto.** Veröffentliche
> dieses Verzeichnis nie und sichere es nicht in einem öffentlichen Repo.

### 3.5 Funktionstest vor dem Dauerbetrieb

```bash
npm run check     # Syntaxprüfung aller Dateien
npm test          # automatisierte Tests (Mock-Tests, kein echtes WhatsApp)
npm run commands  # listet alle geladenen Befehle (muss 32 sein)
```

Erwartete Ausgabe: `✅ Syntaxprüfung: 57 Dateien in Ordnung.`,
`# pass 200` und `Gesamt: 32 Befehle`.

> Die Tests laufen gegen einen Fake-Socket. Sie beweisen die Logik, **nicht**
> die echte WhatsApp-Verbindung. Den echten Test machst du mit `!ping` und
> `!server` im Chat.

---

## 4. Dauerbetrieb mit PM2

### 4.1 PM2 installieren

```bash
sudo npm install -g pm2
```

### 4.2 Bot starten

```bash
cd ~/syrak-bot
mkdir -p logs
pm2 start ecosystem.config.js
pm2 status
```

### 4.3 Logs ansehen

```bash
pm2 logs syrak-bot            # live
pm2 logs syrak-bot --lines 200
tail -f logs/error.log
```

### 4.4 Autostart nach Server-Neustart einrichten

```bash
pm2 startup systemd
# PM2 gibt einen Befehl mit "sudo env PATH=..." aus – diesen einmal ausführen
pm2 save
```

Test:

```bash
sudo reboot
# nach ~30 Sekunden wieder einloggen:
pm2 status        # syrak-bot muss "online" sein
```

### 4.5 Wichtige PM2-Befehle

| Aktion | Befehl |
|---|---|
| Status | `pm2 status` |
| Neustart | `pm2 restart syrak-bot` |
| Stoppen | `pm2 stop syrak-bot` |
| Logs | `pm2 logs syrak-bot` |
| Ressourcen | `pm2 monit` |
| Aus Autostart entfernen | `pm2 delete syrak-bot` |

> **`instances` muss 1 bleiben.** Eine WhatsApp-Session darf nur von genau
> einem Prozess gleichzeitig genutzt werden. Bei zwei Prozessen antwortet
> WhatsApp mit Disconnect-Code 440 (`connectionReplaced`) und beendet einen
> davon. Zusätzlich verhindert die Instanz-Sperre (`data/bot.lock`) einen
> versehentlichen Doppelstart.

---

## 5. Logrotation

PM2 schreibt unbegrenzt in `logs/`. Damit die Datei nicht die Platte füllt:

```bash
pm2 install pm2-logrotate
pm2 set pm2-logrotate:max_size 10M
pm2 set pm2-logrotate:retain 7
pm2 set pm2-logrotate:compress true
```

---

## 6. Firewall

Der Bot braucht **keine** eingehenden Ports – er verbindet sich ausgehend zu
WhatsApp. Also alles schließen außer SSH:

```bash
sudo ufw allow OpenSSH
sudo ufw enable
sudo ufw status
```

---

## 7. Updates einspielen

```bash
cd ~/syrak-bot
git pull
npm install --omit=dev
npm run check
npm test
pm2 restart syrak-bot
```

---

## 8. Fehlerbehebung

### QR-Code erscheint nicht

```bash
pm2 logs syrak-bot --lines 50
```

Zuerst prüfen, ob überhaupt eine QR-Zeile im Log steht:

- **`QR-Code erhalten (#1) …` ist da, aber keine Grafik:** `qrcode-terminal`
  fehlt. Auf dem Server `npm install` ausführen.
- **Keine QR-Zeile, nur `Socket erstellt – warte auf Verbindung/QR-Code …`:**
  Der Bot erreicht WhatsApp nicht. DNS prüfen:
  `getent hosts web.whatsapp.com` und `curl -I https://web.whatsapp.com`.
  Bei `EAI_AGAIN` ist der DNS-Server des Servers das Problem
  (`/etc/resolv.conf`, z. B. `1.1.1.1` eintragen).
- **`QR-Code konnte nicht angezeigt werden`:** Das Terminal kann keine
  Blockzeichen darstellen. Mit `LOG_LEVEL=debug` werden die Rohdaten geloggt.

Häufigste Ursache für eine veraltete Anmeldung: `auth_info/` enthält eine
abgelaufene Session. Der Bot archiviert sie bei `401`/`500` selbst nach
`auth_info.invalid-<Zeitstempel>` – es geht also nichts verloren. Manuell:

```bash
pm2 stop syrak-bot
mv auth_info auth_info.alt
pm2 start ecosystem.config.js
pm2 logs syrak-bot
```

> **Hinweis:** Der Bot löscht Sessions nie. Bei `loggedOut` (401) oder
> `badSession` (500) wird der Ordner nur umbenannt. Willst du die alten
> Archive loswerden, entferne sie bewusst selbst:
> `rm -rf auth_info.invalid-*`

### „Ein weiterer Client hat die Session übernommen“ (Code 440)

Es läuft mehr als eine Instanz. Prüfen:

```bash
pm2 list
ps aux | grep "node index.js"
```

Alle bis auf einen Prozess beenden. Die Instanz-Sperre greift nur innerhalb
desselben Dateisystems.

### Bot antwortet nicht mehr, Prozess läuft

```bash
pm2 logs syrak-bot --lines 100
pm2 restart syrak-bot
```

Bei wiederholten Reconnects: Internetverbindung des Servers prüfen
(`ping -c 3 1.1.1.1`).

### `sharp` lässt sich nicht installieren

```bash
sudo apt install -y build-essential python3
rm -rf node_modules
npm install --omit=dev
```

### Speicher läuft voll

```bash
pm2 monit
free -h
```

Bei mehr als 500 MB dauerhaft: `SYNC_FULL_HISTORY=false` setzen (Standard)
und `MEMORY_WARN_MB` beobachten. PM2 startet bei 600 MB automatisch neu.

---

## 9. Alternative ohne PM2: systemd

Falls PM2 nicht gewünscht ist:

```bash
sudo nano /etc/systemd/system/syrak-bot.service
```

```ini
[Unit]
Description=SyrakBot 3.0 WhatsApp Bot
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
User=syrak
WorkingDirectory=/home/syrak/syrak-bot
ExecStart=/usr/bin/node index.js
Restart=always
RestartSec=5
KillSignal=SIGTERM
TimeoutStopSec=15
Environment=NODE_ENV=production
StandardOutput=append:/home/syrak/syrak-bot/logs/out.log
StandardError=append:/home/syrak/syrak-bot/logs/error.log

[Install]
WantedBy=multi-user.target
```

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now syrak-bot
sudo systemctl status syrak-bot
journalctl -u syrak-bot -f
```

---

## 10. Was kostet das?

Preise recherchiert am 16.12.2026, **ohne Mehrwertsteuer**, ohne Gewähr –
Anbieter ändern Preise.

### Server

| Anbieter / Tarif | vCPU | RAM | SSD | Preis/Monat |
|---|---|---|---|---|
| Hetzner CX23 (Cost-Optimized) | 2 | 4 GB | 40 GB | **5,99 €** |
| Hetzner CX33 | 4 | 8 GB | 80 GB | 8,99 € |
| Hetzner CX43 | 8 | 16 GB | 160 GB | 16,49 € |
| Hetzner CAX11 (ARM) | 2 | 4 GB | 40 GB | 6,49 € |

Für SyrakBot genügt **CX23 mit 5,99 €/Monat**. Inklusive 20 TB Traffic.

### KI (optional)

Ohne KI-Anbieter entstehen **keine** Kosten – Chatmodus, `!summarize` und
`!write` bleiben dann einfach deaktiviert.

Mit `gpt-4o-mini` (Stand Dezember 2026):

- 0,15 USD pro 1 Mio. Eingabe-Tokens
- 0,60 USD pro 1 Mio. Ausgabe-Tokens

Eine typische Chat-Antwort (ca. 300 Eingabe- und 150 Ausgabe-Tokens) kostet
rund **0,00014 USD**. Bei 30 Antworten pro Tag und Chat sind das etwa
**0,13 USD/Monat** pro aktivem Chat. Realistisch: **1–3 USD/Monat**.

### Gesamtkosten

| Variante | Monatlich |
|---|---|
| Nur Bot, ohne KI | **ca. 6 €** |
| Bot + KI (normale Nutzung) | **ca. 7–9 €** |
| Bot + KI (intensive Nutzung) | ca. 10–13 € |

Alternative ohne Kosten: **Ollama** lokal auf demselben Server
(`AI_PROVIDER=ollama`). Dann braucht der Server aber mindestens 8 GB RAM
(CX33, 8,99 €/Monat) und die Antwortqualität ist kleinerer Modelle.

> Es wurde **nichts gebucht oder gekauft**. Diese Zahlen dienen nur der
> Planung.

---

## 11. Checkliste für echten 24/7-Betrieb

Diese Punkte solltest du auf deinem Server selbst durchspielen – nur so ist
„24/7“ belegt und nicht behauptet:

- [ ] `pm2 status` zeigt `online` und `↺ 0` (keine Neustarts)
- [ ] `sudo reboot` → nach dem Neustart ist der Bot ohne Eingabe wieder online
- [ ] `pm2 logs` zeigt keine wiederkehrenden Reconnect-Meldungen
- [ ] `!ping` antwortet nach 24 Stunden noch
- [ ] `!uptime` zeigt eine Laufzeit von über 24 Stunden
- [ ] `free -h` zeigt stabilen Speicherverbrauch
- [ ] `logs/error.log` enthält keine unbehandelten Ausnahmen
- [ ] Nach `pm2 restart syrak-bot` ist kein erneuter QR-Scan nötig
