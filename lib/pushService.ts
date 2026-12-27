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
  userId: string;
  endpoint: string;
  keys: {
    p256dh: string;
    auth: string;
  };
  topics: NotificationCategory[];
  reminderHourGmt: number;
  followUpEnabled: boolean;
  followUpHourGmt: number;
  activeDays: number[]; // 0 = Dim, 1 = Lun ... 6 = Sam
  lastDailyAnsweredDate: string;
  snoozeUntilIso: string;
  lastDailySentDate: string;
  lastFollowUpSentDate: string;
  lastChallengeSentDate: string;
  candidateLabel: string;
  updatedAtIso: string;
}

export type ReminderRecurrence = 'none' | 'daily' | 'weekly';

export interface StoredReminder {
  id: string;
  userId: string;
  title: string;
  body: string;
  remindAtIso: string;
  recurrence: ReminderRecurrence;
  notified: boolean;
  notifiedAtIso: string;
  completed: boolean;
  url: string;
  createdAtIso: string;
  updatedAtIso: string;
}

export interface PushActionButton {
  action: string;
  title: string;
}

export interface PushBroadcastPayload {
  title: string;
  body: string;
  url: string;
  tag?: string;
  category?: NotificationCategory;
  notifId?: string;
  renotify?: boolean;
  actions?: PushActionButton[];
}

export interface PushDispatchLog {
  id: string;
  atIso: string;
  dateKey: string;
  hourGmt: number;
  mode: string;
  trigger: 'cron' | 'admin' | 'manual' | 'test';
  targeted: number;
  sent: number;
  failed: number;
  pruned: number;
  previewTitle: string;
}

export interface PushAuthDeps {
  verifyLocalAdminBearer?: (token: string) => boolean;
  verifyLocalUserBearer?: (token: string) => { userId: string; label: string } | null;
}

export interface PushStatusSummary {
  vapidConfigured: boolean;
  publicKey: string | null;
  cronConfigured: boolean;
  storageMode: 'upstash' | 'file' | 'memory';
  activeSubscribers?: number;
  lastDispatch?: PushDispatchLog | null;
  recentLogs?: PushDispatchLog[];
}

export interface DailyContentSnapshot {
  dateKey: string;
  dailyQuestionPreview: string;
  dailyQuestionSubject: string;
  dailyQuestionNote: string;
  pushTitle: string;
  pushBody: string;
  pushSendHourGmt: number | null;
  challengeTitle: string;
}

const VALID_TOPICS: NotificationCategory[] = [
  'question_du_jour',
  'defi_quotidien',
  'rappel',
  'actualite',
];

const ALL_WEEKDAYS = [1, 2, 3, 4, 5, 6, 0];
const UPSTASH_HASH_KEY = 'concours_plus:push_subs_v1';
const UPSTASH_LOGS_KEY = 'concours_plus:push_logs_v1';
const UPSTASH_REMINDERS_KEY = 'concours_plus:reminders_v1';
const DATA_DIR = path.resolve(process.cwd(), '.data');
const LOCAL_SUBS_PATH = path.resolve(DATA_DIR, 'push-subscriptions.json');
const LOCAL_LOGS_PATH = path.resolve(DATA_DIR, 'push-dispatch-logs.json');
const LOCAL_REMINDERS_PATH = path.resolve(DATA_DIR, 'push-reminders.json');
const ADMIN_EMAIL = 'akericsankara2@gmail.com';
const MAX_LOGS = 30;
const MAX_REMINDERS_PER_USER = 50;

const memoryStore = new Map<string, StoredPushSubscription>();
const memoryLogs: PushDispatchLog[] = [];
const memoryReminders = new Map<string, StoredReminder>();
const testRateLimit = new Map<string, number>();

