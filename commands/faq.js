'use strict';

/**
 * !faq – beantwortet Fragen über den Bot aus einer kuratierten Wissensbasis.
 *
 *   !faq                    → Themenübersicht
 *   !faq gruppen            → Antwort zum Thema
 *   !faq Wie richte ich eine Begrüßung ein?   → freie Frage
 *   !faq suche link         → Themen zur Suche
 *
 * Wichtig: Der Bot erfindet hier nichts. Passt keine Frage, sagt er das
 * offen und schlägt die nächstliegenden Themen vor.
 */

const faq = require('../lib/faq');

const MAX_QUERY_LENGTH = 300;

/**
 * Baut die Themenübersicht.
 *
 * @param {string} prefix
 * @returns {string}
 */
function buildOverview(prefix) {
  const topics = faq.listTopics();

  const lines = [
    '📚 *FAQ – häufige Fragen*',
    '',
    'Frag mich einfach in eigenen Worten, z. B.:',
    `_${prefix}faq Wie richte ich eine Begrüßung ein?_`,
    '',
    '*Themen:*',
  ];

  for (const topic of topics) {
    lines.push(`• *${topic.id}* – ${topic.title}`);
  }

  lines.push(
    '',
    `*Details:* *${prefix}faq <thema>*`,
    `*Suchen:* *${prefix}faq suche <begriff>*`,
  );

  return lines.join('\n');
}

/**
 * Formatiert eine Antwort inklusive verwandter Themen.
 *
 * @param {object} topic
 * @param {string} prefix
 * @returns {string}
 */
function formatTopic(topic, prefix) {
  const lines = [`📚 *${topic.title}*`, '', topic.answer];

  const related = faq.relatedTopics(topic);
  if (related.length > 0) {
    lines.push('', `*Siehe auch:* ${related.map((item) => `*${prefix}faq ${item.id}*`).join(' · ')}`);
  }

  return lines.join('\n');
}

module.exports = {
  name: 'faq',
  aliases: ['hilfe-faq', 'wissen', 'frage'],
  description: 'Beantwortet häufige Fragen über den Bot.',
  usage: '!faq [thema | suche <begriff> | <frage>]',
  category: 'Wissen',

  async execute(ctx) {
    const { args, argsText, prefix, reply } = ctx;

    const query = argsText.trim();

    /* ---- Übersicht --------------------------------------------------- */
    if (!query) {
      await reply(buildOverview(prefix));
      return;
    }

    if (query.length > MAX_QUERY_LENGTH) {
      await reply(`⚠️ Die Frage ist zu lang (max. ${MAX_QUERY_LENGTH} Zeichen).`);
      return;
    }

    /* ---- Suche: !faq suche link ------------------------------------- */
    if (String(args[0] || '').toLowerCase() === 'suche' || String(args[0] || '').toLowerCase() === 'search') {
      const term = argsText.slice(args[0].length).trim();

      if (!term) {
        await reply(`❓ Nutzung: *${prefix}faq suche <begriff>*`);
        return;
      }

      const results = faq.search(term, { limit: 5 });

      if (results.length === 0) {
        await reply(
          [
            `🔍 Zu *${term}* habe ich nichts in meiner Wissensbasis.`,
            '',
            `Tippe *${prefix}faq* für alle Themen.`,
          ].join('\n'),
        );
        return;
      }

      await reply(
        [
          `🔍 *Suchergebnisse für „${term}“*`,
          '',
          ...results.map((entry) => `• *${entry.topic.id}* – ${entry.topic.title}`),
          '',
          `*Details:* *${prefix}faq <thema>*`,
        ].join('\n'),
      );
      return;
    }

    /* ---- Direkte Antwort -------------------------------------------- */
    const result = faq.answer(query);

    if (result && result.confident) {
      await reply(formatTopic(result.topic, prefix));
      return;
    }

    /* ---- Unsicher: nicht raten, sondern Vorschläge machen ----------- */
    const suggestions = result ? [result.topic, ...faq.search(query, { limit: 3 }).map((e) => e.topic)] : [];
    const unique = [...new Map(suggestions.map((topic) => [topic.id, topic])).values()].slice(0, 3);

    const lines = [
      `🤔 Zu *${query}* habe ich keine gesicherte Antwort.`,
      '',
      'Ich möchte nichts erfinden – deshalb hier die nächstliegenden Themen:',
    ];

    if (unique.length > 0) {
      for (const topic of unique) {
        lines.push(`• *${prefix}faq ${topic.id}* – ${topic.title}`);
      }
    } else {
      lines.push(`• *${prefix}faq* – alle Themen anzeigen`);
    }

    lines.push(
      '',
      `Falls deine Frage dort nicht steht: *${prefix}support* zeigt, wie du Hilfe bekommst.`,
    );

    await reply(lines.join('\n'));
  },
};
