import { auth } from '../firebase';
import type {
  AiChatMessage,
  AiQuestionContext,
  AiRetrievedSnippet,
  AiScope,
  AiStatusInfo,
  AiStoredConversation,
} from '../types/ai';
import { loadStoredSubscriberSession } from '../utils/saasAuth';

const AI_HISTORY_STORAGE_KEY = 'concours_plus_ai_conversations_v1';
const MAX_CONVERSATIONS = 15;
const MAX_MESSAGES_PER_CONVERSATION = 30;

export function loadAiConversations(): AiStoredConversation[] {
  try {
    const raw = localStorage.getItem(AI_HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((c): c is AiStoredConversation => Boolean(c && typeof c === 'object' && typeof (c as AiStoredConversation).id === 'string' && Array.isArray((c as AiStoredConversation).messages)))
      .slice(0, MAX_CONVERSATIONS);
  } catch {
    return [];
  }
}

export function saveAiConversations(conversations: AiStoredConversation[]): void {
  try {
    const trimmed = conversations.slice(0, MAX_CONVERSATIONS).map((c) => ({
      ...c,
      messages: c.messages.slice(-MAX_MESSAGES_PER_CONVERSATION),
    }));
    localStorage.setItem(AI_HISTORY_STORAGE_KEY, JSON.stringify(trimmed));
  } catch {
    // Best-effort storage (avoid breaking UI on quota errors)
  }
}

async function resolveAuthToken(adminToken: string | null): Promise<string | null> {
  // Prefer verified Firebase ID token when the user is signed into Google
  if (auth.currentUser) {
    try {
      const idToken = await auth.currentUser.getIdToken();
      if (idToken) return idToken;
    } catch {
      // Fallback to SaaS subscriber or admin token
    }
  }
  const sub = loadStoredSubscriberSession();
  if (sub?.token) return sub.token;
  if (adminToken) return adminToken;
  return null;
}

export async function fetchAiStatus(adminToken: string | null): Promise<AiStatusInfo | null> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return null;
  try {
    const token = await resolveAuthToken(adminToken);
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;

    const res = await fetch('/api/ai/status', { headers });
    const ct = res.headers.get('content-type') || '';
    if (!res.ok || !ct.includes('application/json')) return null;
    return (await res.json()) as AiStatusInfo;
  } catch {
    return null;
  }
}

export interface StreamAiChatParams {
  messages: AiChatMessage[];
  scope: AiScope;
  subjectFocus?: string;
  questionContext?: AiQuestionContext;
  retrievedSnippets?: AiRetrievedSnippet[];
  adminToken: string | null;
  signal?: AbortSignal;
  onChunk: (deltaText: string) => void;
  onMeta?: (meta: { modelUsed?: string; remainingToday?: number }) => void;
}

export async function streamAiChat(params: StreamAiChatParams): Promise<string> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    throw new Error(
      "Vous êtes hors ligne. CONCOURS+ AI nécessite une connexion Internet, mais vos QCM et fiches restent accessibles."
    );
  }

  const token = await resolveAuthToken(params.adminToken);
  if (!token) {
    throw new Error(
      "Session non authentifiée. Reconnectez-vous avec votre code d'accès ou votre compte Google."
    );
  }

  const body = {
    messages: params.messages
      .filter((m) => !m.error)
      .slice(-8)
      .map((m) => ({
        role: m.role,
        content: m.content.slice(0, 1200),
      })),
    scope: params.scope,
    subjectFocus: params.subjectFocus,
    questionContext: params.questionContext,
    retrievedSnippets: params.retrievedSnippets,
    stream: true,
  };

  const res = await fetch('/api/ai/chat', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(body),
    signal: params.signal,
  });

  const modelUsed = res.headers.get('X-Concours-AI-Model') || undefined;
  const remainingHeader = res.headers.get('X-Concours-AI-Remaining');
  const remainingToday =
    remainingHeader !== null && Number.isFinite(Number(remainingHeader))
      ? Number(remainingHeader)
      : undefined;

  if (modelUsed || remainingToday !== undefined) {
    params.onMeta?.({ modelUsed, remainingToday });
  }

  const contentType = res.headers.get('content-type') || '';

  if (!res.ok) {
    if (contentType.includes('application/json')) {
      const errData = (await res.json().catch(() => ({}))) as {
        error?: string;
        remainingToday?: number;
      };
      if (typeof errData.remainingToday === 'number') {
        params.onMeta?.({ modelUsed, remainingToday: errData.remainingToday });
      }
      throw new Error(errData.error || `Erreur serveur (${res.status}).`);
    }
    throw new Error(
      res.status === 404
        ? "Le point d'accès /api/ai/chat est introuvable. Vérifiez le déploiement de la fonction serverless sur Vercel."
        : `Le service IA a répondu avec une erreur (${res.status}).`
    );
  }

  // Handle non-streaming JSON fallback cleanly
  if (contentType.includes('application/json')) {
    const data = (await res.json()) as {
      text?: string;
      model?: string;
      remainingToday?: number;
    };
    const fullText = data.text || '';
    if (fullText) params.onChunk(fullText);
    if (data.model || typeof data.remainingToday === 'number') {
      params.onMeta?.({
        modelUsed: data.model ?? modelUsed,
        remainingToday: data.remainingToday ?? remainingToday,
      });
    }
    return fullText;
  }

  if (!res.body) {
    throw new Error('Flux de réponse IA indisponible.');
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';
  let accumulated = '';

  const processLine = (rawLine: string) => {
    const line = rawLine.trim();
    if (!line || !line.startsWith('data:')) return;
    const payload = line.slice(5).trim();
    if (!payload || payload === '[DONE]') return;
    try {
      const parsed = JSON.parse(payload) as {
        choices?: Array<{ delta?: { content?: string }; message?: { content?: string } }>;
        error?: { message?: string };
      };
      if (parsed.error?.message) {
        throw new Error(parsed.error.message);
      }
      const delta =
        parsed.choices?.[0]?.delta?.content ??
        parsed.choices?.[0]?.message?.content ??
        '';
      if (delta) {
        accumulated += delta;
        params.onChunk(delta);
      }
    } catch (err) {
      if (err instanceof Error && !err.message.includes('JSON')) {
        throw err;
      }
    }
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() ?? '';
    for (const line of lines) {
      processLine(line);
    }
  }
  if (buffer.trim()) {
    processLine(buffer);
  }

  return accumulated;
}
