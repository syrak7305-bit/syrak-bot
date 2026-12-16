'use strict';

/**
 * ============================================================================
 *  SyrakBot – Session-Verwaltung
 * ============================================================================
 *
 *  Grundsatz: Eine WhatsApp-Session wird **niemals gelöscht**, nur archiviert.
 *
 *  Wenn WhatsApp die Session für ungültig erklärt (401 loggedOut oder
 *  500 badSession), muss ein neuer QR-Code erzeugt werden. Dafür muss der
 *  Session-Ordner leer sein. Statt ihn zu löschen, wird er umbenannt:
 *
 *      auth_info  →  auth_info.invalid-2026-12-16_23-36-20
 *
 *  Vorteil: Geht beim Neu-Anmelden etwas schief, sind die alten Dateien noch
 *  da und können zur Diagnose oder Wiederherstellung genutzt werden.
 */

const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');

/**
 * Baut einen eindeutigen Archivnamen.
 *
 * @param {string} dir Ursprünglicher Session-Ordner.
 * @param {Date} [now] Zeitpunkt (für Tests).
 * @returns {string}
 */
function buildArchivePath(dir, now = new Date()) {
  const stamp = now
    .toISOString()
    .replace(/[:.]/g, '-')
    .replace('T', '_')
    .slice(0, 19);

  return `${dir}.invalid-${stamp}`;
}

/**
 * Archiviert den Session-Ordner durch Umbenennen.
 *
 * @param {string} dir Session-Ordner.
 * @param {object} [options]
 * @param {Date} [options.now] Zeitpunkt (für Tests).
 * @param {object} [options.logger]
 * @returns {Promise<{archived: boolean, target: string|null, reason?: string}>}
 */
async function archiveSession(dir, options = {}) {
  const { now = new Date(), logger = null } = options;

  if (!dir) return { archived: false, target: null, reason: 'no_dir' };

  if (!fs.existsSync(dir)) {
    return { archived: false, target: null, reason: 'missing' };
  }

  let target = buildArchivePath(dir, now);
  let counter = 1;

  // Kollision vermeiden, falls im selben Zeitfenster zweimal archiviert wird.
  while (fs.existsSync(target)) {
    target = `${buildArchivePath(dir, now)}-${counter}`;
    counter += 1;
  }

  try {
    await fsp.rename(dir, target);
  } catch (error) {
    if (logger) logger.error({ err: error }, 'Session konnte nicht archiviert werden');
    return { archived: false, target: null, reason: error.message };
  }

  if (logger) {
    logger.warn(`Ungültige Session archiviert nach "${path.basename(target)}" (nicht gelöscht).`);
  }

  return { archived: true, target };
}

module.exports = { archiveSession, buildArchivePath };
