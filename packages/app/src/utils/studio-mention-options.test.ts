import type { ProviderSnapshotEntry } from "@getpaseo/protocol/agent-types";
import { describe, expect, it } from "vitest";
import {
  applyStudioMentionReplacement,
  buildModelMentionCandidates,
  formatStudioMentionReplacement,
  parseStudioMentionQuery,
  rankStudioMentionCandidates,
  type ModelRefMentionCandidate,
  type SessionRefMentionCandidate,
  type StudioMemberMentionCandidate,
  type WorkspaceEntryMentionCandidate,
} from "./studio-mention-options";

describe("parseStudioMentionQuery", () => {
  it("recognizes canonical category prefixes case-insensitively", () => {
    expect(parseStudioMentionQuery("m:codex")).toEqual({
      category: "member",
      searchQuery: "codex",
      fileQuery: "",
      prefix: "m:",
    });
    expect(parseStudioMentionQuery("M:")).toEqual({
      category: "member",
      searchQuery: "",
      fileQuery: "",
      prefix: "M:",
    });
    expect(parseStudioMentionQuery("s:rewind")).toEqual({
      category: "session",
      searchQuery: "rewind",
      fileQuery: "",
      prefix: "s:",
    });
    expect(parseStudioMentionQuery("model:gpt-5")).toEqual({
      category: "model",
      searchQuery: "gpt-5",
      fileQuery: "",
      prefix: "model:",
    });
    expect(parseStudioMentionQuery("f:src/app.tsx")).toEqual({
      category: "file",
      searchQuery: "src/app.tsx",
      fileQuery: "src/app.tsx",
      prefix: "f:",
    });
  });

  it("leaves unprefixed or unknown colon queries as unified search", () => {
    expect(parseStudioMentionQuery("src/index.ts")).toEqual({
      category: null,
      searchQuery: "src/index.ts",
      fileQuery: "src/index.ts",
      prefix: null,
    });
    expect(parseStudioMentionQuery("http:foo")).toEqual({
      category: null,
      searchQuery: "http:foo",
      fileQuery: "http:foo",
      prefix: null,
    });
  });
});

describe("formatStudioMentionReplacement & applyStudioMentionReplacement", () => {
  it("formats workspace entries with quoted relative path matching existing file mention behavior", () => {
    const candidate: WorkspaceEntryMentionCandidate = {
      type: "workspace_entry",
      path: 'src/"quoted"/file.ts',
      kind: "file",
    };
    expect(formatStudioMentionReplacement(candidate)).toBe('"src/\\"quoted\\"/file.ts"');
    expect(
      applyStudioMentionReplacement({
        text: "inspect @src/qu next",
        mention: { start: 8, end: 15, query: "src/qu" },
        candidate,
      }),
    ).toBe('inspect "src/\\"quoted\\"/file.ts" next');
  });

  it("formats workspace_agent members with address and assistants without address", () => {
    const agentMember: StudioMemberMentionCandidate = {
      type: "studio_member",
      id: "agent:mac:a1",
      label: "codex",
      address: "Mac/paseo/codex",
      kind: "workspace_agent",
    };
    const fallbackMember: StudioMemberMentionCandidate = {
      type: "studio_member",
      id: "agent:local:a2",
      label: "reviewer",
      kind: "workspace_agent",
    };
    const assistantMember: StudioMemberMentionCandidate = {
      type: "studio_member",
      id: "assistant:sky",
      label: "Sky",
      address: "Spark/Chat/Sky",
      kind: "assistant",
    };

    expect(formatStudioMentionReplacement(agentMember)).toBe("@codex (Mac/paseo/codex) ");
    expect(formatStudioMentionReplacement(fallbackMember)).toBe("@reviewer ");
    expect(formatStudioMentionReplacement(assistantMember)).toBe("@Sky ");

    expect(
      applyStudioMentionReplacement({
        text: "ask @m:co",
        mention: { start: 4, end: 9, query: "m:co" },
        candidate: agentMember,
      }),
    ).toBe("ask @codex (Mac/paseo/codex) ");

    // Mid-sentence: avoids duplicating existing whitespace after the mention range.
    expect(
      applyStudioMentionReplacement({
        text: "ask @co to check",
        mention: { start: 4, end: 7, query: "co" },
        candidate: agentMember,
      }),
    ).toBe("ask @codex (Mac/paseo/codex) to check");
  });

  it("formats agent session and Pavra task references with escaped single-line titles", () => {
    const sessionCandidate: SessionRefMentionCandidate = {
      type: "session_ref",
      id: "ag-42",
      title: 'Fix "rewind"\nedge case',
      kind: "agent",
    };
    const taskCandidate: SessionRefMentionCandidate = {
      type: "session_ref",
      id: "task-7",
      title: "Audit auth flow",
      kind: "task",
    };

    expect(formatStudioMentionReplacement(sessionCandidate)).toBe(
      '[session:ag-42 "Fix \\"rewind\\" edge case"] ',
    );
    expect(formatStudioMentionReplacement(taskCandidate)).toBe('[task:task-7 "Audit auth flow"] ');

    expect(
      applyStudioMentionReplacement({
        text: "compare with @s:audit",
        mention: { start: 13, end: 21, query: "s:audit" },
        candidate: taskCandidate,
      }),
    ).toBe('compare with [task:task-7 "Audit auth flow"] ');
  });

  it("formats model references as @<provider>/<modelId> ", () => {
    const modelCandidate: ModelRefMentionCandidate = {
      type: "model_ref",
      provider: "codex",
      providerLabel: "Codex",
      modelId: "gpt-5.4",
      modelLabel: "GPT-5.4",
    };

    expect(formatStudioMentionReplacement(modelCandidate)).toBe("@codex/gpt-5.4 ");
    expect(
      applyStudioMentionReplacement({
        text: "delegate to @model:gpt",
        mention: { start: 12, end: 22, query: "model:gpt" },
        candidate: modelCandidate,
      }),
    ).toBe("delegate to @codex/gpt-5.4 ");
  });
});

