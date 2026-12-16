'use strict';

/**
 * ============================================================================
 *  PM2-Konfiguration für den 24/7-Betrieb von SyrakBot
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
      max_memory_restart: '600M',
      min_uptime: '20s',
      max_restarts: 100,
      restart_delay: 5000,
      exp_backoff_restart_delay: 2000,
      kill_timeout: 8000,
      listen_timeout: 10000,
      shutdown_with_message: true,

      /* ---- Logging ----------------------------------------------------- */
      time: true,
      merge_logs: true,
      error_file: './logs/error.log',
      out_file: './logs/out.log',

      /* ---- Umgebung ---------------------------------------------------- */
      env: {
        NODE_ENV: 'production',
        LOG_LEVEL: 'info',

        /* Diese Werte bei Bedarf anpassen oder in eine .env auslagern: */
        // BOT_NAME: 'SyrakBot',
        // BOT_PREFIX: '!',
        // OWNER_NUMBERS: '4915112345678',
        // ALLOWED_GROUPS: '',
        // COMMAND_COOLDOWN_MS: '3000',
        // TIME_ZONE: 'Europe/Berlin',
      },
    },
  ],
};
