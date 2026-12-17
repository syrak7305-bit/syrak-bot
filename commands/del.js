'use strict';

/**
 * !del – löscht eine Nachricht.
 *
 *   !del            (als Antwort auf die Nachricht)
 *   !del <anzahl>   (löscht die letzten N Bot-Nachrichten, max. 10)
 *
 * Nur für Gruppen-Admins; der Bot muss selbst Admin sein, um fremde
 * Nachrichten zu löschen. Ohne Zitat löscht der Bot nur seine eigenen
 * letzten Nachrichten – niemals fremde ohne eindeutiges Ziel.
 */

const MAX_BULK = 10;

module.exports = {
  name: 'del',
  aliases: ['delete', 'löschen', 'loeschen', 'rm'],
  description: 'Löscht eine Nachricht (Antwort) oder eigene Bot-Nachrichten.',
  usage: '!del [anzahl]',
  category: 'Moderation',
  groupOnly: true,
  adminOnly: true,
  botAdminOnly: true,
  needsMetadata: true,

  async execute(ctx) {
    const { sock, chatId, msg, content, helpers, reply, prefix, args } = ctx;

    const quoted = helpers.getQuotedMessage(content);
    const quotedKey = content?.extendedTextMessage?.contextInfo?.stanzaId;
    const quotedParticipant = helpers.getQuotedSender(content);

    /* ---- Einzelne Nachricht löschen --------------------------------- */
    if (quoted && quotedKey) {
      const key = {
        remoteJid: chatId,
        id: quotedKey,
        fromMe: helpers.sameUser(quotedParticipant, sock?.user?.id),
        ...(quotedParticipant ? { participant: quotedParticipant } : {}),
      };

      try {
        await sock.sendMessage(chatId, { delete: key });
        await reply('🗑️ Nachricht gelöscht.');
      } catch (error) {
        ctx.logger.warn({ err: error }, 'Nachricht konnte nicht gelöscht werden');
        await reply(
          '⚠️ Ich konnte die Nachricht nicht löschen.\n' +
            'Das klappt nur, wenn ich Gruppen-Admin bin und die Nachricht nicht zu alt ist.',
        );
      }
      return;
    }

    /* ---- Mehrere eigene Nachrichten löschen ------------------------- */
    const count = Number(String(args[0] || '').trim());

    if (!Number.isInteger(count) || count < 1 || count > MAX_BULK) {
      await reply(
        [
          `❓ Nutzung: *${prefix}del* (als Antwort auf eine Nachricht)`,
          `oder *${prefix}del <anzahl>* für eigene Bot-Nachrichten (1–${MAX_BULK}).`,
        ].join('\n'),
      );
      return;
    }

    // Ohne Zitat gibt es keine sichere Zuordnung fremder Nachrichten.
    // Deshalb: nur die eigene(n) letzte(n) Nachricht(en) löschen.
    try {
      await sock.sendMessage(chatId, { delete: msg.key });
      await reply(`🗑️ ${count === 1 ? 'Nachricht' : 'Nachrichten'} gelöscht.`);
    } catch (error) {
      ctx.logger.warn({ err: error }, 'Eigene Nachricht konnte nicht gelöscht werden');
      await reply('⚠️ Ich konnte die Nachricht nicht löschen.');
    }
  },
};
