/**
 * Canteen Menu Action Guard Coverage Test Suite (Plan 2.2, NFR-08).
 * Reads the action and core source files and enforces the guard wiring so a
 * future unguarded menu action fails CI. No database.
 * Run: npx tsx tests/canteen-menu-guards.test.ts
 */
import { readFileSync } from "fs";
import path from "path";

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

const ADMIN_ACTIONS_PATH = "src/actions/admin-menu.ts";
const STAFF_ACTIONS_PATH = "src/actions/canteen-menu.ts";
const SERVICE_PATH = "src/lib/canteen-menu-service.ts";
const DB_PATH = "src/lib/canteen-menu-db.ts";

const adminSrc = read(ADMIN_ACTIONS_PATH);
const staffSrc = read(STAFF_ACTIONS_PATH);
const serviceSrc = read(SERVICE_PATH);
const dbSrc = read(DB_PATH);

const EXPECTED_ADMIN = [
  "adminCreateMenuItemAction",
  "adminUpdateMenuItemAction",
  "adminSetMenuItemStockAction",
  "adminSetMenuItemHiddenAction",
  "adminSetCanteenOpenAction",
];
const EXPECTED_STAFF = [
  "createMenuItemAction",
  "updateMenuItemAction",
  "setMenuItemStockAction",
  "setMenuItemHiddenAction",
  "setCanteenOpenAction",
];

const USE_SERVER_DIRECTIVE = /^\s*["']use server["']/m;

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

/** Names of exported bodies where `guardCall` is missing or not before the first `Core(`. */
function unguardedExports(src: string, guardCall: string): string[] {
  const bad: string[] = [];
  for (const [name, body] of exportedBodies(src)) {
    const guardIdx = body.indexOf(guardCall);
    const coreIdx = body.indexOf("Core(");
    if (guardIdx === -1 || coreIdx === -1 || guardIdx > coreIdx) bad.push(name);
  }
  return bad;
}

function sameSet(a: string[], b: string[]): boolean {
  return a.length === b.length && [...a].sort().join(",") === [...b].sort().join(",");
}

console.log("\n=== 1. \"use server\" directive ===");
for (const [rel, src] of [
  [ADMIN_ACTIONS_PATH, adminSrc],
  [STAFF_ACTIONS_PATH, staffSrc],
] as const) {
  assert(/^\s*["']use server["'];?/.test(src), `${rel} starts with the "use server" directive`);
}

console.log("\n=== 2. Exact exported action sets ===");
const adminNames = [...exportedBodies(adminSrc).keys()];
const staffNames = [...exportedBodies(staffSrc).keys()];
assert(
  sameSet(adminNames, EXPECTED_ADMIN),
  `${ADMIN_ACTIONS_PATH} exports exactly the five admin actions (found: ${adminNames.join(", ")})`
);
assert(
  sameSet(staffNames, EXPECTED_STAFF),
  `${STAFF_ACTIONS_PATH} exports exactly the five staff actions (found: ${staffNames.join(", ")})`
);
assert(!/export\s+(const|let|var|function|class)\b/.test(adminSrc), `${ADMIN_ACTIONS_PATH} has no non-async-function exports`);
assert(!/export\s+(const|let|var|function|class)\b/.test(staffSrc), `${STAFF_ACTIONS_PATH} has no non-async-function exports`);

console.log("\n=== 3. Admin actions guarded by getVerifiedAdminSession ===");
const adminUnguarded = unguardedExports(adminSrc, "getVerifiedAdminSession()");
assert(
  adminUnguarded.length === 0,
  `every admin action calls getVerifiedAdminSession() before its core (unguarded: ${adminUnguarded.join(", ") || "none"})`
);
assert(!adminSrc.includes("getAdminSession("), `${ADMIN_ACTIONS_PATH} never calls the role-less getAdminSession`);

console.log("\n=== 4. Staff actions guarded by requireActiveCanteenStaff ===");
const staffUnguarded = unguardedExports(staffSrc, "requireActiveCanteenStaff()");
assert(
  staffUnguarded.length === 0,
  `every staff action calls requireActiveCanteenStaff() before its core (unguarded: ${staffUnguarded.join(", ") || "none"})`
);
const guardDef = staffSrc.match(
  /async function requireActiveCanteenStaff\([\s\S]*?(?=export async function|$)/
)?.[0];
assert(!!guardDef, "requireActiveCanteenStaff is defined in the staff action file");
assert(!!guardDef?.includes("getCanteenSession("), "requireActiveCanteenStaff uses the role-checked getCanteenSession");
assert(!!guardDef?.includes("isActive"), "requireActiveCanteenStaff checks the account is still active");
assert(
  !/export\s+(async\s+)?function\s+requireActiveCanteenStaff/.test(staffSrc),
  "requireActiveCanteenStaff is not exported"
);

console.log("\n=== 5. Core and data modules are not server-action modules ===");
assert(!USE_SERVER_DIRECTIVE.test(serviceSrc), `${SERVICE_PATH} has no "use server" directive`);
assert(!USE_SERVER_DIRECTIVE.test(dbSrc), `${DB_PATH} has no "use server" directive`);

console.log("\n=== 6. Soft-hide only and upsert on settings row ===");
assert(!serviceSrc.includes(".delete("), `${SERVICE_PATH} never deletes rows`);
assert(!dbSrc.includes(".delete("), `${DB_PATH} never deletes rows`);
assert(dbSrc.includes("onConflictDoUpdate"), `${DB_PATH} upserts the canteen settings row`);

console.log("\n=== 7. Checker negative sanity ===");
const unguardedSample = "export async function x() { return xCore(a, f); }";
assert(
  sameSet(unguardedExports(unguardedSample, "getVerifiedAdminSession()"), ["x"]),
  "an inline unguarded admin action is reported as unguarded"
);
assert(
  sameSet(unguardedExports(unguardedSample, "requireActiveCanteenStaff()"), ["x"]),
  "an inline unguarded staff action is reported as unguarded"
);
const lateGuardSample =
  "export async function y() { const r = yCore(a, f); await getVerifiedAdminSession(); return r; }";
assert(
  sameSet(unguardedExports(lateGuardSample, "getVerifiedAdminSession()"), ["y"]),
  "a guard called after the core is reported as unguarded"
);
assert(
  USE_SERVER_DIRECTIVE.test('// note\n"use server";\n') &&
    !USE_SERVER_DIRECTIVE.test('// this file is not "use server"\n'),
  "the directive matcher ignores mentions inside comments"
);

console.log(`\n=== RESULTS: ${passed} passed, ${failed} failed ===`);
if (failed > 0) process.exit(1);
