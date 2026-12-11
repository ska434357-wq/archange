import { useEffect, useState } from 'react';
import { EyeOff, ShieldAlert } from 'lucide-react';

interface ScreenProtectionProps {
  enabled: boolean;
  watermarkText: string;
  isAdminModalOpen?: boolean;
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (
    target.tagName === 'INPUT' ||
    target.tagName === 'TEXTAREA' ||
    target.tagName === 'SELECT' ||
    target.isContentEditable
  ) {
    return true;
  }
  return Boolean(target.closest('[data-allow-copy="true"]'));
}

export function ScreenProtection({
  enabled,
  watermarkText,
  isAdminModalOpen = false,
}: ScreenProtectionProps) {
  const [privacyHidden, setPrivacyHidden] = useState(false);
  const [captureAlert, setCaptureAlert] = useState<string | null>(null);

  const protectionActive = enabled && !isAdminModalOpen;

  useEffect(() => {
    if (!protectionActive) {
      setPrivacyHidden(false);
      setCaptureAlert(null);
      return;
    }

    let alertTimer: number | null = null;
    const triggerCaptureShield = (message: string) => {
      setPrivacyHidden(true);
      setCaptureAlert(message);
      if (navigator.clipboard?.writeText) {
        void navigator.clipboard.writeText('').catch(() => {
          // Clipboard access may require explicit permission
        });
      }
      if (alertTimer !== null) {
        window.clearTimeout(alertTimer);
      }
      alertTimer = window.setTimeout(() => {
        setCaptureAlert(null);
        if (!document.hidden && document.hasFocus()) {
          setPrivacyHidden(false);
        }
      }, 2800);
    };

    const handleVisibilityChange = () => {
      if (document.hidden) {
        setPrivacyHidden(true);
      } else if (document.hasFocus()) {
        setPrivacyHidden(false);
      }
    };

    const handleWindowBlur = () => {
      setPrivacyHidden(true);
    };

    const handleWindowFocus = () => {
      if (!document.hidden) {
        setPrivacyHidden(false);
      }
    };

    const handleKeyGuard = (e: KeyboardEvent) => {
      const key = e.key;
      const lowerKey = key.toLowerCase();
      const isPrintScreen =
        key === 'PrintScreen' || e.code === 'PrintScreen' || e.keyCode === 44;

      if (isPrintScreen) {
        e.preventDefault();
        e.stopPropagation();
        triggerCaptureShield(
          "Capture d'écran bloquée · Contenu pédagogique protégé Concours+"
        );
        return;
      }

      // macOS screenshot shortcuts (Cmd+Shift+3/4/5) or browser snip (Ctrl/Cmd+Shift+S)
      if (
        (e.metaKey || e.ctrlKey) &&
        e.shiftKey &&
        ['3', '4', '5', 's'].includes(lowerKey)
      ) {
        e.preventDefault();
        e.stopPropagation();
        triggerCaptureShield(
          "Raccourci de capture bloqué · Contenu protégé Concours+"
        );
        return;
      }

      // Block Print (Ctrl/Cmd+P), Save Page (Ctrl/Cmd+S), View Source (Ctrl/Cmd+U)
      if ((e.ctrlKey || e.metaKey) && ['p', 's', 'u'].includes(lowerKey)) {
        e.preventDefault();
        e.stopPropagation();
        triggerCaptureShield(
          lowerKey === 'p'
            ? "Impression et export PDF désactivés sur Concours+"
            : "Enregistrement du contenu désactivé sur Concours+"
        );
        return;
      }

      // Block Copy / Cut shortcuts outside inputs
      if (
        (e.ctrlKey || e.metaKey) &&
        ['c', 'x'].includes(lowerKey) &&
        !isEditableTarget(e.target) &&
        !isEditableTarget(document.activeElement)
      ) {
        e.preventDefault();
        e.stopPropagation();
      }
    };

    const handleContextMenu = (e: MouseEvent) => {
      if (isEditableTarget(e.target)) return;
      e.preventDefault();
    };

    const handleCopyOrCut = (e: ClipboardEvent) => {
      if (isEditableTarget(e.target) || isEditableTarget(document.activeElement)) {
        return;
      }
      e.preventDefault();
    };

    const handleDragStart = (e: DragEvent) => {
      if (isEditableTarget(e.target)) return;
      e.preventDefault();
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('blur', handleWindowBlur);
    window.addEventListener('focus', handleWindowFocus);
    window.addEventListener('keydown', handleKeyGuard, true);
    window.addEventListener('keyup', handleKeyGuard, true);
    document.addEventListener('contextmenu', handleContextMenu);
    document.addEventListener('copy', handleCopyOrCut);
    document.addEventListener('cut', handleCopyOrCut);
    document.addEventListener('dragstart', handleDragStart);

    return () => {
      if (alertTimer !== null) {
        window.clearTimeout(alertTimer);
      }
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('blur', handleWindowBlur);
      window.removeEventListener('focus', handleWindowFocus);
      window.removeEventListener('keydown', handleKeyGuard, true);
      window.removeEventListener('keyup', handleKeyGuard, true);
      document.removeEventListener('contextmenu', handleContextMenu);
      document.removeEventListener('copy', handleCopyOrCut);
      document.removeEventListener('cut', handleCopyOrCut);
      document.removeEventListener('dragstart', handleDragStart);
    };
  }, [protectionActive]);

  if (!enabled) return null;

  const watermarkCells = Array.from({ length: 12 }, (_, idx) => idx);

  return (
    <>
      {/* Subtle non-interactive forensic watermark */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-30 overflow-hidden select-none print:hidden"
      >
        <div className="grid h-full w-full -rotate-12 scale-125 grid-cols-2 gap-10 p-6 sm:grid-cols-3">
          {watermarkCells.map((idx) => (
            <div
              key={idx}
              className="flex items-center justify-center text-center font-mono text-[11px] font-semibold tracking-wider text-slate-900/[0.045]"
            >
              {watermarkText}
            </div>
          ))}
        </div>
      </div>

      {/* Privacy Curtain on focus loss / screenshot key interception */}
      {privacyHidden && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Écran protégé"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/95 p-6 text-white backdrop-blur-xl select-none"
        >
          <div className="max-w-md rounded-2xl border border-slate-800 bg-slate-900 p-7 text-center shadow-2xl space-y-4">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-sky-500/15 text-sky-300">
              {captureAlert ? (
                <ShieldAlert className="h-6 w-6 text-amber-300" />
              ) : (
                <EyeOff className="h-6 w-6" />
              )}
            </div>
            <div className="space-y-1.5">
              <h2 className="font-display text-xl font-semibold text-white">
                Contenu protégé · Concours+
              </h2>
              <p className="text-sm leading-relaxed text-slate-300">
                {captureAlert ||
                  "L'affichage des QCM et fiches est automatiquement masqué lors d'un changement d'application ou d'une tentative de capture."}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setCaptureAlert(null);
                setPrivacyHidden(false);
              }}
              className="inline-flex items-center justify-center rounded-lg bg-sky-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-sky-500"
            >
              Reprendre ma session
            </button>
          </div>
        </div>
      )}
    </>
  );
}
