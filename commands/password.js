'use strict';

/**
 * !password – erzeugt ein zufälliges Passwort.
 *
 *   !password            → 20 Zeichen, alle Zeichengruppen
 *   !password 32         → 32 Zeichen
 *   !password 16 einfach → nur Buchstaben und Ziffern
 *
 * Nutzt `crypto.randomInt` (kryptografisch sicher) statt `Math.random`.
 * Das Passwort wird nirgends gespeichert oder geloggt.
 */

const { randomInt } = require('node:crypto');

const MIN_LENGTH = 8;
const MAX_LENGTH = 128;
const DEFAULT_LENGTH = 20;

const SETS = {
  lower: 'abcdefghijkmnopqrstuvwxyz', // ohne l (Verwechslung mit 1)
  upper: 'ABCDEFGHJKLMNPQRSTUVWXYZ', // ohne I und O
  digits: '23456789', // ohne 0 und 1
  symbols: '!@#$%&*+-=?._',
};

/**
 * Wählt ein zufälliges Zeichen aus einer Menge.
 *
 * @param {string} set
 * @returns {string}
 */
function pick(set) {
  return set[randomInt(set.length)];
}

/**
 * Mischt ein Array (Fisher-Yates) mit sicherem Zufall.
 *
 * @param {string[]} items
 * @returns {string[]}
 */
function shuffle(items) {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = randomInt(i + 1);
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/**
 * Erzeugt ein Passwort.
 *
 * @param {number} length
 * @param {boolean} withSymbols
 * @returns {string}
 */
function generatePassword(length, withSymbols) {
  const groups = withSymbols
    ? [SETS.lower, SETS.upper, SETS.digits, SETS.symbols]
    : [SETS.lower, SETS.upper, SETS.digits];

  const all = groups.join('');
  const chars = [];

  // Aus jeder Gruppe mindestens ein Zeichen → garantiert gemischt.
  for (const group of groups) {
    chars.push(pick(group));
  }

  while (chars.length < length) {
    chars.push(pick(all));
  }

  return shuffle(chars).slice(0, length).join('');
}

module.exports = {
  name: 'password',
  aliases: ['passwort', 'pw', 'genpass'],
  description: 'Erzeugt ein sicheres Zufallspasswort.',
  usage: '!password [länge] [einfach]',
  category: 'Tools',

  async execute(ctx) {
    const { args, prefix, reply } = ctx;

    const rawLength = String(args[0] || '').trim();
    let length = DEFAULT_LENGTH;

    if (rawLength) {
      if (!/^\d+$/.test(rawLength)) {
        await reply(
          [
            `❓ Nutzung: *${prefix}password [länge] [einfach]*`,
            '',
            '*Beispiele:*',
            `• *${prefix}password* → ${DEFAULT_LENGTH} Zeichen`,
            `• *${prefix}password 32*`,
            `• *${prefix}password 16 einfach* → ohne Sonderzeichen`,
          ].join('\n'),
        );
        return;
      }

      length = Number(rawLength);
    }

    if (length < MIN_LENGTH || length > MAX_LENGTH) {
      await reply(`⚠️ Die Länge muss zwischen ${MIN_LENGTH} und ${MAX_LENGTH} liegen.`);
      return;
    }

    const simple = String(args[1] || '').toLowerCase();
    const withSymbols = !['einfach', 'simple', 'ohne', 'nosymbols'].includes(simple);

    const password = generatePassword(length, withSymbols);

    await reply(
      [
        '🔑 *Neues Passwort*',
        '',
        `\`${password}\``,
        '',
        `_${length} Zeichen · ${withSymbols ? 'mit' : 'ohne'} Sonderzeichen_`,
        '_Nur du siehst diese Nachricht – der Bot speichert sie nicht._',
      ].join('\n'),
    );
  },
};
