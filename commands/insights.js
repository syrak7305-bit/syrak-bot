'use strict';

/**
 * !insights – Nutzungsanalyse (nur Metadaten, keine Nachrichteninhalte).
 *
 * Zeigt Nachrichten, Befehle, Fehlerquote, Top-Befehle, ungenutzte Befehle
 * und aktive Gruppen. Läuft lokal über lib/intelligence.js.
 */

module.exports = {
  name: 'insights',
  aliases: ['analyse', 'einblicke', 'nutzung'],
  description: 'Zeigt eine Nutzungsanalyse des Bots.',
  usage: '!insights',
  category: 'Intelligence',

  async execute(ctx) {
    const { intelligence, reply, isOwner, isAdmin, isGroup } = ctx;

    if (!intelligence) {
      await reply('⚠️ Syrak Intelligence ist nicht verfügbar.');
      return;
    }

    // In Gruppen nur für Admins, in DMs nur für den Owner.
    if (!isOwner && !(isGroup && isAdmin)) {
      await reply('⛔ Diese Analyse ist nur für Admins oder den Owner verfügbar.');
      return;
    }

    const data = intelligence.insights();
    await reply(intelligence.formatInsights(data));
  },
};
