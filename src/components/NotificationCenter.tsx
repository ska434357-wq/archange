import { useEffect, useState } from 'react';
import {
  Bell,
  BellOff,
  BellRing,
  CheckCheck,
  Clock,
  ExternalLink,
  Megaphone,
  Plus,
  Repeat,
  Send,
  Smartphone,
  Sparkles,
  Trash2,
  Trophy,
  X,
} from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import {
  createMyReminder,
  deleteMyReminder,
  fetchMyReminders,
  fetchPushStatus,
  getCurrentBrowserPushSubscription,
  isSecureWebPushContext,
  isWebPushSupported,
  sendSelfTestPush,
  subscribeBrowserToPush,
  syncPushPreferences,
  toggleMyReminderCompleted,
  unsubscribeBrowserFromPush,
} from '../services/notificationService';
import {
  ALL_WEEKDAYS,
  CATEGORY_LABELS,
  WEEKDAY_SHORT_LABELS,
  type AppNotification,
  type NotificationCategory,
  type NotificationTargetView,
  type PushStatusResponse,
  type ReminderRecurrence,
  type ScheduledReminder,
  type UserNotificationPreferences,
} from '../types/notifications';

interface NotificationCenterProps {
  isOpen: boolean;
  initialTab?: 'all' | 'news' | 'reminders' | 'prefs';
  notifications: AppNotification[];
  readIds: string[];
  prefs: UserNotificationPreferences;
  candidateLabel?: string;
  saasToken?: string | null;
  isGoogleSignedIn?: boolean;
  onMarkRead: (id: string) => void;
  onMarkAllRead: () => void;
  onUpdatePrefs: (next: UserNotificationPreferences) => void;
  onPushStateChanged: (enabled: boolean) => void;
  onOpenTarget: (target: NotificationTargetView) => void;
  onClose: () => void;
}

const ALL_CATEGORIES: NotificationCategory[] = [
  'question_du_jour',
  'defi_quotidien',
  'rappel',
  'actualite',
];

function formatRelativeDate(iso: string): string {
  const ts = new Date(iso).getTime();
  if (!Number.isFinite(ts)) return '';
  const diffMin = Math.floor((Date.now() - ts) / 60000);
  if (diffMin < 1) return "À l'instant";
  if (diffMin < 60) return `Il y a ${diffMin} min`;
  const diffH = Math.floor(diffMin / 60);
  if (diffH < 24) return `Il y a ${diffH} h`;
  try {
    return new Intl.DateTimeFormat('fr-FR', {
      day: 'numeric',
      month: 'short',
    }).format(new Date(ts));
  } catch {
    return iso.slice(0, 10);
  }
}

function getCategoryIcon(cat: NotificationCategory) {
  switch (cat) {
    case 'question_du_jour':
      return <Sparkles className="h-4 w-4 text-sky-700" />;
    case 'defi_quotidien':
      return <Trophy className="h-4 w-4 text-amber-700" />;
    case 'rappel':
      return <Clock className="h-4 w-4 text-emerald-700" />;
    default:
      return <Megaphone className="h-4 w-4 text-indigo-700" />;
  }
}

