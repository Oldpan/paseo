import { useCallback, useMemo, useState } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { CheckboxRow } from "@/components/ui/checkbox";
import { Field, FormTextInput } from "@/components/ui/form-field";
import { SearchField } from "@/components/ui/search-field";
import { SegmentedControl, type SegmentedControlOption } from "@/components/ui/segmented-control";
import { StatusBadge } from "@/components/ui/status-badge";
import { Switch } from "@/components/ui/switch";
import { AgentAvatar, StatusDot, UserAvatar } from "@/pavra/ui/avatars";
import { Chip } from "@/pavra/ui/ChatChrome";
import { PavraEmptyState, PavraSkeletonList } from "@/pavra/ui/EmptyState";
import { ProvenanceChip } from "@/pavra/ui/ProvenanceChip";
import { UnreadBadge } from "@/pavra/ui/SidebarControls";
import { palettes, type ThemeName } from "@/pavra/ui/theme";
import { darkTheme, lightTheme } from "@/styles/theme";
import { SHOWCASE_NOOP, SHOWCASE_PROVENANCE } from "./fixtures";
import { ShowcaseSubgroup } from "./section-frame";

const SEGMENT_OPTIONS: SegmentedControlOption<"auto" | "manual" | "off">[] = [
  { value: "auto", label: "Auto" },
  { value: "manual", label: "Manual" },
  { value: "off", label: "Off" },
];

const EMPTY_PRIMARY_ACTION = { label: "Refresh", onPress: SHOWCASE_NOOP };

function SurfaceSwatchCard({ name, value, note }: { name: string; value: string; note: string }) {
  const blockStyle = useMemo(() => [styles.swatchBlock, { backgroundColor: value }], [value]);
  return (
    <View style={styles.swatchCard}>
      <View style={blockStyle} />
      <Text style={styles.swatchName}>{name}</Text>
      <Text style={styles.swatchHex}>{value}</Text>
      <Text style={styles.swatchNote}>{note}</Text>
    </View>
  );
}

function SemanticSwatchCard({ name, value }: { name: string; value: string }) {
  const dotStyle = useMemo(() => [styles.swatchDot, { backgroundColor: value }], [value]);
  return (
    <View style={styles.swatchCardCompact}>
      <View style={dotStyle} />
      <View style={styles.swatchMeta}>
        <Text style={styles.swatchName}>{name}</Text>
        <Text style={styles.swatchHex}>{value}</Text>
      </View>
    </View>
  );
}

