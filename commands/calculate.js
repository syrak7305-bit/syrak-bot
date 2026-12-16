'use strict';

/**
 * !calculate – rechnet einen mathematischen Ausdruck aus.
 *
 *   !calculate 2+3*4
 *   !calc sqrt(16)+2^3
 *
 * Nutzt den eigenen Parser aus lib/math.js – kein `eval`, damit keine
 * beliebigen Code-Schnipsel ausgeführt werden können.
 */

const { evaluate, formatResult, MathError } = require('../lib/math');

module.exports = {
  name: 'calculate',
  aliases: ['calc', 'rechne', 'rechnen', 'math'],
  description: 'Berechnet einen mathematischen Ausdruck.',
  usage: '!calculate <ausdruck>',
  category: 'Tools',

  async execute(ctx) {
    const { argsText, prefix, reply } = ctx;

    const expression = argsText.trim();

    if (!expression) {
      await reply(
        [
          `❓ Nutzung: *${prefix}calculate <ausdruck>*`,
          '',
          '*Beispiele:*',
          `• *${prefix}calc 2+3*4*`,
          `• *${prefix}calc sqrt(16)+2^3*`,
          `• *${prefix}calc max(3, 7, 5)*`,
          `• *${prefix}calc 10/4*`,
        ].join('\n'),
      );
      return;
    }

    let value;
    try {
      value = evaluate(expression);
    } catch (error) {
      if (error instanceof MathError) {
        await reply(`⚠️ ${error.message}`);
        return;
      }
      ctx.logger.warn({ err: error }, 'Rechenfehler');
      await reply('⚠️ Der Ausdruck konnte nicht berechnet werden.');
      return;
    }

    if (!Number.isFinite(value)) {
      await reply('⚠️ Das Ergebnis ist keine endliche Zahl.');
      return;
    }

    await reply(
      [`🧮 *Ergebnis*`, '', `${expression} = *${formatResult(value)}*`].join('\n'),
    );
  },
};
