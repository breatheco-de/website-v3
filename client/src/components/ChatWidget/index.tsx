import { useState, useEffect, useRef, useCallback, type ReactNode } from "react";
import { CheckCircle2, Circle, Loader2, MessageCircle, RefreshCw, X } from "lucide-react";
import { useLocation } from "wouter";
import { ChatPanel } from "@/components/ChatPanel";
import { isStaffSession } from "@/lib/tracking";
import { getSessionHeaders } from "@/lib/sessionHeaders";
import { getDebugToken } from "@/hooks/useDebugAuth";

interface ChatConfig {
  enabled: boolean;
  page_patterns: string[];
  content_types: string[];
  agent_name: string | null;
  agent_icon: string | null;
}

interface Message {
  id?: string;
  role: "user" | "assistant";
  content: string;
  question_tag?: string | null;
}

type ChatSetupStep = {
  id: string;
  kind: "blocker" | "soft";
  done: boolean;
  label: string;
  detail: string;
  href: string;
};

type ChatSetupStatus = {
  ready: boolean;
  can_chat: boolean;
  steps: ChatSetupStep[];
};

type SetupFetchState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "ok"; data: ChatSetupStatus }
  | { status: "forbidden" }
  | { status: "error"; message?: string };

function detectContentFromUrl(pathname: string): { contentType: string | null; contentSlug: string | null; locale: string } {
  const programEnMatch = pathname.match(/^\/en\/career-programs\/([^/?#]+)/);
  if (programEnMatch) return { contentType: "program", contentSlug: programEnMatch[1], locale: "en" };

  const programEsMatch = pathname.match(/^\/es\/programas-de-carrera\/([^/?#]+)/);
  if (programEsMatch) return { contentType: "program", contentSlug: programEsMatch[1], locale: "es" };

  const locationEnMatch = pathname.match(/^\/en\/location\/([^/?#]+)/);
  if (locationEnMatch) return { contentType: "location", contentSlug: locationEnMatch[1], locale: "en" };

  const locationEsMatch = pathname.match(/^\/es\/ubicacion\/([^/?#]+)/);
  if (locationEsMatch) return { contentType: "location", contentSlug: locationEsMatch[1], locale: "es" };

  const localeMatch = pathname.match(/^\/(en|es)\//);
  const locale = localeMatch?.[1] || "en";

  const pageSlugMatch = pathname.match(/^\/(en|es)\/([^/?#]+(?:\/[^/?#]+)*)/);
  if (pageSlugMatch) {
    return { contentType: "page", contentSlug: pageSlugMatch[2], locale };
  }

  return { contentType: null, contentSlug: null, locale };
}

function staffAuthHeaders(): Record<string, string> {
  const headers = { ...getSessionHeaders() };
  const token = getDebugToken();
  if (token && !headers.Authorization) {
    headers.Authorization = `Token ${token}`;
  }
  return headers;
}

function looksLikeProviderAuthFailure(
  status: number,
  errorText: string,
  code?: unknown,
): boolean {
  if (code === "llm_unavailable") return true;
  if (status === 401 || status === 403) return true;
  return /api key|openrouter|not configured|unauthorized|invalid.*key|llm/i.test(errorText);
}

function ChatSetupChecklist({
  data,
}: {
  data: ChatSetupStatus;
}) {
  const blockersOpen = data.steps.some((s) => s.kind === "blocker" && !s.done);
  return (
    <div className="text-left text-xs space-y-3 py-2" data-testid="chat-setup-checklist">
      <div className="space-y-1">
        <p className="font-medium text-sm text-foreground">Chat is not fully set up yet</p>
        <p className="text-muted-foreground leading-relaxed">
          {blockersOpen
            ? "Finish the required steps below before visitors (or you) can get replies."
            : "You can test chat now. Remaining steps improve answers but are not required to send."}
        </p>
      </div>
      <ul className="space-y-2">
        {data.steps.map((step) => (
          <li key={step.id} className="flex gap-2 items-start" data-testid={`chat-setup-step-${step.id}`}>
            {step.done ? (
              <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5 text-chart-3" aria-hidden="true" />
            ) : (
              <Circle className="h-4 w-4 shrink-0 mt-0.5 text-muted-foreground" aria-hidden="true" />
            )}
            <div className="min-w-0 space-y-0.5">
              <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                <span className={step.done ? "text-muted-foreground" : "text-foreground font-medium"}>
                  {step.label}
                </span>
                {step.kind === "blocker" && !step.done && (
                  <span className="text-[10px] uppercase tracking-wide text-destructive">Required</span>
                )}
              </div>
              <p className="text-muted-foreground leading-relaxed">{step.detail}</p>
              {!step.done && (
                <a
                  href={step.href}
                  className="inline-block text-primary underline-offset-2 hover:underline"
                  data-testid={`link-chat-setup-${step.id}`}
                >
                  Open settings
                </a>
              )}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function ChatWidget() {
  const [pathname] = useLocation();
  const [config, setConfig] = useState<ChatConfig | null>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [isStarting, setIsStarting] = useState(false);
  const [setupState, setSetupState] = useState<SetupFetchState>({ status: "idle" });
  const [setupRetryKey, setSetupRetryKey] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const startingRef = useRef(false);
  const staff = isStaffSession();

  useEffect(() => {
    fetch("/api/chat/config")
      .then(r => r.json())
      .then(setConfig)
      .catch(() => setConfig({ enabled: false, page_patterns: [], content_types: [], agent_name: null, agent_icon: null }));
  }, []);

  useEffect(() => {
    if (!staff) {
      setSetupState({ status: "idle" });
      return;
    }
    let cancelled = false;
    setSetupState({ status: "loading" });
    fetch("/api/admin/ai/chat-setup", { headers: staffAuthHeaders() })
      .then(async (res) => {
        if (cancelled) return;
        if (res.status === 401 || res.status === 403) {
          setSetupState({ status: "forbidden" });
          return;
        }
        if (!res.ok) {
          setSetupState({ status: "error", message: `Couldn’t load the setup checklist (${res.status}).` });
          return;
        }
        const data = (await res.json()) as ChatSetupStatus;
        setSetupState({ status: "ok", data });
      })
      .catch(() => {
        if (!cancelled) {
          setSetupState({ status: "error", message: "Couldn’t load the setup checklist. Check the network and try again." });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [staff, setupRetryKey]);

  const shouldShow = () => {
    if (!config?.enabled) return false;
    if (pathname.startsWith("/private/")) return false;

    const hasPatterns = config.page_patterns && config.page_patterns.length > 0;
    const hasContentTypes = config.content_types && config.content_types.length > 0;

    if (!hasPatterns && !hasContentTypes) return true;

    let matchesPattern = false;
    if (hasPatterns) {
      matchesPattern = config.page_patterns.some(pattern => {
        try {
          return new RegExp(pattern).test(pathname);
        } catch {
          return false;
        }
      });
    }

    let matchesContentType = false;
    if (hasContentTypes) {
      const { contentType } = detectContentFromUrl(pathname);
      if (contentType) {
        matchesContentType = config.content_types.includes(contentType);
      }
    }

    return matchesPattern || matchesContentType;
  };

  const canChat = !staff || (setupState.status === "ok" && setupState.data.can_chat);

  const startConversation = useCallback(async (): Promise<string | null> => {
    if (conversationId) return conversationId;
    if (startingRef.current) return null;
    startingRef.current = true;
    setIsStarting(true);

    const { contentType, contentSlug, locale } = detectContentFromUrl(pathname);

    try {
      const res = await fetch("/api/chat/start", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          page_url: pathname,
          content_type: contentType,
          content_slug: contentSlug,
          locale,
        }),
      });
      const data = await res.json();
      const id = typeof data.conversation_id === "string" ? data.conversation_id : null;
      if (id) setConversationId(id);
      return id;
    } catch (err) {
      console.error("Failed to start conversation:", err);
      return null;
    } finally {
      startingRef.current = false;
      setIsStarting(false);
    }
  }, [conversationId, pathname]);

  useEffect(() => {
    if (!isOpen || conversationId || !canChat) return;
    void startConversation();
  }, [isOpen, conversationId, canChat, startConversation]);

  const handleOpen = () => {
    setIsOpen(true);
    if (!staff && !conversationId) {
      void startConversation();
    }
    setTimeout(() => inputRef.current?.focus(), 100);
  };

  const sendMessage = async () => {
    const trimmed = input.trim();
    if (!trimmed || isLoading || !canChat) return;

    let activeConversationId = conversationId;
    if (!activeConversationId) {
      activeConversationId = await startConversation();
      if (!activeConversationId) return;
    }

    const userMsg: Message = { role: "user", content: trimmed };
    setMessages(prev => [...prev, userMsg]);
    setInput("");
    setIsLoading(true);

    const { contentType, contentSlug, locale } = detectContentFromUrl(pathname);

    try {
      const res = await fetch("/api/chat/message", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          conversation_id: activeConversationId,
          message: trimmed,
          content_type: contentType,
          content_slug: contentSlug,
          locale,
        }),
      });
      const data = await res.json().catch(() => ({} as Record<string, unknown>));
      if (!res.ok) {
        const errText = typeof data.error === "string" ? data.error : "Failed to process message";
        let content = "Sorry, something went wrong. Please try again.";
        if (staff && looksLikeProviderAuthFailure(res.status, errText, data.code)) {
          content +=
            "\n\nStaff note: the LLM provider key may be missing or invalid. Check [AI settings](/private/settings/ai/llms).";
        }
        setMessages(prev => [...prev, { role: "assistant", content }]);
        return;
      }
      const assistantMsg: Message = {
        id: typeof data.id === "string" ? data.id : undefined,
        role: "assistant",
        content: typeof data.content === "string" ? data.content : "",
        question_tag: typeof data.question_tag === "string" ? data.question_tag : null,
      };
      setMessages(prev => [...prev, assistantMsg]);
    } catch (err) {
      console.error("Failed to send message:", err);
      let content = "Sorry, something went wrong. Please try again.";
      if (staff) {
        content +=
          "\n\nStaff note: if this keeps failing, check the LLM API key in [AI settings](/private/settings/ai/llms).";
      }
      setMessages(prev => [...prev, { role: "assistant", content }]);
    } finally {
      setIsLoading(false);
    }
  };

  const staffEmptyState = (): ReactNode | undefined => {
    if (!staff || messages.length > 0) return undefined;

    if (setupState.status === "loading" || setupState.status === "idle") {
      return (
        <div className="text-center text-muted-foreground text-sm py-8 space-y-2" data-testid="chat-setup-loading">
          <Loader2 className="h-5 w-5 animate-spin mx-auto" aria-hidden="true" />
          <p className="font-medium text-foreground">Checking chat setup…</p>
          <p className="text-xs">Replies stay off until we know the required steps are done.</p>
        </div>
      );
    }

    if (setupState.status === "forbidden") {
      return (
        <div className="text-left text-sm py-6 space-y-2" data-testid="chat-setup-forbidden">
          <p className="font-medium text-foreground">Can’t read chat setup</p>
          <p className="text-xs text-muted-foreground leading-relaxed">
            This account doesn’t have permission to view AI setup. Ask someone with user-admin access, or check
            Security → Roles.
          </p>
          <a
            href="/private/security"
            className="inline-block text-xs text-primary underline-offset-2 hover:underline"
            data-testid="link-chat-setup-security"
          >
            Open Security
          </a>
        </div>
      );
    }

    if (setupState.status === "error") {
      return (
        <div className="text-left text-sm py-6 space-y-3" data-testid="chat-setup-error">
          <div className="space-y-1">
            <p className="font-medium text-foreground">Couldn’t load the setup checklist</p>
            <p className="text-xs text-muted-foreground leading-relaxed">
              {setupState.message || "Something went wrong while checking configuration."}
            </p>
          </div>
          <button
            type="button"
            className="inline-flex items-center gap-1.5 text-xs text-primary underline-offset-2 hover:underline"
            onClick={() => setSetupRetryKey((k) => k + 1)}
            data-testid="button-chat-setup-retry"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Retry
          </button>
        </div>
      );
    }

    if (setupState.status === "ok" && !setupState.data.ready) {
      return <ChatSetupChecklist data={setupState.data} />;
    }

    return undefined;
  };

  const inputDisabled =
    isStarting ||
    (staff
      ? !canChat || !conversationId
      : !conversationId);

  if (!shouldShow()) return null;

  return (
    <>
      {isOpen && (
        <div
          className="fixed right-4 w-[380px] max-w-[calc(100vw-2rem)] bg-background border border-border rounded-md shadow-lg flex flex-col overflow-hidden"
          style={{ height: "500px", bottom: "80px", zIndex: 9998 }}
          data-testid="chat-widget-panel"
        >
          <ChatPanel
            messages={messages}
            isLoading={isLoading}
            input={input}
            onInputChange={setInput}
            onSend={sendMessage}
            agentName={config?.agent_name}
            agentIcon={config?.agent_icon}
            onClose={() => setIsOpen(false)}
            inputRef={inputRef}
            inputDisabled={inputDisabled}
            emptyState={staffEmptyState()}
            className="flex-1"
          />
        </div>
      )}

      <button
        onClick={isOpen ? () => setIsOpen(false) : handleOpen}
        className="fixed bottom-4 right-4 p-3 rounded-full bg-primary text-primary-foreground shadow-lg transition-transform hover:scale-105"
        style={{ zIndex: 9999 }}
        aria-label={isOpen ? "Close chat" : "Open chat"}
        aria-expanded={isOpen}
        data-testid="button-chat-bubble"
      >
        {isOpen ? (
          <X className="h-6 w-6" aria-hidden="true" />
        ) : (
          <MessageCircle className="h-6 w-6" aria-hidden="true" />
        )}
      </button>
    </>
  );
}
