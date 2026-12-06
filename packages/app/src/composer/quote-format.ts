export const DEFAULT_MAX_ASSISTANT_QUOTE_CHARS = 2000;

export interface FormatAssistantQuoteOptions {
  /** Maximum characters of normalized source text to include before truncating with an ellipsis. */
  maxChars?: number;
}

const ELLIPSIS = "…";
const MIN_BREAK_RATIO = 0.8;

function isHighSurrogate(codeUnit: number): boolean {
  return codeUnit >= 0xd800 && codeUnit <= 0xdbff;
}

function clampUtf16SliceEnd(text: string, end: number): number {
  if (end <= 0) {
    return 0;
  }
  if (end >= text.length) {
    return text.length;
  }
  // Avoid splitting a UTF-16 surrogate pair (e.g. emoji) at the truncation boundary.
  return isHighSurrogate(text.charCodeAt(end - 1)) ? end - 1 : end;
}

function truncateQuoteSource(text: string, maxChars: number): string {
  if (maxChars <= 0) {
    return "";
  }
  if (text.length <= maxChars) {
    return text;
  }
  if (maxChars === 1) {
    return ELLIPSIS;
  }

  const budget = maxChars - ELLIPSIS.length;
  const safeEnd = clampUtf16SliceEnd(text, budget);
  const candidate = text.slice(0, safeEnd);

  // Prefer breaking at the last newline or whitespace near the end of the budget so words stay intact.
  const minBreakIndex = Math.floor(budget * MIN_BREAK_RATIO);
  let cutIndex = -1;
  for (let index = candidate.length - 1; index >= minBreakIndex; index -= 1) {
    const ch = candidate[index];
    if (ch === "\n" || ch === " " || ch === "\t") {
      cutIndex = index;
      break;
    }
  }

  const prefix = (cutIndex >= minBreakIndex ? candidate.slice(0, cutIndex) : candidate).trimEnd();
  if (!prefix) {
    return candidate.trimEnd() + ELLIPSIS;
  }
  return `${prefix}${ELLIPSIS}`;
}

/**
 * Formats an assistant reply (or selected excerpt) as a Markdown blockquote followed by a blank
 * line so the user can immediately type a follow-up prompt underneath.
 */
export function formatAssistantQuote(
  text: string,
  options: FormatAssistantQuoteOptions = {},
): string {
  const normalized = text.replace(/\r\n?/g, "\n").trim();
  if (!normalized) {
    return "";
  }

  const maxChars = options.maxChars ?? DEFAULT_MAX_ASSISTANT_QUOTE_CHARS;
  const bounded = truncateQuoteSource(normalized, maxChars);
  if (!bounded) {
    return "";
  }

  const quoted = bounded
    .split("\n")
    .map((line) => (line.trim().length > 0 ? `> ${line}` : ">"))
    .join("\n");

  return `${quoted}\n\n`;
}

/**
 * Builds the exact text chunk to insert into the composer for a quoted assistant reply, ensuring
 * the blockquote starts on its own paragraph when the composer already contains draft text.
 */
export function prepareAssistantQuoteInsertion(
  text: string,
  existingDraftText: string,
  options?: FormatAssistantQuoteOptions,
): string {
  const formatted = formatAssistantQuote(text, options);
  if (!formatted) {
    return "";
  }
  if (existingDraftText.length === 0 || existingDraftText.endsWith("\n\n")) {
    return formatted;
  }
  if (existingDraftText.endsWith("\n")) {
    return `\n${formatted}`;
  }
  return `\n\n${formatted}`;
}
