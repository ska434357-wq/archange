import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import {
  auth,
  db,
  handleFirestoreError,
  OperationType,
} from '../firebase';
import type {
  CodeEffectiveStatus,
  SaasAdminStatus,
  SaasCodeRecord,
  SaasPlanMonths,
  SaasStats,
  SubscriptionLicense,
} from '../types/saas';

const ADMIN_EMAIL = 'akericsankara2@gmail.com';
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function normalizePlanMonths(val: unknown): SaasPlanMonths {
  if (val === 12) return 12;
  if (val === 0) return 0;
  return 6;
}

function computeEffectiveStatus(
  status: 'available' | 'active' | 'revoked',
  expiresAtIso: string | null,
  nowMs = Date.now()
): CodeEffectiveStatus {
  if (status === 'revoked') return 'revoked';
  if (status === 'active' && expiresAtIso) {
    if (new Date(expiresAtIso).getTime() <= nowMs) {
      return 'expired';
    }
    return 'active';
  }
  return 'available';
}

function addDaysIso(baseDate: Date, days: number): string {
  const d = new Date(baseDate.getTime());
  d.setDate(d.getDate() + days);
  return d.toISOString();
}

function addMonthsIso(baseDate: Date, months: number): string {
  const d = new Date(baseDate.getTime());
  d.setMonth(d.getMonth() + months);
  return d.toISOString();
}

function computePlanExpiryIso(baseDate: Date, planMonths: SaasPlanMonths): string {
  return planMonths === 0 ? addDaysIso(baseDate, 7) : addMonthsIso(baseDate, planMonths);
}

function generateRandomCode(planMonths: SaasPlanMonths): string {
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  let block1 = '';
  let block2 = '';
  for (let i = 0; i < 4; i++) {
    block1 += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
    block2 += CODE_ALPHABET[bytes[i + 4] % CODE_ALPHABET.length];
  }
  const prefix = planMonths === 12 ? 'CP12' : planMonths === 6 ? 'CP06' : 'CP7J';
  return `${prefix}-${block1}-${block2}`;
}

function toHex(buf: ArrayBuffer): string {
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function hexToBytes(hex: string): Uint8Array {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function constantTimeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function isValidEvenHex(value: unknown, minLength: number): value is string {
  return (
    typeof value === 'string' &&
    value.length >= minLength &&
    value.length % 2 === 0 &&
    /^[0-9a-fA-F]+$/.test(value)
  );
}

async function derivePinHashPbkdf2(pin: string, saltHex: string): Promise<string> {
  if (!globalThis.crypto?.subtle) {
    throw new Error(
      'Votre navigateur ne prend pas en charge le chiffrement sécurisé requis (HTTPS requis).'
    );
  }
  if (!isValidEvenHex(saltHex, 16)) {
    throw new Error('Configuration du code PIN invalide.');
  }
  const enc = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    enc.encode(pin),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const saltBytes = hexToBytes(saltHex);
  const bits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: saltBytes.buffer as ArrayBuffer,
      iterations: 100000,
      hash: 'SHA-256',
    },
    keyMaterial,
    256
  );
  return toHex(bits);
}

export function isFirebaseAdminSignedIn(): boolean {
  const u = auth.currentUser;
  return Boolean(
    u &&
      u.emailVerified &&
      u.email &&
      u.email.toLowerCase() === ADMIN_EMAIL.toLowerCase()
  );
}

export async function probeApiBackend(): Promise<
  (SaasAdminStatus & { available: true }) | { available: false; needsSetup: false; envConfigured: false }
> {
  try {
    const res = await fetch('/api/saas/admin/status', {
      headers: { Accept: 'application/json' },
    });
    const contentType = res.headers.get('content-type') || '';
    if (!res.ok || !contentType.includes('application/json')) {
      return { available: false, needsSetup: false, envConfigured: false };
    }
    const data = (await res.json()) as SaasAdminStatus;
    if (typeof data.needsSetup !== 'boolean') {
      return { available: false, needsSetup: false, envConfigured: false };
    }
    return {
      available: true,
      needsSetup: data.needsSetup,
      envConfigured: Boolean(data.envConfigured),
    };
  } catch {
    return { available: false, needsSetup: false, envConfigured: false };
  }
}

