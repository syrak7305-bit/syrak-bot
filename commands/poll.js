'use strict';

/**
 * !poll – erstellt eine WhatsApp-Umfrage.
 *
 *   !poll Frage? | Option 1 | Option 2 | Option 3
 *
 * Benötigt Gruppen-Admin-Rechte, damit nicht jeder den Chat flutet.
 */

const MAX_OPTIONS = 12;
const MAX_QUESTION = 255;
const MAX_OPTION = 100;

module.exports = {
  name: 'poll',
  aliases: ['umfrage', 'abstimmung'],
  description: 'Erstellt eine Umfrage mit mehreren Antwortoptionen.',
  usage: '!poll Frage? | Option 1 | Option 2',
  category: 'Gruppe',
  groupOnly: true,
  adminOnly: true,

  async execute(ctx) {
    const { argsText, prefix, reply, send, logger } = ctx;

    const raw = argsText.trim();
    if (!raw) {
      await reply(
        [
          `❓ Nutzung: *${prefix}poll Frage? | Option 1 | Option 2*`,
          '',
          `Beispiel: *${prefix}poll Pizza heute? | Ja | Nein | Egal*`,
        ].join('\n'),
      );
      return;
    }

    const parts = raw
      .split('|')
      .map((part) => part.trim())
      .filter(Boolean);

    if (parts.length < 3) {
      await reply(
        `⚠️ Bitte gib eine Frage und mindestens *zwei* Optionen an, getrennt durch *|*.\n\nBeispiel: *${prefix}poll Pizza? | Ja | Nein*`,
      );
      return;
    }

    const question = parts[0];
    const options = parts.slice(1);

    if (question.length > MAX_QUESTION) {
      await reply(`⚠️ Die Frage ist zu lang (max. ${MAX_QUESTION} Zeichen).`);
      return;
    }

    if (options.length > MAX_OPTIONS) {
      await reply(`⚠️ Maximal ${MAX_OPTIONS} Optionen sind erlaubt.`);
      return;
    }

    const tooLong = options.find((option) => option.length > MAX_OPTION);
    if (tooLong) {
      await reply(`⚠️ Eine Option ist zu lang (max. ${MAX_OPTION} Zeichen).`);
      return;
    }

    try {
      await send({
        poll: {
          name: question,
          values: options,
          selectableCount: 1,
        },
      });
    } catch (error) {
      logger.error({ err: error }, 'Umfrage konnte nicht erstellt werden');
      await reply('⚠️ Die Umfrage konnte nicht erstellt werden.');
    }
  },
};
