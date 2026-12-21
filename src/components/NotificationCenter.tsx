import { useEffect, useState } from 'react';
import {
  Bell,
  BellOff,
  BellRing,
  CheckCheck,
  Clock,
  ExternalLink,
  Megaphone,
  Smartphone,
  Sparkles,
  Trophy,
  X,
} from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import {
  fetchPushStatus,
  getCurrentBrowserPushSubscription,
  isWebPushSupported,
  subscribeBrowserToPush,
  syncPushPreferences,
  unsubscribeBrowserFromPush,
} from '../services/notificationService';
import {
  CATEGORY_LABELS,
  type AppNotification,
  type NotificationCategory,
  type NotificationTargetView,
  type PushStatusResponse,
  type UserNotificationPreferences,
} from '../types/notifications';

interface NotificationCenterProps {
  isOpen: boolean;
  initialTab?: 'all' | 'news' | 'prefs';
  notifications: AppNotification[];
  readIds: string[];
  prefs: UserNotificationPreferences;
  candidateLabel?: string;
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

export function NotificationCenter({
  isOpen,
  initialTab = 'all',
  notifications,
  readIds,
  prefs,
  candidateLabel,
  onMarkRead,
  onMarkAllRead,
  onUpdatePrefs,
  onPushStateChanged,
  onOpenTarget,
  onClose,
}: NotificationCenterProps) {
  const [tab, setTab] = useState<'all' | 'news' | 'prefs'>(initialTab);
  const [pushStatus, setPushStatus] = useState<PushStatusResponse | null>(null);
  const [isSubscribed, setIsSubscribed] = useState(false);
  const [pushBusy, setPushBusy] = useState(false);
  const [pushMsg, setPushMsg] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

  const { isIOS, isInstalled } = usePWAInstall();
  const pushSupported = isWebPushSupported();
  const readSet = new Set(readIds);

  useEffect(() => {
    if (!isOpen) return;
    setTab(initialTab);
    setPushMsg(null);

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
    return () => {
      cancelled = true;
    };
  }, [isOpen, initialTab, onPushStateChanged]);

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
      void syncPushPreferences(next, candidateLabel);
    }
  };

  const handleHourChange = (hour: number) => {
    const next: UserNotificationPreferences = {
      ...prefs,
      reminderHourGmt: hour,
    };
    onUpdatePrefs(next);
    if (isSubscribed) {
      void syncPushPreferences(next, candidateLabel);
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
      });
      if (!res.ok) {
        setPushMsg({ kind: 'error', text: res.error });
        return;
      }
      setIsSubscribed(true);
      onPushStateChanged(true);
      setPushMsg({
        kind: 'ok',
        text: 'Notifications push activées ! Vous recevrez vos alertes quotidiennes sur cet appareil.',
      });
    } finally {
      setPushBusy(false);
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
        <div className="flex items-center gap-1 border-b border-slate-200 bg-slate-50 px-5 py-2">
          {(
            [
              { id: 'all', label: `Tout (${notifications.length})` },
              {
                id: 'news',
                label: `Actualités (${notifications.filter((n) => n.category === 'actualite').length})`,
              },
              { id: 'prefs', label: 'Préférences' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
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

                {isIOS && !isInstalled && (
                  <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                    Sur iPhone/iPad (iOS 16.4+), installez d’abord Concours+ sur l’écran
                    d’accueil (Partager → Sur l’écran d’accueil) pour recevoir les notifications push.
                  </div>
                )}

                {!pushSupported ? (
                  <p className="text-xs text-slate-500">
                    Ce navigateur ne prend pas en charge Web Push. Les rappels internes restent
                    actifs dans l’application.
                  </p>
                ) : (
                  <button
                    type="button"
                    disabled={pushBusy}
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
                        <span>{pushBusy ? 'Activation…' : 'Activer les notifications push'}</span>
                      </>
                    )}
                  </button>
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

              {/* In-app reminders & Hour */}
              <div className="space-y-3 border-t border-slate-200 pt-4">
                <label className="flex cursor-pointer items-center justify-between">
                  <span className="text-sm font-medium text-slate-800">
                    Rappels internes de révision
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

                <div className="space-y-1.5">
                  <label
                    htmlFor="notif-hour-gmt"
                    className="block text-xs font-semibold text-slate-700"
                  >
                    Créneau horaire préféré (GMT / Ouagadougou)
                  </label>
                  <select
                    id="notif-hour-gmt"
                    value={prefs.reminderHourGmt}
                    onChange={(e) => handleHourChange(Number(e.target.value))}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-700 focus:outline-none"
                  >
                    <option value={6}>06h00 GMT — Matinal</option>
                    <option value={7}>07h00 GMT — Matin (recommandé)</option>
                    <option value={12}>12h00 GMT — Pause midi</option>
                    <option value={18}>18h00 GMT — Fin de journée</option>
                    <option value={20}>20h00 GMT — Soir</option>
                  </select>
                </div>
              </div>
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
