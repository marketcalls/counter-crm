import { useEffect, useState } from "react";

import { todayLocal } from "@/lib/format";

/**
 * Today's local date (YYYY-MM-DD) that rolls over by itself: it re-checks the
 * local clock every minute and whenever the window gets focus again (after
 * sleep), so due buckets move on at midnight without a reload.
 */
export function useToday(): string {
  const [today, setToday] = useState(() => todayLocal());

  useEffect(() => {
    const check = () => {
      const next = todayLocal();
      setToday((prev) => (prev === next ? prev : next));
    };
    const timer = window.setInterval(check, 60_000);
    window.addEventListener("focus", check);
    document.addEventListener("visibilitychange", check);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", check);
      document.removeEventListener("visibilitychange", check);
    };
  }, []);

  return today;
}
