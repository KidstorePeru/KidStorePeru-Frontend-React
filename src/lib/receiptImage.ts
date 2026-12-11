import { VBUCK_ICON } from "./assets";

/** One gift on the receipt. */
export interface ReceiptItem {
  name: string;
  price: number;
  image: string;
  /** The account that sent it. */
  sender: string;
}

/** What the customer gets as proof: every item sent to them in one order. */
export interface Receipt {
  receiverName: string;
  sentAt: string;
  items: ReceiptItem[];
}

export interface ReceiptMeta {
  id: string;
  date: string;
  time: string;
  shortDate: string;
  accent: string;
  total: number;
  /** The accounts that sent the gifts, each once, in order of appearance. */
  senders: string[];
}

export function receiptMeta(r: Receipt): ReceiptMeta {
  const sent = new Date(r.sentAt);
  const date = sent.toLocaleDateString("es-PE", { weekday: "long", day: "2-digit", month: "long", year: "numeric" });
  const total = r.items.reduce((s, i) => s + (i.price || 0), 0);
  return {
    id: `KS-${sent.getTime().toString(36).toUpperCase().slice(-8)}`,
    date: date.charAt(0).toUpperCase() + date.slice(1),
    time: sent.toLocaleTimeString("es-PE", { hour: "2-digit", minute: "2-digit", second: "2-digit" }),
    shortDate: sent.toLocaleDateString("es-PE"),
    accent: total >= 2000 ? "#f59e0b" : total >= 1000 ? "#a78bfa" : "#22c55e",
    total,
    senders: [...new Set(r.items.map(i => i.sender).filter(Boolean))],
  };
}

// ---------------------------------------------------------------------------
// The picture
//
// The customer used to get two images: this receipt and a capture of the
// "¡REGALO ENVIADO!" screen of the game. Now it is one: the top of the receipt
// repeats that game screen (same blue band, same wording, the sending account in
// the corner) and the rest keeps the details the capture never had.
// ---------------------------------------------------------------------------

const FONT_UI = "Manrope, system-ui, sans-serif";
const FONT_HEAD = "ReadexPro, Manrope, system-ui, sans-serif";
/** The banner letters: Manrope's capital I is a plain bar, like the game's (ReadexPro's has serifs). */
const FONT_BANNER = "Manrope, system-ui, sans-serif";

const W = 400; // logical width; the picture is drawn at 3x so it stays sharp
const SCALE = 3;

/** Colours measured on a real capture of the game screen. */
const GAME = {
  dark: "#000a24",
  glow: "#03284d",
  bandEdge: "#03103e",
  bandMid: "#012f94",
  stripe: "#0032ac",
  badge: "#0055ff",
  light: "#7fd4ff",
};

/** The game letters are slanted and narrower than the fonts of this project. */
const SLANT = 0.2;
const SQUEEZE = 0.93;
/** Extra room between words: squeezed letters would leave the spaces too narrow. */
const WORD_GAP = 1.5;

const TOP_BAR_H = 44;
const BAND_TILT = 3;
const OVERHANG = 16; // how far the ID badge hangs under the band
const ART = 180;
const PAD = 16;
const GRID_GAP = 10;

/** Grid layout for orders of 2+ items. */
const gridColumns = (n: number) => (n <= 4 ? 2 : 3);

function loadImg(src: string): Promise<HTMLImageElement> {
  return new Promise((res, rej) => {
    const img = new Image(); img.crossOrigin = "anonymous";
    img.onload = () => res(img); img.onerror = rej; img.src = src;
  });
}

/** The canvas draws with whatever font is ready, so wait for the ones used here. */
async function ensureFonts() {
  if (!document.fonts) return;
  await Promise.allSettled([
    document.fonts.load("400 12px Manrope"),
    document.fonts.load("700 12px Manrope"),
    document.fonts.load("700 12px ReadexPro"),
  ]);
}

/** Draws img inside the square (x, y, size) keeping its proportions. */
function drawContained(ctx: CanvasRenderingContext2D, img: HTMLImageElement, x: number, y: number, size: number) {
  const r = Math.min(size / img.width, size / img.height);
  const w = img.width * r, h = img.height * r;
  ctx.drawImage(img, x + (size - w) / 2, y + (size - h) / 2, w, h);
}

/** Stands in for an item picture that could not be loaded. */
function drawGiftPlaceholder(ctx: CanvasRenderingContext2D, cx: number, cy: number, size: number) {
  ctx.save();
  ctx.font = `${size}px serif`; ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.fillStyle = "#fff"; ctx.fillText("🎁", cx, cy);
  ctx.restore();
}

