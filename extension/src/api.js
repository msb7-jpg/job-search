const DEFAULT_DAEMON_BASE_URL = 'http://127.0.0.1:8000';

/**
 * Submit a clipped job payload to the local FastAPI daemon.
 *
 * @param {{ url: string, rawText: string, rawHtml?: string }} payload - Clipped job URL, raw text, and optional HTML.
 * @returns {Promise<object>} Parsed ClipJobResponse JSON from the backend.
 */
export async function clipJobToDaemon({ url, rawText, rawHtml = '' }) {
  let response;
  try {
    response = await fetch(`${DEFAULT_DAEMON_BASE_URL}/api/jobs/clip`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        url: url.trim(),
        raw_text: rawText.trim(),
        raw_html: rawHtml.trim(),
      }),
    });
  } catch {
    throw new Error('Local daemon unreachable at http://127.0.0.1:8000. Start it with `make api` or `make dev`.');
  }

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const detail = typeof data.detail === 'string' ? data.detail : `HTTP ${response.status}`;
    throw new Error(detail);
  }
  return data;
}
