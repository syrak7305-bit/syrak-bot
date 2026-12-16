'use strict';

/**
 * ============================================================================
 *  SyrakBot – Logging
 * ============================================================================
 *
 *  Zwei Logger:
 *
 *   1. `logger`      – für den Bot selbst. Strukturierte JSON-Ausgabe (pino),
 *                      damit PM2/`jq`/Log-Rotation damit umgehen können.
 *   2. `waLogger`    – für Baileys. Standardmäßig still, weil Baileys bei
 *                      jedem Reconnect sehr gesprächig ist. Bei LOG_LEVEL=debug
 *                      wird er mitgeschaltet.
 *
 *  Datenschutz: pino redigiert typische Secret-Felder, damit Token oder
 *  Session-Daten nicht versehentlich in Logs landen.
 */

const pino = require('pino');

/** Felder, die niemals im Log auftauchen dürfen */
const REDACT_PATHS = [
  'req.headers.authorization',
  'req.headers.cookie',
  'password',
  'passwd',
  'token',
  'apiKey',
  'api_key',
  'secret',
  'creds',
  '*.password',
  '*.token',
  '*.apiKey',
  '*.api_key',
  '*.secret',
];

/**
 * Erzeugt den Haupt-Logger.
 *
 * @param {{level?: string, name?: string, pretty?: boolean}} [options]
 * @returns {import('pino').Logger}
 */
function createLogger(options = {}) {
  const level = options.level || 'info';

  return pino({
    level,
    base: { service: options.name || 'syrakbot' },
    timestamp: pino.stdTimeFunctions.isoTime,
    redact: { paths: REDACT_PATHS, censor: '[redacted]' },
  });
}

/**
 * Logger für Baileys – absichtlich still, außer im Debug-Modus.
 *
 * @param {string} level
 * @returns {import('pino').Logger}
 */
function createWaLogger(level = 'info') {
  const verbose = level === 'debug' || level === 'trace';
  return pino({
    level: verbose ? level : 'silent',
    base: undefined,
  });
}

/** Logger, der nichts ausgibt (für Tests und Bibliotheks-Code) */
const silentLogger = {
  trace() {},
  debug() {},
  info() {},
  warn() {},
  error() {},
  fatal() {},
  child() {
    return silentLogger;
  },
};

module.exports = { createLogger, createWaLogger, silentLogger, REDACT_PATHS };
