'use strict';

/**
 * ============================================================================
 *  Tests: Session-Archivierung
 * ============================================================================
 *
 *  Anforderung: Eine WhatsApp-Session darf niemals stillschweigend gelöscht
 *  werden. Bei loggedOut/badSession wird sie umbenannt, damit ein neuer
 *  QR-Code erzeugt werden kann und die alten Dateien erhalten bleiben.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { archiveSession, buildArchivePath } = require('../lib/session');

/**
 * Legt einen temporären Session-Ordner mit Beispieldateien an.
 *
 * @returns {string}
 */
function createTempSession() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'syrak-session-'));
  const session = path.join(dir, 'auth_info');
  fs.mkdirSync(session);
  fs.writeFileSync(path.join(session, 'creds.json'), '{"me":{"id":"test"}}');
  return session;
}

test('buildArchivePath erzeugt einen lesbaren Zeitstempel', () => {
  const result = buildArchivePath('auth_info', new Date('2026-12-16T23:36:20.000Z'));

  assert.equal(result, 'auth_info.invalid-2026-12-16_23-36-20');
});

test('archiveSession benennt den Ordner um, statt ihn zu löschen', async () => {
  const session = createTempSession();

  const result = await archiveSession(session);

  assert.equal(result.archived, true);
  assert.equal(fs.existsSync(session), false, 'Der Originalordner existiert noch');
  assert.equal(fs.existsSync(result.target), true, 'Der Archivordner fehlt');
});

test('archiveSession erhält den Inhalt der Session', async () => {
  const session = createTempSession();

  const result = await archiveSession(session);

  const creds = path.join(result.target, 'creds.json');
  assert.equal(fs.existsSync(creds), true, 'creds.json ging verloren');
  assert.match(fs.readFileSync(creds, 'utf8'), /"me"/);
});

test('archiveSession meldet einen fehlenden Ordner, ohne zu werfen', async () => {
  const result = await archiveSession(path.join(os.tmpdir(), 'gibt-es-nicht-xyz'));

  assert.equal(result.archived, false);
  assert.equal(result.reason, 'missing');
});

test('archiveSession ohne Pfad wirft nicht', async () => {
  const result = await archiveSession('');

  assert.equal(result.archived, false);
  assert.equal(result.reason, 'no_dir');
});

test('archiveSession kollidiert nicht bei gleichem Zeitstempel', async () => {
  const session = createTempSession();
  const now = new Date('2026-12-16T23:36:20.000Z');

  const first = await archiveSession(session, { now });
  assert.equal(first.archived, true);

  // Denselben Ordner erneut anlegen und mit identischem Zeitstempel archivieren.
  fs.mkdirSync(session);
  const second = await archiveSession(session, { now });

  assert.equal(second.archived, true);
  assert.notEqual(second.target, first.target, 'Beide Archive haben denselben Namen');
  assert.equal(fs.existsSync(first.target), true, 'Das erste Archiv wurde überschrieben');
});
