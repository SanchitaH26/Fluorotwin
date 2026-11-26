import { API_URL } from "../config";

export type RealtimeEvent =
  | { type: "connected" }
  | { type: "new_case"; case_id: number }
  | { type: "case_responded"; case_id: number }
  | { type: "suggestion_ready"; case_id: number };

type EventListener = (event: RealtimeEvent) => void;
type ConnectionListener = (connected: boolean) => void;

const MAX_BACKOFF_MS = 30000;

// One socket per signed-in session. The server sends small events (type and ids only).
// Screens refetch from the REST API on events and on reconnect, so a dropped socket
// never means lost data.
class RealtimeClient {
  private socket: WebSocket | null = null;
  private token: string | null = null;
  private stopped = true;
  private attempt = 0;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly eventListeners = new Set<EventListener>();
  private readonly connectionListeners = new Set<ConnectionListener>();

  start(token: string): void {
    this.stop();
    this.token = token;
    this.stopped = false;
    this.attempt = 0;
    this.open();
  }

  stop(): void {
    this.stopped = true;
    this.token = null;
    if (this.retryTimer) clearTimeout(this.retryTimer);
    this.retryTimer = null;
    const socket = this.socket;
    this.socket = null;
    if (socket) {
      socket.onopen = null;
      socket.onmessage = null;
      socket.onclose = null;
      socket.onerror = null;
      socket.close();
    }
  }

  onEvent(listener: EventListener): () => void {
    this.eventListeners.add(listener);
    return () => {
      this.eventListeners.delete(listener);
    };
  }

  onConnection(listener: ConnectionListener): () => void {
    this.connectionListeners.add(listener);
    return () => {
      this.connectionListeners.delete(listener);
    };
  }

  private open(): void {
    if (this.stopped || !this.token || !API_URL) return;
    const wsUrl = `${API_URL.replace(/^http/, "ws")}/ws`;
    const socket = new WebSocket(wsUrl);
    this.socket = socket;

    socket.onopen = () => {
      this.attempt = 0;
      socket.send(JSON.stringify({ type: "auth", token: this.token }));
    };

    socket.onmessage = (message) => {
      let event: RealtimeEvent;
      try {
        event = JSON.parse(String(message.data)) as RealtimeEvent;
      } catch {
        return;
      }
      if (event.type === "connected") {
        this.connectionListeners.forEach((listener) => listener(true));
        return;
      }
      this.eventListeners.forEach((listener) => listener(event));
    };

    socket.onclose = () => {
      if (this.socket === socket) this.socket = null;
      this.connectionListeners.forEach((listener) => listener(false));
      this.scheduleRetry();
    };

    socket.onerror = () => {
      // onclose always follows an error, so reconnect is handled there.
    };
  }

  private scheduleRetry(): void {
    if (this.stopped) return;
    const delay = Math.min(MAX_BACKOFF_MS, 1000 * 2 ** this.attempt);
    this.attempt += 1;
    this.retryTimer = setTimeout(() => this.open(), delay);
  }
}

export const realtime = new RealtimeClient();
