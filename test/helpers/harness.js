'use strict';

/**
 * ============================================================================
 *  Test-Harness für SyrakBot 3.0
 * ============================================================================
 *
 *  Baut eine vollständige, aber isolierte Bot-Umgebung auf:
 *
 *    - eigener Store in einem temporären Verzeichnis
 *    - echte Befehls-Registry aus `commands/`
 *    - echter Handler aus `lib/handler.js`
 *    - Fake-Socket, der gesendete Nachrichten mitschreibt
 *    - echter ReminderService (mit Fake-Sende-Funktion)
 *
 *  Damit laufen die Tests gegen die echte Logik – nur WhatsApp selbst ist
 *  durch den Fake-Socket ersetzt. Es werden keine echten Netzwerkaufrufe
 *  gemacht und keine echten WhatsApp-Daten berührt.
 */

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const config = require('../../config');
const { Store } = require('../../lib/store');
const { createHandler } = require('../../lib/handler');
const { loadCommands } = require('../../lib/command-loader');
const { ReminderService } = require('../../lib/reminders');
const { ConversationHistory } = require('../../lib/chat-mode');
const { createAi } = require('../../lib/ai');
const { createAutomationEngine } = require('../../lib/automations');
const { createIntelligence } = require('../../lib/intelligence');
const { createGroupService } = require('../../lib/groups');
const { createGameCenter } = require('../../lib/gamecenter');
const { createModuleRegistry } = require('../../lib/modules');
const { createBackupService } = require('../../lib/backup');
const { createLeveling } = require('../../lib/leveling');

const COMMANDS_DIR = path.join(__dirname, '..', '..', 'commands');

/** Bot-eigene Nummer für alle Tests */
const BOT_NUMBER = '4915000000000';
const BOT_JID = `${BOT_NUMBER}@s.whatsapp.net`;

/** Owner-Nummer für alle Tests */
const OWNER_NUMBER = '4915111111111';
const OWNER_JID = `${OWNER_NUMBER}@s.whatsapp.net`;

/** Fremder Nutzer */
const USER_NUMBER = '4915122222222';
const USER_JID = `${USER_NUMBER}@s.whatsapp.net`;

/** Gruppen-JID */
const GROUP_JID = '120363000000000001@g.us';

/** Logger, der nichts ausgibt */
const silentLogger = {
  level: 'silent',
  fatal: () => {},
  error: () => {},
  warn: () => {},
  info: () => {},
  debug: () => {},
  trace: () => {},
  child: () => silentLogger,
};

/**
 * Erzeugt einen Fake-Socket, der alle Aufrufe mitschreibt.
 *
 * @returns {object}
 */
function createFakeSocket() {
  const sent = [];
  const calls = {
    presence: [],
    readMessages: [],
    groupMetadata: [],
  };

  let counter = 0;

  const socket = {
    sent,
    calls,
    user: { id: BOT_JID, name: 'SyrakBot' },

    async sendMessage(jid, content, options = {}) {
      counter += 1;
      const id = `FAKE${String(counter).padStart(6, '0')}`;
      sent.push({ jid, content, options, id });
      return {
        key: { id, remoteJid: jid, fromMe: true },
        message: content,
      };
    },

    async groupMetadata(jid) {
      calls.groupMetadata.push(jid);
      return socket.__groupMetadata || null;
    },

    async sendPresenceUpdate(type, jid) {
      calls.presence.push({ type, jid });
    },

    async readMessages(keys) {
      calls.readMessages.push(keys);
    },

    async updateMediaMessage() {
      return null;
    },

    end() {},

    ev: {
      on() {},
      off() {},
    },
  };

  return socket;
}

/**
 * Baut eine WhatsApp-Nachricht im Baileys-Format.
 *
 * @param {object} options
 * @param {string} options.text
 * @param {string} [options.chatId]
 * @param {string} [options.sender]
 * @param {boolean} [options.fromMe]
 * @param {string} [options.id]
 * @param {object} [options.quoted]
 * @param {string[]} [options.mentions]
 * @param {number} [options.timestamp]
 * @returns {object}
 */
