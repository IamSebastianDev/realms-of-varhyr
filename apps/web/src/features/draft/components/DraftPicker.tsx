import { heldDrag, holdDrag, releaseDrag } from "../lib/dragPayload";
import { useEffect, useLayoutEffect, useRef, useState, type DragEvent } from "react";
import { Check } from "lucide-react";
import { useAudio } from "../../../app/providers/AudioProvider";
import { t as msg, useLanguage } from "@realms/ui/i18n";
import { registry } from "@realms/content";
import type { CardDefinition } from "@realms/contracts";
import { ArtCard } from "@realms/ui/CardPresentation";
import { maybeRectOf } from "@realms/ui/stage";
import { botNamesFor, draftRules, type DraftPreset, type DraftRun } from "@realms/draft";
import { DraftBackdrop } from "./DraftHubArt";
import { DraftPane } from "./DraftPane";
import { PackDeal } from "./PackDeal";
import { Rail, Workshop } from "../../../components/Workshop";
import { hasWebGL } from "../../boosters/components/packScene";
import { CardBackFace } from "../../card-backs/components/CardBackFace";
import { useCardBack } from "../../card-backs/stores/cardBackStore";
import { BuilderDialog } from "../../decks/components/BuilderDialog";
import { factionColor, factionName } from "../lib/factionTools";
import { welcome } from "../../../lib/cardFlight";
import { flyPack, liftPack, type Flight } from "../lib/pickFlight";

/** The packs already torn open: coming back to the table does not open them again. */
const opened = new Set<string>();

/** At a table with other people: who is still choosing, and when time runs out. */
export type TableStatus = {
  waiting: string[];
  mine: boolean;
  deadline: number | null;
  connected: boolean;
};
const useSecondsLeft = (deadline: number | null) => {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (deadline === null) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(timer);
  }, [deadline]);
  return deadline === null ? null : Math.max(0, Math.ceil((deadline - now) / 1000));
};

/** Two taps within this many milliseconds take a card, as a double click does. */
const DOUBLE_TAP = 420;

