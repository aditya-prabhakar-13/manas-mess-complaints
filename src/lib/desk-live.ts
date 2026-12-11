/**
 * Client-safe desk live-update rules (REQ-38, NFR-07). NO imports allowed: this
 * is bundled into DeskLiveUpdates. Pure — the component does all browser I/O.
 */
export const POLL_INTERVAL_MS = 15_000;
export const MAX_BEEPS_PER_POLL = 5;
export const BEEP_SECONDS = 0.15;
export const BEEP_GAP_SECONDS = 0.3;
export const BEEP_FREQUENCY_HZ = 880;
export const MAX_TRACKED_IDS = 500;
export const DESK_STORAGE_KEYS = {
  seen: "canteenDesk.seen.v1",
  sound: "canteenDesk.sound.v1",
} as const;
export const ORDER_ID_ATTR = "data-order-id";
export const NEW_TAG_CLASS = "desk-new-tag";

/** Placed ids this tab has seen, and the subset still highlighted as new. */
export interface SeenState {
  seen: number[];
  fresh: number[];
}

/** Positive safe integers only, de-duplicated in order, capped. */
export function normalizeIds(value: unknown): number[] {
  if (!Array.isArray(value)) return [];
  const out: number[] = [];
  for (const n of value) {
    if (typeof n !== "number" || !Number.isSafeInteger(n) || n <= 0 || out.includes(n)) continue;
    out.push(n);
    if (out.length >= MAX_TRACKED_IDS) break;
  }
  return out;
}

/**
 * prev null (first view): seed silently. New = current not in prev.seen; fresh
 * stays until it leaves Placed or is marked seen; seen is pruned to current.
 */
export function diffPlacedOrders(
  prev: SeenState | null,
  currentIds: number[],
): { state: SeenState; newIds: number[] } {
  const current = normalizeIds(currentIds);
  if (prev === null) return { state: { seen: current, fresh: [] }, newIds: [] };
  const newIds = current.filter((id) => !prev.seen.includes(id));
  const fresh = current.filter((id) => prev.fresh.includes(id) || newIds.includes(id));
  return { state: { seen: current, fresh }, newIds };
}

export function clearFresh(state: SeenState): SeenState {
  return { seen: state.seen, fresh: [] };
}

/** Never throws; null when missing or malformed. */
export function parseSeenState(raw: string | null): SeenState | null {
  if (raw === null || raw === "") return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return null;
  const obj = parsed as { seen?: unknown; fresh?: unknown };
  if (!Array.isArray(obj.seen)) return null;
  const seen = normalizeIds(obj.seen);
  return { seen, fresh: normalizeIds(obj.fresh).filter((id) => seen.includes(id)) };
}

export function serializeSeenState(state: SeenState): string {
  return JSON.stringify({ seen: state.seen, fresh: state.fresh });
}

export function beepCount(newCount: number): number {
  if (Number.isNaN(newCount)) return 0;
  return Math.max(0, Math.min(MAX_BEEPS_PER_POLL, Math.floor(newCount)));
}

/** Start offsets (seconds) for each beep of one poll. */
export function beepOffsets(count: number): number[] {
  return Array.from({ length: beepCount(count) }, (_, i) => i * BEEP_GAP_SECONDS);
}

/** Outline fresh cards and show their NEW tag; only normalized ids reach selectors. */
export function highlightCss(freshIds: number[]): string {
  const ids = normalizeIds(freshIds);
  if (ids.length === 0) return "";
  const cards = ids.map((id) => `[${ORDER_ID_ATTR}="${id}"]`);
  const tags = cards.map((sel) => `${sel} .${NEW_TAG_CLASS}`);
  return (
    `${cards.join(",")}{outline:4px dashed var(--color-accent)!important;outline-offset:-6px}` +
    `${tags.join(",")}{display:inline-block!important}`
  );
}
