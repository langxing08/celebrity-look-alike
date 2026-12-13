"use client";

// The example-result figure for the variant page: one result card drawn by
// the site's own pipeline from a deterministic demo face (Ava) and its
// precomputed detection outcome — the same drawResultCard a visitor's real
// run uses. Nothing here touches the network; nothing is uploaded.

import { useEffect, useRef } from "react";

import { cachedDemoOutcome, drawDemoFace } from "@/lib/celebrity/demo-faces";
import { rankFace } from "@/lib/celebrity/engine";
import { drawResultCard } from "@/lib/celebrity/result-card";

export default function ExampleResultCard({ siteName, siteUrl }: { siteName: string; siteUrl: string }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const outcome = cachedDemoOutcome("ava");
    if (!outcome) return;
    const matches = rankFace(outcome.descriptor, outcome.geom);
    const top = matches[0];
    if (!top) return;
    canvas.width = 1080;
    canvas.height = 1080;
    drawResultCard(canvas, {
      photo: drawDemoFace("ava"),
      topName: top.celeb.name,
      topScore: top.score,
      next: matches.slice(1, 5).map((m) => ({ name: m.celeb.name, score: m.score })),
      siteName,
      siteUrl,
    });
  }, [siteName, siteUrl]);

  return (
    <figure className="ss-example-figure">
      <canvas
        ref={ref}
        width={1080}
        height={1080}
        role="img"
        aria-label="Example result card, drawn from a demo photo by the site's own matching pipeline"
      />
    </figure>
  );
}
