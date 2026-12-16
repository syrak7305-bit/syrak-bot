'use strict';

/**
 * ============================================================================
 *  SyrakBot – Einstiegspunkt
 * ============================================================================
 *
 *  Verantwortlich für:
 *    - WhatsApp-Verbindung (Baileys) inkl. QR-Login
 *    - automatische Reconnects mit exponentiellem Backoff
 *    - Session-Verwaltung (auth_info)
 *    - Parsen eingehender Nachrichten
 *    - Laden & Ausführen der Commands aus ./commands
 *    - Cooldowns, Rechteprüfung, Gruppen-Whitelist
 *    - Schutz vor Abstürzen (24/7-Betrieb)
 *
 *  Start:  npm start        (direkt)
 *          pm2 start ecosystem.config.js   (24/7)
 */

const fs = require('fs');
const fsp = require('fs/promises');
const path = require('path');

const P = require('pino');
const qrcode = require('qrcode-terminal');

const {
  makeWASocket,
  useMultiFileAuthState,
  fetchLatestBaileysVersion,
  DisconnectReason,
  getContentType,
  jidNormalizedUser,
  isJidGroup,
  Browsers,
} = require('@whiskeysockets/baileys');

const config = require('./config');

/* ---------------------------------------------------------------------- */
/*  Logging                                                               */
/* ---------------------------------------------------------------------- */

const logger = P({
  level: config.logLevel,
  base: { service: config.botName },
  timestamp: P.stdTimeFunctions.isoTime,
});

/**
 * Baileys bekommt einen eigenen, stillen Logger – sonst wird die Konsole
 * bei jedem Reconnect mit internen Debug-Zeilen geflutet.
 * Für Fehlersuche: LOG_LEVEL=debug setzen.
 */
const waLogger = P({
  level: config.logLevel === 'debug' || config.logLevel === 'trace' ? config.logLevel : 'silent',
  base: undefined,
});

/* ---------------------------------------------------------------------- */
/*  Konstanten                                                            */
/* ---------------------------------------------------------------------- */

const COMMANDS_DIR = path.join(__dirname, 'commands');
const IGNORED_CHAT_SUFFIXES = ['@broadcast', '@newsletter'];

/** Nachrichten-Wrapper, die Baileys je nach Chattyp zusätzlich einpackt */
const MESSAGE_WRAPPERS = [
  'ephemeralMessage',
  'viewOnceMessage',
  'viewOnceMessageV2',
  'viewOnceMessageV2Extension',
  'documentWithCaptionMessage',
  'editedMessage',
];

/** Cache für gesendete Nachrichten (wird für Retry-Receipts benötigt) */
const sentMessageCache = new Map();
const SENT_CACHE_LIMIT = 200;

/** Cache für Gruppen-Metadaten (reduziert API-Calls bei Admin-Checks) */
const groupCache = new Map();

/** Cooldown-Speicher: `${senderJid}:${command}` -> Timestamp (ms) */
const cooldowns = new Map();

/** Laufzeit-Status */
let sock = null;
let commands = new Map();
let reconnectTimer = null;
let reconnectAttempts = 0;
let shuttingDown = false;
let starting = false;

/* ====================================================================== */
/*  Hilfsfunktionen                                                       */
/* ====================================================================== */

/**
 * Entfernt alle Ziffern-filternden Zeichen und liefert die reine Nummer.
 * @param {string} value
 * @returns {string}
 */
function digitsOnly(value) {
  return String(value || '').replace(/\D/g, '');
}

/**
 * Packt verschachtelte Nachrichten (view-once, ephemeral, …) aus.
 * @param {object|null} message
 * @returns {object|null}
 */
function unwrapMessage(message) {
  let current = message;
  for (let depth = 0; depth < 6 && current; depth += 1) {
    let next = null;
    for (const wrapper of MESSAGE_WRAPPERS) {
      if (current[wrapper] && current[wrapper].message) {
        next = current[wrapper].message;
        break;
      }
    }
    if (!next) break;
    current = next;
  }
  return current || null;
}

