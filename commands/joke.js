'use strict';

/**
 * !joke – ein flacher Witz, frei Haus.
 *
 * Keine KI, keine externe Schnittstelle: die Witze stehen in
 * `lib/personality.js` und funktionieren auch offline.
 */

module.exports = {
  name: 'joke',
  aliases: ['witz', 'scherz'],
  description: 'Erzählt einen (mehr oder weniger guten) Witz.',
  usage: '!joke',
  category: 'Spaß',
  cooldownMs: 2000,

  async execute(ctx) {
    const { personality, reply } = ctx;

    await reply(`😄 ${personality.joke()}`);
  },
};
