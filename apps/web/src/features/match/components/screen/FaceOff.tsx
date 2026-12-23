import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from "react";
import { Swords } from "lucide-react";
import { factionInfo } from "@realms/content";
import { other } from "@realms/core";
import { ArtCard } from "@realms/ui/CardPresentation";
import { t as msg } from "@realms/ui/i18n";
import { FactionIcon } from "@realms/renderer/FactionIcon";
import { useAudio } from "../../../../app/providers/AudioProvider";
import { Avatar } from "../../../../components/Avatar";
import { cardArtUrl } from "../../../../lib/cardArtUrl";
import { CardBackFace } from "../../../card-backs/components/CardBackFace";
import { cardBackArt, cardBackById } from "../../../card-backs/lib/cardBacks";
import { useMatch } from "../../MatchContext";
import { championOf, type Champion } from "../../lib/faceOff";
import { playerName } from "../../lib/matchText";
import "../../styles/face-off.css";

/** Milliseconds: the sides meet, stand, and part again. The first and last also set the pace in face-off.css. */
const MEET = 620,
  STAND = 1900,
  PART = 620,
  /** The pictures and the battlefield get this long before the sides ride in without them. */
  PATIENCE = 1500;

/** The leading card stands in the middle, the next ones beside it. */
const FAN = [0, -1, 1];

const loaded = (url: string) => {
  const image = new Image();
  image.src = url;
  return image.decode().catch(() => {});
};

function Side({
  side,
  champion,
  face,
  name,
  under,
  back,
}: {
  side: "you" | "foe";
  champion: Champion;
  face: ReactNode;
  name: string;
  under: string;
  back: string;
}) {
  const { cards, faction } = champion,
    lead = cards[0];
  return (
    <div
      className={`fo-side ${side} ${lead ? "" : "secret"}`}
      style={{ "--tint": faction ? factionInfo[faction]?.color : undefined } as CSSProperties}
    >
      <div
        className="fo-art"
        style={{ backgroundImage: `url(${lead ? cardArtUrl(lead.id) : cardBackArt(back)})` }}
      />
      <div className="fo-cards">
        {FAN.slice(0, lead ? cards.length : 3).map((n, i) => (
          <div key={n} style={{ "--n": n } as CSSProperties} className={n ? "" : "lead"}>
            {lead ? <ArtCard card={cards[i]} detail={false} reduced /> : <CardBackFace id={back} />}
          </div>
        ))}
      </div>
      <div className="fo-name">
        <span className="fo-face">{face}</span>
        <span>
          <b>{name}</b>
          {under && (
            <small>
              {faction && <FactionIcon faction={faction} />}
              {under}
            </small>
          )}
        </span>
      </div>
    </div>
  );
}

/** Before a match: the two sides ride in, face each other for a moment, and part over the battlefield. Any key or click moves on. */
export function FaceOff() {
  const { faceOff } = useMatch();
  return faceOff ? <Meeting /> : null;
}

function Meeting() {
  const {
      artFor,
      customDeck,
      factionSymbol,
      fieldShown,
      hotseat,
      online,
      opponent,
      ownBack,
      setFaceOff,
      setup,
      state,
      view,
      viewer,
      you,
    } = useMatch(),
    { playEffect } = useAudio(),
    foe = other(viewer);
  const [stage, setStage] = useState<"wait" | "meet" | "part">("wait");
  // Whoever could learn something from it is shown no cards: a player elsewhere, one on the same screen, or a rival drafter.
  const sides = useMemo(() => {
    // What this seat may see leaves out the other deck; a match on this machine was set up with both.
    const dealt = setup?.initial ?? state;
    return {
      you: championOf(dealt, viewer, { secret: hotseat, showcase: customDeck?.showcase }),
      foe: championOf(dealt, foe, { secret: hotseat || online || !!setup?.draft }),
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const [painted, setPainted] = useState(false);
  useEffect(() => {
    let open = true;
    void Promise.all(
      [...sides.you.cards, ...sides.foe.cards].map((card) => loaded(cardArtUrl(card.id))),
    ).then(() => open && setPainted(true));
    return () => {
      open = false;
    };
  }, [sides]);
  useEffect(() => {
    const start = () => setStage((now) => (now === "wait" ? "meet" : now)),
      timer = window.setTimeout(start, painted && fieldShown ? 0 : PATIENCE);
    return () => window.clearTimeout(timer);
  }, [painted, fieldShown]);
  useEffect(() => {
    if (stage === "wait") return;
    const timers =
      stage === "meet"
        ? [
            window.setTimeout(() => playEffect("combat.hit"), MEET - 60),
            window.setTimeout(() => setStage("part"), MEET + STAND),
          ]
        : [window.setTimeout(() => setFaceOff(false), PART)];
    return () => timers.forEach(window.clearTimeout);
  }, [stage, playEffect, setFaceOff]);
  useEffect(() => {
    const skip = (event: KeyboardEvent) => {
      event.preventDefault();
      event.stopPropagation();
      setStage("part");
    };
    window.addEventListener("keydown", skip, true);
    return () => window.removeEventListener("keydown", skip, true);
  }, []);
  const face = (id: typeof viewer) => {
      const art = artFor(id);
      return art ? <Avatar id={art} /> : id === foe && online ? <Swords /> : factionSymbol(id);
    },
    allegiance = (champion: Champion) =>
      champion.faction ? msg(factionInfo[champion.faction]?.name ?? champion.faction) : "";
  return (
    <div
      className={`face-off ${stage}`}
      role="dialog"
      aria-label={msg("{v0} against {v1}", {
        v0: playerName(you.name),
        v1: playerName(opponent.name),
      })}
      onClick={() => setStage("part")}
    >
      <Side
        side="you"
        champion={sides.you}
        face={face(viewer)}
        name={playerName(you.name)}
        under={allegiance(sides.you)}
        back={cardBackById(ownBack).id}
      />
      <Side
        side="foe"
        champion={sides.foe}
        face={face(foe)}
        name={playerName(opponent.name)}
        under={allegiance(sides.foe)}
        back={cardBackById(opponent.cardBack).id}
      />
      <div className="fo-seam" aria-hidden="true">
        <i />
        <span>
          <Swords />
        </span>
      </div>
      <p className="fo-first">
        {hotseat || view.active !== viewer
          ? msg("{v0} begins", { v0: playerName(view.players[view.active].name) })
          : msg("You begin")}
      </p>
    </div>
  );
}
