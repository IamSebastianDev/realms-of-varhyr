import { useSyncExternalStore } from "react";
import { registry } from "@realms/content";
import { prepareCards } from "@realms/renderer/card/ready";
import { arenaFor, arenas } from "@realms/renderer/arena/scene";
import { smallArt } from "@realms/renderer/smallArt";
import { stageScale } from "@realms/ui/stage";
import { audioUrls } from "../app/providers/AudioProvider";
import { adventureArtworkUrls } from "../features/adventure/lib/adventureMedia";
import { adventures } from "../features/adventure/stores/adventureStore";
import { preloadPacks } from "../features/boosters/components/packScene";
import { cardBackArt, cardBacks } from "../features/card-backs/lib/cardBacks";
import { menuPaintings } from "../features/lobby/lib/menuPaintings";
import { cardArtUrl } from "./cardArtUrl";
import { createLoadQueue } from "./loadQueue";

/**
 * What the game loads, and when. The title screen waits for `menu` only: what the menu, the shop and the packs show.
 * Everything else streams in behind it, soonest needed first, and a screen that is opened earlier brings its group forward.
 */
export type AssetGroup = "menu" | "cards" | "battle" | "adventure" | "sound" | "paintings" | "rest";

/** At the title screen nothing else needs the line. Later the player's own clicks go first. */
const EAGER = 8,
  CALM = 3;
const queue = createLoadQueue<AssetGroup>(EAGER);

/** Pictures of the menu stay referenced here, so the browser keeps them decoded. */
const held: HTMLImageElement[] = [];
const picture = (src: string) => async () => {
  const image = new Image();
  image.src = src;
  held.push(image);
  await image.decode();
};
/** Into the browser's cache only. Hundreds of decoded paintings would fill the memory of a phone. */
const cached = (url: string) => async () => {
  await (await fetch(url, { priority: "low" })).blob();
};
const all = (urls: string[], how: (url: string) => () => Promise<void>) =>
  [...new Set(urls)].map(how);

let begun = false;
export function beginLoading() {
  if (begun) return;
  begun = true;
  const art = Object.values(registry.cards)
    .map((card) => card.art)
    .filter((url): url is string => !!url);
  queue.add("menu", [
    () => document.fonts?.ready ?? Promise.resolve(),
    () => prepareCards(stageScale),
    picture("/art/varhyr-valley.webp"),
    ...menuPaintings.flatMap(({ id }) => [
      picture(cardArtUrl(id)),
      picture(`/art/menu/${id}.webp`),
    ]),
    ...["decks", "packs", "store", "profile"].map((name) => picture(`/art/screen-${name}.jpg`)),
    ...[
      "main",
      "second",
      "chosen",
      "danger",
      "round",
      "mark",
      "bead",
      "row",
      "panel",
      "socket",
    ].map((name) => picture(`/art/plates/${name}.webp`)),
    picture("/art/pack.webp"),
    preloadPacks,
  ]);
  const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  // Whoever saves data gets the rest only when a screen asks for it.
  if (!connection?.saveData) {
    queue.add(
      "cards",
      all(
        art.map(smallArt).filter((url): url is string => !!url),
        cached,
      ),
    );
    queue.add("battle", [
      () => import("@realms/renderer/Board"),
      ...all(
        [
          "/art/battlefield/rocks.webp",
          "/art/turn-dial.webp",
          ...arenas.map((arena) => arena.art.still),
          ...cardBacks.map((back) => cardBackArt(back.id)),
        ],
        cached,
      ),
    ]);
    queue.add("sound", all(Object.values(audioUrls.effects).flat(), cached));
    queue.add("adventure", [
      () =>
        import("../features/adventure/components/AdventureTable").then(
          ({ preloadAdventureTable }) => preloadAdventureTable(adventures),
        ),
    ]);
    queue.add("paintings", all(art, cached));
    queue.add(
      "rest",
      all(
        [
          ...arenas.flatMap(({ art: { ground, relief, masks } }) => [ground, relief, masks]),
          ...adventures.flatMap(adventureArtworkUrls),
        ],
        cached,
      ),
    );
  }
  void queue.bring("menu").then(() => queue.setWidth(CALM));
}

/** Longest wait at the title screen; whatever is missing then arrives later. */
const PATIENCE = 20_000;
let late = false;
const arrivals = new Set<() => void>();
setTimeout(() => {
  late = true;
  arrivals.forEach((tell) => tell());
}, PATIENCE);
const watch = (tell: () => void) => {
  arrivals.add(tell);
  const stop = queue.subscribe(tell);
  return () => {
    arrivals.delete(tell);
    stop();
  };
};
/** How much of the menu has arrived, 0 to 1. */
export const useMenuProgress = () =>
  useSyncExternalStore(watch, () => (late || !begun ? Number(late) : queue.progress("menu")));

/** Resolves when a group is there. At once if it already is. */
export const bring = (group: AssetGroup): Promise<void> | null =>
  queue.isReady(group) ? null : queue.bring(group);

/** Everything the first look at a match shows: the board, its battlefield, and the cards that lie on it or in the hand. */
export async function bringMatch(matchId: string, cards: string[]): Promise<void> {
  const { ground, relief, masks } = arenaFor(matchId).art,
    [, pictures] = await Promise.all([
      import("@realms/renderer/Board"),
      import("@realms/renderer/arena/pictures"),
      ...[ground, relief, masks].map((url) => cached(url)()),
    ]);
  await pictures.preparePictures(
    [...new Set(cards)].flatMap((id) => registry.cards[id]?.art ?? []),
  );
}
