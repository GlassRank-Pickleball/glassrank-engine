/**
 * "Try one game": the visitor sets four ratings and a score, and the real
 * engine rates it as a one-game event. The steps shown are the receipt's own
 * rule records.
 */
import { formatDelta, formatRange, formatRating } from "@glassrank/design";
import type { RuleName } from "@glassrank/schema";
import { useMemo, useState } from "react";
import { type Kind, POLICY, oneGame } from "./scenarios";

const R = POLICY.rules;
const pct = (x: number) => `${Math.round(x * 100)}%`;

const RULE_LABELS: Partial<Record<RuleName, string>> = {
  provisional_period: "First events: the rating follows the estimate",
  upward_bias: `Gains count in full, plus ${pct(R.upwardBias.gainMultiplier - 1)}`,
  decline_damping: `Drop moves ${pct(R.declineDamping.lossMultiplier)} of the way`,
  returning_protection: "Returning player: the drop is cut again",
  large_gain_hold: `Big gain held at ${R.largeGain.perEventThreshold.toFixed(2)} (needs ${R.largeGain.minGamesToExceed}+ games)`,
  decline_taper: "A rough month: the drop counts less",
  scale_bounds: `Kept inside ${POLICY.scale.min.toFixed(1)}–${POLICY.scale.max.toFixed(1)}`,
};

const KIND_LABELS: Record<Kind, string> = { settled: "Settled", returning: "Back after 4 months", new: "First event" };
const PRESETS = [
  [11, 3],
  [11, 9],
  [9, 11],
  [3, 11],
] as const;

type Inputs = Record<"you" | "partner" | "opp1" | "opp2" | "pointsFor" | "pointsAgainst", string>;
const FIELDS: readonly { key: keyof Inputs; label: string; step: string; min: string; max: string }[] = [
  { key: "you", label: "Your rating", step: "0.05", min: "2", max: "8" },
  { key: "partner", label: "Partner", step: "0.05", min: "2", max: "8" },
  { key: "opp1", label: "Opponent 1", step: "0.05", min: "2", max: "8" },
  { key: "opp2", label: "Opponent 2", step: "0.05", min: "2", max: "8" },
  { key: "pointsFor", label: "Your points", step: "1", min: "0", max: "40" },
  { key: "pointsAgainst", label: "Their points", step: "1", min: "0", max: "40" },
];

const rating = (s: string, fallback: number) => {
  const v = Number.parseFloat(s);
  return Number.isFinite(v) ? Math.min(POLICY.scale.max, Math.max(POLICY.scale.min, v)) : fallback;
};
const points = (s: string) => {
  const v = Number(s);
  return s.trim() === "" ? Number.NaN : v;
};

export function OneGame() {
  const [inputs, setInputs] = useState<Inputs>({ you: "3.50", partner: "3.40", opp1: "3.70", opp2: "3.60", pointsFor: "11", pointsAgainst: "9" });
  const [kind, setKind] = useState<Kind>("settled");
  const you = rating(inputs.you, 3.5);
  const result = useMemo(
    () =>
      oneGame({
        you,
        partner: rating(inputs.partner, 3.5),
        opp1: rating(inputs.opp1, 3.5),
        opp2: rating(inputs.opp2, 3.5),
        pointsFor: points(inputs.pointsFor),
        pointsAgainst: points(inputs.pointsAgainst),
        kind,
      }),
    [inputs, kind, you],
  );
  const set = (key: keyof Inputs) => (e: { target: { value: string } }) => setInputs((s) => ({ ...s, [key]: e.target.value }));

  return (
    <div className="math__calc">
      <form className="math__panel math__fields" autoComplete="off" onSubmit={(e) => e.preventDefault()}>
        {FIELDS.map((f) => (
          <label key={f.key} className="gr-field" htmlFor={`calc-${f.key}`}>
            <span className="gr-field__label">{f.label}</span>
            <input className="gr-input mono" id={`calc-${f.key}`} type="number" inputMode="decimal" step={f.step} min={f.min} max={f.max} value={inputs[f.key]} onChange={set(f.key)} />
          </label>
        ))}
        <div className="math__presets">
          <span className="muted">Scores:</span>
          {PRESETS.map(([a, b]) => (
            <button key={`${a}-${b}`} type="button" className="math__chip mono" onClick={() => setInputs((s) => ({ ...s, pointsFor: String(a), pointsAgainst: String(b) }))}>
              {a}–{b}
            </button>
          ))}
        </div>
        <div className="math__seg" role="group" aria-label="What kind of player are you?">
          {(Object.keys(KIND_LABELS) as Kind[]).map((k) => (
            <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)}>
              {KIND_LABELS[k]}
            </button>
          ))}
        </div>
      </form>

      <div className="math__panel math__out" aria-live="polite">
        {result.ok ? (
          <>
            <div className="math__final">
              <span className="math__big mono">{formatRating(result.rated.state.rating)}</span>
              <span className={`mono ${tone(result.rated.state.rating - you)}`}>{formatDelta(result.rated.state.rating - you)} rating</span>
            </div>
            <p className="t-small muted">
              {result.rated.state.provisional
                ? `Shown as a likely range, ${formatRange(result.rated.state.provisional.low, result.rated.state.provisional.high)}, for ${result.rated.state.provisional.eventsRemaining} more events.`
                : `Your team's average minus theirs: ${signed(result.gap)}.`}
            </p>
            <div className="math__bars">
              <Bar label="Expected points" value={result.expected} className="math__fill--share" />
              <Bar label="Got" value={result.got} className={result.got >= result.expected ? "math__fill--up" : "math__fill--down"} />
              <Bar label="Chance to win" value={result.win} className="math__fill--win" />
            </div>
            <ul className="plain math__steps">
              <li>
                <span>Estimate moved</span>
                <span className={`mono ${tone(result.rated.receipt.technical.evidenceDelta.mu)}`}>{formatDelta(result.rated.receipt.technical.evidenceDelta.mu)}</span>
              </li>
              {result.rated.receipt.technical.rules
                .filter((a) => a.fired)
                .map((a) => (
                  <li key={a.rule}>
                    <span>{RULE_LABELS[a.rule] ?? a.rule}</span>
                    <span className={`mono ${tone(a.after)}`}>{a.rule === "provisional_period" ? "" : formatDelta(a.after)}</span>
                  </li>
                ))}
              <li>
                <b>Rating</b>
                <b className="mono">
                  {formatRating(you)} → {formatRating(result.rated.state.rating)}
                </b>
              </li>
            </ul>
          </>
        ) : (
          <p className="math__problem">{result.message}</p>
        )}
      </div>
    </div>
  );
}

function Bar(props: { readonly label: string; readonly value: number; readonly className: string }) {
  return (
    <div className="math__bar">
      <span>{props.label}</span>
      <span className="math__bar-track">
        <span className={`math__bar-fill ${props.className}`} style={{ width: pct(props.value) }} />
      </span>
      <span className="mono">{pct(props.value)}</span>
    </div>
  );
}

const tone = (x: number) => (x > 5e-4 ? "math__up" : x < -5e-4 ? "math__down" : "muted");
const signed = (x: number) => `${x > 0 ? "+" : x < 0 ? "−" : ""}${Math.abs(x).toFixed(2)}`;
