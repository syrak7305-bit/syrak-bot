'use strict';

/**
 * !badges – freigeschaltete Abzeichen.
 *
 * Zeigt nur die Abzeichen, die der Spieler bereits verdient hat.
 */

module.exports = {
  name: 'badges',
  aliases: ['abzeichen', 'badge'],
  description: 'Zeigt deine freigeschalteten Abzeichen.',
  usage: '!badges',
  category: 'Game Center',

  async execute(ctx) {
    const { sender, gamecenter, reply } = ctx;

    if (!gamecenter) {
      await reply('⚠️ Das Game Center ist nicht verfügbar.');
      return;
    }

    const badges = gamecenter.getBadges(sender);
    if (badges.length === 0) {
      await reply('ℹ️ Du hast noch keine Abzeichen. Spiel ein paar Runden im Game Center!');
      return;
    }

    const lines = ['🎖️ *Deine Abzeichen*', ''];
    for (const badge of badges) {
      lines.push(`${badge.badge} *${badge.title}*`);
    }
    await reply(lines.join('\n'));
  },
};
