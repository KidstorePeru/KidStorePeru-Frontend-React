import React, { useEffect, useMemo, useRef, useState } from "react";
import { motion } from "framer-motion";
import { X, Copy, Check, Download, Loader2 } from "lucide-react";
import useEscapeKey from "../../hooks/useEscapeKey";
import { receiptMeta, renderReceiptImage, type Receipt } from "../../lib/receiptImage";

export type { Receipt, ReceiptItem } from "../../lib/receiptImage";

const ff = "'Manrope', sans-serif";

const GiftReceiptModal: React.FC<{ receipt: Receipt; onClose: () => void }> = ({ receipt, onClose }) => {
  const [picture, setPicture] = useState<{ blob: Blob; url: string } | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [done, setDone] = useState<"idle" | "copied" | "downloaded">("idle");
  const timer = useRef<number>();
  useEscapeKey(onClose);
  const meta = useMemo(() => receiptMeta(receipt), [receipt]);

  // What is shown here is the very picture the customer gets, so the two can never differ.
  useEffect(() => {
    let alive = true;
    let url = "";
    setPicture(null); setFailed(false);
    renderReceiptImage(receipt).then(blob => {
      if (!alive) return;
      url = URL.createObjectURL(blob);
      setPicture({ blob, url });
    }).catch(err => {
      console.error("Receipt image:", err);
      if (alive) setFailed(true);
    });
    return () => { alive = false; if (url) URL.revokeObjectURL(url); };
  }, [receipt, attempt]);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  const flash = (s: "copied" | "downloaded") => {
    setDone(s);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setDone("idle"), 3000);
  };

  const download = () => {
    if (!picture) return;
    const a = document.createElement("a");
    a.href = picture.url; a.download = `regalo-${receipt.receiverName}-${meta.id}.png`;
    a.click();
  };

  const copy = async () => {
    if (!picture) return;
    try {
      await navigator.clipboard.write([new ClipboardItem({ "image/png": picture.blob })]);
      flash("copied");
    } catch {
      // this browser cannot copy pictures: save it instead
      download(); flash("downloaded");
    }
  };

  const ready = !!picture;
  const btn: React.CSSProperties = {
    flex: 1, padding: "11px", borderRadius: "10px", fontSize: "13px", fontWeight: 600, fontFamily: ff,
    display: "flex", alignItems: "center", justifyContent: "center", gap: "7px", transition: "all 0.2s",
    cursor: ready ? "pointer" : "default", opacity: ready ? 1 : 0.5,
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

        {picture ? (
          <img src={picture.url} alt={`Comprobante del envío a ${receipt.receiverName}`} style={{ width: "100%", display: "block" }} />
        ) : (
          <div role="status" style={{ background: "#0d1117", border: "1px solid rgba(255,255,255,0.07)", borderRadius: "20px", minHeight: "420px", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: "10px", padding: "24px", textAlign: "center", color: "rgba(255,255,255,0.55)", fontSize: "13px" }}>
            {failed ? (
              <>
                <span>No se pudo generar la imagen.</span>
                <button onClick={() => setAttempt(a => a + 1)}
                  style={{ padding: "8px 16px", borderRadius: "8px", border: "1px solid rgba(255,255,255,0.15)", background: "rgba(255,255,255,0.07)", color: "rgba(255,255,255,0.85)", fontSize: "12px", fontWeight: 600, fontFamily: ff, cursor: "pointer" }}>
                  Reintentar
                </button>
              </>
            ) : (
              <><Loader2 size={22} className="animate-spin" /><span>Generando imagen…</span></>
            )}
          </div>
        )}

        <div style={{ display: "flex", gap: "8px", marginTop: "10px" }}>
          <button onClick={copy} disabled={!ready}
            style={{ ...btn, background: done === "copied" ? "rgba(34,197,94,0.18)" : "rgba(255,255,255,0.07)", border: `1px solid ${done === "copied" ? "rgba(34,197,94,0.45)" : "rgba(255,255,255,0.12)"}`, color: done === "copied" ? "#4ade80" : "rgba(255,255,255,0.85)" }}>
            {done === "copied" ? <><Check size={14} /> Copiado</>
              : done === "downloaded" ? <><Check size={14} /> Imagen descargada</>
                : <><Copy size={14} /> Copiar como imagen</>}
          </button>
          <button onClick={() => { download(); flash("downloaded"); }} disabled={!ready} title="Descargar la imagen" aria-label="Descargar la imagen"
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
