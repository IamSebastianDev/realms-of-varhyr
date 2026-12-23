# Adventure table

The map of an adventure lies on a war table, and cards change hands at three places. Both are made here, in the same dark, muted light as the [battlefields](../battlefield/README.md), whose materials and sculpted pieces they reuse.

```sh
node tools/adventure-table/build.mjs                       # everything
node tools/adventure-table/build.mjs market --samples=32   # one of table, spoils, market, camp; quicker and grainier
node tools/adventure-table/build.mjs --pack                # pack the last renders again
```

Needs Blender 4.1 (`BLENDER=/path/to/blender` if it is not in `/Applications`).

| File        | What it does                                                                           |
| ----------- | -------------------------------------------------------------------------------------- |
| `table.py`  | The oak table, the blank vellum and the gear around it                                 |
| `pieces.py` | The carved pieces: the player's figure, and one for each kind of place                 |
| `bake.py`   | Bakes the light into the table and every model, so the game only adds what moves       |
| `places.py` | `spoils`, `market` and `camp`: a cloth seen from above that the game lays its cards on |
| `studio.py` | Camera and light of the table                                                          |
| `look.py`   | Quick pictures of the pieces, to work on them                                          |

The map itself is not part of the table: the game draws an adventure's `mapArt` onto the blank sheet, so a new adventure needs no new render.

The build writes

- `assets/adventures/shared/table/`: `ground` (the table), `sheet` (where the map lies on it), `shadows` (of the pieces), `models.bin` (pieces and gear with their baked colours),
- `assets/adventures/shared/places/`: the three places,
- `apps/web/src/features/adventure/lib/table.json` and `places.json`: what is where in them, candle flames and fires included.

`npm run generate` copies the assets to `public/`; the build does it as well.

The places are framed wider and higher than the stage, so that every window shape from 4:3 to 21:9 is a section of them. The frame is written down twice: `TOP`, `BOTTOM` and `SIDE` in `places.py`, and `room` in `adventureMedia.ts`.
