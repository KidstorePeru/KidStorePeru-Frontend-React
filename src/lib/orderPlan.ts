import type { CheckedAccount } from "./friendcheck";

/** Accounts that can gift the customer right now (friends for 48 h, a free slot, connected). */
export const canGiftNow = (a: CheckedAccount) => a.status === "giftable" && !a.needsRelink && a.remainingGifts > 0;

export interface PlanLine<T> {
  item: T;
  /** The account that will send it, or null when none can. */
  account: CheckedAccount | null;
  /** Why no account can send it. */
  reason?: string;
}

/**
 * Plans who sends each item of an order: the most expensive items first, each
 * from the account already used when it still has a slot and enough pavos (so
 * the customer gets the order from as few senders as possible), otherwise from
 * the account with the most free slots. The server makes the final choice when
 * sending; this is the preview the operator confirms.
 */
type Seat = { account: CheckedAccount; slots: number; budget: number };

export function planOrder<T>(items: T[], priceOf: (item: T) => number, accounts: CheckedAccount[]): PlanLine<T>[] {
  const pool: Seat[] = accounts
    .filter(canGiftNow)
    .map(a => ({ account: a, slots: a.remainingGifts, budget: a.pavos }))
    .sort((x, y) => y.slots - x.slots || y.budget - x.budget);

  const byPrice = items.map((item, i) => ({ item, i })).sort((x, y) => priceOf(y.item) - priceOf(x.item));
  const lines: PlanLine<T>[] = new Array(items.length);
  let current: Seat | null = null;
  for (const { item, i } of byPrice) {
    const price = priceOf(item);
    const fits = (p: Seat) => p.slots > 0 && p.budget >= price;
    const chosen: Seat | null = current && fits(current) ? current : pool.find(fits) ?? null;
    if (chosen) {
      chosen.slots--;
      chosen.budget -= price;
      current = chosen;
      lines[i] = { item, account: chosen.account };
    } else {
      const withSlots = pool.filter(p => p.slots > 0);
      lines[i] = {
        item,
        account: null,
        reason: pool.length === 0
          ? "Ninguna cuenta puede regalarle ahora."
          : withSlots.length === 0
            ? "No quedan regalos disponibles en las cuentas amigas."
            : "Ninguna cuenta amiga tiene pavos suficientes.",
      };
    }
  }
  return lines;
}
