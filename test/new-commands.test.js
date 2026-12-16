'use strict';

/**
 * Tests für die in SyrakBot 3.0 neu hinzugekommenen Befehle.
 *
 * Netzwerkabhängige Befehle (translate, define, weather, wiki) werden nur
 * auf ihre Eingabeprüfung getestet. KI-Befehle werden ohne konfigurierte
 * KI getestet (Hinweispfad) – so sind die Tests offline und deterministisch.
 */

const test = require('node:test');
const assert = require('node:assert/strict');

const {
  createHarness,
  buildGroupMetadata,
  GROUP_JID,
  USER_JID,
  OWNER_JID,
  BOT_JID,
} = require('./helpers/harness');
const config = require('../config');

const ADMIN_JID = '4915133333333@s.whatsapp.net';

/**
 * @param {object} [overrides]
 * @returns {object}
 */
function setup(overrides = {}) {
  return createHarness({
    groupMetadata: buildGroupMetadata({
      owner: OWNER_JID,
      admins: [ADMIN_JID, BOT_JID],
      members: [USER_JID],
    }),
    ...overrides,
  });
}

/**
 * Kurzform: letzten Text holen.
 *
 * @param {object} env
 * @returns {string}
 */
function lastText(env) {
  return env.lastSent()?.content?.text || '';
}

/* -------------------------------------------------------------------------- */
/*  Registrierung                                                              */
/* -------------------------------------------------------------------------- */

test('Alle neuen Befehle sind registriert', () => {
  const env = setup();
  try {
    const expected = [
      'menu',
      'about',
      'status',
      'uptime',
      'server',
      'support',
      'chat',
      'translate',
      'summarize',
      'write',
      'rules',
      'welcome',
      'goodbye',
      'poll',
      'groupinfo',
      'admins',
      'calculate',
      'define',
      'remind',
      'choose',
      'reload',
    ];

    for (const name of expected) {
      assert.ok(env.registry.has(name), `Befehl "${name}" fehlt`);
    }
  } finally {
    env.cleanup();
  }
});

/* -------------------------------------------------------------------------- */
/*  Allgemein                                                                  */
/* -------------------------------------------------------------------------- */

test('!menu zeigt Kategorien und Befehlsnamen', async () => {
  const env = setup();
  try {
    await env.runCommand('!menu', { chatId: USER_JID });
    const text = lastText(env);

    assert.match(text, /Menü/i);
    assert.match(text, /Allgemein/);
    assert.match(text, /!ping/);
  } finally {
    env.cleanup();
  }
});

test('!about stellt den Bot vor', async () => {
  const env = setup();
  try {
    await env.runCommand('!about', { chatId: USER_JID });
    const text = lastText(env);

    assert.match(text, /SyrakBot/i);
    assert.match(text, new RegExp(config.version.replace(/\./g, '\\.')));
  } finally {
    env.cleanup();
  }
});

test('!uptime zeigt die Laufzeit', async () => {
  const env = setup();
  try {
    await env.runCommand('!uptime', { chatId: USER_JID });
    const text = lastText(env);

    assert.match(text, /Laufzeit/i);
  } finally {
    env.cleanup();
  }
});

test('!support nennt Hilfsmöglichkeiten', async () => {
  const env = setup();
  try {
    await env.runCommand('!support', { chatId: USER_JID });
    const text = lastText(env);

    assert.match(text, /Support/i);
    assert.match(text, /help/i);
  } finally {
    env.cleanup();
  }
});

/* -------------------------------------------------------------------------- */
/*  !status / !server – Rechte                                                */
/* -------------------------------------------------------------------------- */

test('!status verweigert normale Mitglieder', async () => {
  const env = setup();
  try {
    await env.runCommand('!status', { chatId: GROUP_JID, sender: USER_JID });
    const text = lastText(env);

    assert.match(text, /nur für Gruppen-Admins/i);
  } finally {
    env.cleanup();
  }
});

test('!status funktioniert für Admins und zeigt Version', async () => {
  const env = setup();
  try {
    await env.runCommand('!status', { chatId: GROUP_JID, sender: ADMIN_JID });
    const text = lastText(env);

    assert.match(text, /Bot-Status/i);
    assert.match(text, new RegExp(config.version.replace(/\./g, '\\.')));
    assert.match(text, /KI/i);
  } finally {
    env.cleanup();
  }
});

