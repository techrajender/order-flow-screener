"use client";

import { useEffect } from "react";
import { createPortal } from "react-dom";
import { Button } from "@/components/ui/Primitives";
import { BRAND_ASSETS } from "@/lib/brandMark";

export default function LogoutConfirmDialog({
  open,
  pending,
  onCancel,
  onConfirm,
}: {
  open: boolean;
  pending: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !pending) onCancel();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, pending, onCancel]);

  if (!open || typeof document === "undefined") return null;

  return createPortal(
    <div
      className="logout-dialog-backdrop"
      style={{ zIndex: 90 }}
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !pending) onCancel();
      }}
    >
      <section className="logout-dialog" role="dialog" aria-modal="true" aria-labelledby="logout-dialog-title">
        <div className="logout-dialog-icon" aria-hidden>
          {/* eslint-disable-next-line @next/next/no-img-element -- static brand PNG */}
          <img src={BRAND_ASSETS.favicon} alt="" width={38} height={38} />
        </div>
        <div className="logout-dialog-copy">
          <h2 id="logout-dialog-title">Do you want to logout?</h2>
          <p>You will need to sign in again to open the terminal.</p>
          <div className="logout-dialog-actions">
            <Button onClick={onCancel} disabled={pending}>
              Cancel
            </Button>
            <Button className="is-primary" onClick={onConfirm} disabled={pending} autoFocus>
              {pending ? "Logging out…" : "Logout"}
            </Button>
          </div>
        </div>
      </section>
    </div>,
    document.body
  );
}
