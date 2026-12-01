/**
 * The two small figures on the "How ratings change" page: uncertainty ranges
 * and the expectation curve. Both draw from engine output passed in as props.
 */
import { useMemo } from "react";
import { useWidth } from "../court/RatingChart";
import type { GameRow } from "./scenarios";
import { predictGap } from "./scenarios";

const pct = (x: number) => `${Math.round(x * 100)}%`;
const signed = (x: number, d = 2) => `${x > 0 ? "+" : x < 0 ? "−" : ""}${Math.abs(x).toFixed(d)}`;

/** Horizontal bars: estimate plus or minus one uncertainty. */
export function RangeBars(props: { readonly center: number; readonly rows: readonly { label: string; sigma: number }[] }) {
  const lo = props.center - 1;
  const hi = props.center + 1;
  const at = (x: number) => ((Math.min(hi, Math.max(lo, x)) - lo) / (hi - lo)) * 100;
  const ticks = [lo, props.center - 0.5, props.center, props.center + 0.5, hi];
  return (
    <figure className="math__ranges">
      <ul className="plain math__range-list">
        {props.rows.map((r) => (
          <li key={r.label} className="math__range">
            <div className="math__range-label">
              <span>{r.label}</span>
              <span className="mono muted">
                {props.center.toFixed(2)} ± {r.sigma.toFixed(2)}
              </span>
            </div>
            <div className="math__track" aria-hidden="true">
              <span className="math__span" style={{ left: `${at(props.center - r.sigma)}%`, width: `${at(props.center + r.sigma) - at(props.center - r.sigma)}%` }} />
              <span className="math__dot" style={{ left: `${at(props.center)}%` }} />
            </div>
          </li>
        ))}
      </ul>
      <div className="math__axis" aria-hidden="true">
        {ticks.map((t) => (
          <span key={t} style={{ left: `${at(t)}%` }}>
            {t.toFixed(1)}
          </span>
        ))}
      </div>
    </figure>
  );
}

/** Expected point share and game-win chance by team gap, with the night's games marked. */
export function CurveChart(props: { readonly games: readonly GameRow[] }) {
  const [ref, width] = useWidth<HTMLDivElement>(560);
  const curve = useMemo(() => Array.from({ length: 41 }, (_, i) => -1 + i / 20).map((gap) => ({ gap, ...predictGap(gap) })), []);
  const W = Math.max(280, width);
  const H = W < 480 ? 260 : 300;
  const m = { l: 44, r: 22, t: 12, b: 44 };
  const x = (g: number) => m.l + ((g + 1) / 2) * (W - m.l - m.r);
  const y = (p: number) => m.t + (1 - p) * (H - m.t - m.b);
  const line = (key: "win" | "share") => curve.map((c, i) => `${i ? "L" : "M"}${x(c.gap).toFixed(1)},${y(c[key]).toFixed(1)}`).join("");
  const xt = W < 480 ? [-1, -0.5, 0, 0.5, 1] : [-1, -0.75, -0.5, -0.25, 0, 0.25, 0.5, 0.75, 1];
  const half = curve.find((c) => Math.abs(c.gap - 0.5) < 1e-9)!;
  return (
    <div ref={ref} className="math__curve">
      <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label="S-shaped curves: expected share of points and chance of winning a game, by team rating gap from −1 to +1, with Jordan's three games marked.">
        {[0, 0.25, 0.5, 0.75, 1].map((p) => (
          <g key={p}>
            <line className="math__grid" x1={m.l} x2={W - m.r} y1={y(p)} y2={y(p)} />
            <text className="math__tick" x={m.l - 8} y={y(p) + 4} textAnchor="end">
              {p * 100}%
            </text>
          </g>
        ))}
        {xt.map((g) => (
          <text key={g} className="math__tick" x={x(g)} y={H - m.b + 18} textAnchor="middle">
            {g === 0 ? "0" : signed(g, g % 0.5 === 0 ? 1 : 2)}
          </text>
        ))}
        <text className="math__tick" x={(m.l + W - m.r) / 2} y={H - 6} textAnchor="middle">
          Your team's average minus theirs
        </text>
        <line className="math__zero" x1={x(0)} x2={x(0)} y1={m.t} y2={H - m.b} />
        <path className="math__line math__line--win" d={line("win")} />
        <path className="math__line math__line--share" d={line("share")} />
        {props.games.map((g) => {
          const up = g.got >= g.expected;
          return (
            <g key={g.score}>
              <line className={up ? "math__miss math__miss--up" : "math__miss math__miss--down"} x1={x(g.gap)} x2={x(g.gap)} y1={y(g.expected)} y2={y(g.got)} />
              <circle className="math__expected" cx={x(g.gap)} cy={y(g.expected)} r={4} />
              <circle className={up ? "math__got math__got--up" : "math__got math__got--down"} cx={x(g.gap)} cy={y(g.got)} r={6} />
              <text className="math__label" x={x(g.gap) + (g.gap < 0 ? -10 : 10)} y={y(g.got) + (up ? -6 : 16)} textAnchor={g.gap < 0 ? "end" : "start"}>
                {g.score}
              </text>
            </g>
          );
        })}
        <circle className="math__mark math__mark--win" cx={x(0.5)} cy={y(half.win)} r={3.5} />
        <circle className="math__mark math__mark--share" cx={x(0.5)} cy={y(half.share)} r={3.5} />
        <text className="math__label math__label--win" x={x(0.5) + 4} y={y(half.win) - 12} textAnchor="middle">
          win {pct(half.win)}
        </text>
        <text className="math__label math__label--share" x={x(0.5) + 8} y={y(half.share) + 18}>
          points {pct(half.share)}
        </text>
      </svg>
      <ul className="plain math__legend">
        <li>
          <i className="math__key math__key--share" />
          Expected share of points
        </li>
        <li>
          <i className="math__key math__key--win" />
          Chance of winning the game
        </li>
        <li>
          <i className="math__key math__key--up" />
          Better than expected
        </li>
        <li>
          <i className="math__key math__key--down" />
          Worse than expected
        </li>
      </ul>
    </div>
  );
}
