"use client";

export default function PaperExchangeCard({ active }: { active: boolean }) {
  return (
    <article className={`exchange-card paper-exchange ${active ? "has-default" : ""}`}>
      <div className="exchange-card-head">
        <div className="exchange-mark" aria-hidden="true">
          P
        </div>
        <div className="exchange-card-copy">
          <div className="exchange-card-title">
            <strong>Paper</strong>
            <em className="is-live">Local</em>
            {active && <em>Default</em>}
          </div>
          <span className="exchange-card-meta">Trades stay on this terminal. No exchange call is sent.</span>
        </div>
      </div>
    </article>
  );
}