/**
 * Liefert den Inhaltstyp einer (entpackten) Nachricht.
 * @param {object|null} message
 * @returns {string|null}
 */
function getMessageType(message) {
  if (!message) return null;
  try {
    return getContentType(message) || null;
  } catch {
    return null;
  }
}

/**
 * Extrahiert den sichtbaren Text einer Nachricht (inkl. Captions).
 * @param {object|null} message
 * @returns {string}
 */
function extractText(message) {
  if (!message) return '';
  const type = getMessageType(message);
  if (!type) return '';

  const content = message[type] || {};

  switch (type) {
    case 'conversation':
      return typeof message.conversation === 'string' ? message.conversation : '';
    case 'extendedTextMessage':
      return content.text || '';
    case 'imageMessage':
    case 'videoMessage':
    case 'documentMessage':
    case 'audioMessage':
      return content.caption || '';
    case 'buttonsResponseMessage':
      return content.selectedButtonId || content.selectedDisplayText || '';
    case 'listResponseMessage':
      return content.singleSelectReply?.selectedRowId || content.title || '';
    case 'templateButtonReplyMessage':
      return content.selectedId || content.selectedDisplayText || '';
    case 'interactiveResponseMessage': {
      const params = content.nativeFlowResponseMessage?.paramsJson;
      if (!params) return '';
      try {
        const parsed = JSON.parse(params);
        return parsed.id || parsed.title || '';
      } catch {
        return '';
      }
    }
    default:
      return '';
  }
}

/**
 * contextInfo einer Nachricht (Zitate, Mentions, Replies).
 * @param {object|null} message
 * @returns {object|null}
 */
function getContextInfo(message) {
  const type = getMessageType(message);
  if (!type) return null;
  return message[type]?.contextInfo || null;
}

/**
 * Zitierte Nachricht (falls vorhanden), bereits entpackt.
 * @param {object|null} message
 * @returns {object|null}
 */
function getQuotedMessage(message) {
  const context = getContextInfo(message);
  if (!context || !context.quotedMessage) return null;
  return unwrapMessage(context.quotedMessage);
}

/**
 * JIDs, die in der Nachricht erwähnt wurden.
 * @param {object|null} message
 * @returns {string[]}
 */
function getMentionedJids(message) {
  const context = getContextInfo(message);
  return Array.isArray(context?.mentionedJid) ? context.mentionedJid : [];
}

/**
 * Absender-JID der zitierten Nachricht.
 * @param {object|null} message
 * @returns {string|null}
 */
function getQuotedSender(message) {
  return getContextInfo(message)?.participant || null;
}

/**
 * Absender der aktuellen Nachricht.
 * In Gruppen ist das `participant`, im Privatchat `remoteJid`.
 * @param {object} msg
 * @returns {string|null}
 */
function getSender(msg) {
  const key = msg?.key || {};
  return key.participant || key.participantAlt || key.remoteJid || null;
}

/**
 * Alle bekannten JIDs/Aliase eines Absenders (PN + LID).
 * Wichtig, weil WhatsApp in Gruppen zunehmend LIDs verwendet.
 * @param {object} msg
 * @returns {string[]}
 */
function getSenderCandidates(msg) {
  const key = msg?.key || {};
  const values = [key.participant, key.participantAlt, key.remoteJid, key.remoteJidAlt]
    .filter((value) => typeof value === 'string' && value.length > 0);
  return [...new Set(values)];
}

/**
 * Prüft, ob zwei JIDs dieselbe Person meinen (JID-Vergleich oder Nummer).
 * @param {string} a
 * @param {string} b
 * @returns {boolean}
 */
function sameUser(a, b) {
  if (!a || !b) return false;
  if (a === b) return true;
  const digitsA = digitsOnly(String(a).split('@')[0]);
  const digitsB = digitsOnly(String(b).split('@')[0]);
  return digitsA !== '' && digitsA === digitsB;
}

/**
 * Sucht einen Teilnehmer in den Gruppen-Metadaten.
 * @param {object|null} metadata
 * @param {string} jid
 * @returns {object|null}
 */
