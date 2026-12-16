'use strict';

/**
 * ============================================================================
 *  SyrakBot – Begrüßungs-/Abschieds-Befehle
 * ============================================================================
 *
 *  `!welcome` und `!goodbye` teilen sich fast die gesamte Logik. Diese
 *  Fabrik erzeugt daraus zwei eigenständige Befehlsmodule.
 *
 *  Unterbefehle:
 *    (leer) / show   → aktuellen Text zeigen
 *    on / off        → aktivieren / deaktivieren
 *    set <text>      → Text setzen
 *    test            → Testnachricht senden
 *    reset           → auf Standard zurücksetzen
 *
 *  Platzhalter im Text:
 *    {user}  → @-Erwähnung des Mitglieds
 *    {name}  → Anzeigename des Mitglieds
 *    {group} → Gruppenname
 *    {count} → aktuelle Mitgliederzahl
 */

const MAX_TEXT_LENGTH = 1000;

const PLACEHOLDERS = ['{user}', '{name}', '{group}', '{count}'];

/**
 * Ersetzt die Platzhalter im Text.
 *
 * @param {string} template
 * @param {{mention: string, name: string, group: string, count: number}} values
 * @returns {string}
 */
function renderTemplate(template, values) {
  return String(template)
    .replace(/\{user\}/g, values.mention)
    .replace(/\{name\}/g, values.name)
    .replace(/\{group\}/g, values.group)
    .replace(/\{count\}/g, String(values.count));
}

/**
 * Erzeugt ein Begrüßungs-/Abschieds-Kommando.
 *
 * @param {object} options
 * @param {string} options.key        Speicherschlüssel im Chat (z. B. 'welcome')
 * @param {string} options.name       Befehlsname
 * @param {string[]} [options.aliases]
 * @param {string} options.description
 * @param {string} options.usage
 * @param {string} options.label      Anzeigename (z. B. 'Begrüßung')
 * @param {string} options.icon       Emoji
 * @param {string} options.defaultText Standardtext mit Platzhaltern
 * @returns {object}
 */
function createGreetingCommand(options) {
  const {
    key,
    name,
    aliases = [],
    description,
    usage,
    label,
    icon,
    defaultText,
  } = options;

  return {
    name,
    aliases,
    description,
    usage,
    category: 'Gruppe',
    groupOnly: true,
    adminOnly: true,
    needsMetadata: true,

    async execute(ctx) {
      const { args, argsText, chatId, groupMetadata, store, prefix, reply, logger } = ctx;

      const action = (args[0] || 'show').toLowerCase();
      const current = store.getChat(chatId)[key] || {};
      const enabled = typeof current.enabled === 'boolean' ? current.enabled : false;
      const text = typeof current.text === 'string' && current.text ? current.text : defaultText;

      /* ---- show ---------------------------------------------------- */
      if (action === 'show' || action === 'status') {
        await reply(
          [
            `${icon} *${label}*`,
            '',
            `*Status:* ${enabled ? 'aktiv ✅' : 'aus ❌'}`,
            `*Text:*`,
            text,
            '',
            `*Platzhalter:* ${PLACEHOLDERS.join(' ')}`,
            `*Ändern:* *${prefix}${name} set <text>* · *${prefix}${name} on* · *${prefix}${name} off*`,
          ].join('\n'),
        );
        return;
      }

      /* ---- on / off ------------------------------------------------ */
      if (action === 'on' || action === 'off') {
        store.updateChat(chatId, { [key]: { enabled: action === 'on' } });
        await reply(
          action === 'on'
            ? `${icon} *${label} aktiviert.*`
            : `${icon} *${label} deaktiviert.*`,
        );
        return;
      }

      /* ---- set ----------------------------------------------------- */
      if (action === 'set') {
        const newText = argsText.slice(args[0].length).trim();
        if (!newText) {
          await reply(`❓ Nutzung: *${prefix}${name} set <text>*`);
          return;
        }
        if (newText.length > MAX_TEXT_LENGTH) {
          await reply(`⚠️ Der Text ist zu lang (max. ${MAX_TEXT_LENGTH} Zeichen).`);
          return;
        }
        store.updateChat(chatId, { [key]: { text: newText, enabled: true } });
        await reply(`${icon} *${label} gespeichert und aktiviert.*\n\n${newText}`);
        return;
      }

      /* ---- reset --------------------------------------------------- */
      if (action === 'reset') {
        store.updateChat(chatId, { [key]: { text: defaultText, enabled: false } });
        await reply(`${icon} *${label} auf Standard zurückgesetzt.*`);
        return;
      }

      /* ---- test ---------------------------------------------------- */
      if (action === 'test') {
        const values = {
          mention: ctx.sender ? `@${ctx.helpers.digitsOnly(ctx.sender)}` : '{user}',
          name: groupMetadata?.subject || 'Gruppe',
          group: groupMetadata?.subject || 'Gruppe',
          count: groupMetadata?.participants?.length || 0,
        };
        const rendered = renderTemplate(text, values);
        const mentions = ctx.sender ? [ctx.sender] : [];

        try {
          await ctx.send(rendered, mentions.length > 0 ? { mentions } : {});
        } catch (error) {
          logger.warn({ err: error }, 'Testnachricht fehlgeschlagen');
          await reply('⚠️ Die Testnachricht konnte nicht gesendet werden.');
        }
        return;
      }

      await reply(
        `❓ Unbekannte Aktion *${action}*.\nNutzung: *${prefix}${name} [show|on|off|set <text>|test|reset]*`,
      );
    },
  };
}

module.exports = {
  createGreetingCommand,
  renderTemplate,
  PLACEHOLDERS,
  MAX_TEXT_LENGTH,
};
