import axios from "axios";
import api from "./api";
import { CheckedAccount } from "./friendcheck";
import { humanDuration } from "./format";

/**
 * Scheduled gifts: orders the server sends by itself as soon as one of the
 * accounts can gift the customer (when the 48 h of friendship are over or a
 * gift slot frees up). See POST /scheduled in the backend.
 */

export type ScheduledStatus = "pending" | "sending" | "sent" | "failed" | "cancelled";

export interface ScheduledGift {
  id: string;
  /** Items scheduled together share it. */
  orderId: string;
  position: number;
  createdByName: string;
  receiverId: string;
  receiverName: string;
  /** Fixed sender (null: any account that can). */
  accountId: string | null;
  accountName: string | null;
  offerId: string;
  itemName: string;
  itemImage: string;
  price: number;
  priceCents: number | null;
  message: string;
  status: ScheduledStatus;
  /** pending: when the server looks at it again. */
  nextAttemptAt: string;
  /** When the item leaves the shop (it is given up then). */
  expiresAt: string | null;
  attempts: number;
  waitingReason: string;
  lastError: string;
  sentAccountId: string | null;
  sentAccountName: string | null;
  transactionId: string | null;
  createdAt: string;
  finishedAt: string | null;
}

export type ScheduledView = "active" | "attention" | "done" | "all";

export interface ScheduleItemInput {
  offerId: string;
  name: string;
  image: string;
  price: number;
  priceCents: number;
  expiresAt?: string | null;
}

export interface ScheduleResult {
  orderId: string;
  canSendNow: boolean;
  nextAttemptAt: string;
  waitingReason: string;
  items: ScheduledGift[];
}

/** The backend's message (and details) of a failed request. */
export function apiError(err: unknown, fallback: string): { text: string; details?: string } {
  if (axios.isAxiosError(err)) {
    if (!err.response) return { text: "No se pudo conectar. Revisa tu conexión e inténtalo de nuevo." };
    const d = err.response.data || {};
    return { text: d.error || fallback, details: d.details };
  }
  return { text: fallback };
}

export async function scheduleGifts(input: {
  receiverId: string;
  receiverName: string;
  accountId?: string;
  items: ScheduleItemInput[];
}): Promise<ScheduleResult> {
  const res = await api.post("/scheduled", {
    receiver_id: input.receiverId,
    receiver_username: input.receiverName,
    account_id: input.accountId,
    items: input.items.map(i => ({
      gift_id: i.offerId,
      gift_name: i.name,
      gift_image: i.image,
      gift_price: i.price,
      price_cents: i.priceCents,
      expires_at: i.expiresAt || undefined,
    })),
  });
  return res.data as ScheduleResult;
}

export async function listScheduled(view: ScheduledView, receiverId?: string) {
  const res = await api.get("/scheduled", { params: { view, receiver_id: receiverId } });
  return res.data as { items: ScheduledGift[]; active: number; failed: number };
}

export async function cancelScheduled(ids: string[]): Promise<number> {
  const res = await api.post("/scheduled/cancel", { ids });
  return Number(res.data?.cancelled ?? 0);
}

export async function retryScheduled(ids: string[]): Promise<number> {
  const res = await api.post("/scheduled/retry", { ids });
  return Number(res.data?.queued ?? 0);
}

export interface ScheduledOrder {
  orderId: string;
  receiverId: string;
  receiverName: string;
  createdByName: string;
  createdAt: string;
  accountName: string | null;
  items: ScheduledGift[];
}

/** Groups scheduled gifts by order, keeping the order they came in. */
export function groupOrders(items: ScheduledGift[]): ScheduledOrder[] {
  const byId = new Map<string, ScheduledOrder>();
  for (const g of items) {
    let o = byId.get(g.orderId);
    if (!o) {
      o = {
        orderId: g.orderId, receiverId: g.receiverId, receiverName: g.receiverName,
        createdByName: g.createdByName, createdAt: g.createdAt, accountName: g.accountName, items: [],
      };
      byId.set(g.orderId, o);
    }
    o.items.push(g);
  }
  const orders = [...byId.values()];
  orders.forEach(o => o.items.sort((a, b) => a.position - b.position));
  return orders;
}

export const isOpen = (g: ScheduledGift) => g.status === "pending" || g.status === "failed";

export const STATUS_LABEL: Record<ScheduledStatus, string> = {
  pending: "En espera",
  sending: "Enviando",
  sent: "Enviado",
  failed: "Revisar",
  cancelled: "Cancelado",
};

/**
 * When the order could start going out, from the friend check of the accounts
 * that would send it: the soonest moment one of them is a friend for 48 h, or
 * gets a gift slot back, with enough pavos. null when nothing says (the
 * customer has not added any account yet, or they lack pavos).
 */
export function estimateStart(accounts: CheckedAccount[], minPrice: number, now: number): { at: number; why: string } | null {
  let best: { at: number; why: string } | null = null;
  for (const a of accounts) {
    if (a.needsRelink || a.pavos < minPrice) continue;
    let at = NaN;
    let why = "";
    if (a.status === "waiting" && a.giftableAt) {
      at = new Date(a.giftableAt).getTime();
      why = `cuando ${a.displayName} cumpla las 48 h de amistad`;
    } else if (a.status === "giftable" && a.remainingGifts <= 0 && a.nextSlotAt) {
      at = new Date(a.nextSlotAt).getTime();
      why = `cuando ${a.displayName} recupere un regalo`;
    } else if (a.status === "giftable" && a.remainingGifts > 0) {
      at = now;
      why = `ahora, desde ${a.displayName}`;
    }
    if (Number.isFinite(at) && (!best || at < best.at)) best = { at: Math.max(at, now), why };
  }
  return best;
}

/** "en 5 h 20 min (jue 14:30)" for a moment ahead. */
export function whenText(at: number, now: number = Date.now()): string {
  if (at - now < 60_000) return "en menos de 1 min";
  const d = new Date(at);
  const clock = d.toLocaleString("es-PE", Math.abs(at - now) < 6 * 86_400_000
    ? { weekday: "short", hour: "2-digit", minute: "2-digit" }
    : { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
  return `en ${humanDuration(at - now)} (${clock})`;
}