test('!server verweigert Nicht-Owner', async () => {
  const env = setup();
  try {
    await env.runCommand('!server', { chatId: USER_JID, sender: USER_JID });
    const text = lastText(env);

    assert.match(text, /nur für den Bot-Owner/i);
  } finally {
    env.cleanup();
  }
});

test('!server funktioniert für den Owner', async () => {
  const env = setup();
  try {
    await env.runCommand('!server', { chatId: OWNER_JID, sender: OWNER_JID });
    const text = lastText(env);

    assert.match(text, /Server-Informationen/i);
    assert.match(text, /Node/i);
  } finally {
    env.cleanup();
  }
});

/* -------------------------------------------------------------------------- */
/*  Chat-Modus                                                                 */
/* -------------------------------------------------------------------------- */

test('!chat status zeigt den Zustand', async () => {
  const env = setup();
  try {
    await env.runCommand('!chat status', { chatId: USER_JID });
    const text = lastText(env);

    assert.match(text, /Chatmodus/i);
    assert.match(text, /Status/i);
  } finally {
    env.cleanup();
  }
});

test('!chat on ohne KI-Konfiguration gibt Hinweis', async () => {
  const env = setup();
  try {
    await env.runCommand('!chat on', { chatId: USER_JID });
    const text = lastText(env);

    assert.match(text, /keine KI konfiguriert/i);
  } finally {
    env.cleanup();
  }
});

test('!chat off deaktiviert den Chatmodus', async () => {
  const env = setup();
  try {
    await env.runCommand('!chat off', { chatId: USER_JID });
    const text = lastText(env);

    assert.match(text, /deaktiviert/i);
    assert.equal(env.store.getChat(USER_JID).chatMode, false);
  } finally {
    env.cleanup();
  }
});

test('!chat verweigert Nicht-Admins in Gruppen', async () => {
  const env = setup();
  try {
    await env.runCommand('!chat off', { chatId: GROUP_JID, sender: USER_JID });
    const text = lastText(env);

    assert.match(text, /Nur Gruppen-Admins/i);
  } finally {
    env.cleanup();
  }
});

test('!chat mit unbekannter Aktion gibt Nutzungshinweis', async () => {
  const env = setup();
  try {
    await env.runCommand('!chat vielleicht', { chatId: USER_JID });
    const text = lastText(env);

    assert.match(text, /Nutzung/i);
  } finally {
    env.cleanup();
  }
});

/* -------------------------------------------------------------------------- */
/*  KI-Befehle ohne Konfiguration                                             */
/* -------------------------------------------------------------------------- */

test('!summarize ohne KI gibt Hinweis', async () => {
  const env = setup();
  try {
    await env.runCommand('!summarize Irgendein Text', { chatId: USER_JID });
    const text = lastText(env);

    assert.match(text, /KI benötigt/i);
  } finally {
    env.cleanup();
  }
});

test('!write ohne KI gibt Hinweis', async () => {
  const env = setup();
  try {
    await env.runCommand('!write Eine Absage', { chatId: USER_JID });
    const text = lastText(env);

    assert.match(text, /KI benötigt/i);
  } finally {
    env.cleanup();
  }
});

/* -------------------------------------------------------------------------- */
/*  !translate                                                                */
/* -------------------------------------------------------------------------- */

test('!translate ohne Text gibt Nutzungshinweis', async () => {
  const env = setup();
  try {
    await env.runCommand('!translate', { chatId: USER_JID });
    const text = lastText(env);

    assert.match(text, /Nutzung/i);
  } finally {
    env.cleanup();
  }
});

/* -------------------------------------------------------------------------- */
/*  Gruppenbefehle                                                            */
/* -------------------------------------------------------------------------- */

test('!groupinfo zeigt Gruppendaten', async () => {
  const env = setup();
  try {
    await env.runCommand('!groupinfo', { chatId: GROUP_JID, sender: USER_JID });
    const text = lastText(env);

    assert.match(text, /Gruppeninformationen/i);
    assert.match(text, /Testgruppe/);
    assert.match(text, /Mitglieder/i);
  } finally {
    env.cleanup();
  }
});

