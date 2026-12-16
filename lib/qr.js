'use strict';

/**
 * ============================================================================
 *  SyrakBot – QR-Code-Ausgabe im Terminal
 * ============================================================================
 *
 *  Warum ein eigenes Modul?
 *
 *  `qrcode-terminal` war zwar als Dependency deklariert, wurde aber nirgends
 *  importiert. Dadurch erschien beim Start nie ein QR-Code – der Bot blieb bei
 *  „Socket erstellt – warte auf Verbindung/QR-Code …“ stehen, obwohl Baileys
 *  die QR-Daten längst geliefert hatte.
 *
 *  Dieses Modul kapselt das Rendering, damit es
 *    - an genau einer Stelle passiert,
 *    - ohne die Dependency trotzdem funktioniert (Fehler wird abgefangen),
 *    - in Tests ohne echtes Terminal prüfbar ist.
 */

let qrcodeTerminal = null;
let loadError = null;
let loadAttempted = false;

/**
 * Lädt `qrcode-terminal` genau einmal.
 *
 * @returns {object|null} Modul oder null, wenn es fehlt.
 */
function loadQrTerminal() {
  if (loadAttempted) return qrcodeTerminal;
  loadAttempted = true;

  try {
    // eslint-disable-next-line global-require
    qrcodeTerminal = require('qrcode-terminal');
  } catch (error) {
    loadError = error;
    qrcodeTerminal = null;
  }

  return qrcodeTerminal;
}

/**
 * Prüft, ob QR-Rendering technisch möglich ist.
 *
 * @returns {boolean}
 */
function isAvailable() {
  return loadQrTerminal() !== null;
}

/**
 * Gibt den Grund zurück, warum QR-Rendering nicht möglich ist.
 *
 * @returns {string|null}
 */
function getLoadError() {
  loadQrTerminal();
  return loadError ? loadError.message : null;
}

/**
 * Rendert einen WhatsApp-QR-Code als ASCII-Grafik.
 *
 * @param {string} qr Roher QR-Inhalt von Baileys.
 * @param {object} [options]
 * @param {boolean} [options.small=true] Kompakte Darstellung.
 * @param {{write: Function}} [options.output] Ziel-Stream (Standard: stdout).
 * @returns {boolean} true, wenn etwas ausgegeben wurde.
 */
function renderQr(qr, options = {}) {
  const { small = true, output = process.stdout } = options;

  if (typeof qr !== 'string' || qr.length === 0) return false;

  const mod = loadQrTerminal();
  if (!mod || typeof mod.generate !== 'function') return false;

  let rendered = false;

  try {
    mod.generate(qr, { small }, (code) => {
      if (typeof code !== 'string' || code.length === 0) return;
      rendered = true;
      if (output && typeof output.write === 'function') {
        output.write(`\n${code}\n`);
      }
    });
  } catch {
    return false;
  }

  return rendered;
}

module.exports = { renderQr, isAvailable, getLoadError, loadQrTerminal };
