import { useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from 'react';
import {
  AlertCircle,
  BookOpen,
  Check,
  Copy,
  MessageSquarePlus,
  Send,
  Square,
  Trash2,
  WifiOff,
  X,
} from 'lucide-react';
import { CADRE_A_SUBJECTS } from '../data/cadreASubjects';
import { SUBJECTS } from '../data/subjects';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import {
  fetchAiStatus,
  loadAiConversations,
  saveAiConversations,
  streamAiChat,
} from '../services/aiService';
import type {
  AiChatMessage,
  AiQuestionContext,
  AiScope,
  AiStatusInfo,
  AiStoredConversation,
} from '../types/ai';
import { buildRetrievedContext } from '../utils/aiContextBuilder';

interface ConcoursAiViewProps {
  adminToken: string | null;
  pendingQuestionContext: AiQuestionContext | null;
  onConsumeQuestionContext: () => void;
}

const STARTER_PROMPTS: Record<AiScope, Array<{ label: string; prompt: string }>> = {
  general: [
    {
      label: 'Différence CEDEAO / UEMOA',
      prompt: 'Explique de façon synthétique la différence entre la CEDEAO, l’UEMOA et l’OHADA avec leurs dates et objectifs clés.',
    },
    {
      label: 'Figures de style essentielles',
      prompt: 'Donne un rappel clair des figures de style les plus fréquentes aux concours (métaphore, métonymie, oxymore, chiasme, gradation) avec un exemple chacune.',
    },
    {
      label: 'Méthode QCM chronométré',
      prompt: 'Propose une méthode concrète pour gérer mon temps et éliminer les pièges sur un concours blanc de 50 QCM en 45 minutes.',
    },
  ],
  'cadre-a': [
    {
      label: 'Principes budgétaires (LOLF)',
      prompt: 'Résume les principes budgétaires de la LOLF (Loi organique n° 073-2015/CNT) et leurs exceptions principales.',
    },
    {
      label: 'Ordonnateur vs comptable public',
      prompt: 'Explique le principe de séparation entre ordonnateurs et comptables publics selon le RGCP (Décret n° 2016-598).',
    },
    {
      label: 'Calcul BFR / CAF / VAN',
      prompt: 'Rappelle les formules de calcul et l’interprétation du FR, du BFR, de la CAF et de la VAN pour le concours Cadre A.',
    },
  ],
  all: [
    {
      label: 'Rappel LOLF & budget-programme',
      prompt: 'Explique simplement ce qu’est un budget-programme et la différence entre crédits de paiement (CP) et autorisations d’engagement (AE).',
    },
    {
      label: 'Histoire & repères du Burkina Faso',
      prompt: 'Rappelle les dates et repères institutionnels clés du Burkina Faso souvent posés aux concours directs.',
    },
    {
      label: 'Plan de révision sur 7 jours',
      prompt: 'Propose un plan de révision structuré sur 7 jours combinant QCM, fiches de synthèse et concours blancs.',
    },
  ],
};

function renderInlineFormatting(line: string, keyPrefix: string): ReactNode[] {
  const tokens = line.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return tokens.map((token, idx) => {
    const key = `${keyPrefix}-${idx}`;
    if (token.startsWith('**') && token.endsWith('**') && token.length > 4) {
      return (
        <strong key={key} className="font-semibold text-slate-950">
          {token.slice(2, -2)}
        </strong>
      );
    }
    if (token.startsWith('`') && token.endsWith('`') && token.length > 2) {
      return (
        <code
          key={key}
          className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[13px] text-slate-900"
        >
          {token.slice(1, -1)}
        </code>
      );
    }
    return <span key={key}>{token}</span>;
  });
}

function FormattedAssistantText({ content }: { content: string }) {
  const blocks = useMemo(() => content.split(/\n{2,}/), [content]);

  return (
    <div className="space-y-3 text-sm leading-relaxed text-slate-800">
      {blocks.map((block, bIdx) => {
        const lines = block.split('\n').filter((l) => l.trim().length > 0);
        if (lines.length === 0) return null;

        const isBulletList = lines.every((l) => /^\s*[-•*]\s+/.test(l));
        if (isBulletList) {
          return (
            <ul key={bIdx} className="list-disc space-y-1.5 pl-5">
              {lines.map((line, lIdx) => (
                <li key={lIdx}>
                  {renderInlineFormatting(line.replace(/^\s*[-•*]\s+/, ''), `${bIdx}-${lIdx}`)}
                </li>
              ))}
            </ul>
          );
        }

        const isOrderedList = lines.every((l) => /^\s*\d+[.)]\s+/.test(l));
        if (isOrderedList) {
          return (
            <ol key={bIdx} className="list-decimal space-y-1.5 pl-5">
              {lines.map((line, lIdx) => (
                <li key={lIdx}>
                  {renderInlineFormatting(line.replace(/^\s*\d+[.)]\s+/, ''), `${bIdx}-${lIdx}`)}
                </li>
              ))}
            </ol>
          );
        }

        return (
          <div key={bIdx} className="space-y-1.5">
            {lines.map((line, lIdx) => {
              const trimmed = line.trim();
              if (/^#{1,3}\s+/.test(trimmed)) {
                return (
                  <h4 key={lIdx} className="font-display text-base font-semibold text-slate-950">
                    {trimmed.replace(/^#{1,3}\s+/, '')}
                  </h4>
                );
              }
              return <p key={lIdx}>{renderInlineFormatting(trimmed, `${bIdx}-${lIdx}`)}</p>;
            })}
          </div>
        );
      })}
    </div>
  );
}

function createConversation(scope: AiScope, questionContext?: AiQuestionContext): AiStoredConversation {
  const title = questionContext
    ? `Explication : ${questionContext.question.slice(0, 48)}${questionContext.question.length > 48 ? '…' : ''}`
    : 'Nouvelle conversation';
  return {
    id: `ai_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    title,
    scope,
    updatedAtIso: new Date().toISOString(),
    messages: [],
    questionContext,
  };
}

export function ConcoursAiView({
  adminToken,
  pendingQuestionContext,
  onConsumeQuestionContext,
}: ConcoursAiViewProps) {
  const isOnline = useOnlineStatus();

  const [conversations, setConversations] = useState<AiStoredConversation[]>(() => {
    const saved = loadAiConversations();
    return saved.length > 0 ? saved : [];
  });
  const [activeId, setActiveId] = useState<string | null>(() => {
    const saved = loadAiConversations();
    return saved[0]?.id ?? null;
  });
  const [scope, setScope] = useState<AiScope>('all');
  const [subjectFocus, setSubjectFocus] = useState<string>('');
  const [activeQuestionContext, setActiveQuestionContext] =
    useState<AiQuestionContext | null>(null);
  const [input, setInput] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [status, setStatus] = useState<AiStatusInfo | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  const activeConversation = useMemo(
    () => conversations.find((c) => c.id === activeId) ?? null,
    [conversations, activeId]
  );

  const messages = activeConversation?.messages ?? [];

  // Load AI Gateway readiness status when online
  useEffect(() => {
    let cancelled = false;
    if (!isOnline) {
      setStatus(null);
      return;
    }
    void fetchAiStatus(adminToken).then((info) => {
      if (!cancelled && info) setStatus(info);
    });
    return () => {
      cancelled = true;
    };
  }, [isOnline, adminToken]);

  // Persist conversation list in localStorage
  useEffect(() => {
    saveAiConversations(conversations);
  }, [conversations]);

  // Consume contextual QCM explanation triggered from SessionRunner
  useEffect(() => {
    if (!pendingQuestionContext) return;
    const nextScope = pendingQuestionContext.scope ?? 'all';
    const conv = createConversation(nextScope, pendingQuestionContext);
    setConversations((prev) => [conv, ...prev].slice(0, 15));
    setActiveId(conv.id);
    setScope(nextScope);
    setSubjectFocus(pendingQuestionContext.subject ?? '');
    setActiveQuestionContext(pendingQuestionContext);
    const defaultPrompt =
      "Explique-moi pourquoi la réponse attendue est exacte, en détaillant le raisonnement et le piège principal à éviter au concours.";
    setInput(defaultPrompt);
    onConsumeQuestionContext();
  }, [pendingQuestionContext, onConsumeQuestionContext]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length, streaming]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const subjectOptions = useMemo(() => {
    const general = SUBJECTS.map((s) => ({ value: s.label, label: s.label, group: 'Général' }));
    const cadreA = CADRE_A_SUBJECTS.map((s) => ({
      value: s.label,
      label: s.label,
      group: 'Cadre A',
    }));
    if (scope === 'general') return general;
    if (scope === 'cadre-a') return cadreA;
    return [...cadreA, ...general];
  }, [scope]);

  const handleNewConversation = () => {
    abortRef.current?.abort();
    setStreaming(false);
    setActiveId(null);
    setActiveQuestionContext(null);
    setInput('');
  };

  const handleSelectConversation = (conv: AiStoredConversation) => {
    abortRef.current?.abort();
    setStreaming(false);
    setActiveId(conv.id);
    setScope(conv.scope);
    setActiveQuestionContext(conv.questionContext ?? null);
  };

  const handleDeleteConversation = (id: string) => {
    if (id === activeId) {
      abortRef.current?.abort();
      setStreaming(false);
      setActiveId(null);
      setActiveQuestionContext(null);
    }
    setConversations((prev) => prev.filter((c) => c.id !== id));
  };

  const handleCopy = (id: string, text: string) => {
    if (!navigator.clipboard?.writeText) return;
    void navigator.clipboard
      .writeText(text)
      .then(() => {
        setCopiedId(id);
        window.setTimeout(() => {
          setCopiedId((cur) => (cur === id ? null : cur));
        }, 1800);
      })
      .catch(() => {
        // Ignore clipboard denial
      });
  };

  const handleStop = () => {
    abortRef.current?.abort();
    setStreaming(false);
  };

  const sendMessage = async (rawPrompt: string) => {
    const prompt = rawPrompt.trim();
    if (!prompt || streaming) return;

    const nowIso = new Date().toISOString();
    const userMsg: AiChatMessage = {
      id: `u_${Date.now()}`,
      role: 'user',
      content: prompt,
      createdAtIso: nowIso,
    };
    const assistantMsgId = `a_${Date.now() + 1}`;
    const placeholderAssistant: AiChatMessage = {
      id: assistantMsgId,
      role: 'assistant',
      content: '',
      createdAtIso: nowIso,
    };

    // Retrieve local grounded excerpts before sending
    const retrievalQuery = activeQuestionContext
      ? `${activeQuestionContext.question} ${activeQuestionContext.subject ?? ''} ${prompt}`
      : `${subjectFocus} ${prompt}`;
    const snippets = buildRetrievedContext(retrievalQuery, scope, 4);
    const sourceLabels = snippets.map((s) => s.sourceLabel);

    let targetId = activeId;
    let historyForApi: AiChatMessage[] = [];

    if (!targetId || !conversations.some((c) => c.id === targetId)) {
      const fresh = createConversation(scope, activeQuestionContext ?? undefined);
      fresh.title = prompt.slice(0, 56) + (prompt.length > 56 ? '…' : '');
      fresh.messages = [userMsg, { ...placeholderAssistant, sources: sourceLabels }];
      targetId = fresh.id;
      historyForApi = [userMsg];
      setConversations((prev) => [fresh, ...prev].slice(0, 15));
      setActiveId(fresh.id);
    } else {
      const current = conversations.find((c) => c.id === targetId);
      historyForApi = [...(current?.messages ?? []), userMsg];
      setConversations((prev) =>
        prev
          .map((c) =>
            c.id === targetId
              ? {
                  ...c,
                  title:
                    c.messages.length === 0
                      ? prompt.slice(0, 56) + (prompt.length > 56 ? '…' : '')
                      : c.title,
                  scope,
                  updatedAtIso: nowIso,
                  questionContext: activeQuestionContext ?? c.questionContext,
                  messages: [
                    ...c.messages,
                    userMsg,
                    { ...placeholderAssistant, sources: sourceLabels },
                  ],
                }
              : c
          )
          .sort((a, b) => (b.updatedAtIso > a.updatedAtIso ? 1 : -1))
      );
    }

    setInput('');
    setStreaming(true);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      let modelUsed: string | undefined;
      await streamAiChat({
        messages: historyForApi,
        scope,
        subjectFocus: subjectFocus || undefined,
        questionContext: activeQuestionContext ?? undefined,
        retrievedSnippets: snippets,
        adminToken,
        signal: controller.signal,
        onMeta: (meta) => {
          if (meta.modelUsed) modelUsed = meta.modelUsed;
          if (typeof meta.remainingToday === 'number') {
            setStatus((prev) =>
              prev ? { ...prev, remainingToday: meta.remainingToday ?? prev.remainingToday } : prev
            );
          }
        },
        onChunk: (delta) => {
          setConversations((prev) =>
            prev.map((c) =>
              c.id === targetId
                ? {
                    ...c,
                    messages: c.messages.map((m) =>
                      m.id === assistantMsgId
                        ? { ...m, content: m.content + delta, modelUsed }
                        : m
                    ),
                  }
                : c
            )
          );
        },
      });
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return;
      }
      const errMsg =
        err instanceof Error && err.message
          ? err.message
          : 'Une erreur est survenue lors de la génération de la réponse.';
      setConversations((prev) =>
        prev.map((c) =>
          c.id === targetId
            ? {
                ...c,
                messages: c.messages.map((m) =>
                  m.id === assistantMsgId
                    ? { ...m, content: errMsg, error: true, sources: undefined }
                    : m
                ),
              }
            : c
        )
      );
    } finally {
      setStreaming(false);
      abortRef.current = null;
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void sendMessage(input);
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void sendMessage(input);
    }
  };

  return (
    <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 space-y-6">
      {/* Page Header */}
      <div className="flex flex-col justify-between gap-4 border-b border-slate-200 pb-6 lg:flex-row lg:items-end">
        <div className="space-y-1.5">
          <p className="text-xs font-medium text-sky-800">
            Tuteur pédagogique · Ancré dans vos banques Concours+
          </p>
          <h1 className="font-display text-3xl font-semibold tracking-tight text-slate-950 sm:text-4xl">
            Concours+ AI
          </h1>
          <p className="max-w-2xl text-sm leading-relaxed text-slate-600">
            Posez une question de cours, demandez l’explication détaillée d’un QCM ou préparez une
            fiche de révision à partir de vos références (Grand Livre, Grand Guide et Cadre A MEF).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600">
          {status && status.remainingToday !== null && (
            <span className="font-mono tabular-nums">
              {status.remainingToday} / {status.dailyLimit} questions restantes aujourd’hui
            </span>
          )}
          <button
            type="button"
            onClick={handleNewConversation}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-50 whitespace-nowrap"
          >
            <MessageSquarePlus className="h-4 w-4 text-sky-700" />
            <span>Nouvelle discussion</span>
          </button>
        </div>
      </div>

      {/* Offline or Server Setup Notice */}
      {!isOnline && (
        <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950">
          <WifiOff className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
          <p>
            Vous êtes actuellement hors ligne. Vos QCM, concours blancs et fiches fonctionnent
            normalement ; reconnectez-vous à Internet pour interroger Concours+ AI.
          </p>
        </div>
      )}

      {isOnline && status && !status.configured && (
        <div className="flex items-start gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3.5 text-sm text-slate-700">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-sky-700" />
          <p className="leading-relaxed">
            La passerelle serveur Vercel AI Gateway n’est pas encore activée. Configurez la
            variable serveur <span className="font-mono font-semibold text-slate-900">AI_GATEWAY_API_KEY</span>{' '}
            (ou l’authentification OIDC sur Vercel) pour démarrer les réponses en direct.
          </p>
        </div>
      )}

      {/* Two-Zone Workspace */}
      <div className="grid gap-6 lg:grid-cols-12 lg:items-start">
        {/* Left Control & History Column */}
        <aside className="space-y-5 lg:col-span-4 xl:col-span-3">
          <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
            <div className="space-y-2">
              <p className="text-xs font-semibold text-slate-700">Domaine de révision</p>
              <div className="grid grid-cols-3 gap-1 rounded-lg bg-slate-100 p-1">
                {(
                  [
                    ['all', 'Tout'],
                    ['general', 'Général'],
                    ['cadre-a', 'Cadre A'],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => {
                      setScope(key);
                      setSubjectFocus('');
                    }}
                    className={`rounded-md px-2 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                      scope === key
                        ? 'bg-white text-slate-950 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="ai-subject-focus"
                className="block text-xs font-semibold text-slate-700"
              >
                Matière ciblée (optionnel)
              </label>
              <select
                id="ai-subject-focus"
                value={subjectFocus}
                onChange={(e) => setSubjectFocus(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800 focus:border-sky-700 focus:outline-none focus:ring-2 focus:ring-sky-700/15"
              >
                <option value="">Toutes les matières</option>
                {subjectOptions.map((opt) => (
                  <option key={`${opt.group}-${opt.value}`} value={opt.value}>
                    {scope === 'all' ? `${opt.group} — ${opt.label}` : opt.label}
                  </option>
                ))}
              </select>
            </div>
          </section>

          <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-semibold text-slate-700">Discussions récentes</h2>
              <span className="font-mono text-xs text-slate-400 tabular-nums">
                {conversations.length}
              </span>
            </div>

            {conversations.length === 0 ? (
              <p className="text-xs leading-relaxed text-slate-500">
                Votre historique est conservé uniquement sur cet appareil.
              </p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {conversations.map((conv) => {
                  const isActive = conv.id === activeId;
                  return (
                    <li key={conv.id} className="flex items-center gap-2 py-2 first:pt-0 last:pb-0">
                      <button
                        type="button"
                        onClick={() => handleSelectConversation(conv)}
                        className={`min-w-0 flex-1 text-left transition-colors ${
                          isActive
                            ? 'font-semibold text-sky-800'
                            : 'text-slate-700 hover:text-slate-950'
                        }`}
                      >
                        <p className="truncate text-xs">{conv.title}</p>
                        <p className="mt-0.5 text-[11px] font-normal text-slate-400 tabular-nums">
                          {conv.messages.length} msg ·{' '}
                          {conv.scope === 'cadre-a'
                            ? 'Cadre A'
                            : conv.scope === 'general'
                              ? 'Général'
                              : 'Tout'}
                        </p>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteConversation(conv.id)}
                        aria-label="Supprimer la discussion"
                        className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-rose-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </aside>

        {/* Right Conversation Stage */}
        <section className="flex min-h-[540px] flex-col rounded-xl border border-slate-200 bg-white lg:col-span-8 xl:col-span-9">
          {/* Active Question Context Banner */}
          {activeQuestionContext && (
            <div className="flex items-start justify-between gap-3 border-b border-slate-200 bg-sky-50/70 px-5 py-3.5">
              <div className="min-w-0 space-y-1">
                <div className="flex items-center gap-2 text-xs font-semibold text-sky-900">
                  <BookOpen className="h-3.5 w-3.5 shrink-0" />
                  <span>Question QCM jointe au contexte</span>
                  {activeQuestionContext.subject && (
                    <span className="font-normal text-sky-800">
                      · {activeQuestionContext.subject}
                    </span>
                  )}
                </div>
                <p className="line-clamp-2 text-xs leading-relaxed text-slate-700">
                  {activeQuestionContext.question}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveQuestionContext(null)}
                aria-label="Retirer la question du contexte"
                className="rounded-lg p-1.5 text-slate-500 hover:bg-white hover:text-slate-900"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          )}

          {/* Messages Viewport */}
          <div className="flex-1 space-y-6 overflow-y-auto p-5 sm:p-6">
            {messages.length === 0 ? (
              <div className="mx-auto max-w-2xl py-8 space-y-6">
                <div className="space-y-2 text-center">
                  <h2 className="font-display text-2xl font-semibold text-slate-950">
                    Que souhaitez-vous réviser aujourd’hui ?
                  </h2>
                  <p className="text-sm leading-relaxed text-slate-600">
                    Chaque question est automatiquement complétée par les extraits pertinents de vos
                    banques et fiches pour limiter les approximations.
                  </p>
                </div>

                <div className="grid gap-3 sm:grid-cols-3">
                  {STARTER_PROMPTS[scope].map((item) => (
                    <button
                      key={item.label}
                      type="button"
                      disabled={!isOnline || streaming}
                      onClick={() => void sendMessage(item.prompt)}
                      className="flex flex-col items-start justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/70 p-4 text-left transition-colors hover:border-sky-300 hover:bg-sky-50/40 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <span className="text-xs font-semibold text-slate-900">{item.label}</span>
                      <span className="line-clamp-3 text-xs leading-relaxed text-slate-600">
                        {item.prompt}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((msg) => {
                const isUser = msg.role === 'user';
                return (
                  <article
                    key={msg.id}
                    className={`flex flex-col gap-2 ${isUser ? 'items-end' : 'items-start'}`}
                  >
                    <div className="flex items-center gap-2 text-[11px] text-slate-400">
                      <span className="font-semibold text-slate-600">
                        {isUser ? 'Vous' : 'Concours+ AI'}
                      </span>
                      {!isUser && msg.modelUsed && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono">{msg.modelUsed}</span>
                        </>
                      )}
                    </div>

                    {isUser ? (
                      <div className="max-w-2xl rounded-xl bg-sky-700 px-4 py-3 text-sm leading-relaxed text-white whitespace-pre-wrap">
                        {msg.content}
                      </div>
                    ) : (
                      <div
                        data-allow-copy="true"
                        className={`w-full max-w-3xl rounded-xl border px-5 py-4 space-y-3 ${
                          msg.error
                            ? 'border-rose-200 bg-rose-50 text-rose-900'
                            : 'border-slate-200 bg-slate-50/50 text-slate-800'
                        }`}
                      >
                        {msg.content ? (
                          msg.error ? (
                            <div className="flex items-start gap-2 text-sm">
                              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                              <p>{msg.content}</p>
                            </div>
                          ) : (
                            <FormattedAssistantText content={msg.content} />
                          )
                        ) : (
                          <p className="text-xs text-slate-500">Rédaction en cours…</p>
                        )}

                        {!msg.error && msg.sources && msg.sources.length > 0 && msg.content && (
                          <div className="border-t border-slate-200 pt-2.5 text-[11px] leading-relaxed text-slate-500">
                            <span className="font-semibold text-slate-600">
                              Extraits consultés :{' '}
                            </span>
                            {msg.sources.join(' · ')}
                          </div>
                        )}

                        {!msg.error && msg.content && (
                          <div className="flex items-center justify-between pt-1">
                            <span className="text-[11px] text-slate-400">
                              Vérifiez toujours les textes officiels pour les épreuves juridiques.
                            </span>
                            <button
                              type="button"
                              onClick={() => handleCopy(msg.id, msg.content)}
                              className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-[11px] font-medium text-slate-500 hover:bg-slate-200/70 hover:text-slate-900"
                            >
                              {copiedId === msg.id ? (
                                <>
                                  <Check className="h-3.5 w-3.5 text-emerald-700" />
                                  <span className="text-emerald-700">Copié</span>
                                </>
                              ) : (
                                <>
                                  <Copy className="h-3.5 w-3.5" />
                                  <span>Copier</span>
                                </>
                              )}
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                  </article>
                );
              })
            )}
            <div ref={bottomRef} />
          </div>

          {/* Composer Footer */}
          <form
            onSubmit={handleSubmit}
            className="border-t border-slate-200 bg-white p-4 sm:p-5 rounded-b-xl"
          >
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
              <textarea
                rows={2}
                maxLength={1200}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={handleKeyDown}
                disabled={!isOnline}
                placeholder={
                  isOnline
                    ? 'Posez une question sur un cours, une formule ou un QCM… (Entrée pour envoyer)'
                    : 'Connexion requise pour envoyer une question'
                }
                className="flex-1 resize-none rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-sky-700 focus:outline-none focus:ring-2 focus:ring-sky-700/15 disabled:bg-slate-50"
              />

              {streaming ? (
                <button
                  type="button"
                  onClick={handleStop}
                  className="inline-flex h-11 items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-5 text-sm font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap shrink-0"
                >
                  <Square className="h-3.5 w-3.5 fill-current" />
                  <span>Arrêter</span>
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={!isOnline || !input.trim()}
                  className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-sky-700 px-5 text-sm font-semibold text-white transition-colors hover:bg-sky-800 disabled:cursor-not-allowed disabled:bg-slate-300 whitespace-nowrap shrink-0"
                >
                  <Send className="h-4 w-4" />
                  <span>Envoyer</span>
                </button>
              )}
            </div>
          </form>
        </section>
      </div>
    </main>
  );
}
