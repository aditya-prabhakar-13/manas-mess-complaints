"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  BEEP_FREQUENCY_HZ,
  BEEP_SECONDS,
  DESK_STORAGE_KEYS,
  POLL_INTERVAL_MS,
  beepCount,
  beepOffsets,
  clearFresh,
  diffPlacedOrders,
  highlightCss,
  parseSeenState,
  serializeSeenState,
} from "@/lib/desk-live";

// Module-level so sound stays enabled when the desk page remounts after a staff action.
let sharedCtx: AudioContext | null = null;

function readStorage(key: string): string | null {
  try {
    return window.sessionStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStorage(key: string, value: string): void {
  try {
    window.sessionStorage.setItem(key, value);
  } catch {
    // storage disabled: live updates still work, only the memory is lost
  }
}

// Never creates an AudioContext: only plays once ENABLE SOUND has resumed one.
function playBeeps(count: number): void {
  if (!sharedCtx || sharedCtx.state !== "running") return;
  for (const offset of beepOffsets(count)) {
    const osc = sharedCtx.createOscillator();
    const gain = sharedCtx.createGain();
    osc.type = "square";
    osc.frequency.value = BEEP_FREQUENCY_HZ;
    gain.gain.value = 0.15;
    osc.connect(gain);
    gain.connect(sharedCtx.destination);
    const t = sharedCtx.currentTime + offset;
    osc.start(t);
    osc.stop(t + BEEP_SECONDS);
  }
}

export function DeskLiveUpdates({ placedIds }: { placedIds: number[] }) {
  const router = useRouter();
  const [fresh, setFresh] = useState<number[]>([]);
  const [soundOn, setSoundOn] = useState(false);
  const [wasOn, setWasOn] = useState(false);
  const [hidden, setHidden] = useState(false);

  // Poll only while the tab is visible; refresh at once when it becomes visible.
  useEffect(() => {
    let timer: number | undefined;
    const start = () => {
      if (timer === undefined) timer = window.setInterval(() => router.refresh(), POLL_INTERVAL_MS);
    };
    const stop = () => {
      if (timer !== undefined) window.clearInterval(timer);
      timer = undefined;
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        setHidden(false);
        router.refresh();
        start();
      } else {
        setHidden(true);
        stop();
      }
    };
    if (document.visibilityState === "visible") start();
    else setHidden(true);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      stop();
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [router]);

  const idsKey = placedIds.join(",");
  useEffect(() => {
    const ids = idsKey === "" ? [] : idsKey.split(",").map(Number);
    const prev = parseSeenState(readStorage(DESK_STORAGE_KEYS.seen));
    const { state, newIds } = diffPlacedOrders(prev, ids);
    writeStorage(DESK_STORAGE_KEYS.seen, serializeSeenState(state));
    setFresh(state.fresh);
    if (newIds.length > 0) playBeeps(beepCount(newIds.length));
  }, [idsKey]);

  useEffect(() => {
    setSoundOn(sharedCtx?.state === "running");
    setWasOn(readStorage(DESK_STORAGE_KEYS.sound) === "1");
  }, []);

  // Click handler = user gesture: the ONLY place an AudioContext is constructed.
  function enableSound() {
    if (!sharedCtx) {
      const AudioCtx =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      sharedCtx = new AudioCtx();
    }
    void sharedCtx.resume().then(() => {
      const on = sharedCtx?.state === "running";
      setSoundOn(on);
      if (on) {
        writeStorage(DESK_STORAGE_KEYS.sound, "1");
        playBeeps(1);
      }
    });
  }

  function markSeen() {
    const prev = parseSeenState(readStorage(DESK_STORAGE_KEYS.seen));
    if (prev) writeStorage(DESK_STORAGE_KEYS.seen, serializeSeenState(clearFresh(prev)));
    setFresh([]);
  }

  return (
    <div className="card stack" role="status" aria-live="polite">
      <style>{highlightCss(fresh)}</style>
      <p className="row">
        <span className={hidden ? "tag" : "tag tag-lime"}>{hidden ? "Paused" : "Live"}</span>
        <span>{hidden ? "Tab hidden." : "Checking for new orders every 15 s."}</span>
      </p>
      {fresh.length > 0 && (
        <div className="row">
          <span className="tag tag-pink">{fresh.length} new order(s)</span>
          <button type="button" className="btn btn-sm" onClick={markSeen}>
            Mark seen
          </button>
        </div>
      )}
      {soundOn ? (
        <p className="small">Sound on</p>
      ) : (
        <div className="row">
          <p className="small">
            Sound off: click to enable
            {wasOn && " (sound was on before this page reloaded)"}
          </p>
          <button type="button" className="btn btn-sm" onClick={enableSound}>
            ENABLE SOUND
          </button>
        </div>
      )}
    </div>
  );
}
