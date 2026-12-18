'use strict';

/**
 * ============================================================================
 *  SyrakBot 4.0 – Sprachnachrichten (Voice)
 * ============================================================================
 *
 *  Lädt eine WhatsApp-Sprachnachricht herunter und transkribiert sie über die
 *  KI-Schnittstelle (`ai.transcribe`). Die Transkription ist optional: Ist
 *  kein Transkriptionsmodell konfiguriert, liefert dieses Modul einen
 *  ehrlichen Fehler statt einer erfundenen Antwort.
 *
 *  Sicherheit / Stabilität:
 *    - Größenlimit aus `config.ai.voiceMaxBytes` (Standard 16 MB), geprüft
 *      sowohl anhand der Metadaten als auch am tatsächlichen Buffer.
 *    - Downloadfehler, Timeouts und Providerfehler werden in ein
 *      `{ok:false, code, error}`-Ergebnis übersetzt – der Handler bricht nie.
 *    - Baileys wird erst bei Bedarf geladen, damit Tests ohne WhatsApp-
 *      Verbindung nicht unnötig belastet werden.
 */

const path = require('node:path');

/** Standard-Größenlimit, falls die Konfiguration keins liefert */
const DEFAULT_MAX_BYTES = 16 * 1024 * 1024;

/**
 * Ermittelt Dateiendung aus dem MIME-Typ.
 *
 * @param {string} mimetype
 * @returns {string}
 */
function extensionForMime(mimetype) {
  const value = String(mimetype || '').toLowerCase();

  if (value.includes('ogg') || value.includes('opus')) return 'ogg';
  if (value.includes('mpeg') || value.includes('mp3')) return 'mp3';
  if (value.includes('mp4') || value.includes('m4a') || value.includes('aac')) return 'm4a';
  if (value.includes('wav')) return 'wav';
  if (value.includes('webm')) return 'webm';
  if (value.includes('flac')) return 'flac';
  return 'ogg';
}

/**
 * Wandelt einen möglichen Long-/String-Wert in eine Zahl um.
 *
 * @param {any} value
 * @returns {number|null}
 */
