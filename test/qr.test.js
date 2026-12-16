'use strict';

/**
 * ============================================================================
 *  Tests: QR-Code-Ausgabe
 * ============================================================================
 *
 *  Hintergrund: `qrcode-terminal` war als Dependency deklariert, wurde aber
 *  nie importiert. Zusammen mit einem leeren `onQr`-Callback in index.js
 *  führte das dazu, dass der Bot bei „Socket erstellt – warte auf
 *  Verbindung/QR-Code …“ stehen blieb, ohne je einen QR-Code zu zeigen.
 *
 *  Diese Tests prüfen das Rendering ohne echtes Terminal: die Ausgabe wird
 *  über einen Fake-Stream abgefangen.
 */

const test = require('node:test');
const assert = require('node:assert/strict');

const { renderQr, isAvailable, getLoadError } = require('../lib/qr');

/**
 * Erzeugt einen Fake-Ausgabestream.
 *
 * @returns {{chunks: string[], stream: {write: Function}}}
 */
function createFakeOutput() {
  const chunks = [];
  return {
    chunks,
    stream: {
      write(chunk) {
        chunks.push(String(chunk));
        return true;
      },
    },
  };
}

test('qrcode-terminal ist installiert und ladbar', () => {
  assert.equal(isAvailable(), true, `Nicht ladbar: ${getLoadError()}`);
  assert.equal(getLoadError(), null);
});

test('renderQr zeichnet einen gültigen QR-Code', () => {
  const { chunks, stream } = createFakeOutput();

  const result = renderQr('2@abc123def456,secretkey,refkey', { output: stream });

  assert.equal(result, true, 'Es wurde nichts gezeichnet');
  assert.equal(chunks.length, 1);
  assert.ok(chunks[0].length > 100, 'Die Ausgabe ist zu kurz für einen QR-Code');
});

test('renderQr gibt bei leerem Inhalt nichts aus', () => {
  const { chunks, stream } = createFakeOutput();

  assert.equal(renderQr('', { output: stream }), false);
  assert.equal(renderQr(null, { output: stream }), false);
  assert.equal(renderQr(undefined, { output: stream }), false);
  assert.equal(chunks.length, 0);
});

test('renderQr bricht bei einem kaputten Ziel-Stream nicht ab', () => {
  const broken = {
    write() {
      throw new Error('Stream kaputt');
    },
  };

  assert.doesNotThrow(() => {
    renderQr('2@abc123', { output: broken });
  });
});

test('renderQr ist mehrfach hintereinander aufrufbar', () => {
  const { chunks, stream } = createFakeOutput();

  assert.equal(renderQr('2@erster', { output: stream }), true);
  assert.equal(renderQr('2@zweiter', { output: stream }), true);

  assert.equal(chunks.length, 2);
});
