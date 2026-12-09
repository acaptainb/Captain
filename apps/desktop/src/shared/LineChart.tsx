import { type KeyboardEvent, type PointerEvent, useEffect, useMemo, useRef, useState } from "react";

/**
 * Accessible time-series line chart (SVG), following the dataviz method:
 * 2px lines, hairline solid grid, legend with line keys plus end labels when
 * they don't collide, text in text inks (never series colours), crosshair +
 * tooltip listing every series at the nearest date, keyboard focus showing the
 * same readout. One y-axis only; callers put other units in a separate chart.
 * Series colours are the validated dark categorical slots (--series-1..3).
 */

export interface ChartSeries {
  id: string;
  label: string;
  values: readonly (number | null)[];
  /** 1-based categorical slot; assigned per entity, never by rank. */
  slot: 1 | 2 | 3;
}

export interface ChartMarker {
  index: number;
  kind: "buy" | "sell";
}

const MARGIN = { top: 12, right: 112, bottom: 28, left: 68 };

/** "Nice" tick step (1, 2, 2.5, 5 × 10^k) giving about `count` ticks. */
export function niceTicks(min: number, max: number, count = 5): number[] {
  if (!(max > min)) return [min];
  const raw = (max - min) / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? 10 * mag;
  const out: number[] = [];
  for (let v = Math.ceil(min / step) * step; v <= max + step * 1e-9; v += step) out.push(Number(v.toFixed(10)));
  return out;
}

