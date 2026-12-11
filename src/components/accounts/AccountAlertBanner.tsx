import React from "react";
import { Link2Off, Bell, BellOff } from "lucide-react";
import { useAccountAlerts } from "./AccountAlerts";
import { timeAgo } from "../../lib/format";

const ff = "'Manrope', sans-serif";

/** Shown on top of every page while some account needs to be linked again. */
const AccountAlertBanner: React.FC = () => {
  const { broken, relink, notifications } = useAccountAlerts();
  if (broken.length === 0) return null;

  const one = broken.length === 1;
  return (
    <div role="alert" style={{
      maxWidth: "1200px", margin: "0 auto 18px", padding: "12px 14px", borderRadius: "14px",
      background: "var(--danger-bg)", border: "1px solid var(--danger-border)", fontFamily: ff,
      display: "flex", gap: "12px", alignItems: "flex-start", flexWrap: "wrap",
    }}>
      <div style={{
        width: "34px", height: "34px", borderRadius: "10px", flexShrink: 0,
        background: "rgba(239,68,68,0.15)", display: "flex", alignItems: "center", justifyContent: "center",
      }}>
        <Link2Off size={17} color="var(--danger)" />
      </div>
      <div style={{ flex: "1 1 260px", minWidth: 0 }}>
        <p style={{ margin: "0 0 2px", fontSize: "13px", fontWeight: 700, color: "var(--danger)" }}>
          {one ? "1 cuenta desconectada" : `${broken.length} cuentas desconectadas`}
        </p>
        <p style={{ margin: "0 0 8px", fontSize: "12px", color: "var(--text-secondary)", lineHeight: 1.45 }}>
          Epic cerró {one ? "su vínculo" : "el vínculo de estas cuentas"}: no {one ? "puede" : "pueden"} enviar regalos ni aceptar amigos hasta que {one ? "la" : "las"} vuelvas a vincular.
        </p>
        <div style={{ display: "flex", flexWrap: "wrap", gap: "6px" }}>
          {broken.map(acc => (
            <button key={acc.id} onClick={() => relink(acc)}
              title={acc.authError ? `Epic: ${acc.authError}` : undefined}
              style={{
                display: "inline-flex", alignItems: "center", gap: "6px", padding: "5px 10px",
                borderRadius: "8px", border: "1px solid var(--danger-border)", background: "var(--bg-modal)",
                color: "var(--text-primary)", fontSize: "12px", fontWeight: 600, cursor: "pointer", fontFamily: ff,
              }}>
              {acc.displayName}
              {acc.authErrorAt && <span style={{ fontWeight: 400, color: "var(--text-muted)" }}>· {timeAgo(acc.authErrorAt)}</span>}
              <span style={{ color: "var(--danger)", fontWeight: 700 }}>Vincular de nuevo</span>
            </button>
          ))}
        </div>
      </div>
      {notifications.supported && (
        <button
          onClick={notifications.enabled ? notifications.disable : notifications.enable}
          title={notifications.enabled
            ? "Dejar de avisar en el escritorio"
            : "Avisarme con una notificación del sistema cuando una cuenta se desconecte, aunque esta pestaña esté en segundo plano"}
          style={{
            display: "inline-flex", alignItems: "center", gap: "6px", padding: "6px 10px", borderRadius: "8px",
            border: "1px solid var(--border)", background: "transparent", color: "var(--text-secondary)",
            fontSize: "11px", fontWeight: 600, cursor: "pointer", fontFamily: ff, alignSelf: "center",
          }}>
          {notifications.enabled ? <><BellOff size={13} /> Quitar avisos</> : <><Bell size={13} /> Avisarme en el escritorio</>}
        </button>
      )}
    </div>
  );
};

export default AccountAlertBanner;
