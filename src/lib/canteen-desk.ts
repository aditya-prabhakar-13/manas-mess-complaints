/**
 * Pure canteen order desk rules (REQ-35 staff side, REQ-37, REQ-39, NFR-08).
 *
 * Staff transitions, visible card buttons, reject-reason validation, the
 * tap-to-call link, whitelisted desk result notices, history filter parsing,
 * IST day ranges and pagination math. Every from-state is DERIVED from the
 * shared `canTransition` table — never listed by hand.
 *
 * Must not import the database client, Next.js modules or any action module
 * so it stays testable without a database.
 */
import { z } from "zod";
import {
  CANTEEN_ORDER_STATUSES,
  ORDER_FIELDS,
  canTransition,
  formatOrderNumber,
  isOpenStatus,
  isOrderStatus,
  isValidIndianMobile,
  orderStatusLabel,
  parseOrderId,
  type CanteenOrderStatus,
  type OrderActor,
} from "./canteen-orders";
import { formatISTDate, getISTDayBounds } from "./date-utils";

// ─────────────────────────────────────────────────────────────────────────────
// TYPES
// ─────────────────────────────────────────────────────────────────────────────
export interface StaffOrderItem {
  itemNameSnapshot: string;
  portion: string;
  unitPrice: number;
  quantity: number;
}

export interface StaffOrder {
  id: number;
  status: string;
  rollNumber: string;
  nameSnapshot: string;
  blockRoomSnapshot: string;
  phone: string;
  deliveryNote: string | null;
  totalAmount: number;
  rejectReason: string | null;
  placedAt: Date;
  acceptedAt: Date | null;
  deliveredAt: Date | null;
  rejectedAt: Date | null;
  cancelledAt: Date | null;
  updatedAt: Date;
  items: StaffOrderItem[];
}

// ─────────────────────────────────────────────────────────────────────────────
// TRANSITIONS (derived from canTransition)
// ─────────────────────────────────────────────────────────────────────────────
export const STAFF_TARGETS = ["accepted", "delivered", "rejected"] as const;
export type StaffTarget = (typeof STAFF_TARGETS)[number];

export const OPEN_STATUSES: CanteenOrderStatus[] = CANTEEN_ORDER_STATUSES.filter(isOpenStatus);
export const TERMINAL_STATUSES: CanteenOrderStatus[] = CANTEEN_ORDER_STATUSES.filter(
  (s) => !isOpenStatus(s)
);

/** Every status `actor` may move an order from into `to`. */
export function allowedFromStates(to: string, actor: OrderActor): CanteenOrderStatus[] {
  return CANTEEN_ORDER_STATUSES.filter((from) => canTransition(from, to, actor));
}

/** The staff actions (buttons) a desk card in `status` may show. */
export function staffActionsFor(status: string): StaffTarget[] {
  return STAFF_TARGETS.filter((t) => canTransition(status, t, "canteen"));
}

export function isStaffTarget(value: unknown): value is StaffTarget {
  return typeof value === "string" && (STAFF_TARGETS as readonly string[]).includes(value);
}

export const STAFF_ACTION_LABELS: Record<StaffTarget, string> = {
  accepted: "ACCEPT",
  delivered: "MARK DELIVERED",
  rejected: "REJECT",
};

export const ORDER_AUDIT_ACTIONS: Record<StaffTarget, string> = {
  accepted: "accept_order",
  delivered: "deliver_order",
  rejected: "reject_order",
};
export const ORDER_AUDIT_TARGET = "canteen_order";

export const STAFF_ORDER_REVALIDATE_PATHS = [
  "/canteen/desk",
  "/canteen/history",
  "/canteen/orders",
] as const;

export const DESK_FIELDS = { orderId: ORDER_FIELDS.orderId, reason: "reason" } as const;

// ─────────────────────────────────────────────────────────────────────────────
// ACTIVE QUEUE CAP
// ─────────────────────────────────────────────────────────────────────────────
/** Most open orders the desk lists at once (the query fetches one extra row). */
export const ACTIVE_QUEUE_CAP = 200;

