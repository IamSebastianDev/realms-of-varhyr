import { t as msg, useLanguage } from "@realms/ui/i18n";
import { useEffect, useState, type ReactNode, type CSSProperties } from "react";
import { ArrowRight, Download, Heart } from "lucide-react";
import type { GameState, PlayerId, Registry } from "@realms/contracts";
import { other } from "@realms/core";
import { ArtCard } from "@realms/ui/CardPresentation";
import { CrownIcon } from "../../../components/Crowns";
import { PeekBackdrop } from "./Peek";
import { decidingCard, matchStats, type SideStats } from "../lib/matchStats";
import { cardArtUrl } from "../../../lib/cardArtUrl";
import packArt from "../../../../../../assets/boosters/store-pack.webp";

type Reward = { crowns: number; boosters: number; saved: boolean } | null;
type Props = {
  state: GameState;
  viewer: PlayerId;
  registry: Registry;
  reduced: boolean;
  /** A player's portrait, or their faction's mark. */
  face: (id: PlayerId) => ReactNode;
  reward: Reward;
  onMenu: () => void;
  onAgain?: () => void;
  /** Why the same match cannot be played again; shown in place of the button. */
  againBlocked?: string;
  onExport?: () => void;
  onReview?: () => void;
  reviewLabel?: string;
  menuLabel?: string;
};

/** A number that climbs to its value, so a total reads as something that was earned. */
function Count({ to, delay = 0, reduced }: { to: number; delay?: number; reduced: boolean }) {
  useLanguage();
  const [value, setValue] = useState(reduced ? to : 0);
  useEffect(() => {
    if (reduced || to === 0) {
      setValue(to);
      return;
    }
    let frame = 0,
      start = 0;
    const timer = setTimeout(() => {
      const tick = (now: number) => {
        start ||= now;
        const t = Math.min(1, (now - start) / 750);
        setValue(Math.round(to * (1 - Math.pow(1 - t, 3))));
        if (t < 1) frame = requestAnimationFrame(tick);
      };
      frame = requestAnimationFrame(tick);
    }, delay);
    return () => {
      clearTimeout(timer);
      cancelAnimationFrame(frame);
    };
  }, [to, delay, reduced]);
  return <>{value}</>;
}

type Row = { key: string; label: string; pick: (s: SideStats) => number };
const rows: Row[] = [
  { key: "damage", label: "Damage dealt", pick: (s) => s.damageDealt },
  { key: "kills", label: "Creatures destroyed", pick: (s) => s.creaturesDestroyed },
  { key: "played", label: "Cards played", pick: (s) => s.cardsPlayed },
  { key: "attacks", label: "Attacks launched", pick: (s) => s.attacks },
  { key: "energy", label: "Energy channelled", pick: (s) => s.energy },
  { key: "healed", label: "Life restored", pick: (s) => s.healed },
];

/** One side of the field: portrait, name and the life it had left. */
function Side({
  name,
  life,
  face,
  winner,
  reduced,
  foe = false,
}: {
  name: string;
  life: number;
  face: ReactNode;
  winner: boolean;
  reduced: boolean;
  foe?: boolean;
}) {
  return (
    <div className={`ms-side ${foe ? "foe" : "you"} ${winner ? "winner" : ""}`}>
      <span className="ms-face">{face}</span>
      <span className="ms-name">
        <b>{msg(name)}</b>
        <small>
          <Heart size={13} aria-hidden="true" />
          <Count to={Math.max(0, life)} delay={500} reduced={reduced} /> {msg("life left")}
        </small>
      </span>
    </div>
  );
}

const SHOWN_FALLEN = 7;
/** The dead of one side, as small darkened pictures. */
function Fallen({ label, ids, registry }: { label: string; ids: string[]; registry: Registry }) {
  const more = ids.length - SHOWN_FALLEN;
  return (
    <div>
      <small>{label}</small>
      {ids.length ? (
        <ul>
          {ids.slice(0, more > 0 ? SHOWN_FALLEN - 1 : SHOWN_FALLEN).map((id, i) => (
            <li
              key={i}
              title={msg(registry.cards[id].name)}
              aria-label={msg(registry.cards[id].name)}
              style={{ backgroundImage: `url(${cardArtUrl(id)})` }}
            />
          ))}
          {more > 0 && <li className="more">+{more + 1}</li>}
        </ul>
      ) : (
        <p>{msg("None fell")}</p>
      )}
    </div>
  );
}

