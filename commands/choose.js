'use strict';

/**
 * !choose – wählt zufällig aus mehreren Optionen.
 *
 *   !choose Pizza | Sushi | Burger
 *   !choose Kopf oder Zahl
 *
 * Nutzt crypto.randomInt (unvoreingenommen) statt Math.random.
 */

const { randomInt } = require('node:crypto');

const MAX_OPTIONS = 20;
const MAX_LENGTH = 200;

/**
 * Zerlegt die Eingabe in Optionen.
 *
 * @param {string} input
 * @returns {string[]}
 */
function splitOptions(input) {
  const trimmed = input.trim();
  if (!trimmed) return [];

  // 1. Priorität: explizite Trennung mit |
  if (trimmed.includes('|')) {
    return trimmed
      .split('|')
      .map((part) => part.trim())
      .filter(Boolean);
  }

  // 2. "oder" als Trenner
  if (/\s+oder\s+/i.test(trimmed)) {
    return trimmed
      .split(/\s+oder\s+/i)
      .map((part) => part.trim())
      .filter(Boolean);
  }

  // 3. Komma als Trenner
  if (trimmed.includes(',')) {
    return trimmed
      .split(',')
      .map((part) => part.trim())
      .filter(Boolean);
  }

  // 4. Leerzeichen-getrennte Wörter (nur wenn mehrere)
  const words = trimmed.split(/\s+/).filter(Boolean);
  return words.length > 1 ? words : [trimmed];
}

module.exports = {
  name: 'choose',
  aliases: ['wähle', 'waehle', 'entscheide', 'zufall'],
  description: 'Wählt zufällig aus mehreren Optionen.',
  usage: '!choose <option1> | <option2>',
  category: 'Tools',

  async execute(ctx) {
    const { argsText, prefix, reply } = ctx;

    const input = argsText.trim();

    if (!input) {
      await reply(
        [
          `❓ Nutzung: *${prefix}choose <option1> | <option2>*`,
          '',
          `*Beispiele:*`,
          `• *${prefix}choose Pizza | Sushi | Burger*`,
          `• *${prefix}choose Kopf oder Zahl*`,
        ].join('\n'),
      );
      return;
    }

    if (input.length > MAX_LENGTH) {
      await reply(`⚠️ Die Eingabe ist zu lang (max. ${MAX_LENGTH} Zeichen).`);
      return;
    }

    const options = splitOptions(input);

    if (options.length < 2) {
      await reply(
        `⚠️ Ich brauche mindestens *zwei* Optionen.\nBeispiel: *${prefix}choose Pizza | Sushi*`,
      );
      return;
    }

    if (options.length > MAX_OPTIONS) {
      await reply(`⚠️ Maximal ${MAX_OPTIONS} Optionen sind erlaubt.`);
      return;
    }

    const winner = options[randomInt(options.length)];

    await reply(
      [`🎲 *Entscheidung*`, '', `Ich wähle: *${winner}*`, '', `_Aus ${options.length} Optionen._`].join('\n'),
    );
  },
};
