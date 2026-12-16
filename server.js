'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { startServer } = require('./backend/server');

function readHardwareServerConfig() {
  const cfgPath = path.join(__dirname, 'hardware', 'hardware.config.json');
  if (!fs.existsSync(cfgPath)) return null;
  try {
    return JSON.parse(fs.readFileSync(cfgPath, 'utf8')).server || null;
  } catch {
    return null;
  }
}

function getLanIps() {
  const ips = [];
  for (const addrs of Object.values(os.networkInterfaces())) {
    if (!Array.isArray(addrs)) continue;
    for (const addr of addrs) {
      if (addr.family === 'IPv4' && !addr.internal) ips.push(addr.address);
    }
  }
  return ips;
}

async function main() {
  const useLanFlag = process.argv.includes('--lan');
  const hwServer = readHardwareServerConfig();
  const host = process.env.HOST || (useLanFlag ? '0.0.0.0' : hwServer?.host) || '127.0.0.1';
  const port = Number(process.env.PORT || hwServer?.port || 3000);

  const { server, db, dbPath } = await startServer({ host, port });
  const addr = server.address();
  console.log(`Aqua Guardian Node.js + SQLite server running at http://${addr.address}:${addr.port}`);
  if (addr.address === '0.0.0.0') {
    console.log(`  Local Dashboard : http://127.0.0.1:${addr.port}`);
    for (const ip of getLanIps()) {
      console.log(`  Hardware LAN URL: http://${ip}:${addr.port}`);
    }
  }
  console.log(`SQLite database: ${dbPath}`);

  const shutdown = (signal) => {
    console.log(`\nReceived ${signal}, shutting down Aqua Guardian server...`);
    server.close(async () => {
      await db.close();
      process.exit(0);
    });
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

main().catch((err) => {
  console.error('Failed to start Aqua Guardian server:', err);
  process.exit(1);
});
