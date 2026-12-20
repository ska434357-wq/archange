import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import './index.css';

const PRELOAD_RELOAD_FLAG = 'concours_plus_preload_reload_v1';
const DEV_SW_CLEANUP_FLAG = 'concours_plus_dev_sw_cleaned_v1';

async function clearServiceWorkersAndCaches(): Promise<boolean> {
  let removedAny = false;
  try {
    if ('serviceWorker' in navigator) {
      const registrations = await navigator.serviceWorker.getRegistrations();
      if (registrations.length > 0) {
        removedAny = true;
        await Promise.all(registrations.map((reg) => reg.unregister()));
      }
    }
  } catch {
    // Ignore restricted iframe environments where ServiceWorker API throws
  }

  try {
    if ('caches' in window) {
      const keys = await caches.keys();
      const staleKeys = keys.filter(
        (key) =>
          key.includes('workbox') ||
          key.includes('precache') ||
          key.includes('vite-pwa')
      );
      if (staleKeys.length > 0) {
        removedAny = true;
        await Promise.all(staleKeys.map((key) => caches.delete(key)));
      }
    }
  } catch {
    // Ignore CacheStorage errors
  }

  return removedAny;
}

function showStartupFallback(): void {
  const container = document.createElement('div');
  container.className =
    'min-h-screen flex items-center justify-center bg-slate-50 px-4 text-slate-900';

  const card = document.createElement('div');
  card.className =
    'max-w-md w-full rounded-xl border border-slate-200 bg-white p-6 space-y-4 shadow-sm';

  const title = document.createElement('h1');
  title.className = 'font-display text-xl font-semibold text-slate-950';
  title.textContent = 'Impossible de charger Concours+';

  const desc = document.createElement('p');
  desc.className = 'text-sm text-slate-600 leading-relaxed';
  desc.textContent =
    "Un cache local obsolète a peut-être bloqué le démarrage. Réinitialisez le cache et rechargez l’application.";

  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className =
    'rounded-lg bg-sky-700 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-800';
  btn.textContent = 'Vider le cache et recharger';
  btn.addEventListener('click', () => {
    void clearServiceWorkersAndCaches().finally(() => {
      window.location.reload();
    });
  });

  card.append(title, desc, btn);
  container.append(card);
  document.body.replaceChildren(container);
}

// Recover once if a deployment rotates hashed JS/CSS chunks while an old tab is open
window.addEventListener('vite:preloadError', (event) => {
  try {
    if (!sessionStorage.getItem(PRELOAD_RELOAD_FLAG)) {
      sessionStorage.setItem(PRELOAD_RELOAD_FLAG, '1');
      event.preventDefault();
      window.location.reload();
    }
  } catch {
    // Ignore sessionStorage restrictions
  }
});

// Mount React before any Service Worker registration so the UI never blocks on SW errors
const rootEl = document.getElementById('root');
if (!rootEl) {
  showStartupFallback();
} else {
  try {
    createRoot(rootEl).render(
      <ErrorBoundary>
        <App />
      </ErrorBoundary>
    );
    try {
      sessionStorage.removeItem(PRELOAD_RELOAD_FLAG);
    } catch {
      // Ignore sessionStorage restrictions
    }
  } catch (err) {
    console.error('Failed to mount Concours+:', err);
    showStartupFallback();
  }
}

if (import.meta.env.DEV) {
  // Self-heal browsers that previously cached the old dev-sw.js
  void clearServiceWorkersAndCaches().then((removedAny) => {
    if (!removedAny) return;
    try {
      if (!sessionStorage.getItem(DEV_SW_CLEANUP_FLAG)) {
        sessionStorage.setItem(DEV_SW_CLEANUP_FLAG, '1');
        window.location.reload();
      }
    } catch {
      // Ignore sessionStorage restrictions
    }
  });
} else {
  try {
    registerSW({
      immediate: true,
      onRegisterError: (error) => {
        console.warn('Service worker registration skipped:', error);
      },
    });
  } catch {
    // Keep app functional even if SW registration fails in restricted contexts
  }
}
