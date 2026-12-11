import React from "react";
import { motion } from "framer-motion";
import { ShoppingCart, Send, Trash2 } from "lucide-react";
import { ShopEntry } from "../../pages/ProductsPage";
import { useSidebar } from "../navigation/SidebarContext";
import { formatCents, pavosToCents } from "../../lib/pricing";

const ff = "'Manrope', sans-serif";

interface Props {
  items: ShopEntry[];
  onSend: () => void;
  onClear: () => void;
  onRemove: (item: ShopEntry) => void;
}

/** The order being put together: shown at the bottom while it has items. */
const CartBar: React.FC<Props> = ({ items, onSend, onClear, onRemove }) => {
  const { isSidebarOpen, isMobile } = useSidebar();
  if (items.length === 0) return null;
  const pavos = items.reduce((s, i) => s + i.finalPrice, 0);
  const cents = items.reduce((s, i) => s + pavosToCents(i.finalPrice), 0);
  const shown = items.slice(0, isMobile ? 3 : 6);

  return (
    <motion.div
      initial={{ y: 80, opacity: 0 }} animate={{ y: 0, opacity: 1 }}
      role="region" aria-label="Pedido"
      style={{
        position: "fixed", bottom: isMobile ? "8px" : "16px", zIndex: 40,
        left: isMobile ? "8px" : `calc(${isSidebarOpen ? "240px" : "68px"} + 24px)`, right: isMobile ? "8px" : "24px",
        display: "flex", justifyContent: "center", pointerEvents: "none", fontFamily: ff,
      }}>
      <div style={{
        pointerEvents: "auto", width: "100%", maxWidth: "760px", display: "flex", alignItems: "center", gap: "12px",
        flexWrap: "wrap", padding: "10px 12px", borderRadius: "16px",
        background: "var(--bg-modal)", border: "1px solid var(--accent-border)",
        boxShadow: "0 10px 40px rgba(0,0,0,0.35)",
      }}>
        <div style={{ display: "flex", alignItems: "center", gap: "6px", flexShrink: 0 }}>
          <ShoppingCart size={17} color="var(--accent)" />
          <div style={{ display: "flex" }}>
            {shown.map((item, i) => (
              <button key={item.offerId} onClick={() => onRemove(item)} title={`Quitar ${item.itemDisplay.name}`}
                style={{
                  width: "34px", height: "34px", marginLeft: i === 0 ? 0 : "-8px", borderRadius: "9px", padding: 0,
                  border: "2px solid var(--bg-modal)", background: "var(--bg-input)", cursor: "pointer", overflow: "hidden",
                }}>
                <img src={item.itemDisplay.image} alt={item.itemDisplay.name} style={{ width: "100%", height: "100%", objectFit: "contain", display: "block" }} />
              </button>
            ))}
            {items.length > shown.length && (
              <span style={{ marginLeft: "4px", alignSelf: "center", fontSize: "11px", fontWeight: 700, color: "var(--text-muted)" }}>+{items.length - shown.length}</span>
            )}
          </div>
        </div>
        <div style={{ flex: "1 1 140px", minWidth: 0 }}>
          <p style={{ margin: 0, fontSize: "13px", fontWeight: 700, color: "var(--text-primary)" }}>
            {items.length} objeto{items.length === 1 ? "" : "s"} en el pedido
          </p>
          <p style={{ margin: 0, fontSize: "12px", color: "var(--text-muted)" }}>
            {pavos.toLocaleString()} pavos · <span style={{ color: "var(--success)", fontWeight: 700 }}>{formatCents(cents)}</span>
          </p>
        </div>
        <div style={{ display: "flex", gap: "8px", marginLeft: "auto" }}>
          <button onClick={onClear} title="Vaciar el pedido"
            style={{ display: "flex", alignItems: "center", gap: "6px", padding: "9px 12px", borderRadius: "10px", border: "1px solid var(--border)", background: "transparent", color: "var(--text-muted)", fontSize: "12px", cursor: "pointer", fontFamily: ff }}>
            <Trash2 size={13} /> Vaciar
          </button>
          <button onClick={onSend}
            style={{ display: "flex", alignItems: "center", gap: "7px", padding: "9px 16px", borderRadius: "10px", border: "none", background: "var(--accent)", color: "#fff", fontSize: "13px", fontWeight: 700, cursor: "pointer", fontFamily: ff }}>
            <Send size={14} /> Enviar {items.length === 1 ? "regalo" : `${items.length} regalos`}
          </button>
        </div>
      </div>
    </motion.div>
  );
};

export default CartBar;
