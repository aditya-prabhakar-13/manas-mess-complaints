/**
 * Role-and-shape-checking boarder session guard (NFR-08).
 *
 * WHY: every role (boarder, SMC, admin, canteen) is signed with the same
 * JWT_SECRET. `getBoarderSession` in ./auth now rejects any token whose `role`
 * is not exactly "boarder"; this module adds payload-shape checks on top
 * (positive integer studentId, non-empty rollNumber, string name/blockRoom).
 * Server actions can be POSTed to any path, which bypasses any path-based
 * middleware check, so every student order action and page calls
 * `getVerifiedBoarderSession()`.
 */
import { getBoarderSession, type BoarderSession } from "./auth";

/** Returns the session only if it is a well-formed boarder session; otherwise null. */
export function requireBoarderRole(
  session: BoarderSession | null | undefined
): BoarderSession | null {
  if (!session) return null;
  if (session.role !== "boarder") return null;
  if (!Number.isInteger(session.studentId) || session.studentId <= 0) return null;
  if (typeof session.rollNumber !== "string" || session.rollNumber.length === 0) return null;
  if (typeof session.name !== "string") return null;
  if (typeof session.blockRoom !== "string") return null;
  return session;
}

/** Boarder session from the cookie (or tokenOverride), with the role enforced. */
export async function getVerifiedBoarderSession(
  tokenOverride?: string
): Promise<BoarderSession | null> {
  return requireBoarderRole(await getBoarderSession(tokenOverride));
}
