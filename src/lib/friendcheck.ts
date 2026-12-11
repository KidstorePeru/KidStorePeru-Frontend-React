import axios from "axios";
import api from "./api";

/** Friendship of one of the shop's accounts with a customer (see POST /friendcheck). */
export type FriendStatus = "giftable" | "waiting" | "pending" | "none" | "unknown";

export interface CheckedAccount {
  id: string;
  displayName: string;
  status: FriendStatus;
  /** When they became friends (or the customer sent the request). */
  since?: string | null;
  /** waiting: when the 48 h are over and it can gift. */
  giftableAt?: string | null;
  /** When Epic gave this answer, and whether it was just now. */
  checkedAt?: string | null;
  live: boolean;
  /** unknown: why it could not be told. */
  problem?: string;
  remainingGifts: number;
  nextSlotAt?: string | null;
  pavos: number;
  pavosSyncedAt?: string;
  needsRelink: boolean;
  friendsCount?: number;
  friendsMax?: number;
  friendsFull: boolean;
}

export interface FriendCheck {
  target: { accountId: string; displayName: string };
  checkedAt: string;
  /** Sorted: accounts that can gift first, then the ones that will soonest. */
  accounts: CheckedAccount[];
}

export class FriendCheckError extends Error {
  constructor(message: string, readonly details?: string, readonly needsRelink = false, readonly notFound = false) {
    super(message);
  }
}

/**
 * Tells which of the operator's accounts can gift the customer. With
 * accountIds only those accounts are checked; live asks Epic instead of using
 * the cached friend lists (slower, always current).
 */
export async function checkCustomer(name: string, opts: { accountIds?: string[]; live?: boolean } = {}): Promise<FriendCheck> {
  try {
    const res = await api.post("/friendcheck", {
      display_name: name.trim(),
      account_ids: opts.accountIds,
      live: !!opts.live,
    }, { timeout: 60_000 });
    return res.data as FriendCheck;
  } catch (err) {
    if (axios.isAxiosError(err) && err.response?.data) {
      const d = err.response.data;
      throw new FriendCheckError(d.error || "No se pudo comprobar al cliente.", d.details, !!d.needs_relink, err.response.status === 404);
    }
    throw new FriendCheckError("No se pudo conectar. Revisa tu conexión e inténtalo de nuevo.");
  }
}

export { canGiftNow, planOrder } from "./orderPlan";
export type { PlanLine } from "./orderPlan";
