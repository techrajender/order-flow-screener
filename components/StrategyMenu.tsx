"use client";

import { useState } from "react";
import { Icon } from "@/components/ui/Icons";
import { Button } from "@/components/ui/Primitives";
import { StrategyManager } from "@/components/strategy/StrategyManager";
import { useStrategyStore } from "@/lib/store/strategyStore";

export default function StrategyMenu() {
  const [open, setOpen] = useState(false);
  const enabled = useStrategyStore((s) => s.enabled);
  const live = useStrategyStore((s) => s.profiles.filter((profile) => profile.enabled).length);

  return (
    <>
      <Button
        className={`chip ${enabled && live ? "has-alerts" : ""}`}
        data-hint={enabled && live ? `SMC strategy · ${live} on` : "SMC strategy"}
        aria-label="SMC strategy"
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        <Icon.Zap />
        <span className="hide-compact">Strategy</span>
      </Button>
      {open ? <StrategyManager onClose={() => setOpen(false)} /> : null}
    </>
  );
}
