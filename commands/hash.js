'use strict';

/**
 * !hash – berechnet eine Prüfsumme (Hash) eines Textes.
 *
 *   !hash hallo
 *   !hash sha256 hallo
 *   !hash md5 "langer text mit leerzeichen"
 *
 * Unterstützt md5, sha1, sha256, sha512. Der Hash wird lokal mit dem
 * Node-eigenen `crypto`-Modul berechnet – keine externen Dienste, keine
 * Übertragung des Textes irgendwohin.
 */

const { createHash, getHashes } = require('node:crypto');

const SUPPORTED = ['md5', 'sha1', 'sha256', 'sha512'];
const DEFAULT_ALGORITHM = 'sha256';
const MAX_LENGTH = 5000;

/**
 * Entfernt umschließende Anführungszeichen.
 *
 * @param {string} value
 * @returns {string}
 */
function unquote(value) {
  const trimmed = value.trim();
  if (trimmed.length < 2) return trimmed;

  const first = trimmed[0];
  const last = trimmed[trimmed.length - 1];
  if ((first === '"' || first === "'") && first === last) {
    return trimmed.slice(1, -1);
  }

  return trimmed;
}

/**
 * Prüft, ob ein Algorithmus verfügbar ist.
 *
 * @param {string} algorithm
 * @returns {boolean}
 */
function isSupported(algorithm) {
  if (!SUPPORTED.includes(algorithm)) return false;
  return getHashes().includes(algorithm);
}

module.exports = {
  name: 'hash',
  aliases: ['prüfsumme', 'pruefsumme', 'checksum'],
  description: 'Berechnet eine Prüfsumme (MD5, SHA1, SHA256, SHA512) eines Textes.',
  usage: '!hash [algorithmus] <text>',
  category: 'Tools',

  async execute(ctx) {
    const { args, argsText, prefix, reply } = ctx;

    const input = argsText.trim();

    if (!input) {
      await reply(
        [
          `❓ Nutzung: *${prefix}hash [algorithmus] <text>*`,
          '',
          `*Algorithmen:* ${SUPPORTED.join(', ')} (Standard: ${DEFAULT_ALGORITHM})`,
          '',
          '*Beispiele:*',
          `• *${prefix}hash hallo*`,
          `• *${prefix}hash sha512 hallo*`,
          `• *${prefix}hash md5 "Text mit Leerzeichen"*`,
        ].join('\n'),
      );
      return;
    }

    // Erste "Wort" ist optional der Algorithmus.
    const first = String(args[0] || '').toLowerCase();
    const algorithm = isSupported(first) ? first : DEFAULT_ALGORITHM;
    const text = unquote(isSupported(first) ? argsText.slice(args[0].length) : argsText);

    if (!text) {
      await reply(`❓ Bitte gib einen Text an, z. B. *${prefix}hash ${algorithm} hallo*`);
      return;
    }

    if (text.length > MAX_LENGTH) {
      await reply(`⚠️ Der Text ist zu lang (max. ${MAX_LENGTH} Zeichen).`);
      return;
    }

    const digest = createHash(algorithm).update(text, 'utf8').digest('hex');

    await reply(
      [
        `🔐 *${algorithm.toUpperCase()}*`,
        '',
        `\`${digest}\``,
        '',
        `_Eingabe: ${text.length} Zeichen_`,
      ].join('\n'),
    );
  },
};
