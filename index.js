'use strict';

/**
 * ============================================================================
 *  SyrakBot 3.0 – Einstiegspunkt
 * ============================================================================
 *
 *  Diese Datei ist bewusst schlank: Sie verdrahtet nur noch die Module aus
 *  `lib/` miteinander. Die eigentliche Logik liegt in:
 *
 *    lib/config.js            → Konfiguration aus .env
 *    lib/logger.js            → pino-Logger (mit Redaction)
 *    lib/store.js             → persistenter JSON-Zustand
 *    lib/ai.js                → austauschbare KI-Schnittstelle
 *    lib/chat-mode.js         → Chat-Modus (Trigger-Erkennung, Historie)
 *    lib/reminders.js         → !remind
 *    lib/handler.js           → Nachrichtenverarbeitung / Befehlsausführung
 *    lib/connection-manager.js→ Reconnect-Logik
 *    lib/instance-lock.js     → Schutz vor Doppelinstanzen
 *    lib/command-loader.js    → modulares Laden der Befehle
 *
 *  Die öffentliche API (module.exports) bleibt abwärtskompatibel zu 2.0,
 *  damit bestehende Tests und externe Skripte weiter funktionieren.
 */

const path = require('node:path');

const {
  makeWASocket,
  useMultiFileAuthState,
  fetchLatestBaileysVersion,
  Browsers,
  jidNormalizedUser,
} = require('@whiskeysockets/baileys');

const config = require('./config');
const { createLogger, createWaLogger } = require('./lib/logger');
const { Store } = require('./lib/store');
const { createAi } = require('./lib/ai');
const { ConversationHistory } = require('./lib/chat-mode');
const { ReminderService } = require('./lib/reminders');
const { createHandler, IGNORED_CHAT_SUFFIXES } = require('./lib/handler');
const { createConnectionManager } = require('./lib/connection-manager');
const { createTelemetry } = require('./lib/telemetry');
const { createDashboardServer } = require('./lib/dashboard/server');
const { renderQr } = require('./lib/qr');
const { createGreetingSender } = require('./lib/greetings');
const { archiveSession } = require('./lib/session');
const { acquireLock, releaseLock } = require('./lib/instance-lock');
const { loadCommands, getUniqueCommands } = require('./lib/command-loader');
const helpersApi = require('./lib/helpers');
const permissions = require('./lib/permissions');
const { createAutomationEngine } = require('./lib/automations');
const { createIntelligence } = require('./lib/intelligence');
const { createGroupService } = require('./lib/groups');
const { createGameCenter } = require('./lib/gamecenter');
const { createModuleRegistry } = require('./lib/modules');
const { createBackupService } = require('./lib/backup');
const { createLeveling } = require('./lib/leveling');

/* -------------------------------------------------------------------------- */
/*  Logger                                                                     */
/* -------------------------------------------------------------------------- */

const logger = createLogger({ level: config.logLevel, name: 'syrakbot' });
const waLogger = createWaLogger(config.logLevel);

/* -------------------------------------------------------------------------- */
/*  Zustand                                                                    */
/* -------------------------------------------------------------------------- */

const COMMANDS_DIR = path.join(__dirname, 'commands');

/** Cache für Gruppen-Metadaten: jid → { data, expiresAt } */
const groupCache = new Map();

let sock = null;
let commands = new Map();
let shuttingDown = false;
let starting = false;
let startQueued = false;
let lockAcquired = false;
let memoryTimer = null;
let cleanupTimer = null;
let statsTimer = null;
let groupTimer = null;

/* -------------------------------------------------------------------------- */
/*  Persistenz / Dienste                                                       */
/* -------------------------------------------------------------------------- */

const store = new Store(config.stateFile, { logger });

const ai = createAi({ config, logger });

/** Telemetrie für das Control Center (nur Metadaten, keine Nachrichteninhalte). */
const telemetry = createTelemetry({ config, logger });

const chatHistory = new ConversationHistory({
  maxTurns: config.chatMode?.maxTurns || 12,
  maxAgeMs: config.chatMode?.historyMaxAgeMs || 30 * 60 * 1000,
});

/**
 * Der ReminderService braucht eine Sendefunktion. Die wird erst später
 * gesetzt, weil der Handler den Socket hält. Wir lösen das über eine
 * Indirektion, die immer den aktuellen Handler nutzt.
 */
