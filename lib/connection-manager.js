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
const { renderQr: defaultQrRenderer } = require('./qr');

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
 * @param {(state: string, info?: object) => void} [options.onState]
 * @param {(qr: string) => boolean} [options.qrRenderer]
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
    onState = null,
    qrRenderer = defaultQrRenderer,
  } = options;

  /**
   * Meldet einen Verbindungszustand an einen optionalen Listener (Telemetrie).
   * Fehler duerfen den Verbindungsablauf niemals stoeren.
   *
   * @param {string} state
   * @param {object} [info]
   */
  function notifyState(state, info = {}) {
    if (typeof onState !== 'function') return;
    try {
      onState(state, info);
    } catch (error) {
      logger.error({ err: error }, 'onState-Callback fehlgeschlagen');
    }
  }

  let reconnectTimer = null;
  let attempts = 0;
  let shuttingDown = false;
  let lastStatus = 'idle';
  let qrCount = 0;

  /**
   * Plant einen Reconnect.
   *
   * @param {number} delay
   */
  function scheduleReconnect(delay) {
    if (shuttingDown || reconnectTimer) return;

    notifyState('reconnecting', { attempts });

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
      qrCount += 1;
      notifyState('qr', { qr: true });

      logger.info(
        `QR-Code erhalten (#${qrCount}) – bitte mit WhatsApp scannen: ` +
          'Einstellungen → Verknüpfte Geräte → Gerät verknüpfen.',
      );

      // Der QR-Code MUSS ausgegeben werden, sonst hängt der Bot stumm in der
      // Warteschleife. onQr hat Vorrang; ohne onQr rendert der Manager selbst.
      let rendered = false;

      if (typeof onQr === 'function') {
        try {
          onQr(qr);
          rendered = true;
        } catch (error) {
          logger.error({ err: error }, 'onQr-Callback fehlgeschlagen – nutze Fallback');
        }
      }

      if (!rendered) {
        try {
          rendered = qrRenderer(qr) !== false;
        } catch (error) {
          logger.error({ err: error }, 'QR-Code konnte nicht gezeichnet werden');
          rendered = false;
        }
      }

      if (!rendered) {
        logger.warn(
          'QR-Code konnte nicht angezeigt werden. Prüfe, ob "qrcode-terminal" installiert ist ' +
            '(npm install), oder scanne den Code über die Rohdaten in diesem Log.',
        );
        logger.debug({ qrLength: qr.length }, 'QR-Rohdaten erhalten');
      }

      return;
    }

    if (connection === 'connecting') {
      lastStatus = 'connecting';
      notifyState('connecting');
      logger.info('Verbinde mit WhatsApp …');
      return;
    }

    if (connection === 'open') {
      lastStatus = 'open';
      attempts = 0;
      qrCount = 0;
      notifyState('open');

      if (reconnectTimer) {
        clearTimeout(reconnectTimer);
        reconnectTimer = null;
      }

      logger.info('✅ WhatsApp-Verbindung hergestellt – Bot ist online.');

      if (onOpen) {
        try {
          onOpen(update);
        } catch (error) {
          logger.error({ err: error }, 'onOpen-Callback fehlgeschlagen');
        }
      }
      return;
    }

    if (connection === 'close') {
      if (shuttingDown) return;

      const error = lastDisconnect?.error;
      const statusCode = error?.output?.statusCode ?? error?.statusCode ?? null;
      const reason = error?.message || 'unbekannt';

      lastStatus = 'closed';
      notifyState(statusCode === DisconnectReason.loggedOut ? 'logged_out' : 'closed', {
        error: reason,
      });
      logger.warn(`Verbindung geschlossen (Code ${statusCode ?? '?'}: ${reason})`);
      if (onClose) {
        try {
          onClose(statusCode);
        } catch (error) {
          logger.error({ err: error }, 'onClose-Callback fehlgeschlagen');
        }
      }

      if (statusCode === DisconnectReason.loggedOut) {
        logger.error(
          'Das Gerät wurde ausgeloggt (401). Die alte Session ist ungültig und wird ' +
            'archiviert (nicht gelöscht). Es wird ein neuer QR-Code erzeugt – bitte scannen.',
        );
        await clearSession();
        attempts = 0;
        scheduleReconnect(1000);
        return;
      }

      if (statusCode === DisconnectReason.badSession) {
        logger.error(
          'Die Session ist beschädigt (500). Sie wird archiviert (nicht gelöscht) und ' +
            'ein neuer QR-Code erzeugt.',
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
    get qrCount() {
      return qrCount;
    },
    get hasPendingReconnect() {
      return reconnectTimer !== null;
    },
  };
}

module.exports = { createConnectionManager };
