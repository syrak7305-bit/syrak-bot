'use strict';

/**
 * !ai – Syrak AI Core direkt aus dem Chat steuern.
 *
 *   !ai                 → Übersicht (Status + Fähigkeiten)
 *   !ai status          → Konfiguration ohne Secrets
 *   !ai ask <Frage>     → KI fragen (auch als Antwort auf eine Nachricht)
 *   !ai transcribe      → Sprachnachricht (Antwort darauf) transkribieren
 *
 * Alle KI-Funktionen sind optional. Ohne API-Key antwortet der Befehl
 * ehrlich, dass die KI nicht konfiguriert ist – es werden niemals
 * erfundene Antworten als Fakten ausgegeben.
 */

module.exports = {
  name: 'ai',
  aliases: ['aicore'],
  description: 'Zeigt den Status der KI oder stellt eine Frage an die Syrak AI Core.',
  usage: '!ai [status|ask <Frage>|transcribe]',
  category: 'Chat',

  async execute(ctx) {
    const { args, argsText, ai, prefix, reply, helpers, logger, config } = ctx;

    const action = String(args[0] || 'status').toLowerCase();
    const settings = typeof ai.getSettings === 'function' ? ai.getSettings() : ai.describe();

    /* ---- Status / Übersicht ------------------------------------------ */
    if (action === 'status' || action === 'info' || action === 'settings') {
      const lines = [
        '🤖 *Syrak AI Core*',
        '',
        `*Status:* ${settings.configured ? 'konfiguriert ✅' : 'nicht konfiguriert ⚠️'}`,
        `*Anbieter:* ${settings.provider}`,
        `*Modell:* ${settings.model || '–'}`,
        `*API-Key:* ${settings.hasApiKey ? 'gesetzt ✅' : 'nicht gesetzt'}`,
        `*Sprachnachrichten:* ${settings.transcriptionConfigured ? `aktiv (${settings.transcribeModel}) ✅` : 'nicht konfiguriert'}`,
      ];

      if (!settings.configured) {
        lines.push(
          '',
          `⚠️ Trage \`AI_API_KEY\`, \`AI_MODEL\` und \`AI_BASE_URL\` in der \`.env\` ein, um mich zu aktivieren.`,
        );
      } else {
        lines.push(
          '',
          `Stell mir eine Frage mit *${prefix}ai ask <Frage>* oder aktiviere den Chatmodus mit *${prefix}chat on*.`,
        );
      }

      await reply(lines.join('\n'));
      return;
    }

    /* ---- Frage an die KI --------------------------------------------- */
    if (action === 'ask' || action === 'frage' || action === 'frag') {
      if (!settings.configured) {
        await reply(
          '⚠️ Es ist keine KI konfiguriert. Trage `AI_API_KEY`, `AI_MODEL` und `AI_BASE_URL` in der `.env` ein.',
        );
        return;
      }

      let question = argsText.trim();

      // Ohne Text: die zitierte Nachricht als Frage verwenden
      if (!question && helpers.getQuotedMessage) {
        const quoted = helpers.getQuotedMessage(ctx.msg);
        if (quoted) question = (helpers.extractText ? helpers.extractText(quoted) : '') || '';
      }

      if (!question) {
        await reply(`❓ Nutzung: *${prefix}ai ask <Frage>* – oder antworte auf eine Nachricht.`);
        return;
      }

      if (question.length > 4000) {
        await reply('⚠️ Die Frage ist zu lang (max. 4000 Zeichen).');
        return;
      }

      try {
        const answer = await ai.ask(question, { maxTokens: 500, temperature: 0.5 });
        await reply(`🤖 ${answer}`);
      } catch (error) {
        logger.warn({ err: error }, 'AI-Frage fehlgeschlagen');
        const message =
          error && error.code === 'not_configured'
            ? '⚠️ Es ist keine KI konfiguriert.'
            : '⚠️ Die KI ist gerade nicht erreichbar. Bitte versuche es später erneut.';
        await reply(message);
      }
      return;
    }

    /* ---- Sprachnachricht transkribieren ------------------------------ */
    if (action === 'transcribe' || action === 'transkript' || action === 'voice') {
      if (!settings.transcriptionConfigured) {
        await reply(
          '⚠️ Die Transkription von Sprachnachrichten ist nicht konfiguriert. Setze `AI_TRANSCRIBE_MODEL` in der `.env`.',
        );
        return;
      }

      if (!ctx.voice) {
        await reply('⚠️ Die Sprachnachrichten-Funktion ist nicht verfügbar.');
        return;
      }

      // getQuotedMessage liefert bereits den entpackten Inhalt der zitierten
      // Nachricht (z. B. `{ audioMessage: {...} }`).
      const quotedContent = helpers.getQuotedMessage ? helpers.getQuotedMessage(ctx.msg) : null;
      const audioInfo = quotedContent ? ctx.voice.getAudioInfo(quotedContent) : null;

      if (!quotedContent || !audioInfo) {
        await reply(
          `❓ Antworte mit *${prefix}ai transcribe* auf eine Sprachnachricht, um sie zu transkribieren.`,
        );
        return;
      }

      // Für den Download braucht Baileys die vollständige Nachricht inkl. Key.
      // Die zitierte Nachricht liegt im Kontext als `quotedMessage` – wir
      // bauen daraus ein minimales Nachrichtenobjekt mit dem Chat als remoteJid.
      const contextInfo = helpers.getContextInfo ? helpers.getContextInfo(ctx.msg) : null;

      const fakeMsg = {
        key: {
          remoteJid: ctx.chatId,
          id: contextInfo?.stanzaId || undefined,
          fromMe: false,
          participant: contextInfo?.participant || undefined,
        },
        message: quotedContent,
      };

      const result = await ctx.voice.transcribeMessage(ctx.sock, fakeMsg, quotedContent);

      if (!result.ok) {
        await reply(`⚠️ ${result.error}`);
        return;
      }

      await reply(`🎙️ *Transkript*\n\n${result.text}`);
      return;
    }

    await reply(
      `❓ Nutzung: *${prefix}ai* · *${prefix}ai status* · *${prefix}ai ask <Frage>* · *${prefix}ai transcribe*`,
    );
  },
};
