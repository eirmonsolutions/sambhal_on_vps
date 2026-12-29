import { createApp } from './app.js';
import { config } from './config.js';
import { logger } from './logger.js';
import { pool } from './db/pool.js';
import { migrate } from './db/migrate.js';
import { createSite } from './web.js';
import { startScheduler } from './jobs/scheduler.js';

async function main(): Promise<void> {
  const ran = await migrate();
  if (ran.length) logger.info({ ran }, 'applied migrations at boot');

  const api = createApp();
  const app = config.WEB_DIR ? createSite(api, config.WEB_DIR) : api;
  const server = app.listen(config.PORT, () => {
    logger.info({ port: config.PORT, env: config.NODE_ENV }, 'sambhal api listening');
  });

  // One small process to start with. Split the scheduler out into its own
  // container the day two API instances exist.
  const stopJobs = config.RUN_JOBS_IN_PROCESS ? startScheduler() : () => undefined;

  const shutdown = (signal: string) => {
    logger.info({ signal }, 'shutting down');
    stopJobs();
    server.close(() => {
      pool.end().finally(() => process.exit(0));
    });
    setTimeout(() => process.exit(1), 10_000).unref();
  };
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

main().catch((err) => {
  logger.error({ err }, 'failed to start');
  process.exit(1);
});
