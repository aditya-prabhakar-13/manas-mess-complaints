/**
 * Environment Configuration Validator Test Suite.
 * Validates pre-flight production configuration checks and error diagnostics.
 * Run: npx tsx tests/env-validation.test.ts
 */
import fs from "node:fs";
import path from "node:path";
import { validateProductionEnv } from "../src/lib/env-check";

const ROOT = path.resolve(__dirname, "..");

// ── Docs-consistency helpers (pure; reading files only) ─────────────────────

/** Every `process.env.NAME` / `process.env["NAME"]` referenced in a source text. */
function collectEnvVarNames(source: string): string[] {
  const names = new Set<string>();
  const re = /process\.env(?:\.([A-Z_][A-Z0-9_]*)|\[\s*["'`]([A-Z_][A-Z0-9_]*)["'`]\s*\])/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(source)) !== null) names.add(m[1] ?? m[2]);
  return [...names];
}

/** Names not documented in .env.example as an active `NAME=` or commented `# NAME=` line. */
function findUndocumentedEnvVars(names: string[], envExample: string): string[] {
  return names.filter((name) => !new RegExp(`^[ \\t]*(?:#[ \\t]*)?${name}=`, "m").test(envExample));
}

/** Journal tags not mentioned anywhere in the deployment doc. */
function findUnmentionedMigrationTags(tags: string[], doc: string): string[] {
  return tags.filter((tag) => !doc.includes(tag));
}

function walkSourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walkSourceFiles(full));
    else if (/\.(ts|tsx)$/.test(entry.name)) out.push(full);
  }
  return out;
}

