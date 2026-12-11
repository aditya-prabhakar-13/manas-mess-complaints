/**
 * v2.0 Canteen Ordering Acceptance Test Suite (Plan 5.7, NFR-07, NFR-09).
 * Maps each of the 9 v2.0 SPEC success criteria (.gsd/SPEC.md "Success
 * Criteria → v2.0 Canteen Ordering") to assertions against real src code:
 * middleware, session getters, validators, pricing, status rules, built (never
 * run) SQL, desk-live helpers and page sources.
 * No database: queries are only built (`sqlToQuery` / `.toSQL()`), never run.
 * Run: npx tsx tests/acceptance-v2.test.ts
 */
import { existsSync, readFileSync } from "fs";
import path from "path";
import { NextRequest } from "next/server";
import { PgDialect } from "drizzle-orm/pg-core";
import { middleware } from "../src/middleware";
import {
  signToken,
  getAdminSession,
  getBoarderSession,
  getCanteenSession,
  getSmcSession,
  COOKIE_ADMIN,
  COOKIE_BOARDER,
  COOKIE_CANTEEN,
  COOKIE_SMC,
  ADMIN_SESSION_TTL,
  BOARDER_SESSION_TTL,
  CANTEEN_SESSION_TTL,
  SMC_SESSION_TTL,
} from "../src/lib/auth";
import { CanteenUsernameSchema, generateOneTimePassword } from "../src/lib/canteen-accounts";
import {
  CANTEEN_CLOSED_MESSAGE,
  canteenOrderingError,
  parseMenuItemInput,
  resolveCanteenOpen,
} from "../src/lib/canteen-menu";
import {
  CANTEEN_ORDER_STATUSES,
  ORDER_REFRESH_SECONDS,
  canTransition,
  halfUnavailableMessage,
  itemHiddenMessage,
  itemOutOfStockMessage,
  parseCartParams,
  parseCheckoutForm,
  priceCart,
  type OrderActor,
  type PricingMenuItem,
} from "../src/lib/canteen-orders";
import {
  buildCancelOrderQuery,
  buildInsertOrderSql,
  type NewOrderInput,
} from "../src/lib/canteen-orders-db";
import {
  HISTORY_PAGE_SIZE,
  STAFF_TARGETS,
  TERMINAL_STATUSES,
  allowedFromStates,
  capActiveQueue,
  paginate,
  parseHistoryFilters,
  staffActionsFor,
  telHref,
} from "../src/lib/canteen-desk";
import {
  buildActiveOrdersQuery,
  buildHistoryPageQuery,
  buildStaffTransitionQuery,
} from "../src/lib/canteen-desk-db";
import { POLL_INTERVAL_MS, beepCount, diffPlacedOrders } from "../src/lib/desk-live";

let passed = 0;
let failed = 0;

function assert(condition: boolean | undefined | null, message: string) {
  if (condition) {
    console.log(`  ✅ PASS: ${message}`);
    passed++;
  } else {
    console.error(`  ❌ FAIL: ${message}`);
    failed++;
  }
}

function section(title: string) {
  console.log(`\n── ${title} ${"─".repeat(Math.max(4, 70 - title.length))}`);
}

const ROOT = path.join(__dirname, "..");

function read(rel: string): string {
  return readFileSync(path.join(ROOT, rel), "utf-8").replace(/^﻿/, "");
}

const BASE = "http://localhost:3000";

function get(pathname: string, cookie?: string): NextRequest {
  return new NextRequest(`${BASE}${pathname}`, { headers: cookie ? { cookie } : {} });
}

/** Redirect target pathname, or null when the response is not a 307/308. */
function redirectPath(res: Response): string | null {
  if (res.status !== 307 && res.status !== 308) return null;
  const location = res.headers.get("location");
  return location ? new URL(location, BASE).pathname : null;
}

/** Body of `[export] [async] function NAME(` up to the next top-level function/export. */
function functionSource(src: string, name: string): string {
  const start = src.search(new RegExp(`(export )?(async )?function ${name}\\(`));
  if (start === -1) return "";
  const rest = src.slice(start);
  const next = rest.slice(1).search(/\n(export |function |async function |const |\/\/ ─)/);
  return next === -1 ? rest : rest.slice(0, next + 1);
}

