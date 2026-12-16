'use strict';

/**
 * !owner – schickt die Kontaktkarte(n) des Bot-Owners.
 */

module.exports = {
  name: 'owner',
  aliases: ['creator', 'besitzer', 'inhaber', 'ownerinfo'],
  description: 'Zeigt die Kontaktkarte des Bot-Owners.',
  usage: '!owner',
  category: 'Info',

  async execute(ctx) {
    const { config, helpers, reply, send } = ctx;

    if (!Array.isArray(config.ownerNumbers) || config.ownerNumbers.length === 0) {
      const selfJids = typeof config.getSelfJids === 'function' ? config.getSelfJids() : [];

      await reply(
        'ℹ️ Es ist keine Owner-Nummer hinterlegt.\n\n' +
          (selfJids.length > 0
            ? 'Dieses Konto ist der Owner (OWNER_AUTO_SELF). Eine Kontaktkarte gibt es nur, ' +
              'wenn zusätzlich eine Nummer konfiguriert ist.'
            : 'Trage die Nummer lokal ein – sie gehört nicht ins Repository:\n' +
              '`npm run setup:owner -- +4915112345678`'),
      );
      return;
    }

    const contacts = config.ownerNumbers.map((number, index) => {
      const digits = helpers.digitsOnly(number);
      const displayName =
        config.ownerNumbers.length > 1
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
  },
};
