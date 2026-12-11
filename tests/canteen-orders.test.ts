/**
 * Canteen Order Rules, Cart Parsing, Pricing & Boarder Role Guard Test Suite (Plan 3.1).
 * Exercises the REAL helpers in src/lib/canteen-orders.ts (+ shared module) and
 * src/lib/boarder-guard.ts — no database.
 * Run: npx tsx tests/canteen-orders.test.ts
 */
import { readFileSync } from "fs";
import path from "path";
import {
  CANTEEN_ORDER_STATUSES,
  CART_EMPTY_MESSAGE,
  CART_INVALID_ITEM_MESSAGE,
  CART_ITEM_MISSING_MESSAGE,
  CART_QUANTITY_MESSAGE,
  CART_TOO_MANY_LINES_MESSAGE,
  NOTE_INVALID_MESSAGE,
  NOTE_TOO_LONG_MESSAGE,
  ORDER_FIELDS,
  PHONE_INVALID_MESSAGE,
  canTransition,
  cartKey,
  cartToSearchParams,
  formatBlockRoom,
  formatOrderNumber,
  halfUnavailableMessage,
  isOpenStatus,
  isOrderStatus,
  isValidIndianMobile,
  itemHiddenMessage,
  itemOutOfStockMessage,
  normalizeIndianMobile,
  orderStatusLabel,
  parseCartKey,
  parseCartParams,
  parseCheckoutForm,
  parseExpectedTotal,
  parseOrderId,
  portionLabel,
  priceCart,
  type CartLine,
  type OrderActor,
  type PricingMenuItem,
} from "../src/lib/canteen-orders";
import { getVerifiedBoarderSession, requireBoarderRole } from "../src/lib/boarder-guard";
import { ORDER_STATUSES } from "../src/db/schema";
import {
  signToken,
  getBoarderSession,
  ADMIN_SESSION_TTL,
  BOARDER_SESSION_TTL,
  SMC_SESSION_TTL,
  CANTEEN_SESSION_TTL,
} from "../src/lib/auth";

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

function errorOf<T>(r: { ok: true; data: T } | { ok: false; error: string }): string | null {
  return r.ok ? null : r.error;
}

function checkoutForm(phone: string | null, note: string | null): FormData {
  const fd = new FormData();
  if (phone !== null) fd.set(ORDER_FIELDS.phone, phone);
  if (note !== null) fd.set(ORDER_FIELDS.note, note);
  return fd;
}

