'use strict';

/**
 * ============================================================================
 *  SyrakBot 4.0 – Telemetrie
 * ============================================================================
 *
 *  Sammelt die Laufzeitdaten, die das Control-Center-Dashboard anzeigt:
 *
 *    - Verbindungsstatus (von index.js / connection-manager gemeldet)
 *    - Aktivitäten (Befehle, Chat-Modus-Antworten, Fehler) als Ringpuffer
 *    - Fehlerprotokoll (sanitized, ohne Secrets / Telefonnummern)
 *    - aktive Gruppen (JID, Name, Teilnehmerzahl – nur Metadaten)
 *    - Verlaufsproben (Nachrichten/Befehle/Fehler + Speicher) für Diagramme
 *
 *  Datenschutz ist hier bewusst eingebaut:
 *
 *    - Es werden NIE Nachrichteninhalte gespeichert.
 *    - Direktchats werden nur als "direct" geführt, nie mit Nummer/JID.
 *    - Fehlermeldungen werden von Telefonnummern/JIDs/Token bereinigt.
 *    - Gruppen werden mit JID + Name geführt (beides keine privaten Daten,
 *      sondern Gruppen-Metadaten, die der Owner ohnehin sieht).
 *
 *  Das Modul ist reines In-Memory mit festen Obergrenzen, damit es auf
 *  Termux/Android keinen Speicher zumüllt. Persistiert wird nichts – nach
 *  einem Neustart beginnt die Historie von vorn (die Gesamtzahlen kommen
 *  aus dem Store via handler.getStats()).
 */

const os = require('node:os');

const { diskUsage, loadAverage, cpuModel, osName, processMemory } = require('./format');

/* -------------------------------------------------------------------------- */
/*  Standardgrenzen                                                           */
/* -------------------------------------------------------------------------- */

const DEFAULTS = {
  maxActivity: 250,
  maxErrors: 100,
  maxSamples: 240,
  maxGroups: 500,
};

/** Erlaubte Verbindungszustände */
const CONNECTION_STATES = new Set([
  'starting',
  'connecting',
  'qr',
  'open',
  'reconnecting',
  'closed',
  'logged_out',
  'error',
]);

/* -------------------------------------------------------------------------- */
/*  Sanitizing                                                                */
/* -------------------------------------------------------------------------- */

/**
 * Ersetzt Telefonnummern, JIDs und offensichtliche Secrets in Freitext.
 *
 * Wird für Fehlermeldungen und Aktivitätstexte verwendet. Absichtlich
 * konservativ: lieber zu viel maskieren als eine Nummer ins Dashboard
 * schreiben.
 *
 * @param {string} text
 * @returns {string}
 */
function sanitizeText(text) {
  if (text === null || text === undefined) return '';

  let value = String(text);

  // JIDs (z. B. 4915111111111@s.whatsapp.net, 123456789012345@lid, ...@g.us)
  value = value.replace(/\b\d{5,}(?::\d+)?@(?:s\.whatsapp\.net|lid|g\.us|c\.us|broadcast)\b/gi, '[jid]');

  // Internationale / nationale Telefonnummern mit mindestens 7 Ziffern
  value = value.replace(/\+?\b\d[\d\s\-/().]{6,}\d\b/g, (match) => {
    const digits = match.replace(/\D/g, '');
    return digits.length >= 7 ? '[nummer]' : match;
  });

  // Bearer-Token / API-Keys
  value = value.replace(/\bBearer\s+[A-Za-z0-9._\-]+/gi, 'Bearer [token]');
  value = value.replace(/\b(?:sk|pk|ghp|gho|ghs|ghu|xoxb|xoxp|eyJ)[A-Za-z0-9._\-]{10,}\b/g, '[secret]');

  // Sehr lange Base64-/Hex-Blobs (Session-Daten, Tokens)
  value = value.replace(/\b[A-Fa-f0-9]{32,}\b/g, '[hex]');

  // Länge begrenzen, damit ein Stacktrace den Ringpuffer nicht sprengt
  if (value.length > 500) value = `${value.slice(0, 497)}...`;

  return value;
}

/**
 * Öffentliche Referenz auf einen Chat.
 *
 * Gruppen behalten ihre JID (kein personenbezogenes Datum, wird für
 * Einstellungen im Dashboard gebraucht). Direktchats werden nur als
 * "direct" geführt, damit keine Privatnummer im Dashboard landet.
 *
 * @param {string} chatId
 * @returns {{ref: string, type: 'group'|'direct'|'other'}}
 */
