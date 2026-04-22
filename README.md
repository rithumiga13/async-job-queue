# async-job-queue

A production-style Async Job Queue System built with Node.js, BullMQ, Redis, and Express.

## Architecture

```
┌─────────────────────────────────────────────────────────────────┐
│                         REST API (Express)                      │
│   POST /jobs/enqueue   GET /jobs/:id   GET /jobs   DELETE /jobs │
└────────────────────────────┬────────────────────────────────────┘
                             │ enqueue / poll
                             ▼
┌─────────────────────────────────────────────────────────────────┐
│                     BullMQ Queue (Redis)                        │
│                                                                 │
│   ┌──────────┐    ┌──────────┐    ┌──────────┐    ┌─────────┐  │
│   │ waiting  │───▶│  active  │───▶│completed │    │ failed  │  │
│   └──────────┘    └──────────┘    └──────────┘    └────┬────┘  │
│                                                         │       │
│   ┌──────────┐                                          │       │
│   │ delayed  │◀─────────────────────────────────────────┘       │
│   │(backoff) │  exponential retry (3 attempts, 2s base)         │
│   └──────────┘                                                  │
└────────────────────────────┬────────────────────────────────────┘
                             │ dequeue (concurrency=5)
                             ▼
┌─────────────────────────────────────────────────────────────────┐
│                     BullMQ Worker (separate process)            │
│                                                                 │
│  ┌────────────────┐  ┌─────────────────┐  ┌─────────────────┐  │
│  │ emailProcessor │  │  pdfProcessor   │  │ exportProcessor │  │
│  │   ~2s + 20%    │  │ ~4s + progress  │  │      ~3s        │  │
│  │  failure rate  │  │  updates 25-100 │  │  csv / json     │  │
│  └────────────────┘  └─────────────────┘  └─────────────────┘  │
└─────────────────────────────────────────────────────────────────┘
```

## Prerequisites

- Node.js 18+
- Redis 6+ running on `localhost:6379` (or configure via `.env`)

Start Redis locally:
```bash
# macOS (Homebrew)
brew services start redis

# Docker
docker run -d -p 6379:6379 redis:7-alpine
```

## Setup

```bash
# 1. Install dependencies
npm install

# 2. Create .env from example
cp .env.example .env

# 3. Edit .env if your Redis is not on localhost:6379
```

## Running

### API Server
```bash
node src/server.js
# Dev mode with auto-reload:
npm run dev
```

### Worker (separate process)
```bash
node src/workers/jobWorker.js
# Dev mode with auto-reload:
npm run dev:worker
```

> **Tip:** Run both in separate terminal tabs. The server enqueues jobs; the worker processes them.

---

## API Endpoints

### POST /jobs/enqueue

Enqueue a new job. Returns a `jobId` you can poll for status.

```bash
# Email job
curl -s -X POST http://localhost:3000/jobs/enqueue \
  -H "Content-Type: application/json" \
  -d '{
    "type": "email",
    "payload": {
      "to": "user@example.com",
      "subject": "Welcome!",
      "body": "Thanks for signing up."
    }
  }' | jq

# PDF job
curl -s -X POST http://localhost:3000/jobs/enqueue \
  -H "Content-Type: application/json" \
  -d '{
    "type": "pdf",
    "payload": {
      "title": "Q2 Report",
      "content": "Quarterly financial summary...",
      "pages": 10
    }
  }' | jq

# Export job
curl -s -X POST http://localhost:3000/jobs/enqueue \
  -H "Content-Type: application/json" \
  -d '{
    "type": "export",
    "payload": {
      "format": "csv",
      "dataset": "orders_2024",
      "filters": { "region": "EU" }
    }
  }' | jq
```

**Response (202 Accepted)**
```json
{
  "success": true,
  "data": {
    "jobId": "42",
    "type": "email",
    "status": "queued",
    "queuedAt": "2026-04-22T12:00:00.000Z"
  }
}
```

---

### GET /jobs/:jobId

Poll a job for its current status.

```bash
curl -s http://localhost:3000/jobs/42 | jq
```

**Response**
```json
{
  "success": true,
  "data": {
    "jobId": "42",
    "type": "email",
    "status": "completed",
    "payload": { "to": "user@example.com", "subject": "Welcome!", "body": "..." },
    "progress": 0,
    "result": {
      "sent": true,
      "messageId": "b3d2f1a0-...",
      "sentAt": "2026-04-22T12:00:02.000Z"
    },
    "failedReason": null,
    "attemptsMade": 1,
    "queuedAt": "2026-04-22T12:00:00.000Z",
    "processedAt": "2026-04-22T12:00:00.050Z",
    "finishedAt": "2026-04-22T12:00:02.100Z"
  }
}
```

Possible `status` values: `waiting` | `active` | `completed` | `failed` | `delayed`

---

### GET /jobs

List jobs, optionally filtered by status.

```bash
# All jobs (up to 20)
curl -s "http://localhost:3000/jobs" | jq

# Only completed jobs
curl -s "http://localhost:3000/jobs?status=completed" | jq

# Failed jobs, up to 50
curl -s "http://localhost:3000/jobs?status=failed&limit=50" | jq
```

Query params:
| Param | Values | Default |
|-------|--------|---------|
| `status` | `waiting` `active` `completed` `failed` `delayed` | all |
| `limit` | 1–100 | 20 |

---

### DELETE /jobs/:jobId

Remove a waiting job. Returns `409` if the job is active or completed.

```bash
curl -s -X DELETE http://localhost:3000/jobs/42 | jq
```

---

### GET /health

```bash
curl -s http://localhost:3000/health | jq
```

---

## BullMQ Retry / Backoff

Every job is configured with:
```js
attempts: 3,
backoff: { type: 'exponential', delay: 2000 }
```

When a job fails (e.g. the email processor's 20% simulated failure):

| Attempt | Wait before retry |
|---------|------------------|
| 1 → 2   | 2 s              |
| 2 → 3   | 4 s              |
| 3 fails | Job marked `failed` |

The worker logs each failure and retry attempt. After all attempts are exhausted BullMQ moves the job to the `failed` state where it is kept for inspection (up to 50 records per `removeOnFail` config).

---

## End-to-End Demo

```bash
# Terminal 1 — start Redis (if not already running)
docker run -d -p 6379:6379 redis:7-alpine

# Terminal 2 — start API server
node src/server.js

# Terminal 3 — start worker
node src/workers/jobWorker.js

# Terminal 4 — run demo commands
JOB=$(curl -s -X POST http://localhost:3000/jobs/enqueue \
  -H "Content-Type: application/json" \
  -d '{"type":"email","payload":{"to":"a@b.com","subject":"Hi","body":"Hello"}}')
echo $JOB

JOB_ID=$(echo $JOB | python3 -c "import sys,json; print(json.load(sys.stdin)['data']['jobId'])")

# Poll immediately — likely "waiting" or "active"
curl -s http://localhost:3000/jobs/$JOB_ID | jq .data.status

# Poll after 3s — should be "completed" (or "delayed" if retrying)
sleep 3 && curl -s http://localhost:3000/jobs/$JOB_ID | jq .data.status

# Enqueue 5 jobs concurrently — all processed in parallel (concurrency=5)
for i in {1..5}; do
  curl -s -X POST http://localhost:3000/jobs/enqueue \
    -H "Content-Type: application/json" \
    -d "{\"type\":\"pdf\",\"payload\":{\"title\":\"Report $i\",\"content\":\"...\",\"pages\":5}}" &
done; wait

# List all completed jobs
curl -s "http://localhost:3000/jobs?status=completed" | jq '.data.count'
```
