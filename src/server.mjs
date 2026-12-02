import { createServer } from 'node:http';
import { createApplication } from './app.mjs';

const port = Number(process.env.PORT ?? 3000);
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error('PORT debe ser un entero entre 1 y 65535.');
}

const app = createApplication({ dbPath: process.env.DB_PATH ?? './data/netsat.sqlite' });
const server = createServer(app.handler);

server.listen(port, '127.0.0.1', () => {
  process.stdout.write(`API NetSat disponible en http://127.0.0.1:${port}\n`);
});

function shutdown() {
  server.close(() => {
    app.close();
    process.exit(0);
  });
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
