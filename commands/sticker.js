'use strict';

/**
 * !sticker – wandelt ein Bild (oder ein kurzes GIF/Video) in einen Sticker um.
 *
 * Unterstützt:
 *   - Bilder (JPG/PNG/WebP)  -> sharp
 *   - GIFs / kurze Videos    -> ffmpeg (optional, falls installiert)
 *
 * Nutzung:
 *   - Bild mit Caption "!sticker" senden
 *   - oder auf ein Bild antworten mit "!sticker"
 */

const { spawn } = require('child_process');

/**
 * `sharp` wird erst beim ersten Sticker geladen.
 *
 * Grund: Fehlt das native Modul (z. B. weil die Installation auf einem
 * Chromebook-Container unvollständig war), würde ein `require('sharp')` am
 * Dateianfang den kompletten Befehl unbrauchbar machen – er würde beim Laden
 * der Registry scheitern und der Bot meldete nur 31 statt 32 Befehle.
 * Jetzt lädt der Befehl immer und erklärt bei Bedarf, was fehlt.
 */
let sharpModule = null;
let sharpLoadError = null;

function loadSharp() {
  if (sharpModule) return sharpModule;
  if (sharpLoadError) throw sharpLoadError;

  try {
    // eslint-disable-next-line global-require
    sharpModule = require('sharp');
    return sharpModule;
  } catch (error) {
    sharpLoadError = error;
    throw error;
  }
}

const SUPPORTED_TYPES = ['imageMessage', 'videoMessage', 'documentMessage'];

/** Einmalige Prüfung, ob ffmpeg im PATH liegt */
let ffmpegPromise = null;

/**
 * @returns {Promise<boolean>}
 */
function hasFfmpeg() {
  if (!ffmpegPromise) {
    ffmpegPromise = new Promise((resolve) => {
      let settled = false;
      const finish = (value) => {
        if (!settled) {
          settled = true;
          resolve(value);
        }
      };

      try {
        const child = spawn('ffmpeg', ['-version'], { stdio: 'ignore' });
        child.on('error', () => finish(false));
        child.on('close', (code) => finish(code === 0));
        setTimeout(() => finish(false), 3000).unref?.();
      } catch {
        finish(false);
      }
    });
  }
  return ffmpegPromise;
}

/**
 * Bild -> WebP-Sticker.
 * @param {Buffer} buffer
 * @param {{size:number, quality:number}} options
 * @returns {Promise<Buffer>}
 */
async function imageToWebp(buffer, options) {
  const sharp = loadSharp();

  return sharp(buffer, { animated: true, failOn: 'none' })
    .resize({
      width: options.size,
      height: options.size,
      fit: 'inside',
      withoutEnlargement: true,
    })
    .webp({ quality: options.quality, effort: 4 })
    .toBuffer();
}

/**
 * Video/GIF -> animierter WebP-Sticker (benötigt ffmpeg).
 * @param {Buffer} buffer
 * @param {{size:number, quality:number}} options
 * @returns {Promise<Buffer>}
 */
function videoToWebp(buffer, options) {
  return new Promise((resolve, reject) => {
    const args = [
      '-hide_banner',
      '-loglevel', 'error',
      '-i', 'pipe:0',
      '-t', '6',
      '-vf', `scale=${options.size}:${options.size}:force_original_aspect_ratio=decrease,fps=12`,
      '-loop', '0',
      '-an',
      '-c:v', 'libwebp',
      '-quality', String(options.quality),
      '-compression_level', '4',
      '-f', 'webp',
      'pipe:1',
    ];

    let child;
    try {
      child = spawn('ffmpeg', args);
    } catch (error) {
      reject(error);
      return;
    }

    const chunks = [];
    const errors = [];

    child.stdout.on('data', (chunk) => chunks.push(chunk));
    child.stderr.on('data', (chunk) => errors.push(chunk));
    child.on('error', reject);
    child.on('close', (code) => {
      if (code === 0 && chunks.length > 0) {
        resolve(Buffer.concat(chunks));
      } else {
        const detail = Buffer.concat(errors).toString('utf8').trim().slice(0, 300);
        reject(new Error(detail || `ffmpeg wurde mit Code ${code} beendet.`));
      }
    });

    child.stdin.on('error', () => {});
    child.stdin.end(buffer);
  });
}