let handler = null;

const reminders = new ReminderService({
  store,
  logger,
  send: async (chatId, text, options) => {
    if (handler) return handler.sendText(chatId, text, options);
    return null;
  },
});

/** Gemeinsames Level-System (Handler + Gruppenstatistik). */
const leveling = createLeveling({ store, config, logger });

/** Automatisierungs-Engine: Scheduler, Events, Profile, Historie. */
const automations = createAutomationEngine({
  config,
  logger,
  store,
  send: async (chatId, text, options) => (handler ? handler.sendText(chatId, text, options) : null),
  getStats: () => (handler ? handler.getStats() : {}),
  getGroups: () => telemetry.getGroups(),
});

/** Gruppenfunktionen: Profile, Aktivität, Challenges, Polls, Modlog, Spam. */
const groups = createGroupService({ config, logger, store, leveling });

/** Game Center: Quiz, Trivia, Daily, RPS, Dice, Erfolge, Saisons. */
const gamecenter = createGameCenter({ config, logger, store });

/** Modul-Registry für Erweiterungen (modules/*.js). */
const modules = createModuleRegistry({
  config,
  logger,
  store,
  services: { automations, groups, gamecenter, reminders, telemetry, ai },
});

/** Sichere Backups der Zustandsdatei. */
const backup = createBackupService({ config, logger, store });

/** Lokale, regelbasierte Intelligence (funktioniert ohne AI_API_KEY). */
const intelligence = createIntelligence({
  config,
  logger,
  store,
  ai,
  getCommands: () => commands,
  telemetry,
  getStats: () => (handler ? handler.getStats() : {}),
  getModules: () => modules,
  getDashboard: () => dashboardServer,
});

/* -------------------------------------------------------------------------- */
/*  Gruppen-Metadaten                                                          */
/* -------------------------------------------------------------------------- */

/**
 * Lädt Gruppen-Metadaten mit kurzem Cache.
 *
 * @param {string} jid
 * @param {boolean} [force]
 * @returns {Promise<object|null>}
 */
