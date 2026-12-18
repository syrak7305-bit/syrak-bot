'use strict';

/**
 * ============================================================================
 *  SyrakBot – austauschbare KI-Schnittstelle
 * ============================================================================
 *
 *  Der Bot spricht NICHT direkt mit einem bestimmten Anbieter. Alles läuft
 *  über diese eine Schnittstelle. Dadurch lässt sich der Anbieter wechseln,
 *  ohne eine einzige Command-Datei anzufassen.
 *
 *  Unterstützte Provider (AI_PROVIDER):
 *
 *    openai   – jede OpenAI-kompatible API
 *               (OpenAI, Groq, Together, Mistral, DeepSeek, OpenRouter, …)
 *               benötigt: AI_API_KEY, AI_BASE_URL, AI_MODEL
 *
 *    ollama   – lokal betriebene Modelle (http://127.0.0.1:11434)
 *               benötigt: OLLAMA_BASE_URL, AI_MODEL
 *               kein API-Key nötig, dafür lokale Rechenleistung
 *
 *    none     – KI ist deaktiviert (Standard, wenn kein Key gesetzt ist)
 *
 *  Sicherheit:
 *    - Keys kommen ausschließlich aus Umgebungsvariablen.
 *    - Keys werden nie geloggt (pino redigiert sie zusätzlich).
 *    - Jede Anfrage hat ein Timeout; ein hängender Anbieter blockiert den Bot
 *      nicht.
 */

const DEFAULT_SYSTEM_PROMPT = [
  'Du bist ein freundlicher, hilfsbereiter Assistent in einem WhatsApp-Chat.',
  'Antworte auf Deutsch, sofern die Person nicht ausdrücklich eine andere Sprache verwendet.',
  'Halte dich kurz und verständlich: in Gruppen höchstens 3–4 Sätze, im Privatchat darf es etwas mehr sein.',
  'Verwende einfache Sprache und keine Markdown-Tabellen.',
  'Wenn du etwas nicht weißt, sage es offen, statt zu raten.',
  'Erfinde keine Fakten, keine Links und keine Zahlen.',
].join(' ');

class AiError extends Error {
  /**
   * @param {string} message
   * @param {string} [code]
   */
  constructor(message, code = 'ai_error') {
    super(message);
    this.name = 'AiError';
    this.code = code;
  }
}

/**
 * Baut die Nachrichtenliste für die API.
 *
 * @param {object} params
 * @param {Array<{role:string, content:string}>} [params.history]
 * @param {string} params.prompt
 * @param {string} [params.system]
 * @returns {Array<{role:string, content:string}>}
 */
function buildMessages({ history = [], prompt, system = DEFAULT_SYSTEM_PROMPT }) {
  const messages = [];

  if (system) messages.push({ role: 'system', content: system });

  for (const entry of history) {
    if (!entry || typeof entry.content !== 'string' || !entry.content.trim()) continue;
    const role = entry.role === 'assistant' ? 'assistant' : 'user';
    messages.push({ role, content: entry.content.slice(0, 4000) });
  }

  messages.push({ role: 'user', content: String(prompt || '').slice(0, 8000) });
  return messages;
}

/**
 * Erzeugt die KI-Schnittstelle.
 *
 * @param {{config: object, logger?: object}} options
 * @returns {object}
 */
