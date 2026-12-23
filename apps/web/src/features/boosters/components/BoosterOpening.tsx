import { useAudio } from "../../../app/providers/AudioProvider";
import { FactionIcon } from "@realms/renderer/FactionIcon";
import { t as msg, useLanguage, formatNumber } from "@realms/ui/i18n";
import { lazy, Suspense, useEffect, useRef, useState, type KeyboardEvent } from "react";
import { ArrowRight, Crown, X } from "lucide-react";
import { registry } from "@realms/content";
import type { BoosterPack } from "@realms/content/boosters";
import type { CardDefinition } from "@realms/contracts";
import type { BoosterCardReward } from "../lib/boosterRewards";
import { ArtCard } from "@realms/ui/CardPresentation";
import { rectOf, type StageRect } from "@realms/ui/stage";
import { CrownIcon } from "../../../components/Crowns";
import { CardBackFace } from "../../card-backs/components/CardBackFace";
import type { LightBurst } from "./BoosterLight3D";
import { LegendaryMoment } from "./LegendaryMoment";
import { carouselPack, hasWebGL, SceneBoundary } from "./packScene";
import "../styles/opening.css";

const BoosterBurst3D = lazy(() => import("./BoosterBurst3D"));
const BoosterLight3D = lazy(() => import("./BoosterLight3D"));

export type OpenBooster = {
  id: string;
  cards: (BoosterCardReward & { crowns?: number })[];
  saved: boolean;
  pack: BoosterPack;
};

/** How long a tapped card trembles before it turns: a legendary keeps the player waiting. */
const TREMBLE = 700,
  LONG_TREMBLE = 1150,
  /** From the turn of a legendary until it rises. */
  TURN = 620;

