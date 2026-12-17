'use strict';

/**
 * !rank – eigenes Level, XP und Platz im Chat.
 *
 *   !rank          → eigene Werte
 *   !rank @user    → Werte einer anderen Person
 *
 * Die Zahlen gelten immer nur für *diesen* Chat. In einer anderen Gruppe
 * fängt jeder wieder bei null an – genau das war gewünscht.
 */

const view = require('../lib/ranking-view');

module.exports = {
  name: 'rank',
  aliases: ['rang', 'xp', 'me'],
  description: 'Zeigt dein Level, deine XP und deinen Platz im Chat.',
  usage: '!rank [@user]',
  category: 'Level',
  cooldownMs: 2000,

  async execute(ctx) {
    const { leveling, personality, chatId, reply, config } = ctx;

    if (!leveling) {
      await reply('⚠️ Das Level-System ist gerade nicht verfügbar.');
      return;
    }

    if (config && config.xpEnabled === false) {
      await reply('😴 Das Level-System ist auf diesem Bot abgeschaltet.');
      return;
    }

    const target = view.resolveTarget(ctx);
    const key = leveling.resolveUserKey(chatId, target.candidates);

    if (!key) {
      await reply('🤔 Ich konnte nicht herausfinden, wessen Rang du sehen willst.');
      return;
    }

    const record = leveling.getRecord(chatId, key);
    const progress = view.progressLine(record.xp);
    const rank = leveling.getRank(chatId, key);
    const total = leveling.getLeaderboard(chatId).length;
    const name = view.displayName({ record, jid: key, fallback: ctx.sender });

    const lines = [
      `📊 *Rang von ${name}*`,
      '',
      `🏅 *Level:* ${progress.level} – _${view.levelTitle(progress.level)}_`,
      `⚡ *XP:* ${view.formatNumber(record.xp)}`,
      `💬 *Nachrichten:* ${view.formatNumber(record.messages)}`,
      rank > 0 ? `📈 *Platz:* ${rank} von ${total}` : '📈 *Platz:* noch nicht in der Liste',
      '',
      `*Fortschritt:* ${progress.text}`,
      `*Bis Level ${progress.level + 1}:* noch ${view.formatNumber(view.xpToNextLevel(record.xp))} XP`,
      '',
      `_${personality.rankComment(progress.level)}_`,
    ];

    if (target.isSelf && progress.level === 0) {
      lines.push('', `💡 Schreib einfach ein paar Nachrichten – XP gibt es für jede, nicht nur für Befehle.`);
    }

    const mention = view.mentionOf(key);
    await reply(lines.join('\n'), mention && !target.isSelf ? { mentions: [key] } : {});
  },
};
