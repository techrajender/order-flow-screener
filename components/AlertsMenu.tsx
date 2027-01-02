"use client";

import React, { useEffect, useState } from "react";
import { useAlertStore } from "@/lib/store/alertStore";
import { notificationState, requestNotifications, unlockAudio, type NotificationState } from "@/lib/alerts/delivery";
import type { AlertRuleId, AlertSettings } from "@/lib/engine/alerts";
import { AlertCard } from "@/components/AlertCard";
import PriceAlertsMenu from "@/components/PriceAlertsMenu";
import { Icon } from "@/components/ui/Icons";
import { Menu, MenuCheckbox, MenuSection, Segmented } from "@/components/ui/Primitives";
import { useSessionStore } from "@/lib/session/SessionContext";
import { useChartOrderStore } from "@/lib/store/chartOrderStore";

type AlertsTab = "rules" | "price" | "delivery" | "recent";

const ALERT_TABS: { id: AlertsTab; label: string }[] = [
  { id: "rules", label: "Rules" },
  { id: "price", label: "Price" },
  { id: "delivery", label: "Delivery" },
  { id: "recent", label: "Recent" },
];

const RULES: { id: Exclude<AlertRuleId, "priceLevel">; label: string; hint: string; perpOnly?: boolean }[] = [
  { id: "vwapCross", label: "VWAP cross", hint: "Price crosses the session VWAP" },
  { id: "valueAreaCross", label: "Value area edge", hint: "Price crosses VAH or VAL" },
  { id: "volumeZ", label: "Volume spike", hint: "5-second volume z-score above threshold" },
  { id: "stackedImbalance", label: "Stacked imbalance", hint: "New stack in the live candle (Indicators ratio)" },
  { id: "blockPrint", label: "Block print", hint: "A print far above the average print" },
  { id: "cvdDivergence", label: "CVD divergence", hint: "1-minute CVD and price move apart" },
  { id: "liquidation", label: "Large liquidation", hint: "A forced close above a notional size", perpOnly: true },
  { id: "absorption", label: "Absorption", hint: "Heavy aggressive volume at a price that held" },
  { id: "iceberg", label: "Iceberg", hint: "A level that kept refilling after trading through its size" },
];

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="menu-row menu-row-indent">
      <span>{label}</span>
      {children}
    </div>
  );
}

function CustomNumber({
  value,
  onChange,
  min,
  max,
  step,
  ariaLabel,
  suffix,
}: {
  value: number;
  onChange: (value: number) => void;
  min: number;
  max: number;
  step: number;
  ariaLabel: string;
  suffix?: string;
}) {
  return (
    <label className="alerts-custom">
      <input
        type="number"
        min={min}
        max={max}
        step={step}
        value={value}
        aria-label={ariaLabel}
        onChange={(event) => {
          const next = Number(event.target.value);
          if (Number.isFinite(next)) onChange(next);
        }}
      />
      {suffix ? <span>{suffix}</span> : null}
    </label>
  );
}

export default function AlertsMenu() {
  const unread = useAlertStore((s) => s.unread);
  const enabled = useAlertStore((s) => Object.values(s.settings.rules).filter(Boolean).length);
  const watching = useChartOrderStore((s) => s.priceAlerts.filter((alert) => alert.enabled !== false && !alert.triggeredAt).length);
  const live = enabled + watching;
  return (
    <Menu
      hint={unread > 0 ? `Alerts · ${unread} new` : "Alerts"}
      buttonClassName={live ? "has-alerts" : ""}
      label={
        <>
          {live ? <Icon.BellRing /> : <Icon.Bell />}
          <span className="hide-compact">Alerts</span>
          {unread > 0 && <span className="chip-count">{unread > 99 ? "99+" : unread}</span>}
        </>
      }
    >
      <AlertsMenuBody />
    </Menu>
  );
}

