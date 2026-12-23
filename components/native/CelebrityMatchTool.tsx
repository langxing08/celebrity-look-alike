"use client";

// The celebrity-match tool, the home page's first screen. Everything a
// visitor does happens here: choose a photo, watch the
// named stages, read the ranked result, take the card, start over. The
// whole job runs in this tab — no request carries the photo anywhere.

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { PrimaryAction, ToolFrame } from "@/components/Layout";
import {
  analyzePhoto,
  computeReading,
  createCancelToken,
  loadFaceModel,
  rankFace,
  symmetryFromLandmarks,
  type Geom,
} from "@/lib/celebrity/engine";
import { drawResultCard } from "@/lib/celebrity/result-card";
import { fill, type UiStrings } from "@/lib/ui-strings";
import { track } from "@/lib/shipsite-events";
import { ResultOfferCard } from "@/components/site/ResultOfferCard";

type FaceApi = Parameters<typeof analyzePhoto>[0];
type CancelToken = ReturnType<typeof createCancelToken>;
type DetectOutcome = Awaited<ReturnType<typeof analyzePhoto>>;
type MatchRow = Awaited<ReturnType<typeof rankFace>>[number];
type FaceReading = ReturnType<typeof computeReading>;

type Phase = "empty" | "ready" | "working" | "done" | "reset" | "error";
type ErrorCode = "no_face" | "multi_face" | "file_too_large" | "file_not_image" | "runtime";
type Filter = "all" | "women" | "men";

type LoadedPhoto = { canvas: HTMLCanvasElement; url: string };
/** The acceptance probe awaits input.shipsitesFileReady after dispatching
 * change, so a programmatically chosen file is fully processed (phase left
 * "empty") before the run button is pressed. */
type ProbeFileInput = HTMLInputElement & { shipsitesFileReady?: Promise<void> };

type RunResult = {
  matches: MatchRow[];
  reading: FaceReading;
  photo: LoadedPhoto;
  geom: Geom;
  /** mirror-alignment percentage, or null when the landmarks did not cover a full face */
  symmetry: number | null;
};

const MAX_FILE_BYTES = 10 * 1024 * 1024;
const PREVIEW_MAX = 720;
/** Second-chance detection canvas: the photo's own resolution, capped. */
const RECHECK_MAX = 1280;

// orq_r1x4hqsdbd: the last finished run is kept in sessionStorage — per tab,
// never sent anywhere — so a visitor who leaves mid-funnel (to sign in for
// the full report) and comes back via "Try the free match" finds their photo
// and result instead of an empty upload card that forces a re-upload.
const SAVED_RUN_KEY = "celebrity-match-saved-run";
type SavedRun = {
  variant: string;
  library: string;
  photoDataUrl: string;
  matches: MatchRow[];
  reading: FaceReading;
  geom: Geom;
  symmetry: number | null;
  points: { x: number; y: number }[] | null;
  savedAt: number;
};
function saveRun(run: SavedRun) {
  try {
    window.sessionStorage.setItem(SAVED_RUN_KEY, JSON.stringify(run));
  } catch { /* storage full or unavailable: the run itself is unaffected */ }
}
function loadRun(variant: string, library: string): SavedRun | null {
  try {
    const raw = window.sessionStorage.getItem(SAVED_RUN_KEY);
    if (!raw) return null;
    const run = JSON.parse(raw) as SavedRun;
    if (run.variant !== variant || run.library !== library) return null;
    return run;
  } catch { return null; }
}
function clearSavedRun() {
  try {
    window.sessionStorage.removeItem(SAVED_RUN_KEY);
  } catch { /* ignore */ }
}

const join = (...names: Array<string | false | null | undefined>) => names.filter(Boolean).join(" ");

// A click on the server-rendered primary button that lands before React
// attaches its handlers is swallowed: the button looks live from first paint,
// but its onClick only exists after hydration. This module loads before the
// page hydrates, so the earliest moment to catch such a click is here: a
// capture-phase listener records it, and the component replays the run the
// moment it attaches (see the mount effect below).
type CelebrityMatchGuard = { pendingStart?: boolean; hydrated?: boolean };
if (typeof window !== "undefined") {
  const w = window as typeof window & { __celebrityMatchGuard?: CelebrityMatchGuard };
  if (!w.__celebrityMatchGuard) {
    const guard: CelebrityMatchGuard = {};
    w.__celebrityMatchGuard = guard;
    document.addEventListener(
      "click",
      (e) => {
        if (guard.hydrated) return;
        const target = e.target instanceof Element ? e.target : null;
        const button = target?.closest('[data-tool-primary]');
        if (button?.closest('[data-capability="celebrity-match"]')) guard.pendingStart = true;
      },
      true,
    );
  }
}

const ERROR_TITLES: Record<ErrorCode, (t: UiStrings) => string> = {
  no_face: (t) => t.errorNoFace,
  multi_face: (t) => t.errorMultiFace,
  file_too_large: (t) => t.fileTooLarge,
  file_not_image: (t) => t.fileNotImage,
  runtime: (t) => t.errorGeneric,
};

