"use client";

import { useState } from "react";
import { Icon } from "@/components/ui/Icons";
import type { StrategyGroup, StrategyProfile } from "@/lib/engine/strategyProfiles";
import { StrategyToggle } from "./StrategyToggle";

const GROUPS: { id: StrategyGroup; label: string }[] = [
  { id: "reversal", label: "Reversal Strategies" },
  { id: "continuation", label: "Continuation Strategies" },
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
        <strong>
          <Icon.Settings /> Strategies
        </strong>
        <span>{profiles.length} Total</span>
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
                <span>
                  {group.label} · {enabled} Enabled
                </span>
              </button>
              <StrategyToggle
                checked={rows.length > 0 && enabled === rows.length}
                onChange={(checked) => onToggleGroup(group.id, checked)}
                label={`${group.label} ${enabled === rows.length ? "on" : "off"}`}
              />
            </div>
            {open
              ? rows.map((profile) => (
                  <div key={profile.id} className={`sm-strategy ${profile.id === selectedId ? "is-selected" : ""}`}>
                    <button type="button" className="sm-strategy-select" onClick={() => onSelect(profile.id)}>
                      <span className="sm-strategy-icon" aria-hidden>
                        {profile.group === "reversal" ? <Icon.Restart /> : <Icon.ArrowUp />}
                      </span>
                      <span className="sm-strategy-name">{profile.name}</span>
                    </button>
                    <StrategyToggle
                      checked={profile.enabled}
                      onChange={() => onToggle(profile.id)}
                      label={`${profile.name} ${profile.enabled ? "enabled" : "disabled"}`}
                    />
                    <em className={profile.enabled ? "is-on" : ""}>{profile.enabled ? "Enabled" : "Disabled"}</em>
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