function ellipsize(ctx: CanvasRenderingContext2D, text: string, max: number): string {
  if (ctx.measureText(text).width <= max) return text;
  let t = text;
  while (t.length > 1 && ctx.measureText(t + "…").width > max) t = t.slice(0, -1);
  return t + "…";
}

interface Word { t: string; c: string }

/** Width a word will take once drawn (slanted letters are also narrower). */
const wordWidth = (ctx: CanvasRenderingContext2D, t: string) => ctx.measureText(t).width * SQUEEZE;
const spaceWidth = (ctx: CanvasRenderingContext2D) => wordWidth(ctx, " ") + WORD_GAP;
const lineWidth = (ctx: CanvasRenderingContext2D, words: Word[]) =>
  words.reduce((s, w) => s + wordWidth(ctx, w.t), 0) + spaceWidth(ctx) * (words.length - 1);

function breakLines(ctx: CanvasRenderingContext2D, words: Word[], maxW: number): Word[][] {
  const space = spaceWidth(ctx);
  const lines: Word[][] = [[]];
  let w = 0;
  for (const word of words) {
    const ww = wordWidth(ctx, word.t);
    if (lines[lines.length - 1].length && w + space + ww > maxW) { lines.push([]); w = 0; }
    const line = lines[lines.length - 1];
    w += (line.length ? space : 0) + ww;
    line.push(word);
  }
  return lines;
}

/** One line of slanted, heavy capitals centred on the picture; each word keeps its colour. */
function drawSlanted(ctx: CanvasRenderingContext2D, words: Word[], baseline: number, capHeight: number, thickness: number) {
  const space = spaceWidth(ctx);
  const total = lineWidth(ctx, words);
  // the slant pushes the top of the letters to the right: pull the line back by half of it
  let x = (W - total) / 2 - (SLANT * capHeight) / 2;
  ctx.save();
  ctx.textAlign = "left"; ctx.textBaseline = "alphabetic"; ctx.lineJoin = "round";
  for (const word of words) {
    ctx.save();
    ctx.transform(SQUEEZE, 0, -SLANT, 1, x, baseline);
    ctx.fillStyle = word.c; ctx.strokeStyle = word.c; ctx.lineWidth = thickness;
    if (thickness > 0) ctx.strokeText(word.t, 0, 0);
    ctx.fillText(word.t, 0, 0);
    ctx.restore();
    x += wordWidth(ctx, word.t) + space;
  }
  ctx.restore();
}

function drawMonitor(ctx: CanvasRenderingContext2D, x: number, y: number) {
  ctx.save();
  ctx.strokeStyle = "#fff"; ctx.lineWidth = 1.3; ctx.lineCap = "round"; ctx.lineJoin = "round";
  ctx.beginPath(); ctx.roundRect(x, y, 13, 8.5, 1.6); ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(x + 6.5, y + 8.5); ctx.lineTo(x + 6.5, y + 11);
  ctx.moveTo(x + 3.8, y + 11); ctx.lineTo(x + 9.2, y + 11);
  ctx.stroke();
  ctx.restore();
}

/** Everything about the top of the picture that depends on the text, worked out before drawing. */
interface Screen {
  title: Word[];
  titleSize: number;
  titleCap: number;
  subtitle: Word[][];
  bandTop: number;
  bandBottom: number;
}

const SUB_SIZE = 12.5;
const SUB_LINE = 16;

function measureScreen(ctx: CanvasRenderingContext2D, r: Receipt): Screen {
  const n = r.items.length;
  const title: Word[] = (n === 1 ? "¡REGALO ENVIADO!" : "¡REGALOS ENVIADOS!").split(" ").map(t => ({ t, c: "#ffffff" }));

  // as large as the picture allows, up to the size of the game
  let titleSize = 36;
  ctx.font = `700 ${titleSize}px ${FONT_BANNER}`;
  while (titleSize > 20 && lineWidth(ctx, title) > W - 36) {
    titleSize -= 1;
    ctx.font = `700 ${titleSize}px ${FONT_BANNER}`;
  }

  const name = r.receiverName.toLocaleUpperCase("es");
  const shown = name.length > 24 ? name.slice(0, 23) + "…" : name;
  const intro = n === 1 ? "¡LE HAS MANDADO UN REGALO A" : `¡LE HAS MANDADO ${n} REGALOS A`;
  const words: Word[] = [
    ...intro.split(" ").map(t => ({ t, c: GAME.light })),
    ...shown.split(/\s+/).filter(Boolean).map(t => ({ t, c: "#ffffff" })),
    { t: "CON", c: GAME.light }, { t: "ÉXITO!", c: GAME.light },
  ];
  ctx.font = `700 ${SUB_SIZE}px ${FONT_BANNER}`;
  const subtitle = breakLines(ctx, words, W - 44);

  const titleCap = titleSize * 0.7;
  const bandTop = TOP_BAR_H;
  const bandBottom = bandTop + 22 + titleCap + 20 + (subtitle.length - 1) * SUB_LINE + 20;
  return { title, titleSize, titleCap, subtitle, bandTop, bandBottom };
}

