// Must match backend/app/security.py password_problems().
export const PASSWORD_RULES: { label: string; test: (password: string) => boolean }[] = [
  { label: "At least 8 characters", test: (p) => p.length >= 8 },
  { label: "An uppercase letter (A-Z)", test: (p) => /[A-Z]/.test(p) },
  { label: "A lowercase letter (a-z)", test: (p) => /[a-z]/.test(p) },
  { label: "A number (0-9)", test: (p) => /\d/.test(p) },
  { label: "A symbol, such as ! @ # $", test: (p) => /[^A-Za-z0-9]/.test(p) },
];

export function passwordMeetsRules(password: string): boolean {
  return PASSWORD_RULES.every((rule) => rule.test(password));
}
