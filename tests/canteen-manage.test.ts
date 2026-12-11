/**
 * Unit tests for admin canteen account management (REQ-29).
 * Uses the real helpers from src/lib/canteen-accounts.ts inside an in-memory
 * store that mirrors the rules in src/actions/canteen-manage.ts.
 * Run: npx tsx tests/canteen-manage.test.ts
 */
import bcrypt from "bcryptjs";
import {
  CanteenUsernameSchema,
  generateOneTimePassword,
  CANTEEN_AUDIT_ACTIONS,
} from "../src/lib/canteen-accounts";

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

interface MockCanteenUser {
  id: number;
  username: string;
  passwordHash: string;
  isActive: boolean;
}

interface MockAuditEntry {
  action: string;
  targetType: string;
  targetId: string;
  details?: unknown;
}

interface ManageResult {
  success?: boolean;
  error?: string;
  username?: string;
  generatedPassword?: string;
}

class MockCanteenStore {
  users: MockCanteenUser[] = [];
  auditLogs: MockAuditEntry[] = [];

  async create(rawUsername: string): Promise<ManageResult> {
    const parsed = CanteenUsernameSchema.safeParse(rawUsername);
    if (!parsed.success) {
      return { error: parsed.error.issues[0]?.message ?? "Invalid username." };
    }
    const username = parsed.data;
    if (this.users.some((u) => u.username === username)) {
      return { error: "Username already exists." };
    }

    const generatedPassword = generateOneTimePassword();
    const passwordHash = await bcrypt.hash(generatedPassword, 10);
    const user: MockCanteenUser = {
      id: this.users.length + 1,
      username,
      passwordHash,
      isActive: true,
    };
    this.users.push(user);
    this.auditLogs.push({
      action: CANTEEN_AUDIT_ACTIONS.create,
      targetType: "canteen_user",
      targetId: user.id.toString(),
      details: { username },
    });
    return { success: true, username, generatedPassword };
  }

  async reset(userId: number): Promise<ManageResult> {
    const user = this.users.find((u) => u.id === userId);
    if (!user) return { error: "Canteen user not found." };
    const generatedPassword = generateOneTimePassword();
    user.passwordHash = await bcrypt.hash(generatedPassword, 10);
    this.auditLogs.push({
      action: CANTEEN_AUDIT_ACTIONS.reset,
      targetType: "canteen_user",
      targetId: userId.toString(),
      details: { username: user.username },
    });
    return { success: true, username: user.username, generatedPassword };
  }

  toggle(userId: number) {
    const user = this.users.find((u) => u.id === userId);
    if (!user) return;
    user.isActive = !user.isActive;
    this.auditLogs.push({
      action: user.isActive ? CANTEEN_AUDIT_ACTIONS.activate : CANTEEN_AUDIT_ACTIONS.deactivate,
      targetType: "canteen_user",
      targetId: userId.toString(),
      details: { username: user.username, newStatus: user.isActive },
    });
  }

  /** Login check requiring an active account (as the canteen login does). */
  async canLogin(rawUsername: string, password: string): Promise<boolean> {
    const parsed = CanteenUsernameSchema.safeParse(rawUsername);
    if (!parsed.success) return false;
    const user = this.users.find((u) => u.username === parsed.data);
    if (!user || !user.isActive) return false;
    return bcrypt.compare(password, user.passwordHash);
  }
}