/** The pick screen: the pack on the table, your picks in the deckbuilder's pane. Double-click a card to take it, or drag it over. */
export function DraftPicker({
  run,
  preset,
  reduced,
  pick,
  back,
  inspect,
  status,
}: {
  run: DraftRun;
  preset: DraftPreset;
  reduced: boolean;
  pick: (cardId: string) => void;
  back: () => void;
  inspect: (card: CardDefinition) => void;
  status?: TableStatus;
}) {
  useLanguage();
  const [chosen, setChosen] = useState<number | null>(null);
  /** The last tap of a finger: browsers do not agree on what a double tap is, so it is told here. */
  const tap = useRef({ finger: false, index: -1, at: 0 });
  const [over, setOver] = useState(false);
  const state = run.draft,
    pack = state.held[0]!,
    mine = state.picks[0]!;
  const [next, previous] = run.table
    ? [run.table.names[1], run.table.names[2]]
    : botNamesFor(run.seed);
  const seconds = useSecondsLeft(status?.deadline ?? null),
    chosenAlready = !!status && !status.mine;
  useEffect(() => {
    setChosen(null);
    tap.current.index = -1;
  }, [state.round, state.step]);
  const total = preset.rounds * preset.packSize;
  /** The first half is everybody's shared faction; in the second you opened boosters of the one you chose. */
  const second = state.round >= draftRules.phaseRounds,
    faction = second ? (state.factions[0] ?? state.pod) : state.pod;
  const { playEffect } = useAudio(),
    sleeve = useCardBack(undefined);
  const table = useRef<HTMLDivElement>(null),
    layer = useRef<HTMLDivElement>(null),
    pile = useRef<HTMLButtonElement>(null),
    flight = useRef<Flight | null>(null),
    [listing, setListing] = useState(false);
  // Every round starts with a pack that tears open; the packs after it are handed over by a neighbour.
  const round = `${run.seed}:${state.round}`,
    [dealing, setDealing] = useState(""),
    fresh = state.step === 0 && !opened.has(round),
    tearing = fresh && hasWebGL && !reduced;
  const dealt = () => {
    if (opened.has(round)) return;
    opened.add(round);
    setDealing(round);
    playEffect("card.flip");
  };
  // The card just taken flies to its place, once that is there; the rest goes to the neighbour.
  useLayoutEffect(() => {
    const going = flight.current;
    flight.current = null;
    if (!going || !layer.current || reduced) return;
    const row = layer.current.parentElement?.querySelector(
      `.draft-pane [data-card="${CSS.escape(mine.at(-1) ?? "")}"]`,
    );
    row?.scrollIntoView({ block: "nearest" });
    const goal = row?.getClientRects().length ? row : pile.current;
    flyPack(going, layer.current, maybeRectOf(goal));
    welcome(goal, 380);
  }, [mine.length]); // eslint-disable-line react-hooks/exhaustive-deps
  const take = (index: number) => {
    if (chosenAlready || (!status?.connected && status)) return;
    if (table.current && !reduced) flight.current = liftPack(table.current.children, index);
    setChosen(null);
    playEffect("draft.pick");
    pick(pack[index]!);
  };
  const choose = (index: number, time: number) => {
    const last = tap.current;
    tap.current = { ...last, index, at: time };
    if (last.finger && last.index === index && time - last.at < DOUBLE_TAP) take(index);
    else setChosen(index);
  };
  const drop = {
    over,
    onDragOver: (event: DragEvent) => {
      event.preventDefault();
      setOver(true);
    },
    onDragLeave: () => setOver(false),
    onDrop: (event: DragEvent) => {
      event.preventDefault();
      setOver(false);
      const raw = heldDrag("pick") ?? event.dataTransfer.getData("text/plain"),
        index = Number(raw);
      releaseDrag();
      if (raw !== "" && Number.isInteger(index) && pack[index]) take(index);
    },
  };
  return (
    <Workshop
      label={msg("Draft picks")}
      className="draft-workshop draft-picker"
      style={{ ["--pack-color" as string]: factionColor(faction) }}
      backdrop={<DraftBackdrop faction={faction} />}
      panelLabel={msg("Cards in your pack")}
      back={{ label: msg("Back to the draft overview"), onClick: back }}
      title={msg("Pick a card")}
      subtitle={
        pack.length === 1
          ? msg("Round {v0} of {v1} · last card", { v0: state.round + 1, v1: preset.rounds })
          : msg("Round {v0} of {v1} · {v2} cards in this pack", {
              v0: state.round + 1,
              v1: preset.rounds,
              v2: pack.length,
            })
      }
      rail={
        <Rail className={`draft-rail ${over ? "drop-over" : ""}`}>
          {/* Where there is no room for the pane, the picks lie here as a pile that opens the list. */}
          <button
            ref={pile}
            className="draft-pile"
            aria-label={msg("Your picks")}
            onClick={() => setListing(true)}
            onDragOver={drop.onDragOver}
            onDragLeave={drop.onDragLeave}
            onDrop={drop.onDrop}
          >
            <span className="draft-pile-cards" aria-hidden="true">
              {(mine.length ? mine.slice(-3) : [null]).map((id, index) => (
                <i
                  key={index}
                  style={id ? { backgroundImage: `url("${registry.cards[id]!.art}")` } : undefined}
                />
              ))}
            </span>
            <span>
              <b>{mine.length}</b> / {total} {msg("picked")}
            </span>
          </button>
          <div className="draft-rail-words">
            <p>
              {second
                ? msg("Second half: you opened {v0} boosters.", { v0: msg(factionName(faction)) })
                : msg("First half: every booster is {v0}.", { v0: msg(factionName(faction)) })}{" "}
              {msg("You pass what is left to {v0} and receive a pack from {v1}.", {
                v0: next,
                v1: previous,
              })}
            </p>
            <p className="draft-rail-hint">
              {msg("Tap a card to read it, tap it twice to take it.")}
            </p>
            {status && (
              <p className="draft-table-status" role="status">
                {!status.connected
                  ? msg("Reconnecting to the table…")
                  : chosenAlready
                    ? msg("Waiting for {v0}…", { v0: status.waiting.join(", ") || "…" })
                    : seconds !== null
                      ? msg("{v0} s to choose. A bot picks for you after that.", { v0: seconds })
                      : ""}
              </p>
            )}
          </div>
          <button
            className="gold-button draft-take"
            disabled={chosen === null || chosenAlready}
            onClick={() => chosen !== null && take(chosen)}
          >
            {chosenAlready
              ? msg("Card chosen")
              : chosen === null
                ? msg("Choose a card")
                : msg("Take card")}
            <Check size={18} />
          </button>
        </Rail>
      }
      pane={
        <DraftPane
          cards={mine}
          target={total}
          unit={msg("picked")}
          inspect={inspect}
          footer={msg("Double-click a card or drag it here to take it.")}
          drop={drop}
        />
      }
      overlays={
        <>
          <div className="draft-flight" ref={layer} aria-hidden="true" />
          {tearing && <PackDeal key={round} faction={faction} table={table} done={dealt} />}
          {listing && (
            <BuilderDialog
              title={msg("Your picks")}
              className="draft-picks-dialog"
              origin={pile.current}
              close={() => setListing(false)}
            >
              <DraftPane cards={mine} target={total} unit={msg("picked")} inspect={inspect} />
            </BuilderDialog>
          )}
        </>
      }
    >
      <div className="draft-gallery">
        <div
          key={`${state.round}:${state.step}`}
          ref={table}
          className="draft-gallery-grid"
          data-arrival={
            reduced
              ? undefined
              : tearing
                ? "waiting"
                : state.step === 0 && dealing === round
                  ? "dealt"
                  : "passed"
          }
          data-count={pack.length}
          data-chosen={chosen !== null || undefined}
        >
          {pack.map((id, index) => {
            const card = registry.cards[id]!;
            return (
              <article
                key={`${id}-${index}`}
                className={`builder-card-tile ${chosen === index ? "chosen" : ""}`}
                style={{ ["--i" as string]: index }}
                draggable
                onDragStart={(event) => {
                  setChosen(index);
                  holdDrag(event, "pick", String(index));
                }}
                onDragEnd={() => {
                  releaseDrag();
                  setOver(false);
                }}
                onPointerDown={(event) => {
                  tap.current.finger = event.pointerType !== "mouse";
                }}
                onDoubleClick={() => {
                  if (!tap.current.finger) take(index);
                }}
              >
                <ArtCard
                  card={card}
                  reduced={reduced}
                  tapDetail
                  selected={chosen === index}
                  onClick={(event) => choose(index, event.timeStamp)}
                  interaction={{
                    "aria-label": msg("Choose {v0}", { v0: card.name }),
                    onContextMenu: (event) => {
                      event.preventDefault();
                      inspect(card);
                    },
                  }}
                />
                {state.step === 0 && !reduced && (
                  <CardBackFace id={sleeve} className="tile-cover" />
                )}
              </article>
            );
          })}
        </div>
      </div>
    </Workshop>
  );
}
