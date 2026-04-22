import 'dotenv/config';
import { Redis } from 'ioredis';

const redisConfig = {
  host: process.env.REDIS_HOST || 'localhost',
  port: parseInt(process.env.REDIS_PORT || '6379', 10),
  password: process.env.REDIS_PASSWORD || undefined,
  maxRetriesPerRequest: null,
  retryStrategy(times) {
    const delay = Math.min(times * 200, 5000);
    console.log(`[Redis] Connection retry attempt ${times}, waiting ${delay}ms...`);
    return delay;
  },
};

/**
 * Creates a new Redis connection with standard config and error handling.
 * @returns {Redis} Configured ioredis instance
 */
function createRedisConnection() {
  const client = new Redis(redisConfig);

  client.on('connect', () => console.log('[Redis] Connected'));
  client.on('error', (err) => console.error('[Redis] Connection error:', err.message));
  client.on('reconnecting', () => console.log('[Redis] Reconnecting...'));

  return client;
}

export { redisConfig, createRedisConnection };
