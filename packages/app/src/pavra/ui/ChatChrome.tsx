import {
  MenuItem,
  MenuRoot,
  MenuSeparator,
  MenuSurface,
  useMenuContext,
} from "@/components/ui/menu";
import { useIsCompactFormFactor } from "@/constants/layout";
import { isWeb } from "@/constants/platform";
// Presentation extracted/adapted from Bigbang Chat.tsx MessageRow and header.
// Native execution, tool calls and approvals are rendered by Paseo in Studio.
import {
  createContext,
  useContext,
  useMemo,
  useRef,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { Smartphone } from "lucide-react-native";
import { Pressable, Text, View } from "react-native";
import type { ForwardedFrom } from "../../../../../extensions/pavra/shared/contracts";
import { formatForwardedBadge } from "../chat-actions";
import { usePhoneControlStore } from "../phone-control";
import { AgentAvatar, StatusDot } from "./avatars";
import { shouldCollapseLongMessage } from "./EmptyState";
import type { ParsedFileRef } from "./fileRefParser";
import { GlobalSearchButton } from "./GlobalSearchModal";
import {
  ActivityIcon,
  BookmarkIcon,
  BoxesIcon,
  BriefcaseIcon,
  CheckIcon,
  ChatIcon,
  CopyIcon,
  FileTextIcon,
  ForwardIcon,
  MenuIcon,
  MoreIcon,
  CloseIcon,
  ArrowLeftIcon,
  QuoteIcon,
  SettingsIcon,
  SmilePlusIcon,
} from "./icons";
import { MessageMarkdown } from "./MessageMarkdown";
import { MessageSwipeReveal } from "./MessageSwipe";
import { ProvenanceChip, type TurnProvenanceSummary } from "./ProvenanceChip";
import { copyText } from "./clipboard";
import { formatLiveTurnStatus } from "../live-turn";
import { usePavraApkUpdaterStore } from "../use-pavra-apk-updater";
import { bubbleShadow, ctrlShadow, text as type, selectedFillProps, webTransition } from "./theme";
import { useTheme } from "./ThemeProvider";

export const ComposerFooterChipContext = createContext(false);

export function HeaderIconButton({
  label,
  onPress,
  size = 32,
  children,
}: {
  label: string;
  onPress(): void;
  size?: number;
  children: ReactNode;
}) {
  const { palette: t, name } = useTheme();
  return (
    <Pressable
      role="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={(state) => {
        const hovered = Boolean((state as { hovered?: boolean }).hovered);
        return [
          {
            width: size,
            height: size,
            borderRadius: 10,
            borderWidth: 1,
            borderColor: t.retroBorderLight,
            backgroundColor: hovered ? t.surfaceHover : t.surfaceElevated,
            alignItems: "center",
            justifyContent: "center",
            ...webTransition("background-color 120ms ease"),
          },
          ctrlShadow(t, name),
        ];
      }}
    >
      {children}
    </Pressable>
  );
}

export function StudioButton({ label, onPress }: { label: string; onPress(): void }) {
  const { palette: t, name } = useTheme();
  return (
    <Pressable
      role="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={(state) => {
        const hovered = Boolean((state as { hovered?: boolean }).hovered);
        return [
          {
            height: 32,
            paddingHorizontal: 10,
            borderRadius: 10,
            borderWidth: 1,
            borderColor: t.retroBorderLight,
            backgroundColor: hovered ? t.surfaceHover : t.surfaceElevated,
            flexDirection: "row",
            alignItems: "center",
            gap: 6,
            ...webTransition("background-color 120ms ease"),
          },
          ctrlShadow(t, name),
        ];
      }}
    >
      <BoxesIcon color={t.textSecondary} size={13} />
      <Text style={type(t.textSecondary, 11, { fontWeight: "600" })}>Studio</Text>
    </Pressable>
  );
}

export function PhoneControlHeaderButton({
  onPress,
  compact = false,
}: {
  onPress(): void;
  compact?: boolean;
}) {
  const { palette: t, name } = useTheme();
  const enabled = usePhoneControlStore((state) => state.enabled);
  const active = usePhoneControlStore((state) => Boolean(state.liveExecution?.active));
  let iconColor = t.textSecondary;
  if (active) {
    iconColor = t.onAccent;
  } else if (enabled) {
    iconColor = t.success;
  }
  return (
    <Pressable
      testID="chat-header-phone-control-btn"
      role="button"
      accessibilityLabel="Phone control"
      onPress={onPress}
      style={(state) => {
        const hovered = Boolean((state as { hovered?: boolean }).hovered);
        let bg = t.surfaceElevated;
        if (active) {
          bg = hovered ? t.brandAccentHover : t.brandAccent;
        } else if (hovered) {
          bg = t.surfaceHover;
        }
        return [
          {
            width: compact ? 34 : undefined,
            height: compact ? 34 : 32,
            paddingHorizontal: compact ? 0 : 10,
            borderRadius: 10,
            borderWidth: 1,
            borderColor: active ? t.retroBorder : t.retroBorderLight,
            backgroundColor: bg,
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "center",
            gap: 6,
            ...webTransition("background-color 120ms ease"),
          },
          ctrlShadow(t, name),
        ];
      }}
    >
      <Smartphone color={iconColor} size={compact ? 14 : 13} strokeWidth={2} aria-hidden />
      {!compact ? (
        <Text style={type(active ? t.onAccent : t.textSecondary, 11, { fontWeight: "600" })}>
          Phone
        </Text>
      ) : null}
    </Pressable>
  );
}

