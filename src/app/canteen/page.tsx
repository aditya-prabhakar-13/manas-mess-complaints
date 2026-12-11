import { redirect } from "next/navigation";
import Link from "next/link";
import { getVerifiedBoarderSession } from "@/lib/boarder-guard";
import { getCanteenStatus, listVisibleMenuItems } from "@/lib/canteen-menu-db";
import { formatInr, formatMenuPrice, groupMenuByCategory } from "@/lib/canteen-menu-shared";
import { CART_QTY_MAX, cartKey, parseCartParams, type Portion } from "@/lib/canteen-orders";

export const dynamic = "force-dynamic";

// Phase 3: the menu is the cart — one plain GET form to /canteen/checkout with a
// 0–10 quantity input per in-stock portion (no cookies, no client components).
// Server component only (boarder <50 KB budget, NFR-07); the only JS is the
// optional inline live-total script below — the page works without it.

/** Optional live total: sums quantity × data-price over the cart inputs. */
const LIVE_TOTAL_SCRIPT =
  "(function(){var f=document.getElementById('cart-form'),t=document.getElementById('cart-total');if(!f||!t)return;f.addEventListener('input',function(){var s=0,a=f.querySelectorAll('input[data-price]');for(var i=0;i<a.length;i++){var q=parseInt(a[i].value,10);if(q>=1&&q<=10)s+=q*Number(a[i].getAttribute('data-price'));}t.textContent='₹'+s;});})();";

const qtyInputStyle = {
  width: "64px",
  minHeight: "44px",
  padding: "8px 6px",
  textAlign: "center" as const,
};

const portionLabelStyle = {
  display: "flex",
  alignItems: "center",
  justifyContent: "flex-end",
  gap: "8px",
  margin: "4px 0",
  whiteSpace: "nowrap" as const,
};

export default async function CanteenPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await getVerifiedBoarderSession();
  if (!session) {
    redirect("/login");
  }

  const [status, items] = await Promise.all([getCanteenStatus(), listVisibleMenuItems()]);
  const groups = groupMenuByCategory(items);

  // Pre-fill from the URL so checkout's "Edit order" round-trips. Bad params are ignored here.
  const prefill = parseCartParams(await searchParams);
  const qty = new Map<string, number>();
  if (prefill.ok) {
    for (const line of prefill.data) {
      qty.set(cartKey(line.menuItemId, line.portion), line.quantity);
    }
  }

  let initialTotal = 0;
  for (const item of items) {
    if (!item.inStock) continue;
    initialTotal += (qty.get(cartKey(item.id, "full")) ?? 0) * item.price;
    if (item.halfPrice != null) {
      initialTotal += (qty.get(cartKey(item.id, "half")) ?? 0) * item.halfPrice;
    }
  }

  const closed = !status.isOpen;

  const qtyInput = (id: number, portion: Portion, price: number, ariaLabel: string) => {
    const key = cartKey(id, portion);
    return (
      <input
        type="number"
        name={key}
        min={0}
        max={CART_QTY_MAX}
        step={1}
        inputMode="numeric"
        defaultValue={qty.get(key) ?? 0}
        data-price={price}
        aria-label={ariaLabel}
        disabled={closed}
        style={qtyInputStyle}
      />
    );
  };

  return (
    <main className="page">
      <div className="container" style={{ maxWidth: "480px" }}>
        {/* ── Banner ──────────────────────────────────────────────── */}
        <div className="banner">
          <h1>MANAS HOSTEL</h1>
          <div className="subtitle">CANTEEN FOOD ORDERING</div>
        </div>

        {/* ── Open / Closed status (missing settings row = CLOSED) ── */}
        {status.isOpen ? (
          <>
            <div className="alert alert-success" role="status">
              <strong>CANTEEN IS OPEN</strong>
            </div>
            <p style={{ fontSize: "0.95rem", lineHeight: "1.4", marginBottom: "16px" }}>
              Choose quantities, then REVIEW ORDER. Payment: Pay on Delivery (cash).
            </p>
          </>
        ) : (
          <div className="alert alert-error" role="status">
            <strong>CANTEEN IS CLOSED</strong> — you can browse the menu, but ordering is
            unavailable right now.
          </div>
        )}

        {/* ── Cart form: plain GET to checkout, grouped by category ─ */}
        <form id="cart-form" method="get" action="/canteen/checkout">
          {groups.length === 0 ? (
            <div className="card">
              <p style={{ fontSize: "0.95rem", margin: 0 }}>[MENU NOT PUBLISHED YET]</p>
            </div>
          ) : (
            groups.map((group) => (
              <div className="card" key={group.category}>
                <div className="card-header">
                  <span>{group.category}</span>
                </div>
                <table style={{ width: "100%", borderCollapse: "collapse" }}>
                  <tbody>
                    {group.items.map((item) => {
                      if (!item.inStock) {
                        return (
                          <tr key={item.id} style={{ color: "var(--disabled)" }}>
                            <td style={{ padding: "4px 0" }}>
                              {item.name}
                              {" (OUT OF STOCK)"}
                            </td>
                            <td style={{ padding: "4px 0", textAlign: "right", whiteSpace: "nowrap" }}>
                              {formatMenuPrice(item)}
                            </td>
                          </tr>
                        );
                      }
                      return (
                        <tr key={item.id}>
                          <td style={{ padding: "4px 0", verticalAlign: "middle" }}>{item.name}</td>
                          <td style={{ padding: "4px 0", textAlign: "right" }}>
                            {item.halfPrice != null ? (
                              <>
                                <label style={portionLabelStyle}>
                                  HALF {formatInr(item.halfPrice)}
                                  {qtyInput(item.id, "half", item.halfPrice, `${item.name} half quantity`)}
                                </label>
                                <label style={portionLabelStyle}>
                                  FULL {formatInr(item.price)}
                                  {qtyInput(item.id, "full", item.price, `${item.name} full quantity`)}
                                </label>
                              </>
                            ) : (
                              <span style={portionLabelStyle}>
                                {formatInr(item.price)}
                                {qtyInput(item.id, "full", item.price, `${item.name} quantity`)}
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ))
          )}

          <p style={{ fontSize: "1.1rem", margin: "16px 0 8px" }}>
            TOTAL: <strong id="cart-total">{formatInr(initialTotal)}</strong>
          </p>
          <button
            type="submit"
            className="btn"
            disabled={closed || groups.length === 0}
            style={{ width: "100%", marginBottom: "16px" }}
          >
            REVIEW ORDER
          </button>
        </form>
        <script dangerouslySetInnerHTML={{ __html: LIVE_TOTAL_SCRIPT }} />

        {/* ── Navigation ──────────────────────────────────────────── */}
        <Link
          href="/canteen/orders"
          className="btn btn-outline"
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            textDecoration: "none",
            minHeight: "44px",
            marginBottom: "12px",
          }}
        >
          MY ORDERS
        </Link>
        <Link
          href="/"
          className="btn btn-outline"
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            textDecoration: "none",
            minHeight: "44px",
          }}
        >
          ← HOME
        </Link>
      </div>
    </main>
  );
}
