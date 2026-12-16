'use strict';

/**
 * !write – formuliert einen Text nach Wunsch.
 *
 *   !write eine freundliche Absage für ein Meeting
 *   !write --kurz eine Entschuldigung
 *
 * Benötigt eine konfigurierte KI (AI_API_KEY + AI_MODEL).
 */

const MAX_REQUEST = 1000;

module.exports = {
  name: 'write',
  aliases: ['schreiben', 'formuliere', 'text'],
  description: 'Formuliert einen Text nach einer Vorgabe.',
  usage: '!write <auftrag>',
  category: 'Chat',

  async execute(ctx) {
    const { argsText, ai, prefix, reply, logger } = ctx;

    if (!ai.describe().configured) {
      await reply(
        `⚠️ Für *${prefix}write* wird eine KI benötigt. Trage \`AI_API_KEY\` und \`AI_MODEL\` in der \`.env\` ein.`,
      );
      return;
    }

    let request = argsText.trim();
    if (!request) {
      await reply(
        `❓ Nutzung: *${prefix}write <auftrag>*\nBeispiel: *${prefix}write eine kurze Entschuldigung für eine Verspätung*`,
      );
      return;
    }

    if (request.length > MAX_REQUEST) {
      await reply(`⚠️ Der Auftrag ist zu lang (max. ${MAX_REQUEST} Zeichen).`);
      return;
    }

    /* ---- Option: --kurz / --lang ----------------------------------- */
    let styleHint = 'Halte dich kurz und klar.';
    if (/--kurz\b/i.test(request)) {
      request = request.replace(/--kurz\b/i, '').trim();
      styleHint = 'Fasse dich sehr kurz (2–3 Sätze).';
    } else if (/--lang\b/i.test(request)) {
      request = request.replace(/--lang\b/i, '').trim();
      styleHint = 'Schreibe etwas ausführlicher (ca. 150 Wörter).';
    }

    const prompt = [
      'Du formulierst einen Text auf Deutsch.',
      'Gib nur den fertigen Text zurück, ohne Erklärung und ohne Anführungszeichen.',
      styleHint,
      '',
      `Auftrag: ${request}`,
    ].join('\n');

    try {
      const text = await ai.ask(prompt, { maxTokens: 700, temperature: 0.7 });
      await reply(['✍️ *Text*', '', text.trim()].join('\n'));
    } catch (error) {
      logger.warn({ err: error }, 'Textformulierung fehlgeschlagen');
      await reply('⚠️ Die Textformulierung ist fehlgeschlagen. Bitte später erneut versuchen.');
    }
  },
};
