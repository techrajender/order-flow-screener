"use client";

import { useNow } from "@/hooks/useNow";
import { formatRunningFor } from "./orderListFormat";

/** Live time since fill, or since placement while a pending order is waiting. */
export function OrderRunningTime({ since, pending }: { since: number; pending: boolean }) {
  const now = useNow(1000);
  return (
    <span className="order-list-running" title={pending ? "Time since placement." : "Time since entry."}>
      {now > 0 ? formatRunningFor(now - since) : "—"}
    </span>
  );
}
