// Renders the pictures and models of the adventure with Blender and packs them for the game:
//   node build.mjs [table spoils market camp] [--samples=160] [--pack]
// Without names it builds everything; --pack only packs what the last run left. Needs Blender 4.1; set BLENDER to its
// executable if it is not in /Applications.
import { spawnSync } from "node:child_process";
import { copyFileSync, cpSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import sharp from "sharp";

const here = import.meta.dirname,
  root = resolve(here, "../.."),
  blender = process.env.BLENDER ?? "/Applications/Blender.app/Contents/MacOS/Blender",
  work = process.env.TABLE_WORK ?? join(tmpdir(), "varhyr-table"),
  shared = join(root, "assets/adventures/shared"),
  served = join(root, "public/adventures/shared"), // what `npm run generate` copies there
  lib = join(root, "apps/web/src/features/adventure/lib"),
  options = process.argv.slice(2).filter((a) => a.startsWith("--")),
  named = process.argv.slice(2).filter((a) => !a.startsWith("--")),
  places = ["spoils", "market", "camp"],
  wanted = named.length ? named : ["table", ...places],
  samples = options.find((a) => a.startsWith("--samples="))?.split("=")[1] ?? "160";

mkdirSync(work, { recursive: true });
function render(script, ...args) {
  if (options.includes("--pack")) return;
  const command = ["-b", "--factory-startup", "-P", join(here, script), "--", ...args],
    run = spawnSync(blender, [...command, work, "--samples", samples], {
      encoding: "utf8",
      maxBuffer: 1 << 28,
    });
  if (!/^DONE/m.test(run.stdout ?? "")) {
    const log = (run.stdout ?? "").split("\n").filter((line) => !line.startsWith("Fra:"));
    console.error(log.slice(-25).join("\n"), run.stderr ?? run.error);
    process.exit(1);
  }
}
const size = (path) =>
  console.log(path.slice(shared.length + 1), `${Math.round(statSync(path).size / 1024)} kB`);

for (const place of places.filter((name) => wanted.includes(name))) {
  const out = join(shared, "places");
  mkdirSync(out, { recursive: true });
  render("places.py", place);
  await sharp(join(work, `${place}.png`))
    .webp({ quality: 84, effort: 6, smartSubsample: true })
    .toFile(join(out, `${place}.webp`));
  const file = join(lib, "places.json"),
    fires = JSON.parse(readFileSync(file, "utf8"));
  fires[place] = JSON.parse(readFileSync(join(work, `${place}.json`), "utf8"));
  writeFileSync(file, JSON.stringify(fires));
  size(join(out, `${place}.webp`));
}
if (wanted.includes("table")) await table();
spawnSync("npx", ["oxfmt", lib], { cwd: root });
cpSync(shared, served, { recursive: true });

async function table() {
  const out = join(shared, "table");
  mkdirSync(out, { recursive: true });
  render("bake.py");

  // The table with its blank sheet, and apart from it where the sheet lies: lossy pictures lose the colour under their alpha.
  await sharp(join(work, "ground.png"))
    .webp({ quality: 88, effort: 6, smartSubsample: true })
    .toFile(join(out, "ground.webp"));
  await sharp(join(work, "sheet.png"))
    .resize(1024)
    .greyscale()
    .webp({ quality: 80, effort: 6 })
    .toFile(join(out, "sheet.webp"));

  // What each piece casts on the map: the darkening alone, whatever the light around it.
  const strip = sharp(join(work, "shadows.png")).greyscale(),
    { width, height } = await strip.metadata(),
    grey = await strip.raw().toBuffer(),
    open = grey.toSorted()[Math.floor(grey.length * 0.8)];
  await sharp(
    grey.map((v) => Math.round(255 * Math.min(1, Math.max(0, (1 - v / open - 0.03) / 0.97)))),
    { raw: { width, height, channels: 1 } },
  )
    .webp({ quality: 80, effort: 6 })
    .toFile(join(out, "shadows.webp"));
  copyFileSync(join(work, "models.bin"), join(out, "models.bin"));
  copyFileSync(join(work, "models.json"), join(lib, "table.json"));
  for (const f of ["ground.webp", "sheet.webp", "shadows.webp", "models.bin"]) size(join(out, f));
}
