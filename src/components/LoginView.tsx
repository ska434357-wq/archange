import { useState, type FormEvent } from 'react';
import {
  ArrowRight,
  BookOpenCheck,
  CheckCircle2,
  KeyRound,
  MessageCircle,
  Moon,
  ShieldCheck,
  Sun,
} from 'lucide-react';
import { useTheme } from '../hooks/useTheme';
import { redeemCloudCode } from '../services/saasService';
import type { SubscriptionLicense } from '../types/saas';
import { useTripleClick } from '../utils/saasAuth';
import { PWAInstallButton } from './PWAInstallButton';

const WHATSAPP_NUMBER_DISPLAY = '+226 76 12 78 09';
const WHATSAPP_URL =
  'https://wa.me/22676127809?text=Bonjour%2C%20je%20souhaite%20obtenir%20un%20code%20d%27acc%C3%A8s%20Concours%2B%20(essai%207%20jours%2C%206%20mois%20ou%2012%20mois).';

interface LoginViewProps {
  onSuccess: (token: string, license: SubscriptionLicense) => void;
  onBrandTripleClick: () => void;
}

export function LoginView({ onSuccess, onBrandTripleClick }: LoginViewProps) {
  const { isDark, toggleTheme } = useTheme();
  const [code, setCode] = useState('');
  const [candidateName, setCandidateName] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [heroImgFailed, setHeroImgFailed] = useState(false);

  const handleBrandClick = useTripleClick(onBrandTripleClick);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const cleaned = code.trim().toUpperCase().replace(/\s+/g, '');
    if (!cleaned) {
      setError("Veuillez saisir votre code d'accès.");
      return;
    }

    setLoading(true);
    setError(null);

    try {
      let apiHandled = false;
      try {
        const res = await fetch('/api/saas/redeem', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            code: cleaned,
            candidateName: candidateName.trim(),
          }),
        });
        const contentType = res.headers.get('content-type') || '';
        if (contentType.includes('application/json')) {
          const data = (await res.json()) as {
            token?: string;
            license?: SubscriptionLicense;
            error?: string;
          };

          if (res.ok && data.token && data.license) {
            onSuccess(data.token, data.license);
            return;
          }
          // If revoked/expired/bad format, return server error immediately; if 404, try Firestore
          if (res.status !== 404) {
            apiHandled = true;
            setError(data.error || "Impossible de valider ce code d'accès.");
            return;
          }
        }
      } catch {
        // Express backend unreachable (e.g. static deployment): fall back to Firestore
      }

      if (!apiHandled) {
        const cloudResult = await redeemCloudCode(cleaned, candidateName);
        onSuccess(cloudResult.token, cloudResult.license);
      }
    } catch (err) {
      setError(
        err instanceof Error && err.message
          ? err.message
          : 'Connexion au serveur impossible pour activer ce code. Vérifiez votre réseau.'
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      {/* Minimal Header */}
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-4 sm:px-6 lg:px-8">
          <button
            type="button"
            onClick={handleBrandClick}
            className="font-display text-xl font-bold tracking-tight text-slate-950 select-none focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-sky-700"
          >
            Concours+
          </button>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={isDark ? 'Passer en mode clair' : 'Passer en mode sombre'}
              title={isDark ? 'Mode clair' : 'Mode sombre'}
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900"
            >
              {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
            <PWAInstallButton variant="inline" />
          </div>
        </div>
      </header>

      {/* Main Split Editorial Login Canvas */}
      <main className="flex-1 flex items-center py-8 sm:py-12">
        <div className="mx-auto w-full max-w-6xl px-4 sm:px-6 lg:px-8">
          <div className="grid overflow-hidden rounded-2xl border border-slate-200 bg-white lg:grid-cols-12">
            {/* Left Column: Access Form */}
            <section className="flex flex-col justify-between p-6 sm:p-10 lg:col-span-6 lg:p-12 space-y-8">
              <div className="space-y-6">
                <div className="space-y-2.5">
                  <p className="text-xs font-semibold tracking-wide text-ochre-700">
                    Plateforme de préparation · Burkina Faso
                  </p>
                  <h1 className="font-display text-3xl font-semibold tracking-tight text-slate-950 sm:text-4xl lg:leading-[1.15]">
                    Accédez à votre espace de réussite aux concours.
                  </h1>
                  <p className="text-sm leading-relaxed text-slate-600 sm:text-base">
                    4 100 QCM corrigés et commentés, 23 concours blancs chronométrés et
                    11 fiches de synthèse accessibles en ligne comme hors connexion.
                  </p>
                </div>

                <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
                  <div>
                    <label
                      htmlFor="access-code-input"
                      className="block text-sm font-semibold text-slate-800"
                    >
                      Code d'accès (Essai 7 jours, 6 mois ou 12 mois)
                    </label>
                    <div className="relative mt-1.5">
                      <KeyRound className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                      <input
                        id="access-code-input"
                        type="text"
                        autoComplete="off"
                        spellCheck={false}
                        value={code}
                        onChange={(e) => {
                          setCode(e.target.value.toUpperCase());
                          if (error) setError(null);
                        }}
                        placeholder="CP7J-XXXX-XXXX, CP06-… ou CP12-…"
                        className="w-full rounded-lg border border-slate-300 bg-white py-3 pl-10 pr-4 font-mono text-sm font-medium tracking-wider text-slate-950 placeholder:font-sans placeholder:tracking-normal placeholder:text-slate-400 focus:border-sky-700 focus:outline-none focus:ring-2 focus:ring-sky-700/15"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="candidate-name-input"
                      className="block text-sm font-medium text-slate-700"
                    >
                      Nom complet <span className="font-normal text-slate-400">(optionnel)</span>
                    </label>
                    <input
                      id="candidate-name-input"
                      type="text"
                      maxLength={80}
                      value={candidateName}
                      onChange={(e) => setCandidateName(e.target.value)}
                      placeholder="Ex. Wendyam Traoré"
                      className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-sky-700 focus:outline-none focus:ring-2 focus:ring-sky-700/15"
                    />
                  </div>

                  {error && (
                    <div
                      role="alert"
                      className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-800"
                    >
                      {error}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={loading}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-sky-700 px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-sky-800 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    <span>{loading ? 'Activation en cours…' : 'Débloquer mon accès'}</span>
                    <ArrowRight className="h-4 w-4" />
                  </button>
                </form>
              </div>

              {/* Subscription Tiers & WhatsApp Contact */}
              <div className="border-t border-slate-200 pt-6 space-y-4">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Formules d'abonnement disponibles
                  </p>
                  <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <div className="rounded-lg border border-amber-200 bg-amber-50/60 p-3.5">
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-sm font-semibold text-slate-900">
                          Essai 7 jours
                        </span>
                        <span className="font-mono text-xs font-medium text-amber-800">
                          CP7J-…
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-slate-600">
                        Découverte complète de l'application pendant une semaine.
                      </p>
                    </div>

                    <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5">
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-sm font-semibold text-slate-900">
                          Accès 6 mois
                        </span>
                        <span className="font-mono text-xs font-medium text-sky-800">
                          CP06-…
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-slate-600">
                        Intégralité des QCM, concours blancs et fiches de révision.
                      </p>
                    </div>

                    <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5">
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-sm font-semibold text-slate-900">
                          Accès 12 mois
                        </span>
                        <span className="font-mono text-xs font-medium text-sky-800">
                          CP12-…
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-slate-600">
                        Préparation annuelle complète, synchro et mode hors ligne.
                      </p>
                    </div>
                  </div>
                </div>

                <div className="flex flex-col gap-3 rounded-lg border border-emerald-200 bg-emerald-50/60 p-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="space-y-0.5">
                    <p className="text-xs font-semibold text-emerald-950">
                      Besoin d'un code d'accès ?
                    </p>
                    <p className="text-xs text-emerald-800 tabular-nums">
                      Contactez le service abonnement sur WhatsApp au{' '}
                      <span className="font-mono font-semibold">{WHATSAPP_NUMBER_DISPLAY}</span>
                    </p>
                  </div>
                  <a
                    href={WHATSAPP_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-emerald-800 whitespace-nowrap shrink-0"
                  >
                    <MessageCircle className="h-4 w-4" />
                    <span>Contacter sur WhatsApp</span>
                  </a>
                </div>
              </div>
            </section>

            {/* Right Column: Success Visual */}
            <section className="relative min-h-[320px] bg-slate-900 lg:col-span-6 lg:min-h-[580px]">
              {!heroImgFailed ? (
                <img
                  src="/src/assets/images/login_success_hero_1796948112734.jpg"
                  alt="Candidate souriante célébrant sa réussite aux concours dans une bibliothèque lumineuse"
                  referrerPolicy="no-referrer"
                  draggable={false}
                  onError={() => setHeroImgFailed(true)}
                  className="h-full w-full select-none object-cover object-center"
                />
              ) : (
                <div className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-br from-sky-900 via-sky-800 to-slate-900 p-10 text-center text-white">
                  <BookOpenCheck className="h-14 w-14 text-amber-300" />
                  <p className="mt-4 font-display text-2xl font-semibold">
                    Cap sur l'admission
                  </p>
                  <p className="mt-2 max-w-sm text-sm text-sky-100">
                    Chaque session d'entraînement vous rapproche de la réussite au concours.
                  </p>
                </div>
              )}

              {/* Subtle Gradient Scrim & Caption */}
              <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-slate-950/85 via-slate-950/20 to-transparent" />

              <div className="absolute inset-x-0 bottom-0 p-6 sm:p-8 lg:p-10 text-white space-y-3">
                <div className="flex flex-wrap items-center gap-4 text-xs font-medium text-amber-200">
                  <span className="inline-flex items-center gap-1.5">
                    <CheckCircle2 className="h-4 w-4 text-amber-300" />
                    Grand Livre 2024 & Le Grand Guide
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <ShieldCheck className="h-4 w-4 text-amber-300" />
                    Disponible hors ligne (PWA)
                  </span>
                </div>
                <p className="font-display text-xl font-semibold leading-snug sm:text-2xl">
                  « La rigueur d'aujourd'hui forge votre réussite de demain. »
                </p>
                <p className="text-xs text-slate-200 sm:text-sm">
                  Révisez partout sur téléphone ou ordinateur avec suivi automatique de vos scores.
                </p>
              </div>
            </section>
          </div>
        </div>
      </main>

      <footer className="border-t border-slate-200 bg-white py-5">
        <div className="mx-auto flex max-w-6xl flex-col justify-between gap-2 px-4 text-xs text-slate-500 sm:flex-row sm:items-center sm:px-6 lg:px-8">
          <p>Concours+ · Préparation aux concours directs et professionnels</p>
          <p>Installez l'application sur votre appareil pour réviser sans connexion</p>
        </div>
      </footer>
    </div>
  );
}
