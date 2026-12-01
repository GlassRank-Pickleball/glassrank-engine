/**
 * Worked examples for the "How ratings change" page. Every number on that page
 * comes from here, and everything here comes from running the open-source
 * engine on made-up players under the proposed v1 policy, so the page can't
 * drift from what the engine does.
 *
 * The cast: Jordan plays a three-match league night (one game to 11 per
 * match), partnering each of Alex, Casey, and Riley once.
 */
import { predict, rate } from "@glassrank/engine";
import type { Match, PolicyConfig, Prior, RateRequest, Receipt, RatingState, RuleApplication, RuleName } from "@glassrank/schema";
import { SCHEMA_VERSION } from "@glassrank/schema";
import { GLASSRANK } from "@glassrank/sim";

export const POLICY: PolicyConfig = GLASSRANK;
const ZERO_HASH = `sha256:${"0".repeat(64)}`;
const NIGHT_AT = "2026-11-10T23:00:00Z";
const LAST_WEEK = "2026-11-03T23:00:00Z";
/** Four months before the night: 120 days away. */
const FOUR_MONTHS_AGO = "2026-07-13T23:00:00Z";
export const SETTLED_SIGMA = 0.3;
const GAME = { target: 11, winBy: 2, scoring: "side_out" } as const;

export type Kind = "settled" | "returning" | "new";
export type Night = "good" | "bad" | "great";
export const KINDS: readonly Kind[] = ["settled", "returning", "new"];
export const NIGHTS: readonly Night[] = ["good", "bad", "great"];

export const CAST = { jordan: 3.5, alex: 3.7, casey: 3.4, riley: 3.6 } as const;
type Name = keyof typeof CAST;
const NAMES: Record<Name, string> = { jordan: "Jordan", alex: "Alex", casey: "Casey", riley: "Riley" };

/** Jordan's three pairings, and the score of Jordan's team in each, by night. */
const PAIRINGS: readonly { partner: Name; opponents: readonly [Name, Name] }[] = [
  { partner: "alex", opponents: ["casey", "riley"] },
  { partner: "casey", opponents: ["alex", "riley"] },
  { partner: "riley", opponents: ["alex", "casey"] },
];
const SCORES: Record<Night, readonly (readonly [number, number])[]> = {
  good: [[11, 6], [11, 9], [8, 11]],
  bad: [[5, 11], [4, 11], [7, 11]],
  great: [[11, 2], [11, 4], [11, 3]],
};

function settledState(playerId: string, rating: number, lastPlayedAt = LAST_WEEK, sigma = SETTLED_SIGMA, recentDeclines: RatingState["recentDeclines"] = []): Prior {
  return {
    kind: "state",
    state: {
      schemaVersion: SCHEMA_VERSION,
      playerId,
      discipline: "doubles",
      rating,
      evidence: { mu: rating, sigma },
      heldGain: 0,
      provisional: null,
      protectedEventsRemaining: 0,
      recentDeclines,
      counts: { events: 30, matches: 90, games: 90 },
      origin: { source: "host", rating },
      firstRatedAt: "2026-01-06T23:00:00Z",
      lastPlayedAt,
      lastUpdate: { eventId: "earlier", engineVersion: "0.1.0", policyId: POLICY.policyId, policyHash: ZERO_HASH, inputHash: ZERO_HASH },
    },
  };
}

function selfSeed(playerId: string, rating: number): Prior {
  return { kind: "seed", seed: { source: "self", playerId, discipline: "doubles", rating, recordedAt: "2026-11-01T00:00:00Z" } };
}

function youPrior(kind: Kind, playerId: string, rating: number, recentDeclines: RatingState["recentDeclines"] = []): Prior {
  if (kind === "new") return selfSeed(playerId, rating);
  return settledState(playerId, rating, kind === "returning" ? FOUR_MONTHS_AGO : LAST_WEEK, SETTLED_SIGMA, recentDeclines);
}

const priorId = (p: Prior) => (p.kind === "state" ? p.state.playerId : p.seed.playerId);
const byId = (a: Prior, b: Prior) => (priorId(a) < priorId(b) ? -1 : priorId(a) > priorId(b) ? 1 : 0);

