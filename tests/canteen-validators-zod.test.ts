/**
 * Zod Validator Oracle Test Suite (Plan 5.2, NFR-08).
 *
 * The v2.0 lib parsers (menu item id, boolean fields, order id, expected total,
 * cart quantities, reject reason) were moved from hand-written code onto
 * exported zod schemas. Their behaviour must NOT change: the legacy*
 * functions below are verbatim copies of the pre-zod implementations, and
 * every input of a large corpus must give a deep-equal result from both.
 * The one intentional change is the admin canteen-account `userId`: the old
 * `parseInt(…, 10)` accepted "12abc" → 12 and "-5"; `parseCanteenUserId`
 * (CanteenUserIdSchema) rejects them.
 * No database query is ever executed.
 * Run: npx tsx tests/canteen-validators-zod.test.ts
 */
import { readFileSync } from "fs";
import path from "path";
import {
  CART_INVALID_ITEM_MESSAGE,
  CART_MAX_LINES,
  CART_QTY_MAX,
  CART_QUANTITY_MESSAGE,
  CART_TOO_MANY_LINES_MESSAGE,
  parseCartKey,
  type CartLine,
} from "../src/lib/canteen-orders-shared";
import {
  BooleanFieldSchema,
  MenuItemIdSchema,
  parseBooleanField,
  parseMenuItemId,
  type ParseResult,
} from "../src/lib/canteen-menu";
import {
  CartQuantitySchema,
  ExpectedTotalSchema,
  OrderIdSchema,
  parseCartParams,
  parseExpectedTotal,
  parseOrderId,
  type CartSource,
} from "../src/lib/canteen-orders";
import {
  RejectReasonSchema,
  parseRejectReason,
  type RejectReasonResult,
} from "../src/lib/canteen-desk";
import { CanteenUserIdSchema, parseCanteenUserId } from "../src/lib/canteen-accounts";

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
function readSrc(rel: string): string {
  return readFileSync(path.join(ROOT, rel), "utf-8").replace(/^\uFEFF/, "");
}

/** Body of `export function NAME(` up to the first closing brace at column 0. */
function functionBody(src: string, name: string): string {
  const start = src.indexOf(`export function ${name}(`);
  if (start === -1) return "";
  const rest = src.slice(start);
  const end = rest.search(/\n\}/);
  return end === -1 ? rest : rest.slice(0, end + 2);
}

// ─────────────────────────────────────────────────────────────────────────────
// LEGACY IMPLEMENTATIONS (verbatim copies of the pre-zod src, Plan 5.2 step 1)
// ─────────────────────────────────────────────────────────────────────────────
const MAX_INT4 = 2147483647;

/** src/lib/canteen-menu.ts parseMenuItemId (pre-zod). */
function legacyParseMenuItemId(value: unknown): ParseResult<number> {
  if (typeof value === "string" && /^\d+$/.test(value)) {
    const id = Number(value);
    if (id >= 1 && id <= MAX_INT4) return { ok: true, data: id };
  }
  return { ok: false, error: "Invalid menu item." };
}

/** src/lib/canteen-menu.ts parseBooleanField (pre-zod). */
function legacyParseBooleanField(value: unknown, label: string): ParseResult<boolean> {
  if (value === "true") return { ok: true, data: true };
  if (value === "false") return { ok: true, data: false };
  return { ok: false, error: `Invalid ${label} value.` };
}

/** src/lib/canteen-orders.ts parseExpectedTotal (pre-zod). */
function legacyParseExpectedTotal(value: unknown): number | null {
  if (typeof value === "string" && /^\d{1,9}$/.test(value)) return Number(value);
  return null;
}

/** src/lib/canteen-orders.ts parseOrderId (pre-zod; delegated to parseMenuItemId). */
function legacyParseOrderId(value: unknown): number | null {
  const result = legacyParseMenuItemId(value);
  return result.ok ? result.data : null;
}

/** src/lib/canteen-desk.ts parseRejectReason (pre-zod). */
const LEGACY_REJECT_REASON_MAX = 200;
const LEGACY_CONTROL_CHARS = /[\u0000-\u001F\u007F]/;
function legacyParseRejectReason(value: unknown): RejectReasonResult {
  if (typeof value !== "string") return { ok: true, data: null };
  let v = value.trim();
  if (LEGACY_CONTROL_CHARS.test(v)) return { ok: false, code: "reason_invalid" };
  v = v.replace(/ {2,}/g, " ");
  if (v === "") return { ok: true, data: null };
  if (v.length > LEGACY_REJECT_REASON_MAX) return { ok: false, code: "reason_long" };
  return { ok: true, data: v };
}

