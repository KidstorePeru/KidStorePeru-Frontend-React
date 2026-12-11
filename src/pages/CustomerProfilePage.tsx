import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  ArrowLeft, Gift, UserSearch, Copy, Check, Loader2, StickyNote, Save, Gamepad2, CalendarClock, History, Info, RefreshCw,
} from "lucide-react";
import MainContent from "../components/navigation/MainContent";
import Notice from "../components/common/Notice";
import StatusBadge from "../components/accounts/FriendStatusBadge";
import ScheduledOrders from "../components/scheduled/ScheduledOrders";
import usePageTitle from "../hooks/usePageTitle";
import useNow from "../hooks/useNow";
import { useAccountAlerts } from "../components/accounts/AccountAlerts";
import { CustomerProfile, fetchCustomer, initial, saveCustomerNote } from "../lib/customers";
import { apiError } from "../lib/scheduled";
import { formatCents } from "../lib/pricing";
import { shortDateTime, timeAgo } from "../lib/format";
import { saleCents, transactionKind } from "../components/orders/types";
import { VBUCK_ICON } from "../lib/assets";

const ff = "'Manrope', sans-serif";
const NOTE_MAX = 1000;
const HISTORY_PAGE = 50;

const card: React.CSSProperties = { background: "var(--bg-modal)", border: "1px solid var(--border)", borderRadius: "16px", padding: "16px" };
const h2: React.CSSProperties = { margin: 0, fontSize: "15px", fontWeight: 700, color: "var(--text-primary)", fontFamily: "'ReadexPro',sans-serif", display: "flex", alignItems: "center", gap: "8px" };

const longDate = (iso: string | null) =>
  iso ? new Date(iso).toLocaleDateString("es-PE", { day: "numeric", month: "short", year: "numeric", timeZone: "America/Lima" }) : "—";
const timeOf = (iso: string) =>
  new Date(iso).toLocaleTimeString("es-PE", { hour: "2-digit", minute: "2-digit", timeZone: "America/Lima" });

