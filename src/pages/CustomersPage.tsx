import React, { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Contact, Search, Loader2, StickyNote, CalendarClock, RefreshCw, ChevronRight } from "lucide-react";
import MainContent from "../components/navigation/MainContent";
import PageHeader from "../components/common/PageHeader";
import Notice from "../components/common/Notice";
import usePageTitle from "../hooks/usePageTitle";
import { CustomerRow, fetchCustomers, initial } from "../lib/customers";
import { apiError } from "../lib/scheduled";
import { formatCents } from "../lib/pricing";
import { timeAgo } from "../lib/format";

const ff = "'Manrope', sans-serif";
const PAGE = 100;

type Sort = "recent" | "spent" | "gifts" | "name";
type Only = "all" | "pending" | "notes";

const SORTS: { id: Sort; label: string }[] = [
  { id: "recent", label: "Última compra" },
  { id: "spent", label: "Más gastado" },
  { id: "gifts", label: "Más regalos" },
  { id: "name", label: "Nombre" },
];

const time = (iso: string | null) => (iso ? new Date(iso).getTime() : 0);
const fold = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

const CustomersPage: React.FC = () => {
  usePageTitle("Clientes");
  const [list, setList] = useState<CustomerRow[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<Sort>("recent");
  const [only, setOnly] = useState<Only>("all");
  const [shown, setShown] = useState(PAGE);

  const load = async () => {
    setLoading(true);
    try {
      setList(await fetchCustomers());
      setError(null);
    } catch (err) {
      setError(apiError(err, "No se pudo leer la lista de clientes.").text);
    } finally { setLoading(false); }
  };
  useEffect(() => { load(); }, []);
  useEffect(() => { setShown(PAGE); }, [q, sort, only]);

  const filtered = useMemo(() => {
    if (!list) return [];
    const needle = fold(q.trim());
    const hex = q.trim().toLowerCase().replace(/-/g, "");
    const out = list.filter(c =>
      (only === "all" || (only === "pending" ? c.pending > 0 : c.hasNote)) &&
      (!needle || fold(c.name).includes(needle) || (hex.length >= 6 && c.id.includes(hex))));
    out.sort((a, b) => {
      switch (sort) {
        case "spent": return b.cents - a.cents || b.gifts - a.gifts;
        case "gifts": return b.gifts - a.gifts || b.cents - a.cents;
        case "name": return a.name.localeCompare(b.name, "es", { sensitivity: "base" });
        // customers whose first order is still scheduled are the newest
        default: return (b.lastAt ? time(b.lastAt) : Infinity) - (a.lastAt ? time(a.lastAt) : Infinity) || a.name.localeCompare(b.name);
      }
    });
    return out;
  }, [list, q, sort, only]);

  const totals = useMemo(() => ({
    customers: list?.length ?? 0,
    cents: (list ?? []).reduce((s, c) => s + c.cents, 0),
    pending: (list ?? []).filter(c => c.pending > 0).length,
    notes: (list ?? []).filter(c => c.hasNote).length,
  }), [list]);

  const chip = (active: boolean): React.CSSProperties => ({
    display: "inline-flex", alignItems: "center", gap: "5px", padding: "7px 11px", borderRadius: "9px", fontSize: "12px",
    fontWeight: active ? 700 : 500, cursor: "pointer", fontFamily: ff,
    border: `1px solid ${active ? "var(--accent-border)" : "var(--border)"}`,
    background: active ? "var(--accent-bg)" : "var(--bg-modal)", color: active ? "var(--accent)" : "var(--text-secondary)",
  });

  return (
    <MainContent>
      <div style={{ width: "100%", maxWidth: "1000px", margin: "0 auto", fontFamily: ff }}>
        <PageHeader
          icon={<Contact size={20} color="#fff" />}
          gradient="linear-gradient(135deg, #EC4899 0%, #BE185D 100%)"
          shadow="0 4px 14px rgba(236,72,153,0.35)"
          title="Clientes"
          subtitle="Todo lo que compró cada cliente, en soles, sus pedidos programados y qué cuentas tiene agregadas"
          actions={
            <button onClick={load} disabled={loading}
              style={{ ...chip(false), padding: "9px 12px", opacity: loading ? 0.6 : 1 }}>
              <RefreshCw size={14} className={loading ? "animate-spin" : undefined} /> Actualizar
            </button>
          }
        />

        {error && <Notice type="error" text={error} onClose={() => setError(null)} />}

        <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", alignItems: "center", marginBottom: "12px" }}>
          <div style={{ position: "relative", flex: "1 1 240px" }}>
            <Search size={14} color="var(--text-muted)" style={{ position: "absolute", left: "11px", top: "50%", transform: "translateY(-50%)", pointerEvents: "none" }} />
            <input value={q} onChange={e => setQ(e.target.value)} placeholder="Buscar por nombre o ID de Epic..." aria-label="Buscar cliente"
              style={{ width: "100%", padding: "9px 12px 9px 32px", borderRadius: "10px", background: "var(--bg-input)", border: "1px solid var(--border)", color: "var(--text-primary)", fontSize: "13px", fontFamily: ff, outline: "none" }}
              onFocus={e => (e.target.style.borderColor = "var(--accent)")}
              onBlur={e => (e.target.style.borderColor = "var(--border)")} />
          </div>
          <select value={sort} onChange={e => setSort(e.target.value as Sort)} aria-label="Ordenar"
            style={{ padding: "9px 10px", borderRadius: "10px", background: "var(--bg-input)", border: "1px solid var(--border)", color: "var(--text-primary)", fontSize: "12px", fontFamily: ff }}>
            {SORTS.map(s => <option key={s.id} value={s.id}>Ordenar: {s.label}</option>)}
          </select>
          <div role="group" aria-label="Mostrar" style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
            <button style={chip(only === "all")} aria-pressed={only === "all"} onClick={() => setOnly("all")}>Todos</button>
            <button style={chip(only === "pending")} aria-pressed={only === "pending"} onClick={() => setOnly("pending")}>
              <CalendarClock size={13} /> Con programados{totals.pending ? ` (${totals.pending})` : ""}
            </button>
            <button style={chip(only === "notes")} aria-pressed={only === "notes"} onClick={() => setOnly("notes")}>
              <StickyNote size={13} /> Con nota{totals.notes ? ` (${totals.notes})` : ""}
            </button>
          </div>
        </div>

        {list && (
          <p style={{ margin: "0 0 10px", fontSize: "12px", color: "var(--text-muted)" }}>
            {filtered.length === list.length
              ? `${totals.customers.toLocaleString("es-PE")} cliente${totals.customers === 1 ? "" : "s"} · ${formatCents(totals.cents)} en total`
              : `${filtered.length.toLocaleString("es-PE")} de ${totals.customers.toLocaleString("es-PE")} clientes`}
          </p>
        )}

        {!list && loading ? (
          <div style={{ display: "flex", justifyContent: "center", padding: "50px 0" }}><Loader2 size={24} className="animate-spin" color="var(--accent)" /></div>
        ) : list && filtered.length === 0 ? (
          <div style={{ background: "var(--bg-modal)", border: "1px dashed var(--border-strong)", borderRadius: "14px", padding: "26px 20px", textAlign: "center", fontSize: "13px", color: "var(--text-secondary)" }}>
            {list.length === 0 ? "Todavía no hay clientes: aparecen aquí al enviarles su primer regalo." : "Ningún cliente coincide con la búsqueda."}
          </div>
        ) : (
          <div style={{ background: "var(--bg-modal)", border: "1px solid var(--border)", borderRadius: "14px", overflow: "hidden" }}>
            {filtered.slice(0, shown).map((c, i) => (
              <Link key={c.id} to={`/customers/${c.id}`} className="kid-focus-ring"
                style={{ display: "flex", alignItems: "center", gap: "12px", padding: "11px 14px", textDecoration: "none", borderTop: i ? "1px solid var(--border)" : "none", color: "inherit" }}
                onMouseEnter={e => (e.currentTarget.style.background = "var(--bg-card-hover)")}
                onMouseLeave={e => (e.currentTarget.style.background = "transparent")}>
                <span aria-hidden="true" style={{ width: "34px", height: "34px", borderRadius: "10px", flexShrink: 0, background: "var(--accent-bg)", color: "var(--accent)", display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 800, fontSize: "14px" }}>
                  {initial(c.name)}
                </span>
                <div style={{ flex: "1 1 auto", minWidth: 0 }}>
                  <p style={{ margin: 0, fontSize: "14px", fontWeight: 700, color: "var(--text-primary)", display: "flex", alignItems: "center", gap: "6px", minWidth: 0 }}>
                    <span style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{c.name || "Sin nombre"}</span>
                    {c.hasNote && <StickyNote size={13} color="var(--warning)" aria-label="Tiene nota" style={{ flexShrink: 0 }} />}
                    {c.pending > 0 && (
                      <span title={`${c.pending} regalo(s) programado(s)`} style={{ display: "inline-flex", alignItems: "center", gap: "3px", padding: "1px 7px", borderRadius: "6px", fontSize: "10px", fontWeight: 700, color: "var(--accent)", background: "var(--accent-bg)", border: "1px solid var(--accent-border)", flexShrink: 0 }}>
                        <CalendarClock size={11} /> {c.pending}
                      </span>
                    )}
                  </p>
                  <p style={{ margin: 0, fontSize: "11px", color: "var(--text-muted)" }}>
                    {c.gifts > 0
                      ? <>{c.gifts} regalo{c.gifts === 1 ? "" : "s"} · última compra {timeAgo(c.lastAt)}</>
                      : "Aún sin compras (tiene un pedido programado)"}
                  </p>
                </div>
                <div style={{ textAlign: "right", flexShrink: 0 }}>
                  <p style={{ margin: 0, fontSize: "14px", fontWeight: 800, color: "var(--text-primary)", fontVariantNumeric: "tabular-nums" }}>{formatCents(c.cents)}</p>
                  <p style={{ margin: 0, fontSize: "11px", color: "var(--text-muted)", fontVariantNumeric: "tabular-nums" }}>{c.pavos.toLocaleString("es-PE")} pavos</p>
                </div>
                <ChevronRight size={16} color="var(--text-muted)" style={{ flexShrink: 0 }} />
              </Link>
            ))}
            {filtered.length > shown && (
              <button onClick={() => setShown(s => s + PAGE)}
                style={{ width: "100%", padding: "11px", border: "none", borderTop: "1px solid var(--border)", background: "transparent", color: "var(--accent)", fontSize: "13px", fontWeight: 700, cursor: "pointer", fontFamily: ff }}>
                Mostrar más ({(filtered.length - shown).toLocaleString("es-PE")} restantes)
              </button>
            )}
          </div>
        )}
      </div>
    </MainContent>
  );
};

export default CustomersPage;
