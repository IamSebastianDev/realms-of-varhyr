import { t as msg, useLanguage } from "@realms/ui/i18n";
import { Check, ChevronDown, Cpu, Globe, Swords, Users, X } from "lucide-react";
import { FactionIcon } from "@realms/renderer/FactionIcon";
import { BurnEmbers } from "../../match/components/BurnEmbers";
import { useEffect, useRef, useState } from "react";
import { BuilderDialog } from "../../decks/components/BuilderDialog";
import { CardBackFace } from "../../card-backs/components/CardBackFace";
import { useCardBack } from "../../card-backs/stores/cardBackStore";
import { factionInfo, registry } from "@realms/content";
import { deckRules } from "@realms/contracts";
import { validateDeck } from "@realms/core";
import { missingDeckCopies } from "../../collection/lib/collection";
import { leanings, showcaseOf } from "../../decks/components/DeckShelf";
import "../styles/game-setup.css";
import { AdventurePicker } from "../../adventure/components/AdventurePicker";
import { MultiplayerLobby } from "../../multiplayer/components/MultiplayerLobby";
import type { MatchSession } from "../../match/session/MatchSession";
import { cardArtUrl } from "../../../lib/cardArtUrl";

export type SetupMode = "practice" | "hotseat" | "online" | "adventure";
type Props = {
  mode: SetupMode;
  setMode: (mode: SetupMode) => void;
  close: () => void;
  options: { id: string; name: string; cards: string[]; back?: string }[];
  selected: string;
  setSelected: (id: string) => void;
  ownedCopies: Record<string, number>;
  opponentId: string;
  setOpponentId: (id: string) => void;
  start: (skirmish: boolean) => void;
  startAdventure: () => void;
  startSession: (session: MatchSession) => void;
};

/** One deck as a tile in the deck dialog: art, name, state and sleeve. */
function DeckTile({
  deck,
  ownedCopies,
  selected,
  onPick,
  disabledWhenUnready = false,
}: {
  deck: Props["options"][number];
  ownedCopies: Record<string, number>;
  selected: boolean;
  onPick: () => void;
  disabledWhenUnready?: boolean;
}) {
  const unfinished = validateDeck(deck.cards, registry).length,
    lacking = missingDeckCopies(deck.cards, ownedCopies).length,
    art = showcaseOf(deck)[0],
    back = useCardBack(deck.back);
  return (
    <button
      role="radio"
      aria-checked={selected}
      disabled={disabledWhenUnready && !!(unfinished || lacking) && !selected}
      className={`setup-deck ${unfinished || lacking ? "warn" : ""}`}
      onClick={onPick}
    >
      <span
        className="setup-deck-art"
        style={art ? { backgroundImage: `url(${cardArtUrl(art.id)})` } : undefined}
      />
      <span className="setup-deck-text">
        <b>{msg(deck.name)}</b>
        <small>
          {deck.cards.length} {msg("cards")}
          {unfinished
            ? ` · ${msg("unfinished")}`
            : lacking
              ? ` · ${msg("missing copies")}`
              : ` · ${msg("Ready to play")}`}
        </small>
      </span>
      <CardBackFace id={back} className="setup-deck-sleeve" />
      {selected && <Check size={18} />}
    </button>
  );
}

/** The deck the match is played with, on its own painting: factions, name, size and sleeve. */
function ChosenDeck({ deck, ready }: { deck: Props["options"][number]; ready: boolean }) {
  const back = useCardBack(deck.back);
  return (
    <div className="setup-hero">
      <div>
        <p className="setup-hero-factions">
          {leanings(deck.cards)
            .slice(0, 2)
            .map((faction) => (
              <span key={faction}>
                <FactionIcon faction={faction} />
                {msg(factionInfo[faction]?.name ?? faction)}
              </span>
            ))}
        </p>
        <h3>{msg(deck.name)}</h3>
        <small>
          {deck.cards.length} {msg("cards")}
          {ready && ` · ${msg("Ready to play")}`}
        </small>
      </div>
      <CardBackFace id={back} className="setup-hero-sleeve" />
    </div>
  );
}

