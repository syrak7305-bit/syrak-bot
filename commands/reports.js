'use strict';

/**
 * !reports – automatische Gruppenberichte.
 *
 *   !reports list
 *   !reports add daily <HH:MM>
 *   !reports add weekly <mo|di|mi|do|fr|sa|so> <HH:MM>
 *   !reports run
 *   !reports del <id>
 *
 * Berichte werden als `report`-Automatisierungen angelegt und vom Scheduler
 * (lib/automations.js) erzeugt. Der Inhalt stammt aus den Metadaten des
 * Chats (Nachrichten, aktive Nutzer, Top-Befehle) – keine privaten Inhalte.
 */

const DAY_NAMES = {
  so: 0,
  sonntag: 0,
  mo: 1,
  montag: 1,
  di: 2,
  dienstag: 2,
  mi: 3,
  mittwoch: 3,
  do: 4,
  donnerstag: 4,
  fr: 5,
  freitag: 5,
  sa: 6,
  samstag: 6,
};

const DAY_LABELS = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];

function parseTime(value) {
  const match = /^(\d{1,2}):(\d{2})$/.exec(String(value || '').trim());
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours > 23 || minutes > 59) return null;
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
}

module.exports = {
  name: 'reports',
  aliases: ['berichte', 'report'],
  description: 'Verwaltet automatische Gruppenberichte.',
  usage: '!reports add daily <HH:MM>',
  category: 'Automatisierung',
  groupOnly: true,
  adminOnly: true,

  async execute(ctx) {
    const { args, chatId, sender, automations, prefix, reply, logger } = ctx;

    if (!automations) {
      await reply('⚠️ Die Automatisierungs-Engine ist nicht verfügbar.');
      return;
    }

    const action = (args[0] || '').toLowerCase();

    /* ---- Liste ------------------------------------------------------- */
    if (!action || action === 'list' || action === 'liste') {
      const tasks = automations.list(chatId).filter((task) => task.type === 'report');
      if (tasks.length === 0) {
        await reply(
          [
            'ℹ️ Keine automatischen Berichte in diesem Chat.',
            '',
            `Neu: *${prefix}reports add daily 20:00*`,
            `Oder: *${prefix}reports add weekly mo 09:00*`,
          ].join('\n'),
        );
        return;
      }

      const lines = ['📊 *Automatische Berichte*', ''];
      for (const task of tasks) {
        const schedule = task.schedule;
        let when = '—';
        if (schedule?.kind === 'daily') when = `täglich ${schedule.time}`;
        else if (schedule?.kind === 'weekly') {
          when = `${schedule.days.map((d) => DAY_LABELS[d]).join(', ')} ${schedule.time}`;
        } else if (schedule?.kind === 'interval') {
          when = `alle ${Math.round(schedule.everyMs / 60000)} Min.`;
        }
        lines.push(`• \`${task.id}\` – ${when} – ${task.enabled ? 'an ✅' : 'aus ❌'}`);
      }
      lines.push('', `Löschen: *${prefix}reports del <id>*`);
      await reply(lines.join('\n'));
      return;
    }

    /* ---- Löschen ----------------------------------------------------- */
    if (action === 'del' || action === 'delete' || action === 'löschen') {
      const id = (args[1] || '').trim();
      if (!id) {
        await reply(`❓ Nutzung: *${prefix}reports del <id>*`);
        return;
      }
      const result = automations.remove(id);
      await reply(result.ok ? `🗑️ Bericht \`${id}\` gelöscht.` : `❓ Kein Bericht mit ID \`${id}\`.`);
      return;
    }

    /* ---- Sofort ausführen ------------------------------------------- */
    if (action === 'run' || action === 'jetzt' || action === 'ausführen') {
      const tasks = automations.list(chatId).filter((task) => task.type === 'report');
      if (tasks.length === 0) {
        await reply(`ℹ️ Kein Bericht konfiguriert. Lege einen an: *${prefix}reports add daily 20:00*`);
        return;
      }
      for (const task of tasks) {
        automations.update(task.id, { schedule: { kind: 'once', at: Date.now() + 50 } });
      }
      await automations.tick(Date.now() + 100);
      await reply('📊 Bericht wurde gesendet.');
      return;
    }

    /* ---- Anlegen ----------------------------------------------------- */
    if (action === 'add' || action === 'neu' || action === 'anlegen') {
      const kind = (args[1] || '').toLowerCase();

      if (kind === 'daily' || kind === 'täglich' || kind === 'taeglich') {
        const time = parseTime(args[2]);
        if (!time) {
          await reply(`❓ Nutzung: *${prefix}reports add daily <HH:MM>*\nBeispiel: *${prefix}reports add daily 20:00*`);
          return;
        }
        const result = automations.create({
          type: 'report',
          chatId,
          name: `report:daily:${time}`,
          reportKind: 'daily',
          text: '',
          schedule: { kind: 'daily', time },
          createdBy: sender,
        });
        if (!result.ok) {
          await reply(`⚠️ ${result.error}`);
          return;
        }
        logger.debug({ id: result.task.id, time }, 'Täglicher Bericht angelegt');
        await reply(`✅ Täglicher Bericht um *${time}* angelegt: \`${result.task.id}\``);
        return;
      }

      if (kind === 'weekly' || kind === 'wöchentlich' || kind === 'woechentlich') {
        const day = DAY_NAMES[(args[2] || '').toLowerCase()];
        const time = parseTime(args[3]);
        if (day === undefined || !time) {
          await reply(
            `❓ Nutzung: *${prefix}reports add weekly <mo|di|mi|do|fr|sa|so> <HH:MM>*\nBeispiel: *${prefix}reports add weekly mo 09:00*`,
          );
          return;
        }
        const result = automations.create({
          type: 'report',
          chatId,
          name: `report:weekly:${DAY_LABELS[day]}:${time}`,
          reportKind: 'weekly',
          text: '',
          schedule: { kind: 'weekly', time, days: [day] },
          createdBy: sender,
        });
        if (!result.ok) {
          await reply(`⚠️ ${result.error}`);
          return;
        }
        await reply(`✅ Wöchentlicher Bericht (${DAY_LABELS[day]} ${time}) angelegt: \`${result.task.id}\``);
        return;
      }

      await reply(
        [
          `❓ Unbekannter Berichtstyp *${kind || '—'}*.`,
          '',
          `• *${prefix}reports add daily <HH:MM>*`,
          `• *${prefix}reports add weekly <tag> <HH:MM>*`,
        ].join('\n'),
      );
      return;
    }

    await reply(
      [
        `❓ Unbekannte Aktion *${action}*.`,
        '',
        `• *${prefix}reports list*`,
        `• *${prefix}reports add daily <HH:MM>*`,
        `• *${prefix}reports add weekly <tag> <HH:MM>*`,
        `• *${prefix}reports run*`,
        `• *${prefix}reports del <id>*`,
      ].join('\n'),
    );
  },
};
