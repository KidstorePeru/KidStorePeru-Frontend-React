import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import api from "../../lib/api";
import { Account, mapAccount, rawAccountResponse } from "./types";
import AddAccountModal from "./AddAccountModal";

/**
 * Watches the linked accounts from every page, so an account that Epic
 * disconnected (it has to be linked again) is noticed right away instead of
 * when a gift fails: a banner on top of every page, a badge in the menu, a
 * counter in the tab title and, if the operator turns them on, desktop
 * notifications that work even with the tab in the background.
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
}

const noop = () => undefined;
const Ctx = createContext<AlertsContext>({
  broken: [], version: 0, refresh: noop, report: noop, relink: noop,
  notifications: { supported: false, enabled: false, enable: noop, disable: noop },
});

export const useAccountAlerts = () => useContext(Ctx);

const CHECK_EVERY_MS = 60_000;
const NOTIFY_PREF = "kidstore-relink-notifications";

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
    const iv = setInterval(refresh, CHECK_EVERY_MS);
    const onVisible = () => {
      if (document.visibilityState === "visible" && Date.now() - lastCheck.current > CHECK_EVERY_MS / 2) refresh();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => { clearInterval(iv); document.removeEventListener("visibilitychange", onVisible); };
  }, [refresh]);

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
  }), [broken, version, refresh, report, relink, notifyOn, enable, disable]);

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
    </Ctx.Provider>
  );
};
