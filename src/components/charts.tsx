"use client";

import { Table2 } from "lucide-react";
import { useEffect, useRef, useState, type PointerEvent } from "react";
import { cn } from "./ui";

/* Small dependency-free SVG charts. Single series each (the card title names it,
   so no legend box). Hairline grid, 2px lines, columns <= 24px with 4px rounded
   tops, hover/tap/keyboard tooltip, and a table view so values never need hover. */

export interface Point {
  label: string;
  /** Full label for tooltip and table. */
  title: string;
  value: number;
}

type Tone = "strength" | "run";
const COLOR: Record<Tone, string> = { strength: "var(--chart-strength)", run: "var(--chart-run)" };

function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(320);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(Math.max(200, e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, width] as const;
}

function niceTicks(max: number, count = 3): number[] {
  if (max <= 0) return [0, 1];
  const raw = max / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? raw;
  const ticks: number[] = [];
  for (let v = 0; v <= max + step * 0.001; v += step) ticks.push(v);
  if (ticks[ticks.length - 1] < max) ticks.push(ticks[ticks.length - 1] + step);
  return ticks;
}

function fmt(v: number): string {
  if (Math.abs(v) >= 10000) return `${Math.round(v / 1000)}K`;
  return Number.isInteger(v) ? v.toLocaleString() : v.toLocaleString(undefined, { maximumFractionDigits: 1 });
}

const H = 170;
const PAD = { top: 18, right: 10, bottom: 22, left: 38 };

