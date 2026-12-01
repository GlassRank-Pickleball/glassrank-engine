import { describe, expect, it } from "vitest";
import { runWorld } from "./harness";
import { computeReport } from "./metrics";
import { ELO_BASELINE, GLASSRANK, scheduleOf } from "./policies";
import { DEFAULT_SCENARIO } from "./scenario";
import { generateWorld } from "./world";

const scenario = { ...DEFAULT_SCENARIO, weeks: 26 };
const world = generateWorld(scenario);
const from = "2026-01-05T00:00:00Z";

describe("runWorld", () => {
  const run = runWorld("glassrank", world, scheduleOf(GLASSRANK, from));

  it("predicts every game and rates every appearance", () => {
    const games = world.events.reduce((n, e) => n + e.matches.reduce((g, m) => g + m.games.length, 0), 0);
    expect(run.games).toHaveLength(games);
    const appearances = world.events.reduce((n, e) => n + new Set(e.matches.flatMap((m) => m.teams.flat())).size, 0);
    expect(run.playerEvents).toHaveLength(appearances);
    for (const g of run.games) expect(g.predicted > 0 && g.predicted < 1).toBe(true);
  });

  it("is deterministic", () => {
    const again = runWorld("glassrank", world, scheduleOf(GLASSRANK, from));
    expect(again.finalStates).toEqual(run.finalStates);
  });

  it("produces a report that beats a coin flip", () => {
    const report = computeReport(run, scenario.weeks * 7);
    expect(report.calibration.logLoss).toBeLessThan(Math.log(2));
    expect(report.overall.n).toBeGreaterThan(0);
    expect(report.driftByQuarter).toHaveLength(2);
  });

  it("after the provisional period, tapers drops past the taper start", () => {
    const tapered = runWorld("glassrank", world, scheduleOf(GLASSRANK, from));
    const { startsAt, halfAfter, windowDays } = GLASSRANK.rules.declineTaper;
    // Even a fall across the whole scale inside one window drops at most this much.
    const scaleRange = GLASSRANK.scale.max - GLASSRANK.scale.min;
    const bound = startsAt + halfAfter * (Math.sqrt(1 + (2 * scaleRange) / halfAfter) - 1);
    const drops = new Map<string, { day: number; amount: number }[]>();
    for (const r of [...tapered.playerEvents].sort((a, b) => a.day - b.day)) {
      const mine = drops.get(r.playerId) ?? [];
      drops.set(r.playerId, mine);
      if (r.ratingAfter < r.ratingBefore) mine.push({ day: r.day, amount: r.ratingBefore - r.ratingAfter });
      if (r.eventNumber <= GLASSRANK.rules.provisionalPeriod.events) continue;
      const inWindow = mine.filter((d) => d.day > r.day - windowDays).reduce((s, d) => s + d.amount, 0);
      expect(inWindow).toBeLessThanOrEqual(bound + 1e-9);
    }
    const elo = runWorld("elo", world, scheduleOf(ELO_BASELINE, from));
    expect(elo.games.map((g) => g.outcome)).toEqual(tapered.games.map((g) => g.outcome));
  });
});
