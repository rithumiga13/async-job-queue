import { v4 as uuidv4 } from 'uuid';

/**
 * Processes an email dispatch job.
 * Simulates a 2-second send delay with a 20% random failure rate
 * to demonstrate BullMQ retry/backoff behaviour.
 *
 * @param {import('bullmq').Job} job - BullMQ job with payload { to, subject, body }
 * @returns {Promise<{ sent: boolean, messageId: string, sentAt: string }>}
 */
async function emailProcessor(job) {
  const { to, subject, body } = job.data.payload;

  console.log(`[Email] Sending email to ${to} | Subject: "${subject}"`);

  await new Promise((resolve) => setTimeout(resolve, 2000));

  // Simulate 20% failure rate to exercise retry logic
  if (Math.random() < 0.2) {
    throw new Error(`SMTP delivery failed for ${to}: connection timeout`);
  }

  const result = {
    sent: true,
    messageId: uuidv4(),
    sentAt: new Date().toISOString(),
  };

  console.log(`[Email] Sent successfully to ${to} | messageId: ${result.messageId}`);
  return result;
}

export default emailProcessor;
