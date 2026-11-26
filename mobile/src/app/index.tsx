import { Redirect } from "expo-router";

import { homeFor } from "../components/RoleGate";
import { StatusMessage } from "../components/ui";
import { useAuth } from "../auth/AuthContext";

export default function Index() {
  const { status, user, retry } = useAuth();

  if (status === "loading") return <StatusMessage kind="loading" message="Starting FluoroTwin" />;
  if (status === "unreachable") return <StatusMessage kind="unreachable" onRetry={retry} />;
  if (status !== "signed-in" || !user) return <Redirect href="/login" />;
  return <Redirect href={homeFor(user.role)} />;
}
