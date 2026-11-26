import { router, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { Image, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { API_URL } from "../../config";
import { NetworkError, api, authHeaders } from "../../api/client";
import type { Case } from "../../api/types";
import { AIResultPanel } from "../../components/AIResultPanel";
import { RoleGate } from "../../components/RoleGate";
import { Button, StatusMessage } from "../../components/ui";
import { RESPONSE_LABELS, errorMessage, formatDateTime, habitSummary } from "../../format";
import { colors, spacing, text as textStyles } from "../../theme";

const ZOOM_LEVELS = [1, 1.5, 2, 3];

function ZoomablePhoto({ caseId, label }: { caseId: number; label: string }) {
  const { width } = useWindowDimensions();
  const side = width - spacing.lg * 2;
  const [zoomIndex, setZoomIndex] = useState(0);
  const scale = ZOOM_LEVELS[zoomIndex];

  return (
    <View style={styles.zoomBox}>
      <ScrollView horizontal showsHorizontalScrollIndicator={scale > 1} contentContainerStyle={styles.zoomPan}>
        <ScrollView showsVerticalScrollIndicator={scale > 1}>
          <Image
            source={{ uri: `${API_URL}/cases/${caseId}/image`, headers: authHeaders() }}
            style={{ width: side * scale, height: side * scale, backgroundColor: colors.surface }}
            accessibilityLabel={label}
          />
        </ScrollView>
      </ScrollView>
      <View style={styles.zoomControls}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Zoom out"
          disabled={zoomIndex === 0}
          onPress={() => setZoomIndex((i) => Math.max(0, i - 1))}
          style={[styles.zoomButton, zoomIndex === 0 && styles.zoomDisabled]}
        >
          <Text style={styles.zoomText}>−</Text>
        </Pressable>
        <Text style={textStyles.muted}>{Math.round(scale * 100)}%</Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Zoom in"
          disabled={zoomIndex === ZOOM_LEVELS.length - 1}
          onPress={() => setZoomIndex((i) => Math.min(ZOOM_LEVELS.length - 1, i + 1))}
          style={[styles.zoomButton, zoomIndex === ZOOM_LEVELS.length - 1 && styles.zoomDisabled]}
        >
          <Text style={styles.zoomText}>+</Text>
        </Pressable>
      </View>
    </View>
  );
}

function ReviewContent({ id }: { id: number }) {
  const [item, setItem] = useState<Case | null>(null);
  const [error, setError] = useState<{ kind: "unreachable" | "error"; message: string } | null>(null);

  const load = useCallback(async () => {
    try {
      setItem(await api<Case>(`/cases/${id}`));
      setError(null);
    } catch (err) {
      const kind = err instanceof NetworkError ? "unreachable" : "error";
      setError({ kind, message: errorMessage(err, "Could not load this case.") });
    }
  }, [id]);

  useEffect(() => {
    let cancelled = false;
    api<Case>(`/cases/${id}`)
      .then((c) => {
        if (!cancelled) setItem(c);
      })
      .catch((err) => {
        if (cancelled) return;
        const kind = err instanceof NetworkError ? "unreachable" : "error";
        setError({ kind, message: errorMessage(err, "Could not load this case.") });
      });
    return () => {
      cancelled = true;
    };
  }, [id]);

  if (!item) {
    if (error) return <StatusMessage kind={error.kind} message={error.message} onRetry={() => void load()} />;
    return <StatusMessage kind="loading" message="Loading case" />;
  }

  const summary = habitSummary(item.habit_answers);

  return (
    <SafeAreaView style={styles.safe} edges={["bottom", "left", "right"]}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={textStyles.title}>{item.child_name}</Text>
        <Text style={textStyles.muted}>
          Age {item.child_age_years} · Patient {item.patient_name} · Received {formatDateTime(item.created_at)}
        </Text>

        <ZoomablePhoto caseId={item.id} label={`Tooth photo of ${item.child_name}`} />

        <View style={styles.block}>
          <Text style={textStyles.heading}>Patient note</Text>
          <Text style={textStyles.body}>{item.patient_note ?? "No note added."}</Text>
          {summary.length > 0 ? (
            <>
              <Text style={textStyles.heading}>Habits</Text>
              {summary.map((line) => (
                <Text key={line} style={textStyles.body}>
                  {line}
                </Text>
              ))}
            </>
          ) : null}
        </View>

        <View style={styles.block}>
          <Text style={textStyles.heading}>AI result (assistive)</Text>
          <AIResultPanel result={item.ai_result} audience="doctor" />
        </View>

        <View style={styles.block}>
          <Text style={textStyles.heading}>Your response</Text>
          {item.response ? (
            <View style={styles.response}>
              <Text style={textStyles.heading}>{RESPONSE_LABELS[item.response.response_type]}</Text>
              <Text style={textStyles.body}>{item.response.message}</Text>
              {item.response.followup_note ? (
                <Text style={textStyles.body}>Follow-up: {item.response.followup_note}</Text>
              ) : null}
              <Text style={textStyles.muted}>Sent {formatDateTime(item.response.created_at)}</Text>
            </View>
          ) : (
            <Button label="Write response" onPress={() => router.push(`/respond/${item.id}`)} />
          )}
        </View>

        <Button label="Back to inbox" variant="secondary" onPress={() => router.replace("/inbox")} />
      </ScrollView>
    </SafeAreaView>
  );
}

function ReviewScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const caseId = Number(id);
  if (!Number.isInteger(caseId) || caseId <= 0) {
    return <StatusMessage kind="error" message="This case link is not valid." />;
  }
  return <ReviewContent id={caseId} />;
}

export default function Review() {
  return (
    <RoleGate role="doctor">
      <ReviewScreen />
    </RoleGate>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, gap: spacing.lg },
  block: { gap: spacing.sm },
  response: { gap: spacing.sm, padding: spacing.lg, borderRadius: 12, borderWidth: 1, borderColor: colors.border },
  zoomBox: { gap: spacing.sm, borderRadius: 12, overflow: "hidden", backgroundColor: colors.surface },
  zoomPan: { flexGrow: 1 },
  zoomControls: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: spacing.lg, padding: spacing.sm },
  zoomButton: {
    width: 48,
    height: 48,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: colors.primary,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.background,
  },
  zoomDisabled: { opacity: 0.4 },
  zoomText: { fontSize: 24, color: colors.primary, fontWeight: "600" },
});
