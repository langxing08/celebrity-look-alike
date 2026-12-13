// The face-api.js model weights are larger than one source file may be
// (face_recognition_model.bin is 6.2 MB), so they are not part of the source
// tree. This build step fetches them into dist/models/ right after
// `next build`, verifying every file against a pinned sha256 before writing
// it, and caches the verified bytes under .cache/models so later builds on
// the same machine do not re-download. The pages load them from the site's
// own origin at /models — the same paths lib/celebrity/engine.ts already
// uses (MODEL_BASE), so nothing in the tool changes.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

// [file, sha256] — bytes of @vladmandic/face-api@1.7.15's model/ folder,
// the same weights the match engine was tuned and benchmarked against.
const FILES = [
  ["tiny_face_detector_model-weights_manifest.json", "5d1af4849ac48d5b985f4a9b16010c512353ddd6fcc63d50fd0bc9e9e64296e5"],
  ["tiny_face_detector_model.bin", "b7503ce7df31039b1c43316a9b865cab6a70dd748cc602d3fa28b551503c3871"],
  ["face_landmark_68_model-weights_manifest.json", "ca4886639f86e99b39fed0c155f81b63317225773bd9616716e887b0153389c9"],
  ["face_landmark_68_model.bin", "4611ef65c87d836d03d684b30eec4d195d8b219fa1dd58fc58945831c6b9299b"],
  ["face_recognition_model-weights_manifest.json", "cbaffa501b0b9275a12b63357a6843e7e30c054e1c9151e1a5f879b26e32986b"],
  ["face_recognition_model.bin", "b413e420d6840b2775fba32008db6f3cddb07d485967fb42cfcf379c16a8c589"],
];
// Version-pinned npm package served by jsDelivr: immutable bytes, one origin.
const BASE = "https://cdn.jsdelivr.net/npm/@vladmandic/face-api@1.7.15/model";
const OUT = join("dist", "models");
const CACHE = join(".cache", "models");

const sha256 = (buf) => createHash("sha256").update(buf).digest("hex");

mkdirSync(OUT, { recursive: true });
mkdirSync(CACHE, { recursive: true });
let total = 0;
for (const [name, sha] of FILES) {
  const cached = join(CACHE, name);
  let bytes;
  if (existsSync(cached) && sha256(readFileSync(cached)) === sha) {
    bytes = readFileSync(cached);
  } else {
    const res = await fetch(`${BASE}/${name}`);
    if (!res.ok) throw new Error(`fetch-models: ${res.status} for ${name}`);
    bytes = Buffer.from(await res.arrayBuffer());
    if (sha256(bytes) !== sha) throw new Error(`fetch-models: sha256 mismatch for ${name}`);
    writeFileSync(cached, bytes);
  }
  writeFileSync(join(OUT, name), bytes);
  total += bytes.length;
}
console.log(`fetch-models: ${FILES.length} files (${(total / 1048576).toFixed(1)} MB) verified into ${OUT}`);
