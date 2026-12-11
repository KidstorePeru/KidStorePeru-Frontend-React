import React, { useMemo, useState } from "react";
import { motion } from "framer-motion";
import { X, Copy, Check, Download } from "lucide-react";
import { VBUCK_ICON } from "../../lib/assets";
import useEscapeKey from "../../hooks/useEscapeKey";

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

const ff = "'Manrope', sans-serif";

function loadImg(src: string): Promise<HTMLImageElement> {
  return new Promise((res, rej) => {
    const img = new Image(); img.crossOrigin = "anonymous";
    img.onload = () => res(img); img.onerror = rej; img.src = src;
  });
}

/** Draws img inside the square (x, y, size) keeping its proportions. */
function drawContained(ctx: CanvasRenderingContext2D, img: HTMLImageElement, x: number, y: number, size: number) {
  const r = Math.min(size / img.width, size / img.height);
  const w = img.width * r, h = img.height * r;
  ctx.drawImage(img, x + (size - w) / 2, y + (size - h) / 2, w, h);
}

function ellipsize(ctx: CanvasRenderingContext2D, text: string, max: number): string {
  if (ctx.measureText(text).width <= max) return text;
  let t = text;
  while (t.length > 1 && ctx.measureText(t + "…").width > max) t = t.slice(0, -1);
  return t + "…";
}

interface Meta {
  id: string;
  date: string;
  time: string;
  shortDate: string;
  accent: string;
  total: number;
  senders: string;
}

function receiptMeta(r: Receipt): Meta {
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
    senders: [...new Set(r.items.map(i => i.sender).filter(Boolean))].join(", "),
  };
}

/** Grid layout used by both the picture and the preview for orders of 2+. */
const gridColumns = (n: number) => (n <= 4 ? 2 : 3);

