'use strict';

/**
 * !aistatus – zeigt den Status des optionalen AI-Cores.
 *
 * Der Bot läuft vollständig ohne AI_API_KEY. Dieser Befehl macht transparent,
 * ob ein Provider konfiguriert ist und welche Funktionen davon abhängen.
 */

module.exports = {
  name: 'aistatus',
  aliases: ['ki-status', 'aistatus', 'ai-status'],
  description: 'Zeigt den Status des AI-Cores.',
  usage: '!aistatus',
  category: 'Intelligence',

  async execute(ctx) {
    const { intelligence, reply } = ctx;

    if (!intelligence) {
      await reply('⚠️ Syrak Intelligence ist nicht verfügbar.');
      return;
    }

    await reply(intelligence.formatAiStatus());
  },
};
