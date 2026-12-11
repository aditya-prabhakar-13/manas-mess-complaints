"use client";

import { useActionState, useState } from "react";
import { placeOrderAction } from "@/actions/canteen-orders";
import {
  cartKey,
  ORDER_FIELDS,
  DELIVERY_NOTE_MAX,
  type CartLine,
  type PlaceOrderState,
} from "@/lib/canteen-orders-shared";

// The only client component of Phase 3. Imports only react, the action module
// and the zero-import shared module (no zod, no @/db) to keep the bundle small.

const initialState: PlaceOrderState = {};

interface CheckoutFormProps {
  lines: CartLine[];
  expectedTotal: number;
  defaultPhone: string;
  blockRoom: string;
  checkoutHref: string;
}

export function CheckoutForm({
  lines,
  expectedTotal,
  defaultPhone,
  blockRoom,
  checkoutHref,
}: CheckoutFormProps) {
  const [state, action, isPending] = useActionState(placeOrderAction, initialState);
  // Controlled so React 19's automatic form reset after an action does not wipe
  // what the student typed when an error comes back.
  const [phone, setPhone] = useState(defaultPhone);
  const [note, setNote] = useState("");

  return (
    <form action={action} className="form">
      {/* ── Error Banner ────────────────────────────────────────────── */}
      {state.error && (
        <div className="alert alert-error" role="alert">
          <strong>{state.error}</strong>
          {state.pricesChanged && <a href={checkoutHref}>Review updated order</a>}
        </div>
      )}

      {/* ── Hidden cart lines + the total the student saw ───────────── */}
      {lines.map((l) => (
        <input
          key={cartKey(l.menuItemId, l.portion)}
          type="hidden"
          name={cartKey(l.menuItemId, l.portion)}
          value={l.quantity}
        />
      ))}
      <input type="hidden" name={ORDER_FIELDS.expectedTotal} value={expectedTotal} />

      {/* ── Payment (fixed) ─────────────────────────────────────────── */}
      <p className="tag tag-lime">PAYMENT: Pay on Delivery (cash)</p>

      {/* ── Delivery location (roster, read-only) ───────────────────── */}
      <div className="field">
        <span className="label">DELIVER TO</span>
        <strong className="figure">{blockRoom}</strong>
      </div>

      {/* ── Mobile ──────────────────────────────────────────────────── */}
      <div className="field">
        <label htmlFor="phone">Mobile number</label>
        <input
          id="phone"
          name={ORDER_FIELDS.phone}
          type="text"
          inputMode="tel"
          autoComplete="tel"
          required
          maxLength={16}
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          aria-describedby="phone-hint"
        />
        <span id="phone-hint" className="hint">
          10-digit mobile, starts with 6 to 9. Saved for next time.
        </span>
      </div>

      {/* ── Delivery note ───────────────────────────────────────────── */}
      <div className="field">
        <label htmlFor="note">Delivery note (optional)</label>
        <textarea
          id="note"
          name={ORDER_FIELDS.note}
          rows={2}
          maxLength={DELIVERY_NOTE_MAX}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder='e.g. "common room", "call at gate"'
        />
        <div className="counter" style={{ justifyContent: "flex-end" }}>
          <span className={note.length >= DELIVERY_NOTE_MAX ? "is-ok" : undefined}>
            {note.length} / {DELIVERY_NOTE_MAX}
          </span>
        </div>
      </div>

      {/* ── Submit (disabled while pending = double-submit protection) ─ */}
      <button
        type="submit"
        className="btn btn-primary btn-block"
        disabled={isPending}
        aria-busy={isPending}
      >
        {isPending ? "Placing order…" : "Place order"}
      </button>
    </form>
  );
}
