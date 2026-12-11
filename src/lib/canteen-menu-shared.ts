/**
 * Client-safe canteen menu & status rules shared by canteen staff and admin UIs
 * and server actions.
 *
 * IMPORTANT: this file must contain NO import statements. It is imported by
 * client components, so any import (zod, @/db, next/*) would leak into the
 * client bundle. Server-side validation lives in ./canteen-menu.ts.
 */

// ─────────────────────────────────────────────────────────────────────────────
// LIMITS & CONSTANTS
// ─────────────────────────────────────────────────────────────────────────────
export const MENU_NAME_MAX = 100;
export const MENU_CATEGORY_MAX = 50;
export const MENU_PRICE_MIN = 1;
export const MENU_PRICE_MAX = 10000;
export const CANTEEN_SETTINGS_ID = 1;

export const CANTEEN_CLOSED_MESSAGE =
  "The canteen is closed. Ordering is unavailable right now.";

/** Form-field names shared by the menu editor UI and the menu server actions. */
export const MENU_FIELDS = {
  itemId: "itemId",
  name: "name",
  category: "category",
  price: "price",
  halfPrice: "halfPrice",
  inStock: "inStock",
  hidden: "hidden",
  isOpen: "isOpen",
} as const;

export const MENU_AUDIT_ACTIONS = {
  create: "create_menu_item",
  update: "update_menu_item",
  markInStock: "mark_menu_item_in_stock",
  markOutOfStock: "mark_menu_item_out_of_stock",
  hide: "hide_menu_item",
  unhide: "unhide_menu_item",
  open: "open_canteen",
  close: "close_canteen",
} as const;

export const MENU_AUDIT_TARGETS = {
  item: "menu_item",
  settings: "canteen_settings",
} as const;

export const MENU_REVALIDATE_PATHS = [
  "/canteen",
  "/canteen/menu",
  "/canteen/desk",
  "/admin/canteen",
] as const;

// ─────────────────────────────────────────────────────────────────────────────
// TYPES
// ─────────────────────────────────────────────────────────────────────────────
export interface MenuActionState {
  error?: string;
  success?: string;
}

export type MenuStateAction = (
  prev: MenuActionState,
  formData: FormData
) => Promise<MenuActionState>;

export type MenuVoidAction = (formData: FormData) => Promise<void>;

export interface MenuEditorActions {
  create: MenuStateAction;
  update: MenuStateAction;
  setStock: MenuVoidAction;
  setHidden: MenuVoidAction;
}

export type MenuActorKind = "admin" | "canteen";

export interface MenuActor {
  kind: MenuActorKind;
  username: string;
  auditActorId: string;
  auditActorType: MenuActorKind;
  updatedBy: string;
}

// ─────────────────────────────────────────────────────────────────────────────
// PURE HELPERS
// ─────────────────────────────────────────────────────────────────────────────

/** Trims and collapses every whitespace run to a single space. */
export function normalizeMenuText(s: string): string {
  return s.trim().replace(/\s+/g, " ");
}

/** Case-insensitive identity for item names and categories. */
export function menuNameKey(s: string): string {
  return normalizeMenuText(s).toLowerCase();
}

/** Formats a whole-rupee price, e.g. 40 → "₹40". */
export function formatInr(price: number): string {
  return "₹" + price;
}

/**
 * Formats an item's prices: "HALF ₹25 / FULL ₹40" when a half portion exists,
 * otherwise just the full price ("₹40").
 */
export function formatMenuPrice(item: { price: number; halfPrice: number | null }): string {
  return item.halfPrice == null
    ? formatInr(item.price)
    : `HALF ${formatInr(item.halfPrice)} / FULL ${formatInr(item.price)}`;
}

/** A missing canteen_settings row means the canteen is CLOSED. */
export function resolveCanteenOpen(
  row: { isOpen: boolean } | null | undefined
): boolean {
  return row?.isOpen === true;
}

/** Error to show when ordering is attempted; null when the canteen is open. */
export function canteenOrderingError(isOpen: boolean): string | null {
  return isOpen ? null : CANTEEN_CLOSED_MESSAGE;
}

/** Builds the audit/updatedBy identity for whoever edits the menu. */
export function menuActor(kind: MenuActorKind, username: string): MenuActor {
  return {
    kind,
    username,
    auditActorId: kind === "canteen" ? "canteen:" + username : username,
    auditActorType: kind,
    updatedBy: kind + ":" + username,
  };
}

/**
 * Groups menu items by case-insensitive category. Hidden items are dropped
 * unless includeHidden is set. Groups are sorted by category key, items by
 * name key; the group label comes from the first item of that group in input
 * order. The input array is not mutated.
 */
export function groupMenuByCategory<
  T extends { name: string; category: string; isHidden: boolean }
>(
  items: T[],
  opts?: { includeHidden?: boolean }
): { category: string; items: T[] }[] {
  const includeHidden = opts?.includeHidden === true;
  const groups = new Map<string, { category: string; items: T[] }>();

  for (const item of items) {
    if (item.isHidden && !includeHidden) continue;
    const key = menuNameKey(item.category);
    let group = groups.get(key);
    if (!group) {
      group = { category: normalizeMenuText(item.category), items: [] };
      groups.set(key, group);
    }
    group.items.push(item);
  }

  return [...groups.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([, group]) => ({
      category: group.category,
      items: [...group.items].sort((a, b) =>
        menuNameKey(a.name).localeCompare(menuNameKey(b.name))
      ),
    }));
}
