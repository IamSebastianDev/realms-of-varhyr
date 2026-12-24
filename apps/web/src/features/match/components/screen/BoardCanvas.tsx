import { Suspense, useEffect } from "react";
import { registry } from "@realms/content";
import { lazy } from "react";
const Board = lazy(() =>
  import("@realms/renderer/Board").then((module) => ({ default: module.Board })),
);

import { other } from "@realms/core";
import type { SlotFaces } from "@realms/renderer/Board";
import { cardBackArt, cardBackById } from "../../../card-backs/lib/cardBacks";
import { fxField } from "../../lib/fx/field";
import { useArenaFraming } from "../../hooks/useArenaFraming";
import { useMatch } from "../../MatchContext";

export function BoardCanvas({ faces }: { faces: SlotFaces }) {
  const framing = useArenaFraming();
  const {
    arena,
    beginPlay,
    drag,
    draft,
    hoverBoard,
    hoverLane,
    inspectBoard,
    laneAtX,
    live,
    opponent,
    ownBack,
    posesRef,
    reduced,
    selectBoard,
    selected,
    selectedActivation,
    selectedLegal,
    setFieldShown,
    setSlotLayout,
    stage,
    startAttackDrag,
    targets,
    view,
    viewer,
    visibleAttacks,
    visibleBlocks,
  } = useMatch();
  // Back from a menu page the battlefield is built anew.
  useEffect(() => () => setFieldShown(false), [setFieldShown]);
  return (
    <>
      <Suspense>
        <Board
          field={arena}
          framing={framing}
          view={view}
          viewer={viewer}
          registry={registry}
          selected={selected}
          placementSlots={
            stage === "position" ? (selectedActivation?.slots ?? selectedLegal?.slots) : undefined
          }
          attacks={visibleAttacks}
          blocks={visibleBlocks}
          targets={targets}
          onSelect={selectBoard}
          onInspect={inspectBoard}
          onSlot={(slot) => {
            if (
              live &&
              draft &&
              stage === "position" &&
              (draft.activation !== undefined ||
                registry.cards[view.cards[draft.cardId].definitionId].type !== "spell")
            )
              beginPlay({ ...draft, slot });
          }}
          onHover={hoverBoard}
          onDragStart={startAttackDrag}
          onLayout={setSlotLayout}
          onShown={() => setFieldShown(true)}
          reduced={reduced}
          poses={posesRef}
          lane={drag ? laneAtX(drag.x) : hoverLane}
          faces={faces}
          effects={fxField.board}
          upcoming={view.hand.map((id) => registry.cards[view.cards[id].definitionId].art)}
          sleeves={{
            [viewer]: cardBackArt(cardBackById(ownBack).id),
            [other(viewer)]: cardBackArt(cardBackById(opponent.cardBack).id),
          }}
        />
      </Suspense>
    </>
  );
}