function createAi(options = {}) {
  const config = options.config || require('../config');
  const logger = options.logger || null;

  const settings = config.ai || {};
  const provider = String(settings.provider || 'none').toLowerCase();

  /**
   * Ist die KI einsatzbereit?
   *
   * @returns {boolean}
   */
  function isConfigured() {
    if (provider === 'none') return false;

    if (provider === 'ollama') {
      return Boolean(settings.baseUrl && settings.model);
    }

    // openai-kompatibel
    return Boolean(settings.apiKey && settings.model && settings.baseUrl);
  }

  /**
   * Beschreibung für !status / !chat.
   *
   * @returns {{provider:string, model:string, configured:boolean, baseUrl:string}}
   */
  function describe() {
    return {
      provider,
      model: settings.model || '',
      configured: isConfigured(),
      baseUrl: settings.baseUrl || '',
    };
  }

  /**
   * Einstellungen für Dashboard / !ai – ohne Secrets.
   *
   * Der API-Key wird niemals zurückgegeben, nur ob einer gesetzt ist.
   *
   * @returns {object}
   */
  function getSettings() {
    return {
      provider,
      model: settings.model || '',
      baseUrl: settings.baseUrl || '',
      configured: isConfigured(),
      hasApiKey: Boolean(settings.apiKey),
      maxTokens: settings.maxTokens || 400,
      temperature: typeof settings.temperature === 'number' ? settings.temperature : 0.7,
      timeoutMs: settings.timeoutMs || 30_000,
      transcribeModel: settings.transcribeModel || '',
      transcriptionConfigured: isTranscriptionConfigured(),
      voiceMaxBytes: settings.voiceMaxBytes || 16 * 1024 * 1024,
    };
  }

  /**
   * Ist die Transkription von Sprachnachrichten möglich?
   *
   * Nur OpenAI-kompatible Anbieter mit `/audio/transcriptions` und
   * konfiguriertem Transkriptionsmodell. Ollama wird bewusst nicht
   * unterstützt, weil es keinen standardisierten Audio-Endpunkt hat.
   *
   * @returns {boolean}
   */
  function isTranscriptionConfigured() {
    if (provider === 'none' || provider === 'ollama') return false;
    return Boolean(settings.apiKey && settings.baseUrl && settings.transcribeModel);
  }

  /**
   * Transkribiert eine Audiodatei über einen OpenAI-kompatiblen
   * `/audio/transcriptions`-Endpunkt.
   *
   * @param {Buffer|{buffer: Buffer, filename?: string, mimeType?: string}} input
   * @param {{language?: string, timeoutMs?: number, filename?: string, mimeType?: string}} [options]
   * @returns {Promise<string>}
   */
  async function transcribe(input, options = {}) {
    if (!isTranscriptionConfigured()) {
      throw new AiError(
        'Die Transkription von Sprachnachrichten ist nicht konfiguriert (AI_TRANSCRIBE_MODEL fehlt).',
        'not_configured',
      );
    }

    const buffer = Buffer.isBuffer(input) ? input : input && input.buffer;
    if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
      throw new AiError('Es wurde keine Audiodatei übergeben.', 'empty_response');
    }

    const filename = options.filename || (input && input.filename) || 'voice.ogg';
    const mimeType = options.mimeType || (input && input.mimeType) || 'audio/ogg';

    const timeoutMs = options.timeoutMs || settings.timeoutMs || 60_000;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    const form = new FormData();
    form.append('file', new Blob([buffer], { type: mimeType }), filename);
    form.append('model', settings.transcribeModel);
    if (options.language) form.append('language', String(options.language));

    try {
      const response = await fetch(`${String(settings.baseUrl).replace(/\/+$/, '')}/audio/transcriptions`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${settings.apiKey}` },
        body: form,
        signal: controller.signal,
      });

      if (!response.ok) {
        const detail = await response.text().catch(() => '');
        if (logger) logger.warn({ status: response.status, provider }, 'Transkription abgelehnt');
        throw new AiError(
          `Die Transkription wurde abgelehnt (HTTP ${response.status}).${
            detail ? ` ${String(detail).slice(0, 160)}` : ''
          }`,
          'http_error',
        );
      }

      const data = await response.json();
      const text = typeof data?.text === 'string' ? data.text.trim() : '';

      if (!text) {
        throw new AiError('Die Transkription hat keinen Text geliefert.', 'empty_response');
      }

      return text;
    } catch (error) {
      if (error instanceof AiError) throw error;

      if (error?.name === 'AbortError') {
        throw new AiError('Die Transkription hat zu lange gebraucht.', 'timeout');
      }

      if (logger) logger.warn({ err: error, provider }, 'Transkription fehlgeschlagen');
      throw new AiError('Der Transkriptionsdienst ist gerade nicht erreichbar.', 'network_error');
    } finally {
      clearTimeout(timer);
    }
  }

  /**
   * Führt eine Anfrage an den konfigurierten Provider aus.
   *
   * @param {Array<{role:string, content:string}>} messages
   * @param {{maxTokens?: number, temperature?: number, timeoutMs?: number}} [requestOptions]
   * @returns {Promise<string>}
   */
  async function complete(messages, requestOptions = {}) {
    if (!isConfigured()) {
      throw new AiError('Es ist keine KI konfiguriert.', 'not_configured');
    }

    const timeoutMs = requestOptions.timeoutMs || settings.timeoutMs || 30_000;
    const maxTokens = requestOptions.maxTokens || settings.maxTokens || 400;
    const temperature =
      typeof requestOptions.temperature === 'number'
        ? requestOptions.temperature
        : settings.temperature ?? 0.7;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    const headers = { 'Content-Type': 'application/json' };
    if (settings.apiKey) headers.Authorization = `Bearer ${settings.apiKey}`;

    const body = {
      model: settings.model,
      messages,
      max_tokens: maxTokens,
      temperature,
      stream: false,
    };

    try {
      const response = await fetch(`${String(settings.baseUrl).replace(/\/+$/, '')}/chat/completions`, {
        method: 'POST',
        headers,
        body: JSON.stringify(body),
        signal: controller.signal,
      });

      if (!response.ok) {
        const detail = await response.text().catch(() => '');
        if (logger) {
          logger.warn(
            { status: response.status, provider },
            'KI-Anfrage abgelehnt',
          );
        }
        throw new AiError(
          `Der KI-Anbieter hat die Anfrage abgelehnt (HTTP ${response.status}).${
            detail ? ` ${String(detail).slice(0, 160)}` : ''
          }`,
          'http_error',
        );
      }

      const data = await response.json();
      const content = data?.choices?.[0]?.message?.content;

      if (typeof content !== 'string' || !content.trim()) {
        throw new AiError('Der KI-Anbieter hat keine Antwort geliefert.', 'empty_response');
      }

      return content.trim();
    } catch (error) {
      if (error instanceof AiError) throw error;

      if (error?.name === 'AbortError') {
        throw new AiError('Die KI hat zu lange gebraucht. Bitte versuche es erneut.', 'timeout');
      }

      if (logger) logger.warn({ err: error, provider }, 'KI-Anfrage fehlgeschlagen');
      throw new AiError('Die KI ist gerade nicht erreichbar.', 'network_error');
    } finally {
      clearTimeout(timer);
    }
  }

  /**
   * Einfache Frage ohne Verlauf.
   *
   * @param {string} prompt
   * @param {object} [requestOptions]
   * @returns {Promise<string>}
   */
  async function ask(prompt, requestOptions = {}) {
    const messages = buildMessages({
      prompt,
      system: requestOptions.system || DEFAULT_SYSTEM_PROMPT,
    });
    return complete(messages, requestOptions);
  }

  /**
   * Chat mit Verlauf.
   *
   * @param {string} prompt
   * @param {{history?: Array<{role:string,content:string}>, system?: string}} [chatOptions]
   * @param {object} [requestOptions]
   * @returns {Promise<string>}
   */
  async function chat(prompt, chatOptions = {}, requestOptions = {}) {
    const messages = buildMessages({
      history: chatOptions.history || [],
      prompt,
      system: chatOptions.system || DEFAULT_SYSTEM_PROMPT,
    });
    return complete(messages, requestOptions);
  }

  /**
   * Baut die Nutzer-Nachricht für den Chat-Modus zusammen.
   *
   * @param {string} text
   * @param {{senderName?: string, isGroup?: boolean, groupName?: string}} [context]
   * @returns {string}
   */
  function userMessage(text, context = {}) {
    const parts = [];
    if (context.isGroup) {
      parts.push(`[Gruppe: ${context.groupName || 'unbekannt'}]`);
    }
    if (context.senderName) {
      parts.push(`[Von: ${context.senderName}]`);
    }
    parts.push(String(text || '').trim());
    return parts.join(' ');
  }

  return {
    provider,
    isConfigured,
    describe,
    getSettings,
    isTranscriptionConfigured,
    transcribe,
    complete,
    ask,
    chat,
    userMessage,
    DEFAULT_SYSTEM_PROMPT,
    AiError,
  };
}

module.exports = { createAi, buildMessages, AiError, DEFAULT_SYSTEM_PROMPT };
