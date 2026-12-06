import type { ReactNode } from "react";
import { View, type StyleProp, type ViewStyle } from "react-native";

export interface AssistantSelectionCopySurfaceProps {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  /** Called when the user quotes selected assistant text into the composer (web/desktop). */
  onQuoteSelection?: (text: string) => void;
}

export type AssistantSelectionReader = (messageIds?: ReadonlySet<string>) => string | null;

const readNoAssistantSelection: AssistantSelectionReader = () => null;

export function useReadAssistantSelection(): AssistantSelectionReader {
  return readNoAssistantSelection;
}

export function AssistantSelectionCopySurface({
  children,
  style,
}: AssistantSelectionCopySurfaceProps) {
  return <View style={style}>{children}</View>;
}