function findParticipant(metadata, jid) {
  if (!metadata || !Array.isArray(metadata.participants) || !jid) return null;
  return (
    metadata.participants.find((participant) => {
      const ids = [participant.id, participant.lid, participant.phoneNumber, participant.jid]
        .filter(Boolean);
      return ids.some((id) => sameUser(id, jid));
    }) || null
  );
}

/**
 * Ist die JID Admin (oder Superadmin) der Gruppe?
 * @param {object|null} metadata
 * @param {string} jid
 * @returns {boolean}
 */
function isGroupAdmin(metadata, jid) {
  const participant = findParticipant(metadata, jid);
  if (!participant) return false;
  return Boolean(
    participant.admin === 'admin' ||
      participant.admin === 'superadmin' ||
      participant.isAdmin === true ||
      participant.isSuperAdmin === true,
  );
}

/**
 * Ist die JID der Ersteller/Gründer der Gruppe?
 * @param {object|null} metadata
 * @param {string} jid
 * @returns {boolean}
 */
function isGroupOwner(metadata, jid) {
  if (!metadata || !jid) return false;
  const participant = findParticipant(metadata, jid);
  if (participant?.admin === 'superadmin' || participant?.isSuperAdmin === true) return true;
  return sameUser(metadata.owner, jid) || sameUser(metadata.ownerPn, jid);
}

/**
 * Ist die JID (einer der Kandidaten) Owner des Bots?
 * @param {string[]|string} candidates
 * @returns {boolean}
 */
function isOwner(candidates) {
  const list = Array.isArray(candidates) ? candidates : [candidates];
  return list.some((jid) => config.isOwnerJid(jid));
}

/**
 * Formatiert Millisekunden als "1d 2h 3m 4s".
 * @param {number} ms
 * @returns {string}
 */
function formatUptime(ms) {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  const parts = [];
  if (days > 0) parts.push(`${days}d`);
  if (hours > 0) parts.push(`${hours}h`);
  if (minutes > 0) parts.push(`${minutes}m`);
  if (parts.length === 0 || seconds > 0) parts.push(`${seconds}s`);
  return parts.join(' ');
}

/**
 * Formatiert Bytes lesbar.
 * @param {number} bytes
 * @returns {string}
 */
function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const exponent = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  return `${(bytes / 1024 ** exponent).toFixed(exponent === 0 ? 0 : 1)} ${units[exponent]}`;
}

/**
 * Aktuelle Uhrzeit in der konfigurierten Zeitzone.
 * @returns {string}
 */
function formatTime(date = new Date()) {
  try {
    return new Intl.DateTimeFormat('de-DE', {
      timeZone: config.timeZone,
      dateStyle: 'medium',
      timeStyle: 'medium',
    }).format(date);
  } catch {
    return date.toISOString();
  }
}

/**
 * Sendet eine Textnachricht und fängt Fehler ab.
 * @param {object} socket
 * @param {string} jid
 * @param {string} text
 * @param {object} [options]
 * @returns {Promise<object|null>}
 */
async function sendText(socket, jid, text, options = {}) {
  try {
    const sent = await socket.sendMessage(jid, { text }, options);
    rememberMessage(sent);
    return sent || null;
  } catch (error) {
    logger.error({ err: error, jid }, 'Textnachricht konnte nicht gesendet werden');
    return null;
  }
}

/**
 * Merkt sich eine gesendete Nachricht (für Retry-Receipts).
 * @param {object|null} message
 */
function rememberMessage(message) {
  if (!message || !message.key || !message.key.id) return;
  sentMessageCache.set(message.key.id, message.message);
  if (sentMessageCache.size > SENT_CACHE_LIMIT) {
    const oldest = sentMessageCache.keys().next().value;
    sentMessageCache.delete(oldest);
  }
}

/**
 * Lädt Gruppen-Metadaten mit Cache.
 * @param {object} socket
 * @param {string} jid
 * @param {boolean} [force]
 * @returns {Promise<object|null>}
 */
