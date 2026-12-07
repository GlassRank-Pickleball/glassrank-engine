/**
 * Singles and doubles are different games, so they are separate ratings: a
 * player has one rating state per discipline, and results in one never move
 * the other. Mixed doubles counts as doubles.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { RateResponse, hashCanonical, parse, type EventInput, type Match, type PolicyConfig, type Prior } from "@glassrank/schema";
import { describe, expect, it } from "vitest";
import { predict, rate, replay } from "./index";

const fixtures = join(import.meta.dirname, "../../schema/fixtures");
const load = (f: string): any => JSON.parse(readFileSync(join(fixtures, f), "utf8"));

const base = load("rate-request.json");
const policy: PolicyConfig = load("policy.json");
const doublesPriors: Prior[] = base.priors;
const singlesSeed = (playerId: string, rating: number): Prior => ({
  kind: "seed",
  seed: { source: "self", playerId, discipline: "singles", rating, recordedAt: "2026-11-01T00:00:00Z" },
});
// Ava is the weaker doubles player of the two but the stronger singles player.
const singlesPriors = [singlesSeed("p-ava", 4.0), singlesSeed("p-ben", 3.0)];

const singlesMatch: Match = {
  matchId: "s1",
  teams: [["p-ava"], ["p-ben"]],
  gameFormat: { target: 11, winBy: 2, scoring: "side_out" },
  games: [{ score: [11, 1] }, { score: [11, 0] }],
  trust: { weight: 1, voided: false },
};
const request = (event: EventInput, priors: readonly Prior[]) => ({ schemaVersion: "0.1.0", priors, event, policy: { base: policy, overlay: null } });
const withoutProvenance = (states: readonly { lastUpdate: unknown }[]) => states.map((s) => ({ ...s, lastUpdate: null }));
const only = (discipline: string, states: readonly any[]) => states.filter((s) => s.discipline === discipline);

describe("separate singles and doubles ratings", () => {
  const doublesOnly = rate(request(base.event, doublesPriors));
  const mixed = rate(request({ ...base.event, matches: [...base.event.matches, singlesMatch] }, [...doublesPriors, ...singlesPriors]));

  it("keeps one state and one receipt per player per discipline", () => {
    const check = parse(RateResponse, mixed);
    expect(check.ok ? [] : check.issues.slice(0, 5)).toEqual([]);
    expect(mixed.states.map((s) => `${s.discipline}:${s.playerId}`)).toEqual([
      "doubles:p-ava",
      "doubles:p-ben",
      "doubles:p-cam",
      "doubles:p-dee",
      "singles:p-ava",
      "singles:p-ben",
    ]);
    expect(mixed.receipts.map((r) => `${r.discipline}:${r.playerId}`)).toEqual(mixed.states.map((s) => `${s.discipline}:${s.playerId}`));
    // Ava won the singles match by more than expected, so her singles estimate rose and Ben's fell.
    const [ava, ben] = only("singles", mixed.states);
    expect(ava.evidence.mu).toBeGreaterThan(4.0);
    expect(ben.evidence.mu).toBeLessThan(3.0);
  });

  it("a singles match never moves a doubles rating", () => {
    expect(hashCanonical(withoutProvenance(only("doubles", mixed.states)))).toBe(hashCanonical(withoutProvenance(doublesOnly.states)));
  });

  it("a doubles match never moves a singles rating", () => {
    const singlesOnly = rate(request({ ...base.event, matches: [singlesMatch] }, singlesPriors));
    expect(hashCanonical(withoutProvenance(only("singles", mixed.states)))).toBe(hashCanonical(withoutProvenance(singlesOnly.states)));
  });

  it("singles receipts only see singles games", () => {
    for (const r of only("singles", mixed.receipts)) {
      expect(r.technical.games.map((g: any) => g.matchId)).toEqual(["s1", "s1"]);
      expect(r.summary.gamesPlayed).toBe(2);
    }
    for (const r of only("doubles", mixed.receipts)) expect(r.technical.games.some((g: any) => g.matchId === "s1")).toBe(false);
  });

  it("a doubles rating cannot stand in for a missing singles one", () => {
    const event = { ...base.event, matches: [singlesMatch] };
    const avaBen = doublesPriors.filter((p) => p.kind === "state" && ["p-ava", "p-ben"].includes(p.state.playerId));
    expect(() => rate(request(event, avaBen))).toThrow(/missing prior for p-ava \(singles\)/);
  });

  it("predicts a singles game from singles ratings", () => {
    const at = "2026-11-21T14:00:00Z";
    const gameFormat = { target: 11, winBy: 2, scoring: "side_out" };
    const priors = mixed.states.map((state) => ({ kind: "state", state }));
    const singles = predict({ schemaVersion: "0.1.0", at, priors: priors.filter((p) => p.state.discipline === "singles"), teams: [["p-ava"], ["p-ben"]], gameFormat, policy: { base: policy, overlay: null } });
    // Ava is favored in singles even though Ben has the higher doubles rating.
    expect(singles.prediction.gameWinProbability).toBeGreaterThan(0.5);
    const doubles = (id: string) => mixed.states.find((s) => s.discipline === "doubles" && s.playerId === id)!.rating;
    expect(doubles("p-ava")).toBeLessThan(doubles("p-ben"));
  });

  it("replay starts a player's first singles rating from the default, not from doubles", () => {
    const singlesNight: EventInput = { ...base.event, eventId: "evt-singles", occurredAt: "2026-11-21T14:00:00Z", matches: [singlesMatch] };
    const out = replay({
      schemaVersion: "0.1.0",
      initial: doublesPriors,
      events: [base.event, singlesNight],
      schedule: { schemaVersion: "0.1.0", policies: [{ effectiveFrom: "2026-01-01T00:00:00Z", policy }], overlays: [] },
    });
    expect(hashCanonical(withoutProvenance(only("doubles", out.states)))).toBe(hashCanonical(withoutProvenance(doublesOnly.states)));
    const singles = only("singles", out.states);
    expect(singles.map((s) => s.playerId)).toEqual(["p-ava", "p-ben"]);
    for (const s of singles) {
      expect(s.origin.source).toBe("policy_default");
      expect(s.counts.events).toBe(1);
    }
  });
});
