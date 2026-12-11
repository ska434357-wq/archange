import { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Cloud,
  LogIn,
  LogOut,
  Play,
  Plus,
  RefreshCw,
  Trophy,
  Users,
} from 'lucide-react';
import { SUBJECTS, SUBJECT_MAP } from '../data/subjects';
import {
  closeCloudChallenge,
  createCloudChallenge,
  subscribeChallengeLeaderboard,
  subscribeOpenChallenges,
  type CloudChallenge,
  type CloudChallengeEntry,
} from '../services/cloudSync';
import type { SubjectSlug } from '../types/bank';
import { allExams, formatDuration } from '../utils/bankStore';

interface ChallengesViewProps {
  user: User | null;
  authReady: boolean;
  syncStatus: 'idle' | 'syncing' | 'synced' | 'error';
  lastSyncIso: string | null;
  onSignIn: () => void;
  onSignOut: () => void;
  onManualSync: () => void;
  onStartChallenge: (challenge: CloudChallenge) => void;
}

export function ChallengesView({
  user,
  authReady,
  syncStatus,
  lastSyncIso,
  onSignIn,
  onSignOut,
  onManualSync,
  onStartChallenge,
}: ChallengesViewProps) {
  const [challenges, setChallenges] = useState<CloudChallenge[]>([]);
  const [selectedChallengeId, setSelectedChallengeId] = useState<string | null>(null);
  const [leaderboard, setLeaderboard] = useState<CloudChallengeEntry[]>([]);
  const [creating, setCreating] = useState(false);

  // New challenge form
  const [kind, setKind] = useState<'concours_blanc' | 'sprint'>('concours_blanc');
  const [examNum, setExamNum] = useState<number>(1);
  const [subjectSlug, setSubjectSlug] = useState<SubjectSlug>('actualites-burkina');
  const [title, setTitle] = useState<string>('Défi Concours Blanc N°1');
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (!authReady || !user) {
      setChallenges([]);
      setSelectedChallengeId(null);
      return;
    }
    const unsub = subscribeOpenChallenges((list) => {
      setChallenges(list);
      setSelectedChallengeId((prev) =>
        prev && list.some((c) => c.id === prev) ? prev : list[0]?.id ?? null
      );
    });
    return unsub;
  }, [authReady, user]);

  useEffect(() => {
    if (!authReady || !user || !selectedChallengeId) {
      setLeaderboard([]);
      return;
    }
    const unsub = subscribeChallengeLeaderboard(selectedChallengeId, (entries) => {
      setLeaderboard(entries);
    });
    return unsub;
  }, [authReady, user, selectedChallengeId]);

  const handleKindOrSelectionChange = (
    nextKind: 'concours_blanc' | 'sprint',
    nextExam: number,
    nextSubj: SubjectSlug
  ) => {
    setKind(nextKind);
    setExamNum(nextExam);
    setSubjectSlug(nextSubj);
    if (nextKind === 'concours_blanc') {
      setTitle(`Défi Concours Blanc N°${nextExam}`);
    } else {
      setTitle(`Sprint ${SUBJECT_MAP[nextSubj].shortLabel} (20 Q)`);
    }
  };

  const handleCreateChallenge = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    const cleanTitle = title.trim();
    if (cleanTitle.length < 3) {
      setFormError('Le titre doit contenir au moins 3 caractères.');
      return;
    }
    setFormError(null);
    setCreating(true);
    try {
      const id = await createCloudChallenge({
        creatorId: user.uid,
        creatorName: user.displayName || user.email?.split('@')[0] || 'Candidat',
        title: cleanTitle,
        examNumber: kind === 'concours_blanc' ? examNum : 0,
        subjectSlug: kind === 'concours_blanc' ? 'all' : subjectSlug,
        questionCount: kind === 'concours_blanc' ? 50 : 20,
        durationMinutes: kind === 'concours_blanc' ? 45 : 15,
      });
      setSelectedChallengeId(id);
    } catch {
      setFormError('Impossible de créer le défi pour le moment.');
    } finally {
      setCreating(false);
    }
  };

  const selectedChallenge = challenges.find((c) => c.id === selectedChallengeId) ?? null;

  return (
    <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 space-y-8">
      <div className="space-y-1.5">
        <p className="text-xs font-medium text-slate-500">
          Synchronisation multi-appareils · Défis chronométrés & Classement en ligne
        </p>
        <h1 className="font-display text-3xl font-semibold text-slate-950">
          Cloud Sync & Mode Défi
        </h1>
      </div>

      {/* Cloud Account & Sync Panel */}
      <section className="rounded-xl border border-slate-200 bg-white p-6">
        {!authReady ? (
          <p className="text-sm text-slate-500">Vérification de votre session...</p>
        ) : !user ? (
          <div className="flex flex-col justify-between gap-6 sm:flex-row sm:items-center">
            <div className="space-y-1.5 max-w-2xl">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-950">
                <Cloud className="h-4 w-4 text-sky-700" />
                <span>Sauvegardez votre progression et défiez d’autres candidats</span>
              </div>
              <p className="text-sm leading-relaxed text-slate-600">
                Connectez-vous avec Google pour synchroniser vos scores, favoris et erreurs
                entre téléphone et ordinateur, et participer aux classements des concours blancs.
              </p>
            </div>

            <button
              type="button"
              onClick={onSignIn}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-sky-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-sky-800 whitespace-nowrap shrink-0"
            >
              <LogIn className="h-4 w-4" />
              <span>Connexion Google</span>
            </button>
          </div>
        ) : (
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <span className="font-semibold text-slate-950">
                  {user.displayName || user.email}
                </span>
                <span aria-hidden="true" className="text-slate-300">
                  ·
                </span>
                <span className="text-xs font-medium text-emerald-700">
                  {syncStatus === 'syncing'
                    ? 'Synchronisation en cours...'
                    : syncStatus === 'error'
                      ? 'Erreur de synchronisation'
                      : 'Compte connecté et synchronisé'}
                </span>
              </div>
              <p className="text-xs text-slate-500">
                Vos 23 concours blancs, favoris et statistiques sont sauvegardés dans le Cloud
                {lastSyncIso
                  ? ` (dernière mise à jour à ${new Date(lastSyncIso).toLocaleTimeString(
                      'fr-FR',
                      { hour: '2-digit', minute: '2-digit' }
                    )})`
                  : ''}
                .
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={onManualSync}
                disabled={syncStatus === 'syncing'}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${
                    syncStatus === 'syncing' ? 'animate-spin' : ''
                  }`}
                />
                <span>Synchroniser</span>
              </button>
              <button
                type="button"
                onClick={onSignOut}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>Déconnexion</span>
              </button>
            </div>
          </div>
        )}
      </section>

      {user && (
        <div className="grid gap-8 lg:grid-cols-12 lg:items-start">
          {/* Left Column: Create Challenge + Open Challenges List */}
          <div className="lg:col-span-6 space-y-6">
            <form
              onSubmit={handleCreateChallenge}
              className="rounded-xl border border-slate-200 bg-white p-6 space-y-4"
            >
              <div className="space-y-1">
                <h2 className="font-display text-xl font-semibold text-slate-950">
                  Lancer un nouveau défi
                </h2>
                <p className="text-xs text-slate-500">
                  Créez une session publique chronométrée pour vous mesurer aux autres candidats.
                </p>
              </div>

              <div className="grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-1">
                <button
                  type="button"
                  onClick={() =>
                    handleKindOrSelectionChange('concours_blanc', examNum, subjectSlug)
                  }
                  className={`rounded-md px-3 py-2 text-xs font-semibold transition-colors ${
                    kind === 'concours_blanc'
                      ? 'bg-white text-slate-950 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Concours Blanc (50 Q)
                </button>
                <button
                  type="button"
                  onClick={() =>
                    handleKindOrSelectionChange('sprint', examNum, subjectSlug)
                  }
                  className={`rounded-md px-3 py-2 text-xs font-semibold transition-colors ${
                    kind === 'sprint'
                      ? 'bg-white text-slate-950 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Sprint Matière (20 Q)
                </button>
              </div>

              {kind === 'concours_blanc' ? (
                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold text-slate-700">
                    Épreuve de référence
                  </label>
                  <select
                    value={examNum}
                    onChange={(e) =>
                      handleKindOrSelectionChange(
                        'concours_blanc',
                        Number(e.target.value),
                        subjectSlug
                      )
                    }
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900"
                  >
                    {allExams.map((ex) => (
                      <option key={ex.number} value={ex.number}>
                        {ex.title} (50 Q · 45 min)
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold text-slate-700">
                    Discipline du sprint
                  </label>
                  <select
                    value={subjectSlug}
                    onChange={(e) =>
                      handleKindOrSelectionChange(
                        'sprint',
                        examNum,
                        e.target.value as SubjectSlug
                      )
                    }
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900"
                  >
                    {SUBJECTS.map((s) => (
                      <option key={s.slug} value={s.slug}>
                        {s.label} (20 Q · 15 min)
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-700">
                  Titre du défi
                </label>
                <input
                  type="text"
                  maxLength={120}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 focus:border-sky-600 focus:bg-white focus:outline-none"
                />
              </div>

              {formError && <p className="text-xs font-medium text-rose-700">{formError}</p>}

              <button
                type="submit"
                disabled={creating}
                className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-sky-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-sky-800 disabled:opacity-50"
              >
                <Plus className="h-4 w-4" />
                <span>{creating ? 'Publication...' : 'Publier ce défi'}</span>
              </button>
            </form>

            {/* Open Challenges List */}
            <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
              <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
                <div className="flex items-center gap-2">
                  <Users className="h-4 w-4 text-sky-700" />
                  <h2 className="font-display text-lg font-semibold text-slate-950">
                    Défis en cours ({challenges.length})
                  </h2>
                </div>
              </div>

              {challenges.length === 0 ? (
                <div className="px-6 py-10 text-center text-sm text-slate-500">
                  Aucun défi ouvert actuellement. Lancez le premier ci-dessus.
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {challenges.map((ch) => {
                    const isSelected = ch.id === selectedChallengeId;
                    const isOwner = ch.creatorId === user.uid;
                    return (
                      <div
                        key={ch.id}
                        className={`p-5 space-y-3 transition-colors ${
                          isSelected ? 'bg-sky-50/50' : ''
                        }`}
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="space-y-1">
                            <button
                              type="button"
                              onClick={() => setSelectedChallengeId(ch.id)}
                              className="text-left text-sm font-semibold text-slate-950 hover:text-sky-800"
                            >
                              {ch.title}
                            </button>
                            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 tabular-nums">
                              <span>Par {ch.creatorName}</span>
                              <span aria-hidden="true">·</span>
                              <span>
                                {ch.examNumber > 0
                                  ? `Concours Blanc N°${ch.examNumber}`
                                  : SUBJECT_MAP[ch.subjectSlug as SubjectSlug]?.shortLabel ??
                                    'Sprint'}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span>
                                {ch.questionCount} Q · {ch.durationMinutes} min
                              </span>
                            </div>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => onStartChallenge(ch)}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-sky-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-sky-800 whitespace-nowrap"
                          >
                            <Play className="h-3.5 w-3.5" />
                            <span>Relever le défi</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => setSelectedChallengeId(ch.id)}
                            className={`rounded-lg border px-3 py-1.5 text-xs font-semibold whitespace-nowrap ${
                              isSelected
                                ? 'border-sky-600 bg-white text-sky-800'
                                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                            }`}
                          >
                            Classement
                          </button>

                          {isOwner && (
                            <button
                              type="button"
                              onClick={() => void closeCloudChallenge(ch.id)}
                              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-rose-700 whitespace-nowrap"
                            >
                              Clôturer
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </div>

          {/* Right Column: Live Challenge Leaderboard */}
          <section className="lg:col-span-6 rounded-xl border border-slate-200 bg-white overflow-hidden">
            <div className="border-b border-slate-200 px-6 py-4 space-y-1">
              <div className="flex items-center gap-2">
                <Trophy className="h-4 w-4 text-amber-600" />
                <h2 className="font-display text-xl font-semibold text-slate-950">
                  Classement en direct
                </h2>
              </div>
              <p className="text-xs text-slate-500">
                {selectedChallenge
                  ? `${selectedChallenge.title} — classé par note /20 puis rapidité`
                  : 'Sélectionnez un défi pour afficher son classement'}
              </p>
            </div>

            {!selectedChallenge ? (
              <div className="px-6 py-12 text-center text-sm text-slate-500">
                Aucun défi sélectionné.
              </div>
            ) : leaderboard.length === 0 ? (
              <div className="px-6 py-12 text-center space-y-3">
                <p className="text-sm text-slate-600">
                  Aucun candidat n’a encore soumis de score sur ce défi.
                </p>
                <button
                  type="button"
                  onClick={() => onStartChallenge(selectedChallenge)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-sky-700 px-4 py-2 text-xs font-semibold text-white hover:bg-sky-800"
                >
                  <Play className="h-3.5 w-3.5" />
                  <span>Être le premier à composer</span>
                </button>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                    <tr>
                      <th className="px-5 py-3">Rang</th>
                      <th className="px-5 py-3">Candidat</th>
                      <th className="px-5 py-3">Score</th>
                      <th className="px-5 py-3">Note / 20</th>
                      <th className="px-5 py-3 text-right">Temps</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {leaderboard.map((entry, idx) => {
                      const isMe = entry.uid === user.uid;
                      return (
                        <tr
                          key={entry.uid}
                          className={isMe ? 'bg-sky-50/70 font-semibold' : ''}
                        >
                          <td className="px-5 py-3.5 font-mono text-slate-700 tabular-nums">
                            #{idx + 1}
                          </td>
                          <td className="px-5 py-3.5 text-slate-900">
                            {entry.candidateName}
                            {isMe ? ' (Vous)' : ''}
                          </td>
                          <td className="px-5 py-3.5 font-mono text-slate-700 tabular-nums">
                            {entry.correctCount}/{entry.totalQuestions}
                          </td>
                          <td className="px-5 py-3.5 font-mono font-semibold text-sky-800 tabular-nums">
                            {entry.scoreOutOf20.toFixed(1)}
                          </td>
                          <td className="px-5 py-3.5 text-right font-mono text-slate-600 tabular-nums">
                            {formatDuration(entry.durationSeconds)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}
    </main>
  );
}
