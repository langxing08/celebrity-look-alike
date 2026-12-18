// The celebrity-match engine: face detection, face measurement and ranking,
// all in the visitor's browser. No function here contacts the network except
// the one-time download of the face model weights from this site itself
// (/models). Photos never leave the device: nothing in this file uploads,
// stores or sends a photo, a descriptor or a result.
//
// The model is @vladmandic/face-api (tiny face detector + 68-point landmarks
// + the 128-dimension face descriptor net), imported lazily so the ~1.3 MB
// engine chunk and the ~6.8 MB of weights load only when a visitor picks a
// photo.

import rosterData from "./roster.json";
import type {
  FaceDetection,
  FaceLandmarks68,
  WithFaceDescriptor,
  WithFaceLandmarks,
} from "@vladmandic/face-api";

export type Geom = {
  /** face width / face height */
  faceRatio: number;
  /** interpupillary distance / face width */
  eyeSpacing: number;
  /** nose bridge top to nose tip / face height */
  noseLength: number;
  /** average brow tilt in radians (positive = outer ends higher) */
  browTilt: number;
};

export type Celeb = {
  id: string;
  name: string;
  gender: "f" | "m";
  wiki: string;
  avatar: string;
  avatarCredit: string;
  avatarLicense: string;
  avatarSource: string;
  descriptor: number[];
  geom: Geom;
  /** Kind in the library: "actor" (film/TV) or "musician" (recording artist). */
  kind?: "actor" | "musician";
};

export const ROSTER: Celeb[] = ((rosterData as { celebs: Celeb[] }).celebs ?? []) as Celeb[];

export type Match = {
  celeb: Celeb;
  distance: number;
  /** displayed similarity, 20..96, strictly decreasing across the list */
  score: number;
  /** the two geom dimensions closest to this celebrity's */
  regions: [RegionKey, RegionKey];
};

export type RegionKey = "faceRatio" | "eyeSpacing" | "noseLength" | "browTilt";

export type FaceReading = {
  faceShape: string;
  eyeType: string;
  eyeColour: string;
  skinTone: string;
};

export type DetectOutcome =
  | { kind: "ok"; descriptor: number[]; geom: Geom; faceCount: number; points?: { x: number; y: number }[] }
  | { kind: "no_face" }
  | { kind: "multi_face" };

export type LoadProgress = { fraction: number; stage: "model" };

export type CancelToken = { cancelled: boolean };

export function createCancelToken(): CancelToken {
  return { cancelled: false };
}

const MODEL_BASE = "/models";
// The wasm backend binaries copied by scripts/fetch-models.mjs. face-api
// bundles tfjs 4.22.0 whose wasm backend otherwise derives its .wasm path
// from the bundler chunk URL (/_next/static/chunks/…) and 404s in production,
// which silently killed every face run. Pointed at a served directory instead.
const WASM_BASE = "/models/tfjs/";
// Backend priority: GPU when it works, the now-served wasm binaries next,
// and plain CPU as the last resort so a run still finishes with a ranked
// result panel instead of hanging in the working phase.
const BACKENDS = ["webgl", "wasm", "cpu"] as const;

/** Picks the first backend that actually initializes, with the CPU fallback.
 * Returns the backend name, or null when nothing registered (never seen on a
 * browser: the CPU backend is compiled in). */
export async function ensureBackend(faceapi: FaceApiModule): Promise<string | null> {
  // face-api's bundled .d.ts narrows tf; the runtime export carries the full
  // tfjs surface (getBackend/ready/setBackend/setWasmPaths in tfjs 4.22.0).
  const tf = faceapi.tf as unknown as {
    getBackend?: () => string;
    ready?: () => Promise<boolean>;
    setBackend?: (name: string) => Promise<boolean>;
    setWasmPaths?: (base: string) => void;
  };
  try {
    tf.setWasmPaths?.(WASM_BASE);
  } catch {
    /* the wasm backend may be absent from this build; the fallback covers it */
  }
  const current = tf.getBackend?.();
  if (current) {
    try {
      await tf.ready?.();
      return current;
    } catch {
      /* the auto-selected backend cannot initialize (e.g. a stale wasm 404);
         fall through to explicit selection */
    }
  }
  for (const name of BACKENDS) {
    try {
      if (tf.setBackend && !(await tf.setBackend(name))) continue;
      await tf.ready?.();
      return name;
    } catch {
      /* try the next backend down the list */
    }
  }
  return null;
}
// Score calibration: distance 0.35 → ~96, 0.60 → ~76, 0.80 → ~46, floor 20.
const SCORE_SLOPE = 150;
const SCORE_OFFSET = 0.35;
const SCORE_MIN = 20;
const SCORE_MAX = 96;

