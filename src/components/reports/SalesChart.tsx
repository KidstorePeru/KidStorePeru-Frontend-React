import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Group, periodLabel, periodLongLabel, SalesPeriod } from "../../lib/reports";
import { formatCents } from "../../lib/pricing";

/**
 * Sales in soles per period, as columns. One series, so one colour (the
 * brand's accent) and no legend; the card's title says what is plotted. The
 * best period carries its value; every bar shows its figures on hover or
 * keyboard focus (arrow keys), and the page offers the same data as a table.
 */

interface Props {
  periods: SalesPeriod[];
  group: Group;
}

const PLOT_H = 190;
const M = { top: 24, right: 10, bottom: 26 };
const ff = "'Manrope', sans-serif";

/** A round step for the axis: 1, 2, 2.5 or 5 × 10^k. */
function niceStep(max: number, ticks: number): number {
  const raw = max / ticks;
  const pow = 10 ** Math.floor(Math.log10(raw));
  const f = raw / pow;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * pow;
}

const axisSoles = (soles: number, compact: boolean) =>
  compact
    ? `S/ ${(soles / 1000).toLocaleString("es-PE", { maximumFractionDigits: 1 })}K`
    : `S/ ${soles.toLocaleString("es-PE", { maximumFractionDigits: 2 })}`;

/** A column with a 4px rounded top and a square foot on the baseline. */
function columnPath(x: number, y: number, w: number, base: number): string {
  const h = base - y;
  if (h <= 0 || w <= 0) return "";
  const r = Math.min(4, w / 2, h);
  return `M${x},${base}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${base}Z`;
}

