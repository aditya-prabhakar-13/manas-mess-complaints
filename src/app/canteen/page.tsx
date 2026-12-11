import { redirect } from "next/navigation";
import { getVerifiedBoarderSession } from "@/lib/boarder-guard";
import { getCanteenStatus, listVisibleMenuItems } from "@/lib/canteen-menu-db";
import { formatInr, formatMenuPrice, groupMenuByCategory } from "@/lib/canteen-menu-shared";
import { CART_QTY_MAX, cartKey, parseCartParams, type Portion } from "@/lib/canteen-orders";
import { TopBar } from "@/components/TopBar";

export const dynamic = "force-dynamic";

// Phase 3: the menu is the cart: one plain GET form to /canteen/checkout with a
// 0 to 10 quantity input per in-stock portion (no cookies, no client components).
// Server component only (boarder <50 KB budget, NFR-07); the only JS is the
// optional inline script below (live total, count and the +/- steppers). The
// page works without it: the steppers hide and the number inputs remain.

/** Optional live total: sums quantity × data-price over the cart inputs; drives the steppers. */
const LIVE_TOTAL_SCRIPT =
  "(function(){var d=document,f=d.getElementById('cart-form'),t=d.getElementById('cart-total'),c=d.getElementById('cart-count');if(!f||!t)return;function u(){var s=0,n=0,a=f.querySelectorAll('input[data-price]');for(var i=0;i<a.length;i++){var q=parseInt(a[i].value,10);if(q>0&&q<11){s+=q*a[i].getAttribute('data-price');n+=q}}t.textContent='₹'+s;c.textContent=n}f.oninput=u;f.onclick=function(e){var b=e.target.closest('[data-d]');if(!b)return;var i=b.parentNode.querySelector('input');i.value=Math.max(0,Math.min(10,(parseInt(i.value,10)||0)+ +b.getAttribute('data-d')));u()}})();";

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
  let initialCount = 0;
  for (const item of items) {
    if (!item.inStock) continue;
    const full = qty.get(cartKey(item.id, "full")) ?? 0;
    initialTotal += full * item.price;
    initialCount += full;
    if (item.halfPrice != null) {
      const half = qty.get(cartKey(item.id, "half")) ?? 0;
      initialTotal += half * item.halfPrice;
      initialCount += half;
    }
  }

  const closed = !status.isOpen;

  const qtyInput = (id: number, portion: Portion, price: number, name: string, label: string) => {
    const key = cartKey(id, portion);
    return (
      <span className="qty">
        <button type="button" data-d="-1" aria-label={`One less ${label}`} disabled={closed}>
          −
        </button>
        <input
          type="number"
          name={key}
          min={0}
          max={CART_QTY_MAX}
          step={1}
          inputMode="numeric"
          defaultValue={qty.get(key) ?? 0}
          data-price={price}
          aria-label={`${name} ${portion === "half" ? "half " : ""}quantity`}
          disabled={closed}
        />
        <button type="button" data-d="1" aria-label={`One more ${label}`} disabled={closed}>
          +
        </button>
      </span>
    );
  };

  const anchor = (category: string) => "cat-" + category.toLowerCase().replace(/[^a-z0-9]+/g, "-");

  return (
    <>
      <TopBar
        area="Canteen"
        links={[
          { href: "/canteen", label: "Menu", plain: true },
          { href: "/canteen/orders", label: "My orders" },
          { href: "/", label: "Home" },
        ]}
        current="/canteen"
      />
      <main id="main" className="page">
        <div className="wrap wrap-m">
          <div className="page-head">
            <div>
              <h1>Canteen food ordering</h1>
              {status.isOpen ? (
                <p>Choose quantities, then review your order. Payment: Pay on Delivery (cash).</p>
              ) : null}
            </div>
            {/* ── Open / Closed status (missing settings row = CLOSED) ── */}
            {status.isOpen ? (
              <span className="tag tag-lime" role="status">
                Canteen is open
              </span>
            ) : null}
          </div>

          {closed && (
            <div className="alert alert-error" role="status">
              <strong>Canteen is closed</strong>
              You can browse the menu, but ordering is unavailable right now.
            </div>
          )}

          {/* ── Cart form: plain GET to checkout, grouped by category ─ */}
          <form id="cart-form" method="get" action="/canteen/checkout">
            {groups.length === 0 ? (
              <div className="empty">Menu not published yet.</div>
            ) : (
              <>
                {groups.length > 1 && (
                  <nav className="cats" aria-label="Menu categories">
                    {groups.map((group) => (
                      <a key={group.category} href={"#" + anchor(group.category)}>
                        {group.category}
                      </a>
                    ))}
                  </nav>
                )}
                {groups.map((group) => (
                  <section
                    className="menu-sec"
                    key={group.category}
                    id={anchor(group.category)}
                    aria-label={group.category}
                  >
                    <h2>{group.category}</h2>
                    <ul>
                      {group.items.map((item) =>
                        !item.inStock ? (
                          <li key={item.id} className="dish is-out">
                            <div>
                              <h3>{item.name}</h3>
                              <p className="price small">{formatMenuPrice(item)}</p>
                            </div>
                            <span className="tag">Out of stock</span>
                          </li>
                        ) : (
                          <li key={item.id} className="dish">
                            <div>
                              <h3>{item.name}</h3>
                              {item.halfPrice == null && <p className="price">{formatInr(item.price)}</p>}
                            </div>
                            <div className="portions">
                              {item.halfPrice != null ? (
                                <>
                                  <div className="portion">
                                    <span>Half {formatInr(item.halfPrice)}</span>
                                    {qtyInput(item.id, "half", item.halfPrice, item.name, `half ${item.name}`)}
                                  </div>
                                  <div className="portion">
                                    <span>Full {formatInr(item.price)}</span>
                                    {qtyInput(item.id, "full", item.price, item.name, `full ${item.name}`)}
                                  </div>
                                </>
                              ) : (
                                <div className="portion">
                                  {qtyInput(item.id, "full", item.price, item.name, item.name)}
                                </div>
                              )}
                            </div>
                          </li>
                        )
                      )}
                    </ul>
                  </section>
                ))}
              </>
            )}

            <div className="cart-bar">
              <span className="count" id="cart-count" aria-label="Items in cart">
                {initialCount}
              </span>
              <span>
                <span className="visually-hidden">Total: </span>
                <strong className="figure" id="cart-total" aria-live="polite">
                  {formatInr(initialTotal)}
                </strong>
              </span>
              <button
                type="submit"
                className="btn btn-primary"
                disabled={closed || groups.length === 0}
              >
                Review order
              </button>
            </div>
          </form>
          <script dangerouslySetInnerHTML={{ __html: LIVE_TOTAL_SCRIPT }} />

        </div>
      </main>
    </>
  );
}
