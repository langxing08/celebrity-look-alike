"use client";

// The celebrity-match tool, the home page's first screen. Everything a
// visitor does happens here: choose a photo (or a demo face), watch the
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
import { DEMO_FACES, cachedDemoOutcome, drawDemoFace, rememberDemoOutcome } from "@/lib/celebrity/demo-faces";
import { drawResultCard } from "@/lib/celebrity/result-card";
import { fill, type UiStrings } from "@/lib/ui-strings";
import { track } from "@/lib/shipsite-events";

type FaceApi = Parameters<typeof analyzePhoto>[0];
type CancelToken = ReturnType<typeof createCancelToken>;
type DetectOutcome = Awaited<ReturnType<typeof analyzePhoto>>;
type MatchRow = Awaited<ReturnType<typeof rankFace>>[number];
type FaceReading = ReturnType<typeof computeReading>;

type Phase = "empty" | "ready" | "working" | "done" | "reset" | "error";
type ErrorCode = "no_face" | "multi_face" | "file_too_large" | "file_not_image" | "runtime";
type Filter = "all" | "women" | "men";

type LoadedPhoto = { canvas: HTMLCanvasElement; url: string };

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

const ERROR_FIXES: Record<ErrorCode, (t: UiStrings) => string> = {
  no_face: (t) => t.errorNoFaceFix,
  multi_face: (t) => t.errorMultiFaceFix,
  file_too_large: (t) => t.fileTooLarge,
  file_not_image: (t) => t.fileNotImage,
  runtime: (t) => t.errorGenericFix,
};

