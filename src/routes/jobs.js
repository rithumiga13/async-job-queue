import { Router } from 'express';
import { body, query, param, validationResult } from 'express-validator';
import { jobQueue } from '../queues/jobQueue.js';

const router = Router();

const VALID_JOB_TYPES = ['email', 'pdf', 'export'];

/** Maps BullMQ state strings to our canonical status vocabulary */
function normaliseStatus(state) {
  const map = {
    waiting: 'waiting',
    active: 'active',
    completed: 'completed',
    failed: 'failed',
    delayed: 'delayed',
    prioritized: 'waiting',
    paused: 'waiting',
    unknown: 'unknown',
  };
  return map[state] ?? 'unknown';
}

/** Extracts a uniform job summary object from a BullMQ Job instance */
async function formatJob(job) {
  const state = await job.getState();
  return {
    jobId: job.id,
    type: job.name,
    status: normaliseStatus(state),
    payload: job.data.payload,
    progress: job.progress,
    result: job.returnvalue ?? null,
    failedReason: job.failedReason ?? null,
    attemptsMade: job.attemptsMade,
    queuedAt: new Date(job.timestamp).toISOString(),
    processedAt: job.processedOn ? new Date(job.processedOn).toISOString() : null,
    finishedAt: job.finishedOn ? new Date(job.finishedOn).toISOString() : null,
  };
}

// ── POST /jobs/enqueue ─────────────────────────────────────────────────────────

router.post(
  '/enqueue',
  [
    body('type')
      .isIn(VALID_JOB_TYPES)
      .withMessage(`type must be one of: ${VALID_JOB_TYPES.join(', ')}`),
    body('payload').isObject().withMessage('payload must be a JSON object'),
    body('payload').notEmpty().withMessage('payload must not be empty'),
  ],
  async (req, res, next) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(422).json({
        error: true,
        message: 'Validation failed',
        code: 'VALIDATION_ERROR',
        details: errors.array(),
      });
    }

    try {
      const { type, payload } = req.body;
      const job = await jobQueue.add(type, { payload });

      return res.status(202).json({
        success: true,
        data: {
          jobId: job.id,
          type,
          status: 'queued',
          queuedAt: new Date(job.timestamp).toISOString(),
        },
      });
    } catch (err) {
      next(err);
    }
  }
);

// ── GET /jobs ──────────────────────────────────────────────────────────────────

const LISTABLE_STATES = ['waiting', 'active', 'completed', 'failed', 'delayed'];

router.get(
  '/',
  [
    query('status')
      .optional()
      .isIn(LISTABLE_STATES)
      .withMessage(`status must be one of: ${LISTABLE_STATES.join(', ')}`),
    query('limit')
      .optional()
      .isInt({ min: 1, max: 100 })
      .withMessage('limit must be an integer between 1 and 100'),
  ],
  async (req, res, next) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(422).json({
        error: true,
        message: 'Validation failed',
        code: 'VALIDATION_ERROR',
        details: errors.array(),
      });
    }

    try {
      const limit = parseInt(req.query.limit || '20', 10);
      const statusFilter = req.query.status;
      const statesToFetch = statusFilter ? [statusFilter] : LISTABLE_STATES;

      const jobArrays = await Promise.all(
        statesToFetch.map((state) => jobQueue.getJobs([state], 0, limit - 1))
      );

      const allJobs = jobArrays.flat().slice(0, limit);
      const formatted = await Promise.all(allJobs.map(formatJob));

      return res.json({
        success: true,
        data: {
          jobs: formatted,
          count: formatted.length,
        },
      });
    } catch (err) {
      next(err);
    }
  }
);

// ── GET /jobs/:jobId ───────────────────────────────────────────────────────────

router.get(
  '/:jobId',
  [param('jobId').notEmpty().withMessage('jobId is required')],
  async (req, res, next) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(422).json({
        error: true,
        message: 'Validation failed',
        code: 'VALIDATION_ERROR',
        details: errors.array(),
      });
    }

    try {
      const job = await jobQueue.getJob(req.params.jobId);
      if (!job) {
        return res.status(404).json({
          error: true,
          message: `Job ${req.params.jobId} not found`,
          code: 'JOB_NOT_FOUND',
        });
      }

      return res.json({ success: true, data: await formatJob(job) });
    } catch (err) {
      next(err);
    }
  }
);

// ── DELETE /jobs/:jobId ────────────────────────────────────────────────────────

router.delete(
  '/:jobId',
  [param('jobId').notEmpty().withMessage('jobId is required')],
  async (req, res, next) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(422).json({
        error: true,
        message: 'Validation failed',
        code: 'VALIDATION_ERROR',
        details: errors.array(),
      });
    }

    try {
      const job = await jobQueue.getJob(req.params.jobId);
      if (!job) {
        return res.status(404).json({
          error: true,
          message: `Job ${req.params.jobId} not found`,
          code: 'JOB_NOT_FOUND',
        });
      }

      const state = await job.getState();
      if (state === 'active' || state === 'completed') {
        return res.status(409).json({
          error: true,
          message: `Cannot remove job in "${state}" state`,
          code: 'JOB_NOT_REMOVABLE',
        });
      }

      await job.remove();
      return res.json({
        success: true,
        data: { jobId: req.params.jobId, removed: true },
      });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
