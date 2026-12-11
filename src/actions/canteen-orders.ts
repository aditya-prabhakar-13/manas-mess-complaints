"use server";

/**
 * Student canteen order actions (REQ-33, REQ-34, REQ-35, NFR-08).
 * Every action verifies a role-checked boarder session first. Prices, names
 * and totals come from the database only; the hidden expectedTotal is used
 * solely to detect that prices changed since the checkout page rendered.
 */
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getVerifiedBoarderSession } from "@/lib/boarder-guard";
import { assertCanteenOpen } from "@/lib/canteen-menu-db";
import {
  cancelStudentOrder,
  getOrderingStudent,
  insertOrderWithItems,
  loadCartItems,
  saveStudentPhone,
} from "@/lib/canteen-orders-db";
import {
  CART_EMPTY_MESSAGE,
  ORDER_ACCOUNT_INACTIVE,
  ORDER_FIELDS,
  ORDER_ITEMS_CHANGED_MESSAGE,
  ORDER_REVALIDATE_PATHS,
  ORDER_SESSION_EXPIRED,
  PRICES_CHANGED_MESSAGE,
  parseCartParams,
  parseCheckoutForm,
  parseExpectedTotal,
  parseOrderId,
  priceCart,
  type PlaceOrderState,
} from "@/lib/canteen-orders";

export async function placeOrderAction(
  _prev: PlaceOrderState,
  formData: FormData
): Promise<PlaceOrderState> {
  // 1. Verified boarder session + active student (fresh roster row).
  const session = await getVerifiedBoarderSession();
  if (!session) return { error: ORDER_SESSION_EXPIRED };

  // The student, open-status and item reads are independent: run them in one
  // parallel round trip. The checks below still run in the same order.
  const cart = parseCartParams(formData);
  const cartIds = cart.ok ? cart.data.map((l) => l.menuItemId) : [];
  const [student, open, items] = await Promise.all([
    getOrderingStudent(session.studentId),
    assertCanteenOpen(),
    cartIds.length > 0 ? loadCartItems(cartIds) : Promise.resolve([]),
  ]);

  // 1b. Active student (fresh roster row).
  if (!student || !student.isActive) return { error: ORDER_ACCOUNT_INACTIVE };

  // 2. Canteen open.
  if (!open.ok) return { error: open.error };

  // 3. Cart.
  if (!cart.ok) return { error: cart.error };
  if (cart.data.length === 0) return { error: CART_EMPTY_MESSAGE };

  // 4. Items (priced from DB rows only).
  const priced = priceCart(cart.data, items);
  if (!priced.ok) return { error: priced.error };

  // 5–6. Phone, then note.
  const checkout = parseCheckoutForm(formData);
  if (!checkout.ok) return { error: checkout.error };

  // 7. DB total must equal the total the student saw.
  const expected = parseExpectedTotal(formData.get(ORDER_FIELDS.expectedTotal));
  if (expected === null || expected !== priced.data.total) {
    revalidatePath("/canteen/checkout");
    return { error: PRICES_CHANGED_MESSAGE, pricesChanged: true };
  }

  let orderId: number | null;
  try {
    orderId = await insertOrderWithItems({
      studentId: student.id,
      rollNumber: student.rollNumber,
      nameSnapshot: student.name,
      blockRoomSnapshot: student.blockRoom,
      phone: checkout.data.phone,
      deliveryNote: checkout.data.note,
      totalAmount: priced.data.total,
      lines: priced.data.lines,
    });
  } catch (err) {
    console.error("[canteen-orders] placeOrder insert failed:", err);
    return { error: "Could not place your order. Please try again." };
  }

  // 8. The in-statement guard refused: nothing was written. Say precisely why.
  if (orderId === null) {
    const stillOpen = await assertCanteenOpen();
    if (!stillOpen.ok) return { error: stillOpen.error };
    revalidatePath("/canteen/checkout");
    return { error: ORDER_ITEMS_CHANGED_MESSAGE, pricesChanged: true };
  }

  if (student.phone !== checkout.data.phone) {
    try {
      await saveStudentPhone(student.id, checkout.data.phone);
    } catch (err) {
      // Not fatal: the order already exists.
      console.error("[canteen-orders] saving phone failed:", err);
    }
  }

  for (const p of ORDER_REVALIDATE_PATHS) revalidatePath(p);
  redirect(`/canteen/orders/${orderId}?placed=1`);
}

export async function cancelOrderAction(formData: FormData): Promise<void> {
  const session = await getVerifiedBoarderSession();
  if (!session) redirect("/login");

  const orderId = parseOrderId(formData.get(ORDER_FIELDS.orderId));
  if (orderId === null) redirect("/canteen/orders");

  const cancelled = await cancelStudentOrder(session.studentId, orderId);

  for (const p of ORDER_REVALIDATE_PATHS) revalidatePath(p);
  revalidatePath(`/canteen/orders/${orderId}`);
  redirect(`/canteen/orders/${orderId}?${cancelled ? "cancelled=1" : "cancel=failed"}`);
}
