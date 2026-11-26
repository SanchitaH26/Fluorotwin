import { StyleSheet, Text, View } from "react-native";

import type { CareSuggestion } from "../api/types";
import { colors, spacing, text as textStyles } from "../theme";

function ListSection({ title, items }: { title: string; items: string[] }) {
  if (items.length === 0) return null;
  return (
    <View style={styles.section}>
      <Text style={textStyles.heading}>{title}</Text>
      {items.map((item) => (
        <Text key={item} style={textStyles.body}>
          • {item}
        </Text>
      ))}
    </View>
  );
}

// AI care suggestions for the patient. The warning is always shown above the content.
export function CareSuggestions({ suggestion }: { suggestion: CareSuggestion | null }) {
  if (!suggestion) return null;

  return (
    <View style={styles.panel}>
      <View style={styles.warning} accessibilityRole="alert">
        <Text style={styles.warningTitle}>AI suggestion, not a dentist’s advice</Text>
        <Text style={styles.warningText}>{suggestion.warning}</Text>
      </View>

      {suggestion.status === "pending" ? (
        <Text style={textStyles.body}>Preparing general care tips for this screening…</Text>
      ) : null}

      {suggestion.status === "unavailable" ? (
        <Text style={textStyles.body}>{suggestion.message ?? "Suggestions are not available right now."}</Text>
      ) : null}

      {suggestion.status === "ready" ? (
        <>
          {suggestion.summary ? <Text style={textStyles.body}>{suggestion.summary}</Text> : null}
          <ListSection title="Daily care" items={suggestion.daily_care} />
          <ListSection title="Precautions" items={suggestion.precautions} />
          <ListSection title="Steps to improve" items={suggestion.improvement_steps} />
          <ListSection title="Recovery plan" items={suggestion.recovery_plan} />
          {suggestion.when_to_see_dentist ? (
            <View style={styles.section}>
              <Text style={textStyles.heading}>See a dentist sooner if</Text>
              <Text style={textStyles.body}>{suggestion.when_to_see_dentist}</Text>
            </View>
          ) : null}
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { gap: spacing.md, padding: spacing.lg, borderRadius: 12, backgroundColor: colors.surface },
  section: { gap: spacing.xs },
  warning: {
    padding: spacing.md,
    borderRadius: 8,
    borderWidth: 2,
    borderColor: colors.warningBorder,
    backgroundColor: colors.warningBg,
    gap: spacing.xs,
  },
  warningTitle: { fontSize: 16, fontWeight: "700", color: colors.warningText },
  warningText: { fontSize: 15, lineHeight: 21, color: colors.warningText },
});