describe("rankStudioMentionCandidates", () => {
  const members: StudioMemberMentionCandidate[] = [
    {
      type: "studio_member",
      id: "m1",
      label: "codex",
      address: "Mac/paseo/codex",
      kind: "workspace_agent",
      serverId: "mac",
      agentId: "agent-codex",
    },
    {
      type: "studio_member",
      id: "m2",
      label: "Sky",
      kind: "assistant",
      subtitle: "codex/gpt-5.4",
    },
    {
      type: "studio_member",
      id: "m3",
      label: "grok",
      address: "Spark/api/grok",
      kind: "workspace_agent",
      serverId: "spark",
      agentId: "agent-grok",
    },
    {
      type: "studio_member",
      id: "m4",
      label: "Max",
      kind: "assistant",
    },
    {
      type: "studio_member",
      id: "m5",
      label: "extra-member",
      address: "Spark/web/extra",
      kind: "workspace_agent",
    },
  ];

  const files: WorkspaceEntryMentionCandidate[] = Array.from({ length: 10 }, (_, idx) => ({
    type: "workspace_entry",
    path: `src/file-${idx}.ts`,
    kind: "file",
  }));

  const sessions: SessionRefMentionCandidate[] = [
    {
      type: "session_ref",
      id: "agent-codex",
      agentId: "agent-codex",
      serverId: "mac",
      title: "codex",
      kind: "agent",
      updatedAtMs: 500,
    },
    {
      type: "session_ref",
      id: "s-old",
      title: "Old session",
      kind: "agent",
      updatedAtMs: 100,
    },
    {
      type: "session_ref",
      id: "t-new",
      title: "Deploy release",
      kind: "task",
      updatedAtMs: 400,
    },
    {
      type: "session_ref",
      id: "s-mid",
      title: "Refactor composer",
      kind: "agent",
      updatedAtMs: 300,
    },
    {
      type: "session_ref",
      id: "s-4",
      title: "Fourth session",
      kind: "agent",
      updatedAtMs: 250,
    },
    {
      type: "session_ref",
      id: "s-5",
      title: "Fifth session",
      kind: "agent",
      updatedAtMs: 50,
    },
  ];

  const models: ModelRefMentionCandidate[] = [
    {
      type: "model_ref",
      provider: "claude",
      providerLabel: "Claude",
      modelId: "claude-sonnet-4-6",
      modelLabel: "Claude Sonnet 4.6",
      isShown: true,
      isDefault: true,
    },
    {
      type: "model_ref",
      provider: "claude",
      providerLabel: "Claude",
      modelId: "claude-opus-4-6",
      modelLabel: "Claude Opus 4.6",
      isShown: true,
    },
    {
      type: "model_ref",
      provider: "claude",
      providerLabel: "Claude",
      modelId: "claude-3-5-legacy",
      modelLabel: "Claude 3.5 Legacy",
      isShown: false,
    },
    {
      type: "model_ref",
      provider: "codex",
      providerLabel: "Codex",
      modelId: "gpt-5.4",
      modelLabel: "GPT-5.4",
      isShown: true,
      isDefault: true,
    },
    {
      type: "model_ref",
      provider: "codex",
      providerLabel: "Codex",
      modelId: "gpt-5.3-mini",
      modelLabel: "GPT-5.3 Mini",
      isShown: true,
    },
    {
      type: "model_ref",
      provider: "opencode",
      providerLabel: "OpenCode",
      modelId: "gemini-2.5-pro",
      modelLabel: "Gemini 2.5 Pro",
      isShown: true,
      isDefault: true,
    },
    {
      type: "model_ref",
      provider: "opencode",
      providerLabel: "OpenCode",
      modelId: "gemini-2.5-flash",
      modelLabel: "Gemini 2.5 Flash",
      isShown: true,
    },
  ];

  it("applies per-category caps (4/8/4/5) and balanced order on empty query", () => {
    const ranked = rankStudioMentionCandidates({
      query: "",
      members,
      files,
      sessions,
      models,
    });

    const countByCategory = (category: string) =>
      ranked.filter((item) => item.category === category).length;

    expect(countByCategory("member")).toBe(4);
    expect(countByCategory("file")).toBe(8);
    expect(countByCategory("session")).toBe(4);
    expect(countByCategory("model")).toBe(5);
    expect(ranked.length).toBe(21);

    // Order on empty query: members -> files -> sessions -> models
    expect(ranked.slice(0, 4).every((item) => item.category === "member")).toBe(true);
    expect(ranked.slice(4, 12).every((item) => item.category === "file")).toBe(true);
    expect(ranked.slice(12, 16).every((item) => item.category === "session")).toBe(true);
    expect(ranked.slice(16, 21).every((item) => item.category === "model")).toBe(true);

    // Duplicate agent session (already in members) is omitted in unified mode
    const sessionIds = ranked.flatMap((item) =>
      item.candidate.type === "session_ref" ? [item.candidate.id] : [],
    );
    expect(sessionIds).not.toContain("agent-codex");
    expect(sessionIds[0]).toBe("t-new"); // most recent first

    // Models round-robin across providers and exclude non-shown legacy models on empty query
    const modelIds = ranked.flatMap((item) =>
      item.candidate.type === "model_ref" ? [item.candidate.modelId] : [],
    );
    expect(modelIds.slice(0, 3)).toEqual(["claude-sonnet-4-6", "gpt-5.4", "gemini-2.5-pro"]);
    expect(modelIds).not.toContain("claude-3-5-legacy");
  });

  it("restricts results to a single category when a prefix is used", () => {
    const memberOnly = rankStudioMentionCandidates({
      query: "m:",
      members,
      files,
      sessions,
      models,
    });
    expect(memberOnly.length).toBe(5);
    expect(memberOnly.every((item) => item.category === "member")).toBe(true);

    // @s: keeps agent sessions even if they also appear as Studio members
    const sessionOnly = rankStudioMentionCandidates({
      query: "s:codex",
      members,
      files,
      sessions,
      models,
    });
    expect(sessionOnly.map((item) => item.candidate.type)).toEqual(["session_ref"]);
    expect(sessionOnly[0]?.candidate.type === "session_ref" && sessionOnly[0].candidate.id).toBe(
      "agent-codex",
    );

    const modelOnly = rankStudioMentionCandidates({
      query: "model:legacy",
      members,
      files,
      sessions,
      models,
    });
    expect(modelOnly.length).toBe(1);
    expect(modelOnly[0]?.candidate.type === "model_ref" && modelOnly[0].candidate.modelId).toBe(
      "claude-3-5-legacy",
    );

    const fileOnly = rankStudioMentionCandidates({
      query: "f:file-9",
      members,
      files,
      sessions,
      models,
    });
    expect(fileOnly.length).toBe(1);
    expect(fileOnly[0]?.candidate.type === "workspace_entry" && fileOnly[0].candidate.path).toBe(
      "src/file-9.ts",
    );
  });

  it("applies file-first heuristic when query contains / or .", () => {
    const ranked = rankStudioMentionCandidates({
      query: "src/app.ts",
      members: [
        {
          type: "studio_member",
          id: "m-src",
          label: "src/app.ts",
          kind: "assistant",
        },
      ],
      files: [
        {
          type: "workspace_entry",
          path: "packages/web/src/app.ts",
          kind: "file",
        },
      ],
      sessions: [
        {
          type: "session_ref",
          id: "s-src",
          title: "Fix src/app.ts crash",
          kind: "agent",
        },
      ],
      models: [],
    });

    expect(ranked[0]?.category).toBe("file");
    expect(ranked.slice(1).map((item) => item.category)).toEqual(["member", "session"]);
  });

  it("still surfaces models with dots like gpt-5.4 when no files match", () => {
    const ranked = rankStudioMentionCandidates({
      query: "gpt-5.4",
      members,
      files,
      sessions,
      models,
    });

    expect(ranked.length).toBeGreaterThan(0);
    expect(ranked[0]?.category).toBe("model");
    expect(ranked[0]?.candidate.type === "model_ref" && ranked[0].candidate.modelId).toBe(
      "gpt-5.4",
    );
    expect(ranked[0]?.labelMatches.length).toBeGreaterThan(0);
  });

  it("ranks exact matches ahead of partial matches and attaches highlight ranges", () => {
    const ranked = rankStudioMentionCandidates({
      query: "sky",
      members,
      files: [{ type: "workspace_entry", path: "src/skyline-helper.ts", kind: "file" }],
      sessions: [{ type: "session_ref", id: "s1", title: "Blue sky research", kind: "agent" }],
      models,
    });

    expect(ranked[0]?.category).toBe("member");
    expect(ranked[0]?.candidate.type === "studio_member" && ranked[0].candidate.label).toBe("Sky");
    expect(ranked[0]?.labelMatches).toEqual([{ start: 0, length: 3 }]);
  });
});

