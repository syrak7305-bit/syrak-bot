'use strict';

/**
 * !coinflip – wirft eine Münze.
 *
 *   !coinflip          → Kopf oder Zahl
 *   !coinflip 5        → fünf Würfe
 *   !coinflip Kopf     → eigene Ansage prüfen (Gewinn/Verlust)
 *
 * `crypto.randomInt` sorgt für einen fairen 50/50-Wurf.
 */

const { randomInt } = require('node:crypto');

const MAX_ROUNDS = 20;

const HEADS = ['kopf', 'head', 'heads', 'k'];
const TAILS = ['zahl', 'tail', 'tails', 'z', 'münze', 'muenze'];

module.exports = {
  name: 'coinflip',
  aliases: ['münze', 'muenze', 'coin', 'kopfoderzahl'],
  description: 'Wirft eine Münze (Kopf oder Zahl).',
  usage: '!coinflip [anzahl | kopf | zahl]',
  category: 'Spaß',

  async execute(ctx) {
    const { args, argsText, prefix, reply } = ctx;

    const input = argsText.trim().toLowerCase();

    /* ---- Ansage prüfen: !coinflip kopf ------------------------------ */
    if (input && (HEADS.includes(input) || TAILS.includes(input))) {
      const guess = HEADS.includes(input) ? 'Kopf' : 'Zahl';
      const result = randomInt(2) === 0 ? 'Kopf' : 'Zahl';
      const won = guess === result;

      await reply(
        [
          `🪙 *Münzwurf*`,
          '',
          `Deine Ansage: *${guess}*`,
          `Ergebnis: *${result}*`,
          '',
          won ? '✅ Gewonnen!' : '❌ Verloren – nächstes Mal!',
        ].join('\n'),
      );
      return;
    }

    /* ---- Mehrere Würfe: !coinflip 5 --------------------------------- */
    if (input && /^\d+$/.test(input)) {
      const rounds = Number(input);

      if (rounds < 1 || rounds > MAX_ROUNDS) {
        await reply(`⚠️ Bitte zwischen 1 und ${MAX_ROUNDS} Würfe angeben.`);
        return;
      }

      let heads = 0;
      const results = [];

      for (let i = 0; i < rounds; i += 1) {
        const isHeads = randomInt(2) === 0;
        if (isHeads) heads += 1;
        results.push(isHeads ? 'K' : 'Z');
      }

      await reply(
        [
          `🪙 *${rounds} Münzwürfe*`,
          '',
          `*Würfe:* ${results.join(' ')}`,
          `*Kopf:* ${heads} · *Zahl:* ${rounds - heads}`,
        ].join('\n'),
      );
      return;
    }

    if (input) {
      await reply(
        [
          `❓ Nutzung: *${prefix}coinflip [anzahl | kopf | zahl]*`,
          '',
          '*Beispiele:*',
          `• *${prefix}coinflip*`,
          `• *${prefix}coinflip 5*`,
          `• *${prefix}coinflip kopf*`,
        ].join('\n'),
      );
      return;
    }

    /* ---- Ein Wurf --------------------------------------------------- */
    const result = randomInt(2) === 0 ? 'Kopf' : 'Zahl';
    await reply(`🪙 *${result}!*`);
  },
};
