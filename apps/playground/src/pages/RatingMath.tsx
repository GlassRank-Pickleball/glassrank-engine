/**
 * "How ratings change": the detailed companion to How it works. Every number
 * is computed in the visitor's browser by the open-source engine (see
 * math/scenarios.ts), on made-up players, under the proposed v1 policy.
 */
import { formatDelta, formatRange, formatRating } from "@glassrank/design";
import { useMemo } from "react";
import { CurveChart, RangeBars } from "../math/charts";
import { OneGame } from "../math/OneGame";
import { type Kind, type Night, POLICY, SETTLED_SIGMA, estimateChange, ratingChange, rule, workedExamples } from "../math/scenarios";
import { SOURCE_URL } from "../links";
import { Link } from "../router";

const R = POLICY.rules;
const E = POLICY.evidence as { winScale: number; shareScale: number; marginWeight: number; dynamicsSigma: number; sigmaFloor: number };
const pct = (x: number) => `${Math.round(x * 100)}%`;
const pct1 = (x: number) => `${(x * 100).toFixed(1)}%`;
const signedPct = (x: number) => `${x > 0 ? "+" : x < 0 ? "−" : ""}${Math.abs(x * 100).toFixed(1)}%`;
const two = (x: number) => x.toFixed(2);
const tone = (x: number) => (x > 5e-4 ? "math__up" : x < -5e-4 ? "math__down" : "");
const times = (x: number) => (x === 0.5 ? "halved" : `cut to ${pct(x)}`);

const KIND_HEAD: Record<Kind, readonly [string, string]> = { settled: ["Settled", ""], returning: ["Back after", "4 months"], new: ["First", "night"] };
const NIGHT_ROWS: readonly { night: Night; label: string }[] = [
  { night: "good", label: "Good" },
  { night: "bad", label: "Bad" },
  { night: "great", label: "Great" },
];

