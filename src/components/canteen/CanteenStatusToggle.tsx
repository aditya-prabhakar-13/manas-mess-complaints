import { formatISTDateTime } from "@/lib/date-utils";
import { MENU_FIELDS, type MenuVoidAction } from "@/lib/canteen-menu-shared";

interface CanteenStatusToggleProps {
  isOpen: boolean;
  updatedAt: Date | null;
  updatedBy: string | null;
  action: MenuVoidAction;
}

/**
 * Canteen Open/Closed toggle shared by the canteen desk and the admin portal.
 * Server component (zero client JS): each portal passes its own guarded action.
 *
 * The form submits an explicit target value (the opposite of the state that was
 * rendered), never a "flip", so a stale tab or a double click cannot invert the
 * state the user intended.
 */
export function CanteenStatusToggle({
  isOpen,
  updatedAt,
  updatedBy,
  action,
}: CanteenStatusToggleProps) {
  return (
    <div className="card">
      <div className="card-head">
        <h2>Canteen status</h2>
        {isOpen ? (
          <span className="tag tag-lime">Open</span>
        ) : (
          <span className="tag tag-error">Closed</span>
        )}
      </div>

      <div className="stack">
        <p className="strong" role="status">
          {isOpen
            ? "Canteen is open: students can see the menu."
            : "Canteen is closed: students cannot order."}
        </p>

        <p className="small muted">
          {updatedAt
            ? `Last changed ${formatISTDateTime(updatedAt)} IST by ${updatedBy ?? "unknown"}`
            : "Never set, treated as closed."}
        </p>

        <form action={action}>
          <input type="hidden" name={MENU_FIELDS.isOpen} value={String(!isOpen)} />
          <button type="submit" className="btn btn-ink btn-block">
            {isOpen ? "Close canteen" : "Open canteen"}
          </button>
        </form>
      </div>
    </div>
  );
}
