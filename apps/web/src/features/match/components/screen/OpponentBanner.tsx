import { registry } from "@realms/content";
import { other } from "@realms/core";
import { cardBackById } from "../../../card-backs/lib/cardBacks";
import { resolveDrop } from "../../lib/cardInteraction";
import { EnemyHand } from "../MatchParts";

import { useMatch } from "../../MatchContext";
import { PlayerHud } from "./PlayerHud";

export function OpponentBanner() {
  const {
    artFor,
    choosePlayerTarget,
    discardTop,
    drag,
    enemyPlayerRef,
    enemyPoolRef,
    energyFlights,
    factionSymbol,
    live,
    opponent,
    playerDropClass,
    responseStep,
    sendTarget,
    setPanel,
    targets,
    view,
    viewer,
  } = useMatch();
  const enemy = other(viewer),
    back = cardBackById(opponent.cardBack).id,
    droppable = !!drag && !!resolveDrop(view, viewer, registry, drag.cardId, { player: enemy });
  return (
    <>
      <EnemyHand count={opponent.handCount} back={back} player={opponent.id} />
      <PlayerHud
        side="opponent"
        player={opponent}
        active={view.active === enemy}
        responding={responseStep && view.active === viewer}
        receiving={energyFlights.some((f) => f.player === enemy)}
        art={artFor(enemy)}
        symbol={factionSymbol(enemy)}
        back={back}
        discardTop={discardTop(opponent.discard)}
        dropClass={playerDropClass(enemy)}
        hudRef={enemyPlayerRef}
        poolRef={enemyPoolRef}
        target={{
          disabled: !live || (!targets.includes(enemy) && !droppable),
          choose: () => sendTarget(enemy),
        }}
        onChoose={(event) => choosePlayerTarget(enemy, event)}
        onDiscard={() => setPanel("discard")}
      />
    </>
  );
}
