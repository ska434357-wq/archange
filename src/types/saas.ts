export type SaasPlanMonths = 0 | 6 | 12;

export interface SubscriptionLicense {
  code: string;
  planMonths: SaasPlanMonths;
  candidateName: string;
  activatedAtIso: string | null;
  expiresAtIso: string | null;
}

export type CodeEffectiveStatus = 'available' | 'active' | 'expired' | 'revoked';

export interface SaasCodeRecord {
  code: string;
  planMonths: SaasPlanMonths;
  label: string;
  candidateName: string;
  status: 'available' | 'active' | 'revoked';
  effectiveStatus: CodeEffectiveStatus;
  createdAtIso: string;
  activatedAtIso: string | null;
  expiresAtIso: string | null;
  revokedAtIso: string | null;
  lastAccessAtIso: string | null;
}

export interface SaasStats {
  total: number;
  available: number;
  active: number;
  expired: number;
  revoked: number;
  plan7d: number;
  plan6m: number;
  plan12m: number;
}

export interface SaasAdminStatus {
  needsSetup: boolean;
  envConfigured: boolean;
}
