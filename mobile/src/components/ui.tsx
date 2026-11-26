import { ActivityIndicator, Pressable, StyleSheet, Text, View, type ViewStyle } from "react-native";

import { colors, spacing, text as textStyles } from "../theme";

export function Button({
  label,
  onPress,
  variant = "primary",
  disabled = false,
  style,
}: {
  label: string;
  onPress: () => void;
  variant?: "primary" | "secondary";
  disabled?: boolean;
  style?: ViewStyle;
}) {
  const primary = variant === "primary";
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        primary ? styles.buttonPrimary : styles.buttonSecondary,
        (pressed || disabled) && styles.buttonDimmed,
        style,
      ]}
    >
      <Text style={primary ? styles.buttonPrimaryText : styles.buttonSecondaryText}>{label}</Text>
    </Pressable>
  );
}

export function StatusMessage({
  kind,
  message,
  onRetry,
}: {
  kind: "loading" | "error" | "unreachable";
  message?: string;
  onRetry?: () => void;
}) {
  if (kind === "loading") {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={colors.primary} />
        <Text style={[textStyles.muted, styles.centerText]}>{message ?? "Loading"}</Text>
      </View>
    );
  }
  return (
    <View style={styles.center} accessibilityLiveRegion="polite">
      <Text style={[textStyles.heading, styles.centerText]}>
        {kind === "unreachable" ? "Cannot reach the server" : "Something went wrong"}
      </Text>
      <Text style={[textStyles.body, styles.centerText]}>
        {message ??
          (kind === "unreachable"
            ? "Check that the phone and laptop are on the same wifi, then try again."
            : "Please try again.")}
      </Text>
      {onRetry ? <Button label="Try again" onPress={onRetry} style={styles.retry} /> : null}
    </View>
  );
}

export function FieldError({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <Text accessibilityRole="alert" style={styles.fieldError}>
      {message}
    </Text>
  );
}

export const inputStyle = {
  borderWidth: 1,
  borderColor: colors.border,
  borderRadius: 8,
  paddingHorizontal: spacing.md,
  paddingVertical: spacing.sm + 2,
  fontSize: 16,
  color: colors.text,
  backgroundColor: colors.background,
} as const;

const styles = StyleSheet.create({
  button: {
    minHeight: 48,
    borderRadius: 8,
    paddingHorizontal: spacing.lg,
    alignItems: "center",
    justifyContent: "center",
  },
  buttonPrimary: { backgroundColor: colors.primary },
  buttonSecondary: { backgroundColor: colors.background, borderWidth: 1, borderColor: colors.primary },
  buttonDimmed: { opacity: 0.6 },
  buttonPrimaryText: { color: colors.primaryText, fontSize: 16, fontWeight: "600" },
  buttonSecondaryText: { color: colors.primary, fontSize: 16, fontWeight: "600" },
  center: { flex: 1, alignItems: "center", justifyContent: "center", padding: spacing.xl, gap: spacing.md },
  centerText: { textAlign: "center" },
  retry: { alignSelf: "stretch", marginTop: spacing.sm },
  fieldError: { color: colors.danger, fontSize: 14, lineHeight: 20 },
});