async function getGroupMetadata(socket, jid, force = false) {
  const cached = groupCache.get(jid);
  if (!force && cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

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
 * Entfernt eine Gruppe aus dem Cache (z. B. nach Teilnehmer-Änderungen).
 * @param {string} jid
 */
function invalidateGroupCache(jid) {
  if (jid) groupCache.delete(jid);
}

/**
 * Prüft den Cooldown und setzt ihn bei Erfolg.
 * @param {string} key
 * @param {number} ms
 * @returns {number} verbleibende Wartezeit in ms (0 = erlaubt)
 */
function checkCooldown(key, ms) {
  if (!ms || ms <= 0) return 0;
  const now = Date.now();
  const blockedUntil = cooldowns.get(key) || 0;
  if (blockedUntil > now) return blockedUntil - now;
  cooldowns.set(key, now + ms);
  return 0;
}

/* ====================================================================== */
/*  Command-Loader                                                        */
/* ====================================================================== */

/**
 * Lädt alle Commands aus einem Verzeichnis.
 *
 * Jedes Command-Modul exportiert:
 *   {
 *     name: 'ping',
 *     aliases: ['p'],
 *     description: '…',
 *     usage: '!ping',
 *     category: 'Allgemein',
 *     groupOnly: false,
 *     adminOnly: false,
 *     ownerOnly: false,
 *     botAdminOnly: false,
 *     async execute(ctx) { … }
 *   }
 *
 * @param {string} [directory]
 * @returns {Map<string, object>} Registry (Name + Aliase)
 */
function loadCommands(directory = COMMANDS_DIR) {
  const registry = new Map();

  if (!fs.existsSync(directory)) {
    logger.error(`Command-Verzeichnis nicht gefunden: ${directory}`);
    return registry;
  }

  const files = fs
    .readdirSync(directory)
    .filter((file) => file.endsWith('.js') && !file.startsWith('_'))
    .sort();

  for (const file of files) {
    const fullPath = path.join(directory, file);

    try {
      delete require.cache[require.resolve(fullPath)];
      const loaded = require(fullPath);
      const command = loaded && loaded.default ? loaded.default : loaded;

      if (!command || typeof command !== 'object') {
        throw new Error('Modul exportiert kein Objekt.');
      }
      if (typeof command.name !== 'string' || command.name.trim() === '') {
        throw new Error('Feld "name" fehlt oder ist ungültig.');
      }
      if (typeof command.execute !== 'function') {
        throw new Error('Funktion "execute()" fehlt.');
      }

      const normalized = {
        aliases: [],
        description: '',
        usage: '',
        category: 'Allgemein',
        groupOnly: false,
        adminOnly: false,
        ownerOnly: false,
        botAdminOnly: false,
        hidden: false,
        ...command,
        name: command.name.trim().toLowerCase(),
        aliases: Array.isArray(command.aliases)
          ? command.aliases.map((alias) => String(alias).toLowerCase()).filter(Boolean)
          : [],
      };

      if (registry.has(normalized.name)) {
        throw new Error(`Befehlsname "${normalized.name}" ist doppelt vergeben.`);
      }

      registry.set(normalized.name, normalized);

      for (const alias of normalized.aliases) {
        if (registry.has(alias)) {
          logger.warn(`Alias "${alias}" von "${normalized.name}" ist bereits vergeben – übersprungen.`);
          continue;
        }
        registry.set(alias, normalized);
      }

      logger.debug(`Command geladen: ${file} → ${normalized.name}`);
    } catch (error) {
      logger.error({ err: error, file }, `Command "${file}" konnte nicht geladen werden`);
    }
  }

  logger.info(`${registry.size} Command-Einträge geladen (inkl. Aliase).`);
  return registry;
}

/**
 * Liefert alle Commands ohne Duplikate (für !help).
 * @returns {object[]}
 */
function getUniqueCommands() {
  return [...new Set(commands.values())].sort((a, b) => a.name.localeCompare(b.name));
}

// Commands direkt beim Laden des Moduls einlesen – so sind sie auch ohne
// vollständigen Socket-Start verfügbar (z. B. für Tests oder Tools).
commands = loadCommands();

/* ====================================================================== */
/*  Nachrichtenverarbeitung                                               */
/* ====================================================================== */

/**
 * Verarbeitet ein einzelnes eingehendes Nachrichtenobjekt.
 * @param {object} socket
 * @param {object} msg
 * @returns {Promise<void>}
 */
async function handleMessage(socket, msg) {
  const key = msg?.key || {};
  const chatId = key.remoteJid;

  if (!msg?.message || !chatId) return;
  if (key.fromMe) return;

  // Status-Updates, Broadcasts und Newsletter ignorieren
  if (chatId === 'status@broadcast') return;
  if (IGNORED_CHAT_SUFFIXES.some((suffix) => chatId.endsWith(suffix))) return;

  const isGroup = chatId.endsWith('@g.us') || isJidGroup(chatId);

  // Gruppen-Whitelist / Blacklist
  if (isGroup && !config.isGroupAllowed(chatId)) {
    logger.debug({ chatId }, 'Gruppe ist nicht freigeschaltet – Nachricht ignoriert.');
    return;
  }

  const content = unwrapMessage(msg.message);
  if (!content) return;

  const text = extractText(content).trim();
  if (!text) return;

  // Präfix prüfen
  let commandText = '';
  if (text.startsWith(config.prefix)) {
    commandText = text.slice(config.prefix.length).trim();
  } else if (!config.prefixRequired) {
    commandText = text;
  } else {
    return;
  }

  if (!commandText) return;

  const [rawName, ...rest] = commandText.split(/\s+/);
  const commandName = rawName.toLowerCase();
  const argsText = rest.join(' ').trim();
  const args = argsText ? argsText.split(/\s+/) : [];

  const command = commands.get(commandName);
  if (!command) {
    if (config.replyToUnknownCommands) {
      await sendText(
        socket,
        chatId,
        `❓ Unbekannter Befehl *${commandName}*.\nTippe *${config.prefix}help* für eine Übersicht.`,
        { quoted: msg },
      );
    }
    return;
  }

  const senderJid = getSender(msg);
  const senderCandidates = getSenderCandidates(msg);
  const senderIsOwner = isOwner(senderCandidates);

  // ---- Rechteprüfung ---------------------------------------------------
  if (command.ownerOnly && !senderIsOwner) {
    await sendText(socket, chatId, '🔒 Dieser Befehl ist nur für den Bot-Owner.', { quoted: msg });
    return;
  }

  if (command.groupOnly && !isGroup) {
    await sendText(socket, chatId, '👥 Dieser Befehl funktioniert nur in Gruppen.', { quoted: msg });
    return;
  }

  let groupMetadata = null;
  const needsMetadata =
    isGroup && (command.adminOnly || command.botAdminOnly || command.groupOnly || command.needsMetadata === true);

  if (needsMetadata) {
    groupMetadata = await getGroupMetadata(socket, chatId);
  }

  if (command.adminOnly) {
    if (!isGroup) {
      await sendText(socket, chatId, '👥 Dieser Befehl funktioniert nur in Gruppen.', { quoted: msg });
      return;
    }
    if (!senderIsOwner) {
      if (!groupMetadata) {
        await sendText(socket, chatId, '⚠️ Gruppeninformationen konnten nicht geladen werden.', { quoted: msg });
        return;
      }
      const senderIsAdmin = senderCandidates.some((jid) => isGroupAdmin(groupMetadata, jid));
      if (!senderIsAdmin) {
        await sendText(socket, chatId, '🔒 Dieser Befehl ist nur für Gruppen-Admins.', { quoted: msg });
        return;
      }
    }
  }

  const botJids = [
    ...new Set(
      [socket.user?.id, socket.user?.lid]
        .filter(Boolean)
        .map((jid) => jidNormalizedUser(jid)),
    ),
  ];
  const botIsAdmin = Boolean(
    groupMetadata && botJids.some((jid) => isGroupAdmin(groupMetadata, jid)),
  );

  if (command.botAdminOnly && !isGroup) {
    await sendText(socket, chatId, '👥 Dieser Befehl funktioniert nur in Gruppen.', { quoted: msg });
    return;
  }

  if (command.botAdminOnly && !botIsAdmin) {
    await sendText(
      socket,
      chatId,
      '⚠️ Ich benötige Admin-Rechte in dieser Gruppe, um das auszuführen.',
      { quoted: msg },
    );
    return;
  }

  // ---- Cooldown --------------------------------------------------------
  const cooldownMs = config.ownerBypassCooldown && senderIsOwner ? 0 : config.commandCooldownMs;
  const remaining = checkCooldown(`${senderJid}:${command.name}`, cooldownMs);

  if (remaining > 0) {
    await sendText(
      socket,
      chatId,
      `⏳ Bitte warte noch *${(remaining / 1000).toFixed(1)}s*, bevor du *${config.prefix}${command.name}* erneut nutzt.`,
      { quoted: msg },
    );
    return;
  }

  // ---- Kontext ---------------------------------------------------------
  /**
   * Sendet beliebigen Inhalt (Text, Bild, Sticker, Kontakt …) in den Chat.
   * @param {object} content
   * @param {object} [options]
   * @returns {Promise<object|null>}
   */
  const send = async (content, options = {}) => {
    try {
      const sent = await socket.sendMessage(chatId, content, { quoted: msg, ...options });
      rememberMessage(sent);
      return sent || null;
    } catch (error) {
      logger.error({ err: error, command: command.name }, 'Nachricht konnte nicht gesendet werden');
      return null;
    }
  };

  const ctx = {
    sock: socket,
    msg,
    key,
    chatId,
    isGroup,
    content,
    sender: senderJid,
    senderCandidates,
    isOwner: senderIsOwner,
    isAdmin: Boolean(
      groupMetadata && senderCandidates.some((jid) => isGroupAdmin(groupMetadata, jid)),
    ),
    isBotAdmin: botIsAdmin,
    botJids,
    groupMetadata,
    command,
    commandName: command.name,
    prefix: config.prefix,
    args,
    argsText,
    text,
    config,
    logger,
    commands,
    helpers: helpersApi,
    send,
    reply: (content, options = {}) =>
      typeof content === 'string' ? send({ text: content }, options) : send(content, options),
    getGroupMetadata: (force = false) => getGroupMetadata(socket, chatId, force),
  };

  // ---- Ausführen -------------------------------------------------------
  const startedAt = Date.now();
  try {
    await command.execute(ctx);
    logger.info(
      { command: command.name, chat: isGroup ? chatId : 'DM', ms: Date.now() - startedAt },
      'Command ausgeführt',
    );
  } catch (error) {
    logger.error({ err: error, command: command.name, chatId }, 'Command-Fehler');
    await sendText(
      socket,
      chatId,
      `❌ Bei *${config.prefix}${command.name}* ist ein Fehler aufgetreten.\n${
        error && error.message ? `_${String(error.message).slice(0, 200)}_` : ''
      }`,
      { quoted: msg },
    );
  }
}

/**
 * Verarbeitet ein messages.upsert-Event.
 * @param {object} socket
 * @param {{messages: object[], type: string}} payload
 * @returns {Promise<void>}
 */
async function handleMessagesUpsert(socket, payload) {
  const { messages, type } = payload || {};
  if (!Array.isArray(messages) || messages.length === 0) return;

  // 'notify' = neue Nachricht; 'append' = Historie/Offline-Sync
  if (type !== 'notify') return;

  for (const msg of messages) {
    try {
      await handleMessage(socket, msg);
    } catch (error) {
      logger.error({ err: error }, 'Fehler beim Verarbeiten einer Nachricht');
    }
  }
}

/* ====================================================================== */
/*  Verbindung / Lifecycle                                                */
/* ====================================================================== */

/**
 * Löscht die Session (nach Logout), damit ein frischer QR erzeugt wird.
 * @returns {Promise<void>}
 */
async function clearSession() {
  try {
    await fsp.rm(config.sessionDir, { recursive: true, force: true });
    logger.warn(`Session-Ordner "${config.sessionDir}" wurde gelöscht.`);
  } catch (error) {
    logger.error({ err: error }, 'Session-Ordner konnte nicht gelöscht werden');
  }
}

/**
 * Plant einen Reconnect ein.
 * @param {number} delay
 */
function scheduleReconnect(delay) {
  if (shuttingDown) return;
  if (reconnectTimer) return;

  const wait = Math.max(0, delay);
  logger.info(`Reconnect in ${(wait / 1000).toFixed(1)}s …`);

  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    start().catch((error) => {
      logger.error({ err: error }, 'Reconnect fehlgeschlagen');
      reconnectAttempts += 1;
      scheduleReconnect(
        Math.min(config.reconnectBaseDelayMs * 2 ** reconnectAttempts, config.reconnectMaxDelayMs),
      );
    });
  }, wait);
}

