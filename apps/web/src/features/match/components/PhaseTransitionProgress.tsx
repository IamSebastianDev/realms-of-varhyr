import { useEffect, useState } from "react";
import { phaseAdvanceTiming } from "../lib/phaseAdvance";

/**
 * The garnets of the new phase light up one after the other while the button is locked. This tells when it can be pressed
 * again, so it keeps working with reduced motion; it does not rerender the battlefield.
 */
export function PhaseTransitionProgress({
  phase,
  startedAt,
}: {
  phase: number;
  startedAt: number;
}) {
  const [progress, setProgress] = useState(0);
  useEffect(() => {
    let frame = 0;
    const tick = () => {
      const next = Math.min(
        1,
        Math.max(0, (performance.now() - startedAt) / phaseAdvanceTiming.transitionMs),
      );
      setProgress(next);
      if (next < 1) frame = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(frame);
  }, [startedAt]);
  return (
    <i
      className="dial-light is-now is-filling"
      style={{ ["--phase" as string]: phase, ["--p" as string]: progress }}
      aria-hidden="true"
    />
  );
}
