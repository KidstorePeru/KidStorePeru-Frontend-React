import React from "react";

interface Props {
  icon: React.ReactNode;
  /** CSS background of the icon tile. */
  gradient: string;
  /** Glow under the icon tile. */
  shadow?: string;
  title: string;
  subtitle?: React.ReactNode;
  /** Buttons shown on the right (they wrap under the title on a phone). */
  actions?: React.ReactNode;
}

/** The title row of a page: icon tile, title and subtitle, and optional actions. */
const PageHeader: React.FC<Props> = ({ icon, gradient, shadow, title, subtitle, actions }) => (
  <div style={{ display: "flex", alignItems: "center", gap: "12px", marginBottom: "18px", flexWrap: "wrap" }}>
    <div style={{
      width: "42px", height: "42px", borderRadius: "12px", flexShrink: 0, background: gradient,
      display: "flex", alignItems: "center", justifyContent: "center", boxShadow: shadow,
    }}>
      {icon}
    </div>
    <div style={{ flex: "1 1 220px", minWidth: 0 }}>
      <h1 style={{ fontFamily: "'ReadexPro', sans-serif", fontSize: "20px", fontWeight: 700, color: "var(--text-primary)", margin: 0 }}>{title}</h1>
      {subtitle && <p style={{ fontSize: "12px", color: "var(--text-muted)", margin: 0, lineHeight: 1.45 }}>{subtitle}</p>}
    </div>
    {actions && <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", alignItems: "center" }}>{actions}</div>}
  </div>
);

export default PageHeader;
