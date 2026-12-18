# SyrakBot – Erweiterungsmodule

Module erweitern SyrakBot, ohne den Kern zu verändern. Sie liegen als
JavaScript-Dateien in diesem Ordner (`modules/*.js`). Dateien, die mit `_`
beginnen, werden **nicht** automatisch geladen (z. B. `_template.js`).

## Aufbau eines Moduls

Jede Moduldatei exportiert ein Objekt mit folgendem Aufbau:

```js
module.exports = {
  id: 'mein-modul',          // Pflicht: [a-z0-9_-], 2–40 Zeichen, eindeutig
  name: 'Mein Modul',        // Pflicht: Anzeigename
  version: '1.0.0',          // Pflicht: SemVer (x.y.z)
  description: 'Kurzbeschreibung',
  dependencies: [],          // optional: IDs anderer Module
  apiVersion: 1,             // Schnittstellenversion (aktuell 1)
  setup(api) {
    // Wird beim Start aufgerufen. Hier Befehle registrieren oder Hooks setzen.
    api.registerCommand({
      name: 'meinbefehl',
      aliases: ['mb'],
      description: 'Beispielbefehl',
      usage: '!meinbefehl',
      category: 'Modul',
      execute(ctx) {
        ctx.reply('Hallo aus dem Modul!');
      },
    });

    api.on('message', (payload) => {
      // optionaler Hook – läuft isoliert, Fehler brechen den Bot nicht ab
    });
  },
  stop() {
    // optional: Aufräumen beim Herunterfahren
  },
};
```

## Die `api`-Schnittstelle

| Feld / Methode | Beschreibung |
| --- | --- |
| `api.apiVersion` | Schnittstellenversion (aktuell `1`) |
| `api.moduleId` | ID des eigenen Moduls |
| `api.config` | Bot-Konfiguration (nur lesen) |
| `api.logger` | Logger des Bots |
| `api.store` | Persistenter Store (`getMeta`/`setMeta` …) |
| `api.services` | Interne Dienste (`automations`, `groups`, `gamecenter`, `reminders`, `telemetry`, `ai`) |
| `api.registerCommand(command)` | Registriert einen Befehl (`name` + `execute(ctx)` sind Pflicht) |
| `api.on(event, handler)` | Registriert einen Hook für ein Ereignis |

## Sicherheitshinweis

Node.js bietet keine echte Sandbox. Module laufen im selben Prozess wie der
Bot und haben vollen Zugriff. Lade daher **nur Module, die du selbst geschrieben
oder geprüft hast**. Fehlerhafte Module werden isoliert (Status `error`), der
Start des Bots wird dadurch nicht abgebrochen.

## Verwaltung

- `!modules` – Übersicht aller Module und ihres Status
- `!modules reload <id>` – Modul kontrolliert neu laden (Owner)
- `!modules enable <id>` / `!modules disable <id>` – Modul ein-/ausschalten (Owner)
- Dashboard → System Manager – Module einsehen, umschalten, neu laden
