import Link from "next/link";
import { logoutCanteenAction } from "@/actions/canteen-auth";

interface CanteenStaffNavProps {
  currentPath: "/canteen/desk" | "/canteen/history" | "/canteen/menu";
  username: string;
}

const NAV_ITEMS = [
  { href: "/canteen/desk", label: "DESK" },
  { href: "/canteen/history", label: "HISTORY" },
  { href: "/canteen/menu", label: "MENU" },
] as const;

/** Canteen staff nav (server component): DESK / HISTORY / MENU links and LOGOUT. */
export function CanteenStaffNav({ currentPath, username }: CanteenStaffNavProps) {
  return (
    <div
      className="card"
      style={{
        padding: "10px 14px",
        marginBottom: "20px",
        backgroundColor: "var(--bg)",
      }}
    >
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: "10px",
          borderBottom: "var(--border)",
          paddingBottom: "10px",
          marginBottom: "10px",
        }}
      >
        <div style={{ fontSize: "0.9rem" }}>
          <span>STAFF: </span>
          <strong>{username}</strong>
        </div>

        <form action={logoutCanteenAction} style={{ width: "auto" }}>
          <button
            type="submit"
            className="btn btn-outline"
            style={{
              minHeight: "32px",
              padding: "4px 12px",
              fontSize: "0.8rem",
              width: "auto",
            }}
          >
            LOGOUT
          </button>
        </form>
      </div>

      <nav style={{ display: "flex", flexWrap: "wrap", gap: "6px" }}>
        {NAV_ITEMS.map((item) => {
          const isActive = currentPath === item.href;
          return (
            <Link
              key={item.href}
              href={item.href}
              className="btn btn-outline"
              aria-current={isActive ? "page" : undefined}
              style={{
                padding: "6px 12px",
                fontSize: "0.8rem",
                width: "auto",
                minHeight: "34px",
                textDecoration: "none",
                backgroundColor: isActive ? "var(--fg)" : "var(--bg)",
                color: isActive ? "var(--bg)" : "var(--fg)",
              }}
            >
              {item.label}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
