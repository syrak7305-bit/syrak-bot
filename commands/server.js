'use strict';

/**
 * !server – Server-/Systeminformationen (nur Owner).
 *
 * Bewusst ohne IP-Adressen, Hostnamen, Benutzernamen oder Pfade, damit
 * keine Infrastruktur-Details im Chat landen.
 */

const {
  formatBytes,
  formatDuration,
  diskUsage,
  loadAverage,
  cpuModel,
  osName,
  processMemory,
} = require('../lib/format');

module.exports = {
  name: 'server',
  aliases: ['system', 'sysinfo'],
  description: 'Zeigt Systeminformationen des Servers (nur Owner).',
  usage: '!server',
  category: 'Info',
  ownerOnly: true,

  async execute(ctx) {
    const { reply, config } = ctx;

    const mem = processMemory();
    const disk = diskUsage(config.dataDir);
    const load = loadAverage();

    const lines = [
      '🖥️ *Server-Informationen*',
      '',
      `*System:* ${osName()}`,
      `*CPU:* ${cpuModel() || 'unbekannt'}`,
      `*Load (1/5/15 min):* ${load.map((value) => value.toFixed(2)).join(' / ')}`,
      '',
      `*Prozess-Speicher:* ${formatBytes(mem.rss)}`,
      `*Heap:* ${formatBytes(mem.heapUsed)} / ${formatBytes(mem.heapTotal)}`,
      disk
        ? `*Datenträger (${config.dataDir}):* ${formatBytes(disk.used)} von ${formatBytes(disk.total)} frei: ${formatBytes(disk.free)}`
        : '*Datenträger:* nicht verfügbar',
      '',
      `*Laufzeit:* ${formatDuration(process.uptime() * 1000)}`,
      `*Node:* ${process.version}`,
      `*PID:* ${process.pid}`,
    ];

    await reply(lines.join('\n'));
  },
};
