import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { sendNotification, setVapidDetails } from 'web-push';

export type NotificationCategory =
  | 'question_du_jour'
  | 'defi_quotidien'
  | 'rappel'
  | 'actualite';

export interface StoredPushSubscription {
  id: string;
  endpoint: string;
  keys: {
    p256dh: string;
    auth: string;
  };
  topics: NotificationCategory[];
  reminderHourGmt: number;
  candidateLabel: string;
  updatedAtIso: string;
}

export interface PushBroadcastPayload {
  title: string;
  body: string;
  url: string;
  tag?: string;
  category?: NotificationCategory;
  notifId?: string;
  renotify?: boolean;
}

export interface PushAuthDeps {
  verifyLocalAdminBearer?: (token: string) => boolean;
}

export interface PushStatusSummary {
  vapidConfigured: boolean;
  publicKey: string | null;
  cronConfigured: boolean;
  storageMode: 'upstash' | 'file' | 'memory';
  activeSubscribers?: number;
}

const VALID_TOPICS: NotificationCategory[] = [
  'question_du_jour',
  'defi_quotidien',
  'rappel',
  'actualite',
];

const UPSTASH_HASH_KEY = 'concours_plus:push_subs_v1';
const DATA_DIR = path.resolve(process.cwd(), '.data');
const LOCAL_SUBS_PATH = path.resolve(DATA_DIR, 'push-subscriptions.json');
const ADMIN_EMAIL = 'akericsankara2@gmail.com';

const memoryStore = new Map<string, StoredPushSubscription>();

interface FirebaseConfigMeta {
  projectId: string;
  apiKey: string;
}

let cachedFirebaseMeta: FirebaseConfigMeta | null | undefined;

function getFirebaseMeta(): FirebaseConfigMeta | null {
  if (cachedFirebaseMeta !== undefined) return cachedFirebaseMeta;
  const envProjectId = (
    process.env.FIREBASE_PROJECT_ID ||
    process.env.VITE_FIREBASE_PROJECT_ID ||
    ''
  ).trim();
  const envApiKey = (
    process.env.FIREBASE_WEB_API_KEY ||
    process.env.VITE_FIREBASE_API_KEY ||
    ''
  ).trim();
  if (envProjectId && envApiKey) {
    cachedFirebaseMeta = { projectId: envProjectId, apiKey: envApiKey };
    return cachedFirebaseMeta;
  }
  try {
    const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (fs.existsSync(cfgPath)) {
      const raw = JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as Partial<FirebaseConfigMeta>;
      if (raw.projectId && raw.apiKey) {
        cachedFirebaseMeta = {
          projectId: String(raw.projectId),
          apiKey: String(raw.apiKey),
        };
        return cachedFirebaseMeta;
      }
    }
  } catch {
    // Ignore missing or unreadable config
  }
  cachedFirebaseMeta = null;
  return null;
}

function getUpstashConfig(): { url: string; token: string } | null {
  const url = (process.env.UPSTASH_REDIS_REST_URL || '').trim().replace(/\/+$/, '');
  const token = (process.env.UPSTASH_REDIS_REST_TOKEN || '').trim();
  if (!url || !token || !url.startsWith('https://')) return null;
  return { url, token };
}

function isReadOnlyServerlessEnv(): boolean {
  return Boolean(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME);
}

export function getStorageMode(): 'upstash' | 'file' | 'memory' {
  if (getUpstashConfig()) return 'upstash';
  if (isReadOnlyServerlessEnv()) return 'memory';
  return 'file';
}

export function getVapidConfig(): {
  publicKey: string;
  privateKey: string;
  subject: string;
  configured: boolean;
} {
  const publicKey = (process.env.VAPID_PUBLIC_KEY || '').trim();
  const privateKey = (process.env.VAPID_PRIVATE_KEY || '').trim();
  const subject =
    (process.env.VAPID_SUBJECT || '').trim() || `mailto:${ADMIN_EMAIL}`;
  return {
    publicKey,
    privateKey,
    subject,
    configured: Boolean(publicKey && privateKey),
  };
}

export function isCronConfigured(): boolean {
  return (process.env.CRON_SECRET || '').trim().length >= 12;
}

export function getTodayKeyOuagadougou(date = new Date()): string {
  // Africa/Ouagadougou is permanently UTC+0 (GMT)
  return date.toISOString().slice(0, 10);
}

export function getCurrentHourOuagadougou(date = new Date()): number {
  return date.getUTCHours();
}

export function hashEndpointId(endpoint: string): string {
  return crypto.createHash('sha256').update(endpoint).digest('hex').slice(0, 40);
}