/** src/lib/canteen-orders.ts cartEntries + parseCartParams (pre-zod). */
function legacyCartEntries(source: CartSource): Array<[string, unknown]> {
  if (source instanceof URLSearchParams || source instanceof FormData) {
    return Array.from(source.entries() as Iterable<[string, unknown]>);
  }
  return Object.entries(source);
}

function legacyParseCartParams(source: CartSource): ParseResult<CartLine[]> {
  const seen = new Set<string>();
  const lines: CartLine[] = [];

  for (const [key, value] of legacyCartEntries(source)) {
    if (!key.startsWith("q.")) continue;

    const parsedKey = parseCartKey(key);
    if (!parsedKey) return { ok: false, error: CART_INVALID_ITEM_MESSAGE };
    if (seen.has(key) || Array.isArray(value)) {
      return { ok: false, error: CART_INVALID_ITEM_MESSAGE };
    }
    seen.add(key);

    if (value === undefined) continue;
    if (typeof value !== "string") return { ok: false, error: CART_QUANTITY_MESSAGE };

    const trimmed = value.trim();
    if (trimmed === "") continue;
    if (!/^\d+$/.test(trimmed)) return { ok: false, error: CART_QUANTITY_MESSAGE };
    const quantity = Number(trimmed);
    if (quantity === 0) continue;
    if (quantity > CART_QTY_MAX) return { ok: false, error: CART_QUANTITY_MESSAGE };

    lines.push({ ...parsedKey, quantity });
  }

  if (lines.length > CART_MAX_LINES) {
    return { ok: false, error: CART_TOO_MANY_LINES_MESSAGE };
  }

  lines.sort((a, b) =>
    a.menuItemId !== b.menuItemId
      ? a.menuItemId - b.menuItemId
      : a.portion === b.portion
        ? 0
        : a.portion === "full"
          ? -1
          : 1
  );
  return { ok: true, data: lines };
}

// ─────────────────────────────────────────────────────────────────────────────
// CORPUS
// ─────────────────────────────────────────────────────────────────────────────
function reasonOfLength(n: number): string {
  return "abcdefghij".repeat(Math.ceil(n / 10)).slice(0, n);
}

const HAND_PICKED: unknown[] = [
  "", " ", "0", "1", "01", "007", "10", "11", "2147483647", "2147483648",
  "99999999999999999999", "1e3", "+1", "-1", "1.0", " 1", "1 ", "\t2", "\u0661",
  "abc", "12abc", "true", "false", "TRUE", "True ", "123456789", "1234567890",
  "000000000", "0000000000", "00", "999999999", "9999999999",
  null, undefined, 0, 1, true, false, NaN, [], ["1"], {}, { valueOf: () => "1" },
  reasonOfLength(199), reasonOfLength(200), reasonOfLength(201), reasonOfLength(250),
  ` ${reasonOfLength(200)} `, `${reasonOfLength(100)}  ${reasonOfLength(100)}`,
  `${reasonOfLength(100)}   ${reasonOfLength(99)}`, `${reasonOfLength(195)}      x`,
  "line\nbreak", "bell\u0007", "\u0007", "del\u007F", "\u007F", "tab\there", "\ttab",
  "a  b", "a    b   c", "  lead and trail  ", "   ", "\n", "\n\n", " \n ", "a\r\nb",
  "\u00A0", "a\u00A0\u00A0b", "\u2003x", "\uFEFFx", "\u00E9", "reason with  two  spaces",
];

const GEN_ALPHABET = ["0", "1", "9", " ", "a", "-", "\t"];
const GENERATED: string[] = [""];
{
  let layer = [""];
  for (let len = 1; len <= 3; len++) {
    const next: string[] = [];
    for (const prefix of layer) for (const ch of GEN_ALPHABET) next.push(prefix + ch);
    GENERATED.push(...next);
    layer = next;
  }
}

/** Deterministic LCG (Numerical Recipes constants). */
function makeLcg(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state;
  };
}
const RANDOM_ALPHABET = [
  "0", "1", "2", "5", "9", " ", "  ", "\t", "\n", "a", "Z", "-", "+", ".", "e",
  "\u0661", "\u0007", "\u007F", "\u00E9", "q", "x", "\u00A0",
];
const RANDOM: string[] = [];
{
  const next = makeLcg(0x5eed2026);
  for (let i = 0; i < 300; i++) {
    const len = i % 10 === 9 ? 180 + (next() % 60) : next() % 16;
    let s = "";
    while (s.length < len) s += RANDOM_ALPHABET[next() % RANDOM_ALPHABET.length];
    RANDOM.push(s);
  }
}

