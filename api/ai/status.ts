import type { IncomingMessage, ServerResponse } from 'node:http';
import { buildAiStatus } from '../../lib/aiGateway';

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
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
}