function ChatHeaderTrailingActions({
  label,
  compact = false,
  onOpenSearch,
  onOpenPhoneControl,
  onOpenStudio,
  onEdit,
}: {
  label: string;
  compact?: boolean;
  onOpenSearch?: () => void;
  onOpenPhoneControl?: () => void;
  onOpenStudio?: () => void;
  onEdit?: () => void;
}) {
  const { palette: t } = useTheme();
  const hasAny = Boolean(onOpenSearch || onOpenPhoneControl || onOpenStudio || onEdit);
  if (!hasAny) return null;
  return (
    <>
      {!compact ? (
        <View
          style={{
            width: 1,
            height: 18,
            backgroundColor: t.dividerLine,
            marginHorizontal: 2,
          }}
        />
      ) : null}
      {onOpenSearch ? <GlobalSearchButton compact={compact} onPress={onOpenSearch} /> : null}
      {onOpenPhoneControl ? (
        <PhoneControlHeaderButton compact={compact} onPress={onOpenPhoneControl} />
      ) : null}
      {onOpenStudio ? <StudioButton label="Open in Studio" onPress={onOpenStudio} /> : null}
      {onEdit ? (
        <HeaderIconButton label={`Edit ${label}`} onPress={onEdit} size={compact ? 34 : 32}>
          <SettingsIcon color={t.textSecondary} size={15} />
        </HeaderIconButton>
      ) : null}
    </>
  );
}

function ChatHeaderTabsRow({
  tabs,
  tab,
  compact,
  onTab,
}: {
  tabs: ReadonlyArray<{ id: string; label: string }>;
  tab: string;
  compact: boolean;
  onTab(value: string): void;
}) {
  const { palette: t, name } = useTheme();
  return (
    <>
      {tabs.map((item) => {
        const selected = tab === item.id;
        return (
          <Pressable
            key={item.id}
            role="button"
            accessibilityLabel={item.label}
            accessibilityState={{ selected }}
            onPress={() => onTab(item.id)}
            {...selectedFillProps(selected)}
            style={(state) => {
              const hovered = Boolean((state as { hovered?: boolean }).hovered);
              return [
                {
                  height: compact ? 30 : 32,
                  borderRadius: 10,
                  borderWidth: selected ? 1 : 0,
                  borderColor: selected ? t.retroBorder : "transparent",
                  backgroundColor: selected
                    ? t.brandAccentSoft
                    : hovered
                      ? t.surfaceHover
                      : "transparent",
                  paddingHorizontal: compact ? 10 : 12,
                  justifyContent: "center",
                  ...webTransition("background-color 120ms ease"),
                },
                ctrlShadow(t, name),
              ];
            }}
          >
            <Text
              style={type(selected ? t.textPrimary : t.textSecondary, 12, {
                fontWeight: "600",
              })}
            >
              {item.label}
            </Text>
          </Pressable>
        );
      })}
    </>
  );
}