/**
 * Behandelt connection.update-Events.
 * @param {object} update
 * @returns {Promise<void>}
 */
async function handleConnectionUpdate(update) {
  const { connection, lastDisconnect, qr } = update || {};

  if (qr) {
    console.log('\n══════════════════════════════════════════════════════');
    console.log(`  ${config.botName} – QR-Code zum Anmelden`);
    console.log('  WhatsApp → Einstellungen → Verknüpfte Geräte →');
    console.log('  Gerät verknüpfen → QR-Code scannen');
    console.log('══════════════════════════════════════════════════════\n');
    qrcode.generate(qr, { small: true });
  }

  if (connection === 'connecting') {
    logger.info('Verbinde mit WhatsApp …');
    return;
  }

  if (connection === 'open') {
    reconnectAttempts = 0;

    // Falls noch ein Reconnect-Timer aus einem früheren Abbruch läuft: verwerfen,
    // sonst würde ein zweiter Socket erzeugt.
    if (reconnectTimer) {
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }

    const user = sock?.user;
    logger.info(
      `✅ Verbunden als ${user?.name || 'Unbekannt'} (${user?.id ? jidNormalizedUser(user.id) : '?'})`,
    );
    logger.info(`Präfix: "${config.prefix}" · Commands: ${getUniqueCommands().length}`);
    return;
  }

  if (connection === 'close') {
    if (shuttingDown) return;

    const error = lastDisconnect?.error;
    const statusCode = error?.output?.statusCode ?? error?.statusCode;
    const reason = error?.message || 'unbekannt';

    logger.warn(`Verbindung geschlossen (Code ${statusCode ?? '?'}: ${reason})`);

    // Ausgeloggt → Session ist unbrauchbar, neu paaren
    if (statusCode === DisconnectReason.loggedOut) {
      logger.error(
        'Das Gerät wurde ausgeloggt. Die Session wird verworfen und ein neuer QR-Code erzeugt.',
      );
      await clearSession();
      scheduleReconnect(1000);
      return;
    }

    // Ein anderer Prozess nutzt dieselbe Session → nicht dagegen ankämpfen
    if (statusCode === DisconnectReason.connectionReplaced) {
      logger.fatal(
        'Ein weiterer Client hat die Session übernommen. Es darf nur EINE Bot-Instanz laufen ' +
          '(PM2: instances = 1). Prozess wird beendet.',
      );
      process.exit(1);
      return;
    }

    // Server verlangt Neustart des Sockets
    if (statusCode === DisconnectReason.restartRequired) {
      scheduleReconnect(0);
      return;
    }

    // Alles andere: exponentieller Backoff mit Jitter
    reconnectAttempts += 1;
    const backoff = Math.min(
      config.reconnectBaseDelayMs * 2 ** (reconnectAttempts - 1),
      config.reconnectMaxDelayMs,
    );
    const jitter = Math.floor(Math.random() * 750);
    scheduleReconnect(backoff + jitter);
  }
}

