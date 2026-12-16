'use strict';

/**
 * !summarize – fasst einen Text zusammen.
 *
 *   !summarize <text>
 *   !summarize (als Antwort auf eine Nachricht)
 *
 * Benötigt eine konfigurierte KI (AI_API_KEY + AI_MODEL).
 */

const MAX_INPUT = 6000;

module.exports = {
  name: 'summarize',
  aliases: ['zusammenfassen', 'summary'],
  description: 'Fasst einen Text in wenigen Sätzen zusammen.',
  usage: '!summarize <text>',
  category: 'Chat',

  async execute(ctx) {
    const { argsText, helpers, ai, prefix, reply, logger } = ctx;

    if (!ai.describe().configured) {
      await reply(
        `⚠️ Für *${prefix}summarize* wird eine KI benötigt. Trage \`AI_API_KEY\` und \`AI_MODEL\` in der \`.env\` ein.`,
      );
      return;
    }

    let text = argsText.trim();

    if (!text) {
      const quoted = helpers.getQuotedMessage ? helpers.getQuotedMessage(ctx.msg) : null;
      if (quoted) {
        text = helpers.extractText ? helpers.extractText(quoted) || '' : '';
      }
    }

    if (!text) {
      await reply(`❓ Nutzung: *${prefix}summarize <text>* – oder antworte auf eine Nachricht.`);
      return;
    }

    if (text.length > MAX_INPUT) {
      await reply(`⚠️ Der Text ist zu lang (max. ${MAX_INPUT} Zeichen).`);
      return;
    }

    const prompt = [
      'Fasse den folgenden Text in 3 bis 5 kurzen Sätzen auf Deutsch zusammen.',
      'Nenne nur die wichtigsten Kernaussagen. Erfinde nichts dazu.',
      '',
      '---',
      text,
      '---',
    ].join('\n');

    try {
      const summary = await ai.ask(prompt, { maxTokens: 400, temperature: 0.3 });
      await reply(['📝 *Zusammenfassung*', '', summary.trim()].join('\n'));
    } catch (error) {
      logger.warn({ err: error }, 'Zusammenfassung fehlgeschlagen');
      await reply('⚠️ Die Zusammenfassung ist fehlgeschlagen. Bitte später erneut versuchen.');
    }
  },
};