const SalesChart: React.FC<Props> = ({ periods, group }) => {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(640);
  const [active, setActive] = useState<number | null>(null);

  useLayoutEffect(() => {
    if (box.current) setWidth(box.current.clientWidth || 640);
  }, []);
  useEffect(() => {
    const el = box.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(entries => {
      const w = Math.round(entries[0]?.contentRect.width ?? 0);
      if (w > 0) setWidth(w);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const n = periods.length;
  const maxCents = Math.max(0, ...periods.map(p => p.cents));
  const maxSoles = maxCents / 100;
  const step = niceStep(Math.max(maxSoles, 1), 4);
  const top = Math.max(step, Math.ceil(maxSoles / step) * step);
  const ticks = useMemo(() => {
    const out: number[] = [];
    for (let v = 0; v <= top + step / 2; v += step) out.push(v);
    return out;
  }, [top, step]);
  const compact = top >= 10_000;
  // room for the widest tick label
  const left = Math.max(...ticks.map(t => axisSoles(t, compact).length)) * 6.4 + 12;

  const plotW = Math.max(40, width - left - M.right);
  const slot = plotW / Math.max(1, n);
  const barW = Math.max(1, Math.min(24, slot - Math.max(2, slot * 0.32)));
  const base = M.top + PLOT_H;
  const y = (soles: number) => M.top + PLOT_H - (soles / top) * PLOT_H;
  const xOf = (i: number) => left + i * slot + (slot - barW) / 2;

  const best = maxCents > 0 ? periods.findIndex(p => p.cents === maxCents) : -1;
  // label every k-th period, counted back from the last one
  const every = Math.max(1, Math.ceil(50 / slot));
  const showLabel = (i: number) => (n - 1 - i) % every === 0;

  const move = (to: number) => setActive(Math.max(0, Math.min(n - 1, to)));
  const onKey = (e: React.KeyboardEvent) => {
    if (!n) return;
    const cur = active ?? n - 1;
    if (e.key === "ArrowLeft") { e.preventDefault(); move(cur - 1); }
    else if (e.key === "ArrowRight") { e.preventDefault(); move(cur + 1); }
    else if (e.key === "Home") { e.preventDefault(); move(0); }
    else if (e.key === "End") { e.preventDefault(); move(n - 1); }
    else if (e.key === "Escape") setActive(null);
  };

  const a = active !== null ? periods[active] : null;
  const tipLeft = active !== null ? Math.min(Math.max(left + active * slot + slot / 2, 90), width - 90) : 0;
  const tipTop = a ? Math.max(0, y(a.cents / 100) - 8) : 0;
  const unit = group === "day" ? "día" : group === "week" ? "semana" : "mes";

  return (
    <div ref={box} style={{ position: "relative", width: "100%", fontFamily: ff }}>
      <div tabIndex={0} role="img" onKeyDown={onKey}
        aria-label={`Ventas en soles por ${unit}: ${n} periodos. Mejor ${unit}: ${best >= 0 ? `${periodLongLabel(periods[best].period, group)}, ${formatCents(maxCents)}` : "sin ventas"}. Usa las flechas para recorrerlos.`}
        onFocus={() => setActive(prev => prev ?? (best >= 0 ? best : n - 1))}
        onBlur={() => setActive(null)}
        onPointerLeave={() => setActive(null)}
        style={{ outline: "none", borderRadius: "8px" }}
        className="kid-focus-ring">
        <svg width={width} height={base + M.bottom} style={{ display: "block", overflow: "visible" }} aria-hidden="true">
          {/* grid + axis */}
          {ticks.map(t => (
            <g key={t}>
              <line x1={left} x2={left + plotW} y1={y(t)} y2={y(t)} stroke={t === 0 ? "var(--border-strong)" : "var(--border)"} strokeWidth={1} shapeRendering="crispEdges" />
              <text x={left - 8} y={y(t)} dy="0.32em" textAnchor="end" fontSize={11} fill="var(--text-muted)" style={{ fontVariantNumeric: "tabular-nums" }}>
                {axisSoles(t, compact)}
              </text>
            </g>
          ))}

          {periods.map((p, i) => {
            const x = xOf(i);
            const on = active === i;
            return (
              <g key={p.period}>
                {on && <rect x={left + i * slot} y={M.top} width={slot} height={PLOT_H} fill="var(--accent-bg)" rx={Math.min(6, slot / 2)} />}
                <path d={columnPath(x, y(p.cents / 100), barW, base)} fill="var(--accent)" opacity={active === null || on ? 1 : 0.72} />
                {/* hit area: the whole slot, taller than the bar */}
                <rect x={left + i * slot} y={M.top - 10} width={slot} height={PLOT_H + 10} fill="transparent"
                  onPointerEnter={() => setActive(i)} onPointerMove={() => active !== i && setActive(i)} />
                {showLabel(i) && (
                  <text x={left + i * slot + slot / 2} y={base + 17} fontSize={11} fill="var(--text-muted)"
                    textAnchor={i === 0 && slot < 50 ? "start" : i === n - 1 && slot < 50 ? "end" : "middle"}>
                    {periodLabel(p.period, group)}
                  </text>
                )}
              </g>
            );
          })}

          {/* the best period carries its value */}
          {best >= 0 && (
            <text x={Math.min(Math.max(xOf(best) + barW / 2, left + 30), left + plotW - 30)} y={y(maxSoles) - 7}
              textAnchor="middle" fontSize={11} fontWeight={700} fill="var(--text-secondary)" pointerEvents="none">
              {formatCents(maxCents)}
            </text>
          )}
        </svg>
      </div>

      {a && (
        <div role="status" style={{
          position: "absolute", left: tipLeft, top: tipTop, transform: "translate(-50%, -100%)",
          background: "var(--bg-modal)", border: "1px solid var(--border)", borderRadius: "10px",
          padding: "8px 11px", boxShadow: "0 8px 24px rgba(0,0,0,0.18)", pointerEvents: "none",
          minWidth: "150px", zIndex: 2,
        }}>
          <p style={{ margin: 0, fontSize: "15px", fontWeight: 800, color: "var(--text-primary)" }}>{formatCents(a.cents)}</p>
          <p style={{ margin: "1px 0 0", fontSize: "11px", color: "var(--text-secondary)" }}>{periodLongLabel(a.period, group)}</p>
          <p style={{ margin: "3px 0 0", fontSize: "11px", color: "var(--text-muted)" }}>
            {a.gifts} regalo{a.gifts === 1 ? "" : "s"} · {a.pavos.toLocaleString("es-PE")} pavos
          </p>
        </div>
      )}
    </div>
  );
};

export default SalesChart;
