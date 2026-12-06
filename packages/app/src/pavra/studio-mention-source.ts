import { useCallback, useMemo, useSyncExternalStore } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { getHostRuntimeStore } from "@/runtime/host-runtime";
import { useSessionStore, type Agent, type WorkspaceDescriptor } from "@/stores/session-store";
import type { HostProfile } from "@/types/host-connection";
import type {
  SessionRefMentionCandidate,
  StudioMemberMentionCandidate,
} from "@/utils/studio-mention-options";
import {
  normalizeWorkspaceOpaqueId,
  normalizeWorkspacePath,
  resolveWorkspaceMapKeyByIdentity,
} from "@/utils/workspace-identity";
import type {
  ChatStatePayload as ChatState,
  Peer,
  Studio,
  Task,
} from "../../../../extensions/pavra/shared/contracts";
import { studioKey } from "./model";
import { usePavraView } from "./store";
import { isLiveTask, taskTitle } from "./task-view";

export interface PavraStudioSessionSlice {
  agents: ReadonlyMap<string, Agent>;
  workspaces: ReadonlyMap<string, WorkspaceDescriptor>;
}

export interface ExtractPavraStudioMentionSourceInput {
  chatState: ChatState | undefined;
  coordinatorId: string;
  serverId: string;
  workspaceId: string | null | undefined;
  cwd?: string | null;
  agentId: string;
  sessions: Readonly<Record<string, PavraStudioSessionSlice | undefined>> | undefined;
  hostLabels: Readonly<Record<string, string>>;
}

export interface PavraStudioMentionSource {
  studio: Studio | null;
  members: StudioMemberMentionCandidate[];
  tasks: SessionRefMentionCandidate[];
}

export interface UsePavraStudioMentionSourceInput {
  serverId: string;
  workspaceId: string | null | undefined;
  cwd?: string | null;
  agentId: string;
  enabled: boolean;
}

const EMPTY_PAVRA_MENTION_SOURCE: PavraStudioMentionSource = {
  studio: null,
  members: [],
  tasks: [],
};

const EMPTY_HOSTS: readonly HostProfile[] = [];
const MAX_TASK_CANDIDATES = 30;

const TASK_STATUS_LABEL: Readonly<Record<Task["status"], string>> = {
  queued: "Queued",
  creating: "Starting",
  running: "Running",
  attention: "Needs approval",
  completed: "Completed",
  failed: "Failed",
  cancelled: "Cancelled",
  unknown: "Reconnecting",
};

function addressSegment(value: string): string {
  return value.trim().replace(/[/\s]+/g, "-") || "-";
}

function parseAgentPeerKey(key: string): { serverId: string; agentId: string } | null {
  if (!key.startsWith("agent:")) return null;
  const rest = key.slice("agent:".length);
  const split = rest.indexOf(":");
  if (split <= 0 || split === rest.length - 1) return null;
  return { serverId: rest.slice(0, split), agentId: rest.slice(split + 1) };
}

function resolveBindingWorkspaceId(
  bindingWorkspaceId: string,
  workspaces: ReadonlyMap<string, WorkspaceDescriptor> | undefined,
): string {
  const normalized = normalizeWorkspaceOpaqueId(bindingWorkspaceId) ?? bindingWorkspaceId;
  if (!workspaces) return normalized;
  return (
    resolveWorkspaceMapKeyByIdentity({
      workspaces: workspaces as Map<string, WorkspaceDescriptor>,
      workspaceId: normalized,
    }) ?? normalized
  );
}

function findCurrentStudio(input: {
  studios: readonly Studio[];
  serverId: string;
  workspaceId: string | null;
  cwdPath: string | null;
  sessionWorkspaces: ReadonlyMap<string, WorkspaceDescriptor> | undefined;
}): Studio | null {
  if (!input.serverId) return null;

  const candidateWorkspaceIds = new Set<string>();
  if (input.workspaceId) {
    candidateWorkspaceIds.add(input.workspaceId);
    const resolved = resolveBindingWorkspaceId(input.workspaceId, input.sessionWorkspaces);
    candidateWorkspaceIds.add(resolved);
    const descriptor = input.sessionWorkspaces?.get(resolved);
    if (descriptor?.id) {
      candidateWorkspaceIds.add(descriptor.id);
    }
  }
  if (input.cwdPath && input.sessionWorkspaces) {
    for (const [key, workspace] of input.sessionWorkspaces) {
      if (normalizeWorkspacePath(workspace.workspaceDirectory) === input.cwdPath) {
        candidateWorkspaceIds.add(key);
        candidateWorkspaceIds.add(workspace.id);
      }
    }
  }
  if (candidateWorkspaceIds.size === 0) return null;

  for (const studio of input.studios) {
    if (studio.status !== "active") continue;
    for (const bound of studio.workspaces) {
      if (bound.serverId !== input.serverId) continue;
      const resolvedBound = resolveBindingWorkspaceId(bound.workspaceId, input.sessionWorkspaces);
      if (
        candidateWorkspaceIds.has(bound.workspaceId) ||
        candidateWorkspaceIds.has(resolvedBound)
      ) {
        return studio;
      }
    }
  }
  return null;
}

