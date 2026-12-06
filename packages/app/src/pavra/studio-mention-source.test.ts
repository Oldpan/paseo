/**
 * @vitest-environment jsdom
 */
import React, { type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import type { Agent, WorkspaceDescriptor } from "@/stores/session-store";
import { useSessionStore } from "@/stores/session-store";
import type { ChatStatePayload as ChatState } from "../../../../extensions/pavra/shared/contracts";
import { EMPTY_CHAT_STATE } from "./model";
import { usePavraView } from "./store";
import {
  extractPavraStudioMentionSource,
  usePavraStudioMentionSource,
  type PavraStudioSessionSlice,
} from "./studio-mention-source";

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

function buildSampleChatState(): ChatState {
  return {
    ...EMPTY_CHAT_STATE,
    generation: "gen-1",
    cursor: 12,
    assistants: [
      {
        id: "11111111-1111-4111-8111-111111111111",
        name: "Sky",
        provider: "codex/gpt-5.4",
        persona: "Reviewer",
        serverId: "spark",
      },
      {
        id: "22222222-2222-4222-8222-222222222222",
        name: "Unlinked",
        provider: "claude/claude-sonnet-4-6",
        persona: "Other",
      },
    ],
    studios: [
      {
        id: "studio-archived",
        name: "Old Studio",
        status: "archived",
        workspaces: [{ serverId: "mac", workspaceId: "ws-mac", name: "paseo" }],
        assistantIds: ["22222222-2222-4222-8222-222222222222"],
        createdAt: 100,
      },
      {
        id: "studio-active",
        name: "Core Studio",
        status: "active",
        workspaces: [
          { serverId: "mac", workspaceId: "ws-mac", name: "paseo" },
          { serverId: "spark", workspaceId: "ws-spark", name: "api server" },
        ],
        assistantIds: ["11111111-1111-4111-8111-111111111111"],
        createdAt: 200,
      },
    ],
    peerMessages: [
      {
        id: "pm-1",
        ledger: "studio",
        kind: "message",
        studioId: "studio-active",
        sender: {
          key: "agent:remote:ag-remote",
          kind: "agent",
          name: "remote-worker",
          serverId: "remote",
          machine: "LinuxBox",
          address: "LinuxBox/worker/remote-worker",
        },
        recipient: {
          key: "agent:mac:ag-self",
          kind: "agent",
          name: "self",
          serverId: "mac",
          machine: "Mac",
          address: "Mac/paseo/self",
        },
        text: "Ready for sync",
        replyTo: null,
        status: "accepted",
        createdAt: 300,
      },
    ],
    tasks: [
      {
        id: "task-self",
        conversationId: "conv-1",
        assistantId: "11111111-1111-4111-8111-111111111111",
        prompt: "Self execution task",
        serverId: "mac",
        directory: "/workspace/paseo",
        provider: "codex/gpt-5.4",
        isolation: "directory",
        status: "running",
        execution: { serverId: "mac", workspaceId: "ws-mac", agentId: "ag-self" },
        accepted: true,
        error: null,
        createdAt: 900,
        deadline: 9999,
      },
      {
        id: "task-ws",
        conversationId: "conv-1",
        assistantId: "11111111-1111-4111-8111-111111111111",
        title: "Verify auth middleware",
        prompt: "Check token expiry",
        serverId: "mac",
        directory: "/workspace/paseo",
        provider: "codex/gpt-5.4",
        isolation: "worktree",
        status: "running",
        execution: { serverId: "mac", workspaceId: "ws-mac", agentId: "ag-task-1" },
        accepted: true,
        error: null,
        createdAt: 400,
        deadline: 9999,
      },
      {
        id: "task-old",
        conversationId: "conv-2",
        assistantId: "22222222-2222-4222-8222-222222222222",
        prompt: "Old completed cleanup\nMore lines",
        serverId: "spark",
        directory: "/other/repo",
        provider: "claude/claude-sonnet-4-6",
        isolation: "directory",
        status: "completed",
        execution: null,
        accepted: true,
        error: null,
        createdAt: 800,
        deadline: 9999,
      },
    ],
  };
}

describe("extractPavraStudioMentionSource", () => {
  it("extracts active Studio workspace agents, remote peer fallback, linked assistants, and prioritized tasks", () => {
    const macWs = makeWorkspace({
      id: "ws-mac",
      name: "paseo",
      workspaceDirectory: "/workspace/paseo",
    });
    const sparkWs = makeWorkspace({
      id: "ws-spark",
      name: "api server",
      workspaceDirectory: "/workspace/api",
    });

    const sessions: Record<string, PavraStudioSessionSlice> = {
      mac: {
        workspaces: new Map([["ws-mac", macWs]]),
        agents: new Map([
          [
            "ag-self",
            makeAgent({ id: "ag-self", serverId: "mac", workspaceId: "ws-mac", title: "self" }),
          ],
          [
            "ag-peer-local",
            makeAgent({
              id: "ag-peer-local",
              serverId: "mac",
              workspaceId: "ws-mac",
              title: "codex review",
            }),
          ],
          [
            "ag-archived",
            makeAgent({
              id: "ag-archived",
              serverId: "mac",
              workspaceId: "ws-mac",
              title: "archived-bot",
              archivedAt: new Date("2026-12-05T00:00:00Z"),
            }),
          ],
          [
            "ag-bg",
            makeAgent({
              id: "ag-bg",
              serverId: "mac",
              workspaceId: "ws-mac",
              title: "chat-exec",
              background: true,
            }),
          ],
        ]),
      },
      spark: {
        workspaces: new Map([["ws-spark", sparkWs]]),
        agents: new Map([
          [
            "ag-spark-1",
            makeAgent({
              id: "ag-spark-1",
              serverId: "spark",
              workspaceId: "ws-spark",
              title: "grok",
            }),
          ],
        ]),
      },
    };

    const result = extractPavraStudioMentionSource({
      chatState: buildSampleChatState(),
      coordinatorId: "spark",
      serverId: "mac",
      workspaceId: "ws-mac",
      cwd: "/workspace/paseo",
      agentId: "ag-self",
      sessions,
      hostLabels: { mac: "Mac", spark: "Spark" },
    });

    expect(result.studio?.id).toBe("studio-active");

    // Members: local workspace peer, cross-machine Studio peer, peer-record fallback, and linked assistant.
    // Self, archived, background, and unlinked assistants are excluded.
    expect(
      result.members.map((m) => ({
        id: m.id,
        label: m.label,
        address: m.address,
        kind: m.kind,
        subtitle: m.subtitle,
      })),
    ).toEqual([
      {
        id: "agent:mac:ag-peer-local",
        label: "codex review",
        address: "Mac/paseo/codex-review",
        kind: "workspace_agent",
        subtitle: "Mac · paseo",
      },
      {
        id: "agent:spark:ag-spark-1",
        label: "grok",
        address: "Spark/api-server/grok",
        kind: "workspace_agent",
        subtitle: "Spark · api server",
      },
      {
        id: "agent:remote:ag-remote",
        label: "remote-worker",
        address: "LinuxBox/worker/remote-worker",
        kind: "workspace_agent",
        subtitle: "LinuxBox · worker",
      },
      {
        id: "assistant:11111111-1111-4111-8111-111111111111",
        label: "Sky",
        address: undefined,
        kind: "assistant",
        subtitle: "Spark · codex/gpt-5.4",
      },
    ]);

    // Tasks: self execution excluded; workspace-scoped running task sorts before newer unrelated completed task.
    expect(
      result.tasks.map((task) => ({
        id: task.id,
        title: task.title,
        priority: task.priority,
        statusLabel: task.statusLabel,
      })),
    ).toEqual([
      {
        id: "task-ws",
        title: "Verify auth middleware",
        priority: 0,
        statusLabel: "Running",
      },
      {
        id: "task-old",
        title: "Old completed cleanup",
        priority: 2,
        statusLabel: "Completed",
      },
    ]);
  });

  it("returns empty members when workspace is not bound to any active Studio, while still exposing tasks", () => {
    const result = extractPavraStudioMentionSource({
      chatState: buildSampleChatState(),
      coordinatorId: "spark",
      serverId: "mac",
      workspaceId: "ws-unbound",
      cwd: "/other/unbound",
      agentId: "ag-1",
      sessions: {},
      hostLabels: { mac: "Mac", spark: "Spark" },
    });

    expect(result.studio).toBeNull();
    expect(result.members).toEqual([]);
    expect(result.tasks.length).toBe(3);
  });
});

describe("usePavraStudioMentionSource", () => {
  afterEach(() => {
    usePavraView.setState({ coordinatorId: "" });
    useSessionStore.setState({ sessions: {} });
  });

  it("reads cached ChatState from TanStack QueryCache reactively when enabled and stays inert when disabled", () => {
    const queryClient = new QueryClient();
    const coordinatorId = "spark";
    usePavraView.setState({ coordinatorId });

    const wrapper = ({ children }: { children: ReactNode }) =>
      React.createElement(QueryClientProvider, { client: queryClient }, children);

    const { result, rerender, unmount } = renderHook(
      ({ enabled }: { enabled: boolean }) =>
        usePavraStudioMentionSource({
          serverId: "mac",
          workspaceId: "ws-mac",
          cwd: "/workspace/paseo",
          agentId: "ag-self",
          enabled,
        }),
      {
        wrapper,
        initialProps: { enabled: false },
      },
    );

    expect(result.current.members).toEqual([]);
    expect(result.current.tasks).toEqual([]);

    act(() => {
      rerender({ enabled: true });
    });
    expect(result.current.studio).toBeNull();

    act(() => {
      queryClient.setQueryData(["pavra", coordinatorId], buildSampleChatState());
    });

    expect(result.current.studio?.id).toBe("studio-active");
    expect(result.current.members.some((member) => member.label === "Sky")).toBe(true);
    expect(result.current.tasks.some((task) => task.id === "task-ws")).toBe(true);
    unmount();
  });
});
