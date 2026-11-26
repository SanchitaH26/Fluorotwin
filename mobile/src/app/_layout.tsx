import { Stack, router } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useEffect } from "react";

import { AuthProvider, useAuth } from "../auth/AuthContext";
import { Notifications } from "../notifications";
import { colors } from "../theme";

type NotificationData = { type?: unknown; case_id?: unknown };

function routeForNotification(data: NotificationData, role: "patient" | "doctor"): string | null {
  const caseId = Number(data.case_id);
  if (!Number.isInteger(caseId) || caseId <= 0) return null;
  if (data.type === "new_case" && role === "doctor") return `/review/${caseId}`;
  if (data.type === "case_responded" && role === "patient") return `/case/${caseId}`;
  return null;
}

// Opens the right screen when a notification is tapped, including after a cold start.
function NotificationRouter() {
  const { status, user } = useAuth();

  useEffect(() => {
    if (status !== "signed-in" || !user) return;
    const open = (data: NotificationData | undefined) => {
      const target = data ? routeForNotification(data, user.role) : null;
      if (target) router.push(target);
    };

    const subscription = Notifications.addNotificationResponseReceivedListener((response) => {
      open(response.notification.request.content.data as NotificationData);
    });
    Notifications.getLastNotificationResponseAsync()
      .then((response) => {
        if (response) open(response.notification.request.content.data as NotificationData);
      })
      .catch(() => {
        // Not supported in Expo Go. Taps still work while the app is open.
      });

    return () => subscription.remove();
  }, [status, user]);

  return null;
}

export default function RootLayout() {
  return (
    <AuthProvider>
      <StatusBar style="dark" />
      <NotificationRouter />
      <Stack
        screenOptions={{
          headerTintColor: colors.primary,
          headerStyle: { backgroundColor: colors.background },
          contentStyle: { backgroundColor: colors.background },
        }}
      >
        <Stack.Screen name="index" options={{ headerShown: false }} />
        <Stack.Screen name="login" options={{ title: "Sign in" }} />
        <Stack.Screen name="register" options={{ title: "Create account" }} />
        <Stack.Screen name="forgot-password" options={{ title: "Forgot password" }} />
        <Stack.Screen name="home" options={{ title: "FluoroTwin", headerBackVisible: false }} />
        <Stack.Screen name="add-child" options={{ title: "Add child" }} />
        <Stack.Screen name="capture" options={{ title: "New screening" }} />
        <Stack.Screen name="case/[id]" options={{ title: "Screening result" }} />
        <Stack.Screen name="inbox" options={{ title: "Doctor inbox", headerBackVisible: false }} />
        <Stack.Screen name="review/[id]" options={{ title: "Case review" }} />
        <Stack.Screen name="respond/[id]" options={{ title: "Respond" }} />
      </Stack>
    </AuthProvider>
  );
}