export function LineChart({
  title,
  dates,
  series,
  markers = [],
  formatValue,
  formatTick = formatValue,
  height = 260,
}: {
  title: string;
  dates: readonly string[];
  series: readonly ChartSeries[];
  markers?: readonly ChartMarker[];
  formatValue: (v: number) => string;
  formatTick?: (v: number) => string;
  height?: number;
}) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(800);
  const [hover, setHover] = useState<number | null>(null);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => setWidth(Math.max(320, Math.floor(entry!.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const n = dates.length;
  const plotW = width - MARGIN.left - MARGIN.right;
  const plotH = height - MARGIN.top - MARGIN.bottom;

  const { yTicks, y, x } = useMemo(() => {
    let lo = Infinity;
    let hi = -Infinity;
    for (const s of series) for (const v of s.values) if (v !== null) (lo = Math.min(lo, v)), (hi = Math.max(hi, v));
    if (!Number.isFinite(lo)) (lo = 0), (hi = 1);
    const pad = (hi - lo) * 0.06 || Math.abs(hi) * 0.05 || 1;
    const ticks = niceTicks(lo - pad, hi + pad);
    const y0 = Math.min(ticks[0]!, lo - pad);
    const y1 = Math.max(ticks.at(-1)!, hi + pad);
    return {
      yTicks: ticks,
      y: (v: number) => MARGIN.top + plotH - ((v - y0) / (y1 - y0)) * plotH,
      x: (i: number) => MARGIN.left + (n <= 1 ? 0 : (i / (n - 1)) * plotW),
    };
  }, [series, plotH, plotW, n]);

  const paths = useMemo(
    () =>
      series.map((s) => {
        let d = "";
        let pen = false;
        s.values.forEach((v, i) => {
          if (v === null) return void (pen = false);
          d += `${pen ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`;
          pen = true;
        });
        return d;
      }),
    [series, x, y],
  );

  // End labels: only when every label clears its neighbours (else the legend carries identity).
  const ends = series
    .map((s) => {
      for (let i = s.values.length - 1; i >= 0; i--) if (s.values[i] !== null) return { s, i, v: s.values[i]! };
      return null;
    })
    .filter((e) => e !== null);
  const endYs = ends.map((e) => y(e.v)).sort((a, b) => a - b);
  const endLabelsFit = endYs.every((v, i) => i === 0 || v - endYs[i - 1]! >= 16);

  const xTickIdx = n <= 1 ? [0] : Array.from({ length: 5 }, (_, k) => Math.round((k / 4) * (n - 1)));

  const indexAt = (clientX: number) => {
    const rect = wrapRef.current!.getBoundingClientRect();
    const px = clientX - rect.left - MARGIN.left;
    return Math.min(n - 1, Math.max(0, Math.round((px / plotW) * (n - 1))));
  };
  const onPointer = (e: PointerEvent) => setHover(indexAt(e.clientX));
  const onKey = (e: KeyboardEvent) => {
    if (e.key === "ArrowRight") setHover((h) => Math.min(n - 1, (h ?? -1) + 1));
    else if (e.key === "ArrowLeft") setHover((h) => Math.max(0, (h ?? n) - 1));
    else if (e.key === "Home") setHover(0);
    else if (e.key === "End") setHover(n - 1);
    else return;
    e.preventDefault();
  };

  const markerValue = (m: ChartMarker) => series[0]?.values[m.index] ?? null;
  const tipLeft = hover !== null ? x(hover) : 0;
  const tipOnLeft = tipLeft > width - 220;

  return (
    <figure className="chart">
      <figcaption className="chart-title">{title}</figcaption>
      {/* A single series needs no legend: the title says what is plotted (dataviz rule). */}
      {(series.length > 1 || markers.length > 0) && (
      <div className="chart-legend">
        {series.length > 1 &&
          series.map((s) => (
            <span key={s.id} className="legend-item">
              <span className={`line-key slot-${s.slot}`} />
              {s.label}
            </span>
          ))}
        {markers.length > 0 && (
          <>
            <span className="legend-item">
              <span className="marker-key">▲</span>Buy
            </span>
            <span className="legend-item">
              <span className="marker-key">▼</span>Sell
            </span>
          </>
        )}
      </div>
      )}
      <div ref={wrapRef} className="chart-wrap" style={{ height }}>
        <svg width={width} height={height} role="img" aria-label={`${title}. Use the data table below for exact values.`}>
          {yTicks.map((t) => (
            <g key={t}>
              <line className="chart-grid" x1={MARGIN.left} x2={MARGIN.left + plotW} y1={y(t)} y2={y(t)} />
              <text className="chart-tick" x={MARGIN.left - 8} y={y(t)} dy="0.32em" textAnchor="end">
                {formatTick(t)}
              </text>
            </g>
          ))}
          <line className="chart-axis" x1={MARGIN.left} x2={MARGIN.left + plotW} y1={MARGIN.top + plotH} y2={MARGIN.top + plotH} />
          {xTickIdx.map((i, k) => (
            <text
              key={k}
              className="chart-tick"
              x={x(i)}
              y={MARGIN.top + plotH + 18}
              textAnchor={k === 0 ? "start" : k === xTickIdx.length - 1 ? "end" : "middle"}
            >
              {dates[i]?.slice(0, 10)}
            </text>
          ))}
          {series.map((s, k) => (
            <path key={s.id} className={`chart-line slot-${s.slot}`} d={paths[k]} />
          ))}
          {markers.map((m) => {
            const v = markerValue(m);
            if (v === null) return null;
            const cx = x(m.index);
            const cy = y(v) + (m.kind === "buy" ? 12 : -12);
            const pts = m.kind === "buy" ? `${cx},${cy - 6} ${cx - 6},${cy + 5} ${cx + 6},${cy + 5}` : `${cx},${cy + 6} ${cx - 6},${cy - 5} ${cx + 6},${cy - 5}`;
            return <polygon key={`${m.kind}-${m.index}`} className={`chart-marker ${m.kind}`} points={pts} />;
          })}
          {endLabelsFit &&
            series.length > 1 &&
            ends.map((e) => (
              <text key={e.s.id} className="chart-end-label" x={x(e.i) + 8} y={y(e.v)} dy="0.32em">
                {e.s.label}
              </text>
            ))}
          {hover !== null && <line className="chart-crosshair" x1={x(hover)} x2={x(hover)} y1={MARGIN.top} y2={MARGIN.top + plotH} />}
          {hover !== null &&
            series.map((s) => {
              const v = s.values[hover];
              return v == null ? null : <circle key={s.id} className={`chart-dot slot-${s.slot}`} cx={x(hover)} cy={y(v)} r={4} />;
            })}
          <rect
            className="chart-hit"
            x={MARGIN.left}
            y={MARGIN.top}
            width={plotW}
            height={plotH}
            tabIndex={0}
            aria-label={`${title}: use arrow keys to read values by date`}
            onPointerMove={onPointer}
            onPointerLeave={() => setHover(null)}
            onFocus={() => setHover((h) => h ?? n - 1)}
            onBlur={() => setHover(null)}
            onKeyDown={onKey}
          />
        </svg>
        {hover !== null && (
          <div className="chart-tooltip" role="status" style={{ left: tipOnLeft ? tipLeft - 12 : tipLeft + 12, transform: tipOnLeft ? "translateX(-100%)" : undefined }}>
            <div className="tooltip-date">{dates[hover]}</div>
            {series.map((s) => {
              const v = s.values[hover];
              return (
                <div key={s.id} className="tooltip-row">
                  <span className={`line-key slot-${s.slot}`} />
                  <strong>{v == null ? "—" : formatValue(v)}</strong>
                  <span className="tooltip-label">{s.label}</span>
                </div>
              );
            })}
            {markers
              .filter((m) => m.index === hover)
              .map((m) => (
                <div key={m.kind} className="tooltip-row">
                  <span className="marker-key">{m.kind === "buy" ? "▲" : "▼"}</span>
                  <span className="tooltip-label">{m.kind === "buy" ? "Buy filled" : "Sell filled"}</span>
                </div>
              ))}
          </div>
        )}
      </div>
    </figure>
  );
}
