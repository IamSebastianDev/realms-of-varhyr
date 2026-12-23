/** Small pictures the effects are painted with, drawn once and kept. */
const cache = new Map<string, HTMLCanvasElement>();
function sprite(
  key: string,
  width: number,
  height: number,
  paint: (ctx: CanvasRenderingContext2D) => void,
) {
  let canvas = cache.get(key);
  if (!canvas) {
    canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    paint(canvas.getContext("2d")!);
    cache.set(key, canvas);
  }
  return canvas;
}
const rgb = (hex: string) => {
  const n = parseInt(hex.slice(1), 16);
  return `${n >> 16}, ${(n >> 8) & 255}, ${n & 255}`;
};

/** A round light: white-hot in the middle when `core` is set. */
export const glow = (hex: string, core = false) =>
  sprite(`glow${hex}${core}`, 128, 128, (ctx) => {
    const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64),
      c = rgb(hex);
    if (core) g.addColorStop(0, "rgba(255, 252, 240, 1)");
    g.addColorStop(core ? 0.18 : 0, `rgba(${c}, ${core ? 0.95 : 0.9})`);
    g.addColorStop(core ? 0.45 : 0.35, `rgba(${c}, 0.32)`);
    g.addColorStop(1, `rgba(${c}, 0)`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
  });
/** A lick of flame or a puff: a soft lump with an uneven edge. */
export const puff = (hex: string, variant = 0) =>
  sprite(`puff${hex}${variant}`, 96, 96, (ctx) => {
    const c = rgb(hex);
    for (let i = 0; i < 9; i++) {
      const a = i * 2.4 + variant * 1.7,
        r = i ? 15 : 0,
        x = 48 + Math.cos(a) * r,
        y = 48 + Math.sin(a) * r,
        size = 17 + ((i * 7 + variant * 5) % 11),
        g = ctx.createRadialGradient(x, y, 0, x, y, size);
      g.addColorStop(0, `rgba(${c}, 0.34)`);
      g.addColorStop(1, `rgba(${c}, 0)`);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 96, 96);
    }
  });
