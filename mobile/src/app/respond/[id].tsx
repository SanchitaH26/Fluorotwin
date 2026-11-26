import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { ApiError, NetworkError, api } from "../../api/client";
import type { Case, ResponseType } from "../../api/types";
import { FieldError, Button, StatusMessage, inputStyle } from "../../components/ui";
import { RoleGate } from "../../components/RoleGate";
import { RESPONSE_CHOICES, errorMessage } from "../../format";
import { colors, spacing, text as textStyles } from "../../theme";

function RespondContent({ id }: { id: number }) {
  const [item, setItem] = useState<Case | null>(null);
  const [loadError, setLoadError] = useState<{ kind: "unreachable" | "error"; message: string } | null>(null);
  const [responseType, setResponseType] = useState<ResponseType | null>(null);
  const [message, setMessage] = useState("");
  const [followup, setFollowup] = useState("");
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    api<Case>(`/cases/${id}`)
      .then((c) => {
        if (!cancelled) setItem(c);
      })
      .catch((err) => {
        if (cancelled) return;
        const kind = err instanceof NetworkError ? "unreachable" : "error";
        setLoadError({ kind, message: errorMessage(err, "Could not load this case.") });
      });
    return () => {
      cancelled = true;
    };
  }, [id]);

  if (!item) {
    if (loadError) return <StatusMessage kind={loadError.kind} message={loadError.message} />;
    return <StatusMessage kind="loading" message="Loading case" />;
  }

  if (item.response) {
    return (
      <SafeAreaView style={styles.safe}>
        <View style={styles.center}>
          <Text style={textStyles.heading}>This case already has your response.</Text>
          <Button label="View case" onPress={() => router.replace(`/review/${id}`)} />
        </View>
      </SafeAreaView>
    );
  }

  async function submit() {
    setSubmitError(null);
    if (!responseType) return setSubmitError("Choose a response type.");
    if (!message.trim()) return setSubmitError("Write a message for the parent.");

    setBusy(true);
    try {
      await api<Case>(`/cases/${id}/response`, {
        body: {
          response_type: responseType,
          message: message.trim(),
          followup_note: followup.trim() || null,
        },
      });
      router.replace(`/review/${id}`);
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) setSubmitError("This case already has a response.");
      else if (err instanceof ApiError || err instanceof NetworkError) setSubmitError(err.message);
      else setSubmitError("Your response could not be sent. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <SafeAreaView style={styles.safe} edges={["bottom", "left", "right"]}>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <Text style={textStyles.title}>Respond for {item.child_name}</Text>
          <Text style={textStyles.muted}>
            The parent sees this message in their app, next to the automated result.
          </Text>

          <Text style={textStyles.heading}>Response type</Text>
          <View style={styles.choices} accessibilityRole="radiogroup">
            {RESPONSE_CHOICES.map((choice) => {
              const selected = responseType === choice.value;
              return (
                <Pressable
                  key={choice.value}
                  accessibilityRole="radio"
                  accessibilityState={{ selected }}
                  onPress={() => setResponseType(choice.value)}
                  style={[styles.choice, selected && styles.choiceSelected]}
                >
                  <Text style={[styles.choiceLabel, selected && styles.choiceLabelSelected]}>{choice.label}</Text>
                  <Text style={textStyles.muted}>{choice.hint}</Text>
                </Pressable>
              );
            })}
          </View>

          <Text style={textStyles.heading}>Message</Text>
          <TextInput
            style={[inputStyle, styles.multiline]}
            value={message}
            onChangeText={setMessage}
            multiline
            maxLength={4000}
            placeholder="Your advice, or the medication you suggest. The app does not suggest medication."
            accessibilityLabel="Message to parent"
          />

          <Text style={textStyles.heading}>Follow-up note (optional)</Text>
          <TextInput
            style={inputStyle}
            value={followup}
            onChangeText={setFollowup}
            maxLength={1000}
            placeholder="e.g. Please come on a weekday morning"
            accessibilityLabel="Follow-up note"
          />

          <FieldError message={submitError} />
          <Button label={busy ? "Sending" : "Send response"} onPress={submit} disabled={busy} />
          <Button label="Cancel" variant="secondary" onPress={() => router.back()} />
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function RespondScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const caseId = Number(id);
  if (!Number.isInteger(caseId) || caseId <= 0) {
    return <StatusMessage kind="error" message="This case link is not valid." />;
  }
  return <RespondContent id={caseId} />;
}

export default function Respond() {
  return (
    <RoleGate role="doctor">
      <RespondScreen />
    </RoleGate>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  flex: { flex: 1 },
  content: { padding: spacing.lg, gap: spacing.md },
  center: { padding: spacing.lg },
  choices: { gap: spacing.sm },
  choice: {
    padding: spacing.md,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.border,
    gap: spacing.xs,
    backgroundColor: colors.background,
  },
  choiceSelected: { borderColor: colors.primary, borderWidth: 2, backgroundColor: colors.surface },
  choiceLabel: { fontSize: 16, color: colors.text, fontWeight: "600" },
  choiceLabelSelected: { color: colors.primary },
  multiline: { minHeight: 120, textAlignVertical: "top" },
});
