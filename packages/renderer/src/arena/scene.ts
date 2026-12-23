import scenes from "./scenes.json";

/** One battlefield: its pictures, and what they cannot hold. Written by tools/battlefield/build.mjs. World units: x right, y up, z towards the player. */
export type Arena = {
  id: string;
  /** Direction towards the sun. */
  sun: [number, number, number];
  /** Fires to light: x, y, z, size. */
  fires: [number, number, number, number][];
  /** Colour of what a blow raises from the ground. */
  dust: [number, number, number];
  /** How thick the mist lies at the edges. */
  mist: number;
  snow: boolean;
  art: {
    ground: string;
    relief: string;
    masks: string;
    /** A small copy of the ground, shown while the live one loads. */
    still: string;
  };
};
export const arenas: Arena[] = Object.entries(scenes).map(([id, scene]) => {
  const art = (name: string) => `/art/battlefield/${id}/${name}.webp`;
  return {
    ...(scene as unknown as Omit<Arena, "id" | "art">),
    id,
    art: { ground: art("ground"), relief: art("relief"), masks: art("masks"), still: art("still") },
  };
});

/** The battlefield of a match. Everyone who sees the match, live, resumed or in a replay, sees the same one. */
export function arenaFor(matchId: string): Arena {
  let hash = 2166136261;
  for (let i = 0; i < matchId.length; i++) hash = Math.imul(hash ^ matchId.charCodeAt(i), 16777619);
  // The low bits of the hash alone would favour some fields for ids that differ little.
  return arenas[((hash ^ (hash >>> 15)) >>> 0) % arenas.length];
}
