import {
  maybeRectOf,
  rectOf,
  stageHeight,
  stageWidth,
  type StageRect,
  stageSafe,
  type StageInsets,
  useStageGeometry,
} from "@realms/ui/stage";
import { t as msg, useLanguage } from "@realms/ui/i18n";
import { ArrowRight, GraduationCap, X } from "lucide-react";
import { useEffect, useState } from "react";

type Props = {
  title: string;
  text: string;
  /** Position in the lesson, shown as small pips. */
  progress: { index: number; total: number };
  focus: string[];
  /** Information steps and the opponent's turn use a different tone. */
  tone: "player" | "opponent" | "finish";
  next?: string;
  onNext?: () => void;
  secondary?: string;
  onSecondary?: () => void;
  onSkip: () => void;
  /** Bumps whenever the player tries something the current step does not ask for. */
  nudge: number;
};
type Box = { left: number; top: number; width: number; height: number; round?: boolean };

/** Rings whatever the step points at. Positions are read from the page itself, so it follows the layout at any size. */
function useRings(selectors: string[]): Box[] {
  const [boxes, setBoxes] = useState<Box[]>([]);
  const key = selectors.join("|");
  useEffect(() => {
    const read = () => {
      const next = selectors.flatMap((selector) => {
        const element = document.querySelector(selector);
        if (!element) return [];
        const rect = rectOf(element);
        return rect.width && rect.height
          ? [
              {
                left: Math.round(rect.left),
                top: Math.round(rect.top),
                width: Math.round(rect.width),
                height: Math.round(rect.height),
                round: element.matches(".turn-dial"),
              },
            ]
          : [];
      });
      setBoxes((current) => (JSON.stringify(current) === JSON.stringify(next) ? current : next));
    };
    read();
    const timer = window.setInterval(read, 120);
    window.addEventListener("resize", read);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("resize", read);
    };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  return boxes;
}

const rect = (selector: string) => {
  const box = maybeRectOf(document.querySelector(selector));
  return box && box.width > 0 && box.height > 0 ? box : null;
};
/** Whether a good part of `ring` lies under `box`; brushing its edge does not count. */
const hides = (box: Box, ring: Box) => {
  const x = Math.min(box.left + box.width, ring.left + ring.width) - Math.max(box.left, ring.left),
    y = Math.min(box.top + box.height, ring.top + ring.height) - Math.max(box.top, ring.top);
  return x > 0 && y > 0 && x * y > ring.width * ring.height * 0.15;
};
/** A phone has no column to spare: a strip between the top corners, below the board on the opponent's turn, or
 *  wherever it hides none of what the step points at. */
export function phoneStrip(
  rings: Box[],
  stage: { width: number; height: number },
  safe: StageInsets,
  low = false,
): Box {
  const free = stage.width - safe.left - safe.right,
    width = Math.round(Math.min(680, free - 272)),
    top: Box = {
      left: Math.round(safe.left + (free - width) / 2),
      top: safe.top + 6,
      width,
      height: 122,
    },
    bottom = { ...top, top: stage.height - Math.max(6, safe.bottom) - top.height };
  const middle = { ...top, top: Math.round(stage.height * 0.36) },
    covered = (box: Box) => rings.filter((ring) => hides(box, ring)).length;
  // The first of the places that hide the fewest targets.
  return (low ? [bottom, top, middle] : [top, bottom, middle]).reduce((best, box) =>
    covered(box) < covered(best) ? box : best,
  );
}
/** The coach stands to the right of the board, between the opponent's piles and the turn button, so no life total is ever covered. */
function useAnchor(enabled: boolean, rings: Box[], low: boolean): Box | null {
  const [box, setBox] = useState<Box | null>(null);
  const { width: stageW, height: stageH, safe } = useStageGeometry(),
    phone = stageH > 0 && stageH < 700;
  useEffect(() => {
    if (!enabled || phone) {
      setBox(null);
      return;
    }
    const read = () => {
      const top = rect(".hud-piles.opponent"),
        bottom = rect(".primary-action");
      if (!top || !bottom) {
        setBox(null);
        return;
      }
      // Dialogs lay their cards across the middle; then the coach stands below them.
      if (document.querySelector(".choice-dialog")) {
        setBox({
          left: Math.round(stageWidth() / 2 - 390),
          top: Math.round(stageHeight() - stageSafe().bottom - 182),
          width: 780,
          height: 176,
        });
        return;
      }
      const width = Math.round(Math.min(320, Math.max(250, stageWidth() / 2 - 490)));
      setBox({
        left: Math.round(stageWidth() - stageSafe().right - width - 16),
        top: Math.round(top.bottom + 24),
        width,
        height: Math.round(bottom.top - top.bottom - 60),
      });
    };
    read();
    const timer = window.setInterval(read, 300);
    window.addEventListener("resize", read);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("resize", read);
    };
  }, [enabled, phone]);
  return enabled && phone ? phoneStrip(rings, { width: stageW, height: stageH }, safe, low) : box;
}

export function Coach(props: Props) {
  useLanguage();
  const boxes = useRings(props.focus);
  const anchor = useAnchor(props.tone !== "finish", boxes, props.tone === "opponent");
  return (
    <>
      {props.tone === "finish" && <div className="coach-scrim" aria-hidden="true" />}
      <div className="coach-rings" aria-hidden="true">
        {boxes.map((box, i) => (
          <i
            key={i}
            className={`coach-ring ${props.tone} ${box.round ? "is-round" : ""}`}
            style={{
              left: box.left - 7,
              top: box.top - 7,
              width: box.width + 14,
              height: box.height + 14,
            }}
          />
        ))}
      </div>
      <aside
        className={`coach ${props.tone} ${anchor ? "anchored" : ""}`}
        role="region"
        aria-label={msg("Tutorial")}
        aria-live="polite"
        style={
          anchor
            ? { left: anchor.left, top: anchor.top, width: anchor.width, maxHeight: anchor.height }
            : undefined
        }
      >
        <div key={props.nudge} className={props.nudge ? "coach-body nudged" : "coach-body"}>
          <header>
            <GraduationCap size={16} aria-hidden="true" />
            <span>{props.tone === "opponent" ? msg("Their move") : msg("Tutorial")}</span>
            <ol
              className="coach-pips"
              aria-label={msg("Step {v0} of {v1}", {
                v0: props.progress.index + 1,
                v1: props.progress.total,
              })}
            >
              {Array.from({ length: props.progress.total }, (_, n) => (
                <li
                  key={n}
                  className={
                    n < props.progress.index ? "done" : n === props.progress.index ? "now" : ""
                  }
                />
              ))}
            </ol>
            <button
              className="coach-skip"
              onClick={props.onSkip}
              aria-label={msg("Leave the tutorial and play freely")}
            >
              <X size={14} />
            </button>
          </header>
          <h2>{msg(props.title)}</h2>
          <p>{msg(props.text)}</p>
          {(props.next || props.secondary) && (
            <footer>
              {props.secondary && (
                <button className="coach-secondary" onClick={props.onSecondary}>
                  {msg(props.secondary!)}
                </button>
              )}
              {props.next && (
                <button className="gold-button coach-next" onClick={props.onNext} autoFocus>
                  {msg(props.next!)}
                  <ArrowRight size={15} />
                </button>
              )}
            </footer>
          )}
        </div>
      </aside>
    </>
  );
}
