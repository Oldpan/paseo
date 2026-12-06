import type { AgentModelDefinition, ProviderSnapshotEntry } from "@getpaseo/protocol/agent-types";
import {
  compareMatchScores,
  scoreMatch,
  scorePathMatch,
  scoreTextFields,
  type MatchRange,
  type MatchScore,
} from "@getpaseo/protocol/search/text-match";
import { findHighlightRanges } from "@/components/ui/highlighted-text-segments";
import { filterSelectableModels } from "@/provider-selection/model-catalog";
import {
  applyFileMentionReplacement,
  formatQuotedFileMentionPath,
  type FileMentionRange,
} from "@/utils/file-mention-autocomplete";

export type StudioMentionCategory = "member" | "file" | "session" | "model";

export interface WorkspaceEntryMentionCandidate {
  type: "workspace_entry";
  path: string;
  kind: "file" | "directory";
}

export interface StudioMemberMentionCandidate {
  type: "studio_member";
  id: string;
  label: string;
  /** Qualified Studio address (`Machine/workspace/agent`) for workspace agents in a bound Studio. */
  address?: string;
  kind: "workspace_agent" | "assistant";
  machineLabel?: string;
  workspaceName?: string;
  subtitle?: string;
  serverId?: string;
  agentId?: string;
}

export interface SessionRefMentionCandidate {
  type: "session_ref";
  id: string;
  title: string;
  kind: "agent" | "task";
  subtitle?: string;
  statusLabel?: string;
  /** Lower sorts first on empty query and score ties (0 = live/workspace-scoped, 1 = default). */
  priority?: number;
  updatedAtMs?: number;
  serverId?: string;
  agentId?: string;
}

export interface ModelRefMentionCandidate {
  type: "model_ref";
  provider: string;
  providerLabel: string;
  modelId: string;
  modelLabel: string;
  description?: string;
  aliases?: readonly string[];
  /** Curated (`shownModels`) or current non-legacy model preferred on empty queries. */
  isShown?: boolean;
  isDefault?: boolean;
}

export type StudioMentionCandidate =
  | WorkspaceEntryMentionCandidate
  | StudioMemberMentionCandidate
  | SessionRefMentionCandidate
  | ModelRefMentionCandidate;

export interface ParsedStudioMentionQuery {
  category: StudioMentionCategory | null;
  searchQuery: string;
  /** Query forwarded to daemon `getDirectorySuggestions`; empty when filtering a non-file category. */
  fileQuery: string;
  prefix: string | null;
}

export interface RankedStudioMention {
  candidate: StudioMentionCandidate;
  category: StudioMentionCategory;
  labelMatches: MatchRange[];
  score: MatchScore | null;
}

export interface RankStudioMentionsInput {
  query: string;
  members: readonly StudioMemberMentionCandidate[];
  files: readonly WorkspaceEntryMentionCandidate[];
  sessions: readonly SessionRefMentionCandidate[];
  models: readonly ModelRefMentionCandidate[];
  caps?: Partial<Record<StudioMentionCategory, number>>;
}

export interface ApplyStudioMentionReplacementInput {
  text: string;
  mention: FileMentionRange;
  candidate: StudioMentionCandidate;
}

export const DEFAULT_UNIFIED_MENTION_CAPS: Readonly<Record<StudioMentionCategory, number>> = {
  member: 4,
  file: 8,
  session: 4,
  model: 5,
};

export const DEFAULT_FILTERED_MENTION_CAPS: Readonly<Record<StudioMentionCategory, number>> = {
  member: 12,
  file: 20,
  session: 12,
  model: 12,
};

const CATEGORY_PRIORITY: Readonly<Record<StudioMentionCategory, number>> = {
  member: 0,
  file: 1,
  session: 2,
  model: 3,
};

const CATEGORY_PREFIX_MAP: Readonly<Record<string, StudioMentionCategory>> = {
  m: "member",
  member: "member",
  s: "session",
  session: "session",
  model: "model",
  f: "file",
  file: "file",
};

