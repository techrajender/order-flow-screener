"use client";

import { useState } from "react";
import { Icon } from "@/components/ui/Icons";
import { Button } from "@/components/ui/Primitives";
import { StrategyManager } from "@/components/strategy/StrategyManager";
import { useStrategyStore } from "@/lib/store/strategyStore";

export default function StrategyMenu() {
  const [open, setOpen] = useState(false);
  const enabled = useStrategyStore((s) => s.enabled);
  const ready = useStrategyStore((s) => s.accountReady);
  const assigned = useStrategyStore((s) => s.allowedStrategies.length > 0);
  const live = useStrategyStore((s) => s.profiles.filter((profile) => profile.enabled).length);

  return (
    <>
      <Button
        className={`chip ${enabled && live ? "has-alerts" : ""}`}
        aria-disabled={!ready || !assigned}
        data-hint={!ready ? "Loading your strategy settings" : !assigned ? "No strategies assigned to you yet" : enabled && live ? `SMC strategy · ${live} on` : "SMC strategy"}
        aria-label="SMC strategy"
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => {
          if (ready && assigned) setOpen(true);
        }}
      >
        <Icon.Zap />
        <span className="hide-compact">Strategy</span>
      </Button>
      {open && ready && assigned ? <StrategyManager onClose={() => setOpen(false)} /> : null}
    </>
  );
}
