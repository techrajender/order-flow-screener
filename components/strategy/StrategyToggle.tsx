"use client";

import { StrategyInfoTip } from "./StrategyInfoTip";

export function StrategyToggle({
  checked,
  onChange,
  label,
  info,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  info?: string;
}) {
  return (
    <span className="sm-toggle-wrap">
      {info ? <StrategyInfoTip text={info} label={label} /> : null}
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        className={`sm-toggle ${checked ? "is-on" : ""}`}
        onClick={() => onChange(!checked)}
      >
        <span />
      </button>
    </span>
  );
}

export function StrategySwitchRow({
  checked,
  onChange,
  label,
  info,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  info?: string;
}) {
  return (
    <div className="sm-check">
      <span>{label}</span>
      <StrategyToggle checked={checked} onChange={onChange} label={label} info={info} />
    </div>
  );
}
