import { TextQuote } from "lucide-react-native";
import { useCallback, useMemo, useState, useSyncExternalStore } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { createNativeStreamStrategy } from "@/agent-stream/strategy-native";
import { CompletedTurnFooterRow } from "@/agent-stream/turn-footer";
import { AssistantSelectionCopySurface } from "@/assistant-selection-copy/surface";
import { AttachmentPill } from "@/components/attachment-pill";
import { DiffStat } from "@/components/diff-stat";
import { DiffViewer } from "@/components/diff-viewer";
import { RewindMenu } from "@/components/rewind/rewind-menu";
import {
  SettingsCard,
  SettingsCollapsibleRow,
  SettingsDetailRow,
  SettingsRow,
  SettingsSection,
  SettingsSwitch,
} from "@/components/settings";
import {
  Autocomplete,
  type AutocompleteOption,
  type AutocompleteOptionIcon,
  type AutocompleteStatus,
} from "@/components/ui/autocomplete";
import { Button } from "@/components/ui/button";
import { FloatingSurface } from "@/components/ui/floating";
import { SegmentedControl, type SegmentedControlOption } from "@/components/ui/segmented-control";
import { formatAssistantQuote } from "@/composer/quote-format";
import type { InstalledPavraBuildInfo, PavraApkReleaseInfo } from "@/pavra/apk-updates";
import { ApkUpdateModal } from "@/pavra/ui/ApkUpdateModal";
import { CollaborationPanel, type CollaborationToggle } from "@/pavra/ui/CollaborationPanel";
import { FormActions, PavraField, PavraInput } from "@/pavra/ui/FormChrome";
import { OptionSelect } from "@/pavra/ui/OptionSelect";
import { ResourceChoice } from "@/pavra/ui/ResourceChoice";
import { StudioBar } from "@/pavra/ui/StudioChrome";
import { StudioMachine } from "@/pavra/ui/StudioHome";
import { StudioPortPreviewDialog } from "@/pavra/ui/StudioPortPreviewDialog";
import { InlineHtmlPreviewFrame } from "@/pavra/ui/UiHtmlPreviewModal";
import { openCustomProviderForm } from "@/provider-settings/internal/custom-provider-form-model";
import { CustomProviderFormFields } from "@/provider-settings/internal/custom-provider-form-sheet";
import type { TurnTiming } from "@/timeline/turn-time";
import {
  SHOWCASE_COLLAB_RECORDS,
  SHOWCASE_CUSTOM_PROVIDER_EXISTING,
  SHOWCASE_DIFF_LINES,
  SHOWCASE_HTML_PREVIEW_SNIPPET,
  SHOWCASE_MENTION_OPTIONS,
  SHOWCASE_NOOP,
  SHOWCASE_NOW,
  SHOWCASE_REWIND_CAPABILITIES,
  SHOWCASE_STUDIO_COLUMNS,
  SHOWCASE_TURN_METRICS,
  SHOWCASE_TURN_STREAM_ITEMS,
} from "./fixtures";
import { ShowcaseSubgroup } from "./section-frame";

const MENTION_FILTER_OPTIONS: SegmentedControlOption<"all" | "member" | "model" | "file">[] = [
  { value: "all", label: "全部" },
  { value: "member", label: "成员/任务" },
  { value: "model", label: "模型" },
  { value: "file", label: "文件" },
];

const PROVIDER_MODE_OPTIONS: SegmentedControlOption<"create" | "edit">[] = [
  { value: "create", label: "新建模式 (Create)" },
  { value: "edit", label: "编辑模式 (Edit)" },
];

const EMPTY_OPTIONS: readonly AutocompleteOption[] = [];

const LOADING_STATUS: AutocompleteStatus = {
  kind: "loading",
  message: "Loading Studio mentions…",
};

const EMPTY_STATUS: AutocompleteStatus = {
  kind: "empty",
  message: "No matching members, sessions, models, or files.",
};

