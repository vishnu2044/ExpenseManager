import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  AlertCircle,
  Bot,
  Cpu,
  Filter,
  RefreshCw,
  Send,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type { AiChatScope, AiModelStatus, AiProvider, Category } from '../types';
import { useAiChat } from '../context/AiChatContext';
import { useLanguage } from '../i18n';

interface AiChatScreenProps {
  categories: Category[];
}

const STARTER_PROMPTS = [
  'How much did I spend on fuel this month?',
  'How much should I save monthly for my savings goals?',
  'Summarize my spending this month',
  'How are my EMIs looking?',
];

const FOLLOWUP_PROMPTS = [
  'Show matching entries',
  'Compare with last month',
  'How can I reduce this?',
];

const SCOPE_OPTIONS: { value: AiChatScope; label: string }[] = [
  { value: 'auto', label: 'Smart Auto' },
  { value: 'this_month', label: 'This Month' },
  { value: 'last_month', label: 'Last Month' },
  { value: 'none', label: 'No Data' },
];

function getStatusBadgeStyle(status: AiModelStatus): {
  label: string;
  bg: string;
  color: string;
} {
  switch (status) {
    case 'available':
      return { label: 'Ready', bg: 'var(--income-soft)', color: 'var(--income)' };
    case 'rotating':
      return { label: 'Rotating', bg: '#fef3c7', color: '#b45309' };
    case 'cooldown':
      return { label: 'Cooldown', bg: '#fee2e2', color: 'var(--expense)' };
    case 'exhausted':
      return { label: 'Daily Limit', bg: '#fee2e2', color: 'var(--expense)' };
    case 'unavailable':
      return { label: 'Unavailable', bg: 'var(--surface-muted)', color: 'var(--text-muted)' };
  }
}

function renderInlineBold(text: string): ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, i) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={i} style={{ fontWeight: 700, color: 'inherit' }}>
          {part.slice(2, -2)}
        </strong>
      );
    }
    return <span key={i}>{part}</span>;
  });
}

function FormattedMessage({ text }: { text: string }) {
  const lines = text.split('\n');
  const elements: ReactNode[] = [];
  let listItems: string[] = [];

  const flushList = (keyPrefix: string) => {
    if (listItems.length === 0) return;
    elements.push(
      <ul
        key={`${keyPrefix}-ul`}
        style={{
          margin: '4px 0',
          paddingLeft: 18,
          display: 'flex',
          flexDirection: 'column',
          gap: 3,
        }}
      >
        {listItems.map((item, idx) => (
          <li key={idx}>{renderInlineBold(item)}</li>
        ))}
      </ul>
    );
    listItems = [];
  };

  lines.forEach((rawLine, idx) => {
    const trimmed = rawLine.trim();
    const bulletMatch = trimmed.match(/^[*•-]\s+(.*)$/);
    if (bulletMatch) {
      listItems.push(bulletMatch[1]);
      return;
    }

    flushList(`line-${idx}`);
    if (!trimmed) {
      elements.push(<div key={`sp-${idx}`} style={{ height: 6 }} />);
    } else {
      elements.push(
        <div key={`p-${idx}`} style={{ marginBottom: 2 }}>
          {renderInlineBold(rawLine)}
        </div>
      );
    }
  });

  flushList('end');
  return <>{elements}</>;
}

