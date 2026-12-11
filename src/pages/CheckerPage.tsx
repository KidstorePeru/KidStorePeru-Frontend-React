import React, { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import {
  UserSearch, Search, Loader2, CheckCircle, Hourglass, UserX, AlertTriangle, Link2Off,
  Copy, Check, Gift, RefreshCw, X,
} from "lucide-react";
import MainContent from "../components/navigation/MainContent";
import Notice from "../components/common/Notice";
import usePageTitle from "../hooks/usePageTitle";
import useNow from "../hooks/useNow";
import { useAccountAlerts } from "../components/accounts/AccountAlerts";
import { CheckedAccount, checkCustomer, FriendCheck, FriendCheckError, canGiftNow } from "../lib/friendcheck";
import { humanDuration, shortDateTime, timeAgo } from "../lib/format";

const ff = "'Manrope', sans-serif";
const RECENT_KEY = "kidstore-checker-recent";
const MAX_RECENT = 8;

const readRecent = (): string[] => {
  try { return JSON.parse(localStorage.getItem(RECENT_KEY) || "[]").filter((x: unknown) => typeof x === "string").slice(0, MAX_RECENT); }
  catch { return []; }
};
const saveRecent = (list: string[]) => {
  try { localStorage.setItem(RECENT_KEY, JSON.stringify(list.slice(0, MAX_RECENT))); } catch { /* storage blocked */ }
};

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

const CheckerPage: React.FC = () => {
  usePageTitle("Comprobador");
  const navigate = useNavigate();
  const now = useNow();
  const { relink, version } = useAccountAlerts();

  const [name, setName] = useState("");
  const [live, setLive] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<{ text: string; details?: string } | null>(null);
  const [result, setResult] = useState<FriendCheck | null>(null);
  const [recent, setRecent] = useState<string[]>(readRecent);
  const [copied, setCopied] = useState(false);

  const run = async (who: string, liveCheck = live) => {
    const clean = who.trim();
    if (!clean || loading) return;
    setLoading(true); setError(null);
    try {
      const res = await checkCustomer(clean, { live: liveCheck });
      setResult(res);
      const next = [res.target.displayName, ...recent.filter(r => r.toLowerCase() !== res.target.displayName.toLowerCase())];
      setRecent(next); saveRecent(next);
    } catch (err) {
      const e = err as FriendCheckError;
      setResult(null);
      setError({ text: e.message, details: e.details });
    } finally { setLoading(false); }
  };

  // An account was linked again: check the same customer again.
  useEffect(() => {
    if (version > 0 && result) run(result.target.displayName, false);
    // only when an account was linked
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version]);

  const summary = useMemo(() => {
    if (!result) return null;
    const a = result.accounts;
    const ready = a.filter(canGiftNow);
    const waiting = a.filter(x => x.status === "waiting" && !x.needsRelink && x.giftableAt && new Date(x.giftableAt).getTime() > now);
    const firstWait = waiting.map(x => new Date(x.giftableAt!).getTime()).sort((x, y) => x - y)[0];
    return {
      ready: ready.length,
      slots: ready.reduce((s, x) => s + x.remainingGifts, 0),
      waiting: waiting.length,
      firstWait,
      pending: a.filter(x => x.status === "pending").length,
      none: a.filter(x => x.status === "none").length,
      broken: a.filter(x => x.needsRelink).length,
    };
  }, [result, now]);

  // Accounts to ask the customer to add: connected, not full, most free gifts first.
  const suggested = useMemo(() => {
    if (!result) return [];
    return result.accounts
      .filter(x => x.status === "none" && !x.needsRelink && !x.friendsFull)
      .sort((x, y) => y.remainingGifts - x.remainingGifts || y.pavos - x.pavos)
      .slice(0, 3);
  }, [result]);

  const copySuggested = async () => {
    try {
      await navigator.clipboard.writeText(suggested.map(s => s.displayName).join("\n"));
      setCopied(true); setTimeout(() => setCopied(false), 2000);
    } catch { /* clipboard blocked */ }
  };

  const stat = (label: string, value: string, sub: string | undefined, color: string) => (
    <div style={{ background: "var(--bg-modal)", border: "1px solid var(--border)", borderRadius: "14px", padding: "14px 16px" }}>
      <p style={{ margin: 0, fontSize: "20px", fontWeight: 700, color, fontFamily: "'ReadexPro',sans-serif" }}>{value}</p>
      <p style={{ margin: 0, fontSize: "12px", color: "var(--text-secondary)", fontWeight: 600 }}>{label}</p>
      {sub && <p style={{ margin: "2px 0 0", fontSize: "11px", color: "var(--text-muted)" }}>{sub}</p>}
    </div>
  );

  return (
    <MainContent>
      <div style={{ width: "100%", maxWidth: "1100px", margin: "0 auto", fontFamily: ff }}>
        {/* Header */}
        <div style={{ display: "flex", alignItems: "center", gap: "12px", marginBottom: "20px" }}>
          <div style={{
            width: "42px", height: "42px", borderRadius: "12px", flexShrink: 0,
            background: "linear-gradient(135deg, #14b8a6 0%, #0f766e 100%)",
            display: "flex", alignItems: "center", justifyContent: "center", boxShadow: "0 4px 14px rgba(20,184,166,0.35)",
          }}>
            <UserSearch size={20} color="#fff" />
          </div>
          <div>
            <h1 style={{ fontFamily: "'ReadexPro', sans-serif", fontSize: "20px", fontWeight: 700, color: "var(--text-primary)", margin: 0 }}>Comprobador de clientes</h1>
            <p style={{ fontSize: "12px", color: "var(--text-muted)", margin: 0 }}>Qué cuentas tiene agregadas un cliente y cuándo puede recibir regalos de cada una</p>
          </div>
        </div>

        {/* Search */}
        <form onSubmit={e => { e.preventDefault(); run(name); }}
          style={{ background: "var(--bg-modal)", border: "1px solid var(--border)", borderRadius: "16px", padding: "16px", marginBottom: "18px" }}>
          <label htmlFor="checker-name" style={{ display: "block", fontSize: "11px", fontWeight: 600, color: "var(--text-label)", letterSpacing: "0.06em", textTransform: "uppercase", marginBottom: "8px" }}>
            Nombre del cliente en Fortnite
          </label>
          <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
            <div style={{ position: "relative", flex: "1 1 240px" }}>
              <Search size={14} color="var(--text-muted)" style={{ position: "absolute", left: "12px", top: "50%", transform: "translateY(-50%)", pointerEvents: "none" }} />
              <input id="checker-name" value={name} onChange={e => setName(e.target.value)} placeholder="Ej: ClienteFeliz123" autoComplete="off"
                style={{ width: "100%", padding: "11px 12px 11px 34px", borderRadius: "10px", background: "var(--bg-input)", border: "1px solid var(--border)", color: "var(--text-primary)", fontSize: "14px", fontFamily: ff, outline: "none" }}
                onFocus={e => (e.target.style.borderColor = "var(--accent)")}
                onBlur={e => (e.target.style.borderColor = "var(--border)")} />
            </div>
            <button type="submit" disabled={loading || !name.trim()}
              style={{ display: "inline-flex", alignItems: "center", gap: "8px", padding: "11px 20px", borderRadius: "10px", border: "none", background: "var(--accent)", color: "#fff", fontSize: "13px", fontWeight: 700, cursor: loading || !name.trim() ? "not-allowed" : "pointer", opacity: loading || !name.trim() ? 0.6 : 1, fontFamily: ff }}>
              {loading ? <Loader2 size={15} className="animate-spin" /> : <UserSearch size={15} />} {loading ? "Comprobando..." : "Comprobar"}
            </button>
          </div>
          <label style={{ display: "inline-flex", alignItems: "center", gap: "7px", marginTop: "10px", fontSize: "12px", color: "var(--text-secondary)", cursor: "pointer" }}>
            <input type="checkbox" checked={live} onChange={e => setLive(e.target.checked)} />
            Confirmar cada cuenta con Epic ahora (más lento; sin marcar usa lo leído en los últimos minutos)
          </label>
          {recent.length > 0 && (
            <div style={{ display: "flex", flexWrap: "wrap", gap: "6px", marginTop: "10px", alignItems: "center" }}>
              <span style={{ fontSize: "11px", color: "var(--text-muted)" }}>Recientes:</span>
              {recent.map(r => (
                <button key={r} type="button" onClick={() => { setName(r); run(r); }}
                  style={{ padding: "3px 9px", borderRadius: "7px", border: "1px solid var(--border)", background: "var(--bg-card)", color: "var(--text-secondary)", fontSize: "11px", cursor: "pointer", fontFamily: ff }}>
                  {r}
                </button>
              ))}
              <button type="button" title="Borrar recientes" onClick={() => { setRecent([]); saveRecent([]); }}
                style={{ background: "none", border: "none", cursor: "pointer", color: "var(--text-muted)", display: "flex", padding: 2 }}>
                <X size={12} />
              </button>
            </div>
          )}
        </form>

        {error && <Notice type="error" text={error.details ? `${error.text} — ${error.details}` : error.text} onClose={() => setError(null)} />}

        {result && summary && (
          <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
            <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", flexWrap: "wrap", gap: "8px", marginBottom: "12px" }}>
              <h2 style={{ margin: 0, fontSize: "17px", color: "var(--text-primary)" }}>
                Cliente: <span style={{ color: "var(--pink)" }}>{result.target.displayName}</span>
              </h2>
              <button onClick={() => run(result.target.displayName, true)} disabled={loading}
                style={{ display: "inline-flex", alignItems: "center", gap: "6px", padding: "6px 12px", borderRadius: "9px", border: "1px solid var(--border)", background: "var(--bg-card)", color: "var(--text-secondary)", fontSize: "12px", fontWeight: 600, cursor: "pointer", fontFamily: ff }}>
                <RefreshCw size={12} className={loading ? "animate-spin" : ""} /> Confirmar con Epic ({shortDateTime(result.checkedAt)})
              </button>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: "10px", marginBottom: "16px" }}>
              {stat("Pueden regalar ahora", String(summary.ready), summary.ready ? `${summary.slots} regalo${summary.slots === 1 ? "" : "s"} disponible${summary.slots === 1 ? "" : "s"}` : undefined, "var(--success)")}
              {stat("Esperando las 48 h", String(summary.waiting), summary.firstWait ? `La primera en ${humanDuration(summary.firstWait - now)}` : undefined, "var(--warning)")}
              {stat("Solicitudes sin aceptar", String(summary.pending), summary.pending ? "Cuentas llenas de amigos" : undefined, summary.pending ? "var(--danger)" : "var(--text-primary)")}
              {stat("No agregadas", String(summary.none), summary.broken ? `${summary.broken} desconectada${summary.broken === 1 ? "" : "s"}` : undefined, "var(--text-primary)")}
            </div>

            {suggested.length > 0 && (
              <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap", padding: "12px 14px", borderRadius: "12px", marginBottom: "16px", background: "var(--accent-bg)", border: "1px solid var(--accent-border)" }}>
                <span style={{ fontSize: "12px", color: "var(--text-secondary)", flex: "1 1 260px" }}>
                  {summary.ready === 0 ? "Para poder regalarle, pídele que agregue" : "Si necesita más regalos, que agregue también"}:{" "}
                  <strong style={{ color: "var(--text-primary)" }}>{suggested.map(s => s.displayName).join(", ")}</strong>
                  <span style={{ color: "var(--text-muted)" }}> (con espacio de amigos y más regalos libres; podrá recibir en 48 h)</span>
                </span>
                <button onClick={copySuggested}
                  style={{ display: "inline-flex", alignItems: "center", gap: "6px", padding: "6px 12px", borderRadius: "9px", border: "1px solid var(--accent-border)", background: "var(--bg-modal)", color: "var(--accent)", fontSize: "12px", fontWeight: 700, cursor: "pointer", fontFamily: ff }}>
                  {copied ? <><Check size={12} /> Copiado</> : <><Copy size={12} /> Copiar nombres</>}
                </button>
              </div>
            )}

            {/* Accounts */}
            <div style={{ background: "var(--bg-modal)", border: "1px solid var(--border)", borderRadius: "16px", overflow: "hidden" }}>
              <div style={{ overflowX: "auto" }}>
                <div style={{ minWidth: 720 }}>
                  <div style={{ display: "grid", gridTemplateColumns: "1.2fr 1.4fr 1fr 80px 90px 150px", padding: "10px 16px", background: "var(--bg-card)", borderBottom: "1px solid var(--border)" }}>
                    {["Cuenta", "Estado", "Amigos desde", "Regalos", "Pavos", ""].map(h => (
                      <span key={h} style={{ fontSize: "10px", fontWeight: 700, color: "var(--text-muted)", letterSpacing: "0.08em", textTransform: "uppercase" }}>{h}</span>
                    ))}
                  </div>
                  {result.accounts.map((acc, i) => (
                    <div key={acc.id} style={{ display: "grid", gridTemplateColumns: "1.2fr 1.4fr 1fr 80px 90px 150px", alignItems: "center", padding: "10px 16px", borderBottom: i < result.accounts.length - 1 ? "1px solid var(--border)" : "none", opacity: acc.status === "none" && !acc.needsRelink ? 0.65 : 1 }}>
                      <div style={{ minWidth: 0 }}>
                        <p style={{ margin: 0, fontSize: "13px", fontWeight: 600, color: "var(--text-primary)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{acc.displayName}</p>
                        {acc.friendsFull && <p style={{ margin: 0, fontSize: "10px", color: "var(--danger)" }}>Amigos al máximo</p>}
                      </div>
                      <div style={{ minWidth: 0 }}>
                        <StatusBadge acc={acc} now={now} />
                        {acc.problem && !acc.needsRelink && <p style={{ margin: "3px 0 0", fontSize: "10px", color: "var(--text-muted)" }}>{acc.problem}</p>}
                      </div>
                      <div style={{ fontSize: "11px", color: "var(--text-secondary)" }}>
                        {acc.since && (acc.status === "giftable" || acc.status === "waiting") ? (
                          <>
                            <span>{shortDateTime(acc.since)}</span>
                            {acc.status === "waiting" && acc.giftableAt && <span style={{ display: "block", color: "var(--text-muted)" }}>Podrá: {shortDateTime(acc.giftableAt)}</span>}
                          </>
                        ) : acc.status === "pending" && acc.since ? <span>Solicitud {timeAgo(acc.since)}</span> : <span style={{ color: "var(--text-muted)" }}>—</span>}
                      </div>
                      <div style={{ fontSize: "12px", fontWeight: 700, color: acc.remainingGifts > 0 ? "var(--success)" : "var(--warning)" }}>
                        {acc.remainingGifts}/5
                      </div>
                      <div style={{ fontSize: "12px", fontWeight: 700, color: "var(--gold)" }}>
                        {acc.pavos.toLocaleString()}
                      </div>
                      <div style={{ display: "flex", justifyContent: "flex-end" }}>
                        {acc.needsRelink ? (
                          <button onClick={() => relink({ id: acc.id, displayName: acc.displayName, pavos: acc.pavos, remainingGifts: acc.remainingGifts })}
                            style={{ padding: "5px 10px", borderRadius: "8px", border: "1px solid var(--danger-border)", background: "var(--danger-bg)", color: "var(--danger)", fontSize: "11px", fontWeight: 700, cursor: "pointer", fontFamily: ff }}>
                            Vincular de nuevo
                          </button>
                        ) : canGiftNow(acc) ? (
                          <button onClick={() => navigate("/gifts", { state: { customer: result.target.displayName, accountId: acc.id } })}
                            style={{ display: "inline-flex", alignItems: "center", gap: "5px", padding: "5px 10px", borderRadius: "8px", border: "1px solid var(--success-border)", background: "var(--success-bg)", color: "var(--success)", fontSize: "11px", fontWeight: 700, cursor: "pointer", fontFamily: ff }}>
                            <Gift size={12} /> Regalar desde aquí
                          </button>
                        ) : null}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {summary.ready > 0 && (
              <div style={{ textAlign: "center", marginTop: "16px" }}>
                <button onClick={() => navigate("/gifts", { state: { customer: result.target.displayName, auto: true } })}
                  style={{ display: "inline-flex", alignItems: "center", gap: "8px", padding: "11px 22px", borderRadius: "11px", border: "none", background: "var(--accent)", color: "#fff", fontSize: "13px", fontWeight: 700, cursor: "pointer", fontFamily: ff }}>
                  <Gift size={15} /> Ir a la tienda con envío automático para {result.target.displayName}
                </button>
              </div>
            )}
          </motion.div>
        )}
      </div>
    </MainContent>
  );
};

export default CheckerPage;
