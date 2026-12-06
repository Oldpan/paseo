/**
 * @vitest-environment jsdom
 */
import React, { type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { ProviderSnapshotEntry } from "@getpaseo/protocol/agent-types";
import type { AutocompleteOption } from "@/components/ui/autocomplete";
import { providersSnapshotQueryKey } from "@/data/providers-snapshot";
import { en } from "@/i18n/resources/en";
import type { PavraStudioMentionSource } from "@/pavra/studio-mention-source";
import {
  useSessionStore,
  type Agent,
  type SessionState,
  type WorkspaceDescriptor,
} from "@/stores/session-store";

const mockGetDirectorySuggestions = vi.fn();
const mockPavraSource = vi.fn<() => PavraStudioMentionSource>();

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, params?: Record<string, string>) => {
      const parts = key.split(".");
      let current: unknown = en;
      for (const part of parts) {
        if (current && typeof current === "object" && part in current) {
          current = (current as Record<string, unknown>)[part];
        } else {
          return key;
        }
      }
      if (typeof current !== "string") return key;
      if (!params) return current;
      return current.replace(/\{\{(\w+)\}\}/g, (_, name: string) => params[name] ?? "");
    },
  }),
}));

vi.mock("@/runtime/host-runtime", () => ({
  useHostRuntimeClient: () => ({
    getDirectorySuggestions: mockGetDirectorySuggestions,
  }),
  useHostRuntimeIsConnected: () => true,
}));

vi.mock("@/agent-commands", () => ({
  useAutocompleteCommands: () => ({
    commands: [],
    isLoading: false,
    isError: false,
    error: null,
    retry: vi.fn(),
  }),
}));

vi.mock("@/plugins/plugin-list", () => ({
  pluginDisplayName: (plugin: { id: string; name?: string }) => plugin.name ?? plugin.id,
  usePluginList: () => ({ data: [] }),
}));

vi.mock("@/pavra/build", () => ({
  IS_PAVRA: true,
}));

vi.mock("@/pavra/studio-mention-source", () => ({
  usePavraStudioMentionSource: (...args: unknown[]) => {
    const input = args[0] as { enabled: boolean } | undefined;
    if (!input?.enabled) {
      return { studio: null, members: [], tasks: [] };
    }
    return mockPavraSource();
  },
}));

import { buildHostAgentMentionCandidates, useAgentAutocomplete } from "./use-agent-autocomplete";

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});

function makeAgent(overrides: Partial<Agent> & { id: string; serverId: string }): Agent {
  const now = new Date("2026-12-06T00:00:00Z");
  return {
    provider: "codex",
    status: "idle",
    turn: { phase: "idle", cancellationRequestId: null },
    createdAt: now,
    updatedAt: now,
    lastUserMessageAt: now,
    lastActivityAt: now,
    capabilities: {
      supportsStreaming: true,
      supportsSessionPersistence: true,
      supportsDynamicModes: true,
      supportsMcpServers: true,
      supportsReasoningStream: true,
      supportsToolInvocations: true,
    },
    currentModeId: null,
    availableModes: [],
    pendingPermissions: [],
    persistence: null,
    title: null,
    cwd: "/workspace/paseo",
    model: null,
    parentAgentId: null,
    labels: {},
    ...overrides,
  };
}

function makeWorkspace(
  overrides: Partial<WorkspaceDescriptor> & { id: string; name: string },
): WorkspaceDescriptor {
  return {
    createdAt: null,
    lastUserMessageAt: null,
    projectId: "proj-1",
    projectDisplayName: "paseo",
    projectRootPath: "/workspace/paseo",
    workspaceDirectory: "/workspace/paseo",
    projectKind: "git",
    workspaceKind: "checkout",
    status: "done",
    statusEnteredAt: null,
    archivingAt: null,
    diffStat: null,
    scripts: [],
    ...overrides,
  };
}

function seedSession(input: {
  serverId: string;
  agents: Agent[];
  workspaces: WorkspaceDescriptor[];
}) {
  const session = {
    serverId: input.serverId,
    serverInfo: {
      serverId: input.serverId,
      hostname: "Mac",
      version: "0.19.2",
      features: { providersSnapshot: true },
    },
    agents: new Map(input.agents.map((agent) => [agent.id, agent])),
    agentDetails: new Map(),
    workspaces: new Map(input.workspaces.map((ws) => [ws.id, ws])),
  } as unknown as SessionState;

  useSessionStore.setState({
    sessions: {
      [input.serverId]: session,
    },
  });
}

