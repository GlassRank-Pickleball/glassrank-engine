/**
 * How skill decides games: the simulated world's assumption, shown in the
 * open. The odds come from the recipe's own rally curve, worked out exactly,
 * so they change if the world's setting does.
 */
import { rallyWinProbability, sideOutGameWinProbability } from "@glassrank/sim";
import { useMemo } from "react";

const GAME = { target: 11, winBy: 2 } as const;
const BASE = 3.5;
const GAPS = [0.25, 0.5, 1] as const;

export function gameOdds(rallyK: number): { gap: number; game: number }[] {
  return GAPS.map((gap) => ({ gap, game: sideOutGameWinProbability(rallyWinProbability(BASE + gap, BASE, rallyK), GAME) }));
}

export function SkillSection(props: { readonly rallyK: number }) {
  const odds = useMemo(() => gameOdds(props.rallyK), [props.rallyK]);
  return (
    <section className="court__skill stack-sm" aria-labelledby="skill-title">
      <div className="stack-xs">
        <h2 id="skill-title" className="t-title">
          How skill decides games
        </h2>
        <p className="muted-2">
          Every game here is played out rally by rally, with side-out scoring. On each rally the team with more true skill has a small edge,
          and the edges add up over a game. Players also have good and bad nights, so upsets happen. How often the stronger team wins a
          game to 11 when both play at their usual level:
        </p>
      </div>

      <ul className="court__stats">
        {odds.map((o) => (
          <li key={o.gap} className="court__stat">
            <span className="court__stat-value">{Math.round(o.game * 100)}%</span>
            <span className="court__stat-label">{o.gap.toFixed(2)} skill edge</span>
            <span className="t-small muted">
              {(BASE + o.gap).toFixed(2)} vs. {BASE.toFixed(2)}
            </span>
          </li>
        ))}
      </ul>

      <p className="muted-2">
        These odds are our assumption, not yet measured from real games; we plan to check them against real results. In our tests, GlassRank
        still predicted games better than Elo and settled new players' ratings about twice as fast whether skill counted for more or less
        than this, but how close ratings end up depends on it. If these odds look wrong for the courts you know, tell us with Send feedback.
      </p>
    </section>
  );
}
