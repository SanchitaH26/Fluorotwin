// Set EXPO_PUBLIC_API_URL in mobile/.env to http://<laptop-LAN-IP>:8000.
// The phone cannot reach localhost, and phone and laptop must share the same wifi.
export const API_URL = (process.env.EXPO_PUBLIC_API_URL ?? "").replace(/\/$/, "");

export const REQUEST_TIMEOUT_MS = 15000;
