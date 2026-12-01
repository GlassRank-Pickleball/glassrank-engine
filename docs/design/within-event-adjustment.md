# Within-event adjustment: tested, not adopted

Status: explored Dec 2026, not adopted. Kept for later exploration.

## The idea

USA Table Tennis rates a tournament in passes. In the first pass, a player
whose rating rises a lot (about 50+ points, depending on the version) is
treated as underrated, and their pre-tournament rating is raised before the
final pass. Everyone who lost to them is then rated against the higher number,
so those losses cost less. The adjusted rating is never below the
pre-tournament rating.

The question: would GlassRank gain from the same step, so that players who
lose to an underrated player are not penalized as if the loss were an upset?

Sources:

- [USATT Ratings Calculation Explained (PDF)](https://assets.contentstack.io/v3/assets/blteb7d012fc7ebef7f/blt1e29f1ba852bd866/6921425cd6ca225f5e375a3a/USATT_Ratings_Calculation_Explained.pdf)
- [USA Table Tennis rating system (archive)](https://archive.teamusa.com/usa-table-tennis/ratings/rating-system.html)
- [A guide to USATT ratings](https://usatt.simplycompete.com/info/ratings)

## Why GlassRank needs it less

GlassRank already softens a loss to someone who is better than their rating:

- Doubles: a loss is shared between partners, which halves each player's
  share of the surprise.
- Points share counts alongside the win, so a close loss costs little.
- Drops are damped (0.6×) and happen only after an event whose evidence went
  below expectation overall, with a cap per 30 days.
- Results against high-uncertainty opponents (new or returning players) are
  already discounted by the uncertainty attenuation.
- `dynamicsSigma` and the upward bias let improving players catch up on their
  own.

Worked example (v1 policy, settled 3.50 player at σ 0.30, 3.50 partner, loses
3–11 to a team that includes a player rated 3.50 but truly 4.0):

| | Evidence change | Rating change |
| --- | ---: | ---: |
| GlassRank today | −0.028 | −0.017 |
| If the opponent's 4.0 were already known | −0.019 | −0.011 |

The most an adjustment could save here is about 0.006 per game. USATT needs it
more: singles Elo with large point exchanges and no damping.

## Experiment

A prototype in `rateUnchecked` ran `updatePlayer` once for every player,
flagged players whose evidence moved by at least a threshold, raised their
pre-event estimate, and then rated everyone else against the adjusted
estimates (each player still saw their own original estimate). Variants:

- **up:** raise players who gained ≥ 0.15 or ≥ 0.10 (the USATT shape).
- **symmetric:** also lower players who dropped by the same amount.
- **half share:** raise by half the first-pass move.
- **widen:** instead of moving the estimate, add uncertainty
  (σ² + k·move², k = 4 or 16), so opponents' results against them count for
  less.

All runs: `GLASSRANK` v1 policy, seeds 1–5, averaged. "Opponents" are the
opponents of players whose true skill was at least 0.4 above their rating.

Default world:

| Variant | Log loss | RMSE | Final drift | Improvers | New players | Returners | Favored by inflating host | Largest drop | Opponents' change per event |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| off | 0.6458 | 0.2145 | −0.139 | −0.226 | −0.193 | +0.125 | +0.208 | 0.485 | −0.0077 |
| up 0.15 | 0.6458 | 0.2069 | −0.122 | −0.209 | −0.179 | +0.141 | +0.220 | 0.482 | −0.0075 |
| up 0.10 | 0.6458 | 0.2005 | −0.104 | −0.193 | −0.164 | +0.154 | +0.232 | 0.478 | −0.0074 |

Symmetric ≈ off; half share at 0.10 ≈ up 0.15.

RMSE in other community mixes (off → up 0.15 → up 0.10):

| Mix | RMSE |
| --- | --- |
| Mature | 0.1569 → 0.1625 → 0.1694 (worse; every bias shifts up 0.015–0.035) |
| Overclaiming | 0.2064 → 0.2139 → 0.2216 (worse) |
| Growing | 0.3541 → 0.3428 → 0.3306 (better) |

Widen (symmetric, threshold 0.10, k = 4 / 16): default RMSE 0.2145 → 0.2142 →
0.2138, largest drop 0.485 → 0.477 → 0.468; mature world essentially neutral
(0.1569 → 0.1573).

## Findings

- The targeted effect is tiny: opponents of underrated players lose about
  0.0003–0.001 less per event.
- Prediction (log loss) does not change in any variant.
- The "up" variants act as a uniform inflation. They help only where ratings
  drift low (default, growing) and hurt where they don't (mature,
  overclaiming). This is the same trap `policy-v1-proposal.md` rejected: a
  rule that patches one community's drift. Drift should be handled on its own
  (`community-drift.md`).
- Side effects: players favored by an inflating host and returners end up
  slightly more overrated.
- Widen is close to neutral; not worth the complexity.

Decision: do not adopt now.

## When to look again

- **Tournament-heavy play.** These runs used the v1 round-robin world (league
  nights). In tournaments a player can play 8+ games in one event, so an
  underrated player can do more collateral damage per event. Test in the v2
  world with tournament events.
- **Real results.** Pilot data would show how often a truly underrated player
  sweeps an event, and how much their opponents actually lose.
- If adopted, it must stay pure and deterministic, run through the same path
  as forecasts, have its threshold and share in the policy config, and show
  the adjustment in each affected opponent's receipt.

## Prototype diff

The experiment was gated on a global for quick testing and is not engine
quality (no policy config, no receipt entries). It applies to
`packages/engine/src/rate.ts` as of commit 54b53ed:

```diff
@@ -164,6 +164,31 @@ export function rateUnchecked(request: RateRequest): RateResponse {
   }
 
   const games = gamesByPlayer(event, policy);
+  // EXPERIMENT (not for commit): table-tennis-style within-event adjustment.
+  const adj = (globalThis as any).__GR_ADJ as { threshold: number; symmetric: boolean; share?: number } | undefined;
+  const adjusted = new Map<string, Map<string, Estimate>>();
+  if (adj !== undefined) {
+    for (const [d, m] of estimates) adjusted.set(d, new Map(m));
+    for (const [k, s] of pre) {
+      const pg = games.get(k) ?? [];
+      if (pg.length === 0) continue;
+      const ev = updatePlayer(config, s.playerId, pg, estimates.get(s.discipline)!);
+      const move = ev.mu - s.mu;
+      if (move >= adj.threshold || (adj.symmetric && move <= -adj.threshold)) {
+        const e = estimates.get(s.discipline)!.get(s.playerId)!;
+        adjusted.get(s.discipline)!.set(s.playerId, (adj as any).widen ? { mu: e.mu, sigma: Math.sqrt(e.sigma * e.sigma + move * move * (adj as any).widen) } : { mu: s.mu + (adj.share ?? 1) * move, sigma: e.sigma });
+      }
+    }
+  }
+  const viewFor = (s: PreState): Map<string, Estimate> => {
+    const base = estimates.get(s.discipline)!;
+    if (adj === undefined) return base;
+    const m = adjusted.get(s.discipline)!;
+    if (m.get(s.playerId) === base.get(s.playerId)) return m;
+    const own = new Map(m);
+    own.set(s.playerId, base.get(s.playerId)!);
+    return own;
+  };
   const states: RatingState[] = [];
   const receipts: Receipt[] = [];
 
@@ -172,7 +197,7 @@ export function rateUnchecked(request: RateRequest): RateResponse {
     const w = widened.get(k)!;
     const returning = !s.isNew && w.daysAway >= policy.base.rules.returningProtection.awayDays;
     const protectedEvents = returning ? policy.base.rules.returningProtection.events : s.protectedEventsRemaining;
-    const evidence = updatePlayer(config, s.playerId, playerGames, estimates.get(s.discipline)!);
+    const evidence = updatePlayer(config, s.playerId, playerGames, viewFor(s));
     const played = playerGames.length > 0;
 
     const rules = played
```
