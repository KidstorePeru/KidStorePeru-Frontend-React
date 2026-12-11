import React from "react";
import { CheckCircle, Hourglass, UserX, AlertTriangle, Link2Off } from "lucide-react";
import { CheckedAccount } from "../../lib/friendcheck";
import { humanDuration } from "../../lib/format";

/** The status of one account as a coloured label (with a live countdown for "waiting"). */
const StatusBadge: React.FC<{ acc: CheckedAccount; now: number }> = ({ acc, now }) => {
  const base: React.CSSProperties = {
    display: "inline-flex", alignItems: "center", gap: "5px", padding: "3px 9px", borderRadius: "7px",
    fontSize: "11px", fontWeight: 700, lineHeight: 1.25, maxWidth: "100%",
  };
  if (acc.needsRelink) {
    return <span style={{ ...base, color: "var(--danger)", background: "var(--danger-bg)", border: "1px solid var(--danger-border)" }}><Link2Off size={12} /> Desconectada</span>;
  }
  switch (acc.status) {
    case "giftable":
      return acc.remainingGifts > 0
        ? <span style={{ ...base, color: "var(--success)", background: "var(--success-bg)", border: "1px solid var(--success-border)" }}><CheckCircle size={12} /> Puede regalar</span>
        : <span style={{ ...base, color: "var(--warning)", background: "var(--warning-bg)", border: "1px solid var(--warning-border)" }}><Hourglass size={12} style={{ flexShrink: 0 }} /> Sin regalos hoy</span>;
    case "waiting": {
      const left = acc.giftableAt ? new Date(acc.giftableAt).getTime() - now : 0;
      return left > 0
        ? <span style={{ ...base, color: "var(--warning)", background: "var(--warning-bg)", border: "1px solid var(--warning-border)" }}><Hourglass size={12} /> Faltan {humanDuration(left)}</span>
        : <span style={{ ...base, color: "var(--success)", background: "var(--success-bg)", border: "1px solid var(--success-border)" }}><CheckCircle size={12} /> Ya puede regalar</span>;
    }
    case "pending":
      return <span title="El cliente envió la solicitud pero la cuenta no la aceptó (normalmente porque está llena de amigos)." style={{ ...base, color: "var(--danger)", background: "var(--danger-bg)", border: "1px solid var(--danger-border)" }}><AlertTriangle size={12} style={{ flexShrink: 0 }} /> Sin aceptar (llena)</span>;
    case "none":
      return <span style={{ ...base, color: "var(--text-muted)", background: "var(--bg-input)", border: "1px solid var(--border)" }}><UserX size={12} /> No la agregó</span>;
    default:
      return <span title={acc.problem} style={{ ...base, color: "var(--text-muted)", background: "var(--bg-input)", border: "1px solid var(--border)" }}><AlertTriangle size={12} /> Sin confirmar</span>;
  }
};

export default StatusBadge;
