import 'dotenv/config';
import { Worker } from 'bullmq';
import { redisConfig } from '../config/redis.js';
import { QUEUE_NAME } from '../queues/jobQueue.js';
import emailProcessor from '../processors/emailProcessor.js';
import pdfProcessor from '../processors/pdfProcessor.js';
import exportProcessor from '../processors/exportProcessor.js';

const CONCURRENCY = 5;

const worker = new Worker(
  QUEUE_NAME,
  async (job) => {
    const startedAt = new Date().toISOString();
    console.log(`\n[Worker] ▶ Job started | id=${job.id} type=${job.name} at=${startedAt}`);

    switch (job.name) {
      case 'email':
        return emailProcessor(job);
      case 'pdf':
        return pdfProcessor(job);
      case 'export':
        return exportProcessor(job);
      default:
        throw new Error(`Unknown job type: "${job.name}"`);
    }
  },
  {
    connection: redisConfig,
    concurrency: CONCURRENCY,
  }
);

worker.on('completed', (job, result) => {
  console.log(
    `[Worker] ✔ Completed | id=${job.id} type=${job.name} result=${JSON.stringify(result)}`
  );
});

worker.on('failed', (job, err) => {
  const attemptsMade = job?.attemptsMade ?? '?';
  const maxAttempts = job?.opts?.attempts ?? '?';
  console.error(
    `[Worker] ✖ Failed | id=${job?.id} type=${job?.name} attempt=${attemptsMade}/${maxAttempts} reason="${err.message}"`
  );
  if (attemptsMade < maxAttempts) {
    console.log(`[Worker] ↺ Will retry (attempt ${attemptsMade + 1}/${maxAttempts})...`);
  }
});

worker.on('error', (err) => {
  console.error('[Worker] Worker error:', err.message);
});

worker.on('stalled', (jobId) => {
  console.warn(`[Worker] Job ${jobId} stalled and will be re-queued`);
});

console.log(
  `[Worker] Started — queue="${QUEUE_NAME}" concurrency=${CONCURRENCY} pid=${process.pid}`
);

// ── Graceful Shutdown ─────────────────────────────────────────────────────────

async function gracefulShutdown(signal) {
  console.log(`\n[Worker] ${signal} received — starting graceful shutdown...`);
  console.log('[Worker] Waiting for active jobs to complete...');

  await worker.close();
  console.log('[Worker] Worker closed. All active jobs finished.');

  process.exit(0);
}

process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));