function requireOption(
  options: readonly AutocompleteOption[],
  icon: AutocompleteOption["icon"],
  label: string,
): AutocompleteOption {
  const option = options.find((opt) => opt.icon === icon && opt.label === label);
  expect(option).toBeDefined();
  return option!;
}

function hasFileOption(options: readonly AutocompleteOption[]): boolean {
  return options.some((opt) => opt.icon === "file");
}

describe("buildHostAgentMentionCandidates", () => {
  it("builds same-workspace fallback members and host session candidates while excluding self/archived/background", () => {
    const ws1 = makeWorkspace({
      id: "ws-1",
      name: "paseo",
      workspaceDirectory: "/workspace/paseo",
    });
    const ws2 = makeWorkspace({
      id: "ws-2",
      name: "docs",
      workspaceDirectory: "/workspace/docs",
    });
    const agents = new Map<string, Agent>([
      ["self", makeAgent({ id: "self", serverId: "mac", workspaceId: "ws-1", title: "Self" })],
      [
        "peer-ws1",
        makeAgent({
          id: "peer-ws1",
          serverId: "mac",
          workspaceId: "ws-1",
          title: "Refactor UI",
          provider: "claude",
        }),
      ],
      [
        "peer-closed",
        makeAgent({
          id: "peer-closed",
          serverId: "mac",
          workspaceId: "ws-1",
          title: "Closed run",
          status: "closed",
        }),
      ],
      [
        "peer-ws2",
        makeAgent({
          id: "peer-ws2",
          serverId: "mac",
          workspaceId: "ws-2",
          title: "Write docs",
          cwd: "/workspace/docs",
        }),
      ],
      [
        "archived",
        makeAgent({
          id: "archived",
          serverId: "mac",
          workspaceId: "ws-1",
          title: "Archived",
          archivedAt: new Date("2026-12-05T00:00:00Z"),
        }),
      ],
      [
        "bg",
        makeAgent({
          id: "bg",
          serverId: "mac",
          workspaceId: "ws-1",
          title: "Background",
          background: true,
        }),
      ],
    ]);

    const fallbackResult = buildHostAgentMentionCandidates({
      serverId: "mac",
      currentAgentId: "self",
      currentWorkspaceId: "ws-1",
      currentCwd: "/workspace/paseo",
      agents,
      workspaces: new Map([
        ["ws-1", ws1],
        ["ws-2", ws2],
      ]),
      hasPavraStudioMembers: false,
      providerEntries: [
        { provider: "claude", status: "ready", enabled: true, label: "Claude" },
        { provider: "codex", status: "ready", enabled: true, label: "Codex" },
      ],
    });

    // Only active same-workspace peer becomes fallback member
    expect(fallbackResult.fallbackMembers.map((m) => m.label)).toEqual(["Refactor UI"]);
    expect(fallbackResult.fallbackMembers[0]?.subtitle).toBe("paseo · Claude");
    // All non-archived/non-background peers appear as session candidates
    expect(fallbackResult.agentSessions.map((s) => s.id).sort()).toEqual([
      "peer-closed",
      "peer-ws1",
      "peer-ws2",
    ]);

    // When Pavra Studio members exist, host fallback members are suppressed
    const withPavra = buildHostAgentMentionCandidates({
      serverId: "mac",
      currentAgentId: "self",
      currentWorkspaceId: "ws-1",
      currentCwd: "/workspace/paseo",
      agents,
      workspaces: new Map([
        ["ws-1", ws1],
        ["ws-2", ws2],
      ]),
      hasPavraStudioMembers: true,
    });
    expect(withPavra.fallbackMembers).toEqual([]);
    expect(withPavra.agentSessions.length).toBe(3);
  });
});