/** First `cap` rows (input order preserved); `truncated` when more rows exist. */
export function capActiveQueue<T>(
  rows: T[],
  cap: number = ACTIVE_QUEUE_CAP
): { shown: T[]; truncated: boolean } {
  return { shown: rows.slice(0, cap), truncated: rows.length > cap };
}

/** Desk notice for a truncated queue; null when every open order is shown. */
export function activeQueueCapNotice(
  truncated: boolean,
  cap: number = ACTIVE_QUEUE_CAP
): string | null {
  if (!truncated) return null;
  return `Showing the oldest ${cap} active orders — more are waiting. Accept and deliver, or reject, orders to see the rest.`;
}

/** "ACTIVE ORDERS (n)", or "ACTIVE ORDERS (n+)" when the queue is truncated. */
export function activeOrdersHeading(count: number, truncated: boolean): string {
  return truncated ? `ACTIVE ORDERS (${count}+)` : `ACTIVE ORDERS (${count})`;
}

// ─────────────────────────────────────────────────────────────────────────────
// REJECT REASON
// ─────────────────────────────────────────────────────────────────────────────
export const REJECT_REASON_MAX = 200;
const CONTROL_CHARS = /[\u0000-\u001F\u007F]/;

export type RejectReasonResult =
  | { ok: true; data: string | null }
  | { ok: false; code: "reason_long" | "reason_invalid" };

/**
 * Trim → reject control chars (checked on the trimmed value, BEFORE the space
 * collapse) → collapse runs of spaces → length ≤ REJECT_REASON_MAX → "" → null.
 * A control-char failure stops the chain, so its only issue is "custom";
 * the length failure is the only "too_big" issue.
 */
export const RejectReasonSchema = z
  .string()
  .trim()
  .refine((v) => !CONTROL_CHARS.test(v), "reason_invalid")
  .transform((v) => v.replace(/ {2,}/g, " "))
  .pipe(z.string().max(REJECT_REASON_MAX, "reason_long"))
  .transform((v): string | null => (v === "" ? null : v));

/** Optional reason: trimmed, inner space runs collapsed, ≤200 chars, no control chars. */
export function parseRejectReason(value: unknown): RejectReasonResult {
  if (typeof value !== "string") return { ok: true, data: null };
  const result = RejectReasonSchema.safeParse(value);
  if (!result.success) {
    const tooLong = result.error.issues.some((issue) => issue.code === "too_big");
    return { ok: false, code: tooLong ? "reason_long" : "reason_invalid" };
  }
  return { ok: true, data: result.data };
}

// ─────────────────────────────────────────────────────────────────────────────
// CALL LINK
// ─────────────────────────────────────────────────────────────────────────────
/** Stored phones are already normalized 10-digit numbers. */
export function telHref(phone: string): string | null {
  return isValidIndianMobile(phone) ? `tel:+91${phone}` : null;
}

// ─────────────────────────────────────────────────────────────────────────────
// DESK RESULT NOTICES (whitelisted codes only — never echo request text)
// ─────────────────────────────────────────────────────────────────────────────
export type DeskNotice =
  | { ok: StaffTarget; orderId: number }
  | { error: "stale"; orderId: number; status: string | null }
  | { error: "missing"; orderId: number }
  | { error: "reason_long" | "reason_invalid"; orderId: number }
  | { error: "invalid" };

export function deskNoticeHref(n: DeskNotice): string {
  const params = new URLSearchParams();
  if ("ok" in n) {
    params.set("ok", n.ok);
  } else {
    params.set("error", n.error);
  }
  if ("orderId" in n) params.set("order", String(n.orderId));
  if ("status" in n && n.status !== null) params.set("status", n.status);
  return `/canteen/desk?${params.toString()}`;
}

type Query = Record<string, string | string[] | undefined>;

function queryString(query: Query, key: string): string | undefined {
  const value = query[key];
  return typeof value === "string" ? value : undefined;
}

const OK_TEXT: Record<StaffTarget, string> = {
  accepted: "accepted",
  delivered: "marked delivered",
  rejected: "rejected",
};