const COLLAB_WORKSPACES: CollaborationToggle[] = [
  {
    key: "ws-paseo-ui",
    label: "paseo-app",
    detail: "Mac Studio",
    on: true,
    onToggle: SHOWCASE_NOOP,
  },
  {
    key: "ws-spark-core",
    label: "pavra-coordinator",
    detail: "Spark",
    on: true,
    onToggle: SHOWCASE_NOOP,
  },
];

const COLLAB_ASSISTANTS: CollaborationToggle[] = [
  {
    key: "mira",
    label: "Mira",
    detail: "codex/gpt-5.4",
    on: true,
    onToggle: SHOWCASE_NOOP,
  },
  {
    key: "atlas",
    label: "Atlas",
    detail: "codex/gpt-5.4-mini",
    on: false,
    onToggle: SHOWCASE_NOOP,
  },
];

const SHOWCASE_TURN_STRATEGY = createNativeStreamStrategy();

const SHOWCASE_TURN_TIMING: TurnTiming = {
  completedAt: new Date(SHOWCASE_NOW - 120_000),
  durationMs: 20_000,
};

const MACHINE_SELECT_OPTIONS = [
  { value: "srv-spark", label: "Spark · Coordinator" },
  { value: "srv-mac", label: "Mac Studio · Member" },
];

const INSTALLED_APK_INFO: InstalledPavraBuildInfo = {
  version: "0.21.0",
  revision: "365cabd",
  buildTime: "2026-12-05T14:00:00.000Z",
};

const LATEST_APK_RELEASE: PavraApkReleaseInfo = {
  version: "0.21.1",
  revision: "9a1f2b0",
  tagName: "pavra-v0.21.1",
  title: "Pavra v0.21.1 · UI Polish & Dual-Theme Audit",
  notes:
    "- Unified Studio @ mentions\n- Custom provider form UI\n- Assistant Quote & Git Ref Checkpoints",
  publishedAt: "2026-12-06T05:00:00.000Z",
  apkDownloadUrl: "https://example.invalid/pavra.apk",
  apkFileName: "pavra-arm64.apk",
  apkSizeBytes: 34_603_008,
  sha256: null,
  htmlUrl: "https://example.invalid/release",
};

export function StudioChromeHomeSection() {
  const [activeKey, setActiveKey] = useState("srv-mac:ws-paseo-ui");
  const [activeGroup, setActiveGroup] = useState("Design-System");
  const [enabledCollab, setEnabledCollab] = useState(true);

  const enableCollab = useCallback(() => setEnabledCollab(true), []);

  return (
    <View style={styles.stack}>
      <ShowcaseSubgroup label="Studio 命名标签组栏（StudioBar）">
        <View style={styles.panelFrame}>
          <StudioBar
            columns={SHOWCASE_STUDIO_COLUMNS}
            active={activeKey}
            activeGroup={activeGroup}
            onSelectGroup={setActiveGroup}
            onFocus={setActiveKey}
            onClose={SHOWCASE_NOOP}
            onAdd={SHOWCASE_NOOP}
            onCollaborate={SHOWCASE_NOOP}
            onOpenPortPreview={SHOWCASE_NOOP}
          />
        </View>
      </ShowcaseSubgroup>

      <ShowcaseSubgroup label="机器工作区列表（StudioMachine）与跨机协作抽屉（CollaborationPanel）">
        <View style={styles.twoCol}>
          <View style={styles.subCard}>
            <StudioMachine label="Mac Studio · Member" connected empty={false}>
              <ResourceChoice
                label="paseo"
                detail="/Users/oldpan/Documents/Project/paseo"
                onPress={SHOWCASE_NOOP}
              />
              <ResourceChoice
                label="pavra-app"
                detail="/Users/oldpan/Documents/Project/pavra-app"
                onPress={SHOWCASE_NOOP}
              />
            </StudioMachine>
            <View style={styles.spacerSm} />
            <StudioMachine
              label="Spark · Coordinator"
              connected={false}
              empty
              emptyLabel="Machine offline · reconnect to open remote workspaces."
            >
              {null}
            </StudioMachine>
          </View>

          <View style={styles.collabFrame}>
            <CollaborationPanel
              group="Design-System"
              enabled={enabledCollab}
              onEnable={enableCollab}
              workspaces={COLLAB_WORKSPACES}
              assistants={COLLAB_ASSISTANTS}
              records={SHOWCASE_COLLAB_RECORDS}
              error={null}
              busy={false}
              onClose={SHOWCASE_NOOP}
              width="100%"
            />
          </View>
        </View>
      </ShowcaseSubgroup>
    </View>
  );
}

