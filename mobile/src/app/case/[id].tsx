import { useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { Image, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { API_URL } from "../../config";
import { NetworkError, api, authHeaders } from "../../api/client";
import type { Case } from "../../api/types";
import { AIResultPanel } from "../../components/AIResultPanel";
import { CareSuggestions } from "../../components/CareSuggestions";
import { PatientGate } from "../../components/PatientGate";
import { Button, StatusMessage } from "../../components/ui";
import { useRealtime } from "../../realtime/useRealtime";
import { RESPONSE_LABELS, errorMessage, formatDateTime, habitSummary } from "../../format";
import { colors, spacing, text as textStyles } from "../../theme";

function CaseDetail({ id }: { id: number }) {
  const [item, setItem] = useState<Case | null>(null);
  const [error, setError] = useState<{ kind: "unreachable" | "error"; message: string } | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      setItem(await api<Case>(`/cases/${id}`));
      setError(null);
    } catch (err) {
      const kind = err instanceof NetworkError ? "unreachable" : "error";
      setError({ kind, message: errorMessage(err, "Could not load this screening.") });
    } finally {
      setRefreshing(false);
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
        setError({ kind, message: errorMessage(err, "Could not load this screening.") });
      });
    return () => {
      cancelled = true;
    };
  }, [id]);

  useRealtime(
    (event) => {
      if ((event.type === "case_responded" || event.type === "suggestion_ready") && event.case_id === id) void load();
    },
    () => void load(),
  );

  if (!item) {
    if (error) return <StatusMessage kind={error.kind} message={error.message} onRetry={() => void load()} />;
    return <StatusMessage kind="loading" message="Loading screening" />;
  }

  const summary = habitSummary(item.habit_answers);

  return (
    <SafeAreaView style={styles.safe} edges={["bottom", "left", "right"]}>
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              void load();
            }}
          />
        }
      >
        <Image
          source={{ uri: `${API_URL}/cases/${item.id}/image`, headers: authHeaders() }}
          style={styles.photo}
          accessibilityLabel={`Tooth photo of ${item.child_name}`}
        />

        <View style={styles.block}>
          <Text style={textStyles.title}>{item.child_name}</Text>
          <Text style={textStyles.muted}>
            Age {item.child_age_years} · Sent {formatDateTime(item.created_at)}
          </Text>
          {item.patient_note ? <Text style={textStyles.body}>Your note: {item.patient_note}</Text> : null}
          {summary.map((line) => (
            <Text key={line} style={textStyles.muted}>
              {line}
            </Text>
          ))}
        </View>

        <View style={styles.block}>
          <Text style={textStyles.heading}>Automated screening result</Text>
          <AIResultPanel result={item.ai_result} />
        </View>

        <View style={styles.block}>
          <Text style={textStyles.heading}>Dentist’s response</Text>
          {item.response ? (
            <View style={styles.response} accessibilityLiveRegion="polite">
              <Text style={textStyles.heading}>
                {item.response.response_type === "physical_checkup_requested"
                  ? "Please come in for a physical check-up"
                  : RESPONSE_LABELS[item.response.response_type]}
              </Text>
              <Text style={textStyles.body}>{item.response.message}</Text>
              {item.response.followup_note ? (
                <Text style={textStyles.body}>Follow-up: {item.response.followup_note}</Text>
              ) : null}
              <Text style={textStyles.muted}>Sent {formatDateTime(item.response.created_at)}</Text>
            </View>
          ) : (
            <Text style={textStyles.body}>
              {item.status === "seen"
                ? "Your dentist has opened this screening and will reply soon."
                : "Waiting for your dentist to review this screening."}
            </Text>
          )}
        </View>

        {item.suggestion ? (
          <View style={styles.block}>
            <Text style={textStyles.heading}>Care tips</Text>
            <CareSuggestions suggestion={item.suggestion} />
          </View>
        ) : null}

        <View style={styles.notice} accessibilityRole="text">
          <Text style={styles.noticeText}>
            Please speak to a dental professional about these results. The automated screening is not a diagnosis, and
            the dentist’s response is the one to follow.
          </Text>
        </View>

        <Button label="Refresh" variant="secondary" onPress={() => void load()} />
      </ScrollView>
    </SafeAreaView>
  );
}

function CaseScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const caseId = Number(id);
  if (!Number.isInteger(caseId) || caseId <= 0) {
    return <StatusMessage kind="error" message="This screening link is not valid." />;
  }
  return <CaseDetail id={caseId} />;
}

export default function CaseRoute() {
  return (
    <PatientGate>
      <CaseScreen />
    </PatientGate>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, gap: spacing.lg },
  photo: { width: "100%", aspectRatio: 1, borderRadius: 12, backgroundColor: colors.surface },
  block: { gap: spacing.sm },
  response: { gap: spacing.sm, padding: spacing.lg, borderRadius: 12, borderWidth: 1, borderColor: colors.border },
  notice: { padding: spacing.md, borderRadius: 8, backgroundColor: colors.surface, borderLeftWidth: 4, borderLeftColor: colors.primary },
  noticeText: { fontSize: 15, lineHeight: 21, color: colors.text },
});
