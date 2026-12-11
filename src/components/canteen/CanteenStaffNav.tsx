import { TopBar, type TopBarLink } from "@/components/TopBar";
import { logoutCanteenAction } from "@/actions/canteen-auth";

interface CanteenStaffNavProps {
  currentPath: "/canteen/desk" | "/canteen/history" | "/canteen/menu";
  username: string;
}

const NAV_ITEMS: TopBarLink[] = [
  { href: "/canteen/desk", label: "Desk" },
  { href: "/canteen/history", label: "History" },
  { href: "/canteen/menu", label: "Menu" },
];

/** Canteen staff top bar (server component): Desk / History / Menu links and Log out. */
export function CanteenStaffNav({ currentPath, username }: CanteenStaffNavProps) {
  return (
    <TopBar
      area="Canteen desk"
      home="/canteen/desk"
      links={NAV_ITEMS}
      current={currentPath}
      logout={logoutCanteenAction}
      meta={
        <>
          <span className="muted">Staff</span>
          <strong>{username}</strong>
        </>
      }
    />
  );
}
