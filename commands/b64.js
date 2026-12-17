'use strict';

/**
 * !b64 – kodiert Text als Base64 oder dekodiert Base64 zurück.
 *
 *   !b64 hallo
 *   !b64 encode hallo
 *   !b64 decode aGFsbG8=
 *
 * Rein lokal (Buffer), keine externen Dienste.
 */

const MAX_LENGTH = 4000;

/**
 * Prüft grob, ob ein Text gültiges Base64 ist.
 *
 * @param {string} value
 * @returns {boolean}
 */
function looksLikeBase64(value) {
  const compact = value.replace(/\s+/g, '');
  if (compact.length < 4) return false;
  if (compact.length % 4 !== 0) return false;
  return /^[A-Za-z0-9+/]+={0,2}$/.test(compact);
}

module.exports = {
  name: 'b64',
  aliases: ['base64', 'b64encode', 'b64decode'],
  description: 'Kodiert Text zu Base64 oder dekodiert Base64 zu Text.',
  usage: '!b64 [encode|decode] <text>',
  category: 'Tools',

  async execute(ctx) {
    const { args, argsText, prefix, reply } = ctx;

    const input = argsText.trim();

    if (!input) {
      await reply(
        [
          `❓ Nutzung: *${prefix}b64 [encode|decode] <text>*`,
          '',
          '*Beispiele:*',
          `• *${prefix}b64 hallo* → kodiert`,
          `• *${prefix}b64 decode aGFsbG8=* → dekodiert`,
        ].join('\n'),
      );
      return;
    }

    const first = String(args[0] || '').toLowerCase();
    const hasMode = first === 'encode' || first === 'decode' || first === 'kodieren' || first === 'dekodieren';

    let mode = hasMode ? (first.startsWith('dec') || first.startsWith('dek') ? 'decode' : 'encode') : null;
    const text = hasMode ? argsText.slice(args[0].length).trim() : input;

    // Ohne ausdrücklichen Modus: sieht es wie Base64 aus, wird dekodiert.
    if (!mode) {
      mode = looksLikeBase64(text) ? 'decode' : 'encode';
    }

    if (!text) {
      await reply(`❓ Bitte gib einen Text an, z. B. *${prefix}b64 ${mode} hallo*`);
      return;
    }

    if (text.length > MAX_LENGTH) {
      await reply(`⚠️ Der Text ist zu lang (max. ${MAX_LENGTH} Zeichen).`);
      return;
    }

    if (mode === 'encode') {
      const encoded = Buffer.from(text, 'utf8').toString('base64');
      await reply([`🔒 *Base64 (kodiert)*`, '', `\`${encoded}\``].join('\n'));
      return;
    }

    if (!looksLikeBase64(text)) {
      await reply(
        `⚠️ Das sieht nicht nach gültigem Base64 aus.\nTipp: *${prefix}b64 encode <text>* zum Kodieren.`,
      );
      return;
    }

    const decoded = Buffer.from(text.replace(/\s+/g, ''), 'base64').toString('utf8');

    // Steuerzeichen deuten auf Binärdaten hin – dann nicht als Text ausgeben.
    // eslint-disable-next-line no-control-regex
    if (/[\u0000-\u0008\u000E-\u001F]/.test(decoded)) {
      await reply('⚠️ Der Inhalt ist keine lesbare UTF-8-Textnachricht (Binärdaten).');
      return;
    }

    await reply([`🔓 *Base64 (dekodiert)*`, '', decoded].join('\n'));
  },
};
