'use strict';

/**
 * !competition – Gruppen-Wettbewerbe.
 *
 *   !competition list
 *   !competition create <titel> | <beschreibung>
 *   !competition score <id> [punkte]
 *   !competition end <id>
 */

const { formatDuration } = require('../lib/format');

module.exports = {
  name: 'competition',
  aliases: ['wettbewerb', 'wettbewerbe', 'comp'],
  description: 'Erstellt und verwaltet Gruppen-Wettbewerbe.',
  usage: '!competition <list|create|score|end>',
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
      const { active, history } = groups.listCompetitions(chatId);
      if (active.length === 0 && history.length === 0) {
        await reply(`ℹ️ Keine Wettbewerbe.\n\nNeu: *${prefix}competition create Quiz-Abend | Wer die meisten Punkte holt*`);
        return;
      }

      const lines = ['🏆 *Wettbewerbe*', ''];
      for (const competition of active) {
        const remaining = Math.max(0, competition.endsAt - Date.now());
        const scores = Object.entries(competition.participants || {})
          .map(([userId, entry]) => ({ userId, points: entry.points || 0 }))
          .sort((a, b) => b.points - a.points)
          .slice(0, 3);
        lines.push(`• \`${competition.id}\` *${competition.title}* · endet in ${formatDuration(remaining)}`);
        if (competition.description) lines.push(`   _${competition.description}_`);
        scores.forEach((entry, index) => {
          lines.push(`   ${index + 1}. ${entry.userId.split('@')[0]} – ${entry.points} Punkte`);
        });
      }
      if (history.length > 0) {
        lines.push('', '✅ *Beendet:*');
        for (const competition of history.slice(-5)) {
          lines.push(`• ${competition.title}`);
        }
      }
      await reply(lines.join('\n'));
      return;
    }

    if (action === 'create' || action === 'neu' || action === 'anlegen') {
      const rest = argsText.slice(args[0].length).trim();
      const [title, description] = rest.split('|').map((part) => part.trim());
      if (!title) {
        await reply(`❓ Nutzung: *${prefix}competition create <titel> | <beschreibung>*`);
        return;
      }
      const result = groups.createCompetition(chatId, { title, description, createdBy: sender });
      if (!result.ok) {
        await reply(`⚠️ ${result.error}`);
        return;
      }
      await reply(`✅ Wettbewerb *${result.competition.title}* angelegt: \`${result.competition.id}\``);
      return;
    }

    if (action === 'score' || action === 'punkte') {
      const id = (args[1] || '').trim();
      const points = Math.max(1, Number(args[2]) || 1);
      if (!id) {
        await reply(`❓ Nutzung: *${prefix}competition score <id> [punkte]*`);
        return;
      }
      const result = groups.scoreCompetition(chatId, id, sender, points);
      if (!result.ok) {
        await reply(`⚠️ ${result.error}`);
        return;
      }
      const entry = result.competition.participants[sender] || { points: 0 };
      await reply(`➕ ${points} Punkt(e) für dich in *${result.competition.title}* (gesamt: ${entry.points}).`);
      return;
    }

    if (action === 'end' || action === 'beenden') {
      const id = (args[1] || '').trim();
      if (!id) {
        await reply(`❓ Nutzung: *${prefix}competition end <id>*`);
        return;
      }
      const result = groups.endCompetition(chatId, id);
      if (!result.ok) {
        await reply(`⚠️ ${result.error}`);
        return;
      }
      await reply(`🏁 Wettbewerb *${result.competition.title}* beendet.`);
      return;
    }

    await reply(
      [
        `❓ Unbekannte Aktion *${action}*.`,
        '',
        `• *${prefix}competition list*`,
        `• *${prefix}competition create <titel> | <beschreibung>*`,
        `• *${prefix}competition score <id> [punkte]*`,
        `• *${prefix}competition end <id>*`,
      ].join('\n'),
    );
  },
};
