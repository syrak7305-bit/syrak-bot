'use strict';

/**
 * ============================================================================
 *  SyrakBot – Nachrichten-Handler
 * ============================================================================
 *
 *  Das ist der Kern des Bots. Er bekommt eine WhatsApp-Nachricht und
 *  entscheidet, was damit passiert:
 *
 *    1. Ignorieren? (Status, Broadcast, Newsletter, eigene Nachrichten)
 *    2. Gruppen-Whitelist/Blacklist
 *    3. Ist es ein Befehl (Präfix)?  → Rechte prüfen, ausführen
 *    4. Ist es normale Sprache?      → Chat-Modus (falls aktiv)
 *
 *  Bewusst ohne direkte Baileys-Abhängigkeit im Ablauf: der Socket wird als
 *  Parameter/Funktion übergeben. Dadurch lässt sich die komplette Logik mit
 *  einem Fake-Socket testen – inklusive der tatsächlich gesendeten Inhalte.
 */

const {
  unwrapMessage,
  getMessageType,
  extractText,
  getMentionedJids,
  getQuotedSender,
  getSender,
  getSenderCandidates,
} = require('./message');

const helpersBase = require('./helpers');
const { evaluateCommandAccess, resolveGroupRole, resolveBotAdmin } = require('./permissions');
const { CooldownMap, SlidingWindow } = require('./rate-limit');
const { ConversationHistory, evaluateTrigger, stripMentions } = require('./chat-mode');
const moderation = require('./moderation');
const { createLeveling } = require('./leveling');
const personality = require('./personality');
const { createVoice } = require('./voice');

/** Chats, die grundsätzlich ignoriert werden */
const IGNORED_CHAT_SUFFIXES = ['@broadcast', '@newsletter'];

/** Wie viele eigene Nachrichten-IDs erinnert werden (Anti-Selbstantwort) */
const OWN_ID_LIMIT = 500;
const OWN_ID_TTL_MS = 30 * 60 * 1000;

/**
 * @param {object} options
 * @param {object} options.config
 * @param {object} options.logger
 * @param {object} options.store
 * @param {object} [options.ai]
 * @param {() => Map<string, object>} options.getCommands
 * @param {() => Promise<void>} [options.reloadCommands]
 * @param {(jid: string, force?: boolean) => Promise<object|null>} options.getGroupMetadata
 * @param {(jid: string) => void} [options.invalidateGroupCache]
 * @param {() => object|null} [options.getSocket]
 * @param {object|null} [options.reminders]
 * @param {object} [options.chatHistory]
 * @param {object|null} [options.telemetry] Optionale Telemetrie für das Control Center
 * @param {() => object|null} [options.getDashboard] Liefert den Dashboard-Server (für !dashboard)
 * @returns {object}
 */
