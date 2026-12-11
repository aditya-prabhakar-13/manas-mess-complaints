/**
 * Canteen Staff Auth & Route Isolation Test Suite (Plan 1.2).
 * Verifies the canteen JWT session, middleware guards on canteen staff routes,
 * cross-role isolation between canteen / boarder / SMC / admin sessions, and
 * canteen username normalisation.
 * Run: npx tsx tests/canteen-auth.test.ts
 */
import { NextRequest } from "next/server";
import { middleware } from "../src/middleware";
import {
  signToken,
  verifyToken,
  COOKIE_BOARDER,
  COOKIE_CANTEEN,
  BOARDER_SESSION_TTL,
  CANTEEN_SESSION_TTL,
  type CanteenSession,
} from "../src/lib/auth";
import { CanteenUsernameSchema } from "../src/lib/canteen-accounts";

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

const BASE = "http://localhost:3000";

function isRedirect(status: number): boolean {
  return status === 307 || status === 308;
}

function redirectsTo(res: Response, pathname: string): boolean {
  const location = res.headers.get("location") ?? "";
  return isRedirect(res.status) && new URL(location, BASE).pathname === pathname;
}

function get(path: string, cookie?: string): NextRequest {
  return new NextRequest(`${BASE}${path}`, {
    headers: cookie ? { cookie } : {},
  });
}

async function runTests() {
  const canteenToken = await signToken(
    { role: "canteen", canteenUserId: 7, username: "canteen1" },
    CANTEEN_SESSION_TTL
  );
  const boarderToken = await signToken(
    {
      role: "boarder",
      studentId: 1,
      rollNumber: "TEST001",
      name: "Test Boarder",
      block: "A",
      roomNumber: "214",
      blockRoom: "A-214",
    },
    BOARDER_SESSION_TTL
  );
  const canteenCookie = `${COOKIE_CANTEEN}=${canteenToken}`;
  const boarderCookie = `${COOKIE_BOARDER}=${boarderToken}`;

  console.log("\n── 1. Canteen token round-trip ────────────────────────────────");
  const session = await verifyToken<CanteenSession>(canteenToken);
  assert(session?.role === "canteen", `verifyToken returns role "canteen" (got ${session?.role})`);
  assert(session?.username === "canteen1", `verifyToken returns username "canteen1" (got ${session?.username})`);
  assert(session?.canteenUserId === 7, `verifyToken returns canteenUserId 7 (got ${session?.canteenUserId})`);
  const ttl = (session?.exp ?? 0) - (session?.iat ?? 0);
  assert(ttl === CANTEEN_SESSION_TTL, `Token lifetime is 7 days (${ttl}s)`);

  console.log("\n── 2. No cookie → redirect to /canteen/login ──────────────────");
  for (const path of ["/canteen/desk", "/canteen/menu/3", "/canteen/history", "/canteen/menu"]) {
    const res = await middleware(get(path));
    assert(redirectsTo(res, "/canteen/login"), `GET ${path} without session redirects to /canteen/login (status ${res.status})`);
  }
  const lookalike = await middleware(get("/canteen/desktop"));
  assert(!redirectsTo(lookalike, "/canteen/login"), "Prefix match is segment-bound (/canteen/desktop not staff-guarded)");

  console.log("\n── 3. Boarder token only → no staff access ────────────────────");
  const boarderOnDesk = await middleware(get("/canteen/desk", boarderCookie));
  assert(redirectsTo(boarderOnDesk, "/canteen/login"), "GET /canteen/desk with only boarder token redirects to /canteen/login");
  const boarderInCanteenCookie = await middleware(get("/canteen/desk", `${COOKIE_CANTEEN}=${boarderToken}`));
  assert(redirectsTo(boarderInCanteenCookie, "/canteen/login"), "Boarder-role token in canteen cookie redirects to /canteen/login");

  console.log("\n── 4. Canteen token → staff routes only ───────────────────────");
  const desk = await middleware(get("/canteen/desk", canteenCookie));
  assert(desk.status === 200, `GET /canteen/desk with canteen token passes (status ${desk.status})`);
  const menuItem = await middleware(get("/canteen/menu/3", canteenCookie));
  assert(menuItem.status === 200, `GET /canteen/menu/3 with canteen token passes (status ${menuItem.status})`);

  const feedback = await middleware(get("/feedback", canteenCookie));
  assert(redirectsTo(feedback, "/login"), "GET /feedback with canteen token redirects to /login");
  const boarderCanteen = await middleware(get("/canteen", canteenCookie));
  assert(redirectsTo(boarderCanteen, "/login"), "GET /canteen (boarder ordering) with canteen token redirects to /login");
  const admin = await middleware(get("/admin", canteenCookie));
  assert(redirectsTo(admin, "/admin/login"), "GET /admin with canteen token redirects to /admin/login");
  const smc = await middleware(get("/smc/complaints", canteenCookie));
  assert(redirectsTo(smc, "/smc"), "GET /smc/complaints with canteen token redirects to /smc");

  console.log("\n── 5. /canteen/login handling ─────────────────────────────────");
  const loggedInLogin = await middleware(get("/canteen/login", canteenCookie));
  assert(redirectsTo(loggedInLogin, "/canteen/desk"), "GET /canteen/login with canteen token redirects to /canteen/desk");
  const anonLogin = await middleware(get("/canteen/login"));
  assert(anonLogin.status === 200, `GET /canteen/login without token passes (status ${anonLogin.status})`);
  const boarderLogin = await middleware(get("/canteen/login", boarderCookie));
  assert(boarderLogin.status === 200, `GET /canteen/login with only boarder token passes (status ${boarderLogin.status})`);

  console.log("\n── 6. Tampered canteen cookie ─────────────────────────────────");
  const tamperedToken = canteenToken.slice(0, -4) + (canteenToken.endsWith("AAAA") ? "BBBB" : "AAAA");
  const tampered = await middleware(get("/canteen/desk", `${COOKIE_CANTEEN}=${tamperedToken}`));
  assert(redirectsTo(tampered, "/canteen/login"), "Tampered canteen cookie on /canteen/desk redirects to /canteen/login");
  const setCookie = tampered.headers.get("set-cookie") ?? "";
  assert(
    setCookie.includes(`${COOKIE_CANTEEN}=`) &&
      (/max-age=0/i.test(setCookie) || /expires=thu, 01 jan 1970/i.test(setCookie)),
    "Tampered canteen cookie is deleted on the redirect response"
  );

  console.log("\n── 7. CanteenUsernameSchema ───────────────────────────────────");
  const normalised = CanteenUsernameSchema.safeParse("Canteen1 ");
  assert(
    normalised.success && normalised.data === "canteen1",
    `"Canteen1 " normalises to "canteen1" (got ${normalised.success ? JSON.stringify(normalised.data) : "error"})`
  );
  for (const bad of ["ab", "has space", "x".repeat(31), "drop;table"]) {
    const res = CanteenUsernameSchema.safeParse(bad);
    assert(!res.success, `Rejects ${JSON.stringify(bad.length > 12 ? bad.slice(0, 8) + "...(" + bad.length + ")" : bad)}`);
  }

  console.log("\n═══════════════════════════════════════════════════════");
  console.log(`Results: ${passed} passed, ${failed} failed`);
  if (failed > 0) {
    console.error("❌ SOME CANTEEN AUTH TESTS FAILED");
    process.exit(1);
  } else {
    console.log("✅ ALL CANTEEN AUTH TESTS PASSED\n");
  }
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
