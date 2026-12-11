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

const thStyle = { padding: "8px 6px" } as const;
const cellStyle = { padding: "8px 6px", verticalAlign: "middle" } as const;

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
    <div>
      {/* ── ADD ITEM ─────────────────────────────────────────── */}
      <div className="card">
        <div className="card-header">ADD ITEM</div>

        <form action={createAction}>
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

          <div className="field">
            <label htmlFor="menu-new-name">NAME</label>
            <input
              id="menu-new-name"
              type="text"
              name={MENU_FIELDS.name}
              maxLength={MENU_NAME_MAX}
              required
            />
          </div>

          <div className="field">
            <label htmlFor="menu-new-category">CATEGORY</label>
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
            <label htmlFor="menu-new-price">FULL PRICE (₹, whole rupees)</label>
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
            <label htmlFor="menu-new-half-price">HALF PRICE (₹, optional)</label>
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

          <button type="submit" disabled={isCreating} className="btn">
            {isCreating ? "ADDING..." : "ADD ITEM"}
          </button>
        </form>
      </div>

      {/* ── MENU ─────────────────────────────────────────────── */}
      <div className="card">
        <div className="card-header">MENU ({visibleCount} items)</div>

        {groups.length === 0 ? (
          <div style={{ padding: "30px 0", textAlign: "center", color: "var(--disabled)" }}>
            [NO MENU ITEMS YET — ADD ONE ABOVE]
          </div>
        ) : (
          groups.map((group) => (
            <section key={group.category} style={{ marginBottom: "16px" }}>
              <h3
                style={{
                  fontSize: "0.95rem",
                  letterSpacing: "0.08em",
                  textTransform: "uppercase",
                  margin: "4px 0 6px",
                }}
              >
                {group.category}
              </h3>
              <div style={{ overflowX: "auto" }}>
                <table
                  style={{
                    width: "100%",
                    borderCollapse: "collapse",
                    fontSize: "0.85rem",
                  }}
                >
                  <thead>
                    <tr style={{ borderBottom: "var(--border)", textAlign: "left" }}>
                      <th style={thStyle}>ITEM</th>
                      <th style={thStyle}>PRICE</th>
                      <th style={thStyle}>STOCK</th>
                      <th style={{ ...thStyle, textAlign: "right" }}>ACTIONS</th>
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
          ))
        )}
      </div>

      {/* ── REMOVED ITEMS ────────────────────────────────────── */}
      {hiddenItems.length > 0 && (
        <div className="card">
          <div className="card-header">REMOVED ITEMS ({hiddenItems.length})</div>
          <div style={{ overflowX: "auto" }}>
            <table
              style={{
                width: "100%",
                borderCollapse: "collapse",
                fontSize: "0.85rem",
              }}
            >
              <thead>
                <tr style={{ borderBottom: "var(--border)", textAlign: "left" }}>
                  <th style={thStyle}>ITEM</th>
                  <th style={thStyle}>CATEGORY</th>
                  <th style={thStyle}>PRICE</th>
                  <th style={{ ...thStyle, textAlign: "right" }}>ACTIONS</th>
                </tr>
              </thead>
              <tbody>
                {hiddenItems.map((item) => (
                  <tr
                    key={item.id}
                    style={{ borderBottom: "1px solid #222222", color: "var(--disabled)" }}
                  >
                    <td style={cellStyle}>{item.name}</td>
                    <td style={cellStyle}>{item.category}</td>
                    <td style={cellStyle}>{formatMenuPrice(item)}</td>
                    <td style={{ ...cellStyle, textAlign: "right" }}>
                      <form
                        action={actions.setHidden}
                        style={{ display: "inline", width: "auto" }}
                      >
                        <input type="hidden" name={MENU_FIELDS.itemId} value={item.id} />
                        <input type="hidden" name={MENU_FIELDS.hidden} value="false" />
                        <PendingButton>RESTORE</PendingButton>
                      </form>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
