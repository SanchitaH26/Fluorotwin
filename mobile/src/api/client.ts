import { API_URL, REQUEST_TIMEOUT_MS } from "../config";

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export class NetworkError extends Error {}

let sessionToken: string | null = null;

export function setSessionToken(token: string | null) {
  sessionToken = token;
}

export function authHeaders(): Record<string, string> {
  return sessionToken ? { Authorization: `Bearer ${sessionToken}` } : {};
}

// React Native's FormData accepts a file object with a uri, not a Blob.
export type UploadFile = { uri: string; name: string; type: string };

type RequestOptions = {
  method?: "GET" | "POST";
  body?: unknown;
  form?: FormData;
  timeoutMs?: number;
};

function messageFrom(data: unknown, status: number): string {
  const detail = (data as { detail?: unknown } | null)?.detail;
  if (typeof detail === "string") return detail;
  if (Array.isArray(detail) && detail.length > 0) {
    const first = detail[0] as { msg?: string };
    if (first.msg) return first.msg.replace(/^Value error, /, "");
  }
  return `Request failed (${status})`;
}

export async function api<T>(path: string, options: RequestOptions = {}): Promise<T> {
  if (!API_URL) {
    throw new NetworkError("App is not configured with a server address. Set EXPO_PUBLIC_API_URL in mobile/.env.");
  }

  const headers: Record<string, string> = { Accept: "application/json", ...authHeaders() };
  let body: BodyInit | undefined;
  if (options.form) {
    body = options.form;
  } else if (options.body !== undefined) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(options.body);
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? REQUEST_TIMEOUT_MS);
  let response: Response;
  try {
    response = await fetch(`${API_URL}${path}`, {
      method: options.method ?? (body ? "POST" : "GET"),
      headers,
      body,
      signal: controller.signal,
    });
  } catch {
    throw new NetworkError(
      controller.signal.aborted
        ? "The upload took too long. Check the Wi-Fi connection and try again."
        : "Cannot reach the server. Check the wifi connection and try again.",
    );
  } finally {
    clearTimeout(timer);
  }

  const data = await response.json().catch(() => null);
  if (!response.ok) {
    throw new ApiError(response.status, messageFrom(data, response.status));
  }
  return data as T;
}

// Multipart uploads use XMLHttpRequest. fetch() failed to send the photo on Android.
export function uploadForm<T>(path: string, form: FormData, timeoutMs: number): Promise<T> {
  if (!API_URL) {
    return Promise.reject(new NetworkError("App is not configured with a server address. Set EXPO_PUBLIC_API_URL in mobile/.env."));
  }

  return new Promise<T>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `${API_URL}${path}`);
    xhr.setRequestHeader("Accept", "application/json");
    const headers = authHeaders();
    if (headers.Authorization) xhr.setRequestHeader("Authorization", headers.Authorization);
    xhr.timeout = timeoutMs;

    xhr.onload = () => {
      let data: unknown = null;
      try {
        data = JSON.parse(xhr.responseText);
      } catch {
        data = null;
      }
      if (xhr.status >= 200 && xhr.status < 300) resolve(data as T);
      else reject(new ApiError(xhr.status, messageFrom(data, xhr.status)));
    };
    xhr.onerror = () => reject(new NetworkError("Cannot reach the server. Check the wifi connection and try again."));
    xhr.ontimeout = () => reject(new NetworkError("The upload took too long. Check the Wi-Fi connection and try again."));

    xhr.send(form);
  });
}
