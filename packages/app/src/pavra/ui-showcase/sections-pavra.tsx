import { useCallback, useMemo, useState } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import type { RailItem } from "@/pavra/rail";
import { AutonomyEditor } from "@/pavra/ui/AutonomyEditor";
import { TakeoverCard } from "@/pavra/ui/BrowserTakeoverModal";
import {
  ChatHeader,
  ChatMessage,
  Chip,
  LiveTurnBubble,
  NoteRow,
  ThreadHeader,
} from "@/pavra/ui/ChatChrome";
import { MemoryPane, PlaybooksPane, RoutinesPane } from "@/pavra/ui/ChatPane";
import { Composer } from "@/pavra/ui/Composer";
import { ContextUsageBar } from "@/pavra/ui/ContextUsageBar";
import { GlobalActivityPane } from "@/pavra/ui/GlobalActivityPane";
import {
  GlobalSearchButton,
  GlobalSearchModal,
  SEARCH_FILTER_PILLS,
} from "@/pavra/ui/GlobalSearchModal";
import { GlobalTasksPane } from "@/pavra/ui/GlobalTasksPane";
import { MentionList, QuoteChip, ResponderHint, RoundtableToggle } from "@/pavra/ui/GroupComposer";
import { InboxPane } from "@/pavra/ui/InboxPane";
import { PeerActivity } from "@/pavra/ui/PeerActivity";
import { PendingQueueBar } from "@/pavra/ui/PendingQueueBar";
import { PhoneLiveCard } from "@/pavra/ui/PhoneLiveCard";
import { Rail } from "@/pavra/ui/Rail";
import { SavedMessagesPane } from "@/pavra/ui/SavedMessagesPane";
import { SectionHeader, SidebarChannelRow } from "@/pavra/ui/SidebarControls";
import type { PendingAttachment } from "@/pavra/ui/slashCommands";
import { ApprovalBlock, TaskCard, type TaskCardActions, TaskEventRow } from "@/pavra/ui/TaskChrome";
import { useTheme } from "@/pavra/ui/ThemeProvider";
import {
  createShowcasePavraData,
  SHOWCASE_ASSISTANTS,
  SHOWCASE_ASYNC_NOOP,
  SHOWCASE_CHAT_STATE,
  SHOWCASE_HOST_LABELS,
  SHOWCASE_INBOX_STATE,
  SHOWCASE_MACHINES,
  SHOWCASE_MESSAGES,
  SHOWCASE_NOOP,
  SHOWCASE_NOW,
  SHOWCASE_OPEN_EXCHANGES,
  SHOWCASE_PENDING_QUEUE,
  SHOWCASE_PHONE_EXECUTION,
  SHOWCASE_PLAYBOOKS,
  SHOWCASE_PROVENANCE,
  SHOWCASE_ROUTINES,
  SHOWCASE_TAKEOVERS,
  SHOWCASE_TASKS,
} from "./fixtures";
import { ShowcaseSubgroup } from "./section-frame";

const CHANNEL_DESIGN = { name: "UI-Design-Review" };
const CHANNEL_MIRA = { name: "Mira · Spark" };
const CHANNEL_OPS = { name: "Spark-Ops-Alerts" };

const QUOTE_FIXTURE = {
  sender: "You",
  text: "把这批 Studio 新功能在黑白两色主题下统一过一遍",
};

const MENTION_MEMBERS = [
  { id: "m1", name: "Mira" },
  { id: "m2", name: "Atlas" },
  { id: "m3", name: "Pulse" },
];

const COMPOSER_PENDING_FILES: PendingAttachment[] = [
  {
    localId: "att-1",
    attachmentId: null,
    name: "light-surface1-diff.png",
    previewUrl: null,
    mimeType: "image/png",
    sizeBytes: 48_200,
  },
];

const TASK_CARD_ACTIONS: TaskCardActions = {
  openThread: SHOWCASE_NOOP,
  openStudio: SHOWCASE_NOOP,
  cancel: SHOWCASE_ASYNC_NOOP,
  respond: SHOWCASE_ASYNC_NOOP,
};

