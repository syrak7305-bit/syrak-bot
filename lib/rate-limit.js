'use strict';

/**
 * ============================================================================
 *  SyrakBot – Rate-Limiting
 * ============================================================================
 *
 *  Zwei Werkzeuge:
 *
 *    CooldownMap   – "frühestens alle N Millisekunden" pro Schlüssel.
 *                    Wird für Befehle genutzt (!ping nicht 20× pro Sekunde).
 *
 *    SlidingWindow – "höchstens N Aktionen pro Zeitfenster" pro Schlüssel.
 *                    Wird für den Chat-Modus genutzt, damit der Bot in einer
 *                    hitzigen Gruppe nicht ununterbrochen antwortet.
 */

/**
 * Einfacher Cooldown-Speicher.
 */
class CooldownMap {
  /**
   * @param {{cleanupIntervalMs?: number}} [options]
   */
  constructor(options = {}) {
    /** @type {Map<string, number>} Schlüssel → Zeitpunkt, ab dem es wieder geht */
    this.entries = new Map();

    const interval = options.cleanupIntervalMs ?? 60_000;
    if (interval > 0) {
      this.timer = setInterval(() => this.cleanup(), interval);
      if (typeof this.timer.unref === 'function') this.timer.unref();
    }
  }

  /**
   * Prüft und setzt den Cooldown in einem Schritt.
   *
   * @param {string} key
   * @param {number} ms
   * @param {number} [now]
   * @returns {number} verbleibende Wartezeit in ms (0 = erlaubt)
   */
  check(key, ms, now = Date.now()) {
    if (!ms || ms <= 0) return 0;

    const blockedUntil = this.entries.get(key) || 0;
    if (blockedUntil > now) return blockedUntil - now;

    this.entries.set(key, now + ms);
    return 0;
  }

  /**
   * Nur prüfen, ohne zu setzen.
   *
   * @param {string} key
   * @param {number} [now]
   * @returns {number}
   */
  remaining(key, now = Date.now()) {
    const blockedUntil = this.entries.get(key) || 0;
    return blockedUntil > now ? blockedUntil - now : 0;
  }

  /** @param {string} key */
  reset(key) {
    this.entries.delete(key);
  }

  clear() {
    this.entries.clear();
  }

  cleanup(now = Date.now()) {
    for (const [key, expiresAt] of this.entries.entries()) {
      if (expiresAt <= now) this.entries.delete(key);
    }
  }

  stop() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }
}

/**
 * Zählendes Zeitfenster pro Schlüssel.
 */
class SlidingWindow {
  /**
   * @param {{limit: number, windowMs: number}} options
   */
  constructor(options = {}) {
    this.limit = Math.max(1, Number(options.limit) || 30);
    this.windowMs = Math.max(1000, Number(options.windowMs) || 3_600_000);

    /** @type {Map<string, number[]>} Schlüssel → Zeitstempel */
    this.entries = new Map();
  }

  /**
   * Darf die Aktion ausgeführt werden?
   *
   * @param {string} key
   * @param {number} [now]
   * @returns {boolean}
   */
  allow(key, now = Date.now()) {
    const timestamps = (this.entries.get(key) || []).filter((time) => now - time < this.windowMs);

    if (timestamps.length >= this.limit) {
      this.entries.set(key, timestamps);
      return false;
    }

    timestamps.push(now);
    this.entries.set(key, timestamps);
    return true;
  }

  /**
   * Wie viele Aktionen sind im aktuellen Fenster noch erlaubt?
   *
   * @param {string} key
   * @param {number} [now]
   * @returns {number}
   */
  remaining(key, now = Date.now()) {
    const timestamps = (this.entries.get(key) || []).filter((time) => now - time < this.windowMs);
    return Math.max(0, this.limit - timestamps.length);
  }

  /** @param {string} key */
  reset(key) {
    this.entries.delete(key);
  }

  cleanup(now = Date.now()) {
    for (const [key, timestamps] of this.entries.entries()) {
      const fresh = timestamps.filter((time) => now - time < this.windowMs);
      if (fresh.length === 0) this.entries.delete(key);
      else this.entries.set(key, fresh);
    }
  }
}

module.exports = { CooldownMap, SlidingWindow };
