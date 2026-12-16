'use strict';

/**
 * !about – kurze Vorstellung des Bots.
 */

module.exports = {
  name: 'about',
  aliases: ['über', 'ueber'],
  description: 'Stellt den Bot kurz vor.',
  usage: '!about',
  category: 'Allgemein',

  async execute(ctx) {
    const { config, prefix, reply } = ctx;

    const lines = [
      `🤖 *${config.botName}* ${config.version}`,
      '',
      'Ein modularer WhatsApp-Gruppenbot auf Basis von Baileys.',
      '',
      '*Was er kann:*',
      '• Gruppen moderieren (kick, promote, demote, tagall)',
      '• Informationen liefern (wetter, wiki, define, calculate)',
      '• Texte verarbeiten (translate, summarize, write)',
      '• Optionaler KI-Chatmodus',
      '• Erinnerungen, Umfragen, Regeln und Begrüßungen',
      '',
      `*Befehle:* ${prefix}menu`,
      `*Hilfe:* ${prefix}help`,
      config.repoUrl ? `*Quellcode:* ${config.repoUrl}` : null,
    ].filter(Boolean);

    await reply(lines.join('\n'));
  },
};
