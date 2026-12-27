import { useState } from "react";
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { AssistantPanel } from "@/components/assistant/assistant-panel";
import type { AssistantMessage } from "@/types/ai";
import { makeProject, validAssistantResponse } from "./fixtures";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function PanelHarness({
  onMessagesChange,
}: {
  onMessagesChange: (messages: AssistantMessage[]) => void;
}) {
  const [messages, setMessages] = useState<AssistantMessage[]>([]);
  return (
    <AssistantPanel
      project={makeProject()}
      messages={messages}
      onMessagesChange={async (next) => {
        onMessagesChange(next);
        setMessages(next);
      }}
      suggestions={["Why do I need the sensor?"]}
    />
  );
}

describe("AssistantPanel", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("sends project context and renders the structured reply", async () => {
    const fetchMock = vi.fn(async () => jsonResponse({ reply: validAssistantResponse }));
    vi.stubGlobal("fetch", fetchMock);
    const onMessagesChange = vi.fn();

    const user = userEvent.setup();
    render(<PanelHarness onMessagesChange={onMessagesChange} />);

    await user.type(
      screen.getByLabelText("Ask the assistant"),
      "Why do I need an ultrasonic sensor?",
    );
    await user.click(screen.getByRole("button", { name: /Send/i }));

    await waitFor(() => expect(onMessagesChange).toHaveBeenCalledTimes(1));

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("/api/ai/engineering-assistant");
    expect(init.method).toBe("POST");
    const body = JSON.parse(String(init.body)) as {
      message: string;
      history: unknown[];
      projectContext: {
        title: string;
        components: unknown[];
        feasibility: { overallStatus: string } | null;
        feasibilityInput: { components: unknown[] };
      };
    };
    expect(body.message).toBe("Why do I need an ultrasonic sensor?");
    expect(body.history).toEqual([]);
    expect(body.projectContext.title).toBe(makeProject().title);
    expect(body.projectContext.components.length).toBe(3);
    expect(body.projectContext.feasibilityInput.components.length).toBe(3);
    expect(body.projectContext.feasibility?.overallStatus).toBe(
      makeProject().feasibility?.overallAssessment.status,
    );

    const messages = onMessagesChange.mock.calls[0][0] as AssistantMessage[];
    expect(messages).toHaveLength(2);
    expect(messages[0]).toMatchObject({
      role: "user",
      content: "Why do I need an ultrasonic sensor?",
    });
    expect(messages[1]).toMatchObject({
      role: "assistant",
      content: validAssistantResponse.answer,
      keyPoints: validAssistantResponse.keyPoints,
      followUpQuestions: validAssistantResponse.followUpQuestions,
      safetyNotes: validAssistantResponse.safetyNotes,
    });

    // The reply, key points, safety notes, and follow-ups are shown to the student.
    expect(await screen.findByText(validAssistantResponse.answer)).toBeInTheDocument();
    expect(screen.getByText(validAssistantResponse.keyPoints[0])).toBeInTheDocument();
    expect(screen.getByText(validAssistantResponse.safetyNotes[0])).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: validAssistantResponse.followUpQuestions[0] }),
    ).toBeInTheDocument();
  });

  it("shows a user-safe error and restores the question when the request fails", async () => {
    const fetchMock = vi.fn(async () =>
      jsonResponse(
        {
          error: {
            code: "AI_NOT_CONFIGURED",
            message: "AI features are not configured. Set GEMINI_API_KEY in .env.local and restart the server.",
          },
        },
        503,
      ),
    );
    vi.stubGlobal("fetch", fetchMock);
    const onMessagesChange = vi.fn();

    const user = userEvent.setup();
    render(<PanelHarness onMessagesChange={onMessagesChange} />);

    await user.type(screen.getByLabelText("Ask the assistant"), "What should I build first?");
    await user.click(screen.getByRole("button", { name: /Send/i }));

    expect(
      await screen.findByText(
        "AI features are not configured. Set GEMINI_API_KEY in .env.local and restart the server.",
      ),
    ).toBeInTheDocument();
    expect(onMessagesChange).not.toHaveBeenCalled();
    expect(screen.getByLabelText("Ask the assistant")).toHaveValue("What should I build first?");
  });
});
