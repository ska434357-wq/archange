import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  checkTestPushRateLimit,
  getReminderById,
  getTodayKeyOuagadougou,
  hashEndpointId,
  listRemindersForUser,
  patchPushSubscription,
  removePushSubscriptionById,
  removeReminderForUser,
  savePushSubscription,
  saveReminder,
  sendPushBatch,
  validatePushSubscriptionInput,
  validateReminderInput,
  verifyAuthenticatedUser,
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
    // GET ?resource=reminders : retourne uniquement les rappels de l'utilisateur authentifié
    if (req.method === 'GET') {
      const user = await verifyAuthenticatedUser(req.headers.authorization);
      if (!user) {
        sendJson(res, 401, { error: 'Connexion requise pour consulter vos rappels.' });
        return;
      }
      const reminders = await listRemindersForUser(user.userId);
      sendJson(res, 200, { ok: true, reminders });
      return;
    }

    if (req.method !== 'POST' && req.method !== 'DELETE') {
      res.setHeader('Allow', 'GET, POST, DELETE');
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

    const obj = (rawBody && typeof rawBody === 'object' ? rawBody : {}) as Record<string, unknown>;

    if (req.method === 'DELETE') {
      const endpoint = typeof obj.endpoint === 'string' ? obj.endpoint.trim() : '';
      if (!endpoint.startsWith('https://')) {
        sendJson(res, 400, { error: 'Endpoint invalide.' });
        return;
      }
      const removed = await removePushSubscriptionById(hashEndpointId(endpoint));
      sendJson(res, 200, { ok: true, removed });
      return;
    }

    // Action: snooze (from Service Worker notification button)
    if (obj.action === 'snooze') {
      const endpoint = typeof obj.endpoint === 'string' ? obj.endpoint.trim() : '';
      if (!endpoint.startsWith('https://')) {
        sendJson(res, 400, { error: 'Endpoint invalide.' });
        return;
      }
      const rawMinutes = Number(obj.minutes);
      const minutes = Number.isFinite(rawMinutes)
        ? Math.max(15, Math.min(360, Math.floor(rawMinutes)))
        : 60;
      const snoozeUntilIso = new Date(Date.now() + minutes * 60 * 1000).toISOString();
      const updated = await patchPushSubscription(hashEndpointId(endpoint), { snoozeUntilIso });
      sendJson(res, 200, { ok: true, updated, snoozeUntilIso });
      return;
    }

    // Action: answered (candidate completed today's Question du jour -> skip evening follow-up)
    if (obj.action === 'answered') {
      const endpoint = typeof obj.endpoint === 'string' ? obj.endpoint.trim() : '';
      if (!endpoint.startsWith('https://')) {
        sendJson(res, 400, { error: 'Endpoint invalide.' });
        return;
      }
      const rawDate = typeof obj.dateKey === 'string' ? obj.dateKey.trim() : '';
      const dateKey = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(rawDate)
        ? rawDate
        : getTodayKeyOuagadougou();
      const updated = await patchPushSubscription(hashEndpointId(endpoint), {
        lastDailyAnsweredDate: dateKey,
        snoozeUntilIso: '',
      });
      sendJson(res, 200, { ok: true, updated, dateKey });
      return;
    }

    // Action: test (rate-limited self-test push to caller's own device subscription)
    if (obj.action === 'test') {
      const parsed = validatePushSubscriptionInput(obj);
      if (parsed.ok === false) {
        sendJson(res, 400, { error: parsed.error });
        return;
      }
      const retrySecs = checkTestPushRateLimit(parsed.data.id);
      if (retrySecs > 0) {
        sendJson(res, 429, {
          error: `Patientez ${retrySecs} secondes avant un nouveau test.`,
        });
        return;
      }
      const preview =
        typeof obj.previewBody === 'string' && obj.previewBody.trim()
          ? obj.previewBody.trim().slice(0, 220)
          : 'Vos notifications hors application Concours+ fonctionnent parfaitement sur cet appareil !';
      const result = await sendPushBatch([parsed.data], {
        title: 'Test · Question du jour Concours+',
        body: preview,
        url: '/?open=daily-question',
        tag: `cp-test-${Date.now()}`,
        category: 'question_du_jour',
        renotify: true,
        actions: [
          { action: 'answer', title: 'Répondre' },
          { action: 'snooze', title: 'Dans 1 h' },
        ],
      });
      if (result.error) {
        sendJson(res, 503, { error: result.error });
        return;
      }
      sendJson(res, 200, { ok: result.sent > 0, sent: result.sent, failed: result.failed });
      return;
    }

    // Actions de gestion des rappels personnels (strictement isolées par userId)
    if (obj.action === 'reminder_create') {
      const user = await verifyAuthenticatedUser(req.headers.authorization);
      if (!user) {
        sendJson(res, 401, { error: 'Connectez-vous pour programmer un rappel.' });
        return;
      }
      const parsedRem = validateReminderInput(obj, user.userId);
      if (parsedRem.ok === false) {
        sendJson(res, 400, { error: parsedRem.error });
        return;
      }
      const saved = await saveReminder(parsedRem.data);
      sendJson(res, 201, { ok: true, reminder: saved });
      return;
    }

    if (obj.action === 'reminder_complete') {
      const user = await verifyAuthenticatedUser(req.headers.authorization);
      if (!user) {
        sendJson(res, 401, { error: 'Authentification requise.' });
        return;
      }
      const remId = typeof obj.id === 'string' ? obj.id.trim() : '';
      const existing = remId ? await getReminderById(remId) : null;
      if (!existing || existing.userId !== user.userId) {
        sendJson(res, 404, { error: 'Rappel introuvable.' });
        return;
      }
      const completed = typeof obj.completed === 'boolean' ? obj.completed : true;
      const saved = await saveReminder({ ...existing, completed });
      sendJson(res, 200, { ok: true, reminder: saved });
      return;
    }

    if (obj.action === 'reminder_delete') {
      const user = await verifyAuthenticatedUser(req.headers.authorization);
      if (!user) {
        sendJson(res, 401, { error: 'Authentification requise.' });
        return;
      }
      const remId = typeof obj.id === 'string' ? obj.id.trim() : '';
      const removed = remId ? await removeReminderForUser(remId, user.userId) : false;
      sendJson(res, 200, { ok: true, removed });
      return;
    }

    // Attache automatiquement l'identifiant vérifié de l'utilisateur connecté (si présent)
    const authedUser = await verifyAuthenticatedUser(req.headers.authorization);
    const parsed = validatePushSubscriptionInput(rawBody);
    if (parsed.ok === false) {
      sendJson(res, 400, { error: parsed.error });
      return;
    }
    if (authedUser) {
      parsed.data.userId = authedUser.userId;
      if (!parsed.data.candidateLabel && authedUser.label) {
        parsed.data.candidateLabel = authedUser.label;
      }
    }

    await savePushSubscription(parsed.data);
    sendJson(res, 200, { ok: true, id: parsed.data.id, userId: parsed.data.userId });
  } catch (err) {
    console.error('Vercel /api/notifications/subscribe error:', err instanceof Error ? err.message : 'unknown');
    if (!res.headersSent) {
      sendJson(res, 500, { error: 'Impossible de sauvegarder l’abonnement push.' });
    } else {
      res.end();
    }
  }
}