test('!groupinfo verweigert den Privatchat', async () => {
  const env = setup();
  try {
    await env.runCommand('!groupinfo', { chatId: USER_JID, sender: USER_JID });
    const text = lastText(env);

    assert.match(text, /nur in Gruppen/i);
  } finally {
    env.cleanup();
  }
});

test('!admins listet die Admins', async () => {
  const env = setup();
  try {
    await env.runCommand('!admins', { chatId: GROUP_JID, sender: USER_JID });
    const last = env.lastSent();
    const text = last?.content?.text || '';

    assert.match(text, /Admins/i);
    assert.ok(Array.isArray(last?.content?.mentions) && last.content.mentions.length >= 2);
  } finally {
    env.cleanup();
  }
});

test('!rules zeigt Hinweis, wenn keine Regeln gesetzt sind', async () => {
  const env = setup();
  try {
    await env.runCommand('!rules', { chatId: GROUP_JID, sender: USER_JID });
    const text = lastText(env);

    assert.match(text, /keine Regeln/i);
  } finally {
    env.cleanup();
  }
});

test('!rules set speichert Regeln (Admin) und !rules zeigt sie', async () => {
  const env = setup();
  try {
    await env.runCommand('!rules set Sei freundlich | Kein Spam', {
      chatId: GROUP_JID,
      sender: ADMIN_JID,
    });

    const stored = env.store.getChat(GROUP_JID).rules;
    assert.ok(Array.isArray(stored?.list), 'Regeln wurden nicht gespeichert');
    assert.equal(stored.list.length, 1, 'Eine Zeile ohne Zeilenumbruch = eine Regel');

    await env.runCommand('!rules', { chatId: GROUP_JID, sender: USER_JID });
    const text = lastText(env);

    assert.match(text, /Regeln für Testgruppe/i);
    assert.match(text, /Sei freundlich/);
  } finally {
    env.cleanup();
  }
});

test('!rules set verweigert Nicht-Admins', async () => {
  const env = setup();
  try {
    await env.runCommand('!rules set Böse Regel', { chatId: GROUP_JID, sender: USER_JID });
    const text = lastText(env);

    assert.match(text, /Nur Gruppen-Admins/i);
    assert.equal(env.store.getChat(GROUP_JID).rules, undefined);
  } finally {
    env.cleanup();
  }
});

test('!rules add hängt eine Regel an', async () => {
  const env = setup();
  try {
    await env.runCommand('!rules set Regel eins', { chatId: GROUP_JID, sender: ADMIN_JID });
    await env.runCommand('!rules add Regel zwei', { chatId: GROUP_JID, sender: ADMIN_JID });

    const stored = env.store.getChat(GROUP_JID).rules;
    assert.equal(stored.list.length, 2);
    assert.equal(stored.list[1], 'Regel zwei');
  } finally {
    env.cleanup();
  }
});

test('!welcome zeigt Standardtext', async () => {
  const env = setup();
  try {
    await env.runCommand('!welcome', { chatId: GROUP_JID, sender: ADMIN_JID });
    const text = lastText(env);

    assert.match(text, /Begrüßung/i);
    assert.match(text, /\{group\}/);
  } finally {
    env.cleanup();
  }
});

test('!welcome set speichert einen eigenen Text', async () => {
  const env = setup();
  try {
    await env.runCommand('!welcome set Hallo {user}, willkommen!', {
      chatId: GROUP_JID,
      sender: ADMIN_JID,
    });

    const stored = env.store.getChat(GROUP_JID).welcome;
    assert.equal(stored.text, 'Hallo {user}, willkommen!');
    assert.equal(stored.enabled, true);
  } finally {
    env.cleanup();
  }
});

test('!goodbye off deaktiviert die Verabschiedung', async () => {
  const env = setup();
  try {
    await env.runCommand('!goodbye off', { chatId: GROUP_JID, sender: ADMIN_JID });
    const text = lastText(env);

    assert.match(text, /deaktiviert/i);
    assert.equal(env.store.getChat(GROUP_JID).goodbye.enabled, false);
  } finally {
    env.cleanup();
  }
});

