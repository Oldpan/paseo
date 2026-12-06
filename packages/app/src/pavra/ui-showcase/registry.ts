export type ShowcaseGroupId = "foundation" | "pavra-chat" | "studio" | "settings";

export interface ShowcaseGroupMeta {
  id: ShowcaseGroupId;
  title: string;
  subtitle: string;
}

export interface ShowcaseModuleMeta {
  id: ShowcaseModuleId;
  group: ShowcaseGroupId;
  title: string;
  subtitle: string;
  components: readonly string[];
  recentChange?: {
    tag: string;
    date: string;
    summary: string;
    files: readonly string[];
  };
}

export type ShowcaseModuleId =
  | "tokens-primitives"
  | "navigation-rail-sidebar"
  | "chat-stream"
  | "chat-composer"
  | "chat-tasks-approvals"
  | "inbox"
  | "global-tasks-activity"
  | "saved-search"
  | "assistant-knowledge"
  | "studio-chrome-home"
  | "studio-mentions"
  | "studio-quote-rewind"
  | "studio-diff-review"
  | "custom-provider-ui"
  | "settings-cards-forms"
  | "device-previews";

export const SHOWCASE_GROUPS: readonly ShowcaseGroupMeta[] = [
  {
    id: "foundation",
    title: "设计基础与核心原语",
    subtitle: "色板、Surface 层级与跨页面复用的最小基础控件",
  },
  {
    id: "pavra-chat",
    title: "Pavra 聊天与协同壳层",
    subtitle: "导航栏、消息流、输入框、任务/审批/接管、收件箱、看板与知识库",
  },
  {
    id: "studio",
    title: "Studio 与工作区 Agent",
    subtitle: "标签组外框、跨机协作、统一 @ 补全、引用/划词 Cite、回退与 Diff 评审",
  },
  {
    id: "settings",
    title: "设置、Provider 与扩展预览",
    subtitle: "自定义 Provider 表单、设置卡片行与 HTML/端口/更新预览控件",
  },
];

