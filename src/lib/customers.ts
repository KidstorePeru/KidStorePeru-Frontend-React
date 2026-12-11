import api from "./api";
import { CENTS_PER_100_PAVOS } from "./pricing";
import { CheckedAccount } from "./friendcheck";
import { ScheduledGift } from "./scheduled";
import { mapTransaction, Transaction } from "../components/orders/types";

/** Customers: everyone who received gifts (by Epic id), see GET /customers. */

export interface CustomerRow {
  id: string;
  name: string;
  gifts: number;
  pavos: number;
  cents: number;
  firstAt: string | null;
  lastAt: string | null;
  /** Gifts still scheduled for them. */
  pending: number;
  hasNote: boolean;
}

export interface CustomerNote {
  text: string;
  updatedBy: string;
  updatedAt: string | null;
}

export interface CustomerProfile {
  customer: {
    id: string;
    name: string;
    /** Every name they used (newest first). */
    names: string[];
    gifts: number;
    pavos: number;
    cents: number;
    firstAt: string | null;
    lastAt: string | null;
    /** Gifts they received from the game (not sales). */
    gameGifts: number;
  };
  note: CustomerNote;
  history: Transaction[];
  scheduled: ScheduledGift[];
  /** Which accounts they have added, from the cached friend lists. */
  accounts: CheckedAccount[];
}

export async function fetchCustomers(): Promise<CustomerRow[]> {
  const res = await api.get("/customers", { params: { rate: CENTS_PER_100_PAVOS }, timeout: 60_000 });
  return (res.data?.customers ?? []) as CustomerRow[];
}

export async function fetchCustomer(id: string): Promise<CustomerProfile> {
  const res = await api.get(`/customers/${encodeURIComponent(id)}`, { params: { rate: CENTS_PER_100_PAVOS }, timeout: 60_000 });
  const d = res.data;
  return {
    customer: { ...d.customer, names: d.customer?.names ?? [] },
    note: d.note ?? { text: "", updatedBy: "", updatedAt: null },
    history: (d.history ?? []).map(mapTransaction),
    scheduled: d.scheduled ?? [],
    accounts: d.accounts ?? [],
  };
}

export async function saveCustomerNote(id: string, note: string): Promise<CustomerNote> {
  const res = await api.put(`/customers/${encodeURIComponent(id)}/note`, { note });
  return res.data?.note ?? { text: note, updatedBy: "", updatedAt: new Date().toISOString() };
}

/** The first letter of a name, for an avatar. */
export const initial = (name: string) => (name.trim()[0] || "?").toUpperCase();
