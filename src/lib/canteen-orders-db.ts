/**
 * Canteen order queries for students (REQ-33, REQ-34, REQ-35).
 *
 * Server-only data access. This file is deliberately NOT a server-action
 * module: its functions are called by guarded actions and server components,
 * never directly by the client.
 *
 * The neon-http driver has no transactions, so every write here is a single
 * statement. An order and its items are inserted together by one CTE
 * statement (see buildInsertOrderSql) in which every value is a bound
 * parameter.
 *
 * Concurrency notes (accepted residuals):
 * - Canteen open, item in stock and item not hidden are re-checked INSIDE the
 *   insert statement, so a close / stock change / hide that lands after the
 *   action's pre-checks makes the insert write nothing (the action then tells
 *   the student). Only a change committed in the same instant as the
 *   statement's own snapshot can still slip through; the canteen can reject.
 * - A price or half-price edit in the same instant is not re-checked: the order
 *   snapshots the price the student confirmed (expectedTotal matched the DB
 *   total at the pre-check).
 * - Two staff tabs, or a student cancel racing a staff accept/reject, are
 *   resolved by the conditional UPDATEs (status IN derived from canTransition):
 *   one wins, the other matches zero rows and sees "already …".
 */
import { and, asc, desc, eq, inArray, sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { canteenOrderItems, canteenOrders, menuItems, students } from "@/db/schema";
import { formatBlockRoom, type PricedLine } from "./canteen-orders-shared";
import { CANTEEN_SETTINGS_ID } from "./canteen-menu-shared";
import { allowedFromStates } from "./canteen-desk";
import type { MenuItemRow } from "./canteen-menu-db";

// ─────────────────────────────────────────────────────────────────────────────
// STUDENT
// ─────────────────────────────────────────────────────────────────────────────
export interface OrderingStudent {
  id: number;
  rollNumber: string;
  name: string;
  block: string;
  roomNumber: string;
  blockRoom: string;
  phone: string | null;
  isActive: boolean;
}

/** Fresh roster row for the ordering student (snapshots come from here, not the session). */
export async function getOrderingStudent(studentId: number): Promise<OrderingStudent | null> {
  const [row] = await db
    .select({
      id: students.id,
      rollNumber: students.rollNumber,
      name: students.name,
      block: students.block,
      roomNumber: students.roomNumber,
      phone: students.phone,
      isActive: students.isActive,
    })
    .from(students)
    .where(eq(students.id, studentId))
    .limit(1);
  if (!row) return null;
  return { ...row, blockRoom: formatBlockRoom(row.block, row.roomNumber) };
}

/** Remembers the checkout phone number on the student row (single update). */
export async function saveStudentPhone(studentId: number, phone: string): Promise<void> {
  await db
    .update(students)
    .set({ phone, updatedAt: new Date() })
    .where(eq(students.id, studentId));
}

// ─────────────────────────────────────────────────────────────────────────────
// CART ITEMS
// ─────────────────────────────────────────────────────────────────────────────
/**
 * Menu rows for the cart's item ids, INCLUDING hidden and out-of-stock rows so
 * priceCart can name the offending item.
 */
export async function loadCartItems(ids: number[]): Promise<MenuItemRow[]> {
  const uniqueIds = Array.from(new Set(ids));
  if (uniqueIds.length === 0) return [];
  return db.select().from(menuItems).where(inArray(menuItems.id, uniqueIds));
}

// ─────────────────────────────────────────────────────────────────────────────
// PLACE ORDER (single CTE statement)
// ─────────────────────────────────────────────────────────────────────────────
export interface NewOrderInput {
  studentId: number;
  rollNumber: string;
  nameSnapshot: string;
  blockRoomSnapshot: string;
  phone: string;
  deliveryNote: string | null;
  totalAmount: number;
  lines: PricedLine[];
}

/**
 * PURE: builds the one statement that inserts the order and all its items.
 * Only identifiers and keywords are literal text; every value is a bound
 * parameter (with an explicit cast, since untyped params in a SELECT list are
 * otherwise inferred as text). placed_at / updated_at come from column defaults.
 *
 * The order row is inserted by a guarded `INSERT … SELECT … WHERE`: it is
 * written only if, inside this same statement, the canteen settings row is
 * open AND every distinct cart item is in stock and not hidden. If the canteen
 * closed, or an item went out of stock or was hidden, between the action's
 * pre-checks and this insert, the CTE `o` inserts nothing. The item rows are
 * selected `FROM o, (VALUES …)`, so zero order rows means zero item rows, and
 * one order row means exactly one item row per cart line — never an order
 * without items or items without an order. The statement then returns no rows.
 */
export function buildInsertOrderSql(input: NewOrderInput): SQL {
  if (input.lines.length === 0) throw new Error("Order has no lines");

  const tuples = sql.join(
    input.lines.map(
      (l) =>
        sql`(${l.menuItemId}::integer, ${l.name}::varchar, ${l.portion}::varchar, ${l.unitPrice}::integer, ${l.quantity}::integer)`
    ),
    sql`, `
  );

  // Distinct menu item ids, ascending: every one must be orderable right now.
  const distinctIds = Array.from(new Set(input.lines.map((l) => l.menuItemId))).sort(
    (a, b) => a - b
  );
  const idList = sql.join(
    distinctIds.map((id) => sql`${id}::integer`),
    sql`, `
  );

  return sql`WITH o AS (
  INSERT INTO "canteen_orders" ("student_id", "roll_number", "name_snapshot", "block_room_snapshot", "phone", "delivery_note", "status", "total_amount")
  SELECT ${input.studentId}::integer, ${input.rollNumber}::varchar, ${input.nameSnapshot}::varchar, ${input.blockRoomSnapshot}::varchar, ${input.phone}::varchar, ${input.deliveryNote}::varchar, ${"placed"}::varchar, ${input.totalAmount}::integer
  WHERE EXISTS (SELECT 1 FROM "canteen_settings" s WHERE s."id" = ${CANTEEN_SETTINGS_ID}::integer AND s."is_open" = true)
    AND (SELECT count(*) FROM "menu_items" m WHERE m."id" IN (${idList}) AND m."in_stock" = true AND m."is_hidden" = false) = ${distinctIds.length}::integer
  RETURNING "id"
)
INSERT INTO "canteen_order_items" ("order_id", "menu_item_id", "item_name_snapshot", "portion", "unit_price", "quantity")
SELECT o."id", v."menu_item_id", v."item_name_snapshot", v."portion", v."unit_price", v."quantity"
FROM o, (VALUES ${tuples}) AS v("menu_item_id", "item_name_snapshot", "portion", "unit_price", "quantity")
RETURNING "order_id"`;
}

/**
 * Inserts the order and its items atomically; returns the new order id, or
 * null when the in-statement guard refused (canteen closed, or an item went
 * out of stock / off the menu) and nothing was written.
 */
export async function insertOrderWithItems(input: NewOrderInput): Promise<number | null> {
  const result = await db.execute<{ order_id: number }>(buildInsertOrderSql(input));
  if (result.rows.length === 0) return null;
  const id = Number(result.rows[0]?.order_id);
  if (!Number.isInteger(id) || id <= 0) {
    throw new Error("Order insert returned no order id");
  }
  return id;
}

// ─────────────────────────────────────────────────────────────────────────────
// READ ORDERS
// ─────────────────────────────────────────────────────────────────────────────
export interface StudentOrderItem {
  itemNameSnapshot: string;
  portion: string;
  unitPrice: number;
  quantity: number;
}

export interface StudentOrder {
  id: number;
  status: string;
  totalAmount: number;
  phone: string;
  deliveryNote: string | null;
  blockRoomSnapshot: string;
  rejectReason: string | null;
  placedAt: Date;
  acceptedAt: Date | null;
  deliveredAt: Date | null;
  rejectedAt: Date | null;
  cancelledAt: Date | null;
  items: StudentOrderItem[];
}

const orderColumns = {
  id: canteenOrders.id,
  status: canteenOrders.status,
  totalAmount: canteenOrders.totalAmount,
  phone: canteenOrders.phone,
  deliveryNote: canteenOrders.deliveryNote,
  blockRoomSnapshot: canteenOrders.blockRoomSnapshot,
  rejectReason: canteenOrders.rejectReason,
  placedAt: canteenOrders.placedAt,
  acceptedAt: canteenOrders.acceptedAt,
  deliveredAt: canteenOrders.deliveredAt,
  rejectedAt: canteenOrders.rejectedAt,
  cancelledAt: canteenOrders.cancelledAt,
};

type OrderRow = Omit<StudentOrder, "items">;

/** Loads the items of all given orders in ONE query and attaches them (no N+1). */
async function attachItems(orders: OrderRow[]): Promise<StudentOrder[]> {
  if (orders.length === 0) return [];
  const ids = orders.map((o) => o.id);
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

  const byOrder = new Map<number, StudentOrderItem[]>();
  for (const { orderId, ...item } of itemRows) {
    const list = byOrder.get(orderId);
    if (list) list.push(item);
    else byOrder.set(orderId, [item]);
  }
  return orders.map((o) => ({ ...o, items: byOrder.get(o.id) ?? [] }));
}

/** The student's own orders, newest first. */
export async function listStudentOrders(studentId: number, limit = 50): Promise<StudentOrder[]> {
  const orders = await db
    .select(orderColumns)
    .from(canteenOrders)
    .where(eq(canteenOrders.studentId, studentId))
    .orderBy(desc(canteenOrders.placedAt), desc(canteenOrders.id))
    .limit(limit);
  return attachItems(orders);
}

/** One order, only if it belongs to this student; otherwise null. */
export async function getStudentOrder(
  studentId: number,
  orderId: number
): Promise<StudentOrder | null> {
  const orders = await db
    .select(orderColumns)
    .from(canteenOrders)
    .where(and(eq(canteenOrders.id, orderId), eq(canteenOrders.studentId, studentId)))
    .limit(1);
  const [order] = await attachItems(orders);
  return order ?? null;
}

// ─────────────────────────────────────────────────────────────────────────────
// CANCEL (conditional update — cannot race the canteen accepting)
// ─────────────────────────────────────────────────────────────────────────────
/**
 * Builds (does not run) the conditional cancel update: own order AND still in
 * a status the student may cancel from. The from-states are DERIVED from the
 * shared canTransition table (same as the staff transitions), never hardcoded.
 */
export function buildCancelOrderQuery(studentId: number, orderId: number, now: Date) {
  const from = allowedFromStates("cancelled", "student");
  if (from.length === 0) throw new Error("No student transition to cancelled");

  return db
    .update(canteenOrders)
    .set({ status: "cancelled", cancelledAt: now, updatedAt: now })
    .where(
      and(
        eq(canteenOrders.id, orderId),
        eq(canteenOrders.studentId, studentId),
        inArray(canteenOrders.status, from)
      )
    )
    .returning({ id: canteenOrders.id });
}

/** True only if exactly this student's 'placed' order was cancelled. */
export async function cancelStudentOrder(studentId: number, orderId: number): Promise<boolean> {
  const rows = await buildCancelOrderQuery(studentId, orderId, new Date());
  return rows.length === 1;
}