function buildMessage(options = {}) {
  const {
    text = '',
    chatId = GROUP_JID,
    sender = USER_JID,
    fromMe = false,
    id = `MSG${Math.random().toString(36).slice(2, 10)}`,
    quoted = null,
    mentions = [],
    timestamp = Math.floor(Date.now() / 1000),
  } = options;

  const isGroup = chatId.endsWith('@g.us');

  const message = { conversation: text };

  if (quoted || mentions.length > 0) {
    message.extendedTextMessage = {
      text,
      contextInfo: {
        ...(quoted
          ? {
              quotedMessage: quoted.message || { conversation: quoted.text || '' },
              participant: quoted.sender || USER_JID,
              stanzaId: quoted.id || 'QUOTED1',
            }
          : {}),
        ...(mentions.length > 0 ? { mentionedJid: mentions } : {}),
      },
    };
    delete message.conversation;
  }

  return {
    key: {
      remoteJid: chatId,
      fromMe,
      id,
      ...(isGroup ? { participant: sender } : {}),
    },
    message,
    messageTimestamp: timestamp,
    pushName: 'Testnutzer',
  };
}

/**
 * Erzeugt eine vollständige Test-Umgebung.
 *
 * @param {object} [options]
 * @param {object} [options.configOverrides]  Werte, die in `config` gesetzt werden
 * @param {object} [options.groupMetadata]    Standard-Gruppenmetadaten
 * @param {object} [options.ai]               Eigene AI-Instanz
 * @returns {object}
 */
function createHarness(options = {}) {
  const { configOverrides = {}, groupMetadata = null, ai = null } = options;

  /* ---- Konfiguration anpassen und Original merken -------------------- */
  const original = {};
  for (const [key, value] of Object.entries(configOverrides)) {
    original[key] = config[key];
    config[key] = value;
  }

  // Sinnvolle Test-Defaults
  if (!('ownerNumbers' in configOverrides)) {
    original.ownerNumbers = config.ownerNumbers;
    config.ownerNumbers = [OWNER_NUMBER];
  }
  if (!('ownerLids' in configOverrides)) {
    original.ownerLids = config.ownerLids;
    config.ownerLids = [];
  }
  if (!('commandCooldownMs' in configOverrides)) {
    original.commandCooldownMs = config.commandCooldownMs;
    config.commandCooldownMs = 0;
  }
  if (!('replyToUnknownCommands' in configOverrides)) {
    original.replyToUnknownCommands = config.replyToUnknownCommands;
    config.replyToUnknownCommands = true;
  }

  /* ---- Eigenes Konto als Owner registrieren (wie index.js) ----------- */
  const originalSelfJids = config.getSelfJids();
  config.setSelfJids([BOT_JID]);

  /* ---- Temporäres Datenverzeichnis ---------------------------------- */
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'syrak-test-'));
  const stateFile = path.join(tmpDir, 'state.json');

  // Dienste wie der Backup-Dienst leiten ihr Datenverzeichnis von
  // config.stateFile ab – deshalb muss auch die Konfiguration auf das
  // temporäre Verzeichnis zeigen (sonst schreiben Tests in data/backups).
  original.stateFile = config.stateFile;
  config.stateFile = stateFile;

  const store = new Store(stateFile, { logger: silentLogger, saveDelayMs: 0 });
  store.load();

  /* ---- Befehle laden ------------------------------------------------ */
  const registry = loadCommands(COMMANDS_DIR, { logger: silentLogger });

  /* ---- KI ------------------------------------------------------------ */
  const aiInstance = ai || createAi({ config: { ai: { provider: 'none' } }, logger: silentLogger });

  /* ---- Chat-Historie ------------------------------------------------ */
  const chatHistory = new ConversationHistory();

  /* ---- Socket -------------------------------------------------------- */
  const socket = createFakeSocket();
  if (groupMetadata) socket.__groupMetadata = groupMetadata;

  /* ---- 5.0-Dienste --------------------------------------------------- */
  const leveling = createLeveling({ store, config, logger: silentLogger });
  let handlerRef = null;

  const automations = createAutomationEngine({
    config,
    logger: silentLogger,
    store,
    send: async (chatId, text, sendOptions) => (handlerRef ? handlerRef.sendText(chatId, text, sendOptions) : null),
    getStats: () => (handlerRef ? handlerRef.getStats() : {}),
    getGroups: () => [],
  });

  const groups = createGroupService({ config, logger: silentLogger, store, leveling });
  const gamecenter = createGameCenter({ config, logger: silentLogger, store });
  const modules = createModuleRegistry({
    config,
    logger: silentLogger,
    store,
    services: { automations, groups, gamecenter, ai: aiInstance },
  });
  const backup = createBackupService({ config, logger: silentLogger, store });
  const intelligence = createIntelligence({
    config,
    logger: silentLogger,
    store,
    ai: aiInstance,
    getCommands: () => registry,
    telemetry: null,
    getStats: () => (handlerRef ? handlerRef.getStats() : {}),
    getModules: () => modules,
    getDashboard: () => null,
  });

  /* ---- Handler ------------------------------------------------------- */
  const handler = createHandler({
    config,
    logger: silentLogger,
    store,
    ai: aiInstance,
    getCommands: () => registry,
    reloadCommands: () => registry,
    getGroupMetadata: async () => socket.__groupMetadata || null,
    invalidateGroupCache: () => {},
    getSocket: () => socket,
    chatHistory,
    automations,
    intelligence,
    groups,
    gamecenter,
    modules,
    backup,
    leveling,
  });

  handlerRef = handler;
  handler.setSocket(socket);
  handler.setBotJids([BOT_JID]);

  /* ---- ReminderService ---------------------------------------------- */
  const reminders = new ReminderService({
    store,
    logger: silentLogger,
    send: async (chatId, text, sendOptions) => handler.sendText(chatId, text, sendOptions),
  });
  handler.setReminders(reminders);

  /* ---- Hilfsfunktionen ---------------------------------------------- */
  const api = {
    config,
    store,
    registry,
    handler,
    socket,
    reminders,
    chatHistory,
    ai: aiInstance,
    automations,
    intelligence,
    groups,
    gamecenter,
    modules,
    backup,
    leveling,
    tmpDir,
    stateFile,

    /**
     * Schickt eine Nachricht durch den Handler.
     *
     * @param {object} msg
     * @returns {Promise<void>}
     */
    async dispatch(msg) {
      await handler.handleMessage(msg);
    },

    /**
     * Führt einen Befehl aus (Text → Nachricht → Handler).
     *
     * @param {string} text
     * @param {object} [opts]
     * @returns {Promise<object|null>} zuletzt gesendete Nachricht
     */
    async runCommand(text, opts = {}) {
      const { resetCooldown = true, ...messageOptions } = opts;

      if (resetCooldown) handler.cooldowns.clear();

      const msg = buildMessage({ text, ...messageOptions });
      await handler.handleMessage(msg);
      return api.lastSent();
    },

    /**
     * Letzte gesendete Nachricht.
     *
     * @returns {object|null}
     */
    lastSent() {
      return socket.sent.length > 0 ? socket.sent[socket.sent.length - 1] : null;
    },

    /**
     * Alle gesendeten Texte.
     *
     * @returns {string[]}
     */
    sentTexts() {
      return socket.sent.map((entry) => {
        const content = entry.content || {};
        return content.text || content.caption || '';
      });
    },

    /**
     * Setzt die Gruppenmetadaten für den Fake-Socket.
     *
     * @param {object|null} metadata
     */
    setGroupMetadata(metadata) {
      socket.__groupMetadata = metadata;
    },

    /**
     * Räumt alles auf.
     */
    cleanup() {
      try {
        handler.cleanup();
      } catch {
        /* ignorieren */
      }
      try {
        reminders.stop();
      } catch {
        /* ignorieren */
      }
      try {
        automations.stop();
      } catch {
        /* ignorieren */
      }
      try {
        modules.stopAll();
      } catch {
        /* ignorieren */
      }
      try {
        store.close();
      } catch {
        /* ignorieren */
      }
      try {
        fs.rmSync(tmpDir, { recursive: true, force: true });
      } catch {
        /* ignorieren */
      }

      for (const [key, value] of Object.entries(original)) {
        config[key] = value;
      }

      config.setSelfJids(originalSelfJids);
    },
  };

  return api;
}