export function RatingMath() {
  const ex = useMemo(() => workedExamples(), []);
  const n = ex.nights;
  const nightNote = (night: Night) => {
    const s = n.settled[night].receipt.summary;
    return `${s.gamesWon} of ${s.gamesPlayed}, ${pct(s.actualPointShare)} of points`;
  };
  const hold = rule(n.returning.great, "large_gain_hold");
  const returning = n.returning.bad;
  const firstNight = n.new.good.state.provisional!;
  const taper = ex.taper.rule;

  return (
    <div className="math">
      <p className="status-note">
        <strong>Proposed, not adopted.</strong> These are the proposed GlassRank v1 settings, tested on simulations only. Jordan and everyone
        else here is made up; every number is computed by the real engine in your browser.
      </p>

      <header className="math__hero">
        <div className="page math__hero-inner">
          <div className="stack-sm">
            <Link to="/how-it-works" className="math__back">
              ← How it works
            </Link>
            <span className="eyebrow">How it works, in detail</span>
            <h1 className="t-display-lg">How a rating changes</h1>
            <p className="t-body-lg lede">
              Follow one made-up player, Jordan, through one league night: what the ratings expected, what happened, how far that moved
              Jordan's estimate, and what the community rules did with it. No math background needed; the exact formulas are there if you want
              them.
            </p>
          </div>
          <aside className="math__receipt" aria-label="Jordan's receipt for one league night">
            <div className="math__receipt-head">
              <div>
                <h2 className="t-title">Jordan's Tuesday league night</h2>
                <p className="t-small muted">Made-up players, one game to 11 per match</p>
              </div>
              <span className={`math__receipt-big mono ${tone(ex.night.change)}`}>{formatDelta(ex.night.change)}</span>
            </div>
            <ul className="plain math__receipt-lines">
              {ex.games.map((g) => (
                <li key={g.score}>
                  <span>
                    With {g.partner}, {g.got > 0.5 ? "beat" : "lost to"} {g.opponents}
                  </span>
                  <span className="mono">{g.score}</span>
                </li>
              ))}
              <li>
                <span>
                  Points won: expected {pct(ex.night.expected)}, got {pct(ex.night.got)}
                </span>
                <span className={`mono ${tone(ex.night.got - ex.night.expected)}`}>{ex.night.got >= ex.night.expected ? "better" : "worse"}</span>
              </li>
              <li>
                <span>Estimate of Jordan's skill moved</span>
                <span className={`mono ${tone(ex.night.moved)}`}>{formatDelta(ex.night.moved)}</span>
              </li>
              <li>
                <span>Rule: gains count in full, plus {pct(R.upwardBias.gainMultiplier - 1)}</span>
                <span className={`mono ${tone(ex.night.bonus)}`}>{formatDelta(ex.night.bonus)}</span>
              </li>
            </ul>
            <div className="math__receipt-foot">
              <span className="muted">Rating</span>
              <b className="mono">
                {formatRating(ex.night.before)} → {formatRating(ex.night.after)}
              </b>
            </div>
          </aside>
        </div>
        <div className="page">
          <ol className="plain math__flow" aria-label="The four steps">
            <li>
              <h3>Expect</h3>
              <p>Before any game, the ratings predict how many points each team should win.</p>
              <span className="mono">Jordan: about {pct(ex.night.expected)} of points</span>
            </li>
            <li>
              <h3>Compare</h3>
              <p>Each game's real result minus the prediction is the surprise.</p>
              <span className="mono">Got {pct(ex.night.got)}: a small surprise up</span>
            </li>
            <li>
              <h3>Move</h3>
              <p>The estimate moves by the surprise, scaled by how unsure the engine is.</p>
              <span className="mono">{formatDelta(ex.night.moved)} for a settled player</span>
            </li>
            <li>
              <h3>Apply the rules</h3>
              <p>Published rules shape the change: gains apply readily, drops slowly.</p>
              <span className="mono">{formatDelta(ex.night.change)} on the rating</span>
            </li>
          </ol>
        </div>
      </header>

      <section className="band band--sunken" aria-labelledby="two-title">
        <div className="page split split--top">
          <div className="stack-sm">
            <h2 id="two-title" className="t-heading">
              Two numbers behind every rating
            </h2>
            <p>
              The engine keeps a <b>best estimate</b> of your skill and an <b>uncertainty</b>: how far off that estimate could reasonably be.
              Your displayed rating follows the estimate, shaped by the rules further down.
            </p>
            <p>
              Uncertainty is what makes new players move fast and settled players move slowly. It shrinks a little with every game you play. It
              also grows a little before every event, so a player who is improving never gets stuck at an old level.
            </p>
            <p>
              After {POLICY.inactivity.graceDays} days without playing, uncertainty grows by {POLICY.inactivity.sigmaGrowthPerDay} a day, up to{" "}
              {two(POLICY.inactivity.sigmaMax)}. Your rating itself never decays while you're away. Instead, your first results back count for
              more, so you find your level quickly.
            </p>
          </div>
          <div className="math__panel stack-sm">
            <h3 className="t-title">Three players, same {two(ex.night.before)} estimate</h3>
            <RangeBars
              center={ex.night.before}
              rows={[
                { label: "Settled player", sigma: SETTLED_SIGMA },
                { label: "Back after 4 months", sigma: ex.returningSigma },
                { label: "First event, self-reported", sigma: ex.newSigma },
              ]}
            />
            <p className="t-small muted">
              Bars show the estimate plus or minus one uncertainty, as the engine sees each player at the start of the night. A brand-new
              player who reports their own level starts at ±{two(ex.newSigma)}.
            </p>
          </div>
        </div>
      </section>

      <section className="band" aria-labelledby="exp-title">
        <div className="page split split--top">
          <div className="stack-sm">
            <h2 id="exp-title" className="t-heading">
              Step 1: What the ratings expected
            </h2>
            <p>
              In doubles, each team's strength is the average of its two players' estimates. The <b>gap</b> is your team's average minus
              theirs.
            </p>
            <p>
              The gap turns into two predictions along an S-shaped curve: your share of the points, and your chance of winning the game. Even
              teams are 50/50. A team 0.50 better is expected to win about {pct(ex.halfGap.share)} of points and {pct(ex.halfGap.win)} of
              games. The curve flattens at the ends, so no result is ever treated as certain.
            </p>
            <p>
              When the engine is unsure about the other players, it pulls these predictions slightly toward 50/50. A surprising result against
              people it knows little about tells it less.
            </p>
            <p className="t-small muted">
              The dots are Jordan's three games: the small dot is what was expected, the large dot is what happened, and the line between them
              is the surprise.
            </p>
          </div>
          <div className="math__panel">
            <CurveChart games={ex.games} />
          </div>
        </div>
      </section>

      <section className="band band--sunken" aria-labelledby="sur-title">
        <div className="page stack-sm">
          <h2 id="sur-title" className="t-heading">
            Step 2: The surprise in each game
          </h2>
          <p className="lede">
            The surprise is what happened minus what was expected. GlassRank looks mostly at points ({pct(E.marginWeight)}) and a little at
            the win itself ({pct(1 - E.marginWeight)}), so 11–3 says much more than 11–9. Every game of the night is judged against ratings
            frozen at the start, so the order games were played in never matters.
          </p>
          <div className="math__scroll">
            <table className="math__table math__table--stack">
              <thead>
                <tr>
                  <th>Jordan's game</th>
                  <th className="n hide-sm">Gap</th>
                  <th className="n">
                    Expected
                    <br />
                    points
                  </th>
                  <th className="n">Got</th>
                  <th className="n">Surprise</th>
                  <th className="n">
                    Estimate
                    <br />
                    moved
                  </th>
                </tr>
              </thead>
              <tbody>
                {ex.games.map((g) => (
                  <tr key={g.score}>
                    <td>
                      <b className="mono">{g.score}</b> with {g.partner}
                      <br />
                      <span className="t-small muted">vs. {g.opponents}</span>
                    </td>
                    <td className="n mono hide-sm">{g.gap === 0 ? "0.00" : `${g.gap > 0 ? "+" : "−"}${Math.abs(g.gap).toFixed(2)}`}</td>
                    <td className="n mono" data-l="Expected points">
                      {pct1(g.expected)}
                    </td>
                    <td className="n mono" data-l="Got">
                      {pct1(g.got)}
                    </td>
                    <td className={`n mono ${tone(g.got - g.expected)}`} data-l="Surprise">
                      {signedPct(g.got - g.expected)}
                    </td>
                    <td className={`n mono ${tone(g.moved)}`} data-l="Estimate moved">
                      {formatDelta(g.moved)}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <td>Whole night</td>
                  <td className="hide-sm" />
                  <td className="n mono" data-l="Expected points">
                    {pct1(ex.night.expected)}
                  </td>
                  <td className="n mono" data-l="Got">
                    {pct1(ex.night.got)}
                  </td>
                  <td className={`n mono ${tone(ex.night.got - ex.night.expected)}`} data-l="Surprise">
                    {signedPct(ex.night.got - ex.night.expected)}
                  </td>
                  <td className={`n mono ${tone(ex.night.moved)}`} data-l="Estimate moved">
                    {formatDelta(ex.night.moved)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
          <p className="t-small muted">
            Results also carry a weight for who reported them. A verified host's results count fully; a new host on probation counts{" "}
            {POLICY.sourceWeights.provisional_host}. GlassRank is designed so results come from hosts, not from players alone.
          </p>
        </div>
      </section>

      <section className="band" aria-labelledby="move-title">
        <div className="page split split--top">
          <div className="stack-sm">
            <h2 id="move-title" className="t-heading">
              Step 3: How far a surprise moves you
            </h2>
            <p>
              This is the heart of it. The same night moves different players by very different amounts, because the step size depends on how
              sure the engine already is.
            </p>
            <p className="math__formula">
              <b>Change in estimate</b> ≈ step size × total surprise
              <br />
              <span className="t-small muted">
                The step size is roughly your uncertainty squared, shrunk by the games you just played. A new player at ±{two(ex.newSigma)}{" "}
                moved about {Math.round(estimateChange(n.new.good) / estimateChange(n.settled.good))} times as far as a settled player at ±{two(SETTLED_SIGMA)} on Jordan's good night.
              </span>
            </p>
            <p>
              In a doubles game, you and your partner share one result, so each of you takes half of the team's surprise. Your partner may
              still move a different amount if the engine is more or less sure about them.
            </p>
            <details className="math__details">
              <summary>For the curious: the exact formulas</summary>
              <pre className="mono">{`gap         = team average − opponents' average
damp(c)     = 1 / √(1 + 3·c²·V / π²)      V = others' uncertainty² ÷ 4
win chance  = 1 / (1 + e^(−${E.winScale} · damp · gap))
point share = 1 / (1 + e^(−${E.shareScale} · damp · gap))

surprise    = ${two(1 - E.marginWeight)} · ${E.winScale} · damp · (won − win chance)
            + ${two(E.marginWeight)} · ${E.shareScale} · damp · (share − point share)
              (÷ 2 for doubles, × source weight)

uncertainty going in = √(u² + ${E.dynamicsSigma}²)
uncertainty after    = 1 / √(1/going in² + information from the games)   (never below ${E.sigmaFloor})
change in estimate   = after² × (sum of surprises)`}</pre>
              <p className="t-small muted">
                A Bayesian update in the style of Glicko and OpenSkill. Source:{" "}
                <a href={`${SOURCE_URL}/blob/main/packages/engine/src/evidence.ts`} target="_blank" rel="noreferrer">
                  packages/engine/src/evidence.ts
                </a>
                .
              </p>
            </details>
          </div>
          <div className="math__panel stack-sm">
            <h3 className="t-title">Same results, three different players</h3>
            <p className="t-small muted">
              Each starts at {two(ex.night.before)} and plays Jordan's courts. Top: estimate change. Bold: rating change after the rules.
            </p>
            <div className="math__scroll">
              <table className="math__table">
                <thead>
                  <tr>
                    <th>Night</th>
                    {(["settled", "returning", "new"] as const).map((k) => (
                      <th key={k} className="n">
                        {KIND_HEAD[k][0]}
                        <br />
                        {KIND_HEAD[k][1]}
                        {KIND_HEAD[k][1] ? " " : ""}±{two(k === "settled" ? SETTLED_SIGMA : k === "returning" ? ex.returningSigma : ex.newSigma)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {NIGHT_ROWS.map(({ night, label }) => (
                    <tr key={night}>
                      <td>
                        {label}
                        <br />
                        <span className="t-small muted">{nightNote(night)}</span>
                      </td>
                      {(["settled", "returning", "new"] as const).map((k) => (
                        <td key={k} className="n mono">
                          {formatDelta(estimateChange(n[k][night]))}
                          <br />
                          <b className={tone(ratingChange(n[k][night]))}>{formatDelta(ratingChange(n[k][night]))}</b>
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="t-small muted">
              The returning player's great night is held at {formatDelta(hold.after)} (big-gain hold), with {n.returning.great.state.heldGain.toFixed(3)}{" "}
              waiting on later events. First-night players see a range rather than a single number.
            </p>
          </div>
        </div>
      </section>

      <section className="band band--sunken" aria-labelledby="rules-title">
        <div className="page stack-sm">
          <h2 id="rules-title" className="t-heading">
            Step 4: The community rules
          </h2>
          <p className="lede">
            The estimate is what the evidence says. The rating you see is the estimate after these rules, which run in this order every time.
            Each one is recorded on your receipt, whether it changed anything or not.
          </p>
          <ul className="plain math__rules">
            <Rule tag={`First ${R.provisionalPeriod.events} events`} title="New players follow the evidence" example={`Jordan's good night as a first event: rating ${formatRating(n.new.good.state.rating)}, shown as ${formatRange(firstNight.low, firstNight.high)}.`}>
              Your rating simply equals the estimate and is shown as a likely range until you've played {R.provisionalPeriod.events} events. No
              other rule applies yet, so a wrong starting guess washes out fast.
            </Rule>
            <Rule tag="Every gain" title={`Gains count in full, plus ${pct(R.upwardBias.gainMultiplier - 1)}`} example={`Estimate ${formatDelta(estimateChange(n.settled.good))} became rating ${formatDelta(ratingChange(n.settled.good))}.`}>
              When the evidence is above your rating, your rating catches up all the way, plus a {pct(R.upwardBias.gainMultiplier - 1)} bonus on
              this event's gain. Improving players shouldn't lag behind.
            </Rule>
            <Rule tag="Every drop" title="Drops are gentle" example={`Estimate ${formatDelta(estimateChange(n.settled.bad))} became rating ${formatDelta(ratingChange(n.settled.bad))}.`}>
              Your rating only goes down after an event where you did worse than expected, and then only {pct(R.declineDamping.lossMultiplier)} of
              the way to the evidence. One off night isn't the whole story.
            </Rule>
            <Rule
              tag={`${R.returningProtection.awayDays}+ days away`}
              title="Returning players are protected"
              example={`Estimate ${formatDelta(estimateChange(returning))}, softened to ${formatDelta(rule(returning, "decline_damping").after)}, then ${times(R.returningProtection.lossMultiplier)} to ${formatDelta(rule(returning, "returning_protection").after)}.`}
            >
              For your first {R.returningProtection.events} events back, any drop is {times(R.returningProtection.lossMultiplier)} again. Rust
              shouldn't cost you your rating.
            </Rule>
            <Rule
              tag={`Over ${two(R.largeGain.perEventThreshold)} in one event`}
              title="Big jumps wait for proof"
              example={`A returning player's ${formatDelta(hold.before)} was held at ${formatDelta(hold.after)}, with ${n.returning.great.state.heldGain.toFixed(3)} waiting.`}
            >
              A gain of more than {two(R.largeGain.perEventThreshold)} in one event needs at least {R.largeGain.minGamesToExceed} games. Otherwise
              the extra is held. Later events where you beat expectations release it (still within the per-event limit); worse-than-expected
              events use it up.
            </Rule>
            <Rule
              tag={`Any ${R.declineTaper.windowDays} days`}
              title="A rough month is softened more"
              example={`After drops of ${ex.taper.earlier.map(two).join(" and ")} this month, Jordan's bad night worth ${formatDelta(taper.before)} counted as ${formatDelta(taper.after)}.`}
            >
              Drops count in full until you've lost {two(R.declineTaper.startsAt)} over {R.declineTaper.windowDays} days. Past that, each further
              drop counts less and less: half once you're down {two(R.declineTaper.startsAt + R.declineTaper.halfAfter)}, a third at{" "}
              {two(R.declineTaper.startsAt + 2 * R.declineTaper.halfAfter)}. It never reaches zero, so every result still counts.
            </Rule>
            <Rule tag="Always" title={`The scale runs ${POLICY.scale.min.toFixed(1)} to ${POLICY.scale.max.toFixed(1)}`} example={`Displayed to ${POLICY.scale.displayDecimals} decimals.`}>
              Ratings stay inside the scale. Nothing else is rounded or adjusted.
            </Rule>
            <Rule tag="Off today" title="The correction dial" example="Not active. It's tested in simulation only." off>
              If ratings across GlassRank drift too low over the years, a published, temporary correction can let drops count closer to face
              value (it can also adjust the big-gain limit and new players' starting rating). It has a public start and end date, and returning
              players' drops are exempt.
            </Rule>
          </ul>
        </div>
      </section>

      <section className="band" aria-labelledby="try-title">
        <div className="page stack-sm">
          <h2 id="try-title" className="t-heading">
            Try one game
          </h2>
          <p className="lede">
            Set the four ratings and a score to see each step. Everyone but you is a settled player at ±{two(SETTLED_SIGMA)}. This runs the
            real engine on a one-game event, right in your browser.
          </p>
          <OneGame />
        </div>
      </section>

      <section className="band band--sunken" aria-labelledby="never-title">
        <div className="page stack-sm">
          <h2 id="never-title" className="t-heading">
            What never goes into a rating
          </h2>
          <ul className="plain grid-4 math__never">
            <li className="stack-xs">
              <h3 className="t-title">Your age</h3>
              <p className="muted-2">It is never an input to the math.</p>
            </li>
            <li className="stack-xs">
              <h3 className="t-title">Time off on its own</h3>
              <p className="muted-2">Ratings don't decay. Time away only makes the engine less sure, so your first results back count more.</p>
            </li>
            <li className="stack-xs">
              <h3 className="t-title">The order of games</h3>
              <p className="muted-2">A whole event is judged at once against ratings frozen at the start.</p>
            </li>
            <li className="stack-xs">
              <h3 className="t-title">Hidden adjustments</h3>
              <p className="muted-2">
                Every change comes with a receipt listing each game, each rule, and the settings used. The same inputs always give the same
                result, and forecasts of "what if I win 11–7?" run the exact same code.
              </p>
            </li>
          </ul>
        </div>
      </section>

      <section className="band" aria-label="Settings used">
        <div className="page stack-xs t-small muted">
          <p>
            Settings: proposed GlassRank v1 (evidence model bayes_v0: win scale {E.winScale}, point scale {E.shareScale}, points weight{" "}
            {E.marginWeight}, uncertainty growth {E.dynamicsSigma} per event, floor {E.sigmaFloor}). The players and games are made up; the
            calculations are real.
          </p>
          <p>
            <Link to="/how-it-works">Back to How it works</Link> ·{" "}
            <a href={SOURCE_URL} target="_blank" rel="noreferrer">
              Source code on GitHub
            </a>
          </p>
        </div>
      </section>
    </div>
  );
}

function Rule(props: { readonly tag: string; readonly title: string; readonly example: string; readonly off?: boolean; readonly children: React.ReactNode }) {
  return (
    <li className={props.off ? "math__rule math__rule--off" : "math__rule"}>
      <span className="math__tag">{props.tag}</span>
      <h3 className="t-title">{props.title}</h3>
      <p className="muted-2">{props.children}</p>
      <p className="math__example t-small">{props.example}</p>
    </li>
  );
}