export function GameSetup(props: Props) {
  useLanguage();
  const [picking, setPicking] = useState(false),
    changeButton = useRef<HTMLButtonElement>(null);
  const pane = useRef<HTMLElement>(null);
  const chosen = props.options.find((deck) => deck.id === props.selected);
  const missing = chosen ? missingDeckCopies(chosen.cards, props.ownedCopies) : [];
  const issues = chosen ? validateDeck(chosen.cards, registry) : [msg("Choose a deck.")];
  const playable = !!chosen && !issues.length && !missing.length;
  const playing = props.mode !== "adventure";
  const title = playing ? msg("Play a match") : msg("Adventure");
  const scene = playing && chosen ? showcaseOf(chosen)[0] : undefined;
  useEffect(() => {
    pane.current?.querySelector<HTMLButtonElement>("button")?.focus();
  }, []);
  // Opening the pane on a deck that cannot be played moves to the first one that can.
  useEffect(() => {
    if (playable) return;
    const ready = props.options.find(
      (deck) =>
        !validateDeck(deck.cards, registry).length &&
        !missingDeckCopies(deck.cards, props.ownedCopies).length,
    );
    if (ready) props.setSelected(ready.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  function onKeyDown(event: React.KeyboardEvent) {
    if (event.key === msg("Escape")) {
      event.stopPropagation();
      props.close();
    }
    if (event.key !== msg("Tab")) return;
    const elements = Array.from(
      pane.current?.querySelectorAll<HTMLElement>(
        'button:not(:disabled), input:not(:disabled), select:not(:disabled), summary, [tabindex="0"]',
      ) ?? [],
    ).filter((element) => element.getClientRects().length > 0);
    const first = elements[0],
      last = elements[elements.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last?.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first?.focus();
    }
  }
  return (
    <div className="setup-backdrop" onClick={props.close}>
      <section
        ref={pane}
        className={`game-setup-pane ${props.mode === "online" ? "busy" : ""}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="game-setup-title"
        onClick={(event) => event.stopPropagation()}
        onKeyDown={onKeyDown}
      >
        {scene && (
          <span
            key={scene.id}
            className="setup-scene"
            aria-hidden="true"
            style={{ backgroundImage: `url(${cardArtUrl(scene.id)})` }}
          />
        )}
        <header className="setup-heading">
          <h2 id="game-setup-title">{title}</h2>
          <button
            className="setup-close"
            aria-label={msg("Close game setup")}
            onClick={props.close}
          >
            <X size={20} />
          </button>
        </header>
        <div className="setup-scroll">
          {playing && chosen && <ChosenDeck deck={chosen} ready={playable} />}
          {playing && (
            <div className="setup-modes setup-opponents" role="group" aria-label={msg("Opponent")}>
              <button
                aria-pressed={props.mode === "practice"}
                onClick={() => props.setMode("practice")}
              >
                <Cpu size={26} />
                <b>{msg("Computer")}</b>
                <small>{msg("Play against the computer")}</small>
              </button>
              <button
                aria-pressed={props.mode === "online"}
                onClick={() => props.setMode("online")}
              >
                <Globe size={26} />
                <b>{msg("Friend online")}</b>
                <small>{msg("Share a room code")}</small>
              </button>
              <button
                aria-pressed={props.mode === "hotseat"}
                onClick={() => props.setMode("hotseat")}
              >
                <Users size={26} />
                <b>{msg("Same device")}</b>
                <small>{msg("Take turns on one screen")}</small>
              </button>
            </div>
          )}
          {props.mode === "adventure" ? (
            <AdventurePicker onStarted={props.startAdventure} />
          ) : props.mode === "online" ? (
            <MultiplayerLobby
              compact
              decks={props.options}
              selected={props.selected}
              onSelectDeck={props.setSelected}
              onStart={props.startSession}
            />
          ) : (
            <div className="local-game-setup">
              {picking && (
                <BuilderDialog
                  title={msg("Choose a deck")}
                  origin={changeButton.current}
                  close={() => setPicking(false)}
                >
                  <div className="setup-deck-grid" role="radiogroup" aria-label={msg("Your deck")}>
                    {[...props.options]
                      .sort(
                        (a, b) =>
                          Number(
                            !!(
                              validateDeck(a.cards, registry).length ||
                              missingDeckCopies(a.cards, props.ownedCopies).length
                            ),
                          ) -
                          Number(
                            !!(
                              validateDeck(b.cards, registry).length ||
                              missingDeckCopies(b.cards, props.ownedCopies).length
                            ),
                          ),
                      )
                      .map((deck) => (
                        <DeckTile
                          key={deck.id}
                          deck={deck}
                          ownedCopies={props.ownedCopies}
                          selected={deck.id === props.selected}
                          disabledWhenUnready
                          onPick={() => {
                            props.setSelected(deck.id);
                            setPicking(false);
                          }}
                        />
                      ))}
                  </div>
                </BuilderDialog>
              )}
              {!playable && (
                <p className="deck-warning" role="status">
                  {missing.length
                    ? msg("You need {v0} more owned copies. Open boosters or edit this deck.", {
                        v0: missing.reduce((sum, card) => sum + card.missing, 0),
                      })
                    : chosen && chosen.cards.length < deckRules.minimumCards
                      ? msg("Add at least {v0} cards to play.", { v0: deckRules.minimumCards })
                      : issues[0]}
                </p>
              )}
              <div className="setup-actions">
                <button
                  ref={changeButton}
                  className="setup-change"
                  onClick={() => setPicking(true)}
                >
                  {chosen ? msg("Change deck") : msg("Choose a deck")}
                  <ChevronDown size={16} />
                </button>
                <button
                  className="gold-button start-play setup-start"
                  disabled={!playable}
                  onClick={() => props.start(false)}
                >
                  <BurnEmbers />
                  <span>{msg("Start game")}</span>
                  <Swords size={23} />
                </button>
              </div>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