function defaultReminderDateTimeLocal(): string {
  const d = new Date(Date.now() + 60 * 60 * 1000);
  d.setSeconds(0, 0);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function formatReminderDate(iso: string): string {
  try {
    return new Intl.DateTimeFormat('fr-FR', {
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(iso));
  } catch {
    return iso.slice(0, 16).replace('T', ' ');
  }
}

export function NotificationCenter({
  isOpen,
  initialTab = 'all',
  notifications,
  readIds,
  prefs,
  candidateLabel,
  saasToken,
  isGoogleSignedIn = false,
  onMarkRead,
  onMarkAllRead,
  onUpdatePrefs,
  onPushStateChanged,
  onOpenTarget,
  onClose,
}: NotificationCenterProps) {
  const [tab, setTab] = useState<'all' | 'news' | 'reminders' | 'prefs'>(initialTab);
  const [pushStatus, setPushStatus] = useState<PushStatusResponse | null>(null);
  const [isSubscribed, setIsSubscribed] = useState(false);
  const [permissionState, setPermissionState] = useState<NotificationPermission | 'unsupported'>('default');
  const [pushBusy, setPushBusy] = useState(false);
  const [testBusy, setTestBusy] = useState(false);
  const [pushMsg, setPushMsg] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

  // Rappels programmés personnels
  const [reminders, setReminders] = useState<ScheduledReminder[]>([]);
  const [remindersLoading, setRemindersLoading] = useState(false);
  const [remBusy, setRemBusy] = useState(false);
  const [remMsg, setRemMsg] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [remTitle, setRemTitle] = useState('Réviser la Question du jour');
  const [remBody, setRemBody] = useState('');
  const [remDateTime, setRemDateTime] = useState<string>(defaultReminderDateTimeLocal);
  const [remRecurrence, setRemRecurrence] = useState<ReminderRecurrence>('none');

  const { isIOS, isInstalled } = usePWAInstall();
  const pushSupported = isWebPushSupported();
  const secureContext = isSecureWebPushContext();
  const canManageServerReminders =
    isGoogleSignedIn || Boolean(saasToken && !saasToken.startsWith('firestore:'));
  const readSet = new Set(readIds);

  useEffect(() => {
    if (!isOpen) return;
    setTab(initialTab);
    setPushMsg(null);
    setRemMsg(null);

    if (typeof window !== 'undefined' && 'Notification' in window) {
      setPermissionState(Notification.permission);
    } else {
      setPermissionState('unsupported');
    }

    let cancelled = false;
    void fetchPushStatus().then((st) => {
      if (!cancelled) setPushStatus(st);
    });
    void getCurrentBrowserPushSubscription().then((sub) => {
      if (!cancelled) {
        const active = Boolean(sub);
        setIsSubscribed(active);
        onPushStateChanged(active);
      }
    });
    if (canManageServerReminders) {
      setRemindersLoading(true);
      void fetchMyReminders(saasToken).then((res) => {
        if (!cancelled) {
          if (res.ok) setReminders(res.reminders);
          setRemindersLoading(false);
        }
      });
    }
    return () => {
      cancelled = true;
    };
  }, [isOpen, initialTab, onPushStateChanged, canManageServerReminders, saasToken]);

  if (!isOpen) return null;

  const visibleItems =
    tab === 'news'
      ? notifications.filter((n) => n.category === 'actualite')
      : notifications;

  const unreadCount = notifications.filter((n) => !readSet.has(n.id)).length;

  const handleToggleTopic = (cat: NotificationCategory) => {
    const exists = prefs.topics.includes(cat);
    const nextTopics = exists
      ? prefs.topics.filter((t) => t !== cat)
      : [...prefs.topics, cat];
    const next: UserNotificationPreferences = {
      ...prefs,
      topics: nextTopics.length > 0 ? nextTopics : [cat],
    };
    onUpdatePrefs(next);
    if (isSubscribed) {
      void syncPushPreferences(next, candidateLabel, saasToken);
    }
  };

  const updatePrefsAndSync = (next: UserNotificationPreferences) => {
    onUpdatePrefs(next);
    if (isSubscribed) {
      void syncPushPreferences(next, candidateLabel, saasToken);
    }
  };

  const handleHourChange = (hour: number) => {
    updatePrefsAndSync({ ...prefs, reminderHourGmt: hour });
  };

  const handleFollowUpHourChange = (hour: number) => {
    updatePrefsAndSync({ ...prefs, followUpHourGmt: hour });
  };

  const handleToggleDay = (day: number) => {
    const exists = prefs.activeDays.includes(day);
    const nextDays = exists
      ? prefs.activeDays.filter((d) => d !== day)
      : [...prefs.activeDays, day];
    updatePrefsAndSync({
      ...prefs,
      activeDays: nextDays.length > 0 ? nextDays : [day],
    });
  };

  const handleSendTest = async () => {
    setTestBusy(true);
    setPushMsg(null);
    try {
      const res = await sendSelfTestPush();
      if (res.ok) {
        setPushMsg({
          kind: 'ok',
          text: 'Notification test envoyée ! Vérifiez la barre de notifications de votre téléphone.',
        });
      } else {
        setPushMsg({
          kind: 'error',
          text: res.error || "Impossible d’envoyer le test.",
        });
      }
    } finally {
      setTestBusy(false);
    }
  };

  const handleTogglePush = async () => {
    setPushBusy(true);
    setPushMsg(null);
    try {
      if (isSubscribed) {
        await unsubscribeBrowserFromPush();
        setIsSubscribed(false);
        onPushStateChanged(false);
        setPushMsg({
          kind: 'ok',
          text: 'Notifications push désactivées sur cet appareil.',
        });
        return;
      }

      const st = pushStatus ?? (await fetchPushStatus());
      setPushStatus(st);
      if (!st.vapidConfigured || !st.publicKey) {
        setPushMsg({
          kind: 'error',
          text: "Le service push mobile n'est pas encore activé sur le serveur (clés VAPID requises). Les notifications internes restent actives.",
        });
        return;
      }

      const res = await subscribeBrowserToPush({
        publicKey: st.publicKey,
        prefs,
        candidateLabel,
        saasToken,
      });
      if (typeof window !== 'undefined' && 'Notification' in window) {
        setPermissionState(Notification.permission);
      }
      if (!res.ok) {
        setPushMsg({ kind: 'error', text: res.error });
        return;
      }
      setIsSubscribed(true);
      onPushStateChanged(true);
      setPushMsg({
        kind: 'ok',
        text: 'Notifications activées ! Vous recevrez vos rappels même lorsque l’application est fermée.',
      });
    } finally {
      setPushBusy(false);
    }
  };

  const handleCreateReminder = async (e: React.FormEvent) => {
    e.preventDefault();
    setRemMsg(null);
    const parsedDate = new Date(remDateTime);
    if (!remTitle.trim() || remTitle.trim().length < 2) {
      setRemMsg({ kind: 'error', text: 'Indiquez un titre de rappel (2 caractères minimum).' });
      return;
    }
    if (!Number.isFinite(parsedDate.getTime())) {
      setRemMsg({ kind: 'error', text: 'Choisissez une date et une heure valides.' });
      return;
    }
    setRemBusy(true);
    try {
      const res = await createMyReminder({
        title: remTitle,
        body: remBody,
        remindAtIso: parsedDate.toISOString(),
        recurrence: remRecurrence,
        url: '/?open=daily-question',
        saasToken,
      });
      if (!res.ok || !res.reminder) {
        setRemMsg({ kind: 'error', text: res.error || 'Impossible de programmer ce rappel.' });
        return;
      }
      setReminders((prev) =>
        [...prev, res.reminder!].sort((a, b) => Date.parse(a.remindAtIso) - Date.parse(b.remindAtIso))
      );
      setRemBody('');
      setRemDateTime(defaultReminderDateTimeLocal());
      setRemMsg({
        kind: 'ok',
        text: isSubscribed
          ? 'Rappel programmé ! Vous serez notifié même app fermée.'
          : 'Rappel enregistré. Pensez à activer les notifications dans l’onglet Préférences.',
      });
    } finally {
      setRemBusy(false);
    }
  };

  const handleToggleReminderDone = async (rem: ScheduledReminder) => {
    const nextDone = !rem.completed;
    const res = await toggleMyReminderCompleted({
      id: rem.id,
      completed: nextDone,
      saasToken,
    });
    if (res.ok && res.reminder) {
      setReminders((prev) => prev.map((r) => (r.id === rem.id ? res.reminder! : r)));
    }
  };

  const handleDeleteReminder = async (id: string) => {
    const res = await deleteMyReminder({ id, saasToken });
    if (res.ok) {
      setReminders((prev) => prev.filter((r) => r.id !== id));
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Centre de notifications"
      className="fixed inset-0 z-50 flex justify-end bg-slate-950/45 backdrop-blur-xs"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex h-full w-full max-w-md flex-col border-l border-slate-200 bg-white shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <Bell className="h-5 w-5 text-sky-700" />
            <div>
              <h2 className="font-display text-lg font-semibold text-slate-950">
                Notifications
              </h2>
              <p className="text-xs text-slate-500 tabular-nums">
                {unreadCount > 0 ? `${unreadCount} non lue(s)` : 'Tout est à jour'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {unreadCount > 0 && tab !== 'prefs' && (
              <button
                type="button"
                onClick={onMarkAllRead}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <CheckCheck className="h-3.5 w-3.5" />
                <span>Tout lire</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Fermer les notifications"
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Tabs */}
        <div className="flex items-center gap-1 overflow-x-auto border-b border-slate-200 bg-slate-50 px-4 py-2">
          {(
            [
              { id: 'all', label: `Tout (${notifications.length})` },
              {
                id: 'news',
                label: `Actus (${notifications.filter((n) => n.category === 'actualite').length})`,
              },
              { id: 'reminders', label: `Rappels (${reminders.filter((r) => !r.completed).length})` },
              { id: 'prefs', label: 'Préférences' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`shrink-0 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                tab === item.id
                  ? 'bg-sky-700 text-white'
                  : 'text-slate-600 hover:bg-slate-200/70 hover:text-slate-950'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {tab === 'prefs' ? (
            <div className="space-y-5 p-1">
              {/* Mobile Push Card */}
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3">
                <div className="flex items-start gap-3">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-sky-200 bg-white text-sky-700">
                    {isSubscribed ? (
                      <BellRing className="h-4 w-4 text-emerald-700" />
                    ) : (
                      <Smartphone className="h-4 w-4" />
                    )}
                  </div>
                  <div className="space-y-1">
                    <h3 className="text-sm font-semibold text-slate-950">
                      Notifications push sur téléphone
                    </h3>
                    <p className="text-xs leading-relaxed text-slate-600">
                      Recevez directement la Question du jour, le Défi quotidien et les annonces
                      officielles des concours même lorsque l’application est fermée.
                    </p>
                  </div>
                </div>

                {!secureContext && (
                  <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
                    Connexion HTTPS obligatoire : les notifications Web Push ne fonctionnent
                    qu’en HTTPS (ou sur localhost).
                  </div>
                )}

                {isIOS && !isInstalled && (
                  <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs leading-relaxed text-amber-900">
                    <strong>iPhone / iPad :</strong> pour recevoir les notifications hors application,
                    vous devez d’abord ajouter Concours+ à l’écran d’accueil : ouvrez cette page
                    dans Safari, appuyez sur <strong>Partager</strong> puis sur{' '}
                    <strong>« Sur l’écran d’accueil »</strong>, et relancez l’app depuis son icône.
                  </div>
                )}

                {permissionState === 'denied' && (
                  <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs leading-relaxed text-rose-800">
                    <strong>Permission refusée :</strong> les notifications sont bloquées dans les
                    réglages de votre navigateur. Cliquez sur l’icône cadenas près de la barre
                    d’adresse pour les réautoriser.
                  </div>
                )}

                {!pushSupported ? (
                  <p className="text-xs text-slate-500">
                    Ce navigateur ne prend pas en charge Web Push (notifications standards).
                    Utilisez Chrome, Edge, Firefox ou Safari installé sur l’écran d’accueil (iOS 16.4+).
                    Les rappels internes restent actifs dans l’application.
                  </p>
                ) : (
                  <div className="space-y-2">
                    <button
                      type="button"
                      disabled={pushBusy || !secureContext}
                      onClick={() => void handleTogglePush()}
                      className={`inline-flex w-full items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-semibold transition-colors disabled:opacity-60 ${
                        isSubscribed
                          ? 'border border-slate-300 bg-white text-slate-800 hover:bg-slate-100'
                          : 'bg-sky-700 text-white hover:bg-sky-800'
                      }`}
                    >
                      {isSubscribed ? (
                        <>
                          <BellOff className="h-4 w-4" />
                          <span>{pushBusy ? 'Mise à jour…' : 'Désactiver sur cet appareil'}</span>
                        </>
                      ) : (
                        <>
                          <BellRing className="h-4 w-4" />
                          <span>{pushBusy ? 'Activation…' : 'Activer les notifications'}</span>
                        </>
                      )}
                    </button>
                    {isSubscribed && (
                      <button
                        type="button"
                        disabled={testBusy}
                        onClick={() => void handleSendTest()}
                        className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-sky-200 bg-white px-4 py-2 text-xs font-semibold text-sky-800 hover:bg-sky-50 disabled:opacity-60"
                      >
                        <Send className="h-3.5 w-3.5" />
                        <span>
                          {testBusy
                            ? 'Envoi du test…'
                            : 'Envoyer une notification test sur cet appareil'}
                        </span>
                      </button>
                    )}
                  </div>
                )}

                {pushMsg && (
                  <div
                    role="status"
                    className={`rounded-lg border px-3 py-2 text-xs ${
                      pushMsg.kind === 'ok'
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                        : 'border-rose-200 bg-rose-50 text-rose-800'
                    }`}
                  >
                    {pushMsg.text}
                  </div>
                )}
              </div>

              {/* Topics */}
              <div className="space-y-2.5">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Types d’alertes souhaitées
                </h3>
                <div className="space-y-2">
                  {ALL_CATEGORIES.map((cat) => {
                    const checked = prefs.topics.includes(cat);
                    return (
                      <label
                        key={cat}
                        className="flex cursor-pointer items-center justify-between rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 hover:border-sky-300"
                      >
                        <div className="flex items-center gap-2.5">
                          {getCategoryIcon(cat)}
                          <span className="text-sm font-medium text-slate-800">
                            {CATEGORY_LABELS[cat]}
                          </span>
                        </div>
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => handleToggleTopic(cat)}
                          className="h-4 w-4 rounded border-slate-300 text-sky-700 focus:ring-sky-700"
                        />
                      </label>
                    );
                  })}
                </div>
              </div>

              {/* Schedule & Smart Reminders */}
              <div className="space-y-4 border-t border-slate-200 pt-4">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Programmation horaire (GMT / Ouagadougou)
                </h3>

                <div className="space-y-1.5">
                  <label
                    htmlFor="notif-hour-gmt"
                    className="block text-xs font-semibold text-slate-700"
                  >
                    Heure de la Question du jour
                  </label>
                  <select
                    id="notif-hour-gmt"
                    value={prefs.reminderHourGmt}
                    onChange={(e) => handleHourChange(Number(e.target.value))}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-700 focus:outline-none"
                  >
                    <option value={6}>06h00 GMT — Matinal</option>
                    <option value={7}>07h00 GMT — Matin (recommandé)</option>
                    <option value={8}>08h00 GMT — Début de journée</option>
                    <option value={10}>10h00 GMT — Milieu de matinée</option>
                    <option value={12}>12h00 GMT — Pause midi</option>
                    <option value={14}>14h00 GMT — Après-midi</option>
                    <option value={18}>18h00 GMT — Fin de journée</option>
                    <option value={20}>20h00 GMT — Soir</option>
                  </select>
                </div>

                <div className="rounded-lg border border-slate-200 bg-white p-3 space-y-2.5">
                  <label className="flex cursor-pointer items-start justify-between gap-3">
                    <div>
                      <span className="block text-sm font-medium text-slate-800">
                        Rappel intelligent si non répondue
                      </span>
                      <span className="block text-[11px] text-slate-500">
                        Annulé automatiquement dès que vous avez répondu à la Question du jour.
                      </span>
                    </div>
                    <input
                      type="checkbox"
                      checked={prefs.followUpEnabled}
                      onChange={(e) =>
                        updatePrefsAndSync({
                          ...prefs,
                          followUpEnabled: e.target.checked,
                        })
                      }
                      className="mt-0.5 h-4 w-4 rounded border-slate-300 text-sky-700 focus:ring-sky-700"
                    />
                  </label>

                  {prefs.followUpEnabled && (
                    <div>
                      <label
                        htmlFor="notif-followup-hour-gmt"
                        className="block text-xs font-medium text-slate-600 mb-1"
                      >
                        Heure du rappel de rattrapage
                      </label>
                      <select
                        id="notif-followup-hour-gmt"
                        value={prefs.followUpHourGmt}
                        onChange={(e) => handleFollowUpHourChange(Number(e.target.value))}
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-700 focus:outline-none"
                      >
                        <option value={12}>12h00 GMT — Pause midi</option>
                        <option value={16}>16h00 GMT — Fin d’après-midi</option>
                        <option value={18}>18h00 GMT — Fin de journée (recommandé)</option>
                        <option value={19}>19h00 GMT — Début de soirée</option>
                        <option value={20}>20h00 GMT — Soir</option>
                        <option value={21}>21h00 GMT — Avant de dormir</option>
                      </select>
                    </div>
                  )}
                </div>

                <div className="space-y-1.5">
                  <span className="block text-xs font-semibold text-slate-700">
                    Jours actifs
                  </span>
                  <div className="grid grid-cols-7 gap-1.5">
                    {ALL_WEEKDAYS.map((day) => {
                      const active = prefs.activeDays.includes(day);
                      return (
                        <button
                          key={day}
                          type="button"
                          onClick={() => handleToggleDay(day)}
                          className={`rounded-lg border py-1.5 text-[11px] font-semibold transition-colors ${
                            active
                              ? 'border-sky-700 bg-sky-700 text-white'
                              : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                          }`}
                        >
                          {WEEKDAY_SHORT_LABELS[day]}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <label className="flex cursor-pointer items-center justify-between pt-1">
                  <span className="text-sm font-medium text-slate-800">
                    Rappels internes dans l’application
                  </span>
                  <input
                    type="checkbox"
                    checked={prefs.inAppRemindersEnabled}
                    onChange={(e) =>
                      onUpdatePrefs({
                        ...prefs,
                        inAppRemindersEnabled: e.target.checked,
                      })
                    }
                    className="h-4 w-4 rounded border-slate-300 text-sky-700 focus:ring-sky-700"
                  />
                </label>
              </div>
            </div>
          ) : tab === 'reminders' ? (
            <div className="space-y-4 p-1">
              {!isSubscribed && (
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 flex items-center justify-between gap-2">
                  <span>Activez le push pour recevoir vos rappels même app fermée.</span>
                  <button
                    type="button"
                    onClick={() => setTab('prefs')}
                    className="shrink-0 rounded-lg bg-amber-700 px-2.5 py-1.5 font-semibold text-white hover:bg-amber-800"
                  >
                    Activer
                  </button>
                </div>
              )}

              {!canManageServerReminders ? (
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-5 text-center space-y-2">
                  <Clock className="mx-auto h-7 w-7 text-slate-400" />
                  <p className="text-sm font-semibold text-slate-800">
                    Connexion requise pour vos rappels personnels
                  </p>
                  <p className="text-xs text-slate-500 leading-relaxed">
                    Connectez-vous avec votre compte Google ou votre code d’accès actif afin que
                    vos rappels soient strictement liés à votre compte et envoyés sur vos appareils.
                  </p>
                </div>
              ) : (
                <>
                  <form
                    onSubmit={(e) => void handleCreateReminder(e)}
                    className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 space-y-3"
                  >
                    <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                      Programmer un rappel de révision
                    </h3>

                    <div className="space-y-1">
                      <label htmlFor="rem-title" className="block text-xs font-medium text-slate-700">
                        Titre
                      </label>
                      <input
                        id="rem-title"
                        type="text"
                        required
                        maxLength={120}
                        value={remTitle}
                        onChange={(e) => setRemTitle(e.target.value)}
                        placeholder="Ex. Réviser le Droit administratif"
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-700 focus:outline-none"
                      />
                    </div>

                    <div className="space-y-1">
                      <label htmlFor="rem-body" className="block text-xs font-medium text-slate-700">
                        Note (optionnel)
                      </label>
                      <input
                        id="rem-body"
                        type="text"
                        maxLength={400}
                        value={remBody}
                        onChange={(e) => setRemBody(e.target.value)}
                        placeholder="Ex. Faire 20 QCM chronométrés"
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-700 focus:outline-none"
                      />
                    </div>

                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                      <div className="space-y-1">
                        <label htmlFor="rem-datetime" className="block text-xs font-medium text-slate-700">
                          Date et heure
                        </label>
                        <input
                          id="rem-datetime"
                          type="datetime-local"
                          required
                          value={remDateTime}
                          onChange={(e) => setRemDateTime(e.target.value)}
                          className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900 focus:border-sky-700 focus:outline-none"
                        />
                      </div>

                      <div className="space-y-1">
                        <label htmlFor="rem-recurrence" className="block text-xs font-medium text-slate-700">
                          Récurrence
                        </label>
                        <select
                          id="rem-recurrence"
                          value={remRecurrence}
                          onChange={(e) => setRemRecurrence(e.target.value as ReminderRecurrence)}
                          className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900 focus:border-sky-700 focus:outline-none"
                        >
                          <option value="none">Une seule fois</option>
                          <option value="daily">Tous les jours</option>
                          <option value="weekly">Toutes les semaines</option>
                        </select>
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={remBusy}
                      className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-sky-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-sky-800 disabled:opacity-60"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>{remBusy ? 'Enregistrement…' : 'Ajouter ce rappel'}</span>
                    </button>

                    {remMsg && (
                      <div
                        role="status"
                        className={`rounded-lg border px-3 py-2 text-xs ${
                          remMsg.kind === 'ok'
                            ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                            : 'border-rose-200 bg-rose-50 text-rose-800'
                        }`}
                      >
                        {remMsg.text}
                      </div>
                    )}
                  </form>

                  <div className="space-y-2">
                    <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                      Mes rappels ({reminders.length})
                    </h3>

                    {remindersLoading ? (
                      <p className="py-6 text-center text-xs text-slate-500">Chargement…</p>
                    ) : reminders.length === 0 ? (
                      <p className="rounded-xl border border-dashed border-slate-300 py-8 text-center text-xs text-slate-500">
                        Aucun rappel programmé pour le moment.
                      </p>
                    ) : (
                      reminders.map((rem) => {
                        const recLabel =
                          rem.recurrence === 'daily'
                            ? 'Quotidien'
                            : rem.recurrence === 'weekly'
                              ? 'Hebdomadaire'
                              : '';
                        return (
                          <div
                            key={rem.id}
                            className={`rounded-xl border p-3 space-y-1.5 ${
                              rem.completed
                                ? 'border-slate-200 bg-slate-50 opacity-75'
                                : rem.notified
                                  ? 'border-emerald-200 bg-emerald-50/40'
                                  : 'border-slate-200 bg-white'
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0 flex-1">
                                <p
                                  className={`text-sm font-semibold ${
                                    rem.completed ? 'line-through text-slate-500' : 'text-slate-900'
                                  }`}
                                >
                                  {rem.title}
                                </p>
                                {rem.body && (
                                  <p className="text-xs text-slate-600">{rem.body}</p>
                                )}
                              </div>
                              <button
                                type="button"
                                aria-label="Supprimer ce rappel"
                                onClick={() => void handleDeleteReminder(rem.id)}
                                className="rounded-lg p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-700"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>

                            <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] text-slate-500">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="inline-flex items-center gap-1 tabular-nums">
                                  <Clock className="h-3 w-3" />
                                  {formatReminderDate(rem.remindAtIso)}
                                </span>
                                {recLabel && (
                                  <span className="inline-flex items-center gap-1 font-medium text-sky-700">
                                    <Repeat className="h-3 w-3" />
                                    {recLabel}
                                  </span>
                                )}
                                <span
                                  className={`font-semibold ${
                                    rem.completed
                                      ? 'text-slate-500'
                                      : rem.notified
                                        ? 'text-emerald-700'
                                        : 'text-amber-700'
                                  }`}
                                >
                                  {rem.completed
                                    ? 'Terminé'
                                    : rem.notified
                                      ? 'Notifié'
                                      : 'Programmé'}
                                </span>
                              </div>

                              <button
                                type="button"
                                onClick={() => void handleToggleReminderDone(rem)}
                                className="font-semibold text-sky-700 hover:text-sky-800"
                              >
                                {rem.completed ? 'Réactiver' : 'Marquer terminé'}
                              </button>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </>
              )}
            </div>
          ) : visibleItems.length === 0 ? (
            <div className="py-16 text-center space-y-2">
              <Bell className="mx-auto h-8 w-8 text-slate-300" />
              <p className="text-sm font-medium text-slate-700">
                Aucune notification pour le moment
              </p>
              <p className="text-xs text-slate-500">
                Les questions quotidiennes, défis et actualités officielles apparaîtront ici.
              </p>
            </div>
          ) : (
            visibleItems.map((item) => {
              const isRead = readSet.has(item.id);
              const priorityBorder =
                item.priority === 'urgent'
                  ? 'border-rose-200 bg-rose-50/40'
                  : item.priority === 'important'
                    ? 'border-amber-200 bg-amber-50/30'
                    : isRead
                      ? 'border-slate-200 bg-white'
                      : 'border-sky-200 bg-sky-50/40';

              return (
                <div
                  key={item.id}
                  className={`rounded-xl border p-3.5 transition-colors ${priorityBorder}`}
                >
                  <div className="flex items-start gap-3">
                    <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white">
                      {getCategoryIcon(item.category)}
                    </div>
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold text-slate-500">
                          {CATEGORY_LABELS[item.category]}
                          {item.priority === 'urgent' && ' · Urgent'}
                        </span>
                        <span className="text-[11px] text-slate-400 tabular-nums shrink-0">
                          {formatRelativeDate(item.publishAtIso)}
                        </span>
                      </div>

                      <h3 className="text-sm font-semibold text-slate-950 leading-snug">
                        {!isRead && (
                          <span
                            aria-hidden="true"
                            className="mr-1.5 inline-block h-2 w-2 rounded-full bg-sky-700 align-middle"
                          />
                        )}
                        {item.title}
                      </h3>
                      <p className="text-xs leading-relaxed text-slate-600">{item.body}</p>

                      <div className="flex flex-wrap items-center gap-3 pt-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            onMarkRead(item.id);
                            onOpenTarget(item.targetView);
                            onClose();
                          }}
                          className="text-xs font-semibold text-sky-700 hover:text-sky-800"
                        >
                          Ouvrir
                        </button>
                        {item.sourceUrl && item.sourceUrl.startsWith('https://') && (
                          <a
                            href={item.sourceUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={() => onMarkRead(item.id)}
                            className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900"
                          >
                            <span>Source officielle</span>
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        )}
                        {!isRead && (
                          <button
                            type="button"
                            onClick={() => onMarkRead(item.id)}
                            className="ml-auto text-[11px] font-medium text-slate-500 hover:text-slate-800"
                          >
                            Marquer lu
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
