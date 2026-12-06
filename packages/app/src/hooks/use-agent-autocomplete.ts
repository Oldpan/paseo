import { useCallback, useEffect, useMemo, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import type { ProviderSnapshotEntry } from "@getpaseo/protocol/agent-types";
import type { AutocompleteOption, AutocompleteStatus } from "@/components/ui/autocomplete";
import { findHighlightRanges } from "@/components/ui/highlighted-text-segments";
import {
  useAutocompleteCommands,
  type AgentSlashCommand,
  type DraftCommandConfig,
  type DraftCommandTarget,
} from "@/agent-commands";
import { orderAutocompleteOptions } from "@/components/ui/autocomplete-utils";
import { useAutocomplete } from "./use-autocomplete";
import { useSessionStore, type Agent, type WorkspaceDescriptor } from "@/stores/session-store";
import { useHostRuntimeClient, useHostRuntimeIsConnected } from "@/runtime/host-runtime";
import { useProvidersSnapshot } from "@/hooks/use-providers-snapshot";
import { pluginDisplayName, usePluginList } from "@/plugins/plugin-list";
import { resolveProviderLabel } from "@/utils/provider-definitions";
import { CLIENT_SLASH_COMMANDS, type ClientSlashCommand } from "@/client-slash-commands";
import type { PluginClientSlashCommand } from "@/plugins/client-slash-commands";
import { mergeSlashCommandSources } from "@/plugins/client-slash-commands/model";
import { IS_PAVRA } from "@/pavra/build";
import { usePavraStudioMentionSource } from "@/pavra/studio-mention-source";
import {
  applySlashCommandReplacement,
  filterAndRankCommandAutocompleteEntries,
  filterInlineSkillCommandEntries,
  findActiveSlashCommand,
  type SlashCommandRange,
} from "@/utils/agent-command-autocomplete";
import { findActiveFileMention, type FileMentionRange } from "@/utils/file-mention-autocomplete";
import {
  applyStudioMentionReplacement,
  buildModelMentionCandidates,
  parseStudioMentionQuery,
  rankStudioMentionCandidates,
  type ModelRefMentionCandidate,
  type RankedStudioMention,
  type SessionRefMentionCandidate,
  type StudioMemberMentionCandidate,
  type StudioMentionCategory,
  type WorkspaceEntryMentionCandidate,
} from "@/utils/studio-mention-options";
import {
  normalizeWorkspaceOpaqueId,
  normalizeWorkspacePath,
  resolveWorkspaceMapKeyByIdentity,
} from "@/utils/workspace-identity";

interface UseAgentAutocompleteInput {
  userInput: string;
  cursorIndex: number;
  setUserInput: (nextValue: string) => void;
  serverId: string;
  agentId: string;
  draft?: DraftCommandTarget;
  onAutocompleteApplied?: () => void;
  onClientSlashCommand?: (command: ClientSlashCommand) => void;
  canExecuteClientSlashCommand?: boolean;
  pluginClientSlashCommands?: readonly PluginClientSlashCommand[];
}

interface AgentAutocompleteKeyPressEvent {
  key: string;
  preventDefault: () => void;
  input: AgentAutocompleteInputSnapshot;
}

interface AgentAutocompleteInputSnapshot {
  text: string;
  selection: { start: number; end: number };
}

type AgentAutocompleteOption =
  | (AutocompleteOption & { type: "client_command"; command: ClientSlashCommand })
  | (AutocompleteOption & {
      type: "plugin_command";
      command: PluginClientSlashCommand;
    })
  | (AutocompleteOption & { type: "provider_command" })
  | (AutocompleteOption & {
      type: "workspace_entry";
      entryPath: string;
      candidate: WorkspaceEntryMentionCandidate;
      mention: FileMentionRange;
    })
  | (AutocompleteOption & {
      type: "studio_member";
      candidate: StudioMemberMentionCandidate;
      mention: FileMentionRange;
    })
  | (AutocompleteOption & {
      type: "session_ref";
      candidate: SessionRefMentionCandidate;
      mention: FileMentionRange;
    })
  | (AutocompleteOption & {
      type: "model_ref";
      candidate: ModelRefMentionCandidate;
      mention: FileMentionRange;
    });

interface AgentAutocompleteResult {
  isVisible: boolean;
  options: AutocompleteOption[];
  selectedIndex: number;
  /** Shown in place of options; set exactly when `options` is empty. */
  status: AutocompleteStatus | null;
  onSelectOption: (option: AutocompleteOption, input?: AgentAutocompleteInputSnapshot) => void;
  onKeyPress: (event: AgentAutocompleteKeyPressEvent) => boolean;
}

interface AgentAutocompleteSnapshot {
  text: string;
  slashCommand: SlashCommandRange | null;
  fileMention: FileMentionRange | null;
}

function resolveAgentAutocompleteSnapshot(input: {
  input?: AgentAutocompleteInputSnapshot;
  userInput: string;
  cursorIndex: number;
  activeSlashCommand: SlashCommandRange | null;
  activeFileMention: FileMentionRange | null;
}): AgentAutocompleteSnapshot {
  if (!input.input) {
    return {
      text: input.userInput,
      slashCommand: input.activeSlashCommand,
      fileMention: input.activeFileMention,
    };
  }

  const text = input.input.text;
  const cursorIndex = input.input.selection.start;
  return {
    text,
    slashCommand: findActiveSlashCommand({ text, cursorIndex }),
    fileMention: findActiveFileMention({ text, cursorIndex }),
  };
}

function isSameSlashCommand(a: SlashCommandRange | null, b: SlashCommandRange | null): boolean {
  return a?.start === b?.start && a?.query === b?.query;
}

interface DirectorySuggestionEntry {
  path: string;
  kind: "file" | "directory";
}

type AvailableCommand =
  | { source: "client"; command: ClientSlashCommand }
  | { source: "plugin"; command: PluginClientSlashCommand }
  | { source: "provider"; command: AgentSlashCommand };

function resolveDraftQueryConfig(draft?: DraftCommandTarget): DraftCommandConfig | undefined {
  if (draft?.status !== "ready") {
    return undefined;
  }

  const draftConfig = draft.config;
  const cwd = draftConfig.cwd.trim();
  const modeId = draftConfig.modeId?.trim() ?? "";
  const model = draftConfig.model?.trim() ?? "";
  const thinkingOptionId = draftConfig.thinkingOptionId?.trim() ?? "";
  const providerOptions = draftConfig.providerOptions;
  return {
    provider: draftConfig.provider,
    cwd,
    ...(modeId ? { modeId } : {}),
    ...(model ? { model } : {}),
    ...(thinkingOptionId ? { thinkingOptionId } : {}),
    ...(providerOptions && Object.keys(providerOptions).length > 0 ? { providerOptions } : {}),
  };
}

function mapDirectorySuggestionsToEntries(payload: {
  entries?: Array<{ path: string; kind: string }>;
  directories?: string[];
}): DirectorySuggestionEntry[] {
  if (Array.isArray(payload.entries) && payload.entries.length > 0) {
    return payload.entries.flatMap((entry) => {
      if (
        !entry ||
        typeof entry.path !== "string" ||
        (entry.kind !== "file" && entry.kind !== "directory")
      ) {
        return [];
      }
      return [{ path: entry.path, kind: entry.kind }];
    });
  }

  return (payload.directories ?? []).map((path) => ({
    path,
    kind: "directory" as const,
  }));
}

const CLIENT_COMMAND_ICONS = {
  "archive-agent": "archive",
  "replace-agent-with-draft": "new-draft",
} as const satisfies Record<ClientSlashCommand["kind"], AutocompleteOption["icon"]>;

interface CommandOptionContext {
  query: string;
  pluginNames: ReadonlyMap<string, string>;
  t: TFunction;
}

function mapCommandToOption(
  entry: AvailableCommand,
  context: CommandOptionContext,
): AgentAutocompleteOption {
  const command = entry.command;
  const base = {
    id: command.name,
    label: `/${command.name}`,
    // The label carries a leading slash the query does not.
    labelMatches: findHighlightRanges(context.query, command.name).map((range) => ({
      start: range.start + 1,
      length: range.length,
    })),
    argumentHint: command.argumentHint || undefined,
  };
  if (entry.source === "client") {
    return {
      ...base,
      type: "client_command",
      command: entry.command,
      icon: CLIENT_COMMAND_ICONS[entry.command.kind],
      description: context.t(entry.command.descriptionKey),
      tag: "Paseo",
    };
  }
  if (entry.source === "plugin") {
    return {
      ...base,
      type: "plugin_command",
      command: entry.command,
      icon: "plugin",
      description: entry.command.description,
      tag: context.pluginNames.get(entry.command.pluginId) ?? entry.command.pluginId,
    };
  }
  const isSkill = entry.command.kind === "skill";
  return {
    ...base,
    type: "provider_command",
    icon: isSkill ? "skill" : "command",
    description: entry.command.description,
    tag: isSkill ? context.t("agentAutocomplete.skillTag") : undefined,
  };
}

function basenameOfPath(value: string): string {
  const normalized = normalizeWorkspacePath(value);
  if (!normalized || normalized === "/") return normalized ?? "";
  const slashIndex = normalized.lastIndexOf("/");
  return slashIndex >= 0 ? normalized.slice(slashIndex + 1) : normalized;
}

function resolveAgentWorkspaceLabel(
  agent: Agent,
  workspaces: ReadonlyMap<string, WorkspaceDescriptor> | undefined,
): string {
  if (workspaces && agent.workspaceId) {
    const resolvedKey =
      resolveWorkspaceMapKeyByIdentity({
        workspaces: workspaces as Map<string, WorkspaceDescriptor>,
        workspaceId: agent.workspaceId,
      }) ?? agent.workspaceId;
    const workspace = workspaces.get(resolvedKey);
    const named = workspace?.title?.trim() || workspace?.name?.trim();
    if (named) return named;
  }
  return basenameOfPath(agent.cwd);
}

function resolveCurrentWorkspaceId(input: {
  agentWorkspaceId: string | undefined;
  autocompleteCwd: string;
  workspaces: ReadonlyMap<string, WorkspaceDescriptor> | undefined;
}): string | null {
  const normalizedAgentWs = normalizeWorkspaceOpaqueId(input.agentWorkspaceId);
  if (normalizedAgentWs) {
    if (!input.workspaces) return normalizedAgentWs;
    return (
      resolveWorkspaceMapKeyByIdentity({
        workspaces: input.workspaces as Map<string, WorkspaceDescriptor>,
        workspaceId: normalizedAgentWs,
      }) ?? normalizedAgentWs
    );
  }
  const normalizedCwd = normalizeWorkspacePath(input.autocompleteCwd);
  if (!normalizedCwd || !input.workspaces) return null;
  for (const [key, workspace] of input.workspaces) {
    if (normalizeWorkspacePath(workspace.workspaceDirectory) === normalizedCwd) {
      return workspace.id || key;
    }
  }
  return null;
}

function isAgentInWorkspace(
  agent: Agent,
  normalizedCurrentWs: string | null,
  normalizedCurrentCwd: string | null,
): boolean {
  const normalizedAgentWs = normalizeWorkspaceOpaqueId(agent.workspaceId);
  if (normalizedCurrentWs !== null && normalizedAgentWs === normalizedCurrentWs) {
    return true;
  }
  return (
    normalizedCurrentCwd !== null && normalizeWorkspacePath(agent.cwd) === normalizedCurrentCwd
  );
}

function resolveAgentUpdatedAtMs(agent: Agent): number {
  return (
    agent.lastActivityAt?.getTime?.() ??
    agent.updatedAt?.getTime?.() ??
    agent.createdAt?.getTime?.() ??
    0
  );
}

export function buildHostAgentMentionCandidates(input: {
  serverId: string;
  currentAgentId: string;
  currentWorkspaceId: string | null;
  currentCwd: string;
  agents: ReadonlyMap<string, Agent> | undefined;
  workspaces: ReadonlyMap<string, WorkspaceDescriptor> | undefined;
  hasPavraStudioMembers: boolean;
  providerEntries?: ProviderSnapshotEntry[];
}): {
  fallbackMembers: StudioMemberMentionCandidate[];
  agentSessions: SessionRefMentionCandidate[];
} {
  if (!input.agents || input.agents.size === 0) {
    return { fallbackMembers: [], agentSessions: [] };
  }

  const normalizedCurrentWs = normalizeWorkspaceOpaqueId(input.currentWorkspaceId);
  const normalizedCurrentCwd = normalizeWorkspacePath(input.currentCwd);
  const sameWorkspaceMembers: StudioMemberMentionCandidate[] = [];
  const otherHostMembers: StudioMemberMentionCandidate[] = [];
  const agentSessions: SessionRefMentionCandidate[] = [];

  for (const agent of input.agents.values()) {
    if (agent.id === input.currentAgentId || agent.archivedAt != null || agent.background) {
      continue;
    }

    const isSameWorkspace = isAgentInWorkspace(agent, normalizedCurrentWs, normalizedCurrentCwd);
    const title = agent.title?.trim() || agent.id.slice(0, 8);
    const workspaceLabel = resolveAgentWorkspaceLabel(agent, input.workspaces);
    const providerLabel = resolveProviderLabel(agent.provider, input.providerEntries);
    const subtitle = [workspaceLabel, providerLabel].filter(Boolean).join(" · ") || undefined;
    const isActive = agent.status !== "closed";

    agentSessions.push({
      type: "session_ref",
      id: agent.id,
      title,
      kind: "agent",
      subtitle,
      statusLabel: agent.status,
      priority: isSameWorkspace && isActive ? 0 : 1,
      updatedAtMs: resolveAgentUpdatedAtMs(agent),
      serverId: input.serverId,
      agentId: agent.id,
    });

    if (!input.hasPavraStudioMembers && isActive) {
      const target = isSameWorkspace ? sameWorkspaceMembers : otherHostMembers;
      target.push({
        type: "studio_member",
        id: `${input.serverId}:${agent.id}`,
        label: title,
        kind: "workspace_agent",
        workspaceName: workspaceLabel || undefined,
        subtitle,
        serverId: input.serverId,
        agentId: agent.id,
      });
    }
  }

  let fallbackMembers: StudioMemberMentionCandidate[] = [];
  if (!input.hasPavraStudioMembers) {
    fallbackMembers = sameWorkspaceMembers.length > 0 ? sameWorkspaceMembers : otherHostMembers;
  }

  return { fallbackMembers, agentSessions };
}

function mapRankedMentionToOption(
  ranked: RankedStudioMention,
  mention: FileMentionRange,
  t: TFunction,
): AgentAutocompleteOption {
  const { candidate, labelMatches } = ranked;
  const highlights = labelMatches.length > 0 ? labelMatches : undefined;
  switch (candidate.type) {
    case "workspace_entry":
      return {
        type: "workspace_entry",
        id: `file:${candidate.kind}:${candidate.path}`,
        label: candidate.path,
        labelMatches: highlights,
        icon: candidate.kind,
        tag:
          candidate.kind === "directory"
            ? t("agentAutocomplete.folderTag")
            : t("agentAutocomplete.fileTag"),
        entryPath: candidate.path,
        candidate,
        mention,
      };
    case "studio_member":
      return {
        type: "studio_member",
        id: `member:${candidate.id}`,
        label: candidate.label,
        labelMatches: highlights,
        icon: "member",
        description: candidate.subtitle ?? candidate.address,
        tag:
          candidate.kind === "assistant"
            ? t("agentAutocomplete.assistantTag")
            : t("agentAutocomplete.memberTag"),
        candidate,
        mention,
      };
    case "session_ref":
      return {
        type: "session_ref",
        id: `session:${candidate.kind}:${candidate.id}`,
        label: candidate.title,
        labelMatches: highlights,
        icon: "session",
        description: candidate.subtitle,
        tag:
          candidate.kind === "task"
            ? t("agentAutocomplete.taskTag")
            : t("agentAutocomplete.sessionTag"),
        candidate,
        mention,
      };
    case "model_ref":
      return {
        type: "model_ref",
        id: `model:${candidate.provider}/${candidate.modelId}`,
        label: candidate.modelLabel,
        labelMatches: highlights,
        icon: "model",
        description:
          candidate.modelId !== candidate.modelLabel ? candidate.modelId : candidate.description,
        tag: candidate.providerLabel,
        candidate,
        mention,
      };
  }
}

type AutocompleteMode = "command" | "file" | null;

interface BuildAutocompleteOptionsInput {
  mode: AutocompleteMode;
  commands: AgentSlashCommand[];
  pluginCommands: readonly PluginClientSlashCommand[];
  pluginNames: ReadonlyMap<string, string>;
  isDraftContext: boolean;
  commandFilterQuery: string;
  activeSlashCommand: SlashCommandRange | null;
  activeFileMention: FileMentionRange | null;
  fileSuggestions: DirectorySuggestionEntry[];
  mentionMembers: readonly StudioMemberMentionCandidate[];
  mentionSessions: readonly SessionRefMentionCandidate[];
  mentionModels: readonly ModelRefMentionCandidate[];
  t: TFunction;
}

function buildAutocompleteOptions(input: BuildAutocompleteOptionsInput): AgentAutocompleteOption[] {
  if (input.mode === "command") {
    const providerCommands = input.commands.map((command) => ({
      source: "provider" as const,
      command,
    }));
    const rootCommands: AvailableCommand[] = mergeSlashCommandSources({
      builtIn: CLIENT_SLASH_COMMANDS,
      plugins: input.pluginCommands,
      provider: input.commands,
      onPluginCollision(command, winner) {
        console.warn(
          `[Plugins] Client slash command /${command.name} from ${command.pluginId} ignored; ${winner} command wins`,
        );
      },
    })
      .filter((entry) => !input.isDraftContext || entry.source !== "built-in")
      .map((entry): AvailableCommand => {
        if (entry.source === "built-in") return { source: "client", command: entry.command };
        return entry;
      });
    const availableCommands: AvailableCommand[] =
      input.activeSlashCommand?.position === "inline"
        ? filterInlineSkillCommandEntries(providerCommands)
        : rootCommands;
    const matches = filterAndRankCommandAutocompleteEntries(
      availableCommands,
      input.commandFilterQuery,
    );
    const context = {
      query: input.commandFilterQuery,
      pluginNames: input.pluginNames,
      t: input.t,
    };
    return orderAutocompleteOptions(matches).map((entry) => mapCommandToOption(entry, context));
  }

  const activeFileMention = input.activeFileMention;
  if (input.mode === "file" && activeFileMention) {
    const fileCandidates: WorkspaceEntryMentionCandidate[] = input.fileSuggestions.map((entry) => ({
      type: "workspace_entry",
      path: entry.path,
      kind: entry.kind,
    }));
    const rankedMentions = rankStudioMentionCandidates({
      query: activeFileMention.query,
      members: input.mentionMembers,
      files: fileCandidates,
      sessions: input.mentionSessions,
      models: input.mentionModels,
    });
    return orderAutocompleteOptions(rankedMentions).map((ranked) =>
      mapRankedMentionToOption(ranked, activeFileMention, input.t),
    );
  }

  return [];
}

function resolveAutocompleteMode(args: {
  showFileAutocomplete: boolean;
  showCommandAutocomplete: boolean;
}): AutocompleteMode {
  if (args.showFileAutocomplete) {
    return "file";
  }
  if (args.showCommandAutocomplete) {
    return "command";
  }
  return null;
}

function resolveAutocompleteIsVisible(args: {
  mode: AutocompleteMode;
  canLoadCommands: boolean;
  serverId: string;
  autocompleteCwd: string;
  hasNonFileMentionCandidates: boolean;
}): boolean {
  if (args.mode === "command") {
    return args.canLoadCommands;
  }
  if (args.mode === "file") {
    return (
      Boolean(args.serverId) &&
      (args.autocompleteCwd.length > 0 || args.hasNonFileMentionCandidates)
    );
  }
  return false;
}

function resolveCanLoadCommands(args: {
  serverId: string;
  agentId: string;
  isDraftContext: boolean;
}): boolean {
  if (!args.serverId) {
    return false;
  }
  return Boolean(args.agentId) || args.isDraftContext;
}

type CommandsState = "ready" | "loading" | "error";

function resolveCommandsState(input: {
  canListCommands: boolean;
  isLoading: boolean;
  isError: boolean;
}): CommandsState {
  if (!input.canListCommands) return "ready";
  if (input.isError) return "error";
  if (input.isLoading) return "loading";
  return "ready";
}

interface AutocompleteMenu {
  options: AgentAutocompleteOption[];
  status: AutocompleteStatus | null;
}

/**
 * One state for the open menu, so options and a loading or error row cannot both claim it:
 * while a status row shows there are no options for Enter or Tab to pick.
 */
function resolveCommandMenu(input: {
  commandsState: CommandsState;
  options: () => AgentAutocompleteOption[];
  providerLabel: string | null;
  error: Error | null;
  onRetry: () => void;
  emptyText: string;
  t: TFunction;
}): AutocompleteMenu {
  const { t } = input;
  if (input.commandsState === "loading") {
    const message = input.providerLabel
      ? t("agentAutocomplete.loadingProviderCommands", { provider: input.providerLabel })
      : t("agentAutocomplete.loadingCommands");
    return { options: [], status: { kind: "loading", message } };
  }
  if (input.commandsState === "error") {
    const title = input.providerLabel
      ? t("agentAutocomplete.providerCommandsFailed", { provider: input.providerLabel })
      : t("agentAutocomplete.commandsFailed");
    return {
      options: [],
      status: { kind: "error", title, reason: input.error?.message, onRetry: input.onRetry },
    };
  }
  return withEmptyStatus(input.options(), input.emptyText);
}

function resolveMentionEmptyText(category: StudioMentionCategory | null, t: TFunction): string {
  switch (category) {
    case "file":
      return t("agentAutocomplete.noFiles");
    case "member":
      return t("agentAutocomplete.noMembers");
    case "session":
      return t("agentAutocomplete.noSessions");
    case "model":
      return t("agentAutocomplete.noModels");
    default:
      return t("agentAutocomplete.noMentions");
  }
}

function resolveMentionMenu(input: {
  options: () => AgentAutocompleteOption[];
  category: StudioMentionCategory | null;
  fileSearchEnabled: boolean;
  isPending: boolean;
  isLoading: boolean;
  error: unknown;
  t: TFunction;
}): AutocompleteMenu {
  const options = input.options();
  if (options.length > 0) {
    return { options, status: null };
  }
  if (input.fileSearchEnabled && (input.isPending || input.isLoading)) {
    return {
      options: [],
      status: { kind: "loading", message: input.t("agentAutocomplete.searchingWorkspace") },
    };
  }
  if (input.fileSearchEnabled && input.error instanceof Error) {
    return {
      options: [],
      status: {
        kind: "error",
        title: input.t("agentAutocomplete.filesFailed"),
        reason: input.error.message,
      },
    };
  }
  return withEmptyStatus(options, resolveMentionEmptyText(input.category, input.t));
}

function withEmptyStatus(options: AgentAutocompleteOption[], emptyText: string): AutocompleteMenu {
  return options.length > 0
    ? { options, status: null }
    : { options, status: { kind: "empty", message: emptyText } };
}

/** How long a command menu waits for commands before it opens on a loading row. */
const COMMANDS_LOADING_REVEAL_MS = 300;

/**
 * Whether the open command menu has waited long enough to show a loading row. Commands that
 * arrive sooner paint the list as the first frame; once the wait is over, loading (a retry)
 * shows at once so the open menu never closes on itself.
 */
function useLoadingRevealed(isMenuOpen: boolean): boolean {
  const [revealed, setRevealed] = useState(false);
  useEffect(() => {
    if (!isMenuOpen) {
      setRevealed(false);
      return undefined;
    }
    const timer = setTimeout(() => setRevealed(true), COMMANDS_LOADING_REVEAL_MS);
    return () => clearTimeout(timer);
  }, [isMenuOpen]);
  return revealed;
}

/** The names command rows and status rows show: the provider's label and each plugin's name. */
function useCommandSourceNames(input: {
  serverId: string;
  agentId: string;
  draftConfig: DraftCommandConfig | undefined;
  providerEntries: ProviderSnapshotEntry[] | undefined;
  isCommandMenuOpen: boolean;
  pluginCommandCount: number;
}): { providerLabel: string | null; pluginNames: ReadonlyMap<string, string> } {
  const agentProvider = useSessionStore(
    (state) => state.sessions[input.serverId]?.agents?.get(input.agentId)?.provider,
  );
  const provider = input.draftConfig?.provider ?? agentProvider;
  const pluginList = usePluginList(input.serverId, {
    enabled: input.isCommandMenuOpen && input.pluginCommandCount > 0,
  });
  const pluginNames = useMemo(
    () => new Map((pluginList.data ?? []).map((plugin) => [plugin.id, pluginDisplayName(plugin)])),
    [pluginList.data],
  );
  return {
    providerLabel: provider ? resolveProviderLabel(provider, input.providerEntries) : null,
    pluginNames,
  };
}

// A draft's agentId is a draft key the daemon does not know, so a draft lists
// commands by its config only, and not at all until that config is complete.
function resolveDraftCommandContext(draft: DraftCommandTarget | undefined) {
  const queryDraftConfig = resolveDraftQueryConfig(draft);
  const isDraftContext = draft !== undefined;
  return {
    isDraftContext,
    queryDraftConfig,
    canListCommands: !isDraftContext || queryDraftConfig !== undefined,
  };
}

function resolveCommandsEmptyText(args: {
  draft: DraftCommandTarget | undefined;
  t: TFunction;
}): string {
  if (args.draft?.status === "needs-project") {
    return args.t("agentAutocomplete.chooseProjectForCommands");
  }
  if (args.draft?.status === "needs-provider") {
    return args.t("agentAutocomplete.chooseModelForCommands");
  }
  return args.t("agentAutocomplete.noCommands");
}

function useMentionCandidates(input: {
  serverId: string;
  agentId: string;
  agentWorkspaceId: string | undefined;
  autocompleteCwd: string;
  isMentionActive: boolean;
  providerEntries: ProviderSnapshotEntry[] | undefined;
}): {
  mentionMembers: readonly StudioMemberMentionCandidate[];
  mentionSessions: readonly SessionRefMentionCandidate[];
  mentionModels: readonly ModelRefMentionCandidate[];
  hasNonFileMentionCandidates: boolean;
} {
  const { serverId, agentId, agentWorkspaceId, autocompleteCwd, isMentionActive, providerEntries } =
    input;

  const sessionAgents = useSessionStore((state) =>
    isMentionActive ? state.sessions[serverId]?.agents : undefined,
  );
  const sessionWorkspaces = useSessionStore((state) =>
    isMentionActive ? state.sessions[serverId]?.workspaces : undefined,
  );
  const currentWorkspaceId = useMemo(
    () =>
      resolveCurrentWorkspaceId({
        agentWorkspaceId,
        autocompleteCwd,
        workspaces: sessionWorkspaces,
      }),
    [agentWorkspaceId, autocompleteCwd, sessionWorkspaces],
  );

  const pavraMentionSource = usePavraStudioMentionSource({
    serverId,
    workspaceId: currentWorkspaceId,
    cwd: autocompleteCwd,
    agentId,
    enabled: IS_PAVRA && isMentionActive,
  });

  const mentionModels = useMemo(
    () => (isMentionActive ? buildModelMentionCandidates(providerEntries) : []),
    [isMentionActive, providerEntries],
  );

  const { fallbackMembers, agentSessions } = useMemo(
    () =>
      isMentionActive
        ? buildHostAgentMentionCandidates({
            serverId,
            currentAgentId: agentId,
            currentWorkspaceId,
            currentCwd: autocompleteCwd,
            agents: sessionAgents,
            workspaces: sessionWorkspaces,
            hasPavraStudioMembers: pavraMentionSource.members.length > 0,
            providerEntries,
          })
        : { fallbackMembers: [], agentSessions: [] },
    [
      agentId,
      autocompleteCwd,
      currentWorkspaceId,
      isMentionActive,
      pavraMentionSource.members.length,
      providerEntries,
      serverId,
      sessionAgents,
      sessionWorkspaces,
    ],
  );

  const mentionMembers = useMemo(
    () => (pavraMentionSource.members.length > 0 ? pavraMentionSource.members : fallbackMembers),
    [fallbackMembers, pavraMentionSource.members],
  );

  const mentionSessions = useMemo(
    () =>
      pavraMentionSource.tasks.length > 0
        ? [...pavraMentionSource.tasks, ...agentSessions]
        : agentSessions,
    [agentSessions, pavraMentionSource.tasks],
  );

  return {
    mentionMembers,
    mentionSessions,
    mentionModels,
    hasNonFileMentionCandidates:
      mentionMembers.length > 0 || mentionSessions.length > 0 || mentionModels.length > 0,
  };
}

function useFileSuggestionsQuery(input: {
  serverId: string;
  autocompleteCwd: string;
  fileQuery: string;
  needed: boolean;
  t: TFunction;
}) {
  const { serverId, autocompleteCwd, fileQuery, needed, t } = input;
  const client = useHostRuntimeClient(serverId);
  const isConnected = useHostRuntimeIsConnected(serverId);
  const [debouncedQuery, setDebouncedQuery] = useState(fileQuery);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedQuery(fileQuery), 180);
    return () => clearTimeout(timer);
  }, [fileQuery]);

  const enabled =
    needed && Boolean(serverId) && autocompleteCwd.length > 0 && Boolean(client) && isConnected;

  const query = useQuery({
    queryKey: ["directorySuggestions", serverId, autocompleteCwd, debouncedQuery, true, true],
    queryFn: async (): Promise<DirectorySuggestionEntry[]> => {
      if (!client) {
        throw new Error(t("common.errors.daemonClientUnavailable"));
      }
      const response = await client.getDirectorySuggestions({
        cwd: autocompleteCwd,
        query: debouncedQuery,
        limit: 50,
        includeFiles: true,
        includeDirectories: true,
      });
      if (response.error) {
        throw new Error(response.error);
      }
      return mapDirectorySuggestionsToEntries(response);
    },
    enabled,
    retry: false,
    staleTime: 15_000,
    placeholderData: keepPreviousData,
  });

  return { query, enabled };
}

