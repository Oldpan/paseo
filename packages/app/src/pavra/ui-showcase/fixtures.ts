import type { AgentCapabilityFlags, AgentMetric } from "@getpaseo/protocol/agent-types";
import type { MutableDaemonProviderConfig } from "@getpaseo/protocol/messages";
import type { AutocompleteOption } from "@/components/ui/autocomplete";
import { deriveInboxState } from "@/pavra/inbox";
import type { PavraData } from "@/pavra/data";
import type { StudioColumn } from "@/pavra/model";
import type { OpenExchange, RecordRow, TurnProvenanceSummary } from "@/pavra/peer-activity";
import type { PendingQueueItem } from "@/pavra/ui/PendingQueueBar";
import type { StreamItem } from "@/types/stream";
import type { DiffLine } from "@/utils/tool-call-parsers";
import type {
  Assistant,
  ChatState,
  Conversation,
  MachineInfo,
  Message,
  PlaybookSummary,
  Routine,
  Studio,
  Takeover,
  Task,
  Turn,
} from "../../../../../extensions/pavra/shared/contracts";
import type { PhoneLiveExecution } from "@/pavra/phone-control";

// Fixed anchor timestamp so Light and Dark panes render identical relative times.
export const SHOWCASE_NOW = Date.parse("2026-12-06T05:30:00.000Z");

export const SHOWCASE_ASSISTANT_IDS = {
  mira: "11111111-1111-4111-8111-111111111111",
  codex: "22222222-2222-4222-8222-222222222222",
  grok: "33333333-3333-4333-8333-333333333333",
} as const;

export const SHOWCASE_MACHINES: MachineInfo[] = [
  { serverId: "srv-spark", label: "Spark · Coordinator", role: "coordinator" },
  { serverId: "srv-mac", label: "Mac Studio · Member", role: "member" },
];

export const SHOWCASE_HOST_LABELS: Record<string, string> = {
  "srv-spark": "Spark · Coordinator",
  "srv-mac": "Mac Studio · Member",
};

export const SHOWCASE_ASSISTANTS: Assistant[] = [
  {
    id: SHOWCASE_ASSISTANT_IDS.mira,
    name: "Mira",
    provider: "codex/gpt-5.4",
    persona: "主协调助手，擅长代码评审、排期与跨机调度。",
    serverId: "srv-spark",
    autonomy: {
      enabled: true,
      targets: [
        {
          serverId: "srv-mac",
          directory: "/Users/oldpan/Documents/Project/paseo",
          isolation: "worktree",
          label: "Mac Studio · Member",
        },
      ],
    },
    browser: { enabled: true },
    phone: { enabled: true },
  },
  {
    id: SHOWCASE_ASSISTANT_IDS.codex,
    name: "Atlas",
    provider: "codex/gpt-5.4-mini",
    persona: "前端与设计系统专家，关注对比度、排布与交互细节。",
    serverId: "srv-mac",
  },
  {
    id: SHOWCASE_ASSISTANT_IDS.grok,
    name: "Pulse",
    provider: "grok/grok-4",
    persona: "巡检与调研助手，负责定时汇报与资料对比。",
    serverId: "srv-spark",
  },
];

export const SHOWCASE_CONVERSATIONS: Conversation[] = [
  {
    id: "conv-dm-mira",
    name: "Mira",
    members: [SHOWCASE_ASSISTANT_IDS.mira],
    kind: "dm",
    roundtable: false,
  },
  {
    id: "conv-group-design",
    name: "UI-Design-Review",
    members: [
      SHOWCASE_ASSISTANT_IDS.mira,
      SHOWCASE_ASSISTANT_IDS.codex,
      SHOWCASE_ASSISTANT_IDS.grok,
    ],
    kind: "group",
    roundtable: true,
    defaultResponderId: SHOWCASE_ASSISTANT_IDS.mira,
  },
];

