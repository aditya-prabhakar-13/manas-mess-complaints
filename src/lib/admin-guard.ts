/**
 * Role-and-shape-checking admin session guard (NFR-08).
 *
 * WHY: every role (boarder, SMC, admin, canteen) is signed with the same
 * JWT_SECRET. `getAdminSession` in ./auth now rejects any token whose `role`
 * is not exactly "admin"; this module adds payload-shape checks on top
 * (non-empty username, numeric adminId) so a hand-crafted or stale admin-role
 * token missing those fields is also rejected. Server actions can be POSTed to
 * any path, which bypasses the /admin middleware check, so admin actions should
 * prefer `getVerifiedAdminSession()`.
 */
import { getAdminSession, type AdminSession } from "./auth";

/** Returns the session only if it is a well-formed admin session; otherwise null. */
export function requireAdminRole(
  session: AdminSession | null | undefined
): AdminSession | null {
  if (!session) return null;
  if (session.role !== "admin") return null;
  if (typeof session.username !== "string" || session.username.length === 0) return null;
  if (typeof session.adminId !== "number") return null;
  return session;
}

/** Admin session from the cookie (or tokenOverride), with the role enforced. */
export async function getVerifiedAdminSession(
  tokenOverride?: string
): Promise<AdminSession | null> {
  return requireAdminRole(await getAdminSession(tokenOverride));
}
