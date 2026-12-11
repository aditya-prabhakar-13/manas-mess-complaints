/**
 * Canteen Desk Live Updates Test Suite (Plan 4.2).
 * Exercises the REAL pure helpers in src/lib/desk-live.ts and checks the source
 * shape of src/components/canteen/DeskLiveUpdates.tsx — no browser, no database.
 * Run: npx tsx tests/desk-live.test.ts
 */
import { readFileSync, statSync } from "fs";
import path from "path";
import {
  BEEP_SECONDS,
  MAX_BEEPS_PER_POLL,
  MAX_TRACKED_IDS,
  POLL_INTERVAL_MS,
  beepCount,
  beepOffsets,
  clearFresh,
  diffPlacedOrders,
  highlightCss,
  parseSeenState,
  serializeSeenState,
} from "../src/lib/desk-live";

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

const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

const ROOT = path.join(__dirname, "..");
const LIVE_PATH = path.join(ROOT, "src", "lib", "desk-live.ts");
const COMPONENT_PATH = path.join(ROOT, "src", "components", "canteen", "DeskLiveUpdates.tsx");

/**
 * Returns a list of problems with how the source constructs an AudioContext.
 * Exactly one construction is allowed, and it must sit inside `function enableSound(`
 * (the click handler) with no useEffect( or other function declaration in between.
 */
function audioCtorOutsideHandler(src: string): string[] {
  const problems: string[] = [];
  const matches = [...src.matchAll(/new\s+[\w.]*Audio(Context|Ctx)\b/g)];
  if (matches.length !== 1) {
    problems.push(`expected exactly one AudioContext construction, found ${matches.length}`);
    return problems;
  }
  const at = matches[0].index ?? -1;
  const handler = src.indexOf("function enableSound(");
  if (handler < 0 || handler > at) {
    problems.push("AudioContext is constructed before/outside function enableSound(");
    return problems;
  }
  const between = src.slice(handler + "function enableSound(".length, at);
  if (between.includes("useEffect(")) problems.push("useEffect( between enableSound and the construction");
  if (between.includes("function ")) problems.push("another function declaration between enableSound and the construction");
  return problems;
}

