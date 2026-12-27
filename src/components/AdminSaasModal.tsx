import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  Ban,
  Check,
  CheckCircle2,
  Clock,
  Cloud,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  LogIn,
  Plus,
  RefreshCw,
  Search,
  Share2,
  Shield,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import { auth, signInWithGoogle, signOutUser } from '../firebase';
import {
  claimCloudAdminPin,
  deleteCloudCode,
  generateCloudCodes,
  getCloudAdminPinStatus,
  isFirebaseAdminSignedIn,
  listCloudCodes,
  probeApiBackend,
  revokeCloudCode,
  verifyCloudAdminPin,
} from '../services/saasService';
import type {
  CodeEffectiveStatus,
  SaasCodeRecord,
  SaasPlanMonths,
  SaasStats,
} from '../types/saas';
import { formatPlanLabel, formatSaasDate } from '../utils/saasAuth';
import { AdminCadreAPanel } from './AdminCadreAPanel';
import { AdminCultureGeneralePanel } from './AdminCultureGeneralePanel';
import { AdminNotificationsPanel } from './AdminNotificationsPanel';

interface AdminSaasModalProps {
  isOpen: boolean;
  adminToken: string | null;
  hasAppAccess: boolean;
  initialTab?: 'saas' | 'cadre-a' | 'notifications' | 'culture-generale';
  cgUnpublishedIds?: string[];
  onCgPublicationChanged?: (nextUnpublishedIds: string[]) => void;
  onCadreABankChanged?: () => void;
  onNotificationsChanged?: () => void;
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
  plan7d: 0,
  plan6m: 0,
  plan12m: 0,
};

const CLOUD_ADMIN_TOKEN = 'cloud-admin';

