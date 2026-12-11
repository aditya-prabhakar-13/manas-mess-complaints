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

/** Submit button that disables itself while its own form is submitting. */
export function PendingButton({ children }: { children: ReactNode }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} aria-busy={pending} className="btn btn-sm">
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
      <tr>
        <td colSpan={4}>
          <form action={updateAction} className="form panel">
            <input type="hidden" name={MENU_FIELDS.itemId} value={item.id} />

            {state.error && (
              <div className="alert alert-error" role="alert">
                {state.error}
              </div>
            )}

            <div className="grid">
              <div className="field">
                <label htmlFor={`menu-name-${item.id}`}>Name</label>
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
                <label htmlFor={`menu-category-${item.id}`}>Category</label>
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
                <label htmlFor={`menu-price-${item.id}`}>Full price (₹, whole rupees)</label>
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
                <label htmlFor={`menu-half-price-${item.id}`}>Half price (₹, optional)</label>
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
            </div>

            <div className="actions">
              <button type="submit" disabled={isSaving} aria-busy={isSaving} className="btn btn-ink">
                {isSaving ? "Saving…" : "Save"}
              </button>
              <button
                type="button"
                onClick={() => setEditing(false)}
                disabled={isSaving}
                className="btn btn-quiet"
              >
                Cancel
              </button>
            </div>
          </form>
        </td>
      </tr>
    );
  }

  const muted = !item.inStock;

  return (
    <tr className={muted ? "muted" : undefined}>
      <td>
        <strong>{item.name}</strong>
      </td>
      <td className="num nowrap">{formatMenuPrice(item)}</td>
      <td>
        {item.inStock ? (
          <span className="tag tag-lime">In stock</span>
        ) : (
          <span className="tag tag-error">Out of stock</span>
        )}
      </td>
      <td className="right">
        <div className="actions" style={{ justifyContent: "flex-end" }}>
          <button type="button" onClick={() => setEditing(true)} className="btn btn-sm">
            Edit
          </button>

          <form action={actions.setStock}>
            <input type="hidden" name={MENU_FIELDS.itemId} value={item.id} />
            <input
              type="hidden"
              name={MENU_FIELDS.inStock}
              value={String(!item.inStock)}
            />
            <PendingButton>
              {item.inStock ? "Mark out of stock" : "Mark in stock"}
            </PendingButton>
          </form>

          {/* Soft-hide: reversible from Removed items, so no confirm dialog. */}
          <form action={actions.setHidden}>
            <input type="hidden" name={MENU_FIELDS.itemId} value={item.id} />
            <input type="hidden" name={MENU_FIELDS.hidden} value="true" />
            <PendingButton>Remove</PendingButton>
          </form>
        </div>
      </td>
    </tr>
  );
}
