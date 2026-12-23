import type { MouseEvent, Ref } from "react";
import { Heart, Zap } from "lucide-react";
import type { CardDefinition, PlayerId, PlayerView } from "@realms/contracts";
import { Energy } from "@realms/ui/CardPresentation";
import { t as msg, useLanguage } from "@realms/ui/i18n";
import { Avatar } from "../../../../components/Avatar";
import { playerName } from "../../lib/matchText";
import { DiscardPile, FitName, LibraryPile } from "../MatchParts";

type Props = {
  side: "own" | "opponent";
  player: PlayerView["players"][PlayerId];
  /** It is this player's turn. */
  active: boolean;
  /** They are answering the other player's turn, and may spend response energy. */
  responding: boolean;
  receiving: boolean;
  art?: string | null;
  symbol: React.ReactNode;
  back?: string;
  discardTop?: CardDefinition;
  dropClass: string;
  eyebrow?: string;
  hudRef: Ref<HTMLDivElement>;
  poolRef: Ref<HTMLDivElement>;
  /** Lets the portrait be chosen as a target; without it the portrait is only a picture. */
  target?: { disabled: boolean; choose: () => void };
  onChoose: (event: MouseEvent) => void;
  onDiscard: () => void;
};

/** A player's place at the table: portrait with life, name and energy in the corner, deck and discard pile lying beside the board. */
export function PlayerHud({
  side,
  player,
  active,
  responding,
  receiving,
  art,
  symbol,
  back,
  discardTop,
  dropClass,
  eyebrow,
  hudRef,
  poolRef,
  target,
  onChoose,
  onDiscard,
}: Props) {
  useLanguage();
  const face = art ? <Avatar id={art} /> : symbol;
  return (
    <>
      <div
        ref={hudRef}
        className={`player-hud ${side} ${active ? "is-active" : ""} ${dropClass}`}
        onClickCapture={onChoose}
      >
        <div className="hud-hero">
          {target ? (
            <button
              className="hud-face"
              aria-label={msg("Target opponent")}
              disabled={target.disabled}
              onClick={target.choose}
            >
              {face}
            </button>
          ) : (
            <div className="hud-face">{face}</div>
          )}
          <div className="hud-life" title={msg("LIFE")}>
            <Heart size={11} aria-hidden="true" />
            <strong>{player.life}</strong>
          </div>
        </div>
        <div className="hud-plate">
          {eyebrow && <span className="eyebrow">{eyebrow}</span>}
          <FitName name={playerName(player.name)} />
          <div
            ref={poolRef}
            title={msg("Energy pool")}
            className={`hud-energy ${responding ? "is-response" : ""} ${receiving ? "receiving-energy" : ""}`}
          >
            <Zap className="hud-energy-icon" size={14} aria-hidden="true" />
            {responding && <span className="eyebrow">{msg("RESPONSE ENERGY")}</span>}
            <Energy pool={responding ? player.responseEnergy : player.energy} />
          </div>
        </div>
      </div>
      <div className={`hud-piles ${side}`}>
        <LibraryPile count={player.deckCount} back={back} player={player.id} />
        <DiscardPile count={player.discard.length} top={discardTop} onOpen={onDiscard} />
      </div>
    </>
  );
}