async function runTests() {
  console.log("═══════════════════════════════════════════════════════");
  console.log("  Canteen Account Management Tests");
  console.log("═══════════════════════════════════════════════════════");

  console.log("\n── 1. One-Time Password Generation ────────────────────────────");
  const pw1 = generateOneTimePassword();
  const pw2 = generateOneTimePassword();
  assert(/^[0-9A-F]{10}$/.test(pw1), `Password '${pw1}' is 10 uppercase hex chars`);
  assert(/^[0-9A-F]{10}$/.test(pw2), `Password '${pw2}' is 10 uppercase hex chars`);
  assert(pw1 !== pw2, "Two generated passwords differ");

  console.log("\n── 2. Hashing ─────────────────────────────────────────────────");
  const hash = await bcrypt.hash(pw1, 10);
  assert(hash !== pw1, "Hash is not the plaintext password");
  assert(bcrypt.getRounds(hash) === 10, "Hash uses bcrypt cost 10");
  assert(await bcrypt.compare(pw1, hash), "bcrypt.compare accepts the correct password");
  assert(!(await bcrypt.compare(pw2, hash)), "bcrypt.compare rejects a wrong password");

  console.log("\n── 3. Username Validation & Duplicates ────────────────────────");
  const store = new MockCanteenStore();
  const created = await store.create("Canteen1");
  assert(created.success === true, "Account 'Canteen1' created");
  assert(created.username === "canteen1", "Username normalized to lowercase 'canteen1'");
  assert(
    !!created.generatedPassword && /^[0-9A-F]{10}$/.test(created.generatedPassword),
    "Created account returns a one-time password"
  );
  assert(
    store.users[0].passwordHash !== created.generatedPassword,
    "Stored record holds a hash, not the plaintext password"
  );
  assert(
    await bcrypt.compare(created.generatedPassword!, store.users[0].passwordHash),
    "Stored hash matches the returned one-time password"
  );

  const dup = await store.create("canteen1");
  assert(dup.error === "Username already exists.", "'canteen1' collides with 'Canteen1' as a duplicate");
  const dupPadded = await store.create("  CANTEEN1  ");
  assert(dupPadded.error === "Username already exists.", "Trimmed/uppercased variant is also a duplicate");
  assert(store.users.length === 1, "Duplicates did not create extra accounts");

  for (const bad of ["ab", "with space", "émoji"]) {
    const r = await store.create(bad);
    assert(
      !r.success && typeof r.error === "string" && r.error.length > 0,
      `Invalid username '${bad}' rejected with message: ${r.error}`
    );
  }
  const tooLong = await store.create("a".repeat(31));
  assert(!!tooLong.error, "31-character username rejected");
  assert(store.users.length === 1, "Invalid usernames did not create accounts");

  const valid = await store.create("canteen.ravi_2-x");
  assert(valid.success === true, "Username with . _ - accepted");

  console.log("\n── 4. Password Reset ──────────────────────────────────────────");
  const oldPw = created.generatedPassword!;
  const reset = await store.reset(1);
  assert(reset.success === true && reset.username === "canteen1", "Reset succeeded for canteen1");
  assert(reset.generatedPassword !== oldPw, "Reset issues a new password");
  assert(await store.canLogin("canteen1", reset.generatedPassword!), "New password logs in");
  assert(!(await store.canLogin("canteen1", oldPw)), "Old password no longer logs in");
  const missing = await store.reset(999);
  assert(!!missing.error, "Reset of unknown user returns an error");

  console.log("\n── 5. Activate / Deactivate ───────────────────────────────────");
  const pw = reset.generatedPassword!;
  store.toggle(1);
  assert(store.users[0].isActive === false, "Toggle deactivates the account");
  assert(!(await store.canLogin("canteen1", pw)), "Deactivated account fails login with correct password");
  store.toggle(1);
  assert(store.users[0].isActive === true, "Toggle reactivates the account");
  assert(await store.canLogin("Canteen1", pw), "Reactivated account logs in again");
  assert(store.users.some((u) => u.id === 1), "Account is never deleted");

  console.log("\n── 6. Audit Log Entries ───────────────────────────────────────");
  const actions = store.auditLogs.map((l) => l.action);
  assert(
    JSON.stringify(actions) ===
      JSON.stringify([
        "create_canteen_user",
        "create_canteen_user",
        "reset_canteen_password",
        "deactivate_canteen_user",
        "activate_canteen_user",
      ]),
    `Audit actions in order: ${actions.join(", ")}`
  );
  const allowed = new Set([
    "create_canteen_user",
    "reset_canteen_password",
    "deactivate_canteen_user",
    "activate_canteen_user",
  ]);
  assert(
    new Set(Object.values(CANTEEN_AUDIT_ACTIONS)).size === 4 &&
      Object.values(CANTEEN_AUDIT_ACTIONS).every((a) => allowed.has(a)),
    "CANTEEN_AUDIT_ACTIONS contains exactly the four expected action names"
  );
  assert(
    store.auditLogs.every((l) => l.targetType === "canteen_user"),
    "Every audit entry uses targetType 'canteen_user'"
  );
  assert(
    store.auditLogs.every((l) => !JSON.stringify(l).match(/[0-9A-F]{10}/)),
    "No audit entry contains a plaintext password"
  );

  console.log("\n═══════════════════════════════════════════════════════");
  console.log(`Results: ${passed} passed, ${failed} failed`);
  if (failed > 0) {
    console.error("❌ SOME CANTEEN MANAGEMENT TESTS FAILED");
    process.exit(1);
  } else {
    console.log("✅ ALL CANTEEN MANAGEMENT TESTS PASSED\n");
  }
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
