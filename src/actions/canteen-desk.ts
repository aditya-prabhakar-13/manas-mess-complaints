"use server";

/**
 * Canteen staff order actions (REQ-35 staff side, REQ-37, NFR-08).
 * Every action verifies an ACTIVE canteen staff account first, then runs ONE
 * conditional UPDATE (see applyStaffTransition) and redirects back to the
 * desk with a whitelisted result notice. The target status is fixed per
 * action — never read from the form.
 */
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getActiveCanteenStaff, type ActiveCanteenStaff } from "@/lib/canteen-guard";
import { applyStaffTransition, type TransitionResult } from "@/lib/canteen-desk-db";
import { recordAuditLog } from "@/lib/audit";
import { parseOrderId } from "@/lib/canteen-orders";
import {
  DESK_FIELDS,
  ORDER_AUDIT_ACTIONS,
  ORDER_AUDIT_TARGET,
  STAFF_ORDER_REVALIDATE_PATHS,
  deskNoticeHref,
  parseRejectReason,
  type StaffTarget,
} from "@/lib/canteen-desk";

/** Audits a successful transition, revalidates, and redirects with the notice. */
async function finishTransition(
  staff: ActiveCanteenStaff,
  orderId: number,
  to: StaffTarget,
  reason: string | null,
  result: TransitionResult
): Promise<never> {
  if (result.ok) {
    await recordAuditLog({
      actorId: "canteen:" + staff.username,
      actorType: "canteen",
      action: ORDER_AUDIT_ACTIONS[to],
      targetType: ORDER_AUDIT_TARGET,
      targetId: String(orderId),
      details: reason ? { reason } : undefined,
    });
  }

  for (const p of STAFF_ORDER_REVALIDATE_PATHS) revalidatePath(p);
  revalidatePath(`/canteen/orders/${orderId}`);

  redirect(
    deskNoticeHref(
      result.ok
        ? { ok: to, orderId }
        : result.current
          ? { error: "stale", orderId, status: result.current }
          : { error: "missing", orderId }
    )
  );
}

export async function acceptOrderAction(formData: FormData): Promise<void> {
  const staff = await getActiveCanteenStaff();
  if (!staff) redirect("/canteen/login");

  const orderId = parseOrderId(formData.get(DESK_FIELDS.orderId));
  if (orderId === null) redirect(deskNoticeHref({ error: "invalid" }));

  const result = await applyStaffTransition(orderId, "accepted", null);
  await finishTransition(staff, orderId, "accepted", null, result);
}

export async function deliverOrderAction(formData: FormData): Promise<void> {
  const staff = await getActiveCanteenStaff();
  if (!staff) redirect("/canteen/login");

  const orderId = parseOrderId(formData.get(DESK_FIELDS.orderId));
  if (orderId === null) redirect(deskNoticeHref({ error: "invalid" }));

  const result = await applyStaffTransition(orderId, "delivered", null);
  await finishTransition(staff, orderId, "delivered", null, result);
}

export async function rejectOrderAction(formData: FormData): Promise<void> {
  const staff = await getActiveCanteenStaff();
  if (!staff) redirect("/canteen/login");

  const orderId = parseOrderId(formData.get(DESK_FIELDS.orderId));
  if (orderId === null) redirect(deskNoticeHref({ error: "invalid" }));

  const reason = parseRejectReason(formData.get(DESK_FIELDS.reason));
  if (!reason.ok) redirect(deskNoticeHref({ error: reason.code, orderId }));

  const result = await applyStaffTransition(orderId, "rejected", reason.data);
  await finishTransition(staff, orderId, "rejected", reason.data, result);
}
