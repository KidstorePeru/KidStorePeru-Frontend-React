import api from "./api";
import { CENTS_PER_100_PAVOS, RATE_SOLES_PER_100_PAVOS } from "./pricing";
import { Cell, Sheet } from "./xlsx";

/** Sales reports (GET /reports/sales). Days are counted in Lima time. */

export const REPORT_TZ = "America/Lima";

export type Group = "day" | "week" | "month";

export interface SalesTotals {
  gifts: number;
  pavos: number;
  cents: number;
  customers: number;
  /** Sales saved without their price (valued at the current rate). */
  unpriced: number;
  /** Gifts sent from the game, not counted as sales. */
  gameGifts: number;
}
export interface SalesPeriod { period: string; gifts: number; pavos: number; cents: number }
export interface SalesByWorker { userId: string | null; name: string; gifts: number; pavos: number; cents: number; customers: number }
export interface SalesByAccount { accountId: string; name: string; gifts: number; pavos: number; cents: number }
export interface SalesByCustomer { id: string; name: string; gifts: number; pavos: number; cents: number }
export interface SalesByItem { name: string; image: string; gifts: number; pavos: number; cents: number }
export interface SaleRow {
  at: string; item: string; pavos: number; cents: number; priceSaved: boolean;
  customer: string; customerId: string; account: string; worker: string; fromSchedule: boolean;
}

export interface SalesReport {
  from: string;
  to: string;
  tz: string;
  group: Group;
  rate: number;
  totals: SalesTotals;
  periods: SalesPeriod[];
  workers: SalesByWorker[];
  accounts: SalesByAccount[];
  customers: SalesByCustomer[];
  items: SalesByItem[];
  rows?: SaleRow[];
}

/** The most sales one export carries (the backend's limit). */
export const MAX_EXPORT_ROWS = 20000;

export async function fetchSalesReport(q: {
  from: Date; to: Date; group: Group; worker?: string; rows?: boolean;
}): Promise<SalesReport> {
  // the backend wants the end after the start (e.g. "today" right at midnight)
  const to = new Date(Math.max(q.to.getTime(), q.from.getTime() + 1000));
  const res = await api.get("/reports/sales", {
    params: {
      from: q.from.toISOString(),
      to: to.toISOString(),
      tz: REPORT_TZ,
      group: q.group,
      rate: CENTS_PER_100_PAVOS,
      worker: q.worker || undefined,
      rows: q.rows ? 1 : undefined,
    },
    timeout: 90_000,
  });
  const d = res.data as SalesReport;
  return {
    ...d,
    periods: d.periods ?? [], workers: d.workers ?? [], accounts: d.accounts ?? [],
    customers: d.customers ?? [], items: d.items ?? [],
  };
}

// ---------------------------------------------------------------- calendar

const partsFmt = new Intl.DateTimeFormat("en-CA", {
  timeZone: REPORT_TZ, year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
});

/** The date and time a moment shows on a clock in Lima. */
export function limaParts(t: number) {
  const p = partsFmt.formatToParts(new Date(t));
  const get = (k: string) => Number(p.find(x => x.type === k)?.value ?? 0);
  return { y: get("year"), m: get("month"), d: get("day"), h: get("hour") % 24, mi: get("minute"), s: get("second") };
}

/** The moment it is 00:00 in Lima on the given date (day/month may overflow). */
export function limaMidnight(y: number, m: number, d: number): number {
  const wall = Date.UTC(y, m - 1, d);
  let t = wall;
  for (let i = 0; i < 2; i++) { // a second pass settles a daylight-saving change
    const p = limaParts(t);
    const shown = Date.UTC(p.y, p.m - 1, p.d, p.h, p.mi, p.s);
    t += wall - shown;
  }
  return t;
}

const pad = (n: number) => String(n).padStart(2, "0");
const key = (y: number, m: number, d: number) => {
  const x = new Date(Date.UTC(y, m - 1, d));
  return `${x.getUTCFullYear()}-${pad(x.getUTCMonth() + 1)}-${pad(x.getUTCDate())}`;
};
/** YYYY-MM-DD of a moment in Lima. */
export const limaKey = (t: number) => { const p = limaParts(t); return key(p.y, p.m, p.d); };

