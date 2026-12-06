import type { ReactNode } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { StatusBadge } from "@/components/ui/status-badge";
import type { ShowcaseModuleMeta } from "./registry";

export function ShowcaseSectionFrame({
  meta,
  children,
}: {
  meta: ShowcaseModuleMeta;
  children: ReactNode;
}) {
  return (
    <View
      nativeID={`showcase-section-${meta.id}`}
      testID={`showcase-section-${meta.id}`}
      style={styles.section}
    >
      <View style={styles.header}>
        <View style={styles.titleRow}>
          <Text style={styles.title}>{meta.title}</Text>
          {meta.recentChange ? (
            <StatusBadge label={meta.recentChange.tag} variant="warning" size="xs" />
          ) : null}
        </View>
        <Text style={styles.subtitle}>{meta.subtitle}</Text>
        <View style={styles.chipsRow}>
          {meta.components.map((name) => (
            <View key={name} style={styles.componentChip}>
              <Text style={styles.componentChipText}>{name}</Text>
            </View>
          ))}
        </View>
      </View>

      {meta.recentChange ? (
        <View style={styles.changeBanner}>
          <View style={styles.changeBannerHeader}>
            <Text style={styles.changeBannerTitle}>最近 UI 变动 · {meta.recentChange.date}</Text>
          </View>
          <Text style={styles.changeBannerText}>{meta.recentChange.summary}</Text>
          <View style={styles.changeFilesRow}>
            {meta.recentChange.files.map((file) => (
              <Text key={file} style={styles.changeFileText}>
                {file}
              </Text>
            ))}
          </View>
        </View>
      ) : null}

      <View style={styles.body}>{children}</View>
    </View>
  );
}

export function ShowcaseSubgroup({ label, children }: { label: string; children: ReactNode }) {
  return (
    <View style={styles.subgroup}>
      <Text style={styles.subgroupLabel}>{label}</Text>
      {children}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  section: {
    borderRadius: theme.borderRadius.xl,
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface0,
    overflow: "hidden",
  },
  header: {
    paddingHorizontal: theme.spacing[4],
    paddingVertical: theme.spacing[3],
    borderBottomWidth: theme.borderWidth[1],
    borderBottomColor: theme.colors.border,
    backgroundColor: theme.colors.surface2,
    gap: theme.spacing[1.5],
  },
  titleRow: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: theme.spacing[2],
  },
  title: {
    fontSize: theme.fontSize.lg,
    fontWeight: theme.fontWeight.semibold,
    color: theme.colors.foreground,
  },
  subtitle: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.foregroundMuted,
    lineHeight: 18,
  },
  chipsRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: theme.spacing[1],
    marginTop: theme.spacing[0.5],
  },
  componentChip: {
    paddingHorizontal: theme.spacing[1.5],
    paddingVertical: 2,
    borderRadius: theme.borderRadius.sm,
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface0,
  },
  componentChipText: {
    fontFamily: theme.fontFamily.mono,
    fontSize: 11,
    color: theme.colors.foregroundMuted,
  },
  changeBanner: {
    paddingHorizontal: theme.spacing[4],
    paddingVertical: 10,
    borderBottomWidth: theme.borderWidth[1],
    borderBottomColor: theme.colors.border,
    backgroundColor: theme.colors.surface2,
    gap: theme.spacing[1],
  },
  changeBannerHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
  },
  changeBannerTitle: {
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.semibold,
    color: theme.colors.accent,
  },
  changeBannerText: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.foreground,
    lineHeight: 19,
  },
  changeFilesRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: theme.spacing[2],
    marginTop: 2,
  },
  changeFileText: {
    fontFamily: theme.fontFamily.mono,
    fontSize: 11,
    color: theme.colors.foregroundMuted,
  },
  body: {
    padding: theme.spacing[4],
    gap: theme.spacing[4],
  },
  subgroup: {
    gap: theme.spacing[2],
  },
  subgroupLabel: {
    fontSize: 11,
    fontWeight: theme.fontWeight.semibold,
    letterSpacing: 0.5,
    textTransform: "uppercase",
    color: theme.colors.foregroundMuted,
  },
}));
