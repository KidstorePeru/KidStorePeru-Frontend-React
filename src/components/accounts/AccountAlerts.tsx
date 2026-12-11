import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { CheckCircle, XCircle, X } from "lucide-react";
import api from "../../lib/api";
import { Account, mapAccount, rawAccountResponse } from "./types";
import AddAccountModal from "./AddAccountModal";
import { ScheduledGift } from "../../lib/scheduled";

/**
 * Watches the linked accounts from every page, so an account that Epic
 * disconnected (it has to be linked again) is noticed right away instead of
 * when a gift fails: a banner on top of every page, a badge in the menu, a
 * counter in the tab title and, if the operator turns them on, desktop
 * notifications that work even with the tab in the background.
 *
 * It also follows the scheduled gifts (sent by the server by itself): how many
 * wait or need a look (menu badges), and a notice when one goes out or fails.
 */

interface AlertsContext {
  /** Accounts that need to be linked again. */
  broken: Account[];
  /** Grows every time an account is linked again (pages reload their data). */
  version: number;
  /** Reload the accounts now. */
  refresh: () => void;
  /** Share accounts a page just loaded (avoids waiting for the next check). */
  report: (accounts: Account[]) => void;
  /** Open the window to link an account again (or a new one). */
  relink: (account?: Account) => void;
  notifications: {
    supported: boolean;
    enabled: boolean;
    enable: () => void;
    disable: () => void;
  };
  /** Scheduled gifts still to send, and the ones that could not be sent. */
  scheduled: { active: number; failed: number };
  /** Read the scheduled gifts again now (after scheduling, cancelling...). */
  refreshScheduled: () => void;
}

const noop = () => undefined;
const Ctx = createContext<AlertsContext>({
  broken: [], version: 0, refresh: noop, report: noop, relink: noop,
  notifications: { supported: false, enabled: false, enable: noop, disable: noop },
  scheduled: { active: 0, failed: 0 }, refreshScheduled: noop,
});

export const useAccountAlerts = () => useContext(Ctx);

const CHECK_EVERY_MS = 60_000;
const NOTIFY_PREF = "kidstore-relink-notifications";
// The server time of the last scheduled-gifts summary read (shared by the tabs).
const SCHEDULED_SEEN = "kidstore-scheduled-seen";
const TOAST_MS = 12_000;

interface Toast {
  id: string;
  ok: boolean;
  title: string;
  body: string;
}

const readSeen = () => { try { return localStorage.getItem(SCHEDULED_SEEN); } catch { return null; } };
const writeSeen = (v: string) => { try { localStorage.setItem(SCHEDULED_SEEN, v); } catch { /* storage blocked */ } };

/** Notices for scheduled gifts that went out or failed, one per order and outcome. */
function scheduledNotices(events: ScheduledGift[]): Toast[] {
  const groups = new Map<string, ScheduledGift[]>();
  for (const e of events) {
    const k = `${e.orderId}:${e.status}`;
    groups.set(k, [...(groups.get(k) ?? []), e]);
  }
  return [...groups.entries()].map(([k, list]) => {
    const first = list[0];
    const ok = first.status === "sent";
    const what = list.length === 1 ? first.itemName : `${list.length} regalos`;
    return {
      id: `${k}:${list.map(g => g.id).join(",")}`,
      ok,
      title: ok ? "Regalo programado enviado" : "No se pudo enviar un regalo programado",
      body: ok
        ? `${what} para ${first.receiverName}${first.sentAccountName ? ` desde ${first.sentAccountName}` : ""}.`
        : `${what} para ${first.receiverName}: ${first.waitingReason || first.lastError || "revísalo en Programados"}`,
    };
  });
}

const notificationsSupported = () => typeof window !== "undefined" && "Notification" in window;

const readPref = () => {
  try { return localStorage.getItem(NOTIFY_PREF) === "on"; } catch { return false; }
};
const writePref = (on: boolean) => {
  try { localStorage.setItem(NOTIFY_PREF, on ? "on" : "off"); } catch { /* storage blocked */ }
};