const TASK_EVENT_NOTE = {
  glyph: "✓",
  tone: "ok" as const,
  text: "隐藏 Git Ref 检查点 已完成 · 133/133 tests passed",
  taskId: "task-git-checkpoints",
  approval: null,
};

const STANDALONE_APPROVAL = {
  requestId: "req-standalone",
  title: "Allow git push to spark remote for web-ui hot sync?",
};

const USAGE_NORMAL = {
  contextWindowUsedTokens: 48_000,
  contextWindowMaxTokens: 200_000,
  inputTokens: 32_000,
  cachedInputTokens: 16_000,
  outputTokens: 4_200,
  totalCostUsd: 0.14,
};

const USAGE_WARNING = {
  contextWindowUsedTokens: 158_000,
  contextWindowMaxTokens: 200_000,
  inputTokens: 120_000,
  outputTokens: 8_100,
};

const USAGE_CRITICAL = {
  contextWindowUsedTokens: 192_000,
  contextWindowMaxTokens: 200_000,
};

const AUTONOMY_HOSTS = SHOWCASE_MACHINES.map((m) => ({ value: m.serverId, label: m.label }));

export function NavigationRailSidebarSection() {
  const { palette: t } = useTheme();
  const [activeRail, setActiveRail] = useState<RailItem>("chat");
  const [channelsOpen, setChannelsOpen] = useState(true);
  const [selectedChannel, setSelectedChannel] = useState("conv-group-design");

  const toggleChannels = useCallback(() => setChannelsOpen((v) => !v), []);
  const openDesign = useCallback(() => setSelectedChannel("conv-group-design"), []);
  const openMira = useCallback(() => setSelectedChannel("conv-dm-mira"), []);
  const openOps = useCallback(() => setSelectedChannel("conv-ops"), []);

  const frameStyle = useMemo(
    () => [styles.panelFrame, { backgroundColor: t.sidebarSurface }],
    [t.sidebarSurface],
  );
  const columnStyle = useMemo(
    () => [styles.sidebarColumn, { backgroundColor: t.sidebarSurface }],
    [t.sidebarSurface],
  );

  return (
    <View style={frameStyle}>
      <View style={styles.railSidebarRow}>
        <View style={styles.railHost}>
          <Rail
            active={activeRail}
            inboxBadge={2}
            activityBadge={1}
            settingsBadge={1}
            onSelect={setActiveRail}
            onUsage={SHOWCASE_NOOP}
            onSettings={SHOWCASE_NOOP}
          />
        </View>
        <View style={columnStyle}>
          <View style={styles.sidebarSearchWrap}>
            <GlobalSearchButton onPress={SHOWCASE_NOOP} />
          </View>
          <SectionHeader
            label="Channels"
            count={3}
            expanded={channelsOpen}
            onToggle={toggleChannels}
            actionLabel="New group"
            onAction={SHOWCASE_NOOP}
          />
          {channelsOpen ? (
            <View style={styles.channelList}>
              <SidebarChannelRow
                channel={CHANNEL_DESIGN}
                selected={selectedChannel === "conv-group-design"}
                unreadCount={0}
                compact={false}
                onOpen={openDesign}
              />
              <SidebarChannelRow
                channel={CHANNEL_MIRA}
                selected={selectedChannel === "conv-dm-mira"}
                unreadCount={4}
                compact={false}
                onOpen={openMira}
              />
              <SidebarChannelRow
                channel={CHANNEL_OPS}
                selected={selectedChannel === "conv-ops"}
                unreadCount={1}
                compact={false}
                onOpen={openOps}
              />
            </View>
          ) : null}
        </View>
      </View>
    </View>
  );
}

