"use client";

import React, { useEffect, useLayoutEffect, useRef, useState } from "react";

export type TooltipTone = "buy" | "sell" | "warn" | "muted";

export interface TooltipStep {
  label: string;
  text: string;
  tone?: TooltipTone;
}

export interface TooltipPairItem {
  title: string;
  during: string;
  after: string;
  tone: "buy" | "sell";
}

export interface TooltipInsight {
  heading?: string;
  summary?: string;
  steps?: TooltipStep[];
  bothSides?: readonly [TooltipPairItem, TooltipPairItem];
  footnote?: string;
}

export interface TooltipOptions {
  width?: number;
  insight?: TooltipInsight;
}

export interface TooltipState {
  visible: boolean;
  x: number;
  y: number;
  title: string;
  lines: string[];
  width?: number;
  insight?: TooltipInsight;
}

let tooltipListener: ((state: TooltipState) => void) | null = null;

export function showTooltip(title: string, content: string, e: React.MouseEvent | MouseEvent, options?: TooltipOptions) {
  tooltipListener?.({
    visible: true,
    x: (e as MouseEvent).clientX,
    y: (e as MouseEvent).clientY,
    title,
    lines: content.split("\n"),
    width: options?.width,
    insight: options?.insight,
  });
}

export function hideTooltip() {
  tooltipListener?.({ visible: false, x: 0, y: 0, title: "", lines: [] });
}

const DEFAULT_WIDTH = 272;

export default function GlobalTooltip() {
  const [state, setState] = useState<TooltipState>({ visible: false, x: 0, y: 0, title: "", lines: [] });
  const ref = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState(140);

  useEffect(() => {
    tooltipListener = setState;
    return () => {
      if (tooltipListener === setState) tooltipListener = null;
    };
  }, []);

  useLayoutEffect(() => {
    if (!state.visible || !ref.current) return;
    const nextHeight = ref.current.offsetHeight;
    setHeight((prev) => (prev === nextHeight ? prev : nextHeight));
  }, [state]);

  if (!state.visible) return null;

  const margin = 12;
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const width = Math.max(220, Math.min(state.width ?? DEFAULT_WIDTH, vw - margin * 2));
  let left = state.x + 16;
  let top = state.y + 16;
  if (left + width > vw - margin) left = Math.max(margin, state.x - width - 12);
  if (top + height > vh - margin) top = Math.max(margin, state.y - height - 12);

  const explanationIndex = state.lines.findIndex((line) => line.startsWith("What this means"));
  const dataLines = explanationIndex >= 0 ? state.lines.slice(0, explanationIndex) : state.lines;
  const explanation =
    explanationIndex >= 0
      ? state.lines
          .slice(explanationIndex)
          .map((line, i) => (i === 0 ? line.replace(/^What this means:\s*/, "") : line))
          .filter((line) => line.trim())
          .join("\n")
      : null;
  const insight = state.insight;

  return (
    <div ref={ref} className="tooltip" style={{ left, top, width }} role="tooltip">
      <div className="tooltip-title">{state.title}</div>
      <div className="tooltip-rows">
        {dataLines.map((line, i) => {
          if (!line.trim()) return <div key={i} className="tooltip-gap" />;
          const colon = line.indexOf(":");
          if (colon > 0) {
            return (
              <div key={i} className="tooltip-row">
                <span>{line.slice(0, colon)}</span>
                <strong>{line.slice(colon + 1).trim()}</strong>
              </div>
            );
          }
          return <div key={i} className="tooltip-note">{line}</div>;
        })}
      </div>
      {insight && (
        <div className="tooltip-insight">
          {insight.heading && <div className="tooltip-insight-heading">{insight.heading}</div>}
          {insight.summary && <div className="tooltip-insight-summary">{insight.summary}</div>}
          {insight.steps && insight.steps.length > 0 && (
            <div className="tooltip-steps">
              {insight.steps.map((step, i) => (
                <div key={i} className="tooltip-step">
                  <span className={`tooltip-step-label ${step.tone ? `is-${step.tone}` : ""}`}>{step.label}</span>
                  <span className="tooltip-step-text">{step.text}</span>
                </div>
              ))}
            </div>
          )}
          {insight.bothSides && (
            <div className="tooltip-pair">
              {insight.bothSides.map((item) => (
                <div key={item.title} className={`tooltip-pair-card is-${item.tone}`}>
                  <div className="tooltip-pair-title">{item.title}</div>
                  <div className="tooltip-pair-line">
                    <b>During:</b> {item.during}
                  </div>
                  <div className="tooltip-pair-line">
                    <b>After:</b> {item.after}
                  </div>
                </div>
              ))}
            </div>
          )}
          {insight.footnote && <div className="tooltip-footnote">{insight.footnote}</div>}
        </div>
      )}
      {explanation && <div className="tooltip-explain">{explanation}</div>}
    </div>
  );
}