async function runTests() {
  console.log("\n🔔 Canteen Desk Live Updates Tests\n");

  // ── 1. Seeding & diff ──────────────────────────────────────────────────────
  console.log("1. Seeding & diff");
  const seed = diffPlacedOrders(null, [5, 6]);
  assert(eq(seed.state.seen, [5, 6]), "first view seeds seen with the current Placed ids");
  assert(eq(seed.state.fresh, []), "first view highlights nothing");
  assert(eq(seed.newIds, []), "first view reports no new ids (no beep on first load)");

  const arrive = diffPlacedOrders({ seen: [5, 6], fresh: [] }, [5, 6, 7]);
  assert(eq(arrive.newIds, [7]), "a new Placed order (7) is reported as new");
  assert(eq(arrive.state.fresh, [7]), "the new order is highlighted");
  assert(eq(arrive.state.seen, [5, 6, 7]), "seen now includes the new order");

  const again = diffPlacedOrders({ seen: [5, 6, 7], fresh: [7] }, [5, 6, 7]);
  assert(eq(again.newIds, []), "next poll with no change: no new ids (no second beep)");
  assert(eq(again.state.fresh, [7]), "highlight persists across polls until it leaves Placed");

  const accepted = diffPlacedOrders({ seen: [5, 6, 7], fresh: [7] }, [5, 6]);
  assert(eq(accepted.state.fresh, []), "order 7 accepted → no longer highlighted");
  assert(eq(accepted.state.seen, [5, 6]), "seen is pruned to the current Placed ids");
  assert(eq(accepted.newIds, []), "an order leaving Placed is not new");

  const two = diffPlacedOrders({ seen: [5, 6], fresh: [] }, [5, 6, 8, 9]);
  assert(eq(two.newIds, [8, 9]), "two orders at once → both new");
  assert(eq(two.state.fresh, [8, 9]), "both highlighted");

  const garbage = diffPlacedOrders(
    { seen: [5, 6], fresh: [] },
    [8, 8, -1, 0, 2.5, NaN, "9" as unknown as number],
  );
  assert(eq(garbage.newIds, [8]), "duplicates, non-positive, fractional, NaN and string ids are dropped");
  assert(eq(garbage.state.seen, [8]), "seen contains only the valid de-duplicated id");

  const reappear = diffPlacedOrders(accepted.state, [5, 6, 7]);
  assert(
    eq(reappear.newIds, [7]),
    "documented behaviour: an id pruned from seen that reappears in Placed counts as new again (cannot happen in practice — orders never return to Placed)",
  );

  const cleared = clearFresh({ seen: [5, 6, 7], fresh: [7] });
  assert(eq(cleared.fresh, []) && eq(cleared.seen, [5, 6, 7]), "clearFresh empties fresh and keeps seen");
  const afterClear = diffPlacedOrders(cleared, [5, 6, 7]);
  assert(eq(afterClear.state.fresh, []) && eq(afterClear.newIds, []), "after MARK SEEN the order neither re-highlights nor re-beeps");

  // ── 2. Storage parsing ─────────────────────────────────────────────────────
  console.log("\n2. Storage parsing");
  for (const raw of [null, "", "not json", "[]", "{}", '{"seen":"x"}', "null", "42"]) {
    assert(parseSeenState(raw) === null, `parseSeenState(${JSON.stringify(raw)}) → null`);
  }
  const parsed = parseSeenState('{"seen":[1,2,"3",-4],"fresh":[2,99]}');
  assert(parsed !== null && eq(parsed.seen, [1, 2]), "invalid seen entries are dropped");
  assert(parsed !== null && eq(parsed.fresh, [2]), "fresh is restricted to ids in seen (99 dropped)");
  const noFresh = parseSeenState('{"seen":[3]}');
  assert(noFresh !== null && eq(noFresh.fresh, []), "missing fresh → []");
  const state = { seen: [4, 9, 12], fresh: [9] };
  assert(eq(parseSeenState(serializeSeenState(state)), state), "serialize → parse round-trips");
  const big = Array.from({ length: 2000 }, (_, i) => i + 1);
  const capped = parseSeenState(JSON.stringify({ seen: big, fresh: [] }));
  assert(capped !== null && capped.seen.length === MAX_TRACKED_IDS, `2000 ids are capped at MAX_TRACKED_IDS (${MAX_TRACKED_IDS})`);
  assert(diffPlacedOrders(null, big).state.seen.length === MAX_TRACKED_IDS, "diff also caps tracked ids");

  // ── 3. Beeps ───────────────────────────────────────────────────────────────
  console.log("\n3. Beeps");
  assert(beepCount(0) === 0, "beepCount(0) = 0");
  assert(beepCount(1) === 1, "beepCount(1) = 1");
  assert(beepCount(3) === 3, "beepCount(3) = 3");
  assert(beepCount(50) === MAX_BEEPS_PER_POLL, `beepCount(50) = MAX_BEEPS_PER_POLL (${MAX_BEEPS_PER_POLL})`);
  assert(beepCount(-2) === 0, "beepCount(-2) = 0");
  assert(beepCount(NaN) === 0, "beepCount(NaN) = 0");
  assert(eq(beepOffsets(3), [0, 0.3, 0.6]), "beepOffsets(3) = [0, 0.3, 0.6]");
  assert(beepOffsets(50).length === MAX_BEEPS_PER_POLL, "beepOffsets is capped too");
  assert(BEEP_SECONDS >= 0.1 && BEEP_SECONDS <= 0.25, `BEEP_SECONDS (${BEEP_SECONDS}) is a short beep`);
  assert(POLL_INTERVAL_MS >= 10_000 && POLL_INTERVAL_MS <= 20_000, `POLL_INTERVAL_MS (${POLL_INTERVAL_MS}) is ~15 s`);

  // ── 4. Highlight CSS ───────────────────────────────────────────────────────
  console.log("\n4. Highlight CSS");
  assert(highlightCss([]) === "", "no fresh ids → empty CSS (matches server render)");
  const css = highlightCss([3, 12]);
  assert(css.includes('[data-order-id="3"]'), "CSS targets card 3");
  assert(css.includes('[data-order-id="12"]'), "CSS targets card 12");
  assert(css.includes(".desk-new-tag"), "CSS reveals the NEW tag");
  assert(css.includes("!important"), "CSS rules use !important");
  assert(!css.includes('[data-order-id="1"]'), "CSS does not target unrelated cards");
  assert(highlightCss([3.5, -1, NaN]) === "", "non-integer / non-positive ids never reach the CSS");
  assert(highlightCss(['1"]{x}' as unknown as number]) === "", "a CSS-injection string never reaches the CSS");

  // ── 5. desk-live.ts purity ─────────────────────────────────────────────────
  console.log("\n5. desk-live.ts purity");
  const liveSrc = readFileSync(LIVE_PATH, "utf8");
  assert(!/^\s*import\s/m.test(liveSrc), "desk-live.ts has zero import statements");
  assert(!/\bwindow\b/.test(liveSrc), "desk-live.ts does not reference window");
  assert(!/\bdocument\b/.test(liveSrc), "desk-live.ts does not reference document");
  assert(!/sessionStorage/.test(liveSrc), "desk-live.ts does not reference sessionStorage");

  // ── 6. DeskLiveUpdates.tsx source shape ────────────────────────────────────
  console.log("\n6. DeskLiveUpdates.tsx source shape");
  const src = readFileSync(COMPONENT_PATH, "utf8");
  assert(/^\s*["']use client["'];?/.test(src), 'starts with "use client"');
  const specs = [...src.matchAll(/from\s+["']([^"']+)["']/g)].map((m) => m[1]);
  const allowed = new Set(["react", "next/navigation", "@/lib/desk-live"]);
  assert(specs.length > 0 && specs.every((s) => allowed.has(s)), `imports only react, next/navigation, @/lib/desk-live (found: ${specs.join(", ")})`);
  assert(!/^\s*import\s+["']/m.test(src), "no side-effect imports");
  for (const needle of [
    "document.visibilityState",
    '"visibilitychange"',
    "router.refresh()",
    "setInterval(",
    "clearInterval(",
    "sessionStorage",
    "createOscillator(",
    "createGain(",
    ".resume(",
    "onClick={enableSound}",
    "ENABLE SOUND",
    "Sound off — click to enable",
  ]) {
    assert(src.includes(needle), `contains ${needle}`);
  }
  for (const banned of ["<audio", "new Audio(", ".mp3", ".wav", ".ogg", "http://", "https://", "fetch("]) {
    assert(!src.includes(banned), `does not contain ${banned}`);
  }
  const problems = audioCtorOutsideHandler(src);
  assert(problems.length === 0, `AudioContext is constructed only inside enableSound${problems.length ? ` (${problems.join("; ")})` : ""}`);
  const size = statSync(COMPONENT_PATH).size;
  assert(size < 6144, `DeskLiveUpdates.tsx is under 6 KB (${size} bytes)`);

  // ── 7. Checker negative sanity ─────────────────────────────────────────────
  console.log("\n7. audioCtorOutsideHandler negative sanity");
  const inEffect = `useEffect(() => { const c = new AudioContext(); }, []);\nfunction enableSound() { sharedCtx?.resume(); }`;
  assert(audioCtorOutsideHandler(inEffect).length > 0, "flags new AudioContext() inside useEffect before enableSound");
  const twice = `function enableSound() { a = new AudioContext(); b = new window.AudioContext(); }`;
  assert(audioCtorOutsideHandler(twice).length > 0, "flags two constructions");
  const otherFn = `function enableSound(){}\nfunction other(){ new AudioContext(); }`;
  assert(audioCtorOutsideHandler(otherFn).length > 0, "flags a construction inside another function after enableSound");
  const effectAfter = `function enableSound(){ useEffect(() => { new AudioCtx(); }); }`;
  assert(audioCtorOutsideHandler(effectAfter).length > 0, "flags a construction wrapped in useEffect inside enableSound");
  const none = `function enableSound(){ sharedCtx?.resume(); }`;
  assert(audioCtorOutsideHandler(none).length > 0, "flags a source with no construction at all");
  const good = `function enableSound(){ if (!ctx) { ctx = new AudioCtx(); } }`;
  assert(audioCtorOutsideHandler(good).length === 0, "accepts a single construction inside enableSound");

  console.log(`\n${passed} passed, ${failed} failed`);
  if (failed > 0) process.exit(1);
}

runTests().catch((err) => {
  console.error("Test run crashed:", err);
  process.exit(1);
});
