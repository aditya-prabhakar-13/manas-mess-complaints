"use client";

import { useActionState } from "react";
import type { MenuItem } from "@/db/schema";
import {
  MENU_CATEGORY_MAX,
  MENU_FIELDS,
  MENU_NAME_MAX,
  MENU_PRICE_MAX,
  MENU_PRICE_MIN,
  formatMenuPrice,
  groupMenuByCategory,
  type MenuActionState,
  type MenuEditorActions,
} from "@/lib/canteen-menu-shared";
import { MenuItemRow, PendingButton } from "./MenuItemRow";

interface MenuEditorProps {
  items: MenuItem[];
  actions: MenuEditorActions;
}

const initialState: MenuActionState = {};

const CATEGORY_LIST_ID = "menu-category-options";

/**
 * Menu editor shared by the canteen portal and the admin portal.
 * Actions arrive as props so each portal binds its own guarded server actions.
 * Input limits mirror the server rules for convenience only; the server
 * actions are authoritative.
 */
export function MenuEditor({ items, actions }: MenuEditorProps) {
  const [createState, createAction, isCreating] = useActionState(
    actions.create,
    initialState
  );

  const groups = groupMenuByCategory(items);
  const categoryOptions = groupMenuByCategory(items, { includeHidden: true }).map(
    (g) => g.category
  );
  const visibleCount = items.filter((i) => !i.isHidden).length;
  const hiddenItems = items
    .filter((i) => i.isHidden)
    .sort((a, b) => a.name.toLowerCase().localeCompare(b.name.toLowerCase()));

  return (
    <div className="stack-l">
      {/* ── Add item ─────────────────────────────────────────── */}
      <section className="panel">
        <div className="card-head">
          <h2>Add item</h2>
        </div>

        <form action={createAction} className="form">
          {createState.error && (
            <div className="alert alert-error" role="alert">
              {createState.error}
            </div>
          )}
          {createState.success && (
            <div className="alert alert-success" role="status">
              {createState.success}
            </div>
          )}

          <div className="grid">
            <div className="field">
              <label htmlFor="menu-new-name">Name</label>
              <input
                id="menu-new-name"
                type="text"
                name={MENU_FIELDS.name}
                maxLength={MENU_NAME_MAX}
                required
              />
            </div>

            <div className="field">
              <label htmlFor="menu-new-category">Category</label>
              <input
                id="menu-new-category"
                type="text"
                name={MENU_FIELDS.category}
                maxLength={MENU_CATEGORY_MAX}
                list={CATEGORY_LIST_ID}
                required
              />
              <datalist id={CATEGORY_LIST_ID}>
                {categoryOptions.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
            </div>

            <div className="field">
              <label htmlFor="menu-new-price">Full price (₹, whole rupees)</label>
              <input
                id="menu-new-price"
                type="number"
                name={MENU_FIELDS.price}
                min={MENU_PRICE_MIN}
                max={MENU_PRICE_MAX}
                step={1}
                inputMode="numeric"
                required
              />
            </div>

            <div className="field">
              <label htmlFor="menu-new-half-price">Half price (₹, optional)</label>
              <input
                id="menu-new-half-price"
                type="number"
                name={MENU_FIELDS.halfPrice}
                min={MENU_PRICE_MIN}
                max={MENU_PRICE_MAX}
                step={1}
                inputMode="numeric"
                placeholder="Leave blank if no half portion"
              />
            </div>
          </div>

          <div className="actions">
            <button type="submit" disabled={isCreating} aria-busy={isCreating} className="btn btn-primary">
              {isCreating ? "Adding…" : "Add item"}
            </button>
          </div>
        </form>
      </section>

      {/* ── Menu ─────────────────────────────────────────────── */}
      <section className="card">
        <div className="card-head">
          <h2>Menu</h2>
          <span className="tag tag-lime">{visibleCount} items</span>
        </div>

        {groups.length === 0 ? (
          <div className="empty">No menu items yet. Add one above.</div>
        ) : (
          <div className="stack-l">
            {groups.map((group) => (
              <section key={group.category} className="stack">
                <h3>{group.category}</h3>
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Item</th>
                        <th>Price</th>
                        <th>Stock</th>
                        <th className="right">Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {group.items.map((item) => (
                        <MenuItemRow key={item.id} item={item} actions={actions} />
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            ))}
          </div>
        )}
      </section>

      {/* ── Removed items ────────────────────────────────────── */}
      {hiddenItems.length > 0 && (
        <section className="card">
          <div className="card-head">
            <h2>Removed items</h2>
            <span className="tag">{hiddenItems.length}</span>
          </div>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Item</th>
                  <th>Category</th>
                  <th>Price</th>
                  <th className="right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {hiddenItems.map((item) => (
                  <tr key={item.id} className="muted">
                    <td>{item.name}</td>
                    <td>{item.category}</td>
                    <td className="num nowrap">{formatMenuPrice(item)}</td>
                    <td className="right">
                      <form action={actions.setHidden}>
                        <input type="hidden" name={MENU_FIELDS.itemId} value={item.id} />
                        <input type="hidden" name={MENU_FIELDS.hidden} value="false" />
                        <PendingButton>Restore</PendingButton>
                      </form>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
