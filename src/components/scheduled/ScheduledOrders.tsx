import React, { useState } from "react";
import { Link } from "react-router-dom";
import {
  CalendarClock, CheckCircle, XCircle, Loader2, Ban, RotateCcw, Receipt as ReceiptIcon, Hourglass, Store, Send,
} from "lucide-react";
import ConfirmModal from "../common/ConfirmModal";
import GiftReceiptModal, { Receipt } from "../products/GiftReceiptModal";
import {
  apiError, cancelScheduled, groupOrders, isOpen, retryScheduled, ScheduledGift, ScheduledOrder, STATUS_LABEL, whenText,
} from "../../lib/scheduled";
import { formatCents, pavosToCents } from "../../lib/pricing";
import { shortDateTime, timeAgo } from "../../lib/format";
import { VBUCK_ICON } from "../../lib/assets";
import useNow from "../../hooks/useNow";

interface Props {
  items: ScheduledGift[];
  /** Something changed (cancelled, retried): reload. */
  onChanged: () => void;
  /** Show who each order is for (off inside a customer's profile). */
  showCustomer?: boolean;
  /** Report the outcome of an action. */
  onNotice?: (n: { type: "ok" | "error"; text: string }) => void;
}

const ff = "'Manrope', sans-serif";

const badge = (g: ScheduledGift): { color: string; bg: string; border: string; icon: React.ReactNode } => {
  switch (g.status) {
    case "sent": return { color: "var(--success)", bg: "var(--success-bg)", border: "var(--success-border)", icon: <CheckCircle size={12} /> };
    case "failed": return { color: "var(--danger)", bg: "var(--danger-bg)", border: "var(--danger-border)", icon: <XCircle size={12} /> };
    case "sending": return { color: "var(--accent)", bg: "var(--accent-bg)", border: "var(--accent-border)", icon: <Loader2 size={12} className="animate-spin" /> };
    case "cancelled": return { color: "var(--text-muted)", bg: "var(--bg-input)", border: "var(--border)", icon: <Ban size={12} /> };
    default: return { color: "var(--warning)", bg: "var(--warning-bg)", border: "var(--warning-border)", icon: <Hourglass size={12} /> };
  }
};

/** What is happening with one item, in a line or two. */
const ItemDetail: React.FC<{ g: ScheduledGift; now: number }> = ({ g, now }) => {
  const muted: React.CSSProperties = { margin: "2px 0 0", fontSize: "11px", color: "var(--text-muted)", lineHeight: 1.45 };
  switch (g.status) {
    case "pending": {
      const at = new Date(g.nextAttemptAt).getTime();
      const leaves = g.expiresAt ? new Date(g.expiresAt).getTime() : NaN;
      return (
        <>
          <p style={{ ...muted, color: "var(--text-secondary)" }}>
            {at <= now + 30_000 ? "Se está por intentar." : <>Se intentará <strong>{whenText(at, now)}</strong>.</>}
            {g.attempts > 0 && ` Intentos: ${g.attempts}.`}
          </p>
          {g.waitingReason && <p style={muted}>{g.waitingReason}</p>}
          {g.lastError && !g.waitingReason.includes(g.lastError) && <p style={{ ...muted, color: "var(--warning)" }}>Último intento: {g.lastError}</p>}
          {Number.isFinite(leaves) && (
            <p style={{ ...muted, display: "flex", alignItems: "center", gap: "4px" }}>
              <Store size={11} /> Sale de la tienda {leaves > now ? whenText(leaves, now) : "ya"}
            </p>
          )}
        </>
      );
    }
    case "sending":
      return <p style={{ ...muted, color: "var(--accent)" }}>Enviándose ahora…</p>;
    case "sent":
      return (
        <p style={muted}>
          Enviado {shortDateTime(g.finishedAt)}{g.sentAccountName ? <> desde <strong style={{ color: "var(--pink)" }}>{g.sentAccountName}</strong></> : null}
          {g.attempts > 1 && ` (intento ${g.attempts})`}
        </p>
      );
    case "failed":
      return (
        <>
          <p style={{ ...muted, color: "var(--danger)" }}>{g.waitingReason || g.lastError || "No se pudo enviar."}</p>
          {g.lastError && g.waitingReason && !g.waitingReason.includes(g.lastError) && <p style={muted}>{g.lastError}</p>}
        </>
      );
    default:
      return <p style={muted}>Cancelado {shortDateTime(g.finishedAt)}</p>;
  }
};