export function StudioMentionsSection() {
  const [filter, setFilter] = useState<"all" | "member" | "model" | "file">("all");
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [pickedLabel, setPickedLabel] = useState<string | null>(null);

  const filteredOptions = useMemo(() => {
    const allowed: Record<typeof filter, readonly AutocompleteOptionIcon[] | null> = {
      all: null,
      member: ["assistant", "member", "task", "session"],
      model: ["model"],
      file: ["file", "directory"],
    };
    const set = allowed[filter];
    if (!set) return SHOWCASE_MENTION_OPTIONS;
    return SHOWCASE_MENTION_OPTIONS.filter((opt) => set.includes(opt.icon));
  }, [filter]);

  const handleFilterChange = useCallback((next: "all" | "member" | "model" | "file") => {
    setFilter(next);
    setSelectedIndex(0);
  }, []);

  const handleSelectOption = useCallback(
    (opt: AutocompleteOption) => {
      const idx = filteredOptions.findIndex((item) => item.id === opt.id);
      if (idx >= 0) setSelectedIndex(idx);
      setPickedLabel(opt.label);
    },
    [filteredOptions],
  );

  return (
    <View style={styles.stack}>
      <View style={styles.narrowRow}>
        <SegmentedControl
          fill
          options={MENTION_FILTER_OPTIONS}
          value={filter}
          onValueChange={handleFilterChange}
        />
      </View>

      <ShowcaseSubgroup label="真实 Autocomplete 浮层（surface1 底色 + surface2 激活行 + 等宽模型 ID）">
        <View style={styles.autocompleteHost}>
          <Autocomplete
            options={filteredOptions}
            selectedIndex={Math.min(selectedIndex, Math.max(0, filteredOptions.length - 1))}
            onSelect={handleSelectOption}
            maxHeight={300}
          />
        </View>
        {pickedLabel ? <Text style={styles.mutedNote}>已选中候选项：{pickedLabel}</Text> : null}
      </ShowcaseSubgroup>

      <ShowcaseSubgroup label="加载态与空态">
        <View style={styles.twoCol}>
          <View style={styles.subCardBare}>
            <Autocomplete
              options={EMPTY_OPTIONS}
              selectedIndex={0}
              onSelect={SHOWCASE_NOOP}
              status={LOADING_STATUS}
              maxHeight={120}
            />
          </View>
          <View style={styles.subCardBare}>
            <Autocomplete
              options={EMPTY_OPTIONS}
              selectedIndex={0}
              onSelect={SHOWCASE_NOOP}
              status={EMPTY_STATUS}
              maxHeight={120}
            />
          </View>
        </View>
      </ShowcaseSubgroup>
    </View>
  );
}