function createHandler(options) {
  const {
    config,
    logger,
    store,
    ai = null,
    getCommands,
    reloadCommands = null,
    getGroupMetadata,
    invalidateGroupCache = () => {},
    getSocket = () => null,
    reminders: initialReminders = null,
    chatHistory = new ConversationHistory(),
    voice: initialVoice = null,
    telemetry: initialTelemetry = null,
    getDashboard = () => null,
    automations = null,
    intelligence = null,
    groups = null,
    gamecenter = null,
    modules = null,
    backup = null,
    leveling: initialLeveling = null,
  } = options;

  /**
   * Meldet eine Aktivität an die optionale Telemetrie. Fehler dürfen den
   * Nachrichtenfluss niemals stören.
   *
   * @param {object} entry
   */
  function trackActivity(entry) {
    if (!initialTelemetry || typeof initialTelemetry.recordActivity !== 'function') return;
    try {
      initialTelemetry.recordActivity(entry);
    } catch (error) {
      logger.debug({ err: error }, 'Telemetrie-Aktivität fehlgeschlagen');
    }
  }

  /**
   * Meldet einen Fehler an die optionale Telemetrie.
   *
   * @param {object} entry
   */
  function trackError(entry) {
    if (!initialTelemetry || typeof initialTelemetry.recordError !== 'function') return;
    try {
      initialTelemetry.recordError(entry);
    } catch (error) {
      logger.debug({ err: error }, 'Telemetrie-Fehler fehlgeschlagen');
    }
  }

  /**
   * Zählt Gruppenaktivität (nur Metadaten).
   *
   * @param {string} chatId
   * @param {{command?: boolean}} [options]
   */
  function trackGroup(chatId, options) {
    if (!initialTelemetry || typeof initialTelemetry.recordGroupActivity !== 'function') return;
    try {
      initialTelemetry.recordGroupActivity(chatId, options);
    } catch (error) {
      logger.debug({ err: error }, 'Telemetrie-Gruppenaktivität fehlgeschlagen');
    }
  }

  /* ------------------------------------------------------------------ */
  /*  Zustand                                                            */
  /* ------------------------------------------------------------------ */

  let socket = null;
  let reminders = initialReminders;
  let botJids = [];

  /** Drossel für Spam-Hinweise pro Chat/Nutzer (60s). */
  const spamNoticeAt = new Map();

  /**
   * Level-System. Wird hier erzeugt, weil es den Store braucht und weil
   * jede eingehende Nachricht XP auslösen soll – nicht nur Befehle.
   */
  const leveling = initialLeveling || createLeveling({ store, config, logger });

  /**
   * Sprachnachrichten. Wird nur erzeugt, wenn eine KI existiert; ohne
   * Transkriptionsmodell meldet `voice.isSupported()` ehrlich `false`.
   */
  const voice = initialVoice || (ai ? createVoice({ config, logger, ai }) : null);

  const cooldowns = new CooldownMap();
  const chatLimiter = new SlidingWindow({
    limit: config.chatMode?.maxPerHour || 30,
    windowMs: 60 * 60 * 1000,
  });

  /** Zuletzt von uns gesendete Nachrichten-IDs → Zeitpunkt */
  const ownSentIds = new Map();

  /**
   * Zuletzt von uns gesendete Texte pro Chat → Zeitpunkt.
   *
   * Sicherheitsnetz gegen Antwort-Schleifen: Falls WhatsApp eine eigene
   * Nachricht mit einer *anderen* ID zurückspiegelt (Race zwischen
   * `sendMessage()` und dem `messages.upsert`-Event), wird sie trotzdem
   * erkannt und nicht erneut verarbeitet.
   */
  const ownSentTexts = new Map();

  /**
   * Zaehler fuer `!stats`.
   *
   * Bewusst im Arbeitsspeicher: Bei jeder Nachricht in die JSON-Datei zu
   * schreiben waere unnoetig teuer. `flushStats()` schreibt die Werte
   * periodisch (und beim Herunterfahren) in den Store.
   */
  const stats = {
    messages: 0,
    commands: 0,
    errors: 0,
    byCommand: {},
    since: Date.now(),
  };

  /** Hilfsfunktionen, die Zugriff auf den Socket-Zustand brauchen */
  const helpers = Object.assign(Object.create(null), helpersBase, {
    invalidateGroupCache: (jid) => invalidateGroupCache(jid),
    getGroupMetadata: (jid, force = false) => resolveGroupMetadata(jid, force),
  });

  /* ------------------------------------------------------------------ */
  /*  Socket / Identität                                                 */
  /* ------------------------------------------------------------------ */

  function currentSocket() {
    return socket || getSocket();
  }

  /**
   * Setzt den Socket (auch für Tests).
   *
   * @param {object|null} next
   */
  function setSocket(next) {
    socket = next;
  }

  /**
   * Setzt die eigenen JIDs (Bot-Nummer, ggf. LID).
   *
   * @param {string[]} jids
   */
  function setBotJids(jids) {
    botJids = Array.isArray(jids) ? jids.filter(Boolean) : [];
  }

  function getBotJids() {
    const fromSocket = currentSocket()?.user;
    const list = [...botJids];

    if (fromSocket) {
      if (fromSocket.id) list.push(fromSocket.id);
      if (fromSocket.lid) list.push(fromSocket.lid);
    }

    return [...new Set(list.map((jid) => helpersBase.normalizeJid(jid)).filter(Boolean))];
  }

  /**
   * Merkt sich eine selbst gesendete Nachricht, damit der Bot nicht auf sich
   * selbst antwortet (bei `emitOwnEvents: true` kommen eigene Nachrichten
   * zurück).
   *
   * @param {object|null} message
   */
  function rememberOwnMessage(message) {
    const id = message?.key?.id;
    if (!id) return;

    ownSentIds.set(id, Date.now());

    if (ownSentIds.size > OWN_ID_LIMIT) {
      const oldest = ownSentIds.keys().next().value;
      ownSentIds.delete(oldest);
    }
  }

  /**
   * @param {string} id
   * @returns {boolean}
   */
  function isOwnSentId(id) {
    if (!id) return false;
    const at = ownSentIds.get(id);
    if (!at) return false;

    if (Date.now() - at > OWN_ID_TTL_MS) {
      ownSentIds.delete(id);
      return false;
    }

    return true;
  }

  /**
   * Merkt sich den Text einer selbst gesendeten Nachricht.
   *
   * @param {string} chatId
   * @param {string} text
   */
  function rememberOwnText(chatId, text) {
    const value = String(text || '').trim();
    if (!chatId || !value) return;

    ownSentTexts.set(`${chatId}|${value.slice(0, 200)}`, Date.now());

    if (ownSentTexts.size > OWN_ID_LIMIT) {
      const oldest = ownSentTexts.keys().next().value;
      ownSentTexts.delete(oldest);
    }
  }

  /**
   * Hat der Bot genau diesen Text kürzlich in diesen Chat gesendet?
   *
   * @param {string} chatId
   * @param {string} text
   * @returns {boolean}
   */
  function isOwnTextEcho(chatId, text) {
    const value = String(text || '').trim();
    if (!chatId || !value) return false;

    const key = `${chatId}|${value.slice(0, 200)}`;
    const at = ownSentTexts.get(key);
    if (!at) return false;

    if (Date.now() - at > OWN_ID_TTL_MS) {
      ownSentTexts.delete(key);
      return false;
    }

    return true;
  }

  /* ------------------------------------------------------------------ */
  /*  Senden                                                             */
  /* ------------------------------------------------------------------ */

  /**
   * Sendet beliebigen Inhalt in einen Chat.
   *
   * @param {string} jid
   * @param {object} content
   * @param {object} [sendOptions]
   * @returns {Promise<object|null>}
   */
  async function sendContent(jid, content, sendOptions = {}) {
    const activeSocket = currentSocket();
    if (!activeSocket) return null;

    try {
      const sent = await activeSocket.sendMessage(jid, content, sendOptions);
      helpersBase.rememberMessage(sent);
      rememberOwnMessage(sent);
      rememberOwnText(jid, content?.text || content?.caption);
      return sent || null;
    } catch (error) {
      logger.error({ err: error, jid }, 'Nachricht konnte nicht gesendet werden');
      return null;
    }
  }

  /**
   * Sendet Text.
   *
   * @param {string} jid
   * @param {string} text
   * @param {object} [sendOptions]
   * @returns {Promise<object|null>}
   */
  async function sendText(jid, text, sendOptions = {}) {
    return sendContent(jid, { text }, sendOptions);
  }

  /* ------------------------------------------------------------------ */
  /*  Gruppen-Metadaten                                                  */
  /* ------------------------------------------------------------------ */

  /**
   * @param {string} jid
   * @param {boolean} [force]
   * @returns {Promise<object|null>}
   */
  async function resolveGroupMetadata(jid, force = false) {
    if (!jid) return null;
    try {
      return await getGroupMetadata(jid, force);
    } catch (error) {
      logger.warn({ err: error, jid }, 'Gruppen-Metadaten konnten nicht geladen werden');
      return null;
    }
  }

  /* ------------------------------------------------------------------ */
  /*  Chat-Modus                                                         */
  /* ------------------------------------------------------------------ */

  /**
   * Ist der Chat-Modus für diesen Chat aktiv?
   *
   * @param {string} chatId
   * @param {boolean} isGroup
   * @returns {boolean}
   */
  function isChatModeEnabled(chatId, isGroup) {
    const stored = store.getChat(chatId).chatMode;

    if (typeof stored === 'boolean') return stored;

    const fallback = config.chatMode?.defaultMode || 'dm';
    if (fallback === 'all') return true;
    if (fallback === 'dm') return !isGroup;
    return false;
  }

  /**
   * Beantwortet eine normale Nachricht über die KI.
   *
   * @param {object} params
   * @returns {Promise<boolean>} true, wenn geantwortet wurde
   */
  async function handleChatMessage(params) {
    const { chatId, isGroup, text, msg, groupMetadata, senderCandidates, fromVoice = false } = params;

    if (!ai || typeof ai.isConfigured !== 'function' || !ai.isConfigured()) {
      return false;
    }

    const botNames = [config.botName, ...(config.chatMode?.aliases || [])].filter(Boolean);
    const mentioned = getMentionedJids(msg.message);
    const ownJids = getBotJids();

    const isMentioned = mentioned.some((jid) =>
      ownJids.some((own) => helpersBase.sameUser(jid, own)),
    );

    const quotedSender = getQuotedSender(msg.message);
    const isReplyToBot = Boolean(
      quotedSender && ownJids.some((own) => helpersBase.sameUser(quotedSender, own)),
    );

    const trigger = evaluateTrigger({
      text,
      isGroup,
      chatEnabled: isChatModeEnabled(chatId, isGroup),
      isMentioned,
      isReplyToBot,
      botNames,
    });

    if (!trigger.respond) return false;

    // Cooldown pro Chat: verhindert, dass der Bot in einer hitzigen Gruppe
    // jede zweite Nachricht beantwortet.
    const cooldownMs = config.chatMode?.cooldownMs ?? 8000;
    if (cooldowns.check(`chat:${chatId}`, cooldownMs) > 0) {
      logger.debug({ chatId }, 'Chat-Antwort durch Cooldown gebremst');
      return false;
    }

    if (!chatLimiter.allow(chatId)) {
      logger.debug({ chatId }, 'Chat-Antwort durch Stundenlimit gebremst');
      return false;
    }

    const senderName = senderCandidates?.[0]
      ? String(senderCandidates[0]).split('@')[0]
      : undefined;

    const promptText = fromVoice
      ? `[Automatisch transkribierte Sprachnachricht] ${trigger.prompt}`
      : trigger.prompt;

    const prompt = ai.userMessage(promptText, {
      isGroup,
      groupName: groupMetadata?.subject,
      senderName,
    });

    // Tippanzeige – rein kosmetisch, Fehler werden ignoriert
    try {
      await currentSocket()?.sendPresenceUpdate?.('composing', chatId);
    } catch {
      /* ignorieren */
    }

    try {
      const answer = await ai.chat(promptText, {
        history: chatHistory.forAi(chatId),
        system: config.chatMode?.systemPrompt || undefined,
      });

      chatHistory.add(chatId, 'user', prompt);
      chatHistory.add(chatId, 'assistant', answer);

      await sendText(chatId, answer, { quoted: msg });
      return true;
    } catch (error) {
      logger.warn({ err: error, chatId }, 'KI-Antwort fehlgeschlagen');

      trackError({
        scope: 'ai',
        message: error && error.message ? error.message : String(error),
        code: error && error.code ? String(error.code) : 'ai_error',
        chatId,
      });

      const message =
        error && error.code === 'not_configured'
          ? '🤖 Der Chat-Modus ist nicht eingerichtet.'
          : '🤖 Ich konnte gerade keine Antwort erzeugen. Bitte versuche es später erneut.';

      await sendText(chatId, message, { quoted: msg });
      return false;
    }
  }

  /* ------------------------------------------------------------------ */
  /*  Befehle                                                            */
  /* ------------------------------------------------------------------ */

  /**
   * Baut den Kontext für `command.execute(ctx)`.
   *
   * @param {object} params
   * @returns {object}
   */
  function buildContext(params) {
    const {
      msg,
      key,
      chatId,
      isGroup,
      content,
      text,
      command,
      args,
      argsText,
      sender,
      senderCandidates,
      senderIsOwner,
      groupMetadata,
      isAdmin,
      isBotAdmin,
    } = params;

    /**
     * Sendet Inhalt in den aktuellen Chat.
     *
     * `mentions` gehört bei Baileys in den *Inhalt* der Nachricht
     * (`{ text, mentions: [...] }`) und nicht in die Sendeoptionen.
     * Damit Befehle beides schreiben dürfen, wird hier normalisiert.
     *
     * @param {object|string} contentToSend
     * @param {object} [sendOptions]
     */
    const send = (contentToSend, sendOptions = {}) => {
      const { mentions, ...restOptions } = sendOptions;

      if (
        Array.isArray(mentions) &&
        mentions.length > 0 &&
        contentToSend &&
        typeof contentToSend === 'object' &&
        !contentToSend.mentions
      ) {
        return sendContent(
          chatId,
          { ...contentToSend, mentions },
          { quoted: msg, ...restOptions },
        );
      }

      return sendContent(chatId, contentToSend, { quoted: msg, ...restOptions });
    };

    return {
      sock: currentSocket(),
      msg,
      key,
      chatId,
      isGroup,
      content,
      sender,
      senderCandidates,
      isOwner: senderIsOwner,
      isAdmin,
      isBotAdmin,
      botJids: getBotJids(),
      groupMetadata,
      command,
      commandName: command.name,
      prefix: config.prefix,
      args,
      argsText,
      text,
      config,
      logger,
      commands: getCommands(),
      helpers,
      store,
      ai,
      voice,
      reminders,
      chatHistory,
      dashboard: typeof getDashboard === 'function' ? getDashboard() : null,
      leveling,
      automations,
      intelligence,
      groups,
      gamecenter,
      modules,
      backup,
      personality,
      getStats,
      reloadCommands,
      send,
      reply: (contentToSend, sendOptions = {}) =>
        typeof contentToSend === 'string'
          ? send({ text: contentToSend }, sendOptions)
          : send(contentToSend, sendOptions),
      getGroupMetadata: (force = false) => resolveGroupMetadata(chatId, force),
    };
  }

  /**
   * Führt einen Befehl aus – mit Timeout und Fehlerisolierung.
   *
   * @param {object} command
   * @param {object} ctx
   */
  async function executeCommand(command, ctx) {
    const startedAt = Date.now();
    // Einheitliches Timeout fuer alle Befehle. Ein eigener Wert pro Befehl
    // waere hier verwirrend, weil `cooldownMs` nichts mit der Laufzeit zu tun
    // hat (das war ein Rest aus einer frueheren Version).
    const timeoutMs = config.commandTimeoutMs;

    let timer = null;

    try {
      await Promise.race([
        Promise.resolve().then(() => command.execute(ctx)),
        new Promise((_, reject) => {
          timer = setTimeout(
            () => reject(new Error(`Zeitüberschreitung nach ${Math.round(timeoutMs / 1000)}s`)),
            timeoutMs,
          );
          if (typeof timer.unref === 'function') timer.unref();
        }),
      ]);

      recordCommand(command.name);

      trackActivity({
        type: 'command',
        chatId: ctx.chatId,
        command: command.name,
        ok: true,
        durationMs: Date.now() - startedAt,
        senderRole: ctx.isOwner ? 'owner' : ctx.isAdmin ? 'admin' : 'user',
      });
      if (ctx.isGroup) trackGroup(ctx.chatId, { command: true });

      logger.info(
        { command: command.name, chat: ctx.isGroup ? ctx.chatId : 'DM', ms: Date.now() - startedAt },
        'Command ausgeführt',
      );
    } catch (error) {
      stats.errors += 1;

      trackError({
        scope: 'command',
        message: error && error.message ? error.message : String(error),
        code: 'command_error',
        chatId: ctx.chatId,
        command: command.name,
      });
      trackActivity({
        type: 'command',
        chatId: ctx.chatId,
        command: command.name,
        ok: false,
        durationMs: Date.now() - startedAt,
        senderRole: ctx.isOwner ? 'owner' : ctx.isAdmin ? 'admin' : 'user',
        detail: error && error.message ? String(error.message).slice(0, 120) : null,
      });
      // In DMs ist die Chat-ID die Telefonnummer des Nutzers. Deshalb wird sie
      // nur bei Gruppen geloggt (Datenschutz).
      logger.error(
        { err: error, command: command.name, chat: ctx.isGroup ? ctx.chatId : 'DM' },
        'Command-Fehler',
      );

      const detail = error && error.message ? `\n_${String(error.message).slice(0, 200)}_` : '';
      await sendText(
        ctx.chatId,
        `❌ Bei *${config.prefix}${command.name}* ist ein Fehler aufgetreten.${detail}\n_${personality.errorQuip()}_`,
        { quoted: ctx.msg },
      );
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  /* ------------------------------------------------------------------ */
  /*  Level-System                                                       */
  /* ------------------------------------------------------------------ */

  /**
   * Vergibt XP für eine Nachricht und schreibt bei Bedarf eine Level-Up-
   * Nachricht in den Chat.
   *
   * Bewusst mit eigenem try/catch: Das Level-System ist Beiwerk. Wenn es
   * scheitert, muss der eigentliche Befehl trotzdem laufen.
   *
   * @param {{msg: object, chatId: string, isGroup: boolean, text: string}} params
   * @returns {Promise<object|null>}
   */
  async function awardXp({ msg, chatId, isGroup, text }) {
    if (!config.xpEnabled) return null;

    try {
      let candidates = getSenderCandidates(msg);

      // LID → Telefonnummer: nur in Gruppen und nur, wenn Metadaten schon
      // im Cache liegen. Ein zusätzlicher API-Aufruf pro Nachricht wäre
      // unnötig teuer.
      if (isGroup && candidates.some((id) => String(id).endsWith('@lid'))) {
        const metadata = await resolveGroupMetadata(chatId).catch(() => null);
        if (metadata) candidates = helpersBase.expandSenderCandidates(candidates, metadata);
      }

      const pushName =
        msg?.pushName || msg?.verifiedBizName || msg?.key?.participantPn || '';

      const result = leveling.addMessageXp({
        chatId,
        candidates,
        text,
        name: pushName ? String(pushName).slice(0, 40) : '',
      });

      if (!result) return null;

      if (result.levelUp && config.xpAnnounceLevelUp) {
        const display = result.record?.name || 'Jemand';
        await sendText(chatId, personality.levelUpText({ name: display, level: result.level }));
      }

      return result;
    } catch (error) {
      logger.debug({ err: error, chat: isGroup ? chatId : 'DM' }, 'XP-Vergabe fehlgeschlagen');
      return null;
    }
  }

  /* ------------------------------------------------------------------ */
  /*  Hauptablauf                                                        */
  /* ------------------------------------------------------------------ */

  /**
   * Verarbeitet eine einzelne Nachricht.
   *
   * @param {object} msg
   * @returns {Promise<void>}
   */
  async function handleMessage(msg) {
    const key = msg?.key || {};
    const chatId = key.remoteJid;

    if (!msg?.message || !chatId) return;

    // ---- Eigene Nachrichten -------------------------------------------
    // Standardmäßig werden eigene Nachrichten verarbeitet, weil der Bot auf
    // dem Konto seines Besitzers läuft: Nur so kann der Owner vom eigenen
    // Handy aus Befehle senden.
    //
    // Nachrichten, die der Bot selbst gesendet hat, werden erkannt und
    // übersprungen – sonst würde er sich selbst antworten (Endlosschleife).
    if (key.fromMe && !config.processOwnMessages) return;
    if (key.fromMe && isOwnSentId(key.id)) return;

    if (chatId === 'status@broadcast') return;
    if (IGNORED_CHAT_SUFFIXES.some((suffix) => chatId.endsWith(suffix))) return;

    const isGroup = chatId.endsWith('@g.us');

    if (isGroup && !config.isGroupAllowed(chatId)) {
      logger.debug({ chatId }, 'Gruppe ist nicht freigeschaltet – Nachricht ignoriert.');
      return;
    }

    const content = unwrapMessage(msg.message);
    if (!content) return;

    let text = extractText(content).trim();
    let fromVoice = false;

    // ---- Sprachnachrichten ---------------------------------------------
    // Eine Sprachnachricht hat keinen Text. Wenn die KI eine Transkription
    // anbietet, wird sie hier in Text umgewandelt und läuft danach durch
    // den Chat-Modus. Ohne Transkriptionsmodell wird ehrlich geantwortet –
    // aber nur dort, wo der Chat-Modus ohnehin aktiv wäre (kein Spam in
    // Gruppen, in denen der Bot gar nicht antworten soll).
    if (!text && voice) {
      const audioInfo = voice.getAudioInfo(content);

      if (audioInfo) {
        const chatModeActive = isChatModeEnabled(chatId, isGroup);

        if (!voice.isSupported()) {
          if (chatModeActive) {
            await sendText(
              chatId,
              '🎙️ Sprachnachrichten kann ich gerade nicht transkribieren. Frag den Owner nach *AI_TRANSCRIBE_MODEL* oder schreib mir einfach.',
              { quoted: msg },
            );
          }
          return;
        }

        const voiceResult = await voice.transcribeMessage(currentSocket(), msg, content);

        if (!voiceResult.ok) {
          logger.warn(
            { chat: isGroup ? chatId : 'DM', code: voiceResult.code },
            'Sprachnachricht konnte nicht transkribiert werden',
          );

          if (chatModeActive) {
            await sendText(chatId, `🎙️ ${voiceResult.error}`, { quoted: msg });
          }
          return;
        }

        text = String(voiceResult.text || '').trim();
        fromVoice = true;

        if (!text) return;
      }
    }

    if (!text) return;

    recordMessage();

    // ---- Telemetrie: Nachricht -------------------------------------------
    trackActivity({
      type: 'message',
      chatId,
      detail: fromVoice ? 'Sprachnachricht transkribiert' : null,
    });
    if (isGroup) trackGroup(chatId);

    // ---- XP --------------------------------------------------------------
    // Jede Nachricht bringt XP – nicht nur Befehle. Das läuft bewusst vor
    // der Präfix-Prüfung, damit auch normale Unterhaltung zählt.
    // `awardXp` schluckt alle Fehler selbst: Ein kaputter Level-Eintrag darf
    // niemals verhindern, dass ein Befehl ausgeführt wird.
    await awardXp({ msg, chatId, isGroup, text });

    // ---- Antilink ------------------------------------------------------
    if (isGroup) {
      try {
        await enforceAntilink({ msg, key, chatId, text });
      } catch (error) {
        logger.debug({ err: error, chatId }, 'Antilink-Pruefung fehlgeschlagen');
      }
    }

    // ---- Gruppen-Dienste: Aktivität, Spam, Keyword-Automatisierungen ----
    if (isGroup) {
      try {
        const groupSender = getSender(msg);
        const pushName = msg?.pushName || '';

        if (groups) {
          groups.recordActivity(chatId, groupSender, { name: pushName });

          const spam = groups.checkSpam({ chatId, userId: groupSender, text });
          if (spam && spam.spam) {
            const profile = groups.getProfile(chatId);

            if (profile.moderation.deleteSpam) {
              const socket = currentSocket();
              if (socket && typeof socket.sendMessage === 'function') {
                await socket.sendMessage(chatId, { delete: key }).catch(() => {});
              }
            }

            const noticeKey = `${chatId}|${groupSender}`;
            const lastNotice = spamNoticeAt.get(noticeKey) || 0;
            if (Date.now() - lastNotice > 60000) {
              spamNoticeAt.set(noticeKey, Date.now());
              await sendText(
                chatId,
                '🛡️ Bitte achte auf einen fairen Umgang – zu viele Nachrichten in kurzer Zeit.',
                { quoted: msg },
              );
            }
          }
        }

        if (automations) {
          await automations.handleEvent('message', { chatId, text, userId: groupSender });
        }
      } catch (error) {
        logger.debug({ err: error, chatId }, 'Gruppen-Dienste fehlgeschlagen');
      }
    }

    // Zweites Sicherheitsnetz: identischer Text, den wir gerade gesendet haben
    if (key.fromMe && isOwnTextEcho(chatId, text)) {
      logger.debug({ chatId }, 'Eigene Nachricht (Text-Echo) übersprungen');
      return;
    }

    // ---- Präfix / Chat-Modus ------------------------------------------
    const hasPrefix = typeof config.prefix === 'string' && text.startsWith(config.prefix);

    let commandText = '';
    if (hasPrefix) {
      commandText = text.slice(config.prefix.length).trim();
    } else if (!config.prefixRequired) {
      commandText = text;
    }

    // Kein Befehl → vielleicht Chat-Modus. Transkribierte Sprachnachrichten
    // werden nie als Befehl ausgeführt (Sicherheit: niemand soll per
    // Sprachnachricht unbeabsichtigt Befehle auslösen).
    if (!commandText || fromVoice) {
      const senderCandidates = getSenderCandidates(msg);
      const groupMetadata = isGroup ? await resolveGroupMetadata(chatId) : null;

      await handleChatMessage({
        chatId,
        isGroup,
        text,
        msg,
        groupMetadata,
        senderCandidates,
        fromVoice,
      });
      return;
    }

    const [rawName, ...rest] = commandText.split(/\s+/);
    const commandName = String(rawName || '').toLowerCase();
    const argsText = rest.join(' ').trim();
    const args = argsText ? argsText.split(/\s+/) : [];

    const registry = getCommands();
    const command = registry.get(commandName);

    // Global deaktivierte Befehle (Dashboard → Command Manager) werden still
    // ignoriert. Kein Fehler, keine Antwort – so entstehen keine Schleifen.
    if (command && store) {
      const settings = store.getMeta('commandSettings', null);
      if (settings && Array.isArray(settings.disabled) && settings.disabled.includes(command.name)) {
        return;
      }
    }

    if (!command) {
      // Kein Befehl gefunden: im Chat-Modus darf die KI antworten,
      // sonst gibt es einen hilfreichen Hinweis.
      if (!hasPrefix && isChatModeEnabled(chatId, isGroup)) {
        const groupMetadata = isGroup ? await resolveGroupMetadata(chatId) : null;
        await handleChatMessage({
          chatId,
          isGroup,
          text,
          msg,
          groupMetadata,
          senderCandidates: getSenderCandidates(msg),
        });
        return;
      }

      if (config.replyToUnknownCommands) {
        const unknownText =
          intelligence && typeof intelligence.unknownCommandText === 'function'
            ? intelligence.unknownCommandText(commandName)
            : personality.unknownCommandText(commandName, config.prefix);
        await sendText(chatId, unknownText, {
          quoted: msg,
        });
      }
      return;
    }

    // ---- Absender & Rolle ---------------------------------------------
    const sender = getSender(msg);

    // Befehlsnutzung für die Gruppenstatistik zählen (nur Metadaten).
    if (isGroup && groups) {
      try {
        groups.recordCommand(chatId, sender, msg?.pushName || '');
      } catch (error) {
        logger.debug({ err: error, chatId }, 'Befehlszählung fehlgeschlagen');
      }
    }

    // Alle bekannten Kennungen des Absenders (Telefonnummer **und** LID).
    let senderCandidates = getSenderCandidates(msg);

    // Nachrichten des eigenen Kontos stammen immer vom Owner: Der Bot läuft
    // auf dem Konto seines Besitzers. Damit funktionieren Owner-Befehle auch
    // ohne OWNER_NUMBERS.
    if (key.fromMe) {
      senderCandidates = [...new Set([...senderCandidates, ...getBotJids()])];
    }

    const needsMetadata =
      isGroup &&
      (command.adminOnly ||
        command.botAdminOnly ||
        command.groupOnly ||
        command.ownerOnly ||
        command.needsMetadata === true);

    const groupMetadata = needsMetadata ? await resolveGroupMetadata(chatId) : null;

    // LID ↔ Telefonnummer: WhatsApp liefert in Gruppen häufig nur die LID.
    // Über die Gruppen-Metadaten werden alle bekannten Kennungen ergänzt,
    // damit OWNER_NUMBERS auch in diesem Fall greift.
    if (groupMetadata) {
      senderCandidates = helpersBase.expandSenderCandidates(senderCandidates, groupMetadata);
    }

    const senderIsOwner = helpersBase.isOwner(senderCandidates);

    const role = resolveGroupRole(groupMetadata, senderCandidates);
    const botIsAdmin = resolveBotAdmin(groupMetadata, getBotJids());

    // ---- Rechteprüfung -------------------------------------------------
    const access = evaluateCommandAccess({
      command,
      isGroup,
      isOwner: senderIsOwner,
      isAdmin: role.isAdmin,
      isBotAdmin: botIsAdmin,
      metadataMissing: needsMetadata && !groupMetadata,
    });

    if (!access.allowed) {
      await sendText(chatId, access.reason, { quoted: msg });
      return;
    }

    // ---- Cooldown ------------------------------------------------------
    const cooldownMs =
      Number.isFinite(Number(command.cooldownMs)) && command.cooldownMs !== null
        ? Number(command.cooldownMs)
        : config.commandCooldownMs;

    const effectiveCooldown = config.ownerBypassCooldown && senderIsOwner ? 0 : cooldownMs;
    const remaining = cooldowns.check(`${sender}:${command.name}`, effectiveCooldown);

    if (remaining > 0) {
      await sendText(
        chatId,
        `⏳ Bitte warte noch *${(remaining / 1000).toFixed(1)}s*, bevor du *${config.prefix}${
          command.name
        }* erneut nutzt.`,
        { quoted: msg },
      );
      return;
    }

    // ---- Ausführen -----------------------------------------------------
    const ctx = buildContext({
      msg,
      key,
      chatId,
      isGroup,
      content,
      text,
      command,
      args,
      argsText,
      sender,
      senderCandidates,
      senderIsOwner,
      groupMetadata,
      isAdmin: role.isAdmin,
      isBotAdmin: botIsAdmin,
    });

    await executeCommand(command, ctx);
  }

  /**
   * Verarbeitet ein `messages.upsert`-Event.
   *
   * @param {{messages?: object[], type?: string}} payload
   * @returns {Promise<number>} Anzahl verarbeiteter Nachrichten
   */
  async function handleMessagesUpsert(payload) {
    const { messages, type } = payload || {};

    if (!Array.isArray(messages) || messages.length === 0) return 0;

    // 'notify' = neue Nachricht, 'append' = Historie/Offline-Sync.
    // Historie wird standardmäßig NICHT verarbeitet – sonst würde der Bot
    // beim ersten Verbinden alte Befehle ausführen.
    const accepted = type === 'notify' || (type === 'append' && config.processAppend);
    if (!accepted) return 0;

    let handled = 0;

    for (const msg of messages) {
      try {
        await handleMessage(msg);
        handled += 1;
      } catch (error) {
        logger.error({ err: error }, 'Fehler beim Verarbeiten einer Nachricht');
        trackError({
          scope: 'message',
          message: error && error.message ? error.message : String(error),
          code: 'message_error',
        });
      }
    }

    return handled;
  }

  /* ------------------------------------------------------------------ */
  /*  Antilink                                                           */
  /* ------------------------------------------------------------------ */

  /**
   * Prueft eine Gruppennachricht auf Links und entfernt sie bei Bedarf.
   *
   * Regeln:
   *   - nur wenn die Gruppe `antilink.enabled` gesetzt hat
   *   - Owner und Gruppen-Admins duerfen Links posten
   *   - geloescht wird nur, wenn der Bot Gruppen-Admin ist
   *   - optional zusaetzliche Verwarnung (`antilink.warn`)
   *
   * @param {{msg: object, key: object, chatId: string, text: string}} params
   * @returns {Promise<boolean>} true, wenn die Nachricht als Link erkannt wurde
   */
  async function enforceAntilink(params) {
    const { msg, key, chatId, text } = params;

    const settings = store.getChat(chatId).antilink || {};
    if (settings.enabled !== true) return false;
    if (!moderation.containsLink(text)) return false;

    const metadata = await resolveGroupMetadata(chatId);
    if (!metadata) return false;

    const candidates = getSenderCandidates(msg);

    // Owner und Admins sind ausgenommen.
    if (helpersBase.isOwner(candidates)) return false;
    if (resolveGroupRole(metadata, candidates).isAdmin) return false;

    const sender = getSender(msg);
    const botIsAdmin = resolveBotAdmin(metadata, getBotJids());
    const activeSocket = currentSocket();

    if (botIsAdmin && activeSocket) {
      try {
        await activeSocket.sendMessage(chatId, { delete: key });
      } catch (error) {
        logger.debug({ err: error, chatId }, 'Antilink: Loeschen fehlgeschlagen');
      }
    }

    let warningText = '';
    if (settings.warn === true && sender) {
      const result = moderation.addWarning(store, chatId, sender, {
        reason: 'Link ohne Admin-Rechte',
        by: getBotJids()[0] || null,
      });
      warningText = `\n\nWarnung *${result.count}/${result.limit}*`;
    }

    await sendText(
      chatId,
      [
        botIsAdmin ? 'Link entfernt.' : 'Links sind hier nicht erlaubt.',
        '',
        sender ? `@${helpersBase.digitsOnly(String(sender).split('@')[0])} bitte keine Links posten.` : null,
        warningText || null,
      ]
        .filter(Boolean)
        .join('\n'),
      sender ? { mentions: [sender] } : {},
    );

    return true;
  }

  /* ------------------------------------------------------------------ */
  /*  Statistik                                                          */
  /* ------------------------------------------------------------------ */

  /**
   * Laedt gespeicherte Zaehler (falls vorhanden) und addiert sie.
   *
   * @returns {void}
   */
  function loadStats() {
    try {
      const stored = store.getMeta('stats', null);
      if (!stored || typeof stored !== 'object') return;

      stats.messages += Number(stored.messages) || 0;
      stats.commands += Number(stored.commands) || 0;
      stats.errors += Number(stored.errors) || 0;

      for (const [name, count] of Object.entries(stored.byCommand || {})) {
        stats.byCommand[name] = (stats.byCommand[name] || 0) + (Number(count) || 0);
      }
    } catch (error) {
      logger.debug({ err: error }, 'Statistik konnte nicht geladen werden');
    }
  }

  /**
   * Schreibt die Zaehler in den Store.
   *
   * @returns {void}
   */
  function flushStats() {
    try {
      store.setMeta('stats', {
        messages: stats.messages,
        commands: stats.commands,
        errors: stats.errors,
        byCommand: stats.byCommand,
        updatedAt: Date.now(),
      });
    } catch (error) {
      logger.debug({ err: error }, 'Statistik konnte nicht gespeichert werden');
    }
  }

  /**
   * Zaehlt eine verarbeitete Nachricht.
   *
   * @returns {void}
   */
  function recordMessage() {
    stats.messages += 1;
  }

  /**
   * Zaehlt einen erfolgreich ausgefuehrten Befehl.
   *
   * @param {string} name
   * @returns {void}
   */
  function recordCommand(name) {
    stats.commands += 1;
    stats.byCommand[name] = (stats.byCommand[name] || 0) + 1;
  }

  /**
   * Liefert eine Kopie der Zaehler.
   *
   * @returns {object}
   */
  function getStats() {
    return {
      messages: stats.messages,
      commands: stats.commands,
      errors: stats.errors,
      byCommand: { ...stats.byCommand },
      since: stats.since,
    };
  }

  loadStats();

  /* ------------------------------------------------------------------ */
  /*  Aufräumen                                                          */
  /* ------------------------------------------------------------------ */

  function cleanup() {
    cooldowns.cleanup();
    chatHistory.cleanup();

    const now = Date.now();
    for (const [id, at] of ownSentIds.entries()) {
      if (now - at > OWN_ID_TTL_MS) ownSentIds.delete(id);
    }
    for (const [key, at] of ownSentTexts.entries()) {
      if (now - at > OWN_ID_TTL_MS) ownSentTexts.delete(key);
    }
  }

  return {
    handleMessage,
    handleMessagesUpsert,
    sendText,
    sendContent,
    setSocket,
    setBotJids,
    getBotJids,
    isChatModeEnabled,
    isOwnSentId,
    isOwnTextEcho,
    cleanup,
    getStats,
    flushStats,
    helpers,
    cooldowns,
    chatLimiter,
    chatHistory,
    get reminders() {
      return reminders;
    },
    setReminders: (service) => {
      reminders = service;
    },
    get socket() {
      return currentSocket();
    },
  };
}

module.exports = { createHandler, IGNORED_CHAT_SUFFIXES };