/** A spark drawn out along its way; its head is on the right. */
export const streak = (hex: string) =>
  sprite(`streak${hex}`, 96, 12, (ctx) => {
    const g = ctx.createLinearGradient(0, 0, 96, 0),
      c = rgb(hex);
    g.addColorStop(0, `rgba(${c}, 0)`);
    g.addColorStop(0.75, `rgba(${c}, 0.9)`);
    g.addColorStop(0.97, "rgba(255, 250, 235, 1)");
    g.addColorStop(1, "rgba(255, 250, 235, 0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(0, 6);
    ctx.quadraticCurveTo(80, 1, 96, 6);
    ctx.quadraticCurveTo(80, 11, 0, 6);
    ctx.fill();
  });
/** A splinter of ice: a long crystal, lit on one side; its point is on the right. */
export const shard = (hex: string, variant = 0) =>
  sprite(`shard${hex}${variant}`, 120, 28, (ctx) => {
    const c = rgb(hex),
      waist = 70 + variant * 8;
    ctx.beginPath();
    ctx.moveTo(2, 14);
    ctx.lineTo(waist - 34, 5);
    ctx.lineTo(waist, 3);
    ctx.lineTo(119, 14);
    ctx.lineTo(waist, 25);
    ctx.lineTo(waist - 40, 22);
    ctx.closePath();
    const g = ctx.createLinearGradient(0, 0, 0, 28);
    g.addColorStop(0, "rgba(250, 254, 255, 0.98)");
    g.addColorStop(0.48, `rgba(${c}, 0.88)`);
    g.addColorStop(0.52, `rgba(${c}, 0.6)`);
    g.addColorStop(1, `rgba(${c}, 0.28)`);
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = "rgba(255, 255, 255, 0.75)";
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(4, 14);
    ctx.lineTo(117, 14);
    ctx.stroke();
  });
/** A soft band of light around an empty middle, stretched over the field as a shock wave. */
export const halo = (hex: string) =>
  sprite(`halo${hex}`, 256, 256, (ctx) => {
    const c = rgb(hex),
      g = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
    g.addColorStop(0, `rgba(${c}, 0)`);
    g.addColorStop(0.5, `rgba(${c}, 0)`);
    g.addColorStop(0.78, `rgba(${c}, 0.2)`);
    g.addColorStop(0.86, `rgba(${c}, 0.42)`);
    g.addColorStop(0.92, `rgba(${c}, 0.16)`);
    g.addColorStop(1, `rgba(${c}, 0)`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 256);
  });
/** A shaft of light that opens and fades outwards; it starts on the left. */
export const shaft = (hex: string) =>
  sprite(`shaft${hex}`, 256, 96, (ctx) => {
    const c = rgb(hex);
    for (let i = 0; i < 12; i++) {
      const spread = 3 + 42 * (i / 11) ** 1.4,
        g = ctx.createLinearGradient(0, 0, 256, 0);
      g.addColorStop(0, `rgba(${c}, 0.16)`);
      g.addColorStop(0.35, `rgba(${c}, 0.09)`);
      g.addColorStop(1, `rgba(${c}, 0)`);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(0, 48 - spread * 0.25);
      ctx.lineTo(256, 48 - spread);
      ctx.lineTo(256, 48 + spread);
      ctx.lineTo(0, 48 + spread * 0.25);
      ctx.fill();
    }
  });
/** Four boulders side by side, rendered with the battlefields. */
let boulders: HTMLImageElement | null = null;
export function loadRocks() {
  if (boulders) return;
  boulders = new Image();
  boulders.src = "/art/battlefield/rocks.webp";
}
export const rock = (variant = 0) =>
  boulders?.complete && boulders.naturalWidth
    ? sprite(`rock${variant}`, 256, 256, (ctx) =>
        ctx.drawImage(boulders!, (variant % 4) * 256, 0, 256, 256, 0, 0, 256, 256),
      )
    : puff("#3d352c", variant);
/** An arrow, its head on the right. */
export const arrow = () =>
  sprite("arrow", 160, 24, (ctx) => {
    const wood = ctx.createLinearGradient(0, 10, 0, 14);
    wood.addColorStop(0, "#c49a63");
    wood.addColorStop(1, "#5a3d22");
    ctx.fillStyle = wood;
    ctx.fillRect(12, 10.4, 128, 3.2);
    ctx.fillStyle = "#b3a68f";
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(4, 12 + side * 6);
      ctx.lineTo(28, 12 + side * 5.4);
      ctx.lineTo(40, 12);
      ctx.lineTo(12, 12);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = "#6d614f";
    }
    const iron = ctx.createLinearGradient(0, 5, 0, 19);
    iron.addColorStop(0, "#f2f4f5");
    iron.addColorStop(0.5, "#9aa3a8");
    iron.addColorStop(1, "#4b5358");
    ctx.fillStyle = iron;
    ctx.beginPath();
    ctx.moveTo(159, 12);
    ctx.lineTo(136, 4.5);
    ctx.lineTo(140, 12);
    ctx.lineTo(136, 19.5);
    ctx.closePath();
    ctx.fill();
  });
/** A column of light, brightest along its middle and at its foot. */
export const column = (hex: string) =>
  sprite(`column${hex}`, 128, 256, (ctx) => {
    const c = rgb(hex),
      across = ctx.createLinearGradient(0, 0, 128, 0);
    across.addColorStop(0, `rgba(${c}, 0)`);
    across.addColorStop(0.3, `rgba(${c}, 0.3)`);
    across.addColorStop(0.43, `rgba(${c}, 0.75)`);
    across.addColorStop(0.5, "rgba(255, 252, 238, 1)");
    across.addColorStop(0.57, `rgba(${c}, 0.75)`);
    across.addColorStop(0.7, `rgba(${c}, 0.3)`);
    across.addColorStop(1, `rgba(${c}, 0)`);
    ctx.fillStyle = across;
    ctx.fillRect(0, 0, 128, 256);
    ctx.globalCompositeOperation = "destination-in";
    const down = ctx.createLinearGradient(0, 0, 0, 256);
    down.addColorStop(0, "rgba(0, 0, 0, 0.35)");
    down.addColorStop(0.86, "rgba(0, 0, 0, 1)");
    down.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = down;
    ctx.fillRect(0, 0, 128, 256);
  });
/** A flake of burnt card. */
export const ash = (variant = 0) =>
  sprite(`ash${variant}`, 20, 20, (ctx) => {
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2,
        r = 5 + ((i * 5 + variant * 3) % 5);
      ctx.lineTo(10 + Math.cos(a) * r, 10 + Math.sin(a) * r * 0.7);
    }
    ctx.closePath();
    ctx.fillStyle = "rgba(24, 20, 18, 0.95)";
    ctx.fill();
    ctx.strokeStyle = "rgba(190, 84, 30, 0.75)";
    ctx.lineWidth = 1.4;
    ctx.stroke();
  });