function match(matchId: string, a: readonly string[], b: readonly string[], score: readonly [number, number]): Match {
  return { matchId, teams: [[...a], [...b]], gameFormat: GAME, games: [{ score: [score[0], score[1]] }], trust: { weight: 1, voided: false } };
}

function request(priors: Prior[], matches: Match[], eventId: string): RateRequest {
  return {
    schemaVersion: SCHEMA_VERSION,
    priors: [...priors].sort(byId),
    event: {
      schemaVersion: SCHEMA_VERSION,
      eventId,
      occurredAt: NIGHT_AT,
      format: "round_robin",
      label: "Tuesday league night (made up)",
      source: { hostId: "made-up-host", tier: "verified_host" },
      matches,
    },
    policy: { base: POLICY, overlay: null },
  };
}

export interface Rated {
  readonly receipt: Receipt;
  readonly state: RatingState;
}

function ratedFor(req: RateRequest, playerId: string): Rated {
  const res = rate(req);
  return { receipt: res.receipts.find((r) => r.playerId === playerId)!, state: res.states.find((s) => s.playerId === playerId)! };
}

/** Jordan's night, for a settled, returning, or brand-new Jordan. */
export function jordanNight(kind: Kind, night: Night, recentDeclines: RatingState["recentDeclines"] = []): Rated {
  const priors = [youPrior(kind, "jordan", CAST.jordan, recentDeclines), settledState("alex", CAST.alex), settledState("casey", CAST.casey), settledState("riley", CAST.riley)];
  const matches = PAIRINGS.map((p, i) => match(`m${i + 1}`, ["jordan", p.partner], p.opponents, SCORES[night][i]!));
  return ratedFor(request(priors, matches, `jordan-${kind}-${night}`), "jordan");
}

export interface GameRow {
  readonly score: string;
  readonly partner: string;
  readonly opponents: string;
  readonly gap: number;
  readonly expected: number;
  readonly got: number;
  readonly moved: number;
}

/** The per-game table for a night, read from the receipt. */
export function gameRows(r: Rated, night: Night): GameRow[] {
  return r.receipt.technical.games.map((g, i) => {
    const p = PAIRINGS[i]!;
    const ours = (CAST.jordan + CAST[p.partner]) / 2;
    const theirs = (CAST[p.opponents[0]] + CAST[p.opponents[1]]) / 2;
    const [a, b] = SCORES[night][i]!;
    return {
      score: `${a}–${b}`,
      partner: NAMES[p.partner],
      opponents: `${NAMES[p.opponents[0]]} and ${NAMES[p.opponents[1]]}`,
      gap: ours - theirs,
      expected: g.expectedShare,
      got: g.actualShare,
      moved: g.contribution,
    };
  });
}

/** The engine's prediction for one game between two teams whose averages differ by `gap`, everyone settled. */
export function predictGap(gap: number, sigma = SETTLED_SIGMA): { win: number; share: number } {
  const mid = 3.5;
  const priors = [
    settledState("a1", mid + gap / 2, LAST_WEEK, sigma),
    settledState("a2", mid + gap / 2, LAST_WEEK, sigma),
    settledState("b1", mid - gap / 2, LAST_WEEK, sigma),
    settledState("b2", mid - gap / 2, LAST_WEEK, sigma),
  ];
  const res = predict({ schemaVersion: SCHEMA_VERSION, at: NIGHT_AT, priors, teams: [["a1", "a2"], ["b1", "b2"]], gameFormat: GAME, policy: { base: POLICY, overlay: null } });
  return { win: res.prediction.gameWinProbability, share: res.prediction.expectedPointShare };
}

export const rule = (r: Rated, name: RuleName): RuleApplication => r.receipt.technical.rules.find((a) => a.rule === name)!;
export const ratingChange = (r: Rated) => r.state.rating - r.receipt.before.rating;
export const estimateChange = (r: Rated) => r.receipt.technical.evidenceDelta.mu;
export const sigmaUsed = (r: Rated) => r.receipt.technical.sigmaWidening.sigmaAfter;

