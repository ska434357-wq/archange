import { useCallback, useRef } from 'react';
import type { SubscriptionLicense } from '../types/saas';

const SAAS_STORAGE_KEY = 'concours_plus_saas_session_v1';

export interface StoredSubscriberSession {
  token: string;
  license: SubscriptionLicense;
}

export function loadStoredSubscriberSession(): StoredSubscriberSession | null {
  try {
    const raw = localStorage.getItem(SAAS_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredSubscriberSession>;
    if (!parsed || typeof parsed.token !== 'string' || !parsed.license) {
      return null;
    }
    return {
      token: parsed.token,
      license: parsed.license,
    };
  } catch {
    return null;
  }
}

export function saveStoredSubscriberSession(session: StoredSubscriberSession): void {
  try {
    localStorage.setItem(SAAS_STORAGE_KEY, JSON.stringify(session));
  } catch {
    // Ignore storage quota errors
  }
}

export function clearStoredSubscriberSession(): void {
  try {
    localStorage.removeItem(SAAS_STORAGE_KEY);
  } catch {
    // Ignore
  }
}

export function isLicenseLocallyValid(license: SubscriptionLicense): boolean {
  if (!license.expiresAtIso) return false;
  const expMs = new Date(license.expiresAtIso).getTime();
  return Number.isFinite(expMs) && expMs > Date.now();
}

export function formatSaasDate(iso: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('fr-FR', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function formatPlanLabel(planMonths: number): string {
  if (planMonths === 0) return 'Essai 7 jours';
  return `${planMonths} mois`;
}

/**
 * Triggers a callback on 3 rapid clicks or taps (works on both desktop and mobile touch).
 * Optionally calls onSingleClick after a brief debounce only when not part of a multi-click,
 * or executes onSingleClick immediately when desired.
 */
export function useTripleClick(
  onTripleClick: () => void,
  onSingleClick?: () => void
) {
  const clickTimestampsRef = useRef<number[]>([]);

  return useCallback(() => {
    const now = Date.now();
    const recent = clickTimestampsRef.current.filter((t) => now - t <= 700);
    recent.push(now);
    clickTimestampsRef.current = recent;

    if (recent.length >= 3) {
      clickTimestampsRef.current = [];
      onTripleClick();
      return;
    }

    onSingleClick?.();
  }, [onTripleClick, onSingleClick]);
}
