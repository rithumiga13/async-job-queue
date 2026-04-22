import 'dotenv/config';
import express from 'express';
import { createRedisConnection } from './config/redis.js';
import jobRoutes from './routes/jobs.js';
import { jobQueue } from './queues/jobQueue.js';

const PORT = parseInt(process.env.PORT || '3000', 10);

const app = express();

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// ── Health check ──────────────────────────────────────────────────────────────
app.get('/health', (_req, res) => {
  res.json({ success: true, data: { status: 'ok', pid: process.pid } });
});

// ── Routes ────────────────────────────────────────────────────────────────────
app.use('/jobs', jobRoutes);

// ── 404 handler ───────────────────────────────────────────────────────────────
app.use((_req, res) => {
  res.status(404).json({ error: true, message: 'Route not found', code: 'NOT_FOUND' });
});

// ── Global error handler ──────────────────────────────────────────────────────
// eslint-disable-next-line no-unused-vars
app.use((err, _req, res, _next) => {
  console.error('[Server] Unhandled error:', err);
  const status = err.status || err.statusCode || 500;
  res.status(status).json({
    error: true,
    message: err.message || 'Internal server error',
    code: err.code || 'INTERNAL_ERROR',
  });
});

// ── Start ─────────────────────────────────────────────────────────────────────
const server = app.listen(PORT, () => {
  console.log(`[Server] Listening on http://localhost:${PORT}`);
  console.log(`[Server] NODE_ENV=${process.env.NODE_ENV || 'development'} pid=${process.pid}`);
});

// ── Graceful Shutdown ─────────────────────────────────────────────────────────
async function gracefulShutdown(signal) {
  console.log(`\n[Server] ${signal} received — starting graceful shutdown...`);

  server.close(async () => {
    console.log('[Server] HTTP server closed — no new connections accepted');

    try {
      await jobQueue.close();
      console.log('[Server] Job queue closed');
    } catch (err) {
      console.error('[Server] Error closing job queue:', err.message);
    }

    console.log('[Server] Shutdown complete');
    process.exit(0);
  });

  // Force exit after 15s if something hangs
  setTimeout(() => {
    console.error('[Server] Forced exit after timeout');
    process.exit(1);
  }, 15000).unref();
}

process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));
