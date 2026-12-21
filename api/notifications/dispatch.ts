import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  runScheduledDispatch,
  verifyCronOrAdmin,
} from '../../lib/pushService.js';

function sendJson(res: ServerResponse, status: number, body: Record<string, unknown>): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
}

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  try {
    if (req.method !== 'GET' && req.method !== 'POST') {
      res.setHeader('Allow', 'GET, POST');
      sendJson(res, 405, { error: 'Méthode non autorisée.' });
      return;
    }

    const caller = await verifyCronOrAdmin(req.headers.authorization);
    if (!caller) {
      sendJson(res, 401, { error: 'Secret Cron ou session administrateur requis.' });
      return;
    }

    const reqUrl = new URL(req.url || '/api/notifications/dispatch', 'http://localhost');
    const rawMode = reqUrl.searchParams.get('mode') || 'auto';
    const mode =
      rawMode === 'question_du_jour' ||
      rawMode === 'defi_quotidien' ||
      rawMode === 'rappel'
        ? rawMode
        : 'auto';

    const result = await runScheduledDispatch({ mode });
    sendJson(res, 200, {
      ok: result.vapidConfigured,
      trigger: caller,
      ...result,
    });
  } catch (err) {
    console.error('Vercel /api/notifications/dispatch error:', err instanceof Error ? err.message : 'unknown');
    if (!res.headersSent) {
      sendJson(res, 500, { error: 'Erreur lors de la diffusion automatique.' });
    } else {
      res.end();
    }
  }
}
