import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { PortalProvider } from "@gorhom/portal";
import type { AgentMetric } from "@getpaseo/protocol/agent-types";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { page } from "vitest/browser";
import { FloatingPanelPortalHost } from "@/components/ui/floating-panel-portal";
import { AssistantSelectionCopySurface } from "@/assistant-selection-copy/surface";
import { i18n } from "@/i18n/i18next";
import type { TurnTiming } from "@/timeline/turn-time";
import type { StreamItem } from "@/types/stream";
import { createNativeStreamStrategy } from "./strategy-native";
import { CompletedTurnFooterRow } from "./turn-footer";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

// A Sunday, so a turn that ended on Friday shows a weekday timestamp.
const NOW = new Date(2026, 10, 8, 5, 0);
const FRIDAY_NIGHT = new Date(2026, 10, 6, 23, 11);

let root: Root;
let host: HTMLDivElement;

beforeEach(() => {
  vi.stubGlobal("React", React);
  vi.useFakeTimers({ toFake: ["Date"], now: NOW });
  host = document.createElement("div");
  host.style.width = "880px";
  document.body.appendChild(host);
  root = createRoot(host);
});

afterEach(async () => {
  act(() => root.unmount());
  host.remove();
  vi.useRealTimers();
  await i18n.changeLanguage("en");
  vi.unstubAllGlobals();
});

const reply: StreamItem = {
  kind: "assistant_message",
  id: "reply",
  text: "Done.",
  timestamp: FRIDAY_NIGHT,
};

function renderCompletedFooter(timing: TurnTiming): void {
  act(() =>
    root.render(
      <CompletedTurnFooterRow
        strategy={createNativeStreamStrategy()}
        items={[reply]}
        timing={timing}
        startIndex={0}
        supportsTimelineCursor={false}
      />,
    ),
  );
}

/** How many painted lines each footer label takes. */
function paintedLinesByLabel(element: HTMLElement): Record<string, number> {
  const lines: Record<string, number> = {};
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const text = walker.currentNode.textContent ?? "";
    if (!text.trim()) continue;
    const range = document.createRange();
    range.selectNodeContents(walker.currentNode);
    lines[text] = new Set(Array.from(range.getClientRects(), (rect) => Math.round(rect.top))).size;
  }
  return lines;
}

// The footer shows the duration and swaps to the end timestamp on hover or tap. Neither label
// may be sized by the other: a timestamp with more characters can still paint narrower.
it.each([
  {
    language: "en",
    timing: { completedAt: FRIDAY_NIGHT, durationMs: 26_000 },
    duration: "Worked for 26s",
  },
  // CJK glyphs make the shorter string paint wider in every font.
  {
    language: "ja",
    timing: { completedAt: FRIDAY_NIGHT, durationMs: 59 * 60_000 + 58_000 },
    duration: "作業時間 59m 58s",
  },
])("keeps both timing labels on one line when the chat has room ($language)", async (input) => {
  await i18n.changeLanguage(input.language);

  renderCompletedFooter(input.timing);

  expect(paintedLinesByLabel(host)).toEqual({
    [input.duration]: 1,
    "Friday 11:11 PM": 1,
  });
});

const COMPLETED_TIMING: TurnTiming = { completedAt: FRIDAY_NIGHT, durationMs: 26_000 };

describe("turn stats", () => {
  const metrics: AgentMetric[] = [
    { label: "Model", value: "opus" },
    { label: "Cost", value: "$0.42", tone: "warning" },
  ];

  function renderFooterWithMetrics(turnMetrics?: AgentMetric[]): void {
    act(() =>
      root.render(
        <PortalProvider>
          <CompletedTurnFooterRow
            strategy={createNativeStreamStrategy()}
            items={[reply]}
            timing={COMPLETED_TIMING}
            startIndex={0}
            supportsTimelineCursor={false}
            turnMetrics={turnMetrics}
          />
          <FloatingPanelPortalHost />
        </PortalProvider>,
      ),
    );
  }

  it("has no trigger when the provider reported nothing for the turn", () => {
    renderFooterWithMetrics(undefined);

    expect(page.getByRole("button", { name: "Turn stats" }).elements()).toHaveLength(0);
  });

  it("shows the turn's metrics while the pointer is on the trigger", async () => {
    renderFooterWithMetrics(metrics);

    await page.getByRole("button", { name: "Turn stats" }).hover();

    const card = page.getByRole("dialog", { name: "Turn stats" });
    await expect.element(card).toBeVisible();
    await expect.element(card.getByText("Model")).toBeVisible();
    await expect.element(card.getByText("opus")).toBeVisible();
    await expect.element(card.getByText("$0.42")).toBeVisible();
  });

  it("keeps the footer's height when the trigger appears", () => {
    renderFooterWithMetrics(undefined);
    const without = host.getBoundingClientRect().height;

    renderFooterWithMetrics(metrics);

    expect(host.getBoundingClientRect().height).toBe(without);
  });
});

