'use strict';

/**
 * !translate – übersetzt Text.
 *
 *   !translate <text>                 → nach Deutsch
 *   !translate en <text>              → nach Englisch
 *   !translate <text> (als Antwort)   → übersetzt die zitierte Nachricht
 *
 * Nutzt die MyMemory-API (kostenlos, kein Schlüssel). Wichtig: die
 * Quellsprache muss `Autodetect` sein – `auto` liefert HTTP 403.
 */

const API_URL = 'https://api.mymemory.translated.net/get';
const MAX_LENGTH = 500;
const TIMEOUT_MS = 10000;

const LANGUAGE_NAMES = {
  de: 'Deutsch',
  en: 'Englisch',
  fr: 'Französisch',
  es: 'Spanisch',
  it: 'Italienisch',
  pt: 'Portugiesisch',
  nl: 'Niederländisch',
  pl: 'Polnisch',
  ru: 'Russisch',
  tr: 'Türkisch',
  ar: 'Arabisch',
  zh: 'Chinesisch',
  ja: 'Japanisch',
  ko: 'Koreanisch',
  sv: 'Schwedisch',
  da: 'Dänisch',
  fi: 'Finnisch',
  cs: 'Tschechisch',
  el: 'Griechisch',
  hu: 'Ungarisch',
  ro: 'Rumänisch',
  uk: 'Ukrainisch',
};

const CODE_PATTERN = /^[a-z]{2}$/i;

/**
 * @param {string} url
 * @param {number} timeoutMs
 * @returns {Promise<object>}
 */
async function fetchJson(url, timeoutMs = TIMEOUT_MS) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }

    return await response.json();
  } finally {
    clearTimeout(timer);
  }
}

module.exports = {
  name: 'translate',
  aliases: ['übersetzen', 'uebersetzen', 'tr'],
  description: 'Übersetzt Text in eine andere Sprache.',
  usage: '!translate [sprache] <text>',
  category: 'Chat',

  async execute(ctx) {
    const { args, argsText, content, helpers, prefix, reply } = ctx;

    let target = 'de';
    let text = '';

    /* ---- Optionales Sprachkürzel am Anfang -------------------------- */
    if (args.length > 0 && CODE_PATTERN.test(args[0])) {
      target = args[0].toLowerCase();
      text = args.slice(1).join(' ').trim();
    } else {
      text = argsText.trim();
    }

    /* ---- Ohne Text: zitierte Nachricht nehmen ----------------------- */
    if (!text) {
      const quoted = helpers.getQuotedMessage ? helpers.getQuotedMessage(ctx.msg) : null;
      if (quoted) {
        text = helpers.extractText ? helpers.extractText(quoted) || '' : '';
      }
    }

    if (!text) {
      await reply(
        `❓ Nutzung: *${prefix}translate [sprache] <text>*\nBeispiel: *${prefix}translate en Hallo Welt*`,
      );
      return;
    }

    if (text.length > MAX_LENGTH) {
      await reply(`⚠️ Der Text ist zu lang (max. ${MAX_LENGTH} Zeichen).`);
      return;
    }

    const url =
      `${API_URL}?q=${encodeURIComponent(text)}` +
      `&langpair=${encodeURIComponent(`Autodetect|${target}`)}`;

    let data;
    try {
      data = await fetchJson(url);
    } catch (error) {
      ctx.logger.warn({ err: error }, 'Übersetzung fehlgeschlagen');
      await reply('⚠️ Der Übersetzungsdienst ist gerade nicht erreichbar. Bitte später erneut versuchen.');
      return;
    }

    const translated = data?.responseData?.translatedText;
    if (!translated || typeof translated !== 'string') {
      await reply('⚠️ Es konnte keine Übersetzung erstellt werden.');
      return;
    }

    const languageName = LANGUAGE_NAMES[target] || target.toUpperCase();

    await reply(
      [`🌍 *Übersetzung → ${languageName}*`, '', translated].join('\n'),
    );
  },
};
