'use strict';

/**
 * ============================================================================
 *  Tests: Syrak AI Core (SyrakBot 4.0)
 * ============================================================================
 *
 *  Prüft die Erweiterungen der KI-Schnittstelle:
 *    - getSettings() ohne Secrets
 *    - isTranscriptionConfigured() für alle Provider
 *    - transcribe() gegen einen gemockten OpenAI-kompatiblen Endpunkt
 *    - ehrliche Fehler (not_configured, http_error, empty_response)
 *    - lib/voice.js: Metadaten, Download-Limit, Fehlerübersetzung
 */

const test = require('node:test');
const assert = require('node:assert/strict');

const { createAi, AiError } = require('../lib/ai');
const { createVoice, extensionForMime, toNumber } = require('../lib/voice');

/* -------------------------------------------------------------------------- */
/*  Hilfsfunktionen                                                           */
/* -------------------------------------------------------------------------- */

function aiConfig(overrides = {}) {
  return {
    ai: {
      provider: 'openai',
      apiKey: 'sk-test-secret-key',
      baseUrl: 'https://api.example.test/v1',
      model: 'test-model',
      maxTokens: 400,
      temperature: 0.7,
      timeoutMs: 5000,
      transcribeModel: 'whisper-1',
      voiceMaxBytes: 1024 * 1024,
      ...overrides,
    },
  };
}

function withFetch(handler, fn) {
  const original = global.fetch;
  global.fetch = handler;
  return Promise.resolve()
    .then(fn)
    .finally(() => {
      global.fetch = original;
    });
}

/* -------------------------------------------------------------------------- */
/*  Einstellungen                                                             */
/* -------------------------------------------------------------------------- */

test('getSettings liefert Konfiguration ohne API-Key', () => {
  const ai = createAi({ config: aiConfig() });
  const settings = ai.getSettings();

  assert.equal(settings.provider, 'openai');
  assert.equal(settings.model, 'test-model');
  assert.equal(settings.configured, true);
  assert.equal(settings.hasApiKey, true);
  assert.equal(settings.transcribeModel, 'whisper-1');
  assert.equal(settings.transcriptionConfigured, true);
  assert.equal(JSON.stringify(settings).includes('sk-test-secret-key'), false);
  assert.equal('apiKey' in settings, false);
});

test('isTranscriptionConfigured ist bei none, ollama und fehlendem Modell false', () => {
  assert.equal(createAi({ config: aiConfig({ provider: 'none' }) }).isTranscriptionConfigured(), false);
  assert.equal(createAi({ config: aiConfig({ provider: 'ollama' }) }).isTranscriptionConfigured(), false);
  assert.equal(createAi({ config: aiConfig({ transcribeModel: '' }) }).isTranscriptionConfigured(), false);
  assert.equal(createAi({ config: aiConfig({ apiKey: '' }) }).isTranscriptionConfigured(), false);
  assert.equal(createAi({ config: aiConfig() }).isTranscriptionConfigured(), true);
});

/* -------------------------------------------------------------------------- */
/*  Transkription                                                             */
/* -------------------------------------------------------------------------- */

test('transcribe wirft not_configured ohne Transkriptionsmodell', async () => {
  const ai = createAi({ config: aiConfig({ transcribeModel: '' }) });

  await assert.rejects(
    () => ai.transcribe(Buffer.from('audio')),
    (error) => error instanceof AiError && error.code === 'not_configured',
  );
});

test('transcribe sendet FormData an /audio/transcriptions und liefert Text', async () => {
  const ai = createAi({ config: aiConfig() });
  let captured = null;

  await withFetch(
    async (url, options) => {
      captured = { url, options };
      return {
        ok: true,
        json: async () => ({ text: '  Hallo aus der Sprachnachricht  ' }),
      };
    },
    async () => {
      const text = await ai.transcribe(Buffer.from('fake-audio'), { filename: 'voice.ogg', mimeType: 'audio/ogg' });
      assert.equal(text, 'Hallo aus der Sprachnachricht');
    },
  );

  assert.equal(captured.url, 'https://api.example.test/v1/audio/transcriptions');
  assert.equal(captured.options.method, 'POST');
  assert.equal(captured.options.headers.Authorization, 'Bearer sk-test-secret-key');
  assert.ok(captured.options.body instanceof FormData);
  assert.equal(captured.options.body.get('model'), 'whisper-1');
  assert.ok(captured.options.body.get('file'));
});

test('transcribe übersetzt HTTP-Fehler in AiError http_error', async () => {
  const ai = createAi({ config: aiConfig() });

  await withFetch(
    async () => ({ ok: false, status: 401, text: async () => 'Unauthorized' }),
    async () => {
      await assert.rejects(
        () => ai.transcribe(Buffer.from('audio')),
        (error) => error instanceof AiError && error.code === 'http_error' && error.message.includes('401'),
      );
    },
  );
});

test('transcribe wirft empty_response bei leerer Antwort', async () => {
  const ai = createAi({ config: aiConfig() });

  await withFetch(
    async () => ({ ok: true, json: async () => ({ text: '   ' }) }),
    async () => {
      await assert.rejects(
        () => ai.transcribe(Buffer.from('audio')),
        (error) => error instanceof AiError && error.code === 'empty_response',
      );
    },
  );
});

/* -------------------------------------------------------------------------- */
/*  Voice-Modul                                                               */
/* -------------------------------------------------------------------------- */

