/**
 * Processes a data export job.
 * Simulates a 3-second export with randomised row count output.
 *
 * @param {import('bullmq').Job} job - BullMQ job with payload { format: "csv"|"json", dataset, filters }
 * @returns {Promise<{ exported: boolean, format: string, rowCount: number, downloadUrl: string, exportedAt: string }>}
 */
async function exportProcessor(job) {
  const { format, dataset, filters } = job.data.payload;

  console.log(`[Export] Starting ${format.toUpperCase()} export for dataset "${dataset}"...`);
  if (filters && Object.keys(filters).length > 0) {
    console.log(`[Export] Applying filters: ${JSON.stringify(filters)}`);
  }

  await new Promise((resolve) => setTimeout(resolve, 3000));

  const rowCount = Math.floor(Math.random() * 9000) + 1000; // 1000–10000 rows

  const result = {
    exported: true,
    format,
    rowCount,
    downloadUrl: `/exports/${job.id}`,
    exportedAt: new Date().toISOString(),
  };

  console.log(`[Export] Exported ${rowCount} rows as ${format.toUpperCase()} | Job: ${job.id}`);
  return result;
}

export default exportProcessor;
