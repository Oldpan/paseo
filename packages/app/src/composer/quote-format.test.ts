import { describe, expect, it } from "vitest";
import {
  DEFAULT_MAX_ASSISTANT_QUOTE_CHARS,
  formatAssistantQuote,
  prepareAssistantQuoteInsertion,
} from "./quote-format";

describe("formatAssistantQuote", () => {
  it("returns an empty string for empty or whitespace-only input", () => {
    expect(formatAssistantQuote("")).toBe("");
    expect(formatAssistantQuote("   \t\r\n  ")).toBe("");
  });

  it("formats single-line text as a Markdown blockquote with a trailing blank line", () => {
    expect(formatAssistantQuote("  Check the retry logic in server.ts  ")).toBe(
      "> Check the retry logic in server.ts\n\n",
    );
  });

  it("normalizes CRLF and CR line endings and preserves paragraph gaps inside the quote", () => {
    expect(formatAssistantQuote("First paragraph\r\n\r\nSecond paragraph\rThird line")).toBe(
      "> First paragraph\n>\n> Second paragraph\n> Third line\n\n",
    );
  });

  it("turns whitespace-only interior lines into clean bare blockquote markers", () => {
    expect(formatAssistantQuote("Line one\n   \t \nLine two")).toBe(
      "> Line one\n>\n> Line two\n\n",
    );
  });

  it("nests existing blockquotes and preserves fenced code blocks", () => {
    const input = "> Prior note\n\n```ts\nconst x = 1;\n```";
    expect(formatAssistantQuote(input)).toBe(
      "> > Prior note\n>\n> ```ts\n> const x = 1;\n> ```\n\n",
    );
  });

  it("caps long text gracefully at a word boundary and appends an ellipsis", () => {
    const input = "alpha beta gamma delta epsilon zeta";
    const result = formatAssistantQuote(input, { maxChars: 20 });
    expect(result).toBe("> alpha beta gamma…\n\n");
    expect(result.slice(2, -2).length).toBeLessThanOrEqual(20);
  });

  it("caps long multi-line text using the default character limit", () => {
    const longInput = "word ".repeat(DEFAULT_MAX_ASSISTANT_QUOTE_CHARS);
    const result = formatAssistantQuote(longInput);
    expect(result.startsWith("> ")).toBe(true);
    expect(result.endsWith("…\n\n")).toBe(true);
    expect(result.length).toBeLessThanOrEqual(DEFAULT_MAX_ASSISTANT_QUOTE_CHARS + 10);
  });

  it("does not split UTF-16 surrogate pairs when truncating", () => {
    const input = `${"a".repeat(8)}😀tail`;
    const result = formatAssistantQuote(input, { maxChars: 10 });
    expect(result).toBe("> aaaaaaaa…\n\n");
    expect(result).not.toContain("\uFFFD");
  });
});

describe("prepareAssistantQuoteInsertion", () => {
  it("inserts directly when the draft is empty or already ends with a blank line", () => {
    expect(prepareAssistantQuoteInsertion("Hello", "")).toBe("> Hello\n\n");
    expect(prepareAssistantQuoteInsertion("Second", "> First\n\n")).toBe("> Second\n\n");
  });

  it("adds paragraph separation when the draft has existing text", () => {
    expect(prepareAssistantQuoteInsertion("Hello", "Can you explain:")).toBe("\n\n> Hello\n\n");
    expect(prepareAssistantQuoteInsertion("Hello", "Can you explain:\n")).toBe("\n> Hello\n\n");
  });

  it("returns an empty string when the quote input is blank", () => {
    expect(prepareAssistantQuoteInsertion("   \n ", "Existing text")).toBe("");
  });
});