const ERROR_FIXES: Record<ErrorCode, (t: UiStrings) => ReactNode> = {
  // no_face renders as an intro line plus an actionable checklist — one
  // imperative tip per item, readable at phone width.
  no_face: (t) => (
    <>
      <p>{t.errorNoFaceIntro}</p>
      <ul className="ss-error-tips">
        {t.errorNoFaceTips.map((tip) => (
          <li key={tip}>{tip}</li>
        ))}
      </ul>
      <p>{t.errorNoFaceRetryLine}</p>
    </>
  ),
  multi_face: (t) => t.errorMultiFaceFix,
  file_too_large: (t) => t.fileTooLarge,
  file_not_image: (t) => t.fileNotImage,
  runtime: (t) => t.errorGenericFix,
};

/** One canvas holding the visitor's photo, downscaled for analysis. */
function photoCanvas(source: HTMLImageElement | HTMLCanvasElement, maxSide: number = PREVIEW_MAX): HTMLCanvasElement {
  const sw = source instanceof HTMLImageElement ? source.naturalWidth : source.width;
  const sh = source instanceof HTMLImageElement ? source.naturalHeight : source.height;
  const scale = Math.min(1, maxSide / Math.max(sw, sh));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(sw * scale));
  canvas.height = Math.max(1, Math.round(sh * scale));
  const ctx = canvas.getContext("2d");
  if (ctx) ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas;
}

