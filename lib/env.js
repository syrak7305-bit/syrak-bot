'use strict';

/**
 * ============================================================================
 *  SyrakBot – .env-Lader (ohne zusätzliche Abhängigkeit)
 * ============================================================================
 *
 *  Warum selbst schreiben?
 *  `dotenv` wäre eine weitere Abhängigkeit für ~40 Zeilen Code. Der Bot soll
 *  schlank bleiben. Dieser Lader deckt die Fälle ab, die in der Praxis
 *  vorkommen:
 *
 *    KEY=value
 *    KEY="value mit Leerzeichen"
 *    KEY='value'
 *    KEY=value # Kommentar
 *    # reine Kommentarzeile
 *    export KEY=value
 *
 *  Wichtig: Bereits gesetzte Umgebungsvariablen werden NICHT überschrieben.
 *  So haben echte Server-Secrets (PM2, systemd, Docker) immer Vorrang vor
 *  der .env-Datei.
 */

const fs = require('fs');
const path = require('path');

/**
 * Parst den Inhalt einer .env-Datei.
 *
 * @param {string} content
 * @returns {Record<string, string>}
 */
function parseEnv(content) {
  const result = Object.create(null);

  for (const rawLine of String(content || '').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;

    // "export KEY=value" wird ebenfalls akzeptiert
    const withoutExport = line.startsWith('export ') ? line.slice(7).trim() : line;

    const separator = withoutExport.indexOf('=');
    if (separator <= 0) continue;

    const key = withoutExport.slice(0, separator).trim();
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) continue;

    let value = withoutExport.slice(separator + 1).trim();

    // Umschließende Anführungszeichen entfernen
    if (
      (value.startsWith('"') && value.endsWith('"') && value.length >= 2) ||
      (value.startsWith("'") && value.endsWith("'") && value.length >= 2)
    ) {
      value = value.slice(1, -1);
    } else {
      // Kommentar am Zeilenende entfernen (nur bei unquotierten Werten)
      const commentIndex = value.indexOf(' #');
      if (commentIndex !== -1) value = value.slice(0, commentIndex).trim();
    }

    // Escapes in doppelt gequoteten Werten
    value = value.replace(/\\n/g, '\n').replace(/\\t/g, '\t');

    result[key] = value;
  }

  return result;
}

/**
 * Lädt eine .env-Datei in `process.env`.
 *
 * @param {string} [file] Standard: `<cwd>/.env`
 * @returns {{ loaded: boolean, count: number, file: string }}
 */
function loadEnv(file = path.join(process.cwd(), '.env')) {
  if (!fs.existsSync(file)) {
    return { loaded: false, count: 0, file };
  }

  let content;
  try {
    content = fs.readFileSync(file, 'utf8');
  } catch {
    return { loaded: false, count: 0, file };
  }

  const parsed = parseEnv(content);
  let applied = 0;

  for (const [key, value] of Object.entries(parsed)) {
    if (process.env[key] === undefined) {
      process.env[key] = value;
      applied += 1;
    }
  }

  return { loaded: true, count: applied, file };
}

module.exports = { loadEnv, parseEnv };
