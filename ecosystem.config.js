'use strict';

/**
 * ============================================================================
 *  PM2-Konfiguration für den 24/7-Betrieb von SyrakBot (3.2)
 * ============================================================================
 *
 *  Start:    pm2 start ecosystem.config.js
 *  Status:   pm2 status
 *  Logs:     pm2 logs syrak-bot
 *  Neustart: pm2 restart syrak-bot
 *  Stoppen:  pm2 stop syrak-bot
 *  Löschen:  pm2 delete syrak-bot
 *
 *  Autostart nach Server-Reboot:
 *    pm2 startup
 *    pm2 save
 *
 *  WICHTIG:
 *  - instances MUSS 1 bleiben! Eine WhatsApp-Session darf nur von genau
 *    einem Prozess gleichzeitig genutzt werden (sonst Disconnect 440).
 *  - exec_mode 'fork' ist für Baileys korrekt (kein Cluster-Modus).
 *  - `kill_timeout` muss größer sein als die Zeit, die `shutdown()` zum
 *    Wegschreiben des Stores braucht. Sonst gehen die letzten Änderungen
 *    (Erinnerungen, Einstellungen, Statistik) bei einem Neustart verloren.
 */

module.exports = {
  apps: [
    {
      name: 'syrak-bot',
      script: 'index.js',
      cwd: __dirname,

      /* ---- Prozessmodell ---------------------------------------------- */
      instances: 1,
      exec_mode: 'fork',

      /* ---- 24/7-Verhalten --------------------------------------------- */
      autorestart: true,
      watch: false,

      // Harte Obergrenze: wird sie erreicht, startet PM2 den Prozess neu.
      // Bewusst etwas über dem Heap-Limit, damit Node selbst noch aufräumen kann.
      max_memory_restart: '600M',
      node_args: '--max-old-space-size=512',

      // Schutz gegen Endlos-Neustartschleifen (z. B. kaputte Session):
      // erst nach 20 s Laufzeit gilt ein Start als "erfolgreich".
      min_uptime: '20s',
      max_restarts: 100,
      restart_delay: 5000,
      exp_backoff_restart_delay: 2000,

      // Dem Bot Zeit geben, den Store zu schreiben und den Socket zu schließen.
      kill_timeout: 15000,
      listen_timeout: 10000,
      shutdown_with_message: true,

      // Optional: nächtlicher Neustart, falls der Speicher langsam wächst.
      // (Auskommentiert lassen, wenn der Bot durchlaufen soll.)
      // cron_restart: '0 4 * * *',

      /* ---- Logging ----------------------------------------------------- */
      time: true,
      log_date_format: 'YYYY-MM-DD HH:mm:ss Z',
      merge_logs: true,
      error_file: './logs/error.log',
      out_file: './logs/out.log',

      /* ---- Umgebung ---------------------------------------------------- */
      // Alles Weitere gehört in die `.env` (wird von config.js selbst geladen
      // und darf NIEMALS eingecheckt werden). Hier stehen nur unkritische
      // Standardwerte, damit der Bot auch ohne `.env` startet.
      env: {
        NODE_ENV: 'production',
        LOG_LEVEL: 'info',
        TZ: 'Europe/Berlin',
      },
    },
  ],
};