async function getGroupMetadata(jid, force = false) {
  const cached = groupCache.get(jid);
  if (!force && cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  const socket = sock || (handler && handler.socket);
  if (!socket) return cached?.data || null;

  try {
    const data = await socket.groupMetadata(jid);
    groupCache.set(jid, {
      data,
      expiresAt: Date.now() + config.groupMetadataCacheMs,
    });
    return data;
  } catch (error) {
    logger.warn({ err: error, jid }, 'Gruppen-Metadaten konnten nicht geladen werden');
    return cached?.data || null;
  }
}

/**
 * Aktualisiert die Gruppenliste für das Control Center.
 * Fehler werden nur geloggt - die Telemetrie ist Beiwerk.
 */
async function refreshGroups() {
  const socket = sock || (handler && handler.socket);
  if (!socket || typeof socket.groupFetchAllParticipating !== 'function') return;

  try {
    const data = await socket.groupFetchAllParticipating();
    const list = Object.entries(data || {}).map(([jid, meta]) => ({
      jid,
      subject: meta?.subject,
      participants: meta?.participants,
      isCommunity: meta?.isCommunity,
    }));
    telemetry.setGroups(list);
  } catch (error) {
    logger.debug({ err: error }, 'Gruppenliste konnte nicht geladen werden');
  }
}

/**
 * Verwirft den Cache-Eintrag einer Gruppe.
 *
 * @param {string} [jid]
 */
function invalidateGroupCache(jid) {
  if (jid) groupCache.delete(jid);
  else groupCache.clear();
}

/* -------------------------------------------------------------------------- */
/*  Befehle                                                                    */
/* -------------------------------------------------------------------------- */

/**
 * Lädt alle Befehle aus `commands/`.
 *
 * @param {{reload?: boolean}} [options]
 * @returns {Map<string, object>}
 */
function loadAllCommands(options = {}) {
  const registry = loadCommands(COMMANDS_DIR, {
    logger,
    reload: Boolean(options.reload),
  });

  // Erweiterungsbefehle aus Modulen ergänzen (nur geprüfte, registrierte Module).
  try {
    const extensionCommands = modules && typeof modules.getExtensionCommands === 'function'
      ? modules.getExtensionCommands()
      : [];
    for (const command of extensionCommands) {
      if (!command || typeof command.name !== 'string') continue;
      const name = command.name.toLowerCase();
      if (registry.has(name)) {
        logger.warn(`Modulbefehl "${name}" kollidiert mit einem eingebauten Befehl – übersprungen.`);
        continue;
      }
      registry.set(name, command);
      for (const alias of Array.isArray(command.aliases) ? command.aliases : []) {
        const normalized = String(alias || '').toLowerCase();
        if (normalized && !registry.has(normalized)) registry.set(normalized, command);
      }
    }
  } catch (error) {
    logger.debug({ err: error }, 'Modulbefehle konnten nicht geladen werden');
  }

  commands = registry;
  return registry;
}

/**
 * Liefert alle Befehle (ohne Aliase, ohne versteckte).
 *
 * @param {{includeHidden?: boolean}} [options]
 * @returns {object[]}
 */
function getUniqueCommandList(options = {}) {
  return getUniqueCommands(commands, options);
}

/**
 * Lädt die Befehle neu (für `!reload`).
 *
 * @returns {Map<string, object>}
 */
function reloadCommands() {
  const registry = loadAllCommands({ reload: true });
  logger.info(`Befehle neu geladen: ${registry.size} Einträge.`);
  return registry;
}

/* -------------------------------------------------------------------------- */
/*  Handler                                                                    */
/* -------------------------------------------------------------------------- */

handler = createHandler({
  config,
  logger,
  store,
  ai,
  getCommands: () => commands,
  reloadCommands,
  getGroupMetadata,
  invalidateGroupCache,
  getSocket: () => sock,
  reminders,
  chatHistory,
  telemetry,
  getDashboard: () => dashboardServer,
  automations,
  intelligence,
  groups,
  gamecenter,
  modules,
  backup,
  leveling,
});

/**
 * Verschickt Begrüßung/Abschied, wenn jemand die Gruppe betritt oder verlässt.
 * Die Texte selbst werden mit `!welcome` / `!goodbye` verwaltet.
 */
const greetingSender = createGreetingSender({
  store,
  logger,
  sendText: (chatId, text, options) => handler.sendText(chatId, text, options),
  getGroupMetadata,
});

/* -------------------------------------------------------------------------- */
/*  Verbindung                                                                 */
/* -------------------------------------------------------------------------- */

/**
 * Archiviert die Session, statt sie zu löschen.
 *
 * Wird nur aufgerufen, wenn WhatsApp die Session für ungültig erklärt hat
 * (401 loggedOut / 500 badSession). Die alten Dateien werden umbenannt, damit
 * nichts unwiederbringlich verloren geht und ein neuer QR-Code erzeugt werden
 * kann.
 *
 * @returns {Promise<void>}
 */
async function clearSession() {
  const result = await archiveSession(config.sessionDir, { logger });

  if (!result.archived && result.reason === 'missing') {
    logger.debug('Keine Session zum Archivieren vorhanden.');
  }
}

/**
 * Ermittelt die eigenen JIDs (Nummer + LID) aus den Credentials.
 *
 * @param {object} creds
 * @returns {string[]}
 */
function resolveBotJids(creds) {
  const jids = new Set();
  if (!creds) return [];

  const add = (value) => {
    if (!value) return;
    const raw = typeof value === 'string' ? value : value.id || value.jid || null;
    if (!raw) return;
    const withSuffix = raw.includes('@') ? raw : `${raw}@s.whatsapp.net`;
    try {
      jids.add(jidNormalizedUser(withSuffix));
    } catch {
      jids.add(withSuffix);
    }
  };

  add(creds.me);
  add(creds.meLid);
  add(creds.lid);

  if (creds.me?.id) add(creds.me.id);
  if (creds.me?.lid) add(creds.me.lid);

  return [...jids].filter(Boolean);
}

/**
 * Aktualisiert die Bot-Identität im Handler.
 *
 * @param {object} [creds]
 */
function refreshBotIdentity(creds) {
  const jids = resolveBotJids(creds || sock?.user || null);
  if (jids.length > 0) {
    handler.setBotJids(jids);
    // Eigenes Konto als Owner registrieren (OWNER_AUTO_SELF).
    config.registerSelfJids(jids);
    logger.debug({ count: jids.length }, 'Bot-Identität aktualisiert');
  }
  return jids;
}

const connectionManager = createConnectionManager({
  config,
  logger,
  start: () => start(),
  clearSession,
  onOpen: () => {
    const jids = refreshBotIdentity();
    if (jids.length > 0) {
      logger.info(
        `Angemeldet als ${jids[0].split('@')[0].replace(/^(\d{4})\d+(\d{3})$/, '$1*****$2')} ` +
          `(${jids.length} Identität(en) erkannt).`,
      );
    }
    refreshGroups().catch(() => {});
  },
  onClose: (statusCode) => {
    logger.debug({ statusCode }, 'Verbindung geschlossen – Reconnect übernimmt der Manager.');
  },
  onQr: (qr) => {
    // Ohne diese Zeile blieb der Bot stumm bei „warte auf QR-Code“ stehen.
    renderQr(qr);
  },
  onFatal: () => {
    shutdown('connection-replaced').catch(() => {});
  },
  onState: (state, info) => {
    telemetry.setConnection(state, info);
  },
});

/**
 * Control Center - HTTP-Server mit Token-Auth, SSE und statischem Frontend.
 * Nur Node-Bordmittel, damit es auf Termux/Android läuft.
 */
const dashboardServer = createDashboardServer({
  config,
  logger,
  store,
  telemetry,
  ai,
  automations,
  intelligence,
  groups,
  gamecenter,
  modules,
  backup,
  getStats: () => handler.getStats(),
  getCommands: () => commands,
  getGroups: () => telemetry.getGroups(),
});

/**
 * Reicht `connection.update` an den Manager weiter.
 *
 * @param {object} update
 * @returns {Promise<void>}
 */
async function handleConnectionUpdate(update) {
  await connectionManager.handleConnectionUpdate(update);
}

/* -------------------------------------------------------------------------- */
/*  Nachrichten                                                                */
/* -------------------------------------------------------------------------- */

/**
 * Verarbeitet eine einzelne Nachricht.
 *
 * WICHTIG (Fix in 3.2): Der Handler erwartet **nur die Nachricht**. Bis 3.1
 * wurde hier `handler.handleMessage(socket, msg)` aufgerufen – der Handler
 * bekam dadurch den Socket als „Nachricht“, fand kein `msg.key` und brach
 * sofort ab. Ergebnis: **keine einzige Nachricht wurde verarbeitet**, weder
 * von Fremden noch vom Owner. Der Socket-Parameter bleibt in der Signatur,
 * damit bestehende Aufrufer/Tests nicht brechen, wird aber nicht mehr
 * durchgereicht.
 *
 * @param {object} [_socket] wird ignoriert (Abwärtskompatibilität)
 * @param {object} msg
 * @returns {Promise<void>}
 */
async function handleMessage(_socket, msg) {
  return handler.handleMessage(msg);
}

/**
 * Verarbeitet ein `messages.upsert`-Event.
 *
 * Gleicher Fehler wie oben: `handler.handleMessagesUpsert` erwartet das
 * Payload-Objekt (`{ messages, type }`), nicht den Socket.
 *
 * @param {object} [_socket] wird ignoriert (Abwärtskompatibilität)
 * @param {{messages?: object[], type?: string}} payload
 * @returns {Promise<number>} Anzahl verarbeiteter Nachrichten
 */
async function handleMessagesUpsert(_socket, payload) {
  return handler.handleMessagesUpsert(payload);
}

/* -------------------------------------------------------------------------- */
/*  Start / Stop                                                               */
/* -------------------------------------------------------------------------- */

/**
 * Baut die WhatsApp-Verbindung auf.
 *
 * @returns {Promise<void>}
 */
async function start() {
  if (shuttingDown) return;

  // Läuft bereits ein Start? Dann nicht parallel einen zweiten Socket bauen,
  // sondern einen erneuten Durchlauf vormerken. Sonst geht ein Reconnect
  // verloren und der Bot bleibt dauerhaft offline.
  if (starting) {
    startQueued = true;
    logger.debug('start() während eines laufenden Starts – wird vorgemerkt.');
    return;
  }

  starting = true;

  try {
    if (commands.size === 0) {
      loadAllCommands();
    }

    // Alten Socket sauber abräumen, bevor ein neuer entsteht. Ohne das sammeln
    // sich Event-Listener an und mehrere Sockets konkurrieren um dieselbe
    // Session (Disconnect 440).
    if (sock) {
      try {
        sock.ev.removeAllListeners('connection.update');
        sock.ev.removeAllListeners('messages.upsert');
        sock.ev.removeAllListeners('creds.update');
        sock.ev.removeAllListeners('groups.update');
        sock.ev.removeAllListeners('group-participants.update');
        sock.ev.removeAllListeners('call');
        sock.end(undefined);
      } catch (error) {
        logger.debug({ err: error }, 'Alter Socket konnte nicht sauber geschlossen werden');
      }
      sock = null;
    }

    const { state, saveCreds } = await useMultiFileAuthState(config.sessionDir);

    // Eigenes Konto sofort als Owner registrieren – noch vor der Verbindung.
    // Damit sind Owner-Befehle ab der ersten Sekunde möglich.
    const selfJids = config.registerSelfJids(resolveBotJids(state.creds));

    const explicitOwners =
      config.ownerNumbers.length + config.ownerLids.length + config.ownerJids.length;

    if (explicitOwners === 0) {
      if (config.ownerAutoSelf) {
        logger.info(
          'Kein OWNER_NUMBERS gesetzt – das eigene WhatsApp-Konto gilt automatisch als Owner ' +
            '(OWNER_AUTO_SELF=true).',
        );
      } else {
        logger.warn(
          'Keine Owner konfiguriert (OWNER_NUMBERS / OWNER_JIDS / OWNER_LIDS) und ' +
            'OWNER_AUTO_SELF=false. Owner-Befehle bleiben gesperrt.',
        );
      }
    }

    if (selfJids.length === 0) {
      logger.debug('Noch keine eigene JID bekannt – wird nach dem Login nachgezogen.');
    }

    let version;
    try {
      const latest = await fetchLatestBaileysVersion();
      version = latest.version;
      logger.debug(`Baileys WA-Version: ${version?.join('.')}`);
    } catch (error) {
      logger.warn({ err: error }, 'WA-Version konnte nicht ermittelt werden – nutze Standard.');
    }

    sock = makeWASocket({
      ...(version ? { version } : {}),
      auth: state,
      logger: waLogger,
      browser: Browsers.ubuntu('Chrome'),
      markOnlineOnConnect: config.markOnlineOnConnect,
      syncFullHistory: config.syncFullHistory,
      defaultQueryTimeoutMs: config.defaultQueryTimeoutMs,
      connectTimeoutMs: 60000,
      keepAliveIntervalMs: 25000,
      retryRequestDelayMs: 2000,
      maxMsgRetryCount: 5,
      generateHighQualityLinkPreview: true,
      emitOwnEvents: config.emitOwnEvents,
      shouldIgnoreJid: (jid) =>
        typeof jid === 'string' &&
        (jid === 'status@broadcast' ||
          IGNORED_CHAT_SUFFIXES.some((suffix) => jid.endsWith(suffix))),
      getMessage: async (key) => (key && key.id ? helpersApi.getCachedMessage(key.id) : undefined),
      cachedGroupMetadata: async (jid) => {
        const cached = groupCache.get(jid);
        return cached && cached.expiresAt > Date.now() ? cached.data : undefined;
      },
    });

    handler.setSocket(sock);
    refreshBotIdentity(sock.user);

    /* ---- Events ------------------------------------------------------ */

    sock.ev.on('creds.update', saveCreds);

    sock.ev.on('connection.update', (update) => {
      handleConnectionUpdate(update).catch((error) => {
        logger.error({ err: error }, 'Fehler im connection.update-Handler');
      });
    });

    sock.ev.on('messages.upsert', (payload) => {
      handleMessagesUpsert(sock, payload).catch((error) => {
        logger.error({ err: error }, 'Fehler im messages.upsert-Handler');
      });
    });

    sock.ev.on('groups.update', (updates) => {
      for (const update of updates || []) {
        invalidateGroupCache(update?.id);
      }
    });

    sock.ev.on('group-participants.update', (update) => {
      invalidateGroupCache(update?.id);

      greetingSender
        .handleParticipantsUpdate(update)
        .catch((error) => logger.warn({ err: error }, 'Begrüßung/Abschied fehlgeschlagen'));

      // Ereignisbasierte Automatisierungen (member_join / member_leave).
      const eventType =
        update?.action === 'add' ? 'member_join' : update?.action === 'remove' ? 'member_leave' : null;
      if (eventType) {
        automations
          .handleEvent(eventType, {
            chatId: update?.id,
            count: Array.isArray(update?.participants) ? update.participants.length : 1,
          })
          .catch((error) => logger.debug({ err: error }, 'Ereignis-Automatisierung fehlgeschlagen'));
      }
    });

    sock.ev.on('call', (calls) => {
      logger.debug({ count: calls?.length }, 'Eingehender Anruf ignoriert');
    });

    logger.info('Socket erstellt – warte auf Verbindung/QR-Code …');
  } finally {
    starting = false;

    if (startQueued) {
      startQueued = false;
      setImmediate(() => {
        start().catch((error) => {
          logger.error({ err: error }, 'Vorgemerkter Start fehlgeschlagen');
        });
      });
    }
  }
}

/**
 * Fährt den Bot sauber herunter.
 *
 * @param {string} [reason]
 * @returns {Promise<void>}
 */
async function shutdown(reason = 'signal') {
  if (shuttingDown) return;
  shuttingDown = true;

  logger.info(`Shutdown eingeleitet (${reason}) …`);

  try {
    connectionManager.stop();
  } catch (error) {
    logger.error({ err: error }, 'Connection-Manager konnte nicht gestoppt werden');
  }

  try {
    await dashboardServer.stop();
  } catch (error) {
    logger.error({ err: error }, 'Control Center konnte nicht gestoppt werden');
  }

  try {
    if (cleanupTimer) clearInterval(cleanupTimer);
    if (memoryTimer) clearInterval(memoryTimer);
    if (statsTimer) clearInterval(statsTimer);
    if (groupTimer) clearInterval(groupTimer);
    handler.cleanup();
    handler.flushStats();
    reminders.stop();
    automations.stop();
    modules.stopAll();
  } catch (error) {
    logger.error({ err: error }, 'Aufräumen fehlgeschlagen');
  }

  try {
    await store.close();
  } catch (error) {
    logger.error({ err: error }, 'Store konnte nicht gespeichert werden');
  }

  try {
    if (sock) {
      sock.end(undefined);
      sock = null;
    }
  } catch (error) {
    logger.error({ err: error }, 'Socket konnte nicht geschlossen werden');
  }

  if (lockAcquired) {
    releaseLock(config.lockFile, { logger });
    lockAcquired = false;
  }

  logger.info('SyrakBot beendet.');
}

/* -------------------------------------------------------------------------- */
/*  Hintergrund-Timer                                                          */
/* -------------------------------------------------------------------------- */

/**
 * Startet Speicher-Überwachung und periodisches Aufräumen.
 */
function startBackgroundTasks() {
  memoryTimer = setInterval(() => {
    const used = process.memoryUsage().rss;
    if (used > config.memoryWarnBytes) {
      logger.warn(
        { rssMb: Math.round(used / 1024 / 1024) },
        'Speicherverbrauch hoch – ein Neustart über PM2 wird empfohlen.',
      );
    }
  }, config.memoryCheckIntervalMs);
  memoryTimer.unref?.();

  cleanupTimer = setInterval(() => {
    try {
      handler.cooldowns.cleanup();
      handler.chatLimiter.cleanup();
      chatHistory.cleanup();
      if (groupCache.size > 200) {
        const now = Date.now();
        for (const [jid, entry] of groupCache) {
          if (!entry || entry.expiresAt < now) groupCache.delete(jid);
        }
      }
    } catch (error) {
      logger.error({ err: error }, 'Aufräum-Timer fehlgeschlagen');
    }
  }, 10 * 60 * 1000);
  cleanupTimer.unref?.();

  // Statistik alle 60 Sekunden sichern (nicht bei jeder Nachricht schreiben).
  statsTimer = setInterval(() => {
    try {
      handler.flushStats();
    } catch (error) {
      logger.debug({ err: error }, 'Statistik-Sicherung fehlgeschlagen');
    }
  }, 60 * 1000);
  statsTimer.unref?.();

  // Gruppenliste für das Control Center alle 5 Minuten aktualisieren.
  groupTimer = setInterval(() => {
    refreshGroups().catch(() => {});
  }, 5 * 60 * 1000);
  groupTimer.unref?.();
}

/* -------------------------------------------------------------------------- */
/*  Prozess-Sicherheit                                                         */
/* -------------------------------------------------------------------------- */

process.on('unhandledRejection', (reason) => {
  logger.error({ err: reason }, 'Unbehandelte Promise-Rejection');
});

process.on('uncaughtException', (error) => {
  logger.fatal({ err: error }, 'Unbehandelte Exception – Prozess wird beendet');
  shutdown('uncaughtException')
    .catch(() => {})
    .finally(() => process.exit(1));
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    shutdown(signal)
      .catch((error) => logger.error({ err: error }, 'Fehler beim Shutdown'))
      .finally(() => process.exit(0));
  });
}

