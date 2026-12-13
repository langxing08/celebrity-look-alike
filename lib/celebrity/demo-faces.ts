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
  return demoOutcomes.get(id) ?? DEMO_OUTCOMES[id] ?? null;
}

export function rememberDemoOutcome(id: string, outcome: DemoOutcome): void {
  demoOutcomes.set(id, outcome);
}
// The demo faces are fully deterministic: these are their descriptors,
// landmarks and geometry, captured once from a live run of the site's own
// pipeline (the same models a visitor run uses), so a demo run needs no
// detection compute at all. Regenerate only if DEMO_FACES or the models change.
export const DEMO_OUTCOMES: Record<string, DemoOutcome> = {
  ava: {
    descriptor: [-0.065008,0.045169,0.055823,-0.10172,-0.104126,0.027854,-0.113989,-0.128328,0.104264,-0.150684,0.155965,0.000993,-0.175702,0.012851,-0.051088,0.151941,-0.118002,-0.122405,-0.072215,-0.062333,0.020239,0.114858,-0.010332,0.024012,-0.105249,-0.259763,-0.06376,-0.06244,0.119369,-0.04909,-0.034219,0.041838,-0.188342,0.045461,0.075484,0.14722,-0.105216,-0.089021,0.196312,-0.003872,-0.205329,0.022392,0.038292,0.244973,0.210875,-0.093966,0.032954,-0.088757,0.083835,-0.263993,0.042521,0.144415,0.119866,0.095944,0.063212,-0.126572,0.063687,0.115819,-0.147522,0.055466,0.094902,-0.079111,-0.030425,-0.025072,0.188815,0.066376,-0.138727,-0.182849,0.112767,-0.159701,-0.030324,0.132646,-0.129501,-0.13812,-0.2699,-0.007934,0.417,0.164527,-0.164596,0.070563,-0.044754,-0.009842,0.084093,0.057416,-0.062417,-0.008915,-0.048568,0.105732,0.222989,-0.044318,-0.027477,0.177138,0.018421,0.011041,0.005996,0.076764,-0.064167,-0.088956,-0.092304,-0.04806,0.018265,-0.054735,0.04396,0.200086,-0.18769,0.238581,-0.032265,-0.016708,0.05479,0.022937,-0.07929,-0.009648,0.16243,-0.210721,0.162059,0.150939,0.043449,0.074549,0.078647,0.041818,-0.038424,-0.020965,-0.176979,-0.076084,0.00234,-0.03782,0.060102,0.009697],
    geom: { faceRatio: 0.9015, eyeSpacing: 0.4663, noseLength: 0.3224, browTilt: 0.021 },
    points: [{ x: 149.82, y: 219.85 },{ x: 152.25, y: 244.48 },{ x: 156.76, y: 267.92 },{ x: 161.86, y: 288.46 },{ x: 169.76, y: 310.65 },{ x: 181.15, y: 328.24 },{ x: 195.48, y: 340.94 },{ x: 213.23, y: 353.42 },{ x: 239.69, y: 359.9 },{ x: 265.46, y: 352.99 },{ x: 282.07, y: 341.61 },{ x: 295.21, y: 328.25 },{ x: 306.55, y: 309.62 },{ x: 314.78, y: 287.41 },{ x: 319.39, y: 266.39 },{ x: 323.11, y: 243.75 },{ x: 324.45, y: 219.26 },{ x: 164.04, y: 198.06 },{ x: 174.81, y: 191.17 },{ x: 188.61, y: 189.79 },{ x: 202.15, y: 191.26 },{ x: 213.6, y: 196.36 },{ x: 259.12, y: 196.43 },{ x: 270.87, y: 191.56 },{ x: 283.83, y: 188.71 },{ x: 298.83, y: 189.44 },{ x: 309.18, y: 196.05 },{ x: 236.79, y: 219.1 },{ x: 237.12, y: 235.53 },{ x: 237, y: 252.73 },{ x: 237.16, y: 268.4 },{ x: 223.35, y: 277.49 },{ x: 230.1, y: 280.14 },{ x: 237.92, y: 281.55 },{ x: 246, y: 278.9 },{ x: 252.51, y: 276.9 },{ x: 181.65, y: 214.62 },{ x: 189.81, y: 210.3 },{ x: 201.26, y: 210.05 },{ x: 212.06, y: 216.78 },{ x: 202.42, y: 220.37 },{ x: 190.27, y: 219.64 },{ x: 261.5, y: 216.31 },{ x: 272.13, y: 208.57 },{ x: 284.32, y: 208.78 },{ x: 291.79, y: 214.39 },{ x: 283.99, y: 219.02 },{ x: 272.27, y: 218.23 },{ x: 207.94, y: 306.92 },{ x: 218.57, y: 302.87 },{ x: 231.32, y: 299.87 },{ x: 238.7, y: 301.05 },{ x: 245.34, y: 298.79 },{ x: 258.86, y: 302.66 },{ x: 270.76, y: 307.04 },{ x: 259.37, y: 315.31 },{ x: 249.71, y: 320 },{ x: 239.2, y: 321.79 },{ x: 229.64, y: 320.3 },{ x: 219.03, y: 316.27 },{ x: 210.16, y: 307.45 },{ x: 229.22, y: 306.57 },{ x: 238.9, y: 306.76 },{ x: 247.98, y: 306.85 },{ x: 267.34, y: 306.92 },{ x: 248.59, y: 309.85 },{ x: 239.33, y: 310.96 },{ x: 230.01, y: 310.39 }],
  },
  noah: {
    descriptor: [-0.101679,0.026602,0.009938,-0.087568,-0.09935,-0.011085,-0.098411,-0.156178,0.088251,-0.096633,0.146428,-0.040828,-0.181523,-0.060681,-0.020154,0.076683,-0.081152,-0.120472,-0.110551,-0.11998,0.047112,0.064154,0.017677,-0.023826,-0.121416,-0.284902,-0.113904,-0.109129,0.124676,-0.067789,-0.01379,-0.034431,-0.164442,-0.047416,0.044803,0.114287,-0.116797,-0.095256,0.190674,-0.020497,-0.163647,0.018345,0.056554,0.233961,0.19059,-0.001896,0.048165,-0.100676,0.04094,-0.20209,0.074577,0.146017,0.160441,0.095196,0.106408,-0.104736,0.053183,0.117405,-0.158232,0.072367,0.097404,-0.018375,-0.033236,-0.046853,0.206292,0.119581,-0.110424,-0.149579,0.097834,-0.188744,-0.067115,0.089386,-0.112238,-0.146436,-0.268221,-0.011051,0.386189,0.157106,-0.176801,-0.013567,-0.061564,-0.011838,0.109371,0.009215,-0.12113,-0.009965,-0.035502,0.046736,0.217432,-0.054916,-0.036531,0.150318,0.034628,0.01617,0.023906,0.050952,-0.086769,-0.052504,-0.052705,-0.032326,0.0692,-0.100942,0.075297,0.155765,-0.174852,0.201058,-0.014234,-0.037206,0.022125,0.001124,-0.077275,-0.017461,0.190048,-0.206454,0.172528,0.213177,0.029012,0.096004,0.091691,0.048939,-0.042179,0.021759,-0.163013,-0.056738,-0.028729,-0.016325,0.046797,0.032411],
    geom: { faceRatio: 0.9683, eyeSpacing: 0.4173, noseLength: 0.3143, browTilt: 0.0112 },
    points: [{ x: 139.29, y: 205.85 },{ x: 141.28, y: 232.72 },{ x: 146.27, y: 257.8 },{ x: 150.92, y: 279.42 },{ x: 159.49, y: 303.52 },{ x: 172.75, y: 323.11 },{ x: 189.44, y: 336.93 },{ x: 209.65, y: 350.62 },{ x: 238.14, y: 358.96 },{ x: 267.07, y: 349.63 },{ x: 286.74, y: 336.53 },{ x: 302.56, y: 322.96 },{ x: 315.93, y: 303.05 },{ x: 325.33, y: 278.94 },{ x: 330.37, y: 256.71 },{ x: 334.05, y: 232.52 },{ x: 335.9, y: 206.05 },{ x: 161.17, y: 186.27 },{ x: 171.34, y: 175.57 },{ x: 186.08, y: 171.69 },{ x: 200.41, y: 172.56 },{ x: 212.49, y: 176.46 },{ x: 262.15, y: 175.91 },{ x: 273.87, y: 172.01 },{ x: 287.2, y: 170.62 },{ x: 302.39, y: 173.76 },{ x: 312.88, y: 184.44 },{ x: 237.98, y: 213.01 },{ x: 238.24, y: 231.48 },{ x: 238.39, y: 248.39 },{ x: 238.6, y: 263.54 },{ x: 224.06, y: 272.88 },{ x: 230.8, y: 275.41 },{ x: 238.83, y: 276.82 },{ x: 246.87, y: 274.35 },{ x: 253.24, y: 272.7 },{ x: 181, y: 209.26 },{ x: 189.42, y: 206.05 },{ x: 201.68, y: 206.24 },{ x: 212.61, y: 211.86 },{ x: 203.06, y: 216.3 },{ x: 190.28, y: 215.04 },{ x: 261.91, y: 211.62 },{ x: 272.61, y: 205.27 },{ x: 285.55, y: 204.69 },{ x: 293.55, y: 209.36 },{ x: 284.62, y: 215.07 },{ x: 272.1, y: 214.54 },{ x: 207.81, y: 303.45 },{ x: 218.79, y: 298.21 },{ x: 231.52, y: 294.4 },{ x: 238.85, y: 295.68 },{ x: 245.34, y: 293.17 },{ x: 258.66, y: 298.62 },{ x: 269.55, y: 303.53 },{ x: 258.47, y: 310.58 },{ x: 249.22, y: 315.46 },{ x: 238.33, y: 316.82 },{ x: 228.84, y: 315.68 },{ x: 218.62, y: 311.57 },{ x: 209.86, y: 303.6 },{ x: 229.09, y: 302.24 },{ x: 238.88, y: 302.04 },{ x: 247.48, y: 302.67 },{ x: 266.54, y: 303.09 },{ x: 247.67, y: 303.99 },{ x: 238.59, y: 304.8 },{ x: 229.63, y: 304.64 }],
  },
  mia: {
    descriptor: [-0.068429,-0.005467,0.055028,-0.090435,-0.097281,0.005097,-0.048069,-0.109423,0.137564,-0.169443,0.188032,-0.034755,-0.211687,-0.021119,-0.046654,0.128324,-0.091959,-0.14639,-0.104866,-0.080821,-0.002599,0.072982,0.032706,-0.000828,-0.137897,-0.315347,-0.094965,-0.107747,0.07558,-0.074328,0.020302,0.024938,-0.166135,0.070502,0.055583,0.088136,-0.030696,-0.084977,0.196923,0.025505,-0.181528,-0.050389,0.020182,0.232389,0.136309,-0.027344,0.0403,-0.114426,0.046018,-0.231038,0.036975,0.117269,0.06235,0.050536,0.075766,-0.113985,0.04342,0.109984,-0.171494,0.09119,0.053123,-0.041848,-0.125067,-0.027883,0.227656,0.124699,-0.12268,-0.161912,0.210225,-0.163928,-0.015095,0.121615,-0.130185,-0.155384,-0.172983,-0.028016,0.442476,0.154533,-0.181677,0.003636,-0.089743,0.024406,0.087387,0.034702,-0.083049,0.003381,-0.061847,0.106507,0.219038,-0.059895,-0.025359,0.183615,0.002031,-0.001662,0.006909,0.007563,-0.066019,-0.049835,-0.109873,-0.093639,0.107425,-0.041082,0.055709,0.144247,-0.167431,0.170874,-0.008246,-0.08364,0.081344,0.048044,-0.061491,-0.044211,0.179391,-0.202733,0.179753,0.166858,0.051427,0.100929,0.042388,0.077757,-0.01947,-0.042065,-0.155592,-0.060196,-0.022331,-0.015564,0.040392,-0.025754],
    geom: { faceRatio: 0.9616, eyeSpacing: 0.4317, noseLength: 0.3033, browTilt: 0.0392 },
    points: [{ x: 136.66, y: 208.06 },{ x: 138.07, y: 235.02 },{ x: 143.05, y: 260.43 },{ x: 148.48, y: 282.28 },{ x: 158.28, y: 306.38 },{ x: 172.48, y: 325.62 },{ x: 189.43, y: 339.04 },{ x: 209.94, y: 351.45 },{ x: 239.72, y: 359.4 },{ x: 269.68, y: 350.85 },{ x: 290.48, y: 339.16 },{ x: 307.7, y: 325.82 },{ x: 322.11, y: 305.81 },{ x: 331.9, y: 281.76 },{ x: 337.22, y: 258.83 },{ x: 340.82, y: 233.88 },{ x: 342.11, y: 205.93 },{ x: 156.92, y: 186.7 },{ x: 167.41, y: 175.27 },{ x: 182.85, y: 171.05 },{ x: 197.63, y: 171.21 },{ x: 210.23, y: 175.16 },{ x: 264.47, y: 172.02 },{ x: 276.89, y: 166.91 },{ x: 291.2, y: 164.43 },{ x: 307.95, y: 167.13 },{ x: 318.92, y: 179.41 },{ x: 237.83, y: 212.55 },{ x: 237.91, y: 231.06 },{ x: 237.4, y: 248.38 },{ x: 237.05, y: 264.23 },{ x: 223.51, y: 273.47 },{ x: 230.18, y: 276.06 },{ x: 238.19, y: 277.34 },{ x: 246.54, y: 274.73 },{ x: 253.33, y: 272.87 },{ x: 177.75, y: 210.66 },{ x: 186.46, y: 206.98 },{ x: 199.52, y: 206.6 },{ x: 211.19, y: 212.23 },{ x: 201.03, y: 217.27 },{ x: 187.47, y: 216.49 },{ x: 264.69, y: 210.35 },{ x: 276.38, y: 203.3 },{ x: 290.36, y: 202.52 },{ x: 298.96, y: 207.54 },{ x: 289.01, y: 213.63 },{ x: 275.78, y: 213.27 },{ x: 209.35, y: 304.42 },{ x: 219.1, y: 299.41 },{ x: 231.4, y: 295.75 },{ x: 238.7, y: 297.12 },{ x: 244.99, y: 294.67 },{ x: 258.72, y: 299.67 },{ x: 271.14, y: 305.02 },{ x: 259.23, y: 310.48 },{ x: 249.61, y: 314.3 },{ x: 239.09, y: 315.61 },{ x: 229.71, y: 314.63 },{ x: 220.31, y: 311.1 },{ x: 211.6, y: 304.52 },{ x: 228.95, y: 303.27 },{ x: 238.53, y: 303.2 },{ x: 247.48, y: 303.91 },{ x: 267.94, y: 304.12 },{ x: 248.23, y: 303.34 },{ x: 239.16, y: 303.75 },{ x: 230.61, y: 303.77 }],
  },
  leo: {
    descriptor: [-0.091319,0.03886,0.017237,-0.09981,-0.129238,0.021499,-0.083682,-0.142239,0.10518,-0.148679,0.127276,-0.030916,-0.191329,-0.038824,-0.019727,0.115512,-0.07816,-0.099226,-0.12167,-0.105653,0.034895,0.112052,-0.002568,-0.016722,-0.093826,-0.284589,-0.072834,-0.071244,0.134977,-0.046309,-0.009569,0.00815,-0.193752,-0.009916,0.042449,0.103609,-0.152123,-0.073043,0.190585,-0.008906,-0.188945,0.008651,0.017581,0.209382,0.190572,-0.069617,0.046854,-0.081009,0.032095,-0.25389,0.049061,0.160945,0.153711,0.07655,0.095955,-0.08927,0.041063,0.13901,-0.166574,0.089472,0.123755,-0.053845,-0.064567,-0.011268,0.18532,0.119048,-0.116008,-0.186592,0.122499,-0.183309,-0.051293,0.104712,-0.095163,-0.158914,-0.25653,-0.004512,0.394024,0.187863,-0.187359,-0.006035,-0.076673,0.011321,0.129842,-0.004439,-0.098616,-0.053478,-0.028913,0.073992,0.202724,-0.045923,-0.065405,0.174029,0.049837,-0.010233,-0.000209,0.033534,-0.062955,-0.090906,-0.067279,-0.04875,0.064848,-0.097828,0.060869,0.187601,-0.162859,0.261785,-0.036112,-0.024302,0.045284,0.011813,-0.104167,0.01464,0.180267,-0.178132,0.201356,0.170997,0.016944,0.08627,0.104227,0.037768,-0.021572,-0.007499,-0.166432,-0.102335,-0.001814,-0.032637,0.063298,0.012323],
    geom: { faceRatio: 0.9868, eyeSpacing: 0.4197, noseLength: 0.3225, browTilt: 0.019 },
    points: [{ x: 140.22, y: 205.39 },{ x: 141.85, y: 232.31 },{ x: 146.51, y: 257.48 },{ x: 151.02, y: 279.02 },{ x: 159.67, y: 302.81 },{ x: 172.77, y: 322.18 },{ x: 189.64, y: 335.56 },{ x: 209.68, y: 349.15 },{ x: 238.13, y: 357.97 },{ x: 267.39, y: 348.71 },{ x: 287.34, y: 336.19 },{ x: 303.45, y: 322.8 },{ x: 317.16, y: 303.15 },{ x: 326.58, y: 279.32 },{ x: 331.88, y: 257.29 },{ x: 335.6, y: 232.95 },{ x: 337.6, y: 206.2 },{ x: 161.82, y: 185.56 },{ x: 171.83, y: 174.46 },{ x: 186.26, y: 170.7 },{ x: 200.42, y: 171.86 },{ x: 212.23, y: 175.92 },{ x: 263.41, y: 175.61 },{ x: 274.99, y: 171.35 },{ x: 288.45, y: 169.66 },{ x: 303.82, y: 172.63 },{ x: 314.39, y: 183.37 },{ x: 238.25, y: 214.33 },{ x: 238.34, y: 233.54 },{ x: 238.08, y: 251.16 },{ x: 238.29, y: 266.54 },{ x: 224.46, y: 274.74 },{ x: 230.93, y: 277.39 },{ x: 238.72, y: 278.83 },{ x: 246.71, y: 276.31 },{ x: 252.93, y: 274.53 },{ x: 181.43, y: 209.46 },{ x: 189.66, y: 206.24 },{ x: 202.06, y: 206.48 },{ x: 213.12, y: 212.26 },{ x: 203.36, y: 216.78 },{ x: 190.53, y: 215.51 },{ x: 262.82, y: 211.87 },{ x: 273.73, y: 205.37 },{ x: 286.8, y: 204.68 },{ x: 294.88, y: 209.3 },{ x: 285.7, y: 215.29 },{ x: 273.18, y: 214.82 },{ x: 208.54, y: 302.61 },{ x: 218.84, y: 298.57 },{ x: 231.43, y: 295.41 },{ x: 238.77, y: 296.64 },{ x: 245.02, y: 294.33 },{ x: 258.41, y: 299.12 },{ x: 269.46, y: 303.44 },{ x: 258.31, y: 310.17 },{ x: 249.1, y: 314.9 },{ x: 238.44, y: 316.07 },{ x: 228.91, y: 314.84 },{ x: 219.19, y: 310.75 },{ x: 210.43, y: 302.88 },{ x: 229.03, y: 302.72 },{ x: 238.74, y: 302.71 },{ x: 247.28, y: 303.38 },{ x: 266.64, y: 302.97 },{ x: 247.51, y: 303.5 },{ x: 238.68, y: 304.24 },{ x: 229.84, y: 304.11 }],
  },
};