export function StudioQuoteRewindSection() {
  const [quotedPreview, setQuotedPreview] = useState<string>(() =>
    formatAssistantQuote("选中这段文字可触发 Web 浮动 Quote 胶囊，或点击回合底部引用图标。"),
  );
  const [rewindNotice, setRewindNotice] = useState<string>("点击下方回退图标查看 3 模式菜单");

  const handleQuoteText = useCallback((text: string) => {
    setQuotedPreview(formatAssistantQuote(text));
  }, []);

  const handleQuoteDemoPill = useCallback(() => {
    setQuotedPreview(formatAssistantQuote("通过浮动 Quote 胶囊引用的选中片段示例"));
  }, []);

  const handleRewind = useCallback(({ mode }: { mode: string }) => {
    setRewindNotice(`已触发回退模式：${mode}`);
  }, []);

  return (
    <View style={styles.stack}>
      <ShowcaseSubgroup label="可划词回复 + 回合底栏 Quote/Copy/Fork/Metrics + 浮动 Cite 胶囊样式">
        <View style={styles.replyCard}>
          <AssistantSelectionCopySurface onQuoteSelection={handleQuoteText}>
            <Text selectable style={styles.assistantBodyText}>
              {SHOWCASE_TURN_STREAM_ITEMS[0].kind === "assistant_message"
                ? SHOWCASE_TURN_STREAM_ITEMS[0].text
                : ""}
            </Text>
          </AssistantSelectionCopySurface>

          <CompletedTurnFooterRow
            strategy={SHOWCASE_TURN_STRATEGY}
            items={SHOWCASE_TURN_STREAM_ITEMS}
            startIndex={0}
            timing={SHOWCASE_TURN_TIMING}
            turnMetrics={SHOWCASE_TURN_METRICS}
            supportsTimelineCursor
            onQuoteAssistantTurn={handleQuoteText}
            onForkAssistantTurn={SHOWCASE_NOOP}
          />
        </View>

        <View style={styles.inlineFlex}>
          <View style={styles.inlineMeta}>
            <Text style={styles.mutedNote}>Web 划词浮动 Cite 胶囊（静态常驻对照）：</Text>
            <FloatingSurface style={styles.floatingCitePill}>
              <Button variant="ghost" size="sm" leftIcon={TextQuote} onPress={handleQuoteDemoPill}>
                Quote
              </Button>
            </FloatingSurface>
          </View>

          <View style={styles.inlineMeta}>
            <Text style={styles.mutedNote}>隐藏 Git Ref 解锁的三模式 RewindMenu：</Text>
            <View style={styles.rewindRow}>
              <RewindMenu
                capabilities={SHOWCASE_REWIND_CAPABILITIES}
                rewoundText="重构 Pavra 浅色模式 surface1 层级"
                onRewind={handleRewind}
              />
              <Text style={styles.mutedNote}>{rewindNotice}</Text>
            </View>
          </View>
        </View>
      </ShowcaseSubgroup>

      <ShowcaseSubgroup label="引用插入到 Composer 后的 Markdown 引用预览">
        <View style={styles.quotedDraftBox}>
          <Text style={styles.quotedDraftText}>{quotedPreview}</Text>
        </View>
      </ShowcaseSubgroup>
    </View>
  );
}

export function StudioDiffReviewSection() {
  return (
    <View style={styles.stack}>
      <ShowcaseSubgroup label="Diff 文件头统计与代码差异块（DiffStat + DiffViewer）">
        <View style={styles.panelFrame}>
          <View style={styles.diffHeader}>
            <Text style={styles.diffFilename}>packages/app/src/styles/theme.ts</Text>
            <DiffStat additions={12} deletions={4} />
          </View>
          <DiffViewer diffLines={SHOWCASE_DIFF_LINES} />
        </View>
      </ShowcaseSubgroup>

      <ShowcaseSubgroup label="Composer 附件与 Diff 评审反馈胶囊（AttachmentPill）">
        <View style={styles.wrapRow}>
          <AttachmentPill
            onOpen={SHOWCASE_NOOP}
            onRemove={SHOWCASE_NOOP}
            openAccessibilityLabel="Open diff review feedback"
            removeAccessibilityLabel="Remove diff review feedback"
          >
            <View style={styles.pillInner}>
              <Text style={styles.pillTitle}>Review · theme.ts:918</Text>
              <Text style={styles.pillSub}>surface1 浅色对比度待调整</Text>
            </View>
          </AttachmentPill>
          <AttachmentPill
            onOpen={SHOWCASE_NOOP}
            onRemove={SHOWCASE_NOOP}
            openAccessibilityLabel="Open screenshot"
            removeAccessibilityLabel="Remove screenshot"
          >
            <View style={styles.pillInner}>
              <Text style={styles.pillTitle}>autocomplete-light.png</Text>
              <Text style={styles.pillSub}>48 KB · PNG</Text>
            </View>
          </AttachmentPill>
        </View>
      </ShowcaseSubgroup>
    </View>
  );
}