function agentMatchesBinding(
  agent: Agent,
  bindingWorkspaceId: string,
  resolvedWorkspaceKey: string,
  workspaceDescriptor: WorkspaceDescriptor | undefined,
): boolean {
  if (agent.workspaceId) {
    const normalizedAgentWs = normalizeWorkspaceOpaqueId(agent.workspaceId) ?? agent.workspaceId;
    if (normalizedAgentWs === bindingWorkspaceId || normalizedAgentWs === resolvedWorkspaceKey) {
      return true;
    }
    if (workspaceDescriptor && normalizedAgentWs === workspaceDescriptor.id) {
      return true;
    }
    return false;
  }

  const descriptorDir = normalizeWorkspacePath(workspaceDescriptor?.workspaceDirectory);
  const agentDir = normalizeWorkspacePath(agent.cwd);
  return Boolean(descriptorDir && agentDir && descriptorDir === agentDir);
}

function resolvePeerIdentity(peer: Peer): {
  serverId: string | undefined;
  agentId: string | undefined;
  agentKey: string | null;
} {
  const parsedKey = parseAgentPeerKey(peer.key);
  const serverId = parsedKey?.serverId ?? peer.serverId;
  const agentId = parsedKey?.agentId;
  return {
    serverId,
    agentId,
    agentKey: serverId && agentId ? `${serverId}\0${agentId}` : null,
  };
}

function addPeerRecordMember(
  peer: Peer | null | undefined,
  currentServerId: string,
  currentAgentId: string,
  seenAgentKeys: Set<string>,
  seenAddresses: Set<string>,
  members: StudioMemberMentionCandidate[],
): void {
  if (!peer || peer.kind !== "agent") return;
  const address = peer.address?.trim();
  if (!address) return;

  const identity = resolvePeerIdentity(peer);
  if (identity.serverId === currentServerId && identity.agentId === currentAgentId) {
    return;
  }

  const addressKey = address.toLowerCase();
  if (
    (identity.agentKey && seenAgentKeys.has(identity.agentKey)) ||
    seenAddresses.has(addressKey)
  ) {
    return;
  }
  if (identity.agentKey) seenAgentKeys.add(identity.agentKey);
  seenAddresses.add(addressKey);

  const addressParts = address.split("/");
  const machineLabel = peer.machine?.trim() || addressParts[0];
  const workspaceName = addressParts.length >= 3 ? addressParts[1] : undefined;
  const label = peer.name.trim() || addressParts[addressParts.length - 1] || peer.key;
  const subtitle = [machineLabel, workspaceName].filter(Boolean).join(" · ") || address;

  members.push({
    type: "studio_member",
    id: peer.key,
    label,
    address,
    kind: "workspace_agent",
    machineLabel,
    workspaceName,
    subtitle,
    serverId: identity.serverId,
    agentId: identity.agentId,
  });
}

function collectBoundWorkspaceMembers(input: {
  studio: Studio;
  serverId: string;
  agentId: string;
  sessions: Readonly<Record<string, PavraStudioSessionSlice | undefined>> | undefined;
  hostLabels: Readonly<Record<string, string>>;
  seenAgentKeys: Set<string>;
  seenAddresses: Set<string>;
  members: StudioMemberMentionCandidate[];
}): void {
  for (const binding of input.studio.workspaces) {
    const machineLabel = input.hostLabels[binding.serverId] ?? binding.serverId;
    const bindingSession = input.sessions?.[binding.serverId];
    if (!bindingSession) continue;

    const resolvedKey = resolveBindingWorkspaceId(binding.workspaceId, bindingSession.workspaces);
    const workspaceDescriptor = bindingSession.workspaces.get(resolvedKey);

    for (const agent of bindingSession.agents.values()) {
      if (agent.archivedAt != null || agent.background) continue;
      if (binding.serverId === input.serverId && agent.id === input.agentId) continue;
      if (!agentMatchesBinding(agent, binding.workspaceId, resolvedKey, workspaceDescriptor)) {
        continue;
      }

      const agentKey = `${binding.serverId}\0${agent.id}`;
      if (input.seenAgentKeys.has(agentKey)) continue;
      input.seenAgentKeys.add(agentKey);

      const label = agent.title?.trim() || agent.id.slice(0, 8);
      const address = [machineLabel, binding.name, label].map(addressSegment).join("/");
      input.seenAddresses.add(address.toLowerCase());

      input.members.push({
        type: "studio_member",
        id: `agent:${binding.serverId}:${agent.id}`,
        label,
        address,
        kind: "workspace_agent",
        machineLabel,
        workspaceName: binding.name,
        subtitle: `${machineLabel} · ${binding.name}`,
        serverId: binding.serverId,
        agentId: agent.id,
      });
    }
  }
}

