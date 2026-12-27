import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Archive,
  Bell,
  CalendarClock,
  CheckCircle2,
  Megaphone,
  RefreshCw,
  Save,
  Search,
  Send,
  Trash2,
} from 'lucide-react';
import {
  deleteAdminNotification,
  fetchAdminNotifications,
  fetchCloudPushSubscriptions,
  fetchDailyContentOverride,
  fetchNotificationSettings,
  fetchPushStatus,
  saveAdminNotification,
  saveDailyContentOverride,
  saveNotificationSettings,
  sendAdminPushBroadcast,
  triggerAdminPushDispatch,
} from '../services/notificationService';
import { SUBJECT_MAP } from '../data/subjects';
import {
  CATEGORY_LABELS,
  DEFAULT_NOTIFICATION_SETTINGS,
  TARGET_VIEW_LABELS,
  type AppNotification,
  type CloudPushSubscription,
  type NotificationCategory,
  type NotificationPriority,
  type NotificationSettings,
  type NotificationStatus,
  type NotificationTargetView,
  type PushStatusResponse,
} from '../types/notifications';
import { allQuestions, questionById } from '../utils/bankStore';
import { getDailyChallenge, getDailyQuestion, getTodayKeyGmt } from '../utils/dailyEngine';

interface AdminNotificationsPanelProps {
  adminToken: string | null;
  isCloudAdmin: boolean;
  onDataChanged?: () => void;
}

function targetViewToUrl(target: NotificationTargetView): string {
  switch (target) {
    case 'daily-question':
      return '/?open=daily-question';
    case 'daily-challenge':
      return '/?open=daily-challenge';
    case 'review':
      return '/?open=review';
    case 'exams':
      return '/?open=exams';
    case 'cadre-a':
      return '/?open=cadre-a';
    case 'subjects':
      return '/?open=subjects';
    default:
      return '/?open=news';
  }
}

