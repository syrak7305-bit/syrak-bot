'use strict';

/**
 * !groupchallenge – Gruppen-Challenges.
 *
 *   !groupchallenge list
 *   !groupchallenge create <titel> | <ziel> | <einheit>
 *   !groupchallenge join <id>
 *   !groupchallenge contribute <menge>
 *   !groupchallenge end <id>
 *
 * Eine Challenge ist ein gemeinsames Ziel (z. B. 1000 Nachrichten in einer
 * Woche). Der Fortschritt wird über !groupchallenge contribute erhöht.
 */

const { formatDuration } = require('../lib/format');

module.exports = {
  name: 'groupchallenge',
  aliases: ['gruppenchallenge', 'gchallenge'],
  description: 'Erstellt und verwaltet Gruppen-Challenges.',
  usage: '!groupchallenge <list|create|join|contribute|end>',
  category: 'Gruppe',
  groupOnly: true,

  async execute(ctx) {
    const { chatId, groups, args, argsText, sender, prefix, reply } = ctx;

    if (!groups) {
      await reply('⚠️ Der Gruppendienst ist nicht verfügbar.');
      return;
    }

    const action = (args[0] || 'list').toLowerCase();

    if (action === 'list' || action === 'liste') {
      const { active, history } = groups.listChallenges(chatId);
      if (active.length === 0 && history.length === 0) {
        await reply(
          [
            'ℹ️ Keine Challenges.',
            '',
            `Neu: *${prefix}groupchallenge create 1000 Nachrichten | 1000 | Nachrichten*`,
          ].join('\n'),
        );
        return;
      }

      const lines = ['🎯 *Gruppen-Challenges*', ''];
      for (const challenge of active) {
        const remaining = Math.max(0, challenge.endsAt - Date.now());
        lines.push(
          `• \`${challenge.id}\` *${challenge.title}*\n   ${challenge.progress}/${challenge.goal} ${challenge.unit} · ${Object.keys(challenge.participants || {}).length} Teilnehmer · endet in ${formatDuration(remaining)}`,
        );
      }
      if (history.length > 0) {
        lines.push('', '✅ *Abgeschlossen:*');
        for (const challenge of history.slice(-5)) {
          lines.push(`• ${challenge.title} – ${challenge.progress}/${challenge.goal} ${challenge.unit}`);
        }
      }
      await reply(lines.join('\n'));
      return;
    }

    if (action === 'create' || action === 'neu' || action === 'anlegen') {
      const rest = argsText.slice(args[0].length).trim();
      const parts = rest.split('|').map((part) => part.trim());
      const title = parts[0];
      const goal = Number(parts[1]) || 100;
      const unit = parts[2] || 'Beiträge';

      if (!title) {
        await reply(`❓ Nutzung: *${prefix}groupchallenge create <titel> | <ziel> | <einheit>*`);
        return;
      }

      const result = groups.createChallenge(chatId, { title, goal, unit, createdBy: sender });
      if (!result.ok) {
        await reply(`⚠️ ${result.error}`);
        return;
      }
      await reply(
        `✅ Challenge *${result.challenge.title}* angelegt: \`${result.challenge.id}\`\nZiel: ${result.challenge.goal} ${result.challenge.unit}`,
      );
      return;
    }

    if (action === 'join' || action === 'beitreten') {
      const id = (args[1] || '').trim();
      if (!id) {
        await reply(`❓ Nutzung: *${prefix}groupchallenge join <id>*`);
        return;
      }
      const result = groups.joinChallenge(chatId, id, sender);
      await reply(result.ok ? `✅ Du nimmst an *${result.challenge.title}* teil.` : `⚠️ ${result.error}`);
      return;
    }

    if (action === 'contribute' || action === 'beitragen') {
      const amount = Math.max(1, Number(args[1]) || 1);
      const result = groups.contributeChallenge(chatId, sender, amount);
      if (!result.ok) {
        await reply(`⚠️ ${result.error}`);
        return;
      }
      await reply(
        result.completed
          ? `🎉 Challenge *${result.challenge.title}* abgeschlossen! (${result.challenge.goal}/${result.challenge.goal} ${result.challenge.unit})`
          : `➕ Fortschritt: ${result.challenge.progress}/${result.challenge.goal} ${result.challenge.unit}`,
      );
      return;
    }

    if (action === 'end' || action === 'beenden') {
      const id = (args[1] || '').trim();
      if (!id) {
        await reply(`❓ Nutzung: *${prefix}groupchallenge end <id>*`);
        return;
      }
      const result = groups.endChallenge(chatId, id);
      if (!result.ok) {
        await reply(`⚠️ ${result.error}`);
        return;
      }
      await reply(`🏁 Challenge *${result.challenge.title}* beendet.`);
      return;
    }

    await reply(
      [
        `❓ Unbekannte Aktion *${action}*.`,
        '',
        `• *${prefix}groupchallenge list*`,
        `• *${prefix}groupchallenge create <titel> | <ziel> | <einheit>*`,
        `• *${prefix}groupchallenge join <id>*`,
        `• *${prefix}groupchallenge contribute <menge>*`,
        `• *${prefix}groupchallenge end <id>*`,
      ].join('\n'),
    );
  },
};
