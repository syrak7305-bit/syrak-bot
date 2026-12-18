'use strict';

/**
 * !workflow – mehrstufige, zeitversetzte Abläufe.
 *
 *   !workflow list
 *   !workflow add <name> | <zeit> | <text> | <zeit> | <text> ...
 *   !workflow del <name>
 *   !workflow run <name>
 *
 * Ein Workflow ist eine benannte Kette von Schritten. Jeder Schritt besteht
 * aus einer Verzögerung (z. B. `10m`, `1h`) und einem Text. Die Schritte
 * werden als einzelne `announcement`-Automatisierungen mit `once`-Zeitplan
 * angelegt und mit dem Namen getaggt. So überleben sie Neustarts und werden
 * vom zentralen Scheduler (lib/automations.js) ausgeführt.
 *
 * Beispiel:
 *   !workflow add Event | 0m | Willkommen zum Event! | 30m | Erinnerung: gleich geht's los | 2h | Danke fürs Mitmachen!
 */

const { parseDuration } = require('../lib/automations');

const MAX_STEPS = 10;

function parseSteps(argsText) {
  const parts = argsText.split('|').map((part) => part.trim());
  const name = parts.shift();
  if (!name) return { error: 'Name fehlt.' };

  const steps = [];
  for (let i = 0; i < parts.length; i += 2) {
    const delayText = parts[i];
    const text = parts[i + 1];
    if (!delayText || !text) {
      return { error: 'Jeder Schritt braucht Verzögerung und Text: <zeit> | <text>' };
    }
    const delayMs = parseDuration(delayText);
    if (!delayMs && delayText !== '0' && delayText !== '0m') {
      return { error: `Ungültige Verzögerung: ${delayText}` };
    }
    steps.push({ delayMs: delayMs || 0, text });
  }

  if (steps.length === 0) return { error: 'Mindestens ein Schritt nötig.' };
  if (steps.length > MAX_STEPS) return { error: `Maximal ${MAX_STEPS} Schritte erlaubt.` };
  return { name, steps };
}

module.exports = {
  name: 'workflow',
  aliases: ['ablauf', 'workflows'],
  description: 'Erstellt und verwaltet mehrstufige, zeitversetzte Abläufe.',
  usage: '!workflow add <name> | <zeit> | <text> | <zeit> | <text>',
  category: 'Automatisierung',
  groupOnly: true,
  adminOnly: true,

  async execute(ctx) {
    const { args, argsText, chatId, sender, automations, prefix, reply, logger } = ctx;

    if (!automations) {
      await reply('⚠️ Die Automatisierungs-Engine ist nicht verfügbar.');
      return;
    }

    const action = (args[0] || '').toLowerCase();

    /* ---- Liste ------------------------------------------------------- */
    if (!action || action === 'list' || action === 'liste') {
      const tasks = automations.list(chatId).filter((task) => task.name && task.name.startsWith('workflow:'));
      if (tasks.length === 0) {
        await reply(
          [
            'ℹ️ Keine Workflows in diesem Chat.',
            '',
            `Neu: *${prefix}workflow add <name> | 0m | Start | 1h | Nächster Schritt*`,
          ].join('\n'),
        );
        return;
      }

      const byName = new Map();
      for (const task of tasks) {
        const name = task.name.slice('workflow:'.length);
        if (!byName.has(name)) byName.set(name, []);
        byName.get(name).push(task);
      }

      const lines = ['🔁 *Workflows*', ''];
      for (const [name, steps] of byName) {
        const active = steps.filter((s) => s.enabled).length;
        lines.push(`• *${name}* – ${steps.length} Schritt(e), ${active} aktiv`);
      }
      lines.push('', `Löschen: *${prefix}workflow del <name>*`);
      await reply(lines.join('\n'));
      return;
    }

    /* ---- Löschen ----------------------------------------------------- */
    if (action === 'del' || action === 'delete' || action === 'löschen') {
      const name = args.slice(1).join(' ').trim();
      if (!name) {
        await reply(`❓ Nutzung: *${prefix}workflow del <name>*`);
        return;
      }
      const tasks = automations.list(chatId).filter((task) => task.name === `workflow:${name}`);
      if (tasks.length === 0) {
        await reply(`❓ Kein Workflow mit dem Namen *${name}*.`);
        return;
      }
      let removed = 0;
      for (const task of tasks) {
        if (automations.remove(task.id).ok) removed += 1;
      }
      await reply(`🗑️ Workflow *${name}* mit ${removed} Schritt(en) gelöscht.`);
      return;
    }

    /* ---- Sofort ausführen ------------------------------------------- */
    if (action === 'run' || action === 'start' || action === 'ausführen') {
      const name = args.slice(1).join(' ').trim();
      if (!name) {
        await reply(`❓ Nutzung: *${prefix}workflow run <name>*`);
        return;
      }
      const tasks = automations
        .list(chatId)
        .filter((task) => task.name === `workflow:${name}` && task.enabled);
      if (tasks.length === 0) {
        await reply(`❓ Kein aktiver Workflow mit dem Namen *${name}*.`);
        return;
      }
      // Alle Schritte auf "jetzt" setzen und Scheduler sofort ticken lassen.
      for (const task of tasks) {
        automations.update(task.id, { schedule: { kind: 'once', at: Date.now() + 50 } });
      }
      await automations.tick(Date.now() + 100);
      await reply(`▶️ Workflow *${name}* wurde ausgeführt.`);
      return;
    }

    /* ---- Anlegen ----------------------------------------------------- */
    if (action === 'add' || action === 'neu' || action === 'anlegen') {
      const rest = argsText.slice(args[0].length).trim();
      const parsed = parseSteps(rest);
      if (parsed.error) {
        await reply(`❓ ${parsed.error}\n\nNutzung: *${prefix}workflow add <name> | <zeit> | <text> | <zeit> | <text>*`);
        return;
      }

      const existing = automations.list(chatId).filter((task) => task.name === `workflow:${parsed.name}`);
      if (existing.length > 0) {
        await reply(`⚠️ Ein Workflow mit dem Namen *${parsed.name}* existiert bereits. Lösche ihn zuerst.`);
        return;
      }

      const now = Date.now();
      let created = 0;
      let lastError = null;

      for (let i = 0; i < parsed.steps.length; i += 1) {
        const step = parsed.steps[i];
        const result = automations.create({
          type: 'announcement',
          chatId,
          name: `workflow:${parsed.name}`,
          text: step.text,
          schedule: { kind: 'once', at: now + step.delayMs + i * 10 },
          createdBy: sender,
        });
        if (result.ok) created += 1;
        else lastError = result.error;
      }

      if (created === 0) {
        await reply(`⚠️ Workflow konnte nicht angelegt werden: ${lastError || 'unbekannter Fehler'}`);
        return;
      }

      logger.debug({ chatId, name: parsed.name, steps: created }, 'Workflow angelegt');
      await reply(`✅ Workflow *${parsed.name}* mit ${created} Schritt(en) angelegt.\n\nÜbersicht: *${prefix}workflow list*`);
      return;
    }

    await reply(
      [
        `❓ Unbekannte Aktion *${action}*.`,
        '',
        `• *${prefix}workflow list*`,
        `• *${prefix}workflow add <name> | <zeit> | <text> | <zeit> | <text>*`,
        `• *${prefix}workflow del <name>*`,
        `• *${prefix}workflow run <name>*`,
      ].join('\n'),
    );
  },
};
