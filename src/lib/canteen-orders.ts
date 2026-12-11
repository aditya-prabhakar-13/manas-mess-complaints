/**
 * Server-side canteen order validation and pricing (REQ-32..REQ-36).
 * Parses the cart (GET search params / form data), validates checkout input
 * and prices a cart from DB rows only — never from request-supplied prices.
 * Must not import @/db, next/* or any action module so it stays testable
 * without a database.
 */
import { z } from "zod";
import {
  CART_EMPTY_MESSAGE,
  CART_INVALID_ITEM_MESSAGE,
  CART_ITEM_MISSING_MESSAGE,
  CART_MAX_LINES,
  CART_QTY_MAX,
  CART_QUANTITY_MESSAGE,
  CART_TOO_MANY_LINES_MESSAGE,
  DELIVERY_NOTE_MAX,
  NOTE_INVALID_MESSAGE,
  NOTE_TOO_LONG_MESSAGE,
  ORDER_FIELDS,
  PHONE_INVALID_MESSAGE,
  halfUnavailableMessage,
  isValidIndianMobile,
  itemHiddenMessage,
  itemOutOfStockMessage,
  normalizeIndianMobile,
  parseCartKey,
  type CartLine,
  type PricedCart,
  type PricedLine,
} from "./canteen-orders-shared";
import { MenuItemIdSchema, type ParseResult } from "./canteen-menu";

export * from "./canteen-orders-shared";
export type { ParseResult };

// ─────────────────────────────────────────────────────────────────────────────
// CART PARSING
// ─────────────────────────────────────────────────────────────────────────────
/** URLSearchParams, FormData, or the awaited Next 15 page `searchParams` record. */
export type CartSource =
  | URLSearchParams
  | FormData
  | Record<string, string | string[] | undefined>;

function cartEntries(source: CartSource): Array<[string, unknown]> {
  if (source instanceof URLSearchParams || source instanceof FormData) {
    return Array.from(source.entries() as Iterable<[string, unknown]>);
  }
  return Object.entries(source);
}

/**
 * One cart quantity: trimmed; blank or 0 → null (drop the line); otherwise a
 * digits-only whole number from 1 to CART_QTY_MAX.
 */
export const CartQuantitySchema = z
  .string()
  .trim()
  .pipe(
    z.union([
      z.literal("").transform((): number | null => null),
      z
        .string()
        .regex(/^\d+$/, CART_QUANTITY_MESSAGE)
        .transform(Number)
        .refine((n) => n <= CART_QTY_MAX, CART_QUANTITY_MESSAGE)
        .transform((n): number | null => (n === 0 ? null : n)),
    ])
  );

/**
 * Parses "q.<menuItemId>.<full|half>" = quantity entries. Other keys are ignored;
 * zero/blank quantities drop the line. An empty cart is ok (callers decide).
 */
export function parseCartParams(source: CartSource): ParseResult<CartLine[]> {
  const seen = new Set<string>();
  const lines: CartLine[] = [];

  for (const [key, value] of cartEntries(source)) {
    if (!key.startsWith("q.")) continue;

    const parsedKey = parseCartKey(key);
    if (!parsedKey) return { ok: false, error: CART_INVALID_ITEM_MESSAGE };
    if (seen.has(key) || Array.isArray(value)) {
      return { ok: false, error: CART_INVALID_ITEM_MESSAGE };
    }
    seen.add(key);

    if (value === undefined) continue;
    if (typeof value !== "string") return { ok: false, error: CART_QUANTITY_MESSAGE };

    const quantity = CartQuantitySchema.safeParse(value);
    if (!quantity.success) return { ok: false, error: CART_QUANTITY_MESSAGE };
    if (quantity.data === null) continue;

    lines.push({ ...parsedKey, quantity: quantity.data });
  }

  if (lines.length > CART_MAX_LINES) {
    return { ok: false, error: CART_TOO_MANY_LINES_MESSAGE };
  }

  lines.sort((a, b) =>
    a.menuItemId !== b.menuItemId
      ? a.menuItemId - b.menuItemId
      : a.portion === b.portion
        ? 0
        : a.portion === "full"
          ? -1
          : 1
  );
  return { ok: true, data: lines };
}

