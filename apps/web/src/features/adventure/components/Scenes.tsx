import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { Heart, Layers, Swords } from "lucide-react";
import { factionInfo } from "@realms/content";
import {
  available,
  enemyOf,
  eventOf,
  priceOf,
  text,
  type AdventureDef,
  type Choice,
  type RunState,
  type View,
} from "@realms/adventure";
import { ArtCard } from "@realms/ui/CardPresentation";
import { t as msg, useLanguage } from "@realms/ui/i18n";
import { useAudio } from "../../../app/providers/AudioProvider";
import { SilverIcon } from "../../../components/Crowns";
import { paintingOf, places, vanguard, type PlaceName } from "../lib/adventureMedia";
import { adventureContent } from "../stores/adventureStore";
import { Painting } from "./Painting";

/** An authored scene: a painting, text over it, and either Continue or the choices. Reading is never timed. */
export function EventScene({
  def,
  run,
  view,
  reduced,
  next,
  choose,
}: {
  def: AdventureDef;
  run: RunState;
  view: Extract<View, { kind: "event" }>;
  reduced: boolean;
  next: () => void;
  choose: (choice: Choice) => void;
}) {
  const language = useLanguage();
  const event = eventOf(def, view.event);
  if (!event) return null;
  const last = view.beat >= event.beats.length - 1,
    chosen = event.choices?.find((choice) => choice.id === view.chosen),
    choices = !chosen && last && event.choices?.length ? event.choices : null;
  const body = chosen ? text(chosen.result, language) : text(event.beats[view.beat], language);
  return (
    <section
      className="adv-scene"
      role="dialog"
      aria-modal="true"
      aria-label={text(event.title, language) || msg("Story")}
      style={{ ["--tint" as string]: factionInfo[def.faction]?.color }}
    >
      <Painting
        picture={paintingOf(def, event.beats[view.beat]?.art ?? event.art)}
        reduced={reduced}
      />
      <div className={`adv-scene-text ${choices ? "has-choices" : ""}`}>
        <div className="adv-scene-story">
          {event.title && <h2>{text(event.title, language)}</h2>}
          <p key={`${view.beat}-${view.chosen ?? ""}`} aria-live="polite">
            {body}
          </p>
        </div>
        <div className="adv-scene-actions">
          {choices ? (
            choices.map((choice) => (
              <button
                key={choice.id}
                className="bronze-button adv-choice"
                disabled={!available(run, choice.when)}
                onClick={() => choose(choice)}
              >
                {text(choice.label, language)}
              </button>
            ))
          ) : (
            <button className="bronze-button adv-onward" onClick={next} autoFocus>
              {msg("Continue")}
            </button>
          )}
          {event.beats.length > 1 && (
            <span className="adv-scene-progress" aria-hidden="true">
              {event.beats.map((_, index) => (
                <i key={index} className={index <= view.beat ? "is-read" : ""} />
              ))}
            </span>
          )}
        </div>
      </div>
    </section>
  );
}

