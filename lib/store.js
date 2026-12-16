'use strict';

/**
 * ============================================================================
 *  SyrakBot – persistenter Zustand
 * ============================================================================
 *
 *  Speichert Dinge, die einen Neustart überleben sollen:
 *
 *    - Chat-Modus pro Chat (an/aus)
 *    - Gruppenregeln
 *    - Begrüßungs-/Abschiedstext pro Gruppe
 *    - offene Erinnerungen
 *
 *  Bewusst als JSON-Datei und nicht als Datenbank: keine zusätzliche
 *  Abhängigkeit, leicht zu sichern, leicht zu inspizieren.
 *
 *  Schreibstrategie:
 *    - Änderungen werden gepuffert (debounce, 500 ms)
 *    - geschrieben wird atomar: erst `*.tmp`, dann `rename`
 *      → ein Absturz mitten im Schreiben zerstört die Datei nicht
 */

const fs = require('fs');
const path = require('path');

const DEFAULT_STATE = () => ({
  version: 3,
  chats: {},
  users: {},
  meta: {},
});

/**
 * Tiefer Merge für einfache Objekte (Arrays werden ersetzt).
 *
 * @param {object} target
 * @param {object} patch
 * @returns {object}
 */
function mergeDeep(target, patch) {
  const result = { ...target };

  for (const [key, value] of Object.entries(patch || {})) {
    if (
      value &&
      typeof value === 'object' &&
      !Array.isArray(value) &&
      result[key] &&
      typeof result[key] === 'object' &&
      !Array.isArray(result[key])
    ) {
      result[key] = mergeDeep(result[key], value);
    } else {
      result[key] = value;
    }
  }

  return result;
}

class Store {
  /**
   * @param {string} file
   * @param {{logger?: object, saveDelayMs?: number}} [options]
   */
  constructor(file, options = {}) {
    this.file = file;
    this.logger = options.logger || null;
    this.saveDelayMs = options.saveDelayMs ?? 500;

    this.data = DEFAULT_STATE();
    this.saveTimer = null;
    this.dirty = false;
    this.closed = false;

    this.load();
  }

  /* ------------------------------------------------------------------ */
  /*  Laden / Speichern                                                  */
  /* ------------------------------------------------------------------ */

  load() {
    try {
      if (!fs.existsSync(this.file)) return;

      const raw = fs.readFileSync(this.file, 'utf8');
      if (!raw.trim()) return;

      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        this.data = {
          ...DEFAULT_STATE(),
          ...parsed,
          chats: parsed.chats && typeof parsed.chats === 'object' ? parsed.chats : {},
          users: parsed.users && typeof parsed.users === 'object' ? parsed.users : {},
          meta: parsed.meta && typeof parsed.meta === 'object' ? parsed.meta : {},
        };
      }
    } catch (error) {
      // Kaputte Datei darf den Start nicht verhindern. Wir sichern sie weg.
      if (this.logger) {
        this.logger.warn({ err: error, file: this.file }, 'Zustandsdatei konnte nicht gelesen werden');
      }
      try {
        if (fs.existsSync(this.file)) {
          fs.renameSync(this.file, `${this.file}.broken-${Date.now()}`);
        }
      } catch {
        /* ignorieren */
      }
    }
  }

  /**
   * Schreibt den Zustand sofort und atomar.
   *
   * @returns {boolean}
   */
  saveNow() {
    if (this.closed) return false;

    try {
      const directory = path.dirname(this.file);
      fs.mkdirSync(directory, { recursive: true });

      const tmp = `${this.file}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(this.data, null, 2), 'utf8');
      fs.renameSync(tmp, this.file);

      this.dirty = false;
      return true;
    } catch (error) {
      if (this.logger) {
        this.logger.error({ err: error, file: this.file }, 'Zustand konnte nicht gespeichert werden');
      }
      return false;
    }
  }

  /**
   * Plant ein Speichern (debounced).
   */
  scheduleSave() {
    if (this.closed) return;
    this.dirty = true;

    if (this.saveTimer) return;

    this.saveTimer = setTimeout(() => {
      this.saveTimer = null;
      if (this.dirty) this.saveNow();
    }, this.saveDelayMs);

    if (typeof this.saveTimer.unref === 'function') this.saveTimer.unref();
  }

  close() {
    if (this.saveTimer) {
      clearTimeout(this.saveTimer);
      this.saveTimer = null;
    }
    if (this.dirty) this.saveNow();
    this.closed = true;
  }

  /* ------------------------------------------------------------------ */
  /*  Zugriff                                                            */
  /* ------------------------------------------------------------------ */

  /**
   * @param {string} chatId
   * @returns {object}
   */
  getChat(chatId) {
    if (!chatId) return {};
    const existing = this.data.chats[chatId];
    return existing && typeof existing === 'object' ? existing : {};
  }

  /**
   * Aktualisiert einen Chat und gibt den neuen Stand zurück.
   *
   * @param {string} chatId
   * @param {object} patch
   * @returns {object}
   */
  updateChat(chatId, patch) {
    if (!chatId) return {};
    const current = this.getChat(chatId);
    const next = mergeDeep(current, patch);
    this.data.chats[chatId] = next;
    this.scheduleSave();
    return next;
  }

  /**
   * @param {string} userId
   * @returns {object}
   */
  getUser(userId) {
    if (!userId) return {};
    const existing = this.data.users[userId];
    return existing && typeof existing === 'object' ? existing : {};
  }

  /**
   * @param {string} userId
   * @param {object} patch
   * @returns {object}
   */
  updateUser(userId, patch) {
    if (!userId) return {};
    const next = mergeDeep(this.getUser(userId), patch);
    this.data.users[userId] = next;
    this.scheduleSave();
    return next;
  }

  /**
   * Beliebiger Wert aus `meta`.
   *
   * @param {string} key
   * @param {*} [fallback]
   * @returns {*}
   */
  getMeta(key, fallback = null) {
    const value = this.data.meta[key];
    return value === undefined ? fallback : value;
  }

  /**
   * @param {string} key
   * @param {*} value
   */
  setMeta(key, value) {
    this.data.meta[key] = value;
    this.scheduleSave();
  }

  /**
   * Entfernt einen Chat (z. B. wenn der Bot die Gruppe verlässt).
   *
   * @param {string} chatId
   */
  deleteChat(chatId) {
    if (!chatId) return;
    delete this.data.chats[chatId];
    this.scheduleSave();
  }
}

module.exports = { Store, DEFAULT_STATE, mergeDeep };
