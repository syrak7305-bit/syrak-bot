'use strict';

/**
 * !wiki – Wikipedia-Zusammenfassung zu einem Begriff.
 *
 * Nutzung:
 *   !wiki Berlin
 *   !wiki -en Berlin        (englische Wikipedia)
 */

const axios = require('axios');

const HTTP_HEADERS = {
  'User-Agent': 'SyrakBot/2.0 (WhatsApp-Bot; +https://github.com/syrak7305-bit/syrak-bot)',
  Accept: 'application/json',
};

const MAX_EXTRACT_LENGTH = 900;

/**
 * Sucht den passendsten Artikelnamen.
 * @param {string} lang
 * @param {string} query
 * @returns {Promise<string|null>}
 */
async function searchTitle(lang, query) {
  const { data } = await axios.get(`https://${lang}.wikipedia.org/w/api.php`, {
    params: {
      action: 'query',
      list: 'search',
      srsearch: query,
      srlimit: 1,
      srprop: 'snippet',
      format: 'json',
      formatversion: 2,
    },
    headers: HTTP_HEADERS,
    timeout: 10_000,
  });

  return data?.query?.search?.[0]?.title || null;
}

/**
 * REST-Zusammenfassung laden.
 * @param {string} lang
 * @param {string} title
 * @returns {Promise<object|null>}
 */
async function fetchSummary(lang, title) {
  const { data } = await axios.get(
    `https://${lang}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title)}`,
    { headers: HTTP_HEADERS, timeout: 10_000 },
  );
  return data || null;
}

/**
 * Fallback über die Action-API (falls REST nicht verfügbar ist).
 * @param {string} lang
 * @param {string} title
 * @returns {Promise<string>}
 */
async function fetchExtract(lang, title) {
  const { data } = await axios.get(`https://${lang}.wikipedia.org/w/api.php`, {
    params: {
      action: 'query',
      prop: 'extracts',
      exintro: 1,
      explaintext: 1,
      redirects: 1,
      titles: title,
      format: 'json',
      formatversion: 2,
    },
    headers: HTTP_HEADERS,
    timeout: 10_000,
  });

  const page = data?.query?.pages?.[0];
  return page?.extract || '';
}

/**
 * Kürzt Text an der letzten Wortgrenze.
 * @param {string} text
 * @param {number} max
 * @returns {string}
 */
function truncate(text, max) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  if (clean.length <= max) return clean;

  const cut = clean.slice(0, max);
  const lastSpace = cut.lastIndexOf(' ');
  return `${cut.slice(0, lastSpace > max * 0.6 ? lastSpace : max).trim()} …`;
}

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

    // Optionales Sprach-Flag, z. B. -en, -fr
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

    let title;
    try {
      title = await searchTitle(lang, query);
    } catch (error) {
      logger.error({ err: error, lang }, 'Wikipedia-Suche fehlgeschlagen');
      await reply('❌ Die Wikipedia-Suche ist momentan nicht erreichbar.');
      return;
    }

    if (!title) {
      await reply(`❓ Kein Wikipedia-Artikel zu *${query}* gefunden (Sprache: ${lang}).`);
      return;
    }

    let summary = null;
    try {
      summary = await fetchSummary(lang, title);
    } catch (error) {
      logger.warn({ err: error, title }, 'REST-Summary fehlgeschlagen – nutze Fallback');
    }

    let extract = summary?.extract || '';
    if (!extract) {
      try {
        extract = await fetchExtract(lang, title);
      } catch (error) {
        logger.error({ err: error, title }, 'Wikipedia-Extract fehlgeschlagen');
      }
    }

    if (!extract) {
      await reply(`❌ Zu *${title}* konnte kein Text geladen werden.`);
      return;
    }

    const pageUrl =
      summary?.content_urls?.desktop?.page ||
      `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(title.replace(/ /g, '_'))}`;

    const caption = [
      `📚 *${summary?.title || title}*`,
      summary?.description ? `_${summary.description}_` : null,
      '',
      truncate(extract, MAX_EXTRACT_LENGTH),
      '',
      `🔗 ${pageUrl}`,
      `_Quelle: Wikipedia (${lang.toUpperCase()})_`,
    ]
      .filter((line) => line !== null)
      .join('\n');

    const thumbnail = summary?.thumbnail?.source;

    if (thumbnail) {
      const sent = await send({ image: { url: thumbnail }, caption });
      if (sent) return;
    }

    await reply(caption);
  },
};