const projectedReply: StreamItem = {
  kind: "plugin",
  id: "genui/reply/1",
  source: {
    kind: "assistant_message",
    id: "reply",
    messageId: "provider-reply-1",
    text: 'Done.\n\n```ui\nCard("Summary", [])\n```',
    timelineCursor: { epoch: "e1", seq: 5, anchorSeq: 5 },
    timestamp: FRIDAY_NIGHT,
  },
  timelineCursor: { epoch: "e1", seq: 5, anchorSeq: 5 },
  timestamp: FRIDAY_NIGHT,
  pluginId: "genui",
  pluginItemId: "reply/1",
  itemKind: "genui-block",
  version: 1,
  data: {},
};

it("renders copy, fork, and duration for a plugin-projected assistant reply", () => {
  const onFork = vi.fn();

  act(() =>
    root.render(
      <CompletedTurnFooterRow
        strategy={createNativeStreamStrategy()}
        items={[projectedReply]}
        timing={COMPLETED_TIMING}
        startIndex={0}
        supportsTimelineCursor={true}
        onForkAssistantTurn={onFork}
      />,
    ),
  );

  expect(host.querySelector('[aria-label="Copy turn"]')).not.toBeNull();
  expect(host.querySelector('[aria-label="Fork chat from here"]')).not.toBeNull();
  expect(host.textContent).toContain("Worked for 26s");
});

describe("quote reply", () => {
  afterEach(() => {
    window.getSelection()?.removeAllRanges();
  });

  it("hides the quote button when no quote handler is supplied and keeps height stable when enabled", () => {
    renderCompletedFooter(COMPLETED_TIMING);
    const heightWithoutQuote = host.getBoundingClientRect().height;
    expect(host.querySelector('[aria-label="Quote reply"]')).toBeNull();

    const onQuote = vi.fn();
    act(() =>
      root.render(
        <CompletedTurnFooterRow
          strategy={createNativeStreamStrategy()}
          items={[reply]}
          timing={COMPLETED_TIMING}
          startIndex={0}
          supportsTimelineCursor={false}
          onQuoteAssistantTurn={onQuote}
        />,
      ),
    );

    expect(host.querySelector('[aria-label="Quote reply"]')).not.toBeNull();
    expect(host.getBoundingClientRect().height).toBe(heightWithoutQuote);
  });

  it("quotes the full turn when nothing is selected and prefers an active selection in the same turn", async () => {
    const onQuote = vi.fn();
    const otherReply: StreamItem = {
      kind: "assistant_message",
      id: "other-reply",
      text: "Other response.",
      timestamp: FRIDAY_NIGHT,
    };
    const nextPrompt: StreamItem = {
      kind: "user_message",
      id: "user-prompt",
      text: "Follow-up prompt",
      timestamp: FRIDAY_NIGHT,
    };

    act(() =>
      root.render(
        <AssistantSelectionCopySurface>
          <div data-message-id="other-reply">
            <div data-testid="assistant-message">
              <div data-paseo-markdown-tag="p">Other response text</div>
            </div>
          </div>
          <div data-message-id="reply">
            <div data-testid="assistant-message">
              <div data-paseo-markdown-tag="p">Selected excerpt from this turn</div>
            </div>
          </div>
          <CompletedTurnFooterRow
            strategy={createNativeStreamStrategy()}
            items={[otherReply, nextPrompt, reply]}
            timing={COMPLETED_TIMING}
            startIndex={2}
            supportsTimelineCursor={false}
            onQuoteAssistantTurn={onQuote}
          />
        </AssistantSelectionCopySurface>,
      ),
    );

    const quoteButton = page.getByRole("button", { name: "Quote reply" });

    // 1. Without selection, falls back to the full turn content.
    await quoteButton.click();
    expect(onQuote).toHaveBeenLastCalledWith("Done.");

    // 2. With selection inside this turn, prefers the selected excerpt and clears selection.
    const currentParagraph = host.querySelector<HTMLElement>(
      '[data-message-id="reply"] [data-paseo-markdown-tag="p"]',
    )!;
    const range = document.createRange();
    range.setStart(currentParagraph.firstChild!, 0);
    range.setEnd(currentParagraph.firstChild!, "Selected excerpt".length);
    const selection = window.getSelection()!;
    selection.removeAllRanges();
    selection.addRange(range);

    await quoteButton.click();
    expect(onQuote).toHaveBeenLastCalledWith("Selected excerpt");
    expect(window.getSelection()?.isCollapsed).toBe(true);

    // 3. With selection inside a different turn, ignores it and falls back to this turn.
    const otherParagraph = host.querySelector<HTMLElement>(
      '[data-message-id="other-reply"] [data-paseo-markdown-tag="p"]',
    )!;
    const otherRange = document.createRange();
    otherRange.selectNodeContents(otherParagraph);
    selection.removeAllRanges();
    selection.addRange(otherRange);

    await quoteButton.click();
    expect(onQuote).toHaveBeenLastCalledWith("Done.");
  });
});