async function generateReceiptImage(r: Receipt, m: Meta): Promise<Blob> {
  // The pictures are decoration: if one cannot be loaded the receipt is still made.
  const [vbImg, ...itemImgs] = await Promise.all([
    loadImg(VBUCK_ICON).catch(() => null),
    ...r.items.map(i => (i.image ? loadImg(i.image).catch(() => null) : Promise.resolve(null))),
  ]);

  const S = 3; // draw at 3x for a sharp picture
  const W = 400;
  const single = r.items.length === 1;
  const HEADER_H = 56;
  const PAD = 16;

  let BODY_H: number;
  const cols = gridColumns(r.items.length);
  const GAP = 10;
  const tileW = (W - 2 * PAD - (cols - 1) * GAP) / cols;
  const tileH = tileW + 40;
  const rows = Math.ceil(r.items.length / cols);
  if (single) {
    BODY_H = (190 + 36) + 76; // picture + name/price
  } else {
    BODY_H = PAD + rows * tileH + (rows - 1) * GAP + PAD;
  }
  const dataRows = single
    ? [
      { icon: "👤", label: "PARA", value: r.receiverName, color: "#c084fc" },
      { icon: "🎮", label: "DE", value: m.senders, color: "#60a5fa" },
      { icon: "📅", label: "FECHA", value: m.date, color: "#86efac" },
      { icon: "⏰", label: "HORA", value: m.time, color: "#fbbf24" },
    ]
    : [
      { icon: "👤", label: "PARA", value: r.receiverName, color: "#c084fc" },
      { icon: "🎮", label: "DE", value: m.senders, color: "#60a5fa" },
      { icon: "🎁", label: "OBJETOS", value: String(r.items.length), color: "#f9a8d4" },
      { icon: "💎", label: "TOTAL", value: `${m.total.toLocaleString()} V-Bucks`, color: "#7dd3fc" },
      { icon: "📅", label: "FECHA", value: m.date, color: "#86efac" },
      { icon: "⏰", label: "HORA", value: m.time, color: "#fbbf24" },
    ];
  const DATA_H = 12 + dataRows.length * 32 + 12;
  const FOOTER_H = 36;
  const TOTAL_H = HEADER_H + BODY_H + DATA_H + FOOTER_H;

  const canvas = document.createElement("canvas");
  canvas.width = W * S;
  canvas.height = TOTAL_H * S;
  const ctx = canvas.getContext("2d")!;
  ctx.scale(S, S);

  // background
  ctx.fillStyle = "#0d1117";
  ctx.beginPath(); ctx.roundRect(0, 0, W, TOTAL_H, 20); ctx.fill();

  // header
  const hg = ctx.createLinearGradient(0, 0, W * 0.65, 0);
  hg.addColorStop(0, m.accent + "35"); hg.addColorStop(1, "#111827");
  ctx.fillStyle = hg;
  ctx.beginPath(); ctx.roundRect(0, 0, W, HEADER_H, [20, 20, 0, 0]); ctx.fill();
  ctx.strokeStyle = m.accent + "30"; ctx.lineWidth = 0.5;
  ctx.beginPath(); ctx.moveTo(0, HEADER_H); ctx.lineTo(W, HEADER_H); ctx.stroke();
  ctx.fillStyle = m.accent + "22";
  ctx.beginPath(); ctx.arc(28, HEADER_H / 2, 14, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = m.accent + "55"; ctx.lineWidth = 0.8;
  ctx.beginPath(); ctx.arc(28, HEADER_H / 2, 14, 0, Math.PI * 2); ctx.stroke();
  ctx.font = "15px serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.fillStyle = "#fff"; ctx.fillText("🎁", 28, HEADER_H / 2);
  ctx.textAlign = "left"; ctx.textBaseline = "alphabetic";
  ctx.fillStyle = m.accent; ctx.font = "700 13px Manrope, system-ui";
  ctx.fillText(single ? "Regalo enviado" : `${r.items.length} regalos enviados`, 50, HEADER_H / 2 - 4);
  ctx.fillStyle = "rgba(255,255,255,0.4)"; ctx.font = "400 10px Manrope, system-ui";
  ctx.fillText("KidStore Peru", 50, HEADER_H / 2 + 11);
  ctx.textAlign = "right";
  ctx.fillStyle = "rgba(255,255,255,0.28)"; ctx.font = "400 9px Manrope";
  ctx.fillText("ID", W - 14, HEADER_H / 2 - 4);
  ctx.fillStyle = "rgba(255,255,255,0.65)"; ctx.font = "700 10px monospace";
  ctx.fillText(m.id, W - 14, HEADER_H / 2 + 11);

  let y = HEADER_H;
  if (single) {
    const item = r.items[0];
    const IMG_ZONE_H = 190 + 36;
    const ig = ctx.createLinearGradient(0, y, 0, y + IMG_ZONE_H);
    ig.addColorStop(0, "#1c2130"); ig.addColorStop(1, "#0d1117");
    ctx.fillStyle = ig; ctx.fillRect(0, y, W, IMG_ZONE_H);
    const glow = ctx.createRadialGradient(W / 2, y + IMG_ZONE_H * 0.6, 0, W / 2, y + IMG_ZONE_H * 0.6, 130);
    glow.addColorStop(0, m.accent + "15"); glow.addColorStop(1, "transparent");
    ctx.fillStyle = glow; ctx.fillRect(0, y, W, IMG_ZONE_H);
    if (itemImgs[0]) drawContained(ctx, itemImgs[0], (W - 190) / 2, y + 18, 190);
    y += IMG_ZONE_H;
    ctx.textAlign = "center"; ctx.textBaseline = "alphabetic";
    ctx.fillStyle = "#ffffff"; ctx.font = "700 18px ReadexPro, Manrope, system-ui";
    ctx.fillText(ellipsize(ctx, item.name, W - 40), W / 2, y + 24);
    ctx.font = "700 13px Manrope, system-ui";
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
    y += PAD;
    r.items.forEach((item, i) => {
      const col = i % cols, row = Math.floor(i / cols);
      const x = PAD + col * (tileW + GAP);
      const ty = y + row * (tileH + GAP);
      ctx.fillStyle = "#161b26";
      ctx.beginPath(); ctx.roundRect(x, ty, tileW, tileH, 12); ctx.fill();
      ctx.strokeStyle = "rgba(255,255,255,0.08)"; ctx.lineWidth = 0.5;
      ctx.beginPath(); ctx.roundRect(x, ty, tileW, tileH, 12); ctx.stroke();
      const img = itemImgs[i];
      if (img) drawContained(ctx, img, x + 6, ty + 6, tileW - 12);
      ctx.textAlign = "left"; ctx.textBaseline = "alphabetic";
      ctx.fillStyle = "#ffffff"; ctx.font = "700 10px Manrope, system-ui";
      ctx.fillText(ellipsize(ctx, item.name, tileW - 14), x + 7, ty + tileW + 12);
      if (vbImg) ctx.drawImage(vbImg, x + 7, ty + tileW + 20, 10, 10);
      ctx.fillStyle = "#7dd3fc"; ctx.font = "700 10px Manrope, system-ui";
      ctx.fillText(item.price.toLocaleString(), x + 20, ty + tileW + 29);
    });
    y += BODY_H - PAD;
  }

  // separator + data rows
  ctx.strokeStyle = "rgba(255,255,255,0.06)"; ctx.lineWidth = 0.5;
  ctx.beginPath(); ctx.moveTo(16, y); ctx.lineTo(W - 16, y); ctx.stroke();
  y += 12;
  dataRows.forEach((row, i) => {
    ctx.font = "12px serif"; ctx.textAlign = "left"; ctx.textBaseline = "middle";
    ctx.fillStyle = "#fff"; ctx.fillText(row.icon, 16, y + 16);
    ctx.fillStyle = "rgba(255,255,255,0.35)"; ctx.font = "700 10px Manrope, system-ui";
    ctx.fillText(row.label, 34, y + 16);
    ctx.textAlign = "right"; ctx.fillStyle = row.color; ctx.font = "700 12px Manrope, system-ui";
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

const GiftReceiptModal: React.FC<{ receipt: Receipt; onClose: () => void }> = ({ receipt, onClose }) => {
  const [state, setState] = useState<"idle" | "working" | "copied" | "downloaded" | "failed">("idle");
  useEscapeKey(onClose);
  const m = useMemo(() => receiptMeta(receipt), [receipt]);
  const single = receipt.items.length === 1;
  const cols = gridColumns(receipt.items.length);

  const download = (blob: Blob) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = `regalo-${receipt.receiverName}-${m.id}.png`;
    a.click(); setTimeout(() => URL.revokeObjectURL(url), 10000);
  };

  const make = async (mode: "copy" | "download") => {
    if (state === "working") return;
    setState("working");
    try {
      const blob = await generateReceiptImage(receipt, m);
      if (mode === "copy") {
        try {
          await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
          setState("copied");
        } catch {
          // this browser cannot copy pictures: save it instead
          download(blob); setState("downloaded");
        }
      } else {
        download(blob); setState("downloaded");
      }
    } catch (err) {
      console.error("Receipt image:", err);
      setState("failed");
    }
    setTimeout(() => setState(s => (s === "working" ? s : "idle")), 3000);
  };

  const rows = single
    ? [
      { icon: "👤", label: "PARA", value: receipt.receiverName, color: "#c084fc" },
      { icon: "🎮", label: "DE", value: m.senders, color: "#60a5fa" },
      { icon: "📅", label: "FECHA", value: m.date, color: "#86efac" },
      { icon: "⏰", label: "HORA", value: m.time, color: "#fbbf24" },
    ]
    : [
      { icon: "👤", label: "PARA", value: receipt.receiverName, color: "#c084fc" },
      { icon: "🎮", label: "DE", value: m.senders, color: "#60a5fa" },
      { icon: "🎁", label: "OBJETOS", value: String(receipt.items.length), color: "#f9a8d4" },
      { icon: "💎", label: "TOTAL", value: `${m.total.toLocaleString()} V-Bucks`, color: "#7dd3fc" },
      { icon: "📅", label: "FECHA", value: m.date, color: "#86efac" },
      { icon: "⏰", label: "HORA", value: m.time, color: "#fbbf24" },
    ];

  const btn: React.CSSProperties = {
    flex: 1, padding: "11px", borderRadius: "10px", fontSize: "13px", fontWeight: 600, fontFamily: ff,
    display: "flex", alignItems: "center", justifyContent: "center", gap: "7px", transition: "all 0.2s",
    cursor: state === "working" ? "wait" : "pointer", opacity: state === "working" ? 0.6 : 1,
  };

  return (
    <div role="dialog" aria-modal="true" aria-label="Comprobante del envío" style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.82)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 60, padding: "16px", fontFamily: ff, overflowY: "auto" }}>
      <motion.div initial={{ opacity: 0, scale: 0.93, y: 20 }} animate={{ opacity: 1, scale: 1, y: 0 }} transition={{ duration: 0.22, ease: "easeOut" }}
        style={{ width: "100%", maxWidth: "400px", margin: "auto" }}>
        <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: "8px" }}>
          <button onClick={onClose} aria-label="Cerrar" style={{ background: "rgba(255,255,255,0.08)", border: "1px solid rgba(255,255,255,0.12)", borderRadius: "8px", padding: "6px", cursor: "pointer", display: "flex", alignItems: "center" }}>
            <X size={14} color="rgba(255,255,255,0.7)" />
          </button>
        </div>

        {/* Same layout as the picture */}
        <div style={{ background: "#0d1117", border: "1px solid rgba(255,255,255,0.07)", borderRadius: "20px", overflow: "hidden" }}>
          <div style={{ background: `linear-gradient(135deg, ${m.accent}28 0%, #111827 100%)`, borderBottom: `1px solid ${m.accent}30`, padding: "12px 14px", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
              <div style={{ width: "30px", height: "30px", borderRadius: "50%", background: `${m.accent}20`, border: `1px solid ${m.accent}50`, display: "flex", alignItems: "center", justifyContent: "center", fontSize: "14px", flexShrink: 0 }}>🎁</div>
              <div>
                <p style={{ fontSize: "12px", fontWeight: 700, color: m.accent, margin: 0 }}>{single ? "Regalo enviado" : `${receipt.items.length} regalos enviados`}</p>
                <p style={{ fontSize: "10px", color: "rgba(255,255,255,0.38)", margin: 0 }}>KidStore Peru</p>
              </div>
            </div>
            <div style={{ textAlign: "right" }}>
              <p style={{ fontSize: "9px", color: "rgba(255,255,255,0.28)", margin: 0 }}>ID</p>
              <p style={{ fontSize: "10px", color: "rgba(255,255,255,0.55)", fontFamily: "monospace", margin: 0 }}>{m.id}</p>
            </div>
          </div>

          {single ? (
            <>
              <div style={{ padding: "18px 20px 8px", display: "flex", justifyContent: "center", background: "linear-gradient(180deg,#1c2130,#0d1117)" }}>
                {receipt.items[0].image
                  ? <img src={receipt.items[0].image} alt={receipt.items[0].name} crossOrigin="anonymous" style={{ width: "190px", height: "190px", objectFit: "contain", display: "block" }} />
                  : <div style={{ width: "190px", height: "190px", display: "flex", alignItems: "center", justifyContent: "center", fontSize: "64px" }}>🎁</div>}
              </div>
              <div style={{ padding: "4px 16px 12px", textAlign: "center" }}>
                <p style={{ fontSize: "16px", fontWeight: 700, color: "#fff", margin: "0 0 8px", fontFamily: "'ReadexPro',sans-serif", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{receipt.items[0].name}</p>
                <div style={{ display: "inline-flex", alignItems: "center", gap: "5px", padding: "4px 14px", borderRadius: "14px", background: "rgba(255,255,255,0.06)", border: "1px solid rgba(255,255,255,0.1)" }}>
                  <img src={VBUCK_ICON} crossOrigin="anonymous" style={{ width: "13px", height: "13px", display: "block" }} alt="V-Bucks" />
                  <span style={{ fontSize: "13px", fontWeight: 700, color: "#7dd3fc" }}>{receipt.items[0].price.toLocaleString()} V-Bucks</span>
                </div>
              </div>
            </>
          ) : (
            <div style={{ padding: "16px", display: "grid", gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`, gap: "10px" }}>
              {receipt.items.map((item, i) => (
                <div key={i} style={{ background: "#161b26", border: "1px solid rgba(255,255,255,0.08)", borderRadius: "12px", padding: "6px", minWidth: 0 }}>
                  <div style={{ aspectRatio: "1", display: "flex", alignItems: "center", justifyContent: "center" }}>
                    {item.image
                      ? <img src={item.image} alt={item.name} crossOrigin="anonymous" style={{ width: "100%", height: "100%", objectFit: "contain", display: "block" }} />
                      : <span style={{ fontSize: "32px" }}>🎁</span>}
                  </div>
                  <p style={{ margin: "4px 1px 0", fontSize: "10px", fontWeight: 700, color: "#fff", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{item.name}</p>
                  <p style={{ margin: "1px", display: "flex", alignItems: "center", gap: "3px", fontSize: "10px", fontWeight: 700, color: "#7dd3fc" }}>
                    <img src={VBUCK_ICON} crossOrigin="anonymous" style={{ width: "10px", height: "10px" }} alt="" />{item.price.toLocaleString()}
                  </p>
                </div>
              ))}
            </div>
          )}

          <div style={{ height: "1px", background: "rgba(255,255,255,0.05)", margin: "0 16px" }} />
          <div style={{ padding: "10px 16px 8px" }}>
            {rows.map(({ icon, label, value, color }, i, arr) => (
              <div key={label}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "6px 0" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                    <span style={{ fontSize: "11px" }}>{icon}</span>
                    <span style={{ fontSize: "10px", color: "rgba(255,255,255,0.35)", fontWeight: 700, letterSpacing: "0.07em" }}>{label}</span>
                  </div>
                  <span style={{ fontSize: "11px", color, fontWeight: 600, textAlign: "right", maxWidth: "240px", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", marginLeft: "8px" }}>{value}</span>
                </div>
                {i < arr.length - 1 && <div style={{ height: "1px", background: "rgba(255,255,255,0.04)" }} />}
              </div>
            ))}
          </div>
          <div style={{ padding: "5px 16px 12px", textAlign: "center" }}>
            <p style={{ fontSize: "10px", color: "rgba(255,255,255,0.18)", margin: 0, fontFamily: "monospace" }}>kidstore.pe · {m.time} · {m.shortDate}</p>
          </div>
        </div>

        <div style={{ display: "flex", gap: "8px", marginTop: "10px" }}>
          <button onClick={() => make("copy")} disabled={state === "working"}
            style={{ ...btn, background: state === "copied" ? "rgba(34,197,94,0.18)" : "rgba(255,255,255,0.07)", border: `1px solid ${state === "copied" ? "rgba(34,197,94,0.45)" : "rgba(255,255,255,0.12)"}`, color: state === "copied" ? "#4ade80" : "rgba(255,255,255,0.85)" }}>
            {state === "copied" ? <><Check size={14} /> Copiado</>
              : state === "working" ? <>Generando imagen HD...</>
                : state === "failed" ? <>No se pudo generar la imagen</>
                  : state === "downloaded" ? <><Check size={14} /> Imagen descargada</>
                    : <><Copy size={14} /> Copiar como imagen</>}
          </button>
          <button onClick={() => make("download")} disabled={state === "working"} title="Descargar la imagen"
            style={{ ...btn, flex: "0 0 auto", padding: "11px 14px", background: "transparent", border: "1px solid rgba(255,255,255,0.12)", color: "rgba(255,255,255,0.7)" }}>
            <Download size={14} />
          </button>
          <button onClick={onClose} style={{ ...btn, flex: "0 0 auto", padding: "11px 18px", background: "transparent", border: "1px solid rgba(255,255,255,0.10)", color: "rgba(255,255,255,0.45)", cursor: "pointer", opacity: 1 }}>
            Cerrar
          </button>
        </div>
      </motion.div>
    </div>
  );
};

export default GiftReceiptModal;
