import type { IncomingMessage, ServerResponse } from 'node:http';
import { buildAiStatus } from '../../lib/aiGateway.js';

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  try {
    if (req.method !== 'GET') {
      res.setHeader('Allow', 'GET');
      res.statusCode = 405;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(JSON.stringify({ error: 'Méthode non autorisée.' }));
      return;
    }

    const status = await buildAiStatus(req.headers.authorization);
    res.statusCode = 200;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.end(JSON.stringify(status));
  } catch (err) {
    console.error('Vercel /api/ai/status error:', err instanceof Error ? err.message : 'unknown');
    if (!res.headersSent) {
      res.statusCode = 500;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      res.end(JSON.stringify({ error: 'Impossible de vérifier le statut du service IA.' }));
    } else {
      res.end();
    }
  }
}