/**
 * Startet (bzw. startet neu) den WhatsApp-Socket.
 * @returns {Promise<void>}
 */
async function start() {
  if (shuttingDown || starting) return;
  starting = true;

  try {
    if (commands.size === 0) {
      commands = loadCommands();
    }

    if (config.ownerNumbers.length === 0) {
      logger.warn(
        'Keine Owner konfiguriert (OWNER_NUMBERS). Admin-/Owner-Befehle bleiben gesperrt.',
      );
    }

    const { state, saveCreds } = await useMultiFileAuthState(config.sessionDir);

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
      emitOwnEvents: false,
      shouldIgnoreJid: (jid) =>
        typeof jid === 'string' &&
        (jid === 'status@broadcast' || IGNORED_CHAT_SUFFIXES.some((suffix) => jid.endsWith(suffix))),
      getMessage: async (key) => (key && key.id ? sentMessageCache.get(key.id) : undefined),
      cachedGroupMetadata: async (jid) => {
        const cached = groupCache.get(jid);
        return cached && cached.expiresAt > Date.now() ? cached.data : undefined;
      },
    });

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
    });

    sock.ev.on('call', (calls) => {
      logger.debug({ count: calls?.length }, 'Eingehender Anruf ignoriert');
    });

    logger.info('Socket erstellt – warte auf Verbindung/QR-Code …');
  } finally {
    starting = false;
  }
}