export function AiChatScreen({ categories }: AiChatScreenProps) {
  const { t } = useLanguage();
  const {
    provider,
    models,
    configured,
    modelsLoading,
    messages,
    sending,
    error,
    scope,
    categoryFilter,
    setProvider,
    setScope,
    setCategoryFilter,
    loadModels,
    sendMessage,
    clearChat,
  } = useAiChat();

  const [showModels, setShowModels] = useState(false);
  const [showFilters, setShowFilters] = useState(false);
  const [input, setInput] = useState('');
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, sending]);

  async function handleSend(textOverride?: string) {
    const content = (textOverride ?? input).trim();
    if (!content || sending) return;
    if (!textOverride) setInput('');
    await sendMessage(content);
  }

  const availableCount = models.filter(
    (m) => m.status === 'available' || m.status === 'rotating'
  ).length;
  const activeCategories = categories.filter((c) => !c.isArchived);
  const hasCustomFilter = scope !== 'auto' || Boolean(categoryFilter);

  return (
    <div
      className="page-content"
      style={{
        paddingBottom: 'calc(84px + env(safe-area-inset-bottom))',
        gap: 10,
      }}
    >
      {/* Compact Header */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <h1
          style={{
            margin: 0,
            fontSize: 20,
            fontWeight: 800,
            display: 'flex',
            alignItems: 'center',
            gap: 7,
          }}
        >
          <Sparkles size={19} color="var(--primary)" />
          {t('aiAssistant')}
        </h1>

        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <button
            type="button"
            className={`chip ${showFilters || hasCustomFilter ? 'active' : ''}`}
            style={{ padding: '5px 10px', fontSize: 11 }}
            onClick={() => setShowFilters((s) => !s)}
          >
            <Filter size={12} />
            <span>{categoryFilter || (scope === 'auto' ? 'Filter' : SCOPE_OPTIONS.find((o) => o.value === scope)?.label)}</span>
          </button>

          <button
            type="button"
            className={`chip ${showModels ? 'active' : ''}`}
            style={{ padding: '5px 10px', fontSize: 11 }}
            onClick={() => setShowModels((s) => !s)}
          >
            <Cpu size={12} />
            <span>
              {availableCount}/{models.length}
            </span>
          </button>

          {messages.length > 0 && (
            <button
              type="button"
              onClick={clearChat}
              aria-label="Clear chat"
              title="Clear chat"
              style={{
                width: 30,
                height: 30,
                borderRadius: 999,
                border: '1px solid var(--border)',
                background: 'var(--surface)',
                color: 'var(--text-secondary)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
              }}
            >
              <Trash2 size={13} />
            </button>
          )}
        </div>
      </div>

      {/* Gemini / Groq Provider Switcher */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: '1fr 1fr',
          gap: 4,
          padding: 3,
          background: 'var(--surface-muted)',
          borderRadius: 11,
        }}
      >
        {(['gemini', 'groq'] as AiProvider[]).map((p) => {
          const active = provider === p;
          return (
            <button
              key={p}
              type="button"
              onClick={() => setProvider(p)}
              disabled={sending}
              style={{
                padding: '6px 10px',
                borderRadius: 8,
                border: 'none',
                fontSize: 12,
                fontWeight: 700,
                cursor: sending ? 'not-allowed' : 'pointer',
                background: active ? 'var(--surface)' : 'transparent',
                color: active ? 'var(--primary)' : 'var(--text-secondary)',
                boxShadow: active ? 'var(--shadow-sm)' : 'none',
              }}
            >
              {p === 'gemini' ? 'Gemini' : 'Groq (Fast)'}
            </button>
          );
        })}
      </div>

      {/* Collapsible Filter Drawer */}
      {showFilters && (
        <div className="card" style={{ padding: 11, display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-secondary)' }}>
              Data Scope
            </span>
            {scope !== 'none' && (
              <select
                value={categoryFilter ?? ''}
                onChange={(e) => setCategoryFilter(e.target.value || null)}
                aria-label="Filter by category"
                style={{
                  border: '1px solid var(--border)',
                  borderRadius: 999,
                  padding: '4px 10px',
                  fontSize: 11,
                  fontWeight: 600,
                  background: categoryFilter ? 'var(--primary-soft)' : 'var(--bg)',
                  color: categoryFilter ? 'var(--primary)' : 'var(--text-secondary)',
                  outline: 'none',
                }}
              >
                <option value="">Category: Auto-detect</option>
                {activeCategories.map((c) => (
                  <option key={c.id} value={c.name}>
                    {c.name} ({c.type})
                  </option>
                ))}
              </select>
            )}
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {SCOPE_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                className={`chip ${scope === opt.value ? 'active' : ''}`}
                style={{ padding: '5px 10px', fontSize: 11 }}
                onClick={() => setScope(opt.value)}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Collapsible Model Availability Drawer */}
      {showModels && (
        <div className="card" style={{ padding: 12 }}>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              marginBottom: 8,
            }}
          >
            <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-secondary)' }}>
              {provider === 'groq' ? 'Groq Free-Tier Models' : 'Gemini Free-Tier Models'}
            </span>
            <button
              type="button"
              onClick={() => void loadModels(true)}
              disabled={modelsLoading}
              style={{
                border: 'none',
                background: 'var(--surface-muted)',
                borderRadius: 999,
                padding: '4px 9px',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 4,
                fontSize: 11,
                fontWeight: 600,
                color: 'var(--text-secondary)',
                cursor: 'pointer',
              }}
            >
              <RefreshCw size={11} />
              <span>{modelsLoading ? 'Checking...' : 'Refresh'}</span>
            </button>
          </div>

          {configured === false && (
            <div
              style={{
                marginBottom: 8,
                padding: '8px 10px',
                borderRadius: 10,
                background: 'var(--expense-soft)',
                color: 'var(--expense)',
                fontSize: 12,
                display: 'flex',
                alignItems: 'center',
                gap: 6,
              }}
            >
              <AlertCircle size={14} />
              <span>
                <code>{provider === 'groq' ? 'GROQ_API_KEY' : 'GEMINI_API_KEY'}</code> is not set on the backend server.
              </span>
            </div>
          )}

          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 240, overflowY: 'auto' }}>
            {models.map((m) => {
              const badge = getStatusBadgeStyle(m.status);
              const rpdLimit = m.rpdLimit || 1;
              const rpdLeft = m.rpdRemaining ?? Math.max(0, rpdLimit - m.rpdUsed);
              const quotaPct = Math.max(0, Math.min(100, Math.round((rpdLeft / rpdLimit) * 100)));
              const barColor =
                quotaPct <= 15 ? 'var(--expense)' : quotaPct <= 40 ? 'var(--amber)' : 'var(--income)';

              return (
                <div
                  key={m.id}
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 5,
                    padding: '8px 10px',
                    borderRadius: 10,
                    background: 'var(--bg)',
                    border: '1px solid var(--border)',
                    fontSize: 11,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                    <span
                      style={{
                        fontWeight: 700,
                        color: 'var(--text)',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {m.id}
                    </span>
                    <span
                      style={{
                        fontSize: 10,
                        fontWeight: 700,
                        padding: '2px 7px',
                        borderRadius: 999,
                        background: badge.bg,
                        color: badge.color,
                        flexShrink: 0,
                      }}
                    >
                      {m.status === 'cooldown' && m.cooldownSecondsRemaining > 0
                        ? `${badge.label} (${m.cooldownSecondsRemaining}s)`
                        : badge.label}
                    </span>
                  </div>

                  {/* Antigravity-style Quota Progress Bar */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <div
                      style={{
                        flex: 1,
                        height: 6,
                        borderRadius: 999,
                        background: 'var(--surface-muted)',
                        overflow: 'hidden',
                      }}
                    >
                      <div
                        style={{
                          width: `${quotaPct}%`,
                          height: '100%',
                          borderRadius: 999,
                          background: barColor,
                          transition: 'width 0.3s ease',
                        }}
                      />
                    </div>
                    <span style={{ fontSize: 10, fontWeight: 700, color: barColor, minWidth: 48, textAlign: 'right' }}>
                      {quotaPct}% left
                    </span>
                  </div>

                  <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 4, fontSize: 10, color: 'var(--text-muted)' }}>
                    <span>
                      Chats left: <strong style={{ color: 'var(--text-secondary)' }}>{rpdLeft.toLocaleString()}</strong> / {rpdLimit.toLocaleString()}
                      {m.tpmRemaining !== null && m.tpmRemaining !== undefined && m.tpmLimit
                        ? ` · TPM left: ${m.tpmRemaining.toLocaleString()}/${m.tpmLimit.toLocaleString()}`
                        : ` · RPM: ${m.rpmUsed}/${m.rpmLimit}`}
                    </span>
                    <span>{(m.tokensToday || 0).toLocaleString()} tok today</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Main Chat Feed */}
      <div
        style={{
          flex: 1,
          display: 'flex',
          flexDirection: 'column',
          gap: 12,
          minHeight: 300,
          padding: '4px 0',
        }}
      >
        {messages.length === 0 && !sending ? (
          <div
            className="card"
            style={{
              margin: 'auto 0',
              textAlign: 'center',
              padding: '28px 16px',
            }}
          >
            <div
              style={{
                width: 48,
                height: 48,
                borderRadius: 16,
                background: 'var(--primary-soft)',
                color: 'var(--primary)',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                marginBottom: 12,
              }}
            >
              <Bot size={24} />
            </div>
            <div style={{ fontSize: 16, fontWeight: 800 }}>Ask about your expenses</div>
            <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 5, marginBottom: 16, lineHeight: 1.45 }}>
              Smart filtering sends only relevant data for fast replies. You can switch tabs while AI answers in the background.
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 7, justifyContent: 'center' }}>
              {STARTER_PROMPTS.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  className="chip"
                  style={{ fontSize: 12, padding: '7px 12px' }}
                  onClick={() => void handleSend(prompt)}
                >
                  {prompt}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <>
            {messages.map((msg, idx) => {
              const isUser = msg.role === 'user';
              return (
                <div
                  key={idx}
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: isUser ? 'flex-end' : 'flex-start',
                    gap: 4,
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'flex-start',
                      gap: 8,
                      maxWidth: isUser ? '84%' : '92%',
                      flexDirection: isUser ? 'row-reverse' : 'row',
                    }}
                  >
                    {!isUser && (
                      <div
                        style={{
                          width: 26,
                          height: 26,
                          borderRadius: 999,
                          background: 'var(--primary-soft)',
                          color: 'var(--primary)',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          flexShrink: 0,
                          marginTop: 2,
                        }}
                      >
                        <Bot size={14} />
                      </div>
                    )}

                    <div
                      style={{
                        padding: '10px 14px',
                        borderRadius: isUser ? '18px 18px 4px 18px' : '4px 18px 18px 18px',
                        background: isUser ? 'var(--primary)' : 'var(--surface)',
                        color: isUser ? '#ffffff' : 'var(--text)',
                        border: isUser ? 'none' : '1px solid var(--border)',
                        boxShadow: 'var(--shadow-sm)',
                        fontSize: 13.5,
                        lineHeight: 1.5,
                        wordBreak: 'break-word',
                      }}
                    >
                      {isUser ? msg.content : <FormattedMessage text={msg.content} />}
                    </div>
                  </div>

                  {!isUser && (msg.modelUsed || msg.contextSummary) && (
                    <div
                      style={{
                        display: 'flex',
                        flexWrap: 'wrap',
                        alignItems: 'center',
                        gap: 6,
                        fontSize: 10,
                        fontWeight: 600,
                        color: 'var(--text-muted)',
                        paddingLeft: 34,
                      }}
                    >
                      {msg.modelUsed && (
                        <span>
                          {msg.provider ? `${msg.provider} · ` : ''}
                          {msg.modelUsed}
                        </span>
                      )}
                      {msg.contextSummary && (
                        <span
                          style={{
                            padding: '1px 7px',
                            borderRadius: 999,
                            background: 'var(--surface-muted)',
                            color: 'var(--text-secondary)',
                          }}
                        >
                          {msg.contextSummary}
                        </span>
                      )}
                    </div>
                  )}
                </div>
              );
            })}

            {/* AI is writing animation */}
            {sending && (
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8 }}>
                <div
                  style={{
                    width: 26,
                    height: 26,
                    borderRadius: 999,
                    background: 'var(--primary-soft)',
                    color: 'var(--primary)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                    marginTop: 2,
                  }}
                >
                  <Bot size={14} />
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                  <div className="ai-typing-bubble" role="status" aria-live="polite">
                    <div className="ai-typing-dots" aria-hidden="true">
                      <span />
                      <span />
                      <span />
                    </div>
                    <span>{t('aiWriting')}</span>
                  </div>
                  <span style={{ fontSize: 10, color: 'var(--text-muted)', paddingLeft: 4 }}>
                    Working in background — safe to switch tabs
                  </span>
                </div>
              </div>
            )}

            {/* Interactive Follow-up Chips */}
            {!sending && messages.length > 0 && messages[messages.length - 1].role === 'assistant' && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, paddingLeft: 34, paddingTop: 2 }}>
                {FOLLOWUP_PROMPTS.map((q) => (
                  <button
                    key={q}
                    type="button"
                    className="chip"
                    style={{ fontSize: 11, padding: '5px 10px' }}
                    onClick={() => void handleSend(q)}
                  >
                    {q}
                  </button>
                ))}
              </div>
            )}
          </>
        )}

        {error && (
          <div
            style={{
              padding: '9px 12px',
              borderRadius: 12,
              background: 'var(--expense-soft)',
              color: 'var(--expense)',
              fontSize: 12,
              fontWeight: 500,
            }}
          >
            {error}
          </div>
        )}

        <div ref={bottomRef} />
      </div>

      {/* Chat Input Bar */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void handleSend();
        }}
        style={{
          display: 'flex',
          gap: 8,
          alignItems: 'center',
          paddingTop: 4,
        }}
      >
        <input
          type="text"
          className="input-field"
          placeholder={
            sending
              ? 'AI is answering in background...'
              : categoryFilter
                ? `Ask about ${categoryFilter}...`
                : 'Ask e.g. "How much for fuel this month?"'
          }
          value={input}
          onChange={(e) => setInput(e.target.value)}
          disabled={sending}
          style={{
            flex: 1,
            background: 'var(--surface)',
            borderRadius: 999,
            padding: '11px 16px',
          }}
        />
        <button
          type="submit"
          className="btn btn-primary"
          disabled={sending || !input.trim()}
          aria-label="Send message"
          style={{
            width: 42,
            height: 42,
            padding: 0,
            borderRadius: 999,
            flexShrink: 0,
          }}
        >
          <Send size={16} />
        </button>
      </form>
    </div>
  );
}