export const SHOWCASE_TASKS: Task[] = [
  {
    id: "task-theme-audit",
    conversationId: "conv-group-design",
    assistantId: SHOWCASE_ASSISTANT_IDS.mira,
    prompt: "审计浅色与深色模式下所有卡片、输入栏与弹出浮层的对比度，生成回归报告。",
    title: "双主题对比度审计",
    serverId: "srv-mac",
    directory: "/Users/oldpan/Documents/Project/paseo",
    provider: "codex/gpt-5.4",
    isolation: "worktree",
    status: "attention",
    execution: {
      serverId: "srv-mac",
      workspaceId: "ws-paseo-ui",
      agentId: "agent-theme-audit",
    },
    accepted: true,
    error: null,
    createdAt: SHOWCASE_NOW - 18 * 60_000,
    deadline: SHOWCASE_NOW + 12 * 60_000,
    origin: "assistant",
    pendingPermission: {
      requestId: "perm-run-browser",
      title: "Run Chromium visual regression test on packages/app",
    },
  },
  {
    id: "task-studio-mentions",
    conversationId: "conv-dm-mira",
    assistantId: SHOWCASE_ASSISTANT_IDS.codex,
    prompt: "实现 Studio 统一 @ 补全弹窗并接入成员、会话、模型和文件候选项。",
    title: "Studio 统一 @ 补全",
    serverId: "srv-mac",
    directory: "/Users/oldpan/Documents/Project/paseo",
    provider: "codex/gpt-5.4",
    isolation: "worktree",
    status: "running",
    execution: {
      serverId: "srv-mac",
      workspaceId: "ws-paseo-ui",
      agentId: "agent-mentions",
    },
    accepted: true,
    error: null,
    createdAt: SHOWCASE_NOW - 8 * 60_000,
    deadline: SHOWCASE_NOW + 22 * 60_000,
    origin: "user",
  },
  {
    id: "task-git-checkpoints",
    conversationId: "conv-dm-mira",
    assistantId: SHOWCASE_ASSISTANT_IDS.mira,
    prompt: "为 Codex/Pi/Omp 增加隐藏 Git Ref 检查点，解锁 Rewind files/both 模式。",
    title: "隐藏 Git Ref 检查点",
    serverId: "srv-spark",
    directory: "/ai/code/paseo-bigbang",
    provider: "codex/gpt-5.4",
    isolation: "worktree",
    status: "completed",
    execution: {
      serverId: "srv-spark",
      workspaceId: "ws-spark-core",
      agentId: "agent-checkpoints",
    },
    accepted: true,
    error: null,
    createdAt: SHOWCASE_NOW - 95 * 60_000,
    deadline: SHOWCASE_NOW - 65 * 60_000,
    origin: "user",
  },
  {
    id: "task-budget-stopped",
    conversationId: "conv-group-design",
    assistantId: SHOWCASE_ASSISTANT_IDS.grok,
    prompt: "整理上游 Paseo 近两周变更并评估合并风险。",
    title: "上游变更巡检（超预算暂停）",
    serverId: "srv-spark",
    directory: "/ai/code/paseo-bigbang",
    provider: "grok/grok-4",
    isolation: "directory",
    status: "failed",
    stopReason: "budget",
    execution: null,
    accepted: false,
    error: "30-minute autonomous budget reached.",
    createdAt: SHOWCASE_NOW - 180 * 60_000,
    deadline: SHOWCASE_NOW - 150 * 60_000,
    origin: "assistant",
  },
];

export const SHOWCASE_TAKEOVERS: Takeover[] = [
  {
    id: "takeover-browser-1",
    kind: "browser",
    status: "pending",
    assistantId: SHOWCASE_ASSISTANT_IDS.mira,
    conversationId: "conv-dm-mira",
    threadId: null,
    turnId: "turn-running-1",
    serverId: "srv-spark",
    reason: "GitHub 2FA verification required before inspecting release artifacts",
    url: "https://github.com/sessions/two-factor/app",
    title: "Two-factor authentication · GitHub",
    createdAt: SHOWCASE_NOW - 4 * 60_000,
    updatedAt: SHOWCASE_NOW - 4 * 60_000,
  },
];

