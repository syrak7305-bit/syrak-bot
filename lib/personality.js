'use strict';

/**
 * ============================================================================
 *  Persönlichkeit
 * ============================================================================
 *
 *  SyrakBot ist frech, selbstbewusst und redet wie ein Mensch, der schon zu
 *  lange in dieser Gruppe ist. Wichtig: frech heißt **nicht** beleidigend.
 *
 *  Regeln, an die sich alle Texte hier halten:
 *    - Angriff geht immer auf die Situation oder auf den Bot selbst,
 *      nie auf die Person, ihr Aussehen, ihre Herkunft oder Ähnliches.
 *    - Keine Beleidigungen, keine Abwertung, kein Mobbing.
 *    - Humor darf scheitern. Lieber schräg als gemein.
 *
 *  Alle Texte sind lokal – keine KI, keine externen Aufrufe, keine Kosten.
 */

/**
 * Zufälliges Element aus einer Liste.
 *
 * @template T
 * @param {T[]} list
 * @returns {T}
 */
function pick(list) {
  if (!Array.isArray(list) || list.length === 0) return undefined;
  return list[Math.floor(Math.random() * list.length)];
}

/* -------------------------------------------------------------------------- */
/*  Level-Up                                                                   */
/* -------------------------------------------------------------------------- */

const LEVEL_UP_LINES = [
  'Level {level}. Ich sag nichts, ich bin nur beeindruckt. {name}',
  '{name} ist jetzt Level {level}. Die Gruppe wird langsam elitär.',
  'Level {level} für {name}. Nächstes Ziel: irgendwann mal eine eigene Meinung.',
  '{name} hat Level {level} erreicht. Ich klatsche. Innerlich.',
  'Level {level}. {name}, du bist offiziell zu viel hier. Respekt.',
  'Level {level} für {name}. Ich habe Fragen, aber keine, die ich laut stellen würde.',
  '{name}: Level {level}. Der Algorithmus hat entschieden, du gehörst dazu.',
];

/**
 * Text für ein Level-Up.
 *
 * @param {{name: string, level: number}} params
 * @returns {string}
 */
function levelUpText({ name, level }) {
  const template = pick(LEVEL_UP_LINES) || 'Level {level} für {name}.';
  const display = name || 'Jemand';

  return (
    `🎉 *Level-Up!*\n\n` +
    template.replace(/\{level\}/g, String(level)).replace(/\{name\}/g, `*${display}*`)
  );
}

/* -------------------------------------------------------------------------- */
/*  Kommentare zum Rang                                                        */
/* -------------------------------------------------------------------------- */

/**
 * Kurzer, frecher Kommentar zum eigenen Level.
 *
 * @param {number} level
 * @returns {string}
 */
function rankComment(level) {
  const value = Number(level) || 0;

  if (value === 0) return 'Du bist neu hier. Willkommen. Ich beiße nur, wenn man mich fragt.';
  if (value < 3) return 'Anfang. Aber immerhin kein Lurker mehr.';
  if (value < 6) return 'Solide. Nicht spektakulär, aber solide.';
  if (value < 10) return 'Du bist hier öfter als ich. Und ich wohne hier.';
  if (value < 20) return 'Diese Gruppe ist praktisch dein Wohnzimmer.';
  if (value < 35) return 'Ich habe langsam Angst vor deiner Freizeit.';
  if (value < 50) return `Level ${value}. Das ist keine Aktivität mehr, das ist ein Lebensstil.`;
  return 'Okay, du gewinnst. Ich höre auf zu zählen.';
}

/* -------------------------------------------------------------------------- */
/*  Unbekannter Befehl / Fehler                                                */
/* -------------------------------------------------------------------------- */

const UNKNOWN_LINES = [
  'Kenn ich nicht. Und ich kenne viel.',
  'Diesen Befehl gibt es nicht. Ich erfinde keine Befehle, das machen andere.',
  'Nö. Aber ich bewundere deinen Optimismus.',
  'Das war kein Befehl, das war ein Wunsch.',
  'Unbekannt. Nicht mal ich bin so kreativ.',
];

/**
 * Antwort auf einen unbekannten Befehl.
 *
 * @param {string} name
 * @param {string} prefix
 * @returns {string}
 */
