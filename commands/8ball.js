'use strict';

/**
 * !8ball – die magische Kugel antwortet auf eine Ja/Nein-Frage.
 *
 *   !8ball Wird heute ein guter Tag?
 *
 * Wichtig: Die Antworten sind bewusst als Spaß formuliert. Die Kugel gibt
 * keine echten Vorhersagen, keine medizinischen, rechtlichen oder
 * finanziellen Ratschläge – das steht auch in der Antwort.
 */

const { randomInt } = require('node:crypto');

const ANSWERS = {
  yes: [
    'Ja – definitiv. ✅',
    'Ja, das sieht gut aus. 👍',
    'Auf jeden Fall!',
    'Die Zeichen stehen gut. 🌟',
    'Ja, aber nur wenn du es wirklich willst.',
  ],
  maybe: [
    'Vielleicht – frag später noch einmal.',
    'Schwer zu sagen. 🤔',
    'Die Antwort liegt bei dir.',
    'Kann sein, kann nicht sein.',
    'Ich sehe es noch nicht klar. 🌫️',
  ],
  no: [
    'Eher nein. ❌',
    'Sieht nicht danach aus.',
    'Nein – aber das ist nur eine Münze, kein Schicksal.',
    'Ich würde es nicht darauf anlegen.',
    'Zweifelhaft. 🤷',
  ],
};

const MAX_LENGTH = 300;

module.exports = {
  name: '8ball',
  aliases: ['magic8ball', 'kugel', 'orakel'],
  description: 'Beantwortet eine Ja/Nein-Frage scherzhaft.',
  usage: '!8ball <frage>',
  category: 'Spaß',

  async execute(ctx) {
    const { argsText, prefix, reply } = ctx;

    const question = argsText.trim();

    if (!question) {
      await reply(
        [
          `❓ Nutzung: *${prefix}8ball <frage>*`,
          '',
          `*Beispiel:* *${prefix}8ball Wird das ein guter Tag?*`,
        ].join('\n'),
      );
      return;
    }

    if (question.length > MAX_LENGTH) {
      await reply(`⚠️ Die Frage ist zu lang (max. ${MAX_LENGTH} Zeichen).`);
      return;
    }

    // Gewichtung: 45 % ja, 25 % vielleicht, 30 % nein.
    const roll = randomInt(100);
    const bucket = roll < 45 ? 'yes' : roll < 70 ? 'maybe' : 'no';
    const pool = ANSWERS[bucket];
    const answer = pool[randomInt(pool.length)];

    await reply(
      [
        '🎱 *Magische Kugel*',
        '',
        `❔ *Frage:* ${question}`,
        `💬 *Antwort:* ${answer}`,
        '',
        '_Nur zum Spaß – keine echte Vorhersage._',
      ].join('\n'),
    );
  },
};