describe("useAgentAutocomplete unified @ mentions", () => {
  const providerEntries: ProviderSnapshotEntry[] = [
    {
      provider: "codex",
      status: "ready",
      enabled: true,
      label: "Codex",
      shownModels: ["gpt-5.4"],
      models: [
        { provider: "codex", id: "gpt-5.4", label: "GPT-5.4", isDefault: true },
        { provider: "codex", id: "gpt-5.3-mini", label: "GPT-5.3 Mini" },
      ],
    },
    {
      provider: "claude",
      status: "ready",
      enabled: true,
      label: "Claude",
      models: [{ provider: "claude", id: "claude-sonnet-4-6", label: "Claude Sonnet 4.6" }],
    },
  ];

  beforeEach(() => {
    mockGetDirectorySuggestions.mockReset();
    mockGetDirectorySuggestions.mockResolvedValue({
      entries: [
        { path: "src/app.tsx", kind: "file" },
        { path: "src/components", kind: "directory" },
      ],
    });

    mockPavraSource.mockReturnValue({
      studio: null,
      members: [
        {
          type: "studio_member",
          id: "agent:mac:ag-peer",
          label: "codex",
          address: "Mac/paseo/codex",
          kind: "workspace_agent",
          subtitle: "Mac · paseo",
          serverId: "mac",
          agentId: "ag-peer",
        },
        {
          type: "studio_member",
          id: "assistant:sky",
          label: "Sky",
          kind: "assistant",
          subtitle: "Spark · codex/gpt-5.4",
        },
      ],
      tasks: [
        {
          type: "session_ref",
          id: "task-9",
          title: "Audit auth",
          kind: "task",
          subtitle: "Running · Sky · Spark",
          priority: 0,
          updatedAtMs: 500,
        },
      ],
    });

    seedSession({
      serverId: "mac",
      workspaces: [
        makeWorkspace({ id: "ws-1", name: "paseo", workspaceDirectory: "/workspace/paseo" }),
      ],
      agents: [
        makeAgent({ id: "ag-self", serverId: "mac", workspaceId: "ws-1", title: "self" }),
        makeAgent({ id: "ag-other", serverId: "mac", workspaceId: "ws-1", title: "Fix tests" }),
      ],
    });
  });

  afterEach(() => {
    useSessionStore.setState({ sessions: {} });
  });

  function createWrapper() {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    queryClient.setQueryData(providersSnapshotQueryKey("mac", "/workspace/paseo"), {
      entries: providerEntries,
      fetchedAt: "2026-12-06T00:00:00Z",
    });
    const wrapper = ({ children }: { children: ReactNode }) =>
      React.createElement(QueryClientProvider, { client: queryClient }, children);
    return { queryClient, wrapper };
  }

  it("aggregates members, files, sessions/tasks, and models on @ and inserts formatted text on selection", async () => {
    const { wrapper } = createWrapper();
    const setUserInput = vi.fn();
    const onAutocompleteApplied = vi.fn();

    const { result, unmount } = renderHook(
      ({ userInput }: { userInput: string }) =>
        useAgentAutocomplete({
          userInput,
          cursorIndex: userInput.length,
          setUserInput,
          serverId: "mac",
          agentId: "ag-self",
          onAutocompleteApplied,
        }),
      {
        wrapper,
        initialProps: { userInput: "@" },
      },
    );

    expect(result.current.isVisible).toBe(true);

    // Wait for file suggestions to land alongside instant members, sessions, and models.
    await waitFor(() => {
      expect(hasFileOption(result.current.options)).toBe(true);
    });

    const icons = new Set(result.current.options.map((opt) => opt.icon));
    expect(icons.has("member")).toBe(true);
    expect(icons.has("assistant")).toBe(true);
    expect(icons.has("file")).toBe(true);
    expect(icons.has("directory")).toBe(true);
    expect(icons.has("session")).toBe(true);
    expect(icons.has("task")).toBe(true);
    expect(icons.has("model")).toBe(true);

    // Member (workspace agent) -> @<label> (<address>), no redundant tag
    const memberOption = requireOption(result.current.options, "member", "codex");
    expect(memberOption.tag).toBeUndefined();
    act(() => {
      result.current.onSelectOption(memberOption, {
        text: "ask @",
        selection: { start: 5, end: 5 },
      });
    });
    expect(setUserInput).toHaveBeenLastCalledWith("ask @codex (Mac/paseo/codex) ");

    // Member (assistant) -> @<label>, distinct singular icon, no redundant tag
    const assistantOption = requireOption(result.current.options, "assistant", "Sky");
    expect(assistantOption.tag).toBeUndefined();
    act(() => {
      result.current.onSelectOption(assistantOption, {
        text: "ping @",
        selection: { start: 6, end: 6 },
      });
    });
    expect(setUserInput).toHaveBeenLastCalledWith("ping @Sky ");

    // File -> quoted path, no redundant tag
    const fileOption = requireOption(result.current.options, "file", "src/app.tsx");
    expect(fileOption.tag).toBeUndefined();
    act(() => {
      result.current.onSelectOption(fileOption, {
        text: "read @",
        selection: { start: 6, end: 6 },
      });
    });
    expect(setUserInput).toHaveBeenLastCalledWith('read "src/app.tsx"');

    // Task -> [task:<id> "<title>"], distinct task icon, no redundant tag
    const taskOption = requireOption(result.current.options, "task", "Audit auth");
    expect(taskOption.tag).toBeUndefined();
    act(() => {
      result.current.onSelectOption(taskOption, {
        text: "see @",
        selection: { start: 5, end: 5 },
      });
    });
    expect(setUserInput).toHaveBeenLastCalledWith('see [task:task-9 "Audit auth"] ');

    // Agent session -> [session:<id> "<title>"], no redundant tag
    const sessionOption = requireOption(result.current.options, "session", "Fix tests");
    expect(sessionOption.tag).toBeUndefined();
    act(() => {
      result.current.onSelectOption(sessionOption, {
        text: "compare @",
        selection: { start: 9, end: 9 },
      });
    });
    expect(setUserInput).toHaveBeenLastCalledWith('compare [session:ag-other "Fix tests"] ');

    // Model -> @<provider>/<modelId>, provider tag + monospace model id description
    const modelOption = requireOption(result.current.options, "model", "GPT-5.4");
    expect(modelOption.tag).toBe("Codex");
    expect(modelOption.description).toBe("gpt-5.4");
    expect(modelOption.descriptionMono).toBe(true);
    act(() => {
      result.current.onSelectOption(modelOption, {
        text: "use @",
        selection: { start: 5, end: 5 },
      });
    });
    expect(setUserInput).toHaveBeenLastCalledWith("use @codex/gpt-5.4 ");
    expect(onAutocompleteApplied).toHaveBeenCalledTimes(6);
    unmount();
  });

  it("supports category prefixes without firing file search for non-file categories and shows category-specific empty states", () => {
    const { wrapper } = createWrapper();
    const setUserInput = vi.fn();

    const { result, rerender, unmount } = renderHook(
      ({ userInput }: { userInput: string }) =>
        useAgentAutocomplete({
          userInput,
          cursorIndex: userInput.length,
          setUserInput,
          serverId: "mac",
          agentId: "ag-self",
        }),
      {
        wrapper,
        initialProps: { userInput: "@m:" },
      },
    );

    expect(result.current.isVisible).toBe(true);
    expect(result.current.status).toBeNull();
    expect(
      result.current.options.every((opt) => opt.icon === "member" || opt.icon === "assistant"),
    ).toBe(true);
    expect(mockGetDirectorySuggestions).not.toHaveBeenCalled();

    act(() => {
      rerender({ userInput: "@m:nobody" });
    });
    expect(result.current.options).toEqual([]);
    expect(result.current.status).toEqual({ kind: "empty", message: "No members found" });

    act(() => {
      rerender({ userInput: "@model:gpt" });
    });
    expect(result.current.options.every((opt) => opt.icon === "model")).toBe(true);
    expect(result.current.options.some((opt) => opt.label === "GPT-5.4")).toBe(true);

    act(() => {
      rerender({ userInput: "@model:unknown-xyz" });
    });
    expect(result.current.status).toEqual({ kind: "empty", message: "No models found" });

    act(() => {
      rerender({ userInput: "@s:nothing-matches" });
    });
    expect(result.current.status).toEqual({ kind: "empty", message: "No sessions or tasks found" });
    expect(mockGetDirectorySuggestions).not.toHaveBeenCalled();
    unmount();
  });
});
