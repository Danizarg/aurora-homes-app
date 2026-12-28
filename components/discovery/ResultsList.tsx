import { FlatList, Pressable, StyleSheet, Text, View } from "react-native";
import { colors, layout, spacing, typography } from "../../constants/theme";
import { ListingCard } from "../listings/ListingCard";
import { Reveal } from "../ui/Reveal";
import { EmptyState } from "../ui/EmptyState";
import { SkeletonRow } from "../ui/Skeleton";
import { useT } from "../../lib/i18n/native";
import { useFormat } from "../../lib/i18n/useFormat";
import { SurroundingChecks } from "./SurroundingChecks";
import type { SearchResult } from "../../types/search";

interface ResultsListProps {
  result: SearchResult | null;
  searching: boolean;
  savedIds: string[];
  onToggleSave: (id: string) => void;
  onClearFilters: () => void;
  /** Look up again what couldn't be checked. */
  onRetryChecks: () => void;
  topInset: number;
}

/** Airbnb-style list mode over the same results the map shows. */
export function ResultsList({ result, searching, savedIds, onToggleSave, onClearFilters, onRetryChecks, topInset }: ResultsListProps) {
  const t = useT();
  const format = useFormat();
  const items = result?.items ?? [];
  const unknown = result?.unknownDistance ?? 0;
  const unchecked = result?.unchecked ?? 0;
  const matches = items.length - unchecked;
  // Everything that dropped out did so for its distances, whichever way they were asked for.
  const outside = result ? result.matchedBeforeDistance - items.length - unknown : 0;
  return (
    <FlatList
      data={items}
      keyExtractor={(i) => i.listing.id}
      contentContainerStyle={[styles.content, { paddingTop: topInset }]}
      showsVerticalScrollIndicator={false}
      ListHeaderComponent={
        <View style={styles.header}>
          <Text style={styles.count}>
            {searching && items.length === 0 ? t("results.searching") : format.count("count.homes", matches)}
            {outside > 0 && !searching ? ` · ${t("results.outside", { n: format.number(outside) })}` : ""}
          </Text>
          {result?.widenedKm && !searching ? <Text style={styles.note}>{t("results.widened", { km: format.number(result.widenedKm) })}</Text> : null}
          {unknown > 0 && !searching ? <Text style={styles.note}>{t("results.unmeasured", { n: format.number(unknown) })}</Text> : null}
        </View>
      }
      renderItem={({ item, index }) => (
        <Reveal index={index}>
          {unchecked > 0 && index === matches ? (
            <View style={styles.uncheckedHead}>
              <Text style={styles.uncheckedTitle}>{t("results.unchecked.title", { n: format.number(unchecked) })}</Text>
              <Text style={styles.uncheckedBody}>{t("results.unchecked.body")}</Text>
              <Pressable onPress={onRetryChecks} accessibilityRole="button" hitSlop={10}>
                <Text style={styles.retry}>{t("results.unchecked.retry")}</Text>
              </Pressable>
            </View>
          ) : null}
          <ListingCard listing={item.listing} saved={savedIds.includes(item.listing.id)} onToggleSave={onToggleSave} />
          {item.surroundings ? <SurroundingChecks results={item.surroundings} /> : null}
        </Reveal>
      )}
      ListEmptyComponent={
        searching ? (
          <View>
            <SkeletonRow />
            <SkeletonRow />
            <SkeletonRow />
          </View>
        ) : (
          <EmptyState title={t("results.empty.title")} subtitle={t("results.empty.body")} actionLabel={t("results.empty.action")} onAction={onClearFilters} />
        )
      }
    />
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: spacing.lg, paddingBottom: spacing.xxl + layout.tabBarHeight + 80 },
  header: { marginBottom: spacing.md, alignItems: "center" },
  count: { ...typography.smallMedium, color: colors.text, textAlign: "center" },
  uncheckedHead: { borderTopWidth: 1, borderTopColor: colors.divider, paddingTop: spacing.lg, marginBottom: spacing.lg, gap: spacing.xs },
  uncheckedTitle: { ...typography.h3, color: colors.text },
  uncheckedBody: { ...typography.small, color: colors.textSecondary },
  retry: { ...typography.smallBold, color: colors.primaryDark, textDecorationLine: "underline" },
  note: { ...typography.micro, color: colors.textSecondary, textAlign: "center", marginTop: spacing.xs },
});
