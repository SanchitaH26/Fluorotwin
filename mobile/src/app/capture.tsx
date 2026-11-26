import { router } from "expo-router";
import { CameraView, useCameraPermissions } from "expo-camera";
import * as ImagePicker from "expo-image-picker";
import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { api, ApiError, NetworkError, uploadForm } from "../api/client";
import type { Case, Child, DoctorListItem, DrinkFrequency, WaterSource } from "../api/types";
import { PatientGate } from "../components/PatientGate";
import { Button, FieldError, StatusMessage, inputStyle } from "../components/ui";
import { colors, spacing, text as textStyles } from "../theme";

type Option<T extends string> = { value: T; label: string };

const WATER_OPTIONS: Option<WaterSource>[] = [
  { value: "piped", label: "Piped" },
  { value: "borewell", label: "Borewell" },
  { value: "packaged_ro", label: "Packaged / RO" },
  { value: "unsure", label: "Not sure" },
];

const FREQUENCY_OPTIONS: Option<DrinkFrequency>[] = [
  { value: "daily", label: "Daily" },
  { value: "few_times_a_week", label: "Few times a week" },
  { value: "rarely", label: "Rarely" },
];

function OptionGroup<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: Option<T>[];
  value: T | null;
  onChange: (v: T | null) => void;
}) {
  return (
    <View style={styles.group}>
      <Text style={textStyles.body}>{label}</Text>
      <View style={styles.chipRow}>
        {options.map((o) => {
          const selected = value === o.value;
          return (
            <Pressable
              key={o.value}
              accessibilityRole="radio"
              accessibilityState={{ selected }}
              onPress={() => onChange(selected ? null : o.value)}
              style={[styles.chip, selected && styles.chipSelected]}
            >
              <Text style={[styles.chipText, selected && styles.chipTextSelected]}>{o.label}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

function CameraStep({ onPhoto }: { onPhoto: (uri: string) => void }) {
  const [permission, requestPermission] = useCameraPermissions();
  const cameraRef = useRef<CameraView>(null);
  const [taking, setTaking] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);

  async function shoot() {
    if (!cameraRef.current || taking) return;
    setTaking(true);
    setCameraError(null);
    try {
      const picture = await cameraRef.current.takePictureAsync({ quality: 0.8 });
      if (picture?.uri) onPhoto(picture.uri);
      else setCameraError("The photo could not be taken. Please try again.");
    } catch {
      setCameraError("The photo could not be taken. Please try again.");
    } finally {
      setTaking(false);
    }
  }

  async function pickFromGallery() {
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 0.8 });
    if (!result.canceled && result.assets[0]) onPhoto(result.assets[0].uri);
  }

  const galleryButton = <Button label="Choose from gallery" variant="secondary" onPress={() => void pickFromGallery()} />;

  if (!permission) return <StatusMessage kind="loading" message="Preparing camera" />;

  if (!permission.granted) {
    return (
      <View style={styles.permission}>
        <Text style={textStyles.body}>
          Allow camera access to photograph the tooth, or choose a photo you already have.
        </Text>
        <Button label="Allow camera" onPress={() => void requestPermission()} />
        {galleryButton}
      </View>
    );
  }

  return (
    <View style={styles.cameraWrap}>
      <View style={styles.camera}>
        <CameraView ref={cameraRef} style={StyleSheet.absoluteFill} facing="back" />
        <View style={styles.guideLayer} pointerEvents="none">
          <View style={styles.guideFrame} />
          <Text style={styles.guideText}>
            Fill the frame with one tooth. Use good daylight and keep the photo sharp.
          </Text>
        </View>
      </View>
      <View style={styles.cameraControls}>
        <FieldError message={cameraError} />
        <Button label={taking ? "Taking photo" : "Take photo"} onPress={() => void shoot()} disabled={taking} />
        {galleryButton}
      </View>
    </View>
  );
}

function ReviewStep({ photoUri, onRetake }: { photoUri: string; onRetake: () => void }) {
  const [children, setChildren] = useState<Child[] | null>(null);
  const [childrenError, setChildrenError] = useState<string | null>(null);
  const [childId, setChildId] = useState<number | null>(null);

  const [doctorQuery, setDoctorQuery] = useState("");
  const [doctors, setDoctors] = useState<DoctorListItem[] | null>(null);
  const [doctorsError, setDoctorsError] = useState<string | null>(null);
  const [doctorId, setDoctorId] = useState<number | null>(null);

  const [note, setNote] = useState("");
  const [water, setWater] = useState<WaterSource | null>(null);
  const [sugary, setSugary] = useState<DrinkFrequency | null>(null);
  const [carbonated, setCarbonated] = useState<DrinkFrequency | null>(null);

  const [submitError, setSubmitError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<Child[]>("/children")
      .then(setChildren)
      .catch((err) => setChildrenError(err instanceof ApiError || err instanceof NetworkError ? err.message : "Could not load children."));
  }, []);

  useEffect(() => {
    let cancelled = false;
    const timer = setTimeout(() => {
      const q = doctorQuery.trim();
      api<DoctorListItem[]>(`/doctors${q ? `?q=${encodeURIComponent(q)}` : ""}`)
        .then((list) => {
          if (!cancelled) {
            setDoctors(list);
            setDoctorsError(null);
          }
        })
        .catch((err) => {
          if (!cancelled) setDoctorsError(err instanceof ApiError || err instanceof NetworkError ? err.message : "Could not load doctors.");
        });
    }, 300);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [doctorQuery]);

  async function submit() {
    setSubmitError(null);
    if (childId === null) return setSubmitError("Choose the child this photo is of.");
    if (doctorId === null) return setSubmitError("Choose a doctor to send the photo to.");

    const form = new FormData();
    form.append("image", { uri: photoUri, name: "tooth.jpg", type: "image/jpeg" } as unknown as Blob);
    form.append("child_id", String(childId));
    form.append("doctor_id", String(doctorId));
    if (note.trim()) form.append("patient_note", note.trim());
    if (water) form.append("drinking_water_source", water);
    if (sugary) form.append("sugary_drink_frequency", sugary);
    if (carbonated) form.append("carbonated_drink_frequency", carbonated);

    setBusy(true);
    try {
      const created = await uploadForm<Case>("/cases", form, 90000);
      router.replace(`/case/${created.id}`);
    } catch (err) {
      if (err instanceof ApiError || err instanceof NetworkError) setSubmitError(err.message);
      else setSubmitError("The photo could not be sent. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  if (children !== null && children.length === 0) {
    return (
      <View style={styles.permission}>
        <Text style={textStyles.body}>Add a child before sending a photo.</Text>
        <Button label="Add a child" onPress={() => router.replace("/add-child")} />
      </View>
    );
  }

  return (
    <SafeAreaView style={styles.safe} edges={["bottom", "left", "right"]}>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <ScrollView contentContainerStyle={styles.review} keyboardShouldPersistTaps="handled">
          <Image source={{ uri: photoUri }} style={styles.preview} accessibilityLabel="Tooth photo to send" />
          <Button label="Retake or choose another" variant="secondary" onPress={onRetake} />

          <Text style={textStyles.heading}>Child</Text>
          {childrenError ? <Text style={styles.error}>{childrenError}</Text> : null}
          {children === null && !childrenError ? <ActivityIndicator color={colors.primary} /> : null}
          <View style={styles.chipRow}>
            {(children ?? []).map((c) => {
              const selected = childId === c.id;
              return (
                <Pressable
                  key={c.id}
                  accessibilityRole="radio"
                  accessibilityState={{ selected }}
                  onPress={() => setChildId(c.id)}
                  style={[styles.chip, selected && styles.chipSelected]}
                >
                  <Text style={[styles.chipText, selected && styles.chipTextSelected]}>
                    {c.name}, {c.age_years} yrs
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <Text style={textStyles.heading}>Doctor</Text>
          <TextInput
            style={inputStyle}
            value={doctorQuery}
            onChangeText={setDoctorQuery}
            placeholder="Search by name, clinic or specialization"
            accessibilityLabel="Search doctors"
          />
          {doctorsError ? <Text style={styles.error}>{doctorsError}</Text> : null}
          {doctors !== null && doctors.length === 0 ? <Text style={textStyles.muted}>No doctors match.</Text> : null}
          <View style={styles.doctorList}>
            {(doctors ?? []).map((d) => {
              const selected = doctorId === d.id;
              return (
                <Pressable
                  key={d.id}
                  accessibilityRole="radio"
                  accessibilityState={{ selected }}
                  onPress={() => setDoctorId(d.id)}
                  style={[styles.doctor, selected && styles.chipSelected]}
                >
                  <Text style={textStyles.body}>{d.full_name}</Text>
                  <Text style={textStyles.muted}>
                    {d.clinic_name} · {d.specialization}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <Text style={textStyles.heading}>Note for the doctor (optional)</Text>
          <TextInput
            style={[inputStyle, styles.note]}
            value={note}
            onChangeText={setNote}
            multiline
            maxLength={2000}
            accessibilityLabel="Note for the doctor"
          />

          <Text style={textStyles.heading}>Quick questions (optional)</Text>
          <OptionGroup label="Main drinking water source" options={WATER_OPTIONS} value={water} onChange={setWater} />
          <OptionGroup label="Sugary drinks" options={FREQUENCY_OPTIONS} value={sugary} onChange={setSugary} />
          <OptionGroup label="Fizzy or carbonated drinks" options={FREQUENCY_OPTIONS} value={carbonated} onChange={setCarbonated} />

          <FieldError message={submitError} />
          <Button label={busy ? "Sending" : "Send to doctor"} onPress={submit} disabled={busy} />
          <Text style={textStyles.muted}>
            The photo goes to the doctor you choose. Results are preliminary and do not replace a dental examination.
          </Text>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function CaptureScreen() {
  const [photoUri, setPhotoUri] = useState<string | null>(null);
  return photoUri ? (
    <ReviewStep photoUri={photoUri} onRetake={() => setPhotoUri(null)} />
  ) : (
    <CameraStep onPhoto={setPhotoUri} />
  );
}

export default function Capture() {
  return (
    <PatientGate>
      <CaptureScreen />
    </PatientGate>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  flex: { flex: 1 },
  permission: { flex: 1, padding: spacing.xl, gap: spacing.md, justifyContent: "center" },
  cameraWrap: { flex: 1, backgroundColor: "#000" },
  camera: { flex: 1 },
  guideLayer: { ...StyleSheet.absoluteFill, alignItems: "center", justifyContent: "center", padding: spacing.xl, gap: spacing.lg },
  guideFrame: {
    width: "80%",
    aspectRatio: 1,
    borderWidth: 3,
    borderColor: "#FFFFFF",
    borderRadius: 16,
    borderStyle: "dashed",
  },
  guideText: {
    color: "#FFFFFF",
    fontSize: 15,
    textAlign: "center",
    backgroundColor: "rgba(0,0,0,0.55)",
    padding: spacing.sm,
    borderRadius: 6,
  },
  cameraControls: { padding: spacing.lg, gap: spacing.md, backgroundColor: colors.background },
  review: { padding: spacing.lg, gap: spacing.md },
  preview: { width: "100%", aspectRatio: 1, borderRadius: 12, backgroundColor: colors.surface },
  error: { color: colors.danger, fontSize: 14 },
  chipRow: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  chip: {
    minHeight: 44,
    paddingHorizontal: spacing.md,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: colors.border,
    justifyContent: "center",
    backgroundColor: colors.background,
  },
  chipSelected: { borderColor: colors.primary, borderWidth: 2, backgroundColor: colors.surface },
  chipText: { fontSize: 15, color: colors.text },
  chipTextSelected: { fontWeight: "700", color: colors.primary },
  doctorList: { gap: spacing.sm },
  doctor: {
    padding: spacing.md,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.border,
    gap: spacing.xs,
    backgroundColor: colors.background,
  },
  note: { minHeight: 90, textAlignVertical: "top" },
  group: { gap: spacing.sm },
});