export const SHOWCASE_ROUTINES: Routine[] = [
  {
    id: "routine-morning-digest",
    name: "每日构建与对比度巡检",
    prompt: "检查夜间构建、主题对比度单测和未读任务，无异常回复 (pass)。",
    assistantId: SHOWCASE_ASSISTANT_IDS.mira,
    conversationId: "conv-dm-mira",
    threadId: null,
    cadence: { type: "cron", expression: "0 9 * * *", timezone: "Asia/Shanghai" },
    status: "active",
    maxRuns: null,
    expiresAt: null,
    createdAt: SHOWCASE_NOW - 5 * 86_400_000,
    updatedAt: SHOWCASE_NOW - 2 * 3_600_000,
    nextRunAt: SHOWCASE_NOW + 4 * 3_600_000,
    lastRunAt: SHOWCASE_NOW - 2 * 3_600_000,
    pausedAt: null,
    runs: [
      {
        id: "run-1",
        scheduledFor: SHOWCASE_NOW - 2 * 3_600_000,
        startedAt: SHOWCASE_NOW - 2 * 3_600_000,
        endedAt: SHOWCASE_NOW - 2 * 3_600_000 + 38_000,
        status: "succeeded",
        outcome: "replied",
        turnId: "turn-done-1",
        summary: "发现 1 项浅色模式 surface1 层级倒置，已记录到评审清单。",
        error: null,
      },
    ],
  },
  {
    id: "routine-spark-sync",
    name: "Spark 磁盘与 Relay 健康检查",
    prompt: "检查 Spark 磁盘余量与 cpolar relay /health 端点。",
    assistantId: SHOWCASE_ASSISTANT_IDS.grok,
    conversationId: "conv-dm-mira",
    threadId: null,
    cadence: { type: "every", everyMs: 60 * 60_000 },
    status: "paused",
    maxRuns: null,
    expiresAt: null,
    createdAt: SHOWCASE_NOW - 3 * 86_400_000,
    updatedAt: SHOWCASE_NOW - 3_600_000,
    nextRunAt: null,
    lastRunAt: SHOWCASE_NOW - 4 * 3_600_000,
    pausedAt: SHOWCASE_NOW - 3_600_000,
    runs: [],
  },
];

export const SHOWCASE_TURNS: Turn[] = [
  {
    id: "turn-running-1",
    kind: "reply",
    conversationId: "conv-group-design",
    threadId: null,
    assistantId: SHOWCASE_ASSISTANT_IDS.codex,
    prompt: "核对自定义 Provider 表单在浅色卡片里的输入背景与边框。",
    status: "running",
    agentId: "agent-codex-live",
    serverId: "srv-mac",
    provider: "codex/gpt-5.4-mini",
    error: null,
  },
  {
    id: "turn-done-1",
    kind: "routine",
    routineId: "routine-morning-digest",
    routineName: "每日构建与对比度巡检",
    conversationId: "conv-dm-mira",
    threadId: null,
    assistantId: SHOWCASE_ASSISTANT_IDS.mira,
    prompt: "运行夜间对比度巡检",
    status: "completed",
    agentId: "agent-mira-1",
    serverId: "srv-spark",
    provider: "codex/gpt-5.4",
    finalMessageId: "msg-assistant-1",
    error: null,
  },
];