function collectLinkedAssistantMembers(input: {
  studio: Studio;
  coordinatorId: string;
  assistantsById: ReadonlyMap<string, ChatState["assistants"][number]>;
  hostLabels: Readonly<Record<string, string>>;
  members: StudioMemberMentionCandidate[];
}): void {
  const seenAssistantIds = new Set<string>();
  for (const assistantId of input.studio.assistantIds ?? []) {
    if (seenAssistantIds.has(assistantId)) continue;
    seenAssistantIds.add(assistantId);
    const assistant = input.assistantsById.get(assistantId);
    if (!assistant) continue;

    const assistantServerId = assistant.serverId ?? input.coordinatorId;
    const machineLabel = assistantServerId
      ? (input.hostLabels[assistantServerId] ?? assistantServerId)
      : undefined;
    const subtitle = [machineLabel, assistant.provider].filter(Boolean).join(" · ") || undefined;

    input.members.push({
      type: "studio_member",
      id: `assistant:${assistant.id}`,
      label: assistant.name,
      kind: "assistant",
      machineLabel,
      subtitle,
      serverId: assistantServerId || undefined,
    });
  }
}

function taskRelevanceRank(input: {
  task: Task;
  serverId: string;
  workspaceId: string | null;
  cwdPath: string | null;
  studioWorkspaceKeys: ReadonlySet<string>;
  linkedAssistantIds: ReadonlySet<string>;
}): number {
  const { task } = input;
  const matchesCurrentWorkspace =
    (task.execution?.serverId === input.serverId &&
      Boolean(input.workspaceId) &&
      task.execution.workspaceId === input.workspaceId) ||
    (task.serverId === input.serverId &&
      Boolean(input.cwdPath) &&
      normalizeWorkspacePath(task.directory) === input.cwdPath);
  if (matchesCurrentWorkspace) return 0;

  const matchesStudio =
    (task.execution !== null && input.studioWorkspaceKeys.has(studioKey(task.execution))) ||
    input.linkedAssistantIds.has(task.assistantId);
  if (matchesStudio) return 1;

  if (isLiveTask(task)) return 2;
  return 3;
}

function collectStudioTaskCandidates(input: {
  tasks: readonly Task[];
  studio: Studio | null;
  serverId: string;
  workspaceId: string | null;
  cwdPath: string | null;
  agentId: string;
  assistantsById: ReadonlyMap<string, ChatState["assistants"][number]>;
  hostLabels: Readonly<Record<string, string>>;
}): SessionRefMentionCandidate[] {
  const studioWorkspaceKeys = new Set(
    (input.studio?.workspaces ?? []).map((workspace) => studioKey(workspace)),
  );
  const linkedAssistantIds = new Set(input.studio?.assistantIds ?? []);

  const rankedTasks = input.tasks
    .filter(
      (task) =>
        !(task.execution?.serverId === input.serverId && task.execution.agentId === input.agentId),
    )
    .map((task) => ({
      task,
      relevance: taskRelevanceRank({
        task,
        serverId: input.serverId,
        workspaceId: input.workspaceId,
        cwdPath: input.cwdPath,
        studioWorkspaceKeys,
        linkedAssistantIds,
      }),
      live: isLiveTask(task),
    }))
    .sort((a, b) => {
      if (a.relevance !== b.relevance) return a.relevance - b.relevance;
      if (a.live !== b.live) return Number(b.live) - Number(a.live);
      return b.task.createdAt - a.task.createdAt;
    })
    .slice(0, MAX_TASK_CANDIDATES);

  return rankedTasks.map(({ task, relevance, live }) => {
    const budgetStopped = task.status === "cancelled" && task.stopReason === "budget";
    const statusLabel = budgetStopped ? "Budget reached" : TASK_STATUS_LABEL[task.status];
    const assistantName = input.assistantsById.get(task.assistantId)?.name;
    const machineLabel = input.hostLabels[task.serverId] ?? task.serverId;
    const subtitle = [statusLabel, assistantName, machineLabel].filter(Boolean).join(" · ");

    return {
      type: "session_ref",
      id: task.id,
      title: taskTitle(task),
      kind: "task",
      statusLabel,
      subtitle,
      priority: relevance <= 1 || live ? 0 : 2,
      updatedAtMs: task.createdAt,
      serverId: task.execution?.serverId ?? task.serverId,
      agentId: task.execution?.agentId,
    };
  });
}

