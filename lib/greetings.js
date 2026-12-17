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

/**
 * Standardtexte – identisch zu den Vorgaben in `commands/welcome.js` und
 * `commands/goodbye.js`. Sie greifen auch dann, wenn eine Gruppe die
 * Begrüßung aktiviert, aber (noch) keinen eigenen Text gesetzt hat.
 */
const DEFAULT_TEXTS = {
  welcome: 'Willkommen in *{group}*, {user}! 🎉',
  goodbye: 'Bis bald, {name}! 👋',
};

/**
 * Erzeugt den Sender, der bei `group-participants.update` tatsächlich
 * Begrüßung/Abschied verschickt.
 *
 * Bis 3.1 war nur die *Verwaltung* der Texte vorhanden (`!welcome on`),
 * aber niemand hat die Nachricht je gesendet – die Einstellung war wirkungslos.
 *
 * Bewusst defensiv:
 *   - nur `add` (Begrüßung) und `remove` (Abschied)
 *   - nur wenn die Gruppe die Funktion ausdrücklich aktiviert hat
 *   - ein Fehler pro Teilnehmer bricht die übrigen nicht ab
 *
 * @param {object} options
 * @param {object} options.store
 * @param {object} options.logger
 * @param {(chatId: string, text: string, options?: object) => Promise<object>} options.sendText
 * @param {(jid: string, force?: boolean) => Promise<object|null>} [options.getGroupMetadata]
 * @returns {{handleParticipantsUpdate: (update: object) => Promise<number>}}
 */
function createGreetingSender({ store, logger, sendText, getGroupMetadata }) {
  /**
   * @param {object} update  Payload von `group-participants.update`
   * @returns {Promise<number>} Anzahl gesendeter Nachrichten
   */
  async function handleParticipantsUpdate(update) {
    const chatId = update?.id;
    const action = update?.action;
    const participants = Array.isArray(update?.participants) ? update.participants : [];

    if (!chatId || participants.length === 0) return 0;

    const key = action === 'add' ? 'welcome' : action === 'remove' ? 'goodbye' : null;
    if (!key) return 0;

    const settings = store.getChat(chatId)[key] || {};
    if (settings.enabled !== true) return 0;

    const template =
      typeof settings.text === 'string' && settings.text.trim() ? settings.text : DEFAULT_TEXTS[key];

    let metadata = null;
    if (typeof getGroupMetadata === 'function') {
      try {
        metadata = await getGroupMetadata(chatId);
      } catch (error) {
        logger?.debug?.({ err: error, chatId }, 'Gruppen-Metadaten für Begrüßung nicht verfügbar');
      }
    }

    const groupName = metadata?.subject || 'die Gruppe';
    const count = metadata?.participants?.length || 0;

    let sent = 0;

    for (const participant of participants) {
      const jid = typeof participant === 'string' ? participant : participant?.id;
      if (!jid) continue;

      const digits = String(jid).replace(/\D/g, '');
      const name = digits ? `+${digits}` : 'Unbekannt';

      const text = renderTemplate(template, {
        mention: digits ? `@${digits}` : '@Mitglied',
        name,
        group: groupName,
        count,
      });

      try {
        await sendText(chatId, text, { mentions: [jid] });
        sent += 1;
      } catch (error) {
        logger?.warn?.({ err: error, chatId, jid }, 'Begrüßung/Abschied konnte nicht gesendet werden');
      }
    }

    return sent;
  }

  return { handleParticipantsUpdate };
}

module.exports = {
  createGreetingCommand,
  createGreetingSender,
  renderTemplate,
  DEFAULT_TEXTS,
  PLACEHOLDERS,
  MAX_TEXT_LENGTH,
};