test('extensionForMime und toNumber funktionieren', () => {
  assert.equal(extensionForMime('audio/ogg; codecs=opus'), 'ogg');
  assert.equal(extensionForMime('audio/mpeg'), 'mp3');
  assert.equal(extensionForMime('audio/mp4'), 'm4a');
  assert.equal(extensionForMime('audio/wav'), 'wav');
  assert.equal(extensionForMime('application/octet-stream'), 'ogg');
  assert.equal(toNumber(123), 123);
  assert.equal(toNumber('456'), 456);
  assert.equal(toNumber({ toNumber: () => 789 }), 789);
  assert.equal(toNumber({ low: 42 }), 42);
  assert.equal(toNumber(null), null);
});

test('getAudioInfo liest Metadaten einer Sprachnachricht', () => {
  const voice = createVoice({ config: aiConfig() });
  const info = voice.getAudioInfo({
    audioMessage: { mimetype: 'audio/ogg; codecs=opus', seconds: 7, ptt: true, fileLength: 1234 },
  });

  assert.deepEqual(info, {
    mimetype: 'audio/ogg; codecs=opus',
    seconds: 7,
    ptt: true,
    fileLength: 1234,
  });
  assert.equal(voice.getAudioInfo({ conversation: 'Hallo' }), null);
});

test('transcribeMessage nutzt Downloader und KI und liefert Text', async () => {
  const calls = [];
  const voice = createVoice({
    config: aiConfig(),
    downloadMediaMessage: async () => Buffer.from('audio-bytes'),
    ai: {
      isTranscriptionConfigured: () => true,
      transcribe: async (input, options) => {
        calls.push({ input, options });
        return 'Transkribierter Text';
      },
    },
  });

  const result = await voice.transcribeMessage(
    { key: { id: '1' } },
    { audioMessage: { mimetype: 'audio/ogg', seconds: 3, ptt: true } },
  );

  assert.equal(result.ok, true);
  assert.equal(result.text, 'Transkribierter Text');
  assert.equal(calls.length, 1);
  assert.equal(calls[0].input.filename, 'voice.ogg');
  assert.equal(calls[0].input.mimeType, 'audio/ogg');
});

test('transcribeMessage meldet not_configured ehrlich', async () => {
  const voice = createVoice({
    config: aiConfig({ transcribeModel: '' }),
    ai: createAi({ config: aiConfig({ transcribeModel: '' }) }),
    downloadMediaMessage: async () => Buffer.from('audio'),
  });

  const result = await voice.transcribeMessage(
    { key: { id: '1' } },
    { audioMessage: { mimetype: 'audio/ogg' } },
  );

  assert.equal(result.ok, false);
  assert.equal(result.code, 'not_configured');
});

test('transcribeMessage lehnt zu große Dateien anhand der Metadaten ab', async () => {
  let downloaded = false;
  const voice = createVoice({
    config: aiConfig({ voiceMaxBytes: 1000 }),
    ai: { isTranscriptionConfigured: () => true, transcribe: async () => 'x' },
    downloadMediaMessage: async () => {
      downloaded = true;
      return Buffer.from('audio');
    },
  });

  const result = await voice.transcribeMessage(
    { key: { id: '1' } },
    { audioMessage: { mimetype: 'audio/ogg', fileLength: 5000 } },
  );

  assert.equal(result.ok, false);
  assert.equal(result.code, 'too_large');
  assert.equal(downloaded, false);
});

test('transcribeMessage lehnt zu große Buffer ab', async () => {
  const voice = createVoice({
    config: aiConfig({ voiceMaxBytes: 10 }),
    ai: { isTranscriptionConfigured: () => true, transcribe: async () => 'x' },
    downloadMediaMessage: async () => Buffer.alloc(50),
  });

  const result = await voice.transcribeMessage(
    { key: { id: '1' } },
    { audioMessage: { mimetype: 'audio/ogg' } },
  );

  assert.equal(result.ok, false);
  assert.equal(result.code, 'too_large');
});

test('transcribeMessage übersetzt Downloadfehler', async () => {
  const voice = createVoice({
    config: aiConfig(),
    ai: { isTranscriptionConfigured: () => true, transcribe: async () => 'x' },
    downloadMediaMessage: async () => {
      throw new Error('Kabel kaputt');
    },
  });

  const result = await voice.transcribeMessage(
    { key: { id: '1' } },
    { audioMessage: { mimetype: 'audio/ogg' } },
  );

  assert.equal(result.ok, false);
  assert.equal(result.code, 'download_failed');
});

test('transcribeMessage gibt Providerfehler weiter', async () => {
  const voice = createVoice({
    config: aiConfig(),
    ai: {
      isTranscriptionConfigured: () => true,
      transcribe: async () => {
        throw new AiError('Anbieter down', 'network_error');
      },
    },
    downloadMediaMessage: async () => Buffer.from('audio'),
  });

  const result = await voice.transcribeMessage(
    { key: { id: '1' } },
    { audioMessage: { mimetype: 'audio/ogg' } },
  );

  assert.equal(result.ok, false);
  assert.equal(result.code, 'network_error');
  assert.equal(result.error, 'Anbieter down');
});

test('transcribeMessage meldet no_audio bei Nicht-Audio', async () => {
  const voice = createVoice({ config: aiConfig() });
  const result = await voice.transcribeMessage({ key: { id: '1' } }, { conversation: 'Hi' });
  assert.equal(result.ok, false);
  assert.equal(result.code, 'no_audio');
});
