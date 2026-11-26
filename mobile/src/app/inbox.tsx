import { router, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { NetworkError, api } from "../api/client";
import type { Case } from "../api/types";
import { useAuth } from "../auth/AuthContext";
import { Button, StatusMessage } from "../components/ui";
import { RoleGate } from "../components/RoleGate";
import { useRealtime } from "../realtime/useRealtime";
import { DOCTOR_STATUS, errorMessage, formatDateTime } from "../format";
import { colors, spacing, text as textStyles } from "../theme";

type Filter = "pending" | "responded";

const FILTERS: { value: Filter; label: string }[] = [
  { value: "pending", label: "Pending" },
  { value: "responded", label: "Responded" },
];

function InboxCard({ item }: { item: Case }) {
  const badge = DOCTOR_STATUS[item.status];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Case for ${item.child_name}, ${badge.label}`}
      onPress={() => router.push(`/review/${item.id}`)}
      style={({ pressed }) => [styles.card, pressed && styles.cardPressed]}
    >
      <View style={styles.cardHeader}>
        <Text style={textStyles.heading}>{item.child_name}</Text>
        <Text style={[styles.badge, { color: badge.color, borderColor: badge.color }]}>{badge.label}</Text>
      </View>
      <Text style={textStyles.muted}>
        Age {item.child_age_years} · Patient {item.patient_name}
      </Text>
      <Text style={textStyles.muted}>Received {formatDateTime(item.created_at)}</Text>
      <Text style={textStyles.muted}>Assistive result: caries {item.ai_result.caries.label}</Text>
    </Pressable>
  );
}

function InboxContent() {
  const { user, logout } = useAuth();
  const [cases, setCases] = useState<Case[] | null>(null);
  const [filter, setFilter] = useState<Filter>("pending");
  const [error, setError] = useState<{ kind: "unreachable" | "error"; message: string } | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      setCases(await api<Case[]>("/cases"));
      setError(null);
    } catch (err) {
      const kind = err instanceof NetworkError ? "unreachable" : "error";
      setError({ kind, message: errorMessage(err, "Could not load your inbox.") });
    } finally {
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  useRealtime(
    (event) => {
      if (event.type === "new_case") void load();
    },
    () => void load(),
  );

  if (error && cases === null) {
    return (
      <SafeAreaView style={styles.safe}>
        <StatusMessage kind={error.kind} message={error.message} onRetry={() => void load()} />
      </SafeAreaView>
    );
  }

  const visible = (cases ?? []).filter((c) =>
    filter === "responded" ? c.status === "responded" : c.status !== "responded",
  );

  return (
    <SafeAreaView style={styles.safe} edges={["bottom", "left", "right"]}>
      <FlatList
        data={visible}
        keyExtractor={(c) => String(c.id)}
        renderItem={({ item }) => <InboxCard item={item} />}
        contentContainerStyle={styles.list}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              void load();
            }}
          />
        }
        ListHeaderComponent={
          <View style={styles.header}>
            <Text style={textStyles.title}>Hello, {user?.full_name}</Text>
            <Text style={textStyles.muted}>
              Cases from your patients. The AI result is assistive only. Your judgement decides.
            </Text>
            {error ? <Text style={styles.inlineError}>{error.message} Pull down to retry.</Text> : null}
            <View style={styles.filters} accessibilityRole="radiogroup">
              {FILTERS.map((f) => {
                const selected = filter === f.value;
                return (
                  <Pressable
                    key={f.value}
                    accessibilityRole="radio"
                    accessibilityState={{ selected }}
                    onPress={() => setFilter(f.value)}
                    style={[styles.filter, selected && styles.filterSelected]}
                  >
                    <Text style={[styles.filterText, selected && styles.filterTextSelected]}>{f.label}</Text>
                  </Pressable>
                );
              })}
            </View>
            <Button label="Sign out" variant="secondary" onPress={() => void logout()} />
          </View>
        }
        ListEmptyComponent={
          cases !== null ? (
            <Text style={[textStyles.muted, styles.empty]}>
              {filter === "pending" ? "No new cases right now." : "No responded cases yet."}
            </Text>
          ) : undefined
        }
      />
    </SafeAreaView>
  );
}

export default function Inbox() {
  return (
    <RoleGate role="doctor">
      <InboxContent />
    </RoleGate>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  list: { padding: spacing.lg, gap: spacing.md },
  header: { gap: spacing.md, marginBottom: spacing.md },
  inlineError: { color: colors.danger, fontSize: 14 },
  filters: { flexDirection: "row", gap: spacing.sm },
  filter: {
    flex: 1,
    minHeight: 44,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: "center",
    justifyContent: "center",
  },
  filterSelected: { borderColor: colors.primary, borderWidth: 2, backgroundColor: colors.surface },
  filterText: { fontSize: 15, color: colors.text },
  filterTextSelected: { fontWeight: "700", color: colors.primary },
  card: {
    padding: spacing.lg,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    gap: spacing.xs,
    backgroundColor: colors.background,
  },
  cardPressed: { backgroundColor: colors.surface },
  cardHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: spacing.sm },
  badge: {
    fontSize: 13,
    fontWeight: "700",
    borderWidth: 1,
    borderRadius: 6,
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
  },
  empty: { textAlign: "center", paddingVertical: spacing.xl },
});
