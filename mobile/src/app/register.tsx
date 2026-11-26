import { Link, Redirect } from "expo-router";
import { useState } from "react";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { useAuth } from "../auth/AuthContext";
import { ApiError, NetworkError } from "../api/client";
import type { Role } from "../api/types";
import { colors, spacing, text as textStyles } from "../theme";
import { PasswordChecklist, PasswordField } from "../components/PasswordField";
import { Button, FieldError, inputStyle } from "../components/ui";
import { passwordMeetsRules } from "../passwordRules";

const ROLE_OPTIONS: { value: Role; label: string }[] = [
  { value: "patient", label: "Parent or guardian" },
  { value: "doctor", label: "Doctor or dentist" },
];

function Choice({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={[styles.choice, selected && styles.choiceSelected]}
    >
      <Text style={[styles.choiceText, selected && styles.choiceTextSelected]}>{label}</Text>
    </Pressable>
  );
}

function Checkbox({ checked, onToggle, label }: { checked: boolean; onToggle: () => void; label: string }) {
  return (
    <Pressable accessibilityRole="checkbox" accessibilityState={{ checked }} onPress={onToggle} style={styles.checkRow}>
      <View style={[styles.checkBox, checked && styles.checkBoxChecked]}>
        {checked ? <Text style={styles.checkMark}>✓</Text> : null}
      </View>
      <Text style={[textStyles.body, styles.checkLabel]}>{label}</Text>
    </Pressable>
  );
}

export default function Register() {
  const { status, register } = useAuth();
  const [role, setRole] = useState<Role>("patient");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [consent, setConsent] = useState(false);
  const [clinic, setClinic] = useState("");
  const [licence, setLicence] = useState("");
  const [specialization, setSpecialization] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (status === "signed-in") return <Redirect href="/home" />;

  const isDoctor = role === "doctor";
  const canSubmit = !busy && (isDoctor || consent) && passwordMeetsRules(password);

  async function submit() {
    setError(null);
    if (!fullName.trim() || !email.trim()) return setError("Enter your name and email.");
    if (!passwordMeetsRules(password)) return setError("Your password does not meet all the rules below.");
    if (isDoctor && (!clinic.trim() || !licence.trim() || !specialization.trim())) {
      return setError("Enter your clinic, licence number and specialization.");
    }
    if (!isDoctor && !consent) return setError("Please confirm the consent statement to continue.");

    setBusy(true);
    try {
      await register({
        email: email.trim(),
        password,
        full_name: fullName.trim(),
        role,
        guardian_consent: !isDoctor && consent,
        ...(isDoctor
          ? { clinic_name: clinic.trim(), licence_number: licence.trim(), specialization: specialization.trim() }
          : {}),
      });
    } catch (err) {
      if (err instanceof NetworkError) setError(err.message);
      else if (err instanceof ApiError && err.status === 409) setError("An account with this email already exists.");
      else if (err instanceof ApiError && err.status === 422) setError(err.message);
      else setError("Registration failed. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <Text style={textStyles.body}>I am a</Text>
          <View style={styles.choiceRow}>
            {ROLE_OPTIONS.map((o) => (
              <Choice key={o.value} label={o.label} selected={role === o.value} onPress={() => setRole(o.value)} />
            ))}
          </View>

          <Text style={textStyles.body}>Full name</Text>
          <TextInput style={inputStyle} value={fullName} onChangeText={setFullName} textContentType="name" accessibilityLabel="Full name" />

          <Text style={textStyles.body}>Email</Text>
          <TextInput
            style={inputStyle}
            value={email}
            onChangeText={setEmail}
            autoCapitalize="none"
            keyboardType="email-address"
            textContentType="emailAddress"
            accessibilityLabel="Email"
          />

          <Text style={textStyles.body}>Password</Text>
          <PasswordField
            value={password}
            onChangeText={setPassword}
            accessibilityLabel="Password"
            autoComplete="new-password"
            textContentType="newPassword"
          />
          <PasswordChecklist password={password} />

          {isDoctor ? (
            <>
              <Text style={textStyles.body}>Clinic or hospital</Text>
              <TextInput style={inputStyle} value={clinic} onChangeText={setClinic} accessibilityLabel="Clinic or hospital" />
              <Text style={textStyles.body}>Licence or registration number</Text>
              <TextInput style={inputStyle} value={licence} onChangeText={setLicence} accessibilityLabel="Licence number" />
              <Text style={textStyles.body}>Specialization</Text>
              <TextInput
                style={inputStyle}
                value={specialization}
                onChangeText={setSpecialization}
                placeholder="e.g. Paediatric dentistry"
                accessibilityLabel="Specialization"
              />
            </>
          ) : (
            <View style={styles.consentBox}>
              <Checkbox
                checked={consent}
                onToggle={() => setConsent((c) => !c)}
                label="I am the parent or legal guardian of the child. I agree that the tooth photo I upload may be shared with the dentist I choose, for screening."
              />
            </View>
          )}

          <FieldError message={error} />

          <Button label={busy ? "Creating account" : "Create account"} onPress={submit} disabled={!canSubmit} />

          <Link href="/login" style={styles.link}>
            <Text style={textStyles.body}>Already have an account? Sign in</Text>
          </Link>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  flex: { flex: 1 },
  content: { padding: spacing.lg, gap: spacing.md },
  choiceRow: { flexDirection: "row", gap: spacing.sm, flexWrap: "wrap" },
  choice: {
    flexGrow: 1,
    minHeight: 48,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: spacing.md,
  },
  choiceSelected: { borderColor: colors.primary, borderWidth: 2, backgroundColor: colors.surface },
  choiceText: { fontSize: 15, color: colors.text, textAlign: "center" },
  choiceTextSelected: { fontWeight: "700", color: colors.primary },
  consentBox: { padding: spacing.md, borderRadius: 8, backgroundColor: colors.surface },
  checkRow: { flexDirection: "row", gap: spacing.md, alignItems: "flex-start" },
  checkBox: {
    width: 26,
    height: 26,
    borderWidth: 2,
    borderColor: colors.primary,
    borderRadius: 4,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.background,
  },
  checkBoxChecked: { backgroundColor: colors.primary },
  checkMark: { color: colors.primaryText, fontWeight: "700" },
  checkLabel: { flex: 1 },
  link: { alignSelf: "center", paddingVertical: spacing.md },
});
