import { useState } from 'react';
import { Download, Smartphone, X } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'inline' | 'banner';
}

export function PWAInstallButton({ variant = 'inline' }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuideModal, setShowGuideModal] = useState(false);

  if (isInstalled) {
    return null;
  }

  const handleAction = async () => {
    if (isInstallable) {
      await install();
      return;
    }
    setShowGuideModal(true);
  };

  return (
    <>
      <button
        type="button"
        onClick={() => void handleAction()}
        className={
          variant === 'banner'
            ? 'inline-flex items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-800 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0'
            : 'inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0'
        }
      >
        <Download className="h-3.5 w-3.5 text-sky-700" />
        <span>Installer l'app</span>
      </button>

      {showGuideModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-guide-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs"
        >
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 space-y-4">
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-2.5">
                <Smartphone className="h-5 w-5 text-sky-700 shrink-0" />
                <h3
                  id="pwa-guide-title"
                  className="font-display text-lg font-semibold text-slate-950"
                >
                  Installer Concours+ sur votre appareil
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowGuideModal(false)}
                aria-label="Fermer"
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {isIOS ? (
              <ol className="space-y-2 text-sm text-slate-600 list-decimal pl-5">
                <li>
                  Touchez le bouton <strong>Partager</strong> (carré avec flèche vers le haut) dans Safari.
                </li>
                <li>
                  Faites défiler vers le bas puis sélectionnez{' '}
                  <strong>Sur l'écran d'accueil</strong>.
                </li>
                <li>
                  Confirmez en touchant <strong>Ajouter</strong> pour utiliser Concours+ en mode application hors ligne.
                </li>
              </ol>
            ) : (
              <ol className="space-y-2 text-sm text-slate-600 list-decimal pl-5">
                <li>
                  Ouvrez le menu de votre navigateur (icône <strong>⋮</strong> ou icône d'installation dans la barre d'adresse).
                </li>
                <li>
                  Sélectionnez <strong>Installer Concours+</strong> ou{' '}
                  <strong>Ajouter à l'écran d'accueil</strong>.
                </li>
                <li>
                  L'application fonctionnera ensuite en plein écran, même sans connexion Internet pour vos QCM.
                </li>
              </ol>
            )}

            <div className="flex justify-end pt-2">
              <button
                type="button"
                onClick={() => setShowGuideModal(false)}
                className="rounded-lg bg-sky-700 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-800"
              >
                Compris
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div className="fixed bottom-4 left-4 z-40 rounded-lg border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs font-semibold text-amber-900 shadow-sm">
      Mode hors ligne — Banque de 3 100 QCM disponible en cache local
    </div>
  );
}
