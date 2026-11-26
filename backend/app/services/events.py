import asyncio
import threading
from dataclasses import dataclass, field


@dataclass(eq=False)
class Subscriber:
    loop: asyncio.AbstractEventLoop
    queue: asyncio.Queue = field(default_factory=lambda: asyncio.Queue(maxsize=100))


class EventHub:
    """Delivers small events (type + ids only) to a user's open WebSocket connections.

    publish() is called from FastAPI's threadpool, so events are handed to each
    subscriber's own event loop with call_soon_threadsafe.
    """

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._subs: dict[int, set[Subscriber]] = {}

    def subscribe(self, user_id: int, loop: asyncio.AbstractEventLoop) -> Subscriber:
        sub = Subscriber(loop=loop)
        with self._lock:
            self._subs.setdefault(user_id, set()).add(sub)
        return sub

    def unsubscribe(self, user_id: int, sub: Subscriber) -> None:
        with self._lock:
            subs = self._subs.get(user_id)
            if subs is not None:
                subs.discard(sub)
                if not subs:
                    del self._subs[user_id]

    def publish(self, user_id: int, event: dict) -> None:
        with self._lock:
            targets = list(self._subs.get(user_id, ()))
        for sub in targets:
            sub.loop.call_soon_threadsafe(_offer, sub.queue, event)


def _offer(queue: asyncio.Queue, event: dict) -> None:
    try:
        queue.put_nowait(event)
    except asyncio.QueueFull:
        # A slow client misses an event. The app refetches on reconnect, so nothing is lost for good.
        pass


hub = EventHub()