export const AccountAlertsProvider: React.FC<{ admin: boolean; children: React.ReactNode }> = ({ admin, children }) => {
  const [byId, setById] = useState<Map<string, Account>>(new Map());
  const [version, setVersion] = useState(0);
  const [relinkTarget, setRelinkTarget] = useState<{ name?: string } | null>(null);
  const [notifyOn, setNotifyOn] = useState(() =>
    readPref() && notificationsSupported() && Notification.permission === "granted");

  // Accounts already known to be broken: only newly broken ones are notified.
  const known = useRef<Set<string> | null>(null);
  const notifyRef = useRef(notifyOn);
  notifyRef.current = notifyOn;
  const byIdRef = useRef<Map<string, Account>>(new Map());
  const lastCheck = useRef(0);
  const [scheduled, setScheduled] = useState({ active: 0, failed: 0 });
  const [toasts, setToasts] = useState<Toast[]>([]);
  // events already announced by this tab (a summary may repeat the last ones)
  const announced = useRef<Set<string>>(new Set());

  const dismissToast = useCallback((id: string) => setToasts(list => list.filter(t => t.id !== id)), []);

  const refreshScheduled = useCallback(async () => {
    const since = readSeen();
    try {
      const res = await api.get("/scheduled/summary", { params: since ? { since } : {} });
      const d = res.data;
      if (!d?.success) return;
      setScheduled({ active: Number(d.active) || 0, failed: Number(d.failed) || 0 });
      if (typeof d.now === "string") writeSeen(d.now);
      const events: ScheduledGift[] = (Array.isArray(d.events) ? d.events : [])
        .filter((e: ScheduledGift) => !announced.current.has(`${e.id}:${e.status}`));
      events.forEach(e => announced.current.add(`${e.id}:${e.status}`));
      // The first read only sets where to start: nothing old is announced.
      if (!since || events.length === 0) return;
      const notices = scheduledNotices(events);
      setToasts(list => [...list, ...notices].slice(-4));
      notices.forEach(n => setTimeout(() => dismissToast(n.id), n.ok ? TOAST_MS : TOAST_MS * 2));
      if (notifyRef.current && notificationsSupported() && Notification.permission === "granted") {
        notices.forEach(n => {
          try { new Notification(`KidStore: ${n.title.toLowerCase()}`, { body: n.body, tag: `kidstore-scheduled-${n.id}` }); }
          catch { /* some browsers only allow notifications from a service worker */ }
        });
      }
    } catch { /* the next check will tell */ }
  }, [dismissToast]);

  const apply = useCallback((accounts: Account[], complete: boolean) => {
    const next = complete ? new Map<string, Account>() : new Map(byIdRef.current);
    accounts.forEach(a => next.set(a.id, a));
    byIdRef.current = next;

    const brokenNow = [...next.values()].filter(a => a.needsRelink);
    if (known.current && notifyRef.current && notificationsSupported() && Notification.permission === "granted") {
      const fresh = brokenNow.filter(a => !known.current!.has(a.id));
      if (fresh.length) {
        try {
          new Notification("KidStore: cuenta desconectada", {
            body: fresh.length === 1
              ? `${fresh[0].displayName} necesita volver a vincularse.`
              : `${fresh.map(a => a.displayName).join(", ")} necesitan volver a vincularse.`,
            tag: "kidstore-relink",
          });
        } catch { /* some browsers only allow notifications from a service worker */ }
      }
    }
    known.current = new Set(brokenNow.map(a => a.id));
    setById(next);
  }, []);

  const refresh = useCallback(async () => {
    lastCheck.current = Date.now();
    try {
      const res = await api.get(admin ? "/allfortniteaccounts" : "/fortniteaccountsofuser");
      const data: rawAccountResponse = res.data;
      if (data?.success) apply((data.gameAccounts ?? []).map(mapAccount), true);
    } catch { /* the next check will tell */ }
  }, [admin, apply]);

  // Checks right away, then every minute, also with the tab in the background
  // (browsers slow hidden tabs' timers to about once a minute, enough for this),
  // and again as soon as the operator comes back to the tab.
  useEffect(() => {
    refresh();
    refreshScheduled();
    const iv = setInterval(() => { refresh(); refreshScheduled(); }, CHECK_EVERY_MS);
    const onVisible = () => {
      if (document.visibilityState === "visible" && Date.now() - lastCheck.current > CHECK_EVERY_MS / 2) {
        refresh();
        refreshScheduled();
      }
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => { clearInterval(iv); document.removeEventListener("visibilitychange", onVisible); };
  }, [refresh, refreshScheduled]);

  const report = useCallback((accounts: Account[]) => apply(accounts, false), [apply]);
  const relink = useCallback((account?: Account) => setRelinkTarget({ name: account?.displayName }), []);

  const enable = useCallback(() => {
    if (!notificationsSupported()) return;
    Notification.requestPermission().then(p => {
      const on = p === "granted";
      writePref(on);
      setNotifyOn(on);
    }).catch(() => undefined);
  }, []);
  const disable = useCallback(() => { writePref(false); setNotifyOn(false); }, []);

  const broken = useMemo(
    () => [...byId.values()].filter(a => a.needsRelink).sort((a, b) => a.displayName.localeCompare(b.displayName)),
    [byId]);

  const value = useMemo<AlertsContext>(() => ({
    broken, version, refresh, report, relink,
    notifications: { supported: notificationsSupported(), enabled: notifyOn, enable, disable },
    scheduled, refreshScheduled,
  }), [broken, version, refresh, report, relink, notifyOn, enable, disable, scheduled, refreshScheduled]);

  return (
    <Ctx.Provider value={value}>
      {children}
      {relinkTarget && (
        <AddAccountModal
          expectedName={relinkTarget.name}
          onClose={() => setRelinkTarget(null)}
          onSuccess={() => { setVersion(v => v + 1); refresh(); }}
        />
      )}
      {toasts.length > 0 && (
        <div aria-live="polite" style={{ position: "fixed", right: "16px", bottom: "16px", zIndex: 90, display: "flex", flexDirection: "column", gap: "8px", maxWidth: "min(360px, calc(100vw - 32px))", fontFamily: "'Manrope', sans-serif" }}>
          {toasts.map(t => (
            <div key={t.id} role={t.ok ? "status" : "alert"} style={{
              display: "flex", gap: "10px", alignItems: "flex-start", padding: "11px 12px", borderRadius: "12px",
              background: "var(--bg-modal)", border: `1px solid ${t.ok ? "var(--success-border)" : "var(--danger-border)"}`,
              boxShadow: "0 10px 30px rgba(0,0,0,0.25)",
            }}>
              {t.ok ? <CheckCircle size={17} color="var(--success)" style={{ flexShrink: 0, marginTop: "1px" }} /> : <XCircle size={17} color="var(--danger)" style={{ flexShrink: 0, marginTop: "1px" }} />}
              <div style={{ flex: 1, minWidth: 0 }}>
                <p style={{ margin: 0, fontSize: "13px", fontWeight: 700, color: "var(--text-primary)" }}>{t.title}</p>
                <p style={{ margin: "2px 0 0", fontSize: "12px", color: "var(--text-secondary)", lineHeight: 1.4, wordBreak: "break-word" }}>{t.body}</p>
                <Link to="/scheduled" onClick={() => dismissToast(t.id)} style={{ fontSize: "12px", fontWeight: 700, color: "var(--accent)", textDecoration: "none" }}>Ver programados</Link>
              </div>
              <button onClick={() => dismissToast(t.id)} aria-label="Cerrar aviso" style={{ background: "none", border: "none", cursor: "pointer", padding: 0, display: "flex", color: "var(--text-muted)" }}>
                <X size={14} />
              </button>
            </div>
          ))}
        </div>
      )}
    </Ctx.Provider>
  );
};