export function ChatStreamSection() {
  const { palette: t } = useTheme();
  const [tab, setTab] = useState("chat");
  const userMsg = SHOWCASE_MESSAGES[0];
  const assistantMsg = SHOWCASE_MESSAGES[1];

  const chatFrameStyle = useMemo(
    () => [styles.panelFrame, { backgroundColor: t.chatSurface }],
    [t.chatSurface],
  );

  return (
    <View style={styles.stack}>
      <View style={chatFrameStyle}>
        <ChatHeader
          label="UI-Design-Review"
          seed="conv-group-design"
          group
          subtitle="Mira · Atlas · Pulse"
          connected
          tab={tab}
          onTab={setTab}
          onEdit={SHOWCASE_NOOP}
          onOpenStudio={SHOWCASE_NOOP}
          onOpenSearch={SHOWCASE_NOOP}
          onOpenPhoneControl={SHOWCASE_NOOP}
        />
        <View style={styles.chatBody}>
          <ChatMessage
            id={userMsg.id}
            content={userMsg.content}
            sender="You"
            seed="user"
            user
            createdAt={userMsg.createdAt}
            replyCount={0}
          />
          <ChatMessage
            id={assistantMsg.id}
            content={assistantMsg.content}
            sender="Mira"
            seed={SHOWCASE_ASSISTANTS[0].id}
            user={false}
            createdAt={assistantMsg.createdAt}
            replyCount={2}
            reactions={assistantMsg.reactions}
            onReact={SHOWCASE_NOOP}
            onReply={SHOWCASE_NOOP}
            onQuote={SHOWCASE_NOOP}
            onOpenProcess={SHOWCASE_NOOP}
            onToggleSave={SHOWCASE_NOOP}
            onForward={SHOWCASE_NOOP}
            onPromoteToTask={SHOWCASE_NOOP}
            onSavePlaybook={SHOWCASE_NOOP}
            saved
            forwardedFrom={assistantMsg.forwardedFrom}
            provenance={SHOWCASE_PROVENANCE}
            routineBadge="Routine · 对比度巡检"
            quote={QUOTE_FIXTURE}
          />
          <PeerActivity items={SHOWCASE_OPEN_EXCHANGES} />
          <LiveTurnBubble
            id="live-turn-showcase"
            sender="Atlas"
            seed={SHOWCASE_ASSISTANTS[1].id}
            text="正在核对深浅双色模式下卡片输入框边框与禁用态清晰度…"
            commentary="Checking cardInputFrame contrast"
            activity="Reading packages/app/src/styles/settings.ts"
            statusLabel="Working"
            createdAt={SHOWCASE_NOW - 15_000}
            onOpenProcess={SHOWCASE_NOOP}
          />
          <NoteRow id="note-showcase" content="Studio 成员 Atlas 已同步最新主题令牌检查结果" />
        </View>
        <PendingQueueBar
          items={SHOWCASE_PENDING_QUEUE}
          onSteer={SHOWCASE_NOOP}
          onRemove={SHOWCASE_NOOP}
        />
      </View>

      <ShowcaseSubgroup label="线程顶栏（ThreadHeader）">
        <View style={styles.panelFrame}>
          <ThreadHeader
            title="双主题对比度审计"
            subtitle="Task thread · Mac Studio · running"
            compact={false}
            onClose={SHOWCASE_NOOP}
            onOpenStudio={SHOWCASE_NOOP}
          />
        </View>
      </ShowcaseSubgroup>
    </View>
  );
}

