import type { TimelineResponse } from "fedivan-shared";
import { useCallback, useEffect, useRef, useState } from "react";
import { getTimeline } from "./api";

const POLL_INTERVAL_MS = 90_000;

/** Loads the timeline and keeps polling it. The last good data survives an error. */
export function useTimeline() {
  const [data, setData] = useState<TimelineResponse>();
  const [error, setError] = useState<string>();
  const latestRequest = useRef(0);

  const refresh = useCallback(async () => {
    // Only the newest request may update the state: an older one can still
    // carry the posts of an account that was just disconnected.
    const id = ++latestRequest.current;
    try {
      const timeline = await getTimeline();
      if (id !== latestRequest.current) return;
      setData(timeline);
      setError(undefined);
    } catch (failure) {
      if (id === latestRequest.current) setError((failure as Error).message);
    }
  }, []);

  useEffect(() => {
    refresh();
    const timer = setInterval(refresh, POLL_INTERVAL_MS);
    // Browsers slow down timers in background tabs, so catch up on return.
    window.addEventListener("focus", refresh);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", refresh);
    };
  }, [refresh]);

  return { data, error, refresh };
}
