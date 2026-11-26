import type { CaseStatus, HabitAnswers, ResponseType } from "./api/types";

export const RESPONSE_LABELS: Record<ResponseType, string> = {
  advice: "Advice",
  medication_suggestion: "Medication suggestion",
  physical_checkup_requested: "Please come in for a physical check-up",
};

export const RESPONSE_CHOICES: { value: ResponseType; label: string; hint: string }[] = [
  { value: "advice", label: "Advice", hint: "Home care or next steps" },
  { value: "medication_suggestion", label: "Medication suggestion", hint: "Write the suggestion yourself" },
  { value: "physical_checkup_requested", label: "Physical check-up", hint: "Ask the parent to come in" },
];

export const PATIENT_STATUS: Record<CaseStatus, { label: string; color: string }> = {
  pending: { label: "Pending", color: "#8A5A00" },
  seen: { label: "Doctor is reviewing", color: "#1F5FAD" },
  responded: { label: "Doctor responded", color: "#1E6B2A" },
};

export const DOCTOR_STATUS: Record<CaseStatus, { label: string; color: string }> = {
  pending: { label: "New", color: "#8A5A00" },
  seen: { label: "Opened", color: "#1F5FAD" },
  responded: { label: "Responded", color: "#1E6B2A" },
};

const WATER_LABELS: Record<string, string> = {
  piped: "Piped",
  borewell: "Borewell",
  packaged_ro: "Packaged or RO",
  unsure: "Not sure",
};

const FREQUENCY_LABELS: Record<string, string> = {
  daily: "Daily",
  few_times_a_week: "A few times a week",
  rarely: "Rarely",
};

export function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

export function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString(undefined, {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function habitSummary(habit: HabitAnswers | null): string[] {
  if (!habit) return [];
  const lines: string[] = [];
  if (habit.drinking_water_source) lines.push(`Drinking water: ${WATER_LABELS[habit.drinking_water_source]}`);
  if (habit.sugary_drink_frequency) lines.push(`Sugary drinks: ${FREQUENCY_LABELS[habit.sugary_drink_frequency]}`);
  if (habit.carbonated_drink_frequency) lines.push(`Fizzy drinks: ${FREQUENCY_LABELS[habit.carbonated_drink_frequency]}`);
  return lines;
}

export function errorMessage(err: unknown, fallback: string): string {
  return err instanceof Error && err.message ? err.message : fallback;
}
