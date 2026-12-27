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
  dailyQuestionPreview?: string;
  dailyQuestionSubject?: string;
  pushTitle?: string;
  pushBody?: string;
  pushSendHourGmt?: number; // -1 or undefined = respect each subscriber's hour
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
  followUpEnabled: boolean;
  followUpHourGmt: number;
  activeDays: number[]; // 0 = Dim, 1 = Lun ... 6 = Sam
  inAppRemindersEnabled: boolean;
}

export interface PushDispatchLog {
  id: string;
  atIso: string;
  dateKey: string;
  hourGmt: number;
  mode: string;
  trigger: 'cron' | 'admin' | 'manual' | 'test';
  targeted: number;
  sent: number;
  failed: number;
  pruned: number;
  previewTitle: string;
}

export interface PushStatusResponse {
  vapidConfigured: boolean;
  publicKey: string | null;
  cronConfigured: boolean;
  storageMode: 'upstash' | 'file' | 'memory';
  activeSubscribers?: number;
  lastDispatch?: PushDispatchLog | null;
  recentLogs?: PushDispatchLog[];
}

export interface CloudPushSubscription {
  id: string;
  userId?: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  topics: NotificationCategory[];
  reminderHourGmt: number;
  followUpEnabled?: boolean;
  followUpHourGmt?: number;
  activeDays?: number[];
  lastDailyAnsweredDate?: string;
  snoozeUntilIso?: string;
  candidateLabel: string;
  updatedAtIso: string;
}

export type ReminderRecurrence = 'none' | 'daily' | 'weekly';

export interface ScheduledReminder {
  id: string;
  userId: string;
  title: string;
  body: string;
  remindAtIso: string;
  recurrence: ReminderRecurrence;
  notified: boolean;
  notifiedAtIso: string;
  completed: boolean;
  url: string;
  createdAtIso: string;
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

export const ALL_WEEKDAYS = [1, 2, 3, 4, 5, 6, 0] as const;

export const WEEKDAY_SHORT_LABELS: Record<number, string> = {
  1: 'Lun',
  2: 'Mar',
  3: 'Mer',
  4: 'Jeu',
  5: 'Ven',
  6: 'Sam',
  0: 'Dim',
};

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
  followUpEnabled: true,
  followUpHourGmt: 18,
  activeDays: [1, 2, 3, 4, 5, 6, 0],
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
