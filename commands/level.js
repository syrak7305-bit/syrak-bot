'use strict';

/**
 * !level – Level einer Person anzeigen.
 *
 *   !level          → eigenes Level (kurz)
 *   !level @user    → Level dieser Person
 *
 * Absichtlich knapp gehalten: wer mehr will, nimmt `!profile`.
 */

const view = require('../lib/ranking-view');

module.exports = {
  name: 'level',
  aliases: ['lvl', 'stufe'],
  description: 'Zeigt das Level einer Person in diesem Chat.',
  usage: '!level [@user]',
  category: 'Level',
  cooldownMs: 2000,

  async execute(ctx) {
    const { leveling, chatId, reply, config } = ctx;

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
      await reply('🤔 Ich konnte nicht herausfinden, wessen Level du sehen willst.');
      return;
    }

    const record = leveling.getRecord(chatId, key);
    const progress = view.progressLine(record.xp);
    const name = view.displayName({ record, jid: key, fallback: ctx.sender });
    const mention = view.mentionOf(key);

    const lines = [
      `🎚️ *${name}* ist *Level ${progress.level}* (${view.levelTitle(progress.level)}).`,
      `${progress.bar} ${progress.percent}% bis Level ${progress.level + 1}`,
      `⚡ ${view.formatNumber(record.xp)} XP · 💬 ${view.formatNumber(record.messages)} Nachrichten`,
    ];

    await reply(lines.join('\n'), mention ? { mentions: [key] } : {});
  },
};