/* -------------------------------------------------------------------------- */
/*  Main                                                                       */
/* -------------------------------------------------------------------------- */

async function main() {
  const lock = acquireLock(config.lockFile, { logger });

  if (!lock.ok) {
    if (lock.reason === 'already_running') {
      logger.fatal(
        `Es läuft bereits eine SyrakBot-Instanz (PID ${lock.pid}). Beende sie zuerst.`,
      );
      process.exit(1);
    }
    logger.warn(`Instanz-Lock nicht verfügbar (${lock.reason}) – fahre trotzdem fort.`);
  } else {
    lockAcquired = true;
  }

  await store.load();
  reminders.start();
  automations.start();
  startBackgroundTasks();

  // Erweiterungsmodule laden (nur modules/*.js, keine Fremdquellen).
  try {
    modules.loadExtensions(path.join(__dirname, 'modules'));
    const moduleResults = modules.startAll();
    const failed = moduleResults.filter((entry) => entry.ok === false && entry.error !== 'deaktiviert');
    if (failed.length > 0) {
      logger.warn({ failed: failed.map((entry) => entry.id) }, 'Einige Module konnten nicht gestartet werden');
    }
  } catch (error) {
    logger.warn({ err: error }, 'Module konnten nicht vollständig geladen werden');
  }

  loadAllCommands();
  {
    const visible = getUniqueCommandList().length;
    const total = getUniqueCommandList({ includeHidden: true }).length;
    const hidden = total - visible;
    logger.info(
      `SyrakBot ${config.version} startet – ${total} Befehle` +
        (hidden > 0 ? ` (${visible} sichtbar, ${hidden} versteckt)` : '') +
        `, ${commands.size} Registry-Einträge inkl. Aliase, ` +
        `Präfix "${config.prefix}", Chat-Modus: ${config.chatMode.defaultMode}`,
    );
  }

  try {
    const dashboard = await dashboardServer.start();
    if (dashboard) {
      logger.info(`Control Center erreichbar unter ${dashboard.url}`);
    }
  } catch (error) {
    logger.error({ err: error }, 'Control Center konnte nicht gestartet werden');
  }

  await start();
}

