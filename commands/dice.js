'use strict';

/**
 * !dice – würfelt.
 *
 *   !dice        → ein W6
 *   !dice 20     → ein W20
 *   !dice 2d6    → zwei W6, mit Einzelwerten und Summe
 *   !dice 3d8+2  → drei W8 plus Modifikator
 *
 * Nutzt `crypto.randomInt` – fairer als `Math.random`.
 * Grenzen: max. 20 Würfel, max. 1000 Seiten, Modifikator ±100.
 */

const { randomInt } = require('node:crypto');

const MAX_DICE = 20;
const MAX_SIDES = 1000;
const MAX_MODIFIER = 100;

/**
 * Zerlegt die Eingabe in Würfel, Seiten und Modifikator.
 *
 * @param {string} input
 * @returns {{count: number, sides: number, modifier: number}|null}
 */
function parseNotation(input) {
  const value = String(input || '').trim().toLowerCase().replace(/\s+/g, '');
  if (!value) return { count: 1, sides: 6, modifier: 0 };

  // 2d6+1 / d20 / 3w8-2 (w = deutsches "Würfel"-Kürzel)
  const match = value.match(/^(\d{0,2})[dw](\d{1,4})([+-]\d{1,3})?$/);
  if (match) {
    const count = match[1] ? Number(match[1]) : 1;
    const sides = Number(match[2]);
    const modifier = match[3] ? Number(match[3]) : 0;
    return { count, sides, modifier };
  }

  // Nur eine Zahl: ein Würfel mit dieser Seitenzahl
  if (/^\d{1,4}$/.test(value)) {
    return { count: 1, sides: Number(value), modifier: 0 };
  }

  return null;
}

module.exports = {
  name: 'dice',
  aliases: ['würfel', 'wuerfel', 'roll', 'w20', 'd6'],
  description: 'Würfelt einen oder mehrere Würfel (z. B. 2d6+1).',
  usage: '!dice [anzahl]d[seiten][+/-modifikator]',
  category: 'Spaß',

  async execute(ctx) {
    const { argsText, prefix, reply } = ctx;

    const parsed = parseNotation(argsText);

    if (!parsed) {
      await reply(
        [
          `❓ Nutzung: *${prefix}dice [anzahl]d[seiten]*`,
          '',
          '*Beispiele:*',
          `• *${prefix}dice* → ein W6`,
          `• *${prefix}dice 20* → ein W20`,
          `• *${prefix}dice 2d6* → zwei W6`,
          `• *${prefix}dice 3d8+2* → drei W8 plus 2`,
        ].join('\n'),
      );
      return;
    }

    const { count, sides, modifier } = parsed;

    if (count < 1 || count > MAX_DICE) {
      await reply(`⚠️ Bitte zwischen 1 und ${MAX_DICE} Würfel angeben.`);
      return;
    }

    if (sides < 2 || sides > MAX_SIDES) {
      await reply(`⚠️ Ein Würfel braucht 2 bis ${MAX_SIDES} Seiten.`);
      return;
    }

    if (Math.abs(modifier) > MAX_MODIFIER) {
      await reply(`⚠️ Der Modifikator darf höchstens ±${MAX_MODIFIER} sein.`);
      return;
    }

    const rolls = [];
    for (let i = 0; i < count; i += 1) {
      rolls.push(randomInt(1, sides + 1));
    }

    const sum = rolls.reduce((total, roll) => total + roll, 0);
    const total = sum + modifier;

    const lines = [`🎲 *Würfelwurf*`, ''];

    if (count === 1 && modifier === 0) {
      lines.push(`*${sides}-seitiger Würfel:* **${total}**`);
    } else {
      lines.push(`*Würfel:* ${count}d${sides}${modifier ? (modifier > 0 ? `+${modifier}` : modifier) : ''}`);
      lines.push(`*Einzelwürfe:* ${rolls.join(', ')}`);
      lines.push(`*Summe der Würfe:* ${sum}`);
      if (modifier !== 0) lines.push(`*Modifikator:* ${modifier > 0 ? '+' : ''}${modifier}`);
      lines.push(`*Ergebnis:* **${total}**`);
    }

    await reply(lines.join('\n'));
  },
};
