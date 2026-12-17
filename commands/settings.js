'use strict';

/**
 * !settings – Gruppen-Einstellungen auf einen Blick verwalten.
 *
 *   !settings                 → Übersicht
 *   !settings antilink on     → Antilink aktivieren
 *   !settings welcome off     → Begrüßung deaktivieren
 *   !settings chatmode on     → Chat-Modus in dieser Gruppe
 *
 * Alle Werte liegen im Store unter dem jeweiligen Chat und überleben
 * einen Neustart. Die Befehle `!welcome`, `!goodbye`, `!antilink` und `!chat`
 * schreiben dieselben Schlüssel – es gibt also keine widersprüchlichen
 * Einstellungen.
 */

const SETTINGS = [
  {
    key: 'welcome',
    label: 'Begrüßung',
    icon: '👋',
    description: 'Begrüßt neue Mitglieder',
    read: (chat) => chat.welcome?.enabled === true,
    write: (chat, enabled) => ({ welcome: { ...(chat.welcome || {}), enabled } }),
    command: 'welcome',
  },
  {
    key: 'goodbye',
    label: 'Abschied',
    icon: '👋',
    description: 'Verabschiedet Mitglieder',
    read: (chat) => chat.goodbye?.enabled === true,
    write: (chat, enabled) => ({ goodbye: { ...(chat.goodbye || {}), enabled } }),
    command: 'goodbye',
  },
  {
    key: 'antilink',
    label: 'Antilink',
    icon: '🔗',
    description: 'Entfernt Links von Nicht-Admins',
    read: (chat) => chat.antilink?.enabled === true,
    write: (chat, enabled) => ({ antilink: { ...(chat.antilink || {}), enabled } }),
    command: 'antilink',
  },
  {
    key: 'chatmode',
    label: 'Chat-Modus',
    icon: '💬',
    description: 'Bot antwortet ohne Befehl (braucht KI)',
    read: (chat) => chat.chatMode === true,
    write: (chat, enabled) => ({ chatMode: enabled }),
    command: 'chat',
  },
];

const BY_KEY = new Map(SETTINGS.map((setting) => [setting.key, setting]));

/**
 * Findet eine Einstellung anhand von Schlüssel oder Label.
 *
 * @param {string} query
 * @returns {object|null}
 */
function findSetting(query) {
  const value = String(query || '').toLowerCase().trim();
  if (!value) return null;

  if (BY_KEY.has(value)) return BY_KEY.get(value);

  return (
    SETTINGS.find(
      (setting) =>
        setting.label.toLowerCase() === value ||
        setting.key.startsWith(value) ||
        setting.command === value,
    ) || null
  );
}

/**
 * Erkennt Wahrheitswerte.
 *
 * @param {string} value
 * @returns {boolean|null}
 */
function parseToggle(value) {
  const normalized = String(value || '').toLowerCase().trim();
  if (['on', 'an', 'ein', 'true', '1', 'ja', 'yes', 'aktiv'].includes(normalized)) return true;
  if (['off', 'aus', 'false', '0', 'nein', 'no', 'inaktiv'].includes(normalized)) return false;
  return null;
}

module.exports = {
  name: 'settings',
  aliases: ['einstellungen', 'optionen', 'config'],
  description: 'Zeigt und ändert die Einstellungen dieser Gruppe.',
  usage: '!settings [option on|off]',
  category: 'Gruppe',
  groupOnly: true,
  adminOnly: true,
  needsMetadata: true,

  async execute(ctx) {
    const { chatId, store, prefix, reply, args } = ctx;

    const chat = store.getChat(chatId);

    /* ---- Übersicht --------------------------------------------------- */
    if (args.length === 0) {
      const lines = [
        '⚙️ *Gruppen-Einstellungen*',
        '',
        `👥 *Gruppe:* ${ctx.groupMetadata?.subject || chatId}`,
        '',
      ];

      for (const setting of SETTINGS) {
        const enabled = setting.read(chat);
        lines.push(
          `${setting.icon} *${setting.label}:* ${enabled ? 'an ✅' : 'aus ❌'}\n   _${setting.description}_`,
        );
      }

      lines.push(
        '',
        `*Ändern:* *${prefix}settings <option> on|off*`,
        `*Beispiel:* *${prefix}settings antilink on*`,
      );

      await reply(lines.join('\n'));
      return;
    }

    /* ---- Ändern ------------------------------------------------------ */
    const setting = findSetting(args[0]);

    if (!setting) {
      await reply(
        [
          `❓ Unbekannte Option *${args[0]}*.`,
          '',
          `*Verfügbar:* ${SETTINGS.map((item) => `*${item.key}*`).join(', ')}`,
        ].join('\n'),
      );
      return;
    }

    const desired = parseToggle(args[1]);

    if (desired === null) {
      const current = setting.read(chat);
      await reply(
        [
          `${setting.icon} *${setting.label}* ist ${current ? 'an ✅' : 'aus ❌'}.`,
          '',
          `*Ändern:* *${prefix}settings ${setting.key} on* oder *${prefix}settings ${setting.key} off*`,
        ].join('\n'),
      );
      return;
    }

    store.updateChat(chatId, setting.write(chat, desired));

    await reply(
      [
        `${setting.icon} *${setting.label}* ist jetzt ${desired ? 'an ✅' : 'aus ❌'}.`,
        '',
        `_Tipp: *${prefix}${setting.command}* bietet weitere Optionen._`,
      ].join('\n'),
    );
  },
};
