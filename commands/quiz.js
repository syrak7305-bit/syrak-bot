'use strict';

/**
 * !quiz – Quizfragen aus der lokalen Fragenbank.
 *
 *   !quiz        → startet eine neue Frage
 *   !quiz 2      → antwortet mit Option 2
 *
 * Läuft vollständig ohne KI. XP werden nur für spielerische Aktivität
 * vergeben (kein Echtgeld, kein Glücksspiel).
 */

module.exports = {
  name: 'quiz',
  aliases: ['quizfrage'],
  description: 'Spielt ein Quiz mit lokalen Fragen.',
  usage: '!quiz [antwortnummer]',
  category: 'Game Center',

  async execute(ctx) {
    const { chatId, sender, args, gamecenter, prefix, reply } = ctx;

    if (!gamecenter) {
      await reply('⚠️ Das Game Center ist nicht verfügbar.');
      return;
    }

    const answerArg = args[0];

    /* ---- Antwort abgeben -------------------------------------------- */
    if (answerArg && /^\d+$/.test(answerArg)) {
      const result = gamecenter.answerQuiz({ chatId, userId: sender, answerIndex: Number(answerArg) - 1 });
      if (!result.ok) {
        await reply(`⚠️ ${result.error}`);
        return;
      }

      const lines = [
        result.correct ? '✅ *Richtig!*' : '❌ *Leider falsch.*',
        '',
        `Richtige Antwort: *${result.correctAnswer}*`,
        `+${result.xp} XP`,
      ];
      if (result.unlocked && result.unlocked.length > 0) {
        lines.push('', `🏅 Neue Erfolge: ${result.unlocked.map((a) => a.title).join(', ')}`);
      }
      await reply(lines.join('\n'));
      return;
    }

    /* ---- Neue Frage -------------------------------------------------- */
    const started = gamecenter.startQuiz({ chatId, userId: sender, mode: 'quiz' });
    if (!started.ok) {
      const session = started.session;
      const lines = [`⚠️ ${started.error}`];
      if (session?.question) {
        lines.push('', `*${session.question.q}*`);
        session.question.options.forEach((option, index) => lines.push(`${index + 1}. ${option}`));
        lines.push('', `Antworten: *${prefix}quiz <nummer>*`);
      }
      await reply(lines.join('\n'));
      return;
    }

    const { question } = started.session;
    const lines = ['🧠 *Quiz*', '', `*${question.q}*`, ''];
    question.options.forEach((option, index) => lines.push(`${index + 1}. ${option}`));
    lines.push('', `Antworten: *${prefix}quiz <nummer>* (2 Minuten)`);
    await reply(lines.join('\n'));
  },
};
