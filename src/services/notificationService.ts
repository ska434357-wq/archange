import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../firebase';
import {
  DEFAULT_NOTIFICATION_SETTINGS,
  DEFAULT_USER_PREFERENCES,
  type AppNotification,
  type CloudPushSubscription,
  type DailyChallengeStatus,
  type DailyContentOverride,
  type DailyQuestionStatus,
  type NotificationCategory,
  type NotificationPriority,
  type NotificationSettings,
  type NotificationStatus,
  type NotificationTargetView,
  type PushStatusResponse,
  type UserNotificationPreferences,
} from '../types/notifications';
import { getTodayKeyGmt } from '../utils/dailyEngine';

const READ_IDS_KEY = 'concours_plus_notif_read_v1';
const PREFS_KEY = 'concours_plus_notif_prefs_v1';
const DAILY_Q_KEY = 'concours_plus_daily_q_status_v1';
const DAILY_C_KEY = 'concours_plus_daily_c_status_v1';
const CACHE_NOTIFS_KEY = 'concours_plus_notif_cloud_cache_v1';
const CACHE_SETTINGS_KEY = 'concours_plus_notif_settings_cache_v1';

// --- Local storage helpers (works for SaaS code subscribers & offline PWA) ---

export function loadReadNotificationIds(): string[] {
  try {
    const raw = localStorage.getItem(READ_IDS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(0, 300) : [];
  } catch {
    return [];
  }
}

export function saveReadNotificationIds(ids: string[]): void {
  try {
    localStorage.setItem(READ_IDS_KEY, JSON.stringify(ids.slice(-300)));
  } catch {
    // Ignore storage quota issues
  }
}

export function loadUserNotificationPreferences(): UserNotificationPreferences {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return { ...DEFAULT_USER_PREFERENCES };
    const parsed = JSON.parse(raw) as Partial<UserNotificationPreferences>;
    const validTopics: NotificationCategory[] = [
      'question_du_jour',
      'defi_quotidien',
      'rappel',
      'actualite',
    ];
    const topics = Array.isArray(parsed.topics)
      ? parsed.topics.filter((t): t is NotificationCategory =>
          validTopics.includes(t as NotificationCategory)
        )
      : [...DEFAULT_USER_PREFERENCES.topics];
    const hour = Number(parsed.reminderHourGmt);
    return {
      topics: topics.length > 0 ? topics : [...DEFAULT_USER_PREFERENCES.topics],
      reminderHourGmt:
        Number.isFinite(hour) && hour >= 0 && hour <= 23 ? Math.floor(hour) : 7,
      inAppRemindersEnabled:
        typeof parsed.inAppRemindersEnabled === 'boolean'
          ? parsed.inAppRemindersEnabled
          : true,
    };
  } catch {
    return { ...DEFAULT_USER_PREFERENCES };
  }
}

export function saveUserNotificationPreferences(prefs: UserNotificationPreferences): void {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore quota issues
  }
}

