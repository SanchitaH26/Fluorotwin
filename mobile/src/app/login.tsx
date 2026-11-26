import { Link, Redirect } from "expo-router";
import { useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { useAuth } from "../auth/AuthContext";
import { ApiError, NetworkError } from "../api/client";
import { colors, spacing, text as textStyles } from "../theme";
import { PasswordField } from "../components/PasswordField";
import { Button, FieldError, inputStyle } from "../components/ui";

export default function Login() {
  const { status, login } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (status === "signed-in") return <Redirect href="/home" />;

  async function submit() {
    setError(null);
    if (!email.trim() || !password) {
      setError("Enter your email and password.");
      return;
    }
    setBusy(true);
    try {
      await login(email.trim(), password);
    } catch (err) {
      if (err instanceof NetworkError) setError(err.message);
      else if (err instanceof ApiError && err.status === 401) setError("Email or password is incorrect.");
      else setError("Sign in failed. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <Text style={textStyles.title}>Sign in</Text>

          <Text style={textStyles.body}>Email</Text>
          <TextInput
            style={inputStyle}
            value={email}
            onChangeText={setEmail}
            autoCapitalize="none"
            autoComplete="email"
            keyboardType="email-address"
            textContentType="emailAddress"
            accessibilityLabel="Email"
          />

          <Text style={textStyles.body}>Password</Text>
          <PasswordField
            value={password}
            onChangeText={setPassword}
            accessibilityLabel="Password"
            autoComplete="password"
            textContentType="password"
          />

          <Link href="/forgot-password" style={styles.forgot}>
            <Text style={textStyles.body}>Forgot password?</Text>
          </Link>

          <FieldError message={error} />

          <Button label={busy ? "Signing in" : "Sign in"} onPress={submit} disabled={busy} />

          <Link href="/register" style={styles.link}>
            <Text style={textStyles.body}>New here? Create an account</Text>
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
  link: { alignSelf: "center", paddingVertical: spacing.md },
  forgot: { alignSelf: "flex-end" },
});
