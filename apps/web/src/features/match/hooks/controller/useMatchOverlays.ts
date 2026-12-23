import { maybeRectOf, stageHeight, stageWidth, stageSafe } from "@realms/ui/stage";
import { creatureActions } from "../../lib/creatureActions";
import { effectiveStats } from "@realms/core";
import { t as msg } from "@realms/ui/i18n";
import { registry } from "@realms/content";
import { useEffect, useRef } from "react";

import type { useMatchBasics } from "./useMatchBasics";
import type { useMatchUiState } from "./useMatchUiState";
import type { useMatchFrame } from "./useMatchFrame";
import type { useMatchHistory } from "./useMatchHistory";
import type { useMatchCommands } from "./useMatchCommands";
import type { useMatchLifecycle } from "./useMatchLifecycle";
import type { useMatchPlay } from "./useMatchPlay";
import type { useMatchPreview } from "./useMatchPreview";
import type { useMatchActions } from "./useMatchActions";
import type { useMatchDrag } from "./useMatchDrag";
import type { useMatchBoard } from "./useMatchBoard";

/** Where the preview card and the creature action menu are placed. */
export function useMatchOverlays(
  c: ReturnType<typeof useMatchBasics> &
    ReturnType<typeof useMatchUiState> &
    ReturnType<typeof useMatchFrame> &
    ReturnType<typeof useMatchHistory> &
    ReturnType<typeof useMatchCommands> &
    ReturnType<typeof useMatchLifecycle> &
    ReturnType<typeof useMatchPlay> &
    ReturnType<typeof useMatchPreview> &
    ReturnType<typeof useMatchActions> &
    ReturnType<typeof useMatchDrag> &
    ReturnType<typeof useMatchBoard>,
) {
  const {
    actionCard,
    attackers,
    boardRef,
    closePreview,
    covered,
    draftLanes,
    drag,
    panel,
    preview,
    previewRef,
    previewRequest,
    setPreview,
    setPreviewRequest,
    slotLayout,
    state,
    undoable,
    view,
    viewer,
  } = c;
  // Only what the preview depends on is watched, not the objects around it: every new game state brings a new `view.pending`
  // and `state.outcome` object, and treating that as a change closed the card info whenever anything happened.
  const pendingKind = view.pending?.kind,
    over = !!state.outcome,
    dragging = !!drag,
    inHand = !!previewRequest && view.cards[previewRequest.cardId]?.zone === "hand";
  // Moving along the hand turns from card to card at once; only the first one waits, so a passing pointer opens nothing.
  const readAt = useRef(-1000);
  useEffect(() => {
    if (
      !previewRequest ||
      actionCard ||
      dragging ||
      panel ||
      covered ||
      (pendingKind && pendingKind !== "mulligan") ||
      over
    ) {
      setPreview(null);
      return;
    }
    if (previewRequest.pinned || (inHand && performance.now() - readAt.current < 260)) {
      setPreview(previewRequest);
      return;
    }
    setPreview(null);
    const timer = setTimeout(() => setPreview(previewRequest), inHand ? 170 : 420);
    return () => clearTimeout(timer);
  }, [previewRequest, inHand, actionCard, dragging, panel, covered, pendingKind, over]);
  /** The hand card that is held up to be read; elsewhere, and where there is no room, the floating panel is used. */
  const reading =
    preview &&
    !preview.pinned &&
    !actionCard &&
    !dragging &&
    !panel &&
    !covered &&
    !pendingKind &&
    !over &&
    view.cards[preview.cardId]?.zone === "hand" &&
    stageWidth() >= 901
      ? preview.cardId
      : null;
  useEffect(() => {
    if (reading)
      return () => {
        readAt.current = performance.now();
      };
  }, [reading]);
  // A new game state closes the preview only when the card it shows has left its place; otherwise the card info stays open
  // while the opponent plays or the clock runs. A different viewer always closes it.
  const shownAt = useRef<string | null>(null);
  const where = (id: string | undefined) => {
    const card = id ? view.cards[id] : undefined;
    return card ? `${card.zone}:${card.controller}:${card.slot}` : null;
  };
  useEffect(() => {
    shownAt.current = where(previewRequest?.cardId);
  }, [previewRequest]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!previewRequest || where(previewRequest.cardId) === shownAt.current) return;
    setPreviewRequest(null);
    setPreview(null);
  }, [view.revision]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    setPreviewRequest(null);
    setPreview(null);
  }, [viewer]);
  useEffect(() => {
    const clear = (e: KeyboardEvent) => {
      if (e.key === msg("Escape")) {
        setPreviewRequest(null);
        setPreview(null);
      }
    };
    window.addEventListener("keydown", clear);
    return () => window.removeEventListener("keydown", clear);
  }, []);
  useEffect(() => {
    if (!previewRequest?.pinned) return;
    const outside = (event: PointerEvent) => {
      if (event.button !== 2 && !previewRef.current?.contains(event.target as Node)) closePreview();
    };
    window.addEventListener("pointerdown", outside);
    return () => window.removeEventListener("pointerdown", outside);
  }, [previewRequest?.pinned]);
  const previewCard = preview && view.cards[preview.cardId],
    previewDef = previewCard ? registry.cards[previewCard.definitionId] : null;
  const previewStats =
    previewCard && previewDef && previewDef.type !== "spell"
      ? effectiveStats(view, previewCard.id, registry)
      : undefined;
  const previewHeight = Math.min(650, stageHeight() - 24),
    previewWidth =
      stageWidth() >= 701 ? Math.min(600, stageWidth() - 24) : Math.min(270, stageWidth() - 24);
  const previewX = preview
    ? Math.max(
        12,
        Math.min(
          stageWidth() - previewWidth - 12,
          preview.right + 14 + previewWidth < stageWidth()
            ? preview.right + 14
            : preview.left - previewWidth - 14,
        ),
      )
    : 12;
  const previewY = preview
    ? Math.max(12, Math.min(stageHeight() - previewHeight - 12, preview.top))
    : 12;
  const actionInstance = actionCard ? view.cards[actionCard] : null;
  const actionSlot = actionInstance
    ? slotLayout.find(
        (s) => s.player === actionInstance.controller && s.slot === actionInstance.slot,
      )
    : null;
  const boardBounds = maybeRectOf(boardRef.current);
  const availableActions = actionCard
    ? creatureActions(view, actionCard, undoable, attackers, draftLanes)
    : [];
  const useEnergyArc =
    availableActions.length > 1 &&
    availableActions.every(
      (action) =>
        (action.kind === "channel" || action.kind === "activate") &&
        action.output &&
        Object.entries(action.output).length === 1 &&
        Object.values(action.output)[0] > 0,
    );
  const energyAnchor = () => {
    const bounds = maybeRectOf(boardRef.current);
    return actionSlot && bounds
      ? {
          left: bounds.left + actionSlot.x,
          top: bounds.top + actionSlot.y,
          width: actionSlot.width,
          height: actionSlot.height,
        }
      : null;
  };
  // The menu opens under the card; a phone has no room there, so it opens beside it.
  const safe = stageSafe(),
    beside = stageHeight() < 700,
    slotLeft = (boardBounds?.left ?? 0) + (actionSlot?.x ?? 0),
    slotTop = (boardBounds?.top ?? 0) + (actionSlot?.y ?? 0),
    slotRight = slotLeft + (actionSlot?.width ?? 0);
  const actionPosition =
    actionSlot && boardBounds
      ? beside
        ? {
            left:
              slotRight + 314 < stageWidth() - safe.right
                ? slotRight + 10
                : Math.max(10, slotLeft - 314),
            top: Math.max(10, Math.min(stageHeight() - safe.bottom - 330, slotTop - 30)),
          }
        : {
            left: Math.max(10, Math.min(stageWidth() - 234, slotLeft + actionSlot.width / 2 - 112)),
            top: Math.max(10, Math.min(stageHeight() - 230, slotTop + actionSlot.height + 10)),
          }
      : { left: 10, top: 100 };
  return {
    reading,
    previewCard,
    previewDef,
    previewStats,
    previewHeight,
    previewWidth,
    previewX,
    previewY,
    actionInstance,
    availableActions,
    useEnergyArc,
    energyAnchor,
    actionPosition,
  };
}
