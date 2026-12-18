'use strict';

/**
 * ============================================================================
 *  SyrakBot 5.0 – Syrak Intelligence
 * ============================================================================
 *
 *  Ein lokaler, regelbasierter Intelligence-Core. Er arbeitet vollständig
 *  ohne AI_API_KEY und deckt ab:
 *
 *    - kontextabhängige Befehlsvorschläge (Fuzzy-Matching)
 *    - Erkennung unbekannter Befehle
 *    - intelligente Hilfe
 *    - automatische Fehlerdiagnose
 *    - Nutzungsanalyse
 *    - individuelle Einstellungen pro Chat
 *    - lokale regelbasierte Antworten
 *
 *  Der optionale AI-Core (lib/ai.js) bleibt austauschbar und wird nur dort
 *  genutzt, wo tatsächlich ein Sprachmodell gebraucht wird.
 */

const { getUniqueCommands } = require('./command-loader');

/* -------------------------------------------------------------------------- */
/*  Text-Helfer                                                               */
/* -------------------------------------------------------------------------- */

/**
 * Normalisiert Text für Vergleiche.
 *
 * @param {string} value
 * @returns {string}
 */
function normalize(value) {
  return String(value || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/**
 * Levenshtein-Distanz zweier Strings.
 *
 * @param {string} a
 * @param {string} b
 * @returns {number}
 */
function levenshtein(a, b) {
  const s = String(a || '');
  const t = String(b || '');
  if (s === t) return 0;
  if (!s.length) return t.length;
  if (!t.length) return s.length;

  let previous = Array.from({ length: t.length + 1 }, (_, i) => i);

  for (let i = 1; i <= s.length; i += 1) {
    const current = [i];
    for (let j = 1; j <= t.length; j += 1) {
      const cost = s[i - 1] === t[j - 1] ? 0 : 1;
      current[j] = Math.min(
        previous[j] + 1,
        current[j - 1] + 1,
        previous[j - 1] + cost,
      );
    }
    previous = current;
  }

  return previous[t.length];
}

/**
 * Ähnlichkeit zwischen 0 und 1.
 *
 * @param {string} a
 * @param {string} b
 * @returns {number}
 */
function similarity(a, b) {
  const max = Math.max(String(a || '').length, String(b || '').length);
  if (max === 0) return 1;
  return 1 - levenshtein(a, b) / max;
}

/* -------------------------------------------------------------------------- */
/*  Lokale Antwortregeln                                                      */
/* -------------------------------------------------------------------------- */

const LOCAL_RULES = [
  {
    id: 'greeting',
    patterns: [/^(hi|hallo|hey|moin|servus|guten (morgen|tag|abend))\b/i],
    answer: (ctx) => `Hallo${ctx.senderName ? ` ${ctx.senderName}` : ''}! 👋 Ich bin ${ctx.botName}. Schreib *${ctx.prefix}help* für alle Befehle.`,
  },
  {
    id: 'thanks',
    patterns: [/\b(danke|dankeschön|thx|thanks)\b/i],
    answer: () => 'Gern geschehen! 😊',
  },
  {
    id: 'bye',
    patterns: [/^(tschüss|bye|ciao|bis später)\b/i],
    answer: () => 'Bis bald! 👋',
  },
  {
    id: 'help',
    patterns: [/^(hilfe|help|was kannst du|befehle)\b/i],
    answer: (ctx) => `Schreib *${ctx.prefix}help* für die Befehlsübersicht oder *${ctx.prefix}menu* für das Menü.`,
  },
  {
    id: 'time',
    patterns: [/\b(wie spät|uhrzeit|wie viel uhr)\b/i],
    answer: (ctx) => `Es ist ${ctx.time} Uhr.`,
  },
  {
    id: 'date',
    patterns: [/\b(welcher tag|welches datum|datum heute)\b/i],
    answer: (ctx) => `Heute ist ${ctx.date}.`,
  },
  {
    id: 'status',
    patterns: [/\b(bist du online|bist du da|status)\b/i],
    answer: (ctx) => `✅ ${ctx.botName} ist online und einsatzbereit.`,
  },
];

/* -------------------------------------------------------------------------- */
/*  Service                                                                   */
/* -------------------------------------------------------------------------- */

/**
 * @param {object} options
 * @param {object} options.config
 * @param {object} options.logger
 * @param {object} options.store
 * @param {object|null} [options.ai]
 * @param {() => Map<string, object>} options.getCommands
 * @param {object|null} [options.telemetry]
 * @param {() => object} [options.getStats]
 * @param {() => object|null} [options.getModules]
 * @param {() => object|null} [options.getDashboard]
 */
function createIntelligence(options) {
  const {
    config,
    logger,
    store,
    ai = null,
    getCommands,
    telemetry = null,
    getStats = () => ({}),
    getModules = () => null,
    getDashboard = () => null,
  } = options;

  /* ------------------------------------------------------------------ */
  /*  Befehlsvorschläge                                                  */
  /* ------------------------------------------------------------------ */

  /**
   * Liefert kontextabhängige Befehlsvorschläge.
   *
   * @param {string} input
   * @param {number} [limit]
   * @returns {object[]}
   */
  function suggest(input, limit = 5) {
    const registry = getCommands ? getCommands() : new Map();
    const unique = getUniqueCommands(registry);
    const query = normalize(input);

    if (!query) {
      // Ohne Eingabe: meistgenutzte Befehle aus der Nutzungsstatistik
      const stats = getStats() || {};
      const byCommand = stats.byCommand || {};
      return unique
        .map((command) => ({ ...command, score: byCommand[command.name] || 0 }))
        .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name, 'de'))
        .slice(0, limit)
        .map(({ command, ...rest }) => rest);
    }

    const scored = [];

    for (const command of unique) {
      const names = [command.name, ...(command.aliases || [])];
      let best = 0;
      let matched = null;

      for (const candidate of names) {
        const normalizedCandidate = normalize(candidate);
        if (!normalizedCandidate) continue;

        let score = similarity(query, normalizedCandidate);
        if (normalizedCandidate.startsWith(query)) score += 0.25;
        else if (normalizedCandidate.includes(query)) score += 0.12;

        const description = normalize(command.description || '');
        if (description.includes(query)) score += 0.08;

        if (score > best) {
          best = score;
          matched = candidate;
        }
      }

      if (best > 0.25) {
        scored.push({ ...command, score: Math.min(1, best), matchedAlias: matched });
      }
    }

    return scored
      .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name, 'de'))
      .slice(0, limit);
  }

  /**
   * Formatiert einen Vorschlagstext für unbekannte Befehle.
   *
   * @param {string} input
   * @returns {string}
   */
  function unknownCommandText(input) {
    const suggestions = suggest(input, 3);
    if (suggestions.length === 0) {
      return (
        `❓ Unbekannter Befehl *${config.prefix}${input}*.\n` +
        `Schreib *${config.prefix}help* für alle Befehle.`
      );
    }

    const lines = [`❓ Unbekannter Befehl *${config.prefix}${input}*.`, '', 'Meintest du:'];
    for (const item of suggestions) {
      lines.push(`• *${config.prefix}${item.name}* – ${item.description || 'kein Beschreibungstext'}`);
    }
    lines.push('', `Schreib *${config.prefix}help* für alle Befehle.`);
    return lines.join('\n');
  }

  /* ------------------------------------------------------------------ */
  /*  Diagnose                                                           */
  /* ------------------------------------------------------------------ */

  /**
   * Führt eine Systemdiagnose aus (ohne externe Abhängigkeiten).
   *
   * @returns {{ok: boolean, checks: object[], generatedAt: number}}
   */
  function diagnose() {
    const checks = [];
    const add = (name, ok, detail) => checks.push({ name, ok: Boolean(ok), detail: String(detail) });

    add('Präfix', typeof config.prefix === 'string' && config.prefix.length > 0, `Präfix "${config.prefix}"`);
    add('Bot-Name', Boolean(config.botName), config.botName || '—');

    // Store
    try {
      const chats = Object.keys(store.data?.chats || {}).length;
      const users = Object.keys(store.data?.users || {}).length;
      add('Zustandsspeicher', true, `${chats} Chats, ${users} Nutzer`);
    } catch (error) {
      add('Zustandsspeicher', false, error.message);
    }

    // AI
    const aiConfigured = Boolean(ai && typeof ai.isConfigured === 'function' && ai.isConfigured());
    add(
      'AI-Core',
      true,
      aiConfigured
        ? `konfiguriert (${ai.provider || config.ai?.provider || 'unbekannt'})`
        : 'nicht konfiguriert – lokale Funktionen laufen trotzdem',
    );

    // Dashboard
    const dashboard = getDashboard ? getDashboard() : null;
    add('Control Center', Boolean(dashboard), dashboard ? 'Server-Instanz vorhanden' : 'nicht gestartet');

    // Module
    const modules = getModules ? getModules() : null;
    if (modules && typeof modules.status === 'function') {
      const list = modules.status();
      const failed = list.filter((entry) => entry.state === 'error').length;
      add('Module', failed === 0, `${list.length} Module, ${failed} fehlerhaft`);
    } else {
      add('Module', true, 'Registry nicht eingebunden');
    }

    // Verbindung
    const connection = telemetry && typeof telemetry.getConnection === 'function' ? telemetry.getConnection() : null;
    add(
      'WhatsApp-Verbindung',
      connection ? connection.state === 'open' : false,
      connection ? connection.state : 'keine Telemetrie',
    );

    // Speicher
    const memoryMb = Math.round(process.memoryUsage().rss / 1024 / 1024);
    add('Speicher', memoryMb < 512, `${memoryMb} MB RSS`);

    // Befehle
    const registry = getCommands ? getCommands() : new Map();
    add('Befehlsregistry', registry.size > 0, `${registry.size} Einträge inkl. Aliase`);

    return {
      ok: checks.every((check) => check.ok),
      checks,
      generatedAt: Date.now(),
    };
  }

  /**
   * Formatiert die Diagnose als Text.
   *
   * @returns {string}
   */
  function formatDiagnose() {
    const result = diagnose();
    const lines = ['🩺 *SyrakBot Systemdiagnose*', ''];
    for (const check of result.checks) {
      lines.push(`${check.ok ? '✅' : '⚠️'} *${check.name}*: ${check.detail}`);
    }
    lines.push('', result.ok ? 'Gesamtstatus: ✅ in Ordnung' : 'Gesamtstatus: ⚠️ Prüfung empfohlen');
    return lines.join('\n');
  }

  /* ------------------------------------------------------------------ */
  /*  Nutzungsanalyse                                                    */
  /* ------------------------------------------------------------------ */

  /**
   * Erstellt eine Nutzungsanalyse aus Statistik und Telemetrie.
   *
   * @returns {object}
   */
  function insights() {
    const stats = getStats() || {};
    const byCommand = stats.byCommand || {};
    const topCommands = Object.entries(byCommand)
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 10);

    const totalCommands = Object.values(byCommand).reduce((sum, value) => sum + (Number(value) || 0), 0);
    const registry = getCommands ? getCommands() : new Map();
    const unique = getUniqueCommands(registry);
    const usedNames = new Set(Object.keys(byCommand));
    const unusedCommands = unique.filter((command) => !usedNames.has(command.name)).map((c) => c.name);

    let activity = [];
    let groups = [];
    if (telemetry) {
      if (typeof telemetry.getActivity === 'function') activity = telemetry.getActivity(200) || [];
      if (typeof telemetry.getGroups === 'function') groups = telemetry.getGroups() || [];
    }

    const errorCount = stats.errors || 0;
    const successRate =
      stats.commands > 0 ? Math.max(0, 1 - errorCount / Math.max(1, stats.commands)) : 1;

    return {
      messages: stats.messages || 0,
      commands: stats.commands || 0,
      errors: errorCount,
      successRate,
      topCommands,
      unusedCommands,
      totalCommands,
      activeGroups: groups.filter((group) => (group.messages || 0) > 0).length,
      recentActivity: activity.length,
      generatedAt: Date.now(),
    };
  }

  /**
   * Formatiert die Nutzungsanalyse als Text.
   *
   * @returns {string}
   */
  function formatInsights() {
    const data = insights();
    const lines = ['📈 *SyrakBot Nutzungsanalyse*', ''];
    lines.push(`Nachrichten: ${data.messages}`);
    lines.push(`Befehle: ${data.commands}`);
    lines.push(`Fehler: ${data.errors}`);
    lines.push(`Erfolgsquote: ${(data.successRate * 100).toFixed(1)} %`);
    lines.push(`Aktive Gruppen: ${data.activeGroups}`);

    if (data.topCommands.length > 0) {
      lines.push('', '*Meistgenutzte Befehle*');
      for (const item of data.topCommands) {
        lines.push(`• ${config.prefix}${item.name}: ${item.count}×`);
      }
    }

    if (data.unusedCommands.length > 0) {
      lines.push('', `*Ungenutzte Befehle*: ${data.unusedCommands.length}`);
      lines.push(data.unusedCommands.slice(0, 10).map((name) => `${config.prefix}${name}`).join(', '));
    }

    return lines.join('\n');
  }

  /* ------------------------------------------------------------------ */
  /*  Individuelle Einstellungen pro Chat                                */
  /* ------------------------------------------------------------------ */

  const DEFAULT_PREFERENCES = {
    language: 'de',
    suggestions: true,
    autoHelp: true,
    concise: false,
    localAnswers: true,
  };

  function getPreferences(chatId) {
    const chat = store.getChat(chatId);
    const stored = chat.preferences && typeof chat.preferences === 'object' ? chat.preferences : {};
    return { ...DEFAULT_PREFERENCES, ...stored };
  }

  function setPreferences(chatId, patch = {}) {
    const current = getPreferences(chatId);
    const next = { ...current };

    if (patch.language !== undefined) {
      const language = String(patch.language).toLowerCase().slice(0, 8);
      if (!/^[a-z]{2,8}$/.test(language)) return { ok: false, error: 'Ungültige Sprache.' };
      next.language = language;
    }
    for (const key of ['suggestions', 'autoHelp', 'concise', 'localAnswers']) {
      if (patch[key] !== undefined) next[key] = Boolean(patch[key]);
    }

    store.updateChat(chatId, { preferences: next });
    return { ok: true, preferences: next };
  }

  /* ------------------------------------------------------------------ */
  /*  Lokale Antworten                                                   */
  /* ------------------------------------------------------------------ */

  /**
   * Regelbasierte Antwort ohne KI. Gibt `null` zurück, wenn keine Regel passt.
   *
   * @param {string} text
   * @param {object} [context]
   * @returns {string|null}
   */
  function localAnswer(text, context = {}) {
    const input = String(text || '').trim();
    if (!input) return null;

    const now = new Date();
    const timeZone = config.timeZone || 'Europe/Berlin';
    const values = {
      botName: config.botName || 'SyrakBot',
      prefix: config.prefix || '!',
      senderName: context.senderName || '',
      time: now.toLocaleTimeString('de-DE', { timeZone, hour: '2-digit', minute: '2-digit' }),
      date: now.toLocaleDateString('de-DE', { timeZone }),
    };

    for (const rule of LOCAL_RULES) {
      if (rule.patterns.some((pattern) => pattern.test(input))) {
        return rule.answer(values);
      }
    }

    return null;
  }

  /* ------------------------------------------------------------------ */
  /*  AI-Status                                                          */
  /* ------------------------------------------------------------------ */

  function aiStatus() {
    const configured = Boolean(ai && typeof ai.isConfigured === 'function' && ai.isConfigured());
    const provider = ai?.provider || config.ai?.provider || 'none';
    const model = ai?.model || config.ai?.model || null;
    return {
      configured,
      provider,
      model,
      features: {
        chat: configured,
        voice: Boolean(configured && config.ai?.transcribeModel),
        localIntelligence: true,
      },
      note: configured
        ? 'AI-Core ist aktiv. Lokale Funktionen bleiben unabhängig davon nutzbar.'
        : 'Kein AI_API_KEY gesetzt. Alle normalen Bot-Funktionen und die lokale Intelligence laufen ohne KI.',
    };
  }

  /**
   * Formatiert den AI-Status als Text.
   *
   * @returns {string}
   */
  function formatAiStatus() {
    const status = aiStatus();
    const lines = ['🤖 *AI-Core Status*', ''];
    lines.push(`Status: ${status.configured ? '✅ konfiguriert' : '⚪ nicht konfiguriert'}`);
    lines.push(`Provider: ${status.provider}`);
    lines.push(`Modell: ${status.model || '—'}`);
    lines.push(`Chat-Funktionen: ${status.features.chat ? 'aktiv' : 'inaktiv'}`);
    lines.push(`Lokale Intelligence: ✅ aktiv`);
    lines.push('', status.note);
    return lines.join('\n');
  }

  return {
    suggest,
    unknownCommandText,
    diagnose,
    formatDiagnose,
    insights,
    formatInsights,
    getPreferences,
    setPreferences,
    localAnswer,
    aiStatus,
    formatAiStatus,
    DEFAULT_PREFERENCES,
  };
}

module.exports = {
  createIntelligence,
  levenshtein,
  similarity,
  normalize,
  LOCAL_RULES,
};
