'use strict';

const { startServer } = require('./backend/server');

async function main() {
  const host = process.env.HOST || '127.0.0.1';
  const port = Number(process.env.PORT || 3000);

  const { server, db, dbPath } = await startServer({ host, port });
  const addr = server.address();
  console.log(`Aqua Guardian Node.js + SQLite server running at http://${addr.address}:${addr.port}`);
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
