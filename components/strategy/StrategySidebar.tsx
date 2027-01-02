"use client";

import { useState } from "react";
import { Icon } from "@/components/ui/Icons";
import type { StrategyExecutionMode, StrategyGroup, StrategyProfile } from "@/lib/engine/strategyProfiles";
import { StrategyTile } from "./StrategySection";
import { StrategyToggle } from "./StrategyToggle";

const EXECUTION_SHORT: Record<StrategyExecutionMode, string> = {
  signal: "Signal",
  confirm: "Confirm",
  auto: "Auto",
};

const GROUPS: { id: StrategyGroup; label: string }[] = [
  { id: "reversal", label: "Reversal" },
  { id: "continuation", label: "Continuation" },
];

export function StrategySidebar({
  profiles,
  selectedId,
  onSelect,
  onToggle,
  onToggleGroup,
  onConfigure,
}: {
  profiles: StrategyProfile[];
  selectedId: string;
  onSelect: (id: string) => void;
  onToggle: (id: string) => void;
  onToggleGroup: (group: StrategyGroup, enabled: boolean) => void;
  onConfigure: (id: string) => void;
}) {
  const [collapsed, setCollapsed] = useState<Record<StrategyGroup, boolean>>({ reversal: false, continuation: false });

  return (
    <aside className="sm-sidebar">
      <div className="sm-sidebar-head">
        <StrategyTile icon="Layers" />
        <div className="sm-text">
          <strong>Strategies</strong>
          <span className="sm-meta">
            {profiles.filter((profile) => profile.enabled).length} of {profiles.length} enabled
          </span>
        </div>
      </div>
      {GROUPS.map((group) => {
        const rows = profiles.filter((profile) => profile.group === group.id);
        const enabled = rows.filter((profile) => profile.enabled).length;
        const open = !collapsed[group.id];
        return (
          <section key={group.id} className="sm-group">
            <div className="sm-group-head">
              <button
                type="button"
                className="sm-group-toggle"
                aria-expanded={open}
                onClick={() => setCollapsed((current) => ({ ...current, [group.id]: !current[group.id] }))}
              >
                {open ? <Icon.ChevronUp /> : <Icon.Chevron />}
                <strong>{group.label}</strong>
                <span className="sm-meta">
                  {enabled} / {rows.length}
                </span>
              </button>
              <StrategyToggle
                checked={rows.length > 0 && enabled === rows.length}
                onChange={(checked) => onToggleGroup(group.id, checked)}
                label={`${group.label} strategies ${enabled === rows.length ? "on" : "off"}`}
              />
            </div>
            {open
              ? rows.map((profile) => (
                  <div key={profile.id} className={`sm-strategy ${profile.id === selectedId ? "is-selected" : ""}`}>
                    <button type="button" className="sm-strategy-select" aria-pressed={profile.id === selectedId} onClick={() => onSelect(profile.id)}>
                      <StrategyTile icon={profile.group === "reversal" ? "Restart" : "ArrowUp"} tone={profile.id === selectedId ? "accent" : undefined} />
                      <span className="sm-text">
                        <strong>{profile.name}</strong>
                        <span className="sm-meta">
                          {profile.scripts.length} {profile.scripts.length === 1 ? "script" : "scripts"} · {EXECUTION_SHORT[profile.executionMode]}
                        </span>
                      </span>
                    </button>
                    <StrategyToggle
                      checked={profile.enabled}
                      onChange={() => onToggle(profile.id)}
                      label={`${profile.name} ${profile.enabled ? "enabled" : "disabled"}`}
                    />
                    <button type="button" className="sm-icon-btn" aria-label={`Configure ${profile.name}`} onClick={() => onConfigure(profile.id)}>
                      <Icon.Settings />
                    </button>
                  </div>
                ))
              : null}
          </section>
        );
      })}
    </aside>
  );
}
