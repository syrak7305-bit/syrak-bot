'use strict';

/**
 * ============================================================================
 *  SyrakBot – Schutz vor Doppelstart
 * ============================================================================
 *
 *  Zwei Bot-Prozesse mit derselben WhatsApp-Session sind ein Problem:
 *  WhatsApp beendet einen davon mit Code 440 (`connectionReplaced`), und
 *  Nachrichten werden doppelt oder gar nicht verarbeitet.
 *
 *  Deshalb legt der Bot beim Start eine Lock-Datei an:
 *
 *    - `fs.openSync(file, 'wx')` ist atomar – entweder wir bekommen die
 *      Datei, oder ein anderer Prozess hat sie bereits.
 *    - In der Datei steht die PID.
 *    - Existiert die Datei, prüfen wir mit `process.kill(pid, 0)`, ob der
 *      Prozess noch lebt. Wenn nicht (Absturz, Stromausfall), übernehmen wir
 *      den Lock.
 *
 *  PM2 ergänzt das durch `instances: 1` – der Lock ist die zweite
 *  Sicherungsebene, falls jemand den Bot zusätzlich manuell startet.
 */

const fs = require('fs');
const path = require('path');

/**
 * Lebt ein Prozess mit dieser PID?
 *
 * @param {number} pid
 * @returns {boolean}
 */
function isProcessAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;

  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    // EPERM bedeutet: Prozess existiert, gehört aber einem anderen Nutzer.
    return error && error.code === 'EPERM';
  }
}

/**
 * Liest die PID aus einer Lock-Datei.
 *
 * @param {string} file
 * @returns {number|null}
 */
function readLockPid(file) {
  try {
    const raw = fs.readFileSync(file, 'utf8').trim();
    const parsed = Number.parseInt(raw, 10);
    return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
  } catch {
    return null;
  }
}

/**
 * Versucht, den Lock zu bekommen.
 *
 * @param {string} file
 * @param {{logger?: object, force?: boolean}} [options]
 * @returns {{ok: boolean, pid: number|null, reason: string|null, file: string}}
 */
function acquireLock(file, options = {}) {
  const logger = options.logger || null;
  const absolute = path.resolve(file);

  try {
    fs.mkdirSync(path.dirname(absolute), { recursive: true });
  } catch {
    /* Verzeichnis existiert bereits */
  }

  // Erster Versuch: Datei atomar anlegen
  try {
    const fd = fs.openSync(absolute, 'wx');
    fs.writeFileSync(fd, String(process.pid), 'utf8');
    fs.closeSync(fd);

    if (logger) logger.debug({ file: absolute, pid: process.pid }, 'Instanz-Lock erworben');
    return { ok: true, pid: process.pid, reason: null, file: absolute };
  } catch (error) {
    if (!error || error.code !== 'EEXIST') {
      if (logger) logger.warn({ err: error }, 'Lock-Datei konnte nicht angelegt werden');
      // Ohne Lock weiterlaufen ist besser, als gar nicht zu starten.
      return { ok: true, pid: process.pid, reason: 'lock_unavailable', file: absolute };
    }
  }

  // Datei existiert – lebt der Besitzer noch?
  const ownerPid = readLockPid(absolute);

  if (ownerPid === process.pid) {
    return { ok: true, pid: ownerPid, reason: 'own_lock', file: absolute };
  }

  if (ownerPid && isProcessAlive(ownerPid)) {
    return { ok: false, pid: ownerPid, reason: 'already_running', file: absolute };
  }

  // Veralteter Lock → übernehmen
  try {
    fs.writeFileSync(absolute, String(process.pid), 'utf8');
    if (logger) {
      logger.warn(
        { file: absolute, stalePid: ownerPid },
        'Veraltete Lock-Datei übernommen (vorheriger Prozess lebt nicht mehr)',
      );
    }
    return { ok: true, pid: process.pid, reason: 'stale_taken', file: absolute };
  } catch (error) {
    if (logger) logger.error({ err: error }, 'Lock-Datei konnte nicht übernommen werden');
    return { ok: true, pid: process.pid, reason: 'lock_unavailable', file: absolute };
  }
}

/**
 * Gibt den Lock frei (nur wenn er uns gehört).
 *
 * @param {string} file
 * @param {{logger?: object}} [options]
 * @returns {boolean}
 */
function releaseLock(file, options = {}) {
  const logger = options.logger || null;
  const absolute = path.resolve(file);

  try {
    const ownerPid = readLockPid(absolute);
    if (ownerPid && ownerPid !== process.pid) {
      if (logger) {
        logger.warn({ file: absolute, ownerPid }, 'Lock gehört einem anderen Prozess – nicht freigegeben');
      }
      return false;
    }

    fs.unlinkSync(absolute);
    if (logger) logger.debug({ file: absolute }, 'Instanz-Lock freigegeben');
    return true;
  } catch (error) {
    if (error && error.code === 'ENOENT') return true;
    if (logger) logger.debug({ err: error }, 'Lock-Datei konnte nicht entfernt werden');
    return false;
  }
}

module.exports = { acquireLock, releaseLock, isProcessAlive, readLockPid };
