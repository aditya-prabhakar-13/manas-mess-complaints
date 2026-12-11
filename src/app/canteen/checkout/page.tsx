import { redirect } from "next/navigation";
import Link from "next/link";
import { getVerifiedBoarderSession } from "@/lib/boarder-guard";
import { getCanteenStatus } from "@/lib/canteen-menu-db";
import { formatInr } from "@/lib/canteen-menu-shared";
import {
  ORDER_ACCOUNT_INACTIVE,
  cartToSearchParams,
  parseCartParams,
  priceCart,
} from "@/lib/canteen-orders";
import { getOrderingStudent, loadCartItems } from "@/lib/canteen-orders-db";
import { CheckoutForm } from "./CheckoutForm";

export const dynamic = "force-dynamic";

// Checkout (REQ-33, REQ-34, NFR-07): the cart arrives as GET params from
// /canteen. Every price shown here comes from DB rows via priceCart; the URL
// carries only item ids, portions and quantities. CheckoutForm is the only
// client component.

const linkButtonStyle = {
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  textDecoration: "none",
  minHeight: "44px",
  marginBottom: "12px",
};

const cellStyle = { padding: "4px 0", verticalAlign: "top" as const };
const amountCellStyle = { ...cellStyle, textAlign: "right" as const, whiteSpace: "nowrap" as const };

function Banner() {
  return (
    <div className="banner">
      <h1>MANAS HOSTEL</h1>
      <div className="subtitle">CANTEEN CHECKOUT</div>
    </div>
  );
}

// Links back to the /canteen menu are plain <a> (full page load), not <Link>:
// the menu's inline live-total script only runs on a full load.
function EditOrderLink({ href }: { href: string }) {
  return (
    <a href={href} className="btn btn-outline" style={linkButtonStyle}>
      ← EDIT ORDER
    </a>
  );
}

function FooterLinks() {
  return (
    <>
      <Link href="/canteen/orders" className="btn btn-outline" style={linkButtonStyle}>
        MY ORDERS
      </Link>
      <a
        href="/canteen"
        className="btn btn-outline"
        style={{ ...linkButtonStyle, marginBottom: 0 }}
      >
        ← CANTEEN MENU
      </a>
    </>
  );
}

function ErrorAlert({ message }: { message: string }) {
  return (
    <div className="alert alert-error" role="alert">
      <div style={{ fontWeight: "bold", marginBottom: "4px" }}>[ERROR]</div>
      <div>{message}</div>
    </div>
  );
}

export default async function CheckoutPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await getVerifiedBoarderSession();
  if (!session) {
    redirect("/login");
  }

  const cart = parseCartParams(await searchParams);
  if (cart.ok && cart.data.length === 0) {
    redirect("/canteen");
  }

  // Malformed cart (bad key, bad quantity, too many lines): no form.
  if (!cart.ok) {
    return (
      <main className="page">
        <div className="container" style={{ maxWidth: "480px" }}>
          <Banner />
          <ErrorAlert message={cart.error} />
          <EditOrderLink href="/canteen" />
          <FooterLinks />
        </div>
      </main>
    );
  }

  const [status, student, items] = await Promise.all([
    getCanteenStatus(),
    getOrderingStudent(session.studentId),
    loadCartItems(cart.data.map((l) => l.menuItemId)),
  ]);
  const priced = priceCart(cart.data, items);
  const query = cartToSearchParams(cart.data);
  const editHref = "/canteen?" + query;
  const checkoutHref = "/canteen/checkout?" + query;

  const active = !!student && student.isActive;
  const canOrder = active && status.isOpen;

  return (
    <main className="page">
      <div className="container" style={{ maxWidth: "480px" }}>
        <Banner />

        {!active && <ErrorAlert message={ORDER_ACCOUNT_INACTIVE} />}

        {!status.isOpen && (
          <div className="alert alert-error" role="status">
            <strong>CANTEEN IS CLOSED</strong> — ordering is unavailable right now.
          </div>
        )}

        {!priced.ok ? (
          <>
            <ErrorAlert message={priced.error} />
            <EditOrderLink href={editHref} />
          </>
        ) : (
          <>
            {/* ── Order summary (DB prices only) ──────────────────── */}
            <div className="card">
              <div className="card-header">
                <span>ORDER SUMMARY</span>
              </div>
              <table style={{ width: "100%", borderCollapse: "collapse" }}>
                <tbody>
                  {priced.data.lines.map((line) => (
                    <tr key={`${line.menuItemId}.${line.portion}`}>
                      <td style={cellStyle}>
                        {line.portion === "half" ? "HALF " : ""}
                        {line.name}
                        <div style={{ fontSize: "0.85rem" }}>
                          {line.quantity} × {formatInr(line.unitPrice)}
                        </div>
                      </td>
                      <td style={amountCellStyle}>{formatInr(line.lineTotal)}</td>
                    </tr>
                  ))}
                  <tr style={{ borderTop: "var(--border)", fontWeight: "bold" }}>
                    <td style={{ ...cellStyle, paddingTop: "8px" }}>TOTAL</td>
                    <td style={{ ...amountCellStyle, paddingTop: "8px" }}>
                      {formatInr(priced.data.total)}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            <EditOrderLink href={editHref} />

            {/* ── Place order (only when open and the student is active) ─ */}
            {canOrder && student && (
              <div className="card">
                <div className="card-header">
                  <span>DELIVERY &amp; PAYMENT</span>
                </div>
                <CheckoutForm
                  lines={cart.data}
                  expectedTotal={priced.data.total}
                  defaultPhone={student.phone ?? ""}
                  blockRoom={student.blockRoom}
                  checkoutHref={checkoutHref}
                />
              </div>
            )}
          </>
        )}

        <FooterLinks />
      </div>
    </main>
  );
}
