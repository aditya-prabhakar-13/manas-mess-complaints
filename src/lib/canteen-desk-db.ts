/**
 * Canteen order desk data access for staff (REQ-35 staff side, REQ-37,
 * REQ-39, NFR-08).
 *
 * Server-only data access. This file is deliberately NOT a server-action
 * module: its functions are called by guarded actions and server components,
 * never directly by the client.
 *
 * The neon-http driver has no transactions, so every write here is ONE
 * conditional statement: `UPDATE … WHERE id = $id AND status IN (<from-states>)
 * RETURNING id`. The WHERE clause IS the status check — a stale button that
 * loses the race simply updates zero rows. From-states are derived from the
 * shared `canTransition` table via `allowedFromStates`, never listed by hand.
 *
 * Timestamps are `timestamp` without time zone holding UTC; date filters
 * compare through column-typed operators so Date params are encoded by the
 * column.
 */
import { and, asc, desc, eq, gte, inArray, lte, or, sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { canteenOrderItems, canteenOrders } from "@/db/schema";
import {
  ACTIVE_QUEUE_CAP,
  HISTORY_PAGE_SIZE,
  OPEN_STATUSES,
  TERMINAL_STATUSES,
  allowedFromStates,
  capActiveQueue,
  istDayRange,
  paginate,
  type HistoryFilters,
  type StaffOrder,
  type StaffOrderItem,
  type StaffTarget,
} from "./canteen-desk";

// ─────────────────────────────────────────────────────────────────────────────
// COLUMNS & ITEMS
// ─────────────────────────────────────────────────────────────────────────────
export const staffOrderColumns = {
  id: canteenOrders.id,
  status: canteenOrders.status,
  rollNumber: canteenOrders.rollNumber,
  nameSnapshot: canteenOrders.nameSnapshot,
  blockRoomSnapshot: canteenOrders.blockRoomSnapshot,
  phone: canteenOrders.phone,
  deliveryNote: canteenOrders.deliveryNote,
  totalAmount: canteenOrders.totalAmount,
  rejectReason: canteenOrders.rejectReason,
  placedAt: canteenOrders.placedAt,
  acceptedAt: canteenOrders.acceptedAt,
  deliveredAt: canteenOrders.deliveredAt,
  rejectedAt: canteenOrders.rejectedAt,
  cancelledAt: canteenOrders.cancelledAt,
  updatedAt: canteenOrders.updatedAt,
};

type StaffOrderRow = Omit<StaffOrder, "items">;

/** Loads the items of all given orders in ONE query and attaches them (no N+1). */
async function attachStaffItems(rows: StaffOrderRow[]): Promise<StaffOrder[]> {
  if (rows.length === 0) return [];
  const ids = rows.map((o) => o.id);
  const itemRows = await db
    .select({
      orderId: canteenOrderItems.orderId,
      itemNameSnapshot: canteenOrderItems.itemNameSnapshot,
      portion: canteenOrderItems.portion,
      unitPrice: canteenOrderItems.unitPrice,
      quantity: canteenOrderItems.quantity,
    })
    .from(canteenOrderItems)
    .where(inArray(canteenOrderItems.orderId, ids))
    .orderBy(asc(canteenOrderItems.id));

  const byOrder = new Map<number, StaffOrderItem[]>();
  for (const { orderId, ...item } of itemRows) {
    const list = byOrder.get(orderId);
    if (list) list.push(item);
    else byOrder.set(orderId, [item]);
  }
  return rows.map((o) => ({ ...o, items: byOrder.get(o.id) ?? [] }));
}

// ─────────────────────────────────────────────────────────────────────────────
// ACTIVE QUEUE (oldest first)
// ─────────────────────────────────────────────────────────────────────────────
export const ACTIVE_ORDERS_LIMIT = ACTIVE_QUEUE_CAP;

/**
 * Builds (does not run) the open-orders query, oldest first. Fetches ONE row
 * past the cap so the desk can tell that more orders are waiting.
 */
export function buildActiveOrdersQuery() {
  return db
    .select(staffOrderColumns)
    .from(canteenOrders)
    .where(inArray(canteenOrders.status, OPEN_STATUSES))
    .orderBy(asc(canteenOrders.placedAt), asc(canteenOrders.id))
    .limit(ACTIVE_ORDERS_LIMIT + 1);
}

/** The oldest ACTIVE_ORDERS_LIMIT open orders (items attached for those only). */
export async function listActiveOrders(): Promise<{ orders: StaffOrder[]; truncated: boolean }> {
  const rows = await buildActiveOrdersQuery();
  const { shown, truncated } = capActiveQueue(rows, ACTIVE_ORDERS_LIMIT);
  return { orders: await attachStaffItems(shown), truncated };
}

// ─────────────────────────────────────────────────────────────────────────────
// HISTORY (newest first by terminal time, paginated, filtered)
// ─────────────────────────────────────────────────────────────────────────────
const TERMINAL_COLUMN = {
  delivered: canteenOrders.deliveredAt,
  rejected: canteenOrders.rejectedAt,
  cancelled: canteenOrders.cancelledAt,
} as const;

type TerminalStatus = keyof typeof TERMINAL_COLUMN;

export function buildHistoryWhere(filters: HistoryFilters): SQL {
  const statuses = (
    filters.status === "all" ? TERMINAL_STATUSES : [filters.status]
  ) as TerminalStatus[];
  if (filters.date === null) {
    return inArray(canteenOrders.status, statuses);
  }
  const { start, end } = istDayRange(filters.date);
  return or(
    ...statuses.map((s) =>
      and(
        eq(canteenOrders.status, s),
        gte(TERMINAL_COLUMN[s], start),
        lte(TERMINAL_COLUMN[s], end)
      )
    )
  ) as SQL;
}

/** Ordering only (no params): when the order reached its terminal state. */
export const terminalAtSql = sql`coalesce(${canteenOrders.deliveredAt}, ${canteenOrders.rejectedAt}, ${canteenOrders.cancelledAt}, ${canteenOrders.updatedAt})`;

/** Builds (does not run) one history page query. */
export function buildHistoryPageQuery(
  filters: HistoryFilters,
  offset: number,
  limit: number = HISTORY_PAGE_SIZE
) {
  return db
    .select(staffOrderColumns)
    .from(canteenOrders)
    .where(buildHistoryWhere(filters))
    .orderBy(desc(terminalAtSql), desc(canteenOrders.id))
    .limit(limit)
    .offset(offset);
}

export async function listOrderHistory(filters: HistoryFilters): Promise<{
  orders: StaffOrder[];
  total: number;
  page: number;
  totalPages: number;
  hasPrev: boolean;
  hasNext: boolean;
}> {
  const [countRow] = await db
    .select({ total: sql<number>`count(*)`.mapWith(Number) })
    .from(canteenOrders)
    .where(buildHistoryWhere(filters));
  const total = countRow?.total ?? 0;
  const p = paginate(total, filters.page);
  const rows = await buildHistoryPageQuery(filters, p.offset);
  const orders = await attachStaffItems(rows);
  return {
    orders,
    total,
    page: p.page,
    totalPages: p.totalPages,
    hasPrev: p.hasPrev,
    hasNext: p.hasNext,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// STAFF TRANSITIONS (one conditional UPDATE each)
// ─────────────────────────────────────────────────────────────────────────────
/** Builds (does not run) the conditional staff transition update. */
export function buildStaffTransitionQuery(
  orderId: number,
  to: StaffTarget,
  now: Date,
  reason: string | null
) {
  const from = allowedFromStates(to, "canteen");
  if (from.length === 0) throw new Error("No staff transition to " + to);

  let values: Partial<typeof canteenOrders.$inferInsert>;
  switch (to) {
    case "accepted":
      values = { status: "accepted", acceptedAt: now, updatedAt: now };
      break;
    case "delivered":
      values = { status: "delivered", deliveredAt: now, updatedAt: now };
      break;
    case "rejected":
      values = { status: "rejected", rejectedAt: now, rejectReason: reason, updatedAt: now };
      break;
    default:
      throw new Error("No staff transition to " + String(to));
  }

  return db
    .update(canteenOrders)
    .set(values)
    .where(and(eq(canteenOrders.id, orderId), inArray(canteenOrders.status, from)))
    .returning({ id: canteenOrders.id });
}

export type TransitionResult = { ok: true } | { ok: false; current: string | null };

/** Runs the conditional update; on zero rows reports the order's current status (null = no such order). */
export async function applyStaffTransition(
  orderId: number,
  to: StaffTarget,
  reason: string | null
): Promise<TransitionResult> {
  const rows = await buildStaffTransitionQuery(orderId, to, new Date(), reason);
  if (rows.length === 1) return { ok: true };
  const [row] = await db
    .select({ status: canteenOrders.status })
    .from(canteenOrders)
    .where(eq(canteenOrders.id, orderId))
    .limit(1);
  return { ok: false, current: row?.status ?? null };
}
