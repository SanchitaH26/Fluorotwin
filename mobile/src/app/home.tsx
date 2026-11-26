import { Link, router, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { api, ApiError, NetworkError } from "../api/client";
import type { Case, CaseStatus } from "../api/types";
import { useAuth } from "../auth/AuthContext";
import { PatientGate } from "../components/PatientGate";
import { Button, StatusMessage } from "../components/ui";
import { useRealtime } from "../realtime/useRealtime";
import { colors, spacing, text as textStyles } from "../theme";

const STATUS_LABELS: Record<CaseStatus, { label: string; color: string }> = {
  pending: { label: "Pending", color: "#8A5A00" },
  seen: { label: "Doctor is reviewing", color: colors.primary },
  responded: { label: "Doctor responded", color: colors.successText },
};

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

function CaseCard({ item }: { item: Case }) {
  const badge = STATUS_LABELS[item.status];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Screening for ${item.child_name}, ${badge.label}`}
      onPress={() => router.push(`/case/${item.id}`)}
      style={({ pressed }) => [styles.card, pressed && styles.cardPressed]}
    >
      <View style={styles.cardHeader}>
        <Text style={textStyles.heading}>{item.child_name}</Text>
        <Text style={[styles.badge, { color: badge.color, borderColor: badge.color }]}>{badge.label}</Text>
      </View>
      <Text style={textStyles.muted}>Sent {formatDate(item.created_at)}</Text>
      <Text style={textStyles.muted}>
        Preliminary caries indication: {item.ai_result.caries.label} (not a diagnosis)
      </Text>
    </Pressable>
  );
}

function HomeContent() {
  const { user, logout } = useAuth();
  const [cases, setCases] = useState<Case[] | null>(null);
  const [error, setError] = useState<{ kind: "unreachable" | "error"; message: string } | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    try {
      setCases(await api<Case[]>("/cases"));
    } catch (err) {
      const kind = err instanceof NetworkError ? "unreachable" : "error";
      const message = err instanceof ApiError || err instanceof NetworkError ? err.message : "Could not load cases.";
      setError({ kind, message });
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
      if (event.type === "case_responded") void load();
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

  return (
    <SafeAreaView style={styles.safe} edges={["bottom", "left", "right"]}>
      <FlatList
        data={cases ?? []}
        keyExtractor={(c) => String(c.id)}
        renderItem={({ item }) => <CaseCard item={item} />}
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
              Screening results are preliminary. Please see a dental professional for any concern.
            </Text>
            {error ? <Text style={styles.inlineError}>{error.message} Pull down to retry.</Text> : null}
            <Button label="New screening" onPress={() => router.push("/capture")} />
            <View style={styles.row}>
              <Link href="/add-child" style={styles.link}>
                <Text style={textStyles.body}>Add a child</Text>
              </Link>
              <Pressable accessibilityRole="button" onPress={() => void logout()} style={styles.link}>
                <Text style={textStyles.body}>Sign out</Text>
              </Pressable>
            </View>
            <Text style={textStyles.heading}>Your screenings</Text>
          </View>
        }
        ListEmptyComponent={
          cases !== null ? <Text style={[textStyles.muted, styles.empty]}>No screenings yet.</Text> : undefined
        }
      />
    </SafeAreaView>
  );
}

export default function Home() {
  return (
    <PatientGate>
      <HomeContent />
    </PatientGate>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  list: { padding: spacing.lg, gap: spacing.md },
  header: { gap: spacing.md, marginBottom: spacing.md },
  row: { flexDirection: "row", justifyContent: "space-between" },
  link: { paddingVertical: spacing.sm },
  inlineError: { color: colors.danger, fontSize: 14 },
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
  badge: { fontSize: 13, fontWeight: "700", borderWidth: 1, borderRadius: 6, paddingHorizontal: spacing.sm, paddingVertical: 2 },
  empty: { textAlign: "center", paddingVertical: spacing.xl },
});
