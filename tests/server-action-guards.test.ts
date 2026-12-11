/**
 * Server-Action Guard Audit (Plan 5.1, NFR-08).
 * Reads source files only (no database). Server actions can be POSTed to any
 * path, so middleware path checks do not protect them: every exported action
 * that is not a login/logout must start with a role-checked guard whose result
 * is checked. This suite fails when:
 *   - a "use server" directive appears outside src/actions/ (inline actions
 *     would escape the audit),
 *   - a new action file is not classified in ROLE_BY_FILE,
 *   - an action's first `await` is not one of its file's role guards, or the
 *     guard result is never null-checked,
 *   - an action file calls the raw `getSession(` / `verifyToken(`,
 *   - a getter in src/lib/auth.ts stops calling `withRole(`.
 * Run: npx tsx tests/server-action-guards.test.ts
 */
import { readFileSync, readdirSync, statSync } from "fs";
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

const ROOT = path.join(__dirname, "..");
const SRC = path.join(ROOT, "src");
const ACTIONS_DIR = path.join(SRC, "actions");

function read(abs: string): string {
  return readFileSync(abs, "utf-8").replace(/^﻿/, "");
}

/** Repo-relative path with forward slashes. */
function rel(abs: string): string {
  return path.relative(ROOT, abs).split(path.sep).join("/");
}

function walk(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    const abs = path.join(dir, entry);
    if (statSync(abs).isDirectory()) walk(abs, out);
    else if (/\.(ts|tsx)$/.test(entry)) out.push(abs);
  }
  return out;
}

// ─────────────────────────────────────────────────────────────────────────────
// AUDIT RULES
// ─────────────────────────────────────────────────────────────────────────────
type Role = "admin" | "boarder" | "canteen" | "smc";

const ROLE_BY_FILE: Record<string, Role> = {
  "admin-auth.ts": "admin",
  "admin-menu.ts": "admin",
  "canteen-manage.ts": "admin",
  "complaint-moderation.ts": "admin",
  "gala-manage.ts": "admin",
  "lockout-actions.ts": "admin",
  "roster-actions.ts": "admin",
  "smc-manage.ts": "admin",
  "boarder-auth.ts": "boarder",
  "complaints.ts": "boarder",
  "canteen-orders.ts": "boarder",
  "canteen-auth.ts": "canteen",
  "canteen-desk.ts": "canteen",
  "canteen-menu.ts": "canteen",
  "smc-auth.ts": "smc",
};

const GUARDS_BY_ROLE: Record<Role, string[]> = {
  admin: ["getAdminSession", "getVerifiedAdminSession"],
  boarder: ["getBoarderSession", "getVerifiedBoarderSession"],
  canteen: [
    "getCanteenSession",
    "getVerifiedCanteenSession",
    "getActiveCanteenStaff",
    "requireActiveCanteenStaff",
  ],
  smc: ["getSmcSession"],
};

const PUBLIC_ACTIONS = new Set([
  "loginAdminAction",
  "logoutAdminAction",
  "loginBoarderAction",
  "logoutBoarderAction",
  "loginCanteenAction",
  "logoutCanteenAction",
  "loginSmcAction",
  "logoutSmcAction",
]);

