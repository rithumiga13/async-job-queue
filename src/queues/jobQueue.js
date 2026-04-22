import { Queue } from 'bullmq';
import { redisConfig } from '../config/redis.js';

const QUEUE_NAME = 'jobs';

const defaultJobOptions = {
  removeOnComplete: { count: 100 },
  removeOnFail: { count: 50 },
  attempts: 3,
  backoff: {
    type: 'exponential',
    delay: 2000,
  },
};

const jobQueue = new Queue(QUEUE_NAME, {
  connection: redisConfig,
  defaultJobOptions,
});

jobQueue.on('error', (err) => {
  console.error('[Queue] Error:', err.message);
});

export { jobQueue, QUEUE_NAME };