async function runTests() {
  // ── 1. Statuses ───────────────────────────────────────────────────────────
  console.log("\n1. Order statuses");
  assert(
    JSON.stringify(CANTEEN_ORDER_STATUSES) === JSON.stringify(ORDER_STATUSES),
    "CANTEEN_ORDER_STATUSES equals schema ORDER_STATUSES"
  );
  assert(isOrderStatus("placed"), "isOrderStatus('placed') true");
  assert(!isOrderStatus("PLACED"), "isOrderStatus('PLACED') false");
  assert(!isOrderStatus("foo"), "isOrderStatus('foo') false");
  assert(!isOrderStatus(null), "isOrderStatus(null) false");
  for (const s of ORDER_STATUSES) {
    const expected = s === "placed" || s === "accepted";
    assert(isOpenStatus(s) === expected, `isOpenStatus('${s}') === ${expected}`);
  }
  assert(!isOpenStatus("foo"), "isOpenStatus('foo') false");
  assert(orderStatusLabel("rejected") === "REJECTED", "orderStatusLabel('rejected') === 'REJECTED'");
  assert(orderStatusLabel("placed") === "PLACED", "orderStatusLabel('placed') === 'PLACED'");
  assert(orderStatusLabel("weird") === "WEIRD", "orderStatusLabel('weird') === 'WEIRD'");

  // ── 2. Transition matrix ──────────────────────────────────────────────────
  console.log("\n2. canTransition matrix");
  const allowed = new Set([
    "placed>accepted>canteen",
    "accepted>delivered>canteen",
    "placed>rejected>canteen",
    "accepted>rejected>canteen",
    "placed>cancelled>student",
  ]);
  const actors: OrderActor[] = ["student", "canteen"];
  let cases = 0;
  let allowedFound = 0;
  const mismatches: string[] = [];
  for (const from of ORDER_STATUSES) {
    for (const to of ORDER_STATUSES) {
      for (const actor of actors) {
        cases++;
        const got = canTransition(from, to, actor);
        const expected = allowed.has(`${from}>${to}>${actor}`);
        if (got) allowedFound++;
        if (got !== expected) mismatches.push(`${from}>${to}>${actor}`);
      }
    }
  }
  assert(cases === 50, "matrix covers 50 cases");
  assert(mismatches.length === 0, `matrix matches the 5 allowed triples (mismatches: ${mismatches.join(", ") || "none"})`);
  assert(allowedFound === 5, "exactly 5 transitions are allowed");
  assert(!canTransition("accepted", "cancelled", "student"), "student cannot cancel an accepted order");
  assert(!canTransition("placed", "cancelled", "canteen"), "canteen cannot cancel");
  assert(!canTransition("delivered", "placed", "canteen"), "delivered cannot go back to placed");
  assert(!canTransition("foo", "accepted", "canteen"), "unknown source status rejected");
  assert(!canTransition("placed", "foo", "canteen"), "unknown target status rejected");
  assert(!canTransition("placed", "accepted", "student"), "student cannot accept");

  // ── 3. Phone ──────────────────────────────────────────────────────────────
  console.log("\n3. Phone normalization and validation");
  for (const raw of ["9876543210", "98765 43210", "+91 98765-43210", "+919876543210", "09876543210"]) {
    const n = normalizeIndianMobile(raw);
    assert(n === "9876543210" && isValidIndianMobile(n), `"${raw}" → "9876543210" and valid`);
  }
  for (const raw of ["5876543210", "987654321", "98765432101", "+92 9876543210", "98765abcde", ""]) {
    assert(!isValidIndianMobile(normalizeIndianMobile(raw)), `"${raw}" rejected`);
  }
  const goodPhone = parseCheckoutForm(checkoutForm("+91 98765-43210", ""));
  assert(goodPhone.ok && goodPhone.data.phone === "9876543210", "parseCheckoutForm normalizes a valid phone");
  assert(errorOf(parseCheckoutForm(checkoutForm("5876543210", ""))) === PHONE_INVALID_MESSAGE, "invalid phone → PHONE_INVALID_MESSAGE");
  assert(errorOf(parseCheckoutForm(checkoutForm(null, null))) === PHONE_INVALID_MESSAGE, "missing phone → PHONE_INVALID_MESSAGE");

  // ── 4. Note ───────────────────────────────────────────────────────────────
  console.log("\n4. Delivery note");
  const P = "9876543210";
  const noteOf = (note: string | null) => parseCheckoutForm(checkoutForm(P, note));
  const n1 = noteOf("");
  assert(n1.ok && n1.data.note === null, "empty note → null");
  const n2 = noteOf("   ");
  assert(n2.ok && n2.data.note === null, "whitespace note → null");
  const n3 = noteOf("  common   room ");
  assert(n3.ok && n3.data.note === "common room", "note trimmed and collapsed");
  const n4 = noteOf("a".repeat(200));
  assert(n4.ok && n4.data.note?.length === 200, "200-char note accepted");
  assert(errorOf(noteOf("a".repeat(201))) === NOTE_TOO_LONG_MESSAGE, "201-char note → NOTE_TOO_LONG_MESSAGE");
  assert(errorOf(noteOf("a\u0000b")) === NOTE_INVALID_MESSAGE, "control char → NOTE_INVALID_MESSAGE");
  const n5 = noteOf(null);
  assert(n5.ok && n5.data.note === null, "missing note field → null");

  // ── 5. Cart keys ──────────────────────────────────────────────────────────
  console.log("\n5. Cart keys");
  assert(cartKey(7, "half") === "q.7.half", "cartKey(7,'half') === 'q.7.half'");
  const k = parseCartKey("q.7.full");
  assert(k !== null && k.menuItemId === 7 && k.portion === "full", "parseCartKey('q.7.full') accepted");
  for (const bad of ["q.7.large", "q.0.full", "q.-1.full", "q.7", "x.7.full", "q.99999999999.full", "q.2147483648.full"]) {
    assert(parseCartKey(bad) === null, `parseCartKey('${bad}') rejected`);
  }
  const roundLines: CartLine[] = [
    { menuItemId: 3, portion: "full", quantity: 2 },
    { menuItemId: 9, portion: "half", quantity: 1 },
  ];
  const round = parseCartParams(new URLSearchParams(cartToSearchParams(roundLines)));
  assert(round.ok && JSON.stringify(round.data) === JSON.stringify(roundLines), "cartToSearchParams round-trips through parseCartParams");

  // ── 6. parseCartParams ────────────────────────────────────────────────────
  console.log("\n6. parseCartParams");
  const c1 = parseCartParams(new URLSearchParams("q.2.half=1&q.1.half=0&phone=999&q.1.full=2"));
  assert(c1.ok && c1.data.length === 2, "zero line dropped and phone ignored → 2 lines");
  if (c1.ok) {
    assert(
      c1.data[0].menuItemId === 1 && c1.data[0].portion === "full" && c1.data[0].quantity === 2 &&
        c1.data[1].menuItemId === 2 && c1.data[1].portion === "half" && c1.data[1].quantity === 1,
      "lines sorted by id with numeric quantities"
    );
    assert(typeof c1.data[0].quantity === "number", "quantity is a number");
  }
  const sorted = parseCartParams(new URLSearchParams("q.4.half=1&q.4.full=1"));
  assert(sorted.ok && sorted.data[0].portion === "full" && sorted.data[1].portion === "half", "full sorts before half for the same item");
  const rec = parseCartParams({ "q.3.full": "1", "q.4.full": "", other: "x" });
  assert(rec.ok && rec.data.length === 1 && rec.data[0].menuItemId === 3, "record source: blank dropped → 1 line");
  assert(errorOf(parseCartParams({ "q.3.full": ["1", "2"] })) === CART_INVALID_ITEM_MESSAGE, "record array value → CART_INVALID_ITEM_MESSAGE");
  const dupFd = new FormData();
  dupFd.append("q.3.full", "1");
  dupFd.append("q.3.full", "2");
  assert(errorOf(parseCartParams(dupFd)) === CART_INVALID_ITEM_MESSAGE, "FormData duplicate key → CART_INVALID_ITEM_MESSAGE");
  const fileFd = new FormData();
  fileFd.append("q.3.full", new Blob(["1"]), "x.txt");
  assert(errorOf(parseCartParams(fileFd)) === CART_QUANTITY_MESSAGE, "File value → CART_QUANTITY_MESSAGE");
  const ten = parseCartParams(new URLSearchParams("q.1.full=10"));
  assert(ten.ok && ten.data[0].quantity === 10, "quantity 10 accepted");
  const padded = parseCartParams(new URLSearchParams("q.1.full=%203%20"));
  assert(padded.ok && padded.data[0].quantity === 3, "quantity is trimmed");
  for (const bad of ["11", "12.5", "-1", "abc", "1e1"]) {
    assert(
      errorOf(parseCartParams(new URLSearchParams({ "q.1.full": bad }))) === CART_QUANTITY_MESSAGE,
      `quantity "${bad}" → CART_QUANTITY_MESSAGE`
    );
  }
  assert(errorOf(parseCartParams(new URLSearchParams("q.5.large=1"))) === CART_INVALID_ITEM_MESSAGE, "q.5.large → CART_INVALID_ITEM_MESSAGE");
  assert(errorOf(parseCartParams(new URLSearchParams("q.abc.full=1"))) === CART_INVALID_ITEM_MESSAGE, "q.abc.full → CART_INVALID_ITEM_MESSAGE");
  const many = (n: number) => {
    const sp = new URLSearchParams();
    for (let i = 1; i <= n; i++) sp.set(`q.${i}.full`, "1");
    return sp;
  };
  assert(errorOf(parseCartParams(many(51))) === CART_TOO_MANY_LINES_MESSAGE, "51 lines → CART_TOO_MANY_LINES_MESSAGE");
  const fifty = parseCartParams(many(50));
  assert(fifty.ok && fifty.data.length === 50, "exactly 50 lines accepted");
  const sparse = new URLSearchParams();
  for (let i = 1; i <= 60; i++) sparse.set(`q.${i}.full`, i % 20 === 0 ? "1" : "0");
  const sparseRes = parseCartParams(sparse);
  assert(sparseRes.ok && sparseRes.data.length === 3, "60 keys with 3 non-zero → 3 lines");
  const empty = parseCartParams(new URLSearchParams());
  assert(empty.ok && empty.data.length === 0, "empty source → ok with []");
  const emptyRec = parseCartParams({});
  assert(emptyRec.ok && emptyRec.data.length === 0, "empty record → ok with []");

  // ── 7. priceCart ──────────────────────────────────────────────────────────
  console.log("\n7. priceCart");
  const rows: PricingMenuItem[] = [
    { id: 1, name: "Tea", price: 10, halfPrice: null, inStock: true, isHidden: false },
    { id: 2, name: "Maggi", price: 40, halfPrice: 25, inStock: true, isHidden: false },
    { id: 3, name: "Secret Burger", price: 80, halfPrice: null, inStock: true, isHidden: true },
    { id: 4, name: "Cold Coffee", price: 50, halfPrice: 30, inStock: false, isHidden: false },
  ];
  const priced = priceCart(
    [
      { menuItemId: 1, portion: "full", quantity: 3 },
      { menuItemId: 2, portion: "half", quantity: 2 },
      { menuItemId: 2, portion: "full", quantity: 1 },
    ],
    rows
  );
  assert(priced.ok && priced.data.total === 120, "total = 3×10 + 2×25 + 40 = 120");
  if (priced.ok) {
    const half = priced.data.lines[1];
    assert(half.unitPrice === 25 && half.lineTotal === 50, "half line priced at halfPrice 25");
    assert(priced.data.lines[2].unitPrice === 40, "full line priced at full price 40");
    assert(
      priced.data.lines.map((l) => l.name).join(",") === "Tea,Maggi,Maggi",
      "line names snapshot the current item names"
    );
  }
  const hidden = errorOf(priceCart([{ menuItemId: 3, portion: "full", quantity: 1 }], rows));
  assert(hidden === itemHiddenMessage("Secret Burger") && hidden.includes("Secret Burger"), "hidden item → itemHiddenMessage with name");
  const oos = errorOf(priceCart([{ menuItemId: 4, portion: "full", quantity: 1 }], rows));
  assert(oos === itemOutOfStockMessage("Cold Coffee") && oos.includes("Cold Coffee"), "out-of-stock item → itemOutOfStockMessage with name");
  const noHalf = errorOf(priceCart([{ menuItemId: 1, portion: "half", quantity: 1 }], rows));
  assert(noHalf === halfUnavailableMessage("Tea") && noHalf.includes("Tea"), "half of Tea → halfUnavailableMessage('Tea')");
  assert(errorOf(priceCart([{ menuItemId: 99, portion: "full", quantity: 1 }], rows)) === CART_ITEM_MISSING_MESSAGE, "unknown id → CART_ITEM_MISSING_MESSAGE");
  assert(errorOf(priceCart([], rows)) === CART_EMPTY_MESSAGE, "empty cart → CART_EMPTY_MESSAGE");
  const firstWins = errorOf(
    priceCart(
      [
        { menuItemId: 4, portion: "full", quantity: 1 },
        { menuItemId: 3, portion: "full", quantity: 1 },
      ],
      rows
    )
  );
  assert(firstWins === itemOutOfStockMessage("Cold Coffee"), "first failing line (input order) wins");

  // ── 8. Small parsers & formatters ─────────────────────────────────────────
  console.log("\n8. Parsers and formatters");
  assert(parseExpectedTotal("120") === 120, "parseExpectedTotal('120') === 120");
  for (const bad of ["", "12.5", "-1", null, "1234567890", 120]) {
    assert(parseExpectedTotal(bad) === null, `parseExpectedTotal(${JSON.stringify(bad)}) === null`);
  }
  assert(parseOrderId("42") === 42, "parseOrderId('42') === 42");
  for (const bad of ["0", "abc", null]) {
    assert(parseOrderId(bad) === null, `parseOrderId(${JSON.stringify(bad)}) === null`);
  }
  assert(formatOrderNumber(42) === "#42", "formatOrderNumber(42) === '#42'");
  assert(portionLabel("half") === "HALF", "portionLabel('half') === 'HALF'");
  assert(portionLabel("full") === "FULL", "portionLabel('full') === 'FULL'");
  assert(formatBlockRoom("A", "214") === "A-214", "formatBlockRoom('A','214') === 'A-214'");

  // ── 9. Boarder role guard (NFR-08) ────────────────────────────────────────
  console.log("\n9. Boarder role guard");
  const boarderToken = await signToken(
    { role: "boarder", studentId: 5, rollNumber: "R1", name: "Asha", block: "A", roomNumber: "214", blockRoom: "A-214" },
    BOARDER_SESSION_TTL
  );
  const boarder = await getVerifiedBoarderSession(boarderToken);
  assert(boarder !== null && boarder.studentId === 5 && boarder.role === "boarder", "real boarder token accepted");

  const adminToken = await signToken(
    { role: "admin", adminId: 1, username: "root", isSuperAdmin: true },
    ADMIN_SESSION_TTL
  );
  assert((await getBoarderSession(adminToken)) === null, "getBoarderSession rejects an admin token (role gap closed)");
  assert((await getVerifiedBoarderSession(adminToken)) === null, "getVerifiedBoarderSession rejects an admin token");

  const smcToken = await signToken({ role: "smc", smcUserId: 1, rollNumber: "S1" }, SMC_SESSION_TTL);
  assert((await getVerifiedBoarderSession(smcToken)) === null, "SMC token rejected");
  const canteenToken = await signToken({ role: "canteen", canteenUserId: 1, username: "c1" }, CANTEEN_SESSION_TTL);
  assert((await getVerifiedBoarderSession(canteenToken)) === null, "canteen token rejected");

  const bareBoarder = await signToken({ role: "boarder" }, BOARDER_SESSION_TTL);
  assert((await getVerifiedBoarderSession(bareBoarder)) === null, "boarder token without studentId rejected");
  const stringId = await signToken(
    { role: "boarder", studentId: "5", rollNumber: "R1", name: "Asha", block: "A", roomNumber: "214", blockRoom: "A-214" },
    BOARDER_SESSION_TTL
  );
  assert((await getVerifiedBoarderSession(stringId)) === null, "boarder token with string studentId rejected");
  assert((await getVerifiedBoarderSession("not-a-jwt")) === null, "'not-a-jwt' rejected");
  assert(requireBoarderRole(null) === null, "requireBoarderRole(null) → null");
  assert(requireBoarderRole(undefined) === null, "requireBoarderRole(undefined) → null");

  // ── 10. Static client-safety check ────────────────────────────────────────
  console.log("\n10. Shared module client-safety");
  const sharedSrc = readFileSync(
    path.join(process.cwd(), "src", "lib", "canteen-orders-shared.ts"),
    "utf8"
  );
  assert(!/^\s*import\s/m.test(sharedSrc), "canteen-orders-shared.ts has no import statements");

  console.log(`\n${passed} passed, ${failed} failed`);
  if (failed > 0) process.exit(1);
}

runTests().catch((err) => {
  console.error("Test run crashed:", err);
  process.exit(1);
});
