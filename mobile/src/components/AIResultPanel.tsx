import { StyleSheet, Text, View } from "react-native";

import type { AIResult, ClassResult } from "../api/types";
import { colors, spacing, text as textStyles } from "../theme";

const CARIES_LABELS: Record<string, string> = {
  advanced: "Advanced",
  early: "Early",
  healthy: "No caries signs",
};

const FLUOROSIS_LABELS: Record<string, string> = {
  advanced: "Advanced",
  mild: "Mild",
  normal: "Normal",
};

const RISK_LABELS: Record<ClassResult["risk_level"], string> = {
  high: "High risk",
  medium: "Medium risk",
  low: "Low risk",
};

const RISK_COLORS: Record<ClassResult["risk_level"], string> = {
  high: colors.danger,
  medium: "#8A5A00",
  low: colors.successText,
};

function percent(value: number): string {
  return `${Math.round(value * 100)}%`;
}

function ResultRow({ title, result, labels }: { title: string; result: ClassResult; labels: Record<string, string> }) {
  return (
    <View style={styles.row}>
      <Text style={textStyles.heading}>{title}</Text>
      <Text style={textStyles.body}>
        {labels[result.label] ?? result.label} (confidence {percent(result.confidence)})
      </Text>
      <Text style={[styles.risk, { color: RISK_COLORS[result.risk_level] }]}>
        {RISK_LABELS[result.risk_level]}
      </Text>
    </View>
  );
}

const FOOTNOTE: Record<"patient" | "doctor", string> = {
  patient: "Automated preliminary indication, not a diagnosis. The dentist’s response is the final word.",
  doctor: "Assistive AI output, not a diagnosis. Your clinical judgement decides.",
};

export function AIResultPanel({ result, audience = "patient" }: { result: AIResult; audience?: "patient" | "doctor" }) {
  const fluorosisTrained = result.fluorosis.model_trained;

  return (
    <View style={styles.panel}>
      <Text style={textStyles.muted}>{FOOTNOTE[audience]}</Text>

      <ResultRow title="Caries screening" result={result.caries} labels={CARIES_LABELS} />

      <View style={styles.divider} />

      {!fluorosisTrained ? (
        <View style={styles.warning} accessibilityRole="alert">
          <Text style={styles.warningTitle}>Fluorosis result not available</Text>
          <Text style={styles.warningText}>
            The fluorosis part of this model has not been trained yet. The result below is not meaningful. Do not
            act on it.
          </Text>
        </View>
      ) : null}

      <View style={!fluorosisTrained ? styles.dimmed : undefined}>
        <ResultRow title="Fluorosis screening" result={result.fluorosis} labels={FLUOROSIS_LABELS} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { gap: spacing.md, padding: spacing.lg, borderRadius: 12, backgroundColor: colors.surface },
  row: { gap: spacing.xs },
  risk: { fontSize: 15, fontWeight: "600" },
  divider: { height: 1, backgroundColor: colors.border },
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
  dimmed: { opacity: 0.55 },
});