const CustomerProfilePage: React.FC = () => {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const now = useNow();
  const { refreshScheduled } = useAccountAlerts();

  const [data, setData] = useState<CustomerProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: "ok" | "error"; text: string } | null>(null);
  const [note, setNote] = useState("");
  const [savingNote, setSavingNote] = useState(false);
  const [copied, setCopied] = useState(false);
  const [historyShown, setHistoryShown] = useState(HISTORY_PAGE);
  const [showAllAccounts, setShowAllAccounts] = useState(false);

  usePageTitle(data?.customer.name ? `${data.customer.name} · Clientes` : "Cliente");

  const load = useCallback(async (quiet = false) => {
    if (!quiet) setLoading(true);
    try {
      const p = await fetchCustomer(id);
      setData(p);
      setNote(prev => (quiet ? prev : p.note.text));
      setError(null);
    } catch (err) {
      setError(apiError(err, "No se pudo leer el cliente.").text);
    } finally { setLoading(false); }
  }, [id]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { setHistoryShown(HISTORY_PAGE); setShowAllAccounts(false); }, [id]);

  const c = data?.customer;
  const name = c?.name || "Cliente";
  const otherNames = (c?.names ?? []).filter(n => n && n !== c?.name);

  const accounts = useMemo(() => {
    const list = data?.accounts ?? [];
    const added = list.filter(a => a.status !== "none");
    const none = list.filter(a => a.status === "none");
    return { added, none };
  }, [data]);

  const copyId = async () => {
    try { await navigator.clipboard.writeText(id); setCopied(true); setTimeout(() => setCopied(false), 1800); } catch { /* blocked */ }
  };

  const saveNote = async () => {
    if (savingNote || !data) return;
    setSavingNote(true);
    try {
      const saved = await saveCustomerNote(id, note.trim());
      setData({ ...data, note: saved });
      setNote(saved.text);
      setNotice({ type: "ok", text: note.trim() ? "Nota guardada." : "Nota borrada." });
    } catch (err) {
      setNotice({ type: "error", text: apiError(err, "No se pudo guardar la nota.").text });
    } finally { setSavingNote(false); }
  };

  const noteDirty = !!data && note.trim() !== data.note.text.trim();
  const sendTo = () => navigate("/gifts", { state: { customer: name, auto: true } });
  const checkIt = () => navigate("/checker", { state: { customer: name } });

  const btn = (primary: boolean): React.CSSProperties => ({
    display: "inline-flex", alignItems: "center", gap: "7px", padding: "9px 14px", borderRadius: "10px", fontSize: "13px", fontWeight: 700,
    cursor: "pointer", fontFamily: ff, border: primary ? "none" : "1px solid var(--border)",
    background: primary ? "var(--accent)" : "var(--bg-modal)", color: primary ? "#fff" : "var(--text-secondary)",
  });

  return (
    <MainContent>
      <div style={{ width: "100%", maxWidth: "1000px", margin: "0 auto", fontFamily: ff }}>
        <Link to="/customers" style={{ display: "inline-flex", alignItems: "center", gap: "6px", fontSize: "12px", fontWeight: 600, color: "var(--text-muted)", textDecoration: "none", marginBottom: "12px" }}>
          <ArrowLeft size={14} /> Clientes
        </Link>

        {error && <Notice type="error" text={error} onClose={() => setError(null)} />}
        {notice && <Notice type={notice.type} text={notice.text} onClose={() => setNotice(null)} />}

        {!data && loading && (
          <div style={{ display: "flex", justifyContent: "center", padding: "60px 0" }}><Loader2 size={26} className="animate-spin" color="var(--accent)" /></div>
        )}

        {data && c && (
          <div style={{ display: "flex", flexDirection: "column", gap: "12px", opacity: loading ? 0.7 : 1, transition: "opacity 0.15s" }}>
            {/* Who */}
            <div style={{ display: "flex", alignItems: "center", gap: "14px", flexWrap: "wrap" }}>
              <span aria-hidden="true" style={{ width: "52px", height: "52px", borderRadius: "15px", flexShrink: 0, background: "linear-gradient(135deg, #EC4899 0%, #BE185D 100%)", color: "#fff", display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 800, fontSize: "22px" }}>
                {initial(name)}
              </span>
              <div style={{ flex: "1 1 220px", minWidth: 0 }}>
                <h1 style={{ fontFamily: "'ReadexPro', sans-serif", fontSize: "22px", fontWeight: 700, color: "var(--text-primary)", margin: 0, wordBreak: "break-word" }}>{name}</h1>
                {otherNames.length > 0 && (
                  <p style={{ margin: "1px 0 0", fontSize: "12px", color: "var(--text-muted)" }}>También usó: {otherNames.join(", ")}</p>
                )}
                <button onClick={copyId} title="Copiar el ID de Epic"
                  style={{ marginTop: "3px", display: "inline-flex", alignItems: "center", gap: "5px", padding: 0, border: "none", background: "none", cursor: "pointer", fontSize: "11px", color: "var(--text-muted)", fontFamily: "ui-monospace, monospace" }}>
                  {copied ? <Check size={12} color="var(--success)" /> : <Copy size={12} />} {id}
                </button>
              </div>
              <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                <button onClick={() => load(true)} style={btn(false)} aria-label="Actualizar"><RefreshCw size={14} className={loading ? "animate-spin" : undefined} /></button>
                <button onClick={checkIt} style={btn(false)}><UserSearch size={15} /> Comprobar cuentas</button>
                <button onClick={sendTo} style={btn(true)}><Gift size={15} /> Enviar regalo</button>
              </div>
            </div>

            {/* Figures */}
            <div style={{ display: "flex", flexWrap: "wrap", gap: "10px" }}>
              {[
                { label: "Gastado", value: formatCents(c.cents), big: true },
                { label: "Regalos", value: c.gifts.toLocaleString("es-PE") },
                { label: "Pavos", value: c.pavos.toLocaleString("es-PE") },
                { label: "Cliente desde", value: longDate(c.firstAt) },
                { label: "Última compra", value: c.lastAt ? timeAgo(c.lastAt, now) : "—", sub: c.lastAt ? shortDateTime(c.lastAt) : undefined },
              ].map(k => (
                <div key={k.label} style={{ ...card, flex: k.big ? "2 1 200px" : "1 1 130px", padding: "13px 15px" }}>
                  <p style={{ margin: 0, fontSize: "12px", fontWeight: 600, color: "var(--text-secondary)" }}>{k.label}</p>
                  <p style={{ margin: "2px 0 0", fontSize: k.big ? "30px" : "19px", fontWeight: 800, color: "var(--text-primary)", lineHeight: 1.15 }}>{k.value}</p>
                  {k.sub && <p style={{ margin: "2px 0 0", fontSize: "11px", color: "var(--text-muted)" }}>{k.sub}</p>}
                </div>
              ))}
            </div>
            {c.gameGifts > 0 && (
              <p style={{ margin: 0, fontSize: "12px", color: "var(--text-muted)", display: "flex", alignItems: "center", gap: "6px" }}>
                <Info size={13} /> Además recibió {c.gameGifts} regalo{c.gameGifts === 1 ? "" : "s"} enviado{c.gameGifts === 1 ? "" : "s"} desde el juego (no cuentan como venta).
              </p>
            )}

            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", gap: "12px" }}>
              {/* Note */}
              <div style={card}>
                <h2 style={h2}><StickyNote size={16} color="var(--warning)" /> Nota</h2>
                <p style={{ margin: "2px 0 8px", fontSize: "11px", color: "var(--text-muted)" }}>
                  Solo la ve tu equipo: cómo paga, qué le gusta, si debe algo...
                </p>
                <textarea value={note} onChange={e => setNote(e.target.value.slice(0, NOTE_MAX))} rows={4} aria-label="Nota del cliente"
                  placeholder="Ej: paga por Yape, prefiere skins, avisar cuando vuelva la skin X."
                  style={{ width: "100%", resize: "vertical", padding: "10px 12px", borderRadius: "10px", background: "var(--bg-input)", border: "1px solid var(--border)", color: "var(--text-primary)", fontSize: "13px", fontFamily: ff, outline: "none", lineHeight: 1.5 }}
                  onFocus={e => (e.target.style.borderColor = "var(--accent)")}
                  onBlur={e => (e.target.style.borderColor = "var(--border)")} />
                <div style={{ display: "flex", alignItems: "center", gap: "8px", marginTop: "6px", flexWrap: "wrap" }}>
                  <span style={{ flex: 1, fontSize: "11px", color: "var(--text-muted)" }}>
                    {data.note.updatedAt ? `Editada por ${data.note.updatedBy || "alguien"} ${timeAgo(data.note.updatedAt, now)}` : "Sin nota"} · {note.length}/{NOTE_MAX}
                  </span>
                  <button onClick={saveNote} disabled={!noteDirty || savingNote}
                    style={{ ...btn(true), padding: "7px 12px", fontSize: "12px", opacity: !noteDirty || savingNote ? 0.5 : 1, cursor: !noteDirty || savingNote ? "not-allowed" : "pointer" }}>
                    {savingNote ? <Loader2 size={13} className="animate-spin" /> : <Save size={13} />} Guardar
                  </button>
                </div>
              </div>

              {/* Accounts they added */}
              <div style={card}>
                <h2 style={h2}><Gamepad2 size={16} color="#3B82F6" /> Cuentas que tiene agregadas</h2>
                <p style={{ margin: "2px 0 8px", fontSize: "11px", color: "var(--text-muted)" }}>
                  Según lo leído de Epic en los últimos minutos. «Comprobar cuentas» lo confirma ahora.
                </p>
                {accounts.added.length === 0 ? (
                  <p style={{ margin: "6px 0", fontSize: "12px", color: "var(--text-secondary)" }}>No tiene agregada ninguna de tus cuentas.</p>
                ) : (
                  <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                    {accounts.added.map(a => (
                      <div key={a.id} style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap", padding: "7px 9px", borderRadius: "10px", background: "var(--bg-card)", border: "1px solid var(--border)" }}>
                        <span style={{ flex: "1 1 120px", minWidth: 0, fontSize: "13px", fontWeight: 700, color: "var(--text-primary)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{a.displayName}</span>
                        <span style={{ fontSize: "11px", color: "var(--text-muted)", display: "inline-flex", alignItems: "center", gap: "3px" }}>
                          {a.remainingGifts}/5 regalos · <img src={VBUCK_ICON} alt="" style={{ width: "10px", height: "10px" }} />{a.pavos.toLocaleString("es-PE")}
                        </span>
                        <StatusBadge acc={a} now={now} />
                      </div>
                    ))}
                  </div>
                )}
                {accounts.none.length > 0 && (
                  <div style={{ marginTop: "8px" }}>
                    <button onClick={() => setShowAllAccounts(s => !s)}
                      style={{ padding: 0, border: "none", background: "none", cursor: "pointer", fontSize: "12px", fontWeight: 600, color: "var(--accent)", fontFamily: ff }}>
                      {showAllAccounts ? "Ocultar" : "Ver"} las {accounts.none.length} cuenta{accounts.none.length === 1 ? "" : "s"} que no agregó
                    </button>
                    {showAllAccounts && (
                      <p style={{ margin: "6px 0 0", fontSize: "12px", color: "var(--text-secondary)", lineHeight: 1.6 }}>
                        {accounts.none.map(a => a.displayName).join(" · ")}
                      </p>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Scheduled */}
            {data.scheduled.length > 0 && (
              <div>
                <h2 style={{ ...h2, margin: "6px 0 8px" }}><CalendarClock size={16} color="#0EA5E9" /> Regalos programados</h2>
                <ScheduledOrders items={data.scheduled} showCustomer={false} onNotice={setNotice}
                  onChanged={() => { load(true); refreshScheduled(); }} />
              </div>
            )}

            {/* History */}
            <div style={card}>
              <h2 style={h2}><History size={16} color="#F59E0B" /> Lo que se le envió</h2>
              {data.history.length === 0 ? (
                <p style={{ margin: "10px 0 0", fontSize: "12px", color: "var(--text-secondary)" }}>Todavía no recibió regalos.</p>
              ) : (
                <div style={{ overflowX: "auto", marginTop: "8px" }}>
                  <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "12px", minWidth: "560px" }}>
                    <thead>
                      <tr style={{ color: "var(--text-muted)", textAlign: "left" }}>
                        <th style={{ padding: "6px 8px", fontWeight: 600 }}>Fecha</th>
                        <th style={{ padding: "6px 8px", fontWeight: 600 }}>Objeto</th>
                        <th style={{ padding: "6px 8px", fontWeight: 600, textAlign: "right" }}>Precio</th>
                        <th style={{ padding: "6px 8px", fontWeight: 600 }}>Cuenta</th>
                        <th style={{ padding: "6px 8px", fontWeight: 600 }}>Enviado por</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.history.slice(0, historyShown).map(t => {
                        const game = transactionKind(t.objectStoreID) === "game";
                        return (
                          <tr key={t.id} style={{ borderTop: "1px solid var(--border)", color: "var(--text-primary)" }}>
                            <td style={{ padding: "7px 8px", whiteSpace: "nowrap", color: "var(--text-secondary)" }}>
                              {longDate(t.createdAt)}
                              <span style={{ display: "block", fontSize: "11px", color: "var(--text-muted)" }}>{timeOf(t.createdAt)}</span>
                            </td>
                            <td style={{ padding: "7px 8px" }}>
                              <span style={{ display: "inline-flex", alignItems: "center", gap: "8px" }}>
                                {t.giftImage && <img src={t.giftImage} alt="" loading="lazy" style={{ width: "28px", height: "28px", objectFit: "contain", borderRadius: "6px", background: "var(--bg-input)" }} />}
                                <span style={{ fontWeight: 600 }}>{game ? "Regalo enviado desde el juego" : t.objectStoreName}</span>
                              </span>
                            </td>
                            <td style={{ padding: "7px 8px", textAlign: "right", whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" }}>
                              {game ? <span style={{ color: "var(--text-muted)" }}>—</span> : <>
                                <span style={{ fontWeight: 700 }}>{formatCents(saleCents(t))}</span>
                                <span style={{ display: "block", fontSize: "11px", color: "var(--text-muted)" }}>{t.finalPrice.toLocaleString("es-PE")} pavos</span>
                              </>}
                            </td>
                            <td style={{ padding: "7px 8px", color: "var(--pink)", fontWeight: 600 }}>{t.senderName || "—"}</td>
                            <td style={{ padding: "7px 8px", color: t.sentByName ? "var(--text-secondary)" : "var(--text-muted)" }}>{t.sentByName || (game ? "Juego" : "Sin registro")}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                  {data.history.length > historyShown && (
                    <button onClick={() => setHistoryShown(s => s + HISTORY_PAGE)}
                      style={{ width: "100%", marginTop: "6px", padding: "9px", border: "none", borderTop: "1px solid var(--border)", background: "transparent", color: "var(--accent)", fontSize: "12px", fontWeight: 700, cursor: "pointer", fontFamily: ff }}>
                      Mostrar más ({data.history.length - historyShown} restantes)
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </MainContent>
  );
};

export default CustomerProfilePage;
