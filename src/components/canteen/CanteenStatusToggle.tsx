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
      <div className="card-header">CANTEEN STATUS</div>

      {isOpen ? (
        <div className="alert alert-success" role="status">
          CANTEEN IS OPEN — students can see the menu
        </div>
      ) : (
        <div className="alert alert-error" role="status">
          CANTEEN IS CLOSED — students cannot order
        </div>
      )}

      <p
        style={{
          fontSize: "0.85rem",
          color: "var(--disabled)",
          margin: "8px 0 12px",
        }}
      >
        {updatedAt
          ? `Last changed ${formatISTDateTime(updatedAt)} IST by ${updatedBy ?? "unknown"}`
          : "Never set — treated as CLOSED"}
      </p>

      <form action={action}>
        <input type="hidden" name={MENU_FIELDS.isOpen} value={String(!isOpen)} />
        <button
          type="submit"
          className="btn"
          style={{ width: "100%", minHeight: "56px", fontWeight: "bold" }}
        >
          {isOpen ? "CLOSE CANTEEN" : "OPEN CANTEEN"}
        </button>
      </form>
    </div>
  );
}
