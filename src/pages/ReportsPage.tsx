import React, { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { BarChart3, FileSpreadsheet, Loader2, Table2, TrendingUp, TrendingDown, Info, RefreshCw, Users } from "lucide-react";
import MainContent from "../components/navigation/MainContent";
import PageHeader from "../components/common/PageHeader";
import Notice from "../components/common/Notice";
import SalesChart from "../components/reports/SalesChart";
import usePageTitle from "../hooks/usePageTitle";
import { apiError } from "../lib/scheduled";
import { formatCents, RATE_LABEL } from "../lib/pricing";
import {
  autoGroup, fetchSalesReport, fillPeriods, Group, limaKey, periodLongLabel, Preset, presetRange,
  rangeLabel, reportSheets, SalesReport, SalesTotals,
} from "../lib/reports";
import { downloadXlsx } from "../lib/xlsx";

const ff = "'Manrope', sans-serif";
const PREF_KEY = "kidstore-report-preset";

const PRESETS: { id: Preset; label: string }[] = [
  { id: "today", label: "Hoy" },
  { id: "yesterday", label: "Ayer" },
  { id: "7d", label: "7 días" },
  { id: "30d", label: "30 días" },
  { id: "month", label: "Este mes" },
  { id: "lastMonth", label: "Mes pasado" },
  { id: "custom", label: "Elegir fechas" },
];
const GROUPS: { id: Group; label: string }[] = [
  { id: "day", label: "Día" }, { id: "week", label: "Semana" }, { id: "month", label: "Mes" },
];

const readPreset = (): Preset => {
  try {
    const p = localStorage.getItem(PREF_KEY) as Preset | null;
    return p && PRESETS.some(x => x.id === p) ? p : "7d";
  } catch { return "7d"; }
};

const card: React.CSSProperties = {
  background: "var(--bg-modal)", border: "1px solid var(--border)", borderRadius: "16px", padding: "16px",
};
const cardTitle: React.CSSProperties = {
  margin: 0, fontSize: "14px", fontWeight: 700, color: "var(--text-primary)", fontFamily: "'ReadexPro',sans-serif",
};
const num: React.CSSProperties = { fontVariantNumeric: "tabular-nums" };

/** "▲ 12 %" against the period before; up is good for sales. */
const Delta: React.FC<{ cur: number; prev: number | undefined; label: string }> = ({ cur, prev, label }) => {
  if (prev === undefined) return null;
  if (prev === 0) {
    return cur > 0
      ? <p style={{ margin: "4px 0 0", fontSize: "11px", color: "var(--text-muted)" }}>Sin ventas {label.replace(/^vs\. /, "")}</p>
      : null;
  }
  const pct = Math.round(((cur - prev) / prev) * 100);
  const up = pct > 0;
  const flat = pct === 0;
  const color = flat ? "var(--text-muted)" : up ? "var(--success)" : "var(--danger)";
  return (
    <p style={{ margin: "4px 0 0", fontSize: "11px", color: "var(--text-muted)", display: "flex", alignItems: "center", gap: "4px", flexWrap: "wrap" }}>
      <span style={{ display: "inline-flex", alignItems: "center", gap: "3px", color, fontWeight: 700 }}>
        {!flat && (up ? <TrendingUp size={12} /> : <TrendingDown size={12} />)}
        {flat ? "Igual" : `${up ? "+" : "−"}${Math.abs(pct)} %`}
      </span>
      {label}
    </p>
  );
};

/** One named share: name, figure, and a thin bar of its part of the total. */
const MeterRow: React.FC<{ name: React.ReactNode; sub: string; cents: number; total: number }> = ({ name, sub, cents, total }) => {
  const share = total > 0 ? cents / total : 0;
  return (
    <div style={{ padding: "9px 0", borderBottom: "1px solid var(--border)" }}>
      <div style={{ display: "flex", alignItems: "baseline", gap: "10px" }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: "13px", fontWeight: 700, color: "var(--text-primary)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{name}</div>
          <div style={{ fontSize: "11px", color: "var(--text-muted)" }}>{sub}</div>
        </div>
        <div style={{ textAlign: "right", flexShrink: 0 }}>
          <div style={{ ...num, fontSize: "13px", fontWeight: 700, color: "var(--text-primary)" }}>{formatCents(cents)}</div>
          <div style={{ ...num, fontSize: "11px", color: "var(--text-muted)" }}>{Math.round(share * 100)} %</div>
        </div>
      </div>
      <div style={{ marginTop: "6px", height: "8px", borderRadius: "4px", background: "var(--accent-bg)", overflow: "hidden" }}
        role="presentation">
        <div style={{ width: `${Math.max(share > 0 ? 1.5 : 0, share * 100)}%`, height: "100%", borderRadius: "4px", background: "var(--accent)" }} />
      </div>
    </div>
  );
};

const plural = (n: number, one: string, many: string) => `${n.toLocaleString("es-PE")} ${n === 1 ? one : many}`;

const ReportsPage: React.FC = () => {
  usePageTitle("Reportes");
  const [preset, setPreset] = useState<Preset>(readPreset);
  const [custom, setCustom] = useState(() => {
    const now = Date.now();
    return { from: limaKey(now - 6 * 86_400_000), to: limaKey(now) };
  });
  const [groupChoice, setGroupChoice] = useState<Group | null>(null);
  const [worker, setWorker] = useState("");
  const [tick, setTick] = useState(0);

  const [report, setReport] = useState<SalesReport | null>(null);
  const [prev, setPrev] = useState<SalesTotals | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [showTable, setShowTable] = useState(false);
  const [workerOptions, setWorkerOptions] = useState<{ id: string; name: string }[]>([]);

  const range = useMemo(
    () => presetRange(preset, Date.now(), custom),
    // tick: "Actualizar" recomputes "now"
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [preset, custom.from, custom.to, tick]);
  const group: Group = groupChoice ?? autoGroup(range.from, range.to);
  const customInvalid = preset === "custom" && (!custom.from || !custom.to || custom.from > custom.to);

  useEffect(() => {
    if (customInvalid) return;
    let cancelled = false;
    setLoading(true); setError(null);
    Promise.all([
      fetchSalesReport({ from: range.from, to: range.to, group, worker }),
      fetchSalesReport({ from: range.prevFrom, to: range.prevTo, group, worker }).then(r => r.totals).catch(() => null),
    ]).then(([cur, before]) => {
      if (cancelled) return;
      setReport(cur);
      setPrev(before);
      if (!worker) setWorkerOptions(cur.workers.map(w => ({ id: w.userId ?? "none", name: w.name || "Sin registro (ventas anteriores)" })));
    }).catch(err => {
      if (cancelled) return;
      const e = apiError(err, "No se pudo calcular el reporte.");
      setError(e.details ? `${e.text} (${e.details})` : e.text);
    }).finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [range, group, worker, customInvalid]);

  const choosePreset = (p: Preset) => {
    setPreset(p);
    setGroupChoice(null);
    try { localStorage.setItem(PREF_KEY, p); } catch { /* storage blocked */ }
  };

  const periods = useMemo(
    () => (report ? fillPeriods(report.periods, range.from, range.to, group) : []),
    [report, range, group]);

  const exportExcel = async () => {
    if (exporting) return;
    setExporting(true); setError(null);
    try {
      const full = await fetchSalesReport({ from: range.from, to: range.to, group, worker, rows: true });
      const workerName = worker ? workerOptions.find(w => w.id === worker)?.name : undefined;
      const sheets = reportSheets(full, { from: range.from, to: range.to, workerName });
      const a = limaKey(range.from.getTime());
      const b = limaKey(range.to.getTime() - 1);
      downloadXlsx(a === b ? `ventas-kidstore_${a}` : `ventas-kidstore_${a}_a_${b}`, sheets);
    } catch (err) {
      const e = apiError(err, "No se pudo exportar el reporte.");
      setError(e.text);
    } finally { setExporting(false); }
  };

  const t = report?.totals;
  const noSales = !!t && t.gifts === 0;
  const unrecorded = report?.workers.find(w => !w.userId);

  const chip = (active: boolean): React.CSSProperties => ({
    padding: "7px 12px", borderRadius: "9px", fontSize: "12px", fontWeight: active ? 700 : 500, cursor: "pointer", fontFamily: ff,
    border: `1px solid ${active ? "var(--accent-border)" : "var(--border)"}`,
    background: active ? "var(--accent-bg)" : "var(--bg-modal)", color: active ? "var(--accent)" : "var(--text-secondary)",
  });
  const input: React.CSSProperties = {
    padding: "7px 9px", borderRadius: "9px", border: "1px solid var(--border)", background: "var(--bg-input)",
    color: "var(--text-primary)", fontSize: "12px", fontFamily: ff, colorScheme: "light dark",
  };

  return (
    <MainContent>
      <div style={{ width: "100%", maxWidth: "1150px", margin: "0 auto", fontFamily: ff }}>
        <PageHeader
          icon={<BarChart3 size={20} color="#fff" />}
          gradient="linear-gradient(135deg, #8B5CF6 0%, #6D28D9 100%)"
          shadow="0 4px 14px rgba(139,92,246,0.35)"
          title="Reportes de ventas"
          subtitle="Lo vendido en soles por día, semana o mes, por trabajador y por cuenta (hora de Perú)"
          actions={<>
            <button onClick={() => setTick(x => x + 1)} disabled={loading} title="Volver a calcular con las últimas ventas"
              style={{ ...chip(false), display: "inline-flex", alignItems: "center", gap: "6px", padding: "9px 12px", opacity: loading ? 0.6 : 1 }}>
              <RefreshCw size={14} className={loading ? "animate-spin" : undefined} /> Actualizar
            </button>
            <button onClick={exportExcel} disabled={exporting || loading || noSales || customInvalid}
              title={noSales ? "No hay ventas en este periodo" : "Descarga un Excel con cada venta y los totales"}
              style={{ display: "inline-flex", alignItems: "center", gap: "7px", padding: "9px 14px", borderRadius: "10px", border: "none", background: "#16a34a", color: "#fff", fontSize: "13px", fontWeight: 700, fontFamily: ff, cursor: exporting || noSales ? "not-allowed" : "pointer", opacity: exporting || loading || noSales || customInvalid ? 0.6 : 1 }}>
              {exporting ? <Loader2 size={15} className="animate-spin" /> : <FileSpreadsheet size={15} />} {exporting ? "Preparando..." : "Exportar a Excel"}
            </button>
          </>}
        />

        {/* Filters: one row above everything they scope */}
        <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", alignItems: "center", marginBottom: "14px" }}>
          <div role="group" aria-label="Periodo" style={{ display: "flex", flexWrap: "wrap", gap: "6px" }}>
            {PRESETS.map(p => (
              <button key={p.id} onClick={() => choosePreset(p.id)} aria-pressed={preset === p.id} style={chip(preset === p.id)}>{p.label}</button>
            ))}
          </div>
          {preset === "custom" && (
            <div style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
              <label style={{ fontSize: "12px", color: "var(--text-muted)" }}>
                Desde <input type="date" value={custom.from} max={custom.to || undefined} onChange={e => { setCustom(c => ({ ...c, from: e.target.value })); setGroupChoice(null); }} style={input} />
              </label>
              <label style={{ fontSize: "12px", color: "var(--text-muted)" }}>
                hasta <input type="date" value={custom.to} min={custom.from || undefined} onChange={e => { setCustom(c => ({ ...c, to: e.target.value })); setGroupChoice(null); }} style={input} />
              </label>
            </div>
          )}
          <div role="group" aria-label="Agrupar por" style={{ display: "flex", gap: "3px", background: "var(--bg-input)", border: "1px solid var(--border)", borderRadius: "10px", padding: "3px" }}>
            {GROUPS.map(g => (
              <button key={g.id} onClick={() => setGroupChoice(g.id)} aria-pressed={group === g.id}
                style={{ padding: "5px 10px", borderRadius: "7px", border: "none", cursor: "pointer", fontSize: "12px", fontFamily: ff, fontWeight: group === g.id ? 700 : 500, background: group === g.id ? "var(--bg-surface)" : "transparent", color: group === g.id ? "var(--text-primary)" : "var(--text-muted)", boxShadow: group === g.id ? "0 1px 3px rgba(0,0,0,0.12)" : "none" }}>
                {g.label}
              </button>
            ))}
          </div>
          {(workerOptions.length > 1 || worker) && (
            <label style={{ display: "inline-flex", alignItems: "center", gap: "6px", fontSize: "12px", color: "var(--text-muted)" }}>
              <Users size={14} />
              <select value={worker} onChange={e => setWorker(e.target.value)} aria-label="Trabajador" style={{ ...input, paddingRight: "24px" }}>
                <option value="">Todos los trabajadores</option>
                {workerOptions.map(w => <option key={w.id} value={w.id}>{w.name}</option>)}
              </select>
            </label>
          )}
        </div>

        {customInvalid && <Notice type="error" text="Elige una fecha inicial y una final (la inicial antes que la final)." />}
        {error && <Notice type="error" text={error} onClose={() => setError(null)} />}

        {report && t && (
          <div style={{ opacity: loading ? 0.55 : 1, transition: "opacity 0.15s" }} aria-busy={loading}>
            <p style={{ margin: "0 0 10px", fontSize: "12px", color: "var(--text-muted)" }}>
              {rangeLabel(range.from, range.to)}
              {worker && <> · solo <strong style={{ color: "var(--text-secondary)" }}>{workerOptions.find(w => w.id === worker)?.name ?? "un trabajador"}</strong></>}
            </p>

            {/* Figures */}
            <div style={{ display: "flex", flexWrap: "wrap", gap: "10px", marginBottom: "12px" }}>
              <div style={{ ...card, flex: "2 1 260px" }}>
                <p style={{ margin: 0, fontSize: "12px", fontWeight: 600, color: "var(--text-secondary)" }}>Ventas</p>
                <p style={{ margin: "2px 0 0", fontSize: "40px", lineHeight: 1.1, fontWeight: 800, color: "var(--text-primary)", letterSpacing: "-0.02em" }}>{formatCents(t.cents)}</p>
                <Delta cur={t.cents} prev={prev?.cents} label={range.prevLabel} />
              </div>
              {[
                { label: "Regalos vendidos", value: t.gifts.toLocaleString("es-PE"), cur: t.gifts, prev: prev?.gifts },
                { label: "Clientes", value: t.customers.toLocaleString("es-PE"), cur: t.customers, prev: prev?.customers },
                { label: "Ticket promedio", value: t.gifts ? formatCents(Math.round(t.cents / t.gifts)) : "—", cur: undefined, prev: undefined },
                { label: "Pavos regalados", value: t.pavos.toLocaleString("es-PE"), cur: undefined, prev: undefined },
              ].map(k => (
                <div key={k.label} style={{ ...card, flex: "1 1 150px" }}>
                  <p style={{ margin: 0, fontSize: "12px", fontWeight: 600, color: "var(--text-secondary)" }}>{k.label}</p>
                  <p style={{ margin: "2px 0 0", fontSize: "24px", fontWeight: 800, color: "var(--text-primary)" }}>{k.value}</p>
                  {k.cur !== undefined && <Delta cur={k.cur} prev={k.prev} label={range.prevLabel} />}
                </div>
              ))}
            </div>

            {(t.unpriced > 0 || t.gameGifts > 0) && (
              <div style={{ display: "flex", gap: "8px", alignItems: "flex-start", padding: "9px 12px", borderRadius: "10px", background: "var(--bg-card)", border: "1px solid var(--border)", marginBottom: "12px", fontSize: "12px", color: "var(--text-secondary)", lineHeight: 1.5 }}>
                <Info size={14} style={{ flexShrink: 0, marginTop: "2px", color: "var(--text-muted)" }} />
                <span>
                  {t.unpriced > 0 && <>{plural(t.unpriced, "venta antigua no tenía", "ventas antiguas no tenían")} su precio guardado: se {t.unpriced === 1 ? "calculó" : "calcularon"} con la tarifa actual ({RATE_LABEL}). </>}
                  {t.gameGifts > 0 && <>{plural(t.gameGifts, "regalo enviado desde el juego no cuenta", "regalos enviados desde el juego no cuentan")} como venta.</>}
                </span>
              </div>
            )}

            {/* Over time */}
            {periods.length > 1 && (
              <div style={{ ...card, marginBottom: "12px" }}>
                <div style={{ display: "flex", alignItems: "center", gap: "10px", marginBottom: "10px", flexWrap: "wrap" }}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <h2 style={cardTitle}>Ventas por {group === "day" ? "día" : group === "week" ? "semana" : "mes"}</h2>
                    <p style={{ margin: 0, fontSize: "11px", color: "var(--text-muted)" }}>En soles{group === "week" ? " · semanas de lunes a domingo" : ""}</p>
                  </div>
                  {!noSales && (
                    <button onClick={() => setShowTable(s => !s)} aria-pressed={showTable}
                      style={{ ...chip(showTable), display: "inline-flex", alignItems: "center", gap: "6px" }}>
                      {showTable ? <BarChart3 size={13} /> : <Table2 size={13} />} {showTable ? "Ver gráfico" : "Ver tabla"}
                    </button>
                  )}
                </div>
                {noSales ? (
                  <p style={{ margin: "18px 0", textAlign: "center", fontSize: "13px", color: "var(--text-muted)" }}>No hubo ventas en este periodo.</p>
                ) : showTable ? (
                  <div style={{ overflowX: "auto", maxHeight: "340px", overflowY: "auto" }}>
                    <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "12px" }}>
                      <thead>
                        <tr style={{ color: "var(--text-muted)", textAlign: "left" }}>
                          <th style={{ padding: "6px 8px", fontWeight: 600 }}>Periodo</th>
                          <th style={{ padding: "6px 8px", fontWeight: 600, textAlign: "right" }}>Regalos</th>
                          <th style={{ padding: "6px 8px", fontWeight: 600, textAlign: "right" }}>Pavos</th>
                          <th style={{ padding: "6px 8px", fontWeight: 600, textAlign: "right" }}>Ventas</th>
                        </tr>
                      </thead>
                      <tbody>
                        {periods.map(p => (
                          <tr key={p.period} style={{ borderTop: "1px solid var(--border)", color: p.gifts ? "var(--text-primary)" : "var(--text-muted)" }}>
                            <td style={{ padding: "6px 8px" }}>{periodLongLabel(p.period, group)}</td>
                            <td style={{ ...num, padding: "6px 8px", textAlign: "right" }}>{p.gifts}</td>
                            <td style={{ ...num, padding: "6px 8px", textAlign: "right" }}>{p.pavos.toLocaleString("es-PE")}</td>
                            <td style={{ ...num, padding: "6px 8px", textAlign: "right", fontWeight: 700 }}>{formatCents(p.cents)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <SalesChart periods={periods} group={group} />
                )}
              </div>
            )}

            {!noSales && (
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", gap: "12px" }}>
                <div style={card}>
                  <h2 style={cardTitle}>Por trabajador</h2>
                  <p style={{ margin: "0 0 4px", fontSize: "11px", color: "var(--text-muted)" }}>Quién envió cada regalo desde la web</p>
                  {report.workers.map(w => (
                    <MeterRow key={w.userId ?? "none"} cents={w.cents} total={t.cents}
                      name={w.name || <span style={{ color: "var(--text-muted)" }}>Sin registro</span>}
                      sub={`${plural(w.gifts, "regalo", "regalos")} · ${plural(w.customers, "cliente", "clientes")}`} />
                  ))}
                  {unrecorded && (
                    <p style={{ margin: "8px 0 0", fontSize: "11px", color: "var(--text-muted)", lineHeight: 1.45 }}>
                      «Sin registro»: ventas de antes de que la web guardara quién envía cada regalo.
                    </p>
                  )}
                </div>

                <div style={card}>
                  <h2 style={cardTitle}>Por cuenta de Fortnite</h2>
                  <p style={{ margin: "0 0 4px", fontSize: "11px", color: "var(--text-muted)" }}>Desde qué cuenta salió cada regalo</p>
                  {report.accounts.map(a => (
                    <MeterRow key={a.accountId} cents={a.cents} total={t.cents} name={a.name}
                      sub={`${plural(a.gifts, "regalo", "regalos")} · ${a.pavos.toLocaleString("es-PE")} pavos`} />
                  ))}
                </div>

                <div style={card}>
                  <h2 style={cardTitle}>Mejores clientes</h2>
                  <p style={{ margin: "0 0 6px", fontSize: "11px", color: "var(--text-muted)" }}>Los que más compraron en el periodo</p>
                  <ol style={{ listStyle: "none", margin: 0, padding: 0 }}>
                    {report.customers.map((c, i) => (
                      <li key={c.id} style={{ display: "flex", alignItems: "center", gap: "10px", padding: "8px 0", borderBottom: "1px solid var(--border)" }}>
                        <span style={{ ...num, width: "20px", fontSize: "12px", fontWeight: 700, color: "var(--text-muted)", textAlign: "right" }}>{i + 1}</span>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <Link to={`/customers/${c.id}`} style={{ fontSize: "13px", fontWeight: 700, color: "var(--accent)", textDecoration: "none", display: "block", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                            {c.name || "Sin nombre"}
                          </Link>
                          <span style={{ fontSize: "11px", color: "var(--text-muted)" }}>{plural(c.gifts, "regalo", "regalos")}</span>
                        </div>
                        <span style={{ ...num, fontSize: "13px", fontWeight: 700, color: "var(--text-primary)" }}>{formatCents(c.cents)}</span>
                      </li>
                    ))}
                  </ol>
                </div>

                <div style={card}>
                  <h2 style={cardTitle}>Objetos más vendidos</h2>
                  <p style={{ margin: "0 0 6px", fontSize: "11px", color: "var(--text-muted)" }}>Por cantidad de regalos</p>
                  <ol style={{ listStyle: "none", margin: 0, padding: 0 }}>
                    {report.items.map(it => (
                      <li key={it.name} style={{ display: "flex", alignItems: "center", gap: "10px", padding: "7px 0", borderBottom: "1px solid var(--border)" }}>
                        {it.image
                          ? <img src={it.image} alt="" loading="lazy" style={{ width: "34px", height: "34px", objectFit: "contain", borderRadius: "8px", background: "var(--bg-input)", flexShrink: 0 }} />
                          : <span style={{ width: "34px", height: "34px", borderRadius: "8px", background: "var(--bg-input)", flexShrink: 0 }} />}
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ fontSize: "13px", fontWeight: 700, color: "var(--text-primary)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{it.name}</div>
                          <span style={{ fontSize: "11px", color: "var(--text-muted)" }}>{plural(it.gifts, "vendido", "vendidos")}</span>
                        </div>
                        <span style={{ ...num, fontSize: "13px", fontWeight: 700, color: "var(--text-primary)" }}>{formatCents(it.cents)}</span>
                      </li>
                    ))}
                  </ol>
                </div>
              </div>
            )}
          </div>
        )}

        {!report && loading && !error && (
          <div style={{ display: "flex", justifyContent: "center", padding: "60px 0" }}>
            <Loader2 size={26} className="animate-spin" color="var(--accent)" />
          </div>
        )}
      </div>
    </MainContent>
  );
};

export default ReportsPage;
