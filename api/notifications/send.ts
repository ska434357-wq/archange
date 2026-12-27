import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  appendDispatchLog,
  getTodayKeyOuagadougou,
  listPushSubscriptions,
  sendPushBatch,
  validateBroadcastPayload,
  validatePushSubscriptionInput,
  verifyAdminCaller,
  type StoredPushSubscription,
} from '../../lib/pushService.js';

function sendJson(res: ServerResponse, status: number, body: Record<string, unknown>): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
}

async function readJsonBody(req: IncomingMessage, maxBytes = 256 * 1024): Promise<unknown> {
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
    if (req.method !== 'POST') {
      res.setHeader('Allow', 'POST');
      sendJson(res, 405, { error: 'Méthode non autorisée.' });
      return;
    }

    const isAdmin = await verifyAdminCaller(req.headers.authorization);
    if (!isAdmin) {
      sendJson(res, 401, { error: 'Authentification administrateur requise.' });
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

    const parsedPayload = validateBroadcastPayload(rawBody);
    if (parsedPayload.ok === false) {
      sendJson(res, 400, { error: parsedPayload.error });
      return;
    }

    const bodyObj = (rawBody && typeof rawBody === 'object' ? rawBody : {}) as Record<string, unknown>;
    const targetsById = new Map<string, StoredPushSubscription>();

    if (bodyObj.targetSubscription) {
      const single = validatePushSubscriptionInput(bodyObj.targetSubscription);
      if (single.ok === false) {
        sendJson(res, 400, { error: single.error });
        return;
      }
      targetsById.set(single.data.id, single.data);
    } else {
      const stored = await listPushSubscriptions();
      for (const s of stored) targetsById.set(s.id, s);

      if (Array.isArray(bodyObj.subscriptions)) {
        for (const item of bodyObj.subscriptions.slice(0, 500)) {
          const valid = validatePushSubscriptionInput(item);
          if (valid.ok && !targetsById.has(valid.data.id)) {
            targetsById.set(valid.data.id, valid.data);
          }
        }
      }
    }

    const category = parsedPayload.data.category || 'actualite';
    const filterByTopic = !bodyObj.targetSubscription && bodyObj.ignoreTopics !== true;
    const targets = Array.from(targetsById.values()).filter((sub) =>
      filterByTopic ? sub.topics.includes(category) : true
    );

    if (targets.length === 0) {
      sendJson(res, 200, {
        ok: true,
        sent: 0,
        failed: 0,
        pruned: 0,
        targeted: 0,
        message: 'Aucun appareil abonné pour cette catégorie.',
      });
      return;
    }

    const result = await sendPushBatch(targets, parsedPayload.data);
    if (result.error) {
      sendJson(res, 503, { error: result.error, sent: 0, failed: 0, pruned: 0 });
      return;
    }

    await appendDispatchLog({
      id: `send-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      atIso: new Date().toISOString(),
      dateKey: getTodayKeyOuagadougou(),
      hourGmt: new Date().getUTCHours(),
      mode: category,
      trigger: 'admin',
      targeted: targets.length,
      sent: result.sent,
      failed: result.failed,
      pruned: result.pruned,
      previewTitle: parsedPayload.data.title.slice(0, 120),
    });

    sendJson(res, 200, {
      ok: true,
      targeted: targets.length,
      ...result,
    });
  } catch (err) {
    console.error('Vercel /api/notifications/send error:', err instanceof Error ? err.message : 'unknown');
    if (!res.headersSent) {
      sendJson(res, 500, { error: 'Erreur interne lors de l’envoi push.' });
    } else {
      res.end();
    }
  }
}