function runDocsConsistencyTests() {
  console.log("\n── 6. Docs consistency (v2.0) ─────────────────────────────────");
  const envExample = fs.readFileSync(path.join(ROOT, ".env.example"), "utf8");
  const deployment = fs.readFileSync(path.join(ROOT, "DEPLOYMENT.md"), "utf8");

  // 6a. Every env var read under src/ is documented in .env.example
  const used = new Set<string>();
  for (const file of walkSourceFiles(path.join(ROOT, "src"))) {
    for (const name of collectEnvVarNames(fs.readFileSync(file, "utf8"))) used.add(name);
  }
  const usedList = [...used].sort();
  console.log(`  env vars read in src/: ${usedList.join(", ")}`);
  assert(usedList.length > 0, "Collected at least one env var from src/");
  const undocumented = findUndocumentedEnvVars(usedList, envExample);
  assert(
    undocumented.length === 0,
    `Every env var read in src/ is in .env.example${undocumented.length ? ` (missing: ${undocumented.join(", ")})` : ""}`
  );

  // Negative sanity: the matcher reports an undocumented variable
  const sample = 'const x = process.env.NOT_DOCUMENTED_VAR; const y = process.env["DATABASE_URL"];';
  const sampleNames = collectEnvVarNames(sample);
  assert(
    sampleNames.includes("NOT_DOCUMENTED_VAR") && sampleNames.includes("DATABASE_URL"),
    "Matcher collects dotted and bracketed env var references"
  );
  const sampleMissing = findUndocumentedEnvVars(sampleNames, envExample);
  assert(
    sampleMissing.length === 1 && sampleMissing[0] === "NOT_DOCUMENTED_VAR",
    "Negative check: NOT_DOCUMENTED_VAR is reported missing, DATABASE_URL is not"
  );
  assert(
    findUndocumentedEnvVars(["FOO_BAR"], "# FOO_BAR=\n").length === 0 &&
      findUndocumentedEnvVars(["FOO_BAR"], "FOO_BAR=x\n").length === 0 &&
      findUndocumentedEnvVars(["FOO_BAR"], "# mentions FOO_BAR in prose\n").length === 1,
    "Matcher accepts `NAME=` and `# NAME=` lines but not a prose mention"
  );

  // 6b. Every migration in the journal is named in DEPLOYMENT.md
  const journal = JSON.parse(
    fs.readFileSync(path.join(ROOT, "drizzle", "meta", "_journal.json"), "utf8")
  ) as { entries: { tag: string }[] };
  const tags = journal.entries.map((e) => e.tag);
  console.log(`  migration tags in journal: ${tags.join(", ")}`);
  assert(tags.length >= 4, "Journal lists at least 4 migrations (0000–0003)");
  const unmentioned = findUnmentionedMigrationTags(tags, deployment);
  assert(
    unmentioned.length === 0,
    `DEPLOYMENT.md names every journal migration${unmentioned.length ? ` (missing: ${unmentioned.join(", ")})` : ""}`
  );
  const fakeMissing = findUnmentionedMigrationTags([...tags, "9999_fake"], `Applies ${tags.join(", ")}.`);
  assert(
    fakeMissing.length === 1 && fakeMissing[0] === "9999_fake",
    "Negative check: a fake tag 9999_fake is reported missing"
  );

  // 6c. Required v2.0 runbook content
  assert(
    /never run `?npm run db:seed`? (against|in) production/i.test(deployment),
    "DEPLOYMENT.md says never run npm run db:seed against production"
  );
  assert(deployment.includes("/admin/canteen"), "DEPLOYMENT.md mentions /admin/canteen");
  assert(deployment.includes("CANTEEN_SEED_PASSWORD"), "DEPLOYMENT.md mentions CANTEEN_SEED_PASSWORD");
  assert(deployment.includes("ENABLE SOUND"), "DEPLOYMENT.md mentions ENABLE SOUND");
  assert(/closed until/i.test(deployment), "DEPLOYMENT.md states the canteen is Closed until toggled");
  const step2 = deployment.split(/^### Step 2/m)[1]?.split(/^### Step 3/m)[0] ?? "";
  assert(step2.includes("npm run db:migrate"), "DEPLOYMENT.md §3 Step 2 runs npm run db:migrate");
  assert(
    !/^\s*npm run db:(generate|seed)\s*$/m.test(step2),
    "DEPLOYMENT.md §3 Step 2 has no db:generate or db:seed command line"
  );
}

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

async function runTests() {
  console.log("\n── 1. Valid Production Environment ────────────────────────────");
  const validEnv = {
    DATABASE_URL: "postgresql://user:pass@ep-cool-pooler.aws.neon.tech/neondb?sslmode=require",
    JWT_SECRET: "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
    SUPER_ADMIN_USERNAME: "hostel_admin",
    SUPER_ADMIN_PASSWORD: "SuperSecureAdminPassword123!",
    NEXT_PUBLIC_APP_URL: "https://manas-mess.iitg.ac.in",
  };

  const validResult = validateProductionEnv(validEnv);
  assert(validResult.valid === true, "Valid environment configuration accepted");
  assert(validResult.errors.length === 0, "Zero validation errors on valid config");

  console.log("\n── 2. Database URL Validation ─────────────────────────────────");
  const missingDb = validateProductionEnv({ ...validEnv, DATABASE_URL: undefined });
  assert(!missingDb.valid, "Missing DATABASE_URL rejected");
  assert(missingDb.errors.some((e) => e.includes("DATABASE_URL is required")), "Error message mentions missing DB");

  const invalidProtoDb = validateProductionEnv({ ...validEnv, DATABASE_URL: "mysql://user:pass@localhost/db" });
  assert(!invalidProtoDb.valid, "Non-Postgres protocol rejected");

  const noSslDb = validateProductionEnv({ ...validEnv, DATABASE_URL: "postgresql://user:pass@host/db" });
  assert(noSslDb.valid, "Missing sslmode produces warning, not fatal error");
  assert(noSslDb.warnings.some((w) => w.includes("sslmode=require")), "Warning suggests sslmode=require for Neon");

  console.log("\n── 3. Cryptographic Secret Validation ─────────────────────────");
  const missingSecret = validateProductionEnv({ ...validEnv, JWT_SECRET: undefined });
  assert(!missingSecret.valid, "Missing JWT_SECRET rejected");

  const shortSecret = validateProductionEnv({ ...validEnv, JWT_SECRET: "tooshort" });
  assert(!shortSecret.valid, "Short JWT_SECRET (<32 chars) rejected");
  assert(shortSecret.errors.some((e) => e.includes("at least 32 characters")), "Error specifies 32-char minimum");

  console.log("\n── 4. Super Admin Credentials Validation ───────────────────────");
  const missingAdmin = validateProductionEnv({ ...validEnv, SUPER_ADMIN_USERNAME: "" });
  assert(!missingAdmin.valid, "Empty SUPER_ADMIN_USERNAME rejected");

  const shortAdminPass = validateProductionEnv({ ...validEnv, SUPER_ADMIN_PASSWORD: "short" });
  assert(!shortAdminPass.valid, "Short SUPER_ADMIN_PASSWORD (<8 chars) rejected");

  console.log("\n── 5. App URL Validation ──────────────────────────────────────");
  const malformedUrl = validateProductionEnv({ ...validEnv, NEXT_PUBLIC_APP_URL: "ftp://invalid-domain.com" });
  assert(!malformedUrl.valid, "Invalid protocol in URL rejected");

  runDocsConsistencyTests();

  console.log("\n═══════════════════════════════════════════════════════");
  console.log(`Results: ${passed} passed, ${failed} failed`);
  if (failed > 0) {
    console.error("❌ SOME ENV VALIDATION TESTS FAILED");
    process.exit(1);
  } else {
    console.log("✅ ALL ENV CONFIGURATION TESTS PASSED\n");
  }
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
