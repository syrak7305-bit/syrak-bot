'use strict';

/**
 * !trivia – Wissensfragen im Trivia-Modus.
 *
 *   !trivia      → startet eine neue Trivia-Frage
 *   !trivia 3    → antwortet mit Option 3
 *
 * Nutzt dieselbe lokale Fragenbank wie !quiz, aber mit eigenem Modus und
 * eigener Kennzeichnung. Kein KI-Zugriff nötig.
 */

module.exports = {
  name: 'trivia',
  aliases: ['wissensfrage', 'triviafrage'],
  description: 'Spielt eine Trivia-Frage.',
  usage: '!trivia [antwortnummer]',
  category: 'Game Center',

  async execute(ctx) {
    const { chatId, sender, args, gamecenter, prefix, reply } = ctx;

    if (!gamecenter) {
      await reply('⚠️ Das Game Center ist nicht verfügbar.');
      return;
    }

    const answerArg = args[0];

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

    const started = gamecenter.startQuiz({ chatId, userId: sender, mode: 'trivia' });
    if (!started.ok) {
      const session = started.session;
      const lines = [`⚠️ ${started.error}`];
      if (session?.question) {
        lines.push('', `*${session.question.q}*`);
        session.question.options.forEach((option, index) => lines.push(`${index + 1}. ${option}`));
        lines.push('', `Antworten: *${prefix}trivia <nummer>*`);
      }
      await reply(lines.join('\n'));
      return;
    }

    const { question } = started.session;
    const lines = ['🎓 *Trivia*', '', `*${question.q}*`, ''];
    question.options.forEach((option, index) => lines.push(`${index + 1}. ${option}`));
    lines.push('', `Antworten: *${prefix}trivia <nummer>* (2 Minuten)`);
    await reply(lines.join('\n'));
  },
};
