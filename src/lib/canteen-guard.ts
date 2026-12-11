/**
 * Role-and-shape-checking canteen staff guard with an active-account lookup
 * (REQ-35, REQ-37, REQ-39, NFR-08).
 *
 * WHY: every role (boarder, SMC, admin, canteen) is signed with the same
 * JWT_SECRET. `getCanteenSession` in ./auth rejects any token whose `role` is
 * not exactly "canteen" (as do all the getters in ./auth); this module adds
 * payload-shape checks (positive integer canteenUserId, non-empty username)
 * and, in `getActiveCanteenStaff`, that the account still exists and is
 * active — so a deactivated account's unexpired cookie cannot keep acting.
 * Server actions can be POSTed to any path, so every desk/history page and
 * staff order action must go through this module.
 */
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { canteenUsers } from "@/db/schema";
import { getCanteenSession, type CanteenSession } from "./auth";

/** Returns the session only if it is a well-formed canteen session; otherwise null. */
export function requireCanteenRole(
  session: CanteenSession | null | undefined
): CanteenSession | null {
  if (!session) return null;
  if (session.role !== "canteen") return null;
  if (!Number.isInteger(session.canteenUserId) || session.canteenUserId <= 0) return null;
  if (typeof session.username !== "string" || session.username.length === 0) return null;
  return session;
}

/** Canteen session from the cookie (or tokenOverride), role and shape enforced. No DB. */
export async function getVerifiedCanteenSession(
  tokenOverride?: string
): Promise<CanteenSession | null> {
  return requireCanteenRole(await getCanteenSession(tokenOverride));
}

export interface ActiveCanteenStaff {
  canteenUserId: number;
  username: string;
}

/**
 * Verified session first (returns null without touching the DB when it fails),
 * then one lookup that the account exists and is active.
 */
export async function getActiveCanteenStaff(
  tokenOverride?: string
): Promise<ActiveCanteenStaff | null> {
  const session = await getVerifiedCanteenSession(tokenOverride);
  if (!session) return null;

  const [account] = await db
    .select({ isActive: canteenUsers.isActive })
    .from(canteenUsers)
    .where(eq(canteenUsers.id, session.canteenUserId))
    .limit(1);
  if (!account || !account.isActive) return null;

  return { canteenUserId: session.canteenUserId, username: session.username };
}
