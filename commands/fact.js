'use strict';

/**
 * !fact – ein kurzer Fakt, der niemanden schlauer macht, aber unterhält.
 */

module.exports = {
  name: 'fact',
  aliases: ['fakt', 'funfact'],
  description: 'Erzählt einen kurzen Fakt.',
  usage: '!fact',
  category: 'Spaß',
  cooldownMs: 2000,

  async execute(ctx) {
    const { personality, reply } = ctx;

    await reply(`💡 ${personality.fact()}`);
  },
};
