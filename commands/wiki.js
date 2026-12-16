'use strict';

/**
 * !wiki – Wikipedia-Zusammenfassung zu einem Begriff.
 *
 * Nutzung:
 *   !wiki Berlin
 *   !wiki -en Berlin        (englische Wikipedia)
 *
 * Die eigentliche API-Logik liegt in lib/wikipedia.js (native fetch,
 * kein Schlüssel, eigener User-Agent).
 */

const { lookup } = require('../lib/wikipedia');

const MAX_EXTRACT_LENGTH = 900;

module.exports = {
  name: 'wiki',
  aliases: ['wikipedia', 'pedia'],
  description: 'Sucht einen Begriff auf Wikipedia und fasst ihn zusammen.',
  usage: '!wiki [-sprache] <begriff>',
  category: 'Tools',

  async execute(ctx) {
    const { args, config, reply, send, logger } = ctx;

    const remaining = [...args];
    let lang = config.wikiLang || 'de';

    /* ---- Optionales Sprach-Flag, z. B. -en, -fr --------------------- */
    if (remaining[0] && /^-[a-z]{2,3}$/i.test(remaining[0])) {
      lang = remaining.shift().slice(1).toLowerCase();
    }

    const query = remaining.join(' ').trim();

    if (!query) {
      await reply(
        '📚 *Nutzung:* `!wiki <begriff>`\n' +
          'Beispiele: `!wiki Berlin`, `!wiki -en Albert Einstein`',
      );
      return;
    }

    let result;
    try {
      result = await lookup(query, { lang, maxLength: MAX_EXTRACT_LENGTH });
    } catch (error) {
      logger.error({ err: error, lang }, 'Wikipedia-Suche fehlgeschlagen');
      await reply('❌ Die Wikipedia-Suche ist momentan nicht erreichbar.');
      return;
    }

    if (!result) {
      await reply(`❓ Kein Wikipedia-Artikel zu *${query}* gefunden (Sprache: ${lang}).`);
      return;
    }

    const caption = [
      `📚 *${result.title}*`,
      result.description ? `_${result.description}_` : null,
      '',
      result.extract,
      '',
      `🔗 ${result.url}`,
      `_Quelle: Wikipedia (${String(lang).toUpperCase()})_`,
    ]
      .filter((line) => line !== null)
      .join('\n');

    /* ---- Mit Bild, wenn vorhanden; sonst reiner Text ----------------- */
    if (result.thumbnail) {
      try {
        const sent = await send({ image: { url: result.thumbnail }, caption });
        if (sent) return;
      } catch (error) {
        logger.warn({ err: error }, 'Bild konnte nicht gesendet werden – sende Text.');
      }
    }

    await reply(caption);
  },
};
