"use client";

import { useState } from "react";
import { Icon } from "@/components/ui/Icons";
import PinPad from "@/components/PinPad";

/** Password or PIN input with an eye button to show or hide it. */
export function SecretField({
  kind,
  label,
  value,
  onChange,
  disabled = false,
  autoFocus = false,
}: {
  kind: "password" | "pin";
  label: string;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  autoFocus?: boolean;
}) {
  const [visible, setVisible] = useState(false);
  const name = kind === "pin" ? "PIN" : "password";

  return (
    <div className="login-field">
      <span>{label}</span>
      <div className="um-secret">
        {kind === "pin" ? (
          <PinPad value={value} onChange={onChange} masked={!visible} autoFocus={autoFocus} disabled={disabled} ariaLabel={label} />
        ) : (
          <input
            type={visible ? "text" : "password"}
            aria-label={label}
            autoComplete="new-password"
            autoFocus={autoFocus}
            required
            minLength={8}
            disabled={disabled}
            value={value}
            onChange={(event) => onChange(event.target.value)}
          />
        )}
        <button
          type="button"
          className="sm-icon-btn"
          aria-label={visible ? `Hide ${name}` : `Show ${name}`}
          aria-pressed={visible}
          onClick={() => setVisible((current) => !current)}
        >
          {visible ? <Icon.EyeOff /> : <Icon.Eye />}
        </button>
      </div>
    </div>
  );
}