export type Preset = "today" | "yesterday" | "7d" | "30d" | "month" | "lastMonth" | "custom";

export interface Range {
  from: Date;
  to: Date;
  /** The period it is compared with, and how to say so. */
  prevFrom: Date;
  prevTo: Date;
  prevLabel: string;
}

const DAY = 86_400_000;

/** The dates of a preset (custom: from/to are YYYY-MM-DD, both days included). */
export function presetRange(preset: Preset, now: number, custom?: { from: string; to: string }): Range {
  const t = limaParts(now);
  const today = limaMidnight(t.y, t.m, t.d);
  const day = (offset: number) => limaMidnight(t.y, t.m, t.d + offset);
  const r = (from: number, to: number, prevFrom: number, prevTo: number, prevLabel: string): Range => ({
    from: new Date(from), to: new Date(to), prevFrom: new Date(prevFrom), prevTo: new Date(prevTo), prevLabel,
  });
  switch (preset) {
    case "today": return r(today, now, day(-1), now - DAY, "vs. ayer a esta hora");
    case "yesterday": return r(day(-1), today, day(-2), day(-1), "vs. anteayer");
    case "7d": return r(day(-6), now, day(-13), now - 7 * DAY, "vs. los 7 días anteriores");
    case "30d": return r(day(-29), now, day(-59), now - 30 * DAY, "vs. los 30 días anteriores");
    case "month": {
      const first = limaMidnight(t.y, t.m, 1);
      const prevFirst = limaMidnight(t.y, t.m - 1, 1);
      return r(first, now, prevFirst, Math.min(first, prevFirst + (now - first)), "vs. el mismo tramo del mes pasado");
    }
    case "lastMonth": {
      const first = limaMidnight(t.y, t.m - 1, 1);
      return r(first, limaMidnight(t.y, t.m, 1), limaMidnight(t.y, t.m - 2, 1), first, "vs. el mes anterior");
    }
    case "custom": {
      const [fy, fm, fd] = (custom?.from ?? "").split("-").map(Number);
      const [ty, tm, td] = (custom?.to ?? "").split("-").map(Number);
      const from = fy ? limaMidnight(fy, fm, fd) : day(-6);
      let to = ty ? limaMidnight(ty, tm, td + 1) : now;
      if (to <= from) to = from + DAY;
      const span = to - from;
      return r(from, to, from - span, from, "vs. el periodo anterior");
    }
  }
}

/** A sensible grouping for a range: days up to 2 months, weeks up to ~6 months. */
export function autoGroup(from: Date, to: Date): Group {
  const days = (to.getTime() - from.getTime()) / DAY;
  return days <= 62 ? "day" : days <= 190 ? "week" : "month";
}

/**
 * Every period of the range, also those without sales (the backend lists only
 * the ones with some), so the chart's time axis has no holes.
 */
export function fillPeriods(periods: SalesPeriod[], from: Date, to: Date, group: Group): SalesPeriod[] {
  const byKey = new Map(periods.map(p => [p.period, p]));
  const a = limaParts(from.getTime());
  const b = limaParts(Math.max(from.getTime(), to.getTime() - 1));
  const last = key(b.y, b.m, b.d);
  const y = a.y;
  let m = a.m, d = a.d;
  if (group === "week") {
    const weekday = new Date(Date.UTC(y, m - 1, d)).getUTCDay(); // 0 = Sunday
    d -= (weekday + 6) % 7; // back to Monday, as date_trunc('week') does
  } else if (group === "month") {
    d = 1;
  }
  const out: SalesPeriod[] = [];
  for (let k = key(y, m, d), guard = 0; k <= last && guard < 1000; guard++) {
    out.push(byKey.get(k) ?? { period: k, gifts: 0, pavos: 0, cents: 0 });
    if (group === "day") d += 1; else if (group === "week") d += 7; else m += 1;
    k = key(y, m, d);
  }
  // Periods the backend has but the calendar walk did not reach (never expected).
  periods.forEach(p => { if (!out.some(o => o.period === p.period)) out.push(p); });
  return out.sort((x, z) => x.period.localeCompare(z.period));
}