export function extractPavraStudioMentionSource(
  input: ExtractPavraStudioMentionSourceInput,
): PavraStudioMentionSource {
  const { chatState, coordinatorId, serverId, agentId, sessions, hostLabels } = input;
  if (!chatState) {
    return EMPTY_PAVRA_MENTION_SOURCE;
  }

  const normalizedWorkspaceId = normalizeWorkspaceOpaqueId(input.workspaceId);
  const cwdPath = normalizeWorkspacePath(input.cwd);
  const studio = findCurrentStudio({
    studios: chatState.studios ?? [],
    serverId,
    workspaceId: normalizedWorkspaceId,
    cwdPath,
    sessionWorkspaces: sessions?.[serverId]?.workspaces,
  });

  const assistantsById = new Map(
    chatState.assistants.map((assistant) => [assistant.id, assistant]),
  );
  const members: StudioMemberMentionCandidate[] = [];

  if (studio) {
    const seenAgentKeys = new Set<string>();
    const seenAddresses = new Set<string>();
    collectBoundWorkspaceMembers({
      studio,
      serverId,
      agentId,
      sessions,
      hostLabels,
      seenAgentKeys,
      seenAddresses,
      members,
    });

    // Fall back to Studio peer records for remote bound workspaces not directly loaded in sessionStore.
    for (const record of chatState.peerMessages ?? []) {
      if (record.ledger !== "studio" || record.studioId !== studio.id) continue;
      addPeerRecordMember(record.sender, serverId, agentId, seenAgentKeys, seenAddresses, members);
      addPeerRecordMember(
        record.recipient,
        serverId,
        agentId,
        seenAgentKeys,
        seenAddresses,
        members,
      );
    }

    collectLinkedAssistantMembers({
      studio,
      coordinatorId,
      assistantsById,
      hostLabels,
      members,
    });
  }

  const tasks = collectStudioTaskCandidates({
    tasks: chatState.tasks,
    studio,
    serverId,
    workspaceId: normalizedWorkspaceId,
    cwdPath,
    agentId,
    assistantsById,
    hostLabels,
  });

  return { studio, members, tasks };
}

function noopUnsubscribe(): void {}

/**
 * Reads Pavra's cached Chat ledger (`["pavra", coordinatorId]`) without modifying
 * upstream `WorkspaceScreen` props. When `enabled` is false, holds zero subscriptions.
 */
export function usePavraStudioMentionSource(
  input: UsePavraStudioMentionSourceInput,
): PavraStudioMentionSource {
  const { serverId, workspaceId, cwd, agentId, enabled } = input;
  const queryClient = useQueryClient();
  const coordinatorId = usePavraView((state) => (enabled ? state.coordinatorId : ""));

  const subscribeChatState = useCallback(
    (onStoreChange: () => void) => {
      if (!enabled || !coordinatorId) return noopUnsubscribe;
      return queryClient.getQueryCache().subscribe((event) => {
        const key = event.query.queryKey;
        if (Array.isArray(key) && key[0] === "pavra" && key[1] === coordinatorId) {
          onStoreChange();
        }
      });
    },
    [coordinatorId, enabled, queryClient],
  );

  const getChatStateSnapshot = useCallback(
    () =>
      enabled && coordinatorId
        ? queryClient.getQueryData<ChatState>(["pavra", coordinatorId])
        : undefined,
    [coordinatorId, enabled, queryClient],
  );

  const chatState = useSyncExternalStore(subscribeChatState, getChatStateSnapshot, () => undefined);

  const sessions = useSessionStore((state) => (enabled ? state.sessions : undefined));

  const subscribeHosts = useCallback(
    (onStoreChange: () => void) => {
      if (!enabled) return noopUnsubscribe;
      return getHostRuntimeStore().subscribeHostList(onStoreChange);
    },
    [enabled],
  );
  const getHostsSnapshot = useCallback(
    (): readonly HostProfile[] => (enabled ? getHostRuntimeStore().getHosts() : EMPTY_HOSTS),
    [enabled],
  );
  const hosts = useSyncExternalStore(subscribeHosts, getHostsSnapshot, () => EMPTY_HOSTS);

  const hostLabels = useMemo<Record<string, string>>(() => {
    if (!enabled || hosts.length === 0) return {};
    return Object.fromEntries(hosts.map((host) => [host.serverId, host.label]));
  }, [enabled, hosts]);

  return useMemo(() => {
    if (!enabled) return EMPTY_PAVRA_MENTION_SOURCE;
    return extractPavraStudioMentionSource({
      chatState,
      coordinatorId,
      serverId,
      workspaceId,
      cwd,
      agentId,
      sessions,
      hostLabels,
    });
  }, [
    agentId,
    chatState,
    coordinatorId,
    cwd,
    enabled,
    hostLabels,
    serverId,
    sessions,
    workspaceId,
  ]);
}
