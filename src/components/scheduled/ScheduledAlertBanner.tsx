import React from "react";
import { Link, useLocation } from "react-router-dom";
import { CalendarX } from "lucide-react";
import { useAccountAlerts } from "../accounts/AccountAlerts";

/**
 * Shown on top of every page while some scheduled gift could not be sent: a
 * person has to look at it (retry, cancel, or send it another way).
 */
const ScheduledAlertBanner: React.FC = () => {
  const { scheduled } = useAccountAlerts();
  const { pathname } = useLocation();
  if (scheduled.failed === 0 || pathname === "/scheduled") return null;
  const one = scheduled.failed === 1;
  return (
    <div role="alert" style={{
      maxWidth: "1200px", margin: "0 auto 14px", padding: "10px 14px", borderRadius: "12px",
      background: "var(--danger-bg)", border: "1px solid var(--danger-border)", fontFamily: "'Manrope', sans-serif",
      display: "flex", gap: "10px", alignItems: "center", flexWrap: "wrap",
    }}>
      <CalendarX size={17} color="var(--danger)" style={{ flexShrink: 0 }} />
      <span style={{ flex: "1 1 220px", fontSize: "13px", color: "var(--text-primary)" }}>
        <strong style={{ color: "var(--danger)" }}>{one ? "1 regalo programado" : `${scheduled.failed} regalos programados`}</strong>{" "}
        no se {one ? "pudo" : "pudieron"} enviar: {one ? "revísalo" : "revísalos"} para reintentar o cancelar.
      </span>
      <Link to="/scheduled?view=attention" style={{ padding: "6px 12px", borderRadius: "8px", background: "var(--danger)", color: "#fff", fontSize: "12px", fontWeight: 700, textDecoration: "none" }}>
        Revisar
      </Link>
    </div>
  );
};

export default ScheduledAlertBanner;