export async function getCloudAdminPinStatus(): Promise<{ needsSetup: boolean }> {
  const path = 'saas_admin/pin_config';
  try {
    const snap = await getDoc(doc(db, 'saas_admin', 'pin_config'));
    if (!snap.exists()) {
      return { needsSetup: true };
    }
    const data = snap.data() as { pinSalt?: unknown; pinHash?: unknown };
    const hasValidConfig =
      isValidEvenHex(data.pinSalt, 16) && isValidEvenHex(data.pinHash, 32);
    return { needsSetup: !hasValidConfig };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function claimCloudAdminPin(pin: string): Promise<void> {
  if (!isFirebaseAdminSignedIn()) {
    throw new Error('Connexion Google administrateur requise.');
  }
  const clean = pin.trim();
  if (!/^[a-zA-Z0-9]{4,12}$/.test(clean)) {
    throw new Error(
      'Le code PIN doit contenir entre 4 et 12 caractères alphanumériques.'
    );
  }

  const saltBytes = new Uint8Array(16);
  crypto.getRandomValues(saltBytes);
  const pinSalt = toHex(saltBytes.buffer);
  const pinHash = await derivePinHashPbkdf2(clean, pinSalt);

  const path = 'saas_admin/pin_config';
  try {
    await setDoc(doc(db, 'saas_admin', 'pin_config'), {
      pinSalt,
      pinHash,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function verifyCloudAdminPin(pin: string): Promise<boolean> {
  if (!isFirebaseAdminSignedIn()) {
    throw new Error('Connexion Google administrateur requise.');
  }
  const clean = pin.trim();
  if (!clean) return false;

  const path = 'saas_admin/pin_config';
  try {
    const snap = await getDoc(doc(db, 'saas_admin', 'pin_config'));
    if (!snap.exists()) {
      throw new Error('PIN administrateur non encore initialisé.');
    }
    const data = snap.data() as { pinSalt?: unknown; pinHash?: unknown };
    if (!isValidEvenHex(data.pinSalt, 16) || !isValidEvenHex(data.pinHash, 32)) {
      throw new Error('PIN administrateur non encore initialisé.');
    }
    const derived = await derivePinHashPbkdf2(clean, data.pinSalt);
    return constantTimeEqualHex(derived, data.pinHash);
  } catch (error) {
    if (error instanceof Error && error.message.includes('non encore initialisé')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function listCloudCodes(): Promise<{
  codes: SaasCodeRecord[];
  stats: SaasStats;
}> {
  const path = 'saas_codes';
  try {
    const q = query(collection(db, 'saas_codes'), limit(250));
    const snap = await getDocs(q);
    const nowMs = Date.now();
    const codes: SaasCodeRecord[] = snap.docs
      .map((d) => {
        const raw = d.data() as {
          code: string;
          planMonths: number;
          label: string;
          candidateName: string;
          status: 'available' | 'active' | 'revoked';
          createdAtIso: string;
          activatedAtIso: string;
          expiresAtIso: string;
          revokedAtIso: string;
          lastAccessAtIso: string;
        };
        const expiresAtIso = raw.expiresAtIso || null;
        const planMonths = normalizePlanMonths(raw.planMonths);
        return {
          code: raw.code,
          planMonths,
          label: raw.label || '',
          candidateName: raw.candidateName || '',
          status: raw.status,
          effectiveStatus: computeEffectiveStatus(raw.status, expiresAtIso, nowMs),
          createdAtIso: raw.createdAtIso,
          activatedAtIso: raw.activatedAtIso || null,
          expiresAtIso,
          revokedAtIso: raw.revokedAtIso || null,
          lastAccessAtIso: raw.lastAccessAtIso || null,
        };
      })
      .sort((a, b) => (b.createdAtIso > a.createdAtIso ? 1 : -1));

    const stats: SaasStats = {
      total: codes.length,
      available: codes.filter((c) => c.effectiveStatus === 'available').length,
      active: codes.filter((c) => c.effectiveStatus === 'active').length,
      expired: codes.filter((c) => c.effectiveStatus === 'expired').length,
      revoked: codes.filter((c) => c.effectiveStatus === 'revoked').length,
      plan7d: codes.filter((c) => c.planMonths === 0).length,
      plan6m: codes.filter((c) => c.planMonths === 6).length,
      plan12m: codes.filter((c) => c.planMonths === 12).length,
    };

    return { codes, stats };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function generateCloudCodes(
  planMonths: SaasPlanMonths,
  count: number,
  label: string
): Promise<SaasCodeRecord[]> {
  const safeCount = Math.max(1, Math.min(20, Math.floor(count)));
  const cleanLabel = label.trim().slice(0, 60);
  const nowIso = new Date().toISOString();
  const created: SaasCodeRecord[] = [];
  const used = new Set<string>();

  for (let i = 0; i < safeCount; i++) {
    let code = generateRandomCode(planMonths);
    while (used.has(code)) {
      code = generateRandomCode(planMonths);
    }
    used.add(code);

    const path = `saas_codes/${code}`;
    try {
      await setDoc(doc(db, 'saas_codes', code), {
        code,
        planMonths,
        label: cleanLabel,
        candidateName: '',
        status: 'available',
        createdAtIso: nowIso,
        activatedAtIso: '',
        expiresAtIso: '',
        revokedAtIso: '',
        lastAccessAtIso: '',
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }

    created.push({
      code,
      planMonths,
      label: cleanLabel,
      candidateName: '',
      status: 'available',
      effectiveStatus: 'available',
      createdAtIso: nowIso,
      activatedAtIso: null,
      expiresAtIso: null,
      revokedAtIso: null,
      lastAccessAtIso: null,
    });
  }

  return created;
}

export async function revokeCloudCode(code: string): Promise<void> {
  const clean = code.trim().toUpperCase();
  const path = `saas_codes/${clean}`;
  try {
    await updateDoc(doc(db, 'saas_codes', clean), {
      status: 'revoked',
      revokedAtIso: new Date().toISOString(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteCloudCode(code: string): Promise<void> {
  const clean = code.trim().toUpperCase();
  const path = `saas_codes/${clean}`;
  try {
    await deleteDoc(doc(db, 'saas_codes', clean));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function redeemCloudCode(
  rawCode: string,
  rawCandidateName: string
): Promise<{ token: string; license: SubscriptionLicense }> {
  const code = rawCode.trim().toUpperCase().replace(/\s+/g, '');
  const candidateName = rawCandidateName.trim().slice(0, 80);

  if (!/^[A-Z0-9-]{6,24}$/.test(code)) {
    throw new Error(
      'Format de code invalide (ex. CP7J-XXXX-XXXX, CP06-XXXX-XXXX ou CP12-XXXX-XXXX).'
    );
  }

  const ref = doc(db, 'saas_codes', code);
  const path = `saas_codes/${code}`;
  let snap;
  try {
    snap = await getDoc(ref);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }

  if (!snap.exists()) {
    throw new Error(
      "Code d'accès introuvable. Vérifiez votre code ou contactez le +226 76 12 78 09 sur WhatsApp."
    );
  }

  const rec = snap.data() as {
    code: string;
    planMonths: number;
    label: string;
    candidateName: string;
    status: 'available' | 'active' | 'revoked';
    activatedAtIso: string;
    expiresAtIso: string;
  };

  if (rec.status === 'revoked') {
    throw new Error("Ce code d'accès a été révoqué par l'administrateur.");
  }

  const planMonths = normalizePlanMonths(rec.planMonths);
  const now = new Date();
  const nowIso = now.toISOString();
  let activatedAtIso = rec.activatedAtIso;
  let expiresAtIso = rec.expiresAtIso;
  let finalCandidateName = rec.candidateName;

  if (rec.status === 'available') {
    activatedAtIso = nowIso;
    expiresAtIso = computePlanExpiryIso(now, planMonths);
    if (candidateName) {
      finalCandidateName = candidateName;
    }
    try {
      await updateDoc(ref, {
        status: 'active',
        activatedAtIso,
        expiresAtIso,
        candidateName: finalCandidateName,
        lastAccessAtIso: nowIso,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  } else {
    if (expiresAtIso && new Date(expiresAtIso).getTime() <= now.getTime()) {
      throw new Error(
        'Cet abonnement est arrivé à expiration. Veuillez renouveler votre code.'
      );
    }
    const nextCandidate = !rec.candidateName && candidateName ? candidateName : rec.candidateName;
    finalCandidateName = nextCandidate;
    try {
      await updateDoc(ref, {
        candidateName: nextCandidate,
        lastAccessAtIso: nowIso,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  }

  return {
    token: `firestore:${rec.code}`,
    license: {
      code: rec.code,
      planMonths,
      candidateName: finalCandidateName || rec.label || 'Candidat',
      activatedAtIso: activatedAtIso || nowIso,
      expiresAtIso: expiresAtIso || computePlanExpiryIso(now, planMonths),
    },
  };
}

export async function verifyCloudLicense(
  code: string
): Promise<{ valid: boolean; license?: SubscriptionLicense }> {
  const clean = code.trim().toUpperCase();
  if (!/^[A-Z0-9-]{6,24}$/.test(clean)) return { valid: false };

  const snap = await getDoc(doc(db, 'saas_codes', clean));
  if (!snap.exists()) return { valid: false };

  const rec = snap.data() as {
    code: string;
    planMonths: number;
    label: string;
    candidateName: string;
    status: 'available' | 'active' | 'revoked';
    activatedAtIso: string;
    expiresAtIso: string;
  };

  const eff = computeEffectiveStatus(rec.status, rec.expiresAtIso || null);
  if (eff !== 'active') return { valid: false };

  return {
    valid: true,
    license: {
      code: rec.code,
      planMonths: normalizePlanMonths(rec.planMonths),
      candidateName: rec.candidateName || rec.label || 'Candidat',
      activatedAtIso: rec.activatedAtIso || null,
      expiresAtIso: rec.expiresAtIso || null,
    },
  };
}