/** Strict: the file must begin with the directive (optionally after whitespace). */
const STARTS_WITH_USE_SERVER = /^\s*["']use server["']/;
/** Loose: the directive string anywhere in a file. */
const CONTAINS_USE_SERVER = /["']use server["']/;

/** Files outside src/actions/ that contain a "use server" string. */
function useServerOutsideActions(files: { file: string; src: string }[]): string[] {
  return files
    .filter(({ file }) => !file.startsWith("src/actions/"))
    .filter(({ src }) => CONTAINS_USE_SERVER.test(src))
    .map(({ file }) => file);
}

/**
 * { name → body } for every `export async function NAME`. The body runs to the
 * first top-level closing brace (a `}` at column 0) after the declaration.
 */
function exportedBodies(src: string): Map<string, string> {
  const bodies = new Map<string, string>();
  const re = /export async function (\w+)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(src)) !== null) {
    const rest = src.slice(m.index + m[0].length);
    const end = rest.search(/\n\}/);
    bodies.set(m[1], end === -1 ? rest : rest.slice(0, end + 2));
  }
  return bodies;
}

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Offender messages for one action file; [] when every action is guarded. */
function auditActionFile(file: string, role: Role, src: string): string[] {
  const offenders: string[] = [];
  const guards = GUARDS_BY_ROLE[role];
  const guardAlt = guards.map(escapeRe).join("|");

  for (const [name, body] of exportedBodies(src)) {
    if (PUBLIC_ACTIONS.has(name)) continue;

    const firstAwait = body.search(/\bawait\b/);
    if (firstAwait === -1) {
      offenders.push(`${file}:${name} has no await (no guard)`);
      continue;
    }
    const atFirst = body.slice(firstAwait).match(new RegExp(`^await\\s+(${guardAlt})\\s*\\(`));
    if (!atFirst) {
      const snippet = body.slice(firstAwait, firstAwait + 50).replace(/\s+/g, " ");
      offenders.push(`${file}:${name} first await is not a ${role} guard ("${snippet}")`);
      continue;
    }

    const assigned = body.match(new RegExp(`const\\s+(\\w+)\\s*=\\s*await\\s+(?:${guardAlt})\\s*\\(`));
    if (!assigned) {
      offenders.push(`${file}:${name} does not assign its guard result (const x = await guard(...))`);
      continue;
    }
    const checked = new RegExp(`if\\s*\\(\\s*!\\s*${escapeRe(assigned[1])}\\b`).test(body);
    if (!checked) {
      offenders.push(`${file}:${name} never checks "if (!${assigned[1]})"`);
    }
  }
  return offenders;
}

/** Body of a (possibly non-exported) function NAME, to its top-level `}`. */
function functionSource(src: string, name: string): string {
  const m = new RegExp(`(?:export\\s+)?async function ${name}\\s*\\(`).exec(src);
  if (!m) return "";
  const rest = src.slice(m.index);
  const end = rest.search(/\n\}/);
  return end === -1 ? rest : rest.slice(0, end + 2);
}