export function loadDailyQuestionStatus(dateKey: string): DailyQuestionStatus | null {
  try {
    const raw = localStorage.getItem(DAILY_Q_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as DailyQuestionStatus;
    return parsed?.dateKey === dateKey ? parsed : null;
  } catch {
    return null;
  }
}

export function saveDailyQuestionStatus(status: DailyQuestionStatus): void {
  try {
    localStorage.setItem(DAILY_Q_KEY, JSON.stringify(status));
  } catch {
    // Ignore quota issues
  }
}

export function loadDailyChallengeStatus(dateKey: string): DailyChallengeStatus | null {
  try {
    const raw = localStorage.getItem(DAILY_C_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as DailyChallengeStatus;
    return parsed?.dateKey === dateKey ? parsed : null;
  } catch {
    return null;
  }
}

export function saveDailyChallengeStatus(status: DailyChallengeStatus): void {
  try {
    localStorage.setItem(DAILY_C_KEY, JSON.stringify(status));
  } catch {
    // Ignore quota issues
  }
}

// --- Firestore bounded reads (no continuous onSnapshot listeners) ---

function mapNotificationDoc(id: string, data: Record<string, unknown>): AppNotification {
  return {
    id,
    title: String(data.title || ''),
    body: String(data.body || ''),
    category: (data.category as NotificationCategory) || 'actualite',
    priority: (data.priority as NotificationPriority) || 'normal',
    status: (data.status as NotificationStatus) || 'published',
    targetView: (data.targetView as NotificationTargetView) || 'dashboard',
    sourceUrl: typeof data.sourceUrl === 'string' ? data.sourceUrl : '',
    publishAtIso: String(data.publishAtIso || data.createdAtIso || new Date().toISOString()),
    createdBy: String(data.createdBy || 'admin'),
    createdAtIso: String(data.createdAtIso || new Date().toISOString()),
    origin: 'cloud',
  };
}

export async function fetchPublishedNotifications(): Promise<AppNotification[]> {
  try {
    const q = query(
      collection(db, 'notifications'),
      where('status', '==', 'published'),
      orderBy('publishAtIso', 'desc'),
      limit(30)
    );
    const snap = await getDocs(q);
    const nowIso = new Date().toISOString();
    const list = snap.docs
      .map((d) => mapNotificationDoc(d.id, d.data() as Record<string, unknown>))
      .filter((n) => n.publishAtIso <= nowIso || !n.publishAtIso);
    try {
      localStorage.setItem(
        CACHE_NOTIFS_KEY,
        JSON.stringify({ savedAt: Date.now(), items: list })
      );
    } catch {
      // Ignore cache failure
    }
    return list;
  } catch {
    // Offline or index warming: fallback to cached items silently
    try {
      const cached = localStorage.getItem(CACHE_NOTIFS_KEY);
      if (cached) {
        const parsed = JSON.parse(cached) as { items?: AppNotification[] };
        if (Array.isArray(parsed.items)) return parsed.items;
      }
    } catch {
      // Ignore
    }
    return [];
  }
}

export async function fetchAdminNotifications(): Promise<AppNotification[]> {
  const path = 'notifications';
  try {
    const q = query(collection(db, path), orderBy('publishAtIso', 'desc'), limit(60));
    const snap = await getDocs(q);
    return snap.docs.map((d) =>
      mapNotificationDoc(d.id, d.data() as Record<string, unknown>)
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function saveAdminNotification(input: {
  id?: string;
  title: string;
  body: string;
  category: NotificationCategory;
  priority: NotificationPriority;
  status: NotificationStatus;
  targetView: NotificationTargetView;
  sourceUrl: string;
  publishAtIso: string;
}): Promise<AppNotification> {
  const cleanId =
    input.id && /^[a-zA-Z0-9_-]{1,128}$/.test(input.id)
      ? input.id
      : `notif-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const path = `notifications/${cleanId}`;
  const nowIso = new Date().toISOString();
  const uid = auth.currentUser?.uid || 'admin';
  const cleanUrl = input.sourceUrl.trim().startsWith('https://')
    ? input.sourceUrl.trim().slice(0, 300)
    : '';

  const payload = {
    id: cleanId,
    title: input.title.trim().slice(0, 140),
    body: input.body.trim().slice(0, 1500),
    category: input.category,
    priority: input.priority,
    status: input.status,
    targetView: input.targetView,
    sourceUrl: cleanUrl,
    publishAtIso: (input.publishAtIso || nowIso).slice(0, 40),
    createdBy: uid.slice(0, 128),
    createdAtIso: nowIso.slice(0, 40),
    updatedAt: serverTimestamp(),
  };

  try {
    if (input.id) {
      const { createdBy: _cb, createdAtIso: _ca, id: _id, ...updateFields } = payload;
      await setDoc(
        doc(db, 'notifications', cleanId),
        {
          ...updateFields,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
    } else {
      await setDoc(doc(db, 'notifications', cleanId), payload);
    }
    return {
      ...payload,
      origin: 'cloud',
    };
  } catch (err) {
    handleFirestoreError(err, input.id ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function deleteAdminNotification(id: string): Promise<void> {
  const path = `notifications/${id}`;
  try {
    await deleteDoc(doc(db, 'notifications', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function fetchNotificationSettings(): Promise<NotificationSettings> {
  try {
    const snap = await getDoc(doc(db, 'notification_settings', 'global'));
    if (snap.exists()) {
      const d = snap.data() as Partial<NotificationSettings>;
      const merged: NotificationSettings = {
        id: 'global',
        dailyQuestionEnabled:
          typeof d.dailyQuestionEnabled === 'boolean' ? d.dailyQuestionEnabled : true,
        dailyChallengeEnabled:
          typeof d.dailyChallengeEnabled === 'boolean' ? d.dailyChallengeEnabled : true,
        dailyChallengeCount: Math.max(5, Math.min(10, Number(d.dailyChallengeCount) || 8)),
        dailyChallengeMinutes: Math.max(
          3,
          Math.min(30, Number(d.dailyChallengeMinutes) || 10)
        ),
        reminderEnabled: typeof d.reminderEnabled === 'boolean' ? d.reminderEnabled : true,
        reminderHourGmt: Math.max(0, Math.min(23, Number(d.reminderHourGmt ?? 18))),
        dailyDispatchHourGmt: Math.max(
          0,
          Math.min(23, Number(d.dailyDispatchHourGmt ?? 7))
        ),
        reminderInactivityDays: Math.max(
          1,
          Math.min(14, Number(d.reminderInactivityDays) || 1)
        ),
        updatedAtIso: String(d.updatedAtIso || new Date().toISOString()),
      };
      try {
        localStorage.setItem(CACHE_SETTINGS_KEY, JSON.stringify(merged));
      } catch {
        // Ignore
      }
      return merged;
    }
  } catch {
    try {
      const cached = localStorage.getItem(CACHE_SETTINGS_KEY);
      if (cached) return JSON.parse(cached) as NotificationSettings;
    } catch {
      // Ignore
    }
  }
  return { ...DEFAULT_NOTIFICATION_SETTINGS };
}

export async function saveNotificationSettings(
  settings: Omit<NotificationSettings, 'id' | 'updatedAtIso'>
): Promise<NotificationSettings> {
  const path = 'notification_settings/global';
  const nowIso = new Date().toISOString();
  const clean: NotificationSettings = {
    id: 'global',
    dailyQuestionEnabled: Boolean(settings.dailyQuestionEnabled),
    dailyChallengeEnabled: Boolean(settings.dailyChallengeEnabled),
    dailyChallengeCount: Math.max(5, Math.min(10, Math.floor(settings.dailyChallengeCount))),
    dailyChallengeMinutes: Math.max(
      3,
      Math.min(30, Math.floor(settings.dailyChallengeMinutes))
    ),
    reminderEnabled: Boolean(settings.reminderEnabled),
    reminderHourGmt: Math.max(0, Math.min(23, Math.floor(settings.reminderHourGmt))),
    dailyDispatchHourGmt: Math.max(
      0,
      Math.min(23, Math.floor(settings.dailyDispatchHourGmt))
    ),
    reminderInactivityDays: Math.max(
      1,
      Math.min(14, Math.floor(settings.reminderInactivityDays))
    ),
    updatedAtIso: nowIso,
  };

  try {
    await setDoc(doc(db, 'notification_settings', 'global'), {
      ...clean,
      updatedAt: serverTimestamp(),
    });
    try {
      localStorage.setItem(CACHE_SETTINGS_KEY, JSON.stringify(clean));
    } catch {
      // Ignore
    }
    return clean;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function fetchDailyContentOverride(
  dateKey = getTodayKeyGmt()
): Promise<DailyContentOverride | null> {
  try {
    const snap = await getDoc(doc(db, 'daily_content', dateKey));
    if (!snap.exists()) return null;
    const d = snap.data() as Record<string, unknown>;
    return {
      dateKey,
      dailyQuestionId: String(d.dailyQuestionId || ''),
      dailyQuestionNote: String(d.dailyQuestionNote || ''),
      challengeTitle: String(d.challengeTitle || ''),
      challengeQuestionIds: Array.isArray(d.challengeQuestionIds)
        ? d.challengeQuestionIds.map((id) => String(id)).slice(0, 10)
        : [],
      challengeDurationMinutes: Math.max(
        3,
        Math.min(30, Number(d.challengeDurationMinutes) || 10)
      ),
      updatedBy: String(d.updatedBy || 'admin'),
      updatedAtIso: String(d.updatedAtIso || new Date().toISOString()),
    };
  } catch {
    return null;
  }
}

export async function saveDailyContentOverride(
  override: Omit<DailyContentOverride, 'updatedBy' | 'updatedAtIso'>
): Promise<DailyContentOverride> {
  const path = `daily_content/${override.dateKey}`;
  const nowIso = new Date().toISOString();
  const uid = auth.currentUser?.uid || 'admin';
  const clean: DailyContentOverride = {
    dateKey: override.dateKey,
    dailyQuestionId: override.dailyQuestionId.trim().slice(0, 128),
    dailyQuestionNote: override.dailyQuestionNote.trim().slice(0, 500),
    challengeTitle: override.challengeTitle.trim().slice(0, 140),
    challengeQuestionIds: override.challengeQuestionIds
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 10),
    challengeDurationMinutes: Math.max(
      3,
      Math.min(30, Math.floor(override.challengeDurationMinutes || 10))
    ),
    updatedBy: uid.slice(0, 128),
    updatedAtIso: nowIso,
  };

  try {
    await setDoc(doc(db, 'daily_content', clean.dateKey), {
      ...clean,
      updatedAt: serverTimestamp(),
    });
    return clean;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function fetchCloudPushSubscriptions(): Promise<CloudPushSubscription[]> {
  try {
    const snap = await getDocs(query(collection(db, 'push_subscriptions'), limit(500)));
    return snap.docs.map((d) => {
      const data = d.data() as Record<string, unknown>;
      return {
        id: d.id,
        endpoint: String(data.endpoint || ''),
        p256dh: String(data.p256dh || ''),
        auth: String(data.auth || ''),
        topics: Array.isArray(data.topics)
          ? (data.topics as NotificationCategory[])
          : ['question_du_jour', 'defi_quotidien', 'rappel', 'actualite'],
        reminderHourGmt: Number(data.reminderHourGmt ?? 7),
        candidateLabel: String(data.candidateLabel || ''),
        updatedAtIso: String(data.updatedAtIso || ''),
      };
    });
  } catch {
    return [];
  }
}

// --- Web Push browser integration ---

export function isWebPushSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  );
}

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

async function sha256Hex(value: string): Promise<string> {
  const enc = new TextEncoder().encode(value);
  const buf = await crypto.subtle.digest('SHA-256', enc);
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
    .slice(0, 40);
}

async function getAdminAuthHeader(adminToken?: string | null): Promise<Record<string, string>> {
  if (auth.currentUser) {
    try {
      const idToken = await auth.currentUser.getIdToken();
      if (idToken) return { Authorization: `Bearer ${idToken}` };
    } catch {
      // Fallback to local admin token below
    }
  }
  if (adminToken && adminToken !== 'cloud-admin') {
    return { Authorization: `Bearer ${adminToken}` };
  }
  return {};
}

export async function fetchPushStatus(adminToken?: string | null): Promise<PushStatusResponse> {
  try {
    const headers = await getAdminAuthHeader(adminToken);
    const res = await fetch('/api/notifications/status', { headers });
    const ct = res.headers.get('content-type') || '';
    if (!res.ok || !ct.includes('application/json')) {
      return {
        vapidConfigured: false,
        publicKey: null,
        cronConfigured: false,
        storageMode: 'memory',
      };
    }
    return (await res.json()) as PushStatusResponse;
  } catch {
    return {
      vapidConfigured: false,
      publicKey: null,
      cronConfigured: false,
      storageMode: 'memory',
    };
  }
}

export async function getCurrentBrowserPushSubscription(): Promise<PushSubscription | null> {
  if (!isWebPushSupported()) return null;
  try {
    const reg = await navigator.serviceWorker.ready;
    return await reg.pushManager.getSubscription();
  } catch {
    return null;
  }
}

export async function subscribeBrowserToPush(params: {
  publicKey: string;
  prefs: UserNotificationPreferences;
  candidateLabel?: string;
}): Promise<{ ok: true; subscription: PushSubscription } | { ok: false; error: string }> {
  if (!isWebPushSupported()) {
    return {
      ok: false,
      error: "Les notifications push ne sont pas prises en charge par ce navigateur.",
    };
  }

  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    return {
      ok: false,
      error: "Autorisation refusée. Activez les notifications dans les réglages de votre navigateur.",
    };
  }

  try {
    const reg = await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    if (!sub) {
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(params.publicKey),
      });
    }

    const subJson = sub.toJSON();
    const endpoint = sub.endpoint;
    const p256dh = subJson.keys?.p256dh || '';
    const authKey = subJson.keys?.auth || '';

    // 1. Save to server endpoint (Upstash / local file store)
    const apiRes = await fetch('/api/notifications/subscribe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        subscription: subJson,
        topics: params.prefs.topics,
        reminderHourGmt: params.prefs.reminderHourGmt,
        candidateLabel: (params.candidateLabel || '').slice(0, 80),
      }),
    });

    if (!apiRes.ok) {
      const errData = (await apiRes.json().catch(() => ({}))) as { error?: string };
      return {
        ok: false,
        error: errData.error || "Impossible d'enregistrer votre appareil sur le serveur push.",
      };
    }

    // 2. Mirror safely into Firestore push_subscriptions so Cloud Admin can also count/broadcast
    if (p256dh && authKey) {
      try {
        const subId = await sha256Hex(endpoint);
        await setDoc(doc(db, 'push_subscriptions', subId), {
          id: subId,
          endpoint,
          p256dh,
          auth: authKey,
          topics: params.prefs.topics.slice(0, 4),
          reminderHourGmt: params.prefs.reminderHourGmt,
          candidateLabel: (params.candidateLabel || '').slice(0, 80),
          updatedAtIso: new Date().toISOString(),
          updatedAt: serverTimestamp(),
        });
      } catch {
        // Non-blocking mirror failure
      }
    }

    return { ok: true, subscription: sub };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : "Erreur lors de l'activation des notifications push.",
    };
  }
}

export async function syncPushPreferences(
  prefs: UserNotificationPreferences,
  candidateLabel?: string
): Promise<boolean> {
  const sub = await getCurrentBrowserPushSubscription();
  if (!sub) return false;
  try {
    const subJson = sub.toJSON();
    await fetch('/api/notifications/subscribe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        subscription: subJson,
        topics: prefs.topics,
        reminderHourGmt: prefs.reminderHourGmt,
        candidateLabel: (candidateLabel || '').slice(0, 80),
      }),
    });
    const p256dh = subJson.keys?.p256dh || '';
    const authKey = subJson.keys?.auth || '';
    if (p256dh && authKey) {
      const subId = await sha256Hex(sub.endpoint);
      await setDoc(
        doc(db, 'push_subscriptions', subId),
        {
          id: subId,
          endpoint: sub.endpoint,
          p256dh,
          auth: authKey,
          topics: prefs.topics.slice(0, 4),
          reminderHourGmt: prefs.reminderHourGmt,
          candidateLabel: (candidateLabel || '').slice(0, 80),
          updatedAtIso: new Date().toISOString(),
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      ).catch(() => undefined);
    }
    return true;
  } catch {
    return false;
  }
}

export async function unsubscribeBrowserFromPush(): Promise<boolean> {
  try {
    const sub = await getCurrentBrowserPushSubscription();
    if (!sub) return true;
    const endpoint = sub.endpoint;
    await fetch('/api/notifications/subscribe', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ endpoint }),
    }).catch(() => undefined);
    await sub.unsubscribe();
    return true;
  } catch {
    return false;
  }
}

export async function sendAdminPushBroadcast(params: {
  adminToken?: string | null;
  title: string;
  body: string;
  url: string;
  category: NotificationCategory;
  notifId?: string;
  ignoreTopics?: boolean;
  subscriptions?: CloudPushSubscription[];
}): Promise<{
  ok: boolean;
  sent: number;
  failed: number;
  pruned: number;
  targeted?: number;
  error?: string;
  message?: string;
}> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(await getAdminAuthHeader(params.adminToken)),
  };

  const formattedSubs = (params.subscriptions || []).map((s) => ({
    endpoint: s.endpoint,
    keys: { p256dh: s.p256dh, auth: s.auth },
    topics: s.topics,
    reminderHourGmt: s.reminderHourGmt,
    candidateLabel: s.candidateLabel,
  }));

  const res = await fetch('/api/notifications/send', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      title: params.title,
      body: params.body,
      url: params.url,
      category: params.category,
      notifId: params.notifId,
      ignoreTopics: Boolean(params.ignoreTopics),
      subscriptions: formattedSubs.length > 0 ? formattedSubs : undefined,
    }),
  });

  const data = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    sent?: number;
    failed?: number;
    pruned?: number;
    targeted?: number;
    error?: string;
    message?: string;
  };

  if (!res.ok) {
    return {
      ok: false,
      sent: 0,
      failed: 0,
      pruned: 0,
      error: data.error || `Erreur serveur (${res.status}).`,
    };
  }

  return {
    ok: true,
    sent: Number(data.sent || 0),
    failed: Number(data.failed || 0),
    pruned: Number(data.pruned || 0),
    targeted: Number(data.targeted || 0),
    message: data.message,
  };
}