export function TokensAndPrimitivesSection({ themeName }: { themeName: ThemeName }) {
  const [switchOn, setSwitchOn] = useState(true);
  const [checked, setChecked] = useState(true);
  const [segment, setSegment] = useState<"auto" | "manual" | "off">("auto");
  const [searchText, setSearchText] = useState("theme.ts");

  const toggleChecked = useCallback(() => setChecked((v) => !v), []);

  const resolvedTheme = themeName === "dark" ? darkTheme : lightTheme;
  const palette = palettes[themeName];

  const surfaceSwatches = useMemo(
    () => [
      { name: "surface0", value: resolvedTheme.colors.surface0, note: "主画布 / 页面底色" },
      { name: "surface1", value: resolvedTheme.colors.surface1, note: "浮层 / 菜单 / 补全底色" },
      { name: "surface2", value: resolvedTheme.colors.surface2, note: "卡片 / 输入框 / hover 态" },
      { name: "surface3", value: resolvedTheme.colors.surface3, note: "次级按钮 / 用户气泡" },
      { name: "surface4", value: resolvedTheme.colors.surface4, note: "高亮边框层" },
      { name: "surfaceSidebar", value: resolvedTheme.colors.surfaceSidebar, note: "侧边栏底色" },
    ],
    [resolvedTheme],
  );

  const semanticSwatches = useMemo(
    () => [
      { name: "accent", value: resolvedTheme.colors.accent },
      { name: "foreground", value: resolvedTheme.colors.foreground },
      { name: "foregroundMuted", value: resolvedTheme.colors.foregroundMuted },
      { name: "border", value: resolvedTheme.colors.border },
      { name: "borderAccent", value: resolvedTheme.colors.borderAccent },
      { name: "destructive", value: resolvedTheme.colors.destructive },
      { name: "statusSuccess", value: resolvedTheme.colors.statusSuccess },
      { name: "statusWarning", value: resolvedTheme.colors.statusWarning },
    ],
    [resolvedTheme],
  );

  return (
    <View style={styles.stack}>
      <ShowcaseSubgroup label="Surface 阶梯（Unistyles 当前激活主题）">
        <View style={styles.swatchGrid}>
          {surfaceSwatches.map((item) => (
            <SurfaceSwatchCard
              key={item.name}
              name={item.name}
              value={item.value}
              note={item.note}
            />
          ))}
        </View>
      </ShowcaseSubgroup>

      <ShowcaseSubgroup label="语义与状态色">
        <View style={styles.swatchGrid}>
          {semanticSwatches.map((item) => (
            <SemanticSwatchCard key={item.name} name={item.name} value={item.value} />
          ))}
        </View>
      </ShowcaseSubgroup>

      <ShowcaseSubgroup label="按钮五种变体（Button）">
        <View style={styles.wrapRow}>
          <Button variant="default" onPress={SHOWCASE_NOOP}>
            Default (CTA)
          </Button>
          <Button variant="secondary" onPress={SHOWCASE_NOOP}>
            Secondary
          </Button>
          <Button variant="outline" onPress={SHOWCASE_NOOP}>
            Outline
          </Button>
          <Button variant="ghost" onPress={SHOWCASE_NOOP}>
            Ghost
          </Button>
          <Button variant="destructive" onPress={SHOWCASE_NOOP}>
            Destructive
          </Button>
          <Button variant="secondary" disabled onPress={SHOWCASE_NOOP}>
            Disabled
          </Button>
        </View>
      </ShowcaseSubgroup>

      <ShowcaseSubgroup label="状态徽标、开关、复选与分段器">
        <View style={styles.wrapRow}>
          <StatusBadge label="Running" variant="success" />
          <StatusBadge label="Attention" variant="warning" />
          <StatusBadge label="Failed" variant="error" />
          <StatusBadge label="Idle" variant="muted" />
          <Switch value={switchOn} onValueChange={setSwitchOn} accessibilityLabel="Demo switch" />
          <CheckboxRow
            checked={checked}
            onToggle={toggleChecked}
            accessibilityLabel="Demo checkbox"
            style={styles.checkboxRow}
          >
            <Text style={styles.inlineLabel}>Keep hidden checkpoints</Text>
          </CheckboxRow>
        </View>
        <View style={styles.narrowRow}>
          <SegmentedControl
            fill
            options={SEGMENT_OPTIONS}
            value={segment}
            onValueChange={setSegment}
          />
        </View>
      </ShowcaseSubgroup>

      <ShowcaseSubgroup label="输入框与搜索框（Field / FormTextInput / SearchField）">
        <View style={styles.formStack}>
          <Field label="API Endpoint" hint="Filled surface2 input with transparent resting border">
            <FormTextInput
              initialValue="https://api.z.ai/api/anthropic"
              monospace
              accessibilityLabel="API Endpoint"
            />
          </Field>
          <Field label="Secret Token" error="Invalid prefix: expected sk-">
            <FormTextInput
              initialValue="token-example-1234"
              secureTextEntry
              revealable
              invalid
              accessibilityLabel="Secret Token"
            />
          </Field>
          <SearchField
            value={searchText}
            onChangeText={setSearchText}
            placeholder="Filter files, sessions, or models…"
            clearAccessibilityLabel="Clear search"
            fullWidth
          />
        </View>
      </ShowcaseSubgroup>

      <ShowcaseSubgroup label="提示条（Alert）">
        <View style={styles.alertStack}>
          <Alert
            variant="info"
            size="sm"
            title="Protocol compatible"
            description="Optional fields keep older daemons and clients working seamlessly."
          />
          <Alert
            variant="warning"
            size="sm"
            title="Light theme surface1 check"
            description="Inspect Autocomplete & Dropdown menus on the Light column for contrast inversion."
          />
          <Alert
            variant="error"
            size="sm"
            description="Connection refused on 127.0.0.1:6778 — verify coordinator status."
          />
        </View>
      </ShowcaseSubgroup>

      <ShowcaseSubgroup label="Pavra 像素头像、状态点、Chip、溯源标签与空态/骨架">
        <View style={styles.wrapRow}>
          <AgentAvatar seed="mira" label="Mira" size={32} theme={palette} name={themeName} />
          <AgentAvatar seed="atlas" label="Atlas" size={32} theme={palette} name={themeName} />
          <UserAvatar label="You" size={32} theme={palette} name={themeName} />
          <StatusDot color={palette.success} border={palette.surfacePrimary} />
          <StatusDot color={palette.warning} border={palette.surfacePrimary} />
          <StatusDot color={palette.destructive} border={palette.surfacePrimary} />
          <UnreadBadge count={3} />
          <UnreadBadge count={120} />
          <Chip onPress={SHOWCASE_NOOP}>Default Chip</Chip>
          <Chip accent onPress={SHOWCASE_NOOP}>
            Accent Chip
          </Chip>
        </View>
        <ProvenanceChip provenance={SHOWCASE_PROVENANCE} onPress={SHOWCASE_NOOP} />
        <View style={styles.twoCol}>
          <View style={styles.subCard}>
            <PavraEmptyState
              title="All caught up"
              subtitle="No pending approvals, takeovers, or stalled tasks right now."
              primaryAction={EMPTY_PRIMARY_ACTION}
              compact
            />
          </View>
          <View style={styles.subCard}>
            <PavraSkeletonList count={3} compact />
          </View>
        </View>
      </ShowcaseSubgroup>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  stack: {
    gap: theme.spacing[4],
  },
  swatchGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: theme.spacing[2],
  },
  swatchCard: {
    width: 148,
    padding: theme.spacing[2],
    borderRadius: theme.borderRadius.md,
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface0,
    gap: 3,
  },
  swatchBlock: {
    height: 30,
    borderRadius: theme.borderRadius.sm,
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
  },
  swatchCardCompact: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
    paddingHorizontal: 10,
    paddingVertical: theme.spacing[1.5],
    borderRadius: theme.borderRadius.md,
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface0,
  },
  swatchDot: {
    width: 18,
    height: 18,
    borderRadius: theme.borderRadius.full,
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
  },
  swatchMeta: {
    gap: 1,
  },
  swatchName: {
    fontFamily: theme.fontFamily.mono,
    fontSize: 11,
    fontWeight: theme.fontWeight.semibold,
    color: theme.colors.foreground,
  },
  swatchHex: {
    fontFamily: theme.fontFamily.mono,
    fontSize: 10,
    color: theme.colors.foregroundMuted,
  },
  swatchNote: {
    fontSize: 10,
    color: theme.colors.foregroundMuted,
  },
  wrapRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: theme.spacing[2],
  },
  narrowRow: {
    maxWidth: 320,
  },
  checkboxRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
  },
  inlineLabel: {
    fontSize: theme.fontSize.base,
    color: theme.colors.foreground,
  },
  formStack: {
    gap: theme.spacing[3],
    maxWidth: 480,
  },
  alertStack: {
    gap: theme.spacing[2],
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
    padding: theme.spacing[2],
  },
}));
