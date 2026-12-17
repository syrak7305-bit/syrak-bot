'use strict';

/**
 * !rps – Schere, Stein, Papier.
 *
 *   !rps            → zufällige Wahl des Bots
 *   !rps stein      → gegen den Bot spielen
 *   !rps schere
 *   !rps papier
 *
 * Auch deutsche Varianten (Schere/Stein/Papier, englisch rock/paper/scissors)
 * werden erkannt.
 */

const { randomInt } = require('node:crypto');

const CHOICES = {
  schere: { label: 'Schere', emoji: '✂️', beats: 'papier' },
  stein: { label: 'Stein', emoji: '🪨', beats: 'schere' },
  papier: { label: 'Papier', emoji: '📄', beats: 'stein' },
};

const ALIASES = {
  schere: 'schere',
  scissors: 'schere',
  scissor: 'schere',
  s: 'schere',
  stein: 'stein',
  rock: 'stein',
  r: 'stein',
  papier: 'papier',
  paper: 'papier',
  p: 'papier',
};

const KEYS = Object.keys(CHOICES);

module.exports = {
  name: 'rps',
  aliases: ['scheresteinpapier', 'ssp', 'steinpapierschere'],
  description: 'Spielt Schere, Stein, Papier gegen den Bot.',
  usage: '!rps [schere|stein|papier]',
  category: 'Spaß',

  async execute(ctx) {
    const { args, prefix, reply } = ctx;

    const input = String(args[0] || '').toLowerCase();
    const player = ALIASES[input];

    if (input && !player) {
      await reply(
        [
          `❓ Nutzung: *${prefix}rps [schere|stein|papier]*`,
          '',
          `*Beispiel:* *${prefix}rps stein*`,
        ].join('\n'),
      );
      return;
    }

    const botChoice = KEYS[randomInt(KEYS.length)];

    /* ---- ohne Wahl: nur der Bot wirft ------------------------------- */
    if (!player) {
      const choice = CHOICES[botChoice];
      await reply(
        [
          '🎮 *Schere, Stein, Papier*',
          '',
          `Ich wähle: ${choice.emoji} *${choice.label}*`,
          '',
          `_Du kannst mitspielen: *${prefix}rps stein*_`,
        ].join('\n'),
      );
      return;
    }

    const playerChoice = CHOICES[player];
    const bot = CHOICES[botChoice];

    let result;
    if (player === botChoice) {
      result = '🤝 *Unentschieden!*';
    } else if (playerChoice.beats === botChoice) {
      result = '🎉 *Du gewinnst!*';
    } else {
      result = '🤖 *Ich gewinne!*';
    }

    await reply(
      [
        '🎮 *Schere, Stein, Papier*',
        '',
        `Du: ${playerChoice.emoji} *${playerChoice.label}*`,
        `Ich: ${bot.emoji} *${bot.label}*`,
        '',
        result,
      ].join('\n'),
    );
  },
};
