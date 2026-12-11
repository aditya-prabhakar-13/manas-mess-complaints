/**
 * Canteen Order Action Guard & Query Shape Test Suite (Plan 3.3, NFR-08).
 * Reads the action and data-layer source files and enforces the guard wiring,
 * the placeOrderAction check order, the single-statement CTE insert (bound
 * parameters only) and the conditional cancel WHERE clause.
 * No database: queries are only built (`sqlToQuery` / `.toSQL()`), never run.
 * Run: npx tsx tests/canteen-orders-guards.test.ts
 */
import { readFileSync } from "fs";
import path from "path";
import { PgDialect } from "drizzle-orm/pg-core";
import {
  buildCancelOrderQuery,
  buildInsertOrderSql,
  type NewOrderInput,
} from "../src/lib/canteen-orders-db";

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

function read(rel: string): string {
  return readFileSync(path.join(__dirname, "..", rel), "utf-8").replace(/^﻿/, "");
}

const ACTIONS_PATH = "src/actions/canteen-orders.ts";
const DB_PATH = "src/lib/canteen-orders-db.ts";
const RULES_PATH = "src/lib/canteen-orders.ts";
const GUARD_PATH = "src/lib/boarder-guard.ts";

const actionsSrc = read(ACTIONS_PATH);
const dbSrc = read(DB_PATH);
const rulesSrc = read(RULES_PATH);
const guardSrc = read(GUARD_PATH);

