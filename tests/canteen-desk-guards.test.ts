/**
 * Canteen Desk Action Guard & Query Shape Test Suite (Plan 4.3, NFR-08).
 * Reads the staff action and desk data-layer source files and enforces the
 * guard wiring (active canteen staff before any write), the conditional
 * transition WHERE clauses (from-states derived from canTransition), the
 * queue/history query shapes and that the student cancel stays in sync with
 * the shared rules.
 * No database: queries are only built (`.toSQL()`), never run.
 * Run: npx tsx tests/canteen-desk-guards.test.ts
 */
import { readFileSync } from "fs";
import path from "path";
import {
  ACTIVE_ORDERS_LIMIT,
  buildActiveOrdersQuery,
  buildHistoryPageQuery,
  buildStaffTransitionQuery,
} from "../src/lib/canteen-desk-db";
import { allowedFromStates, STAFF_TARGETS } from "../src/lib/canteen-desk";
import { buildCancelOrderQuery } from "../src/lib/canteen-orders-db";
import {
  CANTEEN_ORDER_STATUSES,
  canTransition,
  type OrderActor,
} from "../src/lib/canteen-orders-shared";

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

const ACTIONS_PATH = "src/actions/canteen-desk.ts";
const STUDENT_ACTIONS_PATH = "src/actions/canteen-orders.ts";
const DB_PATH = "src/lib/canteen-desk-db.ts";
const RULES_PATH = "src/lib/canteen-desk.ts";
const GUARD_PATH = "src/lib/canteen-guard.ts";
const STUDENT_DB_PATH = "src/lib/canteen-orders-db.ts";

const actionsSrc = read(ACTIONS_PATH);
const studentActionsSrc = read(STUDENT_ACTIONS_PATH);
const dbSrc = read(DB_PATH);
const rulesSrc = read(RULES_PATH);
const guardSrc = read(GUARD_PATH);
const studentDbSrc = read(STUDENT_DB_PATH);

const USE_SERVER_DIRECTIVE = /^\s*["']use server["']/m;
const GUARD_SEQUENCE = ["getActiveCanteenStaff()", "parseOrderId(", "applyStaffTransition(", "finishTransition("];
const REJECT_SEQUENCE = ["getActiveCanteenStaff()", "parseOrderId(", "parseRejectReason(", "applyStaffTransition("];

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

function sameList(a: unknown[], b: unknown[]): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

type Built = { sql: string; params: unknown[] };

/** The WHERE part of a statement (after " where ", case-insensitive); "" when absent. */
function wherePart(q: Built): string {
  const idx = q.sql.toLowerCase().indexOf(" where ");
  return idx === -1 ? "" : q.sql.slice(idx);
}

/** The part before " where " (the SET part of an UPDATE). */
function beforeWhere(q: Built): string {
  const idx = q.sql.toLowerCase().indexOf(" where ");
  return idx === -1 ? q.sql : q.sql.slice(0, idx);
}

/** Sorted values bound to the `"status" in (...)` clause of the WHERE part; [] when absent. */
function inParams(q: Built): unknown[] {
  const m = wherePart(q).match(/("canteen_orders"\.)?"status" in \(([^)]*)\)/i);
  if (!m) return [];
  const values = [...m[2].matchAll(/\$(\d+)/g)].map((p) => q.params[Number(p[1]) - 1]);
  return values.map(String).sort();
}

/** Param bound to `"id" = $n` in the WHERE part; undefined when absent. */
function idParam(q: Built): unknown {
  const m = wherePart(q).match(/("canteen_orders"\.)?"id" = \$(\d+)/i);
  return m ? q.params[Number(m[2]) - 1] : undefined;
}

function isoOf(v: unknown): string {
  if (v instanceof Date) return v.toISOString();
  return typeof v === "string" ? v : "";
}

