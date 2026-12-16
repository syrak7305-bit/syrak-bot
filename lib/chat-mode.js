'use strict';

/**
 * ============================================================================
 *  SyrakBot – Chat-Modus
 * ============================================================================
 *
 *  Zwei Fragen müssen beantwortet werden:
 *
 *   1. WANN antwortet der Bot?  (Trigger-Logik)
 *   2. WAS weiß er vom Gespräch? (Verlaufs-Speicher)
 *
 *  Grundsatz: Der Bot antwortet NICHT auf jede Nachricht. Sonst wird jede
 *  Gruppe unbenutzbar. Er reagiert nur, wenn er
 *
 *    - im Privatchat direkt angeschrieben wird,
 *    - in einer Gruppe erwähnt wird (@Bot),
 *    - in einer Gruppe auf seine Nachricht geantwortet wird,
 *    - in einer Gruppe mit seinem Namen beginnt ("SyrakBot, wie spät ist es?").
 *
 *  Zusätzlich gilt ein Cooldown pro Chat und ein Stundenlimit, damit auch
 *  mehrere Erwähnungen hintereinander nicht in Spam ausarten.
 */

/** Standard: wie viele Nachrichten sich der Bot pro Chat merkt */
const DEFAULT_MAX_TURNS = 12;

/** Standard: wie lange eine Nachricht im Gedächtnis bleibt (30 Minuten) */
const DEFAULT_MAX_AGE_MS = 30 * 60 * 1000;

/**
 * Kurzzeitgedächtnis pro Chat.
 */
class ConversationHistory {
  /**
   * @param {{maxTurns?: number, maxAgeMs?: number}} [options]
   */
  constructor(options = {}) {
    this.maxTurns = Math.max(2, Number(options.maxTurns) || DEFAULT_MAX_TURNS);
    this.maxAgeMs = Math.max(60_000, Number(options.maxAgeMs) || DEFAULT_MAX_AGE_MS);

    /** @type {Map<string, Array<{role:string, content:string, at:number}>>} */
    this.chats = new Map();
  }

  /**
   * Fügt einen Beitrag hinzu.
   *
   * @param {string} chatId
   * @param {'user'|'assistant'} role
   * @param {string} content
   * @param {number} [now]
   */
  add(chatId, role, content, now = Date.now()) {
    if (!chatId) return;

    const text = String(content || '').trim();
    if (!text) return;

    const list = this.get(chatId, now);
    list.push({ role: role === 'assistant' ? 'assistant' : 'user', content: text.slice(0, 2000), at: now });

    // Nur die letzten N Beiträge behalten
    while (list.length > this.maxTurns) list.shift();

    this.chats.set(chatId, list);
  }

  /**
   * Verlauf eines Chats (ohne abgelaufene Einträge).
   *
   * @param {string} chatId
   * @param {number} [now]
   * @returns {Array<{role:string, content:string, at:number}>}
   */
  get(chatId, now = Date.now()) {
    const list = this.chats.get(chatId) || [];
    const fresh = list.filter((entry) => now - entry.at <= this.maxAgeMs);

    if (fresh.length !== list.length) this.chats.set(chatId, fresh);
    return fresh;
  }

  /**
   * Verlauf in der Form, die die KI-Schnittstelle erwartet.
   *
   * @param {string} chatId
   * @param {number} [now]
   * @returns {Array<{role:string, content:string}>}
   */
  forAi(chatId, now = Date.now()) {
    return this.get(chatId, now).map((entry) => ({ role: entry.role, content: entry.content }));
  }

  /**
   * @param {string} chatId
   */
  clear(chatId) {
    this.chats.delete(chatId);
  }

  /**
   * Entfernt abgelaufene Chats (für den Aufräum-Timer).
   *
   * @param {number} [now]
   */
  cleanup(now = Date.now()) {
    for (const [chatId, list] of this.chats.entries()) {
      const fresh = list.filter((entry) => now - entry.at <= this.maxAgeMs);
      if (fresh.length === 0) this.chats.delete(chatId);
      else this.chats.set(chatId, fresh);
    }
  }
}

/**
 * Entfernt @-Erwähnungen aus dem Text.
 *
 * @param {string} text
 * @returns {string}
 */
function stripMentions(text) {
  return String(text || '')
    .replace(/@\d{7,15}/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Entfernt eine Anrede am Satzanfang ("SyrakBot, …").
 *
 * @param {string} text
 * @param {string[]} names
 * @returns {string}
 */
function stripLeadingName(text, names = []) {
  let result = String(text || '').trim();

  for (const name of names) {
    if (!name) continue;
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const pattern = new RegExp(`^${escaped}\\s*[,:;\\-–]?\\s*`, 'i');
    if (pattern.test(result)) {
      result = result.replace(pattern, '').trim();
      break;
    }
  }

  return result;
}

/**
 * Entscheidet, ob der Bot auf eine normale Nachricht antworten soll.
 *
 * @param {object} params
 * @param {string} params.text
 * @param {boolean} params.isGroup
 * @param {boolean} params.chatEnabled
 * @param {boolean} [params.isMentioned]
 * @param {boolean} [params.isReplyToBot]
 * @param {string[]} [params.botNames]
 * @returns {{respond: boolean, reason: string, prompt: string}}
 */
function evaluateTrigger(params) {
  const {
    text,
    isGroup,
    chatEnabled,
    isMentioned = false,
    isReplyToBot = false,
    botNames = [],
  } = params;

  const raw = String(text || '').trim();

  if (!chatEnabled) return { respond: false, reason: 'disabled', prompt: '' };
  if (!raw) return { respond: false, reason: 'empty', prompt: '' };

  // Privatchat: jede Nachricht ist an den Bot gerichtet
  if (!isGroup) {
    return { respond: true, reason: 'direct', prompt: raw };
  }

  // Gruppe: nur bei klarer Ansprache
  if (isMentioned) {
    const prompt = stripMentions(raw);
    return { respond: prompt.length > 0, reason: 'mention', prompt };
  }

  if (isReplyToBot) {
    const prompt = stripMentions(raw);
    return { respond: prompt.length > 0, reason: 'reply', prompt };
  }

  const withoutName = stripLeadingName(raw, botNames);
  if (withoutName !== raw) {
    return { respond: withoutName.length > 0, reason: 'name', prompt: withoutName };
  }

  return { respond: false, reason: 'not_addressed', prompt: '' };
}

module.exports = {
  ConversationHistory,
  evaluateTrigger,
  stripMentions,
  stripLeadingName,
  DEFAULT_MAX_TURNS,
  DEFAULT_MAX_AGE_MS,
};
