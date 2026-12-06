import { lstat, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, test } from "vitest";

import { createTestLogger } from "../../../test-utils/test-logger.js";
import { runGitCommand } from "../../../utils/run-git-command.js";
import { ensureAgentLoaded, loadAgentHistory } from "../agent-loading.js";
import { AgentManager, type AgentManagerEvent } from "../agent-manager.js";
import {
  RewindNotAppliedError,
  type AgentCapabilityFlags,
  type AgentClient,
  type AgentPersistenceHandle,
  type AgentProvider,
  type AgentSession,
  type AgentSessionConfig,
  type FetchCatalogOptions,
} from "../agent-sdk-types.js";
import { AgentStorage } from "../agent-storage.js";
import { AgentTimeline } from "../timeline/index.js";
import { DeferredTimelineBackend } from "../timeline/testing.js";
import { GitCheckpointStore } from "./git-checkpoint-store.js";
import { RewindCapabilityError } from "./rewind.js";
import { FakeRewindSession, REWIND_TEST_CAPABILITIES } from "./test-rewind-session.js";

class FakeRewindClient implements AgentClient {
  readonly provider = "claude";
  readonly capabilities = REWIND_TEST_CAPABILITIES;

  readonly resumedSessionIds: string[] = [];

  constructor(readonly session: FakeRewindSession) {}

  async createSession(_config: AgentSessionConfig): Promise<AgentSession> {
    return this.session;
  }

  async resumeSession(handle: AgentPersistenceHandle): Promise<AgentSession> {
    this.resumedSessionIds.push(handle.sessionId);
    return this.session;
  }

  async fetchCatalog(_options: FetchCatalogOptions) {
    return { models: [], modes: [] };
  }

  async isAvailable() {
    return true;
  }
}

/** Agent storage on a real directory whose next save can be made to fail. */
class FlakyAgentStorage extends AgentStorage {
  failNextSave = false;

  override async applySnapshot(...args: Parameters<AgentStorage["applySnapshot"]>) {
    if (this.failNextSave) {
      this.failNextSave = false;
      throw new Error("No space left on device");
    }
    return super.applySnapshot(...args);
  }
}