const CORPUS: unknown[] = [...HAND_PICKED, ...GENERATED, ...RANDOM];
const STRING_CORPUS = CORPUS.filter((v): v is string => typeof v === "string");

function cartSources(): CartSource[] {
  const sources: CartSource[] = [];
  for (const v of CORPUS) {
    sources.push({ "q.1.full": v } as unknown as CartSource);
    sources.push({ other: "x", "q.1.full": v, "q.2.half": "3" } as unknown as CartSource);
  }
  for (const v of STRING_CORPUS) {
    sources.push(new URLSearchParams([["q.2.half", v]]));
    const fd = new FormData();
    fd.append("q.1.full", v);
    fd.append("q.2.half", "2");
    sources.push(fd);
  }
  // Bad keys.
  for (const key of ["q.x.full", "q.1.quarter", "q.0.full", "q.2147483648.full", "q..full", "q.1"]) {
    sources.push(new URLSearchParams([[key, "1"]]));
    sources.push({ [key]: "1" });
  }
  // Duplicate key.
  sources.push(new URLSearchParams([["q.1.full", "1"], ["q.1.full", "2"]]));
  {
    const fd = new FormData();
    fd.append("q.3.half", "1");
    fd.append("q.3.half", "1");
    sources.push(fd);
  }
  // Array values.
  sources.push({ "q.1.full": ["1", "2"] });
  sources.push({ "q.1.full": [] });
  sources.push({ "q.1.full": "1", "q.2.full": ["1"] });
  // Non-string FormData value (a File).
  {
    const fd = new FormData();
    fd.append("q.1.full", new Blob(["1"]));
    sources.push(fd);
  }
  // Line limits: 50, 51 and 51 with one zero line.
  for (const count of [50, 51]) {
    const entries: [string, string][] = [];
    for (let i = 1; i <= count; i++) entries.push([`q.${i}.full`, "1"]);
    sources.push(new URLSearchParams(entries));
    sources.push(Object.fromEntries(entries));
  }
  {
    const entries: [string, string][] = [];
    for (let i = 1; i <= 51; i++) entries.push([`q.${i}.full`, i === 7 ? "0" : "1"]);
    sources.push(new URLSearchParams(entries));
  }
  // Sorting.
  sources.push(
    new URLSearchParams([
      ["q.3.half", "1"],
      ["q.1.full", "2"],
      ["q.3.full", "3"],
      ["q.2.half", "4"],
      ["q.1.half", "5"],
    ])
  );
  sources.push({});
  sources.push(new URLSearchParams());
  return sources;
}

function describe(v: unknown): string {
  if (v instanceof URLSearchParams) return `URLSearchParams(${v.toString()})`;
  if (v instanceof FormData) return `FormData(${JSON.stringify(Array.from(v.keys()))})`;
  if (typeof v === "string") return JSON.stringify(v.length > 40 ? `${v.slice(0, 40)}…(${v.length})` : v);
  try {
    return JSON.stringify(v) ?? String(v);
  } catch {
    return String(v);
  }
}

