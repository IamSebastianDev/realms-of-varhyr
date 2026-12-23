import { ClashLayer } from "../ClashLayer";
import { DrawFlow } from "../DrawFlow";
import { EnergyFlow } from "../EnergyFlow";
import { FactionAbilityEffects } from "../FactionAbilityEffects";
import { SpellCast } from "../SpellCast";
import { FxCanvas } from "../FxCanvas";
import { fxField } from "../../lib/fx/field";
import { factionAuras } from "../../lib/factionEffects";
import { registry } from "@realms/content";

import { useMatch } from "../../MatchContext";

export function FightEffects() {
  const {
    boardRef,
    clash,
    clashBatches,
    covered,
    energyFlights,
    factionEffects,
    panel,
    reduced,
    setClash,
    slotLayout,
    spellCasts,
    view,
    viewer,
  } = useMatch();
  return (
    <>
      {!covered && !panel && !view.outcome && (
        <FactionAbilityEffects
          auras={clash ? [] : factionAuras(view, registry)}
          bursts={factionEffects}
          board={boardRef.current}
          slots={slotLayout}
          viewer={viewer}
          reduced={reduced}
        />
      )}
      <EnergyFlow flights={energyFlights} />
      <DrawFlow viewer={viewer} />
      <SpellCast casts={spellCasts} />
      <ClashLayer
        batches={clashBatches}
        board={boardRef.current}
        slots={slotLayout}
        viewer={viewer}
        onSkip={
          clash
            ? () => {
                fxField.clear();
                setClash(null);
              }
            : undefined
        }
      />
      <FxCanvas />
    </>
  );
}
