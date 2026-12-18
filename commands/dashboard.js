'use strict';

/**
 * !dashboard – Status des Control Centers (nur Owner).
 *
 * Zeigt Adresse, Port, Token-Quelle und Anzahl der Live-Verbindungen.
 * Das Token selbst wird **niemals** im Chat ausgegeben – es steht in der
 * `.env` (DASHBOARD_TOKEN) oder in `data/dashboard-token`.
 */

module.exports = {
  name: 'dashboard',
  aliases: ['controlcenter', 'cc'],
  description: 'Zeigt den Status des SyrakBot Control Centers (nur Owner).',
  usage: '!dashboard',
  category: 'Sonstiges',
  ownerOnly: true,

  async execute(ctx) {
    const { reply, dashboard, config } = ctx;

    const dashboardConfig = (config && config.dashboard) || {};

    if (!dashboard || typeof dashboard.getStatus !== 'function') {
      const enabled = dashboardConfig.enabled !== false;
      await reply(
        [
          '🖥️ *Syrak Control Center*',
          '',
          `*Status:* ${enabled ? 'aktiviert, aber nicht gestartet' : 'deaktiviert'}`,
          `*Host:* ${dashboardConfig.host || '127.0.0.1'}`,
          `*Port:* ${dashboardConfig.port || 3000}`,
          '',
          'Starte den Bot neu, damit das Dashboard verfügbar ist.',
        ].join('\n'),
      );
      return;
    }

    const status = dashboard.getStatus();

    if (!status.enabled) {
      await reply(
        [
          '🖥️ *Syrak Control Center*',
          '',
          '*Status:* deaktiviert',
          '',
          'Setze `DASHBOARD_ENABLED=true` in der `.env` und starte den Bot neu.',
        ].join('\n'),
      );
      return;
    }

    const tokenHint =
      status.tokenSource === 'env'
        ? 'aus `DASHBOARD_TOKEN` (`.env`)'
        : status.tokenSource === 'file'
          ? 'aus `data/dashboard-token`'
          : 'automatisch erzeugt (`data/dashboard-token`)';

    const lines = [
      '🖥️ *Syrak Control Center*',
      '',
      `*Status:* ${status.running ? 'läuft ✅' : 'gestartet ⏳'}`,
      `*Adresse:* ${status.url}`,
      `*Host:* ${status.host}`,
      `*Port:* ${status.port}`,
      `*Token:* ${status.tokenConfigured ? 'konfiguriert ✅' : 'nicht konfiguriert ⚠️'}`,
      `*Token-Quelle:* ${tokenHint}`,
      `*Live-Verbindungen:* ${status.clients}`,
      `*Aktualisierung:* alle ${status.streamIntervalMs} ms`,
      '',
      '🔒 Das Token wird hier aus Sicherheitsgründen nicht angezeigt.',
      'Öffne die Adresse im Browser und melde dich mit dem Token an.',
    ];

    await reply(lines.join('\n'));
  },
};