/** Drops earlier in the month for the taper example: 0.12 two weeks ago and 0.10 last week. */
export const TAPER_EARLIER = [
  { at: "2026-10-27T23:00:00Z", eventId: "earlier-1", amount: 0.12 },
  { at: LAST_WEEK, eventId: "earlier-2", amount: 0.1 },
] as const;

/** Everything the page shows, computed once. */
export function workedExamples() {
  const nights = Object.fromEntries(KINDS.map((k) => [k, Object.fromEntries(NIGHTS.map((n) => [n, jordanNight(k, n)]))])) as Record<Kind, Record<Night, Rated>>;
  const good = nights.settled.good;
  const taper = jordanNight("settled", "bad", [...TAPER_EARLIER]);
  return {
    nights,
    games: gameRows(good, "good"),
    night: {
      expected: good.receipt.summary.expectedPointShare,
      got: good.receipt.summary.actualPointShare,
      gamesWon: good.receipt.summary.gamesWon,
      moved: estimateChange(good),
      change: ratingChange(good),
      before: good.receipt.before.rating,
      after: good.state.rating,
      bonus: ratingChange(good) - estimateChange(good),
    },
    taper: { earlier: TAPER_EARLIER.map((d) => d.amount), rule: rule(taper, "decline_taper") },
    halfGap: predictGap(0.5),
    returningSigma: sigmaUsed(nights.returning.good),
    newSigma: sigmaUsed(nights.new.good),
  };
}

export type WorkedExamples = ReturnType<typeof workedExamples>;

// The calculator ------------------------------------------------------------

export interface OneGameInput {
  readonly you: number;
  readonly partner: number;
  readonly opp1: number;
  readonly opp2: number;
  readonly pointsFor: number;
  readonly pointsAgainst: number;
  readonly kind: Kind;
}

export type OneGameResult =
  | { readonly ok: true; readonly rated: Rated; readonly gap: number; readonly expected: number; readonly got: number; readonly win: number }
  | { readonly ok: false; readonly message: string };

/** Rate a one-game event for "you" with the real engine. Invalid scores come back as a message. */
export function oneGame(input: OneGameInput): OneGameResult {
  const problem = scoreProblem(input.pointsFor, input.pointsAgainst);
  if (problem !== null) return { ok: false, message: problem };
  const priors = [youPrior(input.kind, "you", input.you), settledState("partner", input.partner), settledState("opp1", input.opp1), settledState("opp2", input.opp2)];
  const req = request(priors, [match("m1", ["you", "partner"], ["opp1", "opp2"], [input.pointsFor, input.pointsAgainst])], "one-game");
  try {
    const rated = ratedFor(req, "you");
    const g = rated.receipt.technical.games[0]!;
    return {
      ok: true,
      rated,
      gap: (input.you + input.partner) / 2 - (input.opp1 + input.opp2) / 2,
      expected: g.expectedShare,
      got: g.actualShare,
      win: predictTeams(priors).win,
    };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : String(e) };
  }
}

function predictTeams(priors: Prior[]): { win: number } {
  const res = predict({
    schemaVersion: SCHEMA_VERSION,
    at: NIGHT_AT,
    priors: [...priors].sort(byId),
    teams: [["you", "partner"], ["opp1", "opp2"]],
    gameFormat: GAME,
    policy: { base: POLICY, overlay: null },
  });
  return { win: res.prediction.gameWinProbability };
}

/** A plain-language reason a score can't be a finished game to 11, win by 2. */
export function scoreProblem(a: number, b: number): string | null {
  if (!Number.isInteger(a) || !Number.isInteger(b) || a < 0 || b < 0) return "Scores must be whole numbers, 0 or more.";
  const hi = Math.max(a, b);
  const lo = Math.min(a, b);
  if (hi < 11) return "A game ends when one team reaches 11.";
  if (hi - lo < 2) return "The winner needs to be 2 points ahead.";
  if (hi > 11 && hi - lo !== 2) return "Past 11, a game ends as soon as one team is 2 ahead.";
  return null;
}
