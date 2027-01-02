"use client";

import { useState } from "react";
import { createPortal } from "react-dom";
import { Icon } from "@/components/ui/Icons";

export function StrategyInfoTip({ text, label }: { text: string; label: string }) {
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);

  const show = (target: HTMLElement) => {
    const box = target.getBoundingClientRect();
    setPos({ x: box.left + box.width / 2, y: box.top });
  };

  return (
    <>
      <button
        type="button"
        className="sm-info"
        aria-label={`${label} info`}
        onMouseEnter={(event) => show(event.currentTarget)}
        onMouseLeave={() => setPos(null)}
        onFocus={(event) => show(event.currentTarget)}
        onBlur={() => setPos(null)}
      >
        <Icon.Info />
      </button>
      {pos
        ? createPortal(
            <span className="sm-info-tip" role="tooltip" style={{ left: pos.x, top: pos.y }}>
              {text}
            </span>,
            document.body
          )
        : null}
    </>
  );
}
