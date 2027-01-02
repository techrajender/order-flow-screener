"use client";

import { strategyDefaultSnapshot, strategyGuide } from "@/lib/engine/strategyDetails";
import type { StrategyProfile } from "@/lib/engine/strategyProfiles";
import { StrategyChartSketch } from "./StrategyChartSketch";
import { StrategySection } from "./StrategySection";

export function StrategyDetailsPanel({ profile }: { profile: StrategyProfile }) {
  const guide = strategyGuide(profile.baseId);
  const defaults = strategyDefaultSnapshot(profile.baseId);

  return (
    <div className="sm-details">
      <StrategySection icon="Info" title={`How ${profile.name} works`} meta="Entry logic, step by step" wide>
        <div className="sm-guide">
          <div>
            <p>{guide.summary}</p>
            <ol>
              {guide.steps.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
            <p className="sm-details-exit">{guide.exit}</p>
          </div>
          <StrategyChartSketch title={profile.name} />
        </div>
      </StrategySection>
      <StrategySection icon="ArrowUp" tone="buy" title="Long setup" meta="Needed to buy">
        <ul>
          {guide.long.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      </StrategySection>
      <StrategySection icon="ArrowDown" tone="sell" title="Short setup" meta="Needed to sell">
        <ul>
          {guide.short.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      </StrategySection>
      <StrategySection icon="Pause" title="When it stays on hold" meta="No trade is opened" className="sm-hold">
        <ul>
          {guide.skip.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      </StrategySection>
      <StrategySection icon="Sliders" title="Default configuration" meta="Values that Reset restores" wide>
        <p>Catalog defaults for {profile.name}. Reset restores these values. Setup, Filters, and Scripts & Risk change the live draft.</p>
        <dl className="sm-defaults">
          {defaults.rows.map((row) => (
            <div key={row.label} className="sm-default">
              <dt>{row.label}</dt>
              <dd>{row.value}</dd>
            </div>
          ))}
        </dl>
        <div className="sm-details-groups">
          <div>
            <h4>Conditions on</h4>
            <div className="sm-details-chips">
              {defaults.conditions.map((item) => (
                <span key={item}>{item}</span>
              ))}
            </div>
          </div>
          <div>
            <h4>Sessions on</h4>
            <div className="sm-details-chips">
              {defaults.sessions.map((item) => (
                <span key={item}>{item}</span>
              ))}
            </div>
          </div>
          <div>
            <h4>Confluence scores</h4>
            <div className="sm-details-chips">
              {defaults.confluence.map((item) => (
                <span key={item}>{item}</span>
              ))}
            </div>
          </div>
        </div>
      </StrategySection>
    </div>
  );
}
