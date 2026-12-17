'use strict';

/**
 * !timestamp – rechnet zwischen Unix-Zeit und Datum um.
 *
 *   !timestamp              → aktuelle Zeit in mehreren Formaten
 *   !timestamp 1700000000   → Datum zu diesem Unix-Zeitstempel (Sekunden)
 *   !timestamp 1700000000000→ auch Millisekunden werden erkannt
 *   !timestamp 2024-01-31   → Unix-Zeitstempel zu diesem Datum (00:00 UTC)
 *
 * Alles lokal, keine Zeitzonen-API, keine externen Dienste.
 */

const { formatDate, formatTime } = require('../lib/format');

/**
 * Erkennt, ob die Zahl Sekunden oder Millisekunden sind.
 *
 * @param {number} value
 * @returns {number} Millisekunden
 */
function toMilliseconds(value) {
  return value > 1e12 ? value : value * 1000;
}

module.exports = {
  name: 'timestamp',
  aliases: ['ts', 'zeitstempel', 'unixtime'],
  description: 'Rechnet Unix-Zeitstempel in Datum um (und umgekehrt).',
  usage: '!timestamp [unix-zeitstempel | datum]',
  category: 'Tools',

  async execute(ctx) {
    const { argsText, prefix, reply } = ctx;

    const input = argsText.trim();

    /* ---- ohne Argument: jetzt ---------------------------------------- */
    if (!input) {
      const now = Date.now();

      await reply(
        [
          '🕒 *Aktuelle Zeit*',
          '',
          `📅 *Datum:* ${formatDate(now)}`,
          `🕓 *Uhrzeit:* ${formatTime(now)}`,
          `🔢 *Unix (Sekunden):* ${Math.floor(now / 1000)}`,
          `🔢 *Unix (Millisekunden):* ${now}`,
          `🌐 *ISO 8601:* ${new Date(now).toISOString()}`,
          '',
          `_Umrechnen: *${prefix}timestamp 1700000000* oder *${prefix}timestamp 2024-01-31*_`,
        ].join('\n'),
      );
      return;
    }

    /* ---- Zahl: Unix-Zeitstempel -------------------------------------- */
    if (/^\d{9,13}$/.test(input)) {
      const ms = toMilliseconds(Number(input));
      const date = new Date(ms);

      if (Number.isNaN(date.getTime())) {
        await reply('⚠️ Dieser Zeitstempel ist ungültig.');
        return;
      }

      await reply(
        [
          '🕒 *Zeitstempel → Datum*',
          '',
          `📅 *Datum:* ${formatDate(ms)}`,
          `🕓 *Uhrzeit:* ${formatTime(ms)}`,
          `🌐 *ISO 8601:* ${date.toISOString()}`,
          `📆 *Wochentag:* ${date.toLocaleDateString('de-DE', { weekday: 'long' })}`,
        ].join('\n'),
      );
      return;
    }

    /* ---- Datum: → Unix ---------------------------------------------- */
    // Erwartet JJJJ-MM-TT, optional mit HH:MM (UTC).
    const match = input.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?$/);

    if (!match) {
      await reply(
        [
          `❓ Das Format kenne ich nicht: *${input}*`,
          '',
          `*Nutzung:* *${prefix}timestamp [unix-zeitstempel | JJJJ-MM-TT]*`,
          '',
          '*Beispiele:*',
          `• *${prefix}timestamp*`,
          `• *${prefix}timestamp 1700000000*`,
          `• *${prefix}timestamp 2024-01-31*`,
          `• *${prefix}timestamp 2024-01-31 14:30*`,
        ].join('\n'),
      );
      return;
    }

    const [, year, month, day, hour = '00', minute = '00'] = match;
    const date = new Date(
      Date.UTC(Number(year), Number(month) - 1, Number(day), Number(hour), Number(minute), 0),
    );

    if (Number.isNaN(date.getTime())) {
      await reply('⚠️ Dieses Datum ist ungültig.');
      return;
    }

    // Rückprüfung: 2024-02-31 würde sonst still zum 02.03. werden.
    if (date.getUTCMonth() !== Number(month) - 1 || date.getUTCDate() !== Number(day)) {
      await reply(`⚠️ Das Datum *${input}* existiert nicht.`);
      return;
    }

    const ms = date.getTime();

    await reply(
      [
        '🕒 *Datum → Zeitstempel*',
        '',
        `📅 *Eingabe:* ${input} (UTC)`,
        `🔢 *Unix (Sekunden):* ${Math.floor(ms / 1000)}`,
        `🔢 *Unix (Millisekunden):* ${ms}`,
        `🌐 *ISO 8601:* ${date.toISOString()}`,
      ].join('\n'),
    );
  },
};