const storageDirs: string[] = [];
afterEach(async () => {
  await Promise.all(storageDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

async function createFlakyStorage(): Promise<FlakyAgentStorage> {
  const dir = await mkdtemp(join(tmpdir(), "paseo-rewind-storage-"));
  storageDirs.push(dir);
  return new FlakyAgentStorage(dir, createTestLogger());
}

async function createRewindHarness(
  session = new FakeRewindSession(),
  options: { registry?: AgentStorage } = {},
) {
  const backend = new DeferredTimelineBackend();
  const client = new FakeRewindClient(session);
  const manager = new AgentManager({
    clients: { claude: client },
    logger: createTestLogger(),
    idFactory: () => "00000000-0000-4000-8000-000000000901",
    timeline: new AgentTimeline(backend),
    registry: options.registry,
  });
  const agent = await manager.createAgent({ provider: "claude", cwd: process.cwd() }, undefined, {
    workspaceId: undefined,
  });
  return { manager, session, client, backend, agentId: agent.id };
}

/** What the Reload agent action does for a loaded agent. */
async function reloadAgent(manager: AgentManager, agentId: string) {
  await manager.reloadAgentSession(agentId);
  return manager.reconcileProviderHistory(agentId);
}

/** A conversation the provider answers, with no history before Paseo's first prompt. */
async function createConversationHarness(options: { registry?: AgentStorage } = {}) {
  const session = new FakeRewindSession();
  session.holdTurns = false;
  session.history = [];
  const harness = await createRewindHarness(session, options);
  const events: AgentManagerEvent[] = [];
  harness.manager.subscribe((event) => events.push(event), {
    agentId: harness.agentId,
    replayState: false,
  });
  async function prompt(text: string): Promise<void> {
    for await (const _event of harness.manager.streamAgent(harness.agentId, text, {
      clientMessageId: text,
    })) {
      // Drain the turn.
    }
    await harness.manager.flush();
  }
  async function activeTexts(): Promise<string[]> {
    const page = await harness.manager.fetchTimeline(harness.agentId, { limit: 0 });
    return page.rows.map((row) =>
      row.item.type === "user_message" || row.item.type === "assistant_message"
        ? row.item.text
        : row.item.type,
    );
  }
  function retirements() {
    return events.filter((event) => event.type === "timeline_retirement");
  }
  return { ...harness, events, prompt, activeTexts, retirements };
}

describe("AgentManager conversation rewind", () => {
  test("A, B, rewind B, C keeps A, stores B outside the conversation, and shows C once", async () => {
    const harness = await createConversationHarness();
    const { manager, agentId, session, backend } = harness;
    await harness.prompt("A");
    await harness.prompt("B");
    const before = await manager.fetchTimeline(agentId, { limit: 0 });

    await manager.rewind(agentId, "B", "conversation");
    await harness.prompt("C");

    expect(session.recordedRewinds).toEqual([{ mode: "conversation", messageId: "provider-2" }]);
    expect(await harness.activeTexts()).toEqual(["A", "reply to A", "C", "reply to C"]);
    expect(backend.retiredRows({ agentId }).map((row) => row.item)).toEqual([
      expect.objectContaining({ type: "user_message", text: "B" }),
      expect.objectContaining({ type: "assistant_message", text: "reply to B" }),
    ]);
    const after = await manager.fetchTimeline(agentId, { limit: 0 });
    expect(after.epoch).toBe(before.epoch);
    expect(after.retirementCount).toBe(1);
    expect(harness.retirements()).toEqual([
      {
        type: "timeline_retirement",
        agentId,
        epoch: before.epoch,
        seq: before.window.nextSeq,
        retireFromSeq: before.rows[2]!.seqStart,
        retirementCount: 1,
      },
    ]);
    // The provider history is not read back; the retirement is the only change.
    expect(session.historyReadCount).toBe(0);
  });

  test("a reader at the end of B catches up through the retirement to C", async () => {
    const harness = await createConversationHarness();
    const { manager, agentId } = harness;
    await harness.prompt("A");
    await harness.prompt("B");
    const loaded = await manager.fetchTimeline(agentId, { limit: 0 });

    await manager.rewind(agentId, "B", "conversation");
    await harness.prompt("C");

    const page = await manager.fetchTimeline(agentId, {
      direction: "after",
      cursor: { epoch: loaded.epoch, seq: loaded.endSeq! },
      limit: 50,
    });
    expect(page.reset).toBe(false);
    expect(page.retirements).toEqual([
      { seq: loaded.window.nextSeq, retireFromSeq: loaded.rows[2]!.seqStart },
    ]);
    expect(page.rows.map((row) => row.item)).toEqual([
      expect.objectContaining({ type: "user_message", text: "C" }),
      expect.objectContaining({ type: "assistant_message", text: "reply to C" }),
    ]);
  });

  test("repeating the rewind of B after C fails without calling the provider or touching C", async () => {
    const harness = await createConversationHarness();
    const { manager, agentId, session } = harness;
    await harness.prompt("A");
    await harness.prompt("B");
    await manager.rewind(agentId, "B", "conversation");
    await harness.prompt("C");

    await expect(manager.rewind(agentId, "B", "conversation")).rejects.toThrow(
      "The message to rewind to is no longer in the conversation",
    );

    expect(session.recordedRewinds).toHaveLength(1);
    expect(harness.retirements()).toHaveLength(1);
    expect(await harness.activeTexts()).toEqual(["A", "reply to A", "C", "reply to C"]);
  });

  test("repeating a rewind does not cancel the turn that is running", async () => {
    const harness = await createConversationHarness();
    const { manager, agentId, session } = harness;
    await harness.prompt("A");
    await harness.prompt("B");
    await manager.rewind(agentId, "B", "conversation");
    session.holdTurns = true;
    const run = manager.streamAgent(agentId, "C", { clientMessageId: "C" });
    await run.next();

    await expect(manager.rewind(agentId, "B", "conversation")).rejects.toThrow(
      "The message to rewind to is no longer in the conversation",
    );

    expect(session.aborted).toBe(false);
    expect(manager.getAgent(agentId)?.lifecycle).toBe("running");
  });

  test("the provider's retained boundary decides what retires", async () => {
    const harness = await createConversationHarness();
    const { manager, agentId, session } = harness;
    await harness.prompt("A");
    await harness.prompt("B");
    await harness.prompt("C");
    // The provider can only fork after A, so B goes with C.
    session.nextRewind = {
      kind: "applied",
      cut: { kind: "after", retainedMessageId: "provider-1" },
    };

    await manager.rewind(agentId, "C", "conversation");

    expect(await harness.activeTexts()).toEqual(["A", "reply to A"]);
  });

  test("a failure the provider reports as not applied keeps the conversation", async () => {
    const harness = await createConversationHarness();
    const { manager, agentId, session } = harness;
    await harness.prompt("A");
    await harness.prompt("B");
    session.nextRewind = { kind: "not_applied", message: "No checkpoint for this message" };

    await expect(manager.rewind(agentId, "B", "conversation")).rejects.toThrow(
      "No checkpoint for this message",
    );
    await harness.prompt("C");

    expect(harness.retirements()).toEqual([]);
    expect(await harness.activeTexts()).toEqual([
      "A",
      "reply to A",
      "B",
      "reply to B",
      "C",
      "reply to C",
    ]);
  });

  test("an unknown outcome refuses prompts and further rewinds without calling the provider again", async () => {
    const harness = await createConversationHarness();
    const { manager, agentId, session } = harness;
    await harness.prompt("A");
    await harness.prompt("B");
    session.nextRewind = { kind: "unknown", applied: true };

    const unknown = "Paseo could not confirm whether the conversation was rewound.";
    await expect(manager.rewind(agentId, "B", "conversation")).rejects.toThrow(unknown);
    await expect(harness.prompt("C")).rejects.toThrow(unknown);
    await expect(manager.rewind(agentId, "A", "conversation")).rejects.toThrow(unknown);

    expect(session.recordedRewinds).toHaveLength(1);
    expect(harness.retirements()).toEqual([]);
    // The refused prompt stays in the conversation with the reason, like any refused prompt.
    expect(await harness.activeTexts()).toEqual([
      "A",
      "reply to A",
      "B",
      "reply to B",
      "C",
      `[System Error] ${unknown} Reload the agent to check, or fork the chat from an earlier message.`,
    ]);
  });

  test("archiving and unarchiving after A, B, rewind B, C keeps C and leaves B retired", async () => {
    const registry = await createFlakyStorage();
    const harness = await createConversationHarness({ registry });
    const { manager, agentId, session, client } = harness;
    const loader = { agentManager: manager, agentStorage: registry, logger: createTestLogger() };
    await harness.prompt("A");
    await harness.prompt("B");
    await manager.rewind(agentId, "B", "conversation");
    await harness.prompt("C");
    const before = await manager.fetchTimeline(agentId, { limit: 0 });

    await manager.archiveAgent(agentId);

    // The archived chat reads from its stored history, without starting the provider.
    expect(manager.getAgent(agentId)).toBeNull();
    expect(await loadAgentHistory(agentId, loader)).toMatchObject({ kind: "stored" });
    expect(await manager.fetchTimeline(agentId, { limit: 0 })).toEqual(before);
    expect(client.resumedSessionIds).toEqual([]);

    // Unarchive, as the refresh request runs it: load the agent, then reconcile its history.
    await manager.unarchiveSnapshot(agentId);
    await ensureAgentLoaded(agentId, loader);
    expect(await manager.reconcileProviderHistory(agentId)).toEqual({ kind: "unchanged" });
    await harness.prompt("D");

    expect(client.resumedSessionIds).toHaveLength(1);
    expect(await harness.activeTexts()).toEqual([
      "A",
      "reply to A",
      "C",
      "reply to C",
      "D",
      "reply to D",
    ]);
    expect(await manager.fetchTimeline(agentId, { limit: 0 })).toMatchObject({
      epoch: before.epoch,
      retirementCount: 1,
    });
    expect(harness.retirements()).toHaveLength(1);
    expect(session.recordedRewinds).toHaveLength(1);
  });

  test("reloading settles an unknown outcome the provider history proves applied", async () => {
    const harness = await createConversationHarness();
    const { manager, agentId, session } = harness;
    await harness.prompt("A");
    await harness.prompt("B");
    session.nextRewind = { kind: "unknown", applied: true };
    await expect(manager.rewind(agentId, "B", "conversation")).rejects.toThrow();

    await reloadAgent(manager, agentId);
    await harness.prompt("C");

    expect(session.recordedRewinds).toHaveLength(1);
    expect(harness.retirements()).toHaveLength(1);
    expect(await harness.activeTexts()).toEqual(["A", "reply to A", "C", "reply to C"]);
  });

  test("a restarted daemon whose stored history holds an unknown outcome settles it on resume", async () => {
    const registry = await createFlakyStorage();
    const harness = await createConversationHarness({ registry });
    const { manager, agentId, session, client, backend } = harness;
    await harness.prompt("A");
    await harness.prompt("B");
    session.nextRewind = { kind: "unknown", applied: true };
    await expect(manager.rewind(agentId, "B", "conversation")).rejects.toThrow();
    await manager.closeAgent(agentId);
    await manager.flush();

    // The next daemon reads the same stored history; only construction differs.
    const restarted = new AgentManager({
      clients: { claude: client },
      logger: createTestLogger(),
      timeline: new AgentTimeline(backend),
      registry,
    });
    await ensureAgentLoaded(agentId, {
      agentManager: restarted,
      agentStorage: registry,
      logger: createTestLogger(),
    });
    for await (const _event of restarted.streamAgent(agentId, "C", { clientMessageId: "C" })) {
      // Drain the turn.
    }
    await restarted.flush();

    expect(session.recordedRewinds).toHaveLength(1);
    const page = await restarted.fetchTimeline(agentId, { limit: 0 });
    expect(page.rows.map((row) => ("text" in row.item ? row.item.text : row.item.type))).toEqual([
      "A",
      "reply to A",
      "C",
      "reply to C",
    ]);
    expect(page.retirementCount).toBe(1);
    await restarted.closeAgent(agentId);
    await restarted.flush();
    await registry.flush();
  });

  test("a restarted daemon keeps the provider children it listed and the ones a rewind retired", async () => {
    const registry = await createFlakyStorage();
    const harness = await createConversationHarness({ registry });
    const { manager, agentId, session, client, backend } = harness;
    session.subagentPrompts.add("A").add("B");
    await harness.prompt("A");
    await harness.prompt("B");
    await manager.rewind(agentId, "B", "conversation");
    await manager.closeAgent(agentId);
    await manager.flush();

    // The next daemon reads the same stored history; only construction differs.
    const restarted = new AgentManager({
      clients: { claude: client },
      logger: createTestLogger(),
      timeline: new AgentTimeline(backend),
      registry,
    });
    await ensureAgentLoaded(agentId, {
      agentManager: restarted,
      agentStorage: registry,
      logger: createTestLogger(),
    });
    const listed = async () =>
      (await restarted.listProviderSubagents(agentId)).map((child) => child.id);
    const childTexts = async (subagentId: string) =>
      (await restarted.fetchProviderSubagentTimeline(agentId, subagentId)).rows.map((row) =>
        "text" in row.item ? row.item.text : row.item.type,
      );

    expect(await listed()).toEqual(["child-of-A"]);
    expect(await childTexts("child-of-A")).toEqual(["working on A"]);
    expect(await childTexts("child-of-B")).toEqual(["working on B"]);

    // The provider's history still holds the rewound child; importing it must not bring it back.
    session.history.push(
      { type: "user_message", text: "C", messageId: "C" },
      { type: "assistant_message", text: "continued outside Paseo" },
    );
    session.historySubagentEvents = [
      {
        type: "provider_subagent",
        provider: "claude",
        event: { type: "upsert", id: "child-of-B", toolCallId: "call-2", status: "completed" },
      },
      {
        type: "provider_subagent",
        provider: "claude",
        event: {
          type: "timeline",
          id: "child-of-B",
          item: { type: "assistant_message", text: "late output" },
        },
      },
    ];
    expect(await reloadAgent(restarted, agentId)).toEqual({ kind: "appended" });
    expect((await restarted.getTimeline(agentId)).slice(-2)).toMatchObject([
      { type: "user_message", text: "C" },
      { type: "assistant_message", text: "continued outside Paseo" },
    ]);

    expect(await listed()).toEqual(["child-of-A"]);
    expect(await childTexts("child-of-B")).toEqual(["working on B"]);

    await restarted.closeAgent(agentId);
    await restarted.deleteAgentState(agentId);
    await restarted.flush();
    const stored = new AgentTimeline(backend);
    expect(await stored.describe({ agentId })).toBeNull();
    expect(await stored.describe({ agentId, subagentId: "child-of-A" })).toBeNull();
    expect(await stored.describe({ agentId, subagentId: "child-of-B" })).toBeNull();
    await registry.flush();
  });

  test("reloading settles an unknown outcome the provider history proves unchanged", async () => {
    const harness = await createConversationHarness();
    const { manager, agentId, session } = harness;
    await harness.prompt("A");
    await harness.prompt("B");
    session.nextRewind = { kind: "unknown", applied: false };
    await expect(manager.rewind(agentId, "B", "conversation")).rejects.toThrow();

    await reloadAgent(manager, agentId);
    await harness.prompt("C");

    expect(harness.retirements()).toEqual([]);
    expect(await harness.activeTexts()).toEqual([
      "A",
      "reply to A",
      "B",
      "reply to B",
      "C",
      "reply to C",
    ]);
  });

  test("reloading keeps the rewind unresolved when the provider history proves nothing", async () => {
    const harness = await createConversationHarness();
    const { manager, agentId, session } = harness;
    await harness.prompt("A");
    await harness.prompt("B");
    session.nextRewind = { kind: "unknown", applied: true };
    await expect(manager.rewind(agentId, "B", "conversation")).rejects.toThrow();
    // A provider that replays no history leaves nothing to compare.
    session.history = [];

    await reloadAgent(manager, agentId);

    await expect(harness.prompt("C")).rejects.toThrow(
      "Paseo could not confirm whether the conversation was rewound.",
    );
    // The reload did not wipe the conversation.
    expect((await harness.activeTexts()).slice(0, 5)).toEqual([
      "A",
      "reply to A",
      "B",
      "reply to B",
      "C",
    ]);
    expect(harness.retirements()).toEqual([]);
  });

  test("a prompt refused while the rewind is unresolved does not change what the reload judges", async () => {
    const harness = await createConversationHarness();
    const { manager, agentId, session } = harness;
    await harness.prompt("A");
    await harness.prompt("B");
    session.nextRewind = { kind: "unknown", applied: true };
    await expect(manager.rewind(agentId, "B", "conversation")).rejects.toThrow();
    // Refused before reaching the provider, so the provider history has no C.
    await expect(harness.prompt("C")).rejects.toThrow();

    await reloadAgent(manager, agentId);
    await harness.prompt("D");

    expect(harness.retirements()).toHaveLength(1);
    expect(await harness.activeTexts()).toEqual(["A", "reply to A", "D", "reply to D"]);
  });

  test("a prompt refused while the rewind is unresolved stays when the reload proves no change", async () => {
    const harness = await createConversationHarness();
    const { manager, agentId, session } = harness;
    await harness.prompt("A");
    await harness.prompt("B");
    session.nextRewind = { kind: "unknown", applied: false };
    await expect(manager.rewind(agentId, "B", "conversation")).rejects.toThrow();
    await expect(harness.prompt("C")).rejects.toThrow();

    await reloadAgent(manager, agentId);
    await harness.prompt("D");

    expect(harness.retirements()).toEqual([]);
    expect(await harness.activeTexts()).toEqual([
      "A",
      "reply to A",
      "B",
      "reply to B",
      "C",
      expect.stringContaining("[System Error] Paseo could not confirm"),
      "D",
      "reply to D",
    ]);
  });

  test("a rewind whose save failed is committed by a reload that resumes the rewound session", async () => {
    const registry = await createFlakyStorage();
    const harness = await createConversationHarness({ registry });
    const { manager, agentId, session, client } = harness;
    await harness.prompt("A");
    await harness.prompt("B");
    const before = await manager.fetchTimeline(agentId, { limit: 0 });
    // The provider continues the rewound conversation in a new session, then the save fails.
    session.sessionIdAfterRewind = "rewound-session";
    registry.failNextSave = true;
    await expect(manager.rewind(agentId, "B", "conversation")).rejects.toThrow(
      "No space left on device",
    );
    expect(harness.retirements()).toEqual([]);

    await reloadAgent(manager, agentId);
    await harness.prompt("C");

    expect(client.resumedSessionIds).toEqual(["rewound-session"]);
    expect((await registry.get(agentId))?.persistence?.sessionId).toBe("rewound-session");
    // The reload committed the recorded cut on the same timeline, without judging the replay:
    // its one history read is the reconcile after the rewind settled.
    expect(session.recordedRewinds).toHaveLength(1);
    expect(session.historyReadCount).toBe(1);
    expect(harness.retirements()).toEqual([
      expect.objectContaining({ epoch: before.epoch, retireFromSeq: before.rows[2]!.seqStart }),
    ]);
    expect(await harness.activeTexts()).toEqual(["A", "reply to A", "C", "reply to C"]);
  });

  test("a rewind whose save failed is committed by the next prompt without a reload", async () => {
    const registry = await createFlakyStorage();
    const harness = await createConversationHarness({ registry });
    const { manager, agentId, session } = harness;
    await harness.prompt("A");
    await harness.prompt("B");
    session.sessionIdAfterRewind = "rewound-session";
    registry.failNextSave = true;
    await expect(manager.rewind(agentId, "B", "conversation")).rejects.toThrow();

    await harness.prompt("C");

    expect(session.recordedRewinds).toHaveLength(1);
    expect((await registry.get(agentId))?.persistence?.sessionId).toBe("rewound-session");
    expect(await harness.activeTexts()).toEqual(["A", "reply to A", "C", "reply to C"]);
  });

  test("a rewind the provider finishes without reporting its cut settles from the resumed history", async () => {
    const harness = await createConversationHarness();
    const { manager, agentId, session, client } = harness;
    await harness.prompt("A");
    await harness.prompt("B");
    const before = await manager.fetchTimeline(agentId, { limit: 0 });
    session.nextRewind = { kind: "unreported", applied: true };

    await manager.rewind(agentId, "B", "conversation");
    await harness.prompt("C");

    expect(session.recordedRewinds).toHaveLength(1);
    expect(client.resumedSessionIds).toEqual(["fake-rewind-session"]);
    expect(harness.retirements()).toEqual([
      expect.objectContaining({ epoch: before.epoch, retireFromSeq: before.rows[2]!.seqStart }),
    ]);
    expect(await harness.activeTexts()).toEqual(["A", "reply to A", "C", "reply to C"]);
  });

  test("a rewind the provider reports finished but did not apply keeps the conversation", async () => {
    const harness = await createConversationHarness();
    const { manager, agentId, session } = harness;
    await harness.prompt("A");
    await harness.prompt("B");
    session.nextRewind = { kind: "unreported", applied: false };

    await expect(manager.rewind(agentId, "B", "conversation")).rejects.toBeInstanceOf(
      RewindNotAppliedError,
    );
    await harness.prompt("C");

    expect(harness.retirements()).toEqual([]);
    expect(await harness.activeTexts()).toEqual([
      "A",
      "reply to A",
      "B",
      "reply to B",
      "C",
      "reply to C",
    ]);
  });

  test("a rewind the provider finishes without reporting stays unresolved when its history proves nothing", async () => {
    const harness = await createConversationHarness();
    const { manager, agentId, session } = harness;
    await harness.prompt("A");
    session.nextRewind = { kind: "unreported", applied: true };

    // Rewinding the only prompt leaves an empty history, which may also mean no replay.
    const unknown = "Paseo could not confirm whether the conversation was rewound.";
    await expect(manager.rewind(agentId, "A", "conversation")).rejects.toThrow(unknown);
    await expect(harness.prompt("B")).rejects.toThrow(unknown);

    expect(harness.retirements()).toEqual([]);
  });

  test("retires the provider subagent a rewound turn spawned, and keeps the others", async () => {
    const harness = await createConversationHarness();
    const { manager, agentId, session } = harness;
    session.subagentPrompts.add("A").add("B");
    await harness.prompt("A");
    await harness.prompt("B");
    await manager.flush();
    expect((await manager.listProviderSubagents(agentId)).map((child) => child.id)).toEqual([
      "child-of-A",
      "child-of-B",
    ]);

    await manager.rewind(agentId, "B", "conversation");

    expect((await manager.listProviderSubagents(agentId)).map((child) => child.id)).toEqual([
      "child-of-A",
    ]);
    expect(
      harness.events.flatMap((event) =>
        event.type === "provider_subagent" && event.event.type === "remove" ? [event.event] : [],
      ),
    ).toEqual([{ type: "remove", parentAgentId: agentId, subagentId: "child-of-B" }]);
  });

  test("rewinding files leaves the conversation as it is", async () => {
    const harness = await createConversationHarness();
    const { manager, agentId, session } = harness;
    await harness.prompt("A");
    await harness.prompt("B");

    await manager.rewind(agentId, "B", "files");

    expect(session.recordedRewinds).toEqual([{ mode: "files", messageId: "provider-2" }]);
    expect(harness.retirements()).toEqual([]);
    expect(await harness.activeTexts()).toEqual(["A", "reply to A", "B", "reply to B"]);
    expect(session.historyReadCount).toBe(0);
  });
});

describe("AgentManager rewind run ownership", () => {
  test("aborts an in-flight turn before rewinding", async () => {
    const { manager, session, agentId } = await createRewindHarness();
    const run = manager.streamAgent(agentId, "keep working");
    await run.next();

    await manager.rewind(agentId, "message-1", "files");

    expect(session.aborted).toBe(true);
    expect(session.recordedRewinds).toEqual([{ mode: "files", messageId: "message-1" }]);
  });

  test("does not rewind when the in-flight turn rejects cancellation", async () => {
    class RejectingInterruptSession extends FakeRewindSession {
      override async interrupt(): Promise<void> {
        throw new Error("provider still owns the active turn");
      }
    }

    const { manager, session, agentId } = await createRewindHarness(
      new RejectingInterruptSession(),
    );
    const run = manager.streamAgent(agentId, "keep working");
    await run.next();

    await expect(manager.rewind(agentId, "message-1", "files")).rejects.toThrow(
      `Cannot rewind agent ${agentId} because its active run cancellation was not acknowledged`,
    );
    expect(session.recordedRewinds).toEqual([]);
    expect(manager.getAgent(agentId)).toMatchObject({
      lifecycle: "running",
      activeForegroundTurnId: "turn-1",
    });
  });

  test("blocks new prompts immediately and until the rewind settles", async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    class GatedRewindSession extends FakeRewindSession {
      override async revertFiles(input: { messageId: string }): Promise<void> {
        await gate;
        await super.revertFiles(input);
      }
    }
    const { manager, agentId } = await createRewindHarness(new GatedRewindSession());

    const rewind = manager.rewind(agentId, "message-1", "files");

    expect(() => manager.streamAgent(agentId, "too early")).toThrow(
      `Agent ${agentId} already has an active run`,
    );

    release();
    await rewind;
  });
});

const CODEX_STYLE_CAPABILITIES: AgentCapabilityFlags = {
  ...REWIND_TEST_CAPABILITIES,
  supportsRewindConversation: true,
  supportsRewindFiles: false,
  supportsRewindBoth: false,
};

const NO_REWIND_CAPABILITIES: AgentCapabilityFlags = {
  ...REWIND_TEST_CAPABILITIES,
  supportsRewindConversation: false,
  supportsRewindFiles: false,
  supportsRewindBoth: false,
};

class ConfigurableRewindSession implements AgentSession {
  readonly provider: AgentProvider;
  readonly capabilities: AgentCapabilityFlags;
  readonly id: string;
  private readonly inner = new FakeRewindSession();

  revertConversation?: AgentSession["revertConversation"];
  revertFiles?: AgentSession["revertFiles"];
  revertBoth?: AgentSession["revertBoth"];

  constructor(options: {
    provider: AgentProvider;
    capabilities: AgentCapabilityFlags;
    holdTurns?: boolean;
  }) {
    this.provider = options.provider;
    this.capabilities = options.capabilities;
    this.id = this.inner.id;
    this.inner.holdTurns = options.holdTurns ?? false;
    this.inner.history = [];
    if (options.capabilities.supportsRewindConversation) {
      this.revertConversation = (input) => this.inner.revertConversation(input);
    }
    if (options.capabilities.supportsRewindFiles) {
      this.revertFiles = (input) => this.inner.revertFiles(input);
    }
    if (options.capabilities.supportsRewindBoth) {
      this.revertBoth = (input) => this.inner.revertBoth(input);
    }
  }

  get recordedRewinds() {
    return this.inner.recordedRewinds;
  }

  set nextRewind(outcome: FakeRewindSession["nextRewind"]) {
    this.inner.nextRewind = outcome;
  }

  run() {
    return this.inner.run();
  }

  startTurn(
    prompt: Parameters<AgentSession["startTurn"]>[0],
    options?: Parameters<AgentSession["startTurn"]>[1],
  ) {
    return this.inner.startTurn(prompt, options);
  }

  subscribe(callback: Parameters<AgentSession["subscribe"]>[0]) {
    return this.inner.subscribe(callback);
  }

  streamHistory() {
    return this.inner.streamHistory();
  }

  async getRuntimeInfo() {
    return { provider: this.provider, sessionId: this.id };
  }

  getAvailableModes() {
    return this.inner.getAvailableModes();
  }

  getCurrentMode() {
    return this.inner.getCurrentMode();
  }

  setMode() {
    return this.inner.setMode();
  }

  getPendingPermissions() {
    return this.inner.getPendingPermissions();
  }

  respondToPermission(
    requestId: Parameters<AgentSession["respondToPermission"]>[0],
    response: Parameters<AgentSession["respondToPermission"]>[1],
  ) {
    return this.inner.respondToPermission(requestId, response);
  }

  describePersistence(): AgentPersistenceHandle {
    return { provider: this.provider, sessionId: this.inner.persistedSessionId };
  }

  interrupt() {
    return this.inner.interrupt();
  }

  close() {
    return this.inner.close();
  }
}

class MultiSessionRewindClient implements AgentClient {
  readonly capabilities: AgentCapabilityFlags;
  private index = 0;

  constructor(
    readonly provider: AgentProvider,
    private readonly sessions: readonly ConfigurableRewindSession[],
  ) {
    this.capabilities = sessions[0]!.capabilities;
  }

  async createSession(_config: AgentSessionConfig): Promise<AgentSession> {
    const session = this.sessions[Math.min(this.index, this.sessions.length - 1)]!;
    this.index += 1;
    return session;
  }

  async resumeSession(_handle: AgentPersistenceHandle): Promise<AgentSession> {
    return this.sessions[0]!;
  }

  async fetchCatalog(_options: FetchCatalogOptions) {
    return { models: [], modes: [] };
  }

  async isAvailable() {
    return true;
  }
}

const TEST_GIT_ENV = {
  GIT_AUTHOR_NAME: "Test User",
  GIT_AUTHOR_EMAIL: "test@example.com",
  GIT_COMMITTER_NAME: "Test User",
  GIT_COMMITTER_EMAIL: "test@example.com",
};

async function runTestGit(cwd: string, args: string[]): Promise<string> {
  const result = await runGitCommand(args, { cwd, envOverlay: TEST_GIT_ENV });
  return result.stdout.trim();
}

async function createTempGitWorkspace(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "paseo-rewind-git-"));
  storageDirs.push(dir);
  await runTestGit(dir, ["init"]);
  await writeFile(join(dir, ".gitignore"), "node_modules/\n.env\n");
  await writeFile(join(dir, "app.ts"), "export const stage = 'initial';\n");
  await runTestGit(dir, ["add", "-A"]);
  await runTestGit(dir, ["-c", "commit.gpgsign=false", "commit", "-m", "initial"]);
  await mkdir(join(dir, "node_modules/pkg"), { recursive: true });
  await writeFile(join(dir, "node_modules/pkg/index.js"), "module.exports = 'dep';\n");
  await writeFile(join(dir, ".env"), "SECRET=initial\n");
  return dir;
}