describe("buildModelMentionCandidates", () => {
  it("extracts enabled providers, preserves shownModels order, keeps additional/uncurated models searchable, and skips disabled/unavailable/unselectable", () => {
    const entries: ProviderSnapshotEntry[] = [
      {
        provider: "claude",
        status: "ready",
        enabled: true,
        label: "Claude",
        shownModels: ["claude-opus-4-6", "custom-gateway-model"],
        models: [
          {
            provider: "claude",
            id: "claude-sonnet-4-6",
            label: "Claude Sonnet 4.6",
            isDefault: true,
          },
          {
            provider: "claude",
            id: "claude-opus-4-6",
            label: "Claude Opus 4.6",
          },
          {
            provider: "claude",
            id: "hidden-internal",
            label: "Internal",
            isSelectable: false,
          },
        ],
      },
      {
        provider: "codex",
        status: "ready",
        enabled: true,
        label: "Codex",
        models: [
          {
            provider: "codex",
            id: "gpt-5.4",
            label: "GPT-5.4",
            isDefault: true,
          },
          {
            provider: "codex",
            id: "gpt-4o-old",
            label: "GPT-4o Old",
            legacy: true,
          },
        ],
      },
      {
        provider: "disabled-provider",
        status: "ready",
        enabled: false,
        models: [{ provider: "disabled-provider", id: "m1", label: "M1" }],
      },
      {
        provider: "offline-provider",
        status: "unavailable",
        enabled: true,
        models: [{ provider: "offline-provider", id: "m2", label: "M2" }],
      },
    ];

    const candidates = buildModelMentionCandidates(entries);
    expect(
      candidates.map((c) => ({
        key: `${c.provider}/${c.modelId}`,
        isShown: c.isShown,
        label: c.modelLabel,
      })),
    ).toEqual([
      { key: "claude/claude-opus-4-6", isShown: true, label: "Claude Opus 4.6" },
      { key: "claude/custom-gateway-model", isShown: true, label: "custom-gateway-model" },
      { key: "claude/claude-sonnet-4-6", isShown: false, label: "Claude Sonnet 4.6" },
      { key: "codex/gpt-5.4", isShown: true, label: "GPT-5.4" },
      { key: "codex/gpt-4o-old", isShown: false, label: "GPT-4o Old" },
    ]);
  });
});
