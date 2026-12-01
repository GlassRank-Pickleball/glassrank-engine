import { describe, expect, it } from "vitest";
import { estimateChange, gameRows, jordanNight, oneGame, predictGap, ratingChange, rule, scoreProblem, workedExamples } from "./scenarios";

describe("worked examples", () => {
  const ex = workedExamples();

  it("Jordan's good night as a settled player", () => {
    expect(ex.night.change).toBeCloseTo(0.025, 3);
    expect(ex.night.moved).toBeCloseTo(0.0205, 3);
    expect(ex.night.gamesWon).toBe(2);
    expect(ex.games.map((g) => g.score)).toEqual(["11–6", "11–9", "8–11"]);
  });

  it("matches the rule each example illustrates", () => {
    expect(rule(ex.nights.settled.good, "upward_bias").fired).toBe(true);
    expect(rule(ex.nights.settled.bad, "decline_damping").fired).toBe(true);
    expect(rule(ex.nights.returning.bad, "returning_protection").fired).toBe(true);
    expect(rule(ex.nights.returning.great, "large_gain_hold").fired).toBe(true);
    expect(ex.nights.returning.great.state.heldGain).toBeGreaterThan(0);
    expect(ex.nights.new.good.state.provisional).not.toBeNull();
    expect(ratingChange(ex.nights.new.bad)).toBeCloseTo(estimateChange(ex.nights.new.bad), 9);
  });

  it("draws the curve from the same engine that rated the games", () => {
    for (const g of ex.games) expect(Math.abs(predictGap(g.gap).share - g.expected)).toBeLessThan(0.002);
    expect(gameRows(jordanNight("settled", "good"), "good")).toEqual(ex.games);
  });

  it("tapers the bad night after earlier drops", () => {
    expect(ex.taper.rule.fired).toBe(true);
    expect(-ex.taper.rule.after).toBeLessThan(-ex.taper.rule.before);
  });

  it("rates one game, and explains impossible scores", () => {
    const r = oneGame({ you: 3.5, partner: 3.4, opp1: 3.7, opp2: 3.6, pointsFor: 11, pointsAgainst: 9, kind: "settled" });
    expect(r.ok).toBe(true);
    const bad = oneGame({ you: 3.5, partner: 3.4, opp1: 3.7, opp2: 3.6, pointsFor: 11, pointsAgainst: 10, kind: "settled" });
    expect(bad).toEqual({ ok: false, message: "The winner needs to be 2 points ahead." });
    expect(scoreProblem(12, 10)).toBeNull();
    expect(scoreProblem(13, 10)).not.toBeNull();
    expect(scoreProblem(9, 7)).not.toBeNull();
  });
});