interface FirebaseConfigMeta {
  projectId: string;
  apiKey: string;
  databaseId: string;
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
  const envDbId = (
    process.env.FIREBASE_DATABASE_ID ||
    process.env.VITE_FIREBASE_DATABASE_ID ||
    ''
  ).trim();
  if (envProjectId && envApiKey) {
    cachedFirebaseMeta = {
      projectId: envProjectId,
      apiKey: envApiKey,
      databaseId: envDbId || '(default)',
    };
    return cachedFirebaseMeta;
  }
  try {
    const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (fs.existsSync(cfgPath)) {
      const raw = JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as {
        projectId?: string;
        apiKey?: string;
        firestoreDatabaseId?: string;
      };
      if (raw.projectId && raw.apiKey) {
        cachedFirebaseMeta = {
          projectId: String(raw.projectId),
          apiKey: String(raw.apiKey),
          databaseId: String(raw.firestoreDatabaseId || '(default)'),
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

export function getCurrentWeekdayOuagadougou(date = new Date()): number {
  return date.getUTCDay(); // 0 = Dim, 1 = Lun ... 6 = Sam
}

export function formatShortFrDate(dateKey: string): string {
  const parts = dateKey.split('-');
  if (parts.length !== 3) return dateKey;
  const parsed = new Date(
    Date.UTC(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]))
  );
  try {
    return new Intl.DateTimeFormat('fr-FR', {
      day: 'numeric',
      month: 'short',
      timeZone: 'UTC',
    }).format(parsed);
  } catch {
    return dateKey;
  }
}

export function hashEndpointId(endpoint: string): string {
  return crypto.createHash('sha256').update(endpoint).digest('hex').slice(0, 40);
}

function cleanString(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.replace(/\u0000/g, '').trim().slice(0, maxLen);
}

function isValidDateKey(value: string): boolean {
  return /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(value);
}

function normalizeActiveDays(raw: unknown): number[] {
  if (!Array.isArray(raw)) return [...ALL_WEEKDAYS];
  const filtered = Array.from(
    new Set(
      raw
        .map((n) => Number(n))
        .filter((n) => Number.isInteger(n) && n >= 0 && n <= 6)
    )
  ).slice(0, 7);
  return filtered.length > 0 ? filtered : [...ALL_WEEKDAYS];
}

function normalizeHour(raw: unknown, fallback: number): number {
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 && n <= 23 ? Math.floor(n) : fallback;
}

function normalizeSub(sub: StoredPushSubscription): StoredPushSubscription {
  return {
    ...sub,
    userId: cleanString(sub.userId, 128) || 'anon',
    topics:
      Array.isArray(sub.topics) && sub.topics.length > 0
        ? sub.topics.filter((t): t is NotificationCategory => VALID_TOPICS.includes(t))
        : [...VALID_TOPICS],
    reminderHourGmt: normalizeHour(sub.reminderHourGmt, 7),
    followUpEnabled: typeof sub.followUpEnabled === 'boolean' ? sub.followUpEnabled : true,
    followUpHourGmt: normalizeHour(sub.followUpHourGmt, 18),
    activeDays: normalizeActiveDays(sub.activeDays),
    lastDailyAnsweredDate:
      typeof sub.lastDailyAnsweredDate === 'string' && isValidDateKey(sub.lastDailyAnsweredDate)
        ? sub.lastDailyAnsweredDate
        : '',
    snoozeUntilIso: typeof sub.snoozeUntilIso === 'string' ? sub.snoozeUntilIso : '',
    lastDailySentDate:
      typeof sub.lastDailySentDate === 'string' && isValidDateKey(sub.lastDailySentDate)
        ? sub.lastDailySentDate
        : '',
    lastFollowUpSentDate:
      typeof sub.lastFollowUpSentDate === 'string' && isValidDateKey(sub.lastFollowUpSentDate)
        ? sub.lastFollowUpSentDate
        : '',
    lastChallengeSentDate:
      typeof sub.lastChallengeSentDate === 'string' && isValidDateKey(sub.lastChallengeSentDate)
        ? sub.lastChallengeSentDate
        : '',
    candidateLabel: cleanString(sub.candidateLabel, 80),
  };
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

export function checkTestPushRateLimit(key: string): number {
  const now = Date.now();
  const last = testRateLimit.get(key) || 0;
  const cooldownMs = 60 * 1000;
  if (now - last < cooldownMs) {
    return Math.ceil((cooldownMs - (now - last)) / 1000);
  }
  testRateLimit.set(key, now);
  return 0;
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

/**
 * Identifie l'utilisateur authentifié (Firebase ID token ou jeton SaaS abonné/admin).
 * Garantit qu'un utilisateur ne peut consulter ou modifier que ses propres abonnements et rappels.
 */
export async function verifyAuthenticatedUser(
  authHeader: string | undefined,
  deps?: PushAuthDeps
): Promise<{ userId: string; isAdmin: boolean; label: string } | null> {
  const token = extractBearer(authHeader);
  if (!token) return null;

  if (deps?.verifyLocalAdminBearer && deps.verifyLocalAdminBearer(token)) {
    return { userId: 'admin_local', isAdmin: true, label: 'Administrateur' };
  }

  if (deps?.verifyLocalUserBearer) {
    const localUser = deps.verifyLocalUserBearer(token);
    if (localUser) {
      return { userId: localUser.userId, isAdmin: false, label: localUser.label };
    }
  }

  const meta = getFirebaseMeta();
  if (!meta) return null;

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
    if (!res.ok) return null;
    const data = (await res.json()) as {
      users?: Array<{
        localId?: string;
        displayName?: string;
        email?: string;
        emailVerified?: boolean;
      }>;
    };
    const user = data.users?.[0];
    if (!user?.localId) return null;
    const isAdmin = Boolean(
      user.emailVerified === true && user.email?.toLowerCase() === ADMIN_EMAIL
    );
    return {
      userId: user.localId,
      isAdmin,
      label: cleanString(user.displayName || user.email || '', 80),
    };
  } catch {
    return null;
  }
}

/**
 * Vérifie le secret partagé envoyé via l'en-tête "x-cron-secret" (prioritaire)
 * ou "Authorization: Bearer <CRON_SECRET>", ou une session administrateur.
 */
export async function verifyCronOrAdmin(
  authHeader: string | undefined,
  cronHeader?: string | string[] | undefined,
  deps?: PushAuthDeps
): Promise<'cron' | 'admin' | null> {
  const cronSecret = (process.env.CRON_SECRET || '').trim();
  const rawCronHeader = Array.isArray(cronHeader) ? cronHeader[0] : cronHeader;
  const xCronSecret = typeof rawCronHeader === 'string' ? rawCronHeader.trim() : '';

  if (cronSecret.length >= 12 && xCronSecret && safeCompareSecret(xCronSecret, cronSecret)) {
    return 'cron';
  }

  const token = extractBearer(authHeader);
  if (!token) return null;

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

  const reminderHourGmt = normalizeHour(obj.reminderHourGmt, 7);
  const followUpEnabled =
    typeof obj.followUpEnabled === 'boolean' ? obj.followUpEnabled : true;
  const followUpHourGmt = normalizeHour(obj.followUpHourGmt, 18);
  const activeDays = normalizeActiveDays(obj.activeDays);
  const rawAnswered = cleanString(obj.lastDailyAnsweredDate, 10);
  const lastDailyAnsweredDate = isValidDateKey(rawAnswered) ? rawAnswered : '';
  const rawUserId = cleanString(obj.userId, 128).replace(/[^a-zA-Z0-9_\-:]/g, '');
  const userId = rawUserId || 'anon';
  const candidateLabel = cleanString(obj.candidateLabel, 80);

  return {
    ok: true,
    data: {
      id: hashEndpointId(endpoint),
      userId,
      endpoint,
      keys: { p256dh, auth },
      topics: topics.length > 0 ? topics : [...VALID_TOPICS],
      reminderHourGmt,
      followUpEnabled,
      followUpHourGmt,
      activeDays,
      lastDailyAnsweredDate,
      snoozeUntilIso: '',
      lastDailySentDate: '',
      lastFollowUpSentDate: '',
      lastChallengeSentDate: '',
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

// --- Firestore public REST read for daily_content/{dateKey} ---

function readFsString(fields: Record<string, unknown>, key: string): string {
  const entry = fields[key];
  if (entry && typeof entry === 'object' && 'stringValue' in entry) {
    return String((entry as { stringValue?: unknown }).stringValue || '').trim();
  }
  return '';
}

function readFsInt(fields: Record<string, unknown>, key: string): number | null {
  const entry = fields[key];
  if (entry && typeof entry === 'object' && 'integerValue' in entry) {
    const parsed = Number((entry as { integerValue?: unknown }).integerValue);
    if (Number.isInteger(parsed)) return parsed;
  }
  return null;
}

export async function fetchDailyContentFromFirestore(
  dateKey: string
): Promise<DailyContentSnapshot | null> {
  if (!isValidDateKey(dateKey)) return null;
  const meta = getFirebaseMeta();
  if (!meta) return null;

  try {
    const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
      meta.projectId
    )}/databases/${encodeURIComponent(meta.databaseId)}/documents/daily_content/${encodeURIComponent(
      dateKey
    )}?key=${encodeURIComponent(meta.apiKey)}`;
    const res = await fetch(url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(3500),
    });
    if (!res.ok) return null;
    const doc = (await res.json()) as { fields?: Record<string, unknown> };
    const fields = doc.fields;
    if (!fields || typeof fields !== 'object') return null;
    const rawHour = readFsInt(fields, 'pushSendHourGmt');
    return {
      dateKey,
      dailyQuestionPreview: readFsString(fields, 'dailyQuestionPreview').slice(0, 240),
      dailyQuestionSubject: readFsString(fields, 'dailyQuestionSubject').slice(0, 60),
      dailyQuestionNote: readFsString(fields, 'dailyQuestionNote').slice(0, 160),
      pushTitle: readFsString(fields, 'pushTitle').slice(0, 120),
      pushBody: readFsString(fields, 'pushBody').slice(0, 300),
      pushSendHourGmt: rawHour !== null && rawHour >= 0 && rawHour <= 23 ? rawHour : null,
      challengeTitle: readFsString(fields, 'challengeTitle').slice(0, 120),
    };
  } catch {
    return null;
  }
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

function readLocalLogs(): PushDispatchLog[] {
  try {
    if (!fs.existsSync(LOCAL_LOGS_PATH)) return [];
    const parsed = JSON.parse(fs.readFileSync(LOCAL_LOGS_PATH, 'utf8'));
    return Array.isArray(parsed) ? (parsed as PushDispatchLog[]).slice(0, MAX_LOGS) : [];
  } catch {
    return [];
  }
}

function writeLocalLogs(logs: PushDispatchLog[]): void {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const tmpPath = path.resolve(DATA_DIR, `push-dispatch-logs.${process.pid}.tmp`);
  fs.writeFileSync(tmpPath, JSON.stringify(logs.slice(0, MAX_LOGS), null, 2), 'utf8');
  fs.renameSync(tmpPath, LOCAL_LOGS_PATH);
}

export async function appendDispatchLog(log: PushDispatchLog): Promise<void> {
  const mode = getStorageMode();
  try {
    if (mode === 'upstash') {
      await upstashExec(['LPUSH', UPSTASH_LOGS_KEY, JSON.stringify(log)]);
      await upstashExec(['LTRIM', UPSTASH_LOGS_KEY, 0, MAX_LOGS - 1]);
      return;
    }
    if (mode === 'file') {
      const current = readLocalLogs();
      writeLocalLogs([log, ...current].slice(0, MAX_LOGS));
      return;
    }
    memoryLogs.unshift(log);
    if (memoryLogs.length > MAX_LOGS) memoryLogs.length = MAX_LOGS;
  } catch {
    // Non-blocking log persistence failure
  }
}

export async function listDispatchLogs(): Promise<PushDispatchLog[]> {
  const mode = getStorageMode();
  try {
    if (mode === 'upstash') {
      const raw = await upstashExec(['LRANGE', UPSTASH_LOGS_KEY, 0, MAX_LOGS - 1]);
      if (!Array.isArray(raw)) return [];
      const out: PushDispatchLog[] = [];
      for (const item of raw) {
        if (typeof item === 'string') {
          try {
            out.push(JSON.parse(item) as PushDispatchLog);
          } catch {
            // Skip malformed log
          }
        }
      }
      return out;
    }
    if (mode === 'file') {
      return readLocalLogs();
    }
    return [...memoryLogs];
  } catch {
    return [];
  }
}

export async function getPushSubscriptionById(
  id: string
): Promise<StoredPushSubscription | null> {
  const mode = getStorageMode();
  if (mode === 'upstash') {
    const raw = await upstashExec(['HGET', UPSTASH_HASH_KEY, id]);
    if (typeof raw !== 'string') return null;
    try {
      return normalizeSub(JSON.parse(raw) as StoredPushSubscription);
    } catch {
      return null;
    }
  }
  if (mode === 'file') {
    const map = readLocalSubs();
    return map[id] ? normalizeSub(map[id]) : null;
  }
  const found = memoryStore.get(id);
  return found ? normalizeSub(found) : null;
}

export async function savePushSubscription(sub: StoredPushSubscription): Promise<void> {
  // Preserve server-side send tracking fields on preference updates
  const existing = await getPushSubscriptionById(sub.id).catch(() => null);
  const merged = normalizeSub({
    ...sub,
    lastDailyAnsweredDate:
      sub.lastDailyAnsweredDate || existing?.lastDailyAnsweredDate || '',
    snoozeUntilIso: existing?.snoozeUntilIso || sub.snoozeUntilIso || '',
    lastDailySentDate: existing?.lastDailySentDate || '',
    lastFollowUpSentDate: existing?.lastFollowUpSentDate || '',
    lastChallengeSentDate: existing?.lastChallengeSentDate || '',
    updatedAtIso: new Date().toISOString(),
  });

  const mode = getStorageMode();
  if (mode === 'upstash') {
    await upstashExec(['HSET', UPSTASH_HASH_KEY, merged.id, JSON.stringify(merged)]);
    return;
  }
  if (mode === 'file') {
    const map = readLocalSubs();
    map[merged.id] = merged;
    writeLocalSubs(map);
    return;
  }
  memoryStore.set(merged.id, merged);
}

export async function patchPushSubscription(
  id: string,
  patch: Partial<
    Pick<
      StoredPushSubscription,
      | 'lastDailyAnsweredDate'
      | 'snoozeUntilIso'
      | 'lastDailySentDate'
      | 'lastFollowUpSentDate'
      | 'lastChallengeSentDate'
    >
  >
): Promise<boolean> {
  const existing = await getPushSubscriptionById(id);
  if (!existing) return false;
  const next = normalizeSub({
    ...existing,
    ...patch,
    updatedAtIso: new Date().toISOString(),
  });
  const mode = getStorageMode();
  if (mode === 'upstash') {
    await upstashExec(['HSET', UPSTASH_HASH_KEY, next.id, JSON.stringify(next)]);
    return true;
  }
  if (mode === 'file') {
    const map = readLocalSubs();
    map[next.id] = next;
    writeLocalSubs(map);
    return true;
  }
  memoryStore.set(next.id, next);
  return true;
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
              list.push(normalizeSub(parsed));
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
    return Object.values(readLocalSubs()).map(normalizeSub);
  }
  return Array.from(memoryStore.values()).map(normalizeSub);
}

// --- Personal scheduled reminders storage (Upstash -> local file -> memory) ---

function readLocalReminders(): Record<string, StoredReminder> {
  try {
    if (!fs.existsSync(LOCAL_REMINDERS_PATH)) return {};
    const parsed = JSON.parse(fs.readFileSync(LOCAL_REMINDERS_PATH, 'utf8'));
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, StoredReminder>) : {};
  } catch {
    return {};
  }
}

function writeLocalReminders(map: Record<string, StoredReminder>): void {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const tmpPath = path.resolve(DATA_DIR, `push-reminders.${process.pid}.tmp`);
  fs.writeFileSync(tmpPath, JSON.stringify(map, null, 2), 'utf8');
  fs.renameSync(tmpPath, LOCAL_REMINDERS_PATH);
}

function normalizeReminder(raw: StoredReminder): StoredReminder {
  const rec: ReminderRecurrence =
    raw.recurrence === 'daily' || raw.recurrence === 'weekly' ? raw.recurrence : 'none';
  return {
    id: cleanString(raw.id, 128),
    userId: cleanString(raw.userId, 128),
    title: cleanString(raw.title, 120),
    body: cleanString(raw.body, 400),
    remindAtIso: cleanString(raw.remindAtIso, 40),
    recurrence: rec,
    notified: Boolean(raw.notified),
    notifiedAtIso: cleanString(raw.notifiedAtIso, 40),
    completed: Boolean(raw.completed),
    url: typeof raw.url === 'string' && raw.url.startsWith('/') ? raw.url.slice(0, 200) : '/?open=daily-question',
    createdAtIso: cleanString(raw.createdAtIso, 40) || new Date().toISOString(),
    updatedAtIso: cleanString(raw.updatedAtIso, 40) || new Date().toISOString(),
  };
}

export function validateReminderInput(
  raw: unknown,
  userId: string
): { ok: true; data: StoredReminder } | { ok: false; error: string } {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, error: 'Données du rappel invalides.' };
  }
  const obj = raw as Record<string, unknown>;
  const title = cleanString(obj.title, 120);
  if (title.length < 2) {
    return { ok: false, error: 'Le titre du rappel doit contenir au moins 2 caractères.' };
  }
  const body = cleanString(obj.body, 400);
  const rawRemindAt = cleanString(obj.remindAtIso, 40);
  const parsedMs = Date.parse(rawRemindAt);
  if (!Number.isFinite(parsedMs)) {
    return { ok: false, error: 'Date et heure du rappel invalides.' };
  }
  const recurrence: ReminderRecurrence =
    obj.recurrence === 'daily' || obj.recurrence === 'weekly' ? obj.recurrence : 'none';
  const rawUrl = cleanString(obj.url, 200);
  const url = rawUrl.startsWith('/') ? rawUrl : '/?open=daily-question';
  const nowIso = new Date().toISOString();
  const id = `rem-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;

  return {
    ok: true,
    data: {
      id,
      userId: cleanString(userId, 128),
      title,
      body,
      remindAtIso: new Date(parsedMs).toISOString(),
      recurrence,
      notified: false,
      notifiedAtIso: '',
      completed: false,
      url,
      createdAtIso: nowIso,
      updatedAtIso: nowIso,
    },
  };
}

export async function listAllReminders(): Promise<StoredReminder[]> {
  const mode = getStorageMode();
  if (mode === 'upstash') {
    const result = await upstashExec(['HGETALL', UPSTASH_REMINDERS_KEY]);
    const list: StoredReminder[] = [];
    if (Array.isArray(result)) {
      for (let i = 1; i < result.length; i += 2) {
        const raw = result[i];
        if (typeof raw === 'string') {
          try {
            const parsed = JSON.parse(raw) as StoredReminder;
            if (parsed?.id && parsed?.userId && parsed?.remindAtIso) {
              list.push(normalizeReminder(parsed));
            }
          } catch {
            // Skip malformed reminder
          }
        }
      }
    }
    return list;
  }
  if (mode === 'file') {
    return Object.values(readLocalReminders()).map(normalizeReminder);
  }
  return Array.from(memoryReminders.values()).map(normalizeReminder);
}

export async function listRemindersForUser(userId: string): Promise<StoredReminder[]> {
  const all = await listAllReminders();
  return all
    .filter((r) => r.userId === userId)
    .sort((a, b) => Date.parse(a.remindAtIso) - Date.parse(b.remindAtIso));
}

export async function saveReminder(reminder: StoredReminder): Promise<StoredReminder> {
  const existingForUser = await listRemindersForUser(reminder.userId);
  if (existingForUser.length >= MAX_REMINDERS_PER_USER && !existingForUser.some((r) => r.id === reminder.id)) {
    throw new Error('Limite de 50 rappels atteinte. Supprimez d’anciens rappels.');
  }
  const clean = normalizeReminder({ ...reminder, updatedAtIso: new Date().toISOString() });
  const mode = getStorageMode();
  if (mode === 'upstash') {
    await upstashExec(['HSET', UPSTASH_REMINDERS_KEY, clean.id, JSON.stringify(clean)]);
    return clean;
  }
  if (mode === 'file') {
    const map = readLocalReminders();
    map[clean.id] = clean;
    writeLocalReminders(map);
    return clean;
  }
  memoryReminders.set(clean.id, clean);
  return clean;
}

export async function getReminderById(id: string): Promise<StoredReminder | null> {
  const mode = getStorageMode();
  if (mode === 'upstash') {
    const raw = await upstashExec(['HGET', UPSTASH_REMINDERS_KEY, id]);
    if (typeof raw !== 'string') return null;
    try {
      return normalizeReminder(JSON.parse(raw) as StoredReminder);
    } catch {
      return null;
    }
  }
  if (mode === 'file') {
    const map = readLocalReminders();
    return map[id] ? normalizeReminder(map[id]) : null;
  }
  const found = memoryReminders.get(id);
  return found ? normalizeReminder(found) : null;
}

export async function removeReminderForUser(id: string, userId: string): Promise<boolean> {
  const existing = await getReminderById(id);
  if (!existing || existing.userId !== userId) return false;
  const mode = getStorageMode();
  if (mode === 'upstash') {
    const result = await upstashExec(['HDEL', UPSTASH_REMINDERS_KEY, id]);
    return Number(result) > 0;
  }
  if (mode === 'file') {
    const map = readLocalReminders();
    delete map[id];
    writeLocalReminders(map);
    return true;
  }
  return memoryReminders.delete(id);
}

/**
 * Calcule la prochaine occurrence future pour un rappel récurrent (quotidien ou hebdomadaire).
 */
export function computeNextReminderIso(
  currentIso: string,
  recurrence: ReminderRecurrence,
  nowMs = Date.now()
): string {
  const stepMs =
    recurrence === 'weekly' ? 7 * 24 * 60 * 60 * 1000 : 24 * 60 * 60 * 1000;
  let nextMs = Date.parse(currentIso);
  if (!Number.isFinite(nextMs)) nextMs = nowMs;
  while (nextMs <= nowMs) {
    nextMs += stepMs;
  }
  return new Date(nextMs).toISOString();
}

/**
 * Traite tous les rappels personnels échus (date passée, non notifiés, non terminés) :
 * - envoie une notification Web Push à chaque appareil abonné de l'utilisateur concerné ;
 * - supprime automatiquement tout abonnement renvoyant 404 ou 410 (géré dans sendPushBatch) ;
 * - marque le rappel comme notifié, ou programme la prochaine date s'il est récurrent.
 */
export async function dispatchDueReminders(
  allSubs: StoredPushSubscription[],
  nowMs = Date.now()
): Promise<{
  dueCount: number;
  targetedDevices: number;
  sent: number;
  failed: number;
  pruned: number;
}> {
  const allReminders = await listAllReminders();
  const dueReminders = allReminders.filter((r) => {
    if (r.completed || r.notified) return false;
    const dueMs = Date.parse(r.remindAtIso);
    return Number.isFinite(dueMs) && dueMs <= nowMs;
  });

  if (dueReminders.length === 0) {
    return { dueCount: 0, targetedDevices: 0, sent: 0, failed: 0, pruned: 0 };
  }

  let targetedDevices = 0;
  let sent = 0;
  let failed = 0;
  let pruned = 0;

  for (const reminder of dueReminders) {
    const userDevices = allSubs.filter((s) => s.userId === reminder.userId);
    if (userDevices.length > 0) {
      targetedDevices += userDevices.length;
      const res = await sendPushBatch(userDevices, {
        title: reminder.title,
        body: reminder.body || 'C’est l’heure de votre session de révision Concours+ !',
        tag: `cp-rem-${reminder.id}`,
        url: reminder.url || '/?open=daily-question',
        category: 'rappel',
        renotify: true,
      });
      sent += res.sent;
      failed += res.failed;
      pruned += res.pruned;
    }

    // Marque le rappel comme notifié, ou calcule la prochaine échéance s'il est récurrent
    const nowIso = new Date(nowMs).toISOString();
    if (reminder.recurrence === 'daily' || reminder.recurrence === 'weekly') {
      await saveReminder({
        ...reminder,
        remindAtIso: computeNextReminderIso(reminder.remindAtIso, reminder.recurrence, nowMs),
        notified: false,
        notifiedAtIso: nowIso,
      });
    } else {
      await saveReminder({
        ...reminder,
        notified: true,
        notifiedAtIso: nowIso,
      });
    }
  }

  return {
    dueCount: dueReminders.length,
    targetedDevices,
    sent,
    failed,
    pruned,
  };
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
      const [subs, logs] = await Promise.all([
        listPushSubscriptions(),
        listDispatchLogs(),
      ]);
      summary.activeSubscribers = subs.length;
      summary.recentLogs = logs;
      summary.lastDispatch = logs[0] || null;
    } catch {
      summary.activeSubscribers = 0;
      summary.recentLogs = [];
      summary.lastDispatch = null;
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
  sentIds: string[];
  error?: string;
}> {
  const vapid = getVapidConfig();
  if (!vapid.configured) {
    return {
      sent: 0,
      failed: 0,
      pruned: 0,
      sentIds: [],
      error:
        'Variables VAPID_PUBLIC_KEY et VAPID_PRIVATE_KEY non configurées sur le serveur.',
    };
  }

  setVapidDetails(vapid.subject, vapid.publicKey, vapid.privateKey);
  const bodyStr = JSON.stringify(payload);

  let sent = 0;
  let failed = 0;
  let pruned = 0;
  const sentIds: string[] = [];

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
          sentIds.push(sub.id);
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

  return { sent, failed, pruned, sentIds };
}

function buildDailyQuestionCopy(
  dateKey: string,
  daily: DailyContentSnapshot | null,
  isReminder: boolean
): { title: string; body: string } {
  const frDate = formatShortFrDate(dateKey);
  if (daily?.pushTitle && daily?.pushBody && !isReminder) {
    return { title: daily.pushTitle, body: daily.pushBody };
  }

  const subjectPrefix = daily?.dailyQuestionSubject ? `${daily.dailyQuestionSubject} : ` : '';
  const excerpt = daily?.dailyQuestionPreview
    ? daily.dailyQuestionPreview.length > 150
      ? `${daily.dailyQuestionPreview.slice(0, 147)}…`
      : daily.dailyQuestionPreview
    : '';

  if (isReminder) {
    return {
      title: `Rappel · Question du jour (${frDate})`,
      body: excerpt
        ? `Pas encore répondu : ${subjectPrefix}${excerpt}`
        : `Vous n’avez pas encore répondu à votre Question du jour du ${frDate}. 1 minute suffit !`,
    };
  }

  return {
    title: daily?.pushTitle || `Question du jour · ${frDate}`,
    body:
      daily?.pushBody ||
      (excerpt
        ? `${subjectPrefix}${excerpt}`
        : `Votre QCM quotidien du ${frDate} est disponible. Testez vos réflexes en 1 minute.`),
  };
}

const DAILY_ACTIONS: PushActionButton[] = [
  { action: 'answer', title: 'Répondre' },
  { action: 'snooze', title: 'Dans 1 h' },
];

export async function runScheduledDispatch(options?: {
  mode?: 'auto' | 'hourly' | 'reminders' | 'question_du_jour' | 'defi_quotidien' | 'rappel';
  trigger?: 'cron' | 'admin' | 'manual';
}): Promise<{
  dateKey: string;
  hourGmt: number;
  vapidConfigured: boolean;
  totalSubscribers: number;
  dueReminders?: number;
  dispatched: Array<{
    category: NotificationCategory;
    sent: number;
    failed: number;
    pruned: number;
  }>;
  error?: string;
}> {
  const now = new Date();
  const nowMs = now.getTime();
  const dateKey = getTodayKeyOuagadougou(now);
  const hourGmt = getCurrentHourOuagadougou(now);
  const weekday = getCurrentWeekdayOuagadougou(now);
  const vapid = getVapidConfig();
  const mode = options?.mode || 'auto';
  const trigger = options?.trigger || 'cron';

  if (!vapid.configured) {
    return {
      dateKey,
      hourGmt,
      vapidConfigured: false,
      totalSubscribers: 0,
      dueReminders: 0,
      dispatched: [],
      error: 'Clés VAPID absentes : envoi push ignoré.',
    };
  }

  const [allSubs, dailyContent] = await Promise.all([
    listPushSubscriptions(),
    mode === 'reminders' ? Promise.resolve(null) : fetchDailyContentFromFirestore(dateKey),
  ]);

  const dispatched: Array<{
    category: NotificationCategory;
    sent: number;
    failed: number;
    pruned: number;
  }> = [];

  let totalTargeted = 0;
  let totalSent = 0;
  let totalFailed = 0;
  let totalPruned = 0;
  let dueRemindersCount = 0;

  // Étape A : Traiter systématiquement les rappels personnels échus (auto, hourly ou reminders)
  if (mode === 'reminders' || mode === 'hourly' || mode === 'auto') {
    const remResult = await dispatchDueReminders(allSubs, nowMs);
    dueRemindersCount = remResult.dueCount;
    if (remResult.dueCount > 0) {
      totalTargeted += remResult.targetedDevices;
      totalSent += remResult.sent;
      totalFailed += remResult.failed;
      totalPruned += remResult.pruned;
      dispatched.push({
        category: 'rappel',
        sent: remResult.sent,
        failed: remResult.failed,
        pruned: remResult.pruned,
      });
    }
  }

  const qdjCopy = buildDailyQuestionCopy(dateKey, dailyContent, false);
  const reminderCopy = buildDailyQuestionCopy(dateKey, dailyContent, true);
  const adminOverrideHour = dailyContent?.pushSendHourGmt ?? null;

  if (mode === 'reminders') {
    if (dueRemindersCount > 0 || trigger !== 'cron') {
      await appendDispatchLog({
        id: `remd-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        atIso: now.toISOString(),
        dateKey,
        hourGmt,
        mode,
        trigger,
        targeted: totalTargeted,
        sent: totalSent,
        failed: totalFailed,
        pruned: totalPruned,
        previewTitle: `Rappels échus (${dueRemindersCount})`,
      });
    }
    return {
      dateKey,
      hourGmt,
      vapidConfigured: true,
      totalSubscribers: allSubs.length,
      dueReminders: dueRemindersCount,
      dispatched,
    };
  }

  if (mode === 'hourly') {
    const snoozeTargets: StoredPushSubscription[] = [];
    const qTargets: StoredPushSubscription[] = [];
    const followUpTargets: StoredPushSubscription[] = [];
    const cTargets: StoredPushSubscription[] = [];

    for (const sub of allSubs) {
      if (!sub.activeDays.includes(weekday)) continue;
      const answeredToday = sub.lastDailyAnsweredDate === dateKey;

      // 1. Snoozed reminder matured within the last 2 hours
      if (sub.snoozeUntilIso && !answeredToday) {
        const snoozeMs = Date.parse(sub.snoozeUntilIso);
        if (
          Number.isFinite(snoozeMs) &&
          snoozeMs <= nowMs &&
          snoozeMs >= nowMs - 2 * 60 * 60 * 1000
        ) {
          snoozeTargets.push(sub);
          continue;
        }
      }

      const effectiveQdjHour =
        adminOverrideHour !== null ? adminOverrideHour : sub.reminderHourGmt;

      // 2. Primary Question du jour at subscriber's (or admin override) hour
      if (
        sub.topics.includes('question_du_jour') &&
        sub.lastDailySentDate !== dateKey &&
        !answeredToday &&
        effectiveQdjHour === hourGmt
      ) {
        qTargets.push(sub);
      }

      // 3. Smart follow-up reminder (ONLY if unanswered today)
      if (
        sub.followUpEnabled &&
        (sub.topics.includes('rappel') || sub.topics.includes('question_du_jour')) &&
        sub.followUpHourGmt === hourGmt &&
        sub.followUpHourGmt !== effectiveQdjHour &&
        sub.lastFollowUpSentDate !== dateKey &&
        !answeredToday
      ) {
        followUpTargets.push(sub);
      }

      // 4. Daily challenge at 17h GMT (once per day)
      if (
        sub.topics.includes('defi_quotidien') &&
        hourGmt === 17 &&
        sub.lastChallengeSentDate !== dateKey
      ) {
        cTargets.push(sub);
      }
    }

    if (snoozeTargets.length > 0) {
      const res = await sendPushBatch(snoozeTargets, {
        title: reminderCopy.title,
        body: reminderCopy.body,
        url: '/?open=daily-question',
        tag: `cp-qdj-snooze-${dateKey}`,
        category: 'rappel',
        renotify: true,
        actions: DAILY_ACTIONS,
      });
      await Promise.all(
        res.sentIds.map((id) =>
          patchPushSubscription(id, { snoozeUntilIso: '', lastFollowUpSentDate: dateKey })
        )
      );
      totalTargeted += snoozeTargets.length;
      totalSent += res.sent;
      totalFailed += res.failed;
      totalPruned += res.pruned;
      dispatched.push({ category: 'rappel', sent: res.sent, failed: res.failed, pruned: res.pruned });
    }

    if (qTargets.length > 0) {
      const res = await sendPushBatch(qTargets, {
        title: qdjCopy.title,
        body: qdjCopy.body,
        url: '/?open=daily-question',
        tag: `cp-qdj-${dateKey}`,
        category: 'question_du_jour',
        actions: DAILY_ACTIONS,
      });
      await Promise.all(
        res.sentIds.map((id) => patchPushSubscription(id, { lastDailySentDate: dateKey }))
      );
      totalTargeted += qTargets.length;
      totalSent += res.sent;
      totalFailed += res.failed;
      totalPruned += res.pruned;
      dispatched.push({ category: 'question_du_jour', sent: res.sent, failed: res.failed, pruned: res.pruned });
    }

    if (followUpTargets.length > 0) {
      const res = await sendPushBatch(followUpTargets, {
        title: reminderCopy.title,
        body: reminderCopy.body,
        url: '/?open=daily-question',
        tag: `cp-qdj-rappel-${dateKey}`,
        category: 'rappel',
        renotify: true,
        actions: DAILY_ACTIONS,
      });
      await Promise.all(
        res.sentIds.map((id) => patchPushSubscription(id, { lastFollowUpSentDate: dateKey }))
      );
      totalTargeted += followUpTargets.length;
      totalSent += res.sent;
      totalFailed += res.failed;
      totalPruned += res.pruned;
      dispatched.push({ category: 'rappel', sent: res.sent, failed: res.failed, pruned: res.pruned });
    }

    if (cTargets.length > 0) {
      const res = await sendPushBatch(cTargets, {
        title: dailyContent?.challengeTitle || 'Défi quotidien · Concours+',
        body: 'Le défi chronométré du jour est prêt (5 à 10 QCM). Relevez-le maintenant.',
        url: '/?open=daily-challenge',
        tag: `cp-defi-${dateKey}`,
        category: 'defi_quotidien',
      });
      await Promise.all(
        res.sentIds.map((id) => patchPushSubscription(id, { lastChallengeSentDate: dateKey }))
      );
      totalTargeted += cTargets.length;
      totalSent += res.sent;
      totalFailed += res.failed;
      totalPruned += res.pruned;
      dispatched.push({ category: 'defi_quotidien', sent: res.sent, failed: res.failed, pruned: res.pruned });
    }
  } else {
    // 'auto' (Vercel Hobby daily 07h00 GMT cron) or manual trigger modes
    if (mode === 'auto' || mode === 'question_du_jour') {
      const qTargets = allSubs.filter((s) => {
        if (!s.topics.includes('question_du_jour')) return false;
        if (mode === 'question_du_jour') return true;
        return (
          s.activeDays.includes(weekday) &&
          s.lastDailyAnsweredDate !== dateKey &&
          s.lastDailySentDate !== dateKey
        );
      });
      if (qTargets.length > 0) {
        const res = await sendPushBatch(qTargets, {
          title: qdjCopy.title,
          body: qdjCopy.body,
          url: '/?open=daily-question',
          tag: `cp-qdj-${dateKey}`,
          category: 'question_du_jour',
          actions: DAILY_ACTIONS,
        });
        await Promise.all(
          res.sentIds.map((id) => patchPushSubscription(id, { lastDailySentDate: dateKey }))
        );
        totalTargeted += qTargets.length;
        totalSent += res.sent;
        totalFailed += res.failed;
        totalPruned += res.pruned;
        dispatched.push({
          category: 'question_du_jour',
          sent: res.sent,
          failed: res.failed,
          pruned: res.pruned,
        });
      }
    }

    if (mode === 'defi_quotidien' || (mode === 'auto' && hourGmt >= 16)) {
      const cTargets = allSubs.filter(
        (s) =>
          s.topics.includes('defi_quotidien') &&
          (mode === 'defi_quotidien' ||
            (s.activeDays.includes(weekday) && s.lastChallengeSentDate !== dateKey))
      );
      if (cTargets.length > 0) {
        const res = await sendPushBatch(cTargets, {
          title: dailyContent?.challengeTitle || 'Défi quotidien · Concours+',
          body: 'Le défi chronométré du jour est prêt (5 à 10 QCM). Relevez-le maintenant.',
          url: '/?open=daily-challenge',
          tag: `cp-defi-${dateKey}`,
          category: 'defi_quotidien',
        });
        await Promise.all(
          res.sentIds.map((id) => patchPushSubscription(id, { lastChallengeSentDate: dateKey }))
        );
        totalTargeted += cTargets.length;
        totalSent += res.sent;
        totalFailed += res.failed;
        totalPruned += res.pruned;
        dispatched.push({
          category: 'defi_quotidien',
          sent: res.sent,
          failed: res.failed,
          pruned: res.pruned,
        });
      }
    }

    if (mode === 'rappel' || (mode === 'auto' && hourGmt >= 16)) {
      const rTargets = allSubs.filter((s) => {
        if (!s.topics.includes('rappel') && mode !== 'rappel') return false;
        if (mode === 'rappel') return s.topics.includes('rappel') || s.followUpEnabled;
        return (
          s.activeDays.includes(weekday) &&
          s.lastDailyAnsweredDate !== dateKey &&
          s.lastFollowUpSentDate !== dateKey
        );
      });
      if (rTargets.length > 0) {
        const res = await sendPushBatch(rTargets, {
          title: reminderCopy.title,
          body: reminderCopy.body,
          url: '/?open=daily-question',
          tag: `cp-rappel-${dateKey}`,
          category: 'rappel',
          renotify: true,
          actions: DAILY_ACTIONS,
        });
        await Promise.all(
          res.sentIds.map((id) => patchPushSubscription(id, { lastFollowUpSentDate: dateKey }))
        );
        totalTargeted += rTargets.length;
        totalSent += res.sent;
        totalFailed += res.failed;
        totalPruned += res.pruned;
        dispatched.push({
          category: 'rappel',
          sent: res.sent,
          failed: res.failed,
          pruned: res.pruned,
        });
      }
    }
  }

  await appendDispatchLog({
    id: `disp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    atIso: now.toISOString(),
    dateKey,
    hourGmt,
    mode,
    trigger,
    targeted: totalTargeted,
    sent: totalSent,
    failed: totalFailed,
    pruned: totalPruned,
    previewTitle: qdjCopy.title,
  });

  return {
    dateKey,
    hourGmt,
    vapidConfigured: true,
    totalSubscribers: allSubs.length,
    dueReminders: dueRemindersCount,
    dispatched,
  };
}