export function CustomProviderUiSection() {
  const [mode, setMode] = useState<"create" | "edit">("create");
  const [createModel] = useState(() =>
    openCustomProviderForm({
      mode: "create",
      existingProviderIds: ["claude", "codex"],
    }),
  );
  const [editModel] = useState(() =>
    openCustomProviderForm({
      mode: "edit",
      providerId: "zai-glm",
      existingConfig: SHOWCASE_CUSTOM_PROVIDER_EXISTING,
      existingProviderIds: ["claude", "codex", "zai-glm"],
    }),
  );

  const activeModel = mode === "create" ? createModel : editModel;
  const state = useSyncExternalStore(
    activeModel.subscribe,
    activeModel.getState,
    activeModel.getState,
  );

  return (
    <View style={styles.stack}>
      <View style={styles.narrowRow}>
        <SegmentedControl
          fill
          options={PROVIDER_MODE_OPTIONS}
          value={mode}
          onValueChange={setMode}
        />
      </View>

      <View style={styles.providerFormSurface}>
        <CustomProviderFormFields mode={mode} state={state} model={activeModel} />
        <View style={styles.formFooter}>
          <Button variant="secondary" onPress={SHOWCASE_NOOP}>
            Cancel
          </Button>
          <Button variant="default" disabled={!state.canSubmit} onPress={SHOWCASE_NOOP}>
            {mode === "edit" ? "Save changes" : "Add provider"}
          </Button>
        </View>
      </View>
    </View>
  );
}

export function SettingsCardsFormsSection() {
  const [notifyOn, setNotifyOn] = useState(true);
  const [autoSync, setAutoSync] = useState(false);
  const [selectedHost, setSelectedHost] = useState("srv-spark");

  return (
    <View style={styles.stack}>
      <SettingsSection title="Paseo 设置卡片与嵌套折叠行" info="展示默认密度与折叠后 sm 嵌套密度">
        <SettingsCard>
          <SettingsDetailRow
            label="Custom provider"
            hint="Z.AI GLM Proxy · extends Claude"
            summary="Edit"
            onPress={SHOWCASE_NOOP}
          />
          <SettingsSwitch
            label="Desktop notifications"
            hint="Alert when approvals or takeovers need attention"
            value={notifyOn}
            onValueChange={setNotifyOn}
          />
          <SettingsCollapsibleRow
            label="Hidden Git Ref Checkpoints"
            hint="Unlocks files & both rewind for Git workspaces"
            summary="Enabled"
            defaultExpanded
          >
            <SettingsSwitch
              label="Auto-capture before each turn"
              value={autoSync}
              onValueChange={setAutoSync}
            />
            <SettingsRow
              label="Ref namespace"
              hint="refs/paseo/checkpoints/<agentId>/<messageId>"
            />
          </SettingsCollapsibleRow>
        </SettingsCard>
      </SettingsSection>

      <ShowcaseSubgroup label="Pavra 表单控件（OptionSelect / PavraField / PavraInput / FormActions）">
        <View style={styles.pavraFormCard}>
          <PavraField label="Target Machine">
            <OptionSelect
              label="Target Machine"
              value={selectedHost}
              options={MACHINE_SELECT_OPTIONS}
              onSelect={setSelectedHost}
            />
          </PavraField>
          <PavraField label="Assistant Persona">
            <PavraInput
              initialValue="关注双主题对比度、层次与组件复用一致性。"
              multiline
              accessibilityLabel="Assistant Persona"
            />
          </PavraField>
          <FormActions onSubmit={SHOWCASE_NOOP} onClose={SHOWCASE_NOOP} busy={false} />
        </View>
      </ShowcaseSubgroup>
    </View>
  );
}

