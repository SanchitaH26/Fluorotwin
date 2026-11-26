import { useEffect, useRef } from "react";

import { realtime, type RealtimeEvent } from "../api/realtime";

// Subscribes a screen to live events. onConnected runs on every (re)connect,
// so the screen can refetch anything it may have missed while offline.
export function useRealtime(onEvent: (event: RealtimeEvent) => void, onConnected?: () => void): void {
  const eventRef = useRef(onEvent);
  const connectedRef = useRef(onConnected);

  useEffect(() => {
    eventRef.current = onEvent;
    connectedRef.current = onConnected;
  });

  useEffect(() => {
    const offEvent = realtime.onEvent((event) => eventRef.current(event));
    const offConnection = realtime.onConnection((connected) => {
      if (connected) connectedRef.current?.();
    });
    return () => {
      offEvent();
      offConnection();
    };
  }, []);
}
