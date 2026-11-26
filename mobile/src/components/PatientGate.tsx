import { type ReactNode } from "react";

import { RoleGate } from "./RoleGate";

export function PatientGate({ children }: { children: ReactNode }) {
  return <RoleGate role="patient">{children}</RoleGate>;
}
