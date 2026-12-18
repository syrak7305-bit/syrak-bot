'use strict';

/**
 * !owner – schickt die Kontaktkarte(n) des Bot-Owners.
 *
 * Wichtig: `OWNER_NUMBERS` ist nur eine von mehreren Quellen. Bei
 * `OWNER_AUTO_SELF` (Standard) ist das eigene Konto der Owner, ohne dass
 * irgendwo eine Nummer eingetragen ist. Die alte Version hat ausschließlich
 * `config.ownerNumbers` geprüft und deshalb behauptet, es sei kein Owner
 * eingerichtet – obwohl der Absender selbst als Owner erkannt wurde.
 */

const path = require('node:path');
const { loadOwnerProfile, renderOwnerProfile } = require('../lib/owner-profile');

module.exports = {
  name: 'owner',
  aliases: ['creator', 'besitzer', 'inhaber', 'ownerinfo'],
  description: 'Zeigt den Bot-Owner und seine Kontaktkarte.',
  usage: '!owner',
  category: 'Info',

  async execute(ctx) {
    const { config, helpers, reply, send, prefix, logger } = ctx;

    const summary =
      typeof config.getOwnerSummary === 'function'
        ? config.getOwnerSummary()
        : {
            configured: Array.isArray(config.ownerNumbers) && config.ownerNumbers.length > 0,
            numbers: Array.isArray(config.ownerNumbers) ? config.ownerNumbers : [],
            selfJids: [],
            jids: [],
            lids: [],
            source: 'OWNER_NUMBERS',
          };

    // ---- Kein Owner erkennbar -------------------------------------------
    if (!summary.configured) {
      await reply(
        '🤷 Ich habe keinen Owner. Das ist … ungewöhnlich.\n\n' +
          'Trage eine Nummer lokal in die `.env` ein – sie gehört nicht ins Repository:\n' +
          '`OWNER_NUMBERS=+4915112345678`\n\n' +
          'Oder setze `OWNER_AUTO_SELF=true`, dann ist das Konto, auf dem ich laufe, ' +
          'automatisch der Owner.',
      );
      return;
    }

    // ---- Owner-Profil (config/owner.json) --------------------------------
    // Wird VOR der Kontaktkarte gesendet. Fehlt die Datei, wird nichts
    // erfunden – dann bleibt es bei der bisherigen Ausgabe.
    const profileFile =
      config.ownerProfileFile || path.join(__dirname, '..', 'config', 'owner.json');
    const loaded = loadOwnerProfile(profileFile, { logger });

    if (loaded.profile) {
      await reply(
        renderOwnerProfile(loaded.profile, {
          config,
          prefix,
          ownerName: config.ownerDisplayName,
        }),
      );
    }

    // ---- Owner mit Telefonnummer → echte Kontaktkarte(n) -----------------
    if (summary.numbers.length > 0) {
      const contacts = summary.numbers.map((number, index) => {
        const digits = helpers.digitsOnly(number);
        const displayName =
          summary.numbers.length > 1
            ? `${config.ownerDisplayName} ${index + 1}`
            : config.ownerDisplayName;

        const vcard = [
          'BEGIN:VCARD',
          'VERSION:3.0',
          `FN:${displayName}`,
          `ORG:${config.botName}`,
          `TEL;type=CELL;type=VOICE;waid=${digits}:+${digits}`,
          'END:VCARD',
        ].join('\n');

        return { vcard };
      });

      await send({
        contacts: {
          displayName: config.ownerDisplayName,
          contacts,
        },
      });
      return;
    }

    // ---- Owner ohne Telefonnummer (nur LID / eigenes Konto) --------------
    // Hier gibt es keine Nummer, aus der sich eine Kontaktkarte bauen ließe.
    // Statt „kein Owner eingerichtet“ wird der tatsächliche Zustand erklärt.
    const lines = [
      '👑 *Owner*',
      '',
      `• Quelle: \`${summary.source}\``,
      `• Name: ${config.ownerDisplayName}`,
    ];

    if (summary.selfJids.length > 0) {
      lines.push(
        '',
        'Ich laufe auf dem Konto meines Besitzers. Dieses Konto ist der Owner – ' +
          'eine Kontaktkarte gibt es nur, wenn zusätzlich eine Telefonnummer bekannt ist.',
      );
    }

    if (summary.lids.length > 0) {
      lines.push(`• LIDs: ${summary.lids.length} hinterlegt`);
    }

    lines.push(
      '',
      `_Eine Kontaktkarte kann ich erst schicken, wenn eine Telefonnummer bekannt ist. ` +
        `Trage sie in die \`.env\` ein: \`OWNER_NUMBERS=+4915112345678\`._`,
      '',
      `Mehr zu mir: *${prefix}about*`,
    );

    await reply(lines.join('\n'));
  },
};