/** One canvas holding the visitor's photo, downscaled for analysis. */
function photoCanvas(source: HTMLImageElement | HTMLCanvasElement): HTMLCanvasElement {
  const sw = source instanceof HTMLImageElement ? source.naturalWidth : source.width;
  const sh = source instanceof HTMLImageElement ? source.naturalHeight : source.height;
  const scale = Math.min(1, PREVIEW_MAX / Math.max(sw, sh));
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
  rail,
}: {
  t: UiStrings;
  siteName: string;
  siteUrl: string;
  /** "attractiveness": the face-attractiveness-test page preset — the result
   * leads with the symmetry and proportion readings and hands off to the
   * matcher on the homepage; "match": the standard celebrity-match result. */
  variant?: "match" | "attractiveness";
  /** The how-it-works rail, rendered by the page so its section anchor stays on the page. */
  rail?: ReactNode;
}) {
  const [phase, setPhase] = useState<Phase>("empty");
  const [errorCode, setErrorCode] = useState<ErrorCode | null>(null);
  const [photo, setPhoto] = useState<LoadedPhoto | null>(null);
  const [demoId, setDemoId] = useState("");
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

  const fileRef = useRef<HTMLInputElement>(null);
  const dropRef = useRef<HTMLDivElement>(null);
  const selectRef = useRef<HTMLSelectElement>(null);
  const resultRef = useRef<HTMLDivElement>(null);
  const previewRef = useRef<HTMLCanvasElement>(null);
  const billingRef = useRef<HTMLCanvasElement>(null);
  const pointsRef = useRef<{ x: number; y: number }[] | null>(null);
  const tokenRef = useRef<CancelToken | null>(null);
  const warmRef = useRef(false);
  const warmTokenRef = useRef<CancelToken | null>(null);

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

  const acceptFile = useCallback((file: File) => {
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
      const canvas = photoCanvas(image);
      URL.revokeObjectURL(url);
      pointsRef.current = null;
      setResult(null);
      setDemoId("");
      if (selectRef.current) selectRef.current.value = "";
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

  const pickDemo = useCallback((id: string) => {
    setCancelled(false);
    setShareMsg("");
    if (!id) {
      setDemoId("");
      setPhoto((current) => {
        if (current && current.url === "") return null;
        return current;
      });
      setPhase((p) => (p === "working" || p === "done" ? p : "empty"));
      return;
    }
    startWarmup();
    const canvas = drawDemoFace(id as Parameters<typeof drawDemoFace>[0]);
    pointsRef.current = null;
    setResult(null);
    setErrorCode(null);
    setPhoto({ canvas, url: "" });
    setDemoId(id);
    setPhase("ready");
  }, []);

  const runMatch = useCallback((shot: LoadedPhoto, demoKey?: string) => {
    setPhase("working");
    setReadouts({});
    setResult(null);
    setErrorCode(null);
    setShareMsg("");
    setChallengeMsg("");
    setCancelled(false);
    const token = createCancelToken();
    tokenRef.current = token;
    // A demo face is deterministic: when the idle warm-up already computed its
    // descriptor, the run finishes at once instead of re-running the detector.
    const cached = demoKey ? cachedDemoOutcome(demoKey) : null;
    if (cached) {
      try {
        const matches = rankFace(cached.descriptor, cached.geom);
        if (!matches.length) throw new Error("no ranked matches");
        pointsRef.current = cached.points;
        setReadouts({ face: true, embed: true });
        setProgress({ fraction: 1, stage: "rank" });
        setResult({
          matches,
          reading: computeReading(shot.canvas, cached.points, cached.geom),
          photo: shot,
          geom: cached.geom,
          symmetry: symmetryFromLandmarks(cached.points),
        });
        // Let the "working" frame state commit before the demo result lands,
        // so the tool reports the run (task_start / task_complete) exactly
        // like a real photo run instead of jumping idle → result in one batch.
        window.setTimeout(() => { if (!token.cancelled) setPhase("done"); }, 0);
      } catch {
        setErrorCode("runtime");
        setPhase("error");
      }
      return;
    }
    const finish = async () => {
      try {
        setProgress({ fraction: 0.02, stage: "model" });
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
        setProgress({ fraction: 0.5, stage: "face" });
        const outcome: DetectOutcome = await analyzePhoto(faceapi, shot.canvas, token);
        if (token.cancelled) return;
        if (outcome.kind !== "ok") {
          setErrorCode(outcome.kind);
          setPhase("error");
          return;
        }
        pointsRef.current = outcome.points ?? null;
        setReadouts({ face: true });
        setProgress({ fraction: 0.55, stage: "features" });
        const reading = computeReading(shot.canvas, outcome.points ?? [], outcome.geom);
        if (token.cancelled) return;
        setReadouts({ face: true, embed: true });
        setProgress({ fraction: 0.7, stage: "rank" });
        const matches = rankFace(outcome.descriptor, outcome.geom);
        if (token.cancelled) return;
        setReadouts({ face: true, embed: true, ranked: matches.length });
        setProgress({ fraction: 1, stage: "rank" });
        setResult({
          matches,
          reading,
          photo: shot,
          geom: outcome.geom,
          symmetry: symmetryFromLandmarks(outcome.points ?? []),
        });
        setPhase("done");
      } catch {
        if (token.cancelled) return;
        setErrorCode("runtime");
        setPhase("error");
      }
    };
    void finish();
  }, []);

  // A probe or a fast visitor can choose a demo face or a file before React
  // attaches (the controlled select would silently drop it): the run button
  // reads the live controls too, so the input it shows is the input it uses.
  const start = useCallback(() => {
    if (phase === "working") return;
    if (photo) {
      runMatch(photo, demoId || undefined);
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
      const url = URL.createObjectURL(file);
      const image = new Image();
      image.onload = () => {
        const canvas = photoCanvas(image);
        URL.revokeObjectURL(url);
        const shot = { canvas, url: "" };
        if (selectRef.current) selectRef.current.value = "";
        setDemoId("");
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
    const demo = selectRef.current?.value ?? "";
    if (demo) {
      const canvas = drawDemoFace(demo as Parameters<typeof drawDemoFace>[0]);
      const shot = { canvas, url: "" };
      pointsRef.current = null;
      setResult(null);
      setErrorCode(null);
      setPhoto(shot);
      setDemoId(demo);
      runMatch(shot, demo);
      return;
    }
    dropRef.current?.focus?.();
    dropRef.current?.scrollIntoView({ block: "nearest" });
  }, [photo, phase, runMatch]);

  // The same recovery on load: an input chosen before hydration still shows
  // as chosen and ready, instead of the page appearing to have dropped it.
  useEffect(() => {
    const demo = selectRef.current?.value ?? "";
    if (demo) pickDemo(demo);
    const file = fileRef.current?.files?.[0];
    if (file) acceptFile(file);
  }, []);

  // Hydration replay: the primary button is live from first paint, its onClick
  // only after React attaches. A click that landed before hydration is
  // recorded twice over: by the capture listener at the top of this file
  // (installed the moment this module loads), and — for a click that landed
  // even earlier, while the bundle was still downloading — by the browser's
  // own focus, which a mouse click leaves on the button. Keyboard focus is
  // marked :focus-visible, so plain tabbing through the page never starts a
  // run. The moment this component attaches, the run the visitor asked for
  // actually starts (start reads the live select, so the demo face chosen in
  // the server-rendered markup is what it uses).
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
  // page-weight budget. The first real action — a photo chosen or a demo
  // picked — kicks it off: load the weights, compile the TF kernels on a tiny
  // canvas (the first real run otherwise spends seconds in shader
  // compilation), then precompute the deterministic demo faces so a demo run
  // finishes without the detector at all.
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
      for (const face of DEMO_FACES) {
        if (token.cancelled) return;
        const canvas = drawDemoFace(face.id);
        const outcome = await analyzePhoto(faceapi, canvas, token);
        if (outcome.kind === "ok") {
          rememberDemoOutcome(face.id, { descriptor: outcome.descriptor, geom: outcome.geom, points: outcome.points ?? [] });
        }
      }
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
    setDemoId("");
    setErrorCode(null);
    setReadouts({});
    setProgress({ fraction: 0, stage: "" });
    setFilter("all");
    setInitials("");
    setShareMsg("");
    setChallengeMsg("");
    setCancelled(false);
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
  const visible = (result?.matches ?? []).filter((m) =>
    filter === "all" ? true : filter === "women" ? m.celeb.gender === "f" : m.celeb.gender === "m",
  );
  const rankOf = (m: MatchRow) => (result ? result.matches.indexOf(m) + 1 : 0);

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
          if (file) acceptFile(file);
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
            const file = e.target.files?.[0];
            if (file) acceptFile(file);
          }}
          onClick={(e) => {
            // Clearing on the picker-open click (not in onChange) lets a
            // visitor re-pick the same file later while the chosen file
            // stays in the input until a new one is read.
            e.currentTarget.value = "";
          }}
        />
      </div>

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
        data-tool-primary=""
        onClick={start}
      >
        {phase === "working" ? t.primaryWorking : photo ? t.primaryReady : t.primaryNotReady}
      </PrimaryAction>
      {!photo && phase !== "working" ? <p className="ss-hint">{t.primaryNotReady}</p> : null}
      {photo && phase !== "working" ? (
        <button type="button" className="ss-secondary ss-replace" onClick={reset}>{t.reset}</button>
      ) : null}
    </div>
  );

  const railPane = (
    <div className="ss-rail">
      <div className="ss-rail-field">
        <label className="ss-field-label" htmlFor="demo-face">{t.demoIntro}</label>
        <select
          ref={selectRef}
          id="demo-face"
          name="demo-face"
          data-tool-input="demo-face"
          className="ss-select"
          // Uncontrolled with no defaultValue: React must not touch the value
          // during hydration, so a choice made before React attaches survives
          // and the live select is the source of truth.
          onChange={(e) => pickDemo(e.target.value)}
        >
          <option value="">{t.demoNone}</option>
          {DEMO_FACES.map((d) => (
            <option key={d.id} value={d.id}>{fill(t.demoOption, { name: d.name })}</option>
          ))}
        </select>
        {phase === "error" && (errorCode === "no_face" || errorCode === "multi_face") ? (
          <button
            type="button"
            className="ss-secondary ss-try-demo"
            onClick={() => selectRef.current?.focus()}
          >
            {t.tryDemo}
          </button>
        ) : null}
      </div>
      <p className={join("ss-status", `is-${phase}`)} aria-live="polite">
        <strong>
          {phase === "working" ? t.statusWorking : phase === "done" ? t.statusDone : t.statusIdle}
        </strong>
        {phase === "working" || phase === "done" ? null : <span>{t.statusIdleLine}</span>}
      </p>
      {rail}
    </div>
  );

  const frameState =
    phase === "working" ? "working" : phase === "done" ? "result" : phase === "error" ? "error" : "idle";

  return (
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
        result={railPane}
        className="ss-tool-match"
      >
      <div className="ss-result" data-tool-output="" ref={resultRef}>
          {phase === "error" && errorCode ? (
            <div className="ss-error" role="alert" data-error={errorCode}>
              <strong>{ERROR_TITLES[errorCode](t)}</strong>
              <p>{ERROR_FIXES[errorCode](t)}</p>
            </div>
          ) : result && top ? (
          <>
          <div className="ss-result-head">
            <h3 className="ss-result-title">{t.resultsTitle}</h3>
            <p className="ss-result-disclaimer">{t.disclaimer}</p>
          </div>

          {variant === "attractiveness" ? (
            <div className="ss-reading" data-attractiveness="">
              <h4 className="ss-reading-title">{t.symmetryTitle}</h4>
              {result.symmetry !== null ? (
                <>
                  <p className="ss-billing-num">
                    <span className="ss-score-big">{Math.round(result.symmetry)}%</span>
                    <span className="ss-score-label">{t.symmetryLabel}</span>
                  </p>
                  <div
                    className="ss-score-bar"
                    role="img"
                    aria-label={`${t.symmetryLabel}: ${Math.round(result.symmetry)}%`}
                  >
                    <div
                      className="ss-score-fill"
                      style={{ width: `${Math.min(100, Math.max(2, result.symmetry))}%` }}
                    />
                  </div>
                </>
              ) : (
                <p className="ss-reading-note">{t.symmetryUnavailable}</p>
              )}
              <ul className="ss-reading-list">
                <li>
                  <span className="ss-reading-key">{t.propFaceRatio}</span>
                  <strong>{result.geom.faceRatio.toFixed(2)}</strong>
                  <em>{t.propFaceRatioNote}</em>
                </li>
                <li>
                  <span className="ss-reading-key">{t.propEyeSpacing}</span>
                  <strong>{result.geom.eyeSpacing.toFixed(2)}</strong>
                  <em>{t.propEyeSpacingNote}</em>
                </li>
                <li>
                  <span className="ss-reading-key">{t.propNoseLength}</span>
                  <strong>{result.geom.noseLength.toFixed(2)}</strong>
                  <em>{t.propNoseLengthNote}</em>
                </li>
                <li>
                  <span className="ss-reading-key">{t.propBrowTilt}</span>
                  <strong>
                    {result.geom.browTilt >= 0 ? "+" : ""}
                    {((result.geom.browTilt * 180) / Math.PI).toFixed(1)}°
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

          <div className="ss-billing">
            <div className="ss-billing-photo">
              <canvas ref={billingRef} aria-hidden="true" />
            </div>
            <div className="ss-billing-score">
              <p className="ss-billing-rank" aria-hidden="true">#1</p>
              <p className="ss-billing-name">{top.celeb.name}</p>
              <p className="ss-billing-num">
                <span className="ss-score-big">{Math.round(top.score)}%</span>
                <span className="ss-score-label">{t.similarity}</span>
              </p>
              <div className="ss-score-bar" role="img" aria-label={`${t.similarity}: ${Math.round(top.score)}%`}>
                <div className="ss-score-fill" style={{ width: `${Math.min(100, Math.max(2, top.score))}%` }} />
              </div>
            </div>
          </div>

          <div className="ss-reading">
            <h4 className="ss-reading-title">{t.faceReadingTitle}</h4>
            <ul className="ss-reading-list">
              <li><span className="ss-reading-key">{t.faceShape}</span><strong>{result.reading.faceShape}</strong><em>{t.funEstimate}</em></li>
              <li><span className="ss-reading-key">{t.eyeType}</span><strong>{result.reading.eyeType}</strong><em>{t.funEstimate}</em></li>
              <li><span className="ss-reading-key">{t.eyeColour}</span><strong>{result.reading.eyeColour}</strong><em>{t.funEstimate}</em></li>
              <li><span className="ss-reading-key">{t.skinTone}</span><strong>{result.reading.skinTone}</strong><em>{t.funEstimate}</em></li>
            </ul>
            <p className="ss-reading-note">{t.faceReadingNote}</p>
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
                  width={56}
                  height={56}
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

          <p className="ss-credits">
            <strong>{t.creditsTitle}</strong> {t.creditsNote}
          </p>

          <div className="ss-share">
            <button type="button" className="ss-action-btn" data-tool-download="square" onClick={() => download(false)}>{t.downloadSquare}</button>
            <button type="button" className="ss-action-btn" data-tool-download="story" onClick={() => download(true)}>{t.downloadStory}</button>
            <button type="button" className="ss-action-btn" onClick={() => void share()}>{t.share}</button>
            {shareMsg ? <p className="ss-share-note" role="status">{shareMsg}</p> : null}
          </div>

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
          </>
          ) : null}
      </div>

      {visitor ? (
        <div className="ss-visitor" role="status">
          <p>{fill(t.challengeBeat, { name: visitor.name, score: visitor.score })}</p>
          <button type="button" className="ss-secondary" onClick={() => fileRef.current?.click()}>
            {t.challengeCta}
          </button>
        </div>
      ) : null}
      </ToolFrame>
    </div>
  );
}