function chatRef(chatId) {
  const value = String(chatId || '');
  if (value.endsWith('@g.us')) return { ref: value, type: 'group' };
  if (value.endsWith('@s.whatsapp.net') || value.endsWith('@lid')) return { ref: 'direct', type: 'direct' };
  return { ref: 'other', type: 'other' };
}

/* -------------------------------------------------------------------------- */
/*  Telemetrie                                                                */
/* -------------------------------------------------------------------------- */

/**
 * Erzeugt die Telemetrie-Instanz.
 *
 * @param {{config?: object, logger?: object, maxActivity?: number, maxErrors?: number,
 *          maxSamples?: number, maxGroups?: number, now?: () => number}} [options]
 */
function createTelemetry(options = {}) {
  const config = options.config || {};
  const logger = options.logger || null;
  const now = typeof options.now === 'function' ? options.now : () => Date.now();

  const limits = {
    maxActivity: options.maxActivity || DEFAULTS.maxActivity,
    maxErrors: options.maxErrors || DEFAULTS.maxErrors,
    maxSamples: options.maxSamples || DEFAULTS.maxSamples,
    maxGroups: options.maxGroups || DEFAULTS.maxGroups,
  };

  const startedAt = now();

  /** @type {{state: string, since: number, changedAt: number, attempts: number, lastQrAt: number|null, lastError: string|null, botJid: string|null}} */
  const connection = {
    state: 'starting',
    since: startedAt,
    changedAt: startedAt,
    attempts: 0,
    lastQrAt: null,
    lastError: null,
    botJid: null,
  };

  /** @type {Array<object>} */
  const activity = [];
  /** @type {Array<object>} */
  const errors = [];
  /** @type {Array<object>} */
  const samples = [];
  /** @type {Map<string, object>} */
  const groups = new Map();

  /** @type {Set<Function>} */
  const listeners = new Set();

  let sequence = 0;

  /* ----------------------------- Events ---------------------------------- */

  /**
   * Abonniert Live-Updates. Der Listener bekommt `{type, data, at}`.
   * Fehler im Listener dürfen die Telemetrie niemals stören.
   *
   * @param {(event: {type: string, data: any, at: number}) => void} listener
   * @returns {() => void} Unsubscribe
   */
  function subscribe(listener) {
    if (typeof listener !== 'function') return () => {};
    listeners.add(listener);
    return () => listeners.delete(listener);
  }

  /**
   * Meldet ein Ereignis an alle Abonnenten.
   *
   * @param {string} type
   * @param {any} data
   */
  function emit(type, data) {
    if (listeners.size === 0) return;
    const event = { type, data, at: now() };
    for (const listener of listeners) {
      try {
        listener(event);
      } catch (error) {
        if (logger && typeof logger.debug === 'function') {
          logger.debug({ err: error }, 'Telemetrie-Listener fehlgeschlagen');
        }
      }
    }
  }

  /* --------------------------- Verbindung -------------------------------- */

  /**
   * Setzt den Verbindungsstatus.
   *
   * @param {string} state Einer der CONNECTION_STATES
   * @param {{attempts?: number, error?: string|null, botJid?: string|null, qr?: boolean}} [info]
   */
  function setConnection(state, info = {}) {
    const nextState = CONNECTION_STATES.has(state) ? state : 'error';
    const timestamp = now();
    const changed = connection.state !== nextState;

    connection.state = nextState;
    if (changed) {
      connection.since = timestamp;
      connection.changedAt = timestamp;
    }

    if (Number.isFinite(info.attempts)) connection.attempts = Math.max(0, Number(info.attempts));
    if (info.qr) connection.lastQrAt = timestamp;
    if (info.error !== undefined) connection.lastError = info.error ? sanitizeText(info.error) : null;
    if (info.botJid !== undefined) connection.botJid = info.botJid || null;

    if (nextState === 'open') {
      connection.lastError = null;
    }

    if (changed) emit('connection', getConnection());
  }

  /**
   * Aktueller Verbindungsstatus inklusive Laufzeit im Zustand.
   *
   * @returns {object}
   */
  function getConnection() {
    const timestamp = now();
    return {
      state: connection.state,
      since: connection.since,
      changedAt: connection.changedAt,
      stateDurationMs: Math.max(0, timestamp - connection.since),
      attempts: connection.attempts,
      lastQrAt: connection.lastQrAt,
      lastError: connection.lastError,
      botJid: connection.botJid,
    };
  }

  /* ---------------------------- Aktivität -------------------------------- */

  /**
   * Fügt einen Aktivitätseintrag hinzu (Ringpuffer).
   *
   * @param {{type?: string, chatId?: string, command?: string, ok?: boolean,
   *          durationMs?: number, detail?: string, senderRole?: string}} entry
   * @returns {object}
   */
  function recordActivity(entry = {}) {
    const chat = chatRef(entry.chatId);
    const item = {
      id: ++sequence,
      at: now(),
      type: sanitizeText(entry.type || 'message'),
      chatRef: chat.ref,
      chatType: chat.type,
      command: entry.command ? sanitizeText(entry.command) : null,
      ok: entry.ok !== false,
      durationMs: Number.isFinite(entry.durationMs) ? Math.round(entry.durationMs) : null,
      detail: entry.detail ? sanitizeText(entry.detail) : null,
      senderRole: entry.senderRole || null,
    };

    activity.push(item);
    if (activity.length > limits.maxActivity) {
      activity.splice(0, activity.length - limits.maxActivity);
    }

    emit('activity', item);
    return item;
  }

  /**
   * Letzte Aktivitäten (neueste zuerst).
   *
   * @param {number} [limit]
   * @returns {object[]}
   */
  function getActivity(limit = 50) {
    const count = Math.max(1, Math.min(Number(limit) || 50, limits.maxActivity));
    return activity.slice(-count).reverse();
  }

  /* ----------------------------- Fehler ---------------------------------- */

  /**
   * Fügt einen Fehler ins Protokoll ein.
   *
   * @param {{scope?: string, message?: string, code?: string, chatId?: string,
   *          command?: string}} entry
   * @returns {object}
   */
  function recordError(entry = {}) {
    const chat = chatRef(entry.chatId);
    const item = {
      id: ++sequence,
      at: now(),
      scope: sanitizeText(entry.scope || 'bot'),
      message: sanitizeText(entry.message || 'Unbekannter Fehler'),
      code: entry.code ? sanitizeText(entry.code) : null,
      chatRef: chat.ref,
      chatType: chat.type,
      command: entry.command ? sanitizeText(entry.command) : null,
    };

    errors.push(item);
    if (errors.length > limits.maxErrors) {
      errors.splice(0, errors.length - limits.maxErrors);
    }

    emit('error', item);
    return item;
  }

  /**
   * Letzte Fehler (neueste zuerst).
   *
   * @param {number} [limit]
   * @returns {object[]}
   */
  function getErrors(limit = 50) {
    const count = Math.max(1, Math.min(Number(limit) || 50, limits.maxErrors));
    return errors.slice(-count).reverse();
  }

  /* ----------------------------- Gruppen --------------------------------- */

  /**
   * Aktualisiert die Liste der aktiven Gruppen.
   *
   * @param {Array<{jid: string, subject?: string, participants?: number|Array<any>,
   *                admins?: number, isCommunity?: boolean}>} list
   */
  function setGroups(list) {
    if (!Array.isArray(list)) return;

    const timestamp = now();
    const seen = new Set();

    for (const group of list) {
      if (!group || typeof group.jid !== 'string' || !group.jid.endsWith('@g.us')) continue;

      const existing = groups.get(group.jid) || { jid: group.jid, firstSeenAt: timestamp };
      const participantCount = Array.isArray(group.participants)
        ? group.participants.length
        : Number.isFinite(group.participants)
          ? group.participants
          : existing.participants || 0;

      const admins = Number.isFinite(group.admins)
        ? group.admins
        : Array.isArray(group.participants)
          ? group.participants.filter((participant) => participant && (participant.admin === 'admin' || participant.admin === 'superadmin')).length
          : existing.admins || 0;

      const subject = group.subject ? sanitizeText(group.subject) : existing.subject || 'Unbenannte Gruppe';

      groups.set(group.jid, {
        jid: group.jid,
        subject,
        participants: participantCount,
        admins,
        isCommunity: Boolean(group.isCommunity),
        messages: existing.messages || 0,
        commands: existing.commands || 0,
        lastActivityAt: existing.lastActivityAt || null,
        firstSeenAt: existing.firstSeenAt,
        updatedAt: timestamp,
      });
      seen.add(group.jid);
    }

    // Obergrenze einhalten (älteste zuerst entfernen)
    while (groups.size > limits.maxGroups) {
      const oldest = groups.keys().next().value;
      groups.delete(oldest);
    }

    emit('groups', getGroups());
  }

  /**
   * Zählt eine Nachricht/Befehl für eine Gruppe (nur Metadaten).
   *
   * @param {string} jid
   * @param {{command?: boolean}} [options]
   */
  function recordGroupActivity(jid, options = {}) {
    if (typeof jid !== 'string' || !jid.endsWith('@g.us')) return;
    const group = groups.get(jid);
    if (!group) return;

    group.messages += 1;
    if (options.command) group.commands += 1;
    group.lastActivityAt = now();
  }

  /**
   * Aktive Gruppen (nach letzter Aktivität sortiert, dann Name).
   *
   * @returns {object[]}
   */
  function getGroups() {
    return [...groups.values()].sort((a, b) => {
      const activityDiff = (b.lastActivityAt || 0) - (a.lastActivityAt || 0);
      if (activityDiff !== 0) return activityDiff;
      return a.subject.localeCompare(b.subject, 'de');
    });
  }

  /* ------------------------- System & Verlauf ---------------------------- */

  /**
   * Aktuelle Systemwerte (ohne sensible Daten wie Hostname/IP).
   *
   * @returns {object}
   */
  function getSystem() {
    const memory = processMemory();
    const totalMemory = os.totalmem();
    const freeMemory = os.freemem();
    const disk = diskUsage(process.cwd());

    return {
      uptimeMs: Math.max(0, now() - startedAt),
      processUptimeMs: Math.round(process.uptime() * 1000),
      memory: {
        rss: memory.rss,
        heapUsed: memory.heapUsed,
        heapTotal: memory.heapTotal,
        external: memory.external,
        systemTotal: totalMemory,
        systemFree: freeMemory,
        systemUsedPercent: totalMemory > 0 ? Math.round(((totalMemory - freeMemory) / totalMemory) * 100) : null,
      },
      disk: disk ? { total: disk.total, free: disk.free, used: disk.used, usedPercent: disk.usedPercent } : null,
      load: loadAverage(),
      cpu: cpuModel(),
      os: osName(),
      node: process.version,
      pid: process.pid,
    };
  }

  /**
   * Nimmt eine Verlaufsprobe auf. Wird vom Dashboard-Server periodisch
   * aufgerufen (oder vom Handler nach Nachrichten).
   *
   * @param {{messages?: number, commands?: number, errors?: number, groups?: number}} [stats]
   * @returns {object}
   */
  function sample(stats = {}) {
    const memory = processMemory();
    const item = {
      at: now(),
      messages: Number.isFinite(stats.messages) ? stats.messages : 0,
      commands: Number.isFinite(stats.commands) ? stats.commands : 0,
      errors: Number.isFinite(stats.errors) ? stats.errors : 0,
      groups: Number.isFinite(stats.groups) ? stats.groups : groups.size,
      rss: memory.rss,
      heapUsed: memory.heapUsed,
    };

    samples.push(item);
    if (samples.length > limits.maxSamples) {
      samples.splice(0, samples.length - limits.maxSamples);
    }

    return item;
  }

  /**
   * Verlaufsproben (älteste zuerst).
   *
   * @returns {object[]}
   */
  function getHistory() {
    return samples.slice();
  }

  /* ----------------------------- Übersicht ------------------------------- */

  /**
   * Kompletter Snapshot für das Dashboard.
   *
   * @param {{stats?: object, version?: string, botName?: string, ai?: object,
   *          dashboard?: object}} [context]
   * @returns {object}
   */
  function snapshot(context = {}) {
    const stats = context.stats || {};
    return {
      generatedAt: now(),
      version: context.version || (config.version || 'unbekannt'),
      botName: context.botName || config.botName || 'SyrakBot',
      connection: getConnection(),
      stats: {
        messages: Number.isFinite(stats.messages) ? stats.messages : 0,
        commands: Number.isFinite(stats.commands) ? stats.commands : 0,
        errors: Number.isFinite(stats.errors) ? stats.errors : 0,
        byCommand: stats.byCommand || {},
        since: stats.since || startedAt,
      },
      system: getSystem(),
      groups: getGroups(),
      activity: getActivity(30),
      errors: getErrors(20),
      history: getHistory().slice(-60),
      ai: context.ai || null,
      dashboard: context.dashboard || null,
    };
  }

  /**
   * Setzt alle Puffer zurück (für Tests / manuellen Reset).
   */
  function reset() {
    activity.length = 0;
    errors.length = 0;
    samples.length = 0;
    groups.clear();
    connection.state = 'starting';
    connection.since = now();
    connection.changedAt = connection.since;
    connection.attempts = 0;
    connection.lastQrAt = null;
    connection.lastError = null;
    connection.botJid = null;
  }

  return {
    setConnection,
    getConnection,
    recordActivity,
    getActivity,
    recordError,
    getErrors,
    setGroups,
    recordGroupActivity,
    getGroups,
    getSystem,
    sample,
    getHistory,
    snapshot,
    subscribe,
    reset,
    startedAt,
    limits,
  };
}

module.exports = {
  createTelemetry,
  sanitizeText,
  chatRef,
  CONNECTION_STATES,
  DEFAULTS,
};
