import type { IncomingMessage, ServerResponse } from 'node:http';
import { buildPushStatus } from '../../lib/pushService.js';

function sendJson(res: ServerResponse, status: number, body: Record<string, unknown>): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
}

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  try {
    if (req.method !== 'GET') {
      res.setHeader('Allow', 'GET');
      sendJson(res, 405, { error: 'Méthode non autorisée.' });
      return;
    }

    const status = await buildPushStatus(req.headers.authorization);
    sendJson(res, 200, status as unknown as Record<string, unknown>);
  } catch (err) {
    console.error('Vercel /api/notifications/status error:', err instanceof Error ? err.message : 'unknown');
    if (!res.headersSent) {
      sendJson(res, 500, { error: 'Impossible de vérifier le statut push.' });
    } else {
      res.end();
    }
  }
}