const MONTHS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

/** "9 dic", "dic 2026" — a period's short name. */
export function periodLabel(period: string, group: Group, withYear = false): string {
  const [y, m, d] = period.split("-").map(Number);
  if (group === "month") return `${MONTHS[m - 1]}${withYear ? ` ${y}` : ""}`;
  return `${d} ${MONTHS[m - 1]}${withYear ? ` ${y}` : ""}`;
}

const upperFirst = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** "Semana del 7 dic 2026", "Miércoles 9 dic 2026", "Diciembre de 2026". */
export function periodLongLabel(period: string, group: Group): string {
  const [y, m, d] = period.split("-").map(Number);
  if (group === "month") return upperFirst(new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString("es-PE", { month: "long", year: "numeric", timeZone: "UTC" }));
  const date = `${d} ${MONTHS[m - 1]} ${y}`;
  return group === "week" ? `Semana del ${date}` : upperFirst(new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("es-PE", { weekday: "long", timeZone: "UTC" })) + ` ${date}`;
}

/** The date range in words: "1 dic 2026 – 11 dic 2026". */
export function rangeLabel(from: Date, to: Date): string {
  const a = limaKey(from.getTime());
  const b = limaKey(Math.max(from.getTime(), to.getTime() - 1));
  const f = (k: string) => periodLabel(k, "day", true);
  return a === b ? f(a) : `${f(a)} – ${f(b)}`;
}

// ---------------------------------------------------------------- export

const soles = (cents: number) => Math.round(cents) / 100;
const groupTitle: Record<Group, string> = { day: "Por día", week: "Por semana", month: "Por mes" };

/**
 * The spreadsheet of a report: a summary, every sale, and the sales by
 * period, worker, account, customer and item (the last two counted from the
 * rows, so they list everybody and not only the top 10 the page shows).
 */