if (require.main === module) {
  main().catch((error) => {
    logger.fatal({ err: error }, 'Start fehlgeschlagen');
    process.exit(1);
  });
}

/* -------------------------------------------------------------------------- */
/*  Exports (abwärtskompatibel)                                                */
/* -------------------------------------------------------------------------- */

module.exports = {
  start,
  shutdown,
  main,
  loadCommands: loadAllCommands,
  getUniqueCommands: getUniqueCommandList,
  reloadCommands,
  handleMessage,
  handleMessagesUpsert,
  handleConnectionUpdate,
  getGroupMetadata,
  invalidateGroupCache,
  refreshBotIdentity,
  resolveBotJids,
  handler,
  store,
  ai,
  reminders,
  automations,
  intelligence,
  groups,
  gamecenter,
  modules,
  backup,
  leveling,
  connectionManager,
  telemetry,
  dashboardServer,
  refreshGroups,
  permissions,
  helpers: helpersApi,
  config,
  logger,
  // Für Tests:
  _internal: {
    groupCache,
    getCommands: () => commands,
    setCommands: (registry) => {
      commands = registry;
    },
    setSocket: (socket) => {
      sock = socket;
      handler.setSocket(socket);
    },
    getSocket: () => sock,
    conversationHistory: chatHistory,
    COMMANDS_DIR,
    acquireLock,
    releaseLock,
    greetingSender,
  },
};
