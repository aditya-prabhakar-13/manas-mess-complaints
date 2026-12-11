"use client";

import { useActionState, useEffect, useState, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import type { MenuItem } from "@/db/schema";
import {
  MENU_CATEGORY_MAX,
  MENU_FIELDS,
  MENU_NAME_MAX,
  MENU_PRICE_MAX,
  MENU_PRICE_MIN,
  formatMenuPrice,
  type MenuActionState,
  type MenuEditorActions,
} from "@/lib/canteen-menu-shared";

interface MenuItemRowProps {
  item: MenuItem;
  actions: MenuEditorActions;
}

const initialState: MenuActionState = {};

const cellStyle = { padding: "8px 6px", verticalAlign: "middle" } as const;

const smallButtonStyle = {
  minHeight: "26px",
  padding: "2px 8px",
  fontSize: "0.75rem",
  width: "auto",
} as const;

const inlineFormStyle = { display: "inline", width: "auto" } as const;

/** Submit button that disables itself while its own form is submitting. */
export function PendingButton({ children }: { children: ReactNode }) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className="btn btn-outline"
      style={smallButtonStyle}
    >
      {children}
    </button>
  );
}

/**
 * One menu row: view mode (stock toggle, soft-remove, edit) or edit mode.
 * Actions arrive as props so each portal binds its own guarded server actions.
 * Input limits mirror the server rules for convenience only; the server
 * actions are authoritative.
 */
export function MenuItemRow({ item, actions }: MenuItemRowProps) {
  const [editing, setEditing] = useState(false);
  const [state, updateAction, isSaving] = useActionState(
    actions.update,
    initialState
  );

  // Leave edit mode once a save succeeds (each action run returns a new state).
  useEffect(() => {
    if (state.success) setEditing(false);
  }, [state]);

  if (editing) {
    return (
      <tr style={{ borderBottom: "1px solid #222222" }}>
        <td colSpan={4} style={cellStyle}>
          <form action={updateAction} style={{ gap: "10px" }}>
            <input type="hidden" name={MENU_FIELDS.itemId} value={item.id} />

            {state.error && (
              <div className="alert alert-error" role="alert">
                {state.error}
              </div>
            )}

            <div className="field">
              <label htmlFor={`menu-name-${item.id}`}>NAME</label>
              <input
                id={`menu-name-${item.id}`}
                type="text"
                name={MENU_FIELDS.name}
                defaultValue={item.name}
                maxLength={MENU_NAME_MAX}
                required
              />
            </div>

            <div className="field">
              <label htmlFor={`menu-category-${item.id}`}>CATEGORY</label>
              <input
                id={`menu-category-${item.id}`}
                type="text"
                name={MENU_FIELDS.category}
                defaultValue={item.category}
                maxLength={MENU_CATEGORY_MAX}
                list="menu-category-options"
                required
              />
            </div>

            <div className="field">
              <label htmlFor={`menu-price-${item.id}`}>FULL PRICE (₹, whole rupees)</label>
              <input
                id={`menu-price-${item.id}`}
                type="number"
                name={MENU_FIELDS.price}
                defaultValue={item.price}
                min={MENU_PRICE_MIN}
                max={MENU_PRICE_MAX}
                step={1}
                inputMode="numeric"
                required
              />
            </div>

            <div className="field">
              <label htmlFor={`menu-half-price-${item.id}`}>HALF PRICE (₹, optional)</label>
              <input
                id={`menu-half-price-${item.id}`}
                type="number"
                name={MENU_FIELDS.halfPrice}
                defaultValue={item.halfPrice ?? ""}
                min={MENU_PRICE_MIN}
                max={MENU_PRICE_MAX}
                step={1}
                inputMode="numeric"
                placeholder="Leave blank if no half portion"
              />
            </div>

            <div style={{ display: "flex", gap: "8px" }}>
              <button
                type="submit"
                disabled={isSaving}
                className="btn"
                style={{ width: "auto" }}
              >
                {isSaving ? "SAVING..." : "SAVE"}
              </button>
              <button
                type="button"
                onClick={() => setEditing(false)}
                disabled={isSaving}
                className="btn btn-outline"
                style={{ width: "auto" }}
              >
                CANCEL
              </button>
            </div>
          </form>
        </td>
      </tr>
    );
  }

  const muted = !item.inStock;

  return (
    <tr
      style={{
        borderBottom: "1px solid #222222",
        color: muted ? "var(--disabled)" : undefined,
      }}
    >
      <td style={cellStyle}>
        <strong>{item.name}</strong>
      </td>
      <td style={cellStyle}>{formatMenuPrice(item)}</td>
      <td style={cellStyle}>{item.inStock ? "IN STOCK" : "OUT OF STOCK"}</td>
      <td style={{ ...cellStyle, textAlign: "right" }}>
        <div
          style={{
            display: "flex",
            justifyContent: "flex-end",
            flexWrap: "wrap",
            gap: "6px",
          }}
        >
          <button
            type="button"
            onClick={() => setEditing(true)}
            className="btn btn-outline"
            style={smallButtonStyle}
          >
            EDIT
          </button>

          <form action={actions.setStock} style={inlineFormStyle}>
            <input type="hidden" name={MENU_FIELDS.itemId} value={item.id} />
            <input
              type="hidden"
              name={MENU_FIELDS.inStock}
              value={String(!item.inStock)}
            />
            <PendingButton>
              {item.inStock ? "MARK OUT OF STOCK" : "MARK IN STOCK"}
            </PendingButton>
          </form>

          {/* Soft-hide: reversible from REMOVED ITEMS, so no confirm dialog. */}
          <form action={actions.setHidden} style={inlineFormStyle}>
            <input type="hidden" name={MENU_FIELDS.itemId} value={item.id} />
            <input type="hidden" name={MENU_FIELDS.hidden} value="true" />
            <PendingButton>REMOVE</PendingButton>
          </form>
        </div>
      </td>
    </tr>
  );
}