export const SHOWCASE_MESSAGES: Message[] = [
  {
    id: "msg-user-1",
    conversationId: "conv-group-design",
    threadId: null,
    senderId: "user",
    content:
      "把这批 Studio 新功能在黑白两色主题下统一过一遍，特别留意弹出框、卡片输入框和按钮对比度。",
    createdAt: SHOWCASE_NOW - 14 * 60_000,
    taskId: null,
    kind: "user",
  },
  {
    id: "msg-assistant-1",
    conversationId: "conv-group-design",
    threadId: null,
    senderId: SHOWCASE_ASSISTANT_IDS.mira,
    content: [
      "已完成三项改动核查，核心文件位于 `packages/app/src/styles/theme.ts:916-937` 与 `packages/app/src/components/ui/autocomplete.tsx:100`：",
      "",
      "- **统一 `@` 补全**：成员、助手、任务、模型与文件使用独立语义图标，模型 ID 为等宽字体。",
      "- **自定义 Provider 表单**：使用共享 `settingsStyles.cardInputFrame` 与敏感环境变量显隐掩码。",
      "",
      "```ts",
      "export const pavraLightColors = buildLightSemanticColors({",
      "  surface0: pavraLight.surfacePrimary, // #FFFFFF",
      "  surface1: pavraLight.surfaceActive,  // #E6E6EC — 浅色浮层需重点复核",
      "  surface2: pavraLight.surfaceSecondary, // #F6F6F8",
      "});",
      "```",
    ].join("\n"),
    createdAt: SHOWCASE_NOW - 12 * 60_000,
    taskId: null,
    kind: "final",
    turnId: "turn-done-1",
    routineId: "routine-morning-digest",
    routineName: "对比度巡检",
    reactions: {
      "👍": ["user", SHOWCASE_ASSISTANT_IDS.codex],
      "👀": [SHOWCASE_ASSISTANT_IDS.grok],
    },
    savedAt: "2026-12-06T05:18:00.000Z",
    forwardedFrom: {
      conversationId: "conv-dm-mira",
      conversationTitle: "Mira",
      senderName: "Mira",
      messageId: "msg-origin-0",
    },
  },
  {
    id: "msg-saved-2",
    conversationId: "conv-dm-mira",
    threadId: null,
    senderId: SHOWCASE_ASSISTANT_IDS.codex,
    content:
      "Hidden Git Ref checkpoints store commits under `refs/paseo/checkpoints/<agentId>/<messageId>`, keeping branch history clean while enabling `files` and `both` rewind.",
    createdAt: SHOWCASE_NOW - 45 * 60_000,
    taskId: null,
    kind: "final",
    savedAt: "2026-12-06T04:50:00.000Z",
  },
  {
    id: "msg-task-event-1",
    conversationId: "conv-group-design",
    threadId: null,
    senderId: "system",
    content: "双主题对比度审计已发起并等待运行测试权限",
    createdAt: SHOWCASE_NOW - 16 * 60_000,
    taskId: "task-theme-audit",
    kind: "task_event",
    event: {
      type: "task_completed",
      taskId: "task-git-checkpoints",
      detail: "133/133 protocol & server tests passed.",
    },
  },
];

export const SHOWCASE_STUDIOS: Studio[] = [
  {
    id: "studio-pavra-ui",
    name: "Design-System",
    status: "active",
    workspaces: [
      { serverId: "srv-mac", workspaceId: "ws-paseo-ui", name: "paseo-app" },
      { serverId: "srv-spark", workspaceId: "ws-spark-core", name: "pavra-coordinator" },
    ],
    assistantIds: [SHOWCASE_ASSISTANT_IDS.mira, SHOWCASE_ASSISTANT_IDS.codex],
    createdAt: SHOWCASE_NOW - 86_400_000,
  },
];

export const SHOWCASE_CHAT_STATE: ChatState = {
  generation: "showcase-gen-1",
  cursor: 42,
  assistants: SHOWCASE_ASSISTANTS,
  conversations: SHOWCASE_CONVERSATIONS,
  messages: SHOWCASE_MESSAGES,
  tasks: SHOWCASE_TASKS,
  turns: SHOWCASE_TURNS,
  studios: SHOWCASE_STUDIOS,
  peerMessages: [],
  routines: SHOWCASE_ROUTINES,
  takeovers: SHOWCASE_TAKEOVERS,
};

export function createShowcasePavraData(): PavraData {
  return {
    state: SHOWCASE_CHAT_STATE,
    error: null,
    connected: true,
    loading: false,
    call: async () => undefined as never,
    invoke: async () => undefined as never,
  };
}

export const SHOWCASE_NOOP = () => undefined;
export const SHOWCASE_ASYNC_NOOP = async () => undefined;