function ChartFrame({
  title,
  points,
  format,
  children,
}: {
  title: string;
  points: Point[];
  format: (v: number) => string;
  children: (width: number) => React.ReactNode;
}) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [table, setTable] = useState(false);
  return (
    <div>
      <div className="mb-1 flex justify-end">
        <button
          onClick={() => setTable((t) => !t)}
          aria-pressed={table}
          className="flex items-center gap-1 rounded-full px-2 py-1 text-xs font-semibold text-muted hover:bg-surface-2"
        >
          <Table2 className="size-3.5" /> {table ? "Chart" : "Table"}
        </button>
      </div>
      {table ? (
        <div className="max-h-56 overflow-y-auto">
          <table className="w-full text-sm">
            <caption className="sr-only">{title}</caption>
            <tbody>
              {points.map((p, i) => (
                <tr key={i} className="border-b border-border last:border-0">
                  <th scope="row" className="py-1.5 text-left font-normal text-muted">{p.title}</th>
                  <td className="py-1.5 text-right font-semibold tabular">{format(p.value)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div ref={ref} className="relative">
          {children(width)}
        </div>
      )}
    </div>
  );
}

function Tooltip({ x, y, width, title, value }: { x: number; y: number; width: number; title: string; value: string }) {
  const left = Math.min(Math.max(x, 60), width - 60);
  return (
    <div
      className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-full whitespace-nowrap rounded-xl bg-text px-2.5 py-1.5 text-center text-bg shadow-lg"
      style={{ left, top: Math.max(y - 8, 30) }}
    >
      <p className="text-sm font-bold tabular">{value}</p>
      <p className="text-[11px] opacity-70">{title}</p>
    </div>
  );
}

function Grid({ width, ticks, y }: { width: number; ticks: number[]; y: (v: number) => number }) {
  return (
    <g>
      {ticks.map((t) => (
        <g key={t}>
          <line x1={PAD.left} x2={width - PAD.right} y1={y(t)} y2={y(t)} stroke="var(--border)" strokeWidth={1} />
          <text x={PAD.left - 6} y={y(t)} dy="0.32em" textAnchor="end" className="fill-muted text-[10px] tabular">
            {fmt(t)}
          </text>
        </g>
      ))}
    </g>
  );
}

export function ColumnChart({ points, tone, title, format = fmt }: { points: Point[]; tone: Tone; title: string; format?: (v: number) => string }) {
  const [active, setActive] = useState<number | null>(null);
  return (
    <ChartFrame title={title} points={points} format={format}>
      {(width) => {
        const max = Math.max(...points.map((p) => p.value), 0);
        const ticks = niceTicks(max);
        const top = ticks[ticks.length - 1];
        const y = (v: number) => PAD.top + (H - PAD.top - PAD.bottom) * (1 - v / top);
        const band = (width - PAD.left - PAD.right) / Math.max(1, points.length);
        const bw = Math.min(24, band * 0.6);
        const labelEvery = Math.ceil(points.length / Math.max(1, Math.floor((width - PAD.left) / 34)));
        const last = points.length - 1;
        return (
          <>
            <svg width={width} height={H} role="img" aria-label={title} onPointerLeave={() => setActive(null)}>
              <Grid width={width} ticks={ticks} y={y} />
              {points.map((p, i) => {
                const cx = PAD.left + band * i + band / 2;
                const h = Math.max(0, y(0) - y(p.value));
                const r = Math.min(4, h, bw / 2);
                const x0 = cx - bw / 2;
                const y0 = y(p.value);
                // Rounded top, square at the baseline.
                const d = h <= 0 ? "" : `M${x0},${y(0)} V${y0 + r} Q${x0},${y0} ${x0 + r},${y0} H${x0 + bw - r} Q${x0 + bw},${y0} ${x0 + bw},${y0 + r} V${y(0)} Z`;
                return (
                  <g key={i}>
                    {d && <path d={d} fill={COLOR[tone]} opacity={active === null || active === i ? 1 : 0.55} />}
                    {/* Every Nth label plus the last one, skipping any that would crowd the last. */}
                    {((i % labelEvery === 0 && last - i >= labelEvery) || i === last) && (
                      <text x={cx} y={H - 6} textAnchor="middle" className="fill-muted text-[10px]">{p.label}</text>
                    )}
                    {i === last && p.value > 0 && active === null && (
                      <text x={cx} y={y0 - 5} textAnchor="middle" className="fill-text text-[10px] font-semibold tabular">{format(p.value)}</text>
                    )}
                    <rect
                      x={PAD.left + band * i}
                      y={PAD.top}
                      width={band}
                      height={H - PAD.top - PAD.bottom}
                      fill="transparent"
                      tabIndex={0}
                      aria-label={`${p.title}: ${format(p.value)}`}
                      onPointerEnter={() => setActive(i)}
                      onPointerDown={() => setActive(i)}
                      onFocus={() => setActive(i)}
                      onBlur={() => setActive(null)}
                      className="cursor-pointer outline-none"
                    />
                  </g>
                );
              })}
            </svg>
            {active !== null && (
              <Tooltip x={PAD.left + band * active + band / 2} y={y(points[active].value)} width={width} title={points[active].title} value={format(points[active].value)} />
            )}
          </>
        );
      }}
    </ChartFrame>
  );
}

export function LineChart({ points, tone, title, format = fmt, zeroBased = false }: { points: Point[]; tone: Tone; title: string; format?: (v: number) => string; zeroBased?: boolean }) {
  const [active, setActive] = useState<number | null>(null);
  return (
    <ChartFrame title={title} points={points} format={format}>
      {(width) => {
        const values = points.map((p) => p.value);
        const maxV = Math.max(...values);
        const minV = zeroBased ? 0 : Math.min(...values);
        const span = maxV - minV || Math.max(1, maxV * 0.1);
        const lo = zeroBased ? 0 : minV - span * 0.15;
        const hi = maxV + span * 0.15;
        const raw = niceTicks(hi - lo, 3).map((t) => t + lo);
        const step = raw[1] - raw[0];
        const start = Math.floor(lo / step) * step;
        const ticks = Array.from({ length: 5 }, (_, i) => start + i * step).filter((t) => t <= hi + step * 0.5);
        const yMin = ticks[0];
        const yMax = ticks[ticks.length - 1];
        const y = (v: number) => PAD.top + (H - PAD.top - PAD.bottom) * (1 - (v - yMin) / (yMax - yMin || 1));
        const x = (i: number) => PAD.left + 8 + ((width - PAD.left - PAD.right - 16) * i) / Math.max(1, points.length - 1);
        const path = points.map((p, i) => `${i ? "L" : "M"}${x(i)},${y(p.value)}`).join(" ");
        const last = points.length - 1;

        const onMove = (e: PointerEvent<SVGRectElement>) => {
          const rect = e.currentTarget.getBoundingClientRect();
          const px = e.clientX - rect.left + PAD.left;
          let best = 0;
          for (let i = 1; i < points.length; i++) if (Math.abs(x(i) - px) < Math.abs(x(best) - px)) best = i;
          setActive(best);
        };
        return (
          <>
            <svg width={width} height={H} role="img" aria-label={title}>
              <Grid width={width} ticks={ticks} y={y} />
              <path d={`${path} L${x(last)},${y(yMin)} L${x(0)},${y(yMin)} Z`} fill={COLOR[tone]} opacity={0.1} />
              <path d={path} fill="none" stroke={COLOR[tone]} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
              {[0, Math.floor(last / 2), last]
                .filter((v, i, a) => a.indexOf(v) === i)
                .map((i) => (
                  <text key={i} x={x(i)} y={H - 6} textAnchor="middle" className="fill-muted text-[10px]">{points[i].label}</text>
                ))}
              {active !== null && (
                <line x1={x(active)} x2={x(active)} y1={PAD.top} y2={y(yMin)} stroke="var(--muted)" strokeWidth={1} />
              )}
              {(active === null ? [last] : [active]).map((i) => (
                <circle key={i} cx={x(i)} cy={y(points[i].value)} r={4.5} fill={COLOR[tone]} stroke="var(--surface)" strokeWidth={2} />
              ))}
              {active === null && (
                <text x={x(last)} y={y(points[last].value) - 10} textAnchor="end" className="fill-text text-[10px] font-semibold tabular">
                  {format(points[last].value)}
                </text>
              )}
              <rect
                x={PAD.left}
                y={PAD.top}
                width={width - PAD.left - PAD.right}
                height={H - PAD.top - PAD.bottom}
                fill="transparent"
                tabIndex={0}
                aria-label={`${title}. Use arrow keys to read values.`}
                onPointerMove={onMove}
                onPointerDown={onMove}
                onPointerLeave={() => setActive(null)}
                onFocus={() => setActive(last)}
                onBlur={() => setActive(null)}
                onKeyDown={(e) => {
                  if (e.key === "ArrowLeft") setActive((a) => Math.max(0, (a ?? last) - 1));
                  if (e.key === "ArrowRight") setActive((a) => Math.min(last, (a ?? 0) + 1));
                }}
                className={cn("cursor-crosshair outline-none")}
                style={{ touchAction: "pan-y" }}
              />
            </svg>
            {active !== null && <Tooltip x={x(active)} y={y(points[active].value)} width={width} title={points[active].title} value={format(points[active].value)} />}
          </>
        );
      }}
    </ChartFrame>
  );
}
