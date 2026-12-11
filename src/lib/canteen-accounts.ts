/**
 * Shared helpers for canteen staff accounts (login + admin management).
 */
import crypto from "crypto";
import { z } from "zod";

/** Canteen usernames are trimmed and stored lowercase. */
export const CanteenUsernameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(3, "Username must be at least 3 characters")
  .max(30, "Username must be at most 30 characters")
  .regex(/^[a-z0-9._-]+$/, "Username may only contain a-z, 0-9, dot, underscore, hyphen");

const MAX_INT4 = 2147483647;

/**
 * A canteen account id from a form: digits only, 1..int4 max. Deliberately
 * stricter than the old `parseInt(..., 10)`, which accepted "12abc" → 12 and "-5".
 */
export const CanteenUserIdSchema = z
  .string()
  .regex(/^\d+$/)
  .transform(Number)
  .refine((id) => id >= 1 && id <= MAX_INT4);

/** The canteen account id, or null for non-strings (e.g. a File / missing field) and invalid ids. */
export function parseCanteenUserId(value: unknown): number | null {
  const result = CanteenUserIdSchema.safeParse(value);
  return result.success ? result.data : null;
}

/** Prefixes canteen usernames so lockout counters never collide with roll numbers. */
export function lockoutIdentifier(username: string) {
  return "CANTEEN:" + username;
}

/** 10-character uppercase hex one-time password (same scheme as SMC accounts). */
export function generateOneTimePassword() {
  return crypto.randomBytes(5).toString("hex").toUpperCase();
}

export const CANTEEN_AUDIT_ACTIONS = {
  create: "create_canteen_user",
  reset: "reset_canteen_password",
  activate: "activate_canteen_user",
  deactivate: "deactivate_canteen_user",
} as const;
