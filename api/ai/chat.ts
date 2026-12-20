import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  authenticateAiCaller,
  callVercelAiGateway,
  validateAiChatPayload,
} from '../../lib/aiGateway.js';

function sendJson(res: ServerResponse, status: number, body: Record<string, unknown>): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
}

async function readJsonBody(req: IncomingMessage, maxBytes = 32 * 1024): Promise<unknown> {
  const preParsed = (req as IncomingMessage & { body?: unknown }).body;
  if (preParsed !== undefined && preParsed !== null) {
    if (typeof preParsed === 'string') {
      try {
        return preParsed ? JSON.parse(preParsed) : {};
      } catch {
        throw new Error('INVALID_JSON');
      }
    }
    if (Buffer.isBuffer(preParsed)) {
      if (preParsed.length > maxBytes) {
        throw new Error('PAYLOAD_TOO_LARGE');
      }
      try {
        const text = preParsed.toString('utf8');
        return text ? JSON.parse(text) : {};
      } catch {
        throw new Error('INVALID_JSON');
      }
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

function getClientIp(req: IncomingMessage): string {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.trim()) {
    return fwd.split(',')[0].trim();
  }
  return req.socket?.remoteAddress || 'unknown';
}

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  try {
    if (req.method !== 'POST') {
      res.setHeader('Allow', 'POST');
      sendJson(res, 405, { error: 'Méthode non autorisée.' });
      return;
    }

    const caller = await authenticateAiCaller(req.headers.authorization);
    if (!caller) {
      sendJson(res, 401, {
        error: "Authentification requise : connectez-vous avec votre code d'accès ou votre compte Google.",
      });
      return;
    }

    let rawBody: unknown;
    try {
      rawBody = await readJsonBody(req);
    } catch (err) {
      const isTooLarge = err instanceof Error && err.message === 'PAYLOAD_TOO_LARGE';
      sendJson(res, isTooLarge ? 413 : 400, {
        error: isTooLarge ? 'Requête trop volumineuse.' : 'Corps JSON invalide.',
      });
      return;
    }

    const validation = validateAiChatPayload(rawBody);
    if (validation.ok === false) {
      sendJson(res, 400, { error: validation.error });
      return;
    }

    const result = await callVercelAiGateway({
      payload: validation.data,
      caller,
      ip: getClientIp(req),
    });

    if (!result.response) {
      sendJson(res, result.status, {
        error: result.errorMessage || 'Service IA momentanément indisponible.',
        remainingToday: result.remainingToday,
      });
      return;
    }

    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Concours-AI-Remaining', String(result.remainingToday));
    if (result.modelUsed) {
      res.setHeader('X-Concours-AI-Model', result.modelUsed);
    }

    const upstreamType = (result.response.headers.get('content-type') || '').toLowerCase();
    const shouldStream =
      validation.data.stream &&
      Boolean(result.response.body) &&
      !upstreamType.includes('application/json');

    if (shouldStream && result.response.body) {
      res.statusCode = 200;
      res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
      res.setHeader('Connection', 'keep-alive');
      res.setHeader('X-Accel-Buffering', 'no');

      const reader = result.response.body.getReader();
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (value) {
            res.write(Buffer.from(value));
          }
        }
      } catch {
        // Client disconnected or upstream interrupted
      } finally {
        res.end();
      }
      return;
    }

    try {
      const data = (await result.response.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const text = data.choices?.[0]?.message?.content || '';
      sendJson(res, 200, {
        text,
        model: result.modelUsed,
        remainingToday: result.remainingToday,
      });
    } catch {
      sendJson(res, 502, {
        error: 'Réponse invalide reçue du service IA.',
        remainingToday: result.remainingToday,
      });
    }
  } catch (err) {
    console.error('Vercel /api/ai/chat error:', err instanceof Error ? err.message : 'unknown');
    if (!res.headersSent) {
      sendJson(res, 500, { error: 'Erreur interne du service IA.' });
    } else {
      res.end();
    }
  }
}