export function AdminSaasModal({
  isOpen,
  adminToken,
  hasAppAccess,
  initialTab = 'saas',
  cgUnpublishedIds = [],
  onCgPublicationChanged,
  onCadreABankChanged,
  onNotificationsChanged,
  onSetAdminToken,
  onEnterAsAdmin,
  onClose,
}: AdminSaasModalProps) {
  const [adminTab, setAdminTab] = useState<
    'saas' | 'cadre-a' | 'notifications' | 'culture-generale'
  >(initialTab);
  const [fbUser, setFbUser] = useState<User | null>(() => auth.currentUser);
  const [apiAvailable, setApiAvailable] = useState<boolean>(false);
  const [apiNeedsSetup, setApiNeedsSetup] = useState<boolean>(false);
  const [apiEnvConfigured, setApiEnvConfigured] = useState<boolean>(false);
  const [cloudNeedsSetup, setCloudNeedsSetup] = useState<boolean>(false);
  const [cloudStatusError, setCloudStatusError] = useState<string | null>(null);
  const [statusLoading, setStatusLoading] = useState(false);

  // PIN auth state
  const [pinInput, setPinInput] = useState('');
  const [confirmPinInput, setConfirmPinInput] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [resetPinMode, setResetPinMode] = useState(false);
  const [showHeaderPinChange, setShowHeaderPinChange] = useState(false);
  const [newCloudPin, setNewCloudPin] = useState('');
  const [confirmNewCloudPin, setConfirmNewCloudPin] = useState('');
  const [pinChangeLoading, setPinChangeLoading] = useState(false);
  const [pinChangeError, setPinChangeError] = useState<string | null>(null);
  const [pinChangeSuccess, setPinChangeSuccess] = useState<string | null>(null);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [cloudFailures, setCloudFailures] = useState(0);
  const [cloudLockedUntil, setCloudLockedUntil] = useState(0);

  // Dashboard state
  const [codes, setCodes] = useState<SaasCodeRecord[]>([]);
  const [stats, setStats] = useState<SaasStats>(EMPTY_STATS);
  const [loadingCodes, setLoadingCodes] = useState(false);
  const [dashError, setDashError] = useState<string | null>(null);

  // Generator state
  const [planMonths, setPlanMonths] = useState<SaasPlanMonths>(0);
  const [count, setCount] = useState<number>(1);
  const [label, setLabel] = useState('');
  const [generating, setGenerating] = useState(false);
  const [newlyCreated, setNewlyCreated] = useState<SaasCodeRecord[]>([]);

  // Filtering & copy feedback
  const [filterStatus, setFilterStatus] = useState<'all' | CodeEffectiveStatus>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      setFbUser(u);
    });
    return unsub;
  }, []);

  useEffect(() => {
    if (isOpen) {
      setAdminTab(initialTab);
    }
  }, [isOpen, initialTab]);

  const isCloudAdmin = Boolean(
    fbUser &&
      fbUser.emailVerified &&
      fbUser.email?.toLowerCase() === 'akericsankara2@gmail.com'
  );

  const isWrongGoogleAccount = Boolean(fbUser && !isCloudAdmin);
  const isCloudModeActive = adminToken === CLOUD_ADMIN_TOKEN;

  const refreshAuthGateStatus = useCallback(async () => {
    setStatusLoading(true);
    setAuthError(null);
    setCloudStatusError(null);
    try {
      const api = await probeApiBackend();
      setApiAvailable(api.available);
      setApiNeedsSetup(api.needsSetup);
      setApiEnvConfigured(api.envConfigured);

      if (isFirebaseAdminSignedIn()) {
        try {
          const cloudStatus = await getCloudAdminPinStatus();
          setCloudNeedsSetup(cloudStatus.needsSetup);
        } catch (err) {
          const rawMsg = err instanceof Error ? err.message : '';
          setCloudNeedsSetup(false);
          setCloudStatusError(
            rawMsg.includes('permission-denied')
              ? "Accès refusé à la configuration Cloud. Vérifiez votre compte Google administrateur."
              : 'Impossible de lire la configuration PIN Cloud Firestore. Vérifiez votre connexion.'
          );
        }
      } else {
        setCloudNeedsSetup(false);
      }
    } catch {
      setAuthError('Impossible de vérifier la configuration administrateur.');
    } finally {
      setStatusLoading(false);
    }
  }, []);

  const fetchCodes = useCallback(
    async (token: string) => {
      setLoadingCodes(true);
      setDashError(null);
      try {
        if (token === CLOUD_ADMIN_TOKEN) {
          const res = await listCloudCodes();
          setCodes(res.codes);
          setStats(res.stats);
          return;
        }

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
        setDashError('Impossible de charger la liste des codes.');
      } finally {
        setLoadingCodes(false);
      }
    },
    [onSetAdminToken]
  );

  useEffect(() => {
    if (!isOpen) {
      setPinInput('');
      setConfirmPinInput('');
      setShowPin(false);
      setResetPinMode(false);
      setShowHeaderPinChange(false);
      setNewCloudPin('');
      setConfirmNewCloudPin('');
      setPinChangeError(null);
      setPinChangeSuccess(null);
      setAuthError(null);
      return;
    }
    setAdminTab(initialTab);
    if (!adminToken) {
      void refreshAuthGateStatus();
    } else {
      void fetchCodes(adminToken);
    }
  }, [isOpen, initialTab, adminToken, fbUser, refreshAuthGateStatus, fetchCodes]);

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

  const handleGoogleAdminSignIn = async () => {
    setAuthError(null);
    setAuthLoading(true);
    try {
      if (fbUser && !isCloudAdmin) {
        await signOutUser();
      }
      await signInWithGoogle();
      await refreshAuthGateStatus();
    } catch (err) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code)
          : '';
      if (code === 'auth/unauthorized-domain') {
        setAuthError(
          `Domaine non autorisé (${window.location.hostname}). Ajoutez ce domaine dans Firebase Console → Authentication → Paramètres → Domaines autorisés.`
        );
      } else if (code === 'auth/popup-blocked') {
        setAuthError(
          'La fenêtre de connexion Google a été bloquée par le navigateur. Autorisez les pop-ups pour ce site.'
        );
      } else {
        setAuthError('Connexion Google annulée ou bloquée par le navigateur.');
      }
    } finally {
      setAuthLoading(false);
    }
  };

  const activeNeedsSetup = isCloudAdmin ? cloudNeedsSetup || resetPinMode : apiNeedsSetup;
  const mustSignInGoogleFirst = !isCloudAdmin && !apiAvailable;

  const handleClaimOrLogin = async (e: FormEvent) => {
    e.preventDefault();
    const cleanedPin = pinInput.trim();
    if (!cleanedPin) {
      setAuthError('Veuillez saisir votre code PIN.');
      return;
    }

    if (activeNeedsSetup) {
      if (!/^[a-zA-Z0-9]{4,12}$/.test(cleanedPin)) {
        setAuthError(
          'Le code PIN doit contenir entre 4 et 12 caractères alphanumériques (sans espaces).'
        );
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
      if (isCloudAdmin) {
        if (!resetPinMode && !cloudNeedsSetup && cloudLockedUntil > Date.now()) {
          const secs = Math.ceil((cloudLockedUntil - Date.now()) / 1000);
          setAuthError(`Trop de tentatives. Réessayez dans ${secs} secondes.`);
          return;
        }

        if (cloudNeedsSetup || resetPinMode) {
          await claimCloudAdminPin(cleanedPin);
          setCloudNeedsSetup(false);
          setResetPinMode(false);
          setCloudStatusError(null);
          setPinInput('');
          setConfirmPinInput('');
          setShowPin(false);
          setCloudFailures(0);
          setCloudLockedUntil(0);
          onSetAdminToken(CLOUD_ADMIN_TOKEN);
          return;
        }

        const ok = await verifyCloudAdminPin(cleanedPin);
        if (!ok) {
          const nextFailures = cloudFailures + 1;
          setCloudFailures(nextFailures);
          if (nextFailures >= 8) {
            setCloudLockedUntil(Date.now() + 5 * 60 * 1000);
          }
          setAuthError(
            'Code PIN Cloud incorrect. Vérifiez la saisie ou cliquez sur « PIN oublié ? Réinitialiser » ci-dessous.'
          );
          return;
        }

        setPinInput('');
        setConfirmPinInput('');
        setShowPin(false);
        setCloudFailures(0);
        setCloudLockedUntil(0);
        onSetAdminToken(CLOUD_ADMIN_TOKEN);
        return;
      }

      // Express API backend fallback (when not signed in with Google Admin)
      const endpoint = apiNeedsSetup
        ? '/api/saas/admin/claim'
        : '/api/saas/admin/login';

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pin: cleanedPin }),
      });

      const contentType = res.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) {
        setAuthError(
          'Connectez votre compte Google administrateur ci-dessous pour accéder au tableau de bord déployé.'
        );
        return;
      }

      const data = (await res.json()) as { token?: string; error?: string };
      if (!res.ok || !data.token) {
        if (res.status === 401 && apiEnvConfigured) {
          setAuthError(
            "Code PIN incorrect. Cet aperçu vérifie actuellement la variable serveur SAAS_ADMIN_PIN (différente du PIN Cloud). Vous pouvez aussi vous connecter avec Google Admin ci-dessous."
          );
        } else {
          setAuthError(data.error || 'Code PIN refusé.');
        }
        return;
      }

      setPinInput('');
      setConfirmPinInput('');
      setShowPin(false);
      onSetAdminToken(data.token);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (isCloudAdmin && msg.includes('non encore initialisé')) {
        setCloudNeedsSetup(true);
        setCloudStatusError(null);
        setAuthError(
          'Aucun code PIN Cloud valide n’est enregistré. Définissez un nouveau code PIN ci-dessous.'
        );
        return;
      }
      setAuthError(msg || 'Erreur lors de la vérification du code PIN.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleHeaderPinChange = async (e: FormEvent) => {
    e.preventDefault();
    const cleaned = newCloudPin.trim();
    if (!/^[a-zA-Z0-9]{4,12}$/.test(cleaned)) {
      setPinChangeError(
        'Le nouveau PIN doit contenir entre 4 et 12 caractères alphanumériques (sans espaces).'
      );
      return;
    }
    if (cleaned !== confirmNewCloudPin.trim()) {
      setPinChangeError('Les deux saisies du nouveau code PIN ne correspondent pas.');
      return;
    }
    setPinChangeLoading(true);
    setPinChangeError(null);
    setPinChangeSuccess(null);
    try {
      await claimCloudAdminPin(cleaned);
      setNewCloudPin('');
      setConfirmNewCloudPin('');
      setPinChangeSuccess('Code PIN Cloud mis à jour avec succès.');
      window.setTimeout(() => {
        setPinChangeSuccess(null);
        setShowHeaderPinChange(false);
      }, 2000);
    } catch (err) {
      setPinChangeError(
        err instanceof Error && err.message
          ? err.message
          : 'Impossible de mettre à jour le code PIN.'
      );
    } finally {
      setPinChangeLoading(false);
    }
  };

  const handleGenerate = async (e: FormEvent) => {
    e.preventDefault();
    if (!adminToken) return;
    setGenerating(true);
    setDashError(null);

    try {
      if (isCloudModeActive) {
        const created = await generateCloudCodes(planMonths, count, label);
        setNewlyCreated(created);
        setLabel('');
        await fetchCodes(adminToken);
        return;
      }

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
      setDashError('Erreur lors de la génération des codes.');
    } finally {
      setGenerating(false);
    }
  };

  const handleRevoke = async (code: string) => {
    if (!adminToken) return;
    try {
      if (isCloudModeActive) {
        await revokeCloudCode(code);
        await fetchCodes(adminToken);
        return;
      }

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
      if (isCloudModeActive) {
        await deleteCloudCode(code);
        setNewlyCreated((prev) => prev.filter((c) => c.code !== code));
        await fetchCodes(adminToken);
        return;
      }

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
        /* PIN Gate / Google Admin Auth / First-run Setup Card */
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
                  {mustSignInGoogleFirst
                    ? 'Accès Administrateur Cloud'
                    : resetPinMode
                      ? 'Réinitialiser le code PIN'
                      : activeNeedsSetup
                        ? 'Configuration PIN Administrateur'
                        : 'Tableau de bord SaaS'}
                </h2>
                <p className="text-xs text-slate-500">
                  {isCloudAdmin
                    ? resetPinMode
                      ? 'Compte Google vérifié · Choisissez un nouveau PIN Cloud'
                      : 'Mode Cloud Firestore (akericsankara2@gmail.com)'
                    : mustSignInGoogleFirst
                      ? 'Connexion Google requise sur cet hébergement'
                      : activeNeedsSetup
                        ? 'Première ouverture : définissez votre code PIN secret'
                        : apiEnvConfigured
                          ? 'Mode serveur · Vérification via SAAS_ADMIN_PIN'
                          : 'Mode serveur local · Accès protégé par code PIN'}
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
            <p className="text-sm text-slate-500">Vérification en cours…</p>
          ) : mustSignInGoogleFirst ? (
            <div className="space-y-4">
              <p className="text-sm leading-relaxed text-slate-600">
                Pour accéder à votre tableau de bord SaaS et sauvegarder vos codes
                d'abonnement de façon permanente après déploiement, connectez votre compte
                Google administrateur puis saisissez votre code PIN.
              </p>

              {isWrongGoogleAccount && (
                <div
                  role="alert"
                  className="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900"
                >
                  Connecté actuellement avec <strong>{fbUser?.email}</strong>, qui n'est
                  pas le compte administrateur autorisé.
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

              <div className="flex flex-col gap-2 pt-1">
                <button
                  type="button"
                  disabled={authLoading}
                  onClick={() => void handleGoogleAdminSignIn()}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-sky-700 px-5 py-3 text-sm font-semibold text-white hover:bg-sky-800 disabled:opacity-60"
                >
                  <LogIn className="h-4 w-4" />
                  <span>
                    {authLoading
                      ? 'Connexion en cours…'
                      : isWrongGoogleAccount
                        ? 'Changer de compte Google'
                        : 'Se connecter avec Google (Admin)'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="w-full rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Fermer
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={(e) => void handleClaimOrLogin(e)} className="space-y-4">
              {isWrongGoogleAccount && (
                <div
                  role="alert"
                  className="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900"
                >
                  Connecté avec <strong>{fbUser?.email}</strong>, qui n'est pas le compte
                  administrateur Cloud autorisé.
                </div>
              )}

              {!isCloudAdmin && apiEnvConfigured && !activeNeedsSetup && (
                <div className="rounded-lg border border-sky-200 bg-sky-50 px-3.5 py-2.5 text-xs leading-relaxed text-sky-900">
                  Cet environnement vérifie la variable serveur{' '}
                  <strong className="font-mono">SAAS_ADMIN_PIN</strong>. Si vous utilisez
                  votre code PIN Cloud (ou devez le réinitialiser), connectez-vous via
                  Google Admin ci-dessous.
                </div>
              )}

              {isCloudAdmin && cloudStatusError && !resetPinMode && (
                <div
                  role="alert"
                  className="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900"
                >
                  {cloudStatusError}
                </div>
              )}

              <div>
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="saas-admin-pin"
                    className="block text-sm font-semibold text-slate-800"
                  >
                    {resetPinMode
                      ? 'Nouveau code PIN Cloud'
                      : activeNeedsSetup
                        ? 'Définir le code PIN administrateur'
                        : 'Code PIN administrateur'}
                  </label>
                  <button
                    type="button"
                    onClick={() => setShowPin((prev) => !prev)}
                    className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-800"
                  >
                    {showPin ? (
                      <>
                        <EyeOff className="h-3.5 w-3.5" />
                        <span>Masquer</span>
                      </>
                    ) : (
                      <>
                        <Eye className="h-3.5 w-3.5" />
                        <span>Afficher</span>
                      </>
                    )}
                  </button>
                </div>
                <input
                  id="saas-admin-pin"
                  type={showPin ? 'text' : 'password'}
                  inputMode="text"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  autoFocus
                  autoComplete="off"
                  value={pinInput}
                  onChange={(e) => {
                    setPinInput(e.target.value);
                    if (authError) setAuthError(null);
                  }}
                  placeholder="••••••"
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-4 py-3 text-center font-mono text-lg tracking-[0.25em] text-slate-950 focus:border-sky-700 focus:outline-none focus:ring-2 focus:ring-sky-700/15"
                />
                {activeNeedsSetup && (
                  <p className="mt-1.5 text-xs text-slate-500">
                    4 à 12 caractères alphanumériques (lettres et/ou chiffres, sans espaces).
                  </p>
                )}
              </div>

              {activeNeedsSetup && (
                <div>
                  <label
                    htmlFor="saas-admin-pin-confirm"
                    className="block text-sm font-semibold text-slate-800"
                  >
                    Confirmer le code PIN
                  </label>
                  <input
                    id="saas-admin-pin-confirm"
                    type={showPin ? 'text' : 'password'}
                    inputMode="text"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    autoComplete="off"
                    value={confirmPinInput}
                    onChange={(e) => {
                      setConfirmPinInput(e.target.value);
                      if (authError) setAuthError(null);
                    }}
                    placeholder="••••••"
                    className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-4 py-3 text-center font-mono text-lg tracking-[0.25em] text-slate-950 focus:border-sky-700 focus:outline-none focus:ring-2 focus:ring-sky-700/15"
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
                  onClick={() => {
                    if (resetPinMode) {
                      setResetPinMode(false);
                      setPinInput('');
                      setConfirmPinInput('');
                      setAuthError(null);
                    } else {
                      onClose();
                    }
                  }}
                  className="rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  {resetPinMode ? 'Retour' : 'Annuler'}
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
                      : resetPinMode
                        ? 'Enregistrer le nouveau PIN'
                        : activeNeedsSetup
                          ? 'Enregistrer et ouvrir'
                          : 'Déverrouiller'}
                  </span>
                </button>
              </div>

              {isCloudAdmin && !activeNeedsSetup && (
                <div className="border-t border-slate-200 pt-3 flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setResetPinMode(true);
                      setPinInput('');
                      setConfirmPinInput('');
                      setAuthError(null);
                    }}
                    className="text-xs font-semibold text-sky-700 hover:text-sky-900 hover:underline"
                  >
                    PIN oublié ? Réinitialiser le code PIN
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      void signOutUser();
                      setAuthError(null);
                    }}
                    className="text-xs font-medium text-slate-500 hover:text-slate-800"
                  >
                    Déconnexion Google
                  </button>
                </div>
              )}

              {!isCloudAdmin && (
                <div className="border-t border-slate-200 pt-3">
                  <button
                    type="button"
                    disabled={authLoading}
                    onClick={() => void handleGoogleAdminSignIn()}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100"
                  >
                    <Cloud className="h-3.5 w-3.5 text-sky-700" />
                    <span>
                      {isWrongGoogleAccount
                        ? 'Changer vers le compte Google Admin'
                        : 'Utiliser / Réinitialiser le PIN via Google Admin (Cloud)'}
                    </span>
                  </button>
                </div>
              )}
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
                  {isCloudModeActive
                    ? 'Synchronisation Cloud Firestore active · Essai 7 jours, 6 mois et 12 mois'
                    : 'Mode serveur local · Génération et suivi des essais 7 jours, 6 mois et 12 mois'}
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
              {isCloudModeActive && (
                <button
                  type="button"
                  onClick={() => {
                    setShowHeaderPinChange((prev) => !prev);
                    setPinChangeError(null);
                    setPinChangeSuccess(null);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  <KeyRound className="h-3.5 w-3.5" />
                  <span>Changer le PIN</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  onSetAdminToken(null);
                  setNewlyCreated([]);
                  setShowHeaderPinChange(false);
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

          {showHeaderPinChange && isCloudModeActive && (
            <form
              onSubmit={(e) => void handleHeaderPinChange(e)}
              className="flex flex-col gap-3 border-b border-sky-200 bg-sky-50/70 px-5 py-3.5 sm:flex-row sm:items-end sm:px-6"
            >
              <div className="flex-1">
                <label
                  htmlFor="saas-header-new-pin"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Nouveau code PIN Cloud (4–12 alphanum.)
                </label>
                <input
                  id="saas-header-new-pin"
                  type="password"
                  inputMode="text"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  autoComplete="off"
                  value={newCloudPin}
                  onChange={(e) => {
                    setNewCloudPin(e.target.value);
                    if (pinChangeError) setPinChangeError(null);
                  }}
                  placeholder="Nouveau PIN"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-950 focus:border-sky-700 focus:outline-none"
                />
              </div>
              <div className="flex-1">
                <label
                  htmlFor="saas-header-confirm-pin"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Confirmer le nouveau PIN
                </label>
                <input
                  id="saas-header-confirm-pin"
                  type="password"
                  inputMode="text"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  autoComplete="off"
                  value={confirmNewCloudPin}
                  onChange={(e) => {
                    setConfirmNewCloudPin(e.target.value);
                    if (pinChangeError) setPinChangeError(null);
                  }}
                  placeholder="Confirmer"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-950 focus:border-sky-700 focus:outline-none"
                />
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="submit"
                  disabled={pinChangeLoading}
                  className="rounded-lg bg-sky-700 px-4 py-2 text-xs font-semibold text-white hover:bg-sky-800 disabled:opacity-60"
                >
                  {pinChangeLoading ? 'Mise à jour…' : 'Enregistrer'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowHeaderPinChange(false);
                    setNewCloudPin('');
                    setConfirmNewCloudPin('');
                    setPinChangeError(null);
                  }}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Fermer
                </button>
              </div>
              {pinChangeError && (
                <p role="alert" className="text-xs font-medium text-rose-700 sm:ml-2">
                  {pinChangeError}
                </p>
              )}
              {pinChangeSuccess && (
                <p className="text-xs font-medium text-emerald-700 sm:ml-2">
                  {pinChangeSuccess}
                </p>
              )}
            </form>
          )}

          {/* Console Primary Tab Switcher */}
          <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 bg-white px-5 py-2.5 sm:px-6">
            <button
              type="button"
              onClick={() => setAdminTab('saas')}
              className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                adminTab === 'saas'
                  ? 'bg-sky-700 text-white'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-950'
              }`}
            >
              Licences & Codes SaaS
            </button>
            <button
              type="button"
              onClick={() => setAdminTab('cadre-a')}
              className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                adminTab === 'cadre-a'
                  ? 'bg-sky-700 text-white'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-950'
              }`}
            >
              Cadre A · QCM (MEF)
            </button>
            <button
              type="button"
              onClick={() => setAdminTab('notifications')}
              className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                adminTab === 'notifications'
                  ? 'bg-sky-700 text-white'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-950'
              }`}
            >
              Notifications & Actualités
            </button>
            <button
              type="button"
              onClick={() => setAdminTab('culture-generale')}
              className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                adminTab === 'culture-generale'
                  ? 'bg-sky-700 text-white'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-950'
              }`}
            >
              Culture Générale (1 000 QCM)
            </button>
          </div>

          {/* Scrollable Body */}
          <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-6">
            {adminTab === 'cadre-a' ? (
              <AdminCadreAPanel
                isCloudAdmin={isCloudAdmin}
                onBankChanged={() => onCadreABankChanged?.()}
              />
            ) : adminTab === 'notifications' ? (
              <AdminNotificationsPanel
                adminToken={adminToken}
                isCloudAdmin={isCloudAdmin}
                onDataChanged={() => onNotificationsChanged?.()}
              />
            ) : adminTab === 'culture-generale' ? (
              <AdminCultureGeneralePanel
                isCloudAdmin={isCloudAdmin}
                unpublishedIds={cgUnpublishedIds}
                onPublicationChanged={(nextIds) => onCgPublicationChanged?.(nextIds)}
              />
            ) : (
              <>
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
                  {stats.plan7d} × 7j · {stats.plan6m} × 6m · {stats.plan12m} × 12m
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
                <div className="md:col-span-5">
                  <span className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Durée d'accès
                  </span>
                  <div className="grid grid-cols-3 gap-2">
                    <button
                      type="button"
                      onClick={() => setPlanMonths(0)}
                      className={`rounded-lg border px-2.5 py-2.5 text-xs sm:text-sm font-semibold transition-colors ${
                        planMonths === 0
                          ? 'border-sky-700 bg-sky-50 text-sky-900'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      7 jours (CP7J)
                    </button>
                    <button
                      type="button"
                      onClick={() => setPlanMonths(6)}
                      className={`rounded-lg border px-2.5 py-2.5 text-xs sm:text-sm font-semibold transition-colors ${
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
                      className={`rounded-lg border px-2.5 py-2.5 text-xs sm:text-sm font-semibold transition-colors ${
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

                <div className="md:col-span-3">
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
                    placeholder="Ex. Essai Promo Ouaga"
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
                            .map((c) => `${c.code} (${formatPlanLabel(c.planMonths)})`)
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
                        const planText = formatPlanLabel(rec.planMonths);
                        const inviteMsg = `Voici votre code d'accès Concours+ (${planText}) : ${rec.code}\nConnectez-vous sur ${window.location.origin} pour démarrer vos révisions.`;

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
                              {planText}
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
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