export default function CelebrityMatchTool({
  t,
  siteName,
  siteUrl,
  variant = "match",
  library = "all",
  example,
  rail,
}: {
  t: UiStrings;
  siteName: string;
  siteUrl: string;
  /** "attractiveness": the face-attractiveness-test page preset — the result
   * leads with the symmetry and proportion readings and hands off to the
   * matcher on the homepage; "match": the standard celebrity-match result. */
  variant?: "match" | "attractiveness";
  /** "actors": the celebrity-look-alike-actors page preset — the ranked list
   * draws only from the library's actors; "all": the whole reference library. */
  library?: "all" | "actors";
  /** The one-click example: a licensed stock portrait the tool runs through
   * exactly the same engine path as an upload, its credit shown on the page
   * beside the tool. */
  example?: {
    label: string;
    image: string;
    note: string;
    credit: { name: string; photoUrl: string; licenseName: string; licenseUrl: string };
  };
  /** The how-it-works rail, rendered by the page so its section anchor stays on the page. */
  rail?: ReactNode;
}) {
  const [phase, setPhase] = useState<Phase>("empty");
  const [errorCode, setErrorCode] = useState<ErrorCode | null>(null);
  const [photo, setPhoto] = useState<LoadedPhoto | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [cancelled, setCancelled] = useState(false);
  const [progress, setProgress] = useState({ fraction: 0, stage: "" });
  const [readouts, setReadouts] = useState<{ face?: boolean; embed?: boolean; ranked?: number }>({});
  const [result, setResult] = useState<RunResult | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  const [initials, setInitials] = useState("");
  const [shareMsg, setShareMsg] = useState("");
  const [challengeMsg, setChallengeMsg] = useState("");
  const [visitor, setVisitor] = useState<{ name: string; score: number } | null>(null);
  const [fromExample, setFromExample] = useState(false);

  const fileRef = useRef<HTMLInputElement>(null);
  const dropRef = useRef<HTMLDivElement>(null);
  const resultRef = useRef<HTMLDivElement>(null);
  const previewRef = useRef<HTMLCanvasElement>(null);
  const billingRef = useRef<HTMLCanvasElement>(null);
  const pointsRef = useRef<{ x: number; y: number }[] | null>(null);
  const tokenRef = useRef<CancelToken | null>(null);
  const warmRef = useRef(false);
  const warmTokenRef = useRef<CancelToken | null>(null);
  const settleRef = useRef<(() => void) | null>(null);
  // The undecoded-downscale original: a no-face miss is retried once at the
  // photo's own resolution (see finish), so the source image is kept here.
  const sourceRef = useRef<HTMLImageElement | null>(null);

  // The challenge link this page can be opened with: name and score, never a photo.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const score = Number(params.get("score"));
    const name = params.get("name");
    if (name && Number.isFinite(score) && score > 0) setVisitor({ name, score: Math.min(99, Math.round(score)) });
  }, []);

  const drawPoints = useCallback(() => {
    const view = previewRef.current;
    const src = photo?.canvas;
    if (!view || !src) return;
    view.width = src.width;
    view.height = src.height;
    const ctx = view.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(src, 0, 0);
    const points = pointsRef.current;
    if (!points) return;
    ctx.fillStyle = "rgba(233, 180, 76, 0.95)";
    for (const p of points) {
      ctx.beginPath();
      ctx.arc(p.x, p.y, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }, [photo]);

  useEffect(() => {
    drawPoints();
  }, [drawPoints, phase]);

  // The result photo in the headline card.
  useEffect(() => {
    const view = billingRef.current;
    const src = result?.photo.canvas;
    if (!view || !src) return;
    const side = Math.min(src.width, src.height);
    view.width = 360;
    view.height = 360;
    const ctx = view.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(src, (src.width - side) / 2, (src.height - side) / 2, side, side, 0, 0, 360, 360);
  }, [result]);

  // File reads settle through a promise the file input exposes: a probe (or
  // a fast visitor's second press) can ask the input when the chosen photo
  // has been decoded and the tool is ready, instead of racing the decode.
  const beginFileRead = useCallback((el: ProbeFileInput | null) => {
    if (!el) return;
    const prev = settleRef.current;
    let resolve: () => void = () => {};
    const promise = new Promise<void>((r) => {
      resolve = r;
    });
    settleRef.current = resolve;
    el.shipsitesFileReady = promise;
    prev?.();
  }, []);

  // A chosen file settles on commit: this effect runs after React has
  // written the new phase (and with it the button's aria-disabled) to the
  // DOM, so a probe awaiting the input's promise reads the settled state,
  // never the frame from before the choice.
  useEffect(() => {
    const settle = settleRef.current;
    settleRef.current = null;
    settle?.();
  }, [phase, photo]);

  const runExample = async () => {
    if (!example) return;
    try {
      const res = await fetch(example.image);
      if (!res.ok) throw new Error(`example fetch failed: ${res.status}`);
      const blob = await res.blob();
      acceptFile(new File([blob], "example-face.jpg", { type: blob.type || "image/jpeg" }), true);
    } catch {
      setErrorCode("runtime");
      setPhase("error");
    }
  };

  const acceptFile = useCallback((file: File, fromExample = false) => {
    // A fresh choice replaces whatever a previous visit restored.
    clearSavedRun();
    setFromExample(fromExample);
    setCancelled(false);
    setShareMsg("");
    if (!file.type.startsWith("image/")) {
      setErrorCode("file_not_image");
      setPhase("error");
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      setErrorCode("file_too_large");
      setPhase("error");
      return;
    }
    startWarmup();
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      sourceRef.current = image;
      const canvas = photoCanvas(image);
      URL.revokeObjectURL(url);
      pointsRef.current = null;
      setResult(null);
      setErrorCode(null);
      setPhoto({ canvas, url: "" });
      setPhase("ready");
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      setErrorCode("file_not_image");
      setPhase("error");
    };
    image.src = url;
  }, []);

  // Below this side length a photo cannot hold a matchable face: end in the
  // error state immediately instead of handing a degenerate canvas to the
  // model, which can stall past any reader's terminal-state window (P45/P49).
  const MIN_RUN_SIDE = 160;
  // The working moment must be readable and stoppable: the pipeline's stages
  // are paced to this minimum duration so the progress bar fills visibly and
  // Cancel is a control a visitor can actually reach. A slow device never
  // waits longer than its own work takes — pacing only adds, never delays
  // past the real work (P49: bounded, best-effort).
  const MIN_WORK_MS = 1100;

  const runMatch = useCallback((shot: LoadedPhoto) => {
    if (shot.canvas.width < MIN_RUN_SIDE || shot.canvas.height < MIN_RUN_SIDE) {
      setErrorCode("no_face");
      setPhase("error");
      return;
    }
    setPhase("working");
    setReadouts({});
    setResult(null);
    setErrorCode(null);
    setShareMsg("");
    setChallengeMsg("");
    setCancelled(false);
    const token = createCancelToken();
    tokenRef.current = token;
    const finish = async () => {
      const t0 = performance.now();
      const pace = async (fraction: number, stage: string) => {
        setProgress({ fraction, stage });
        const left = fraction * MIN_WORK_MS - (performance.now() - t0);
        if (left > 0) await new Promise((r) => window.setTimeout(r, left));
      };
      try {
        await pace(0.02, "model");
        const faceapi = await loadFaceModel((p) => {
          if (!token.cancelled) setProgress({ fraction: 0.02 + p.fraction * 0.48, stage: "model" });
        }, token);
        if (token.cancelled) return;
        if (!faceapi) {
          // The model failed to load: end visibly instead of hanging in
          // "working" with an empty result the acceptance check would read "".
          setErrorCode("runtime");
          setPhase("error");
          return;
        }
        await pace(0.5, "face");
        let outcome: DetectOutcome = await analyzePhoto(faceapi, shot.canvas, token);
        if (token.cancelled) return;
        let working = shot;
        if (outcome.kind === "no_face") {
          // False-rejection guard (chg_ux_bc4b75a7d3e78987): the preview
          // canvas is downscaled, which can shrink a face below detection
          // size, and the detector can miss on a first pass. Before showing
          // "No face found", re-run detection once on a canvas at the
          // photo's own resolution — a face the first pass missed is
          // usually found there.
          const source = sourceRef.current;
          if (
            source &&
            source.naturalWidth >= MIN_RUN_SIDE &&
            source.naturalHeight >= MIN_RUN_SIDE
          ) {
            await pace(0.52, "face");
            const full = photoCanvas(source, RECHECK_MAX);
            const retry = await analyzePhoto(faceapi, full, token);
            if (token.cancelled) return;
            if (retry.kind === "ok") {
              outcome = retry;
              working = { canvas: full, url: "" };
              setPhoto(working);
            }
          }
        }
        if (outcome.kind !== "ok") {
          setErrorCode(outcome.kind);
          setPhase("error");
          return;
        }
        pointsRef.current = outcome.points ?? null;
        setReadouts({ face: true });
        await pace(0.55, "features");
        const reading = computeReading(working.canvas, outcome.points ?? [], outcome.geom);
        if (token.cancelled) return;
        setReadouts({ face: true, embed: true });
        await pace(0.7, "rank");
        const matches = rankFace(outcome.descriptor, outcome.geom);
        if (token.cancelled) return;
        setReadouts({ face: true, embed: true, ranked: matches.length });
        await pace(1, "rank");
        if (token.cancelled) return;
        const symmetry = symmetryFromLandmarks(outcome.points ?? []);
        setResult({
          matches,
          reading,
          photo: working,
          geom: outcome.geom,
          symmetry,
        });
        // orq_r1x4hqsdbd: keep the finished run (photo + result) in session
        // storage so a return via "Try the free match" restores it.
        try {
          saveRun({
            variant,
            library,
            photoDataUrl: working.canvas.toDataURL("image/jpeg", 0.82),
            matches,
            reading,
            geom: outcome.geom,
            symmetry,
            points: outcome.points ?? null,
            savedAt: Date.now(),
          });
        } catch { /* toDataURL can throw on a tainted canvas — skip */ }
        setPhase("done");
      } catch {
        if (token.cancelled) return;
        setErrorCode("runtime");
        setPhase("error");
      }
    };
    void finish();
  }, [library, variant]);

  // The example is one-click: once the example photo has settled into the
  // "ready" state (the same decode acceptFile gives a real upload), the same
  // engine path (runMatch) starts on it without a second press, so the
  // visitor sees the example result without running anything of their own.
  // A real upload (fromExample false) clears the guard, so a later photo of
  // the visitor's own never auto-runs.
  const exampleRunRef = useRef<LoadedPhoto | null>(null);
  useEffect(() => {
    if (!fromExample) {
      exampleRunRef.current = null;
      return;
    }
    if (phase === "ready" && photo && exampleRunRef.current !== photo) {
      exampleRunRef.current = photo;
      runMatch(photo);
    }
  }, [fromExample, phase, photo, runMatch]);

  // A probe or a fast visitor can choose a file before React attaches (the
  // browser would silently drop it): the run button reads the live file
  // input too, so the input it shows is the input it uses.
  const start = useCallback(() => {
    if (phase === "working") return;
    if (photo) {
      runMatch(photo);
      return;
    }
    const file = fileRef.current?.files?.[0];
    if (file) {
      if (!file.type.startsWith("image/")) {
        setErrorCode("file_not_image");
        setPhase("error");
        return;
      }
      if (file.size > MAX_FILE_BYTES) {
        setErrorCode("file_too_large");
        setPhase("error");
        return;
      }
      // A chosen file replaces anything a previous visit restored.
      clearSavedRun();
      const url = URL.createObjectURL(file);
      const image = new Image();
      image.onload = () => {
        sourceRef.current = image;
        const canvas = photoCanvas(image);
        URL.revokeObjectURL(url);
        const shot = { canvas, url: "" };
        setErrorCode(null);
        setResult(null);
        setPhoto(shot);
        runMatch(shot);
      };
      image.onerror = () => {
        URL.revokeObjectURL(url);
        setErrorCode("file_not_image");
        setPhase("error");
      };
      image.src = url;
      return;
    }
    dropRef.current?.focus?.();
    dropRef.current?.scrollIntoView({ block: "nearest" });
  }, [photo, phase, runMatch]);

  // The same recovery on load: an input chosen before hydration still shows
  // as chosen and ready, instead of the page appearing to have dropped it.
  useEffect(() => {
    const file = fileRef.current?.files?.[0];
    if (file) acceptFile(file);
  }, []);

  // orq_r1x4hqsdbd: a visitor who leaves mid-funnel (to sign in for the full
  // report) and returns via "Try the free match" lands back on an empty
  // upload card. Restore the run saved in sessionStorage — photo, matches,
  // reading — so they continue where they left off instead of re-uploading.
  // Only when nothing is already chosen (that choice wins) and the saved run
  // belongs to this page's preset (variant + library).
  useEffect(() => {
    if (fileRef.current?.files?.[0]) return;
    const run = loadRun(variant, library);
    if (!run || !run.photoDataUrl) return;
    const image = new Image();
    image.onload = () => {
      const canvas = photoCanvas(image);
      // The saved landmark coordinates are in the saved canvas's pixels; use
      // them only when the restored canvas came back at the same size.
      const sameSize = canvas.width === image.naturalWidth && canvas.height === image.naturalHeight;
      const shot = { canvas, url: "" };
      sourceRef.current = image;
      pointsRef.current = sameSize ? run.points : null;
      setResult({
        matches: run.matches,
        reading: run.reading,
        photo: shot,
        geom: run.geom,
        symmetry: run.symmetry,
      });
      setPhase("done");
    };
    image.onerror = () => clearSavedRun();
    image.src = run.photoDataUrl;
    // Runs once on mount: the restore is a hand-back, not a live effect.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Hydration replay: the primary button is live from first paint, its onClick
  // only after React attaches. A click that landed before hydration is
  // recorded twice over: by the capture listener at the top of this file
  // (installed the moment this module loads), and — for a click that landed
  // even earlier, while the bundle was still downloading — by the browser's
  // own focus, which a mouse click leaves on the button. Keyboard focus is
  // marked :focus-visible, so plain tabbing through the page never starts a
  // run. The moment this component attaches, the run the visitor asked for
  // actually starts.
  const startRef = useRef(start);
  startRef.current = start;
  useEffect(() => {
    const w = window as typeof window & { __celebrityMatchGuard?: CelebrityMatchGuard };
    const guard = w.__celebrityMatchGuard;
    const pending = guard?.pendingStart ?? false;
    if (guard) {
      guard.hydrated = true;
      guard.pendingStart = false;
    }
    if (!pending) {
      const button = document.querySelector<HTMLElement>(
        '[data-capability="celebrity-match"] [data-tool-primary]',
      );
      const mouseclicked =
        button !== null && document.activeElement === button && !button.matches(":focus-visible");
      if (!mouseclicked) return;
    }
    startRef.current();
  }, []);

  // Warm the face pipeline, but only once the visitor actually uses the tool:
  // loading the ~8 MB of weights on page open (before any interaction) blew the
  // page-weight budget. The first real action — a photo chosen — kicks it
  // off: load the weights and compile the TF kernels on a tiny canvas (the
  // first real run otherwise spends seconds in shader compilation).
  const startWarmup = useCallback(() => {
    if (warmRef.current) return;
    warmRef.current = true;
    const token = createCancelToken();
    warmTokenRef.current = token;
    void (async () => {
      const faceapi = await loadFaceModel(() => {}, token);
      if (!faceapi || token.cancelled) return;
      const tiny = document.createElement("canvas");
      tiny.width = 64;
      tiny.height = 64;
      await faceapi
        .detectAllFaces(tiny, new faceapi.TinyFaceDetectorOptions({ inputSize: 128, scoreThreshold: 0.1 }))
        .withFaceLandmarks()
        .withFaceDescriptors();
      if (token.cancelled) return;
    })().catch(() => {});
  }, []);

  useEffect(
    () => () => {
      if (warmTokenRef.current) warmTokenRef.current.cancelled = true;
    },
    [],
  );

  const cancel = useCallback(() => {
    if (tokenRef.current) tokenRef.current.cancelled = true;
    setCancelled(true);
    setProgress({ fraction: 0, stage: "" });
    setReadouts({});
    setPhase(photo ? "ready" : "empty");
  }, [photo]);

  const reset = useCallback(() => {
    if (tokenRef.current) tokenRef.current.cancelled = true;
    pointsRef.current = null;
    setResult(null);
    setPhoto(null);
    setErrorCode(null);
    setReadouts({});
    setProgress({ fraction: 0, stage: "" });
    setFilter("all");
    setInitials("");
    setShareMsg("");
    setChallengeMsg("");
    setCancelled(false);
    // The visitor chose to start over: their saved run goes with it.
    clearSavedRun();
    setPhase("reset");
    if (fileRef.current) fileRef.current.value = "";
    window.setTimeout(() => setPhase("empty"), 700);
  }, []);

  // The result arrives below the action: bring it into view.
  useEffect(() => {
    if (phase !== "done" || !resultRef.current) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    resultRef.current.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
  }, [phase]);

  const download = useCallback(
    (story: boolean) => {
      if (!result) return;
      const canvas = document.createElement("canvas");
      canvas.width = 1080;
      canvas.height = story ? 1920 : 1080;
      const top = result.matches[0];
      drawResultCard(canvas, {
        photo: result.photo.canvas,
        topName: top.celeb.name,
        topScore: top.score,
        next: result.matches.slice(1, 7).map((m) => ({ name: m.celeb.name, score: m.score })),
        siteName,
        siteUrl: siteUrl || window.location.origin,
        story,
      });
      canvas.toBlob((blob) => {
        if (!blob) return;
        const a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = story ? "celebrity-twin-story.png" : "celebrity-twin-card.png";
        a.click();
        window.setTimeout(() => URL.revokeObjectURL(a.href), 4000);
        // The card left the page as a file — record the download as the
        // funnel's export step (the blob anchor never reaches a server,
        // so nothing else logs it).
        track("export", { format: story ? "story" : "card" });
      }, "image/png");
    },
    [result, siteName, siteUrl],
  );

  const share = useCallback(async () => {
    if (!result) return;
    const canvas = document.createElement("canvas");
    canvas.width = 1080;
    canvas.height = 1080;
    const top = result.matches[0];
    drawResultCard(canvas, {
      photo: result.photo.canvas,
      topName: top.celeb.name,
      topScore: top.score,
      next: result.matches.slice(1, 5).map((m) => ({ name: m.celeb.name, score: m.score })),
      siteName,
      siteUrl: siteUrl || window.location.origin,
    });
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
    if (!blob) return;
    const file = new File([blob], "celebrity-twin.png", { type: "image/png" });
    const nav = navigator as Navigator & { canShare?: (data: ShareData) => boolean };
    if (nav.canShare?.({ files: [file] })) {
      try {
        await nav.share({ files: [file], title: siteName, text: `${top.celeb.name}: ${Math.round(top.score)}%` });
        setShareMsg("");
      } catch {
        /* the visitor cancelled the share sheet */
      }
    } else {
      setShareMsg(t.shareUnsupported);
    }
  }, [result, siteName, siteUrl, t]);

  const copyChallenge = useCallback(async () => {
    if (!result) return;
    const top = result.matches[0];
    const who = initials.trim() || "A friend";
    const base = siteUrl || window.location.origin;
    const link = `${base}/?name=${encodeURIComponent(top.celeb.name)}&score=${Math.round(top.score)}&from=${encodeURIComponent(who.slice(0, 4))}`;
    try {
      await navigator.clipboard.writeText(link);
      setChallengeMsg(t.challengeCopied);
    } catch {
      setChallengeMsg(link);
    }
  }, [result, initials, siteUrl, t]);

  const stageLabel =
    progress.stage === "model"
      ? t.stageModel
      : progress.stage === "face"
        ? t.stageFace
        : progress.stage === "features"
          ? t.stageFeatures
          : t.stageRank;

  const top = result?.matches[0];
  const regionLabels: Record<MatchRow["regions"][number], string> = {
    faceRatio: t.regionFace,
    eyeSpacing: t.regionEyes,
    noseLength: t.regionNose,
    browTilt: t.regionBrows,
  };
  const regionNote = (m: MatchRow) => `${regionLabels[m.regions[0]]}, ${regionLabels[m.regions[1]]}`;
  // The free result is the contract's five ranked matches, never more: all
  // 12 are what the report holds (pricing contract). The gender filter
  // re-slices the full ranking, so "Women" still shows five rows, ranked
  // within the pool.
  const pool = (result?.matches ?? []).filter((m) =>
    (library === "actors" ? m.celeb.kind === "actor" : true) &&
    (filter === "all" ? true : filter === "women" ? m.celeb.gender === "f" : m.celeb.gender === "m"),
  );
  const visible = pool.slice(0, 5);
  const rankOf = (m: MatchRow) => pool.indexOf(m) + 1;
  // CC licence → its deed page ("CC BY-SA 4.0" → /licenses/by-sa/4.0/); anything
  // else falls back to the licence index so the link never dead-ends.
  const licenseDeed = (license: string): string => {
    const m = license.match(/^CC\s+([A-Z-]+)\s+([0-9.]+)$/);
    return m
      ? `https://creativecommons.org/licenses/${m[1].toLowerCase()}/${m[2]}/`
      : "https://creativecommons.org/licenses/";
  };

  const input = (
    <div className="ss-input-col">
      <div
        ref={dropRef}
        className={join("ss-drop", dragOver && "is-dragover", photo && "has-photo")}
        tabIndex={-1}
        onClick={() => fileRef.current?.click()}
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragOver(false);
          const file = e.dataTransfer.files?.[0];
          if (file) {
            beginFileRead(fileRef.current);
            acceptFile(file);
          }
        }}
      >
        {photo ? (
          <div className="ss-drop-view" role="img" aria-label={t.previewAria}>
            <canvas ref={previewRef} className="ss-drop-photo" aria-hidden="true" />
            {phase === "working" ? <span className="ss-drop-scan" aria-hidden="true" /> : null}
          </div>
        ) : (
          <span className="ss-drop-idle" aria-hidden="true">
            <svg viewBox="0 0 48 48" width="44" height="44" focusable="false">
              <rect x="6" y="10" width="36" height="28" rx="4" fill="none" stroke="currentColor" strokeWidth="2.4" />
              <circle cx="18" cy="21" r="4" fill="currentColor" />
              <path d="M10 34l9-8 6 5 7-7 6 6" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinejoin="round" />
            </svg>
          </span>
        )}
        <p className="ss-drop-title">{photo ? t.fileChosenOne : t.dropLabel}</p>
        {photo ? null : <p className="ss-drop-note">{t.dropHint}</p>}
        <button
          type="button"
          className="ss-secondary"
          onClick={(e) => {
            e.stopPropagation();
            fileRef.current?.click();
          }}
        >
          {photo ? t.chooseChange : t.choose}
        </button>
        {example ? (
          <button
            type="button"
            className="ss-secondary ss-example"
            onClick={(e) => {
              e.stopPropagation();
              void runExample();
            }}
          >
            {example.label}
          </button>
        ) : null}
        <input
          ref={fileRef}
          id="selfie"
          name="selfie"
          data-tool-input="selfie"
          aria-label={t.dropAria}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          className="ss-visually-hidden"
          onChange={(e) => {
            const el = e.currentTarget as ProbeFileInput;
            const file = el.files?.[0];
            if (!file) return;
            beginFileRead(el);
            acceptFile(file);
          }}
          onClick={(e) => {
            // Clearing on the picker-open click (not in onChange) lets a
            // visitor re-pick the same file later while the chosen file
            // stays in the input until a new one is read.
            e.currentTarget.value = "";
          }}
        />
      </div>

      {example ? (
        <p className="ss-example-credit">
          {"Example photo: "}
          <a href={example.credit.photoUrl} target="_blank" rel="noreferrer noopener">{example.credit.name}</a>
          {" · "}
          <a href={example.credit.licenseUrl} target="_blank" rel="noreferrer noopener">{example.credit.licenseName}</a>
        </p>
      ) : null}

      {cancelled ? (
        <p className="ss-cancelled" role="status">{t.statusCancelled}</p>
      ) : null}

      {phase === "working" ? (
        <div className="ss-progress">
          <div
            className="ss-progress-track"
            role="progressbar"
            aria-label={stageLabel}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(progress.fraction * 100)}
          >
            <div className="ss-progress-fill" style={{ width: `${Math.max(3, progress.fraction * 100)}%` }} />
          </div>
          <p className="ss-progress-stage" aria-live="polite">{stageLabel}</p>
          {progress.stage === "model" ? <p className="ss-progress-note">{t.stageModelNote}</p> : null}
          <ul className="ss-readouts">
            <li data-done={readouts.face ? "" : undefined}>{t.readingFaceFound}</li>
            <li data-done={readouts.embed ? "" : undefined}>{t.readingEmbedding}</li>
            <li data-done={readouts.ranked !== undefined ? "" : undefined}>
              {readouts.ranked !== undefined ? fill(t.readingRanked, { n: readouts.ranked }) : t.stageRank}
            </li>
          </ul>
          <button type="button" className="ss-secondary ss-cancel" onClick={cancel}>{t.cancel}</button>
        </div>
      ) : null}

      <PrimaryAction
        aria-busy={phase === "working" || undefined}
        aria-disabled={!photo && phase !== "working" ? true : undefined}
        data-tool-primary=""
        data-jtbd-action="run"
        onClick={start}
      >
        {phase === "working" ? t.primaryWorking : photo ? t.primaryReady : t.primaryNotReady}
      </PrimaryAction>
      {photo && phase !== "working" ? (
        <button type="button" className="ss-secondary ss-replace" onClick={reset}>{t.reset}</button>
      ) : null}
      {example && photo && phase !== "working" ? (
        <button
          type="button"
          className="ss-secondary ss-example"
          onClick={() => void runExample()}
        >
          {example.label}
        </button>
      ) : null}
    </div>
  );

  // The result body — the answer the visitor came for, rendered in the
  // tool's own column beside the input: the ranked matches (five free, the
  // contract's count) or the attractiveness reading, the downloads and the
  // filters. The face-analysis panel is not here: it is the report's
  // entitlement (pricing contract), sold by the card below the tool.
  const resultBody = (
    res: NonNullable<typeof result>,
    topRow: NonNullable<typeof top>,
  ) => (
    <>
      <div className="ss-result-head">
        <h3 className="ss-result-title">{t.resultsTitle}</h3>
        <p className="ss-result-disclaimer">{t.disclaimer}</p>
      </div>
      {fromExample && example ? (
        <p className="ss-example-note" role="status">{example.note}</p>
      ) : null}

      {variant === "attractiveness" ? (
        <div className="ss-reading" data-attractiveness="">
          <h4 className="ss-reading-title">{t.symmetryTitle}</h4>
          {res.symmetry !== null ? (
            <>
              <p className="ss-billing-num">
                <span className="ss-score-big">{Math.round(res.symmetry)}%</span>
                <span className="ss-score-label">{t.symmetryLabel}</span>
              </p>
              <div
                className="ss-score-bar"
                role="img"
                aria-label={`${t.symmetryLabel}: ${Math.round(res.symmetry)}%`}
              >
                <div
                  className="ss-score-fill"
                  style={{ width: `${Math.min(100, Math.max(2, res.symmetry))}%` }}
                />
              </div>
            </>
          ) : (
            <p className="ss-reading-note">{t.symmetryUnavailable}</p>
          )}
          <ul className="ss-reading-list">
            <li>
              <span className="ss-reading-key">{t.propFaceRatio}</span>
              <strong>{res.geom.faceRatio.toFixed(2)}</strong>
              <em>{t.propFaceRatioNote}</em>
            </li>
            <li>
              <span className="ss-reading-key">{t.propEyeSpacing}</span>
              <strong>{res.geom.eyeSpacing.toFixed(2)}</strong>
              <em>{t.propEyeSpacingNote}</em>
            </li>
            <li>
              <span className="ss-reading-key">{t.propNoseLength}</span>
              <strong>{res.geom.noseLength.toFixed(2)}</strong>
              <em>{t.propNoseLengthNote}</em>
            </li>
            <li>
              <span className="ss-reading-key">{t.propBrowTilt}</span>
              <strong>
                {res.geom.browTilt >= 0 ? "+" : ""}
                {((res.geom.browTilt * 180) / Math.PI).toFixed(1)}°
              </strong>
              <em>{t.propBrowTiltNote}</em>
            </li>
          </ul>
          <p className="ss-reading-note">{t.symmetryNote}</p>
          <p className="ss-reading-note">
            {t.matcherHandoff} <a href="/">{t.matcherHandoffCta}</a>
          </p>
        </div>
      ) : null}

      {variant !== "attractiveness" && topRow ? (
        <>
          <div className="ss-billing">
            <div className="ss-billing-photo">
              <canvas ref={billingRef} aria-hidden="true" />
            </div>
            <div className="ss-billing-score">
              <p className="ss-billing-rank" aria-hidden="true">#1</p>
              <p className="ss-billing-name">{topRow.celeb.name}</p>
              <p className="ss-billing-num">
                <span className="ss-score-big">{Math.round(topRow.score)}%</span>
                <span className="ss-score-label">{t.similarity}</span>
              </p>
              <div className="ss-score-bar" role="img" aria-label={`${t.similarity}: ${Math.round(topRow.score)}%`}>
                <div className="ss-score-fill" style={{ width: `${Math.min(100, Math.max(2, topRow.score))}%` }} />
              </div>
            </div>
          </div>

          <div className="ss-share">
            <button type="button" className="ss-action-btn" data-tool-download="square" onClick={() => download(false)}>{t.downloadSquare}</button>
            <button type="button" className="ss-action-btn" data-tool-download="story" onClick={() => download(true)}>{t.downloadStory}</button>
            <button type="button" className="ss-action-btn" onClick={() => void share()}>{t.share}</button>
            {shareMsg ? <p className="ss-share-note" role="status">{shareMsg}</p> : null}
          </div>

          <div className="ss-filters" role="group" aria-label={t.filterAria}>
            {(
              [
                ["all", t.filterAll],
                ["women", t.filterWomen],
                ["men", t.filterMen],
              ] as [Filter, string][]
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                className={join("ss-chip", filter === value && "is-active")}
                aria-pressed={filter === value}
                onClick={() => setFilter(value)}
              >
                {label}
              </button>
            ))}
          </div>

          {/* The ranked list (five free; the contract's count). */}
          <div className="ss-result-duo">
            <ol className="ss-matches">
            {visible.map((m) => (
              <li
                key={m.celeb.id}
                className={join("ss-match", rankOf(m) <= 3 && "is-top")}
                style={{ animationDelay: `${Math.min((rankOf(m) - 1) * 45, 500)}ms` }}
              >
                <span className="ss-medal" role="img" aria-label={fill(t.medalAria, { rank: rankOf(m) })}>{rankOf(m)}</span>
                <img
                  className="ss-match-avatar"
                  src={m.celeb.avatar}
                  alt={fill(t.avatarAlt, { name: m.celeb.name })}
                  width={44}
                  height={44}
                  loading="lazy"
                />
                <span className="ss-match-main">
                  <span className="ss-match-name">{m.celeb.name}</span>
                  <span className="ss-match-note">{t.closestOn} {regionNote(m)}</span>
                </span>
                <span className="ss-match-score">
                  <span className="ss-match-pct">{Math.round(m.score)}%</span>
                  <span className="ss-score-bar ss-score-bar-slim" aria-hidden="true">
                    <span className="ss-score-fill" style={{ width: `${Math.min(100, Math.max(2, m.score))}%` }} />
                  </span>
                </span>
                <a
                  className="ss-wiki"
                  href={m.celeb.wiki}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={fill(t.wikiAria, { name: m.celeb.name })}
                >
                  {t.wikiLabel}
                </a>
              </li>
            ))}
            </ol>
          </div>
        </>
      ) : null}
    </>
  );

  // The tool's right column: the error beside the photo that caused it, the
  // result beside the input that produced it, or the working state — so the
  // whole loop (input, action, answer, downloads, filters) sits on one
  // 1440×900 screen instead of stacking below the fold.
  const resultPane = (
    <div className="ss-rail">
      {phase === "error" && errorCode ? (
        <div className="ss-result" data-tool-output="" ref={resultRef}>
          <div className="ss-error" role="alert" data-error={errorCode}>
            <strong>{ERROR_TITLES[errorCode](t)}</strong>
            {ERROR_FIXES[errorCode](t)}
          </div>
        </div>
      ) : result && top ? (
        <div className="ss-result" data-tool-output="" ref={resultRef}>
          {resultBody(result, top)}
        </div>
      ) : (
        <>
          {phase === "working" || phase === "done" ? (
            <p className={join("ss-status", `is-${phase}`)} aria-live="polite">
              <strong>{phase === "working" ? t.statusWorking : t.statusDone}</strong>
            </p>
          ) : null}
          {rail}
        </>
      )}
    </div>
  );

  const frameState =
    phase === "working" ? "working" : phase === "done" ? "result" : phase === "error" ? "error" : "idle";

  return (
    <>
      <div
        className="ss-tool-surface"
        data-capability="celebrity-match"
        data-operation="match"
        data-state={frameState}
        data-error={phase === "error" && errorCode ? errorCode : undefined}
      >
      <ToolFrame
        label={t.toolLabel}
        state={frameState}
        error={errorCode ?? undefined}
        input={input}
        result={phase === "empty" ? null : resultPane}
        className="ss-tool-match"
      />
      </div>
      {result && top ? (
        <div className="ss-tool-below">
          {/* The result-moment offer for the Full Report: below the tool card,
              conversion wiring for the signed-out buyer (owner-reported bug:
              gating it hid the button from signed-in visitors). */}
          {variant !== "attractiveness" ? (
            <div className="ss-after-result">
              <ResultOfferCard runKey={result?.photo.url ?? ""} />
            </div>
          ) : null}

          {variant !== "attractiveness" ? (
          <p className="ss-credits">
            <strong>{t.creditsTitle}</strong> {t.creditsNote}
            {visible.map((m) => (
              <span className="ss-credit" key={m.celeb.id}>
                {" "}
                <a href={m.celeb.avatarSource} target="_blank" rel="noopener noreferrer">
                  {m.celeb.name} — {m.celeb.avatarCredit}
                </a>{" "}
                (
                <a href={licenseDeed(m.celeb.avatarLicense)} target="_blank" rel="noopener noreferrer">
                  {m.celeb.avatarLicense}
                </a>
                )
              </span>
            ))}
          </p>
          ) : null}

          <div className="ss-challenge">
            <h4 className="ss-challenge-title">{t.challengeIntro}</h4>
            <div className="ss-challenge-row">
              <label className="ss-field-label" htmlFor="twin-initials">{t.challengeInitials}</label>
              <input
                id="twin-initials"
                className="ss-input"
                type="text"
                maxLength={4}
                value={initials}
                onChange={(e) => setInitials(e.target.value.toUpperCase())}
              />
              <button type="button" className="ss-secondary" onClick={() => void copyChallenge()}>
                {challengeMsg || t.challengeCopy}
              </button>
            </div>
            <p className="ss-challenge-note">{challengeMsg && challengeMsg.startsWith("http") ? challengeMsg : null}</p>
          </div>
                  </div>
      ) : null}
      {visitor ? (
        <div className="ss-visitor" role="status">
          <p>{fill(t.challengeBeat, { name: visitor.name, score: visitor.score })}</p>
          <button type="button" className="ss-secondary" onClick={() => fileRef.current?.click()}>
            {t.challengeCta}
          </button>
        </div>
      ) : null}
    </>
  );
}