type CommandAutocompleteOption = Extract<
  AgentAutocompleteOption,
  { type: "client_command" | "plugin_command" | "provider_command" }
>;

function isCommandOption(option: AgentAutocompleteOption): option is CommandAutocompleteOption {
  return (
    option.type === "client_command" ||
    option.type === "plugin_command" ||
    option.type === "provider_command"
  );
}

function applySelectedAutocompleteOption(input: {
  selected: AgentAutocompleteOption;
  current: AgentAutocompleteSnapshot;
  hasSnapshot: boolean;
  canExecuteClientSlashCommand?: boolean;
  onClientSlashCommand?: (command: ClientSlashCommand) => void;
  setUserInput: (nextValue: string) => void;
  onAutocompleteApplied?: () => void;
}): void {
  const { selected, current } = input;
  const selectedIsCommand = isCommandOption(selected);
  if (input.hasSnapshot && selectedIsCommand && !current.slashCommand) return;
  if (
    selected.type === "client_command" &&
    selected.command.execution === "immediate" &&
    input.canExecuteClientSlashCommand &&
    input.onClientSlashCommand
  ) {
    input.onClientSlashCommand(selected.command);
    return;
  }

  if (selectedIsCommand) {
    if (!current.slashCommand) {
      input.setUserInput(`/${selected.id} `);
      input.onAutocompleteApplied?.();
      return;
    }

    const nextInput = applySlashCommandReplacement({
      text: current.text,
      command: current.slashCommand,
      commandName: selected.id,
    });
    input.setUserInput(nextInput);
    input.onAutocompleteApplied?.();
    return;
  }

  if (!current.fileMention) return;
  const nextInput = applyStudioMentionReplacement({
    text: current.text,
    mention: current.fileMention,
    candidate: selected.candidate,
  });
  input.setUserInput(nextInput);
  input.onAutocompleteApplied?.();
}

