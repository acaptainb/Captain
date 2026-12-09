import { type KeyboardEvent, useEffect, useRef, useState } from "react";

/**
 * Grouped column chart following the dataviz mark specs: columns ≤ 24px wide
 * with a 4px rounded data end and a square baseline, a 2px surface gap between
 * adjacent columns, hairline solid grid, one y-axis, legend for ≥ 2 series,
 * per-group hover/focus tooltip listing every series (values first). Exact
 * values must also be available in a table next to the chart.
 */

export interface BarSeries {
  id: string;
  label: string;
  values: readonly (number | null)[];
  slot: 1 | 2 | 3;
}

const M = { top: 10, right: 12, bottom: 34, left: 52 };
const MAX_BAR = 24;
const GAP = 2;

/** Path for a column with 4px rounded top corners and a square base. */
function columnPath(x: number, y: number, w: number, h: number): string {
  const r = Math.min(4, w / 2, h);
  return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
}

export function BarChart({
  title,
  categories,
  series,
  max,
  ticks,
  formatValue,
  formatTick = formatValue,
  height = 220,
}: {
  title: string;
  categories: readonly string[];
  series: readonly BarSeries[];
  max: number;
  ticks: readonly number[];
  formatValue: (v: number) => string;
  formatTick?: (v: number) => string;
  height?: number;
}) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(640);
  const [hover, setHover] = useState<number | null>(null);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(Math.max(280, Math.floor(e!.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const plotW = width - M.left - M.right;
  const plotH = height - M.top - M.bottom;
  const band = plotW / Math.max(1, categories.length);
  const barW = Math.min(MAX_BAR, (band * 0.7 - GAP * (series.length - 1)) / series.length);
  const groupW = barW * series.length + GAP * (series.length - 1);
  const y = (v: number) => M.top + plotH - (Math.max(0, Math.min(max, v)) / max) * plotH;
  const groupX = (i: number) => M.left + i * band + (band - groupW) / 2;

  const onKey = (e: KeyboardEvent) => {
    if (e.key === "ArrowRight") setHover((h) => Math.min(categories.length - 1, (h ?? -1) + 1));
    else if (e.key === "ArrowLeft") setHover((h) => Math.max(0, (h ?? categories.length) - 1));
    else return;
    e.preventDefault();
  };

  return (
    <figure className="chart bar-chart">
      <figcaption className="chart-title">{title}</figcaption>
      {series.length > 1 && (
        <div className="chart-legend">
          {series.map((s) => (
            <span key={s.id} className="legend-item">
              <span className={`rect-key slot-${s.slot}`} />
              {s.label}
            </span>
          ))}
        </div>
      )}
      <div ref={wrapRef} className="chart-wrap" style={{ height }} tabIndex={0} aria-label={`${title}: use arrow keys to read values`} onKeyDown={onKey} onFocus={() => setHover((h) => h ?? 0)} onBlur={() => setHover(null)}>
        <svg width={width} height={height} role="img" aria-label={`${title}. Exact values are in the table below.`}>
          {ticks.map((t) => (
            <g key={t}>
              <line className="chart-grid" x1={M.left} x2={M.left + plotW} y1={y(t)} y2={y(t)} />
              <text className="chart-tick" x={M.left - 8} y={y(t)} dy="0.32em" textAnchor="end">
                {formatTick(t)}
              </text>
            </g>
          ))}
          {categories.map((c, i) => (
            <g key={c} onPointerEnter={() => setHover(i)} onPointerLeave={() => setHover(null)}>
              {/* Hit target: the whole band, bigger than the marks. */}
              <rect className="bar-hit" x={M.left + i * band} y={M.top} width={band} height={plotH} />
              {series.map((s, k) => {
                const v = s.values[i];
                if (v == null || v <= 0) return null;
                const top = y(v);
                return <path key={s.id} className={`chart-bar slot-${s.slot}${hover === i ? " hovered" : ""}`} d={columnPath(groupX(i) + k * (barW + GAP), top, barW, M.top + plotH - top)} />;
              })}
              <text className="chart-tick bar-label" x={M.left + i * band + band / 2} y={M.top + plotH + 18} textAnchor="middle">
                {c}
              </text>
            </g>
          ))}
          <line className="chart-axis" x1={M.left} x2={M.left + plotW} y1={M.top + plotH} y2={M.top + plotH} />
        </svg>
        {hover !== null && (
          <div className="chart-tooltip" role="status" style={{ left: Math.min(width - 180, Math.max(0, M.left + hover * band + band / 2 - 80)) }}>
            <div className="tooltip-date">{categories[hover]}</div>
            {series.map((s) => (
              <div key={s.id} className="tooltip-row">
                <span className={`rect-key slot-${s.slot}`} />
                <strong>{s.values[hover] == null ? "—" : formatValue(s.values[hover]!)}</strong>
                <span className="tooltip-label">{s.label}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </figure>
  );
}