/**
 * Sauberes Herunterfahren (PM2 sendet SIGINT/SIGTERM).
 * @param {string} signal
 */
async function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;

  logger.info(`${signal} empfangen – ${config.botName} wird beendet …`);

  if (reconnectTimer) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }

  try {
    if (sock) {
      sock.ev.removeAllListeners('connection.update');
      await sock.end(undefined);
    }
  } catch (error) {
    logger.debug({ err: error }, 'Fehler beim Schließen des Sockets');
  }

  logger.info('Auf Wiedersehen.');
  setTimeout(() => process.exit(0), 300);
}

/* ====================================================================== */
/*  Öffentliche Helper-API für Commands                                   */
/* ====================================================================== */

const helpersApi = {
  digitsOnly,
  unwrapMessage,
  getMessageType,
  extractText,
  getContextInfo,
  getQuotedMessage,
  getMentionedJids,
  getQuotedSender,
  getSender,
  getSenderCandidates,
  sameUser,
  findParticipant,
  isGroupAdmin,
  isGroupOwner,
  isOwner,
  formatUptime,
  formatBytes,
  formatTime,
  sendText,
  rememberMessage,
  getGroupMetadata,
  invalidateGroupCache,
  jidNormalizedUser,
};

/* ====================================================================== */
/*  Prozess-Schutz & Start                                                */
/* ====================================================================== */