function isFileSearchNeeded(
  mode: AutocompleteMode,
  category: StudioMentionCategory | null,
): boolean {
  return mode === "file" && (category === null || category === "file");
}

function useAutocompleteTargetContext(input: {
  serverId: string;
  agentId: string;
  draft: DraftCommandTarget | undefined;
}) {
  const { serverId, agentId, draft } = input;
  const draftContext = useMemo(() => resolveDraftCommandContext(draft), [draft]);
  const canLoadCommands = resolveCanLoadCommands({
    serverId,
    agentId,
    isDraftContext: draftContext.isDraftContext,
  });
  const agentCwd = useSessionStore(
    (state) => state.sessions[serverId]?.agents?.get(agentId)?.cwd ?? "",
  );
  const agentWorkspaceId = useSessionStore((state) => {
    const session = state.sessions[serverId];
    return (
      session?.agents?.get(agentId)?.workspaceId ?? session?.agentDetails?.get(agentId)?.workspaceId
    );
  });
  const autocompleteCwd = useMemo(
    () =>
      draftContext.isDraftContext ? (draftContext.queryDraftConfig?.cwd ?? "") : agentCwd.trim(),
    [agentCwd, draftContext.isDraftContext, draftContext.queryDraftConfig],
  );
  return {
    ...draftContext,
    canLoadCommands,
    agentWorkspaceId,
    autocompleteCwd,
  };
}

