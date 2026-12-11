/**
 * Canteen menu & open/closed status queries (REQ-30, REQ-31).
 *
 * Server-only data access. This file is deliberately NOT a server-action
 * module: its functions are called by guarded actions and server components,
 * never directly by the client.
 *
 * The neon-http driver has no transactions, so every write here is a single
 * statement.
 */
import { and, asc, eq, ne, sql } from "drizzle-orm";
import { db } from "@/db";
import { canteenSettings, menuItems } from "@/db/schema";
import {
  CANTEEN_SETTINGS_ID,
  canteenOrderingError,
  menuNameKey,
  resolveCanteenOpen,
} from "./canteen-menu-shared";

export type MenuItemRow = typeof menuItems.$inferSelect;

export interface CanteenStatus {
  isOpen: boolean;
  updatedAt: Date | null;
  updatedBy: string | null;
}

/** Current Open/Closed status. A missing settings row means CLOSED. */
export async function getCanteenStatus(): Promise<CanteenStatus> {
  const [row] = await db
    .select({
      isOpen: canteenSettings.isOpen,
      updatedAt: canteenSettings.updatedAt,
      updatedBy: canteenSettings.updatedBy,
    })
    .from(canteenSettings)
    .where(eq(canteenSettings.id, CANTEEN_SETTINGS_ID))
    .limit(1);

  return {
    isOpen: resolveCanteenOpen(row),
    updatedAt: row?.updatedAt ?? null,
    updatedBy: row?.updatedBy ?? null,
  };
}

/**
 * Sets the Open/Closed toggle with a single upsert on row 1, so it works even
 * when the seed never created the settings row.
 */
export async function setCanteenOpen(isOpen: boolean, updatedBy: string): Promise<void> {
  const now = new Date();
  await db
    .insert(canteenSettings)
    .values({ id: CANTEEN_SETTINGS_ID, isOpen, updatedAt: now, updatedBy })
    .onConflictDoUpdate({
      target: canteenSettings.id,
      set: { isOpen, updatedAt: now, updatedBy },
    });
}

/**
 * Checks that the canteen is accepting orders.
 * Phase 3 order placement MUST call this server-side before inserting an order.
 */
export async function assertCanteenOpen(): Promise<{ ok: true } | { ok: false; error: string }> {
  const status = await getCanteenStatus();
  const error = canteenOrderingError(status.isOpen);
  return error ? { ok: false, error } : { ok: true };
}

/** Every menu item, including hidden ones (canteen staff and admin views). */
export async function listAllMenuItems(): Promise<MenuItemRow[]> {
  return db
    .select()
    .from(menuItems)
    .orderBy(asc(menuItems.category), asc(menuItems.name));
}

/** Menu items students may see (not hidden). */
export async function listVisibleMenuItems(): Promise<MenuItemRow[]> {
  return db
    .select()
    .from(menuItems)
    .where(eq(menuItems.isHidden, false))
    .orderBy(asc(menuItems.category), asc(menuItems.name));
}

export async function findMenuItem(id: number): Promise<MenuItemRow | null> {
  const [row] = await db.select().from(menuItems).where(eq(menuItems.id, id)).limit(1);
  return row ?? null;
}

/**
 * First visible (non-hidden) item whose name matches case-insensitively,
 * optionally ignoring one item id. Used for the best-effort duplicate rule.
 */
export async function findVisibleItemWithName(
  name: string,
  excludeId?: number
): Promise<MenuItemRow | null> {
  const conditions = [
    eq(menuItems.isHidden, false),
    sql`lower(${menuItems.name}) = ${menuNameKey(name)}`,
  ];
  if (excludeId !== undefined) conditions.push(ne(menuItems.id, excludeId));

  const [row] = await db
    .select()
    .from(menuItems)
    .where(and(...conditions))
    .limit(1);
  return row ?? null;
}