const RAW_GET_SESSION = /(?<![\w$])getSession\s*\(/;
const RAW_VERIFY_TOKEN = /(?<![\w$])verifyToken\s*\(/;

// ─────────────────────────────────────────────────────────────────────────────
// TESTS
// ─────────────────────────────────────────────────────────────────────────────
function runTests() {
  console.log("🧪 Server-action guard audit\n");

  const allFiles = walk(SRC).map((abs) => ({ file: rel(abs), src: read(abs) }));
  const actionFiles = readdirSync(ACTIONS_DIR)
    .filter((f) => /\.(ts|tsx)$/.test(f))
    .sort();
  const actionSrc = new Map(actionFiles.map((f) => [f, read(path.join(ACTIONS_DIR, f))]));

  // ── 1. "use server" placement ─────────────────────────────────────────────
  console.log("1. \"use server\" directive placement");
  const outside = useServerOutsideActions(allFiles);
  assert(outside.length === 0, `no "use server" outside src/actions/${outside.length ? ` (found: ${outside.join(", ")})` : ""}`);
  for (const f of actionFiles) {
    assert(STARTS_WITH_USE_SERVER.test(actionSrc.get(f)!), `src/actions/${f} starts with "use server"`);
  }

  // ── 2. Classification ─────────────────────────────────────────────────────
  console.log("\n2. Every action file is classified");
  assert(actionFiles.length === 15, `15 action files present (found ${actionFiles.length})`);
  const unclassified = actionFiles.filter((f) => !(f in ROLE_BY_FILE));
  assert(unclassified.length === 0, `every action file is in ROLE_BY_FILE${unclassified.length ? ` (missing: ${unclassified.join(", ")})` : ""}`);
  const stale = Object.keys(ROLE_BY_FILE).filter((f) => !actionSrc.has(f));
  assert(stale.length === 0, `ROLE_BY_FILE has no stale entries${stale.length ? ` (stale: ${stale.join(", ")})` : ""}`);

  // ── 3. Public allowlist is not stale ──────────────────────────────────────
  console.log("\n3. PUBLIC_ACTIONS allowlist");
  const allExported = new Set<string>();
  for (const src of actionSrc.values()) for (const name of exportedBodies(src).keys()) allExported.add(name);
  for (const name of PUBLIC_ACTIONS) {
    assert(allExported.has(name), `public action ${name} exists in an action file`);
  }

  // ── 4. Guard as first await, result checked ───────────────────────────────
  console.log("\n4. Every non-public action starts with a role-checked guard");
  const offenders: string[] = [];
  let guardedCount = 0;
  for (const f of actionFiles) {
    const role = ROLE_BY_FILE[f];
    if (!role) continue; // already failed in section 2
    const src = actionSrc.get(f)!;
    for (const name of exportedBodies(src).keys()) if (!PUBLIC_ACTIONS.has(name)) guardedCount++;
    offenders.push(...auditActionFile(`src/actions/${f}`, role, src));
  }
  for (const f of actionFiles) {
    // `export const x = async () => ...` would escape the `export async function` audit.
    assert(
      !/^export\s+(const|let|var|default)\b/m.test(actionSrc.get(f)!),
      `src/actions/${f} exports actions only as \`export async function\``
    );
  }
  assert(guardedCount > 0, `found ${guardedCount} non-public exported actions to audit`);
  assert(offenders.length === 0, offenders.length ? `guard offenders:\n      ${offenders.join("\n      ")}` : `all ${guardedCount} non-public actions start with a role guard and check its result`);

  // ── 5. canteen-menu local helper ──────────────────────────────────────────
  console.log("\n5. canteen-menu requireActiveCanteenStaff");
  const helper = functionSource(actionSrc.get("canteen-menu.ts") ?? "", "requireActiveCanteenStaff");
  assert(helper.length > 0, "requireActiveCanteenStaff found in src/actions/canteen-menu.ts");
  assert(helper.includes("getCanteenSession("), "requireActiveCanteenStaff calls getCanteenSession(");
  assert(helper.includes("isActive"), "requireActiveCanteenStaff reads isActive");

  // ── 6. No raw session/token calls in actions ──────────────────────────────
  console.log("\n6. No raw getSession( / verifyToken( in action files");
  for (const f of actionFiles) {
    const src = actionSrc.get(f)!;
    assert(!RAW_GET_SESSION.test(src), `src/actions/${f} does not call raw getSession(`);
    assert(!RAW_VERIFY_TOKEN.test(src), `src/actions/${f} does not call verifyToken(`);
  }

  // ── 7. auth.ts getters pinned to withRole ─────────────────────────────────
  console.log("\n7. src/lib/auth.ts getters are role-checked");
  const authSrc = read(path.join(SRC, "lib", "auth.ts"));
  for (const getter of ["getBoarderSession", "getSmcSession", "getAdminSession", "getCanteenSession"]) {
    const body = functionSource(authSrc, getter);
    assert(body.length > 0 && body.includes("withRole("), `${getter} body contains withRole(`);
  }

  // ── 8. Negative samples: the audit catches violations ─────────────────────
  console.log("\n8. Negative samples are flagged");
  const dbFirst = `"use server";
export async function sneakyAction(formData: FormData): Promise<void> {
  const rows = await db.select().from(admins);
  const session = await getAdminSession();
  if (!session) return;
}
`;
  const wrongRole = `"use server";
export async function wrongRoleAction(formData: FormData): Promise<void> {
  const session = await getBoarderSession();
  if (!session) return;
}
`;
  const unchecked = `"use server";
export async function uncheckedAction(formData: FormData): Promise<void> {
  const session = await getAdminSession();
  await db.delete(admins);
}
`;
  const a = auditActionFile("sample/db-first.ts", "admin", dbFirst);
  const b = auditActionFile("sample/wrong-role.ts", "admin", wrongRole);
  const c = auditActionFile("sample/unchecked.ts", "admin", unchecked);
  assert(a.length === 1 && a[0].includes("first await"), "(a) db.select before the guard is flagged");
  assert(b.length === 1 && b[0].includes("first await"), "(b) getBoarderSession() in an admin file is flagged");
  assert(c.length === 1 && c[0].includes("never checks"), "(c) guard without if (!session) is flagged");
  const d = useServerOutsideActions([
    { file: "src/app/admin/page.tsx", src: `export default function P() {\n  async function act() {\n    "use server";\n  }\n}\n` },
    { file: "src/actions/ok.ts", src: `"use server";\n` },
  ]);
  assert(d.length === 1 && d[0] === "src/app/admin/page.tsx", "(d) \"use server\" in a src/app file is flagged");

  console.log(`\n📊 Results: ${passed} passed, ${failed} failed`);
  if (failed > 0) process.exit(1);
}

runTests();