function drawScreen(ctx: CanvasRenderingContext2D, m: ReceiptMeta, s: Screen) {
  const { bandTop: top, bandBottom: bottom } = s;

  // the blurred lobby behind the banner
  ctx.fillStyle = GAME.dark; ctx.fillRect(0, 0, W, bottom);
  const glow = ctx.createRadialGradient(W * 0.45, top + 40, 0, W * 0.45, top + 40, W * 0.95);
  glow.addColorStop(0, GAME.glow); glow.addColorStop(1, "rgba(3,40,77,0)");
  ctx.fillStyle = glow; ctx.fillRect(0, 0, W, bottom);

  // the band: navy at the sides, royal blue in the middle, its top edge slightly tilted
  const band = ctx.createLinearGradient(0, 0, W, 0);
  band.addColorStop(0, GAME.bandEdge); band.addColorStop(0.17, "#031c5b"); band.addColorStop(0.33, "#012b87");
  band.addColorStop(0.5, GAME.bandMid);
  band.addColorStop(0.67, "#012b87"); band.addColorStop(0.83, "#031c5b"); band.addColorStop(1, GAME.bandEdge);
  ctx.fillStyle = band;
  ctx.beginPath(); ctx.moveTo(0, top + BAND_TILT); ctx.lineTo(W, top); ctx.lineTo(W, bottom); ctx.lineTo(0, bottom); ctx.closePath(); ctx.fill();
  // the lighter wedge along the bottom edge
  ctx.fillStyle = GAME.stripe;
  ctx.beginPath(); ctx.moveTo(0, bottom - 3); ctx.lineTo(W, bottom - 5.5); ctx.lineTo(W, bottom); ctx.lineTo(0, bottom); ctx.closePath(); ctx.fill();

  // top bar: the shop on the left, the account that sent the gift on the right (as in the game)
  ctx.textBaseline = "middle"; ctx.textAlign = "left";
  ctx.font = "13px serif"; ctx.fillStyle = "#fff"; ctx.fillText("🎁", PAD, TOP_BAR_H / 2 + 1);
  ctx.font = `700 12px ${FONT_UI}`; ctx.fillStyle = "rgba(255,255,255,0.92)";
  ctx.fillText("KidStore Peru", PAD + 22, TOP_BAR_H / 2 + 1);
  const sender = m.senders.length > 1 ? `${m.senders[0]} +${m.senders.length - 1}` : m.senders[0] || "";
  if (sender) {
    ctx.textAlign = "right"; ctx.font = `700 12px ${FONT_UI}`; ctx.fillStyle = "#fff";
    ctx.fillText(ellipsize(ctx, sender, 170), W - PAD - 20, TOP_BAR_H / 2 + 1);
    drawMonitor(ctx, W - PAD - 13, TOP_BAR_H / 2 - 5);
  }

  // headline and sentence
  ctx.font = `700 ${s.titleSize}px ${FONT_BANNER}`;
  const titleBase = top + 22 + s.titleCap;
  drawSlanted(ctx, s.title, titleBase, s.titleCap, 1.3);
  ctx.font = `700 ${SUB_SIZE}px ${FONT_BANNER}`;
  s.subtitle.forEach((line, i) => drawSlanted(ctx, line, titleBase + 22 + i * SUB_LINE, SUB_SIZE * 0.7, 0.35));

  // the order number, where the game has its button
  const bh = 24, by = bottom - 8;
  ctx.font = `700 11px ${FONT_UI}`;
  const idW = ctx.measureText(m.id).width;
  const bw = 12 + 20 + 8 + idW + 14, bx = (W - bw) / 2, skew = 5;
  ctx.fillStyle = GAME.badge;
  ctx.beginPath(); ctx.moveTo(bx + skew, by); ctx.lineTo(bx + bw + skew, by); ctx.lineTo(bx + bw, by + bh); ctx.lineTo(bx, by + bh); ctx.closePath(); ctx.fill();
  ctx.fillStyle = "#fff";
  ctx.beginPath(); ctx.roundRect(bx + 12 + skew / 2, by + 5, 20, 14, 3); ctx.fill();
  ctx.fillStyle = GAME.badge; ctx.font = `700 8px ${FONT_UI}`; ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.fillText("ID", bx + 12 + skew / 2 + 10, by + 12.5);
  ctx.fillStyle = "#fff"; ctx.font = `700 11px ${FONT_UI}`; ctx.textAlign = "left";
  ctx.fillText(m.id, bx + 12 + 20 + 8 + skew / 2, by + 12.5);
}

