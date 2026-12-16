'use strict';

/**
 * !chat – schaltet den KI-Chatmodus für diesen Chat ein oder aus.
 *
 *   !chat on      → Chatmodus aktivieren (Admin in Gruppen, sonst jeder)
 *   !chat off     → Chatmodus deaktivieren
 *   !chat status  → aktuellen Zustand anzeigen
 *
 * Der Zustand wird pro Chat in data/state.json gespeichert und überlebt
 * damit einen Neustart. Die eigentliche Antwortlogik liegt in
 * lib/chat-mode.js und lib/handler.js.
 */

module.exports = {
  name: 'chat',
  aliases: ['chatmode', 'ki'],
  description: 'Schaltet den KI-Chatmodus für diesen Chat ein oder aus.',
  usage: '!chat <on|off|status>',
  category: 'Chat',
  // In Gruppen wird die Adminrolle geprüft – dafür werden die
  // Gruppenmetadaten benötigt.
  needsMetadata: true,

  async execute(ctx) {
    const { args, chatId, isGroup, isAdmin, isOwner, store, ai, prefix, reply, config } = ctx;

    const action = (args[0] || 'status').toLowerCase();

    /* ---- Rechte: in Gruppen nur Admins/Owner ------------------------ */
    if (isGroup && !isAdmin && !isOwner) {
      await reply('🔒 Nur Gruppen-Admins können den Chatmodus umschalten.');
      return;
    }

    if (action === 'status') {
      const enabled = store.getChat(chatId).chatMode;
      const effective =
        typeof enabled === 'boolean'
          ? enabled
          : config.chatMode.defaultMode === 'all' ||
            (config.chatMode.defaultMode === 'dm' && !isGroup);

      const aiInfo = ai.describe();
      const lines = [
        '💬 *Chatmodus*',
        '',
        `*Status:* ${effective ? 'aktiv ✅' : 'aus ❌'}`,
        `*Quelle:* ${typeof enabled === 'boolean' ? 'eigene Einstellung' : 'Standard'}`,
        `*KI:* ${aiInfo.configured ? `${aiInfo.provider} / ${aiInfo.model}` : 'nicht konfiguriert ⚠️'}`,
      ];

      if (!aiInfo.configured) {
        lines.push('', `⚠️ Ohne KI-Konfiguration kann ich nicht antworten. Siehe *${prefix}help chat*.`);
      }

      await reply(lines.join('\n'));
      return;
    }

    if (action !== 'on' && action !== 'off') {
      await reply(`❓ Nutzung: *${prefix}chat on* · *${prefix}chat off* · *${prefix}chat status*`);
      return;
    }

    const enable = action === 'on';

    if (enable && !ai.describe().configured) {
      await reply(
        '⚠️ Es ist keine KI konfiguriert. Trage zuerst `AI_API_KEY` und `AI_MODEL` in der `.env` ein.',
      );
      return;
    }

    store.updateChat(chatId, { chatMode: enable });

    await reply(
      enable
        ? '✅ *Chatmodus aktiviert.*\nAb jetzt antworte ich hier, wenn ich angesprochen werde.'
        : '❌ *Chatmodus deaktiviert.*\nIch reagiere hier nur noch auf Befehle.',
    );
  },
};
