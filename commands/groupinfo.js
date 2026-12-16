'use strict';

/**
 * !groupinfo – zeigt Informationen über die aktuelle Gruppe.
 */

const { formatTime } = require('../lib/format');

module.exports = {
  name: 'groupinfo',
  aliases: ['gruppeninfo', 'ginfo'],
  description: 'Zeigt Informationen über die aktuelle Gruppe.',
  usage: '!groupinfo',
  category: 'Gruppe',
  groupOnly: true,
  needsMetadata: true,

  async execute(ctx) {
    const { groupMetadata, helpers, reply, prefix } = ctx;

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

    const owner = participants.find((participant) => participant?.admin === 'superadmin');

    const lines = [
      '👥 *Gruppeninformationen*',
      '',
      `*Name:* ${groupMetadata.subject || 'unbekannt'}`,
      `*ID:* ${groupMetadata.id || '–'}`,
      `*Mitglieder:* ${participants.length}`,
      `*Admins:* ${admins.length}`,
    ];

    if (owner) {
      const ownerJid = owner.id || owner.jid || owner.phoneNumber;
      lines.push(`*Gruppen-Owner:* ${ownerJid ? `@${helpers.digitsOnly(ownerJid)}` : 'unbekannt'}`);
    }

    if (groupMetadata.desc) {
      const description = String(groupMetadata.desc).trim();
      const shortened = description.length > 500 ? `${description.slice(0, 500)}…` : description;
      lines.push('', '*Beschreibung:*', shortened);
    }

    if (groupMetadata.creation) {
      const createdAt = Number(groupMetadata.creation) * 1000;
      if (Number.isFinite(createdAt)) {
        lines.push('', `*Erstellt:* ${formatTime(createdAt)}`);
      }
    }

    if (groupMetadata.announce) {
      lines.push('', '📢 _Nur Admins können schreiben._');
    }
    if (groupMetadata.restrict) {
      lines.push('🔒 _Nur Admins können Einstellungen ändern._');
    }

    lines.push('', `ℹ️ Adminliste: *${prefix}admins*`);

    const mentions = owner
      ? [owner.id || owner.jid || owner.phoneNumber].filter(Boolean)
      : [];

    await reply(lines.join('\n'), mentions.length > 0 ? { mentions } : {});
  },
};