function toNumber(value) {
  if (value === null || value === undefined) return null;

  if (typeof value === 'number') return Number.isFinite(value) ? value : null;

  if (typeof value === 'object') {
    // Baileys/Long-Objekte haben oft toNumber() oder low/high
    if (typeof value.toNumber === 'function') {
      try {
        const result = value.toNumber();
        return Number.isFinite(result) ? result : null;
      } catch {
        return null;
      }
    }
    if (typeof value.low === 'number') return value.low;
  }

  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

/**
 * Erzeugt die Voice-Schnittstelle.
 *
 * @param {{config?: object, logger?: object, ai?: object,
 *          downloadMediaMessage?: Function, maxBytes?: number}} [options]
 * @returns {object}
 */
function createVoice(options = {}) {
  const config = options.config || {};
  const logger = options.logger || null;
  const ai = options.ai || null;
  const maxBytes =
    Number.isFinite(options.maxBytes) && options.maxBytes > 0
      ? options.maxBytes
      : toNumber(config.ai && config.ai.voiceMaxBytes) || DEFAULT_MAX_BYTES;

  /**
   * Lädt Baileys nur, wenn wirklich heruntergeladen werden muss.
   *
   * @returns {Function}
   */
  function resolveDownloader() {
    if (typeof options.downloadMediaMessage === 'function') return options.downloadMediaMessage;
    const { downloadMediaMessage } = require('@whiskeysockets/baileys');
    return downloadMediaMessage;
  }

  /**
   * Ist die Transkription grundsätzlich einsatzbereit?
   *
   * @returns {boolean}
   */
  function isSupported() {
    return Boolean(
      ai &&
        typeof ai.isTranscriptionConfigured === 'function' &&
        ai.isTranscriptionConfigured() &&
        typeof ai.transcribe === 'function',
    );
  }

  /**
   * Liest die Audio-Metadaten aus dem entpackten Nachrichteninhalt.
   *
   * @param {object} content
   * @returns {{mimetype:string, seconds:number|null, ptt:boolean, fileLength:number|null}|null}
   */
  function getAudioInfo(content) {
    const audio = content && content.audioMessage;
    if (!audio || typeof audio !== 'object') return null;

    return {
      mimetype: audio.mimetype || 'audio/ogg',
      seconds: toNumber(audio.seconds),
      ptt: Boolean(audio.ptt),
      fileLength: toNumber(audio.fileLength),
    };
  }

  /**
   * Lädt eine Sprachnachricht als Buffer herunter (mit Größenlimit).
   *
   * @param {object} msg Vollständige WhatsApp-Nachricht
   * @returns {Promise<{ok: true, buffer: Buffer} | {ok: false, code: string, error: string}>}
   */
  async function download(msg) {
    let buffer;

    try {
      const downloadMediaMessage = resolveDownloader();
      buffer = await downloadMediaMessage(msg, 'buffer', {}, { logger: logger || undefined });
    } catch (error) {
      if (logger && typeof logger.debug === 'function') {
        logger.debug({ err: error }, 'Sprachnachricht konnte nicht geladen werden');
      }
      return {
        ok: false,
        code: 'download_failed',
        error: 'Die Sprachnachricht konnte nicht geladen werden.',
      };
    }

    if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
      return {
        ok: false,
        code: 'download_failed',
        error: 'Die Sprachnachricht war leer oder konnte nicht geladen werden.',
      };
    }

    if (buffer.length > maxBytes) {
      return {
        ok: false,
        code: 'too_large',
        error: `Die Sprachnachricht ist zu groß (maximal ${Math.round(maxBytes / (1024 * 1024))} MB).`,
      };
    }

    return { ok: true, buffer };
  }

  /**
   * Transkribiert eine Sprachnachricht.
   *
   * @param {object} msg Vollständige WhatsApp-Nachricht
   * @param {object} content Entpackter Nachrichteninhalt (mit audioMessage)
   * @param {{timeoutMs?: number, language?: string}} [transcribeOptions]
   * @returns {Promise<{ok: boolean, text?: string, code?: string, error?: string,
   *                    info?: object, durationMs?: number}>}
   */
  async function transcribeMessage(msg, content, transcribeOptions = {}) {
    const info = getAudioInfo(content);

    if (!info) {
      return { ok: false, code: 'no_audio', error: 'Das ist keine Sprachnachricht.' };
    }

    if (!isSupported()) {
      return {
        ok: false,
        code: 'not_configured',
        error: 'Die Transkription von Sprachnachrichten ist nicht konfiguriert.',
      };
    }

    if (info.fileLength && info.fileLength > maxBytes) {
      return {
        ok: false,
        code: 'too_large',
        error: `Die Sprachnachricht ist zu groß (maximal ${Math.round(maxBytes / (1024 * 1024))} MB).`,
      };
    }

    const startedAt = Date.now();
    const downloadResult = await download(msg);
    if (!downloadResult.ok) return downloadResult;

    const extension = extensionForMime(info.mimetype);

    try {
      const text = await ai.transcribe(
        {
          buffer: downloadResult.buffer,
          filename: `voice.${extension}`,
          mimeType: info.mimetype,
        },
        {
          timeoutMs: transcribeOptions.timeoutMs,
          language: transcribeOptions.language,
        },
      );

      return {
        ok: true,
        text,
        info,
        durationMs: Date.now() - startedAt,
      };
    } catch (error) {
      const code = error && error.code ? error.code : 'transcribe_failed';
      const message =
        error && error.message ? error.message : 'Die Sprachnachricht konnte nicht transkribiert werden.';

      if (logger && typeof logger.warn === 'function') {
        logger.warn({ err: error, code }, 'Transkription fehlgeschlagen');
      }

      return { ok: false, code, error: message, info, durationMs: Date.now() - startedAt };
    }
  }

  return {
    isSupported,
    getAudioInfo,
    download,
    transcribeMessage,
    maxBytes,
  };
}

module.exports = {
  createVoice,
  extensionForMime,
  toNumber,
  DEFAULT_MAX_BYTES,
};