export function ChatHeader({
  label,
  seed,
  group,
  subtitle,
  connected,
  tab,
  onTab,
  onSidebar,
  onEdit,
  onOpenStudio,
  onOpenSearch,
  onOpenPhoneControl,
}: {
  label: string;
  seed: string;
  group: boolean;
  subtitle?: string;
  connected: boolean;
  tab: string;
  onTab(value: string): void;
  onSidebar?: () => void;
  onEdit?: () => void;
  onOpenStudio?: () => void;
  onOpenSearch?: () => void;
  onOpenPhoneControl?: () => void;
}) {
  const { palette: t, name } = useTheme();
  const compact = useIsCompactFormFactor();
  const hasApkUpdate = usePavraApkUpdaterStore((state) => Boolean(state.availableRelease));
  const tabs = [
    { id: "chat", label: "Chat" },
    { id: "task", label: "Task" },
    { id: "routines", label: "Routines" },
    ...(!group
      ? [
          { id: "memory", label: "Memory" },
          { id: "playbooks", label: "Playbooks" },
        ]
      : []),
  ];
  return (
    <View
      style={{
        minHeight: 56,
        backgroundColor: t.surfacePrimary,
        paddingHorizontal: compact ? 10 : 14,
        paddingVertical: 9,
        borderBottomWidth: 1,
        borderBottomColor: t.dividerLine,
        justifyContent: "center",
        gap: compact ? 8 : 0,
      }}
    >
      <View
        style={{
          flexDirection: "row",
          flexWrap: compact ? "nowrap" : "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          columnGap: compact ? 8 : 12,
          rowGap: 8,
        }}
      >
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: compact ? 8 : 10,
            flex: 1,
            minWidth: compact ? 0 : 160,
          }}
        >
          {onSidebar ? (
            <View style={{ position: "relative" }}>
              <HeaderIconButton label="Open sidebar" onPress={onSidebar} size={34}>
                <MenuIcon color={t.textSecondary} size={16} />
              </HeaderIconButton>
              {hasApkUpdate ? (
                <View
                  pointerEvents="none"
                  style={{
                    position: "absolute",
                    top: -2,
                    right: -2,
                    width: 9,
                    height: 9,
                    borderRadius: 5,
                    backgroundColor: t.brandAccent,
                    borderWidth: 1.5,
                    borderColor: t.surfacePrimary,
                  }}
                />
              ) : null}
            </View>
          ) : null}
          <View style={{ position: "relative" }}>
            <AgentAvatar seed={seed} label={label} size={34} theme={t} name={name} />
            <View style={{ position: "absolute", right: -2, bottom: -2 }}>
              <StatusDot color={connected ? t.success : t.destructive} border={t.surfacePrimary} />
            </View>
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text
              role="heading"
              numberOfLines={1}
              style={type(t.textPrimary, 14, { fontWeight: "700" })}
            >
              {label}
            </Text>
            <Text
              numberOfLines={1}
              style={
                subtitle
                  ? type(t.textSecondary, 11, { marginTop: 1 })
                  : type(t.textMuted, 10, {
                      letterSpacing: 1.4,
                      textTransform: "uppercase",
                      marginTop: 2,
                    })
              }
            >
              {subtitle ?? (group ? "Group chat" : "Private chat")}
            </Text>
          </View>
        </View>
        {compact ? (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 5, flexShrink: 0 }}>
            <ChatHeaderTrailingActions
              label={label}
              compact
              onOpenSearch={onOpenSearch}
              onOpenPhoneControl={onOpenPhoneControl}
              onOpenStudio={onOpenStudio}
              onEdit={onEdit}
            />
          </View>
        ) : (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
            <ChatHeaderTabsRow tabs={tabs} tab={tab} compact={false} onTab={onTab} />
            <ChatHeaderTrailingActions
              label={label}
              onOpenSearch={onOpenSearch}
              onOpenPhoneControl={onOpenPhoneControl}
              onOpenStudio={onOpenStudio}
              onEdit={onEdit}
            />
          </View>
        )}
      </View>
      {compact ? (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 5, flexWrap: "wrap" }}>
          <ChatHeaderTabsRow tabs={tabs} tab={tab} compact onTab={onTab} />
        </View>
      ) : null}
    </View>
  );
}
export function Chip({
  children,
  onPress,
  label,
  disabled = false,
  accent = false,
}: {
  children: ReactNode;
  onPress(): void;
  label?: string;
  disabled?: boolean;
  accent?: boolean;
}) {
  const { palette: t, name } = useTheme();
  const inComposerFooter = useContext(ComposerFooterChipContext);
  return (
    <Pressable
      role="button"
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      style={(state) => {
        const hovered = Boolean((state as { hovered?: boolean }).hovered) && !disabled;
        const borderlessSoft = inComposerFooter && !accent;
        return [
          {
            minHeight: 26,
            borderRadius: 999,
            borderWidth: borderlessSoft || accent ? 0 : 1,
            borderColor: borderlessSoft || accent ? "transparent" : t.retroBorderLight,
            backgroundColor: accent
              ? hovered
                ? t.brandAccentHover
                : t.brandAccent
              : borderlessSoft
                ? hovered
                  ? t.surfaceHover
                  : t.surfaceSecondary
                : hovered
                  ? t.surfaceHover
                  : t.surfaceElevated,
            paddingHorizontal: 10,
            justifyContent: "center",
            opacity: disabled ? 0.45 : 1,
            ...webTransition("background-color 120ms ease"),
          },
          ctrlShadow(t, name),
        ];
      }}
    >
      <Text style={type(accent ? t.onAccent : t.textSecondary, 11, { fontWeight: "600" })}>
        {children}
      </Text>
    </Pressable>
  );
}
export function ProcessIconButton({
  onPress,
  label = "View process",
}: {
  onPress(): void;
  label?: string;
}) {
  const { palette: t, name } = useTheme();
  return (
    <Pressable
      role="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={(state) => {
        const hovered = Boolean((state as { hovered?: boolean }).hovered);
        return [
          {
            width: 26,
            height: 24,
            borderRadius: 8,
            borderWidth: 1,
            borderColor: t.retroBorderLight,
            backgroundColor: hovered ? t.surfaceHover : t.surfaceElevated,
            alignItems: "center",
            justifyContent: "center",
            ...webTransition("background-color 120ms ease"),
          },
          ctrlShadow(t, name),
        ];
      }}
    >
      <ActivityIcon color={t.textSecondary} size={13} />
    </Pressable>
  );
}

function SideActionIcon({
  label,
  onPress,
  children,
}: {
  label: string;
  onPress(): void;
  children(color: string): ReactNode;
}) {
  const { palette: t } = useTheme();
  return (
    <Pressable
      role="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={(state) => {
        const hovered = Boolean((state as { hovered?: boolean }).hovered);
        return {
          width: 26,
          height: 26,
          borderRadius: 999,
          backgroundColor: hovered ? t.surfaceHover : "transparent",
          alignItems: "center",
          justifyContent: "center",
          ...webTransition("background-color 120ms ease, opacity 120ms ease"),
        };
      }}
    >
      {(state) => {
        const hovered = Boolean((state as { hovered?: boolean }).hovered);
        return children(hovered ? t.textPrimary : t.textMuted);
      }}
    </Pressable>
  );
}

export const QUICK_REACTION_EMOJIS = ["👍", "❤️", "🔥", "🎉", "👀"] as const;

function MessageMoreTrigger() {
  const { palette: t } = useTheme();
  const ctx = useMenuContext("MessageMoreTrigger");
  return (
    <Pressable
      ref={ctx.triggerRef}
      collapsable={false}
      role="button"
      accessibilityLabel="More actions"
      accessibilityState={{ expanded: ctx.open }}
      onPress={() => {
        ctx.setAnchorRect(null);
        ctx.setOpen(!ctx.open);
      }}
      style={(state) => {
        const hovered = Boolean((state as { hovered?: boolean }).hovered);
        return {
          width: 26,
          height: 26,
          borderRadius: 999,
          backgroundColor: hovered || ctx.open ? t.surfaceHover : "transparent",
          alignItems: "center",
          justifyContent: "center",
          ...webTransition("background-color 120ms ease, opacity 120ms ease"),
        };
      }}
    >
      {(state) => {
        const hovered = Boolean((state as { hovered?: boolean }).hovered);
        return <MoreIcon color={hovered || ctx.open ? t.textPrimary : t.textMuted} size={14} />;
      }}
    </Pressable>
  );
}