export function parseDeskNotice(
  query: Query
): { tone: "success" | "error"; text: string } | null {
  const ok = queryString(query, "ok");
  const error = queryString(query, "error");
  const orderId = parseOrderId(queryString(query, "order"));
  const order = orderId === null ? null : formatOrderNumber(orderId);

  if (ok !== undefined) {
    if (!isStaffTarget(ok) || order === null) return null;
    return { tone: "success", text: `Order ${order} ${OK_TEXT[ok]}.` };
  }

  if (error === undefined) return null;
  if (error === "invalid") return { tone: "error", text: "Invalid order." };
  if (order === null) return null;

  switch (error) {
    case "stale": {
      const status = queryString(query, "status");
      const text = isOrderStatus(status)
        ? `Order ${order} was already ${orderStatusLabel(status)} — nothing was changed.`
        : `Order ${order} was changed by someone else — nothing was changed.`;
      return { tone: "error", text };
    }
    case "missing":
      return { tone: "error", text: `Order ${order} was not found.` };
    case "reason_long":
      return {
        tone: "error",
        text: `Reject reason must be at most ${REJECT_REASON_MAX} characters. Order ${order} was not changed.`,
      };
    case "reason_invalid":
      return {
        tone: "error",
        text: `Reject reason contains invalid characters. Order ${order} was not changed.`,
      };
    default:
      return null;
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// HISTORY FILTERS
// ─────────────────────────────────────────────────────────────────────────────
export const HISTORY_STATUSES = ["all", "delivered", "rejected", "cancelled"] as const;
export type HistoryStatus = (typeof HISTORY_STATUSES)[number];
export const HISTORY_PAGE_SIZE = 25;

export interface HistoryFilters {
  status: HistoryStatus;
  date: string | null;
  page: number;
}

function isRealIstDate(v: string): boolean {
  const year = Number(v.slice(0, 4));
  if (year < 2020 || year > 2099) return false;
  const d = new Date(`${v}T12:00:00+05:30`);
  if (Number.isNaN(d.getTime())) return false;
  return formatISTDate(d) === v;
}

const HistoryFiltersSchema = z.object({
  status: z.enum(HISTORY_STATUSES).catch("all"),
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .refine(isRealIstDate)
    .nullable()
    .catch(null),
  page: z
    .string()
    .regex(/^\d{1,6}$/)
    .transform(Number)
    .refine((n) => n >= 1)
    .catch(1),
});

/** Never throws: invalid status/date/page fall back to all / no date / page 1. */
export function parseHistoryFilters(query: Query): HistoryFilters {
  const raw = {
    status: queryString(query, "status"),
    date: queryString(query, "date"),
    page: queryString(query, "page"),
  };
  const parsed = HistoryFiltersSchema.parse(raw);
  return { status: parsed.status, date: parsed.date ?? null, page: parsed.page };
}

/** UTC bounds of the IST calendar day "YYYY-MM-DD". */
export function istDayRange(date: string): { start: Date; end: Date } {
  const { startOfDay, endOfDay } = getISTDayBounds(new Date(`${date}T12:00:00+05:30`));
  return { start: startOfDay, end: endOfDay };
}

export function paginate(
  total: number,
  page: number,
  pageSize: number = HISTORY_PAGE_SIZE
): { page: number; totalPages: number; offset: number; hasPrev: boolean; hasNext: boolean } {
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const requested = Number.isFinite(page) ? Math.floor(page) : 1;
  const clamped = Math.min(Math.max(1, requested), totalPages);
  return {
    page: clamped,
    totalPages,
    offset: (clamped - 1) * pageSize,
    hasPrev: clamped > 1,
    hasNext: clamped < totalPages,
  };
}

export function historyHref(f: HistoryFilters): string {
  const params = new URLSearchParams();
  if (f.status !== "all") params.set("status", f.status);
  if (f.date !== null) params.set("date", f.date);
  if (f.page !== 1) params.set("page", String(f.page));
  const qs = params.toString();
  return qs === "" ? "/canteen/history" : `/canteen/history?${qs}`;
}

/** When the order reached its terminal state (falls back to updatedAt). */
export function terminalAt(
  o: Pick<StaffOrder, "deliveredAt" | "rejectedAt" | "cancelledAt" | "updatedAt">
): Date {
  return o.deliveredAt ?? o.rejectedAt ?? o.cancelledAt ?? o.updatedAt;
}
