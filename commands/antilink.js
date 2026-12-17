'use strict';

/**
 * !antilink – entfernt Links von Nicht-Admins.
 *
 *   !antilink            → Status
 *   !antilink on / off   → aktivieren / deaktivieren
 *   !antilink warn on    → zusätzlich eine Verwarnung aussprechen
 *
 * Die eigentliche Prüfung passiert im Handler (lib/handler.js), weil dort
 * jede Nachricht ankommt – nicht nur Befehle.
 */

const moderation = require('../lib/moderation');

module.exports = {
  name: 'antilink',
  aliases: ['nolinks', 'linkverbot'],
  description: 'Entfernt Links von Nicht-Admins in dieser Gruppe.',
  usage: '!antilink [on|off|warn on|off]',
  category: 'Moderation',
  groupOnly: true,
  adminOnly: true,
  needsMetadata: true,

  async execute(ctx) {
    const { chatId, store, prefix, reply, args, isBotAdmin } = ctx;

    const chat = store.getChat(chatId);
    const settings = chat.antilink || {};
    const enabled = settings.enabled === true;
    const withWarn = settings.warn === true;

    const action = String(args[0] || '').toLowerCase();

    /* ---- Status ------------------------------------------------------ */
    if (!action || action === 'status' || action === 'show') {
      const lines = [
        '🔗 *Antilink*',
        '',
        `*Status:* ${enabled ? 'an ✅' : 'aus ❌'}`,
        `*Verwarnung bei Link:* ${withWarn ? 'an ✅' : 'aus ❌'}`,
        '',
        `*Ändern:* *${prefix}antilink on* · *${prefix}antilink off*`,
        `*Verwarnung:* *${prefix}antilink warn on*`,
      ];

      if (enabled && !isBotAdmin) {
        lines.push(
          '',
          '⚠️ *Hinweis:* Ich bin in dieser Gruppe kein Admin. Ich kann Links zwar erkennen, aber nicht löschen.',
        );
      }

      await reply(lines.join('\n'));
      return;
    }

    /* ---- warn on/off ------------------------------------------------- */
    if (action === 'warn') {
      const value = String(args[1] || '').toLowerCase();
      const next = value === 'on' || value === 'an' || value === 'true';

      store.updateChat(chatId, { antilink: { ...settings, warn: next } });

      await reply(
        next
          ? '⚠️ *Antilink:* Bei Links wird zusätzlich eine Verwarnung ausgesprochen.'
          : '⚠️ *Antilink:* Verwarnungen bei Links sind aus.',
      );
      return;
    }

    /* ---- on / off ---------------------------------------------------- */
    const toggle = ['on', 'an', 'ein', 'true', '1'].includes(action)
      ? true
      : ['off', 'aus', 'false', '0'].includes(action)
        ? false
        : null;

    if (toggle === null) {
      await reply(
        [
          `❓ Nutzung: *${prefix}antilink [on|off|warn on|off]*`,
          '',
          `*Beispiel:* *${prefix}antilink on*`,
        ].join('\n'),
      );
      return;
    }

    store.updateChat(chatId, { antilink: { ...settings, enabled: toggle } });

    const lines = [toggle ? '🔗 *Antilink aktiviert.*' : '🔗 *Antilink deaktiviert.*'];

    if (toggle && !isBotAdmin) {
      lines.push(
        '',
        '⚠️ Ich bin kein Gruppen-Admin – ich kann Links erkennen, aber nicht löschen. Bitte mach mich zum Admin.',
      );
    }

    if (toggle) {
      lines.push('', `_Verwarnungen zusätzlich: *${prefix}antilink warn on*_`);
    }

    await reply(lines.join('\n'));
  },
};
