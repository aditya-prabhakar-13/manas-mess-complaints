"use server";

import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { z } from "zod";
import bcrypt from "bcryptjs";
import { db } from "@/db";
import { canteenUsers } from "@/db/schema";
import { and, eq } from "drizzle-orm";
import {
  signToken,
  setSessionCookie,
  clearSessionCookie,
  COOKIE_CANTEEN,
  CANTEEN_SESSION_TTL,
  type CanteenSession,
} from "@/lib/auth";
import { checkLoginLockout, recordLoginAttempt } from "@/lib/rate-limit";
import { CanteenUsernameSchema, lockoutIdentifier } from "@/lib/canteen-accounts";

// ─────────────────────────────────────────────────────────────────────────────
// VALIDATION SCHEMA
// ─────────────────────────────────────────────────────────────────────────────
const CanteenLoginSchema = z.object({
  username: CanteenUsernameSchema,
  password: z.string().min(1, "Password is required."),
});

export interface CanteenLoginState {
  error?: string;
  success?: boolean;
}

// Never reveal which field was wrong or whether the account exists.
const GENERIC_ERROR = "Invalid Username or Password.";

function getLockoutMessage(remainingMinutes: number): string {
  return `Too many failed attempts. Please try again in ${remainingMinutes} minute${remainingMinutes !== 1 ? "s" : ""}.`;
}

// ─────────────────────────────────────────────────────────────────────────────
// CLIENT IP & USER AGENT HELPERS
// ─────────────────────────────────────────────────────────────────────────────
async function getClientIP(): Promise<string> {
  const hdrs = await headers();
  return (
    hdrs.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    hdrs.get("x-real-ip") ??
    "unknown"
  );
}

async function getUserAgent(): Promise<string> {
  const hdrs = await headers();
  return hdrs.get("user-agent") ?? "";
}

// ─────────────────────────────────────────────────────────────────────────────
// SERVER ACTION: loginCanteenAction
// ─────────────────────────────────────────────────────────────────────────────
export async function loginCanteenAction(
  prevState: CanteenLoginState,
  formData: FormData
): Promise<CanteenLoginState> {
  const ip = await getClientIP();
  const userAgent = await getUserAgent();

  const parsed = CanteenLoginSchema.safeParse({
    username: formData.get("username"),
    password: formData.get("password"),
  });

  if (!parsed.success) {
    return { error: GENERIC_ERROR };
  }

  const { username, password } = parsed.data;
  const id = lockoutIdentifier(username);

  // 1. Lockout check (5 failures / 15 minutes per username or IP)
  const lockout = await checkLoginLockout(id, ip);
  if (lockout.isLocked) {
    await recordLoginAttempt(id, ip, userAgent, "lockout", "canteen");
    return { error: getLockoutMessage(lockout.remainingMinutes ?? 15) };
  }

  // 2. Look up the active canteen account and verify the password
  const [canteenUser] = await db
    .select()
    .from(canteenUsers)
    .where(and(eq(canteenUsers.username, username), eq(canteenUsers.isActive, true)))
    .limit(1);

  const isMatch = canteenUser
    ? await bcrypt.compare(password, canteenUser.passwordHash)
    : false;

  if (!canteenUser || !isMatch) {
    await recordLoginAttempt(id, ip, userAgent, "failure", "canteen");

    // Re-check whether this failure triggered a lockout
    const newLockout = await checkLoginLockout(id, ip);
    if (newLockout.isLocked) {
      return { error: getLockoutMessage(newLockout.remainingMinutes ?? 15) };
    }

    return { error: GENERIC_ERROR };
  }

  // 3. Issue 7-day signed JWT session
  const payload: CanteenSession = {
    role: "canteen",
    canteenUserId: canteenUser.id,
    username: canteenUser.username,
  };

  const token = await signToken(
    payload as Record<string, unknown>,
    CANTEEN_SESSION_TTL
  );
  await setSessionCookie(COOKIE_CANTEEN, token, CANTEEN_SESSION_TTL);

  // 4. Log successful authentication
  await recordLoginAttempt(id, ip, userAgent, "success", "canteen");

  // 5. Redirect to the order desk
  redirect("/canteen/desk");
}

// ─────────────────────────────────────────────────────────────────────────────
// SERVER ACTION: logoutCanteenAction
// ─────────────────────────────────────────────────────────────────────────────
export async function logoutCanteenAction(): Promise<void> {
  await clearSessionCookie(COOKIE_CANTEEN);
  redirect("/canteen/login");
}
