import React, { useEffect, useState, useCallback, useRef, useMemo } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import api from "../lib/api";
import ItemCard from "../components/products/ItemCard";
import AccountCard from "../components/products/AccountCard";
import PavosModal from "../components/products/PavosModal";
import SendGiftsModal, { SendMode } from "../components/products/SendGiftsModal";
import GiftReceiptModal, { Receipt } from "../components/products/GiftReceiptModal";
import CartBar from "../components/products/CartBar";
import { Account, mapAccount, rawAccountResponse } from "../components/accounts";
import { useAccountAlerts } from "../components/accounts/AccountAlerts";
import MainContent from "../components/navigation/MainContent";
import { Search, Wand2, Gamepad2 } from "lucide-react";
import usePageTitle from "../hooks/usePageTitle";
import useShopCountdown from "../hooks/useShopCountdown";
import usePolling from "../hooks/usePolling";

export type RawEntry = any;

export interface ShopEntry {
  regularPrice: number; finalPrice: number; offerId?: string;
  /** When it leaves the shop (ISO). */
  outDate?: string;
  itemDisplay: {
    name: string; type: string; image: string; vBucks: number;
    rarity: string; category: string;
    color?: string; color2?: string; color3?: string;
    backgroundColor?: string; backgroundColor2?: string;
  };
}

const AUTO_REFRESH_INTERVAL = 60 * 1000; // 60 segundos
const LIVE_SYNC_MIN_AGE = 60 * 1000; // no re-leer de Epic una cuenta leída hace menos de 1 min
const SHOP_REFRESH_INTERVAL = 10 * 60 * 1000; // 10 min — cubre la rotación diaria de la tienda
const MODE_KEY = "kidstore-send-mode";

const readMode = (): SendMode => {
  try { return localStorage.getItem(MODE_KEY) === "auto" ? "auto" : "manual"; } catch { return "manual"; }
};

// Isolated so the once-a-second tick re-renders only these few characters and
// not the whole page (150+ item cards).
const ShopCountdown: React.FC = () => <>{useShopCountdown()}</>;

/** What the checker page passes when it sends the operator here. */
interface ArrivalState { customer?: string; accountId?: string; auto?: boolean }

