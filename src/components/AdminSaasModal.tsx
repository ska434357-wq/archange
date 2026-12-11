import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Ban,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  KeyRound,
  Lock,
  Plus,
  RefreshCw,
  Search,
  Share2,
  Shield,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import type {
  CodeEffectiveStatus,
  SaasAdminStatus,
  SaasCodeRecord,
  SaasStats,
} from '../types/saas';
import { formatSaasDate } from '../utils/saasAuth';

interface AdminSaasModalProps {
  isOpen: boolean;
  adminToken: string | null;
  hasAppAccess: boolean;
  onSetAdminToken: (token: string | null) => void;
  onEnterAsAdmin: () => void;
  onClose: () => void;
}

const EMPTY_STATS: SaasStats = {
  total: 0,
  available: 0,
  active: 0,
  expired: 0,
  revoked: 0,
  plan6m: 0,
  plan12m: 0,
};

export function AdminSaasModal({
  isOpen,
  adminToken,
  hasAppAccess,
  onSetAdminToken,
  onEnterAsAdmin,
  onClose,
}: AdminSaasModalProps) {
  // PIN auth state
  const [adminStatus, setAdminStatus] = useState<SaasAdminStatus | null>(null);
  const [statusLoading, setStatusLoading] = useState(false);
  const [pinInput, setPinInput] = useState('');
  const [confirmPinInput, setConfirmPinInput] = useState('');
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  // Dashboard state
  const [codes, setCodes] = useState<SaasCodeRecord[]>([]);
  const [stats, setStats] = useState<SaasStats>(EMPTY_STATS);
  const [loadingCodes, setLoadingCodes] = useState(false);
  const [dashError, setDashError] = useState<string | null>(null);

  // Generator state
  const [planMonths, setPlanMonths] = useState<6 | 12>(6);
  const [count, setCount] = useState<number>(1);
  const [label, setLabel] = useState('');
  const [generating, setGenerating] = useState(false);
  const [newlyCreated, setNewlyCreated] = useState<SaasCodeRecord[]>([]);

  // Filtering & copy feedback
  const [filterStatus, setFilterStatus] = useState<'all' | CodeEffectiveStatus>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const fetchStatus = useCallback(async () => {
    setStatusLoading(true);
    setAuthError(null);
    try {
      const res = await fetch('/api/saas/admin/status');
      if (!res.ok) throw new Error('status error');
      const data = (await res.json()) as SaasAdminStatus;
      setAdminStatus(data);
    } catch {
      setAuthError('Serveur SaaS indisponible. Vérifiez que le serveur est actif.');
    } finally {
      setStatusLoading(false);
    }
  }, []);

  const fetchCodes = useCallback(
    async (token: string) => {
      setLoadingCodes(true);
      setDashError(null);
      try {
        const res = await fetch('/api/saas/admin/codes', {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.status === 401) {
          onSetAdminToken(null);
          setAuthError('Session administrateur expirée. Veuillez saisir votre PIN.');
          return;
        }
        const data = (await res.json()) as {
          codes?: SaasCodeRecord[];
          stats?: SaasStats;
          error?: string;
        };
        if (!res.ok) {
          setDashError(data.error || 'Erreur de chargement des codes.');
          return;
        }
        setCodes(data.codes || []);
        setStats(data.stats || EMPTY_STATS);
      } catch {
        setDashError('Impossible de joindre le serveur.');
      } finally {
        setLoadingCodes(false);
      }
    },
    [onSetAdminToken]
  );

  useEffect(() => {
    if (!isOpen) return;
    if (!adminToken) {
      void fetchStatus();
    } else {
      void fetchCodes(adminToken);
    }
  }, [isOpen, adminToken, fetchStatus, fetchCodes]);

  const handleCopy = async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev));
      }, 1800);
    } catch {
      // Clipboard fallback ignored
    }
  };

  const handleClaimOrLogin = async (e: FormEvent) => {
    e.preventDefault();
    const cleanedPin = pinInput.trim();
    if (!cleanedPin) {
      setAuthError('Veuillez saisir votre code PIN.');
      return;
    }

    if (adminStatus?.needsSetup) {
      if (cleanedPin.length < 4) {
        setAuthError('Le code PIN doit contenir au moins 4 caractères.');
        return;
      }
      if (cleanedPin !== confirmPinInput.trim()) {
        setAuthError('Les deux saisies du code PIN ne correspondent pas.');
        return;
      }
    }

    setAuthLoading(true);
    setAuthError(null);

    try {
      const endpoint = adminStatus?.needsSetup
        ? '/api/saas/admin/claim'
        : '/api/saas/admin/login';

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pin: cleanedPin }),
      });

      const data = (await res.json()) as { token?: string; error?: string };
      if (!res.ok || !data.token) {
        setAuthError(data.error || 'Code PIN refusé.');
        return;
      }

      setPinInput('');
      setConfirmPinInput('');
      onSetAdminToken(data.token);
    } catch {
      setAuthError('Erreur réseau lors de la vérification du code PIN.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleGenerate = async (e: FormEvent) => {
    e.preventDefault();
    if (!adminToken) return;
    setGenerating(true);
    setDashError(null);

    try {
      const res = await fetch('/api/saas/admin/codes', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          planMonths,
          count,
          label: label.trim(),
        }),
      });
      if (res.status === 401) {
        onSetAdminToken(null);
        return;
      }
      const data = (await res.json()) as {
        created?: SaasCodeRecord[];
        error?: string;
      };
      if (!res.ok || !data.created) {
        setDashError(data.error || 'Impossible de générer les codes.');
        return;
      }
      setNewlyCreated(data.created);
      setLabel('');
      await fetchCodes(adminToken);
    } catch {
      setDashError('Erreur réseau lors de la génération.');
    } finally {
      setGenerating(false);
    }
  };

  const handleRevoke = async (code: string) => {
    if (!adminToken) return;
    try {
      const res = await fetch(
        `/api/saas/admin/codes/${encodeURIComponent(code)}/revoke`,
        {
          method: 'POST',
          headers: { Authorization: `Bearer ${adminToken}` },
        }
      );
      if (res.status === 401) {
        onSetAdminToken(null);
        return;
      }
      await fetchCodes(adminToken);
    } catch {
      setDashError('Erreur lors de la révocation.');
    }
  };

  const handleDelete = async (code: string) => {
    if (!adminToken) return;
    try {
      const res = await fetch(`/api/saas/admin/codes/${encodeURIComponent(code)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      if (res.status === 401) {
        onSetAdminToken(null);
        return;
      }
      setNewlyCreated((prev) => prev.filter((c) => c.code !== code));
      await fetchCodes(adminToken);
    } catch {
      setDashError('Erreur lors de la suppression.');
    }
  };

  const filteredCodes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return codes.filter((rec) => {
      if (filterStatus !== 'all' && rec.effectiveStatus !== filterStatus) {
        return false;
      }
      if (!q) return true;
      return (
        rec.code.toLowerCase().includes(q) ||
        rec.label.toLowerCase().includes(q) ||
        rec.candidateName.toLowerCase().includes(q)
      );
    });
  }, [codes, filterStatus, searchQuery]);

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="saas-admin-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-3 sm:p-6 backdrop-blur-xs"
    >
      {!adminToken ? (
        /* PIN Gate / First-run Setup Card */
        <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 space-y-6">
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-sky-200 bg-sky-50 text-sky-700 shrink-0">
                <Shield className="h-5 w-5" />
              </div>
              <div>
                <h2
                  id="saas-admin-title"
                  className="font-display text-xl font-semibold text-slate-950"
                >
                  {adminStatus?.needsSetup
                    ? 'Configuration PIN Administrateur'
                    : 'Tableau de bord SaaS'}
                </h2>
                <p className="text-xs text-slate-500">
                  {adminStatus?.needsSetup
                    ? 'Première ouverture : enregistrez votre code PIN secret'
                    : 'Accès protégé par code PIN'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Fermer"
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          {statusLoading ? (
            <p className="text-sm text-slate-500">Vérification du serveur…</p>
          ) : (
            <form onSubmit={(e) => void handleClaimOrLogin(e)} className="space-y-4">
              <div>
                <label
                  htmlFor="saas-admin-pin"
                  className="block text-sm font-semibold text-slate-800"
                >
                  {adminStatus?.needsSetup
                    ? 'Définir le code PIN administrateur'
                    : 'Code PIN administrateur'}
                </label>
                <input
                  id="saas-admin-pin"
                  type="password"
                  inputMode="numeric"
                  autoFocus
                  autoComplete="off"
                  value={pinInput}
                  onChange={(e) => {
                    setPinInput(e.target.value);
                    if (authError) setAuthError(null);
                  }}
                  placeholder="••••••"
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-4 py-3 text-center font-mono text-lg tracking-[0.35em] text-slate-950 focus:border-sky-700 focus:outline-none focus:ring-2 focus:ring-sky-700/15"
                />
              </div>

              {adminStatus?.needsSetup && (
                <div>
                  <label
                    htmlFor="saas-admin-pin-confirm"
                    className="block text-sm font-semibold text-slate-800"
                  >
                    Confirmer le code PIN
                  </label>
                  <input
                    id="saas-admin-pin-confirm"
                    type="password"
                    inputMode="numeric"
                    autoComplete="off"
                    value={confirmPinInput}
                    onChange={(e) => {
                      setConfirmPinInput(e.target.value);
                      if (authError) setAuthError(null);
                    }}
                    placeholder="••••••"
                    className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-4 py-3 text-center font-mono text-lg tracking-[0.35em] text-slate-950 focus:border-sky-700 focus:outline-none focus:ring-2 focus:ring-sky-700/15"
                  />
                </div>
              )}

              {authError && (
                <div
                  role="alert"
                  className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-800"
                >
                  {authError}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={authLoading}
                  className="inline-flex items-center gap-2 rounded-lg bg-sky-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-sky-800 disabled:opacity-60"
                >
                  <Lock className="h-4 w-4" />
                  <span>
                    {authLoading
                      ? 'Vérification…'
                      : adminStatus?.needsSetup
                        ? 'Enregistrer et ouvrir'
                        : 'Déverrouiller'}
                  </span>
                </button>
              </div>
            </form>
          )}
        </div>
      ) : (
        /* Authenticated SaaS Console */
        <div className="flex max-h-[92vh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-slate-50">
          {/* Top Header */}
          <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white px-5 py-4 sm:px-6">
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-sky-200 bg-sky-50 text-sky-700">
                <KeyRound className="h-4 w-4" />
              </div>
              <div>
                <h2
                  id="saas-admin-title"
                  className="font-display text-lg font-semibold text-slate-950 sm:text-xl"
                >
                  Console SaaS · Licences & Codes d'accès
                </h2>
                <p className="text-xs text-slate-500">
                  Génération et suivi des abonnements 6 mois et 12 mois
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {!hasAppAccess && (
                <button
                  type="button"
                  onClick={() => {
                    onEnterAsAdmin();
                    onClose();
                  }}
                  className="rounded-lg border border-sky-300 bg-sky-50 px-3.5 py-2 text-xs font-semibold text-sky-800 hover:bg-sky-100"
                >
                  Ouvrir l'application (Aperçu Admin)
                </button>
              )}
              <button
                type="button"
                onClick={() => void fetchCodes(adminToken)}
                disabled={loadingCodes}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loadingCodes ? 'animate-spin' : ''}`} />
                <span>Actualiser</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onSetAdminToken(null);
                  setNewlyCreated([]);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <Lock className="h-3.5 w-3.5" />
                <span>Verrouiller</span>
              </button>
              <button
                type="button"
                onClick={onClose}
                aria-label="Fermer la console"
                className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
          </header>

          {/* Scrollable Body */}
          <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-6">
            {dashError && (
              <div
                role="alert"
                className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
              >
                {dashError}
              </div>
            )}

            {/* 4 KPI Strip */}
            <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-xl border border-slate-200 bg-white p-4">
                <p className="text-xs font-medium text-slate-500">Total générés</p>
                <p className="mt-1.5 font-mono text-2xl font-semibold text-slate-950 tabular-nums">
                  {stats.total}
                </p>
                <p className="mt-1 text-xs text-slate-500 tabular-nums">
                  {stats.plan6m} × 6m · {stats.plan12m} × 12m
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white p-4">
                <p className="text-xs font-medium text-slate-500">Disponibles</p>
                <p className="mt-1.5 font-mono text-2xl font-semibold text-sky-800 tabular-nums">
                  {stats.available}
                </p>
                <p className="mt-1 text-xs text-slate-500">Prêts à être remis</p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white p-4">
                <p className="text-xs font-medium text-slate-500">Abonnements actifs</p>
                <p className="mt-1.5 font-mono text-2xl font-semibold text-emerald-700 tabular-nums">
                  {stats.active}
                </p>
                <p className="mt-1 text-xs text-slate-500">En cours de validité</p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white p-4">
                <p className="text-xs font-medium text-slate-500">Expirés / Révoqués</p>
                <p className="mt-1.5 font-mono text-2xl font-semibold text-slate-700 tabular-nums">
                  {stats.expired + stats.revoked}
                </p>
                <p className="mt-1 text-xs text-slate-500 tabular-nums">
                  {stats.expired} exp. · {stats.revoked} rév.
                </p>
              </div>
            </section>

            {/* Generator Panel */}
            <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-display text-base font-semibold text-slate-950">
                  Générer de nouveaux codes d'accès
                </h3>
                <span className="text-xs text-slate-500">
                  Le décompte démarre uniquement à la première activation par le candidat
                </span>
              </div>

              <form
                onSubmit={(e) => void handleGenerate(e)}
                className="grid gap-4 md:grid-cols-12 md:items-end"
              >
                <div className="md:col-span-4">
                  <span className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Durée d'abonnement
                  </span>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setPlanMonths(6)}
                      className={`rounded-lg border px-3 py-2.5 text-sm font-semibold transition-colors ${
                        planMonths === 6
                          ? 'border-sky-700 bg-sky-50 text-sky-900'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      6 mois (CP06)
                    </button>
                    <button
                      type="button"
                      onClick={() => setPlanMonths(12)}
                      className={`rounded-lg border px-3 py-2.5 text-sm font-semibold transition-colors ${
                        planMonths === 12
                          ? 'border-sky-700 bg-sky-50 text-sky-900'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      12 mois (CP12)
                    </button>
                  </div>
                </div>

                <div className="md:col-span-2">
                  <label
                    htmlFor="saas-gen-count"
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                  >
                    Quantité
                  </label>
                  <select
                    id="saas-gen-count"
                    value={count}
                    onChange={(e) => setCount(Number(e.target.value))}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm font-medium text-slate-900 focus:border-sky-700 focus:outline-none"
                  >
                    <option value={1}>1 code</option>
                    <option value={5}>5 codes</option>
                    <option value={10}>10 codes</option>
                    <option value={20}>20 codes</option>
                  </select>
                </div>

                <div className="md:col-span-4">
                  <label
                    htmlFor="saas-gen-label"
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                  >
                    Note / Promotion (optionnel)
                  </label>
                  <input
                    id="saas-gen-label"
                    type="text"
                    maxLength={60}
                    value={label}
                    onChange={(e) => setLabel(e.target.value)}
                    placeholder="Ex. Promo Ouaga · Paiement Mobile Money"
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-sky-700 focus:outline-none"
                  />
                </div>

                <div className="md:col-span-2">
                  <button
                    type="submit"
                    disabled={generating}
                    className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-sky-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-sky-800 disabled:opacity-60"
                  >
                    <Plus className="h-4 w-4" />
                    <span>{generating ? 'Création…' : 'Générer'}</span>
                  </button>
                </div>
              </form>

              {newlyCreated.length > 0 && (
                <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 p-4 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-semibold text-emerald-900">
                      {newlyCreated.length} nouveau(x) code(s) prêt(s) à envoyer :
                    </p>
                    <button
                      type="button"
                      onClick={() =>
                        void handleCopy(
                          newlyCreated
                            .map((c) => `${c.code} (${c.planMonths} mois)`)
                            .join('\n'),
                          'batch'
                        )
                      }
                      className="inline-flex items-center gap-1.5 rounded-md border border-emerald-300 bg-white px-2.5 py-1 text-xs font-semibold text-emerald-800 hover:bg-emerald-50"
                    >
                      {copiedKey === 'batch' ? (
                        <>
                          <Check className="h-3.5 w-3.5" />
                          <span>Copié</span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" />
                          <span>Tout copier</span>
                        </>
                      )}
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {newlyCreated.map((c) => (
                      <button
                        key={c.code}
                        type="button"
                        onClick={() => void handleCopy(c.code, `new-${c.code}`)}
                        className="inline-flex items-center gap-2 rounded-md border border-emerald-300 bg-white px-3 py-1.5 font-mono text-sm font-semibold text-slate-900 hover:bg-emerald-50"
                      >
                        <span>{c.code}</span>
                        {copiedKey === `new-${c.code}` ? (
                          <Check className="h-3.5 w-3.5 text-emerald-700" />
                        ) : (
                          <Copy className="h-3.5 w-3.5 text-slate-400" />
                        )}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </section>

            {/* Codes Directory Table */}
            <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
              <div className="flex flex-col gap-3 border-b border-slate-200 px-5 py-4 lg:flex-row lg:items-center lg:justify-between">
                <div className="flex flex-wrap items-center gap-1.5">
                  {(
                    [
                      { id: 'all', label: `Tous (${stats.total})` },
                      { id: 'available', label: `Disponibles (${stats.available})` },
                      { id: 'active', label: `Actifs (${stats.active})` },
                      { id: 'expired', label: `Expirés (${stats.expired})` },
                      { id: 'revoked', label: `Révoqués (${stats.revoked})` },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setFilterStatus(tab.id)}
                      className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                        filterStatus === tab.id
                          ? 'bg-sky-700 text-white'
                          : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                <div className="relative w-full lg:w-72">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Rechercher un code, candidat…"
                    className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-sky-700 focus:outline-none"
                  />
                </div>
              </div>

              {filteredCodes.length === 0 ? (
                <div className="px-6 py-12 text-center text-sm text-slate-500">
                  {codes.length === 0
                    ? "Aucun code généré pour le moment. Utilisez le formulaire ci-dessus pour créer vos premiers codes 6 mois ou 12 mois."
                    : 'Aucun code ne correspond à vos filtres.'}
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                      <tr>
                        <th className="px-5 py-3">Code d'accès</th>
                        <th className="px-4 py-3">Formule</th>
                        <th className="px-4 py-3">Statut</th>
                        <th className="px-4 py-3">Candidat / Note</th>
                        <th className="px-4 py-3">Expiration</th>
                        <th className="px-5 py-3 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredCodes.map((rec) => {
                        const inviteMsg = `Voici votre code d'accès Concours+ (${rec.planMonths} mois) : ${rec.code}\nConnectez-vous sur ${window.location.origin} pour démarrer vos révisions.`;

                        return (
                          <tr key={rec.code} className="hover:bg-slate-50/60">
                            <td className="px-5 py-3 font-mono font-semibold text-slate-950 whitespace-nowrap">
                              <div className="flex items-center gap-2">
                                <span>{rec.code}</span>
                                <button
                                  type="button"
                                  onClick={() => void handleCopy(rec.code, `row-${rec.code}`)}
                                  title="Copier le code"
                                  className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                                >
                                  {copiedKey === `row-${rec.code}` ? (
                                    <Check className="h-3.5 w-3.5 text-emerald-700" />
                                  ) : (
                                    <Copy className="h-3.5 w-3.5" />
                                  )}
                                </button>
                              </div>
                            </td>

                            <td className="px-4 py-3 font-medium text-slate-800 whitespace-nowrap tabular-nums">
                              {rec.planMonths} mois
                            </td>

                            <td className="px-4 py-3 whitespace-nowrap">
                              {rec.effectiveStatus === 'active' ? (
                                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
                                  <CheckCircle2 className="h-3.5 w-3.5" />
                                  Actif
                                </span>
                              ) : rec.effectiveStatus === 'available' ? (
                                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-sky-700">
                                  <Clock className="h-3.5 w-3.5" />
                                  Disponible
                                </span>
                              ) : rec.effectiveStatus === 'expired' ? (
                                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700">
                                  <XCircle className="h-3.5 w-3.5" />
                                  Expiré
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-rose-700">
                                  <Ban className="h-3.5 w-3.5" />
                                  Révoqué
                                </span>
                              )}
                            </td>

                            <td className="px-4 py-3 text-slate-700">
                              <div className="max-w-[220px] truncate">
                                {rec.candidateName || rec.label || (
                                  <span className="text-slate-400">—</span>
                                )}
                              </div>
                            </td>

                            <td className="px-4 py-3 font-mono text-xs text-slate-600 whitespace-nowrap tabular-nums">
                              {rec.expiresAtIso
                                ? formatSaasDate(rec.expiresAtIso)
                                : 'À la 1ʳᵉ connexion'}
                            </td>

                            <td className="px-5 py-3 text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() =>
                                    void handleCopy(inviteMsg, `msg-${rec.code}`)
                                  }
                                  title="Copier le message d'invitation"
                                  className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                                >
                                  {copiedKey === `msg-${rec.code}` ? (
                                    <>
                                      <Check className="h-3 w-3 text-emerald-700" />
                                      <span>Copié</span>
                                    </>
                                  ) : (
                                    <>
                                      <Share2 className="h-3 w-3" />
                                      <span>Message</span>
                                    </>
                                  )}
                                </button>

                                {rec.effectiveStatus !== 'revoked' && (
                                  <button
                                    type="button"
                                    onClick={() => void handleRevoke(rec.code)}
                                    title="Révoquer ce code"
                                    className="inline-flex items-center gap-1 rounded-md border border-amber-200 bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-800 hover:bg-amber-100"
                                  >
                                    <Ban className="h-3 w-3" />
                                    <span>Révoquer</span>
                                  </button>
                                )}

                                <button
                                  type="button"
                                  onClick={() => void handleDelete(rec.code)}
                                  title="Supprimer définitivement"
                                  className="rounded-md border border-slate-200 bg-white p-1.5 text-slate-500 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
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
        </div>
      )}
    </div>
  );
}