export function ChatComposerSection() {
  const [draft, setDraft] = useState("@Mira 请核对浅色模式下浮层的表面层级对比度");
  const [roundtable, setRoundtable] = useState(true);
  const [showQuote, setShowQuote] = useState(true);

  const hideQuote = useCallback(() => setShowQuote(false), []);
  const restoreQuote = useCallback(() => setShowQuote(true), []);
  const toggleRoundtable = useCallback(() => setRoundtable((v) => !v), []);
  const appendMention = useCallback((name: string) => {
    setDraft((prev) => `${prev} @${name}`);
  }, []);

  return (
    <View style={styles.stack}>
      <ShowcaseSubgroup label="群聊协作条与独立控件">
        {showQuote ? (
          <QuoteChip
            sender="Mira"
            text="surface1 在浅色模式下映射到了 surfaceActive (#E6E6EC)，比 surface2 更深。"
            onRemove={hideQuote}
          />
        ) : (
          <Chip onPress={restoreQuote}>恢复 QuoteChip</Chip>
        )}
        <MentionList members={MENTION_MEMBERS} onMention={appendMention} />
        <View style={styles.inlineRow}>
          <RoundtableToggle on={roundtable} phone={false} onToggle={toggleRoundtable} />
          <ResponderHint hint="Roundtable · Mira → Atlas → Pulse will reply in order" />
        </View>
      </ShowcaseSubgroup>

      <ShowcaseSubgroup label="完整 Pavra Composer">
        <View style={styles.panelFrame}>
          <Composer
            draft={draft}
            setDraft={setDraft}
            failed={false}
            showCancel={false}
            cancelling={false}
            phone={false}
            connected
            pendingFiles={COMPOSER_PENDING_FILES}
            uploading={false}
            uploadError=""
            allowPlanMode
            showSendAsTask
            draftKey="showcase-composer"
            agentType="codex"
            onAttach={SHOWCASE_NOOP}
            onTask={SHOWCASE_NOOP}
            onRemovePending={SHOWCASE_NOOP}
            onPasteFiles={SHOWCASE_NOOP}
            onSend={SHOWCASE_NOOP}
            onStop={SHOWCASE_NOOP}
          />
        </View>
      </ShowcaseSubgroup>
    </View>
  );
}

export function ChatTasksApprovalsSection() {
  const attentionTask = SHOWCASE_TASKS[0];
  const completedTask = SHOWCASE_TASKS[2];
  const takeover = SHOWCASE_TAKEOVERS[0];

  return (
    <View style={styles.stack}>
      <ShowcaseSubgroup label="任务卡片（待审批 / 已完成）与事件回执行">
        <TaskCard
          task={attentionTask}
          assistantName="Mira"
          hostLabel="Mac Studio · Member"
          actions={TASK_CARD_ACTIONS}
        />
        <TaskCard
          task={completedTask}
          assistantName="Mira"
          hostLabel="Spark · Coordinator"
          actions={TASK_CARD_ACTIONS}
        />
        <TaskEventRow
          id="task-event-demo"
          note={TASK_EVENT_NOTE}
          onOpen={SHOWCASE_NOOP}
          respond={SHOWCASE_ASYNC_NOOP}
        />
        <ApprovalBlock approval={STANDALONE_APPROVAL} respond={SHOWCASE_ASYNC_NOOP} />
      </ShowcaseSubgroup>

      <ShowcaseSubgroup label="浏览器远程接管卡与 Android 手机实时控制卡">
        <TakeoverCard
          takeover={takeover}
          assistantName="Mira"
          conversationName="Mira"
          onOpenTakeover={SHOWCASE_NOOP}
          onResolve={SHOWCASE_NOOP}
          onCancel={SHOWCASE_NOOP}
          onOpenConversation={SHOWCASE_NOOP}
        />
        <PhoneLiveCard
          execution={SHOWCASE_PHONE_EXECUTION}
          assistantName="Mira"
          conversationName="UI-Design-Review"
          displayId={2}
          onOpenMiniWindow={SHOWCASE_NOOP}
          onTakeover={SHOWCASE_NOOP}
          onOpenSettings={SHOWCASE_NOOP}
        />
      </ShowcaseSubgroup>
    </View>
  );
}

export function InboxSection() {
  const data = useMemo(() => createShowcasePavraData(), []);
  return (
    <View style={styles.tallPane}>
      <InboxPane
        data={data}
        inbox={SHOWCASE_INBOX_STATE}
        onOpenConversation={SHOWCASE_NOOP}
        onOpenTask={SHOWCASE_NOOP}
        onOpenTurn={SHOWCASE_NOOP}
      />
    </View>
  );
}

