'use strict';

/**
 * !groupconfig – konfigurierbares Gruppenprofil & Moderationsregeln.
 *
 *   !groupconfig                          → Übersicht
 *   !groupconfig title <titel>
 *   !groupconfig description <text>
 *   !groupconfig welcometext <text>
 *   !groupconfig rules <regel1> | <regel2> ...
 *   !groupconfig antispam on|off
 *   !groupconfig floodlimit <zahl>
 *   !groupconfig deletespam on|off
 */

function parseToggle(value) {
  const normalized = String(value || '').toLowerCase().trim();
  if (['on', 'an', 'ein', 'true', '1', 'ja', 'yes', 'aktiv'].includes(normalized)) return true;
  if (['off', 'aus', 'false', '0', 'nein', 'no', 'inaktiv'].includes(normalized)) return false;
  return null;
}

module.exports = {
  name: 'groupconfig',
  aliases: ['gruppenconfig', 'gconfig', 'gruppenprofil'],
  description: 'Konfiguriert Gruppenprofil und Moderationsregeln.',
  usage: '!groupconfig [option wert]',
  category: 'Gruppe',
  groupOnly: true,
  adminOnly: true,

  async execute(ctx) {
    const { chatId, groups, args, argsText, prefix, reply } = ctx;

    if (!groups) {
      await reply('⚠️ Der Gruppendienst ist nicht verfügbar.');
      return;
    }

    const profile = groups.getProfile(chatId);

    if (args.length === 0) {
      const lines = [
        '⚙️ *Gruppenprofil*',
        '',
        `🏷️ *Titel:* ${profile.title || '—'}`,
        `📝 *Beschreibung:* ${profile.description || '—'}`,
        `👋 *Begrüßungstext:* ${profile.welcomeText || '—'}`,
        `📜 *Regeln:* ${profile.rules.length > 0 ? profile.rules.length : 0}`,
        '',
        '🛡️ *Moderation:*',
        `• Antispam: ${profile.moderation.antispam ? 'an ✅' : 'aus ❌'}`,
        `• Flood-Limit: ${profile.moderation.floodLimit} Nachrichten / ${Math.round(profile.moderation.floodWindowMs / 1000)}s`,
        `• Spam löschen: ${profile.moderation.deleteSpam ? 'an ✅' : 'aus ❌'}`,
        '',
        `Ändern: *${prefix}groupconfig <option> <wert>*`,
      ];
      await reply(lines.join('\n'));
      return;
    }

    const option = args[0].toLowerCase();
    const value = argsText.slice(args[0].length).trim();

    if (option === 'title' || option === 'titel') {
      groups.setProfile(chatId, { title: value });
      await reply(`🏷️ Titel gesetzt: *${value || '—'}*`);
      return;
    }

    if (option === 'description' || option === 'beschreibung') {
      groups.setProfile(chatId, { description: value });
      await reply(`📝 Beschreibung gesetzt.`);
      return;
    }

    if (option === 'welcometext' || option === 'begrüßung' || option === 'begruessung') {
      groups.setProfile(chatId, { welcomeText: value });
      await reply(`👋 Begrüßungstext gesetzt.`);
      return;
    }

    if (option === 'rules' || option === 'regeln') {
      const rules = value.split('|').map((rule) => rule.trim()).filter(Boolean);
      groups.setProfile(chatId, { rules });
      await reply(`📜 ${rules.length} Regel(n) gespeichert.`);
      return;
    }

    if (option === 'antispam') {
      const desired = parseToggle(args[1]);
      if (desired === null) {
        await reply(`❓ Nutzung: *${prefix}groupconfig antispam on|off*`);
        return;
      }
      groups.setProfile(chatId, { moderation: { antispam: desired } });
      await reply(`🛡️ Antispam ${desired ? 'aktiviert ✅' : 'deaktiviert ❌'}.`);
      return;
    }

    if (option === 'deletespam') {
      const desired = parseToggle(args[1]);
      if (desired === null) {
        await reply(`❓ Nutzung: *${prefix}groupconfig deletespam on|off*`);
        return;
      }
      groups.setProfile(chatId, { moderation: { deleteSpam: desired } });
      await reply(`🗑️ Spam-Löschung ${desired ? 'aktiviert ✅' : 'deaktiviert ❌'}.`);
      return;
    }

    if (option === 'floodlimit') {
      const limit = Number(args[1]);
      if (!Number.isFinite(limit)) {
        await reply(`❓ Nutzung: *${prefix}groupconfig floodlimit <zahl>*`);
        return;
      }
      groups.setProfile(chatId, { moderation: { floodLimit: limit } });
      await reply(`🌊 Flood-Limit auf *${groups.getProfile(chatId).moderation.floodLimit}* gesetzt.`);
      return;
    }

    await reply(
      [
        `❓ Unbekannte Option *${args[0]}*.`,
        '',
        `*Verfügbar:* title, description, welcometext, rules, antispam, floodlimit, deletespam`,
      ].join('\n'),
    );
  },
};