function cleanString(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.replace(/\u0000/g, '').trim().slice(0, maxLen);
}

function safeCompareSecret(provided: string, expected: string): boolean {
  const a = crypto.createHash('sha256').update(provided).digest();
  const b = crypto.createHash('sha256').update(expected).digest();
  return crypto.timingSafeEqual(a, b);
}

function extractBearer(authHeader: string | undefined): string | null {
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice('Bearer '.length).trim();
  return token || null;
}

export async function verifyAdminCaller(
  authHeader: string | undefined,
  deps?: PushAuthDeps
): Promise<boolean> {
  const token = extractBearer(authHeader);
  if (!token) return false;

  if (deps?.verifyLocalAdminBearer && deps.verifyLocalAdminBearer(token)) {
    return true;
  }

  const meta = getFirebaseMeta();
  if (!meta) return false;

  try {
    const url = `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(
      meta.apiKey
    )}`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken: token }),
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return false;
    const data = (await res.json()) as {
      users?: Array<{
        localId?: string;
        email?: string;
        emailVerified?: boolean;
      }>;
    };
    const user = data.users?.[0];
    return Boolean(
      user?.localId &&
        user.emailVerified === true &&
        user.email?.toLowerCase() === ADMIN_EMAIL
    );
  } catch {
    return false;
  }
}

export async function verifyCronOrAdmin(
  authHeader: string | undefined,
  deps?: PushAuthDeps
): Promise<'cron' | 'admin' | null> {
  const token = extractBearer(authHeader);
  if (!token) return null;

  const cronSecret = (process.env.CRON_SECRET || '').trim();
  if (cronSecret.length >= 12 && safeCompareSecret(token, cronSecret)) {
    return 'cron';
  }

  const isAdmin = await verifyAdminCaller(authHeader, deps);
  return isAdmin ? 'admin' : null;
}

export function validatePushSubscriptionInput(
  raw: unknown
): { ok: true; data: StoredPushSubscription } | { ok: false; error: string } {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, error: 'Objet abonnement invalide.' };
  }
  const obj = raw as Record<string, unknown>;
  const sub =
    obj.subscription && typeof obj.subscription === 'object'
      ? (obj.subscription as Record<string, unknown>)
      : obj;

  const endpoint = cleanString(sub.endpoint, 600);
  if (!endpoint.startsWith('https://') || endpoint.length < 12) {
    return { ok: false, error: 'Endpoint Web Push invalide.' };
  }

  const keysObj =
    sub.keys && typeof sub.keys === 'object'
      ? (sub.keys as Record<string, unknown>)
      : null;
  const p256dh = cleanString(keysObj?.p256dh ?? obj.p256dh, 240);
  const auth = cleanString(keysObj?.auth ?? obj.auth, 120);
  if (p256dh.length < 16 || auth.length < 8) {
    return { ok: false, error: 'Clés de chiffrement Web Push manquantes.' };
  }

  const rawTopics = Array.isArray(obj.topics) ? obj.topics : VALID_TOPICS;
  const topics = Array.from(
    new Set(
      rawTopics.filter(
        (t): t is NotificationCategory =>
          typeof t === 'string' && VALID_TOPICS.includes(t as NotificationCategory)
      )
    )
  );

  const rawHour = Number(obj.reminderHourGmt);
  const reminderHourGmt =
    Number.isFinite(rawHour) && rawHour >= 0 && rawHour <= 23
      ? Math.floor(rawHour)
      : 7;

  const candidateLabel = cleanString(obj.candidateLabel, 80);

  return {
    ok: true,
    data: {
      id: hashEndpointId(endpoint),
      endpoint,
      keys: { p256dh, auth },
      topics: topics.length > 0 ? topics : [...VALID_TOPICS],
      reminderHourGmt,
      candidateLabel,
      updatedAtIso: new Date().toISOString(),
    },
  };
}

export function validateBroadcastPayload(
  raw: unknown
): { ok: true; data: PushBroadcastPayload } | { ok: false; error: string } {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, error: 'Payload de notification invalide.' };
  }
  const obj = raw as Record<string, unknown>;
  const title = cleanString(obj.title, 120);
  const body = cleanString(obj.body, 500);
  if (title.length < 2 || body.length < 2) {
    return { ok: false, error: 'Titre et message requis.' };
  }
  const rawUrl = cleanString(obj.url, 200);
  const url = rawUrl.startsWith('/') ? rawUrl : '/?open=news';
  const rawCat = cleanString(obj.category, 40);
  const category = VALID_TOPICS.includes(rawCat as NotificationCategory)
    ? (rawCat as NotificationCategory)
    : 'actualite';
  const tag = cleanString(obj.tag, 80) || `cp-${category}-${getTodayKeyOuagadougou()}`;
  const notifId = cleanString(obj.notifId, 128);

  return {
    ok: true,
    data: {
      title,
      body,
      url,
      tag,
      category,
      notifId: notifId || undefined,
      renotify: Boolean(obj.renotify),
    },
  };
}