export function reportSheets(report: SalesReport, opts: { from: Date; to: Date; workerName?: string }): Sheet[] {
  const rows = report.rows ?? [];
  const t = report.totals;
  const periods = fillPeriods(report.periods, opts.from, opts.to, report.group);

  const byCustomer = new Map<string, { name: string; gifts: number; pavos: number; cents: number; last: string }>();
  const byItem = new Map<string, { gifts: number; pavos: number; cents: number }>();
  for (const r of rows) {
    const c = byCustomer.get(r.customerId) ?? { name: r.customer, gifts: 0, pavos: 0, cents: 0, last: r.at };
    c.gifts++; c.pavos += r.pavos; c.cents += r.cents;
    if (r.at >= c.last) { c.last = r.at; c.name = r.customer || c.name; }
    byCustomer.set(r.customerId, c);
    const it = byItem.get(r.item) ?? { gifts: 0, pavos: 0, cents: 0 };
    it.gifts++; it.pavos += r.pavos; it.cents += r.cents;
    byItem.set(r.item, it);
  }

  const summary: Cell[][] = [
    ["Desde", { v: opts.from, s: "datetime" }],
    ["Hasta", { v: opts.to, s: "datetime" }],
    ...(opts.workerName ? [["Trabajador", opts.workerName] as Cell[]] : []),
    ["Ventas", { v: soles(t.cents), s: "solesBold" }],
    ["Regalos vendidos", { v: t.gifts, s: "intBold" }],
    ["Pavos", { v: t.pavos, s: "int" }],
    ["Clientes", { v: t.customers, s: "int" }],
    ["Ticket promedio", { v: t.gifts ? soles(t.cents / t.gifts) : 0, s: "soles" }],
    ["Ventas sin precio guardado", { v: t.unpriced, s: "int" }],
    ["Tarifa aplicada a esas ventas", `S/ ${RATE_SOLES_PER_100_PAVOS.toFixed(2)} por cada 100 pavos`],
    ["Regalos enviados desde el juego (no son ventas)", { v: t.gameGifts, s: "int" }],
    ["Hora", "Perú (Lima)"],
  ];
  if (rows.length < t.gifts) {
    summary.push(["Ojo", `La hoja «Ventas» trae ${rows.length.toLocaleString("es-PE")} de ${t.gifts.toLocaleString("es-PE")} ventas (máximo ${MAX_EXPORT_ROWS.toLocaleString("es-PE")}); acorta el periodo para verlas todas.`]);
  }

  return [
    { name: "Resumen", table: false, columns: [{ header: "Reporte de ventas", width: 44 }, { header: "", width: 34 }], rows: summary },
    {
      name: "Ventas",
      columns: [
        { header: "Fecha", width: 17, style: "datetime" },
        { header: "Cliente", width: 22 },
        { header: "Objeto", width: 30 },
        { header: "Pavos", width: 9, style: "int" },
        { header: "Soles", width: 11, style: "soles" },
        { header: "Precio", width: 22 },
        { header: "Cuenta que envió", width: 22 },
        { header: "Enviado por", width: 16 },
        { header: "Programado", width: 12 },
        { header: "ID Epic del cliente", width: 34 },
      ],
      rows: rows.map(r => [
        new Date(r.at), r.customer, r.item, r.pavos, soles(r.cents),
        r.priceSaved ? "Guardado" : "Tarifa actual (venta antigua)",
        r.account, r.worker || "Sin registro", r.fromSchedule ? "Sí" : "No", r.customerId,
      ]),
    },
    {
      name: groupTitle[report.group],
      columns: [
        { header: report.group === "week" ? "Semana (lunes)" : report.group === "month" ? "Mes" : "Día", width: 16, style: "date" },
        { header: "Regalos", width: 10, style: "int" },
        { header: "Pavos", width: 11, style: "int" },
        { header: "Soles", width: 13, style: "soles" },
      ],
      rows: periods.map(p => {
        const [y, m, d] = p.period.split("-").map(Number);
        return [{ v: new Date(limaMidnight(y, m, d)), s: "date" }, p.gifts, p.pavos, soles(p.cents)];
      }),
    },
    {
      name: "Por trabajador",
      columns: [
        { header: "Trabajador", width: 26 }, { header: "Regalos", width: 10, style: "int" },
        { header: "Clientes", width: 10, style: "int" }, { header: "Pavos", width: 11, style: "int" },
        { header: "Soles", width: 13, style: "soles" },
      ],
      rows: report.workers.map(w => [w.name || "Sin registro (ventas anteriores)", w.gifts, w.customers, w.pavos, soles(w.cents)]),
    },
    {
      name: "Por cuenta",
      columns: [
        { header: "Cuenta de Fortnite", width: 26 }, { header: "Regalos", width: 10, style: "int" },
        { header: "Pavos", width: 11, style: "int" }, { header: "Soles", width: 13, style: "soles" },
      ],
      rows: report.accounts.map(a => [a.name, a.gifts, a.pavos, soles(a.cents)]),
    },
    {
      name: "Clientes",
      columns: [
        { header: "Cliente", width: 24 }, { header: "Regalos", width: 10, style: "int" },
        { header: "Pavos", width: 11, style: "int" }, { header: "Soles", width: 13, style: "soles" },
        { header: "Última compra", width: 17, style: "datetime" }, { header: "ID Epic", width: 34 },
      ],
      rows: [...byCustomer.entries()]
        .sort((x, y) => y[1].cents - x[1].cents || y[1].gifts - x[1].gifts)
        .map(([id, c]) => [c.name, c.gifts, c.pavos, soles(c.cents), new Date(c.last), id]),
    },
    {
      name: "Objetos",
      columns: [
        { header: "Objeto", width: 32 }, { header: "Regalos", width: 10, style: "int" },
        { header: "Pavos", width: 11, style: "int" }, { header: "Soles", width: 13, style: "soles" },
      ],
      rows: [...byItem.entries()]
        .sort((x, y) => y[1].gifts - x[1].gifts || y[1].cents - x[1].cents)
        .map(([name, i]) => [name, i.gifts, i.pavos, soles(i.cents)]),
    },
  ];
}
