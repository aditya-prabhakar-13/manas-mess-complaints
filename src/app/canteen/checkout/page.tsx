import { redirect } from "next/navigation";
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
import { TopBar } from "@/components/TopBar";
import { CheckoutForm } from "./CheckoutForm";

export const dynamic = "force-dynamic";

// Checkout (REQ-33, REQ-34, NFR-07): the cart arrives as GET params from
// /canteen. Every price shown here comes from DB rows via priceCart; the URL
// carries only item ids, portions and quantities. CheckoutForm is the only
// client component.

// Links back to the /canteen menu are plain <a> (full page load), not <Link>:
// the menu's inline live-total script only runs on a full load.
function EditOrderLink({ href }: { href: string }) {
  return (
    <a href={href} className="btn">
      Edit order
    </a>
  );
}

function ErrorAlert({ message }: { message: string }) {
  return (
    <div className="alert alert-error" role="alert">
      {message}
    </div>
  );
}

function Shell({ children, action }: { children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <>
      <TopBar
        area="Canteen"
        links={[
          { href: "/canteen", label: "Menu", plain: true },
          { href: "/canteen/orders", label: "My orders" },
          { href: "/", label: "Home" },
        ]}
      />
      <main id="main" className="page">
        <div className="wrap wrap-m">
          <div className="page-head">
            <h1>Canteen checkout</h1>
            {action}
          </div>
          <div className="stack-l">
            {children}
            <div className="actions">
              <a href="/canteen" className="btn">
                Canteen menu
              </a>
            </div>
          </div>
        </div>
      </main>
    </>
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
      <Shell action={<EditOrderLink href="/canteen" />}>
        <ErrorAlert message={cart.error} />
      </Shell>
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
    <Shell action={<EditOrderLink href={editHref} />}>
      {!active && <ErrorAlert message={ORDER_ACCOUNT_INACTIVE} />}

      {!status.isOpen && (
        <div className="alert alert-error" role="status">
          <strong>Canteen is closed</strong>
          Ordering is unavailable right now.
        </div>
      )}

      {!priced.ok ? (
        <ErrorAlert message={priced.error} />
      ) : (
        <div className="split">
          {/* ── Order summary (DB prices only) ──────────────────── */}
          <section className="card" aria-labelledby="summary-title">
            <div className="card-head">
              <h2 id="summary-title">Order summary</h2>
            </div>
            <ul className="lines">
              {priced.data.lines.map((line) => (
                <li key={`${line.menuItemId}.${line.portion}`}>
                  <span>
                    {line.portion === "half" ? "Half " : ""}
                    {line.name}
                    <span className="small muted num" style={{ display: "block" }}>
                      {line.quantity} × {formatInr(line.unitPrice)}
                    </span>
                  </span>
                  <span className="amt">{formatInr(line.lineTotal)}</span>
                </li>
              ))}
            </ul>
            <div className="total">
              <span className="strong">Total</span>
              <span className="figure">{formatInr(priced.data.total)}</span>
            </div>
          </section>

          {/* ── Place order (only when open and the student is active) ─ */}
          {canOrder && student && (
            <section className="card" aria-labelledby="delivery-title">
              <div className="card-head">
                <h2 id="delivery-title">Delivery and payment</h2>
              </div>
              <CheckoutForm
                lines={cart.data}
                expectedTotal={priced.data.total}
                defaultPhone={student.phone ?? ""}
                blockRoom={student.blockRoom}
                checkoutHref={checkoutHref}
              />
            </section>
          )}
        </div>
      )}
    </Shell>
  );
}