// ─────────────────────────────────────────────────────────────────────────────
// CHECKOUT INPUT
// ─────────────────────────────────────────────────────────────────────────────
const CONTROL_CHARS = /[\u0000-\u001F\u007F]/;

export const CheckoutSchema = z.object({
  phone: z
    .string()
    .transform(normalizeIndianMobile)
    .refine(isValidIndianMobile, PHONE_INVALID_MESSAGE),
  note: z
    .string()
    .transform((v) => v.trim().replace(/\s+/g, " "))
    .pipe(
      z
        .string()
        .max(DELIVERY_NOTE_MAX, NOTE_TOO_LONG_MESSAGE)
        .refine((v) => !CONTROL_CHARS.test(v), NOTE_INVALID_MESSAGE)
    )
    .transform((v): string | null => (v === "" ? null : v)),
});

export interface CheckoutInput {
  phone: string;
  note: string | null;
}

function asString(value: unknown): string {
  return typeof value === "string" ? value : "";
}

export function parseCheckoutForm(formData: FormData): ParseResult<CheckoutInput> {
  const result = CheckoutSchema.safeParse({
    phone: asString(formData.get(ORDER_FIELDS.phone)),
    note: asString(formData.get(ORDER_FIELDS.note)),
  });
  if (!result.success) {
    return { ok: false, error: result.error.issues[0]?.message ?? PHONE_INVALID_MESSAGE };
  }
  return { ok: true, data: result.data };
}

/** Plain digit strings of 1–9 digits (no sign, space or decimal point). */
export const ExpectedTotalSchema = z.string().regex(/^\d{1,9}$/).transform(Number);

/** Order ids follow the same rule as menu item ids (positive int4). */
export const OrderIdSchema = MenuItemIdSchema;

/** Only plain digit strings (at most 9 digits) are accepted. */
export function parseExpectedTotal(value: unknown): number | null {
  const result = ExpectedTotalSchema.safeParse(value);
  return result.success ? result.data : null;
}

export function parseOrderId(value: unknown): number | null {
  const result = OrderIdSchema.safeParse(value);
  return result.success ? result.data : null;
}

// ─────────────────────────────────────────────────────────────────────────────
// PRICING
// ─────────────────────────────────────────────────────────────────────────────
/** A `menu_items` row satisfies this structurally. */
export interface PricingMenuItem {
  id: number;
  name: string;
  price: number;
  halfPrice: number | null;
  inStock: boolean;
  isHidden: boolean;
}

/** Prices a cart from DB rows only. The first failing line (in input order) wins. */
export function priceCart(
  lines: CartLine[],
  items: PricingMenuItem[]
): ParseResult<PricedCart> {
  if (lines.length === 0) return { ok: false, error: CART_EMPTY_MESSAGE };

  const byId = new Map<number, PricingMenuItem>();
  for (const item of items) byId.set(item.id, item);

  const priced: PricedLine[] = [];
  let total = 0;
  for (const line of lines) {
    const item = byId.get(line.menuItemId);
    if (!item) return { ok: false, error: CART_ITEM_MISSING_MESSAGE };
    if (item.isHidden) return { ok: false, error: itemHiddenMessage(item.name) };
    if (!item.inStock) return { ok: false, error: itemOutOfStockMessage(item.name) };

    let unitPrice: number;
    if (line.portion === "half") {
      if (item.halfPrice == null) return { ok: false, error: halfUnavailableMessage(item.name) };
      unitPrice = item.halfPrice;
    } else {
      unitPrice = item.price;
    }

    const lineTotal = unitPrice * line.quantity;
    total += lineTotal;
    priced.push({
      menuItemId: line.menuItemId,
      portion: line.portion,
      quantity: line.quantity,
      name: item.name,
      unitPrice,
      lineTotal,
    });
  }

  return { ok: true, data: { lines: priced, total } };
}
