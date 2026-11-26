import { router } from "expo-router";
import { useState } from "react";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { ApiError, NetworkError, api } from "../api/client";
import { PasswordChecklist, PasswordField } from "../components/PasswordField";
import { Button, FieldError, inputStyle } from "../components/ui";
import { passwordMeetsRules } from "../passwordRules";
import { errorMessage } from "../format";
import { colors, spacing, text as textStyles } from "../theme";

type Step = "email" | "reset" | "done";

export default function ForgotPassword() {
  const [step, setStep] = useState<Step>("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function requestCode() {
    setError(null);
    if (!email.trim()) return setError("Enter the email you signed up with.");
    setBusy(true);
    try {
      const reply = await api<{ message: string }>("/auth/forgot-password", { body: { email: email.trim() } });
      setNotice(reply.message);
      setStep("reset");
    } catch (err) {
      setError(errorMessage(err, "Could not send the code. Please try again."));
    } finally {
      setBusy(false);
    }
  }

  async function resetPassword() {
    setError(null);
    if (!/^\d{6}$/.test(code.trim())) return setError("Enter the 6-digit code.");
    if (!passwordMeetsRules(newPassword)) return setError("Your new password does not meet all the rules below.");
    if (newPassword !== confirmPassword) return setError("The two passwords do not match.");

    setBusy(true);
    try {
      const reply = await api<{ message: string }>("/auth/reset-password", {
        body: { email: email.trim(), code: code.trim(), new_password: newPassword },
      });
      setNotice(reply.message);
      setStep("done");
    } catch (err) {
      if (err instanceof ApiError || err instanceof NetworkError) setError(err.message);
      else setError("Could not reset the password. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <Text style={textStyles.title}>Reset password</Text>

          {step === "email" ? (
            <>
              <Text style={textStyles.body}>Enter your email. We will send a 6-digit code to reset your password.</Text>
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
              <FieldError message={error} />
              <Button label={busy ? "Sending" : "Send code"} onPress={requestCode} disabled={busy} />
            </>
          ) : null}

          {step === "reset" ? (
            <>
              <Text style={textStyles.body}>{notice}</Text>
              <Text style={textStyles.muted}>The code expires in 15 minutes and can be used once.</Text>

              <Text style={textStyles.body}>6-digit code</Text>
              <TextInput
                style={inputStyle}
                value={code}
                onChangeText={(v) => setCode(v.replace(/\D/g, "").slice(0, 6))}
                keyboardType="number-pad"
                maxLength={6}
                accessibilityLabel="6-digit code"
              />

              <Text style={textStyles.body}>New password</Text>
              <PasswordField
                value={newPassword}
                onChangeText={setNewPassword}
                accessibilityLabel="New password"
                autoComplete="new-password"
                textContentType="newPassword"
              />
              <PasswordChecklist password={newPassword} />

              <Text style={textStyles.body}>Confirm new password</Text>
              <PasswordField
                value={confirmPassword}
                onChangeText={setConfirmPassword}
                accessibilityLabel="Confirm new password"
                autoComplete="new-password"
                textContentType="newPassword"
              />

              <FieldError message={error} />
              <Button label={busy ? "Resetting" : "Reset password"} onPress={resetPassword} disabled={busy} />
              <Pressable accessibilityRole="button" onPress={() => setStep("email")} style={styles.link}>
                <Text style={textStyles.body}>Did not get a code? Send a new one</Text>
              </Pressable>
            </>
          ) : null}

          {step === "done" ? (
            <View style={styles.done}>
              <Text style={textStyles.body}>{notice}</Text>
              <Button label="Go to sign in" onPress={() => router.replace("/login")} />
            </View>
          ) : null}

          {step !== "done" ? (
            <Pressable accessibilityRole="button" onPress={() => router.replace("/login")} style={styles.link}>
              <Text style={textStyles.body}>Back to sign in</Text>
            </Pressable>
          ) : null}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  flex: { flex: 1 },
  content: { padding: spacing.lg, gap: spacing.md },
  link: { alignSelf: "center", paddingVertical: spacing.md },
  done: { gap: spacing.md },
});