export function GlobalTasksActivitySection() {
  const data = useMemo(() => createShowcasePavraData(), []);
  return (
    <View style={styles.stack}>
      <ShowcaseSubgroup label="全局任务看板（GlobalTasksPane）">
        <View style={styles.tallPane}>
          <GlobalTasksPane
            data={data}
            machines={SHOWCASE_MACHINES}
            hostLabels={SHOWCASE_HOST_LABELS}
            onOpenTask={SHOWCASE_NOOP}
            onOpenConversation={SHOWCASE_NOOP}
            onOpenInStudio={SHOWCASE_NOOP}
          />
        </View>
      </ShowcaseSubgroup>

      <ShowcaseSubgroup label="全局活动监控（GlobalActivityPane）">
        <View style={styles.mediumPane}>
          <GlobalActivityPane
            data={data}
            coordinatorId="srv-spark"
            machines={SHOWCASE_MACHINES}
            hostLabels={SHOWCASE_HOST_LABELS}
            onOpenConversation={SHOWCASE_NOOP}
            onOpenTurn={SHOWCASE_NOOP}
            onOpenTask={SHOWCASE_NOOP}
          />
        </View>
      </ShowcaseSubgroup>
    </View>
  );
}

function SearchFilterPillPreview({ label, active }: { label: string; active: boolean }) {
  const { palette: t } = useTheme();
  const pillStyle = useMemo(
    () => [
      styles.searchPill,
      {
        borderColor: t.retroBorder,
        backgroundColor: active ? t.brandAccent : t.surfaceElevated,
      },
    ],
    [active, t.brandAccent, t.retroBorder, t.surfaceElevated],
  );
  const textStyle = useMemo(
    () => [styles.searchPillText, { color: active ? t.onAccent : t.textSecondary }],
    [active, t.onAccent, t.textSecondary],
  );
  return (
    <View style={pillStyle}>
      <Text style={textStyle}>{label}</Text>
    </View>
  );
}

export function SavedAndSearchSection() {
  const data = useMemo(() => createShowcasePavraData(), []);
  const [searchOpen, setSearchOpen] = useState(false);

  const openSearch = useCallback(() => setSearchOpen(true), []);
  const closeSearch = useCallback(() => setSearchOpen(false), []);

  return (
    <View style={styles.stack}>
      <ShowcaseSubgroup label="全局搜索过滤胶囊与弹窗（GlobalSearchModal）">
        <View style={styles.searchBarPreview}>
          <GlobalSearchButton onPress={openSearch} />
          <View style={styles.pillWrap}>
            {SEARCH_FILTER_PILLS.map((pill, idx) => (
              <SearchFilterPillPreview key={pill.key} label={pill.label} active={idx === 0} />
            ))}
          </View>
        </View>
      </ShowcaseSubgroup>

      <ShowcaseSubgroup label="已收藏消息视图（SavedMessagesPane）">
        <View style={styles.mediumPane}>
          <SavedMessagesPane data={data} embedded onJumpToMessage={SHOWCASE_NOOP} />
        </View>
      </ShowcaseSubgroup>

      <GlobalSearchModal
        open={searchOpen}
        state={SHOWCASE_CHAT_STATE}
        hostLabels={SHOWCASE_HOST_LABELS}
        onClose={closeSearch}
        onSelectConversation={closeSearch}
        onSelectTask={closeSearch}
        onSelectRoutine={closeSearch}
      />
    </View>
  );
}