export function DevicePreviewsSection() {
  const [portDialogOpen, setPortDialogOpen] = useState(false);
  const [apkModalOpen, setApkModalOpen] = useState(false);

  const openPort = useCallback(() => setPortDialogOpen(true), []);
  const closePort = useCallback(() => setPortDialogOpen(false), []);
  const openApk = useCallback(() => setApkModalOpen(true), []);
  const closeApk = useCallback(() => setApkModalOpen(false), []);

  return (
    <View style={styles.stack}>
      <ShowcaseSubgroup label="内联沙箱 HTML 预览（InlineHtmlPreviewFrame）">
        <View style={styles.panelFrame}>
          <InlineHtmlPreviewFrame code={SHOWCASE_HTML_PREVIEW_SNIPPET} lang="html" height={126} />
        </View>
      </ShowcaseSubgroup>

      <ShowcaseSubgroup label="可触发模态预览（端口预览 / APK 更新）">
        <View style={styles.wrapRow}>
          <Button variant="secondary" onPress={openPort}>
            预览 StudioPortPreviewDialog
          </Button>
          <Button variant="outline" onPress={openApk}>
            预览 ApkUpdateModal
          </Button>
        </View>
      </ShowcaseSubgroup>

      {portDialogOpen ? (
        <StudioPortPreviewDialog
          defaultServerId="srv-spark"
          onOpenPreview={closePort}
          onClose={closePort}
        />
      ) : null}

      {apkModalOpen ? (
        <ApkUpdateModal
          installed={INSTALLED_APK_INFO}
          release={LATEST_APK_RELEASE}
          onDownload={closeApk}
          onDismiss={closeApk}
        />
      ) : null}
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
  twoCol: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: theme.spacing[3],
  },
  subCard: {
    flexGrow: 1,
    flexBasis: 240,
    borderRadius: theme.borderRadius.lg,
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
    padding: theme.spacing[3],
  },
  subCardBare: {
    flexGrow: 1,
    flexBasis: 240,
  },
  collabFrame: {
    flexGrow: 1,
    flexBasis: 280,
    height: 360,
    borderRadius: theme.borderRadius.lg,
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
    overflow: "hidden",
  },
  spacerSm: {
    height: theme.spacing[3],
  },
  narrowRow: {
    maxWidth: 360,
  },
  autocompleteHost: {
    maxWidth: 480,
  },
  mutedNote: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.foregroundMuted,
  },
  replyCard: {
    padding: theme.spacing[3],
    borderRadius: theme.borderRadius.lg,
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface0,
    gap: theme.spacing[2],
  },
  assistantBodyText: {
    fontSize: theme.fontSize.content,
    lineHeight: 22,
    color: theme.colors.foreground,
  },
  inlineFlex: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: theme.spacing[4],
    alignItems: "flex-start",
  },
  inlineMeta: {
    gap: theme.spacing[1.5],
  },
  floatingCitePill: {
    alignSelf: "flex-start",
    borderRadius: theme.borderRadius.full,
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface1,
    padding: 2,
    ...theme.shadow.sm,
  },
  rewindRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
  },
  quotedDraftBox: {
    padding: theme.spacing[3],
    borderRadius: theme.borderRadius.md,
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface2,
  },
  quotedDraftText: {
    fontFamily: theme.fontFamily.mono,
    fontSize: theme.fontSize.sm,
    color: theme.colors.foreground,
  },
  diffHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: theme.spacing[3],
    paddingVertical: theme.spacing[2],
    borderBottomWidth: theme.borderWidth[1],
    borderBottomColor: theme.colors.border,
    backgroundColor: theme.colors.surface2,
  },
  diffFilename: {
    fontFamily: theme.fontFamily.mono,
    fontSize: theme.fontSize.sm,
    color: theme.colors.foreground,
  },
  wrapRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: theme.spacing[2],
  },
  pillInner: {
    paddingHorizontal: 10,
    paddingVertical: theme.spacing[1.5],
    justifyContent: "center",
  },
  pillTitle: {
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.medium,
    color: theme.colors.foreground,
  },
  pillSub: {
    fontSize: 11,
    color: theme.colors.foregroundMuted,
  },
  providerFormSurface: {
    maxWidth: 540,
    padding: theme.spacing[4],
    borderRadius: theme.borderRadius.xl,
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface0,
    gap: theme.spacing[3],
  },
  formFooter: {
    flexDirection: "row",
    justifyContent: "flex-end",
    gap: theme.spacing[2],
    paddingTop: theme.spacing[2],
    borderTopWidth: theme.borderWidth[1],
    borderTopColor: theme.colors.border,
  },
  pavraFormCard: {
    maxWidth: 540,
    padding: theme.spacing[3],
    borderRadius: theme.borderRadius.lg,
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface2,
    gap: theme.spacing[3],
  },
}));
