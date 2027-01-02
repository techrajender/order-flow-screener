"use client";

import { strategyDefaultSnapshot, strategyGuide } from "@/lib/engine/strategyDetails";
import type { StrategyProfile } from "@/lib/engine/strategyProfiles";

export function StrategyDetailsPanel({ profile }: { profile: StrategyProfile }) {
  const guide = strategyGuide(profile.baseId);
  const defaults = strategyDefaultSnapshot(profile.baseId);

  return (
    <div className="sm-details">
      <section className="sm-card sm-details-wide">
        <h3>How {profile.name} works</h3>
        <p>{guide.summary}</p>
        <ol>
          {guide.steps.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
        <p className="sm-details-exit">{guide.exit}</p>
      </section>
      <section className="sm-card">
        <h3>Long setup</h3>
        <ul>
          {guide.long.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      </section>
      <section className="sm-card">
        <h3>Short setup</h3>
        <ul>
          {guide.short.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      </section>
      <section className="sm-card sm-details-wide">
        <h3>When it stays on hold</h3>
        <ul>
          {guide.skip.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      </section>
      <section className="sm-card sm-details-wide">
        <h3>Default configuration</h3>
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
      </section>
    </div>
  );
}
