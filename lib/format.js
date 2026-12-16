'use strict';

/**
 * ============================================================================
 *  SyrakBot – System-Formatierung
 * ============================================================================
 *
 *  Kleine Helfer für !server / !status: Speicher, Laufzeit, Last, CPU, OS.
 *  Bewusst ohne zusätzliche Abhängigkeit und ohne sensible Daten (keine
 *  IP-Adressen, keine Hostnamen, keine Umgebungsvariablen).
 */

const fs = require('fs');
const os = require('os');

/**
 * Bytes lesbar machen.
 *
 * @param {number} bytes
 * @returns {string}
 */
function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';

  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const exponent = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);

  return `${(bytes / 1024 ** exponent).toFixed(exponent === 0 ? 0 : 1)} ${units[exponent]}`;
}

/**
 * Millisekunden als "1d 2h 3m 4s".
 *
 * @param {number} ms
 * @returns {string}
 */
function formatDuration(ms) {
  const totalSeconds = Math.max(0, Math.floor(Number(ms || 0) / 1000));
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  const parts = [];
  if (days > 0) parts.push(`${days}d`);
  if (hours > 0) parts.push(`${hours}h`);
  if (minutes > 0) parts.push(`${minutes}m`);
  if (parts.length === 0 || seconds > 0) parts.push(`${seconds}s`);

  return parts.join(' ');
}

/**
 * Belegter/freier Speicher des Dateisystems, auf dem der Bot läuft.
 *
 * `fs.statfsSync` gibt es ab Node 18.15 – bei älteren Versionen oder
 * exotischen Plattformen liefern wir `null`, damit !server nicht bricht.
 *
 * @param {string} [directory]
 * @returns {{total:number, free:number, used:number, usedPercent:number}|null}
 */
function diskUsage(directory = process.cwd()) {
  try {
    if (typeof fs.statfsSync !== 'function') return null;

    const stats = fs.statfsSync(directory);
    const blockSize = Number(stats.bsize || stats.frsize || 0);
    const total = Number(stats.blocks || 0) * blockSize;
    const free = Number(stats.bfree || 0) * blockSize;

    if (!Number.isFinite(total) || total <= 0) return null;

    const used = total - free;
    return {
      total,
      free,
      used,
      usedPercent: Math.round((used / total) * 100),
    };
  } catch {
    return null;
  }
}

/**
 * Load Average (1/5/15 Minuten).
 *
 * @returns {number[]|null}
 */
function loadAverage() {
  try {
    const values = os.loadavg();
    if (!Array.isArray(values) || values.length < 3) return null;
    return values.slice(0, 3).map((value) => Math.round(value * 100) / 100);
  } catch {
    return null;
  }
}

/**
 * CPU-Modell (erster Kern).
 *
 * @returns {string}
 */
function cpuModel() {
  try {
    const cpus = os.cpus();
    if (!Array.isArray(cpus) || cpus.length === 0) return 'unbekannt';
    return String(cpus[0].model || 'unbekannt').replace(/\s+/g, ' ').trim();
  } catch {
    return 'unbekannt';
  }
}

/**
 * Betriebssystem lesbar.
 *
 * @returns {string}
 */
function osName() {
  try {
    return `${os.type()} ${os.release()}`.trim();
  } catch {
    return 'unbekannt';
  }
}

/**
 * Speicherverbrauch des Prozesses.
 *
 * @returns {{rss:number, heapUsed:number, heapTotal:number, external:number}}
 */
function processMemory() {
  const memory = process.memoryUsage();
  return {
    rss: memory.rss,
    heapUsed: memory.heapUsed,
    heapTotal: memory.heapTotal,
    external: memory.external,
  };
}

/**
 * Formatiert einen Zeitstempel als deutsches Datum mit Uhrzeit.
 *
 * @param {number|Date|string} value Millisekunden, Date oder ISO-String
 * @returns {string} z. B. "14.03.2025, 18:42"
 */
function formatDate(value) {
  const date = value instanceof Date ? value : new Date(value);

  if (Number.isNaN(date.getTime())) return 'unbekannt';

  const pad = (number) => String(number).padStart(2, '0');

  return (
    `${pad(date.getDate())}.${pad(date.getMonth() + 1)}.${date.getFullYear()}` +
    `, ${pad(date.getHours())}:${pad(date.getMinutes())}`
  );
}

module.exports = {
  formatBytes,
  formatDuration,
  formatDate,
  formatTime: formatDate,
  diskUsage,
  loadAverage,
  cpuModel,
  osName,
  processMemory,
};
