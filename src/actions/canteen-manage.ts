"use server";

import bcrypt from "bcryptjs";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { canteenUsers } from "@/db/schema";
import { eq } from "drizzle-orm";
import { getAdminSession } from "@/lib/auth";
import { recordAuditLog } from "@/lib/audit";
import {
  CanteenUsernameSchema,
  generateOneTimePassword,
  CANTEEN_AUDIT_ACTIONS,
  parseCanteenUserId,
} from "@/lib/canteen-accounts";

export interface CanteenManageState {
  error?: string;
  success?: boolean;
  username?: string;
  generatedPassword?: string;
}

/**
 * Creates a new canteen staff account with a secure, random one-time password.
 * The plaintext password is returned once to the admin and never persisted.
 */
export async function createCanteenUserAction(
  prevState: CanteenManageState,
  formData: FormData
): Promise<CanteenManageState> {
  const session = await getAdminSession();
  if (!session) {
    return { error: "Unauthorized. Admin session required." };
  }

  const parsed = CanteenUsernameSchema.safeParse(
    formData.get("username")?.toString() ?? ""
  );
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid username." };
  }
  const username = parsed.data;

  const [existing] = await db
    .select({ id: canteenUsers.id })
    .from(canteenUsers)
    .where(eq(canteenUsers.username, username))
    .limit(1);

  if (existing) {
    return { error: "Username already exists." };
  }

  const oneTimePassword = generateOneTimePassword();
  const passwordHash = await bcrypt.hash(oneTimePassword, 10);

  const [created] = await db
    .insert(canteenUsers)
    .values({
      username,
      passwordHash,
      isActive: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    })
    .returning({ id: canteenUsers.id });

  await recordAuditLog({
    actorId: session.username,
    action: CANTEEN_AUDIT_ACTIONS.create,
    targetType: "canteen_user",
    targetId: created.id.toString(),
    details: { username },
  });

  revalidatePath("/admin/canteen");
  revalidatePath("/admin");

  return {
    success: true,
    username,
    generatedPassword: oneTimePassword,
  };
}

/**
 * Resets a canteen staff account's password, generating a new one-time password.
 */
export async function resetCanteenPasswordAction(
  prevState: CanteenManageState,
  formData: FormData
): Promise<CanteenManageState> {
  const session = await getAdminSession();
  if (!session) {
    return { error: "Unauthorized. Admin session required." };
  }

  const userId = parseCanteenUserId(formData.get("userId"));
  if (userId === null) {
    return { error: "Invalid user ID." };
  }

  const [user] = await db
    .select({ id: canteenUsers.id, username: canteenUsers.username })
    .from(canteenUsers)
    .where(eq(canteenUsers.id, userId))
    .limit(1);

  if (!user) {
    return { error: "Canteen user not found." };
  }

  const oneTimePassword = generateOneTimePassword();
  const passwordHash = await bcrypt.hash(oneTimePassword, 10);

  await db
    .update(canteenUsers)
    .set({
      passwordHash,
      updatedAt: new Date(),
    })
    .where(eq(canteenUsers.id, userId));

  await recordAuditLog({
    actorId: session.username,
    action: CANTEEN_AUDIT_ACTIONS.reset,
    targetType: "canteen_user",
    targetId: userId.toString(),
    details: { username: user.username },
  });

  revalidatePath("/admin/canteen");

  return {
    success: true,
    username: user.username,
    generatedPassword: oneTimePassword,
  };
}

/**
 * Toggles a canteen staff account between active and inactive.
 * Accounts are never deleted — deactivation blocks login.
 */
export async function toggleCanteenStatusAction(formData: FormData): Promise<void> {
  const session = await getAdminSession();
  if (!session) {
    return;
  }

  const userId = parseCanteenUserId(formData.get("userId"));
  if (userId === null) return;

  const [user] = await db
    .select({
      id: canteenUsers.id,
      isActive: canteenUsers.isActive,
      username: canteenUsers.username,
    })
    .from(canteenUsers)
    .where(eq(canteenUsers.id, userId))
    .limit(1);

  if (!user) return;

  const newStatus = !user.isActive;

  await db
    .update(canteenUsers)
    .set({ isActive: newStatus, updatedAt: new Date() })
    .where(eq(canteenUsers.id, userId));

  await recordAuditLog({
    actorId: session.username,
    action: newStatus ? CANTEEN_AUDIT_ACTIONS.activate : CANTEEN_AUDIT_ACTIONS.deactivate,
    targetType: "canteen_user",
    targetId: userId.toString(),
    details: { username: user.username, newStatus },
  });

  revalidatePath("/admin/canteen");
  revalidatePath("/admin");
}
