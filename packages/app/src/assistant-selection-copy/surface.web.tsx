import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ClipboardEvent,
  type CSSProperties,
  type MouseEvent,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import {
  Text,
  View,
  type PressableStateCallbackType,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { FadeIn, FadeOut } from "react-native-reanimated";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { Quote } from "lucide-react-native";
import { useRetainedPanelActive } from "@/components/retained-panel";
import {
  computePosition,
  holdSurfaceEdge,
  surfaceFrameStyles,
  type Rect,
  type SurfacePosition,
} from "@/components/ui/anchor";
import { FloatingSurface } from "@/components/ui/floating";
import { PressHighlight } from "@/components/ui/press-highlight";
import { useOverlayRegistration, type KeyboardInputEvent } from "@/keyboard";
import { getOverlayRoot, OverlayLayerProvider, useOverlayLayer } from "@/lib/overlay-root";
import { ICON_SIZE, type Theme } from "@/styles/theme";
import { inlineUnistylesStyle } from "@/styles/unistyles-inline-style";
import { createAssistantSelectionClipboardContent } from "./content.web";

export interface AssistantSelectionCopySurfaceProps {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  /** Called when the user quotes selected assistant text into the composer (web/desktop). */
  onQuoteSelection?: (text: string) => void;
}

export type AssistantSelectionReader = (messageIds?: ReadonlySet<string>) => string | null;

interface AssistantSelectionSnapshot {
  text: string;
  anchorRect: Rect;
  displayArea: Rect;
}

const DISPLAY_CONTENTS: CSSProperties = { display: "contents" };
const MESSAGE_ROW_SELECTOR = "[data-message-id]";
const CHAT_SCROLL_SELECTOR = '[data-testid="agent-chat-scroll"]';
const OVERLAY_ESCAPE_KEYS = ["Escape"] as const;
const SELECTION_PILL_OFFSET = 8;
const SAME_LINE_TOP_EPSILON = 6;
const PILL_FADE_IN = FadeIn.duration(80);
const PILL_FADE_OUT = FadeOut.duration(80);

const ThemedQuote = withUnistyles(Quote);
const foregroundColorMapping = (theme: Theme) => ({ color: theme.colors.foreground });
const foregroundMutedColorMapping = (theme: Theme) => ({ color: theme.colors.foregroundMuted });

function preventMouseDown(event: MouseEvent<HTMLDivElement>) {
  // Keep the browser's text selection intact until the button's onPress runs.
  event.preventDefault();
}

function closestMessageId(node: Node): string | null {
  const element = node instanceof Element ? node : node.parentElement;
  return element?.closest<HTMLElement>(MESSAGE_ROW_SELECTOR)?.dataset.messageId ?? null;
}

function selectionMatchesTurn(range: Range, messageIds?: ReadonlySet<string>): boolean {
  if (!messageIds || messageIds.size === 0) {
    return true;
  }
  const startId = closestMessageId(range.startContainer);
  const endId = closestMessageId(range.endContainer);
  if (!startId && !endId) {
    return true;
  }
  return Boolean(startId && endId && messageIds.has(startId) && messageIds.has(endId));
}

function readAssistantSelectionText(options?: {
  root?: HTMLElement | null;
  messageIds?: ReadonlySet<string>;
}): string | null {
  if (typeof window === "undefined") {
    return null;
  }
  const selection = window.getSelection();
  if (!selection || selection.rangeCount !== 1 || selection.isCollapsed) {
    return null;
  }
  const range = selection.getRangeAt(0);
  if (
    options?.root &&
    (!options.root.contains(range.startContainer) || !options.root.contains(range.endContainer))
  ) {
    return null;
  }
  if (!selectionMatchesTurn(range, options?.messageIds)) {
    return null;
  }
  const content = createAssistantSelectionClipboardContent(selection);
  if (!content || content.plainText.trim().length === 0) {
    return null;
  }
  return content.plainText;
}

function getSelectionAnchorRect(range: Range, root: HTMLElement): Rect | null {
  const viewportHeight = window.innerHeight;
  const nonEmptyRects = Array.from(range.getClientRects()).filter(
    (rect) => rect.width > 0 || rect.height > 0,
  );
  const candidates =
    nonEmptyRects.length > 0
      ? nonEmptyRects
      : [range.getBoundingClientRect()].filter((r) => r.width > 0 || r.height > 0);
  if (candidates.length === 0) {
    return null;
  }

  const visibleRects = candidates.filter((rect) => rect.bottom > 0 && rect.top < viewportHeight);
  if (visibleRects.length === 0) {
    return null;
  }

  const firstVisible = visibleRects[0]!;
  let left = firstVisible.left;
  let right = firstVisible.right;
  let top = firstVisible.top;
  let bottom = firstVisible.bottom;

  // Inline markup (bold, code spans, links) splits one visual line into multiple client rects;
  // union rects on the first visible line so the pill centers across the full selected line.
  for (const rect of visibleRects) {
    if (Math.abs(rect.top - firstVisible.top) > SAME_LINE_TOP_EPSILON) {
      break;
    }
    left = Math.min(left, rect.left);
    right = Math.max(right, rect.right);
    top = Math.min(top, rect.top);
    bottom = Math.max(bottom, rect.bottom);
  }

  const scrollHost = root.querySelector<HTMLElement>(CHAT_SCROLL_SELECTOR);
  if (scrollHost) {
    const scrollRect = scrollHost.getBoundingClientRect();
    if (bottom <= scrollRect.top || top >= scrollRect.bottom) {
      return null;
    }
  }

  return {
    x: left,
    y: top,
    width: Math.max(1, right - left),
    height: Math.max(1, bottom - top),
  };
}

const MIN_BOUNDING_AREA_WIDTH = 160;
const MIN_BOUNDING_AREA_HEIGHT = 120;

function resolveSelectionDisplayArea(root: HTMLElement): Rect {
  const viewportWidth = window.innerWidth;
  const viewportHeight = window.innerHeight;
  const viewportArea: Rect = { x: 0, y: 0, width: viewportWidth, height: viewportHeight };
  const scrollHost = root.querySelector<HTMLElement>(CHAT_SCROLL_SELECTOR);
  if (!scrollHost) {
    return viewportArea;
  }
  const scrollRect = scrollHost.getBoundingClientRect();
  const left = Math.max(0, scrollRect.left);
  const top = Math.max(0, scrollRect.top);
  const right = Math.min(viewportWidth, scrollRect.right);
  const bottom = Math.min(viewportHeight, scrollRect.bottom);
  const width = right - left;
  const height = bottom - top;
  if (width < MIN_BOUNDING_AREA_WIDTH || height < MIN_BOUNDING_AREA_HEIGHT) {
    return viewportArea;
  }
  return { x: left, y: top, width, height };
}

function readSurfaceSelectionSnapshot(root: HTMLElement): AssistantSelectionSnapshot | null {
  const text = readAssistantSelectionText({ root });
  if (!text) {
    return null;
  }
  const selection = window.getSelection();
  if (!selection || selection.rangeCount !== 1) {
    return null;
  }
  const anchorRect = getSelectionAnchorRect(selection.getRangeAt(0), root);
  if (!anchorRect) {
    return null;
  }
  return { text, anchorRect, displayArea: resolveSelectionDisplayArea(root) };
}

function sameRect(left: Rect, right: Rect): boolean {
  return (
    Math.round(left.x) === Math.round(right.x) &&
    Math.round(left.y) === Math.round(right.y) &&
    Math.round(left.width) === Math.round(right.width) &&
    Math.round(left.height) === Math.round(right.height)
  );
}

function sameSurfacePosition(left: SurfacePosition | null, right: SurfacePosition): boolean {
  if (!left || Math.round(left.left) !== Math.round(right.left)) {
    return false;
  }
  if ("top" in left) {
    return "top" in right && Math.round(left.top) === Math.round(right.top);
  }
  return "bottomEdge" in right && Math.round(left.bottomEdge) === Math.round(right.bottomEdge);
}

const defaultReadAssistantSelection: AssistantSelectionReader = (messageIds) =>
  readAssistantSelectionText({ messageIds });

const AssistantSelectionReaderContext = createContext<AssistantSelectionReader>(
  defaultReadAssistantSelection,
);

export function useReadAssistantSelection(): AssistantSelectionReader {
  return useContext(AssistantSelectionReaderContext);
}

function SelectionQuotePillContent({ hovered }: { hovered: boolean }) {
  const { t } = useTranslation();
  return (
    <>
      <ThemedQuote
        size={ICON_SIZE.sm}
        uniProps={hovered ? foregroundColorMapping : foregroundMutedColorMapping}
      />
      <Text style={styles.pillLabel}>{t("message.actions.quoteSelection")}</Text>
    </>
  );
}

function renderPillButtonChildren({
  hovered = false,
}: PressableStateCallbackType & { hovered?: boolean }) {
  return <SelectionQuotePillContent hovered={hovered} />;
}

function pillButtonStyle({ hovered = false }: PressableStateCallbackType & { hovered?: boolean }) {
  return [styles.pillButton, hovered ? styles.pillButtonHovered : null];
}

interface SelectionQuotePillProps {
  selection: AssistantSelectionSnapshot;
  onQuote: (text: string) => void;
  onDismiss: () => void;
  onPillElementChange: (element: HTMLElement | null) => void;
}

function SelectionQuotePill({
  selection,
  onQuote,
  onDismiss,
  onPillElementChange,
}: SelectionQuotePillProps) {
  const { t } = useTranslation();
  const layer = useOverlayLayer("floating");
  const pillElementRef = useRef<HTMLElement | null>(null);
  const [position, setPosition] = useState<SurfacePosition | null>(null);

  const handleOverlayKeyDown = useCallback(
    (event: KeyboardInputEvent): boolean => {
      if (event.key !== "Escape") {
        return false;
      }
      event.preventDefault();
      onDismiss();
      return true;
    },
    [onDismiss],
  );

  const setOverlayScope = useOverlayRegistration({
    keys: OVERLAY_ESCAPE_KEYS,
    active: true,
    layer,
    onKeyDown: handleOverlayKeyDown,
    manageFocus: false,
  });

  const setPillRef = useCallback(
    (node: View | null) => {
      const element = node as unknown as HTMLElement | null;
      pillElementRef.current = element;
      onPillElementChange(element);
      setOverlayScope(element);
    },
    [onPillElementChange, setOverlayScope],
  );

  const place = useCallback(() => {
    const pill = pillElementRef.current;
    if (!pill) {
      return;
    }
    const contentSize = { width: pill.offsetWidth, height: pill.offsetHeight };
    if (contentSize.width <= 0 || contentSize.height <= 0) {
      return;
    }
    const placed = computePosition({
      triggerRect: selection.anchorRect,
      contentSize,
      displayArea: selection.displayArea,
      placement: "top",
      alignment: "center",
      offset: SELECTION_PILL_OFFSET,
    });
    const next = holdSurfaceEdge(placed, contentSize.height);
    setPosition((current) => (sameSurfacePosition(current, next) ? current : next));
  }, [selection.anchorRect, selection.displayArea]);

  useLayoutEffect(place, [place]);

  const handlePress = useCallback(() => {
    const quotedText = selection.text;
    onDismiss();
    window.getSelection()?.removeAllRanges();
    onQuote(quotedText);
  }, [onDismiss, onQuote, selection.text]);

  const overlayStyle = useMemo(
    () => [styles.portalOverlay, inlineUnistylesStyle({ zIndex: layer })],
    [layer],
  );
  const frame = useMemo(() => surfaceFrameStyles(position), [position]);

  return createPortal(
    <OverlayLayerProvider layer={layer}>
      <View pointerEvents="box-none" style={overlayStyle}>
        <View pointerEvents="box-none" style={frame.holder}>
          <FloatingSurface
            ref={setPillRef}
            entering={PILL_FADE_IN}
            exiting={PILL_FADE_OUT}
            collapsable={false}
            onLayout={place}
            style={styles.pillSurface}
            frameStyle={frame.surface}
          >
            <div onMouseDown={preventMouseDown} style={DISPLAY_CONTENTS}>
              <PressHighlight
                accessibilityRole="button"
                accessibilityLabel={t("message.actions.quoteSelectionAccessibility")}
                testID="assistant-selection-quote-pill"
                onPress={handlePress}
                highlightStyle={styles.pillButtonHighlight}
                style={pillButtonStyle}
              >
                {renderPillButtonChildren}
              </PressHighlight>
            </div>
          </FloatingSurface>
        </View>
      </View>
    </OverlayLayerProvider>,
    getOverlayRoot(),
  );
}

export function AssistantSelectionCopySurface({
  children,
  style,
  onQuoteSelection,
}: AssistantSelectionCopySurfaceProps) {
  const isActive = useRetainedPanelActive();
  const surfaceRef = useRef<HTMLDivElement | null>(null);
  const pillElementRef = useRef<HTMLElement | null>(null);
  const isPointerSelectingRef = useRef(false);
  const [selectionPill, setSelectionPill] = useState<AssistantSelectionSnapshot | null>(null);
  const canQuote = isActive && Boolean(onQuoteSelection);

  const dismissPill = useCallback(() => {
    setSelectionPill(null);
  }, []);

  const handlePillElementChange = useCallback((element: HTMLElement | null) => {
    pillElementRef.current = element;
  }, []);

  const syncSelection = useCallback(() => {
    const surface = surfaceRef.current;
    if (!surface || !canQuote) {
      setSelectionPill(null);
      return;
    }
    const next = readSurfaceSelectionSnapshot(surface);
    setSelectionPill((current) => {
      if (!next) {
        return current === null ? current : null;
      }
      if (current && current.text === next.text && sameRect(current.anchorRect, next.anchorRect)) {
        return current;
      }
      return next;
    });
  }, [canQuote]);

  useEffect(() => {
    if (!canQuote) {
      isPointerSelectingRef.current = false;
      setSelectionPill(null);
      return;
    }

    const handleSelectionChange = () => {
      if (isPointerSelectingRef.current) {
        return;
      }
      syncSelection();
    };

    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (target instanceof Node && pillElementRef.current?.contains(target)) {
        return;
      }
      const surface = surfaceRef.current;
      if (surface && target instanceof Node && surface.contains(target)) {
        isPointerSelectingRef.current = true;
        setSelectionPill(null);
        return;
      }
      isPointerSelectingRef.current = false;
      setSelectionPill(null);
    };

    const finishPointerSelection = () => {
      if (!isPointerSelectingRef.current) {
        return;
      }
      isPointerSelectingRef.current = false;
      queueMicrotask(syncSelection);
    };

    const handleScroll = (event: Event) => {
      const surface = surfaceRef.current;
      const target = event.target;
      if (!surface || !(target instanceof Node)) {
        return;
      }
      if (target.contains(surface) || surface.contains(target)) {
        setSelectionPill(null);
      }
    };

    document.addEventListener("selectionchange", handleSelectionChange);
    document.addEventListener("pointerdown", handlePointerDown, true);
    window.addEventListener("pointerup", finishPointerSelection);
    window.addEventListener("pointercancel", finishPointerSelection);
    document.addEventListener("scroll", handleScroll, { capture: true, passive: true });
    window.addEventListener("blur", dismissPill);
    window.addEventListener("resize", dismissPill);

    return () => {
      document.removeEventListener("selectionchange", handleSelectionChange);
      document.removeEventListener("pointerdown", handlePointerDown, true);
      window.removeEventListener("pointerup", finishPointerSelection);
      window.removeEventListener("pointercancel", finishPointerSelection);
      document.removeEventListener("scroll", handleScroll, { capture: true });
      window.removeEventListener("blur", dismissPill);
      window.removeEventListener("resize", dismissPill);
    };
  }, [canQuote, dismissPill, syncSelection]);

  const handleCopy = useCallback((event: ClipboardEvent<HTMLDivElement>) => {
    const content = createAssistantSelectionClipboardContent(window.getSelection());
    if (!content) {
      return;
    }

    event.preventDefault();
    event.clipboardData.setData("text/plain", content.plainText);
    event.clipboardData.setData("text/html", content.html);
  }, []);

  const readAssistantSelection = useCallback<AssistantSelectionReader>(
    (messageIds) => readAssistantSelectionText({ root: surfaceRef.current, messageIds }),
    [],
  );

  return (
    <AssistantSelectionReaderContext.Provider value={readAssistantSelection}>
      <div ref={surfaceRef} onCopy={handleCopy} style={DISPLAY_CONTENTS}>
        <View style={style}>{children}</View>
      </div>
      {canQuote && selectionPill && onQuoteSelection ? (
        <SelectionQuotePill
          selection={selectionPill}
          onQuote={onQuoteSelection}
          onDismiss={dismissPill}
          onPillElementChange={handlePillElementChange}
        />
      ) : null}
    </AssistantSelectionReaderContext.Provider>
  );
}

const styles = StyleSheet.create((theme) => ({
  portalOverlay: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
  },
  pillSurface: {
    backgroundColor: theme.colors.popover,
    borderWidth: Math.max(theme.borderWidth[1], theme.chrome.controlBorderWidth),
    borderColor:
      theme.chrome.controlBorderWidth > 0
        ? theme.chrome.controlBorderColor
        : theme.colors.borderAccent,
    borderRadius: theme.chrome.pillRadius,
    overflow: "hidden",
    ...theme.shadow.md,
    ...theme.chrome.controlShadow,
  },
  pillButton: {
    minHeight: 28,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: theme.spacing[1.5],
    paddingVertical: theme.spacing[1],
    paddingHorizontal: theme.spacing[3],
    backgroundColor: "transparent",
    cursor: "pointer",
  },
  pillButtonHovered: {
    backgroundColor: theme.colors.interactionHighlight,
  },
  pillButtonHighlight: {
    backgroundColor: theme.colors.interactionHighlight,
  },
  pillLabel: {
    fontFamily: theme.fontFamily.ui,
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.medium,
    color: theme.colors.popoverForeground,
  },
}));