const REGION_KEYS: RegionKey[] = ["faceRatio", "eyeSpacing", "noseLength", "browTilt"];

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** The reference library carries one entry per celebrity; the module also
 * exposes the gender balance so the filter can hide empty groups. */
export function rosterGenders(): { women: number; men: number } {
  let women = 0;
  let men = 0;
  for (const celeb of ROSTER) (celeb.gender === "f" ? women++ : men++);
  return { women, men };
}

/** Loads the three face nets with a progress fraction for the bar. The
 * weights download once from this site and then come from the browser cache. */
// The weights download shared by every concurrent loadFaceModel caller.
let netsInflight: Promise<void> | null = null;

export async function loadFaceModel(
  onProgress: (progress: LoadProgress) => void,
  token: CancelToken,
): Promise<FaceApiModule | null> {
  const faceapi = await import("@vladmandic/face-api");
  if (token.cancelled) return null;
  // Pick a working backend before any net or tensor runs: wasm with the
  // binaries served from /models/tfjs/, CPU as the last resort. Throwing here
  // (instead of returning null) surfaces a visible error state rather than a
  // hang — the component maps it to its "runtime" error phase.
  const backend = await ensureBackend(faceapi);
  if (token.cancelled) return null;
  if (!backend) throw new Error("celebrity-match: no TensorFlow.js backend could be initialized");
  const nets = [
    { net: faceapi.nets.tinyFaceDetector, start: 0.02, to: 0.14 },
    { net: faceapi.nets.faceLandmark68Net, start: 0.14, to: 0.3 },
    { net: faceapi.nets.faceRecognitionNet, start: 0.3, to: 1 },
  ];
  if (nets.every(({ net }) => net.isLoaded)) {
    onProgress({ fraction: 1, stage: "model" });
    return faceapi;
  }
  // One shared in-flight weight load: a visitor's run can start while the
  // on-demand warm-up is still downloading, and tfjs nets are not safe to
  // load twice concurrently. Callers share the download; each keeps its own
  // progress bar and cancel token.
  if (!netsInflight) {
    netsInflight = (async () => {
      for (const { net } of nets) {
        if (!net.isLoaded) await net.loadFromUri(MODEL_BASE);
      }
    })().finally(() => {
      netsInflight = null;
    });
  }
  const started = Date.now();
  const ease = window.setInterval(() => {
    const loaded = nets.filter(({ net }) => net.isLoaded).length / nets.length;
    const elapsed = (Date.now() - started) / 1000;
    const share = clamp(1 - Math.exp(-elapsed / 4), 0, 0.9);
    onProgress({ fraction: Math.max(loaded, share), stage: "model" });
  }, 120);
  try {
    await netsInflight;
  } finally {
    window.clearInterval(ease);
  }
  if (token.cancelled) return null;
  onProgress({ fraction: 1, stage: "model" });
  return faceapi;
}

export type FaceApiModule = Awaited<ReturnType<typeof importFaceApi>>;

async function importFaceApi() {
  return import("@vladmandic/face-api");
}

/** One photo in, one outcome out. Multiple faces are reported, never
 * guessed between; no face is a named error.
 *
 * Detection runs as a cascade of passes so real-world selfies (side
 * lighting, a slight angle, a smaller face in frame) are not dropped by
 * one strict threshold: the default settings first, then a larger input
 * grid, then a looser threshold. The first pass that finds exactly one
 * face wins; a pass that finds more than one is reported as multi_face;
 * only when every pass finds none is the photo rejected as no_face. */