export function AdminNotificationsPanel({
  adminToken,
  isCloudAdmin,
  onDataChanged,
}: AdminNotificationsPanelProps) {
  const [subTab, setSubTab] = useState<'news' | 'daily' | 'automation'>('news');
  const [loading, setLoading] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

  const [pushStatus, setPushStatus] = useState<PushStatusResponse | null>(null);
  const [cloudSubs, setCloudSubs] = useState<CloudPushSubscription[]>([]);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [settings, setSettings] = useState<NotificationSettings>({
    ...DEFAULT_NOTIFICATION_SETTINGS,
  });

  // News form
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [category, setCategory] = useState<NotificationCategory>('actualite');
  const [priority, setPriority] = useState<NotificationPriority>('normal');
  const [status, setStatus] = useState<NotificationStatus>('published');
  const [targetView, setTargetView] = useState<NotificationTargetView>('dashboard');
  const [sourceUrl, setSourceUrl] = useState('');
  const [publishDate, setPublishDate] = useState(getTodayKeyGmt());
  const [alsoPush, setAlsoPush] = useState(true);
  const [savingNews, setSavingNews] = useState(false);

  // Daily curation
  const [curateDate, setCurateDate] = useState(getTodayKeyGmt());
  const [dailyQuestionId, setDailyQuestionId] = useState('');
  const [dailyQuestionNote, setDailyQuestionNote] = useState('');
  const [challengeTitle, setChallengeTitle] = useState('');
  const [challengeIds, setChallengeIds] = useState<string[]>([]);
  const [challengeMinutes, setChallengeMinutes] = useState(10);
  const [pushTitle, setPushTitle] = useState('');
  const [pushBody, setPushBody] = useState('');
  const [pushSendHourGmt, setPushSendHourGmt] = useState<number>(-1);
  const [qSearch, setQSearch] = useState('');
  const [savingDaily, setSavingDaily] = useState(false);
  const [syncingDays, setSyncingDays] = useState(false);
  const [dispatchingMode, setDispatchingMode] = useState<string | null>(null);
  const [savingSettings, setSavingSettings] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [pStatus, sett] = await Promise.all([
        fetchPushStatus(adminToken),
        fetchNotificationSettings(),
      ]);
      setPushStatus(pStatus);
      setSettings(sett);

      if (isCloudAdmin) {
        const [items, subs] = await Promise.all([
          fetchAdminNotifications().catch(() => [] as AppNotification[]),
          fetchCloudPushSubscriptions(),
        ]);
        setNotifications(items);
        setCloudSubs(subs);
      }
    } finally {
      setLoading(false);
    }
  }, [adminToken, isCloudAdmin]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useEffect(() => {
    if (!isCloudAdmin || subTab !== 'daily') return;
    let cancelled = false;
    void fetchDailyContentOverride(curateDate).then((ov) => {
      if (cancelled) return;
      setDailyQuestionId(ov?.dailyQuestionId || '');
      setDailyQuestionNote(ov?.dailyQuestionNote || '');
      setChallengeTitle(ov?.challengeTitle || '');
      setChallengeIds(ov?.challengeQuestionIds || []);
      setChallengeMinutes(ov?.challengeDurationMinutes || settings.dailyChallengeMinutes || 10);
      setPushTitle(ov?.pushTitle || '');
      setPushBody(ov?.pushBody || '');
      setPushSendHourGmt(
        typeof ov?.pushSendHourGmt === 'number' && ov.pushSendHourGmt >= 0
          ? ov.pushSendHourGmt
          : -1
      );
    });
    return () => {
      cancelled = true;
    };
  }, [curateDate, isCloudAdmin, subTab, settings.dailyChallengeMinutes]);

  const matchingQuestions = useMemo(() => {
    const q = qSearch.trim().toLowerCase();
    if (!q) return allQuestions.slice(0, 8);
    return allQuestions
      .filter(
        (item) =>
          item.id.toLowerCase().includes(q) ||
          item.question.toLowerCase().includes(q) ||
          item.chapter.toLowerCase().includes(q)
      )
      .slice(0, 12);
  }, [qSearch]);

  const previewAutoDaily = useMemo(() => getDailyQuestion(curateDate, null), [curateDate]);
  const previewAutoChallenge = useMemo(
    () => getDailyChallenge(curateDate, settings, null),
    [curateDate, settings]
  );

  const subscriberCount = Math.max(
    pushStatus?.activeSubscribers || 0,
    cloudSubs.length
  );

  const handlePublishNews = async (e: FormEvent) => {
    e.preventDefault();
    if (!isCloudAdmin) {
      setFeedback({
        kind: 'error',
        text: 'Connectez-vous avec votre compte Google administrateur pour publier dans Firestore.',
      });
      return;
    }
    if (title.trim().length < 3 || body.trim().length < 3) {
      setFeedback({ kind: 'error', text: 'Titre et contenu requis (3 caractères min.).' });
      return;
    }

    setSavingNews(true);
    setFeedback(null);
    try {
      const publishAtIso =
        status === 'scheduled'
          ? new Date(`${publishDate}T07:00:00.000Z`).toISOString()
          : new Date().toISOString();

      const saved = await saveAdminNotification({
        title,
        body,
        category,
        priority,
        status,
        targetView,
        sourceUrl,
        publishAtIso,
      });

      let pushInfo = '';
      if (status === 'published' && alsoPush) {
        const res = await sendAdminPushBroadcast({
          adminToken,
          title: saved.title,
          body: saved.body,
          url: targetViewToUrl(saved.targetView),
          category: saved.category,
          notifId: saved.id,
          subscriptions: cloudSubs,
        });
        if (res.ok) {
          pushInfo = ` · Push : ${res.sent} envoyé(s)${res.failed ? `, ${res.failed} échec(s)` : ''}`;
        } else {
          pushInfo = ` · Push non envoyé (${res.error || 'VAPID non configuré'})`;
        }
      }

      setTitle('');
      setBody('');
      setSourceUrl('');
      setPriority('normal');
      setStatus('published');
      setFeedback({
        kind: 'ok',
        text: `Annonce enregistrée (${status === 'published' ? 'publiée' : status})${pushInfo}.`,
      });
      await loadAll();
      onDataChanged?.();
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Erreur lors de la publication.',
      });
    } finally {
      setSavingNews(false);
    }
  };

  const handleBroadcastExisting = async (item: AppNotification) => {
    setFeedback(null);
    const res = await sendAdminPushBroadcast({
      adminToken,
      title: item.title,
      body: item.body,
      url: targetViewToUrl(item.targetView),
      category: item.category,
      notifId: item.id,
      subscriptions: cloudSubs,
    });
    if (res.ok) {
      setFeedback({
        kind: 'ok',
        text: `Notification push diffusée : ${res.sent} appareil(s) atteint(s), ${res.pruned} expiré(s) nettoyé(s).`,
      });
    } else {
      setFeedback({
        kind: 'error',
        text: res.error || 'Impossible de diffuser en push.',
      });
    }
  };

  const handleArchiveToggle = async (item: AppNotification) => {
    if (!isCloudAdmin) return;
    try {
      await saveAdminNotification({
        id: item.id,
        title: item.title,
        body: item.body,
        category: item.category,
        priority: item.priority,
        status: item.status === 'archived' ? 'published' : 'archived',
        targetView: item.targetView,
        sourceUrl: item.sourceUrl,
        publishAtIso: item.publishAtIso,
      });
      await loadAll();
      onDataChanged?.();
    } catch {
      setFeedback({ kind: 'error', text: 'Impossible de mettre à jour le statut.' });
    }
  };

  const handleDelete = async (id: string) => {
    if (!isCloudAdmin) return;
    try {
      await deleteAdminNotification(id);
      await loadAll();
      onDataChanged?.();
    } catch {
      setFeedback({ kind: 'error', text: 'Impossible de supprimer cette annonce.' });
    }
  };

  const handleSaveDaily = async () => {
    if (!isCloudAdmin) return;
    setSavingDaily(true);
    setFeedback(null);
    try {
      const selectedQ =
        dailyQuestionId && questionById[dailyQuestionId]
          ? questionById[dailyQuestionId]
          : previewAutoDaily?.question || null;
      const previewText = selectedQ ? selectedQ.question.slice(0, 240) : '';
      const subjectLabel = selectedQ
        ? (SUBJECT_MAP[selectedQ.subject]?.shortLabel || 'Culture Générale').slice(0, 60)
        : '';

      await saveDailyContentOverride({
        dateKey: curateDate,
        dailyQuestionId,
        dailyQuestionNote,
        challengeTitle,
        challengeQuestionIds: challengeIds,
        challengeDurationMinutes: challengeMinutes,
        dailyQuestionPreview: previewText,
        dailyQuestionSubject: subjectLabel,
        pushTitle,
        pushBody,
        pushSendHourGmt,
      });
      setFeedback({
        kind: 'ok',
        text: `Programmation quotidienne et aperçu push enregistrés pour le ${curateDate}.`,
      });
      onDataChanged?.();
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Erreur de sauvegarde quotidienne.',
      });
    } finally {
      setSavingDaily(false);
    }
  };

  const handleBulkSyncUpcoming = async (days: number) => {
    if (!isCloudAdmin) return;
    setSyncingDays(true);
    setFeedback(null);
    try {
      let synced = 0;
      const base = new Date();
      for (let i = 0; i < days; i++) {
        const d = new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth(), base.getUTCDate() + i));
        const key = d.toISOString().slice(0, 10);
        const existing = await fetchDailyContentOverride(key);
        const auto = getDailyQuestion(key, existing);
        if (!auto?.question) continue;
        // Skip already customized push copy so manual edits are preserved
        if (existing?.dailyQuestionPreview && existing.dailyQuestionPreview.length > 10) {
          continue;
        }
        await saveDailyContentOverride({
          dateKey: key,
          dailyQuestionId: existing?.dailyQuestionId || '',
          dailyQuestionNote: existing?.dailyQuestionNote || '',
          challengeTitle: existing?.challengeTitle || '',
          challengeQuestionIds: existing?.challengeQuestionIds || [],
          challengeDurationMinutes:
            existing?.challengeDurationMinutes || settings.dailyChallengeMinutes || 10,
          dailyQuestionPreview: auto.question.question.slice(0, 240),
          dailyQuestionSubject: (
            SUBJECT_MAP[auto.question.subject]?.shortLabel || 'Culture Générale'
          ).slice(0, 60),
          pushTitle: existing?.pushTitle || '',
          pushBody: existing?.pushBody || '',
          pushSendHourGmt:
            typeof existing?.pushSendHourGmt === 'number' ? existing.pushSendHourGmt : -1,
        });
        synced += 1;
      }
      setFeedback({
        kind: 'ok',
        text: `${synced} jour(s) synchronisé(s) avec la vraie Question du jour pour les notifications hors application.`,
      });
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Erreur lors de la synchronisation des jours.',
      });
    } finally {
      setSyncingDays(false);
    }
  };

  const handleManualDispatch = async (
    mode: 'hourly' | 'question_du_jour' | 'defi_quotidien' | 'rappel'
  ) => {
    setDispatchingMode(mode);
    setFeedback(null);
    try {
      const res = await triggerAdminPushDispatch({ adminToken, mode });
      if (res.ok) {
        setFeedback({
          kind: 'ok',
          text: `Diffusion (${mode}) exécutée : ${res.sent} envoyé(s), ${res.failed} échec(s), ${res.pruned} expiré(s) nettoyé(s).`,
        });
        await loadAll();
      } else {
        setFeedback({
          kind: 'error',
          text: res.error || 'Diffusion impossible (vérifiez les clés VAPID).',
        });
      }
    } finally {
      setDispatchingMode(null);
    }
  };

  const handleSaveSettings = async (e: FormEvent) => {
    e.preventDefault();
    if (!isCloudAdmin) return;
    setSavingSettings(true);
    setFeedback(null);
    try {
      const saved = await saveNotificationSettings({
        dailyQuestionEnabled: settings.dailyQuestionEnabled,
        dailyChallengeEnabled: settings.dailyChallengeEnabled,
        dailyChallengeCount: settings.dailyChallengeCount,
        dailyChallengeMinutes: settings.dailyChallengeMinutes,
        reminderEnabled: settings.reminderEnabled,
        reminderHourGmt: settings.reminderHourGmt,
        dailyDispatchHourGmt: settings.dailyDispatchHourGmt,
        reminderInactivityDays: settings.reminderInactivityDays,
      });
      setSettings(saved);
      setFeedback({
        kind: 'ok',
        text: 'Paramètres d’automatisation enregistrés dans Firestore.',
      });
      onDataChanged?.();
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Impossible de sauvegarder les paramètres.',
      });
    } finally {
      setSavingSettings(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Status Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Abonnés Push</p>
          <p className="mt-1 font-mono text-2xl font-semibold text-slate-950 tabular-nums">
            {subscriberCount}
          </p>
          <p className="mt-0.5 text-xs text-slate-500">
            Stockage : {pushStatus?.storageMode || '—'}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Clés VAPID</p>
          <p
            className={`mt-1 text-sm font-semibold ${
              pushStatus?.vapidConfigured ? 'text-emerald-700' : 'text-amber-700'
            }`}
          >
            {pushStatus?.vapidConfigured ? 'Configurées' : 'À configurer'}
          </p>
          <p className="mt-0.5 text-xs text-slate-500">Web Push mobile</p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Cron Vercel</p>
          <p
            className={`mt-1 text-sm font-semibold ${
              pushStatus?.cronConfigured ? 'text-emerald-700' : 'text-amber-700'
            }`}
          >
            {pushStatus?.cronConfigured ? 'Sécurisé' : 'CRON_SECRET requis'}
          </p>
          <p className="mt-0.5 text-xs text-slate-500 tabular-nums">07h00 GMT / jour</p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Dernier envoi push</p>
          <p className="mt-1 font-mono text-sm font-semibold text-sky-800 tabular-nums">
            {pushStatus?.lastDispatch
              ? `${pushStatus.lastDispatch.sent} envoyé(s)`
              : 'Aucun envoi'}
          </p>
          <p className="mt-0.5 text-xs text-slate-500 tabular-nums">
            {pushStatus?.lastDispatch
              ? `${pushStatus.lastDispatch.dateKey} · ${String(pushStatus.lastDispatch.hourGmt).padStart(2, '0')}h GMT`
              : `${notifications.filter((n) => n.status === 'published').length} annonce(s) active(s)`}
          </p>
        </div>
      </div>

      {!isCloudAdmin && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
          Connectez-vous avec votre compte Google administrateur (Cloud) pour créer, modifier
          ou programmer des annonces dans Firestore.
        </div>
      )}

      {feedback && (
        <div
          role="status"
          className={`rounded-lg border px-4 py-2.5 text-xs font-medium ${
            feedback.kind === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : 'border-rose-200 bg-rose-50 text-rose-800'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Internal sub-tabs */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: 'news', label: 'Actualités & Diffusion', icon: Megaphone },
              { id: 'daily', label: 'Question & Défi du jour', icon: CalendarClock },
              { id: 'automation', label: 'Automatisation', icon: Bell },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setSubTab(t.id)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
                  subTab === t.id
                    ? 'bg-sky-700 text-white'
                    : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => void loadAll()}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Actualiser</span>
        </button>
      </div>

      {/* Sub-tab 1: News & Broadcast */}
      {subTab === 'news' && (
        <div className="space-y-5">
          <form
            onSubmit={(e) => void handlePublishNews(e)}
            className="rounded-xl border border-slate-200 bg-white p-5 space-y-4"
          >
            <h3 className="font-display text-base font-semibold text-slate-950">
              Publier une actualité ou une alerte concours
            </h3>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Titre
                </label>
                <input
                  type="text"
                  required
                  maxLength={140}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Ex. Ouverture des inscriptions Concours Directs 2026"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-sky-700 focus:outline-none"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Message
                </label>
                <textarea
                  required
                  rows={3}
                  maxLength={1500}
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                  placeholder="Détails officiels, dates clés et consigne pour les candidats…"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-sky-700 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Catégorie
                </label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as NotificationCategory)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                >
                  {(Object.keys(CATEGORY_LABELS) as NotificationCategory[]).map((k) => (
                    <option key={k} value={k}>
                      {CATEGORY_LABELS[k]}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Priorité
                </label>
                <select
                  value={priority}
                  onChange={(e) => setPriority(e.target.value as NotificationPriority)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                >
                  <option value="normal">Normale</option>
                  <option value="important">Importante</option>
                  <option value="urgent">Urgente</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Statut
                </label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as NotificationStatus)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                >
                  <option value="published">Publier immédiatement</option>
                  <option value="scheduled">Programmer à une date</option>
                  <option value="draft">Brouillon</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Ouvrir dans l’app
                </label>
                <select
                  value={targetView}
                  onChange={(e) => setTargetView(e.target.value as NotificationTargetView)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                >
                  {(Object.keys(TARGET_VIEW_LABELS) as NotificationTargetView[]).map((k) => (
                    <option key={k} value={k}>
                      {TARGET_VIEW_LABELS[k]}
                    </option>
                  ))}
                </select>
              </div>

              {status === 'scheduled' && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Date de publication (GMT)
                  </label>
                  <input
                    type="date"
                    value={publishDate}
                    onChange={(e) => setPublishDate(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
                  />
                </div>
              )}

              <div className={status === 'scheduled' ? '' : 'sm:col-span-2'}>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Lien officiel HTTPS (optionnel)
                </label>
                <input
                  type="url"
                  value={sourceUrl}
                  onChange={(e) => setSourceUrl(e.target.value)}
                  placeholder="https://www.fonction-publique.gov.bf/..."
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={alsoPush}
                  onChange={(e) => setAlsoPush(e.target.checked)}
                  disabled={status !== 'published'}
                  className="h-4 w-4 rounded border-slate-300 text-sky-700"
                />
                <span>Envoyer aussi en notification push aux téléphones abonnés</span>
              </label>

              <button
                type="submit"
                disabled={savingNews || !isCloudAdmin}
                className="inline-flex items-center gap-2 rounded-lg bg-sky-700 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-800 disabled:opacity-50"
              >
                <Send className="h-4 w-4" />
                <span>{savingNews ? 'Enregistrement…' : 'Enregistrer et publier'}</span>
              </button>
            </div>
          </form>

          {/* Existing notifications list */}
          <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
            <div className="border-b border-slate-200 px-5 py-3">
              <h4 className="text-sm font-semibold text-slate-900">
                Historique des annonces ({notifications.length})
              </h4>
            </div>
            {notifications.length === 0 ? (
              <p className="px-5 py-8 text-center text-xs text-slate-500">
                Aucune annonce enregistrée pour le moment.
              </p>
            ) : (
              <div className="divide-y divide-slate-100">
                {notifications.map((n) => (
                  <div
                    key={n.id}
                    className="flex flex-col justify-between gap-3 px-5 py-3.5 sm:flex-row sm:items-center"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold">
                        <span className="text-sky-800">{CATEGORY_LABELS[n.category]}</span>
                        <span
                          className={
                            n.status === 'published'
                              ? 'text-emerald-700'
                              : n.status === 'scheduled'
                                ? 'text-amber-700'
                                : 'text-slate-500'
                          }
                        >
                          · {n.status}
                        </span>
                        <span className="text-slate-400 tabular-nums">
                          · {n.publishAtIso.slice(0, 10)}
                        </span>
                      </div>
                      <p className="truncate text-sm font-semibold text-slate-950">{n.title}</p>
                      <p className="line-clamp-2 text-xs text-slate-600">{n.body}</p>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {n.status === 'published' && (
                        <button
                          type="button"
                          onClick={() => void handleBroadcastExisting(n)}
                          title="Diffuser en push"
                          className="inline-flex items-center gap-1 rounded-md border border-sky-200 bg-sky-50 px-2.5 py-1.5 text-xs font-medium text-sky-800 hover:bg-sky-100"
                        >
                          <Send className="h-3 w-3" />
                          <span>Push</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => void handleArchiveToggle(n)}
                        title={n.status === 'archived' ? 'Republier' : 'Archiver'}
                        className="rounded-md border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100"
                      >
                        <Archive className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDelete(n.id)}
                        title="Supprimer"
                        className="rounded-md border border-slate-200 p-1.5 text-slate-500 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Sub-tab 2: Daily curation */}
      {subTab === 'daily' && (
        <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-display text-base font-semibold text-slate-950">
                Personnaliser la Question et le Défi du jour
              </h3>
              <p className="text-xs text-slate-500">
                Si aucun choix manuel n’est défini, la sélection automatique déterministe puise
                dans les {allQuestions.length.toLocaleString('fr-FR')} QCM.
              </p>
            </div>
            <input
              type="date"
              value={curateDate}
              onChange={(e) => setCurateDate(e.target.value)}
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-900"
            />
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 space-y-1">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                Question automatique prévue ({curateDate})
              </p>
              <p className="text-xs text-slate-800">
                {previewAutoDaily?.question.question || '—'}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 space-y-1">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                Défi automatique prévu ({previewAutoChallenge.questions.length} Q)
              </p>
              <p className="text-xs font-medium text-slate-800">
                {previewAutoChallenge.title}
              </p>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                ID Question du jour imposée (optionnel)
              </label>
              <input
                type="text"
                value={dailyQuestionId}
                onChange={(e) => setDailyQuestionId(e.target.value)}
                placeholder="Laisser vide pour mode automatique"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 font-mono"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Note pédagogique (optionnel)
              </label>
              <input
                type="text"
                value={dailyQuestionNote}
                onChange={(e) => setDailyQuestionNote(e.target.value)}
                placeholder="Ex. Sujet tombé au concours 2025"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Titre personnalisé du défi
              </label>
              <input
                type="text"
                value={challengeTitle}
                onChange={(e) => setChallengeTitle(e.target.value)}
                placeholder="Ex. Spécial Actualités 2026"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Durée du défi (minutes)
              </label>
              <input
                type="number"
                min={3}
                max={30}
                value={challengeMinutes}
                onChange={(e) => setChallengeMinutes(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
              />
            </div>
          </div>

          {/* Per-date off-app push scheduling (Option B) */}
          <div className="rounded-lg border border-sky-200 bg-sky-50/50 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="text-xs font-semibold text-sky-950">
                  Notification téléphone programmée ({curateDate})
                </h4>
                <p className="text-[11px] text-slate-600">
                  L’aperçu réel de la Question du jour est automatiquement joint à la sauvegarde.
                </p>
              </div>
              <button
                type="button"
                disabled={syncingDays || !isCloudAdmin}
                onClick={() => void handleBulkSyncUpcoming(14)}
                className="rounded-lg border border-sky-300 bg-white px-3 py-1.5 text-xs font-semibold text-sky-800 hover:bg-sky-50 disabled:opacity-50"
              >
                {syncingDays ? 'Synchronisation…' : 'Pré-remplir les 14 prochains jours'}
              </button>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Titre push personnalisé (optionnel)
                </label>
                <input
                  type="text"
                  maxLength={120}
                  value={pushTitle}
                  onChange={(e) => setPushTitle(e.target.value)}
                  placeholder="Ex. Question du jour · Droit"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Message push personnalisé (optionnel)
                </label>
                <input
                  type="text"
                  maxLength={300}
                  value={pushBody}
                  onChange={(e) => setPushBody(e.target.value)}
                  placeholder="Vide = extrait automatique du QCM"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Heure d’envoi imposée (GMT)
                </label>
                <select
                  value={pushSendHourGmt}
                  onChange={(e) => setPushSendHourGmt(Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                >
                  <option value={-1}>Respecter l’heure de chaque candidat</option>
                  <option value={6}>06h00 GMT (imposé)</option>
                  <option value={7}>07h00 GMT (imposé)</option>
                  <option value={8}>08h00 GMT (imposé)</option>
                  <option value={12}>12h00 GMT (imposé)</option>
                  <option value={18}>18h00 GMT (imposé)</option>
                  <option value={20}>20h00 GMT (imposé)</option>
                </select>
              </div>
            </div>
          </div>

          {/* Search helper */}
          <div className="space-y-2 border-t border-slate-200 pt-4">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={qSearch}
                onChange={(e) => setQSearch(e.target.value)}
                placeholder="Rechercher un QCM par mot-clé ou identifiant…"
                className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-sm text-slate-900"
              />
            </div>
            <div className="max-h-52 overflow-y-auto divide-y divide-slate-100 rounded-lg border border-slate-200">
              {matchingQuestions.map((q) => {
                const inChallenge = challengeIds.includes(q.id);
                return (
                  <div
                    key={q.id}
                    className="flex items-center justify-between gap-3 px-3 py-2 text-xs hover:bg-slate-50"
                  >
                    <p className="min-w-0 truncate text-slate-800">
                      <span className="font-mono text-slate-400 mr-2">{q.id}</span>
                      {q.question}
                    </p>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => setDailyQuestionId(q.id)}
                        className="rounded border border-slate-200 px-2 py-1 font-medium text-sky-800 hover:bg-sky-50"
                      >
                        Q. du jour
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (inChallenge) {
                            setChallengeIds((prev) => prev.filter((id) => id !== q.id));
                          } else if (challengeIds.length < 10) {
                            setChallengeIds((prev) => [...prev, q.id]);
                          }
                        }}
                        className={`rounded border px-2 py-1 font-medium ${
                          inChallenge
                            ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                            : 'border-slate-200 text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        {inChallenge ? 'Retirer' : '+ Défi'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {challengeIds.length > 0 && (
              <p className="text-xs text-slate-600 tabular-nums">
                Défi personnalisé : <strong>{challengeIds.length}</strong> / 10 QCM sélectionnés
                {challengeIds.length < 5 && ' (minimum 5 requis pour remplacer la sélection auto)'}.
                {dailyQuestionId && questionById[dailyQuestionId] && (
                  <span className="ml-2 text-sky-800">
                    <CheckCircle2 className="inline h-3.5 w-3.5 mr-0.5" />
                    Q. du jour imposée : {dailyQuestionId}
                  </span>
                )}
              </p>
            )}
          </div>

          <div className="flex justify-end">
            <button
              type="button"
              disabled={savingDaily || !isCloudAdmin}
              onClick={() => void handleSaveDaily()}
              className="inline-flex items-center gap-2 rounded-lg bg-sky-700 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-800 disabled:opacity-50"
            >
              <Save className="h-4 w-4" />
              <span>{savingDaily ? 'Sauvegarde…' : 'Enregistrer la programmation'}</span>
            </button>
          </div>
        </div>
      )}

      {/* Sub-tab 3: Automation settings */}
      {subTab === 'automation' && (
        <form
          onSubmit={(e) => void handleSaveSettings(e)}
          className="rounded-xl border border-slate-200 bg-white p-5 space-y-5"
        >
          <h3 className="font-display text-base font-semibold text-slate-950">
            Paramètres d’automatisation quotidienne
          </h3>

          <div className="grid gap-3 sm:grid-cols-3">
            <label className="flex cursor-pointer items-center gap-2.5 rounded-lg border border-slate-200 p-3">
              <input
                type="checkbox"
                checked={settings.dailyQuestionEnabled}
                onChange={(e) =>
                  setSettings((prev) => ({
                    ...prev,
                    dailyQuestionEnabled: e.target.checked,
                  }))
                }
                className="h-4 w-4 rounded border-slate-300 text-sky-700"
              />
              <span className="text-xs font-semibold text-slate-800">
                Question du jour auto
              </span>
            </label>

            <label className="flex cursor-pointer items-center gap-2.5 rounded-lg border border-slate-200 p-3">
              <input
                type="checkbox"
                checked={settings.dailyChallengeEnabled}
                onChange={(e) =>
                  setSettings((prev) => ({
                    ...prev,
                    dailyChallengeEnabled: e.target.checked,
                  }))
                }
                className="h-4 w-4 rounded border-slate-300 text-sky-700"
              />
              <span className="text-xs font-semibold text-slate-800">
                Défi quotidien auto
              </span>
            </label>

            <label className="flex cursor-pointer items-center gap-2.5 rounded-lg border border-slate-200 p-3">
              <input
                type="checkbox"
                checked={settings.reminderEnabled}
                onChange={(e) =>
                  setSettings((prev) => ({
                    ...prev,
                    reminderEnabled: e.target.checked,
                  }))
                }
                className="h-4 w-4 rounded border-slate-300 text-sky-700"
              />
              <span className="text-xs font-semibold text-slate-800">
                Rappels de révision
              </span>
            </label>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                QCM par défi (5–10)
              </label>
              <input
                type="number"
                min={5}
                max={10}
                value={settings.dailyChallengeCount}
                onChange={(e) =>
                  setSettings((prev) => ({
                    ...prev,
                    dailyChallengeCount: Number(e.target.value),
                  }))
                }
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Durée défi (min)
              </label>
              <input
                type="number"
                min={3}
                max={30}
                value={settings.dailyChallengeMinutes}
                onChange={(e) =>
                  setSettings((prev) => ({
                    ...prev,
                    dailyChallengeMinutes: Number(e.target.value),
                  }))
                }
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Heure envoi matin (GMT)
              </label>
              <input
                type="number"
                min={0}
                max={23}
                value={settings.dailyDispatchHourGmt}
                onChange={(e) =>
                  setSettings((prev) => ({
                    ...prev,
                    dailyDispatchHourGmt: Number(e.target.value),
                  }))
                }
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Seuil rappel (jours)
              </label>
              <input
                type="number"
                min={1}
                max={14}
                value={settings.reminderInactivityDays}
                onChange={(e) =>
                  setSettings((prev) => ({
                    ...prev,
                    reminderInactivityDays: Number(e.target.value),
                  }))
                }
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
              />
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-600 space-y-2">
            <p className="font-semibold text-slate-800">
              Planification horaire gratuite (Vercel Hobby + GitHub Actions)
            </p>
            <p>
              Le fichier <code className="font-mono">vercel.json</code> exécute{' '}
              <code className="font-mono">/api/notifications/dispatch</code> chaque jour à{' '}
              <strong>07h00 GMT</strong>. Pour respecter l’heure exacte choisie par chaque
              candidat (06h–21h GMT) et envoyer les rappels de rattrapage, activez le workflow
              inclus <code className="font-mono">.github/workflows/push-dispatch.yml</code>{' '}
              (secrets GitHub : <code className="font-mono">APP_URL</code> et{' '}
              <code className="font-mono">CRON_SECRET</code>).
            </p>
            <div className="flex flex-wrap gap-2 pt-1">
              <button
                type="button"
                disabled={dispatchingMode !== null}
                onClick={() => void handleManualDispatch('hourly')}
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-100 disabled:opacity-50"
              >
                {dispatchingMode === 'hourly' ? 'Exécution…' : 'Exécuter le créneau actuel'}
              </button>
              <button
                type="button"
                disabled={dispatchingMode !== null}
                onClick={() => void handleManualDispatch('question_du_jour')}
                className="rounded-lg border border-sky-200 bg-white px-3 py-1.5 text-xs font-semibold text-sky-800 hover:bg-sky-50 disabled:opacity-50"
              >
                {dispatchingMode === 'question_du_jour'
                  ? 'Envoi…'
                  : 'Forcer Q. du jour maintenant'}
              </button>
              <button
                type="button"
                disabled={dispatchingMode !== null}
                onClick={() => void handleManualDispatch('rappel')}
                className="rounded-lg border border-emerald-200 bg-white px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-50 disabled:opacity-50"
              >
                {dispatchingMode === 'rappel' ? 'Envoi…' : 'Forcer rappel maintenant'}
              </button>
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={savingSettings || !isCloudAdmin}
              className="inline-flex items-center gap-2 rounded-lg bg-sky-700 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-800 disabled:opacity-50"
            >
              <Save className="h-4 w-4" />
              <span>{savingSettings ? 'Sauvegarde…' : 'Enregistrer les réglages'}</span>
            </button>
          </div>

          {/* Dispatch History Log Table */}
          <div className="border-t border-slate-200 pt-4 space-y-2.5">
            <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Historique des derniers envois push
            </h4>
            {!pushStatus?.recentLogs || pushStatus.recentLogs.length === 0 ? (
              <p className="text-xs text-slate-500">
                Aucun envoi enregistré pour le moment sur ce serveur.
              </p>
            ) : (
              <div className="overflow-x-auto rounded-lg border border-slate-200">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 bg-slate-50 text-slate-500">
                    <tr>
                      <th className="px-3 py-2">Date / Heure GMT</th>
                      <th className="px-3 py-2">Mode</th>
                      <th className="px-3 py-2">Source</th>
                      <th className="px-3 py-2 text-right">Ciblés</th>
                      <th className="px-3 py-2 text-right">Envoyés</th>
                      <th className="px-3 py-2 text-right">Échecs</th>
                      <th className="px-3 py-2 text-right">Nettoyés</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {pushStatus.recentLogs.slice(0, 15).map((log) => (
                      <tr key={log.id} className="hover:bg-slate-50/70">
                        <td className="px-3 py-2 font-mono text-slate-700 whitespace-nowrap tabular-nums">
                          {log.dateKey} · {String(log.hourGmt).padStart(2, '0')}h
                        </td>
                        <td className="px-3 py-2 font-medium text-slate-800 whitespace-nowrap">
                          {log.mode}
                        </td>
                        <td className="px-3 py-2 text-slate-600 whitespace-nowrap">
                          {log.trigger}
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-700">
                          {log.targeted}
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums font-semibold text-emerald-700">
                          {log.sent}
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums text-rose-700">
                          {log.failed}
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-500">
                          {log.pruned}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </form>
      )}
    </div>
  );
}
