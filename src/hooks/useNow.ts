import { useSyncExternalStore } from "react";

// One shared clock for every live countdown that needs the current time (the
// checker and the send window show "faltan 12 h 30 min" ticking down).
let now = Date.now();
const listeners = new Set<() => void>();
let timer: ReturnType<typeof setInterval> | undefined;

function subscribe(cb: () => void) {
  listeners.add(cb);
  if (!timer) {
    now = Date.now();
    timer = setInterval(() => {
      now = Date.now();
      listeners.forEach(l => l());
    }, 1000);
  }
  return () => {
    listeners.delete(cb);
    if (listeners.size === 0 && timer) {
      clearInterval(timer);
      timer = undefined;
    }
  };
}

/** The current time (ms), updated every second while some component uses it. */
export default function useNow(): number {
  return useSyncExternalStore(subscribe, () => now);
}