/**
 * Baut Gruppenmetadaten mit Admins.
 *
 * @param {object} [options]
 * @param {string[]} [options.admins]
 * @param {string} [options.owner]
 * @param {string[]} [options.members]
 * @param {string} [options.subject]
 * @returns {object}
 */
function buildGroupMetadata(options = {}) {
  const {
    admins = [],
    owner = null,
    members = [USER_JID],
    subject = 'Testgruppe',
  } = options;

  const participants = [];

  if (owner) {
    participants.push({ id: owner, admin: 'superadmin' });
  }

  for (const admin of admins) {
    if (admin === owner) continue;
    participants.push({ id: admin, admin: 'admin' });
  }

  for (const member of members) {
    if (member === owner || admins.includes(member)) continue;
    participants.push({ id: member, admin: null });
  }

  return {
    id: GROUP_JID,
    subject,
    participants,
    desc: 'Eine Gruppe für Tests.',
    creation: Math.floor(Date.now() / 1000) - 86400,
    announce: false,
    restrict: false,
  };
}

module.exports = {
  createHarness,
  buildMessage,
  buildGroupMetadata,
  createFakeSocket,
  silentLogger,
  COMMANDS_DIR,
  config,
  BOT_JID,
  BOT_NUMBER,
  OWNER_JID,
  OWNER_NUMBER,
  USER_JID,
  USER_NUMBER,
  GROUP_JID,
};