async function createTempNonGitWorkspace(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "paseo-rewind-nongit-"));
  storageDirs.push(dir);
  await writeFile(join(dir, "app.ts"), "export const stage = 'initial';\n");
  return dir;
}

async function pathExists(filePath: string): Promise<boolean> {
  try {
    await lstat(filePath);
    return true;
  } catch {
    return false;
  }
}

async function drainPrompt(
  manager: AgentManager,
  agentId: string,
  text: string,
  clientMessageId = text,
): Promise<void> {
  for await (const _event of manager.streamAgent(agentId, text, { clientMessageId })) {
    // Drain the turn.
  }
  await manager.flush();
}

async function activeTimelineTexts(manager: AgentManager, agentId: string): Promise<string[]> {
  const page = await manager.fetchTimeline(agentId, { limit: 0 });
  return page.rows.map((row) =>
    row.item.type === "user_message" || row.item.type === "assistant_message"
      ? row.item.text
      : row.item.type,
  );
}

describe("AgentManager Git checkpoint rewind", () => {
  test("projects files and both rewind capabilities according to git worktree and conversation rewind support", async () => {
    const gitRepo = await createTempGitWorkspace();
    const nonGitDir = await createTempNonGitWorkspace();
    let idCounter = 0;

    const codexGitSession = new ConfigurableRewindSession({
      provider: "codex",
      capabilities: CODEX_STYLE_CAPABILITIES,
    });
    const codexNonGitSession = new ConfigurableRewindSession({
      provider: "codex",
      capabilities: CODEX_STYLE_CAPABILITIES,
    });
    const acpGitSession = new ConfigurableRewindSession({
      provider: "acp",
      capabilities: NO_REWIND_CAPABILITIES,
    });

    const manager = new AgentManager({
      clients: {
        codex: new MultiSessionRewindClient("codex", [codexGitSession, codexNonGitSession]),
        acp: new MultiSessionRewindClient("acp", [acpGitSession]),
      },
      logger: createTestLogger(),
      idFactory: () => `00000000-0000-4000-8000-0000000009${String(++idCounter).padStart(2, "0")}`,
      timeline: new AgentTimeline(new DeferredTimelineBackend()),
    });

    const codexInGit = await manager.createAgent({ provider: "codex", cwd: gitRepo }, undefined, {
      workspaceId: undefined,
    });
    const codexOutsideGit = await manager.createAgent(
      { provider: "codex", cwd: nonGitDir },
      undefined,
      { workspaceId: undefined },
    );
    const acpInGit = await manager.createAgent({ provider: "acp", cwd: gitRepo }, undefined, {
      workspaceId: undefined,
    });

    expect(codexInGit.capabilities).toMatchObject({
      supportsRewindConversation: true,
      supportsRewindFiles: true,
      supportsRewindBoth: true,
    });
    expect(codexOutsideGit.capabilities).toMatchObject({
      supportsRewindConversation: true,
      supportsRewindFiles: false,
      supportsRewindBoth: false,
    });
    expect(acpInGit.capabilities).toMatchObject({
      supportsRewindConversation: false,
      supportsRewindFiles: true,
      supportsRewindBoth: false,
    });
  });

  test("Codex-style provider rewinds files and both via hidden git refs while preserving ignored files and git history", async () => {
    const gitRepo = await createTempGitWorkspace();
    const workspaceChanges: string[] = [];
    const session = new ConfigurableRewindSession({
      provider: "codex",
      capabilities: CODEX_STYLE_CAPABILITIES,
    });
    const manager = new AgentManager({
      clients: { codex: new MultiSessionRewindClient("codex", [session]) },
      logger: createTestLogger(),
      idFactory: () => "00000000-0000-4000-8000-000000000910",
      timeline: new AgentTimeline(new DeferredTimelineBackend()),
      onWorkspaceStateMayHaveChanged: ({ cwd }) => workspaceChanges.push(cwd),
    });

    const agent = await manager.createAgent({ provider: "codex", cwd: gitRepo }, undefined, {
      workspaceId: undefined,
    });
    const headBefore = await runTestGit(gitRepo, ["rev-parse", "HEAD"]);
    const logBefore = await runTestGit(gitRepo, ["log", "--oneline"]);

    // Turn A edits app.ts and creates a.txt.
    await drainPrompt(manager, agent.id, "A");
    await writeFile(join(gitRepo, "app.ts"), "export const stage = 'after-A';\n");
    await writeFile(join(gitRepo, "a.txt"), "created during A\n");

    // Turn B edits app.ts, deletes a.txt, creates b.txt, and modifies ignored files.
    await drainPrompt(manager, agent.id, "B");
    await writeFile(join(gitRepo, "app.ts"), "export const stage = 'after-B';\n");
    await rm(join(gitRepo, "a.txt"));
    await writeFile(join(gitRepo, "b.txt"), "created during B\n");
    await writeFile(join(gitRepo, ".env"), "SECRET=updated\n");
    await writeFile(join(gitRepo, "node_modules/pkg/extra.js"), "module.exports = 'keep';\n");

    // 1. Rewind files only to before B: conversation stays intact, files revert to after-A.
    await manager.rewind(agent.id, "B", "files");

    expect(session.recordedRewinds).toEqual([]);
    expect(await activeTimelineTexts(manager, agent.id)).toEqual([
      "A",
      "reply to A",
      "B",
      "reply to B",
    ]);
    expect(await readFile(join(gitRepo, "app.ts"), "utf8")).toBe(
      "export const stage = 'after-A';\n",
    );
    expect(await readFile(join(gitRepo, "a.txt"), "utf8")).toBe("created during A\n");
    expect(await pathExists(join(gitRepo, "b.txt"))).toBe(false);
    expect(await readFile(join(gitRepo, ".env"), "utf8")).toBe("SECRET=updated\n");
    expect(await readFile(join(gitRepo, "node_modules/pkg/extra.js"), "utf8")).toBe(
      "module.exports = 'keep';\n",
    );
    expect(workspaceChanges).toEqual([gitRepo]);

    // Re-apply Turn B edits, then fail conversation rewind during `both` — files must stay untouched.
    await writeFile(join(gitRepo, "app.ts"), "export const stage = 'after-B-again';\n");
    await writeFile(join(gitRepo, "b.txt"), "recreated during B\n");
    session.nextRewind = { kind: "not_applied", message: "provider refused conversation rewind" };

    await expect(manager.rewind(agent.id, "B", "both")).rejects.toThrow(
      "provider refused conversation rewind",
    );
    expect(await readFile(join(gitRepo, "app.ts"), "utf8")).toBe(
      "export const stage = 'after-B-again';\n",
    );
    expect(await pathExists(join(gitRepo, "b.txt"))).toBe(true);

    // 2. Rewind both to before B: conversation rewinds first, then files restore to after-A.
    await manager.rewind(agent.id, "B", "both");

    expect(session.recordedRewinds).toEqual([
      { mode: "conversation", messageId: "provider-2" },
      { mode: "conversation", messageId: "provider-2" },
    ]);
    expect(await activeTimelineTexts(manager, agent.id)).toEqual(["A", "reply to A"]);
    expect(await readFile(join(gitRepo, "app.ts"), "utf8")).toBe(
      "export const stage = 'after-A';\n",
    );
    expect(await pathExists(join(gitRepo, "b.txt"))).toBe(false);
    expect(await runTestGit(gitRepo, ["rev-parse", "HEAD"])).toBe(headBefore);
    expect(await runTestGit(gitRepo, ["log", "--oneline"])).toBe(logBefore);

    // 3. Deleting the agent removes its hidden checkpoint refs.
    const refsBeforeDelete = await runTestGit(gitRepo, [
      "for-each-ref",
      "--format=%(refname)",
      `refs/paseo/checkpoints/${agent.id}/`,
    ]);
    expect(refsBeforeDelete.split("\n").filter(Boolean)).toHaveLength(2);

    await manager.closeAgent(agent.id);
    await manager.deleteAgentState(agent.id);

    const refsAfterDelete = await runTestGit(gitRepo, [
      "for-each-ref",
      "--format=%(refname)",
      `refs/paseo/checkpoints/${agent.id}/`,
    ]);
    expect(refsAfterDelete).toBe("");
  });

  test("refuses both rewind before touching files when provider lacks conversation rewind, while allowing files rewind", async () => {
    const gitRepo = await createTempGitWorkspace();
    const session = new ConfigurableRewindSession({
      provider: "acp",
      capabilities: NO_REWIND_CAPABILITIES,
    });
    const manager = new AgentManager({
      clients: { acp: new MultiSessionRewindClient("acp", [session]) },
      logger: createTestLogger(),
      idFactory: () => "00000000-0000-4000-8000-000000000911",
      timeline: new AgentTimeline(new DeferredTimelineBackend()),
    });

    const agent = await manager.createAgent({ provider: "acp", cwd: gitRepo }, undefined, {
      workspaceId: undefined,
    });
    await drainPrompt(manager, agent.id, "A");
    await writeFile(join(gitRepo, "app.ts"), "export const stage = 'modified';\n");

    await expect(manager.rewind(agent.id, "A", "both")).rejects.toBeInstanceOf(
      RewindCapabilityError,
    );
    expect(await readFile(join(gitRepo, "app.ts"), "utf8")).toBe(
      "export const stage = 'modified';\n",
    );

    await manager.rewind(agent.id, "A", "files");
    expect(await readFile(join(gitRepo, "app.ts"), "utf8")).toBe(
      "export const stage = 'initial';\n",
    );
  });

  test("rejects files and both rewind while another active agent runs in the same repository or subdirectory", async () => {
    const gitRepo = await createTempGitWorkspace();
    const subDir = join(gitRepo, "packages/sub");
    await mkdir(subDir, { recursive: true });
    const wtBase = await mkdtemp(join(tmpdir(), "paseo-rewind-wt-"));
    storageDirs.push(wtBase);
    const otherWorktree = join(wtBase, "wt-2");
    await runTestGit(gitRepo, ["worktree", "add", "-b", "wt-other", otherWorktree]);

    let idCounter = 0;
    const primarySession = new ConfigurableRewindSession({
      provider: "codex",
      capabilities: CODEX_STYLE_CAPABILITIES,
      holdTurns: false,
    });
    const rivalSession = new ConfigurableRewindSession({
      provider: "codex",
      capabilities: CODEX_STYLE_CAPABILITIES,
      holdTurns: true,
    });
    const separateWorktreeSession = new ConfigurableRewindSession({
      provider: "codex",
      capabilities: CODEX_STYLE_CAPABILITIES,
      holdTurns: true,
    });

    const manager = new AgentManager({
      clients: {
        codex: new MultiSessionRewindClient("codex", [
          primarySession,
          rivalSession,
          separateWorktreeSession,
        ]),
      },
      logger: createTestLogger(),
      idFactory: () => `00000000-0000-4000-8000-00000000092${++idCounter}`,
      timeline: new AgentTimeline(new DeferredTimelineBackend()),
    });

    const primary = await manager.createAgent({ provider: "codex", cwd: gitRepo }, undefined, {
      workspaceId: undefined,
    });
    const rival = await manager.createAgent({ provider: "codex", cwd: subDir }, undefined, {
      workspaceId: undefined,
    });
    const separateWorktreeAgent = await manager.createAgent(
      { provider: "codex", cwd: otherWorktree },
      undefined,
      { workspaceId: undefined },
    );

    await drainPrompt(manager, primary.id, "A");
    await writeFile(join(gitRepo, "app.ts"), "export const stage = 'dirty';\n");

    // Start rival agent actively running in a subdirectory of the same Git repo.
    const rivalRun = manager.streamAgent(rival.id, "working in subdir", {
      clientMessageId: "rival-1",
    });
    await rivalRun.next();

    await expect(manager.rewind(primary.id, "A", "files")).rejects.toThrow(
      "Cannot rewind files while another active agent is running in the same repository",
    );
    await expect(manager.rewind(primary.id, "A", "both")).rejects.toThrow(
      "Cannot rewind files while another active agent is running in the same repository",
    );
    expect(primarySession.recordedRewinds).toEqual([]);
    expect(await readFile(join(gitRepo, "app.ts"), "utf8")).toBe("export const stage = 'dirty';\n");

    // Stop the rival agent in the same repo, and start an active agent in a separate linked worktree.
    await manager.cancelRun(rival.id);
    const otherWtRun = manager.streamAgent(separateWorktreeAgent.id, "working elsewhere", {
      clientMessageId: "wt-1",
    });
    await otherWtRun.next();

    // Active agent in a separate worktree does not conflict with primary's working tree.
    await manager.rewind(primary.id, "A", "files");
    expect(await readFile(join(gitRepo, "app.ts"), "utf8")).toBe(
      "export const stage = 'initial';\n",
    );

    await manager.cancelRun(separateWorktreeAgent.id);
  });

  test("logs warning and continues prompt when git checkpoint capture fails", async () => {
    const gitRepo = await createTempGitWorkspace();
    const session = new ConfigurableRewindSession({
      provider: "codex",
      capabilities: CODEX_STYLE_CAPABILITIES,
    });

    class FailingCaptureStore extends GitCheckpointStore {
      override async captureBeforeTurn(): Promise<never> {
        throw new Error("simulated git lock failure");
      }
    }

    const manager = new AgentManager({
      clients: { codex: new MultiSessionRewindClient("codex", [session]) },
      logger: createTestLogger(),
      idFactory: () => "00000000-0000-4000-8000-000000000930",
      timeline: new AgentTimeline(new DeferredTimelineBackend()),
      gitCheckpointStore: new FailingCaptureStore(),
    });

    const agent = await manager.createAgent({ provider: "codex", cwd: gitRepo }, undefined, {
      workspaceId: undefined,
    });

    await drainPrompt(manager, agent.id, "A");
    expect(await activeTimelineTexts(manager, agent.id)).toEqual(["A", "reply to A"]);
  });
});