export function useAgentAutocomplete(input: UseAgentAutocompleteInput): AgentAutocompleteResult {
  const { t } = useTranslation();
  const {
    userInput,
    cursorIndex,
    setUserInput,
    serverId,
    agentId,
    draft,
    onAutocompleteApplied,
    onClientSlashCommand,
    canExecuteClientSlashCommand,
    pluginClientSlashCommands = [],
  } = input;

  const activeSlashCommand = useMemo(
    () =>
      findActiveSlashCommand({
        text: userInput,
        cursorIndex,
      }),
    [cursorIndex, userInput],
  );
  const showCommandAutocomplete = activeSlashCommand !== null;
  const commandFilterQuery = activeSlashCommand?.query ?? "";

  const activeFileMention = useMemo(
    () =>
      findActiveFileMention({
        text: userInput,
        cursorIndex,
      }),
    [cursorIndex, userInput],
  );
  const showFileAutocomplete = activeFileMention !== null;
  const fileFilterQuery = activeFileMention?.query ?? "";
  const parsedMentionQuery = useMemo(
    () => parseStudioMentionQuery(fileFilterQuery),
    [fileFilterQuery],
  );

  const {
    isDraftContext,
    queryDraftConfig,
    canListCommands,
    canLoadCommands,
    agentWorkspaceId,
    autocompleteCwd,
  } = useAutocompleteTargetContext({ serverId, agentId, draft });

  const mode = resolveAutocompleteMode({ showFileAutocomplete, showCommandAutocomplete });
  const isMentionActive = mode === "file" && Boolean(serverId);

  const commandsQuery = useAutocompleteCommands({
    serverId,
    agentId,
    enabled: mode === "command" && canLoadCommands && canListCommands,
    draftConfig: queryDraftConfig,
  });
  const commandsState = resolveCommandsState({
    canListCommands,
    isLoading: commandsQuery.isLoading,
    isError: commandsQuery.isError,
  });
  const isCommandMenuOpen = mode === "command" && canLoadCommands;

  const { entries: providerEntries } = useProvidersSnapshot(serverId, {
    cwd: autocompleteCwd,
    enabled: (isCommandMenuOpen && commandsState !== "ready") || isMentionActive,
  });

  const { mentionMembers, mentionSessions, mentionModels, hasNonFileMentionCandidates } =
    useMentionCandidates({
      serverId,
      agentId,
      agentWorkspaceId,
      autocompleteCwd,
      isMentionActive,
      providerEntries,
    });

  const canShowAutocomplete = resolveAutocompleteIsVisible({
    mode,
    canLoadCommands,
    serverId,
    autocompleteCwd,
    hasNonFileMentionCandidates,
  });

  const isLoadingRevealed = useLoadingRevealed(isCommandMenuOpen);
  const isVisible =
    canShowAutocomplete &&
    !(isCommandMenuOpen && commandsState === "loading" && !isLoadingRevealed);
  const { providerLabel, pluginNames } = useCommandSourceNames({
    serverId,
    agentId,
    draftConfig: queryDraftConfig,
    providerEntries,
    isCommandMenuOpen,
    pluginCommandCount: pluginClientSlashCommands.length,
  });

  const fileSearchNeeded = isFileSearchNeeded(mode, parsedMentionQuery.category);
  const { query: fileSuggestionsQuery, enabled: fileSearchEnabled } = useFileSuggestionsQuery({
    serverId,
    autocompleteCwd,
    fileQuery: parsedMentionQuery.fileQuery,
    needed: fileSearchNeeded,
    t,
  });

  const commandsEmptyText = resolveCommandsEmptyText({ draft, t });
  const retryCommandsQuery = commandsQuery.retry;
  const retryCommands = useCallback(() => {
    retryCommandsQuery();
    // Pressing Retry takes focus on web; hand it back so the user keeps typing the command.
    onAutocompleteApplied?.();
  }, [onAutocompleteApplied, retryCommandsQuery]);
  const { options, status } = useMemo<AutocompleteMenu>(() => {
    if (!isVisible) return { options: [], status: null };
    const buildOptions = () =>
      buildAutocompleteOptions({
        activeFileMention,
        commandFilterQuery,
        commands: commandsQuery.commands,
        pluginCommands: pluginClientSlashCommands,
        pluginNames,
        activeSlashCommand,
        fileSuggestions: fileSearchNeeded ? (fileSuggestionsQuery.data ?? []) : [],
        mentionMembers,
        mentionSessions,
        mentionModels,
        isDraftContext,
        mode,
        t,
      });
    if (mode === "file") {
      return resolveMentionMenu({
        options: buildOptions,
        category: parsedMentionQuery.category,
        fileSearchEnabled,
        isPending: fileSuggestionsQuery.isPending,
        isLoading: fileSuggestionsQuery.isLoading,
        error: fileSuggestionsQuery.error,
        t,
      });
    }
    return resolveCommandMenu({
      commandsState,
      options: buildOptions,
      providerLabel,
      error: commandsQuery.error,
      onRetry: retryCommands,
      emptyText: commandsEmptyText,
      t,
    });
  }, [
    activeFileMention,
    activeSlashCommand,
    commandFilterQuery,
    commandsEmptyText,
    commandsQuery.commands,
    commandsQuery.error,
    commandsState,
    fileSearchEnabled,
    fileSearchNeeded,
    fileSuggestionsQuery.data,
    fileSuggestionsQuery.error,
    fileSuggestionsQuery.isLoading,
    fileSuggestionsQuery.isPending,
    isDraftContext,
    isVisible,
    mentionMembers,
    mentionSessions,
    mentionModels,
    mode,
    parsedMentionQuery.category,
    pluginClientSlashCommands,
    pluginNames,
    providerLabel,
    retryCommands,
    t,
  ]);

  const onSelectOption = useCallback(
    (option: AutocompleteOption, snapshot?: AgentAutocompleteInputSnapshot) => {
      const current = resolveAgentAutocompleteSnapshot({
        input: snapshot,
        userInput,
        cursorIndex,
        activeSlashCommand,
        activeFileMention,
      });
      applySelectedAutocompleteOption({
        selected: option as AgentAutocompleteOption,
        current,
        hasSnapshot: Boolean(snapshot),
        canExecuteClientSlashCommand,
        onClientSlashCommand,
        setUserInput,
        onAutocompleteApplied,
      });
    },
    [
      canExecuteClientSlashCommand,
      onAutocompleteApplied,
      onClientSlashCommand,
      setUserInput,
      userInput,
      cursorIndex,
      activeFileMention,
      activeSlashCommand,
    ],
  );

  const selectOptionFromKeyPress = useCallback(
    (option: AutocompleteOption, event?: AgentAutocompleteKeyPressEvent) => {
      // The cursor reaches the menu after paint, so a key can land while the options still
      // belong to an older query. Never pick from that list. A click picks what the user sees.
      if (
        mode === "command" &&
        event &&
        !isSameSlashCommand(
          findActiveSlashCommand({
            text: event.input.text,
            cursorIndex: event.input.selection.start,
          }),
          activeSlashCommand,
        )
      ) {
        return;
      }
      onSelectOption(option, event?.input);
    },
    [activeSlashCommand, mode, onSelectOption],
  );

  const { selectedIndex, onKeyPress } = useAutocomplete({
    isVisible,
    options,
    query: mode === "command" ? commandFilterQuery : fileFilterQuery,
    onSelectOption: selectOptionFromKeyPress,
    onEscape:
      mode === "command" && activeSlashCommand?.position === "start"
        ? () => setUserInput("")
        : undefined,
  });

  return {
    isVisible,
    options,
    selectedIndex,
    status,
    onSelectOption,
    onKeyPress,
  };
}
