"use client";

const CANDLES = [
  { x: 18, o: 78, c: 92, h: 70, l: 98, up: false },
  { x: 40, o: 90, c: 104, h: 84, l: 110, up: false },
  { x: 62, o: 102, c: 118, h: 96, l: 124, up: false },
  { x: 84, o: 116, c: 128, h: 108, l: 136, up: false },
  { x: 106, o: 126, c: 112, h: 104, l: 132, up: true },
  { x: 128, o: 110, c: 96, h: 90, l: 116, up: true },
  { x: 150, o: 94, c: 80, h: 74, l: 100, up: true },
  { x: 172, o: 78, c: 64, h: 58, l: 84, up: true },
  { x: 194, o: 66, c: 52, h: 46, l: 72, up: true },
  { x: 216, o: 54, c: 40, h: 34, l: 60, up: true },
  { x: 238, o: 42, c: 30, h: 24, l: 48, up: true },
  { x: 260, o: 32, c: 22, h: 16, l: 38, up: true },
];

export function StrategyChartSketch({ title }: { title: string }) {
  return (
    <div className="sm-sketch" aria-hidden>
      <div className="sm-sketch-head">
        <span>Bearish → Bullish</span>
      </div>
      <svg viewBox="0 0 300 150" role="img">
        {CANDLES.map((candle) => (
          <g key={candle.x} className={candle.up ? "is-up" : "is-down"}>
            <line x1={candle.x} x2={candle.x} y1={candle.h} y2={candle.l} />
            <rect x={candle.x - 6} y={Math.min(candle.o, candle.c)} width="12" height={Math.max(4, Math.abs(candle.c - candle.o))} rx="1" />
          </g>
        ))}
        <path d="M28 128 C 70 132, 96 138, 118 136" />
        <text x="46" y="146">Liquidity Sweep (SSL)</text>
        <text x="168" y="58">CHoCH</text>
        <rect className="sm-sketch-zone" x="188" y="96" width="78" height="22" rx="4" />
        <text x="202" y="111">OB / FVG</text>
      </svg>
      <span>{title}</span>
    </div>
  );
}
