"use client";

import {
  forwardRef,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type CSSProperties,
  type HTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
} from "react";
import { createPortal } from "react-dom";
import { Icon } from "@/components/ui/Icons";
import { useFitDensity } from "@/hooks/useFitDensity";
import { useUIStore } from "@/lib/store/uiStore";

export const Button = forwardRef<HTMLButtonElement, ButtonHTMLAttributes<HTMLButtonElement> & { "data-hint"?: string }>(
  function Button({ className = "", ...props }, ref) {
    return <button ref={ref} type="button" className={`ui-button ${className}`} {...props} />;
  }
);

export function Badge({ className = "", ...props }: HTMLAttributes<HTMLSpanElement>) {
  return <span className={`ui-badge ${className}`} {...props} />;
}

export function Select({ className = "", ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
  return <select className={`ui-select ${className}`} {...props} />;
}

// ─── Segmented control ───────────────────────────────────────────
export function Segmented<T extends string | number>({
  value,
  options,
  onChange,
  size = "sm",
  ariaLabel,
  accent = false,
}: {
  value: T;
  options: readonly { value: T; label: ReactNode; title?: string; disabled?: boolean }[];
  onChange: (value: T) => void;
  size?: "xs" | "sm" | "md";
  ariaLabel?: string;
  accent?: boolean;
}) {
  return (
    <div className={`segmented segmented-${size} ${accent ? "segmented-accent" : ""}`} role="radiogroup" aria-label={ariaLabel}>
      {options.map((option) => (
        <button
          key={String(option.value)}
          type="button"
          role="radio"
          aria-checked={value === option.value}
          title={option.title}
          // aria-disabled (not disabled) so the title still explains why.
          aria-disabled={option.disabled || undefined}
          className={`${value === option.value ? "is-active" : ""}${option.disabled ? " is-disabled" : ""}`}
          onClick={() => { if (!option.disabled) onChange(option.value); }}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

/** Toolbar label that gives way to its icon when a `singleRow` panel header runs out of room. */
export function FitLabel({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <span className="view-switch-label">
      {icon}
      <span className="fit-label">{children}</span>
    </span>
  );
}

// Steps in globals.css: tool labels, unselected options, all labels, title, then sideways scroll.
const HEADER_FIT_LEVELS = 5;

// ─── Panel shell ─────────────────────────────────────────────────
export function Panel({
  title,
  subtitle,
  value,
  icon,
  actions,
  footer,
  children,
  className = "",
  bodyClassName = "",
  panelId,
  singleRow = false,
}: {
  title: string;
  subtitle?: ReactNode;
  value?: ReactNode;
  icon?: ReactNode;
  actions?: ReactNode;
  footer?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
  /** Stable id for maximize. Defaults to the panel title. */
  panelId?: string;
  /** Keep the title and actions on one row, swapping labels for icons as space runs out. */
  singleRow?: boolean;
}) {
  const { ref: headerRef } = useFitDensity<HTMLElement>(HEADER_FIT_LEVELS);
  const id = panelId ?? title;
  const maximized = useUIStore((s) => s.maximizedPanel === id);
  const setMaximizedPanel = useUIStore((s) => s.setMaximizedPanel);

  useEffect(() => {
    if (!maximized) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMaximizedPanel(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [maximized, setMaximizedPanel]);

  return (
    <section className={`panel ${className}${maximized ? " is-maximized" : ""}`} aria-label={title}>
      <header ref={singleRow ? headerRef : undefined} className={`panel-header ${singleRow ? "is-single-row" : ""}`}>
        <div className="panel-heading">
          {icon && <span className="panel-icon">{icon}</span>}
          <div className="panel-titles">
            <h2 className="panel-title">
              {title}
              {value !== undefined && <span className="panel-value">{value}</span>}
            </h2>
            {subtitle && <span className="panel-subtitle">{subtitle}</span>}
          </div>
        </div>
        <div className="panel-actions">
          {actions}
          <Button
            className={`chip panel-maximize ${maximized ? "is-active" : ""}`}
            aria-pressed={maximized}
            aria-label={maximized ? `Restore ${title}` : `Maximize ${title}`}
            title={maximized ? "Restore panel (Esc)" : "Maximize panel"}
            onClick={() => setMaximizedPanel(maximized ? null : id)}
          >
            {maximized ? <Icon.Minimize /> : <Icon.Maximize />}
          </Button>
        </div>
      </header>
      <div className={`panel-body ${bodyClassName}`}>{children}</div>
      {footer && <footer className="panel-footer">{footer}</footer>}
    </section>
  );
}

// ─── Stat chip ───────────────────────────────────────────────────
export function Stat({
  label,
  value,
  sub,
  tone,
  title,
  className = "",
}: {
  label: string;
  value: ReactNode;
  sub?: ReactNode;
  tone?: "buy" | "sell" | "warn" | "accent" | "muted" | "vwap" | "poc";
  title?: string;
  className?: string;
}) {
  return (
    <div className={`stat ${className}`} title={title}>
      <span className="stat-label">{label}</span>
      <span className={`stat-value ${tone ? `tone-${tone}` : ""}`}>{value}</span>
      {sub !== undefined && <span className="stat-sub">{sub}</span>}
    </div>
  );
}

// ─── Popover menu ────────────────────────────────────────────────
// The popover renders in a portal on <body> with fixed positioning, so a
// panel's overflow can't clip it. It sits under its button, flips above
// when there's more room there, and scrolls within the viewport.
const MENU_GAP = 8;
const VIEWPORT_MARGIN = 12;

export function Menu({
  label,
  children,
  align = "right",
  buttonClassName = "",
  hint,
}: {
  label: ReactNode;
  children: ReactNode;
  align?: "left" | "right";
  buttonClassName?: string;
  /** Short name shown on hover (for icon-only buttons). */
  hint?: string;
}) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<CSSProperties | null>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);

  const place = useCallback(() => {
    const button = buttonRef.current;
    if (!button) return;
    const r = button.getBoundingClientRect();
    const below = window.innerHeight - r.bottom - MENU_GAP - VIEWPORT_MARGIN;
    const above = r.top - MENU_GAP - VIEWPORT_MARGIN;
    const natural = popoverRef.current?.scrollHeight ?? 0;
    const flip = natural > below && above > below;
    const horizontal: CSSProperties =
      align === "right"
        ? { right: Math.max(VIEWPORT_MARGIN, window.innerWidth - r.right) }
        : { left: Math.max(VIEWPORT_MARGIN, r.left) };
    setPos({
      position: "fixed",
      ...horizontal,
      ...(flip ? { bottom: window.innerHeight - r.top + MENU_GAP } : { top: r.bottom + MENU_GAP }),
      maxHeight: Math.max(160, flip ? above : below),
      maxWidth: `calc(100vw - ${VIEWPORT_MARGIN * 2}px)`,
    });
  }, [align]);

  useLayoutEffect(() => {
    if (open) place();
  }, [open, place]);

  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent) => {
      const target = event.target as Node;
      if (buttonRef.current?.contains(target) || popoverRef.current?.contains(target)) return;
      setOpen(false);
    };
    const escape = (event: KeyboardEvent) => event.key === "Escape" && setOpen(false);
    // Re-place on resize, and when anything outside the popover scrolls.
    const reflow = (event: Event) => {
      if (event.type === "scroll" && popoverRef.current?.contains(event.target as Node)) return;
      place();
    };
    window.addEventListener("mousedown", close);
    window.addEventListener("keydown", escape);
    window.addEventListener("resize", reflow);
    window.addEventListener("scroll", reflow, true);
    return () => {
      window.removeEventListener("mousedown", close);
      window.removeEventListener("keydown", escape);
      window.removeEventListener("resize", reflow);
      window.removeEventListener("scroll", reflow, true);
    };
  }, [open, place]);

  return (
    <div className="menu">
      <Button
        ref={buttonRef}
        className={`${buttonClassName} ${open ? "is-active" : ""}`}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={hint}
        data-hint={open ? undefined : hint}
        onClick={() => setOpen((value) => !value)}
      >
        {label}
      </Button>
      {open &&
        createPortal(
          <div
            ref={popoverRef}
            className={`menu-popover menu-${align} is-portal`}
            role="menu"
            style={pos ?? { position: "fixed", visibility: "hidden" }}
          >
            {children}
          </div>,
          document.body
        )}
    </div>
  );
}

export interface InfoTipTableRow {
  scenario: string;
  tone?: "buy" | "sell";
  footprint: string;
  direction: string;
}

export interface InfoTipContent {
  title: string;
  summary: string;
  strategy?: string;
  steps?: { heading: string; bullets: string[] }[];
  table?: InfoTipTableRow[];
  note?: string;
}

/** Compact `(i)` icon button showing setting meaning & trading strategy in a viewport-safe portal popover. */
export function InfoTip({ info }: { info: InfoTipContent }) {
  const [open, setOpen] = useState(false);
  const [pinned, setPinned] = useState(false);
  const btnRef = useRef<HTMLButtonElement>(null);
  const popRef = useRef<HTMLDivElement>(null);
  const hideTimerRef = useRef<number | null>(null);
  const [pos, setPos] = useState<CSSProperties | null>(null);
  const isRich = Boolean(info.steps?.length || info.table?.length);

  const cancelHide = () => {
    if (hideTimerRef.current !== null) {
      window.clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
  };

  const scheduleHide = () => {
    if (pinned) return;
    cancelHide();
    hideTimerRef.current = window.setTimeout(() => {
      setOpen(false);
      hideTimerRef.current = null;
    }, 120);
  };

  useEffect(() => () => cancelHide(), []);

  useLayoutEffect(() => {
    if (!open || !btnRef.current || !popRef.current) return;
    const place = () => {
      if (!btnRef.current || !popRef.current) return;
      const b = btnRef.current.getBoundingClientRect();
      const p = popRef.current.getBoundingClientRect();
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      let left = b.right + 10;
      if (left + p.width > vw - 12) left = Math.max(12, b.left - p.width - 10);
      if (left < 12) left = Math.max(12, Math.min(vw - p.width - 12, b.left));
      let top = b.top - 12;
      if (top + p.height > vh - 12) top = Math.max(12, vh - p.height - 12);
      if (top < 12) top = 12;
      setPos({ position: "fixed", top, left });
    };
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        setPinned(false);
      }
    };
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (btnRef.current?.contains(target) || popRef.current?.contains(target)) return;
      setOpen(false);
      setPinned(false);
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("mousedown", onDown);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("mousedown", onDown);
    };
  }, [open]);

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        className={`info-tip-btn ${open ? "is-open" : ""}`}
        aria-label={`About ${info.title}`}
        aria-expanded={open}
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          cancelHide();
          setPinned((prev) => {
            const next = !prev;
            setOpen(next);
            return next;
          });
        }}
        onMouseEnter={() => {
          cancelHide();
          if (!pinned) setOpen(true);
        }}
        onMouseLeave={scheduleHide}
        onFocus={() => {
          cancelHide();
          setOpen(true);
        }}
        onBlur={() => {
          if (!pinned) scheduleHide();
        }}
      >
        <Icon.Info />
      </button>
      {open &&
        createPortal(
          <div
            ref={popRef}
            className={`info-tip-popover ${isRich ? "is-rich" : ""}`}
            role="tooltip"
            style={pos ?? { position: "fixed", visibility: "hidden" }}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
            onMouseEnter={cancelHide}
            onMouseLeave={scheduleHide}
          >
            <div className="info-tip-header">
              <div className="info-tip-title">{info.title}</div>
              {pinned && (
                <button
                  type="button"
                  className="info-tip-close"
                  aria-label="Close guide"
                  onClick={() => {
                    setPinned(false);
                    setOpen(false);
                  }}
                >
                  <Icon.Close />
                </button>
              )}
            </div>
            <p className="info-tip-body">{info.summary}</p>
            {info.steps && info.steps.length > 0 && (
              <div className="info-tip-steps">
                {info.steps.map((step) => (
                  <div key={step.heading} className="info-tip-step">
                    <div className="info-tip-step-title">{step.heading}</div>
                    <ul>
                      {step.bullets.map((b) => (
                        <li key={b}>{b}</li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            )}
            {info.table && info.table.length > 0 && (
              <div className="info-tip-table-wrap">
                <table className="info-tip-table">
                  <thead>
                    <tr>
                      <th>Scenario</th>
                      <th>What you see on Footprint</th>
                      <th>Likely direction</th>
                    </tr>
                  </thead>
                  <tbody>
                    {info.table.map((row) => (
                      <tr key={row.scenario}>
                        <td className={row.tone ? `tone-${row.tone}` : undefined}>
                          <strong>{row.scenario}</strong>
                        </td>
                        <td>{row.footprint}</td>
                        <td>{row.direction}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {info.strategy && (
              <p className="info-tip-strategy">
                <strong>Strategy:</strong> {info.strategy}
              </p>
            )}
            {info.note && <p className="info-tip-note">{info.note}</p>}
          </div>,
          document.body
        )}
    </>
  );
}

export function MenuCheckbox({
  checked,
  onChange,
  label,
  hint,
  info,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  hint?: string;
  info?: InfoTipContent;
}) {
  return (
    <label className="menu-item" role="menuitemcheckbox" aria-checked={checked}>
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span className="menu-check" aria-hidden />
      <span className="menu-item-text">
        <span className="menu-item-label-row">
          <span>{label}</span>
          {info && <InfoTip info={info} />}
        </span>
        {hint && <small>{hint}</small>}
      </span>
    </label>
  );
}

export function MenuSection({
  title,
  collapsible = false,
  defaultOpen = false,
  children,
}: {
  title: string;
  collapsible?: boolean;
  defaultOpen?: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  if (!collapsible) {
    return (
      <div className="menu-section">
        <div className="menu-section-title">{title}</div>
        {children}
      </div>
    );
  }
  return (
    <div className={`menu-section is-collapsible ${open ? "is-open" : ""}`}>
      <button
        type="button"
        className="menu-section-title menu-section-toggle"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        <span>{title}</span>
        <span className="menu-chevron" aria-hidden>
          <Icon.Chevron />
        </span>
      </button>
      {open && <div className="menu-section-body">{children}</div>}
    </div>
  );
}

export function EmptyState({ children }: { children: ReactNode }) {
  return <div className="empty-state">{children}</div>;
}
