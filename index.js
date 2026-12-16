const { makeWASocket, DisconnectReason, useMultiFileAuthState, fetchLatestBaileysVersion } = require('@whiskeysockets/baileys');
const { getBuffer, getGroupAdmins, removeBg } = require('baileys-midweb');
const P = require('pino');
const fs = require('fs');
const axios = require('axios');
const qrTerminal = require('qrcode-terminal');
const path = require('path');

// --- CONFIG ---
global.owner = ['DEINE_NUMMER_HIER']; // z.B. '49123456789'
global.prefix = '!'; 
global.botname = "SyrakBot";

async function startBot() {
    const { state, saveCreds } = await useMultiFileAuthState('./auth_info');
    const { version } = await fetchLatestBaileysVersion();

    const sock = makeWASocket({
        version,
        logger: P({ level: 'silent' }),
        auth: state,
        printQRInTerminal: true
    });

    sock.ev.on('creds.update', saveCreds);

    sock.ev.on('connection.update', async (update) => {
        const { connection, lastDisconnect } = update;
        if (connection === 'close') {
            const shouldReconnect = lastDisconnect.error?.output?.statusCode !== DisconnectReason.loggedOut;
            console.log('Connection lost, reconnecting...');
            startBot();
        } else if (connection === 'open') {
            console.log('Bot is connected!');
            qrTerminal.generate(async (sock.waChat) => {
                console.log(qrTerminal.generate(await sock.prepareMessagePresence('available'), { small: true }));
            });
        }
    });

    sock.ev.on('messages.upsert', async (m) => {
        const { messages } = m;
        if (!messages.length) return;
        
        const msg = messages[0];
        if (!msg.message || msg.key.fromRemote) return;

        const text = msg.message.conversation || msg.message.extendedTextMessage?.text || '';
        const sender = msg.key.participant;
        const chatId = msg.key.remoteJid;

        if (!text.startsWith(prefix)) return;
        
        const cmd = text.slice(1).trim().split(' ')[0].toLowerCase();
        const args = text.split(' ').slice(1).join(' ');

        try {
            switch (cmd) {
                case 'ping':
                    sock.sendMessage(chatId, { text: `Pong! 🚀 Latency: ${Date.now() - msg.timestamp}ms` });
                    break;
                case 'help':
                    sock.sendMessage(chatId, { 
                        text: `*🦅 SYRAK BOT COMMANDS 🦅*\n\n` +
                              `• *!ping* - Check speed\n` +
                              `• *!sticker* - Convert image to sticker\n` +
                              `• *!google <query>* - Search Google\n` +
                              `• *!weather <city>* - Get weather\n` +
                              `• *!info* - Bot info\n` +
                              `• *!owner* - Contact owner\n\n` +
                              `Type !help for more.` 
                    });
                    break;
                case 'sticker':
                    if (msg.message.imageMessage) {
                        const img = await sock.downloadAndSaveMediaMessage(msg.message.imageMessage);
                        const buffer = await getBuffer(img);
                        sock.sendMessage(chatId, { sticker: { url: buffer }, mimetype: 'image/webp' });
                    } else {
                        sock.sendMessage(chatId, { text: 'Reply to an image with !sticker' });
                    }
                    break;
                case 'google':
                    if(!args) return sock.sendMessage(chatId, { text: 'Usage: !google search term' });
                    // Simple Google Search logic would go here using a library or API
                    sock.sendMessage(chatId, { text: `Searching Google for: ${args}... (Link generation logic)` });
                    break;
                case 'owner':
                    sock.sendMessage(chatId, { text: `My Owner: ${global.owner.join(', ')}` });
                    break;
                default:
                    sock.sendMessage(chatId, { text: `Command '${cmd}' not found. Type !help` });
            }
        } catch (e) {
            console.error(e);
            sock.sendMessage(chatId, { text: 'Error occurred.' });
        }
    });
}

startBot();