function MessageSideActions({
  visible,
  copied,
  content,
  user,
  compact,
  onCopied,
  onReact,
  onReply,
}: {
  visible: boolean;
  copied: boolean;
  content: string;
  user: boolean;
  compact: boolean;
  onCopied(copied: boolean): void;
  onReact?: (emoji: string) => void;
  onReply?: () => void;
}) {
  const { palette: t } = useTheme();
  const menuCtx = useMenuContext("MessageSideActions");
  if (!isWeb) return null;
  return (
    <View
      testID="message-side-actions"
      pointerEvents={visible ? "auto" : "none"}
      style={
        compact
          ? {
              display: visible ? "flex" : "none",
              marginTop: 4,
              alignSelf: user ? "flex-end" : "flex-start",
              flexDirection: "row",
              alignItems: "center",
              gap: 4,
              opacity: visible ? 1 : 0,
              ...webTransition("opacity 140ms ease"),
            }
          : {
              flexDirection: "row",
              alignItems: "center",
              gap: 2,
              flexShrink: 0,
              opacity: visible ? 1 : 0,
              ...webTransition("opacity 140ms ease"),
            }
      }
    >
      {onReact ? (
        <SideActionIcon
          label="Add reaction"
          onPress={() => {
            menuCtx.setAnchorRect(null);
            menuCtx.setOpen(!menuCtx.open);
          }}
        >
          {(color) => <SmilePlusIcon color={color} size={14} />}
        </SideActionIcon>
      ) : null}
      <SideActionIcon
        label={copied ? "Copied" : "Copy message"}
        onPress={() => {
          void copyText(content).then((status) => {
            return onCopied(status === "copied");
          });
        }}
      >
        {(color) =>
          copied ? <CheckIcon color={t.success} size={14} /> : <CopyIcon color={color} size={14} />
        }
      </SideActionIcon>
      {onReply ? (
        <SideActionIcon label="Reply in thread" onPress={onReply}>
          {(color) => <ChatIcon color={color} size={14} />}
        </SideActionIcon>
      ) : null}
      <MessageMoreTrigger />
    </View>
  );
}

function MessageQuickReactionsBar({
  id,
  reactions,
  onReact,
}: {
  id: string;
  reactions?: Record<string, string[]>;
  onReact: (emoji: string) => void;
}) {
  const { palette: t } = useTheme();
  const ctx = useMenuContext("MessageQuickReactionsBar");
  return (
    <>
      <View
        testID={`message-quick-reactions-${id}`}
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 4,
          paddingHorizontal: 10,
          paddingVertical: 6,
        }}
      >
        {QUICK_REACTION_EMOJIS.map((emoji) => {
          const active = Boolean(reactions?.[emoji]?.includes("user"));
          return (
            <Pressable
              key={emoji}
              testID={`message-react-${id}-${emoji}`}
              role="menuitem"
              accessibilityLabel={`React with ${emoji}`}
              accessibilityState={{ selected: active }}
              onPress={() => {
                ctx.selectItem(() => onReact(emoji), true);
              }}
              style={(state) => {
                const hovered = Boolean((state as { hovered?: boolean }).hovered);
                return {
                  width: 30,
                  height: 30,
                  borderRadius: 8,
                  borderWidth: active ? 1 : 0,
                  borderColor: active ? t.brandAccent : "transparent",
                  backgroundColor: active
                    ? t.brandAccentMuted
                    : hovered
                      ? t.surfaceHover
                      : "transparent",
                  alignItems: "center",
                  justifyContent: "center",
                };
              }}
            >
              <Text style={type(t.textPrimary, 15)}>{emoji}</Text>
            </Pressable>
          );
        })}
      </View>
      <MenuSeparator />
    </>
  );
}

export function MessageContextMenu({
  id,
  sender,
  user,
  copied,
  content,
  reactions,
  saved,
  onCopied,
  onReact,
  onQuote,
  onReply,
  onOpenProcess,
  onToggleSave,
  onForward,
  onPromoteToTask,
  onSavePlaybook,
}: {
  id: string;
  sender?: string;
  user: boolean;
  copied: boolean;
  content: string;
  reactions?: Record<string, string[]>;
  saved?: boolean;
  onCopied(copied: boolean): void;
  onReact?: (emoji: string) => void;
  onQuote?: () => void;
  onReply?: () => void;
  onOpenProcess?: () => void;
  onToggleSave?: () => void;
  onForward?: () => void;
  onPromoteToTask?: () => void;
  onSavePlaybook?: () => void;
  onClose?: () => void;
}) {
  const { palette: t } = useTheme();
  const copyLabel = copied ? "Copied" : "Copy message";
  const saveLabel = saved ? "Remove bookmark" : "Save message";
  return (
    <MenuSurface
      testID={`message-context-menu-${id}`}
      side="bottom"
      align={user ? "start" : "end"}
      offset={6}
      minWidth={196}
      sheetTitle={user ? "Message actions" : (sender ?? "Message actions")}
    >
      {onReact ? (
        <MessageQuickReactionsBar id={id} reactions={reactions} onReact={onReact} />
      ) : null}
      <MenuItem
        leading={
          copied ? (
            <CheckIcon color={t.success} size={14} />
          ) : (
            <CopyIcon color={t.textSecondary} size={14} />
          )
        }
        onSelect={() => {
          void copyText(content).then((status) => {
            onCopied(status === "copied");
            return undefined;
          });
        }}
      >
        {copyLabel}
      </MenuItem>
      {onReply ? (
        <MenuItem leading={<ChatIcon color={t.textSecondary} size={14} />} onSelect={onReply}>
          Reply in thread
        </MenuItem>
      ) : null}
      {onQuote ? (
        <MenuItem leading={<QuoteIcon color={t.textSecondary} size={14} />} onSelect={onQuote}>
          Quote message
        </MenuItem>
      ) : null}
      {onToggleSave ? (
        <MenuItem
          testID={`message-save-${id}`}
          leading={
            <BookmarkIcon
              color={saved ? t.brandAccent : t.textSecondary}
              size={14}
              filled={saved}
            />
          }
          onSelect={onToggleSave}
        >
          {saveLabel}
        </MenuItem>
      ) : null}
      {onForward ? (
        <MenuItem
          testID={`message-forward-${id}`}
          leading={<ForwardIcon color={t.textSecondary} size={14} />}
          onSelect={onForward}
        >
          Forward message
        </MenuItem>
      ) : null}
      {onPromoteToTask ? (
        <MenuItem
          testID={`message-promote-task-${id}`}
          leading={<BriefcaseIcon color={t.textSecondary} size={14} />}
          onSelect={onPromoteToTask}
        >
          Promote to task
        </MenuItem>
      ) : null}
      {!user && onSavePlaybook ? (
        <MenuItem
          testID={`message-save-playbook-${id}`}
          leading={<FileTextIcon color={t.textSecondary} size={14} />}
          onSelect={onSavePlaybook}
        >
          Save as playbook
        </MenuItem>
      ) : null}
      {!user && onOpenProcess ? (
        <MenuItem
          leading={<ActivityIcon color={t.textSecondary} size={14} />}
          onSelect={onOpenProcess}
        >
          View process
        </MenuItem>
      ) : null}
    </MenuSurface>
  );
}