const DETECT_PASSES = [
  { inputSize: 416, scoreThreshold: 0.35 },
  { inputSize: 608, scoreThreshold: 0.25 },
  { inputSize: 416, scoreThreshold: 0.15 },
] as const;

type DetectedFace = WithFaceDescriptor<
  WithFaceLandmarks<{ detection: FaceDetection }, FaceLandmarks68>
>;

export async function analyzePhoto(
  faceapi: FaceApiModule,
  canvas: HTMLCanvasElement,
  token: CancelToken,
): Promise<DetectOutcome> {
  if (token.cancelled) return { kind: "no_face" };
  let faces: DetectedFace[] = [];
  for (const pass of DETECT_PASSES) {
    const options = new faceapi.TinyFaceDetectorOptions({
      inputSize: pass.inputSize,
      scoreThreshold: pass.scoreThreshold,
    });
    faces = await faceapi.detectAllFaces(canvas, options).withFaceLandmarks().withFaceDescriptors();
    if (token.cancelled) return { kind: "no_face" };
    if (faces.length === 1) break;
    if (faces.length > 1) return { kind: "multi_face" };
    // faces.length === 0: try the next, more forgiving pass.
  }
  if (faces.length === 0) return { kind: "no_face" };
  const face = faces[0];
  const box = face.detection.box;
  const points = face.landmarks.positions;
  const geom = geomFromLandmarks(points, box.width, box.height, box.x, box.y);
  return { kind: "ok", descriptor: Array.from(face.descriptor), geom, faceCount: 1, points };
}

function dist(ax: number, ay: number, bx: number, by: number): number {
  return Math.hypot(ax - bx, ay - by);
}

function center(points: { x: number; y: number }[]): { x: number; y: number } {
  let x = 0;
  let y = 0;
  for (const p of points) {
    x += p.x;
    y += p.y;
  }
  return { x: x / points.length, y: y / points.length };
}

/** Landmark geometry (68-point model): the four proportions the region notes
 * and the face reading lean on. */
export function geomFromLandmarks(
  points: { x: number; y: number }[],
  width: number,
  height: number,
  boxX: number,
  boxY: number,
): Geom {
  // jaw 0..16, brows 17..26, nose bridge 27..33 with tip 33, eyes 36..41 and 42..47
  const jaw = points.slice(0, 17);
  const brows = points.slice(17, 27);
  const noseBridge = points.slice(27, 34);
  const eyeL = points.slice(36, 42);
  const eyeR = points.slice(42, 48);
  const faceW = dist(jaw[0].x, jaw[0].y, jaw[16].x, jaw[16].y) || width;
  const faceH = height || 1;
  const eyeLc = center(eyeL);
  const eyeRc = center(eyeR);
  const interpupillary = dist(eyeLc.x, eyeLc.y, eyeRc.x, eyeRc.y);
  const browTilt = (
    (Math.atan2(brows[4].y - brows[0].y, brows[4].x - brows[0].x) +
      Math.atan2(brows[9].y - brows[5].y, brows[9].x - brows[5].x)) /
    2 || 0
  );
  return {
    faceRatio: clamp(faceW / faceH, 0.3, 1.6),
    eyeSpacing: clamp(interpupillary / faceW, 0.1, 0.9),
    noseLength: clamp(dist(noseBridge[0].x, noseBridge[0].y, noseBridge[6].x, noseBridge[6].y) / faceH, 0.05, 0.8),
    browTilt: clamp(-browTilt, -0.6, 0.6),
  };
}

/** Left-right mirror alignment, from the same 68 landmarks, on one device:
 * head tilt is removed, then each mirrored landmark pair (jaw and brows) is
 * compared about the vertical axis through the eye centres. The result is a
 * percentage of geometric alignment — a measurement, never a beauty score. */
