export type AiScope = 'general' | 'cadre-a' | 'all';

export interface AiQuestionContext {
  id?: string;
  title?: string;
  subject?: string;
  chapter?: string;
  question: string;
  options?: Record<string, string>;
  correctAnswers?: string[];
  userAnswers?: string[];
  explanation?: string;
  reference?: string;
  scope?: AiScope;
}

export interface AiRetrievedSnippet {
  sourceLabel: string;
  subject?: string;
  excerpt: string;
}

export interface AiChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAtIso: string;
  sources?: string[];
  modelUsed?: string;
  error?: boolean;
}

export interface AiStoredConversation {
  id: string;
  title: string;
  scope: AiScope;
  updatedAtIso: string;
  messages: AiChatMessage[];
  questionContext?: AiQuestionContext;
}

export interface AiStatusInfo {
  configured: boolean;
  provider: 'vercel-ai-gateway';
  model: string;
  fallbackCount: number;
  dailyLimit: number;
  remainingToday: number | null;
  authMode: 'oidc' | 'api-key' | 'unconfigured';
}