module.exports = {
  name: 'sticker',
  aliases: ['s', 'stiker'],
  description: 'Wandelt ein Bild oder GIF in einen Sticker um.',
  usage: '!sticker (Bild senden oder auf ein Bild antworten)',
  category: 'Tools',

  async execute(ctx) {
    const { sock, msg, helpers, config, reply, send, logger } = ctx;

    const content = ctx.content || helpers.unwrapMessage(msg.message);
    let type = helpers.getMessageType(content);
    let targetMessage = msg;
    let media = content ? content[type] : null;

    // Falls kein Medium direkt dabei ist: zitierte Nachricht prüfen
    if (!SUPPORTED_TYPES.includes(type)) {
      const quoted = helpers.getQuotedMessage(content);
      if (quoted) {
        const quotedType = helpers.getMessageType(quoted);
        if (SUPPORTED_TYPES.includes(quotedType)) {
          type = quotedType;
          media = quoted[quotedType];
          targetMessage = { key: msg.key, message: quoted };
        }
      }
    }

    if (!SUPPORTED_TYPES.includes(type) || !media) {
      await reply(
        '🖼️ Bitte sende ein *Bild* mit der Caption `!sticker` oder antworte mit `!sticker` auf ein Bild.',
      );
      return;
    }

    // Dokumente nur akzeptieren, wenn es Bilddateien sind
    if (type === 'documentMessage' && !String(media.mimetype || '').startsWith('image/')) {
      await reply('📄 Dokumente kann ich nicht in Sticker umwandeln – bitte ein Bild senden.');
      return;
    }

    const isVideo = type === 'videoMessage';

    if (!isVideo) {
      try {
        loadSharp();
      } catch {
        await reply(
          '⚠️ Das Bildmodul *sharp* ist nicht verfügbar.\n' +
            'Bitte im Projektordner ausführen:\n' +
            '`npm install sharp` bzw. `npm rebuild sharp`\n' +
            'Danach den Bot neu starten (oder als Owner `!reload` senden).',
        );
        return;
      }
    }

    if (isVideo && !(await hasFfmpeg())) {
      await reply(
        '🎬 Für animierte Sticker aus Videos/GIFs wird *ffmpeg* benötigt.\n' +
          'Installiere es mit `sudo apt install ffmpeg` und starte den Bot neu.',
      );
      return;
    }

    let buffer;
    try {
      buffer = await sock.downloadMediaMessage(
        targetMessage,
        'buffer',
        {},
        { reuploadRequest: sock.updateMediaMessage, logger },
      );
    } catch (error) {
      logger.error({ err: error }, 'Medium konnte nicht heruntergeladen werden');
      await reply('❌ Das Medium konnte nicht heruntergeladen werden. Bitte versuche es erneut.');
      return;
    }

    if (!buffer || buffer.length === 0) {
      await reply('❌ Die Datei war leer – bitte erneut senden.');
      return;
    }

    const options = {
      size: config.sticker.size,
      quality: config.sticker.quality,
    };

    let webp;
    try {
      webp = isVideo ? await videoToWebp(buffer, options) : await imageToWebp(buffer, options);
    } catch (error) {
      logger.error({ err: error }, 'Sticker-Konvertierung fehlgeschlagen');
      await reply('❌ Die Konvertierung ist fehlgeschlagen. Ist die Datei ein gültiges Bild?');
      return;
    }

    // WhatsApp-Limit: 1 MB. Falls zu groß, einmal mit reduzierter Qualität versuchen.
    if (webp.length > config.sticker.maxBytes) {
      try {
        const smaller = {
          size: Math.max(256, Math.floor(options.size * 0.75)),
          quality: Math.max(40, Math.floor(options.quality * 0.7)),
        };
        webp = isVideo ? await videoToWebp(buffer, smaller) : await imageToWebp(buffer, smaller);
      } catch (error) {
        logger.warn({ err: error }, 'Zweiter Konvertierungsversuch fehlgeschlagen');
      }
    }

    if (webp.length > config.sticker.maxBytes) {
      await reply(
        `⚠️ Der Sticker ist mit ${helpers.formatBytes(webp.length)} zu groß ` +
          `(WhatsApp-Limit: ${helpers.formatBytes(config.sticker.maxBytes)}).`,
      );
      return;
    }

    await send({ sticker: webp });
  },
};