export async function renderReceiptImage(r: Receipt): Promise<Blob> {
  const m = receiptMeta(r);
  // The pictures are decoration: if one cannot be loaded the receipt is still made.
  const [, vbImg, ...itemImgs] = await Promise.all([
    ensureFonts(),
    loadImg(VBUCK_ICON).catch(() => null),
    ...r.items.map(i => (i.image ? loadImg(i.image).catch(() => null) : Promise.resolve(null))),
  ]);

  const measure = document.createElement("canvas").getContext("2d")!;
  const screen = measureScreen(measure, r);

  const single = r.items.length === 1;
  const cols = gridColumns(r.items.length);
  const tileW = (W - 2 * PAD - (cols - 1) * GRID_GAP) / cols;
  const tileH = tileW + 40;
  const rows = Math.ceil(r.items.length / cols);
  const GAP_TOP = OVERHANG + 12; // room for the badge
  const ART_ZONE_H = GAP_TOP + ART + 14;
  const BODY_H = single
    ? ART_ZONE_H + 76 // picture + name/price
    : GAP_TOP + rows * tileH + (rows - 1) * GRID_GAP + PAD;

  const dataRows = single
    ? [
      { icon: "👤", label: "PARA", value: r.receiverName, color: "#c084fc" },
      { icon: "🎮", label: "DE", value: m.senders.join(", "), color: "#60a5fa" },
      { icon: "📅", label: "FECHA", value: m.date, color: "#86efac" },
      { icon: "⏰", label: "HORA", value: m.time, color: "#fbbf24" },
    ]
    : [
      { icon: "👤", label: "PARA", value: r.receiverName, color: "#c084fc" },
      { icon: "🎮", label: "DE", value: m.senders.join(", "), color: "#60a5fa" },
      { icon: "🎁", label: "OBJETOS", value: String(r.items.length), color: "#f9a8d4" },
      { icon: "💎", label: "TOTAL", value: `${m.total.toLocaleString()} V-Bucks`, color: "#7dd3fc" },
      { icon: "📅", label: "FECHA", value: m.date, color: "#86efac" },
      { icon: "⏰", label: "HORA", value: m.time, color: "#fbbf24" },
    ];
  // an order whose sending account is not known has no "DE" line
  if (!m.senders.length) dataRows.splice(dataRows.findIndex(row => row.label === "DE"), 1);
  const DATA_H = 12 + dataRows.length * 32 + 12;
  const FOOTER_H = 36;
  const TOTAL_H = Math.ceil(screen.bandBottom + BODY_H + DATA_H + FOOTER_H);

  const canvas = document.createElement("canvas");
  canvas.width = W * SCALE;
  canvas.height = TOTAL_H * SCALE;
  const ctx = canvas.getContext("2d")!;
  ctx.scale(SCALE, SCALE);

  // card, clipped to its rounded corners
  ctx.beginPath(); ctx.roundRect(0, 0, W, TOTAL_H, 20); ctx.clip();
  ctx.fillStyle = "#0d1117"; ctx.fillRect(0, 0, W, TOTAL_H);

  let y = screen.bandBottom;
  // from the blue of the game screen into the dark of the card (under the banner's badge)
  const fadeH = single ? ART_ZONE_H : 90;
  const fade = ctx.createLinearGradient(0, y, 0, y + fadeH);
  fade.addColorStop(0, "#02213f"); fade.addColorStop(1, "#0d1117");
  ctx.fillStyle = fade; ctx.fillRect(0, y, W, fadeH);

  drawScreen(ctx, m, screen);

  if (single) {
    const item = r.items[0];
    const glow = ctx.createRadialGradient(W / 2, y + GAP_TOP + ART * 0.55, 0, W / 2, y + GAP_TOP + ART * 0.55, 130);
    glow.addColorStop(0, m.accent + "26"); glow.addColorStop(1, "transparent");
    ctx.fillStyle = glow; ctx.fillRect(0, y, W, ART_ZONE_H);
    if (itemImgs[0]) drawContained(ctx, itemImgs[0], (W - ART) / 2, y + GAP_TOP, ART);
    else drawGiftPlaceholder(ctx, W / 2, y + GAP_TOP + ART / 2, 72);
    y += ART_ZONE_H;
    ctx.textAlign = "center"; ctx.textBaseline = "alphabetic";
    ctx.fillStyle = "#ffffff"; ctx.font = `700 18px ${FONT_HEAD}`;
    ctx.fillText(ellipsize(ctx, item.name, W - 40), W / 2, y + 24);
    ctx.font = `700 13px ${FONT_UI}`;
    const pl = `${item.price.toLocaleString()} V-Bucks`;
    const pw = ctx.measureText(pl).width + 48;
    const bx = (W - pw) / 2, by = y + 32, bh = 28;
    ctx.fillStyle = "rgba(255,255,255,0.06)";
    ctx.beginPath(); ctx.roundRect(bx, by, pw, bh, 14); ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,0.1)"; ctx.lineWidth = 0.5;
    ctx.beginPath(); ctx.roundRect(bx, by, pw, bh, 14); ctx.stroke();
    if (vbImg) ctx.drawImage(vbImg, bx + 12, by + 7, 13, 13);
    ctx.fillStyle = "#7dd3fc"; ctx.textAlign = "left";
    ctx.fillText(pl, bx + 30, by + 19);
    y += 76;
  } else {
    y += GAP_TOP;
    r.items.forEach((item, i) => {
      const col = i % cols, row = Math.floor(i / cols);
      const x = PAD + col * (tileW + GRID_GAP);
      const ty = y + row * (tileH + GRID_GAP);
      ctx.fillStyle = "#161b26";
      ctx.beginPath(); ctx.roundRect(x, ty, tileW, tileH, 12); ctx.fill();
      ctx.strokeStyle = "rgba(255,255,255,0.08)"; ctx.lineWidth = 0.5;
      ctx.beginPath(); ctx.roundRect(x, ty, tileW, tileH, 12); ctx.stroke();
      const img = itemImgs[i];
      if (img) drawContained(ctx, img, x + 6, ty + 6, tileW - 12);
      else drawGiftPlaceholder(ctx, x + tileW / 2, ty + 6 + (tileW - 12) / 2, 30);
      ctx.textAlign = "left"; ctx.textBaseline = "alphabetic";
      ctx.fillStyle = "#ffffff"; ctx.font = `700 10px ${FONT_UI}`;
      ctx.fillText(ellipsize(ctx, item.name, tileW - 14), x + 7, ty + tileW + 12);
      if (vbImg) ctx.drawImage(vbImg, x + 7, ty + tileW + 20, 10, 10);
      ctx.fillStyle = "#7dd3fc"; ctx.font = `700 10px ${FONT_UI}`;
      ctx.fillText(item.price.toLocaleString(), x + 20, ty + tileW + 29);
    });
    y += BODY_H - GAP_TOP;
  }

  // separator + data rows
  ctx.strokeStyle = "rgba(255,255,255,0.06)"; ctx.lineWidth = 0.5;
  ctx.beginPath(); ctx.moveTo(16, y); ctx.lineTo(W - 16, y); ctx.stroke();
  y += 12;
  dataRows.forEach((row, i) => {
    ctx.font = "12px serif"; ctx.textAlign = "left"; ctx.textBaseline = "middle";
    ctx.fillStyle = "#fff"; ctx.fillText(row.icon, 16, y + 16);
    ctx.fillStyle = "rgba(255,255,255,0.35)"; ctx.font = `700 10px ${FONT_UI}`;
    ctx.fillText(row.label, 34, y + 16);
    ctx.textAlign = "right"; ctx.fillStyle = row.color; ctx.font = `700 12px ${FONT_UI}`;
    ctx.fillText(ellipsize(ctx, row.value, W - 120), W - 16, y + 16);
    y += 32;
    if (i < dataRows.length - 1) {
      ctx.strokeStyle = "rgba(255,255,255,0.04)"; ctx.lineWidth = 0.5;
      ctx.beginPath(); ctx.moveTo(16, y); ctx.lineTo(W - 16, y); ctx.stroke();
    }
  });
  y += 12;

  // footer
  ctx.strokeStyle = "rgba(255,255,255,0.04)"; ctx.lineWidth = 0.5;
  ctx.beginPath(); ctx.moveTo(16, y); ctx.lineTo(W - 16, y); ctx.stroke();
  ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.fillStyle = "rgba(255,255,255,0.2)"; ctx.font = "10px monospace";
  ctx.fillText(`kidstore.pe  ·  ${m.time}  ·  ${m.shortDate}`, W / 2, y + 18);

  return new Promise((res, rej) =>
    canvas.toBlob(b => b ? res(b) : rej(new Error("toBlob failed")), "image/png"));
}
