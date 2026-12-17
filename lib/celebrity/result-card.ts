// The shareable result card, drawn by the site's own pipeline: the same code
// turns a real run's data into the on-page sample figure, the 1080×1080
// download and the 9:16 story download. Nothing here touches the network; the
// card carries the visitor's photo only on their own canvas, in their own tab.

export type ResultCardData = {
  /** The visitor's own photo, already drawn on a canvas (or null for none). */
  photo: HTMLCanvasElement | null;
  topName: string;
  topScore: number;
  /** The runners-up, already ranked, at most four shown. */
  next: { name: string; score: number }[];
  siteName: string;
  siteUrl: string;
  /** Story mode: 1080×1920 instead of 1080×1080. */
  story?: boolean;
};

const INK = "#F6ECE4";
const DIM = "#C9B4AC";
const GOLD = "#E8B44B";
const VELVET = "#1C0D13";
const PANEL = "#2B161D";

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function clippedPhoto(ctx: CanvasRenderingContext2D, photo: HTMLCanvasElement | null, x: number, y: number, size: number): void {
  ctx.save();
  roundRect(ctx, x, y, size, size, 28);
  ctx.clip();
  ctx.fillStyle = PANEL;
  ctx.fillRect(x, y, size, size);
  if (photo && photo.width > 0) {
    const side = Math.min(photo.width, photo.height);
    const sx = (photo.width - side) / 2;
    const sy = (photo.height - side) / 2;
    ctx.drawImage(photo, sx, sy, side, side, x, y, size, size);
  }
  ctx.restore();
  ctx.strokeStyle = "rgba(232, 180, 75, 0.55)";
  ctx.lineWidth = 4;
  roundRect(ctx, x, y, size, size, 28);
  ctx.stroke();
}

function scoreBar(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, score: number): void {
  ctx.fillStyle = "rgba(201, 180, 172, 0.25)";
  roundRect(ctx, x, y, w, 10, 5);
  ctx.fill();
  ctx.fillStyle = GOLD;
  roundRect(ctx, x, y, Math.max(10, (w * Math.min(100, Math.max(0, score))) / 100), 10, 5);
  ctx.fill();
}

/** Draws one result card onto `canvas` (sized by the caller: 1080×1080 or 1080×1920). */
export function drawResultCard(canvas: HTMLCanvasElement, data: ResultCardData): void {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const W = canvas.width;
  const H = canvas.height;
  const story = H > W;
  const display = `"Bodoni Moda", Georgia, "Times New Roman", serif`;
  const text = `Familjen Grotesk, Arial, sans-serif`;

  ctx.fillStyle = VELVET;
  ctx.fillRect(0, 0, W, H);

  // A quiet top rule of gold, the card's one flourish.
  ctx.fillStyle = GOLD;
  ctx.fillRect(0, 0, W, 10);

  ctx.fillStyle = INK;
  ctx.font = `600 ${story ? 72 : 60}px ${text}`;
  ctx.textBaseline = "alphabetic";
  ctx.fillText("MY CELEBRITY TWIN", 64, story ? 150 : 132);

  const bodyTop = story ? 200 : 180;
  const photoSize = story ? 560 : 400;
  clippedPhoto(ctx, data.photo, 64, bodyTop, photoSize);

  const rightX = 64 + photoSize + 56;
  const rightW = W - rightX - 64;
  let y = bodyTop + (story ? 96 : 72);

  ctx.fillStyle = DIM;
  ctx.font = `600 ${story ? 34 : 28}px ${text}`;
  ctx.fillText("#1", rightX, y);
  y += story ? 86 : 68;

  ctx.fillStyle = INK;
  ctx.font = `${story ? 84 : 64}px ${display}`;
  ctx.fillText(data.topName, rightX, y);
  y += story ? 96 : 76;

  ctx.fillStyle = GOLD;
  ctx.font = `${story ? 150 : 110}px ${display}`;
  const scoreText = `${Math.round(data.topScore)}%`;
  ctx.fillText(scoreText, rightX, y);
  const scoreW = ctx.measureText(scoreText).width;
  ctx.fillStyle = DIM;
  ctx.font = `600 ${story ? 34 : 26}px ${text}`;
  ctx.fillText("SIMILARITY", rightX + scoreW + 24, y);
  y += story ? 64 : 48;
  scoreBar(ctx, rightX, y, rightW, data.topScore);

  // The runners-up, as a ranked credit list.
  let listY = bodyTop + photoSize + (story ? 90 : 70);
  ctx.fillStyle = DIM;
  ctx.font = `600 ${story ? 32 : 26}px ${text}`;
  ctx.fillText("ALSO IN YOUR TOP MATCHES", 64, listY);
  listY += story ? 64 : 52;
  ctx.font = `${story ? 44 : 36}px ${text}`;
  for (const row of data.next.slice(0, story ? 6 : 4)) {
    ctx.fillStyle = GOLD;
    ctx.fillText(`${row.score}%`, 64, listY);
    ctx.fillStyle = INK;
    ctx.fillText(row.name, 64 + 130, listY);
    listY += story ? 72 : 58;
  }

  // Footer: where the card was made.
  const footY = H - (story ? 110 : 72);
  ctx.fillStyle = "rgba(201, 180, 172, 0.5)";
  ctx.fillRect(64, footY - 48, W - 128, 2);
  ctx.fillStyle = DIM;
  ctx.font = `600 ${story ? 32 : 26}px ${text}`;
  ctx.fillText(data.siteName, 64, footY);
  ctx.font = `${story ? 30 : 24}px ${text}`;
  ctx.fillText(data.siteUrl.replace(/^https?:\/\//, ""), 64, footY + (story ? 44 : 34));
  ctx.textAlign = "right";
  ctx.fillStyle = GOLD;
  ctx.font = `600 ${story ? 30 : 24}px ${text}`;
  ctx.fillText("Runs in your browser — no uploads", W - 64, footY);
  ctx.textAlign = "left";
}