// --- Storage helpers (Upstash Redis REST -> local JSON file -> memory) ---

async function upstashExec(command: unknown[]): Promise<unknown> {
  const cfg = getUpstashConfig();
  if (!cfg) return null;
  const res = await fetch(cfg.url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${cfg.token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(command),
    signal: AbortSignal.timeout(5000),
  });
  if (!res.ok) {
    throw new Error(`Upstash REST error (${res.status})`);
  }
  const json = (await res.json()) as { result?: unknown; error?: string };
  if (json.error) {
    throw new Error(json.error);
  }
  return json.result;
}

function readLocalSubs(): Record<string, StoredPushSubscription> {
  try {
    if (!fs.existsSync(LOCAL_SUBS_PATH)) return {};
    const parsed = JSON.parse(fs.readFileSync(LOCAL_SUBS_PATH, 'utf8'));
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeLocalSubs(map: Record<string, StoredPushSubscription>): void {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const tmpPath = path.resolve(DATA_DIR, `push-subscriptions.${process.pid}.tmp`);
  fs.writeFileSync(tmpPath, JSON.stringify(map, null, 2), 'utf8');
  fs.renameSync(tmpPath, LOCAL_SUBS_PATH);
}

export async function savePushSubscription(sub: StoredPushSubscription): Promise<void> {
  const mode = getStorageMode();
  if (mode === 'upstash') {
    await upstashExec(['HSET', UPSTASH_HASH_KEY, sub.id, JSON.stringify(sub)]);
    return;
  }
  if (mode === 'file') {
    const map = readLocalSubs();
    map[sub.id] = sub;
    writeLocalSubs(map);
    return;
  }
  memoryStore.set(sub.id, sub);
}

export async function removePushSubscriptionById(id: string): Promise<boolean> {
  const mode = getStorageMode();
  if (mode === 'upstash') {
    const result = await upstashExec(['HDEL', UPSTASH_HASH_KEY, id]);
    return Number(result) > 0;
  }
  if (mode === 'file') {
    const map = readLocalSubs();
    if (!(id in map)) return false;
    delete map[id];
    writeLocalSubs(map);
    return true;
  }
  return memoryStore.delete(id);
}

export async function listPushSubscriptions(): Promise<StoredPushSubscription[]> {
  const mode = getStorageMode();
  if (mode === 'upstash') {
    const result = await upstashExec(['HGETALL', UPSTASH_HASH_KEY]);
    const list: StoredPushSubscription[] = [];
    if (Array.isArray(result)) {
      for (let i = 1; i < result.length; i += 2) {
        const raw = result[i];
        if (typeof raw === 'string') {
          try {
            const parsed = JSON.parse(raw) as StoredPushSubscription;
            if (parsed?.endpoint && parsed?.keys?.p256dh && parsed?.keys?.auth) {
              list.push(parsed);
            }
          } catch {
            // Skip malformed record
          }
        }
      }
    }
    return list;
  }
  if (mode === 'file') {
    return Object.values(readLocalSubs());
  }
  return Array.from(memoryStore.values());
}

export async function buildPushStatus(
  authHeader: string | undefined,
  deps?: PushAuthDeps
): Promise<PushStatusSummary> {
  const vapid = getVapidConfig();
  const isAdmin = await verifyAdminCaller(authHeader, deps);
  const summary: PushStatusSummary = {
    vapidConfigured: vapid.configured,
    publicKey: vapid.configured ? vapid.publicKey : null,
    cronConfigured: isCronConfigured(),
    storageMode: getStorageMode(),
  };
  if (isAdmin) {
    try {
      const subs = await listPushSubscriptions();
      summary.activeSubscribers = subs.length;
    } catch {
      summary.activeSubscribers = 0;
    }
  }
  return summary;
}

export async function sendPushBatch(
  targets: StoredPushSubscription[],
  payload: PushBroadcastPayload
): Promise<{
  sent: number;
  failed: number;
  pruned: number;
  error?: string;
}> {
  const vapid = getVapidConfig();
  if (!vapid.configured) {
    return {
      sent: 0,
      failed: 0,
      pruned: 0,
      error:
        'Variables VAPID_PUBLIC_KEY et VAPID_PRIVATE_KEY non configurées sur le serveur.',
    };
  }

  setVapidDetails(vapid.subject, vapid.publicKey, vapid.privateKey);
  const bodyStr = JSON.stringify(payload);

  let sent = 0;
  let failed = 0;
  let pruned = 0;

  const CHUNK_SIZE = 20;
  for (let i = 0; i < targets.length; i += CHUNK_SIZE) {
    const slice = targets.slice(i, i + CHUNK_SIZE);
    await Promise.all(
      slice.map(async (sub) => {
        try {
          await sendNotification(
            {
              endpoint: sub.endpoint,
              keys: sub.keys,
            },
            bodyStr,
            { TTL: 60 * 60 * 12 }
          );
          sent += 1;
        } catch (err) {
          const statusCode =
            typeof err === 'object' && err !== null && 'statusCode' in err
              ? Number((err as { statusCode?: unknown }).statusCode)
              : 0;
          if (statusCode === 404 || statusCode === 410) {
            pruned += 1;
            try {
              await removePushSubscriptionById(sub.id);
            } catch {
              // Ignore pruning failure
            }
          } else {
            failed += 1;
          }
        }
      })
    );
  }

  return { sent, failed, pruned };
}

export async function runScheduledDispatch(options?: {
  mode?: 'auto' | 'question_du_jour' | 'defi_quotidien' | 'rappel';
}): Promise<{
  dateKey: string;
  hourGmt: number;
  vapidConfigured: boolean;
  totalSubscribers: number;
  dispatched: Array<{ category: NotificationCategory; sent: number; failed: number; pruned: number }>;
  error?: string;
}> {
  const dateKey = getTodayKeyOuagadougou();
  const hourGmt = getCurrentHourOuagadougou();
  const vapid = getVapidConfig();

  if (!vapid.configured) {
    return {
      dateKey,
      hourGmt,
      vapidConfigured: false,
      totalSubscribers: 0,
      dispatched: [],
      error: 'Clés VAPID absentes : envoi push ignoré.',
    };
  }

  const allSubs = await listPushSubscriptions();
  const mode = options?.mode || 'auto';
  const dispatched: Array<{
    category: NotificationCategory;
    sent: number;
    failed: number;
    pruned: number;
  }> = [];

  if (mode === 'auto' || mode === 'question_du_jour') {
    const qTargets = allSubs.filter((s) => s.topics.includes('question_du_jour'));
    if (qTargets.length > 0) {
      const res = await sendPushBatch(qTargets, {
        title: 'Question du jour · Concours+',
        body: `Votre QCM quotidien du ${dateKey} est disponible. Testez vos connaissances en 1 minute.`,
        url: '/?open=daily-question',
        tag: `cp-qdj-${dateKey}`,
        category: 'question_du_jour',
      });
      dispatched.push({ category: 'question_du_jour', sent: res.sent, failed: res.failed, pruned: res.pruned });
    }
  }

  if (mode === 'defi_quotidien' || (mode === 'auto' && hourGmt >= 16)) {
    const cTargets = allSubs.filter((s) => s.topics.includes('defi_quotidien'));
    if (cTargets.length > 0) {
      const res = await sendPushBatch(cTargets, {
        title: 'Défi quotidien · Concours+',
        body: 'Le défi chronométré du jour est prêt (5 à 10 QCM). Relevez-le maintenant.',
        url: '/?open=daily-challenge',
        tag: `cp-defi-${dateKey}`,
        category: 'defi_quotidien',
      });
      dispatched.push({ category: 'defi_quotidien', sent: res.sent, failed: res.failed, pruned: res.pruned });
    }
  }

  if (mode === 'rappel' || (mode === 'auto' && hourGmt >= 16)) {
    const rTargets = allSubs.filter((s) => s.topics.includes('rappel'));
    if (rTargets.length > 0) {
      const res = await sendPushBatch(rTargets, {
        title: 'Rappel de révision · Concours+',
        body: 'Gardez le rythme aujourd’hui : 10 minutes suffisent pour consolider vos acquis.',
        url: '/?open=review',
        tag: `cp-rappel-${dateKey}`,
        category: 'rappel',
      });
      dispatched.push({ category: 'rappel', sent: res.sent, failed: res.failed, pruned: res.pruned });
    }
  }

  return {
    dateKey,
    hourGmt,
    vapidConfigured: true,
    totalSubscribers: allSubs.length,
    dispatched,
  };
}