export const packColor = (pack: BoosterPack) => ({ "--pack-color": pack.color });
export const packSymbol = (pack: BoosterPack) => <FactionIcon faction={pack.icon} />;
/** Breaks a pack name into short lines for the pack face. */
export function packLines(name: string) {
  const lines: string[] = [];
  for (const word of name.toUpperCase().split(" ")) {
    const last = lines[lines.length - 1];
    if (last && (last + " " + word).length <= 12) lines[lines.length - 1] = last + " " + word;
    else lines.push(word);
  }
  return lines.map((line, index) => (
    <span key={index} className="pack-line">
      {line}
    </span>
  ));
}
export function BoosterOpening({
  pack,
  reduced,
  suspended,
  close,
  openAnother,
  canOpenAnother = true,
  inspect,
  browse,
}: {
  pack: OpenBooster;
  reduced: boolean;
  suspended: boolean;
  close: () => void;
  openAnother: () => void;
  canOpenAnother?: boolean;
  inspect: (card: CardDefinition) => void;
  browse: () => void;
}) {
  useLanguage();
  const [opened, setOpened] = useState(reduced);
  // Commons turn over by themselves and are tucked away; the rares and legendaries wait face down for a click.
  const rarityOf = (index: number) => registry.cards[pack.cards[index].id].rarity;
  const specials = pack.cards
      .map((_, index) => index)
      .filter((index) => rarityOf(index) !== "common"),
    plain = pack.cards.map((_, index) => index).filter((index) => !specials.includes(index));
  const [shown, setShown] = useState<number[]>(reduced ? pack.cards.map((_, index) => index) : []),
    [tucked, setTucked] = useState(reduced),
    [charging, setCharging] = useState<number[]>([]),
    [bursts, setBursts] = useState<number[]>([]),
    [lights, setLights] = useState<LightBurst[]>([]);
  // The light over the altar gathers in the colour of the best card inside, breaks when the pack does, and dims for the cards.
  const best = (["legendary", "rare"] as const).find((rarity) =>
      pack.cards.some((_, index) => rarityOf(index) === rarity),
    ),
    [began, setBegan] = useState(false),
    [struck, setStruck] = useState(reduced);
  /** The legendary the whole place holds its breath for: `from` is known once it rises. */
  const [moment, setMoment] = useState<{ index: number; from?: StageRect } | null>(null);
  const [skip, setSkip] = useState(false),
    [broken, setBroken] = useState(false),
    [armed] = useState(true);
  const scene3d = hasWebGL && !reduced && !broken;
  const dialogRef = useRef<HTMLElement>(null);
  const lightRef = useRef<HTMLDivElement>(null);
  const lightId = useRef(0);
  const closeRef = useRef<HTMLButtonElement>(null);
  const complete = shown.length === pack.cards.length;
  const crowns = pack.cards.reduce((sum, card) => sum + (card.crowns ?? 0), 0);
  const kept = pack.cards.filter((card) => !card.crowns).length;

  useEffect(() => {
    closeRef.current?.focus();
  }, []);
  const { playEffect } = useAudio();
  // The pack is heard as it is seen: a tearing build-up of a second and a half, then the burst when the shards fly.
  const charge = best === "legendary" ? 2.1 : 1.5;
  useEffect(() => {
    if (!armed || (scene3d && !began)) return;
    if (reduced) {
      playEffect("pack.burst");
      return;
    }
    const at = scene3d ? charge * 1000 : 850,
      timers = [
        window.setTimeout(() => playEffect("pack.open"), Math.max(0, at - 1500)),
        window.setTimeout(() => {
          playEffect("pack.burst");
          setStruck(true);
        }, at),
      ];
    return () => timers.forEach(window.clearTimeout);
  }, [armed, began, reduced, scene3d, charge, playEffect]);
  useEffect(() => {
    if (complete && !suspended && document.activeElement === document.body)
      closeRef.current?.focus();
  }, [complete, suspended]);
  // Without 3D the flat pack breaks on a timer; with it the scene reports when its burst is over.
  useEffect(() => {
    if (skip || reduced) {
      setOpened(true);
      setShown(pack.cards.map((_, index) => index));
      setTucked(true);
      return;
    }
    if (scene3d) return;
    if (!armed) return;
    const timer = window.setTimeout(() => setOpened(true), 850);
    return () => window.clearTimeout(timer);
  }, [pack.cards, reduced, skip, scene3d, armed]);
  useEffect(() => {
    if (!opened || skip || reduced) return;
    // The commons turn one by one, then shrink away to the bottom and leave the rest face down.
    const timers = plain.map((index, order) =>
      window.setTimeout(
        () => {
          setShown((list) => [...list, index]);
          playEffect("card.flip");
        },
        400 + order * 320,
      ),
    );
    timers.push(window.setTimeout(() => setTucked(true), 400 + plain.length * 320 + 900));
    return () => timers.forEach(window.clearTimeout);
  }, [opened, pack.cards, reduced, skip]); // eslint-disable-line react-hooks/exhaustive-deps

  // A tap on a face-down card: it shakes, turns over and bursts.
  function flip(index: number) {
    if (shown.includes(index) || charging.includes(index) || skip || moment) return;
    const legend = rarityOf(index) === "legendary" && !pack.cards[index].crowns && !reduced;
    if (legend) setMoment({ index });
    setCharging((list) => [...list, index]);
    window.setTimeout(
      () => {
        setCharging((list) => list.filter((entry) => entry !== index));
        setShown((list) => (list.includes(index) ? list : [...list, index]));
        setBursts((list) => [...list, index]);
        addLight(index);
        playEffect(legend ? "pack.burst" : "card.flip");
      },
      reduced ? 0 : legend ? LONG_TREMBLE : TREMBLE,
    );
    if (legend)
      window.setTimeout(() => {
        const face = dialogRef.current?.querySelector(`[data-slot="${index}"]`);
        setMoment(face ? { index, from: rectOf(face) } : null);
      }, LONG_TREMBLE + TURN);
  }

  // Light comes up behind the card that turned: its centre, in the light canvas' own pixels.
  function addLight(index: number) {
    const area = lightRef.current,
      face = dialogRef.current?.querySelector(`[data-slot="${index}"] .booster-flip`);
    if (!area || !face) return;
    const box = area.getBoundingClientRect(),
      at = face.getBoundingClientRect(),
      scale = box.width / area.offsetWidth || 1;
    setLights((list) => [
      ...list,
      {
        id: ++lightId.current,
        x: (at.left + at.width / 2 - box.left) / scale - area.offsetWidth / 2,
        y: area.offsetHeight / 2 - (at.top + at.height / 2 - box.top) / scale,
        legendary: rarityOf(index) === "legendary",
      },
    ]);
  }

  function trapFocus(event: KeyboardEvent) {
    if (event.key !== msg("Tab") || suspended) return;
    const buttons = Array.from(
      dialogRef.current?.querySelectorAll<HTMLButtonElement>("button:not(:disabled)") ?? [],
    );
    const first = buttons[0],
      last = buttons[buttons.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last?.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first?.focus();
    }
  }

  function slot(index: number, special = false) {
    const reward = pack.cards[index],
      card = registry.cards[reward.id],
      visible = shown.includes(index),
      waiting = special && !visible;
    return (
      <div
        className={`booster-slot ${visible ? "revealed" : ""} ${reward.crowns ? "is-reclaimed" : ""} rarity-${card.rarity} ${waiting ? "waiting" : ""} ${charging.includes(index) ? "charging" : ""} ${moment?.index === index ? (moment.from ? "risen" : "chosen") : ""}`}
        key={index}
        data-slot={index}
      >
        <div className="booster-flip">
          <div className="booster-card-back" aria-hidden="true">
            <CardBackFace />
          </div>
          <div className="booster-card-front" aria-hidden={!visible} inert={!visible}>
            {reward.crowns ? (
              // A spare rare or legendary turns into its crowns: they take the card's place.
              <div
                className="booster-crown-face"
                role="img"
                aria-label={msg("{v0} crowns", { v0: reward.crowns })}
              >
                <CrownIcon tilt className="booster-crown-coin" />
                <b>{formatNumber(reward.crowns)}</b>
              </div>
            ) : (
              <ArtCard
                card={card}
                reduced={reduced}
                onClick={() => inspect(card)}
                className="booster-card"
              />
            )}
          </div>
          {waiting && (
            <button
              className="booster-flip-hit"
              aria-label={msg("Reveal card")}
              onClick={() => flip(index)}
            />
          )}
        </div>
        {bursts.includes(index) && !reduced && !scene3d && (
          <span className="booster-rise" aria-hidden="true" />
        )}
      </div>
    );
  }

  return (
    <div
      className={`modal-backdrop booster-backdrop ${reduced ? "reduced-motion" : ""}`}
      aria-hidden={suspended || undefined}
      inert={suspended}
      data-phase={opened ? "cards" : struck ? "struck" : began || !scene3d ? "gather" : "wait"}
      data-best={best}
      data-moment={moment ? (moment.from ? "risen" : "near") : undefined}
      style={{ ...packColor(pack.pack), "--gather": `${charge}s` } as React.CSSProperties}
    >
      <div className="altar" aria-hidden="true">
        <div className="altar-picture">
          <i className="altar-fire" />
          <i className="altar-fire" />
        </div>
        <div className="altar-shade" />
        <div className="altar-light" />
        <div className="altar-dark" />
      </div>
      <section
        ref={dialogRef}
        className="booster-dialog"
        role="dialog"
        aria-modal={!suspended || undefined}
        aria-label={msg("Booster rewards")}
        onKeyDown={trapFocus}
      >
        <button
          ref={closeRef}
          className="booster-close"
          aria-label={msg("Close booster")}
          onClick={close}
        >
          <X size={22} />
        </button>
        <header className="booster-heading">
          <h2>{msg(pack.pack.name)}</h2>
          <p role="status" aria-live="polite">
            {complete
              ? msg("{v0} {v1} added{v2}", {
                  v0: kept,
                  v1: kept === 1 ? "card" : "cards",
                  v2: crowns ? ` · ${crowns} crowns from extra copies` : "",
                })
              : opened
                ? tucked
                  ? msg("Tap a card to turn it over")
                  : msg("Revealing cards · {v0} / 5", { v0: shown.length })
                : armed
                  ? msg("Breaking the seal…")
                  : msg("Ready to open")}
          </p>
        </header>
        {!opened ? (
          scene3d ? (
            <div className="booster-burst-stage">
              <div className="booster-burst-canvas" aria-hidden="true">
                <SceneBoundary onError={() => setBroken(true)} fallback={null}>
                  <Suspense fallback={null}>
                    <BoosterBurst3D
                      pack={carouselPack(pack.pack)}
                      tagline={msg("FIVE CARDS")}
                      charge={charge}
                      light={best}
                      go={armed}
                      began={() => setBegan(true)}
                      done={() => setOpened(true)}
                    />
                  </Suspense>
                </SceneBoundary>
              </div>
            </div>
          ) : (
            <div className={`booster-pack-stage ${armed ? "" : "waiting"}`}>
              <div className="booster-pack-glow" />
              <div className="booster-pack">
                <span>REALMS OF VARHYR</span>
                {packSymbol(pack.pack) ? (
                  <b className="pack-symbol">{packSymbol(pack.pack)}</b>
                ) : (
                  <Crown size={55} />
                )}
                <strong>{packLines(msg(pack.pack.name))}</strong>
                <small>{msg("FIVE CARDS")}</small>
              </div>
              <div className="booster-sparks">
                {Array.from({ length: 12 }, (_, index) => (
                  <i
                    key={index}
                    style={{ "--spark-angle": `${index * 30}deg` } as React.CSSProperties}
                  />
                ))}
              </div>
            </div>
          )
        ) : (
          <div className={`booster-cards ${tucked ? "tucked" : ""}`}>
            {scene3d && (
              <div ref={lightRef} className="booster-light" aria-hidden="true">
                <SceneBoundary onError={() => setBroken(true)} fallback={null}>
                  <Suspense fallback={null}>
                    <BoosterLight3D
                      bursts={lights}
                      done={(id) => setLights((list) => list.filter((entry) => entry.id !== id))}
                    />
                  </Suspense>
                </SceneBoundary>
              </div>
            )}
            <div className="booster-plain">{plain.map((index) => slot(index))}</div>
            <div className="booster-special">{specials.map((index) => slot(index, true))}</div>
          </div>
        )}
        {!pack.saved && (
          <p className="booster-storage-error" role="alert">
            {msg(
              "These rewards are available for this session, but browser storage could not save them.",
            )}
          </p>
        )}
        <footer className="booster-actions">
          {!complete ? (
            <button
              className="outline-button"
              onClick={() => {
                setSkip(true);
                closeRef.current?.focus();
              }}
            >
              {msg("Reveal all")}
            </button>
          ) : (
            <>
              <button className="outline-button" onClick={browse}>
                {msg("View cards")}
              </button>
              <button className="gold-button" disabled={!canOpenAnother} onClick={openAnother}>
                {msg("Open another")}
                <ArrowRight size={16} />
              </button>
            </>
          )}
        </footer>
      </section>
      {moment?.from && (
        <LegendaryMoment
          card={registry.cards[pack.cards[moment.index].id]}
          from={moment.from}
          close={() => {
            setMoment(null);
            closeRef.current?.focus();
          }}
        />
      )}
    </div>
  );
}
