/** "hace 5 min", "hace 2 h", "hace 3 d" — for showing how fresh a value is. */
export function timeAgo(iso?: string | null, now: number = Date.now()): string {
  if (!iso) return "";
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return "";
  const s = Math.max(0, Math.floor((now - t) / 1000));
  if (s < 60) return "hace un momento";
  const m = Math.floor(s / 60);
  if (m < 60) return `hace ${m} min`;
  const h = Math.floor(m / 60);
  if (h < 24) return `hace ${h} h`;
  return `hace ${Math.floor(h / 24)} d`;
}

/** Whether the pavos were read from Epic recently enough to be trusted. */
export function isFresh(iso?: string | null, maxMinutes = 90, now: number = Date.now()): boolean {
  if (!iso) return false;
  const t = new Date(iso).getTime();
  return !Number.isNaN(t) && now - t <= maxMinutes * 60_000;
}

/** A wait such as "5 h 20 min", "12 min" or "menos de 1 min". */
export function humanDuration(ms: number): string {
  if (!Number.isFinite(ms) || ms < 60_000) return "menos de 1 min";
  const totalMin = Math.floor(ms / 60_000);
  const d = Math.floor(totalMin / 1440);
  const h = Math.floor((totalMin % 1440) / 60);
  const m = totalMin % 60;
  if (d > 0) return h > 0 ? `${d} d ${h} h` : `${d} d`;
  if (h > 0) return m > 0 ? `${h} h ${m} min` : `${h} h`;
  return `${m} min`;
}

/** Day and time in Lima, e.g. "jue 14:30" (with the date when it is not this week). */
export function shortDateTime(iso?: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const sameWeek = Math.abs(d.getTime() - Date.now()) < 6 * 86_400_000;
  return d.toLocaleString("es-PE", sameWeek
    ? { weekday: "short", hour: "2-digit", minute: "2-digit" }
    : { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
}
