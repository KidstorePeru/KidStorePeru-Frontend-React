export interface GiftSlotStatus {
    remaining_gifts: number;
    max_gifts: number;
    used_gifts: number;
    next_slot_available: string | null;
    time_until_next_slot: string | null;
    slot_expiry_times: string[];
}

export type Account = {
    id: string;
    displayName: string;
    pavos: number;
    remainingGifts: number;
    giftSlotStatus?: GiftSlotStatus;
    /** When the pavos were last read from Epic (ISO). Absent if never synced. */
    pavosSyncedAt?: string | null;
    /** Friend-list state (count absent if not read yet). */
    friendsCount?: number | null;
    friendsMax?: number;
    friendsFull?: boolean;
    /** False when the account has no permanent Epic credentials (fragile link). */
    deviceAuth?: boolean;
    /** Epic rejected its credentials: it has to be linked again before it can be used. */
    needsRelink?: boolean;
    /** Epic's answer when that happened, and when it was first noticed (ISO). */
    authError?: string;
    authErrorAt?: string | null;
};

export type rawAccount = {
    id: string;
    displayName: string;
    pavos: number;
    remainingGifts: number;
    giftSlotStatus?: GiftSlotStatus;
    pavosSyncedAt?: string | null;
    friendsCount?: number | null;
    friendsMax?: number;
    friendsFull?: boolean;
    deviceAuth?: boolean;
    needsRelink?: boolean;
    authError?: string;
    authErrorAt?: string | null;
};

export type rawAccountResponse = {
    success: boolean;
    gameAccounts: rawAccount[];
};

/** Converts an account as sent by the API into the UI model. */
export const mapAccount = (acc: rawAccount): Account => ({
    id: acc.id,
    displayName: acc.displayName,
    pavos: acc.pavos ?? 0,
    remainingGifts: acc.remainingGifts ?? 0,
    giftSlotStatus: acc.giftSlotStatus,
    pavosSyncedAt: acc.pavosSyncedAt ?? null,
    friendsCount: acc.friendsCount ?? null,
    friendsMax: acc.friendsMax ?? 0,
    friendsFull: acc.friendsFull ?? false,
    // older backends do not send it: only an explicit false is treated as fragile
    deviceAuth: acc.deviceAuth,
    needsRelink: acc.needsRelink ?? false,
    authError: acc.authError ?? "",
    authErrorAt: acc.authErrorAt ?? null,
});
