import React, { useEffect, useMemo, useRef, useState } from "react";
import axios from "axios";
import { motion } from "framer-motion";
import { useNavigate } from "react-router-dom";
import {
  X, Search, Loader2, Send, CheckCircle, XCircle, AlertTriangle, Wand2, Gamepad2, Clock, Receipt as ReceiptIcon, CalendarClock,
} from "lucide-react";
import api, { GIFT_TIMEOUT_MS } from "../../lib/api";
import { Account } from "../accounts";
import { ShopEntry } from "../../pages/ProductsPage";
import { checkCustomer, CheckedAccount, FriendCheck, FriendCheckError, planOrder, PlanLine } from "../../lib/friendcheck";
import { formatCents, pavosToCents, RATE_LABEL } from "../../lib/pricing";
import { humanDuration } from "../../lib/format";
import { VBUCK_ICON } from "../../lib/assets";
import useEscapeKey from "../../hooks/useEscapeKey";
import { Receipt } from "./GiftReceiptModal";
import { apiError, estimateStart, scheduleGifts, ScheduleResult, whenText } from "../../lib/scheduled";
import { useAccountAlerts } from "../accounts/AccountAlerts";

export type SendMode = "auto" | "manual";

interface Props {
  items: ShopEntry[];
  mode: SendMode;
  /** The account chosen on the page (manual mode). */
  account: Account | null;
  initialCustomer?: string;
  onModeChange: (mode: SendMode) => void;
  /** Closed. sentOfferIds / scheduledOfferIds: items that went out or were
   *  scheduled (to take them off the order). */
  onClose: (outcome: { sentOfferIds: string[]; scheduledOfferIds: string[]; customer?: string }) => void;
  /** Show the receipt of what was sent. */
  onReceipt: (receipt: Receipt) => void;
}

type RowState = "planned" | "skipped" | "sending" | "sent" | "failed" | "unknown" | "stopped" | "scheduled";
interface Row {
  state: RowState;
  sender?: string;
  error?: string;
  details?: string;
}

const ff = "'Manrope', sans-serif";
const priceOf = (i: ShopEntry) => i.finalPrice;
const outAt = (i: ShopEntry) => (i.outDate ? new Date(i.outDate).getTime() : NaN);
const names = (list: ShopEntry[]) => list.map(i => i.itemDisplay.name).join(", ");

/** Why nobody can send an order, from the friend check of every account. */
function explainNobody(accounts: CheckedAccount[], minPrice: number, now: number): string {
  const parts: string[] = [];
  const friends = accounts.filter(a => a.status === "giftable" && !a.needsRelink);
  const noSlots = friends.filter(a => a.remainingGifts <= 0).length;
  const noPavos = friends.filter(a => a.remainingGifts > 0 && a.pavos < minPrice).length;
  const waiting = accounts.filter(a => a.status === "waiting" && !a.needsRelink && a.giftableAt);
  const firstWait = waiting.map(a => new Date(a.giftableAt!).getTime()).sort((x, y) => x - y)[0];
  const pending = accounts.filter(a => a.status === "pending").length;
  const broken = accounts.filter(a => a.needsRelink && a.status === "giftable").length;
  if (noSlots) parts.push(`${noSlots} cuenta${noSlots > 1 ? "s" : ""} amiga${noSlots > 1 ? "s" : ""} ya ${noSlots > 1 ? "usaron" : "usó"} sus 5 regalos de hoy`);
  if (noPavos) parts.push(`${noPavos} sin pavos suficientes`);
  if (waiting.length) parts.push(`${waiting.length} aún sin cumplir las 48 h${firstWait ? ` (la primera en ${humanDuration(firstWait - now)})` : ""}`);
  if (pending) parts.push(`${pending} con la solicitud sin aceptar (cuenta llena)`);
  if (broken) parts.push(`${broken} amiga${broken > 1 ? "s" : ""} pero desconectada${broken > 1 ? "s" : ""}`);
  if (!parts.length) return "El cliente no tiene agregada ninguna de tus cuentas. Revisa el Comprobador para ver cuáles pedirle que agregue.";
  return `Hay ${parts.join("; ")}.`;
}

