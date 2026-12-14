/* EdgeOne Pages Edge Function: https://svgcase.svguest.online/report (MIT License)
 * Receives structured user feedback & diagnostic logs from svgcase (standalone or
 * embedded in svguest) and creates a formatted GitHub Issue on JieqiangHe/svgcase.
 *
 * Required EdgeOne Pages environment variable:
 *   GITHUB_REPORT_TOKEN  — Fine-grained GitHub PAT with ONLY Issues: Read & Write
 *                          on JieqiangHe/svgcase (or GITHUB_REPORT_REPO).
 * Optional environment variables:
 *   GITHUB_REPORT_REPO     — Target owner/repo (default: JieqiangHe/svgcase)
 *   REPORT_ALLOWED_ORIGINS — Comma-separated extra CORS origins
 */
import { createReportHandler } from '../report/handler.mjs';

const handler = createReportHandler();

export async function onRequest(context) {
  try {
    return await handler(context.request, context.env || {});
  } catch (err) {
    return new Response(
      JSON.stringify({
        ok: false,
        code: 'INTERNAL_ERROR',
        message: err && err.message ? err.message : 'Unexpected server error.'
      }),
      {
        status: 500,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'no-store'
        }
      }
    );
  }
}
