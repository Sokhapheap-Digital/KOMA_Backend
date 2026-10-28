import { app } from './app.js';
import { env } from './config/env.js';
import { pool } from './db/index.js';
import { runMigrations } from './db/migrate.js';
import { seedVaccineTemplates, seedDemoData } from './db/seed.js';
import { startCronWorker } from './services/cronWorker.js';
import { telegramBotService } from './services/telegramBotService.js';

// Node exits on an unhandled rejection by default, which would take down the API, the cron
// worker and the Telegram poller together. Route handlers use asyncHandler; this is the backstop.
process.on('unhandledRejection', (reason) => {
  console.error('Unhandled promise rejection:', reason);
});

async function bootstrap() {
  try {
    console.log('🚀 Initializing KOMA Backend Server...');

    // 1. Verify DB connection & execute migrations
    await runMigrations();

    // 2. Seed vaccine templates & demo records
    await seedVaccineTemplates();
    if (env.DEMO_MODE) {
      await seedDemoData();
    }

    // 3. Start automated reminder and birthday cron worker
    startCronWorker();

    // 4. Start Telegram Bot polling update listener
    telegramBotService.startPolling();

    // 5. Start HTTP Server
    const server = app.listen(env.PORT, () => {
      console.log(`✨ KOMA RESTful API running on http://localhost:${env.PORT}`);
      console.log(`🩺 Health check available at http://localhost:${env.PORT}/health`);
    });

    // Graceful shutdown
    const shutdown = async () => {
      console.log('\n🛑 Shutting down KOMA Backend gracefully...');
      telegramBotService.stopPolling();
      server.close(async () => {
        await pool.end();
        console.log('💤 PostgreSQL connection pool closed. Server terminated.');
        process.exit(0);
      });
    };

    process.on('SIGTERM', shutdown);
    process.on('SIGINT', shutdown);
  } catch (err) {
    console.error('❌ Failed to start KOMA Backend Server:', err);
    process.exit(1);
  }
}

bootstrap();
