"use server";

/**
 * Admin menu & open/closed actions (REQ-30, REQ-31, NFR-08).
 * Every action requires a role-checked admin session via
 * getVerifiedAdminSession before delegating to the shared mutation core.
 */
import { getVerifiedAdminSession } from "@/lib/admin-guard";
import { menuActor, type MenuActionState } from "@/lib/canteen-menu-shared";
import {
  createMenuItemCore,
  setCanteenOpenCore,
  setMenuItemHiddenCore,
  setMenuItemStockCore,
  updateMenuItemCore,
} from "@/lib/canteen-menu-service";

const UNAUTHORIZED: MenuActionState = { error: "Unauthorized. Admin session required." };

export async function adminCreateMenuItemAction(
  _prev: MenuActionState,
  formData: FormData
): Promise<MenuActionState> {
  const session = await getVerifiedAdminSession();
  if (!session) return UNAUTHORIZED;
  return createMenuItemCore(menuActor("admin", session.username), formData);
}

export async function adminUpdateMenuItemAction(
  _prev: MenuActionState,
  formData: FormData
): Promise<MenuActionState> {
  const session = await getVerifiedAdminSession();
  if (!session) return UNAUTHORIZED;
  return updateMenuItemCore(menuActor("admin", session.username), formData);
}

export async function adminSetMenuItemStockAction(formData: FormData): Promise<void> {
  const session = await getVerifiedAdminSession();
  if (!session) return;
  await setMenuItemStockCore(menuActor("admin", session.username), formData);
}

export async function adminSetMenuItemHiddenAction(formData: FormData): Promise<void> {
  const session = await getVerifiedAdminSession();
  if (!session) return;
  await setMenuItemHiddenCore(menuActor("admin", session.username), formData);
}

export async function adminSetCanteenOpenAction(formData: FormData): Promise<void> {
  const session = await getVerifiedAdminSession();
  if (!session) return;
  await setCanteenOpenCore(menuActor("admin", session.username), formData);
}