export function symmetryFromLandmarks(points: { x: number; y: number }[]): number | null {
  if (points.length < 68) return null;
  const eyeLc = center(points.slice(36, 42));
  const eyeRc = center(points.slice(42, 48));
  const axisX = (eyeLc.x + eyeRc.x) / 2;
  const axisY = (eyeLc.y + eyeRc.y) / 2;
  const tilt = Math.atan2(eyeRc.y - eyeLc.y, eyeRc.x - eyeLc.x);
  const cos = Math.cos(-tilt);
  const sin = Math.sin(-tilt);
  const upright = points.map((p) => {
    const dx = p.x - axisX;
    const dy = p.y - axisY;
    return { x: axisX + dx * cos - dy * sin, y: axisY + dx * sin + dy * cos };
  });
  const faceW = dist(upright[0].x, upright[0].y, upright[16].x, upright[16].y);
  if (!faceW) return null;
  // Mirrored pairs of the 68-point model: jaw 0..16 and brows 17..26.
  const pairs: [number, number][] = [
    [0, 16], [1, 15], [2, 14], [3, 13], [4, 12], [5, 11], [6, 10], [7, 9],
    [17, 26], [18, 25], [19, 24], [20, 23], [21, 22],
  ];
  let sum = 0;
  for (const [l, r] of pairs) {
    const dl = Math.abs(upright[l].x - axisX);
    const dr = Math.abs(upright[r].x - axisX);
    const dy = Math.abs(upright[l].y - upright[r].y);
    sum += Math.abs(dl - dr) / faceW + dy / faceW;
  }
  const asymmetry = sum / (pairs.length * 2);
  return clamp(100 - asymmetry * 420, 30, 100);
}

/** Ranked matches: euclidean distance on the 128-d descriptor, strict
 * descending scores so a tie never renders. */
export function rankFace(descriptor: number[], geom: Geom): Match[] {
  const matches: Match[] = ROSTER.map((celeb) => {
    let sum = 0;
    for (let i = 0; i < descriptor.length; i++) {
      const d = descriptor[i] - celeb.descriptor[i];
      sum += d * d;
    }
    const distance = Math.sqrt(sum);
    return { celeb, distance, score: 0, regions: nearestRegions(geom, celeb.geom) };
  }).sort((a, b) => a.distance - b.distance || a.celeb.name.localeCompare(b.celeb.name));
  let previous = Number.POSITIVE_INFINITY;
  for (const match of matches) {
    let score = Math.round(clamp(100 - (match.distance - SCORE_OFFSET) * SCORE_SLOPE, SCORE_MIN, SCORE_MAX));
    if (score >= previous) score = Math.max(SCORE_MIN, previous - 1);
    match.score = score;
    previous = score;
  }
  return matches.slice(0, 12);
}

function nearestRegions(geom: Geom, celeb: Geom): [RegionKey, RegionKey] {
  const diffs = REGION_KEYS.map((key) => ({ key, diff: Math.abs(geom[key] - celeb[key]) }))
    .sort((a, b) => a.diff - b.diff);
  return [diffs[0].key, diffs[1].key];
}

/** The "your face, read for fun" strip: shape, eye shape, eye colour and
 * skin tone sampled from the photo the visitor gave. All estimates. */
