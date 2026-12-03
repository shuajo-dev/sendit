import { useEffect, useState } from "react";

/**
 * The wall clock, re-read about once a second while `active` and the page is
 * visible. Timers derive from it (now - moment); ticks are never counted, so
 * a hidden tab simply catches up when it is shown again.
 */
export function useNow(active: boolean, intervalMs = 1000): number {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!active) return;
    let id: ReturnType<typeof setInterval> | null = null;
    const tick = () => setNow(Date.now());
    const run = () => {
      if (id !== null) clearInterval(id);
      id = null;
      if (document.hidden) return;
      tick();
      id = setInterval(tick, intervalMs);
    };
    run();
    document.addEventListener("visibilitychange", run);
    return () => {
      document.removeEventListener("visibilitychange", run);
      if (id !== null) clearInterval(id);
    };
  }, [active, intervalMs]);

  return now;
}
