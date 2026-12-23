import { PhaseTransitionProgress } from "../PhaseTransitionProgress";
import { t as msg } from "@realms/ui/i18n";

import { CombatForecast } from "./CombatForecast";
import { useMatch } from "../../MatchContext";

/** The cap holds words of up to nine letters; longer ones make the whole label smaller. */
function labelFit(label: string) {
  const longest = Math.max(...label.split(/[\s\u00AD-]+/).map((word) => word.length));
  return Math.min(1, 9 / longest);
}

/** The turn button: a brooch whose garnets show the phase, with the next step written on its cap. */
export function PhaseAction() {
  const {
    advanceEnabled,
    botGate,
    mainLabel,
    phaseAdvance,
    phaseIndex,
    prompt,
    setDraft,
    setPreview,
    setPreviewRequest,
    setSelected,
    setStage,
    stage,
    thinking,
    transitioning,
  } = useMatch();
  const waiting = thinking && !botGate;
  return (
    <>
      <div className="floating-action">
        <div className="action-guidance">
          <p id="turn-guidance" role="status">
            {msg(prompt ?? "")}
          </p>
          {stage !== "none" && (
            <button
              className="outline-button"
              onClick={() => {
                setDraft(null);
                setStage("none");
                setSelected(null);
                setPreviewRequest(null);
                setPreview(null);
              }}
            >
              {msg("Cancel")}
            </button>
          )}
          <CombatForecast />
        </div>
        <button
          ref={phaseAdvance.buttonRef}
          className={`gold-button primary-action turn-dial ${thinking ? "is-enemy" : ""} ${transitioning ? "is-transitioning" : ""}`}
          title={msg("{v0} (Space)", { v0: mainLabel })}
          aria-describedby={advanceEnabled ? "turn-guidance phase-shortcut-hint" : "turn-guidance"}
          aria-keyshortcuts="Space"
          aria-busy={transitioning || undefined}
          disabled={!advanceEnabled || transitioning}
          onClick={phaseAdvance.click}
        >
          <i className="dial-body" aria-hidden />
          <i className="dial-cap" aria-hidden />
          {[0, 1, 2].map((phase) =>
            phase === phaseIndex && phaseAdvance.transitionStartedAt !== null ? (
              <PhaseTransitionProgress
                key={phase}
                phase={phase}
                startedAt={phaseAdvance.transitionStartedAt}
              />
            ) : (
              <i
                key={phase}
                className={`dial-light ${phase === phaseIndex ? "is-now" : phase < phaseIndex ? "is-done" : ""}`}
                style={{ ["--phase" as string]: phase }}
                aria-hidden
              />
            ),
          )}
          <i className="dial-ready" aria-hidden />
          <span
            className="phase-button-label"
            style={{ ["--fit" as string]: labelFit(waiting ? msg("Opponent’s turn") : mainLabel) }}
          >
            {waiting && <span className="thinking-dots">···</span>}
            {waiting ? msg("Opponent’s turn") : mainLabel}
            {!waiting && (
              <small
                id="phase-shortcut-hint"
                className={/\u00AD/.test(mainLabel) ? "sr-only" : "is-key"}
              >
                {msg("Space")}
              </small>
            )}
          </span>
        </button>
      </div>
    </>
  );
}
