'use strict';

/**
 * ============================================================================
 *  SyrakBot – Verbindungsverwaltung
 * ============================================================================
 *
 *  Kapselt alles, was mit `connection.update` zu tun hat:
 *
 *    - QR-Code im Terminal anzeigen
 *    - Reconnects mit exponentiellem Backoff + Jitter
 *    - Sonderfälle:
 *        401 loggedOut          → Session löschen, neuer QR
 *        440 connectionReplaced → zweite Instanz; Prozess beenden
 *        515 restartRequired    → sofort neu verbinden
 *    - Doppelte Reconnect-Timer verhindern
 *
 *  Der eigentliche Socket-Aufbau bleibt in index.js (`start`), damit dieses
 *  Modul ohne Baileys testbar ist.
 */

const { DisconnectReason } = require('@whiskeysockets/baileys');

/**
 * @param {object} options
 * @param {object} options.config
 * @param {object} options.logger
 * @param {() => Promise<void>} options.start
 * @param {() => Promise<void>} options.clearSession
 * @param {(info: object) => void} [options.onOpen]
 * @param {(code: number|null) => void} [options.onClose]
 * @param {(qr: string) => void} [options.onQr]
 * @param {(code: number) => void} [options.onFatal]
 * @returns {object}
 */
function createConnectionManager(options) {
  const {
    config,
    logger,
    start,
    clearSession,
    onOpen = null,
    onClose = null,
    onQr = null,
    onFatal = null,
  } = options;

  let reconnectTimer = null;
  let attempts = 0;
  let shuttingDown = false;
  let lastStatus = 'idle';

  /**
   * Plant einen Reconnect.
   *
   * @param {number} delay
   */
  function scheduleReconnect(delay) {
    if (shuttingDown || reconnectTimer) return;

    const wait = Math.max(0, Math.round(delay));
    logger.info(`Reconnect in ${(wait / 1000).toFixed(1)}s …`);

    reconnectTimer = setTimeout(() => {
      reconnectTimer = null;

      Promise.resolve()
        .then(() => start())
        .catch((error) => {
          logger.error({ err: error }, 'Reconnect fehlgeschlagen');
          attempts += 1;
          scheduleReconnect(
            Math.min(config.reconnectBaseDelayMs * 2 ** attempts, config.reconnectMaxDelayMs),
          );
        });
    }, wait);

    if (typeof reconnectTimer.unref === 'function') reconnectTimer.unref();
  }

  /**
   * Behandelt ein `connection.update`-Event.
   *
   * @param {object} update
   * @returns {Promise<void>}
   */
  async function handleConnectionUpdate(update) {
    const { connection, lastDisconnect, qr } = update || {};

    if (qr) {
      lastStatus = 'qr';
      if (onQr) onQr(qr);
      else logger.warn('QR-Code erhalten – bitte im Terminal scannen.');
    }

    if (connection === 'connecting') {
      lastStatus = 'connecting';
      logger.info('Verbinde mit WhatsApp …');
      return;
    }

    if (connection === 'open') {
      lastStatus = 'open';
      attempts = 0;

      if (reconnectTimer) {
        clearTimeout(reconnectTimer);
        reconnectTimer = null;
      }

      if (onOpen) onOpen(update);
      return;
    }

    if (connection === 'close') {
      if (shuttingDown) return;

      const error = lastDisconnect?.error;
      const statusCode = error?.output?.statusCode ?? error?.statusCode ?? null;
      const reason = error?.message || 'unbekannt';

      lastStatus = 'closed';
      logger.warn(`Verbindung geschlossen (Code ${statusCode ?? '?'}: ${reason})`);
      if (onClose) onClose(statusCode);

      if (statusCode === DisconnectReason.loggedOut) {
        logger.error(
          'Das Gerät wurde ausgeloggt. Die Session wird verworfen und ein neuer QR-Code erzeugt.',
        );
        await clearSession();
        attempts = 0;
        scheduleReconnect(1000);
        return;
      }

      if (statusCode === DisconnectReason.connectionReplaced) {
        logger.fatal(
          'Ein weiterer Client hat die Session übernommen. Es darf nur EINE Bot-Instanz laufen ' +
            '(PM2: instances = 1). Prozess wird beendet.',
        );
        if (onFatal) {
          onFatal(statusCode);
          return;
        }
        process.exit(1);
        return;
      }

      if (statusCode === DisconnectReason.restartRequired) {
        scheduleReconnect(0);
        return;
      }

      attempts += 1;
      const backoff = Math.min(
        config.reconnectBaseDelayMs * 2 ** (attempts - 1),
        config.reconnectMaxDelayMs,
      );
      const jitter = Math.floor(Math.random() * 750);
      scheduleReconnect(backoff + jitter);
    }
  }

  /**
   * Beendet alle Timer (für sauberes Herunterfahren).
   */
  function stop() {
    shuttingDown = true;
    if (reconnectTimer) {
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
  }

  return {
    handleConnectionUpdate,
    scheduleReconnect,
    stop,
    get attempts() {
      return attempts;
    },
    get status() {
      return lastStatus;
    },
    get hasPendingReconnect() {
      return reconnectTimer !== null;
    },
  };
}

module.exports = { createConnectionManager };
