/**
 * Client-safe canteen order rules (REQ-32..REQ-36).
 *
 * This module MUST NOT contain any import statement (not even `import type`).
 * It is imported by client components (e.g. CheckoutForm), so pulling in zod,
 * @/db or next/* here would leak server code into the client bundle.
 * Server-side validation lives in ./canteen-orders, which re-exports this file.
 */

// ─────────────────────────────────────────────────────────────────────────────
// PORTIONS & STATUSES
// ─────────────────────────────────────────────────────────────────────────────
export const PORTIONS = ["full", "half"] as const;
export type Portion = (typeof PORTIONS)[number];

/** Must equal ORDER_STATUSES in src/db/schema.ts (asserted by tests). */
export const CANTEEN_ORDER_STATUSES = [
  "placed",
  "accepted",
  "delivered",
  "rejected",
  "cancelled",
] as const;
export type CanteenOrderStatus = (typeof CANTEEN_ORDER_STATUSES)[number];

export const ORDER_STATUS_LABELS: Record<CanteenOrderStatus, string> = {
  placed: "PLACED",
  accepted: "ACCEPTED",
  delivered: "DELIVERED",
  rejected: "REJECTED",
  cancelled: "CANCELLED",
};

export type OrderActor = "student" | "canteen";

// ─────────────────────────────────────────────────────────────────────────────
// LIMITS & FIELDS
// ─────────────────────────────────────────────────────────────────────────────
export const CART_QTY_MIN = 1;
export const CART_QTY_MAX = 10;
export const CART_MAX_LINES = 50;
export const DELIVERY_NOTE_MAX = 200;
export const ORDER_REFRESH_SECONDS = 20;

/** Form-field names shared by CheckoutForm, the cancel forms and the actions. */
export const ORDER_FIELDS = {
  phone: "phone",
  note: "note",
  expectedTotal: "expectedTotal",
  orderId: "orderId",
} as const;

export const ORDER_REVALIDATE_PATHS = ["/canteen/orders", "/canteen/desk"] as const;

// ─────────────────────────────────────────────────────────────────────────────
// MESSAGES
// ─────────────────────────────────────────────────────────────────────────────
export const ORDER_SESSION_EXPIRED = "Your session has expired. Please log in again.";
export const ORDER_ACCOUNT_INACTIVE =
  "Your account is not active. Please contact the hostel office.";
export const CART_EMPTY_MESSAGE = "Your cart is empty.";
export const CART_INVALID_ITEM_MESSAGE = "Invalid cart item.";
export const CART_QUANTITY_MESSAGE = "Quantity must be a whole number from 1 to 10.";
export const CART_TOO_MANY_LINES_MESSAGE = "An order can have at most 50 lines.";
export const CART_ITEM_MISSING_MESSAGE = "An item in your cart is no longer on the menu.";
export const PHONE_INVALID_MESSAGE =
  "Enter a valid 10-digit Indian mobile number (starting with 6, 7, 8 or 9).";
export const NOTE_TOO_LONG_MESSAGE = "Delivery note must be at most 200 characters.";
export const NOTE_INVALID_MESSAGE = "Delivery note contains invalid characters.";
export const PRICES_CHANGED_MESSAGE = "Prices changed — please review";
export const ORDER_ITEMS_CHANGED_MESSAGE =
  "An item in your order just went out of stock or off the menu. Nothing was ordered — please review your order.";
export const ORDER_NOT_CANCELLABLE_MESSAGE = "This order can no longer be cancelled.";

export function itemHiddenMessage(name: string): string {
  return `${name} is no longer on the menu.`;
}

export function itemOutOfStockMessage(name: string): string {
  return `${name} is out of stock.`;
}

export function halfUnavailableMessage(name: string): string {
  return `${name} has no half portion.`;
}

// ─────────────────────────────────────────────────────────────────────────────
// TYPES
// ─────────────────────────────────────────────────────────────────────────────
export interface CartLine {
  menuItemId: number;
  portion: Portion;
  quantity: number;
}

export interface PricedLine extends CartLine {
  name: string;
  unitPrice: number;
  lineTotal: number;
}

export interface PricedCart {
  lines: PricedLine[];
  total: number;
}

export interface PlaceOrderState {
  error?: string;
  pricesChanged?: boolean;
}

export type PlaceOrderAction = (
  prev: PlaceOrderState,
  formData: FormData
) => Promise<PlaceOrderState>;

// ─────────────────────────────────────────────────────────────────────────────
// STATUS RULES
// ─────────────────────────────────────────────────────────────────────────────
export function isOrderStatus(value: unknown): value is CanteenOrderStatus {
  return (
    typeof value === "string" &&
    (CANTEEN_ORDER_STATUSES as readonly string[]).includes(value)
  );
}

/** The only allowed transitions, keyed "from>to" → the actor allowed to make it. */
const TRANSITIONS: Readonly<Record<string, OrderActor>> = {
  "placed>accepted": "canteen",
  "accepted>delivered": "canteen",
  "placed>rejected": "canteen",
  "accepted>rejected": "canteen",
  "placed>cancelled": "student",
};

export function canTransition(from: string, to: string, actor: OrderActor): boolean {
  const key = `${from}>${to}`;
  if (!Object.prototype.hasOwnProperty.call(TRANSITIONS, key)) return false;
  return TRANSITIONS[key] === actor;
}

export function isOpenStatus(status: string): boolean {
  return status === "placed" || status === "accepted";
}

export function orderStatusLabel(status: string): string {
  return isOrderStatus(status) ? ORDER_STATUS_LABELS[status] : status.toUpperCase();
}

// ─────────────────────────────────────────────────────────────────────────────
// PHONE
// ─────────────────────────────────────────────────────────────────────────────
/** Strips whitespace/hyphens and a +91 or leading-0 prefix. Result may still be invalid. */
export function normalizeIndianMobile(raw: string): string {
  let value = raw.replace(/[\s-]+/g, "");
  if (value.startsWith("+91")) {
    value = value.slice(3);
  } else if (/^0\d{10}$/.test(value)) {
    value = value.slice(1);
  }
  return value;
}

/** Expects an already-normalized value. */
export function isValidIndianMobile(value: string): boolean {
  return /^[6-9]\d{9}$/.test(value);
}

// ─────────────────────────────────────────────────────────────────────────────
// CART KEYS
// ─────────────────────────────────────────────────────────────────────────────
const MAX_INT4 = 2147483647;
const CART_KEY_PATTERN = /^q\.(\d{1,10})\.(full|half)$/;

export function cartKey(menuItemId: number, portion: Portion): string {
  return `q.${menuItemId}.${portion}`;
}

export function parseCartKey(key: string): { menuItemId: number; portion: Portion } | null {
  const match = CART_KEY_PATTERN.exec(key);
  if (!match) return null;
  const menuItemId = Number(match[1]);
  if (!Number.isInteger(menuItemId) || menuItemId < 1 || menuItemId > MAX_INT4) return null;
  return { menuItemId, portion: match[2] as Portion };
}

export function cartToSearchParams(lines: CartLine[]): string {
  return new URLSearchParams(
    lines.map((l) => [cartKey(l.menuItemId, l.portion), String(l.quantity)])
  ).toString();
}

// ─────────────────────────────────────────────────────────────────────────────
// FORMATTING
// ─────────────────────────────────────────────────────────────────────────────
export function formatOrderNumber(id: number): string {
  return `#${id}`;
}

export function portionLabel(portion: string): string {
  return portion === "half" ? "HALF" : "FULL";
}

export function formatBlockRoom(block: string, roomNumber: string): string {
  return `${block}-${roomNumber}`;
}
