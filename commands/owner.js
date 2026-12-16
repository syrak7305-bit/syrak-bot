'use strict';

/**
 * !owner – schickt die Kontaktkarte(n) des Bot-Owners.
 */

module.exports = {
  name: 'owner',
  aliases: ['creator', 'kontakt', 'contact'],
  description: 'Zeigt die Kontaktkarte des Bot-Owners.',
  usage: '!owner',
  category: 'Info',

  async execute(ctx) {
    const { config, helpers, reply, send } = ctx;

    if (!Array.isArray(config.ownerNumbers) || config.ownerNumbers.length === 0) {
      await reply(
        'ℹ️ Es ist noch kein Owner konfiguriert.\n' +
          'Setze `OWNER_NUMBERS` in der `config.js` bzw. als Umgebungsvariable ' +
          '(z. B. `OWNER_NUMBERS=4915112345678`).',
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
