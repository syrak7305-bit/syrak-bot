'use strict';

/**
 * !preferences – persönliche/chatbezogene Einstellungen der Intelligence.
 *
 *   !preferences
 *   !preferences language de
 *   !preferences suggestions on|off
 *   !preferences autohelp on|off
 *   !preferences concise on|off
 *   !preferences localanswers on|off
 *
 * Die Einstellungen werden pro Chat im Store gespeichert
 * (chat.preferences) und überleben Neustarts.
 */

const TOGGLES = [
  { key: 'suggestions', label: 'Befehlsvorschläge' },
  { key: 'autoHelp', label: 'Automatische Hilfe' },
  { key: 'concise', label: 'Kurze Antworten' },
  { key: 'localAnswers', label: 'Lokale Antworten' },
];

function parseToggle(value) {
  const normalized = String(value || '').toLowerCase().trim();
  if (['on', 'an', 'ein', 'true', '1', 'ja', 'yes', 'aktiv'].includes(normalized)) return true;
  if (['off', 'aus', 'false', '0', 'nein', 'no', 'inaktiv'].includes(normalized)) return false;
  return null;
}

module.exports = {
  name: 'preferences',
  aliases: ['prefs', 'einstellungen_ki', 'präferenzen'],
  description: 'Zeigt und ändert die Intelligence-Einstellungen dieses Chats.',
  usage: '!preferences [option on|off]',
  category: 'Intelligence',

  async execute(ctx) {
    const { args, chatId, intelligence, prefix, reply } = ctx;

    if (!intelligence) {
      await reply('⚠️ Syrak Intelligence ist nicht verfügbar.');
      return;
    }

    const prefs = intelligence.getPreferences(chatId);

    if (args.length === 0) {
      const lines = ['🧠 *Intelligence-Einstellungen*', ''];
      lines.push(`🌐 Sprache: *${prefs.language}*`);
      for (const toggle of TOGGLES) {
        lines.push(`${prefs[toggle.key] ? '✅' : '❌'} ${toggle.label}: *${prefs[toggle.key] ? 'an' : 'aus'}*`);
      }
      lines.push('', `Ändern: *${prefix}preferences <option> on|off*`);
      await reply(lines.join('\n'));
      return;
    }

    const option = args[0].toLowerCase();

    if (option === 'language' || option === 'sprache') {
      const result = intelligence.setPreferences(chatId, { language: args[1] });
      await reply(result.ok ? `🌐 Sprache auf *${result.preferences.language}* gesetzt.` : `⚠️ ${result.error}`);
      return;
    }

    const toggle = TOGGLES.find((item) => item.key.toLowerCase() === option || item.label.toLowerCase() === option);
    if (!toggle) {
      await reply(
        [
          `❓ Unbekannte Option *${args[0]}*.`,
          '',
          `*Verfügbar:* language, ${TOGGLES.map((t) => t.key).join(', ')}`,
        ].join('\n'),
      );
      return;
    }

    const desired = parseToggle(args[1]);
    if (desired === null) {
      await reply(`❓ Nutzung: *${prefix}preferences ${toggle.key} on|off*`);
      return;
    }

    const result = intelligence.setPreferences(chatId, { [toggle.key]: desired });
    if (!result.ok) {
      await reply(`⚠️ ${result.error}`);
      return;
    }
    await reply(`${desired ? '✅' : '❌'} ${toggle.label} ist jetzt *${desired ? 'an' : 'aus'}*.`);
  },
};