/** Runs one oracle comparison; returns the number of cases compared. */
function oracle<T>(name: string, inputs: T[], legacy: (v: T) => unknown, real: (v: T) => unknown) {
  let mismatches = 0;
  for (const input of inputs) {
    const want = JSON.stringify(legacy(input));
    const got = JSON.stringify(real(input));
    if (want !== got) {
      mismatches++;
      if (mismatches <= 5) {
        console.error(`    mismatch ${name}(${describe(input)}): legacy=${want} real=${got}`);
      }
    }
  }
  console.log(`    ${name}: ${inputs.length} cases, ${mismatches} mismatches`);
  assert(
    mismatches === 0 && inputs.length > 400,
    `${name} matches the legacy implementation on ${inputs.length} inputs`
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// RUN
// ─────────────────────────────────────────────────────────────────────────────
async function run() {
  console.log("\n--- Oracle equivalence (legacy vs real) ---");
  oracle("parseMenuItemId", CORPUS, legacyParseMenuItemId, parseMenuItemId);
  oracle("parseOrderId", CORPUS, legacyParseOrderId, parseOrderId);
  oracle("parseExpectedTotal", CORPUS, legacyParseExpectedTotal, parseExpectedTotal);
  oracle(
    "parseBooleanField(in-stock)",
    CORPUS,
    (v) => legacyParseBooleanField(v, "in-stock"),
    (v) => parseBooleanField(v, "in-stock")
  );
  oracle(
    "parseBooleanField(hidden)",
    CORPUS,
    (v) => legacyParseBooleanField(v, "hidden"),
    (v) => parseBooleanField(v, "hidden")
  );
  oracle("parseRejectReason", CORPUS, legacyParseRejectReason, parseRejectReason);
  oracle("parseCartParams", cartSources(), legacyParseCartParams, parseCartParams);

  console.log("\n--- Direct edge expectations ---");
  assert(!parseMenuItemId("2147483648").ok, '"2147483648" is not a valid menu item id');
  assert(parseMenuItemId("2147483647").ok, '"2147483647" is a valid menu item id');
  assert(!parseMenuItemId("0").ok, '"0" is not a valid menu item id');
  assert(!parseMenuItemId(" 1").ok, '" 1" is not a valid menu item id');
  assert(
    JSON.stringify(parseMenuItemId("x")) === JSON.stringify({ ok: false, error: "Invalid menu item." }),
    'invalid menu item id keeps the "Invalid menu item." message'
  );
  assert(parseOrderId("2147483648") === null, 'parseOrderId("2147483648") === null');
  assert(parseOrderId("0") === null, 'parseOrderId("0") === null');
  assert(parseOrderId(" 1") === null, 'parseOrderId(" 1") === null');
  assert(parseOrderId("42") === 42, 'parseOrderId("42") === 42');
  assert(parseExpectedTotal("1234567890") === null, 'parseExpectedTotal("1234567890") === null');
  assert(parseExpectedTotal("123456789") === 123456789, 'parseExpectedTotal("123456789") === 123456789');
  assert(parseExpectedTotal("") === null, 'parseExpectedTotal("") === null');
  assert(
    JSON.stringify(parseBooleanField("TRUE", "hidden")) ===
      JSON.stringify({ ok: false, error: "Invalid hidden value." }),
    'parseBooleanField("TRUE") keeps the "Invalid <label> value." message'
  );
  assert(
    JSON.stringify(parseBooleanField("false", "x")) === JSON.stringify({ ok: true, data: false }),
    'parseBooleanField("false") → false'
  );
  const r200 = parseRejectReason(reasonOfLength(200));
  const r201 = parseRejectReason(reasonOfLength(201));
  assert(r200.ok && r200.data === reasonOfLength(200), "a 200-character reason is accepted");
  assert(!r201.ok && r201.code === "reason_long", "a 201-character reason is reason_long");
  const rCtl = parseRejectReason("a\nb");
  assert(!rCtl.ok && rCtl.code === "reason_invalid", "an inner newline is reason_invalid");
  const rCollapse = parseRejectReason(`${reasonOfLength(100)}   ${reasonOfLength(100)}`);
  assert(
    !rCollapse.ok && rCollapse.code === "reason_long",
    "length is checked after the space collapse (100 + 1 + 100 = 201 → reason_long)"
  );
  const rFits = parseRejectReason(`${reasonOfLength(100)}   ${reasonOfLength(99)}`);
  assert(rFits.ok && rFits.data?.length === 200, "a 202-char reason that collapses to 200 is accepted");
  const rBlank = parseRejectReason("   ");
  assert(rBlank.ok && rBlank.data === null, "a blank reason becomes null");
  const rNonString = parseRejectReason(null);
  assert(rNonString.ok && rNonString.data === null, "a non-string reason becomes null");

  console.log("\n--- Parsers delegate to exported zod schemas ---");
  const schemas: Record<string, { safeParse?: unknown }> = {
    MenuItemIdSchema,
    BooleanFieldSchema,
    OrderIdSchema,
    ExpectedTotalSchema,
    CartQuantitySchema,
    RejectReasonSchema,
  };
  for (const [name, schema] of Object.entries(schemas)) {
    assert(typeof schema?.safeParse === "function", `${name} is an exported zod schema`);
  }
  assert(Object.is(OrderIdSchema, MenuItemIdSchema), "OrderIdSchema is MenuItemIdSchema");
  const menuSrc = readSrc("src/lib/canteen-menu.ts");
  const ordersSrc = readSrc("src/lib/canteen-orders.ts");
  const deskSrc = readSrc("src/lib/canteen-desk.ts");
  const bodies: Array<[string, string, string]> = [
    ["canteen-menu.ts", "parseMenuItemId", functionBody(menuSrc, "parseMenuItemId")],
    ["canteen-menu.ts", "parseBooleanField", functionBody(menuSrc, "parseBooleanField")],
    ["canteen-orders.ts", "parseOrderId", functionBody(ordersSrc, "parseOrderId")],
    ["canteen-orders.ts", "parseExpectedTotal", functionBody(ordersSrc, "parseExpectedTotal")],
    ["canteen-orders.ts", "parseCartParams", functionBody(ordersSrc, "parseCartParams")],
    ["canteen-desk.ts", "parseRejectReason", functionBody(deskSrc, "parseRejectReason")],
  ];
  for (const [file, name, body] of bodies) {
    assert(body.length > 0 && body.includes(".safeParse("), `${file} ${name} calls .safeParse(`);
  }
  assert(
    functionBody(ordersSrc, "parseCartParams").includes("CartQuantitySchema.safeParse("),
    "parseCartParams validates quantities with CartQuantitySchema.safeParse("
  );
  assert(
    functionBody(deskSrc, "parseRejectReason").includes("RejectReasonSchema.safeParse("),
    "parseRejectReason uses RejectReasonSchema.safeParse("
  );
  for (const file of ["canteen-orders-shared.ts", "canteen-menu-shared.ts"]) {
    const src = readSrc(`src/lib/${file}`);
    assert(!/^\s*import\s/m.test(src), `${file} stays import-free (no zod in client-safe code)`);
  }
  console.log("\n--- Canteen account userId (intentionally tightened) ---");
  assert(typeof CanteenUserIdSchema.safeParse === "function", "CanteenUserIdSchema is an exported zod schema");
  assert(parseCanteenUserId("1") === 1, 'parseCanteenUserId("1") === 1');
  assert(parseCanteenUserId("2147483647") === 2147483647, 'parseCanteenUserId("2147483647") === 2147483647');
  const rejectedIds: Array<[string, unknown]> = [
    ['"0"', "0"],
    ['"-5"', "-5"],
    ['"12abc"', "12abc"],
    ['"1e3"', "1e3"],
    ['" 7"', " 7"],
    ['"2147483648"', "2147483648"],
    ['""', ""],
    ["null", null],
    ["undefined", undefined],
    ["a File", new File(["1"], "1")],
    ["the number 5", 5],
  ];
  for (const [label, value] of rejectedIds) {
    assert(parseCanteenUserId(value) === null, `parseCanteenUserId(${label}) === null`);
  }
  // Documented behaviour change: the old parseInt accepted trailing junk and signs.
  assert(parseInt("12abc", 10) === 12, 'old parseInt("12abc", 10) === 12 (the leniency that was removed)');
  assert(parseInt("-5", 10) === -5, 'old parseInt("-5", 10) === -5 (truthy, so it passed the old check)');
  assert(parseCanteenUserId("12abc") === null, 'new parseCanteenUserId("12abc") === null');
  {
    const fd = new FormData();
    fd.append("userId", "42");
    assert(parseCanteenUserId(fd.get("userId")) === 42, 'parseCanteenUserId(formData.get("userId")) reads "42"');
    assert(parseCanteenUserId(new FormData().get("userId")) === null, "a missing userId field → null");
  }
  const manageSrc = readSrc("src/actions/canteen-manage.ts");
  assert(!manageSrc.includes("parseInt("), "canteen-manage.ts no longer contains parseInt(");
  assert(
    manageSrc.split('parseCanteenUserId(formData.get("userId"))').length - 1 === 2,
    'canteen-manage.ts calls parseCanteenUserId(formData.get("userId")) twice'
  );
  const accountsSrc = readSrc("src/lib/canteen-accounts.ts");
  assert(
    functionBody(accountsSrc, "parseCanteenUserId").includes("CanteenUserIdSchema.safeParse("),
    "parseCanteenUserId uses CanteenUserIdSchema.safeParse("
  );

  for (const [file, src] of [
    ["canteen-desk.ts", deskSrc],
    ["canteen-orders.ts", ordersSrc],
  ] as const) {
    assert(!/from\s+["'](@\/db|next\/)/.test(src), `${file} does not import @/db or next/*`);
  }

  console.log(`\n${passed} passed, ${failed} failed`);
  if (failed > 0) process.exit(1);
}

run().catch((err) => {
  console.error("Test run crashed:", err);
  process.exit(1);
});