export function computeReading(
  canvas: HTMLCanvasElement,
  points: { x: number; y: number }[],
  geom: Geom,
): FaceReading {
  const faceShape =
    geom.faceRatio < 0.72 ? "long" : geom.faceRatio < 0.82 ? "oval" : geom.faceRatio < 0.92 ? "round" : "wide";
  const eyeL = points.slice(36, 42);
  const eyeR = points.slice(42, 48);
  const eyeLc = center(eyeL);
  const eyeRc = center(eyeR);
  const eyeWidth = Math.max(dist(eyeL[0].x, eyeL[0].y, eyeL[3].x, eyeL[3].y), dist(eyeR[0].x, eyeR[0].y, eyeR[3].x, eyeR[3].y));
  const eyeHeight = Math.max(
    dist(eyeL[1].x, eyeL[1].y, eyeL[5].x, eyeL[5].y),
    dist(eyeR[1].x, eyeR[1].y, eyeR[5].x, eyeR[5].y),
  );
  const aspect = eyeWidth / Math.max(eyeHeight, 1);
  const tilt = (eyeRc.y - eyeLc.y) / Math.max(Math.abs(eyeRc.x - eyeLc.x), 1);
  const eyeType = tilt < -0.06 ? "upturned" : tilt > 0.06 ? "downturned" : aspect > 3.1 ? "almond" : aspect < 2.4 ? "round" : "almond";
  const irisRadius = Math.max(eyeWidth * 0.26, 2);
  const eyeColour = classifyColour(sampleColour(canvas, eyeLc, irisRadius), sampleColour(canvas, eyeRc, irisRadius));
  const jaw = points.slice(0, 17);
  const noseTip = points[33];
  const cheekY = (jaw[3].y + jaw[13].y) / 2;
  const faceW = dist(jaw[0].x, jaw[0].y, jaw[16].x, jaw[16].y);
  const left = sampleColour(canvas, { x: jaw[1].x + faceW * 0.06, y: (cheekY + noseTip.y) / 2 }, 5);
  const right = sampleColour(canvas, { x: jaw[15].x - faceW * 0.06, y: (cheekY + noseTip.y) / 2 }, 5);
  const skinTone = classifySkin(sampleColour(canvas, { x: (left[0] + right[0]) / 2, y: (left[1] + right[1]) / 2 }, 1));
  return { faceShape, eyeType, eyeColour, skinTone };
}

/** Mean colour of a small disc around a point, in [r, g, b]. */
function sampleColour(canvas: HTMLCanvasElement, point: { x: number; y: number }, radius: number): number[] {
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return [128, 128, 128];
  const x = clamp(Math.round(point.x), 0, canvas.width - 1);
  const y = clamp(Math.round(point.y), 0, canvas.height - 1);
  const r = clamp(Math.round(radius), 1, 40);
  const size = r * 2 + 1;
  const x0 = clamp(x - r, 0, canvas.width - size);
  const y0 = clamp(y - r, 0, canvas.height - size);
  const data = ctx.getImageData(x0, y0, size, size).data;
  let rSum = 0;
  let gSum = 0;
  let bSum = 0;
  let n = 0;
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      const dx = px - r;
      const dy = py - r;
      if (dx * dx + dy * dy > r * r) continue;
      const at = (py * size + px) * 4;
      rSum += data[at];
      gSum += data[at + 1];
      bSum += data[at + 2];
      n++;
    }
  }
  return n ? [rSum / n, gSum / n, bSum / n] : [128, 128, 128];
}

function rgbToHsl(r: number, g: number, b: number): { h: number; s: number; l: number } {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  const d = max - min;
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
  let h = 0;
  if (d !== 0) {
    if (max === rn) h = ((gn - bn) / d) % 6;
    else if (max === gn) h = (bn - rn) / d + 2;
    else h = (rn - gn) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  return { h, s, l };
}

function classifyColour(left: number[], right: number[]): string {
  const hues = [left, right].map(([r, g, b]) => rgbToHsl(r, g, b));
  const s = hues.reduce((sum, v) => sum + v.s, 0) / hues.length;
  const l = hues.reduce((sum, v) => sum + v.l, 0) / hues.length;
  const h = hues.reduce((sum, v) => sum + v.h, 0) / hues.length;
  if (s < 0.12) return l < 0.35 ? "grey" : "blue-grey";
  if (h >= 185 && h <= 265) return "blue";
  if (h > 70 && h < 170 && s > 0.15) return "green";
  if (h >= 15 && h <= 55 && l > 0.52) return "amber";
  return "brown";
}

function classifySkin(rgb: number[]): string {
  const { l } = rgbToHsl(rgb[0], rgb[1], rgb[2]);
  if (l >= 0.82) return "fair";
  if (l >= 0.68) return "light";
  if (l >= 0.5) return "medium";
  if (l >= 0.34) return "tan";
  return "deep";
}

export const REGION_LABEL_KEYS: Record<RegionKey, UiRegionKey> = {
  faceRatio: "regionFace",
  eyeSpacing: "regionEyes",
  noseLength: "regionNose",
  browTilt: "regionBrows",
};

type UiRegionKey = "regionFace" | "regionEyes" | "regionNose" | "regionBrows";
