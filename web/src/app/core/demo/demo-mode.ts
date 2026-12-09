import { DOCUMENT, inject, InjectionToken } from "@angular/core";
import { FORCE_DEMO } from "./build-flags";

const KEY = "pcdash.demo";

/**
 * Demo mode replays fixtures instead of talking to the agent. `?demo=1` turns it on for the tab
 * (kept in sessionStorage so it survives navigation), `?demo=0` turns it off.
 */
export function detectDemoMode(
  search: string,
  storage: Pick<Storage, "getItem" | "setItem" | "removeItem">,
): boolean {
  const param = new URLSearchParams(search).get("demo");
  if (param === "1" || param === "true") storage.setItem(KEY, "1");
  if (param === "0" || param === "false") storage.removeItem(KEY);
  return storage.getItem(KEY) === "1";
}

export const DEMO_MODE = new InjectionToken<boolean>("DEMO_MODE", {
  providedIn: "root",
  factory: () => {
    if (FORCE_DEMO) return true;
    const win = inject(DOCUMENT).defaultView;
    return win
      ? detectDemoMode(win.location.search, win.sessionStorage)
      : false;
  },
});
