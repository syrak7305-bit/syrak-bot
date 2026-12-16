'use strict';

/**
 * Syntaxprüfung über alle JavaScript-Dateien des Projekts.
 *
 * Aufruf: npm run check
 */

const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const SKIP_DIRS = new Set(['node_modules', '.git', 'data', 'auth_info', 'logs', 'test']);

/**
 * Sammelt alle .js-Dateien rekursiv.
 *
 * @param {string} dir
 * @param {string[]} [result]
 * @returns {string[]}
 */
function collect(dir, result = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith('.')) continue;
    const full = path.join(dir, entry.name);

    if (entry.isDirectory()) {
      if (SKIP_DIRS.has(entry.name)) continue;
      collect(full, result);
      continue;
    }

    if (entry.isFile() && entry.name.endsWith('.js')) {
      result.push(full);
    }
  }
  return result;
}

const files = collect(ROOT).sort();
let failed = 0;

for (const file of files) {
  try {
    execFileSync(process.execPath, ['--check', file], { stdio: 'pipe' });
  } catch (error) {
    failed += 1;
    console.error(`❌ ${path.relative(ROOT, file)}`);
    console.error(String(error.stderr || error.message).trim());
  }
}

console.log(
  failed === 0
    ? `✅ Syntaxprüfung: ${files.length} Dateien in Ordnung.`
    : `❌ Syntaxprüfung: ${failed} von ${files.length} Dateien fehlerhaft.`,
);

process.exit(failed === 0 ? 0 : 1);
