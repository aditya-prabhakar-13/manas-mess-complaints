/**
 * Canteen Order Desk Rules & Staff Guard Test Suite (Plan 4.1).
 * Exercises the REAL helpers in src/lib/canteen-desk.ts and
 * src/lib/canteen-guard.ts — no database query is ever executed.
 * Run: npx tsx tests/canteen-desk.test.ts
 */
import { readFileSync } from "fs";
import path from "path";
import {
  ACTIVE_QUEUE_CAP,
  HISTORY_STATUSES,
  OPEN_STATUSES,
  ORDER_AUDIT_ACTIONS,
  REJECT_REASON_MAX,
  STAFF_ACTION_LABELS,
  STAFF_TARGETS,
  TERMINAL_STATUSES,
  activeOrdersHeading,
  activeQueueCapNotice,
  allowedFromStates,
  capActiveQueue,
  deskNoticeHref,
  historyHref,
  istDayRange,
  paginate,
  parseDeskNotice,
  parseHistoryFilters,
  parseRejectReason,
  staffActionsFor,
  telHref,
  terminalAt,
  type DeskNotice,
} from "../src/lib/canteen-desk";
import {
  getActiveCanteenStaff,
  getVerifiedCanteenSession,
  requireCanteenRole,
} from "../src/lib/canteen-guard";
import {
  signToken,
  ADMIN_SESSION_TTL,
  BOARDER_SESSION_TTL,
  CANTEEN_SESSION_TTL,
  SMC_SESSION_TTL,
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

function same(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

type Query = Record<string, string | string[] | undefined>;

async function run() {
  // ── 1. Transitions ────────────────────────────────────────────────────────
  console.log("\n1. Transitions (derived from canTransition)");
  assert(same(allowedFromStates("accepted", "canteen"), ["placed"]), "accept ← placed");
  assert(same(allowedFromStates("delivered", "canteen"), ["accepted"]), "deliver ← accepted");
  assert(same(allowedFromStates("rejected", "canteen"), ["placed", "accepted"]), "reject ← placed, accepted");
  assert(same(allowedFromStates("cancelled", "student"), ["placed"]), "student cancel ← placed");
  assert(same(allowedFromStates("cancelled", "canteen"), []), "canteen cannot cancel");
  assert(same(allowedFromStates("accepted", "student"), []), "student cannot accept");
  assert(same(allowedFromStates("placed", "canteen"), []), "nothing moves back to placed");
  assert(same(allowedFromStates("bogus", "canteen"), []), "unknown target → []");

  assert(same(staffActionsFor("placed"), ["accepted", "rejected"]), "placed card: ACCEPT, REJECT");
  assert(same(staffActionsFor("accepted"), ["delivered", "rejected"]), "accepted card: DELIVER, REJECT");
  for (const s of ["delivered", "rejected", "cancelled", ""]) {
    assert(same(staffActionsFor(s), []), `"${s}" card has no actions`);
  }
  assert(same(OPEN_STATUSES, ["placed", "accepted"]), "OPEN_STATUSES");
  assert(same(TERMINAL_STATUSES, ["delivered", "rejected", "cancelled"]), "TERMINAL_STATUSES");
  assert(
    same(HISTORY_STATUSES.filter((s) => s !== "all"), TERMINAL_STATUSES),
    "HISTORY_STATUSES minus all = TERMINAL_STATUSES"
  );
  const targets = STAFF_TARGETS as readonly string[];
  assert(
    Object.keys(STAFF_ACTION_LABELS).every((k) => targets.includes(k)) &&
      Object.keys(STAFF_ACTION_LABELS).length === STAFF_TARGETS.length,
    "STAFF_ACTION_LABELS keyed by StaffTarget"
  );
  assert(
    Object.keys(ORDER_AUDIT_ACTIONS).every((k) => targets.includes(k)) &&
      Object.keys(ORDER_AUDIT_ACTIONS).length === STAFF_TARGETS.length,
    "ORDER_AUDIT_ACTIONS keyed by StaffTarget"
  );
  const auditValues = Object.values(ORDER_AUDIT_ACTIONS);
  assert(new Set(auditValues).size === auditValues.length, "audit actions distinct");
  assert(auditValues.every((a) => /^[a-z]+(_[a-z]+)*$/.test(a)), "audit actions snake_case");

  // ── 2. Reject reason ──────────────────────────────────────────────────────
  console.log("\n2. Reject reason");
  for (const [label, v] of [
    ["undefined", undefined],
    ["null", null],
    ["Blob", new Blob()],
    ["blank", "   "],
  ] as const) {
    const r = parseRejectReason(v);
    assert(r.ok && r.data === null, `${label} → ok null`);
  }
  const collapsed = parseRejectReason("  Out of   stock  ");
  assert(collapsed.ok && collapsed.data === "Out of stock", "trimmed and collapsed");
  const exact = parseRejectReason("a".repeat(REJECT_REASON_MAX));
  assert(REJECT_REASON_MAX === 200 && exact.ok && exact.data?.length === 200, "exactly 200 chars ok");
  const long = parseRejectReason("a".repeat(201));
  assert(!long.ok && long.code === "reason_long", "201 chars → reason_long");
  for (const bad of ["a\u0007b", "line1\nline2", "tab\there", "x\u007F"]) {
    const r = parseRejectReason(bad);
    assert(!r.ok && r.code === "reason_invalid", `${JSON.stringify(bad)} → reason_invalid`);
  }
  const edged = parseRejectReason("\n  late  \n");
  assert(edged.ok && edged.data === "late", "leading/trailing newlines trimmed → late");

  // ── 3. telHref ────────────────────────────────────────────────────────────
  console.log("\n3. telHref");
  assert(telHref("9876543210") === "tel:+919876543210", "valid mobile → tel:+91…");
  for (const bad of ["5876543210", "98765", "+919876543210", ""]) {
    assert(telHref(bad) === null, `${JSON.stringify(bad)} → null`);
  }

  // ── 4. History filters ────────────────────────────────────────────────────
  console.log("\n4. History filters");
  const defaults = { status: "all", date: null, page: 1 };
  assert(same(parseHistoryFilters({}), defaults), "{} → defaults");
  assert(parseHistoryFilters({ status: "rejected" }).status === "rejected", "status rejected kept");
  for (const s of ["placed", "ALL", "accepted"]) {
    assert(parseHistoryFilters({ status: s }).status === "all", `status ${s} → all`);
  }
  assert(parseHistoryFilters({ status: ["rejected"] }).status === "all", "status array → all");
  assert(parseHistoryFilters({ date: "2026-12-11" }).date === "2026-12-11", "real date kept");
  for (const d of ["2026-02-30", "2026-13-01", "11-12-2026", "2026-12-11T00:00", "1999-01-01", ""]) {
    assert(parseHistoryFilters({ date: d }).date === null, `date ${JSON.stringify(d)} → null`);
  }
  assert(parseHistoryFilters({ page: "2" }).page === 2, "page 2 kept");
  for (const p of ["0", "-1", "abc", "1e3", "2.5", "1234567"]) {
    assert(parseHistoryFilters({ page: p }).page === 1, `page ${JSON.stringify(p)} → 1`);
  }
  assert(parseHistoryFilters({ page: ["2"] }).page === 1, "page array → 1");
  let junkResult: unknown = null;
  let threw = false;
  try {
    junkResult = parseHistoryFilters({ status: 5, date: {}, page: null } as unknown as Query);
  } catch {
    threw = true;
  }
  assert(!threw && same(junkResult, defaults), "junk-typed query does not throw → defaults");

  // ── 5. IST day range ──────────────────────────────────────────────────────
  console.log("\n5. istDayRange");
  const range = istDayRange("2026-12-11");
  assert(range.start.toISOString() === "2026-12-10T18:30:00.000Z", "start = IST midnight");
  assert(range.end.toISOString() === "2026-12-11T18:29:59.999Z", "end = IST 23:59:59.999");

  // ── 6. Pagination & history hrefs ─────────────────────────────────────────
  console.log("\n6. paginate & historyHref");
  const p0 = paginate(0, 1);
  assert(p0.page === 1 && p0.totalPages === 1 && p0.offset === 0 && !p0.hasPrev && !p0.hasNext, "(0,1)");
  const p26 = paginate(26, 2);
  assert(p26.page === 2 && p26.offset === 25 && p26.hasPrev && !p26.hasNext, "(26,2)");
  const p51 = paginate(51, 1);
  assert(p51.totalPages === 3 && p51.hasNext && !p51.hasPrev, "(51,1) → 3 pages");
  const p100 = paginate(100, 9);
  assert(p100.page === 4 && p100.offset === 75 && !p100.hasNext, "(100,9) clamped to 4");
  assert(paginate(100, 0).page === 1, "(100,0) → page 1");
  assert(historyHref({ status: "all", date: null, page: 1 }) === "/canteen/history", "defaults → bare path");
  const full = historyHref({ status: "rejected", date: "2026-12-11", page: 2 });
  assert(
    full.startsWith("/canteen/history?") &&
      full.includes("status=rejected") &&
      full.includes("date=2026-12-11") &&
      full.includes("page=2"),
    "non-defaults all present"
  );
  assert(!historyHref({ status: "delivered", date: null, page: 1 }).includes("page="), "page 1 omitted");

  // ── 7. Desk notices ───────────────────────────────────────────────────────
  console.log("\n7. Desk notices");
  const roundTrip = (n: DeskNotice) =>
    parseDeskNotice(Object.fromEntries(new URL("http://x" + deskNoticeHref(n)).searchParams));
  assert(
    deskNoticeHref({ ok: "accepted", orderId: 12 }) === "/canteen/desk?ok=accepted&order=12",
    "ok href shape"
  );
  assert(
    deskNoticeHref({ error: "stale", orderId: 12, status: "cancelled" }) ===
      "/canteen/desk?error=stale&order=12&status=cancelled",
    "stale href shape"
  );
  for (const ok of STAFF_TARGETS) {
    const n = roundTrip({ ok, orderId: 12 });
    assert(n?.tone === "success" && n.text.includes("#12"), `ok ${ok} → success #12`);
  }
  assert(roundTrip({ ok: "delivered", orderId: 12 })?.text === "Order #12 marked delivered.", "delivered text");
  const staleCancelled = roundTrip({ error: "stale", orderId: 12, status: "cancelled" });
  assert(
    staleCancelled?.tone === "error" && staleCancelled.text.includes("CANCELLED"),
    "stale cancelled → error with CANCELLED"
  );
  const staleNull = roundTrip({ error: "stale", orderId: 12, status: null });
  assert(
    staleNull?.tone === "error" && staleNull.text.includes("changed by someone else"),
    "stale null status → generic text"
  );
  assert(roundTrip({ error: "missing", orderId: 12 })?.text === "Order #12 was not found.", "missing");
  assert(
    roundTrip({ error: "reason_long", orderId: 12 })?.text.includes("at most 200 characters") === true,
    "reason_long"
  );
  assert(
    roundTrip({ error: "reason_invalid", orderId: 12 })?.text.includes("invalid characters") === true,
    "reason_invalid"
  );
  const invalid = roundTrip({ error: "invalid" });
  assert(invalid?.tone === "error" && invalid.text === "Invalid order.", "invalid (no order id)");
  assert(parseDeskNotice({ ok: "cancelled", order: "12" }) === null, "ok cancelled → null");
  assert(parseDeskNotice({ ok: "accepted", order: "abc" }) === null, "bad order id → null");
  assert(parseDeskNotice({ error: "hacked", order: "1" }) === null, "unknown error code → null");
  assert(parseDeskNotice({ error: "missing" }) === null, "missing without order → null");
  assert(parseDeskNotice({}) === null, "{} → null");
  const xss = parseDeskNotice({ error: "stale", order: "3", status: "<script>alert(1)</script>" });
  assert(xss !== null && !xss.text.includes("<script"), "stale never echoes status text");
  assert(parseDeskNotice({ ok: ["accepted"], order: "12" }) === null, "array ok ignored");
  assert(parseDeskNotice({ ok: "accepted", order: ["12"] }) === null, "array order ignored");

  // ── 8. terminalAt ─────────────────────────────────────────────────────────
  console.log("\n8. terminalAt");
  const t1 = new Date("2026-12-11T10:00:00Z");
  const t2 = new Date("2026-12-11T11:00:00Z");
  const t3 = new Date("2026-12-11T12:00:00Z");
  const upd = new Date("2026-12-11T13:00:00Z");
  const none = { deliveredAt: null, rejectedAt: null, cancelledAt: null, updatedAt: upd };
  assert(terminalAt({ ...none, deliveredAt: t1 }) === t1, "deliveredAt");
  assert(terminalAt({ ...none, rejectedAt: t2 }) === t2, "rejectedAt");
  assert(terminalAt({ ...none, cancelledAt: t3 }) === t3, "cancelledAt");
  assert(terminalAt(none) === upd, "falls back to updatedAt");

  // ── 9. Staff guard with real signed tokens ────────────────────────────────
  console.log("\n9. Canteen staff guard");
  const canteenToken = await signToken(
    { role: "canteen", canteenUserId: 7, username: "canteen1" },
    CANTEEN_SESSION_TTL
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
  const adminToken = await signToken(
    { role: "admin", adminId: 1, username: "root", isSuperAdmin: true },
    ADMIN_SESSION_TTL
  );
  const smcToken = await signToken({ role: "smc", smcUserId: 1, rollNumber: "SMC001" }, SMC_SESSION_TTL);

  const staff = await getVerifiedCanteenSession(canteenToken);
  assert(staff?.username === "canteen1" && staff.canteenUserId === 7, "real canteen token accepted");
  assert((await getVerifiedCanteenSession(boarderToken)) === null, "boarder token rejected");
  assert((await getVerifiedCanteenSession(adminToken)) === null, "admin token rejected");
  assert((await getVerifiedCanteenSession(smcToken)) === null, "SMC token rejected");

  const malformed: Array<[string, Record<string, unknown>]> = [
    ["no canteenUserId", { role: "canteen", username: "canteen1" }],
    ["canteenUserId 0", { role: "canteen", canteenUserId: 0, username: "canteen1" }],
    ['canteenUserId "7"', { role: "canteen", canteenUserId: "7", username: "canteen1" }],
    ["canteenUserId 1.5", { role: "canteen", canteenUserId: 1.5, username: "canteen1" }],
    ["empty username", { role: "canteen", canteenUserId: 7, username: "" }],
  ];
  for (const [label, payload] of malformed) {
    const token = await signToken(payload, CANTEEN_SESSION_TTL);
    assert((await getVerifiedCanteenSession(token)) === null, `canteen token with ${label} rejected`);
  }
  assert((await getVerifiedCanteenSession("not-a-jwt")) === null, "malformed token rejected");
  const expired = await signToken({ role: "canteen", canteenUserId: 7, username: "canteen1" }, -10);
  assert((await getVerifiedCanteenSession(expired)) === null, "expired canteen token rejected");
  assert(requireCanteenRole(null) === null, "requireCanteenRole(null) → null");
  assert(requireCanteenRole(undefined) === null, "requireCanteenRole(undefined) → null");

  // These return before any DB lookup. Never call with a valid canteen token.
  assert((await getActiveCanteenStaff(boarderToken)) === null, "getActiveCanteenStaff(boarder) → null");
  assert((await getActiveCanteenStaff(adminToken)) === null, "getActiveCanteenStaff(admin) → null");
  assert((await getActiveCanteenStaff(smcToken)) === null, "getActiveCanteenStaff(SMC) → null");
  assert((await getActiveCanteenStaff("not-a-jwt")) === null, "getActiveCanteenStaff(not-a-jwt) → null");

  // ── 9b. Queue cap ─────────────────────────────────────────────────────────
  console.log("\n9b. Queue cap");
  assert(ACTIVE_QUEUE_CAP === 200, "ACTIVE_QUEUE_CAP === 200");
  const capCases: [number, number, boolean][] = [
    [0, 0, false],
    [1, 1, false],
    [199, 199, false],
    [200, 200, false],
    [201, 200, true],
    [250, 200, true],
  ];
  for (const [n, shownLen, truncated] of capCases) {
    const rows = Array.from({ length: n }, (_, i) => ({ id: i + 1 }));
    const capped = capActiveQueue(rows);
    assert(
      capped.shown.length === shownLen && capped.truncated === truncated,
      `capActiveQueue(${n} rows) → shown ${shownLen}, truncated ${truncated} (got ${capped.shown.length}, ${capped.truncated})`
    );
    if (n > 0) {
      assert(
        capped.shown[0].id === 1 && capped.shown[capped.shown.length - 1].id === shownLen,
        `capActiveQueue(${n} rows) keeps the oldest rows in input order (first id 1, last id ${shownLen})`
      );
    }
  }
  const small = capActiveQueue(["a", "b", "c", "d", "e"], 3);
  assert(same(small, { shown: ["a", "b", "c"], truncated: true }), "capActiveQueue with custom cap 3 → first 3, truncated");
  assert(same(capActiveQueue(["a", "b", "c"], 3), { shown: ["a", "b", "c"], truncated: false }), "capActiveQueue: exactly cap 3 → not truncated");
  const input = [1, 2, 3];
  capActiveQueue(input, 1);
  assert(same(input, [1, 2, 3]), "capActiveQueue does not mutate its input");

  assert(activeQueueCapNotice(false) === null, "activeQueueCapNotice(false) → null");
  const capNotice = activeQueueCapNotice(true);
  assert(
    capNotice !== null && capNotice.includes("200") && capNotice.includes("more are waiting"),
    `activeQueueCapNotice(true) mentions 200 and "more are waiting" (got ${JSON.stringify(capNotice)})`
  );
  assert(activeQueueCapNotice(true, 3)?.includes("oldest 3 ") === true, "activeQueueCapNotice(true, 3) uses the custom cap");
  assert(activeOrdersHeading(200, true) === "ACTIVE ORDERS (200+)", 'activeOrdersHeading(200, true) → "ACTIVE ORDERS (200+)"');
  assert(activeOrdersHeading(5, false) === "ACTIVE ORDERS (5)", 'activeOrdersHeading(5, false) → "ACTIVE ORDERS (5)"');
  assert(activeOrdersHeading(0, false) === "ACTIVE ORDERS (0)", 'activeOrdersHeading(0, false) → "ACTIVE ORDERS (0)"');

  // ── 10. Source checks ─────────────────────────────────────────────────────
  console.log("\n10. Source checks");
  const deskSrc = readFileSync(path.join(process.cwd(), "src", "lib", "canteen-desk.ts"), "utf8");
  const guardSrc = readFileSync(path.join(process.cwd(), "src", "lib", "canteen-guard.ts"), "utf8");
  assert(!/^\s*["']use server["']/m.test(deskSrc), "canteen-desk.ts has no use server directive");
  assert(!/from\s+["']@\/db/.test(deskSrc), "canteen-desk.ts does not import @/db");
  assert(!/from\s+["']next\//.test(deskSrc), "canteen-desk.ts does not import next/*");
  assert(
    !/\[\s*["']placed["']\s*,\s*["']accepted["']\s*\]/.test(deskSrc),
    "canteen-desk.ts has no hardcoded from-state list"
  );
  assert(!/^\s*["']use server["']/m.test(guardSrc), "canteen-guard.ts has no use server directive");
  assert(guardSrc.includes("getCanteenSession("), "canteen-guard.ts calls getCanteenSession(");
  assert(/isActive/.test(guardSrc), "canteen-guard.ts checks isActive");

  const deskPageSrc = readFileSync(
    path.join(process.cwd(), "src", "app", "canteen", "desk", "page.tsx"),
    "utf8"
  );
  const hardcodesCap = (src: string) => /\b200\b(?!px)/.test(src);
  assert(deskPageSrc.includes("activeQueueCapNotice("), "desk page calls activeQueueCapNotice(");
  assert(deskPageSrc.includes("activeOrdersHeading("), "desk page calls activeOrdersHeading(");
  assert(/\{\s*orders\s*,\s*truncated\s*\}/.test(deskPageSrc), "desk page destructures { orders, truncated }");
  assert(!hardcodesCap(deskPageSrc), "desk page does not hardcode the 200 cap (\"1 1 200px\" allowed)");
  assert(hardcodesCap("<h2>ACTIVE ORDERS (200)</h2>"), "cap matcher flags a page that hardcodes ACTIVE ORDERS (200)");
  assert(!hardcodesCap('const formStyle = { flex: "1 1 200px" };'), 'cap matcher allows "1 1 200px"');

  console.log(`\n${passed} passed, ${failed} failed`);
  if (failed > 0) process.exit(1);
}

run().catch((err) => {
  console.error("Test run crashed:", err);
  process.exit(1);
});
