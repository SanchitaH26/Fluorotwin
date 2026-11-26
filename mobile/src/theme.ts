export const colors = {
  background: "#FFFFFF",
  surface: "#F4F6F8",
  text: "#1B1F23",
  textMuted: "#4A5560",
  border: "#C9D1D9",
  primary: "#1F5FAD",
  primaryText: "#FFFFFF",
  danger: "#B3261E",
  warningBg: "#FFF4D6",
  warningBorder: "#8A5A00",
  warningText: "#4A2F00",
  successText: "#1E6B2A",
} as const;

export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24 } as const;

export const text = {
  title: { fontSize: 24, fontWeight: "700" as const, color: colors.text },
  heading: { fontSize: 18, fontWeight: "600" as const, color: colors.text },
  body: { fontSize: 16, color: colors.text, lineHeight: 22 },
  muted: { fontSize: 14, color: colors.textMuted, lineHeight: 20 },
} as const;
