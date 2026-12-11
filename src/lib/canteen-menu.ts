/**
 * Server-side canteen menu validation (REQ-30, REQ-31).
 * The single source of menu rules for both canteen staff and admin actions.
 * Must not import @/db, next/* or any action module so it stays testable
 * without a database.
 */
import { z } from "zod";
import {
  MENU_CATEGORY_MAX,
  MENU_FIELDS,
  MENU_NAME_MAX,
  MENU_PRICE_MAX,
  MENU_PRICE_MIN,
  normalizeMenuText,
} from "./canteen-menu-shared";

export * from "./canteen-menu-shared";

export type ParseResult<T> = { ok: true; data: T } | { ok: false; error: string };

export interface MenuItemInput {
  name: string;
  category: string;
  /** Full-portion price. */
  price: number;
  /** Optional half-portion price; null when the item has no half portion. */
  halfPrice: number | null;
}

const CONTROL_CHARS = /[\u0000-\u001F\u007F]/;

function menuTextSchema(label: string, max: number) {
  return z
    .string()
    .transform(normalizeMenuText)
    .pipe(
      z
        .string()
        .min(1, `${label} is required.`)
        .max(max, `${label} must be at most ${max} characters.`)
        .refine((v) => !CONTROL_CHARS.test(v), `${label} contains invalid characters.`)
    );
}

function rupeeSchema(label: string) {
  return z
    .string()
    .trim()
    .regex(/^\d+$/, `${label} must be a whole number of rupees.`)
    .transform(Number)
    .refine(
      (n) => n >= MENU_PRICE_MIN && n <= MENU_PRICE_MAX,
      `${label} must be between ₹${MENU_PRICE_MIN} and ₹${MENU_PRICE_MAX}.`
    );
}

const HALF_PRICE_SCHEMA = rupeeSchema("Half price");

export const MenuItemInputSchema = z
  .object({
    name: menuTextSchema("Item name", MENU_NAME_MAX),
    category: menuTextSchema("Category", MENU_CATEGORY_MAX),
    price: rupeeSchema("Price"),
    // Optional: a blank field means the item has no half portion.
    halfPrice: z.string().transform((value, ctx): number | null => {
      if (value.trim() === "") return null;
      const half = HALF_PRICE_SCHEMA.safeParse(value);
      if (!half.success) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: half.error.issues[0].message });
        return z.NEVER;
      }
      return half.data;
    }),
  })
  .refine((v) => v.halfPrice === null || v.halfPrice < v.price, {
    message: "Half price must be less than the full price.",
    path: ["halfPrice"],
  });

function asString(value: unknown): string {
  return typeof value === "string" ? value : "";
}

/** Validates raw menu item input; non-string values are treated as empty. */
export function parseMenuItemInput(raw: {
  name: unknown;
  category: unknown;
  price: unknown;
  halfPrice?: unknown;
}): ParseResult<MenuItemInput> {
  const result = MenuItemInputSchema.safeParse({
    name: asString(raw.name),
    category: asString(raw.category),
    price: asString(raw.price),
    halfPrice: asString(raw.halfPrice),
  });
  if (!result.success) {
    return { ok: false, error: result.error.issues[0]?.message ?? "Invalid menu item." };
  }
  return { ok: true, data: result.data };
}

export function parseMenuItemForm(formData: FormData): ParseResult<MenuItemInput> {
  return parseMenuItemInput({
    name: formData.get(MENU_FIELDS.name),
    category: formData.get(MENU_FIELDS.category),
    price: formData.get(MENU_FIELDS.price),
    halfPrice: formData.get(MENU_FIELDS.halfPrice),
  });
}

const MAX_INT4 = 2147483647;

/** A positive integer string (digits only, no sign/space) within the Postgres int4 range. */
export const MenuItemIdSchema = z
  .string()
  .regex(/^\d+$/)
  .transform(Number)
  .refine((id) => id >= 1 && id <= MAX_INT4);

/** Exactly "true" or "false" (case-sensitive, no whitespace). */
export const BooleanFieldSchema = z.enum(["true", "false"]).transform((v) => v === "true");

/** Accepts only positive integer strings within the Postgres int4 range. */
export function parseMenuItemId(value: unknown): ParseResult<number> {
  const result = MenuItemIdSchema.safeParse(value);
  if (!result.success) return { ok: false, error: "Invalid menu item." };
  return { ok: true, data: result.data };
}

/** Accepts exactly "true" or "false". */
export function parseBooleanField(value: unknown, label: string): ParseResult<boolean> {
  const result = BooleanFieldSchema.safeParse(value);
  if (!result.success) return { ok: false, error: `Invalid ${label} value.` };
  return { ok: true, data: result.data };
}