/** Why the chosen account cannot gift the customer (manual mode). */
function accountReason(acc: CheckedAccount | undefined, now: number): string {
  if (!acc) return "No se pudo comprobar la cuenta.";
  if (acc.needsRelink) return `${acc.displayName} está desconectada: vuelve a vincularla.`;
  switch (acc.status) {
    case "waiting":
      return acc.giftableAt
        ? `Faltan ${humanDuration(new Date(acc.giftableAt).getTime() - now)} para que ${acc.displayName} pueda regalarle (48 h de amistad).`
        : `${acc.displayName} todavía no cumple las 48 h de amistad.`;
    case "none": return `El cliente no tiene agregada a ${acc.displayName}.`;
    case "pending": return `El cliente le envió solicitud a ${acc.displayName}, pero no fue aceptada (la cuenta está llena).`;
    case "unknown": return acc.problem || "No se pudo confirmar la amistad con Epic.";
    default:
      return acc.remainingGifts <= 0
        ? `${acc.displayName} ya envió sus 5 regalos de las últimas 24 h.`
        : `${acc.displayName} no tiene pavos suficientes.`;
  }
}

const SendGiftsModal: React.FC<Props> = ({ items, mode, account, initialCustomer = "", onModeChange, onClose, onReceipt }) => {
  const [name, setName] = useState(initialCustomer);
  const [phase, setPhase] = useState<"search" | "review" | "sending" | "done" | "scheduled">("search");
  const [checking, setChecking] = useState(false);
  const [check, setCheck] = useState<FriendCheck | null>(null);
  const [error, setError] = useState<{ text: string; details?: string; relink?: boolean } | null>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const [warning, setWarning] = useState("");
  const sentRef = useRef<{ offerId: string; item: ShopEntry; sender: string }[]>([]);
  const scheduledRef = useRef<string[]>([]);
  const [scheduling, setScheduling] = useState(false);
  const [scheduled, setScheduled] = useState<{ result: ScheduleResult; count: number } | null>(null);
  const navigate = useNavigate();
  const { refreshScheduled } = useAccountAlerts();

  const manual = mode === "manual" && !!account;
  const busy = phase === "sending" || scheduling;
  // Once the order was sent or scheduled, changing the mode would show the same
  // items for review again, and they could go out twice.
  const modeLocked = busy || phase === "done" || phase === "scheduled";

  const close = () => {
    if (busy) return; // never leave a half-sent order without its result
    onClose({
      sentOfferIds: sentRef.current.map(s => s.offerId),
      scheduledOfferIds: scheduledRef.current,
      customer: check?.target.displayName || name.trim() || undefined,
    });
  };
  useEscapeKey(close);

  const runCheck = async (who: string) => {
    const clean = who.trim();
    if (!clean || checking) return;
    setChecking(true); setError(null);
    try {
      const res = await checkCustomer(clean, manual ? { accountIds: [account!.id], live: true } : {});
      setCheck(res);
      setPhase("review");
    } catch (err) {
      const e = err as FriendCheckError;
      setCheck(null);
      setError({ text: e.message, details: e.details, relink: e.needsRelink });
    } finally { setChecking(false); }
  };

  // Switching mode with a customer already found checks again for the new mode.
  const firstRender = useRef(true);
  useEffect(() => {
    if (firstRender.current) { firstRender.current = false; return; }
    if (check && (phase === "search" || phase === "review")) runCheck(check.target.displayName);
    // only when the mode changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode]);

  // Opened with a customer already known (e.g. from the checker): look them up.
  useEffect(() => {
    if (initialCustomer.trim()) runCheck(initialCustomer);
    // once, on open
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const plan: PlanLine<ShopEntry>[] = useMemo(
    () => (check ? planOrder(items, priceOf, check.accounts) : []),
    [check, items]);
  const sendable = plan.filter(l => l.account);
  const now = Date.now();
  const chosen = manual ? check?.accounts[0] : undefined;
  const lineReason = (line?: PlanLine<ShopEntry>) => {
    if (!line || line.account) return undefined;
    if (!manual || !chosen) return line.reason;
    if (chosen.status === "giftable" && !chosen.needsRelink && chosen.remainingGifts > 0) {
      // it can gift, but not this many items / this much
      return line.reason?.includes("pavos") ? `${chosen.displayName} no tiene pavos suficientes para este objeto.` : `${chosen.displayName} no tiene más regalos disponibles hoy.`;
    }
    return "No se enviará.";
  };

  const totalPavos = items.reduce((s, i) => s + i.finalPrice, 0);
  const totalCents = items.reduce((s, i) => s + pavosToCents(i.finalPrice), 0);

  const startSending = async () => {
    if (!check || sendable.length === 0 || busy) return;
    const target = check.target;
    const initial: Row[] = plan.map(l => (l.account ? { state: "planned" } : { state: "skipped", error: l.reason }));
    setRows(initial);
    setWarning("");
    setPhase("sending");
    sentRef.current = [];

    const current = [...initial];
    const update = (i: number, row: Row) => { current[i] = row; setRows([...current]); };
    let lastSender: string | undefined;
    let stop: string | null = null;

    for (let i = 0; i < plan.length; i++) {
      const line = plan[i];
      if (!line.account) continue;
      if (stop) { update(i, { state: "stopped", error: stop }); continue; }
      update(i, { state: "sending", sender: line.account.displayName });
      try {
        const res = await api.post("/sendGift", {
          ...(manual
            ? { account_id: account!.id }
            : { auto: true, prefer_account_id: lastSender ?? line.account.id }),
          receiver_id: target.accountId,
          receiver_username: target.displayName,
          gift_id: line.item.offerId,
          gift_price: line.item.finalPrice,
          gift_name: line.item.itemDisplay.name,
          gift_image: line.item.itemDisplay.image,
          // what the customer pays, kept with the sale for the reports
          price_cents: pavosToCents(line.item.finalPrice),
        }, { timeout: GIFT_TIMEOUT_MS });
        const sender = String(res.data?.account_name || line.account.displayName);
        lastSender = res.data?.account_id || lastSender;
        sentRef.current.push({ offerId: line.item.offerId!, item: line.item, sender });
        update(i, { state: "sent", sender });
      } catch (err) {
        if (!axios.isAxiosError(err) || !err.response) {
          // No answer: this one may have gone out. Stop, so nothing is sent twice.
          update(i, { state: "unknown", error: "No hubo respuesta del servidor: pudo haberse enviado." });
          stop = "No se intentó: revisa el Historial antes de volver a enviar.";
          setWarning("Se perdió la conexión durante el envío. Revisa el Historial y las cuentas antes de reintentar lo que falte.");
          continue;
        }
        const d = err.response.data || {};
        update(i, { state: "failed", sender: d.account_name, error: d.error || "No se pudo enviar", details: d.details });
        if (manual && d.needs_relink) stop = "La cuenta se desconectó: vuelve a vincularla.";
      }
    }
    setPhase("done");

    // Everything went out: straight to the receipt, as with a single gift before.
    const sent = sentRef.current;
    if (sent.length > 0 && sent.length === plan.length) {
      onReceipt(buildReceipt(target.displayName));
      onClose({ sentOfferIds: sent.map(s => s.offerId), scheduledOfferIds: scheduledRef.current, customer: target.displayName });
    }
  };

  // ---- Scheduling: the server sends them by itself as soon as an account can.
  const minPrice = items.length ? Math.min(...items.map(priceOf)) : 0;
  const eta = check && sendable.length === 0 ? estimateStart(check.accounts, minPrice, now) : null;
  // Items that leave the shop before any account could send them.
  const late = eta ? items.filter(i => outAt(i) < eta.at) : [];
  const schedulable = items.filter(i => !late.includes(i));
  // Unknown wait: the customer still has to add an account (48 h at least).
  const leavingSoon = !eta ? items.filter(i => outAt(i) < now + 48 * 3_600_000) : [];
  const skipped = items.filter((_, i) => rows[i]?.state === "skipped");

  const schedule = async (list: ShopEntry[]) => {
    if (!check || list.length === 0 || busy) return;
    setScheduling(true); setError(null);
    try {
      const result = await scheduleGifts({
        receiverId: check.target.accountId,
        receiverName: check.target.displayName,
        accountId: manual ? account!.id : undefined,
        items: list.map(i => ({
          offerId: i.offerId!, name: i.itemDisplay.name, image: i.itemDisplay.image,
          price: i.finalPrice, priceCents: pavosToCents(i.finalPrice), expiresAt: i.outDate,
        })),
      });
      const ids = new Set(list.map(i => i.offerId));
      scheduledRef.current = [...scheduledRef.current, ...list.map(i => i.offerId!)];
      setRows(prev => items.map((it, i) => ids.has(it.offerId)
        ? { state: "scheduled" }
        : prev[i] ?? { state: "skipped", error: "Sale de la tienda antes de que una cuenta pueda enviarlo: no se programó." }));
      setScheduled({ result, count: list.length });
      setPhase("scheduled");
      refreshScheduled();
    } catch (err) {
      setError(apiError(err, "No se pudo programar el pedido."));
    } finally { setScheduling(false); }
  };

  const buildReceipt = (receiver: string): Receipt => ({
    receiverName: receiver,
    sentAt: new Date().toISOString(),
    items: sentRef.current.map(s => ({ name: s.item.itemDisplay.name, price: s.item.finalPrice, image: s.item.itemDisplay.image, sender: s.sender })),
  });

  const sentCount = rows.filter(r => r.state === "sent").length;

  const rowIcon = (r: Row | undefined, line: PlanLine<ShopEntry>) => {
    const st = r?.state ?? (line.account ? "planned" : "skipped");
    switch (st) {
      case "sending": return <Loader2 size={15} color="var(--accent)" className="animate-spin" />;
      case "sent": return <CheckCircle size={15} color="var(--success)" />;
      case "failed": case "unknown": return <XCircle size={15} color="var(--danger)" />;
      case "skipped": case "stopped": return <AlertTriangle size={15} color="var(--warning)" />;
      case "scheduled": return <CalendarClock size={15} color="var(--accent)" />;
      default: return <Clock size={15} color="var(--text-muted)" />;
    }
  };

  const itemList = (
    <div style={{ display: "flex", flexDirection: "column", gap: "6px", maxHeight: "40vh", overflowY: "auto", marginBottom: "12px" }}>
      {items.map((item, i) => {
        const line = plan[i];
        const r = rows[i];
        const who = r?.sender || line?.account?.displayName;
        const isScheduled = r?.state === "scheduled";
        const problem = isScheduled ? undefined : r?.error || lineReason(line);
        return (
          <div key={item.offerId} style={{ display: "flex", alignItems: "center", gap: "10px", padding: "7px 9px", borderRadius: "10px", background: "var(--bg-card)", border: `1px solid ${r?.state === "failed" || r?.state === "unknown" ? "var(--danger-border)" : r?.state === "sent" ? "var(--success-border)" : "var(--border)"}` }}>
            <img src={item.itemDisplay.image} alt="" style={{ width: "36px", height: "36px", objectFit: "contain", borderRadius: "8px", background: "var(--bg-input)", flexShrink: 0 }} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <p style={{ margin: 0, fontSize: "12px", fontWeight: 700, color: "var(--text-primary)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{item.itemDisplay.name}</p>
              <p style={{ margin: 0, fontSize: "11px", color: "var(--text-muted)", display: "flex", alignItems: "center", gap: "4px", flexWrap: "wrap" }}>
                <img src={VBUCK_ICON} alt="" style={{ width: "10px", height: "10px" }} />{item.finalPrice.toLocaleString()}
                <span style={{ color: "var(--success)", fontWeight: 700 }} title={RATE_LABEL}>· {formatCents(pavosToCents(item.finalPrice))}</span>
                {phase !== "search" && who && !problem && <span>· desde <strong style={{ color: "var(--pink)" }}>{who}</strong></span>}
              </p>
              {isScheduled && (
                <p style={{ margin: "2px 0 0", fontSize: "11px", color: "var(--accent)", fontWeight: 600 }}>Programado: se enviará solo.</p>
              )}
              {phase !== "search" && problem && (
                <p style={{ margin: "2px 0 0", fontSize: "11px", color: r?.state === "failed" || r?.state === "unknown" ? "var(--danger)" : "var(--warning)", lineHeight: 1.35 }}>
                  {problem}{r?.details ? ` — ${r.details}` : ""}
                </p>
              )}
            </div>
            {phase !== "search" && line && <span style={{ flexShrink: 0, display: "flex" }}>{rowIcon(r, line)}</span>}
          </div>
        );
      })}
    </div>
  );

  const segBtn = (active: boolean): React.CSSProperties => ({
    flex: 1, display: "flex", alignItems: "center", justifyContent: "center", gap: "6px", padding: "7px 8px",
    borderRadius: "8px", border: "none", cursor: modeLocked ? "not-allowed" : "pointer", fontFamily: ff, fontSize: "12px",
    fontWeight: active ? 700 : 500, background: active ? "var(--bg-surface)" : "transparent",
    color: active ? "var(--text-primary)" : "var(--text-muted)", boxShadow: active ? "0 1px 3px rgba(0,0,0,0.1)" : "none",
  });

  return (
    <div role="dialog" aria-modal="true" aria-label="Enviar regalos" onClick={close}
      style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.55)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 50, padding: "16px", backdropFilter: "blur(6px)", fontFamily: ff, overflowY: "auto" }}>
      <motion.div initial={{ opacity: 0, scale: 0.96, y: 12 }} animate={{ opacity: 1, scale: 1, y: 0 }} transition={{ duration: 0.18 }}
        onClick={e => e.stopPropagation()}
        style={{ background: "var(--bg-modal)", border: "1px solid var(--border)", borderRadius: "20px", padding: "22px", maxWidth: "480px", width: "100%", position: "relative", margin: "auto" }}>

        <button onClick={close} disabled={busy} aria-label="Cerrar"
          style={{ position: "absolute", top: "16px", right: "16px", background: "var(--bg-card)", border: "1px solid var(--border)", borderRadius: "8px", padding: "5px", cursor: busy ? "not-allowed" : "pointer", display: "flex", opacity: busy ? 0.4 : 1 }}>
          <X size={13} color="var(--text-muted)" />
        </button>

        <h2 style={{ fontFamily: "'ReadexPro',sans-serif", fontSize: "17px", fontWeight: 700, color: "var(--text-primary)", margin: "0 0 4px" }}>
          {items.length === 1 ? "Enviar regalo" : `Enviar ${items.length} regalos`}
        </h2>
        <p style={{ margin: "0 0 14px", fontSize: "12px", color: "var(--text-muted)" }}>
          {items.length} objeto{items.length === 1 ? "" : "s"} · {totalPavos.toLocaleString()} pavos · <span style={{ color: "var(--success)", fontWeight: 700 }}>{formatCents(totalCents)}</span>
        </p>

        {/* Who sends */}
        <div style={{ display: "flex", gap: "4px", background: "var(--bg-input)", border: "1px solid var(--border)", borderRadius: "11px", padding: "3px", marginBottom: "14px" }}>
          <button style={segBtn(!manual)} disabled={modeLocked} onClick={() => !modeLocked && onModeChange("auto")}>
            <Wand2 size={13} /> Automático
          </button>
          <button style={segBtn(manual)} disabled={modeLocked || !account} onClick={() => !modeLocked && account && onModeChange("manual")}
            title={account ? undefined : "Selecciona una cuenta en la página para usar este modo"}>
            <Gamepad2 size={13} /> {account ? `Desde ${account.displayName}` : "Cuenta elegida"}
          </button>
        </div>
        <p style={{ margin: "-8px 0 14px", fontSize: "11px", color: "var(--text-muted)", lineHeight: 1.45 }}>
          {manual
            ? `Todos los objetos se envían desde ${account!.displayName}.`
            : "La web elige, para cada objeto, una cuenta que el cliente tenga agregada hace 48 h, con regalos y pavos disponibles."}
        </p>

        {/* Customer */}
        {(phase === "search" || phase === "review") && (
          <form onSubmit={e => { e.preventDefault(); runCheck(name); }} style={{ marginBottom: "12px" }}>
            <label htmlFor="send-customer" style={{ display: "block", fontSize: "11px", fontWeight: 600, color: "var(--text-label)", letterSpacing: "0.06em", textTransform: "uppercase", marginBottom: "6px" }}>
              Nombre del cliente en Fortnite
            </label>
            <div style={{ display: "flex", gap: "8px" }}>
              <div style={{ position: "relative", flex: 1 }}>
                <Search size={13} color="var(--text-muted)" style={{ position: "absolute", left: "11px", top: "50%", transform: "translateY(-50%)", pointerEvents: "none" }} />
                <input id="send-customer" value={name} autoFocus autoComplete="off" placeholder="Nombre de usuario..."
                  onChange={e => {
                    setName(e.target.value);
                    // whoever was found belongs to the previous name
                    if (check) { setCheck(null); setPhase("search"); }
                  }}
                  style={{ width: "100%", padding: "10px 12px 10px 32px", borderRadius: "9px", background: "var(--bg-input)", border: "1px solid var(--border)", color: "var(--text-primary)", fontSize: "13px", fontFamily: ff, outline: "none" }}
                  onFocus={e => (e.target.style.borderColor = "var(--accent)")}
                  onBlur={e => (e.target.style.borderColor = "var(--border)")} />
              </div>
              <button type="submit" disabled={checking || !name.trim()}
                style={{ padding: "10px 16px", borderRadius: "9px", background: "var(--accent)", border: "none", color: "#fff", fontSize: "13px", fontWeight: 600, fontFamily: ff, cursor: checking || !name.trim() ? "not-allowed" : "pointer", opacity: checking || !name.trim() ? 0.6 : 1, display: "flex", alignItems: "center", gap: "6px" }}>
                {checking ? <Loader2 size={14} className="animate-spin" /> : "Buscar"}
              </button>
            </div>
          </form>
        )}

        {error && (
          <div role="alert" style={{ padding: "9px 12px", borderRadius: "9px", background: "var(--danger-bg)", border: "1px solid var(--danger-border)", color: "var(--danger)", fontSize: "12px", marginBottom: "12px", lineHeight: 1.45 }}>
            {error.text}{error.details ? ` — ${error.details}` : ""}
            {error.relink && <span style={{ display: "block", marginTop: "4px", color: "var(--text-secondary)" }}>Vuelve a vincular la cuenta desde el aviso rojo de arriba o desde «Cuentas Fortnite».</span>}
          </div>
        )}

        {check && phase !== "search" && (
          <div style={{ padding: "9px 12px", borderRadius: "9px", marginBottom: "12px", fontSize: "12px",
            background: sendable.length || phase === "scheduled" ? "var(--success-bg)" : "var(--warning-bg)",
            border: `1px solid ${sendable.length || phase === "scheduled" ? "var(--success-border)" : "var(--warning-border)"}`,
            color: sendable.length || phase === "scheduled" ? "var(--success)" : "var(--warning)", lineHeight: 1.45 }}>
            Para: <strong>{check.target.displayName}</strong>
            {phase === "review" && (sendable.length === items.length
              ? (items.length === 1 ? " — se puede enviar el objeto." : ` — se pueden enviar los ${items.length} objetos.`)
              : sendable.length > 0
                ? ` — se pueden enviar ${sendable.length} de ${items.length}.`
                : ` — ahora no se puede enviar. ${manual ? accountReason(chosen, now) : explainNobody(check.accounts, Math.min(...items.map(priceOf)), now)}`)}
          </div>
        )}

        {phase === "review" && manual && sendable.length === 0 && (
          <button onClick={() => onModeChange("auto")}
            style={{ width: "100%", marginBottom: "12px", display: "flex", alignItems: "center", justifyContent: "center", gap: "7px", padding: "9px", borderRadius: "10px", border: "1px solid var(--accent-border)", background: "var(--accent-bg)", color: "var(--accent)", fontSize: "12px", fontWeight: 700, cursor: "pointer", fontFamily: ff }}>
            <Wand2 size={13} /> Buscar otra cuenta que pueda (envío automático)
          </button>
        )}

        {phase === "review" && check && sendable.length === 0 && (
          <div style={{ padding: "11px 12px", borderRadius: "10px", marginBottom: "12px", background: "var(--accent-bg)", border: "1px solid var(--accent-border)", fontSize: "12px", lineHeight: 1.5, color: "var(--text-secondary)" }}>
            <p style={{ margin: "0 0 4px", display: "flex", alignItems: "center", gap: "6px", fontWeight: 700, color: "var(--accent)" }}>
              <CalendarClock size={14} /> Programar el envío
            </p>
            {schedulable.length > 0 ? (
              <p style={{ margin: 0 }}>
                La web {schedulable.length === 1 ? "lo enviará" : `enviará los ${schedulable.length}`} sola{" "}
                {eta
                  ? <><strong style={{ color: "var(--text-primary)" }}>{whenText(eta.at, now)}</strong>, {eta.why}.</>
                  : <>en cuanto {manual ? account!.displayName : "una de tus cuentas"} pueda regalarle (amiga hace 48 h, con regalos y pavos). Se revisa cada 15 min.</>}
                {" "}Te avisamos cuando salga.
              </p>
            ) : (
              <p style={{ margin: 0, color: "var(--warning)" }}>No se puede programar: {items.length === 1 ? "el objeto sale" : "todos salen"} de la tienda antes de que una cuenta pueda enviarlo.</p>
            )}
            {late.length > 0 && schedulable.length > 0 && (
              <p style={{ margin: "6px 0 0", color: "var(--warning)" }}>No alcanza{late.length === 1 ? "" : "n"} (sale{late.length === 1 ? "" : "n"} antes de la tienda): {names(late)}.</p>
            )}
            {leavingSoon.length > 0 && (
              <p style={{ margin: "6px 0 0", color: "var(--warning)" }}>Ojo: {names(leavingSoon)} sale{leavingSoon.length === 1 ? "" : "n"} de la tienda pronto; si para entonces ninguna cuenta puede, se cancela solo.</p>
            )}
          </div>
        )}

        {phase === "scheduled" && scheduled && (
          <div role="status" style={{ padding: "11px 12px", borderRadius: "10px", marginBottom: "12px", background: "var(--accent-bg)", border: "1px solid var(--accent-border)", fontSize: "12px", lineHeight: 1.5, color: "var(--text-secondary)" }}>
            <p style={{ margin: "0 0 4px", display: "flex", alignItems: "center", gap: "6px", fontWeight: 700, color: "var(--accent)" }}>
              <CalendarClock size={14} /> {scheduled.count === 1 ? "Regalo programado" : `${scheduled.count} regalos programados`}
            </p>
            <p style={{ margin: 0 }}>
              {scheduled.result.canSendNow
                ? "Una cuenta ya puede enviarlo: sale en unos segundos."
                : <>Se intentará <strong style={{ color: "var(--text-primary)" }}>{whenText(new Date(scheduled.result.nextAttemptAt).getTime())}</strong>.</>}
              {" "}Puedes seguirlo en «Programados»; te avisamos cuando salga.
            </p>
            {scheduled.result.waitingReason && !scheduled.result.canSendNow && (
              <p style={{ margin: "6px 0 0", color: "var(--text-muted)" }}>{scheduled.result.waitingReason}</p>
            )}
          </div>
        )}

        {itemList}

        {warning && (
          <div role="alert" style={{ padding: "9px 12px", borderRadius: "9px", background: "var(--warning-bg)", border: "1px solid var(--warning-border)", color: "var(--warning)", fontSize: "12px", marginBottom: "12px" }}>{warning}</div>
        )}

        {phase === "sending" && (
          <p style={{ textAlign: "center", fontSize: "12px", color: "var(--text-muted)", margin: "0 0 10px" }}>
            Enviando… no cierres ni recargues la página.
          </p>
        )}

        {phase === "done" && (
          <p style={{ textAlign: "center", fontSize: "13px", fontWeight: 700, margin: "0 0 10px", color: sentCount ? "var(--success)" : "var(--danger)" }}>
            {sentCount ? `${sentCount} de ${items.length} enviado${sentCount === 1 ? "" : "s"}` : "No se envió ningún regalo"}
          </p>
        )}

        <div style={{ display: "flex", gap: "8px" }}>
          {phase === "review" && sendable.length === 0 && schedulable.length > 0 && (
            <button onClick={() => schedule(schedulable)} disabled={busy}
              style={{ flex: 2, display: "flex", alignItems: "center", justifyContent: "center", gap: "8px", padding: "12px", borderRadius: "10px", border: "none", fontSize: "14px", fontWeight: 700, fontFamily: "'ReadexPro',sans-serif", background: "var(--accent)", color: "#fff", cursor: busy ? "wait" : "pointer", opacity: busy ? 0.7 : 1 }}>
              {scheduling ? <Loader2 size={14} className="animate-spin" /> : <CalendarClock size={14} />}
              {schedulable.length === 1 ? "Programar envío" : `Programar ${schedulable.length} regalos`}
            </button>
          )}
          {phase === "review" && (sendable.length > 0 || schedulable.length === 0) && (
            <button onClick={startSending} disabled={sendable.length === 0}
              style={{ flex: 2, display: "flex", alignItems: "center", justifyContent: "center", gap: "8px", padding: "12px", borderRadius: "10px", border: "none", fontSize: "14px", fontWeight: 700, fontFamily: "'ReadexPro',sans-serif", background: sendable.length ? "var(--accent)" : "var(--bg-card)", color: sendable.length ? "#fff" : "var(--text-muted)", cursor: sendable.length ? "pointer" : "not-allowed" }}>
              <Send size={14} /> {sendable.length <= 1 ? "Enviar regalo" : `Enviar ${sendable.length} regalos`}
            </button>
          )}
          {phase === "done" && skipped.length > 0 && (
            <button onClick={() => schedule(skipped)} disabled={busy}
              style={{ flex: 2, display: "flex", alignItems: "center", justifyContent: "center", gap: "8px", padding: "12px", borderRadius: "10px", border: "1px solid var(--accent-border)", fontSize: "13px", fontWeight: 700, fontFamily: "'ReadexPro',sans-serif", background: "var(--accent-bg)", color: "var(--accent)", cursor: busy ? "wait" : "pointer" }}>
              {scheduling ? <Loader2 size={14} className="animate-spin" /> : <CalendarClock size={14} />}
              {skipped.length === 1 ? "Programar el que falta" : `Programar los ${skipped.length} que faltan`}
            </button>
          )}
          {phase === "scheduled" && (
            <button onClick={() => { close(); navigate("/scheduled"); }}
              style={{ flex: 2, display: "flex", alignItems: "center", justifyContent: "center", gap: "8px", padding: "12px", borderRadius: "10px", border: "none", fontSize: "14px", fontWeight: 700, fontFamily: "'ReadexPro',sans-serif", background: "var(--accent)", color: "#fff", cursor: "pointer" }}>
              <CalendarClock size={14} /> Ver programados
            </button>
          )}
          {(phase === "done" || phase === "scheduled") && sentCount > 0 && (
            <button onClick={() => { onReceipt(buildReceipt(check!.target.displayName)); close(); }}
              style={{ flex: 2, display: "flex", alignItems: "center", justifyContent: "center", gap: "8px", padding: "12px", borderRadius: "10px", border: "none", fontSize: "14px", fontWeight: 700, fontFamily: "'ReadexPro',sans-serif", background: "var(--accent)", color: "#fff", cursor: "pointer" }}>
              <ReceiptIcon size={14} /> Ver comprobante
            </button>
          )}
          <button onClick={close} disabled={busy}
            style={{ flex: 1, padding: "11px", borderRadius: "10px", background: "transparent", border: "1px solid var(--border)", color: "var(--text-muted)", fontSize: "13px", cursor: busy ? "not-allowed" : "pointer", fontFamily: ff, opacity: busy ? 0.5 : 1 }}>
            {phase === "done" || phase === "scheduled" ? "Cerrar" : "Cancelar"}
          </button>
        </div>
      </motion.div>
    </div>
  );
};

export default SendGiftsModal;