function AlertsMenuBody() {
  const settings = useAlertStore((s) => s.settings);
  const log = useAlertStore((s) => s.log);
  const setRule = useAlertStore((s) => s.setRule);
  const setSetting = useAlertStore((s) => s.setSetting);
  const markRead = useAlertStore((s) => s.markRead);
  const clear = useAlertStore((s) => s.clear);
  const marketType = useSessionStore((s) => s.marketType);
  const priceCount = useChartOrderStore((s) => s.priceAlerts.length);
  const [permission, setPermission] = useState<NotificationState>("default");
  const [tab, setTab] = useState<AlertsTab>("rules");

  // Opening the menu reads the log; reading permission here avoids SSR mismatch.
  useEffect(() => {
    markRead();
    const id = setTimeout(() => setPermission(notificationState()), 0);
    return () => clearTimeout(id);
  }, [markRead, log.length]);

  const toggleRule = (id: Exclude<AlertRuleId, "priceLevel">, on: boolean) => {
    setRule(id, on);
    if (on && settings.sound) unlockAudio();
  };

  const moveTab = (from: AlertsTab, dir: -1 | 1) => {
    const i = ALERT_TABS.findIndex((item) => item.id === from);
    const next = ALERT_TABS[(i + dir + ALERT_TABS.length) % ALERT_TABS.length];
    setTab(next.id);
  };

  const setNumber = <K extends Exclude<keyof AlertSettings, "rules">>(key: K, value: AlertSettings[K]) => {
    setSetting(key, value);
  };

  return (
    <div className="alerts-menu">
      <div className="alerts-tabs" role="tablist" aria-label="Alerts">
        {ALERT_TABS.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            id={`alerts-tab-${item.id}`}
            aria-selected={tab === item.id}
            aria-controls={`alerts-panel-${item.id}`}
            tabIndex={tab === item.id ? 0 : -1}
            className={tab === item.id ? "is-active" : ""}
            onClick={() => setTab(item.id)}
            onKeyDown={(e) => {
              if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
                e.preventDefault();
                moveTab(item.id, e.key === "ArrowRight" ? 1 : -1);
              }
            }}
          >
            {item.label}
            {item.id === "price" && priceCount > 0 && <span className="alerts-tab-count">{priceCount > 99 ? "99+" : priceCount}</span>}
            {item.id === "recent" && log.length > 0 && <span className="alerts-tab-count">{log.length > 99 ? "99+" : log.length}</span>}
          </button>
        ))}
      </div>

      {tab === "rules" && (
        <div role="tabpanel" id="alerts-panel-rules" aria-labelledby="alerts-tab-rules">
          <MenuSection title="Rules">
            {RULES.filter((r) => !r.perpOnly || marketType === "perpetual").map((rule) => (
              <React.Fragment key={rule.id}>
                <MenuCheckbox checked={settings.rules[rule.id]} onChange={(v) => toggleRule(rule.id, v)} label={rule.label} hint={rule.hint} />
                {rule.id === "vwapCross" && settings.rules.vwapCross && (
                  <Row label="Cross">
                    <Segmented
                      size="xs"
                      value={settings.vwapCrossSide}
                      onChange={(v) => setNumber("vwapCrossSide", v)}
                      options={[
                        { value: "both", label: "Both" },
                        { value: "above", label: "Above" },
                        { value: "below", label: "Below" },
                      ]}
                      ariaLabel="VWAP cross direction"
                    />
                  </Row>
                )}
                {rule.id === "valueAreaCross" && settings.rules.valueAreaCross && (
                  <Row label="Edge">
                    <Segmented
                      size="xs"
                      value={settings.valueAreaSide}
                      onChange={(v) => setNumber("valueAreaSide", v)}
                      options={[
                        { value: "both", label: "Both" },
                        { value: "vah", label: "VAH" },
                        { value: "val", label: "VAL" },
                      ]}
                      ariaLabel="Value area edge"
                    />
                  </Row>
                )}
                {rule.id === "volumeZ" && settings.rules.volumeZ && (
                  <>
                    <Row label="Threshold">
                      <Segmented size="xs" value={settings.volumeZThreshold} onChange={(v) => setNumber("volumeZThreshold", v)} options={[2, 3, 4].map((n) => ({ value: n, label: `${n}σ` }))} ariaLabel="Volume z threshold" />
                    </Row>
                    <Row label="Custom">
                      <CustomNumber value={settings.volumeZThreshold} onChange={(v) => setNumber("volumeZThreshold", v)} min={0.5} max={20} step={0.1} ariaLabel="Custom volume z threshold" suffix="σ" />
                    </Row>
                  </>
                )}
                {rule.id === "stackedImbalance" && settings.rules.stackedImbalance && (
                  <>
                    <Row label="Min levels">
                      <Segmented size="xs" value={settings.stackedMinLevels} onChange={(v) => setNumber("stackedMinLevels", v)} options={[2, 3, 4, 5].map((n) => ({ value: n, label: String(n) }))} ariaLabel="Minimum stacked levels" />
                    </Row>
                    <Row label="Custom">
                      <CustomNumber value={settings.stackedMinLevels} onChange={(v) => setNumber("stackedMinLevels", Math.round(v))} min={2} max={12} step={1} ariaLabel="Custom stacked levels" />
                    </Row>
                  </>
                )}
                {rule.id === "blockPrint" && settings.rules.blockPrint && (
                  <>
                    <Row label="Size vs average">
                      <Segmented size="xs" value={settings.blockPrintRatio} onChange={(v) => setNumber("blockPrintRatio", v)} options={[10, 20, 50, 100].map((n) => ({ value: n, label: `${n}×` }))} ariaLabel="Block print size" />
                    </Row>
                    <Row label="Custom">
                      <CustomNumber value={settings.blockPrintRatio} onChange={(v) => setNumber("blockPrintRatio", v)} min={2} max={500} step={1} ariaLabel="Custom block print ratio" suffix="×" />
                    </Row>
                  </>
                )}
                {rule.id === "cvdDivergence" && settings.rules.cvdDivergence && (
                  <>
                    <Row label="Window">
                      <Segmented size="xs" value={settings.cvdWindowSec} onChange={(v) => setNumber("cvdWindowSec", v)} options={[30, 60, 120].map((n) => ({ value: n, label: `${n}s` }))} ariaLabel="CVD divergence window" />
                    </Row>
                    <Row label="Min ticks">
                      <CustomNumber value={settings.cvdMinTicks} onChange={(v) => setNumber("cvdMinTicks", Math.round(v))} min={1} max={50} step={1} ariaLabel="CVD minimum ticks" />
                    </Row>
                    <Row label="CVD share">
                      <CustomNumber value={settings.cvdMinShare} onChange={(v) => setNumber("cvdMinShare", v)} min={0.01} max={1} step={0.01} ariaLabel="CVD minimum volume share" />
                    </Row>
                  </>
                )}
                {rule.id === "liquidation" && settings.rules.liquidation && (
                  <>
                    <Row label="Minimum">
                      <Segmented
                        size="xs"
                        value={settings.liquidationNotional}
                        onChange={(v) => setNumber("liquidationNotional", v)}
                        options={[{ value: 100_000, label: "$100K" }, { value: 250_000, label: "$250K" }, { value: 1_000_000, label: "$1M" }]}
                        ariaLabel="Minimum liquidation notional"
                      />
                    </Row>
                    <Row label="Custom">
                      <CustomNumber value={settings.liquidationNotional} onChange={(v) => setNumber("liquidationNotional", v)} min={1000} max={1_000_000_000} step={1000} ariaLabel="Custom liquidation notional" suffix="$" />
                    </Row>
                  </>
                )}
                {rule.id === "absorption" && settings.rules.absorption && (
                  <>
                    <Row label="Min ratio">
                      <Segmented size="xs" value={settings.absorptionMinRatio} onChange={(v) => setNumber("absorptionMinRatio", v)} options={[1, 2, 3].map((n) => ({ value: n, label: `${n}×` }))} ariaLabel="Absorption minimum ratio" />
                    </Row>
                    <Row label="Custom">
                      <CustomNumber value={settings.absorptionMinRatio} onChange={(v) => setNumber("absorptionMinRatio", v)} min={0.2} max={20} step={0.1} ariaLabel="Custom absorption ratio" suffix="×" />
                    </Row>
                  </>
                )}
                {rule.id === "iceberg" && settings.rules.iceberg && (
                  <>
                    <Row label="Min ratio">
                      <Segmented size="xs" value={settings.icebergMinRatio} onChange={(v) => setNumber("icebergMinRatio", v)} options={[1.5, 2, 3, 5].map((n) => ({ value: n, label: `${n}×` }))} ariaLabel="Iceberg minimum ratio" />
                    </Row>
                    <Row label="Custom">
                      <CustomNumber value={settings.icebergMinRatio} onChange={(v) => setNumber("icebergMinRatio", v)} min={0.5} max={20} step={0.1} ariaLabel="Custom iceberg ratio" suffix="×" />
                    </Row>
                  </>
                )}
              </React.Fragment>
            ))}
            <Row label="Repeat cooldown">
              <Segmented size="xs" value={settings.cooldownSec} onChange={(v) => setNumber("cooldownSec", v)} options={[10, 30, 60, 300].map((n) => ({ value: n, label: n < 60 ? `${n}s` : `${n / 60}m` }))} ariaLabel="Cooldown between repeats of the same alert" />
            </Row>
            <Row label="Custom">
              <CustomNumber value={settings.cooldownSec} onChange={(v) => setNumber("cooldownSec", Math.round(v))} min={1} max={3600} step={1} ariaLabel="Custom cooldown seconds" suffix="s" />
            </Row>
          </MenuSection>
        </div>
      )}

      {tab === "price" && (
        <div role="tabpanel" id="alerts-panel-price" aria-labelledby="alerts-tab-price">
          <MenuSection title="Price alerts">
            <PriceAlertsMenu />
          </MenuSection>
        </div>
      )}

      {tab === "delivery" && (
        <div role="tabpanel" id="alerts-panel-delivery" aria-labelledby="alerts-tab-delivery">
          <MenuSection title="Delivery">
            <MenuCheckbox
              checked={settings.sound}
              onChange={(v) => {
                setSetting("sound", v);
                if (v) unlockAudio();
              }}
              label="Sound"
              hint="Short chime; pitch rises for buy-side alerts"
            />
            <MenuCheckbox
              checked={settings.notifications && permission === "granted"}
              onChange={async (v) => {
                if (!v) return setSetting("notifications", false);
                const state = await requestNotifications();
                setPermission(state);
                setSetting("notifications", state === "granted");
              }}
              label="Browser notifications"
              hint={
                permission === "denied"
                  ? "Blocked — allow notifications for this site in the browser"
                  : permission === "unsupported"
                    ? "Not supported in this browser"
                    : "When the terminal isn't focused; keeps the feed running in a hidden tab"
              }
            />
          </MenuSection>
        </div>
      )}

      {tab === "recent" && (
        <div role="tabpanel" id="alerts-panel-recent" aria-labelledby="alerts-tab-recent">
          <MenuSection title="Recent">
            {log.length === 0 ? (
              <div className="menu-empty">No alerts yet.</div>
            ) : (
              <div className="alert-log">
                {log.slice(0, 12).map((a) => (
                  <AlertCard key={a.id} alert={a} variant="log" />
                ))}
              </div>
            )}
          </MenuSection>
          {log.length > 0 && (
            <div className="menu-footer">
              <button type="button" className="ui-button chip" onClick={clear}>Clear log</button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
