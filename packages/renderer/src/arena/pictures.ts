import { useEffect, useState } from "react";
import * as THREE from "three";
import { CARD_H, CARD_W } from "./camera";

/** A card's art on the graphics card, and how far it is turned down while the card is spent. */
export type Picture = { map: THREE.Texture; dull: number };
type Entry = { loading: Promise<Picture>; picture?: Picture; users: number };

/** Pictures kept although no card on the board needs them right now: the hand's, and those of cards just gone. */
const SPARE = 16;
const cache = new Map<string, Entry>();
/** Loaded but not yet handed to the graphics card. */
export const waiting: THREE.Texture[] = [];

/** Shows the middle of the art in the shape of a card. The rows of a picture run downwards, a card's upwards. */
function crop(map: THREE.Texture, width: number, height: number) {
  const across = Math.min(1, (height * CARD_W) / CARD_H / width),
    down = Math.min(1, (width * CARD_H) / CARD_W / height);
  map.flipY = false;
  map.colorSpace = THREE.SRGBColorSpace;
  map.repeat.set(across, -down);
  map.offset.set((1 - across) / 2, (1 + down) / 2);
  return map;
}
/** Smaller copies of every frame: foil is embossed along the large shapes, and would flicker with the grain of a film. */
function soften(map: THREE.VideoTexture) {
  map.generateMipmaps = true;
  map.minFilter = THREE.LinearMipmapLinearFilter;
}
/** Bright pictures are turned down more and dark ones hardly, so each stays easy to make out. */
function dullness(art: CanvasImageSource) {
  const probe = document.createElement("canvas");
  probe.width = probe.height = 12;
  const ctx = probe.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(art, 0, 0, 12, 12);
  const { data } = ctx.getImageData(0, 0, 12, 12);
  let light = 0;
  for (let i = 0; i < data.length; i += 4)
    light += (0.3 * data[i] + 0.59 * data[i + 1] + 0.11 * data[i + 2]) / 255;
  return Math.min(1.5, Math.max(0.76, 0.27 / Math.max(0.05, light / 144)));
}
/** Fetched and decoded away from the main thread, so a card coming into play does not hold up a frame. */
async function load(url: string): Promise<Picture> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: ${response.status}`);
  const art = await createImageBitmap(await response.blob());
  const map = crop(new THREE.Texture(art), art.width, art.height);
  map.anisotropy = 8;
  map.needsUpdate = true;
  waiting.push(map);
  return { map, dull: dullness(art) };
}
function entryOf(url: string) {
  let entry = cache.get(url);
  if (!entry) {
    const made: Entry = { users: 0, loading: load(url) };
    made.loading.then(
      (picture) => (made.picture = picture),
      () => cache.delete(url),
    );
    entry = made;
  }
  // The most recently wanted stands last.
  cache.delete(url);
  cache.set(url, entry);
  return entry;
}
function trim() {
  let spare = [...cache.values()].filter((entry) => !entry.users).length;
  for (const [url, entry] of cache) {
    if (spare <= SPARE) return;
    if (entry.users || !entry.picture) continue;
    const { map } = entry.picture,
      at = waiting.indexOf(map);
    if (at >= 0) waiting.splice(at, 1);
    (map.image as ImageBitmap).close?.();
    map.dispose();
    cache.delete(url);
    spare--;
  }
}
/** Gets a picture ready before its card is played. */
export async function preparePictures(urls: string[]): Promise<void> {
  const loading = urls.map((url) => entryOf(url).loading);
  trim();
  await Promise.allSettled(loading);
}

/** The picture of a card on the board: its art, or its film once that runs. */
export function usePicture(art: string, film: string | undefined): Picture | null {
  const [still, setStill] = useState<Picture | null>(() => cache.get(art)?.picture ?? null),
    [moving, setMoving] = useState<THREE.Texture | null>(null);
  useEffect(() => {
    let alive = true;
    const entry = entryOf(art);
    entry.users++;
    entry.loading.then(
      (picture) => alive && setStill(picture),
      () => {
        /* The card keeps its dark ground; its name and numbers lie over it. */
      },
    );
    return () => {
      alive = false;
      entry.users--;
      trim();
    };
  }, [art]);
  useEffect(() => {
    if (!film) return;
    const video = document.createElement("video");
    video.muted = video.loop = video.playsInline = true;
    let map: THREE.VideoTexture | undefined;
    video.onloadeddata = () => {
      map = new THREE.VideoTexture(video);
      crop(map, video.videoWidth, video.videoHeight);
      soften(map);
      setMoving(map);
    };
    video.src = film;
    // Where it may not play, the still picture stays.
    void video.play().catch(() => {});
    return () => {
      video.onloadeddata = null;
      setMoving(null);
      map?.dispose();
      video.pause();
      video.removeAttribute("src");
      video.load();
    };
  }, [film]);
  return still && moving ? { map: moving, dull: still.dull } : still;
}
