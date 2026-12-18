'use strict';

/**
 * !challenge – tägliche Herausforderung & Zufallsereignisse.
 *
 *   !challenge          → heutige Herausforderung anzeigen
 *   !challenge done     → Herausforderung abschließen (+XP)
 *   !challenge event    → Zufallsereignis anzeigen
 *
 * Fair und ohne Echtgeld. Die Herausforderung wechselt täglich (UTC).
 */

module.exports = {
  name: 'challenge',
  aliases: ['tageschallenge'],
  description: 'Zeigt die tägliche Herausforderung.',
  usage: '!challenge [done|event]',
  category: 'Game Center',

  async execute(ctx) {
    const { sender, args, gamecenter, prefix, reply } = ctx;

    if (!gamecenter) {
      await reply('⚠️ Das Game Center ist nicht verfügbar.');
      return;
    }

    const action = (args[0] || '').toLowerCase();

    if (action === 'done' || action === 'erledigt' || action === 'abschließen') {
      const result = gamecenter.completeDaily(sender);
      if (!result.ok) {
        await reply(`ℹ️ ${result.error}`);
        return;
      }
      const lines = [
        '🎉 *Tageschallenge abgeschlossen!*',
        '',
        `✅ ${result.challenge.title}`,
        `+${result.xp} XP`,
      ];
      if (result.unlocked && result.unlocked.length > 0) {
        lines.push('', `🏅 Neue Erfolge: ${result.unlocked.map((a) => a.title).join(', ')}`);
      }
      await reply(lines.join('\n'));
      return;
    }

    if (action === 'event' || action === 'ereignis') {
      const event = gamecenter.randomEvent();
      await reply(`${event.icon} *${event.title}*\n\n${event.description}`);
      return;
    }

    const challenge = gamecenter.getDailyChallenge(sender);
    const lines = [
      '🎯 *Tägliche Herausforderung*',
      '',
      `*${challenge.title}*`,
      challenge.description || '',
      '',
      `Belohnung: +${challenge.xp} XP`,
      challenge.completed ? 'Status: ✅ heute erledigt' : `Abschließen: *${prefix}challenge done*`,
    ];
    await reply(lines.filter(Boolean).join('\n'));
  },
};
