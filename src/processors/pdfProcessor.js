/**
 * Processes a PDF report generation job.
 * Simulates a 4-second generation pipeline with progress updates at 25/50/75/100%.
 *
 * @param {import('bullmq').Job} job - BullMQ job with payload { title, content, pages }
 * @returns {Promise<{ generated: boolean, filename: string, size: number, generatedAt: string }>}
 */
async function pdfProcessor(job) {
  const { title, content, pages } = job.data.payload;
  const delay = 1000; // 4 stages × 1s = 4s total

  console.log(`[PDF] Generating "${title}" (${pages} pages)...`);

  const stages = [25, 50, 75, 100];
  for (const progress of stages) {
    await new Promise((resolve) => setTimeout(resolve, delay));
    await job.updateProgress(progress);
    console.log(`[PDF] "${title}" — ${progress}% complete`);
  }

  const size = Math.floor(Math.random() * 4096) + 512; // 512 KB – 4.5 MB

  const result = {
    generated: true,
    filename: `${title.replace(/\s+/g, '_')}.pdf`,
    size,
    generatedAt: new Date().toISOString(),
  };

  console.log(`[PDF] Generated "${result.filename}" (${size} KB)`);
  return result;
}

export default pdfProcessor;
