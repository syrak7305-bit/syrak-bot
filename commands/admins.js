'use strict';

/**
 * !admins – listet alle Admins der Gruppe auf.
 */

module.exports = {
  name: 'admins',
  aliases: ['adminlist', 'adminsliste'],
  description: 'Listet alle Admins der Gruppe auf.',
  usage: '!admins',
  category: 'Gruppe',
  groupOnly: true,
  needsMetadata: true,

  async execute(ctx) {
    const { groupMetadata, helpers, reply } = ctx;

    if (!groupMetadata) {
      await reply('⚠️ Gruppeninformationen konnten nicht geladen werden.');
      return;
    }

    const participants = Array.isArray(groupMetadata.participants)
      ? groupMetadata.participants
      : [];

    const admins = participants.filter((participant) => {
      const admin = participant?.admin;
      return admin === 'admin' || admin === 'superadmin';
    });

    if (admins.length === 0) {
      await reply('ℹ️ In dieser Gruppe sind keine Admins hinterlegt.');
      return;
    }

    const mentions = [];
    const lines = [`🛡️ *Admins in ${groupMetadata.subject || 'dieser Gruppe'}* (${admins.length})`, ''];

    admins.forEach((participant, index) => {
      const jid = participant.id || participant.jid || participant.phoneNumber;
      if (!jid) return;

      const isOwner = participant.admin === 'superadmin';
      const number = helpers.digitsOnly(jid);
      const name = participant.name || participant.notify || null;

      mentions.push(jid);
      lines.push(
        `${index + 1}. @${number}${name ? ` (${name})` : ''}${isOwner ? ' 👑' : ''}`,
      );
    });

    if (mentions.length === 0) {
      await reply('⚠️ Es konnten keine Admin-Nummern ermittelt werden.');
      return;
    }

    await reply(lines.join('\n'), { mentions });
  },
};
