import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import {
  authenticateAiCaller,
  buildAiStatus,
  callVercelAiGateway,
  validateAiChatPayload,
  type AiGatewayDeps,
} from './lib/aiGateway.ts';
import {
  appendDispatchLog,
  buildPushStatus,
  checkTestPushRateLimit,
  getReminderById,
  getTodayKeyOuagadougou,
  hashEndpointId,
  listPushSubscriptions,
  listRemindersForUser,
  patchPushSubscription,
  removePushSubscriptionById,
  removeReminderForUser,
  runScheduledDispatch,
  savePushSubscription,
  saveReminder,
  sendPushBatch,
  validateBroadcastPayload,
  validatePushSubscriptionInput,
  validateReminderInput,
  verifyAdminCaller,
  verifyAuthenticatedUser,
  verifyCronOrAdmin,
  type PushAuthDeps,
  type StoredPushSubscription,
} from './lib/pushService.ts';

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';
const ROOT_DIR = process.cwd();
const DATA_DIR = path.resolve(ROOT_DIR, '.data');
const STORE_PATH = path.resolve(DATA_DIR, 'saas-store.json');

function getOrCreateSigningSecret(): string {
  const envSecret = (process.env.SAAS_SESSION_SECRET || '').trim();
  if (envSecret) return envSecret;

  const secretPath = path.resolve(DATA_DIR, '.session-secret');
  try {
    if (fs.existsSync(secretPath)) {
      const existing = fs.readFileSync(secretPath, 'utf8').trim();
      if (existing.length >= 32) return existing;
    }
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const generated = crypto.randomBytes(32).toString('hex');
    fs.writeFileSync(secretPath, generated, { encoding: 'utf8', mode: 0o600 });
    return generated;
  } catch {
    return crypto.randomBytes(32).toString('hex');
  }
}

const SIGNING_SECRET = getOrCreateSigningSecret();

interface AccessCodeRecord {
  code: string;
  planMonths: 0 | 6 | 12;
  label: string;
  candidateName: string;
  status: 'available' | 'active' | 'revoked';
  createdAtIso: string;
  activatedAtIso: string | null;
  expiresAtIso: string | null;
  revokedAtIso: string | null;
  lastAccessAtIso: string | null;
}

interface SaasStore {
  adminPinHash: string | null;
  codes: AccessCodeRecord[];
}

function loadStore(): SaasStore {
  try {
    if (!fs.existsSync(STORE_PATH)) {
      return { adminPinHash: null, codes: [] };
    }
    const raw = fs.readFileSync(STORE_PATH, 'utf8');
    const parsed = JSON.parse(raw) as Partial<SaasStore>;
    return {
      adminPinHash: typeof parsed.adminPinHash === 'string' ? parsed.adminPinHash : null,
      codes: Array.isArray(parsed.codes) ? parsed.codes : [],
    };
  } catch {
    return { adminPinHash: null, codes: [] };
  }
}

function saveStore(store: SaasStore): void {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const tmpPath = path.resolve(DATA_DIR, `saas-store.${process.pid}.tmp`);
  fs.writeFileSync(tmpPath, JSON.stringify(store, null, 2), 'utf8');
  fs.renameSync(tmpPath, STORE_PATH);
}

