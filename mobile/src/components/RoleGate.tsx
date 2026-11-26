import { Redirect } from "expo-router";
import { type ReactNode } from "react";

import { useAuth } from "../auth/AuthContext";
import type { Role } from "../api/types";
import { StatusMessage } from "./ui";

export function homeFor(role: Role): "/home" | "/inbox" {
  return role === "doctor" ? "/inbox" : "/home";
}

// Shows children only to a signed-in user with the given role. Everyone else is sent
// to sign-in, or to their own home screen.
export function RoleGate({ role, children }: { role: Role; children: ReactNode }) {
  const { status, user, retry } = useAuth();

  if (status === "loading") return <StatusMessage kind="loading" message="Signing you in" />;
  if (status === "unreachable") return <StatusMessage kind="unreachable" onRetry={retry} />;
  if (status !== "signed-in" || !user) return <Redirect href="/login" />;
  if (user.role !== role) return <Redirect href={homeFor(user.role)} />;

  return <>{children}</>;
}
