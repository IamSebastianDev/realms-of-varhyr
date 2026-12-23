# Adventure artwork and map

The adventure map is a single React Three Fiber scene: carved pieces on a map that lies on a war table. Accessible HTML buttons are projected from the same world coordinates. A flat parchment map remains playable if WebGL or a texture fails. Everything is served locally; the game does not contact asset sites.

## The table and the places

Made for this game with the Blender scripts in [tools/adventure-table](../../tools/adventure-table/README.md); no downloaded assets.

- `shared/table/`: the table, its shadows, and the pieces and gear with their light baked in. The adventure's `mapArt` is drawn onto the blank sheet.
- `shared/places/`: `spoils`, `market` and `camp`, on which the game lays out cards. Flames, embers and dust are added by the shader that also moves the story paintings.

Motion stops while the map is covered, and with reduced motion. Map textures and scene paintings are included in the normal startup preload; a loading cover fades away after the table's first rendered frame.

## Adventure paintings

Generated with the built-in imagegen tool, then compressed to WebP. The prompt set is recorded in [art-prompts.json](art-prompts.json).

- `bright-marches/art/story-*.webp`: nine 1600 × 900 paintings for Bosci's appointment, the appeal from Oakholmes, Maelin's ford, Odric, Gytha in Westhill, Draxus, Grendel, the council and Bosci's appointment as Warden. Each story node uses its own scene, expanded from the corresponding canonical card art to keep its characters and style consistent.

- `bright-marches/art/map.webp`: hand-inked Bright Marches map. Also used as the shared default `shared/textures/parchment.webp`.
- `bright-marches/art/seacliffe.webp`: adventure cover, departure and epilogue. Bosci's existing card artwork was the style / setting reference.
- `bright-marches/art/empty-hall.webp`, `burned-village.webp`, `oak-hall.webp`, `council.webp`: paintings for the feast, its aftermath, Oakholmes and the council.
- `bright-marches/art/fords.webp`: river wardens, ford meeting and river crossing scenes.
- `bright-marches/art/moor-storm.webp`: company sheltering on the moor.
- Remaining paintings reuse existing project artwork: `hill-farms.webp` from `assets/quest/art/village.webp`; `road-shrine.webp` from `shrine.webp`; `old-ally.webp` and `deserters.webp` from `encounter.webp`. Copies live here so removing the old quest assets cannot break adventures.

Battle introductions show the art of three creatures from the enemy's deck unless the enemy specifies its own `art`.

## Adding or replacing art

Put WebP images in `assets/adventures/<id>/art/`. In `adventure.json`, reference filenames without `.webp`:

- `art`: adventure selection painting.
- `mapArt`: flat portrait map texture, ideally 2:3, without route markers or text. The renderer overlays authored nodes and paths; painted geography is decorative.
- `events[].art`: story scene painting, ideally 16:9. Keep the bottom third quiet for story text.
- `events[].beats[].art`: optional painting for a particular beat; falls back to the event painting.
- `enemies[].art`: optional battle introduction painting; otherwise three creatures of its deck are shown.

The adventure importer copies these and `shared/` to generated `public/adventures/` for development and production builds. No manual downloads are required.
