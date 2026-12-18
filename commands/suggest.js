'use strict';

/**
 * !suggest – kontextabhängige Befehlsvorschläge.
 *
 *   !suggest              → meistgenutzte Befehle
 *   !suggest <text>       → passende Befehle zu einer Eingabe
 *
 * Arbeitet vollständig lokal (lib/intelligence.js), ohne AI_API_KEY.
 */

module.exports = {
  name: 'suggest',
  aliases: ['vorschlag', 'vorschläge', 'tipp'],
  description: 'Schlägt passende Befehle zu einer Eingabe vor.',
  usage: '!suggest [text]',
  category: 'Intelligence',

  async execute(ctx) {
    const { argsText, intelligence, prefix, reply } = ctx;

    if (!intelligence) {
      await reply('⚠️ Syrak Intelligence ist nicht verfügbar.');
      return;
    }

    const query = argsText.trim();
    const suggestions = intelligence.suggest(query, 6);

    if (suggestions.length === 0) {
      await reply(
        query
          ? `ℹ️ Zu *${query}* habe ich keinen passenden Befehl gefunden.\n\nTipp: *${prefix}menu* zeigt alle Befehle.`
          : `ℹ️ Noch keine Nutzungsdaten. Schau dir *${prefix}menu* an.`,
      );
      return;
    }

    const lines = [query ? `💡 *Vorschläge zu „${query}"*` : '💡 *Beliebte Befehle*', ''];
    for (const item of suggestions) {
      lines.push(`• *${prefix}${item.name}* – ${item.description || 'Kein Beschreibungstext'}`);
    }
    lines.push('', `Mehr: *${prefix}help <befehl>*`);
    await reply(lines.join('\n'));
  },
};
