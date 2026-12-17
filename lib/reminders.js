'use strict';

/**
 * ============================================================================
 *  SyrakBot – Erinnerungen
 * ============================================================================
 *
 *  `!remind 10m Tee aufsetzen` legt eine Erinnerung an, die auch einen
 *  Neustart überlebt (gespeichert im Store).
 *
 *  Warum nicht einfach `setTimeout`? Weil ein Bot 24/7 läuft und neu startet.
 *  Beim Start werden alle offenen Erinnerungen aus dem Store gelesen und neu
 *  geplant. Vergangene Erinnerungen (Bot war offline) werden nachgeholt.
 *
 *  `setTimeout` kann maximal ~24,8 Tage (2^31-1 ms) warten. Längere
 *  Erinnerungen werden in Etappen geplant.
 */

const crypto = require('crypto');

const MAX_TIMEOUT = 2 ** 31 - 1;
const STORE_KEY = 'reminders';
const MAX_PER_CHAT = 20;

/**
 * Erzeugt eine kurze, gut lesbare ID.
 *
 * @returns {string}
 */
function createId() {
  return crypto.randomBytes(4).toString('hex');
}

class ReminderService {
  /**
   * @param {{store: object, send: (chatId: string, text: string) => Promise<*>, logger?: object}} options
   */
  constructor(options = {}) {
    this.store = options.store;
    this.send = options.send;
    this.logger = options.logger || null;

    /** @type {Map<string, {timer: NodeJS.Timeout|null}>} */
    this.timers = new Map();
    this.started = false;
  }

  /**
   * Alle Erinnerungen (roh).
   *
   * @returns {object[]}
   */
  all() {
    const value = this.store.getMeta(STORE_KEY, []);
    return Array.isArray(value) ? value : [];
  }

  /**
   * @param {object[]} list
   */
  persist(list) {
    this.store.setMeta(STORE_KEY, list);
  }

  /**
   * Plant eine einzelne Erinnerung.
   *
   * @param {object} reminder
   */
  schedule(reminder) {
    if (!reminder || !reminder.id) return;

    const existing = this.timers.get(reminder.id);
    if (existing?.timer) clearTimeout(existing.timer);

    const delay = Math.max(0, Number(reminder.dueAt) - Date.now());
    const wait = Math.min(delay, MAX_TIMEOUT);

    const timer = setTimeout(() => {
      this.timers.delete(reminder.id);

      // Bei sehr langen Erinnerungen: erneut planen statt feuern
      if (Date.now() < Number(reminder.dueAt)) {
        this.schedule(reminder);
        return;
      }

      this.fire(reminder).catch((error) => {
        if (this.logger) this.logger.error({ err: error }, 'Erinnerung konnte nicht gesendet werden');
      });
    }, wait);

    if (typeof timer.unref === 'function') timer.unref();

    this.timers.set(reminder.id, { timer });
  }

  /**
   * Sendet die Erinnerung und entfernt sie.
   *
   * @param {object} reminder
   */
  async fire(reminder) {
    const list = this.all().filter((entry) => entry.id !== reminder.id);
    this.persist(list);

    if (typeof this.send === 'function') {
      const mention = reminder.userId || null;
      await this.send(
        reminder.chatId,
        `⏰ *Erinnerung* für @${String(mention || '').split('@')[0]}:\n${reminder.text}`,
        // Ohne `mentions` zeigt WhatsApp nur den nackten Text an, statt die
        // Person wirklich zu markieren.
        mention ? { mentions: [mention] } : undefined,
      );
    }

    if (this.logger) this.logger.info({ id: reminder.id }, 'Erinnerung ausgelöst');
  }

  /**
   * Lädt gespeicherte Erinnerungen und plant sie.
   */
  start() {
    if (this.started) return;
    this.started = true;

    const list = this.all();

    for (const reminder of list) {
      if (!reminder || !reminder.id || !reminder.chatId || !reminder.dueAt) continue;
      this.schedule(reminder);
    }

    if (this.logger && list.length > 0) {
      this.logger.info(`${list.length} Erinnerung(en) geladen`);
    }
  }

  /**
   * Legt eine Erinnerung an.
   *
   * @param {{chatId: string, userId: string, text: string, dueAt: number}} params
   * @returns {{ok: boolean, reminder?: object, error?: string}}
   */
  add(params) {
    const { chatId, userId, text, dueAt } = params;

    if (!chatId || !userId) return { ok: false, error: 'Chat oder Nutzer fehlt.' };
    if (!text || !String(text).trim()) return { ok: false, error: 'Kein Text angegeben.' };
    if (!Number.isFinite(dueAt) || dueAt <= Date.now()) {
      return { ok: false, error: 'Der Zeitpunkt liegt in der Vergangenheit.' };
    }

    const list = this.all();
    const openForChat = list.filter((entry) => entry.chatId === chatId).length;

    if (openForChat >= MAX_PER_CHAT) {
      return { ok: false, error: `Es sind bereits ${MAX_PER_CHAT} Erinnerungen in diesem Chat offen.` };
    }

    const reminder = {
      id: createId(),
      chatId,
      userId,
      text: String(text).trim().slice(0, 300),
      dueAt,
      createdAt: Date.now(),
    };

    list.push(reminder);
    this.persist(list);
    this.schedule(reminder);

    return { ok: true, reminder };
  }

  /**
   * Offene Erinnerungen eines Chats.
   *
   * @param {string} chatId
   * @param {string} [userId] optional nur die eigene
   * @returns {object[]}
   */
  list(chatId, userId = null) {
    return this.all()
      .filter((entry) => entry.chatId === chatId && (!userId || entry.userId === userId))
      .sort((a, b) => a.dueAt - b.dueAt);
  }

  /**
   * Löscht eine Erinnerung (nur im eigenen Chat und nur die eigene).
   *
   * @param {string} chatId
   * @param {string} userId
   * @param {string} id
   * @returns {{ok: boolean, error?: string}}
   */
  remove(chatId, userId, id) {
    const list = this.all();
    const target = list.find(
      (entry) => entry.id === id && entry.chatId === chatId && entry.userId === userId,
    );

    if (!target) return { ok: false, error: 'Keine passende Erinnerung gefunden.' };

    const timer = this.timers.get(id);
    if (timer?.timer) clearTimeout(timer.timer);
    this.timers.delete(id);

    this.persist(list.filter((entry) => entry.id !== id));
    return { ok: true };
  }

  /**
   * Beendet alle Timer (sauberes Herunterfahren).
   */
  stop() {
    for (const entry of this.timers.values()) {
      if (entry.timer) clearTimeout(entry.timer);
    }
    this.timers.clear();
    this.started = false;
  }
}

module.exports = { ReminderService, MAX_PER_CHAT, STORE_KEY };