export { MessageContextMenu as MessageActionsSheet };

function MessageReactionPills({
  id,
  user,
  reactions,
  onReact,
}: {
  id: string;
  user: boolean;
  reactions?: Record<string, string[]>;
  onReact?: (emoji: string) => void;
}) {
  const { palette: t, name } = useTheme();
  if (!reactions) return null;
  const entries = Object.entries(reactions).filter(([, actors]) => actors.length > 0);
  if (entries.length === 0) return null;
  return (
    <View
      testID={`message-reactions-${id}`}
      style={{
        marginTop: 5,
        flexDirection: "row",
        flexWrap: "wrap",
        alignItems: "center",
        justifyContent: user ? "flex-end" : "flex-start",
        gap: 5,
      }}
    >
      {entries.map(([emoji, actors]) => {
        const active = actors.includes("user");
        return (
          <Pressable
            key={emoji}
            testID={`reaction-pill-${id}-${emoji}`}
            role="button"
            accessibilityLabel={`Reaction ${emoji} ${actors.length}`}
            accessibilityState={{ selected: active }}
            disabled={!onReact}
            onPress={() => onReact?.(emoji)}
            style={[
              {
                minHeight: 24,
                borderRadius: 999,
                borderWidth: 1,
                borderColor: active ? t.brandAccent : t.retroBorder,
                backgroundColor: active ? t.brandAccentMuted : t.surfaceElevated,
                paddingHorizontal: 8,
                paddingVertical: 2,
                flexDirection: "row",
                alignItems: "center",
                gap: 4,
              },
              ctrlShadow(t, name),
            ]}
          >
            <Text style={type(t.textPrimary, 11, { fontWeight: active ? "700" : "600" })}>
              {`${emoji} ${actors.length}`}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function MessageFooterChips({ replyCount, onReply }: { replyCount: number; onReply?: () => void }) {
  if (!onReply || replyCount <= 0) return null;
  return (
    <View
      style={{
        marginTop: 6,
        flexDirection: "row",
        flexWrap: "wrap",
        alignItems: "center",
        gap: 6,
      }}
    >
      <Chip onPress={onReply} label="Open thread">
        {replyCount} {replyCount === 1 ? "reply" : "replies"}
      </Chip>
    </View>
  );
}

function MessageHeaderRow({
  id,
  sender,
  user,
  alignment,
  routineBadge,
  forwardedLabel,
  saved,
}: {
  id: string;
  sender: string;
  user?: boolean;
  alignment: "flex-start" | "flex-end";
  routineBadge?: string;
  forwardedLabel: string | null;
  saved?: boolean;
}) {
  const { palette: t } = useTheme();
  const hasBadges = Boolean(routineBadge || forwardedLabel || saved);
  if (user && !hasBadges) return null;
  return (
    <View
      style={{
        flexDirection: "row",
        flexWrap: "wrap",
        alignItems: "center",
        justifyContent: alignment,
        gap: 6,
        marginBottom: 4,
        width: "100%",
      }}
    >
      {!user ? (
        <Text style={type(t.textPrimary, 15, { fontWeight: "600", flexShrink: 1 })}>{sender}</Text>
      ) : null}
      {routineBadge ? (
        <View
          testID={`routine-badge-${id}`}
          style={{
            borderRadius: 999,
            borderWidth: 1,
            borderColor: t.retroBorder,
            backgroundColor: t.surfaceElevated,
            paddingHorizontal: 7,
            paddingVertical: 1,
          }}
        >
          <Text style={type(t.textSecondary, 10, { fontWeight: "600" })}>{routineBadge}</Text>
        </View>
      ) : null}
      {forwardedLabel ? (
        <View
          testID={`forwarded-badge-${id}`}
          style={{
            borderRadius: 999,
            borderWidth: 1,
            borderColor: t.retroBorder,
            backgroundColor: t.surfaceElevated,
            paddingHorizontal: 7,
            paddingVertical: 1,
            flexDirection: "row",
            alignItems: "center",
            gap: 4,
          }}
        >
          <ForwardIcon color={t.textSecondary} size={10} />
          <Text style={type(t.textSecondary, 10, { fontWeight: "600" })}>{forwardedLabel}</Text>
        </View>
      ) : null}
      {saved ? (
        <View
          testID={`saved-badge-${id}`}
          style={{
            borderRadius: 999,
            borderWidth: 1,
            borderColor: t.retroBorder,
            backgroundColor: t.brandAccentSoft,
            paddingHorizontal: 6,
            paddingVertical: 1,
            flexDirection: "row",
            alignItems: "center",
            gap: 3,
          }}
        >
          <BookmarkIcon color={t.textPrimary} size={10} filled />
          <Text style={type(t.textPrimary, 10, { fontWeight: "700" })}>Saved</Text>
        </View>
      ) : null}
    </View>
  );
}

function MessageHighlightRing({ id, highlighted }: { id: string; highlighted?: boolean }) {
  const { palette: t } = useTheme();
  if (!highlighted) return null;
  return (
    <View
      testID={`message-highlighted-${id}`}
      pointerEvents="none"
      style={{
        position: "absolute",
        top: 0,
        bottom: 0,
        left: 0,
        right: 0,
        borderRadius: 14,
        borderWidth: 2,
        borderColor: t.brandAccent,
        backgroundColor: t.brandAccentSoft,
      }}
    />
  );
}

function readEventAnchorRect(
  event: unknown,
): { x: number; y: number; width: number; height: number } | null {
  if (typeof event !== "object" || event === null) return null;
  const nativeEvent = Reflect.get(event, "nativeEvent");
  const source = typeof nativeEvent === "object" && nativeEvent !== null ? nativeEvent : event;
  const x = Reflect.get(source, "clientX") ?? Reflect.get(source, "pageX");
  const y = Reflect.get(source, "clientY") ?? Reflect.get(source, "pageY");
  return typeof x === "number" && typeof y === "number" ? { x, y, width: 1, height: 1 } : null;
}

function MessageBubbleRow({
  sender,
  user,
  compact,
  alignment,
  sideActions,
  children,
}: {
  sender: string;
  user: boolean;
  compact: boolean;
  alignment: "flex-start" | "flex-end";
  sideActions: ReactNode;
  children: ReactNode;
}) {
  const { palette: t, name } = useTheme();
  const menuCtx = useMenuContext("MessageBubbleRow");
  const openPointMenu = (event: unknown) => {
    menuCtx.setAnchorRect(readEventAnchorRect(event));
    menuCtx.setOpen(true);
  };
  const openCenteredMenu = () => {
    menuCtx.setAnchorRect(null);
    menuCtx.setOpen(!menuCtx.open);
  };
  const webContextMenuProps = isWeb
    ? ({
        onContextMenu: (event: { preventDefault?: () => void }) => {
          event.preventDefault?.();
          openPointMenu(event);
        },
      } as Record<string, unknown>)
    : undefined;

  return (
    <>
      <View
        style={{
          position: "relative",
          flexDirection: "row",
          alignItems: "center",
          justifyContent: alignment,
          gap: compact ? 6 : 8,
          maxWidth: "100%",
        }}
      >
        {!compact && user ? sideActions : null}
        <Pressable
          accessibilityLabel={`Message from ${sender}`}
          onPress={!isWeb || menuCtx.open ? openCenteredMenu : undefined}
          onLongPress={
            isWeb
              ? undefined
              : () => {
                  menuCtx.setAnchorRect(null);
                  menuCtx.setOpen(true);
                }
          }
          delayLongPress={isWeb ? undefined : 280}
          {...webContextMenuProps}
          style={{ position: "relative", flexShrink: 1, maxWidth: compact ? "100%" : "82%" }}
        >
          <View
            style={[
              {
                maxWidth: "100%",
                borderRadius: 18,
                borderWidth: 0,
                backgroundColor: user ? t.msgBubbleHighlight : t.msgBubble,
                paddingHorizontal: 16,
                paddingVertical: 12,
              },
              bubbleShadow(t, name),
            ]}
          >
            {children}
          </View>
        </Pressable>
        {!compact && !user ? sideActions : null}
      </View>
      {compact ? sideActions : null}
    </>
  );
}

export function ChatMessage({
  id,
  content,
  sender,
  seed,
  user,
  createdAt,
  replyCount,
  reactions,
  onReact,
  onReply,
  onQuote,
  onOpenProcess,
  onToggleSave,
  onForward,
  onPromoteToTask,
  onSavePlaybook,
  saved,
  forwardedFrom,
  provenance,
  workspaceCwd,
  onPressFileRef,
  onOpenPortPreview,
  onQuoteTableSelection,
  quote,
  routineBadge,
  highlighted = false,
  children,
}: {
  id: string;
  content: string;
  sender: string;
  seed: string;
  user: boolean;
  createdAt: number;
  replyCount: number;
  reactions?: Record<string, string[]>;
  onReact?: (emoji: string) => void;
  onReply?: () => void;
  /** Quotes this message in the composer. Group chats offer it on assistant replies. */
  onQuote?: () => void;
  /** Opens the process drawer for the turn that produced this assistant message. */
  onOpenProcess?: () => void;
  onToggleSave?: () => void;
  onForward?: () => void;
  onPromoteToTask?: () => void;
  onSavePlaybook?: () => void;
  saved?: boolean;
  forwardedFrom?: ForwardedFrom;
  provenance?: TurnProvenanceSummary;
  workspaceCwd?: string;
  onPressFileRef?: (ref: ParsedFileRef) => void;
  onOpenPortPreview?: (url: string) => void;
  onQuoteTableSelection?: (markdown: string) => void;
  /** The message this one answers, shown as a compact block above its text. */
  quote?: { sender: string; text: string };
  /** Compact routine origin badge (e.g. `Routine · 早间汇总`). */
  routineBadge?: string;
  /** Whether this message row is temporarily highlighted after a jump-to-message action. */
  highlighted?: boolean;
  children?: ReactNode;
}) {
  const { palette: t, name } = useTheme();
  const compact = useIsCompactFormFactor();
  const [hovered, setHovered] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const showChrome = () => {
    if (hideTimer.current) clearTimeout(hideTimer.current);
    setHovered(true);
  };
  const hideChrome = () => {
    if (hideTimer.current) clearTimeout(hideTimer.current);
    hideTimer.current = setTimeout(() => setHovered(false), 350);
  };
  useEffect(
    () => () => {
      if (hideTimer.current) clearTimeout(hideTimer.current);
    },
    [],
  );

  const alignment = user ? "flex-end" : "flex-start";
  const forwardedLabel = formatForwardedBadge(forwardedFrom);
  const avatar = !user ? (
    <AgentAvatar seed={seed} label={sender} size={32} theme={t} name={name} />
  ) : null;
  const sideActions = (
    <MessageSideActions
      visible={hovered || menuOpen}
      copied={copied}
      content={content}
      user={user}
      compact={compact}
      onCopied={setCopied}
      onReact={onReact}
      onReply={onReply}
    />
  );
  return (
    <MenuRoot open={menuOpen} onOpenChange={setMenuOpen} compactMode="sheet">
      <MessageSwipeReveal createdAt={createdAt} side={user ? "start" : "end"}>
        <View
          testID={`message-${id}`}
          onPointerEnter={showChrome}
          onPointerLeave={hideChrome}
          style={{
            position: "relative",
            flexDirection: "row",
            justifyContent: alignment,
            alignItems: "flex-start",
            gap: 10,
            paddingHorizontal: 4,
            paddingVertical: 6,
            maxWidth: "100%",
          }}
        >
          <MessageHighlightRing id={id} highlighted={highlighted} />
          {avatar}
          <View
            style={{
              flex: 1,
              minWidth: 0,
              maxWidth: "100%",
              alignItems: alignment,
            }}
          >
            <MessageHeaderRow
              id={id}
              sender={sender}
              user={user}
              alignment={alignment}
              routineBadge={routineBadge}
              forwardedLabel={forwardedLabel}
              saved={saved}
            />
            <MessageBubbleRow
              sender={sender}
              user={user}
              compact={compact}
              alignment={alignment}
              sideActions={sideActions}
            >
              <MessageBody
                id={id}
                content={content}
                user={user}
                quote={quote}
                workspaceCwd={workspaceCwd}
                onPressFileRef={onPressFileRef}
                onOpenPortPreview={onOpenPortPreview}
                onQuoteTableSelection={onQuoteTableSelection}
              />
            </MessageBubbleRow>
            <MessageReactionPills id={id} user={user} reactions={reactions} onReact={onReact} />
            {!user && provenance ? (
              <ProvenanceChip
                testID={`provenance-chip-${id}`}
                provenance={provenance}
                onPress={onOpenProcess}
              />
            ) : null}
            <MessageContextMenu
              id={id}
              sender={sender}
              user={user}
              copied={copied}
              content={content}
              reactions={reactions}
              saved={saved}
              onCopied={setCopied}
              onReact={onReact}
              onQuote={onQuote}
              onReply={onReply}
              onOpenProcess={onOpenProcess}
              onToggleSave={onToggleSave}
              onForward={onForward}
              onPromoteToTask={onPromoteToTask}
              onSavePlaybook={onSavePlaybook}
            />
            {children}
            <MessageFooterChips replyCount={replyCount} onReply={onReply} />
          </View>
        </View>
      </MessageSwipeReveal>
    </MenuRoot>
  );
}
/** The message a reply answers: sender and a short excerpt, set off by a rule on the left. */
function MessageBody({
  id,
  content,
  user,
  quote,
  workspaceCwd,
  onPressFileRef,
  onOpenPortPreview,
  onQuoteTableSelection,
}: {
  id: string;
  content: string;
  user: boolean;
  quote?: { sender: string; text: string };
  workspaceCwd?: string;
  onPressFileRef?: (ref: ParsedFileRef) => void;
  onOpenPortPreview?: (url: string) => void;
  onQuoteTableSelection?: (markdown: string) => void;
}) {
  const { palette: t, name } = useTheme();
  const [expanded, setExpanded] = useState(false);
  const collapseInfo = useMemo(() => shouldCollapseLongMessage(content), [content]);
  const displayedContent =
    collapseInfo.collapsible && !expanded ? collapseInfo.previewContent : content;
  const toggleLabel = expanded ? "Show less" : `Show more (${collapseInfo.lineCount} lines)`;

  return (
    <>
      {quote ? <QuoteBlock id={id} quote={quote} user={user} /> : null}
      {user ? (
        <Text selectable style={type(t.userBubbleInk, 15, { lineHeight: 22 })}>
          {displayedContent}
        </Text>
      ) : (
        <MessageMarkdown
          content={displayedContent}
          color={t.textPrimary}
          narrow={false}
          workspaceCwd={workspaceCwd}
          onPressFileRef={onPressFileRef}
          onOpenPortPreview={onOpenPortPreview}
          onPressPortUrl={onOpenPortPreview}
          onQuoteTableSelection={onQuoteTableSelection}
        />
      )}
      {collapseInfo.collapsible ? (
        <Pressable
          testID={`message-expand-toggle-${id}`}
          role="button"
          accessibilityLabel={toggleLabel}
          onPress={(event) => {
            event.stopPropagation?.();
            setExpanded((prev) => !prev);
          }}
          style={(state) => {
            const hovered = Boolean((state as { hovered?: boolean }).hovered);
            return [
              {
                marginTop: 6,
                alignSelf: "flex-start",
                minHeight: 24,
                borderRadius: 999,
                borderWidth: 1,
                borderColor: t.retroBorder,
                backgroundColor: hovered ? t.surfaceHover : t.surfaceElevated,
                paddingHorizontal: 10,
                paddingVertical: 2,
                justifyContent: "center",
                ...webTransition("background-color 120ms ease"),
              },
              ctrlShadow(t, name),
            ];
          }}
        >
          <Text style={type(t.textPrimary, 11, { fontWeight: "700" })}>{toggleLabel}</Text>
        </Pressable>
      ) : null}
    </>
  );
}
function QuoteBlock({
  id,
  quote,
  user,
}: {
  id: string;
  quote: { sender: string; text: string };
  user: boolean;
}) {
  const { palette: t } = useTheme();
  return (
    <View
      testID={`quote-${id}`}
      style={{
        borderLeftWidth: 3,
        borderLeftColor: user ? "rgba(255, 255, 255, 0.45)" : t.retroBorder,
        paddingLeft: 8,
        marginBottom: 6,
        gap: 1,
      }}
    >
      <Text style={type(user ? t.userBubbleInk : t.textMuted, 11, { fontWeight: "600" })}>
        {quote.sender}
      </Text>
      <Text
        numberOfLines={2}
        style={type(user ? t.userBubbleInk : t.textSecondary, 11, { opacity: 0.8 })}
      >
        {quote.text}
      </Text>
    </View>
  );
}
/** A ledger note (system or task_event row): compact, centred, no avatar. */
export function NoteRow({ id, content }: { id: string; content: string }) {
  const { palette: t } = useTheme();
  return (
    <View
      testID={`message-${id}`}
      style={{ alignItems: "center", paddingHorizontal: 24, paddingVertical: 6 }}
    >
      <Text selectable style={type(t.textMuted, 11, { textAlign: "center" })}>
        {content}
      </Text>
    </View>
  );
}
/**
 * The reply an assistant is still writing. Renders like a committed message once text arrives and
 * as a single status line before that; full process steps stay folded inside the Process Drawer.
 */
export function LiveTurnBubble({
  id,
  sender,
  seed,
  text,
  commentary,
  activity,
  statusLabel,
  createdAt,
  onOpenProcess,
  children,
}: {
  id: string;
  sender: string;
  seed: string;
  text: string;
  commentary: string;
  activity: string | null;
  statusLabel: string;
  createdAt: number;
  onOpenProcess?: () => void;
  children?: ReactNode;
}) {
  const { palette: t, name } = useTheme();
  const statusText = (
    <Text numberOfLines={1} style={type(t.textMuted, 11, { marginTop: 6 })}>
      {formatLiveTurnStatus({ sender, activity, commentary, statusLabel })}
    </Text>
  );
  const status = onOpenProcess ? (
    <Pressable role="button" accessibilityLabel="View process" onPress={onOpenProcess}>
      {statusText}
    </Pressable>
  ) : (
    statusText
  );
  if (text)
    return (
      <ChatMessage
        id={id}
        content={text}
        sender={sender}
        seed={seed}
        user={false}
        createdAt={createdAt}
        replyCount={0}
        onOpenProcess={onOpenProcess}
      >
        {status}
        {children}
      </ChatMessage>
    );
  return (
    <View
      testID={`message-${id}`}
      style={{
        flexDirection: "row",
        alignItems: "flex-start",
        gap: 10,
        paddingHorizontal: 4,
        paddingVertical: 6,
      }}
    >
      <AgentAvatar seed={seed} label={sender} size={32} theme={t} name={name} />
      <View style={{ flex: 1, minWidth: 0, alignItems: "flex-start" }}>
        {status}
        {children}
      </View>
    </View>
  );
}
export function ThreadHeader({
  onClose,
  compact,
  title = "Thread",
  subtitle,
  onOpenStudio,
}: {
  onClose(): void;
  compact: boolean;
  title?: string;
  subtitle?: string;
  onOpenStudio?: () => void;
}) {
  const { palette: t, name } = useTheme();
  return (
    <View
      style={{
        minHeight: 56,
        paddingHorizontal: 14,
        paddingVertical: 9,
        backgroundColor: t.surfacePrimary,
        borderBottomWidth: 1,
        borderBottomColor: t.dividerLine,
        flexDirection: "row",
        gap: 10,
        alignItems: "center",
      }}
    >
      {compact ? (
        <HeaderIconButton label="Back to chat" onPress={onClose} size={32}>
          <ArrowLeftIcon color={t.textPrimary} size={15} />
        </HeaderIconButton>
      ) : (
        <View
          style={[
            {
              width: 32,
              height: 32,
              borderRadius: 10,
              borderWidth: 1,
              borderColor: t.retroBorderLight,
              backgroundColor: t.surfaceElevated,
              alignItems: "center",
              justifyContent: "center",
            },
            ctrlShadow(t, name),
          ]}
        >
          <ChatIcon color={t.brandAccent} size={15} />
        </View>
      )}
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text numberOfLines={1} style={type(t.textPrimary, 14, { fontWeight: "700" })}>
          {title}
        </Text>
        {subtitle ? (
          <Text numberOfLines={1} style={type(t.textSecondary, 11, { marginTop: 1 })}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {onOpenStudio ? <StudioButton label="Open thread in Studio" onPress={onOpenStudio} /> : null}
      <HeaderIconButton label="Close thread" onPress={onClose} size={32}>
        <CloseIcon color={t.textPrimary} size={15} />
      </HeaderIconButton>
    </View>
  );
}
