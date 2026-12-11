/**
 * Canteen Menu Rules, Canteen Status Rules & Admin Role Guard Test Suite (Plan 2.1).
 * Exercises the REAL helpers in src/lib/canteen-menu.ts (+ shared module) and
 * src/lib/admin-guard.ts — no database.
 * Run: npx tsx tests/canteen-menu.test.ts
 */
import { readFileSync } from "fs";
import path from "path";
import {
  parseMenuItemInput,
  parseMenuItemForm,
  parseMenuItemId,
  parseBooleanField,
  resolveCanteenOpen,
  canteenOrderingError,
  groupMenuByCategory,
  menuNameKey,
  menuActor,
  formatInr,
  formatMenuPrice,
  MENU_FIELDS,
  MENU_AUDIT_ACTIONS,
  CANTEEN_CLOSED_MESSAGE,
} from "../src/lib/canteen-menu";
import { getVerifiedAdminSession, requireAdminRole } from "../src/lib/admin-guard";
import {
  signToken,
  getAdminSession,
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

const RANGE_ERROR = "Price must be between ₹1 and ₹10000.";
const WHOLE_ERROR = "Price must be a whole number of rupees.";

async function runTests() {
  // ── 1. Valid input ─────────────────────────────────────────────────────────
  console.log("\n1. Valid menu item input");
  const valid = parseMenuItemInput({ name: "  Veg   Sandwich ", category: " Snacks ", price: " 40 " });
  assert(valid.ok, "valid input parses");
  if (valid.ok) {
    assert(valid.data.name === "Veg Sandwich", "name is trimmed and whitespace-collapsed");
    assert(valid.data.category === "Snacks", "category is trimmed");
    assert(valid.data.price === 40 && typeof valid.data.price === "number", "price is the number 40");
  }
  const fd = new FormData();
  fd.set(MENU_FIELDS.name, "  Veg   Sandwich ");
  fd.set(MENU_FIELDS.category, " Snacks ");
  fd.set(MENU_FIELDS.price, " 40 ");
  const fromForm = parseMenuItemForm(fd);
  assert(
    fromForm.ok &&
      fromForm.data.name === "Veg Sandwich" &&
      fromForm.data.category === "Snacks" &&
      fromForm.data.price === 40,
    "parseMenuItemForm reads MENU_FIELDS keys and gives the same result"
  );
  assert(!parseMenuItemForm(new FormData()).ok, "empty FormData is rejected");

  // ── 2. Price boundaries ───────────────────────────────────────────────────
  console.log("\n2. Price boundaries");
  const base = { name: "Tea", category: "Drinks" };
  for (const p of ["1", "10000"]) {
    const r = parseMenuItemInput({ ...base, price: p });
    assert(r.ok && r.data.price === Number(p), `price "${p}" accepted`);
  }
  for (const p of ["0", "10001", "-5", "12.5", "1e3", "", "   ", "abc", null]) {
    assert(!parseMenuItemInput({ ...base, price: p }).ok, `price ${JSON.stringify(p)} rejected`);
  }
  assert(errorOf(parseMenuItemInput({ ...base, price: "12.5" })) === WHOLE_ERROR, `"12.5" → "${WHOLE_ERROR}"`);
  assert(errorOf(parseMenuItemInput({ ...base, price: "0" })) === RANGE_ERROR, `"0" → "${RANGE_ERROR}"`);
  assert(errorOf(parseMenuItemInput({ ...base, price: "10001" })) === RANGE_ERROR, `"10001" → range message`);

  // ── 2b. Optional half price ───────────────────────────────────────────────
  console.log("\n2b. Optional half price");
  const full = { name: "Maggi", category: "Meals", price: "40" };
  const noHalf = parseMenuItemInput(full);
  assert(noHalf.ok && noHalf.data.halfPrice === null, "missing halfPrice → null (no half portion)");
  for (const blank of ["", "   "]) {
    const r = parseMenuItemInput({ ...full, halfPrice: blank });
    assert(r.ok && r.data.halfPrice === null, `blank halfPrice ${JSON.stringify(blank)} → null`);
  }
  const withHalf = parseMenuItemInput({ ...full, halfPrice: " 25 " });
  assert(withHalf.ok && withHalf.data.halfPrice === 25 && withHalf.data.price === 40, "halfPrice \" 25 \" → 25, full stays 40");
  const halfFd = new FormData();
  halfFd.set(MENU_FIELDS.name, "Maggi");
  halfFd.set(MENU_FIELDS.category, "Meals");
  halfFd.set(MENU_FIELDS.price, "40");
  halfFd.set(MENU_FIELDS.halfPrice, "20");
  const halfForm = parseMenuItemForm(halfFd);
  assert(halfForm.ok && halfForm.data.halfPrice === 20, "parseMenuItemForm reads the halfPrice field");
  assert(
    errorOf(parseMenuItemInput({ ...full, halfPrice: "40" })) === "Half price must be less than the full price.",
    "half price equal to full price → rejected"
  );
  assert(
    errorOf(parseMenuItemInput({ ...full, halfPrice: "55" })) === "Half price must be less than the full price.",
    "half price above full price → rejected"
  );
  assert(
    errorOf(parseMenuItemInput({ ...full, halfPrice: "12.5" })) === "Half price must be a whole number of rupees.",
    "fractional half price → whole-rupee message"
  );
  assert(
    errorOf(parseMenuItemInput({ ...full, halfPrice: "0" })) === "Half price must be between ₹1 and ₹10000.",
    "half price 0 → range message"
  );
  assert(!parseMenuItemInput({ ...full, halfPrice: "-5" }).ok, "negative half price rejected");
  assert(
    errorOf(parseMenuItemInput({ ...full, price: "0", halfPrice: "" })) === RANGE_ERROR,
    "full price is still required/validated when half is blank"
  );

  // ── 3. Name / category ────────────────────────────────────────────────────
  console.log("\n3. Name and category rules");
  assert(errorOf(parseMenuItemInput({ name: "", category: "Snacks", price: "10" })) === "Item name is required.", "empty name → required");
  assert(errorOf(parseMenuItemInput({ name: "   \t ", category: "Snacks", price: "10" })) === "Item name is required.", "whitespace-only name → required");
  assert(errorOf(parseMenuItemInput({ name: "Tea", category: "", price: "10" })) === "Category is required.", "empty category → required");
  assert(errorOf(parseMenuItemInput({ name: "Tea", category: "  ", price: "10" })) === "Category is required.", "whitespace-only category → required");
  assert(parseMenuItemInput({ name: "a".repeat(100), category: "Snacks", price: "10" }).ok, "100-char name accepted");
  assert(
    errorOf(parseMenuItemInput({ name: "a".repeat(101), category: "Snacks", price: "10" })) ===
      "Item name must be at most 100 characters.",
    "101-char name rejected"
  );
  assert(parseMenuItemInput({ name: "Tea", category: "c".repeat(50), price: "10" }).ok, "50-char category accepted");
  assert(
    errorOf(parseMenuItemInput({ name: "Tea", category: "c".repeat(51), price: "10" })) ===
      "Category must be at most 50 characters.",
    "51-char category rejected"
  );
  assert(
    errorOf(parseMenuItemInput({ name: "Te\u0000a", category: "Snacks", price: "10" })) ===
      "Item name contains invalid characters.",
    "name with \\u0000 rejected"
  );
  assert(
    errorOf(parseMenuItemInput({ name: "Tea", category: "Sn\u007Facks", price: "10" })) ===
      "Category contains invalid characters.",
    "category with \\u007F rejected"
  );
  const file = new File(["x"], "evil.txt");
  assert(
    errorOf(parseMenuItemInput({ name: file, category: "Snacks", price: "10" })) === "Item name is required.",
    "File value for name is treated as empty"
  );
  assert(
    errorOf(parseMenuItemInput({ name: 42, category: "Snacks", price: "10" })) === "Item name is required.",
    "number value for name is treated as empty"
  );

  // ── 4. parseMenuItemId ────────────────────────────────────────────────────
  console.log("\n4. parseMenuItemId");
  const id = parseMenuItemId("7");
  assert(id.ok && id.data === 7, `"7" → 7`);
  assert(parseMenuItemId("2147483647").ok, "int4 max accepted");
  for (const v of ["0", "-1", "1.5", "abc", "", null, "99999999999", 7]) {
    const r = parseMenuItemId(v);
    assert(!r.ok && r.error === "Invalid menu item.", `id ${JSON.stringify(v)} rejected`);
  }

  // ── 5. parseBooleanField ──────────────────────────────────────────────────
  console.log("\n5. parseBooleanField");
  const t = parseBooleanField("true", "stock");
  const f = parseBooleanField("false", "stock");
  assert(t.ok && t.data === true, `"true" → true`);
  assert(f.ok && f.data === false, `"false" → false`);
  for (const v of ["yes", "1", "", null, "TRUE"]) {
    const r = parseBooleanField(v, "stock");
    assert(!r.ok && r.error === "Invalid stock value.", `boolean ${JSON.stringify(v)} rejected`);
  }

  // ── 6. Canteen status ─────────────────────────────────────────────────────
  console.log("\n6. Canteen Open/Closed resolution");
  assert(resolveCanteenOpen(undefined) === false, "missing row (undefined) → CLOSED");
  assert(resolveCanteenOpen(null) === false, "missing row (null) → CLOSED");
  assert(resolveCanteenOpen({ isOpen: false }) === false, "{isOpen:false} → CLOSED");
  assert(resolveCanteenOpen({ isOpen: true }) === true, "{isOpen:true} → OPEN");
  assert(canteenOrderingError(false) === CANTEEN_CLOSED_MESSAGE, "closed → closed message");
  assert(canteenOrderingError(true) === null, "open → no ordering error");

  // ── 7. groupMenuByCategory ────────────────────────────────────────────────
  console.log("\n7. groupMenuByCategory");
  const items = [
    { id: 1, name: "Samosa", category: "Snacks", isHidden: false },
    { id: 2, name: "Thali", category: "Meals", isHidden: false },
    { id: 3, name: "bread pakora", category: " snacks", isHidden: false },
    { id: 4, name: "Biryani", category: "Meals", isHidden: true },
  ];
  const before = items.map((i) => i.id).join(",");
  const groups = groupMenuByCategory(items);
  assert(groups.length === 2, "two groups (Snacks and ' snacks' merged)");
  assert(groups[0]?.category === "Meals" && groups[1]?.category === "Snacks", "groups ordered Meals, Snacks; label from first item");
  assert(groups[0]?.items.length === 1 && groups[0].items[0].id === 2, "hidden item excluded by default");
  assert(
    groups[1]?.items.map((i) => i.id).join(",") === "3,1",
    "items within a group sorted by name (bread pakora, Samosa)"
  );
  const withHidden = groupMenuByCategory(items, { includeHidden: true });
  assert(
    withHidden[0]?.items.map((i) => i.id).join(",") === "4,2",
    "includeHidden includes hidden item, sorted (Biryani, Thali)"
  );
  assert(items.map((i) => i.id).join(",") === before, "input array order unchanged");

  // ── 8. Misc helpers ───────────────────────────────────────────────────────
  console.log("\n8. Name keys, actors, audit actions");
  assert(menuNameKey("  Veg  Sandwich ") === menuNameKey("veg sandwich"), "menuNameKey is case/whitespace-insensitive");
  assert(formatInr(40) === "₹40", "formatInr(40) → ₹40");
  assert(formatMenuPrice({ price: 40, halfPrice: null }) === "₹40", "formatMenuPrice without half → ₹40");
  assert(
    formatMenuPrice({ price: 40, halfPrice: 25 }) === "HALF ₹25 / FULL ₹40",
    "formatMenuPrice with half → HALF ₹25 / FULL ₹40"
  );
  const canteenActor = menuActor("canteen", "canteen1");
  assert(canteenActor.auditActorId === "canteen:canteen1", "canteen auditActorId prefixed");
  assert(canteenActor.updatedBy === "canteen:canteen1", "canteen updatedBy");
  assert(canteenActor.auditActorType === "canteen", "canteen auditActorType");
  const adminActor = menuActor("admin", "root");
  assert(adminActor.auditActorId === "root", "admin auditActorId is username");
  assert(adminActor.updatedBy === "admin:root", "admin updatedBy");
  assert(adminActor.auditActorType === "admin", "admin auditActorType");
  const actions = Object.values(MENU_AUDIT_ACTIONS);
  assert(new Set(actions).size === actions.length, "MENU_AUDIT_ACTIONS values distinct");
  assert(actions.every((a) => /^[a-z_]+$/.test(a)), "MENU_AUDIT_ACTIONS values are snake_case");

  // ── 9. Admin role guard (NFR-08) ──────────────────────────────────────────
  console.log("\n9. Admin role guard");
  const adminToken = await signToken(
    { role: "admin", adminId: 1, username: "root", isSuperAdmin: true },
    ADMIN_SESSION_TTL
  );
  const boarderToken = await signToken(
    {
      role: "boarder",
      studentId: 1,
      rollNumber: "TEST001",
      name: "Test",
      block: "A",
      roomNumber: "101",
      blockRoom: "A-101",
    },
    BOARDER_SESSION_TTL
  );
  const smcToken = await signToken({ role: "smc", smcUserId: 1, rollNumber: "SMC001" }, SMC_SESSION_TTL);
  const canteenToken = await signToken(
    { role: "canteen", canteenUserId: 7, username: "canteen1" },
    CANTEEN_SESSION_TTL
  );
  const bareAdminToken = await signToken({ role: "admin" }, ADMIN_SESSION_TTL);

  const adminSession = await getVerifiedAdminSession(adminToken);
  assert(adminSession?.username === "root", "real admin token accepted");
  assert(
    (await getAdminSession(boarderToken)) === null,
    "getAdminSession rejects a boarder token (role gap closed)"
  );
  assert((await getVerifiedAdminSession(boarderToken)) === null, "getVerifiedAdminSession rejects boarder token");
  assert((await getVerifiedAdminSession(smcToken)) === null, "SMC token rejected");
  assert((await getVerifiedAdminSession(canteenToken)) === null, "canteen token rejected");
  assert((await getVerifiedAdminSession("not-a-jwt")) === null, "malformed token rejected");
  assert((await getVerifiedAdminSession(bareAdminToken)) === null, "admin-role token without username/adminId rejected");
  assert(requireAdminRole(null) === null, "requireAdminRole(null) → null");
  assert(requireAdminRole(undefined) === null, "requireAdminRole(undefined) → null");

  // ── 10. Static client-safety check ────────────────────────────────────────
  console.log("\n10. Shared module client-safety");
  const sharedSrc = readFileSync(
    path.join(process.cwd(), "src", "lib", "canteen-menu-shared.ts"),
    "utf8"
  );
  assert(!/^\s*import\s/m.test(sharedSrc), "canteen-menu-shared.ts has no import statements");

  console.log(`\n${passed} passed, ${failed} failed`);
  if (failed > 0) process.exit(1);
}

runTests().catch((err) => {
  console.error("Test run crashed:", err);
  process.exit(1);
});
