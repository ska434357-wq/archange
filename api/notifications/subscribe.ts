import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  hashEndpointId,
  removePushSubscriptionById,
  savePushSubscription,
  validatePushSubscriptionInput,
} from '../../lib/pushService.js';

function sendJson(res: ServerResponse, status: number, body: Record<string, unknown>): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
}

async function readJsonBody(req: IncomingMessage, maxBytes = 16 * 1024): Promise<unknown> {
  const preParsed = (req as IncomingMessage & { body?: unknown }).body;
  if (preParsed !== undefined && preParsed !== null) {
    if (typeof preParsed === 'string') {
      return preParsed ? JSON.parse(preParsed) : {};
    }
    if (Buffer.isBuffer(preParsed)) {
      if (preParsed.length > maxBytes) throw new Error('PAYLOAD_TOO_LARGE');
      const text = preParsed.toString('utf8');
      return text ? JSON.parse(text) : {};
    }
    return preParsed;
  }

  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    req.on('data', (chunk: Buffer) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(new Error('PAYLOAD_TOO_LARGE'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const text = Buffer.concat(chunks).toString('utf8');
        resolve(text ? JSON.parse(text) : {});
      } catch {
        reject(new Error('INVALID_JSON'));
      }
    });
    req.on('error', reject);
  });
}

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  try {
    if (req.method !== 'POST' && req.method !== 'DELETE') {
      res.setHeader('Allow', 'POST, DELETE');
      sendJson(res, 405, { error: 'Méthode non autorisée.' });
      return;
    }

    let rawBody: unknown;
    try {
      rawBody = await readJsonBody(req);
    } catch (err) {
      const tooLarge = err instanceof Error && err.message === 'PAYLOAD_TOO_LARGE';
      sendJson(res, tooLarge ? 413 : 400, {
        error: tooLarge ? 'Requête trop volumineuse.' : 'Corps JSON invalide.',
      });
      return;
    }

    if (req.method === 'DELETE') {
      const obj = (rawBody && typeof rawBody === 'object' ? rawBody : {}) as Record<string, unknown>;
      const endpoint = typeof obj.endpoint === 'string' ? obj.endpoint.trim() : '';
      if (!endpoint.startsWith('https://')) {
        sendJson(res, 400, { error: 'Endpoint invalide.' });
        return;
      }
      const removed = await removePushSubscriptionById(hashEndpointId(endpoint));
      sendJson(res, 200, { ok: true, removed });
      return;
    }

    const parsed = validatePushSubscriptionInput(rawBody);
    if (parsed.ok === false) {
      sendJson(res, 400, { error: parsed.error });
      return;
    }

    await savePushSubscription(parsed.data);
    sendJson(res, 200, { ok: true, id: parsed.data.id });
  } catch (err) {
    console.error('Vercel /api/notifications/subscribe error:', err instanceof Error ? err.message : 'unknown');
    if (!res.headersSent) {
      sendJson(res, 500, { error: 'Impossible de sauvegarder l’abonnement push.' });
    } else {
      res.end();
    }
  }
}
