export type Role = "patient" | "doctor";

export type DoctorProfile = {
  clinic_name: string;
  licence_number: string;
  specialization: string;
};

export type User = {
  id: number;
  email: string;
  full_name: string;
  role: Role;
  created_at: string;
  doctor_profile: DoctorProfile | null;
};

export type TokenResponse = {
  access_token: string;
  token_type: "bearer";
  user: User;
};

export type RegisterInput = {
  email: string;
  password: string;
  full_name: string;
  role: Role;
  guardian_consent: boolean;
  clinic_name?: string;
  licence_number?: string;
  specialization?: string;
};

export type Child = {
  id: number;
  name: string;
  date_of_birth: string;
  age_years: number;
};

export type DoctorListItem = {
  id: number;
  full_name: string;
  clinic_name: string;
  specialization: string;
};

export type WaterSource = "piped" | "borewell" | "packaged_ro" | "unsure";
export type DrinkFrequency = "daily" | "few_times_a_week" | "rarely";

export type HabitAnswers = {
  drinking_water_source?: WaterSource | null;
  sugary_drink_frequency?: DrinkFrequency | null;
  carbonated_drink_frequency?: DrinkFrequency | null;
};

export type ClassResult = {
  label: string;
  confidence: number;
  risk_level: "high" | "medium" | "low";
  all_probs: Record<string, number>;
};

export type AIResult = {
  caries: ClassResult;
  fluorosis: ClassResult & { model_trained: boolean };
};

export type ResponseType = "advice" | "medication_suggestion" | "physical_checkup_requested";

export type DoctorResponse = {
  response_type: ResponseType;
  message: string;
  followup_note: string | null;
  created_at: string;
};

export type CaseStatus = "pending" | "seen" | "responded";

export type Case = {
  id: number;
  status: CaseStatus;
  created_at: string;
  child_id: number;
  child_name: string;
  child_age_years: number;
  patient_name: string;
  doctor_id: number;
  patient_note: string | null;
  habit_answers: HabitAnswers | null;
  ai_result: AIResult;
  response: DoctorResponse | null;
  suggestion: CareSuggestion | null;
};

export type CareSuggestion = {
  status: "pending" | "ready" | "unavailable";
  summary: string | null;
  daily_care: string[];
  precautions: string[];
  improvement_steps: string[];
  recovery_plan: string[];
  when_to_see_dentist: string | null;
  warning: string;
  message: string | null;
};