export function MatchSummary({
  state,
  viewer,
  registry,
  reduced,
  face,
  reward,
  onMenu,
  onAgain,
  againBlocked,
  onExport,
  onReview,
  reviewLabel = msg("Review this match"),
  menuLabel,
}: Props) {
  useLanguage();
  const stats = matchStats(state, registry),
    foe = other(viewer),
    outcome = state.outcome;
  const won = outcome === viewer,
    drew = outcome === "draw",
    tone = drew ? "draw" : won ? "won" : "lost";
  const winnerName = outcome && outcome !== "draw" ? state.players[outcome].name : "";
  const verdict = drew ? msg("Draw") : won ? msg("Victory") : msg("Defeat");
  const sub = drew
    ? msg("Both sides fell in the same resolution.")
    : state.outcomeReason === "concede"
      ? msg("{v0} concedes. {v1} wins.", {
          v0: state.players[other(outcome as PlayerId)].name,
          v1: winnerName,
        })
      : state.outcomeReason === "empty-library"
        ? msg("{v0} exhausted their library. {v1} wins.", {
            v0: state.players[other(outcome as PlayerId)].name,
            v1: winnerName,
          })
        : msg("{v0} claims the battlefield.", { v0: winnerName });
  const me = stats[viewer],
    them = stats[foe];
  const shown = rows.filter((row) => row.pick(me) + row.pick(them) > 0);
  const step = (i: number): CSSProperties => ({ "--i": i }) as CSSProperties;
  const again = againBlocked ? undefined : onAgain,
    hero = decidingCard(state, registry),
    biggest = Math.max(me.biggestHit, them.biggestHit),
    top = me.topAttacker;
  const facts = [
    state.turn === 1 ? msg("1 turn fought") : msg("{v0} turns fought", { v0: state.turn }),
    biggest > 0 &&
      msg("Biggest blow: {v0} by {v1}", {
        v0: biggest,
        v1: state.players[me.biggestHit >= them.biggestHit ? viewer : foe].name,
      }),
    top &&
      msg("Most attacks: {v0}, {v1}", {
        v0: msg(top.name),
        v1: top.attacks,
      }),
  ].filter(Boolean);
  return (
    <PeekBackdrop className={`ms-backdrop ${tone}`} back={msg("Back to the summary")}>
      <div className="ms-air" aria-hidden="true">
        {Array.from({ length: 16 }, (_, i) => (
          <i
            key={i}
            style={
              {
                "--x": `${(i * 37 + 4) % 100}%`,
                "--d": `${9 + (i % 5) * 1.6}s`,
                "--l": `${-(i * 1.7)}s`,
                "--s": 0.6 + (i % 4) * 0.3,
              } as CSSProperties
            }
          />
        ))}
      </div>
      <div
        className={`ms ${tone} ${hero ? "" : "no-hero"}`}
        role="dialog"
        aria-label={msg("Match summary")}
      >
        {hero && (
          <figure className="ms-hero">
            <span className="ms-glow" aria-hidden="true" />
            <div className="ms-card">
              <ArtCard card={hero.card} reduced={reduced} />
            </div>
            <figcaption>
              {hero.blow
                ? msg("Struck the last blow")
                : won
                  ? msg("Led your side")
                  : msg("Led the other side")}
            </figcaption>
          </figure>
        )}
        <div className="ms-story">
          <header className="ms-head">
            <h2>{verdict}</h2>
            <p>{sub}</p>
          </header>
          <div className="ms-lives">
            <Side
              name={state.players[viewer].name}
              life={state.players[viewer].life}
              face={face(viewer)}
              winner={won}
              reduced={reduced}
            />
            <Side
              name={state.players[foe].name}
              life={state.players[foe].life}
              face={face(foe)}
              winner={outcome === foe}
              reduced={reduced}
              foe
            />
          </div>
          {reward && (
            <div className="ms-reward" role="status">
              <span className="ms-prize">
                <CrownIcon tilt />
                <span>
                  <b>
                    <Count to={reward.crowns} delay={900} reduced={reduced} />
                  </b>
                  <small>{msg("crowns")}</small>
                </span>
              </span>
              <span className="ms-prize">
                <img src={packArt} alt="" draggable={false} />
                <span>
                  <b>{reward.boosters}</b>
                  <small>{reward.boosters === 1 ? msg("booster") : msg("boosters")}</small>
                </span>
              </span>
              {!reward.saved && (
                <small className="ms-unsaved">
                  {msg("Available this session; browser storage could not save the reward.")}
                </small>
              )}
            </div>
          )}
          <div className="ms-tape">
            {shown.map((row, i) => {
              const a = row.pick(me),
                b = row.pick(them),
                most = Math.max(a, b, 1);
              return (
                <div
                  className={`ms-row ${a > b ? "lead-you" : b > a ? "lead-foe" : ""}`}
                  style={step(i)}
                  key={row.key}
                >
                  <span className="ms-val you">
                    <Count to={a} delay={700 + i * 70} reduced={reduced} />
                  </span>
                  <span className="ms-bar you">
                    <i style={{ "--w": `${(a / most) * 100}%` } as CSSProperties} />
                  </span>
                  <span className="ms-label">{msg(row.label)}</span>
                  <span className="ms-bar foe">
                    <i style={{ "--w": `${(b / most) * 100}%` } as CSSProperties} />
                  </span>
                  <span className="ms-val foe">
                    <Count to={b} delay={700 + i * 70} reduced={reduced} />
                  </span>
                </div>
              );
            })}
          </div>
          <p className="ms-facts">
            {facts.map((fact, i) => (
              <span key={i}>{fact}</span>
            ))}
          </p>
          {me.fallen.length + them.fallen.length > 0 && (
            <div className="ms-fallen">
              <Fallen label={msg("Your fallen")} ids={me.fallen} registry={registry} />
              <Fallen label={msg("Their fallen")} ids={them.fallen} registry={registry} />
            </div>
          )}
          <div className="ms-actions">
            {again && (
              <button className="gold-button" onClick={again}>
                {msg("Play again")}
                <ArrowRight size={16} />
              </button>
            )}
            <button className={again ? "outline-button" : "gold-button"} onClick={onMenu}>
              {menuLabel ?? msg("Main menu")}
            </button>
            {onReview && (
              <button className="outline-button" onClick={onReview}>
                {reviewLabel}
              </button>
            )}
            {onExport && (
              <button className="outline-button" onClick={onExport}>
                {msg("Save replay")}
                <Download size={15} />
              </button>
            )}
            {onAgain && againBlocked && (
              <p className="ms-blocked" role="status">
                {againBlocked}
              </p>
            )}
          </div>
        </div>
      </div>
    </PeekBackdrop>
  );
}