/** The opponent waiting at a battle location: its own painting, or the ones who ride in front. */
export function BattleIntro({
  def,
  view,
  fight,
}: {
  def: AdventureDef;
  view: Extract<View, { kind: "battle" }>;
  fight: () => void;
}) {
  const language = useLanguage();
  const enemy = enemyOf(def, view.enemy);
  if (!enemy) return null;
  const painted = paintingOf(def, enemy.art)?.url,
    riders = painted ? [] : vanguard(enemy);
  // The leader stands in the middle and in front.
  const line = [riders[1], riders[0], riders[2]].filter(Boolean);
  return (
    <div className="adv-dialog-backdrop">
      <section
        className={`adv-battle ${view.elite ? "is-elite" : ""}`}
        role="dialog"
        aria-modal="true"
        aria-label={text(enemy.name, language)}
        style={{ ["--tint" as string]: factionInfo[enemy.faction]?.color }}
      >
        <div className="adv-battle-line" aria-hidden="true">
          {painted ? (
            <span className="is-painting" style={{ backgroundImage: `url("${painted}")` }} />
          ) : (
            line.map((card) => (
              <span key={card.id} className={card === riders[0] ? "is-leader" : ""}>
                <i style={{ backgroundImage: `url("${card.art}")` }} />
              </span>
            ))
          )}
        </div>
        <div className="adv-battle-copy">
          <small>{view.elite ? msg("Elite battle") : msg("Battle")}</small>
          <h2>{text(enemy.name, language)}</h2>
          <p>
            {text(enemy.intro, language) || msg(factionInfo[enemy.faction]?.name ?? enemy.faction)}
          </p>
          <div className="adv-battle-actions">
            {!!enemy.life && (
              <span className="adv-battle-life" title={msg("Life")}>
                <Heart size={17} aria-hidden="true" />
                <b>{enemy.life}</b>
                <span className="sr-only">{msg("Life")}</span>
              </span>
            )}
            <button className="gold-button" onClick={fight} autoFocus>
              <Swords size={17} />
              {msg("Fight")}
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}

/** A legendary encounter is recorded immediately and is awarded to the account when the run ends. */
export function RecruitView({
  view,
  reduced,
  next,
}: {
  view: Extract<View, { kind: "recruit" }>;
  reduced: boolean;
  next: () => void;
}) {
  const card = adventureContent.cards[view.card];
  if (!card) return null;
  return (
    <div className="adv-dialog-backdrop adv-recruit-backdrop">
      <section
        className="adv-recruit"
        role="dialog"
        aria-modal="true"
        aria-label={msg("Legendary discovered")}
      >
        <div className="adv-recruit-card">
          <ArtCard card={card} reduced={reduced} animated={!reduced} />
        </div>
        <div className="adv-recruit-copy">
          <small>{msg("Legendary discovered")}</small>
          <h2>{msg(card.name)}</h2>
          <p>
            {view.added
              ? msg("This card has joined your adventure deck.")
              : msg("You encountered this legendary during your adventure.")}
          </p>
          <p>{msg("It will be added to your collection when the adventure ends.")}</p>
          <button className="gold-button" onClick={next} autoFocus>
            {msg("Continue")}
          </button>
        </div>
      </section>
    </div>
  );
}

/** A card leaves the table before the run moves on, so that one sees it go. */
function useParting(reduced: boolean) {
  const { playEffect } = useAudio();
  const [gone, setGone] = useState<string | null>(null);
  const timer = useRef(0);
  useEffect(() => () => clearTimeout(timer.current), []);
  function part(id: string, then: () => void) {
    if (gone) return;
    playEffect("draft.pick");
    if (reduced) return then();
    setGone(id);
    timer.current = window.setTimeout(() => {
      setGone(null);
      then();
    }, 420);
  }
  return { gone, part };
}

/** A place seen from above, with cards laid out on it. */
function Place({
  name,
  label,
  title,
  note,
  run,
  reduced,
  busy = false,
  showDeck,
  children,
  actions,
}: {
  name: PlaceName;
  label: string;
  title: string;
  note?: ReactNode;
  run: RunState;
  reduced: boolean;
  busy?: boolean;
  showDeck?: () => void;
  children: ReactNode;
  actions: ReactNode;
}) {
  return (
    <section
      className={`adv-place is-${name} ${busy ? "is-busy" : ""}`}
      role="dialog"
      aria-modal="true"
      aria-label={label}
    >
      <Painting picture={places[name]} reduced={reduced} />
      <header>
        <h2>{title}</h2>
        {note}
      </header>
      {children}
      <footer>
        {showDeck && (
          <button
            className="outline-button"
            onClick={showDeck}
            title={msg("{v0} cards in your deck", { v0: run.deck.length })}
          >
            <Layers size={15} />
            {msg("Your deck")} · {run.deck.length}
          </button>
        )}
        {actions}
      </footer>
    </section>
  );
}
const laid = (index: number, count: number) =>
  ({ "--i": index, "--from-middle": index - (count - 1) / 2 }) as CSSProperties;

/** Choose from a pick pack: after a battle, or from a scene. */
export function PickView({
  run,
  view,
  reduced,
  take,
  skip,
  showDeck,
}: {
  run: RunState;
  view: Extract<View, { kind: "pick" }>;
  reduced: boolean;
  take: (card: string) => void;
  skip: () => void;
  showDeck: () => void;
}) {
  const { gone, part } = useParting(reduced);
  const left = view.pick - view.taken;
  return (
    <Place
      name="spoils"
      label={msg("Choose a card")}
      title={view.source === "battle" ? msg("Spoils") : msg("Choose a card")}
      note={
        <span>{msg("Pick {v0} of {v1}", { v0: left, v1: view.cards.length + view.taken })}</span>
      }
      run={run}
      reduced={reduced}
      busy={!!gone}
      showDeck={showDeck}
      actions={
        <button className="outline-button" disabled={!!gone} onClick={skip}>
          {view.taken ? msg("Done") : msg("Take nothing")}
        </button>
      }
    >
      <div className="adv-place-cards">
        {view.cards.map((id, index) => {
          const card = adventureContent.cards[id]!,
            copies = run.deck.filter((other) => other === id).length;
          return (
            <button
              key={id}
              data-silent
              className={`adv-laid pick ${gone === id ? "is-taken" : ""}`}
              style={laid(index, view.cards.length)}
              onClick={() => part(id, () => take(id))}
              aria-label={msg("Take {v0}", { v0: card.name })}
            >
              <ArtCard card={card} reduced={reduced} />
              <small>{copies > 0 && msg("{v0} in deck", { v0: copies })}</small>
            </button>
          );
        })}
      </div>
    </Place>
  );
}

export function ShopView({
  def,
  run,
  view,
  reduced,
  buy,
  leave,
  showDeck,
}: {
  def: AdventureDef;
  run: RunState;
  view: Extract<View, { kind: "shop" }>;
  reduced: boolean;
  buy: (card: string) => void;
  leave: () => void;
  showDeck: () => void;
}) {
  const { gone, part } = useParting(reduced);
  return (
    <Place
      name="market"
      label={msg("Shop")}
      title={msg("Wares")}
      note={
        <span className="adv-purse" title={msg("Silver carried on this adventure")}>
          <SilverIcon tilt />
          <b key={run.silver}>{run.silver}</b>
        </span>
      }
      run={run}
      reduced={reduced}
      busy={!!gone}
      showDeck={showDeck}
      actions={
        <button className="outline-button" disabled={!!gone} onClick={leave}>
          {msg("Done")}
        </button>
      }
    >
      <div className="adv-place-cards">
        {view.stock.map((id, index) => {
          const card = adventureContent.cards[id]!,
            sold = view.bought.includes(id),
            price = priceOf(def, adventureContent, id);
          return (
            <div
              key={id}
              className={`adv-laid ${sold ? "is-sold" : ""} ${gone === id ? "is-taken" : ""}`}
              style={laid(index, view.stock.length)}
            >
              <ArtCard card={card} reduced={reduced} />
              <button
                className="adv-price"
                data-silent
                disabled={sold || run.silver < price}
                onClick={() => part(id, () => buy(id))}
                aria-label={sold ? msg("Sold") : msg("Buy for {v0} silver", { v0: price })}
                title={sold ? undefined : msg("Buy for {v0} silver", { v0: price })}
              >
                {sold ? (
                  msg("Sold")
                ) : (
                  <>
                    <SilverIcon />
                    {price}
                  </>
                )}
              </button>
            </div>
          );
        })}
      </div>
    </Place>
  );
}

/** A camp: take one of the offered cards, swap a card of your deck for one, or drop a card. One choice, then on. */
export function ImproveView({
  run,
  view,
  reduced,
  take,
  exchange,
  remove,
  skip,
  showDeck,
  minimum,
}: {
  run: RunState;
  view: Extract<View, { kind: "improve" }>;
  reduced: boolean;
  take: (card: string) => void;
  exchange: (out: string, card: string) => void;
  remove: (card: string) => void;
  skip: () => void;
  showDeck: () => void;
  minimum: number;
}) {
  const [step, setStep] = useState<{ kind: "swap"; card: string } | { kind: "remove" } | null>(
    null,
  );
  const { gone, part } = useParting(reduced);
  if (step) {
    const own = [...new Set(run.deck)],
      full = step.kind === "remove" && run.deck.length <= minimum;
    return (
      <Place
        name="camp"
        label={msg("Choose a card")}
        title={
          step.kind === "swap" ? msg("Choose a card to give up") : msg("Choose a card to drop")
        }
        note={
          full && (
            <span className="adv-notice">
              {msg("Your deck is down to {v0} cards. Add a card before dropping another.", {
                v0: minimum,
              })}
            </span>
          )
        }
        run={run}
        reduced={reduced}
        busy={!!gone}
        actions={
          <button className="outline-button" disabled={!!gone} onClick={() => setStep(null)}>
            {msg("Never mind")}
          </button>
        }
      >
        <div className="adv-place-cards is-deck">
          {own.map((id, index) => {
            const card = adventureContent.cards[id]!,
              count = run.deck.filter((other) => other === id).length;
            return (
              <button
                key={id}
                data-silent
                className={`adv-laid pick ${gone === id ? "is-taken" : ""}`}
                style={laid(index, own.length)}
                disabled={full}
                onClick={() =>
                  part(id, () => (step.kind === "swap" ? exchange(id, step.card) : remove(id)))
                }
                aria-label={`${msg(card.name)}${count > 1 ? ` ×${count}` : ""}`}
              >
                <ArtCard card={card} reduced={reduced} />
                <small>{count > 1 && `×${count}`}</small>
              </button>
            );
          })}
        </div>
      </Place>
    );
  }
  return (
    <Place
      name="camp"
      label={msg("Camp")}
      title={msg("Camp")}
      note={<span>{msg("Add one card, swap one, or drop one")}</span>}
      run={run}
      reduced={reduced}
      busy={!!gone}
      showDeck={showDeck}
      actions={
        <>
          <button
            className="outline-button"
            disabled={!!gone}
            onClick={() => setStep({ kind: "remove" })}
          >
            {msg("Drop a card")}
          </button>
          <button className="outline-button" disabled={!!gone} onClick={skip}>
            {msg("Move on")}
          </button>
        </>
      }
    >
      <div className="adv-place-cards">
        {view.cards.map((id, index) => {
          const card = adventureContent.cards[id]!;
          return (
            <div
              key={id}
              className={`adv-laid ${gone === id ? "is-taken" : ""}`}
              style={laid(index, view.cards.length)}
            >
              <ArtCard card={card} reduced={reduced} />
              <div className="adv-laid-actions">
                <button
                  className="gold-button"
                  data-silent
                  disabled={!!gone}
                  onClick={() => part(id, () => take(id))}
                >
                  {msg("Add")}
                </button>
                <button
                  className="outline-button"
                  disabled={!!gone}
                  onClick={() => setStep({ kind: "swap", card: id })}
                >
                  {msg("Swap")}
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </Place>
  );
}