/** Source of a named non-exported/exported function, up to the next top-level function. */
function functionSource(src: string, name: string): string {
  const start = src.search(new RegExp(`function ${name}\\b`));
  if (start === -1) return "";
  const rest = src.slice(start + 1);
  const next = rest.search(/\n(export )?(async )?function \w+/);
  return next === -1 ? src.slice(start) : src.slice(start, start + 1 + next);
}

// ─────────────────────────────────────────────────────────────────────────────
console.log("\n=== 1. Directive & exports ===");
assert(/^\s*["']use server["'];?/.test(actionsSrc), `${ACTIONS_PATH} starts with the "use server" directive`);
const actionBodies = exportedBodies(actionsSrc);
const actionNames = [...actionBodies.keys()];
assert(
  sameSet(actionNames, ["acceptOrderAction", "deliverOrderAction", "rejectOrderAction"]),
  `${ACTIONS_PATH} exports exactly accept/deliver/reject actions (found: ${actionNames.join(", ")})`
);
assert(
  !/export\s+(const|let|var|function|class)\b/.test(actionsSrc),
  `${ACTIONS_PATH} has no non-async-function exports`
);
assert(!USE_SERVER_DIRECTIVE.test(dbSrc), `${DB_PATH} has no "use server" directive`);
assert(!USE_SERVER_DIRECTIVE.test(rulesSrc), `${RULES_PATH} has no "use server" directive`);
assert(!USE_SERVER_DIRECTIVE.test(guardSrc), `${GUARD_PATH} has no "use server" directive`);
const studentActionNames = [...exportedBodies(studentActionsSrc).keys()];
assert(
  sameSet(studentActionNames, ["placeOrderAction", "cancelOrderAction"]),
  `${STUDENT_ACTIONS_PATH} still exports exactly placeOrderAction and cancelOrderAction (found: ${studentActionNames.join(", ")})`
);

// ─────────────────────────────────────────────────────────────────────────────
console.log("\n=== 2. Guards ===");
for (const [name, body] of actionBodies) {
  const order = inStrictOrder(body, GUARD_SEQUENCE);
  assert(
    order.ok,
    `${name}: getActiveCanteenStaff() → parseOrderId → applyStaffTransition → finishTransition${order.ok ? "" : ` (broken at ${order.at})`}`
  );
}
const acceptBody = actionBodies.get("acceptOrderAction") ?? "";
const deliverBody = actionBodies.get("deliverOrderAction") ?? "";
const rejectBody = actionBodies.get("rejectOrderAction") ?? "";
assert(
  acceptBody.includes('"accepted"') && !acceptBody.includes('"delivered"') && !acceptBody.includes('"rejected"'),
  'acceptOrderAction targets "accepted" only'
);
assert(
  deliverBody.includes('"delivered"') && !deliverBody.includes('"accepted"') && !deliverBody.includes('"rejected"'),
  'deliverOrderAction targets "delivered" only'
);
const rejectOrder = inStrictOrder(rejectBody, REJECT_SEQUENCE);
assert(
  rejectOrder.ok,
  `rejectOrderAction: guard → parseOrderId → parseRejectReason → applyStaffTransition${rejectOrder.ok ? "" : ` (broken at ${rejectOrder.at})`}`
);
assert(
  rejectBody.includes('"rejected"') && !rejectBody.includes('"accepted"') && !rejectBody.includes('"delivered"'),
  'rejectOrderAction targets "rejected" only'
);
assert(
  !/get(Canteen|Boarder|Admin|Smc)Session\(/.test(actionsSrc),
  `${ACTIONS_PATH} never calls the raw session getters`
);
assert(!/formData\.get\([^)]*(status|price|total)/i.test(actionsSrc), `${ACTIONS_PATH} reads no status/price/total from formData`);
const finishSrc = functionSource(actionsSrc, "finishTransition");
assert(finishSrc.length > 0, "finishTransition is defined");
assert(
  actionsSrc.indexOf("function finishTransition") < actionsSrc.indexOf("export async function"),
  "finishTransition is defined above the first exported action"
);
assert(finishSrc.includes("revalidatePath("), "finishTransition revalidates paths");
assert(finishSrc.includes("recordAuditLog("), "finishTransition records an audit log entry");
assert(finishSrc.includes("redirect("), "finishTransition redirects");
assert(!finishSrc.includes("applyStaffTransition("), "finishTransition never runs a transition itself");
assert(guardSrc.includes("getCanteenSession("), `${GUARD_PATH} builds on getCanteenSession`);
assert(guardSrc.includes("isActive"), `${GUARD_PATH} checks the account is active`);
assert(
  guardSrc.includes('role !== "canteen"') || guardSrc.includes('role === "canteen"'),
  `${GUARD_PATH} checks the canteen role`
);

// ─────────────────────────────────────────────────────────────────────────────
console.log("\n=== 3. Data layer source ===");
assert(!dbSrc.includes(".transaction("), `${DB_PATH} uses no transactions`);
assert(!dbSrc.includes(".delete("), `${DB_PATH} never deletes rows`);
assert(!dbSrc.includes("sql.raw"), `${DB_PATH} never uses sql.raw`);
assert(
  !dbSrc.includes('"placed", "accepted"') && !dbSrc.includes('"accepted", "placed"'),
  `${DB_PATH} hardcodes no from-state lists (derived from allowedFromStates)`
);
assert(dbSrc.includes('allowedFromStates(to, "canteen")'), `${DB_PATH} derives from-states via allowedFromStates(to, "canteen")`);

// ─────────────────────────────────────────────────────────────────────────────
console.log("\n=== 4. Transition shapes ===");
const now = new Date("2026-12-11T10:00:00.000Z");
const transitions = {
  accepted: buildStaffTransitionQuery(42, "accepted", now, null).toSQL(),
  delivered: buildStaffTransitionQuery(42, "delivered", now, null).toSQL(),
  rejected: buildStaffTransitionQuery(42, "rejected", now, "Out of stock").toSQL(),
  rejectedNull: buildStaffTransitionQuery(42, "rejected", now, null).toSQL(),
};
for (const [label, q] of Object.entries(transitions)) {
  const lower = q.sql.toLowerCase();
  assert(lower.startsWith('update "canteen_orders" set'), `${label}: is an UPDATE on "canteen_orders"`);
  assert(idParam(q) === 42, `${label}: WHERE binds "id" = $n with param 42`);
  assert(lower.includes("returning"), `${label}: uses RETURNING`);
}
const acc = transitions.accepted;
const accSet = beforeWhere(acc);
assert(sameList(inParams(acc), ["placed"]), `accepted: status IN params = ["placed"] (got ${JSON.stringify(inParams(acc))})`);
for (const col of ['"accepted_at" = $', '"updated_at" = $', '"status" = $']) {
  assert(accSet.includes(col), `accepted: SET contains ${col}`);
}
for (const col of ['"delivered_at"', '"rejected_at"', '"reject_reason"']) {
  assert(!accSet.includes(col), `accepted: SET does not touch ${col}`);
}
assert(acc.params.includes("accepted") && acc.params.includes(42), 'accepted: params include "accepted" and 42');

const del = transitions.delivered;
const delSet = beforeWhere(del);
assert(sameList(inParams(del), ["accepted"]), `delivered: status IN params = ["accepted"] (got ${JSON.stringify(inParams(del))})`);
assert(delSet.includes('"delivered_at" = $'), 'delivered: SET contains "delivered_at"');
assert(delSet.includes('"updated_at" = $'), 'delivered: SET contains "updated_at"');
assert(!delSet.includes('"accepted_at"') && !delSet.includes('"rejected_at"'), 'delivered: SET does not touch "accepted_at"/"rejected_at"');
assert(del.params.includes("delivered"), 'delivered: params include "delivered"');

const rej = transitions.rejected;
const rejSet = beforeWhere(rej);
assert(
  sameList(inParams(rej), ["accepted", "placed"]),
  `rejected: status IN params = ["accepted","placed"] (got ${JSON.stringify(inParams(rej))})`
);
assert(rejSet.includes('"rejected_at" = $') && rejSet.includes('"reject_reason" = $'), 'rejected: SET contains "rejected_at" and "reject_reason"');
assert(!rejSet.includes('"accepted_at"') && !rejSet.includes('"delivered_at"'), 'rejected: SET does not touch "accepted_at"/"delivered_at"');
assert(rej.params.includes("Out of stock") && rej.params.includes("rejected"), 'rejected: params include "Out of stock" and "rejected"');
assert(!rej.sql.includes("Out of stock"), "rejected: the reason is bound, not inlined");
assert(beforeWhere(transitions.rejectedNull).includes('"reject_reason"'), 'rejected with a null reason still sets "reject_reason"');

for (const bad of ["cancelled", "placed"]) {
  let threw = false;
  try {
    buildStaffTransitionQuery(1, bad as never, now, null);
  } catch {
    threw = true;
  }
  assert(threw, `a staff transition to "${bad}" throws`);
}

// ─────────────────────────────────────────────────────────────────────────────
console.log("\n=== 5. Read shapes ===");
const active = buildActiveOrdersQuery().toSQL();
const activeLower = active.sql.toLowerCase();
assert(
  sameList(inParams(active), ["accepted", "placed"]),
  `active queue: status IN params = ["accepted","placed"] (got ${JSON.stringify(inParams(active))})`
);
assert(activeLower.includes('"placed_at" asc'), "active queue: ordered by placed_at asc (oldest first)");
assert(activeLower.includes(" limit "), "active queue: has a limit");
{
  const lm = active.sql.match(/ limit \$(\d+)/i);
  const limitParam = lm ? active.params[Number(lm[1]) - 1] : undefined;
  assert(limitParam === ACTIVE_ORDERS_LIMIT + 1, `active queue: limit param is ACTIVE_ORDERS_LIMIT + 1 = 201 (got ${JSON.stringify(limitParam)})`);
  assert(limitParam !== 200, "active queue: 200 is not the limit param (one extra row is fetched)");
  assert(active.params.includes(201), "active queue: 201 is bound");
  assert(ACTIVE_ORDERS_LIMIT === 200, "ACTIVE_ORDERS_LIMIT is 200");
}
assert(dbSrc.includes("capActiveQueue("), "canteen-desk-db.ts calls capActiveQueue(");
assert(dbSrc.includes("ACTIVE_ORDERS_LIMIT + 1"), "canteen-desk-db.ts fetches ACTIVE_ORDERS_LIMIT + 1 rows");
{
  const listSrc = functionSource(dbSrc, "listActiveOrders");
  assert(
    /attachStaffItems\(\s*shown\s*\)/.test(listSrc) && !/attachStaffItems\(\s*rows\s*\)/.test(listSrc),
    "listActiveOrders attaches items only for the shown (capped) rows"
  );
  assert(/truncated/.test(listSrc), "listActiveOrders reports truncated");
}

const histAll = buildHistoryPageQuery({ status: "all", date: null, page: 1 }, 0).toSQL();
const histAllLower = histAll.sql.toLowerCase();
assert(
  sameList(inParams(histAll), ["cancelled", "delivered", "rejected"]),
  `history (all): status IN params = ["cancelled","delivered","rejected"] (got ${JSON.stringify(inParams(histAll))})`
);
assert(histAllLower.includes("coalesce(") && histAllLower.includes("desc"), "history: ordered by coalesce(...) desc");
assert(histAll.params.includes(25), "history: page size 25 is bound");

const histRej = buildHistoryPageQuery({ status: "rejected", date: "2026-12-11", page: 2 }, 25).toSQL();
assert(histRej.sql.includes('"rejected_at" >= $') && histRej.sql.includes('"rejected_at" <= $'), 'history (rejected, date): rejected_at range bound');
assert(!histRej.sql.includes('"delivered_at" >='), "history (rejected, date): no delivered_at range");
assert(histRej.params.includes("rejected"), 'history (rejected, date): params include "rejected"');
assert(
  histRej.params.some((p) => isoOf(p).startsWith("2026-12-10T18:30:00.000")),
  `history (rejected, date): IST day start 2026-12-10T18:30:00.000Z is bound (params: ${JSON.stringify(histRej.params)})`
);
assert(!histRej.sql.includes("2026") && !histRej.sql.includes("rejected'"), "history (rejected, date): values are bound, not inlined");

// ─────────────────────────────────────────────────────────────────────────────
console.log("\n=== 6. Student cancel stays in sync ===");
assert(
  sameList(allowedFromStates("cancelled", "student"), ["placed"]),
  'allowedFromStates("cancelled", "student") is ["placed"]'
);
const cancelSrc = functionSource(studentDbSrc, "buildCancelOrderQuery");
assert(cancelSrc.length > 0, `buildCancelOrderQuery is defined in ${STUDENT_DB_PATH}`);
assert(
  cancelSrc.includes('allowedFromStates("cancelled", "student")'),
  `buildCancelOrderQuery derives its from-states via allowedFromStates("cancelled", "student")`
);
assert(!cancelSrc.includes('"placed"'), 'buildCancelOrderQuery hardcodes no "placed" literal');
const builtCancel = buildCancelOrderQuery(3, 9, now).toSQL();
assert(
  sameList(inParams(builtCancel), allowedFromStates("cancelled", "student")),
  `built cancel: status IN params equal allowedFromStates("cancelled","student") (got ${JSON.stringify(inParams(builtCancel))})`
);
assert(idParam(builtCancel) === 9, 'built cancel: WHERE binds "id" = $n with the order id 9');
const studentIdMatch = wherePart(builtCancel).match(/("canteen_orders"\.)?"student_id" = \$(\d+)/i);
assert(
  !!studentIdMatch && builtCancel.params[Number(studentIdMatch[2]) - 1] === 3,
  'built cancel: WHERE binds "student_id" = $n with the student id 3'
);

// ─────────────────────────────────────────────────────────────────────────────
console.log("\n=== 7. Checker negative sanity ===");
const unguardedSample = 'export async function x(fd){ const r = await applyStaffTransition(1,"accepted",null); await getActiveCanteenStaff(); }';
const sampleBody = exportedBodies(unguardedSample).get("x") ?? "";
assert(!inStrictOrder(sampleBody, GUARD_SEQUENCE).ok, "a guard called after the update fails the guard-order check");
const rejectSample = `
  const staff = await getActiveCanteenStaff();
  const orderId = parseOrderId(x);
  const result = await applyStaffTransition(orderId, "rejected", null);
  const reason = parseRejectReason(y);
`;
assert(!inStrictOrder(rejectSample, REJECT_SEQUENCE).ok, "parseRejectReason after applyStaffTransition fails the reject-order check");
assert(
  inParams({ sql: 'update "canteen_orders" set "status" = $1 where "id" = $2', params: ["accepted", 1] }).length === 0,
  "inParams finds nothing when there is no status IN clause"
);
assert(
  USE_SERVER_DIRECTIVE.test('// note\n"use server";\n') &&
    !USE_SERVER_DIRECTIVE.test('// this file is not "use server"\n'),
  "the directive matcher ignores mentions inside comments"
);

// ─────────────────────────────────────────────────────────────────────────────
console.log("\n=== 8. Transition matrix ===");
type Triple = readonly [from: string, to: string, actor: OrderActor];
/** Typed here on purpose (NOT read from src): the only allowed transitions. */
const EXPECTED: readonly Triple[] = [
  ["placed", "accepted", "canteen"],
  ["accepted", "delivered", "canteen"],
  ["placed", "rejected", "canteen"],
  ["accepted", "rejected", "canteen"],
  ["placed", "cancelled", "student"],
];
const ACTORS: readonly OrderActor[] = ["student", "canteen"];
const STATUSES: readonly string[] = CANTEEN_ORDER_STATUSES;

function inTable(table: readonly Triple[], from: string, to: string, actor: string): boolean {
  return table.some(([f, t, a]) => f === from && t === to && a === actor);
}

/** Number of (from, to, actor) combos where canTransition disagrees with `table`. */
function matrixMismatches(table: readonly Triple[]): string[] {
  const bad: string[] = [];
  for (const from of STATUSES) {
    for (const to of STATUSES) {
      for (const actor of ACTORS) {
        if (canTransition(from, to, actor) !== inTable(table, from, to, actor)) {
          bad.push(`${from}>${to}/${actor}`);
        }
      }
    }
  }
  return bad;
}

let combos = 0;
for (const from of STATUSES) {
  for (const to of STATUSES) {
    for (const actor of ACTORS) {
      combos++;
      const want = inTable(EXPECTED, from, to, actor);
      assert(
        canTransition(from, to, actor) === want,
        `canTransition(${from}, ${to}, ${actor}) is ${want}`
      );
    }
  }
}
assert(combos === 50, `the matrix covers 5 × 5 × 2 = 50 combos (got ${combos})`);
assert(matrixMismatches(EXPECTED).length === 0, "canTransition agrees with EXPECTED on every combo");

const UNKNOWN_STATUSES = ["", "PLACED", "placed ", "__proto__", "toString"];
for (const bad of UNKNOWN_STATUSES) {
  let anyTrue = false;
  for (const other of STATUSES) {
    for (const actor of ACTORS) {
      if (canTransition(bad, other, actor) || canTransition(other, bad, actor)) anyTrue = true;
    }
  }
  assert(!anyTrue, `canTransition is false for the unknown status ${JSON.stringify(bad)} (as from and as to)`);
}
let unknownActorTrue = false;
for (const [from, to] of EXPECTED) {
  for (const actor of ["admin", "", "Canteen", "__proto__"]) {
    if (canTransition(from, to, actor as OrderActor)) unknownActorTrue = true;
  }
}
assert(!unknownActorTrue, "canTransition is false for an unknown actor on every allowed edge");

// allowedFromStates ⇔ EXPECTED
for (const to of STATUSES) {
  for (const actor of ACTORS) {
    const want = STATUSES.filter((from) => inTable(EXPECTED, from, to, actor));
    const got = allowedFromStates(to, actor);
    assert(
      sameList(got, want),
      `allowedFromStates(${to}, ${actor}) = ${JSON.stringify(want)} (got ${JSON.stringify(got)})`
    );
  }
}

// SQL ⇔ derived: the exact values each conditional UPDATE binds in status IN (…)
const builtUpdates: { label: string; q: Built; from: string[] }[] = [
  ...STAFF_TARGETS.map((to) => ({
    label: `staff ${to}`,
    q: buildStaffTransitionQuery(9, to, now, null).toSQL(),
    from: allowedFromStates(to, "canteen"),
  })),
  {
    label: "student cancel",
    q: buildCancelOrderQuery(3, 9, now).toSQL(),
    from: allowedFromStates("cancelled", "student"),
  },
];
for (const { label, q: built, from } of builtUpdates) {
  const bound = inParams(built);
  assert(
    from.length > 0 && sameList(bound, [...from].sort()),
    `${label}: status IN params = ${JSON.stringify([...from].sort())} (got ${JSON.stringify(bound)})`
  );
  for (const status of STATUSES.filter((s) => !from.includes(s))) {
    assert(!bound.includes(status), `${label}: "${status}" is not bound in status IN (…)`);
  }
}

// Race model: two actions racing on one order, each a conditional UPDATE.
function applies(current: string, to: string, actor: OrderActor): boolean {
  return (allowedFromStates(to, actor) as string[]).includes(current);
}
const RACE_ACTIONS = {
  cancel: ["cancelled", "student"],
  accept: ["accepted", "canteen"],
  deliver: ["delivered", "canteen"],
  reject: ["rejected", "canteen"],
} as const satisfies Record<string, readonly [string, OrderActor]>;
type RaceName = keyof typeof RACE_ACTIONS;
const RACE_NAMES = Object.keys(RACE_ACTIONS) as RaceName[];
const TERMINAL = ["delivered", "rejected", "cancelled"];

function reachable(start: string): Set<string> {
  const seen = new Set([start]);
  const queue = [start];
  while (queue.length) {
    const cur = queue.shift()!;
    for (const [f, t] of EXPECTED) {
      if (f === cur && !seen.has(t)) {
        seen.add(t);
        queue.push(t);
      }
    }
  }
  return seen;
}

/** Applies A then B (each only if its conditional UPDATE would match). */
function race(start: string, a: RaceName, b: RaceName) {
  let status = start;
  const applied: boolean[] = [];
  let terminalLeak = false;
  for (const name of [a, b]) {
    const [to, actor] = RACE_ACTIONS[name];
    const ok = applies(status, to, actor);
    applied.push(ok);
    if (ok) status = to;
    if (TERMINAL.includes(status) && RACE_NAMES.some((n) => applies(status, RACE_ACTIONS[n][0], RACE_ACTIONS[n][1]))) {
      terminalLeak = true;
    }
  }
  return { final: status, applied, terminalLeak };
}

let racePairs = 0;
for (const start of ["placed", "accepted"]) {
  for (const a of RACE_NAMES) {
    for (const b of RACE_NAMES) {
      racePairs++;
      const r = race(start, a, b);
      assert(
        reachable(start).has(r.final) && !r.terminalLeak,
        `race from ${start}: ${a}→${b} ends "${r.final}" (reachable via EXPECTED, no action applies after a terminal state)`
      );
    }
  }
}
assert(racePairs === 32, `race model covers 2 starts × 4 × 4 ordered pairs (got ${racePairs})`);

function expectRace(start: string, a: RaceName, b: RaceName, final: string, applied: boolean[], label: string) {
  const r = race(start, a, b);
  assert(
    r.final === final && sameList(r.applied, applied),
    `from ${start}: ${label} (final "${r.final}", applied ${JSON.stringify(r.applied)})`
  );
}
expectRace("placed", "cancel", "accept", "cancelled", [true, false], 'cancel→accept ends "cancelled" (accept refused)');
expectRace("placed", "accept", "cancel", "accepted", [true, false], 'accept→cancel ends "accepted" (cancel refused)');
expectRace("placed", "accept", "accept", "accepted", [true, false], "accept→accept refuses the second accept");
expectRace("placed", "reject", "accept", "rejected", [true, false], 'reject→accept ends "rejected" (accept refused)');
expectRace("accepted", "deliver", "reject", "delivered", [true, false], 'deliver→reject ends "delivered" (reject refused)');
expectRace("accepted", "reject", "deliver", "rejected", [true, false], 'reject→deliver ends "rejected" (deliver refused)');
assert(!applies("accepted", "cancelled", "student"), "from accepted: the student cancel is refused");

// Negative sanity: the matrix comparison can fail.
const BAD_EXPECTED: readonly Triple[] = [...EXPECTED, ["delivered", "placed", "canteen"]];
const badMismatches = matrixMismatches(BAD_EXPECTED);
assert(
  sameList(badMismatches, ["delivered>placed/canteen"]),
  `an EXPECTED with an extra edge (delivered>placed/canteen) disagrees with canTransition (mismatches: ${JSON.stringify(badMismatches)})`
);

console.log(`\n=== RESULTS: ${passed} passed, ${failed} failed ===`);
if (failed > 0) process.exit(1);
