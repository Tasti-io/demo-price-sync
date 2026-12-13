/**
 * One sale, taken apart, as a waterfall: the price, then each slice that comes out
 * of it (the channel's cut, the packaging, the food), then what is left. Hand-rolled
 * SVG drawn at the container's real width, so the labels stay a readable size on a
 * phone instead of being scaled down with the picture.
 */
import { useEffect, useRef, useState } from "react";
import { formatCents, formatPct } from "../core/money";
import type { Margin } from "../core/pricing";
import { vars } from "../ui/motion";

interface Bar {
  key: string;
  label: string;
  value: number;
  /** Where the bar starts and ends, in cents from zero. */
  from: number;
  to: number;
  kind: "total" | "cut" | "left";
}

export function bars(m: Margin, feeLabel: string): Bar[] {
  const afterFee = m.priceCents - m.feeCents;
  const afterPack = afterFee - m.packCents;
  return [
    { key: "price", label: "Price", value: m.priceCents, from: 0, to: m.priceCents, kind: "total" },
    { key: "fee", label: feeLabel, value: -m.feeCents, from: afterFee, to: m.priceCents, kind: "cut" },
    { key: "pack", label: "Packaging", value: -m.packCents, from: afterPack, to: afterFee, kind: "cut" },
    { key: "food", label: "Food", value: -m.foodCents, from: m.leftCents, to: afterPack, kind: "cut" },
    { key: "left", label: "Left", value: m.leftCents, from: 0, to: m.leftCents, kind: "left" },
  ];
}

function useWidth<T extends HTMLElement>(fallback: number) {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(fallback);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => {
      if (entry) setWidth(Math.round(entry.contentRect.width));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, width] as const;
}

export function Waterfall({ margin, feeLabel, title }: { margin: Margin; feeLabel: string; title: string }) {
  const [ref, width] = useWidth<HTMLDivElement>(640);
  const narrow = width < 520;
  const H = narrow ? 250 : 290;
  const top = 34;
  const bottom = 46;
  const plot = H - top - bottom;
  const data = bars(margin, feeLabel);
  const max = Math.max(margin.priceCents, 1);
  const y = (cents: number) => top + plot - (Math.max(0, cents) / max) * plot;
  const slot = width / data.length;
  const bw = Math.min(narrow ? 44 : 72, slot * 0.62);
  const fs = narrow ? 11.5 : 13;

  return (
    <div ref={ref} className="waterfall w-full">
      <svg
        width={width}
        height={H}
        viewBox={`0 0 ${width} ${H}`}
        role="img"
        aria-label={`${title}: price ${formatCents(margin.priceCents)}, ${feeLabel.toLowerCase()} ${formatCents(margin.feeCents)}, packaging ${formatCents(margin.packCents)}, food ${formatCents(margin.foodCents)}, left ${formatCents(margin.leftCents)} (${formatPct(margin.leftPct)})`}
      >
        <line x1={0} x2={width} y1={y(0)} y2={y(0)} className="wf-axis" />
        {data.map((b, i) => {
          const cx = slot * i + slot / 2;
          const x = cx - bw / 2;
          const y1 = y(b.to);
          const h = Math.max(1, y(b.from) - y(b.to));
          const next = data[i + 1];
          return (
            <g key={b.key} className="wf-bar" style={vars({ "--i": i })}>
              {next && b.kind !== "left" ? (
                <line
                  x1={x + bw}
                  x2={slot * (i + 1) + slot / 2 - bw / 2}
                  y1={y(b.kind === "total" ? b.to : b.from)}
                  y2={y(b.kind === "total" ? b.to : b.from)}
                  className="wf-link"
                />
              ) : null}
              <rect x={x} y={y1} width={bw} height={h} rx={5} className={`wf-${b.kind} wf-${b.key}`} />
              <text x={cx} y={y1 - 9} textAnchor="middle" className="wf-value num" fontSize={fs}>
                {b.kind === "cut" ? `-${formatCents(-b.value)}` : formatCents(b.value)}
              </text>
              <text x={cx} y={H - bottom + 20} textAnchor="middle" className="wf-label" fontSize={fs}>
                {b.label}
              </text>
              {b.key === "left" ? (
                <text x={cx} y={H - bottom + 37} textAnchor="middle" className="wf-pct num" fontSize={fs - 0.5}>
                  {formatPct(margin.leftPct)}
                </text>
              ) : null}
            </g>
          );
        })}
      </svg>
    </div>
  );
}
