/**
 * Shared mutation core for canteen menu & open/closed status (REQ-30, REQ-31).
 *
 * Both the canteen staff actions (src/actions/canteen-menu.ts) and the admin
 * actions (src/actions/admin-menu.ts) delegate here, so validation, soft-hide,
 * the open/closed upsert, audit logging and revalidation are identical for
 * either portal.
 *
 * SECURITY: this file must NEVER become a server-action module. Every function
 * here trusts its `actor` argument; as client-callable endpoints they would
 * bypass the session guards in the action files.
 *
 * Menu items are soft-hidden (isHidden), never removed: past orders reference
 * them. Each write is a single statement (neon-http has no transactions); the
 * check-then-write duplicate-name rule is best-effort.
 */
import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { menuItems } from "@/db/schema";
import { recordAuditLog } from "./audit";
import {
  MENU_AUDIT_ACTIONS,
  MENU_AUDIT_TARGETS,
  MENU_FIELDS,
  MENU_REVALIDATE_PATHS,
  parseBooleanField,
  parseMenuItemForm,
  parseMenuItemId,
  type MenuActionState,
  type MenuActor,
} from "./canteen-menu";
import {
  findMenuItem,
  findVisibleItemWithName,
  getCanteenStatus,
  setCanteenOpen,
} from "./canteen-menu-db";

const NOT_FOUND = "Menu item not found.";

function duplicateNameError(name: string): string {
  return `An item named "${name}" is already on the menu.`;
}

function revalidateMenuPaths(): void {
  for (const p of MENU_REVALIDATE_PATHS) revalidatePath(p);
}

async function auditMenu(
  actor: MenuActor,
  action: string,
  targetType: string,
  targetId: string,
  details: Record<string, unknown>
): Promise<void> {
  await recordAuditLog({
    actorId: actor.auditActorId,
    actorType: actor.auditActorType,
    action,
    targetType,
    targetId,
    details,
  });
}

export async function createMenuItemCore(
  actor: MenuActor,
  formData: FormData
): Promise<MenuActionState> {
  const parsed = parseMenuItemForm(formData);
  if (!parsed.ok) return { error: parsed.error };
  const { name, category, price, halfPrice } = parsed.data;

  if (await findVisibleItemWithName(name)) {
    return { error: duplicateNameError(name) };
  }

  const now = new Date();
  const [created] = await db
    .insert(menuItems)
    .values({
      name,
      category,
      price,
      halfPrice,
      inStock: true,
      isHidden: false,
      createdAt: now,
      updatedAt: now,
    })
    .returning({ id: menuItems.id });

  await auditMenu(actor, MENU_AUDIT_ACTIONS.create, MENU_AUDIT_TARGETS.item, String(created.id), {
    name,
    category,
    price,
    halfPrice,
  });
  revalidateMenuPaths();
  return { success: `Added ${name}.` };
}

export async function updateMenuItemCore(
  actor: MenuActor,
  formData: FormData
): Promise<MenuActionState> {
  const id = parseMenuItemId(formData.get(MENU_FIELDS.itemId));
  if (!id.ok) return { error: id.error };
  const parsed = parseMenuItemForm(formData);
  if (!parsed.ok) return { error: parsed.error };
  const { name, category, price, halfPrice } = parsed.data;

  const existing = await findMenuItem(id.data);
  if (!existing) return { error: NOT_FOUND };

  if (await findVisibleItemWithName(name, id.data)) {
    return { error: duplicateNameError(name) };
  }

  await db
    .update(menuItems)
    .set({ name, category, price, halfPrice, updatedAt: new Date() })
    .where(eq(menuItems.id, id.data));

  await auditMenu(actor, MENU_AUDIT_ACTIONS.update, MENU_AUDIT_TARGETS.item, String(id.data), {
    before: {
      name: existing.name,
      category: existing.category,
      price: existing.price,
      halfPrice: existing.halfPrice,
    },
    after: { name, category, price, halfPrice },
  });
  revalidateMenuPaths();
  return { success: `Saved ${name}.` };
}

export async function setMenuItemStockCore(
  actor: MenuActor,
  formData: FormData
): Promise<MenuActionState> {
  const id = parseMenuItemId(formData.get(MENU_FIELDS.itemId));
  if (!id.ok) return { error: id.error };
  const inStock = parseBooleanField(formData.get(MENU_FIELDS.inStock), "stock");
  if (!inStock.ok) return { error: inStock.error };

  const existing = await findMenuItem(id.data);
  if (!existing) return { error: NOT_FOUND };

  const label = inStock.data ? "in stock" : "out of stock";
  if (existing.inStock === inStock.data) {
    return { success: `${existing.name} is already ${label}.` };
  }

  await db
    .update(menuItems)
    .set({ inStock: inStock.data, updatedAt: new Date() })
    .where(eq(menuItems.id, id.data));

  await auditMenu(
    actor,
    inStock.data ? MENU_AUDIT_ACTIONS.markInStock : MENU_AUDIT_ACTIONS.markOutOfStock,
    MENU_AUDIT_TARGETS.item,
    String(id.data),
    { name: existing.name, from: existing.inStock, to: inStock.data }
  );
  revalidateMenuPaths();
  return { success: `${existing.name} marked ${label}.` };
}

export async function setMenuItemHiddenCore(
  actor: MenuActor,
  formData: FormData
): Promise<MenuActionState> {
  const id = parseMenuItemId(formData.get(MENU_FIELDS.itemId));
  if (!id.ok) return { error: id.error };
  const hidden = parseBooleanField(formData.get(MENU_FIELDS.hidden), "hidden");
  if (!hidden.ok) return { error: hidden.error };

  const existing = await findMenuItem(id.data);
  if (!existing) return { error: NOT_FOUND };

  if (existing.isHidden === hidden.data) {
    return { success: `${existing.name} is already ${hidden.data ? "hidden" : "visible"}.` };
  }

  if (!hidden.data && (await findVisibleItemWithName(existing.name, id.data))) {
    return { error: duplicateNameError(existing.name) };
  }

  // Soft-hide only: the row stays so past orders keep their reference.
  await db
    .update(menuItems)
    .set({ isHidden: hidden.data, updatedAt: new Date() })
    .where(eq(menuItems.id, id.data));

  await auditMenu(
    actor,
    hidden.data ? MENU_AUDIT_ACTIONS.hide : MENU_AUDIT_ACTIONS.unhide,
    MENU_AUDIT_TARGETS.item,
    String(id.data),
    { name: existing.name }
  );
  revalidateMenuPaths();
  return { success: hidden.data ? `Hid ${existing.name}.` : `Restored ${existing.name}.` };
}

export async function setCanteenOpenCore(
  actor: MenuActor,
  formData: FormData
): Promise<MenuActionState> {
  const isOpen = parseBooleanField(formData.get(MENU_FIELDS.isOpen), "open/closed");
  if (!isOpen.ok) return { error: isOpen.error };

  const previous = await getCanteenStatus();
  await setCanteenOpen(isOpen.data, actor.updatedBy);

  await auditMenu(
    actor,
    isOpen.data ? MENU_AUDIT_ACTIONS.open : MENU_AUDIT_ACTIONS.close,
    MENU_AUDIT_TARGETS.settings,
    "1",
    { from: previous.isOpen, to: isOpen.data }
  );
  revalidateMenuPaths();
  return { success: isOpen.data ? "Canteen is now OPEN." : "Canteen is now CLOSED." };
}