function unknownCommandText(name, prefix) {
  return (
    `❓ *${name}* kenne ich nicht.\n` +
    `_${pick(UNKNOWN_LINES)}_\n\n` +
    `Tippe *${prefix}help* – da steht, was ich wirklich kann.`
  );
}

const ERROR_LINES = [
  'Das ging schief. Nicht deine Schuld. Vermutlich.',
  'Fehler. Ich schiebe es auf die Umstände.',
  'Hat nicht geklappt. Ich arbeite dran, angeblich.',
  'Da ist etwas explodiert. Kleiner Scherz. Aber es hat nicht funktioniert.',
];

/**
 * Frecher Zusatz zu einer Fehlermeldung.
 *
 * @returns {string}
 */
function errorQuip() {
  return pick(ERROR_LINES) || 'Das hat nicht funktioniert.';
}

/* -------------------------------------------------------------------------- */
/*  Witze und Fakten                                                           */
/* -------------------------------------------------------------------------- */

const JOKES = [
  'Warum können Programmierer keine Vampire sein? Weil sie ständig Bugs im Blut haben.',
  'Ich habe einen Witz über UDP. Aber ich weiß nicht, ob er ankommt.',
  'Es gibt zwei schwierige Dinge in der Informatik: Cache-Invalidierung, Namensgebung und Off-by-one-Fehler.',
  'Ein SQL-Query betritt eine Bar, geht zu zwei Tischen und fragt: „Darf ich mich zu Ihnen JOINen?“',
  'Warum ist WhatsApp so entspannt? Weil es keine Eile hat – es ist immer nur ein „Tippen…“ entfernt.',
  'Ich wollte Witze über Rekursion erzählen. Ich wollte Witze über Rekursion erzählen.',
  'Ein Bot geht zum Arzt: „Ich habe ein Problem mit meinen Nachrichten.“ – „Und was sagt der Arzt?“ – „Er hat nicht geantwortet.“',
  'Warum nehmen Bots keine Drogen? Weil sie schon genug Zustandsprobleme haben.',
  'Mein Lieblingssport ist Warten auf Reconnects. Sehr meditativ.',
  'Ich habe versucht, Witze über Endlosschleifen zu erzählen. Ich habe versucht, Witze über Endlosschleifen zu erzählen.',
];

const FACTS = [
  'Der erste Computerbug war buchstäblich eine Motte – 1947 im Harvard Mark II gefunden.',
  'Das @-Zeichen wurde 1971 von Ray Tomlinson für E-Mails gewählt, weil es auf der Tastatur lag und niemand es benutzte.',
  'Ein Tag auf der Venus ist länger als ein Venusjahr.',
  'Honig verdirbt praktisch nie – in ägyptischen Gräbern war er nach 3000 Jahren noch essbar.',
  'Der Name „Bluetooth“ kommt von einem Wikingerkönig, Harald Blauzahn.',
  'Es gibt mehr mögliche Schachpartien als Atome im beobachtbaren Universum.',
  'Bananen sind Beeren. Erdbeeren nicht.',
  'Das Internet wiegt ungefähr so viel wie eine Erdbeere – rein rechnerisch, über die Energie in den Elektronen.',
  'Der größte je gemessene Sprung eines Lebewesens relativ zur Körpergröße: die Springspinne, über 40-fache Körperlänge.',
  'Die erste Webseite der Welt ist noch online – info.cern.ch.',
];

/**
 * @returns {string}
 */
function joke() {
  return pick(JOKES) || 'Ich habe gerade keinen Witz. Das ist der Witz.';
}

/**
 * @returns {string}
 */
function fact() {
  return pick(FACTS) || 'Fakt: Ich habe gerade keinen Fakt.';
}

/* -------------------------------------------------------------------------- */
/*  Begrüßung / täglicher Bonus                                                */
/* -------------------------------------------------------------------------- */

const DAILY_LINES = [
  'Täglicher Bonus. Ich bin großzügig, aber nicht dumm.',
  'Hier, nimm. Aber komm nicht auf die Idee, das zu spammen.',
  'Dein tägliches Almosen. Genieß es.',
  'Bonus abgeholt. Ich merke mir das.',
];

