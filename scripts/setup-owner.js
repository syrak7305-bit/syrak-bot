#!/usr/bin/env node
'use strict';

/**
 * ============================================================================
 *  SyrakBot – Owner sicher in die lokale .env eintragen
 * ============================================================================
 *
 *  Aufruf:
 *      npm run setup:owner -- +4915112345678
 *      node scripts/setup-owner.js "0151 12345678"
 *
 *  Warum ein Skript?
 *  Die Telefonnummer des Besitzers ist ein persönliches Datum und gehört
 *  NICHT in das öffentliche Repository. Die `.env` steht in `.gitignore`;
 *  dieses Skript schreibt die Nummer ausschließlich dort hinein, normalisiert
 *  sie vorher und setzt die Dateirechte auf 600.
 *
 *  Das Skript ist idempotent: Ein bereits vorhandener `OWNER_NUMBERS`-Eintrag
 *  wird ersetzt, nicht dupliziert.
 */

const fs = require('node:fs');
const path = require('node:path');

const config = require('../config');
const { parseEnv } = require('../lib/env');

const ENV_FILE = path.join(process.cwd(), '.env');

/**
 * Setzt oder ersetzt einen Schlüssel in einer .env-Datei.
 *
 * @param {string} content
 * @param {string} key
 * @param {string} value
 * @returns {string}
 */
function upsertKey(content, key, value) {
  const lines = String(content || '').split(/\r?\n/);
  const pattern = new RegExp(`^\\s*(export\\s+)?${key}\\s*=`);
  let replaced = false;

  const result = lines.map((line) => {
    if (!pattern.test(line)) return line;
    if (replaced) return ''; // doppelte Einträge entfernen
    replaced = true;
    return `${key}=${value}`;
  });

  if (!replaced) {
    // Vor einer eventuell vorhandenen Leerzeile am Ende einfügen
    while (result.length > 0 && result[result.length - 1].trim() === '') result.pop();
    result.push(`${key}=${value}`, '');
  }

  return result.join('\n');
}

/**
 * Versteckt die mittleren Ziffern einer Nummer für die Ausgabe.
 *
 * @param {string} number
 * @returns {string}
 */
function mask(number) {
  const digits = String(number || '');
  if (digits.length <= 6) return '*'.repeat(digits.length);
  return `${digits.slice(0, 4)}${'*'.repeat(Math.max(0, digits.length - 7))}${digits.slice(-3)}`;
}

function main() {
  const raw = process.argv.slice(2).join(' ').trim();

  if (!raw) {
    console.error('Aufruf: npm run setup:owner -- +4915112345678');
    console.error('        node scripts/setup-owner.js "0151 12345678"');
    process.exit(1);
  }

  const normalized = config.normalizePhone(raw);

  if (!/^\d{8,15}$/.test(normalized)) {
    console.error(`❌ "${raw}" ist keine gültige Telefonnummer (${normalized || 'leer'}).`);
    console.error('   Erwartet wird z. B. +4915112345678 oder 0151 12345678.');
    process.exit(1);
  }

  let content = '';
  if (fs.existsSync(ENV_FILE)) {
    content = fs.readFileSync(ENV_FILE, 'utf8');
  } else {
    // Aus der Vorlage starten, damit alle Kommentare erhalten bleiben
    const example = path.join(process.cwd(), '.env.example');
    if (fs.existsSync(example)) content = fs.readFileSync(example, 'utf8');
  }

  const before = parseEnv(content).OWNER_NUMBERS || '';

  content = upsertKey(content, 'OWNER_NUMBERS', normalized);
  // Eigene Nachrichten müssen verarbeitet werden, damit der Owner vom
  // eigenen Handy aus Befehle senden kann.
  content = upsertKey(content, 'PROCESS_OWN_MESSAGES', 'true');
  content = upsertKey(content, 'EMIT_OWN_EVENTS', 'true');
  content = upsertKey(content, 'OWNER_AUTO_SELF', 'true');

  fs.writeFileSync(ENV_FILE, content, { encoding: 'utf8', mode: 0o600 });

  try {
    fs.chmodSync(ENV_FILE, 0o600);
  } catch {
    /* auf manchen Dateisystemen nicht möglich – nicht kritisch */
  }

  console.log('✅ Owner gespeichert.');
  console.log(`   Datei:      ${ENV_FILE}`);
  console.log(`   Nummer:     ${mask(normalized)}  (normalisiert: ${normalized})`);
  if (before && before !== normalized) {
    console.log(`   Vorher:     ${mask(before)}`);
  }
  console.log('');
  console.log('Nächster Schritt:  npm start');
  console.log('Danach im Chat testen:  !owner   und   !server');
}

if (require.main === module) main();

module.exports = { upsertKey, mask };
