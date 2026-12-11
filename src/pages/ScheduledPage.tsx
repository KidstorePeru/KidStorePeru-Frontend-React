import React, { useCallback, useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { CalendarClock, Loader2, RefreshCw, Bell, BellOff, Gift } from "lucide-react";
import MainContent from "../components/navigation/MainContent";
import PageHeader from "../components/common/PageHeader";
import Notice from "../components/common/Notice";
import ScheduledOrders from "../components/scheduled/ScheduledOrders";
import usePageTitle from "../hooks/usePageTitle";
import { useAccountAlerts } from "../components/accounts/AccountAlerts";
import { apiError, listScheduled, ScheduledGift, ScheduledView } from "../lib/scheduled";

const ff = "'Manrope', sans-serif";
const REFRESH_MS = 20_000;

const TABS: { id: ScheduledView; label: string; empty: string }[] = [
  { id: "active", label: "En espera", empty: "No hay regalos esperando. Cuando un cliente aún no puede recibir un regalo (le faltan las 48 h de amistad o tus cuentas ya usaron sus 5 regalos del día), en la tienda pulsa «Programar envío» y la web lo enviará sola." },
  { id: "attention", label: "Revisar", empty: "Nada que revisar: ningún regalo programado falló." },
  { id: "done", label: "Terminados", empty: "Todavía no hay regalos programados enviados o cancelados." },
  { id: "all", label: "Todos", empty: "Todavía no se programó ningún regalo." },
];

const ScheduledPage: React.FC = () => {
  usePageTitle("Programados");
  const [params, setParams] = useSearchParams();
  const view = (TABS.some(t => t.id === params.get("view")) ? params.get("view") : "active") as ScheduledView;
  const { scheduled, refreshScheduled, notifications } = useAccountAlerts();

  const [items, setItems] = useState<ScheduledGift[]>([]);
  const [counts, setCounts] = useState<{ active: number; failed: number } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: "ok" | "error"; text: string } | null>(null);
  const loadedView = useRef<ScheduledView | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await listScheduled(view);
      setItems(res.items ?? []);
      setCounts({ active: res.active, failed: res.failed });
      setError(null);
      loadedView.current = view;
    } catch (err) {
      setError(apiError(err, "No se pudieron leer los pedidos programados.").text);
    } finally { setLoading(false); }
  }, [view]);

  useEffect(() => {
    load();
    const iv = setInterval(() => { if (document.visibilityState === "visible") load(); }, REFRESH_MS);
    return () => clearInterval(iv);
  }, [load]);

  // A notice says one went out or failed: show it here too.
  const known = useRef(scheduled);
  useEffect(() => {
    if (known.current.active !== scheduled.active || known.current.failed !== scheduled.failed) load();
    known.current = scheduled;
  }, [scheduled, load]);

  const changed = () => { load(); refreshScheduled(); };
  const c = counts ?? scheduled;
  const tab = TABS.find(t => t.id === view)!;
  const stale = loadedView.current !== view;

  return (
    <MainContent>
      <div style={{ width: "100%", maxWidth: "1000px", margin: "0 auto", fontFamily: ff }}>
        <PageHeader
          icon={<CalendarClock size={20} color="#fff" />}
          gradient="linear-gradient(135deg, #0EA5E9 0%, #0369A1 100%)"
          shadow="0 4px 14px rgba(14,165,233,0.35)"
          title="Regalos programados"
          subtitle="La web los envía sola en cuanto una de tus cuentas puede regalarle al cliente (48 h de amistad, regalos y pavos disponibles)"
          actions={<>
            {notifications.supported && (
              <button onClick={notifications.enabled ? notifications.disable : notifications.enable}
                title={notifications.enabled ? "Dejar de avisar en el escritorio" : "Avisarme con una notificación del sistema cuando un regalo programado salga o falle, aunque esta pestaña esté en segundo plano"}
                style={{ display: "inline-flex", alignItems: "center", gap: "6px", padding: "9px 12px", borderRadius: "10px", border: "1px solid var(--border)", background: "var(--bg-modal)", color: "var(--text-secondary)", fontSize: "12px", fontWeight: 600, cursor: "pointer", fontFamily: ff }}>
                {notifications.enabled ? <><BellOff size={14} /> Quitar avisos</> : <><Bell size={14} /> Avisarme en el escritorio</>}
              </button>
            )}
            <button onClick={changed} disabled={loading} aria-label="Actualizar"
              style={{ display: "inline-flex", alignItems: "center", gap: "6px", padding: "9px 12px", borderRadius: "10px", border: "1px solid var(--border)", background: "var(--bg-modal)", color: "var(--text-secondary)", fontSize: "12px", fontWeight: 600, cursor: "pointer", fontFamily: ff }}>
              <RefreshCw size={14} className={loading ? "animate-spin" : undefined} /> Actualizar
            </button>
            <Link to="/gifts" style={{ display: "inline-flex", alignItems: "center", gap: "6px", padding: "9px 14px", borderRadius: "10px", background: "var(--accent)", color: "#fff", fontSize: "13px", fontWeight: 700, textDecoration: "none" }}>
              <Gift size={14} /> Ir a la tienda
            </Link>
          </>}
        />

        <div role="tablist" aria-label="Filtrar pedidos" style={{ display: "flex", gap: "6px", flexWrap: "wrap", marginBottom: "14px" }}>
          {TABS.map(t => {
            const active = t.id === view;
            const n = t.id === "active" ? c.active : t.id === "attention" ? c.failed : 0;
            return (
              <button key={t.id} role="tab" aria-selected={active}
                onClick={() => setParams(t.id === "active" ? {} : { view: t.id }, { replace: true })}
                style={{
                  display: "inline-flex", alignItems: "center", gap: "6px", padding: "8px 13px", borderRadius: "10px", cursor: "pointer", fontFamily: ff,
                  fontSize: "13px", fontWeight: active ? 700 : 500,
                  border: `1px solid ${active ? "var(--accent-border)" : "var(--border)"}`,
                  background: active ? "var(--accent-bg)" : "var(--bg-modal)", color: active ? "var(--accent)" : "var(--text-secondary)",
                }}>
                {t.label}
                {n > 0 && (
                  <span style={{ minWidth: "18px", height: "18px", padding: "0 5px", borderRadius: "9px", fontSize: "10px", fontWeight: 700, display: "inline-flex", alignItems: "center", justifyContent: "center", color: "#fff", background: t.id === "attention" ? "var(--danger)" : "var(--accent)" }}>{n}</span>
                )}
              </button>
            );
          })}
        </div>

        {notice && <Notice type={notice.type} text={notice.text} onClose={() => setNotice(null)} />}
        {error && <Notice type="error" text={error} onClose={() => setError(null)} />}

        {loading && stale ? (
          <div style={{ display: "flex", justifyContent: "center", padding: "50px 0" }}>
            <Loader2 size={24} className="animate-spin" color="var(--accent)" />
          </div>
        ) : items.length === 0 ? (
          <div style={{ background: "var(--bg-modal)", border: "1px dashed var(--border-strong)", borderRadius: "14px", padding: "28px 20px", textAlign: "center" }}>
            <CalendarClock size={26} color="var(--text-muted)" />
            <p style={{ margin: "8px auto 0", maxWidth: "520px", fontSize: "13px", color: "var(--text-secondary)", lineHeight: 1.55 }}>{tab.empty}</p>
          </div>
        ) : (
          <div style={{ opacity: loading ? 0.7 : 1, transition: "opacity 0.15s" }}>
            <ScheduledOrders items={items} onChanged={changed} onNotice={setNotice} />
          </div>
        )}
      </div>
    </MainContent>
  );
};

export default ScheduledPage;