test('!welcome verweigert Nicht-Admins', async () => {
  const env = setup();
  try {
    await env.runCommand('!welcome set Hacked', { chatId: GROUP_JID, sender: USER_JID });
    const text = lastText(env);

    assert.match(text, /nur für Gruppen-Admins/i);
  } finally {
    env.cleanup();
  }
});

test('!poll ohne Argumente gibt Nutzungshinweis', async () => {
  const env = setup();
  try {
    await env.runCommand('!poll', { chatId: GROUP_JID, sender: ADMIN_JID });
    const text = lastText(env);

    assert.match(text, /Nutzung/i);
  } finally {
    env.cleanup();
  }
});

test('!poll mit zu wenigen Optionen gibt Warnung', async () => {
  const env = setup();
  try {
    await env.runCommand('!poll Nur eine Frage?', { chatId: GROUP_JID, sender: ADMIN_JID });
    const text = lastText(env);

    assert.match(text, /mindestens/i);
  } finally {
    env.cleanup();
  }
});

test('!poll erstellt eine Umfrage', async () => {
  const env = setup();
  try {
    await env.runCommand('!poll Pizza? | Ja | Nein', { chatId: GROUP_JID, sender: ADMIN_JID });
    const content = env.lastSent()?.content || {};

    assert.ok(content.poll, 'Es wurde keine Umfrage gesendet');
    assert.equal(content.poll.name, 'Pizza?');
    assert.deepEqual(content.poll.values, ['Ja', 'Nein']);
  } finally {
    env.cleanup();
  }
});

test('!poll verweigert Nicht-Admins', async () => {
  const env = setup();
  try {
    await env.runCommand('!poll Frage? | A | B', { chatId: GROUP_JID, sender: USER_JID });
    const text = lastText(env);

    assert.match(text, /nur für Gruppen-Admins/i);
  } finally {
    env.cleanup();
  }
});

/* -------------------------------------------------------------------------- */
/*  !calculate                                                                */
/* -------------------------------------------------------------------------- */

test('!calculate rechnet einfache Ausdrücke', async () => {
  const env = setup();
  try {
    await env.runCommand('!calculate 2+3*4', { chatId: USER_JID });
    const text = lastText(env);

    assert.match(text, /14/);
  } finally {
    env.cleanup();
  }
});

test('!calculate beachtet Klammern und Funktionen', async () => {
  const env = setup();
  try {
    await env.runCommand('!calc sqrt(16)+2^3', { chatId: USER_JID });
    const text = lastText(env);

    assert.match(text, /12/);
  } finally {
    env.cleanup();
  }
});

test('!calculate nutzt Dezimalkomma', async () => {
  const env = setup();
  try {
    await env.runCommand('!calc 10/4', { chatId: USER_JID });
    const text = lastText(env);

    assert.match(text, /2,5/);
  } finally {
    env.cleanup();
  }
});

test('!calculate erkennt Division durch Null', async () => {
  const env = setup();
  try {
    await env.runCommand('!calc 2/0', { chatId: USER_JID });
    const text = lastText(env);

    assert.match(text, /Division durch 0/i);
  } finally {
    env.cleanup();
  }
});

test('!calculate weist ungültige Eingaben ab', async () => {
  const env = setup();
  try {
    await env.runCommand('!calc process.exit(1)', { chatId: USER_JID });
    const text = lastText(env);

    assert.match(text, /Ungültig/i);
  } finally {
    env.cleanup();
  }
});

test('!calculate ohne Ausdruck gibt Nutzungshinweis', async () => {
  const env = setup();
  try {
    await env.runCommand('!calculate', { chatId: USER_JID });
    const text = lastText(env);

    assert.match(text, /Nutzung/i);
  } finally {
    env.cleanup();
  }
});

/* -------------------------------------------------------------------------- */
/*  !define                                                                   */
/* -------------------------------------------------------------------------- */

test('!define ohne Begriff gibt Nutzungshinweis', async () => {
  const env = setup();
  try {
    await env.runCommand('!define', { chatId: USER_JID });
    const text = lastText(env);

    assert.match(text, /Nutzung/i);
  } finally {
    env.cleanup();
  }
});