type Built = { sql: string; params: unknown[] };

/** Sorted values bound to the WHERE `"status" in (...)` clause; [] when absent. */
function statusInParams(q: Built): string[] {
  const lower = q.sql.toLowerCase();
  const whereIdx = lower.indexOf(" where ");
  const where = whereIdx === -1 ? "" : q.sql.slice(whereIdx);
  const m = where.match(/("canteen_orders"\.)?"status" in \(([^)]*)\)/i);
  if (!m) return [];
  return [...m[2].matchAll(/\$(\d+)/g)].map((p) => String(q.params[Number(p[1]) - 1])).sort();
}

const sorted = (xs: readonly string[]) => [...xs].map(String).sort();
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

// ── Reusable matchers (also exercised by the negative sanity checks) ─────────
/** V2-1: the chooser links to both sections with both labels. */
function chooserLinksOk(src: string): boolean {
  return (
    /href=["']\/feedback["']/.test(src) &&
    /href=["']\/canteen["']/.test(src) &&
    src.includes("MANAS MESS FEEDBACK") &&
    src.includes("CANTEEN FOOD ORDERING")
  );
}

/** V2-5: Pay on Delivery is shown and no other payment input/option exists. */
function payOnDeliveryOnly(src: string): boolean {
  return (
    src.includes("PAYMENT: Pay on Delivery (cash)") &&
    !/name=\{?["']payment["']/i.test(src) &&
    !/\bUPI\b/i.test(src) &&
    !/\bcard\b/i.test(src)
  );
}

type TransitionFn = (from: string, to: string, actor: OrderActor) => boolean;
const ACTORS: OrderActor[] = ["student", "canteen"];

/** V2-6: every allowed (from, to, actor) triple over all status × status × actor combos. */
function allowedTriples(fn: TransitionFn): string[] {
  const out: string[] = [];
  for (const from of CANTEEN_ORDER_STATUSES)
    for (const to of CANTEEN_ORDER_STATUSES)
      for (const actor of ACTORS) if (fn(from, to, actor)) out.push(`${from}>${to}:${actor}`);
  return out;
}

const EXPECTED_TRIPLES = [
  "accepted>delivered:canteen",
  "accepted>rejected:canteen",
  "placed>accepted:canteen",
  "placed>cancelled:student",
  "placed>rejected:canteen",
];

function lifecycleOk(fn: TransitionFn): boolean {
  return same(sorted(allowedTriples(fn)), EXPECTED_TRIPLES);
}

const V1_SUITES = [
  "date-utils",
  "auth",
  "boarder-auth",
  "complaint-limits",
  "gala",
  "complaint-submission",
  "smc-auth",
  "complaints-query",
  "archive-query",
  "export",
  "admin-auth",
  "roster-parser",
  "admin-management",
  "moderation-lockouts",
  "qr-generator",
  "admin-export",
  "security-hardening",
  "acceptance-criteria",
];

async function runTests() {
  const dialect = new PgDialect();
  const pkg = JSON.parse(read("package.json")) as { scripts: Record<string, string> };
  const testScript = pkg.scripts.test ?? "";
  const runsSuite = (name: string) => testScript.includes(`tsx tests/${name}.test.ts`);

  const boarderToken = await signToken(
    {
      role: "boarder",
      studentId: 5,
      rollNumber: "R1",
      name: "Asha",
      block: "A",
      roomNumber: "214",
      blockRoom: "A-214",
    },
    BOARDER_SESSION_TTL
  );
  const smcToken = await signToken({ role: "smc", smcUserId: 3, rollNumber: "SMC001" }, SMC_SESSION_TTL);
  const adminToken = await signToken(
    { role: "admin", adminId: 1, username: "root", isSuperAdmin: true },
    ADMIN_SESSION_TTL
  );
  const canteenToken = await signToken(
    { role: "canteen", canteenUserId: 7, username: "canteen1" },
    CANTEEN_SESSION_TTL
  );

  // ═══════════════════════════════════════════════════════════════════════════
  section(
    'V2-1 "After login, a boarder lands on a chooser with Manas Mess Feedback and Canteen Food Ordering; the complaint flow works unchanged at /feedback and the full v1.0 test suite still passes."'
  );
  const chooserSrc = read("src/app/page.tsx");
  assert(chooserLinksOk(chooserSrc), 'src/app/page.tsx links "/feedback" (MANAS MESS FEEDBACK) and "/canteen" (CANTEEN FOOD ORDERING)');
  for (const p of ["/", "/feedback", "/canteen"]) {
    const res = await middleware(get(p));
    assert(res.status === 307 && redirectPath(res) === "/login", `Unauthenticated GET ${p} → 307 /login (got ${res.status} ${redirectPath(res)})`);
  }
  const feedbackAsBoarder = await middleware(get("/feedback", `${COOKIE_BOARDER}=${boarderToken}`));
  assert(feedbackAsBoarder.status === 200, `GET /feedback with a boarder cookie → 200 (got ${feedbackAsBoarder.status})`);
  const homeAsBoarder = await middleware(get("/", `${COOKIE_BOARDER}=${boarderToken}`));
  assert(homeAsBoarder.status === 200, `GET / (chooser) with a boarder cookie → 200 (got ${homeAsBoarder.status})`);
  assert(existsSync(path.join(ROOT, "src/app/feedback/ComplaintForm.tsx")), "Complaint form lives at src/app/feedback/ComplaintForm.tsx");
  const missingV1 = V1_SUITES.filter((s) => !runsSuite(s));
  assert(missingV1.length === 0, `NFR-09: npm test runs all 18 v1.0 suites (missing: ${missingV1.join(", ") || "none"})`);
  const absentV1 = V1_SUITES.filter((s) => !existsSync(path.join(ROOT, "tests", `${s}.test.ts`)));
  assert(V1_SUITES.length === 18 && absentV1.length === 0, `NFR-09: all 18 v1.0 suite files exist (absent: ${absentV1.join(", ") || "none"})`);

  // ═══════════════════════════════════════════════════════════════════════════
  section(
    'V2-2 "An admin can create a canteen staff account; that account can log in at /canteen/login, and cannot reach boarder, SMC, or admin routes (and vice versa)."'
  );
  const canteenCookie = `${COOKIE_CANTEEN}=${canteenToken}`;
  const deskAsCanteen = await middleware(get("/canteen/desk", canteenCookie));
  assert(deskAsCanteen.status === 200, `Canteen cookie → GET /canteen/desk 200 (got ${deskAsCanteen.status})`);
  const loginAsCanteen = await middleware(get("/canteen/login", canteenCookie));
  assert(redirectPath(loginAsCanteen) === "/canteen/desk", "Logged-in canteen staff at /canteen/login are sent to /canteen/desk");

  const crossRoutes: Array<[string, string, string]> = [
    ["/", COOKIE_BOARDER, "/login"],
    ["/feedback", COOKIE_BOARDER, "/login"],
    ["/canteen", COOKIE_BOARDER, "/login"],
    ["/canteen/orders", COOKIE_BOARDER, "/login"],
    ["/smc/complaints", COOKIE_SMC, "/smc"],
    ["/admin", COOKIE_ADMIN, "/admin/login"],
  ];
  for (const [route, cookieName, login] of crossRoutes) {
    const plain = await middleware(get(route, canteenCookie));
    assert(redirectPath(plain) === login, `Canteen cookie on ${route} → redirect ${login} (got ${plain.status} ${redirectPath(plain)})`);
    const smuggled = await middleware(get(route, `${cookieName}=${canteenToken}`));
    assert(
      redirectPath(smuggled) === login,
      `Canteen token placed in ${cookieName} on ${route} → redirect ${login} (got ${smuggled.status} ${redirectPath(smuggled)})`
    );
  }
  const otherRoles: Array<[string, string]> = [
    ["boarder", boarderToken],
    ["admin", adminToken],
    ["smc", smcToken],
  ];
  for (const [role, token] of otherRoles) {
    const res = await middleware(get("/canteen/desk", `${COOKIE_CANTEEN}=${token}`));
    assert(redirectPath(res) === "/canteen/login", `${role} token in ${COOKIE_CANTEEN} on /canteen/desk → /canteen/login`);
    const ownCookie = role === "boarder" ? COOKIE_BOARDER : role === "admin" ? COOKIE_ADMIN : COOKIE_SMC;
    const res2 = await middleware(get("/canteen/desk", `${ownCookie}=${token}`));
    assert(redirectPath(res2) === "/canteen/login", `${role} cookie on /canteen/desk → /canteen/login`);
  }
  assert((await getCanteenSession(boarderToken)) === null, "getCanteenSession(boarderToken) → null");
  assert((await getAdminSession(canteenToken)) === null, "getAdminSession(canteenToken) → null");
  assert((await getBoarderSession(canteenToken)) === null, "getBoarderSession(canteenToken) → null");
  assert((await getSmcSession(canteenToken)) === null, "getSmcSession(canteenToken) → null");
  assert((await getCanteenSession(canteenToken))?.role === "canteen", "getCanteenSession(canteenToken) → canteen session");
  const uname = CanteenUsernameSchema.safeParse(" Canteen1 ");
  assert(uname.success && uname.data === "canteen1", 'CanteenUsernameSchema normalizes " Canteen1 " → "canteen1"');
  assert(!CanteenUsernameSchema.safeParse("ab").success, 'CanteenUsernameSchema rejects "ab" (too short)');
  const otp = generateOneTimePassword();
  assert(/^[0-9A-F]{10}$/.test(otp), `generateOneTimePassword() matches ^[0-9A-F]{10}$ (got ${otp.length} chars)`);

  // ═══════════════════════════════════════════════════════════════════════════
  section(
    'V2-3 "Canteen staff and admins can add, edit, price, stock-toggle, and hide menu items; changes appear on the student menu immediately and never alter past orders."'
  );
  const validItem = parseMenuItemInput({ name: "Masala Dosa", category: "South Indian", price: "60", halfPrice: "35" });
  assert(validItem.ok && validItem.data.price === 60 && validItem.data.halfPrice === 35, "parseMenuItemInput accepts a valid item (₹60 full, ₹35 half)");
  const halfTooHigh = parseMenuItemInput({ name: "Dosa", category: "Snacks", price: "60", halfPrice: "60" });
  assert(!halfTooHigh.ok, "parseMenuItemInput rejects a half price ≥ full price");
  const zeroPrice = parseMenuItemInput({ name: "Dosa", category: "Snacks", price: "0", halfPrice: "" });
  assert(!zeroPrice.ok, "parseMenuItemInput rejects a price of 0");
  const staffMenuSrc = read("src/actions/canteen-menu.ts");
  const adminMenuSrc = read("src/actions/admin-menu.ts");
  for (const core of ["createMenuItemCore(", "updateMenuItemCore(", "setMenuItemStockCore(", "setMenuItemHiddenCore(", "setCanteenOpenCore("]) {
    assert(staffMenuSrc.includes(core) && adminMenuSrc.includes(core), `Staff and admin menu actions both delegate to ${core}…)`);
  }
  const ordersDbSrc = read("src/lib/canteen-orders-db.ts");
  const deskDbSrc = read("src/lib/canteen-desk-db.ts");
  const studentItems = functionSource(ordersDbSrc, "attachItems");
  const staffItems = functionSource(deskDbSrc, "attachStaffItems");
  for (const [label, body] of [["Student attachItems", studentItems], ["Staff attachStaffItems", staffItems]] as const) {
    assert(
      body.includes(".from(canteenOrderItems)") && body.includes("itemNameSnapshot") && body.includes("unitPrice"),
      `${label} reads item name/price snapshots from canteenOrderItems`
    );
    assert(body.length > 0 && !body.includes("menuItems"), `${label} never touches menuItems`);
  }
  assert(!/Join\(\s*menuItems/.test(ordersDbSrc) && !/Join\(\s*menuItems/.test(deskDbSrc), "No order query joins menuItems (canteen-orders-db.ts, canteen-desk-db.ts)");
  assert(!deskDbSrc.includes("menuItems"), "canteen-desk-db.ts does not reference menuItems at all");

  const orderInput: NewOrderInput = {
    studentId: 5,
    rollNumber: "R1",
    nameSnapshot: "Asha",
    blockRoomSnapshot: "A-214",
    phone: "9876543210",
    deliveryNote: null,
    totalAmount: 155,
    lines: [
      { menuItemId: 1, portion: "full", quantity: 2, name: "Masala Dosa", unitPrice: 60, lineTotal: 120 },
      { menuItemId: 2, portion: "half", quantity: 1, name: "Veg Biryani", unitPrice: 35, lineTotal: 35 },
    ],
  };
  const insertQ = dialect.sqlToQuery(buildInsertOrderSql(orderInput));
  assert(
    insertQ.params.includes("Masala Dosa") && insertQ.params.includes("Veg Biryani") && insertQ.params.includes(60) && insertQ.params.includes(35),
    "buildInsertOrderSql binds line names and unit prices as params (snapshot at order time)"
  );
  assert(!insertQ.sql.includes("Masala Dosa") && !insertQ.sql.includes("Veg Biryani"), "Line names never appear inline in the insert SQL");

  // ═══════════════════════════════════════════════════════════════════════════
  section('V2-4 "With the canteen Closed, students see the menu but any order attempt is rejected by the server."');
  assert(resolveCanteenOpen(undefined) === false, "resolveCanteenOpen(undefined) === false (missing settings row = Closed)");
  assert(resolveCanteenOpen({ isOpen: false }) === false && resolveCanteenOpen({ isOpen: true }) === true, "resolveCanteenOpen reflects isOpen");
  assert(canteenOrderingError(false) === CANTEEN_CLOSED_MESSAGE, "canteenOrderingError(false) === CANTEEN_CLOSED_MESSAGE");
  assert(canteenOrderingError(true) === null, "canteenOrderingError(true) === null");
  const actionsSrc = read("src/actions/canteen-orders.ts");
  const placeBody = functionSource(actionsSrc, "placeOrderAction");
  const openIdx = placeBody.indexOf("assertCanteenOpen(");
  const insertIdx = placeBody.indexOf("insertOrderWithItems(");
  assert(openIdx !== -1 && insertIdx !== -1 && openIdx < insertIdx, "placeOrderAction calls assertCanteenOpen( before insertOrderWithItems(");
  assert(
    insertQ.sql.includes('"canteen_settings"') && insertQ.sql.includes('"is_open" = true'),
    'Insert SQL guards on "canteen_settings" … "is_open" = true inside the statement'
  );
  const studentMenuSrc = read("src/app/canteen/page.tsx");
  assert(!/^\s*["']use client["']/m.test(studentMenuSrc) && studentMenuSrc.length > 0, "Student menu page (/canteen) still renders server-side when Closed");

  // ═══════════════════════════════════════════════════════════════════════════
  section(
    'V2-5 "A student can place an order with quantities, Pay on Delivery as the only payment option, a validated mobile number (pre-filled next time), and roster Block-Room + optional note; server-side prices are used and out-of-stock items are rejected."'
  );
  const dbItems: PricingMenuItem[] = [
    { id: 1, name: "Masala Dosa", price: 60, halfPrice: 35, inStock: true, isHidden: false },
    { id: 2, name: "Cold Coffee", price: 40, halfPrice: null, inStock: false, isHidden: false },
    { id: 3, name: "Secret Thali", price: 90, halfPrice: null, inStock: true, isHidden: true },
    { id: 4, name: "Samosa", price: 15, halfPrice: null, inStock: true, isHidden: false },
  ];
  const spoofed = new FormData();
  spoofed.set("q.1.full", "2");
  spoofed.set("price.1", "1");
  spoofed.set("total", "1");
  spoofed.set("unitPrice", "1");
  const spoofCart = parseCartParams(spoofed);
  assert(
    spoofCart.ok && same(spoofCart.data, [{ menuItemId: 1, portion: "full", quantity: 2 }]),
    "parseCartParams ignores spoofed price.1=1 / total=1 fields (cart = 2 × item 1 full)"
  );
  const spoofPriced = spoofCart.ok ? priceCart(spoofCart.data, dbItems) : null;
  assert(spoofPriced?.ok === true && spoofPriced.data.total === 120, `priceCart uses DB prices: total = 60 × 2 = 120 (got ${spoofPriced?.ok ? spoofPriced.data.total : "error"})`);
  const oos = priceCart([{ menuItemId: 2, portion: "full", quantity: 1 }], dbItems);
  assert(!oos.ok && oos.error === itemOutOfStockMessage("Cold Coffee"), "Out-of-stock item is rejected with its message");
  const hidden = priceCart([{ menuItemId: 3, portion: "full", quantity: 1 }], dbItems);
  assert(!hidden.ok && hidden.error === itemHiddenMessage("Secret Thali"), "Hidden item is rejected with its message");
  const noHalf = priceCart([{ menuItemId: 4, portion: "half", quantity: 1 }], dbItems);
  assert(!noHalf.ok && noHalf.error === halfUnavailableMessage("Samosa"), "Half portion of an item without a half price is rejected");
  const halfOk = priceCart([{ menuItemId: 1, portion: "half", quantity: 3 }], dbItems);
  assert(halfOk.ok && halfOk.data.total === 105, "Half portion priced from the DB half price (35 × 3 = 105)");

  const checkoutFd = (phone: string, note: string) => {
    const fd = new FormData();
    fd.set("phone", phone);
    fd.set("note", note);
    return fd;
  };
  const goodPhone = parseCheckoutForm(checkoutFd("+91 98765-43210", "  near   the gate "));
  assert(goodPhone.ok && goodPhone.data.phone === "9876543210", 'parseCheckoutForm normalizes "+91 98765-43210" → "9876543210"');
  assert(goodPhone.ok && goodPhone.data.note === "near the gate", "Optional delivery note is trimmed and whitespace-collapsed");
  const emptyNote = parseCheckoutForm(checkoutFd("9876543210", ""));
  assert(emptyNote.ok && emptyNote.data.note === null, "A blank note is stored as null (note is optional)");
  assert(!parseCheckoutForm(checkoutFd("5876543210", "")).ok, 'parseCheckoutForm rejects "5876543210" (must start with 6–9)');
  assert(!parseCheckoutForm(checkoutFd("9876543210", "x".repeat(201))).ok, "parseCheckoutForm rejects a 201-character note");
  assert(parseCheckoutForm(checkoutFd("9876543210", "x".repeat(200))).ok, "parseCheckoutForm accepts a 200-character note");

  const checkoutFormSrc = read("src/app/canteen/checkout/CheckoutForm.tsx");
  assert(payOnDeliveryOnly(checkoutFormSrc), 'CheckoutForm shows "PAYMENT: Pay on Delivery (cash)" with no payment field and no UPI/card option');
  const checkoutPageSrc = read("src/app/canteen/checkout/page.tsx");
  assert(checkoutPageSrc.includes('defaultPhone={student.phone ?? ""}'), 'Checkout page pre-fills the remembered phone (defaultPhone={student.phone ?? ""})');
  assert(checkoutFormSrc.includes("DELIVER TO") && checkoutFormSrc.includes("{blockRoom}"), "CheckoutForm shows the roster Block-Room (DELIVER TO {blockRoom})");
  assert(insertQ.sql.includes('"in_stock" = true') && insertQ.sql.includes('"is_hidden" = false'), 'Insert CTE also checks "in_stock" = true and "is_hidden" = false');
  assert(insertQ.params.includes(155), "Insert binds the server-computed total (155)");

  // ═══════════════════════════════════════════════════════════════════════════
  section(
    'V2-6 "Order status follows Placed → Accepted → Delivered with canteen Reject and student Cancel-while-Placed only; invalid transitions are rejected server-side."'
  );
  const combos = CANTEEN_ORDER_STATUSES.length * CANTEEN_ORDER_STATUSES.length * ACTORS.length;
  assert(combos === 50, `5 statuses × 5 × 2 actors = 50 combos (got ${combos})`);
  const triples = allowedTriples(canTransition);
  assert(lifecycleOk(canTransition), `canTransition allows exactly the 5 expected triples (got ${JSON.stringify(sorted(triples))})`);
  assert(same(staffActionsFor("placed"), ["accepted", "rejected"]), 'staffActionsFor("placed") = accept + reject');
  assert(same(staffActionsFor("accepted"), ["delivered", "rejected"]), 'staffActionsFor("accepted") = deliver + reject');
  for (const s of ["delivered", "rejected", "cancelled"]) {
    assert(staffActionsFor(s).length === 0, `staffActionsFor("${s}") = [] (terminal)`);
  }
  const now = new Date("2026-12-11T10:00:00.000Z");
  const cancelQ = buildCancelOrderQuery(5, 42, now).toSQL();
  assert(
    same(statusInParams(cancelQ), sorted(allowedFromStates("cancelled", "student"))) && same(statusInParams(cancelQ), ["placed"]),
    `Student cancel UPDATE status IN params = allowedFromStates("cancelled","student") = ["placed"] (got ${JSON.stringify(statusInParams(cancelQ))})`
  );
  for (const to of STAFF_TARGETS) {
    const q = buildStaffTransitionQuery(42, to, now, to === "rejected" ? "Out of stock" : null).toSQL();
    const expected = sorted(allowedFromStates(to, "canteen"));
    assert(
      expected.length > 0 && same(statusInParams(q), expected),
      `Staff ${to} UPDATE status IN params = allowedFromStates("${to}","canteen") = ${JSON.stringify(expected)}`
    );
  }

  // ═══════════════════════════════════════════════════════════════════════════
  section(
    'V2-7 "A new order appears on an open canteen desk within ~15 seconds with a highlight and beep, showing delivery location and a working tap-to-call link."'
  );
  assert(POLL_INTERVAL_MS <= 15000, `POLL_INTERVAL_MS <= 15000 (got ${POLL_INTERVAL_MS})`);
  const diff = diffPlacedOrders({ seen: [10, 11], fresh: [] }, [10, 11, 12]);
  assert(same(diff.newIds, [12]), `diffPlacedOrders flags the new placed id 12 (got ${JSON.stringify(diff.newIds)})`);
  assert(!diff.newIds.includes(10) && !diff.newIds.includes(11), "diffPlacedOrders does not flag already-seen ids");
  assert(diff.state.fresh.includes(12), "The new order is kept in fresh (highlighted)");
  assert(beepCount(1) >= 1, `beepCount(1) >= 1 (got ${beepCount(1)})`);
  assert(telHref("9876543210") === "tel:+919876543210", 'telHref("9876543210") === "tel:+919876543210"');
  assert(telHref("12345") === null, 'telHref("12345") is null');
  const cardSrc = read("src/components/canteen/StaffOrderCard.tsx");
  for (const token of ["telHref(", "blockRoomSnapshot", "deliveryNote"]) {
    assert(cardSrc.includes(token), `StaffOrderCard renders ${token}`);
  }
  const activeQ = buildActiveOrdersQuery().toSQL();
  assert(/"placed_at" asc/i.test(activeQ.sql), 'Active queue is oldest first ("placed_at" asc)');
  assert(same(statusInParams(activeQ), ["accepted", "placed"]), "Active queue lists only placed/accepted orders");
  const capped = capActiveQueue(Array.from({ length: 201 }, (_, i) => i));
  assert(capped.shown.length === 200 && capped.truncated === true, "capActiveQueue(201 rows) → 200 shown, truncated (notice shown)");
  assert(capActiveQueue([1, 2, 3]).truncated === false, "capActiveQueue(3 rows) → not truncated");

  // ═══════════════════════════════════════════════════════════════════════════
  section('V2-8 "Students see their orders and live status in My Orders; canteen staff see paginated, filterable order history."');
  assert(ORDER_REFRESH_SECONDS >= 5 && ORDER_REFRESH_SECONDS <= 60, `ORDER_REFRESH_SECONDS between 5 and 60 (got ${ORDER_REFRESH_SECONDS})`);
  assert(HISTORY_PAGE_SIZE === 25, "HISTORY_PAGE_SIZE === 25");
  const bogus = parseHistoryFilters({ status: "bogus", date: "2026-02-30", page: "0" });
  assert(same(bogus, { status: "all", date: null, page: 1 }), `parseHistoryFilters(bogus) → defaults (got ${JSON.stringify(bogus)})`);
  const good = parseHistoryFilters({ status: "delivered", date: "2026-12-10", page: "2" });
  assert(same(good, { status: "delivered", date: "2026-12-10", page: 2 }), "parseHistoryFilters keeps valid status/date/page");
  const p = paginate(51, 3);
  assert(p.page === 3 && p.totalPages === 3 && p.offset === 50 && !p.hasNext && p.hasPrev, "paginate(51, 3) → page 3 of 3");
  const historyQ = buildHistoryPageQuery(bogus, 0).toSQL();
  assert(historyQ.params.includes(25), "History query binds the 25-row page size");
  assert(
    same(statusInParams(historyQ), sorted(TERMINAL_STATUSES)) && same(statusInParams(historyQ), ["cancelled", "delivered", "rejected"]),
    `History query filters terminal statuses only (got ${JSON.stringify(statusInParams(historyQ))})`
  );
  const listBody = functionSource(ordersDbSrc, "listStudentOrders");
  assert(listBody.includes("eq(canteenOrders.studentId, studentId)"), "listStudentOrders filters by studentId");
  const getBody = functionSource(ordersDbSrc, "getStudentOrder");
  assert(
    getBody.includes("and(eq(canteenOrders.id, orderId), eq(canteenOrders.studentId, studentId))"),
    "getStudentOrder requires both the order id AND the studentId"
  );
  for (const rel of ["src/app/canteen/orders/page.tsx", "src/app/canteen/orders/[id]/page.tsx"]) {
    assert(read(rel).includes('httpEquiv="refresh"'), `${rel} refreshes live status (httpEquiv="refresh")`);
  }

  // ═══════════════════════════════════════════════════════════════════════════
  section('V2-9 "Student canteen pages stay within the boarder budget (<50 KB transfer, near-zero JS) with the tokenised design system."');
  for (const rel of [
    "src/app/canteen/page.tsx",
    "src/app/canteen/checkout/page.tsx",
    "src/app/canteen/orders/page.tsx",
    "src/app/canteen/orders/[id]/page.tsx",
  ]) {
    assert(!/^\s*["']use client["']/m.test(read(rel)), `${rel} has no "use client" directive`);
  }
  assert(runsSuite("bundle-performance"), "npm test runs tests/bundle-performance.test.ts (detailed budget audit)");
  const css = read("src/app/globals.css");
  assert(css.includes("--color-paper:") && css.includes("--color-ink:"), "Design-system palette tokens (--color-paper, --color-ink) declared");

  // ═══════════════════════════════════════════════════════════════════════════
  section("Negative sanity checks (the matchers above can fail)");
  const fakeChooser = `<Link href="/feedback" className="btn"><span>MANAS MESS FEEDBACK</span></Link>`;
  assert(!chooserLinksOk(fakeChooser), "V2-1 matcher rejects a fake chooser without /canteen");
  const leaky: TransitionFn = (from, to, actor) =>
    canTransition(from, to, actor) || (from === "delivered" && to === "placed" && actor === "canteen");
  assert(allowedTriples(leaky).length === 6 && !lifecycleOk(leaky), "V2-6 count rejects a stub allowing delivered → placed");
  const fakeForm = `${checkoutFormSrc}\n<input type="radio" name="payment" value="upi" />`;
  assert(!payOnDeliveryOnly(fakeForm), 'V2-5 matcher rejects a fake CheckoutForm with name="payment"');
  const fakeUpi = checkoutFormSrc.replace("Pay on Delivery (cash)", "Pay on Delivery (cash) or UPI");
  assert(!payOnDeliveryOnly(fakeUpi), "V2-5 matcher rejects a fake CheckoutForm offering UPI");
  const strict = diffPlacedOrders({ seen: [10, 11, 12], fresh: [] }, [10, 11, 12]);
  assert(strict.newIds.length === 0, "V2-7: no new ids when nothing new was placed (no false beep)");

  console.log("\n═══════════════════════════════════════════════════════");
  console.log(`Results: ${passed} passed, ${failed} failed`);
  if (failed > 0) {
    console.error("❌ SOME v2.0 ACCEPTANCE TESTS FAILED");
    process.exit(1);
  } else {
    console.log("✅ ALL v2.0 ACCEPTANCE CRITERIA VERIFIED\n");
  }
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
