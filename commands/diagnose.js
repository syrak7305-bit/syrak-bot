'use strict';

/**
 * !diagnose – automatische Fehlerdiagnose des Systems.
 *
 * Prüft Präfix, Bot-Name, Store, AI-Konfiguration, Dashboard, Module,
 * WhatsApp-Verbindung, Speicher und Befehlsregister. Funktioniert ohne
 * AI_API_KEY und ohne laufende Verbindung.
 */

module.exports = {
  name: 'diagnose',
  aliases: ['diag', 'check', 'prüfung'],
  description: 'Prüft die wichtigsten Systemkomponenten.',
  usage: '!diagnose',
  category: 'Intelligence',
  ownerOnly: true,

  async execute(ctx) {
    const { intelligence, reply } = ctx;

    if (!intelligence) {
      await reply('⚠️ Syrak Intelligence ist nicht verfügbar.');
      return;
    }

    const result = intelligence.diagnose();
    await reply(intelligence.formatDiagnose(result));
  },
};
