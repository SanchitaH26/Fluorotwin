import { router } from "expo-router";
import { useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { api, ApiError, NetworkError } from "../api/client";
import type { Child } from "../api/types";
import { PatientGate } from "../components/PatientGate";
import { Button, FieldError, inputStyle } from "../components/ui";
import { colors, spacing, text as textStyles } from "../theme";

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function isRealDate(value: string): boolean {
  if (!DATE_PATTERN.test(value)) return false;
  const [y, m, d] = value.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

function AddChildForm() {
  const [name, setName] = useState("");
  const [dob, setDob] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit() {
    setError(null);
    if (!name.trim()) return setError("Enter the child's name.");
    if (!isRealDate(dob)) return setError("Enter the date of birth as YYYY-MM-DD.");
    if (new Date(dob) > new Date()) return setError("Date of birth cannot be in the future.");

    setBusy(true);
    try {
      await api<Child>("/children", { body: { name: name.trim(), date_of_birth: dob } });
      router.back();
    } catch (err) {
      if (err instanceof NetworkError || err instanceof ApiError) setError(err.message);
      else setError("Could not save the child. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <Text style={textStyles.body}>Child’s first name</Text>
          <TextInput style={inputStyle} value={name} onChangeText={setName} accessibilityLabel="Child's name" />

          <Text style={textStyles.body}>Date of birth</Text>
          <TextInput
            style={inputStyle}
            value={dob}
            onChangeText={setDob}
            placeholder="YYYY-MM-DD"
            keyboardType="numbers-and-punctuation"
            maxLength={10}
            accessibilityLabel="Date of birth, year month day"
          />
          <Text style={textStyles.muted}>Only the name and date of birth are stored.</Text>

          <FieldError message={error} />

          <Button label={busy ? "Saving" : "Save child"} onPress={submit} disabled={busy} />
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

export default function AddChild() {
  return (
    <PatientGate>
      <AddChildForm />
    </PatientGate>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  flex: { flex: 1 },
  content: { padding: spacing.lg, gap: spacing.md },
});
