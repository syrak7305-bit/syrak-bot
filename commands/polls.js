'use strict';

/**
 * !polls – persistente Umfragen mit Auswertung.
 *
 *   !polls list
 *   !polls create <frage> | <option1> | <option2> ...
 *   !polls vote <id> <nummer>
 *   !polls results <id>
 *   !polls close <id>
 *
 * Anders als !poll (WhatsApp-Umfrage) werden diese Umfragen im Store
 * gespeichert, können später ausgewertet und geschlossen werden.
 */

module.exports = {
  name: 'polls',
  aliases: ['umfragen', 'abstimmungen'],
  description: 'Erstellt und wertet persistente Umfragen aus.',
  usage: '!polls <list|create|vote|results|close>',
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
      const polls = groups.listPolls(chatId);
      if (polls.length === 0) {
        await reply(`ℹ️ Keine Umfragen.\n\nNeu: *${prefix}polls create Pizza? | Ja | Nein*`);
        return;
      }
      const lines = ['📋 *Umfragen*', ''];
      for (const poll of polls.slice(0, 10)) {
        lines.push(`• \`${poll.id}\` ${poll.closed ? '🔒' : '🟢'} ${poll.question} (${poll.options.length} Optionen)`);
      }
      lines.push('', `Abstimmen: *${prefix}polls vote <id> <nummer>*`);
      await reply(lines.join('\n'));
      return;
    }

    if (action === 'create' || action === 'neu' || action === 'anlegen') {
      const rest = argsText.slice(args[0].length).trim();
      const parts = rest.split('|').map((part) => part.trim()).filter(Boolean);
      const question = parts.shift();
      if (!question || parts.length < 2) {
        await reply(`❓ Nutzung: *${prefix}polls create <frage> | <option1> | <option2>*`);
        return;
      }
      const result = groups.createPoll(chatId, { question, options: parts, createdBy: sender });
      if (!result.ok) {
        await reply(`⚠️ ${result.error}`);
        return;
      }
      const lines = [`📋 *${result.poll.question}*`, ''];
      result.poll.options.forEach((option, index) => lines.push(`${index + 1}. ${option.label}`));
      lines.push('', `Abstimmen: *${prefix}polls vote ${result.poll.id} <nummer>*`);
      await reply(lines.join('\n'));
      return;
    }

    if (action === 'vote' || action === 'abstimmen') {
      const id = (args[1] || '').trim();
      const optionNumber = Number(args[2]);
      if (!id || !Number.isInteger(optionNumber) || optionNumber < 1) {
        await reply(`❓ Nutzung: *${prefix}polls vote <id> <nummer>*`);
        return;
      }
      const result = groups.votePoll(chatId, id, sender, optionNumber - 1);
      if (!result.ok) {
        await reply(`⚠️ ${result.error}`);
        return;
      }
      const label = result.poll.options[optionNumber - 1]?.label || '';
      await reply(
        result.action === 'removed'
          ? `➖ Stimme für *${label}* entfernt.`
          : `✅ Stimme für *${label}* gezählt.`,
      );
      return;
    }

    if (action === 'results' || action === 'ergebnis' || action === 'ergebnisse') {
      const id = (args[1] || '').trim();
      if (!id) {
        await reply(`❓ Nutzung: *${prefix}polls results <id>*`);
        return;
      }
      const poll = groups.getPoll(chatId, id);
      if (!poll) {
        await reply(`❓ Umfrage \`${id}\` nicht gefunden.`);
        return;
      }
      const { results, total, winner } = groups.getPollResults(poll);
      const lines = [`📊 *${poll.question}*${poll.closed ? ' (beendet)' : ''}`, ''];
      for (const entry of results) {
        const percent = total > 0 ? Math.round((entry.votes / total) * 100) : 0;
        const bar = '█'.repeat(Math.round(percent / 10)) + '░'.repeat(10 - Math.round(percent / 10));
        lines.push(`${entry.index + 1}. ${entry.label}: ${entry.votes} (${percent}%) ${bar}`);
      }
      lines.push('', `Stimmen gesamt: ${total}`);
      if (winner) lines.push(`🏆 Führend: *${winner.label}*`);
      await reply(lines.join('\n'));
      return;
    }

    if (action === 'close' || action === 'schließen') {
      const id = (args[1] || '').trim();
      if (!id) {
        await reply(`❓ Nutzung: *${prefix}polls close <id>*`);
        return;
      }
      const result = groups.closePoll(chatId, id);
      if (!result.ok) {
        await reply(`⚠️ ${result.error}`);
        return;
      }
      await reply(`🔒 Umfrage *${result.poll.question}* geschlossen.`);
      return;
    }

    await reply(
      [
        `❓ Unbekannte Aktion *${action}*.`,
        '',
        `• *${prefix}polls list*`,
        `• *${prefix}polls create <frage> | <option1> | <option2>*`,
        `• *${prefix}polls vote <id> <nummer>*`,
        `• *${prefix}polls results <id>*`,
        `• *${prefix}polls close <id>*`,
      ].join('\n'),
    );
  },
};
