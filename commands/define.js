'use strict';

/**
 * !define – schlägt ein Wort/einen Begriff nach.
 *
 *   !define Photosynthese
 *   !define -en algorithm
 *
 * Nutzt die Wikipedia-API über lib/wikipedia.js (kein Schlüssel nötig).
 */

const { lookup } = require('../lib/wikipedia');

module.exports = {
  name: 'define',
  aliases: ['definiere', 'bedeutung', 'erkläre', 'erklaere'],
  description: 'Erklärt einen Begriff über Wikipedia.',
  usage: '!define <begriff>',
  category: 'Tools',

  async execute(ctx) {
    const { args, argsText, config, prefix, reply, logger } = ctx;

    let lang = config.wikiLang || 'de';
    let query = argsText.trim();

    /* ---- Optionales Sprachflag -en / -de ---------------------------- */
    if (args.length > 0 && /^-[a-z]{2}$/i.test(args[0])) {
      lang = args[0].slice(1).toLowerCase();
      query = args.slice(1).join(' ').trim();
    }

    if (!query) {
      await reply(`❓ Nutzung: *${prefix}define <begriff>*\nBeispiel: *${prefix}define Photosynthese*`);
      return;
    }

    let result;
    try {
      result = await lookup(query, { lang, maxLength: 900 });
    } catch (error) {
      logger.warn({ err: error, query }, 'Wikipedia-Lookup fehlgeschlagen');
      await reply('⚠️ Wikipedia ist gerade nicht erreichbar. Bitte später erneut versuchen.');
      return;
    }

    if (!result) {
      await reply(
        `❓ Zu *${query}* wurde kein passender Artikel gefunden.\nVersuche einen anderen Suchbegriff.`,
      );
      return;
    }

    const lines = [`📖 *${result.title}*`];

    if (result.description) {
      lines.push('', `_${result.description}_`);
    }

    if (result.extract) {
      lines.push('', result.extract);
    }

    if (result.url) {
      lines.push('', `🔗 ${result.url}`);
    }

    await reply(lines.join('\n'));
  },
};