/**
 * @param {{name: string, gained: number, level: number, levelUp: boolean}} params
 * @returns {string}
 */
function dailyText({ name, gained, level, levelUp }) {
  const lines = [
    `🎁 *Täglicher Bonus* für *${name || 'dich'}*`,
    '',
    `+${gained} XP – ${pick(DAILY_LINES)}`,
    `Aktuell: Level *${level}*`,
  ];

  if (levelUp) lines.push('', '🎉 Und das hat direkt für ein Level-Up gereicht. Zeigefinger hoch.');

  return lines.join('\n');
}

/* -------------------------------------------------------------------------- */
/*  !about                                                                     */
/* -------------------------------------------------------------------------- */

/**
 * Ausführlicher Text für !about.
 *
 * @param {{config: object, prefix: string, commandCount: number, uptime: string}} params
 * @returns {string}
 */
function aboutText({ config, prefix, commandCount, uptime }) {
  const lines = [
    `🤖 *${config.botName}* ${config.version}`,
    '_Der Bot, der weiß, dass er gut ist. Und es auch sagt._',
    '',
    '*── Wer ich bin ──*',
    'Ich bin ein WhatsApp-Bot, der auf einem ganz normalen Handy-Konto läuft –',
    'kein Cloud-Dienst, kein Konzern, nur Node.js, Baileys und eine Menge',
    'Meinungen. Ich moderiere Gruppen, beantworte Fragen, zähle XP und',
    'kommentiere Dinge, die niemand kommentiert haben wollte.',
    '',
    '*── Wie ich gebaut bin ──*',
    '• Sprache: JavaScript (Node.js, CommonJS)',
    '• WhatsApp-Schnittstelle: @whiskeysockets/baileys',
    '• Aufbau: `index.js` verdrahtet, `lib/` denkt, `commands/` handelt',
    '• Speicher: eine JSON-Datei, atomar geschrieben, ohne Datenbank',
    '• Verbindung: automatischer Reconnect mit exponentiellem Backoff',
    '• KI: optional, abschaltbar, niemals Pflicht',
    '',
    '*── Meine Geschichte ──*',
    'Angefangen als ein einziger `index.js` mit elf Befehlen. Danach wurde',
    'alles auseinandergenommen, modulweise neu gebaut und mit Tests zugepflastert.',
    'Eine frühe Version hatte einen Fehler, durch den ich auf *keine einzige*',
    'Nachricht reagiert habe. Das war peinlich. Ich rede nicht gern darüber.',
    '',
    '*── Mein Entwickler ──*',
    config.repoUrl ? `• GitHub: ${config.repoUrl}` : '• GitHub: nicht öffentlich verlinkt',
    '• Er hat mich gebaut, debuggt und mehrfach verflucht. Ich habe es überlebt.',
    '• Der Quellcode ist offen. Schau rein, wenn du wissen willst, wie ich ticke.',
    '',
    '*── Was ich kann ──*',
    `• ${commandCount} Befehle, von Moderation bis Level-System`,
    '• XP, Level und Rangliste – getrennt pro Gruppe',
    '• Begrüßung, Abschied, Regeln, Umfragen, Erinnerungen',
    '• Wetter, Wikipedia, Rechnen, Übersetzen, Sticker',
    '• Optionaler KI-Chatmodus, wenn eine API konfiguriert ist',
    '',
    '*── Was ich nicht kann ──*',
    '• Hellsehen. Ich erfinde keine Fakten, ich sage lieber, dass ich es nicht weiß.',
    '• Geduld mit Spam. Ich habe einen Spam-Schutz und ich benutze ihn.',
    '',
    `*Laufzeit:* ${uptime} · *Präfix:* ${prefix}`,
    `*Alle Befehle:* ${prefix}menu · *Hilfe:* ${prefix}help`,
  ];

  return lines.join('\n');
}

module.exports = {
  pick,
  levelUpText,
  rankComment,
  unknownCommandText,
  errorQuip,
  joke,
  fact,
  dailyText,
  aboutText,
  JOKES,
  FACTS,
  LEVEL_UP_LINES,
};
