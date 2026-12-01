/**
 * Game scores generated from true skill, rally by rally, under side-out
 * doubles rules. Margins (11-3 vs. 11-9) emerge from the rally model rather
 * than being drawn separately.
 */
import type { Rng } from "./rng";

/**
 * Probability that side A wins a rally, given team skills on the rating
 * scale. A smooth S-curve built from arithmetic only: 0.5 at equal skill,
 * approaching 0 or 1 for large gaps.
 */
export function rallyWinProbability(skillA: number, skillB: number, k: number): number {
  const x = k * (skillA - skillB);
  return 0.5 + (0.5 * x) / (1 + Math.abs(x));
}

export interface GameRules {
  readonly target: number;
  readonly winBy: number;
}

/** Safety stop for pathological inputs; real games end far sooner. */
const MAX_RALLIES = 2000;

/**
 * Play one side-out doubles game. Only the serving side scores. The game
 * starts at 0-0-2 (the first serving side gets one server); after that each
 * side gets two servers before a side out. Side A serves first.
 *
 * Returns [points for A, points for B].
 */
export function playSideOutGame(pA: number, rules: GameRules, rng: Rng): [number, number] {
  const score: [number, number] = [0, 0];
  let serving: 0 | 1 = 0;
  let server: 1 | 2 = 2;
  for (let rally = 0; rally < MAX_RALLIES; rally++) {
    const aWins = rng.next() < pA;
    const servingWins = (serving === 0) === aWins;
    if (servingWins) {
      score[serving] += 1;
      const s = score[serving];
      const o = score[serving === 0 ? 1 : 0];
      if (s >= rules.target && s - o >= rules.winBy) return score;
    } else if (server === 1) {
      server = 2;
    } else {
      serving = serving === 0 ? 1 : 0;
      server = 1;
    }
  }
  throw new Error("game did not finish; check the rally probability");
}

/**
 * Exact chance that side A wins one side-out game (A serving first, from
 * 0-0-2), given its rally-win probability. Solves the game's Markov chain by
 * iterating to a fixed point, so it agrees with playSideOutGame without
 * sampling noise. Deterministic: the same inputs give the same number.
 */
export function sideOutGameWinProbability(pA: number, rules: GameRules): number {
  const { target, winBy } = rules;
  // Once both sides reach target - 1, only the difference matters: shift scores down to keep the state space finite.
  const floor = Math.max(0, target - 1);
  const size = target + winBy + 1;
  const norm = (a: number, b: number): [number, number] => {
    const m = Math.min(a, b) - floor;
    return m > 0 ? [a - m, b - m] : [a, b];
  };
  const result = (a: number, b: number): number => (a >= target && a - b >= winBy ? 1 : b >= target && b - a >= winBy ? 0 : -1);
  // State: score a-b, serving side (0 = A), server (1 or 2).
  const at = (a: number, b: number, serving: number, server: number) => ((a * size + b) * 2 + serving) * 2 + server - 1;
  const v = new Float64Array(size * size * 4);
  const value = (a: number, b: number, serving: number, server: number) => {
    const r = result(a, b);
    return r === -1 ? (v[at(a, b, serving, server)] as number) : r;
  };
  for (let sweep = 0; sweep < 100_000; sweep++) {
    let delta = 0;
    for (let a = 0; a < size; a++) {
      for (let b = 0; b < size; b++) {
        if (Math.min(a, b) > floor || result(a, b) !== -1) continue;
        for (let serving = 0; serving < 2; serving++) {
          const q = serving === 0 ? pA : 1 - pA;
          const [wa, wb] = norm(serving === 0 ? a + 1 : a, serving === 1 ? b + 1 : b);
          for (let server = 1; server <= 2; server++) {
            const lose = server === 1 ? value(a, b, serving, 2) : value(a, b, 1 - serving, 1);
            const next = q * value(wa, wb, serving, server) + (1 - q) * lose;
            const i = at(a, b, serving, server);
            delta = Math.max(delta, Math.abs(next - (v[i] as number)));
            v[i] = next;
          }
        }
      }
    }
    if (delta < 1e-14) break;
  }
  return v[at(0, 0, 0, 2)] as number;
}