export function parseStudioMentionQuery(rawQuery: string): ParsedStudioMentionQuery {
  const colonIndex = rawQuery.indexOf(":");
  if (colonIndex > 0) {
    const rawPrefix = rawQuery.slice(0, colonIndex);
    const category = CATEGORY_PREFIX_MAP[rawPrefix.toLowerCase()];
    if (category) {
      const searchQuery = rawQuery.slice(colonIndex + 1);
      return {
        category,
        searchQuery,
        fileQuery: category === "file" ? searchQuery : "",
        prefix: `${rawPrefix}:`,
      };
    }
  }

  return {
    category: null,
    searchQuery: rawQuery,
    fileQuery: rawQuery,
    prefix: null,
  };
}

export function isFileFirstMentionQuery(searchQuery: string): boolean {
  return searchQuery.includes("/") || searchQuery.includes(".");
}

function sanitizeSingleLine(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

function sanitizeQuotedTitle(value: string): string {
  return sanitizeSingleLine(value).replace(/"/g, '\\"');
}

export function formatStudioMentionReplacement(candidate: StudioMentionCandidate): string {
  switch (candidate.type) {
    case "workspace_entry":
      return formatQuotedFileMentionPath(candidate.path);
    case "studio_member": {
      const label = sanitizeSingleLine(candidate.label);
      const address = candidate.address?.trim();
      if (candidate.kind === "workspace_agent" && address) {
        return `@${label} (${address}) `;
      }
      return `@${label} `;
    }
    case "session_ref": {
      const safeTitle = sanitizeQuotedTitle(candidate.title || candidate.id);
      const tag = candidate.kind === "task" ? "task" : "session";
      return `[${tag}:${candidate.id} "${safeTitle}"] `;
    }
    case "model_ref":
      return `@${candidate.provider}/${candidate.modelId} `;
  }
}

export function applyStudioMentionReplacement(input: ApplyStudioMentionReplacementInput): string {
  if (input.candidate.type === "workspace_entry") {
    return applyFileMentionReplacement({
      text: input.text,
      mention: input.mention,
      relativePath: input.candidate.path,
    });
  }

  const before = input.text.slice(0, input.mention.start);
  const after = input.text.slice(input.mention.end);
  const rawFormatted = formatStudioMentionReplacement(input.candidate);
  const formatted =
    after.length > 0 && /^\s/.test(after) && rawFormatted.endsWith(" ")
      ? rawFormatted.slice(0, -1)
      : rawFormatted;
  return `${before}${formatted}${after}`;
}

export function studioMentionCandidateLabel(candidate: StudioMentionCandidate): string {
  switch (candidate.type) {
    case "workspace_entry":
      return candidate.path;
    case "studio_member":
      return candidate.label;
    case "session_ref":
      return candidate.title;
    case "model_ref":
      return candidate.modelLabel;
  }
}

function scoreWorkspaceEntry(
  entry: WorkspaceEntryMentionCandidate,
  query: string,
): MatchScore | null {
  const pathScore = scorePathMatch(query, entry.path);
  const slashIndex = entry.path.lastIndexOf("/");
  const basename = slashIndex >= 0 ? entry.path.slice(slashIndex + 1) : entry.path;
  const basenameScore = basename ? scoreMatch(query, basename) : null;
  if (basenameScore && pathScore) {
    return compareMatchScores(basenameScore, pathScore) <= 0 ? basenameScore : pathScore;
  }
  return basenameScore ?? pathScore;
}

function scoreStudioMentionCandidate(
  candidate: StudioMentionCandidate,
  query: string,
): MatchScore | null {
  switch (candidate.type) {
    case "workspace_entry":
      return scoreWorkspaceEntry(candidate, query);
    case "studio_member":
      return scoreTextFields(query, [
        candidate.label,
        candidate.address ?? "",
        candidate.workspaceName ?? "",
        candidate.machineLabel ?? "",
        candidate.subtitle ?? "",
      ]);
    case "session_ref":
      return scoreTextFields(query, [
        candidate.title,
        candidate.id,
        candidate.subtitle ?? "",
        candidate.statusLabel ?? "",
      ]);
    case "model_ref":
      return scoreTextFields(query, [
        candidate.modelLabel,
        candidate.modelId,
        `${candidate.provider}/${candidate.modelId}`,
        candidate.providerLabel,
        candidate.provider,
        candidate.description ?? "",
        ...(candidate.aliases ?? []),
      ]);
  }
}

interface InternalRankedEntry {
  candidate: StudioMentionCandidate;
  category: StudioMentionCategory;
  score: MatchScore | null;
  originalIndex: number;
}

function compareWithinCategory(a: InternalRankedEntry, b: InternalRankedEntry): number {
  if (a.score && b.score) {
    const scoreCmp = compareMatchScores(a.score, b.score);
    if (scoreCmp !== 0) return scoreCmp;
  }

  if (a.candidate.type === "model_ref" && b.candidate.type === "model_ref") {
    const shownDiff = Number(Boolean(b.candidate.isShown)) - Number(Boolean(a.candidate.isShown));
    if (shownDiff !== 0) return shownDiff;
    const defaultDiff =
      Number(Boolean(b.candidate.isDefault)) - Number(Boolean(a.candidate.isDefault));
    if (defaultDiff !== 0) return defaultDiff;
  }

  if (a.candidate.type === "session_ref" && b.candidate.type === "session_ref") {
    const priorityDiff = (a.candidate.priority ?? 1) - (b.candidate.priority ?? 1);
    if (priorityDiff !== 0) return priorityDiff;
    const updatedDiff = (b.candidate.updatedAtMs ?? 0) - (a.candidate.updatedAtMs ?? 0);
    if (updatedDiff !== 0) return updatedDiff;
  }

  if (a.candidate.type === "workspace_entry" && b.candidate.type === "workspace_entry") {
    return a.originalIndex - b.originalIndex;
  }

  const labelCmp = studioMentionCandidateLabel(a.candidate).localeCompare(
    studioMentionCandidateLabel(b.candidate),
  );
  if (labelCmp !== 0) return labelCmp;
  return a.originalIndex - b.originalIndex;
}

function orderModelsForEmptyQuery(
  models: readonly ModelRefMentionCandidate[],
): ModelRefMentionCandidate[] {
  const bucketsByProvider = new Map<string, ModelRefMentionCandidate[]>();
  const providerOrder: string[] = [];

  for (const model of models) {
    let bucket = bucketsByProvider.get(model.provider);
    if (!bucket) {
      bucket = [];
      bucketsByProvider.set(model.provider, bucket);
      providerOrder.push(model.provider);
    }
    bucket.push(model);
  }

  // Within each provider, prefer shown & default models; fall back to all models when none shown.
  const orderedBuckets = new Map<string, ModelRefMentionCandidate[]>();
  for (const provider of providerOrder) {
    const bucket = bucketsByProvider.get(provider) ?? [];
    const shownOnly = bucket.filter((model) => model.isShown === true);
    const chosen = shownOnly.length > 0 ? shownOnly : bucket;
    const sorted = chosen.slice().sort((a, b) => {
      const defaultDiff = Number(Boolean(b.isDefault)) - Number(Boolean(a.isDefault));
      if (defaultDiff !== 0) return defaultDiff;
      return 0;
    });
    orderedBuckets.set(provider, sorted);
  }

  // Round-robin across providers so each enabled provider surfaces its top model first.
  const result: ModelRefMentionCandidate[] = [];
  let depth = 0;
  let remaining = true;
  while (remaining) {
    remaining = false;
    for (const provider of providerOrder) {
      const bucket = orderedBuckets.get(provider);
      if (bucket && depth < bucket.length) {
        result.push(bucket[depth]!);
        remaining = true;
      }
    }
    depth += 1;
  }
  return result;
}

function orderEmptyCategoryCandidates<TCandidate extends StudioMentionCandidate>(
  category: StudioMentionCategory,
  candidates: readonly TCandidate[],
): readonly StudioMentionCandidate[] {
  if (category === "model") {
    return orderModelsForEmptyQuery(candidates as readonly ModelRefMentionCandidate[]);
  }
  if (category === "session") {
    return (candidates as readonly SessionRefMentionCandidate[]).slice().sort((a, b) => {
      const priorityDiff = (a.priority ?? 1) - (b.priority ?? 1);
      if (priorityDiff !== 0) return priorityDiff;
      return (b.updatedAtMs ?? 0) - (a.updatedAtMs ?? 0);
    });
  }
  return candidates;
}

function rankCategory<TCandidate extends StudioMentionCandidate>(input: {
  category: StudioMentionCategory;
  candidates: readonly TCandidate[];
  searchQuery: string;
  cap: number;
}): InternalRankedEntry[] {
  if (input.cap <= 0 || input.candidates.length === 0) {
    return [];
  }

  if (input.searchQuery.length === 0) {
    const ordered = orderEmptyCategoryCandidates(input.category, input.candidates);
    return ordered.slice(0, input.cap).map((candidate, originalIndex) => ({
      candidate,
      category: input.category,
      score: null,
      originalIndex,
    }));
  }

  const scored: InternalRankedEntry[] = [];
  for (let index = 0; index < input.candidates.length; index += 1) {
    const candidate = input.candidates[index]!;
    const score = scoreStudioMentionCandidate(candidate, input.searchQuery);
    if (score) {
      scored.push({
        candidate,
        category: input.category,
        score,
        originalIndex: index,
      });
    }
  }

  scored.sort(compareWithinCategory);
  return scored.slice(0, input.cap);
}

function toRankedMention(entry: InternalRankedEntry, searchQuery: string): RankedStudioMention {
  const label = studioMentionCandidateLabel(entry.candidate);
  return {
    candidate: entry.candidate,
    category: entry.category,
    labelMatches: searchQuery.length > 0 ? findHighlightRanges(searchQuery, label) : [],
    score: entry.score,
  };
}

function compareMergedEntries(a: InternalRankedEntry, b: InternalRankedEntry): number {
  if (a.score && b.score) {
    const scoreCmp = compareMatchScores(a.score, b.score);
    if (scoreCmp !== 0) return scoreCmp;
  }
  const categoryDiff = CATEGORY_PRIORITY[a.category] - CATEGORY_PRIORITY[b.category];
  if (categoryDiff !== 0) return categoryDiff;
  return compareWithinCategory(a, b);
}

function agentIdentityKey(
  serverId: string | undefined,
  agentId: string | undefined,
): string | null {
  if (!serverId || !agentId) return null;
  return `${serverId}\0${agentId}`;
}

export function rankStudioMentionCandidates(input: RankStudioMentionsInput): RankedStudioMention[] {
  const parsed = parseStudioMentionQuery(input.query);
  const searchQuery = parsed.searchQuery.trim();
  const baseCaps =
    parsed.category !== null ? DEFAULT_FILTERED_MENTION_CAPS : DEFAULT_UNIFIED_MENTION_CAPS;
  const caps: Record<StudioMentionCategory, number> = {
    member: input.caps?.member ?? baseCaps.member,
    file: input.caps?.file ?? baseCaps.file,
    session: input.caps?.session ?? baseCaps.session,
    model: input.caps?.model ?? baseCaps.model,
  };

  if (parsed.category !== null) {
    const candidatesByCategory: Record<StudioMentionCategory, readonly StudioMentionCandidate[]> = {
      member: input.members,
      file: input.files,
      session: input.sessions,
      model: input.models,
    };
    const ranked = rankCategory({
      category: parsed.category,
      candidates: candidatesByCategory[parsed.category],
      searchQuery,
      cap: caps[parsed.category],
    });
    return ranked.map((entry) => toRankedMention(entry, searchQuery));
  }

  // In unified mode, avoid repeating an agent as both a studio_member and a session_ref.
  const memberAgentKeys = new Set<string>();
  for (const member of input.members) {
    const key = agentIdentityKey(member.serverId, member.agentId);
    if (key) memberAgentKeys.add(key);
  }
  const dedupedSessions =
    memberAgentKeys.size > 0
      ? input.sessions.filter((session) => {
          if (session.kind !== "agent") return true;
          const key = agentIdentityKey(session.serverId, session.agentId ?? session.id);
          return !key || !memberAgentKeys.has(key);
        })
      : input.sessions;

  const members = rankCategory({
    category: "member",
    candidates: input.members,
    searchQuery,
    cap: caps.member,
  });
  const files = rankCategory({
    category: "file",
    candidates: input.files,
    searchQuery,
    cap: caps.file,
  });
  const sessions = rankCategory({
    category: "session",
    candidates: dedupedSessions,
    searchQuery,
    cap: caps.session,
  });
  const models = rankCategory({
    category: "model",
    candidates: input.models,
    searchQuery,
    cap: caps.model,
  });

  if (searchQuery.length === 0) {
    return [...members, ...files, ...sessions, ...models].map((entry) =>
      toRankedMention(entry, searchQuery),
    );
  }

  if (isFileFirstMentionQuery(searchQuery)) {
    const nonFiles = [...members, ...sessions, ...models].sort(compareMergedEntries);
    return [...files, ...nonFiles].map((entry) => toRankedMention(entry, searchQuery));
  }

  const merged = [...members, ...files, ...sessions, ...models].sort(compareMergedEntries);
  return merged.map((entry) => toRankedMention(entry, searchQuery));
}

/**
 * Extracts selectable model mention candidates from `useProvidersSnapshot` entries.
 * Daemon snapshots already overlay `additionalModels` onto `entry.models`; `shownModels`
 * marks the user's preferred subset for empty-query browsing while keeping all selectable
 * models searchable when typing a query.
 */
export function buildModelMentionCandidates(
  entries: readonly ProviderSnapshotEntry[] | undefined,
): ModelRefMentionCandidate[] {
  if (!entries || entries.length === 0) {
    return [];
  }

  const candidates: ModelRefMentionCandidate[] = [];
  const seen = new Set<string>();

  for (const entry of entries) {
    if (!entry.enabled || entry.status === "unavailable") {
      continue;
    }

    const providerLabel = entry.label?.trim() || entry.provider;
    const selectable: AgentModelDefinition[] = filterSelectableModels(entry.models ?? []) ?? [];
    const byId = new Map<string, AgentModelDefinition>();
    for (const model of selectable) {
      const modelId = model.id.trim();
      if (!modelId || byId.has(modelId)) continue;
      byId.set(modelId, model);
    }

    const shownOrder = (entry.shownModels ?? [])
      .map((id) => id.trim())
      .filter((id) => id.length > 0);
    const hasCuratedShown = shownOrder.length > 0;
    const shownSet = new Set(shownOrder);

    const pushModel = (
      modelId: string,
      model: AgentModelDefinition | undefined,
      isShown: boolean,
    ) => {
      const dedupeKey = `${entry.provider}/${modelId}`;
      if (seen.has(dedupeKey)) return;
      seen.add(dedupeKey);
      const modelLabel = model?.label?.trim() || modelId;
      candidates.push({
        type: "model_ref",
        provider: entry.provider,
        providerLabel,
        modelId,
        modelLabel,
        description: model?.description?.trim() || undefined,
        aliases: model?.aliases,
        isShown,
        isDefault: model?.isDefault === true,
      });
    };

    if (hasCuratedShown) {
      for (const modelId of shownOrder) {
        pushModel(modelId, byId.get(modelId), true);
      }
      for (const [modelId, model] of byId) {
        if (!shownSet.has(modelId)) {
          pushModel(modelId, model, false);
        }
      }
    } else {
      for (const [modelId, model] of byId) {
        pushModel(modelId, model, model.legacy !== true);
      }
    }
  }

  return candidates;
}