export const SHOWCASE_INBOX_STATE = deriveInboxState(SHOWCASE_CHAT_STATE, SHOWCASE_NOW);

export const SHOWCASE_PROVENANCE: TurnProvenanceSummary = {
  consultedPeers: [
    { id: SHOWCASE_ASSISTANT_IDS.codex, name: "Atlas" },
    { id: "agent-paseo-app", name: "paseo-app" },
  ],
  taskCount: 2,
  takeoverCount: 1,
};

export const SHOWCASE_OPEN_EXCHANGES: OpenExchange[] = [
  {
    id: "ex-1",
    route: "Mira → Atlas (Mac Studio)",
    state: "waiting reply",
    text: "请确认 Pavra 浅色模式下 Autocomplete 浮层背景色与选中态 hover 的层级关系。",
  },
];

export const SHOWCASE_PENDING_QUEUE: PendingQueueItem[] = [
  {
    id: "queue-1",
    content: "顺便检查一下 Settings 里的可折叠嵌套行在深色模式下分割线是否清晰。",
  },
];

export const SHOWCASE_PHONE_EXECUTION: PhoneLiveExecution = {
  active: true,
  assistantName: "Mira",
  appName: "Pavra Android",
  packageName: "com.pavra.app",
  stepText: "Inspecting dark-mode chat contrast on VirtualDisplay #2",
  stepIndex: 3,
  screenshotBase64: null,
  lastTapX: 540,
  lastTapY: 980,
  screenWidth: 1080,
  screenHeight: 2400,
  history: [],
};

export const SHOWCASE_PLAYBOOKS: PlaybookSummary[] = [
  {
    slug: "ui-contrast-review",
    title: "双主题 UI 对比度巡检手册",
    mtimeMs: SHOWCASE_NOW - 3_600_000,
  },
  {
    slug: "spark-release-checklist",
    title: "Spark 同步与 APK 发布检查表",
    mtimeMs: SHOWCASE_NOW - 86_400_000,
  },
];

export const SHOWCASE_STUDIO_COLUMNS: StudioColumn[] = [
  {
    serverId: "srv-mac",
    workspaceId: "ws-paseo-ui",
    name: "paseo-app (Mac)",
    group: "Design-System",
  },
  {
    serverId: "srv-spark",
    workspaceId: "ws-spark-core",
    name: "pavra-coordinator (Spark)",
    group: "Design-System",
  },
  {
    serverId: "srv-mac",
    workspaceId: "ws-checkpoints",
    name: "rewind-checkpoints",
    group: "Tasks",
  },
];

export const SHOWCASE_COLLAB_RECORDS: RecordRow[] = [
  {
    id: "rec-1",
    depth: 0,
    kind: "message",
    route: "paseo-app → pavra-coordinator",
    status: "accepted",
    detail: "Mac/paseo-app/codex",
    text: "已完成 Phase 1 @ 补全和 Phase 2 自定义 Provider 表单，请 Spark 端复核配置存储空值删除语义。",
    createdAt: SHOWCASE_NOW - 15 * 60_000,
  },
  {
    id: "rec-2",
    depth: 1,
    kind: "reply",
    route: "pavra-coordinator → paseo-app",
    status: "accepted",
    detail: "Spark/pavra-coordinator/mira",
    text: "DaemonConfigStore null-tombstone 回归通过（133/133）。",
    createdAt: SHOWCASE_NOW - 9 * 60_000,
  },
];

