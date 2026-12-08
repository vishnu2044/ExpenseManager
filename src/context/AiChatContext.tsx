import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type { AiChatMessage, AiChatScope, AiModelInfo, AiProvider } from '../types';
import { api } from '../services/api';

const PROVIDER_STORAGE_KEY = 'expense_tracker_ai_provider';

interface ProviderModelsState {
  configured: boolean | null;
  models: AiModelInfo[];
}

interface AiChatContextValue {
  provider: AiProvider;
  modelsByProvider: Record<AiProvider, ProviderModelsState>;
  models: AiModelInfo[];
  configured: boolean | null;
  modelsLoading: boolean;
  messages: AiChatMessage[];
  sending: boolean;
  hasUnreadReply: boolean;
  error: string;
  scope: AiChatScope;
  categoryFilter: string | null;
  sessionTokens: {
    promptTokens: number;
    outputTokens: number;
    totalTokens: number;
  };
  setProvider: (provider: AiProvider) => void;
  setScope: (scope: AiChatScope) => void;
  setCategoryFilter: (cat: string | null) => void;
  loadModels: (refresh?: boolean) => Promise<void>;
  sendMessage: (content: string) => Promise<void>;
  markReplyRead: () => void;
  clearChat: () => void;
}

const AiChatContext = createContext<AiChatContextValue | null>(null);

export function AiChatProvider({
  userId,
  children,
}: {
  userId: number;
  children: ReactNode;
}) {
  const storageKey = `expense_tracker_ai_chat_${userId}`;

  const [provider, setProviderState] = useState<AiProvider>(() => {
    const saved = localStorage.getItem(PROVIDER_STORAGE_KEY);
    return saved === 'groq' ? 'groq' : 'gemini';
  });

  const [modelsByProvider, setModelsByProvider] = useState<Record<AiProvider, ProviderModelsState>>({
    gemini: { configured: null, models: [] },
    groq: { configured: null, models: [] },
  });
  const [modelsLoading, setModelsLoading] = useState(true);

  const [messages, setMessages] = useState<AiChatMessage[]>(() => {
    try {
      const raw = sessionStorage.getItem(storageKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // ignore storage errors
    }
    return [];
  });

  const [sending, setSending] = useState(false);
  const [hasUnreadReply, setHasUnreadReply] = useState(false);
  const [error, setError] = useState('');
  const [scope, setScope] = useState<AiChatScope>('auto');
  const [categoryFilter, setCategoryFilter] = useState<string | null>(null);

  const sendingRef = useRef(false);
  const messagesRef = useRef(messages);
  messagesRef.current = messages;

  const setProvider = useCallback((next: AiProvider) => {
    setProviderState(next);
    setError('');
    try {
      localStorage.setItem(PROVIDER_STORAGE_KEY, next);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    try {
      sessionStorage.setItem(storageKey, JSON.stringify(messages.slice(-40)));
    } catch {
      // ignore storage errors
    }
  }, [messages, storageKey]);

  const loadModels = useCallback(
    async (refresh = false) => {
      setModelsLoading(true);
      try {
        const res = await api.getAiModels(refresh, provider);
        setModelsByProvider({
          gemini: res.gemini ?? { configured: res.configured, models: res.models },
          groq: res.groq ?? { configured: null, models: [] },
        });
      } catch (err) {
        console.error('Failed to load AI models:', err);
      } finally {
        setModelsLoading(false);
      }
    },
    [provider]
  );

  useEffect(() => {
    void loadModels(false);
  }, [loadModels]);

  const sendMessage = useCallback(
    async (rawContent: string) => {
      const content = rawContent.trim();
      if (!content || sendingRef.current) return;

      const userMsg: AiChatMessage = { role: 'user', content };
      const nextHistory = [...messagesRef.current, userMsg];

      sendingRef.current = true;
      setSending(true);
      setError('');
      setMessages(nextHistory);

      try {
        const res = await api.aiChat({
          messages: nextHistory.slice(-6).map((m) => ({
            role: m.role,
            content: m.content,
          })),
          provider,
          scope,
          categoryFilter,
        });

        setMessages((prev) => [
          ...prev,
          {
            role: 'assistant',
            content: res.reply,
            provider: res.provider ?? provider,
            modelUsed: res.modelUsed,
            usage: res.usage,
            contextSummary: res.contextSummary,
          },
        ]);
        setHasUnreadReply(true);
        void loadModels(false);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to get AI response');
        void loadModels(false);
      } finally {
        sendingRef.current = false;
        setSending(false);
      }
    },
    [provider, scope, categoryFilter, loadModels]
  );

  const markReplyRead = useCallback(() => {
    setHasUnreadReply(false);
  }, []);

  const clearChat = useCallback(() => {
    setMessages([]);
    setHasUnreadReply(false);
    setError('');
    try {
      sessionStorage.removeItem(storageKey);
    } catch {
      // ignore
    }
  }, [storageKey]);

  const sessionTokens = useMemo(() => {
    return messages.reduce(
      (acc, m) => {
        if (m.usage) {
          acc.promptTokens += m.usage.promptTokens || 0;
          acc.outputTokens += m.usage.outputTokens || 0;
          acc.totalTokens += m.usage.totalTokens || 0;
        }
        return acc;
      },
      { promptTokens: 0, outputTokens: 0, totalTokens: 0 }
    );
  }, [messages]);

  const activeModelsState = modelsByProvider[provider];

  const value: AiChatContextValue = {
    provider,
    modelsByProvider,
    models: activeModelsState.models,
    configured: activeModelsState.configured,
    modelsLoading,
    messages,
    sending,
    hasUnreadReply,
    error,
    scope,
    categoryFilter,
    sessionTokens,
    setProvider,
    setScope,
    setCategoryFilter,
    loadModels,
    sendMessage,
    markReplyRead,
    clearChat,
  };

  return <AiChatContext.Provider value={value}>{children}</AiChatContext.Provider>;
}

export function useAiChat() {
  const ctx = useContext(AiChatContext);
  if (!ctx) {
    throw new Error('useAiChat must be used within AiChatProvider');
  }
  return ctx;
}
