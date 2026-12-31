"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Bot, LoaderCircle, Send, Sparkles } from "lucide-react";
import type { AssistantMessage, AssistantResponse, AssistantWorkflowFocus } from "@/types/ai";
import type { EngineeringProject } from "@/types/project";
import { buildAssistantContext } from "@/lib/projects/workflow";
import { postJson } from "@/lib/utils/client-api";
import { createId, nowIso } from "@/lib/utils/id";
import { cn } from "@/lib/utils/format";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { inputClasses } from "@/components/ui/form";

export interface AssistantPanelProps {
  project: EngineeringProject;
  messages: AssistantMessage[];
  onMessagesChange: (messages: AssistantMessage[]) => void | Promise<void>;
  suggestions?: string[];
  /** Stage, next action, and blockers currently in view; sent with the real project context. */
  workflowFocus?: AssistantWorkflowFocus | null;
  className?: string;
}

function AssistantAvatar() {
  return (
    <span
      className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-accent/30 bg-accent/10 text-accent shadow-[0_1px_0_0_rgb(255_255_255/0.04)_inset]"
      aria-hidden
    >
      <Bot className="h-4 w-4" />
    </span>
  );
}

export function AssistantPanel({
  project,
  messages,
  onMessagesChange,
  suggestions = [],
  workflowFocus = null,
  className,
}: AssistantPanelProps) {
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);
  const inputId = useId();

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "nearest" });
  }, [messages.length, loading]);

  async function handleSend(rawText: string) {
    const content = rawText.trim();
    if (!content || loading) return;

    const userMessage: AssistantMessage = {
      id: createId("msg"),
      role: "user",
      content,
      createdAt: nowIso(),
    };
    const history = messages.slice(-12).map(({ role, content: text }) => ({ role, content: text }));

    setInput("");
    setError(null);
    setLoading(true);

    try {
      const data = await postJson<{ reply: AssistantResponse }>("/api/ai/engineering-assistant", {
        message: content,
        history,
        projectContext: {
          ...buildAssistantContext(project),
          ...(workflowFocus ? { workflowFocus } : {}),
        },
      });

      const assistantMessage: AssistantMessage = {
        id: createId("msg"),
        role: "assistant",
        content: data.reply.answer,
        createdAt: nowIso(),
        keyPoints: data.reply.keyPoints,
        followUpQuestions: data.reply.followUpQuestions,
        safetyNotes: data.reply.safetyNotes,
      };

      await onMessagesChange([...messages, userMessage, assistantMessage]);
      setLoading(false);
    } catch (caught) {
      setLoading(false);
      setInput(content);
      setError(
        caught instanceof Error && caught.message
          ? caught.message
          : "The assistant could not answer. Please try again.",
      );
    }
  }

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void handleSend(input);
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      void handleSend(input);
    }
  }

  return (
    <div className={cn("flex min-h-0 flex-col", className)}>
      <div
        className="scrollbar-subtle min-h-0 flex-1 space-y-4 overflow-y-auto pb-2 pr-1"
        aria-live="polite"
        aria-label="Assistant conversation"
      >
        {messages.length === 0 && !loading ? (
          <div className="relative overflow-hidden rounded-xl border border-dashed border-line bg-surface-subtle/60 p-4">
            <div className="bg-dots pointer-events-none absolute inset-0 opacity-30 [mask-image:radial-gradient(ellipse_at_top_left,black,transparent_70%)]" aria-hidden />
            <div className="relative">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-accent/25 bg-accent/10 text-accent">
                <Sparkles className="h-4 w-4" aria-hidden />
              </span>
              <p className="mt-3 text-sm font-semibold text-ink">Ask about this project</p>
              <p className="mt-1 max-w-lg text-xs leading-relaxed text-ink-muted">
                The assistant can see your idea, engineering analysis, subsystems, components,
                constraints, selected alternatives, stages, and the deterministic feasibility report.
              </p>
              {suggestions.length > 0 ? (
                <div className="mt-3.5 flex flex-wrap gap-1.5">
                  {suggestions.map((question) => (
                    <button
                      key={question}
                      type="button"
                      disabled={loading}
                      onClick={() => void handleSend(question)}
                      className="rounded-lg border border-line bg-surface px-2.5 py-1.5 text-left text-xs leading-snug text-ink-muted transition-colors hover:border-accent/40 hover:text-ink disabled:opacity-50"
                    >
                      {question}
                    </button>
                  ))}
                </div>
              ) : null}
            </div>
          </div>
        ) : null}

        {messages.map((message) =>
          message.role === "user" ? (
            <div key={message.id} className="flex justify-end">
              <p className="max-w-[88%] whitespace-pre-wrap break-words rounded-xl rounded-br-sm border border-accent/30 bg-accent/[0.09] px-3.5 py-2.5 text-sm leading-relaxed text-ink">
                {message.content}
              </p>
            </div>
          ) : (
            <div key={message.id} className="flex items-start gap-2.5">
              <AssistantAvatar />
              <div className="min-w-0 flex-1 space-y-2.5">
                <div className="rounded-xl rounded-tl-sm border border-line bg-surface-raised/55 px-3.5 py-3 shadow-[0_1px_0_0_rgb(255_255_255/0.025)_inset]">
                  <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-ink">
                    {message.content}
                  </p>
                </div>

                {message.keyPoints && message.keyPoints.length > 0 ? (
                  <div className="px-1">
                    <p className="font-mono text-[10px] font-medium uppercase tracking-[0.1em] text-ink-faint">
                      Key points
                    </p>
                    <ul className="mt-1.5 space-y-1.5">
                      {message.keyPoints.map((point) => (
                        <li key={point} className="flex gap-2 text-xs leading-relaxed text-ink-muted">
                          <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-accent" aria-hidden />
                          <span>{point}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}

                {message.safetyNotes && message.safetyNotes.length > 0 ? (
                  <Alert tone="warn" title="Safety notes">
                    <ul className="space-y-1">
                      {message.safetyNotes.map((note) => (
                        <li key={note}>{note}</li>
                      ))}
                    </ul>
                  </Alert>
                ) : null}

                {message.followUpQuestions && message.followUpQuestions.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5">
                    {message.followUpQuestions.map((question) => (
                      <button
                        key={question}
                        type="button"
                        disabled={loading}
                        onClick={() => void handleSend(question)}
                        className="rounded-lg border border-line bg-surface px-2.5 py-1.5 text-left text-xs leading-snug text-ink-muted transition-colors hover:border-accent/40 hover:text-ink disabled:opacity-50"
                      >
                        {question}
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>
            </div>
          ),
        )}

        {loading ? (
          <div className="flex items-start gap-2.5" role="status">
            <AssistantAvatar />
            <div className="flex items-center gap-2 rounded-xl rounded-tl-sm border border-line bg-surface-raised/55 px-3.5 py-2.5 text-sm text-ink-muted">
              <LoaderCircle className="h-3.5 w-3.5 animate-spin text-accent" aria-hidden />
              Thinking through your project…
            </div>
          </div>
        ) : null}
        <div ref={endRef} />
      </div>

      {error ? (
        <Alert tone="danger" className="mt-2" role="alert">
          {error}
        </Alert>
      ) : null}

      <form onSubmit={handleSubmit} className="mt-3 border-t border-line pt-3">
        <label htmlFor={inputId} className="sr-only">
          Ask the assistant
        </label>
        <div className="rounded-lg border border-line bg-surface-subtle p-1.5 transition-[border-color,box-shadow] focus-within:border-accent/55 focus-within:ring-2 focus-within:ring-accent/15">
          <textarea
            id={inputId}
            rows={2}
            value={input}
            onChange={(event) => setInput(event.target.value)}
            onKeyDown={handleKeyDown}
            maxLength={2000}
            disabled={loading}
            placeholder="Ask about a component, a stage, or a trade-off…"
            className={cn(inputClasses, "min-h-[60px] resize-none border-0 bg-transparent px-2 py-1.5 shadow-none focus:bg-transparent focus:ring-0")}
            aria-describedby={`${inputId}-hint`}
          />
        </div>
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
          <p id={`${inputId}-hint`} className="text-[11px] leading-relaxed text-ink-faint">
            AI answers can be wrong. Verify part specs and safety.
          </p>
          <Button type="submit" size="sm" loading={loading} disabled={!input.trim()}>
            {loading ? null : <Send className="h-3.5 w-3.5" aria-hidden />}
            Send
          </Button>
        </div>
      </form>
    </div>
  );
}
