'use strict';

/**
 * ============================================================================
 *  Tests: Syrak Intelligence (SyrakBot 5.0)
 * ============================================================================
 *
 *  Prüft die lokale Intelligence-Schicht ohne KI:
 *    - Ähnlichkeitsmaße und Befehlsvorschläge
 *    - Hinweis bei unbekannten Befehlen
 *    - Systemdiagnose und Nutzungsanalyse
 *    - Chat-Präferenzen
 *    - Lokale Regelantworten
 *    - AI-Status ohne AI_API_KEY
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { Store } = require('../lib/store');
const {
  createIntelligence,
  levenshtein,
  similarity,
  normalize,
} = require('../lib/intelligence');

function fakeCommands() {
  const map = new Map();
  map.set('ping', { name: 'ping', aliases: ['p'], description: 'Antwortet mit Pong.', category: 'Allgemein' });
  map.set('help', { name: 'help', aliases: ['hilfe'], description: 'Zeigt alle Befehle.', category: 'Allgemein' });
  map.set('play', { name: 'play', aliases: ['spielen'], description: 'Spielt Musik ab.', category: 'Musik' });
  map.set('poll', { name: 'poll', aliases: [], description: 'Startet eine Umfrage.', category: 'Gruppe' });
  return map;
}

function makeIntelligence(options = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'syrak-intel-'));
  const store = new Store(path.join(dir, 'state.json'), { saveDelayMs: 0 });
  store.load();

  const intelligence = createIntelligence({
    config: { prefix: '!', botName: 'SyrakBot', timeZone: 'Europe/Berlin', ai: { provider: 'none' } },
    logger: null,
    store,
    ai: null,
    getCommands: fakeCommands,
    telemetry: null,
    getStats: () => ({ messages: 10, commands: 5, errors: 1, byCommand: { ping: 3, help: 2 } }),
    getModules: () => null,
    getDashboard: () => null,
    ...options,
  });

  return {
    dir,
    store,
    intelligence,
    close() {
      store.close();
      fs.rmSync(dir, { recursive: true, force: true });
    },
  };
}

/* -------------------------------------------------------------------------- */
/*  Ähnlichkeit                                                               */
/* -------------------------------------------------------------------------- */

test('levenshtein berechnet Editierabstand', () => {
  assert.equal(levenshtein('ping', 'ping'), 0);
  assert.equal(levenshtein('ping', 'pong'), 1);
  assert.equal(levenshtein('', 'abc'), 3);
});

test('similarity liefert Werte zwischen 0 und 1', () => {
  assert.equal(similarity('ping', 'ping'), 1);
  const partial = similarity('pin', 'ping');
  assert.ok(partial > 0 && partial < 1);
  assert.equal(similarity('', ''), 1);
  assert.equal(similarity('abc', ''), 0);
});

test('normalize entfernt Sonderzeichen und schreibt klein', () => {
  assert.equal(normalize('  HALLO-Welt! '), 'hallo welt');
});

/* -------------------------------------------------------------------------- */
/*  Vorschläge                                                                */
/* -------------------------------------------------------------------------- */

test('suggest findet ähnliche Befehle', () => {
  const h = makeIntelligence();
  try {
    const suggestions = h.intelligence.suggest('pign');
    assert.ok(suggestions.length > 0);
    assert.equal(suggestions[0].name, 'ping');
  } finally {
    h.close();
  }
});

test('suggest nutzt ohne Eingabe die Nutzungsstatistik', () => {
  const h = makeIntelligence();
  try {
    const suggestions = h.intelligence.suggest('');
    assert.ok(suggestions.length > 0);
    assert.equal(suggestions[0].name, 'ping');
  } finally {
    h.close();
  }
});

test('unknownCommandText nennt Vorschläge und Help-Hinweis', () => {
  const h = makeIntelligence();
  try {
    const text = h.intelligence.unknownCommandText('pign');
    assert.match(text, /Unbekannter Befehl/);
    assert.match(text, /!ping/);
    assert.match(text, /!help/);
  } finally {
    h.close();
  }
});

test('unknownCommandText ohne Vorschläge enthält Help-Hinweis', () => {
  const h = makeIntelligence();
  try {
    const text = h.intelligence.unknownCommandText('zzzzqqqqxxxx');
    assert.match(text, /Unbekannter Befehl/);
    assert.match(text, /!help/);
  } finally {
    h.close();
  }
});

/* -------------------------------------------------------------------------- */
/*  Diagnose & Analyse                                                        */
/* -------------------------------------------------------------------------- */

test('diagnose liefert Checks und ein Gesamtergebnis', () => {
  const h = makeIntelligence();
  try {
    const result = h.intelligence.diagnose();
    assert.ok(Array.isArray(result.checks));
    assert.ok(result.checks.length >= 3);
    assert.equal(typeof result.ok, 'boolean');
    const aiCheck = result.checks.find((c) => c.name === 'AI-Core');
    assert.ok(aiCheck);
    assert.match(aiCheck.detail, /nicht konfiguriert/);
  } finally {
    h.close();
  }
});

test('formatDiagnose erzeugt lesbaren Text', () => {
  const h = makeIntelligence();
  try {
    const text = h.intelligence.formatDiagnose();
    assert.match(text, /Diagnose/i);
  } finally {
    h.close();
  }
});

test('insights berechnet Nutzungsdaten', () => {
  const h = makeIntelligence();
  try {
    const data = h.intelligence.insights();
    assert.equal(data.messages, 10);
    assert.equal(data.commands, 5);
    assert.equal(data.errors, 1);
    assert.equal(data.topCommands[0].name, 'ping');
    assert.ok(data.unusedCommands.includes('play'));
    assert.ok(data.successRate > 0 && data.successRate <= 1);
  } finally {
    h.close();
  }
});

test('formatInsights erzeugt lesbaren Text', () => {
  const h = makeIntelligence();
  try {
    const text = h.intelligence.formatInsights();
    assert.match(text, /Nutzungsanalyse/);
    assert.match(text, /!ping/);
  } finally {
    h.close();
  }
});

/* -------------------------------------------------------------------------- */
/*  Präferenzen & lokale Antworten                                            */
/* -------------------------------------------------------------------------- */

test('Präferenzen werden pro Chat gespeichert', () => {
  const h = makeIntelligence();
  try {
    const chatId = '120363000000000001@g.us';
    const defaults = h.intelligence.getPreferences(chatId);
    assert.equal(typeof defaults.suggestions, 'boolean');

    h.intelligence.setPreferences(chatId, { suggestions: false });
    const updated = h.intelligence.getPreferences(chatId);
    assert.equal(updated.suggestions, false);
  } finally {
    h.close();
  }
});

test('localAnswer beantwortet einfache Fragen ohne KI', () => {
  const h = makeIntelligence();
  try {
    const greeting = h.intelligence.localAnswer('Hallo');
    assert.match(greeting, /Hallo/i);

    const thanks = h.intelligence.localAnswer('Danke!');
    assert.match(thanks, /gern/i);

    const unknown = h.intelligence.localAnswer('Wie ist die Farbe des Himmels auf Mars?');
    assert.equal(unknown, null);
  } finally {
    h.close();
  }
});

test('aiStatus meldet Betrieb ohne AI_API_KEY', () => {
  const h = makeIntelligence();
  try {
    const status = h.intelligence.aiStatus();
    assert.equal(status.configured, false);
    assert.equal(status.features.localIntelligence, true);
    assert.match(status.note, /ohne KI/i);

    const text = h.intelligence.formatAiStatus();
    assert.match(text, /nicht konfiguriert/);
  } finally {
    h.close();
  }
});
