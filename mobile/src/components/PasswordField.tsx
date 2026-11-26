import { Ionicons } from "@expo/vector-icons";
import { useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";

import { PASSWORD_RULES } from "../passwordRules";
import { colors, spacing, text as textStyles } from "../theme";
import { inputStyle } from "./ui";

export function PasswordField({
  value,
  onChangeText,
  accessibilityLabel,
  autoComplete,
  textContentType,
  placeholder,
}: {
  value: string;
  onChangeText: (value: string) => void;
  accessibilityLabel: string;
  autoComplete: "password" | "new-password";
  textContentType: "password" | "newPassword";
  placeholder?: string;
}) {
  const [visible, setVisible] = useState(false);

  return (
    <View style={styles.wrap}>
      <TextInput
        style={[inputStyle, styles.input]}
        value={value}
        onChangeText={onChangeText}
        secureTextEntry={!visible}
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete={autoComplete}
        textContentType={textContentType}
        placeholder={placeholder}
        accessibilityLabel={accessibilityLabel}
      />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={visible ? "Hide password" : "Show password"}
        onPress={() => setVisible((v) => !v)}
        hitSlop={12}
        style={styles.eye}
      >
        <Ionicons name={visible ? "eye-off-outline" : "eye-outline"} size={22} color={colors.textMuted} />
      </Pressable>
    </View>
  );
}

// Live checklist shown while a new password is typed. Each row says Met or Not met, not just a colour.
export function PasswordChecklist({ password }: { password: string }) {
  return (
    <View style={styles.checklist} accessibilityLabel="Password rules">
      <Text style={textStyles.muted}>Your password must have:</Text>
      {PASSWORD_RULES.map((rule) => {
        const met = rule.test(password);
        return (
          <View key={rule.label} style={styles.row}>
            <Ionicons
              name={met ? "checkmark-circle" : "ellipse-outline"}
              size={18}
              color={met ? colors.successText : colors.textMuted}
            />
            <Text style={[textStyles.muted, met && styles.met]}>
              {rule.label} {met ? "(met)" : "(not met)"}
            </Text>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: "relative", justifyContent: "center" },
  input: { paddingRight: 48 },
  eye: { position: "absolute", right: spacing.md, height: 48, justifyContent: "center" },
  checklist: { gap: spacing.xs, padding: spacing.md, borderRadius: 8, backgroundColor: colors.surface },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  met: { color: colors.successText },
});