const ProductsPage: React.FC = () => {
  usePageTitle("Regalos");
  const location = useLocation();
  const navigate = useNavigate();
  const { report, version, refresh: refreshAlerts } = useAccountAlerts();

  const [itemsByCategory, setItemsByCategory] = useState<Record<string, ShopEntry[]>>({});
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [accountsLoaded, setAccountsLoaded] = useState(false);
  const [selectedAccount, setSelectedAccount] = useState<Account | null>(null);
  const [selectedAccountPavos, setSelectedAccountPavos] = useState<Account | null>(null);
  const [searchTerm, setSearchTerm] = useState("");
  const [loading, setLoading] = useState(true);
  const [showPavosModal, setShowPavosModal] = useState(false);
  const [shopError, setShopError] = useState(false);
  const [pickAccountHint, setPickAccountHint] = useState(false);
  const [lastRefreshed, setLastRefreshed] = useState<Date>(new Date());

  // Sending: who sends (automatic or the chosen account), the order being put
  // together, the items of the open send window, and the receipt to show.
  const [mode, setModeState] = useState<SendMode>(readMode);
  const [cart, setCart] = useState<ShopEntry[]>([]);
  const [sendItems, setSendItems] = useState<ShopEntry[] | null>(null);
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const [lastCustomer, setLastCustomer] = useState("");

  const setMode = useCallback((m: SendMode) => {
    setModeState(m);
    try { localStorage.setItem(MODE_KEY, m); } catch { /* storage blocked */ }
  }, []);

  const fetchShop = useCallback(async () => {
    try {
      const res = await fetch("https://fortnite-api.com/v2/shop?language=es-419");
      if (!res.ok) throw new Error(`shop HTTP ${res.status}`);
      const json = await res.json();
      const entries = json.data?.entries;
      // Never replace a good shop with an empty/garbled one.
      if (!Array.isArray(entries) || entries.length === 0) throw new Error("shop response without entries");
      const map: Record<string, ShopEntry[]> = {};
      entries.forEach((entry: any) => {
        // Without an offer id Epic cannot be asked to gift it.
        if (entry.giftable === false || !entry.offerId) return;
        const category = entry.layout?.name || "Otros";
        const item = entry.brItems?.[0] || entry.cars?.[0] || entry.instruments?.[0] || entry.tracks?.[0] || entry.legoKits?.[0];
        if (!item) return;
        const name = entry.bundle?.name || (item as any).name || (item as any).title || entry.devName || "Sin nombre";
        const image = entry.newDisplayAsset?.renderImages?.[0]?.image || entry.bundle?.image || (item as any).images?.icon || (item as any).images?.small || (item as any).albumArt || "";
        const rarity = (item as any).rarity?.displayValue || (item as any).rarity?.value || "Común";
        const type = entry.bundle?.info || (item as any).type?.displayValue || entry.layout?.name || "Desconocido";
        const color = entry.colors?.color1 ? `#${entry.colors.color1}` : "";
        const color2 = entry.colors?.color2 ? `#${entry.colors.color2}` : "";
        const color3 = entry.colors?.color3 ? `#${entry.colors.color3}` : "";
        const backgroundColor = entry.colors?.textBackgroundColor ? `#${entry.colors.textBackgroundColor}` : "";
        const backgroundColor2 = entry.colors?.color2 ? `#${entry.colors.color2}` : "";
        const displayItem: ShopEntry = {
          regularPrice: entry.regularPrice ?? 0, finalPrice: entry.finalPrice ?? 0,
          offerId: entry.offerId,
          outDate: typeof entry.outDate === "string" ? entry.outDate : undefined,
          itemDisplay: { name, type, image, vBucks: entry.finalPrice ?? 0, rarity, category, color, color2, color3, backgroundColor, backgroundColor2 },
        };
        if (!map[category]) map[category] = [];
        map[category].push(displayItem);
      });
      setItemsByCategory(map); setShopError(false); setLoading(false);
    } catch (err) {
      console.error(err);
      setShopError(true); setLoading(false); // keeps whatever shop was already loaded
    }
  }, []);

  const fetchAccounts = useCallback(async () => {
    try {
      const res = await api.get("/fortniteaccountsofuser");
      const data: rawAccountResponse = res.data;
      const parsed: Account[] = (data.success ? data.gameAccounts ?? [] : []).map(mapAccount).sort((a: Account, b: Account) => {
        // Usable accounts first, those with more free gift slots first;
        // disconnected ones last.
        if (!!a.needsRelink !== !!b.needsRelink) return a.needsRelink ? 1 : -1;
        const aRemaining = a.giftSlotStatus?.remaining_gifts ?? a.remainingGifts ?? 0;
        const bRemaining = b.giftSlotStatus?.remaining_gifts ?? b.remainingGifts ?? 0;
        const aReady = aRemaining > 0 ? 1 : 0;
        const bReady = bRemaining > 0 ? 1 : 0;
        if (aReady !== bReady) return bReady - aReady;
        return bRemaining - aRemaining;
      });
      setAccounts(parsed);
      report(parsed);
      setLastRefreshed(new Date());
      // A selection that was removed, or that Epic disconnected, is dropped.
      setSelectedAccount(prev => {
        if (!prev) return prev;
        const now = parsed.find(a => a.id === prev.id);
        return now && !now.needsRelink ? now : null;
      });
      setSelectedAccountPavos(prev => {
        if (!prev) return prev;
        return parsed.find(a => a.id === prev.id) ?? prev;
      });
    } catch (err) { console.error(err); }
    finally { setAccountsLoaded(true); }
  }, [report]);

  // Initial load, then poll accounts every 60s and re-fetch the shop every
  // 10 min so a stale offerId (after the daily rotation) can't cause a gift
  // that silently fails at Epic. Both pause while the tab is hidden.
  useEffect(() => { fetchShop(); }, [fetchShop]);
  // (also after an account is linked again from the alert banner)
  useEffect(() => { fetchAccounts(); }, [fetchAccounts, version]);
  usePolling(fetchAccounts, AUTO_REFRESH_INTERVAL);
  usePolling(fetchShop, SHOP_REFRESH_INTERVAL);

  // Keep the real pavos / gift slots live: while this page is open and visible,
  // ask the backend to re-read every account from Epic (one at a time, spaced
  // out) when its last sync is older than a minute. Disconnected accounts are
  // skipped (they cannot be read until they are linked again).
  const accountsRef = useRef<Account[]>([]);
  accountsRef.current = accounts;
  const liveSyncRunning = useRef(false);

  const liveSync = useCallback(async () => {
    if (liveSyncRunning.current || document.visibilityState !== "visible") return;
    liveSyncRunning.current = true;
    try {
      let touched = false;
      for (const acc of accountsRef.current) {
        if (acc.needsRelink) continue;
        const last = acc.pavosSyncedAt ? new Date(acc.pavosSyncedAt).getTime() : 0;
        if (Date.now() - last < LIVE_SYNC_MIN_AGE) continue;
        try {
          await api.post("/refreshpavos", { account_id: acc.id });
          touched = true;
        } catch (err: any) {
          // a newly disconnected account: show it right away
          if (err?.response?.data?.needs_relink) touched = true;
        }
        await new Promise(r => setTimeout(r, 1000));
      }
      if (touched) await fetchAccounts();
    } finally { liveSyncRunning.current = false; }
  }, [fetchAccounts]);

  useEffect(() => {
    if (accounts.length === 0) return;
    const first = setTimeout(liveSync, 1500);
    const iv = setInterval(liveSync, AUTO_REFRESH_INTERVAL);
    return () => { clearTimeout(first); clearInterval(iv); };
    // re-arm only when the set of accounts changes, not on every poll
  }, [accounts.length, liveSync]);

  // Coming from the checker: remember the customer (and the account picked there).
  useEffect(() => {
    const st = location.state as ArrivalState | null;
    if (!st) return;
    if (st.customer) setLastCustomer(st.customer);
    if (st.auto) setMode("auto");
    if (st.accountId) {
      setMode("manual");
      setSelectedAccount(prev => accountsRef.current.find(a => a.id === st.accountId) ?? prev);
      // the accounts may not be loaded yet: retried below once they are
    }
    navigate(location.pathname, { replace: true, state: st.accountId ? { pendingAccount: st.accountId } : null });
    // only on arrival
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    const pending = (location.state as { pendingAccount?: string } | null)?.pendingAccount;
    if (!pending || accounts.length === 0) return;
    const acc = accounts.find(a => a.id === pending);
    if (acc && !acc.needsRelink) setSelectedAccount(acc);
    navigate(location.pathname, { replace: true, state: null });
  }, [accounts, location.state, location.pathname, navigate]);

  const needAccount = () => {
    setPickAccountHint(true);
    setTimeout(() => setPickAccountHint(false), 4000);
  };

  // "Regalar" on one item: send just that one.
  const handleItemClick = useCallback((item: ShopEntry) => {
    if (mode === "manual" && !selectedAccount) { needAccount(); return; }
    setSendItems([item]);
  }, [mode, selectedAccount]);

  const toggleCart = useCallback((item: ShopEntry) => {
    setCart(prev => prev.some(i => i.offerId === item.offerId)
      ? prev.filter(i => i.offerId !== item.offerId)
      : [...prev, item]);
  }, []);
  const cartIds = useMemo(() => new Set(cart.map(i => i.offerId)), [cart]);

  const sendCart = () => {
    if (cart.length === 0) return;
    if (mode === "manual" && !selectedAccount) { needAccount(); return; }
    setSendItems(cart);
  };

  const selectAccount = (account: Account) => {
    // Picking an account means "send from this one".
    if (selectedAccount?.id === account.id) { setSelectedAccount(null); return; }
    setSelectedAccount(account);
    setMode("manual");
  };

  const today = new Date();
  const dateStr = today.toLocaleDateString("es-ES", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  const dateCapitalized = dateStr.charAt(0).toUpperCase() + dateStr.slice(1);

  // Formatear hora del último refresh
  const lastRefreshedStr = lastRefreshed.toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit", second: "2-digit" });

  const modeBtn = (active: boolean): React.CSSProperties => ({
    display: "flex", alignItems: "center", gap: "6px", padding: "7px 14px", borderRadius: "9px", border: "none",
    cursor: "pointer", fontFamily: "'Manrope',sans-serif", fontSize: "12px", fontWeight: active ? 700 : 500,
    background: active ? "var(--accent)" : "transparent", color: active ? "#fff" : "var(--text-secondary)",
  });

  return (
    <MainContent>
      {sendItems && (
        <SendGiftsModal
          items={sendItems}
          mode={mode === "manual" && selectedAccount ? "manual" : "auto"}
          account={selectedAccount}
          initialCustomer={lastCustomer}
          onModeChange={setMode}
          onReceipt={setReceipt}
          onClose={({ sentOfferIds, scheduledOfferIds, customer }) => {
            setSendItems(null);
            if (customer) setLastCustomer(customer);
            const handled = [...sentOfferIds, ...scheduledOfferIds];
            if (handled.length) setCart(prev => prev.filter(i => !handled.includes(i.offerId!)));
            if (sentOfferIds.length) {
              fetchAccounts();
              refreshAlerts();
            }
          }}
        />
      )}

      {receipt && <GiftReceiptModal receipt={receipt} onClose={() => setReceipt(null)} />}

      {showPavosModal && selectedAccountPavos && (
        <PavosModal
          account={selectedAccountPavos}
          onClose={() => { setShowPavosModal(false); fetchAccounts(); }}
          onRefresh={fetchAccounts}
          onPavosUpdated={updated => {
            const normalize = (id: string) => id.replace(/-/g, "");
            setAccounts(prev => prev.map(a =>
              normalize(a.id) === normalize(updated.account_id)
                ? { ...a, pavos: updated.new_pavos } : a
            ));
            setSelectedAccount(prev =>
              prev && normalize(prev.id) === normalize(updated.account_id)
                ? { ...prev, pavos: updated.new_pavos } : prev
            );
            setSelectedAccountPavos(prev =>
              prev && normalize(prev.id) === normalize(updated.account_id)
                ? { ...prev, pavos: updated.new_pavos } : prev
            );
          }}
        />
      )}

      <div style={{ fontFamily: "'Manrope',sans-serif", paddingBottom: cart.length ? "90px" : 0 }}>
        <section style={{ marginBottom: "32px" }}>
          {/* Header cuentas con indicador de auto-refresh */}
          <h1 style={{ fontFamily: "'ReadexPro',sans-serif", fontSize: "18px", fontWeight: 700, color: "var(--text-primary)", textAlign: "center", marginBottom: "4px" }}>
            🛍️ {mode === "auto" ? "Tus cuentas" : "Selecciona una cuenta"}
          </h1>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: "10px", marginBottom: "12px", flexWrap: "wrap" }}>
            <p style={{ fontSize: "12px", color: "var(--text-muted)", margin: 0 }}>
              {accountsLoaded ? `${accounts.length} cuenta${accounts.length === 1 ? "" : "s"} disponible${accounts.length === 1 ? "" : "s"}` : "Cargando cuentas..."}
            </p>
            <span style={{ color: "var(--border)" }}>·</span>
            <div style={{ display: "flex", alignItems: "center", gap: "5px" }}>
              {/* Punto verde pulsante indicando auto-refresh activo */}
              <div style={{ width: "6px", height: "6px", borderRadius: "50%", background: "var(--success)", animation: "pulse 2s infinite" }}/>
              <span style={{ fontSize: "11px", color: "var(--text-muted)" }}>
                Actualizado a las {lastRefreshedStr}
              </span>
            </div>
          </div>

          {/* Who sends the gifts */}
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "6px", marginBottom: "16px" }}>
            <div role="radiogroup" aria-label="Cuenta que envía los regalos"
              style={{ display: "inline-flex", gap: "4px", padding: "3px", borderRadius: "11px", background: "var(--bg-card)", border: "1px solid var(--border)" }}>
              <button role="radio" aria-checked={mode === "auto"} style={modeBtn(mode === "auto")} onClick={() => setMode("auto")}>
                <Wand2 size={13} /> Envío automático
              </button>
              <button role="radio" aria-checked={mode === "manual"} style={modeBtn(mode === "manual")} onClick={() => setMode("manual")}>
                <Gamepad2 size={13} /> Elegir cuenta
              </button>
            </div>
            <p style={{ margin: 0, fontSize: "11px", color: "var(--text-muted)", textAlign: "center", maxWidth: "560px", lineHeight: 1.45 }}>
              {mode === "auto"
                ? "No hace falta elegir cuenta: al enviar, la web usa las cuentas que el cliente tiene agregadas hace 48 h y con regalos disponibles."
                : selectedAccount
                  ? <>Los regalos saldrán de <strong style={{ color: "var(--pink)" }}>{selectedAccount.displayName}</strong>. Toca otra cuenta para cambiarla.</>
                  : "Toca la cuenta que enviará los regalos."}
            </p>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(160px,1fr))", gap: "12px" }}>
            {accounts.length > 0 ? (
              accounts.map(account => (
                <AccountCard
                  key={account.id}
                  account={account}
                  onClick={() => selectAccount(account)}
                  selected={mode === "manual" && selectedAccount?.id === account.id}
                  onRefresh={fetchAccounts}
                  showGiftStatus={true}
                  handleAddPavos={() => {
                    setSelectedAccountPavos(account);
                    setShowPavosModal(true);
                  }}
                />
              ))
            ) : (
              <p style={{ color: "var(--text-muted)", textAlign: "center", gridColumn: "1/-1", fontSize: "13px" }}>
                {accountsLoaded ? "No tienes cuentas de Fortnite" : "Cargando cuentas..."}
              </p>
            )}
          </div>
        </section>

        <div style={{ borderTop: "1px solid var(--border)", marginBottom: "28px" }} />

        <section style={{ marginBottom: "24px", textAlign: "center" }}>
          <h2 style={{ fontFamily: "'ReadexPro',sans-serif", fontSize: "20px", fontWeight: 700, color: "var(--text-primary)", margin: "0 0 6px" }}>
            🎁 Tienda de objetos de Fortnite
          </h2>
          <p style={{ fontSize: "13px", color: "var(--text-secondary)", margin: "0 0 8px" }}>{dateCapitalized}</p>
          <div style={{ display: "inline-flex", alignItems: "center", gap: "6px", background: "var(--bg-card)", border: "1px solid var(--border)", borderRadius: "20px", padding: "4px 12px" }}>
            <div style={{ width: "7px", height: "7px", borderRadius: "50%", background: "var(--success)", animation: "pulse 2s infinite" }} />
            <span style={{ fontSize: "12px", color: "var(--text-secondary)" }}>
              Nuevos artículos en{" "}
              <span style={{ color: "var(--accent)", fontWeight: 700, fontFamily: "monospace" }}><ShopCountdown /></span>
              {" "}UTC
            </span>
          </div>
          <p style={{ fontSize: "12px", color: "var(--text-muted)", margin: "10px 0 0" }}>
            Toca <strong style={{ color: "var(--accent)" }}>＋</strong> en varios objetos para enviarlos juntos al mismo cliente, o «Regalar» para enviar uno solo.
          </p>
          <style>{`@keyframes pulse{0%,100%{opacity:1}50%{opacity:0.4}}`}</style>
        </section>

        <div style={{ position: "relative", maxWidth: "380px", margin: "0 auto 28px" }}>
          <Search size={15} color="var(--text-muted)"
            style={{ position: "absolute", left: "13px", top: "50%", transform: "translateY(-50%)" }} />
          <input type="text" placeholder="Buscar objeto..."
            onChange={e => setSearchTerm(e.target.value.toLowerCase())}
            style={{ width: "100%", padding: "10px 14px 10px 38px", borderRadius: "10px", background: "var(--bg-input)", border: "1px solid var(--border)", color: "var(--text-primary)", fontSize: "13px", fontFamily: "'Manrope',sans-serif", outline: "none", transition: "border-color 0.15s" }}
            onFocus={e => (e.target.style.borderColor = "var(--accent)")}
            onBlur={e => (e.target.style.borderColor = "var(--border)")} />
        </div>

        {pickAccountHint && (
          <p style={{ textAlign: "center", color: "var(--warning)", fontSize: "13px", marginTop: "-12px", marginBottom: "16px" }}>
            Selecciona arriba la cuenta que enviará los regalos, o activa «Envío automático».
          </p>
        )}

        {shopError && (
          <div style={{ textAlign: "center", margin: "0 auto 20px", maxWidth: "420px", padding: "12px 16px", borderRadius: "12px", background: "var(--danger-bg)", border: "1px solid var(--danger-border)" }}>
            <p style={{ color: "var(--danger)", fontSize: "13px", margin: "0 0 8px" }}>
              {Object.keys(itemsByCategory).length ? "No se pudo actualizar la tienda; se muestra la última cargada." : "No se pudo cargar la tienda de Fortnite."}
            </p>
            <button onClick={() => { setLoading(true); fetchShop(); }}
              style={{ padding: "7px 16px", borderRadius: "9px", background: "var(--bg-card)", border: "1px solid var(--border)", color: "var(--text-secondary)", fontSize: "12px", cursor: "pointer", fontFamily: "'Manrope',sans-serif" }}>
              Reintentar
            </button>
          </div>
        )}

        {loading ? (
          <p style={{ textAlign: "center", color: "var(--text-muted)", fontSize: "14px" }}>Cargando tienda...</p>
        ) : (
          Object.entries(itemsByCategory).map(([category, items]) => {
            const filtered = items.filter(i => i.itemDisplay.name.toLowerCase().includes(searchTerm));
            if (!filtered.length) return null;
            return (
              <div key={category} style={{ marginBottom: "36px" }}>
                <h3 style={{ fontFamily: "'ReadexPro',sans-serif", fontSize: "11px", fontWeight: 600, color: "var(--text-muted)", letterSpacing: "0.1em", textTransform: "uppercase", marginBottom: "14px", paddingBottom: "8px", borderBottom: "1px solid var(--border)" }}>
                  {category}
                </h3>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(150px,1fr))", gap: "12px" }}>
                  {filtered.map((item, idx) => (
                    <ItemCard key={`${item.offerId}-${idx}`} item={item} inCart={cartIds.has(item.offerId)}
                      onClick={handleItemClick} onToggleCart={toggleCart} />
                  ))}
                </div>
              </div>
            );
          })
        )}
      </div>

      <CartBar items={cart} onSend={sendCart} onClear={() => setCart([])} onRemove={toggleCart} />
    </MainContent>
  );
};

export default ProductsPage;
