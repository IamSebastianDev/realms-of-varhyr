import { t as msg } from "@realms/ui/i18n";
import { CrownIcon } from "../../../components/Crowns";
import type { Reward } from "../lib/goals";
import "../styles/goal-parts.css";

/** What a goal pays, as things one knows from the store: coins and packs, with how many beneath. */
export function Prize({ reward }: { reward: Reward }) {
  const { crowns, boosters } = reward;
  const label = [
    crowns ? msg("{v0} crowns", { v0: crowns }) : "",
    boosters ? msg("{v0} booster", { v0: boosters }) : "",
  ];
  return (
    <span className="goal-prize" role="img" aria-label={label.filter(Boolean).join(" + ")}>
      {crowns ? (
        <span>
          <CrownIcon />
          <b>{crowns}</b>
        </span>
      ) : null}
      {boosters ? (
        <span>
          <i className="pack-icon" />
          <b>{boosters}</b>
        </span>
      ) : null}
    </span>
  );
}

/** How far along: a groove that fills with gilt. */
export function GoalBar({ value, goal, label }: { value: number; goal: number; label: string }) {
  const now = Math.min(value, goal);
  return (
    <span
      className="goal-bar"
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={goal}
      aria-valuenow={now}
    >
      <i style={{ width: `${(now / goal) * 100}%` }} />
    </span>
  );
}