function hashPin(pin: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(pin, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyScryptPin(pin: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, hashHex] = parts;
  if (!salt || !hashHex) return false;
  const derived = crypto.scryptSync(pin, salt, 64);
  const expected = Buffer.from(hashHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

function verifyEnvPin(pin: string, envPin: string): boolean {
  const a = crypto.createHash('sha256').update(pin).digest();
  const b = crypto.createHash('sha256').update(envPin).digest();
  return crypto.timingSafeEqual(a, b);
}

function signToken(payload: Record<string, unknown>): string {
  const data = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', SIGNING_SECRET)
    .update(data)
    .digest('base64url');
  return `${data}.${sig}`;
}

function verifyToken(token: string): Record<string, unknown> | null {
  const dot = token.indexOf('.');
  if (dot <= 0) return null;
  const data = token.slice(0, dot);
  const sig = token.slice(dot + 1);
  if (!data || !sig) return null;
  const expectedSig = crypto
    .createHmac('sha256', SIGNING_SECRET)
    .update(data)
    .digest('base64url');
  const a = Buffer.from(sig, 'utf8');
  const b = Buffer.from(expectedSig, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return null;
  }
  try {
    const parsed = JSON.parse(
      Buffer.from(data, 'base64url').toString('utf8')
    ) as Record<string, unknown>;
    if (typeof parsed.exp === 'number' && Date.now() > parsed.exp) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function getBearerToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  return authHeader.slice('Bearer '.length).trim() || null;
}

function generateAccessCode(planMonths: 0 | 6 | 12): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.randomBytes(8);
  let block1 = '';
  let block2 = '';
  for (let i = 0; i < 4; i++) {
    block1 += alphabet[bytes[i] % alphabet.length];
    block2 += alphabet[bytes[i + 4] % alphabet.length];
  }
  const prefix = planMonths === 12 ? 'CP12' : planMonths === 6 ? 'CP06' : 'CP7J';
  return `${prefix}-${block1}-${block2}`;
}

function addDaysIso(baseDate: Date, days: number): string {
  const d = new Date(baseDate.getTime());
  d.setDate(d.getDate() + days);
  return d.toISOString();
}

function addMonthsIso(baseDate: Date, months: number): string {
  const d = new Date(baseDate.getTime());
  d.setMonth(d.getMonth() + months);
  return d.toISOString();
}

function computeDisplayStatus(
  rec: AccessCodeRecord,
  nowMs = Date.now()
): 'available' | 'active' | 'expired' | 'revoked' {
  if (rec.status === 'revoked') return 'revoked';
  if (rec.status === 'active' && rec.expiresAtIso) {
    if (new Date(rec.expiresAtIso).getTime() <= nowMs) {
      return 'expired';
    }
    return 'active';
  }
  return 'available';
}

// Simple in-memory rate limiter for PIN attempts
const pinFailures = new Map<string, { count: number; lockedUntil: number }>();

function checkPinRateLimit(ip: string): number {
  const rec = pinFailures.get(ip);
  if (!rec) return 0;
  if (rec.lockedUntil > Date.now()) {
    return Math.ceil((rec.lockedUntil - Date.now()) / 1000);
  }
  if (Date.now() > rec.lockedUntil && rec.count >= 8) {
    pinFailures.delete(ip);
  }
  return 0;
}

function recordPinFailure(ip: string): void {
  const rec = pinFailures.get(ip) ?? { count: 0, lockedUntil: 0 };
  rec.count += 1;
  if (rec.count >= 8) {
    rec.lockedUntil = Date.now() + 5 * 60 * 1000;
  }
  pinFailures.set(ip, rec);
}

function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  const token = getBearerToken(req);
  if (!token) {
    res.status(401).json({ error: 'Authentification administrateur requise.' });
    return;
  }
  const payload = verifyToken(token);
  if (!payload || payload.role !== 'admin') {
    res.status(401).json({ error: 'Session administrateur invalide ou expirée.' });
    return;
  }
  next();
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '64kb' }));

  // --- Admin PIN Status / Claim / Login ---
  app.get('/api/saas/admin/status', (_req: Request, res: Response) => {
    const envPin = (process.env.SAAS_ADMIN_PIN || '').trim();
    const store = loadStore();
    const needsSetup = !envPin && !store.adminPinHash;
    res.json({
      needsSetup,
      envConfigured: Boolean(envPin),
    });
  });

  app.post('/api/saas/admin/claim', (req: Request, res: Response) => {
    const envPin = (process.env.SAAS_ADMIN_PIN || '').trim();
    if (envPin) {
      res.status(409).json({ error: 'Le code PIN est déjà configuré par variable serveur.' });
      return;
    }
    const store = loadStore();
    if (store.adminPinHash) {
      res.status(409).json({ error: 'Le code PIN administrateur a déjà été défini.' });
      return;
    }
    const pin = typeof req.body?.pin === 'string' ? req.body.pin.trim() : '';
    if (!/^[a-zA-Z0-9]{4,12}$/.test(pin)) {
      res.status(400).json({ error: 'Le code PIN doit contenir entre 4 et 12 caractères alphanumériques.' });
      return;
    }
    store.adminPinHash = hashPin(pin);
    saveStore(store);

    const token = signToken({
      role: 'admin',
      exp: Date.now() + 8 * 60 * 60 * 1000,
    });
    res.status(201).json({ token });
  });

  app.post('/api/saas/admin/login', (req: Request, res: Response) => {
    const ip = req.ip || 'unknown';
    const retryAfter = checkPinRateLimit(ip);
    if (retryAfter > 0) {
      res.status(429).json({
        error: `Trop de tentatives. Réessayez dans ${retryAfter} secondes.`,
      });
      return;
    }

    const pin = typeof req.body?.pin === 'string' ? req.body.pin.trim() : '';
    if (!pin || pin.length > 32) {
      res.status(400).json({ error: 'Veuillez saisir un code PIN valide.' });
      return;
    }

    const envPin = (process.env.SAAS_ADMIN_PIN || '').trim();
    const store = loadStore();

    let valid = false;
    if (envPin) {
      valid = verifyEnvPin(pin, envPin);
    } else if (store.adminPinHash) {
      valid = verifyScryptPin(pin, store.adminPinHash);
    } else {
      res.status(409).json({ error: 'Initialisation du code PIN requise.' });
      return;
    }

    if (!valid) {
      recordPinFailure(ip);
      res.status(401).json({ error: 'Code PIN incorrect.' });
      return;
    }

    pinFailures.delete(ip);
    const token = signToken({
      role: 'admin',
      exp: Date.now() + 8 * 60 * 60 * 1000,
    });
    res.json({ token });
  });

  // --- Admin Code Management ---
  app.get('/api/saas/admin/codes', requireAdmin, (_req: Request, res: Response) => {
    const store = loadStore();
    const nowMs = Date.now();
    const codes = store.codes
      .map((rec) => ({
        ...rec,
        effectiveStatus: computeDisplayStatus(rec, nowMs),
      }))
      .sort((a, b) => (b.createdAtIso > a.createdAtIso ? 1 : -1));

    const stats = {
      total: codes.length,
      available: codes.filter((c) => c.effectiveStatus === 'available').length,
      active: codes.filter((c) => c.effectiveStatus === 'active').length,
      expired: codes.filter((c) => c.effectiveStatus === 'expired').length,
      revoked: codes.filter((c) => c.effectiveStatus === 'revoked').length,
      plan7d: codes.filter((c) => c.planMonths === 0).length,
      plan6m: codes.filter((c) => c.planMonths === 6).length,
      plan12m: codes.filter((c) => c.planMonths === 12).length,
    };

    res.json({ codes, stats });
  });

  app.post('/api/saas/admin/codes', requireAdmin, (req: Request, res: Response) => {
    const rawPlan = Number(req.body?.planMonths);
    const planMonths: 0 | 6 | 12 = rawPlan === 12 ? 12 : rawPlan === 0 ? 0 : 6;
    const rawCount = Number(req.body?.count);
    const count = Number.isFinite(rawCount)
      ? Math.max(1, Math.min(20, Math.floor(rawCount)))
      : 1;
    const rawLabel = typeof req.body?.label === 'string' ? req.body.label.trim() : '';
    const label = rawLabel.slice(0, 60);

    const store = loadStore();
    const existingSet = new Set(store.codes.map((c) => c.code));
    const created: AccessCodeRecord[] = [];
    const nowIso = new Date().toISOString();

    for (let i = 0; i < count; i++) {
      let code = generateAccessCode(planMonths);
      while (existingSet.has(code)) {
        code = generateAccessCode(planMonths);
      }
      existingSet.add(code);
      const record: AccessCodeRecord = {
        code,
        planMonths,
        label,
        candidateName: '',
        status: 'available',
        createdAtIso: nowIso,
        activatedAtIso: null,
        expiresAtIso: null,
        revokedAtIso: null,
        lastAccessAtIso: null,
      };
      store.codes.unshift(record);
      created.push(record);
    }

    saveStore(store);
    res.status(201).json({ created });
  });

  app.post('/api/saas/admin/codes/:code/revoke', requireAdmin, (req: Request, res: Response) => {
    const code = String(req.params.code || '').trim().toUpperCase();
    if (!/^[A-Z0-9-]{6,24}$/.test(code)) {
      res.status(400).json({ error: 'Format de code invalide.' });
      return;
    }
    const store = loadStore();
    const idx = store.codes.findIndex((c) => c.code === code);
    if (idx === -1) {
      res.status(404).json({ error: 'Code introuvable.' });
      return;
    }
    store.codes[idx].status = 'revoked';
    store.codes[idx].revokedAtIso = new Date().toISOString();
    saveStore(store);
    res.json({ ok: true });
  });

  app.delete('/api/saas/admin/codes/:code', requireAdmin, (req: Request, res: Response) => {
    const code = String(req.params.code || '').trim().toUpperCase();
    if (!/^[A-Z0-9-]{6,24}$/.test(code)) {
      res.status(400).json({ error: 'Format de code invalide.' });
      return;
    }
    const store = loadStore();
    const before = store.codes.length;
    store.codes = store.codes.filter((c) => c.code !== code);
    if (store.codes.length === before) {
      res.status(404).json({ error: 'Code introuvable.' });
      return;
    }
    saveStore(store);
    res.json({ ok: true });
  });

  // --- Subscriber Redemption & Verification ---
  app.post('/api/saas/redeem', (req: Request, res: Response) => {
    const rawCode = typeof req.body?.code === 'string' ? req.body.code : '';
    const code = rawCode.trim().toUpperCase().replace(/\s+/g, '');
    const candidateName =
      typeof req.body?.candidateName === 'string'
        ? req.body.candidateName.trim().slice(0, 80)
        : '';

    if (!/^[A-Z0-9-]{6,24}$/.test(code)) {
      res.status(400).json({
        error: 'Format de code invalide (ex. CP7J-XXXX-XXXX, CP06-XXXX-XXXX ou CP12-XXXX-XXXX).',
      });
      return;
    }

    const store = loadStore();
    const rec = store.codes.find((c) => c.code === code);
    if (!rec) {
      res.status(404).json({
        error: "Code d'accès introuvable. Vérifiez votre code ou contactez l'administrateur.",
      });
      return;
    }

    if (rec.status === 'revoked') {
      res.status(403).json({
        error: "Ce code d'accès a été révoqué par l'administrateur.",
      });
      return;
    }

    const now = new Date();
    const nowIso = now.toISOString();

    if (rec.status === 'available') {
      rec.status = 'active';
      rec.activatedAtIso = nowIso;
      rec.expiresAtIso =
        rec.planMonths === 0 ? addDaysIso(now, 7) : addMonthsIso(now, rec.planMonths);
      if (candidateName) {
        rec.candidateName = candidateName;
      }
    } else if (rec.expiresAtIso && new Date(rec.expiresAtIso).getTime() <= now.getTime()) {
      res.status(403).json({
        error: 'Cet abonnement est arrivé à expiration. Veuillez renouveler votre code.',
      });
      return;
    } else if (candidateName && !rec.candidateName) {
      rec.candidateName = candidateName;
    }

    rec.lastAccessAtIso = nowIso;
    saveStore(store);

    const expMs = rec.expiresAtIso
      ? new Date(rec.expiresAtIso).getTime()
      : now.getTime() +
        (rec.planMonths === 0
          ? 7 * 24 * 60 * 60 * 1000
          : rec.planMonths * 30 * 24 * 60 * 60 * 1000);

    const token = signToken({
      role: 'subscriber',
      code: rec.code,
      planMonths: rec.planMonths,
      expiresAtIso: rec.expiresAtIso,
      exp: expMs,
    });

    res.json({
      token,
      license: {
        code: rec.code,
        planMonths: rec.planMonths,
        candidateName: rec.candidateName || rec.label || 'Candidat',
        activatedAtIso: rec.activatedAtIso,
        expiresAtIso: rec.expiresAtIso,
      },
    });
  });

  app.get('/api/saas/verify', (req: Request, res: Response) => {
    const token = getBearerToken(req);
    if (!token) {
      res.status(401).json({ valid: false });
      return;
    }
    const payload = verifyToken(token);
    if (!payload) {
      res.status(401).json({ valid: false });
      return;
    }
    if (payload.role === 'admin') {
      res.json({
        valid: true,
        role: 'admin',
        license: {
          code: 'ADMIN',
          planMonths: 12,
          candidateName: 'Administrateur',
          activatedAtIso: new Date().toISOString(),
          expiresAtIso: new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString(),
        },
      });
      return;
    }

    const code = String(payload.code || '');
    const store = loadStore();
    const rec = store.codes.find((c) => c.code === code);
    if (!rec || computeDisplayStatus(rec) !== 'active') {
      res.status(401).json({ valid: false });
      return;
    }

    res.json({
      valid: true,
      role: 'subscriber',
      license: {
        code: rec.code,
        planMonths: rec.planMonths,
        candidateName: rec.candidateName || rec.label || 'Candidat',
        activatedAtIso: rec.activatedAtIso,
        expiresAtIso: rec.expiresAtIso,
      },
    });
  });

  // --- CONCOURS+ AI (Vercel AI Gateway Relay) ---
  const aiDeps: AiGatewayDeps = {
    verifyLocalBearer: (token: string) => {
      const payload = verifyToken(token);
      if (!payload) return null;
      if (payload.role === 'admin') {
        return { id: 'admin:local', kind: 'admin', label: 'Administrateur' };
      }
      const code = String(payload.code || '');
      const store = loadStore();
      const rec = store.codes.find((c) => c.code === code);
      if (!rec || computeDisplayStatus(rec) !== 'active') return null;
      const hash = crypto.createHash('sha256').update(code).digest('hex').slice(0, 16);
      return {
        id: `code:${hash}`,
        kind: 'saas-token',
        label: rec.candidateName || rec.label || 'Abonné',
      };
    },
    verifyLocalCode: (code: string) => {
      const store = loadStore();
      const rec = store.codes.find((c) => c.code === code);
      return Boolean(rec && computeDisplayStatus(rec) === 'active');
    },
  };

  app.get('/api/ai/status', async (req: Request, res: Response) => {
    try {
      const status = await buildAiStatus(req.headers.authorization, aiDeps);
      res.setHeader('Cache-Control', 'no-store');
      res.json(status);
    } catch (err) {
      console.error('AI status error:', err instanceof Error ? err.message : 'unknown');
      res.status(500).json({ error: 'Impossible de vérifier le statut du service IA.' });
    }
  });

  app.post('/api/ai/chat', async (req: Request, res: Response) => {
    try {
      const caller = await authenticateAiCaller(req.headers.authorization, aiDeps);
      if (!caller) {
        res.status(401).json({
          error: "Authentification requise : connectez-vous avec votre code d'accès ou votre compte Google.",
        });
        return;
      }

      const validation = validateAiChatPayload(req.body);
      if (validation.ok === false) {
        res.status(400).json({ error: validation.error });
        return;
      }

      const result = await callVercelAiGateway({
        payload: validation.data,
        caller,
        ip: req.ip || 'unknown',
      });

      if (!result.response) {
        res.status(result.status).json({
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
        res.status(200);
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
          // Client disconnected or stream ended
        } finally {
          res.end();
        }
        return;
      }

      try {
        const data = (await result.response.json()) as {
          choices?: Array<{ message?: { content?: string } }>;
        };
        res.json({
          text: data.choices?.[0]?.message?.content || '',
          model: result.modelUsed,
          remainingToday: result.remainingToday,
        });
      } catch {
        res.status(502).json({
          error: 'Réponse invalide reçue du service IA.',
          remainingToday: result.remainingToday,
        });
      }
    } catch (err) {
      console.error('AI chat error:', err instanceof Error ? err.message : 'unknown');
      if (!res.headersSent) {
        res.status(500).json({ error: 'Erreur interne du service IA.' });
      } else {
        res.end();
      }
    }
  });

  // --- Notifications & Web Push ---
  const pushAuthDeps: PushAuthDeps = {
    verifyLocalAdminBearer: (token: string) => {
      const payload = verifyToken(token);
      return Boolean(payload && payload.role === 'admin');
    },
    verifyLocalUserBearer: (token: string) => {
      const payload = verifyToken(token);
      if (!payload) return null;
      if (payload.role === 'admin') {
        return { userId: 'admin_local', label: 'Administrateur' };
      }
      const code = String(payload.code || '');
      const store = loadStore();
      const rec = store.codes.find((c) => c.code === code);
      if (!rec || computeDisplayStatus(rec) !== 'active') return null;
      const hash = crypto.createHash('sha256').update(code).digest('hex').slice(0, 16);
      return {
        userId: `saas_${hash}`,
        label: rec.candidateName || rec.label || 'Abonné',
      };
    },
  };

  app.get('/api/notifications/status', async (req: Request, res: Response) => {
    try {
      const status = await buildPushStatus(req.headers.authorization, pushAuthDeps);
      res.setHeader('Cache-Control', 'no-store');
      res.json(status);
    } catch (err) {
      console.error('Push status error:', err instanceof Error ? err.message : 'unknown');
      res.status(500).json({ error: 'Impossible de vérifier le statut push.' });
    }
  });

  app.get('/api/notifications/subscribe', async (req: Request, res: Response) => {
    try {
      const user = await verifyAuthenticatedUser(req.headers.authorization, pushAuthDeps);
      if (!user) {
        res.status(401).json({ error: 'Connexion requise pour consulter vos rappels.' });
        return;
      }
      const reminders = await listRemindersForUser(user.userId);
      res.setHeader('Cache-Control', 'no-store');
      res.json({ ok: true, reminders });
    } catch (err) {
      console.error('Reminders list error:', err instanceof Error ? err.message : 'unknown');
      res.status(500).json({ error: 'Impossible de charger vos rappels.' });
    }
  });

  app.post('/api/notifications/subscribe', async (req: Request, res: Response) => {
    try {
      const obj = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;

      if (obj.action === 'snooze') {
        const endpoint = typeof obj.endpoint === 'string' ? obj.endpoint.trim() : '';
        if (!endpoint.startsWith('https://')) {
          res.status(400).json({ error: 'Endpoint invalide.' });
          return;
        }
        const rawMinutes = Number(obj.minutes);
        const minutes = Number.isFinite(rawMinutes)
          ? Math.max(15, Math.min(360, Math.floor(rawMinutes)))
          : 60;
        const snoozeUntilIso = new Date(Date.now() + minutes * 60 * 1000).toISOString();
        const updated = await patchPushSubscription(hashEndpointId(endpoint), { snoozeUntilIso });
        res.json({ ok: true, updated, snoozeUntilIso });
        return;
      }

      if (obj.action === 'answered') {
        const endpoint = typeof obj.endpoint === 'string' ? obj.endpoint.trim() : '';
        if (!endpoint.startsWith('https://')) {
          res.status(400).json({ error: 'Endpoint invalide.' });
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
        res.json({ ok: true, updated, dateKey });
        return;
      }

      if (obj.action === 'test') {
        const parsed = validatePushSubscriptionInput(obj);
        if (parsed.ok === false) {
          res.status(400).json({ error: parsed.error });
          return;
        }
        const retrySecs = checkTestPushRateLimit(parsed.data.id);
        if (retrySecs > 0) {
          res.status(429).json({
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
          res.status(503).json({ error: result.error });
          return;
        }
        res.json({ ok: result.sent > 0, sent: result.sent, failed: result.failed });
        return;
      }

      if (obj.action === 'reminder_create') {
        const user = await verifyAuthenticatedUser(req.headers.authorization, pushAuthDeps);
        if (!user) {
          res.status(401).json({ error: 'Connectez-vous pour programmer un rappel.' });
          return;
        }
        const parsedRem = validateReminderInput(obj, user.userId);
        if (parsedRem.ok === false) {
          res.status(400).json({ error: parsedRem.error });
          return;
        }
        const saved = await saveReminder(parsedRem.data);
        res.status(201).json({ ok: true, reminder: saved });
        return;
      }

      if (obj.action === 'reminder_complete') {
        const user = await verifyAuthenticatedUser(req.headers.authorization, pushAuthDeps);
        if (!user) {
          res.status(401).json({ error: 'Authentification requise.' });
          return;
        }
        const remId = typeof obj.id === 'string' ? obj.id.trim() : '';
        const existing = remId ? await getReminderById(remId) : null;
        if (!existing || existing.userId !== user.userId) {
          res.status(404).json({ error: 'Rappel introuvable.' });
          return;
        }
        const completed = typeof obj.completed === 'boolean' ? obj.completed : true;
        const saved = await saveReminder({ ...existing, completed });
        res.json({ ok: true, reminder: saved });
        return;
      }

      if (obj.action === 'reminder_delete') {
        const user = await verifyAuthenticatedUser(req.headers.authorization, pushAuthDeps);
        if (!user) {
          res.status(401).json({ error: 'Authentification requise.' });
          return;
        }
        const remId = typeof obj.id === 'string' ? obj.id.trim() : '';
        const removed = remId ? await removeReminderForUser(remId, user.userId) : false;
        res.json({ ok: true, removed });
        return;
      }

      const authedUser = await verifyAuthenticatedUser(req.headers.authorization, pushAuthDeps);
      const parsed = validatePushSubscriptionInput(req.body);
      if (parsed.ok === false) {
        res.status(400).json({ error: parsed.error });
        return;
      }
      if (authedUser) {
        parsed.data.userId = authedUser.userId;
        if (!parsed.data.candidateLabel && authedUser.label) {
          parsed.data.candidateLabel = authedUser.label;
        }
      }
      await savePushSubscription(parsed.data);
      res.json({ ok: true, id: parsed.data.id, userId: parsed.data.userId });
    } catch (err) {
      console.error('Push subscribe error:', err instanceof Error ? err.message : 'unknown');
      res.status(500).json({ error: 'Impossible de sauvegarder l’abonnement push.' });
    }
  });

  app.delete('/api/notifications/subscribe', async (req: Request, res: Response) => {
    try {
      const endpoint = typeof req.body?.endpoint === 'string' ? req.body.endpoint.trim() : '';
      if (!endpoint.startsWith('https://')) {
        res.status(400).json({ error: 'Endpoint invalide.' });
        return;
      }
      const removed = await removePushSubscriptionById(hashEndpointId(endpoint));
      res.json({ ok: true, removed });
    } catch (err) {
      console.error('Push unsubscribe error:', err instanceof Error ? err.message : 'unknown');
      res.status(500).json({ error: 'Impossible de supprimer l’abonnement push.' });
    }
  });

  app.post('/api/notifications/send', async (req: Request, res: Response) => {
    try {
      const isAdmin = await verifyAdminCaller(req.headers.authorization, pushAuthDeps);
      if (!isAdmin) {
        res.status(401).json({ error: 'Authentification administrateur requise.' });
        return;
      }
      const parsedPayload = validateBroadcastPayload(req.body);
      if (parsedPayload.ok === false) {
        res.status(400).json({ error: parsedPayload.error });
        return;
      }

      const targetsById = new Map<string, StoredPushSubscription>();
      if (req.body?.targetSubscription) {
        const single = validatePushSubscriptionInput(req.body.targetSubscription);
        if (single.ok === false) {
          res.status(400).json({ error: single.error });
          return;
        }
        targetsById.set(single.data.id, single.data);
      } else {
        const stored = await listPushSubscriptions();
        for (const s of stored) targetsById.set(s.id, s);
        if (Array.isArray(req.body?.subscriptions)) {
          for (const item of req.body.subscriptions.slice(0, 500)) {
            const valid = validatePushSubscriptionInput(item);
            if (valid.ok && !targetsById.has(valid.data.id)) {
              targetsById.set(valid.data.id, valid.data);
            }
          }
        }
      }

      const category = parsedPayload.data.category || 'actualite';
      const filterByTopic = !req.body?.targetSubscription && req.body?.ignoreTopics !== true;
      const targets = Array.from(targetsById.values()).filter((sub) =>
        filterByTopic ? sub.topics.includes(category) : true
      );

      if (targets.length === 0) {
        res.json({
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
        res.status(503).json({ error: result.error, sent: 0, failed: 0, pruned: 0 });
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
      res.json({ ok: true, targeted: targets.length, ...result });
    } catch (err) {
      console.error('Push send error:', err instanceof Error ? err.message : 'unknown');
      res.status(500).json({ error: 'Erreur interne lors de l’envoi push.' });
    }
  });

  app.all('/api/notifications/dispatch', async (req: Request, res: Response) => {
    if (req.method !== 'GET' && req.method !== 'POST') {
      res.setHeader('Allow', 'GET, POST');
      res.status(405).json({ error: 'Méthode non autorisée.' });
      return;
    }
    try {
      const caller = await verifyCronOrAdmin(
        req.headers.authorization,
        req.headers['x-cron-secret'],
        pushAuthDeps
      );
      if (!caller) {
        res.status(401).json({ error: 'En-tête x-cron-secret ou session administrateur requis.' });
        return;
      }
      const rawMode = String(req.query.mode || 'auto');
      const mode =
        rawMode === 'hourly' ||
        rawMode === 'reminders' ||
        rawMode === 'question_du_jour' ||
        rawMode === 'defi_quotidien' ||
        rawMode === 'rappel'
          ? rawMode
          : 'auto';
      const result = await runScheduledDispatch({ mode, trigger: caller });
      res.json({ ok: result.vapidConfigured, trigger: caller, ...result });
    } catch (err) {
      console.error('Push dispatch error:', err instanceof Error ? err.message : 'unknown');
      res.status(500).json({ error: 'Erreur lors de la diffusion automatique.' });
    }
  });

  const httpServer = http.createServer(app);

  if (!IS_PROD) {
    process.env.DISABLE_HMR ??= 'true';
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
        hmr: false,
        watch: null,
        ws: {
          server: httpServer,
        },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(ROOT_DIR, 'dist');
    app.use(express.static(distDir));
    app.get(/^\/(?!api\/).*/, (_req: Request, res: Response) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Concours+ server listening on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