/* -------------------------------------------------------------------------- */
/*  !remind                                                                   */
/* -------------------------------------------------------------------------- */

test('!remind ohne Zeitangabe gibt Nutzungshinweis', async () => {
  const env = setup();
  try {
    await env.runCommand('!remind', { chatId: USER_JID });
    const text = lastText(env);

    assert.match(text, /Nutzung/i);
  } finally {
    env.cleanup();
  }
});

test('!remind legt eine Erinnerung an', async () => {
  const env = setup();
  try {
    await env.runCommand('!remind 10m Tee aufsetzen', { chatId: USER_JID });
    const text = lastText(env);

    assert.match(text, /Erinnerung gesetzt/i);
    assert.match(text, /Tee aufsetzen/);

    const list = env.reminders.list(USER_JID, USER_JID);
    assert.equal(list.length, 1);
    assert.equal(list[0].text, 'Tee aufsetzen');
  } finally {
    env.cleanup();
  }
});

test('!remind list zeigt aktive Erinnerungen', async () => {
  const env = setup();
  try {
    await env.runCommand('!remind 1h Müll rausbringen', { chatId: USER_JID });
    await env.runCommand('!remind list', { chatId: USER_JID });
    const text = lastText(env);

    assert.match(text, /Deine Erinnerungen/i);
    assert.match(text, /Müll rausbringen/);
  } finally {
    env.cleanup();
  }
});

test('!remind del löscht eine Erinnerung', async () => {
  const env = setup();
  try {
    await env.runCommand('!remind 5m Test', { chatId: USER_JID });
    const [reminder] = env.reminders.list(USER_JID, USER_JID);

    await env.runCommand(`!remind del ${reminder.id}`, { chatId: USER_JID });
    const text = lastText(env);

    assert.match(text, /gelöscht/i);
    assert.equal(env.reminders.list(USER_JID, USER_JID).length, 0);
  } finally {
    env.cleanup();
  }
});

test('!remind mit ungültiger Zeit gibt Hinweis', async () => {
  const env = setup();
  try {
    await env.runCommand('!remind irgendwann Test', { chatId: USER_JID });
    const text = lastText(env);

    assert.match(text, /Zeitformate/i);
  } finally {
    env.cleanup();
  }
});

/* -------------------------------------------------------------------------- */
/*  !choose                                                                   */
/* -------------------------------------------------------------------------- */

test('!choose wählt aus Pipe-getrennten Optionen', async () => {
  const env = setup();
  try {
    await env.runCommand('!choose Pizza | Sushi | Burger', { chatId: USER_JID });
    const text = lastText(env);

    assert.match(text, /Entscheidung/i);
    assert.match(text, /(Pizza|Sushi|Burger)/);
  } finally {
    env.cleanup();
  }
});

test('!choose erkennt "oder" als Trenner', async () => {
  const env = setup();
  try {
    await env.runCommand('!choose Kopf oder Zahl', { chatId: USER_JID });
    const text = lastText(env);

    assert.match(text, /(Kopf|Zahl)/);
  } finally {
    env.cleanup();
  }
});

test('!choose braucht mindestens zwei Optionen', async () => {
  const env = setup();
  try {
    await env.runCommand('!choose NurEineOption', { chatId: USER_JID });
    const text = lastText(env);

    assert.match(text, /mindestens/i);
  } finally {
    env.cleanup();
  }
});

/* -------------------------------------------------------------------------- */
/*  !reload                                                                   */
/* -------------------------------------------------------------------------- */

test('!reload verweigert Nicht-Owner', async () => {
  const env = setup();
  try {
    await env.runCommand('!reload', { chatId: USER_JID, sender: USER_JID });
    const text = lastText(env);

    assert.match(text, /nur für den Bot-Owner/i);
  } finally {
    env.cleanup();
  }
});

test('!reload funktioniert für den Owner', async () => {
  const env = setup();
  try {
    await env.runCommand('!reload', { chatId: OWNER_JID, sender: OWNER_JID });
    const text = lastText(env);

    assert.match(text, /neu geladen/i);
  } finally {
    env.cleanup();
  }
});