const ScheduledOrders: React.FC<Props> = ({ items, onChanged, showCustomer = true, onNotice }) => {
  const now = useNow();
  const [busy, setBusy] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<ScheduledOrder | null>(null);
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const orders = groupOrders(items);

  const act = async (order: ScheduledOrder, kind: "cancel" | "retry") => {
    const ids = order.items.filter(isOpen).map(g => g.id);
    if (!ids.length) return;
    setBusy(order.orderId);
    try {
      const n = kind === "cancel" ? await cancelScheduled(ids) : await retryScheduled(ids);
      onNotice?.({
        type: "ok",
        text: kind === "cancel"
          ? (n === 1 ? "Se canceló 1 regalo programado." : `Se cancelaron ${n} regalos programados.`)
          : (n === 1 ? "Se intentará enviar en unos segundos." : `Se intentarán enviar ${n} regalos en unos segundos.`),
      });
    } catch (err) {
      onNotice?.({ type: "error", text: apiError(err, "No se pudo actualizar el pedido.").text });
    } finally {
      setBusy(null);
      onChanged();
    }
  };

  const showReceipt = (order: ScheduledOrder) => {
    const sent = order.items.filter(g => g.status === "sent");
    if (!sent.length) return;
    const last = sent.map(g => g.finishedAt || g.createdAt).sort().pop()!;
    setReceipt({
      receiverName: order.receiverName,
      sentAt: last,
      items: sent.map(g => ({ name: g.itemName, price: g.price, image: g.itemImage, sender: g.sentAccountName || "" })),
    });
  };

  const btn = (color: string, bg: string, border: string): React.CSSProperties => ({
    display: "inline-flex", alignItems: "center", gap: "6px", padding: "6px 11px", borderRadius: "8px",
    border: `1px solid ${border}`, background: bg, color, fontSize: "12px", fontWeight: 700, cursor: "pointer", fontFamily: ff,
  });

  return (
    <>
      {confirm && (
        <ConfirmModal
          title="Cancelar pedido programado"
          message={`Se dejarán de intentar ${confirm.items.filter(isOpen).length === 1 ? "el regalo pendiente" : `los ${confirm.items.filter(isOpen).length} regalos pendientes`} para ${confirm.receiverName}. Lo ya enviado no cambia.`}
          confirmLabel="Sí, cancelar"
          cancelLabel="No, mantener"
          onConfirm={() => { const o = confirm; setConfirm(null); act(o, "cancel"); }}
          onCancel={() => setConfirm(null)}
        />
      )}
      {receipt && <GiftReceiptModal receipt={receipt} onClose={() => setReceipt(null)} />}

      <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
        {orders.map(order => {
          const open = order.items.filter(isOpen);
          const failed = order.items.filter(g => g.status === "failed").length;
          const sent = order.items.filter(g => g.status === "sent");
          const pavos = order.items.reduce((s, g) => s + g.price, 0);
          const cents = order.items.reduce((s, g) => s + (g.priceCents ?? pavosToCents(g.price)), 0);
          const working = busy === order.orderId;
          return (
            <div key={order.orderId} style={{ background: "var(--bg-modal)", border: `1px solid ${failed ? "var(--danger-border)" : "var(--border)"}`, borderRadius: "14px", padding: "12px 14px", fontFamily: ff }}>
              <div style={{ display: "flex", alignItems: "flex-start", gap: "10px", flexWrap: "wrap", marginBottom: "8px" }}>
                <div style={{ flex: "1 1 220px", minWidth: 0 }}>
                  <p style={{ margin: 0, fontSize: "14px", fontWeight: 700, color: "var(--text-primary)", display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
                    <CalendarClock size={15} color="var(--accent)" />
                    {showCustomer
                      ? <>Para <Link to={`/customers/${order.receiverId}`} style={{ color: "var(--accent)", textDecoration: "none" }}>{order.receiverName}</Link></>
                      : <>{order.items.length === 1 ? "1 regalo" : `${order.items.length} regalos`}</>}
                    <span style={{ fontSize: "12px", fontWeight: 600, color: "var(--text-muted)", display: "inline-flex", alignItems: "center", gap: "3px" }}>
                      · <img src={VBUCK_ICON} alt="" style={{ width: "11px", height: "11px" }} />{pavos.toLocaleString("es-PE")} · <span style={{ color: "var(--success)" }}>{formatCents(cents)}</span>
                    </span>
                  </p>
                  <p style={{ margin: "2px 0 0", fontSize: "11px", color: "var(--text-muted)" }}>
                    Programado por {order.createdByName} {timeAgo(order.createdAt, now)}
                    {order.accountName ? ` · solo desde ${order.accountName}` : " · desde cualquier cuenta que pueda"}
                  </p>
                </div>
                <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
                  {sent.length > 0 && (
                    <button onClick={() => showReceipt(order)} style={btn("var(--accent)", "var(--accent-bg)", "var(--accent-border)")}>
                      <ReceiptIcon size={13} /> Comprobante
                    </button>
                  )}
                  {open.length > 0 && (
                    <>
                      <button onClick={() => act(order, "retry")} disabled={working} title={failed ? "Volver a intentarlo ahora" : "Intentarlo ahora sin esperar"}
                        style={{ ...btn("var(--text-primary)", "var(--bg-card)", "var(--border)"), opacity: working ? 0.6 : 1 }}>
                        {working ? <Loader2 size={13} className="animate-spin" /> : failed ? <RotateCcw size={13} /> : <Send size={13} />}
                        {failed ? "Reintentar" : "Intentar ahora"}
                      </button>
                      <button onClick={() => setConfirm(order)} disabled={working}
                        style={{ ...btn("var(--danger)", "var(--danger-bg)", "var(--danger-border)"), opacity: working ? 0.6 : 1 }}>
                        <Ban size={13} /> Cancelar
                      </button>
                    </>
                  )}
                </div>
              </div>

              <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                {order.items.map(g => {
                  const b = badge(g);
                  return (
                    <div key={g.id} style={{ display: "flex", alignItems: "flex-start", gap: "10px", padding: "8px 10px", borderRadius: "10px", background: "var(--bg-card)", border: "1px solid var(--border)" }}>
                      {g.itemImage
                        ? <img src={g.itemImage} alt="" loading="lazy" style={{ width: "38px", height: "38px", objectFit: "contain", borderRadius: "8px", background: "var(--bg-input)", flexShrink: 0 }} />
                        : <span style={{ width: "38px", height: "38px", borderRadius: "8px", background: "var(--bg-input)", flexShrink: 0 }} />}
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                          <span style={{ fontSize: "13px", fontWeight: 700, color: "var(--text-primary)" }}>{g.itemName}</span>
                          <span style={{ display: "inline-flex", alignItems: "center", gap: "4px", padding: "2px 8px", borderRadius: "6px", fontSize: "10px", fontWeight: 700, color: b.color, background: b.bg, border: `1px solid ${b.border}` }}>
                            {b.icon} {STATUS_LABEL[g.status]}
                          </span>
                        </div>
                        <ItemDetail g={g} now={now} />
                      </div>
                      <span style={{ fontSize: "11px", color: "var(--text-muted)", flexShrink: 0, textAlign: "right", fontVariantNumeric: "tabular-nums" }}>
                        {g.price.toLocaleString("es-PE")} pavos<br />
                        <span style={{ color: "var(--success)", fontWeight: 700 }}>{formatCents(g.priceCents ?? pavosToCents(g.price))}</span>
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </>
  );
};

export default ScheduledOrders;