const USE_SERVER_DIRECTIVE = /^\s*["']use server["']/m;
const GUARD_CALL = "getVerifiedBoarderSession()";
const CORE_CALLS = ["insertOrderWithItems(", "saveStudentPhone(", "cancelStudentOrder("];

/** Splits a source file into { exportedName → body } on `export async function`. */
function exportedBodies(src: string): Map<string, string> {
  const parts = src.split(/export async function (\w+)/);
  const bodies = new Map<string, string>();
  // parts: [preamble, name1, body1, name2, body2, ...]
  for (let i = 1; i < parts.length; i += 2) {
    bodies.set(parts[i], parts[i + 1] ?? "");
  }
  return bodies;
}

/** Names of exported bodies where the guard is missing or not before the first core call. */
function unguardedExports(src: string): string[] {
  const bad: string[] = [];
  for (const [name, body] of exportedBodies(src)) {
    const guardIdx = body.indexOf(GUARD_CALL);
    const coreIdxs = CORE_CALLS.map((c) => body.indexOf(c)).filter((i) => i !== -1);
    const firstCore = coreIdxs.length ? Math.min(...coreIdxs) : -1;
    if (guardIdx === -1 || firstCore === -1 || guardIdx > firstCore) bad.push(name);
  }
  return bad;
}

/** True when every token is present and their first occurrences strictly increase. */
function inStrictOrder(body: string, tokens: string[]): { ok: boolean; at: string } {
  let prev = -1;
  for (const token of tokens) {
    const idx = body.indexOf(token);
    if (idx === -1) return { ok: false, at: `${token} (missing)` };
    if (idx <= prev) return { ok: false, at: token };
    prev = idx;
  }
  return { ok: true, at: "" };
}

function sameSet(a: string[], b: string[]): boolean {
  return a.length === b.length && [...a].sort().join(",") === [...b].sort().join(",");
}

// The student, open-status and item reads run together in one Promise.all
// (one DB round trip); the checks on their results keep the original order.
const PLACE_ORDER_SEQUENCE = [
  "getVerifiedBoarderSession(",
  "parseCartParams(",
  "Promise.all(",
  "getOrderingStudent(",
  "assertCanteenOpen(",
  "loadCartItems(",
  "isActive",
  "!open.ok",
  "!cart.ok",
  "CART_EMPTY_MESSAGE",
  "priceCart(",
  "parseCheckoutForm(",
  "parseExpectedTotal(",
  "PRICES_CHANGED_MESSAGE",
  "insertOrderWithItems(",
  "redirect(",
];

// ─────────────────────────────────────────────────────────────────────────────
console.log("\n=== 1. Directive & exports ===");
assert(/^\s*["']use server["'];?/.test(actionsSrc), `${ACTIONS_PATH} starts with the "use server" directive`);
const actionBodies = exportedBodies(actionsSrc);
const actionNames = [...actionBodies.keys()];
assert(
  sameSet(actionNames, ["placeOrderAction", "cancelOrderAction"]),
  `${ACTIONS_PATH} exports exactly placeOrderAction and cancelOrderAction (found: ${actionNames.join(", ")})`
);
assert(
  !/export\s+(const|let|var|function|class)\b/.test(actionsSrc),
  `${ACTIONS_PATH} has no non-async-function exports`
);
assert(!USE_SERVER_DIRECTIVE.test(dbSrc), `${DB_PATH} has no "use server" directive`);
assert(!USE_SERVER_DIRECTIVE.test(rulesSrc), `${RULES_PATH} has no "use server" directive`);

// ─────────────────────────────────────────────────────────────────────────────
console.log("\n=== 2. Guards ===");
const unguarded = unguardedExports(actionsSrc);
assert(
  unguarded.length === 0,
  `every order action calls ${GUARD_CALL} before its first data write (unguarded: ${unguarded.join(", ") || "none"})`
);
for (const [name, body] of actionBodies) {
  assert(body.includes(GUARD_CALL), `${name} calls ${GUARD_CALL}`);
}
assert(!actionsSrc.includes("getBoarderSession("), `${ACTIONS_PATH} never calls the role-less getBoarderSession`);
assert(
  guardSrc.includes('role !== "boarder"') || guardSrc.includes('role === "boarder"'),
  `${GUARD_PATH} checks the boarder role`
);
assert(guardSrc.includes("getBoarderSession("), `${GUARD_PATH} builds on getBoarderSession`);

// ─────────────────────────────────────────────────────────────────────────────
console.log("\n=== 3. placeOrderAction check order ===");
const placeBody = actionBodies.get("placeOrderAction") ?? "";
const order = inStrictOrder(placeBody, PLACE_ORDER_SEQUENCE);
assert(
  order.ok,
  `placeOrderAction checks session → parallel reads → active → open → cart → items → phone/note → expectedTotal → insert → redirect${order.ok ? "" : ` (broken at ${order.at})`}`
);
assert(placeBody.includes("revalidatePath("), "placeOrderAction revalidates paths");
assert(
  !/formData\.get\((?!ORDER_FIELDS\.expectedTotal)[^)]*(price|total|name)/i.test(placeBody),
  "placeOrderAction reads no price/name/total from formData other than expectedTotal"
);
assert(placeBody.includes("student.blockRoom"), "snapshots use the fresh roster row (student.blockRoom)");
assert(!placeBody.includes("session.blockRoom") && !placeBody.includes("session.name"), "snapshots never use session.blockRoom/name");
const REFUSED_INSERT_SEQUENCE = [
  "insertOrderWithItems(",
  "=== null",
  "assertCanteenOpen(",
  "ORDER_ITEMS_CHANGED_MESSAGE",
];
/** From the insert call onward: a null result re-checks open before reporting changed items. */
function refusedInsertOrder(body: string) {
  const at = body.indexOf("insertOrderWithItems(");
  return inStrictOrder(at === -1 ? "" : body.slice(at), REFUSED_INSERT_SEQUENCE);
}
const refused = refusedInsertOrder(placeBody);
assert(
  refused.ok,
  `placeOrderAction: insert → === null → assertCanteenOpen() → ORDER_ITEMS_CHANGED_MESSAGE${refused.ok ? "" : ` (broken at ${refused.at})`}`
);
const cancelBody = actionBodies.get("cancelOrderAction") ?? "";
assert(
  inStrictOrder(cancelBody, ["getVerifiedBoarderSession(", "parseOrderId(", "cancelStudentOrder(", "redirect(`"]).ok,
  "cancelOrderAction: guard → parseOrderId → cancelStudentOrder → redirect"
);

// ─────────────────────────────────────────────────────────────────────────────
console.log("\n=== 4. Data layer source ===");
assert(!dbSrc.includes(".transaction("), `${DB_PATH} uses no transactions`);
assert(!dbSrc.includes(".delete("), `${DB_PATH} never deletes rows`);
assert(!dbSrc.includes("sql.raw"), `${DB_PATH} never uses sql.raw`);
assert(/db\.execute\s*(<[^>]*>)?\s*\(/.test(dbSrc),`${DB_PATH} runs the CTE via db.execute`);

// ─────────────────────────────────────────────────────────────────────────────
console.log("\n=== 5. CTE shape (bound parameters only) ===");
const dialect = new PgDialect();
const INJECTION = `O'Brien"); DROP TABLE students; --`;
const twoLineInput: NewOrderInput = {
  studentId: 4321,
  rollNumber: "RN-XYZ",
  nameSnapshot: INJECTION,
  blockRoomSnapshot: "Q-88",
  phone: "9876543210",
  deliveryNote: "ring bell",
  totalAmount: 655,
  lines: [
    { menuItemId: 9001, portion: "half", quantity: 1, name: INJECTION, unitPrice: 137, lineTotal: 137 },
    { menuItemId: 9002, portion: "full", quantity: 2, name: "Masala Dosa", unitPrice: 259, lineTotal: 518 },
  ],
};
const q = dialect.sqlToQuery(buildInsertOrderSql(twoLineInput));
assert(/^\s*WITH o AS \(\s*INSERT INTO "canteen_orders"/.test(q.sql), 'statement starts with WITH o AS ( INSERT INTO "canteen_orders"');
for (const fragment of [
  'RETURNING "id"',
  'INSERT INTO "canteen_order_items"',
  '"portion"',
  "FROM o, (VALUES",
  'RETURNING "order_id"',
  "SELECT",
  '"canteen_settings"',
  '"is_open" = true',
  '"in_stock" = true',
  '"is_hidden" = false',
  "count(*)",
]) {
  assert(q.sql.includes(fragment), `CTE contains ${fragment}`);
}
assert(
  !/"total_amount"\)\s*VALUES\s*\(/.test(q.sql),
  'the order row is inserted by a guarded SELECT, not VALUES ( after the column list'
);
assert(!q.sql.includes(";"), "the CTE is a single statement (no ;)");

type Query = { sql: string; params: unknown[] };
/** Param bound to the canteen settings id (`s."id" = $n`). */
function settingsIdParam(query: Query): unknown {
  const m = query.sql.match(/s\."id" = \$(\d+)::integer/);
  return m ? query.params[Number(m[1]) - 1] : undefined;
}
/** Params bound in the in-stock check's `m."id" IN (…)` list. */
function guardIdParams(query: Query): unknown[] {
  const m = query.sql.match(/m\."id" IN \(([^)]*)\)/);
  if (!m) return [];
  return [...m[1].matchAll(/\$(\d+)/g)].map((p) => query.params[Number(p[1]) - 1]);
}
/** Param the in-stock count is compared with (`count(*) … ) = $n`). */
function guardCountParam(query: Query): unknown {
  const m = query.sql.match(/count\(\*\)[^]*?"is_hidden" = false\) = \$(\d+)::integer/);
  return m ? query.params[Number(m[1]) - 1] : undefined;
}

assert(q.params.length === 8 + 1 + 2 + 1 + 5 * 2, `2-line order (distinct ids) binds 22 params (got ${q.params.length})`);
const placeholders = [...q.sql.matchAll(/\$(\d+)/g)].map((m) => Number(m[1]));
assert(
  placeholders.length > 0 && Math.max(...placeholders) === q.params.length,
  `highest $n placeholder equals params.length (max $${Math.max(...placeholders)})`
);
assert(settingsIdParam(q) === 1, `the settings id 1 is bound (got ${JSON.stringify(settingsIdParam(q))})`);
assert(
  JSON.stringify(guardIdParams(q)) === JSON.stringify([9001, 9002]),
  `in-stock IN params are the sorted distinct ids [9001,9002] (got ${JSON.stringify(guardIdParams(q))})`
);
assert(guardCountParam(q) === 2, `the in-stock count is compared with k = 2 (got ${JSON.stringify(guardCountParam(q))})`);
for (const value of [INJECTION, "placed", "half", 655, 137, 259, 9001, 9002]) {
  assert(q.params.includes(value), `params include ${JSON.stringify(value)}`);
}
for (const text of ["O'Brien", "DROP TABLE", "'placed'", "'half'", "137", "259", "655", "4321", "9001", "9002"]) {
  assert(!q.sql.includes(text), `SQL text does not contain ${JSON.stringify(text)}`);
}
const oneLine = dialect.sqlToQuery(
  buildInsertOrderSql({ ...twoLineInput, lines: twoLineInput.lines.slice(0, 1) })
);
assert(oneLine.params.length === 8 + 1 + 1 + 1 + 5, `1-line order binds 16 params (got ${oneLine.params.length})`);
assert(
  JSON.stringify(guardIdParams(oneLine)) === "[9001]" && guardCountParam(oneLine) === 1,
  `1-line order: IN params [9001], count 1 (got ${JSON.stringify(guardIdParams(oneLine))}, ${JSON.stringify(guardCountParam(oneLine))})`
);
// Same item as full + half (one distinct id).
const sameIdInput: NewOrderInput = {
  ...twoLineInput,
  lines: [
    { menuItemId: 9001, portion: "full", quantity: 1, name: "Poha", unitPrice: 40, lineTotal: 40 },
    { menuItemId: 9001, portion: "half", quantity: 2, name: "Poha", unitPrice: 25, lineTotal: 50 },
  ],
};
const sameId = dialect.sqlToQuery(buildInsertOrderSql(sameIdInput));
assert(sameId.params.length === 8 + 1 + 1 + 1 + 5 * 2, `2 lines with the same id bind 21 params (got ${sameId.params.length})`);
assert(
  JSON.stringify(guardIdParams(sameId)) === "[9001]" && guardCountParam(sameId) === 1,
  `same id twice: IN params [9001] (distinct), count 1 (got ${JSON.stringify(guardIdParams(sameId))}, ${JSON.stringify(guardCountParam(sameId))})`
);
const unsorted = dialect.sqlToQuery(
  buildInsertOrderSql({ ...twoLineInput, lines: [twoLineInput.lines[1], twoLineInput.lines[0], twoLineInput.lines[1]] })
);
assert(
  JSON.stringify(guardIdParams(unsorted)) === "[9001,9002]" && guardCountParam(unsorted) === 2,
  `unsorted duplicate ids: IN params sorted + distinct [9001,9002], count 2 (got ${JSON.stringify(guardIdParams(unsorted))})`
);
for (const built of [oneLine, sameId, unsorted]) {
  const ph = [...built.sql.matchAll(/\$(\d+)/g)].map((m) => Number(m[1]));
  assert(Math.max(...ph) === built.params.length, `highest $n equals params.length (${built.params.length})`);
}
let threw = false;
try {
  buildInsertOrderSql({ ...twoLineInput, lines: [] });
} catch {
  threw = true;
}
assert(threw, "an order with no lines throws");

// ─────────────────────────────────────────────────────────────────────────────
console.log("\n=== 6. Cancel query ===");
const c = buildCancelOrderQuery(7, 42, new Date()).toSQL();
const cSql = c.sql.toLowerCase();
assert(cSql.startsWith('update "canteen_orders" set'), 'cancel is an UPDATE on "canteen_orders"');
const wherePart = cSql.slice(cSql.indexOf(" where "));
assert(cSql.includes(" where "), "cancel has a WHERE clause");
assert(/("canteen_orders"\.)?"id" = \$\d+/.test(wherePart), "WHERE binds the order id");
assert(/("canteen_orders"\.)?"student_id" = \$\d+/.test(wherePart), "WHERE binds the student id");
assert(
  /("canteen_orders"\.)?"status" in \(\$\d+\)/.test(wherePart),
  "WHERE binds the derived from-states as status in ($n)"
);
assert(cSql.includes("returning"), "cancel uses RETURNING");
for (const value of [42, 7, "placed", "cancelled"]) {
  assert(c.params.includes(value), `cancel params include ${JSON.stringify(value)}`);
}

// ─────────────────────────────────────────────────────────────────────────────
console.log("\n=== 7. Checker negative sanity ===");
assert(
  sameSet(unguardedExports("export async function x(){ await insertOrderWithItems(i); }"), ["x"]),
  "an inline unguarded action is reported as unguarded"
);
assert(
  sameSet(
    unguardedExports(
      "export async function y(){ await cancelStudentOrder(1, 2); await getVerifiedBoarderSession(); }"
    ),
    ["y"]
  ),
  "a guard called after the write is reported as unguarded"
);
const reorderedSample = `
  const session = await getVerifiedBoarderSession();
  if (!student.isActive) return;
  const cart = parseCartParams(formData);
  const items = await loadCartItems(ids);
  const priced = priceCart(cart, items);
  const checkout = parseCheckoutForm(formData);
  const expected = parseExpectedTotal(x);
  if (bad) return { error: PRICES_CHANGED_MESSAGE };
  const id = await insertOrderWithItems(input);
  const open = await assertCanteenOpen();
  redirect("/x");
`;
assert(!inStrictOrder(reorderedSample, PLACE_ORDER_SEQUENCE).ok, "assertCanteenOpen after the insert fails the order check");
const noRecheckSample = `
  const open = await assertCanteenOpen();
  orderId = await insertOrderWithItems(input);
  if (orderId === null) {
    return { error: ORDER_ITEMS_CHANGED_MESSAGE, pricesChanged: true };
  }
  redirect("/x");
`;
assert(
  !refusedInsertOrder(noRecheckSample).ok,
  "a null branch that reports ORDER_ITEMS_CHANGED_MESSAGE without re-calling assertCanteenOpen( fails the check"
);
assert(
  USE_SERVER_DIRECTIVE.test('// note\n"use server";\n') &&
    !USE_SERVER_DIRECTIVE.test('// this file is not "use server"\n'),
  "the directive matcher ignores mentions inside comments"
);

console.log(`\n=== RESULTS: ${passed} passed, ${failed} failed ===`);
if (failed > 0) process.exit(1);
