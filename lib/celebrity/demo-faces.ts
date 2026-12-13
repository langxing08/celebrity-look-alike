// The demo faces: four synthetic portraits drawn in the browser, one canvas
// call each, fully deterministic (a fixed seed per face, no randomness, no
// network). They are not photographs of anyone. A visitor with no photo at
// hand can run the whole match on one with a single click.

export type DemoFace = {
  id: "ava" | "noah" | "mia" | "leo";
  name: string;
  seed: number;
};

export const DEMO_FACES: DemoFace[] = [
  { id: "ava", name: "Ava", seed: 101 },
  { id: "noah", name: "Noah", seed: 202 },
  { id: "mia", name: "Mia", seed: 303 },
  { id: "leo", name: "Leo", seed: 404 },
];

const SIZE = 480;

type Palette = {
  skin: string;
  skinShadow: string;
  hair: string;
  hairDark: string;
  iris: string;
  irisDark: string;
  lip: string;
  bg: string;
  bgGlow: string;
};

const PALETTES: Record<DemoFace["id"], Palette> = {
  ava: { skin: "#E8B48C", skinShadow: "#C98F66", hair: "#7A3B22", hairDark: "#542617", iris: "#5E8B4A", irisDark: "#2F4A26", lip: "#B25D57", bg: "#24402F", bgGlow: "#33564A" },
  noah: { skin: "#D9A074", skinShadow: "#B57C52", hair: "#2E2620", hairDark: "#191410", iris: "#4A5A6B", irisDark: "#232D38", lip: "#A05A50", bg: "#1B352B", bgGlow: "#2A4A3E" },
  mia: { skin: "#9A6A48", skinShadow: "#7A4E31", hair: "#1C1714", hairDark: "#0E0B09", iris: "#3E2E22", irisDark: "#1A100A", lip: "#A6564E", bg: "#2E5040", bgGlow: "#3F6B58" },
  leo: { skin: "#EFC39B", skinShadow: "#D09B6F", hair: "#C9A05A", hairDark: "#96703A", iris: "#5B7FA6", irisDark: "#31475E", lip: "#B06058", bg: "#1B352B", bgGlow: "#2A4A3E" },
};

