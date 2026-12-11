"use server";

/**
 * Canteen staff menu & open/closed actions (REQ-30, REQ-31).
 * Every action verifies a role-checked canteen session for an ACTIVE account
 * before delegating to the shared mutation core.
 */
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { canteenUsers } from "@/db/schema";
import { getCanteenSession } from "@/lib/auth";
import { menuActor, type MenuActionState, type MenuActor } from "@/lib/canteen-menu-shared";
import {
  createMenuItemCore,
  setCanteenOpenCore,
  setMenuItemHiddenCore,
  setMenuItemStockCore,
  updateMenuItemCore,
} from "@/lib/canteen-menu-service";

const UNAUTHORIZED: MenuActionState = { error: "Unauthorized. Canteen staff session required." };

/**
 * Role-checked canteen session whose account is still active. A deactivated
 * account's unexpired cookie must not keep editing the menu.
 */
async function requireActiveCanteenStaff(): Promise<MenuActor | null> {
  const session = await getCanteenSession();
  if (!session) return null;

  const [account] = await db
    .select({ isActive: canteenUsers.isActive })
    .from(canteenUsers)
    .where(eq(canteenUsers.id, session.canteenUserId))
    .limit(1);
  if (!account || !account.isActive) return null;

  return menuActor("canteen", session.username);
}

export async function createMenuItemAction(
  _prev: MenuActionState,
  formData: FormData
): Promise<MenuActionState> {
  const actor = await requireActiveCanteenStaff();
  if (!actor) return UNAUTHORIZED;
  return createMenuItemCore(actor, formData);
}

export async function updateMenuItemAction(
  _prev: MenuActionState,
  formData: FormData
): Promise<MenuActionState> {
  const actor = await requireActiveCanteenStaff();
  if (!actor) return UNAUTHORIZED;
  return updateMenuItemCore(actor, formData);
}

export async function setMenuItemStockAction(formData: FormData): Promise<void> {
  const actor = await requireActiveCanteenStaff();
  if (!actor) return;
  await setMenuItemStockCore(actor, formData);
}

export async function setMenuItemHiddenAction(formData: FormData): Promise<void> {
  const actor = await requireActiveCanteenStaff();
  if (!actor) return;
  await setMenuItemHiddenCore(actor, formData);
}

export async function setCanteenOpenAction(formData: FormData): Promise<void> {
  const actor = await requireActiveCanteenStaff();
  if (!actor) return;
  await setCanteenOpenCore(actor, formData);
}