// 24/7: Ein einzelner Fehler darf den Bot nicht beenden.
process.on('uncaughtException', (error) => {
  logger.error({ err: error }, 'Uncaught Exception – Bot läuft weiter');
});

process.on('unhandledRejection', (reason) => {
  logger.error({ err: reason }, 'Unhandled Rejection – Bot läuft weiter');
});

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

// Aufräum-Intervall für abgelaufene Cooldowns
const cleanupInterval = setInterval(() => {
  const now = Date.now();
  for (const [key, expiresAt] of cooldowns.entries()) {
    if (expiresAt <= now) cooldowns.delete(key);
  }
  for (const [jid, entry] of groupCache.entries()) {
    if (entry.expiresAt <= Date.now()) groupCache.delete(jid);
  }
}, 60_000);
cleanupInterval.unref();

if (require.main === module) {
  start().catch((error) => {
    logger.fatal({ err: error }, 'Start fehlgeschlagen');
    process.exit(1);
  });
}

module.exports = {
  start,
  shutdown,
  loadCommands,
  getUniqueCommands,
  handleMessage,
  handleMessagesUpsert,
  handleConnectionUpdate,
  helpers: helpersApi,
  config,
  logger,
  // Für Tests:
  _internal: {
    sentMessageCache,
    groupCache,
    cooldowns,
    checkCooldown,
    extractText,
    unwrapMessage,
    getSender,
    getSenderCandidates,
    sameUser,
    findParticipant,
    isGroupAdmin,
    isGroupOwner,
    formatUptime,
    formatBytes,
    setCommands: (registry) => {
      commands = registry;
    },
    getCommands: () => commands,
  },
};
