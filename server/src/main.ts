// Starts the AHMA application server.
import { createApp } from './api/app';
import { config } from './config/config';
import { DBController } from './datastore/database/DBController';

const host = process.env.API_HOST ?? '127.0.0.1';
const server = createApp().listen(config.apiPort, host, () => {
  console.log(`AHMA API listening on http://${host === '127.0.0.1' ? 'localhost' : host}:${config.apiPort} (AI mode: ${config.aiMode})`);
});

async function stop(): Promise<void> {
  server.close();
  await DBController.shutdown().catch(() => undefined);
  process.exit(0);
}
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
