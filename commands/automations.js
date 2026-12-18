'use strict';

/**
 * !automations – Automatisierungen verwalten.
 *
 *   !automations                 → Übersicht aller Automatisierungen
 *   !automations on <id>         → aktivieren
 *   !automations off <id>        → deaktivieren
 *   !automations del <id>        → löschen
 *   !automations history         → Ausführungsverlauf
 *   !automations profile [on|off]→ Profil pro Gruppe
 */

const { formatDuration } = require('../lib/format');

const TYPE_ICONS = {
  announcement: '📢',
  reminder: '⏰',
  report: '📊',
  keyword: '🔑',
  event: '⚡',
  welcome: '👋',
  goodbye: '👋',
};

function describeSchedule(task) {
  if (!task.schedule) {
    if (task.type === 'keyword') return `Schlüsselwort: "${task.keyword}"`;
    if (task.type === 'event') return `Ereignis: ${task.event}`;
    return 'kein Zeitplan';
  }
  const { kind } = task.schedule;
  if (kind === 'once') return `einmalig: ${new Date(task.schedule.at).toLocaleString('de-DE')}`;
  if (kind === 'interval') return `alle ${formatDuration(task.schedule.everyMs)}`;
  if (kind === 'daily') return `täglich ${task.schedule.time}`;
  if (kind === 'weekly') return `wöchentlich (${task.schedule.days.join(',')}) ${task.schedule.time}`;
  return kind;
}

module.exports = {
  name: 'automations',
  aliases: ['auto', 'automation', 'automatisierung'],
  description: 'Verwaltet Automatisierungen (Ankündigungen, Erinnerungen, Berichte, Regeln).',
  usage: '!automations [on|off|del <id> | history | profile]',
  category: 'Automatisierung',
  groupOnly: false,

  async execute(ctx) {
    const { args, automations, chatId, prefix, reply, isAdmin, isOwner, isGroup } = ctx;

    if (!automations) {
      await reply('⚠️ Die Automatisierungs-Engine ist nicht verfügbar.');
      return;
    }

    const action = (args[0] || '').toLowerCase();

    /* ---- Profil ------------------------------------------------------ */
    if (action === 'profile' || action === 'profil') {
      const value = (args[1] || '').toLowerCase();
      if (value === 'on' || value === 'off') {
        if (isGroup && !isAdmin && !isOwner) {
          await reply('🔒 Nur Gruppen-Admins können das Automatisierungsprofil ändern.');
          return;
        }
        const profile = automations.setProfile(chatId, { enabled: value === 'on' });
        await reply(`⚙️ Automatisierungsprofil: ${profile.enabled ? '✅ aktiv' : '⛔ deaktiviert'}`);
        return;
      }
      const profile = automations.getProfile(chatId);
      await reply(
        [
          '⚙️ *Automatisierungsprofil*',
          `Status: ${profile.enabled ? '✅ aktiv' : '⛔ deaktiviert'}`,
          `Zeitzone: ${profile.timezone}`,
        ].join('\n'),
      );
      return;
    }

    /* ---- Historie ---------------------------------------------------- */
    if (action === 'history' || action === 'verlauf') {
      const history = automations.getHistory(isGroup ? chatId : null, 15);
      if (history.length === 0) {
        await reply('ℹ️ Noch keine Ausführungen protokolliert.');
        return;
      }
      const lines = ['🕘 *Ausführungsverlauf*', ''];
      for (const entry of history) {
        lines.push(
          `${entry.ok ? '✅' : '❌'} ${TYPE_ICONS[entry.type] || '•'} ${entry.name || entry.type} – ` +
            `${new Date(entry.at).toLocaleString('de-DE')}${entry.error ? ` (${entry.error})` : ''}`,
        );
      }
      await reply(lines.join('\n'));
      return;
    }

    /* ---- on / off / del ---------------------------------------------- */
    if (['on', 'off', 'del', 'delete', 'löschen'].includes(action)) {
      const id = args[1];
      if (!id) {
        await reply(`ℹ️ Nutzung: *${prefix}automations ${action} <id>*`);
        return;
      }
      if (isGroup && !isAdmin && !isOwner) {
        await reply('🔒 Nur Gruppen-Admins können Automatisierungen ändern.');
        return;
      }

      if (action === 'del' || action === 'delete' || action === 'löschen') {
        const result = automations.remove(id);
        await reply(result.ok ? `🗑️ Automatisierung \`${id}\` gelöscht.` : `⚠️ ${result.error}`);
        return;
      }

      const result = automations.toggle(id, action === 'on');
      await reply(
        result.ok
          ? `${result.task.enabled ? '✅' : '⛔'} \`${id}\` ist jetzt ${result.task.enabled ? 'aktiv' : 'deaktiviert'}.`
          : `⚠️ ${result.error}`,
      );
      return;
    }

    /* ---- Übersicht --------------------------------------------------- */
    const tasks = automations.list(isGroup ? chatId : null);
    if (tasks.length === 0) {
      await reply(
        [
          '🤖 *Automatisierungen*',
          '',
          'Noch keine Automatisierungen angelegt.',
          '',
          'Beispiele:',
          `• ${prefix}schedule daily 09:00 Guten Morgen!`,
          `• ${prefix}announce in 10m Wartung in 10 Minuten`,
          `• ${prefix}reminders add daily 18:00 Team-Meeting`,
          `• ${prefix}reports add daily 20:00`,
        ].join('\n'),
      );
      return;
    }

    const lines = ['🤖 *Automatisierungen*', ''];
    for (const task of tasks) {
      lines.push(
        `${task.enabled ? '✅' : '⛔'} ${TYPE_ICONS[task.type] || '•'} *${task.name}* (\`${task.id}\`)`,
      );
      lines.push(`   ${describeSchedule(task)}${task.runCount ? ` · ${task.runCount}× ausgeführt` : ''}`);
    }
    lines.push('', `Verwalten: *${prefix}automations on|off|del <id>*`);
    await reply(lines.join('\n'));
  },
};
