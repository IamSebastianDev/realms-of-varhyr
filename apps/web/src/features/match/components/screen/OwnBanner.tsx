import { t as msg } from "@realms/ui/i18n";

import { useMatch } from "../../MatchContext";
import { PlayerHud } from "./PlayerHud";

export function OwnBanner() {
  const {
    artFor,
    choosePlayerTarget,
    discardTop,
    energyFlights,
    factionSymbol,
    hotseat,
    ownBack,
    ownPlayerRef,
    playerDropClass,
    poolRef,
    responseStep,
    setPanel,
    view,
    viewer,
    you,
  } = useMatch();
  return (
    <PlayerHud
      side="own"
      player={you}
      active={view.active === viewer}
      responding={responseStep && view.active !== viewer}
      receiving={energyFlights.some((f) => f.player === viewer)}
      art={artFor(viewer)}
      symbol={factionSymbol(viewer)}
      back={ownBack}
      discardTop={discardTop(you.discard)}
      dropClass={playerDropClass(viewer)}
      eyebrow={hotseat && viewer !== "p1" ? msg("PLAYER TWO") : undefined}
      hudRef={ownPlayerRef}
      poolRef={poolRef}
      onChoose={(event) => choosePlayerTarget(viewer, event)}
      onDiscard={() => setPanel("discard")}
    />
  );
}
