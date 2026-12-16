'use strict';

/**
 * !support – wie man Hilfe oder Kontakt zum Betreiber bekommt.
 */

module.exports = {
  name: 'support',
  aliases: ['hilfe2', 'kontakt', 'contact', 'kontakte'],
  description: 'Zeigt Support- und Kontaktmöglichkeiten.',
  usage: '!support',
  category: 'Allgemein',

  async execute(ctx) {
    const { config, prefix, reply } = ctx;

    const lines = [
      '🆘 *Support*',
      '',
      `• Befehlsübersicht: *${prefix}help*`,
      `• Kurzmenü: *${prefix}menu*`,
      `• Bot-Infos: *${prefix}info*`,
      config.supportContact ? `• Kontakt: ${config.supportContact}` : null,
      config.repoUrl ? `• Fehler melden: ${config.repoUrl}/issues` : null,
      '',
      'Bitte beschreibe bei Problemen kurz:',
      '1. Welcher Befehl benutzt wurde',
      '2. Was passiert ist',
      '3. Was erwartet wurde',
    ].filter(Boolean);

    await reply(lines.join('\n'));
  },
};
