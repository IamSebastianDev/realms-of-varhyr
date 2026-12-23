# Living paintings

The three doors of the main menu move in depth: `features/lobby/lib/livingPainting.ts` shifts every point of a painting by
how near it is. What is near, what waves and what drifts is written in one small map per painting,
`public/art/menu/<card>.webp`:

- red: nearness (black is the sky, white the ground at one's feet)
- green: cloth that moves in the wind
- blue: mist and clouds that drift

To redo a map (macOS, uses the system's subject lifting for the figure's outline):

```bash
node tools/living-art/maps.mjs
```

The shapes besides the figure are drawn by hand in `maps.mjs`, in the pixels of the painting scaled to 760 high.