// Deterministic PRNG so a face is identical on every visit and device.
function mulberry32(seed: number): () => number {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function softShadow(ctx: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, colour: string, alpha: number): void {
  const gradient = ctx.createRadialGradient(x, y, 0, x, y, Math.max(rx, ry));
  gradient.addColorStop(0, withAlpha(colour, alpha));
  gradient.addColorStop(1, withAlpha(colour, 0));
  ctx.fillStyle = gradient;
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
}

function withAlpha(hex: string, alpha: number): string {
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/** Draws one demo portrait onto a 480×480 canvas and returns it. */
export function drawDemoFace(id: DemoFace["id"]): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = SIZE;
  canvas.height = SIZE;
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;
  const rand = mulberry32(PALETTES[id] ? id === "ava" ? 101 : id === "noah" ? 202 : id === "mia" ? 303 : 404 : 101);
  const palette = PALETTES[id];
  const cx = SIZE / 2;
  const cy = 226;
  const headRx = 96 + rand() * 10;
  const headRy = 126 + rand() * 10;

  // backdrop: studio green with a glow behind the head
  const bg = ctx.createLinearGradient(0, 0, 0, SIZE);
  bg.addColorStop(0, palette.bg);
  bg.addColorStop(1, "#12241E");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, SIZE, SIZE);
  const glow = ctx.createRadialGradient(cx, cy - 20, 10, cx, cy, 260);
  glow.addColorStop(0, withAlpha(palette.bgGlow, 0.9));
  glow.addColorStop(1, withAlpha(palette.bgGlow, 0));
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, SIZE, SIZE);

  // shoulders
  ctx.fillStyle = "#16281F";
  ctx.beginPath();
  ctx.ellipse(cx, SIZE + 40, 190, 150, 0, 0, Math.PI * 2);
  ctx.fill();

  // neck
  ctx.fillStyle = palette.skinShadow;
  ctx.fillRect(cx - 34, cy + headRy - 40, 68, 80);

  // ears
  ctx.fillStyle = palette.skin;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.ellipse(cx + side * headRx, cy + 20, 16, 26, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // head
  const face = ctx.createRadialGradient(cx - 30, cy - 40, 20, cx, cy, headRy * 1.25);
  face.addColorStop(0, palette.skin);
  face.addColorStop(1, palette.skinShadow);
  ctx.fillStyle = face;
  ctx.beginPath();
  ctx.ellipse(cx, cy, headRx, headRy, 0, 0, Math.PI * 2);
  ctx.fill();
  softShadow(ctx, cx, cy + headRy * 0.72, headRx * 0.8, headRy * 0.42, palette.skinShadow, 0.55);

  // hair
  ctx.fillStyle = palette.hair;
  ctx.beginPath();
  if (id === "ava") {
    ctx.ellipse(cx, cy - headRy * 0.42, headRx * 1.14, headRy * 0.62, 0, Math.PI, 0);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(cx - headRx * 1.02, cy + 26, 30, 96, 0.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(cx + headRx * 1.02, cy + 26, 30, 96, -0.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = palette.hairDark;
    ctx.beginPath();
    ctx.ellipse(cx, cy - headRy * 0.55, headRx * 1.05, headRy * 0.4, 0, Math.PI, 0);
    ctx.fill();
  } else if (id === "mia") {
    ctx.beginPath();
    ctx.ellipse(cx, cy - headRy * 0.42, headRx * 1.12, headRy * 0.58, 0, 0, Math.PI * 2);
    ctx.fill();
    for (const [hx, hy] of [
      [cx - headRx * 1.24, cy + 30],
      [cx + headRx * 1.24, cy + 30],
    ] as const) {
      ctx.beginPath();
      ctx.ellipse(hx, hy, 26, 62, rand() * 0.3 - 0.15, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    ctx.beginPath();
    ctx.ellipse(cx, cy - headRy * 0.44, headRx * 1.05, headRy * 0.5, 0, Math.PI, 0);
    ctx.fill();
    ctx.fillStyle = palette.hairDark;
    ctx.beginPath();
    ctx.ellipse(cx, cy - headRy * 0.52, headRx * 0.98, headRy * 0.3, 0, Math.PI, 0);
    ctx.fill();
  }

  const eyeY = cy - 12;
  const eyeDX = 40 + rand() * 6;

  // eyebrows
  ctx.strokeStyle = palette.hairDark;
  ctx.lineWidth = 7;
  ctx.lineCap = "round";
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(cx + side * (eyeDX - 20), eyeY - 34);
    ctx.quadraticCurveTo(cx + side * eyeDX, eyeY - 44, cx + side * (eyeDX + 22), eyeY - 34);
    ctx.stroke();
  }

  // eyes
  for (const side of [-1, 1]) {
    const ex = cx + side * eyeDX;
    ctx.fillStyle = "#F4EFE6";
    ctx.beginPath();
    ctx.ellipse(ex, eyeY, 24, 13, 0, 0, Math.PI * 2);
    ctx.fill();
    const iris = ctx.createRadialGradient(ex, eyeY, 1, ex, eyeY, 10);
    iris.addColorStop(0, palette.iris);
    iris.addColorStop(1, palette.irisDark);
    ctx.fillStyle = iris;
    ctx.beginPath();
    ctx.arc(ex, eyeY, 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#141210";
    ctx.beginPath();
    ctx.arc(ex, eyeY, 4.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,0.85)";
    ctx.beginPath();
    ctx.arc(ex - 3.4, eyeY - 3.6, 2.2, 0, Math.PI * 2);
    ctx.fill();
    // upper lid line
    ctx.strokeStyle = withAlpha(palette.hairDark, 0.8);
    ctx.lineWidth = 3.4;
    ctx.beginPath();
    ctx.moveTo(ex - 24, eyeY - 4);
    ctx.quadraticCurveTo(ex, eyeY - 16, ex + 24, eyeY - 4);
    ctx.stroke();
  }

  // nose
  ctx.strokeStyle = withAlpha(palette.skinShadow, 0.9);
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(cx - 4, eyeY + 26);
  ctx.quadraticCurveTo(cx - 8, eyeY + 52, cx + 2, eyeY + 58);
  ctx.stroke();
  ctx.fillStyle = withAlpha(palette.skinShadow, 0.85);
  ctx.beginPath();
  ctx.ellipse(cx - 9, eyeY + 62, 4, 3, 0.5, 0, Math.PI * 2);
  ctx.ellipse(cx + 9, eyeY + 62, 4, 3, -0.5, 0, Math.PI * 2);
  ctx.fill();

  // lips
  ctx.fillStyle = palette.lip;
  ctx.beginPath();
  ctx.moveTo(cx - 30, eyeY + 92);
  ctx.quadraticCurveTo(cx, eyeY + 82, cx + 30, eyeY + 92);
  ctx.quadraticCurveTo(cx, eyeY + 108, cx - 30, eyeY + 92);
  ctx.fill();
  ctx.strokeStyle = withAlpha("#3A1E1B", 0.5);
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(cx - 26, eyeY + 93);
  ctx.quadraticCurveTo(cx, eyeY + 98, cx + 26, eyeY + 93);
  ctx.stroke();

  // beard shadow for the two men
  if (id === "noah" || id === "leo") {
    softShadow(ctx, cx, cy + headRy * 0.62, headRx * 0.62, headRy * 0.34, palette.hairDark, id === "noah" ? 0.5 : 0.3);
  }

  // cheek light + grain so the detector reads skin texture
  softShadow(ctx, cx - headRx * 0.55, eyeY + 30, 34, 22, palette.skin, 0.4);
  softShadow(ctx, cx + headRx * 0.55, eyeY + 30, 34, 22, palette.skin, 0.4);
  const grain = ctx.getImageData(0, 0, SIZE, SIZE);
  for (let i = 0; i < grain.data.length; i += 4) {
    const n = (rand() - 0.5) * 10;
    grain.data[i] = clampByte(grain.data[i] + n);
    grain.data[i + 1] = clampByte(grain.data[i + 1] + n);
    grain.data[i + 2] = clampByte(grain.data[i + 2] + n);
  }
  ctx.putImageData(grain, 0, 0);
  return canvas;
}

function clampByte(value: number): number {
  return Math.max(0, Math.min(255, value));
}

// The demo faces are fully deterministic, so their detection outcomes are too:
// the idle warm-up precomputes each face's descriptor and landmarks once and
// a demo run then finishes without touching the detector again.
import type { Geom } from "@/lib/celebrity/engine";

export type DemoOutcome = {
  descriptor: number[];
  geom: Geom;
  points: { x: number; y: number }[];
};

const demoOutcomes = new Map<string, DemoOutcome>();

export function cachedDemoOutcome(id: string): DemoOutcome | null {
  return demoOutcomes.get(id) ?? null;
}

export function rememberDemoOutcome(id: string, outcome: DemoOutcome): void {
  demoOutcomes.set(id, outcome);
}
