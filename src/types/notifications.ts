export type NotificationCategory =
  | 'question_du_jour'
  | 'defi_quotidien'
  | 'rappel'
  | 'actualite';

export type NotificationPriority = 'normal' | 'important' | 'urgent';

export type NotificationStatus = 'published' | 'scheduled' | 'draft' | 'archived';

export type NotificationTargetView =
  | 'dashboard'
  | 'daily-question'
  | 'daily-challenge'
  | 'review'
  | 'subjects'
  | 'exams'
  | 'cadre-a';

export interface AppNotification {
  id: string;
  title: string;
  body: string;
  category: NotificationCategory;
  priority: NotificationPriority;
  status: NotificationStatus;
  targetView: NotificationTargetView;
  sourceUrl: string;
  publishAtIso: string;
  createdBy: string;
  createdAtIso: string;
  origin?: 'cloud' | 'local';
}

export interface DailyContentOverride {
  dateKey: string;
  dailyQuestionId: string;
  dailyQuestionNote: string;
  challengeTitle: string;
  challengeQuestionIds: string[];
  challengeDurationMinutes: number;
  updatedBy: string;
  updatedAtIso: string;
}

export interface NotificationSettings {
  id: string;
  dailyQuestionEnabled: boolean;
  dailyChallengeEnabled: boolean;
  dailyChallengeCount: number;
  dailyChallengeMinutes: number;
  reminderEnabled: boolean;
  reminderHourGmt: number;
  dailyDispatchHourGmt: number;
  reminderInactivityDays: number;
  updatedAtIso: string;
}

export interface UserNotificationPreferences {
  topics: NotificationCategory[];
  reminderHourGmt: number;
  inAppRemindersEnabled: boolean;
}

export interface PushStatusResponse {
  vapidConfigured: boolean;
  publicKey: string | null;
  cronConfigured: boolean;
  storageMode: 'upstash' | 'file' | 'memory';
  activeSubscribers?: number;
}

export interface CloudPushSubscription {
  id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  topics: NotificationCategory[];
  reminderHourGmt: number;
  candidateLabel: string;
  updatedAtIso: string;
}

export interface DailyQuestionStatus {
  dateKey: string;
  questionId: string;
  answered: boolean;
  selectedOption: string | null;
  correct: boolean;
}

export interface DailyChallengeStatus {
  dateKey: string;
  completed: boolean;
  scoreOutOf20: number | null;
  correctCount: number;
  totalQuestions: number;
}

export const DEFAULT_NOTIFICATION_SETTINGS: NotificationSettings = {
  id: 'global',
  dailyQuestionEnabled: true,
  dailyChallengeEnabled: true,
  dailyChallengeCount: 8,
  dailyChallengeMinutes: 10,
  reminderEnabled: true,
  reminderHourGmt: 18,
  dailyDispatchHourGmt: 7,
  reminderInactivityDays: 1,
  updatedAtIso: new Date().toISOString(),
};

export const DEFAULT_USER_PREFERENCES: UserNotificationPreferences = {
  topics: ['question_du_jour', 'defi_quotidien', 'rappel', 'actualite'],
  reminderHourGmt: 7,
  inAppRemindersEnabled: true,
};

export const CATEGORY_LABELS: Record<NotificationCategory, string> = {
  question_du_jour: 'Question du jour',
  defi_quotidien: 'Défi quotidien',
  rappel: 'Rappel de révision',
  actualite: 'Actualités concours',
};

export const TARGET_VIEW_LABELS: Record<NotificationTargetView, string> = {
  dashboard: 'Tableau de bord',
  'daily-question': 'Question du jour',
  'daily-challenge': 'Défi quotidien',
  review: 'Carnet de révision',
  subjects: 'Matières',
  exams: 'Concours Blancs',
  'cadre-a': 'Module Cadre A',
};
