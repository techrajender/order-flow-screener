// rapoflow mark — a bold R with a flow cut through the bowl, drawn on a
// 32-unit grid so it stays crisp from 16px up.

export function LogoMark({ size = 28, className = "" }: { size?: number; className?: string }) {
  return (
    <svg viewBox="0 0 32 32" width={size} height={size} className={className} aria-hidden>
      <circle cx="16" cy="16" r="15" fill="var(--accent, #f5f5f7)" />
      <path
        d="M9.2 7.4h8.1c3.7 0 6.1 2.2 6.1 5.4 0 2.5-1.4 4.4-3.8 5.2l4.6 6.6h-4.3l-4.1-6.1h-2.4v6.1H9.2V7.4zm4.2 3.3v4.7h3.6c1.7 0 2.7-.9 2.7-2.35S18.7 10.7 17 10.7h-3.6z"
        fill="var(--on-accent, #0a0a0b)"
        fillRule="evenodd"
      />
      <path
        d="M8.4 25.2c2.4-1.5 4.7-1.5 7.1 0s4.7 1.5 7.1 0"
        fill="none"
        stroke="var(--on-accent, #0a0a0b)"
        strokeWidth="1.7"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function Wordmark({ size = 28 }: { size?: number }) {
  return (
    <span className="wordmark">
      <LogoMark size={size} />
      <span className="wordmark-text">
        rapoflow<span className="wordmark-dot">.</span>
      </span>
    </span>
  );
}

export function GitHubIcon({ size = 16 }: { size?: number }) {
  return (
    <svg viewBox="0 0 16 16" width={size} height={size} aria-hidden fill="currentColor">
      <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z" />
    </svg>
  );
}

export const REPO_URL = "https://github.com/zadescoxp/order-flow-screener";
