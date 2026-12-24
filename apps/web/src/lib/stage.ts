import { getPreferences, subscribePreferences, type Screen } from "@realms/ui/preferences";
import { setStageGeometry, stageGeometry, type StageInsets } from "@realms/ui/stage";
import { isPhone } from "./uiScale";

/**
 * The game is one desktop layout drawn on a stage of fixed height; the stage's width follows the chosen aspect.
 * The stage is scaled uniformly to fit the window and centred on black, so a different window or screen changes only the scale.
 */
export const STAGE_HEIGHT = 900;
const NO_INSETS: StageInsets = { left: 0, top: 0, right: 0, bottom: 0 };
const aspects: Record<Exclude<Screen, "auto">, number> = {
  "16:9": 16 / 9,
  "16:10": 16 / 10,
  "4:3": 4 / 3,
  "21:9": 21 / 9,
};
/** The widest and narrowest shapes "auto" follows; a window beyond them gets black bars. */
const AUTO_MIN = 4 / 3;
const AUTO_MAX = 21 / 9;

export function stageSize(screen: Screen, availableWidth: number, availableHeight: number) {
  const aspect =
    screen === "auto"
      ? Math.min(AUTO_MAX, Math.max(AUTO_MIN, availableWidth / availableHeight))
      : aspects[screen];
  const width = Math.round(STAGE_HEIGHT * aspect);
  return {
    width,
    height: STAGE_HEIGHT,
    scale: Math.min(availableWidth / width, availableHeight / STAGE_HEIGHT),
  };
}
/**
 * A phone would shrink that layout until nothing can be read or hit. Its stage always covers the whole screen and is
 * lower instead, drawn at PHONE_SCALE. What the notch leaves free is never narrower than PHONE_WIDTH, where the landscape
 * layouts end, nor lower or higher than the rules for phones (the phone*.css files) are made for.
 */
const PHONE_SCALE = 0.8,
  PHONE_WIDTH = 960,
  PHONE_MIN = 440,
  PHONE_MAX = 620;
export function phoneStageSize(screenWidth: number, screenHeight: number, inset = NO_INSETS) {
  const freeWidth = screenWidth - inset.left - inset.right,
    freeHeight = screenHeight - inset.top - inset.bottom;
  const wanted = Math.max(
      Math.min(PHONE_SCALE, freeWidth / PHONE_WIDTH, freeHeight / PHONE_MIN),
      freeHeight / PHONE_MAX,
    ),
    width = Math.round(screenWidth / wanted),
    scale = screenWidth / width;
  return { width, height: Math.round(screenHeight / scale), scale };
}
/** Stage size in pixels for the settings list. */
export const stageLabel = (screen: Exclude<Screen, "auto">) =>
  `${Math.round(STAGE_HEIGHT * aspects[screen])}×${STAGE_HEIGHT}`;

/** Sizes #stage inside #stage-frame (the whole window) and keeps it fitted. */
export function installStage() {
  const frame = document.getElementById("stage-frame"),
    stage = document.getElementById("stage");
  if (!frame || !stage) return;
  // The browser tells the safe area only to CSS; an invisible box wears it as padding, so it can be read and watched.
  const probe = document.createElement("div");
  probe.className = "stage-safe-probe";
  frame.appendChild(probe);
  // On a zoomed page Safari enlarges font sizes in container units twice. Seen on a box whose width and font size should
  // be the same length; every such font size is multiplied by --cq-text to make up for it.
  const text = document.createElement("div");
  text.style.cssText =
    "position:absolute;visibility:hidden;pointer-events:none;width:10cqw;font-size:10cqw";
  stage.appendChild(text);
  /** Where the frame was when the geometry was last worked out. */
  let origin = { left: 0, top: 0 };
  const apply = () => {
    const box = frame.getBoundingClientRect();
    if (!box.width || !box.height) return;
    const padding = getComputedStyle(probe),
      inset = {
        left: parseFloat(padding.paddingLeft) || 0,
        top: parseFloat(padding.paddingTop) || 0,
        right: parseFloat(padding.paddingRight) || 0,
        bottom: parseFloat(padding.paddingBottom) || 0,
      };
    const { width, height, scale } = isPhone()
      ? phoneStageSize(box.width, box.height, inset)
      : stageSize(getPreferences().screen, box.width, box.height);
    const x = (box.width - width * scale) / 2,
      y = (box.height - height * scale) / 2;
    // Bars around the stage may already keep it clear of the notch.
    const free = (edge: number, bar: number) => Math.ceil(Math.max(0, edge - bar) / scale - 0.05),
      safe = {
        left: free(inset.left, x),
        top: free(inset.top, y),
        right: free(inset.right, x),
        bottom: free(inset.bottom, y),
      };
    stage.style.width = `${width}px`;
    stage.style.height = `${height}px`;
    stage.style.transform = `translate(${x}px, ${y}px) scale(${scale})`;
    const root = document.documentElement.style;
    root.setProperty("--ui-scale", scale.toFixed(3));
    root.setProperty("--safe-l", `${safe.left}px`);
    root.setProperty("--safe-t", `${safe.top}px`);
    root.setProperty("--safe-r", `${safe.right}px`);
    root.setProperty("--safe-b", `${safe.bottom}px`);
    const { width: wide, fontSize } = getComputedStyle(text),
      share = parseFloat(wide) / parseFloat(fontSize);
    root.setProperty("--cq-text", Math.abs(share - 1) > 0.01 ? share.toFixed(4) : "1");
    origin = { left: box.left, top: box.top };
    setStageGeometry({ scale, left: box.left + x, top: box.top + y, width, height, safe });
  };
  // Turning a phone or closing its keyboard can leave the page pushed aside, without a word about it. Every touch checks
  // that the stage still is where the pointer math believes it to be.
  const settle = () => {
    if (window.scrollX || window.scrollY) window.scrollTo(0, 0);
    const box = frame.getBoundingClientRect(),
      dx = box.left - origin.left,
      dy = box.top - origin.top;
    if (!dx && !dy) return;
    const { left, top, ...rest } = stageGeometry();
    setStageGeometry({ ...rest, left: left + dx, top: top + dy });
    origin = { left: box.left, top: box.top };
  };
  apply();
  window.addEventListener("pointerdown", settle, { capture: true, passive: true });
  window.addEventListener("scroll", settle, { passive: true });
  window.visualViewport?.addEventListener("scroll", settle);
  window.addEventListener("resize", apply);
  window.visualViewport?.addEventListener("resize", apply);
  window.addEventListener("orientationchange", apply);
  // Some phones report the new safe area only after the turn itself.
  new ResizeObserver(apply).observe(probe);
  subscribePreferences(apply);
}
