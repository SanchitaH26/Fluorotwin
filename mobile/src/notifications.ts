import Constants from "expo-constants";
import * as Device from "expo-device";
import * as Notifications from "expo-notifications";
import { AndroidImportance } from "expo-notifications";
import { Platform } from "react-native";

import { api } from "./api/client";

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

let registeredToken: string | null = null;

function projectId(): string | undefined {
  return Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
}

// Returns true when this device is registered for push. Push needs a development build,
// not Expo Go, and a real device. Any failure leaves the app working without push.
export async function registerForPush(): Promise<boolean> {
  if (!Device.isDevice) return false;
  const id = projectId();
  if (!id) return false;

  try {
    if (Platform.OS === "android") {
      await Notifications.setNotificationChannelAsync("default", {
        name: "Default",
        importance: AndroidImportance.MAX,
      });
    }

    const current = await Notifications.getPermissionsAsync();
    const permission = current.granted ? current : await Notifications.requestPermissionsAsync();
    if (!permission.granted) return false;

    const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId: id });
    await api("/devices", { body: { token, platform: Platform.OS === "ios" ? "ios" : "android" } });
    registeredToken = token;
    return true;
  } catch {
    return false;
  }
}

export async function unregisterFromPush(): Promise<void> {
  const token = registeredToken;
  registeredToken = null;
  if (!token) return;
  try {
    await api("/devices/unregister", { body: { token } });
  } catch {
    // Best effort. The server drops tokens that Expo reports as unregistered.
  }
}

export { Notifications };