export const SHOWCASE_MENTION_OPTIONS: AutocompleteOption[] = [
  {
    id: "member:mira",
    label: "Mira",
    icon: "assistant",
    labelMatches: [{ start: 0, length: 2 }],
    description: "Spark · Linked Assistant",
  },
  {
    id: "member:codex-agent",
    label: "Mac/paseo-app/Atlas",
    icon: "member",
    description: "Studio workspace agent",
  },
  {
    id: "session:task-theme-audit",
    label: "双主题对比度审计",
    icon: "task",
    description: "Attention · Mac Studio",
  },
  {
    id: "session:agent-mentions",
    label: "Studio 统一 @ 补全实现",
    icon: "session",
    description: "Running · ws-paseo-ui",
  },
  {
    id: "model:codex/gpt-5.4",
    label: "GPT-5.4",
    icon: "model",
    description: "codex/gpt-5.4",
    descriptionMono: true,
  },
  {
    id: "model:claude/opus-5.5",
    label: "Claude Opus 5.5",
    icon: "model",
    description: "claude/claude-opus-5-5-high",
    descriptionMono: true,
  },
  {
    id: "file:theme.ts",
    label: "packages/app/src/styles/theme.ts",
    icon: "file",
    labelMatches: [{ start: 24, length: 5 }],
  },
  {
    id: "dir:ui-showcase",
    label: "packages/app/src/pavra/ui-showcase/",
    icon: "directory",
  },
];

export const SHOWCASE_TURN_STREAM_ITEMS: StreamItem[] = [
  {
    kind: "assistant_message",
    id: "showcase-assistant-turn-1",
    messageId: "msg-showcase-turn-1",
    text: "选中这段文字可触发 Web 浮动 Quote 胶囊，或直接点击下方工具栏的引用、复制、分支按钮；左侧 RewindMenu 展示了由隐藏 Git Ref 检查点解锁的完整三模式回退。",
    timestamp: new Date(SHOWCASE_NOW - 2 * 60_000),
  },
];

export const SHOWCASE_TURN_METRICS: AgentMetric[] = [
  { label: "Tokens", value: "2.4k" },
  { label: "Cost", value: "$0.018" },
];

export const SHOWCASE_REWIND_CAPABILITIES: AgentCapabilityFlags = {
  supportsStreaming: true,
  supportsSessionPersistence: true,
  supportsDynamicModes: true,
  supportsMcpServers: true,
  supportsReasoningStream: true,
  supportsToolInvocations: true,
  supportsRewindConversation: true,
  supportsRewindFiles: true,
  supportsRewindBoth: true,
};

export const SHOWCASE_DIFF_LINES: DiffLine[] = [
  { type: "header", content: "@@ -916,7 +916,7 @@ export const pavraLightColors" },
  { type: "context", content: " export const pavraLightColors = buildLightSemanticColors({" },
  { type: "context", content: "   surface0: pavraLight.surfacePrimary," },
  { type: "remove", content: "-  surface1: pavraLight.surfaceActive," },
  { type: "add", content: "+  surface1: pavraLight.surfaceElevated," },
  { type: "context", content: "   surface2: pavraLight.surfaceSecondary," },
  { type: "context", content: "   surface3: pavraLight.surfaceTertiary," },
];

export const SHOWCASE_CUSTOM_PROVIDER_EXISTING: MutableDaemonProviderConfig = {
  extends: "claude",
  label: "Z.AI GLM Proxy",
  description: "OpenAI/Anthropic compatible custom endpoint",
  env: {
    ANTHROPIC_BASE_URL: "https://api.z.ai/api/anthropic",
    ANTHROPIC_API_KEY: "sk-showcase-masked-token-9f2a",
  },
  additionalModels: [{ id: "glm-5-turbo", label: "GLM-5 Turbo" }],
};

export const SHOWCASE_HTML_PREVIEW_SNIPPET = `<!doctype html>
<html>
  <head>
    <style>
      body { font-family: -apple-system, sans-serif; margin: 0; padding: 14px; }
      .grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
      .card { border: 1px solid rgba(127,127,140,.22); border-radius: 10px; padding: 10px; }
      .k { font-size: 11px; opacity: .68; }
      .v { font-size: 18px; font-weight: 700; margin-top: 4px; }
    </style>
  </head>
  <body>
    <div class="grid">
      <div class="card"><div class="k">Modules</div><div class="v">16</div></div>
      <div class="card"><div class="k">Themes</div><div class="v">Light / Dark</div></div>
      <div class="card"><div class="k">Recent UI</div><div class="v">3</div></div>
    </div>
  </body>
</html>`;