export const SHOWCASE_MODULES: readonly ShowcaseModuleMeta[] = [
  {
    id: "tokens-primitives",
    group: "foundation",
    title: "主题色板与基础控件",
    subtitle:
      "Surface 阶梯（重点核对浅色 surface1 对比度）、语义色、Button/Switch/Field/Badge/Avatar/空态",
    components: [
      "theme.colors.surface0..4",
      "Button",
      "StatusBadge",
      "Switch",
      "Checkbox",
      "SegmentedControl",
      "FormTextInput",
      "SearchField",
      "Alert",
      "AgentAvatar",
      "PavraEmptyState",
    ],
  },
  {
    id: "navigation-rail-sidebar",
    group: "pavra-chat",
    title: "左侧 Rail 与侧边栏频道",
    subtitle:
      "应用主导航轨（含未读/活动/更新徽标）、分组标题、频道行（选中/未读/忙碌态）与快捷搜索入口",
    components: ["Rail", "SectionHeader", "SidebarChannelRow", "UnreadBadge", "GlobalSearchButton"],
  },
  {
    id: "chat-stream",
    group: "pavra-chat",
    title: "聊天消息流、Markdown 与实时回合",
    subtitle:
      "聊天顶栏、用户/助手气泡、代码与文件引用芯片、表情反应、溯源标签、进行中气泡、待发排队条与线程顶栏",
    components: [
      "ChatHeader",
      "ChatMessage",
      "MessageMarkdown",
      "FileRefChip",
      "ProvenanceChip",
      "LiveTurnBubble",
      "PeerActivity",
      "PendingQueueBar",
      "NoteRow",
      "ThreadHeader",
    ],
  },
  {
    id: "chat-composer",
    group: "pavra-chat",
    title: "聊天输入框与群聊协作控件",
    subtitle:
      "多行输入、附件预览、发送/任务/计划切换、引用芯片、@ 成员联想、圆桌模式与默认回复提示",
    components: ["Composer", "QuoteChip", "MentionList", "RoundtableToggle", "ResponderHint"],
  },
  {
    id: "chat-tasks-approvals",
    group: "pavra-chat",
    title: "任务卡片、审批块与远程接管",
    subtitle:
      "任务状态卡片、权限审批块、生命周期事件行、浏览器远程接管卡片与 Android 手机实时控制卡片",
    components: ["TaskCard", "ApprovalBlock", "TaskEventRow", "TakeoverCard", "PhoneLiveCard"],
  },
  {
    id: "inbox",
    group: "pavra-chat",
    title: "收件箱四段视图",
    subtitle: "待你处理（审批/接管/预算）、最近动态（例行与任务回执）、即将运行与停滞建议",
    components: ["InboxPane"],
  },
  {
    id: "global-tasks-activity",
    group: "pavra-chat",
    title: "全局任务看板与活动监控",
    subtitle: "四列看板/列表切换、多维度筛选，以及跨机运行中回合监控与中途内联 Steer",
    components: ["GlobalTasksPane", "GlobalActivityPane"],
  },
  {
    id: "saved-search",
    group: "pavra-chat",
    title: "收藏消息与全局搜索",
    subtitle: "已收藏消息视图与筛选条，以及 Cmd/Ctrl+K 全局搜索过滤胶囊与弹窗预览",
    components: ["SavedMessagesPane", "SEARCH_FILTER_PILLS", "GlobalSearchModal"],
  },
  {
    id: "assistant-knowledge",
    group: "pavra-chat",
    title: "助手权限、记忆、操作手册与例行",
    subtitle: "上下文用量条、自主发起任务白名单编辑器、MEMORY.md、Playbooks 与 Routines 视图",
    components: [
      "ContextUsageBar",
      "AutonomyEditor",
      "MemoryPane",
      "PlaybooksPane",
      "RoutinesPane",
    ],
  },
  {
    id: "studio-chrome-home",
    group: "studio",
    title: "Studio 标签组、机器与协作面板",
    subtitle: "命名标签组切换栏、机器在线状态与工作区列表、跨机协作摘要与记录抽屉",
    components: ["StudioBar", "StudioMachine", "CollaborationPanel"],
  },
  {
    id: "studio-mentions",
    group: "studio",
    title: "Studio 统一 @ 补全弹窗",
    subtitle:
      "聚合工作室成员、关联助手、近期会话/任务、可用模型（等宽 ID）与工作区文件的统一 @ 浮层",
    components: ["Autocomplete", "buildStudioMentionOptions"],
    recentChange: {
      tag: "Phase 1 · 最近变动",
      date: "2026-12-06",
      summary:
        "新增 Studio 统一 @ 补全：支持成员/助手/会话/任务/模型/文件分图标展示、等宽模型 ID 与高亮匹配；同时暴露了浅色模式下 surface1 对比度倒置问题供复核。",
      files: [
        "packages/app/src/components/ui/autocomplete.tsx",
        "packages/app/src/utils/studio-mention-options.ts",
        "packages/app/src/pavra/studio-mention-source.ts",
      ],
    },
  },
  {
    id: "studio-quote-rewind",
    group: "studio",
    title: "Agent 回复引用、划词 Cite 与回退菜单",
    subtitle:
      "回合底部新增 Quote 图标按钮、Web 划词浮动 Cite 胶囊、以及由隐藏 Git Ref 解锁的三模式 RewindMenu",
    components: [
      "AssistantSelectionCopySurface",
      "CompletedTurnFooterRow",
      "RewindMenu",
      "FloatingSurface",
    ],
    recentChange: {
      tag: "Phase 3A/3B · 最近变动",
      date: "2026-12-06",
      summary:
        "助手回合底栏新增 Quote 按钮，Web 划词出现浮动 Quote 胶囊；Codex/Pi/Omp 等工作区支持隐藏 Git Ref 检查点，RewindMenu 解锁对话+文件与仅回退文件选项。",
      files: [
        "packages/app/src/components/message.tsx",
        "packages/app/src/agent-stream/turn-footer.tsx",
        "packages/app/src/assistant-selection-copy/surface.web.tsx",
        "packages/app/src/components/rewind/rewind-menu.tsx",
      ],
    },
  },
  {
    id: "studio-diff-review",
    group: "studio",
    title: "Diff 代码视图与附件评审胶囊",
    subtitle: "Diff 增删统计、语法高亮差异块与 Composer 内嵌文件/评审反馈胶囊",
    components: ["DiffStat", "DiffViewer", "AttachmentPill"],
  },
  {
    id: "custom-provider-ui",
    group: "settings",
    title: "自定义 Provider 创建/编辑表单",
    subtitle:
      "模板分段切换（Claude/Codex/ACP）、ID/基础 Provider 选择、敏感 Key 掩码开关、高级折叠与初始模型",
    components: ["CustomProviderFormFields", "CustomProviderFormModel", "SettingsCard"],
    recentChange: {
      tag: "Phase 2 · 最近变动",
      date: "2026-12-06",
      summary:
        "新增自定义 Provider（extends / acp）创建与编辑表单：引入共享 settingsStyles.cardInputFrame 适配 Pavra 卡片输入框对比度、API Key 可显隐掩码及空值删除语义。",
      files: [
        "packages/app/src/provider-settings/internal/custom-provider-form-sheet.tsx",
        "packages/app/src/provider-settings/internal/custom-provider-form-model.ts",
        "packages/app/src/styles/settings.ts",
      ],
    },
  },
  {
    id: "settings-cards-forms",
    group: "settings",
    title: "设置卡片行、嵌套折叠与 Pavra 表单",
    subtitle:
      "SettingsSection、SettingsDetailRow、SettingsCollapsibleRow（嵌套 sm 密度）、OptionSelect 与 FormFrame",
    components: [
      "SettingsSection",
      "SettingsDetailRow",
      "SettingsCollapsibleRow",
      "OptionSelect",
      "FormFrame",
    ],
  },
  {
    id: "device-previews",
    group: "settings",
    title: "HTML 沙箱预览、资源选择与扩展弹窗",
    subtitle: "内联沙箱 ui-html 渲染帧、ResourceChoice 列表行，以及端口预览/APK 更新弹窗触发",
    components: [
      "InlineHtmlPreviewFrame",
      "ResourceChoice",
      "StudioPortPreviewDialog",
      "ApkUpdateModal",
    ],
  },
];

export const RECENT_UI_CHANGE_MODULES = SHOWCASE_MODULES.filter((m) => Boolean(m.recentChange));