export function AssistantKnowledgeSection() {
  const [autonomyJson, setAutonomyJson] = useState(JSON.stringify(SHOWCASE_ASSISTANTS[0].autonomy));
  const [memoryContent, setMemoryContent] = useState(
    "# Mira Long-Term Memory\n\n- Pavra Light/Dark theme audit checklist\n- Never restart port 6767 official Paseo daemon\n- Spark coordinator listens on 0.0.0.0:6778",
  );
  const [selectedSlug, setSelectedSlug] = useState<string | null>(SHOWCASE_PLAYBOOKS[0].slug);
  const [playbookContent, setPlaybookContent] = useState(
    "## UI 对比度巡检步骤\n1. 在 /ui-showcase 并排核对 Light 与 Dark 主题。\n2. 重点检查浮层 surface1、卡片输入框与徽章文字对比度。",
  );

  return (
    <View style={styles.stack}>
      <ShowcaseSubgroup label="上下文窗口用量条（正常 / 预警 / 临界三态）">
        <View style={styles.usageStack}>
          <ContextUsageBar usage={USAGE_NORMAL} />
          <ContextUsageBar usage={USAGE_WARNING} onRequestCompact={SHOWCASE_NOOP} />
          <ContextUsageBar usage={USAGE_CRITICAL} variant="compact" />
        </View>
      </ShowcaseSubgroup>

      <ShowcaseSubgroup label="助手自主发起任务权限编辑器（AutonomyEditor）">
        <AutonomyEditor
          value={autonomyJson}
          hosts={AUTONOMY_HOSTS}
          defaultHost="srv-mac"
          disabled={false}
          onChange={setAutonomyJson}
        />
      </ShowcaseSubgroup>

      <ShowcaseSubgroup label="长期记忆（MemoryPane）">
        <View style={styles.compactPane}>
          <MemoryPane
            assistant={SHOWCASE_ASSISTANTS[0]}
            content={memoryContent}
            editorKey={1}
            loading={false}
            saving={false}
            dirty
            error={null}
            onChange={setMemoryContent}
            onSave={SHOWCASE_NOOP}
            onReload={SHOWCASE_NOOP}
            onEdit={SHOWCASE_NOOP}
          />
        </View>
      </ShowcaseSubgroup>

      <ShowcaseSubgroup label="操作手册（PlaybooksPane）与例行巡检（RoutinesPane）">
        <View style={styles.compactPane}>
          <PlaybooksPane
            assistant={SHOWCASE_ASSISTANTS[0]}
            playbooks={SHOWCASE_PLAYBOOKS}
            selectedSlug={selectedSlug}
            content={playbookContent}
            editorKey={1}
            loading={false}
            saving={false}
            dirty={false}
            error={null}
            onSelect={setSelectedSlug}
            onCreate={SHOWCASE_NOOP}
            onChange={setPlaybookContent}
            onSave={SHOWCASE_NOOP}
            onDelete={SHOWCASE_NOOP}
            onReload={SHOWCASE_NOOP}
          />
        </View>
        <View style={styles.compactPane}>
          <RoutinesPane
            assistant={SHOWCASE_ASSISTANTS[0]}
            routines={SHOWCASE_ROUTINES}
            busyId={null}
            saving={false}
            error={null}
            onCreate={SHOWCASE_NOOP}
            onRunOnce={SHOWCASE_NOOP}
            onPause={SHOWCASE_NOOP}
            onResume={SHOWCASE_NOOP}
            onDelete={SHOWCASE_NOOP}
          />
        </View>
      </ShowcaseSubgroup>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  stack: {
    gap: theme.spacing[4],
  },
  panelFrame: {
    borderRadius: theme.borderRadius.lg,
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
    overflow: "hidden",
  },
  railSidebarRow: {
    flexDirection: "row",
    minHeight: 460,
  },
  railHost: {
    minHeight: 460,
  },
  sidebarColumn: {
    flex: 1,
    padding: 10,
    gap: theme.spacing[2],
  },
  sidebarSearchWrap: {
    marginBottom: theme.spacing[1],
  },
  channelList: {
    gap: 4,
  },
  chatBody: {
    padding: theme.spacing[3],
    gap: theme.spacing[2],
  },
  inlineRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: theme.spacing[3],
  },
  tallPane: {
    height: 460,
    borderRadius: theme.borderRadius.lg,
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
    overflow: "hidden",
  },
  mediumPane: {
    height: 360,
    borderRadius: theme.borderRadius.lg,
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
    overflow: "hidden",
  },
  compactPane: {
    height: 320,
    borderRadius: theme.borderRadius.lg,
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
    overflow: "hidden",
  },
  searchBarPreview: {
    gap: 10,
  },
  pillWrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: theme.spacing[1.5],
  },
  searchPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
  },
  searchPillText: {
    fontSize: 11,
    fontWeight: "600",
  },
  usageStack: {
    gap: theme.spacing[2],
  },
}));
